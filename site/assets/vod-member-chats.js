/* Hololive Member Chat Overlay & Timeline for HoloDocchi VOD Viewer.
 * Asynchronously loads /data/member-chats/videos/{videoId}.json (gated by
 * /data/member-chats/index.json to avoid unnecessary 404s) without affecting
 * main VOD subtitles or vod-subtitle-core.js.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HoloViewerVodMemberChats = Object.freeze(api);
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const SCHEMA_VERSION = "holodocchi-vod-member-chats-v1";
  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
  const TOAST_DURATION_MS = 5000;
  const MAX_VISIBLE_TOASTS = 3;
  const PREF_KEY = "holoviewer-member-chats-toast";
  const INDEX_PATH = "/data/member-chats/index.json";
  const VIDEO_PATH_PREFIX = "/data/member-chats/videos/";

  function safeAvatarUrl(raw) {
    try {
      const u = new URL(String(raw || ""));
      return (
        u.protocol === "https:" &&
        !u.username &&
        !u.password &&
        !u.port &&
        ["yt3.ggpht.com", "yt3.googleusercontent.com", "i.ytimg.com"].includes(u.hostname)
      )
        ? u.href
        : "";
    } catch {
      return "";
    }
  }

  const YT_EMOJI_TOKEN_RE = /(:[^:\s]+:)?(https:\/\/(?:yt3\.ggpht\.com|yt3\.googleusercontent\.com|lh3\.googleusercontent\.com)\/[^\s<>"]+)/g;

  function appendRichChatText(el, text) {
    const raw = String(text || "");
    let lastIndex = 0;
    YT_EMOJI_TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = YT_EMOJI_TOKEN_RE.exec(raw)) !== null) {
      if (m.index > lastIndex) {
        el.appendChild(document.createTextNode(raw.slice(lastIndex, m.index)));
      }
      const code = m[1] || "";
      const url = m[2];
      const img = document.createElement("img");
      img.className = "vmc-emoji";
      img.src = url;
      img.alt = code || "emoji";
      img.title = code || "emoji";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      el.appendChild(img);
      lastIndex = m.index + m[0].length;
    }
    if (lastIndex < raw.length) {
      el.appendChild(document.createTextNode(raw.slice(lastIndex)));
    }
  }

  function stripEmojiUrlsForTitle(text) {
    return String(text || "").replace(YT_EMOJI_TOKEN_RE, (_, code) => code || "[emoji]");
  }

  function formatOffset(offsetMs) {
    const totalSeconds = Math.max(0, Math.floor((Number(offsetMs) || 0) / 1000));
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    const mm = String(mins).padStart(2, "0");
    const ss = String(secs).padStart(2, "0");
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function parseAsset(payload, { expectedVideoId = "" } = {}) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    if (payload.schema_version !== SCHEMA_VERSION) return null;
    const videoId = String(payload.video_id || "");
    if (!VIDEO_ID_RE.test(videoId)) return null;
    if (expectedVideoId && videoId !== expectedVideoId) return null;
    if (!Array.isArray(payload.messages)) return null;

    const messages = [];
    for (let i = 0; i < payload.messages.length; i++) {
      const row = payload.messages[i];
      if (!row || typeof row !== "object" || Array.isArray(row)) continue;
      const offsetMs = Number(row.offset_ms);
      if (!Number.isFinite(offsetMs) || offsetMs < 0) continue;
      const zhTw = String(row.zh_tw || "").trim();
      const originalText = String(row.original_text || "").trim();
      if (!zhTw && !originalText) continue;
      messages.push({
        id: Number.isInteger(row.id) ? row.id : i,
        offset_ms: Math.round(offsetMs),
        author_channel_id: String(row.author_channel_id || "").trim(),
        author_name: String(row.author_name || "").trim(),
        original_text: originalText,
        zh_tw: zhTw || originalText,
        is_owner: Boolean(row.is_owner),
        is_vtuber: Boolean(row.is_vtuber),
        timestamp_ms: Number.isFinite(Number(row.timestamp_ms)) ? Number(row.timestamp_ms) : 0,
      });
    }

    messages.sort((a, b) => a.offset_ms - b.offset_ms || a.id - b.id);
    return {
      videoId,
      channelId: String(payload.channel_id || ""),
      messageCount: messages.length,
      messages,
    };
  }

  function activeMessagesAt(messages, currentSeconds, { durationMs = TOAST_DURATION_MS, maxVisible = MAX_VISIBLE_TOASTS } = {}) {
    if (!Array.isArray(messages) || !messages.length || !Number.isFinite(currentSeconds) || currentSeconds < 0) {
      return [];
    }
    const currentMs = Math.round(currentSeconds * 1000);
    const active = [];
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      if (msg.offset_ms > currentMs) break;
      if (currentMs < msg.offset_ms + durationMs) {
        active.push(msg);
      }
    }
    if (active.length > maxVisible) {
      return active.slice(active.length - maxVisible);
    }
    return active;
  }

  function latestMessageIndexAt(messages, currentSeconds) {
    if (!Array.isArray(messages) || !messages.length || !Number.isFinite(currentSeconds) || currentSeconds < 0) {
      return -1;
    }
    const currentMs = Math.round(currentSeconds * 1000);
    let idx = -1;
    for (let i = 0; i < messages.length; i++) {
      if (messages[i].offset_ms <= currentMs) idx = i;
      else break;
    }
    return idx;
  }

  function resolveAuthorPresentation(msg, profilesMap, fallbackAccentFn) {
    const cid = String(msg?.author_channel_id || "");
    const profile = cid && profilesMap && typeof profilesMap.get === "function" ? profilesMap.get(cid) : null;
    const rawHandle = String(msg?.author_name || "").replace(/^@/, "").trim();
    const displayName = String(profile?.display_name || profile?.channel_name || rawHandle || "Hololive").trim();
    const avatarUrl = safeAvatarUrl(profile?.avatar_url || "");

    let accent = "";
    if (profile && HEX_COLOR_RE.test(String(profile.member_accent || ""))) {
      accent = String(profile.member_accent);
    }
    if (!accent && typeof fallbackAccentFn === "function") {
      const guessed = String(fallbackAccentFn(displayName) || fallbackAccentFn(rawHandle) || "");
      if (HEX_COLOR_RE.test(guessed)) accent = guessed;
    }
    if (!accent) accent = "#9ab8c4";

    const dualRaw = Array.isArray(profile?.member_accent_dual) ? profile.member_accent_dual : [];
    const dual =
      String(profile?.support_mode || "") === "dual_color" &&
      dualRaw.length === 2 &&
      dualRaw.every((c) => HEX_COLOR_RE.test(String(c)))
        ? [String(dualRaw[0]), String(dualRaw[1])]
        : null;

    const initial = [...(displayName || "H")][0] || "H";
    return { displayName, avatarUrl, accent, dual, initial };
  }

  function createLoader({ baseUrl = "", indexPath = INDEX_PATH, fetchImpl = globalThis.fetch } = {}) {
    const base = String(baseUrl || "").replace(/\/+$/, "");
    let indexPromise = null;
    const videoCache = new Map();

    async function loadIndex() {
      if (!base || typeof fetchImpl !== "function") return null;
      if (!indexPromise) {
        indexPromise = fetchImpl(base + indexPath, {
          mode: "cors",
          credentials: "omit",
          headers: { Accept: "application/json" },
        })
          .then((res) => (res && res.ok ? res.json() : null))
          .then((data) => {
            if (!data || !Array.isArray(data.videos)) return null;
            const map = new Map();
            for (const row of data.videos) {
              const vid = String(row?.video_id || "");
              if (VIDEO_ID_RE.test(vid)) map.set(vid, Number(row?.message_count) || 0);
            }
            return map;
          })
          .catch(() => null);
      }
      return indexPromise;
    }

    async function loadVideo(videoId) {
      if (!VIDEO_ID_RE.test(String(videoId || "")) || !base || typeof fetchImpl !== "function") return null;
      if (videoCache.has(videoId)) return videoCache.get(videoId);
      const indexMap = await loadIndex();
      if (indexMap && !indexMap.has(videoId)) {
        videoCache.set(videoId, null);
        return null;
      }
      try {
        const res = await fetchImpl(base + VIDEO_PATH_PREFIX + videoId + ".json", {
          mode: "cors",
          credentials: "omit",
          headers: { Accept: "application/json" },
        });
        if (!res || res.status === 404 || !res.ok) {
          videoCache.set(videoId, null);
          return null;
        }
        const parsed = parseAsset(await res.json(), { expectedVideoId: videoId });
        const value = parsed && parsed.messages.length > 0 ? parsed : null;
        videoCache.set(videoId, value);
        return value;
      } catch {
        videoCache.set(videoId, null);
        return null;
      }
    }

    return { loadIndex, loadVideo };
  }

  function applyAccentStyles(el, presentation) {
    el.style.setProperty("--vmc-accent", presentation.accent);
    if (presentation.dual) {
      el.dataset.supportMode = "dual_color";
      el.style.setProperty(
        "--vmc-accent-dual",
        `linear-gradient(135deg, ${presentation.dual[0]} 0 50%, ${presentation.dual[1]} 50% 100%)`
      );
    } else {
      delete el.dataset.supportMode;
      el.style.removeProperty("--vmc-accent-dual");
    }
  }

  function buildAvatarEl(presentation, className) {
    const wrap = document.createElement("span");
    wrap.className = className;
    if (presentation.avatarUrl) {
      const img = document.createElement("img");
      img.src = presentation.avatarUrl;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      wrap.appendChild(img);
    } else {
      const fb = document.createElement("span");
      fb.className = className + "-fallback";
      fb.textContent = presentation.initial;
      wrap.appendChild(fb);
    }
    return wrap;
  }

  function createController(opts) {
    const {
      toggleButtonEl,
      timelineEl,
      getOverlayHost,
      getCurrentSeconds,
      seekTo,
      getProfilesMap,
      fallbackAccent,
      isPlaying,
      baseUrl = "",
      indexPath = INDEX_PATH,
    } = opts || {};

    const loader = createLoader({ baseUrl, indexPath });
    let toastEnabled = true;

    let loadToken = 0;
    let currentVideoId = "";
    let currentAsset = null;
    let profilesMap = new Map();
    let activeToastMap = new Map();
    let lastActiveListIdx = -1;
    let mountedHost = null;
    let toastContainer = null;

    function updateToggleUi() {
      if (!toggleButtonEl) return;
      // Keep the toolbar toggle button hidden; member chat toasts stay enabled by default.
      toggleButtonEl.hidden = true;
      toggleButtonEl.setAttribute("aria-pressed", String(toastEnabled));
      toggleButtonEl.classList.toggle("active", toastEnabled);
      toggleButtonEl.textContent = toastEnabled ? "成員留言 ✓" : "成員留言";
      toggleButtonEl.title = toastEnabled
        ? "點擊隱藏播放中的同場成員留言氣泡"
        : "點擊顯示播放中的同場成員留言氣泡";
    }

    function setToastEnabled(enabled, { persist = true } = {}) {
      toastEnabled = Boolean(enabled);
      if (persist) {
        try {
          localStorage.setItem(PREF_KEY, toastEnabled ? "1" : "0");
        } catch {}
      }
      updateToggleUi();
      if (!toastEnabled) clearToasts();
      else sync();
    }

    if (toggleButtonEl) {
      toggleButtonEl.addEventListener("click", () => setToastEnabled(!toastEnabled));
    }

    function ensureToastContainer() {
      const host = typeof getOverlayHost === "function" ? getOverlayHost() : null;
      if (!host) return null;
      if (toastContainer && mountedHost === host && host.contains(toastContainer)) {
        return toastContainer;
      }
      if (toastContainer && toastContainer.parentNode) {
        toastContainer.parentNode.removeChild(toastContainer);
      }
      activeToastMap.clear();
      const box = document.createElement("div");
      box.className = "viewer-member-chats-toasts";
      box.setAttribute("aria-live", "polite");
      box.setAttribute("aria-label", "同場 Hololive 成員留言");
      host.appendChild(box);
      mountedHost = host;
      toastContainer = box;
      return box;
    }

    function clearToasts() {
      activeToastMap.clear();
      if (toastContainer) toastContainer.replaceChildren();
    }

    function buildToastNode(msg) {
      const pres = resolveAuthorPresentation(msg, profilesMap, fallbackAccent);
      const card = document.createElement("div");
      card.className = "vmc-toast";
      card.dataset.msgId = String(msg.id);
      card.tabIndex = 0;
      if (msg.original_text && msg.original_text !== msg.zh_tw) {
        card.title = stripEmojiUrlsForTitle(msg.original_text);
      }
      applyAccentStyles(card, pres);

      const avatar = buildAvatarEl(pres, "vmc-toast-avatar");
      const content = document.createElement("div");
      content.className = "vmc-toast-content";

      const head = document.createElement("div");
      head.className = "vmc-toast-head";
      const nameEl = document.createElement("strong");
      nameEl.className = "vmc-toast-name";
      nameEl.textContent = pres.displayName;
      head.appendChild(nameEl);

      if (msg.is_owner) {
        const badge = document.createElement("span");
        badge.className = "vmc-owner-badge";
        badge.textContent = "台主";
        head.appendChild(badge);
      }

      const body = document.createElement("div");
      body.className = "vmc-toast-zh";
      appendRichChatText(body, msg.zh_tw);

      content.append(head, body);

      if (msg.original_text && msg.original_text !== msg.zh_tw) {
        const orig = document.createElement("div");
        orig.className = "vmc-toast-orig";
        appendRichChatText(orig, msg.original_text);
        content.appendChild(orig);
      }

      card.append(avatar, content);
      return card;
    }

    function renderTimeline() {
      if (!timelineEl) return;
      if (!currentAsset || !currentAsset.messages.length) {
        timelineEl.hidden = true;
        timelineEl.open = false;
        timelineEl.replaceChildren();
        lastActiveListIdx = -1;
        return;
      }

      timelineEl.hidden = false;
      timelineEl.replaceChildren();

      const summary = document.createElement("summary");
      summary.className = "vmc-timeline-summary";
      const label = document.createElement("span");
      label.className = "vmc-timeline-label";
      label.textContent = `本場有 ${currentAsset.messages.length} 則成員留言`;
      const caret = document.createElement("span");
      caret.className = "vmc-timeline-caret";
      caret.setAttribute("aria-hidden", "true");
      caret.textContent = "▾";
      summary.append(label, caret);

      const list = document.createElement("div");
      list.className = "vmc-timeline-list";

      currentAsset.messages.forEach((msg, index) => {
        const pres = resolveAuthorPresentation(msg, profilesMap, fallbackAccent);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "vmc-item";
        btn.dataset.index = String(index);
        if (msg.original_text && msg.original_text !== msg.zh_tw) {
          btn.title = stripEmojiUrlsForTitle(msg.original_text);
        }
        applyAccentStyles(btn, pres);

        const time = document.createElement("span");
        time.className = "vmc-item-time";
        time.textContent = formatOffset(msg.offset_ms);

        const avatar = buildAvatarEl(pres, "vmc-item-avatar");

        const body = document.createElement("span");
        body.className = "vmc-item-body";

        const head = document.createElement("span");
        head.className = "vmc-item-head";
        const nameEl = document.createElement("strong");
        nameEl.className = "vmc-item-name";
        nameEl.textContent = pres.displayName;
        head.appendChild(nameEl);
        if (msg.is_owner) {
          const badge = document.createElement("span");
          badge.className = "vmc-owner-badge";
          badge.textContent = "台主";
          head.appendChild(badge);
        }

        const zh = document.createElement("span");
        zh.className = "vmc-item-zh";
        appendRichChatText(zh, msg.zh_tw);
        body.append(head, zh);

        if (msg.original_text && msg.original_text !== msg.zh_tw) {
          const orig = document.createElement("span");
          orig.className = "vmc-item-orig";
          appendRichChatText(orig, msg.original_text);
          body.appendChild(orig);
        }

        btn.append(time, avatar, body);
        btn.addEventListener("click", () => {
          if (typeof seekTo === "function") {
            seekTo(msg.offset_ms / 1000);
          }
        });
        list.appendChild(btn);
      });

      timelineEl.append(summary, list);
      lastActiveListIdx = -1;
    }

    function sync() {
      if (!currentAsset || !currentAsset.messages.length) {
        if (activeToastMap.size) clearToasts();
        return;
      }
      const currentSeconds = typeof getCurrentSeconds === "function" ? getCurrentSeconds() : null;
      if (!Number.isFinite(currentSeconds)) return;

      const playing = typeof isPlaying === "function" ? Boolean(isPlaying()) : true;
      if (toastEnabled && playing) {
        const container = ensureToastContainer();
        if (container) {
          const nextActive = activeMessagesAt(currentAsset.messages, currentSeconds);
          const nextIds = new Set(nextActive.map((m) => m.id));
          for (const [id, el] of activeToastMap.entries()) {
            if (!nextIds.has(id)) {
              el.remove();
              activeToastMap.delete(id);
            }
          }
          for (const msg of nextActive) {
            if (!activeToastMap.has(msg.id)) {
              const node = buildToastNode(msg);
              container.appendChild(node);
              activeToastMap.set(msg.id, node);
            }
          }
        }
      } else if (activeToastMap.size) {
        clearToasts();
      }

      if (timelineEl && !timelineEl.hidden) {
        const nextIdx = latestMessageIndexAt(currentAsset.messages, currentSeconds);
        if (nextIdx !== lastActiveListIdx) {
          if (lastActiveListIdx >= 0) {
            timelineEl
              .querySelector(`.vmc-item[data-index="${lastActiveListIdx}"]`)
              ?.classList.remove("is-active");
          }
          if (nextIdx >= 0) {
            timelineEl
              .querySelector(`.vmc-item[data-index="${nextIdx}"]`)
              ?.classList.add("is-active");
          }
          lastActiveListIdx = nextIdx;
        }
      }
    }

    function clear() {
      loadToken += 1;
      currentVideoId = "";
      currentAsset = null;
      clearToasts();
      renderTimeline();
      updateToggleUi();
    }

    async function load(videoId) {
      const normalized = String(videoId || "");
      if (!VIDEO_ID_RE.test(normalized)) {
        clear();
        return null;
      }
      if (normalized === currentVideoId && currentAsset) {
        updateToggleUi();
        sync();
        return currentAsset;
      }
      const token = ++loadToken;
      currentVideoId = normalized;
      currentAsset = null;
      clearToasts();
      renderTimeline();
      updateToggleUi();

      const [asset, pMap] = await Promise.all([
        loader.loadVideo(normalized),
        typeof getProfilesMap === "function" ? Promise.resolve(getProfilesMap()).catch(() => new Map()) : Promise.resolve(new Map()),
      ]);
      if (token !== loadToken) return null;
      profilesMap = pMap instanceof Map ? pMap : new Map();
      currentAsset = asset;
      renderTimeline();
      updateToggleUi();
      sync();
      return asset;
    }

    updateToggleUi();
    return {
      load,
      clear,
      sync,
      setToastEnabled,
      isToastEnabled: () => toastEnabled,
      hasMessages: () => Boolean(currentAsset && currentAsset.messages.length > 0),
    };
  }

  return {
    SCHEMA_VERSION,
    TOAST_DURATION_MS,
    MAX_VISIBLE_TOASTS,
    INDEX_PATH,
    formatOffset,
    parseAsset,
    activeMessagesAt,
    latestMessageIndexAt,
    resolveAuthorPresentation,
    createLoader,
    createController,
  };
});
