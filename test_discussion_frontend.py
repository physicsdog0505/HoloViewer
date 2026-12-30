from __future__ import annotations

from pathlib import Path
import re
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

    def test_discuss_page_simplified_form_and_csp_safety(self):
        html = (REPO_ROOT / "site/discuss/index.html").read_text(encoding="utf-8")
        self.assertIn("<h1>討論 / 問題回報專串</h1>", html)
        self.assertIn('id="discussRefresh"', html)
        self.assertIn('id="discussList"', html)
        self.assertIn('id="discussNickname"', html)
        self.assertIn('id="discussBody"', html)
        self.assertIn("<textarea", html)
        self.assertIn('id="discussSubmit"', html)
        self.assertIn('id="discussLoadOlder"', html)
        self.assertNotIn("discuss-subtitle", html)
        self.assertNotIn('id="discussMeta"', html)
        self.assertNotIn("discuss-notice", html)
        self.assertNotIn('id="discussNotice"', html)
        self.assertNotIn("公開討論串", html)
        self.assertNotIn("discussContextWrap", html)
        self.assertNotIn("discussContextConsent", html)
        self.assertNotIn("附帶來源資訊", html)
        self.assertNotIn("discuss-type-group", html)
        self.assertNotIn("data-push-type", html)
        self.assertNotIn("<style>", html)
        self.assertNotIn("onclick=", html)
        self.assertNotIn("<!--", html)

    def test_discuss_long_text_wrap_contract(self):
        css = (REPO_ROOT / "site/assets/discuss.css").read_text(encoding="utf-8")
        body_block = re.search(r"\.discuss-push-body\{[^}]*\}", css)
        self.assertIsNotNone(body_block)
        body_css = body_block.group(0)
        for rule in (
            "white-space:pre-wrap",
            "overflow-wrap:anywhere",
            "word-break:break-word",
            "min-width:0",
            "max-width:100%",
        ):
            self.assertIn(rule, body_css)

        main_block = re.search(r"\.discuss-push-main\{[^}]*\}", css)
        self.assertIsNotNone(main_block)
        main_css = main_block.group(0)
        self.assertIn("display:block", main_css)
        self.assertIn("overflow-wrap:anywhere", main_css)
        self.assertIn("display:inline", body_css)
        self.assertIn(".discuss-push-prefix{", css)

        textarea_blocks = re.findall(r"\.discuss-body-field textarea\{[^}]*\}", css)
        self.assertTrue(textarea_blocks)
        textarea_css = "\n".join(textarea_blocks)
        for rule in (
            "white-space:pre-wrap",
            "overflow-wrap:anywhere",
            "word-break:break-word",
            "min-width:0",
            "max-width:100%",
            "overflow-x:hidden",
        ):
            self.assertIn(rule, textarea_css)

        self.assertIn("overflow-x:hidden", css)
        self.assertNotIn("discuss-subtitle", css)
        self.assertNotIn("discuss-notice", css)
        self.assertNotIn("discuss-context-opt", css)
        self.assertNotIn("discuss-type-group", css)
        self.assertNotIn("discuss-push-type", css)
        self.assertNotIn("/*", css)

    def test_discuss_js_security_and_behavior_invariants(self):
        js = (REPO_ROOT / "site/assets/discuss.js").read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", js)
        self.assertNotIn("DISCUSSION_ADMIN_TOKEN", js)
        self.assertNotIn("/admin/", js)
        self.assertNotIn("discussContext", js)
        self.assertNotIn("optionalContext", js)
        self.assertNotIn("discuss-type-btn", js)
        self.assertNotIn("discuss-push-type", js)
        self.assertNotIn("/*", js)
        self.assertIn('var DEFAULT_PUSH_TYPE = "推";', js)
        self.assertIn("holodocchi_discussion_nickname_v1", js)
        self.assertIn("visibilitychange", js)
        self.assertIn("before_id", js)
        self.assertIn("after_id", js)
        self.assertIn("Idempotency-Key", js)
        self.assertIn('isLocalHost && urlParams.get("mock") === "1"', js)

    def test_feedback_fab_has_no_global_polling(self):
        fab_js = (REPO_ROOT / "site/assets/feedback-fab.js").read_text(encoding="utf-8")
        fab_css = (REPO_ROOT / "site/assets/feedback-fab.css").read_text(encoding="utf-8")
        self.assertNotIn("fetch(", fab_js)
        self.assertNotIn("setInterval", fab_js)
        self.assertIn("/discuss/", fab_js)
        self.assertIn("pointerdown", fab_js)
        self.assertIn("pointermove", fab_js)
        self.assertIn("holodocchi_feedback_fab_pos_v1", fab_js)
        self.assertIn("touch-action:none", fab_css)
        self.assertIn(".feedback-fab.is-dragging", fab_css)
        self.assertIn('path === "/viewer"', fab_js)
        self.assertIn('path === "/watchalong-viewer"', fab_js)
        self.assertIn('path === "/viewer/index.html"', fab_js)
        self.assertIn('path === "/watchalong-viewer/index.html"', fab_js)
        self.assertIn('window.location.pathname.indexOf("/discuss") === 0', fab_js)
        self.assertIn("body.custom-session-watching .feedback-fab", fab_css)
        self.assertIn("body.ptt-focus-mode .feedback-fab", fab_css)

    def test_all_existing_pages_have_both_entries(self):
        pages = (
            "site/index.html",
            "site/ptt-today/index.html",
            "site/daily/index.html",
            "site/viewer/index.html",
            "site/watchalong-viewer/index.html",
        )
        rail_discuss_pages = {
            "site/ptt-today/index.html",
            "site/viewer/index.html",
            "site/watchalong-viewer/index.html",
        }
        dedicated_viewer_pages = {
            "site/viewer/index.html",
            "site/watchalong-viewer/index.html",
        }
        for rel in pages:
            html = (REPO_ROOT / rel).read_text(encoding="utf-8")
            if rel in rail_discuss_pages:
                self.assertIn('href="/discuss/"', html, f"missing nav link in {rel}")
            if rel in dedicated_viewer_pages:
                self.assertNotIn("feedback-fab.css", html, f"unexpected fab css in {rel}")
                self.assertNotIn("feedback-fab.js", html, f"unexpected fab js in {rel}")
            else:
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

    def test_discuss_changelog_tab_and_static_data(self):
        import json
        html = (REPO_ROOT / "site/discuss/index.html").read_text(encoding="utf-8")
        self.assertIn('id="discussTabFeed"', html)
        self.assertIn('id="discussTabUpdates"', html)
        self.assertIn('id="discussChangelogPanel"', html)
        self.assertIn("discuss-changelog.js", html)
        self.assertNotIn("clarity-loader.js", html)

        js = (REPO_ROOT / "site/assets/discuss-changelog.js").read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", js)
        self.assertNotIn("/*", js)
        self.assertIn("/assets/changelog.json", js)

        data = json.loads((REPO_ROOT / "site/assets/changelog.json").read_text(encoding="utf-8"))
        self.assertEqual(data.get("schema_version"), 1)
        self.assertTrue(isinstance(data.get("entries"), list) and len(data["entries"]) >= 1)

    def test_clarity_loader_and_csp_boundaries(self):
        loader = (REPO_ROOT / "site/assets/clarity-loader.js").read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", loader)
        self.assertIn("/discuss/", loader)
        self.assertIn("clarityEnabled", loader)
        self.assertIn("https://www.clarity.ms/tag/", loader)

        headers = (REPO_ROOT / "site/_headers").read_text(encoding="utf-8")
        self.assertIn("https://www.clarity.ms", headers)
        self.assertIn("https://*.clarity.ms", headers)

        for rel in (
            "site/index.html",
            "site/ptt-today/index.html",
            "site/daily/index.html",
            "site/viewer/index.html",
            "site/watchalong-viewer/index.html",
        ):
            html = (REPO_ROOT / rel).read_text(encoding="utf-8")
            self.assertIn("clarity-loader.js", html, f"missing clarity-loader.js in {rel}")

        proc = subprocess.run(
            ["node", "--check", str(REPO_ROOT / "site/assets/clarity-loader.js")],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(proc.returncode, 0, proc.stderr)
        proc2 = subprocess.run(
            ["node", "--check", str(REPO_ROOT / "site/assets/discuss-changelog.js")],
            capture_output=True, text=True, check=False,
        )
        self.assertEqual(proc2.returncode, 0, proc2.stderr)


if __name__ == "__main__":
    unittest.main()
