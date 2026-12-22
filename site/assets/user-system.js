/* HoloViewer User System: Google Auth UI, YT Sync Embed Origin, Watch Tracker & Favorites
 * - Strictly CSP-compliant (safe DOM APIs only, no dynamic HTML injection).
 * - Gracefully degrades to anonymous localStorage mode if unauthenticated or backend unconfigured.
 */
(function (global) {
  "use strict";

  const NOCOOKIE_ORIGIN = "https://www.youtube-nocookie.com";
  const STANDARD_ORIGIN = "https://www.youtube.com";
  const YT_ORIGINS = new Set([NOCOOKIE_ORIGIN, STANDARD_ORIGIN]);
  const SYNC_CACHE_KEY = "hv_sync_yt_embed_v1";
  const ANON_WATCH_KEY = "hv_anon_watch_v1";
  const ANON_FAV_KEY = "hv_anon_favs_v1";
  const ANON_FAV_VIDEOS_KEY = "hv_anon_fav_videos_v1";
  const PRIMARY_OSHI_KEY = "hv_primary_oshi_v1";
  const MERGED_FLAG_PREFIX = "hv_merged_v1_";
  const FLUSH_INTERVAL_MS = 300000; // 5 minutes — conserves shared account D1 Free Tier writes
  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{20,30}$/;

  const userState = {
    loaded: false,
    configured: false,
    authenticated: false,
    user: null,
    favorites: new Set(),
    favoriteVideos: new Set(),
    primaryOshi: null,
  };

  const listeners = new Set();
  const videoMetaCache = new Map(); // videoId -> { channel_id, channel_name, video_title }
  const activeSessions = new Map(); // iframe Window -> { videoId, playingSince, lastPosition, pendingSec }
  let oshiProfilesCache = null; // Map(channel_id -> { channel_id, name, avatar_url, accent })

  async function loadOshiProfiles() {
    if (oshiProfilesCache) return oshiProfilesCache;
    const map = new Map();
    try {
      const res = await fetch("/data/channels/profiles.v1.json");
      if (res.ok) {
        const data = await res.json();
        const rows = Array.isArray(data) ? data : data.channels || data.profiles || Object.values(data.by_channel || {});
        for (const r of rows || []) {
          const cid = String(r?.channel_id || "");
          if (!CHANNEL_ID_RE.test(cid)) continue;
          map.set(cid, {
            channel_id: cid,
            name: String(r.display_name || r.channel_name || cid),
            avatar_url: String(r.avatar_url || ""),
            accent: String(r.member_accent || ""),
          });
        }
      }
    } catch {
      // ignore
    }
    oshiProfilesCache = map;
    return map;
  }

  function loadLocalPrimaryOshi() {
    try {
      const raw = global.localStorage.getItem(PRIMARY_OSHI_KEY) || "";
      return CHANNEL_ID_RE.test(raw) ? raw : null;
    } catch {
      return null;
    }
  }

  function applyPrimaryOshiTheme() {
    const cid = userState.primaryOshi;
    const prof = cid && oshiProfilesCache ? oshiProfilesCache.get(cid) : null;
    if (prof && prof.accent) {
      document.documentElement.style.setProperty("--hv-oshi-accent", prof.accent);
      document.documentElement.dataset.primaryOshi = cid;
    } else {
      document.documentElement.style.removeProperty("--hv-oshi-accent");
      delete document.documentElement.dataset.primaryOshi;
    }
  }

  async function setPrimaryOshi(channelId) {
    const next = CHANNEL_ID_RE.test(String(channelId || "")) ? String(channelId) : null;
    userState.primaryOshi = next;
    try {
      if (next) global.localStorage.setItem(PRIMARY_OSHI_KEY, next);
      else global.localStorage.removeItem(PRIMARY_OSHI_KEY);
    } catch {
      // ignore
    }
    if (next) {
      userState.favorites.add(next);
      if (!userState.authenticated) saveAnonFavorites(userState.favorites);
      if (userState.authenticated) {
        try {
          await fetch("/api/user/favorites", {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ target_type: "channel", target_id: next, is_primary: true }),
          });
        } catch {
          // ignore
        }
      }
    }
    await loadOshiProfiles();
    applyPrimaryOshiTheme();
    renderTopbarSlot();
    syncHomeFavoriteCards();
    emitChange();
    return next;
  }

  function readStorageJson(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorageJson(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota / private browsing errors
    }
  }

  function localDateStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function emitChange() {
    for (const fn of listeners) {
      try {
        fn(getPublicState());
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  function getPublicState() {
    return {
      loaded: userState.loaded,
      configured: userState.configured,
      authenticated: userState.authenticated,
      user: userState.user ? { ...userState.user } : null,
      favorites: new Set(userState.favorites),
      favoriteVideos: new Set(userState.favoriteVideos),
      primaryOshi: userState.primaryOshi,
    };
  }

  function getYtEmbedOrigin() {
    // Only allow standard youtube.com embed when authenticated AND user explicitly enabled sync.
    if (userState.loaded) {
      return userState.authenticated && userState.user && userState.user.sync_yt_embed
        ? STANDARD_ORIGIN
        : NOCOOKIE_ORIGIN;
    }
    // Before /api/user/me resolves, honor the signed-in session cache (cleared on logout/anon).
    try {
      return global.localStorage.getItem(SYNC_CACHE_KEY) === "1" ? STANDARD_ORIGIN : NOCOOKIE_ORIGIN;
    } catch {
      return NOCOOKIE_ORIGIN;
    }
  }

  function loadAnonFavorites() {
    const arr = readStorageJson(ANON_FAV_KEY, []);
    return new Set(Array.isArray(arr) ? arr.filter((id) => CHANNEL_ID_RE.test(String(id))) : []);
  }

  function saveAnonFavorites(set) {
    writeStorageJson(ANON_FAV_KEY, Array.from(set).slice(0, 100));
  }

  function loadAnonFavoriteVideos() {
    const arr = readStorageJson(ANON_FAV_VIDEOS_KEY, []);
    return new Set(Array.isArray(arr) ? arr.filter((id) => VIDEO_ID_RE.test(String(id))) : []);
  }

  function saveAnonFavoriteVideos(set) {
    writeStorageJson(ANON_FAV_VIDEOS_KEY, Array.from(set).slice(0, 200));
  }

  function recordAnonWatch(entry) {
    if (!VIDEO_ID_RE.test(entry.video_id) || !CHANNEL_ID_RE.test(entry.channel_id)) return;
    const list = readStorageJson(ANON_WATCH_KEY, []);
    const arr = Array.isArray(list) ? list : [];
    const now = Math.floor(Date.now() / 1000);
    const idx = arr.findIndex((item) => item && item.video_id === entry.video_id);
    if (idx >= 0) {
      const prev = arr[idx];
      arr[idx] = {
        ...prev,
        channel_id: entry.channel_id || prev.channel_id,
        channel_name: entry.channel_name || prev.channel_name || "",
        video_title: entry.video_title || prev.video_title || "",
        watch_seconds: Math.max(0, Number(prev.watch_seconds || 0)) + Math.max(0, Number(entry.delta_seconds || 0)),
        last_position: Number(entry.last_position || 0) > 0 ? Number(entry.last_position) : Number(prev.last_position || 0),
        last_watched_at: now,
      };
    } else {
      arr.unshift({
        video_id: entry.video_id,
        channel_id: entry.channel_id,
        channel_name: entry.channel_name || "",
        video_title: entry.video_title || "",
        watch_seconds: Math.max(0, Number(entry.delta_seconds || 0)),
        last_position: Math.max(0, Number(entry.last_position || 0)),
        last_watched_at: now,
      });
    }
    arr.sort((a, b) => Number(b.last_watched_at || 0) - Number(a.last_watched_at || 0));
    writeStorageJson(ANON_WATCH_KEY, arr.slice(0, 100));
  }

  function getAnonWatchHistory() {
    const arr = readStorageJson(ANON_WATCH_KEY, []);
    return Array.isArray(arr) ? arr : [];
  }

  function clearAnonWatchHistory(videoId) {
    if (videoId) {
      const next = getAnonWatchHistory().filter((item) => item && item.video_id !== videoId);
      writeStorageJson(ANON_WATCH_KEY, next);
      return;
    }
    writeStorageJson(ANON_WATCH_KEY, []);
  }

  async function maybeMergeAnonData(userId) {
    const flagKey = MERGED_FLAG_PREFIX + userId;
    const anonWatch = getAnonWatchHistory();
    const anonFavs = Array.from(loadAnonFavorites());
    if (anonWatch.length === 0 && anonFavs.length === 0) return;
    try {
      if (global.localStorage.getItem(flagKey) === "1" && anonWatch.length === 0) return;
    } catch {
      // continue
    }

    if (anonWatch.length > 0) {
      try {
        const res = await fetch("/api/user/watch/merge", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ items: anonWatch }),
        });
        if (res.ok) clearAnonWatchHistory();
      } catch {
        // Silent fallback
      }
    }

    for (const cid of anonFavs) {
      if (userState.favorites.has(cid)) continue;
      try {
        await fetch("/api/user/favorites", {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ target_type: "channel", target_id: cid }),
        });
        userState.favorites.add(cid);
      } catch {
        // Silent fallback
      }
    }
    if (anonFavs.length > 0) saveAnonFavorites(new Set());
    try {
      global.localStorage.setItem(flagKey, "1");
    } catch {
      // ignore
    }
  }

  async function refreshUser() {
    try {
      const res = await fetch("/api/user/me", { credentials: "same-origin" });
      if (!res.ok) throw new Error("me_failed");
      const data = await res.json();
      userState.loaded = true;
      userState.configured = Boolean(data.configured);
      userState.authenticated = Boolean(data.authenticated && data.user);
      userState.user = userState.authenticated ? data.user : null;
      userState.favorites = new Set();
      userState.favoriteVideos = new Set();
      userState.primaryOshi = loadLocalPrimaryOshi();

      if (userState.authenticated) {
        try {
          global.localStorage.setItem(SYNC_CACHE_KEY, userState.user.sync_yt_embed ? "1" : "0");
        } catch {
          // ignore
        }
        for (const f of data.favorites || []) {
          if (f.target_type === "channel" && CHANNEL_ID_RE.test(f.target_id)) {
            userState.favorites.add(f.target_id);
            if (f.is_primary) userState.primaryOshi = f.target_id;
          } else if (f.target_type === "video" && VIDEO_ID_RE.test(f.target_id)) {
            userState.favoriteVideos.add(f.target_id);
          }
        }
        await maybeMergeAnonData(userState.user.id);
      } else {
        try {
          global.localStorage.removeItem(SYNC_CACHE_KEY);
        } catch {
          // ignore
        }
        userState.favorites = loadAnonFavorites();
        userState.favoriteVideos = loadAnonFavoriteVideos();
      }
    } catch {
      userState.loaded = true;
      userState.configured = false;
      userState.authenticated = false;
      userState.user = null;
      userState.favorites = loadAnonFavorites();
      userState.favoriteVideos = loadAnonFavoriteVideos();
      try {
        global.localStorage.removeItem(SYNC_CACHE_KEY);
      } catch {
        // ignore
      }
    }
    await loadOshiProfiles();
    applyPrimaryOshiTheme();
    renderTopbarSlot();
    syncHomeFavoriteCards();
    emitChange();
    return getPublicState();
  }

  async function updateSettings(patch) {
    if (!userState.authenticated) return { ok: false, error: "unauthorized" };
    const res = await fetch("/api/user/settings", {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return { ok: false };
    const data = await res.json();
    if (userState.user) {
      userState.user.sync_yt_embed = Boolean(data.sync_yt_embed);
      userState.user.pause_history = Boolean(data.pause_history);
      try {
        global.localStorage.setItem(SYNC_CACHE_KEY, userState.user.sync_yt_embed ? "1" : "0");
      } catch {
        // ignore
      }
    }
    renderTopbarSlot();
    emitChange();
    return data;
  }

  async function logout() {
    try {
      await fetch("/auth/logout", { method: "POST", credentials: "same-origin" });
    } catch {
      // ignore
    }
    try {
      global.localStorage.removeItem(SYNC_CACHE_KEY);
    } catch {
      // ignore
    }
    userState.authenticated = false;
    userState.user = null;
    userState.favorites = loadAnonFavorites();
    userState.primaryOshi = null;
    renderTopbarSlot();
    emitChange();
  }

  async function toggleFavoriteChannel(channelId) {
    if (!CHANNEL_ID_RE.test(String(channelId || ""))) return false;
    const isFav = userState.favorites.has(channelId);
    if (userState.authenticated) {
      try {
        const res = await fetch("/api/user/favorites", {
          method: isFav ? "DELETE" : "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ target_type: "channel", target_id: channelId }),
        });
        if (!res.ok) return isFav;
      } catch {
        return isFav;
      }
    }
    if (isFav) userState.favorites.delete(channelId);
    else userState.favorites.add(channelId);
    if (!userState.authenticated) saveAnonFavorites(userState.favorites);
    emitChange();
    return !isFav;
  }

  async function toggleFavoriteVideo(videoId) {
    if (!VIDEO_ID_RE.test(String(videoId || ""))) return false;
    const isFav = userState.favoriteVideos.has(videoId);
    if (userState.authenticated) {
      try {
        const res = await fetch("/api/user/favorites", {
          method: isFav ? "DELETE" : "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ target_type: "video", target_id: videoId }),
        });
        if (!res.ok) return isFav;
      } catch {
        return isFav;
      }
    }
    if (isFav) userState.favoriteVideos.delete(videoId);
    else userState.favoriteVideos.add(videoId);
    if (!userState.authenticated) saveAnonFavoriteVideos(userState.favoriteVideos);
    emitChange();
    return !isFav;
  }

  function trackVideoMeta(videoId, meta) {
    if (!VIDEO_ID_RE.test(String(videoId || "")) || !meta) return;
    const prev = videoMetaCache.get(videoId) || {};
    videoMetaCache.set(videoId, {
      channel_id: CHANNEL_ID_RE.test(String(meta.channel_id || "")) ? meta.channel_id : prev.channel_id || "",
      channel_name: String(meta.channel_name || prev.channel_name || "").trim(),
      video_title: String(meta.video_title || prev.video_title || "").trim(),
    });
  }

  function extractVideoIdFromIframe(iframe) {
    try {
      const u = new URL(iframe.src);
      const segs = u.pathname.split("/").filter(Boolean);
      const id = segs[segs.length - 1];
      return VIDEO_ID_RE.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  function flushSession(session, useBeacon) {
    if (!session || !VIDEO_ID_RE.test(session.videoId)) return;
    const nowMs = Date.now();
    if (session.playingSince) {
      const elapsed = Math.round((nowMs - session.playingSince) / 1000);
      if (elapsed > 0 && elapsed <= 1800) session.pendingSec += elapsed;
      session.playingSince = nowMs;
    }
    const delta = Math.min(1800, Math.round(session.pendingSec));
    if (delta < 3) return;
    session.pendingSec = 0;

    const meta = videoMetaCache.get(session.videoId) || {};
    if (!CHANNEL_ID_RE.test(meta.channel_id || "")) return;

    const payload = {
      video_id: session.videoId,
      channel_id: meta.channel_id,
      channel_name: meta.channel_name || "",
      video_title: meta.video_title || "",
      delta_seconds: delta,
      last_position: Math.max(0, Math.round(session.lastPosition || 0)),
      stat_date: localDateStr(),
    };

    if (!userState.authenticated) {
      recordAnonWatch(payload);
      return;
    }
    if (userState.user && userState.user.pause_history) return;

    const body = JSON.stringify(payload);
    if (useBeacon && typeof navigator.sendBeacon === "function") {
      try {
        const blob = new Blob([body], { type: "application/json" });
        navigator.sendBeacon("/api/user/watch", blob);
        return;
      } catch {
        // fallback to fetch
      }
    }
    fetch("/api/user/watch", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  }

  function flushAllSessions(useBeacon) {
    for (const session of activeSessions.values()) {
      flushSession(session, useBeacon);
    }
  }

  function handleYouTubeMessage(event) {
    if (!YT_ORIGINS.has(event.origin) || typeof event.data !== "string") return;
    let data;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!data || !event.source) return;

    let session = activeSessions.get(event.source);
    if (!session) {
      const iframes = document.querySelectorAll("iframe");
      for (const iframe of iframes) {
        if (iframe.contentWindow === event.source) {
          const vid = extractVideoIdFromIframe(iframe);
          if (vid) {
            session = { videoId: vid, playingSince: null, lastPosition: 0, pendingSec: 0 };
            activeSessions.set(event.source, session);
          }
          break;
        }
      }
    }
    if (!session) return;

    if (data.event === "infoDelivery" && data.info && typeof data.info === "object") {
      if (typeof data.info.currentTime === "number" && Number.isFinite(data.info.currentTime)) {
        session.lastPosition = data.info.currentTime;
      }
      if (typeof data.info.playerState === "number") {
        handlePlayerState(session, data.info.playerState);
      }
      return;
    }

    if (data.event === "onStateChange" && typeof data.info === "number") {
      handlePlayerState(session, data.info);
    }
  }

  function handlePlayerState(session, ytState) {
    if (ytState === 1) {
      // PLAYING
      if (!session.playingSince) session.playingSince = Date.now();
    } else if (ytState === 2 || ytState === 0) {
      // PAUSED or ENDED
      if (session.playingSince) {
        const elapsed = Math.round((Date.now() - session.playingSince) / 1000);
        if (elapsed > 0 && elapsed <= 1800) session.pendingSec += elapsed;
        session.playingSince = null;
      }
      flushSession(session, false);
    }
  }

  function makeEl(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function syncHomeFavoriteCards() {
    const cards = document.querySelectorAll(".client-card[data-channel-id]");
    for (const card of cards) {
      const cid = card.dataset.channelId || "";
      if (!CHANNEL_ID_RE.test(cid)) continue;
      const isFav = userState.favorites.has(cid);
      card.classList.toggle("hv-fav-card-highlight", isFav);
      const btn = card.querySelector(".hv-fav-star");
      if (btn) {
        btn.textContent = isFav ? "★" : "☆";
        btn.setAttribute("aria-pressed", String(isFav));
      }
      const chName = card.querySelector(".channel-name");
      if (chName) {
        const existing = chName.querySelector(".hv-fav-badge");
        if (isFav && !existing) chName.appendChild(makeEl("span", "hv-fav-badge", "關注"));
        if (!isFav && existing) existing.remove();
      }
      if (isFav && card.parentElement && card.closest("#home")) {
        card.parentElement.prepend(card);
      }
    }
    if (global.HoloOshiEngine && typeof global.HoloOshiEngine.highlightCardsByChannel === "function") {
      global.HoloOshiEngine.highlightCardsByChannel(document);
    }
  }

  function makeUserSilhouetteSvg() {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "hv-user-icon-svg");
    svg.setAttribute("aria-hidden", "true");
    const c = document.createElementNS(NS, "circle");
    c.setAttribute("cx", "12");
    c.setAttribute("cy", "8");
    c.setAttribute("r", "4");
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", "M4.5 20c1.4-3.6 4.1-5.5 7.5-5.5s6.1 1.9 7.5 5.5");
    svg.appendChild(c);
    svg.appendChild(p);
    return svg;
  }

  function renderTopbarSlot() {
    const topbar = document.querySelector(".client-topbar") || document.querySelector(".viewer-topbar");
    if (!topbar) return;

    let slot = document.getElementById("hvUserSlot");
    if (!slot) {
      slot = makeEl("div", "hv-user-slot");
      slot.id = "hvUserSlot";
      topbar.appendChild(slot);
    }
    slot.replaceChildren();

    if (!userState.loaded) return;

    const oshiProf = userState.primaryOshi && oshiProfilesCache ? oshiProfilesCache.get(userState.primaryOshi) : null;
    const btn = makeEl("button", oshiProf ? "hv-user-btn has-oshi" : "hv-user-btn");
    btn.type = "button";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-haspopup", "menu");
    btn.setAttribute(
      "aria-label",
      oshiProf ? `我的主推：${oshiProf.name}（開啟帳號與版面選單）` : "使用者登入與我的專區"
    );
    btn.title = oshiProf ? `我的主推：${oshiProf.name}` : (userState.authenticated ? (userState.user?.name || "我的帳號") : "登入 / 切換主推版面");

    if (oshiProf && oshiProf.avatar_url) {
      const img = makeEl("img", "hv-user-avatar");
      img.src = oshiProf.avatar_url;
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      btn.appendChild(img);
    } else if (userState.authenticated && userState.user && userState.user.avatar) {
      const img = makeEl("img", "hv-user-avatar");
      img.src = userState.user.avatar;
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      btn.appendChild(img);
    } else {
      btn.appendChild(makeUserSilhouetteSvg());
    }

    const menu = makeEl("div", "hv-user-menu");
    menu.hidden = true;

    // Header: account status + current primary oshi
    const head = makeEl("div", "hv-user-menu-head");
    if (oshiProf && oshiProf.avatar_url) {
      const img2 = makeEl("img");
      img2.src = oshiProf.avatar_url;
      img2.alt = "";
      img2.referrerPolicy = "no-referrer";
      head.appendChild(img2);
    } else if (userState.authenticated && userState.user && userState.user.avatar) {
      const img2 = makeEl("img");
      img2.src = userState.user.avatar;
      img2.alt = "";
      img2.referrerPolicy = "no-referrer";
      head.appendChild(img2);
    }
    const headText = makeEl("div");
    headText.appendChild(
      makeEl(
        "div",
        "hv-user-menu-name",
        userState.authenticated ? (userState.user?.name || "已登入帳號") : "訪客模式（未登入）"
      )
    );
    headText.appendChild(
      makeEl(
        "div",
        "hv-user-menu-sub",
        oshiProf ? `目前主推：${oshiProf.name}` : "尚未設定主推（免登入即可切換）"
      )
    );
    head.appendChild(headText);
    menu.appendChild(head);

    // Quick Primary Oshi switcher (works WITHOUT login!)
    const pickerWrap = makeEl("div", "hv-oshi-mini-picker");
    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.placeholder = "切換我的主推（免登入，換頭像與應援色）";
    const listBox = makeEl("div", "hv-oshi-mini-list");

    function renderMiniOshiList(query) {
      listBox.replaceChildren();
      const q = String(query || "").trim().toLowerCase();
      const all = oshiProfilesCache ? Array.from(oshiProfilesCache.values()) : [];
      const filtered = q ? all.filter((m) => m.name.toLowerCase().includes(q)) : all.slice(0, 14);
      for (const m of filtered.slice(0, 20)) {
        const active = userState.primaryOshi === m.channel_id;
        const chip = makeEl("button", "hv-oshi-mini-chip", active ? `✓ ${m.name}` : m.name);
        chip.type = "button";
        chip.setAttribute("aria-pressed", String(active));
        chip.addEventListener("click", () => {
          setPrimaryOshi(active ? null : m.channel_id);
        });
        listBox.appendChild(chip);
      }
    }
    searchInput.addEventListener("input", () => renderMiniOshiList(searchInput.value));
    renderMiniOshiList("");
    pickerWrap.appendChild(searchInput);
    pickerWrap.appendChild(listBox);
    menu.appendChild(pickerWrap);

    if (userState.authenticated && userState.user) {
      const syncLabel = makeEl("label", "hv-user-toggle-row");
      syncLabel.appendChild(makeEl("span", "", "同步觀看紀錄到 YouTube"));
      const syncInput = document.createElement("input");
      syncInput.type = "checkbox";
      syncInput.checked = Boolean(userState.user.sync_yt_embed);
      syncInput.addEventListener("change", async () => {
        syncInput.disabled = true;
        await updateSettings({ sync_yt_embed: syncInput.checked });
        syncInput.disabled = false;
      });
      syncLabel.appendChild(syncInput);
      menu.appendChild(syncLabel);
      menu.appendChild(
        makeEl(
          "div",
          "hv-user-toggle-note",
          "開啟後將改用標準 YouTube 播放器（需瀏覽器已登入 YT 且允許第三方 Cookie；Safari / 無痕可能不生效）。"
        )
      );
    } else if (userState.configured) {
      const loginLink = makeEl("a", "hv-user-menu-link", "使用 Google 登入（跨裝置同步）");
      const next = encodeURIComponent(global.location.pathname + global.location.search);
      loginLink.href = `/auth/google/start?next=${next}`;
      menu.appendChild(loginLink);
    }

    const dashLink = makeEl("a", "hv-user-menu-link", "前往觀看儀表板 →");
    dashLink.href = "/me/";
    menu.appendChild(dashLink);

    if (userState.authenticated) {
      const logoutBtn = makeEl("button", "hv-user-menu-logout", "登出");
      logoutBtn.type = "button";
      logoutBtn.addEventListener("click", () => {
        menu.hidden = true;
        logout();
      });
      menu.appendChild(logoutBtn);
    }

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const nextOpen = menu.hidden;
      menu.hidden = !nextOpen;
      btn.setAttribute("aria-expanded", String(nextOpen));
    });
    document.addEventListener("click", (e) => {
      if (!slot.contains(e.target)) {
        menu.hidden = true;
        btn.setAttribute("aria-expanded", "false");
      }
    });

    slot.appendChild(btn);
    slot.appendChild(menu);
  }

  function boot() {
    global.addEventListener("message", handleYouTubeMessage);
    global.setInterval(() => flushAllSessions(false), FLUSH_INTERVAL_MS);
    global.addEventListener("pagehide", () => flushAllSessions(true));
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushAllSessions(true);
    });
    if (global.HoloOshiEngine && typeof global.HoloOshiEngine.init === "function") {
      global.HoloOshiEngine
        .init({ registryUrl: "/assets/oshi/oshi-registry-all-68.json" })
        .then(() => {
          global.HoloOshiEngine.highlightCardsByChannel(document);
          const homeRoot = document.getElementById("home") || document.getElementById("history");
          if (homeRoot && typeof MutationObserver !== "undefined") {
            let pending = 0;
            new MutationObserver(() => {
              if (pending) return;
              pending = global.requestAnimationFrame(() => {
                pending = 0;
                global.HoloOshiEngine.highlightCardsByChannel(document);
              });
            }).observe(document.body, { childList: true, subtree: true });
          }
        })
        .catch(() => {});
      global.addEventListener("holodocchi:oshi-change", () => {
        global.HoloOshiEngine.highlightCardsByChannel(document);
        renderTopbarSlot();
      });
    }
    refreshUser();
  }

  global.HoloUser = Object.freeze({
    getState: getPublicState,
    getYtEmbedOrigin,
    refresh: refreshUser,
    updateSettings,
    logout,
    isFavoriteChannel: (cid) => userState.favorites.has(cid),
    toggleFavoriteChannel,
    isFavoriteVideo: (vid) => userState.favoriteVideos.has(vid),
    toggleFavoriteVideo,
    setPrimaryOshi,
    trackVideoMeta,
    getAnonWatchHistory,
    clearAnonWatchHistory,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})(window);
