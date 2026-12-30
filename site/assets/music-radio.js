/* HoloDocchi Music — Phase 2: 24H Marathon & DJ Live Sync Radio Client Module
 *
 * Features:
 * - Pure deterministic clock-offset & drift reconciliation core (`RADIO_CORE_API`), exported
 *   both for Node unit tests and browser runtime.
 * - Dual-mode synchronized listening:
 *     1. `marathon_24h`: 24/7 continuous loop computed from `epoch_start_sec` + server clock offset.
 *     2. `dj_live`: live DJ room with real-time track jump, scrub, pause/resume, playlist hot-swap,
 *        and seamless zero-jump handoff into `marathon_24h`.
 * - Hibernatable WebSocket real-time transport (`/api/radio/rooms/:id/ws`) with automatic
 *   exponential-backoff reconnect + transparent HTTP `/state` polling fallback.
 * - Strictly CSP-compliant (`script-src 'self'`, `style-src 'self'`; zero dynamic HTML injection,
 *   zero eval, zero inline style attributes).
 */
(function (root) {
  "use strict";

  const DRIFT_SOFT_TOLERANCE_SEC = 4.0;
  const DRIFT_HARD_RESYNC_SEC = 8.0;
  const RESYNC_COOLDOWN_MS = 15000;
  const TRACK_LOAD_GRACE_MS = 8000;
  const PAUSE_IGNORE_AFTER_SWITCH_MS = 3500;
  const DEFAULT_OPEN_DURATION_SEC = 240;
  const REACTIONS = ["💙", "🩷", "💛", "🔥", "👏", "♪"];

  /* ---------------- Pure Core (Exported for Node Unit Tests) ---------------- */

  function computeClockOffsetMs(clientSentMs, clientRecvMs, serverNowMs, prevOffsetMs) {
    const sent = Number(clientSentMs);
    const recv = Number(clientRecvMs);
    const srv = Number(serverNowMs);
    if (!Number.isFinite(srv) || !Number.isFinite(recv)) {
      return Number.isFinite(prevOffsetMs) ? prevOffsetMs : 0;
    }
    const rtt = Number.isFinite(sent) && recv >= sent ? recv - sent : 0;
    const midpointClient = recv - rtt / 2;
    const sampleOffset = srv - midpointClient;
    if (!Number.isFinite(prevOffsetMs) || prevOffsetMs === null) {
      return Math.round(sampleOffset);
    }
    // Smooth EMA to reject network jitter spikes
    return Math.round(prevOffsetMs * 0.7 + sampleOffset * 0.3);
  }

  function buildClientTimeline(items) {
    const segments = [];
    let cursorOffset = 0;
    const list = Array.isArray(items) ? items : [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      const roundTenth = (v) => Math.round(Number(v) * 10) / 10;
      const baseStart = Math.max(0, roundTenth(it.base_start_seconds ?? it.start_seconds ?? 0));
      const rawBaseEnd = it.base_end_seconds !== undefined ? it.base_end_seconds : it.end_seconds;
      const baseEnd =
        rawBaseEnd !== null && rawBaseEnd !== undefined && Number.isFinite(Number(rawBaseEnd))
          ? Math.max(roundTenth(baseStart + 0.1), roundTenth(rawBaseEnd))
          : null;
      const hasCustomStart =
        it.custom_start_seconds !== null &&
        it.custom_start_seconds !== undefined &&
        Number.isFinite(Number(it.custom_start_seconds));
      const hasCustomEnd =
        it.custom_end_seconds !== null &&
        it.custom_end_seconds !== undefined &&
        Number.isFinite(Number(it.custom_end_seconds));
      const effectiveStart = hasCustomStart ? Math.max(0, roundTenth(it.custom_start_seconds)) : baseStart;
      let effectiveEnd = hasCustomEnd ? roundTenth(it.custom_end_seconds) : baseEnd;
      if (effectiveEnd !== null && effectiveEnd <= effectiveStart) {
        effectiveEnd = baseEnd !== null && baseEnd > effectiveStart ? baseEnd : null;
      }
      const dur =
        effectiveEnd !== null && effectiveEnd > effectiveStart
          ? effectiveEnd - effectiveStart
          : DEFAULT_OPEN_DURATION_SEC;

      segments.push({
        index: i,
        item: it,
        effectiveStart,
        effectiveEnd,
        isCustomStart: hasCustomStart,
        isCustomEnd: hasCustomEnd,
        durationSeconds: dur,
        offsetStartSec: cursorOffset,
        offsetEndSec: cursorOffset + dur,
      });
      cursorOffset += dur;
    }
    return {
      totalDurationSeconds: cursorOffset,
      segments,
    };
  }

  function resolveClientRadioPosition(timeline, snapshot, estimatedServerNowMs) {
    if (!timeline || !Array.isArray(timeline.segments) || timeline.segments.length === 0 || timeline.totalDurationSeconds <= 0) {
      return null;
    }
    const snap = snapshot && typeof snapshot === "object" ? snapshot : {};
    const mode = snap.mode === "dj_live" ? "dj_live" : "marathon_24h";
    const total = timeline.totalDurationSeconds;

    if (mode === "dj_live") {
      const dj = snap.dj_state && typeof snap.dj_state === "object" ? snap.dj_state : {};
      const clampedIdx = Math.max(0, Math.min(timeline.segments.length - 1, Number(dj.cursor || 0)));
      const anchorSeg = timeline.segments[clampedIdx];
      const rawAnchorSeek =
        dj.anchor_seek_sec !== undefined && dj.anchor_seek_sec !== null && Number.isFinite(Number(dj.anchor_seek_sec))
          ? Number(dj.anchor_seek_sec)
          : anchorSeg.effectiveStart;
      const withinAnchor = Math.max(0, Math.min(anchorSeg.durationSeconds - 0.01, rawAnchorSeek - anchorSeg.effectiveStart));

      if (dj.paused) {
        return {
          index: anchorSeg.index,
          item: anchorSeg.item,
          segment: anchorSeg,
          seekSeconds: anchorSeg.effectiveStart + withinAnchor,
          paused: true,
          mode: "dj_live",
        };
      }

      const anchorMs = Number.isFinite(Number(dj.anchor_server_ms)) ? Number(dj.anchor_server_ms) : estimatedServerNowMs;
      const elapsedSec = Math.max(0, (Number(estimatedServerNowMs) - anchorMs) / 1000);
      const cyclePos = (((anchorSeg.offsetStartSec + withinAnchor + elapsedSec) % total) + total) % total;

      for (const seg of timeline.segments) {
        if (cyclePos >= seg.offsetStartSec && cyclePos < seg.offsetEndSec) {
          return {
            index: seg.index,
            item: seg.item,
            segment: seg,
            seekSeconds: seg.effectiveStart + (cyclePos - seg.offsetStartSec),
            paused: false,
            mode: "dj_live",
          };
        }
      }
    }

    // Default: marathon_24h deterministic wall-clock coordinate
    const epochSec = Number(snap.epoch_start_sec || 0);
    const rawElapsed = Number(estimatedServerNowMs) / 1000 - epochSec;
    const cyclePos = ((rawElapsed % total) + total) % total;

    for (const seg of timeline.segments) {
      if (cyclePos >= seg.offsetStartSec && cyclePos < seg.offsetEndSec) {
        return {
          index: seg.index,
          item: seg.item,
          segment: seg,
          seekSeconds: seg.effectiveStart + (cyclePos - seg.offsetStartSec),
          paused: false,
          mode: "marathon_24h",
        };
      }
    }
    const first = timeline.segments[0];
    return {
      index: 0,
      item: first.item,
      segment: first,
      seekSeconds: first.effectiveStart,
      paused: false,
      mode,
    };
  }

  function evaluatePlayerDrift(params) {
    const {
      currentVideoId,
      currentCursor,
      currentTimeSec,
      isPlaying,
      isBuffering,
      localPausedFollow,
      targetPos,
      forceTight,
      lastSeekAtMs,
      lastTrackSwitchAtMs,
      nowMs,
    } = params;

    if (!targetPos || !targetPos.item) {
      return { action: "none", driftSeconds: 0, targetSeekSeconds: 0 };
    }
    if (localPausedFollow && !forceTight) {
      return {
        action: "local_hold",
        driftSeconds: Number.isFinite(currentTimeSec) ? currentTimeSec - targetPos.seekSeconds : 0,
        targetSeekSeconds: targetPos.seekSeconds,
      };
    }

    // 1. Different track index or different YouTube video -> switch track immediately
    if (currentVideoId !== targetPos.item.video_id || currentCursor !== targetPos.index) {
      return {
        action: "load_track",
        index: targetPos.index,
        item: targetPos.item,
        targetSeekSeconds: targetPos.seekSeconds,
        paused: Boolean(targetPos.paused),
        driftSeconds: 0,
      };
    }

    // 2. Host paused the room -> pause listener's player and align
    if (targetPos.paused) {
      const drift = Number.isFinite(currentTimeSec) ? currentTimeSec - targetPos.seekSeconds : 0;
      if (isPlaying) {
        return {
          action: "pause",
          targetSeekSeconds: targetPos.seekSeconds,
          driftSeconds: drift,
        };
      }
      if (forceTight && Math.abs(drift) > 0.6) {
        return {
          action: "seek",
          targetSeekSeconds: targetPos.seekSeconds,
          driftSeconds: drift,
        };
      }
      return { action: "none", driftSeconds: drift, targetSeekSeconds: targetPos.seekSeconds };
    }

    // 3. Room is playing: check drift (prioritize uninterrupted audio playback!)
    if (!Number.isFinite(currentTimeSec)) {
      return { action: "none", driftSeconds: 0, targetSeekSeconds: targetPos.seekSeconds };
    }

    const drift = currentTimeSec - targetPos.seekSeconds;
    const absDrift = Math.abs(drift);

    // Never interrupt YouTube while it is actively buffering or right after loading a new track
    if (!forceTight) {
      if (isBuffering) {
        return {
          action: "none",
          driftSeconds: drift,
          withinSoftTolerance: absDrift <= DRIFT_SOFT_TOLERANCE_SEC,
          targetSeekSeconds: targetPos.seekSeconds,
        };
      }
      if (lastTrackSwitchAtMs && nowMs - lastTrackSwitchAtMs < TRACK_LOAD_GRACE_MS) {
        return {
          action: "none",
          driftSeconds: drift,
          withinSoftTolerance: absDrift <= DRIFT_SOFT_TOLERANCE_SEC,
          targetSeekSeconds: targetPos.seekSeconds,
        };
      }
    }

    const threshold = forceTight ? 1.2 : DRIFT_HARD_RESYNC_SEC;
    const cooldownOk = forceTight || !lastSeekAtMs || nowMs - lastSeekAtMs >= RESYNC_COOLDOWN_MS;

    if (!isPlaying && forceTight) {
      return {
        action: "resume_and_seek",
        targetSeekSeconds: targetPos.seekSeconds,
        driftSeconds: drift,
      };
    }

    if (absDrift > threshold && cooldownOk) {
      return {
        action: "seek",
        targetSeekSeconds: targetPos.seekSeconds,
        driftSeconds: drift,
      };
    }

    return {
      action: "none",
      driftSeconds: drift,
      withinSoftTolerance: absDrift <= DRIFT_SOFT_TOLERANCE_SEC,
      targetSeekSeconds: targetPos.seekSeconds,
    };
  }

  const RADIO_CORE_API = {
    DRIFT_SOFT_TOLERANCE_SEC,
    DRIFT_HARD_RESYNC_SEC,
    RESYNC_COOLDOWN_MS,
    REACTIONS,
    computeClockOffsetMs,
    buildClientTimeline,
    resolveClientRadioPosition,
    evaluatePlayerDrift,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = RADIO_CORE_API;
    return;
  }
  root.__HOLODOCCHI_MUSIC_RADIO_CORE__ = RADIO_CORE_API;

  /* ---------------- Browser UI & WebSocket / Fallback Integration ---------------- */

  const $ = (id) => document.getElementById(id);
  const I18N = () => root.HoloDocchiMusicI18n || { t: (k) => k };
  const T = (key, vars) => I18N().t(key, vars);

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function formatDurationShort(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const mm = String(m).padStart(2, "0");
    const ss = String(r).padStart(2, "0");
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  const radioState = {
    musicApp: null,
    publicRooms: [],
    myRooms: [],
    roomsLoaded: false,
    clockOffsetMs: null,
    activeRoom: null, // serialized room object
    activeItems: [],
    activeTimeline: null,
    syncSnapshot: null,
    listenerCount: 0,
    ws: null,
    wsConnected: false,
    wsReconnectTimer: null,
    wsReconnectAttempts: 0,
    pingTimer: null,
    fallbackPollTimer: null,
    lobbyRefreshTimer: null,
    lastAutoSeekAtMs: 0,
    lastTrackSwitchAtMs: 0,
    switchingTrack: false,
    localPausedFollow: false,
    lastDriftSec: 0,
    reactionCounts: {},
    chatMessages: [],
    chatUnread: 0,
    chatTabOpen: false,
    chatDisplayName: "",
    chatEditingName: false,
  };

  function estimatedServerNowMs() {
    return Date.now() + (Number.isFinite(radioState.clockOffsetMs) ? radioState.clockOffsetMs : 0);
  }

  function isAuthenticated() {
    return Boolean(root.HoloUser && root.HoloUser.getState().authenticated);
  }

  function notify(msg) {
    if (radioState.musicApp && typeof radioState.musicApp.showToast === "function") {
      radioState.musicApp.showToast(msg);
    }
  }

  async function apiFetch(path, options) {
    const opts = options || {};
    const headers = { ...(opts.headers || {}) };
    if (opts.json !== undefined) headers["content-type"] = "application/json";
    const sentAt = Date.now();
    const res = await fetch(path, {
      method: opts.method || "GET",
      credentials: "same-origin",
      headers,
      body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined,
    });
    const recvAt = Date.now();
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (data && Number.isFinite(Number(data.server_now_ms))) {
      radioState.clockOffsetMs = computeClockOffsetMs(
        sentAt,
        recvAt,
        Number(data.server_now_ms),
        radioState.clockOffsetMs
      );
    }
    return { ok: res.ok, status: res.status, data };
  }

  /* ---------------- Lobby Discovery & Create Room Modal ---------------- */

  async function loadRadioLobby(force = false) {
    if (radioState.roomsLoaded && !force) return radioState.publicRooms;
    const reqs = [apiFetch("/api/radio/rooms")];
    if (isAuthenticated()) {
      reqs.push(apiFetch("/api/radio/rooms?mine=1"));
    }
    const [pubRes, mineRes] = await Promise.all(reqs);
    if (pubRes && pubRes.ok && pubRes.data && Array.isArray(pubRes.data.rooms)) {
      radioState.publicRooms = pubRes.data.rooms;
      radioState.roomsLoaded = true;
    }
    if (mineRes && mineRes.ok && mineRes.data && Array.isArray(mineRes.data.rooms)) {
      radioState.myRooms = mineRes.data.rooms;
    } else if (!isAuthenticated()) {
      radioState.myRooms = [];
    }
    updateRadioCountBadges();
    return radioState.publicRooms;
  }

  function renderRadioLiveStrip() {
    const section = $("mzRadioLiveStripSection");
    const list = $("mzRadioLiveStripList");
    if (!section || !list) return;
    const rooms = Array.isArray(radioState.publicRooms) ? radioState.publicRooms : [];
    if (!rooms.length) {
      section.hidden = true;
      list.replaceChildren();
      return;
    }
    list.replaceChildren();
    rooms.slice(0, 8).forEach((room) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mz-radio-pill";
      const dot = document.createElement("span");
      dot.className = "mz-radio-pill-dot";
      dot.setAttribute("aria-hidden", "true");
      const title = document.createElement("span");
      title.className = "mz-radio-pill-title";
      title.textContent = room.title || "同步電台";
      const meta = document.createElement("span");
      meta.className = "mz-radio-pill-meta";
      const listeners = Number(room.listener_count || 0);
      meta.textContent = listeners > 0 ? `${listeners}人在線 · 加入` : "加入";
      btn.append(dot, title, meta);
      btn.onclick = () => joinRadioRoom(room.id, { pushHistory: true });
      list.appendChild(btn);
    });
    const allBtn = $("mzRadioLiveStripAll");
    if (allBtn) {
      allBtn.onclick = () => openRadioTab();
    }
    section.hidden = false;
  }

  function updateRadioCountBadges() {
    const liveCount = Array.isArray(radioState.publicRooms) ? radioState.publicRooms.length : 0;
    const cntEl = $("mzTabRadioCount");
    if (cntEl) {
      cntEl.textContent = String(liveCount);
    }
    const topBtn = $("mzRadioTrigger");
    if (topBtn) {
      topBtn.classList.toggle("is-on-air", Boolean(radioState.activeRoom));
      topBtn.classList.toggle("has-live-rooms", liveCount > 0);
    }
    document.querySelectorAll(".mz-dock-radio-count").forEach((el) => {
      if (liveCount > 0) {
        el.textContent = String(liveCount);
        el.hidden = false;
      } else {
        el.textContent = "";
        el.hidden = true;
      }
    });
    document.querySelectorAll(".mz-dock-live-dot").forEach((dot) => {
      dot.hidden = liveCount === 0;
    });
    renderRadioLiveStrip();
  }

  function openRadioTab() {
    if (radioState.musicApp && typeof radioState.musicApp.switchToRadioTab === "function") {
      radioState.musicApp.switchToRadioTab();
    }
  }

  let radioPanelRenderSeq = 0;

  async function renderRadioPanel() {
    const panel = $("mzRadioPanel");
    if (!panel) return;
    const seq = ++radioPanelRenderSeq;
    panel.replaceChildren();

    const hero = el("div", "mz-radio-hero");
    const copy = el("div", "mz-radio-hero-copy");
    const hTitle = el("h2", "mz-radio-hero-title");
    hTitle.append(el("span", "mz-radio-dot"), el("span", "", T("radioHeroTitle")));
    copy.appendChild(hTitle);
    copy.appendChild(el("p", "mz-radio-hero-sub", T("radioHeroSub")));

    const actions = el("div", "mz-radio-hero-actions");
    const refreshBtn = el("button", "mz-btn mz-btn-sm", T("radioRefreshBtn"));
    refreshBtn.type = "button";
    refreshBtn.onclick = async () => {
      await loadRadioLobby(true);
      renderRadioPanel();
    };
    actions.appendChild(refreshBtn);

    const createBtn = el("button", "mz-btn mz-btn-primary mz-btn-sm", T("radioCreateBtn"));
    createBtn.type = "button";
    createBtn.onclick = () => openCreateRadioModal(null);
    actions.appendChild(createBtn);

    hero.append(copy, actions);
    panel.appendChild(hero);

    await loadRadioLobby(false);
    if (seq !== radioPanelRenderSeq) return;

    // Merge user's unlisted/own rooms + public rooms without duplicates
    const seen = new Set();
    const combined = [];
    for (const r of [...radioState.myRooms, ...radioState.publicRooms]) {
      if (r && r.id && !seen.has(r.id)) {
        seen.add(r.id);
        combined.push(r);
      }
    }

    if (combined.length === 0) {
      const empty = el("div", "mz-pl-callout");
      empty.appendChild(el("h3", "mz-pl-callout-title", T("radioEmptyTitle")));
      empty.appendChild(el("p", "mz-pl-callout-desc", T("radioEmptyDesc")));
      const btns = el("div", "mz-pl-callout-actions");
      const startBtn = el("button", "mz-btn mz-btn-primary", T("radioCreateBtn"));
      startBtn.type = "button";
      startBtn.onclick = () => openCreateRadioModal(null);
      btns.appendChild(startBtn);
      empty.appendChild(btns);
      panel.appendChild(empty);
      return;
    }

    const grid = el("div", "mz-radio-grid");
    for (const room of combined) {
      const isCurrent = Boolean(radioState.activeRoom && radioState.activeRoom.id === room.id);
      const card = el("article", "mz-radio-card" + (isCurrent ? " is-joined" : ""));

      const cover = el("div", "mz-radio-cover");
      const vid = (room.now_playing && room.now_playing.video_id) || room.cover_video_id;
      if (vid) {
        const img = el("img", "mz-radio-cover-img");
        const vidEnc = encodeURIComponent(vid);
        img.src = `https://i.ytimg.com/vi/${vidEnc}/hq720.jpg`;
        img.alt = room.title;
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
      }
      const modeBadge = el(
        "span",
        "mz-radio-mode-badge" + (room.mode === "dj_live" ? " is-dj" : ""),
        room.mode === "dj_live" ? T("radioModeDjBadge") : T("radioMode24hBadge")
      );
      cover.appendChild(modeBadge);

      const liveCount = isCurrent ? Math.max(1, radioState.listenerCount) : Math.max(0, Number(room.listener_count || 0));
      cover.appendChild(
        el("span", "mz-radio-listeners-badge", T("radioListenersCount", { count: liveCount }))
      );
      cover.onclick = () => joinRadioRoom(room.id, { pushHistory: true });

      const body = el("div", "mz-radio-card-body");
      body.appendChild(el("h3", "mz-radio-card-title", room.title));
      const hostLine = room.owner_name
        ? `${T("radioHostPrefix")}：${room.owner_name} · ${room.item_count} 首`
        : `${room.item_count} 首 · 約 ${formatDurationShort(room.total_duration_seconds)}`;
      body.appendChild(el("div", "mz-radio-card-host", hostLine));

      if (room.now_playing && room.now_playing.title) {
        const nowBox = el("div", "mz-radio-now-box");
        nowBox.appendChild(el("span", "mz-radio-now-label", T("radioNowPlayingLabel")));
        nowBox.appendChild(el("div", "mz-radio-now-song", `♪ ${room.now_playing.title}`));
        if (room.now_playing.channel_name) {
          nowBox.appendChild(el("div", "mz-radio-now-sub", room.now_playing.channel_name));
        }
        body.appendChild(nowBox);
      }

      const act = el("div", "mz-radio-card-actions");
      const joinBtn = el(
        "button",
        "mz-btn mz-btn-primary mz-btn-sm",
        isCurrent ? T("radioListeningNowBtn") : `🎧 ${T("radioJoinBtn")}`
      );
      joinBtn.type = "button";
      joinBtn.onclick = () => joinRadioRoom(room.id, { pushHistory: true });
      act.appendChild(joinBtn);

      const shareBtn = el("button", "mz-btn mz-btn-sm", T("plShareBtn"));
      shareBtn.type = "button";
      shareBtn.onclick = () => copyRadioShareLink(room);
      act.appendChild(shareBtn);

      if (room.is_host) {
        const closeRoomBtn = el("button", "mz-pl-mini-btn is-danger", T("radioEndBtn"));
        closeRoomBtn.type = "button";
        closeRoomBtn.onclick = async () => {
          if (!window.confirm(T("radioEndConfirm", { title: room.title }))) return;
          const r = await apiFetch(`/api/radio/rooms/${encodeURIComponent(room.id)}`, { method: "DELETE" });
          if (r.ok) {
            if (radioState.activeRoom && radioState.activeRoom.id === room.id) {
              leaveRadioRoom({ silent: true });
            }
            await loadRadioLobby(true);
            renderRadioPanel();
            notify(T("radioEndedToast"));
          }
        };
        act.appendChild(closeRoomBtn);
      }

      body.appendChild(act);
      card.append(cover, body);
      grid.appendChild(card);
    }

    panel.appendChild(grid);
  }

  async function openCreateRadioModal(preselectedPlaylistId) {
    if (!isAuthenticated()) {
      if (root.HoloMusicPlaylists && typeof root.HoloMusicPlaylists.openPlaylistEditor === "function") {
        // Trigger shared login prompt
        const backdrop = $("mzPlaylistModal");
        if (backdrop) {
          backdrop.replaceChildren();
          const card = el("div", "mz-modal-card");
          card.onclick = (e) => e.stopPropagation();
          const head = el("div", "mz-modal-head");
          head.appendChild(el("h3", "mz-modal-title", T("radioCreateTitle")));
          const x = el("button", "mz-pl-mini-btn", "×");
          x.type = "button";
          x.onclick = () => {
            backdrop.hidden = true;
          };
          head.appendChild(x);
          card.appendChild(head);
          card.appendChild(el("p", "mz-trim-hint", T("radioLoginRequiredDesc")));
          const nextEnc = encodeURIComponent(location.pathname + location.search);
          const gBtn = el("a", "mz-btn mz-btn-primary", T("plSignInGoogle"));
          gBtn.href = `/auth/google/start?next=${nextEnc}`;
          card.appendChild(gBtn);
          const uState = root.HoloUser && typeof root.HoloUser.getState === "function" ? root.HoloUser.getState() : null;
          if (!uState || !uState.loaded || uState.discord_configured) {
            const dBtn = el("a", "mz-btn mz-btn-discord", T("plSignInDiscord"));
            dBtn.href = `/auth/discord/start?next=${nextEnc}`;
            card.appendChild(dBtn);
          }
          backdrop.appendChild(card);
          backdrop.hidden = false;
          return;
        }
      }
      return;
    }

    const plRes = await apiFetch("/api/user/playlists");
    const myPlaylists = (plRes.ok && plRes.data && Array.isArray(plRes.data.playlists) ? plRes.data.playlists : []).filter(
      (p) => Number(p.item_count || 0) > 0
    );

    const backdrop = $("mzPlaylistModal");
    if (!backdrop) return;
    backdrop.replaceChildren();

    const card = el("div", "mz-modal-card");
    card.onclick = (e) => e.stopPropagation();

    const head = el("div", "mz-modal-head");
    head.appendChild(el("h3", "mz-modal-title", T("radioCreateTitle")));
    const closeBtn = el("button", "mz-pl-mini-btn", "×");
    closeBtn.type = "button";
    closeBtn.onclick = () => {
      backdrop.hidden = true;
    };
    head.appendChild(closeBtn);
    card.appendChild(head);

    if (myPlaylists.length === 0) {
      card.appendChild(el("p", "mz-trim-hint", T("radioNeedNonEmptyPlaylist")));
      const goPlBtn = el("button", "mz-btn mz-btn-primary", T("tabPlaylists"));
      goPlBtn.type = "button";
      goPlBtn.onclick = () => {
        backdrop.hidden = true;
        if (radioState.musicApp) radioState.musicApp.switchToPlaylistsTab();
      };
      card.appendChild(goPlBtn);
      backdrop.appendChild(card);
      backdrop.hidden = false;
      return;
    }

    // Playlist selector
    const fPl = el("div", "mz-pl-field");
    fPl.appendChild(el("label", "", T("radioSelectPlaylistLabel")));
    const selPl = el("select", "mz-pl-select");
    for (const pl of myPlaylists) {
      const opt = el("option", "", `${pl.title}（${pl.item_count} 首）`);
      opt.value = pl.id;
      if (preselectedPlaylistId && pl.id === preselectedPlaylistId) opt.selected = true;
      selPl.appendChild(opt);
    }
    fPl.appendChild(selPl);

    // Room title
    const fTitle = el("div", "mz-pl-field");
    fTitle.appendChild(el("label", "", T("radioRoomTitleLabel")));
    const inTitle = el("input", "mz-pl-input");
    inTitle.type = "text";
    inTitle.maxLength = 80;
    const syncDefaultTitle = () => {
      const chosen = myPlaylists.find((p) => p.id === selPl.value) || myPlaylists[0];
      if (chosen) inTitle.value = `${chosen.title} 電台`;
    };
    syncDefaultTitle();
    selPl.onchange = syncDefaultTitle;
    fTitle.appendChild(inTitle);

    // Optional host nickname (never exposes Google real name)
    const uStateNow = root.HoloUser ? root.HoloUser.getState() : null;
    const savedNick = String(uStateNow?.user?.settings?.display_name || "").trim();
    const fNick = el("div", "mz-pl-field");
    fNick.appendChild(el("label", "", "台主暱稱（選填）"));
    const inNick = el("input", "mz-pl-input");
    inNick.type = "text";
    inNick.maxLength = 30;
    inNick.value = savedNick;
    inNick.placeholder = "留空則使用 Discord 名稱或隱藏（不會顯示 Google 實名）";
    fNick.appendChild(inNick);

    // Mode selector: marathon_24h vs dj_live
    const fMode = el("div", "mz-pl-field");
    fMode.appendChild(el("label", "", T("radioModeSelectLabel")));
    const selMode = el("select", "mz-pl-select");
    for (const [val, lbl] of [
      ["marathon_24h", T("radioMode24hOption")],
      ["dj_live", T("radioModeDjOption")],
    ]) {
      const opt = el("option", "", lbl);
      opt.value = val;
      selMode.appendChild(opt);
    }
    fMode.appendChild(selMode);

    // Visibility selector: public vs unlisted
    const fVis = el("div", "mz-pl-field");
    fVis.appendChild(el("label", "", T("radioVisSelectLabel")));
    const selVis = el("select", "mz-pl-select");
    for (const [val, lbl] of [
      ["public", T("radioVisPublic")],
      ["unlisted", T("radioVisUnlisted")],
    ]) {
      const opt = el("option", "", lbl);
      opt.value = val;
      selVis.appendChild(opt);
    }
    fVis.appendChild(selVis);

    const voiceEnabled = Boolean(root.HoloMusicVoice);
    let fDiscord = null;
    let inDiscordUrl = null;
    if (voiceEnabled) {
      fDiscord = el("div", "mz-pl-field");
      fDiscord.appendChild(el("label", "", "Discord 語音聊天室連結（選填，或開台後開啟網頁麥克風）"));
      inDiscordUrl = el("input", "mz-pl-input");
      inDiscordUrl.type = "url";
      inDiscordUrl.placeholder = "https://discord.gg/...（選填）";
      fDiscord.appendChild(inDiscordUrl);
    }

    card.appendChild(el("p", "mz-trim-hint", T("radioComplianceNote")));

    const launchBtn = el("button", "mz-btn mz-btn-primary", `🔴 ${T("radioLaunchNowBtn")}`);
    launchBtn.type = "button";
    launchBtn.onclick = async () => {
      const title = inTitle.value.trim();
      if (!title) {
        inTitle.focus();
        return;
      }
      launchBtn.disabled = true;
      const nextNick = inNick.value.trim();
      if (nextNick !== savedNick && root.HoloUser && typeof root.HoloUser.updateSettings === "function") {
        await root.HoloUser.updateSettings({ settings: { display_name: nextNick } }).catch(() => {});
      }
      const res = await apiFetch("/api/radio/rooms", {
        method: "POST",
        json: {
          playlist_id: selPl.value,
          title,
          mode: selMode.value,
          visibility: selVis.value,
          voice_source: inDiscordUrl && inDiscordUrl.value.trim() ? "discord" : "none",
          voice_config: inDiscordUrl && inDiscordUrl.value.trim() ? { discord_invite_url: inDiscordUrl.value.trim() } : {},
          upgrade_playlist_visibility: true,
        },
      });
      backdrop.hidden = true;
      if (res.ok && res.data && res.data.room) {
        await loadRadioLobby(true);
        await activateLoadedRoom(res.data, { pushHistory: true });
        notify(T("radioCreatedToast", { title: res.data.room.title }));
      } else {
        notify(`開台失敗：${(res.data && res.data.error) || res.status}`);
      }
    };

    card.append(fPl, fTitle, fNick, fMode, fVis);
    if (fDiscord) card.appendChild(fDiscord);
    card.appendChild(launchBtn);
    backdrop.appendChild(card);
    backdrop.hidden = false;
  }

  /* ---------------- Joining, WebSocket Transport & Drift Sync Engine ---------------- */

  async function joinRadioRoom(roomId, opts = {}) {
    if (!roomId) return null;
    const res = await apiFetch(`/api/radio/rooms/${encodeURIComponent(roomId)}`);
    if (!res.ok || !res.data || !res.data.room) {
      notify(res.status === 404 ? T("radioNotFoundToast") : "無法連線至此電台房間");
      return null;
    }
    if (res.data.room.status !== "live") {
      notify(T("radioAlreadyEndedToast"));
      return null;
    }
    return activateLoadedRoom(res.data, opts);
  }

  async function activateLoadedRoom(payload, opts = {}) {
    teardownTransports();

    const room = payload.room;
    const items = Array.isArray(payload.items) ? payload.items : [];
    if (items.length === 0) {
      notify("此電台歌單目前沒有曲目");
      return null;
    }

    radioState.activeRoom = room;
    radioState.activeItems = items;
    radioState.activeTimeline = buildClientTimeline(items);
    radioState.syncSnapshot = payload.sync_snapshot;
    radioState.listenerCount = Math.max(1, Number(room.listener_count || 1));
    radioState.localPausedFollow = false;
    radioState.reactionCounts = {};
    radioState.chatMessages = [];
    radioState.chatUnread = 0;
    radioState.chatTabOpen = false;
    updateChatUnreadBadge();
    radioState.lastAutoSeekAtMs = Date.now();

    if (root.HoloMusicVoice && typeof root.HoloMusicVoice.attachRoomSession === "function") {
      root.HoloMusicVoice.attachRoomSession(room, {
        musicApp: radioState.musicApp,
        sendWs: sendWsJson,
        notify,
        patchRoom: async (patchBody) => {
          const r = await apiFetch(`/api/radio/rooms/${encodeURIComponent(room.id)}`, {
            method: "PATCH",
            json: patchBody,
          });
          if (r.ok && r.data && r.data.room) {
            radioState.activeRoom = r.data.room;
          }
          return r;
        },
      });
    }

    updateRadioCountBadges();
    renderLiveRadioBar();

    const targetPos = resolveClientRadioPosition(
      radioState.activeTimeline,
      radioState.syncSnapshot,
      estimatedServerNowMs()
    );

    if (radioState.musicApp && targetPos) {
      radioState.switchingTrack = true;
      try {
        await radioState.musicApp.startSyncRadioPlayback(
          {
            room,
            items,
            cursor: targetPos.index,
            seekSeconds: targetPos.seekSeconds,
            paused: targetPos.paused,
          },
          { pushHistory: Boolean(opts.pushHistory) }
        );
      } finally {
        radioState.switchingTrack = false;
      }
    }

    connectRoomWebSocket(room.id, Boolean(payload.ws_supported));
    startFallbackStatePolling(room.id);
    return room;
  }

  function connectRoomWebSocket(roomId, wsSupported) {
    if (!wsSupported || typeof WebSocket === "undefined") {
      radioState.wsConnected = false;
      renderLiveRadioBar();
      return;
    }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${location.host}/api/radio/rooms/${encodeURIComponent(roomId)}/ws`;

    let ws;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      radioState.wsConnected = false;
      return;
    }
    radioState.ws = ws;

    ws.addEventListener("open", () => {
      if (radioState.ws !== ws) return;
      radioState.wsConnected = true;
      radioState.wsReconnectAttempts = 0;
      sendWsJson({ type: "ping", client_sent_ms: Date.now() });
      if (radioState.pingTimer) clearInterval(radioState.pingTimer);
      // 45s keepalive/RTT ping (skip while tab is hidden to conserve Durable Object wakeups)
      radioState.pingTimer = setInterval(() => {
        if (typeof document !== "undefined" && document.hidden) return;
        sendWsJson({ type: "ping", client_sent_ms: Date.now() });
      }, 45000);
      renderLiveRadioBar();
    });

    ws.addEventListener("message", (ev) => {
      if (radioState.ws !== ws) return;
      handleWsMessage(ev.data);
    });

    ws.addEventListener("close", (ev) => {
      if (radioState.ws !== ws) return;
      radioState.wsConnected = false;
      if (radioState.pingTimer) {
        clearInterval(radioState.pingTimer);
        radioState.pingTimer = null;
      }
      renderLiveRadioBar();
      if (radioState.activeRoom && radioState.activeRoom.id === roomId && ev.reason !== "room_ended") {
        const delay = Math.min(12000, 1500 * Math.pow(1.6, radioState.wsReconnectAttempts));
        radioState.wsReconnectAttempts += 1;
        radioState.wsReconnectTimer = setTimeout(() => {
          if (radioState.activeRoom && radioState.activeRoom.id === roomId) {
            connectRoomWebSocket(roomId, true);
          }
        }, delay);
      }
    });

    ws.addEventListener("error", () => {
      radioState.wsConnected = false;
    });
  }

  function sendWsJson(obj) {
    if (!radioState.ws || radioState.ws.readyState !== 1) return false;
    try {
      radioState.ws.send(JSON.stringify(obj));
      return true;
    } catch {
      return false;
    }
  }

  async function handleWsMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(String(raw || ""));
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object" || !radioState.activeRoom) return;

    const recvMs = Date.now();
    // Only calibrate clockOffsetMs on true round-trip `pong` messages (with client_sent_ms)
    // so one-way broadcasts (presence/chat/hello) never introduce RTT jitter into the timeline.
    if (msg.type === "pong" && Number.isFinite(Number(msg.server_now_ms)) && Number.isFinite(Number(msg.client_sent_ms))) {
      radioState.clockOffsetMs = computeClockOffsetMs(
        Number(msg.client_sent_ms),
        recvMs,
        Number(msg.server_now_ms),
        radioState.clockOffsetMs
      );
    }

    if (Number.isFinite(Number(msg.listener_count))) {
      radioState.listenerCount = Math.max(1, Number(msg.listener_count));
    }

    if (root.HoloMusicVoice && typeof root.HoloMusicVoice.handleSignalingMessage === "function") {
      const handledExclusively = await root.HoloMusicVoice.handleSignalingMessage(msg, renderLiveRadioBar);
      if (handledExclusively) return;
    }

    if (msg.type === "hello" || msg.type === "sync_state") {
      if (msg.type === "hello") {
        if (typeof msg.chat_name === "string" && msg.chat_name) {
          radioState.chatDisplayName = msg.chat_name;
        }
        if (Array.isArray(msg.chat_history)) {
          radioState.chatMessages = msg.chat_history.slice(-50);
          renderRadioChatPanel(true);
        }
      }
      if (msg.playlist_changed && radioState.activeRoom) {
        // Reload room playlist items when DJ hot-swapped playlist
        const detail = await apiFetch(`/api/radio/rooms/${encodeURIComponent(radioState.activeRoom.id)}`);
        if (detail.ok && detail.data && Array.isArray(detail.data.items)) {
          radioState.activeRoom = detail.data.room;
          radioState.activeItems = detail.data.items;
          radioState.activeTimeline = buildClientTimeline(detail.data.items);
          radioState.syncSnapshot = detail.data.sync_snapshot;
          if (radioState.musicApp) {
            radioState.musicApp.refreshSyncRadioBundle(radioState.activeRoom, radioState.activeItems);
          }
        }
      } else if (msg.snapshot) {
        radioState.syncSnapshot = msg.snapshot;
        if (radioState.activeRoom && msg.snapshot.mode) {
          radioState.activeRoom.mode = msg.snapshot.mode;
          radioState.activeRoom.epoch_start_sec = msg.snapshot.epoch_start_sec;
        }
      }
      renderLiveRadioBar();
      await reconcileNow(/* forceTight */ msg.type === "sync_state");
      return;
    }

    if (msg.type === "presence" || msg.type === "pong") {
      renderLiveRadioBar();
      return;
    }

    if (msg.type === "reaction" && msg.emoji) {
      radioState.reactionCounts[msg.emoji] = (radioState.reactionCounts[msg.emoji] || 0) + 1;
      spawnReactionBurstChip(msg.emoji);
      updateReactionCountNodes();
      return;
    }

    if (msg.type === "chat_message" && msg.message) {
      radioState.chatMessages.push(msg.message);
      if (radioState.chatMessages.length > 50) {
        radioState.chatMessages.splice(0, radioState.chatMessages.length - 50);
      }
      if (!radioState.chatTabOpen) {
        radioState.chatUnread = Math.min(99, radioState.chatUnread + 1);
        updateChatUnreadBadge();
      } else {
        renderRadioChatPanel(false);
      }
      return;
    }

    if (msg.type === "chat_deleted" && msg.id) {
      radioState.chatMessages = radioState.chatMessages.filter((m) => m.id !== msg.id);
      if (radioState.chatTabOpen) renderRadioChatPanel(false);
      return;
    }

    if (msg.type === "chat_name_updated" && typeof msg.name === "string") {
      radioState.chatDisplayName = msg.name;
      radioState.chatEditingName = false;
      renderRadioChatIdentityBar();
      return;
    }

    if (msg.type === "chat_error") {
      if (msg.error === "login_required") notify("請先登入帳號即可在聊天室發言");
      else if (msg.error === "rate_limited") notify("發言太快了，請稍候一下");
      return;
    }

    if (msg.type === "room_meta_updated" && msg.room) {
      radioState.activeRoom = { ...radioState.activeRoom, ...msg.room, is_host: radioState.activeRoom.is_host };
      if (root.HoloMusicVoice && typeof root.HoloMusicVoice.syncRoomMeta === "function") {
        root.HoloMusicVoice.syncRoomMeta(radioState.activeRoom);
      }
      if (msg.snapshot) radioState.syncSnapshot = msg.snapshot;
      renderLiveRadioBar();
      return;
    }

    if (msg.type === "room_ended") {
      notify(T("radioEndedByHostToast"));
      leaveRadioRoom({ silent: true });
    }
  }

  function startFallbackStatePolling(roomId) {
    if (radioState.fallbackPollTimer) clearInterval(radioState.fallbackPollTimer);
    radioState.fallbackPollTimer = setInterval(async () => {
      if (!radioState.activeRoom || radioState.activeRoom.id !== roomId) return;
      // Only poll HTTP /state when WebSocket is disconnected (DO pushes live updates when connected)
      if (radioState.wsConnected) return;
      const res = await apiFetch(`/api/radio/rooms/${encodeURIComponent(roomId)}/state`);
      if (!res.ok || !res.data || !res.data.sync_snapshot) return;
      if (res.data.sync_snapshot.status === "ended") {
        notify(T("radioEndedByHostToast"));
        leaveRadioRoom({ silent: true });
        return;
      }
      const prevPl = radioState.syncSnapshot && radioState.syncSnapshot.playlist_id;
      radioState.syncSnapshot = res.data.sync_snapshot;
      if (Number.isFinite(Number(res.data.listener_count))) {
        radioState.listenerCount = Math.max(1, Number(res.data.listener_count));
      }
      if (prevPl && res.data.sync_snapshot.playlist_id !== prevPl) {
        await joinRadioRoom(roomId, { pushHistory: false });
        return;
      }
      renderLiveRadioBar();
    }, 10000);
  }

  function teardownTransports() {
    if (radioState.wsReconnectTimer) {
      clearTimeout(radioState.wsReconnectTimer);
      radioState.wsReconnectTimer = null;
    }
    if (radioState.pingTimer) {
      clearInterval(radioState.pingTimer);
      radioState.pingTimer = null;
    }
    if (radioState.fallbackPollTimer) {
      clearInterval(radioState.fallbackPollTimer);
      radioState.fallbackPollTimer = null;
    }
    if (radioState.ws) {
      const old = radioState.ws;
      radioState.ws = null;
      try {
        old.close(1000, "client_leave");
      } catch {}
    }
    radioState.wsConnected = false;
  }

  function leaveRadioRoom(opts = {}) {
    if (root.HoloMusicVoice && typeof root.HoloMusicVoice.teardownSession === "function") {
      root.HoloMusicVoice.teardownSession();
    }
    teardownTransports();
    radioState.activeRoom = null;
    radioState.activeItems = [];
    radioState.activeTimeline = null;
    radioState.syncSnapshot = null;
    radioState.localPausedFollow = false;
    radioState.chatMessages = [];
    radioState.chatUnread = 0;
    radioState.chatTabOpen = false;
    updateChatUnreadBadge();
    updateRadioCountBadges();
    renderLiveRadioBar();
    if (radioState.musicApp && typeof radioState.musicApp.exitSyncRadioMode === "function") {
      radioState.musicApp.exitSyncRadioMode();
    }
    if (!opts.silent) {
      notify(T("radioLeftToast"));
    }
  }

  /**
   * Called every playback poll tick by `music-zone.js` when `playMode === "sync_radio"`,
   * or immediately when `reconcileNow(true)` is triggered by a DJ event / user resync button.
   */
  async function reconcileNow(forceTight = false) {
    if (
      !radioState.activeRoom ||
      !radioState.activeTimeline ||
      !radioState.syncSnapshot ||
      !radioState.musicApp ||
      radioState.switchingTrack
    ) {
      return;
    }
    if (forceTight) {
      radioState.localPausedFollow = false;
    }

    const info = radioState.musicApp.getCurrentPlaybackInfo();
    const appState = radioState.musicApp.getState();
    const targetPos = resolveClientRadioPosition(
      radioState.activeTimeline,
      radioState.syncSnapshot,
      estimatedServerNowMs()
    );
    if (!targetPos) return;

    const nowMs = Date.now();
    const decision = evaluatePlayerDrift({
      currentVideoId: info ? info.videoId : null,
      currentCursor: appState ? appState.activePlaylistCursor : -1,
      currentTimeSec: info ? info.currentTime : NaN,
      isPlaying: info ? info.isPlaying : false,
      isBuffering: Boolean(info && info.isBuffering),
      localPausedFollow: radioState.localPausedFollow,
      targetPos,
      forceTight,
      lastSeekAtMs: radioState.lastAutoSeekAtMs,
      lastTrackSwitchAtMs: radioState.lastTrackSwitchAtMs,
      nowMs,
    });

    radioState.lastDriftSec = decision.driftSeconds || 0;
    updateDriftBadgeOnly(targetPos, decision);
    if (root.HoloMusicVoice && typeof root.HoloMusicVoice.applyDuckingNow === "function") {
      root.HoloMusicVoice.applyDuckingNow();
    }

    if (decision.action === "load_track") {
      radioState.switchingTrack = true;
      radioState.lastAutoSeekAtMs = nowMs;
      radioState.lastTrackSwitchAtMs = nowMs;
      try {
        await radioState.musicApp.applySyncRadioTarget({
          index: decision.index,
          item: decision.item,
          seekSeconds: decision.targetSeekSeconds,
          paused: decision.paused,
        });
      } finally {
        radioState.switchingTrack = false;
      }
      return;
    }

    if (decision.action === "pause") {
      radioState.lastAutoSeekAtMs = nowMs;
      radioState.musicApp.seekAndSetPlayState(decision.targetSeekSeconds, false);
      return;
    }

    if (decision.action === "resume_and_seek") {
      radioState.lastAutoSeekAtMs = nowMs;
      radioState.musicApp.seekAndSetPlayState(decision.targetSeekSeconds, true);
      return;
    }

    if (decision.action === "seek") {
      radioState.lastAutoSeekAtMs = nowMs;
      radioState.musicApp.seekAndSetPlayState(decision.targetSeekSeconds, true);
    }
  }

  /* ---------------- Host DJ Commands & Reactions ---------------- */

  async function sendHostCommand(commandPayload) {
    if (!radioState.activeRoom || !radioState.activeRoom.is_host) return false;
    // Prefer REST command (which persists to D1 AND triggers DO broadcast atomically)
    const res = await apiFetch(`/api/radio/rooms/${encodeURIComponent(radioState.activeRoom.id)}/command`, {
      method: "POST",
      json: commandPayload,
    });
    if (res.ok && res.data && res.data.sync_snapshot) {
      radioState.syncSnapshot = res.data.sync_snapshot;
      if (res.data.room) {
        radioState.activeRoom = res.data.room;
      }
      if (Array.isArray(res.data.items)) {
        radioState.activeItems = res.data.items;
        radioState.activeTimeline = buildClientTimeline(res.data.items);
        if (radioState.musicApp) {
          radioState.musicApp.refreshSyncRadioBundle(radioState.activeRoom, radioState.activeItems);
        }
      }
      renderLiveRadioBar();
      await reconcileNow(true);
      return true;
    }
    notify(`控場指令失敗：${(res.data && res.data.error) || res.status}`);
    return false;
  }

  function sendReaction(emoji) {
    if (!radioState.activeRoom) return;
    const sent = sendWsJson({ type: "reaction", emoji });
    if (!sent) {
      // Local visual feedback even when running on HTTP polling fallback
      radioState.reactionCounts[emoji] = (radioState.reactionCounts[emoji] || 0) + 1;
      spawnReactionBurstChip(emoji);
      updateReactionCountNodes();
    }
  }

  function copyRadioShareLink(room) {
    const r = room || radioState.activeRoom;
    if (!r) return;
    const url = `${location.origin}/m/radio/${encodeURIComponent(r.id)}`;
    if (radioState.musicApp && typeof radioState.musicApp.copyText === "function") {
      radioState.musicApp.copyText(url, T("radioCopiedLinkToast"));
    }
  }

  /* ---------------- Player Live Radio Bar Rendering ---------------- */

  function makeRadioSvg(paths, cls) {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("aria-hidden", "true");
    if (cls) svg.setAttribute("class", cls);
    for (const d of paths) {
      const p = document.createElementNS(NS, "path");
      p.setAttribute("d", d);
      p.setAttribute("fill", "none");
      p.setAttribute("stroke", "currentColor");
      p.setAttribute("stroke-width", "1.7");
      p.setAttribute("stroke-linecap", "round");
      p.setAttribute("stroke-linejoin", "round");
      svg.appendChild(p);
    }
    return svg;
  }

  function renderLiveRadioBar() {
    const bar = $("mzRadioLiveBar");
    if (!bar) return;
    if (!radioState.activeRoom) {
      bar.hidden = true;
      bar.replaceChildren();
      return;
    }

    bar.hidden = false;
    bar.replaceChildren();
    const room = radioState.activeRoom;
    const isDjMode = room.mode === "dj_live";
    bar.classList.toggle("is-dj-mode", isDjMode);

    // Top row: Live status + Room Title + Listeners + Drift + Sync/Share/Leave
    const top = el("div", "mz-radio-bar-top");
    const statusWrap = el("div", "mz-radio-bar-status");

    const pill = el("span", "mz-radio-live-pill" + (isDjMode ? " is-dj" : ""));
    pill.appendChild(el("span", "mz-radio-live-dot"));
    pill.appendChild(el("span", "", isDjMode ? "DJ 控場" : "24H 連播"));
    statusWrap.appendChild(pill);
    statusWrap.appendChild(el("span", "mz-radio-room-name", room.title));
    statusWrap.appendChild(
      el("span", "mz-radio-meta-pill", T("radioListenersCount", { count: Math.max(1, radioState.listenerCount) }))
    );

    const isHostPaused = Boolean(
      radioState.syncSnapshot &&
        radioState.syncSnapshot.mode === "dj_live" &&
        radioState.syncSnapshot.dj_state &&
        radioState.syncSnapshot.dj_state.paused
    );
    const driftCls =
      radioState.localPausedFollow || isHostPaused
        ? "mz-radio-meta-pill is-drifted"
        : "mz-radio-meta-pill is-synced";
    const driftTxt = radioState.localPausedFollow
      ? T("radioLocalPausedBadge")
      : isHostPaused
        ? T("radioHostPausedBadge")
        : T("radioSyncedBadge");
    const driftNode = el("span", driftCls, driftTxt);
    driftNode.id = "mzRadioDriftBadge";
    statusWrap.appendChild(driftNode);

    const actWrap = el("div", "mz-radio-bar-actions");
    const syncNowBtn = el("button", "mz-radio-action-btn");
    syncNowBtn.type = "button";
    syncNowBtn.title = T("radioAlignNowBtn");
    syncNowBtn.append(
      makeRadioSvg(["M16 10a6 6 0 1 1-1.76-4.24", "M16 4v3.5h-3.5"], "mz-radio-btn-ico"),
      el("span", "", "對齊")
    );
    syncNowBtn.onclick = () => {
      radioState.localPausedFollow = false;
      reconcileNow(true);
      notify(T("radioAlignedToast"));
    };
    actWrap.appendChild(syncNowBtn);

    const shareBtn = el("button", "mz-radio-action-btn");
    shareBtn.type = "button";
    shareBtn.title = T("radioShareRoomBtn");
    shareBtn.append(
      makeRadioSvg(["M8.5 11.5l3-3", "M7 9.5l-1.5 1.5a2.8 2.8 0 0 0 4 4L11 13.5", "M13 10.5l1.5-1.5a2.8 2.8 0 0 0-4-4L9 6.5"], "mz-radio-btn-ico"),
      el("span", "", "分享")
    );
    shareBtn.onclick = () => copyRadioShareLink(room);
    actWrap.appendChild(shareBtn);

    const leaveBtn = el("button", "mz-radio-action-btn is-subtle-danger", T("radioLeaveBtn"));
    leaveBtn.type = "button";
    leaveBtn.onclick = () => leaveRadioRoom({ silent: false });
    actWrap.appendChild(leaveBtn);

    top.append(statusWrap, actWrap);
    bar.appendChild(top);

    // Host DJ Control Strip (only rendered for room host!)
    if (room.is_host) {
      const djStrip = el("div", "mz-radio-dj-strip");
      djStrip.appendChild(el("span", "mz-radio-dj-label", T("radioDjControlsLabel")));

      const djBtns = el("div", "mz-radio-dj-btns");

      const isPaused = Boolean(
        radioState.syncSnapshot &&
          radioState.syncSnapshot.mode === "dj_live" &&
          radioState.syncSnapshot.dj_state &&
          radioState.syncSnapshot.dj_state.paused
      );

      const pauseResumeBtn = el("button", "mz-radio-action-btn");
      pauseResumeBtn.type = "button";
      pauseResumeBtn.append(
        makeRadioSvg(
          isPaused ? ["M7 5.5l8 4.5-8 4.5z"] : ["M7.5 5.5v9", "M12.5 5.5v9"],
          "mz-radio-btn-ico"
        ),
        el("span", "", isPaused ? T("radioDjResumeAll") : T("radioDjPauseAll"))
      );
      pauseResumeBtn.onclick = () => sendHostCommand({ action: isPaused ? "resume" : "pause" });
      djBtns.appendChild(pauseResumeBtn);

      const toggleModeBtn = el(
        "button",
        "mz-radio-action-btn",
        isDjMode ? "轉為 24H 連播" : "切換 DJ 控場"
      );
      toggleModeBtn.type = "button";
      toggleModeBtn.onclick = async () => {
        const nextMode = isDjMode ? "marathon_24h" : "dj_live";
        const ok = await sendHostCommand({ action: "switch_mode", mode: nextMode });
        if (ok) {
          notify(nextMode === "marathon_24h" ? T("radioSwitched24hToast") : T("radioSwitchedDjToast"));
        }
      };
      djBtns.appendChild(toggleModeBtn);

      const endRoomBtn = el("button", "mz-radio-action-btn is-subtle-danger", T("radioEndBtn"));
      endRoomBtn.type = "button";
      endRoomBtn.onclick = async () => {
        if (!window.confirm(T("radioEndConfirm", { title: room.title }))) return;
        const r = await apiFetch(`/api/radio/rooms/${encodeURIComponent(room.id)}`, { method: "DELETE" });
        if (r.ok) {
          leaveRadioRoom({ silent: true });
          loadRadioLobby(true);
          notify(T("radioEndedToast"));
        }
      };
      djBtns.appendChild(endRoomBtn);

      djStrip.appendChild(djBtns);
      bar.appendChild(djStrip);
    }

    // Phase 3: Dual-Track DJ Voice Talk-Over & Discord Voice Channel Strip
    if (root.HoloMusicVoice && typeof root.HoloMusicVoice.buildVoiceBarElement === "function") {
      const voiceEl = root.HoloMusicVoice.buildVoiceBarElement(renderLiveRadioBar);
      if (voiceEl) bar.appendChild(voiceEl);
    }
  }

  function updateDriftBadgeOnly(targetPos, decision) {
    const badge = $("mzRadioDriftBadge");
    if (!badge) return;
    if (radioState.localPausedFollow) {
      badge.className = "mz-radio-meta-pill is-drifted";
      badge.textContent = T("radioLocalPausedBadge");
      return;
    }
    if (targetPos && targetPos.paused) {
      badge.className = "mz-radio-meta-pill is-drifted";
      badge.textContent = T("radioHostPausedBadge");
      return;
    }
    const abs = Math.abs(decision.driftSeconds || 0);
    if (abs <= DRIFT_SOFT_TOLERANCE_SEC) {
      badge.className = "mz-radio-meta-pill is-synced";
      badge.textContent = `${T("radioSyncedBadge")} ±${abs.toFixed(1)}s`;
    } else {
      badge.className = "mz-radio-meta-pill is-drifted";
      badge.textContent = `${decision.driftSeconds < 0 ? "落後" : "超前"} ${abs.toFixed(1)}s`;
    }
  }

  function updateReactionCountNodes() {
    const bar = $("mzRadioLiveBar");
    if (!bar) return;
    bar.querySelectorAll("[data-reaction-emoji]").forEach((btn) => {
      const em = btn.dataset.reactionEmoji;
      const span = btn.querySelector(".mz-radio-react-cnt");
      if (span && em) {
        const c = radioState.reactionCounts[em] || 0;
        span.textContent = c > 0 ? String(c) : "";
      }
    });
  }

  function spawnReactionBurstChip(emoji) {
    const feed = $("mzRadioBurstFeed");
    if (!feed) return;
    const chip = el("span", "mz-radio-burst-chip", emoji);
    feed.appendChild(chip);
    while (feed.childNodes.length > 5) {
      feed.removeChild(feed.firstChild);
    }
    setTimeout(() => {
      if (chip.parentNode === feed) feed.removeChild(chip);
    }, 1850);
  }

  /* ---------------- Radio Live Chatroom UI ---------------- */

  function formatChatTime(tsMs) {
    try {
      const d = new Date(Number(tsMs) || Date.now());
      const hh = String(d.getHours()).padStart(2, "0");
      const mm = String(d.getMinutes()).padStart(2, "0");
      return `${hh}:${mm}`;
    } catch {
      return "";
    }
  }

  function updateChatUnreadBadge() {
    const badge = $("mzRadioChatUnread");
    if (!badge) return;
    if (radioState.chatUnread > 0 && !radioState.chatTabOpen && radioState.activeRoom) {
      badge.textContent = radioState.chatUnread >= 99 ? "99+" : String(radioState.chatUnread);
      badge.hidden = false;
    } else {
      badge.textContent = "";
      badge.hidden = true;
    }
  }

  const identityViews = new WeakMap();
  function renderRadioChatIdentityBar() {
    const idBar = $("mzRadioChatIdentityBar");
    if (!idBar) return;
    if (!isAuthenticated()) {
      identityViews.delete(idBar);
      idBar.replaceChildren();
      idBar.hidden = true;
      return;
    }
    idBar.hidden = false;

    const uState = root.HoloUser ? root.HoloUser.getState() : null;
    const savedCustom =
      uState && uState.user && uState.user.settings && uState.user.settings.display_name
        ? String(uState.user.settings.display_name).trim()
        : "";
    const curName =
      radioState.chatDisplayName ||
      savedCustom ||
      (uState && uState.user && uState.user.name) ||
      "聽眾";

    // Incoming messages must not interrupt an in-progress nickname edit.
    const userId = uState?.user?.id;
    const roomId = radioState.activeRoom?.id;
    const editing = radioState.chatEditingName;
    const previous = identityViews.get(idBar);
    if (previous && userId && previous.userId === userId && previous.roomId === roomId &&
        previous.editing === editing && previous.name === curName && previous.accountName === uState.user.name) return;
    idBar.replaceChildren();
    identityViews.set(idBar, { userId, roomId, editing, name: curName, accountName: uState?.user?.name });

    if (!radioState.chatEditingName) {
      const label = el("span", "mz-radio-chat-id-label", `以「${curName}」發言`);
      const editBtn = el("button", "mz-radio-chat-id-btn", "改暱稱");
      editBtn.type = "button";
      editBtn.onclick = () => {
        radioState.chatEditingName = true;
        renderRadioChatIdentityBar();
        const inp = idBar.querySelector("input");
        if (inp) {
          inp.focus();
          inp.select();
        }
      };
      idBar.append(label, editBtn);
      return;
    }

    const inp = el("input", "mz-radio-chat-id-input");
    inp.type = "text";
    inp.maxLength = 30;
    inp.value = curName;
    inp.placeholder = "輸入聊天室暱稱（留空用預設）";

    const saveBtn = el("button", "mz-radio-chat-id-btn is-save", "儲存");
    saveBtn.type = "button";
    const cancelBtn = el("button", "mz-radio-chat-id-btn", "取消");
    cancelBtn.type = "button";
    cancelBtn.onclick = () => {
      radioState.chatEditingName = false;
      renderRadioChatIdentityBar();
    };

    const doSaveName = async () => {
      const nextVal = inp.value.trim().slice(0, 30);
      saveBtn.disabled = true;
      const res = await apiFetch("/api/user/settings", {
        method: "PATCH",
        json: { settings: { display_name: nextVal } },
      });
      if (res.ok) {
        const effective =
          nextVal || (uState && uState.user && uState.user.name) || "聽眾";
        radioState.chatDisplayName = effective;
        radioState.chatEditingName = false;
        sendWsJson({ type: "chat_set_name", name: effective });
        if (root.HoloUser && typeof root.HoloUser.refresh === "function") {
          root.HoloUser.refresh().catch(() => {});
        }
        renderRadioChatIdentityBar();
        notify(nextVal ? `暱稱已更新為「${nextVal}」` : "已恢復預設名稱");
      } else {
        saveBtn.disabled = false;
        notify("暱稱儲存失敗，請稍後再試");
      }
    };

    saveBtn.onclick = doSaveName;
    inp.addEventListener("keydown", (ev) => {
      if (ev.isComposing || ev.keyCode === 229) return;
      if (ev.key === "Enter") {
        ev.preventDefault();
        doSaveName();
      } else if (ev.key === "Escape") {
        radioState.chatEditingName = false;
        renderRadioChatIdentityBar();
      }
    });

    idBar.append(inp, saveBtn, cancelBtn);
  }

  function createChatRow(m, isRoomHost, time) {
    const item = el("div", "mz-radio-chat-msg" + (m.role === "host" ? " is-host" : ""));

    if (m.avatar) {
      const av = el("img", "mz-radio-chat-avatar");
      av.src = m.avatar;
      av.alt = "";
      av.loading = "lazy";
      av.referrerPolicy = "no-referrer";
      item.appendChild(av);
    } else {
      const initial = String(m.author || "聽").trim().slice(0, 1).toUpperCase() || "♪";
      item.appendChild(el("span", "mz-radio-chat-avatar-fallback", initial));
    }

    const content = el("div", "mz-radio-chat-content");
    content.appendChild(el("span", "mz-radio-chat-time", time));
    const authorEl = el(
      "span",
      "mz-radio-chat-author" + (m.role === "host" ? " is-host-badge" : ""),
      m.author || "聽眾"
    );
    content.appendChild(authorEl);
    content.appendChild(el("span", "mz-radio-chat-text", m.text || ""));
    item.appendChild(content);

    if (isRoomHost && m.id) {
      const delBtn = el("button", "mz-radio-chat-del", "×");
      delBtn.type = "button";
      delBtn.title = "刪除訊息";
      delBtn.onclick = () => sendWsJson({ type: "chat_delete", id: m.id });
      item.appendChild(delBtn);
    }

    return item;
  }

  // A history snapshot supplies fresh objects, even when message IDs repeat.
  const chatRows = new WeakMap();
  function syncChatRows(listEl, messages, isRoomHost) {
    if (!messages.length) {
      const empty = el("div", "mz-radio-chat-empty");
      empty.appendChild(el("div", "mz-radio-chat-empty-title", "還沒有人說話"));
      empty.appendChild(el("div", "mz-radio-chat-empty-sub", "邊聽歌邊跟同房聽眾打個招呼吧"));
      listEl.replaceChildren(empty);
      return;
    }

    const ordered = messages.map(m => {
      const time = formatChatTime(m.ts);
      const prev = chatRows.get(m);
      if (prev && prev.host === isRoomHost && prev.time === time) return prev.node;
      const node = createChatRow(m, isRoomHost, time);
      if (typeof m === "object") chatRows.set(m, { node, host: isRoomHost, time });
      return node;
    });
    const keep = new Set(ordered);
    for (const row of Array.from(listEl.children)) {
      if (!keep.has(row)) row.remove();
    }
    let cursor = listEl.firstElementChild;
    for (const node of ordered) {
      if (cursor === node) cursor = cursor.nextElementSibling;
      else listEl.insertBefore(node, cursor);
    }
  }

  function renderRadioChatPanel(forceScrollBottom) {
    const panel = $("mzRadioChatPanel");
    if (!panel || !radioState.activeRoom) return;

    const prevList = panel.querySelector(".mz-radio-chat-list");
    const wasNearBottom =
      forceScrollBottom ||
      !prevList ||
      prevList.scrollHeight - prevList.scrollTop - prevList.clientHeight < 64;

    let listEl = prevList;
    let idBarEl = $("mzRadioChatIdentityBar");
    let composeEl = panel.querySelector(".mz-radio-chat-compose");

    if (!listEl || !composeEl || !idBarEl) {
      panel.replaceChildren();
      listEl = el("div", "mz-radio-chat-list");
      idBarEl = el("div", "mz-radio-chat-id-bar");
      idBarEl.id = "mzRadioChatIdentityBar";
      composeEl = el("div", "mz-radio-chat-compose");
      panel.append(listEl, idBarEl, composeEl);
    }

    syncChatRows(listEl, radioState.chatMessages, Boolean(radioState.activeRoom.is_host));

    if (wasNearBottom) {
      listEl.scrollTop = listEl.scrollHeight;
    }

    renderRadioChatIdentityBar();

    // Render composer once per auth state
    const authMode = isAuthenticated() ? "auth" : "guest";
    if (composeEl.dataset.authMode !== authMode) {
      composeEl.dataset.authMode = authMode;
      composeEl.replaceChildren();
      if (authMode === "auth") {
        const input = el("input", "mz-radio-chat-input");
        input.type = "text";
        input.maxLength = 200;
        input.placeholder = "輸入訊息與同房聽眾聊聊…";
        input.autocomplete = "off";

        const sendBtn = el("button", "mz-radio-chat-send");
        sendBtn.type = "button";
        sendBtn.title = "送出訊息";
        sendBtn.setAttribute("aria-label", "送出訊息");
        sendBtn.appendChild(
          makeRadioSvg(["M17 3L9.5 10.5", "M17 3l-4.5 14-3-6.5L3 7.5 17 3z"], "mz-radio-btn-ico")
        );

        const doSend = () => {
          const text = input.value.trim();
          if (!text) return;
          if (!radioState.wsConnected) {
            notify("連線中，請稍候再發送");
            return;
          }
          if (sendWsJson({ type: "chat_send", text })) {
            input.value = "";
          }
        };

        sendBtn.onclick = doSend;
        input.addEventListener("keydown", (ev) => {
          if (ev.isComposing || ev.keyCode === 229) return;
          if (ev.key === "Enter") {
            ev.preventDefault();
            doSend();
          }
        });
        composeEl.append(input, sendBtn);
      } else {
        const guestBar = el("div", "mz-radio-chat-guest");
        guestBar.appendChild(el("span", "", "登入帳號即可加入聊天"));
        const loginBtn = el("button", "mz-radio-action-btn", "登入");
        loginBtn.type = "button";
        loginBtn.onclick = () => {
          if (root.HoloUser && typeof root.HoloUser.showLoginPrompt === "function") {
            root.HoloUser.showLoginPrompt("登入後即可在電台聊天室發言");
          } else {
            location.href = `/auth/google/start?next=${encodeURIComponent(location.pathname + location.search)}`;
          }
        };
        guestBar.appendChild(loginBtn);
        composeEl.appendChild(guestBar);
      }
    }
  }

  function onChatTabVisible() {
    radioState.chatTabOpen = true;
    radioState.chatUnread = 0;
    updateChatUnreadBadge();
    renderRadioChatPanel(true);
  }

  function onChatTabHidden() {
    radioState.chatTabOpen = false;
  }

  /* ---------------- Hooks Invoked by music-zone.js ---------------- */

  function isActive() {
    return Boolean(radioState.activeRoom);
  }

  function isHost() {
    return Boolean(radioState.activeRoom && radioState.activeRoom.is_host);
  }

  function getActiveRoom() {
    return radioState.activeRoom;
  }

  async function handleQueueSelect(index) {
    if (!radioState.activeRoom) return false;
    if (radioState.activeRoom.is_host) {
      return sendHostCommand({ action: "select_track", index });
    }
    notify(T("radioListenerCannotSkipToast"));
    return true;
  }

  async function handleTransportStep(direction) {
    if (!radioState.activeRoom || !radioState.activeTimeline) return false;
    if (!radioState.activeRoom.is_host) {
      notify(T("radioListenerCannotSkipToast"));
      return true;
    }
    const appState = radioState.musicApp ? radioState.musicApp.getState() : null;
    const cur = appState ? Number(appState.activePlaylistCursor || 0) : 0;
    const len = radioState.activeItems.length;
    if (len === 0) return true;
    const nextIdx = ((cur + direction) % len + len) % len;
    return sendHostCommand({ action: "select_track", index: nextIdx });
  }

  function notifyUserToggledPause(nowPaused) {
    if (!radioState.activeRoom) return;
    if (radioState.switchingTrack) return;
    const nowMs = Date.now();
    // Ignore transient YouTube PAUSED events emitted during track switching or seeking
    if (
      nowPaused &&
      ((radioState.lastTrackSwitchAtMs && nowMs - radioState.lastTrackSwitchAtMs < PAUSE_IGNORE_AFTER_SWITCH_MS) ||
        (radioState.lastAutoSeekAtMs && nowMs - radioState.lastAutoSeekAtMs < PAUSE_IGNORE_AFTER_SWITCH_MS))
    ) {
      return;
    }
    const isHostPaused = Boolean(
      radioState.syncSnapshot &&
        radioState.syncSnapshot.mode === "dj_live" &&
        radioState.syncSnapshot.dj_state &&
        radioState.syncSnapshot.dj_state.paused
    );
    if (nowPaused && isHostPaused) return;
    const nextVal = Boolean(nowPaused);
    if (radioState.localPausedFollow === nextVal) return;
    radioState.localPausedFollow = nextVal;
    if (!nextVal) {
      // Only force-resync on resume if meaningfully behind (>3s); otherwise let audio play smoothly
      const info = radioState.musicApp ? radioState.musicApp.getCurrentPlaybackInfo() : null;
      const targetPos = resolveClientRadioPosition(
        radioState.activeTimeline,
        radioState.syncSnapshot,
        estimatedServerNowMs()
      );
      const curTime = info ? info.currentTime : NaN;
      const needCatchup =
        !targetPos ||
        !Number.isFinite(curTime) ||
        (info && info.videoId !== targetPos.item.video_id) ||
        Math.abs(curTime - targetPos.seekSeconds) > 3.0;
      if (needCatchup) {
        reconcileNow(true);
      }
      renderLiveRadioBar();
    } else {
      renderLiveRadioBar();
    }
  }

  function isLocalPausedFollow() {
    return Boolean(radioState.localPausedFollow);
  }

  function bindMusicApp(appBridge) {
    radioState.musicApp = appBridge;
    const topRadioBtn = $("mzRadioTrigger");
    if (topRadioBtn) {
      topRadioBtn.onclick = () => openRadioTab();
    }
    if (typeof document !== "undefined" && !radioState._visBound) {
      radioState._visBound = true;
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden && radioState.activeRoom && radioState.wsConnected) {
          sendWsJson({ type: "ping", client_sent_ms: Date.now() });
        }
      });
    }
    // Preload public room count quietly in background
    loadRadioLobby(false).catch(() => {});
    try {
      const sp = new URLSearchParams(location.search || "");
      if (sp.get("tab") === "radio") {
        openRadioTab();
      }
    } catch {
      // ignore
    }
  }

  root.HoloMusicRadio = Object.freeze({
    ...RADIO_CORE_API,
    bindMusicApp,
    loadRadioLobby,
    renderRadioPanel,
    openCreateRadioModal,
    joinRadioRoom,
    leaveRadioRoom,
    reconcileNow,
    isActive,
    isHost,
    getActiveRoom,
    handleQueueSelect,
    handleTransportStep,
    notifyUserToggledPause,
    isLocalPausedFollow,
    onChatTabVisible,
    onChatTabHidden,
  });
})(typeof window !== "undefined" ? window : globalThis);
