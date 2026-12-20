#!/usr/bin/env python3
"""Build lightweight static shards under site/ai/v1/music/ from site/music/v1/streams/*.json.

Design goals:
- 0 D1 reads
- Keep every shard tiny (< 100 KB) so Cloudflare Worker stays well under Free Tier 10ms CPU limit
- Output exact playable links (/m/{videoId}/{startSeconds})

Generated files:
- site/ai/v1/music/by-member/{channel_id}.json  (compact tracks per member)
- site/ai/v1/music/song-catalog/{00..0f}.json   (16 tiny shards of unique songs + top performances for song-only search)
"""
from __future__ import annotations

import json
import unicodedata
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def fnv1a_bucket(s: str, mod: int = 16) -> int:
    h = 2166136261
    for ch in s:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return h % mod


def norm(s: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", str(s or "")).lower().split())


def build_shards(repo: Path = ROOT) -> dict:
    streams_dir = repo / "site/music/v1/streams"
    out_dir = repo / "site/ai/v1/music"
    by_member_dir = out_dir / "by-member"
    song_shards_dir = out_dir / "song-shards"
    by_member_dir.mkdir(parents=True, exist_ok=True)
    song_shards_dir.mkdir(parents=True, exist_ok=True)

    # Clear stale shards
    for d in (by_member_dir, song_shards_dir):
        for old in d.glob("*.json"):
            old.unlink()

    member_tracks: dict[str, list[list]] = defaultdict(list)
    song_map: dict[str, dict] = {}
    stream_count = 0
    track_count = 0

    for p in sorted(streams_dir.glob("*.json")):
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
        except Exception:
            continue
        video_id = str(data.get("video_id") or "").strip()
        channel_id = str(data.get("channel_id") or "").strip()
        channel_name = str(data.get("channel_name") or "").strip()
        pub = str(data.get("published_at") or "")[:10]
        tracks = data.get("tracks") or []
        if not video_id or not tracks:
            continue
        stream_count += 1
        for tr in tracks:
            title = str(tr.get("title_canonical") or tr.get("title_raw") or "").strip()
            artist = str(tr.get("original_artist") or "").strip()
            start_sec = tr.get("start_seconds")
            if not title or start_sec is None:
                continue
            start_int = max(0, int(start_sec))
            track_count += 1
            if channel_id:
                # [video_id, start_seconds, title, artist, published_day]
                member_tracks[channel_id].append([video_id, start_int, title, artist, pub])

            key = norm(title)
            if not key:
                continue
            entry = song_map.get(key)
            if entry is None:
                entry = {
                    "t": title,
                    "a": artist,
                    "p": [],
                }
                song_map[key] = entry
            elif not entry["a"] and artist:
                entry["a"] = artist
            # Keep up to 15 performances per song (preferring distinct channels, newest first later)
            entry["p"].append([video_id, start_int, channel_name, pub])

    # Sort member tracks newest first and write
    max_member_bytes = 0
    for cid, rows in member_tracks.items():
        rows.sort(key=lambda r: (r[4], r[0], r[1]), reverse=True)
        raw = json.dumps({"v": 1, "c": cid, "t": rows}, ensure_ascii=False, separators=(",", ":"))
        out_path = by_member_dir / f"{cid}.json"
        out_path.write_text(raw, encoding="utf-8")
        max_member_bytes = max(max_member_bytes, len(raw.encode("utf-8")))

    # Partition unique songs into 16 small shards (each ~50-80 KB) for fast song-only search
    buckets: list[list[dict]] = [[] for _ in range(16)]
    for key, entry in sorted(song_map.items()):
        # Sort performances newest first, cap at 12 per song to keep shards compact
        perfs = sorted(entry["p"], key=lambda r: (r[3], r[0]), reverse=True)[:12]
        entry["p"] = perfs
        idx = fnv1a_bucket(key, 16)
        buckets[idx].append(entry)

    max_shard_bytes = 0
    for i, items in enumerate(buckets):
        raw = json.dumps({"v": 1, "b": i, "s": items}, ensure_ascii=False, separators=(",", ":"))
        out_path = song_shards_dir / f"{i:02x}.json"
        out_path.write_text(raw, encoding="utf-8")
        max_shard_bytes = max(max_shard_bytes, len(raw.encode("utf-8")))

    return {
        "status": "OK",
        "streams": stream_count,
        "tracks": track_count,
        "member_shards": len(member_tracks),
        "max_member_shard_bytes": max_member_bytes,
        "unique_songs": len(song_map),
        "song_shards": 16,
        "max_song_shard_bytes": max_shard_bytes,
    }


if __name__ == "__main__":
    print(json.dumps(build_shards(), ensure_ascii=False))
