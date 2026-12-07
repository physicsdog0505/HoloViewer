"""Mechanical public-repository hygiene and security boundary checks.

Replaces prose-only safety rules from AGENTS.md / HOLOVIEWER_PROJECT_GUIDELINES.md
with deterministic, executable checks.
"""
from __future__ import annotations

import re
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent

SECRET_PATTERNS = (
    re.compile(r"AIza[0-9A-Za-z_-]{20,}"),
    re.compile(r"gh[pousr]_[0-9A-Za-z]{20,}"),
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    re.compile(r"\bsk-[A-Za-z0-9]{20,}\b"),
)

FORBIDDEN_EXTENSIONS = {".sqlite", ".sqlite3", ".db", ".pem", ".key"}
PRIVATE_PATH_PATTERN = re.compile(r"/Users/[A-Za-z0-9._-]+/")


def _tracked_files() -> list[Path]:
    result = subprocess.run(
        ["git", "ls-files"],
        cwd=ROOT,
        check=True,
        text=True,
        capture_output=True,
    )
    return [ROOT / line for line in result.stdout.splitlines() if line.strip()]


class PublicRepoHygieneTests(unittest.TestCase):
    def test_no_forbidden_database_or_secret_files(self):
        offenders = []
        for path in _tracked_files():
            if path.suffix.lower() in FORBIDDEN_EXTENSIONS:
                offenders.append(path.relative_to(ROOT).as_posix())
            if path.name == ".env" or path.name.startswith(".env."):
                offenders.append(path.relative_to(ROOT).as_posix())
        self.assertEqual(offenders, [], f"Forbidden private/runtime files tracked: {offenders}")

    def test_no_secrets_or_private_home_paths(self):
        offenders = []
        for path in _tracked_files():
            if not path.is_file():
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                continue
            rel = path.relative_to(ROOT).as_posix()
            for pattern in SECRET_PATTERNS:
                if pattern.search(text):
                    offenders.append(f"{rel}: matched secret pattern {pattern.pattern}")
            if PRIVATE_PATH_PATTERN.search(text):
                offenders.append(f"{rel}: contains private /Users/<name>/ path")
        self.assertEqual(offenders, [], f"Hygiene violations: {offenders}")

    def test_core_frontend_modules_forbid_unsafe_dom_and_eval(self):
        for rel in ("site/assets/app.js", "site/assets/vod-subtitle-core.js"):
            path = ROOT / rel
            if not path.is_file():
                continue
            text = path.read_text(encoding="utf-8")
            for bad in ("eval(", "document.write(", "innerHTML"):
                self.assertNotIn(bad, text, f"{rel} must not use {bad}")

    def test_vod_subtitle_core_js_syntax(self):
        result = subprocess.run(
            ["node", "--check", "site/assets/vod-subtitle-core.js"],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()
