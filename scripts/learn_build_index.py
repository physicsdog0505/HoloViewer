#!/usr/bin/env python3
"""Deterministically build learn-static/data/learn/index.json from validated lessons/*.json."""
from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any

from learn_validate import validate_lesson

LEVEL_ORDER = [
    {"id": "zero", "label": "零基礎入門", "description": "語速偏慢、短句、高頻生活詞，零基礎可順聽"},
    {"id": "basic", "label": "基礎日常", "description": "完整生活小故事、單字與變化句型更豐富"},
    {"id": "natural", "label": "自然雜談", "description": "貼近直播原速的互動與吐槽"},
]
LEVEL_RANK = {item["id"]: i for i, item in enumerate(LEVEL_ORDER)}


def build_index(lessons_dir: Path, textbook_index_path: Path | None = None) -> dict[str, Any]:
    lesson_files = sorted(lessons_dir.glob("*.json"))
    loaded: list[dict[str, Any]] = []
    for path in lesson_files:
        data = json.loads(path.read_text(encoding="utf-8"))
        errs = validate_lesson(data, path.name, strict_counts=True)
        if errs:
            raise ValueError("\n".join(errs))
        loaded.append(data)

    # Sort: zero -> basic -> natural, then karaoke-enabled first, then id
    loaded.sort(
        key=lambda d: (
            LEVEL_RANK.get(d["meta"]["level"], 99),
            0 if any(s.get("tokens") for s in d.get("subtitles", [])) else 1,
            d["id"],
        )
    )

    members_map: dict[str, dict[str, str]] = {}
    situations_map: dict[str, dict[str, Any]] = {}
    topics_map: dict[str, dict[str, Any]] = {}
    unit_lessons_map: dict[str, list[dict[str, str]]] = {}
    lesson_summaries: list[dict[str, Any]] = []

    for lesson in loaded:
        lid = lesson["id"]
        meta = lesson["meta"]
        mid = meta["member_id"]
        if mid not in members_map:
            members_map[mid] = {
                "id": mid,
                "name": meta["member_name"],
                "nickname": meta.get("member_nickname", meta["member_name"]),
                "accent": meta.get("member_accent", "#A65788"),
            }

        has_karaoke = any(bool(sub.get("tokens")) for sub in lesson.get("subtitles", []))
        vocab_terms: list[str] = []
        search_chunks: list[str] = [
            meta.get("title", ""),
            meta.get("summary", ""),
            meta.get("member_name", ""),
            meta.get("member_nickname", ""),
            meta.get("level_label", ""),
            meta.get("learning_outcome", ""),
        ]
        for card in lesson.get("cards", []):
            search_chunks.append(card.get("quote_ja", ""))
            search_chunks.append(card.get("quote_zh", ""))
            for v in card.get("vocab", []):
                vocab_terms.append(v.get("word", ""))
                search_chunks.append(v.get("word", ""))
                search_chunks.append(v.get("meaning", ""))
            for g in card.get("grammar", []):
                search_chunks.append(g.get("pattern", ""))
                search_chunks.append(g.get("meaning", ""))
            if card.get("primary"):
                search_chunks.append(card["primary"].get("term", ""))
                search_chunks.append(card["primary"].get("meaning", ""))

        sit_ids: list[str] = []
        for sit in meta.get("situations", []):
            sid = sit["id"]
            sit_ids.append(sid)
            if sid not in situations_map:
                situations_map[sid] = {
                    "id": sid,
                    "title": sit["title"],
                    "description": sit.get("description", ""),
                    "items": [],
                }
            situations_map[sid]["items"].append(
                {"lesson_id": lid, "usage_note": sit.get("usage_note", "")}
            )

        topic_ids: list[str] = []
        for top in meta.get("topics", []):
            tid = top["id"]
            topic_ids.append(tid)
            if tid not in topics_map:
                topics_map[tid] = {
                    "id": tid,
                    "title": top["title"],
                    "description": top.get("description", ""),
                    "items": [],
                }
            topics_map[tid]["items"].append(
                {"lesson_id": lid, "usage_note": top.get("usage_note", "")}
            )

        vocab_count = meta.get("vocab_count") or len({t for t in vocab_terms if t})
        grammar_count = meta.get("grammar_count") or sum(len(c.get("grammar", [])) for c in lesson.get("cards", []))
        tb_units = [str(u) for u in meta.get("textbook_units", []) if str(u).strip()]
        for uid in tb_units:
            unit_lessons_map.setdefault(uid, []).append(
                {
                    "lesson_id": lid,
                    "usage_note": meta.get("learning_outcome", ""),
                }
            )

        lesson_summaries.append(
            {
                "id": lid,
                "title": meta["title"],
                "subtitle": meta.get("subtitle") or meta.get("summary", ""),
                "member_id": mid,
                "member_name": meta["member_name"],
                "member_nickname": meta.get("member_nickname", meta["member_name"]),
                "member_accent": meta.get("member_accent", "#A65788"),
                "level": meta["level"],
                "level_label": meta["level_label"],
                "week": meta.get("week"),
                "textbook_units": tb_units,
                "duration_sec": meta.get("duration_sec") or round(meta["clip_end"] - meta["clip_start"]),
                "vocab_count": vocab_count,
                "grammar_count": grammar_count,
                "has_karaoke": has_karaoke,
                "learning_outcome": meta.get("learning_outcome", ""),
                "video_id": meta["video_id"],
                "video_title": meta.get("video_title", ""),
                "clip_start": meta["clip_start"],
                "clip_end": meta["clip_end"],
                "thumbnail": f"https://i.ytimg.com/vi/{meta['video_id']}/hqdefault.jpg",
                "situations": sit_ids,
                "topics": topic_ids,
                "key_points": meta.get("key_points", []),
                "search_text": " ".join(chunk for chunk in search_chunks if chunk),
            }
        )

    tb_idx_file = textbook_index_path or (lessons_dir.parents[1] / "textbook" / "index.json")
    curriculum_units: list[dict[str, Any]] = []
    if tb_idx_file.is_file():
        tb_data = json.loads(tb_idx_file.read_text(encoding="utf-8"))
        for u in tb_data.get("units", []):
            uid = u["id"]
            items = unit_lessons_map.get(uid, [])
            if items:
                wk_prefix = f"Week {u['week']} · " if u.get("week") else ""
                curriculum_units.append(
                    {
                        "id": f"curr-{uid}",
                        "unit_id": uid,
                        "title": f"{wk_prefix}{u['badge']}：{u['title']}",
                        "description": u.get("can_do", ""),
                        "items": items,
                    }
                )

    present_levels = {item["level"] for item in lesson_summaries}
    tz_tpe = timezone(timedelta(hours=8))
    return {
        "version": 1,
        "updated_at": datetime.now(tz_tpe).isoformat(timespec="seconds"),
        "levels": [lvl for lvl in LEVEL_ORDER if lvl["id"] in present_levels],
        "members": list(members_map.values()),
        "curriculum_units": curriculum_units,
        "situations": list(situations_map.values()),
        "topics": list(topics_map.values()),
        "lessons": lesson_summaries,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Build learn-static/data/learn/index.json from lessons/*.json")
    parser.add_argument(
        "--lessons-dir",
        type=Path,
        default=Path("learn-static/data/learn/lessons"),
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=Path("learn-static/data/learn/index.json"),
    )
    args = parser.parse_args()
    index = build_index(args.lessons_dir)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Built {args.out} with {len(index['lessons'])} lesson(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
