/* HoloDocchi Music — Phase 2: 24H Marathon & DJ Live Sync Radio API + Durable Object
 *
 * Architecture:
 * - Zero audio hosting / zero audio rebroadcasting: server and Durable Object only synchronize
 *   timeline coordinates (`video_id`, `seek_seconds`, `paused`, `server_now_ms`) while every client
 *   plays directly from the single official YouTube IFrame player.
 * - Two synchronized room modes:
 *     1. `marathon_24h`: 24/7 unattended continuous loop derived deterministically from
 *        `epoch_start_sec` + playlist item windows (`resolveMarathonSyncPosition`).
 *     2. `dj_live`: host-controlled live room supporting real-time track selection, seeking,
 *        pause/resume, playlist hot-swap, and one-click handoff to `marathon_24h`.
 * - Dual-transport resilience:
 *     - Primary: Cloudflare Durable Object (`MusicRadioRoomDO`) with Hibernatable WebSockets
 *       for instant DJ commands, live listener counts, and rate-limited penlight reactions.
 *     - Fallback: Stateless D1 checkpoint (`/api/radio/rooms/:id/state` + `/command`) so rooms
 *       remain 100% functional even when WebSockets are blocked or DO binding is absent in local dev.
 */

import { computeEffectiveItemWindow, loadPlaylistItemRows, parsePlaylistItemsJson } from "./music-playlists-api.js";

export const RADIO_ROOM_ID_RE = /^rm_[A-Za-z0-9_-]{8,32}$/;
const PLAYLIST_ID_RE = /^pl_[A-Za-z0-9_-]{8,32}$/;
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

const MAX_ACTIVE_ROOMS_PER_USER = 5;
const REACTION_COOLDOWN_MS = 750;
const CHAT_COOLDOWN_MS = 1500;
const CHAT_HISTORY_LIMIT = 50;
const MAX_CHAT_TEXT_LEN = 200;
const SPEAKING_MIN_INTERVAL_MS = 120;
const MAX_WS_MESSAGE_BYTES = 2048;
const MAX_RTC_SIGNAL_BYTES = 12288;
export const MAX_WEBRTC_VOICE_PEERS = 25;
const PUBLIC_LOBBY_CACHE_TTL_SEC = 15;
const PUBLIC_LOBBY_CACHE_KEY = "https://radio-cache.internal/public-lobby-v1";
const DO_ROOM_CACHE_TTL_MS = 60000;
const LISTENER_COUNT_D1_MIN_INTERVAL_MS = 20000;

async function purgePublicLobbyCache() {
  try {
    if (typeof caches !== "undefined" && caches?.default) {
      await caches.default.delete(new Request(PUBLIC_LOBBY_CACHE_KEY));
    }
  } catch {
    // Non-fatal in local/test runtimes without Cache API
  }
}
const DISCORD_VOICE_URL_RE = /^https:\/\/(?:discord\.gg\/[A-Za-z0-9_-]{2,48}|discord(?:app)?\.com\/(?:invite\/[A-Za-z0-9_-]{2,48}|channels\/\d{15,24}\/\d{15,24}))\/?$/;

export function sanitizeDiscordInviteUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  return DISCORD_VOICE_URL_RE.test(s) ? s : "";
}

export function sanitizeVoiceConfig(raw, prevObj = {}) {
  const base = prevObj && typeof prevObj === "object" && !Array.isArray(prevObj) ? { ...prevObj } : {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  if ("discord_invite_url" in raw) {
    base.discord_invite_url = sanitizeDiscordInviteUrl(raw.discord_invite_url);
  }
  if ("discord_channel_name" in raw) {
    base.discord_channel_name = cleanLine(raw.discord_channel_name, 60);
  }
  if ("duck_ratio" in raw) {
    const r = Number(raw.duck_ratio);
    if (Number.isFinite(r)) {
      base.duck_ratio = Math.max(0.05, Math.min(0.9, Math.round(r * 100) / 100));
    }
  }
  if ("ptt_only" in raw) {
    base.ptt_only = Boolean(raw.ptt_only);
  }
  return base;
}

export const ALLOWED_REACTIONS = Object.freeze(["💙", "🩷", "💛", "🔥", "👏", "♪"]);
const ALLOWED_REACTION_SET = new Set(ALLOWED_REACTIONS);
const VALID_MODES = new Set(["marathon_24h", "dj_live"]);
const VALID_VISIBILITIES = new Set(["public", "unlisted"]);
const VALID_VOICE_SOURCES = new Set(["none", "discord", "native_webrtc"]);

function cleanLine(val, maxLen) {
  return String(val || "")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function cleanMultiline(val, maxLen) {
  return String(val || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim()
    .slice(0, maxLen);
}

function parseJsonSafe(raw, fallback) {
  try {
    const parsed = JSON.parse(raw || "");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    return fallback;
  } catch {
    return fallback;
  }
}

/* ---------------- Pure Timeline & Sync Coordinate Math ---------------- */

export function computeServerTimeline(itemRows) {
  const segments = [];
  let cursorOffset = 0;
  const rows = Array.isArray(itemRows) ? itemRows : [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const win = computeEffectiveItemWindow(row);
    const startOffset = cursorOffset;
    const endOffset = cursorOffset + win.durationSeconds;
    segments.push({
      index: i,
      id: row.id || "",
      videoId: row.video_id,
      trackIndex: Number(row.track_index || 1),
      title: row.title_snapshot || row.title || "",
      channelName: row.channel_name_snapshot || row.channel_name || "",
      effectiveStart: win.effectiveStart,
      effectiveEnd: win.effectiveEnd,
      durationSeconds: win.durationSeconds,
      offsetStartSec: startOffset,
      offsetEndSec: endOffset,
    });
    cursorOffset = endOffset;
  }
  return {
    totalDurationSeconds: cursorOffset,
    segments,
  };
}

export function resolveMarathonSyncPosition(timeline, epochStartSec, nowMs) {
  if (!timeline || !Array.isArray(timeline.segments) || timeline.segments.length === 0 || timeline.totalDurationSeconds <= 0) {
    return null;
  }
  const total = timeline.totalDurationSeconds;
  const nowSec = Number(nowMs) / 1000;
  const rawElapsed = nowSec - Number(epochStartSec || 0);
  const cyclePos = ((rawElapsed % total) + total) % total;

  for (const seg of timeline.segments) {
    if (cyclePos >= seg.offsetStartSec && cyclePos < seg.offsetEndSec) {
      const withinTrack = cyclePos - seg.offsetStartSec;
      return {
        index: seg.index,
        item_id: seg.id,
        video_id: seg.videoId,
        track_index: seg.trackIndex,
        title: seg.title,
        channel_name: seg.channelName,
        seek_seconds: Math.round((seg.effectiveStart + withinTrack) * 100) / 100,
        track_duration_seconds: seg.durationSeconds,
        cycle_offset_seconds: Math.round(cyclePos * 100) / 100,
        paused: false,
      };
    }
  }
  const first = timeline.segments[0];
  return {
    index: first.index,
    item_id: first.id,
    video_id: first.videoId,
    track_index: first.trackIndex,
    title: first.title,
    channel_name: first.channelName,
    seek_seconds: first.effectiveStart,
    track_duration_seconds: first.durationSeconds,
    cycle_offset_seconds: 0,
    paused: false,
  };
}

export function resolveDjSyncPosition(timeline, rawDjState, nowMs) {
  if (!timeline || !Array.isArray(timeline.segments) || timeline.segments.length === 0 || timeline.totalDurationSeconds <= 0) {
    return null;
  }
  const st = rawDjState && typeof rawDjState === "object" ? rawDjState : {};
  const clampedIdx = Math.max(0, Math.min(timeline.segments.length - 1, Number(st.cursor || 0)));
  const anchorSeg = timeline.segments[clampedIdx];
  const rawAnchorSeek =
    st.anchor_seek_sec !== undefined && st.anchor_seek_sec !== null && Number.isFinite(Number(st.anchor_seek_sec))
      ? Number(st.anchor_seek_sec)
      : anchorSeg.effectiveStart;
  const withinAnchor = Math.max(0, Math.min(anchorSeg.durationSeconds - 0.01, rawAnchorSeek - anchorSeg.effectiveStart));
  const paused = Boolean(st.paused);

  if (paused) {
    return {
      index: anchorSeg.index,
      item_id: anchorSeg.id,
      video_id: anchorSeg.videoId,
      track_index: anchorSeg.trackIndex,
      title: anchorSeg.title,
      channel_name: anchorSeg.channelName,
      seek_seconds: Math.round((anchorSeg.effectiveStart + withinAnchor) * 100) / 100,
      track_duration_seconds: anchorSeg.durationSeconds,
      cycle_offset_seconds: Math.round((anchorSeg.offsetStartSec + withinAnchor) * 100) / 100,
      paused: true,
    };
  }

  const anchorMs = Number.isFinite(Number(st.anchor_server_ms)) ? Number(st.anchor_server_ms) : nowMs;
  const elapsedSec = Math.max(0, (Number(nowMs) - anchorMs) / 1000);
  const total = timeline.totalDurationSeconds;
  const baseCycleOffset = anchorSeg.offsetStartSec + withinAnchor;
  const cyclePos = ((baseCycleOffset + elapsedSec) % total + total) % total;

  for (const seg of timeline.segments) {
    if (cyclePos >= seg.offsetStartSec && cyclePos < seg.offsetEndSec) {
      const withinTrack = cyclePos - seg.offsetStartSec;
      return {
        index: seg.index,
        item_id: seg.id,
        video_id: seg.videoId,
        track_index: seg.trackIndex,
        title: seg.title,
        channel_name: seg.channelName,
        seek_seconds: Math.round((seg.effectiveStart + withinTrack) * 100) / 100,
        track_duration_seconds: seg.durationSeconds,
        cycle_offset_seconds: Math.round(cyclePos * 100) / 100,
        paused: false,
      };
    }
  }
  return resolveMarathonSyncPosition(timeline, Math.floor(nowMs / 1000), nowMs);
}

export function resolveRoomPlaybackSnapshot(roomRow, itemRows, nowMs = Date.now()) {
  const timeline = computeServerTimeline(itemRows);
  const mode = roomRow.mode === "dj_live" ? "dj_live" : "marathon_24h";
  const djState = parseJsonSafe(roomRow.state_json, {});
  const pos =
    mode === "dj_live"
      ? resolveDjSyncPosition(timeline, djState, nowMs)
      : resolveMarathonSyncPosition(timeline, Number(roomRow.epoch_start_sec || 0), nowMs);

  return {
    room_id: roomRow.id,
    playlist_id: roomRow.playlist_id,
    mode,
    status: roomRow.status || "live",
    epoch_start_sec: Number(roomRow.epoch_start_sec || 0),
    total_duration_seconds: timeline.totalDurationSeconds,
    item_count: timeline.segments.length,
    dj_state: djState,
    now_playing: pos,
    server_now_ms: nowMs,
  };
}

/**
 * Computes an equivalent `epoch_start_sec` so switching a room from `dj_live` to `marathon_24h`
 * continues playing seamlessly from the exact current track & second without jumping!
 */
export function deriveContinuousEpochFromPosition(timeline, pos, nowMs) {
  if (!timeline || !pos || timeline.totalDurationSeconds <= 0) {
    return Math.floor(nowMs / 1000);
  }
  return Math.floor(nowMs / 1000 - Number(pos.cycle_offset_seconds || 0));
}

/* ---------------- D1 Helpers & Serialization ---------------- */

function serializePlaylistItemForRadio(row) {
  const win = computeEffectiveItemWindow(row);
  let singers = [];
  try {
    const parsed = JSON.parse(row.singers_json || "[]");
    if (Array.isArray(parsed)) singers = parsed.map((s) => cleanLine(s, 60)).filter(Boolean);
  } catch {
    singers = [];
  }
  return {
    id: row.id,
    playlist_id: row.playlist_id,
    video_id: row.video_id,
    track_index: Number(row.track_index || 1),
    song_id: row.song_id || "",
    base_start_seconds: win.baseStart,
    base_end_seconds: win.baseEnd,
    custom_start_seconds: win.hasCustomStart ? Number(row.custom_start_seconds) : null,
    custom_end_seconds: win.hasCustomEnd ? Number(row.custom_end_seconds) : null,
    effective_start_seconds: win.effectiveStart,
    effective_end_seconds: win.effectiveEnd,
    duration_seconds: win.durationSeconds,
    auto_skip_eligible: win.autoSkipEligible,
    is_custom_start: win.hasCustomStart,
    is_custom_end: win.hasCustomEnd,
    title: row.title_snapshot || "",
    original_artist: row.artist_snapshot || "",
    channel_id: row.channel_id_snapshot || "",
    channel_name: row.channel_name_snapshot || "",
    singers,
    sort_order: Number(row.sort_order || 0),
  };
}

function resolvePublicHandle(settingsJson, dcName) {
  const s = parseJsonSafe(settingsJson, {});
  const custom = cleanLine(s?.display_name || "", 30);
  if (custom) return custom;
  const dc = cleanLine(dcName || "", 40);
  if (dc) return dc;
  return "";
}

function serializeRoomRow(row, currentUserId, snapshot = null) {
  const voiceConfig = parseJsonSafe(row.voice_config_json, {});
  const resolvedOwner =
    row.owner_settings_json !== undefined || row.owner_dc_name !== undefined
      ? resolvePublicHandle(row.owner_settings_json, row.owner_dc_name)
      : cleanLine(row.owner_name || "", 40);
  return {
    id: row.id,
    owner_user_id: row.owner_user_id,
    owner_name: resolvedOwner,
    is_host: Boolean(currentUserId && currentUserId === row.owner_user_id),
    playlist_id: row.playlist_id,
    playlist_title: row.playlist_title || "",
    cover_video_id: row.cover_video_id || (snapshot?.now_playing?.video_id ?? ""),
    item_count: Number(row.item_count ?? snapshot?.item_count ?? 0),
    total_duration_seconds: Number(row.total_duration_seconds ?? snapshot?.total_duration_seconds ?? 0),
    title: row.title,
    description: row.description || "",
    mode: row.mode === "dj_live" ? "dj_live" : "marathon_24h",
    visibility: row.visibility || "public",
    status: row.status || "live",
    epoch_start_sec: Number(row.epoch_start_sec || 0),
    listener_count: Math.max(0, Number(row.listener_count || 0)),
    voice_source: row.voice_source || "none",
    voice_config: voiceConfig,
    share_path: `/m/radio/${row.id}`,
    now_playing: snapshot ? snapshot.now_playing : null,
    created_at: Number(row.created_at || 0),
    updated_at: Number(row.updated_at || 0),
  };
}

export async function fetchRoomWithPlaylistItems(env, roomId) {
  const roomRow = await env.USER_DB.prepare(
    `SELECT r.*,
            COALESCE(u.settings_json, '{}') AS owner_settings_json,
            (SELECT ui.provider_username FROM user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'discord' LIMIT 1) AS owner_dc_name,
            COALESCE(p.title, '') AS playlist_title,
            COALESCE(p.cover_video_id, '') AS cover_video_id,
            COALESCE(p.item_count, 0) AS item_count,
            COALESCE(p.total_duration_seconds, 0) AS total_duration_seconds,
            p.items_json AS playlist_items_json
     FROM radio_rooms r
     LEFT JOIN users u ON u.id = r.owner_user_id
     LEFT JOIN playlists p ON p.id = r.playlist_id
     WHERE r.id = ?`
  )
    .bind(roomId)
    .first();

  if (!roomRow) return null;

  const itemRows = await loadPlaylistItemRows(env, {
    id: roomRow.playlist_id,
    items_json: roomRow.playlist_items_json,
  });

  return {
    roomRow,
    itemRows,
  };
}

export async function notifyRadioDurableObject(env, roomId, payload) {
  if (!env?.RADIO_ROOMS) return null;
  try {
    const id = env.RADIO_ROOMS.idFromName(roomId);
    const stub = env.RADIO_ROOMS.get(id);
    const res = await stub.fetch(
      new Request("https://radio-do.internal/internal/broadcast", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      })
    );
    if (res.ok) return res.json();
  } catch {
    // Non-fatal if DO is cold or unavailable in local unit test
  }
  return null;
}

export async function applyDjCommandToRoom(env, loaded, commandBody, nowMs) {
  const { roomRow, itemRows } = loaded;
  const timeline = computeServerTimeline(itemRows);
  if (timeline.segments.length === 0) {
    return { error: "playlist_empty", status: 400 };
  }

  const action = String(commandBody?.action || "").trim();
  const curDj = parseJsonSafe(roomRow.state_json, {});
  const currentPos =
    roomRow.mode === "dj_live"
      ? resolveDjSyncPosition(timeline, curDj, nowMs)
      : resolveMarathonSyncPosition(timeline, roomRow.epoch_start_sec, nowMs);

  let nextMode = roomRow.mode;
  let nextEpoch = Number(roomRow.epoch_start_sec || Math.floor(nowMs / 1000));
  let nextPlaylistId = roomRow.playlist_id;
  let activeItemRows = itemRows;
  let activeTimeline = timeline;
  let nextDjState = {
    cursor: currentPos ? currentPos.index : 0,
    anchor_seek_sec: currentPos ? currentPos.seek_seconds : timeline.segments[0].effectiveStart,
    anchor_server_ms: nowMs,
    paused: currentPos ? Boolean(currentPos.paused) : false,
  };

  if (action === "select_track") {
    const targetIdx = Number(commandBody.index);
    if (!Number.isInteger(targetIdx) || targetIdx < 0 || targetIdx >= activeTimeline.segments.length) {
      return { error: "invalid_track_index", status: 400 };
    }
    const seg = activeTimeline.segments[targetIdx];
    const customSeek =
      commandBody.seek_seconds !== undefined && Number.isFinite(Number(commandBody.seek_seconds))
        ? Math.max(seg.effectiveStart, Number(commandBody.seek_seconds))
        : seg.effectiveStart;
    nextMode = "dj_live";
    nextDjState = {
      cursor: targetIdx,
      anchor_seek_sec: customSeek,
      anchor_server_ms: nowMs,
      paused: false,
    };
  } else if (action === "seek") {
    const seekSec = Number(commandBody.seek_seconds);
    if (!Number.isFinite(seekSec) || seekSec < 0) {
      return { error: "invalid_seek_seconds", status: 400 };
    }
    nextMode = "dj_live";
    nextDjState.anchor_seek_sec = Math.round(seekSec * 100) / 100;
    nextDjState.anchor_server_ms = nowMs;
  } else if (action === "pause") {
    nextMode = "dj_live";
    nextDjState.paused = true;
    nextDjState.anchor_server_ms = nowMs;
  } else if (action === "resume") {
    nextMode = "dj_live";
    nextDjState.paused = false;
    nextDjState.anchor_server_ms = nowMs;
  } else if (action === "switch_mode") {
    const reqMode = String(commandBody.mode || "");
    if (!VALID_MODES.has(reqMode)) return { error: "invalid_mode", status: 400 };
    nextMode = reqMode;
    if (reqMode === "marathon_24h") {
      nextEpoch = deriveContinuousEpochFromPosition(activeTimeline, currentPos, nowMs);
      nextDjState.paused = false;
      nextDjState.anchor_server_ms = nowMs;
    } else {
      nextDjState = {
        cursor: currentPos ? currentPos.index : 0,
        anchor_seek_sec: currentPos ? currentPos.seek_seconds : activeTimeline.segments[0].effectiveStart,
        anchor_server_ms: nowMs,
        paused: false,
      };
    }
  } else if (action === "resync_epoch") {
    nextEpoch = Math.floor(nowMs / 1000);
    nextDjState = {
      cursor: 0,
      anchor_seek_sec: activeTimeline.segments[0].effectiveStart,
      anchor_server_ms: nowMs,
      paused: false,
    };
  } else if (action === "switch_playlist") {
    const targetPlId = String(commandBody.playlist_id || "").trim();
    if (!PLAYLIST_ID_RE.test(targetPlId)) return { error: "invalid_playlist_id", status: 400 };
    const plRow = await env.USER_DB.prepare("SELECT * FROM playlists WHERE id = ?").bind(targetPlId).first();
    if (!plRow) return { error: "playlist_not_found", status: 404 };
    if (plRow.owner_user_id !== roomRow.owner_user_id && plRow.visibility === "private") {
      return { error: "forbidden_playlist", status: 403 };
    }
    const newItems = await loadPlaylistItemRows(env, plRow);
    if (newItems.length === 0) return { error: "playlist_empty", status: 400 };
    nextPlaylistId = targetPlId;
    activeItemRows = newItems;
    activeTimeline = computeServerTimeline(newItems);
    nextEpoch = Math.floor(nowMs / 1000);
    nextDjState = {
      cursor: 0,
      anchor_seek_sec: activeTimeline.segments[0].effectiveStart,
      anchor_server_ms: nowMs,
      paused: false,
    };
  } else {
    return { error: "unsupported_command", status: 400 };
  }

  const nowSec = Math.floor(nowMs / 1000);
  const nextStateJson = JSON.stringify(nextDjState);

  await env.USER_DB.prepare(
    `UPDATE radio_rooms
     SET playlist_id = ?, mode = ?, epoch_start_sec = ?, state_json = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(nextPlaylistId, nextMode, nextEpoch, nextStateJson, nowSec, roomRow.id)
    .run();

  const updatedRoomRow = {
    ...roomRow,
    playlist_id: nextPlaylistId,
    mode: nextMode,
    epoch_start_sec: nextEpoch,
    state_json: nextStateJson,
    updated_at: nowSec,
  };

  const snapshot = resolveRoomPlaybackSnapshot(updatedRoomRow, activeItemRows, nowMs);
  await purgePublicLobbyCache();
  await notifyRadioDurableObject(env, roomRow.id, {
    type: "sync_state",
    action,
    playlist_changed: nextPlaylistId !== roomRow.playlist_id,
    snapshot,
  });

  return {
    ok: true,
    updatedRoomRow,
    activeItemRows,
    snapshot,
  };
}

/* ---------------- REST Route Handlers ---------------- */

async function handleListRadioRooms(request, env, url, helpers) {
  if (!env?.USER_DB) {
    return helpers.jsonResponse({ ok: true, configured: false, rooms: [], server_now_ms: Date.now() });
  }
  const currentUserId = await helpers.getSessionUserId(request, env);
  const mineOnly = url.searchParams.get("mine") === "1";

  if (mineOnly && !currentUserId) {
    return helpers.jsonResponse({ error: "unauthorized" }, 401);
  }

  const nowMs = Date.now();
  const canUseEdgeCache = !mineOnly && typeof caches !== "undefined" && Boolean(caches?.default);
  if (canUseEdgeCache) {
    try {
      const cached = await caches.default.match(new Request(PUBLIC_LOBBY_CACHE_KEY));
      if (cached && cached.ok) {
        const payload = await cached.json();
        if (payload && Array.isArray(payload.rooms)) {
          const rooms = payload.rooms.map((r) => ({
            ...r,
            is_host: Boolean(currentUserId && currentUserId === r.owner_user_id),
          }));
          return helpers.jsonResponse({
            ok: true,
            ws_supported: Boolean(env.RADIO_ROOMS),
            server_now_ms: nowMs,
            cached: true,
            rooms,
          });
        }
      }
    } catch {
      // Fallback to D1 on cache error
    }
  }

  const res = mineOnly
    ? await env.USER_DB.prepare(
        `SELECT r.*,
                COALESCE(u.settings_json, '{}') AS owner_settings_json,
                (SELECT ui.provider_username FROM user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'discord' LIMIT 1) AS owner_dc_name,
                COALESCE(p.title, '') AS playlist_title,
                COALESCE(p.cover_video_id, '') AS cover_video_id,
                COALESCE(p.item_count, 0) AS item_count,
                COALESCE(p.total_duration_seconds, 0) AS total_duration_seconds,
                p.items_json AS playlist_items_json
         FROM radio_rooms r
         LEFT JOIN users u ON u.id = r.owner_user_id
         LEFT JOIN playlists p ON p.id = r.playlist_id
         WHERE r.owner_user_id = ? AND r.status = 'live'
         ORDER BY r.updated_at DESC
         LIMIT 20`
      )
        .bind(currentUserId)
        .all()
    : await env.USER_DB.prepare(
        `SELECT r.*,
                COALESCE(u.settings_json, '{}') AS owner_settings_json,
                (SELECT ui.provider_username FROM user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'discord' LIMIT 1) AS owner_dc_name,
                COALESCE(p.title, '') AS playlist_title,
                COALESCE(p.cover_video_id, '') AS cover_video_id,
                COALESCE(p.item_count, 0) AS item_count,
                COALESCE(p.total_duration_seconds, 0) AS total_duration_seconds,
                p.items_json AS playlist_items_json
         FROM radio_rooms r
         LEFT JOIN users u ON u.id = r.owner_user_id
         LEFT JOIN playlists p ON p.id = r.playlist_id
         WHERE r.status = 'live' AND r.visibility = 'public'
         ORDER BY r.listener_count DESC, r.updated_at DESC
         LIMIT 30`
      ).all();

  const roomRows = res.results || [];

  // Prefer inline playlists.items_json (0 extra queries); fallback to playlist_items only for unmigrated rows
  const itemsByPlaylist = new Map();
  const fallbackIds = new Set();
  for (const r of roomRows) {
    if (!r.playlist_id || itemsByPlaylist.has(r.playlist_id)) continue;
    const parsed = parsePlaylistItemsJson(r.playlist_items_json);
    if (parsed !== null) {
      itemsByPlaylist.set(r.playlist_id, parsed);
    } else {
      fallbackIds.add(r.playlist_id);
    }
  }
  if (fallbackIds.size > 0) {
    const itemFetches = await Promise.all(
      Array.from(fallbackIds).map((pid) =>
        env.USER_DB.prepare(
          "SELECT * FROM playlist_items WHERE playlist_id = ? ORDER BY sort_order ASC, created_at ASC"
        )
          .bind(pid)
          .all()
          .then((r) => [pid, r.results || []])
          .catch(() => [pid, []])
      )
    );
    for (const [pid, list] of itemFetches) {
      itemsByPlaylist.set(pid, list);
    }
  }

  const baseRooms = roomRows.map((row) => {
    const itemRows = itemsByPlaylist.get(row.playlist_id) || [];
    const snap = itemRows.length > 0 ? resolveRoomPlaybackSnapshot(row, itemRows, nowMs) : null;
    return serializeRoomRow(row, null, snap);
  });

  if (canUseEdgeCache) {
    try {
      const cacheRes = new Response(JSON.stringify({ rooms: baseRooms }), {
        status: 200,
        headers: {
          "content-type": "application/json; charset=utf-8",
          "cache-control": `public, max-age=${PUBLIC_LOBBY_CACHE_TTL_SEC}`,
        },
      });
      await caches.default.put(new Request(PUBLIC_LOBBY_CACHE_KEY), cacheRes);
    } catch {
      // Ignore cache write errors
    }
  }

  const rooms = baseRooms.map((r) => ({
    ...r,
    is_host: Boolean(currentUserId && currentUserId === r.owner_user_id),
  }));

  return helpers.jsonResponse({
    ok: true,
    ws_supported: Boolean(env.RADIO_ROOMS),
    server_now_ms: nowMs,
    rooms,
  });
}

async function handleCreateRadioRoom(request, env, url, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);

  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const body = await helpers.parseJsonBody(request);
  if (!body || typeof body !== "object") return helpers.jsonResponse({ error: "invalid_json" }, 400);

  const playlistId = String(body.playlist_id || "").trim();
  if (!PLAYLIST_ID_RE.test(playlistId)) return helpers.jsonResponse({ error: "invalid_playlist_id" }, 400);

  const plRow = await env.USER_DB.prepare("SELECT * FROM playlists WHERE id = ?").bind(playlistId).first();
  if (!plRow) return helpers.jsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== userId) return helpers.jsonResponse({ error: "forbidden_not_playlist_owner" }, 403);

  const itemRows = await loadPlaylistItemRows(env, plRow);
  if (itemRows.length === 0) {
    return helpers.jsonResponse({ error: "playlist_empty" }, 400);
  }

  // Check active rooms cap per user
  const activeCntRow = await env.USER_DB.prepare(
    "SELECT COUNT(*) AS cnt FROM radio_rooms WHERE owner_user_id = ? AND status = 'live'"
  )
    .bind(userId)
    .first();
  if (Number(activeCntRow?.cnt || 0) >= MAX_ACTIVE_ROOMS_PER_USER) {
    return helpers.jsonResponse({ error: "radio_room_limit_reached", max: MAX_ACTIVE_ROOMS_PER_USER }, 409);
  }

  // If the playlist is currently private, allow explicit opt-in upgrade to unlisted so listeners can load items
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  if (plRow.visibility === "private") {
    if (body.upgrade_playlist_visibility !== false) {
      await env.USER_DB.prepare("UPDATE playlists SET visibility = 'unlisted', updated_at = ? WHERE id = ?")
        .bind(nowSec, playlistId)
        .run();
      plRow.visibility = "unlisted";
    } else {
      return helpers.jsonResponse({ error: "playlist_must_be_shared" }, 400);
    }
  }

  const title = cleanLine(body.title || `${plRow.title} 電台`, 80) || `${plRow.title} 電台`;
  const description = cleanMultiline(body.description || plRow.description || "", 400);
  const mode = VALID_MODES.has(body.mode) ? body.mode : "marathon_24h";
  const visibility = VALID_VISIBILITIES.has(body.visibility) ? body.visibility : "public";
  const voiceSource = VALID_VOICE_SOURCES.has(body.voice_source) ? body.voice_source : "none";
  const voiceConfigObj = sanitizeVoiceConfig(body.voice_config, { duck_ratio: 0.28 });
  const voiceConfigJson = JSON.stringify(voiceConfigObj);

  const timeline = computeServerTimeline(itemRows);
  const startIndex = Math.max(0, Math.min(timeline.segments.length - 1, Number(body.start_index || 0)));
  const startSeg = timeline.segments[startIndex];
  const epochStartSec = nowSec - startSeg.offsetStartSec;
  const initialDjState = {
    cursor: startIndex,
    anchor_seek_sec: startSeg.effectiveStart,
    anchor_server_ms: nowMs,
    paused: false,
  };

  const roomId = `rm_${helpers.randomToken(12)}`;
  await env.USER_DB.prepare(
    `INSERT INTO radio_rooms
       (id, owner_user_id, playlist_id, title, description, mode, visibility, status, epoch_start_sec, state_json, listener_count, voice_source, voice_config_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'live', ?, ?, 0, ?, ?, ?, ?)`
  )
    .bind(
      roomId,
      userId,
      playlistId,
      title,
      description,
      mode,
      visibility,
      epochStartSec,
      JSON.stringify(initialDjState),
      voiceSource,
      voiceConfigJson,
      nowSec,
      nowSec
    )
    .run();

  const roomRow = {
    id: roomId,
    owner_user_id: userId,
    owner_name: "",
    playlist_id: playlistId,
    playlist_title: plRow.title,
    cover_video_id: plRow.cover_video_id || itemRows[0].video_id,
    item_count: itemRows.length,
    total_duration_seconds: timeline.totalDurationSeconds,
    title,
    description,
    mode,
    visibility,
    status: "live",
    epoch_start_sec: epochStartSec,
    state_json: JSON.stringify(initialDjState),
    listener_count: 0,
    voice_source: voiceSource,
    voice_config_json: voiceConfigJson,
    created_at: nowSec,
    updated_at: nowSec,
  };

  const snapshot = resolveRoomPlaybackSnapshot(roomRow, itemRows, nowMs);
  await purgePublicLobbyCache();
  return helpers.jsonResponse(
    {
      ok: true,
      ws_supported: Boolean(env.RADIO_ROOMS),
      server_now_ms: nowMs,
      room: serializeRoomRow(roomRow, userId, snapshot),
      items: itemRows.map(serializePlaylistItemForRadio),
      sync_snapshot: snapshot,
    },
    201
  );
}

async function handleGetRadioRoomDetail(request, env, roomId, helpers) {
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!RADIO_ROOM_ID_RE.test(roomId)) return helpers.jsonResponse({ error: "invalid_room_id" }, 400);

  const currentUserId = await helpers.getSessionUserId(request, env);
  const loaded = await fetchRoomWithPlaylistItems(env, roomId);
  if (!loaded) return helpers.jsonResponse({ error: "room_not_found" }, 404);

  const nowMs = Date.now();
  const snapshot = resolveRoomPlaybackSnapshot(loaded.roomRow, loaded.itemRows, nowMs);

  return helpers.jsonResponse({
    ok: true,
    ws_supported: Boolean(env.RADIO_ROOMS),
    server_now_ms: nowMs,
    room: serializeRoomRow(loaded.roomRow, currentUserId, snapshot),
    items: loaded.itemRows.map(serializePlaylistItemForRadio),
    sync_snapshot: snapshot,
  });
}

async function handleGetRadioRoomState(env, roomId, helpers) {
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!RADIO_ROOM_ID_RE.test(roomId)) return helpers.jsonResponse({ error: "invalid_room_id" }, 400);

  // Single-row read: clients already have playlist items loaded and compute exact track position locally.
  const roomRow = await env.USER_DB.prepare(
    `SELECT id, playlist_id, mode, status, epoch_start_sec, state_json, listener_count, updated_at
     FROM radio_rooms
     WHERE id = ?`
  )
    .bind(roomId)
    .first();
  if (!roomRow) return helpers.jsonResponse({ error: "room_not_found" }, 404);

  const nowMs = Date.now();
  const mode = roomRow.mode === "dj_live" ? "dj_live" : "marathon_24h";
  const djState = parseJsonSafe(roomRow.state_json, {});
  const snapshot = {
    room_id: roomRow.id,
    playlist_id: roomRow.playlist_id,
    mode,
    status: roomRow.status || "live",
    epoch_start_sec: Number(roomRow.epoch_start_sec || 0),
    dj_state: djState,
    server_now_ms: nowMs,
  };
  return helpers.jsonResponse({
    ok: true,
    listener_count: Math.max(0, Number(roomRow.listener_count || 0)),
    sync_snapshot: snapshot,
    server_now_ms: nowMs,
  });
}

async function handlePatchRadioRoom(request, env, url, roomId, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!RADIO_ROOM_ID_RE.test(roomId)) return helpers.jsonResponse({ error: "invalid_room_id" }, 400);

  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const loaded = await fetchRoomWithPlaylistItems(env, roomId);
  if (!loaded) return helpers.jsonResponse({ error: "room_not_found" }, 404);
  if (loaded.roomRow.owner_user_id !== userId) return helpers.jsonResponse({ error: "forbidden" }, 403);

  const body = await helpers.parseJsonBody(request);
  if (!body || typeof body !== "object") return helpers.jsonResponse({ error: "invalid_json" }, 400);

  const nextTitle = body.title !== undefined ? cleanLine(body.title, 80) : loaded.roomRow.title;
  if (!nextTitle) return helpers.jsonResponse({ error: "title_required" }, 400);
  const nextDesc =
    body.description !== undefined ? cleanMultiline(body.description, 400) : loaded.roomRow.description || "";
  const nextVis =
    body.visibility !== undefined
      ? VALID_VISIBILITIES.has(body.visibility)
        ? body.visibility
        : null
      : loaded.roomRow.visibility;
  if (!nextVis) return helpers.jsonResponse({ error: "invalid_visibility" }, 400);

  const nextStatus =
    body.status !== undefined
      ? body.status === "live" || body.status === "ended"
        ? body.status
        : null
      : loaded.roomRow.status;
  if (!nextStatus) return helpers.jsonResponse({ error: "invalid_status" }, 400);

  const nextVoiceSource =
    body.voice_source !== undefined
      ? VALID_VOICE_SOURCES.has(body.voice_source)
        ? body.voice_source
        : null
      : loaded.roomRow.voice_source || "none";
  if (!nextVoiceSource) return helpers.jsonResponse({ error: "invalid_voice_source" }, 400);

  const prevVoiceCfg = parseJsonSafe(loaded.roomRow.voice_config_json, {});
  const nextVoiceCfg =
    body.voice_config !== undefined ? sanitizeVoiceConfig(body.voice_config, prevVoiceCfg) : prevVoiceCfg;
  const nextVoiceCfgJson = JSON.stringify(nextVoiceCfg);

  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);

  await env.USER_DB.prepare(
    `UPDATE radio_rooms
     SET title = ?, description = ?, visibility = ?, status = ?, voice_source = ?, voice_config_json = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(nextTitle, nextDesc, nextVis, nextStatus, nextVoiceSource, nextVoiceCfgJson, nowSec, roomId)
    .run();

  const updatedRow = {
    ...loaded.roomRow,
    title: nextTitle,
    description: nextDesc,
    visibility: nextVis,
    status: nextStatus,
    voice_source: nextVoiceSource,
    voice_config_json: nextVoiceCfgJson,
    updated_at: nowSec,
  };
  const snapshot = resolveRoomPlaybackSnapshot(updatedRow, loaded.itemRows, nowMs);

  await purgePublicLobbyCache();
  await notifyRadioDurableObject(env, roomId, {
    type: nextStatus === "ended" ? "room_ended" : "room_meta_updated",
    room: serializeRoomRow(updatedRow, null, snapshot),
    snapshot,
  });

  return helpers.jsonResponse({
    ok: true,
    room: serializeRoomRow(updatedRow, userId, snapshot),
    sync_snapshot: snapshot,
    server_now_ms: nowMs,
  });
}

async function handlePostRadioCommand(request, env, url, roomId, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!RADIO_ROOM_ID_RE.test(roomId)) return helpers.jsonResponse({ error: "invalid_room_id" }, 400);

  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const loaded = await fetchRoomWithPlaylistItems(env, roomId);
  if (!loaded) return helpers.jsonResponse({ error: "room_not_found" }, 404);
  if (loaded.roomRow.owner_user_id !== userId) return helpers.jsonResponse({ error: "forbidden_not_host" }, 403);
  if (loaded.roomRow.status !== "live") return helpers.jsonResponse({ error: "room_not_live" }, 409);

  const body = await helpers.parseJsonBody(request);
  if (!body || typeof body !== "object") return helpers.jsonResponse({ error: "invalid_json" }, 400);

  const nowMs = Date.now();
  const res = await applyDjCommandToRoom(env, loaded, body, nowMs);
  if (res.error) return helpers.jsonResponse({ error: res.error }, res.status || 400);

  return helpers.jsonResponse({
    ok: true,
    room: serializeRoomRow(res.updatedRoomRow, userId, res.snapshot),
    items:
      res.updatedRoomRow.playlist_id !== loaded.roomRow.playlist_id
        ? res.activeItemRows.map(serializePlaylistItemForRadio)
        : undefined,
    sync_snapshot: res.snapshot,
    server_now_ms: nowMs,
  });
}

async function handleDeleteRadioRoom(request, env, url, roomId, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!RADIO_ROOM_ID_RE.test(roomId)) return helpers.jsonResponse({ error: "invalid_room_id" }, 400);

  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const row = await env.USER_DB.prepare("SELECT id, owner_user_id FROM radio_rooms WHERE id = ?")
    .bind(roomId)
    .first();
  if (!row) return helpers.jsonResponse({ error: "room_not_found" }, 404);
  if (row.owner_user_id !== userId) return helpers.jsonResponse({ error: "forbidden" }, 403);

  const nowSec = Math.floor(Date.now() / 1000);
  await env.USER_DB.prepare(
    "UPDATE radio_rooms SET status = 'ended', listener_count = 0, updated_at = ? WHERE id = ?"
  )
    .bind(nowSec, roomId)
    .run();

  await purgePublicLobbyCache();
  await notifyRadioDurableObject(env, roomId, { type: "room_ended", room_id: roomId });
  return helpers.jsonResponse({ ok: true, ended: roomId });
}

async function handleRadioWebSocketUpgrade(request, env, url, roomId, helpers) {
  if (!RADIO_ROOM_ID_RE.test(roomId)) return helpers.jsonResponse({ error: "invalid_room_id" }, 400);
  const upgrade = String(request.headers.get("upgrade") || "").toLowerCase();
  if (upgrade !== "websocket") {
    return helpers.jsonResponse({ error: "expected_websocket_upgrade" }, 426);
  }
  const originHeader = request.headers.get("origin");
  if (originHeader && originHeader !== url.origin) {
    return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  }
  if (!env?.RADIO_ROOMS || !env?.USER_DB) {
    return helpers.jsonResponse({ error: "websocket_not_available_fallback_to_poll" }, 503);
  }

  const roomRow = await env.USER_DB.prepare("SELECT id, owner_user_id, status FROM radio_rooms WHERE id = ?")
    .bind(roomId)
    .first();
  if (!roomRow || roomRow.status !== "live") {
    return helpers.jsonResponse({ error: "room_not_live" }, 404);
  }

  const sessionUserId = await helpers.getSessionUserId(request, env);
  const isHost = Boolean(sessionUserId && sessionUserId === roomRow.owner_user_id);
  let displayName = "";
  let displayAvatar = "";
  if (sessionUserId && env?.USER_DB) {
    try {
      const uRow = await env.USER_DB.prepare(
        `SELECT u.name,
                u.avatar,
                u.settings_json,
                (SELECT ui.provider_username FROM user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'discord' LIMIT 1) AS dc_name
         FROM users u
         WHERE u.id = ?`
      )
        .bind(sessionUserId)
        .first();
      if (uRow) {
        const uSettings = parseJsonSafe(uRow.settings_json, {});
        const customName = cleanLine(uSettings.display_name || "", 30);
        displayName = customName || cleanLine(uRow.dc_name || "", 40) || "匿名聽眾";
        const rawAv = String(uRow.avatar || "").trim();
        if (rawAv.startsWith("https://") && rawAv.length <= 300) {
          displayAvatar = rawAv;
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  const doHeaders = new Headers(request.headers);
  doHeaders.set("x-radio-room-id", roomId);
  doHeaders.set("x-radio-user-id", sessionUserId || "");
  doHeaders.set("x-radio-user-name", encodeURIComponent(displayName || ""));
  doHeaders.set("x-radio-user-avatar", encodeURIComponent(displayAvatar || ""));
  doHeaders.set("x-radio-role", isHost ? "host" : "listener");
  doHeaders.set("x-radio-peer-id", `p_${helpers.randomToken(9)}`);

  const doReq = new Request("https://radio-do.internal/ws", {
    method: "GET",
    headers: doHeaders,
  });
  const id = env.RADIO_ROOMS.idFromName(roomId);
  return env.RADIO_ROOMS.get(id).fetch(doReq);
}

async function handleInternalRadioRooms(request, env, url, helpers) {
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!helpers.isInternalAuthorized(request, env)) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const discordId = String(url.searchParams.get("discord_user_id") || "").trim();
  let ownerFilter = null;
  if (discordId) {
    const ident = await env.USER_DB.prepare(
      "SELECT user_id FROM user_identities WHERE provider = 'discord' AND provider_user_id = ?"
    )
      .bind(discordId)
      .first();
    if (!ident) return helpers.jsonResponse({ ok: true, rooms: [] });
    ownerFilter = ident.user_id;
  }

  const res = ownerFilter
    ? await env.USER_DB.prepare(
        "SELECT * FROM radio_rooms WHERE owner_user_id = ? AND status = 'live' ORDER BY updated_at DESC LIMIT 20"
      )
        .bind(ownerFilter)
        .all()
    : await env.USER_DB.prepare(
        "SELECT * FROM radio_rooms WHERE status = 'live' AND visibility = 'public' ORDER BY listener_count DESC LIMIT 50"
      ).all();

  return helpers.jsonResponse({
    ok: true,
    rooms: (res.results || []).map((r) => serializeRoomRow(r, ownerFilter)),
  });
}


async function handleInternalRadioCommand(request, env, roomId, helpers) {
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!helpers.isInternalAuthorized(request, env)) return helpers.jsonResponse({ error: "unauthorized" }, 401);
  if (!RADIO_ROOM_ID_RE.test(roomId)) return helpers.jsonResponse({ error: "invalid_room_id" }, 400);

  const loaded = await fetchRoomWithPlaylistItems(env, roomId);
  if (!loaded) return helpers.jsonResponse({ error: "room_not_found" }, 404);
  if (loaded.roomRow.status !== "live") return helpers.jsonResponse({ error: "room_not_live" }, 409);

  const body = await helpers.parseJsonBody(request);
  if (!body || typeof body !== "object") return helpers.jsonResponse({ error: "invalid_json" }, 400);

  const nowMs = Date.now();
  const res = await applyDjCommandToRoom(env, loaded, body, nowMs);
  if (res.error) return helpers.jsonResponse({ error: res.error }, res.status || 400);
  return helpers.jsonResponse({
    ok: true,
    room: serializeRoomRow(res.updatedRoomRow, res.updatedRoomRow.owner_user_id, res.snapshot),
    sync_snapshot: res.snapshot,
    server_now_ms: nowMs,
  });
}

async function handleInternalRadioSpeaking(request, env, roomId, helpers) {
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!helpers.isInternalAuthorized(request, env)) return helpers.jsonResponse({ error: "unauthorized" }, 401);
  if (!RADIO_ROOM_ID_RE.test(roomId)) return helpers.jsonResponse({ error: "invalid_room_id" }, 400);

  const body = await helpers.parseJsonBody(request);
  if (!body || typeof body !== "object") return helpers.jsonResponse({ error: "invalid_json" }, 400);

  const speaking = Boolean(body.speaking);
  const speakerName = cleanLine(body.speaker_name || "DJ", 40);
  await notifyRadioDurableObject(env, roomId, {
    type: "voice_speaking",
    speaking,
    source: "discord",
    speaker_name: speakerName,
  });
  return helpers.jsonResponse({ ok: true, room_id: roomId, speaking, source: "discord" });
}

/* ---------------- Open Graph Metadata Helper for /m/radio/:id ---------------- */

export async function fetchPublicRadioOgMeta(roomId, url, env) {
  if (!env?.USER_DB || !RADIO_ROOM_ID_RE.test(String(roomId || ""))) return null;
  try {
    const loaded = await fetchRoomWithPlaylistItems(env, roomId);
    if (!loaded || loaded.roomRow.status !== "live") return null;

    const { roomRow, itemRows } = loaded;
    const snap = resolveRoomPlaybackSnapshot(roomRow, itemRows, Date.now());
    const np = snap.now_playing;
    const coverVid = (np && np.video_id) || roomRow.cover_video_id || "";
    const ogImage = VIDEO_ID_RE.test(coverVid)
      ? `https://i.ytimg.com/vi/${coverVid}/mqdefault.jpg`
      : `${url.origin}/assets/og-music.png`;

    const modeBadge = roomRow.mode === "dj_live" ? "DJ 同步電台" : "24H 同步電台";
    const heading = `${cleanLine(roomRow.title, 48)} · ${modeBadge}`;
    const descParts = [];
    if (np && np.title) descParts.push(`♪ ${cleanLine(np.title, 36)}`);
    descParts.push(`共 ${itemRows.length} 首純聽歌同步連播`);
    if (Number(roomRow.listener_count) > 0) descParts.push(`${roomRow.listener_count} 人收聽中`);
    const desc = descParts.join(" · ");

    return {
      title: `${heading}｜HoloDocchi Music`,
      ogTitle: `${heading}｜HoloDocchi Music`,
      description: cleanLine(desc, 160),
      ogImage,
      ogImageWidth: VIDEO_ID_RE.test(coverVid) ? "320" : "1200",
      ogImageHeight: VIDEO_ID_RE.test(coverVid) ? "180" : "630",
      ogImageAlt: heading,
      ogUrl: `${url.origin}/m/radio/${roomRow.id}`,
    };
  } catch {
    return null;
  }
}

/* ---------------- Cloudflare Durable Object: MusicRadioRoomDO ---------------- */

export class MusicRadioRoomDO {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.roomId = null;
    this.lastReactionBySocket = new WeakMap();
    this.lastChatAtBySocket = new WeakMap();
    this.lastSpeakingAtBySocket = new WeakMap();
    this.chatHistory = [];
    this.chatHistoryLoaded = false;
    this._chatSeq = 0;
    this.lastPersistedCount = -1;
    this.lastPersistedAtMs = 0;
    this.cachedRoomBundle = null;
    this.cachedRoomBundleAtMs = 0;
    this.hostVoiceActive = false;
    this.hostVoiceMode = "vad";
    this.hostSpeaking = false;
    this.hostPeerId = null;
    this.activeRtcListeners = new Set(); // peerIds currently negotiated for native_webrtc
    this._peerSeq = 0;
  }

  nextFallbackPeerId() {
    this._peerSeq += 1;
    return `p_local_${Date.now().toString(36)}_${this._peerSeq}`;
  }

  getActiveSockets() {
    if (this.state && typeof this.state.getWebSockets === "function") {
      return this.state.getWebSockets();
    }
    return this._fallbackSockets ? [...this._fallbackSockets] : [];
  }

  findSocketByPeerId(peerId) {
    if (!peerId) return null;
    for (const ws of this.getActiveSockets()) {
      const meta = this.getSocketMeta(ws);
      if (meta.peerId === peerId) return { ws, meta };
    }
    return null;
  }

  findHostSockets() {
    const out = [];
    for (const ws of this.getActiveSockets()) {
      const meta = this.getSocketMeta(ws);
      if (meta.role === "host") out.push({ ws, meta });
    }
    return out;
  }

  sendToSocket(ws, payload) {
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  broadcastJson(payload, excludeSocket = null) {
    const raw = JSON.stringify(payload);
    for (const ws of this.getActiveSockets()) {
      if (ws === excludeSocket) continue;
      try {
        ws.send(raw);
      } catch {
        // Ignore closing sockets
      }
    }
  }

  async getCachedRoomBundle(roomId) {
    if (!roomId || !this.env?.USER_DB) return null;
    const nowMs = Date.now();
    if (
      this.cachedRoomBundle &&
      this.cachedRoomBundle.roomRow?.id === roomId &&
      nowMs - this.cachedRoomBundleAtMs < DO_ROOM_CACHE_TTL_MS
    ) {
      return this.cachedRoomBundle;
    }
    const loaded = await fetchRoomWithPlaylistItems(this.env, roomId);
    if (loaded) {
      this.cachedRoomBundle = loaded;
      this.cachedRoomBundleAtMs = nowMs;
    }
    return loaded;
  }

  async ensureChatHistoryLoaded() {
    if (this.chatHistoryLoaded) return;
    this.chatHistoryLoaded = true;
    try {
      if (this.state?.storage && typeof this.state.storage.get === "function") {
        const stored = await this.state.storage.get("chat_history");
        if (Array.isArray(stored)) {
          this.chatHistory = stored.slice(-CHAT_HISTORY_LIMIT);
        }
      }
    } catch {
      // Non-fatal fallback to in-memory history
    }
  }

  async persistChatHistory() {
    try {
      if (this.state?.storage && typeof this.state.storage.put === "function") {
        await this.state.storage.put("chat_history", this.chatHistory.slice(-CHAT_HISTORY_LIMIT));
      }
    } catch {
      // Ignore transient storage write errors
    }
  }

  async clearPersistedChatHistory() {
    this.chatHistory = [];
    this.chatHistoryLoaded = true;
    try {
      if (this.state?.storage && typeof this.state.storage.delete === "function") {
        await this.state.storage.delete("chat_history");
      }
    } catch {
      // Ignore
    }
  }

  invalidateCachedRoomBundle() {
    this.cachedRoomBundle = null;
    this.cachedRoomBundleAtMs = 0;
  }

  async syncListenerCountToD1(roomId, force = false) {
    const rid = roomId || this.roomId;
    if (!rid || !this.env?.USER_DB) return;
    const count = this.getActiveSockets().length;
    const nowMs = Date.now();
    if (!force) {
      if (count === this.lastPersistedCount) return;
      const crossedZeroBoundary =
        (this.lastPersistedCount <= 0 && count > 0) || (this.lastPersistedCount > 0 && count === 0);
      if (!crossedZeroBoundary && nowMs - this.lastPersistedAtMs < LISTENER_COUNT_D1_MIN_INTERVAL_MS) {
        return;
      }
    }
    this.lastPersistedCount = count;
    this.lastPersistedAtMs = nowMs;
    try {
      await this.env.USER_DB.prepare("UPDATE radio_rooms SET listener_count = ? WHERE id = ?")
        .bind(count, rid)
        .run();
    } catch {
      // Ignore transient D1 update errors
    }
  }

  async fetch(request) {
    const url = new URL(request.url);

    // Isolated AI remote player control channel (used only by `ai-ctrl:{userId}` DO instances)
    if (url.pathname.startsWith("/_ai-ctrl/")) {
      return this.handleAiControlFetch(request, url);
    }

    // Internal broadcast triggered by Worker REST mutation (/command, PATCH, DELETE, /internal/*/speaking)
    if (url.pathname === "/internal/broadcast" && request.method === "POST") {
      let payload = null;
      try {
        payload = await request.json();
      } catch {
        return new Response(JSON.stringify({ error: "invalid_json" }), { status: 400 });
      }
      if (payload?.snapshot?.room_id) this.roomId = payload.snapshot.room_id;
      else if (payload?.room_id) this.roomId = payload.room_id;

      if (payload?.type === "voice_speaking") {
        this.hostSpeaking = Boolean(payload.speaking);
      }
      if (
        payload?.type === "sync_state" ||
        payload?.type === "room_meta_updated" ||
        payload?.type === "room_ended"
      ) {
        this.invalidateCachedRoomBundle();
      }

      const count = this.getActiveSockets().length;
      this.broadcastJson({
        ...payload,
        listener_count: count,
        server_now_ms: Date.now(),
      });

      if (payload?.type === "room_ended") {
        this.hostVoiceActive = false;
        this.hostSpeaking = false;
        this.activeRtcListeners.clear();
        await this.clearPersistedChatHistory();
        for (const ws of this.getActiveSockets()) {
          try {
            ws.close(1000, "room_ended");
          } catch {}
        }
      }
      return new Response(JSON.stringify({ ok: true, listener_count: count }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    // Client WebSocket Upgrade
    if (url.pathname === "/ws") {
      const roomId = request.headers.get("x-radio-room-id") || "";
      const role = request.headers.get("x-radio-role") === "host" ? "host" : "listener";
      const userId = request.headers.get("x-radio-user-id") || "";
      let userName = "";
      let userAvatar = "";
      try {
        userName = cleanLine(decodeURIComponent(request.headers.get("x-radio-user-name") || ""), 40);
      } catch {
        userName = "";
      }
      try {
        const decAv = decodeURIComponent(request.headers.get("x-radio-user-avatar") || "").trim();
        if (decAv.startsWith("https://") && decAv.length <= 300) userAvatar = decAv;
      } catch {
        userAvatar = "";
      }
      const peerId = request.headers.get("x-radio-peer-id") || this.nextFallbackPeerId();
      this.roomId = roomId;

      if (typeof WebSocketPair === "undefined") {
        return new Response(JSON.stringify({ error: "websocket_pair_unavailable" }), { status: 501 });
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      const metaObj = { roomId, role, userId, userName, userAvatar, peerId };
      if (this.state && typeof this.state.acceptWebSocket === "function") {
        this.state.acceptWebSocket(server, [role, roomId, peerId]);
        if (typeof server.serializeAttachment === "function") {
          server.serializeAttachment(metaObj);
        }
      } else {
        if (!this._fallbackSockets) this._fallbackSockets = new Set();
        server.accept();
        server.__meta = metaObj;
        this._fallbackSockets.add(server);
        server.addEventListener("message", (ev) => this.webSocketMessage(server, ev.data));
        server.addEventListener("close", () => this.webSocketClose(server));
        server.addEventListener("error", () => this.webSocketError(server));
      }

      if (role === "host") {
        this.hostPeerId = peerId;
      }

      const count = this.getActiveSockets().length;
      let snapshot = null;
      let roomVoiceSource = "none";
      let roomVoiceConfig = {};
      if (roomId && this.env?.USER_DB) {
        const loaded = await this.getCachedRoomBundle(roomId);
        if (loaded) {
          snapshot = resolveRoomPlaybackSnapshot(loaded.roomRow, loaded.itemRows, Date.now());
          roomVoiceSource = loaded.roomRow.voice_source || "none";
          roomVoiceConfig = parseJsonSafe(loaded.roomRow.voice_config_json, {});
        }
      }

      await this.ensureChatHistoryLoaded();
      this.sendToSocket(server, {
        type: "hello",
        room_id: roomId,
        role,
        peer_id: peerId,
        listener_count: count,
        snapshot,
        chat_name: userName || (role === "host" ? "台主" : "聽眾"),
        chat_history: this.chatHistory,
        voice_status: {
          voice_source: roomVoiceSource,
          voice_config: roomVoiceConfig,
          host_mic_active: this.hostVoiceActive,
          host_peer_id: this.hostPeerId,
          speaking: this.hostSpeaking,
        },
        server_now_ms: Date.now(),
      });

      this.broadcastJson(
        {
          type: "presence",
          listener_count: count,
          server_now_ms: Date.now(),
        },
        server
      );
      await this.syncListenerCountToD1(roomId, false);

      try {
        return new Response(null, { status: 101, webSocket: client });
      } catch {
        return { status: 101, webSocket: client, headers: new Headers() };
      }
    }

    return new Response("Not Found", { status: 404 });
  }

  getSocketMeta(ws) {
    if (typeof ws.deserializeAttachment === "function") {
      const att = ws.deserializeAttachment();
      if (att && typeof att === "object") return att;
    }
    return ws.__meta || { roomId: this.roomId || "", role: "listener", userId: "", peerId: "" };
  }

  async handleAiControlFetch(request, url) {
    const rawChannel = url.searchParams.get("channel");
    const channel = rawChannel === "viewer" ? "viewer" : rawChannel === "site" ? "site" : rawChannel === "any" ? "any" : "player";
    const targetKind = channel === "viewer" ? "ai_viewer" : channel === "site" ? "ai_site" : "ai_player";
    const getChannelSockets = () =>
      this.getActiveSockets().filter((ws) => {
        const k = this.getSocketMeta(ws)?.kind;
        if (channel === "any") return k === "ai_player" || k === "ai_viewer" || k === "ai_site";
        return k === targetKind;
      });

    if (url.pathname === "/_ai-ctrl/ws") {
      const userId = request.headers.get("x-ai-ctrl-user-id") || "";
      const caps = String(url.searchParams.get("caps") || "").split(",").map((s) => s.trim()).filter(Boolean);
      const clientVer = String(url.searchParams.get("v") || "");
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      const metaObj = {
        kind: targetKind,
        channel,
        userId,
        connectedAt: Date.now(),
        clientVer,
        supportsNavigate: caps.includes("navigate"),
        peerId: `ai_${channel}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      };
      if (typeof this.state.acceptWebSocket === "function") {
        this.state.acceptWebSocket(server);
        if (typeof server.serializeAttachment === "function") {
          server.serializeAttachment(metaObj);
        }
      } else {
        if (!this._fallbackSockets) this._fallbackSockets = new Set();
        server.accept();
        server.__meta = metaObj;
        this._fallbackSockets.add(server);
        server.addEventListener("message", (ev) => this.webSocketMessage(server, ev.data));
        server.addEventListener("close", () => this.webSocketClose(server));
        server.addEventListener("error", () => this.webSocketError(server));
      }
      this.sendToSocket(server, { type: "ai_ctrl_hello", channel, connected: true, server_now_ms: Date.now() });
      try {
        return new Response(null, { status: 101, webSocket: client });
      } catch {
        return { status: 101, webSocket: client, headers: new Headers() };
      }
    }

    if (url.pathname === "/_ai-ctrl/state" && request.method === "GET") {
      const sockets = getChannelSockets().sort(
        (a, b) => Number(this.getSocketMeta(b)?.connectedAt || 0) - Number(this.getSocketMeta(a)?.connectedAt || 0)
      );
      const newestMeta = sockets.length ? this.getSocketMeta(sockets[0]) : null;
      let st =
        channel === "viewer"
          ? this.aiViewerState || null
          : channel === "site"
            ? this.aiSiteState || null
            : this.aiPlayerState || null;
      if (channel === "viewer" && this.aiViewerStateByPeer && sockets.length > 0) {
        for (const ws of sockets) {
          const pid = this.getSocketMeta(ws)?.peerId;
          if (pid && this.aiViewerStateByPeer.has(pid)) {
            st = this.aiViewerStateByPeer.get(pid);
            break;
          }
        }
      }
      const ack =
        channel === "viewer"
          ? this.aiViewerLastAck || null
          : channel === "site"
            ? this.aiSiteLastAck || null
            : this.aiLastAck || null;
      return new Response(
        JSON.stringify({
          ok: true,
          channel,
          connected_clients: sockets.length,
          reported_client_id: st?.reported_client_id || newestMeta?.peerId || null,
          newest_client_id: newestMeta?.peerId || null,
          client_ids: sockets.map((s) => this.getSocketMeta(s)?.peerId).filter(Boolean),
          state: st,
          last_ack: ack,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    if (url.pathname === "/_ai-ctrl/command" && request.method === "POST") {
      let cmd = null;
      try {
        cmd = await request.json();
      } catch {
        return new Response(JSON.stringify({ error: "invalid_json" }), { status: 400 });
      }
      if (channel === "viewer") this.aiViewerLastCommand = cmd;
      else this.aiLastCommand = cmd;
      const sockets = getChannelSockets().sort(
        (a, b) => Number(this.getSocketMeta(b)?.connectedAt || 0) - Number(this.getSocketMeta(a)?.connectedAt || 0)
      );
      const navCapable = cmd?.action === "navigate"
        ? sockets.filter((ws) => this.getSocketMeta(ws)?.supportsNavigate)
        : sockets;
      const pool = navCapable.length > 0 ? navCapable : sockets;
      // Target the single newest capable socket to avoid stale background tabs fighting commands
      const targetSockets = pool.length > 1 ? [pool[0]] : pool;
      let delivered = 0;
      let deliveredChannel = null;
      const payloadStr = JSON.stringify({ type: "ai_ctrl_command", channel, command: cmd });
      for (const ws of targetSockets) {
        try {
          ws.send(payloadStr);
          delivered += 1;
          deliveredChannel = this.getSocketMeta(ws)?.channel || channel;
        } catch {
          // ignore broken socket
        }
      }
      return new Response(
        JSON.stringify({
          ok: true,
          channel,
          delivered_clients: delivered,
          delivered_channel: deliveredChannel,
          navigate_capable_clients: navCapable.length,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    return new Response("Not Found", { status: 404 });
  }

  async webSocketMessage(ws, rawMessage) {
    const text = typeof rawMessage === "string" ? rawMessage : new TextDecoder().decode(rawMessage);
    if (!text || text.length > MAX_RTC_SIGNAL_BYTES) return;

    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    const aiMeta = this.getSocketMeta(ws);
    if (aiMeta?.kind === "ai_player" || aiMeta?.kind === "ai_viewer" || aiMeta?.kind === "ai_site") {
      const isViewer = aiMeta.kind === "ai_viewer";
      const isSite = aiMeta.kind === "ai_site";
      if (msg?.type === "ping") {
        this.sendToSocket(ws, { type: "pong", server_now_ms: Date.now() });
      } else if (msg?.type === "state" && msg.state && typeof msg.state === "object") {
        const nextSt = {
          ...msg.state,
          reported_client_id: aiMeta.peerId || null,
          updated_at: Math.floor(Date.now() / 1000),
        };
        if (isViewer) {
          if (!this.aiViewerStateByPeer) this.aiViewerStateByPeer = new Map();
          if (aiMeta.peerId) this.aiViewerStateByPeer.set(aiMeta.peerId, nextSt);
          this.aiViewerState = nextSt;
        } else if (isSite) this.aiSiteState = nextSt;
        else this.aiPlayerState = nextSt;
      } else if (msg?.type === "ack" && msg.command_id) {
        const nextAck = {
          command_id: String(msg.command_id),
          client_id: aiMeta.peerId || null,
          ok: Boolean(msg.ok),
          error: msg.error ? String(msg.error) : null,
          warning: msg.warning ? String(msg.warning) : null,
          autoplay_blocked: Boolean(msg.autoplay_blocked),
          hint: msg.hint ? String(msg.hint) : null,
          at: Math.floor(Date.now() / 1000),
        };
        if (isViewer) this.aiViewerLastAck = nextAck;
        else if (isSite) this.aiSiteLastAck = nextAck;
        else this.aiLastAck = nextAck;
      }
      return;
    }
    if (!msg || typeof msg !== "object") return;

    const isRtcSignal =
      msg.type === "rtc_offer" ||
      msg.type === "rtc_answer" ||
      msg.type === "rtc_ice" ||
      msg.type === "rtc_listener_ready" ||
      msg.type === "rtc_listener_leave";
    if (!isRtcSignal && text.length > MAX_WS_MESSAGE_BYTES) return;

    const meta = this.getSocketMeta(ws);
    if (meta.roomId && !this.roomId) this.roomId = meta.roomId;
    const nowMs = Date.now();

    if (msg.type === "ping") {
      this.sendToSocket(ws, {
        type: "pong",
        client_sent_ms: Number(msg.client_sent_ms || 0),
        listener_count: this.getActiveSockets().length,
        server_now_ms: nowMs,
      });
      return;
    }

    if (msg.type === "reaction") {
      const emoji = String(msg.emoji || "");
      if (!ALLOWED_REACTION_SET.has(emoji)) return;
      const lastAt = this.lastReactionBySocket.get(ws) || 0;
      if (nowMs - lastAt < REACTION_COOLDOWN_MS) return;
      this.lastReactionBySocket.set(ws, nowMs);

      this.broadcastJson({
        type: "reaction",
        emoji,
        from_role: meta.role,
        server_now_ms: nowMs,
      });
      return;
    }

    if (msg.type === "chat_send") {
      if (!meta.userId) {
        this.sendToSocket(ws, { type: "chat_error", error: "login_required", server_now_ms: nowMs });
        return;
      }
      const lastChatAt = this.lastChatAtBySocket.get(ws) || 0;
      if (nowMs - lastChatAt < CHAT_COOLDOWN_MS) {
        this.sendToSocket(ws, { type: "chat_error", error: "rate_limited", server_now_ms: nowMs });
        return;
      }
      const text = cleanLine(msg.text || "", MAX_CHAT_TEXT_LEN);
      if (!text) return;
      this.lastChatAtBySocket.set(ws, nowMs);
      this._chatSeq += 1;
      const chatMsg = {
        id: `cm_${nowMs.toString(36)}_${this._chatSeq}`,
        text,
        author: meta.userName || (meta.role === "host" ? "台主" : "聽眾"),
        avatar: meta.userAvatar || "",
        role: meta.role,
        ts: nowMs,
      };
      await this.ensureChatHistoryLoaded();
      this.chatHistory.push(chatMsg);
      if (this.chatHistory.length > CHAT_HISTORY_LIMIT) {
        this.chatHistory.splice(0, this.chatHistory.length - CHAT_HISTORY_LIMIT);
      }
      await this.persistChatHistory();
      this.broadcastJson({
        type: "chat_message",
        message: chatMsg,
        server_now_ms: nowMs,
      });
      return;
    }

    if (msg.type === "chat_set_name") {
      if (!meta.userId) return;
      const nextName = cleanLine(msg.name || "", 30);
      const updatedMeta = {
        ...meta,
        userName: nextName || meta.userName || (meta.role === "host" ? "台主" : "聽眾"),
      };
      if (typeof ws.serializeAttachment === "function") {
        ws.serializeAttachment(updatedMeta);
      } else {
        ws.__meta = updatedMeta;
      }
      this.sendToSocket(ws, {
        type: "chat_name_updated",
        name: updatedMeta.userName,
        server_now_ms: nowMs,
      });
      return;
    }

    if (msg.type === "chat_delete") {
      if (meta.role !== "host") return;
      const targetId = String(msg.id || "").trim();
      if (!targetId) return;
      await this.ensureChatHistoryLoaded();
      const prevLen = this.chatHistory.length;
      this.chatHistory = this.chatHistory.filter((m) => m.id !== targetId);
      if (this.chatHistory.length !== prevLen) {
        await this.persistChatHistory();
        this.broadcastJson({
          type: "chat_deleted",
          id: targetId,
          server_now_ms: nowMs,
        });
      }
      return;
    }

    /* ---- Phase 3: Host Voice Announce & Speaking Auto-Ducking Broadcast ---- */
    if (msg.type === "voice_announce") {
      if (meta.role !== "host") {
        this.sendToSocket(ws, { type: "voice_error", error: "forbidden_not_host", server_now_ms: nowMs });
        return;
      }
      this.hostVoiceActive = Boolean(msg.active);
      this.hostVoiceMode = msg.mode === "ptt" ? "ptt" : "vad";
      this.hostPeerId = meta.peerId;
      if (!this.hostVoiceActive) {
        this.hostSpeaking = false;
        this.activeRtcListeners.clear();
      }
      this.broadcastJson({
        type: "voice_status",
        active: this.hostVoiceActive,
        mode: this.hostVoiceMode,
        host_peer_id: this.hostPeerId,
        speaking: this.hostSpeaking,
        server_now_ms: nowMs,
      });
      return;
    }

    if (msg.type === "voice_speaking") {
      if (meta.role !== "host") return;
      const lastSpk = this.lastSpeakingAtBySocket.get(ws) || 0;
      const nextSpk = Boolean(msg.speaking);
      if (nextSpk === this.hostSpeaking && nowMs - lastSpk < SPEAKING_MIN_INTERVAL_MS) return;
      this.lastSpeakingAtBySocket.set(ws, nowMs);
      this.hostSpeaking = nextSpk;
      this.broadcastJson(
        {
          type: "voice_speaking",
          speaking: this.hostSpeaking,
          source: "native_webrtc",
          server_now_ms: nowMs,
        },
        ws
      );
      return;
    }

    /* ---- Phase 3: Strict Star-Topology WebRTC Signaling (Host <-> Listener Only) ---- */
    if (msg.type === "rtc_listener_ready") {
      if (meta.role !== "listener" || !meta.peerId) return;
      if (!this.hostVoiceActive) {
        this.sendToSocket(ws, { type: "voice_error", error: "host_mic_inactive", server_now_ms: nowMs });
        return;
      }
      if (!this.activeRtcListeners.has(meta.peerId) && this.activeRtcListeners.size >= MAX_WEBRTC_VOICE_PEERS) {
        this.sendToSocket(ws, {
          type: "rtc_capacity_full",
          max: MAX_WEBRTC_VOICE_PEERS,
          server_now_ms: nowMs,
        });
        return;
      }
      this.activeRtcListeners.add(meta.peerId);
      for (const h of this.findHostSockets()) {
        this.sendToSocket(h.ws, {
          type: "rtc_listener_ready",
          from_peer_id: meta.peerId,
          active_rtc_peers: this.activeRtcListeners.size,
          server_now_ms: nowMs,
        });
      }
      return;
    }

    if (msg.type === "rtc_listener_leave") {
      if (meta.peerId) {
        this.activeRtcListeners.delete(meta.peerId);
        for (const h of this.findHostSockets()) {
          this.sendToSocket(h.ws, {
            type: "rtc_peer_left",
            from_peer_id: meta.peerId,
            active_rtc_peers: this.activeRtcListeners.size,
            server_now_ms: nowMs,
          });
        }
      }
      return;
    }

    if (msg.type === "rtc_offer") {
      // Only Host may send WebRTC audio offers to a specific Listener
      if (meta.role !== "host") {
        this.sendToSocket(ws, { type: "voice_error", error: "only_host_can_offer", server_now_ms: nowMs });
        return;
      }
      const target = this.findSocketByPeerId(String(msg.target_peer_id || ""));
      if (!target || target.meta.role !== "listener" || !msg.sdp) return;
      this.sendToSocket(target.ws, {
        type: "rtc_offer",
        from_peer_id: meta.peerId,
        sdp: msg.sdp,
        server_now_ms: nowMs,
      });
      return;
    }

    if (msg.type === "rtc_answer") {
      // Only Listener may send WebRTC answers back to Host (never listener -> listener!)
      if (meta.role !== "listener") return;
      const target = this.findSocketByPeerId(String(msg.target_peer_id || ""));
      if (!target || target.meta.role !== "host" || !msg.sdp) return;
      this.sendToSocket(target.ws, {
        type: "rtc_answer",
        from_peer_id: meta.peerId,
        sdp: msg.sdp,
        server_now_ms: nowMs,
      });
      return;
    }

    if (msg.type === "rtc_ice") {
      const target = this.findSocketByPeerId(String(msg.target_peer_id || ""));
      if (!target || !msg.candidate) return;
      // Enforce strict star isolation: one end MUST be host and the other MUST be listener
      if (meta.role === target.meta.role) return;
      this.sendToSocket(target.ws, {
        type: "rtc_ice",
        from_peer_id: meta.peerId,
        candidate: msg.candidate,
        server_now_ms: nowMs,
      });
      return;
    }

    if (msg.type === "dj_command" && meta.role === "host" && meta.roomId && this.env?.USER_DB) {
      const loaded = await this.getCachedRoomBundle(meta.roomId);
      if (!loaded || loaded.roomRow.status !== "live") return;
      const res = await applyDjCommandToRoom(this.env, loaded, msg, nowMs);
      this.invalidateCachedRoomBundle();
      if (res.error) {
        this.sendToSocket(ws, { type: "command_error", error: res.error, server_now_ms: nowMs });
      }
    }
  }

  async webSocketClose(ws) {
    if (this._fallbackSockets) this._fallbackSockets.delete(ws);
    const meta = this.getSocketMeta(ws);
    try {
      ws.close(1000, "closed");
    } catch {}
    if (meta?.kind === "ai_player" || meta?.kind === "ai_viewer" || meta?.kind === "ai_site") return;

    const nowMs = Date.now();
    if (meta.role === "host" && this.findHostSockets().length === 0) {
      if (this.hostVoiceActive || this.hostSpeaking) {
        this.hostVoiceActive = false;
        this.hostSpeaking = false;
        this.activeRtcListeners.clear();
        this.broadcastJson({
          type: "voice_status",
          active: false,
          speaking: false,
          host_peer_id: null,
          server_now_ms: nowMs,
        });
      }
    } else if (meta.peerId && this.activeRtcListeners.has(meta.peerId)) {
      this.activeRtcListeners.delete(meta.peerId);
      for (const h of this.findHostSockets()) {
        this.sendToSocket(h.ws, {
          type: "rtc_peer_left",
          from_peer_id: meta.peerId,
          active_rtc_peers: this.activeRtcListeners.size,
          server_now_ms: nowMs,
        });
      }
    }

    const count = this.getActiveSockets().length;
    this.broadcastJson({
      type: "presence",
      listener_count: count,
      server_now_ms: nowMs,
    });
    await this.syncListenerCountToD1(meta.roomId || this.roomId, false);
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }
}

/* ---------------- Main Route Dispatcher ---------------- */

export async function handleMusicRadioApiRoute(request, env, url, helpers) {
  const { pathname } = url;
  const method = request.method;

  if (pathname === "/api/radio/rooms" && method === "GET") {
    return handleListRadioRooms(request, env, url, helpers);
  }
  if (pathname === "/api/radio/rooms" && method === "POST") {
    return handleCreateRadioRoom(request, env, url, helpers);
  }

  const wsMatch = pathname.match(/^\/api\/radio\/rooms\/(rm_[A-Za-z0-9_-]{8,32})\/ws\/?$/);
  if (wsMatch && method === "GET") {
    return handleRadioWebSocketUpgrade(request, env, url, wsMatch[1], helpers);
  }

  const stateMatch = pathname.match(/^\/api\/radio\/rooms\/(rm_[A-Za-z0-9_-]{8,32})\/state\/?$/);
  if (stateMatch && method === "GET") {
    return handleGetRadioRoomState(env, stateMatch[1], helpers);
  }

  const cmdMatch = pathname.match(/^\/api\/radio\/rooms\/(rm_[A-Za-z0-9_-]{8,32})\/command\/?$/);
  if (cmdMatch && method === "POST") {
    return handlePostRadioCommand(request, env, url, cmdMatch[1], helpers);
  }

  const roomMatch = pathname.match(/^\/api\/radio\/rooms\/(rm_[A-Za-z0-9_-]{8,32})\/?$/);
  if (roomMatch) {
    const roomId = roomMatch[1];
    if (method === "GET") return handleGetRadioRoomDetail(request, env, roomId, helpers);
    if (method === "PATCH") return handlePatchRadioRoom(request, env, url, roomId, helpers);
    if (method === "DELETE") return handleDeleteRadioRoom(request, env, url, roomId, helpers);
  }

  if (pathname === "/api/internal/radio/rooms" && method === "GET") {
    return handleInternalRadioRooms(request, env, url, helpers);
  }
  const intCmdMatch = pathname.match(/^\/api\/internal\/radio\/rooms\/(rm_[A-Za-z0-9_-]{8,32})\/command\/?$/);
  if (intCmdMatch && method === "POST") {
    return handleInternalRadioCommand(request, env, intCmdMatch[1], helpers);
  }
  const intSpkMatch = pathname.match(/^\/api\/internal\/radio\/rooms\/(rm_[A-Za-z0-9_-]{8,32})\/speaking\/?$/);
  if (intSpkMatch && method === "POST") {
    return handleInternalRadioSpeaking(request, env, intSpkMatch[1], helpers);
  }

  return null;
}
