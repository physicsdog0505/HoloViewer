"""Offline verification for Japanese Learning MVP static assets and core logic."""
from __future__ import annotations

import json
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LEARN_STATIC = ROOT / "learn-static" / "data" / "learn"


class JapaneseLearningMvpTests(unittest.TestCase):
    def test_index_and_lessons_schema_consistency(self):
        index_path = LEARN_STATIC / "index.json"
        self.assertTrue(index_path.is_file())
        index = json.loads(index_path.read_text(encoding="utf-8"))
        self.assertEqual(index.get("version"), 1)
        lessons = index.get("lessons", [])
        self.assertGreaterEqual(len(lessons), 1)

        lesson_ids = set()
        for entry in lessons:
            lid = entry["id"]
            lesson_ids.add(lid)
            lesson_file = LEARN_STATIC / "lessons" / f"{lid}.json"
            self.assertTrue(lesson_file.is_file(), f"Missing lesson file for {lid}")
            lesson = json.loads(lesson_file.read_text(encoding="utf-8"))
            meta = lesson["meta"]
            self.assertLess(meta["clip_start"], meta["clip_end"])
            self.assertGreaterEqual(len(lesson["subtitles"]), 1)
            self.assertGreaterEqual(len(lesson["cards"]), 1)

            for sub in lesson["subtitles"]:
                self.assertLess(sub["start"], sub["end"])
                self.assertTrue(sub["ja"].strip())
                self.assertTrue(sub["zh"].strip())

            prev_anchor = -1.0
            for card in lesson["cards"]:
                self.assertGreaterEqual(card["anchor_sec"], prev_anchor)
                prev_anchor = card["anchor_sec"]
                self.assertLess(card["listen_start"], card["listen_end"])
                self.assertTrue(card["quote_ja"].strip())
                self.assertTrue(card["quote_zh"].strip())
                self.assertTrue("primary" in card or ("breakdown" in card and "grammar" in card))

        dream = json.loads((LEARN_STATIC / "lessons" / "subaru-dream-surgery.json").read_text(encoding="utf-8"))
        for sub in dream["subtitles"]:
            self.assertGreaterEqual(len(sub.get("tokens", [])), 2)
            for tok in sub["tokens"]:
                self.assertLess(tok["start"], tok["end"])
        for card in dream["cards"]:
            self.assertGreaterEqual(len(card.get("breakdown", [])), 3)
            self.assertGreaterEqual(len(card.get("vocab", [])), 2)
            self.assertGreaterEqual(len(card.get("grammar", [])), 1)

        for group_key in ("curriculum_units", "situations", "topics"):
            for group in index.get(group_key, []):
                for item in group.get("items", []):
                    self.assertIn(item["lesson_id"], lesson_ids)

    def test_learn_js_syntax_and_no_unsafe_dom(self):
        for rel in (
            "site/assets/learn-core.js",
            "site/assets/learn.js",
            "site/assets/learn-srs-core.js",
            "site/assets/learn-studio.js",
        ):
            path = ROOT / rel
            text = path.read_text(encoding="utf-8")
            for bad in ("eval(", "document.write(", "innerHTML"):
                self.assertNotIn(bad, text, f"{rel} must not use {bad}")
            res = subprocess.run(["node", "--check", rel], cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(res.returncode, 0, res.stderr)

    def test_study_packs_flashcards_and_listening_drills(self):
        fc_path = LEARN_STATIC / "flashcards.v1.json"
        ld_path = LEARN_STATIC / "listening-drills.v1.json"
        self.assertTrue(fc_path.is_file(), "Missing flashcards.v1.json")
        self.assertTrue(ld_path.is_file(), "Missing listening-drills.v1.json")
        fc = json.loads(fc_path.read_text(encoding="utf-8"))
        ld = json.loads(ld_path.read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(fc.get("cards", [])), 1000)
        self.assertGreaterEqual(len(ld.get("drills", [])), 200)
        for card in fc["cards"][:50]:
            self.assertTrue(card.get("id") and card.get("word") and card.get("meaning"))
        for drill in ld["drills"][:50]:
            self.assertTrue(drill.get("id") and drill.get("ja") and drill.get("zh"))
            self.assertEqual(len(drill.get("distractors_zh", [])), 3)

    def test_learn_srs_core_in_node(self):
        script = r"""
const assert = require('assert');
const Srs = require('./site/assets/learn-srs-core.js');
const now = 1700000000000;
const again = Srs.computeNextReview(null, 'again', now);
assert.strictEqual(again.status, 'learning');
assert.strictEqual(again.dueAt, now + 10 * 60 * 1000);
const good1 = Srs.computeNextReview(null, 'good', now);
assert.strictEqual(good1.reps, 1);
const good2 = Srs.computeNextReview(good1, 'good', now);
assert.strictEqual(good2.reps, 2);
assert.strictEqual(Srs.normalizeJapaneseAnswer('やってる！ '), 'やってる');
const chk = Srs.checkClozeAnswer(' やってる。', 'やってる', ['やってる']);
assert.strictEqual(chk.correct, true);
console.log('SRS_OK');
"""
        res = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertIn("SRS_OK", res.stdout)

    def test_learn_core_behavior_in_node(self):
        script = r"""
const assert = require('assert');
const Core = require('./site/assets/learn-core.js');

const subs = [
  { start: 10, end: 15, ja: 'A', zh: '甲' },
  { start: 15, end: 22, ja: 'B', zh: '乙' }
];
assert.strictEqual(Core.findActiveSubtitleIndex(subs, 9.9), -1);
assert.strictEqual(Core.findActiveSubtitleIndex(subs, 10.0), 0);
assert.strictEqual(Core.findActiveSubtitleIndex(subs, 15.0), 1);
assert.strictEqual(Core.findActiveSubtitleIndex(subs, 25.0), 1);

const cards = [
  { anchor_sec: 10 },
  { anchor_sec: 18 },
  { anchor_sec: 30 }
];
assert.strictEqual(Core.findActiveCardIndex(cards, 9), 0);
assert.strictEqual(Core.findActiveCardIndex(cards, 18), 1);
assert.strictEqual(Core.findActiveCardIndex(cards, 29.9), 1);
assert.strictEqual(Core.findActiveCardIndex(cards, 31), 2);

const tokens = [
  { text: '夢見', start: 608.12, end: 608.56 },
  { text: 'ない', start: 608.56, end: 608.72 },
  { text: 'のかな？', start: 608.72, end: 609.16 }
];
assert.strictEqual(Core.findActiveTokenIndex(tokens, 608.0), -1);
assert.strictEqual(Core.findActiveTokenIndex(tokens, 608.2), 0);
assert.strictEqual(Core.findActiveTokenIndex(tokens, 608.6), 1);
assert.strictEqual(Core.findActiveTokenIndex(tokens, 609.5), 2);

assert.strictEqual(Core.shouldStopForBounds('sentence', 14.9, { start: 10, end: 15 }), false);
assert.strictEqual(Core.shouldStopForBounds('sentence', 15.0, { start: 10, end: 15 }), true);
assert.strictEqual(Core.shouldStopForBounds('sentence', 420.0, { start: 374, end: 380 }, 1000, 1900), false);
assert.strictEqual(Core.shouldStopForBounds('sentence', 380.1, { start: 374, end: 380 }, 2000, 1900), true);
assert.strictEqual(Core.shouldStopForBounds('full-review', 266.0, { start: 193, end: 266 }), true);
assert.strictEqual(Core.shouldStopForBounds('normal', 999, { start: 10, end: 15 }), false);

assert.strictEqual(Core.shouldAutoPauseAtClipEnd('normal', 426.9, 427, false), false);
assert.strictEqual(Core.shouldAutoPauseAtClipEnd('normal', 427.0, 427, false), true);
assert.strictEqual(Core.shouldAutoPauseAtClipEnd('normal', 427.5, 427, true), false);
assert.strictEqual(Core.shouldAutoPauseAtClipEnd('sentence', 427.5, 427, false), false);

assert.strictEqual(Core.computeCenteredScrollTop(400, 300, 80), 140);
assert.strictEqual(Core.computeCenteredScrollTop(400, 50, 80), 0);

const collected = Core.collectTokensForRange([{ tokens }], 608.1, 609.2);
assert.strictEqual(collected.length, 3);

const cfg = Core.resolveLearnAssetConfig(
  { japaneseLearning: { base: 'https://example.workers.dev', localPreviewBase: '/learn-static' } },
  { hostname: '192.168.1.10', search: '' }
);
assert.strictEqual(cfg.base, '/learn-static');

const prodCfg = Core.resolveLearnAssetConfig(
  { japaneseLearning: { base: 'https://example.workers.dev', localPreviewBase: '/learn-static' } },
  { hostname: 'holodocchi.pages.dev', search: '' }
);
assert.strictEqual(prodCfg.base, 'https://example.workers.dev');
"""
        res = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stderr)

    def test_homepage_feature_card_swapped_without_touching_rail_or_dock(self):
        html = (ROOT / "site" / "index.html").read_text(encoding="utf-8")
        self.assertRegex(html, r'<a class="feature-card(?:\s+[^"]*)?" href="/learn/">')
        self.assertNotIn('href="/custom-view"', html)
        self.assertIn('class="mobile-bottom-dock"', html)
        dock_start = html.index('class="mobile-bottom-dock"')
        dock_end = html.index("</nav>", dock_start)
        dock_html = html[dock_start:dock_end]
        self.assertNotIn("/learn/", dock_html)

    def test_site_headers_csp_allows_learn_static_assets(self):
        headers = (ROOT / "site" / "_headers").read_text(encoding="utf-8")
        self.assertIn("https://holoviewer-learn-static-assets.singlebagel.workers.dev", headers)


if __name__ == "__main__":
    unittest.main()
