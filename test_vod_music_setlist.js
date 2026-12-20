const assert = require("assert");
const vodMusic = require("./site/assets/vod-music-setlist.js");

const tracks = [
  { track_index: 1, start_seconds: 64, end_seconds: 251, auto_skip_eligible: true, title_canonical: "UNDEAD" },
  { track_index: 2, start_seconds: 282, end_seconds: 556, auto_skip_eligible: true, title_canonical: "桜流し" },
  { track_index: 3, start_seconds: 600, end_seconds: null, auto_skip_eligible: false, title_canonical: "Encore" },
];

// Active track detection
assert.strictEqual(vodMusic.findActiveTrackIndex(tracks, 10), -1);
assert.strictEqual(vodMusic.findActiveTrackIndex(tracks, 100), 0);
assert.strictEqual(vodMusic.findActiveTrackIndex(tracks, 260), -1); // talk gap
assert.strictEqual(vodMusic.findActiveTrackIndex(tracks, 300), 1);
assert.strictEqual(vodMusic.findActiveTrackIndex(tracks, 650), 2);

// Optional skip-talk target (extends +2s tail + 0.8s fadeout = +2.8s, never crosses streams)
assert.strictEqual(vodMusic.nextSkipTalkTarget(tracks, 100, 0), null);
assert.strictEqual(vodMusic.nextSkipTalkTarget(tracks, 252.5, 0), null); // still in +2s tail / fadeout
const next1 = vodMusic.nextSkipTalkTarget(tracks, 253.8, 0);
assert.ok(next1 && next1.track_index === 2);
// Last track with unknown end -> returns null (stays in VOD, no cross-stream jump)
assert.strictEqual(vodMusic.nextSkipTalkTarget(tracks, 900, 2), null);

// Time formatting
assert.strictEqual(vodMusic.formatTime(64), "01:04");
assert.strictEqual(vodMusic.formatTime(4625), "1:17:05");

// Interleaving chapters/talk blocks chronologically with tracks
const chapters = [
  { id: 0, start_ms: 1200, end_ms: 60000, title: "開場閒聊", summary: "打招呼" },
  { id: 1, start_ms: 255000, end_ms: 280000, title: "歌間雜談", summary: "喝水聊近況" },
  { id: 2, start_ms: 600000, end_ms: 720000, title: "安可前談話", summary: "預告最後一首" },
];
const merged = vodMusic.mergeTimelineItems(tracks, chapters);
assert.deepStrictEqual(
  merged.map((m) => (m.kind === "track" ? `T${m.track.track_index}` : `C${m.chapter.id}`)),
  ["C0", "T1", "C1", "T2", "C2", "T3"]
);
assert.strictEqual(vodMusic.findActiveChapterIndex(chapters, 260000), 1);
assert.strictEqual(vodMusic.findActiveChapterIndex(chapters, 100000), -1);
assert.ok(vodMusic.computeTrackProgress(tracks, 0, 157.5) > 0.45 && vodMusic.computeTrackProgress(tracks, 0, 157.5) < 0.55);
assert.strictEqual(vodMusic.computeTrackProgress(tracks, 2, 700), 0);
assert.strictEqual(vodMusic.computeChapterProgress(chapters[1], 267500), 0.5);

console.log("ALL vod-music-setlist tests passed!");
