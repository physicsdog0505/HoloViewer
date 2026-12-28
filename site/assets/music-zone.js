/* HoloDocchi Music Zone (#594) — Search, Pure-Music Auto-Skip Player & /m Short URLs */
(function (root) {
  "use strict";

  const MUSIC_STATIC_BASE =
    typeof window !== "undefined" &&
    window.HOLOVIEWER_CONFIG &&
    window.HOLOVIEWER_CONFIG.musicStaticBase &&
    location.hostname !== "localhost" &&
    location.hostname !== "127.0.0.1"
      ? String(window.HOLOVIEWER_CONFIG.musicStaticBase).replace(/\/+$/, "")
      : "";
  const MUSIC_BASE = `${MUSIC_STATIC_BASE}/music/v1`;
  const STORAGE_KEY_RECENT = "holodocchi_music_v1_recent";
  const STORAGE_KEY_MODE = "holodocchi_music_v1_play_mode";
  const RECENT_LIMIT = 15;
  const PREVIEW_COUNT = 5;
  const AUTO_SKIP_POLL_MS = 120;
  const TRACK_START_PAD_SEC = 1.0; // Start 1s earlier (clamped >= 0 and >= prev track end)
  const TRACK_END_PAD_SEC = 1.0; // Extend 1s full-volume past Gemini end_seconds
  const TRACK_FADEOUT_SEC = 1.8; // Smooth 1.8s fade-out after the 1s tail (total +2.8s)
  const MAX_CONSECUTIVE_ERRORS = 5;

  const VALID_PLAY_MODES = new Set([
    "site_newest",
    "channel_newest",
    "stop_after_stream",
    "random_stream",
    "random_track",
    "custom_playlist",
    "sync_radio",
  ]);

  /* ---------------- Pure Utility & Search / Queue Core ---------------- */

  function normalizeText(raw) {
    if (!raw) return "";
    return String(raw).normalize("NFKC").toLowerCase().trim();
  }

  function tokenizeQuery(query) {
    return normalizeText(query)
      .split(/\s+/)
      .filter(Boolean);
  }

  function makeTokenMatcher(tok) {
    // For pure ASCII alphanumeric tokens (e.g. "holy", "night", "peko"), require a word-start
    // boundary so "holy" does not falsely match "Melancholy" and "night" does not match "Knight",
    // while still supporting prefix search like "peko" -> "pekora" or "holo" -> "hololive".
    if (/^[a-z0-9]+$/.test(tok)) {
      const escaped = tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(?:^|[^a-z0-9])${escaped}`);
      return (blob) => re.test(blob);
    }
    return (blob) => blob.includes(tok);
  }

  function formatTime(totalSeconds) {
    const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const mm = String(mins).padStart(2, "0");
    const ss = String(secs).padStart(2, "0");
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function formatDate(iso) {
    if (!iso) return "";
    return String(iso).slice(0, 10);
  }

  function parseMusicRoute(pathname) {
    const clean = String(pathname || "/m").replace(/\/+$/, "") || "/m";
    const pl = clean.match(/^\/m\/pl\/(pl_[A-Za-z0-9_-]{8,32})$/);
    if (pl) {
      return { mode: "playlist", playlistId: pl[1], videoId: null, startSeconds: null };
    }
    const rd = clean.match(/^\/m\/radio\/(rm_[A-Za-z0-9_-]{8,32})$/);
    if (rd) {
      return { mode: "radio", roomId: rd[1], videoId: null, startSeconds: null };
    }
    const m = clean.match(/^\/m(?:\/([A-Za-z0-9_-]{11})(?:\/(\d+))?)?$/);
    if (!m) return { mode: "browse", videoId: null, startSeconds: null };
    if (!m[1]) return { mode: "browse", videoId: null, startSeconds: null };
    return {
      mode: "player",
      videoId: m[1],
      startSeconds: m[2] !== undefined ? parseInt(m[2], 10) : null,
    };
  }

  function buildTrackUrl(videoId, startSeconds) {
    const base = `/m/${encodeURIComponent(videoId)}`;
    if (startSeconds !== null && startSeconds !== undefined && Number.isFinite(Number(startSeconds))) {
      return `${base}/${Math.max(0, Math.floor(Number(startSeconds)))}`;
    }
    return base;
  }

  function buildMemberSearchIndex(membersList) {
    // Map normalized member name / channel_id -> joined searchable alias blob & canonical display name
    const byChannel = new Map();
    const byName = new Map();
    const canonicalByChannel = new Map();
    const canonicalByName = new Map();
    for (const m of membersList || []) {
      const canonical = m.canonical_name || m.display_name || "";
      const blob = normalizeText(
        [m.canonical_name, m.display_name, ...(m.aliases || [])].filter(Boolean).join(" ")
      );
      if (m.channel_id) {
        byChannel.set(m.channel_id, blob);
        if (canonical) canonicalByChannel.set(m.channel_id, canonical);
      }
      for (const a of [m.canonical_name, m.display_name, ...(m.aliases || [])]) {
        const na = normalizeText(a);
        if (na) {
          byName.set(na, blob);
          if (canonical && !canonicalByName.has(na)) canonicalByName.set(na, canonical);
        }
      }
    }
    return { byChannel, byName, canonicalByChannel, canonicalByName };
  }

  function resolveMemberDisplayName(memberIndex, name, channelId) {
    if (channelId && memberIndex.canonicalByChannel && memberIndex.canonicalByChannel.has(channelId)) {
      return memberIndex.canonicalByChannel.get(channelId);
    }
    const nn = normalizeText(name);
    if (nn && memberIndex.canonicalByName && memberIndex.canonicalByName.has(nn)) {
      return memberIndex.canonicalByName.get(nn);
    }
    return name || "";
  }

  function getMemberBlob(memberIndex, name, channelId) {
    const parts = [];
    if (channelId && memberIndex.byChannel.has(channelId)) {
      parts.push(memberIndex.byChannel.get(channelId));
    }
    const nn = normalizeText(name);
    if (nn) {
      parts.push(nn);
      if (memberIndex.byName.has(nn)) parts.push(memberIndex.byName.get(nn));
    }
    return parts.join(" ");
  }

  const GROUP_ORDER = ["JP", "DEV_IS", "ASOBI", "EN", "ID", "Official"];

  // Generation-ordered Hololive roster (JP 0..6 -> DEV_IS -> ASOBI -> EN -> ID -> Official)
  const MEMBER_GENERATION_ORDER = [
    // JP Gen 0
    "ときのそら", "ロボ子さん", "AZKi", "さくらみこ", "星街すいせい",
    // JP Gen 1
    "夜空メル", "アキ・ローゼンタール", "赤井はあと", "白上フブキ", "夏色まつり",
    // JP Gen 2
    "湊あくあ", "紫咲シオン", "百鬼あやめ", "癒月ちょこ", "大空スバル",
    // JP GAMERS
    "大神ミオ", "猫又おかゆ", "戌神ころね",
    // JP Gen 3
    "兎田ぺこら", "潤羽るしあ", "不知火フレア", "白銀ノエル", "宝鐘マリン",
    // JP Gen 4
    "天音かなた", "角巻わため", "常闇トワ", "姫森ルーナ", "桐生ココ",
    // JP Gen 5
    "雪花ラミィ", "桃鈴ねね", "獅白ぼたん", "魔乃アロエ", "尾丸ポルカ",
    // JP Gen 6 (holoX)
    "ラプラス・ダークネス", "鷹嶺ルイ", "博衣こより", "沙花叉クロヱ", "風真いろは",
    // DEV_IS ReGLOSS
    "火威青", "音乃瀬奏", "一条莉々華", "儒烏風亭らでん", "轟はじめ",
    // DEV_IS FLOW GLOW
    "響咲リオナ", "虎金妃笑虎", "水宮枢", "輪堂千速", "綺々羅々ヴィヴィ",
    // ASOBI
    "熱千めら", "宙科そぴあ", "鈴鳴つづり", "百灯キョーコ",
    // EN Myth
    "Mori Calliope", "Takanashi Kiara", "Ninomae Ina'nis", "Ninomae Ina’nis", "Gawr Gura", "Watson Amelia",
    // EN Promise / Council + Hope
    "IRyS", "Ceres Fauna", "Ouro Kronii", "Nanashi Mumei", "Hakos Baelz", "Tsukumo Sana",
    // EN Advent
    "Shiori Novella", "Koseki Bijou", "Nerissa Ravencroft", "FUWAMOCO",
    // EN Justice
    "Elizabeth Rose Bloodflame", "Gigi Murin", "Cecilia Immergreen", "Raora Panthera",
    // ID Gen 1
    "Ayunda Risu", "Moona Hoshinova", "Airani Iofifteen",
    // ID Gen 2
    "Kureiji Ollie", "Anya Melfissa", "Pavolia Reine",
    // ID Gen 3
    "Vestia Zeta", "Kaela Kovalskia", "Kobo Kanaeru",
    // Official
    "hololive ホロライブ - VTuber Group", "hololive ReGLOSS", "hololive English", "hololive Indonesia",
  ];
  const MEMBER_ORDER_MAP = new Map(MEMBER_GENERATION_ORDER.map((n, i) => [normalizeText(n), i]));

  function displayMemberGroup(group) {
    const raw = String(group || "").trim();
    if (!raw) return "";
    if (raw.toUpperCase() === "JP / ASOBI") return "ASOBI";
    return raw;
  }

  function memberSortRank(m) {
    const g = displayMemberGroup(m.group);
    const gIdx = GROUP_ORDER.indexOf(g);
    const groupRank = gIdx >= 0 ? gIdx : GROUP_ORDER.length;
    const candidates = [m.canonical_name, m.display_name, ...(m.aliases || [])];
    let genRank = 9999;
    for (const c of candidates) {
      const nc = normalizeText(c);
      if (MEMBER_ORDER_MAP.has(nc)) {
        genRank = Math.min(genRank, MEMBER_ORDER_MAP.get(nc));
      }
    }
    return [groupRank, genRank, normalizeText(m.canonical_name || m.display_name)];
  }

  function sortMembersByGeneration(membersList) {
    return (membersList || []).slice().sort((a, b) => {
      const ra = memberSortRank(a);
      const rb = memberSortRank(b);
      if (ra[0] !== rb[0]) return ra[0] - rb[0];
      if (ra[1] !== rb[1]) return ra[1] - rb[1];
      return ra[2].localeCompare(rb[2], "ja");
    });
  }

  function buildSongMap(songsList) {
    const map = new Map();
    for (const s of songsList || []) {
      if (s && s.song_id) map.set(s.song_id, s);
    }
    return map;
  }

  /**
   * Cross-field multi-token search across streams & tracks.
   * Every query token must match either stream-level fields (title, host/participant aliases)
   * or track-level fields (title, artist, song glossary aliases, actual singers + singer aliases).
   * Matched tracks are surfaced first in the 5-track preview even if beyond track #5.
   */
  function searchStreamsAndTracks(streams, songMap, memberIndex, options) {
    const opts = options || {};
    const tokens = tokenizeQuery(opts.query || "");
    const tokenMatchers = tokens.map(makeTokenMatcher);
    const typeFilter = opts.typeFilter || "all";
    // Support both legacy single `memberFilter` string and multi-member `memberFilters` array + `memberMode` ("or" | "and")
    const memberFilters = Array.isArray(opts.memberFilters)
      ? opts.memberFilters.map((m) => normalizeText(m)).filter(Boolean)
      : opts.memberFilter
        ? [normalizeText(opts.memberFilter)].filter(Boolean)
        : [];
    const memberMode = opts.memberMode === "and" ? "and" : "or";
    const sortBy = opts.sortBy || "latest";
    const includeSongs = opts.includeSongs !== false;

    const matchedStreams = [];
    const matchedPerformancesBySong = includeSongs ? new Map() : null;
    const emptySet = new Set();

    for (const stream of streams || []) {
      if (typeFilter !== "all" && stream.type_bucket !== typeFilter) continue;

      // Fast path: unfiltered browse (no query tokens, no member filters)
      if (tokens.length === 0 && memberFilters.length === 0) {
        matchedStreams.push({
          stream,
          matchedTrackIndices: emptySet,
          isGuestMemberMatch: false,
          matchedGuestFilters: [],
        });
        if (includeSongs) {
          for (const t of stream.tracks || []) {
            const sid = t.sid || `${t.t}||${t.a || ""}`;
            let group = matchedPerformancesBySong.get(sid);
            if (!group) {
              const songMeta = songMap.get(t.sid);
              group = {
                song_id: sid,
                title_canonical: (songMeta && songMeta.title_canonical) || t.t,
                original_artist: (songMeta && songMeta.original_artist) || t.a || "",
                aliases: (songMeta && songMeta.aliases) || [],
                performances: [],
              };
              matchedPerformancesBySong.set(sid, group);
            }
            group.performances.push({ stream, track: t });
          }
        }
        continue;
      }

      if (stream._hostBlob === undefined) {
        stream._hostBlob = getMemberBlob(memberIndex, stream.channel_name, stream.channel_id);
      }
      const hostBlob = stream._hostBlob;
      if (stream._streamBlob === undefined) {
        const participantBlobs = (stream.participants || []).map((p) =>
          getMemberBlob(memberIndex, p, null)
        );
        stream._streamMemberBlob = normalizeText(
          [stream.channel_name, hostBlob, ...participantBlobs].filter(Boolean).join(" ")
        );
        stream._streamBlob = normalizeText(
          [stream.title, stream.channel_name, hostBlob, ...participantBlobs, stream.category].join(" ")
        );
      }
      const streamBlob = stream._streamBlob;
      const streamMemberBlob = stream._streamMemberBlob;

      let isHostMatch = false;
      const matchedGuestFilters = [];
      const memberMatchedTrackIds = new Set();
      const collabDuetTrackIds = new Set();

      if (memberFilters.length > 0) {
        const perFilterHits = memberFilters.map((mf) => {
          const hostHit = hostBlob.includes(mf);
          const trackIds = new Set();
          for (const t of stream.tracks || []) {
            const singers = t.sg || [];
            if (singers.length > 0) {
              if (singers.some((sg) => getMemberBlob(memberIndex, sg, null).includes(mf))) {
                trackIds.add(t.i);
              }
            } else if (hostHit) {
              // Fallback only when a track has no explicit singers array
              trackIds.add(t.i);
            }
          }
          // Strict vocal match: only match streams where the member actually sang at least one track
          return { mf, hostHit, matched: trackIds.size > 0, trackIds };
        });

        const passesMembers =
          memberMode === "and"
            ? perFilterHits.every((h) => h.matched)
            : perFilterHits.some((h) => h.matched);
        if (!passesMembers) continue;

        isHostMatch = perFilterHits.some((h) => h.hostHit);
        for (const h of perFilterHits) {
          if (h.matched && !h.hostHit) matchedGuestFilters.push(h.mf);
          for (const ti of h.trackIds) memberMatchedTrackIds.add(ti);
        }

        // In AND mode with 2+ members, highlight tracks sung together by all selected members first
        if (memberMode === "and" && memberFilters.length >= 2) {
          for (const t of stream.tracks || []) {
            if (perFilterHits.every((h) => h.trackIds.has(t.i))) {
              collabDuetTrackIds.add(t.i);
            }
          }
        }
      }

      const memberHighlightIds = new Set();
      if (collabDuetTrackIds.size > 0) {
        for (const ti of collabDuetTrackIds) memberHighlightIds.add(ti);
      } else if (memberFilters.length > 0 && !isHostMatch && memberMatchedTrackIds.size > 0) {
        for (const ti of memberMatchedTrackIds) memberHighlightIds.add(ti);
      } else if (memberMode === "and" && memberFilters.length >= 2 && memberMatchedTrackIds.size > 0) {
        for (const ti of memberMatchedTrackIds) memberHighlightIds.add(ti);
      }

      const keywordTrackMatchIds = new Set();
      let streamMatchesAllTokens = true;
      let onlyStreamTokens = false;

      if (tokens.length > 0) {
        // Require non-member keyword tokens to co-occur inside the same track (or all inside stream metadata),
        // so a phrase like "HOLY NIGHT" cannot split across stream title ("Acapella Night") and an unrelated
        // track alias ("Holy Knight"). Member/channel tokens still cross-match with any track in the stream.
        const streamTokenHits = tokenMatchers.map((fn) => fn(streamBlob));
        const streamMemberTokenHits = tokenMatchers.map((fn) => fn(streamMemberBlob));
        const nonStreamIndices = [];
        for (let ti = 0; ti < streamTokenHits.length; ti++) {
          if (!streamTokenHits[ti]) nonStreamIndices.push(ti);
        }
        onlyStreamTokens = nonStreamIndices.length === 0;

        for (const t of stream.tracks || []) {
          // Strict intersection: when member filters are active, only test tracks sung by selected member(s)
          if (collabDuetTrackIds.size > 0 && !collabDuetTrackIds.has(t.i)) continue;
          if (memberFilters.length > 0 && !memberMatchedTrackIds.has(t.i)) continue;

          if (t._trackBlob === undefined) {
            const song = songMap.get(t.sid);
            if (song && song._aliasBlob === undefined) {
              song._aliasBlob = normalizeText((song.aliases || []).join(" "));
            }
            const singerBlob = (t.sg || [])
              .map((sg) => getMemberBlob(memberIndex, sg, null))
              .join(" ");
            t._trackBlob =
              normalizeText([t.t, t.r, t.a, t.vn, singerBlob].filter(Boolean).join(" ")) +
              (song && song._aliasBlob ? ` ${song._aliasBlob}` : "");
          }
          const trackBlob = t._trackBlob;

          // Every token must match either trackBlob itself or streamMemberBlob (host/participants),
          // preventing unrelated stream title words from combining with track aliases.
          let trackSatisfiesAll = true;
          for (let ti = 0; ti < tokenMatchers.length; ti++) {
            if (!streamMemberTokenHits[ti] && !tokenMatchers[ti](trackBlob)) {
              trackSatisfiesAll = false;
              break;
            }
          }
          if (!trackSatisfiesAll) continue;
          const trackHitsDirect =
            nonStreamIndices.length > 0 || tokenMatchers.some((fn) => fn(trackBlob));
          if (trackHitsDirect) {
            keywordTrackMatchIds.add(t.i);
          }
        }

        if (nonStreamIndices.length > 0 && keywordTrackMatchIds.size === 0) {
          streamMatchesAllTokens = false;
        }
      }

      if (!streamMatchesAllTokens) continue;

      const trackMatchIds =
        tokens.length > 0 && keywordTrackMatchIds.size > 0
          ? keywordTrackMatchIds
          : memberHighlightIds;

      const isGuestMemberMatch = Boolean(memberFilters.length > 0 && !isHostMatch);
      matchedStreams.push({
        stream,
        matchedTrackIndices: trackMatchIds,
        isGuestMemberMatch,
        matchedGuestFilters,
      });

      // Collect song-grouped performances (only when needed)
      if (includeSongs) {
        for (const t of stream.tracks || []) {
          if (collabDuetTrackIds.size > 0 && !collabDuetTrackIds.has(t.i)) {
            continue;
          }
          // Strict member vocal filter: never include tracks not actually sung by the selected member(s)
          if (memberFilters.length > 0 && !memberMatchedTrackIds.has(t.i)) {
            continue;
          }
          if (tokens.length > 0) {
            if (keywordTrackMatchIds.size > 0) {
              if (!keywordTrackMatchIds.has(t.i)) continue;
            } else if (!onlyStreamTokens) {
              continue;
            }
          }
          const sid = t.sid || `${t.t}||${t.a || ""}`;
          let group = matchedPerformancesBySong.get(sid);
          if (!group) {
            const songMeta = songMap.get(t.sid);
            group = {
              song_id: sid,
              title_canonical: (songMeta && songMeta.title_canonical) || t.t,
              original_artist: (songMeta && songMeta.original_artist) || t.a || "",
              aliases: (songMeta && songMeta.aliases) || [],
              performances: [],
            };
            matchedPerformancesBySong.set(sid, group);
          }
          group.performances.push({ stream, track: t });
        }
      }
    }

    if (sortBy === "oldest") {
      matchedStreams.sort((a, b) => {
        const pa = a.stream.published_at || "";
        const pb = b.stream.published_at || "";
        if (pa !== pb) return pa < pb ? -1 : 1;
        const va = a.stream.video_id || "";
        const vb = b.stream.video_id || "";
        return va < vb ? -1 : va > vb ? 1 : 0;
      });
    } else if (matchedStreams.length > 1) {
      let needsSort = false;
      for (let i = 1; i < matchedStreams.length; i++) {
        if ((matchedStreams[i - 1].stream.published_at || "") < (matchedStreams[i].stream.published_at || "")) {
          needsSort = true;
          break;
        }
      }
      if (needsSort) {
        matchedStreams.sort((a, b) => {
          const pa = a.stream.published_at || "";
          const pb = b.stream.published_at || "";
          return pa > pb ? -1 : pa < pb ? 1 : 0;
        });
      }
    }

    const matchedSongs = includeSongs
      ? Array.from(matchedPerformancesBySong.values()).sort(
          (a, b) =>
            b.performances.length - a.performances.length ||
            (a.title_canonical < b.title_canonical ? -1 : a.title_canonical > b.title_canonical ? 1 : 0)
        )
      : [];

    return { matchedStreams, matchedSongs };
  }

  /**
   * Prioritize matched tracks into the 5-track preview while preserving original order
   * among matched tracks and filling remaining slots with leading tracks.
   */
  function selectPreviewTracks(tracks, matchedIndices, limit) {
    const maxN = limit || PREVIEW_COUNT;
    if (!tracks || tracks.length <= maxN) return tracks || [];
    if (!matchedIndices || matchedIndices.size === 0) return tracks.slice(0, maxN);

    const hits = tracks.filter((t) => matchedIndices.has(t.i));
    const rest = tracks.filter((t) => !matchedIndices.has(t.i));
    return [...hits, ...rest].slice(0, maxN);
  }

  /**
   * Decide the next playback target after current track finishes (or user presses Next).
   * Enforces #589 rules:
   * - Within same stream: advance sequentially to next track in original setlist order.
   * - Cross-stream: depends on playMode (site_newest, channel_newest, stop_after_stream,
   *   random_stream, random_track).
   * - Random modes pick member first, then stream/track, avoiding recent repeats,
   *   and never infinite-looping on 0 or 1 candidate.
   */
  function pickNextTarget(params) {
    const {
      streams,
      currentStream,
      currentTrackIndex,
      playMode,
      recentVideoIds,
      recentTrackKeys,
      failedVideoIds,
      rng,
    } = params;

    const rand = typeof rng === "function" ? rng : Math.random;
    const failed = failedVideoIds || new Set();
    const availableStreams = (streams || []).filter(
      (s) => !failed.has(s.video_id) && (s.tracks || []).length > 0
    );
    if (availableStreams.length === 0) return { action: "stop", reason: "no_candidates" };

    // Random track mode always jumps to a random playable track across streams
    if (playMode === "random_track") {
      return pickRandomTrack(availableStreams, recentTrackKeys || [], rand);
    }

    // 1. Check if there is a next track in the CURRENT stream (sequential continuation)
    if (currentStream && !failed.has(currentStream.video_id)) {
      const tracks = currentStream.tracks || [];
      const curPos = tracks.findIndex((t) => (t.track_index || t.i) === currentTrackIndex);
      if (curPos >= 0 && curPos + 1 < tracks.length) {
        const nextTrack = tracks[curPos + 1];
        return {
          action: "play",
          videoId: currentStream.video_id,
          trackIndex: nextTrack.track_index || nextTrack.i,
          startSeconds: nextTrack.start_seconds !== undefined ? nextTrack.start_seconds : nextTrack.s,
          sameStream: true,
        };
      }
    }

    // 2. End of current stream -> apply cross-stream mode
    if (playMode === "stop_after_stream") {
      return { action: "stop", reason: "stream_completed" };
    }

    if (playMode === "random_stream") {
      return pickRandomStream(availableStreams, currentStream ? currentStream.video_id : null, recentVideoIds || [], rand);
    }

    if (playMode === "channel_newest") {
      const targetChannel = currentStream ? currentStream.channel_id : null;
      const sameChannel = availableStreams.filter((s) => s.channel_id === targetChannel);
      const idx = sameChannel.findIndex((s) => currentStream && s.video_id === currentStream.video_id);
      if (idx >= 0 && idx + 1 < sameChannel.length) {
        const nextStream = sameChannel[idx + 1];
        const first = nextStream.tracks[0];
        return {
          action: "play",
          videoId: nextStream.video_id,
          trackIndex: first.i || first.track_index,
          startSeconds: first.s !== undefined ? first.s : first.start_seconds,
          sameStream: false,
        };
      }
      return { action: "stop", reason: "channel_end" };
    }

    // Default: site_newest (newest -> oldest, stops at end)
    const idx = availableStreams.findIndex((s) => currentStream && s.video_id === currentStream.video_id);
    if (idx >= 0 && idx + 1 < availableStreams.length) {
      const nextStream = availableStreams[idx + 1];
      const first = nextStream.tracks[0];
      return {
        action: "play",
        videoId: nextStream.video_id,
        trackIndex: first.i || first.track_index,
        startSeconds: first.s !== undefined ? first.s : first.start_seconds,
        sameStream: false,
      };
    }
    return { action: "stop", reason: "site_end" };
  }

  function pickRandomStream(availableStreams, currentVideoId, recentVideoIds, rand) {
    if (availableStreams.length === 0) return { action: "stop", reason: "no_candidates" };
    if (availableStreams.length === 1) {
      const only = availableStreams[0];
      if (only.video_id === currentVideoId) return { action: "stop", reason: "single_candidate_exhausted" };
      const first = only.tracks[0];
      return {
        action: "play",
        videoId: only.video_id,
        trackIndex: first.i || first.track_index,
        startSeconds: first.s !== undefined ? first.s : first.start_seconds,
        sameStream: false,
      };
    }

    const recentSet = new Set(recentVideoIds.slice(0, 5));
    if (currentVideoId) recentSet.add(currentVideoId);

    // Prefer non-recent candidates; fall back to any stream != currentVideoId
    let pool = availableStreams.filter((s) => !recentSet.has(s.video_id));
    if (pool.length === 0) {
      pool = availableStreams.filter((s) => s.video_id !== currentVideoId);
    }
    if (pool.length === 0) return { action: "stop", reason: "no_candidates" };

    // Member-first random selection (#589: 全站隨機優先抽成員再抽場次)
    const byMember = new Map();
    for (const s of pool) {
      const key = s.channel_id || s.channel_name || "unknown";
      if (!byMember.has(key)) byMember.set(key, []);
      byMember.get(key).push(s);
    }
    const members = Array.from(byMember.keys());
    const chosenMember = members[Math.floor(rand() * members.length) % members.length];
    const memberStreams = byMember.get(chosenMember);
    const chosen = memberStreams[Math.floor(rand() * memberStreams.length) % memberStreams.length];
    const first = chosen.tracks[0];
    return {
      action: "play",
      videoId: chosen.video_id,
      trackIndex: first.i || first.track_index,
      startSeconds: first.s !== undefined ? first.s : first.start_seconds,
      sameStream: false,
    };
  }

  function pickRandomTrack(availableStreams, recentTrackKeys, rand) {
    const byMember = new Map();
    const allCandidates = [];

    for (const s of availableStreams) {
      const memberKey = s.channel_id || s.channel_name || "unknown";
      for (const t of s.tracks || []) {
        const tIdx = t.i || t.track_index;
        const tStart = t.s !== undefined ? t.s : t.start_seconds;
        const tEnd = t.e !== undefined ? t.e : t.end_seconds;
        const tEc = t.ec || t.end_confidence || "unknown";
        // Prefer auto-skip eligible tracks for random pure-music mode
        const eligible = tEnd !== null && tEnd !== undefined && (tEc === "verified" || tEc === "estimated");
        if (!eligible) continue;
        const item = {
          key: `${s.video_id}:${tIdx}`,
          videoId: s.video_id,
          trackIndex: tIdx,
          startSeconds: tStart,
          memberKey,
        };
        allCandidates.push(item);
      }
    }

    if (allCandidates.length === 0) return { action: "stop", reason: "no_candidates" };
    if (allCandidates.length === 1) {
      const only = allCandidates[0];
      if (recentTrackKeys.length > 0 && recentTrackKeys[0] === only.key) {
        return { action: "stop", reason: "single_candidate_exhausted" };
      }
      return {
        action: "play",
        videoId: only.videoId,
        trackIndex: only.trackIndex,
        startSeconds: only.startSeconds,
        sameStream: false,
      };
    }

    const recentSet = new Set(recentTrackKeys.slice(0, 12));
    let pool = allCandidates.filter((c) => !recentSet.has(c.key));
    if (pool.length === 0) {
      pool = allCandidates.filter((c) => c.key !== recentTrackKeys[0]);
    }
    if (pool.length === 0) pool = allCandidates;

    for (const item of pool) {
      if (!byMember.has(item.memberKey)) byMember.set(item.memberKey, []);
      byMember.get(item.memberKey).push(item);
    }
    const members = Array.from(byMember.keys());
    const chosenMember = members[Math.floor(rand() * members.length) % members.length];
    const memberTracks = byMember.get(chosenMember);
    const chosen = memberTracks[Math.floor(rand() * memberTracks.length) % memberTracks.length];
    return {
      action: "play",
      videoId: chosen.videoId,
      trackIndex: chosen.trackIndex,
      startSeconds: chosen.startSeconds,
      sameStream: false,
    };
  }

  function computeTrackWindow(tracks, trackIndex, durationSeconds, customOverride) {
    const ov = customOverride && typeof customOverride === "object" ? customOverride : null;
    if (ov?.precise && Number.isFinite(ov.effectiveStartSeconds)) {
      const effectiveStart = Math.max(0, ov.effectiveStartSeconds);
      const max = Number(durationSeconds) > 0 ? Number(durationSeconds) : Infinity;
      const end = ov.effectiveEndSeconds;
      return {effectiveStart, fadeStart:null, hardEnd:Number.isFinite(end) ? Math.min(max,end) : null};
    }
    const hasCustomStart =
      ov && ov.customStartSeconds !== null && ov.customStartSeconds !== undefined && Number.isFinite(Number(ov.customStartSeconds));
    const hasCustomEnd =
      ov && ov.customEndSeconds !== null && ov.customEndSeconds !== undefined && Number.isFinite(Number(ov.customEndSeconds));

    const list = Array.isArray(tracks) ? tracks : [];
    const idx = list.findIndex((t) => t && t.track_index === trackIndex);
    if (idx < 0 && !hasCustomStart && !hasCustomEnd) {
      return { effectiveStart: 0, fadeStart: null, hardEnd: null };
    }
    const track = idx >= 0 ? list[idx] : { start_seconds: 0, end_seconds: null };
    const prevTrack = idx > 0 ? list[idx - 1] : null;
    const nextTrack = idx >= 0 && idx + 1 < list.length ? list[idx + 1] : null;

    let effectiveStart;
    if (hasCustomStart) {
      effectiveStart = Math.max(0, Number(ov.customStartSeconds));
    } else {
      const rawStart = Math.max(0, Number(track.start_seconds || 0));
      const minStart =
        prevTrack && prevTrack.end_seconds !== null && prevTrack.end_seconds !== undefined
          ? Math.max(0, Number(prevTrack.end_seconds))
          : 0;
      effectiveStart = Math.max(0, Math.min(rawStart, Math.max(minStart, rawStart - TRACK_START_PAD_SEC)));
    }

    if (hasCustomEnd) {
      let maxDur = Infinity;
      if (Number.isFinite(Number(durationSeconds)) && Number(durationSeconds) > 0) {
        maxDur = Number(durationSeconds);
      }
      const hardEnd = Math.max(effectiveStart + 0.5, Math.min(Number(ov.customEndSeconds), maxDur));
      const customFadeSpan = Math.min(1.2, Math.max(0, (hardEnd - effectiveStart) * 0.25));
      const fadeStart = Math.max(effectiveStart, hardEnd - customFadeSpan);
      return { effectiveStart, fadeStart, hardEnd };
    }

    if (track.end_seconds === null || track.end_seconds === undefined) {
      return { effectiveStart, fadeStart: null, hardEnd: null };
    }

    const rawEnd = Number(track.end_seconds);
    let maxEnd = Infinity;
    if (nextTrack && Number.isFinite(Number(nextTrack.start_seconds))) {
      maxEnd = Math.min(maxEnd, Number(nextTrack.start_seconds));
    }
    if (Number.isFinite(Number(durationSeconds)) && Number(durationSeconds) > 0) {
      maxEnd = Math.min(maxEnd, Number(durationSeconds));
    }

    const desiredFadeStart = rawEnd + TRACK_END_PAD_SEC;
    const desiredHardEnd = desiredFadeStart + TRACK_FADEOUT_SEC;
    const hardEnd = Math.max(rawEnd, Math.min(desiredHardEnd, maxEnd));
    const fadeStart =
      hardEnd <= rawEnd + 0.05 ? hardEnd : Math.max(rawEnd, hardEnd - TRACK_FADEOUT_SEC);

    return { effectiveStart, fadeStart, hardEnd };
  }

  function buildBrowseUrl(opts) {
    const o = opts || {};
    const params = new URLSearchParams();
    const q = String(o.query || "").trim();
    if (q) params.set("q", q);
    const members = Array.isArray(o.members) ? o.members.filter(Boolean) : [];
    if (members.length > 0) params.set("member", members.join(","));
    if (members.length > 1 && o.memberMode === "and") params.set("mode", "and");
    if (o.typeFilter === "karaoke" || o.typeFilter === "3d_live") params.set("type", o.typeFilter);
    if (o.viewTab === "songs") params.set("tab", "songs");
    else if (o.viewTab === "playlists") params.set("tab", "playlists");
    else if (o.viewTab === "radio") params.set("tab", "radio");
    if (o.sortBy === "oldest") params.set("sort", "oldest");
    const qs = params.toString();
    return qs ? `/m/?${qs}` : "/m";
  }

  function parseBrowseParams(search) {
    const params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
    const query = (params.get("q") || "").trim();
    const rawMembers = (params.get("member") || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const memberMode = params.get("mode") === "and" ? "and" : "or";
    const rawType = params.get("type");
    const typeFilter = rawType === "karaoke" || rawType === "3d_live" ? rawType : "all";
    const rawTab = params.get("tab");
    const viewTab = rawTab === "songs" ? "songs" : rawTab === "playlists" ? "playlists" : rawTab === "radio" ? "radio" : "streams";
    const rawSort = params.get("sort");
    const sortBy = rawSort === "oldest" ? "oldest" : "latest";
    return { query, members: rawMembers, memberMode, typeFilter, viewTab, sortBy };
  }

  const CORE_API = {
    TRACK_START_PAD_SEC,
    TRACK_END_PAD_SEC,
    TRACK_FADEOUT_SEC,
    computeTrackWindow,
    buildBrowseUrl,
    parseBrowseParams,
    normalizeText,
    tokenizeQuery,
    formatTime,
    formatDate,
    parseMusicRoute,
    buildTrackUrl,
    buildMemberSearchIndex,
    resolveMemberDisplayName,
    buildSongMap,
    sortMembersByGeneration,
    searchStreamsAndTracks,
    selectPreviewTracks,
    pickNextTarget,
    pickRandomStream,
    pickRandomTrack,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = CORE_API;
    return;
  }
  root.__HOLODOCCHI_MUSIC_CORE__ = CORE_API;

  /* ---------------- Browser Application ---------------- */

  const $ = (id) => document.getElementById(id);
  const I18N = root.HoloDocchiMusicI18n || { t: (k) => k, applyDomI18n: () => {}, lang: "zh" };
  const T = (key, vars) => I18N.t(key, vars);

  const state = {
    manifest: null,
    streams: [],
    songs: [],
    songMap: new Map(),
    members: [],
    memberIndex: { byChannel: new Map(), byName: new Map() },
    detailCache: new Map(),

    // Browse state
    query: "",
    viewTab: "streams", // "streams" | "songs"
    selectedTypes: new Set(), // empty or both selected => all; single => filtered
    selectedMembers: [], // array of { key: normalized, label: display }
    memberMode: "or", // "or" (任一成員) | "and" (共同出場)
    memberDrawerOpen: false,
    memberQuickQuery: "",
    memberGroupFilter: "all",
    sortBy: "latest",
    expandedStreams: new Set(),

    // Player state
    activeView: "browse", // "browse" | "player"
    miniPlayerActive: false,
    currentStream: null, // full stream detail
    currentTrackIndex: null,
    playMode: "site_newest",
    mobilePanel: "setlist",
    setlistUserScrolled: false,
    talkClipOnly: false,

    // Runtime playback state
    ytApiReady: false,
    ytPlayerReady: false,
    ytPlayer: null,
    ytLoadedVideoId: null,
    pendingTarget: null,
    isPlaying: false,
    pollTimer: null,
    autoSkipLockUntil: 0,
    fadeBaseVolume: null,
    isFadingOut: false,
    prefetchedNext: null,
    prefetchedForKey: null,
    consecutiveErrors: 0,
    failedVideoIds: new Set(),
    recentVideoIds: [],
    recentTrackKeys: [],
    recentHistory: [],
    filteredRandomPool: null, // Optional scoped track pool when playing random from search results
    lastSearchCandidates: [],

    // Custom Playlist & PlaybackDriver state
    activePlaylist: null, // { playlist, items }
    activeRadioRoom: null,
    activePlaylistCursor: -1,
    playbackDriver: null,
    setlistPanelMode: "playlist", // "playlist" | "stream"
    previewStopAtSec: null,
  };

  /* ---- LocalStorage helpers ---- */

  function loadLocalPrefs() {
    try {
      const savedMode = localStorage.getItem(STORAGE_KEY_MODE);
      if (savedMode && VALID_PLAY_MODES.has(savedMode) && savedMode !== "custom_playlist" && savedMode !== "sync_radio") {
        state.playMode = savedMode;
      }
      const rawRecent = localStorage.getItem(STORAGE_KEY_RECENT);
      if (rawRecent) {
        const parsed = JSON.parse(rawRecent);
        if (Array.isArray(parsed)) state.recentHistory = parsed.slice(0, RECENT_LIMIT);
      }
    } catch {
      // Ignore storage failures in restricted browsing modes
    }
    try {
      const urlMode = new URLSearchParams(location.search).get("mode");
      if (urlMode && VALID_PLAY_MODES.has(urlMode)) {
        state.playMode = urlMode;
      }
    } catch {
      // Ignore URL parse errors
    }
  }

  function syncPocketMeta(detail, track) {
    const art = $("mzPocketArt");
    const title = $("mzPocketTitle");
    const sub = $("mzPocketSubline");
    if (art && detail && detail.video_id) {
      const url = `https://i.ytimg.com/vi/${detail.video_id}/hqdefault.jpg`;
      if (art.src !== url) art.src = url;
    }
    if (title) title.textContent = track ? track.title_canonical : detail ? detail.title : "—";
    if (sub) sub.textContent = $("mzNpSubline") ? $("mzNpSubline").textContent : "";
  }

  function setPlayPauseIcon(isPlaying) {
    const btn = $("mzPlayPauseBtn");
    if (btn) {
      btn.classList.toggle("is-playing", Boolean(isPlaying));
      btn.setAttribute("aria-label", isPlaying ? T("pauseLabel") : T("playLabel"));
      btn.title = isPlaying ? T("pauseLabel") : T("playLabel");
    }
    const pBtn = $("mzPocketPlayPauseBtn");
    if (pBtn) {
      pBtn.classList.toggle("is-playing", Boolean(isPlaying));
      pBtn.setAttribute("aria-label", isPlaying ? T("pauseLabel") : T("playLabel"));
    }
  }

  function updateMiniModeUI() {
    const shuffleBtn = $("mzMiniShuffleBtn");
    const repeatBtn = $("mzMiniRepeatBtn");
    const caption = $("mzMiniModeCaption");
    const isFilteredRandom =
      state.playMode === "random_track" && state.filteredRandomPool && state.filteredRandomPool.length > 0;
    const isShuffle = state.playMode === "random_track" || state.playMode === "random_stream";
    const isSeq =
      state.playMode === "site_newest" ||
      state.playMode === "channel_newest" ||
      state.playMode === "custom_playlist" ||
      state.playMode === "sync_radio";

    const labels = {
      site_newest: T("miniModeSiteNewest"),
      channel_newest: T("miniModeChannelNewest"),
      stop_after_stream: T("miniModeStopAfter"),
      random_stream: T("miniModeRandomStream"),
      random_track: isFilteredRandom ? T("miniModeFilteredRandom") : T("miniModeRandomTrack"),
      custom_playlist:
        state.activePlaylist && state.activePlaylist.playlist
          ? state.activePlaylist.playlist.title
          : T("miniModeCustomPlaylist"),
      sync_radio:
        state.activeRadioRoom && state.activeRadioRoom.title
          ? `🔴 ${state.activeRadioRoom.title}`
          : T("miniModeSyncRadio"),
    };
    const label = labels[state.playMode] || labels.site_newest;

    if (shuffleBtn) {
      shuffleBtn.classList.toggle("is-active", isShuffle);
      shuffleBtn.setAttribute("aria-pressed", String(isShuffle));
      shuffleBtn.title = label;
    }
    if (repeatBtn) {
      repeatBtn.classList.toggle("is-active", isSeq);
      repeatBtn.setAttribute("aria-pressed", String(isSeq));
      repeatBtn.title = label;
    }
    if (caption) {
      caption.textContent = label;
    }
    const pShuf = $("mzPocketShuffleBtn");
    if (pShuf) pShuf.classList.toggle("is-active", isShuffle);
    const pRep = $("mzPocketRepeatBtn");
    if (pRep) pRep.classList.toggle("is-active", isSeq);
    const pCap = $("mzPocketModeCaption");
    if (pCap) pCap.textContent = label;
  }

  function savePlayMode(mode) {
    orderOwner = null;
    if (!VALID_PLAY_MODES.has(mode)) return;
    state.playMode = mode;
    invalidatePrefetch();
    updateMiniModeUI();
    try {
      localStorage.setItem(STORAGE_KEY_MODE, mode);
    } catch {}
  }

  function invalidatePrefetch() {
    state.prefetchedNext = null;
    state.prefetchedForKey = null;
  }

  function restoreFadeVolume() {
    if (!state.isFadingOut) return;
    const base = state.fadeBaseVolume;
    state.isFadingOut = false;
    state.fadeBaseVolume = null;
    if (
      state.ytPlayer &&
      typeof state.ytPlayer.setVolume === "function" &&
      Number.isFinite(base)
    ) {
      try {
        state.ytPlayer.setVolume(Math.max(0, Math.min(100, Math.round(base))));
      } catch {}
    }
  }

  function recordRecentPlay(stream, track) {
    if (!stream || !track) return;
    const entry = {
      video_id: stream.video_id,
      channel_name: stream.channel_name,
      stream_title: stream.title,
      track_index: track.track_index,
      start_seconds: track.start_seconds,
      title_canonical: track.title_canonical,
      original_artist: track.original_artist || "",
      played_at: Date.now(),
    };
    state.recentHistory = [
      entry,
      ...state.recentHistory.filter(
        (r) => !(r.video_id === entry.video_id && r.track_index === entry.track_index)
      ),
    ].slice(0, RECENT_LIMIT);
    state.recentVideoIds = [
      stream.video_id,
      ...state.recentVideoIds.filter((v) => v !== stream.video_id),
    ].slice(0, 20);
    const tKey = `${stream.video_id}:${track.track_index}`;
    state.recentTrackKeys = [tKey, ...state.recentTrackKeys.filter((k) => k !== tKey)].slice(0, 30);

    try {
      localStorage.setItem(STORAGE_KEY_RECENT, JSON.stringify(state.recentHistory));
    } catch {}
    renderRecentHistory();
  }

  function clearRecentHistory() {
    state.recentHistory = [];
    try {
      localStorage.removeItem(STORAGE_KEY_RECENT);
    } catch {}
    renderRecentHistory();
    showToast(T("recentClearedToast"));
  }

  function hasSelectedText() {
    try {
      const sel = window.getSelection && window.getSelection();
      return Boolean(sel && sel.toString().trim().length > 0);
    } catch {
      return false;
    }
  }

  function makeSelectableClickable(el, onActivate) {
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    el.onclick = () => {
      if (hasSelectedText()) return;
      onActivate();
    };
    el.onkeydown = (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onActivate();
      }
    };
  }

  /* ---- Toast ---- */

  let toastTimer = null;
  function showToast(msg, durationMs) {
    const el = $("mzToast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, Number(durationMs) > 0 ? Number(durationMs) : 2600);
  }

  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      showToast(successMsg);
    }
  }

  /* ---- Data Loading ---- */

  async function fetchJson(path) {
    const res = await fetch(path);
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
    return res.json();
  }

  async function loadIndexes() {
    const [manifest, streamsIdx, songsIdx, membersIdx] = await Promise.all([
      fetchJson(`${MUSIC_BASE}/manifest.json`),
      fetchJson(`${MUSIC_BASE}/index/streams.json`),
      fetchJson(`${MUSIC_BASE}/index/songs.json`),
      fetchJson(`${MUSIC_BASE}/index/members.json`),
    ]);
    state.manifest = manifest;
    state.streams = streamsIdx.streams || [];
    state.songs = songsIdx.songs || [];
    state.songMap = buildSongMap(state.songs);
    state.members = sortMembersByGeneration(membersIdx.members || []);
    state.memberIndex = buildMemberSearchIndex(state.members);
    installSongLab();

    const statsEl = $("mzDatasetStats");
    if (statsEl) {
      const st = manifest.stats || {};
      statsEl.textContent = `${st.stream_count || state.streams.length} 場 · ${
        st.track_count || 0
      } 首曲目 · ${st.song_count || state.songs.length} 首歌`;
    }

    applyBrowseParamsFromUrl(location.search);
    renderMemberChips();
    renderRecentHistory();
    if (state.activeView === "browse") {
      state.browseDirty = false;
      renderBrowseResults();
    } else {
      state.browseDirty = true;
    }
  }

  function applyBrowseParamsFromUrl(search) {
    const parsed = parseBrowseParams(search === undefined ? location.search : search);
    state.query = parsed.query;
    state.memberMode = parsed.memberMode;
    state.viewTab = parsed.viewTab;
    state.sortBy = parsed.sortBy;
    state.selectedTypes = new Set(parsed.typeFilter !== "all" ? [parsed.typeFilter] : []);
    state.selectedMembers = [];
    for (const raw of parsed.members) {
      const label = resolveMemberDisplayName(state.memberIndex, raw, null) || raw;
      const key = normalizeText(label);
      if (key && !state.selectedMembers.some((m) => m.key === key)) {
        state.selectedMembers.push({ key, label });
      }
    }

    const searchInput = $("mzSearchInput");
    if (searchInput) searchInput.value = state.query;
    const clearBtn = $("mzSearchClear");
    if (clearBtn) clearBtn.hidden = !state.query;
    const sortSelect = $("mzSortSelect");
    if (sortSelect) sortSelect.value = state.sortBy;
    document.querySelectorAll("[data-view-tab]").forEach((b) => {
      const act = b.dataset.viewTab === state.viewTab;
      b.classList.toggle("active", act);
      b.setAttribute("aria-selected", String(act));
    });
    document.querySelectorAll("[data-type-filter]").forEach((b) => {
      const act = state.selectedTypes.has(b.dataset.typeFilter);
      b.classList.toggle("active", act);
      b.setAttribute("aria-pressed", String(act));
    });
    updateMemberTriggerUI();
  }

  function currentBrowseUrl() {
    return buildBrowseUrl({
      query: state.query,
      members: state.selectedMembers.map((m) => m.label),
      memberMode: state.memberMode,
      typeFilter: effectiveTypeFilter(),
      viewTab: state.viewTab,
      sortBy: state.sortBy,
    });
  }

  function syncBrowseUrl(pushHistory) {
    if (state.activeView !== "browse") return;
    if (parseMusicRoute(location.pathname).mode === "player") return;
    const target = currentBrowseUrl();
    const current = `${location.pathname}${location.search}`;
    if (current !== target) {
      if (pushHistory) {
        history.pushState({ view: "browse", viewTab: state.viewTab }, "", target);
      } else {
        history.replaceState({ view: "browse", viewTab: state.viewTab }, "", target);
      }
    }
  }

  async function loadStreamDetail(videoId) {
    if (state.detailCache.has(videoId)) return state.detailCache.get(videoId);
    const detail = await fetchJson(`${MUSIC_BASE}/streams/${encodeURIComponent(videoId)}.json`);
    state.detailCache.set(videoId, detail);
    return detail;
  }

  /* ---- Browse Rendering ---- */

  function updateMemberTriggerUI() {
    const trigger = $("mzMemberDrawerToggle");
    const label = $("mzMemberTriggerLabel");
    const clearBtn = $("mzMemberClearBtn");
    const drawer = $("mzMemberDrawer");
    const selectedBar = $("mzMemberSelectedBar");
    const selectedChips = $("mzMemberSelectedChips");
    const modeToggle = $("mzMemberModeToggle");
    if (!trigger || !label) return;

    const count = state.selectedMembers.length;
    if (count === 0) {
      label.textContent = T("memberAll");
      trigger.classList.remove("has-selection");
      if (clearBtn) clearBtn.hidden = true;
    } else if (count === 1) {
      label.textContent = T("memberOne", { name: state.selectedMembers[0].label });
      trigger.classList.add("has-selection");
      if (clearBtn) clearBtn.hidden = false;
    } else {
      const modeText = state.memberMode === "and" ? T("memberModeAnd") : T("memberModeOr");
      label.textContent = T("memberMany", { count, mode: modeText });
      trigger.classList.add("has-selection");
      if (clearBtn) clearBtn.hidden = false;
    }

    if (selectedBar && selectedChips) {
      selectedBar.hidden = count === 0;
      selectedChips.innerHTML = "";
      for (const item of state.selectedMembers) {
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "mz-selected-pill";
        pill.textContent = `${item.label} ×`;
        pill.onclick = () => {
          state.selectedMembers = state.selectedMembers.filter((m) => m.key !== item.key);
          renderMemberChips();
          renderBrowseResults();
        };
        selectedChips.appendChild(pill);
      }
    }
    if (modeToggle) {
      modeToggle.hidden = count < 2;
      modeToggle.querySelectorAll("[data-member-mode]").forEach((b) => {
        const act = b.dataset.memberMode === state.memberMode;
        b.classList.toggle("active", act);
        b.setAttribute("aria-pressed", String(act));
      });
    }

    trigger.setAttribute("aria-expanded", String(state.memberDrawerOpen));
    if (drawer) drawer.hidden = !state.memberDrawerOpen;
  }

  function renderMemberChips() {
    updateMemberTriggerUI();
    const groupTabs = $("mzMemberGroupTabs");
    const host = $("mzMemberChips");
    if (!host) return;

    // Group tabs in JP-first order (全部 -> JP -> DEV_IS -> ASOBI -> EN -> ID -> Official)
    const present = new Set(state.members.map((m) => displayMemberGroup(m.group)).filter(Boolean));
    const groups = [
      ...GROUP_ORDER.filter((g) => present.has(g)),
      ...Array.from(present).filter((g) => !GROUP_ORDER.includes(g)).sort(),
    ];

    if (groupTabs) {
      groupTabs.innerHTML = "";
      for (const grp of ["all", ...groups]) {
        const gbtn = document.createElement("button");
        gbtn.type = "button";
        gbtn.className = "mz-chip" + (state.memberGroupFilter === grp ? " active" : "");
        gbtn.textContent = grp === "all" ? "全部" : grp;
        gbtn.onclick = () => {
          state.memberGroupFilter = grp;
          renderMemberChips();
        };
        groupTabs.appendChild(gbtn);
      }
    }

    host.innerHTML = "";
    const q = normalizeText(state.memberQuickQuery);
    const selectedKeys = new Set(state.selectedMembers.map((m) => m.key));
    const visibleMembers = state.members.filter((m) => {
      if (state.memberGroupFilter !== "all" && displayMemberGroup(m.group) !== state.memberGroupFilter) {
        return false;
      }
      if (!q) return true;
      const blob = normalizeText(
        [m.canonical_name, m.display_name, ...(m.aliases || [])].filter(Boolean).join(" ")
      );
      return blob.includes(q);
    });

    if (visibleMembers.length === 0) {
      const empty = document.createElement("span");
      empty.style.fontSize = "12px";
      empty.style.color = "var(--muted)";
      empty.textContent = T("memberNoMatch");
      host.appendChild(empty);
      return;
    }

    for (const m of visibleMembers) {
      const btn = document.createElement("button");
      btn.type = "button";
      const display = m.canonical_name || m.display_name;
      const val = normalizeText(display);
      const isSel = selectedKeys.has(val);
      btn.className = "mz-member-chip" + (isSel ? " active" : "");
      btn.setAttribute("aria-pressed", String(isSel));
      btn.textContent = display;
      btn.onclick = () => {
        if (selectedKeys.has(val)) {
          state.selectedMembers = state.selectedMembers.filter((x) => x.key !== val);
        } else {
          state.selectedMembers = [...state.selectedMembers, { key: val, label: display }];
        }
        renderMemberChips();
        renderBrowseResults();
      };
      host.appendChild(btn);
    }
  }

  function renderRecentHistory() {
    const sec = $("mzRecentSection");
    const list = $("mzRecentList");
    if (!sec || !list) return;
    if (!state.recentHistory.length) {
      sec.hidden = true;
      return;
    }
    sec.hidden = false;
    list.innerHTML = "";
    for (const item of state.recentHistory) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mz-recent-item";
      btn.onclick = () => openPlayerRoute(item.video_id, item.start_seconds, true);

      const img = document.createElement("img");
      img.src = `https://i.ytimg.com/vi/${item.video_id}/mqdefault.jpg`;
      img.alt = "";
      img.loading = "lazy";

      const copy = document.createElement("div");
      copy.className = "mz-recent-copy";
      const song = document.createElement("span");
      song.className = "mz-recent-song";
      song.textContent = item.title_canonical;
      const meta = document.createElement("span");
      meta.className = "mz-recent-meta";
      meta.textContent = `${resolveMemberDisplayName(state.memberIndex, item.channel_name, null)} · ${formatTime(item.start_seconds)}`;
      copy.append(song, meta);

      btn.append(img, copy);
      list.appendChild(btn);
    }
  }

  function effectiveTypeFilter() {
    if (state.selectedTypes.size === 1) {
      return Array.from(state.selectedTypes)[0];
    }
    return "all";
  }

  let streamListObserver = null;
  let songListObserver = null;
  const STREAM_PAGE_SIZE = 30;
  const SONG_PAGE_SIZE = 40;

  function renderBrowseResults() {
    syncBrowseUrl();
    const activeType = effectiveTypeFilter();
    const memberKeys = state.selectedMembers.map((m) => m.key);
    const hasActiveFilter = Boolean(state.query.trim() || activeType !== "all" || state.selectedMembers.length > 0);
    const needSongs = state.viewTab === "songs" || hasActiveFilter;
    const { matchedStreams, matchedSongs } = searchStreamsAndTracks(
      state.streams,
      state.songMap,
      state.memberIndex,
      {
        query: state.query,
        typeFilter: activeType,
        memberFilters: memberKeys,
        memberMode: state.memberMode,
        sortBy: state.sortBy,
        includeSongs: needSongs,
      }
    );

    const songCountDisplay = needSongs ? matchedSongs.length : state.songs.length;
    $("mzTabStreamsCount").textContent = String(matchedStreams.length);
    $("mzTabSongsCount").textContent = String(songCountDisplay);

    const summaryEl = $("mzSearchSummary");
    const parts = [];
    if (state.query.trim()) parts.push(T("summaryKeyword", { q: state.query.trim() }));
    if (activeType !== "all") parts.push(activeType === "3d_live" ? T("type3dLive") : T("typeKaraoke"));
    if (state.selectedMembers.length === 1) {
      parts.push(T("summaryMemberOne", { name: state.selectedMembers[0].label }));
    } else if (state.selectedMembers.length > 1) {
      const sep = state.memberMode === "and" ? " ＋ " : " / ";
      const modeLbl = state.memberMode === "and" ? T("memberModeAndBtn") : T("memberModeOrBtn");
      parts.push(T("summaryMemberMany", { mode: modeLbl, names: state.selectedMembers.map((m) => m.label).join(sep) }));
    }
    summaryEl.textContent = parts.length
      ? T("summaryFiltered", { parts: parts.join(" · "), streams: matchedStreams.length, songs: songCountDisplay })
      : T("summaryAll", { streams: matchedStreams.length, songs: songCountDisplay });

    const filteredCandidates = [];
    if (hasActiveFilter) {
      for (const song of matchedSongs) {
        for (const { stream, track } of song.performances) {
          const eligible = track.e !== null && track.e !== undefined && (track.ec === "verified" || track.ec === "estimated");
          if (!eligible) continue;
          filteredCandidates.push({
            key: `${stream.video_id}:${track.i}`,
            videoId: stream.video_id,
            trackIndex: track.i,
            startSeconds: track.s,
            memberKey: stream.channel_id || stream.channel_name || "unknown",
          });
        }
      }
    }
    state.lastSearchCandidates = filteredCandidates;

    const randBtn = $("mzRandomFilteredBtn");
    const randText = $("mzRandomFilteredText");
    if (randBtn) {
      if (hasActiveFilter && filteredCandidates.length > 0) {
        randBtn.hidden = false;
        if (randText) randText.textContent = T("randomFiltered", { count: filteredCandidates.length });
      } else {
        randBtn.hidden = true;
      }
    }

    const shareFilterBtn = $("mzShareFilterBtn");
    if (shareFilterBtn) {
      shareFilterBtn.hidden = !(hasActiveFilter && matchedStreams.length > 0);
      shareFilterBtn.dataset.streamCount = String(matchedStreams.length);
      shareFilterBtn.dataset.songCount = String(songCountDisplay);
    }

    const plPanel = $("mzPlaylistsPanel");
    const radioPanel = $("mzRadioPanel");
    const topPlTrigger = $("mzPlaylistsTrigger");
    const topRadioTrigger = $("mzRadioTrigger");
    if (topPlTrigger) {
      topPlTrigger.classList.toggle("is-active", state.viewTab === "playlists" && state.activeView === "browse");
    }
    if (topRadioTrigger) {
      topRadioTrigger.classList.toggle("is-active", state.viewTab === "radio" && state.activeView === "browse");
    }

    if (state.viewTab === "playlists") {
      $("mzEmptyState").hidden = true;
      $("mzStreamsPanel").hidden = true;
      $("mzSongsPanel").hidden = true;
      if (radioPanel) radioPanel.hidden = true;
      if (plPanel) plPanel.hidden = false;
      if (root.HoloMusicPlaylists && typeof root.HoloMusicPlaylists.renderPlaylistsPanel === "function") {
        root.HoloMusicPlaylists.renderPlaylistsPanel();
      }
      return;
    }

    if (state.viewTab === "radio") {
      $("mzEmptyState").hidden = true;
      $("mzStreamsPanel").hidden = true;
      $("mzSongsPanel").hidden = true;
      if (plPanel) plPanel.hidden = true;
      if (radioPanel) radioPanel.hidden = false;
      if (root.HoloMusicRadio && typeof root.HoloMusicRadio.renderRadioPanel === "function") {
        root.HoloMusicRadio.renderRadioPanel();
      }
      return;
    }

    if (plPanel) plPanel.hidden = true;
    if (radioPanel) radioPanel.hidden = true;
    const isEmpty =
      state.viewTab === "streams" ? matchedStreams.length === 0 : matchedSongs.length === 0;
    $("mzEmptyState").hidden = !isEmpty;
    $("mzStreamsPanel").hidden = state.viewTab !== "streams" || isEmpty;
    $("mzSongsPanel").hidden = state.viewTab !== "songs" || isEmpty;

    // Only render the active tab to avoid building 100k+ hidden DOM nodes
    if (state.viewTab === "streams") {
      renderStreamCards(matchedStreams);
    } else {
      renderSongCards(matchedSongs);
    }
  }

  function createStreamCardElement(entry) {
    const { stream, matchedTrackIndices, isGuestMemberMatch, matchedGuestFilters } = entry;
    const card = document.createElement("article");
    card.className = "mz-stream-card";

    // Left column: thumbnail & metadata
    const thumbCol = document.createElement("div");
    thumbCol.className = "mz-thumb-col";

    const firstTargetTrack =
      matchedTrackIndices.size > 0
        ? stream.tracks.find((t) => matchedTrackIndices.has(t.i)) || stream.tracks[0]
        : stream.tracks[0];
    const firstStart = firstTargetTrack ? firstTargetTrack.s : 0;

    const thumbBtn = document.createElement("button");
    thumbBtn.type = "button";
    thumbBtn.className = "mz-thumb-btn";
    thumbBtn.onclick = () => openPlayerRoute(stream.video_id, firstStart, true, { fromBrowse: true });

    const img = document.createElement("img");
    img.src = `https://i.ytimg.com/vi/${stream.video_id}/hq720.jpg`;
    img.alt = stream.title;
    img.loading = "lazy";
    img.decoding = "async";
    const fallbackThumb = () => {
      if (img.dataset.thumbFallback === "1") return;
      img.dataset.thumbFallback = "1";
      img.src = `https://i.ytimg.com/vi/${stream.video_id}/mqdefault.jpg`;
    };
    img.addEventListener("error", fallbackThumb);
    img.addEventListener("load", () => {
      if (img.naturalWidth > 0 && img.naturalWidth <= 120) fallbackThumb();
    });
    thumbBtn.appendChild(img);

    if (stream.duration_seconds) {
      const dur = document.createElement("span");
      dur.className = "mz-thumb-duration";
      dur.textContent = formatTime(stream.duration_seconds);
      thumbBtn.appendChild(dur);
    }

    const playBadge = document.createElement("span");
    playBadge.className = "mz-thumb-play";
    playBadge.innerHTML = `<svg class="mz-inline-play-ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 3.8a1.2 1.2 0 0 1 1.84-1.02l9.2 6.2a1.2 1.2 0 0 1 0 2.04l-9.2 6.2A1.2 1.2 0 0 1 5.5 16.2V3.8z" fill="currentColor"/></svg><span></span>`;
    playBadge.querySelector("span").textContent = T("playSongs");
    thumbBtn.appendChild(playBadge);

    const metaBar = document.createElement("div");
    metaBar.className = "mz-stream-meta-bar";

    const chPill = document.createElement("span");
    chPill.className = "mz-channel-pill";
    const hostDisplayName = resolveMemberDisplayName(state.memberIndex, stream.channel_name, stream.channel_id);
    chPill.textContent = hostDisplayName;
    metaBar.appendChild(chPill);

    if (isGuestMemberMatch && matchedGuestFilters && matchedGuestFilters.length > 0) {
      const guestLabels = state.selectedMembers
        .filter((m) => matchedGuestFilters.includes(m.key))
        .map((m) => m.label);
      if (guestLabels.length > 0) {
        const guestPill = document.createElement("span");
        guestPill.className = "mz-badge mz-badge-3d";
        guestPill.textContent = `客串：${guestLabels.join("、")}`;
        metaBar.appendChild(guestPill);
      }
    }

    const typeBadge = document.createElement("span");
    typeBadge.className = "mz-badge" + (stream.type_bucket === "3d_live" ? " mz-badge-3d" : "");
    typeBadge.textContent = stream.type_bucket === "3d_live" ? T("type3dLive") : T("typeKaraoke");
    metaBar.appendChild(typeBadge);

    const dateSpan = document.createElement("span");
    dateSpan.textContent = formatDate(stream.published_at);
    metaBar.appendChild(dateSpan);

    const cntSpan = document.createElement("span");
    cntSpan.textContent = T("trackCount", { count: stream.track_count });
    metaBar.appendChild(cntSpan);

    thumbCol.append(thumbBtn, metaBar);

    // Right column: title + track preview + expand
    const body = document.createElement("div");
    body.className = "mz-stream-body";

    const head = document.createElement("div");
    head.className = "mz-stream-head";
    const titleEl = document.createElement("h3");
    titleEl.className = "mz-stream-title-btn";
    titleEl.textContent = stream.title;
    makeSelectableClickable(titleEl, () => openPlayerRoute(stream.video_id, firstStart, true, { fromBrowse: true }));
    head.appendChild(titleEl);
    body.appendChild(head);

    const isExpanded = state.expandedStreams.has(stream.video_id);
    const visibleTracks = isExpanded
      ? stream.tracks
      : selectPreviewTracks(stream.tracks, matchedTrackIndices, PREVIEW_COUNT);

    const preview = document.createElement("div");
    preview.className = "mz-track-preview";

    const normHost = normalizeText(hostDisplayName);
    for (const t of visibleTracks) {
      const row = document.createElement("div");
      row.className = "mz-track-row" + (matchedTrackIndices.has(t.i) ? " is-match" : "");
      makeSelectableClickable(row, () => openPlayerRoute(stream.video_id, t.s, true, { fromBrowse: true }));

      const ts = document.createElement("span");
      ts.className = "mz-track-ts";
      ts.textContent = formatTime(t.s);

      const info = document.createElement("span");
      info.className = "mz-track-info";
      const nameEl = document.createElement("span");
      nameEl.className = "mz-track-name";
      nameEl.textContent = `${t.i}. ${t.t}`;
      info.appendChild(nameEl);
      if (t.a) {
        const artEl = document.createElement("span");
        artEl.className = "mz-track-artist";
        artEl.textContent = `/ ${t.a}`;
        info.appendChild(artEl);
      }

      const singersEl = document.createElement("span");
      singersEl.className = "mz-track-singers";
      const resolvedSingers = dedupeStrings(
        (t.sg || []).map((sg) => resolveMemberDisplayName(state.memberIndex, sg, null))
      );
      const isSoloHost =
        resolvedSingers.length === 1 && normalizeText(resolvedSingers[0]) === normHost;
      if (resolvedSingers.length > 0 && !isSoloHost) {
        singersEl.textContent = resolvedSingers.join(" · ");
      } else if (t.vn) {
        singersEl.textContent = t.vn;
      }

      row.append(ts, info, singersEl);
      if (root.HoloMusicPlaylists && typeof root.HoloMusicPlaylists.createAddTrackButton === "function") {
        row.appendChild(
          root.HoloMusicPlaylists.createAddTrackButton({
            video_id: stream.video_id,
            track_index: t.i,
            song_id: t.sid || "",
            base_start_seconds: t.s,
            base_end_seconds: t.e !== undefined ? t.e : null,
            title: t.t,
            original_artist: t.a || "",
            channel_id: stream.channel_id || "",
            channel_name: hostDisplayName,
            singers: resolvedSingers,
          })
        );
      }
      preview.appendChild(row);
    }
    body.appendChild(preview);

    const cardFooter = document.createElement("div");
    cardFooter.className = "mz-stream-card-footer";
    if (stream.tracks.length > PREVIEW_COUNT) {
      const expBtn = document.createElement("button");
      expBtn.type = "button";
      expBtn.className = "mz-expand-btn";
      expBtn.textContent = isExpanded
        ? T("collapseTracks")
        : T("expandAllTracks", { count: stream.tracks.length });
      expBtn.onclick = () => {
        if (state.expandedStreams.has(stream.video_id)) {
          state.expandedStreams.delete(stream.video_id);
        } else {
          state.expandedStreams.add(stream.video_id);
        }
        // Replace only this card in-place instead of rebuilding the whole list
        card.replaceWith(createStreamCardElement(entry));
      };
      cardFooter.appendChild(expBtn);
    }
    if (
      stream.tracks.length > 0 &&
      root.HoloMusicPlaylists &&
      typeof root.HoloMusicPlaylists.createBulkAddStreamButton === "function"
    ) {
      const bulkTracks = stream.tracks
        .map((t) => {
          const rawStart = t.s !== undefined ? t.s : t.start_seconds;
          const rawEnd = t.e !== undefined ? t.e : t.end_seconds;
          const tSingers = (t.sg || t.singers || []).map((sg) =>
            resolveMemberDisplayName(state.memberIndex, sg, null)
          );
          return {
            video_id: stream.video_id,
            track_index: t.i !== undefined ? t.i : t.track_index,
            song_id: t.sid || t.song_id || "",
            base_start_seconds: rawStart,
            base_end_seconds: rawEnd !== undefined ? rawEnd : null,
            title: t.t || t.title_canonical || "",
            original_artist: t.a || t.original_artist || "",
            channel_id: stream.channel_id || "",
            channel_name: hostDisplayName,
            singers: tSingers,
          };
        })
        .filter((it) => Number.isFinite(Number(it.base_start_seconds)) && Number(it.base_start_seconds) >= 0);
      cardFooter.appendChild(
        root.HoloMusicPlaylists.createBulkAddStreamButton({
          title: stream.title,
          channelName: hostDisplayName,
          tracks: bulkTracks,
        })
      );
    }
    if (cardFooter.childNodes.length > 0) {
      body.appendChild(cardFooter);
    }

    card.append(thumbCol, body);
    return card;
  }

  function renderStreamCards(matchedStreams) {
    const container = $("mzStreamList");
    if (streamListObserver) {
      streamListObserver.disconnect();
      streamListObserver = null;
    }
    container.removeAttribute("aria-busy");
    container.innerHTML = "";
    if (!matchedStreams.length) return;

    let rendered = 0;
    const sentinel = document.createElement("button");
    sentinel.type = "button";
    sentinel.className = "mz-expand-btn mz-load-more-sentinel";

    const appendBatch = () => {
      const end = Math.min(rendered + STREAM_PAGE_SIZE, matchedStreams.length);
      const frag = document.createDocumentFragment();
      for (let i = rendered; i < end; i++) {
        frag.appendChild(createStreamCardElement(matchedStreams[i]));
      }
      rendered = end;
      if (sentinel.parentNode === container) {
        container.insertBefore(frag, sentinel);
      } else {
        container.appendChild(frag);
      }
      if (rendered >= matchedStreams.length) {
        if (streamListObserver) {
          streamListObserver.disconnect();
          streamListObserver = null;
        }
        sentinel.remove();
      } else {
        sentinel.textContent = `載入更多（已顯示 ${rendered} / ${matchedStreams.length}）`;
      }
    };

    sentinel.onclick = appendBatch;
    appendBatch();
    if (rendered < matchedStreams.length) {
      container.appendChild(sentinel);
      if (typeof IntersectionObserver === "function") {
        streamListObserver = new IntersectionObserver(
          (entries) => {
            if (entries.some((e) => e.isIntersecting)) appendBatch();
          },
          { rootMargin: "600px" }
        );
        streamListObserver.observe(sentinel);
      }
    }
  }

  function createSongCardElement(song) {
    const card = document.createElement("article");
    card.className = "mz-song-card";

    const head = document.createElement("div");
    head.className = "mz-song-card-head";
    const left = document.createElement("div");
    const title = document.createElement("h3");
    title.className = "mz-song-card-title";
    title.textContent = song.title_canonical;
    if (song.original_artist) {
      const art = document.createElement("span");
      art.className = "mz-song-card-artist";
      art.textContent = `/ ${song.original_artist}`;
      title.appendChild(art);
    }
    left.appendChild(title);

    const countBadge = document.createElement("span");
    countBadge.className = "mz-badge mz-badge-soft";
    countBadge.textContent = T("versionCount", { count: song.performances.length });
    head.append(left, countBadge);
    card.appendChild(head);

    const perfList = document.createElement("div");
    perfList.className = "mz-perf-list";
    for (const { stream, track } of song.performances) {
      const btn = document.createElement("div");
      btn.className = "mz-perf-btn";
      makeSelectableClickable(btn, () => openPlayerRoute(stream.video_id, track.s, true, { fromBrowse: true }));

      const who = document.createElement("span");
      who.className = "mz-channel-pill";
      who.textContent =
        track.sg && track.sg.length > 0
          ? track.sg.map((sg) => resolveMemberDisplayName(state.memberIndex, sg, null)).join(" · ")
          : resolveMemberDisplayName(state.memberIndex, stream.channel_name, stream.channel_id);

      const streamInfo = document.createElement("span");
      streamInfo.className = "mz-perf-stream";
      streamInfo.textContent = `${formatDate(stream.published_at)} · ${stream.title}`;

      const ts = document.createElement("span");
      ts.className = "mz-track-ts";
      ts.innerHTML = `<svg class="mz-inline-play-ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M5.5 3.8a1.2 1.2 0 0 1 1.84-1.02l9.2 6.2a1.2 1.2 0 0 1 0 2.04l-9.2 6.2A1.2 1.2 0 0 1 5.5 16.2V3.8z" fill="currentColor"/></svg><span></span>`;
      ts.querySelector("span").textContent = formatTime(track.s);

      btn.append(who, streamInfo, ts);
      if (root.HoloMusicPlaylists && typeof root.HoloMusicPlaylists.createAddTrackButton === "function") {
        const resolvedPerfSingers =
          track.sg && track.sg.length > 0
            ? track.sg.map((sg) => resolveMemberDisplayName(state.memberIndex, sg, null))
            : [];
        btn.appendChild(
          root.HoloMusicPlaylists.createAddTrackButton({
            video_id: stream.video_id,
            track_index: track.i,
            song_id: song.song_id || track.sid || "",
            base_start_seconds: track.s,
            base_end_seconds: track.e !== undefined ? track.e : null,
            title: song.title_canonical || track.t,
            original_artist: song.original_artist || track.a || "",
            channel_id: stream.channel_id || "",
            channel_name: resolveMemberDisplayName(state.memberIndex, stream.channel_name, stream.channel_id),
            singers: resolvedPerfSingers,
          })
        );
      }
      perfList.appendChild(btn);
    }
    card.appendChild(perfList);
    return card;
  }

  function renderSongCards(matchedSongs) {
    const container = $("mzSongList");
    if (songListObserver) {
      songListObserver.disconnect();
      songListObserver = null;
    }
    container.innerHTML = "";
    if (!matchedSongs.length) return;

    let rendered = 0;
    const sentinel = document.createElement("button");
    sentinel.type = "button";
    sentinel.className = "mz-expand-btn mz-load-more-sentinel";

    const appendBatch = () => {
      const end = Math.min(rendered + SONG_PAGE_SIZE, matchedSongs.length);
      const frag = document.createDocumentFragment();
      for (let i = rendered; i < end; i++) {
        frag.appendChild(createSongCardElement(matchedSongs[i]));
      }
      rendered = end;
      if (sentinel.parentNode === container) {
        container.insertBefore(frag, sentinel);
      } else {
        container.appendChild(frag);
      }
      if (rendered >= matchedSongs.length) {
        if (songListObserver) {
          songListObserver.disconnect();
          songListObserver = null;
        }
        sentinel.remove();
      } else {
        sentinel.textContent = `載入更多（已顯示 ${rendered} / ${matchedSongs.length}）`;
      }
    };

    sentinel.onclick = appendBatch;
    appendBatch();
    if (rendered < matchedSongs.length) {
      container.appendChild(sentinel);
      if (typeof IntersectionObserver === "function") {
        songListObserver = new IntersectionObserver(
          (entries) => {
            if (entries.some((e) => e.isIntersecting)) appendBatch();
          },
          { rootMargin: "600px" }
        );
        songListObserver.observe(sentinel);
      }
    }
  }

  /* ---- Player View & YouTube IFrame API ---- */

  function ensureYouTubeApi() {
    if (window.YT && window.YT.Player) {
      state.ytApiReady = true;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        state.ytApiReady = true;
        if (typeof prev === "function") prev();
        resolve();
      };
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        document.head.appendChild(tag);
      }
    });
  }

  function destroyYouTubePlayer() {
    stopPlaybackPolling();
    unmuteAfterNativeSeek();
    state.isPlaying = false;
    state.ytPlayerReady = false;
    state.ytLoadedVideoId = null;
    state.pendingTarget = null;
    state.ytNativePlaylistKey = null;
    state.ytNativePlaylistIndex = -1;
    state.nativePlaylistSeekPending = null;
    state.awaitingInitialManualClick = false;
    if (state.ytPlayer) {
      try {
        if (typeof state.ytPlayer.destroy === "function") state.ytPlayer.destroy();
      } catch {}
      state.ytPlayer = null;
    }
    const frame = document.querySelector(".mz-video-frame");
    if (frame && !$("mzYtPlayerHost")) {
      const host = document.createElement("div");
      host.id = "mzYtPlayerHost";
      host.className = "mz-yt-host";
      frame.prepend(host);
    }
  }

  function showView(view, opts) {
    const options = opts || {};
    state.activeView = view;
    const playerView = $("mzPlayerView");
    const keepMini = Boolean(view === "browse" && options.minimize && state.currentStream && state.ytPlayer);
    state.miniPlayerActive = keepMini;

    $("mzBrowseView").hidden = view !== "browse";
    if (view === "browse" && state.browseDirty && state.streams.length > 0) {
      state.browseDirty = false;
      renderBrowseResults();
    }
    playerView.hidden = view !== "player" && !keepMini;
    playerView.classList.toggle("is-mini", keepMini);
    if (!keepMini) {
      playerView.classList.remove("has-mini-setlist", "is-dragging");
      playerView.style.left = "";
      playerView.style.top = "";
      playerView.style.right = "";
      playerView.style.bottom = "";
      const slBtn = $("mzMiniSetlistBtn");
      if (slBtn) {
        slBtn.classList.remove("is-active");
        slBtn.setAttribute("aria-expanded", "false");
      }
      const slAside = $("mzSetlistBlock");
      if (slAside) {
        slAside.style.height = "";
        slAside.style.maxHeight = "";
      }
    }
    document.body.classList.toggle("has-mini-player", keepMini);
    $("mzBackToBrowse").hidden = view !== "player";

    if (view === "browse") {
      if (!keepMini) {
        // Destroy YT.Player before hiding with display:none so Chrome/Safari never
        // leaves a detached iframe with a dead postMessage channel on next return.
        destroyYouTubePlayer();
        state.currentStream = null;
        state.currentTrackIndex = null;
      }
      document.title = "HoloDocchi Music";
    }
  }

  function openBrowseRoute(push, opts) {
    showView("browse", opts);
    if (state.miniPlayerActive && state.currentStream) {
      // Keep the playing stream/track URL in the address bar while minimized
      const track = getCurrentTrack();
      const startSec = track ? track.start_seconds : 0;
      history.replaceState(
        { view: "player", videoId: state.currentStream.video_id, startSeconds: startSec, mini: true },
        "",
        buildTrackUrl(state.currentStream.video_id, startSec)
      );
      return;
    }
    const targetUrl = currentBrowseUrl();
    if (push) {
      history.pushState({ view: "browse" }, "", targetUrl);
    } else {
      history.replaceState({ view: "browse" }, "", targetUrl);
    }
  }

  function expandMiniPlayer() {
    if (!state.currentStream) return;
    const track = getCurrentTrack();
    const startSec = track ? track.start_seconds : 0;
    showView("player");
    history.replaceState(
      { view: "player", videoId: state.currentStream.video_id, startSeconds: startSec },
      "",
      buildTrackUrl(state.currentStream.video_id, startSec)
    );
    if (track) updateNowPlayingUI(state.currentStream, track);
  }

  function closeMiniPlayer() {
    state.miniPlayerActive = false;
    showView("browse", { minimize: false });
    history.replaceState({ view: "browse" }, "", currentBrowseUrl());
  }

  async function openPlayerRoute(videoId, startSeconds, pushHistory, opts) {
    const options = opts || {};
    const stayMini = Boolean(options.keepMini || (options.fromBrowse && state.miniPlayerActive));
    state.previewStopAtSec = Number.isFinite(options.previewStopAtSec) ? Number(options.previewStopAtSec) : null;
    // Per #589: clicking a specific stream or song from browse/search plays from that track
    // and continues in the original stream's setlist order (never hijacked by random_track or custom_playlist).
    if (
      options.fromBrowse &&
      (state.playMode === "random_track" || state.playMode === "custom_playlist" || state.playMode === "sync_radio")
    ) {
      if (state.playMode === "sync_radio" && root.HoloMusicRadio && root.HoloMusicRadio.isActive()) {
        root.HoloMusicRadio.leaveRadioRoom({ silent: true });
      }
      state.filteredRandomPool = null;
      savePlayMode("site_newest");
      const modeSelect = $("mzPlayModeSelect");
      if (modeSelect) modeSelect.value = "site_newest";
    }

    if (!stayMini) {
      showView("player");
    }
    $("mzAutoplayGate").hidden = true;
    state.setlistUserScrolled = false;
    $("mzFollowCurrentBtn").hidden = true;
    state.failedVideoIds.delete(videoId);
    state.consecutiveErrors = 0;

    let detail;
    try {
      detail = await loadStreamDetail(videoId);
    } catch (err) {
      showToast("找不到此場歌單資料，已返回列表");
      openBrowseRoute(false);
      return;
    }

    state.currentStream = detail;
    if (window.HOLODOCCHI_TALENT_ORIGIN && typeof window.HOLODOCCHI_TALENT_ORIGIN.syncChannel === "function") {
      window.HOLODOCCHI_TALENT_ORIGIN.syncChannel(detail.channel_id);
    }
    const tracks = detail.tracks || [];
    let targetTrack = tracks[0] || null;
    if (startSeconds !== null && startSeconds !== undefined && tracks.length > 0) {
      // Find exact start match, or track containing startSeconds, or closest start
      targetTrack =
        tracks.find((t) => t.start_seconds === startSeconds) ||
        tracks.find(
          (t) =>
            t.start_seconds <= startSeconds &&
            (t.end_seconds === null || startSeconds < t.end_seconds)
        ) ||
        tracks.reduce((best, t) =>
          Math.abs(t.start_seconds - startSeconds) < Math.abs(best.start_seconds - startSeconds)
            ? t
            : best
        );
    }

    const chosenStart = targetTrack ? targetTrack.start_seconds : startSeconds || 0;
    const chosenIdx = targetTrack ? targetTrack.track_index : null;
    state.currentTrackIndex = chosenIdx;
    invalidatePrefetch();

    let targetUrl = buildTrackUrl(videoId, chosenStart);
    let histState = { view: "player", videoId, startSeconds: chosenStart };
    if (state.playMode === "sync_radio" && state.activeRadioRoom && state.activeRadioRoom.id) {
      targetUrl = `/m/radio/${encodeURIComponent(state.activeRadioRoom.id)}`;
      histState = { view: "radio", roomId: state.activeRadioRoom.id };
    } else if (
      state.playMode === "custom_playlist" &&
      state.activePlaylist &&
      state.activePlaylist.playlist &&
      state.activePlaylist.playlist.id
    ) {
      targetUrl = `/m/pl/${encodeURIComponent(state.activePlaylist.playlist.id)}`;
      histState = { view: "playlist", playlistId: state.activePlaylist.playlist.id };
    }
    if (state.activeView === "player" || state.miniPlayerActive) {
      if (pushHistory && !state.miniPlayerActive) {
        history.pushState(histState, "", targetUrl);
      } else if (!state.miniPlayerActive) {
        history.replaceState(histState, "", targetUrl);
      }
    }

    renderStreamDetail(detail);
    updateNowPlayingUI(detail, targetTrack);
    if (targetTrack) recordRecentPlay(detail, targetTrack);

    const activeOverride = options.customOverride || getCurrentCustomOverride(videoId);
    const win =
      options.exactSeekSeconds !== undefined && options.exactSeekSeconds !== null
        ? { effectiveStart: Number(options.exactSeekSeconds) }
        : targetTrack || activeOverride
          ? computeTrackWindow(
              tracks,
              targetTrack ? targetTrack.track_index : -1,
              detail.duration_seconds,
              activeOverride
            )
          : { effectiveStart: chosenStart };
    await playVideoAt(videoId, win.effectiveStart);
  }

  function getCurrentTrack() {
    if (!state.currentStream) return null;
    return (
      (state.currentStream.tracks || []).find((t) => t.track_index === state.currentTrackIndex) ||
      null
    );
  }

  function isPlaylistDrivenMode() {
    return state.playMode === "custom_playlist" || state.playMode === "sync_radio";
  }

  function getActivePlaylistItem() {
    if (!isPlaylistDrivenMode() || !state.playbackDriver) return null;
    return state.playbackDriver.getCurrentItem();
  }

  function getCurrentCustomOverride(forVideoId) {
    if (!isPlaylistDrivenMode() || !state.playbackDriver) return null;
    const item = state.playbackDriver.getCurrentItem();
    const vid = forVideoId || (state.currentStream && state.currentStream.video_id);
    if (!item || (vid && item.video_id !== vid)) return null;
    return state.playbackDriver.getCurrentOverride();
  }

  function dedupeStrings(arr) {
    if (!Array.isArray(arr) || arr.length <= 1) return Array.isArray(arr) ? arr : [];
    const seen = new Set();
    const out = [];
    for (const raw of arr) {
      const s = String(raw || "").trim();
      if (!s || seen.has(s)) continue;
      seen.add(s);
      out.push(s);
    }
    return out;
  }

  function updateRadioTransportLockUI() {
    const locked = Boolean(
      state.playMode === "sync_radio" &&
        root.HoloMusicRadio &&
        root.HoloMusicRadio.isActive() &&
        !root.HoloMusicRadio.isHost()
    );
    const tip = locked ? "同步電台由台主控制切歌" : "";
    for (const id of ["mzPrevBtn", "mzNextBtn", "mzMiniPrevBtn", "mzMiniNextBtn", "mzPocketPrevBtn", "mzPocketNextBtn"]) {
      const btn = $(id);
      if (!btn) continue;
      btn.classList.toggle("is-radio-locked", locked);
      if (tip) btn.title = tip;
      else btn.removeAttribute("title");
    }
  }

  async function startSyncRadioPlayback(spec, opts = {}) {
    if (!spec || !spec.room || !Array.isArray(spec.items) || spec.items.length === 0) return;
    if (!root.HoloMusicPlaylists || typeof root.HoloMusicPlaylists.createPlaybackDriver !== "function") return;

    const idx = Math.max(0, Math.min(spec.items.length - 1, Number(spec.cursor || 0)));
    state.activeRadioRoom = spec.room;
    state.activePlaylist = {
      playlist: {
        id: spec.room.playlist_id,
        title: spec.room.title,
        is_owner: false,
      },
      items: spec.items,
    };
    state.activePlaylistCursor = idx;
    state.setlistPanelMode = "playlist";
    state.filteredRandomPool = null;
    state.playbackDriver = root.HoloMusicPlaylists.createPlaybackDriver("sync", {
      items: spec.items,
      startIndex: idx,
      epochStartSec: spec.room.epoch_start_sec,
    });
    state.playMode = "sync_radio";
    const modeSelect = $("mzPlayModeSelect");
    if (modeSelect) modeSelect.value = "sync_radio";
    invalidatePrefetch();
    updateMiniModeUI();
    updateRadioTransportLockUI();

    const item = state.playbackDriver.getCurrentItem();
    const ov = state.playbackDriver.getCurrentOverride();
    await openPlayerRoute(item.video_id, item.base_start_seconds, Boolean(opts.pushHistory), {
      keepMini: Boolean(opts.keepMini || state.miniPlayerActive),
      customOverride: ov,
      exactSeekSeconds: spec.seekSeconds,
    });
    if (spec.paused && state.ytPlayer && typeof state.ytPlayer.pauseVideo === "function") {
      try {
        state.ytPlayer.pauseVideo();
      } catch {}
    }
  }

  async function applySyncRadioTarget(target) {
    if (state.playMode !== "sync_radio" || !state.playbackDriver || !target || !target.item) return;
    state.playbackDriver.selectIndex(target.index);
    state.activePlaylistCursor = target.index;
    const ov = state.playbackDriver.getCurrentOverride();
    await openPlayerRoute(target.item.video_id, target.item.base_start_seconds, false, {
      keepMini: state.miniPlayerActive,
      customOverride: ov,
      exactSeekSeconds: target.seekSeconds,
    });
    if (target.paused && state.ytPlayer && typeof state.ytPlayer.pauseVideo === "function") {
      try {
        state.ytPlayer.pauseVideo();
      } catch {}
    }
  }

  function refreshSyncRadioBundle(room, items) {
    if (state.playMode !== "sync_radio" || !room || !Array.isArray(items) || !items.length) return;
    state.activeRadioRoom = room;
    state.activePlaylist = {
      playlist: { id: room.playlist_id, title: room.title, is_owner: false },
      items,
    };
    const nextCursor = Math.max(0, Math.min(items.length - 1, state.activePlaylistCursor));
    state.activePlaylistCursor = nextCursor;
    if (root.HoloMusicPlaylists) {
      state.playbackDriver = root.HoloMusicPlaylists.createPlaybackDriver("sync", {
        items,
        startIndex: nextCursor,
        epochStartSec: room.epoch_start_sec,
      });
    }
    updateMiniModeUI();
    if (state.currentStream) renderSetlistItems(state.currentStream);
  }

  function seekAndSetPlayState(seekSec, shouldPlay) {
    if (!state.ytPlayer) return;
    try {
      if (Number.isFinite(seekSec) && typeof state.ytPlayer.seekTo === "function") {
        state.ytPlayer.seekTo(Math.max(0, seekSec), true);
      }
      if (shouldPlay && typeof state.ytPlayer.playVideo === "function") {
        state.ytPlayer.playVideo();
      } else if (!shouldPlay && typeof state.ytPlayer.pauseVideo === "function") {
        state.ytPlayer.pauseVideo();
      }
    } catch {}
  }

  function exitSyncRadioMode() {
    state.activeRadioRoom = null;
    if (state.setlistPanelMode === "chat") {
      state.setlistPanelMode = "playlist";
    }
    const chatTab = $("mzSetlistTabChat");
    const chatPanel = $("mzRadioChatPanel");
    if (chatTab) chatTab.hidden = true;
    if (chatPanel) chatPanel.hidden = true;
    if (state.playMode === "sync_radio") {
      state.playMode = "site_newest";
      const modeSelect = $("mzPlayModeSelect");
      if (modeSelect) modeSelect.value = "site_newest";
      updateMiniModeUI();
      if (state.currentStream) {
        renderSetlistItems(state.currentStream);
        const track = getCurrentTrack();
        const url = buildTrackUrl(state.currentStream.video_id, track ? track.start_seconds : 0);
        if (!state.miniPlayerActive && state.activeView === "player") {
          history.replaceState({ view: "player", videoId: state.currentStream.video_id }, "", url);
        }
      }
    }
    updateRadioTransportLockUI();
  }

  async function playCustomPlaylist(bundle, startIndex = 0, opts = {}) {
    if (!bundle || !Array.isArray(bundle.items) || bundle.items.length === 0) {
      showToast("此歌單目前沒有可播放的曲目");
      return;
    }
    if (!root.HoloMusicPlaylists || typeof root.HoloMusicPlaylists.createPlaybackDriver !== "function") {
      return;
    }
    if (state.playMode === "sync_radio" && root.HoloMusicRadio && root.HoloMusicRadio.isActive()) {
      root.HoloMusicRadio.leaveRadioRoom({ silent: true });
    }
    const idx = Math.max(0, Math.min(bundle.items.length - 1, Number(startIndex || 0)));
    state.activeRadioRoom = null;
    state.activePlaylist = bundle;
    state.activePlaylistCursor = idx;
    state.setlistPanelMode = "playlist";
    state.filteredRandomPool = null;
    state.playbackDriver = root.HoloMusicPlaylists.createPlaybackDriver("local", {
      items: bundle.items,
      startIndex: idx,
      loop: false,
    });
    state.playMode = "custom_playlist";
    const modeSelect = $("mzPlayModeSelect");
    if (modeSelect) modeSelect.value = "custom_playlist";
    invalidatePrefetch();
    updateMiniModeUI();

    const item = state.playbackDriver.getCurrentItem();
    const ov = state.playbackDriver.getCurrentOverride();
    await openPlayerRoute(item.video_id, item.base_start_seconds, Boolean(opts.pushHistory), {
      keepMini: Boolean(opts.keepMini || state.miniPlayerActive),
      customOverride: ov,
      playlistTrackIndex: item.track_index,
    });
    if (opts.pushHistory && !state.miniPlayerActive && bundle.playlist && bundle.playlist.id) {
      history.replaceState(
        { view: "playlist", playlistId: bundle.playlist.id },
        "",
        `/m/pl/${encodeURIComponent(bundle.playlist.id)}`
      );
    }
  }

  function refreshActivePlaylistBundle(bundle) {
    if (!bundle || !state.activePlaylist || state.activePlaylist.playlist.id !== bundle.playlist.id) return;
    const prevItem = state.playbackDriver ? state.playbackDriver.getCurrentItem() : null;
    let nextCursor = Math.max(0, Math.min(bundle.items.length - 1, state.activePlaylistCursor));
    if (prevItem) {
      const found = bundle.items.findIndex((x) => x.id === prevItem.id);
      if (found >= 0) nextCursor = found;
    }
    state.activePlaylist = bundle;
    state.activePlaylistCursor = nextCursor;
    if (root.HoloMusicPlaylists && bundle.items.length > 0) {
      state.playbackDriver = root.HoloMusicPlaylists.createPlaybackDriver("local", {
        items: bundle.items,
        startIndex: nextCursor,
        loop: false,
      });
    }
    updateMiniModeUI();
    if (state.currentStream) {
      renderSetlistItems(state.currentStream);
      updateNowPlayingUI(state.currentStream, getCurrentTrack());
    }
  }

  async function previewSegment(videoId, startSec, stopAtSec) {
    const keepMini = state.activeView === "browse";
    if (keepMini && (!state.currentStream || !state.ytPlayer)) {
      // Mount player first then immediately minimize back to browse editor
      await openPlayerRoute(videoId, startSec, false, {
        exactSeekSeconds: startSec,
        previewStopAtSec: stopAtSec,
      });
      showView("browse", { minimize: true });
      return;
    }
    await openPlayerRoute(videoId, startSec, false, {
      keepMini,
      exactSeekSeconds: startSec,
      previewStopAtSec: stopAtSec,
    });
  }

  function unmuteAfterNativeSeek() {
    if (state.nativeSeekUnmuteTimer) {
      clearTimeout(state.nativeSeekUnmuteTimer);
      state.nativeSeekUnmuteTimer = null;
    }
    if (state.nativeSeekMuted) {
      state.nativeSeekMuted = false;
      try {
        if (state.ytPlayer && typeof state.ytPlayer.unMute === "function") {
          state.ytPlayer.unMute();
        }
      } catch {}
    }
  }

  function muteForNativeSeek(player) {
    unmuteAfterNativeSeek();
    if (!player || typeof player.isMuted !== "function" || typeof player.mute !== "function") return;
    try {
      if (!player.isMuted()) {
        player.mute();
        state.nativeSeekMuted = true;
        state.nativeSeekUnmuteTimer = setTimeout(unmuteAfterNativeSeek, 1200);
      }
    } catch {}
  }

  function buildNativePlaylistSpec(videoId) {
    if (
      (state.playMode !== "custom_playlist" && state.playMode !== "sync_radio") ||
      !state.activePlaylist ||
      !Array.isArray(state.activePlaylist.items) ||
      state.activePlaylist.items.length === 0
    ) {
      return null;
    }
    const items = state.activePlaylist.items;
    const curIdx = Math.max(0, Math.min(items.length - 1, Number(state.activePlaylistCursor || 0)));
    const uniqueSeq = [];
    const cursorToSeq = new Array(items.length);
    for (let i = 0; i < items.length; i++) {
      const vid = String((items[i] && items[i].video_id) || "").trim();
      if (!vid) {
        cursorToSeq[i] = -1;
        continue;
      }
      if (uniqueSeq.length === 0 || uniqueSeq[uniqueSeq.length - 1] !== vid) {
        uniqueSeq.push(vid);
      }
      cursorToSeq[i] = uniqueSeq.length - 1;
    }
    if (uniqueSeq.length < 2) return null;
    const seqIdx = cursorToSeq[curIdx];
    if (seqIdx < 0 || uniqueSeq[seqIdx] !== videoId) return null;

    // YouTube IFrame cuePlaylist/loadPlaylist supports up to 200 video IDs per batch
    const MAX_NATIVE_PL = 200;
    let windowStart = 0;
    let ids = uniqueSeq;
    let index = seqIdx;
    if (uniqueSeq.length > MAX_NATIVE_PL) {
      windowStart = Math.max(0, Math.min(uniqueSeq.length - MAX_NATIVE_PL, seqIdx - 10));
      ids = uniqueSeq.slice(windowStart, windowStart + MAX_NATIVE_PL);
      index = seqIdx - windowStart;
    }
    const plId = (state.activePlaylist.playlist && state.activePlaylist.playlist.id) || "pl";
    return {
      key: `${plId}:${windowStart}:${ids.join(",")}`,
      ids,
      index,
    };
  }

  function applyNativePlaylistSeekIfNeeded(player) {
    const pending = state.nativePlaylistSeekPending;
    if (!pending || !player) return false;
    try {
      const vdata = typeof player.getVideoData === "function" ? player.getVideoData() : null;
      if (vdata && vdata.video_id && vdata.video_id !== pending.videoId) {
        return false;
      }
      const curT = typeof player.getCurrentTime === "function" ? Number(player.getCurrentTime() || 0) : 0;
      if (pending.startSeconds > 0 && Math.abs(curT - pending.startSeconds) > 2 && typeof player.seekTo === "function") {
        player.seekTo(pending.startSeconds, true);
      }
    } catch {}
    state.nativePlaylistSeekPending = null;
    if (state.nativeSeekMuted) {
      if (state.nativeSeekUnmuteTimer) clearTimeout(state.nativeSeekUnmuteTimer);
      state.nativeSeekUnmuteTimer = setTimeout(unmuteAfterNativeSeek, 180);
    }
    return true;
  }

  async function playVideoAt(videoId, startSeconds) {
    const startSec = Math.max(0, Number(startSeconds || 0));
    restoreFadeVolume();
    unmuteAfterNativeSeek();
    state.nativePlaylistSeekPending = null;
    stopPlaybackPolling();
    state.isPlaying = false;
    state.autoSkipLockUntil = Date.now() + 2000;
    state.pendingTarget = {
      videoId,
      startSeconds: startSec,
      trackIndex: state.currentTrackIndex,
      armed: false,
    };

    const curStream = state.currentStream;
    if (curStream && window.HoloUser && typeof window.HoloUser.trackVideoMeta === "function") {
      window.HoloUser.trackVideoMeta(videoId, {
        channel_id: String(curStream.channel_id || ""),
        channel_name: String(curStream.channel_name || curStream.channel_title || ""),
        video_title: String(curStream.title || ""),
      });
    }

    if (labPreview) stopLabPreview();
    await ensureYouTubeApi();

    const plSpec = buildNativePlaylistSpec(videoId);

    if (!state.ytPlayer) {
      const safeStartInt = Math.max(0, Math.floor(Number(startSec) || 0));
      state.ytLoadedVideoId = videoId;
      state.ytPlayerReady = false;
      state.awaitingInitialManualClick = true;
      state.radioAwaitingInitialClick = state.playMode === "sync_radio";
      state.initialClickTargetSec = Number(startSec) || 0;
      state.ytPlayer = window.HoloViewerYoutubeEmbed.mount(window.YT,"mzYtPlayerHost", {
        videoId,
        playerVars: {
          autoplay: 0,
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          enablejsapi: 1,
          origin: location.origin,
          start: safeStartInt,
        },
        events: {
          onReady: (e) => {
            state.ytPlayerReady = true;
            const target = state.pendingTarget;
            const wantVid = (target && target.videoId) || state.ytLoadedVideoId;
            const wantStart = (target && Number.isFinite(Number(target.startSeconds)))
              ? Number(target.startSeconds)
              : (Number(startSec) || 0);
            state.initialClickTargetSec = wantStart;
            const readyPlSpec = buildNativePlaylistSpec(wantVid);
            try {
              if (readyPlSpec && typeof e.target.cuePlaylist === "function") {
                state.ytLoadedVideoId = wantVid;
                state.ytNativePlaylistKey = readyPlSpec.key;
                state.ytNativePlaylistIndex = readyPlSpec.index;
                e.target.cuePlaylist({
                  playlist: readyPlSpec.ids,
                  index: readyPlSpec.index,
                  startSeconds: Math.max(0, Math.floor(wantStart)),
                });
              } else if (wantVid !== state.ytLoadedVideoId || wantStart > 0) {
                state.ytLoadedVideoId = wantVid;
                state.ytNativePlaylistKey = null;
                state.ytNativePlaylistIndex = -1;
                if (typeof e.target.cueVideoById === "function") {
                  e.target.cueVideoById({ videoId: wantVid, startSeconds: Math.max(0, wantStart) });
                }
              }
            } catch {}
            startPlaybackPolling();
          },
          onStateChange: onYtStateChange,
          onError: onYtError,
        },
      });
      return;
    }

    if (!state.ytPlayerReady) {
      // Wait for onReady to pick up state.pendingTarget
      return;
    }

    const actualPlayerVid =
      typeof state.ytPlayer.getVideoData === "function"
        ? (state.ytPlayer.getVideoData() && state.ytPlayer.getVideoData().video_id) || null
        : null;

    if ((state.ytLoadedVideoId === videoId || actualPlayerVid === videoId) && typeof state.ytPlayer.seekTo === "function") {
      state.ytLoadedVideoId = videoId;
      if (plSpec && state.ytNativePlaylistKey === plSpec.key) {
        state.ytNativePlaylistIndex = plSpec.index;
      }
      try {
        state.ytPlayer.seekTo(startSec, true);
        state.ytPlayer.playVideo();
      } catch {}
    } else if (plSpec && state.ytNativePlaylistKey === plSpec.key) {
      const prevIdx = state.ytNativePlaylistIndex;
      state.ytLoadedVideoId = videoId;
      state.ytNativePlaylistIndex = plSpec.index;
      state.nativePlaylistSeekPending = { videoId, startSeconds: startSec };
      if (startSec >= 3) muteForNativeSeek(state.ytPlayer);
      try {
        if (plSpec.index === prevIdx + 1 && typeof state.ytPlayer.nextVideo === "function") {
          state.ytPlayer.nextVideo();
        } else if (plSpec.index === prevIdx - 1 && typeof state.ytPlayer.previousVideo === "function") {
          state.ytPlayer.previousVideo();
        } else if (typeof state.ytPlayer.playVideoAt === "function") {
          state.ytPlayer.playVideoAt(plSpec.index);
        } else if (typeof state.ytPlayer.loadVideoById === "function") {
          state.nativePlaylistSeekPending = null;
          unmuteAfterNativeSeek();
          state.ytPlayer.loadVideoById({ videoId, startSeconds: startSec });
        }
      } catch {}
    } else if (plSpec && typeof state.ytPlayer.loadPlaylist === "function") {
      state.ytLoadedVideoId = videoId;
      state.ytNativePlaylistKey = plSpec.key;
      state.ytNativePlaylistIndex = plSpec.index;
      state.nativePlaylistSeekPending = { videoId, startSeconds: startSec };
      if (startSec >= 3) muteForNativeSeek(state.ytPlayer);
      try {
        state.ytPlayer.loadPlaylist({
          playlist: plSpec.ids,
          index: plSpec.index,
          startSeconds: Math.max(0, Math.floor(startSec)),
        });
      } catch {}
    } else if (typeof state.ytPlayer.loadVideoById === "function") {
      state.ytLoadedVideoId = videoId;
      state.ytNativePlaylistKey = null;
      state.ytNativePlaylistIndex = -1;
      try {
        state.ytPlayer.loadVideoById({
          videoId,
          startSeconds: startSec,
        });
      } catch {}
    }
    startPlaybackPolling();
  }

  function onYtStateChange(ev) {
    const YTState = window.YT && window.YT.PlayerState;
    if (!YTState) return;
    if (ev.data === YTState.PLAYING) {
      state.isPlaying = true;
      state.awaitingInitialManualClick = false;
      state.consecutiveErrors = 0;
      $("mzAutoplayGate").hidden = true;
      setPlayPauseIcon(true);
      startPlaybackPolling();
      applyNativePlaylistSeekIfNeeded(state.ytPlayer);
      if (state.initialClickTargetSec !== null && state.initialClickTargetSec !== undefined) {
        const expectedStart = Number(state.initialClickTargetSec) || 0;
        state.initialClickTargetSec = null;
        if (state.playMode !== "sync_radio" && expectedStart > 0 && state.ytPlayer && typeof state.ytPlayer.getCurrentTime === "function") {
          try {
            const curT = Number(state.ytPlayer.getCurrentTime() || 0);
            if (Math.abs(curT - expectedStart) > 2 && typeof state.ytPlayer.seekTo === "function") {
              state.ytPlayer.seekTo(expectedStart, true);
            }
          } catch {}
        }
      }
      if (state.radioAwaitingInitialClick) {
        state.radioAwaitingInitialClick = false;
        if (
          state.playMode === "sync_radio" &&
          root.HoloMusicRadio &&
          typeof root.HoloMusicRadio.notifyUserToggledPause === "function"
        ) {
          root.HoloMusicRadio.notifyUserToggledPause(false);
        }
      } else if (
        state.playMode === "sync_radio" &&
        root.HoloMusicRadio &&
        typeof root.HoloMusicRadio.isLocalPausedFollow === "function" &&
        root.HoloMusicRadio.isLocalPausedFollow()
      ) {
        root.HoloMusicRadio.notifyUserToggledPause(false);
      }
    } else if (ev.data === YTState.PAUSED) {
      state.isPlaying = false;
      restoreFadeVolume();
      unmuteAfterNativeSeek();
      setPlayPauseIcon(false);
      if (
        state.playMode === "sync_radio" &&
        root.HoloMusicRadio &&
        root.HoloMusicRadio.isActive() &&
        typeof root.HoloMusicRadio.notifyUserToggledPause === "function" &&
        !root.HoloMusicRadio.isLocalPausedFollow()
      ) {
        root.HoloMusicRadio.notifyUserToggledPause(true);
      }
    } else if (ev.data === YTState.CUED) {
      // Browser may have blocked autoplay after cross-stream transition.
      // Do NOT overlay #mzAutoplayGate during intentional initial manual-click cue (autoplay=0).
      state.isPlaying = false;
      restoreFadeVolume();
      unmuteAfterNativeSeek();
      setPlayPauseIcon(false);
      if (!state.awaitingInitialManualClick) {
        $("mzAutoplayGate").hidden = false;
      }
    } else if (ev.data === YTState.ENDED) {
      state.isPlaying = false;
      restoreFadeVolume();
      unmuteAfterNativeSeek();
      setPlayPauseIcon(false);
      // Ignore stale ENDED events while transitioning to a newly requested video/track
      if (state.pendingTarget && !state.pendingTarget.armed) return;
      advanceToNext("video_ended");
    }
  }

  function onYtError(ev) {
    unmuteAfterNativeSeek();
    state.nativePlaylistSeekPending = null;
    if (!state.currentStream) return;
    if (state.previewStopAtSec !== null) {
      state.previewStopAtSec = null;
      restoreFadeVolume();
      showToast("試聽失敗，已停止自動切歌");
      return;
    }
    const failedVid = state.currentStream.video_id;
    state.failedVideoIds.add(failedVid);
    state.consecutiveErrors += 1;

    if (state.consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
      showToast(`播放器連續發生錯誤（代碼 ${ev.data}），已暫停自動略過`);
      return;
    }
    showToast(`此影片暫時無法嵌入播放（代碼 ${ev.data}），自動跳往下一場…`);
    advanceToNext("player_error");
  }

  function startPlaybackPolling() {
    stopPlaybackPolling();
    state.pollTimer = setInterval(pollPlaybackProgress, AUTO_SKIP_POLL_MS);
  }

  function stopPlaybackPolling() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  function pollPlaybackProgress() {
    if ((state.activeView !== "player" && !state.miniPlayerActive) || !state.ytPlayer || !state.currentStream) return;
    if (typeof state.ytPlayer.getCurrentTime !== "function") return;

    // Guard against stale player readings while YouTube is still switching videos
    if (typeof state.ytPlayer.getVideoData === "function") {
      const vdata = state.ytPlayer.getVideoData();
      if (vdata && vdata.video_id && vdata.video_id !== state.currentStream.video_id) {
        return;
      }
    }

    // Sync play/pause icon if YouTube player state drifted
    if (typeof state.ytPlayer.getPlayerState === "function" && window.YT && window.YT.PlayerState) {
      const ytPlaying = state.ytPlayer.getPlayerState() === window.YT.PlayerState.PLAYING;
      if (ytPlaying !== state.isPlaying) {
        state.isPlaying = ytPlaying;
        setPlayPauseIcon(ytPlaying);
      }
    }

    if (state.isPlaying && state.nativePlaylistSeekPending) {
      applyNativePlaylistSeekIfNeeded(state.ytPlayer);
    }

    const now = state.ytPlayer.getCurrentTime();
    if (!Number.isFinite(now)) return;

    if (
      state.isPlaying &&
      state.previewStopAtSec !== null &&
      Number.isFinite(state.previewStopAtSec) &&
      now >= state.previewStopAtSec
    ) {
      state.previewStopAtSec = null;
      restoreFadeVolume();
      try {
        state.ytPlayer.pauseVideo();
      } catch {}
      return;
    }

    const track = getCurrentTrack();
    const tracks = state.currentStream.tracks || [];
    const customOv = getCurrentCustomOverride(state.currentStream.video_id);
    const win =
      track || customOv
        ? computeTrackWindow(
            tracks,
            track ? track.track_index : -1,
            state.currentStream.duration_seconds,
            customOv
          )
        : null;

    const dispStart = customOv ? customOv.effectiveStartSeconds : track ? track.start_seconds : 0;
    const dispEnd = customOv
      ? customOv.effectiveEndSeconds
      : track
        ? track.end_seconds
        : null;

    if ((track || customOv) && win) {
      const endLabel = dispEnd !== null && dispEnd !== undefined ? formatTime(dispEnd) : "--:--";
      $("mzNpTime").textContent = `${formatTime(now)} / ${endLabel}`;
      const pCur = $("mzPocketTimeCur");
      const pEnd = $("mzPocketTimeEnd");
      const pFill = $("mzPocketBarFill");
      if (pCur && pEnd && pFill) {
        const elapsed = Math.max(0, now - dispStart);
        const total = dispEnd !== null && dispEnd !== undefined && dispEnd > dispStart
          ? dispEnd - dispStart
          : 0;
        pCur.textContent = formatTime(elapsed);
        pEnd.textContent = total > 0 ? formatTime(total) : "--:--";
        pFill.style.width = total > 0 ? `${Math.max(0, Math.min(100, (elapsed / total) * 100)).toFixed(1)}%` : "0%";
      }

      // Arm auto-skip only after playback has genuinely entered the requested track window
      if (state.pendingTarget && !state.pendingTarget.armed) {
        const inWindow =
          now >= Math.max(0, win.effectiveStart - 2) &&
          (win.hardEnd === null || now < win.hardEnd);
        if (inWindow && state.isPlaying) {
          state.pendingTarget.armed = true;
        } else {
          return;
        }
      }
    }

    if (Date.now() < state.autoSkipLockUntil) return;
    if (!state.isPlaying) return;

    // In Sync Radio mode, unified radio timeline / DJ controls track transitions & drift reconciliation
    if (state.playMode === "sync_radio") {
      if (root.HoloMusicRadio && typeof root.HoloMusicRadio.reconcileNow === "function") {
        root.HoloMusicRadio.reconcileNow(false);
      }
      return;
    }

    // A calibration preview must be able to cross the original end marker.
    if (state.previewStopAtSec !== null) return;

    // Warm up upcoming track queue + prefetch next stream JSON in background
    ensurePrefetchedNext();

    const canAutoSkip = Boolean(
      win &&
        win.hardEnd !== null &&
        ((customOv && customOv.effectiveEndSeconds !== null) || (track && track.auto_skip_eligible))
    );
    // Pure-music auto-skip (respecting custom playlist cut-point overrides)
    if (canAutoSkip) {
      if (now >= win.hardEnd) {
        restoreFadeVolume();
        advanceToNext("track_end_autoskip");
        return;
      }
      if (win.fadeStart !== null && win.hardEnd > win.fadeStart && now >= win.fadeStart) {
        if (!state.isFadingOut) {
          let baseVol = 100;
          if (typeof state.ytPlayer.getVolume === "function") {
            try {
              const v = state.ytPlayer.getVolume();
              if (Number.isFinite(v)) baseVol = v;
            } catch {}
          }
          if (baseVol > 0) {
            state.fadeBaseVolume = baseVol;
            state.isFadingOut = true;
          }
        }
        if (state.isFadingOut && typeof state.ytPlayer.setVolume === "function") {
          const ratio = Math.max(0, Math.min(1, (win.hardEnd - now) / (win.hardEnd - win.fadeStart)));
          try {
            state.ytPlayer.setVolume(Math.round(state.fadeBaseVolume * ratio));
          } catch {}
        }
      } else if (state.isFadingOut) {
        // User scrubbed backward out of the fade-out tail
        restoreFadeVolume();
      }
    } else if (state.isFadingOut) {
      restoreFadeVolume();
    }

    // If user manually scrubbed inside the same video to another track (outside custom_playlist), sync active highlight
    if (state.playMode === "custom_playlist") return;
    const matching = tracks.find((t) => {
      const tw = computeTrackWindow(tracks, t.track_index, state.currentStream.duration_seconds);
      return now >= tw.effectiveStart && (tw.hardEnd !== null ? now < tw.hardEnd : false);
    });
    if (matching && matching.track_index !== state.currentTrackIndex) {
      state.currentTrackIndex = matching.track_index;
      invalidatePrefetch();
      restoreFadeVolume();
      if (state.activeView === "player" || state.miniPlayerActive) {
        history.replaceState(
          { view: "player", videoId: state.currentStream.video_id, startSeconds: matching.start_seconds },
          "",
          buildTrackUrl(state.currentStream.video_id, matching.start_seconds)
        );
      }
      updateNowPlayingUI(state.currentStream, matching);
      recordRecentPlay(state.currentStream, matching);
    }
  }

  async function selectTrackInCurrentStream(track) {
    if (!state.currentStream || !track) return;
    state.currentTrackIndex = track.track_index;
    invalidatePrefetch();
    restoreFadeVolume();
    if (state.activeView === "player" || state.miniPlayerActive) {
      history.replaceState(
        { view: "player", videoId: state.currentStream.video_id, startSeconds: track.start_seconds },
        "",
        buildTrackUrl(state.currentStream.video_id, track.start_seconds)
      );
    }
    updateNowPlayingUI(state.currentStream, track);
    recordRecentPlay(state.currentStream, track);
    const win = computeTrackWindow(
      state.currentStream.tracks || [],
      track.track_index,
      state.currentStream.duration_seconds
    );
    await playVideoAt(state.currentStream.video_id, win.effectiveStart);
  }

  function computeNextTarget() {
    if (state.playMode === "custom_playlist" && state.playbackDriver) {
      const items = state.playbackDriver.getItems();
      const cur = state.playbackDriver.getCursor();
      if (cur + 1 < items.length) {
        const nxt = items[cur + 1];
        return {
          action: "play_playlist_item",
          playlistCursor: cur + 1,
          videoId: nxt.video_id,
          startSeconds: nxt.base_start_seconds,
          sameStream: Boolean(state.currentStream && state.currentStream.video_id === nxt.video_id),
        };
      }
      return { action: "stop", reason: "playlist_completed" };
    }
    if (state.playMode === "random_track" && state.filteredRandomPool && state.filteredRandomPool.length > 0) {
      return pickFromCandidatePool(state.filteredRandomPool, state.recentTrackKeys, state.failedVideoIds);
    }
    return pickNextTarget({
      streams: state.streams,
      currentStream: state.currentStream,
      currentTrackIndex: state.currentTrackIndex,
      playMode: state.playMode,
      recentVideoIds: state.recentVideoIds,
      recentTrackKeys: state.recentTrackKeys,
      failedVideoIds: state.failedVideoIds,
    });
  }

  function currentPrefetchKey() {
    if (!state.currentStream) return null;
    const poolLen = state.filteredRandomPool ? state.filteredRandomPool.length : 0;
    const plCur = state.playMode === "custom_playlist" ? state.activePlaylistCursor : -1;
    return `${state.currentStream.video_id}:${state.currentTrackIndex}:${state.playMode}:${poolLen}:${plCur}`;
  }

  function ensurePrefetchedNext() {
    if (orderOwner && localQueue()?.order !== "normal") return;
    const key = currentPrefetchKey();
    if (!key) return;
    if (
      state.prefetchedForKey === key &&
      state.prefetchedNext &&
      (!state.prefetchedNext.videoId || !state.failedVideoIds.has(state.prefetchedNext.videoId))
    ) {
      return;
    }
    const next = computeNextTarget();
    state.prefetchedForKey = key;
    state.prefetchedNext = next;
    if (next && (next.action === "play" || next.action === "play_playlist_item") && !next.sameStream && next.videoId) {
      loadStreamDetail(next.videoId).catch(() => {});
    }
  }

  function pickFromCandidatePool(pool, recentTrackKeys, failedVideoIds) {
    const failed = failedVideoIds || new Set();
    const valid = (pool || []).filter((c) => !failed.has(c.videoId));
    if (valid.length === 0) return { action: "stop", reason: "no_candidates" };
    if (valid.length === 1) {
      if (recentTrackKeys.length > 0 && recentTrackKeys[0] === valid[0].key) {
        return { action: "stop", reason: "single_candidate_exhausted" };
      }
      return { action: "play", videoId: valid[0].videoId, trackIndex: valid[0].trackIndex, startSeconds: valid[0].startSeconds, sameStream: false };
    }
    const recentSet = new Set(recentTrackKeys.slice(0, 12));
    let sub = valid.filter((c) => !recentSet.has(c.key));
    if (sub.length === 0) sub = valid.filter((c) => c.key !== recentTrackKeys[0]);
    if (sub.length === 0) sub = valid;
    const byMember = new Map();
    for (const item of sub) {
      if (!byMember.has(item.memberKey)) byMember.set(item.memberKey, []);
      byMember.get(item.memberKey).push(item);
    }
    const members = Array.from(byMember.keys());
    const chosenMember = members[Math.floor(Math.random() * members.length) % members.length];
    const memberTracks = byMember.get(chosenMember);
    const chosen = memberTracks[Math.floor(Math.random() * memberTracks.length) % memberTracks.length];
    return { action: "play", videoId: chosen.videoId, trackIndex: chosen.trackIndex, startSeconds: chosen.startSeconds, sameStream: false };
  }

  // Session-only order. Bind it to the current queue, never the synchronized radio.
  let orderOwner = null, orderMode = "normal";
  function localQueue() {
    const playlist = state.playMode === "custom_playlist" ? state.playbackDriver : null;
    const owner = playlist || state.currentStream;
    if (!owner || state.playMode === "sync_radio") return null;
    const rows = playlist ? playlist.getItems() : owner.tracks || [];
    const cursor = playlist ? playlist.getCursor() : rows.findIndex(t => t.track_index === state.currentTrackIndex);
    return {owner, playlist, rows, cursor, order: orderOwner === owner ? orderMode : "normal"};
  }
  function localNext(queue, automatic) {
    const {rows, cursor, order} = queue;
    if (!rows.length || cursor < 0) return -1;
    if (order === "one" && automatic) return cursor;
    if (order === "shuffle" && rows.length > 1)
      return (cursor + 1 + Math.floor(Math.random() * (rows.length - 1))) % rows.length;
    if (cursor + 1 < rows.length) return cursor + 1;
    return order === "all" || order === "shuffle" ? 0 : -1;
  }
  async function localSelect(queue, index) {
    const item = queue.rows[index];
    restoreFadeVolume();
    state.previewStopAtSec = null;
    state.autoSkipLockUntil = Date.now() + 1800;
    invalidatePrefetch();
    if (!queue.playlist) return selectTrackInCurrentStream(item);
    queue.playlist.selectIndex(index);
    state.activePlaylistCursor = index;
    await openPlayerRoute(item.video_id, item.base_start_seconds, false, {
      keepMini: state.miniPlayerActive, customOverride: queue.playlist.getCurrentOverride()
    });
  }
  const queueIds = new WeakMap();
  let queueNumber = 0;
  function transportSnapshot() {
    const q = localQueue(), player = state.ytPlayer;
    if (!q) return {code:state.playMode === "sync_radio" ? "radio_active" : "no_queue"};
    const videoId = player?.getVideoData?.()?.video_id;
    if (!queueIds.has(q.owner)) queueIds.set(q.owner, ++queueNumber);
    const items = q.rows.map((t,i)=>({position:i+1,videoId:t.video_id || state.currentStream.video_id,
      title:t.title || t.title_canonical, start:t.base_start_seconds ?? t.start_seconds,
      track:t.track_index, customStart:t.custom_start_seconds ?? null, customEnd:t.custom_end_seconds ?? null,
      precise:t.precise ?? null}));
    const current = items[q.cursor];
    const ready = !!current && videoId === current.videoId && state.currentStream?.video_id === videoId &&
      current.track === state.currentTrackIndex;
    const win = ready ? computeTrackWindow(state.currentStream.tracks, current.track,
      state.currentStream.duration_seconds, q.playlist?.getCurrentOverride()) : null;
    return {code:ready ? "ok" : "not_ready", queueId:queueIds.get(q.owner),
      targetStart:win?.effectiveStart, targetEnd:win?.hardEnd, items, position:q.cursor+1, videoId, mode:state.playMode,
      order:q.order, playerState:player?.getPlayerState?.() ?? null, seconds:player?.getCurrentTime?.() ?? null,
      preview:state.previewStopAtSec !== null, pending:!!state.pendingTarget && !state.pendingTarget.armed};
  }
  async function transportRun(action, value) {
    const q = localQueue();
    if (!q || !["order","pause","resume","select"].includes(action)) throw new Error("unavailable");
    if (action === "select" && (!Number.isInteger(value) || !q.rows[value-1])) throw new Error("invalid");
    if (action === "order" && !["one","normal","shuffle","all"].includes(value)) throw new Error("invalid");
    if (action !== "order" && labPreview) stopLabPreview();
    if (action === "order") {
      orderOwner = q.owner;
      orderMode = value;
      invalidatePrefetch();
    } else if (action === "pause") state.ytPlayer.pauseVideo();
    else if (action === "resume") state.ytPlayer.playVideo();
    else await localSelect(q, value - 1);
  }

  async function advanceToNext(reason) {
    if (state.previewStopAtSec !== null && (reason === "video_ended" || reason === "player_error")) {
      state.previewStopAtSec = null;
      restoreFadeVolume();
      return;
    }
    const q = localQueue();
    if (q && q.order !== "normal" && reason !== "player_error") {
      const idx = localNext(q, reason !== "manual_next");
      if (idx >= 0) return localSelect(q, idx);
    }
    if (state.playMode === "sync_radio" && root.HoloMusicRadio && root.HoloMusicRadio.isActive()) {
      if (reason === "manual_next") {
        await root.HoloMusicRadio.handleTransportStep(1);
      } else {
        await root.HoloMusicRadio.reconcileNow(true);
      }
      return;
    }
    restoreFadeVolume();
    state.autoSkipLockUntil = Date.now() + 1800;
    const key = currentPrefetchKey();
    let next = null;
    if (
      state.prefetchedForKey === key &&
      state.prefetchedNext &&
      (!state.prefetchedNext.videoId || !state.failedVideoIds.has(state.prefetchedNext.videoId))
    ) {
      next = state.prefetchedNext;
    } else {
      next = computeNextTarget();
    }
    invalidatePrefetch();

    if (next.action === "stop") {
      if (state.ytPlayer && typeof state.ytPlayer.pauseVideo === "function") {
        try {
          state.ytPlayer.pauseVideo();
        } catch {}
      }
      const msgMap = {
        stream_completed: T("stopStreamCompleted"),
        channel_end: T("stopChannelEnd"),
        site_end: T("stopSiteEnd"),
        single_candidate_exhausted: T("stopSingleExhausted"),
        no_candidates: T("stopNoCandidates"),
        playlist_completed: T("stopPlaylistCompleted"),
      };
      showToast(msgMap[next.reason] || T("stopStreamCompleted"));
      return;
    }

    if (next.action === "play_playlist_item" && state.playbackDriver) {
      const item = state.playbackDriver.selectIndex(next.playlistCursor);
      state.activePlaylistCursor = next.playlistCursor;
      if (item) {
        const ov = state.playbackDriver.getCurrentOverride();
        await openPlayerRoute(item.video_id, item.base_start_seconds, false, {
          keepMini: state.miniPlayerActive,
          customOverride: ov,
        });
        if (reason === "track_end_autoskip") {
          showToast(T("autoSkippedTo", { title: item.title || "" }));
        }
      }
      return;
    }

    if (next.sameStream && state.currentStream && next.videoId === state.currentStream.video_id) {
      const t = (state.currentStream.tracks || []).find((x) => x.track_index === next.trackIndex);
      if (t) {
        await selectTrackInCurrentStream(t);
        if (reason === "track_end_autoskip") {
          showToast(T("autoSkippedTo", { title: t.title_canonical }));
        }
      }
      return;
    }

    // Cross-stream transition (replaceState so history doesn't pile up on auto-advance)
    await openPlayerRoute(next.videoId, next.startSeconds, false, { keepMini: state.miniPlayerActive });
  }

  async function goToPreviousTrack() {
    if (state.playMode === "sync_radio" && root.HoloMusicRadio && root.HoloMusicRadio.isActive()) {
      await root.HoloMusicRadio.handleTransportStep(-1);
      return;
    }
    if (state.playMode === "custom_playlist" && state.playbackDriver) {
      const cur = state.playbackDriver.getCursor();
      const targetIdx = cur > 0 ? cur - 1 : 0;
      const item = state.playbackDriver.selectIndex(targetIdx);
      state.activePlaylistCursor = targetIdx;
      if (item) {
        await openPlayerRoute(item.video_id, item.base_start_seconds, false, {
          keepMini: state.miniPlayerActive,
          customOverride: state.playbackDriver.getCurrentOverride(),
        });
      }
      return;
    }
    if (!state.currentStream) return;
    const tracks = state.currentStream.tracks || [];
    const idx = tracks.findIndex((t) => t.track_index === state.currentTrackIndex);
    if (idx > 0) {
      await selectTrackInCurrentStream(tracks[idx - 1]);
    } else if (tracks[0]) {
      await selectTrackInCurrentStream(tracks[0]);
    }
  }

  /* ---- Player UI Rendering ---- */

  const vodChaptersLoader =
    typeof window !== "undefined" &&
    window.HoloViewerVodChapters &&
    typeof window.HoloViewerVodChapters.createLoader === "function"
      ? window.HoloViewerVodChapters.createLoader({
          baseUrl: String(
            window.HOLOVIEWER_CONFIG?.vodSubtitleStaticBase ||
              window.HOLOVIEWER_CONFIG?.vodSubtitleAvailability?.base ||
              ""
          ),
          indexPath: String(
            window.HOLOVIEWER_CONFIG?.vodSubtitleAvailability?.chaptersIndexPath ||
              "/data/chapters/index.json"
          ),
        })
      : null;

  async function enhanceStreamWithVodChapters(detail) {
    if (!vodChaptersLoader || !detail || !detail.video_id) return;
    const vid = detail.video_id;
    let vodCh = null;
    try {
      vodCh = await vodChaptersLoader.loadVideo(vid);
    } catch {
      return;
    }
    if (!vodCh || !state.currentStream || state.currentStream.video_id !== vid) return;
    const lang = (window.HoloDocchiMusicI18n && window.HoloDocchiMusicI18n.lang) || "zh";
    const ov = window.HoloViewerVodChapters.localizeOverview(vodCh, lang);
    if (ov) {
      $("mzDetailSummary").textContent = ov;
    }
    if (Array.isArray(vodCh.chapters) && vodCh.chapters.length > 0) {
      const upgradedTalks = vodCh.chapters.map((ch) => {
        const loc = window.HoloViewerVodChapters.localizeChapter(ch, lang);
        return {
          title_zh_tw: loc.title,
          summary_zh_tw: loc.summary,
          start_seconds: Math.max(0, Math.floor((Number(ch.start_ms) || 0) / 1000)),
          clips: [],
        };
      });
      renderTalkChapters({ ...detail, talk_chapters: upgradedTalks });
    }
  }

  function renderStreamDetail(detail) {
    $("mzDetailTypeBadge").textContent = detail.type_bucket === "3d_live" ? T("type3dLive") : T("typeKaraoke");
    $("mzDetailTypeBadge").className =
      "mz-badge" + (detail.type_bucket === "3d_live" ? " mz-badge-3d" : "");
    $("mzDetailDate").textContent = formatDate(detail.published_at);
    $("mzDetailChannel").textContent = resolveMemberDisplayName(state.memberIndex, detail.channel_name, detail.channel_id);
    $("mzDetailTitle").textContent = detail.title;
    $("mzDetailSummary").textContent = detail.stream_summary_zh_tw || T("noSummary");

    $("mzSetlistMeta").textContent = T("setlistMeta", {
      total: detail.track_count,
      playable: detail.playable_track_count,
    });

    renderSetlistItems(detail);
    renderTalkChapters(detail);
    void enhanceStreamWithVodChapters(detail);
    renderClips(detail);
  }

  function renderSetlistItems(detail) {
    const scroll = $("mzSetlistScroll");
    scroll.innerHTML = "";

    const modeBar = $("mzSetlistModeBar");
    const hasActivePl = Boolean(
      state.activePlaylist &&
        Array.isArray(state.activePlaylist.items) &&
        state.activePlaylist.items.length > 0
    );
    if (modeBar) {
      modeBar.hidden = !hasActivePl;
      const tabPl = $("mzSetlistTabPlaylist");
      const tabSt = $("mzSetlistTabStream");
      const tabChat = $("mzSetlistTabChat");
      const chatPanel = $("mzRadioChatPanel");
      const editPlBtn = $("mzSetlistEditPlBtn");
      const isRadio = state.playMode === "sync_radio";
      if (!isRadio && state.setlistPanelMode === "chat") {
        state.setlistPanelMode = "playlist";
      }
      const showChat = isRadio && state.setlistPanelMode === "chat";
      const showPlQueue = hasActivePl && isPlaylistDrivenMode() && state.setlistPanelMode !== "stream" && !showChat;
      const showStream = !showPlQueue && !showChat;
      if (tabPl) tabPl.classList.toggle("is-active", showPlQueue);
      if (tabSt) tabSt.classList.toggle("is-active", showStream);
      if (tabChat) {
        tabChat.hidden = !isRadio;
        tabChat.classList.toggle("is-active", showChat);
      }
      if (scroll) scroll.hidden = showChat;
      if (chatPanel) chatPanel.hidden = !showChat;
      if (root.HoloMusicRadio) {
        if (showChat && typeof root.HoloMusicRadio.onChatTabVisible === "function") {
          root.HoloMusicRadio.onChatTabVisible();
        } else if (!showChat && typeof root.HoloMusicRadio.onChatTabHidden === "function") {
          root.HoloMusicRadio.onChatTabHidden();
        }
      }
      if (editPlBtn) {
        editPlBtn.hidden = showChat || !(hasActivePl && state.activePlaylist.playlist && state.activePlaylist.playlist.is_owner);
      }

      if (showChat) {
        const headingEl = document.querySelector("#mzSetlistBlock [data-i18n='setlistHeading']");
        if (headingEl) {
          headingEl.textContent = (state.activeRadioRoom && state.activeRadioRoom.title) || "電台聊天室";
        }
        $("mzSetlistMeta").textContent = "即時聊天室 · 不留存紀錄";
        return;
      }

      if (showPlQueue) {
        const pl = state.activePlaylist.playlist;
        const plItems = state.activePlaylist.items;
        const headingEl = document.querySelector("#mzSetlistBlock [data-i18n='setlistHeading']");
        if (headingEl) headingEl.textContent = pl.title;
        $("mzSetlistMeta").textContent = `${plItems.length} 首 · ${state.playMode === "sync_radio" ? T("miniModeSyncRadio") : T("miniModeCustomPlaylist")}`;

        plItems.forEach((it, idx) => {
          const btn = document.createElement("div");
          btn.className = "mz-setlist-item" + (idx === state.activePlaylistCursor ? " is-active" : "");
          btn.dataset.playlistCursor = String(idx);
          makeSelectableClickable(btn, () => {
            if (state.playMode === "sync_radio" && root.HoloMusicRadio && root.HoloMusicRadio.isActive()) {
              root.HoloMusicRadio.handleQueueSelect(idx);
              return;
            }
            if (state.playbackDriver) {
              state.playbackDriver.selectIndex(idx);
              state.activePlaylistCursor = idx;
              openPlayerRoute(it.video_id, it.base_start_seconds, false, {
                keepMini: state.miniPlayerActive,
                customOverride: state.playbackDriver.getCurrentOverride(),
              });
            }
          });

          const num = document.createElement("span");
          num.className = "mz-setlist-num";
          num.textContent = String(idx + 1);

          const mid = document.createElement("div");
          const title = document.createElement("div");
          title.className = "mz-setlist-title";
          title.textContent = it.title || "未命名歌曲";
          mid.appendChild(title);

          const subParts = [];
          const cleanSingers = dedupeStrings(it.singers || []);
          if (cleanSingers.length > 0) subParts.push(cleanSingers.join("、"));
          else if (it.channel_name) subParts.push(it.channel_name);
          if (it.is_custom_start || it.is_custom_end) subParts.push(T("plTrimActiveBadge"));
          if (subParts.length) {
            const sub = document.createElement("div");
            sub.className = "mz-setlist-sub";
            sub.textContent = subParts.join(" · ");
            mid.appendChild(sub);
          }

          const ts = document.createElement("div");
          ts.className = "mz-setlist-ts";
          const durSec =
            Number(it.duration_seconds) > 0
              ? Number(it.duration_seconds)
              : it.effective_end_seconds != null && it.effective_end_seconds > it.effective_start_seconds
                ? it.effective_end_seconds - it.effective_start_seconds
                : null;
          ts.textContent = durSec ? formatTime(durSec) : "--:--";
          ts.title = "歌曲長度";

          btn.append(num, mid, ts);
          scroll.appendChild(btn);
        });
        return;
      }
    }

    const headingEl = document.querySelector("#mzSetlistBlock [data-i18n='setlistHeading']");
    if (headingEl) headingEl.textContent = T("setlistHeading");
    const setlistMetaEl = $("mzSetlistMeta");
    setlistMetaEl.replaceChildren();
    setlistMetaEl.appendChild(
      document.createTextNode(
        T("setlistMeta", {
          total: detail.track_count,
          playable: detail.playable_track_count,
        })
      )
    );
    if (
      Array.isArray(detail.tracks) &&
      detail.tracks.length > 0 &&
      root.HoloMusicPlaylists &&
      typeof root.HoloMusicPlaylists.createBulkAddStreamButton === "function"
    ) {
      const detailHostName = resolveMemberDisplayName(state.memberIndex, detail.channel_name, detail.channel_id);
      const bulkTracks = detail.tracks.map((t) => ({
        video_id: detail.video_id,
        track_index: t.track_index,
        song_id: t.song_id || "",
        base_start_seconds: t.start_seconds,
        base_end_seconds: t.end_seconds !== undefined ? t.end_seconds : null,
        title: t.title_canonical,
        original_artist: t.original_artist || "",
        channel_id: detail.channel_id || "",
        channel_name: detailHostName,
        singers: (t.singers || []).map((sg) => resolveMemberDisplayName(state.memberIndex, sg, null)),
      }));
      const wrap = document.createElement("span");
      wrap.className = "mz-setlist-bulk-wrap";
      wrap.appendChild(
        root.HoloMusicPlaylists.createBulkAddStreamButton({
          title: detail.title,
          channelName: detailHostName,
          tracks: bulkTracks,
        })
      );
      setlistMetaEl.appendChild(wrap);
    }

    for (const t of detail.tracks || []) {
      const btn = document.createElement("div");
      btn.className = "mz-setlist-item" + (t.track_index === state.currentTrackIndex ? " is-active" : "");
      btn.dataset.trackIndex = String(t.track_index);
      makeSelectableClickable(btn, () => selectTrackInCurrentStream(t));

      const num = document.createElement("span");
      num.className = "mz-setlist-num";
      num.textContent = String(t.track_index);

      const mid = document.createElement("div");
      const title = document.createElement("div");
      title.className = "mz-setlist-title";
      title.textContent = t.title_canonical;
      mid.appendChild(title);

      const subParts = [];
      if (t.original_artist) subParts.push(t.original_artist);
      const setlistHostName = resolveMemberDisplayName(state.memberIndex, detail.channel_name, detail.channel_id);
      const resolvedTrackSingers = (t.singers || []).map((sg) =>
        resolveMemberDisplayName(state.memberIndex, sg, null)
      );
      const isSoloTrackHost =
        resolvedTrackSingers.length === 1 &&
        normalizeText(resolvedTrackSingers[0]) === normalizeText(setlistHostName);
      if (resolvedTrackSingers.length > 0 && !isSoloTrackHost) {
        subParts.push(T("sungBy", { singers: resolvedTrackSingers.join("、") }));
      }
      if (t.version_note) subParts.push(t.version_note);
      if (subParts.length) {
        const sub = document.createElement("div");
        sub.className = "mz-setlist-sub";
        sub.textContent = subParts.join(" · ");
        mid.appendChild(sub);
      }
      if (!t.auto_skip_eligible) {
        const warn = document.createElement("span");
        warn.className = "mz-setlist-warn";
        warn.textContent = T("noAutoSkipWarn");
        mid.appendChild(warn);
      }

      const ts = document.createElement("div");
      ts.className = "mz-setlist-ts";
      ts.textContent = formatTime(t.start_seconds);

      btn.append(num, mid, ts);
      if (root.HoloMusicPlaylists && typeof root.HoloMusicPlaylists.createAddTrackButton === "function") {
        btn.appendChild(
          root.HoloMusicPlaylists.createAddTrackButton({
            video_id: detail.video_id,
            track_index: t.track_index,
            song_id: t.song_id || "",
            base_start_seconds: t.start_seconds,
            base_end_seconds: t.end_seconds !== undefined ? t.end_seconds : null,
            title: t.title_canonical,
            original_artist: t.original_artist || "",
            channel_id: detail.channel_id || "",
            channel_name: setlistHostName,
            singers: resolvedTrackSingers,
          })
        );
      }
      scroll.appendChild(btn);
    }
  }

  function renderTalkChapters(detail) {
    const list = $("mzTalkList");
    list.innerHTML = "";
    const talks = detail.talk_chapters || [];
    const hasTalkClips = talks.some((c) => (c.clips || []).length > 0);
    $("mzTalkClipFilterWrap").hidden = !hasTalkClips;

    const filtered = state.talkClipOnly ? talks.filter((c) => (c.clips || []).length > 0) : talks;
    if (!filtered.length) {
      const p = document.createElement("p");
      p.className = "mz-card-hint";
      p.textContent = T("talksEmpty");
      list.appendChild(p);
      return;
    }

    for (const ch of filtered) {
      const det = document.createElement("details");
      det.className = "mz-talk-item";

      const sum = document.createElement("summary");
      sum.className = "mz-talk-summary-row";

      const left = document.createElement("span");
      left.className = "mz-talk-left";
      left.textContent = `▸ ${ch.title_zh_tw || "雜談片段"}`;

      const ytLink = document.createElement("a");
      ytLink.className = "mz-talk-yt-link";
      ytLink.href = `https://www.youtube.com/watch?v=${encodeURIComponent(detail.video_id)}&t=${ch.start_seconds}s`;
      ytLink.target = "_blank";
      ytLink.rel = "noopener noreferrer";
      ytLink.textContent = `${formatTime(ch.start_seconds)} ↗`;
      ytLink.onclick = (e) => e.stopPropagation();

      sum.append(left, ytLink);

      const body = document.createElement("div");
      body.className = "mz-talk-body";
      body.textContent = ch.summary_zh_tw || "（無摘要）";

      det.append(sum, body);
      list.appendChild(det);
    }
  }

  function renderClips(detail) {
    const list = $("mzClipList");
    list.innerHTML = "";
    const allClips = [
      ...(detail.tracks || []).flatMap((t) =>
        (t.clips || []).map((c) => ({ ...c, _context: `#${t.track_index} ${t.title_canonical}`, _attached: true }))
      ),
      ...(detail.talk_chapters || []).flatMap((ch) =>
        (ch.clips || []).map((c) => ({ ...c, _context: `雜談：${ch.title_zh_tw}`, _attached: true }))
      ),
      ...(detail.clips || []).map((c) => ({ ...c, _context: "整場剪片", _attached: false })),
    ];

    const clipsBlock = $("mzClipsBlock");
    const mobileClipsTab = document.querySelector('[data-mobile-panel="clips"]');
    if (!allClips.length) {
      if (clipsBlock) clipsBlock.hidden = true;
      if (mobileClipsTab) mobileClipsTab.hidden = true;
      if (state.mobilePanel === "clips") {
        state.mobilePanel = "setlist";
        const pv = $("mzPlayerView");
        if (pv) pv.dataset.mobilePanel = "setlist";
        document.querySelectorAll("[data-mobile-panel]").forEach((b) => {
          const act = b.dataset.mobilePanel === "setlist";
          b.classList.toggle("active", act);
          b.setAttribute("aria-selected", String(act));
        });
      }
      return;
    }
    if (clipsBlock) clipsBlock.hidden = false;
    if (mobileClipsTab) mobileClipsTab.hidden = false;

    for (const clip of allClips) {
      const a = document.createElement("a");
      a.className = "mz-clip-item";
      a.href = `https://www.youtube.com/watch?v=${encodeURIComponent(clip.clip_video_id)}`;
      a.target = "_blank";
      a.rel = "noopener noreferrer";

      const thumb = document.createElement("div");
      thumb.className = "mz-clip-thumb";
      const img = document.createElement("img");
      img.src = `https://i.ytimg.com/vi/${encodeURIComponent(clip.clip_video_id)}/mqdefault.jpg`;
      img.alt = "";
      img.loading = "lazy";
      thumb.appendChild(img);
      if (clip.duration_seconds) {
        const dur = document.createElement("span");
        dur.className = "mz-clip-dur";
        dur.textContent = formatTime(clip.duration_seconds);
        thumb.appendChild(dur);
      }

      const body = document.createElement("div");
      body.className = "mz-clip-body";
      const title = document.createElement("div");
      title.className = "mz-clip-title";
      title.textContent = clip.title || clip.clip_video_id;

      const meta = document.createElement("div");
      meta.className = "mz-clip-meta";
      if (clip.channel_name) {
        const ch = document.createElement("span");
        ch.className = "mz-clip-channel";
        ch.textContent = clip.channel_name;
        meta.appendChild(ch);
      }
      if (clip._attached) {
        const tag = document.createElement("span");
        tag.className = "mz-clip-tag is-attached";
        tag.textContent = clip._context;
        meta.appendChild(tag);
      }

      body.append(title, meta);
      a.append(thumb, body);
      list.appendChild(a);
    }
  }

  function updateNowPlayingUI(detail, track) {
    const detailHostDisplay = resolveMemberDisplayName(state.memberIndex, detail.channel_name, detail.channel_id);
    if (!track) {
      $("mzNpIndex").textContent = "-";
      $("mzNpSongTitle").textContent = detail.title;
      $("mzNpSubline").textContent = detailHostDisplay;
      return;
    }

    const plItem = getActivePlaylistItem();
    if (plItem && state.activePlaylist && plItem.video_id === detail.video_id) {
      $("mzNpIndex").textContent = `#${state.activePlaylistCursor + 1} / ${state.activePlaylist.items.length}`;
      $("mzNpSongTitle").textContent = plItem.title || track.title_canonical;
    } else {
      $("mzNpIndex").textContent = `#${track.track_index} / ${detail.track_count}`;
      $("mzNpSongTitle").textContent = track.title_canonical;
    }

    const subParts = [];
    if (track.original_artist) subParts.push(T("originalArtist", { artist: track.original_artist }));
    if (track.singers && track.singers.length > 0) {
      subParts.push(
        T("sungBy", {
          singers: track.singers.map((sg) => resolveMemberDisplayName(state.memberIndex, sg, null)).join("、"),
        })
      );
    } else {
      subParts.push(detailHostDisplay);
    }
    if (track.version_note) subParts.push(track.version_note);
    $("mzNpSubline").textContent = subParts.join(" · ");

    const customOv = getCurrentCustomOverride(detail.video_id);
    const badge = $("mzNpAutoSkipBadge");
    const hasCustomSkip = Boolean(customOv && customOv.effectiveEndSeconds !== null);
    if (hasCustomSkip || track.auto_skip_eligible) {
      badge.textContent =
        customOv && (customOv.customStartSeconds !== null || customOv.customEndSeconds !== null)
          ? `${T("autoSkipActive")} · ${T("plTrimActiveBadge")}`
          : T("autoSkipActive");
      badge.className = "mz-badge mz-badge-soft";
    } else {
      badge.textContent = T("autoSkipManual");
      badge.className = "mz-badge mz-badge-warn";
    }

    const dispStart = customOv ? customOv.effectiveStartSeconds : track.start_seconds;
    const dispEnd = customOv ? customOv.effectiveEndSeconds : track.end_seconds;
    const endLabel = dispEnd !== null && dispEnd !== undefined ? formatTime(dispEnd) : "--:--";
    $("mzNpTime").textContent = `${formatTime(dispStart)} / ${endLabel}`;
    document.title = `${track.title_canonical} · ${detailHostDisplay} · HoloDocchi Music`;
    syncPocketMeta(detail, track);

    // Update setlist active highlight & auto-follow if user hasn't manually scrolled away
    const scroll = $("mzSetlistScroll");
    let activeEl = null;
    for (const item of scroll.querySelectorAll(".mz-setlist-item")) {
      const isAct =
        item.dataset.playlistCursor !== undefined
          ? Number(item.dataset.playlistCursor) === state.activePlaylistCursor
          : Number(item.dataset.trackIndex) === track.track_index;
      item.classList.toggle("is-active", isAct);
      if (isAct) activeEl = item;
    }
    if (activeEl && !state.setlistUserScrolled) {
      activeEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  /* ---- Event Wiring ---- */

  function wireEvents() {
    $("mzBrandLink").onclick = (e) => {
      e.preventDefault();
      const wasPlayer = state.activeView === "player";
      const prevTab = state.viewTab;
      state.viewTab = "streams";
      document.querySelectorAll("[data-view-tab]").forEach((b) => {
        const active = b.dataset.viewTab === "streams";
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      if (wasPlayer) {
        openBrowseRoute(true, { minimize: true });
      } else {
        if (prevTab !== "streams") {
          syncBrowseUrl(true);
        }
        renderBrowseResults();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    };
    const themeBtn = $("mzThemeToggle");
    if (themeBtn) {
      const isDarkNow = () => {
        const dt = document.documentElement.dataset.theme;
        if (dt === "dark") return true;
        if (dt === "light") return false;
        return Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
      };
      const syncThemeBtnLabel = () => {
        const lbl = isDarkNow() ? T("themeToLight") : T("themeToDark");
        themeBtn.setAttribute("aria-label", lbl);
        themeBtn.title = lbl;
      };
      syncThemeBtnLabel();
      themeBtn.onclick = () => {
        const next = isDarkNow() ? "light" : "dark";
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem("holodocchi.music.theme", next);
        } catch (_) {}
        syncThemeBtnLabel();
        if (typeof window.__holoSyncMusicThemeChrome === "function") {
          window.__holoSyncMusicThemeChrome();
        }
      };
    }
    $("mzBackToBrowse").onclick = () => openBrowseRoute(true, { minimize: true });
    $("mzMinimizeBtn").onclick = () => openBrowseRoute(true, { minimize: true });
    let pocketWakeLock = null;
    async function requestPocketWakeLock() {
      try {
        if (navigator.wakeLock && typeof navigator.wakeLock.request === "function") {
          pocketWakeLock = await navigator.wakeLock.request("screen");
          pocketWakeLock.addEventListener("release", () => {
            pocketWakeLock = null;
          });
        }
      } catch (_) {}
    }
    function releasePocketWakeLock() {
      try {
        if (pocketWakeLock) {
          pocketWakeLock.release();
          pocketWakeLock = null;
        }
      } catch (_) {}
    }
    let pocketPrevThemeColor = null;
    function setPocketThemeColor(active) {
      let meta = document.querySelector('meta[name="theme-color"]');
      if (active) {
        if (!meta) {
          meta = document.createElement("meta");
          meta.name = "theme-color";
          meta.dataset.mzTemp = "1";
          document.head.appendChild(meta);
        } else if (pocketPrevThemeColor === null && !meta.dataset.mzTemp) {
          pocketPrevThemeColor = meta.getAttribute("content") || "";
        }
        meta.setAttribute("content", "#000000");
      } else if (meta) {
        if (meta.dataset.mzTemp === "1") {
          meta.remove();
        } else if (pocketPrevThemeColor !== null) {
          meta.setAttribute("content", pocketPrevThemeColor);
          pocketPrevThemeColor = null;
        }
        if (typeof window.__holoSyncMusicThemeChrome === "function") {
          window.__holoSyncMusicThemeChrome();
        }
      }
    }
    function openPocketMode() {
      const ov = $("mzPocketOverlay");
      if (!ov) return;
      syncPocketMeta(state.currentStream, getCurrentTrack());
      updateMiniModeUI();
      setPlayPauseIcon(state.isPlaying);
      document.documentElement.classList.add("has-pocket-overlay");
      document.body.classList.add("has-pocket-overlay");
      setPocketThemeColor(true);
      ov.hidden = false;
      requestPocketWakeLock();
    }
    function closePocketMode() {
      const ov = $("mzPocketOverlay");
      if (!ov) return;
      document.documentElement.classList.remove("has-pocket-overlay");
      document.body.classList.remove("has-pocket-overlay");
      setPocketThemeColor(false);
      ov.hidden = true;
      releasePocketWakeLock();
    }
    if ($("mzPocketModeBtn")) $("mzPocketModeBtn").onclick = openPocketMode;
    if ($("mzPocketCloseBtn")) $("mzPocketCloseBtn").onclick = closePocketMode;
    if ($("mzPocketOverlay")) {
      $("mzPocketOverlay").addEventListener("click", (e) => {
        if (e.target === $("mzPocketOverlay")) closePocketMode();
      });
    }
    if ($("mzPocketPrevBtn")) $("mzPocketPrevBtn").onclick = () => $("mzPrevBtn").click();
    if ($("mzPocketPlayPauseBtn")) $("mzPocketPlayPauseBtn").onclick = () => $("mzPlayPauseBtn").click();
    if ($("mzPocketNextBtn")) $("mzPocketNextBtn").onclick = () => $("mzNextBtn").click();
    if ($("mzPocketShuffleBtn")) $("mzPocketShuffleBtn").onclick = () => $("mzMiniShuffleBtn").click();
    if ($("mzPocketRepeatBtn")) $("mzPocketRepeatBtn").onclick = () => $("mzMiniRepeatBtn").click();
    document.addEventListener("keydown", (e) => {
      const ov = $("mzPocketOverlay");
      if (e.key === "Escape" && ov && !ov.hidden) closePocketMode();
    });
    document.addEventListener("visibilitychange", () => {
      const ov = $("mzPocketOverlay");
      if (document.visibilityState === "visible" && ov && !ov.hidden) {
        requestPocketWakeLock();
      }
    });
    $("mzMiniExpandBtn").onclick = expandMiniPlayer;
    $("mzMiniCloseBtn").onclick = closeMiniPlayer;
    const miniSetlistBtn = $("mzMiniSetlistBtn");
    if (miniSetlistBtn) {
      miniSetlistBtn.onclick = () => {
        const pv = $("mzPlayerView");
        if (!pv || !state.miniPlayerActive) return;
        const open = pv.classList.toggle("has-mini-setlist");
        miniSetlistBtn.classList.toggle("is-active", open);
        miniSetlistBtn.setAttribute("aria-expanded", String(open));
        if (open) {
          if (pv.style.top) {
            const rect = pv.getBoundingClientRect();
            const maxTop = Math.max(8, window.innerHeight - rect.height - 8);
            if (rect.top > maxTop) pv.style.top = `${maxTop}px`;
          }
          const activeEl = $("mzSetlistScroll") && $("mzSetlistScroll").querySelector(".mz-setlist-item.is-active");
          if (activeEl) activeEl.scrollIntoView({ block: "center" });
        }
      };
    }

    // Mini-player free drag-to-move (desktop: drag from top grip bar or anywhere on now-playing card)
    const dragHandles = [document.querySelector(".mz-mini-drag-bar"), document.querySelector(".mz-now-playing")].filter(Boolean);
    const npMeta = document.querySelector(".mz-np-meta");
    let miniDragged = false;
    const onMiniPointerDown = (e) => {
      if (!state.miniPlayerActive || window.innerWidth <= 900) return;
      if (e.button !== 0 || e.target.closest("button, select, a, input")) return;
      const pv = $("mzPlayerView");
      if (!pv) return;
      e.preventDefault();
      miniDragged = false;
      const rect = pv.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const origLeft = rect.left;
      const origTop = rect.top;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!miniDragged && Math.hypot(dx, dy) > 4) {
          miniDragged = true;
          pv.classList.add("is-dragging");
          pv.style.right = "auto";
          pv.style.bottom = "auto";
        }
        if (!miniDragged) return;
        const maxLeft = Math.max(8, window.innerWidth - pv.offsetWidth - 8);
        const maxTop = Math.max(8, window.innerHeight - pv.offsetHeight - 8);
        const nextLeft = Math.max(8, Math.min(maxLeft, origLeft + dx));
        const nextTop = Math.max(8, Math.min(maxTop, origTop + dy));
        pv.style.left = `${nextLeft}px`;
        pv.style.top = `${nextTop}px`;
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        pv.classList.remove("is-dragging");
        if (miniDragged) {
          setTimeout(() => {
            miniDragged = false;
          }, 80);
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    };
    dragHandles.forEach((h) => h.addEventListener("pointerdown", onMiniPointerDown));

    // Mini-player setlist bottom-edge height resize (desktop)
    const resizeHandle = $("mzMiniResizeHandle");
    if (resizeHandle) {
      resizeHandle.addEventListener("pointerdown", (e) => {
        if (!state.miniPlayerActive || window.innerWidth <= 900 || e.button !== 0) return;
        const pv = $("mzPlayerView");
        const aside = $("mzSetlistBlock");
        if (!pv || !aside) return;
        e.preventDefault();
        e.stopPropagation();
        pv.classList.add("is-dragging");
        const startY = e.clientY;
        const startH = aside.getBoundingClientRect().height;
        const minH = 120;
        const maxH = Math.max(200, Math.floor(window.innerHeight * 0.65));

        const onMove = (ev) => {
          const nextH = Math.max(minH, Math.min(maxH, Math.round(startH + (ev.clientY - startY))));
          aside.style.height = `${nextH}px`;
          aside.style.maxHeight = `${nextH}px`;
        };
        const onUp = () => {
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          pv.classList.remove("is-dragging");
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
      });
    }
    if (npMeta) {
      npMeta.addEventListener("click", () => {
        if (state.miniPlayerActive && !miniDragged) expandMiniPlayer();
      });
    }

    const searchInput = $("mzSearchInput");
    const clearBtn = $("mzSearchClear");
    let searchDebounceTimer = null;
    searchInput.addEventListener("input", () => {
      state.query = searchInput.value;
      clearBtn.hidden = !state.query;
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        renderBrowseResults();
      }, 120);
    });
    clearBtn.onclick = () => {
      clearTimeout(searchDebounceTimer);
      state.query = "";
      searchInput.value = "";
      clearBtn.hidden = true;
      renderBrowseResults();
      searchInput.focus();
    };

    document.querySelectorAll("[data-view-tab]").forEach((btn) => {
      btn.onclick = () => {
        const nextTab = btn.dataset.viewTab;
        const changed = state.viewTab !== nextTab;
        state.viewTab = nextTab;
        document.querySelectorAll("[data-view-tab]").forEach((b) => {
          const active = b.dataset.viewTab === state.viewTab;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        if (changed) syncBrowseUrl(true);
        renderBrowseResults();
      };
    });

    document.querySelectorAll("[data-type-filter]").forEach((btn) => {
      btn.onclick = () => {
        const key = btn.dataset.typeFilter;
        if (state.selectedTypes.has(key)) state.selectedTypes.delete(key);
        else state.selectedTypes.add(key);
        document.querySelectorAll("[data-type-filter]").forEach((b) => {
          const active = state.selectedTypes.has(b.dataset.typeFilter);
          b.classList.toggle("active", active);
          b.setAttribute("aria-pressed", String(active));
        });
        renderBrowseResults();
      };
    });

    $("mzSortSelect").addEventListener("change", (e) => {
      state.sortBy = e.target.value;
      renderBrowseResults();
    });

    $("mzResetFilters").onclick = () => {
      state.query = "";
      state.selectedTypes.clear();
      state.selectedMembers = [];
      state.memberMode = "or";
      state.memberDrawerOpen = false;
      state.memberQuickQuery = "";
      state.memberGroupFilter = "all";
      searchInput.value = "";
      const mq = $("mzMemberQuickFilter");
      if (mq) mq.value = "";
      clearBtn.hidden = true;
      document.querySelectorAll("[data-type-filter]").forEach((b) => {
        b.classList.remove("active");
        b.setAttribute("aria-pressed", "false");
      });
      renderMemberChips();
      renderBrowseResults();
    };

    $("mzMemberDrawerToggle").onclick = () => {
      state.memberDrawerOpen = !state.memberDrawerOpen;
      updateMemberTriggerUI();
      if (state.memberDrawerOpen && window.innerWidth > 900) {
        const mq = $("mzMemberQuickFilter");
        if (mq) mq.focus();
      }
    };
    $("mzMemberDrawerDone").onclick = () => {
      state.memberDrawerOpen = false;
      updateMemberTriggerUI();
    };
    $("mzMemberClearBtn").onclick = () => {
      state.selectedMembers = [];
      state.memberMode = "or";
      renderMemberChips();
      renderBrowseResults();
    };
    document.querySelectorAll("[data-member-mode]").forEach((btn) => {
      btn.onclick = () => {
        state.memberMode = btn.dataset.memberMode === "and" ? "and" : "or";
        updateMemberTriggerUI();
        renderBrowseResults();
      };
    });
    $("mzMemberQuickFilter").addEventListener("input", (e) => {
      state.memberQuickQuery = e.target.value;
      renderMemberChips();
    });

    $("mzRecentClear").onclick = clearRecentHistory;

    $("mzQuickRandomStream").onclick = () => {
      state.filteredRandomPool = null;
      savePlayMode("random_stream");
      $("mzPlayModeSelect").value = "random_stream";
      const pick = pickRandomStream(state.streams, null, state.recentVideoIds, Math.random);
      if (pick.action === "play") {
        openPlayerRoute(pick.videoId, pick.startSeconds, true);
      } else {
        showToast("目前沒有可隨機播放的歌回");
      }
    };

    $("mzQuickRandomTrack").onclick = () => {
      state.filteredRandomPool = null;
      savePlayMode("random_track");
      $("mzPlayModeSelect").value = "random_track";
      const pick = pickRandomTrack(state.streams, state.recentTrackKeys, Math.random);
      if (pick.action === "play") {
        openPlayerRoute(pick.videoId, pick.startSeconds, true);
      } else {
        showToast("目前沒有可隨機播放的曲目");
      }
    };

    const shareFilterBtn = $("mzShareFilterBtn");
    if (shareFilterBtn) {
      shareFilterBtn.onclick = async () => {
        const url = `${location.origin}${currentBrowseUrl()}`;
        const streamCount = shareFilterBtn.dataset.streamCount || "0";
        const songCount = shareFilterBtn.dataset.songCount || "0";
        const memberLabels = state.selectedMembers.map((m) => m.label).join(state.memberMode === "and" ? " × " : "・");
        const q = state.query.trim();
        const activeType = effectiveTypeFilter();
        const typeLbl = activeType === "3d_live" ? "3Dライブ" : activeType === "karaoke" ? "歌枠" : "歌枠セトリ";
        let head = "";
        if (memberLabels && q) head = `${memberLabels}「${q}」${typeLbl}`;
        else if (memberLabels) head = `${memberLabels} ${typeLbl}まとめ`;
        else if (q) head = `「${q}」ホロライブ歌枠まとめ`;
        else head = `ホロライブ ${typeLbl}まとめ`;
        const text = `♪ ${head}（${streamCount}配信・${songCount}曲） #ホロライブ #歌枠`;
        const isCoarsePointer =
          typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
        if (isCoarsePointer && typeof navigator.share === "function") {
          try {
            await navigator.share({ title: `${head}｜HoloDocchi Music`, text, url });
            return;
          } catch (err) {
            if (err && err.name === "AbortError") return;
          }
        }
        const intentUrl = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
        window.open(intentUrl, "_blank", "noopener,noreferrer");
      };
    }

    $("mzRandomFilteredBtn").onclick = () => {
      const pool = state.lastSearchCandidates || [];
      if (!pool.length) {
        showToast("目前搜尋結果沒有可自動連播的曲目");
        return;
      }
      state.filteredRandomPool = pool.slice();
      savePlayMode("random_track");
      $("mzPlayModeSelect").value = "random_track";
      const pick = pickFromCandidatePool(state.filteredRandomPool, state.recentTrackKeys, state.failedVideoIds);
      if (pick.action === "play") {
        showToast(T("startFilteredRandom", { count: pool.length }));
        openPlayerRoute(pick.videoId, pick.startSeconds, true);
      }
    };

    // Player controls
    $("mzPrevBtn").onclick = goToPreviousTrack;
    $("mzNextBtn").onclick = () => advanceToNext("manual_next");
    $("mzPlayPauseBtn").onclick = () => {
      if (!state.ytPlayer) return;
      const willPause = Boolean(state.isPlaying);
      try {
        if (willPause) state.ytPlayer.pauseVideo();
        else state.ytPlayer.playVideo();
      } catch {}
      if (state.playMode === "sync_radio" && root.HoloMusicRadio && root.HoloMusicRadio.isActive()) {
        root.HoloMusicRadio.notifyUserToggledPause(willPause);
      }
    };
    $("mzAutoplayResume").onclick = () => {
      $("mzAutoplayGate").hidden = true;
      if (state.ytPlayer && typeof state.ytPlayer.playVideo === "function") {
        try {
          state.ytPlayer.playVideo();
        } catch {}
      }
      if (state.playMode === "sync_radio" && root.HoloMusicRadio && root.HoloMusicRadio.isActive()) {
        root.HoloMusicRadio.reconcileNow(true);
      }
    };

    const modeSelect = $("mzPlayModeSelect");
    modeSelect.value = state.playMode;
    updateMiniModeUI();
    modeSelect.addEventListener("change", (e) => {
      if (e.target.value === "sync_radio" && (!state.activeRadioRoom || !root.HoloMusicRadio || !root.HoloMusicRadio.isActive())) {
        e.target.value = state.playMode;
        switchToRadioTab();
        showToast("請從「同步電台」大廳選擇或開設一間電台開始收聽");
        return;
      }
      if (e.target.value === "custom_playlist" && (!state.activePlaylist || !state.activePlaylist.items.length)) {
        e.target.value = state.playMode;
        switchToPlaylistsTab();
        showToast("請先從「我的歌單」選擇一張歌單開始連播");
        return;
      }
      if (state.playMode === "sync_radio" && e.target.value !== "sync_radio" && root.HoloMusicRadio && root.HoloMusicRadio.isActive()) {
        root.HoloMusicRadio.leaveRadioRoom({ silent: true });
      }
      if (e.target.value !== "random_track") state.filteredRandomPool = null;
      if (e.target.value === "custom_playlist") state.setlistPanelMode = "playlist";
      savePlayMode(e.target.value);
      if (state.currentStream) renderSetlistItems(state.currentStream);
      showToast(T("modeSwitched", { mode: e.target.options[e.target.selectedIndex].text }));
    });

    const miniShuffleBtn = $("mzMiniShuffleBtn");
    if (miniShuffleBtn) {
      miniShuffleBtn.onclick = () => {
        const nextMode =
          state.playMode === "random_track"
            ? "random_stream"
            : state.playMode === "random_stream"
            ? "site_newest"
            : "random_track";
        if (nextMode !== "random_track") state.filteredRandomPool = null;
        savePlayMode(nextMode);
        modeSelect.value = nextMode;
        const caption = $("mzMiniModeCaption");
        showToast(T("modeSwitched", { mode: caption ? caption.textContent : nextMode }));
      };
    }

    const miniRepeatBtn = $("mzMiniRepeatBtn");
    if (miniRepeatBtn) {
      miniRepeatBtn.onclick = () => {
        const seqCycle = ["site_newest", "channel_newest", "stop_after_stream"];
        const idx = seqCycle.indexOf(state.playMode);
        const nextMode = idx === -1 ? "site_newest" : seqCycle[(idx + 1) % seqCycle.length];
        state.filteredRandomPool = null;
        savePlayMode(nextMode);
        modeSelect.value = nextMode;
        const caption = $("mzMiniModeCaption");
        showToast(T("modeSwitched", { mode: caption ? caption.textContent : nextMode }));
      };
    }

    if ($("mzAddCurrentTrackBtn")) {
      $("mzAddCurrentTrackBtn").onclick = () => {
        if (!state.currentStream || !root.HoloMusicPlaylists) return;
        const track = getCurrentTrack();
        const hostName = resolveMemberDisplayName(
          state.memberIndex,
          state.currentStream.channel_name,
          state.currentStream.channel_id
        );
        const singers =
          track && Array.isArray(track.singers)
            ? track.singers.map((sg) => resolveMemberDisplayName(state.memberIndex, sg, null))
            : [];
        root.HoloMusicPlaylists.openAddTrackModal({
          video_id: state.currentStream.video_id,
          track_index: track ? track.track_index : 1,
          song_id: track ? track.song_id || "" : "",
          base_start_seconds: track ? track.start_seconds : 0,
          base_end_seconds: track && track.end_seconds !== undefined ? track.end_seconds : null,
          title: track ? track.title_canonical : state.currentStream.title,
          original_artist: track ? track.original_artist || "" : "",
          channel_id: state.currentStream.channel_id || "",
          channel_name: hostName,
          singers,
        });
      };
    }

    if ($("mzSetlistTabPlaylist")) {
      $("mzSetlistTabPlaylist").onclick = () => {
        state.setlistPanelMode = "playlist";
        if (state.activePlaylist && !isPlaylistDrivenMode()) {
          state.playMode = "custom_playlist";
          $("mzPlayModeSelect").value = "custom_playlist";
          updateMiniModeUI();
        }
        if (state.currentStream) renderSetlistItems(state.currentStream);
      };
    }
    if ($("mzSetlistTabChat")) {
      $("mzSetlistTabChat").onclick = () => {
        if (state.playMode !== "sync_radio") return;
        state.setlistPanelMode = "chat";
        if (state.currentStream) renderSetlistItems(state.currentStream);
      };
    }
    if ($("mzSetlistTabStream")) {
      $("mzSetlistTabStream").onclick = () => {
        state.setlistPanelMode = "stream";
        if (state.currentStream) renderSetlistItems(state.currentStream);
      };
    }
    if ($("mzSetlistEditPlBtn")) {
      $("mzSetlistEditPlBtn").onclick = () => {
        if (!state.activePlaylist || !root.HoloMusicPlaylists) return;
        const plId = state.activePlaylist.playlist.id;
        openBrowseRoute(true, { minimize: true });
        root.HoloMusicPlaylists.openPlaylistEditor(plId, true);
      };
    }

    // Share / copy buttons
    $("mzCopyTrackLink").onclick = () => {
      const track = getCurrentTrack();
      if (!state.currentStream) return;
      const url = `${location.origin}${buildTrackUrl(
        state.currentStream.video_id,
        track ? track.start_seconds : 0
      )}`;
      copyText(url, T("copiedTrackLink"));
    };
    $("mzCopyStreamLink").onclick = () => {
      if (!state.currentStream) return;
      const url = `${location.origin}${buildTrackUrl(state.currentStream.video_id, null)}`;
      copyText(url, T("copiedStreamLink"));
    };
    const shareXBtn = $("mzShareXBtn");
    if (shareXBtn) {
      shareXBtn.onclick = async () => {
        if (!state.currentStream) return;
        const track = getCurrentTrack();
        const url = `${location.origin}${buildTrackUrl(
          state.currentStream.video_id,
          track ? track.start_seconds : 0
        )}`;
        const memberName =
          track && Array.isArray(track.singers) && track.singers.length > 0
            ? track.singers.map((sg) => resolveMemberDisplayName(state.memberIndex, sg, null)).join("・")
            : resolveMemberDisplayName(
                state.memberIndex,
                state.currentStream.channel_name,
                state.currentStream.channel_id
              );
        const songName = track ? track.title_canonical : state.currentStream.title;
        const text = `♪ ${songName}／${memberName} #ホロライブ #歌枠`;
        const isCoarsePointer =
          typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
        if (isCoarsePointer && typeof navigator.share === "function") {
          try {
            await navigator.share({ title: `${songName} — ${memberName}`, text, url });
            return;
          } catch (err) {
            if (err && err.name === "AbortError") return;
          }
        }
        const intentUrl = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
        window.open(intentUrl, "_blank", "noopener,noreferrer");
      };
    }

    // Setlist manual scroll detection + follow-current button
    const setlistScroll = $("mzSetlistScroll");
    setlistScroll.addEventListener("scroll", () => {
      const activeEl = setlistScroll.querySelector(".mz-setlist-item.is-active");
      if (!activeEl) return;
      const box = setlistScroll.getBoundingClientRect();
      const item = activeEl.getBoundingClientRect();
      const outOfView = item.bottom < box.top + 8 || item.top > box.bottom - 8;
      state.setlistUserScrolled = outOfView;
      $("mzFollowCurrentBtn").hidden = !outOfView;
    });
    $("mzFollowCurrentBtn").onclick = () => {
      state.setlistUserScrolled = false;
      $("mzFollowCurrentBtn").hidden = true;
      const activeEl = setlistScroll.querySelector(".mz-setlist-item.is-active");
      if (activeEl) activeEl.scrollIntoView({ block: "center", behavior: "smooth" });
    };

    $("mzTalkClipOnly").addEventListener("change", (e) => {
      state.talkClipOnly = e.target.checked;
      if (state.currentStream) renderTalkChapters(state.currentStream);
    });

    // Mobile tabs
    const playerView = $("mzPlayerView");
    playerView.dataset.mobilePanel = state.mobilePanel;
    document.querySelectorAll("[data-mobile-panel]").forEach((btn) => {
      btn.onclick = () => {
        state.mobilePanel = btn.dataset.mobilePanel;
        playerView.dataset.mobilePanel = state.mobilePanel;
        document.querySelectorAll("[data-mobile-panel]").forEach((b) => {
          const act = b.dataset.mobilePanel === state.mobilePanel;
          b.classList.toggle("active", act);
          b.setAttribute("aria-selected", String(act));
        });
      };
    });

    // Browser Back/Forward support
    window.addEventListener("popstate", () => {
      handleCurrentRoute();
    });
  }

  function switchToPlaylistsTab() {
    const wasPlayer = state.activeView === "player";
    const changed = state.viewTab !== "playlists";
    state.viewTab = "playlists";
    document.querySelectorAll("[data-view-tab]").forEach((b) => {
      const act = b.dataset.viewTab === "playlists";
      b.classList.toggle("active", act);
      b.setAttribute("aria-selected", String(act));
    });
    if (wasPlayer) {
      openBrowseRoute(true, { minimize: true });
    } else if (changed) {
      syncBrowseUrl(true);
    }
    renderBrowseResults();
  }

  function switchToRadioTab() {
    const wasPlayer = state.activeView === "player";
    const changed = state.viewTab !== "radio";
    state.viewTab = "radio";
    document.querySelectorAll("[data-view-tab]").forEach((b) => {
      const act = b.dataset.viewTab === "radio";
      b.classList.toggle("active", act);
      b.setAttribute("aria-selected", String(act));
    });
    if (wasPlayer) {
      openBrowseRoute(true, { minimize: true });
    } else if (changed) {
      syncBrowseUrl(true);
    }
    renderBrowseResults();
  }

  async function handleCurrentRoute() {
    const route = parseMusicRoute(location.pathname);
    if (route.mode === "radio" && route.roomId && root.HoloMusicRadio) {
      await root.HoloMusicRadio.joinRadioRoom(route.roomId, { pushHistory: false });
      return;
    }
    const qpRadio = new URLSearchParams(location.search || "").get("radio");
    if (qpRadio && /^rm_[A-Za-z0-9_-]{8,32}$/.test(qpRadio) && root.HoloMusicRadio) {
      await root.HoloMusicRadio.joinRadioRoom(qpRadio, { pushHistory: false });
      return;
    }
    if (route.mode === "playlist" && route.playlistId && root.HoloMusicPlaylists) {
      await root.HoloMusicPlaylists.openPlaylistById(route.playlistId, true);
      return;
    }
    const qpPl = new URLSearchParams(location.search || "").get("pl");
    if (qpPl && /^pl_[A-Za-z0-9_-]{8,32}$/.test(qpPl) && root.HoloMusicPlaylists) {
      await root.HoloMusicPlaylists.openPlaylistById(qpPl, true);
      return;
    }
    if (route.mode === "player" && route.videoId) {
      await openPlayerRoute(route.videoId, route.startSeconds, false);
    } else {
      showView("browse", { minimize: Boolean(state.currentStream && state.ytPlayer) });
      applyBrowseParamsFromUrl(location.search);
      renderBrowseResults();
    }
  }

  const MUSIC_APP_BRIDGE = Object.freeze({
    transportSnapshot, transportRun,
    getState: () => state,
    showToast,
    copyText,
    switchToPlaylistsTab,
    switchToRadioTab,
    playCustomPlaylist,
    refreshActivePlaylistBundle,
    startSyncRadioPlayback,
    applySyncRadioTarget,
    refreshSyncRadioBundle,
    seekAndSetPlayState,
    exitSyncRadioMode,
    previewSegment,
    getCurrentPlaybackInfo: () => ({
      videoId: state.currentStream ? state.currentStream.video_id : null,
      currentTime:
        state.ytPlayer && typeof state.ytPlayer.getCurrentTime === "function"
          ? state.ytPlayer.getCurrentTime()
          : NaN,
      isPlaying: state.isPlaying,
      isBuffering: Boolean(
        state.ytPlayer &&
          typeof state.ytPlayer.getPlayerState === "function" &&
          window.YT &&
          window.YT.PlayerState &&
          state.ytPlayer.getPlayerState() === window.YT.PlayerState.BUFFERING
      ),
    }),
  });
  root.__HOLODOCCHI_MUSIC_APP__ = MUSIC_APP_BRIDGE;
  // An isolated player avoids changing the main queue, URL, cursor or overrides.
  let labPreview = null, previewEpoch = 0;
  function stopLabPreview() {
    previewEpoch++;
    const old = labPreview;
    labPreview = null;
    if (old) {
      clearInterval(old.timer);
      try { old.player?.destroy(); } catch {}
    }
    const box = $("labPreview");
    box.replaceChildren();
    box.hidden = $("labStop").hidden = true;
  }
  function previewClock() {
    if (!labPreview?.ready) return null;
    const {player, trackIndex, videoId} = labPreview;
    if (player?.getVideoData?.()?.video_id !== videoId) return null;
    const seconds = player.getCurrentTime();
    if (!Number.isFinite(seconds)) return null;
    return {videoId,trackIndex,seconds,playing:player.getPlayerState()===1,preview:true};
  }
  async function previewSong(videoId,start,end,trackIndex) {
    if (!$("songLab").open) throw Error("open_studio");
    stopLabPreview();
    const epoch = previewEpoch;
    let timeout;
    try {
      await Promise.race([ensureYouTubeApi(), new Promise((_,reject)=>{
        timeout=setTimeout(()=>reject(Error("timeout")),10000);
      })]);
    } finally { clearTimeout(timeout); }
    if (epoch !== previewEpoch || state.playMode === "sync_radio") throw Error("cancelled");
    const box = $("labPreview"), slot = document.createElement("div");
    slot.id="labPreviewPlayer";
    box.append(slot);
    box.hidden = $("labStop").hidden = false;
    $("labStop").onclick = stopLabPreview;
    state.ytPlayer?.pauseVideo?.();
    const active = labPreview = {trackIndex,videoId};
    try {
      active.player = window.HoloViewerYoutubeEmbed.mount(window.YT,slot.id,{
        noSync:true,videoId,playerVars:{playsinline:1,autoplay:0,origin:location.origin,rel:0},
        events:{
          onReady(e){
            if (labPreview !== active) return;
            active.ready=true;
            e.target.loadVideoById({videoId,startSeconds:start,endSeconds:end});
          },
          onStateChange(e){
            if (labPreview !== active) return;
            if (e.data===1) {
              state.ytPlayer?.pauseVideo?.();
              if (!active.timer) {
                active.timer=setInterval(()=>{
                  if (labPreview !== active) return;
                  const clock = previewClock();
                  if (clock && clock.seconds >= end && clock.playing) {
                    clearInterval(active.timer);
                    active.timer=null;
                    active.player.pauseVideo();
                  }
                }, AUTO_SKIP_POLL_MS);
              }
            } else {
              if (active.timer) {
                clearInterval(active.timer);
                active.timer=null;
              }
              if (e.data===0) {
                try { active.player?.pauseVideo?.(); } catch {}
              }
            }
          },
          onError(){
            if (labPreview !== active) return;
            stopLabPreview();
            $("labStatus").textContent="試聽失敗，原歌單位置已保留";
          }
        }
      });
    } catch(e){stopLabPreview();throw e}
  }
  function installSongLab() {
    if (!root.mountSongLab || !root.HoloMusicPlaylists || root.HOLOVIEWER_AGENT_FLAGS?.musicStudio === false) return;
    const library = root.HoloMusicPlaylists;
    root.mountSongLab({
      catalog: () => state,
      owned: () => library.ownedDraftSource(),
      auth: () => Boolean(root.HoloUser?.getState()?.authenticated),
      radio: () => state.playMode === "sync_radio",
      preview: previewSong, stopPreview:stopLabPreview,
      previewClock,previewActive:()=>!!labPreview,
      onAccountChange:fn=>root.HoloUser?.subscribe?.(fn),
      scope:()=>{
        const user=root.HoloUser?.getState();
        return user?.authenticated ? (user.user?.id ? "account."+user.user.id : null) : "guest";
      },
      play: playCustomPlaylist,
      save: library.createPrivateCopy,
      clock() {
        try {
          const info = MUSIC_APP_BRIDGE.getCurrentPlaybackInfo();
          const actual = state.ytPlayer?.getVideoData?.()?.video_id;
          if (!actual || info.videoId !== actual || !Number.isFinite(info.currentTime)) return null;
          const active = getActivePlaylistItem();
          const track = getCurrentTrack();
          const item = active?.video_id === actual && active.track_index === track?.track_index ? active : null;
          return { videoId: actual, seconds: info.currentTime, playing: info.isPlaying,
            buffering: info.isBuffering, title: item?.title || track?.title_canonical || null,
            pending:!!state.pendingTarget && !state.pendingTarget.armed,
            trackIndex: track?.track_index ?? null, mode: state.playMode,
            playlistPosition: item ? state.activePlaylistCursor + 1 : null,
            volume: state.ytPlayer.getVolume?.() ?? null, muted: state.ytPlayer.isMuted?.() ?? null };
        } catch { return null; }
      }
    });
  }

  function installAiRemoteControl() {
    function getPlaybackSnapshot() {
      let info = {};
      try {
        info = MUSIC_APP_BRIDGE.getCurrentPlaybackInfo() || {};
      } catch {}
      const activeItem = typeof getActivePlaylistItem === "function" ? getActivePlaylistItem() : null;
      const track = typeof getCurrentTrack === "function" ? getCurrentTrack() : null;
      const vid =
        (state.ytPlayer && typeof state.ytPlayer.getVideoData === "function"
          ? state.ytPlayer.getVideoData()?.video_id
          : null) ||
        info.videoId ||
        state.currentStream?.video_id ||
        null;
      let curSec = Number.isFinite(info.currentTime) ? Math.round(info.currentTime * 10) / 10 : null;
      if (curSec === null && state.ytPlayer && typeof state.ytPlayer.getCurrentTime === "function") {
        try {
          const t = Number(state.ytPlayer.getCurrentTime());
          if (Number.isFinite(t)) curSec = Math.round(t * 10) / 10;
        } catch {}
      }
      let vol = null;
      let muted = null;
      try {
        if (state.ytPlayer && typeof state.ytPlayer.getVolume === "function") vol = Math.round(Number(state.ytPlayer.getVolume()));
        if (state.ytPlayer && typeof state.ytPlayer.isMuted === "function") muted = Boolean(state.ytPlayer.isMuted());
      } catch {}
      return {
        playing: Boolean(info.isPlaying ?? state.isPlaying),
        buffering: Boolean(info.isBuffering),
        video_id: vid,
        title: activeItem?.title || track?.title_canonical || null,
        artist: activeItem?.artist || track?.artist_canonical || null,
        channel_name: activeItem?.channel_name || state.currentStream?.channel_name || null,
        current_seconds: curSec,
        start_seconds: activeItem ? activeItem.effective_start_seconds : (track?.start_seconds ?? null),
        end_seconds: activeItem ? activeItem.effective_end_seconds : (track?.end_seconds ?? null),
        volume: vol,
        muted,
        play_mode: state.playMode || null,
        playlist_id: state.activePlaylist?.id || null,
        track_id: activeItem?.id || null,
        playlist_index: activeItem ? state.activePlaylistCursor : null,
        client_version: "20261228-nav2",
      };
    }

    async function executeCommand(cmd) {
      if (!cmd || typeof cmd !== "object") throw new Error("invalid_command");
      const action = String(cmd.action || "").trim().toLowerCase();
      if (action === "navigate") {
        const targetPath = String(cmd.url || cmd.path || "").trim();
        if (!targetPath.startsWith("/") || targetPath.startsWith("//") || /[\r\n\t\\]/.test(targetPath)) {
          throw new Error("invalid_internal_url");
        }
        setTimeout(() => {
          window.location.assign(targetPath);
        }, 60);
        return { navigating_to: targetPath };
      } else if (action === "play") {
        if (!state.ytPlayer || typeof state.ytPlayer.playVideo !== "function") throw new Error("player_not_ready");
        state.ytPlayer.playVideo();
      } else if (action === "pause") {
        if (!state.ytPlayer || typeof state.ytPlayer.pauseVideo !== "function") throw new Error("player_not_ready");
        state.ytPlayer.pauseVideo();
      } else if (action === "seek") {
        if (!state.ytPlayer || typeof state.ytPlayer.seekTo !== "function") throw new Error("player_not_ready");
        const sec = Math.max(0, Number(cmd.seconds ?? 0));
        state.ytPlayer.seekTo(sec, true);
        if (cmd.autoplay !== false && typeof state.ytPlayer.playVideo === "function") {
          state.ytPlayer.playVideo();
        }
      } else if (action === "seek_relative") {
        if (!state.ytPlayer || typeof state.ytPlayer.seekTo !== "function") throw new Error("player_not_ready");
        const cur = Number(state.ytPlayer.getCurrentTime?.() || 0);
        const nextSec = Math.max(0, cur + Number(cmd.delta_seconds || 0));
        state.ytPlayer.seekTo(nextSec, true);
      } else if (action === "next") {
        await advanceToNext("manual_next");
      } else if (action === "prev") {
        await goToPreviousTrack();
      } else if (action === "set_volume") {
        if (!state.ytPlayer || typeof state.ytPlayer.setVolume !== "function") throw new Error("player_not_ready");
        const v = Math.max(0, Math.min(100, Math.round(Number(cmd.volume))));
        state.ytPlayer.setVolume(v);
        if (v > 0 && typeof state.ytPlayer.unMute === "function") state.ytPlayer.unMute();
      } else if (action === "mute") {
        if (!state.ytPlayer || typeof state.ytPlayer.mute !== "function") throw new Error("player_not_ready");
        state.ytPlayer.mute();
      } else if (action === "unmute") {
        if (!state.ytPlayer || typeof state.ytPlayer.unMute !== "function") throw new Error("player_not_ready");
        state.ytPlayer.unMute();
      } else if (action === "play_video") {
        const vid = String(cmd.video_id || "").trim();
        const startSec = Math.max(0, Number(cmd.start_seconds || 0));
        const endSec = cmd.end_seconds !== undefined && cmd.end_seconds !== null ? Number(cmd.end_seconds) : null;
        const customOverride =
          endSec !== null && Number.isFinite(endSec) && endSec > startSec
            ? { customStart: startSec, customEnd: endSec }
            : null;
        await openPlayerRoute(vid, startSec, false, {
          keepMini: state.miniPlayerActive,
          ...(customOverride ? { customOverride } : {}),
        });
      } else if (action === "play_playlist") {
        const pid = String(cmd.playlist_id || "").trim();
        if (!pid) throw new Error("invalid_playlist_id");
        const res = await fetch(`/api/playlists/${encodeURIComponent(pid)}`, { credentials: "same-origin" });
        if (!res.ok) throw new Error(`playlist_load_failed_${res.status}`);
        const bundle = await res.json();
        const items = Array.isArray(bundle?.items) ? bundle.items : [];
        let startIndex = 0;
        if (cmd.track_id) {
          const found = items.findIndex((it) => it && it.id === cmd.track_id);
          if (found >= 0) startIndex = found;
        } else if (Number.isInteger(cmd.index) && cmd.index >= 0 && cmd.index < items.length) {
          startIndex = cmd.index;
        }
        await playCustomPlaylist(bundle, startIndex, { keepMini: state.miniPlayerActive });
      } else {
        throw new Error(`unsupported_action:${action}`);
      }
      return getPlaybackSnapshot();
    }

    // Expose direct same-tab API for browser agents (e.g. Muse) & DevTools
    root.HoloMusicControl = {
      getState: getPlaybackSnapshot,
      execute: executeCommand,
      navigate: (url) => executeCommand({ action: "navigate", url }),
      play: () => executeCommand({ action: "play" }),
      pause: () => executeCommand({ action: "pause" }),
      seek: (seconds, autoplay = true) => executeCommand({ action: "seek", seconds, autoplay }),
      seekRelative: (delta_seconds) => executeCommand({ action: "seek_relative", delta_seconds }),
      next: () => executeCommand({ action: "next" }),
      prev: () => executeCommand({ action: "prev" }),
      setVolume: (volume) => executeCommand({ action: "set_volume", volume }),
      mute: () => executeCommand({ action: "mute" }),
      unmute: () => executeCommand({ action: "unmute" }),
      playVideo: (video_id, start_seconds = 0, end_seconds = null) =>
        executeCommand({ action: "play_video", video_id, start_seconds, end_seconds }),
      playPlaylist: (playlist_id, trackIdOrIndex) =>
        executeCommand(
          typeof trackIdOrIndex === "string"
            ? { action: "play_playlist", playlist_id, track_id: trackIdOrIndex }
            : { action: "play_playlist", playlist_id, index: Number.isInteger(trackIdOrIndex) ? trackIdOrIndex : 0 }
        ),
    };

    // Lightweight authenticated WebSocket bridge for HTTP /ai/v1/player/command
    let ws = null;
    let reconnectTimer = null;
    let stateTimer = null;
    let retryMs = 3000;
    let shouldConnect = false;
    let lastStateJson = "";

    function sendState(force = false) {
      if (!ws || ws.readyState !== 1) return;
      const snap = getPlaybackSnapshot();
      const serialized = JSON.stringify(snap);
      if (!force && serialized === lastStateJson) return;
      lastStateJson = serialized;
      try {
        ws.send(JSON.stringify({ type: "state", state: snap }));
      } catch {}
    }

    function teardownWs() {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (stateTimer) {
        clearInterval(stateTimer);
        stateTimer = null;
      }
      if (ws) {
        try {
          ws.close(1000, "logout_or_unload");
        } catch {}
        ws = null;
      }
    }

    function connectWs() {
      if (!shouldConnect || ws) return;
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      try {
        const sock = new WebSocket(`${proto}//${location.host}/ai/v1/player/ws?v=20261228-nav2&caps=navigate`);
        ws = sock;
        sock.addEventListener("open", () => {
          retryMs = 3000;
          sendState(true);
          if (!stateTimer) {
            stateTimer = setInterval(() => {
              if (document.visibilityState !== "hidden") sendState(false);
            }, 6000);
          }
        });
        sock.addEventListener("message", async (ev) => {
          let msg;
          try {
            msg = JSON.parse(ev.data);
          } catch {
            return;
          }
          if (msg?.type === "ai_ctrl_command" && msg.command) {
            const cmdId = msg.command.command_id || "";
            try {
              await executeCommand(msg.command);
              if (sock.readyState === 1) {
                sock.send(JSON.stringify({ type: "ack", command_id: cmdId, ok: true }));
              }
              setTimeout(() => sendState(true), 400);
            } catch (err) {
              if (sock.readyState === 1) {
                sock.send(JSON.stringify({ type: "ack", command_id: cmdId, ok: false, error: String(err?.message || err) }));
              }
            }
          }
        });
        sock.addEventListener("close", () => {
          if (ws === sock) ws = null;
          if (stateTimer) {
            clearInterval(stateTimer);
            stateTimer = null;
          }
          if (shouldConnect) {
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              connectWs();
            }, retryMs);
            retryMs = Math.min(30000, Math.round(retryMs * 1.6));
          }
        });
        sock.addEventListener("error", () => {
          try {
            sock.close();
          } catch {}
        });
      } catch {
        ws = null;
      }
    }

    const syncAuth = (authState) => {
      const authed = Boolean(authState?.authenticated);
      shouldConnect = authed;
      if (authed) connectWs();
      else teardownWs();
    };
    if (root.HoloUser) {
      syncAuth(root.HoloUser.getState?.());
      root.HoloUser.subscribe?.(syncAuth);
    }
    window.addEventListener("beforeunload", teardownWs);
  }

  async function boot() {
    I18N.applyDomI18n();
    loadLocalPrefs();
    wireEvents();
    installAiRemoteControl();
    if (root.HoloMusicPlaylists && typeof root.HoloMusicPlaylists.bindMusicApp === "function") {
      root.HoloMusicPlaylists.bindMusicApp(MUSIC_APP_BRIDGE);
    }
    if (root.HoloMusicRadio && typeof root.HoloMusicRadio.bindMusicApp === "function") {
      root.HoloMusicRadio.bindMusicApp(MUSIC_APP_BRIDGE);
    }
    const initialRoute = parseMusicRoute(location.pathname);
    try {
      if ((initialRoute.mode === "player" && initialRoute.videoId) || initialRoute.mode === "playlist" || initialRoute.mode === "radio") {
        // Direct player link: open player immediately in parallel instead of blocking on 11MB browse indexes
        const indexesPromise = loadIndexes();
        await handleCurrentRoute();
        await indexesPromise;
      } else {
        await loadIndexes();
        await handleCurrentRoute();
      }
    } catch (err) {
      const statsEl = $("mzDatasetStats");
      if (statsEl) statsEl.textContent = T("loadError");
      $("mzSearchSummary").textContent = `無法載入 /music/v1/ 索引資料：${err.message}`;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(typeof window !== "undefined" ? window : globalThis);
