import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

const relayCore = require("./site/assets/relay-core.js");
const recapBackup = require("./site/assets/me-recap-card.js");
const mixerMod = require("./site/assets/viewer-mixer.js");
const subReport = require("./site/assets/viewer-subtitle-report.js");

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(String(k), String(v));
    },
    removeItem(k) {
      map.delete(String(k));
    },
    clear() {
      map.clear();
    },
  };
}

// ============================================================================
// 1. Workorder 1: Relay Queue & Auto-Switch
// ============================================================================
{
  const mockStreams = [
    {
      video_id: "leg3_videoA",
      title: "【#ホロクリスマス歌枠リレー】聖夜の歌枠！3番手！【百鬼あやめ】",
      channel_id: "UC7fk0CB07ly8oSl0aqKkqFg",
      channel_name: "百鬼あやめ",
      group: "hololive",
      lifecycle_state: "upcoming",
      start_at: "2026-12-24T12:00:00Z",
    },
    {
      video_id: "leg1_videoB",
      title: "【＃ホロクリスマス歌枠リレー】トップバッターいくぞ！【白上フブキ】",
      channel_id: "UCdn5BQ06XqgXoAxIhbqw5Rg",
      channel_name: "白上フブキ",
      group: "hololive",
      lifecycle_state: "ended",
      start_at: "2026-12-24T11:00:00Z",
    },
    {
      video_id: "leg2_videoC",
      title: "【#ホロクリスマス歌枠リレー】2番手ぺこ！【兎田ぺこら】",
      channel_id: "UC1DCedRgGHBdm81E1llLhOQ",
      channel_name: "兎田ぺこら",
      group: "hololive",
      lifecycle_state: "live",
      start_at: "2026-12-24T11:30:00Z",
    },
    // Duplicate same channel later reminder -> must be deduped keeping earliest
    {
      video_id: "dup2_videoD",
      title: "【#ホロクリスマス歌枠リレー】アフタートーク【兎田ぺこら】",
      channel_id: "UC1DCedRgGHBdm81E1llLhOQ",
      channel_name: "兎田ぺこら",
      group: "hololive",
      lifecycle_state: "upcoming",
      start_at: "2026-12-24T12:30:00Z",
    },
    // Reaction / listening stream -> must be EXCLUDED (1.8 #2)
    {
      video_id: "excl_videoE",
      title: "【メン限】歌枠リレー聞いて作業しながら雑談 #ホロクリスマス歌枠リレー",
      channel_id: "UCDqI2jOz0weumE8s7paEk6g",
      channel_name: "ロボ子さん",
      group: "hololive",
      lifecycle_state: "live",
      start_at: "2026-12-24T11:15:00Z",
    },
  ];

  const detected = relayCore.detectRelays(mockStreams, { groupFilter: "hololive" });
  assert.equal(detected.length, 1, "Must detect 1 relay group");
  assert.deepEqual(
    detected[0].legs.map((l) => l.videoId),
    ["leg1_videoB", "leg2_videoC", "leg3_videoA"],
    "Relay legs must be sorted by start_at, exclude reaction stream, and dedupe duplicate channel"
  );
  assert.equal(detected[0].liveIndex, 1);
  assert.equal(detected[0].viewerUrl, "/viewer/?relay=leg1_videoB,leg2_videoC,leg3_videoA&ptt=video");

  // Auto-switch state machine tests (1.5 & 1.6)
  const relayIds = ["leg1_videoB", "leg2_videoC", "leg3_videoA"];
  const catalogById = new Map(mockStreams.map((s) => [s.video_id, s]));

  // Condition 1: player ENDED triggers 10s countdown in live relay
  const dec1 = relayCore.evaluateAutoSwitch({
    currentIndex: 1,
    relayIds,
    catalogById: new Map([
      ["leg2_videoC", { lifecycle_state: "live", start_at: "2026-12-24T11:30:00Z" }],
      ["leg3_videoA", { lifecycle_state: "live", start_at: "2026-12-24T12:00:00Z" }],
    ]),
    playerEnded: true,
    vodMode: false,
    nowMs: Date.parse("2026-12-24T12:00:05Z"),
  });
  assert.equal(dec1.action, "countdown");
  assert.equal(dec1.nextIndex, 2);

  // Condition 3: next leg transitions upcoming -> live within 60s of start_at
  const dec3 = relayCore.evaluateAutoSwitch({
    currentIndex: 1,
    relayIds,
    catalogById: new Map([
      ["leg2_videoC", { lifecycle_state: "live", start_at: "2026-12-24T11:30:00Z" }],
      ["leg3_videoA", { lifecycle_state: "live", start_at: "2026-12-24T12:00:00Z" }],
    ]),
    playerEnded: false,
    nextWasUpcoming: true,
    vodMode: false,
    nowMs: Date.parse("2026-12-24T11:59:20Z"),
  });
  assert.equal(dec3.action, "countdown");
  assert.equal(dec3.nextIndex, 2);

  // Overdue > 15 min still upcoming -> next_overdue prompt, no skip
  const decOverdue = relayCore.evaluateAutoSwitch({
    currentIndex: 1,
    relayIds,
    catalogById,
    playerEnded: false,
    vodMode: false,
    nowMs: Date.parse("2026-12-24T12:16:00Z"),
  });
  assert.equal(decOverdue.action, "next_overdue");

  // VOD catch-up mode: all ended or absent from catalog -> immediate switch on ENDED
  assert.equal(relayCore.isVodCatchupMode(relayIds, new Map()), true);
  const decVod = relayCore.evaluateAutoSwitch({
    currentIndex: 0,
    relayIds,
    catalogById: new Map(),
    playerEnded: true,
    vodMode: true,
  });
  assert.equal(decVod.action, "immediate_next");
  assert.equal(decVod.nextIndex, 1);
}

// ============================================================================
// 2. Workorder 2: /me/ Local JSON Backup Validation, Merge & Overwrite + X Share
// ============================================================================
{
  const shareText = recapBackup.buildRecapShareText({
    rangeLabel: "近 30 天",
    source: "all",
    data: {
      summary: { total_seconds: 9000, total_videos: 6, total_channels: 3 },
      channels: [{ channel_id: "UC7fk0CB07ly8oSl0aqKkqFg", channel_name: "百鬼あやめ", percentage: 64 }],
    },
  });
  assert.ok(shareText.includes("近 30 天"));
  assert.ok(shareText.includes("2 小時 30 分鐘"));
  assert.ok(shareText.includes("百鬼あやめ（64%）"));
  assert.ok(shareText.includes("https://holodocchi.com/"));
  assert.ok(shareText.includes("#HoloDocchi"));
  const intentUrl = recapBackup.buildXIntentUrl(shareText);
  assert.ok(intentUrl.startsWith("https://x.com/intent/tweet?text="));

  const storage = makeMemoryStorage();
  storage.setItem(
    "hv_anon_watch_v1",
    JSON.stringify([
      {
        video_id: "YD37OQtILAQ",
        source: "viewer",
        channel_id: "UC7fk0CB07ly8oSl0aqKkqFg",
        channel_name: "百鬼あやめ",
        video_title: "舊標題",
        watch_seconds: 1200,
        last_position: 300,
        stat_date: "2026-12-24",
        stat_hour: 20,
        last_watched_at: 1700000100,
      },
    ])
  );
  storage.setItem("hv_anon_favs_v1", JSON.stringify(["UC7fk0CB07ly8oSl0aqKkqFg"]));
  storage.setItem("hv_anon_fav_videos_v1", JSON.stringify(["YD37OQtILAQ"]));

  const exported = recapBackup.buildLocalBackupObject(storage, "2026-12-25T15:00:00.000Z");
  assert.equal(exported.format, "holodocchi-local-backup");
  assert.equal(exported.version, 1);

  // Reject bad JSON, wrong format, invalid video_id / channel_id
  assert.equal(recapBackup.validateLocalBackupText("{bad json").ok, false);
  assert.equal(
    recapBackup.validateLocalBackupText(JSON.stringify({ format: "wrong", version: 1, data: {} })).ok,
    false
  );
  assert.equal(
    recapBackup.validateLocalBackupText(
      JSON.stringify({
        format: "holodocchi-local-backup",
        version: 1,
        data: { hv_anon_watch_v1: [{ video_id: "BAD_ID", channel_id: "UC7fk0CB07ly8oSl0aqKkqFg" }] },
      })
    ).ok,
    false
  );
  assert.equal(
    recapBackup.validateLocalBackupText(
      JSON.stringify({
        format: "holodocchi-local-backup",
        version: 1,
        data: { hv_anon_favs_v1: ["NOT_A_UC_CHANNEL"] },
      })
    ).ok,
    false
  );

  // Merge must NOT double-add watch_seconds; must take max watch_seconds & latest last_watched_at
  const incomingValid = recapBackup.validateLocalBackupText(
    JSON.stringify({
      format: "holodocchi-local-backup",
      version: 1,
      exported_at: "2026-12-25T16:00:00.000Z",
      data: {
        hv_anon_watch_v1: [
          {
            video_id: "YD37OQtILAQ",
            source: "viewer",
            channel_id: "UC7fk0CB07ly8oSl0aqKkqFg",
            channel_name: "百鬼あやめ",
            video_title: "新標題",
            watch_seconds: 1850,
            last_position: 900,
            stat_date: "2026-12-25",
            stat_hour: 21,
            last_watched_at: 1700000900,
          },
          {
            video_id: "INEwkXtZDo0",
            source: "music",
            channel_id: "UCDqI2jOz0weumE8s7paEk6g",
            channel_name: "ロボ子さん",
            video_title: "歌枠",
            watch_seconds: 600,
            last_position: 120,
            stat_date: "2026-12-25",
            stat_hour: 22,
            last_watched_at: 1700001000,
          },
        ],
        hv_anon_favs_v1: ["UCDqI2jOz0weumE8s7paEk6g"],
        hv_anon_fav_videos_v1: ["INEwkXtZDo0"],
      },
    })
  );
  assert.equal(incomingValid.ok, true);

  recapBackup.applyLocalBackupData(incomingValid.data, "merge", storage);
  const afterMerge = JSON.parse(storage.getItem("hv_anon_watch_v1"));
  assert.equal(afterMerge.length, 2);
  const mergedAyame = afterMerge.find((x) => x.video_id === "YD37OQtILAQ");
  assert.equal(mergedAyame.watch_seconds, 1850, "Merge must take max watch_seconds, not sum 1200+1850");
  assert.equal(mergedAyame.video_title, "新標題", "Merge must keep metadata from newer timestamp");
  assert.deepEqual(JSON.parse(storage.getItem("hv_anon_favs_v1")), [
    "UC7fk0CB07ly8oSl0aqKkqFg",
    "UCDqI2jOz0weumE8s7paEk6g",
  ]);
}

// ============================================================================
// 3. Workorder 3: PWA Manifest & Share Target Extraction
// ============================================================================
{
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "site/manifest.webmanifest"), "utf8"));
  assert.deepEqual(manifest.share_target, {
    action: "/viewer/",
    method: "GET",
    params: { title: "title", text: "text", url: "url" },
  });
  assert.deepEqual(manifest.launch_handler, {
    client_mode: ["focus-existing", "auto"],
  });
  assert.equal(manifest.shortcuts.length, 4, "Existing 4 shortcuts preserved");

  assert.deepEqual(relayCore.extractYoutubeIdsFromText("https://youtu.be/M2aw-gbleBY?si=abc"), ["M2aw-gbleBY"]);
  assert.deepEqual(
    relayCore.extractYoutubeIdsFromText("來看直播！ https://www.youtube.com/live/YD37OQtILAQ?feature=share"),
    ["YD37OQtILAQ"]
  );
  assert.deepEqual(
    relayCore.extractYoutubeIdsFromText("https://m.youtube.com/watch?v=INEwkXtZDo0"),
    ["INEwkXtZDo0"]
  );
  assert.deepEqual(
    relayCore.extractYoutubeIdsFromText("https://music.youtube.com/watch?v=dwm5mJyGS9o&list=RDAMVM"),
    ["dwm5mJyGS9o"]
  );
  assert.deepEqual(relayCore.extractYoutubeIdsFromText("純文字沒有任何影片連結"), []);
}

// ============================================================================
// 4. Workorder 4: Multi-view Mixer Audio Math, Solo Restore, Ducking & Persistence
// ============================================================================
{
  const storage = makeMemoryStorage();
  const mockPlayers = [
    { vol: 100, muted: false, rate: 1, setVolume(v) { this.vol = v; }, getVolume() { return this.vol; }, mute() { this.muted = true; }, unMute() { this.muted = false; }, isMuted() { return this.muted; }, setPlaybackRate(r) { this.rate = r; }, getPlaybackRate() { return this.rate; } },
    { vol: 100, muted: false, rate: 1, setVolume(v) { this.vol = v; }, getVolume() { return this.vol; }, mute() { this.muted = true; }, unMute() { this.muted = false; }, isMuted() { return this.muted; }, setPlaybackRate(r) { this.rate = r; }, getPlaybackRate() { return this.rate; } },
    { vol: 100, muted: false, rate: 1, setVolume(v) { this.vol = v; }, getVolume() { return this.vol; }, mute() { this.muted = true; }, unMute() { this.muted = false; }, isMuted() { return this.muted; }, setPlaybackRate(r) { this.rate = r; }, getPlaybackRate() { return this.rate; } },
  ];
  const streams = [
    { videoId: "vidAAAAAAAA", label: "A" },
    { videoId: "vidBBBBBBBB", label: "B" },
    { videoId: "vidCCCCCCCC", label: "C" },
  ];
  let equalAll = true;
  let audioMaster = 0;

  const ctrl = mixerMod.createController({
    storage,
    panelEl: null,
    toggleBtn: null,
    getStreams: () => streams,
    getPlayers: () => mockPlayers,
    getWatchMode: () => "multi",
    getEqualAudioAll: () => equalAll,
    getAudioMaster: () => audioMaster,
    isConcealed: () => false,
    isStreamLive: (idx) => idx === 2, // C is live, A & B are VOD
    syncLegacyFlags: ({ equalAudioAll: nextAll, audioMaster: nextMaster }) => {
      if (nextAll !== undefined) equalAll = nextAll;
      if (typeof nextMaster === "number") audioMaster = nextMaster;
    },
  });

  ctrl.setTrackBase("vidAAAAAAAA", 100);
  ctrl.setTrackBase("vidBBBBBBBB", 40);
  ctrl.setTrackBase("vidCCCCCCCC", 80);
  ctrl.toggleTrackMute("vidCCCCCCCC", true); // C is M-muted

  assert.equal(mockPlayers[0].vol, 100);
  assert.equal(mockPlayers[1].vol, 40);
  assert.equal(mockPlayers[2].muted, true);

  // Solo B -> only B audible; A temporarily muted; C stays M-muted
  ctrl.toggleTrackSolo("vidBBBBBBBB", true);
  assert.equal(mockPlayers[0].muted, true);
  assert.equal(mockPlayers[1].muted, false);
  assert.equal(mockPlayers[1].vol, 40);
  assert.equal(ctrl.getTrackState("vidCCCCCCCC").muted, true);

  // Cancel Solo B -> A returns to 100 unmuted, B stays 40 unmuted, C stays M-muted!
  ctrl.toggleTrackSolo("vidBBBBBBBB", false);
  assert.equal(mockPlayers[0].muted, false);
  assert.equal(mockPlayers[0].vol, 100);
  assert.equal(mockPlayers[1].muted, false);
  assert.equal(mockPlayers[1].vol, 40);
  assert.equal(mockPlayers[2].muted, true);
  assert.equal(ctrl.getTrackState("vidCCCCCCCC").muted, true);

  // Master scaling: Master 50% -> A=50, B=20 (relative ratio 100:40 preserved!)
  ctrl.setMasterVolume(50);
  assert.equal(mockPlayers[0].vol, 50);
  assert.equal(mockPlayers[1].vol, 20);

  // Ducking: Master back to 100%, A as main, duckRatio 0.25 -> A=100, B=40*0.25=10, C stays muted
  ctrl.setMasterVolume(100);
  ctrl.setDucking({ enabled: true, mainVideoId: "vidAAAAAAAA", ratio: 0.25 });
  assert.equal(mockPlayers[0].vol, 100);
  assert.equal(mockPlayers[1].vol, 10);
  assert.equal(mockPlayers[2].muted, true);

  // VOD Playback Rate: 1.5x applies to VOD (0, 1) and does NOT apply to live stream (2)
  ctrl.setPlaybackRate(1.5);
  assert.equal(mockPlayers[0].rate, 1.5);
  assert.equal(mockPlayers[1].rate, 1.5);
  assert.equal(mockPlayers[2].rate, 1);

  // Persistence check: hv_viewer_mixer_v1 restores base/muted/master/ducking without solo
  const reloaded = mixerMod.loadPersistedState(storage);
  assert.equal(reloaded.tracks.vidBBBBBBBB.base, 40);
  assert.equal(reloaded.tracks.vidCCCCCCCC.muted, true);
  assert.equal(reloaded.tracks.vidBBBBBBBB.solo, undefined);
  assert.equal(reloaded.duckingEnabled, true);
}

// ============================================================================
// 5. Workorder 5: AI Subtitle Error Report Format, 500-char Truncation & Dedupe
// ============================================================================
{
  const body = subReport.formatReportBody({
    videoId: "M2aw-gbleBY",
    sec: 7.8,
    cueId: "1",
    cueStart: 7.4,
    cueEnd: 11.1,
    artifact: "3f1a6df4bebb4dd61810520beb8e647f427c0389514a28a229677218e390e6e1",
    text: "雨過天晴",
    note: "人名翻錯",
  });
  assert.equal(
    body,
    [
      "#HD-SUBERR v1",
      "video_id=M2aw-gbleBY",
      "t=00:00:07",
      "sec=7",
      "cue_id=1",
      "cue_start=7.4",
      "cue_end=11.1",
      "artifact=3f1a6df4bebb4dd61810520beb8e647f427c0389514a28a229677218e390e6e1",
      "text=雨過天晴",
      "note=人名翻錯",
    ].join("\n")
  );

  // Over 500 chars: truncates text first with '…', keeping total <= 500 chars
  const hugeText = "這是一段非常長的測試字幕內容".repeat(45);
  const longBody = subReport.formatReportBody({
    videoId: "M2aw-gbleBY",
    sec: 125,
    cueId: "42",
    cueStart: 124.5,
    cueEnd: 129.0,
    artifact: "3f1a6df4bebb4dd61810520beb8e647f427c0389514a28a229677218e390e6e1",
    text: hugeText,
    note: "備註完整保留",
  });
  assert.ok(longBody.length <= 500, `Expected <= 500 chars, got ${longBody.length}`);
  const parsedLong = subReport.parseReportBody(longBody);
  assert.ok(parsedLong.text.endsWith("…"), "Truncated text must end with …");
  assert.equal(parsedLong.note, "備註完整保留", "Note must stay intact when truncating text suffices");

  // Anti-spoofing: #HD-SUBERR at start of text/note gets leading space
  const spoofBody = subReport.formatReportBody({
    videoId: "M2aw-gbleBY",
    sec: 3,
    text: "#HD-SUBERR fake",
    note: "#HD-SUBERR fake2",
  });
  assert.ok(spoofBody.includes("text= #HD-SUBERR fake"));
  assert.ok(spoofBody.includes("note= #HD-SUBERR fake2"));

  // 24h duplicate detection & 10s cooldown
  const storage = makeMemoryStorage();
  const t0 = 1_700_000_000_000;
  assert.equal(subReport.hasRecentDuplicate("M2aw-gbleBY", "1", 7, storage, t0), false);
  subReport.recordSuccessfulReport("M2aw-gbleBY", "1", 7, storage, t0);
  assert.equal(subReport.hasRecentDuplicate("M2aw-gbleBY", "1", 7, storage, t0 + 5000), true);
  assert.equal(subReport.remainingCooldownSec(storage, t0 + 4000), 6);
  assert.equal(subReport.remainingCooldownSec(storage, t0 + 11000), 0);
  assert.equal(
    subReport.hasRecentDuplicate("M2aw-gbleBY", "1", 7, storage, t0 + 25 * 3600 * 1000),
    false
  );
}

console.log("FIVE_FEATURES_WORKORDER_UNIT_TESTS=ALL_PASSED");
