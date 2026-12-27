/* HoloDocchi AI Operational API — Remote Music Player Control (/ai/v1/player/*)
 *
 * Endpoints:
 *   POST /ai/v1/player/command   — Send playback command (play/pause/seek/seek_relative/next/prev/set_volume/mute/unmute/play_video/play_playlist)
 *   GET  /ai/v1/player/state     — Read latest playback state reported by user's connected /m/ browser tab
 *   GET  /ai/v1/player/ws        — WebSocket endpoint connected by user's logged-in /m/ tab (0 D1 writes, Hibernation-safe)
 *
 * Relay uses the existing RADIO_ROOMS Durable Object namespace under isolated keys `ai-ctrl:{userId}`.
 */

import {
  resolveAiOrSessionAuth,
  isSameOriginMutation,
  parseJsonBody,
  jsonResponse,
} from "./user-auth-api.js";

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID_RE = /^pl_[A-Za-z0-9_-]{8,32}$/;
const ITEM_ID_RE = /^pli_[A-Za-z0-9_-]{8,32}$/;
const MAX_VIDEO_SECONDS = 86400 * 2;

const ALLOWED_ACTIONS = new Set([
  "play",
  "pause",
  "seek",
  "seek_relative",
  "next",
  "prev",
  "set_volume",
  "mute",
  "unmute",
  "play_video",
  "play_playlist",
]);

function round1(n) {
  return Math.round(Number(n) * 10) / 10;
}

function getUserControlStub(env, userId) {
  if (!env?.RADIO_ROOMS || !userId) return null;
  const doId = env.RADIO_ROOMS.idFromName(`ai-ctrl:${userId}`);
  return env.RADIO_ROOMS.get(doId);
}

function makeCommandId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return "cmd_" + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function validateAndNormalizeCommand(body) {
  if (!body || typeof body !== "object") return { error: "invalid_json" };
  const action = String(body.action || "").trim().toLowerCase();
  if (!ALLOWED_ACTIONS.has(action)) {
    return {
      error: "invalid_action",
      allowed_actions: Array.from(ALLOWED_ACTIONS),
    };
  }

  const cmd = { command_id: makeCommandId(), action, issued_at: Date.now() };

  if (action === "seek") {
    const sec = Number(body.seconds ?? body.start_seconds ?? body.position);
    if (!Number.isFinite(sec) || sec < 0 || sec > MAX_VIDEO_SECONDS) {
      return { error: "invalid_seconds", hint: "請提供有效的 seconds（0 以上數字，支援小數）。" };
    }
    cmd.seconds = round1(sec);
    if (typeof body.autoplay === "boolean") cmd.autoplay = body.autoplay;
  } else if (action === "seek_relative") {
    const delta = Number(body.delta_seconds ?? body.delta ?? body.seconds);
    if (!Number.isFinite(delta) || Math.abs(delta) > 3600) {
      return { error: "invalid_delta_seconds", hint: "請提供有效的 delta_seconds（例如 -5 或 10）。" };
    }
    cmd.delta_seconds = round1(delta);
  } else if (action === "set_volume") {
    const vol = Number(body.volume);
    if (!Number.isFinite(vol) || vol < 0 || vol > 100) {
      return { error: "invalid_volume", hint: "volume 必須為 0 到 100 的數字。" };
    }
    cmd.volume = Math.round(vol);
  } else if (action === "play_video") {
    const vid = String(body.video_id || "").trim();
    if (!VIDEO_ID_RE.test(vid)) {
      return { error: "invalid_video_id", hint: "請提供有效的 11 碼 YouTube video_id。" };
    }
    cmd.video_id = vid;
    const startSec = body.start_seconds !== undefined ? Number(body.start_seconds) : 0;
    if (!Number.isFinite(startSec) || startSec < 0 || startSec > MAX_VIDEO_SECONDS) {
      return { error: "invalid_start_seconds" };
    }
    cmd.start_seconds = round1(startSec);
    if (body.end_seconds !== undefined && body.end_seconds !== null && body.end_seconds !== "") {
      const endSec = Number(body.end_seconds);
      if (!Number.isFinite(endSec) || endSec <= cmd.start_seconds || endSec > MAX_VIDEO_SECONDS) {
        return { error: "invalid_end_seconds" };
      }
      cmd.end_seconds = round1(endSec);
    }
  } else if (action === "play_playlist") {
    const pid = String(body.playlist_id || "").trim();
    if (!PLAYLIST_ID_RE.test(pid)) {
      return { error: "invalid_playlist_id", hint: "請提供有效的 playlist_id（pl_...）。" };
    }
    cmd.playlist_id = pid;
    if (body.track_id) {
      const tid = String(body.track_id).trim();
      if (!ITEM_ID_RE.test(tid)) return { error: "invalid_track_id" };
      cmd.track_id = tid;
    }
    if (body.index !== undefined && body.index !== null) {
      const idx = Number(body.index);
      if (!Number.isInteger(idx) || idx < 0) return { error: "invalid_index" };
      cmd.index = idx;
    }
  }

  return { cmd };
}

export async function handleAiPlayerApiRoute(request, env, url) {
  if (!url.pathname.startsWith("/ai/v1/player/")) return null;

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "Authorization, Content-Type, X-HoloDocchi-Token",
        "access-control-max-age": "86400",
      },
    });
  }

  // 1. WebSocket connection from logged-in /m/ browser tab
  if (url.pathname === "/ai/v1/player/ws") {
    if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") {
      return jsonResponse({ error: "upgrade_required" }, 426);
    }
    const auth = await resolveAiOrSessionAuth(request, env);
    if (!auth.userId) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }
    const stub = getUserControlStub(env, auth.userId);
    if (!stub) return jsonResponse({ error: "relay_not_configured" }, 503);

    const headers = new Headers(request.headers);
    headers.set("x-ai-ctrl-user-id", auth.userId);
    return stub.fetch(new Request("https://ai-ctrl.internal/_ai-ctrl/ws", { method: "GET", headers }));
  }

  // 2. Read current player state
  if (url.pathname === "/ai/v1/player/state" && request.method === "GET") {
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
    const stub = getUserControlStub(env, auth.userId);
    if (!stub) return jsonResponse({ error: "relay_not_configured" }, 503);
    const res = await stub.fetch(new Request("https://ai-ctrl.internal/_ai-ctrl/state", { method: "GET" }));
    const data = await res.json().catch(() => ({ ok: false }));
    return jsonResponse(data, res.status);
  }

  // 3. Dispatch remote playback command
  if (url.pathname === "/ai/v1/player/command" && request.method === "POST") {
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
    if (auth.authMethod === "session" && !isSameOriginMutation(request, url)) {
      return jsonResponse({ error: "forbidden_origin" }, 403);
    }

    const body = await parseJsonBody(request);
    const parsed = validateAndNormalizeCommand(body);
    if (parsed.error) return jsonResponse(parsed, 400);

    const stub = getUserControlStub(env, auth.userId);
    if (!stub) return jsonResponse({ error: "relay_not_configured" }, 503);

    const res = await stub.fetch(
      new Request("https://ai-ctrl.internal/_ai-ctrl/command", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed.cmd),
      })
    );
    const data = await res.json().catch(() => ({ ok: false }));
    return jsonResponse(
      {
        ...data,
        command: parsed.cmd,
        ...(data.delivered_clients === 0
          ? { hint: "目前沒有已連線的 /m/ 播放分頁；請先在已登入 HoloDocchi 的瀏覽器打開 https://holodocchi.com/m/。" }
          : {}),
      },
      res.status
    );
  }

  return jsonResponse({ error: "not_found" }, 404);
}
