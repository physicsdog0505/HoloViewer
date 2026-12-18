"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const clockFactory = require("./site/assets/viewing-timeline-viewer-adapter.js");
const shared = fs.readFileSync("./site/assets/4174-shared-viewing-a144bb3.js", "utf8");
const viewer = fs.readFileSync("./site/assets/viewer-standalone.js", "utf8");
const policy = fs.readFileSync("./site/assets/youtube-embed-policy.js", "utf8");
const states = { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 };

function section(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert(from >= 0 && to > from, "Missing runtime section: " + start);
  return source.slice(from, to);
}

function player(state = states.PLAYING, time = 10, duration = 3600) {
  return {
    state, time, duration, plays: 0, pauses: 0, seeks: [],
    getPlayerState() { return this.state; },
    getCurrentTime() { return this.time; },
    getDuration() { return this.duration; },
    pauseVideo() { this.pauses++; this.state = states.PAUSED; },
    playVideo() { this.plays++; this.state = states.PLAYING; },
    seekTo(time) { this.seeks.push(time); this.time = time; },
  };
}

function sharedRuntime() {
  const players = Array.from({ length: 5 }, () => player());
  const hidden = new Set();
  let now = 1000;
  const context = vm.createContext({
    players, hidden, window: { YT: { PlayerState: states }, getComputedStyle: () => ({ display: "none" }) },
    YT: { PlayerState: states }, Date: { now: () => now },
    advance(ms) { now += ms; },
    stage: { querySelector(selector) {
      const index = Number(selector.match(/\d+/)[0]);
      return { hidden: false, classList: { contains: () => hidden.has(index) }, style: { display: "" } };
    } },
    syncPlayback: { checked: true, addEventListener() {} }, manualTimelineAlign: null,
    playAll: null, pauseAll: null, statusBox: {}, setInterval() {},
    primaryIndex: 0, syncMaster: 0, syncRunIntent: true, archiveSyncAnchor: null,
    focusResumePlayers: new WeakSet(), focusSuppressedPlayers: new WeakSet(), focusPausePending: new WeakSet(),
    syncEchoes: new Map(), pendingArchiveFollowers: new Set(),
    hasVerifiedTimeline: true, timelineStartFor: () => 0,
  });
  vm.runInContext(section(shared, "function readYtState(", "function applyLayout(") +
    section(shared, "function timelineSeconds(", "function buildCard("), context);
  return context;
}

{
  const c = sharedRuntime();
  c.syncRunIntent = null;
  c.players.forEach(p => { p.state = states.UNSTARTED; });
  c.syncArchiveFollowers();
  assert(c.players.every(p => p.plays === 0 && p.seeks.length === 0),
    "initial archive sync cannot initiate playback or seeking");
}

{
  const c = sharedRuntime();
  c.hidden.add(0);
  c.hidden.add(4);
  c.primaryIndex = 1;
  c.syncFocusConcealment();
  assert.equal(c.syncMaster, 1, "visible player becomes synchronization master");
  assert.equal(c.players[0].state, states.PAUSED);
  assert.equal(c.players[4].state, states.PAUSED);
  c.players[1].time = 25;
  c.advance(3000);
  c.handlePlayerState(0, { data: states.PAUSED }); // late induced PAUSED
  c.syncArchiveFollowers();
  assert(c.focusResumePlayers.has(c.players[4]));
  c.hidden.delete(4);
  c.syncFocusConcealment();
  assert.equal(c.players[4].state, states.PLAYING);
  assert.equal(c.players[4].time, 25);
  c.controlAllPlayback(false);
  c.handlePlayerState(0, { data: states.PLAYING }); // delayed playback callback
  c.hidden.clear();
  c.syncFocusConcealment();
  assert(c.players.every(p => p.state === states.PAUSED), "group pause cancels concealed resume");
}

{
  const c = sharedRuntime();
  c.hidden.add(0);
  c.players.slice(1).forEach(p => { p.state = states.PAUSED; p.duration = 5; });
  c.syncFocusConcealment();
  assert(c.archiveSyncAnchor, "clock survives without a visible playable master");
  c.players[3].duration = 3600;
  c.advance(5000);
  c.syncArchiveFollowers();
  assert.equal(c.players[3].time, 15);
  assert.equal(c.players[3].state, states.PLAYING);
  c.syncArchiveFollowers();
  assert.equal(c.syncMaster, 3);
  assert.equal(c.archiveSyncAnchor, null);
}

function standaloneRuntime() {
  let now = 0;
  const players = [player(), player(), player()];
  const cards = players.map(() => ({ hidden: false, concealed: false, classList: { contains() { return this.owner.concealed; } } }));
  cards.forEach(card => { card.classList.owner = card; });
  const streams = players.map((_, index) => ({ povId: String(index), videoId: String(index) }));
  const adapter = {
    masterTimeMs: 10000,
    setMasterTimeMs(ms) { this.masterTimeMs = ms; },
    resolution(povId) { return { status: "READY", video_id: povId, source_time_ms: this.masterTimeMs }; },
    masterFromSource(_pov, _video, ms) { return ms; },
    absoluteTimeMs() { return this.masterTimeMs; },
    plan() { return streams.map(s => ({ ...this.resolution(s.povId), pov_id: s.povId, replace: false })); },
  };
  const context = vm.createContext({
    players, playerCards: cards, streams, viewingAdapter: adapter, viewingClockPovId: "0",
    YT: { PlayerState: states }, window: { YT: { PlayerState: states } },
    Date: { now: () => now }, performance: { now: () => now }, advance(ms) { now += ms; },
    viewingClockPolicy: clockFactory.createClock(adapter, { nowMs: 0 }),
    viewingClockSample: null, viewingResyncPending: false, viewingRunIntent: true,
    viewingTimelineActive: () => true, pttVodMode: () => false, pttLoaded: false,
    viewingClockResumes: new WeakMap(), focusResumePlayers: new WeakSet(),
    focusPausePending: new WeakSet(), focusSuppressedPlayers: new WeakSet(),
    syncExpected: new WeakMap(), timelineGapPovs: new Set(), primaryIndex: 1,
    watchMode: "multi", syncPlayback: { checked: true },
    viewingReconciling: false, collabAbsoluteMs: 0, applyViewingCoverage() {},
  });
  vm.runInContext(section(viewer, "function focusConcealsIndex(", "function mountPlayerAt(") +
    section(viewer, "function viewingClockStream(", "function viewingPovVisible(") +
    section(viewer, "function seekViewingResume(", "function initViewingTimeline("), context);
  return context;
}

{
  const c = standaloneRuntime();
  c.sampleViewingMasterClock();
  c.playerCards[0].concealed = true;
  c.playerCards[2].hidden = true; // coverage gap, not a CSS focus class
  c.syncFocusConcealedPlayback();
  c.advance(5000);
  assert.equal(c.sampleViewingMasterClock(), 15000, "concealed owner cannot freeze session clock");
  c.handlePlayerStateChange(c.players[0], states.PAUSED);
  assert.equal(c.viewingRunIntent, true);
  c.playerCards[0].concealed = false;
  c.syncFocusConcealedPlayback();
  assert.equal(c.players[0].state, states.PLAYING);
  assert.equal(c.players[0].time, 15, "owner seeks to master time before resume");
  assert.equal(c.sampleViewingMasterClock(), 15000);
  c.handlePlayerStateChange(c.players[1], states.PAUSED);
  c.playerCards[2].hidden = false;
  c.syncFocusConcealedPlayback();
  assert.equal(c.players[2].state, states.PAUSED, "linked pause cancels hidden resume");
}

{
  const c = standaloneRuntime();
  c.playerCards[2].concealed = true;
  c.timelineGapPovs.add("2");
  c.syncFocusConcealedPlayback();
  c.reconcileViewingTimeline({ sampleClock: false });
  assert.equal(c.players[2].state, states.PAUSED, "gap recovery must not play concealed player");
  assert.equal(c.players[2].seeks.length, 0, "concealed player must not seek");
  c.playerCards[2].concealed = false;
  c.syncFocusConcealedPlayback();
  assert.equal(c.players[2].state, states.PLAYING);
}

{
  let inserted;
  const host = { id: "source", className: "player-host", replaceWith(frame) {
    assert.match(frame.allow, /media-playback-while-not-visible 'none'/);
    assert.match(frame.allow, /focus-without-user-activation 'none'/);
    assert(frame.allowFullscreen);
    assert.equal(frame.referrerPolicy, "strict-origin-when-cross-origin");
    inserted = frame;
  } };
  const context = vm.createContext({
    URL, window: {}, location: { origin: "https://example.test" },
    document: { getElementById: () => host, createElement: () => ({}) },
  });
  vm.runInContext(policy, context);
  const api = context.window.HoloViewerYoutubeEmbed;
  const result = api.mount({ Player: function (id, options) {
    assert.equal(id, inserted.id);
    assert.equal(options.events.onReady, ready);
    return { frame: inserted };
  } }, "source", {
    playerVars: { list: "PL_TEST", listType: "playlist", index: 2, autoplay: 1 },
    events: { onReady: ready },
  });
  function ready() {}
  const url = new URL(result.frame.src);
  assert.equal(url.pathname, "/embed/videoseries");
  assert.equal(url.searchParams.get("list"), "PL_TEST");
  assert.equal(url.searchParams.get("index"), "2");
  assert.equal(url.searchParams.get("enablejsapi"), "1");
  assert.equal(url.searchParams.get("origin"), "https://example.test");
  assert.equal(api.withAllow("autoplay; focus-without-user-activation *"),
    "autoplay; media-playback-while-not-visible 'none'; focus-without-user-activation 'none'");
}

// --- Unlimited streams, lazy-mount, staggered equal grid, carousel pre-warm & eviction ---
{
  const app = fs.readFileSync("./site/assets/app.js", "utf8");
  assert(!viewer.includes("MAX_STREAMS=16"), "viewer-standalone.js must not hard-cap at 16 streams");
  assert(!app.includes(".map(x=>x.video_id).slice(0,16)"), "app.js openStandaloneCollab must not hard-cap at 16 streams");
  assert(viewer.includes("Math.ceil(Math.sqrt(count))"), "equal grid columns must scale dynamically beyond 16 streams");
}

{
  // 20-stream Carousel mode: only 4 visible streams mount initially; pre-warm mounts upcoming; far concealed evicts
  const count = 20;
  const players = Array(count).fill(null);
  const destroyed = [];
  const mounted = [];
  const timers = [];
  const streams = Array.from({ length: count }, (_, i) => ({
    videoId: ("vid" + String(i).padStart(8, "0")).slice(0, 11),
    label: "M" + i,
  }));
  const cards = streams.map((_, i) => {
    const c = {
      hidden: false,
      concealed: i >= 4,
      hostPresent: true,
      classList: { contains(cls) { return cls === "viewer-hidden" && c.concealed; } },
      querySelector(sel) {
        if (sel === "iframe") return { remove() {} };
        if (sel === ".player-host") return c.hostPresent ? {} : null;
        return null;
      },
      insertBefore() { c.hostPresent = true; },
      append() { c.hostPresent = true; },
    };
    return c;
  });
  const context = vm.createContext({
    FOCUS_VISIBLE_SLOTS: 4,
    CAROUSEL_PREWARM_LEAD_MS: 5000,
    CAROUSEL_WARM_POOL_THRESHOLD: 8,
    EQUAL_MOUNT_IMMEDIATE: 4,
    EQUAL_MOUNT_BATCH_SIZE: 2,
    EQUAL_MOUNT_BATCH_MS: 180,
    players, playerCards: cards, streams,
    YT: { Player: function () {}, PlayerState: states },
    window: { YT: { Player: function () {}, PlayerState: states } },
    document: { hidden: false, getElementById: () => ({}) },
    Date: { now: () => 1000 },
    setTimeout(fn, ms) { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {},
    node: () => ({}),
    playerHostId: s => "host-" + s.videoId,
    viewingTimelineActive: () => false,
    viewingPovVisible: () => true,
    confirmedLiveIds: new Set(streams.map(s => s.videoId)),
    initialSeekSeconds: null,
    multiPlaybackIntent: null,
    primaryIndex: 3,
    audioMaster: 3,
    watchMode: "multi",
    secondaryOffset: 0,
    viewerReadyForPlayers: true,
    staggeredMountTimer: null,
    carouselPrewarmTimer: null,
    prewarmedIndexes: new Set(),
    focusResumePlayers: new WeakSet(),
    focusPausePending: new WeakSet(),
    focusSuppressedPlayers: new WeakSet(),
    syncExpected: new WeakMap(),
    viewingClockResumes: new WeakMap(),
    mobileViewerMedia: { matches: false },
    currentLayoutPreset: () => "primary",
    mobileSecondaryIndexes: () => streams.map((_, i) => (i !== context.primaryIndex ? i : -1)).filter(i => i >= 0),
    mountPlayerAt(idx, autoplay) {
      mounted.push({ idx, autoplay });
      const p = player(states.PLAYING);
      p.destroy = () => { destroyed.push(idx); };
      players[idx] = p;
    },
  });
  vm.runInContext(
    section(viewer, "function focusConcealsIndex(", "function mountPlayerAt(") +
    section(viewer, "function cancelStaggeredMount(", "function destroyPlayers(") +
    section(viewer, "function upcomingCarouselIndexes(", "function startCarousel("),
    context
  );

  // Initial mount in 20-stream carousel: ONLY 4 visible slots mounted, 0 concealed mounted
  context.mountPlayers();
  assert.deepEqual(mounted.map(m => m.idx).sort((a, b) => a - b), [0, 1, 2, 3],
    "carousel mode must lazy-mount only the 4 visible streams out of 20");
  assert.equal(players.filter(Boolean).length, 4);

  // Pre-warm before rotating primaryIndex 3 -> 4: mounts ONLY stream 4
  const upcoming = Array.from(context.upcomingCarouselIndexes());
  assert.deepEqual(upcoming, [4], "next carousel primary stream 4 should be pre-warmed");
  context.prewarmUpcomingCarouselPlayers();
  assert.equal(players[4] !== null, true, "stream 4 must be mounted during pre-warm");
  assert.equal(players.filter(Boolean).length, 5, "only 4 visible + 1 pre-warmed stream mounted");
  assert.equal(context.shouldEvictConcealedIndex(4), false, "pre-warmed stream must not be evicted");

  // Simulate rotation: stream 4 becomes visible, stream 3 becomes concealed (not pre-warmed)
  context.primaryIndex = 4;
  cards[4].concealed = false;
  cards[3].concealed = true;
  context.prewarmedIndexes.clear();
  context.syncFocusConcealedPlayback();
  assert.equal(players[3], null, "concealed stream outside warm pool must be evicted when >8 streams");
  assert.deepEqual(destroyed, [3], "evicted stream player.destroy() must be called");
  assert.equal(players.filter(Boolean).length, 4, "active mounted iframe count stays capped at 4");

  // Switching to 20-stream Equal Grid: staggered batch mounting (4 immediate + batches of 2)
  mounted.length = 0;
  timers.length = 0;
  cards.forEach(c => { c.concealed = false; });
  context.syncFocusConcealedPlayback();
  assert.equal(mounted.length, 4, "equal grid must mount first batch of 4 immediately");
  assert.equal(timers.length, 1, "remaining 12 streams must be scheduled in staggered batches");
  while (timers.length) {
    const next = timers.shift();
    next.fn();
  }
  assert.equal(players.filter(Boolean).length, 20, "all 20 streams eventually mount in staggered equal grid");
}

{
  // Pre-show standby & no-drop protection during live collab reconcile
  const ctx = vm.createContext({
    collabRowFor: id => ({ video_id: id, lifecycle_state: "unknown" }),
  });
  vm.runInContext(
    section(viewer, "function collabStreams(", "function collabStartMs(") +
    section(viewer, "function selectLiveCollabRows(", "async function reconcileLiveCollab("),
    ctx
  );
  const mk = (n, state) => ({ video_id: ("mk" + String(n).padStart(9, "0")).slice(0, 11), lifecycle_state: state });
  const allWaiting = { streams: Array.from({ length: 20 }, (_, i) => mk(i, i % 2 === 0 ? "upcoming" : "waiting")) };
  assert.equal(ctx.selectLiveCollabRows(allWaiting).length, 20, "all-waiting collab keeps all 20 waiting rooms");
  const oneLive = { streams: [mk(0, "live"), ...Array.from({ length: 19 }, (_, i) => mk(i + 1, "upcoming"))] };
  assert.deepEqual(Array.from(ctx.selectLiveCollabRows(oneLive)).map(r => r.video_id), [mk(0, "live").video_id],
    "fresh entry with live POV selects live POVs");
  // Already-mounted streams stay on screen even if still 'upcoming' or drifted out of event; only 'ended' is removed
  const current = [{ videoId: mk(0, "live").video_id }, { videoId: mk(1, "upcoming").video_id }, { videoId: mk(99, "live").video_id }, { videoId: mk(2, "ended").video_id }];
  const mixedEvent = { streams: [mk(0, "live"), mk(1, "upcoming"), mk(2, "ended")] };
  const kept = Array.from(ctx.selectLiveCollabRows(mixedEvent, current)).map(r => r.video_id);
  assert(kept.includes(mk(0, "live").video_id), "live stream kept");
  assert(kept.includes(mk(1, "upcoming").video_id), "already-mounted upcoming stream must not be dropped");
  assert(kept.includes(mk(99, "live").video_id), "stream that drifted out of shared-topic must not be dropped");
  assert(!kept.includes(mk(2, "ended").video_id), "explicitly ended stream is removed");
  const allEnded = { streams: [mk(0, "ended"), mk(1, "ended")] };
  assert.equal(ctx.selectLiveCollabRows(allEnded).length, 0, "all-ended collab returns empty list");

  // Dominant hashtag filter handles fullwidth ＃ and drops unrelated stray streams
  const mixedHash = {
    streams: [
      { video_id: "mk000000001", title: "【#ホロ年末CUP2026】A" },
      { video_id: "mk000000002", title: "【＃ホロ年末CUP2026】B" },
      { video_id: "mk000000003", title: "【#ホロ年末CUP2026】C" },
      { video_id: "stray000001", title: "VCRSTORY #6" },
    ],
  };
  assert.deepEqual(
    Array.from(ctx.collabStreams(mixedHash)).map(r => r.video_id),
    ["mk000000001", "mk000000002", "mk000000003"],
    "fullwidth ＃ must match dominant ASCII # hashtag while dropping unrelated stray streams"
  );
}

console.log("Focus playback, lazy-mount, carousel pre-warm, and iframe policy regression tests passed.");
