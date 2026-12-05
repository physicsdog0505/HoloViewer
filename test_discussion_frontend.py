from __future__ import annotations

from pathlib import Path
import subprocess
import unittest

from scripts.run_public_frontend_owner_release import ownership_gate, parse_frontend_config

REPO_ROOT = Path(__file__).resolve().parent


class DiscussionFrontendTests(unittest.TestCase):
    def test_js_syntax_checks(self):
        for rel in ("site/assets/config.js", "site/assets/discuss.js", "site/assets/feedback-fab.js"):
            proc = subprocess.run(
                ["node", "--check", str(REPO_ROOT / rel)],
                capture_output=True,
                text=True,
                check=False,
            )
            self.assertEqual(proc.returncode, 0, f"node --check failed for {rel}: {proc.stderr}")

    def test_discuss_page_structure_and_csp_safety(self):
        html = (REPO_ROOT / "site/discuss/index.html").read_text(encoding="utf-8")
        self.assertIn('id="discussList"', html)
        self.assertIn('id="discussNickname"', html)
        self.assertIn('id="discussBody"', html)
        self.assertIn('id="discussSubmit"', html)
        self.assertIn('id="discussLoadOlder"', html)
        self.assertIn('data-push-type="推"', html)
        self.assertIn('data-push-type="→"', html)
        self.assertNotIn('data-push-type="噓"', html)
        self.assertIn("公開討論串", html)
        self.assertNotIn("<style>", html)
        self.assertNotIn("onclick=", html)

    def test_discuss_js_security_and_behavior_invariants(self):
        js = (REPO_ROOT / "site/assets/discuss.js").read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", js)
        self.assertNotIn("DISCUSSION_ADMIN_TOKEN", js)
        self.assertNotIn("/admin/", js)
        self.assertIn("holodocchi_discussion_nickname_v1", js)
        self.assertIn("visibilitychange", js)
        self.assertIn("before_id", js)
        self.assertIn("after_id", js)
        self.assertIn("Idempotency-Key", js)
        self.assertIn('isLocalHost && urlParams.get("mock") === "1"', js)

    def test_feedback_fab_has_no_global_polling(self):
        fab_js = (REPO_ROOT / "site/assets/feedback-fab.js").read_text(encoding="utf-8")
        self.assertNotIn("fetch(", fab_js)
        self.assertNotIn("setInterval", fab_js)
        self.assertIn("/discuss/", fab_js)

    def test_all_existing_pages_have_both_entries(self):
        pages = (
            "site/index.html",
            "site/ptt-today/index.html",
            "site/daily/index.html",
            "site/viewer/index.html",
            "site/watchalong-viewer/index.html",
        )
        for rel in pages:
            html = (REPO_ROOT / rel).read_text(encoding="utf-8")
            self.assertIn('href="/discuss/"', html, f"missing nav link in {rel}")
            self.assertIn("feedback-fab.css", html, f"missing fab css in {rel}")
            self.assertIn("feedback-fab.js", html, f"missing fab js in {rel}")

    def test_config_and_headers_and_release_boundaries(self):
        headers = (REPO_ROOT / "site/_headers").read_text(encoding="utf-8")
        self.assertIn("https://holoviewer-discussion-api.singlebagel.workers.dev", headers)

        youtube, watchalong, ptt_pairs = parse_frontend_config(REPO_ROOT)
        self.assertTrue(youtube.startswith("https://holoviewer-youtube-static-assets."))
        self.assertTrue(watchalong.startswith("https://holoviewer-watchalong-static-assets."))
        self.assertGreater(len(ptt_pairs), 0)

        gate = ownership_gate(REPO_ROOT)
        self.assertEqual(gate["status"], "PASS")
        self.assertEqual(gate["forbidden_count"], 0)


if __name__ == "__main__":
    unittest.main()
