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
  "navigate",
]);

function sanitizeInternalNavigateUrl(raw, requestOrigin) {
  const s = String(raw || "").trim();
  if (!s || s.length > 2048 || /[\r\n\t\\]/.test(s)) {
    return { error: "invalid_url", hint: "只允許站內相對路徑（例如 /viewer/?streams=...）或 https://holodocchi.com 同源網址。" };
  }
  const allowedOrigins = new Set(["https://holodocchi.com", "https://www.holodocchi.com"]);
  if (requestOrigin) allowedOrigins.add(requestOrigin);

  if (s.startsWith("/")) {
    if (s.startsWith("//")) {
      return { error: "external_url_forbidden", hint: "安全限制：不允許 protocol-relative（//）或外部網址，只允許站內路徑。" };
    }
    try {
      const parsed = new URL(s, "https://holodocchi.com");
      if (parsed.origin !== "https://holodocchi.com") {
        return { error: "external_url_forbidden", hint: "安全限制：只允許導向 holodocchi.com 站內路徑。" };
      }
      return { path: `${parsed.pathname}${parsed.search}${parsed.hash}` };
    } catch {
      return { error: "invalid_url" };
    }
  }

  // Full URL: strictly enforce allowed same-origin HTTPS
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== "https:" && parsed.origin !== requestOrigin) {
      return { error: "external_url_forbidden", hint: "安全限制：只允許導向 holodocchi.com 站內同源網址，拒絕外部或非安全協定連結。" };
    }
    if (!allowedOrigins.has(parsed.origin)) {
      return { error: "external_url_forbidden", hint: "安全限制：只允許導向 holodocchi.com 站內同源網址，拒絕外部網域。" };
    }
    return { path: `${parsed.pathname}${parsed.search}${parsed.hash}` };
  } catch {
    return { error: "invalid_url", hint: "網址格式不合法，請使用站內路徑如 /viewer/?streams=... 或 /m/。" };
  }
}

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

function validateAndNormalizeCommand(body, requestOrigin) {
  if (!body || typeof body !== "object") return { error: "invalid_json" };
  const action = String(body.action || "").trim().toLowerCase();
  if (!ALLOWED_ACTIONS.has(action)) {
    return {
      error: "invalid_action",
      allowed_actions: Array.from(ALLOWED_ACTIONS),
    };
  }

  const cmd = { command_id: makeCommandId(), action, issued_at: Date.now() };

  if (action === "navigate") {
    const checked = sanitizeInternalNavigateUrl(body.url ?? body.path, requestOrigin);
    if (checked.error) return checked;
    cmd.url = checked.path;
  } else if (action === "seek") {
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

const ALLOWED_VIEWER_ACTIONS = new Set([
  "navigate",
  "open_streams",
  "set_main",
  "set_volume",
  "adjust_volume",
  "set_muted",
  "listen_only",
  "mix_audio",
  "set_master_volume",
  "play_all",
  "pause_all",
  "resume_carousel",
  "set_carousel",
  "set_layout",
  "set_immersive",
  "set_ptt_font_size",
  "set_subtitle",
  "seek",
  "set_sidebar",
  "reload_stream",
]);

const GRID24_PRESET_IDS = new Set([
  "auto",
  "focus-2",
  "focus-4",
  "stage-strip",
  "dual-chat",
  "twin-4",
  "grid-5-center",
  "equal-full",
]);
const ALLOWED_VIEWER_LAYOUTS = new Set(["primary", "equal", "stack", "focus", "grid24", ...GRID24_PRESET_IDS]);
const ALLOWED_SIDEBAR_PANELS = new Set(["hidden", "ptt", "youtube", "music", "transcript"]);

function normalizeViewerTarget(obj) {
  const out = {};
  if (obj.video_id && VIDEO_ID_RE.test(String(obj.video_id).trim())) {
    out.video_id = String(obj.video_id).trim();
  }
  if (obj.member !== undefined && obj.member !== null && String(obj.member).trim()) {
    out.member = String(obj.member).trim().slice(0, 60);
  }
  if (obj.index !== undefined && obj.index !== null && Number.isInteger(Number(obj.index)) && Number(obj.index) >= 0) {
    out.index = Number(obj.index);
  }
  return out;
}

function hasViewerTarget(t) {
  return Boolean(t.video_id || t.member || t.index !== undefined);
}

function validateAndNormalizeViewerCommand(body, requestOrigin) {
  if (!body || typeof body !== "object") return { error: "invalid_json" };
  const action = String(body.action || "").trim().toLowerCase();
  if (!ALLOWED_VIEWER_ACTIONS.has(action)) {
    return { error: "invalid_action", allowed_actions: Array.from(ALLOWED_VIEWER_ACTIONS) };
  }
  const cmd = { command_id: makeCommandId(), action, issued_at: Date.now() };
  const target = normalizeViewerTarget(body);

  if (action === "navigate") {
    const checked = sanitizeInternalNavigateUrl(body.url ?? body.path, requestOrigin);
    if (checked.error) return checked;
    cmd.url = checked.path;
  } else if (action === "open_streams") {
    const rawList = Array.isArray(body.video_ids)
      ? body.video_ids
      : body.video_id
        ? [body.video_id]
        : [];
    const vids = [...new Set(rawList.map((x) => String(x || "").trim()).filter((x) => VIDEO_ID_RE.test(x)))].slice(0, 24);
    if (vids.length === 0) {
      return { error: "invalid_video_ids", hint: "請提供 1–24 支有效的 11 碼 YouTube video_ids（或單支 video_id）。" };
    }
    cmd.video_ids = vids;
    const rawDay = String(body.day || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDay)) cmd.day = rawDay;
    const qs = new URLSearchParams();
    if (vids.length === 1) qs.set("stream", vids[0]);
    else qs.set("streams", vids.join(","));
    if (cmd.day) qs.set("day", cmd.day);
    cmd.viewer_url = `https://holodocchi.com/viewer/?${qs.toString()}`;
  } else if (action === "set_main") {
    if (!hasViewerTarget(target)) return { error: "missing_target", hint: "請提供 member、video_id 或 index。" };
    Object.assign(cmd, target);
    cmd.follow_audio = body.follow_audio !== false;
    cmd.pin = body.pin !== false;
  } else if (action === "set_volume") {
    if (!hasViewerTarget(target)) return { error: "missing_target", hint: "請提供 member、video_id 或 index。" };
    const vol = Number(body.volume);
    if (!Number.isFinite(vol) || vol < 0 || vol > 100) return { error: "invalid_volume", hint: "volume 必須為 0–100。" };
    Object.assign(cmd, target);
    cmd.volume = Math.round(vol);
    if (typeof body.unmute === "boolean") cmd.unmute = body.unmute;
  } else if (action === "adjust_volume") {
    if (!hasViewerTarget(target)) return { error: "missing_target", hint: "請提供 member、video_id 或 index。" };
    const delta = Number(body.delta ?? body.delta_volume);
    if (!Number.isFinite(delta) || Math.abs(delta) > 100 || delta === 0) {
      return { error: "invalid_delta", hint: "請提供 -100 到 +100 的非零 delta（例如 -30 或 +20）。" };
    }
    Object.assign(cmd, target);
    cmd.delta = Math.round(delta);
  } else if (action === "set_muted") {
    if (!hasViewerTarget(target)) return { error: "missing_target", hint: "請提供 member、video_id 或 index。" };
    if (typeof body.muted !== "boolean") return { error: "invalid_muted", hint: "muted 必須為 true 或 false。" };
    Object.assign(cmd, target);
    cmd.muted = body.muted;
  } else if (action === "listen_only") {
    if (!hasViewerTarget(target)) return { error: "missing_target", hint: "請提供 member、video_id 或 index。" };
    Object.assign(cmd, target);
  } else if (action === "reload_stream") {
    if (hasViewerTarget(target)) {
      Object.assign(cmd, target);
    } else {
      cmd.all = true;
    }
    if (body.all === true) cmd.all = true;
  } else if (action === "mix_audio") {
    if (body.default_volume !== undefined && body.default_volume !== null) {
      const dv = Number(body.default_volume);
      if (!Number.isFinite(dv) || dv < 0 || dv > 100) return { error: "invalid_default_volume" };
      cmd.default_volume = Math.round(dv);
    } else {
      cmd.default_volume = 35;
    }
    if (body.master_volume !== undefined && body.master_volume !== null) {
      const mv = Number(body.master_volume);
      if (!Number.isFinite(mv) || mv < 0 || mv > 100) return { error: "invalid_master_volume" };
      cmd.master_volume = Math.round(mv);
    }
    const rawOverrides = Array.isArray(body.overrides) ? body.overrides.slice(0, 32) : [];
    cmd.overrides = [];
    for (const ov of rawOverrides) {
      if (!ov || typeof ov !== "object") continue;
      const ovTarget = normalizeViewerTarget(ov);
      if (!hasViewerTarget(ovTarget)) continue;
      const entry = { ...ovTarget };
      if (ov.volume !== undefined && ov.volume !== null) {
        const v = Number(ov.volume);
        if (Number.isFinite(v) && v >= 0 && v <= 100) entry.volume = Math.round(v);
      }
      if (typeof ov.muted === "boolean") entry.muted = ov.muted;
      cmd.overrides.push(entry);
    }
  } else if (action === "set_master_volume") {
    const vol = Number(body.volume);
    if (!Number.isFinite(vol) || vol < 0 || vol > 100) return { error: "invalid_volume", hint: "volume 必須為 0–100。" };
    cmd.volume = Math.round(vol);
  } else if (action === "resume_carousel") {
    if (hasViewerTarget(target)) Object.assign(cmd, target);
  } else if (action === "set_carousel") {
    if (typeof body.enabled === "boolean") cmd.enabled = body.enabled;
    if (body.interval_seconds !== undefined && body.interval_seconds !== null) {
      const iv = Number(body.interval_seconds);
      if (!Number.isFinite(iv) || iv < 10 || iv > 60) {
        return { error: "invalid_interval_seconds", hint: "interval_seconds 必須為 10–60。" };
      }
      cmd.interval_seconds = Math.round(iv);
    }
    if (cmd.enabled === undefined && cmd.interval_seconds === undefined) {
      return { error: "missing_carousel_params", hint: "請提供 enabled (true/false) 或 interval_seconds (10–60)。" };
    }
  } else if (action === "set_layout") {
    const rawLay = String(body.layout || "").trim().toLowerCase();
    const lay = rawLay.startsWith("grid24:") ? rawLay.slice(7) : rawLay;
    if (!ALLOWED_VIEWER_LAYOUTS.has(lay)) {
      return { error: "invalid_layout", allowed_layouts: Array.from(ALLOWED_VIEWER_LAYOUTS) };
    }
    cmd.layout = lay;
    const rawMembers = Array.isArray(body.members)
      ? body.members
      : Array.isArray(body.video_ids)
        ? body.video_ids
        : null;
    if (rawMembers && rawMembers.length > 0) {
      cmd.members = rawMembers
        .map((m) => String(m || "").trim().slice(0, 60))
        .filter(Boolean)
        .slice(0, 24);
    }
  } else if (action === "set_immersive") {
    if (typeof body.enabled !== "boolean") return { error: "invalid_enabled", hint: "enabled 必須為 true 或 false。" };
    cmd.enabled = body.enabled;
  } else if (action === "set_ptt_font_size") {
    const sz = Number(body.size ?? body.font_size);
    if (!Number.isFinite(sz) || sz < 12 || sz > 26) {
      return { error: "invalid_size", hint: "size 必須為 12–26（px）。" };
    }
    cmd.size = Math.round(sz);
  } else if (action === "set_subtitle") {
    if (typeof body.enabled !== "boolean") return { error: "invalid_enabled", hint: "enabled 必須為 true 或 false。" };
    cmd.enabled = body.enabled;
  } else if (action === "seek") {
    const sec = Number(body.seconds ?? body.position);
    if (!Number.isFinite(sec) || sec < 0 || sec > MAX_VIDEO_SECONDS) return { error: "invalid_seconds" };
    if (hasViewerTarget(target)) Object.assign(cmd, target);
    cmd.seconds = round1(sec);
    if (typeof body.sync_all === "boolean") cmd.sync_all = body.sync_all;
    if (typeof body.autoplay === "boolean") cmd.autoplay = body.autoplay;
  } else if (action === "set_sidebar") {
    const panel = String(body.panel || "").trim().toLowerCase();
    if (!ALLOWED_SIDEBAR_PANELS.has(panel)) {
      return { error: "invalid_panel", allowed_panels: Array.from(ALLOWED_SIDEBAR_PANELS) };
    }
    cmd.panel = panel;
  }

  return { cmd };
}

export async function handleAiPlayerApiRoute(request, env, url) {
  const isNavigate = url.pathname === "/ai/v1/navigate" || url.pathname === "/ai/v1/navigate/";
  const isPlayer = url.pathname.startsWith("/ai/v1/player/");
  const isViewer = url.pathname.startsWith("/ai/v1/viewer/");
  const isSite = url.pathname.startsWith("/ai/v1/site/");
  if (!isNavigate && !isPlayer && !isViewer && !isSite) return null;
  const channel = isNavigate ? "any" : isViewer ? "viewer" : isSite ? "site" : "player";
  const prefix = isViewer ? "/ai/v1/viewer/" : isSite ? "/ai/v1/site/" : "/ai/v1/player/";
  const pageHintUrl = isViewer ? "https://holodocchi.com/viewer/" : isSite ? "https://holodocchi.com/" : "https://holodocchi.com/m/";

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

  // 0. Unified cross-channel navigate endpoint (POST /ai/v1/navigate)
  if (isNavigate) {
    if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, { allow: "POST, OPTIONS" });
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
    const checked = sanitizeInternalNavigateUrl(body?.url ?? body?.path, url.origin);
    if (checked.error) return jsonResponse(checked, 400);

    const cmd = { command_id: makeCommandId(), action: "navigate", url: checked.path, issued_at: Date.now() };
    const stub = getUserControlStub(env, auth.userId);
    if (!stub) return jsonResponse({ error: "relay_not_configured" }, 503);

    const res = await stub.fetch(
      new Request("https://ai-ctrl.internal/_ai-ctrl/command?channel=any", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(cmd),
      })
    );
    const data = await res.json().catch(() => ({ ok: false }));
    if (!data.delivered_clients) {
      return jsonResponse(
        {
          ok: false,
          error: "no_connected_client",
          delivered_clients: 0,
          target_url: `https://holodocchi.com${checked.path}`,
          hint: "目前沒有任何已連線的 HoloDocchi 分頁（/m/ 或 /viewer/）；請先請使用者在已登入狀態下開啟 https://holodocchi.com/m/ 或 https://holodocchi.com/viewer/。",
        },
        409
      );
    }
    return jsonResponse({
      ok: true,
      delivered_clients: data.delivered_clients,
      delivered_channel: data.delivered_channel || null,
      target_url: `https://holodocchi.com${checked.path}`,
      command: cmd,
      next_step: checked.path.startsWith("/viewer")
        ? "目標頁面載入後會自動連線 viewer 通道，請稍候 1–2 秒呼叫 GET /ai/v1/viewer/state 確認 connected_clients >= 1。"
        : checked.path.startsWith("/m")
          ? "目標頁面載入後會自動連線 player 通道，請稍候 1–2 秒呼叫 GET /ai/v1/player/state 確認 connected_clients >= 1。"
          : "分頁已開始導向指定站內頁面。",
    });
  }

  // 1. WebSocket connection from logged-in /m/ or /viewer/ browser tab
  if (url.pathname === `${prefix}ws`) {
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
    headers.set("x-ai-ctrl-channel", channel);
    const caps = String(url.searchParams.get("caps") || "").trim().slice(0, 120);
    const clientVer = String(url.searchParams.get("v") || "").trim().slice(0, 32);
    const qs = new URLSearchParams({ channel });
    if (caps) qs.set("caps", caps);
    if (clientVer) qs.set("v", clientVer);
    return stub.fetch(new Request(`https://ai-ctrl.internal/_ai-ctrl/ws?${qs.toString()}`, { method: "GET", headers }));
  }

  // 2. Read current state
  if (url.pathname === `${prefix}state` && request.method === "GET") {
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
    const res = await stub.fetch(new Request(`https://ai-ctrl.internal/_ai-ctrl/state?channel=${channel}`, { method: "GET" }));
    const data = await res.json().catch(() => ({ ok: false }));
    return jsonResponse(data, res.status);
  }

  // 3. Dispatch remote command
  if (url.pathname === `${prefix}command` && request.method === "POST") {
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
    const parsed = isViewer
      ? validateAndNormalizeViewerCommand(body, url.origin)
      : validateAndNormalizeCommand(body, url.origin);
    if (parsed.error) return jsonResponse(parsed, 400);

    const stub = getUserControlStub(env, auth.userId);
    if (!stub) return jsonResponse({ error: "relay_not_configured" }, 503);

    const res = await stub.fetch(
      new Request(`https://ai-ctrl.internal/_ai-ctrl/command?channel=${channel}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(parsed.cmd),
      })
    );
    const data = await res.json().catch(() => ({ ok: false }));
    if (parsed.cmd.action === "navigate" && !data.delivered_clients) {
      return jsonResponse(
        {
          ok: false,
          error: "no_connected_client",
          delivered_clients: 0,
          command: parsed.cmd,
          hint: `目前沒有已連線的 ${isViewer ? "/viewer/" : "/m/"} 分頁；請先請使用者在已登入狀態下開啟 ${pageHintUrl}，或改用 POST /ai/v1/navigate 自動偵測任一已連線分頁。`,
        },
        409
      );
    }
    return jsonResponse(
      {
        ...data,
        command: parsed.cmd,
        ...(data.delivered_clients === 0
          ? { hint: `目前沒有已連線的播放分頁；請先在已登入 HoloDocchi 的瀏覽器打開 ${pageHintUrl}。` }
          : {}),
      },
      res.status
    );
  }

  return jsonResponse({ error: "not_found" }, 404);
}
