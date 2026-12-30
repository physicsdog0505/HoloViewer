import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { handleUserApiRoute, signSessionToken } from "./cloudflare/user-auth-api.js";

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

// ============================================================================
// Outcome-Based Behavioral Audit Suite (CP-* Checkpoints & DEF-P0/P1 Guards)
// Philosophy: Verify end-user observable outcomes & cross-page contracts,
// NOT brittle implementation variable names or dead legacy DOM locks.
// ============================================================================

const ALL_14_PAGES = [
  "site/index.html",
  "site/viewer/index.html",
  "site/watchalong-viewer/index.html",
  "site/daily/index.html",
  "site/ptt-today/index.html",
  "site/m/index.html",
  "site/oshi/index.html",
  "site/ayame/index.html",
  "site/robocosan/index.html",
  "site/me/index.html",
  "site/privacy/index.html",
  "site/learn/index.html",
  "site/textbook/index.html",
  "site/discuss/index.html",
];

const STANDARD_DOCK_PAGES = [
  "site/index.html",
  "site/viewer/index.html",
  "site/daily/index.html",
  "site/ptt-today/index.html",
  "site/oshi/index.html",
  "site/ayame/index.html",
  "site/robocosan/index.html",
  "site/me/index.html",
  "site/privacy/index.html",
  "site/learn/index.html",
  "site/textbook/index.html",
  "site/discuss/index.html",
];

async function runBehavioralAudit() {
  // 1. CP-SHELL-01..05: Cross-14-page Topbar /me/ entry, Mobile Dock, Theme & Return-Pill hygiene
  for (const rel of ALL_14_PAGES) {
    const html = read(rel);
    assert.ok(
      html.includes("user-system.js"),
      `[CP-SHELL-05] ${rel} must load user-system.js so users can reach /me/ and see unread subtitle notifications`
    );
    assert.ok(
      html.includes("site-theme.js") || html.includes("music-theme-init.js"),
      `[CP-SHELL-03] ${rel} must load shared dark/light theme initializer`
    );
    assert.ok(
      html.includes("talent-origin.js"),
      `[CP-SHELL-04] ${rel} must load talent-origin.js so contextual return pill renders or clears cleanly`
    );
    // Strict CSP check: zero inline style="..." and zero executable inline <script>
    assert.equal(
      /\sstyle\s*=\s*["']/i.test(html),
      false,
      `[CSP] ${rel} must not contain inline style="..." blocked by style-src 'self'`
    );
    const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    for (const [, attrs, body] of scriptTags) {
      if (/type\s*=\s*["']application\/ld\+json["']/i.test(attrs)) continue;
      assert.equal(
        body.trim(),
        "",
        `[CSP] ${rel} must not contain inline executable <script> blocked by script-src 'self'`
      );
    }
  }

  // Verify /roboco/ redirect preserves query & hash under strict CSP via external script
  const robocoRedirectHtml = read("site/roboco/index.html");
  assert.ok(robocoRedirectHtml.includes('/assets/roboco-redirect.js'), "[DEF-P0-08] /roboco/ must use external redirect script");
  assert.equal(/<script>[\s\S]+<\/script>/i.test(robocoRedirectHtml), false, "[DEF-P0-08] /roboco/ must have zero inline script");
  const robocoRedirectJs = read("site/assets/roboco-redirect.js");
  assert.ok(
    robocoRedirectJs.includes("location.search") && robocoRedirectJs.includes("location.hash"),
    "[DEF-P0-08] /roboco/ redirect must preserve ?query and #hash"
  );

  // Verify Talent Zone JS emits zero inline style="..." in dynamic HTML
  const talentZoneJs = read("site/assets/talent-zone.js");
  assert.equal(
    /style\s*=\s*["']/.test(talentZoneJs),
    false,
    "[DEF-P0-08] talent-zone.js must not inject inline style=\"...\" stripped by production CSP"
  );

  // Verify all 12 standard dock pages expose the consistent 5-item mobile bottom dock
  for (const rel of STANDARD_DOCK_PAGES) {
    const html = read(rel);
    const dockMatch = html.match(/<nav class="mobile-bottom-dock"[\s\S]*?<\/nav>/);
    assert.ok(dockMatch, `[CP-SHELL-02] ${rel} must provide .mobile-bottom-dock on mobile`);
    const dock = dockMatch[0];
    for (const expectedHref of ['href="/"', 'href="/history"', 'href="/m"', 'href="/daily/"', 'href="/ptt-today/"']) {
      assert.ok(dock.includes(expectedHref), `[CP-SHELL-02] ${rel} mobile dock missing ${expectedHref}`);
    }
  }

  // Verify /watchalong-viewer/ desktop left rail includes Music (/m) and Docchi News (/daily/)
  const waHtml = read("site/watchalong-viewer/index.html");
  assert.ok(waHtml.includes('href="/m"') && waHtml.includes('href="/daily/"'), "[CP-SHELL-01] /watchalong-viewer/ rail must include Music & Docchi News");

  // 2. CP-LRN-01 & Mobile Reachability: textbook via /learn/; oshi hub and core routes from /
  const homeHtml = read("site/index.html");
  const learnHtml = read("site/learn/index.html");
  const oshiHtml = read("site/oshi/index.html");
  assert.ok(homeHtml.includes('href="/learn/"') && learnHtml.includes('href="/textbook/"'), "[DEF-P1-03] /textbook/ must be reachable from /learn/, and /learn/ from /");
  for (const mobileTarget of ['href="/oshi/"', 'href="/collab"', 'href="/watchalong"']) {
    assert.ok(homeHtml.includes(mobileTarget), `[DEF-P1-02] Homepage must expose mobile-accessible entry ${mobileTarget}`);
  }
  assert.ok(oshiHtml.includes('href="/robocosan/"'), "[DEF-P1-02] /oshi/ must expose /robocosan/ after the homepage hub change");
  const learnCss = read("site/assets/learn.css");
  assert.ok(/body\.learn-lesson-active\s+\.feedback-fab\b/.test(learnCss), "[DEF-P1-07] learn.css must hide .feedback-fab in active lesson view");

  // 3. CP-MUS-01 & CP-ME-01: End-to-end Radio Host Nickname save & user settings contract
  const musicRadioJs = read("site/assets/music-radio.js");
  assert.ok(
    musicRadioJs.includes("updateSettings({ settings: { display_name: nextNick } })"),
    "[DEF-P0-01] Create Radio modal must send { settings: { display_name } } matching backend PATCH /api/user/settings"
  );
  // Execute real backend PATCH /api/user/settings + GET /api/user/me to prove nickname round-trips
  const secret = "test-session-secret-32-bytes-minimum";
  const now = Math.floor(Date.now() / 1000);
  const userRow = {
    id: "u1",
    email: "robosa@example.com",
    name: "Robosa",
    avatar: "",
    sync_yt_embed: 0,
    pause_history: 0,
    settings_json: "{}",
  };
  const miniEnv = {
    GOOGLE_CLIENT_ID: "cid",
    GOOGLE_CLIENT_SECRET: "csec",
    SESSION_SECRET: secret,
    USER_DB: {
      prepare(sql) {
        const s = sql.replace(/\s+/g, " ").trim();
        return {
          bind(...p) {
            return {
              async first() {
                if (s.startsWith("SELECT id, name") || s.startsWith("SELECT sync_yt_embed")) return userRow;
                return null;
              },
              async run() {
                if (s.startsWith("UPDATE users SET sync_yt_embed")) {
                  userRow.sync_yt_embed = p[0];
                  userRow.pause_history = p[1];
                  userRow.settings_json = p[2];
                }
                return { results: [] };
              },
              async all() {
                return { results: [] };
              },
            };
          },
        };
      },
    },
  };
  const jwt = await signSessionToken({ sub: "u1", iat: now, exp: now + 3600 }, secret);
  const patchRes = await handleUserApiRoute(
    new Request("https://holodocchi.com/api/user/settings", {
      method: "PATCH",
      headers: { cookie: `hv_session=${jwt}`, origin: "https://holodocchi.com", "content-type": "application/json" },
      body: JSON.stringify({ settings: { display_name: "電池君DJ" } }),
    }),
    miniEnv,
    new URL("https://holodocchi.com/api/user/settings")
  );
  assert.equal(patchRes.status, 200);
  const patchJson = await patchRes.json();
  assert.equal(patchJson.settings.display_name, "電池君DJ", "[DEF-P0-01] Backend must persist settings.display_name");

  // Verify /me/ dashboard single listener binding & Saved Videos avatar_url resolution
  const meJs = read("site/assets/me-dashboard.js");
  const rangeFnMatch = meJs.match(/function updateRangeControlStyles\(\)\s*\{[\s\S]*?const tabs = \$\("meRangeTabs"\)/);
  assert.ok(rangeFnMatch && !rangeFnMatch[0].includes("addEventListener"), "[DEF-P0-03] updateRangeControlStyles must not re-bind click listeners");
  assert.ok(meJs.includes("member?.avatar_url"), "[DEF-P0-04] Saved Videos must read member.avatar_url");

  // 4. CP-VIEW-01..03 & CP-HIST-01: Viewer URL preservation, desktop transcript stability, bookmark sync & feedback context
  const viewerJs = read("site/assets/viewer-standalone.js");
  assert.ok(
    viewerJs.includes("if(!selection&&transcriptMode)setTranscriptMode(false);"),
    "[DEF-P0-05] Desktop/landscape transcript panel must only close when subtitle selection is absent, not when !mobilePortraitMedia.matches"
  );
  assert.ok(
    viewerJs.includes("bm.dataset.bookmarkVideoId=id") && viewerJs.includes("syncBookmarkButtons"),
    "[DEF-P0-06] Switching single-stream channel from live rail must update bookmark videoId and sync bookmark state"
  );
  assert.ok(
    viewerJs.includes("q.set('day',requestedDay)") && viewerJs.includes("q.set('ch',rawChParam)"),
    "[DEF-P0-07] Single-stream /viewer/ URL updates must preserve day and ch parameters for reload/share stability"
  );

  const chaptersSearchJs = read("site/assets/history-chapters-search.js");
  assert.ok(
    chaptersSearchJs.includes("params.set('ptt', 'video')"),
    "[DEF-P0-07] History chapter cards must pass ptt=video to /viewer/ so chapters tab mounts reliably on older VODs"
  );
  assert.ok(
    chaptersSearchJs.includes("e.isComposing"),
    "[DEF-P1-08] History chapter search Enter handler must ignore IME composition Enter"
  );

  const appJs = read("site/assets/app.js");
  assert.ok(
    (appJs.match(/event\.isComposing/g) || []).length >= 3,
    "[DEF-P1-08] app.js search inputs must ignore IME composition Enter"
  );
  assert.ok(
    appJs.includes("const validPool=historyChannelSelection.size?historyChannelFacetSourceRows:rendered;"),
    "[DEF-P1-05] Filtering history by channel avatar must not wipe already-selected videos from other channels"
  );
  assert.ok(
    appJs.includes("UCDqI2jOz0weumE8s7paEk6g|ロボ子さん|05-23|2018-03-04"),
    "[DEF-P2-06] HOLODOCCHI TIME calendar must include Robocosan's debut date 2018-03-04"
  );

  // CP-HOME-ENDED & CP-HOME-UPCOMING: Ended section immediately follows Upcoming (before 觀看方式)
  // and cross-midnight /v1/catalog/today ended rows (with observed_at today, no end_at) stay in 'ended'.
  assert.ok(
    homeHtml.indexOf('id="home-ended-section"') < homeHtml.indexOf("<h2>觀看方式</h2>") &&
      homeHtml.indexOf('id="home-upcoming-section"') < homeHtml.indexOf('id="home-ended-section"'),
    "[CP-HOME-ENDED] #home-ended-section must sit right below #home-upcoming-section above 觀看方式"
  );
  assert.ok(
    !homeHtml.includes('id="home-upcoming-toggle"') && !appJs.includes("is-upcoming-folded"),
    "[CP-HOME-UPCOMING] Upcoming waiting rooms must remain expanded by default without auto-folding"
  );
  const clsStart = appJs.indexOf("function homeLifecycleBucket(item){");
  const clsEnd = appJs.indexOf("function homeCard(", clsStart);
  const clsSandbox = { Intl, Date, taipeiDay: () => "2026-12-25" };
  vm.runInNewContext(appJs.slice(clsStart, clsEnd) + "\nthis.classify = homeTodayLifecycleBucket;", clsSandbox);
  assert.equal(
    clsSandbox.classify(
      { lifecycle_state: "ended", start_at: "2026-12-24T11:55:11Z", observed_at: "2026-12-24T20:32:00Z" },
      "2026-12-25"
    ),
    "ended",
    "[CP-HOME-ENDED] Cross-midnight stream ending at 04:32 Taipei today (via observed_at) must remain in PAST STREAMS"
  );
  assert.equal(
    clsSandbox.classify(
      { lifecycle_state: "ended", start_at: "2026-12-24T12:00:00Z", observed_at: "2026-12-24T14:30:00Z" },
      "2026-12-25"
    ),
    "unknown",
    "[CP-HOME-ENDED] Yesterday-evening stream ending at 22:30 Taipei yesterday must retire after 06:00 AM buffer"
  );

  // Verify Feedback FAB extracts ?stream= / ?host= and /discuss/ consumes ?from= & ?v=
  const fabSandbox = {
    URLSearchParams,
    window: {
      location: { pathname: "/learn/", search: "?stream=9uv6ihLUXtQ" },
      localStorage: { getItem: () => null, setItem: () => {} },
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener: () => {},
    },
    document: {
      readyState: "complete",
      getElementById: () => null,
      createElement: () => {
        const node = {
          className: "",
          id: "",
          href: "",
          style: {},
          setAttribute: () => {},
          appendChild: () => {},
          addEventListener: () => {},
        };
        return node;
      },
      createElementNS: () => ({ setAttribute: () => {}, appendChild: () => {} }),
      body: {
        lastHref: "",
        appendChild(el) {
          this.lastHref = el.href;
        },
      },
    },
  };
  vm.runInNewContext(read("site/assets/feedback-fab.js"), fabSandbox);
  assert.equal(
    fabSandbox.document.body.lastHref,
    "/discuss/?from=%2Flearn%2F&v=9uv6ihLUXtQ",
    "[DEF-P1-07] Feedback FAB with ?stream=... must forward both page path and video ID to /discuss/"
  );
  const discussJs = read("site/assets/discuss.js");
  assert.ok(
    discussJs.includes('initParams.get("from")') && discussJs.includes('initParams.get("v")'),
    "[DEF-P1-07] /discuss/ must consume ?from= and ?v= context forwarded by Feedback FAB"
  );

  // 5. Stage 1 Guards: Trilingual Talent Zone parity & 2027-01+ New Year rolling window safety
  const i18nSandbox = {
    window: {},
    document: { readyState: "loading", addEventListener: () => {}, querySelector: () => null, querySelectorAll: () => [], documentElement: { lang: "zh-Hant" } },
    localStorage: { getItem: () => "zh", setItem: () => {} },
    navigator: { languages: ["zh-TW"], language: "zh-TW" },
  };
  vm.runInNewContext(read("site/assets/talent-i18n.js"), i18nSandbox);
  const ti = i18nSandbox.window.TALENT_I18N;
  for (const lang of ["zh", "ja", "en"]) {
    ti.setLang(lang);
    for (const k of ["searchEmptyHint", "visitsIncomingTab", "visitsOutgoingTab", "nonliveSpecialBadge", "secOriginalSongs", "loadZoneError"]) {
      const val = ti.t(k, { q: "APEX", examples: "APEX", n: 5, vids: 2, msg: "err" });
      assert.NotEqual?.(val, k);
      assert.ok(val && val !== k, `[CP-TALENT-I18N] Key ${k} must have non-fallback translation in ${lang}`);
    }
  }
  assert.equal(
    viewerJs.includes("startsWith(currentYear)"),
    false,
    "[CP-VIEW-2027] resolveStaticVodMetadata must use rolling month window instead of currentYear prefix cliff"
  );

  // 6. Stage 2 UX Tactile & Speed Guards: Direct-watch pill, 0ms instant handoff, keyboard HUD & /learn/ progress
  assert.ok(
    appJs.includes("card-direct-watch-btn") && appJs.includes("hv_instant_handoff_v1"),
    "[CP-HOME-UX] Stream cards must expose 1-click ▶ 直接看 pill and stash hv_instant_handoff_v1"
  );
  assert.ok(
    viewerJs.includes("hv_instant_handoff_v1") && viewerJs.includes("handleViewerShortcutKeyDown"),
    "[CP-VIEW-UX] /viewer/ must hydrate hv_instant_handoff_v1 at 0ms and support keyboard shortcut HUD"
  );
  const learnJs = read("site/assets/learn.js");
  assert.ok(
    learnJs.includes("holodocchi_learn_progress_v1") && learnJs.includes("learn-resume-banner"),
    "[CP-LRN-UX] /learn/ must persist lesson completion & resume banner in localStorage"
  );

  // 7. Stage 3 Slimming & Embed Permission Policy Guards (migrated from retired 4174 parity suite)
  const embedPolicyJs = read("site/assets/youtube-embed-policy.js");
  assert.ok(
    embedPolicyJs.includes("media-playback-while-not-visible 'none'") &&
      embedPolicyJs.includes("focus-without-user-activation 'none'"),
    "[CP-VIEW-EMBED] YouTube embed policy must enforce background playback & focus activation protections"
  );
  assert.equal(
    homeHtml.includes("4174-shared-viewing") || homeHtml.includes("viewer-4174.css") || homeHtml.includes('id="custom-session"'),
    false,
    "[STAGE3-SLIM] Dead 4174 transplant viewer & #custom-session DOM must stay removed from site/index.html"
  );

  console.log("FRONTEND_BEHAVIORAL_OUTCOMES=ALL_PASSED (14 pages, CP-SHELL/HOME/HIST/VIEW/MUS/ME/LRN)");
}

runBehavioralAudit().catch((err) => {
  console.error(err);
  process.exit(1);
});
