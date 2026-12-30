#!/bin/sh
# Final local/CI gate. Same checks run in GitHub Actions.
# Documentation drift (AI guide / llms.txt) is reported as a warning only.
set -eu

ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$ROOT"

echo "== compile =="
python3 -B -m py_compile vod_subtitle_publisher.py scripts/sync_ai_guide.py scripts/sync_site_shell.py

echo "== python unit tests =="
python3 -B -m unittest discover -s . -p 'test_*.py' -v

echo "== node unit tests =="
for test_file in test_*.js test_*.mjs; do
  [ -f "$test_file" ] || continue
  echo "-- $test_file"
  node "$test_file"
done

echo "== syntax =="
node --check site/assets/app.js
node --check site/assets/config.js
node --check site/assets/vod-subtitle-core.js
node --check site/assets/viewer-standalone.js

echo "== site shell / CSP hashes =="
python3 -B scripts/sync_site_shell.py --check

echo "== AI guide (informational) =="
python3 -B scripts/sync_ai_guide.py --check || true

echo "PASS: verify.sh final gate"
