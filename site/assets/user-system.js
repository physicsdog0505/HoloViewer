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
  const SHORTS_AUTOPLAY_KEY = "hv_shorts_autoplay_v1";
  const MUSIC_AUTO_NEXT_KEY = "hv_music_auto_next_stream_v1";
  const ME_CACHE_KEY = "hv_user_me_cache_v1";
  const FAV_STATUS_CACHE_KEY = "hv_fav_sub_status_v1";
  const FAV_STATUS_TTL_MS = 2 * 60 * 1000; // 2 minutes
  const SEEN_NOTIF_LOCAL_KEY = "hv_seen_sub_notifs_v1";
  const ME_SLIDING_TTL_MS = 60 * 60 * 1000; // 1 hour sliding TTL
  const ME_HARD_TTL_MS = 6 * 60 * 60 * 1000; // 6 hour max cache age before background revalidation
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
    google_configured: false,
    discord_configured: false,
    authenticated: false,
    user: null,
    favorites: new Set(),
    favoriteVideos: new Set(),
    favoriteVideoDetails: new Map(), // videoId -> { created_at, video_title, channel_id, channel_name }
    primaryOshi: null,
  };

  let favSubStatusCache = null; // { updated_at, queued, unavailable, completed }
  let favSubStatusPromise = null;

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
    const prev = userState.primaryOshi || loadLocalPrimaryOshi();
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
    }
    if (userState.loaded) writeMeCache();
    if (!next && prev && userState.authenticated && CHANNEL_ID_RE.test(String(prev))) {
      // Clear cloud primary flag so other devices also reset to the default theme
      try {
        await fetch("/api/user/favorites", {
          method: "POST",
          credentials: "same-origin",
          keepalive: true,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ target_type: "channel", target_id: prev, is_primary: false }),
        });
      } catch {
        // ignore
      }
    }
    if (next && userState.authenticated) {
      try {
        await fetch("/api/user/favorites", {
          method: "POST",
          credentials: "same-origin",
          keepalive: true,
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ target_type: "channel", target_id: next, is_primary: true }),
        });
      } catch {
        // ignore
      }
    }
    await loadOshiProfiles();
    document.documentElement.classList.toggle("hv-authenticated", Boolean(userState.authenticated));
    applyPrimaryOshiTheme();
    renderTopbarSlot();
    syncHomeFavoriteCards();
    syncBookmarkButtons();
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
      google_configured: userState.google_configured,
      discord_configured: userState.discord_configured,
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

  function getShortsAutoplay() {
    if (userState.loaded && userState.authenticated && userState.user && userState.user.settings && typeof userState.user.settings.shorts_autoplay === "boolean") {
      return userState.user.settings.shorts_autoplay;
    }
    try {
      return global.localStorage.getItem(SHORTS_AUTOPLAY_KEY) !== "0";
    } catch {
      return true;
    }
  }

  async function setShortsAutoplay(enabled) {
    const val = Boolean(enabled);
    try {
      global.localStorage.setItem(SHORTS_AUTOPLAY_KEY, val ? "1" : "0");
    } catch {}
    if (userState.authenticated) {
      return updateSettings({ settings: { shorts_autoplay: val } });
    }
    return { ok: true, localOnly: true };
  }

  function getMusicAutoNextStream() {
    if (userState.loaded && userState.authenticated && userState.user && userState.user.settings && typeof userState.user.settings.music_auto_next_stream === "boolean") {
      return userState.user.settings.music_auto_next_stream;
    }
    try {
      return global.localStorage.getItem(MUSIC_AUTO_NEXT_KEY) !== "0";
    } catch {
      return true;
    }
  }

  async function setMusicAutoNextStream(enabled) {
    const val = Boolean(enabled);
    try {
      global.localStorage.setItem(MUSIC_AUTO_NEXT_KEY, val ? "1" : "0");
    } catch {}
    if (userState.authenticated) {
      return updateSettings({ settings: { music_auto_next_stream: val } });
    }
    return { ok: true, localOnly: true };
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

  const ANON_PAUSE_KEY = "hv_anon_pause_v1";

  function getAnonPauseHistory() {
    try {
      return global.localStorage.getItem(ANON_PAUSE_KEY) === "1";
    } catch {
      return false;
    }
  }

  function setAnonPauseHistory(paused) {
    try {
      global.localStorage.setItem(ANON_PAUSE_KEY, paused ? "1" : "0");
    } catch {
      // ignore
    }
  }

  function recordAnonWatch(entry) {
    if (getAnonPauseHistory()) return;
    if (!VIDEO_ID_RE.test(entry.video_id) || !CHANNEL_ID_RE.test(entry.channel_id)) return;
    const list = readStorageJson(ANON_WATCH_KEY, []);
    const arr = Array.isArray(list) ? list : [];
    const now = Math.floor(Date.now() / 1000);
    const src = entry.source === "music" ? "music" : "viewer";
    const statDate = entry.stat_date || localDateStr();
    const statHour = Number.isInteger(Number(entry.stat_hour)) ? Number(entry.stat_hour) : new Date().getHours();
    const idx = arr.findIndex((item) => item && item.video_id === entry.video_id && (item.source || "viewer") === src);
    if (idx >= 0) {
      const prev = arr[idx];
      arr[idx] = {
        ...prev,
        source: src,
        channel_id: entry.channel_id || prev.channel_id,
        channel_name: entry.channel_name || prev.channel_name || "",
        video_title: entry.video_title || prev.video_title || "",
        watch_seconds: Math.max(0, Number(prev.watch_seconds || 0)) + Math.max(0, Number(entry.delta_seconds || 0)),
        last_position: Number(entry.last_position || 0) > 0 ? Number(entry.last_position) : Number(prev.last_position || 0),
        stat_date: statDate,
        stat_hour: statHour,
        last_watched_at: now,
      };
    } else {
      arr.unshift({
        video_id: entry.video_id,
        source: src,
        channel_id: entry.channel_id,
        channel_name: entry.channel_name || "",
        video_title: entry.video_title || "",
        watch_seconds: Math.max(0, Number(entry.delta_seconds || 0)),
        last_position: Math.max(0, Number(entry.last_position || 0)),
        stat_date: statDate,
        stat_hour: statHour,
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

  function clearAnonWatchHistory(videoId, source) {
    if (videoId) {
      const next = getAnonWatchHistory().filter((item) => {
        if (!item) return false;
        if (item.video_id !== videoId) return true;
        if (source && (item.source || "viewer") !== source) return true;
        return false;
      });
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

  function readMeCache() {
    const raw = readStorageJson(ME_CACHE_KEY, null);
    if (!raw || typeof raw !== "object") return null;
    return raw;
  }

  function writeMeCache(resetCachedAt) {
    const now = Date.now();
    const prev = readMeCache();
    const cachedAt = resetCachedAt || !prev || !Number.isFinite(prev.cachedAt) ? now : prev.cachedAt;
    const payload = {
      configured: Boolean(userState.configured),
      google_configured: Boolean(userState.google_configured),
      discord_configured: Boolean(userState.discord_configured),
      authenticated: Boolean(userState.authenticated),
      user: userState.authenticated && userState.user ? {
        id: userState.user.id,
        name: userState.user.name,
        avatar: userState.user.avatar,
        sync_yt_embed: Boolean(userState.user.sync_yt_embed),
        pause_history: Boolean(userState.user.pause_history),
        settings: userState.user.settings || {},
      } : null,
      favorites: Array.from(userState.favorites),
      favoriteVideos: Array.from(userState.favoriteVideos),
      favoriteVideoDetails: Array.from(userState.favoriteVideoDetails.entries()),
      primaryOshi: userState.primaryOshi || null,
      cachedAt,
      expiresAt: now + ME_SLIDING_TTL_MS,
    };
    writeStorageJson(ME_CACHE_KEY, payload);
  }

  function clearMeCache() {
    try {
      global.localStorage.removeItem(ME_CACHE_KEY);
    } catch {
      // ignore
    }
  }

  function hydrateFromMeCache() {
    const cache = readMeCache();
    if (!cache) return { hit: false, fresh: false };
    const now = Date.now();
    userState.loaded = true;
    userState.configured = Boolean(cache.configured);
    userState.google_configured = Boolean(cache.google_configured ?? cache.configured);
    userState.discord_configured = Boolean(cache.discord_configured);
    userState.authenticated = Boolean(cache.authenticated && cache.user);
    userState.user = userState.authenticated ? cache.user : null;
    userState.favorites = new Set(Array.isArray(cache.favorites) ? cache.favorites.filter((id) => CHANNEL_ID_RE.test(String(id))) : []);
    userState.favoriteVideos = new Set(userState.authenticated && Array.isArray(cache.favoriteVideos) ? cache.favoriteVideos.filter((id) => VIDEO_ID_RE.test(String(id))) : []);
    userState.favoriteVideoDetails = new Map();
    if (userState.authenticated && Array.isArray(cache.favoriteVideoDetails)) {
      for (const pair of cache.favoriteVideoDetails) {
        if (Array.isArray(pair) && VIDEO_ID_RE.test(String(pair[0])) && pair[1] && typeof pair[1] === "object") {
          userState.favoriteVideoDetails.set(String(pair[0]), pair[1]);
        }
      }
    }
    userState.primaryOshi = cache.primaryOshi || loadLocalPrimaryOshi();

    document.documentElement.classList.toggle("hv-authenticated", Boolean(userState.authenticated));
    renderTopbarSlot();
    syncHomeFavoriteCards();
    syncBookmarkButtons();
    emitChange();

    const fresh = Number.isFinite(cache.expiresAt)
      && Number.isFinite(cache.cachedAt)
      && typeof cache.discord_configured === "boolean"
      && now < cache.expiresAt
      && (now - cache.cachedAt) < ME_HARD_TTL_MS;
    if (fresh) {
      // Slide TTL forward on navigation
      writeStorageJson(ME_CACHE_KEY, { ...cache, expiresAt: now + ME_SLIDING_TTL_MS });
    }
    return { hit: true, fresh };
  }

  async function refreshUser() {
    try {
      const res = await fetch("/api/user/me", { credentials: "same-origin" });
      if (!res.ok) throw new Error("me_failed");
      const data = await res.json();
      userState.loaded = true;
      userState.configured = Boolean(data.configured);
      userState.google_configured = Boolean(data.google_configured ?? data.configured);
      userState.discord_configured = Boolean(data.discord_configured);
      userState.authenticated = Boolean(data.authenticated && data.user);
      userState.user = userState.authenticated ? data.user : null;
      userState.favorites = new Set();
      userState.favoriteVideos = new Set();
      userState.favoriteVideoDetails = new Map();
      userState.primaryOshi = loadLocalPrimaryOshi();

      if (userState.authenticated) {
        try {
          global.localStorage.setItem(SYNC_CACHE_KEY, userState.user.sync_yt_embed ? "1" : "0");
          if (userState.user.settings && typeof userState.user.settings.shorts_autoplay === "boolean") {
            global.localStorage.setItem(SHORTS_AUTOPLAY_KEY, userState.user.settings.shorts_autoplay ? "1" : "0");
          }
          if (userState.user.settings && typeof userState.user.settings.music_auto_next_stream === "boolean") {
            global.localStorage.setItem(MUSIC_AUTO_NEXT_KEY, userState.user.settings.music_auto_next_stream ? "1" : "0");
          }
        } catch {
          // ignore
        }
        for (const f of data.favorites || []) {
          if (f.target_type === "channel" && CHANNEL_ID_RE.test(f.target_id)) {
            userState.favorites.add(f.target_id);
            if (f.is_primary) userState.primaryOshi = f.target_id;
          } else if (f.target_type === "video" && VIDEO_ID_RE.test(f.target_id)) {
            userState.favoriteVideos.add(f.target_id);
            const m = f.meta && typeof f.meta === "object" ? f.meta : {};
            userState.favoriteVideoDetails.set(f.target_id, {
              created_at: Number(f.created_at || 0),
              video_title: String(m.video_title || ""),
              channel_id: String(m.channel_id || ""),
              channel_name: String(m.channel_name || ""),
            });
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
        userState.favoriteVideos = new Set();
        userState.favoriteVideoDetails = new Map();
      }
    } catch {
      userState.loaded = true;
      userState.configured = false;
      userState.authenticated = false;
      userState.user = null;
      userState.favorites = loadAnonFavorites();
      userState.favoriteVideos = new Set();
      userState.favoriteVideoDetails = new Map();
      try {
        global.localStorage.removeItem(SYNC_CACHE_KEY);
      } catch {
        // ignore
      }
    }
    await loadOshiProfiles();
    writeMeCache(true);
    document.documentElement.classList.toggle("hv-authenticated", Boolean(userState.authenticated));
    applyPrimaryOshiTheme();
    syncOshiEngineWithAccount();
    renderTopbarSlot();
    syncHomeFavoriteCards();
    syncBookmarkButtons();
    if (userState.authenticated && userState.favoriteVideos.size > 0) {
      getFavoritesTranslationStatus()
        .then(() => {
          maybeClearCurrentViewerNotif();
          renderTopbarSlot();
          emitChange();
        })
        .catch(() => {});
    }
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
      if (data.settings && typeof data.settings === "object") {
        userState.user.settings = data.settings;
      }
      try {
        global.localStorage.setItem(SYNC_CACHE_KEY, userState.user.sync_yt_embed ? "1" : "0");
      } catch {
        // ignore
      }
    }
    writeMeCache(false);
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
    clearMeCache();
    userState.authenticated = false;
    userState.user = null;
    userState.favorites = loadAnonFavorites();
    userState.favoriteVideos = new Set();
    userState.primaryOshi = null;
    document.documentElement.classList.remove("hv-authenticated");
    renderTopbarSlot();
    syncBookmarkButtons();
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
    else writeMeCache(false);
    emitChange();
    return !isFav;
  }

  let loginToastTimer = 0;
  function showLoginPrompt(message) {
    let toast = document.getElementById("hvLoginToast");
    if (!toast) {
      toast = makeEl("div", "hv-login-toast");
      toast.id = "hvLoginToast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.replaceChildren();
    toast.appendChild(makeEl("span", "hv-login-toast-msg", message || "登入帳號即可跨裝置收藏影片與管理歌單"));
    const nextPath = `${global.location.pathname || "/"}${global.location.search || ""}`;
    if (userState.google_configured !== false) {
      const loginLink = makeEl("a", "hv-login-toast-btn", "Google 登入");
      loginLink.href = `/auth/google/start?next=${encodeURIComponent(nextPath)}`;
      toast.appendChild(loginLink);
    }
    if (userState.discord_configured) {
      const discordLink = makeEl("a", "hv-login-toast-btn hv-login-toast-discord", "Discord 登入");
      discordLink.href = `/auth/discord/start?next=${encodeURIComponent(nextPath)}`;
      toast.appendChild(discordLink);
    }
    const closeBtn = makeEl("button", "hv-login-toast-close", "×");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "關閉提示");
    closeBtn.addEventListener("click", () => {
      toast.hidden = true;
      if (loginToastTimer) {
        global.clearTimeout(loginToastTimer);
        loginToastTimer = 0;
      }
    });
    toast.appendChild(closeBtn);
    toast.hidden = false;
    if (loginToastTimer) global.clearTimeout(loginToastTimer);
    loginToastTimer = global.setTimeout(() => {
      toast.hidden = true;
      loginToastTimer = 0;
    }, 6500);
  }

  const bookmarkTemplates = new Map();
  function makeBookmarkSvg(filled) {
    const key = Boolean(filled);
    if (bookmarkTemplates.has(key)) return bookmarkTemplates.get(key).cloneNode(true);
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "hv-bookmark-svg");
    svg.setAttribute("aria-hidden", "true");
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", "M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-3.8L6 21V4.5z");
    p.setAttribute("fill", filled ? "currentColor" : "none");
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "1.9");
    p.setAttribute("stroke-linejoin", "round");
    svg.appendChild(p);
    bookmarkTemplates.set(key, svg);
    return svg.cloneNode(true);
  }

  function syncBookmarkButtons(root = document) {
    const btns = root.querySelectorAll("[data-bookmark-video-id]");
    for (const btn of btns) {
      const vid = btn.dataset.bookmarkVideoId || "";
      if (!VIDEO_ID_RE.test(vid)) continue;
      const saved = userState.authenticated && userState.favoriteVideos.has(vid);
      btn.classList.toggle("is-saved", saved);
      if (btn.getAttribute("aria-pressed") !== String(saved)) btn.setAttribute("aria-pressed", String(saved));
      const label = saved ? "已收藏（點擊取消收藏）" : userState.authenticated ? "收藏影片" : "登入後可收藏影片";
      if (btn.title !== label) btn.title = label;
      if (btn.getAttribute("aria-label") !== label) btn.setAttribute("aria-label", label);
      if (btn.dataset.bookmarkIconOnly === "1") {
        const icon = btn.querySelector("svg.hv-bookmark-svg path");
        const fill = saved ? "currentColor" : "none";
        if (!icon) btn.replaceChildren(makeBookmarkSvg(saved));
        else if (icon.getAttribute("fill") !== fill) icon.setAttribute("fill", fill);
      }
    }
  }

  async function toggleFavoriteVideo(videoId, meta) {
    if (!VIDEO_ID_RE.test(String(videoId || ""))) return false;
    if (!userState.authenticated) {
      showLoginPrompt("登入 Google 帳號即可跨裝置收藏影片");
      return false;
    }
    const isFav = userState.favoriteVideos.has(videoId);
    const cachedMeta = videoMetaCache.get(videoId) || {};
    const mergedMeta = {
      video_title: String(meta?.video_title || cachedMeta.video_title || "").trim(),
      channel_id: String(meta?.channel_id || cachedMeta.channel_id || "").trim(),
      channel_name: String(meta?.channel_name || cachedMeta.channel_name || "").trim(),
    };
    try {
      const res = await fetch("/api/user/favorites", {
        method: isFav ? "DELETE" : "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          isFav
            ? { target_type: "video", target_id: videoId }
            : { target_type: "video", target_id: videoId, meta: mergedMeta }
        ),
      });
      if (res.status === 401) {
        showLoginPrompt("請重新登入 Google 帳號以使用收藏功能");
        return false;
      }
      if (!res.ok) return isFav;
    } catch {
      return isFav;
    }
    if (isFav) userState.favoriteVideos.delete(videoId);
    else userState.favoriteVideos.add(videoId);
    writeMeCache(false);
    syncBookmarkButtons();
    emitChange();
    return !isFav;
  }

  function detectDefaultSource() {
    const p = String(global.location?.pathname || "");
    return p === "/m" || p.startsWith("/m/") ? "music" : "viewer";
  }

  function trackVideoMeta(videoId, meta) {
    if (!VIDEO_ID_RE.test(String(videoId || "")) || !meta) return;
    const prev = videoMetaCache.get(videoId) || {};
    const src = meta.source === "music" ? "music" : meta.source === "viewer" ? "viewer" : (prev.source || detectDefaultSource());
    videoMetaCache.set(videoId, {
      channel_id: CHANNEL_ID_RE.test(String(meta.channel_id || "")) ? meta.channel_id : prev.channel_id || "",
      channel_name: String(meta.channel_name || prev.channel_name || "").trim(),
      video_title: String(meta.video_title || prev.video_title || "").trim(),
      source: src,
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
    const meta = videoMetaCache.get(session.videoId) || {};
    if (!CHANNEL_ID_RE.test(meta.channel_id || "")) return;
    const resolvedSource =
      meta.source === "music" ? "music" : (meta.source === "shorts" ? "shorts" : detectDefaultSource());
    const minDelta = resolvedSource === "shorts" ? 3 : 10;
    if (delta < minDelta) return;
    session.pendingSec = 0;

    const payload = {
      video_id: session.videoId,
      channel_id: meta.channel_id,
      channel_name: meta.channel_name || "",
      video_title: meta.video_title || "",
      source: resolvedSource,
      delta_seconds: delta,
      last_position: Math.max(0, Math.round(session.lastPosition || 0)),
      stat_date: localDateStr(),
      stat_hour: new Date().getHours(),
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

  function recordMediaWatch({ videoId, channelId, channelName, videoTitle, deltaSeconds, source = "viewer", useBeacon = false }) {
    if (!VIDEO_ID_RE.test(String(videoId || ""))) return;
    if (!CHANNEL_ID_RE.test(String(channelId || ""))) return;
    const resolvedSource = source === "music" ? "music" : (source === "shorts" ? "shorts" : "viewer");
    const minDelta = resolvedSource === "shorts" ? 3 : 5;
    const delta = Math.min(1800, Math.round(Number(deltaSeconds) || 0));
    if (delta < minDelta) return;

    const payload = {
      video_id: String(videoId),
      channel_id: String(channelId),
      channel_name: String(channelName || "").slice(0, 100),
      video_title: String(videoTitle || "").slice(0, 200),
      source: resolvedSource,
      delta_seconds: delta,
      last_position: delta,
      stat_date: localDateStr(),
      stat_hour: new Date().getHours(),
    };
    if (!userState.authenticated) {
      recordAnonWatch(payload);
      return;
    }
    if (userState.user && userState.user.pause_history) return;
    const body = JSON.stringify(payload);
    if (useBeacon && typeof navigator.sendBeacon === "function") {
      try {
        navigator.sendBeacon("/api/user/watch", new Blob([body], { type: "application/json" }));
        return;
      } catch {}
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
    for (const [sourceWin, session] of Array.from(activeSessions.entries())) {
      if (session.iframe && !session.iframe.isConnected) {
        if (session.playingSince) {
          const elapsed = Math.round((Date.now() - session.playingSince) / 1000);
          if (elapsed > 0 && elapsed <= 1800) session.pendingSec += elapsed;
          session.playingSince = null;
        }
        flushSession(session, useBeacon);
        activeSessions.delete(sourceWin);
        continue;
      }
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
            session = { videoId: vid, iframe, playingSince: null, lastPosition: 0, pendingSec: 0 };
            activeSessions.set(event.source, session);
          }
          break;
        }
      }
    }
    if (!session) return;

    if (data.event === "infoDelivery" && data.info && typeof data.info === "object") {
      const deliveredVid = data.info.videoData && typeof data.info.videoData.video_id === "string"
        ? data.info.videoData.video_id.trim()
        : "";
      if (VIDEO_ID_RE.test(deliveredVid) && deliveredVid !== session.videoId) {
        const wasPlaying = Boolean(session.playingSince);
        if (session.playingSince) {
          const elapsed = Math.round((Date.now() - session.playingSince) / 1000);
          if (elapsed > 0 && elapsed <= 1800) session.pendingSec += elapsed;
          session.playingSince = null;
        }
        flushSession(session, false);
        session.videoId = deliveredVid;
        session.lastPosition = 0;
        session.pendingSec = 0;
        if (wasPlaying) session.playingSince = Date.now();
      }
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
      // PLAYING: start wall-clock timer (timeline scrubbing never inflates watch time)
      if (!session.playingSince) session.playingSince = Date.now();
    } else if (ytState === 3) {
      // BUFFERING (e.g. while scrubbing timeline): bank elapsed playing time and pause clock
      if (session.playingSince) {
        const elapsed = Math.round((Date.now() - session.playingSince) / 1000);
        if (elapsed > 0 && elapsed <= 1800) session.pendingSec += elapsed;
        session.playingSince = null;
      }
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

  // Cross-device sync: logged-in accounts store the primary oshi in D1 (favorites.is_primary).
  // - Cloud has a primary -> apply it to the local Oshi theme engine on this device.
  // - Cloud has none but this device picked one -> upload it to the account.
  function syncOshiEngineWithAccount() {
    const engine = global.HoloOshiEngine;
    if (!userState.authenticated || !engine || typeof engine.getRegistry !== "function" || !engine.getRegistry()) return;
    const local = engine.loadState();
    const cloudCid = userState.primaryOshi;
    if (cloudCid && CHANNEL_ID_RE.test(String(cloudCid))) {
      const m = engine.getMemberByChannel(cloudCid);
      if (m && local.primaryOshi !== m.member_key) {
        engine.saveState({ primaryOshi: m.member_key, selectedOshis: [m.member_key], mode: "single" });
      }
      return;
    }
    if (local.primaryOshi && local.primaryOshi !== "none") {
      const m = engine.getMember(local.primaryOshi);
      if (m && m.channel_id) setPrimaryOshi(m.channel_id);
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
        const star = isFav ? "★" : "☆";
        if (btn.textContent !== star) btn.textContent = star;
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

  async function getFavoritesTranslationStatus(forceRefresh) {
    if (!forceRefresh && favSubStatusCache) return favSubStatusCache;
    if (!forceRefresh) {
      try {
        const raw = global.sessionStorage.getItem(FAV_STATUS_CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw);
          if (cached && cached.data && Number.isFinite(cached.fetchedAt) && Date.now() - cached.fetchedAt < FAV_STATUS_TTL_MS) {
            favSubStatusCache = cached.data;
            return favSubStatusCache;
          }
        }
      } catch {
        // ignore
      }
    }
    if (favSubStatusPromise && !forceRefresh) return favSubStatusPromise;
    favSubStatusPromise = fetch("/api/user/favorites-status", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const normalized = data && typeof data === "object"
          ? {
              updated_at: data.updated_at || null,
              queued: data.queued && typeof data.queued === "object" ? data.queued : {},
              unavailable: data.unavailable && typeof data.unavailable === "object" ? data.unavailable : {},
              completed: data.completed && typeof data.completed === "object" ? data.completed : {},
            }
          : { updated_at: null, queued: {}, unavailable: {}, completed: {} };
        favSubStatusCache = normalized;
        try {
          global.sessionStorage.setItem(FAV_STATUS_CACHE_KEY, JSON.stringify({ fetchedAt: Date.now(), data: normalized }));
        } catch {
          // ignore
        }
        return normalized;
      })
      .catch(() => favSubStatusCache || { updated_at: null, queued: {}, unavailable: {}, completed: {} })
      .finally(() => {
        favSubStatusPromise = null;
      });
    return favSubStatusPromise;
  }

  function getSeenNotifState() {
    const cloudSettings = userState.user && userState.user.settings && typeof userState.user.settings === "object"
      ? userState.user.settings
      : {};
    const localSeen = readStorageJson(SEEN_NOTIF_LOCAL_KEY, { ids: [], before: 0 });
    const ids = new Set([
      ...(Array.isArray(cloudSettings.seen_sub_notifs) ? cloudSettings.seen_sub_notifs : []),
      ...(Array.isArray(localSeen.ids) ? localSeen.ids : []),
    ]);
    const before = Math.max(
      Number(cloudSettings.seen_sub_notifs_before || 0),
      Number(localSeen.before || 0)
    );
    return { ids, before };
  }

  function computeSubtitleNotifications() {
    if (!userState.authenticated || !favSubStatusCache) return [];
    const completed = favSubStatusCache.completed || {};
    const { ids: seenIds, before: seenBefore } = getSeenNotifState();
    const items = [];
    for (const vid of userState.favoriteVideos) {
      const completedAt = Number(completed[vid] || 0);
      if (completedAt <= 0) continue;
      const detail = userState.favoriteVideoDetails.get(vid) || {};
      const favCreatedAt = Number(detail.created_at || 0);
      // Only notify if subtitle finished after (or at) the user favorited the video
      if (favCreatedAt > 0 && completedAt < favCreatedAt) continue;
      const unread = !seenIds.has(vid) && completedAt > seenBefore;
      items.push({
        video_id: vid,
        completed_at: completedAt,
        video_title: detail.video_title || vid,
        channel_name: detail.channel_name || "",
        unread,
      });
    }
    items.sort((a, b) => b.completed_at - a.completed_at);
    return items.slice(0, 15);
  }

  async function markSubtitleNotifsSeen(videoIds, markAllBeforeTs) {
    if (!userState.authenticated) return;
    const { ids: seenIds, before: prevBefore } = getSeenNotifState();
    for (const vid of videoIds || []) {
      if (VIDEO_ID_RE.test(String(vid))) seenIds.add(String(vid));
    }
    const nextBefore = markAllBeforeTs ? Math.max(prevBefore, Number(markAllBeforeTs)) : prevBefore;
    // Cap stored IDs to latest 80 so settings_json stays tiny
    const nextIds = Array.from(seenIds).slice(-80);
    writeStorageJson(SEEN_NOTIF_LOCAL_KEY, { ids: nextIds, before: nextBefore });
    if (userState.user) {
      const prevSettings = userState.user.settings && typeof userState.user.settings === "object"
        ? { ...userState.user.settings }
        : {};
      const nextSettings = {
        ...prevSettings,
        seen_sub_notifs: nextIds,
        seen_sub_notifs_before: nextBefore,
      };
      userState.user.settings = nextSettings;
      writeMeCache(false);
      renderTopbarSlot();
      try {
        await updateSettings({ settings: nextSettings });
      } catch {
        // local cache still prevents re-alerting
      }
    }
  }

  function getUnreadSubtitleNotifs() {
    return computeSubtitleNotifications().filter((n) => n.unread);
  }

  let notifPopoverOpen = false;
  let notifDocListenerBound = false;

  function makeNotifBellSvg() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("hv-notif-bell-svg");
    const p1 = document.createElementNS(ns, "path");
    p1.setAttribute("d", "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9");
    const p2 = document.createElementNS(ns, "path");
    p2.setAttribute("d", "M13.73 21a2 2 0 0 1-3.46 0");
    svg.appendChild(p1);
    svg.appendChild(p2);
    return svg;
  }

  function formatNotifRelativeTime(tsSec) {
    const ts = Number(tsSec || 0);
    if (!ts) return "";
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - ts);
    if (diff < 60) return "剛剛";
    if (diff < 3600) return `${Math.floor(diff / 60)} 分鐘前`;
    if (diff < 86400) return `${Math.floor(diff / 3600)} 小時前`;
    const days = Math.floor(diff / 86400);
    if (days <= 30) return `${days} 天前`;
    const d = new Date(ts * 1000);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function closeNotifPopover() {
    if (!notifPopoverOpen) return;
    notifPopoverOpen = false;
    const pop = document.getElementById("hvNotifPopover");
    if (pop) pop.hidden = true;
    const btn = document.getElementById("hvNotifBtn");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function bindNotifDocListeners() {
    if (notifDocListenerBound) return;
    notifDocListenerBound = true;
    document.addEventListener("click", (ev) => {
      if (!notifPopoverOpen) return;
      const wrap = document.getElementById("hvNotifWrap");
      if (wrap && wrap.contains(ev.target)) return;
      closeNotifPopover();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && notifPopoverOpen) closeNotifPopover();
    });
  }

  function buildNotifItemEl(item) {
    const a = makeEl("a", `hv-notif-item${item.unread ? " is-unread" : ""}`);
    a.href = `/viewer/?stream=${encodeURIComponent(item.video_id)}`;
    a.addEventListener("click", () => {
      if (item.unread) {
        markSubtitleNotifsSeen([item.video_id], 0);
      }
      closeNotifPopover();
    });

    const thumbWrap = makeEl("div", "hv-notif-thumb");
    const img = document.createElement("img");
    img.src = `https://i.ytimg.com/vi/${encodeURIComponent(item.video_id)}/mqdefault.jpg`;
    img.alt = "";
    img.loading = "lazy";
    thumbWrap.appendChild(img);
    a.appendChild(thumbWrap);

    const body = makeEl("div", "hv-notif-body");
    const topLine = makeEl("div", "hv-notif-top");
    if (item.unread) {
      topLine.appendChild(makeEl("span", "hv-notif-new-pill", "新翻譯"));
    } else {
      topLine.appendChild(makeEl("span", "hv-notif-done-pill", "中文字幕"));
    }
    const rel = formatNotifRelativeTime(item.completed_at);
    if (rel) topLine.appendChild(makeEl("span", "hv-notif-time", rel));
    body.appendChild(topLine);

    body.appendChild(makeEl("div", "hv-notif-title", item.video_title || item.video_id));
    if (item.channel_name) {
      body.appendChild(makeEl("div", "hv-notif-meta", item.channel_name));
    }
    a.appendChild(body);
    return a;
  }

  function populateNotifPopover(pop) {
    pop.replaceChildren();
    const allItems = computeSubtitleNotifications();
    const unreadItems = allItems.filter((n) => n.unread);
    const readItems = allItems.filter((n) => !n.unread);

    const head = makeEl("div", "hv-notif-head");
    const titleWrap = makeEl("div", "hv-notif-head-title");
    titleWrap.appendChild(makeEl("strong", "", "站內通知"));
    if (unreadItems.length > 0) {
      titleWrap.appendChild(makeEl("span", "hv-notif-head-badge", `${unreadItems.length} 則新翻譯`));
    }
    head.appendChild(titleWrap);

    if (unreadItems.length > 0) {
      const markAllBtn = makeEl("button", "hv-notif-mark-all", "全部標為已讀");
      markAllBtn.type = "button";
      markAllBtn.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        const maxTs = Math.max(
          ...unreadItems.map((n) => Number(n.completed_at || 0)),
          Math.floor(Date.now() / 1000)
        );
        await markSubtitleNotifsSeen(unreadItems.map((n) => n.video_id), maxTs);
        emitChange();
      });
      head.appendChild(markAllBtn);
    }
    pop.appendChild(head);

    const list = makeEl("div", "hv-notif-list");
    if (allItems.length === 0) {
      const empty = makeEl("div", "hv-notif-empty");
      empty.appendChild(makeEl("div", "hv-notif-empty-title", "目前沒有新的翻譯通知"));
      empty.appendChild(makeEl("div", "hv-notif-empty-sub", "收藏尚未翻譯的影片，完成中文字幕後會在此通知你。"));
      list.appendChild(empty);
    } else {
      if (unreadItems.length > 0) {
        list.appendChild(makeEl("div", "hv-notif-section-label", `未讀（${unreadItems.length}）`));
        for (const item of unreadItems) {
          list.appendChild(buildNotifItemEl(item));
        }
      }
      if (readItems.length > 0) {
        list.appendChild(makeEl("div", "hv-notif-section-label", "最近已完成翻譯"));
        for (const item of readItems) {
          list.appendChild(buildNotifItemEl(item));
        }
      }
    }
    pop.appendChild(list);

    const foot = makeEl("div", "hv-notif-foot");
    const footLink = makeEl("a", "hv-notif-foot-link", "前往我的收藏清單 →");
    footLink.href = "/me/?tab=saved";
    footLink.addEventListener("click", closeNotifPopover);
    foot.appendChild(footLink);
    pop.appendChild(foot);
  }

  function maybeClearCurrentViewerNotif() {
    if (!userState.authenticated) return;
    if (!/^\/viewer(\/|$)/.test(global.location.pathname || "")) return;
    const params = new URLSearchParams(global.location.search || "");
    const vids = [];
    const single = params.get("stream") || params.get("v") || "";
    if (VIDEO_ID_RE.test(single)) vids.push(single);
    const multi = params.get("streams") || "";
    if (multi) {
      for (const part of multi.split(",")) {
        const s = part.trim();
        if (VIDEO_ID_RE.test(s)) vids.push(s);
      }
    }
    if (!vids.length) return;
    const unreadSet = new Set(getUnreadSubtitleNotifs().map((n) => n.video_id));
    const matched = vids.filter((v) => unreadSet.has(v));
    if (matched.length > 0) {
      markSubtitleNotifsSeen(matched, 0);
    }
  }

  function renderTopbarSlot() {
    const topbar =
      document.querySelector(".client-topbar") ||
      document.querySelector(".viewer-topbar") ||
      document.querySelector(".watchalong-topbar");
    if (!topbar) return;

    let slot = document.getElementById("hvUserSlot");
    if (!slot) {
      slot = makeEl("div", "hv-user-slot");
      slot.id = "hvUserSlot";
      topbar.appendChild(slot);
    }
    slot.replaceChildren();

    if (!userState.loaded) return;

    const unreadCount = userState.authenticated ? getUnreadSubtitleNotifs().length : 0;
    const tzRoot = document.getElementById("talentZoneRoot");
    const pageMascotSrc = tzRoot && tzRoot.dataset ? tzRoot.dataset.oshiMascot : "";
    const pageOshiAccent = tzRoot && tzRoot.dataset ? tzRoot.dataset.oshiAccent : "";
    if (pageOshiAccent) {
      document.documentElement.style.setProperty("--hv-oshi-accent", pageOshiAccent);
    }
    const oshiEngine = global.HoloOshiEngine;
    const oshiKey = oshiEngine && typeof oshiEngine.loadState === "function" ? oshiEngine.loadState().primaryOshi : "none";
    const oshiKitMember =
      oshiEngine && oshiKey && oshiKey !== "none" && typeof oshiEngine.getMember === "function"
        ? oshiEngine.getMember(oshiKey)
        : null;
    const oshiProf = userState.primaryOshi && oshiProfilesCache ? oshiProfilesCache.get(userState.primaryOshi) : null;
    const hasAnyOshi = Boolean(pageMascotSrc || oshiKitMember || oshiProf);
    const link = makeEl("a", hasAnyOshi ? "hv-user-btn has-oshi" : "hv-user-btn");
    link.href = "/me/";
    const oshiName = oshiKitMember ? (oshiKitMember.name_zh || oshiKitMember.name_jp) : (oshiProf ? oshiProf.name : "");
    const label = userState.authenticated
      ? `${userState.user?.name || "我的帳號"}${oshiName ? ` · 主推：${oshiName}` : ""}（前往我的專區）`
      : (oshiName ? `我的主推：${oshiName}（前往個人專區）` : "登入 / 我的專區");
    link.setAttribute("aria-label", label);
    link.title = label;

    if (pageMascotSrc) {
      const img = makeEl("img", "hv-user-mascot");
      img.src = pageMascotSrc;
      img.alt = "";
      img.width = 24;
      img.height = 24;
      link.appendChild(img);
    } else if (oshiKitMember && typeof oshiEngine.createIconElement === "function") {
      const mascotEl = oshiEngine.createIconElement(oshiKey, { size: 24, usePixelAsset: true });
      mascotEl.classList.add("hv-user-mascot");
      link.appendChild(mascotEl);
    } else if (oshiProf && oshiProf.avatar_url) {
      const img = makeEl("img", "hv-user-avatar");
      img.src = oshiProf.avatar_url;
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      link.appendChild(img);
    } else if (userState.authenticated && userState.user && userState.user.avatar) {
      const img = makeEl("img", "hv-user-avatar");
      img.src = userState.user.avatar;
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      link.appendChild(img);
    } else {
      link.appendChild(makeUserSilhouetteSvg());
    }

    if (userState.authenticated) {
      bindNotifDocListeners();
      const wrap = makeEl("div", "hv-notif-wrap");
      wrap.id = "hvNotifWrap";

      const notifBtn = makeEl("button", `hv-notif-btn${unreadCount > 0 ? " has-unread" : ""}`);
      notifBtn.id = "hvNotifBtn";
      notifBtn.type = "button";
      const notifLabel = unreadCount > 0
        ? `站內通知（${unreadCount} 支收藏影片已完成中文字幕）`
        : "站內通知";
      notifBtn.setAttribute("aria-label", notifLabel);
      notifBtn.setAttribute("aria-haspopup", "dialog");
      notifBtn.setAttribute("aria-expanded", String(notifPopoverOpen));
      notifBtn.title = notifLabel;
      notifBtn.appendChild(makeNotifBellSvg());
      if (unreadCount > 0) {
        notifBtn.appendChild(makeEl("span", "hv-user-notif-dot", unreadCount > 9 ? "9+" : String(unreadCount)));
      }

      const pop = makeEl("div", "hv-notif-popover");
      pop.id = "hvNotifPopover";
      pop.setAttribute("role", "dialog");
      pop.setAttribute("aria-label", "站內通知");
      pop.hidden = !notifPopoverOpen;
      if (notifPopoverOpen) {
        populateNotifPopover(pop);
      }

      notifBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        notifPopoverOpen = !notifPopoverOpen;
        notifBtn.setAttribute("aria-expanded", String(notifPopoverOpen));
        pop.hidden = !notifPopoverOpen;
        if (notifPopoverOpen) {
          populateNotifPopover(pop);
        }
      });

      wrap.appendChild(notifBtn);
      wrap.appendChild(pop);
      slot.appendChild(wrap);
    }

    slot.appendChild(link);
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
          syncOshiEngineWithAccount();
          renderTopbarSlot();
          const homeRoot = document.getElementById("home") || document.getElementById("history");
          if (homeRoot && typeof MutationObserver !== "undefined") {
            const dirty = new Set();
            let pending = 0;
            new MutationObserver((records) => {
              for (const record of records) {
                if (record.type === "attributes") dirty.add(record.target);
                for (const root of record.addedNodes) {
                  if (root.nodeType !== 1) continue;
                  if (root.hasAttribute("data-channel-id")) dirty.add(root);
                  root.querySelectorAll("[data-channel-id]").forEach(card => dirty.add(card));
                }
              }
              if (!dirty.size || pending) return;
              pending = global.requestAnimationFrame(() => {
                pending = 0;
                const cards = Array.from(dirty).filter(card => card.isConnected);
                dirty.clear();
                const engine = global.HoloOshiEngine;
                if (engine.highlightChannelCards) engine.highlightChannelCards(cards);
                else engine.highlightCardsByChannel(document);
              });
            }).observe(document.body, { childList: true, subtree: true, attributeFilter: ["data-channel-id"] });
          }
        })
        .catch(() => {});
      global.addEventListener("holodocchi:oshi-ready", renderTopbarSlot);
      global.addEventListener("holodocchi:oshi-change", () => {
        global.HoloOshiEngine.highlightCardsByChannel(document);
        renderTopbarSlot();
      });
    }
    const { hit, fresh } = hydrateFromMeCache();
    const isMePage = /^\/me(\/|$)/.test(global.location.pathname || "");
    const searchStr = global.location.search || "";
    const hasAuthParam = /(?:^|[?&])auth_(?:error|ok)=/.test(searchStr);
    if (/(?:^|[?&])auth_ok=/.test(searchStr)) {
      clearMeCache();
      try {
        const cleanParams = new URLSearchParams(searchStr);
        cleanParams.delete("auth_ok");
        const cleanQs = cleanParams.toString();
        const cleanUrl = `${global.location.pathname}${cleanQs ? `?${cleanQs}` : ""}${global.location.hash || ""}`;
        global.history.replaceState(null, "", cleanUrl);
      } catch {
        // ignore
      }
    }
    if (hit && fresh && !isMePage && !hasAuthParam) {
      if (userState.authenticated && userState.favoriteVideos.size > 0) {
        getFavoritesTranslationStatus()
          .then(() => {
            maybeClearCurrentViewerNotif();
            renderTopbarSlot();
            emitChange();
          })
          .catch(() => {});
      }
      if (userState.primaryOshi) {
        loadOshiProfiles().then(() => {
          applyPrimaryOshiTheme();
          renderTopbarSlot();
        });
      }
      syncOshiEngineWithAccount();
      return;
    }
    refreshUser();
  }

  global.HoloUser = Object.freeze({
    getState: getPublicState,
    getYtEmbedOrigin,
    getShortsAutoplay,
    setShortsAutoplay,
    getMusicAutoNextStream,
    setMusicAutoNextStream,
    recordMediaWatch,
    refresh: refreshUser,
    refreshUser,
    updateSettings,
    logout,
    isFavoriteChannel: (cid) => userState.favorites.has(cid),
    toggleFavoriteChannel,
    isFavoriteVideo: (vid) => userState.authenticated && userState.favoriteVideos.has(vid),
    toggleFavoriteVideo,
    getFavoritesTranslationStatus,
    getUnreadSubtitleNotifs,
    getAllSubtitleNotifs: computeSubtitleNotifications,
    markSubtitleNotifsSeen,
    makeBookmarkSvg,
    syncBookmarkButtons,
    showLoginPrompt,
    setPrimaryOshi,
    trackVideoMeta,
    getAnonWatchHistory,
    clearAnonWatchHistory,
    getAnonPauseHistory,
    setAnonPauseHistory,
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  });

  // Site-wide AI remote navigation bridge for non-/m/ and non-/viewer/ pages (e.g. /, /history, /collab, /daily/, /oshi/, /me/)
  (function installSiteAiNavigateBridge() {
    const p = location.pathname || "/";
    if (p === "/m" || p.startsWith("/m/") || p === "/viewer" || p.startsWith("/viewer/")) return;
    let ws = null;
    let reconnectTimer = null;
    let retryMs = 3000;
    let shouldConnect = false;

    function sendSiteState() {
      if (!ws || ws.readyState !== 1) return;
      try {
        ws.send(
          JSON.stringify({
            type: "state",
            state: {
              url: `${location.pathname}${location.search}${location.hash}`,
              pathname: location.pathname,
              title: document.title || "",
              client_version: "20261228-site1",
            },
          })
        );
      } catch {}
    }

    function teardown() {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (ws) {
        try {
          ws.close(1000, "logout_or_unload");
        } catch {}
        ws = null;
      }
    }

    function connect() {
      if (!shouldConnect || ws) return;
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      try {
        const sock = new WebSocket(`${proto}//${location.host}/ai/v1/site/ws?v=20261228-site1&caps=navigate`);
        ws = sock;
        sock.addEventListener("open", () => {
          retryMs = 3000;
          sendSiteState();
        });
        sock.addEventListener("message", (ev) => {
          let msg;
          try {
            msg = JSON.parse(ev.data);
          } catch {
            return;
          }
          if (msg?.type === "ai_ctrl_command" && msg.command) {
            const cmd = msg.command;
            const cmdId = cmd.command_id || "";
            const action = String(cmd.action || "").trim().toLowerCase();
            if (action === "navigate") {
              const targetPath = String(cmd.url || cmd.path || "").trim();
              if (!targetPath.startsWith("/") || targetPath.startsWith("//") || /[\r\n\t\\]/.test(targetPath)) {
                if (sock.readyState === 1) {
                  sock.send(JSON.stringify({ type: "ack", command_id: cmdId, ok: false, error: "invalid_internal_url" }));
                }
                return;
              }
              if (sock.readyState === 1) {
                sock.send(JSON.stringify({ type: "ack", command_id: cmdId, ok: true }));
              }
              setTimeout(() => {
                window.location.assign(targetPath);
              }, 60);
            } else if (sock.readyState === 1) {
              sock.send(JSON.stringify({ type: "ack", command_id: cmdId, ok: false, error: `unsupported_action:${action}` }));
            }
          }
        });
        sock.addEventListener("close", () => {
          if (ws === sock) ws = null;
          if (shouldConnect) {
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              connect();
            }, retryMs);
            retryMs = Math.min(30000, Math.round(retryMs * 1.6));
          }
        });
        sock.addEventListener("error", () => {
          try {
            sock.close();
          } catch {}
        });
      } catch {
        ws = null;
      }
    }

    const syncAuth = (st) => {
      const authed = Boolean(st?.authenticated);
      shouldConnect = authed;
      if (authed) connect();
      else teardown();
    };
    listeners.add(syncAuth);
    syncAuth(getPublicState());
    window.addEventListener("popstate", sendSiteState);
    window.addEventListener("beforeunload", teardown);
  })();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})(window);
