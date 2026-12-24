#!/usr/bin/env python3
"""Automated QA validator for outsourced Talent Curation outputs.

Checks every completed batch in `<pack-dir>/outputs/*.json` against:
  1. Valid JSON syntax and schema
  2. Strict 1:1 video_id coverage against `<pack-dir>/batches/*.json` (no missing, no hallucinated IDs)
  3. Allowed category and game_genre enums from `scripts/talent_game_taxonomy.json`
  4. Non-game items must have null game_id / game_name / game_genre
  5. Allowed collab slugs from `oshi-registry-all-68.json` (and no self-collab)
  6. Non-empty summary_zh
  7. Reports any new game_ids not yet in `talent_game_taxonomy.json` for taxonomy review
"""

from __future__ import annotations

import argparse
import collections
import json
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_REGISTRY = REPO_ROOT / "site" / "assets" / "oshi" / "oshi-registry-all-68.json"
DEFAULT_TAXONOMY = REPO_ROOT / "scripts" / "talent_game_taxonomy.json"

from export_talent_curation_pack import load_registry, load_taxonomy


def validate_pack(pack_dir: Path, taxonomy: dict[str, Any], valid_slugs: set[str]) -> tuple[list[str], list[str], dict[str, int]]:
    errors: list[str] = []
    warnings: list[str] = []
    new_games: collections.Counter[str] = collections.Counter()

    queue_path = pack_dir / "QUEUE.json"
    if not queue_path.exists():
        return [f"Missing QUEUE.json in {pack_dir}"], [], {}

    queue = json.loads(queue_path.read_text(encoding="utf-8"))
    talent_slug = str(queue.get("talent") or pack_dir.name)
    allowed_cats = set(taxonomy.get("allowed_categories") or [])
    allowed_genres = set(taxonomy.get("allowed_game_genres") or [])
    known_games = set((taxonomy.get("games") or {}).keys())

    completed_batches = 0
    total_items_checked = 0

    for b in queue.get("batches") or []:
        bid = b["batch_id"]
        in_path = pack_dir / b["input_file"]
        out_path = pack_dir / "outputs" / b["output_file"]
        if not out_path.exists():
            continue

        completed_batches += 1
        if not in_path.exists():
            errors.append(f"[{bid}] Input batch missing: {in_path}")
            continue

        in_data = json.loads(in_path.read_text(encoding="utf-8"))
        expected_ids = [str(it["video_id"]) for it in (in_data.get("items") or [])]
        expected_set = set(expected_ids)

        try:
            out_data = json.loads(out_path.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"[{bid}] Invalid JSON in {out_path.name}: {exc}")
            continue

        out_items = out_data.get("items") if isinstance(out_data, dict) else out_data
        if not isinstance(out_items, list):
            errors.append(f"[{bid}] Output must contain an 'items' list")
            continue

        seen_ids: set[str] = set()
        for idx, it in enumerate(out_items):
            if not isinstance(it, dict):
                errors.append(f"[{bid}] item[{idx}] is not an object")
                continue
            vid = str(it.get("video_id") or "")
            if not vid:
                errors.append(f"[{bid}] item[{idx}] missing video_id")
                continue
            if vid in seen_ids:
                errors.append(f"[{bid}] duplicate video_id: {vid}")
            seen_ids.add(vid)
            total_items_checked += 1

            cat = it.get("category")
            if cat not in allowed_cats:
                errors.append(f"[{bid}] {vid}: invalid category {cat!r}")

            gid = it.get("game_id")
            gname = it.get("game_name")
            ggenre = it.get("game_genre")
            if cat != "game":
                if gid is not None or gname is not None or ggenre is not None:
                    errors.append(f"[{bid}] {vid}: category={cat} must have null game_id/game_name/game_genre")
            else:
                if not gid or not isinstance(gid, str):
                    errors.append(f"[{bid}] {vid}: category=game missing valid string game_id")
                elif gid not in known_games:
                    new_games[f"{gid} ({gname or '?'})"] += 1
                if ggenre not in allowed_genres:
                    errors.append(f"[{bid}] {vid}: invalid game_genre {ggenre!r}")

            collabs = it.get("collabs")
            if not isinstance(collabs, list):
                errors.append(f"[{bid}] {vid}: collabs must be a list")
            else:
                for c in collabs:
                    cs = str(c)
                    if cs == talent_slug:
                        errors.append(f"[{bid}] {vid}: collabs must not include self ({talent_slug})")
                    elif cs not in valid_slugs:
                        warnings.append(f"[{bid}] {vid}: unknown collab slug {cs!r}")

            summary = str(it.get("summary_zh") or "").strip()
            if not summary:
                warnings.append(f"[{bid}] {vid}: empty summary_zh")

        missing = expected_set - seen_ids
        extra = seen_ids - expected_set
        if missing:
            errors.append(f"[{bid}] missing {len(missing)} video_ids (e.g. {sorted(missing)[:5]})")
        if extra:
            errors.append(f"[{bid}] hallucinated/extra {len(extra)} video_ids (e.g. {sorted(extra)[:5]})")

    stats = {
        "total_batches": len(queue.get("batches") or []),
        "completed_batches": completed_batches,
        "items_checked": total_items_checked,
        "new_game_ids": len(new_games),
    }
    if new_games:
        top_new = ", ".join(f"{k}×{v}" for k, v in new_games.most_common(12))
        warnings.append(f"New game_ids not in talent_game_taxonomy.json: {top_new}")
    return errors, warnings, stats


def main() -> None:
    parser = argparse.ArgumentParser(description="Validate outsourced talent curation outputs.")
    parser.add_argument("pack_dir", type=Path, help="Path to a talent curation pack directory (containing QUEUE.json)")
    parser.add_argument("--registry", type=Path, default=DEFAULT_REGISTRY)
    parser.add_argument("--taxonomy", type=Path, default=DEFAULT_TAXONOMY)
    args = parser.parse_args()

    registry = load_registry(args.registry)
    taxonomy = load_taxonomy(args.taxonomy)
    valid_slugs = {m["slug"] for m in registry}

    errors, warnings, stats = validate_pack(args.pack_dir, taxonomy, valid_slugs)
    print(f"Validated {args.pack_dir}: {stats['completed_batches']}/{stats['total_batches']} batches completed, {stats['items_checked']} items checked.")
    if warnings:
        print(f"\nWarnings ({len(warnings)}):")
        for w in warnings[:30]:
            print(f"  - {w}")
    if errors:
        print(f"\nERRORS ({len(errors)}):")
        for e in errors[:50]:
            print(f"  ! {e}")
        sys.exit(1)
    print("PASS: All completed batches passed QA checks.")


if __name__ == "__main__":
    main()
