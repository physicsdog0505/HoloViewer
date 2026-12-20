"""Tests for invisible-to-human AI discovery on HoloDocchi homepage and Cloudflare Worker."""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from scripts.run_public_frontend_owner_release import ReleaseBlocked, ai_guide_gate
from scripts.sync_ai_guide import check_ai_guide, sync_ai_guide

ROOT = Path(__file__).resolve().parent


class AiGuideDiscoveryTests(unittest.TestCase):
    def test_llms_txt_and_full_guide_exist_and_cover_core_routes(self):
        llms = (ROOT / "site/llms.txt").read_text(encoding="utf-8")
        full = (ROOT / "site/llms-full.txt").read_text(encoding="utf-8")

        self.assertIn("https://holodocchi.com/llms-full.txt", llms)
        for route in (
            "https://holodocchi.com/",
            "/history",
            "/viewer/",
            "/collab",
            "/watchalong",
            "/m",
            "/daily/",
            "/oshi/",
            "/ayame/",
            "/ptt-today/",
            "/learn/",
            "/textbook/",
            "/discuss/",
        ):
            self.assertIn(route, llms, f"llms.txt missing route {route}")
            self.assertIn(route, full, f"llms-full.txt missing route {route}")

        # Verify key usage rules and URL templates are explicitly documented
        for expected in (
            "/viewer/?stream=",
            "/viewer/?streams=",
            "/m/{videoId}/{startSeconds}",
            "/ptt-today/?focus=1",
            "Grid24",
            ".srt",
            ".vtt",
        ):
            self.assertIn(expected, full)

    def test_homepage_contains_invisible_ai_metadata_and_valid_json_ld(self):
        html = (ROOT / "site/index.html").read_text(encoding="utf-8")
        self.assertIn(
            '<link rel="alternate" type="text/markdown" href="/llms.txt" title="HoloDocchi AI Guide">',
            html,
        )
        self.assertIn(
            '<link rel="alternate" type="text/markdown" href="/llms-full.txt" title="HoloDocchi Full AI Reference">',
            html,
        )

        # JSON-LD must parse cleanly as JSON and describe WebApplication
        m = re.search(
            r'<script type="application/ld\+json">(.*?)</script>',
            html,
            re.DOTALL,
        )
        self.assertIsNotNone(m, "Homepage missing JSON-LD WebApplication script")
        payload = json.loads(m.group(1))
        self.assertEqual(payload["@type"], "WebApplication")
        self.assertEqual(payload["name"], "HoloDocchi")
        self.assertTrue(payload["isAccessibleForFree"])
        self.assertGreaterEqual(len(payload["featureList"]), 10)

        # <noscript> block provides non-JS fallback while staying invisible to JS browsers
        ns = re.search(r"<noscript>(.*?)</noscript>", html, re.DOTALL)
        self.assertIsNotNone(ns, "Homepage missing <noscript> fallback guide")
        ns_text = ns.group(1)
        self.assertIn("https://holodocchi.com/llms-full.txt", ns_text)
        self.assertIn("HoloDocchi Music", ns_text)
        self.assertIn("Watchalong", ns_text)

    def test_wrangler_runs_worker_first_on_homepage(self):
        cfg = json.loads((ROOT / "cloudflare/wrangler.json").read_text(encoding="utf-8"))
        run_first = cfg["assets"]["run_worker_first"]
        self.assertIn("/", run_first)
        self.assertIn("/index.html", run_first)

    def test_worker_syntax_and_ai_content_negotiation(self):
        script = r"""
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import worker, { isAiAgentOrMarkdownRequest } from "./cloudflare/worker.js";

const siteDir = path.resolve("./site");
const mockEnv = {
  ASSETS: {
    async fetch(req) {
      const u = new URL(req.url);
      let rel = u.pathname === "/" ? "index.html" : u.pathname.replace(/^\/+/, "");
      const filePath = path.join(siteDir, rel);
      const body = fs.readFileSync(filePath);
      const ct = rel.endsWith(".html")
        ? "text/html; charset=utf-8"
        : "text/plain; charset=utf-8";
      return new Response(req.method === "HEAD" ? null : body, {
        status: 200,
        headers: { "content-type": ct },
      });
    },
  },
};

// 1. Normal browser gets HTML untouched
const browserReq = new Request("https://holodocchi.com/", {
  headers: {
    "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
    "accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  },
});
assert.equal(isAiAgentOrMarkdownRequest(browserReq), false);
const browserRes = await worker.fetch(browserReq, mockEnv);
assert.equal(browserRes.status, 200);
assert.match(browserRes.headers.get("content-type"), /text\/html/i);
assert.equal(browserRes.headers.get("x-holodocchi-ai-guide"), null);

// 2. Search engine bots (Googlebot / Bingbot) MUST still get HTML (no SEO cloaking)
for (const botUa of [
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
]) {
  const botReq = new Request("https://holodocchi.com/", {
    headers: { "user-agent": botUa, "accept": "text/html" },
  });
  assert.equal(isAiAgentOrMarkdownRequest(botReq), false, `SEO bot must not be cloaked: ${botUa}`);
  const botRes = await worker.fetch(botReq, mockEnv);
  assert.match(botRes.headers.get("content-type"), /text\/html/i);
}

// 3. AI user-triggered fetchers get full Markdown guide directly on https://holodocchi.com/
for (const aiUa of [
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
  "Claude-User/1.0",
  "Perplexity-User/1.0",
  "OAI-SearchBot/1.0",
  "Google-Extended",
]) {
  const aiReq = new Request("https://holodocchi.com/", {
    headers: { "user-agent": aiUa, "accept": "text/html, */*" },
  });
  assert.equal(isAiAgentOrMarkdownRequest(aiReq), true, `AI UA should match: ${aiUa}`);
  const aiRes = await worker.fetch(aiReq, mockEnv);
  assert.equal(aiRes.status, 200);
  assert.match(aiRes.headers.get("content-type"), /text\/markdown/i);
  assert.equal(aiRes.headers.get("x-holodocchi-ai-guide"), "llms-full");
  assert.match(aiRes.headers.get("vary"), /Accept/i);
  const text = await aiRes.text();
  assert.ok(text.includes("HoloDocchi Music"));
  assert.ok(text.includes("/viewer/?streams="));
}

// 4. Accept: text/markdown gets Markdown guide even with generic UA
const mdReq = new Request("https://holodocchi.com/", {
  headers: { "user-agent": "curl/8.7.1", "accept": "text/markdown, text/plain;q=0.8" },
});
assert.equal(isAiAgentOrMarkdownRequest(mdReq), true);
const mdRes = await worker.fetch(mdReq, mockEnv);
assert.equal(mdRes.status, 200);
assert.match(mdRes.headers.get("content-type"), /text\/markdown/i);

// 5. HEAD request for AI fetcher returns headers without body
const headReq = new Request("https://holodocchi.com/", {
  method: "HEAD",
  headers: { "user-agent": "ChatGPT-User/1.0" },
});
const headRes = await worker.fetch(headReq, mockEnv);
assert.equal(headRes.status, 200);
assert.match(headRes.headers.get("content-type"), /text\/markdown/i);
assert.equal(await headRes.text(), "");

console.log("WORKER_AI_NEGOTIATION_OK");
"""
        result = subprocess.run(
            ["node", "--input-type=module", "-e", script],
            cwd=ROOT,
            capture_output=True,
            text=True,
        )
        self.assertEqual(
            result.returncode,
            0,
            f"Node worker test failed:\nSTDOUT:\n{result.stdout}\nSTDERR:\n{result.stderr}",
        )
        self.assertIn("WORKER_AI_NEGOTIATION_OK", result.stdout)

    def test_local_release_ai_guide_gate_passes_on_synced_repo(self):
        res = ai_guide_gate(ROOT)
        self.assertEqual(res["status"], "PASS")
        self.assertGreaterEqual(res["feature_count"], 11)
        self.assertGreaterEqual(res["subpages_checked"], 10)

    def test_local_release_ai_guide_gate_blocks_undocumented_subpage_and_drift(self):
        with tempfile.TemporaryDirectory() as td:
            tmp = Path(td)
            (tmp / "data").mkdir(parents=True)
            (tmp / "site").mkdir(parents=True)
            shutil.copy2(ROOT / "data/ai_guide.v1.json", tmp / "data/ai_guide.v1.json")
            shutil.copy2(ROOT / "site/index.html", tmp / "site/index.html")
            for sub in (ROOT / "site").iterdir():
                if sub.is_dir() and (sub / "index.html").is_file():
                    (tmp / "site" / sub.name).mkdir(parents=True)
                    (tmp / "site" / sub.name / "index.html").write_text("<html></html>", encoding="utf-8")

            # Sync first -> passes
            sync_ai_guide(tmp)
            self.assertEqual(check_ai_guide(tmp)["status"], "PASS")

            # 1. Drift in site/llms.txt -> blocked
            (tmp / "site/llms.txt").write_text("stale", encoding="utf-8")
            with self.assertRaisesRegex(ReleaseBlocked, "out of sync"):
                ai_guide_gate(tmp)

            # Re-sync -> passes again
            sync_ai_guide(tmp)
            self.assertEqual(ai_guide_gate(tmp)["status"], "PASS")

            # 2. New undocumented subpage directory -> blocked
            (tmp / "site/new-feature").mkdir()
            (tmp / "site/new-feature/index.html").write_text("<html></html>", encoding="utf-8")
            with self.assertRaisesRegex(ReleaseBlocked, "undocumented site subpage directories.*new-feature"):
                ai_guide_gate(tmp)


if __name__ == "__main__":
    unittest.main()
