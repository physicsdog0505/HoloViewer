(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.HoloMeRecapBackup = factory(root);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (global) {
  "use strict";

  const BACKUP_FORMAT = "holodocchi-local-backup";
  const BACKUP_VERSION = 1;
  const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
  const MAX_WATCH_ITEMS = 100;
  const MAX_FAV_CHANNELS = 100;
  const MAX_FAV_VIDEOS = 200;

  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{20,30}$/;

  const BACKUP_KEYS = [
    "hv_anon_watch_v1",
    "hv_anon_favs_v1",
    "hv_anon_fav_videos_v1",
    "hv_anon_pause_v1",
    "hv_primary_oshi_v1",
    "holodocchi.oshi.v2",
  ];

  const SYSTEM_FONT =
    'system-ui, -apple-system, "Segoe UI", "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';

  const PRESETS = {
    landscape: { width: 1200, height: 675, fileSuffix: "橫圖" },
    portrait: { width: 1080, height: 1350, fileSuffix: "直圖" },
  };

  let latestSnapshot = null; // { data, state, range, rangeLabel, source, memberDirectory, memberById, refreshDashboard }
  let currentOrientation = "landscape";
  let currentBlob = null;
  let avatarImageCache = new Map();
  let pendingImportPayload = null;
  let pendingOverwriteConfirm = false;

  const $ = (id) => (typeof document !== "undefined" ? document.getElementById(id) : null);

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function isStorageAvailable(storage = global.localStorage) {
    try {
      if (!storage) return false;
      const testKey = "__hv_storage_probe__";
      storage.setItem(testKey, "1");
      storage.removeItem(testKey);
      return true;
    } catch {
      return false;
    }
  }

  // =========================================================================
  // Pure Backup / Restore Validation & Merge Engine (Node & Browser testable)
  // =========================================================================

  function buildLocalBackupObject(storage = global.localStorage, nowIso = new Date().toISOString()) {
    if (!storage) throw new Error("localStorage 不可用");
    const data = {};

    const readJson = (key) => {
      const raw = storage.getItem(key);
      if (raw === null || raw === undefined) return undefined;
      try {
        return JSON.parse(raw);
      } catch {
        return undefined;
      }
    };

    const watch = readJson("hv_anon_watch_v1");
    if (Array.isArray(watch)) data.hv_anon_watch_v1 = watch.slice(0, MAX_WATCH_ITEMS);

    const favs = readJson("hv_anon_favs_v1");
    if (Array.isArray(favs)) data.hv_anon_favs_v1 = favs.slice(0, MAX_FAV_CHANNELS);

    const favVideos = readJson("hv_anon_fav_videos_v1");
    if (Array.isArray(favVideos)) data.hv_anon_fav_videos_v1 = favVideos.slice(0, MAX_FAV_VIDEOS);

    const pauseRaw = storage.getItem("hv_anon_pause_v1");
    if (pauseRaw === "0" || pauseRaw === "1") data.hv_anon_pause_v1 = pauseRaw;

    const primaryRaw = storage.getItem("hv_primary_oshi_v1");
    if (primaryRaw && CHANNEL_ID_RE.test(primaryRaw)) data.hv_primary_oshi_v1 = primaryRaw;

    const oshiV2 = readJson("holodocchi.oshi.v2");
    if (oshiV2 && typeof oshiV2 === "object" && !Array.isArray(oshiV2)) {
      data["holodocchi.oshi.v2"] = oshiV2;
    }

    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exported_at: nowIso,
      data,
    };
  }

  function sanitizeWatchEntry(item, idx) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: `hv_anon_watch_v1 第 ${idx + 1} 筆格式錯誤` };
    }
    const videoId = String(item.video_id || "").trim();
    if (!VIDEO_ID_RE.test(videoId)) {
      return { ok: false, error: `觀看紀錄第 ${idx + 1} 筆的 video_id 格式無效（${videoId || "空白"}）` };
    }
    const channelId = String(item.channel_id || "").trim();
    if (!CHANNEL_ID_RE.test(channelId)) {
      return { ok: false, error: `觀看紀錄第 ${idx + 1} 筆的 channel_id 格式無效（${channelId || "空白"}）` };
    }
    const source = item.source === "music" ? "music" : "viewer";
    const toNonNeg = (v, fallback = 0) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
    };
    const statHourNum = Number(item.stat_hour);
    const statHour =
      Number.isInteger(statHourNum) && statHourNum >= 0 && statHourNum <= 23 ? statHourNum : 0;
    const statDateRaw = String(item.stat_date || "").trim();
    const statDate = /^\d{4}-\d{2}-\d{2}$/.test(statDateRaw) ? statDateRaw : "";

    return {
      ok: true,
      value: {
        video_id: videoId,
        source,
        channel_id: channelId,
        channel_name: String(item.channel_name || "").slice(0, 120),
        video_title: String(item.video_title || "").slice(0, 300),
        watch_seconds: toNonNeg(item.watch_seconds, 0),
        last_position: toNonNeg(item.last_position, 0),
        stat_date: statDate,
        stat_hour: statHour,
        last_watched_at: toNonNeg(item.last_watched_at, 0),
      },
    };
  }

  function validateLocalBackupText(rawText, byteLength = null) {
    const size = byteLength !== null ? byteLength : new TextEncoder().encode(String(rawText || "")).length;
    if (size > MAX_BACKUP_BYTES) {
      return { ok: false, error: "備份檔案超過 2 MB 上限，已拒絕匯入。" };
    }
    let parsed;
    try {
      parsed = JSON.parse(String(rawText || ""));
    } catch {
      return { ok: false, error: "檔案不是合法的 JSON 格式。" };
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "備份檔根結構無效。" };
    }
    if (parsed.format !== BACKUP_FORMAT) {
      return { ok: false, error: `備份檔 format 不符（需為 ${BACKUP_FORMAT}）。` };
    }
    if (parsed.version !== BACKUP_VERSION) {
      return { ok: false, error: `不支援的備份版本（version=${String(parsed.version)}，需為 1）。` };
    }
    if (!parsed.data || typeof parsed.data !== "object" || Array.isArray(parsed.data)) {
      return { ok: false, error: "備份檔缺少有效的 data 區塊。" };
    }

    const d = parsed.data;
    const normalized = {};

    if (d.hv_anon_watch_v1 !== undefined) {
      if (!Array.isArray(d.hv_anon_watch_v1)) {
        return { ok: false, error: "hv_anon_watch_v1 必須是陣列。" };
      }
      const watchList = [];
      for (let i = 0; i < d.hv_anon_watch_v1.length; i += 1) {
        const res = sanitizeWatchEntry(d.hv_anon_watch_v1[i], i);
        if (!res.ok) return res;
        watchList.push(res.value);
      }
      normalized.hv_anon_watch_v1 = watchList;
    } else {
      normalized.hv_anon_watch_v1 = [];
    }

    if (d.hv_anon_favs_v1 !== undefined) {
      if (!Array.isArray(d.hv_anon_favs_v1)) {
        return { ok: false, error: "hv_anon_favs_v1 必須是陣列。" };
      }
      const favs = [];
      for (let i = 0; i < d.hv_anon_favs_v1.length; i += 1) {
        const cid = String(d.hv_anon_favs_v1[i] || "").trim();
        if (!CHANNEL_ID_RE.test(cid)) {
          return { ok: false, error: `hv_anon_favs_v1 第 ${i + 1} 筆 channel_id 格式無效。` };
        }
        if (!favs.includes(cid)) favs.push(cid);
      }
      normalized.hv_anon_favs_v1 = favs.slice(0, MAX_FAV_CHANNELS);
    }

    if (d.hv_anon_fav_videos_v1 !== undefined) {
      if (!Array.isArray(d.hv_anon_fav_videos_v1)) {
        return { ok: false, error: "hv_anon_fav_videos_v1 必須是陣列。" };
      }
      const vids = [];
      for (let i = 0; i < d.hv_anon_fav_videos_v1.length; i += 1) {
        const vid = String(d.hv_anon_fav_videos_v1[i] || "").trim();
        if (!VIDEO_ID_RE.test(vid)) {
          return { ok: false, error: `hv_anon_fav_videos_v1 第 ${i + 1} 筆 video_id 格式無效。` };
        }
        if (!vids.includes(vid)) vids.push(vid);
      }
      normalized.hv_anon_fav_videos_v1 = vids.slice(0, MAX_FAV_VIDEOS);
    }

    if (d.hv_anon_pause_v1 !== undefined && d.hv_anon_pause_v1 !== null && d.hv_anon_pause_v1 !== "") {
      const p = String(d.hv_anon_pause_v1);
      if (p !== "0" && p !== "1") {
        return { ok: false, error: "hv_anon_pause_v1 值無效（需為 '0' 或 '1'）。" };
      }
      normalized.hv_anon_pause_v1 = p;
    }

    if (d.hv_primary_oshi_v1 !== undefined && d.hv_primary_oshi_v1 !== null && d.hv_primary_oshi_v1 !== "") {
      const pri = String(d.hv_primary_oshi_v1).trim();
      if (!CHANNEL_ID_RE.test(pri)) {
        return { ok: false, error: "hv_primary_oshi_v1 的 channel_id 格式無效。" };
      }
      normalized.hv_primary_oshi_v1 = pri;
    }

    if (d["holodocchi.oshi.v2"] !== undefined && d["holodocchi.oshi.v2"] !== null) {
      const oshi = d["holodocchi.oshi.v2"];
      if (typeof oshi !== "object" || Array.isArray(oshi)) {
        return { ok: false, error: "holodocchi.oshi.v2 必須為物件。" };
      }
      const safeOshi = {};
      if (typeof oshi.mode === "string" && ["layered", "blend", "live-auto"].includes(oshi.mode)) {
        safeOshi.mode = oshi.mode;
      }
      if (typeof oshi.primaryOshi === "string" && /^[a-z0-9_-]{1,40}$/i.test(oshi.primaryOshi)) {
        safeOshi.primaryOshi = oshi.primaryOshi;
      }
      if (Array.isArray(oshi.selectedOshis)) {
        safeOshi.selectedOshis = oshi.selectedOshis
          .map((x) => String(x || "").trim())
          .filter((x) => /^[a-z0-9_-]{1,40}$/i.test(x))
          .slice(0, 5);
      }
      if (oshi.variants && typeof oshi.variants === "object" && !Array.isArray(oshi.variants)) {
        const cleanVars = {};
        for (const [k, v] of Object.entries(oshi.variants)) {
          if (/^[a-z0-9_-]{1,40}$/i.test(k) && typeof v === "string" && /^[a-z0-9_-]{1,40}$/i.test(v)) {
            cleanVars[k] = v;
          }
        }
        safeOshi.variants = cleanVars;
      }
      normalized["holodocchi.oshi.v2"] = safeOshi;
    }

    return {
      ok: true,
      exportedAt: String(parsed.exported_at || ""),
      data: normalized,
      summary: {
        watchCount: (normalized.hv_anon_watch_v1 || []).length,
        favChannelCount: (normalized.hv_anon_favs_v1 || []).length,
        favVideoCount: (normalized.hv_anon_fav_videos_v1 || []).length,
      },
    };
  }

  function mergeWatchRecords(existingList, incomingList) {
    const map = new Map();
    const ingest = (entry) => {
      if (!entry || !VIDEO_ID_RE.test(String(entry.video_id || ""))) return;
      const src = entry.source === "music" ? "music" : "viewer";
      const key = `${entry.video_id}|${src}`;
      const prev = map.get(key);
      if (!prev) {
        map.set(key, { ...entry, source: src });
        return;
      }
      const prevTs = Number(prev.last_watched_at || 0);
      const nextTs = Number(entry.last_watched_at || 0);
      const newer = nextTs >= prevTs ? entry : prev;
      const older = nextTs >= prevTs ? prev : entry;
      map.set(key, {
        ...older,
        ...newer,
        source: src,
        watch_seconds: Math.max(Number(prev.watch_seconds || 0), Number(entry.watch_seconds || 0)),
        last_watched_at: Math.max(prevTs, nextTs),
      });
    };

    for (const item of Array.isArray(existingList) ? existingList : []) {
      const san = sanitizeWatchEntry(item, 0);
      if (san.ok) ingest(san.value);
    }
    for (const item of Array.isArray(incomingList) ? incomingList : []) {
      const san = sanitizeWatchEntry(item, 0);
      if (san.ok) ingest(san.value);
    }

    return Array.from(map.values())
      .sort((a, b) => Number(b.last_watched_at || 0) - Number(a.last_watched_at || 0))
      .slice(0, MAX_WATCH_ITEMS);
  }

  function applyLocalBackupData(validatedData, mode, storage = global.localStorage) {
    if (!storage) throw new Error("localStorage 不可用");
    if (mode !== "merge" && mode !== "overwrite") {
      throw new Error("未知的匯入模式");
    }

    if (mode === "overwrite") {
      for (const k of BACKUP_KEYS) {
        storage.removeItem(k);
      }
      if (Array.isArray(validatedData.hv_anon_watch_v1)) {
        const sorted = validatedData.hv_anon_watch_v1
          .slice()
          .sort((a, b) => Number(b.last_watched_at || 0) - Number(a.last_watched_at || 0))
          .slice(0, MAX_WATCH_ITEMS);
        storage.setItem("hv_anon_watch_v1", JSON.stringify(sorted));
      }
      if (Array.isArray(validatedData.hv_anon_favs_v1)) {
        storage.setItem(
          "hv_anon_favs_v1",
          JSON.stringify(validatedData.hv_anon_favs_v1.slice(0, MAX_FAV_CHANNELS))
        );
      }
      if (Array.isArray(validatedData.hv_anon_fav_videos_v1)) {
        storage.setItem(
          "hv_anon_fav_videos_v1",
          JSON.stringify(validatedData.hv_anon_fav_videos_v1.slice(0, MAX_FAV_VIDEOS))
        );
      }
      if (validatedData.hv_anon_pause_v1 === "1" || validatedData.hv_anon_pause_v1 === "0") {
        storage.setItem("hv_anon_pause_v1", validatedData.hv_anon_pause_v1);
      }
      if (validatedData.hv_primary_oshi_v1) {
        storage.setItem("hv_primary_oshi_v1", validatedData.hv_primary_oshi_v1);
      }
      if (validatedData["holodocchi.oshi.v2"]) {
        storage.setItem("holodocchi.oshi.v2", JSON.stringify(validatedData["holodocchi.oshi.v2"]));
      }
      return buildLocalBackupObject(storage);
    }

    // Merge mode
    let curWatch = [];
    try {
      curWatch = JSON.parse(storage.getItem("hv_anon_watch_v1") || "[]");
    } catch {
      curWatch = [];
    }
    const mergedWatch = mergeWatchRecords(curWatch, validatedData.hv_anon_watch_v1 || []);
    storage.setItem("hv_anon_watch_v1", JSON.stringify(mergedWatch));

    let curFavs = [];
    try {
      curFavs = JSON.parse(storage.getItem("hv_anon_favs_v1") || "[]");
    } catch {
      curFavs = [];
    }
    const unionFavs = Array.from(
      new Set([
        ...(Array.isArray(curFavs) ? curFavs.filter((c) => CHANNEL_ID_RE.test(String(c))) : []),
        ...(validatedData.hv_anon_favs_v1 || []),
      ])
    ).slice(0, MAX_FAV_CHANNELS);
    storage.setItem("hv_anon_favs_v1", JSON.stringify(unionFavs));

    let curFavVids = [];
    try {
      curFavVids = JSON.parse(storage.getItem("hv_anon_fav_videos_v1") || "[]");
    } catch {
      curFavVids = [];
    }
    const unionVids = Array.from(
      new Set([
        ...(Array.isArray(curFavVids) ? curFavVids.filter((v) => VIDEO_ID_RE.test(String(v))) : []),
        ...(validatedData.hv_anon_fav_videos_v1 || []),
      ])
    ).slice(0, MAX_FAV_VIDEOS);
    storage.setItem("hv_anon_fav_videos_v1", JSON.stringify(unionVids));

    if (!storage.getItem("hv_primary_oshi_v1") && validatedData.hv_primary_oshi_v1) {
      storage.setItem("hv_primary_oshi_v1", validatedData.hv_primary_oshi_v1);
    }
    if (!storage.getItem("holodocchi.oshi.v2") && validatedData["holodocchi.oshi.v2"]) {
      storage.setItem("holodocchi.oshi.v2", JSON.stringify(validatedData["holodocchi.oshi.v2"]));
    }
    if (storage.getItem("hv_anon_pause_v1") === null && validatedData.hv_anon_pause_v1) {
      storage.setItem("hv_anon_pause_v1", validatedData.hv_anon_pause_v1);
    }

    return buildLocalBackupObject(storage);
  }

  // =========================================================================
  // Recap Card PNG Generator (<canvas>, Oshi Theme, Taint-Safe Constellation)
  // =========================================================================

  function isDarkThemeActive() {
    if (typeof document === "undefined") return false;
    const explicit = document.documentElement.dataset.theme;
    if (explicit === "dark") return true;
    if (explicit === "light") return false;
    return Boolean(global.matchMedia && global.matchMedia("(prefers-color-scheme: dark)").matches);
  }

  function resolveOshiCardPalette() {
    const dark = isDarkThemeActive();
    const defaults = dark
      ? {
          isDark: true,
          bg: "#12131a",
          bgEnd: "#1b1d28",
          surface: "#1e212d",
          surface2: "#282c3b",
          border: "rgba(255,255,255,0.12)",
          text: "#f3f4f8",
          muted: "#a5adbe",
          brand: "#d67ab1",
          secondary: "#6fb3d2",
          oshiLabel: "",
        }
      : {
          isDark: false,
          bg: "#faf7f3",
          bgEnd: "#f2ece4",
          surface: "#ffffff",
          surface2: "#f3efe9",
          border: "rgba(42,36,33,0.11)",
          text: "#242220",
          muted: "#6f6a64",
          brand: "#a65788",
          secondary: "#5b8def",
          oshiLabel: "",
        };

    try {
      const engine = global.HoloOshiEngine;
      if (!engine || typeof engine.loadState !== "function") return defaults;
      const st = engine.loadState();
      const priKey =
        st.primaryOshi && st.primaryOshi !== "none"
          ? st.primaryOshi
          : Array.isArray(st.selectedOshis) && st.selectedOshis.length
          ? st.selectedOshis[0]
          : "";
      if (!priKey) return defaults;
      const mem = engine.getMember(priKey);
      if (!mem) return defaults;
      const varKey = (st.variants && st.variants[priKey]) || "default";
      const variantObj = (mem.variants && (mem.variants[varKey] || mem.variants.default)) || null;
      const themeTokens = variantObj ? variantObj[dark ? "dark" : "light"] : null;

      let secondaryColor =
        themeTokens?.secondary || mem.multi_oshi?.penlight_color || defaults.secondary;
      if (Array.isArray(st.selectedOshis) && st.selectedOshis.length >= 2) {
        const secKey = st.selectedOshis.find((k) => k !== priKey);
        const secMem = secKey ? engine.getMember(secKey) : null;
        if (secMem) {
          secondaryColor =
            secMem.multi_oshi?.penlight_color ||
            secMem.variants?.default?.[dark ? "dark" : "light"]?.brand_main ||
            secondaryColor;
        }
      }

      if (themeTokens) {
        return {
          isDark: dark,
          bg: themeTokens.bg || defaults.bg,
          bgEnd: themeTokens.surface_2 || defaults.bgEnd,
          surface: themeTokens.surface || defaults.surface,
          surface2: themeTokens.surface_2 || defaults.surface2,
          border: dark ? "rgba(255,255,255,0.14)" : "rgba(36,34,32,0.12)",
          text: dark ? "#f5f6fa" : "#22201e",
          muted: dark ? "#b0b6c6" : "#68635d",
          brand: themeTokens.brand_main || themeTokens.primary || mem.multi_oshi?.penlight_color || defaults.brand,
          secondary: secondaryColor,
          oshiLabel: mem.name_zh || mem.name_jp || "",
        };
      }
    } catch {
      // fallback to defaults
    }
    return defaults;
  }

  function formatDurationCard(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (h > 0) return `${h} 小時 ${m} 分鐘`;
    if (m > 0) return `${m} 分鐘`;
    return s > 0 ? "不到 1 分鐘" : "0 分鐘";
  }

  function sourceDisplayLabel(source) {
    if (source === "viewer") return "直播";
    if (source === "music") return "歌回";
    return "全部來源";
  }

  function buildRecapShareText(snapshot) {
    const summary = snapshot?.data?.summary || { total_seconds: 0, total_videos: 0, total_channels: 0 };
    const channels = Array.isArray(snapshot?.data?.channels) ? snapshot.data.channels : [];
    const rangeText = String(snapshot?.rangeLabel || "全部").trim() || "全部";
    const sourceText = sourceDisplayLabel(snapshot?.source);
    const durText = formatDurationCard(summary.total_seconds);
    const top = channels[0];
    const topPart = top
      ? `，最常看 ${String(top.channel_name || top.channel_id || "").trim()}（${Math.round(Number(top.percentage) || 0)}%）`
      : "";
    return `我在 HoloDocchi 的推活回顧（${rangeText}・${sourceText}）：累計觀看 ${durText}${topPart}！\nhttps://holodocchi.com/ #HoloDocchi`;
  }

  function buildXIntentUrl(text) {
    return `https://x.com/intent/tweet?text=${encodeURIComponent(String(text || ""))}`;
  }

  function isTouchSharePreferred() {
    try {
      if (global.matchMedia && global.matchMedia("(pointer: coarse)").matches) return true;
    } catch {
      // ignore
    }
    return /Android|iPhone|iPad|iPod/i.test(String(global.navigator?.userAgent || ""));
  }

  function loadCorsAvatarImage(rawUrl) {
    const url = String(rawUrl || "").trim();
    if (!url || !/^https:\/\//i.test(url)) return Promise.resolve(null);
    if (avatarImageCache.has(url)) {
      return Promise.resolve(avatarImageCache.get(url));
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        global.clearTimeout(timer);
        avatarImageCache.set(url, result);
        resolve(result);
      };
      const timer = global.setTimeout(() => finish(null), 2400);
      img.onload = () => finish(img.naturalWidth > 0 ? img : null);
      img.onerror = () => finish(null);
      img.src = url;
    });
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r, Math.min(w, h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function truncateCanvasText(ctx, text, maxWidth) {
    const str = String(text || "");
    if (ctx.measureText(str).width <= maxWidth) return str;
    let out = str;
    while (out.length > 1 && ctx.measureText(out + "…").width > maxWidth) {
      out = out.slice(0, -1);
    }
    return out + "…";
  }

  function lookupMemberAccentAndAvatar(channelId, fallbackName) {
    const cid = String(channelId || "");
    const dirEntry = latestSnapshot?.memberById?.get(cid) || null;
    let accent = dirEntry?.accent || "";
    let avatarUrl = dirEntry?.avatar_url || "";
    let name = fallbackName || dirEntry?.name || cid;

    try {
      const oshiMem = global.HoloOshiEngine?.getMemberByChannel?.(cid);
      if (oshiMem) {
        if (!accent || accent === "#5b8def") {
          accent = oshiMem.multi_oshi?.penlight_color || accent;
        }
        if (!name || name === cid) {
          name = oshiMem.name_zh || oshiMem.name_jp || name;
        }
      }
    } catch {
      // ignore
    }
    if (!/^#[0-9a-fA-F]{6}$/.test(String(accent || ""))) {
      accent = "#7a9bb8";
    }
    return { accent, avatarUrl, name };
  }

  function drawAvatarOrOrb(ctx, cx, cy, radius, img, accent, name) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.closePath();
    if (img) {
      ctx.clip();
      ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(2, radius * 0.11);
      ctx.strokeStyle = accent;
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${Math.round(radius * 0.95)}px ${SYSTEM_FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const initial = [...String(name || "H").trim()][0] || "H";
    ctx.fillText(initial, cx, cy + 1);
    ctx.restore();
  }

  function drawConstellationThumbnail(ctx, box, channels, avatarImagesByCid, palette) {
    const { x, y, w, h } = box;
    ctx.save();
    roundRectPath(ctx, x, y, w, h, 22);
    ctx.fillStyle = palette.isDark ? "rgba(10,12,18,0.68)" : "rgba(255,255,255,0.88)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = palette.border;
    ctx.stroke();

    ctx.fillStyle = palette.muted;
    ctx.font = `700 18px ${SYSTEM_FONT}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("探索星圖縮圖", x + 22, y + 18);

    const exploredText = `已點亮 ${channels.length} / 68 星`;
    ctx.textAlign = "right";
    ctx.fillStyle = palette.brand;
    ctx.fillText(exploredText, x + w - 22, y + 18);

    const cx = x + w / 2;
    const cy = y + 24 + (h - 24) / 2;
    const maxR = Math.min(w, h - 46) * 0.43;

    // Concentric orbit rings
    for (const ratio of [0.34, 0.66, 0.96]) {
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * ratio, 0, Math.PI * 2);
      ctx.strokeStyle = palette.isDark ? "rgba(255,255,255,0.08)" : "rgba(36,34,32,0.08)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Background 68-star dust points
    const totalStars = 68;
    const watchedCount = Math.min(totalStars, channels.length);
    const unwatchedCount = Math.max(0, totalStars - watchedCount);
    for (let i = 0; i < unwatchedCount; i += 1) {
      const angle = (i / Math.max(1, unwatchedCount)) * Math.PI * 2 - Math.PI / 2;
      const ring = 0.78 + ((i * 7) % 19) * 0.011;
      const sx = cx + Math.cos(angle) * maxR * ring;
      const sy = cy + Math.sin(angle) * maxR * ring;
      ctx.beginPath();
      ctx.arc(sx, sy, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = palette.isDark ? "rgba(255,255,255,0.22)" : "rgba(60,55,50,0.18)";
      ctx.fill();
    }

    // Watched member stars (up to 18 plotted radially, largest near inner ring)
    const plotted = channels.slice(0, 18);
    const maxSec = Math.max(1, Number(plotted[0]?.watch_seconds || 1));

    // Connecting lines from center to top 6
    plotted.slice(0, 6).forEach((ch, idx) => {
      const pos = constellationNodeCoords(cx, cy, maxR, idx, plotted.length);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(pos.x, pos.y);
      ctx.strokeStyle = palette.isDark ? "rgba(255,255,255,0.11)" : "rgba(166,87,136,0.14)";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    });

    // Center core star
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fillStyle = palette.brand;
    ctx.fill();

    for (let i = plotted.length - 1; i >= 0; i -= 1) {
      const ch = plotted[i];
      const pos = constellationNodeCoords(cx, cy, maxR, i, plotted.length);
      const weight = Math.sqrt(Math.max(0.06, Number(ch.watch_seconds || 0) / maxSec));
      const r = i === 0 ? Math.max(20, maxR * 0.16) : Math.max(10, Math.round(9 + weight * (maxR * 0.1)));
      const meta = lookupMemberAccentAndAvatar(ch.channel_id, ch.channel_name);
      const img = avatarImagesByCid.get(ch.channel_id) || null;
      drawAvatarOrOrb(ctx, pos.x, pos.y, r, img, meta.accent, meta.name);
    }

    ctx.restore();
  }

  function constellationNodeCoords(cx, cy, maxR, idx, total) {
    if (idx < 5) {
      const count = Math.min(5, total);
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
      const dist = count === 1 ? 0 : maxR * 0.36;
      return { x: cx + Math.cos(angle) * dist, y: cy + Math.sin(angle) * dist };
    }
    const outerIdx = idx - 5;
    const outerCount = Math.max(1, total - 5);
    const angle = (outerIdx / outerCount) * Math.PI * 2 - Math.PI / 3;
    const dist = maxR * (0.66 + (outerIdx % 2) * 0.12);
    return { x: cx + Math.cos(angle) * dist, y: cy + Math.sin(angle) * dist };
  }

  async function renderRecapToCanvas(canvas, orientation, snapshot, { skipExternalImages = false } = {}) {
    const preset = PRESETS[orientation] || PRESETS.landscape;
    canvas.width = preset.width;
    canvas.height = preset.height;
    const ctx = canvas.getContext("2d");
    const W = preset.width;
    const H = preset.height;
    const isPortrait = orientation === "portrait";

    const palette = resolveOshiCardPalette();
    const summary = snapshot?.data?.summary || { total_seconds: 0, total_videos: 0, total_channels: 0 };
    const channels = Array.isArray(snapshot?.data?.channels) ? snapshot.data.channels : [];
    const topMembers = channels.slice(0, 5);

    const avatarImagesByCid = new Map();
    if (!skipExternalImages) {
      const targets = channels.slice(0, 14);
      await Promise.all(
        targets.map(async (c) => {
          const meta = lookupMemberAccentAndAvatar(c.channel_id, c.channel_name);
          if (!meta.avatarUrl) return;
          const img = await loadCorsAvatarImage(meta.avatarUrl);
          if (img) avatarImagesByCid.set(c.channel_id, img);
        })
      );
    }

    // Background gradient + soft Oshi accent glow
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, palette.bg);
    bgGrad.addColorStop(1, palette.bgEnd);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const glowA = ctx.createRadialGradient(W * 0.86, H * 0.12, 10, W * 0.86, H * 0.12, W * 0.45);
    glowA.addColorStop(0, hexWithAlpha(palette.brand, palette.isDark ? 0.24 : 0.15));
    glowA.addColorStop(1, hexWithAlpha(palette.brand, 0));
    ctx.fillStyle = glowA;
    ctx.fillRect(0, 0, W, H);

    const glowB = ctx.createRadialGradient(W * 0.12, H * 0.88, 10, W * 0.12, H * 0.88, W * 0.42);
    glowB.addColorStop(0, hexWithAlpha(palette.secondary, palette.isDark ? 0.2 : 0.12));
    glowB.addColorStop(1, hexWithAlpha(palette.secondary, 0));
    ctx.fillStyle = glowB;
    ctx.fillRect(0, 0, W, H);

    // Top accent bar
    const topBarGrad = ctx.createLinearGradient(0, 0, W, 0);
    topBarGrad.addColorStop(0, palette.brand);
    topBarGrad.addColorStop(1, palette.secondary);
    ctx.fillStyle = topBarGrad;
    ctx.fillRect(0, 0, W, 8);

    const pad = isPortrait ? 56 : 48;

    // Header
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = palette.brand;
    ctx.font = `800 ${isPortrait ? 20 : 17}px ${SYSTEM_FONT}`;
    const kicker = palette.oshiLabel
      ? `HOLODOCCHI OSHI RECAP · 主推 ${palette.oshiLabel}`
      : "HOLODOCCHI OSHI RECAP";
    ctx.fillText(kicker, pad, pad - 6);

    ctx.fillStyle = palette.text;
    ctx.font = `900 ${isPortrait ? 48 : 40}px ${SYSTEM_FONT}`;
    ctx.fillText("我的推活回顧", pad, pad + (isPortrait ? 24 : 18));

    const rangeText = `${snapshot?.rangeLabel || "全站累計全部"} ｜ ${sourceDisplayLabel(snapshot?.source)}`;
    ctx.font = `700 ${isPortrait ? 22 : 19}px ${SYSTEM_FONT}`;
    const pillPadX = 18;
    const pillW = ctx.measureText(rangeText).width + pillPadX * 2;
    const pillH = isPortrait ? 42 : 36;
    const pillX = W - pad - pillW;
    const pillY = pad + (isPortrait ? 28 : 20);
    roundRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fillStyle = hexWithAlpha(palette.brand, palette.isDark ? 0.24 : 0.13);
    ctx.fill();
    ctx.fillStyle = palette.isDark ? "#ffffff" : palette.brand;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(rangeText, pillX + pillW / 2, pillY + pillH / 2 + 1);

    // 3 KPI summary cards
    const kpiTop = pad + (isPortrait ? 104 : 82);
    const kpiH = isPortrait ? 132 : 104;
    const kpiGap = 18;
    const kpiW = (W - pad * 2 - kpiGap * 2) / 3;
    const kpis = [
      { label: "累計觀看時長", value: formatDurationCard(summary.total_seconds) },
      { label: "觀看影片數", value: `${Number(summary.total_videos || 0)} 支` },
      { label: "看過的成員數", value: `${Number(summary.total_channels || 0)} 位` },
    ];
    kpis.forEach((k, idx) => {
      const kx = pad + idx * (kpiW + kpiGap);
      roundRectPath(ctx, kx, kpiTop, kpiW, kpiH, 18);
      ctx.fillStyle = palette.surface;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = palette.border;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = palette.muted;
      ctx.font = `700 ${isPortrait ? 19 : 16}px ${SYSTEM_FONT}`;
      ctx.fillText(k.label, kx + 22, kpiTop + (isPortrait ? 22 : 17));

      ctx.fillStyle = idx === 0 ? palette.brand : palette.text;
      ctx.font = `900 ${isPortrait ? 34 : 28}px ${SYSTEM_FONT}`;
      ctx.fillText(truncateCanvasText(ctx, k.value, kpiW - 40), kx + 22, kpiTop + (isPortrait ? 62 : 48));
    });

    // Main content: Top 5 members + Constellation thumbnail
    const bodyTop = kpiTop + kpiH + (isPortrait ? 28 : 22);
    const footerReserve = isPortrait ? 64 : 46;
    const bodyH = H - bodyTop - footerReserve;

    let rankBox;
    let starBox;
    if (isPortrait) {
      const rankH = Math.round(bodyH * 0.52);
      rankBox = { x: pad, y: bodyTop, w: W - pad * 2, h: rankH };
      starBox = { x: pad, y: bodyTop + rankH + 22, w: W - pad * 2, h: bodyH - rankH - 22 };
    } else {
      const rankW = Math.round((W - pad * 2 - 22) * 0.58);
      rankBox = { x: pad, y: bodyTop, w: rankW, h: bodyH };
      starBox = { x: pad + rankW + 22, y: bodyTop, w: W - pad * 2 - rankW - 22, h: bodyH };
    }

    // Draw Top Members Panel
    roundRectPath(ctx, rankBox.x, rankBox.y, rankBox.w, rankBox.h, 22);
    ctx.fillStyle = palette.surface;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = palette.border;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = palette.muted;
    ctx.font = `700 18px ${SYSTEM_FONT}`;
    ctx.fillText("最常看成員佔比 TOP 5", rankBox.x + 24, rankBox.y + 18);

    const listStartY = rankBox.y + 54;
    const availListH = rankBox.h - 68;
    const rowStep = availListH / Math.max(1, Math.min(5, Math.max(3, topMembers.length)));

    if (!topMembers.length) {
      ctx.fillStyle = palette.muted;
      ctx.font = `700 20px ${SYSTEM_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("此區間尚無成員觀看紀錄", rankBox.x + rankBox.w / 2, rankBox.y + rankBox.h / 2);
    } else {
      topMembers.forEach((ch, idx) => {
        const ry = listStartY + idx * rowStep;
        const meta = lookupMemberAccentAndAvatar(ch.channel_id, ch.channel_name);
        const img = avatarImagesByCid.get(ch.channel_id) || null;
        const avR = isPortrait ? 22 : 18;
        const avCx = rankBox.x + 26 + avR;
        const avCy = ry + rowStep * 0.44;
        drawAvatarOrOrb(ctx, avCx, avCy, avR, img, meta.accent, meta.name);

        const textLeft = avCx + avR + 14;
        const rightEdge = rankBox.x + rankBox.w - 24;
        const pct = Number(ch.percentage || 0);
        const metaStr = `${formatDurationCard(ch.watch_seconds)} · ${pct}%`;

        ctx.font = `700 ${isPortrait ? 19 : 16}px ${SYSTEM_FONT}`;
        const metaW = ctx.measureText(metaStr).width;

        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.fillStyle = palette.text;
        ctx.font = `800 ${isPortrait ? 22 : 18}px ${SYSTEM_FONT}`;
        const displayName = truncateCanvasText(ctx, `${idx + 1}. ${meta.name}`, rightEdge - textLeft - metaW - 14);
        ctx.fillText(displayName, textLeft, avCy - 4);

        ctx.textAlign = "right";
        ctx.fillStyle = palette.muted;
        ctx.font = `700 ${isPortrait ? 18 : 15}px ${SYSTEM_FONT}`;
        ctx.fillText(metaStr, rightEdge, avCy - 4);

        // Proportional accent bar
        const barY = avCy + 7;
        const barH = isPortrait ? 11 : 9;
        const barW = rightEdge - textLeft;
        roundRectPath(ctx, textLeft, barY, barW, barH, barH / 2);
        ctx.fillStyle = palette.surface2;
        ctx.fill();

        const fillW = Math.max(barH, Math.min(barW, (barW * Math.max(2, pct)) / 100));
        roundRectPath(ctx, textLeft, barY, fillW, barH, barH / 2);
        ctx.fillStyle = meta.accent;
        ctx.fill();
      });
    }

    // Draw Constellation Thumbnail
    drawConstellationThumbnail(ctx, starBox, channels, avatarImagesByCid, palette);

    // Subtle corner watermark
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = hexWithAlpha(palette.muted, 0.78);
    ctx.font = `700 ${isPortrait ? 19 : 16}px ${SYSTEM_FONT}`;
    ctx.fillText("holodocchi.com", W - pad, H - (isPortrait ? 20 : 14));
  }

  function hexWithAlpha(hex, alpha) {
    const raw = String(hex || "").trim();
    if (!/^#[0-9a-fA-F]{6}$/.test(raw)) return `rgba(166,87,136,${alpha})`;
    const r = parseInt(raw.slice(1, 3), 16);
    const g = parseInt(raw.slice(3, 5), 16);
    const b = parseInt(raw.slice(5, 7), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function canvasToPngBlob(canvas) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("toBlob empty"));
        }, "image/png");
      } catch (err) {
        reject(err);
      }
    });
  }

  async function generateSafePngBlob(canvas, orientation, snapshot) {
    await renderRecapToCanvas(canvas, orientation, snapshot, { skipExternalImages: false });
    try {
      const blob = await canvasToPngBlob(canvas);
      return blob;
    } catch {
      // SecurityError / tainted canvas fallback: re-render cleanly with member-accent circles only
      await renderRecapToCanvas(canvas, orientation, snapshot, { skipExternalImages: true });
      return canvasToPngBlob(canvas);
    }
  }

  function canCopyImageToClipboard() {
    return Boolean(
      typeof global.ClipboardItem === "function" &&
        global.navigator?.clipboard &&
        typeof global.navigator.clipboard.write === "function"
    );
  }

  function recapDownloadFilename(snapshot, orientation) {
    const preset = PRESETS[orientation] || PRESETS.landscape;
    const rawRange = String(snapshot?.rangeLabel || "全部")
      .replace(/\s+/g, "")
      .replace(/[^0-9A-Za-z\u4e00-\u9fff_-]/g, "");
    return `holodocchi-oshi-recap-${rawRange || "all"}-${preset.fileSuffix}.png`;
  }

  function backupDownloadFilename(prefix = "holodocchi-backup") {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${prefix}-${y}${m}${day}.json`;
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    global.setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  // =========================================================================
  // UI Wiring on /me/
  // =========================================================================

  async function refreshRecapPreview() {
    const canvas = $("meRecapCanvas");
    const statusEl = $("meRecapStatus");
    const dlBtn = $("meRecapDownloadBtn");
    const copyBtn = $("meRecapCopyBtn");
    const shareXBtn = $("meRecapShareXBtn");
    if (!canvas || !latestSnapshot) return;

    document.querySelectorAll("[data-recap-orientation]").forEach((btn) => {
      const active = btn.dataset.recapOrientation === currentOrientation;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    if (statusEl) statusEl.textContent = "正在產生圖卡…";
    if (dlBtn) dlBtn.disabled = true;
    if (copyBtn) copyBtn.disabled = true;
    if (shareXBtn) shareXBtn.disabled = true;

    try {
      currentBlob = await generateSafePngBlob(canvas, currentOrientation, latestSnapshot);
      const preset = PRESETS[currentOrientation] || PRESETS.landscape;
      if (statusEl) {
        statusEl.textContent = canCopyImageToClipboard()
          ? `已產生 ${preset.width}×${preset.height} PNG 圖卡`
          : `已產生 ${preset.width}×${preset.height} PNG 圖卡（此瀏覽器不支援直接複製圖片，請使用下載 PNG）`;
      }
      if (dlBtn) dlBtn.disabled = false;
      if (copyBtn) copyBtn.disabled = false;
      if (shareXBtn) shareXBtn.disabled = false;
    } catch {
      if (statusEl) statusEl.textContent = "產生圖卡時發生錯誤，請稍後再試。";
    }
  }

  function openRecapDialog() {
    const dlg = $("meRecapDialog");
    if (!dlg || !latestSnapshot) return;
    const copyBtn = $("meRecapCopyBtn");
    if (copyBtn) {
      copyBtn.hidden = !canCopyImageToClipboard();
    }
    if (typeof dlg.showModal === "function") {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute("open", "");
    }
    void refreshRecapPreview();
  }

  function closeDialog(dlg) {
    if (!dlg) return;
    if (typeof dlg.close === "function" && dlg.open) dlg.close();
    else dlg.removeAttribute("open");
  }

  function exportCurrentLocalBackup(filenamePrefix = "holodocchi-backup") {
    const statusEl = $("meLocalBackupStatus");
    if (!isStorageAvailable()) {
      if (statusEl) statusEl.textContent = "此瀏覽器目前無法存取本機儲存空間（無痕或封鎖），無法匯出。";
      return false;
    }
    const payload = buildLocalBackupObject(global.localStorage);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    triggerBlobDownload(blob, backupDownloadFilename(filenamePrefix));
    if (statusEl && filenamePrefix === "holodocchi-backup") {
      statusEl.textContent = "已下載本機紀錄備份 JSON。";
    }
    return true;
  }

  function openImportSummaryDialog(validated) {
    pendingImportPayload = validated;
    pendingOverwriteConfirm = false;
    const dlg = $("meBackupImportDialog");
    const summaryBox = $("meBackupImportSummary");
    const overwriteBtn = $("meBackupOverwriteBtn");
    const statusEl = $("meBackupDialogStatus");
    if (!dlg || !summaryBox) return;

    summaryBox.replaceChildren();
    const rows = [
      ["備份匯出時間", validated.exportedAt || "未標記"],
      ["觀看紀錄筆數", `${validated.summary.watchCount} 筆`],
      ["關注成員數", `${validated.summary.favChannelCount} 位`],
      ["收藏影片數", `${validated.summary.favVideoCount} 支`],
    ];
    for (const [k, v] of rows) {
      const line = el("div", "me-backup-summary-row");
      line.append(el("span", "me-backup-summary-key", k), el("strong", "me-backup-summary-val", v));
      summaryBox.appendChild(line);
    }

    if (overwriteBtn) {
      overwriteBtn.textContent = "覆蓋還原";
      overwriteBtn.classList.remove("is-confirming");
    }
    if (statusEl) statusEl.textContent = "";

    if (typeof dlg.showModal === "function") {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute("open", "");
    }
  }

  async function executeBackupRestore(mode) {
    if (!pendingImportPayload) return;
    const overwriteBtn = $("meBackupOverwriteBtn");
    const dialogStatus = $("meBackupDialogStatus");
    const pageStatus = $("meLocalBackupStatus");
    const autoPreBackup = $("meBackupAutoExportBefore")?.checked !== false;

    if (mode === "overwrite" && !pendingOverwriteConfirm) {
      pendingOverwriteConfirm = true;
      if (overwriteBtn) {
        overwriteBtn.textContent = "確定覆蓋（目前本機紀錄會被取代）";
        overwriteBtn.classList.add("is-confirming");
      }
      if (dialogStatus) {
        dialogStatus.textContent = "請再次點擊紅色按鈕確認：覆蓋後目前這台的本機紀錄會被取代。";
      }
      return;
    }

    if (autoPreBackup) {
      exportCurrentLocalBackup("holodocchi-pre-import-backup");
    }

    try {
      applyLocalBackupData(pendingImportPayload.data, mode, global.localStorage);
      pendingImportPayload = null;
      pendingOverwriteConfirm = false;
      closeDialog($("meBackupImportDialog"));

      if (global.HoloOshiEngine && typeof global.HoloOshiEngine.init === "function") {
        try {
          global.HoloOshiEngine.saveState(global.HoloOshiEngine.loadState());
        } catch {
          // ignore
        }
      }
      if (global.HoloUser && typeof global.HoloUser.refresh === "function") {
        await global.HoloUser.refresh();
      }
      if (typeof latestSnapshot?.refreshDashboard === "function") {
        await latestSnapshot.refreshDashboard();
      }
      if (pageStatus) {
        pageStatus.textContent =
          mode === "merge"
            ? "已完成合併還原，並重新載入本機觀看統計！"
            : "已完成覆蓋還原，並重新載入本機觀看統計！";
      }
    } catch (err) {
      if (dialogStatus) {
        dialogStatus.textContent = `還原失敗：${String(err?.message || err)}`;
      }
    }
  }

  function bindMeDomOnce() {
    const openBtn = $("meOpenRecapBtn");
    if (openBtn && openBtn.dataset.bound !== "1") {
      openBtn.dataset.bound = "1";
      openBtn.addEventListener("click", openRecapDialog);
    }

    document.querySelectorAll("[data-recap-orientation]").forEach((btn) => {
      if (btn.dataset.bound === "1") return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        const next = btn.dataset.recapOrientation;
        if (next && PRESETS[next] && next !== currentOrientation) {
          currentOrientation = next;
          void refreshRecapPreview();
        }
      });
    });

    const dlBtn = $("meRecapDownloadBtn");
    if (dlBtn && dlBtn.dataset.bound !== "1") {
      dlBtn.dataset.bound = "1";
      dlBtn.addEventListener("click", () => {
        if (!currentBlob || !latestSnapshot) return;
        triggerBlobDownload(currentBlob, recapDownloadFilename(latestSnapshot, currentOrientation));
      });
    }

    const copyBtn = $("meRecapCopyBtn");
    if (copyBtn && copyBtn.dataset.bound !== "1") {
      copyBtn.dataset.bound = "1";
      copyBtn.addEventListener("click", async () => {
        const statusEl = $("meRecapStatus");
        if (!currentBlob || !canCopyImageToClipboard()) return;
        try {
          await global.navigator.clipboard.write([
            new global.ClipboardItem({ "image/png": currentBlob }),
          ]);
          if (statusEl) statusEl.textContent = "已複製 PNG 圖卡到剪貼簿！可直接貼到 X、Discord 或 LINE。";
        } catch {
          if (statusEl) statusEl.textContent = "複製失敗（瀏覽器權限限制），請改用「下載 PNG」。";
        }
      });
    }

    const shareXBtn = $("meRecapShareXBtn");
    if (shareXBtn && shareXBtn.dataset.bound !== "1") {
      shareXBtn.dataset.bound = "1";
      shareXBtn.addEventListener("click", async () => {
        const statusEl = $("meRecapStatus");
        if (!currentBlob || !latestSnapshot) return;
        const shareText = buildRecapShareText(latestSnapshot);
        const filename = recapDownloadFilename(latestSnapshot, currentOrientation);

        // Mobile / Tablet: try native Web Share API with PNG file directly (can pick X App with image attached)
        if (
          isTouchSharePreferred() &&
          typeof global.navigator?.share === "function" &&
          typeof global.File === "function"
        ) {
          try {
            const pngFile = new global.File([currentBlob], filename, { type: "image/png" });
            if (
              typeof global.navigator?.canShare !== "function" ||
              global.navigator.canShare({ files: [pngFile] })
            ) {
              await global.navigator.share({
                title: "HoloDocchi 推活回顧",
                text: shareText,
                files: [pngFile],
              });
              if (statusEl) statusEl.textContent = "已開啟系統分享，可直接選擇 X 連同圖卡發佈！";
              return;
            }
          } catch (err) {
            if (err && err.name === "AbortError") return;
            // fall through to clipboard + X intent
          }
        }

        // Desktop / Fallback: copy PNG (or download if clipboard unavailable) + open X intent composer
        let copied = false;
        if (canCopyImageToClipboard()) {
          try {
            await global.navigator.clipboard.write([
              new global.ClipboardItem({ "image/png": currentBlob }),
            ]);
            copied = true;
          } catch {
            copied = false;
          }
        }
        if (!copied) {
          triggerBlobDownload(currentBlob, filename);
        }
        global.open(buildXIntentUrl(shareText), "_blank", "noopener,noreferrer");
        if (statusEl) {
          statusEl.textContent = copied
            ? "已複製圖卡並開啟 X 發文視窗！在 X 發文框按 Ctrl+V / ⌘+V 即可貼上圖片。"
            : "已下載 PNG 並開啟 X 發文視窗！將剛下載的圖卡拖進 X 發文框即可附圖。";
        }
      });
    }

    const closeBtn = $("meRecapCloseBtn");
    const recapDlg = $("meRecapDialog");
    if (closeBtn && closeBtn.dataset.bound !== "1") {
      closeBtn.dataset.bound = "1";
      closeBtn.addEventListener("click", () => closeDialog(recapDlg));
    }
    if (recapDlg && recapDlg.dataset.bound !== "1") {
      recapDlg.dataset.bound = "1";
      recapDlg.addEventListener("click", (ev) => {
        if (ev.target === recapDlg) closeDialog(recapDlg);
      });
    }

    // Backup & Restore buttons
    const exportBtn = $("meBackupExportBtn");
    const importBtn = $("meBackupImportBtn");
    const fileInput = $("meBackupFileInput");
    const backupDlg = $("meBackupImportDialog");
    const mergeBtn = $("meBackupMergeBtn");
    const overwriteBtn = $("meBackupOverwriteBtn");
    const cancelImportBtn = $("meBackupCancelBtn");

    if (exportBtn && exportBtn.dataset.bound !== "1") {
      exportBtn.dataset.bound = "1";
      exportBtn.addEventListener("click", () => exportCurrentLocalBackup("holodocchi-backup"));
    }

    if (importBtn && fileInput && importBtn.dataset.bound !== "1") {
      importBtn.dataset.bound = "1";
      importBtn.addEventListener("click", () => {
        const statusEl = $("meLocalBackupStatus");
        if (!isStorageAvailable()) {
          if (statusEl) statusEl.textContent = "此瀏覽器目前無法存取本機儲存空間，無法匯入還原。";
          return;
        }
        fileInput.value = "";
        fileInput.click();
      });

      fileInput.addEventListener("change", async () => {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = "";
        if (!file) return;
        const statusEl = $("meLocalBackupStatus");
        if (file.size > MAX_BACKUP_BYTES) {
          if (statusEl) statusEl.textContent = "匯入失敗：備份檔案超過 2 MB 上限。";
          return;
        }
        let text = "";
        try {
          text = await file.text();
        } catch {
          if (statusEl) statusEl.textContent = "匯入失敗：無法讀取檔案內容。";
          return;
        }
        const check = validateLocalBackupText(text, file.size);
        if (!check.ok) {
          if (statusEl) statusEl.textContent = `匯入失敗：${check.error}`;
          return;
        }
        if (statusEl) statusEl.textContent = "";
        openImportSummaryDialog(check);
      });
    }

    if (mergeBtn && mergeBtn.dataset.bound !== "1") {
      mergeBtn.dataset.bound = "1";
      mergeBtn.addEventListener("click", () => void executeBackupRestore("merge"));
    }
    if (overwriteBtn && overwriteBtn.dataset.bound !== "1") {
      overwriteBtn.dataset.bound = "1";
      overwriteBtn.addEventListener("click", () => void executeBackupRestore("overwrite"));
    }
    if (cancelImportBtn && cancelImportBtn.dataset.bound !== "1") {
      cancelImportBtn.dataset.bound = "1";
      cancelImportBtn.addEventListener("click", () => {
        pendingImportPayload = null;
        pendingOverwriteConfirm = false;
        closeDialog(backupDlg);
      });
    }
    if (backupDlg && backupDlg.dataset.bound !== "1") {
      backupDlg.dataset.bound = "1";
      backupDlg.addEventListener("click", (ev) => {
        if (ev.target === backupDlg) {
          pendingImportPayload = null;
          pendingOverwriteConfirm = false;
          closeDialog(backupDlg);
        }
      });
    }
  }

  function onDashboardRendered(snapshot) {
    latestSnapshot = snapshot;
    bindMeDomOnce();

    const openBtn = $("meOpenRecapBtn");
    const emptyHint = $("meRecapEmptyHint");
    const totalSec = Number(snapshot?.data?.summary?.total_seconds || 0);
    const totalVideos = Number(snapshot?.data?.summary?.total_videos || 0);
    const hasWatch = totalSec > 0 || totalVideos > 0;

    if (openBtn) {
      openBtn.disabled = !hasWatch;
      openBtn.title = hasWatch ? "產生可下載與複製的推活回顧 PNG 圖卡" : "這個區間還沒有觀看紀錄";
    }
    if (emptyHint) {
      emptyHint.hidden = hasWatch;
      emptyHint.textContent = hasWatch ? "" : "這個區間還沒有觀看紀錄";
    }

    // Backup block visibility & storage availability
    const backupBlock = $("meLocalBackupBlock");
    const backupScopeNote = $("meLocalBackupScopeNote");
    const exportBtn = $("meBackupExportBtn");
    const importBtn = $("meBackupImportBtn");
    const statusEl = $("meLocalBackupStatus");
    const storageOk = isStorageAvailable();
    const authed = Boolean(snapshot?.state?.authenticated);

    if (backupBlock) {
      backupBlock.hidden = false;
    }
    if (backupScopeNote) {
      backupScopeNote.textContent = authed
        ? "此備份只包含這台瀏覽器的本機匿名紀錄（匿名觀看紀錄最多保留 100 筆；你的雲端帳號資料已自動同步）。"
        : "免登入將這台瀏覽器的本機觀看紀錄（最多保留最近 100 筆）、關注成員、收藏影片與主推配色匯出成 JSON 備份，或還原至新瀏覽器。";
    }
    if (exportBtn) exportBtn.disabled = !storageOk;
    if (importBtn) importBtn.disabled = !storageOk;
    if (!storageOk && statusEl) {
      statusEl.textContent = "目前瀏覽器封鎖或停用了 localStorage（例如無痕限制），無法使用本機備份與還原。";
    }

    const recapDlg = $("meRecapDialog");
    if (recapDlg && recapDlg.open && hasWatch) {
      void refreshRecapPreview();
    }
  }

  return {
    BACKUP_FORMAT,
    BACKUP_VERSION,
    MAX_BACKUP_BYTES,
    PRESETS,
    isStorageAvailable,
    buildLocalBackupObject,
    validateLocalBackupText,
    mergeWatchRecords,
    applyLocalBackupData,
    renderRecapToCanvas,
    generateSafePngBlob,
    buildRecapShareText,
    buildXIntentUrl,
    onDashboardRendered,
  };
});
