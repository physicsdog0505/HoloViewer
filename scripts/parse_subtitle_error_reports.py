#!/usr/bin/env python3
"""Read-only parser and deduplicator for #HD-SUBERR v1 subtitle error reports.

Reads discussion messages incrementally from GET /api/discussion/v1/messages
(using `after_id` pagination) or from a local JSON file, extracts structured
`#HD-SUBERR v1` subtitle reports, deduplicates repeated reports on the same
cue (or within +-3 seconds when `cue_id` is absent), checks whether the
reported `artifact` matches the current subtitle file's `translation_artifact_id`,
and outputs a pending-review list in JSON or CSV.

Safety boundary:
- Read-only: never posts messages and never modifies online or local subtitles.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

HEADER_LINE = "#HD-SUBERR v1"
VIDEO_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
DEFAULT_API_BASE = "https://holoviewer-discussion-api.singlebagel.workers.dev"
DEFAULT_MESSAGES_PATH = "/api/discussion/v1/messages"

KNOWN_FIELDS = (
    "video_id",
    "t",
    "sec",
    "cue_id",
    "cue_start",
    "cue_end",
    "artifact",
    "text",
    "note",
)

CSV_COLUMNS = (
    "message_id",
    "created_at",
    "video_id",
    "sec",
    "t",
    "cue_id",
    "cue_start",
    "cue_end",
    "artifact",
    "text",
    "note",
    "report_count",
    "artifact_status",
)


def format_hhmmss(sec: int) -> str:
    s = max(0, int(sec))
    return f"{s // 3600:02d}:{(s % 3600) // 60:02d}:{s % 60:02d}"


def parse_suberr_body(body: str) -> dict[str, Any] | None:
    if not isinstance(body, str):
        return None
    lines = body.splitlines()
    if not lines or lines[0].strip() != HEADER_LINE:
        return None
    raw: dict[str, str] = {}
    for line in lines[1:]:
        if "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        if key in KNOWN_FIELDS:
            raw[key] = val

    video_id = raw.get("video_id", "").strip()
    if not VIDEO_ID_RE.match(video_id):
        return None

    try:
        sec_val = max(0, int(float(raw.get("sec", "0").strip() or "0")))
    except ValueError:
        sec_val = 0

    t_val = raw.get("t", "").strip() or format_hhmmss(sec_val)

    def _opt_float_str(val: str) -> str:
        v = val.strip()
        if not v:
            return ""
        try:
            f = float(v)
            return f"{f:.1f}" if f >= 0 else ""
        except ValueError:
            return ""

    return {
        "video_id": video_id,
        "t": t_val,
        "sec": sec_val,
        "cue_id": raw.get("cue_id", "").strip(),
        "cue_start": _opt_float_str(raw.get("cue_start", "")),
        "cue_end": _opt_float_str(raw.get("cue_end", "")),
        "artifact": raw.get("artifact", "").strip(),
        "text": raw.get("text", "").strip(),
        "note": raw.get("note", "").strip(),
    }


def lookup_current_artifact(video_id: str, subtitles_dir: Path | None) -> str | None:
    if subtitles_dir is None:
        return None
    candidates = (
        subtitles_dir / f"{video_id}.json",
        subtitles_dir / "data" / "subtitles" / "videos" / f"{video_id}.json",
        subtitles_dir / "videos" / f"{video_id}.json",
    )
    for p in candidates:
        if p.is_file():
            try:
                payload = json.loads(p.read_text(encoding="utf-8"))
                art = str(payload.get("translation_artifact_id") or "").strip()
                if art:
                    return art
            except Exception:
                return None
    return None


def extract_and_dedupe_reports(
    messages: list[dict[str, Any]],
    *,
    subtitles_dir: Path | None = None,
    online_artifacts: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Parse and deduplicate #HD-SUBERR v1 messages.

    Deduplication rule (Workorder 5.6):
    - Merge reports with identical `(video_id, cue_id)` when `cue_id` is non-empty.
    - When `cue_id` is empty, merge reports with identical `video_id` whose `sec`
      differs by at most 3 seconds (`abs(sec - existing.sec) <= 3`).
    """
    sorted_msgs = sorted(
        (m for m in messages if isinstance(m, dict)),
        key=lambda m: int(m.get("id", 0)) if str(m.get("id", "")).isdigit() else 0,
    )

    by_cue_key: dict[tuple[str, str], dict[str, Any]] = {}
    no_cue_buckets: dict[str, list[dict[str, Any]]] = {}
    ordered_items: list[dict[str, Any]] = []
    max_message_id: int | None = None

    for msg in sorted_msgs:
        msg_id_raw = msg.get("id")
        msg_id = int(msg_id_raw) if isinstance(msg_id_raw, int) or str(msg_id_raw).isdigit() else None
        if msg_id is not None:
            max_message_id = msg_id if max_message_id is None else max(max_message_id, msg_id)

        parsed = parse_suberr_body(str(msg.get("body") or ""))
        if not parsed:
            continue

        video_id = parsed["video_id"]
        cue_id = parsed["cue_id"]
        sec = parsed["sec"]
        note = parsed["note"]

        target_item: dict[str, Any] | None = None
        if cue_id:
            target_item = by_cue_key.get((video_id, cue_id))
        else:
            for candidate in no_cue_buckets.get(video_id, []):
                if abs(int(candidate["sec"]) - sec) <= 3:
                    target_item = candidate
                    break

        if target_item is not None:
            target_item["report_count"] += 1
            if note and note not in target_item["_notes"]:
                target_item["_notes"].append(note)
                target_item["note"] = " / ".join(target_item["_notes"])
            if not target_item["text"] and parsed["text"]:
                target_item["text"] = parsed["text"]
            if not target_item["artifact"] and parsed["artifact"]:
                target_item["artifact"] = parsed["artifact"]
            continue

        current_art = None
        if online_artifacts and video_id in online_artifacts:
            current_art = online_artifacts[video_id]
        elif subtitles_dir is not None:
            current_art = lookup_current_artifact(video_id, subtitles_dir)

        artifact_status = ""
        if current_art and parsed["artifact"] and parsed["artifact"] != current_art:
            artifact_status = "字幕已更新，需重新確認"

        entry: dict[str, Any] = {
            "message_id": msg_id,
            "created_at": str(msg.get("created_at") or ""),
            "video_id": video_id,
            "sec": sec,
            "t": parsed["t"],
            "cue_id": cue_id,
            "cue_start": parsed["cue_start"],
            "cue_end": parsed["cue_end"],
            "artifact": parsed["artifact"],
            "text": parsed["text"],
            "note": note,
            "report_count": 1,
            "artifact_status": artifact_status,
            "_notes": [note] if note else [],
        }
        ordered_items.append(entry)
        if cue_id:
            by_cue_key[(video_id, cue_id)] = entry
        else:
            no_cue_buckets.setdefault(video_id, []).append(entry)

    cleaned_items = []
    for item in ordered_items:
        out = {k: v for k, v in item.items() if not k.startswith("_")}
        cleaned_items.append(out)

    return {
        "next_after_id": max_message_id,
        "total_messages_scanned": len(sorted_msgs),
        "unique_report_count": len(cleaned_items),
        "items": cleaned_items,
    }


def fetch_incremental_messages(
    api_base: str,
    *,
    after_id: int | None = None,
    limit: int = 50,
    max_pages: int = 10,
) -> tuple[list[dict[str, Any]], int | None]:
    base = api_base.rstrip("/")
    collected: list[dict[str, Any]] = []
    cursor = after_id

    for _ in range(max(1, max_pages)):
        qs: dict[str, str] = {"limit": str(max(1, min(50, limit)))}
        if cursor is not None:
            qs["after_id"] = str(cursor)
        url = f"{base}{DEFAULT_MESSAGES_PATH}?{urllib.parse.urlencode(qs)}"
        req = urllib.request.Request(url, headers={"Accept": "application/json"}, method="GET")
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        msgs = payload.get("messages") or []
        if not isinstance(msgs, list) or not msgs:
            break
        collected.extend(msgs)
        paging = payload.get("paging") or {}
        next_after = paging.get("next_after_id")
        has_more_after = bool(paging.get("has_more_after"))
        if next_after is not None and next_after != cursor:
            cursor = int(next_after)
        else:
            max_seen = max((int(m["id"]) for m in msgs if isinstance(m.get("id"), int)), default=None)
            if max_seen is not None:
                cursor = max_seen
            break
        if not has_more_after:
            break

    return collected, cursor


def render_csv(items: list[dict[str, Any]]) -> str:
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=list(CSV_COLUMNS), extrasaction="ignore")
    writer.writeheader()
    for row in items:
        writer.writerow(row)
    return buf.getvalue()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Parse and deduplicate #HD-SUBERR v1 subtitle error reports.")
    parser.add_argument("--input", type=Path, help="Local JSON file containing messages[] or API response")
    parser.add_argument("--api-base", default=DEFAULT_API_BASE, help="Discussion API base URL (read-only GET)")
    parser.add_argument("--after-id", type=int, default=None, help="Incremental cursor message ID")
    parser.add_argument("--max-pages", type=int, default=5, help="Max incremental pages to fetch")
    parser.add_argument("--subtitles-dir", type=Path, default=None, help="Local subtitle JSON directory for artifact comparison")
    parser.add_argument("--format", choices=("json", "csv"), default="json", help="Output format")
    parser.add_argument("--output", type=Path, default=None, help="Optional output file path (stdout if omitted)")
    args = parser.parse_args(argv)

    if args.input is not None:
        raw_payload = json.loads(args.input.read_text(encoding="utf-8"))
        messages = raw_payload if isinstance(raw_payload, list) else (raw_payload.get("messages") or [])
    else:
        messages, _ = fetch_incremental_messages(
            args.api_base,
            after_id=args.after_id,
            max_pages=args.max_pages,
        )

    result = extract_and_dedupe_reports(messages, subtitles_dir=args.subtitles_dir)
    if args.after_id is not None and result["next_after_id"] is None:
        result["next_after_id"] = args.after_id

    output_text = (
        render_csv(result["items"])
        if args.format == "csv"
        else json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    )

    if args.output is not None:
        args.output.write_text(output_text, encoding="utf-8")
    else:
        sys.stdout.write(output_text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
