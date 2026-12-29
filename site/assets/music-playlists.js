/* HoloDocchi Music — Custom Playlists, Cut-Point Fine-Tuning & PlaybackDriver Module
 *
 * Componentized Architecture:
 * - Component 1 (`SegmentCatalog` Calibration Helper): `parseFlexibleTimeInput`, `evaluateCalibrationClient`.
 * - Component 2 (`PlaylistEngine` & `PlaybackDriver`):
 *     - `LocalDriver` (MVP active): independent sequential/loop playback with per-item custom cut-points.
 *     - `SyncDriver` (Phase 2 pre-built seam): deterministic unified timeline `(now - epoch) % totalDuration`
 *       + remote WebSocket state hook (`applyRemoteSyncState`), ready for 24H marathon & DJ radio channels.
 * - Component 4 (`VoiceAdapter` seam): Discord identity binding UI (`/auth/discord/start?mode=link`) & `voice_source`.
 *
 * Security & Hygiene Invariants:
 * - Strictly CSP-compliant (safe DOM APIs only, no dynamic HTML injection, zero inline style attributes).
 */
(function (root) {
  "use strict";

  const CALIBRATION_MAX_DELTA_SEC = 15;
  const CALIBRATION_MIN_DURATION_SEC = 15;
  const CALIBRATION_MAX_DURATION_SEC = 1200;
  const DEFAULT_OPEN_DURATION_SEC = 240;

  /* ---------------- Pure Core (Exported for Node Unit Tests) ---------------- */

  function roundTenth(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 10) / 10;
  }

  function formatTimeCode(totalSeconds) {
    if (totalSeconds === null || totalSeconds === undefined || !Number.isFinite(Number(totalSeconds))) {
      return "";
    }
    const clamped = Math.max(0, roundTenth(Number(totalSeconds)));
    const whole = Math.floor(clamped);
    const tenths = Math.round((clamped - whole) * 10);
    const hrs = Math.floor(whole / 3600);
    const mins = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    const mm = String(mins).padStart(2, "0");
    const ss = String(secs).padStart(2, "0");
    const frac = tenths > 0 ? `.${tenths}` : "";
    return hrs > 0 ? `${hrs}:${mm}:${ss}${frac}` : `${mm}:${ss}${frac}`;
  }

  function parseFlexibleTimeInput(raw) {
    if (raw === null || raw === undefined) return null;
    const str = String(raw).trim();
    if (!str) return null;
    if (/^\d+(?:\.\d+)?$/.test(str)) {
      const val = parseFloat(str);
      return Number.isFinite(val) && val >= 0 ? roundTenth(val) : null;
    }
    const parts = str.split(":").map((p) => p.trim());
    if (parts.length === 2) {
      if (!/^\d+$/.test(parts[0]) || !/^\d+(?:\.\d+)?$/.test(parts[1])) return null;
      const m = parseInt(parts[0], 10);
      const s = parseFloat(parts[1]);
      if (!Number.isFinite(s) || s >= 60) return null;
      return roundTenth(m * 60 + s);
    }
    if (parts.length === 3) {
      if (!/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1]) || !/^\d+(?:\.\d+)?$/.test(parts[2])) return null;
      const h = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      const s = parseFloat(parts[2]);
      if (m >= 60 || !Number.isFinite(s) || s >= 60) return null;
      return roundTenth(h * 3600 + m * 60 + s);
    }
    return null;
  }

  function resolvePlaylistItemWindow(item) {
    if (!item) {
      return {
        baseStart: 0,
        baseEnd: null,
        effectiveStart: 0,
        effectiveEnd: null,
        isCustomStart: false,
        isCustomEnd: false,
        durationSeconds: DEFAULT_OPEN_DURATION_SEC,
      };
    }
    const baseStart = Math.max(0, roundTenth(Number(item.base_start_seconds ?? item.start_seconds ?? 0)));
    const rawBaseEnd = item.base_end_seconds !== undefined ? item.base_end_seconds : item.end_seconds;
    const baseEnd =
      rawBaseEnd !== null && rawBaseEnd !== undefined && Number.isFinite(Number(rawBaseEnd))
        ? Math.max(roundTenth(baseStart + 0.1), roundTenth(Number(rawBaseEnd)))
        : null;

    const isCustomStart =
      item.custom_start_seconds !== null &&
      item.custom_start_seconds !== undefined &&
      Number.isFinite(Number(item.custom_start_seconds));
    const isCustomEnd =
      item.custom_end_seconds !== null &&
      item.custom_end_seconds !== undefined &&
      Number.isFinite(Number(item.custom_end_seconds));

    const effectiveStart = isCustomStart ? Math.max(0, roundTenth(Number(item.custom_start_seconds))) : baseStart;
    let effectiveEnd = isCustomEnd ? roundTenth(Number(item.custom_end_seconds)) : baseEnd;
    if (effectiveEnd !== null && effectiveEnd <= effectiveStart) {
      effectiveEnd = baseEnd !== null && baseEnd > effectiveStart ? baseEnd : null;
    }
    const durationSeconds =
      effectiveEnd !== null && effectiveEnd > effectiveStart
        ? roundTenth(effectiveEnd - effectiveStart)
        : DEFAULT_OPEN_DURATION_SEC;

    return {
      baseStart,
      baseEnd,
      effectiveStart,
      effectiveEnd,
      isCustomStart,
      isCustomEnd,
      durationSeconds,
    };
  }

  function evaluateCalibrationClient(baseStart, baseEnd, customStart, customEnd) {
    const hasStart = customStart !== null && customStart !== undefined;
    const hasEnd = customEnd !== null && customEnd !== undefined;
    if (!hasStart && !hasEnd) return { eligible: false, action: "clear" };

    const effStart = hasStart ? customStart : baseStart;
    const effEnd = hasEnd ? customEnd : baseEnd;
    if (effEnd !== null && effEnd !== undefined && effEnd <= effStart) {
      return { eligible: false, action: "invalid" };
    }

    const startOk = hasStart && Math.abs(customStart - baseStart) <= CALIBRATION_MAX_DELTA_SEC;
    let endOk = false;
    if (hasEnd) {
      if (baseEnd !== null && baseEnd !== undefined) {
        endOk = Math.abs(customEnd - baseEnd) <= CALIBRATION_MAX_DELTA_SEC;
      } else {
        const dur = customEnd - effStart;
        endOk = dur >= CALIBRATION_MIN_DURATION_SEC && dur <= CALIBRATION_MAX_DURATION_SEC;
      }
    }
    return {
      eligible: Boolean(startOk || endOk),
      action: startOk || endOk ? "record" : "personal_only",
    };
  }

  function computePlaylistTimeline(items) {
    const segments = [];
    let cursorOffset = 0;
    for (let i = 0; i < (items || []).length; i++) {
      const item = items[i];
      const win = resolvePlaylistItemWindow(item);
      const startOffset = cursorOffset;
      const endOffset = cursorOffset + win.durationSeconds;
      segments.push({
        index: i,
        item,
        window: win,
        offsetStartSec: startOffset,
        offsetEndSec: endOffset,
        durationSeconds: win.durationSeconds,
      });
      cursorOffset = endOffset;
    }
    return {
      totalDurationSeconds: cursorOffset,
      segments,
    };
  }

  /**
   * Phase 2 SyncChannel seam: deterministic 24H / marathon position resolver.
   * Given `epochStartSec` and `nowSec`, returns exact `{ index, item, seekSeconds, driftToleranceSec }`.
   */
  function resolveSyncPosition(timeline, epochStartSec, nowSec) {
    if (!timeline || !Array.isArray(timeline.segments) || timeline.segments.length === 0 || timeline.totalDurationSeconds <= 0) {
      return null;
    }
    const total = timeline.totalDurationSeconds;
    const rawElapsed = Math.floor(Number(nowSec) - Number(epochStartSec));
    const cyclePos = ((rawElapsed % total) + total) % total;

    for (const seg of timeline.segments) {
      if (cyclePos >= seg.offsetStartSec && cyclePos < seg.offsetEndSec) {
        const withinTrack = cyclePos - seg.offsetStartSec;
        return {
          index: seg.index,
          item: seg.item,
          seekSeconds: seg.window.effectiveStart + withinTrack,
          cycleOffsetSeconds: cyclePos,
        };
      }
    }
    const last = timeline.segments[timeline.segments.length - 1];
    return {
      index: last.index,
      item: last.item,
      seekSeconds: last.window.effectiveStart,
      cycleOffsetSeconds: cyclePos,
    };
  }

  /**
   * PlaybackDriver abstraction (`local` active in MVP; `sync` ready for Phase 2 SyncChannel).
   */
  function createPlaybackDriver(driverType, config) {
    const cfg = config || {};
    const items = Array.isArray(cfg.items) ? cfg.items.slice() : [];
    const timeline = computePlaylistTimeline(items);
    let cursor = Math.max(0, Math.min(items.length - 1, Number(cfg.startIndex || 0)));
    let epochStartSec = Number(cfg.epochStartSec || Math.floor(Date.now() / 1000));
    let remoteOverride = null;

    return {
      type: driverType === "sync" ? "sync" : "local",
      getItems() {
        return items;
      },
      getTimeline() {
        return timeline;
      },
      getCursor() {
        return cursor;
      },
      getCurrentItem() {
        return items[cursor] || null;
      },
      getCurrentOverride() {
        const item = items[cursor];
        if (!item) return null;
        const win = resolvePlaylistItemWindow(item);
        return {
          precise: driverType === "local" && (item.precise ?? (win.isCustomStart || win.isCustomEnd)),
          customStartSeconds: win.isCustomStart ? win.effectiveStart : null,
          customEndSeconds: win.isCustomEnd ? win.effectiveEnd : null,
          effectiveStartSeconds: win.effectiveStart,
          effectiveEndSeconds: win.effectiveEnd,
        };
      },
      selectIndex(nextIdx) {
        if (nextIdx < 0 || nextIdx >= items.length) return null;
        cursor = nextIdx;
        return items[cursor];
      },
      next() {
        if (driverType === "sync") {
          const nowSec = typeof cfg.getNowSec === "function" ? cfg.getNowSec() : Date.now() / 1000;
          const pos = remoteOverride || resolveSyncPosition(timeline, epochStartSec, nowSec);
          if (!pos) return { action: "stop", reason: "playlist_completed" };
          cursor = pos.index;
          return { action: "play", index: cursor, item: pos.item, seekSeconds: pos.seekSeconds };
        }
        if (cursor + 1 < items.length) {
          cursor += 1;
          const it = items[cursor];
          const win = resolvePlaylistItemWindow(it);
          return { action: "play", index: cursor, item: it, seekSeconds: win.effectiveStart };
        }
        if (cfg.loop && items.length > 0) {
          cursor = 0;
          const it = items[0];
          const win = resolvePlaylistItemWindow(it);
          return { action: "play", index: 0, item: it, seekSeconds: win.effectiveStart };
        }
        return { action: "stop", reason: "playlist_completed" };
      },
      prev() {
        if (items.length === 0) return null;
        if (cursor > 0) cursor -= 1;
        const it = items[cursor];
        const win = resolvePlaylistItemWindow(it);
        return { action: "play", index: cursor, item: it, seekSeconds: win.effectiveStart };
      },
      applyRemoteSyncState(payload) {
        if (!payload || typeof payload !== "object") return;
        if (Number.isFinite(payload.epochStartSec)) epochStartSec = Number(payload.epochStartSec);
        if (Number.isInteger(payload.index) && items[payload.index]) {
          cursor = payload.index;
          remoteOverride = {
            index: cursor,
            item: items[cursor],
            seekSeconds: Number(payload.seekSeconds ?? resolvePlaylistItemWindow(items[cursor]).effectiveStart),
          };
        }
      },
    };
  }

  const PLAYLIST_CORE_API = {
    CALIBRATION_MAX_DELTA_SEC,
    CALIBRATION_MIN_DURATION_SEC,
    CALIBRATION_MAX_DURATION_SEC,
    formatTimeCode,
    parseFlexibleTimeInput,
    resolvePlaylistItemWindow,
    evaluateCalibrationClient,
    computePlaylistTimeline,
    resolveSyncPosition,
    createPlaybackDriver,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = PLAYLIST_CORE_API;
    return;
  }
  root.__HOLODOCCHI_MUSIC_PLAYLIST_CORE__ = PLAYLIST_CORE_API;

  /* ---------------- Browser UI & API Integration ---------------- */

  const $ = (id) => document.getElementById(id);
  const I18N = () => root.HoloDocchiMusicI18n || { t: (k) => k };
  const T = (key, vars) => I18N().t(key, vars);

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function svgIcon(paths, cls, viewBox = "0 0 20 20") {
    const NS = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", viewBox);
    s.setAttribute("aria-hidden", "true");
    if (cls) s.setAttribute("class", cls);
    for (const spec of paths) {
      const p = document.createElementNS(NS, spec.tag || "path");
      for (const [k, v] of Object.entries(spec)) {
        if (k !== "tag") p.setAttribute(k, String(v));
      }
      s.appendChild(p);
    }
    return s;
  }

  const uiState = {
    musicApp: null,
    myPlaylists: [],
    playlistsLoaded: false,
    publicPlaylists: [],
    publicPlaylistsLoaded: false,
    discordConfigured: false,
    identities: [],
    identitiesLoaded: false,
    editingPlaylist: null, // { playlist, items }
    openTrimItemId: null,
    pendingTrackForModal: null,
    authMenuOpen: false,
  };

  async function apiFetch(path, options) {
    const opts = options || {};
    const headers = { ...(opts.headers || {}) };
    if (opts.json !== undefined) {
      headers["content-type"] = "application/json";
    }
    const res = await fetch(path, {
      method: opts.method || "GET",
      credentials: "same-origin",
      headers,
      body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  }

  function notify(msg, durationMs) {
    if (uiState.musicApp && typeof uiState.musicApp.showToast === "function") {
      uiState.musicApp.showToast(msg, durationMs);
    }
  }

  function isDiscordEnabled() {
    if (uiState.discordConfigured) return true;
    try {
      return Boolean(root.HoloUser && typeof root.HoloUser.getState === "function" && root.HoloUser.getState().discord_configured);
    } catch {
      return false;
    }
  }

  function isAuthenticated() {
    return Boolean(root.HoloUser && root.HoloUser.getState().authenticated);
  }

  function currentNextUrl() {
    return `${location.pathname || "/m"}${location.search || ""}`;
  }

  async function loadMyPlaylists(force) {
    if (!isAuthenticated()) {
      uiState.myPlaylists = [];
      uiState.playlistsLoaded = true;
      updatePlaylistCountsUI();
      return [];
    }
    if (uiState.playlistsLoaded && !force) return uiState.myPlaylists;
    const { ok, data } = await apiFetch("/api/user/playlists");
    if (ok && data && Array.isArray(data.playlists)) {
      uiState.myPlaylists = data.playlists;
      uiState.playlistsLoaded = true;
      if (typeof data.discord_configured === "boolean") {
        uiState.discordConfigured = data.discord_configured;
      }
    }
    updatePlaylistCountsUI();
    return uiState.myPlaylists;
  }

  async function loadPublicPlaylists(force) {
    if (uiState.publicPlaylistsLoaded && !force) return uiState.publicPlaylists;
    const { ok, data } = await apiFetch("/api/user/playlists?discover=public");
    if (ok && data && Array.isArray(data.playlists)) {
      uiState.publicPlaylists = data.playlists;
      uiState.publicPlaylistsLoaded = true;
    }
    return uiState.publicPlaylists;
  }

  function renderPublicPlaylistsSection(panel) {
    const others = (uiState.publicPlaylists || []).filter(
      (p) => !uiState.myPlaylists.some((m) => m.id === p.id)
    );
    if (others.length === 0) return;
    const sec = el("div", "mz-pl-public-section");
    sec.appendChild(el("h3", "mz-pl-toolbar-title", T("plDiscoverPublicTitle")));
    const grid = el("div", "mz-pl-grid");
    for (const pl of others) {
      const card = el("article", "mz-pl-card");
      const cover = el("div", "mz-pl-cover-wrap");
      if (pl.cover_video_id) {
        const img = el("img", "mz-pl-cover-img");
        const vidEnc = encodeURIComponent(pl.cover_video_id);
        img.src = `https://i.ytimg.com/vi/${vidEnc}/hq720.jpg`;
        img.alt = pl.title;
        img.loading = "lazy";
        img.decoding = "async";
        const fb = () => {
          if (img.dataset.thumbFallback === "1") return;
          img.dataset.thumbFallback = "1";
          img.src = `https://i.ytimg.com/vi/${vidEnc}/mqdefault.jpg`;
        };
        img.addEventListener("error", fb);
        img.addEventListener("load", () => {
          if (img.naturalWidth > 0 && img.naturalWidth <= 120) fb();
        });
        cover.appendChild(img);
      } else {
        cover.appendChild(el("div", "mz-pl-cover-empty", "♪"));
      }
      cover.appendChild(
        el(
          "span",
          "mz-pl-count-badge",
          T("plItemCountDur", {
            count: pl.item_count,
            duration: formatTimeCode(pl.total_duration_seconds || 0),
          })
        )
      );
      cover.onclick = () => openPlaylistById(pl.id, true);

      const body = el("div", "mz-pl-card-body");
      const titleEl = el("h3", "mz-pl-card-title", pl.title);
      titleEl.onclick = () => openPlaylistEditor(pl.id, false);
      body.appendChild(titleEl);
      if (pl.owner_name) {
        body.appendChild(el("p", "mz-pl-card-desc", `by ${pl.owner_name}`));
      }
      const act = el("div", "mz-pl-card-actions");
      const playBtn = el("button", "mz-btn mz-btn-primary mz-btn-sm", `▶ ${T("plPlayBtn")}`);
      playBtn.type = "button";
      playBtn.onclick = () => openPlaylistById(pl.id, true);
      const viewBtn = el("button", "mz-btn mz-btn-sm", "檢視曲目");
      viewBtn.type = "button";
      viewBtn.onclick = () => openPlaylistEditor(pl.id, false);
      act.append(playBtn, viewBtn);
      body.appendChild(act);
      card.append(cover, body);
      grid.appendChild(card);
    }
    sec.appendChild(grid);
    panel.appendChild(sec);
  }

  async function loadIdentities() {
    if (!isAuthenticated()) {
      uiState.identities = [];
      uiState.identitiesLoaded = false;
      return;
    }
    const { ok, data } = await apiFetch("/api/user/identities");
    if (ok && data) {
      uiState.googleConfigured = Boolean(data.google_configured);
      uiState.discordConfigured = Boolean(data.discord_configured);
      uiState.identities = Array.isArray(data.identities) ? data.identities : [];
      uiState.identitiesLoaded = true;
    }
  }

  function updatePlaylistCountsUI() {
    const cntEl = $("mzTabPlaylistsCount");
    const count = isAuthenticated() ? uiState.myPlaylists.length : null;
    if (cntEl) {
      cntEl.textContent = count !== null ? String(count) : "—";
    }
    document.querySelectorAll(".mz-dock-playlists-count").forEach((el) => {
      if (count !== null && count > 0) {
        el.textContent = String(count);
        el.hidden = false;
      } else {
        el.textContent = "";
        el.hidden = true;
      }
    });
  }

  /* ---------------- Topbar Auth & Quick Playlists Button ---------------- */

  function resolveActiveOshiMascot() {
    const engine = root.HoloOshiEngine;
    if (!engine || typeof engine.loadState !== "function" || typeof engine.getMember !== "function") {
      return null;
    }
    const key = engine.loadState().primaryOshi;
    if (!key || key === "none") return null;
    const member = engine.getMember(key);
    if (!member || typeof engine.createIconElement !== "function") return null;
    return {
      key,
      name: member.name_zh || member.name_jp || key,
      el: () => {
        const m = engine.createIconElement(key, { size: 24, usePixelAsset: true });
        m.classList.add("hv-user-mascot");
        return m;
      },
    };
  }

  let oshiAuthBound = false;
  function ensureOshiAuthListener() {
    if (oshiAuthBound || typeof window === "undefined") return;
    oshiAuthBound = true;
    window.addEventListener("holodocchi:oshi-ready", () => renderTopbarAuth());
    window.addEventListener("holodocchi:oshi-change", () => renderTopbarAuth());
  }

  function renderTopbarAuth() {
    ensureOshiAuthListener();
    const host = $("mzUserAuthSlot");
    if (!host) return;
    host.replaceChildren();

    const uState = root.HoloUser ? root.HoloUser.getState() : { loaded: true, authenticated: false, user: null };
    if (!uState.loaded) return;
    const oshi = resolveActiveOshiMascot();

    if (!uState.authenticated) {
      const meGuestLink = el("a", oshi ? "mz-auth-btn mz-auth-avatar-only has-oshi" : "mz-auth-btn mz-auth-avatar-only");
      meGuestLink.href = "/me/";
      const guestTitle = oshi ? `我的主推：${oshi.name}（前往個人專區）` : "我的觀看儀表板";
      meGuestLink.title = guestTitle;
      meGuestLink.setAttribute("aria-label", guestTitle);
      if (oshi) {
        meGuestLink.appendChild(oshi.el());
      } else {
        meGuestLink.appendChild(
          svgIcon(
            [
              { d: "M4 17V9M9.5 17V5M15 17v-7", fill: "none", stroke: "currentColor", "stroke-width": "1.9", "stroke-linecap": "round" },
            ],
            "mz-auth-ico"
          )
        );
      }
      host.appendChild(meGuestLink);

      const loginBtn = el("button", "mz-auth-btn");
      loginBtn.type = "button";
      loginBtn.appendChild(
        svgIcon(
          [
            { tag: "circle", cx: "10", cy: "6.8", r: "3.2", fill: "none", stroke: "currentColor", "stroke-width": "1.8" },
            { d: "M3.8 16.8c1.2-2.9 3.4-4.4 6.2-4.4s5 1.5 6.2 4.4", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round" },
          ],
          "mz-auth-ico"
        )
      );
      loginBtn.appendChild(el("span", "mz-auth-name", T("navLogin")));
      loginBtn.onclick = () => openLoginModal();
      host.appendChild(loginBtn);
      return;
    }

    const unreadCount =
      root.HoloUser && typeof root.HoloUser.getUnreadSubtitleNotifs === "function"
        ? root.HoloUser.getUnreadSubtitleNotifs().length
        : 0;
    const userLink = el("a", oshi ? "mz-auth-btn mz-auth-avatar-only has-oshi" : "mz-auth-btn mz-auth-avatar-only");
    userLink.style.position = "relative";
    userLink.href = unreadCount > 0 ? "/me/?tab=saved" : "/me/";
    const displayName = (uState.user && uState.user.name) || "我的帳號";
    const oshiSuffix = oshi ? ` · 主推：${oshi.name}` : "";
    const labelText =
      unreadCount > 0
        ? `${displayName}${oshiSuffix}（${unreadCount} 支收藏影片已完成中文字幕）`
        : `${displayName}${oshiSuffix}（前往我的專區）`;
    userLink.title = labelText;
    userLink.setAttribute("aria-label", labelText);
    if (oshi) {
      userLink.appendChild(oshi.el());
    } else if (uState.user && uState.user.avatar) {
      const img = el("img", "mz-auth-avatar");
      img.src = uState.user.avatar;
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      userLink.appendChild(img);
    } else {
      userLink.appendChild(
        svgIcon(
          [{ tag: "circle", cx: "10", cy: "7", r: "3.2", fill: "currentColor" }],
          "mz-auth-ico"
        )
      );
    }
    if (unreadCount > 0) {
      userLink.appendChild(el("span", "hv-user-notif-dot", unreadCount > 9 ? "9+" : String(unreadCount)));
    }
    host.appendChild(userLink);
  }

  function openLoginModal(customReason) {
    const backdrop = $("mzPlaylistModal");
    if (!backdrop) {
      if (root.HoloUser) root.HoloUser.showLoginPrompt(customReason || T("plLoginPromptTitle"));
      return;
    }
    backdrop.replaceChildren();
    const card = el("div", "mz-modal-card");
    card.onclick = (e) => e.stopPropagation();

    const head = el("div", "mz-modal-head");
    head.appendChild(el("h3", "mz-modal-title", T("plLoginPromptTitle")));
    const closeBtn = el("button", "mz-pl-mini-btn", "×");
    closeBtn.type = "button";
    closeBtn.onclick = () => {
      backdrop.hidden = true;
    };
    head.appendChild(closeBtn);
    card.appendChild(head);

    card.appendChild(el("p", "mz-trim-hint", customReason || T("plLoginPromptDesc")));

    const nextEnc = encodeURIComponent(currentNextUrl());
    const googleBtn = el("a", "mz-btn mz-btn-primary", T("plSignInGoogle"));
    googleBtn.href = `/auth/google/start?next=${nextEnc}`;
    card.appendChild(googleBtn);

    if (isDiscordEnabled()) {
      const discordBtn = el("a", "mz-btn mz-btn-discord", T("plSignInDiscord"));
      discordBtn.href = `/auth/discord/start?next=${nextEnc}`;
      card.appendChild(discordBtn);
    }

    backdrop.appendChild(card);
    backdrop.hidden = false;
  }

  /* ---------------- "+ Add to Playlist" Button Factory & Modal ---------------- */

  function createAddTrackButton(trackPayload) {
    const btn = el("button", "mz-add-pl-btn");
    btn.type = "button";
    const lbl = T("addToPlaylistBtn");
    btn.title = lbl;
    btn.setAttribute("aria-label", lbl);
    btn.appendChild(
      svgIcon(
        [{ d: "M10 4.2v11.6M4.2 10h11.6", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round" }],
        "mz-add-pl-ico"
      )
    );
    btn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      openAddTrackModal(trackPayload);
    };
    return btn;
  }

  async function openAddTrackModal(trackPayload) {
    if (!trackPayload || !trackPayload.video_id) return;
    if (!isAuthenticated()) {
      openLoginModal(T("plLoginPromptDesc"));
      return;
    }

    uiState.pendingTrackForModal = trackPayload;
    await loadMyPlaylists(false);

    const backdrop = $("mzPlaylistModal");
    if (!backdrop) return;
    backdrop.replaceChildren();

    const card = el("div", "mz-modal-card");
    card.onclick = (e) => e.stopPropagation();

    const head = el("div", "mz-modal-head");
    head.appendChild(el("h3", "mz-modal-title", T("addToPlaylistTitle")));
    const closeBtn = el("button", "mz-pl-mini-btn", "×");
    closeBtn.type = "button";
    closeBtn.onclick = () => {
      backdrop.hidden = true;
    };
    head.appendChild(closeBtn);
    card.appendChild(head);

    const preview = el("div", "mz-modal-track-preview");
    preview.appendChild(el("strong", "", trackPayload.title || "未命名歌曲"));
    const endTxt =
      trackPayload.base_end_seconds !== null && trackPayload.base_end_seconds !== undefined
        ? formatTimeCode(trackPayload.base_end_seconds)
        : "--:--";
    preview.appendChild(
      el(
        "span",
        "",
        `${trackPayload.channel_name || ""} · ${formatTimeCode(trackPayload.base_start_seconds)} – ${endTxt}`
      )
    );
    card.appendChild(preview);

    const listWrap = el("div", "mz-modal-pl-list");
    if (uiState.myPlaylists.length === 0) {
      listWrap.appendChild(el("p", "mz-trim-hint", T("plEmptyTitle")));
    } else {
      for (const pl of uiState.myPlaylists) {
        const pickBtn = el("button", "mz-modal-pl-pick");
        pickBtn.type = "button";
        const left = el("div", "");
        left.appendChild(el("div", "mz-modal-pl-name", pl.title));
        left.appendChild(
          el("div", "mz-modal-pl-meta", `${visibilityLabel(pl.visibility)} · ${pl.item_count} 首`)
        );
        const plus = el("span", "mz-badge mz-badge-soft", "＋");
        pickBtn.append(left, plus);
        pickBtn.onclick = async () => {
          pickBtn.disabled = true;
          const res = await apiFetch(`/api/user/playlists/${encodeURIComponent(pl.id)}/items`, {
            method: "POST",
            json: trackPayload,
          });
          backdrop.hidden = true;
          if (res.ok) {
            await loadMyPlaylists(true);
            if (uiState.editingPlaylist && uiState.editingPlaylist.playlist.id === pl.id) {
              await openPlaylistEditor(pl.id, false);
            }
            notify(T("addedToPlaylistToast", { title: pl.title }));
          } else {
            notify(`加入失敗：${(res.data && res.data.error) || res.status}`);
          }
        };
        listWrap.appendChild(pickBtn);
      }
    }
    card.appendChild(listWrap);

    // Quick create new playlist + add immediately
    const quickRow = el("div", "mz-modal-quick-create");
    const titleInput = el("input", "mz-pl-input");
    titleInput.type = "text";
    titleInput.maxLength = 80;
    titleInput.placeholder = T("addQuickTitlePlaceholder");
    const createBtn = el("button", "mz-btn mz-btn-primary mz-btn-sm", T("addCreateAndSave"));
    createBtn.type = "button";

    let isSubmittingQuick = false;
    const submitQuickCreate = async () => {
      if (isSubmittingQuick) return;
      const title = titleInput.value.trim();
      if (!title) {
        titleInput.focus();
        return;
      }
      isSubmittingQuick = true;
      createBtn.disabled = true;
      titleInput.disabled = true;
      const res = await apiFetch("/api/user/playlists", {
        method: "POST",
        json: {
          title,
          visibility: "unlisted",
          initial_item: trackPayload,
        },
      });
      if (res.ok && res.data && res.data.playlist) {
        backdrop.hidden = true;
        await loadMyPlaylists(true);
        renderPlaylistsPanel();
        notify(T("addedToPlaylistToast", { title: res.data.playlist.title }));
      } else {
        isSubmittingQuick = false;
        createBtn.disabled = false;
        titleInput.disabled = false;
        notify(`建立失敗：${(res.data && res.data.error) || res.status}`);
      }
    };

    createBtn.onclick = submitQuickCreate;
    titleInput.addEventListener("keydown", (ev) => {
      if (ev.isComposing || ev.keyCode === 229) return;
      if (ev.key === "Enter") {
        ev.preventDefault();
        submitQuickCreate();
      }
    });

    quickRow.append(titleInput, createBtn);
    card.appendChild(quickRow);

    backdrop.appendChild(card);
    backdrop.hidden = false;
    if (uiState.myPlaylists.length === 0) {
      titleInput.focus();
    }
  }

  async function openBulkAddTracksModal(spec) {
    const tracks = Array.isArray(spec && spec.tracks) ? spec.tracks.filter(Boolean) : [];
    if (tracks.length === 0) return;
    if (!isAuthenticated()) {
      openLoginModal();
      return;
    }
    await loadMyPlaylists(false);
    const backdrop = $("mzPlaylistModal");
    if (!backdrop) return;
    backdrop.replaceChildren();

    const card = el("div", "mz-modal-card");
    card.onclick = (e) => e.stopPropagation();

    const head = el("div", "mz-modal-head");
    head.appendChild(el("h3", "mz-modal-title", "匯入整場至歌單"));
    const closeBtn = el("button", "mz-pl-mini-btn", "×");
    closeBtn.type = "button";
    closeBtn.onclick = () => {
      backdrop.hidden = true;
    };
    head.appendChild(closeBtn);
    card.appendChild(head);

    const preview = el("div", "mz-modal-track-preview");
    preview.appendChild(el("div", "mz-modal-track-title", spec.title || "未命名場次"));
    const subParts = [`共 ${tracks.length} 首歌曲`];
    if (spec.channelName) subParts.push(spec.channelName);
    preview.appendChild(el("div", "mz-modal-track-sub", subParts.join(" · ")));
    card.appendChild(preview);

    const listWrap = el("div", "mz-modal-pl-list");
    if (uiState.myPlaylists.length === 0) {
      listWrap.appendChild(el("p", "mz-trim-hint", T("plEmptyTitle")));
    } else {
      for (const pl of uiState.myPlaylists) {
        const pickBtn = el("button", "mz-modal-pl-pick");
        pickBtn.type = "button";
        const left = el("div", "");
        left.appendChild(el("div", "mz-modal-pl-name", pl.title));
        left.appendChild(
          el("div", "mz-modal-pl-meta", `${visibilityLabel(pl.visibility)} · ${pl.item_count} 首`)
        );
        const plus = el("span", "mz-badge mz-badge-soft", `+${tracks.length}`);
        pickBtn.append(left, plus);
        pickBtn.onclick = async () => {
          pickBtn.disabled = true;
          const res = await apiFetch(`/api/user/playlists/${encodeURIComponent(pl.id)}/items`, {
            method: "POST",
            json: { items: tracks },
          });
          backdrop.hidden = true;
          if (res.ok && res.data) {
            await loadMyPlaylists(true);
            if (uiState.editingPlaylist && uiState.editingPlaylist.playlist.id === pl.id) {
              await openPlaylistEditor(pl.id, false);
            }
            const added = Number(res.data.added_count || 0);
            const skipped = Number(res.data.skipped_count || 0);
            const truncated = Number(res.data.truncated_count || 0);
            const notes = [];
            if (skipped > 0) notes.push(`略過 ${skipped} 首重複`);
            if (truncated > 0) notes.push(`${truncated} 首超出上限`);
            const suffix = notes.length > 0 ? `（${notes.join("，")}）` : "";
            notify(`已匯入 ${added} 首至「${pl.title}」${suffix}`);
          } else {
            notify(`匯入失敗：${(res.data && res.data.error) || res.status}`);
          }
        };
        listWrap.appendChild(pickBtn);
      }
    }
    card.appendChild(listWrap);

    // Quick create new playlist + bulk import immediately
    const quickRow = el("div", "mz-modal-quick-create");
    const titleInput = el("input", "mz-pl-input");
    titleInput.type = "text";
    titleInput.maxLength = 80;
    titleInput.placeholder = T("addQuickTitlePlaceholder");
    titleInput.value = String(spec.title || "").trim().slice(0, 80);
    const createBtn = el("button", "mz-btn mz-btn-primary mz-btn-sm", "建立並匯入");
    createBtn.type = "button";

    let isSubmittingBulk = false;
    const submitBulkCreate = async () => {
      if (isSubmittingBulk) return;
      const title = titleInput.value.trim();
      if (!title) {
        titleInput.focus();
        return;
      }
      isSubmittingBulk = true;
      createBtn.disabled = true;
      titleInput.disabled = true;
      const res = await apiFetch("/api/user/playlists", {
        method: "POST",
        json: {
          title,
          visibility: "unlisted",
          initial_items: tracks,
        },
      });
      if (res.ok && res.data && res.data.playlist) {
        backdrop.hidden = true;
        await loadMyPlaylists(true);
        renderPlaylistsPanel();
        const cnt = Number(res.data.added_count ?? tracks.length);
        notify(`已建立「${res.data.playlist.title}」並匯入 ${cnt} 首歌曲`);
      } else {
        isSubmittingBulk = false;
        createBtn.disabled = false;
        titleInput.disabled = false;
        notify(`建立失敗：${(res.data && res.data.error) || res.status}`);
      }
    };

    createBtn.onclick = submitBulkCreate;
    titleInput.addEventListener("keydown", (ev) => {
      if (ev.isComposing || ev.keyCode === 229) return;
      if (ev.key === "Enter") {
        ev.preventDefault();
        submitBulkCreate();
      }
    });

    quickRow.append(titleInput, createBtn);
    card.appendChild(quickRow);

    backdrop.appendChild(card);
    backdrop.hidden = false;
  }

  function createBulkAddStreamButton(spec) {
    const btn = el("button", "mz-pl-bulk-btn", "＋ 匯入整場");
    btn.type = "button";
    btn.title = `匯入整場（共 ${(spec && spec.tracks && spec.tracks.length) || 0} 首）至自訂歌單`;
    btn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      openBulkAddTracksModal(spec);
    };
    return btn;
  }

  function openCreateEmptyPlaylistModal() {
    if (!isAuthenticated()) {
      openLoginModal();
      return;
    }
    const backdrop = $("mzPlaylistModal");
    if (!backdrop) return;
    backdrop.replaceChildren();

    const card = el("div", "mz-modal-card");
    card.onclick = (e) => e.stopPropagation();

    const head = el("div", "mz-modal-head");
    head.appendChild(el("h3", "mz-modal-title", T("plCreateNew")));
    const closeBtn = el("button", "mz-pl-mini-btn", "×");
    closeBtn.type = "button";
    closeBtn.onclick = () => {
      backdrop.hidden = true;
    };
    head.appendChild(closeBtn);
    card.appendChild(head);

    const fTitle = el("div", "mz-pl-field");
    fTitle.appendChild(el("label", "", "歌單名稱"));
    const titleInput = el("input", "mz-pl-input");
    titleInput.type = "text";
    titleInput.maxLength = 80;
    titleInput.placeholder = T("addQuickTitlePlaceholder");
    fTitle.appendChild(titleInput);

    const fVis = el("div", "mz-pl-field");
    fVis.appendChild(el("label", "", "分享權限"));
    const visSelect = el("select", "mz-pl-select");
    for (const [val, lbl] of [
      ["unlisted", T("plVisUnlisted")],
      ["public", T("plVisPublic")],
      ["private", T("plVisPrivate")],
    ]) {
      const opt = el("option", "", lbl);
      opt.value = val;
      visSelect.appendChild(opt);
    }
    fVis.appendChild(visSelect);

    const saveBtn = el("button", "mz-btn mz-btn-primary", "建立歌單");
    saveBtn.type = "button";
    let isCreatingPl = false;
    saveBtn.onclick = async () => {
      if (isCreatingPl) return;
      const title = titleInput.value.trim();
      if (!title) {
        titleInput.focus();
        return;
      }
      isCreatingPl = true;
      saveBtn.disabled = true;
      titleInput.disabled = true;
      const res = await apiFetch("/api/user/playlists", {
        method: "POST",
        json: { title, visibility: visSelect.value },
      });
      backdrop.hidden = true;
      if (res.ok && res.data && res.data.playlist) {
        await loadMyPlaylists(true);
        await openPlaylistEditor(res.data.playlist.id, false);
        notify(T("createdPlaylistToast", { title: res.data.playlist.title }));
      }
    };

    card.append(fTitle, fVis, saveBtn);
    backdrop.appendChild(card);
    backdrop.hidden = false;
    titleInput.focus();
  }

  /* ---------------- Playlists Browse Panel & Editor + Cut-Point Fine-Tuner ---------------- */

  function visibilityLabel(v) {
    if (v === "public") return T("plVisPublic");
    if (v === "unlisted") return T("plVisUnlisted");
    return T("plVisPrivate");
  }

  async function confirmAndDeletePlaylist(pl, btnEl) {
    if (!pl || !pl.id) return;
    if (!window.confirm(T("plDeleteConfirm", { title: pl.title }))) return;
    if (btnEl) btnEl.disabled = true;
    const r = await apiFetch(`/api/user/playlists/${encodeURIComponent(pl.id)}`, { method: "DELETE" });
    if (r.ok) {
      if (uiState.editingPlaylist && uiState.editingPlaylist.playlist && uiState.editingPlaylist.playlist.id === pl.id) {
        uiState.editingPlaylist = null;
        uiState.openTrimItemId = null;
      }
      await loadMyPlaylists(true);
      await loadPublicPlaylists(true);
      renderPlaylistsPanel();
      notify("已刪除歌單");
    } else {
      if (btnEl) btnEl.disabled = false;
      notify(`刪除失敗：${(r.data && r.data.error) || r.status}`);
    }
  }

  function openPlaylistsTab() {
    if (uiState.musicApp && typeof uiState.musicApp.switchToPlaylistsTab === "function") {
      uiState.musicApp.switchToPlaylistsTab();
    }
  }

  async function openPlaylistById(playlistId, autoPlay) {
    const res = await apiFetch(`/api/user/playlists/${encodeURIComponent(playlistId)}`);
    if (!res.ok || !res.data || !res.data.playlist) {
      notify(res.status === 403 ? "此歌單為私人歌單" : "找不到此歌單");
      return null;
    }
    const bundle = { playlist: res.data.playlist, items: res.data.items || [] };
    uiState.editingPlaylist = bundle;
    if (autoPlay && bundle.items.length > 0 && uiState.musicApp) {
      await uiState.musicApp.playCustomPlaylist(bundle, 0, { pushHistory: false });
    } else {
      openPlaylistsTab();
      renderPlaylistsPanel();
    }
    return bundle;
  }

  async function openPlaylistEditor(playlistId, switchTab = true) {
    const res = await apiFetch(`/api/user/playlists/${encodeURIComponent(playlistId)}`);
    if (!res.ok || !res.data || !res.data.playlist) {
      notify("無法讀取歌單內容");
      return;
    }
    uiState.editingPlaylist = {
      playlist: res.data.playlist,
      items: res.data.items || [],
    };
    uiState.openTrimItemId = null;
    if (switchTab) openPlaylistsTab();
    renderPlaylistsPanel();
  }

  function copyPlaylistShareLink(pl) {
    if (pl.visibility === "private") {
      notify("目前為「私人」歌單，請先在歌單設定改為「知道連結者可聽」或「公開」再分享");
    }
    const url = `${location.origin}/m/pl/${encodeURIComponent(pl.id)}`;
    if (uiState.musicApp && typeof uiState.musicApp.copyText === "function") {
      uiState.musicApp.copyText(url, T("plCopiedLink"));
    }
  }

  async function renderPlaylistsPanel() {
    const panel = $("mzPlaylistsPanel");
    if (!panel) return;
    panel.replaceChildren();

    // If viewing/editing a specific playlist (either own or shared public/unlisted)
    if (uiState.editingPlaylist) {
      panel.appendChild(buildPlaylistEditorElement(uiState.editingPlaylist));
      return;
    }

    const toolbar = el("div", "mz-pl-toolbar");
    toolbar.appendChild(el("h2", "mz-pl-toolbar-title", T("tabPlaylists")));
    const actions = el("div", "mz-pl-toolbar-actions");
    if (isAuthenticated()) {
      const newBtn = el("button", "mz-btn mz-btn-primary mz-btn-sm", T("plCreateNew"));
      newBtn.type = "button";
      newBtn.onclick = openCreateEmptyPlaylistModal;
      actions.appendChild(newBtn);
    }
    toolbar.appendChild(actions);
    panel.appendChild(toolbar);

    if (!isAuthenticated()) {
      const box = el("div", "mz-pl-callout");
      box.appendChild(el("h3", "mz-pl-callout-title", T("plLoginPromptTitle")));
      box.appendChild(el("p", "mz-pl-callout-desc", T("plLoginPromptDesc")));
      const btns = el("div", "mz-pl-callout-actions");
      const nextEnc = encodeURIComponent(currentNextUrl());
      const gBtn = el("a", "mz-btn mz-btn-primary", T("plSignInGoogle"));
      gBtn.href = `/auth/google/start?next=${nextEnc}`;
      btns.appendChild(gBtn);
      if (isDiscordEnabled()) {
        const dBtn = el("a", "mz-btn mz-btn-discord", T("plSignInDiscord"));
        dBtn.href = `/auth/discord/start?next=${nextEnc}`;
        btns.appendChild(dBtn);
      }
      box.appendChild(btns);
      panel.appendChild(box);
      await loadPublicPlaylists(false);
      renderPublicPlaylistsSection(panel);
      return;
    }

    await loadMyPlaylists(false);

    if (uiState.myPlaylists.length === 0) {
      const box = el("div", "mz-pl-callout");
      box.appendChild(el("h3", "mz-pl-callout-title", T("plEmptyTitle")));
      box.appendChild(el("p", "mz-pl-callout-desc", T("plEmptyDesc")));
      const btns = el("div", "mz-pl-callout-actions");
      const createBtn = el("button", "mz-btn mz-btn-primary", T("plCreateNew"));
      createBtn.type = "button";
      createBtn.onclick = openCreateEmptyPlaylistModal;
      btns.appendChild(createBtn);
      box.appendChild(btns);
      panel.appendChild(box);
      await loadPublicPlaylists(false);
      renderPublicPlaylistsSection(panel);
      return;
    }

    const grid = el("div", "mz-pl-grid");
    for (const pl of uiState.myPlaylists) {
      const card = el("article", "mz-pl-card");

      const cover = el("div", "mz-pl-cover-wrap");
      if (pl.cover_video_id) {
        const img = el("img", "mz-pl-cover-img");
        const vidEnc = encodeURIComponent(pl.cover_video_id);
        img.src = `https://i.ytimg.com/vi/${vidEnc}/hq720.jpg`;
        img.alt = pl.title;
        img.loading = "lazy";
        img.decoding = "async";
        const fb = () => {
          if (img.dataset.thumbFallback === "1") return;
          img.dataset.thumbFallback = "1";
          img.src = `https://i.ytimg.com/vi/${vidEnc}/mqdefault.jpg`;
        };
        img.addEventListener("error", fb);
        img.addEventListener("load", () => {
          if (img.naturalWidth > 0 && img.naturalWidth <= 120) fb();
        });
        cover.appendChild(img);
      } else {
        cover.appendChild(el("div", "mz-pl-cover-empty", "♪"));
      }
      cover.appendChild(el("span", "mz-pl-vis-badge", visibilityLabel(pl.visibility)));
      cover.appendChild(
        el(
          "span",
          "mz-pl-count-badge",
          T("plItemCountDur", {
            count: pl.item_count,
            duration: formatTimeCode(pl.total_duration_seconds || 0),
          })
        )
      );
      cover.onclick = () => {
        if (pl.item_count > 0) {
          openPlaylistById(pl.id, true);
        } else {
          openPlaylistEditor(pl.id, false);
        }
      };

      const body = el("div", "mz-pl-card-body");
      const titleEl = el("h3", "mz-pl-card-title", pl.title);
      titleEl.onclick = () => openPlaylistEditor(pl.id, false);
      body.appendChild(titleEl);
      if (pl.description) {
        body.appendChild(el("p", "mz-pl-card-desc", pl.description));
      }

      const act = el("div", "mz-pl-card-actions");
      const playBtn = el("button", "mz-btn mz-btn-primary mz-btn-sm", `▶ ${T("plPlayBtn")}`);
      playBtn.type = "button";
      playBtn.disabled = pl.item_count === 0;
      playBtn.onclick = () => openPlaylistById(pl.id, true);

      const editBtn = el("button", "mz-btn mz-btn-sm", T("plEditBtn"));
      editBtn.type = "button";
      editBtn.onclick = () => openPlaylistEditor(pl.id, false);

      const shareBtn = el("button", "mz-btn mz-btn-sm", T("plShareBtn"));
      shareBtn.type = "button";
      shareBtn.onclick = () => copyPlaylistShareLink(pl);

      const delBtn = el("button", "mz-pl-mini-btn is-danger", T("plDeleteBtn"));
      delBtn.type = "button";
      delBtn.onclick = () => confirmAndDeletePlaylist(pl, delBtn);

      act.append(playBtn, editBtn, shareBtn, delBtn);
      if (pl.item_count > 0 && root.HoloMusicRadio && typeof root.HoloMusicRadio.openCreateRadioModal === "function") {
        const radioBtn = el("button", "mz-btn mz-btn-sm", `📻 ${T("plStartRadioBtn")}`);
        radioBtn.type = "button";
        radioBtn.onclick = () => root.HoloMusicRadio.openCreateRadioModal(pl.id);
        act.appendChild(radioBtn);
      }
      body.appendChild(act);
      card.append(cover, body);
      grid.appendChild(card);
    }
    panel.appendChild(grid);
    await loadPublicPlaylists(false);
    renderPublicPlaylistsSection(panel);
  }

  function buildPlaylistEditorElement(bundle) {
    const { playlist: pl, items } = bundle;
    const isOwner = Boolean(pl.is_owner);
    const wrap = el("div", "mz-pl-editor");

    // Top bar
    const top = el("div", "mz-pl-editor-top");
    const backBtn = el("button", "mz-btn mz-btn-sm", T("plBackToAll"));
    backBtn.type = "button";
    backBtn.onclick = () => {
      uiState.editingPlaylist = null;
      uiState.openTrimItemId = null;
      if (location.pathname.startsWith("/m/pl/")) {
        history.pushState({ view: "browse" }, "", "/m/?tab=playlists");
      }
      renderPlaylistsPanel();
    };

    const topRight = el("div", "mz-pl-toolbar-actions");
    if (items.length > 0) {
      const playAllBtn = el("button", "mz-btn mz-btn-primary mz-btn-sm", `▶ ${T("plPlayBtn")} (${items.length})`);
      playAllBtn.type = "button";
      playAllBtn.onclick = () => {
        if (uiState.musicApp) {
          uiState.musicApp.playCustomPlaylist(bundle, 0, { pushHistory: true });
        }
      };
      topRight.appendChild(playAllBtn);
    }

    const shareBtn = el("button", "mz-btn mz-btn-sm", T("plShareBtn"));
    shareBtn.type = "button";
    shareBtn.onclick = () => copyPlaylistShareLink(pl);
    topRight.appendChild(shareBtn);

    if (isOwner && items.length > 0 && root.HoloMusicRadio && typeof root.HoloMusicRadio.openCreateRadioModal === "function") {
      const startRadioBtn = el("button", "mz-btn mz-btn-secondary mz-btn-sm", `📻 ${T("plStartRadioBtn")}`);
      startRadioBtn.type = "button";
      startRadioBtn.onclick = () => root.HoloMusicRadio.openCreateRadioModal(pl.id);
      topRight.appendChild(startRadioBtn);
    }

    if (!isOwner && items.length > 0) {
      const cloneBtn = el("button", "mz-btn mz-btn-secondary mz-btn-sm", `＋ ${T("plCloneBtn")}`);
      cloneBtn.type = "button";
      cloneBtn.onclick = async () => {
        if (!isAuthenticated()) {
          openLoginModal();
          return;
        }
        cloneBtn.disabled = true;
        const r = await apiFetch(`/api/user/playlists/${encodeURIComponent(pl.id)}/clone`, {
          method: "POST",
          json: {},
        });
        cloneBtn.disabled = false;
        if (r.ok && r.data && r.data.playlist) {
          await loadMyPlaylists(true);
          await openPlaylistEditor(r.data.playlist.id, false);
          notify(T("plClonedToast", { title: r.data.playlist.title }));
        } else {
          notify(`複製失敗：${(r.data && r.data.error) || r.status}`);
        }
      };
      topRight.appendChild(cloneBtn);
    }

    if (isOwner) {
      const delBtn = el("button", "mz-pl-mini-btn is-danger", T("plDeleteBtn"));
      delBtn.type = "button";
      delBtn.onclick = () => confirmAndDeletePlaylist(pl, delBtn);
      topRight.appendChild(delBtn);
    }

    top.append(backBtn, topRight);
    wrap.appendChild(top);

    // Metadata block (editable for owner, read-only header for visitors)
    if (isOwner) {
      const metaGrid = el("div", "mz-pl-meta-grid");

      const fTitle = el("div", "mz-pl-field");
      fTitle.appendChild(el("label", "", "歌單名稱"));
      const inTitle = el("input", "mz-pl-input");
      inTitle.type = "text";
      inTitle.maxLength = 80;
      inTitle.value = pl.title;
      fTitle.appendChild(inTitle);

      const fVis = el("div", "mz-pl-field");
      fVis.appendChild(el("label", "", "分享與公開權限"));
      const selVis = el("select", "mz-pl-select");
      for (const [val, lbl] of [
        ["private", T("plVisPrivate")],
        ["unlisted", T("plVisUnlisted")],
        ["public", T("plVisPublic")],
      ]) {
        const opt = el("option", "", lbl);
        opt.value = val;
        if (pl.visibility === val) opt.selected = true;
        selVis.appendChild(opt);
      }
      fVis.appendChild(selVis);

      const fDesc = el("div", "mz-pl-field mz-pl-field-full");
      fDesc.appendChild(el("label", "", "歌單簡介（選填）"));
      const inDesc = el("textarea", "mz-pl-textarea");
      inDesc.maxLength = 400;
      inDesc.value = pl.description || "";
      inDesc.placeholder = "寫下這張歌單的主題或推薦聽點…";
      fDesc.appendChild(inDesc);

      const footer = el("div", "mz-pl-meta-footer");
      footer.appendChild(
        el(
          "span",
          "mz-trim-hint",
          T("plItemCountDur", {
            count: items.length,
            duration: formatTimeCode(pl.total_duration_seconds || 0),
          })
        )
      );
      const saveMetaBtn = el("button", "mz-btn mz-btn-secondary mz-btn-sm", T("plSaveMeta"));
      saveMetaBtn.type = "button";
      saveMetaBtn.onclick = async () => {
        const title = inTitle.value.trim();
        if (!title) return;
        saveMetaBtn.disabled = true;
        const r = await apiFetch(`/api/user/playlists/${encodeURIComponent(pl.id)}`, {
          method: "PATCH",
          json: {
            title,
            description: inDesc.value,
            visibility: selVis.value,
          },
        });
        saveMetaBtn.disabled = false;
        if (r.ok && r.data && r.data.playlist) {
          bundle.playlist = r.data.playlist;
          await loadMyPlaylists(true);
          syncActivePlaylistIfMatching(bundle);
          notify(T("plMetaSavedToast"));
        }
      };
      footer.appendChild(saveMetaBtn);

      metaGrid.append(fTitle, fVis, fDesc, footer);
      wrap.appendChild(metaGrid);
    } else {
      const roHead = el("div", "mz-pl-meta-grid");
      const col = el("div", "mz-pl-field mz-pl-field-full");
      col.appendChild(el("h2", "mz-pl-toolbar-title", pl.title));
      if (pl.owner_name) {
        col.appendChild(el("span", "mz-trim-hint", `建立者：${pl.owner_name}`));
      }
      if (pl.description) {
        col.appendChild(el("p", "mz-pl-card-desc", pl.description));
      }
      roHead.appendChild(col);
      wrap.appendChild(roHead);
    }

    // Track items list
    if (items.length === 0) {
      wrap.appendChild(
        el("p", "mz-trim-hint", "這張歌單目前還沒有歌曲。回到「場次列表」或「歌曲版本」點擊任一首歌旁邊的「＋」即可加入！")
      );
      return wrap;
    }

    const listEl = el("div", "mz-pl-items-list");
    const appState = uiState.musicApp ? uiState.musicApp.getState() : null;
    const activePlId =
      appState && appState.playMode === "custom_playlist" && appState.activePlaylist
        ? appState.activePlaylist.playlist.id
        : null;

    let dragFromIdx = null;
    let touchDragState = null;

    function clearDropIndicators() {
      listEl.querySelectorAll(".mz-pl-item-card").forEach((c) => {
        c.classList.remove("is-drop-before", "is-drop-after", "is-dragging");
      });
    }

    function computeTargetDropIndex(fromIdx, overIdx, placeAfter) {
      let target = placeAfter ? overIdx + 1 : overIdx;
      if (fromIdx < target) target -= 1;
      return Math.max(0, Math.min(items.length - 1, target));
    }

    items.forEach((item, idx) => {
      const isPlayingItem = activePlId === pl.id && appState && appState.activePlaylistCursor === idx;
      const itemCard = el("div", "mz-pl-item-card" + (isPlayingItem ? " is-playing" : ""));
      itemCard.dataset.itemIdx = String(idx);

      const row = el("div", "mz-pl-item-row");
      if (isOwner && items.length > 1) {
        itemCard.draggable = true;
        const handle = el("span", "mz-pl-drag-handle", "⋮⋮");
        handle.title = "拖曳調整順序";
        handle.setAttribute("aria-label", "拖曳調整順序");
        row.appendChild(handle);

        // Desktop HTML5 Drag & Drop
        itemCard.addEventListener("dragstart", (ev) => {
          const tTag = ev.target && ev.target.tagName;
          if (tTag === "INPUT" || tTag === "TEXTAREA" || tTag === "BUTTON" || tTag === "SELECT") {
            ev.preventDefault();
            return;
          }
          dragFromIdx = idx;
          itemCard.classList.add("is-dragging");
          if (ev.dataTransfer) {
            ev.dataTransfer.effectAllowed = "move";
            try {
              ev.dataTransfer.setData("text/plain", String(idx));
            } catch {}
          }
        });

        itemCard.addEventListener("dragover", (ev) => {
          if (dragFromIdx === null || dragFromIdx === idx) return;
          ev.preventDefault();
          if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move";
          const rect = itemCard.getBoundingClientRect();
          const placeAfter = ev.clientY > rect.top + rect.height / 2;
          listEl.querySelectorAll(".mz-pl-item-card").forEach((c) => {
            if (c !== itemCard) c.classList.remove("is-drop-before", "is-drop-after");
          });
          itemCard.classList.toggle("is-drop-before", !placeAfter);
          itemCard.classList.toggle("is-drop-after", placeAfter);
        });

        itemCard.addEventListener("dragleave", () => {
          itemCard.classList.remove("is-drop-before", "is-drop-after");
        });

        itemCard.addEventListener("drop", (ev) => {
          if (dragFromIdx === null) return;
          ev.preventDefault();
          const rect = itemCard.getBoundingClientRect();
          const placeAfter = ev.clientY > rect.top + rect.height / 2;
          const from = dragFromIdx;
          const to = computeTargetDropIndex(from, idx, placeAfter);
          dragFromIdx = null;
          clearDropIndicators();
          if (from !== to) {
            movePlaylistItem(bundle, from, to);
          }
        });

        itemCard.addEventListener("dragend", () => {
          dragFromIdx = null;
          clearDropIndicators();
        });

        // Mobile / Touch Pointer Drag on the grip handle
        handle.addEventListener("pointerdown", (ev) => {
          if (ev.pointerType !== "touch") return;
          ev.preventDefault();
          touchDragState = {
            pointerId: ev.pointerId,
            fromIdx: idx,
            overIdx: idx,
            placeAfter: false,
          };
          itemCard.classList.add("is-dragging");
          try {
            handle.setPointerCapture(ev.pointerId);
          } catch {}
        });

        handle.addEventListener("pointermove", (ev) => {
          if (!touchDragState || ev.pointerId !== touchDragState.pointerId) return;
          ev.preventDefault();
          const cards = [...listEl.querySelectorAll(".mz-pl-item-card")];
          let matchedIdx = touchDragState.overIdx;
          let matchedAfter = touchDragState.placeAfter;
          for (let i = 0; i < cards.length; i++) {
            const rect = cards[i].getBoundingClientRect();
            if (ev.clientY >= rect.top && ev.clientY <= rect.bottom) {
              matchedIdx = i;
              matchedAfter = ev.clientY > rect.top + rect.height / 2;
              break;
            }
          }
          touchDragState.overIdx = matchedIdx;
          touchDragState.placeAfter = matchedAfter;
          cards.forEach((c, i) => {
            c.classList.toggle("is-drop-before", i === matchedIdx && i !== touchDragState.fromIdx && !matchedAfter);
            c.classList.toggle("is-drop-after", i === matchedIdx && i !== touchDragState.fromIdx && matchedAfter);
          });
        });

        const finishTouchDrag = (ev) => {
          if (!touchDragState || ev.pointerId !== touchDragState.pointerId) return;
          const { fromIdx: from, overIdx, placeAfter } = touchDragState;
          touchDragState = null;
          clearDropIndicators();
          const to = computeTargetDropIndex(from, overIdx, placeAfter);
          if (from !== to) {
            movePlaylistItem(bundle, from, to);
          }
        };
        handle.addEventListener("pointerup", finishTouchDrag);
        handle.addEventListener("pointercancel", () => {
          touchDragState = null;
          clearDropIndicators();
        });
      }
      row.appendChild(el("span", "mz-pl-item-order", String(idx + 1)));

      const thumb = el("img", "mz-pl-item-thumb");
      thumb.src = `https://i.ytimg.com/vi/${encodeURIComponent(item.video_id)}/mqdefault.jpg`;
      thumb.alt = "";
      thumb.loading = "lazy";
      thumb.onclick = () => {
        if (uiState.musicApp) uiState.musicApp.playCustomPlaylist(bundle, idx, { pushHistory: true });
      };
      row.appendChild(thumb);

      const main = el("div", "mz-pl-item-main");
      main.onclick = () => {
        if (uiState.musicApp) uiState.musicApp.playCustomPlaylist(bundle, idx, { pushHistory: true });
      };
      const titleLine = el("div", "mz-pl-item-title-line");
      titleLine.appendChild(el("span", "mz-pl-item-title", item.title || "未命名歌曲"));
      if (item.original_artist) {
        titleLine.appendChild(el("span", "mz-trim-hint", `/ ${item.original_artist}`));
      }
      main.appendChild(titleLine);

      const subLine = el("div", "mz-pl-item-sub");
      const uniqueSingers = Array.isArray(item.singers)
        ? [...new Set(item.singers.map((s) => String(s || "").trim()).filter(Boolean))]
        : [];
      const singerTxt = uniqueSingers.length > 0 ? uniqueSingers.join(" · ") : item.channel_name || "";
      if (singerTxt) subLine.appendChild(el("span", "", singerTxt));

      const hasCustom = Boolean(item.is_custom_start || item.is_custom_end);
      const endCode =
        item.effective_end_seconds !== null && item.effective_end_seconds !== undefined
          ? formatTimeCode(item.effective_end_seconds)
          : "--:--";
      const cutPill = el(
        "span",
        "mz-pl-cut-pill" + (hasCustom ? " is-custom" : ""),
        `${formatTimeCode(item.effective_start_seconds)} – ${endCode}${hasCustom ? ` · ${T("plTrimActiveBadge")}` : ""}`
      );
      subLine.appendChild(cutPill);
      main.appendChild(subLine);
      row.appendChild(main);

      if (isOwner) {
        const ctrls = el("div", "mz-pl-item-controls");

        const trimOpen = uiState.openTrimItemId === item.id;
        const trimBtn = el("button", "mz-pl-mini-btn" + (trimOpen ? " is-active" : ""), `✂ ${T("plTrimBtn")}`);
        trimBtn.type = "button";
        trimBtn.onclick = () => {
          uiState.openTrimItemId = trimOpen ? null : item.id;
          renderPlaylistsPanel();
        };
        ctrls.appendChild(trimBtn);

        const rmBtn = el("button", "mz-pl-mini-btn is-danger", "×");
        rmBtn.type = "button";
        rmBtn.title = "從歌單移除";
        rmBtn.onclick = async () => {
          const r = await apiFetch(
            `/api/user/playlists/${encodeURIComponent(pl.id)}/items/${encodeURIComponent(item.id)}`,
            { method: "DELETE" }
          );
          if (r.ok) {
            bundle.items = bundle.items.filter((x) => x.id !== item.id);
            if (r.data && r.data.playlist_summary) {
              bundle.playlist.item_count = r.data.playlist_summary.itemCount;
              bundle.playlist.total_duration_seconds = r.data.playlist_summary.totalDuration;
              bundle.playlist.cover_video_id = r.data.playlist_summary.coverVideoId;
            }
            await loadMyPlaylists(true);
            syncActivePlaylistIfMatching(bundle);
            renderPlaylistsPanel();
          }
        };

        ctrls.append(rmBtn);
        row.appendChild(ctrls);
      }

      itemCard.appendChild(row);

      if (isOwner && uiState.openTrimItemId === item.id) {
        itemCard.appendChild(buildInlineTrimDrawer(bundle, item));
      }

      listEl.appendChild(itemCard);
    });

    wrap.appendChild(listEl);
    return wrap;
  }

  let pendingReorderTimer = null;
  let pendingReorderBundle = null;

  async function flushPendingReorder() {
    if (pendingReorderTimer) {
      clearTimeout(pendingReorderTimer);
      pendingReorderTimer = null;
    }
    const bundle = pendingReorderBundle;
    pendingReorderBundle = null;
    if (!bundle || !bundle.playlist || !Array.isArray(bundle.items) || bundle.items.length === 0) return;
    const r = await apiFetch(`/api/user/playlists/${encodeURIComponent(bundle.playlist.id)}/reorder`, {
      method: "PUT",
      json: { item_ids: bundle.items.map((x) => x.id) },
    });
    if (r.ok) {
      if (r.data && r.data.playlist_summary) {
        bundle.playlist.cover_video_id = r.data.playlist_summary.coverVideoId;
      }
      await loadMyPlaylists(true);
      syncActivePlaylistIfMatching(bundle);
    }
  }

  function movePlaylistItem(bundle, fromIdx, toIdx) {
    if (toIdx < 0 || toIdx >= bundle.items.length) return;
    const arr = bundle.items.slice();
    const [moved] = arr.splice(fromIdx, 1);
    arr.splice(toIdx, 0, moved);
    bundle.items = arr;
    syncActivePlaylistIfMatching(bundle);
    renderPlaylistsPanel();

    pendingReorderBundle = bundle;
    if (pendingReorderTimer) clearTimeout(pendingReorderTimer);
    pendingReorderTimer = setTimeout(() => {
      flushPendingReorder().catch(() => {});
    }, 800);
  }

  function buildInlineTrimDrawer(bundle, item) {
    const panel = el("div", "mz-trim-panel");

    const baseEndTxt =
      item.base_end_seconds !== null && item.base_end_seconds !== undefined
        ? formatTimeCode(item.base_end_seconds)
        : "未定";
    const head = el("div", "mz-trim-head");
    head.appendChild(
      el("span", "", T("plTrimBaseLabel", { range: `${formatTimeCode(item.base_start_seconds)} – ${baseEndTxt}` }))
    );
    panel.appendChild(head);

    let draftStart = item.effective_start_seconds;
    let draftEnd =
      item.effective_end_seconds !== null && item.effective_end_seconds !== undefined
        ? item.effective_end_seconds
        : null;

    // Row 1: Start Point
    const startRow = el("div", "mz-trim-row");
    startRow.appendChild(el("span", "mz-trim-label", T("plTrimStartLabel")));
    const startInput = el("input", "mz-trim-time-input");
    startInput.type = "text";
    startInput.value = formatTimeCode(draftStart);
    startInput.setAttribute("aria-label", T("plTrimStartLabel"));

    const syncStartInput = (nextSec) => {
      draftStart = Math.max(0, roundTenth(Number(nextSec) || 0));
      startInput.value = formatTimeCode(draftStart);
    };
    startInput.addEventListener("change", () => {
      const parsed = parseFlexibleTimeInput(startInput.value);
      if (parsed !== null) syncStartInput(parsed);
      else startInput.value = formatTimeCode(draftStart);
    });

    const startSteps = el("div", "mz-trim-step-group");
    for (const delta of [-5, -1, -0.5, -0.1, 0.1, 0.5, 1, 5]) {
      const isFine = Math.abs(delta) < 1;
      const b = el("button", "mz-trim-step-btn" + (isFine ? " is-fine" : ""), delta > 0 ? `+${delta}s` : `${delta}s`);
      b.type = "button";
      b.onclick = () => {
        const cur = parseFlexibleTimeInput(startInput.value);
        syncStartInput((cur !== null ? cur : draftStart) + delta);
      };
      startSteps.appendChild(b);
    }

    const setCurStartBtn = el("button", "mz-pl-mini-btn", T("plTrimSetCurrent"));
    setCurStartBtn.type = "button";
    setCurStartBtn.onclick = () => {
      const t = getLiveVideoTimeFor(item.video_id);
      if (t !== null) syncStartInput(roundTenth(t));
      else notify("請先播放此首歌曲，即可直接抓取目前秒數");
    };

    const prevStartBtn = el("button", "mz-pl-mini-btn", `▶ ${T("plTrimPreviewStart")}`);
    prevStartBtn.type = "button";
    prevStartBtn.onclick = () => {
      const cur = parseFlexibleTimeInput(startInput.value);
      if (cur !== null) draftStart = cur;
      if (uiState.musicApp && typeof uiState.musicApp.previewSegment === "function") {
        uiState.musicApp.previewSegment(item.video_id, draftStart, draftStart + 10);
      }
    };

    startRow.append(startInput, startSteps, setCurStartBtn, prevStartBtn);
    panel.appendChild(startRow);

    // Row 2: End Point
    const endRow = el("div", "mz-trim-row");
    endRow.appendChild(el("span", "mz-trim-label", T("plTrimEndLabel")));
    const endInput = el("input", "mz-trim-time-input");
    endInput.type = "text";
    endInput.placeholder = "MM:SS";
    endInput.value = draftEnd !== null ? formatTimeCode(draftEnd) : "";
    endInput.setAttribute("aria-label", T("plTrimEndLabel"));

    const syncEndInput = (nextSec) => {
      if (nextSec === null) {
        draftEnd = null;
        endInput.value = "";
        return;
      }
      draftEnd = Math.max(roundTenth(draftStart + 0.1), roundTenth(Number(nextSec) || 0));
      endInput.value = formatTimeCode(draftEnd);
    };
    endInput.addEventListener("change", () => {
      if (!endInput.value.trim()) {
        syncEndInput(null);
        return;
      }
      const parsed = parseFlexibleTimeInput(endInput.value);
      if (parsed !== null) syncEndInput(parsed);
      else endInput.value = draftEnd !== null ? formatTimeCode(draftEnd) : "";
    });

    const endSteps = el("div", "mz-trim-step-group");
    for (const delta of [-5, -1, -0.5, -0.1, 0.1, 0.5, 1, 5]) {
      const isFine = Math.abs(delta) < 1;
      const b = el("button", "mz-trim-step-btn" + (isFine ? " is-fine" : ""), delta > 0 ? `+${delta}s` : `${delta}s`);
      b.type = "button";
      b.onclick = () => {
        const cur = parseFlexibleTimeInput(endInput.value);
        const anchor = cur !== null ? cur : draftEnd !== null ? draftEnd : draftStart + 210;
        syncEndInput(anchor + delta);
      };
      endSteps.appendChild(b);
    }

    const setCurEndBtn = el("button", "mz-pl-mini-btn", T("plTrimSetCurrent"));
    setCurEndBtn.type = "button";
    setCurEndBtn.onclick = () => {
      const t = getLiveVideoTimeFor(item.video_id);
      if (t !== null) syncEndInput(roundTenth(t));
      else notify("請先播放此首歌曲，即可直接抓取目前秒數");
    };

    const prevEndBtn = el("button", "mz-pl-mini-btn", `▶ ${T("plTrimPreviewEnd")}`);
    prevEndBtn.type = "button";
    prevEndBtn.onclick = () => {
      const curS = parseFlexibleTimeInput(startInput.value);
      if (curS !== null) draftStart = curS;
      const curE = parseFlexibleTimeInput(endInput.value);
      if (curE !== null) draftEnd = curE;
      if (draftEnd === null || draftEnd <= draftStart) {
        notify("請先設定訖點秒數再試聽結尾");
        return;
      }
      if (uiState.musicApp && typeof uiState.musicApp.previewSegment === "function") {
        const seekFrom = Math.max(draftStart, draftEnd - 5);
        uiState.musicApp.previewSegment(item.video_id, seekFrom, draftEnd);
      }
    };

    endRow.append(endInput, endSteps, setCurEndBtn, prevEndBtn);
    panel.appendChild(endRow);

    // Footer: hint + Reset + Save
    const footer = el("div", "mz-trim-footer");
    footer.appendChild(el("p", "mz-trim-hint", T("plTrimHint")));

    const act = el("div", "mz-trim-actions");
    const resetBtn = el("button", "mz-btn mz-btn-sm", T("plTrimReset"));
    resetBtn.type = "button";
    resetBtn.onclick = async () => {
      resetBtn.disabled = true;
      const r = await apiFetch(
        `/api/user/playlists/${encodeURIComponent(bundle.playlist.id)}/items/${encodeURIComponent(item.id)}`,
        {
          method: "PATCH",
          json: { custom_start_seconds: null, custom_end_seconds: null },
        }
      );
      resetBtn.disabled = false;
      if (r.ok && r.data && r.data.item) {
        replaceItemInBundle(bundle, r.data.item, r.data.playlist_summary);
        uiState.openTrimItemId = null;
        renderPlaylistsPanel();
        notify(T("plTrimResetToast"));
      }
    };

    const saveBtn = el("button", "mz-btn mz-btn-primary mz-btn-sm", T("plTrimSave"));
    saveBtn.type = "button";
    saveBtn.onclick = async () => {
      const parsedS = parseFlexibleTimeInput(startInput.value);
      if (parsedS === null) {
        notify("起點時間格式不正確（請輸入 MM:SS 或秒數）");
        return;
      }
      let parsedE = null;
      if (endInput.value.trim()) {
        parsedE = parseFlexibleTimeInput(endInput.value);
        if (parsedE === null) {
          notify("訖點時間格式不正確（請輸入 MM:SS 或秒數）");
          return;
        }
      }
      if (parsedE !== null && parsedE <= parsedS) {
        notify(T("plTrimInvalidRangeToast"));
        return;
      }

      const customStartPayload = parsedS === item.base_start_seconds ? null : parsedS;
      const customEndPayload =
        parsedE === null
          ? null
          : item.base_end_seconds !== null && parsedE === item.base_end_seconds
            ? null
            : parsedE;

      saveBtn.disabled = true;
      const r = await apiFetch(
        `/api/user/playlists/${encodeURIComponent(bundle.playlist.id)}/items/${encodeURIComponent(item.id)}`,
        {
          method: "PATCH",
          json: {
            custom_start_seconds: customStartPayload,
            custom_end_seconds: customEndPayload,
          },
        }
      );
      saveBtn.disabled = false;
      if (r.ok && r.data && r.data.item) {
        replaceItemInBundle(bundle, r.data.item, r.data.playlist_summary);
        uiState.openTrimItemId = null;
        renderPlaylistsPanel();
        notify(
          r.data.calibration_recorded
            ? T("plTrimSavedCalibratedToast")
            : T("plTrimSavedCustomToast")
        );
      } else {
        notify(`儲存失敗：${(r.data && r.data.error) || r.status}`);
      }
    };

    act.append(resetBtn, saveBtn);
    footer.appendChild(act);
    panel.appendChild(footer);
    return panel;
  }

  function replaceItemInBundle(bundle, updatedItem, summary) {
    bundle.items = bundle.items.map((x) => (x.id === updatedItem.id ? updatedItem : x));
    if (summary) {
      bundle.playlist.item_count = summary.itemCount;
      bundle.playlist.total_duration_seconds = summary.totalDuration;
      bundle.playlist.cover_video_id = summary.coverVideoId;
    }
    loadMyPlaylists(true).catch(() => {});
    syncActivePlaylistIfMatching(bundle);
  }

  function syncActivePlaylistIfMatching(bundle) {
    if (!uiState.musicApp) return;
    const st = uiState.musicApp.getState();
    if (st.activePlaylist && st.activePlaylist.playlist.id === bundle.playlist.id) {
      uiState.musicApp.refreshActivePlaylistBundle(bundle);
    }
  }

  function getLiveVideoTimeFor(videoId) {
    if (!uiState.musicApp || typeof uiState.musicApp.getCurrentPlaybackInfo !== "function") return null;
    const info = uiState.musicApp.getCurrentPlaybackInfo();
    if (!info || info.videoId !== videoId || !Number.isFinite(info.currentTime)) return null;
    return info.currentTime;
  }

  /* ---------------- Lifecycle & Bridge Binding ---------------- */

  function bindMusicApp(appBridge) {
    uiState.musicApp = appBridge;

    // Show user-friendly toast if redirected back with ?auth_error=...
    try {
      const params = new URLSearchParams(location.search || "");
      const authErr = params.get("auth_error");
      if (authErr) {
        const errMap = {
          discord_already_linked: "此 Discord 帳號已綁定在另一個 HoloDocchi 帳號，已取消綁定以避免資料遺失",
          google_already_linked: "此 Google 帳號已綁定在另一個 HoloDocchi 帳號，已取消綁定以避免資料遺失",
          link_requires_session: "請先登入帳號後再進行綁定",
          invalid_discord_state: "Discord 登入驗證已逾時，請重新點擊登入一次",
        };
        const msg = errMap[authErr] || `登入／綁定未完成（${authErr}）`;
        setTimeout(() => notify(msg, 6500), 120);
        params.delete("auth_error");
        const clean = `${location.pathname}${params.toString() ? `?${params.toString()}` : ""}${location.hash || ""}`;
        history.replaceState(null, "", clean);
      }
    } catch {
      // ignore
    }

    const topPlBtn = $("mzPlaylistsTrigger");
    if (topPlBtn) {
      topPlBtn.onclick = () => {
        openPlaylistsTab();
      };
    }

    const backdrop = $("mzPlaylistModal");
    if (backdrop) {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) backdrop.hidden = true;
      });
    }

    document.addEventListener("click", () => {
      if (uiState.authMenuOpen) {
        uiState.authMenuOpen = false;
        renderTopbarAuth();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (backdrop && !backdrop.hidden) backdrop.hidden = true;
        if (uiState.authMenuOpen) {
          uiState.authMenuOpen = false;
          renderTopbarAuth();
        }
      }
    });

    if (root.HoloUser && typeof root.HoloUser.subscribe === "function") {
      root.HoloUser.subscribe((u) => {
        if (typeof u.discord_configured === "boolean") {
          uiState.discordConfigured = u.discord_configured;
        }
        renderTopbarAuth();
        if (u.authenticated) {
          loadMyPlaylists(false).then(() => {
            if (appBridge.getState().viewTab === "playlists") {
              renderPlaylistsPanel();
            }
          });
        } else {
          uiState.myPlaylists = [];
          uiState.playlistsLoaded = false;
          updatePlaylistCountsUI();
          if (appBridge.getState().viewTab === "playlists" && !uiState.editingPlaylist) {
            renderPlaylistsPanel();
          }
        }
      });
    }

    renderTopbarAuth();
    if (isAuthenticated()) {
      loadMyPlaylists(false);
    }
  }

  root.HoloMusicPlaylists = Object.freeze({
    ...PLAYLIST_CORE_API,
    ownedDraftSource() {
      const b = uiState.editingPlaylist;
      return isAuthenticated() && b?.playlist?.is_owner ? structuredClone(b) : null;
    },
    async createPrivateCopy(request) {
      if (!isAuthenticated()) return { ok:false, status:401 };
      const res = await apiFetch("/api/user/playlists", {
        method:"POST",
        json:{ title:request.title, visibility:"private", initial_items:request.initial_items },
      });
      if (res.ok) {
        uiState.playlistsLoaded = false;
        void loadMyPlaylists(true).then(renderPlaylistsPanel).catch(() => {});
      }
      return res;
    },
    bindMusicApp,
    createAddTrackButton,
    createBulkAddStreamButton,
    openAddTrackModal,
    openBulkAddTracksModal,
    openPlaylistById,
    openPlaylistEditor,
    renderPlaylistsPanel,
    renderTopbarAuth,
  });
})(typeof window !== "undefined" ? window : globalThis);
