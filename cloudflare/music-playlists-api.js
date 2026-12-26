/* HoloDocchi Music — Custom Playlists, Cut-Point Fine-Tuning, Timestamp Calibration & Discord Identity API
 *
 * Modular Cloudflare Worker + D1 handler invoked by `user-auth-api.js` and `worker.js`.
 *
 * Key Design Invariants:
 * - Strict CSRF origin enforcement (`isSameOriginMutation`) on all state-mutating endpoints.
 * - Resource caps per user (max 50 playlists, max 5000 items/playlist) to stay well inside D1 Free Tier.
 * - Dual-layer timestamp model:
 *     1. `playlist_items` stores personal `custom_start_seconds` / `custom_end_seconds` without restricting user creativity.
 *     2. `timestamp_feedbacks` silently records crowdsourced calibration votes ONLY when adjustments fall within
 *        ±15s of canonical timestamps (or supply a missing end timestamp within 15s–1200s), deduplicated 1 vote/user.
 * - Extensibility seams pre-reserved:
 *     - `user_identities` table + optional Discord OAuth2 sign-in / account-linking (`/auth/discord/*`) + internal bot lookup.
 *     - `voice_source` ('none' | 'discord' | 'native_webrtc') & `voice_config_json` on `playlists` for Phase 2/3 radio.
 */

const DISCORD_STATE_COOKIE = "hv_discord_oauth_state";
const STATE_TTL_SEC = 60 * 10; // 10 minutes
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{20,30}$/;
const PLAYLIST_ID_RE = /^pl_[A-Za-z0-9_-]{8,32}$/;
const ITEM_ID_RE = /^pli_[A-Za-z0-9_-]{8,32}$/;
const SONG_ID_RE = /^[A-Za-z0-9_:-]{1,64}$/;

const MAX_PLAYLISTS_PER_USER = 50;
const MAX_ITEMS_PER_PLAYLIST = 5000;
const D1_BATCH_CHUNK_SIZE = 100;
const MAX_VIDEO_SECONDS = 86400 * 2; // 48 hours upper bound

async function runD1BatchChunked(db, stmts, chunkSize = D1_BATCH_CHUNK_SIZE) {
  if (!Array.isArray(stmts) || stmts.length === 0) return;
  for (let i = 0; i < stmts.length; i += chunkSize) {
    await db.batch(stmts.slice(i, i + chunkSize));
  }
}
const DEFAULT_OPEN_TRACK_DURATION_SEC = 240; // Fallback estimate when end_seconds is null

// Crowdsourced calibration filter thresholds
export const CALIBRATION_MAX_DELTA_SEC = 15;
export const CALIBRATION_MIN_DURATION_SEC = 15;
export const CALIBRATION_MAX_DURATION_SEC = 1200;

const VALID_VISIBILITIES = new Set(["private", "unlisted", "public"]);
const VALID_VOICE_SOURCES = new Set(["none", "discord", "native_webrtc"]);

export function isDiscordAuthConfigured(env) {
  return Boolean(
    env &&
      env.USER_DB &&
      env.DISCORD_CLIENT_ID &&
      env.DISCORD_CLIENT_SECRET &&
      env.SESSION_SECRET
  );
}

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

function makePrefixedId(prefix, randomTokenFn) {
  return `${prefix}_${randomTokenFn(12)}`;
}

function clampInt(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  if (r < min || r > max) return null;
  return r;
}

function clampSec(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n * 10) / 10;
  if (r < min || r > max) return null;
  return r;
}

export function computeEffectiveItemWindow(row) {
  const baseStart = Math.max(0, Number(row.base_start_seconds || 0));
  const baseEnd =
    row.base_end_seconds !== null && row.base_end_seconds !== undefined
      ? Math.max(baseStart, Number(row.base_end_seconds))
      : null;
  const hasCustomStart =
    row.custom_start_seconds !== null &&
    row.custom_start_seconds !== undefined &&
    Number.isFinite(Number(row.custom_start_seconds));
  const hasCustomEnd =
    row.custom_end_seconds !== null &&
    row.custom_end_seconds !== undefined &&
    Number.isFinite(Number(row.custom_end_seconds));

  const effectiveStart = hasCustomStart ? Math.max(0, Number(row.custom_start_seconds)) : baseStart;
  let effectiveEnd = hasCustomEnd ? Number(row.custom_end_seconds) : baseEnd;
  if (effectiveEnd !== null && effectiveEnd <= effectiveStart) {
    effectiveEnd = baseEnd !== null && baseEnd > effectiveStart ? baseEnd : null;
  }
  const durationSeconds =
    effectiveEnd !== null && effectiveEnd > effectiveStart
      ? effectiveEnd - effectiveStart
      : DEFAULT_OPEN_TRACK_DURATION_SEC;

  return {
    baseStart,
    baseEnd,
    effectiveStart,
    effectiveEnd,
    hasCustomStart,
    hasCustomEnd,
    durationSeconds,
    autoSkipEligible: effectiveEnd !== null && effectiveEnd > effectiveStart,
  };
}

export function evaluateTimestampCalibration({
  baseStartSeconds,
  baseEndSeconds,
  customStartSeconds,
  customEndSeconds,
}) {
  const hasCustomStart = customStartSeconds !== null && customStartSeconds !== undefined;
  const hasCustomEnd = customEndSeconds !== null && customEndSeconds !== undefined;

  if (!hasCustomStart && !hasCustomEnd) {
    return { action: "clear" };
  }

  const effectiveStart = hasCustomStart ? customStartSeconds : baseStartSeconds;
  const effectiveEnd = hasCustomEnd ? customEndSeconds : baseEndSeconds;

  if (effectiveEnd !== null && effectiveEnd !== undefined && effectiveEnd <= effectiveStart) {
    return { action: "skip", reason: "invalid_window" };
  }

  let suggestedStart = null;
  let startDelta = null;
  if (hasCustomStart) {
    const delta = customStartSeconds - baseStartSeconds;
    if (Math.abs(delta) <= CALIBRATION_MAX_DELTA_SEC) {
      suggestedStart = customStartSeconds;
      startDelta = delta;
    }
  }

  let suggestedEnd = null;
  let endDelta = null;
  if (hasCustomEnd) {
    if (baseEndSeconds !== null && baseEndSeconds !== undefined) {
      const delta = customEndSeconds - baseEndSeconds;
      if (Math.abs(delta) <= CALIBRATION_MAX_DELTA_SEC) {
        suggestedEnd = customEndSeconds;
        endDelta = delta;
      }
    } else {
      // Missing end_seconds in static catalog: accept reasonable song duration (15s .. 1200s)
      const dur = customEndSeconds - effectiveStart;
      if (dur >= CALIBRATION_MIN_DURATION_SEC && dur <= CALIBRATION_MAX_DURATION_SEC) {
        suggestedEnd = customEndSeconds;
        endDelta = null;
      }
    }
  }

  if (suggestedStart === null && suggestedEnd === null) {
    return { action: "skip", reason: "outside_calibration_threshold" };
  }

  return {
    action: "record",
    suggestedStart,
    suggestedEnd,
    startDelta,
    endDelta,
  };
}

export function computeMedianInt(values) {
  const nums = (values || [])
    .filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)))
    .map((v) => Number(v))
    .sort((a, b) => a - b);
  if (nums.length === 0) return null;
  const mid = Math.floor(nums.length / 2);
  if (nums.length % 2 === 1) return Math.round(nums[mid]);
  return Math.round((nums[mid - 1] + nums[mid]) / 2);
}

function resolvePlaylistPublicHandle(settingsJson, dcName) {
  try {
    const s = JSON.parse(settingsJson || "{}");
    const custom = String(s?.display_name || "").replace(/\s+/g, " ").trim().slice(0, 30);
    if (custom) return custom;
  } catch {
    // ignore
  }
  return String(dcName || "").replace(/\s+/g, " ").trim().slice(0, 40);
}

function serializePlaylistRow(row, currentUserId, ownerName = "") {
  let voiceConfig = {};
  try {
    voiceConfig = JSON.parse(row.voice_config_json || "{}");
    if (!voiceConfig || typeof voiceConfig !== "object" || Array.isArray(voiceConfig)) voiceConfig = {};
  } catch {
    voiceConfig = {};
  }
  const resolvedOwner =
    ownerName ||
    (row.owner_settings_json !== undefined || row.owner_dc_name !== undefined
      ? resolvePlaylistPublicHandle(row.owner_settings_json, row.owner_dc_name)
      : row.owner_name || "");
  return {
    id: row.id,
    owner_user_id: row.owner_user_id,
    owner_name: resolvedOwner,
    is_owner: Boolean(currentUserId && currentUserId === row.owner_user_id),
    title: row.title,
    description: row.description || "",
    visibility: row.visibility || "private",
    cover_video_id: row.cover_video_id || "",
    item_count: Number(row.item_count || 0),
    total_duration_seconds: Number(row.total_duration_seconds || 0),
    voice_source: row.voice_source || "none",
    voice_config: voiceConfig,
    share_path: `/m/pl/${row.id}`,
    created_at: Number(row.created_at || 0),
    updated_at: Number(row.updated_at || 0),
  };
}

function serializePlaylistItemRow(row) {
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
    created_at: Number(row.created_at || 0),
    updated_at: Number(row.updated_at || 0),
  };
}

function sanitizeIncomingItem(raw) {
  if (!raw || typeof raw !== "object") return { error: "invalid_item_payload" };
  const videoId = String(raw.video_id || "").trim();
  if (!VIDEO_ID_RE.test(videoId)) return { error: "invalid_video_id" };

  const baseStart = clampInt(raw.base_start_seconds ?? raw.start_seconds, 0, MAX_VIDEO_SECONDS);
  if (baseStart === null) return { error: "invalid_base_start_seconds" };

  let baseEnd = null;
  const rawBaseEnd = raw.base_end_seconds !== undefined ? raw.base_end_seconds : raw.end_seconds;
  if (rawBaseEnd !== null && rawBaseEnd !== undefined && rawBaseEnd !== "") {
    const parsedEnd = clampInt(rawBaseEnd, 0, MAX_VIDEO_SECONDS);
    if (parsedEnd !== null && parsedEnd > baseStart) {
      baseEnd = parsedEnd;
    }
  }

  let customStart = null;
  if (raw.custom_start_seconds !== null && raw.custom_start_seconds !== undefined && raw.custom_start_seconds !== "") {
    customStart = clampSec(raw.custom_start_seconds, 0, MAX_VIDEO_SECONDS);
    if (customStart === null) return { error: "invalid_custom_start_seconds" };
  }

  let customEnd = null;
  if (raw.custom_end_seconds !== null && raw.custom_end_seconds !== undefined && raw.custom_end_seconds !== "") {
    const effStart = customStart !== null ? customStart : baseStart;
    const minEnd = Math.round((effStart + 0.1) * 10) / 10;
    customEnd = clampSec(raw.custom_end_seconds, minEnd, MAX_VIDEO_SECONDS);
    if (customEnd === null) return { error: "invalid_custom_end_seconds" };
  }

  const trackIndex = clampInt(raw.track_index ?? 1, 1, 999) || 1;
  const rawSongId = cleanLine(raw.song_id || "", 64);
  const songId = SONG_ID_RE.test(rawSongId) ? rawSongId : "";
  const title = cleanLine(raw.title || raw.title_canonical || "未命名歌曲", 160);
  const artist = cleanLine(raw.original_artist || raw.artist || "", 120);
  const rawChannelId = String(raw.channel_id || "").trim();
  const channelId = CHANNEL_ID_RE.test(rawChannelId) ? rawChannelId : "";
  const channelName = cleanLine(raw.channel_name || "", 100);
  const singers = Array.isArray(raw.singers)
    ? raw.singers.slice(0, 16).map((s) => cleanLine(s, 60)).filter(Boolean)
    : [];

  return {
    value: {
      videoId,
      trackIndex,
      songId,
      baseStart,
      baseEnd,
      customStart,
      customEnd,
      title,
      artist,
      channelId,
      channelName,
      singersJson: JSON.stringify(singers),
    },
  };
}

async function recalculatePlaylistSummary(env, playlistId, now) {
  const itemsRes = await env.USER_DB.prepare(
    `SELECT video_id, base_start_seconds, base_end_seconds, custom_start_seconds, custom_end_seconds
     FROM playlist_items
     WHERE playlist_id = ?
     ORDER BY sort_order ASC, created_at ASC`
  )
    .bind(playlistId)
    .all();

  const rows = itemsRes.results || [];
  const itemCount = rows.length;
  const coverVideoId = rows.length > 0 ? String(rows[0].video_id || "") : "";
  let totalDuration = 0;
  for (const r of rows) {
    totalDuration += computeEffectiveItemWindow(r).durationSeconds;
  }

  const totalDurationRounded = Math.round(totalDuration);
  await env.USER_DB.prepare(
    `UPDATE playlists
     SET item_count = ?, total_duration_seconds = ?, cover_video_id = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(itemCount, totalDurationRounded, coverVideoId, now, playlistId)
    .run();

  return { itemCount, totalDuration: totalDurationRounded, coverVideoId };
}

/* ---------------- Discord OAuth2 Sign-In & Account Linking ---------------- */

async function handleDiscordStart(request, env, url, helpers) {
  if (!isDiscordAuthConfigured(env)) {
    return helpers.jsonResponse({ error: "discord_auth_not_configured" }, 503);
  }
  const nextPath = helpers.sanitizeNextPath(url.searchParams.get("next") || "/m");
  const mode = url.searchParams.get("mode") === "link" ? "link" : "login";
  const currentUserId = await helpers.getSessionUserId(request, env);
  if (mode === "link" && !currentUserId) {
    return helpers.jsonResponse({ error: "unauthorized_link_requires_session" }, 401);
  }

  const nonce = helpers.randomToken(18);
  const statePayload = helpers.toBase64Url(
    new TextEncoder().encode(JSON.stringify({ n: nonce, next: nextPath, mode }))
  );
  const redirectUri = `${url.origin}/auth/discord/callback`;

  const clientId = String(env.DISCORD_CLIENT_ID || "").trim();
  const authUrl = new URL("https://discord.com/api/oauth2/authorize");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "identify");
  authUrl.searchParams.set("state", statePayload);

  const isSecure = url.protocol === "https:";
  return new Response(null, {
    status: 302,
    headers: {
      location: authUrl.toString(),
      "set-cookie": helpers.buildCookie(DISCORD_STATE_COOKIE, nonce, STATE_TTL_SEC, isSecure),
      "cache-control": "no-store",
    },
  });
}

function appendAuthError(nextPath, errCode, sanitizeFn) {
  const safe = sanitizeFn(nextPath || "/me/");
  const sep = safe.includes("?") ? "&" : "?";
  return `${safe}${sep}auth_error=${encodeURIComponent(errCode)}`;
}

async function handleDiscordCallback(request, env, url, helpers) {
  if (!isDiscordAuthConfigured(env)) {
    return helpers.jsonResponse({ error: "discord_auth_not_configured" }, 503);
  }
  const isSecure = url.protocol === "https:";
  const clearState = helpers.buildCookie(DISCORD_STATE_COOKIE, "", 0, isSecure);

  const errParam = url.searchParams.get("error");
  if (errParam) {
    return new Response(null, {
      status: 302,
      headers: {
        location: `/me/?auth_error=${encodeURIComponent(errParam)}`,
        "set-cookie": clearState,
      },
    });
  }

  const code = url.searchParams.get("code");
  const stateParam = url.searchParams.get("state");
  const cookies = helpers.parseCookies(request.headers.get("cookie"));
  const cookieNonce = cookies[DISCORD_STATE_COOKIE];

  let nextPath = "/me/";
  let mode = "login";
  try {
    const parsed = JSON.parse(new TextDecoder().decode(helpers.fromBase64Url(stateParam || "")));
    if (!code || !cookieNonce || !parsed || !helpers.timingSafeEqual(String(parsed.n || ""), cookieNonce)) {
      return new Response(null, {
        status: 302,
        headers: { location: "/me/?auth_error=invalid_discord_state", "set-cookie": clearState },
      });
    }
    nextPath = helpers.sanitizeNextPath(parsed.next || "/me/");
    mode = parsed.mode === "link" ? "link" : "login";
  } catch {
    return new Response(null, {
      status: 302,
      headers: { location: "/me/?auth_error=invalid_discord_state", "set-cookie": clearState },
    });
  }

  const redirectUri = `${url.origin}/auth/discord/callback`;
  const discordClientId = String(env.DISCORD_CLIENT_ID || "").trim();
  const discordClientSecret = String(env.DISCORD_CLIENT_SECRET || "").trim();
  const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "user-agent": "HoloDocchi-OAuth/1.0 (https://holodocchi.com)",
    },
    body: new URLSearchParams({
      client_id: discordClientId,
      client_secret: discordClientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!tokenRes.ok) {
    return new Response(null, {
      status: 302,
      headers: {
        location: appendAuthError(nextPath, `discord_token_failed_${tokenRes.status}`, helpers.sanitizeNextPath),
        "set-cookie": clearState,
      },
    });
  }
  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) {
    return new Response(null, {
      status: 302,
      headers: { location: appendAuthError(nextPath, "discord_missing_token", helpers.sanitizeNextPath), "set-cookie": clearState },
    });
  }

  const userRes = await fetch("https://discord.com/api/users/@me", {
    headers: {
      authorization: `Bearer ${tokenData.access_token}`,
      "user-agent": "HoloDocchi-OAuth/1.0 (https://holodocchi.com)",
    },
  });
  if (!userRes.ok) {
    return new Response(null, {
      status: 302,
      headers: {
        location: appendAuthError(nextPath, `discord_userinfo_failed_${userRes.status}`, helpers.sanitizeNextPath),
        "set-cookie": clearState,
      },
    });
  }
  const profile = await userRes.json();
  const discordId = String(profile?.id || "").trim();
  if (!/^\d{15,24}$/.test(discordId)) {
    return new Response(null, {
      status: 302,
      headers: { location: appendAuthError(nextPath, "invalid_discord_profile", helpers.sanitizeNextPath), "set-cookie": clearState },
    });
  }

  const now = Math.floor(Date.now() / 1000);
  const dispName = cleanLine(profile.global_name || profile.username || "Discord User", 80);
  const avatarUrl = profile.avatar
    ? `https://cdn.discordapp.com/avatars/${discordId}/${encodeURIComponent(profile.avatar)}.png`
    : "";

  const sessionUserId = await helpers.getSessionUserId(request, env);
  const existingIdentity = await env.USER_DB.prepare(
    "SELECT user_id FROM user_identities WHERE provider = 'discord' AND provider_user_id = ?"
  )
    .bind(discordId)
    .first();

  let targetUserId = null;
  if (mode === "link") {
    if (!sessionUserId) {
      return new Response(null, {
        status: 302,
        headers: { location: appendAuthError(nextPath, "link_requires_session", helpers.sanitizeNextPath), "set-cookie": clearState },
      });
    }
    if (existingIdentity && existingIdentity.user_id && existingIdentity.user_id !== sessionUserId) {
      return new Response(null, {
        status: 302,
        headers: { location: appendAuthError(nextPath, "discord_already_linked", helpers.sanitizeNextPath), "set-cookie": clearState },
      });
    }
    targetUserId = sessionUserId;
  } else if (existingIdentity && existingIdentity.user_id) {
    targetUserId = existingIdentity.user_id;
  } else if (sessionUserId) {
    targetUserId = sessionUserId;
  } else {
    targetUserId = `discord:${discordId}`;
    await env.USER_DB.prepare(
      `INSERT INTO users (id, email, name, avatar, sync_yt_embed, pause_history, settings_json, created_at, updated_at)
       VALUES (?, '', ?, ?, 0, 0, '{}', ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         avatar = CASE WHEN excluded.avatar != '' THEN excluded.avatar ELSE users.avatar END,
         updated_at = excluded.updated_at`
    )
      .bind(targetUserId, dispName, avatarUrl, now, now)
      .run();
  }

  await env.USER_DB.prepare(
    `INSERT INTO user_identities (provider, provider_user_id, user_id, provider_username, provider_avatar, created_at, updated_at)
     VALUES ('discord', ?, ?, ?, ?, ?, ?)
     ON CONFLICT(provider, provider_user_id) DO UPDATE SET
       user_id = excluded.user_id,
       provider_username = excluded.provider_username,
       provider_avatar = excluded.provider_avatar,
       updated_at = excluded.updated_at`
  )
    .bind(discordId, targetUserId, dispName, avatarUrl, now, now)
    .run();

  const sessionJwt = await helpers.signSessionToken(
    { sub: targetUserId, iat: now, exp: now + SESSION_TTL_SEC },
    env.SESSION_SECRET
  );

  const okRedirect = (() => {
    const safe = helpers.sanitizeNextPath(nextPath || "/me/");
    const sep = safe.includes("?") ? "&" : "?";
    return `${safe}${sep}auth_ok=1`;
  })();
  const headers = new Headers({
    location: okRedirect,
    "cache-control": "no-store",
  });
  headers.append("set-cookie", clearState);
  headers.append("set-cookie", helpers.buildCookie("hv_session", sessionJwt, SESSION_TTL_SEC, isSecure));
  return new Response(null, { status: 302, headers });
}

async function handleGetIdentities(request, env, helpers) {
  if (!env?.USER_DB) {
    return helpers.jsonResponse({ ok: true, google_configured: false, discord_configured: false, identities: [] });
  }
  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  let rows = [];
  try {
    const res = await env.USER_DB.prepare(
      "SELECT provider, provider_user_id, provider_username, provider_avatar, created_at, updated_at FROM user_identities WHERE user_id = ? ORDER BY created_at ASC"
    )
      .bind(userId)
      .all();
    rows = res.results || [];
  } catch {
    rows = [];
  }

  const identities = rows.map((r) => ({
    provider: r.provider,
    provider_user_id: r.provider_user_id,
    provider_username: r.provider_username || "",
    provider_avatar: r.provider_avatar || "",
    created_at: Number(r.created_at || 0),
  }));

  // Legacy Google users created before 0002 migration may not have a user_identities row yet
  if (!String(userId).startsWith("discord:") && !identities.some((i) => i.provider === "google")) {
    const uRow = await env.USER_DB.prepare("SELECT email, name, avatar, created_at FROM users WHERE id = ?")
      .bind(userId)
      .first();
    if (uRow) {
      identities.unshift({
        provider: "google",
        provider_user_id: String(userId),
        provider_username: uRow.email || uRow.name || "",
        provider_avatar: uRow.avatar || "",
        created_at: Number(uRow.created_at || 0),
      });
    }
  }

  return helpers.jsonResponse({
    ok: true,
    google_configured: helpers.isAuthConfigured(env),
    discord_configured: isDiscordAuthConfigured(env),
    identities,
  });
}

async function handleUnlinkIdentity(request, env, url, provider, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const otherProvider = provider === "discord" ? "google" : "discord";
  let hasOther = false;
  try {
    const otherLink = await env.USER_DB.prepare(
      "SELECT provider_user_id FROM user_identities WHERE user_id = ? AND provider = ?"
    )
      .bind(userId, otherProvider)
      .first();
    hasOther = Boolean(otherLink);
  } catch {
    hasOther = false;
  }
  // Legacy Google user without user_identities row still has Google as primary when unlinking Discord
  if (!hasOther && otherProvider === "google" && !String(userId).startsWith("discord:")) {
    hasOther = true;
  }
  if (!hasOther) {
    return helpers.jsonResponse({ error: "cannot_unlink_primary_identity" }, 400);
  }

  await env.USER_DB.prepare("DELETE FROM user_identities WHERE user_id = ? AND provider = ?")
    .bind(userId, provider)
    .run();
  return helpers.jsonResponse({ ok: true, unlinked: provider });
}

/* ---------------- Playlist CRUD & Item Endpoints ---------------- */

async function handleListPlaylists(request, env, url, helpers) {
  if (!env?.USER_DB) {
    return helpers.jsonResponse({ ok: true, configured: false, playlists: [] });
  }
  const discover = url.searchParams.get("discover");
  const currentUserId = await helpers.getSessionUserId(request, env);

  if (discover === "public") {
    const res = await env.USER_DB.prepare(
      `SELECT p.*,
              COALESCE(u.settings_json, '{}') AS owner_settings_json,
              (SELECT ui.provider_username FROM user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'discord' LIMIT 1) AS owner_dc_name
       FROM playlists p
       LEFT JOIN users u ON u.id = p.owner_user_id
       WHERE p.visibility = 'public' AND p.item_count > 0
       ORDER BY p.updated_at DESC
       LIMIT 50`
    ).all();
    return helpers.jsonResponse({
      ok: true,
      playlists: (res.results || []).map((r) => serializePlaylistRow(r, currentUserId)),
    });
  }

  if (!currentUserId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const res = await env.USER_DB.prepare(
    `SELECT * FROM playlists WHERE owner_user_id = ? ORDER BY updated_at DESC LIMIT 100`
  )
    .bind(currentUserId)
    .all();

  return helpers.jsonResponse({
    ok: true,
    discord_configured: isDiscordAuthConfigured(env),
    playlists: (res.results || []).map((r) => serializePlaylistRow(r, currentUserId)),
  });
}

async function handleCreatePlaylist(request, env, url, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!helpers.isAuthConfigured(env) && !isDiscordAuthConfigured(env)) {
    return helpers.jsonResponse({ error: "auth_not_configured" }, 503);
  }
  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const body = await helpers.parseJsonBody(request);
  if (!body || typeof body !== "object") return helpers.jsonResponse({ error: "invalid_json" }, 400);

  const title = cleanLine(body.title || "", 80);
  if (!title) return helpers.jsonResponse({ error: "title_required" }, 400);
  const description = cleanMultiline(body.description || "", 400);
  const visibility = VALID_VISIBILITIES.has(body.visibility) ? body.visibility : "private";

  const countRow = await env.USER_DB.prepare(
    "SELECT COUNT(*) AS cnt FROM playlists WHERE owner_user_id = ?"
  )
    .bind(userId)
    .first();
  if (Number(countRow?.cnt || 0) >= MAX_PLAYLISTS_PER_USER) {
    return helpers.jsonResponse({ error: "playlist_limit_reached", max: MAX_PLAYLISTS_PER_USER }, 409);
  }

  const now = Math.floor(Date.now() / 1000);
  const playlistId = makePrefixedId("pl", helpers.randomToken);

  const initialItems = [];
  if (Array.isArray(body.initial_items) && body.initial_items.length > 0) {
    const seenKeys = new Set();
    for (const raw of body.initial_items.slice(0, MAX_ITEMS_PER_PLAYLIST)) {
      const parsedItem = sanitizeIncomingItem(raw);
      if (parsedItem.error) return helpers.jsonResponse({ error: parsedItem.error }, 400);
      const dedupeKey = `${parsedItem.value.videoId}:${parsedItem.value.baseStart}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      initialItems.push(parsedItem.value);
    }
  } else if (body.initial_item && typeof body.initial_item === "object") {
    const parsedItem = sanitizeIncomingItem(body.initial_item);
    if (parsedItem.error) return helpers.jsonResponse({ error: parsedItem.error }, 400);
    initialItems.push(parsedItem.value);
  }

  const itemCount = initialItems.length;
  const coverVideoId = itemCount > 0 ? initialItems[0].videoId : "";
  let initialDuration = 0;
  for (const it of initialItems) {
    initialDuration += computeEffectiveItemWindow({
      base_start_seconds: it.baseStart,
      base_end_seconds: it.baseEnd,
      custom_start_seconds: it.customStart,
      custom_end_seconds: it.customEnd,
    }).durationSeconds;
  }

  const stmts = [
    env.USER_DB.prepare(
      `INSERT INTO playlists
         (id, owner_user_id, title, description, visibility, cover_video_id, item_count, total_duration_seconds, voice_source, voice_config_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'none', '{}', ?, ?)`
    ).bind(
      playlistId,
      userId,
      title,
      description,
      visibility,
      coverVideoId,
      itemCount,
      initialDuration,
      now,
      now
    ),
  ];

  const createdItemRows = [];
  initialItems.forEach((it, idx) => {
    const itemId = makePrefixedId("pli", helpers.randomToken);
    stmts.push(
      env.USER_DB.prepare(
        `INSERT INTO playlist_items
           (id, playlist_id, video_id, track_index, song_id, base_start_seconds, base_end_seconds, custom_start_seconds, custom_end_seconds, title_snapshot, artist_snapshot, channel_id_snapshot, channel_name_snapshot, singers_json, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        itemId,
        playlistId,
        it.videoId,
        it.trackIndex,
        it.songId,
        it.baseStart,
        it.baseEnd,
        it.customStart,
        it.customEnd,
        it.title,
        it.artist,
        it.channelId,
        it.channelName,
        it.singersJson,
        idx,
        now,
        now
      )
    );
    createdItemRows.push({
      id: itemId,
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
    });
  });

  await runD1BatchChunked(env.USER_DB, stmts);

  const playlistObj = serializePlaylistRow(
    {
      id: playlistId,
      owner_user_id: userId,
      title,
      description,
      visibility,
      cover_video_id: coverVideoId,
      item_count: itemCount,
      total_duration_seconds: initialDuration,
      voice_source: "none",
      voice_config_json: "{}",
      created_at: now,
      updated_at: now,
    },
    userId
  );

  return helpers.jsonResponse(
    {
      ok: true,
      playlist: playlistObj,
      items: createdItemRows.map(serializePlaylistItemRow),
      added_count: createdItemRows.length,
    },
    201
  );
}

async function handleGetPlaylistDetail(request, env, playlistId, helpers) {
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return helpers.jsonResponse({ error: "invalid_playlist_id" }, 400);

  const currentUserId = await helpers.getSessionUserId(request, env);
  const plRow = await env.USER_DB.prepare(
    `SELECT p.*,
            COALESCE(u.settings_json, '{}') AS owner_settings_json,
            (SELECT ui.provider_username FROM user_identities ui WHERE ui.user_id = u.id AND ui.provider = 'discord' LIMIT 1) AS owner_dc_name
     FROM playlists p
     LEFT JOIN users u ON u.id = p.owner_user_id
     WHERE p.id = ?`
  )
    .bind(playlistId)
    .first();

  if (!plRow) return helpers.jsonResponse({ error: "playlist_not_found" }, 404);

  const isOwner = Boolean(currentUserId && currentUserId === plRow.owner_user_id);
  if (plRow.visibility === "private" && !isOwner) {
    return helpers.jsonResponse({ error: "playlist_private" }, 403);
  }

  const itemsRes = await env.USER_DB.prepare(
    `SELECT * FROM playlist_items
     WHERE playlist_id = ?
     ORDER BY sort_order ASC, created_at ASC`
  )
    .bind(playlistId)
    .all();

  return helpers.jsonResponse({
    ok: true,
    playlist: serializePlaylistRow(plRow, currentUserId, plRow.owner_name),
    items: (itemsRes.results || []).map(serializePlaylistItemRow),
  });
}

async function handlePatchPlaylist(request, env, url, playlistId, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return helpers.jsonResponse({ error: "invalid_playlist_id" }, 400);

  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const plRow = await env.USER_DB.prepare("SELECT * FROM playlists WHERE id = ?").bind(playlistId).first();
  if (!plRow) return helpers.jsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== userId) return helpers.jsonResponse({ error: "forbidden" }, 403);

  const body = await helpers.parseJsonBody(request);
  if (!body || typeof body !== "object") return helpers.jsonResponse({ error: "invalid_json" }, 400);

  const nextTitle =
    body.title !== undefined ? cleanLine(body.title, 80) : plRow.title;
  if (!nextTitle) return helpers.jsonResponse({ error: "title_required" }, 400);

  const nextDesc =
    body.description !== undefined ? cleanMultiline(body.description, 400) : plRow.description || "";
  const nextVis =
    body.visibility !== undefined
      ? VALID_VISIBILITIES.has(body.visibility)
        ? body.visibility
        : null
      : plRow.visibility;
  if (!nextVis) return helpers.jsonResponse({ error: "invalid_visibility" }, 400);

  const nextVoiceSource =
    body.voice_source !== undefined
      ? VALID_VOICE_SOURCES.has(body.voice_source)
        ? body.voice_source
        : null
      : plRow.voice_source || "none";
  if (!nextVoiceSource) return helpers.jsonResponse({ error: "invalid_voice_source" }, 400);

  let nextVoiceConfigJson = plRow.voice_config_json || "{}";
  if (body.voice_config && typeof body.voice_config === "object" && !Array.isArray(body.voice_config)) {
    const ser = JSON.stringify(body.voice_config);
    if (ser.length <= 2048) nextVoiceConfigJson = ser;
  }

  const now = Math.floor(Date.now() / 1000);
  await env.USER_DB.prepare(
    `UPDATE playlists
     SET title = ?, description = ?, visibility = ?, voice_source = ?, voice_config_json = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(nextTitle, nextDesc, nextVis, nextVoiceSource, nextVoiceConfigJson, now, playlistId)
    .run();

  return helpers.jsonResponse({
    ok: true,
    playlist: serializePlaylistRow(
      {
        ...plRow,
        title: nextTitle,
        description: nextDesc,
        visibility: nextVis,
        voice_source: nextVoiceSource,
        voice_config_json: nextVoiceConfigJson,
        updated_at: now,
      },
      userId
    ),
  });
}


async function handleClonePlaylist(request, env, url, sourcePlaylistId, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(sourcePlaylistId)) return helpers.jsonResponse({ error: "invalid_playlist_id" }, 400);

  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const srcPl = await env.USER_DB.prepare("SELECT * FROM playlists WHERE id = ?")
    .bind(sourcePlaylistId)
    .first();
  if (!srcPl) return helpers.jsonResponse({ error: "playlist_not_found" }, 404);
  if (srcPl.visibility === "private" && srcPl.owner_user_id !== userId) {
    return helpers.jsonResponse({ error: "playlist_private" }, 403);
  }

  const countRow = await env.USER_DB.prepare(
    "SELECT COUNT(*) AS cnt FROM playlists WHERE owner_user_id = ?"
  )
    .bind(userId)
    .first();
  if (Number(countRow?.cnt || 0) >= MAX_PLAYLISTS_PER_USER) {
    return helpers.jsonResponse({ error: "playlist_limit_reached", max: MAX_PLAYLISTS_PER_USER }, 409);
  }

  const srcItemsRes = await env.USER_DB.prepare(
    `SELECT * FROM playlist_items WHERE playlist_id = ? ORDER BY sort_order ASC, created_at ASC LIMIT ${MAX_ITEMS_PER_PLAYLIST}`
  )
    .bind(sourcePlaylistId)
    .all();
  const srcItems = srcItemsRes.results || [];

  const body = (await helpers.parseJsonBody(request)) || {};
  const newTitle = cleanLine(body.title || `${srcPl.title}（副本）`, 80) || "未命名歌單";
  const newVisibility = VALID_VISIBILITIES.has(body.visibility) ? body.visibility : "unlisted";
  const now = Math.floor(Date.now() / 1000);
  const newPlaylistId = makePrefixedId("pl", helpers.randomToken);

  let totalDuration = 0;
  for (const r of srcItems) {
    totalDuration += computeEffectiveItemWindow(r).durationSeconds;
  }
  const coverVideoId = srcItems.length > 0 ? String(srcItems[0].video_id || "") : "";

  const stmts = [
    env.USER_DB.prepare(
      `INSERT INTO playlists
         (id, owner_user_id, title, description, visibility, cover_video_id, item_count, total_duration_seconds, voice_source, voice_config_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'none', '{}', ?, ?)`
    ).bind(
      newPlaylistId,
      userId,
      newTitle,
      srcPl.description || "",
      newVisibility,
      coverVideoId,
      srcItems.length,
      totalDuration,
      now,
      now
    ),
  ];

  const clonedItems = [];
  srcItems.forEach((it, idx) => {
    const newItemId = makePrefixedId("pli", helpers.randomToken);
    stmts.push(
      env.USER_DB.prepare(
        `INSERT INTO playlist_items
           (id, playlist_id, video_id, track_index, song_id, base_start_seconds, base_end_seconds, custom_start_seconds, custom_end_seconds, title_snapshot, artist_snapshot, channel_id_snapshot, channel_name_snapshot, singers_json, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        newItemId,
        newPlaylistId,
        it.video_id,
        Number(it.track_index || 1),
        it.song_id || "",
        Number(it.base_start_seconds || 0),
        it.base_end_seconds !== undefined ? it.base_end_seconds : null,
        it.custom_start_seconds !== undefined ? it.custom_start_seconds : null,
        it.custom_end_seconds !== undefined ? it.custom_end_seconds : null,
        it.title_snapshot || "",
        it.artist_snapshot || "",
        it.channel_id_snapshot || "",
        it.channel_name_snapshot || "",
        it.singers_json || "[]",
        idx,
        now,
        now
      )
    );
    clonedItems.push({
      ...it,
      id: newItemId,
      playlist_id: newPlaylistId,
      sort_order: idx,
      created_at: now,
      updated_at: now,
    });
  });

  await runD1BatchChunked(env.USER_DB, stmts);

  return helpers.jsonResponse(
    {
      ok: true,
      playlist: serializePlaylistRow(
        {
          id: newPlaylistId,
          owner_user_id: userId,
          title: newTitle,
          description: srcPl.description || "",
          visibility: newVisibility,
          cover_video_id: coverVideoId,
          item_count: srcItems.length,
          total_duration_seconds: totalDuration,
          voice_source: "none",
          voice_config_json: "{}",
          created_at: now,
          updated_at: now,
        },
        userId
      ),
      items: clonedItems.map(serializePlaylistItemRow),
    },
    201
  );
}

async function handleDeletePlaylist(request, env, url, playlistId, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return helpers.jsonResponse({ error: "invalid_playlist_id" }, 400);

  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const plRow = await env.USER_DB.prepare("SELECT id, owner_user_id FROM playlists WHERE id = ?")
    .bind(playlistId)
    .first();
  if (!plRow) return helpers.jsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== userId) return helpers.jsonResponse({ error: "forbidden" }, 403);

  await env.USER_DB.batch([
    env.USER_DB.prepare("DELETE FROM playlist_items WHERE playlist_id = ?").bind(playlistId),
    env.USER_DB.prepare("DELETE FROM playlists WHERE id = ?").bind(playlistId),
  ]);

  return helpers.jsonResponse({ ok: true, deleted: playlistId });
}

async function handleAddPlaylistItem(request, env, url, playlistId, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return helpers.jsonResponse({ error: "invalid_playlist_id" }, 400);

  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const plRow = await env.USER_DB.prepare("SELECT * FROM playlists WHERE id = ?").bind(playlistId).first();
  if (!plRow) return helpers.jsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== userId) return helpers.jsonResponse({ error: "forbidden" }, 403);

  if (Number(plRow.item_count || 0) >= MAX_ITEMS_PER_PLAYLIST) {
    return helpers.jsonResponse({ error: "playlist_item_limit_reached", max: MAX_ITEMS_PER_PLAYLIST }, 409);
  }

  const body = await helpers.parseJsonBody(request);
  if (body && Array.isArray(body.items)) {
    if (body.items.length === 0) {
      return helpers.jsonResponse({ error: "items_required" }, 400);
    }
    const existingRes = await env.USER_DB.prepare(
      "SELECT video_id, base_start_seconds, sort_order FROM playlist_items WHERE playlist_id = ? ORDER BY sort_order ASC"
    )
      .bind(playlistId)
      .all();
    const existingRows = existingRes.results || [];
    const existingKeys = new Set(existingRows.map((r) => `${r.video_id}:${Number(r.base_start_seconds || 0)}`));
    const remainingSlots = Math.max(0, MAX_ITEMS_PER_PLAYLIST - existingRows.length);
    if (remainingSlots === 0) {
      return helpers.jsonResponse({ error: "playlist_item_limit_reached", max: MAX_ITEMS_PER_PLAYLIST }, 409);
    }

    let nextOrder = existingRows.length > 0 ? Math.max(...existingRows.map((r) => Number(r.sort_order || 0))) + 1 : 0;
    const now = Math.floor(Date.now() / 1000);
    const toInsert = [];
    let skippedCount = 0;
    let truncatedCount = 0;

    for (const raw of body.items) {
      const parsedItem = sanitizeIncomingItem(raw);
      if (parsedItem.error) return helpers.jsonResponse({ error: parsedItem.error }, 400);
      const it = parsedItem.value;
      const key = `${it.videoId}:${it.baseStart}`;
      if (existingKeys.has(key)) {
        skippedCount += 1;
        continue;
      }
      if (toInsert.length >= remainingSlots) {
        truncatedCount += 1;
        continue;
      }
      existingKeys.add(key);
      toInsert.push(it);
    }

    const createdRows = [];
    if (toInsert.length > 0) {
      const stmts = toInsert.map((it) => {
        const itemId = makePrefixedId("pli", helpers.randomToken);
        const sortOrder = nextOrder++;
        createdRows.push({
          id: itemId,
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
          sort_order: sortOrder,
          created_at: now,
          updated_at: now,
        });
        return env.USER_DB.prepare(
          `INSERT INTO playlist_items
             (id, playlist_id, video_id, track_index, song_id, base_start_seconds, base_end_seconds, custom_start_seconds, custom_end_seconds, title_snapshot, artist_snapshot, channel_id_snapshot, channel_name_snapshot, singers_json, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          itemId,
          playlistId,
          it.videoId,
          it.trackIndex,
          it.songId,
          it.baseStart,
          it.baseEnd,
          it.customStart,
          it.customEnd,
          it.title,
          it.artist,
          it.channelId,
          it.channelName,
          it.singersJson,
          sortOrder,
          now,
          now
        );
      });
      await runD1BatchChunked(env.USER_DB, stmts);
    }

    const summary = await recalculatePlaylistSummary(env, playlistId, now);
    return helpers.jsonResponse(
      {
        ok: true,
        added_count: createdRows.length,
        skipped_count: skippedCount,
        truncated_count: truncatedCount,
        items: createdRows.map(serializePlaylistItemRow),
        playlist_summary: summary,
      },
      201
    );
  }

  const parsed = sanitizeIncomingItem(body);
  if (parsed.error) return helpers.jsonResponse({ error: parsed.error }, 400);
  const it = parsed.value;

  const maxOrderRow = await env.USER_DB.prepare(
    "SELECT COALESCE(MAX(sort_order), -1) AS max_order FROM playlist_items WHERE playlist_id = ?"
  )
    .bind(playlistId)
    .first();
  const nextOrder = Number(maxOrderRow?.max_order ?? -1) + 1;

  const now = Math.floor(Date.now() / 1000);
  const itemId = makePrefixedId("pli", helpers.randomToken);

  await env.USER_DB.prepare(
    `INSERT INTO playlist_items
       (id, playlist_id, video_id, track_index, song_id, base_start_seconds, base_end_seconds, custom_start_seconds, custom_end_seconds, title_snapshot, artist_snapshot, channel_id_snapshot, channel_name_snapshot, singers_json, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      itemId,
      playlistId,
      it.videoId,
      it.trackIndex,
      it.songId,
      it.baseStart,
      it.baseEnd,
      it.customStart,
      it.customEnd,
      it.title,
      it.artist,
      it.channelId,
      it.channelName,
      it.singersJson,
      nextOrder,
      now,
      now
    )
    .run();

  const summary = await recalculatePlaylistSummary(env, playlistId, now);

  const newRow = {
    id: itemId,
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
    sort_order: nextOrder,
    created_at: now,
    updated_at: now,
  };

  return helpers.jsonResponse(
    {
      ok: true,
      item: serializePlaylistItemRow(newRow),
      playlist_summary: summary,
    },
    201
  );
}

async function handlePatchPlaylistItem(request, env, url, playlistId, itemId, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId) || !ITEM_ID_RE.test(itemId)) {
    return helpers.jsonResponse({ error: "invalid_id" }, 400);
  }

  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const [plRow, itemRow] = await Promise.all([
    env.USER_DB.prepare("SELECT id, owner_user_id FROM playlists WHERE id = ?").bind(playlistId).first(),
    env.USER_DB.prepare("SELECT * FROM playlist_items WHERE id = ? AND playlist_id = ?")
      .bind(itemId, playlistId)
      .first(),
  ]);

  if (!plRow || !itemRow) return helpers.jsonResponse({ error: "not_found" }, 404);
  if (plRow.owner_user_id !== userId) return helpers.jsonResponse({ error: "forbidden" }, 403);

  const body = await helpers.parseJsonBody(request);
  if (!body || typeof body !== "object") return helpers.jsonResponse({ error: "invalid_json" }, 400);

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

  if ("custom_start_seconds" in body) {
    if (body.custom_start_seconds === null || body.custom_start_seconds === "") {
      nextCustomStart = null;
    } else {
      const parsedStart = clampSec(body.custom_start_seconds, 0, MAX_VIDEO_SECONDS);
      if (parsedStart === null) return helpers.jsonResponse({ error: "invalid_custom_start_seconds" }, 400);
      nextCustomStart = parsedStart === baseStart ? null : parsedStart;
    }
  }

  if ("custom_end_seconds" in body) {
    if (body.custom_end_seconds === null || body.custom_end_seconds === "") {
      nextCustomEnd = null;
    } else {
      const parsedEnd = clampSec(body.custom_end_seconds, 0.1, MAX_VIDEO_SECONDS);
      if (parsedEnd === null) return helpers.jsonResponse({ error: "invalid_custom_end_seconds" }, 400);
      nextCustomEnd = baseEnd !== null && parsedEnd === baseEnd ? null : parsedEnd;
    }
  }

  const effectiveStart = nextCustomStart !== null ? nextCustomStart : baseStart;
  const effectiveEnd = nextCustomEnd !== null ? nextCustomEnd : baseEnd;
  if (effectiveEnd !== null && effectiveEnd <= effectiveStart) {
    return helpers.jsonResponse({ error: "end_must_exceed_start" }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const stmts = [
    env.USER_DB.prepare(
      `UPDATE playlist_items
       SET custom_start_seconds = ?, custom_end_seconds = ?, updated_at = ?
       WHERE id = ? AND playlist_id = ?`
    ).bind(nextCustomStart, nextCustomEnd, now, itemId, playlistId),
  ];

  // Crowdsourced Timestamp Calibration Signal (Component 1 seam)
  const cal = evaluateTimestampCalibration({
    baseStartSeconds: baseStart,
    baseEndSeconds: baseEnd,
    customStartSeconds: nextCustomStart,
    customEndSeconds: nextCustomEnd,
  });

  let calibrationRecorded = false;
  if (cal.action === "record") {
    calibrationRecorded = true;
    stmts.push(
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
        userId,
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
    stmts.push(
      env.USER_DB.prepare(
        "DELETE FROM timestamp_feedbacks WHERE video_id = ? AND base_start_seconds = ? AND user_id = ?"
      ).bind(itemRow.video_id, baseStart, userId)
    );
  }

  await env.USER_DB.batch(stmts);
  const summary = await recalculatePlaylistSummary(env, playlistId, now);

  const updatedRow = {
    ...itemRow,
    custom_start_seconds: nextCustomStart,
    custom_end_seconds: nextCustomEnd,
    updated_at: now,
  };

  return helpers.jsonResponse({
    ok: true,
    item: serializePlaylistItemRow(updatedRow),
    calibration_recorded: calibrationRecorded,
    calibration_status: cal.action,
    playlist_summary: summary,
  });
}

async function handleReorderPlaylistItems(request, env, url, playlistId, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId)) return helpers.jsonResponse({ error: "invalid_playlist_id" }, 400);

  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const plRow = await env.USER_DB.prepare("SELECT id, owner_user_id FROM playlists WHERE id = ?")
    .bind(playlistId)
    .first();
  if (!plRow) return helpers.jsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== userId) return helpers.jsonResponse({ error: "forbidden" }, 403);

  const body = await helpers.parseJsonBody(request);
  const orderedIds = Array.isArray(body?.item_ids)
    ? body.item_ids.map((x) => String(x || "").trim()).filter((x) => ITEM_ID_RE.test(x))
    : [];
  if (orderedIds.length === 0) return helpers.jsonResponse({ error: "invalid_item_ids" }, 400);

  const existingRes = await env.USER_DB.prepare(
    "SELECT id, sort_order FROM playlist_items WHERE playlist_id = ? ORDER BY sort_order ASC, created_at ASC"
  )
    .bind(playlistId)
    .all();
  const existingRows = existingRes.results || [];
  const existingIds = existingRows.map((r) => r.id);
  const existingOrderById = new Map(existingRows.map((r) => [r.id, Number(r.sort_order)]));
  const existingSet = new Set(existingIds);

  const finalOrder = [];
  const seen = new Set();
  for (const id of orderedIds) {
    if (existingSet.has(id) && !seen.has(id)) {
      seen.add(id);
      finalOrder.push(id);
    }
  }
  for (const id of existingIds) {
    if (!seen.has(id)) finalOrder.push(id);
  }

  const now = Math.floor(Date.now() / 1000);
  const stmts = [];
  finalOrder.forEach((id, idx) => {
    if (existingOrderById.get(id) !== idx) {
      stmts.push(
        env.USER_DB.prepare(
          "UPDATE playlist_items SET sort_order = ?, updated_at = ? WHERE id = ? AND playlist_id = ?"
        ).bind(idx, now, id, playlistId)
      );
    }
  });

  if (stmts.length > 0) {
    await runD1BatchChunked(env.USER_DB, stmts);
  }
  const summary = await recalculatePlaylistSummary(env, playlistId, now);

  return helpers.jsonResponse({ ok: true, item_ids: finalOrder, playlist_summary: summary });
}

async function handleDeletePlaylistItem(request, env, url, playlistId, itemId, helpers) {
  if (!helpers.isSameOriginMutation(request, url)) return helpers.jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!PLAYLIST_ID_RE.test(playlistId) || !ITEM_ID_RE.test(itemId)) {
    return helpers.jsonResponse({ error: "invalid_id" }, 400);
  }

  const userId = await helpers.getSessionUserId(request, env);
  if (!userId) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const plRow = await env.USER_DB.prepare("SELECT id, owner_user_id FROM playlists WHERE id = ?")
    .bind(playlistId)
    .first();
  if (!plRow) return helpers.jsonResponse({ error: "playlist_not_found" }, 404);
  if (plRow.owner_user_id !== userId) return helpers.jsonResponse({ error: "forbidden" }, 403);

  await env.USER_DB.prepare("DELETE FROM playlist_items WHERE id = ? AND playlist_id = ?")
    .bind(itemId, playlistId)
    .run();

  const now = Math.floor(Date.now() / 1000);
  const summary = await recalculatePlaylistSummary(env, playlistId, now);
  return helpers.jsonResponse({ ok: true, deleted: itemId, playlist_summary: summary });
}

/* ---------------- Internal Sync / Bot Endpoints ---------------- */

async function handleInternalTimestampFeedbacks(request, env, url, helpers) {
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!helpers.isInternalAuthorized(request, env)) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const minVotes = Math.max(1, Math.min(100, Number(url.searchParams.get("min_votes")) || 3));
  const videoFilter = String(url.searchParams.get("video_id") || "").trim();

  const res = videoFilter && VIDEO_ID_RE.test(videoFilter)
    ? await env.USER_DB.prepare(
        "SELECT * FROM timestamp_feedbacks WHERE video_id = ? ORDER BY base_start_seconds ASC, updated_at DESC"
      )
        .bind(videoFilter)
        .all()
    : await env.USER_DB.prepare(
        "SELECT * FROM timestamp_feedbacks ORDER BY video_id ASC, base_start_seconds ASC, updated_at DESC LIMIT 10000"
      ).all();

  const groups = new Map();
  for (const r of res.results || []) {
    const key = `${r.video_id}:${r.base_start_seconds}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        video_id: r.video_id,
        base_start_seconds: Number(r.base_start_seconds),
        track_index: Number(r.track_index || 1),
        song_id: r.song_id || "",
        base_end_seconds:
          r.base_end_seconds !== null && r.base_end_seconds !== undefined ? Number(r.base_end_seconds) : null,
        starts: [],
        ends: [],
        total_voters: 0,
        latest_updated_at: 0,
      };
      groups.set(key, g);
    }
    g.total_voters += 1;
    g.latest_updated_at = Math.max(g.latest_updated_at, Number(r.updated_at || 0));
    if (r.suggested_start_seconds !== null && r.suggested_start_seconds !== undefined) {
      g.starts.push(Number(r.suggested_start_seconds));
    }
    if (r.suggested_end_seconds !== null && r.suggested_end_seconds !== undefined) {
      g.ends.push(Number(r.suggested_end_seconds));
    }
  }

  const candidates = [];
  for (const g of groups.values()) {
    const qualifiesStart = g.starts.length >= minVotes;
    const qualifiesEnd = g.ends.length >= minVotes;
    if (!qualifiesStart && !qualifiesEnd) continue;

    const medianStart = qualifiesStart ? computeMedianInt(g.starts) : null;
    const medianEnd = qualifiesEnd ? computeMedianInt(g.ends) : null;

    candidates.push({
      video_id: g.video_id,
      base_start_seconds: g.base_start_seconds,
      base_end_seconds: g.base_end_seconds,
      track_index: g.track_index,
      song_id: g.song_id,
      total_voters: g.total_voters,
      start_vote_count: g.starts.length,
      end_vote_count: g.ends.length,
      median_start_seconds: medianStart,
      median_end_seconds: medianEnd,
      median_start_delta: medianStart !== null ? medianStart - g.base_start_seconds : null,
      median_end_delta:
        medianEnd !== null && g.base_end_seconds !== null ? medianEnd - g.base_end_seconds : null,
      latest_updated_at: g.latest_updated_at,
    });
  }

  return helpers.jsonResponse({
    ok: true,
    min_votes: minVotes,
    total_candidates: candidates.length,
    candidates,
  });
}

async function handleInternalIdentityLookup(request, env, url, helpers) {
  if (!env?.USER_DB) return helpers.jsonResponse({ error: "db_not_configured" }, 503);
  if (!helpers.isInternalAuthorized(request, env)) return helpers.jsonResponse({ error: "unauthorized" }, 401);

  const provider = String(url.searchParams.get("provider") || "discord").trim();
  const providerUserId = String(url.searchParams.get("id") || "").trim();
  if (!provider || !providerUserId) return helpers.jsonResponse({ error: "missing_params" }, 400);

  const row = await env.USER_DB.prepare(
    `SELECT i.user_id, i.provider_username, u.name AS user_name
     FROM user_identities i
     LEFT JOIN users u ON u.id = i.user_id
     WHERE i.provider = ? AND i.provider_user_id = ?`
  )
    .bind(provider, providerUserId)
    .first();

  if (!row) return helpers.jsonResponse({ ok: true, found: false, user_id: null, playlists: [] });

  const plRes = await env.USER_DB.prepare(
    "SELECT * FROM playlists WHERE owner_user_id = ? ORDER BY updated_at DESC LIMIT 50"
  )
    .bind(row.user_id)
    .all();

  return helpers.jsonResponse({
    ok: true,
    found: true,
    user_id: row.user_id,
    user_name: row.user_name || row.provider_username || "",
    playlists: (plRes.results || []).map((r) => serializePlaylistRow(r, row.user_id, row.user_name)),
  });
}

/* ---------------- Open Graph Metadata Helper for /m/pl/:id ---------------- */

export async function fetchPublicPlaylistOgMeta(playlistId, url, env) {
  if (!env?.USER_DB || !PLAYLIST_ID_RE.test(String(playlistId || ""))) return null;
  try {
    const plRow = await env.USER_DB.prepare(
      `SELECT p.*, COALESCE(u.name, '') AS owner_name
       FROM playlists p
       LEFT JOIN users u ON u.id = p.owner_user_id
       WHERE p.id = ? AND p.visibility IN ('public', 'unlisted')`
    )
      .bind(playlistId)
      .first();
    if (!plRow) return null;

    const itemsRes = await env.USER_DB.prepare(
      `SELECT title_snapshot, channel_name_snapshot, video_id
       FROM playlist_items
       WHERE playlist_id = ?
       ORDER BY sort_order ASC, created_at ASC
       LIMIT 6`
    )
      .bind(playlistId)
      .all();
    const items = itemsRes.results || [];
    const coverVid = plRow.cover_video_id || (items[0] && items[0].video_id) || "";
    const ogImage = VIDEO_ID_RE.test(coverVid)
      ? `https://i.ytimg.com/vi/${coverVid}/hqdefault.jpg`
      : `${url.origin}/assets/og-music.png`;

    const sampleTitles = items
      .map((it) => cleanLine(it.title_snapshot, 28))
      .filter(Boolean)
      .slice(0, 5);
    const ownerTag = plRow.owner_name ? `by ${cleanLine(plRow.owner_name, 24)} · ` : "";
    const desc = sampleTitles.length
      ? `${ownerTag}共 ${plRow.item_count} 首：${sampleTitles.join(" / ")}${plRow.item_count > 5 ? "…" : ""}`
      : `${ownerTag}HoloDocchi Music 自訂純聽歌歌單（共 ${plRow.item_count} 首）`;

    const heading = `♪ ${cleanLine(plRow.title, 60)}（${plRow.item_count} 首）`;
    return {
      title: `${heading}｜HoloDocchi Music`,
      ogTitle: `${heading}｜HoloDocchi Music`,
      description: cleanLine(desc, 160),
      ogImage,
      ogImageWidth: VIDEO_ID_RE.test(coverVid) ? "480" : "1200",
      ogImageHeight: VIDEO_ID_RE.test(coverVid) ? "360" : "630",
      ogImageAlt: heading,
      ogUrl: `${url.origin}/m/pl/${plRow.id}`,
    };
  } catch {
    return null;
  }
}

/* ---------------- Main Route Dispatcher ---------------- */

export async function handleMusicPlaylistsApiRoute(request, env, url, helpers) {
  const { pathname } = url;
  const method = request.method;

  // Discord OAuth2 sign-in & account-linking
  if (pathname === "/auth/discord/start" && method === "GET") {
    return handleDiscordStart(request, env, url, helpers);
  }
  if (pathname === "/auth/discord/callback" && method === "GET") {
    return handleDiscordCallback(request, env, url, helpers);
  }
  if (pathname === "/api/user/identities" && method === "GET") {
    return handleGetIdentities(request, env, helpers);
  }
  if (pathname === "/api/user/identities/discord" && method === "DELETE") {
    return handleUnlinkIdentity(request, env, url, "discord", helpers);
  }
  if (pathname === "/api/user/identities/google" && method === "DELETE") {
    return handleUnlinkIdentity(request, env, url, "google", helpers);
  }

  // User Playlists collection
  if (pathname === "/api/user/playlists" && method === "GET") {
    return handleListPlaylists(request, env, url, helpers);
  }
  if (pathname === "/api/user/playlists" && method === "POST") {
    return handleCreatePlaylist(request, env, url, helpers);
  }

  // Single playlist read (accessible via both /api/user/playlists/:id and /api/playlists/:id)
  const singleMatch =
    pathname.match(/^\/api\/(?:user\/)?playlists\/(pl_[A-Za-z0-9_-]{8,32})\/?$/) || null;
  if (singleMatch) {
    const playlistId = singleMatch[1];
    if (method === "GET") return handleGetPlaylistDetail(request, env, playlistId, helpers);
    if (method === "PATCH") return handlePatchPlaylist(request, env, url, playlistId, helpers);
    if (method === "DELETE") return handleDeletePlaylist(request, env, url, playlistId, helpers);
  }

  // Clone / fork shared playlist
  const cloneMatch = pathname.match(/^\/api\/user\/playlists\/(pl_[A-Za-z0-9_-]{8,32})\/clone\/?$/);
  if (cloneMatch && method === "POST") {
    return handleClonePlaylist(request, env, url, cloneMatch[1], helpers);
  }

  // Reorder items
  const reorderMatch = pathname.match(/^\/api\/user\/playlists\/(pl_[A-Za-z0-9_-]{8,32})\/reorder\/?$/);
  if (reorderMatch && method === "PUT") {
    return handleReorderPlaylistItems(request, env, url, reorderMatch[1], helpers);
  }

  // Add item
  const itemsMatch = pathname.match(/^\/api\/user\/playlists\/(pl_[A-Za-z0-9_-]{8,32})\/items\/?$/);
  if (itemsMatch && method === "POST") {
    return handleAddPlaylistItem(request, env, url, itemsMatch[1], helpers);
  }

  // Fine-tune or delete specific item
  const itemDetailMatch = pathname.match(
    /^\/api\/user\/playlists\/(pl_[A-Za-z0-9_-]{8,32})\/items\/(pli_[A-Za-z0-9_-]{8,32})\/?$/
  );
  if (itemDetailMatch) {
    const [, playlistId, itemId] = itemDetailMatch;
    if (method === "PATCH") {
      return handlePatchPlaylistItem(request, env, url, playlistId, itemId, helpers);
    }
    if (method === "DELETE") {
      return handleDeletePlaylistItem(request, env, url, playlistId, itemId, helpers);
    }
  }

  // Internal sync & future Discord Bot lookup endpoints
  if (pathname === "/api/internal/timestamp-feedbacks" && method === "GET") {
    return handleInternalTimestampFeedbacks(request, env, url, helpers);
  }
  if (pathname === "/api/internal/identities/lookup" && method === "GET") {
    return handleInternalIdentityLookup(request, env, url, helpers);
  }

  return null;
}
