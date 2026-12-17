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

console.log("Focus playback and initial iframe policy regression tests passed.");
