/* HoloDocchi AI Operational API — Playlist Tracks Batch Read (with Transcript Boundary Hints) & Batch Patch
 *
 * Endpoints:
 *   GET   /ai/v1/playlists/{id}/tracks?offset=0&limit=50&include_boundaries=1&video_id=...
 *   PATCH /ai/v1/playlists/{id}/tracks
 *
 * Auth:
 *   - Read: public/unlisted playlists are readable without auth; private playlists require owner auth.
 *   - Write (PATCH): requires owner auth via either:
 *       1) `Authorization: Bearer hdat_...` (or `X-HoloDocchi-Token: hdat_...`) issued at /me/
 *       2) Browser `hv_session` cookie with same-origin CSRF check
 */

import {
  PLAYLIST_ID_RE,
  ITEM_ID_RE,
  MAX_VIDEO_SECONDS,
  loadPlaylistItemRows,
  computeEffectiveItemWindow,
  clampSec,
  evaluateTimestampCalibration,
  savePlaylistItemsSingleRow,
} from "./music-playlists-api.js";
import {
  resolveAiOrSessionAuth,
  isSameOriginMutation,
  parseJsonBody,
  jsonResponse,
} from "./user-auth-api.js";

const VOD_SUBTITLE_BASE = "https://holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev";
const RAW_TRANSCRIPT_BASE = "https://holoviewer-raw-transcripts-static-assets.singlebagel.workers.dev";
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const MAX_BATCH_UPDATES = 200;
const MAX_SUBTITLE_FETCHES_PER_REQ = 30;
const DEFAULT_LIMIT_WITH_BOUNDARIES = 50;
const MAX_LIMIT_WITH_BOUNDARIES = 100;
const MAX_LIMIT_WITHOUT_BOUNDARIES = 500;

const MUSIC_MARKER_RE = /^[\s\[\(（【]*(?:音樂|音楽|唱歌|歌聲|歌声|演奏|bgm|music|singing|♪|♫|🎵|🎶)+[\s\]\)）】]*$/i;
const MUSIC_NOTE_RE = /[♪♫🎵🎶]/;
const NON_TALK_MARKER_RE = /^[\s\[\(（【]*(?:音樂|音楽|唱歌|歌聲|歌声|演奏|bgm|music|singing|掌聲|拍手|歡呼|笑聲|applause|laughter|♪|♫|🎵|🎶)+[\s\]\)）】]*$/i;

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

/**
 * Compute transcript boundary hints around a track's effective start & end timestamps.
 * Returns four structured boundary anchors plus compact surrounding cues so an AI agent
 * can pick precise cut points without scraping any transcript page.
 */
function computeTrackBoundaryHints(cues, effectiveStart, effectiveEnd) {
  if (!Array.isArray(cues) || cues.length === 0) return null;

  // --- Start boundary analysis ---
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

  // First lyric or [音樂] cue at/after effectiveStart (preferring cues after lastTalkBeforeStart)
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

  // --- End boundary analysis ---
  let lastLyricCue = null;
  let firstTalkAfterEnd = null;
  let endWindowCues = [];

  if (effectiveEnd !== null && effectiveEnd !== undefined && Number.isFinite(effectiveEnd)) {
    const aroundEndRaw = sliceCuesInRange(cues, effectiveEnd - 45, effectiveEnd + 5, 24);
    const afterEndRaw = sliceCuesInRange(cues, effectiveEnd - 2, effectiveEnd + 35, 24);

    // Prefer last [音樂] or lyric cue ending near/before effectiveEnd + 3s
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
  } catch {
    // Fallback to raw transcript
  }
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
  } catch {
    // No transcript available
  }
  return { cues: null, source: "none", url: null };
}

async function handleGetAiPlaylistTracks(request, env, url, playlistId) {
  if (!env?.USER_DB) return jsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return jsonResponse({ error: "invalid_playlist_id" }, 400);

  const auth = await resolveAiOrSessionAuth(request, env);
  if (auth.invalidToken) {
    return jsonResponse(
      { error: "invalid_ai_token", hint: "AI Token 無效、已過期或已撤銷，請至 https://holodocchi.com/me/ 重新產生。" },
      401
    );
  }

  const plRow = await env.USER_DB.prepare(
    "SELECT id, owner_user_id, title, visibility, item_count, total_duration_seconds, items_json, updated_at FROM playlists WHERE id = ?"
  )
    .bind(playlistId)
    .first();

  if (!plRow) return jsonResponse({ error: "playlist_not_found" }, 404);

  const isOwner = Boolean(auth.userId && auth.userId === plRow.owner_user_id);
  if (plRow.visibility === "private" && !isOwner) {
    return jsonResponse(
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

  // Deduplicated subtitle fetches for the current page (bounded to protect Worker subrequest quota)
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

  return jsonResponse({
    ok: true,
    playlist: {
      id: plRow.id,
      title: plRow.title,
      visibility: plRow.visibility,
      total_tracks: totalTracks,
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

async function handlePatchAiPlaylistTracks(request, env, url, playlistId) {
  if (!env?.USER_DB) return jsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return jsonResponse({ error: "invalid_playlist_id" }, 400);

  const auth = await resolveAiOrSessionAuth(request, env);
  if (auth.invalidToken) {
    return jsonResponse(
      { error: "invalid_ai_token", hint: "AI Token 無效、已過期或已撤銷，請至 https://holodocchi.com/me/ 重新產生。" },
      401
    );
  }
  if (!auth.userId) {
    return jsonResponse(
      {
        error: "unauthorized",
        hint: "請帶入 Authorization: Bearer <AI Token>（可於 https://holodocchi.com/me/ 產生），或於已登入的同源瀏覽器分頁呼叫。",
      },
      401
    );
  }
  // Session cookie auth requires same-origin CSRF check; Bearer AI Token is CSRF-safe by design.
  if (auth.authMethod === "session" && !isSameOriginMutation(request, url)) {
    return jsonResponse({ error: "forbidden_origin" }, 403);
  }

  const plRow = await env.USER_DB.prepare("SELECT id, owner_user_id, items_json FROM playlists WHERE id = ?")
    .bind(playlistId)
    .first();
  if (!plRow) return jsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== auth.userId) {
    return jsonResponse({ error: "forbidden", hint: "只有歌單擁有者可以修改切點。" }, 403);
  }

  const body = await parseJsonBody(request);
  const rawUpdates = Array.isArray(body?.updates)
    ? body.updates
    : Array.isArray(body?.tracks)
      ? body.tracks
      : null;

  if (!rawUpdates || rawUpdates.length === 0) {
    return jsonResponse(
      {
        error: "invalid_updates",
        hint: '請提供非空的 updates 陣列，例如：{ "updates": [{ "track_id": "pli_xxx", "start_seconds": 162.5, "end_seconds": 348.9 }] }',
      },
      400
    );
  }
  if (rawUpdates.length > MAX_BATCH_UPDATES) {
    return jsonResponse(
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

    // Crowdsourced calibration signal (same rule as single-item PATCH)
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
      return jsonResponse({ error: saved.error }, 409);
    }
    playlistSummary = saved.summary;
  }

  return jsonResponse({
    ok: failedCount === 0,
    partial: updatedCount > 0 && failedCount > 0,
    playlist_id: playlistId,
    updated_count: updatedCount,
    failed_count: failedCount,
    results,
    playlist_summary: playlistSummary,
  });
}

export async function handleAiPlaylistsApiRoute(request, env, url) {
  const match = url.pathname.match(/^\/ai\/v1\/playlists\/(pl_[A-Za-z0-9_-]{8,32})\/tracks\/?$/);
  if (!match) return null;
  const playlistId = match[1];

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, PATCH, OPTIONS",
        "access-control-allow-headers": "Authorization, Content-Type, X-HoloDocchi-Token",
        "access-control-max-age": "86400",
      },
    });
  }
  if (request.method === "GET") {
    return handleGetAiPlaylistTracks(request, env, url, playlistId);
  }
  if (request.method === "PATCH") {
    return handlePatchAiPlaylistTracks(request, env, url, playlistId);
  }
  return jsonResponse({ error: "method_not_allowed" }, 405, { allow: "GET, PATCH, OPTIONS" });
}
