/* HoloViewer User Auth (Google OIDC) & Watch History API for Cloudflare Workers + D1
 *
 * Security & Resilience Principles:
 * - Uses only basic Google OAuth scopes ("openid email profile"); zero sensitive YouTube scopes.
 * - Stateless HMAC-SHA256 signed HttpOnly session cookie (no session-table D1 writes).
 * - Graceful degradation: if USER_DB or OAuth secrets are not configured, returns clean JSON
 *   with { configured: false, authenticated: false } instead of throwing 500s.
 * - All SQL queries are indexed and use UPSERT batching to stay well inside D1 Free Tier limits.
 */

import { handleMusicPlaylistsApiRoute, isDiscordAuthConfigured } from "./music-playlists-api.js";
import { handleMusicRadioApiRoute } from "./music-radio-api.js";

const SESSION_COOKIE = "hv_session";
const OAUTH_STATE_COOKIE = "hv_oauth_state";
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days
const AI_TOKEN_PREFIX = "hdat_";
const AI_TOKEN_TTL_SEC = 60 * 60 * 24 * 90; // 90 days
const STATE_TTL_SEC = 60 * 10; // 10 minutes
const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{20,30}$/;
const STAT_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
  });
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

function toBase64Url(bytes) {
  let binary = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(str) {
  const padded = String(str).replace(/-/g, "+").replace(/_/g, "/") + "===".slice((String(str).length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomToken(byteLen = 24) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

async function hmacSign(secret, data) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return toBase64Url(new Uint8Array(sig));
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signSessionToken(payload, secret) {
  const header = toBase64Url(new TextEncoder().encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmacSign(secret, `${header}.${body}`);
  return `${header}.${body}.${sig}`;
}

export async function verifySessionToken(token, secret) {
  if (!token || !secret) return null;
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = await hmacSign(secret, `${header}.${body}`);
  if (!timingSafeEqual(sig, expected)) return null;
  try {
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
    const now = Math.floor(Date.now() / 1000);
    if (!payload || typeof payload.sub !== "string" || !payload.exp || payload.exp < now) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function buildCookie(name, value, maxAgeSec, isSecure) {
  const parts = [
    `${name}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
  ];
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}

function sanitizeNextPath(raw) {
  const s = String(raw || "/me/").trim();
  if (!s.startsWith("/") || s.startsWith("//") || s.includes("\\") || s.includes("\r") || s.includes("\n")) {
    return "/me/";
  }
  return s;
}

function isSameOriginMutation(request, url) {
  const origin = request.headers.get("origin");
  if (origin) return origin === url.origin;
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).origin === url.origin;
    } catch {
      return false;
    }
  }
  // Allow sendBeacon / direct same-origin requests without Origin only if Sec-Fetch-Site is same-origin
  const sfs = request.headers.get("sec-fetch-site");
  return sfs === "same-origin" || sfs === "none";
}

function isAuthConfigured(env) {
  return Boolean(env && env.USER_DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SESSION_SECRET);
}

async function getSessionUserId(request, env) {
  if (!env?.SESSION_SECRET) return null;
  const cookies = parseCookies(request.headers.get("cookie"));
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const payload = await verifySessionToken(token, env.SESSION_SECRET);
  return payload ? payload.sub : null;
}

function parseUserSettingsObj(raw) {
  try {
    const parsed = JSON.parse(raw || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {
    // ignore
  }
  return {};
}

function extractAiTokenFromRequest(request) {
  const authHeader = String(request.headers.get("authorization") || "").trim();
  if (/^bearer\s+/i.test(authHeader)) {
    const raw = authHeader.replace(/^bearer\s+/i, "").trim();
    if (raw) return raw;
  }
  const altHeader = String(request.headers.get("x-holodocchi-token") || "").trim();
  if (altHeader) return altHeader;
  return "";
}

export async function resolveAiOrSessionAuth(request, env) {
  const rawToken = extractAiTokenFromRequest(request);
  if (rawToken) {
    if (!env?.SESSION_SECRET || !env?.USER_DB || !rawToken.startsWith(AI_TOKEN_PREFIX)) {
      return { userId: null, authMethod: "ai_token", invalidToken: true };
    }
    const jwt = rawToken.slice(AI_TOKEN_PREFIX.length);
    const payload = await verifySessionToken(jwt, env.SESSION_SECRET);
    if (!payload || payload.typ !== "ai_token" || !Number.isInteger(payload.ver) || payload.ver < 1) {
      return { userId: null, authMethod: "ai_token", invalidToken: true };
    }
    const row = await env.USER_DB.prepare("SELECT settings_json FROM users WHERE id = ?")
      .bind(payload.sub)
      .first();
    if (!row) return { userId: null, authMethod: "ai_token", invalidToken: true };
    const settings = parseUserSettingsObj(row.settings_json);
    if (settings.ai_token_active !== true || Number(settings.ai_token_ver) !== payload.ver) {
      return { userId: null, authMethod: "ai_token", invalidToken: true };
    }
    return { userId: payload.sub, authMethod: "ai_token", invalidToken: false };
  }
  const sessionUserId = await getSessionUserId(request, env);
  return {
    userId: sessionUserId,
    authMethod: sessionUserId ? "session" : "none",
    invalidToken: false,
  };
}

export { isSameOriginMutation, parseJsonBody, jsonResponse };

function utcDateStr(nowSec) {
  const d = new Date(nowSec * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function cutoffDateStr(daysAgo) {
  const d = new Date(Date.now() - daysAgo * 86400 * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function cleanText(val, maxLen) {
  return String(val || "").replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLen);
}

async function parseJsonBody(request) {
  try {
    const text = await request.text();
    if (!text) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function appendQueryParam(path, key, value) {
  const safe = sanitizeNextPath(path);
  const sep = safe.includes("?") ? "&" : "?";
  return `${safe}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
}

async function handleGoogleStart(request, env, url) {
  if (!isAuthConfigured(env)) {
    return jsonResponse({ error: "auth_not_configured" }, 503);
  }
  const nextPath = sanitizeNextPath(url.searchParams.get("next"));
  const mode = url.searchParams.get("mode") === "link" ? "link" : "login";
  const currentUserId = await getSessionUserId(request, env);
  if (mode === "link" && !currentUserId) {
    return jsonResponse({ error: "unauthorized_link_requires_session" }, 401);
  }

  const nonce = randomToken(18);
  const statePayload = toBase64Url(
    new TextEncoder().encode(JSON.stringify({ n: nonce, next: nextPath, mode }))
  );
  const redirectUri = `${url.origin}/auth/google/callback`;

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", statePayload);
  authUrl.searchParams.set("prompt", "select_account");

  const isSecure = url.protocol === "https:";
  return new Response(null, {
    status: 302,
    headers: {
      location: authUrl.toString(),
      "set-cookie": buildCookie(OAUTH_STATE_COOKIE, nonce, STATE_TTL_SEC, isSecure),
      "cache-control": "no-store",
    },
  });
}

async function handleGoogleCallback(request, env, url) {
  if (!isAuthConfigured(env)) {
    return jsonResponse({ error: "auth_not_configured" }, 503);
  }
  const isSecure = url.protocol === "https:";
  const clearState = buildCookie(OAUTH_STATE_COOKIE, "", 0, isSecure);

  const errParam = url.searchParams.get("error");
  if (errParam) {
    return new Response(null, {
      status: 302,
      headers: { location: `/me/?auth_error=${encodeURIComponent(errParam)}`, "set-cookie": clearState },
    });
  }

  const code = url.searchParams.get("code");
  const stateParam = url.searchParams.get("state");
  const cookies = parseCookies(request.headers.get("cookie"));
  const cookieNonce = cookies[OAUTH_STATE_COOKIE];

  let nextPath = "/me/";
  let mode = "login";
  try {
    const parsedState = JSON.parse(new TextDecoder().decode(fromBase64Url(stateParam || "")));
    if (!code || !cookieNonce || !parsedState || !timingSafeEqual(String(parsedState.n || ""), cookieNonce)) {
      return new Response(null, {
        status: 302,
        headers: { location: "/me/?auth_error=invalid_state", "set-cookie": clearState },
      });
    }
    nextPath = sanitizeNextPath(parsedState.next);
    mode = parsedState.mode === "link" ? "link" : "login";
  } catch {
    return new Response(null, {
      status: 302,
      headers: { location: "/me/?auth_error=invalid_state", "set-cookie": clearState },
    });
  }

  const redirectUri = `${url.origin}/auth/google/callback`;
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) {
    return new Response(null, {
      status: 302,
      headers: { location: appendQueryParam(nextPath, "auth_error", "token_exchange_failed"), "set-cookie": clearState },
    });
  }
  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) {
    return new Response(null, {
      status: 302,
      headers: { location: appendQueryParam(nextPath, "auth_error", "missing_access_token"), "set-cookie": clearState },
    });
  }

  const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!userRes.ok) {
    return new Response(null, {
      status: 302,
      headers: { location: appendQueryParam(nextPath, "auth_error", "userinfo_failed"), "set-cookie": clearState },
    });
  }
  const profile = await userRes.json();
  if (!profile || typeof profile.sub !== "string" || !profile.sub) {
    return new Response(null, {
      status: 302,
      headers: { location: appendQueryParam(nextPath, "auth_error", "invalid_profile"), "set-cookie": clearState },
    });
  }

  const now = Math.floor(Date.now() / 1000);
  const name = cleanText(profile.name || profile.email || "User", 80);
  const email = cleanText(profile.email || "", 120);
  const avatar = cleanText(profile.picture || "", 300);

  const sessionUserId = await getSessionUserId(request, env);
  let existingIdentity = null;
  try {
    existingIdentity = await env.USER_DB.prepare(
      "SELECT user_id FROM user_identities WHERE provider = 'google' AND provider_user_id = ?"
    )
      .bind(profile.sub)
      .first();
  } catch {
    existingIdentity = null;
  }

  let targetUserId = profile.sub;

  if (mode === "link") {
    if (!sessionUserId) {
      return new Response(null, {
        status: 302,
        headers: { location: appendQueryParam(nextPath, "auth_error", "link_requires_session"), "set-cookie": clearState },
      });
    }
    // Check if this Google account is already bound to a different user (via user_identities or legacy users.id)
    let legacyGoogleUser = null;
    if (profile.sub !== sessionUserId) {
      legacyGoogleUser = await env.USER_DB.prepare("SELECT id FROM users WHERE id = ?")
        .bind(profile.sub)
        .first();
    }
    if (
      (existingIdentity && existingIdentity.user_id && existingIdentity.user_id !== sessionUserId) ||
      (legacyGoogleUser && legacyGoogleUser.id && legacyGoogleUser.id !== sessionUserId)
    ) {
      return new Response(null, {
        status: 302,
        headers: { location: appendQueryParam(nextPath, "auth_error", "google_already_linked"), "set-cookie": clearState },
      });
    }
    targetUserId = sessionUserId;
    if (email) {
      await env.USER_DB.prepare(
        "UPDATE users SET email = CASE WHEN email = '' OR email IS NULL THEN ? ELSE email END, updated_at = ? WHERE id = ?"
      )
        .bind(email, now, targetUserId)
        .run();
    }
  } else if (existingIdentity && existingIdentity.user_id) {
    targetUserId = existingIdentity.user_id;
    await env.USER_DB.prepare(
      `UPDATE users SET
         email = CASE WHEN ? != '' THEN ? ELSE email END,
         updated_at = ?
       WHERE id = ?`
    )
      .bind(email, email, now, targetUserId)
      .run();
  } else {
    targetUserId = profile.sub;
    await env.USER_DB.prepare(
      `INSERT INTO users (id, email, name, avatar, sync_yt_embed, pause_history, settings_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, 0, '{}', ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         email = excluded.email,
         name = excluded.name,
         avatar = excluded.avatar,
         updated_at = excluded.updated_at`
    )
      .bind(profile.sub, email, name, avatar, now, now)
      .run();
  }

  try {
    await env.USER_DB.prepare(
      `INSERT INTO user_identities (provider, provider_user_id, user_id, provider_username, provider_avatar, created_at, updated_at)
       VALUES ('google', ?, ?, ?, ?, ?, ?)
       ON CONFLICT(provider, provider_user_id) DO UPDATE SET
         user_id = excluded.user_id,
         provider_username = excluded.provider_username,
         provider_avatar = excluded.provider_avatar,
         updated_at = excluded.updated_at`
    )
      .bind(profile.sub, targetUserId, email || name, avatar, now, now)
      .run();
  } catch {
    // Graceful fallback before 0002_music_playlists.sql migration is applied
  }

  const sessionJwt = await signSessionToken(
    { sub: targetUserId, iat: now, exp: now + SESSION_TTL_SEC },
    env.SESSION_SECRET
  );

  const headers = new Headers({
    location: appendQueryParam(nextPath, "auth_ok", "1"),
    "cache-control": "no-store",
  });
  headers.append("set-cookie", clearState);
  headers.append("set-cookie", buildCookie(SESSION_COOKIE, sessionJwt, SESSION_TTL_SEC, isSecure));
  return new Response(null, { status: 302, headers });
}

async function handleLogout(request, url) {
  if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  if (!isSameOriginMutation(request, url)) return jsonResponse({ error: "forbidden_origin" }, 403);
  const isSecure = url.protocol === "https:";
  return jsonResponse(
    { ok: true },
    200,
    { "set-cookie": buildCookie(SESSION_COOKIE, "", 0, isSecure) }
  );
}

async function handleGetMe(request, env) {
  const googleConfigured = isAuthConfigured(env);
  const discordConfigured = isDiscordAuthConfigured(env);
  if (!googleConfigured && !discordConfigured) {
    return jsonResponse({
      configured: false,
      google_configured: false,
      discord_configured: false,
      authenticated: false,
      user: null,
      favorites: [],
    });
  }
  const userId = await getSessionUserId(request, env);
  if (!userId) {
    return jsonResponse({
      configured: true,
      google_configured: googleConfigured,
      discord_configured: discordConfigured,
      authenticated: false,
      user: null,
      favorites: [],
    });
  }
  const [userRow, favRes] = await Promise.all([
    env.USER_DB.prepare(
      "SELECT id, name, avatar, sync_yt_embed, pause_history, settings_json, created_at FROM users WHERE id = ?"
    )
      .bind(userId)
      .first(),
    env.USER_DB.prepare(
      "SELECT target_type, target_id, is_primary, meta_json, created_at FROM favorites WHERE user_id = ? ORDER BY created_at DESC"
    )
      .bind(userId)
      .all(),
  ]);

  if (!userRow) {
    return jsonResponse({
      configured: true,
      google_configured: googleConfigured,
      discord_configured: discordConfigured,
      authenticated: false,
      user: null,
      favorites: [],
    });
  }

  let settings = {};
  try {
    settings = JSON.parse(userRow.settings_json || "{}");
  } catch {
    settings = {};
  }

  return jsonResponse({
    configured: true,
    google_configured: googleConfigured,
    discord_configured: discordConfigured,
    authenticated: true,
    user: {
      id: userRow.id,
      name: userRow.name,
      avatar: userRow.avatar,
      sync_yt_embed: Boolean(userRow.sync_yt_embed),
      pause_history: Boolean(userRow.pause_history),
      settings,
      created_at: userRow.created_at,
    },
    favorites: (favRes.results || []).map((f) => {
      let meta = {};
      try {
        meta = JSON.parse(f.meta_json || "{}");
      } catch {
        meta = {};
      }
      return {
        target_type: f.target_type,
        target_id: f.target_id,
        is_primary: Boolean(f.is_primary),
        meta: meta && typeof meta === "object" ? meta : {},
        created_at: f.created_at,
      };
    }),
  });
}

async function handlePatchSettings(request, env, url) {
  if (!isSameOriginMutation(request, url)) return jsonResponse({ error: "forbidden_origin" }, 403);
  if (!isAuthConfigured(env)) return jsonResponse({ error: "auth_not_configured" }, 503);
  const userId = await getSessionUserId(request, env);
  if (!userId) return jsonResponse({ error: "unauthorized" }, 401);

  const body = await parseJsonBody(request);
  if (!body || typeof body !== "object") return jsonResponse({ error: "invalid_json" }, 400);

  const current = await env.USER_DB.prepare(
    "SELECT sync_yt_embed, pause_history, settings_json FROM users WHERE id = ?"
  )
    .bind(userId)
    .first();
  if (!current) return jsonResponse({ error: "user_not_found" }, 404);

  const syncYt = typeof body.sync_yt_embed === "boolean" ? (body.sync_yt_embed ? 1 : 0) : current.sync_yt_embed;
  const pauseHist = typeof body.pause_history === "boolean" ? (body.pause_history ? 1 : 0) : current.pause_history;
  let nextSettings = current.settings_json || "{}";
  if (body.settings && typeof body.settings === "object" && !Array.isArray(body.settings)) {
    let baseObj = {};
    try {
      const parsedCur = JSON.parse(current.settings_json || "{}");
      if (parsedCur && typeof parsedCur === "object" && !Array.isArray(parsedCur)) {
        baseObj = parsedCur;
      }
    } catch {
      baseObj = {};
    }
    const merged = { ...baseObj, ...body.settings };
    // Preserve server-managed AI token state against accidental overwrite via /api/user/settings
    if ("ai_token_ver" in baseObj) merged.ai_token_ver = baseObj.ai_token_ver;
    else delete merged.ai_token_ver;
    if ("ai_token_active" in baseObj) merged.ai_token_active = baseObj.ai_token_active;
    else delete merged.ai_token_active;
    if ("ai_token_issued_at" in baseObj) merged.ai_token_issued_at = baseObj.ai_token_issued_at;
    else delete merged.ai_token_issued_at;
    if ("display_name" in body.settings) {
      const cleaned = String(body.settings.display_name || "")
        .replace(/[\r\n\t]+/g, " ")
        .trim()
        .slice(0, 30);
      if (cleaned) merged.display_name = cleaned;
      else delete merged.display_name;
    }
    const serialized = JSON.stringify(merged);
    if (serialized.length <= 4096) nextSettings = serialized;
  }

  const now = Math.floor(Date.now() / 1000);
  await env.USER_DB.prepare(
    "UPDATE users SET sync_yt_embed = ?, pause_history = ?, settings_json = ?, updated_at = ? WHERE id = ?"
  )
    .bind(syncYt, pauseHist, nextSettings, now, userId)
    .run();

  let parsedNextSettings = {};
  try {
    parsedNextSettings = JSON.parse(nextSettings || "{}");
  } catch {
    parsedNextSettings = {};
  }
  return jsonResponse({
    ok: true,
    sync_yt_embed: Boolean(syncYt),
    pause_history: Boolean(pauseHist),
    settings: parsedNextSettings,
  });
}

async function handleGetAiTokenStatus(request, env) {
  if (!env?.USER_DB || !env?.SESSION_SECRET) return jsonResponse({ error: "auth_not_configured" }, 503);
  const userId = await getSessionUserId(request, env);
  if (!userId) return jsonResponse({ error: "unauthorized" }, 401);
  const row = await env.USER_DB.prepare("SELECT settings_json FROM users WHERE id = ?")
    .bind(userId)
    .first();
  if (!row) return jsonResponse({ error: "user_not_found" }, 404);
  const settings = parseUserSettingsObj(row.settings_json);
  const active = settings.ai_token_active === true && Number(settings.ai_token_ver) >= 1;
  return jsonResponse({
    ok: true,
    has_token: active,
    token_version: active ? Number(settings.ai_token_ver) : 0,
    issued_at: active && Number(settings.ai_token_issued_at) ? Number(settings.ai_token_issued_at) : null,
  });
}

async function handleIssueAiToken(request, env, url) {
  if (!isSameOriginMutation(request, url)) return jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB || !env?.SESSION_SECRET) return jsonResponse({ error: "auth_not_configured" }, 503);
  const userId = await getSessionUserId(request, env);
  if (!userId) return jsonResponse({ error: "unauthorized" }, 401);
  const row = await env.USER_DB.prepare("SELECT settings_json FROM users WHERE id = ?")
    .bind(userId)
    .first();
  if (!row) return jsonResponse({ error: "user_not_found" }, 404);
  const settings = parseUserSettingsObj(row.settings_json);
  const now = Math.floor(Date.now() / 1000);
  const nextVer = Math.max(0, Number(settings.ai_token_ver) || 0) + 1;
  const nextSettings = {
    ...settings,
    ai_token_ver: nextVer,
    ai_token_active: true,
    ai_token_issued_at: now,
  };
  await env.USER_DB.prepare("UPDATE users SET settings_json = ?, updated_at = ? WHERE id = ?")
    .bind(JSON.stringify(nextSettings), now, userId)
    .run();
  const exp = now + AI_TOKEN_TTL_SEC;
  const jwt = await signSessionToken(
    { sub: userId, typ: "ai_token", ver: nextVer, iat: now, exp },
    env.SESSION_SECRET
  );
  return jsonResponse({
    ok: true,
    token: `${AI_TOKEN_PREFIX}${jwt}`,
    token_version: nextVer,
    issued_at: now,
    expires_at: exp,
  });
}

async function handleRevokeAiToken(request, env, url) {
  if (!isSameOriginMutation(request, url)) return jsonResponse({ error: "forbidden_origin" }, 403);
  if (!env?.USER_DB || !env?.SESSION_SECRET) return jsonResponse({ error: "auth_not_configured" }, 503);
  const userId = await getSessionUserId(request, env);
  if (!userId) return jsonResponse({ error: "unauthorized" }, 401);
  const row = await env.USER_DB.prepare("SELECT settings_json FROM users WHERE id = ?")
    .bind(userId)
    .first();
  if (!row) return jsonResponse({ error: "user_not_found" }, 404);
  const settings = parseUserSettingsObj(row.settings_json);
  const now = Math.floor(Date.now() / 1000);
  const nextSettings = {
    ...settings,
    ai_token_ver: Math.max(0, Number(settings.ai_token_ver) || 0) + 1,
    ai_token_active: false,
    ai_token_issued_at: null,
  };
  await env.USER_DB.prepare("UPDATE users SET settings_json = ?, updated_at = ? WHERE id = ?")
    .bind(JSON.stringify(nextSettings), now, userId)
    .run();
  return jsonResponse({ ok: true, revoked: true });
}

async function handlePostWatch(request, env, url) {
  if (!isSameOriginMutation(request, url)) return jsonResponse({ error: "forbidden_origin" }, 403);
  if (!isAuthConfigured(env)) return jsonResponse({ ok: false, skipped: "not_configured" });
  const userId = await getSessionUserId(request, env);
  if (!userId) return jsonResponse({ error: "unauthorized" }, 401);

  const body = await parseJsonBody(request);
  if (!body || typeof body !== "object") return jsonResponse({ error: "invalid_json" }, 400);

  const videoId = String(body.video_id || "").trim();
  const channelId = String(body.channel_id || "").trim();
  if (!VIDEO_ID_RE.test(videoId) || !CHANNEL_ID_RE.test(channelId)) {
    return jsonResponse({ error: "invalid_video_or_channel_id" }, 400);
  }

  const userRow = await env.USER_DB.prepare("SELECT pause_history FROM users WHERE id = ?")
    .bind(userId)
    .first();
  if (!userRow) return jsonResponse({ error: "user_not_found" }, 404);
  if (userRow.pause_history) return jsonResponse({ ok: true, skipped: "paused" });

  const now = Math.floor(Date.now() / 1000);
  const deltaSec = Math.max(0, Math.min(1800, Math.round(Number(body.delta_seconds) || 0)));
  const lastPos = Math.max(0, Math.min(86400 * 2, Math.round(Number(body.last_position) || 0)));
  const videoTitle = cleanText(body.video_title, 200);
  const channelName = cleanText(body.channel_name, 100);
  const statDate = STAT_DATE_RE.test(String(body.stat_date || "")) ? String(body.stat_date) : utcDateStr(now);
  const rawHour = Number(body.stat_hour);
  const statHour = Number.isInteger(rawHour) && rawHour >= 0 && rawHour <= 23 ? rawHour : new Date(now * 1000).getUTCHours();
  const source = body.source === "music" ? "music" : (body.source === "shorts" ? "shorts" : "viewer");

  const stmts = [
    env.USER_DB.prepare(
      `INSERT INTO watch_history
         (user_id, video_id, source, channel_id, video_title, channel_name, watch_seconds, last_position, watch_count, first_watched_at, last_watched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(user_id, video_id, source) DO UPDATE SET
         channel_id = CASE WHEN excluded.channel_id != '' THEN excluded.channel_id ELSE watch_history.channel_id END,
         video_title = CASE WHEN excluded.video_title != '' THEN excluded.video_title ELSE watch_history.video_title END,
         channel_name = CASE WHEN excluded.channel_name != '' THEN excluded.channel_name ELSE watch_history.channel_name END,
         watch_seconds = watch_history.watch_seconds + excluded.watch_seconds,
         last_position = CASE WHEN excluded.last_position > 0 THEN excluded.last_position ELSE watch_history.last_position END,
         watch_count = CASE WHEN (excluded.last_watched_at - watch_history.last_watched_at) > 1800 THEN watch_history.watch_count + 1 ELSE watch_history.watch_count END,
         last_watched_at = excluded.last_watched_at`
    ).bind(userId, videoId, source, channelId, videoTitle, channelName, deltaSec, lastPos, now, now),
  ];

  if (deltaSec > 0) {
    stmts.push(
      env.USER_DB.prepare(
        `INSERT INTO watch_daily_stats (user_id, channel_id, channel_name, stat_date, source, watch_seconds)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, channel_id, stat_date, source) DO UPDATE SET
           channel_name = CASE WHEN excluded.channel_name != '' THEN excluded.channel_name ELSE watch_daily_stats.channel_name END,
           watch_seconds = watch_daily_stats.watch_seconds + excluded.watch_seconds`
      ).bind(userId, channelId, channelName, statDate, source, deltaSec),
      env.USER_DB.prepare(
        `INSERT INTO watch_hourly_stats (user_id, channel_id, stat_date, stat_hour, source, watch_seconds)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, channel_id, stat_date, stat_hour, source) DO UPDATE SET
           watch_seconds = watch_hourly_stats.watch_seconds + excluded.watch_seconds`
      ).bind(userId, channelId, statDate, statHour, source, deltaSec)
    );
  }

  await env.USER_DB.batch(stmts);
  return jsonResponse({ ok: true });
}

async function handleMergeWatch(request, env, url) {
  if (!isSameOriginMutation(request, url)) return jsonResponse({ error: "forbidden_origin" }, 403);
  if (!isAuthConfigured(env)) return jsonResponse({ ok: false, skipped: "not_configured" });
  const userId = await getSessionUserId(request, env);
  if (!userId) return jsonResponse({ error: "unauthorized" }, 401);

  const body = await parseJsonBody(request);
  const items = Array.isArray(body?.items) ? body.items.slice(0, 100) : [];
  if (items.length === 0) return jsonResponse({ ok: true, merged: 0 });

  const now = Math.floor(Date.now() / 1000);
  const stmts = [];
  for (const item of items) {
    const videoId = String(item?.video_id || "").trim();
    const channelId = String(item?.channel_id || "").trim();
    if (!VIDEO_ID_RE.test(videoId) || !CHANNEL_ID_RE.test(channelId)) continue;
    const sec = Math.max(0, Math.min(86400, Math.round(Number(item.watch_seconds) || 0)));
    const pos = Math.max(0, Math.min(86400 * 2, Math.round(Number(item.last_position) || 0)));
    const lastAt = Math.min(now, Math.max(1500000000, Math.round(Number(item.last_watched_at) || now)));
    const title = cleanText(item.video_title, 200);
    const chName = cleanText(item.channel_name, 100);
    const src = item.source === "music" ? "music" : (item.source === "shorts" ? "shorts" : "viewer");
    const statDate = STAT_DATE_RE.test(String(item.stat_date || "")) ? String(item.stat_date) : utcDateStr(lastAt);
    const rawHour = Number(item.stat_hour);
    const statHour = Number.isInteger(rawHour) && rawHour >= 0 && rawHour <= 23
      ? rawHour
      : new Date(lastAt * 1000).getUTCHours();
    stmts.push(
      env.USER_DB.prepare(
        `INSERT INTO watch_history
           (user_id, video_id, source, channel_id, video_title, channel_name, watch_seconds, last_position, watch_count, first_watched_at, last_watched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(user_id, video_id, source) DO UPDATE SET
           watch_seconds = MAX(watch_history.watch_seconds, excluded.watch_seconds),
           last_position = CASE WHEN excluded.last_watched_at > watch_history.last_watched_at THEN excluded.last_position ELSE watch_history.last_position END,
           last_watched_at = MAX(watch_history.last_watched_at, excluded.last_watched_at)`
      ).bind(userId, videoId, src, channelId, title, chName, sec, pos, lastAt, lastAt)
    );
    if (sec > 0) {
      stmts.push(
        env.USER_DB.prepare(
          `INSERT INTO watch_daily_stats (user_id, channel_id, channel_name, stat_date, source, watch_seconds)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, channel_id, stat_date, source) DO UPDATE SET
             channel_name = CASE WHEN excluded.channel_name != '' THEN excluded.channel_name ELSE watch_daily_stats.channel_name END,
             watch_seconds = watch_daily_stats.watch_seconds + excluded.watch_seconds`
        ).bind(userId, channelId, chName, statDate, src, sec),
        env.USER_DB.prepare(
          `INSERT INTO watch_hourly_stats (user_id, channel_id, stat_date, stat_hour, source, watch_seconds)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, channel_id, stat_date, stat_hour, source) DO UPDATE SET
             watch_seconds = watch_hourly_stats.watch_seconds + excluded.watch_seconds`
        ).bind(userId, channelId, statDate, statHour, src, sec)
      );
    }
  }
  if (stmts.length > 0) {
    await env.USER_DB.batch(stmts);
  }
  return jsonResponse({ ok: true, merged: stmts.length });
}

async function handleDeleteWatch(request, env, url) {
  if (!isSameOriginMutation(request, url)) return jsonResponse({ error: "forbidden_origin" }, 403);
  if (!isAuthConfigured(env)) return jsonResponse({ error: "auth_not_configured" }, 503);
  const userId = await getSessionUserId(request, env);
  if (!userId) return jsonResponse({ error: "unauthorized" }, 401);

  const videoId = url.searchParams.get("video_id");
  const sourceParam = url.searchParams.get("source");
  if (videoId) {
    if (!VIDEO_ID_RE.test(videoId)) return jsonResponse({ error: "invalid_video_id" }, 400);
    if (sourceParam === "viewer" || sourceParam === "music" || sourceParam === "shorts") {
      await env.USER_DB.prepare("DELETE FROM watch_history WHERE user_id = ? AND video_id = ? AND source = ?")
        .bind(userId, videoId, sourceParam)
        .run();
    } else {
      await env.USER_DB.prepare("DELETE FROM watch_history WHERE user_id = ? AND video_id = ?")
        .bind(userId, videoId)
        .run();
    }
    return jsonResponse({ ok: true, deleted: videoId, source: sourceParam || "all" });
  }

  await env.USER_DB.batch([
    env.USER_DB.prepare("DELETE FROM watch_history WHERE user_id = ?").bind(userId),
    env.USER_DB.prepare("DELETE FROM watch_daily_stats WHERE user_id = ?").bind(userId),
    env.USER_DB.prepare("DELETE FROM watch_hourly_stats WHERE user_id = ?").bind(userId),
  ]);
  return jsonResponse({ ok: true, cleared: true });
}

async function handleGetDashboard(request, env, url) {
  if (!isAuthConfigured(env)) {
    return jsonResponse({ configured: false, authenticated: false });
  }
  const userId = await getSessionUserId(request, env);
  if (!userId) return jsonResponse({ error: "unauthorized" }, 401);

  const range = url.searchParams.get("range") || "all";
  const rawSource = url.searchParams.get("source") || "all";
  const sourceFilter = rawSource === "viewer" || rawSource === "music" || rawSource === "shorts" ? rawSource : "all";
  const srcClause = sourceFilter === "all" ? "" : " AND source = ?";
  const srcBind = sourceFilter === "all" ? [] : [sourceFilter];
  const yearParam = String(url.searchParams.get("year") || "");
  const monthParam = String(url.searchParams.get("month") || "");
  const rawChIds = String(url.searchParams.get("channel_ids") || url.searchParams.get("channel_id") || "");
  const filterChannelIds = rawChIds
    .split(",")
    .map((s) => s.trim())
    .filter((s) => CHANNEL_ID_RE.test(s))
    .slice(0, 10);
  const now = Math.floor(Date.now() / 1000);

  let channelRows = [];
  let totalVideos = 0;
  let totalWatchCount = 0;
  let dailyStartDate = cutoffDateStr(30);
  let dailyEndDate = "9999-12-31";

  function mergeHistoryCountsIntoChannels(dailyRowsList, histRowsList) {
    const byCh = new Map();
    for (const r of dailyRowsList || []) {
      byCh.set(r.channel_id, {
        channel_id: r.channel_id,
        channel_name: r.channel_name || r.channel_id,
        watch_seconds: Number(r.watch_seconds || 0),
        watch_count: 0,
        video_count: 0,
        last_watched_at: 0,
      });
    }
    let vidsSum = 0;
    let viewsSum = 0;
    for (const h of histRowsList || []) {
      const vc = Number(h.video_count || 0);
      const wc = Number(h.watch_count || 0);
      vidsSum += vc;
      viewsSum += wc;
      const existing = byCh.get(h.channel_id);
      if (existing) {
        existing.watch_count = wc;
        existing.video_count = vc;
        existing.last_watched_at = Number(h.last_watched_at || 0);
        if (h.channel_name && (!existing.channel_name || existing.channel_name === existing.channel_id)) {
          existing.channel_name = h.channel_name;
        }
      } else {
        byCh.set(h.channel_id, {
          channel_id: h.channel_id,
          channel_name: h.channel_name || h.channel_id,
          watch_seconds: 0,
          watch_count: wc,
          video_count: vc,
          last_watched_at: Number(h.last_watched_at || 0),
        });
      }
    }
    const merged = Array.from(byCh.values()).sort(
      (a, b) => b.watch_seconds - a.watch_seconds || b.watch_count - a.watch_count
    );
    return { merged, vidsSum, viewsSum };
  }

  if (range === "year" && /^\d{4}$/.test(yearParam)) {
    const startStr = `${yearParam}-01-01`;
    const endStr = `${yearParam}-12-31`;
    dailyStartDate = startStr;
    dailyEndDate = endStr;
    const startTs = Math.floor(Date.parse(`${startStr}T00:00:00Z`) / 1000);
    const endTs = Math.floor(Date.parse(`${endStr}T23:59:59Z`) / 1000);
    const [chRes, histRes] = await Promise.all([
      env.USER_DB.prepare(
        `SELECT channel_id, MAX(channel_name) AS channel_name, SUM(watch_seconds) AS watch_seconds
         FROM watch_daily_stats
         WHERE user_id = ? AND stat_date >= ? AND stat_date <= ?${srcClause}
         GROUP BY channel_id
         ORDER BY watch_seconds DESC`
      )
        .bind(userId, startStr, endStr, ...srcBind)
        .all(),
      env.USER_DB.prepare(
        `SELECT channel_id, MAX(channel_name) AS channel_name,
                SUM(watch_count) AS watch_count, COUNT(DISTINCT video_id) AS video_count,
                MAX(last_watched_at) AS last_watched_at
         FROM watch_history
         WHERE user_id = ? AND last_watched_at >= ? AND last_watched_at <= ?${srcClause}
         GROUP BY channel_id`
      )
        .bind(userId, startTs, endTs, ...srcBind)
        .all(),
    ]);
    const { merged, vidsSum, viewsSum } = mergeHistoryCountsIntoChannels(chRes.results, histRes.results);
    channelRows = merged;
    totalVideos = vidsSum;
    totalWatchCount = viewsSum;
  } else if (range === "month" && /^\d{4}-\d{2}$/.test(monthParam)) {
    const startStr = `${monthParam}-01`;
    const endStr = `${monthParam}-31`;
    dailyStartDate = startStr;
    dailyEndDate = endStr;
    const startTs = Math.floor(Date.parse(`${startStr}T00:00:00Z`) / 1000);
    const endTs = startTs + 32 * 86400;
    const [chRes, histRes] = await Promise.all([
      env.USER_DB.prepare(
        `SELECT channel_id, MAX(channel_name) AS channel_name, SUM(watch_seconds) AS watch_seconds
         FROM watch_daily_stats
         WHERE user_id = ? AND stat_date >= ? AND stat_date <= ?${srcClause}
         GROUP BY channel_id
         ORDER BY watch_seconds DESC`
      )
        .bind(userId, startStr, endStr, ...srcBind)
        .all(),
      env.USER_DB.prepare(
        `SELECT channel_id, MAX(channel_name) AS channel_name,
                SUM(watch_count) AS watch_count, COUNT(DISTINCT video_id) AS video_count,
                MAX(last_watched_at) AS last_watched_at
         FROM watch_history
         WHERE user_id = ? AND last_watched_at >= ? AND last_watched_at <= ?${srcClause}
         GROUP BY channel_id`
      )
        .bind(userId, startTs, endTs, ...srcBind)
        .all(),
    ]);
    const { merged, vidsSum, viewsSum } = mergeHistoryCountsIntoChannels(chRes.results, histRes.results);
    channelRows = merged;
    totalVideos = vidsSum;
    totalWatchCount = viewsSum;
  } else if (range === "7d" || range === "30d") {
    const days = range === "7d" ? 7 : 30;
    const cutoffDate = cutoffDateStr(days);
    dailyStartDate = cutoffDate;
    const cutoffTs = now - days * 86400;
    const [chRes, histRes] = await Promise.all([
      env.USER_DB.prepare(
        `SELECT channel_id, MAX(channel_name) AS channel_name, SUM(watch_seconds) AS watch_seconds
         FROM watch_daily_stats
         WHERE user_id = ? AND stat_date >= ?${srcClause}
         GROUP BY channel_id
         ORDER BY watch_seconds DESC`
      )
        .bind(userId, cutoffDate, ...srcBind)
        .all(),
      env.USER_DB.prepare(
        `SELECT channel_id, MAX(channel_name) AS channel_name,
                SUM(watch_count) AS watch_count, COUNT(DISTINCT video_id) AS video_count,
                MAX(last_watched_at) AS last_watched_at
         FROM watch_history
         WHERE user_id = ? AND last_watched_at >= ?${srcClause}
         GROUP BY channel_id`
      )
        .bind(userId, cutoffTs, ...srcBind)
        .all(),
    ]);
    const { merged, vidsSum, viewsSum } = mergeHistoryCountsIntoChannels(chRes.results, histRes.results);
    channelRows = merged;
    totalVideos = vidsSum;
    totalWatchCount = viewsSum;
  } else {
    const [chRes, vidCountRow] = await Promise.all([
      env.USER_DB.prepare(
        `SELECT channel_id, MAX(channel_name) AS channel_name,
                SUM(watch_seconds) AS watch_seconds, SUM(watch_count) AS watch_count,
                COUNT(DISTINCT video_id) AS video_count,
                MAX(last_watched_at) AS last_watched_at
         FROM watch_history
         WHERE user_id = ?${srcClause}
         GROUP BY channel_id
         ORDER BY watch_seconds DESC`
      )
        .bind(userId, ...srcBind)
        .all(),
      env.USER_DB.prepare(`SELECT COUNT(DISTINCT video_id) AS cnt FROM watch_history WHERE user_id = ?${srcClause}`)
        .bind(userId, ...srcBind)
        .first(),
    ]);
    channelRows = chRes.results || [];
    totalVideos = Number(vidCountRow?.cnt || 0);
    totalWatchCount = channelRows.reduce((sum, r) => sum + Number(r.watch_count || 0), 0);
  }

  const chPlaceholders = filterChannelIds.map(() => "?").join(",");
  const recentStmt = filterChannelIds.length > 0
    ? env.USER_DB.prepare(
        `SELECT * FROM (
           SELECT video_id, source, channel_id, video_title, channel_name, watch_seconds, last_position, watch_count, last_watched_at
           FROM watch_history
           WHERE user_id = ? AND source = 'viewer' AND channel_id IN (${chPlaceholders})
           ORDER BY last_watched_at DESC
           LIMIT 50
         )
         UNION ALL
         SELECT * FROM (
           SELECT video_id, source, channel_id, video_title, channel_name, watch_seconds, last_position, watch_count, last_watched_at
           FROM watch_history
           WHERE user_id = ? AND source = 'music' AND channel_id IN (${chPlaceholders})
           ORDER BY last_watched_at DESC
           LIMIT 50
         )`
      ).bind(userId, ...filterChannelIds, userId, ...filterChannelIds)
    : env.USER_DB.prepare(
        `SELECT * FROM (
           SELECT video_id, source, channel_id, video_title, channel_name, watch_seconds, last_position, watch_count, last_watched_at
           FROM watch_history
           WHERE user_id = ? AND source = 'viewer'
           ORDER BY last_watched_at DESC
           LIMIT 50
         )
         UNION ALL
         SELECT * FROM (
           SELECT video_id, source, channel_id, video_title, channel_name, watch_seconds, last_position, watch_count, last_watched_at
           FROM watch_history
           WHERE user_id = ? AND source = 'music'
           ORDER BY last_watched_at DESC
           LIMIT 50
         )`
      ).bind(userId, userId);

  const dailyTotalStmt = env.USER_DB.prepare(
    `SELECT stat_date, SUM(watch_seconds) AS watch_seconds
     FROM watch_daily_stats
     WHERE user_id = ? AND stat_date >= ? AND stat_date <= ?${srcClause}
     GROUP BY stat_date
     ORDER BY stat_date ASC`
  ).bind(userId, dailyStartDate, dailyEndDate, ...srcBind);

  const dailyMembersStmt = filterChannelIds.length > 0
    ? env.USER_DB.prepare(
        `SELECT channel_id, stat_date, SUM(watch_seconds) AS watch_seconds
         FROM watch_daily_stats
         WHERE user_id = ? AND channel_id IN (${chPlaceholders}) AND stat_date >= ? AND stat_date <= ?${srcClause}
         GROUP BY channel_id, stat_date
         ORDER BY stat_date ASC`
      ).bind(userId, ...filterChannelIds, dailyStartDate, dailyEndDate, ...srcBind)
    : null;

  const dailyStartTs = Math.floor(Date.parse(`${dailyStartDate}T00:00:00+08:00`) / 1000);
  const dailyEndTs = dailyEndDate === "9999-12-31"
    ? now + 86400
    : Math.floor(Date.parse(`${dailyEndDate}T23:59:59+08:00`) / 1000);

  const dailyCountsStmt = env.USER_DB.prepare(
    `SELECT strftime('%Y-%m-%d', last_watched_at + 28800, 'unixepoch') AS stat_date,
            SUM(watch_count) AS watch_count, COUNT(DISTINCT video_id) AS video_count
     FROM watch_history
     WHERE user_id = ? AND last_watched_at >= ? AND last_watched_at <= ?${srcClause}
     GROUP BY stat_date
     ORDER BY stat_date ASC`
  ).bind(userId, dailyStartTs, dailyEndTs, ...srcBind);

  const dailyCountsMembersStmt = filterChannelIds.length > 0
    ? env.USER_DB.prepare(
        `SELECT channel_id, strftime('%Y-%m-%d', last_watched_at + 28800, 'unixepoch') AS stat_date,
                SUM(watch_count) AS watch_count, COUNT(DISTINCT video_id) AS video_count
         FROM watch_history
         WHERE user_id = ? AND channel_id IN (${chPlaceholders}) AND last_watched_at >= ? AND last_watched_at <= ?${srcClause}
         GROUP BY channel_id, stat_date
         ORDER BY stat_date ASC`
      ).bind(userId, ...filterChannelIds, dailyStartTs, dailyEndTs, ...srcBind)
    : null;

  const [recentRes, dailyRes, dailyMembersRes, dailyCountsRes, dailyCountsMembersRes, favRes] = await Promise.all([
    recentStmt.all(),
    dailyTotalStmt.all(),
    dailyMembersStmt ? dailyMembersStmt.all() : Promise.resolve({ results: [] }),
    dailyCountsStmt.all(),
    dailyCountsMembersStmt ? dailyCountsMembersStmt.all() : Promise.resolve({ results: [] }),
    env.USER_DB.prepare(
      "SELECT target_type, target_id, is_primary, meta_json, created_at FROM favorites WHERE user_id = ? ORDER BY created_at DESC"
    )
      .bind(userId)
      .all(),
  ]);

  const dailyByDateMap = new Map();
  for (const r of dailyRes.results || []) {
    dailyByDateMap.set(r.stat_date, {
      stat_date: r.stat_date,
      watch_seconds: Number(r.watch_seconds || 0),
      watch_count: 0,
      video_count: 0,
    });
  }
  for (const r of dailyCountsRes.results || []) {
    const d = r.stat_date;
    if (!d || d < dailyStartDate || d > dailyEndDate) continue;
    const prev = dailyByDateMap.get(d) || { stat_date: d, watch_seconds: 0, watch_count: 0, video_count: 0 };
    prev.watch_count = Number(r.watch_count || 0);
    prev.video_count = Number(r.video_count || 0);
    dailyByDateMap.set(d, prev);
  }
  const mergedDailyRows = Array.from(dailyByDateMap.values()).sort((a, b) => a.stat_date.localeCompare(b.stat_date));

  const dailyByChannelMap = new Map();
  for (const r of dailyMembersRes.results || []) {
    if (!dailyByChannelMap.has(r.channel_id)) dailyByChannelMap.set(r.channel_id, new Map());
    dailyByChannelMap.get(r.channel_id).set(r.stat_date, {
      stat_date: r.stat_date,
      watch_seconds: Number(r.watch_seconds || 0),
      watch_count: 0,
      video_count: 0,
    });
  }
  for (const r of dailyCountsMembersRes.results || []) {
    const d = r.stat_date;
    if (!d || d < dailyStartDate || d > dailyEndDate) continue;
    if (!dailyByChannelMap.has(r.channel_id)) dailyByChannelMap.set(r.channel_id, new Map());
    const chMap = dailyByChannelMap.get(r.channel_id);
    const prev = chMap.get(d) || { stat_date: d, watch_seconds: 0, watch_count: 0, video_count: 0 };
    prev.watch_count = Number(r.watch_count || 0);
    prev.video_count = Number(r.video_count || 0);
    chMap.set(d, prev);
  }
  const dailyByChannel = {};
  for (const [cid, chMap] of dailyByChannelMap.entries()) {
    dailyByChannel[cid] = Array.from(chMap.values()).sort((a, b) => a.stat_date.localeCompare(b.stat_date));
  }

  // When the user has <= 14 days of span in this range, also return hourly breakdown
  // so the frontend can render adaptive 1h / 2h / 4h buckets instead of sparse daily bars.
  let hourlyDate = null;
  let hourly = [];
  const hourlyByChannel = {};
  const dailyRows = mergedDailyRows;
  const firstDay = dailyRows.length > 0 ? dailyRows[0]?.stat_date : null;
  const lastDay = dailyRows.length > 0 ? dailyRows[dailyRows.length - 1]?.stat_date : null;
  const spanDays = firstDay && lastDay
    ? Math.floor((Date.parse(`${lastDay}T00:00:00Z`) - Date.parse(`${firstDay}T00:00:00Z`)) / 86400000) + 1
    : 0;
  if (firstDay && lastDay && spanDays >= 1 && spanDays <= 14) {
    hourlyDate = dailyRows.length === 1 ? firstDay : `${firstDay}..${lastDay}`;
    try {
      const hStartTs = Math.floor(Date.parse(`${firstDay}T00:00:00+08:00`) / 1000);
      const hEndTs = Math.floor(Date.parse(`${lastDay}T23:59:59+08:00`) / 1000);
      const hourlyTotalStmt = env.USER_DB.prepare(
        `SELECT stat_date, stat_hour, SUM(watch_seconds) AS watch_seconds
         FROM watch_hourly_stats
         WHERE user_id = ? AND stat_date >= ? AND stat_date <= ?${srcClause}
         GROUP BY stat_date, stat_hour
         ORDER BY stat_date ASC, stat_hour ASC`
      ).bind(userId, firstDay, lastDay, ...srcBind);
      const hourlyMembersStmt = filterChannelIds.length > 0
        ? env.USER_DB.prepare(
            `SELECT channel_id, stat_date, stat_hour, SUM(watch_seconds) AS watch_seconds
             FROM watch_hourly_stats
             WHERE user_id = ? AND channel_id IN (${chPlaceholders}) AND stat_date >= ? AND stat_date <= ?${srcClause}
             GROUP BY channel_id, stat_date, stat_hour
             ORDER BY stat_date ASC, stat_hour ASC`
          ).bind(userId, ...filterChannelIds, firstDay, lastDay, ...srcBind)
        : null;
      const hourlyCountsStmt = env.USER_DB.prepare(
        `SELECT strftime('%Y-%m-%d', last_watched_at + 28800, 'unixepoch') AS stat_date,
                CAST(strftime('%H', last_watched_at + 28800, 'unixepoch') AS INTEGER) AS stat_hour,
                SUM(watch_count) AS watch_count, COUNT(DISTINCT video_id) AS video_count
         FROM watch_history
         WHERE user_id = ? AND last_watched_at >= ? AND last_watched_at <= ?${srcClause}
         GROUP BY stat_date, stat_hour`
      ).bind(userId, hStartTs, hEndTs, ...srcBind);
      const hourlyCountsMembersStmt = filterChannelIds.length > 0
        ? env.USER_DB.prepare(
            `SELECT channel_id,
                    strftime('%Y-%m-%d', last_watched_at + 28800, 'unixepoch') AS stat_date,
                    CAST(strftime('%H', last_watched_at + 28800, 'unixepoch') AS INTEGER) AS stat_hour,
                    SUM(watch_count) AS watch_count, COUNT(DISTINCT video_id) AS video_count
             FROM watch_history
             WHERE user_id = ? AND channel_id IN (${chPlaceholders}) AND last_watched_at >= ? AND last_watched_at <= ?${srcClause}
             GROUP BY channel_id, stat_date, stat_hour`
          ).bind(userId, ...filterChannelIds, hStartTs, hEndTs, ...srcBind)
        : null;
      const [hRes, hMemRes, hCntRes, hCntMemRes] = await Promise.all([
        hourlyTotalStmt.all(),
        hourlyMembersStmt ? hourlyMembersStmt.all() : Promise.resolve({ results: [] }),
        hourlyCountsStmt.all(),
        hourlyCountsMembersStmt ? hourlyCountsMembersStmt.all() : Promise.resolve({ results: [] }),
      ]);
      const hMap = new Map();
      for (const r of hRes.results || []) {
        const sd = String(r.stat_date || firstDay);
        const hr = Number(r.stat_hour || 0);
        hMap.set(`${sd}|${hr}`, { stat_date: sd, stat_hour: hr, watch_seconds: Number(r.watch_seconds || 0), watch_count: 0, video_count: 0 });
      }
      for (const r of hCntRes.results || []) {
        const sd = String(r.stat_date || firstDay);
        const hr = Number(r.stat_hour || 0);
        const key = `${sd}|${hr}`;
        const prev = hMap.get(key) || { stat_date: sd, stat_hour: hr, watch_seconds: 0, watch_count: 0, video_count: 0 };
        prev.watch_count = Number(r.watch_count || 0);
        prev.video_count = Number(r.video_count || 0);
        hMap.set(key, prev);
      }
      hourly = Array.from(hMap.values()).sort((a, b) => a.stat_date.localeCompare(b.stat_date) || a.stat_hour - b.stat_hour);

      const hChMap = new Map();
      for (const r of hMemRes.results || []) {
        const sd = String(r.stat_date || firstDay);
        const hr = Number(r.stat_hour || 0);
        if (!hChMap.has(r.channel_id)) hChMap.set(r.channel_id, new Map());
        hChMap.get(r.channel_id).set(`${sd}|${hr}`, { stat_date: sd, stat_hour: hr, watch_seconds: Number(r.watch_seconds || 0), watch_count: 0, video_count: 0 });
      }
      for (const r of hCntMemRes.results || []) {
        const sd = String(r.stat_date || firstDay);
        const hr = Number(r.stat_hour || 0);
        if (!hChMap.has(r.channel_id)) hChMap.set(r.channel_id, new Map());
        const chMap = hChMap.get(r.channel_id);
        const key = `${sd}|${hr}`;
        const prev = chMap.get(key) || { stat_date: sd, stat_hour: hr, watch_seconds: 0, watch_count: 0, video_count: 0 };
        prev.watch_count = Number(r.watch_count || 0);
        prev.video_count = Number(r.video_count || 0);
        chMap.set(key, prev);
      }
      for (const [cid, chMap] of hChMap.entries()) {
        hourlyByChannel[cid] = Array.from(chMap.values()).sort((a, b) => a.stat_date.localeCompare(b.stat_date) || a.stat_hour - b.stat_hour);
      }
    } catch {
      // Graceful fallback if watch_hourly_stats table is not yet migrated
    }
  }

  const totalSeconds = channelRows.reduce((sum, r) => sum + Number(r.watch_seconds || 0), 0);
  const channels = channelRows.map((r) => {
    const sec = Number(r.watch_seconds || 0);
    return {
      channel_id: r.channel_id,
      channel_name: r.channel_name || r.channel_id,
      watch_seconds: sec,
      watch_count: Number(r.watch_count || 0),
      percentage: totalSeconds > 0 ? Math.round((sec / totalSeconds) * 1000) / 10 : 0,
      video_count: Number(r.video_count || 0),
      last_watched_at: Number(r.last_watched_at || 0),
    };
  });

  return jsonResponse({
    configured: true,
    authenticated: true,
    range,
    source: sourceFilter,
    summary: {
      total_seconds: totalSeconds,
      total_watch_count: totalWatchCount,
      total_videos: totalVideos,
      total_channels: channels.length,
    },
    channels,
    recent: recentRes.results || [],
    daily: mergedDailyRows,
    daily_by_channel: dailyByChannel,
    hourly_date: hourlyDate,
    hourly,
    hourly_by_channel: hourlyByChannel,
    favorites: (favRes.results || []).map((f) => {
      let meta = {};
      try {
        meta = JSON.parse(f.meta_json || "{}");
      } catch {
        meta = {};
      }
      return {
        target_type: f.target_type,
        target_id: f.target_id,
        is_primary: Boolean(f.is_primary),
        meta: meta && typeof meta === "object" ? meta : {},
        created_at: f.created_at,
      };
    }),
  });
}

async function handleFavorites(request, env, url) {
  if (!isSameOriginMutation(request, url)) return jsonResponse({ error: "forbidden_origin" }, 403);
  if (!isAuthConfigured(env)) return jsonResponse({ error: "auth_not_configured" }, 503);
  const userId = await getSessionUserId(request, env);
  if (!userId) return jsonResponse({ error: "unauthorized" }, 401);

  const body = await parseJsonBody(request);
  const targetType = body?.target_type === "video" ? "video" : "channel";
  const targetId = String(body?.target_id || "").trim();
  const validId = targetType === "channel" ? CHANNEL_ID_RE.test(targetId) : VIDEO_ID_RE.test(targetId);
  if (!validId) return jsonResponse({ error: "invalid_target_id" }, 400);

  if (request.method === "DELETE") {
    await env.USER_DB.prepare(
      "DELETE FROM favorites WHERE user_id = ? AND target_type = ? AND target_id = ?"
    )
      .bind(userId, targetType, targetId)
      .run();
    return jsonResponse({ ok: true, favorited: false, target_type: targetType, target_id: targetId });
  }

  const now = Math.floor(Date.now() / 1000);
  const isPrimary = body?.is_primary ? 1 : 0;
  let metaObj = {};
  if (body?.meta && typeof body.meta === "object" && !Array.isArray(body.meta)) {
    const videoTitle = cleanText(body.meta.video_title || "", 180);
    const channelName = cleanText(body.meta.channel_name || "", 100);
    const rawCid = String(body.meta.channel_id || "").trim();
    const channelId = CHANNEL_ID_RE.test(rawCid) ? rawCid : "";
    if (videoTitle) metaObj.video_title = videoTitle;
    if (channelId) metaObj.channel_id = channelId;
    if (channelName) metaObj.channel_name = channelName;
  }
  const metaJson = JSON.stringify(metaObj);
  const stmts = [];
  if (isPrimary && targetType === "channel") {
    stmts.push(
      env.USER_DB.prepare("UPDATE favorites SET is_primary = 0 WHERE user_id = ? AND target_type = 'channel'").bind(userId)
    );
  }
  stmts.push(
    env.USER_DB.prepare(
      `INSERT INTO favorites (user_id, target_type, target_id, is_primary, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, target_type, target_id) DO UPDATE SET
         is_primary = excluded.is_primary,
         meta_json = CASE WHEN excluded.meta_json != '{}' THEN excluded.meta_json ELSE favorites.meta_json END`
    ).bind(userId, targetType, targetId, isPrimary, metaJson, now)
  );
  await env.USER_DB.batch(stmts);
  return jsonResponse({ ok: true, favorited: true, target_type: targetType, target_id: targetId, is_primary: Boolean(isPrimary), meta: metaObj });
}

const FAVORITES_STATUS_KV_KEY = "favorites_translation_status";
const MAX_FAVORITES_STATUS_BYTES = 512 * 1024;

function isInternalAuthorized(request, env) {
  const expected = String(env?.INTERNAL_SYNC_TOKEN || "").trim();
  if (expected.length < 16) return false;
  const authHeader = String(request.headers.get("authorization") || "");
  if (!authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice(7).trim();
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return diff === 0;
}

async function handleInternalFavoritesPending(request, env) {
  if (!env?.USER_DB) return jsonResponse({ error: "db_not_configured" }, 503);
  if (!isInternalAuthorized(request, env)) return jsonResponse({ error: "unauthorized" }, 401);

  const res = await env.USER_DB.prepare(
    `SELECT
       target_id AS video_id,
       COUNT(*) AS fav_count,
       MIN(created_at) AS first_favorited_at,
       MAX(created_at) AS latest_favorited_at,
       MAX(CASE WHEN meta_json != '{}' THEN meta_json ELSE '' END) AS sample_meta_json
     FROM favorites
     WHERE target_type = 'video'
     GROUP BY target_id
     ORDER BY fav_count DESC, first_favorited_at ASC`
  ).all();

  const items = (res.results || []).map((row) => {
    let meta = {};
    try {
      if (row.sample_meta_json) meta = JSON.parse(row.sample_meta_json);
    } catch {
      meta = {};
    }
    return {
      video_id: row.video_id,
      fav_count: Number(row.fav_count || 1),
      first_favorited_at: Number(row.first_favorited_at || 0),
      latest_favorited_at: Number(row.latest_favorited_at || 0),
      meta: meta && typeof meta === "object" ? meta : {},
    };
  });

  return jsonResponse({
    ok: true,
    total: items.length,
    items,
  });
}

async function handleInternalPostFavoritesStatus(request, env) {
  if (!env?.USER_DB) return jsonResponse({ error: "db_not_configured" }, 503);
  if (!isInternalAuthorized(request, env)) return jsonResponse({ error: "unauthorized" }, 401);

  const body = await parseJsonBody(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "invalid_json" }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const sanitized = {
    schema_version: 1,
    updated_at: typeof body.updated_at === "string" && body.updated_at ? body.updated_at : new Date(now * 1000).toISOString(),
    queued: body.queued && typeof body.queued === "object" && !Array.isArray(body.queued) ? body.queued : {},
    unavailable:
      body.unavailable && typeof body.unavailable === "object" && !Array.isArray(body.unavailable) ? body.unavailable : {},
    completed: body.completed && typeof body.completed === "object" && !Array.isArray(body.completed) ? body.completed : {},
  };

  const serialized = JSON.stringify(sanitized);
  if (serialized.length > MAX_FAVORITES_STATUS_BYTES) {
    return jsonResponse({ error: "payload_too_large" }, 413);
  }

  await env.USER_DB.prepare(
    `INSERT INTO system_kv (key, value_json, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value_json = excluded.value_json,
       updated_at = excluded.updated_at`
  )
    .bind(FAVORITES_STATUS_KV_KEY, serialized, now)
    .run();

  return jsonResponse({
    ok: true,
    updated_at: sanitized.updated_at,
    queued_count: Object.keys(sanitized.queued).length,
    unavailable_count: Object.keys(sanitized.unavailable).length,
    completed_count: Object.keys(sanitized.completed).length,
  });
}

async function handleGetFavoritesStatus(env) {
  const empty = {
    ok: true,
    schema_version: 1,
    updated_at: null,
    queued: {},
    unavailable: {},
    completed: {},
  };
  if (!env?.USER_DB) {
    return jsonResponse(empty, 200, { "cache-control": "public, max-age=60" });
  }
  try {
    const row = await env.USER_DB.prepare("SELECT value_json, updated_at FROM system_kv WHERE key = ?")
      .bind(FAVORITES_STATUS_KV_KEY)
      .first();
    if (!row || !row.value_json) {
      return jsonResponse(empty, 200, { "cache-control": "public, max-age=60" });
    }
    const parsed = JSON.parse(row.value_json);
    return jsonResponse(
      {
        ok: true,
        schema_version: 1,
        updated_at: parsed.updated_at || null,
        queued: parsed.queued && typeof parsed.queued === "object" ? parsed.queued : {},
        unavailable: parsed.unavailable && typeof parsed.unavailable === "object" ? parsed.unavailable : {},
        completed: parsed.completed && typeof parsed.completed === "object" ? parsed.completed : {},
      },
      200,
      { "cache-control": "public, max-age=60" }
    );
  } catch {
    return jsonResponse(empty, 200, { "cache-control": "public, max-age=30" });
  }
}

const SUBERR_ALLOWED_STATUSES = new Set([
  "pending",
  "checked_ok",
  "queued_rework",
  "stale",
  "dismissed",
  "reworked",
]);

function makeSubtitleReportDedupeKey(cueId, sec) {
  const cleanCue = String(cueId || "").trim().slice(0, 64);
  if (cleanCue) return `cue:${cleanCue}`;
  const bucket = Math.max(0, Math.floor(Math.max(0, Number(sec) || 0) / 5)) * 5;
  return `sec:${bucket}`;
}

async function handlePostSubtitleReport(request, env) {
  if (!env?.USER_DB) return jsonResponse({ error: "db_not_configured" }, 503);
  const body = await parseJsonBody(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "invalid_json" }, 400);
  }
  const videoId = String(body.video_id || "").trim();
  if (!VIDEO_ID_RE.test(videoId)) {
    return jsonResponse({ error: "invalid_video_id" }, 400);
  }
  const sec = Math.max(0, Math.min(86400 * 3, Math.floor(Number(body.sec) || 0)));
  const cueId = String(body.cue_id ?? "").trim().slice(0, 64);
  const cueStart = String(body.cue_start ?? "").trim().slice(0, 24);
  const cueEnd = String(body.cue_end ?? "").trim().slice(0, 24);
  const artifact = String(body.artifact ?? "").trim().slice(0, 128);
  const textExcerpt = String(body.text ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 220);
  const note = String(body.note ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 160);
  const dedupeKey = makeSubtitleReportDedupeKey(cueId, sec);
  const now = Math.floor(Date.now() / 1000);

  const existing = await env.USER_DB.prepare(
    `SELECT id, report_count, note FROM subtitle_error_reports
     WHERE video_id = ? AND dedupe_key = ? AND status = 'pending'
     ORDER BY id DESC LIMIT 1`
  )
    .bind(videoId, dedupeKey)
    .first();

  if (existing && existing.id) {
    const nextNote = existing.note || note;
    await env.USER_DB.prepare(
      `UPDATE subtitle_error_reports
       SET report_count = report_count + 1,
           note = ?,
           updated_at = ?
       WHERE id = ?`
    )
      .bind(nextNote, now, existing.id)
      .run();
    return jsonResponse({ ok: true, id: Number(existing.id), deduped: true });
  }

  const res = await env.USER_DB.prepare(
    `INSERT INTO subtitle_error_reports
      (video_id, dedupe_key, sec, cue_id, cue_start, cue_end, artifact, text_excerpt, note, report_count, status, diagnosis, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', '', ?, ?)`
  )
    .bind(videoId, dedupeKey, sec, cueId, cueStart, cueEnd, artifact, textExcerpt, note, now, now)
    .run();

  return jsonResponse({
    ok: true,
    id: Number(res?.meta?.last_row_id || 0),
    deduped: false,
  });
}

async function handleInternalSubtitleReportsPending(request, env) {
  if (!env?.USER_DB) return jsonResponse({ error: "db_not_configured" }, 503);
  if (!isInternalAuthorized(request, env)) return jsonResponse({ error: "unauthorized" }, 401);

  const res = await env.USER_DB.prepare(
    `SELECT id, video_id, dedupe_key, sec, cue_id, cue_start, cue_end, artifact,
            text_excerpt, note, report_count, status, diagnosis, created_at, updated_at
     FROM subtitle_error_reports
     WHERE status = 'pending'
     ORDER BY report_count DESC, created_at ASC
     LIMIT 50`
  ).all();

  const items = (res.results || []).map((row) => ({
    id: Number(row.id),
    video_id: row.video_id,
    dedupe_key: row.dedupe_key,
    sec: Number(row.sec || 0),
    cue_id: row.cue_id || "",
    cue_start: row.cue_start || "",
    cue_end: row.cue_end || "",
    artifact: row.artifact || "",
    text: row.text_excerpt || "",
    note: row.note || "",
    report_count: Number(row.report_count || 1),
    created_at: Number(row.created_at || 0),
    updated_at: Number(row.updated_at || 0),
  }));

  return jsonResponse({ ok: true, total: items.length, items });
}

async function handleInternalPostSubtitleReportsStatus(request, env) {
  if (!env?.USER_DB) return jsonResponse({ error: "db_not_configured" }, 503);
  if (!isInternalAuthorized(request, env)) return jsonResponse({ error: "unauthorized" }, 401);

  const body = await parseJsonBody(request);
  if (!body || typeof body !== "object" || !Array.isArray(body.updates)) {
    return jsonResponse({ error: "invalid_updates" }, 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const stmts = [];
  for (const item of body.updates.slice(0, 100)) {
    if (!item || typeof item !== "object") continue;
    const id = Number(item.id);
    const status = String(item.status || "").trim();
    if (!Number.isInteger(id) || id <= 0 || !SUBERR_ALLOWED_STATUSES.has(status)) continue;
    const diagnosis = String(item.diagnosis || "").trim().slice(0, 400);
    stmts.push(
      env.USER_DB.prepare(
        `UPDATE subtitle_error_reports
         SET status = ?, diagnosis = ?, checked_at = ?, updated_at = ?
         WHERE id = ?`
      ).bind(status, diagnosis, now, now, id)
    );
  }
  if (stmts.length) {
    await env.USER_DB.batch(stmts);
  }
  return jsonResponse({ ok: true, updated: stmts.length });
}

export async function handleUserApiRoute(request, env, url) {
  const { pathname } = url;
  if (pathname === "/auth/google/start" && request.method === "GET") {
    return handleGoogleStart(request, env, url);
  }
  if (pathname === "/auth/google/callback" && request.method === "GET") {
    return handleGoogleCallback(request, env, url);
  }
  if (pathname === "/auth/logout") {
    return handleLogout(request, url);
  }
  if (pathname === "/api/user/me" && request.method === "GET") {
    return handleGetMe(request, env);
  }
  if (pathname === "/api/user/settings" && (request.method === "PATCH" || request.method === "POST")) {
    return handlePatchSettings(request, env, url);
  }
  if (pathname === "/api/user/ai-token" && request.method === "GET") {
    return handleGetAiTokenStatus(request, env);
  }
  if (pathname === "/api/user/ai-token" && request.method === "POST") {
    return handleIssueAiToken(request, env, url);
  }
  if (pathname === "/api/user/ai-token" && request.method === "DELETE") {
    return handleRevokeAiToken(request, env, url);
  }
  if (pathname === "/api/user/watch" && request.method === "POST") {
    return handlePostWatch(request, env, url);
  }
  if (pathname === "/api/user/watch/merge" && request.method === "POST") {
    return handleMergeWatch(request, env, url);
  }
  if (pathname === "/api/user/watch" && request.method === "DELETE") {
    return handleDeleteWatch(request, env, url);
  }
  if (pathname === "/api/user/dashboard" && request.method === "GET") {
    return handleGetDashboard(request, env, url);
  }
  if (pathname === "/api/user/favorites" && (request.method === "POST" || request.method === "DELETE")) {
    return handleFavorites(request, env, url);
  }
  if (pathname === "/api/user/favorites-status" && request.method === "GET") {
    return handleGetFavoritesStatus(env);
  }
  if (pathname === "/api/internal/favorites-pending" && request.method === "GET") {
    return handleInternalFavoritesPending(request, env);
  }
  if (pathname === "/api/internal/favorites-status" && request.method === "POST") {
    return handleInternalPostFavoritesStatus(request, env);
  }
  if (pathname === "/api/user/subtitle-report" && request.method === "POST") {
    return handlePostSubtitleReport(request, env);
  }
  if (pathname === "/api/internal/subtitle-reports-pending" && request.method === "GET") {
    return handleInternalSubtitleReportsPending(request, env);
  }
  if (pathname === "/api/internal/subtitle-reports-status" && request.method === "POST") {
    return handleInternalPostSubtitleReportsStatus(request, env);
  }
  const playlistRes = await handleMusicPlaylistsApiRoute(request, env, url, {
    jsonResponse,
    parseCookies,
    toBase64Url,
    fromBase64Url,
    randomToken,
    timingSafeEqual,
    signSessionToken,
    buildCookie,
    sanitizeNextPath,
    isSameOriginMutation,
    isAuthConfigured,
    getSessionUserId,
    parseJsonBody,
    isInternalAuthorized,
  });
  if (playlistRes) return playlistRes;
  const radioRes = await handleMusicRadioApiRoute(request, env, url, {
    jsonResponse,
    randomToken,
    isSameOriginMutation,
    getSessionUserId,
    parseJsonBody,
    isInternalAuthorized,
  });
  if (radioRes) return radioRes;
  return null;
}
