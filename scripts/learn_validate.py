#!/usr/bin/env python3
"""Deterministic quality gate for Japanese learning lessons authored by any agent."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

VALID_LEVELS = {"zero", "basic", "natural"}


def _compact_ja(text: str) -> str:
    return "".join(ch for ch in text if not ch.isspace())


def validate_lesson(lesson: dict[str, Any], source_name: str = "<memory>", strict_counts: bool = False) -> list[str]:
    errors: list[str] = []
    if lesson.get("version") != 1:
        errors.append(f"{source_name}: version must be 1")
    lid = str(lesson.get("id", "")).strip()
    if not lid:
        errors.append(f"{source_name}: missing id")

    meta = lesson.get("meta")
    if not isinstance(meta, dict):
        return errors + [f"{source_name}: missing meta object"]

    for key in ("title", "summary", "member_id", "member_name", "video_id", "level", "level_label"):
        if not str(meta.get(key, "")).strip():
            errors.append(f"{source_name}: meta.{key} is required")

    if meta.get("level") not in VALID_LEVELS:
        errors.append(f"{source_name}: meta.level must be one of {sorted(VALID_LEVELS)}")

    clip_start = meta.get("clip_start")
    clip_end = meta.get("clip_end")
    if not isinstance(clip_start, (int, float)) or not isinstance(clip_end, (int, float)) or clip_start >= clip_end:
        errors.append(f"{source_name}: invalid clip_start/clip_end")
        clip_start, clip_end = 0.0, 999999.0

    subtitles = lesson.get("subtitles")
    if not isinstance(subtitles, list) or not subtitles:
        errors.append(f"{source_name}: subtitles must be a non-empty list")
        subtitles = []

    prev_start = -1.0
    for idx, sub in enumerate(subtitles):
        st, en = sub.get("start"), sub.get("end")
        if not isinstance(st, (int, float)) or not isinstance(en, (int, float)) or st >= en:
            errors.append(f"{source_name}: subtitle[{idx}] invalid start/end")
            continue
        if st < prev_start:
            errors.append(f"{source_name}: subtitle[{idx}] start {st} precedes previous {prev_start}")
        prev_start = st
        if st < clip_start - 1.0 or en > clip_end + 2.0:
            errors.append(f"{source_name}: subtitle[{idx}] [{st}, {en}] outside clip [{clip_start}, {clip_end}]")
        if not str(sub.get("ja", "")).strip() or not str(sub.get("zh", "")).strip():
            errors.append(f"{source_name}: subtitle[{idx}] requires both ja and zh")

        tokens = sub.get("tokens")
        if tokens is not None:
            if not isinstance(tokens, list) or not tokens:
                errors.append(f"{source_name}: subtitle[{idx}].tokens must be a non-empty list when present")
            else:
                prev_tok_start = -1.0
                joined = []
                for t_idx, tok in enumerate(tokens):
                    tst, ten = tok.get("start"), tok.get("end")
                    if not isinstance(tst, (int, float)) or not isinstance(ten, (int, float)) or tst >= ten:
                        errors.append(f"{source_name}: subtitle[{idx}].tokens[{t_idx}] invalid start/end")
                    elif tst < prev_tok_start - 0.01:
                        errors.append(f"{source_name}: subtitle[{idx}].tokens[{t_idx}] non-monotonic start")
                    else:
                        prev_tok_start = tst
                    joined.append(str(tok.get("text", "")))
                if _compact_ja("".join(joined)) != _compact_ja(str(sub.get("ja", ""))):
                    errors.append(f"{source_name}: subtitle[{idx}].tokens text mismatch with ja")

    if subtitles and isinstance(subtitles[-1].get("end"), (int, float)):
        tail_gap = clip_end - subtitles[-1]["end"]
        if tail_gap > 5.0:
            errors.append(f"{source_name}: clip_end ({clip_end}) leaves {tail_gap:.1f}s dead tail after last subtitle ({subtitles[-1]['end']})")

    cards = lesson.get("cards")
    if not isinstance(cards, list) or not cards:
        errors.append(f"{source_name}: cards must be a non-empty list")
        cards = []

    prev_anchor = -1.0
    for idx, card in enumerate(cards):
        anchor = card.get("anchor_sec")
        l_start, l_end = card.get("listen_start"), card.get("listen_end")
        if not isinstance(anchor, (int, float)) or anchor < prev_anchor:
            errors.append(f"{source_name}: card[{idx}] invalid or non-monotonic anchor_sec")
        else:
            prev_anchor = anchor
        if not isinstance(l_start, (int, float)) or not isinstance(l_end, (int, float)) or l_start >= l_end:
            errors.append(f"{source_name}: card[{idx}] invalid listen_start/listen_end")
        if not str(card.get("quote_ja", "")).strip() or not str(card.get("quote_zh", "")).strip():
            errors.append(f"{source_name}: card[{idx}] requires quote_ja and quote_zh")
        has_full = isinstance(card.get("breakdown"), list) and len(card["breakdown"]) > 0 and isinstance(card.get("grammar"), list) and len(card["grammar"]) > 0
        has_legacy = isinstance(card.get("primary"), dict)
        if not (has_full or has_legacy):
            errors.append(f"{source_name}: card[{idx}] must include breakdown+grammar (or legacy primary)")

    if cards and strict_counts:
        actual_vocab = sum(len(c.get("vocab", [])) for c in cards if isinstance(c, dict))
        actual_grammar = sum(len(c.get("grammar", [])) for c in cards if isinstance(c, dict))
        if isinstance(meta.get("vocab_count"), int) and meta["vocab_count"] != actual_vocab:
            errors.append(f"{source_name}: [count] meta.vocab_count ({meta['vocab_count']}) != actual cards vocab ({actual_vocab})")
        if isinstance(meta.get("grammar_count"), int) and meta["grammar_count"] != actual_grammar:
            errors.append(f"{source_name}: [count] meta.grammar_count ({meta['grammar_count']}) != actual cards grammar ({actual_grammar})")

    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate Japanese learning lesson JSON files.")
    parser.add_argument("paths", nargs="+", type=Path, help="Lesson JSON files or directories containing them")
    parser.add_argument("--strict-counts", action="store_true", help="Fail if meta.vocab_count/grammar_count differ from card totals")
    args = parser.parse_args()

    files: list[Path] = []
    for p in args.paths:
        if p.is_dir():
            files.extend(sorted(p.glob("*.json")))
        else:
            files.append(p)

    all_errors: list[str] = []
    for path in files:
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:
            all_errors.append(f"{path}: invalid JSON ({exc})")
            continue
        errs = validate_lesson(data, path.name, strict_counts=args.strict_counts)
        all_errors.extend(errs)

    if all_errors:
        for err in all_errors:
            print(f"FAIL: {err}", file=sys.stderr)
        return 1

    print(f"OK: validated {len(files)} lesson file(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
