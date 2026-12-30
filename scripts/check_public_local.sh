#!/bin/sh
set -eu

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$ROOT"

echo "== Python =="
python3 -B -m py_compile vod_subtitle_publisher.py test_public_smoke.py test_vod_subtitle_assets.py scripts/sync_ai_guide.py scripts/sync_site_shell.py
python3 -B -m unittest -v test_public_smoke test_vod_subtitle_assets

echo "== AI Guide (informational) & Site Shell Sync =="
python3 -B scripts/sync_ai_guide.py --check || true
python3 -B scripts/sync_site_shell.py --check
python3 -B -m unittest -v test_ai_guide_discovery

echo "== JavaScript & Outcome Audit =="
node --check site/assets/app.js
node --check site/assets/config.js
node --check site/assets/vod-subtitle-core.js
node --check site/assets/viewer-standalone.js
node test_vod_subtitle_core.js
node test_frontend_behavioral_outcomes.mjs

echo "PASS: local Public preflight"
