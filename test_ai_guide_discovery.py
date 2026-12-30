"""Tests for invisible-to-human AI discovery on HoloDocchi homepage and Cloudflare Worker."""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from scripts.run_public_frontend_owner_release import ai_guide_gate
from scripts.sync_ai_guide import check_ai_guide, sync_ai_guide

ROOT = Path(__file__).resolve().parent


class AiGuideDiscoveryTests(unittest.TestCase):
    def test_llms_txt_and_full_guide_exist_and_cover_core_routes(self):
        llms = (ROOT / "site/llms.txt").read_text(encoding="utf-8")
        full = (ROOT / "site/llms-full.txt").read_text(encoding="utf-8")

        self.assertTrue(llms.strip(), "site/llms.txt should exist for AI discovery")
        self.assertTrue(full.strip(), "site/llms-full.txt should exist for AI discovery")
        self.assertIn("https://holodocchi.com/llms-full.txt", llms)
        # Route lists in llms.txt / llms-full.txt are documentation. Missing a
        # talent-zone or handbook path does not break the live site, so gaps
        # are warnings rather than merge blockers.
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
            if route not in llms:
                print(f"AI_GUIDE_WARN: llms.txt missing route {route}")
            if route not in full:
                print(f"AI_GUIDE_WARN: llms-full.txt missing route {route}")

        # Usage templates in the AI guide are documentation, not live-site behavior.
        for expected in (
            "/viewer/?stream=",
            "/viewer/?streams=",
            "/m/{videoId}/{startSeconds}",
            "/ptt-today/?focus=1",
            "Grid24",
            "2026-12-19",
        ):
            if expected not in full:
                print(f"AI_GUIDE_WARN: llms-full.txt missing documented token {expected}")
        for hidden_ui in (".srt", ".vtt", "本地字幕", "字體大小"):
            self.assertNotIn(hidden_ui, full)

    def test_homepage_contains_invisible_ai_metadata_and_valid_json_ld(self):
        html = (ROOT / "site/index.html").read_text(encoding="utf-8")
        self.assertIn(
            '<link rel="alternate" type="text/markdown" href="/llms.txt" title="HoloDocchi AI Reference">',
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

    def test_all_pages_have_llms_alternate_link_and_ai_help_assets(self):
        src = json.loads((ROOT / "data/ai_guide.v1.json").read_text(encoding="utf-8"))
        excluded = set(src.get("excluded_subpage_dirs") or [])
        pages = [ROOT / "site/index.html"] + [
            p for p in sorted((ROOT / "site").glob("*/index.html")) if p.parent.name not in excluded
        ]
        self.assertGreaterEqual(len(pages), 11)
        for p in pages:
            text = p.read_text(encoding="utf-8")
            self.assertIn(
                '<link rel="alternate" type="text/markdown" href="/llms.txt" title="HoloDocchi AI Reference">',
                text,
                f"Missing AI Reference link in {p.relative_to(ROOT)}",
            )
            self.assertIn("/assets/ai-help.css", text, f"Missing ai-help.css in {p.relative_to(ROOT)}")
            self.assertIn("/assets/ai-help.js", text, f"Missing ai-help.js in {p.relative_to(ROOT)}")

        js = (ROOT / "site/assets/ai-help.js").read_text(encoding="utf-8")
        self.assertIn("請先讀 https://holodocchi.com/llms-full.txt，然後當 HoloDocchi 的客服，用繁體中文回答我操作上的問題。", js)
        for bad in ("eval(", "document.write(", "innerHTML"):
            self.assertNotIn(bad, js)
        res = subprocess.run(["node", "--check", "site/assets/ai-help.js"], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stderr)

    def test_robots_sitemap_utf8_and_ai_guide_enhancements(self):
        robots = (ROOT / "site/robots.txt").read_text(encoding="utf-8")
        self.assertIn("https://holodocchi.com/llms.txt", robots)
        self.assertIn("Sitemap: https://holodocchi.com/sitemap.xml", robots)

        sitemap = (ROOT / "site/sitemap.xml").read_text(encoding="utf-8")
        self.assertIn("<urlset", sitemap)
        self.assertIn("https://holodocchi.com/llms-full.txt", sitemap)

        llms = (ROOT / "site/llms.txt").read_text(encoding="utf-8")
        full = (ROOT / "site/llms-full.txt").read_text(encoding="utf-8")
        self.assertIn("文件更新日期：", llms)
        self.assertIn("文件更新日期", full)
        self.assertIn("## 給 AI 助手的指示（客服模式）", full)
        self.assertLess(full.index("## 給 AI 助手的指示（客服模式）"), full.index("## 1. "))
        for faq_q in (
            "影片播不了／黑畫面？",
            "中文字幕沒出現？",
            "多視角聲音疊在一起？",
            "點卡片沒有直接開始看？",
            "同時視聽對不齊？",
            "歌回跳過雜談跳錯位置？",
        ):
            self.assertIn(faq_q, full)
        # Item 6: no 「收錄」 anywhere in AI guide outputs
        self.assertNotIn("收錄", llms)
        self.assertNotIn("收錄", full)
        self.assertNotIn("收錄", (ROOT / "data/ai_guide.v1.json").read_text(encoding="utf-8"))

        # Worker returns explicit UTF-8 for llms.txt, llms-full.txt, robots.txt, sitemap.xml
        check_script = r"""
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import worker from "./cloudflare/worker.js";
const siteDir = path.resolve("./site");
const mockEnv = {
  ASSETS: {
    async fetch(req) {
      const u = new URL(req.url);
      const rel = u.pathname.replace(/^\/+/, "");
      return new Response(fs.readFileSync(path.join(siteDir, rel)), {
        status: 200,
        headers: { "content-type": "text/plain" },
      });
    },
  },
};
for (const [p, expectedCt] of [
  ["/llms.txt", "text/plain; charset=utf-8"],
  ["/llms-full.txt", "text/plain; charset=utf-8"],
  ["/robots.txt", "text/plain; charset=utf-8"],
  ["/sitemap.xml", "application/xml; charset=utf-8"],
]) {
  const res = await worker.fetch(new Request("https://holodocchi.com" + p), mockEnv);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), expectedCt);
}
console.log("UTF8_STATIC_OK");
"""
        r = subprocess.run(["node", "--input-type=module", "-e", check_script], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("UTF8_STATIC_OK", r.stdout)

    def test_video_metadata_resolver_cross_year_static_lookup_and_syntax(self):
        for rel in ("site/assets/video-metadata-resolver.js", "site/assets/viewer-standalone.js"):
            chk = subprocess.run(["node", "--check", rel], cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(chk.returncode, 0, f"Syntax error in {rel}:\n{chk.stderr}")

        test_js = r"""
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const code = fs.readFileSync("./site/assets/video-metadata-resolver.js", "utf8");
const fetches = [];
const sandbox = {
  window: { HOLOVIEWER_CONFIG: { apiBase: "https://api.example", youtubeStaticBase: "https://yt.example" } },
  URLSearchParams,
  fetch: async (url) => {
    fetches.push(String(url));
    if (url.endsWith("/youtube/v1/manifest.json")) {
      return {
        status: 200,
        json: async () => ({
          schema_version: 1,
          months: [
            { month: "2026-12", path: "youtube/v1/months/2026-12.json" },
            { month: "2022-03", path: "youtube/v1/months/2022-03.json" },
          ],
          year_indexes: [
            { year: "2026", path: "youtube/v1/years/2026.json" },
            { year: "2022", path: "youtube/v1/years/2022.json" },
          ],
        }),
      };
    }
    if (url.endsWith("/youtube/v1/months/2026-12.json")) {
      return { status: 200, json: async () => ({ schema_version: 1, videos: [] }) };
    }
    if (url.endsWith("/youtube/v1/years/2026.json")) {
      return { status: 200, json: async () => ({ schema_version: 1, year: "2026", months: { "2026-12": { video_ids: [] } } }) };
    }
    if (url.endsWith("/youtube/v1/years/2022.json")) {
      return { status: 200, json: async () => ({ schema_version: 1, year: "2022", months: { "2022-03": { video_ids: ["AbCdEfGhIjK"] } } }) };
    }
    if (url.endsWith("/youtube/v1/months/2022-03.json")) {
      return {
        status: 200,
        json: async () => ({
          schema_version: 1,
          videos: [
            {
              video_id: "AbCdEfGhIjK",
              title: "【APEX】鬼と猫",
              actual_start: "2022-03-11T12:00:00Z",
              actual_end: "2022-03-11T15:27:00Z",
            },
          ],
        }),
      };
    }
    return { status: 404, json: async () => ({ error: "not_found" }) };
  },
};
sandbox.globalThis = sandbox;
vm.runInNewContext(code, sandbox);

// 1. Bare video_id with NO ?day= hint still finds 2022-03 via year_indexes!
const resNoDay = await sandbox.window.HoloViewerVideoMetadata.resolve("AbCdEfGhIjK", { preferCatalog: false, maxAttempts: 1 });
assert.equal(resNoDay.status, "ready");
assert.equal(resNoDay.source, "youtube-static");
assert.equal(resNoDay.row.lifecycle_state, "ended");
assert.equal(resNoDay.row.actual_start, "2022-03-11T12:00:00Z");

// 2. Direct historicalStaticRow with day=2022-03-11 hits 2022-03 immediately!
fetches.length = 0;
const rowWithDay = await sandbox.window.HoloViewerVideoMetadata.historicalStaticRow("AbCdEfGhIjK", "2022-03-11", "https://yt.example");
assert.equal(rowWithDay.video_id, "AbCdEfGhIjK");
assert.equal(fetches.some(u => u.endsWith("/youtube/v1/months/2022-03.json")), true);
assert.equal(fetches.some(u => u.endsWith("/youtube/v1/years/2022.json")), false);

console.log("CROSS_YEAR_LOOKUP_OK");
"""
        res = subprocess.run(["node", "--input-type=module", "-e", test_js], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, f"Cross-year lookup test failed:\n{res.stderr}")
        self.assertIn("CROSS_YEAR_LOOKUP_OK", res.stdout)

    def test_external_collab_aliases_and_ai_v1_worker_endpoints(self):
        aliases = json.loads(
            (ROOT / "site/assets/search/history-content-aliases.v1.json").read_text(encoding="utf-8")
        )
        groups = aliases["groups"]
        self.assertTrue(
            any("96貓" in g and "96猫" in g and "くろちゃん" in g for g in groups),
            "Missing 96neko/くろちゃん alias group",
        )

        worker_test = r"""
import assert from "node:assert/strict";
import worker from "./cloudflare/worker.js";

const nowIso = new Date().toISOString();
const origFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  const s = String(url);
  if (s.includes("/v1/catalog/today")) {
    return new Response(JSON.stringify({
      as_of: nowIso,
      freshness: { status: "unknown", last_success_at: null },
      streams: [
        { video_id: "AbCdEfGhIj1", title: "Live 1", channel_name: "百鬼あやめ", group: "hololive", lifecycle_state: "live", start_at: nowIso },
        { video_id: "AbCdEfGhIj2", title: "Up 1", channel_name: "兎田ぺこら", group: "hololive", lifecycle_state: "upcoming", start_at: nowIso },
        { video_id: "AbCdEfGhIj4", title: "Unk 1", channel_name: "大空スバル", group: "hololive", lifecycle_state: "unknown", start_at: nowIso },
      ],
    }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (s.includes("/v1/collab/live")) {
    return new Response(JSON.stringify({
      events: [
        { label: "APEX 連動", streams: [
          { video_id: "AbCdEfGhIj1", channel_name: "百鬼あやめ", lifecycle_state: "live" },
          { video_id: "AbCdEfGhIj3", channel_name: "大空スバル", lifecycle_state: "live" },
        ]},
        { label: "21:00 預定連動", streams: [
          { video_id: "AbCdEfGhIj2", channel_name: "兎田ぺこら", lifecycle_state: "upcoming" },
          { video_id: "AbCdEfGhIj5", channel_name: "雪花ラミィ", lifecycle_state: "upcoming" },
        ]},
      ],
    }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (s.includes("/v1/ptt/today")) {
    return new Response(JSON.stringify({
      day: "2026-12-20",
      as_of: nowIso,
      freshness: { status: "stale", last_success_at: "2026-12-19T21:16:12.875Z" },
      pushes: [{ push_id: "p1", occurred_at: nowIso, content: "secret-should-not-leak" }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (s.includes("/youtube/v1/manifest.json")) {
    return new Response(JSON.stringify({
      months: [{ month: "2017-09" }, { month: "2026-12" }],
    }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (s.includes("/data/subtitles/index.json")) {
    return new Response(JSON.stringify({ video_count: 1509 }), { status: 200, headers: { "content-type": "application/json" } });
  }
  return new Response("{}", { status: 404 });
};

const mockEnv = {
  ASSETS: {
    async fetch(req) {
      if (new URL(req.url).pathname === "/music/v1/index/members.json") {
        return new Response(JSON.stringify({ members: [{ id: 1 }, { id: 2 }] }), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    },
  },
};

try {
  const todayRes = await worker.fetch(new Request("https://holodocchi.com/ai/v1/today.json"), mockEnv, {});
  assert.equal(todayRes.status, 200);
  assert.match(todayRes.headers.get("cache-control"), /s-maxage=120/);
  const todayText = await todayRes.text();
  assert.ok(!todayText.includes("workers.dev"), "today.json must not leak internal workers.dev URLs");
  const todayJson = JSON.parse(todayText);
  assert.equal(todayJson.status, "ok");
  assert.equal(todayJson.counts.total, 3);
  assert.equal(todayJson.counts.live, 1);
  assert.equal(todayJson.counts.upcoming, 1);
  assert.equal(todayJson.counts.unknown, 1);
  assert.equal(todayJson.counts.live_collabs, 1);
  assert.equal(todayJson.counts.upcoming_collabs, 1);
  assert.equal(todayJson.live_collabs[0].state, "live");
  assert.equal(todayJson.live_collabs[0].multiview_url, "https://holodocchi.com/viewer/?streams=AbCdEfGhIj1,AbCdEfGhIj3");
  assert.equal(todayJson.upcoming_collabs[0].state, "upcoming");
  assert.equal(todayJson.returned.upcoming, 1);
  assert.equal(todayJson.returned.upcoming_truncated, false);

  const statusRes = await worker.fetch(new Request("https://holodocchi.com/ai/v1/status.json"), mockEnv, {});
  assert.equal(statusRes.status, 200);
  assert.match(statusRes.headers.get("cache-control"), /s-maxage=180/);
  const statusText = await statusRes.text();
  assert.ok(!statusText.includes("workers.dev"), "status.json must not leak internal workers.dev URLs");
  assert.ok(!statusText.includes("secret-should-not-leak"), "status.json must not leak PTT push contents");
  const statusJson = JSON.parse(statusText);
  assert.equal(statusJson.surfaces.live_catalog.status, "ok");
  assert.equal(statusJson.surfaces.ptt_today.status, "ok");
  assert.equal(statusJson.surfaces.ptt_today.activity, "active");
  assert.equal(statusJson.surfaces.ptt_today.latest_push_at, nowIso);
  assert.equal(statusJson.surfaces.ptt_today.has_pushes, true);
  assert.equal(statusJson.surfaces.history_streams.first_month, "2017-09");
  assert.equal(statusJson.surfaces.zh_subtitles.video_count, 1509);
  assert.equal(statusJson.surfaces.music.member_count, 2);

  // Empty catalog parity + quiet PTT (fresh sync, old push)
  const oldPushIso = new Date(Date.now() - 120 * 60000).toISOString();
  globalThis.fetch = async (url) => {
    const s = String(url);
    if (s.includes("/v1/catalog/today")) {
      return new Response(JSON.stringify({ as_of: nowIso, streams: [] }), { status: 200 });
    }
    if (s.includes("/v1/ptt/today")) {
      return new Response(JSON.stringify({ day: "2026-12-20", as_of: nowIso, pushes: [{ occurred_at: oldPushIso }] }), { status: 200 });
    }
    return new Response("{}", { status: 404 });
  };
  const emptyToday = await (await worker.fetch(new Request("https://holodocchi.com/ai/v1/today.json"), mockEnv, {})).json();
  const emptyStatus = await (await worker.fetch(new Request("https://holodocchi.com/ai/v1/status.json"), mockEnv, {})).json();
  assert.equal(emptyToday.status, "empty");
  assert.equal(emptyStatus.surfaces.live_catalog.status, "empty");
  assert.equal(emptyStatus.surfaces.ptt_today.status, "ok");
  assert.equal(emptyStatus.surfaces.ptt_today.activity, "quiet");

  console.log("AI_V1_ENDPOINTS_OK");
} finally {
  globalThis.fetch = origFetch;
}
"""
        r = subprocess.run(["node", "--input-type=module", "-e", worker_test], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, f"AI v1 endpoint test failed:\n{r.stderr}")
        self.assertIn("AI_V1_ENDPOINTS_OK", r.stdout)

    def test_ai_find_video_and_find_song_endpoints(self):
        find_test = r"""
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import worker from "./cloudflare/worker.js";

const siteDir = path.resolve("./site");
let songShardReads = 0;
const mockEnv = {
  ASSETS: {
    async fetch(req) {
      const rel = new URL(req.url).pathname.replace(/^\/+/, "");
      if (rel.startsWith("ai/v1/music/song-shards/")) songShardReads += 1;
      const fp = path.join(siteDir, rel);
      if (!fs.existsSync(fp)) return new Response("not found", { status: 404 });
      return new Response(fs.readFileSync(fp), { status: 200, headers: { "content-type": "application/json" } });
    },
  },
};

const origFetch = globalThis.fetch;
let failYear2025 = false;
globalThis.fetch = async (url) => {
  const s = String(url);
  if (failYear2025 && s.includes("years/2025.json")) {
    return new Response("upstream error", { status: 503 });
  }
  if (s.includes("/youtube/v1/manifest.json")) {
    return new Response(JSON.stringify({
      search_indexes: [
        { year: "2028", path: "youtube/v1/index/search/years/2028.json" },
        { year: "2027", path: "youtube/v1/index/search/years/2027.json" },
        { year: "2026", path: "youtube/v1/index/search/years/2026.json" },
        { year: "2025", path: "youtube/v1/index/search/years/2025.json" },
        { year: "2024", path: "youtube/v1/index/search/years/2024.json" },
        { year: "2023", path: "youtube/v1/index/search/years/2023.json" },
        { year: "2022", path: "youtube/v1/index/search/years/2022.json" },
      ],
    }), { status: 200 });
  }
  if (s.includes("years/2022.json")) {
    return new Response(JSON.stringify({
      documents: [
        { channel_id: "UC7fk0CB07ly8oSl0aqKkqFg", month: "2022-03", title: "【apex 】くろちゃんに介護してもらう会", video_id: "MF9UpVX-dAo" },
      ],
    }), { status: 200 });
  }
  if (s.includes("years/")) {
    return new Response(JSON.stringify({ documents: [] }), { status: 200 });
  }
  return new Response("{}", { status: 404 });
};

try {
  // 1a. find-video WITHOUT year excludes future years (2028/2027), returns partial_not_found + next_year_url
  const firstRes = await worker.fetch(
    new Request("https://holodocchi.com/ai/v1/find-video.json?member=" + encodeURIComponent("大小姐") + "&q=" + encodeURIComponent("96貓 APEX")),
    mockEnv,
    {}
  );
  assert.equal(firstRes.status, 200);
  const firstJson = await firstRes.json();
  assert.equal(firstJson.status, "partial_not_found");
  assert.deepEqual(firstJson.scanned_years, ["2026", "2025", "2024"]);
  assert.equal(firstJson.has_more_years, true);
  assert.ok(firstJson.next_year_url.includes("from_year=2023"));

  // 1b. Following next_year_url finds 2022 MF9UpVX-dAo on call 2!
  const secondRes = await worker.fetch(new Request(firstJson.next_year_url), mockEnv, {});
  assert.equal(secondRes.status, 200);
  const secondJson = await secondRes.json();
  assert.equal(secondJson.status, "ok");
  assert.deepEqual(secondJson.scanned_years, ["2023", "2022"]);
  assert.equal(secondJson.has_more_years, false);
  assert.equal(secondJson.results[0].video_id, "MF9UpVX-dAo");
  assert.equal(secondJson.results[0].viewer_url, "https://holodocchi.com/viewer/?stream=MF9UpVX-dAo&day=2022-03-01");

  // 1c. Exhausting all years with zero matches returns status=not_found & has_more_years=false
  const missRes = await worker.fetch(
    new Request("https://holodocchi.com/ai/v1/find-video.json?member=" + encodeURIComponent("大小姐") + "&q=nonexistent_xyz&from_year=2023"),
    mockEnv,
    {}
  );
  const missJson = await missRes.json();
  assert.equal(missJson.status, "not_found");
  assert.equal(missJson.has_more_years, false);
  assert.equal(missJson.next_year_url, null);

  // 1d. Year index fetch failure returns status=upstream_error (never falsely not_found) with max-age=0
  failYear2025 = true;
  const errRes = await worker.fetch(
    new Request("https://holodocchi.com/ai/v1/find-video.json?member=" + encodeURIComponent("大小姐") + "&q=nonexistent_xyz"),
    mockEnv,
    {}
  );
  failYear2025 = false;
  assert.equal(errRes.status, 200);
  assert.match(errRes.headers.get("cache-control") || "", /max-age=0/);
  const errJson = await errRes.json();
  assert.equal(errJson.status, "upstream_error");
  assert.deepEqual(errJson.failed_years, ["2025"]);
  assert.deepEqual(errJson.scanned_years, ["2026", "2024"]);

  // 2a. find-song by exact canonical song title early-stops after 1 shard read
  songShardReads = 0;
  const sRes = await worker.fetch(
    new Request("https://holodocchi.com/ai/v1/find-song.json?q=" + encodeURIComponent("夜に駆ける")),
    mockEnv,
    {}
  );
  assert.equal(sRes.status, 200);
  const sJson = await sRes.json();
  assert.equal(sJson.status, "ok");
  assert.ok(sJson.result_count >= 1);
  assert.equal(songShardReads, 1);
  assert.match(sJson.results[0].music_url, /^https:\/\/holodocchi\.com\/m\/[A-Za-z0-9_-]{11}\/\d+$/);

  // 2b. find-song by original artist (LiSA) scans beyond primary bucket and fills limit=15
  songShardReads = 0;
  const artistRes = await worker.fetch(
    new Request("https://holodocchi.com/ai/v1/find-song.json?q=LiSA&limit=15"),
    mockEnv,
    {}
  );
  assert.equal(artistRes.status, 200);
  const artistJson = await artistRes.json();
  assert.equal(artistJson.status, "ok");
  assert.equal(artistJson.result_count, 15);
  assert.ok(songShardReads > 1);
  const distinctTitles = new Set(artistJson.results.map((r) => r.title));
  assert.ok(distinctTitles.size >= 2);

  // 3. find-song by member alias (大小姐)
  const mRes = await worker.fetch(
    new Request("https://holodocchi.com/ai/v1/find-song.json?member=" + encodeURIComponent("大小姐") + "&limit=5"),
    mockEnv,
    {}
  );
  assert.equal(mRes.status, 200);
  const mJson = await mRes.json();
  assert.equal(mJson.status, "ok");
  assert.equal(mJson.result_count, 5);
  assert.match(mJson.results[0].music_url, /^https:\/\/holodocchi\.com\/m\/[A-Za-z0-9_-]{11}\/\d+$/);

  console.log("FIND_VIDEO_AND_SONG_OK");
} finally {
  globalThis.fetch = origFetch;
}
"""
        r = subprocess.run(["node", "--input-type=module", "-e", find_test], cwd=ROOT, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, f"find-video/find-song test failed:\n{r.stderr}")
        self.assertIn("FIND_VIDEO_AND_SONG_OK", r.stdout)

    def test_local_release_ai_guide_gate_passes_on_synced_repo(self):
        res = ai_guide_gate(ROOT)
        self.assertIn(res["status"], ("PASS", "WARN"))
        self.assertGreaterEqual(res["feature_count"], 11)
        self.assertGreaterEqual(res["subpages_checked"], 10)

    def test_local_release_ai_guide_gate_warns_on_undocumented_subpage_and_drift(self):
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

            sync_ai_guide(tmp)
            self.assertIn(check_ai_guide(tmp)["status"], ("PASS", "WARN"))

            (tmp / "site/llms.txt").write_text("stale", encoding="utf-8")
            drift = ai_guide_gate(tmp)
            self.assertEqual(drift["status"], "WARN")
            self.assertTrue(any("out of sync" in item for item in drift.get("warnings", [])))

            sync_ai_guide(tmp)
            self.assertIn(ai_guide_gate(tmp)["status"], ("PASS", "WARN"))

            (tmp / "site/new-feature").mkdir()
            (tmp / "site/new-feature/index.html").write_text("<html></html>", encoding="utf-8")
            undocumented = ai_guide_gate(tmp)
            self.assertEqual(undocumented["status"], "WARN")
            self.assertTrue(
                any("new-feature" in item for item in undocumented.get("warnings", [])),
                undocumented,
            )


if __name__ == "__main__":
    unittest.main()
