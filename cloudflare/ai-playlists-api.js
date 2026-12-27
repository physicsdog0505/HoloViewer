import {
  PLAYLIST_ID_RE,
  ITEM_ID_RE,
  MAX_VIDEO_SECONDS,
  MAX_PLAYLISTS_PER_USER,
  MAX_ITEMS_PER_PLAYLIST,
  MAX_ITEMS_JSON_BYTES,
  PLAYLIST_META_COLS,
  VALID_VISIBILITIES,
  purgePlaylistEdgeCache,
  compactItemForStorage,
  computeSummaryFromItems,
  loadPlaylistItemRows,
  savePlaylistItemsSingleRow,
  cleanLine,
  cleanMultiline,
  makePrefixedId,
  clampSec,
  computeEffectiveItemWindow,
  evaluateTimestampCalibration,
  serializePlaylistRow,
  serializePlaylistItemRow,
  sanitizeIncomingItem,
} from "./music-playlists-api.js";
import {
  resolveAiOrSessionAuth,
  isSameOriginMutation,
  parseJsonBody,
  jsonResponse,
} from "./user-auth-api.js";

const VOD_SUBTITLE_BASE = "https://holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev";
const RAW_TRANSCRIPT_BASE = "https://holoviewer-raw-transcripts-static-assets.singlebagel.workers.dev";
const SHARE_URL_BASE = "https://holodocchi.com/m/?playlist=";
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const MAX_BATCH_UPDATES = 200;
const MAX_SUBTITLE_FETCHES_PER_REQ = 30;
const DEFAULT_LIMIT_WITH_BOUNDARIES = 50;
const MAX_LIMIT_WITH_BOUNDARIES = 100;
const MAX_LIMIT_WITHOUT_BOUNDARIES = 500;

const MUSIC_MARKER_RE = /^[\s\[\(（【]*(?:音樂|音楽|唱歌|歌聲|歌声|演奏|bgm|music|singing|♪|♫|🎵|🎶)+[\s\]\)）】]*$/i;
const MUSIC_NOTE_RE = /[♪♫🎵🎶]/;
const NON_TALK_MARKER_RE = /^[\s\[\(（【]*(?:音樂|音楽|唱歌|歌聲|歌声|演奏|bgm|music|singing|掌聲|拍手|歡呼|笑聲|applause|laughter|♪|♫|🎵|🎶)+[\s\]\)）】]*$/i;

function aiJsonResponse(data, status = 200, extraHeaders = {}) {
  return jsonResponse(data, status, {
    "access-control-allow-origin": "*",
    ...extraHeaders,
  });
}

function corsPreflightResponse(methods) {
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": methods,
      "access-control-allow-headers": "Authorization, Content-Type, X-HoloDocchi-Token",
      "access-control-max-age": "86400",
    },
  });
}

function buildPlaylistShareUrl(playlistId) {
  return `${SHARE_URL_BASE}${playlistId}`;
}

function round1(n) {
  return Math.round(Number(n) * 10) / 10;
}

function cleanCueText(raw) {
  return String(raw || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function isMusicCueText(text) {
  if (!text) return false;
  return MUSIC_MARKER_RE.test(text) || MUSIC_NOTE_RE.test(text);
}

function isPureMarkerText(text) {
  if (!text) return true;
  return NON_TALK_MARKER_RE.test(text);
}

function formatCueCompact(c) {
  return {
    start_sec: round1(c.start_ms / 1000),
    end_sec: round1(c.end_ms / 1000),
    text: cleanCueText(c.zh_tw || c.text || ""),
  };
}

function lowerBoundCue(cues, targetMs) {
  let lo = 0;
  let hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((cues[mid]?.start_ms ?? 0) < targetMs) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function sliceCuesInRange(cues, fromSec, toSec, maxCount = 12) {
  if (!Array.isArray(cues) || cues.length === 0) return [];
  const fromMs = Math.max(0, fromSec) * 1000;
  const toMs = Math.max(fromSec, toSec) * 1000;
  let idx = lowerBoundCue(cues, fromMs);
  if (idx > 0 && (cues[idx - 1]?.end_ms ?? 0) >= fromMs) idx -= 1;
  const out = [];
  for (let i = idx; i < cues.length; i++) {
    const c = cues[i];
    if (!c) continue;
    if (c.start_ms > toMs) break;
    if (c.end_ms < fromMs) continue;
    out.push(c);
    if (out.length >= maxCount) break;
  }
  return out;
}

function computeTrackBoundaryHints(cues, effectiveStart, effectiveEnd) {
  if (!Array.isArray(cues) || cues.length === 0) return null;

  const beforeStartRaw = sliceCuesInRange(cues, effectiveStart - 35, effectiveStart + 2, 24);
  const aroundStartRaw = sliceCuesInRange(cues, effectiveStart - 5, effectiveStart + 45, 24);

  let lastTalkBeforeStart = null;
  for (let i = beforeStartRaw.length - 1; i >= 0; i--) {
    const c = beforeStartRaw[i];
    const startSec = c.start_ms / 1000;
    const text = cleanCueText(c.zh_tw || c.text || "");
    if (!text || isPureMarkerText(text)) continue;
    if (startSec <= effectiveStart + 0.5) {
      lastTalkBeforeStart = formatCueCompact(c);
      break;
    }
  }

  const minLyricStartMs = lastTalkBeforeStart
    ? Math.max((effectiveStart - 3) * 1000, lastTalkBeforeStart.start_sec * 1000 + 100)
    : (effectiveStart - 3) * 1000;

  let firstLyricCue = null;
  for (const c of aroundStartRaw) {
    if (c.start_ms < minLyricStartMs) continue;
    const text = cleanCueText(c.zh_tw || c.text || "");
    if (!text) continue;
    if (isMusicCueText(text)) {
      firstLyricCue = formatCueCompact(c);
      break;
    }
  }
  if (!firstLyricCue) {
    for (const c of aroundStartRaw) {
      if (c.start_ms < minLyricStartMs) continue;
      const text = cleanCueText(c.zh_tw || c.text || "");
      if (!text) continue;
      firstLyricCue = formatCueCompact(c);
      break;
    }
  }

  let lastLyricCue = null;
  let firstTalkAfterEnd = null;
  let endWindowCues = [];

  if (effectiveEnd !== null && effectiveEnd !== undefined && Number.isFinite(effectiveEnd)) {
    const aroundEndRaw = sliceCuesInRange(cues, effectiveEnd - 45, effectiveEnd + 5, 24);
    const afterEndRaw = sliceCuesInRange(cues, effectiveEnd - 2, effectiveEnd + 35, 24);

    for (let i = aroundEndRaw.length - 1; i >= 0; i--) {
      const c = aroundEndRaw[i];
      if (c.start_ms > (effectiveEnd + 3) * 1000) continue;
      const text = cleanCueText(c.zh_tw || c.text || "");
      if (!text) continue;
      if (isMusicCueText(text)) {
        lastLyricCue = formatCueCompact(c);
        break;
      }
    }
    if (!lastLyricCue) {
      for (let i = aroundEndRaw.length - 1; i >= 0; i--) {
        const c = aroundEndRaw[i];
        if (c.start_ms > (effectiveEnd - 0.5) * 1000) continue;
        const text = cleanCueText(c.zh_tw || c.text || "");
        if (!text) continue;
        lastLyricCue = formatCueCompact(c);
        break;
      }
    }

    const minTalkAfterMs = lastLyricCue
      ? Math.max((effectiveEnd - 2) * 1000, lastLyricCue.start_sec * 1000 + 100)
      : (effectiveEnd - 2) * 1000;

    for (const c of afterEndRaw) {
      if (c.start_ms < minTalkAfterMs) continue;
      const text = cleanCueText(c.zh_tw || c.text || "");
      if (!text || isPureMarkerText(text)) continue;
      firstTalkAfterEnd = formatCueCompact(c);
      break;
    }

    endWindowCues = sliceCuesInRange(cues, effectiveEnd - 20, effectiveEnd + 25, 8).map(formatCueCompact);
  }

  const startWindowCues = sliceCuesInRange(cues, effectiveStart - 25, effectiveStart + 30, 8).map(formatCueCompact);

  return {
    last_talk_before_start: lastTalkBeforeStart,
    first_lyric_cue: firstLyricCue,
    last_lyric_cue: lastLyricCue,
    first_talk_after_end: firstTalkAfterEnd,
    start_window_cues: startWindowCues,
    end_window_cues: endWindowCues,
  };
}

async function fetchVideoSubtitleCues(videoId) {
  if (!VIDEO_ID_RE.test(videoId)) return { cues: null, source: "none", url: null };
  const zhUrl = `${VOD_SUBTITLE_BASE}/data/subtitles/videos/${videoId}.json`;
  try {
    const res = await fetch(zhUrl, {
      cf: { cacheEverything: true, cacheTtl: 600 },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.cues) && data.cues.length > 0) {
        return { cues: data.cues, source: "zh_tw", url: zhUrl };
      }
    }
  } catch {}
  const rawUrl = `${RAW_TRANSCRIPT_BASE}/data/raw-transcripts/${videoId}.json`;
  try {
    const res = await fetch(rawUrl, {
      cf: { cacheEverything: true, cacheTtl: 600 },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.cues) && data.cues.length > 0) {
        return { cues: data.cues, source: "raw_transcript", url: rawUrl };
      }
    }
  } catch {}
  return { cues: null, source: "none", url: null };
}

async function requireAiUserAuth(request, env, url, isMutation) {
  const auth = await resolveAiOrSessionAuth(request, env);
  if (auth.invalidToken) {
    return {
      errorResponse: aiJsonResponse(
        { error: "invalid_ai_token", hint: "AI Token 無效、已過期或已撤銷，請至 https://holodocchi.com/me/ 重新產生。" },
        401
      ),
    };
  }
  if (!auth.userId) {
    return {
      errorResponse: aiJsonResponse(
        {
          error: "unauthorized",
          hint: "請帶入 Authorization: Bearer <AI Token>（可於 https://holodocchi.com/me/ 產生），或於已登入的同源瀏覽器分頁呼叫。",
        },
        401
      ),
    };
  }
  if (isMutation && auth.authMethod === "session" && !isSameOriginMutation(request, url)) {
    return {
      errorResponse: aiJsonResponse({ error: "forbidden_origin" }, 403),
    };
  }
  return { auth };
}

function serializeAiPlaylist(row, currentUserId, url, ownerName = "") {
  const base = serializePlaylistRow(row, currentUserId, ownerName);
  return {
    ...base,
    share_url: buildPlaylistShareUrl(row.id),
    tracks_endpoint: `${url.origin}/ai/v1/playlists/${row.id}/tracks`,
  };
}

function serializeAiTrackItem(row, index) {
  const base = serializePlaylistItemRow(row);
  return {
    ...base,
    track_id: row.id,
    index,
    artist: base.original_artist || "",
    effective_start_seconds: round1(base.effective_start_seconds),
    effective_end_seconds: base.effective_end_seconds !== null ? round1(base.effective_end_seconds) : null,
    duration_seconds: round1(base.duration_seconds),
    youtube_url: `https://www.youtube.com/watch?v=${row.video_id}&t=${Math.floor(base.effective_start_seconds)}s`,
  };
}

function extractVideoIdFromInput(raw) {
  const direct = String(raw?.video_id || "").trim();
  if (direct) return direct;
  const ytUrl = String(raw?.youtube_url || raw?.url || "").trim();
  if (!ytUrl) return "";
  try {
    const u = new URL(ytUrl);
    if (u.hostname === "youtu.be") {
      return u.pathname.replace(/^\/+/, "").split("/")[0] || "";
    }
    const v = u.searchParams.get("v");
    if (v) return v.trim();
  } catch {}
  return "";
}

function prepareAiIncomingTrack(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { error: "invalid_item_payload" };
  }
  const videoId = extractVideoIdFromInput(raw);
  if (!VIDEO_ID_RE.test(videoId)) {
    return { error: "invalid_video_id" };
  }

  const hasBaseStart =
    raw.base_start_seconds !== undefined && raw.base_start_seconds !== null && raw.base_start_seconds !== "";
  const hasStart =
    raw.start_seconds !== undefined && raw.start_seconds !== null && raw.start_seconds !== "";
  const hasCustomStart =
    raw.custom_start_seconds !== undefined && raw.custom_start_seconds !== null && raw.custom_start_seconds !== "";

  let baseStart = 0;
  let customStart = null;

  if (hasBaseStart) {
    const parsedBase = clampSec(raw.base_start_seconds, 0, MAX_VIDEO_SECONDS);
    if (parsedBase === null) return { error: "invalid_base_start_seconds" };
    baseStart = Math.floor(parsedBase);
    if (!hasCustomStart && parsedBase !== baseStart) {
      customStart = parsedBase;
    }
  } else if (hasStart) {
    const parsedStart = clampSec(raw.start_seconds, 0, MAX_VIDEO_SECONDS);
    if (parsedStart === null) return { error: "invalid_start_seconds" };
    baseStart = Math.floor(parsedStart);
    if (!hasCustomStart && parsedStart !== baseStart) {
      customStart = parsedStart;
    }
  }

  if (hasCustomStart) {
    const parsedCustomStart = clampSec(raw.custom_start_seconds, 0, MAX_VIDEO_SECONDS);
    if (parsedCustomStart === null) return { error: "invalid_custom_start_seconds" };
    customStart = parsedCustomStart === baseStart ? null : parsedCustomStart;
  } else if (hasBaseStart && hasStart) {
    const parsedStart = clampSec(raw.start_seconds, 0, MAX_VIDEO_SECONDS);
    if (parsedStart === null) return { error: "invalid_start_seconds" };
    if (parsedStart !== baseStart) customStart = parsedStart;
  }

  const effStart = customStart !== null ? customStart : baseStart;

  const hasBaseEnd =
    raw.base_end_seconds !== undefined && raw.base_end_seconds !== null && raw.base_end_seconds !== "";
  const hasEnd =
    raw.end_seconds !== undefined && raw.end_seconds !== null && raw.end_seconds !== "";
  const hasCustomEnd =
    raw.custom_end_seconds !== undefined && raw.custom_end_seconds !== null && raw.custom_end_seconds !== "";

  let baseEnd = null;
  let customEnd = null;

  if (hasBaseEnd) {
    const parsedBaseEnd = clampSec(raw.base_end_seconds, 0.1, MAX_VIDEO_SECONDS);
    if (parsedBaseEnd === null) return { error: "invalid_base_end_seconds" };
    if (!hasCustomEnd && !hasEnd && parsedBaseEnd <= effStart) {
      return { error: "end_must_exceed_start" };
    }
    const ceilBaseEnd = Math.ceil(parsedBaseEnd);
    if (ceilBaseEnd > baseStart) baseEnd = ceilBaseEnd;
    if (!hasCustomEnd && parsedBaseEnd !== baseEnd) {
      if (parsedBaseEnd <= effStart) return { error: "end_must_exceed_start" };
      customEnd = parsedBaseEnd;
    }
  } else if (hasEnd) {
    const parsedEnd = clampSec(raw.end_seconds, 0.1, MAX_VIDEO_SECONDS);
    if (parsedEnd === null) return { error: "invalid_end_seconds" };
    if (parsedEnd <= effStart) return { error: "end_must_exceed_start" };
    const ceilEnd = Math.ceil(parsedEnd);
    if (ceilEnd > baseStart) baseEnd = ceilEnd;
    if (!hasCustomEnd && parsedEnd !== baseEnd) {
      customEnd = parsedEnd;
    }
  }

  if (hasCustomEnd) {
    const parsedCustomEnd = clampSec(raw.custom_end_seconds, 0.1, MAX_VIDEO_SECONDS);
    if (parsedCustomEnd === null) return { error: "invalid_custom_end_seconds" };
    if (parsedCustomEnd <= effStart) return { error: "end_must_exceed_start" };
    customEnd = baseEnd !== null && parsedCustomEnd === baseEnd ? null : parsedCustomEnd;
  } else if (hasBaseEnd && hasEnd) {
    const parsedEnd = clampSec(raw.end_seconds, 0.1, MAX_VIDEO_SECONDS);
    if (parsedEnd === null) return { error: "invalid_end_seconds" };
    if (parsedEnd <= effStart) return { error: "end_must_exceed_start" };
    if (parsedEnd !== baseEnd) customEnd = parsedEnd;
  }

  return sanitizeIncomingItem({
    ...raw,
    video_id: videoId,
    base_start_seconds: baseStart,
    base_end_seconds: baseEnd,
    custom_start_seconds: customStart,
    custom_end_seconds: customEnd,
    channel_name: raw.channel_name || raw.member || "",
  });
}

function trackDedupeKeyFromSanitized(it) {
  const effStart = it.customStart !== null && it.customStart !== undefined ? round1(it.customStart) : it.baseStart;
  return `${it.videoId}:${effStart}`;
}

function trackDedupeKeyFromRow(row) {
  const win = computeEffectiveItemWindow(row);
  return `${row.video_id}:${round1(win.effectiveStart)}`;
}

async function handleListAiPlaylists(request, env, url) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  const { auth, errorResponse } = await requireAiUserAuth(request, env, url, false);
  if (errorResponse) return errorResponse;

  const visFilter = String(url.searchParams.get("visibility") || "").trim();
  if (visFilter && !VALID_VISIBILITIES.has(visFilter)) {
    return aiJsonResponse(
      { error: "invalid_visibility", hint: "visibility 僅支援 private、unlisted 或 public。" },
      400
    );
  }

  const rawLimit = Number(url.searchParams.get("limit") ?? 100);
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(100, Math.floor(rawLimit)) : 100;

  const res = visFilter
    ? await env.USER_DB.prepare(
        `SELECT ${PLAYLIST_META_COLS} FROM playlists WHERE owner_user_id = ? AND visibility = ? ORDER BY updated_at DESC LIMIT ?`
      )
        .bind(auth.userId, visFilter, limit)
        .all()
    : await env.USER_DB.prepare(
        `SELECT ${PLAYLIST_META_COLS} FROM playlists WHERE owner_user_id = ? ORDER BY updated_at DESC LIMIT ?`
      )
        .bind(auth.userId, limit)
        .all();

  const playlists = (res.results || []).map((r) => serializeAiPlaylist(r, auth.userId, url));
  return aiJsonResponse({
    ok: true,
    auth_method: auth.authMethod,
    total: playlists.length,
    max_playlists: MAX_PLAYLISTS_PER_USER,
    playlists,
  });
}

async function handleCreateAiPlaylist(request, env, url) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  const { auth, errorResponse } = await requireAiUserAuth(request, env, url, true);
  if (errorResponse) return errorResponse;

  const body = await parseJsonBody(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return aiJsonResponse({ error: "invalid_json" }, 400);
  }

  const title = cleanLine(body.title || "", 80);
  if (!title) {
    return aiJsonResponse({ error: "title_required", hint: "請提供歌單名稱 title（最長 80 字）。" }, 400);
  }
  const description = cleanMultiline(body.description || "", 400);

  let visibility = "private";
  if (body.visibility !== undefined && body.visibility !== null && body.visibility !== "") {
    if (!VALID_VISIBILITIES.has(body.visibility)) {
      return aiJsonResponse(
        { error: "invalid_visibility", hint: "visibility 僅支援 private、unlisted 或 public。" },
        400
      );
    }
    visibility = body.visibility;
  }

  const countRow = await env.USER_DB.prepare("SELECT COUNT(*) AS cnt FROM playlists WHERE owner_user_id = ?")
    .bind(auth.userId)
    .first();
  if (Number(countRow?.cnt || 0) >= MAX_PLAYLISTS_PER_USER) {
    return aiJsonResponse({ error: "playlist_limit_reached", max: MAX_PLAYLISTS_PER_USER }, 409);
  }

  const rawInitialList = Array.isArray(body.tracks)
    ? body.tracks
    : Array.isArray(body.initial_items)
      ? body.initial_items
      : body.initial_item && typeof body.initial_item === "object"
        ? [body.initial_item]
        : [];

  const initialItems = [];
  const seenKeys = new Set();
  for (let i = 0; i < Math.min(rawInitialList.length, MAX_ITEMS_PER_PLAYLIST); i++) {
    const parsedItem = prepareAiIncomingTrack(rawInitialList[i]);
    if (parsedItem.error) {
      return aiJsonResponse({ error: parsedItem.error, failed_index: i }, 400);
    }
    const dedupeKey = trackDedupeKeyFromSanitized(parsedItem.value);
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    initialItems.push(parsedItem.value);
  }

  const now = Math.floor(Date.now() / 1000);
  const playlistId = makePrefixedId("pl");
  const createdItemRows = initialItems.map((it, idx) => ({
    id: makePrefixedId("pli"),
    playlist_id: playlistId,
    video_id: it.videoId,
    track_index: it.trackIndex,
    song_id: it.songId,
    base_start_seconds: it.baseStart,
    base_end_seconds: it.baseEnd,
    custom_start_seconds: it.customStart,
    custom_end_seconds: it.customEnd,
    title_snapshot: it.title,
    artist_snapshot: it.artist,
    channel_id_snapshot: it.channelId,
    channel_name_snapshot: it.channelName,
    singers_json: it.singersJson,
    sort_order: idx,
    created_at: now,
    updated_at: now,
  }));

  const itemsJsonStr = JSON.stringify(createdItemRows.map(compactItemForStorage));
  if (itemsJsonStr.length > MAX_ITEMS_JSON_BYTES) {
    return aiJsonResponse({ error: "playlist_storage_limit_reached" }, 409);
  }
  const summary = computeSummaryFromItems(createdItemRows);

  await env.USER_DB.prepare(
    `INSERT INTO playlists
       (id, owner_user_id, title, description, visibility, cover_video_id, item_count, total_duration_seconds, voice_source, voice_config_json, items_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'none', '{}', ?, ?, ?)`
  )
    .bind(
      playlistId,
      auth.userId,
      title,
      description,
      visibility,
      summary.coverVideoId,
      summary.itemCount,
      summary.totalDuration,
      itemsJsonStr,
      now,
      now
    )
    .run();

  if (visibility === "public") {
    await purgePlaylistEdgeCache(playlistId);
  }

  const shareUrl = buildPlaylistShareUrl(playlistId);
  const playlistObj = serializeAiPlaylist(
    {
      id: playlistId,
      owner_user_id: auth.userId,
      title,
      description,
      visibility,
      cover_video_id: summary.coverVideoId,
      item_count: summary.itemCount,
      total_duration_seconds: summary.totalDuration,
      voice_source: "none",
      voice_config_json: "{}",
      created_at: now,
      updated_at: now,
    },
    auth.userId,
    url
  );

  return aiJsonResponse(
    {
      ok: true,
      id: playlistId,
      playlist_id: playlistId,
      share_url: shareUrl,
      item_count: summary.itemCount,
      added_count: createdItemRows.length,
      added_ids: createdItemRows.map((r) => r.id),
      playlist: playlistObj,
      tracks: createdItemRows.map((r, idx) => serializeAiTrackItem(r, idx)),
      items: createdItemRows.map(serializePlaylistItemRow),
    },
    201
  );
}

async function handleGetAiPlaylistDetail(request, env, url, playlistId) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return aiJsonResponse({ error: "invalid_playlist_id" }, 400);

  const auth = await resolveAiOrSessionAuth(request, env);
  if (auth.invalidToken) {
    return aiJsonResponse(
      { error: "invalid_ai_token", hint: "AI Token 無效、已過期或已撤銷，請至 https://holodocchi.com/me/ 重新產生。" },
      401
    );
  }

  const plRow = await env.USER_DB.prepare(`SELECT ${PLAYLIST_META_COLS} FROM playlists WHERE id = ?`)
    .bind(playlistId)
    .first();
  if (!plRow) return aiJsonResponse({ error: "playlist_not_found" }, 404);

  const isOwner = Boolean(auth.userId && auth.userId === plRow.owner_user_id);
  if (plRow.visibility === "private" && !isOwner) {
    return aiJsonResponse(
      {
        error: auth.userId ? "forbidden" : "unauthorized",
        hint: "此歌單為私人歌單，請以擁有者 Session 或 Authorization: Bearer <AI Token> 呼叫。",
      },
      auth.userId ? 403 : 401
    );
  }

  const shareUrl = buildPlaylistShareUrl(plRow.id);
  return aiJsonResponse({
    ok: true,
    share_url: shareUrl,
    playlist: {
      ...serializeAiPlaylist(plRow, auth.userId, url),
      can_edit: isOwner,
      auth_method: auth.authMethod,
    },
  });
}

async function handlePatchAiPlaylist(request, env, url, playlistId) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return aiJsonResponse({ error: "invalid_playlist_id" }, 400);

  const { auth, errorResponse } = await requireAiUserAuth(request, env, url, true);
  if (errorResponse) return errorResponse;

  const plRow = await env.USER_DB.prepare(`SELECT ${PLAYLIST_META_COLS} FROM playlists WHERE id = ?`)
    .bind(playlistId)
    .first();
  if (!plRow) return aiJsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== auth.userId) {
    return aiJsonResponse({ error: "forbidden", hint: "只有歌單擁有者可以修改歌單資訊。" }, 403);
  }

  const body = await parseJsonBody(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return aiJsonResponse({ error: "invalid_json" }, 400);
  }

  const hasUpdatableField =
    body.title !== undefined || body.description !== undefined || body.visibility !== undefined;
  if (!hasUpdatableField) {
    return aiJsonResponse(
      { error: "no_fields_to_update", hint: "請至少提供 title、description 或 visibility 其中一項。" },
      400
    );
  }

  const nextTitle = body.title !== undefined ? cleanLine(body.title, 80) : plRow.title;
  if (!nextTitle) {
    return aiJsonResponse({ error: "title_required", hint: "歌單名稱 title 不可為空。" }, 400);
  }

  const nextDesc =
    body.description !== undefined ? cleanMultiline(body.description, 400) : plRow.description || "";

  let nextVis = plRow.visibility || "private";
  if (body.visibility !== undefined) {
    if (!VALID_VISIBILITIES.has(body.visibility)) {
      return aiJsonResponse(
        { error: "invalid_visibility", hint: "visibility 僅支援 private、unlisted 或 public。" },
        400
      );
    }
    nextVis = body.visibility;
  }

  const now = Math.floor(Date.now() / 1000);
  await env.USER_DB.prepare(
    `UPDATE playlists
     SET title = ?, description = ?, visibility = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(nextTitle, nextDesc, nextVis, now, playlistId)
    .run();

  await purgePlaylistEdgeCache(playlistId);

  const shareUrl = buildPlaylistShareUrl(playlistId);
  return aiJsonResponse({
    ok: true,
    playlist_id: playlistId,
    share_url: shareUrl,
    playlist: serializeAiPlaylist(
      {
        ...plRow,
        title: nextTitle,
        description: nextDesc,
        visibility: nextVis,
        updated_at: now,
      },
      auth.userId,
      url
    ),
  });
}

async function handleDeleteAiPlaylist(request, env, url, playlistId) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return aiJsonResponse({ error: "invalid_playlist_id" }, 400);

  const { auth, errorResponse } = await requireAiUserAuth(request, env, url, true);
  if (errorResponse) return errorResponse;

  const plRow = await env.USER_DB.prepare("SELECT id, owner_user_id FROM playlists WHERE id = ?")
    .bind(playlistId)
    .first();
  if (!plRow) return aiJsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== auth.userId) {
    return aiJsonResponse({ error: "forbidden", hint: "只有歌單擁有者可以刪除歌單。" }, 403);
  }

  await env.USER_DB.batch([
    env.USER_DB.prepare("DELETE FROM playlist_items WHERE playlist_id = ?").bind(playlistId),
    env.USER_DB.prepare("DELETE FROM playlists WHERE id = ?").bind(playlistId),
  ]);
  await purgePlaylistEdgeCache(playlistId);

  return aiJsonResponse({
    ok: true,
    deleted: playlistId,
    playlist_id: playlistId,
  });
}

async function handleGetAiPlaylistTracks(request, env, url, playlistId) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return aiJsonResponse({ error: "invalid_playlist_id" }, 400);

  const auth = await resolveAiOrSessionAuth(request, env);
  if (auth.invalidToken) {
    return aiJsonResponse(
      { error: "invalid_ai_token", hint: "AI Token 無效、已過期或已撤銷，請至 https://holodocchi.com/me/ 重新產生。" },
      401
    );
  }

  const plRow = await env.USER_DB.prepare(
    "SELECT id, owner_user_id, title, visibility, item_count, total_duration_seconds, items_json, updated_at FROM playlists WHERE id = ?"
  )
    .bind(playlistId)
    .first();

  if (!plRow) return aiJsonResponse({ error: "playlist_not_found" }, 404);

  const isOwner = Boolean(auth.userId && auth.userId === plRow.owner_user_id);
  if (plRow.visibility === "private" && !isOwner) {
    return aiJsonResponse(
      {
        error: auth.userId ? "forbidden" : "unauthorized",
        hint: "此歌單為私人歌單，請以擁有者 Session 或 Authorization: Bearer <AI Token> 呼叫。",
      },
      auth.userId ? 403 : 401
    );
  }

  const includeBoundaries = url.searchParams.get("include_boundaries") !== "0";
  const videoFilter = String(url.searchParams.get("video_id") || "").trim();
  const maxLimit = includeBoundaries ? MAX_LIMIT_WITH_BOUNDARIES : MAX_LIMIT_WITHOUT_BOUNDARIES;
  const defaultLimit = includeBoundaries ? DEFAULT_LIMIT_WITH_BOUNDARIES : 200;

  const rawOffset = Number(url.searchParams.get("offset") ?? 0);
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;
  const rawLimit = Number(url.searchParams.get("limit") ?? defaultLimit);
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(maxLimit, Math.floor(rawLimit)) : defaultLimit;

  let allItems = await loadPlaylistItemRows(env, plRow);
  if (videoFilter && VIDEO_ID_RE.test(videoFilter)) {
    allItems = allItems.filter((r) => r.video_id === videoFilter);
  }

  const totalTracks = allItems.length;
  const pageItems = allItems.slice(offset, offset + limit);

  const cuesByVideo = new Map();
  let subtitleFetchTruncated = false;
  if (includeBoundaries && pageItems.length > 0) {
    const uniqueVideos = [];
    const seen = new Set();
    for (const r of pageItems) {
      if (r.video_id && !seen.has(r.video_id)) {
        seen.add(r.video_id);
        uniqueVideos.push(r.video_id);
      }
    }
    const toFetch = uniqueVideos.slice(0, MAX_SUBTITLE_FETCHES_PER_REQ);
    if (uniqueVideos.length > MAX_SUBTITLE_FETCHES_PER_REQ) {
      subtitleFetchTruncated = true;
    }
    const fetched = await Promise.all(
      toFetch.map(async (vid) => [vid, await fetchVideoSubtitleCues(vid)])
    );
    for (const [vid, subInfo] of fetched) {
      cuesByVideo.set(vid, subInfo);
    }
  }

  const missingMap = new Map();
  let subtitledTrackCount = 0;

  const tracks = pageItems.map((row, idx) => {
    const win = computeEffectiveItemWindow(row);
    const vid = row.video_id;
    const subInfo = includeBoundaries ? cuesByVideo.get(vid) || { cues: null, source: "none", url: null } : null;
    const cues = subInfo?.cues || null;
    const hasSubtitles = Boolean(cues);
    if (hasSubtitles) subtitledTrackCount += 1;

    const boundaryHints = hasSubtitles
      ? computeTrackBoundaryHints(cues, win.effectiveStart, win.effectiveEnd)
      : null;

    if (includeBoundaries && !hasSubtitles && vid) {
      let entry = missingMap.get(vid);
      if (!entry) {
        entry = {
          video_id: vid,
          youtube_url: `https://www.youtube.com/watch?v=${vid}`,
          track_ids: [],
        };
        missingMap.set(vid, entry);
      }
      entry.track_ids.push(row.id);
    }

    const searchWindow = {
      around_start_sec: [round1(Math.max(0, win.effectiveStart - 30)), round1(win.effectiveStart + 45)],
      around_end_sec:
        win.effectiveEnd !== null
          ? [round1(Math.max(0, win.effectiveEnd - 30)), round1(win.effectiveEnd + 30)]
          : null,
    };

    return {
      track_id: row.id,
      index: offset + idx,
      title: row.title_snapshot || "",
      artist: row.artist_snapshot || "",
      video_id: vid,
      channel_name: row.channel_name_snapshot || "",
      youtube_url: `https://www.youtube.com/watch?v=${vid}&t=${Math.floor(win.effectiveStart)}s`,
      base_start_seconds: win.baseStart,
      base_end_seconds: win.baseEnd,
      custom_start_seconds: win.hasCustomStart ? round1(row.custom_start_seconds) : null,
      custom_end_seconds: win.hasCustomEnd ? round1(row.custom_end_seconds) : null,
      effective_start_seconds: round1(win.effectiveStart),
      effective_end_seconds: win.effectiveEnd !== null ? round1(win.effectiveEnd) : null,
      has_subtitles: includeBoundaries ? hasSubtitles : null,
      subtitle_source: includeBoundaries ? subInfo.source : null,
      transcript_url: includeBoundaries ? subInfo.url : null,
      boundary_hints: boundaryHints,
      ...(includeBoundaries && !hasSubtitles ? { search_window: searchWindow } : {}),
    };
  });

  const nextOffset = offset + pageItems.length < totalTracks ? offset + pageItems.length : null;
  const nextPageUrl =
    nextOffset !== null
      ? `${url.origin}/ai/v1/playlists/${playlistId}/tracks?offset=${nextOffset}&limit=${limit}${
          includeBoundaries ? "" : "&include_boundaries=0"
        }${videoFilter ? `&video_id=${encodeURIComponent(videoFilter)}` : ""}`
      : null;

  const shareUrl = buildPlaylistShareUrl(plRow.id);

  return aiJsonResponse({
    ok: true,
    share_url: shareUrl,
    playlist: {
      id: plRow.id,
      title: plRow.title,
      visibility: plRow.visibility,
      total_tracks: totalTracks,
      item_count: Number(plRow.item_count ?? totalTracks),
      share_url: shareUrl,
      can_edit: isOwner,
      auth_method: auth.authMethod,
      updated_at: Number(plRow.updated_at || 0),
    },
    pagination: {
      offset,
      limit,
      returned: tracks.length,
      total: totalTracks,
      next_offset: nextOffset,
      next_page_url: nextPageUrl,
    },
    subtitle_coverage: includeBoundaries
      ? {
          subtitled_tracks_in_page: subtitledTrackCount,
          missing_subtitle_tracks_in_page: tracks.length - subtitledTrackCount,
          subtitle_fetch_truncated: subtitleFetchTruncated,
          missing_subtitle_videos: Array.from(missingMap.values()),
        }
      : null,
    tracks,
    patch_endpoint: `${url.origin}/ai/v1/playlists/${playlistId}/tracks`,
  });
}

async function handleAddAiPlaylistTracks(request, env, url, playlistId) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return aiJsonResponse({ error: "invalid_playlist_id" }, 400);

  const { auth, errorResponse } = await requireAiUserAuth(request, env, url, true);
  if (errorResponse) return errorResponse;

  const plRow = await env.USER_DB.prepare(
    "SELECT id, owner_user_id, item_count, items_json FROM playlists WHERE id = ?"
  )
    .bind(playlistId)
    .first();
  if (!plRow) return aiJsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== auth.userId) {
    return aiJsonResponse({ error: "forbidden", hint: "只有歌單擁有者可以新增曲目。" }, 403);
  }

  const body = await parseJsonBody(request);
  if (!body || typeof body !== "object") {
    return aiJsonResponse({ error: "invalid_json" }, 400);
  }

  let isBatch = false;
  let rawList = [];
  if (Array.isArray(body)) {
    isBatch = true;
    rawList = body;
  } else if ("tracks" in body) {
    if (!Array.isArray(body.tracks)) {
      return aiJsonResponse(
        {
          error: "tracks_required",
          hint: 'tracks 必須為非空陣列，例如：{ "tracks": [{ "video_id": "...", "start_seconds": 120, "title": "..." }] }',
        },
        400
      );
    }
    isBatch = true;
    rawList = body.tracks;
  } else if ("items" in body) {
    if (!Array.isArray(body.items)) {
      return aiJsonResponse({ error: "tracks_required", hint: "items 必須為非空陣列。" }, 400);
    }
    isBatch = true;
    rawList = body.items;
  } else if (body.track && typeof body.track === "object" && !Array.isArray(body.track)) {
    rawList = [body.track];
  } else if (body.item && typeof body.item === "object" && !Array.isArray(body.item)) {
    rawList = [body.item];
  } else {
    rawList = [body];
  }

  if (rawList.length === 0) {
    return aiJsonResponse({ error: "tracks_required", hint: "請提供至少一首曲目。" }, 400);
  }

  const existingRows = await loadPlaylistItemRows(env, plRow);
  const remainingSlots = Math.max(0, MAX_ITEMS_PER_PLAYLIST - existingRows.length);
  if (remainingSlots === 0) {
    return aiJsonResponse({ error: "playlist_item_limit_reached", max: MAX_ITEMS_PER_PLAYLIST }, 409);
  }

  const parsedItems = [];
  for (let i = 0; i < rawList.length; i++) {
    const parsed = prepareAiIncomingTrack(rawList[i]);
    if (parsed.error) {
      return aiJsonResponse(
        isBatch ? { error: parsed.error, failed_index: i } : { error: parsed.error },
        400
      );
    }
    parsedItems.push(parsed.value);
  }

  const shouldDedupe = isBatch ? body.allow_duplicates !== true : body.dedupe === true;
  const existingKeys = shouldDedupe ? new Set(existingRows.map(trackDedupeKeyFromRow)) : null;

  const now = Math.floor(Date.now() / 1000);
  const createdRows = [];
  let skippedCount = 0;
  let truncatedCount = 0;

  for (const it of parsedItems) {
    if (shouldDedupe) {
      const key = trackDedupeKeyFromSanitized(it);
      if (existingKeys.has(key)) {
        skippedCount += 1;
        continue;
      }
      if (createdRows.length >= remainingSlots) {
        truncatedCount += 1;
        continue;
      }
      existingKeys.add(key);
    } else if (createdRows.length >= remainingSlots) {
      truncatedCount += 1;
      continue;
    }

    createdRows.push({
      id: makePrefixedId("pli"),
      playlist_id: playlistId,
      video_id: it.videoId,
      track_index: it.trackIndex,
      song_id: it.songId,
      base_start_seconds: it.baseStart,
      base_end_seconds: it.baseEnd,
      custom_start_seconds: it.customStart,
      custom_end_seconds: it.customEnd,
      title_snapshot: it.title,
      artist_snapshot: it.artist,
      channel_id_snapshot: it.channelId,
      channel_name_snapshot: it.channelName,
      singers_json: it.singersJson,
      sort_order: existingRows.length + createdRows.length,
      created_at: now,
      updated_at: now,
    });
  }

  let summary = null;
  if (createdRows.length > 0) {
    const nextItems = [...existingRows, ...createdRows];
    const saved = await savePlaylistItemsSingleRow(env, playlistId, nextItems, now);
    if (saved.error) return aiJsonResponse({ error: saved.error }, 409);
    summary = saved.summary;
  } else {
    summary = computeSummaryFromItems(existingRows);
  }

  const baseIdx = existingRows.length;
  const serializedTracks = createdRows.map((r, i) => serializeAiTrackItem(r, baseIdx + i));
  const serializedItems = createdRows.map(serializePlaylistItemRow);
  const shareUrl = buildPlaylistShareUrl(playlistId);

  return aiJsonResponse(
    {
      ok: true,
      playlist_id: playlistId,
      share_url: shareUrl,
      id: createdRows.length === 1 ? createdRows[0].id : null,
      added_ids: createdRows.map((r) => r.id),
      added_count: createdRows.length,
      skipped_count: skippedCount,
      truncated_count: truncatedCount,
      item_count: summary.itemCount,
      total_duration_seconds: summary.totalDuration,
      ...(createdRows.length === 1 ? { track: serializedTracks[0], item: serializedItems[0] } : {}),
      tracks: serializedTracks,
      items: serializedItems,
      playlist_summary: summary,
    },
    createdRows.length > 0 ? 201 : 200
  );
}

async function handlePatchAiPlaylistTracks(request, env, url, playlistId) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return aiJsonResponse({ error: "invalid_playlist_id" }, 400);

  const auth = await resolveAiOrSessionAuth(request, env);
  if (auth.invalidToken) {
    return aiJsonResponse(
      { error: "invalid_ai_token", hint: "AI Token 無效、已過期或已撤銷，請至 https://holodocchi.com/me/ 重新產生。" },
      401
    );
  }
  if (!auth.userId) {
    return aiJsonResponse(
      {
        error: "unauthorized",
        hint: "請帶入 Authorization: Bearer <AI Token>（可於 https://holodocchi.com/me/ 產生），或於已登入的同源瀏覽器分頁呼叫。",
      },
      401
    );
  }
  if (auth.authMethod === "session" && !isSameOriginMutation(request, url)) {
    return aiJsonResponse({ error: "forbidden_origin" }, 403);
  }

  const plRow = await env.USER_DB.prepare("SELECT id, owner_user_id, items_json FROM playlists WHERE id = ?")
    .bind(playlistId)
    .first();
  if (!plRow) return aiJsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== auth.userId) {
    return aiJsonResponse({ error: "forbidden", hint: "只有歌單擁有者可以修改切點。" }, 403);
  }

  const body = await parseJsonBody(request);
  const rawUpdates = Array.isArray(body?.updates)
    ? body.updates
    : Array.isArray(body?.tracks)
      ? body.tracks
      : null;

  if (!rawUpdates || rawUpdates.length === 0) {
    return aiJsonResponse(
      {
        error: "invalid_updates",
        hint: '請提供非空的 updates 陣列，例如：{ "updates": [{ "track_id": "pli_xxx", "start_seconds": 162.5, "end_seconds": 348.9 }] }',
      },
      400
    );
  }
  if (rawUpdates.length > MAX_BATCH_UPDATES) {
    return aiJsonResponse(
      {
        error: "too_many_updates",
        max_batch_size: MAX_BATCH_UPDATES,
        hint: `單次最多批次更新 ${MAX_BATCH_UPDATES} 首，請分批呼叫。`,
      },
      400
    );
  }

  const allItems = await loadPlaylistItemRows(env, plRow);
  const indexById = new Map();
  for (let i = 0; i < allItems.length; i++) {
    indexById.set(allItems[i].id, i);
  }

  const nextItems = allItems.slice();
  const now = Math.floor(Date.now() / 1000);
  const extraStmts = [];
  const results = [];
  let updatedCount = 0;
  let failedCount = 0;

  for (const raw of rawUpdates) {
    const trackId = String(raw?.track_id || raw?.id || "").trim();
    if (!ITEM_ID_RE.test(trackId)) {
      failedCount += 1;
      results.push({ track_id: trackId || null, ok: false, error: "invalid_track_id" });
      continue;
    }
    const idx = indexById.get(trackId);
    if (idx === undefined) {
      failedCount += 1;
      results.push({ track_id: trackId, ok: false, error: "track_not_found" });
      continue;
    }

    const itemRow = nextItems[idx];
    const baseStart = Number(itemRow.base_start_seconds || 0);
    const baseEnd =
      itemRow.base_end_seconds !== null && itemRow.base_end_seconds !== undefined
        ? Number(itemRow.base_end_seconds)
        : null;

    let nextCustomStart =
      itemRow.custom_start_seconds !== null && itemRow.custom_start_seconds !== undefined
        ? Number(itemRow.custom_start_seconds)
        : null;
    let nextCustomEnd =
      itemRow.custom_end_seconds !== null && itemRow.custom_end_seconds !== undefined
        ? Number(itemRow.custom_end_seconds)
        : null;

    const hasStartField = "start_seconds" in raw || "custom_start_seconds" in raw;
    const hasEndField = "end_seconds" in raw || "custom_end_seconds" in raw;
    if (!hasStartField && !hasEndField) {
      failedCount += 1;
      results.push({ track_id: trackId, ok: false, error: "missing_start_or_end_seconds" });
      continue;
    }

    if (hasStartField) {
      const startVal = "start_seconds" in raw ? raw.start_seconds : raw.custom_start_seconds;
      if (startVal === null || startVal === "") {
        nextCustomStart = null;
      } else {
        const parsedStart = clampSec(startVal, 0, MAX_VIDEO_SECONDS);
        if (parsedStart === null) {
          failedCount += 1;
          results.push({ track_id: trackId, ok: false, error: "invalid_start_seconds" });
          continue;
        }
        nextCustomStart = parsedStart === baseStart ? null : parsedStart;
      }
    }

    if (hasEndField) {
      const endVal = "end_seconds" in raw ? raw.end_seconds : raw.custom_end_seconds;
      if (endVal === null || endVal === "") {
        nextCustomEnd = null;
      } else {
        const parsedEnd = clampSec(endVal, 0.1, MAX_VIDEO_SECONDS);
        if (parsedEnd === null) {
          failedCount += 1;
          results.push({ track_id: trackId, ok: false, error: "invalid_end_seconds" });
          continue;
        }
        nextCustomEnd = baseEnd !== null && parsedEnd === baseEnd ? null : parsedEnd;
      }
    }

    const effectiveStart = nextCustomStart !== null ? nextCustomStart : baseStart;
    const effectiveEnd = nextCustomEnd !== null ? nextCustomEnd : baseEnd;
    if (effectiveEnd !== null && effectiveEnd <= effectiveStart) {
      failedCount += 1;
      results.push({ track_id: trackId, ok: false, error: "end_must_exceed_start" });
      continue;
    }

    const cal = evaluateTimestampCalibration({
      baseStartSeconds: baseStart,
      baseEndSeconds: baseEnd,
      customStartSeconds: nextCustomStart,
      customEndSeconds: nextCustomEnd,
    });
    if (cal.action === "record") {
      extraStmts.push(
        env.USER_DB.prepare(
          `INSERT INTO timestamp_feedbacks
             (video_id, base_start_seconds, user_id, track_index, song_id, base_end_seconds, suggested_start_seconds, suggested_end_seconds, start_delta_seconds, end_delta_seconds, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(video_id, base_start_seconds, user_id) DO UPDATE SET
             track_index = excluded.track_index,
             song_id = excluded.song_id,
             base_end_seconds = excluded.base_end_seconds,
             suggested_start_seconds = excluded.suggested_start_seconds,
             suggested_end_seconds = excluded.suggested_end_seconds,
             start_delta_seconds = excluded.start_delta_seconds,
             end_delta_seconds = excluded.end_delta_seconds,
             updated_at = excluded.updated_at`
        ).bind(
          itemRow.video_id,
          baseStart,
          auth.userId,
          Number(itemRow.track_index || 1),
          itemRow.song_id || "",
          baseEnd,
          cal.suggestedStart,
          cal.suggestedEnd,
          cal.startDelta,
          cal.endDelta,
          now
        )
      );
    } else if (cal.action === "clear" || (cal.action === "skip" && cal.reason === "outside_calibration_threshold")) {
      extraStmts.push(
        env.USER_DB.prepare(
          "DELETE FROM timestamp_feedbacks WHERE video_id = ? AND base_start_seconds = ? AND user_id = ?"
        ).bind(itemRow.video_id, baseStart, auth.userId)
      );
    }

    nextItems[idx] = {
      ...itemRow,
      custom_start_seconds: nextCustomStart,
      custom_end_seconds: nextCustomEnd,
      updated_at: now,
    };
    updatedCount += 1;
    results.push({
      track_id: trackId,
      ok: true,
      effective_start_seconds: round1(effectiveStart),
      effective_end_seconds: effectiveEnd !== null ? round1(effectiveEnd) : null,
      custom_start_seconds: nextCustomStart,
      custom_end_seconds: nextCustomEnd,
    });
  }

  let playlistSummary = null;
  if (updatedCount > 0) {
    const saved = await savePlaylistItemsSingleRow(env, playlistId, nextItems, now, extraStmts);
    if (saved.error) {
      return aiJsonResponse({ error: saved.error }, 409);
    }
    playlistSummary = saved.summary;
  }

  return aiJsonResponse({
    ok: failedCount === 0,
    partial: updatedCount > 0 && failedCount > 0,
    playlist_id: playlistId,
    share_url: buildPlaylistShareUrl(playlistId),
    updated_count: updatedCount,
    failed_count: failedCount,
    item_count: playlistSummary ? playlistSummary.itemCount : allItems.length,
    results,
    playlist_summary: playlistSummary,
  });
}

async function handleDeleteAiPlaylistTracks(request, env, url, playlistId) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return aiJsonResponse({ error: "invalid_playlist_id" }, 400);

  const { auth, errorResponse } = await requireAiUserAuth(request, env, url, true);
  if (errorResponse) return errorResponse;

  const plRow = await env.USER_DB.prepare("SELECT id, owner_user_id, items_json FROM playlists WHERE id = ?")
    .bind(playlistId)
    .first();
  if (!plRow) return aiJsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== auth.userId) {
    return aiJsonResponse({ error: "forbidden", hint: "只有歌單擁有者可以移除曲目。" }, 403);
  }

  const body = await parseJsonBody(request);
  let rawIds = Array.isArray(body?.item_ids)
    ? body.item_ids
    : Array.isArray(body?.track_ids)
      ? body.track_ids
      : null;

  if (!rawIds) {
    const queryIds = String(url.searchParams.get("item_ids") || "").trim();
    if (queryIds) rawIds = queryIds.split(",");
  }

  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    return aiJsonResponse(
      {
        error: "invalid_item_ids",
        hint: '請提供非空的 item_ids 陣列，例如：{ "item_ids": ["pli_xxx"] }',
      },
      400
    );
  }

  const requestedIds = [];
  const seenRequested = new Set();
  let validFormatCount = 0;
  for (const x of rawIds) {
    const id = String(x || "").trim();
    if (!id || seenRequested.has(id)) continue;
    seenRequested.add(id);
    requestedIds.push(id);
    if (ITEM_ID_RE.test(id)) validFormatCount += 1;
  }

  if (validFormatCount === 0) {
    return aiJsonResponse(
      {
        error: "invalid_item_ids",
        hint: 'item_ids 內必須包含有效的曲目 ID（格式 pli_...）。',
      },
      400
    );
  }

  const existingRows = await loadPlaylistItemRows(env, plRow);
  const existingIdSet = new Set(existingRows.map((r) => r.id));

  const deletedIds = [];
  const notFoundIds = [];
  const removeSet = new Set();
  for (const id of requestedIds) {
    if (ITEM_ID_RE.test(id) && existingIdSet.has(id)) {
      removeSet.add(id);
      deletedIds.push(id);
    } else {
      notFoundIds.push(id);
    }
  }

  let summary = null;
  if (deletedIds.length > 0) {
    const nextItems = existingRows.filter((r) => !removeSet.has(r.id));
    const now = Math.floor(Date.now() / 1000);
    const saved = await savePlaylistItemsSingleRow(env, playlistId, nextItems, now);
    if (saved.error) return aiJsonResponse({ error: saved.error }, 409);
    summary = saved.summary;
  } else {
    summary = computeSummaryFromItems(existingRows);
  }

  return aiJsonResponse({
    ok: true,
    playlist_id: playlistId,
    share_url: buildPlaylistShareUrl(playlistId),
    deleted_count: deletedIds.length,
    deleted_ids: deletedIds,
    not_found_ids: notFoundIds,
    item_count: summary.itemCount,
    total_duration_seconds: summary.totalDuration,
    playlist_summary: summary,
  });
}

async function handleReorderAiPlaylistTracks(request, env, url, playlistId) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return aiJsonResponse({ error: "invalid_playlist_id" }, 400);

  const { auth, errorResponse } = await requireAiUserAuth(request, env, url, true);
  if (errorResponse) return errorResponse;

  const plRow = await env.USER_DB.prepare("SELECT id, owner_user_id, items_json FROM playlists WHERE id = ?")
    .bind(playlistId)
    .first();
  if (!plRow) return aiJsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== auth.userId) {
    return aiJsonResponse({ error: "forbidden", hint: "只有歌單擁有者可以調整曲目順序。" }, 403);
  }

  const body = await parseJsonBody(request);
  const rawIds = Array.isArray(body?.item_ids)
    ? body.item_ids
    : Array.isArray(body?.track_ids)
      ? body.track_ids
      : [];
  const orderedIds = rawIds.map((x) => String(x || "").trim()).filter((x) => ITEM_ID_RE.test(x));
  if (orderedIds.length === 0) {
    return aiJsonResponse(
      {
        error: "invalid_item_ids",
        hint: '請提供非空的 item_ids 陣列，例如：{ "item_ids": ["pli_xxx", "pli_yyy"] }',
      },
      400
    );
  }

  const existingRows = await loadPlaylistItemRows(env, plRow);
  const byId = new Map(existingRows.map((r) => [r.id, r]));

  const reordered = [];
  const seen = new Set();
  for (const id of orderedIds) {
    if (byId.has(id) && !seen.has(id)) {
      seen.add(id);
      reordered.push(byId.get(id));
    }
  }
  if (existingRows.length > 0 && seen.size === 0) {
    return aiJsonResponse(
      { error: "no_matching_item_ids", hint: "提供的 item_ids 皆不在目前歌單中。" },
      400
    );
  }
  for (const row of existingRows) {
    if (!seen.has(row.id)) reordered.push(row);
  }

  const now = Math.floor(Date.now() / 1000);
  const saved = await savePlaylistItemsSingleRow(env, playlistId, reordered, now);
  if (saved.error) return aiJsonResponse({ error: saved.error }, 409);

  return aiJsonResponse({
    ok: true,
    playlist_id: playlistId,
    share_url: buildPlaylistShareUrl(playlistId),
    item_count: saved.summary.itemCount,
    total_duration_seconds: saved.summary.totalDuration,
    item_ids: reordered.map((r) => r.id),
    playlist_summary: saved.summary,
  });
}

export async function handleAiPlaylistsApiRoute(request, env, url) {
  const { pathname } = url;
  const method = request.method;

  if (pathname === "/ai/v1/playlists" || pathname === "/ai/v1/playlists/") {
    if (method === "OPTIONS") return corsPreflightResponse("GET, POST, OPTIONS");
    if (method === "GET") return handleListAiPlaylists(request, env, url);
    if (method === "POST") return handleCreateAiPlaylist(request, env, url);
    return aiJsonResponse({ error: "method_not_allowed" }, 405, { allow: "GET, POST, OPTIONS" });
  }

  const tracksMatch = pathname.match(/^\/ai\/v1\/playlists\/([^/]+)\/tracks\/?$/);
  if (tracksMatch) {
    const playlistId = tracksMatch[1];
    if (method === "OPTIONS") return corsPreflightResponse("GET, POST, PATCH, DELETE, OPTIONS");
    if (!PLAYLIST_ID_RE.test(playlistId)) return aiJsonResponse({ error: "invalid_playlist_id" }, 400);
    if (method === "GET") return handleGetAiPlaylistTracks(request, env, url, playlistId);
    if (method === "POST") return handleAddAiPlaylistTracks(request, env, url, playlistId);
    if (method === "PATCH") return handlePatchAiPlaylistTracks(request, env, url, playlistId);
    if (method === "DELETE") return handleDeleteAiPlaylistTracks(request, env, url, playlistId);
    return aiJsonResponse({ error: "method_not_allowed" }, 405, {
      allow: "GET, POST, PATCH, DELETE, OPTIONS",
    });
  }

  const orderMatch = pathname.match(/^\/ai\/v1\/playlists\/([^/]+)\/order\/?$/);
  if (orderMatch) {
    const playlistId = orderMatch[1];
    if (method === "OPTIONS") return corsPreflightResponse("PUT, OPTIONS");
    if (!PLAYLIST_ID_RE.test(playlistId)) return aiJsonResponse({ error: "invalid_playlist_id" }, 400);
    if (method === "PUT") return handleReorderAiPlaylistTracks(request, env, url, playlistId);
    return aiJsonResponse({ error: "method_not_allowed" }, 405, { allow: "PUT, OPTIONS" });
  }

  const singleMatch = pathname.match(/^\/ai\/v1\/playlists\/([^/]+)\/?$/);
  if (singleMatch) {
    const playlistId = singleMatch[1];
    if (method === "OPTIONS") return corsPreflightResponse("GET, PATCH, DELETE, OPTIONS");
    if (!PLAYLIST_ID_RE.test(playlistId)) return aiJsonResponse({ error: "invalid_playlist_id" }, 400);
    if (method === "GET") return handleGetAiPlaylistDetail(request, env, url, playlistId);
    if (method === "PATCH") return handlePatchAiPlaylist(request, env, url, playlistId);
    if (method === "DELETE") return handleDeleteAiPlaylist(request, env, url, playlistId);
    return aiJsonResponse({ error: "method_not_allowed" }, 405, {
      allow: "GET, PATCH, DELETE, OPTIONS",
    });
  }

  return null;
}
