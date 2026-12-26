#!/usr/bin/env python3
"""Validate Holodocchi Japanese Foundation Textbook static JSON data."""
from __future__ import annotations

import json
import sys
from pathlib import Path


def validate_textbook_dir(base_dir: Path) -> list[str]:
    errors: list[str] = []
    index_path = base_dir / "index.json"
    units_dir = base_dir / "units"

    if not index_path.is_file():
        return [f"Missing index.json at {index_path}"]

    index_data = json.loads(index_path.read_text(encoding="utf-8"))
    units_meta = index_data.get("units")
    if not isinstance(units_meta, list) or not units_meta:
        errors.append("index.json must contain a non-empty 'units' list")
        return errors

    seen_ids: set[str] = set()
    for meta in units_meta:
        uid = meta.get("id")
        if not uid or uid in seen_ids:
            errors.append(f"Invalid or duplicate unit id in index.json: {uid!r}")
            continue
        seen_ids.add(uid)

        unit_path = units_dir / f"{uid}.json"
        if not unit_path.is_file():
            errors.append(f"Missing unit file: {unit_path}")
            continue

        unit = json.loads(unit_path.read_text(encoding="utf-8"))
        prefix = f"{uid}.json"

        for field in ("id", "badge", "title", "level", "can_do", "overview"):
            if not unit.get(field):
                errors.append(f"{prefix}: missing required field '{field}'")

        if unit.get("status") == "draft":
            errors.append(f"{prefix}: unit must not remain in draft status")

        listening = unit.get("listening_phrases") or []
        if len(listening) < 18:
            errors.append(f"{prefix}: listening_phrases must have >= 18 items (got {len(listening)})")
        for lp_idx, lp in enumerate(listening, 1):
            for f in ("ja", "reading", "zh", "category"):
                if not lp.get(f):
                    errors.append(f"{prefix}: listening_phrases #{lp_idx} missing '{f}'")

        patterns = unit.get("patterns") or []
        if not patterns:
            errors.append(f"{prefix}: patterns must be non-empty")
        for p_idx, p in enumerate(patterns, 1):
            for f in ("id", "formula", "meaning", "explanation"):
                if not p.get(f):
                    errors.append(f"{prefix}: pattern #{p_idx} missing '{f}'")
            comps = p.get("comparisons") or []
            if len(comps) < 2:
                errors.append(f"{prefix}: pattern #{p_idx} must have >= 2 comparisons")
            for c_idx, c in enumerate(comps, 1):
                for f in ("style", "ja", "reading", "zh"):
                    if not c.get(f):
                        errors.append(f"{prefix}: pattern #{p_idx} comparison #{c_idx} missing '{f}'")
                if not c.get("chunks"):
                    errors.append(f"{prefix}: pattern #{p_idx} comparison #{c_idx} missing word-by-word 'chunks'")

        vocab_groups = unit.get("vocab_groups") or []
        vocab_total = 0
        for g_idx, g in enumerate(vocab_groups, 1):
            items = g.get("items") or []
            if not items:
                errors.append(f"{prefix}: vocab_group #{g_idx} has no items")
            vocab_total += len(items)
            for v_idx, v in enumerate(items, 1):
                for f in ("word", "reading", "pos", "meaning"):
                    if not v.get(f):
                        errors.append(f"{prefix}: vocab_group #{g_idx} item #{v_idx} missing '{f}'")

        dialogues = unit.get("dialogues") or {}
        for mode in ("polite", "stream"):
            d = dialogues.get(mode) or {}
            lines = d.get("lines") or []
            if len(lines) < 2:
                errors.append(f"{prefix}: dialogues.{mode}.lines must have >= 2 lines")
            for l_idx, line in enumerate(lines, 1):
                for f in ("speaker", "ja", "reading", "zh"):
                    if not line.get(f):
                        errors.append(f"{prefix}: dialogues.{mode} line #{l_idx} missing '{f}'")
                if not line.get("chunks"):
                    errors.append(f"{prefix}: dialogues.{mode} line #{l_idx} missing word-by-word 'chunks'")

        chats = unit.get("live_chat_phrases") or []
        if len(chats) < 3:
            errors.append(f"{prefix}: live_chat_phrases must have >= 3 items")
        for c_idx, ch in enumerate(chats, 1):
            for f in ("ja", "reading", "zh", "when", "tone"):
                if not ch.get(f):
                    errors.append(f"{prefix}: live_chat_phrases #{c_idx} missing '{f}'")

        quiz = unit.get("quiz") or []
        if len(quiz) < 5:
            errors.append(f"{prefix}: quiz must have >= 5 questions")
        seen_qids: set[str] = set()
        for q_idx, q in enumerate(quiz, 1):
            qid = q.get("id")
            if not qid or qid in seen_qids:
                errors.append(f"{prefix}: quiz #{q_idx} invalid/duplicate id {qid!r}")
            seen_qids.add(qid)
            opts = q.get("options") or []
            ans = q.get("answer_index")
            if len(opts) < 2:
                errors.append(f"{prefix}: quiz #{q_idx} needs >= 2 options")
            if not isinstance(ans, int) or not (0 <= ans < len(opts)):
                errors.append(f"{prefix}: quiz #{q_idx} invalid answer_index {ans!r}")
            if not q.get("question") or not q.get("explanation"):
                errors.append(f"{prefix}: quiz #{q_idx} missing question or explanation")

        if meta.get("pattern_count") != len(patterns):
            errors.append(f"{prefix}: index pattern_count={meta.get('pattern_count')} != {len(patterns)}")
        if meta.get("vocab_count") != vocab_total:
            errors.append(f"{prefix}: index vocab_count={meta.get('vocab_count')} != {vocab_total}")
        if meta.get("listening_count") is not None and meta.get("listening_count") != len(listening):
            errors.append(f"{prefix}: index listening_count={meta.get('listening_count')} != {len(listening)}")
        if meta.get("quiz_count") != len(quiz):
            errors.append(f"{prefix}: index quiz_count={meta.get('quiz_count')} != {len(quiz)}")

    return errors


def main() -> int:
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("learn-static/data/textbook")
    errors = validate_textbook_dir(target)
    if errors:
        for e in errors:
            print(f"ERROR: {e}", file=sys.stderr)
        return 1
    print(f"OK: validated textbook data in {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
