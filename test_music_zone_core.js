const assert = require("assert");
const core = require("./site/assets/music-zone.js");

const members = [
  {
    channel_id: "UC_AYAME",
    canonical_name: "百鬼あやめ",
    display_name: "Nakiri Ayame",
    aliases: ["百鬼あやめ", "Nakiri Ayame", "大小姐", "百鬼", "余"],
  },
  {
    channel_id: "UC_CHLOE",
    canonical_name: "沙花叉クロヱ",
    display_name: "Sakamata Chloe",
    aliases: ["沙花叉クロヱ", "Sakamata Chloe", "虎鯨", "沙花叉"],
  },
  {
    channel_id: "UC_FUBUKI",
    canonical_name: "白上フブキ",
    display_name: "Shirakami Fubuki",
    aliases: ["白上フブキ", "Shirakami Fubuki", "狐狸", "好狐"],
  },
];

const songs = [
  {
    song_id: "song_undead",
    title_canonical: "UNDEAD",
    original_artist: "YOASOBI",
    aliases: ["UNDEAD", "アンデッド", "YOASOBI", "物語系列"],
  },
  {
    song_id: "song_idol",
    title_canonical: "アイドル",
    original_artist: "YOASOBI",
    aliases: ["アイドル", "Idol", "偶像", "YOASOBI", "我推的孩子"],
  },
  {
    song_id: "song_connect",
    title_canonical: "コネクト",
    original_artist: "ClariS",
    aliases: ["コネクト", "Connect", "ClariS", "魔法少女小圓"],
  },
];

const streams = [
  {
    video_id: "AYAME000001",
    channel_id: "UC_AYAME",
    channel_name: "Nakiri Ayame",
    title: "【歌枠】夜唱一下！",
    published_at: "2026-12-12T12:00:00Z",
    type_bucket: "karaoke",
    participants: ["Nakiri Ayame"],
    track_count: 8,
    tracks: [
      { i: 1, sid: "song_connect", s: 60, e: 260, ec: "verified", t: "コネクト", a: "ClariS", sg: ["Nakiri Ayame"] },
      { i: 2, sid: "song_other2", s: 300, e: 500, ec: "verified", t: "Song 2", a: "A", sg: ["Nakiri Ayame"] },
      { i: 3, sid: "song_other3", s: 520, e: 700, ec: "verified", t: "Song 3", a: "A", sg: ["Nakiri Ayame"] },
      { i: 4, sid: "song_other4", s: 720, e: 900, ec: "verified", t: "Song 4", a: "A", sg: ["Nakiri Ayame"] },
      { i: 5, sid: "song_other5", s: 920, e: 1100, ec: "verified", t: "Song 5", a: "A", sg: ["Nakiri Ayame"] },
      { i: 6, sid: "song_other6", s: 1120, e: 1300, ec: "verified", t: "Song 6", a: "A", sg: ["Nakiri Ayame"] },
      // Track #7 is outside the first 5 preview items!
      { i: 7, sid: "song_idol", s: 1400, e: 1620, ec: "verified", t: "アイドル", a: "YOASOBI", sg: ["Nakiri Ayame"] },
      { i: 8, sid: "song_other8", s: 1700, e: null, ec: "unknown", t: "Encore", a: "B", sg: ["Nakiri Ayame"] },
    ],
  },
  {
    video_id: "CHLOE000002",
    channel_id: "UC_CHLOE",
    channel_name: "Sakamata Chloe",
    title: "【3D Live】Christmas Special",
    published_at: "2026-12-10T12:00:00Z",
    type_bucket: "3d_live",
    participants: ["Sakamata Chloe", "Shirakami Fubuki"],
    track_count: 2,
    tracks: [
      { i: 1, sid: "song_undead", s: 64, e: 251, ec: "verified", t: "UNDEAD", a: "YOASOBI", sg: ["Sakamata Chloe"] },
      { i: 2, sid: "song_connect", s: 300, e: 560, ec: "verified", t: "コネクト", a: "ClariS", sg: ["Shirakami Fubuki"] },
    ],
  },
];

const songMap = core.buildSongMap(songs);
const memberIndex = core.buildMemberSearchIndex(members);

// 1. Test "大小姐 YOASOBI" cross-field query + out-of-preview track #7 hoisted to top!
{
  const res = core.searchStreamsAndTracks(streams, songMap, memberIndex, { query: "大小姐 YOASOBI" });
  assert.strictEqual(res.matchedStreams.length, 1);
  assert.strictEqual(res.matchedStreams[0].stream.video_id, "AYAME000001");
  assert.ok(res.matchedStreams[0].matchedTrackIndices.has(7), "Track #7 must match");
  const preview = core.selectPreviewTracks(
    res.matchedStreams[0].stream.tracks,
    res.matchedStreams[0].matchedTrackIndices,
    5
  );
  assert.strictEqual(preview.length, 5);
  assert.strictEqual(preview[0].i, 7, "Out-of-preview matched track #7 must be hoisted to preview[0]");
}

// 2. Test alias search ("我推的孩子" -> アイドル) & actual singer search ("好狐" -> Track #2 in Chloe's 3D Live)
{
  const resAnime = core.searchStreamsAndTracks(streams, songMap, memberIndex, { query: "我推的孩子" });
  assert.strictEqual(resAnime.matchedStreams.length, 1);
  assert.strictEqual(resAnime.matchedSongs.length, 1);
  assert.strictEqual(resAnime.matchedSongs[0].song_id, "song_idol");

  const resSinger = core.searchStreamsAndTracks(streams, songMap, memberIndex, { query: "好狐 魔法少女小圓" });
  assert.strictEqual(resSinger.matchedStreams.length, 1);
  assert.strictEqual(resSinger.matchedStreams[0].stream.video_id, "CHLOE000002");
  assert.ok(resSinger.matchedStreams[0].matchedTrackIndices.has(2));

  // Guest member filter via drawer: must highlight & hoist guest-sung track and scope songs to guest
  const resGuestFilter = core.searchStreamsAndTracks(streams, songMap, memberIndex, {
    memberFilter: "白上フブキ",
  });
  assert.strictEqual(resGuestFilter.matchedStreams.length, 1);
  assert.strictEqual(resGuestFilter.matchedStreams[0].isGuestMemberMatch, true);
  assert.ok(resGuestFilter.matchedStreams[0].matchedTrackIndices.has(2));
  assert.strictEqual(resGuestFilter.matchedSongs.length, 1);
  assert.strictEqual(resGuestFilter.matchedSongs[0].song_id, "song_connect");

  // Multi-member OR (union): Ayame OR Chloe -> both streams
  const resUnion = core.searchStreamsAndTracks(streams, songMap, memberIndex, {
    memberFilters: ["百鬼あやめ", "沙花叉クロヱ"],
    memberMode: "or",
  });
  assert.strictEqual(resUnion.matchedStreams.length, 2);

  // Multi-member AND (intersection): Chloe AND Fubuki -> only CHLOE000002; Ayame AND Fubuki -> 0
  const resAndHit = core.searchStreamsAndTracks(streams, songMap, memberIndex, {
    memberFilters: ["沙花叉クロヱ", "白上フブキ"],
    memberMode: "and",
  });
  assert.strictEqual(resAndHit.matchedStreams.length, 1);
  assert.strictEqual(resAndHit.matchedStreams[0].stream.video_id, "CHLOE000002");

  const resAndMiss = core.searchStreamsAndTracks(streams, songMap, memberIndex, {
    memberFilters: ["百鬼あやめ", "白上フブキ"],
    memberMode: "and",
  });
  assert.strictEqual(resAndMiss.matchedStreams.length, 0);

  // Generation ordering: JP Gen 0 -> JP Gen 2 -> JP Gen 6 -> EN Myth
  const sorted = core.sortMembersByGeneration([
    { canonical_name: "Mori Calliope", group: "EN", aliases: [] },
    { canonical_name: "沙花叉クロヱ", group: "JP", aliases: [] },
    { canonical_name: "ときのそら", group: "JP", aliases: [] },
    { canonical_name: "百鬼あやめ", group: "JP", aliases: [] },
  ]);
  assert.deepStrictEqual(
    sorted.map((m) => m.canonical_name),
    ["ときのそら", "百鬼あやめ", "沙花叉クロヱ", "Mori Calliope"]
  );
}

// 3. Test playback continuation: after playing track #7 from search -> next is track #8 in original stream!
{
  const next = core.pickNextTarget({
    streams,
    currentStream: streams[0],
    currentTrackIndex: 7,
    playMode: "site_newest",
  });
  assert.strictEqual(next.action, "play");
  assert.strictEqual(next.videoId, "AYAME000001");
  assert.strictEqual(next.trackIndex, 8);
  assert.strictEqual(next.sameStream, true);
}

// 4. Test end of stream -> site_newest jumps to CHLOE000002 track 1 (3D Live shares same logic), then stops at end!
{
  const next1 = core.pickNextTarget({
    streams,
    currentStream: streams[0],
    currentTrackIndex: 8,
    playMode: "site_newest",
  });
  assert.strictEqual(next1.action, "play");
  assert.strictEqual(next1.videoId, "CHLOE000002");
  assert.strictEqual(next1.trackIndex, 1);

  const nextEnd = core.pickNextTarget({
    streams,
    currentStream: streams[1],
    currentTrackIndex: 2,
    playMode: "site_newest",
  });
  assert.strictEqual(nextEnd.action, "stop");
  assert.strictEqual(nextEnd.reason, "site_end");
}

// 5. Test channel_newest, stop_after_stream, failed video skip, 1-candidate & 0-candidate guards
{
  const stopMode = core.pickNextTarget({
    streams,
    currentStream: streams[0],
    currentTrackIndex: 8,
    playMode: "stop_after_stream",
  });
  assert.strictEqual(stopMode.action, "stop");

  const failedSkip = core.pickNextTarget({
    streams,
    currentStream: streams[0],
    currentTrackIndex: 8,
    playMode: "site_newest",
    failedVideoIds: new Set(["CHLOE000002"]),
  });
  assert.strictEqual(failedSkip.action, "stop");

  const singleRandomStream = core.pickRandomStream([streams[0]], "AYAME000001", [], () => 0.5);
  assert.strictEqual(singleRandomStream.action, "stop");
  assert.strictEqual(singleRandomStream.reason, "single_candidate_exhausted");

  const zeroRandomTrack = core.pickRandomTrack([], [], () => 0.5);
  assert.strictEqual(zeroRandomTrack.action, "stop");
  assert.strictEqual(zeroRandomTrack.reason, "no_candidates");
}

// 6. Test /m short URL parsing & building
{
  assert.deepStrictEqual(core.parseMusicRoute("/m"), { mode: "browse", videoId: null, startSeconds: null });
  assert.deepStrictEqual(core.parseMusicRoute("/m/-cmaugUD9Rw"), {
    mode: "player",
    videoId: "-cmaugUD9Rw",
    startSeconds: null,
  });
  assert.deepStrictEqual(core.parseMusicRoute("/m/-cmaugUD9Rw/64"), {
    mode: "player",
    videoId: "-cmaugUD9Rw",
    startSeconds: 64,
  });
  assert.strictEqual(core.buildTrackUrl("-cmaugUD9Rw", 64), "/m/-cmaugUD9Rw/64");
  assert.strictEqual(core.buildTrackUrl("-cmaugUD9Rw", null), "/m/-cmaugUD9Rw");
}

// 7. Test global track padding (-1s start, +2s tail, +0.8s fade-out) and medley clamping
{
  const sampleTracks = [
    { track_index: 1, start_seconds: 0, end_seconds: 100 },
    { track_index: 2, start_seconds: 100, end_seconds: 200 }, // back-to-back medley with #1
    { track_index: 3, start_seconds: 260, end_seconds: 400 }, // normal gap before and after
    { track_index: 4, start_seconds: 401.5, end_seconds: null }, // short 1.5s gap after #3, open end
  ];
  const w1 = core.computeTrackWindow(sampleTracks, 1, 1000);
  assert.strictEqual(w1.effectiveStart, 0);
  assert.strictEqual(w1.fadeStart, 100);
  assert.strictEqual(w1.hardEnd, 100);

  const w2 = core.computeTrackWindow(sampleTracks, 2, 1000);
  assert.strictEqual(w2.effectiveStart, 100); // clamped >= prev.end_seconds
  assert.strictEqual(w2.fadeStart, 201); // +1s full-volume tail
  assert.ok(Math.abs(w2.hardEnd - 202.8) < 1e-6); // +1.8s fadeout (total +2.8s)

  const w3 = core.computeTrackWindow(sampleTracks, 3, 1000);
  assert.strictEqual(w3.effectiveStart, 259); // -1s start pad
  assert.strictEqual(w3.hardEnd, 401.5); // clamped at next track start
  assert.strictEqual(w3.fadeStart, 400); // entire 1.5s gap fades smoothly up to 401.5

  const w4 = core.computeTrackWindow(sampleTracks, 4, 1000);
  assert.strictEqual(w4.effectiveStart, 400.5);
  assert.strictEqual(w4.fadeStart, null);
  assert.strictEqual(w4.hardEnd, null);
}

// 8. Test browse search/filter URL serialization & parsing
{
  assert.strictEqual(core.buildBrowseUrl({}), "/m");
  const url = core.buildBrowseUrl({
    query: "ビビデバ",
    members: ["星街すいせい", "百鬼あやめ"],
    memberMode: "and",
    typeFilter: "karaoke",
    viewTab: "songs",
    sortBy: "oldest",
  });
  assert.ok(url.startsWith("/m/?"));
  const parsed = core.parseBrowseParams(url.slice(url.indexOf("?")));
  assert.strictEqual(parsed.query, "ビビデバ");
  assert.deepStrictEqual(parsed.members, ["星街すいせい", "百鬼あやめ"]);
  assert.strictEqual(parsed.memberMode, "and");
  assert.strictEqual(parsed.typeFilter, "karaoke");
  assert.strictEqual(parsed.viewTab, "songs");
  assert.strictEqual(parsed.sortBy, "oldest");
  assert.strictEqual(core.parseBrowseParams("?sort=unknown").sortBy, "latest");
  // Member alias resolution for ?member= restore
  assert.strictEqual(core.resolveMemberDisplayName(memberIndex, "大小姐", null), "百鬼あやめ");
  assert.strictEqual(core.resolveMemberDisplayName(memberIndex, "Nakiri Ayame", null), "百鬼あやめ");
}

// 9. Test ASCII word-start boundary (prevent "holy" matching "Melancholy" or "night" matching "Knight")
{
  const extraSongs = core.buildSongMap([
    {
      song_id: "song_god_knows",
      title_canonical: "God knows...",
      original_artist: "涼宮ハルヒ",
      aliases: ["The Melancholy of Haruhi Suzumiya", "God knows..."],
    },
    {
      song_id: "song_holy_night",
      title_canonical: "ホーリーナイト",
      original_artist: "逢坂大河",
      aliases: ["ホーリーナイト", "Holy Night"],
    },
  ]);
  const extraStreams = [
    {
      video_id: "TESTNIGHT01",
      channel_id: "UC_AYAME",
      channel_name: "Nakiri Ayame",
      title: "Night Fever Singing Stream",
      published_at: "2026-12-25T12:00:00Z",
      type_bucket: "karaoke",
      participants: ["Nakiri Ayame"],
      track_count: 2,
      tracks: [
        { i: 1, sid: "song_god_knows", s: 60, e: 260, ec: "verified", t: "God knows...", a: "涼宮ハルヒ", sg: ["Nakiri Ayame"] },
        { i: 2, sid: "song_holy_night", s: 300, e: 500, ec: "verified", t: "ホーリーナイト", a: "逢坂大河", sg: ["Nakiri Ayame"] },
      ],
    },
  ];
  const res = core.searchStreamsAndTracks(extraStreams, extraSongs, memberIndex, { query: "holy night" });
  assert.strictEqual(res.matchedStreams.length, 1);
  assert.strictEqual(res.matchedSongs.length, 1);
  assert.strictEqual(res.matchedSongs[0].song_id, "song_holy_night", "Must NOT match Melancholy as holy");
  // Prefix search still works ("clari" -> "ClariS")
  const resPrefix = core.searchStreamsAndTracks(streams, songMap, memberIndex, { query: "clari" });
  assert.strictEqual(resPrefix.matchedStreams.length, 2);
}

console.log("ALL music-zone core tests passed!");
