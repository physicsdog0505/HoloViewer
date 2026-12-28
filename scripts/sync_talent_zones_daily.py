#!/usr/bin/env python3
"""Daily auto-sync for all launched HoloDocchi Talent Zones.

Discovers every published talent slug under ~/.holoviewer/talent-static-publication/public/data/talent/*.json,
rebuilds each JSON via scripts/build_talent_zone_index.py (picking up newly ended VODs, Shorts, MVs, and
non-live specials from ~/.holoviewer/hololive_history_66.sqlite3), and deploys holoviewer-talent-static-assets
only when content actually changed.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
BUILDER_SCRIPT = REPO_ROOT / "scripts" / "build_talent_zone_index.py"
PUB_ROOT = Path.home() / ".holoviewer" / "talent-static-publication"
TALENT_JSON_DIR = PUB_ROOT / "public" / "data" / "talent"
CURATED_DIR = PUB_ROOT / "curated"
WRANGLER_CONFIG = PUB_ROOT / "wrangler.json"


def content_digest(json_path: Path) -> tuple[str, dict[str, int], bool]:
    """Hash everything except volatile generated_at so no-op rebuilds skip deploy."""
    if not json_path.exists():
        return "", {}, True
    data = json.loads(json_path.read_text(encoding="utf-8"))
    vods = data.get("vods") or []
    has_unsubtitled = any(not v.get("has_zh_sub") for v in vods)
    stats = {
        "vods": len(vods),
        "mvs": len(data.get("music_videos") or []),
        "non_live": len(data.get("non_live_videos") or []),
        "shorts": sum(1 for x in (data.get("non_live_videos") or []) if x.get("kind") == "shorts"),
    }
    data.pop("generated_at", None)
    canonical = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest(), stats, has_unsubtitled


def discover_talents() -> list[str]:
    if not TALENT_JSON_DIR.exists():
        return []
    return sorted(p.stem for p in TALENT_JSON_DIR.glob("*.json") if not p.name.startswith("_"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Daily auto-sync & deploy for all launched Talent Zones.")
    parser.add_argument("--talents", nargs="*", help="Optional explicit talent slugs; defaults to all published JSONs.")
    parser.add_argument("--force-deploy", action="store_true", help="Deploy even if no JSON content changed.")
    parser.add_argument("--no-deploy", action="store_true", help="Rebuild JSONs only without running wrangler deploy.")
    parser.add_argument("--allow-shrink", action="store_true", help="Pass --allow-shrink to builder (use for intentional reclassifications).")
    args = parser.parse_args()

    talents = args.talents if args.talents else discover_talents()
    if not talents:
        print("[talent-daily-sync] No published talents found.", file=sys.stderr)
        return 1

    ts = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    print(f"[talent-daily-sync] {ts} syncing {len(talents)} talents: {', '.join(talents)}")

    changed: list[str] = []
    failed: list[str] = []

    for slug in talents:
        out_path = TALENT_JSON_DIR / f"{slug}.json"
        before_hash, before_stats, include_unsubtitled = content_digest(out_path)

        cmd = [sys.executable, str(BUILDER_SCRIPT), "--talent", slug, "--out", str(out_path)]
        if include_unsubtitled:
            cmd.append("--include-unsubtitled")
        if args.allow_shrink:
            cmd.append("--allow-shrink")
        curated_slug_dir = CURATED_DIR / slug
        if curated_slug_dir.exists():
            cmd.extend(["--curated-dir", str(curated_slug_dir)])

        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            print(f"  [ERR] {slug}: exit={res.returncode}\n{res.stderr.strip()}", file=sys.stderr)
            failed.append(slug)
            continue

        after_hash, after_stats, _ = content_digest(out_path)
        delta = {k: after_stats.get(k, 0) - before_stats.get(k, 0) for k in ("vods", "mvs", "non_live", "shorts")}
        is_changed = before_hash != after_hash
        if is_changed:
            changed.append(slug)
        tag = "CHANGED" if is_changed else "unchanged"
        print(
            f"  [{tag}] {slug}: vods={after_stats['vods']} ({delta['vods']:+d}), "
            f"mvs={after_stats['mvs']} ({delta['mvs']:+d}), "
            f"non_live={after_stats['non_live']} ({delta['non_live']:+d}, shorts={after_stats['shorts']} {delta['shorts']:+d})"
        )

    if failed:
        print(f"[talent-daily-sync] Failed talents: {', '.join(failed)}", file=sys.stderr)

    if args.no_deploy:
        print("[talent-daily-sync] --no-deploy set; skipping wrangler deploy.")
        return 1 if failed else 0

    if not changed and not args.force_deploy:
        print("[talent-daily-sync] All talent JSONs unchanged; skipping wrangler deploy.")
        return 1 if failed else 0

    print(f"[talent-daily-sync] Deploying holoviewer-talent-static-assets (changed: {', '.join(changed) or 'forced'})...")
    env = os.environ.copy()
    env["PATH"] = f"/opt/homebrew/bin:/usr/local/bin:{env.get('PATH', '')}"
    deploy_res = subprocess.run(
        ["npx", "wrangler", "deploy", "--config", str(WRANGLER_CONFIG)],
        cwd=str(PUB_ROOT),
        env=env,
        capture_output=True,
        text=True,
    )
    if deploy_res.returncode != 0:
        print(f"[talent-daily-sync] wrangler deploy failed:\n{deploy_res.stdout}\n{deploy_res.stderr}", file=sys.stderr)
        return 1

    for line in deploy_res.stdout.splitlines():
        if "Current Version ID:" in line or "Uploaded" in line or "Deployed" in line:
            print(f"  {line.strip()}")
    print("[talent-daily-sync] Done.")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
