#!/usr/bin/env python3
"""Throttled raw YouTube transcript backfill for HoloDocchi playlists (no LLM translation).

Publishes compact raw transcript JSONs to:
  ~/.holoviewer/raw-transcripts-static-publication/public/data/raw-transcripts/{videoId}.json
so GET /ai/v1/playlists/{id}/tracks can compute cut-point boundary hints without
interfering with the main zh-TW translation pipeline or frontend subtitles.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import pathlib
import random
import re
import subprocess
import sys
import tempfile
import time
from typing import Any

VOD_SUBTITLE_INDEX_URL = "https://holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev/data/subtitles/index.json"
PLAYLIST_API_BASE = "https://holodocchi.com/api/playlists"
DEFAULT_PLAYLIST_IDS = ["pl_F_TYxV67saU_lKqu"]
DEFAULT_PUB_ROOT = pathlib.Path.home() / ".holoviewer" / "raw-transcripts-static-publication"
DEFAULT_CORPUS_ROOT = pathlib.Path.home() / "Downloads" / "Hololive-PTT-Viewer" / "transcript_corpus" / "youtube"
YT_DLP_BIN = "/opt/homebrew/bin/yt-dlp"
VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
NO_CAPTIONS_RETRY_SEC = 30 * 86400
ERROR_RETRY_SEC = 6 * 3600
RATE_LIMIT_COOLDOWN_SEC = 2 * 3600


def fetch_json_curl(url: str, timeout: int = 20) -> Any:
    raw = subprocess.check_output(["curl", "-fsS", "--max-time", str(timeout), url])
    return json.loads(raw.decode("utf-8"))


def clean_text(raw: str) -> str:
    s = re.sub(r"[\r\n\t]+", " ", str(raw or ""))
    s = re.sub(r"\s+", " ", s).strip()
    return s


def parse_json3_cues(path: pathlib.Path) -> list[dict[str, Any]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    events = data.get("events") or []
    cues: list[dict[str, Any]] = []
    for ev in events:
        if not isinstance(ev, dict):
            continue
        segs = ev.get("segs")
        if not isinstance(segs, list):
            continue
        text = clean_text("".join(str(seg.get("utf8") or "") for seg in segs if isinstance(seg, dict)))
        if not text:
            continue
        start_ms = int(ev.get("tStartMs") or 0)
        dur_ms = int(ev.get("dDurationMs") or 0)
        end_ms = start_ms + max(dur_ms, 500)
        cues.append({"start_ms": start_ms, "end_ms": end_ms, "text": text})
    # Fix overlapping end_ms where next cue starts earlier
    for i in range(len(cues) - 1):
        if cues[i]["end_ms"] > cues[i + 1]["start_ms"] and cues[i + 1]["start_ms"] > cues[i]["start_ms"]:
            cues[i]["end_ms"] = cues[i + 1]["start_ms"]
    return cues


def load_from_local_corpus(corpus_root: pathlib.Path, video_id: str) -> tuple[list[dict[str, Any]], str] | None:
    vid_dir = corpus_root / video_id
    if not vid_dir.is_dir():
        return None
    # Check any json3 or normalized transcript json inside corpus dir
    for cand in sorted(vid_dir.rglob("*.json")):
        try:
            obj = json.loads(cand.read_text(encoding="utf-8"))
        except Exception:
            continue
        if isinstance(obj, dict):
            if isinstance(obj.get("events"), list):
                cues = parse_json3_cues(cand)
                if cues:
                    return cues, "corpus"
            raw_cues = obj.get("cues") or obj.get("segments")
            if isinstance(raw_cues, list) and raw_cues:
                out = []
                for c in raw_cues:
                    if not isinstance(c, dict):
                        continue
                    txt = clean_text(c.get("text") or c.get("zh_tw") or c.get("ja") or "")
                    if not txt:
                        continue
                    s_ms = int(c["start_ms"]) if "start_ms" in c else int(round(float(c.get("start", 0)) * 1000))
                    e_ms = int(c["end_ms"]) if "end_ms" in c else int(round(float(c.get("end", s_ms / 1000 + 1)) * 1000))
                    out.append({"start_ms": max(0, s_ms), "end_ms": max(s_ms + 200, e_ms), "text": txt})
                if out:
                    return out, str(obj.get("lang") or "corpus")
    return None


def fetch_raw_transcript_ytdlp(video_id: str) -> tuple[str, list[dict[str, Any]] | None, str]:
    """Returns (status, cues, lang_or_msg). status in {'ok', 'no_captions', 'rate_limited', 'error'}."""
    yt_dlp = YT_DLP_BIN if pathlib.Path(YT_DLP_BIN).exists() else "yt-dlp"
    with tempfile.TemporaryDirectory(prefix=f"rawtr_{video_id}_") as td:
        out_tpl = str(pathlib.Path(td) / "%(id)s.%(ext)s")
        cmd = [
            yt_dlp,
            "--skip-download",
            "--no-warnings",
            "--write-subs",
            "--write-auto-subs",
            "--sub-langs",
            "ja,ja-orig,en",
            "--sub-format",
            "json3",
            "--sleep-subtitles",
            "2",
            "-o",
            out_tpl,
            f"https://www.youtube.com/watch?v={video_id}",
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
        combined = f"{proc.stdout}\n{proc.stderr}"
        if "429" in combined or "Too Many Requests" in combined:
            return "rate_limited", None, "http_429"

        td_path = pathlib.Path(td)
        # Prefer ja -> ja-orig -> en
        chosen: tuple[pathlib.Path, str] | None = None
        for lang in ("ja", "ja-orig", "en"):
            p = td_path / f"{video_id}.{lang}.json3"
            if p.is_file():
                chosen = (p, lang)
                break
        if chosen is None:
            any_j3 = sorted(td_path.glob(f"{video_id}.*.json3"))
            if any_j3:
                parts = any_j3[0].name.split(".")
                lang = parts[1] if len(parts) >= 3 else "unknown"
                chosen = (any_j3[0], lang)

        if chosen is None:
            if proc.returncode != 0 and any(k in combined for k in ("Private video", "Video unavailable", "members-only", "This video has been removed")):
                return "no_captions", None, "video_unavailable"
            if proc.returncode == 0 or "There are no subtitles" in combined:
                return "no_captions", None, "no_subtitles"
            return "error", None, clean_text(combined[-200:])

        cues = parse_json3_cues(chosen[0])
        if not cues:
            return "no_captions", None, "empty_cues"
        return "ok", cues, chosen[1]


def rebuild_index(out_dir: pathlib.Path) -> int:
    vids = sorted(
        p.stem for p in out_dir.glob("*.json") if p.name != "index.json" and VIDEO_ID_RE.match(p.stem)
    )
    index_obj = {
        "schema_version": "holodocchi-raw-transcript-index-v1",
        "updated_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "video_count": len(vids),
        "videos": vids,
    }
    (out_dir / "index.json").write_text(json.dumps(index_obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return len(vids)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--playlist-id", action="append", dest="playlist_ids", default=[])
    ap.add_argument("--pub-root", type=pathlib.Path, default=DEFAULT_PUB_ROOT)
    ap.add_argument("--corpus-root", type=pathlib.Path, default=DEFAULT_CORPUS_ROOT)
    ap.add_argument("--batch-size", type=int, default=4)
    ap.add_argument("--sleep-min", type=float, default=12.0)
    ap.add_argument("--sleep-max", type=float, default=22.0)
    ap.add_argument("--deploy", action="store_true")
    args = ap.parse_args()

    playlist_ids = args.playlist_ids or DEFAULT_PLAYLIST_IDS
    pub_root: pathlib.Path = args.pub_root
    out_dir = pub_root / "public" / "data" / "raw-transcripts"
    out_dir.mkdir(parents=True, exist_ok=True)
    state_path = pub_root / "state.json"

    state: dict[str, Any] = {"cooldown_until": 0, "videos": {}}
    if state_path.is_file():
        try:
            state = json.loads(state_path.read_text(encoding="utf-8"))
        except Exception:
            pass
    state.setdefault("videos", {})

    now = int(time.time())
    if now < int(state.get("cooldown_until") or 0):
        rem = int(state["cooldown_until"]) - now
        print(f"[backfill] In rate-limit cooldown ({rem}s remaining); skipping run.")
        return 0

    # 1. Load zh-TW subtitled video set
    zh_vids: set[str] = set()
    try:
        idx = fetch_json_curl(VOD_SUBTITLE_INDEX_URL)
        zh_vids = {v["video_id"] for v in (idx.get("videos") or []) if isinstance(v, dict) and v.get("video_id")}
    except Exception as e:
        print(f"[backfill] WARN: failed to fetch zh-TW subtitle index: {e}", file=sys.stderr)

    # 2. Collect unique video_ids from target playlists (preserving playlist order)
    target_vids: list[str] = []
    seen_vids: set[str] = set()
    for pid in playlist_ids:
        try:
            detail = fetch_json_curl(f"{PLAYLIST_API_BASE}/{pid}", timeout=30)
            for item in detail.get("items") or []:
                vid = str(item.get("video_id") or "").strip()
                if VIDEO_ID_RE.match(vid) and vid not in seen_vids:
                    seen_vids.add(vid)
                    target_vids.append(vid)
        except Exception as e:
            print(f"[backfill] WARN: failed to fetch playlist {pid}: {e}", file=sys.stderr)

    # 3. Filter to pending videos
    pending: list[str] = []
    for vid in target_vids:
        if vid in zh_vids:
            continue
        if (out_dir / f"{vid}.json").is_file():
            continue
        st = state["videos"].get(vid) or {}
        st_name = st.get("status")
        st_at = int(st.get("updated_at") or 0)
        if st_name == "no_captions" and (now - st_at) < NO_CAPTIONS_RETRY_SEC:
            continue
        if st_name == "error" and (now - st_at) < ERROR_RETRY_SEC:
            continue
        pending.append(vid)

    print(f"[backfill] playlists={playlist_ids} total_unique={len(target_vids)} zh_covered={len(zh_vids & seen_vids)} pending={len(pending)}")
    if not pending:
        return 0

    added = 0
    yt_calls = 0
    for vid in pending:
        if yt_calls >= args.batch_size:
            break
        # Check local corpus first (0 YouTube calls!)
        local_hit = load_from_local_corpus(args.corpus_root, vid)
        if local_hit is not None:
            cues, lang = local_hit
            status, detail_msg = "ok", f"local_corpus:{lang}"
        else:
            if yt_calls > 0:
                delay = random.uniform(args.sleep_min, args.sleep_max)
                time.sleep(delay)
            yt_calls += 1
            status, cues, detail_msg = fetch_raw_transcript_ytdlp(vid)
            lang = detail_msg if status == "ok" else ""

        ts = int(time.time())
        if status == "rate_limited":
            state["cooldown_until"] = ts + RATE_LIMIT_COOLDOWN_SEC
            state["videos"][vid] = {"status": "rate_limited", "updated_at": ts, "detail": detail_msg}
            state_path.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
            print(f"[backfill] Hit YouTube 429 on {vid}; entering {RATE_LIMIT_COOLDOWN_SEC}s cooldown.")
            break

        if status == "ok" and cues:
            payload = {
                "schema_version": "holodocchi-raw-transcript-v1",
                "video_id": vid,
                "lang": lang,
                "fetched_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "segment_count": len(cues),
                "cues": cues,
            }
            (out_dir / f"{vid}.json").write_text(
                json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
            )
            state["videos"][vid] = {"status": "ok", "lang": lang, "segments": len(cues), "updated_at": ts}
            added += 1
            print(f"[backfill] OK {vid} ({lang}, {len(cues)} cues)")
        else:
            state["videos"][vid] = {"status": status, "detail": detail_msg, "updated_at": ts}
            print(f"[backfill] {status.upper()} {vid}: {detail_msg}")

        state_path.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")

    total_idx = rebuild_index(out_dir)
    print(f"[backfill] Run complete: added={added}, yt_calls={yt_calls}, total_raw_transcripts={total_idx}")

    if added > 0 and args.deploy:
        env = os.environ.copy()
        env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:" + env.get("PATH", "")
        subprocess.run(["npx", "wrangler", "deploy"], cwd=str(pub_root), env=env, check=True)
        print("[backfill] Deployed holoviewer-raw-transcripts-static-assets.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
