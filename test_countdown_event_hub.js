"use strict";

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

require("./site/assets/event-hub-core.js");
const core = globalThis.HoloEventHubCore;

const ROOT = __dirname;
const COUNTDOWN_HUB_CFG = JSON.parse(
  fs.readFileSync(path.join(ROOT, "site/data/events/countdown-2026-2027.json"), "utf8")
);

class FakeElement {
  constructor(tagName, ownerDocument) {
    this.tagName = String(tagName || "div").toUpperCase();
    this.ownerDocument = ownerDocument;
    this.className = "";
    this.id = "";
    this.href = "";
    this.target = "";
    this.rel = "";
    this.type = "";
    this.disabled = false;
    this.hidden = false;
    this.dataset = {};
    this.attributes = new Map();
    this.children = [];
    this._text = "";
    this.classList = {
      toggle: (cls, force) => {
        const set = new Set(this.className.split(/\s+/).filter(Boolean));
        const add = force === undefined ? !set.has(cls) : Boolean(force);
        if (add) set.add(cls);
        else set.delete(cls);
        this.className = [...set].join(" ");
      },
      contains: (cls) => this.className.split(/\s+/).filter(Boolean).includes(cls),
    };
  }
  set textContent(val) {
    this.children = [];
    this._text = val === null || val === undefined ? "" : String(val);
  }
  get textContent() {
    if (!this.children.length) return this._text;
    return this._text + this.children.map((c) => c.textContent).join(" ");
  }
  setAttribute(k, v) {
    this.attributes.set(k, String(v));
    if (k === "id") this.id = String(v);
  }
  getAttribute(k) {
    if (k === "href") return this.href || this.attributes.get("href") || null;
    return this.attributes.has(k) ? this.attributes.get(k) : null;
  }
  append(...nodes) {
    for (const n of nodes) {
      if (n && typeof n === "object") this.children.push(n);
    }
  }
  replaceChildren(...nodes) {
    this.children = [];
    this._text = "";
    this.append(...nodes);
  }
  addEventListener() {}
  querySelectorAll(predicate) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (predicate(child)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
}

function createFakeDom(eventId = "countdown-2026-2027") {
  const byId = new Map();
  const doc = {
    title: "",
    readyState: "loading",
    visibilityState: "visible",
    documentElement: null,
    body: null,
    createElement(tag) {
      return new FakeElement(tag, doc);
    },
    getElementById(id) {
      return byId.get(id) || null;
    },
    addEventListener() {},
  };
  doc.documentElement = new FakeElement("html", doc);
  doc.body = new FakeElement("body", doc);
  doc.body.dataset.eventId = eventId;
  doc.body.dataset.mainVideoId = "1hEmuJOxNTI";

  const ids = [
    "eventThemeToggle",
    "eventTitle",
    "eventSubtitle",
    "eventDateDisplay",
    "eventOfficialSources",
    "eventVerifyNotice",
    "eventPhaseBanner",
    "eventLoadStatus",
    "eventPracticeHeading",
    "eventPracticeGroups",
    "eventSegmentsHeading",
    "eventSegmentsGrid",
    "eventTeamsHeading",
    "eventTeamsGrid",
  ];
  for (const id of ids) {
    const node = new FakeElement("div", doc);
    node.id = id;
    byId.set(id, node);
    doc.body.append(node);
  }
  return { doc, byId };
}

const SAMPLE_LIVE_SNAPSHOT = [
  {
    video_id: "1hEmuJOxNTI",
    channel_id: "UCJFZiqLMntJufDCHc6bQixg",
    channel_name: "hololive ホロライブ - VTuber Group",
    title: "【年末超特番】ゆくホロくるホロ ＆ COUNTDOWN LIVE 2026▷2027【#年末年始はホロライブと】",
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
  // Intentionally unsorted input order to prove chronological sorting!
  {
    video_id: "JmLQzGoZAPs",
    channel_id: "UCFKOVgVbGmX65RxO3EtH3iw",
    channel_name: "Lamy Ch. 雪花ラミィ",
    title: "【年越し同時視聴】カウントダウンライブ一緒に見よう！【雪花ラミィ/ホロライブ】",
    lifecycle_state: "upcoming",
    scheduled_start: "2026-12-31T22:30:00+08:00",
  },
  {
    video_id: "wbSkJRAIL78",
    channel_id: "UCYz_5n-uDuChHtLo7My1HnQ",
    channel_name: "Kureiji Ollie Ch. hololive-ID",
    title: "【WATCHALONG - hololive COUNTDOWN LIVE 2026▷2027】RINGING IN 2027!!",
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
    video_id: "s9A381JC2Zw",
    channel_id: "UCvzGlP9oQwU--Y0r9id_jnA",
    channel_name: "Subaru Ch. 大空スバル",
    title: "【#年末年始はホロライブと】ゆくホロくるホロ同時視聴会しゅばあああああ！！",
    lifecycle_state: "upcoming",
    scheduled_start: "2026-12-31T16:45:00+08:00",
  },
  {
    video_id: "GU3JfKFs9JU",
    channel_id: "UCjk2nKmHzgH5Xy-C5qYRd5A",
    channel_name: "Su Ch. 水宮枢 - FLOW GLOW",
    title: "【雑談＆同時視聴】COUNTDOWN LIVE 2026▷2027 一緒に年越ししよう！",
    lifecycle_state: "upcoming",
    scheduled_start: "2026-12-31T21:00:00+08:00",
  },
  // Duplicate official row & unrelated / members-only / out-of-window noise that MUST be filtered out
  {
    video_id: "1hEmuJOxNTI",
    channel_id: "UCJFZiqLMntJufDCHc6bQixg",
    title: "Duplicate official main row",
    lifecycle_state: "upcoming",
    scheduled_start: "2026-12-31T14:30:00+08:00",
  },
  {
    video_id: "OffPromo123",
    channel_id: "UCJFZiqLMntJufDCHc6bQixg",
    title: "【告知】ゆくホロくるホロ PR ショート",
    lifecycle_state: "ended",
    scheduled_start: "2026-12-31T13:00:00+08:00",
  },
  {
    video_id: "MemLock1234",
    channel_id: "UC1DCedRgGHBdm81E1llLhOQ",
    title: "【メン限】年越しカウントダウン同時視聴",
    lifecycle_state: "upcoming",
    scheduled_start: "2026-12-31T22:00:00+08:00",
  },
  {
    video_id: "Old2025Cnt1",
    channel_id: "UC1DCedRgGHBdm81E1llLhOQ",
    title: "【年越し】ゆくホロくるホロ 2025▷2026",
    lifecycle_state: "ended",
    actual_start: "2025-12-31T22:00:00+08:00",
  },
];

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

test("1. Countdown streams separate Official (Main + AR) from Members, deduplicate, and never classify as practice", () => {
  assert.strictEqual(core.isCountdownEvent(COUNTDOWN_HUB_CFG), true);
  for (const s of SAMPLE_LIVE_SNAPSHOT) {
    assert.strictEqual(core.isPracticeStream(s, COUNTDOWN_HUB_CFG), false);
    assert.strictEqual(core.classifyPracticeSegment(s, COUNTDOWN_HUB_CFG), "unclassified");
  }
  assert.deepStrictEqual(core.groupPracticeStreams(SAMPLE_LIVE_SNAPSHOT, COUNTDOWN_HUB_CFG), []);

  const res = core.collectCountdownStreams(SAMPLE_LIVE_SNAPSHOT, COUNTDOWN_HUB_CFG);
  assert.deepStrictEqual(
    res.officialStreams.map((s) => s.video_id),
    ["1hEmuJOxNTI", "WrdbAriAPps"]
  );
  assert.strictEqual(res.officialStreams[0].official_badge, "官方跨年主台");
  assert.strictEqual(res.officialStreams[1].official_badge, "官方 AR 見守台");

  // Strict chronological sorting: 16:45 Subaru -> 21:00 Su / Zeta -> 21:15 Ollie -> 22:30 Lamy
  assert.deepStrictEqual(
    res.memberStreams.map((s) => s.video_id),
    ["s9A381JC2Zw", "GU3JfKFs9JU", "vWvTw3A_yeU", "wbSkJRAIL78", "JmLQzGoZAPs"]
  );
  // Zero overlap between official and member streams
  const offIds = new Set(res.officialStreams.map((s) => s.video_id));
  res.memberStreams.forEach((m) => assert.ok(!offIds.has(m.video_id)));
});

test("2. Dynamic newly opened member streams & cross-year 2027-01-01 timestamps sort accurately", () => {
  const dynamicStreams = [
    ...SAMPLE_LIVE_SNAPSHOT,
    {
      video_id: "MikoNew1234",
      channel_id: "UC-hM6YJuNYVAmUWxeIr9FeA",
      channel_name: "Miko Ch. さくらみこ",
      title: "【同時視聴】ゆくホロくるホロ＆カウントダウン見守るにぇ！",
      lifecycle_state: "live",
      actual_start: "2026-12-31T18:00:00+08:00",
    },
    {
      video_id: "AfterMid123",
      channel_id: "UChAnqc_AY5_I3Px5dig3X1Q",
      channel_name: "Korone Ch. 戌神ころね",
      title: "【年越し後夜祭】2027年あけおめ同時視聴！ #年末年始はホロライブと",
      lifecycle_state: "upcoming",
      scheduled_start: "2027-01-01T00:30:00+08:00",
    },
  ];
  const res = core.collectCountdownStreams(dynamicStreams, COUNTDOWN_HUB_CFG);
  assert.deepStrictEqual(
    res.memberStreams.map((s) => s.video_id),
    [
      "s9A381JC2Zw", // 16:45
      "MikoNew1234", // 18:00 (live newly discovered!)
      "GU3JfKFs9JU", // 21:00
      "vWvTw3A_yeU", // 21:00
      "wbSkJRAIL78", // 21:15
      "JmLQzGoZAPs", // 22:30
      "AfterMid123", // 2027-01-01 00:30 (cross-year!)
    ]
  );
  assert.strictEqual(core.formatTaipeiTime("2027-01-01T00:30:00+08:00", false), "2027/01/01 00:30");
});

test("3. Countdown DOM rendering across pre -> live -> archive has ZERO tournament/practice wording and auto-transitions in-page", () => {
  const { doc } = createFakeDom();
  globalThis.document = doc;
  globalThis.location = { search: "" };
  delete require.cache[require.resolve("./site/assets/event-hub.js")];
  require("./site/assets/event-hub.js");
  const hub = globalThis.HoloEventHub;

  const memberMap = new Map([
    ["UCvzGlP9oQwU--Y0r9id_jnA", { name_zh: "大空昴" }],
    ["UCYz_5n-uDuChHtLo7My1HnQ", { name_zh: "Kureiji Ollie" }],
    ["UCTvHWSfBZgtxE4sILOaurIQ", { name_zh: "Vestia Zeta" }],
    ["UCjk2nKmHzgH5Xy-C5qYRd5A", { name_zh: "水宮枢" }],
    ["UCFKOVgVbGmX65RxO3EtH3iw", { name_zh: "雪花菈米" }],
  ]);

  const forbiddenWords = ["練習台", "賽前模式", "一鍵開本組練習台", "種目", "依種目補檔"];

  // Phase 1: pre (2026-12-31 12:00+08:00)
  const preMs = Date.parse("2026-12-31T12:00:00+08:00");
  const p1 = hub.setRuntimeState(COUNTDOWN_HUB_CFG, SAMPLE_LIVE_SNAPSHOT, memberMap, preMs);
  assert.strictEqual(p1, "pre");
  const preText = doc.body.textContent;
  for (const bad of forbiddenWords) {
    assert.ok(!preText.includes(bad), `Forbidden tournament text "${bad}" appeared in pre phase`);
  }
  assert.ok(preText.includes("開播前倒數・同時視聽自動追蹤中"));
  assert.ok(preText.includes("12/31 台北時間官方節目表"));
  assert.ok(preText.includes("成員跨年同時視聽／倒數台（依開播時間排序 · 5 台）"));

  // Verify no " 隊" suffix on countdown cast headings
  const teamHeadings = doc
    .getElementById("eventTeamsGrid")
    .querySelectorAll((el) => el.tagName === "H3")
    .map((el) => el.textContent);
  assert.ok(teamHeadings.length === 4);
  teamHeadings.forEach((h) => assert.ok(!h.endsWith(" 隊"), `Unexpected team suffix in "${h}"`));

  // Phase 2: user stays on page across 14:30 -> checkPhaseTransition switches pre -> live automatically!
  const liveMs = Date.parse("2026-12-31T14:30:05+08:00");
  const transitionedToLive = hub.checkPhaseTransition(liveMs);
  assert.strictEqual(transitionedToLive, true);
  assert.strictEqual(hub.checkPhaseTransition(liveMs + 5000), false); // idempotent within same phase
  const liveText = doc.body.textContent;
  for (const bad of forbiddenWords) {
    assert.ok(!liveText.includes(bad), `Forbidden tournament text "${bad}" appeared in live phase`);
  }
  assert.ok(liveText.includes("跨年特番直播進行中"));

  // Phase 3: user stays on page across 2027-01-01 03:00 -> checkPhaseTransition switches live -> archive!
  const archiveMs = Date.parse("2027-01-01T03:00:05+08:00");
  const transitionedToArchive = hub.checkPhaseTransition(archiveMs);
  assert.strictEqual(transitionedToArchive, true);
  const archiveText = doc.body.textContent;
  for (const bad of forbiddenWords) {
    assert.ok(!archiveText.includes(bad), `Forbidden tournament text "${bad}" appeared in archive phase`);
  }
  assert.ok(archiveText.includes("跨年特番已結束・回顧補檔模式"));
});

test("4. Existing competition events (non-countdown) remain 100% intact without regression", () => {
  const tournamentCfg = {
    schema_version: 1,
    kind: "holodocchi.event",
    event_id: "shinshun-2027",
    title: "ホロ新春ゲーム祭2027",
    main_start_at: "2027-01-10T17:00:00+08:00",
    main_end_at: "2027-01-10T23:00:00+08:00",
    hashtags: ["ホロ新春ゲーム祭2027"],
    teams: [{ team_id: "spring", name: "春", channel_ids: ["UCdn5BQ06XqgXoAxIhbqw5Rg"] }],
    segments: [
      {
        segment_id: "mk8",
        name: "マリオカート",
        order: 1,
        channel_ids: ["UCdn5BQ06XqgXoAxIhbqw5Rg"],
        practice_keywords: ["マリカ", "マリオカート"],
      },
    ],
    practice_rules: {
      title_keywords: ["練習"],
      event_keywords: ["新春ゲーム祭"],
      hashtags: ["ホロ新春ゲーム祭2027"],
    },
    streams: { practice: [], main: ["MainComp123"] },
  };
  const streams = [
    {
      video_id: "MainComp123",
      channel_id: "UCJFZiqLMntJufDCHc6bQixg",
      title: "【#ホロ新春ゲーム祭2027】本配信",
      lifecycle_state: "upcoming",
    },
    {
      video_id: "PracMk81234",
      channel_id: "UCdn5BQ06XqgXoAxIhbqw5Rg",
      title: "【マリカ練習】新春ゲーム祭に向けて走る！",
      lifecycle_state: "live",
    },
  ];
  assert.strictEqual(core.isCountdownEvent(tournamentCfg), false);
  // Official main stream is NOT misclassified as practice even in competition mode
  assert.strictEqual(core.isPracticeStream(streams[0], tournamentCfg), false);
  assert.strictEqual(core.isPracticeStream(streams[1], tournamentCfg), true);
  const grouped = core.groupPracticeStreams(streams, tournamentCfg);
  assert.strictEqual(grouped.length, 1);
  assert.strictEqual(grouped[0].segment_id, "mk8");
  assert.strictEqual(grouped[0].streams[0].video_id, "PracMk81234");
});

test("5. Pre-deploy asset integrity & manifest parity gate passes", () => {
  const out = execFileSync("python3", [path.join(ROOT, "scripts/check_deploy_assets.py")], {
    cwd: ROOT,
    encoding: "utf8",
  });
  assert.ok(out.includes("DEPLOY_ASSET_CHECK=PASS"), `Unexpected output: ${out}`);
});

console.log(`\nCompleted ${passed} countdown event hub & deploy-asset tests.`);
