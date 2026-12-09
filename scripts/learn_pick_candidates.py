#!/usr/bin/env python3
"""Extract beginner-friendly candidate clips and optional YouTube json3 word timestamps.

Provider-agnostic Stage 1 CLI: outputs standardized candidate JSON packets that can be
handed to any authoring agent (Antigravity, GPT/Codex, Grok) along with
docs/LEARN_AUTHORING_SPEC.md.
"""
from __future__ import annotations

import argparse
import json
import sqlite3
import subprocess
import tempfile
from pathlib import Path
from typing import Any

TARGET_MEMBERS: dict[str, dict[str, str]] = {
    "ayame": {"channel_id": "UC7fk0CB07ly8oSl0aqKkqFg", "name": "百鬼あやめ", "nickname": "大小姐", "accent": "#c8465d"},
    "roboco": {"channel_id": "UCDqI2jOz0weumE8s7paEk6g", "name": "ロボ子さん", "nickname": "蘿蔔", "accent": "#d96b83"},
    "pekora": {"channel_id": "UC1DCedRgGHBdm81E1llLhOQ", "name": "兎田ぺこら", "nickname": "兔子", "accent": "#5a9bd4"},
    "subaru": {"channel_id": "UCvzGlP9oQwU--Y0r9id_jnA", "name": "大空スバル", "nickname": "486", "accent": "#3b8bc4"},
}

TALK_KEYWORDS = ("雑談", "おはすば", "おはスバ", "FREE TALK", "朝活", "話", "トーク", "振り返り", "近況", "緊急", "報告", "まったり")


def load_segments(corpus_dir: Path, video_id: str) -> list[dict[str, Any]]:
    tdir = corpus_dir / "youtube" / video_id / "transcripts"
    if not tdir.is_dir():
        return []
    for sub in sorted(tdir.iterdir()):
        seg_file = sub / "segments.json"
        if seg_file.is_file():
            return json.loads(seg_file.read_text(encoding="utf-8"))
    return []


def fetch_json3_words(video_id: str, start_sec: float, end_sec: float) -> list[dict[str, Any]]:
    with tempfile.TemporaryDirectory(prefix="hololearn-json3-") as tmp:
        out_tpl = str(Path(tmp) / "%(id)s.%(ext)s")
        cmd = [
            "yt-dlp",
            "--write-auto-sub",
            "--sub-lang",
            "ja",
            "--sub-format",
            "json3",
            "--skip-download",
            "-o",
            out_tpl,
            f"https://www.youtube.com/watch?v={video_id}",
        ]
        subprocess.run(cmd, check=True, capture_output=True, text=True)
        j3_path = Path(tmp) / f"{video_id}.ja.json3"
        if not j3_path.is_file():
            return []
        return parse_json3_words(json.loads(j3_path.read_text(encoding="utf-8")), start_sec, end_sec)


def parse_json3_words(payload: dict[str, Any], start_sec: float, end_sec: float) -> list[dict[str, Any]]:
    raw: list[tuple[float, str]] = []
    for ev in payload.get("events", []):
        t0 = ev.get("tStartMs", 0)
        for seg in ev.get("segs") or []:
            txt = str(seg.get("utf8", "")).replace("\n", "")
            if not txt.strip():
                continue
            ts = round((t0 + seg.get("tOffsetMs", 0)) / 1000.0, 2)
            if start_sec <= ts <= end_sec:
                raw.append((ts, txt))
    words: list[dict[str, Any]] = []
    for idx, (ts, txt) in enumerate(raw):
        next_ts = raw[idx + 1][0] if idx + 1 < len(raw) else min(end_sec, round(ts + 0.6, 2))
        end = max(round(ts + 0.12, 2), min(next_ts, round(ts + 1.5, 2)))
        words.append({"text": txt, "start": ts, "end": end})
    return words


def build_window_packet(
    member_id: str,
    video_id: str,
    video_title: str,
    segments: list[dict[str, Any]],
    start_sec: float,
    end_sec: float,
    include_json3: bool = False,
) -> dict[str, Any]:
    member = TARGET_MEMBERS[member_id]
    sliced = []
    char_count = 0
    for seg in segments:
        st = seg["start_ms"] / 1000.0
        en = seg["end_ms"] / 1000.0
        if start_sec <= st <= end_sec:
            txt = str(seg.get("source_text", "")).strip()
            if txt:
                sliced.append({"start": round(st, 2), "end": round(en, 2), "text": txt})
                char_count += len(txt.replace(" ", ""))
    duration = max(1.0, end_sec - start_sec)
    cps = round(char_count / duration, 2)
    suggested_level = "zero" if cps <= 4.3 else ("basic" if cps <= 5.5 else "natural")
    packet: dict[str, Any] = {
        "schema": "holodocchi-learn-candidate-v1",
        "member": {"id": member_id, **member},
        "video_id": video_id,
        "video_title": video_title,
        "clip_start": start_sec,
        "clip_end": end_sec,
        "duration_sec": round(duration),
        "measured_chars_per_sec": cps,
        "suggested_level": suggested_level,
        "segments": sliced,
    }
    if include_json3:
        packet["json3_words"] = fetch_json3_words(video_id, start_sec, end_sec)
    return packet


def scan_member_candidates(
    catalog_db: Path,
    corpus_dir: Path,
    member_id: str,
    window_sec: int = 65,
    max_cps: float = 4.6,
    limit: int = 5,
) -> list[dict[str, Any]]:
    member = TARGET_MEMBERS[member_id]
    conn = sqlite3.connect(f"file:{catalog_db}?mode=ro", uri=True)
    try:
        cur = conn.cursor()
        cur.execute(
            """
            SELECT video_id, title
            FROM streams
            WHERE channel_id = ?
            ORDER BY COALESCE(actual_start, scheduled_start, first_seen_at) DESC
            """,
            (member["channel_id"],),
        )
        rows = cur.fetchall()
    finally:
        conn.close()

    results: list[dict[str, Any]] = []
    for video_id, title in rows:
        if not title or not any(k in title for k in TALK_KEYWORDS):
            continue
        segs = load_segments(corpus_dir, video_id)
        if len(segs) < 30:
            continue
        max_sec = segs[-1]["end_ms"] / 1000.0
        for probe in range(240, min(int(max_sec) - window_sec, 3000), 300):
            pkt = build_window_packet(member_id, video_id, title, segs, probe, probe + window_sec)
            if 1.8 <= pkt["measured_chars_per_sec"] <= max_cps and len(pkt["segments"]) >= 8:
                results.append(pkt)
                if len(results) >= limit:
                    return results
    return results


def main() -> int:
    parser = argparse.ArgumentParser(description="Export candidate clips for cross-agent Japanese lesson authoring.")
    parser.add_argument("--catalog-db", type=Path, required=True, help="Path to hololive_stream_catalog.sqlite3 (read-only)")
    parser.add_argument("--corpus-dir", type=Path, required=True, help="Path to transcript_corpus directory")
    parser.add_argument("--member", choices=sorted(TARGET_MEMBERS.keys()), required=True)
    parser.add_argument("--video-id", help="Optional specific video_id to slice")
    parser.add_argument("--start", type=float, help="Clip start seconds (required with --video-id)")
    parser.add_argument("--end", type=float, help="Clip end seconds (required with --video-id)")
    parser.add_argument("--with-json3", action="store_true", help="Also fetch YouTube json3 word-level timestamps")
    parser.add_argument("--max-cps", type=float, default=4.6, help="Max speaking speed (chars/sec) when scanning")
    parser.add_argument("--limit", type=int, default=5, help="Max candidate windows to output")
    parser.add_argument("--out", type=Path, help="Optional output JSON path")
    args = parser.parse_args()

    if args.video_id:
        if args.start is None or args.end is None:
            parser.error("--start and --end are required when --video-id is set")
        segs = load_segments(args.corpus_dir, args.video_id)
        payload: Any = build_window_packet(
            args.member, args.video_id, args.video_id, segs, args.start, args.end, include_json3=args.with_json3
        )
    else:
        payload = scan_member_candidates(
            args.catalog_db, args.corpus_dir, args.member, max_cps=args.max_cps, limit=args.limit
        )

    rendered = json.dumps(payload, ensure_ascii=False, indent=2)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(rendered + "\n", encoding="utf-8")
    else:
        print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
