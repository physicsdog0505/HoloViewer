"""Tests for the Holodocchi Hololive Japanese Foundation Textbook (/textbook/)."""
from __future__ import annotations

import json
import subprocess
import unittest
from pathlib import Path

from scripts.textbook_validate import validate_textbook_dir

ROOT = Path(__file__).resolve().parent


class HololiveTextbookTests(unittest.TestCase):
    def test_textbook_data_valid(self):
        errors = validate_textbook_dir(ROOT / "learn-static" / "data" / "textbook")
        self.assertEqual(errors, [], f"Textbook validation failed: {errors}")

    def test_textbook_js_syntax_and_dom_safety(self):
        for rel in ("site/assets/textbook-core.js", "site/assets/textbook.js"):
            path = ROOT / rel
            self.assertTrue(path.is_file(), f"Missing {rel}")
            text = path.read_text(encoding="utf-8")
            for forbidden in ("innerHTML", "eval(", "document.write("):
                self.assertNotIn(forbidden, text, f"{rel} must not use {forbidden}")
            res = subprocess.run(
                ["node", "--check", rel],
                cwd=ROOT,
                capture_output=True,
                text=True,
            )
            self.assertEqual(res.returncode, 0, f"{rel} syntax error: {res.stderr}")

    def test_textbook_core_helpers(self):
        script = """
const assert = require('assert');
const Core = require('./site/assets/textbook-core.js');

const localCfg = Core.resolveTextbookAssetConfig(
  { japaneseTextbook: { base: 'https://example.workers.dev', localPreviewBase: '/learn-static' } },
  { hostname: '127.0.0.1' }
);
assert.strictEqual(localCfg.base, '/learn-static');

const prodCfg = Core.resolveTextbookAssetConfig(
  { japaneseTextbook: { base: 'https://example.workers.dev/', localPreviewBase: '/learn-static' } },
  { hostname: 'holodocchi.com' }
);
assert.strictEqual(prodCfg.base, 'https://example.workers.dev');
assert.strictEqual(Core.buildUnitUrl(prodCfg, 'unit-1'), 'https://example.workers.dev/data/textbook/units/unit-1.json');

assert.strictEqual(Core.getUnitIdFromSearch('?unit=unit-3'), 'unit-3');
assert.strictEqual(Core.getUnitIdFromSearch(''), '');

const units = [
  { id: 'unit-1', week: 1, badge: 'Unit 1', title: '打招呼', level: '零基礎入門', can_do: '開台', grammar_focus: ['～が好き'], featured_members: ['大空スバル'] },
  { id: 'unit-9', week: 5, badge: 'Unit 9', title: '萬用て形', level: '基礎日常', can_do: '應援', grammar_focus: ['～てください'], featured_members: ['百鬼あやめ'] }
];
assert.strictEqual(Core.filterUnits(units, { level: '零基礎入門', query: '' }).length, 1);
assert.strictEqual(Core.filterUnits(units, { level: 'all', week: '5', query: '' })[0].id, 'unit-9');
assert.strictEqual(Core.filterUnits(units, { level: 'all', query: 'て形' })[0].id, 'unit-9');
assert.strictEqual(Core.groupUnitsByWeek(units, [{ week: 1, title: '破冰' }]).length, 2);

const quiz = [
  { id: 'q1', answer_index: 1 },
  { id: 'q2', answer_index: 0 }
];
const partial = Core.scoreQuiz(quiz, { q1: 1 });
assert.deepStrictEqual(partial, { total: 2, answered: 1, correct: 1, completed: false });
const done = Core.scoreQuiz(quiz, { q1: 1, q2: 2 });
assert.deepStrictEqual(done, { total: 2, answered: 2, correct: 1, completed: true });
console.log('CORE_OK');
"""
        res = subprocess.run(
            ["node", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertIn("CORE_OK", res.stdout)

    def test_textbook_page_and_config_registered(self):
        html = (ROOT / "site" / "textbook" / "index.html").read_text(encoding="utf-8")
        self.assertIn("/assets/textbook-core.js", html)
        self.assertIn("/assets/textbook.js", html)
        self.assertIn("/assets/textbook.css", html)

        cfg = (ROOT / "site" / "assets" / "config.js").read_text(encoding="utf-8")
        self.assertIn("japaneseTextbook:", cfg)

        index_data = json.loads((ROOT / "learn-static" / "data" / "textbook" / "index.json").read_text(encoding="utf-8"))
        self.assertEqual(len(index_data["units"]), 16)
        self.assertEqual([u["id"] for u in index_data["units"]], [f"unit-{i}" for i in range(16)])
        total_vocab = sum(u["vocab_count"] for u in index_data["units"])
        total_listening = sum(u.get("listening_count", 0) for u in index_data["units"])
        self.assertGreaterEqual(total_vocab, 600)
        self.assertGreaterEqual(total_listening, 300)

    def test_textbook_lint_mjs_passes(self):
        res = subprocess.run(
            ["node", "scripts/textbook-lint.mjs", "learn-static/data/textbook"],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        self.assertEqual(res.returncode, 0, res.stderr + res.stdout)
        self.assertIn("OK: linted 16 units", res.stdout)

    def test_reference_json_files_and_kana_counts(self):
        ref_dir = ROOT / "learn-static" / "data" / "textbook" / "reference"
        kana = json.loads((ref_dir / "kana.json").read_text(encoding="utf-8"))
        ime = json.loads((ref_dir / "ime.json").read_text(encoding="utf-8"))
        loanwords = json.loads((ref_dir / "loanwords.json").read_text(encoding="utf-8"))

        self.assertEqual(kana["id"], "ref-kana")
        self.assertEqual(ime["id"], "ref-ime")
        self.assertEqual(loanwords["id"], "ref-loanwords")

        expected_counts = {"seion": 46, "dakuon": 20, "handakuon": 5, "youon": 33}
        for sec_id, expected in expected_counts.items():
            sec = next((s for s in kana["sections"] if s["id"] == sec_id), None)
            self.assertIsNotNone(sec, f"Missing kana section {sec_id}")
            actual = sum(len(g["cells"]) for g in sec["groups"])
            self.assertEqual(actual, expected, f"kana section {sec_id} count mismatch")

        html = (ROOT / "site" / "textbook" / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="?ref=kana"', html)


if __name__ == "__main__":
    unittest.main()
