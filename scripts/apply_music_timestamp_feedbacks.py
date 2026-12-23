#!/usr/bin/env python3
"""Offline crowdsourced timestamp calibration applier for HoloDocchi Music (/music/v1/).

Fetches aggregated median cut-point feedbacks from `/api/internal/timestamp-feedbacks`
(or reads a saved JSON response via `--input-json`), previews proposed updates in
`--dry-run` mode by default, and optionally patches:
  - `site/music/v1/streams/{video_id}.json`
  - `site/music/v1/index/streams.json`

Zero third-party dependencies (pure Python 3 standard library).
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any


def fetch_feedbacks_from_api(base_url: str, token: str, min_votes: int) -> dict[str, Any]:
    endpoint = f"{base_url.rstrip('/')}/api/internal/timestamp-feedbacks?{urllib.parse.urlencode({'min_votes': min_votes})}"
    req = urllib.request.Request(
        endpoint,
        headers={
            "Accept": "application/json",
            "Authorization": f"Bearer {token}",
            "User-Agent": "HoloDocchi-Timestamp-Calibrator/1.0",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"API HTTP {exc.code}: {detail}") from exc


def apply_candidates_to_music_dir(
    music_dir: Path,
    candidates: list[dict[str, Any]],
    min_votes: int,
    apply_changes: bool,
) -> dict[str, int]:
    streams_dir = music_dir / "streams"
    index_path = music_dir / "index" / "streams.json"

    by_video: dict[str, list[dict[str, Any]]] = {}
    for cand in candidates:
        vid = str(cand.get("video_id") or "").strip()
        if not vid:
            continue
        by_video.setdefault(vid, []).append(cand)

    stats = {
        "videos_inspected": 0,
        "tracks_matched": 0,
        "starts_calibrated": 0,
        "ends_calibrated": 0,
        "files_written": 0,
    }

    index_data: dict[str, Any] | None = None
    index_by_vid: dict[str, dict[str, Any]] = {}
    if index_path.is_file():
        index_data = json.loads(index_path.read_text(encoding="utf-8"))
        for entry in index_data.get("streams", []):
            if isinstance(entry, dict) and entry.get("video_id"):
                index_by_vid[str(entry["video_id"])] = entry

    index_dirty = False

    for vid, vid_candidates in sorted(by_video.items()):
        detail_path = streams_dir / f"{vid}.json"
        if not detail_path.is_file():
            continue
        stats["videos_inspected"] += 1
        detail = json.loads(detail_path.read_text(encoding="utf-8"))
        tracks: list[dict[str, Any]] = detail.get("tracks") or []
        duration_sec = int(detail.get("duration_seconds") or 0)
        detail_dirty = False

        idx_stream = index_by_vid.get(vid)
        idx_tracks: list[dict[str, Any]] = (idx_stream.get("tracks") or []) if idx_stream else []

        for cand in vid_candidates:
            base_start = int(cand["base_start_seconds"])
            med_start = cand.get("median_start_seconds")
            med_end = cand.get("median_end_seconds")
            start_votes = int(cand.get("start_vote_count") or 0)
            end_votes = int(cand.get("end_vote_count") or 0)

            # Locate matching track in stream detail JSON
            pos = next(
                (i for i, t in enumerate(tracks) if int(t.get("start_seconds", -1)) == base_start),
                None,
            )
            if pos is None:
                continue

            track = tracks[pos]
            prev_track = tracks[pos - 1] if pos > 0 else None
            next_track = tracks[pos + 1] if pos + 1 < len(tracks) else None

            old_start = int(track["start_seconds"])
            old_end = int(track["end_seconds"]) if track.get("end_seconds") is not None else None
            new_start = old_start
            new_end = old_end

            if med_start is not None and start_votes >= min_votes:
                proposed_s = max(0, int(med_start))
                if prev_track and prev_track.get("end_seconds") is not None:
                    proposed_s = max(proposed_s, int(prev_track["end_seconds"]))
                if proposed_s != old_start:
                    new_start = proposed_s

            if med_end is not None and end_votes >= min_votes:
                proposed_e = int(med_end)
                if next_track and next_track.get("start_seconds") is not None:
                    proposed_e = min(proposed_e, int(next_track["start_seconds"]))
                if duration_sec > 0:
                    proposed_e = min(proposed_e, duration_sec)
                if proposed_e > new_start and proposed_e != old_end:
                    new_end = proposed_e

            if new_start == old_start and new_end == old_end:
                continue

            stats["tracks_matched"] += 1
            if new_start != old_start:
                stats["starts_calibrated"] += 1
            if new_end != old_end:
                stats["ends_calibrated"] += 1

            title = track.get("title_canonical") or track.get("title_raw") or f"Track #{track.get('track_index')}"
            mode_tag = "APPLY" if apply_changes else "DRY-RUN"
            print(
                f"[{mode_tag}] {vid} #{track.get('track_index')} {title}: "
                f"start {old_start} -> {new_start} ({start_votes} votes), "
                f"end {old_end} -> {new_end} ({end_votes} votes)"
            )

            track["start_seconds"] = new_start
            if new_end is not None:
                track["end_seconds"] = new_end
                # Keep "verified" so music-zone.js random_track filter recognizes auto-skip eligibility
                track["end_confidence"] = "verified"
                track["auto_skip_eligible"] = True
            detail_dirty = True

            # Sync matching compressed track row in index/streams.json
            t_idx = track.get("track_index")
            for it in idx_tracks:
                if it.get("i") == t_idx or it.get("s") == old_start:
                    it["s"] = new_start
                    if new_end is not None:
                        it["e"] = new_end
                        it["ec"] = "verified"
                    index_dirty = True
                    break

        if detail_dirty:
            detail["playable_track_count"] = sum(
                1 for t in tracks if t.get("auto_skip_eligible")
            )
            if apply_changes:
                detail_path.write_text(
                    json.dumps(detail, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8",
                )
                stats["files_written"] += 1

    if index_dirty and index_data is not None and apply_changes:
        index_path.write_text(
            json.dumps(index_data, ensure_ascii=False, separators=(",", ":")) + "\n",
            encoding="utf-8",
        )
        stats["files_written"] += 1

    return stats


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Apply crowdsourced median timestamp calibrations to /music/v1/ static JSON files."
    )
    parser.add_argument(
        "--music-dir",
        default="site/music/v1",
        help="Path to /music/v1 static directory (default: site/music/v1)",
    )
    parser.add_argument(
        "--api-base",
        default=os.environ.get("HOLODOCCHI_ORIGIN", "https://holodocchi.com"),
        help="Worker origin URL (default: https://holodocchi.com)",
    )
    parser.add_argument(
        "--input-json",
        default="",
        help="Optional path to a local JSON dump from /api/internal/timestamp-feedbacks",
    )
    parser.add_argument(
        "--min-votes",
        type=int,
        default=5,
        help="Minimum distinct user votes required to calibrate start or end timestamp (default: 5)",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Write calibrated timestamps to JSON files (defaults to dry-run preview if omitted)",
    )
    args = parser.parse_args()

    if args.input_json:
        payload = json.loads(Path(args.input_json).read_text(encoding="utf-8"))
    else:
        token = os.environ.get("INTERNAL_SYNC_TOKEN", "").strip()
        if len(token) < 16:
            print(
                "Error: Set INTERNAL_SYNC_TOKEN env var (>=16 chars) or pass --input-json <file>.",
                file=sys.stderr,
            )
            return 2
        payload = fetch_feedbacks_from_api(args.api_base, token, args.min_votes)

    candidates = payload.get("candidates") or []
    print(f"Loaded {len(candidates)} candidate performance(s) (min_votes={args.min_votes}).")
    summary = apply_candidates_to_music_dir(
        Path(args.music_dir),
        candidates,
        min_votes=args.min_votes,
        apply_changes=args.apply,
    )
    print("Summary:", json.dumps(summary, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
