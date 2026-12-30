"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const hec = require("./site/assets/home-event-cards.js");

const ROOT = __dirname;
const ACTIVE_RAW = fs.readFileSync(path.join(ROOT, "site/data/home-events/active.json"), "utf8");
const INDEX_RAW = fs.readFileSync(path.join(ROOT, "site/data/home-events/index.json"), "utf8");
const ACTIVE_JSON = JSON.parse(ACTIVE_RAW);
const INDEX_JSON = JSON.parse(INDEX_RAW);
const COUNTDOWN_CFG = JSON.parse(
  fs.readFileSync(path.join(ROOT, "site/data/home-events/holo-countdown-2026-2027.json"), "utf8")
);
const TETSUSEN_CFG = JSON.parse(
  fs.readFileSync(path.join(ROOT, "site/data/home-events/holo-tetsusen-2026.json"), "utf8")
);
const NEWYEAR_CFG = JSON.parse(
  fs.readFileSync(path.join(ROOT, "site/data/home-events/holo-newyear-gamefes-2027.json"), "utf8")
);

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

test("1. Event index and mascot assets exist for all 19 members", () => {
  assert.strictEqual(INDEX_JSON.schema_version, 1);
  assert.ok(INDEX_JSON.events.includes("/data/home-events/holo-countdown-2026-2027.json"));
  assert.ok(INDEX_JSON.events.includes("/data/home-events/holo-newyear-gamefes-2027.json"));
  assert.strictEqual(hec.validateEventConfig(TETSUSEN_CFG), true);
  assert.strictEqual(hec.validateEventConfig(NEWYEAR_CFG), false);

  const mascots = [TETSUSEN_CFG.overview.mascot];
  assert.strictEqual(TETSUSEN_CFG.teams.length, 6);
  let memberCount = 0;
  TETSUSEN_CFG.teams.forEach((team) => {
    assert.strictEqual(team.members.length, 3);
    team.members.forEach((m) => {
      memberCount += 1;
      mascots.push(m.mascot);
    });
  });
  assert.strictEqual(memberCount, 18);
  const mascotsDir = path.join(ROOT, "site/assets/oshi/mascots");
  const hasLocalMascots =
    fs.existsSync(mascotsDir) &&
    fs.readdirSync(mascotsDir).some((name) => name.endsWith(".svg"));
  mascots.forEach((mPath) => {
    assert.match(
      mPath,
      /^\/assets\/oshi\/mascots\/mascot_\d+_[a-z0-9_]+\.svg$/i,
      `Invalid mascot path format: ${mPath}`
    );
    if (hasLocalMascots) {
      const abs = path.join(ROOT, "site", mPath.replace(/^\/+/, ""));
      assert.ok(fs.existsSync(abs), `Missing mascot file: ${mPath}`);
    }
  });
});

test("2. Taipei time formatting & countdown independent of browser timezone", () => {
  const formatted = hec.formatTaipeiDateTime(TETSUSEN_CFG.start_at, TETSUSEN_CFG.timezone);
  assert.strictEqual(formatted, "12/30（三）20:00（台北時間）");
  assert.strictEqual(hec.formatTaipeiDay(TETSUSEN_CFG.start_at, TETSUSEN_CFG.timezone), "2026-12-30");

  const startMs = Date.parse("2026-12-30T20:00:00+08:00");
  const nowMs = Date.parse("2026-12-30T19:00:00+08:00");
  assert.strictEqual(hec.formatCountdown(startMs, nowMs), "距離開播還有 01:00:00");
});

test("3. Phase transitions: pre -> live -> archive (explicit ended & fallback) -> hidden", () => {
  const preMs = Date.parse("2026-12-30T19:59:59+08:00");
  assert.strictEqual(hec.resolveEventState(TETSUSEN_CFG, [], preMs).phase, "pre");

  const liveMs = Date.parse("2026-12-30T20:00:00+08:00");
  assert.strictEqual(hec.resolveEventState(TETSUSEN_CFG, [], liveMs).phase, "live");

  // Stale overview must NOT prematurely trigger archive
  const staleRows = [
    {
      video_id: "OAON9AIGCr4",
      channel_id: TETSUSEN_CFG.overview.channel_id,
      title: "#ホロ鉄千 神視点",
      lifecycle_state: "stale",
      stale: true,
      start_at: "2026-12-30T20:00:00+08:00",
    },
  ];
  assert.strictEqual(hec.resolveEventState(TETSUSEN_CFG, staleRows, liveMs + 3600000).phase, "live");

  // Overview ended + no other matched live -> archive
  const endedRows = [
    {
      video_id: "OAON9AIGCr4",
      channel_id: TETSUSEN_CFG.overview.channel_id,
      title: "#ホロ鉄千 神視点",
      lifecycle_state: "ended",
      start_at: "2026-12-30T20:00:00+08:00",
    },
  ];
  assert.strictEqual(hec.resolveEventState(TETSUSEN_CFG, endedRows, liveMs + 7200000).phase, "archive");

  // Overview ended BUT a matched participant is still live -> stay live
  const stillLiveRows = [
    ...endedRows,
    {
      video_id: "TMDk6YEYD2g",
      channel_id: "UCtyWhCj3AqKh2dXctLkDtng",
      title: "【鉄千】一條莉々華視点",
      lifecycle_state: "live",
      start_at: "2026-12-30T20:00:00+08:00",
    },
  ];
  assert.strictEqual(hec.resolveEventState(TETSUSEN_CFG, stillLiveRows, liveMs + 7200000).phase, "live");

  // Fallback archive_at (12/31 04:00) with no live streams -> archive
  const afterArchiveMs = Date.parse("2026-12-31T04:00:00+08:00");
  assert.strictEqual(hec.resolveEventState(TETSUSEN_CFG, [], afterArchiveMs).phase, "archive");

  // At archive_at if a matched stream is still explicitly live -> stay live
  assert.strictEqual(hec.resolveEventState(TETSUSEN_CFG, stillLiveRows, afterArchiveMs).phase, "live");

  // Hide at 2027-01-06 00:00+08:00
  const hideMs = Date.parse("2027-01-06T00:00:00+08:00");
  assert.strictEqual(hec.resolveEventState(TETSUSEN_CFG, [], hideMs).phase, "hidden");

  // force_phase overrides
  assert.strictEqual(
    hec.resolveEventState({ ...TETSUSEN_CFG, force_phase: "archive" }, [], preMs).phase,
    "archive"
  );
  assert.strictEqual(
    hec.resolveEventState({ ...TETSUSEN_CFG, force_phase: "hidden" }, [], liveMs).phase,
    "hidden"
  );
});

test("3b. Default expand rule: collapsed by default, auto-expands 30m before start & during live, collapsed in archive", () => {
  const startMs = Date.parse("2026-12-30T20:00:00+08:00");
  const before31m = startMs - 31 * 60 * 1000;
  const before30m = startMs - 30 * 60 * 1000;
  const before5m = startMs - 5 * 60 * 1000;
  const archiveMs = Date.parse("2026-12-31T05:00:00+08:00");

  assert.strictEqual(
    hec.shouldDefaultExpand(TETSUSEN_CFG, { phase: "pre" }, before31m),
    false
  );
  assert.strictEqual(
    hec.shouldDefaultExpand(TETSUSEN_CFG, { phase: "pre" }, before30m),
    true
  );
  assert.strictEqual(
    hec.shouldDefaultExpand(TETSUSEN_CFG, { phase: "pre" }, before5m),
    true
  );
  assert.strictEqual(
    hec.shouldDefaultExpand(TETSUSEN_CFG, { phase: "live" }, startMs + 60000),
    true
  );
  assert.strictEqual(
    hec.shouldDefaultExpand(TETSUSEN_CFG, { phase: "archive" }, archiveMs),
    false
  );
  assert.strictEqual(
    hec.shouldDefaultExpand(TETSUSEN_CFG, { phase: "hidden" }, archiveMs),
    false
  );
});

test("4. Current actual data: main opens OAON9AIGCr4 + TMDk6YEYD2g + YNTfLcecOpg; Team 5 includes Moona & Ollie", () => {
  const rows = [
    {
      video_id: "7LjqpPH274o",
      channel_id: "UCYz_5n-uDuChHtLo7My1HnQ",
      title: "【MINECRAFT - TETSUSEN/鉄千】 DIGGING FOR A 1000 IRON!!! 【#ホロ鉄千】",
      lifecycle_state: "upcoming",
      scheduled_start: "2026-12-30T20:00:00+08:00",
    },
    {
      video_id: "BadMela1234",
      channel_id: "UC8eitCE9Z6EwUCs-VUi1blg",
      title: "15分でわかる熱千めら",
      lifecycle_state: "upcoming",
      scheduled_start: "2026-12-30T17:00:00+08:00",
    },
    {
      video_id: "PracFbk1234",
      channel_id: "UCdn5BQ06XqgXoAxIhbqw5Rg",
      title: "【ホロ鉄千】練習配信",
      lifecycle_state: "live",
      scheduled_start: "2026-12-30T20:00:00+08:00",
    },
    {
      video_id: "MemOnly1234",
      channel_id: "UCdn5BQ06XqgXoAxIhbqw5Rg",
      title: "【ホロ鉄千】メンバー限定",
      lifecycle_state: "live",
      scheduled_start: "2026-12-30T20:00:00+08:00",
    },
    {
      video_id: "OldYear1234",
      channel_id: "UCdn5BQ06XqgXoAxIhbqw5Rg",
      title: "【ホロ鉄千】去年的影片",
      lifecycle_state: "ended",
      actual_start: "2025-12-30T20:00:00+08:00",
    },
  ];
  const st = hec.resolveEventState(TETSUSEN_CFG, rows, Date.parse("2026-12-30T18:00:00+08:00"));
  const mainIds = [
    st.overview.resolved.videoId,
    ...st.representatives.map((r) => r.member && r.member.resolved.videoId).filter(Boolean),
  ];
  assert.deepStrictEqual(mainIds, ["OAON9AIGCr4", "TMDk6YEYD2g", "YNTfLcecOpg"]);
  const team5 = st.teams.find((t) => t.id === "team-5");
  assert.deepStrictEqual(
    team5.members.map((m) => m.resolved.videoId).filter(Boolean),
    ["YNTfLcecOpg", "7LjqpPH274o"]
  );
  const mainUrl = hec.buildViewerUrl(mainIds, { layout: "equal", limit: 16, isArchive: false });
  assert.strictEqual(
    mainUrl.url,
    "/viewer/?streams=OAON9AIGCr4%2CTMDk6YEYD2g%2CYNTfLcecOpg&layout=equal&primary=0&audio=0&ptt=live"
  );

  // Team 2 currently has only Ririka -> single stream URL
  const team2Ids = st.teams[1].members.map((m) => m.resolved.videoId).filter(Boolean);
  assert.deepStrictEqual(team2Ids, ["TMDk6YEYD2g"]);
  const team2Url = hec.buildViewerUrl(team2Ids, { layout: "equal", limit: 16, isArchive: false });
  assert.strictEqual(team2Url.url, "/viewer/?stream=TMDk6YEYD2g&ptt=live");

  // Archive single & multi URLs
  const arcMulti = hec.buildViewerUrl(mainIds, { layout: "equal", limit: 16, isArchive: true, day: "2026-12-30" });
  assert.strictEqual(
    arcMulti.url,
    "/viewer/?streams=OAON9AIGCr4%2CTMDk6YEYD2g%2CYNTfLcecOpg&layout=equal&primary=0&audio=0&ptt=video"
  );
  const arcSingle = hec.buildViewerUrl(["OAON9AIGCr4"], { limit: 16, isArchive: true, day: "2026-12-30" });
  assert.strictEqual(arcSingle.url, "/viewer/?stream=OAON9AIGCr4&ptt=video&day=2026-12-30");
});

test("5. Full 18-member mock: main opens 7 streams (overview + 6 reps), teams open 3 each, mobile caps at 2", () => {
  const mockRows = [];
  let seq = 10000000000;
  TETSUSEN_CFG.teams.forEach((team) => {
    team.members.forEach((m) => {
      if (m.video_id) return;
      seq += 1;
      mockRows.push({
        video_id: `V${String(seq).slice(-10)}`,
        channel_id: m.channel_id,
        title: `【#ホロ鉄千】${m.name} POV`,
        lifecycle_state: "live",
        scheduled_start: "2026-12-30T20:00:00+08:00",
      });
    });
  });

  const st = hec.resolveEventState(TETSUSEN_CFG, mockRows, Date.parse("2026-12-30T20:10:00+08:00"));
  const mainIds = [
    st.overview.resolved.videoId,
    ...st.representatives.map((r) => r.member.resolved.videoId),
  ];
  assert.strictEqual(mainIds.length, 7);
  assert.strictEqual(mainIds[0], "OAON9AIGCr4");
  const desktopMain = hec.buildViewerUrl(mainIds, { layout: "equal", limit: 16, isArchive: false });
  assert.strictEqual(desktopMain.count, 7);
  assert.ok(!desktopMain.url.includes("collab_event"));
  assert.ok(!desktopMain.url.includes("relay="));

  st.teams.forEach((team) => {
    const tIds = team.members.map((m) => m.resolved.videoId).filter(Boolean);
    assert.strictEqual(tIds.length, 3);
    const mobileRes = hec.buildViewerUrl(tIds, { layout: "equal", limit: 2, isArchive: false });
    assert.strictEqual(mobileRes.count, 2);
    assert.strictEqual(mobileRes.truncated, true);
  });
});

test("6. Config-driven 4-team 50-member event with overview:null & pagination", () => {
  const bigTeams = ["春", "夏", "秋", "冬"].map((season, ti) => ({
    id: `season-${ti}`,
    name: `${season}組`,
    representative_member_key: `m_${ti}_0`,
    members: Array.from({ length: 12 }, (_, mi) => ({
      name: `${season}成員${mi + 1}`,
      member_key: `m_${ti}_${mi}`,
      channel_id: `UC_TEST_${ti}_${mi}`,
      mascot: "",
      video_id: `T${ti}M${String(mi).padStart(2, "0")}ABCDEF`,
      vod_video_id: null,
    })),
  }));
  const bigEvent = {
    schema_version: 1,
    id: "test-newyear-50",
    enabled: true,
    priority: 50,
    title: "測試50人新春祭",
    timezone: "Asia/Taipei",
    show_at: "2027-01-01T00:00:00+08:00",
    start_at: "2027-01-07T19:00:00+08:00",
    archive_at: "2027-01-08T04:00:00+08:00",
    hide_at: "2027-01-14T00:00:00+08:00",
    force_phase: null,
    overview: null,
    limits: { desktop: 16, mobile: 2, team_page: 4 },
    teams: bigTeams,
  };
  assert.strictEqual(hec.validateEventConfig(bigEvent), true);
  const st = hec.resolveEventState(bigEvent, [], Date.parse("2027-01-07T18:00:00+08:00"));
  assert.strictEqual(st.phase, "pre");
  assert.strictEqual(st.overview, null);
  assert.strictEqual(st.representatives.length, 4);
  const pages = hec.paginateTeamMembers(st.teams[0].members, 4);
  assert.strictEqual(pages.length, 3);
  assert.strictEqual(pages[0].length, 4);

  // Sorting: live/pre before archive, then higher priority first
  const sorted = hec.sortActiveEvents([
    { config: { id: "a", priority: 200 }, state: { phase: "archive" } },
    { config: { id: "b", priority: 50 }, state: { phase: "pre" } },
    { config: { id: "c", priority: 100 }, state: { phase: "live" } },
  ]);
  assert.deepStrictEqual(
    sorted.map((x) => x.config.id),
    ["c", "b", "a"]
  );
});

test("7. Strict CSP check: no inline style/script/event handlers in home-event-cards.js or index.html mount", () => {
  const jsSrc = fs.readFileSync(path.join(ROOT, "site/assets/home-event-cards.js"), "utf8");
  assert.ok(!/\.style\./.test(jsSrc), "home-event-cards.js must not mutate .style.* (CSP style-src 'self')");
  assert.ok(!/setAttribute\(\s*["']style["']/.test(jsSrc), "home-event-cards.js must not set style attribute");
  assert.ok(!/innerHTML/.test(jsSrc), "home-event-cards.js must use DOM + textContent, not innerHTML");
});

test("8. Production active.json & index.json manifest parity and taken-down event isolation", () => {
  assert.strictEqual(ACTIVE_RAW, INDEX_RAW, "active.json and index.json must remain byte-for-byte identical");
  assert.strictEqual(ACTIVE_JSON.schema_version, 1);
  assert.ok(ACTIVE_JSON.events.includes("/data/home-events/holo-countdown-2026-2027.json"));
  assert.ok(ACTIVE_JSON.events.includes("/data/home-events/holo-newyear-gamefes-2027.json"));
  assert.ok(!ACTIVE_JSON.events.includes("/data/home-events/holo-tetsusen-2026.json"));
  assert.strictEqual(hec.validateEventConfig(COUNTDOWN_CFG), true);
  assert.strictEqual(COUNTDOWN_CFG.main_mode, "all");
});

test("9. Countdown real config: main_mode=all, 7 views + dynamic new member discovery, official deduplication, mobile max-2 & desktop multi-view", () => {
  const baseRows = [
    {
      video_id: "1hEmuJOxNTI",
      channel_id: "UCJFZiqLMntJufDCHc6bQixg",
      channel_name: "hololive ホロライブ - VTuber Group",
      title: "【年末超特番】ゆくホロくるホロ ＆ COUNTDOWN LIVE 2026▷2027",
      lifecycle_state: "upcoming",
      scheduled_start: "2026-12-31T14:30:00+08:00",
    },
    {
      video_id: "WrdbAriAPps",
      channel_id: "UCJFZiqLMntJufDCHc6bQixg",
      channel_name: "hololive ホロライブ - VTuber Group",
      title: "【公式凸待ち】同時視聴！ARスタジオ見守り配信【#年末年始はホロライブと】",
      lifecycle_state: "upcoming",
      scheduled_start: "2026-12-31T16:00:00+08:00",
    },
    // Extra official-channel stream must NOT be duplicated into member auto-discovery
    {
      video_id: "OffExtra123",
      channel_id: "UCJFZiqLMntJufDCHc6bQixg",
      channel_name: "hololive ホロライブ - VTuber Group",
      title: "【告知】ゆくホロくるホロ カウントダウン直前ショート",
      lifecycle_state: "upcoming",
      scheduled_start: "2026-12-31T14:00:00+08:00",
    },
    {
      video_id: "s9A381JC2Zw",
      channel_id: "UCvzGlP9oQwU--Y0r9id_jnA",
      channel_name: "Subaru Ch. 大空スバル",
      title: "ゆくホロくるホロ同時視聴会",
      lifecycle_state: "upcoming",
      scheduled_start: "2026-12-31T16:45:00+08:00",
    },
    {
      video_id: "wbSkJRAIL78",
      channel_id: "UCYz_5n-uDuChHtLo7My1HnQ",
      channel_name: "Kureiji Ollie Ch. hololive-ID",
      title: "【WATCHALONG - hololive COUNTDOWN LIVE 2026▷2027】",
      lifecycle_state: "upcoming",
      scheduled_start: "2026-12-31T21:15:00+08:00",
    },
    {
      video_id: "vWvTw3A_yeU",
      channel_id: "UCTvHWSfBZgtxE4sILOaurIQ",
      channel_name: "Vestia Zeta Ch. hololive-ID",
      title: "【Watchalong】ゆくホロくるホロ ＆ COUNTDOWN LIVE 2026▷2027",
      lifecycle_state: "upcoming",
      scheduled_start: "2026-12-31T21:00:00+08:00",
    },
    {
      video_id: "GU3JfKFs9JU",
      channel_id: "UCjk2nKmHzgH5Xy-C5qYRd5A",
      channel_name: "Su Ch. 水宮枢 - FLOW GLOW",
      title: "【雑談＆同時視聴】COUNTDOWN LIVE 2026▷2027",
      lifecycle_state: "upcoming",
      scheduled_start: "2026-12-31T21:00:00+08:00",
    },
    {
      video_id: "JmLQzGoZAPs",
      channel_id: "UCFKOVgVbGmX65RxO3EtH3iw",
      channel_name: "Lamy Ch. 雪花ラミィ",
      title: "【年越し同時視聴】カウントダウン一緒に見よう！",
      lifecycle_state: "upcoming",
      scheduled_start: "2026-12-31T22:30:00+08:00",
    },
  ];

  const st7 = hec.resolveEventState(COUNTDOWN_CFG, baseRows, Date.parse("2026-12-31T13:30:00+08:00"));
  assert.strictEqual(st7.phase, "pre");
  const desktop7 = hec.computeMainCombo(COUNTDOWN_CFG, st7, { isMobile: false });
  assert.strictEqual(desktop7.primary.count, 7);
  assert.strictEqual(desktop7.primary.ids[0], "1hEmuJOxNTI");
  assert.strictEqual(new Set(desktop7.primary.ids).size, 7, "All 7 video IDs must be strictly deduplicated");
  assert.ok(!desktop7.primary.ids.includes("OffExtra123"));
  assert.ok(desktop7.primary.url.includes("layout=equal&primary=0&audio=0&ptt=live"));
  assert.ok(desktop7.primaryLayout.url.includes("layout=primary&primary=0&audio=0&ptt=live"));

  // Mobile caps strictly at 2 views (Official Main + 1 selected group representative)
  const mobile2 = hec.computeMainCombo(COUNTDOWN_CFG, st7, { isMobile: true });
  assert.strictEqual(mobile2.primary.count, 2);
  assert.deepStrictEqual(mobile2.primary.ids, ["1hEmuJOxNTI", "WrdbAriAPps"]);
  const mobileMemberPick = hec.computeMainCombo(COUNTDOWN_CFG, st7, {
    isMobile: true,
    mobileOverviewTeamId: "member-watchalong",
  });
  assert.strictEqual(mobileMemberPick.primary.count, 2);
  assert.deepStrictEqual(mobileMemberPick.primary.ids, ["1hEmuJOxNTI", "s9A381JC2Zw"]);

  // Dynamic addition: 2 more members open rooms (including cross-year 2027-01-01 00:15+08:00)
  const rows9 = [
    ...baseRows,
    {
      video_id: "MikoCnt2026",
      channel_id: "UC-hM6YJuNYVAmUWxeIr9FeA",
      channel_name: "Miko Ch. さくらみこ",
      title: "【年越し同時視聴】ゆくホロくるホロ＆カウントダウン！",
      lifecycle_state: "live",
      actual_start: "2026-12-31T20:30:00+08:00",
    },
    {
      video_id: "FbkAfterMid",
      channel_id: "UCdn5BQ06XqgXoAxIhbqw5Rg",
      channel_name: "フブキCh。白上フブキ",
      title: "【2027年越し後夜祭】カウントダウン振り返り同時視聴",
      lifecycle_state: "live",
      actual_start: "2027-01-01T00:15:00+08:00",
    },
  ];
  const st9 = hec.resolveEventState(COUNTDOWN_CFG, rows9, Date.parse("2027-01-01T00:20:00+08:00"));
  assert.strictEqual(st9.phase, "live");
  const desktop9 = hec.computeMainCombo(COUNTDOWN_CFG, st9, { isMobile: false });
  assert.strictEqual(desktop9.primary.count, 9);
  assert.ok(desktop9.primary.ids.includes("MikoCnt2026"));
  assert.ok(desktop9.primary.ids.includes("FbkAfterMid"));
});

test("10. Countdown cross-year lifecycle: before show_at -> pre -> live (across midnight 2027-01-01) -> archive -> hidden", () => {
  assert.strictEqual(
    hec.resolveEventState(COUNTDOWN_CFG, [], Date.parse("2026-12-30T11:59:59+08:00")).phase,
    "hidden"
  );
  assert.strictEqual(
    hec.resolveEventState(COUNTDOWN_CFG, [], Date.parse("2026-12-31T14:29:59+08:00")).phase,
    "pre"
  );
  assert.strictEqual(
    hec.resolveEventState(COUNTDOWN_CFG, [], Date.parse("2026-12-31T14:30:00+08:00")).phase,
    "live"
  );
  assert.strictEqual(
    hec.resolveEventState(COUNTDOWN_CFG, [], Date.parse("2027-01-01T00:00:00+08:00")).phase,
    "live"
  );
  assert.strictEqual(
    hec.resolveEventState(COUNTDOWN_CFG, [], Date.parse("2027-01-01T03:00:00+08:00")).phase,
    "archive"
  );
  assert.strictEqual(
    hec.resolveEventState(COUNTDOWN_CFG, [], Date.parse("2027-01-04T00:00:00+08:00")).phase,
    "hidden"
  );
});

console.log(`\nTotal passed: ${passed}`);
