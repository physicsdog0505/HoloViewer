(() => {
  "use strict";

  const i18n = window.TALENT_I18N || {
    t: (k) => k,
    getLang: () => "zh",
    localizeSubTag: (s) => s,
    localizeGameName: (_id, name) => name,
    localizeMemberName: (_id, name) => name,
    localizeUnitPreset: (_id, label) => label,
    localizeSocialSub: (s) => s,
    onChange: () => {},
  };
  const t = (k, vars) => i18n.t(k, vars);
  const locTag = (s) => (i18n.localizeSubTag ? i18n.localizeSubTag(s) : s);
  const locGame = (id, name) => (i18n.localizeGameName ? i18n.localizeGameName(id, name) : name);
  const locMember = (id, name) => (i18n.localizeMemberName ? i18n.localizeMemberName(id, name) : name);
  const locUnit = (id, label) => (i18n.localizeUnitPreset ? i18n.localizeUnitPreset(id, label) : label);
  const locSocialSub = (s) => (i18n.localizeSocialSub ? i18n.localizeSocialSub(s) : s);
  const isZh = () => i18n.getLang() === "zh";

  function genreLabel(key) {
    return t(`genre_${key || "other"}`);
  }

  function categoryLabel(key) {
    return t(`cat_${key || "zatsudan"}`);
  }

  function seriesTypeLabel(st) {
    if (st === "長篇系列") return t("series_long");
    if (st === "短期遊玩") return t("series_short");
    return t("series_single");
  }

  const root = document.getElementById("talentZoneRoot");
  if (!root) return;

  const indexUrl = root.dataset.indexUrl || "/data/talent/ayame.json";
  const els = {
    eyebrow: document.getElementById("tzEyebrow"),
    title: document.getElementById("tzTitle"),
    tagline: document.getElementById("tzTagline"),
    socialLinks: document.getElementById("tzSocialLinks"),
    stats: document.getElementById("tzStats"),
    searchInput: document.getElementById("tzSearchInput"),
    searchClear: document.getElementById("tzSearchClear"),
    randomBtn: document.getElementById("tzRandomBtn"),
    replayIntroBtn: document.getElementById("tzReplayIntroBtn"),
    jumpChronicleBtn: document.getElementById("tzJumpChronicleBtn"),
    newsStrip: document.getElementById("tzNewsStrip"),
    liveStrip: document.getElementById("tzLiveStrip"),
    recentStrip: document.getElementById("tzRecentStrip"),
    energyModal: document.getElementById("tzEnergyModal"),
    energyStage: document.getElementById("tzEnergyStage"),
    tabs: document.getElementById("tzTabs"),
    status: document.getElementById("tzStatus"),
    content: document.getElementById("tzContent"),
    modal: document.getElementById("tzMediaModal"),
    modalMeta: document.getElementById("tzModalMeta"),
    modalTitle: document.getElementById("tzModalTitle"),
    modalYtLink: document.getElementById("tzModalYtLink"),
    modalBody: document.getElementById("tzModalBody"),
    modalClose: document.getElementById("tzModalClose"),
  };

  const state = {
    data: null,
    vodById: new Map(),
    gameById: new Map(),
    memberNameById: new Map(),
    contentAliasGroups: [],
    activeTab: "overview",
    query: "",
    // Games tab
    gameGenre: "all",
    gameSort: "count",
    selectedGameId: null,
    seriesOrder: "desc",
    // Programs tab
    programSub: "zatsudan",
    zatsudanTag: "all",
    eventTag: "all",
    collabUnit: "all",
    collabMember: "all",
    programYear: "all",
    programSubOnly: false,
    programLimit: 36,
    // Music tab
    songQuery: "",
    // Voice packs tab
    voiceFilter: "all",
    // All streams tab
    allYear: "all",
    allCategory: "all",
    allSubOnly: false,
    allOrder: "desc",
    allLimit: 36,
    // Live & Upcoming + dynamic recent ended streams from public workers
    liveStreams: [],
    upcomingStreams: [],
    liveRecentStreams: null,
    asrSubIds: new Set(),
    // Member visits ("串門子紀錄") tab
    visitsFeed: null,
    visitsChannelNames: {},
    visitsLoading: false,
    visitsDirection: "incoming",
    visitsMember: "all",
    visitsLimit: 40,
    // Chronicle ("大事記") tab
    chrIndexBuilt: false,
    chrEntries: [],
    chrGroups: new Map(),
    chrCuratedMonths: new Set(),
    chrCuratedTotal: 0,
    chrDateMap: {},
    chrMode: "curated",
    chrSort: "desc",
    chrHmYear: "2026",
    chrLimitByYear: {},
    chrOpenLedger: new Set(),
    chrSpotlitDate: "",
    chrBeaconCurDay: 0,
    chrBeaconDstDay: 0,
    chrBeaconRaf: 0,
  };

  function hasChronicleTab() {
    return Boolean(els.tabs && els.tabs.querySelector('[data-tab="chronicle"]'));
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const YT_EMOJI_TOKEN_RE = /(:[^:\s]+:)?(https:\/\/(?:yt3\.ggpht\.com|yt3\.googleusercontent\.com|lh3\.googleusercontent\.com)\/[^\s<>"]+)/g;

  function renderVisitTextHtml(str) {
    const raw = String(str ?? "");
    let out = "";
    let lastIndex = 0;
    YT_EMOJI_TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = YT_EMOJI_TOKEN_RE.exec(raw)) !== null) {
      if (m.index > lastIndex) {
        out += esc(raw.slice(lastIndex, m.index));
      }
      const code = m[1] || "";
      const url = m[2];
      const label = code || "emoji";
      out += `<img class="tz-visit-emoji" src="${esc(url)}" alt="${esc(label)}" title="${esc(label)}" loading="lazy" referrerpolicy="no-referrer">`;
      lastIndex = m.index + m[0].length;
    }
    if (lastIndex < raw.length) {
      out += esc(raw.slice(lastIndex));
    }
    return out;
  }

  function thumbUrl(videoId) {
    return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hq720.jpg`;
  }

  function handleYtThumbFallback(img) {
    if (!img || img.tagName !== "IMG") return;
    const src = img.getAttribute("src") || "";
    if (!src.includes("i.ytimg.com/vi/")) return;
    if (src.endsWith("/hq720.jpg")) {
      const isShortThumb = Boolean(img.closest && img.closest(".tz-short-media"));
      img.src = src.replace(/\/hq720\.jpg$/, isShortThumb ? "/mqdefault.jpg" : "/hqdefault.jpg");
      if (isShortThumb) img.dataset.thumbFallback = "mq";
    } else if (src.endsWith("/hqdefault.jpg") && img.dataset.thumbFallback !== "mq") {
      img.dataset.thumbFallback = "mq";
      img.src = src.replace(/\/hqdefault\.jpg$/, "/mqdefault.jpg");
    }
  }

  document.addEventListener("error", (e) => {
    handleYtThumbFallback(e.target);
  }, true);

  document.addEventListener("load", (e) => {
    const img = e.target;
    if (img && img.tagName === "IMG" && img.naturalWidth > 0 && img.naturalWidth <= 120) {
      handleYtThumbFallback(img);
    }
  }, true);

  function viewerUrl(videoId) {
    const entry =
      state.vodById.get(videoId) ||
      (state.liveRecentStreams && state.liveRecentStreams.find((v) => v.id === videoId)) ||
      (state.data && (state.data.recent_streams || []).find((v) => v.id === videoId));
    if (entry && entry.w) {
      return `/viewer/?stream=${encodeURIComponent(videoId)}&ptt=video&w=${encodeURIComponent(entry.w)}`;
    }
    return `/viewer/?stream=${encodeURIComponent(videoId)}&ptt=video`;
  }

  function encodeCompactWindow(videoId, startIso, endIso) {
    const sMs = Date.parse(String(startIso || ""));
    const eMs = Date.parse(String(endIso || ""));
    if (!/^[A-Za-z0-9_-]{11}$/.test(String(videoId || "")) || !Number.isFinite(sMs) || !Number.isFinite(eMs) || eMs <= sMs) {
      return "";
    }
    const startSec = Math.floor(sMs / 1000);
    const durSec = Math.max(1, Math.round((eMs - sMs) / 1000));
    return `${videoId}.${startSec.toString(36)}.${durSec.toString(36)}`;
  }

  function parseIsoDurationSec(dur) {
    const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(dur || ""));
    if (!m) return 0;
    return Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0);
  }

  function ytUrl(videoId, startSec = 0) {
    const base = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    return startSec > 0 ? `${base}&t=${Math.floor(startSec)}s` : base;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    if (!s) return "";
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
    return `${m}:${String(r).padStart(2, "0")}`;
  }

  function applyTheme(theme) {
    if (!theme) return;
    const docStyle = document.documentElement.style;
    if (theme.accent) docStyle.setProperty("--tz-accent", theme.accent);
    if (theme.accent_deep) docStyle.setProperty("--tz-accent-deep", theme.accent_deep);
    if (theme.gold) docStyle.setProperty("--tz-gold", theme.gold);
  }

  function syncUrl() {
    const params = new URLSearchParams();
    if (state.activeTab !== "overview") params.set("tab", state.activeTab);
    if (state.activeTab === "games" && state.selectedGameId) params.set("game", state.selectedGameId);
    if (state.activeTab === "programs" && state.programSub !== "zatsudan") params.set("sub", state.programSub);
    if (state.query.trim()) params.set("q", state.query.trim());
    const qs = params.toString();
    const next = qs ? `${location.pathname}?${qs}` : location.pathname;
    history.replaceState(null, "", next);
  }

  function readUrlState() {
    const params = new URLSearchParams(location.search);
    const tab = params.get("tab");
    if (["overview", "chronicle", "all", "music", "games", "programs", "nonlive", "visits", "voices"].includes(tab)) {
      if (tab !== "chronicle" || hasChronicleTab()) {
        state.activeTab = tab;
      }
    }
    const game = params.get("game");
    if (game) state.selectedGameId = game;
    const sub = params.get("sub");
    if (["zatsudan", "event", "collab"].includes(sub)) state.programSub = sub;
    const q = params.get("q");
    if (q) {
      state.query = q;
      if (els.searchInput) els.searchInput.value = q;
      if (els.searchClear) els.searchClear.hidden = false;
    }
  }

  function musicUrl(videoId, startSec) {
    const base = `/m/${encodeURIComponent(videoId)}`;
    const sec =
      startSec !== undefined && startSec !== null && Number.isFinite(Number(startSec))
        ? `/${Math.max(0, Math.floor(Number(startSec)))}`
        : "";
    return `${base}${sec}?mode=channel_newest`;
  }

  let shortsDeckCleanup = null;

  function openShortsDeckModal(initialVideoId) {
    if (!els.modal) return;
    const allShorts = ((state.data && state.data.non_live_videos) || []).filter((v) => v && v.kind === "shorts");
    if (!allShorts.length) return false;
    let curIdx = allShorts.findIndex((v) => v.id === initialVideoId);
    if (curIdx < 0) curIdx = 0;

    if (shortsDeckCleanup) {
      shortsDeckCleanup();
      shortsDeckCleanup = null;
    }

    const embedOrigin = (window.HoloUser && typeof window.HoloUser.getYtEmbedOrigin === "function")
      ? window.HoloUser.getYtEmbedOrigin()
      : "https://www.youtube-nocookie.com";
    const autoPlayShorts =
      window.HoloUser && typeof window.HoloUser.getShortsAutoplay === "function"
        ? Boolean(window.HoloUser.getShortsAutoplay())
        : true;

    els.modal.classList.add("is-video-mode", "is-shorts-deck");
    document.documentElement.classList.add("tz-shorts-deck-open");

    els.modalBody.innerHTML = `
      <div class="tz-sdeck" role="region" aria-label="YouTube Shorts 播放器">
        <div class="tz-sdeck-top-actions">
          <span class="tz-sdeck-counter" id="tzSdeckCounter"></span>
          <div class="tz-sdeck-top-right">
            <a class="tz-sdeck-icon-btn" id="tzSdeckYt" target="_blank" rel="noopener noreferrer" title="${esc(t("openYoutube"))}" aria-label="${esc(t("openYoutube"))}">↗</a>
            <button type="button" class="tz-sdeck-icon-btn" id="tzSdeckClose" aria-label="關閉">×</button>
          </div>
        </div>
        <div class="tz-sdeck-stage" id="tzSdeckStage">
          <button type="button" class="tz-sdeck-arrow is-prev" id="tzSdeckPrev" aria-label="上一支 Shorts">‹</button>
          <div class="tz-sdeck-track" id="tzSdeckTrack"></div>
          <button type="button" class="tz-sdeck-arrow is-next" id="tzSdeckNext" aria-label="下一支 Shorts">›</button>
        </div>
      </div>
    `;

    const stageEl = document.getElementById("tzSdeckStage");
    const trackEl = document.getElementById("tzSdeckTrack");
    const counterEl = document.getElementById("tzSdeckCounter");
    const ytEl = document.getElementById("tzSdeckYt");
    const prevBtn = document.getElementById("tzSdeckPrev");
    const nextBtn = document.getElementById("tzSdeckNext");
    const closeBtn = document.getElementById("tzSdeckClose");

    // Continuous floating-point carousel position for 1:1 native swipe feel
    let pos = curIdx;
    let targetPos = curIdx;
    let isAnimating = false;
    let isScrubbing = false;
    let settleTimer = null;
    let rafId = null;
    let mountedIdx = -1;
    let mountedSinceMs = 0;
    let preloadedIdx = -1;
    let preloadTimer = null;
    let renderedCenterIdx = -999;
    const cardMap = new Map(); // idx -> DOM element

    function flushActiveShortWatch(useBeacon = false) {
      if (mountedIdx < 0 || !mountedSinceMs) return;
      const elapsedSec = Math.round((Date.now() - mountedSinceMs) / 1000);
      mountedSinceMs = 0;
      const item = allShorts[mountedIdx];
      const talent = state.data && state.data.talent;
      if (!item || !talent || !talent.channel_id || elapsedSec < 3) return;
      if (window.HoloUser && typeof window.HoloUser.recordMediaWatch === "function") {
        window.HoloUser.recordMediaWatch({
          videoId: item.id,
          channelId: talent.channel_id,
          channelName: talent.name_jp || talent.name_zh || "",
          videoTitle: item.title || "",
          deltaSeconds: elapsedSec,
          source: "shorts",
          useBeacon,
        });
      }
    }

    function createShortIframe(item, autoplay = false, isPreload = false) {
      const originParam = `&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`;
      const muteParam = isPreload ? "&mute=1" : "";
      const src = `${embedOrigin}/embed/${encodeURIComponent(item.id)}?autoplay=${autoplay ? 1 : 0}${muteParam}&rel=0&playsinline=1${originParam}`;
      const iframe = document.createElement("iframe");
      iframe.src = src;
      iframe.title = item.title || "YouTube Short";
      iframe.allow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";
      iframe.referrerPolicy = "strict-origin-when-cross-origin";
      iframe.allowFullscreen = true;
      if (isPreload) iframe.dataset.preloadWarming = "1";
      iframe.addEventListener("load", () => {
        try {
          iframe.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
          iframe.contentWindow.postMessage(JSON.stringify({ event: "command", func: "addEventListener", args: ["onStateChange"] }), "*");
          if (iframe.dataset.playOnReady === "1") {
            iframe.contentWindow.postMessage(JSON.stringify({ event: "command", func: "unMute", args: [] }), "*");
            iframe.contentWindow.postMessage(JSON.stringify({ event: "command", func: "playVideo", args: [] }), "*");
            delete iframe.dataset.playOnReady;
          }
        } catch (_e) {}
      });
      return iframe;
    }

    function sendIframeCmd(idx, func, args = []) {
      const node = cardMap.get(idx);
      const iframe = node && node.querySelector("iframe");
      if (!iframe) return false;
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), "*");
        return true;
      } catch (_e) {
        return false;
      }
    }

    function clearSlotAt(idx) {
      if (idx < 0) return;
      const node = cardMap.get(idx);
      if (node) {
        const slot = node.querySelector(".tz-sdeck-iframe-slot");
        if (slot) slot.innerHTML = "";
        node.classList.remove("has-iframe", "is-preloaded");
      }
    }

    function ensureVisibleCards(centerIdx) {
      if (renderedCenterIdx === centerIdx) return;
      renderedCenterIdx = centerIdx;
      const keep = new Set();
      for (let off = -2; off <= 2; off++) {
        const idx = centerIdx + off;
        if (idx >= 0 && idx < allShorts.length) keep.add(idx);
      }
      // Remove cards out of window
      for (const [idx, node] of cardMap.entries()) {
        if (!keep.has(idx)) {
          node.remove();
          cardMap.delete(idx);
          if (mountedIdx === idx) mountedIdx = -1;
          if (preloadedIdx === idx) preloadedIdx = -1;
        }
      }
      // Create missing cards
      for (const idx of keep) {
        if (cardMap.has(idx)) continue;
        const s = allShorts[idx];
        const card = document.createElement("div");
        card.className = "tz-sdeck-card";
        card.dataset.sdeckIdx = String(idx);
        card.innerHTML = `
          <div class="tz-sdeck-media">
            <img src="${thumbUrl(s.id)}" alt="${esc(s.title)}" loading="eager" draggable="false">
            <div class="tz-sdeck-iframe-slot"></div>
            <div class="tz-sdeck-side-cap"><span>${esc(s.date || "")}</span><strong>${esc(s.title || "")}</strong></div>
          </div>
        `;
        const img = card.querySelector("img");
        img.addEventListener("error", () => {
          if (img.src.endsWith("/hq720.jpg")) img.src = img.src.replace(/\/hq720\.jpg$/, "/mqdefault.jpg");
        });
        trackEl.appendChild(card);
        cardMap.set(idx, card);
      }
    }

    function unmountIframe() {
      clearTimeout(preloadTimer);
      flushActiveShortWatch(false);
      if (mountedIdx >= 0) {
        clearSlotAt(mountedIdx);
        mountedIdx = -1;
      }
    }

    function schedulePreloadNext(activeIdx) {
      clearTimeout(preloadTimer);
      const nextIdx = activeIdx + 1 < allShorts.length ? activeIdx + 1 : -1;
      if (preloadedIdx >= 0 && preloadedIdx !== nextIdx && preloadedIdx !== activeIdx) {
        clearSlotAt(preloadedIdx);
        preloadedIdx = -1;
      }
      if (nextIdx < 0 || preloadedIdx === nextIdx) return;
      preloadTimer = setTimeout(() => {
        if (!els.modal.open || isScrubbing || isAnimating || mountedIdx !== activeIdx) return;
        const node = cardMap.get(nextIdx);
        const item = allShorts[nextIdx];
        if (!node || !item) return;
        const slot = node.querySelector(".tz-sdeck-iframe-slot");
        if (!slot || slot.querySelector("iframe")) return;
        slot.appendChild(createShortIframe(item, autoPlayShorts, autoPlayShorts));
        node.classList.add("is-preloaded");
        preloadedIdx = nextIdx;
      }, 300);
    }

    function mountIframeAt(idx) {
      if (idx < 0 || idx >= allShorts.length) return;
      if (mountedIdx === idx) return;

      // Pause & clear previous active iframe (unless it happens to be our target)
      if (mountedIdx >= 0 && mountedIdx !== idx) {
        flushActiveShortWatch(false);
        clearSlotAt(mountedIdx);
        mountedIdx = -1;
      }

      const node = cardMap.get(idx);
      const item = allShorts[idx];
      if (!node || !item) return;
      const slot = node.querySelector(".tz-sdeck-iframe-slot");
      if (!slot) return;

      // Fast path: promote already-preloaded iframe
      const existingIframe = preloadedIdx === idx ? slot.querySelector("iframe") : null;
      if (existingIframe) {
        preloadedIdx = -1;
        delete existingIframe.dataset.preloadWarming;
        mountedIdx = idx;
        mountedSinceMs = Date.now();
        if (autoPlayShorts) {
          existingIframe.dataset.playOnReady = "1";
          sendIframeCmd(idx, "unMute");
          sendIframeCmd(idx, "seekTo", [0, true]);
          setTimeout(() => {
            if (mountedIdx !== idx) return;
            sendIframeCmd(idx, "unMute");
            sendIframeCmd(idx, "playVideo");
            node.classList.remove("is-preloaded");
            node.classList.add("has-iframe");
          }, 80);
        } else {
          node.classList.remove("is-preloaded");
          node.classList.add("has-iframe");
        }
        schedulePreloadNext(idx);
        return;
      }

      // Fresh mount respecting user's Shorts autoplay preference
      slot.innerHTML = "";
      slot.appendChild(createShortIframe(item, autoPlayShorts, false));
      node.classList.remove("is-preloaded");
      node.classList.add("has-iframe");
      mountedIdx = idx;
      mountedSinceMs = Date.now();
      schedulePreloadNext(idx);
    }

    function updateChrome(idx) {
      const clamped = Math.max(0, Math.min(allShorts.length - 1, idx));
      const item = allShorts[clamped];
      if (!item) return;
      if (counterEl) counterEl.textContent = `${clamped + 1} / ${allShorts.length}`;
      if (ytEl) ytEl.href = `https://www.youtube.com/shorts/${encodeURIComponent(item.id)}`;
      if (prevBtn) prevBtn.disabled = clamped <= 0;
      if (nextBtn) nextBtn.disabled = clamped >= allShorts.length - 1;
    }

    function layoutCards() {
      const nearest = Math.max(0, Math.min(allShorts.length - 1, Math.round(pos)));
      ensureVisibleCards(nearest);
      updateChrome(nearest);

      const compact = window.innerWidth <= 1120;
      for (const [idx, card] of cardMap.entries()) {
        const rel = idx - pos; // 0 = dead center, +1 = right neighbor, -1 = left neighbor
        const absRel = Math.abs(rel);

        if (compact && absRel > 1.45) {
          card.style.opacity = "0";
          card.style.pointerEvents = "none";
          continue;
        }

        // Smooth continuous 3D Coverflow curve
        const tx = rel * 86; // % of card width
        const tz = -Math.min(absRel, 2.2) * 145;
        const ry = Math.max(-24, Math.min(24, -rel * 13));
        const sc = Math.max(0.64, 1 - absRel * 0.16);
        const op = Math.max(0, 1 - absRel * 0.34);
        const br = Math.max(0.45, 1 - absRel * 0.26);
        const zIdx = Math.round(30 - absRel * 10);

        card.style.transform = `translate3d(${tx.toFixed(2)}%, 0, ${tz.toFixed(1)}px) rotateY(${ry.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
        card.style.opacity = op.toFixed(3);
        card.style.filter = absRel < 0.02 ? "none" : `brightness(${br.toFixed(3)})`;
        card.style.zIndex = String(zIdx);
        card.style.pointerEvents = absRel > 2.2 ? "none" : "auto";
        card.classList.toggle("is-center", absRel < 0.18);
        card.classList.toggle("is-side", absRel >= 0.18);
      }
    }

    function animateToTarget() {
      isAnimating = true;
      const step = () => {
        const diff = targetPos - pos;
        if (Math.abs(diff) < 0.004) {
          pos = targetPos;
          curIdx = Math.round(pos);
          isAnimating = false;
          layoutCards();
          mountIframeAt(curIdx);
          return;
        }
        pos += diff * 0.22;
        layoutCards();
        rafId = requestAnimationFrame(step);
      };
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(step);
    }

    function snapTo(nextIdx) {
      const clamped = Math.max(0, Math.min(allShorts.length - 1, nextIdx));
      if (clamped !== mountedIdx) unmountIframe();
      targetPos = clamped;
      curIdx = clamped;
      // If target is already preloaded & buffered, promote & play IMMEDIATELY while gliding in!
      if (preloadedIdx === clamped) {
        mountIframeAt(clamped);
      }
      animateToTarget();
    }

    // 1:1 continuous wheel & Mac trackpad scrubbing
    const onWheel = (ev) => {
      if (!els.modal.open || !els.modal.classList.contains("is-shorts-deck")) return;
      ev.preventDefault();
      ev.stopPropagation();

      const absX = Math.abs(ev.deltaX);
      const absY = Math.abs(ev.deltaY);
      const raw = absX > absY ? ev.deltaX : ev.deltaY;
      if (Math.abs(raw) < 0.5) return;

      const px = ev.deltaMode === 1 ? raw * 28 : ev.deltaMode === 2 ? raw * 320 : raw;
      // Convert scroll pixels directly into card-width progress (~340px = 1 full card)
      const deltaCards = px / 340;

      cancelAnimationFrame(rafId);
      isAnimating = false;
      isScrubbing = true;

      const minPos = -0.18;
      const maxPos = allShorts.length - 1 + 0.18;
      pos = Math.max(minPos, Math.min(maxPos, pos + deltaCards));
      if (Math.abs(pos - mountedIdx) > 0.06) {
        unmountIframe();
      }
      layoutCards();

      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        isScrubbing = false;
        // Snap cleanly: if user moved >= 22% away from curIdx, advance; otherwise snap back
        let snapped = Math.round(pos);
        const movedFromStart = pos - curIdx;
        if (Math.abs(movedFromStart) >= 0.22 && Math.abs(movedFromStart) < 0.5) {
          snapped = curIdx + (movedFromStart > 0 ? 1 : -1);
        }
        snapTo(snapped);
      }, 115);
    };

    // Touch 1:1 horizontal drag for mobile / tablet
    let touchStartX = 0;
    let touchStartY = 0;
    let touchStartPos = 0;
    let touchLockedHoriz = null;
    const onTouchStart = (ev) => {
      if (ev.touches && ev.touches.length === 1) {
        touchStartX = ev.touches[0].clientX;
        touchStartY = ev.touches[0].clientY;
        touchStartPos = pos;
        touchLockedHoriz = null;
        cancelAnimationFrame(rafId);
      }
    };
    const onTouchMove = (ev) => {
      if (!ev.touches || ev.touches.length !== 1) return;
      const dx = ev.touches[0].clientX - touchStartX;
      const dy = ev.touches[0].clientY - touchStartY;
      if (touchLockedHoriz === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        touchLockedHoriz = Math.abs(dx) > Math.abs(dy);
      }
      if (!touchLockedHoriz) return;
      const width = Math.max(260, window.innerWidth * 0.72);
      pos = Math.max(-0.2, Math.min(allShorts.length - 1 + 0.2, touchStartPos - dx / width));
      if (Math.abs(pos - mountedIdx) > 0.06) unmountIframe();
      layoutCards();
    };
    const onTouchEnd = () => {
      if (!touchLockedHoriz) return;
      let snapped = Math.round(pos);
      const moved = pos - curIdx;
      if (Math.abs(moved) >= 0.2 && Math.abs(moved) < 0.5) {
        snapped = curIdx + (moved > 0 ? 1 : -1);
      }
      snapTo(snapped);
      touchLockedHoriz = null;
    };

    const onKeyDown = (ev) => {
      if (!els.modal.open || !els.modal.classList.contains("is-shorts-deck")) return;
      if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
        ev.preventDefault();
        snapTo(curIdx + 1);
      } else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") {
        ev.preventDefault();
        snapTo(curIdx - 1);
      }
    };

    const onStageClick = (ev) => {
      if (isScrubbing) return;
      const card = ev.target.closest(".tz-sdeck-card[data-sdeck-idx]");
      if (card) {
        const idx = Number(card.dataset.sdeckIdx);
        if (Number.isInteger(idx) && idx !== curIdx) {
          snapTo(idx);
        }
        return;
      }
      if (ev.target === stageEl || ev.target === trackEl) {
        closeMediaModal();
      }
    };

    const onResize = () => layoutCards();

    // Handle YouTube iframe state events:
    // 1) Preloaded iframe hits PLAYING (1) while warming -> immediately pause & rewind to 0 so it's buffered & ready!
    // 2) Active iframe hits ENDED (0) -> auto-advance to the next Short seamlessly.
    const onYtMessage = (ev) => {
      if (!els.modal.open || !els.modal.classList.contains("is-shorts-deck")) return;
      if (!ev.origin || !/^https:\/\/www\.youtube(?:-nocookie)?\.com$/i.test(ev.origin)) return;
      let msg = ev.data;
      if (typeof msg === "string") {
        if (!msg.includes("infoDelivery") && !msg.includes("onStateChange")) return;
        try { msg = JSON.parse(msg); } catch { return; }
      }
      if (!msg || typeof msg !== "object") return;
      const pState =
        msg.event === "onStateChange"
          ? msg.info
          : (msg.event === "infoDelivery" && msg.info ? msg.info.playerState : undefined);
      if (typeof pState !== "number") return;

      // Check if this event came from the preloaded warming iframe
      if (preloadedIdx >= 0 && pState === 1) {
        const preNode = cardMap.get(preloadedIdx);
        const preIframe = preNode && preNode.querySelector("iframe");
        if (preIframe && preIframe.dataset.preloadWarming === "1" && (!ev.source || preIframe.contentWindow === ev.source)) {
          delete preIframe.dataset.preloadWarming;
          sendIframeCmd(preloadedIdx, "pauseVideo");
          sendIframeCmd(preloadedIdx, "seekTo", [0, true]);
          // Pre-unmute while paused so when promoted later, audio and video start simultaneously
          setTimeout(() => {
            if (preloadedIdx >= 0) sendIframeCmd(preloadedIdx, "unMute");
          }, 120);
          return;
        }
      }

      if (pState !== 0 || isScrubbing || isAnimating || mountedIdx < 0) return;
      const activeNode = cardMap.get(mountedIdx);
      const activeIframe = activeNode && activeNode.querySelector("iframe");
      if (activeIframe && ev.source && activeIframe.contentWindow !== ev.source) return;
      const nextIdx = curIdx + 1 < allShorts.length ? curIdx + 1 : 0;
      if (nextIdx !== curIdx) {
        snapTo(nextIdx);
      }
    };

    prevBtn.addEventListener("click", (e) => { e.stopPropagation(); snapTo(curIdx - 1); });
    nextBtn.addEventListener("click", (e) => { e.stopPropagation(); snapTo(curIdx + 1); });
    closeBtn.addEventListener("click", closeMediaModal);
    stageEl.addEventListener("click", onStageClick);
    els.modal.addEventListener("wheel", onWheel, { passive: false });
    els.modal.addEventListener("touchstart", onTouchStart, { passive: true });
    els.modal.addEventListener("touchmove", onTouchMove, { passive: true });
    els.modal.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    window.addEventListener("message", onYtMessage);

    shortsDeckCleanup = () => {
      clearTimeout(settleTimer);
      clearTimeout(preloadTimer);
      cancelAnimationFrame(rafId);
      unmountIframe();
      if (preloadedIdx >= 0) {
        clearSlotAt(preloadedIdx);
        preloadedIdx = -1;
      }
      cardMap.clear();
      els.modal.removeEventListener("wheel", onWheel);
      els.modal.removeEventListener("touchstart", onTouchStart);
      els.modal.removeEventListener("touchmove", onTouchMove);
      els.modal.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("message", onYtMessage);
      document.documentElement.classList.remove("tz-shorts-deck-open");
      els.modal.classList.remove("is-shorts-deck");
    };

    layoutCards();
    mountIframeAt(curIdx);
    els.modal.showModal();
    return true;
  }

  let mediaModalWatchSession = null;

  function flushMediaModalWatch(useBeacon = false) {
    if (!mediaModalWatchSession) return;
    const s = mediaModalWatchSession;
    mediaModalWatchSession = null;
    const elapsedSec = Math.round((Date.now() - s.startedAt) / 1000);
    if (elapsedSec < 5) return;
    if (window.HoloUser && typeof window.HoloUser.recordMediaWatch === "function") {
      window.HoloUser.recordMediaWatch({
        videoId: s.videoId,
        channelId: s.channelId,
        channelName: s.channelName,
        videoTitle: s.title,
        deltaSeconds: elapsedSec,
        source: "viewer",
        useBeacon,
      });
    }
  }

  function openMediaModal({ videoId, title, meta, startSec = 0, isShort = false, vodLink = false }) {
    if (!els.modal) return;
    if (isShort && openShortsDeckModal(videoId)) return;
    flushMediaModalWatch(false);
    els.modal.classList.add("is-video-mode");
    els.modalMeta.textContent = meta || "";
    els.modalTitle.textContent = title || "";
    els.modalYtLink.href = ytUrl(videoId, startSec);
    els.modalYtLink.target = "_blank";
    els.modalYtLink.rel = "noopener noreferrer";
    els.modalYtLink.textContent = t("openYoutube");

    const startParam = startSec > 0 ? `&start=${Math.floor(startSec)}` : "";
    const embedOrigin = (window.HoloUser && typeof window.HoloUser.getYtEmbedOrigin === "function")
      ? window.HoloUser.getYtEmbedOrigin()
      : "https://www.youtube-nocookie.com";
    const autoPlayShorts =
      window.HoloUser && typeof window.HoloUser.getShortsAutoplay === "function"
        ? Boolean(window.HoloUser.getShortsAutoplay())
        : true;
    const embedSrc = `${embedOrigin}/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0&playsinline=1${startParam}`;
    const extraBtn = vodLink
      ? `<div class="tz-modal-vod-cta">
           <a class="tz-btn tz-btn-primary" href="${viewerUrl(videoId)}">${esc(t("watchWithSub"))}</a>
         </div>`
      : "";

    els.modalBody.innerHTML = `
      <div class="tz-embed-wrap ${isShort ? "is-short" : ""}">
        <iframe src="${embedSrc}" title="${esc(title)}" referrerpolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen" allowfullscreen></iframe>
      </div>
      ${extraBtn}
    `;
    const talent = state.data && state.data.talent;
    if (talent && talent.channel_id) {
      mediaModalWatchSession = {
        videoId,
        channelId: talent.channel_id,
        channelName: talent.name_jp || talent.name_zh || "",
        title: title || "",
        startedAt: Date.now(),
      };
    }
    els.modal.showModal();
  }

  function closeMediaModal() {
    if (!els.modal) return;
    flushMediaModalWatch(false);
    if (shortsDeckCleanup) {
      shortsDeckCleanup();
      shortsDeckCleanup = null;
    }
    els.modal.classList.remove("is-video-mode", "is-shorts-deck");
    els.modalBody.innerHTML = "";
    if (els.modal.open) els.modal.close();
  }

  function renderSocialLink(lk) {
    return `
      <a class="tz-social-card" href="${esc(lk.url)}" target="_blank" rel="noopener noreferrer">
        <img class="tz-social-avatar" src="${esc(lk.avatar)}" alt="${esc(lk.label)}" loading="eager">
        <span class="tz-social-info">
          <span class="tz-social-name">${esc(lk.label)}</span>
          <span class="tz-social-handle">${esc(locSocialSub(lk.sub || lk.badge || ""))}</span>
        </span>
      </a>
    `;
  }

  function renderHero() {
    const { talent, stats } = state.data;
    const lang = i18n.getLang();
    applyTheme(talent.theme);
    const eyebrowText =
      (talent.eyebrow_i18n && (talent.eyebrow_i18n[lang] || talent.eyebrow_i18n.zh)) ||
      (talent.zone_subtitle ? `${talent.zone_subtitle} · ${talent.generation || ""}` : t("zoneEyebrow"));
    els.eyebrow.textContent = eyebrowText;
    if (els.randomBtn && talent.energy_btn_i18n) {
      els.randomBtn.textContent = talent.energy_btn_i18n[lang] || talent.energy_btn_i18n.zh || t("energyBtn");
    }
    const voicesTabBtn = els.tabs && els.tabs.querySelector('[data-tab="voices"]');
    if (voicesTabBtn) {
      voicesTabBtn.hidden = !(Array.isArray(state.data.voice_packs) && state.data.voice_packs.length > 0);
    }
    const officialUrl = talent.official_url || talent.youtube_url || "#";
    const subName = i18n.getLang() === "en" ? talent.name_en : i18n.getLang() === "ja" ? "" : talent.name_zh;
    els.title.innerHTML = `<a class="tz-title-link" href="${esc(officialUrl)}" target="_blank" rel="noopener noreferrer"><span class="tz-title-main">${esc(talent.name_jp)}</span>${subName ? `<span class="tz-title-sub">${esc(subName)}</span>` : ""}<span class="tz-title-ext" aria-hidden="true">↗</span></a>`;
    // Always display verbatim official bio(s) as written by the talent — never translate via i18n.
    const officialBios = Array.isArray(talent.official_bios) && talent.official_bios.length > 0
      ? talent.official_bios.filter((b) => b && b.text)
      : [{ source: "YouTube", text: talent.bio || talent.tagline || "" }].filter((b) => b.text);

    const renderBioHtml = (entry) => {
      const body = esc(entry.text).replace(
        /@([A-Za-z0-9_]{1,20})/g,
        '<a class="tz-bio-link" href="https://x.com/$1" target="_blank" rel="noopener noreferrer">@$1</a>'
      );
      const badge = entry.source
        ? `<span class="tz-bio-source">${esc(entry.source)}</span>`
        : "";
      return `${badge}<span class="tz-bio-text">${body}</span>`;
    };

    if (els.tagline._bioTimer) {
      clearInterval(els.tagline._bioTimer);
      els.tagline._bioTimer = null;
    }
    if (officialBios.length > 0) {
      let bioIdx = 0;
      els.tagline.classList.remove("is-fading");
      els.tagline.innerHTML = renderBioHtml(officialBios[0]);
      if (officialBios.length > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        let hovered = false;
        els.tagline.onmouseenter = () => { hovered = true; };
        els.tagline.onmouseleave = () => { hovered = false; };
        els.tagline._bioTimer = setInterval(() => {
          if (hovered || document.hidden) return;
          els.tagline.classList.add("is-fading");
          setTimeout(() => {
            bioIdx = (bioIdx + 1) % officialBios.length;
            els.tagline.innerHTML = renderBioHtml(officialBios[bioIdx]);
            els.tagline.classList.remove("is-fading");
          }, 260);
        }, 7000);
      }
    } else {
      els.tagline.textContent = "";
    }

    if (els.socialLinks && Array.isArray(talent.links)) {
      const accountLinks = talent.links.filter((lk) => lk.avatar);
      els.socialLinks.innerHTML = accountLinks.map(renderSocialLink).join("");
    }

    const artCredit = document.getElementById("tzArtCredit");
    if (artCredit && artCredit.hidden && talent.illustrator && talent.illustrator.url) {
      artCredit.href = talent.illustrator.url;
      artCredit.textContent = `Illust. ${talent.illustrator.label || talent.illustrator.handle || ""} ↗`;
      artCredit.hidden = false;
    }

    const uS = t("unitStream");
    const uM = t("unitSong");
    const uG = t("unitGame");
    const yearsTargetTab = hasChronicleTab() ? "chronicle" : "all";
    const zhSubCount = (state.data.vods || []).filter((v) => v && v.has_zh_sub && !v.embed_blocked).length;
    const pills = [
      { label: t("statStreams"), val: `${stats.total_vods}${uS ? " " + uS : ""}`, highlight: true, tab: "all" },
      ...(zhSubCount > 0
        ? [{ label: isZh() ? "中文字幕" : t("chrZhSubPill"), val: `${zhSubCount}${uS ? " " + uS : ""}`, tab: "all", subOnly: true }]
        : []),
      { label: t("statYears"), val: stats.year_span, highlight: hasChronicleTab(), tab: yearsTargetTab },
      { label: t("statHours"), val: `${stats.total_hours.toLocaleString()} hr`, tab: "programs", sub: "zatsudan" },
      { label: t("statSongs"), val: `${stats.original_songs_count + stats.cover_songs_count}${uM ? " " + uM : ""}`, tab: "music" },
      { label: t("statTracks"), val: `${stats.song_tracks_count}${uM ? " " + uM : ""}`, tab: "music", focusSong: true },
      { label: t("statGames"), val: `${stats.game_titles_count}${uG ? " " + uG : ""}`, tab: "games" },
    ];
    els.stats.classList.toggle("is-7-cols", pills.length >= 7);
    els.stats.innerHTML = pills
      .map(
        (p) =>
          `<button type="button" class="tz-stat-pill ${p.highlight ? "is-highlight" : ""}" data-stat-tab="${p.tab}" ${p.sub ? `data-stat-sub="${p.sub}"` : ""} ${p.subOnly ? `data-stat-subonly="1"` : ""} ${p.focusSong ? `data-stat-song="1"` : ""}>
            <strong>${esc(p.val)}</strong><span>${esc(p.label)}</span>
          </button>`
      )
      .join("");
  }

  let activeInfiniteObserver = null;

  function clearInfiniteScroll() {
    if (activeInfiniteObserver) {
      activeInfiniteObserver.disconnect();
      activeInfiniteObserver = null;
    }
  }

  function attachInfiniteScroll({ container, sentinel, items, initialCount, step, renderItem, onLimitChange }) {
    clearInfiniteScroll();
    if (!container || !sentinel || !Array.isArray(items) || initialCount >= items.length) {
      if (sentinel) sentinel.remove();
      return;
    }
    let rendered = initialCount;
    const appendMore = () => {
      if (rendered >= items.length) {
        clearInfiniteScroll();
        sentinel.remove();
        return;
      }
      const nextEnd = Math.min(items.length, rendered + step);
      const html = items.slice(rendered, nextEnd).map(renderItem).join("");
      container.insertAdjacentHTML("beforeend", html);
      rendered = nextEnd;
      if (typeof onLimitChange === "function") onLimitChange(rendered);
      if (rendered >= items.length) {
        clearInfiniteScroll();
        sentinel.remove();
      }
    };

    if ("IntersectionObserver" in window) {
      activeInfiniteObserver = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            appendMore();
          }
        },
        { rootMargin: "480px 0px" }
      );
      activeInfiniteObserver.observe(sentinel);
    } else {
      const onScroll = () => {
        if (!document.body.contains(sentinel)) {
          window.removeEventListener("scroll", onScroll);
          return;
        }
        if (sentinel.getBoundingClientRect().top <= window.innerHeight + 480) {
          appendMore();
        }
      };
      window.addEventListener("scroll", onScroll, { passive: true });
    }
  }

  function renderVodCard(v, { showTracklist = false } = {}) {
    const dur = formatDuration(v.duration);
    const tags = [];
    if (v.game_name) tags.push(`<span class="tz-tag is-accent">${esc(locGame(v.game_id, v.game_name))}</span>`);
    else if (v.sub_tags && v.sub_tags.length) {
      v.sub_tags.slice(0, 2).forEach((tg) => tags.push(`<span class="tz-tag is-accent">${esc(locTag(tg))}</span>`));
    }
    if (v.collabs && v.collabs.length) {
      const names = v.collabs
        .slice(0, 2)
        .map((id) => locMember(id, state.memberNameById.get(id) || id))
        .join("・");
      const extra = v.collabs.length > 2 ? ` +${v.collabs.length - 2}` : "";
      tags.push(`<span class="tz-tag">🤝 ${esc(names)}${extra}</span>`);
    }

    let trackHtml = "";
    if (showTracklist && v.tracks && v.tracks.length) {
      trackHtml = `
        <button type="button" class="tz-tracklist-toggle" data-open-tracklist="${esc(v.id)}">
          ${esc(t("viewSetlist", { n: v.tracks.length }))}
        </button>
      `;
    }

    const isExtYt = Boolean(v.embed_blocked);
    const cardHref = isExtYt ? ytUrl(v.id) : viewerUrl(v.id);
    const extAttr = isExtYt ? ' target="_blank" rel="noopener noreferrer"' : "";
    if (isExtYt) {
      tags.push(`<span class="tz-tag">${esc(isZh() ? "僅限外連 YouTube ↗" : isJa() ? "YouTube限定 ↗" : "YouTube Only ↗")}</span>`);
    }

    const isAsrSub = !isExtYt && state.asrSubIds && state.asrSubIds.has(v.id);
    const subBadgeHtml = isExtYt
      ? `<span class="tz-badge-tl is-ext-yt">${esc(isZh() ? "僅限外連 YouTube ↗" : isJa() ? "YouTube限定 ↗" : "YouTube Only ↗")}</span>`
      : isAsrSub
      ? `<span class="tz-badge-tl is-asr-sub">${esc(isZh() ? "🎙️ ASR 精譯" : isJa() ? "🎙️ ASR精訳" : "🎙️ ASR Sub")}</span>`
      : v.has_zh_sub
      ? `<span class="tz-badge-tl is-zh-sub">${esc(isZh() ? "中文字幕" : t("chrZhSubPill"))}</span>`
      : "";

    return `
      <article class="tz-card">
        <a class="tz-card-media" href="${cardHref}"${extAttr}>
          <img src="${thumbUrl(v.id)}" alt="${esc(v.title)}" loading="lazy">
          ${subBadgeHtml}
          ${dur ? `<span class="tz-badge-br">${dur}</span>` : ""}
        </a>
        <div class="tz-card-body">
          <div class="tz-card-meta">
            <span>${esc(v.date)}</span>
            <span>${esc(categoryLabel(v.category))}</span>
          </div>
          <a href="${cardHref}"${extAttr}><h3 class="tz-card-title">${esc(v.title)}</h3></a>
          ${isZh() ? `<p class="tz-card-summary">${esc(v.summary_zh || "")}</p>` : ""}
          <div class="tz-card-tags">${tags.join("")}</div>
          ${trackHtml}
        </div>
      </article>
    `;
  }

  function renderMusicVideoCard(m) {
    const isOrig = m.kind === "original";
    const dur = formatDuration(m.duration);
    const kindMeta = isOrig ? t("mvOriginalMeta") : t("mvCoverMeta");
    return `
      <article class="tz-card">
        <a class="tz-card-media" href="${ytUrl(m.id)}" data-open-media="${esc(m.id)}" data-media-title="${esc(m.title)}" data-media-meta="${esc(kindMeta)} · ${esc(m.date)}">
          <img src="${thumbUrl(m.id)}" alt="${esc(m.title)}" loading="lazy">
          ${dur ? `<span class="tz-badge-br">${dur}</span>` : ""}
        </a>
        <div class="tz-card-body">
          <div class="tz-card-meta">
            <span>${esc(m.date)}</span>
          </div>
          <a href="${ytUrl(m.id)}" data-open-media="${esc(m.id)}" data-media-title="${esc(m.title)}" data-media-meta="${esc(kindMeta)} · ${esc(m.date)}">
            <h3 class="tz-card-title">${esc(m.title)}</h3>
          </a>
        </div>
      </article>
    `;
  }

  function renderMusicCarousel(items) {
    return `
      <div class="tz-carousel-wrap">
        <button type="button" class="tz-carousel-arrow is-prev" data-carousel-dir="-1" aria-label="${esc(t("carouselPrev"))}" hidden>‹</button>
        <div class="tz-carousel-track">${items.map(renderMusicVideoCard).join("")}</div>
        <button type="button" class="tz-carousel-arrow is-next" data-carousel-dir="1" aria-label="${esc(t("carouselNext"))}" hidden>›</button>
      </div>
    `;
  }

  function syncCarouselArrows() {
    els.content.querySelectorAll(".tz-carousel-wrap").forEach((wrap) => {
      const track = wrap.querySelector(".tz-carousel-track");
      const prev = wrap.querySelector(".tz-carousel-arrow.is-prev");
      const next = wrap.querySelector(".tz-carousel-arrow.is-next");
      if (!track || !prev || !next) return;
      const update = () => {
        const overflow = track.scrollWidth > track.clientWidth + 4;
        if (!overflow) {
          prev.hidden = true;
          next.hidden = true;
          return;
        }
        prev.hidden = track.scrollLeft <= 2;
        next.hidden = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
      };
      if (!track.dataset.arrowBound) {
        track.dataset.arrowBound = "1";
        track.addEventListener("scroll", update, { passive: true });
      }
      update();
    });
  }

  function renderGameCard(g) {
    const span = g.earliest_date.slice(0, 4) === g.latest_date.slice(0, 4)
      ? g.latest_date.slice(0, 4)
      : `${g.earliest_date.slice(0, 4)}–${g.latest_date.slice(0, 4)}`;
    return `
      <button type="button" class="tz-game-card" data-open-game="${esc(g.id)}">
        <div class="tz-game-cover">
          <img src="${thumbUrl(g.cover_video_id)}" alt="${esc(g.name)}" loading="lazy">
          <span class="tz-game-ep-badge">${esc(t("epCount", { n: g.count }))}</span>
        </div>
        <div class="tz-game-body">
          <h3>${esc(locGame(g.id, g.name))}</h3>
          <div class="tz-game-meta">
            <span>${esc(genreLabel(g.genre))} · ${esc(seriesTypeLabel(g.series_type))}</span>
            <span>${esc(span)}</span>
          </div>
        </div>
      </button>
    `;
  }

  function normSearchText(s) {
    return String(s || "").normalize("NFKC").toLowerCase().trim();
  }

  function expandTokenGroups(q) {
    const rawTokens = normSearchText(q).split(/\s+/).filter(Boolean);
    if (!rawTokens.length) return [];
    const whole = rawTokens.join(" ");
    for (const grp of state.contentAliasGroups) {
      if (grp.includes(whole)) {
        return [grp];
      }
    }
    return rawTokens.map((tok) => {
      const out = new Set([tok]);
      for (const grp of state.contentAliasGroups) {
        if (grp.includes(tok)) {
          grp.forEach((a) => out.add(a));
        }
      }
      return [...out];
    });
  }

  function matchesTokenGroups(hay, tokenGroups) {
    if (!hay || !tokenGroups.length) return false;
    return tokenGroups.every((aliases) => aliases.some((a) => hay.includes(a)));
  }

  fetch("/assets/search/history-content-aliases.v1.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((payload) => {
      const groups = Array.isArray(payload?.groups) ? payload.groups : [];
      state.contentAliasGroups = groups
        .map((g) => (Array.isArray(g) ? g.map(normSearchText).filter(Boolean) : []))
        .filter((g) => g.length > 1);
      if (state.data && state.query.trim()) renderSearchResults(state.query);
    })
    .catch(() => {});

  // Normalize once per catalog. Query aliases may arrive later and are applied at search time.
  const searchByCatalog = new WeakMap();
  function talentSearchIndex(data, names) {
    if (searchByCatalog.has(data)) return searchByCatalog.get(data);
    const tracks = [];
    const videos = data.vods.map(vod => {
      for (const track of vod.tracks || []) {
        tracks.push({ vod, track, text: normSearchText(`${track.title} ${track.artist || ""}`) });
      }
      const guests = (vod.collabs || []).map(id => names.get(id) || id).join(" ");
      return { item: vod, text: normSearchText(`${vod.title} ${vod.game_name || ""} ${guests}`) };
    });
    const titles = items => items.map(item => ({ item, text: normSearchText(item.title) }));
    const index = {
      videos, tracks,
      games: data.games.map(item => ({ item, text: normSearchText(item.name) })),
      mv: titles(data.music_videos),
      other: titles(data.non_live_videos),
    };
    searchByCatalog.set(data, index);
    return index;
  }

  function searchTalent(data, names, tokenGroups) {
    const index = talentSearchIndex(data, names);
    const matches = entry => matchesTokenGroups(entry.text, tokenGroups);
    const items = entries => entries.filter(matches).map(entry => entry.item);
    return {
      matchedGames: items(index.games),
      matchedSongs: index.tracks.filter(matches).map(({ vod, track }) => ({ vod, track })),
      matchedMv: items(index.mv),
      matchedNonLive: items(index.other),
      matchedVods: items(index.videos),
    };
  }

  function renderSearchResults(q) {
    const { games } = state.data;
    const { matchedGames, matchedSongs, matchedMv, matchedNonLive, matchedVods } =
      searchTalent(state.data, state.memberNameById, expandTokenGroups(q));

    const total = matchedGames.length + matchedSongs.length + matchedMv.length + matchedNonLive.length + matchedVods.length;
    els.status.textContent = t("searchSummary", { q: q.trim(), n: total });

    if (!total) {
      const sampleGames = games.slice(0, 2).map((g) => locGame(g.id, g.name));
      const topCollab = (state.data.collab_roster || [])[0]?.name;
      const examples = [...sampleGames, t("cat_zatsudan"), topCollab].filter(Boolean).join(isZh() || i18n.getLang() === "ja" ? "、" : ", ");
      els.content.innerHTML = `<div class="tz-empty">${esc(t("searchEmptyHint", { q: q.trim(), examples: examples || "Minecraft, APEX" }))}</div>`;
      return;
    }

    const parts = [];
    if (matchedGames.length) {
      parts.push(`
        <section class="tz-section">
          <div class="tz-section-head"><h2>${esc(t("searchGamesHead", { n: matchedGames.length }))}</h2></div>
          <div class="tz-game-grid">${matchedGames.slice(0, 8).map(renderGameCard).join("")}</div>
        </section>
      `);
    }
    if (matchedSongs.length) {
      parts.push(`
        <section class="tz-section">
          <div class="tz-section-head"><h2>${esc(t("searchSongsHead", { n: matchedSongs.length }))}</h2><p class="tz-section-sub">${esc(t("searchSongsSub"))}</p></div>
          <div class="tz-song-results">
            ${matchedSongs
              .slice(0, 20)
              .map(
                ({ vod, track }) => `
              <div class="tz-song-row">
                <div>
                  <strong>${esc(track.title)}</strong>
                  ${track.artist ? `<span class="tz-track-artist">${esc(track.artist)}</span>` : ""}
                  <div class="tz-track-vod-sub">${esc(vod.date)} · ${esc(vod.title)}</div>
                </div>
                <div class="tz-inline-actions">
                  <button type="button" class="tz-btn tz-btn-ghost" data-play-track="${esc(vod.id)}" data-track-start="${track.t}" data-track-title="${esc(track.title)}" data-vod-title="${esc(vod.title)}">${esc(t("playAtTime", { time: formatDuration(track.t) }))}</button>
                  <a class="tz-btn tz-btn-ghost" href="${viewerUrl(vod.id)}">${esc(t("zhVodShort"))}</a>
                </div>
              </div>`
              )
              .join("")}
          </div>
        </section>
      `);
    }
    if (matchedMv.length) {
      parts.push(`
        <section class="tz-section">
          <div class="tz-section-head"><h2>${esc(t("searchMvHead", { n: matchedMv.length }))}</h2></div>
          <div class="tz-grid-music">${matchedMv.map(renderMusicVideoCard).join("")}</div>
        </section>
      `);
    }
    if (matchedVods.length) {
      parts.push(`
        <section class="tz-section">
          <div class="tz-section-head"><h2>${esc(t("searchVodsHead", { n: matchedVods.length }))}</h2></div>
          <div class="tz-grid">${matchedVods.slice(0, 48).map((v) => renderVodCard(v)).join("")}</div>
        </section>
      `);
    }
    els.content.innerHTML = parts.join("");
  }

  let newsRotateTimer = null;
  let newsActiveIdx = 0;

  function applyNewsSlide(idx) {
    if (!els.newsStrip) return;
    const cards = els.newsStrip.querySelectorAll(".tz-news-card");
    const dots = els.newsStrip.querySelectorAll(".tz-news-dot");
    if (!cards.length) return;
    newsActiveIdx = ((idx % cards.length) + cards.length) % cards.length;
    cards.forEach((c, i) => c.classList.toggle("is-active", i === newsActiveIdx));
    dots.forEach((d, i) => {
      const on = i === newsActiveIdx;
      d.classList.toggle("is-active", on);
      d.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  let bulletinAssetsLoading = false;
  function ensureBulletinAssetsAndMount() {
    if (window.HoloTalentZoneNews) {
      mountBulletinBoard();
      return;
    }
    if (bulletinAssetsLoading) return;
    bulletinAssetsLoading = true;
    if (!document.querySelector('link[href*="/assets/talent-zone-news.css"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "/assets/talent-zone-news.css?v=20270102a";
      document.head.appendChild(link);
    }
    if (!document.querySelector('script[src*="/assets/talent-zone-news.js"]')) {
      const sc = document.createElement("script");
      sc.src = "/assets/talent-zone-news.js?v=20270102b";
      sc.onload = () => {
        bulletinAssetsLoading = false;
        mountBulletinBoard();
      };
      sc.onerror = () => {
        bulletinAssetsLoading = false;
      };
      document.body.appendChild(sc);
    }
  }

  let bulletinMountedLang = null;
  function mountBulletinBoard(forceRemount) {
    const slug = (root && root.dataset && root.dataset.talent) || "";
    const payload = state.data || (slug ? { talent: { slug }, vods: [] } : null);
    if (!payload) return;
    if (!window.HoloTalentZoneNews) {
      ensureBulletinAssetsAndMount();
      return;
    }
    const curLang = i18n.getLang();
    const hero = document.getElementById("tzHero");
    const newsStrip = document.getElementById("tzNewsStrip");
    let slot = document.getElementById("tzRecentNewsSection");
    if (!forceRemount && bulletinMountedLang === curLang && slot && slot.classList.contains("is-ready")) {
      return;
    }
    const isNoArt = Boolean(hero && hero.classList.contains("tz-hero--no-art"));
    if (!slot) {
      slot = document.createElement("section");
      slot.id = "tzRecentNewsSection";
      slot.hidden = true;
      if (isNoArt && hero) {
        slot.className = "tz-recent-news tz-hero-board-slot";
        hero.appendChild(slot);
      } else if (newsStrip && newsStrip.parentNode) {
        slot.className = "tz-section tz-recent-news is-below-hero";
        newsStrip.insertAdjacentElement("afterend", slot);
      }
    }
    if (!slot) return;
    bulletinMountedLang = curLang;
    window.HoloTalentZoneNews.mount({
      container: slot,
      data: payload,
      lang: curLang,
      onLoaded: (res) => {
        if (isNoArt && hero) {
          hero.classList.toggle("tz-hero--has-board", Boolean(res && res.items && res.items.length));
        }
      }
    });
  }

  function renderNewsStrip() {
    if (!els.newsStrip || !state.data) return;
    if (newsRotateTimer) {
      clearInterval(newsRotateTimer);
      newsRotateTimer = null;
    }
    const now = Date.now();
    const items = (state.data.announcements || []).filter((a) => {
      if (!a.expires_at) return true;
      const exp = Date.parse(a.expires_at);
      return Number.isNaN(exp) || exp >= now;
    });
    if (!items.length) {
      els.newsStrip.hidden = true;
      els.newsStrip.classList.remove("is-multi");
      els.newsStrip.innerHTML = "";
      return;
    }
    const lang = i18n.getLang();
    const isMulti = items.length > 1;
    els.newsStrip.hidden = false;
    els.newsStrip.classList.toggle("is-multi", isMulti);
    if (newsActiveIdx >= items.length) newsActiveIdx = 0;

    const cardsHtml = items
      .map((a, idx) => {
        let countdownHtml = "";
        if (a.event_date) {
          const m = String(a.event_date).match(/^(\d{4})-(\d{2})-(\d{2})/);
          if (m) {
            const nowDate = new Date(now);
            const todayUtc = Date.UTC(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
            const targetUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
            const days = Math.round((targetUtc - todayUtc) / 86400000);
            if (days > 0) {
              const customTpl = a.countdown_label_i18n && a.countdown_label_i18n[lang];
              const label = customTpl ? customTpl.replace("{n}", String(days)) : t("countdownDays", { n: days });
              countdownHtml = `<span class="tz-news-countdown">${esc(label)}</span>`;
            } else if (days === 0) {
              countdownHtml = `<span class="tz-news-countdown">${esc(t("countdownToday"))}</span>`;
            }
          }
        }
        const tagTxt = (a.tag_i18n && a.tag_i18n[lang]) || a.tag || "LIVE";
        const titleTxt = (a.title_i18n && a.title_i18n[lang]) || a.title || "";
        const metaTxt = (a.meta_i18n && a.meta_i18n[lang]) || a.meta || "";
        const ctaTxt = (a.cta_i18n && a.cta_i18n[lang]) || t("officialSite");
        const tagClass = a.kind === "goods" ? "tz-news-tag is-goods" : "tz-news-tag";
        const activeClass = idx === newsActiveIdx ? " is-active" : "";
        return `
          <a class="tz-news-card${activeClass}" data-news-idx="${idx}" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">
            <div class="tz-news-main">
              <span class="${tagClass}">${esc(tagTxt)}</span>
              <div class="tz-news-text">
                <strong>${esc(titleTxt)}</strong>
                <span>${esc(metaTxt)}</span>
              </div>
            </div>
            <div class="tz-news-right">
              ${countdownHtml}
              <span class="tz-news-cta">${esc(ctaTxt)}</span>
            </div>
          </a>
        `;
      })
      .join("");

    const dotsHtml = isMulti
      ? `<div class="tz-news-dots" role="tablist" aria-label="Announcements">${items
          .map(
            (_, idx) =>
              `<button type="button" class="tz-news-dot${idx === newsActiveIdx ? " is-active" : ""}" data-news-dot="${idx}" aria-label="${idx + 1}" aria-pressed="${idx === newsActiveIdx ? "true" : "false"}"></button>`
          )
          .join("")}</div>`
      : "";

    els.newsStrip.innerHTML = `<div class="tz-news-cards">${cardsHtml}</div>${dotsHtml}`;

    if (isMulti) {
      els.newsStrip.querySelectorAll("[data-news-dot]").forEach((btn) => {
        btn.addEventListener("click", () => {
          applyNewsSlide(Number(btn.dataset.newsDot || 0));
          if (newsRotateTimer) {
            clearInterval(newsRotateTimer);
            newsRotateTimer = setInterval(() => applyNewsSlide(newsActiveIdx + 1), 5000);
          }
        });
      });
      newsRotateTimer = setInterval(() => {
        applyNewsSlide(newsActiveIdx + 1);
      }, 5000);
    }
  }

  function formatScheduleTime(iso) {
    if (!iso) return "";
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "";
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const dd = String(dt.getDate()).padStart(2, "0");
    const hh = String(dt.getHours()).padStart(2, "0");
    const mi = String(dt.getMinutes()).padStart(2, "0");
    return `${mm}/${dd} ${hh}:${mi}`;
  }

  function inferRecentCategory(title) {
    const t = String(title || "").replace(/ホロライブ|hololive/gi, "");
    if (/歌枠|歌回|カラオケ|歌リレー|歌う|3d\s*live|3dライブ|ミニライブ|生誕ライブ|周年ライブ/i.test(t)) {
      return "singing";
    }
    if (/同時視聴|同時視聽|watchalong|鑑賞会|生誕祭|誕生日|カウントダウン|新衣装|新衣裝|3dお披露目|凸待ち|逆凸/i.test(t)) {
      return "event";
    }
    if (/asmr|雑談|雜談|朝活|おはすば|晩酌|晚酌|メン限|メンバー限定|振り返り|マシュマロ|質問|お話し|おはなし|食レポ|開封|料理/i.test(t)) {
      return "zatsudan";
    }
    return "game";
  }

  function renderLiveStrip() {
    if (!els.liveStrip) return;
    const all = [...state.liveStreams, ...state.upcomingStreams];
    if (!all.length) {
      els.liveStrip.hidden = true;
      els.liveStrip.innerHTML = "";
      return;
    }
    const heading = state.liveStreams.length && state.upcomingStreams.length
      ? t("secLiveAndUpcoming")
      : state.liveStreams.length
      ? t("secLiveNow")
      : t("secUpcoming");

    els.liveStrip.hidden = false;
    els.liveStrip.innerHTML = `
      <div class="tz-section-head">
        <h2>${esc(heading)}</h2>
      </div>
      <div class="tz-live-grid">
        ${all
          .map((s) => {
            const isLive = s.lifecycle_state === "live";
            const badge = isLive
              ? `<span class="tz-badge-tl is-live">${esc(t("liveBadge"))}</span>`
              : `<span class="tz-badge-tl is-upcoming">${esc(t("upcomingBadge"))}</span>`;
            const viewers = Number(s.concurrent_viewers);
            const metaRight = isLive && Number.isFinite(viewers) && viewers > 0
              ? t("watchingNow", { n: viewers.toLocaleString() })
              : s.start_at
              ? t("scheduledAt", { time: formatScheduleTime(s.start_at) })
              : "";
            const href = `/viewer/?stream=${encodeURIComponent(s.video_id)}&ptt=live`;
            return `
              <article class="tz-card">
                <a class="tz-card-media" href="${href}">
                  <img src="${thumbUrl(s.video_id)}" alt="${esc(s.title)}" loading="eager">
                  ${badge}
                </a>
                <div class="tz-card-body">
                  <div class="tz-card-meta">
                    <span>${esc(metaRight)}</span>
                  </div>
                  <a href="${href}"><h3 class="tz-card-title">${esc(s.title)}</h3></a>
                </div>
              </article>
            `;
          })
          .join("")}
      </div>
    `;
  }

  async function fetchLiveAndUpcoming() {
    if (!state.data || !state.data.talent || !state.data.talent.channel_id) return;
    const cid = state.data.talent.channel_id;
    const YT_BASE = "https://holoviewer-youtube-static-assets.singlebagel.workers.dev";
    const SUB_INDEX_URL = "https://subtitles.holodocchi.com/data/subtitles/index.json";
    const ASR_IDS_URL = "https://subtitles.holodocchi.com/data/subtitles/asr-ids.json";

    const [todayRes, manifestRes, subRes, asrRes] = await Promise.allSettled([
      fetch("https://holoviewer-public-api.singlebagel.workers.dev/v1/catalog/today", {
        mode: "cors",
        credentials: "omit",
        headers: { Accept: "application/json" },
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(`${YT_BASE}/youtube/v1/manifest.json`, {
        mode: "cors",
        credentials: "omit",
        headers: { Accept: "application/json" },
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(SUB_INDEX_URL, {
        mode: "cors",
        credentials: "omit",
        headers: { Accept: "application/json" },
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(ASR_IDS_URL, {
        mode: "cors",
        credentials: "omit",
        headers: { Accept: "application/json" },
      }).then((r) => (r.ok ? r.json() : null)),
    ]);

    if (asrRes.status === "fulfilled" && asrRes.value && Array.isArray(asrRes.value.video_ids)) {
      state.asrSubIds = new Set(asrRes.value.video_ids);
      if (state.tab && state.tab !== "overview") {
        renderActiveTab();
      }
    }

    const subIds = new Set(
      subRes.status === "fulfilled" && subRes.value && Array.isArray(subRes.value.videos)
        ? subRes.value.videos
        : []
    );

    const endedCandidates = new Map();

    // 1. Live, Upcoming & today's freshly ended streams from /v1/catalog/today
    if (todayRes.status === "fulfilled" && todayRes.value && Array.isArray(todayRes.value.streams)) {
      const mine = todayRes.value.streams.filter((r) => r && r.channel_id === cid && r.video_id);
      state.liveStreams = mine.filter((r) => String(r.lifecycle_state || "").toLowerCase() === "live");
      state.upcomingStreams = mine
        .filter((r) => String(r.lifecycle_state || "").toLowerCase() === "upcoming")
        .sort((a, b) => String(a.start_at || "").localeCompare(String(b.start_at || "")));
      mine
        .filter((r) => String(r.lifecycle_state || "").toLowerCase() === "ended")
        .forEach((r) => {
          const startIso = r.actual_start || r.start_at || r.observed_at || "";
          const endIso = r.actual_end || r.end_at || "";
          const dateStr = String(startIso).slice(0, 10);
          endedCandidates.set(r.video_id, {
            id: r.video_id,
            title: r.title || "",
            date: dateStr,
            year: dateStr.slice(0, 4),
            duration: Number(r.duration_seconds || 0) || (startIso && endIso ? Math.max(0, Math.round((Date.parse(endIso) - Date.parse(startIso)) / 1000)) : 0),
            has_zh_sub: subIds.size ? subIds.has(r.video_id) : false,
            category: inferRecentCategory(r.title),
            sub_tags: [],
            collabs: [],
            w: encodeCompactWindow(r.video_id, startIso, endIso),
            _sortTs: Date.parse(startIso || endIso || "") || 0,
          });
        });
      renderLiveStrip();
    }

    // 2. Latest month's ended streams from YouTube static assets worker (auto-catches newly ended streams!)
    try {
      const manifest = manifestRes.status === "fulfilled" ? manifestRes.value : null;
      const months = manifest && Array.isArray(manifest.months) ? manifest.months : [];
      const latestMonth = months.length ? months[months.length - 1] : null;
      if (latestMonth && latestMonth.path) {
        const mRes = await fetch(`${YT_BASE}/${String(latestMonth.path).replace(/^\/+/, "")}`, {
          mode: "cors",
          credentials: "omit",
          headers: { Accept: "application/json" },
        });
        if (mRes.ok) {
          const mJson = await mRes.json();
          const videos = Array.isArray(mJson.videos) ? mJson.videos : [];
          videos
            .filter((v) => v && v.channel_id === cid && v.video_id && v.actual_start && v.actual_end)
            .forEach((v) => {
              const dateStr = String(v.actual_start || v.published_at || "").slice(0, 10);
              endedCandidates.set(v.video_id, {
                id: v.video_id,
                title: v.title || "",
                date: dateStr,
                year: dateStr.slice(0, 4),
                duration: parseIsoDurationSec(v.duration) || Math.max(0, Math.round((Date.parse(v.actual_end) - Date.parse(v.actual_start)) / 1000)),
                has_zh_sub: subIds.size ? subIds.has(v.video_id) : false,
                category: inferRecentCategory(v.title),
                sub_tags: [],
                collabs: [],
                w: encodeCompactWindow(v.video_id, v.actual_start, v.actual_end),
                _sortTs: Date.parse(v.actual_start || v.published_at || "") || 0,
              });
            });
        }
      }
    } catch {
      // Non-blocking
    }

    // 3. Merge with static recent_streams & refresh subtitle availability (exclude active live/upcoming!)
    const activeIds = new Set([
      ...(state.liveStreams || []).map((r) => r.video_id),
      ...(state.upcomingStreams || []).map((r) => r.video_id),
    ]);
    const staticRecent = Array.isArray(state.data.recent_streams) ? state.data.recent_streams : state.data.vods.slice(0, 4);
    const merged = new Map();
    staticRecent.forEach((v) => {
      if (activeIds.has(v.id)) return;
      const copy = { ...v, _sortTs: Date.parse(v.date || "") || 0 };
      if (subIds.size && subIds.has(v.id)) copy.has_zh_sub = true;
      merged.set(v.id, copy);
    });
    endedCandidates.forEach((liveItem, vid) => {
      if (activeIds.has(vid)) return;
      const existing = merged.get(vid) || state.vodById.get(vid);
      if (existing) {
        const updated = {
          ...existing,
          has_zh_sub: subIds.size ? subIds.has(vid) : existing.has_zh_sub,
          w: existing.w || liveItem.w,
          _sortTs: liveItem._sortTs || Date.parse(existing.date || "") || 0,
        };
        merged.set(vid, updated);
      } else {
        merged.set(vid, liveItem);
      }
    });

    const sortedTop4 = [...merged.values()]
      .sort((a, b) => (b._sortTs || 0) - (a._sortTs || 0) || String(b.date || "").localeCompare(String(a.date || "")))
      .slice(0, 4);

    if (sortedTop4.length) {
      state.liveRecentStreams = sortedTop4;
      renderRecentStrip();
    }
  }

  function renderRecentStrip() {
    if (!els.recentStrip || !state.data) return;
    const list =
      state.liveRecentStreams && state.liveRecentStreams.length
        ? state.liveRecentStreams
        : state.data.recent_streams && state.data.recent_streams.length
        ? state.data.recent_streams
        : state.data.vods.slice(0, 4);
    if (!list.length) {
      els.recentStrip.innerHTML = "";
      return;
    }
    els.recentStrip.innerHTML = `
      <div class="tz-section-head">
        <h2>${esc(t("secLatestStreams"))}</h2>
        <button type="button" class="tz-link-btn" data-jump-tab="all">${esc(t("viewAll"))}</button>
      </div>
      <div class="tz-recent-grid">
        ${list
          .map((v) => {
            const dur = formatDuration(v.duration);
            const isExtYt = Boolean(v.embed_blocked || state.vodById.get(v.id)?.embed_blocked);
            const isAsrSub = !isExtYt && state.asrSubIds && state.asrSubIds.has(v.id);
            const hasZhSub = !isExtYt && Boolean(v.has_zh_sub || state.vodById.get(v.id)?.has_zh_sub);
            const subBadgeHtml = isExtYt
              ? `<span class="tz-badge-tl is-ext-yt">${esc(isZh() ? "僅限外連 YouTube ↗" : isJa() ? "YouTube限定 ↗" : "YouTube Only ↗")}</span>`
              : isAsrSub
              ? `<span class="tz-badge-tl is-asr-sub">${esc(isZh() ? "🎙️ ASR 精譯" : isJa() ? "🎙️ ASR精訳" : "🎙️ ASR Sub")}</span>`
              : hasZhSub
              ? `<span class="tz-badge-tl is-zh-sub">${esc(isZh() ? "中文字幕" : t("chrZhSubPill"))}</span>`
              : "";
            const tagHtml = v.game_name
              ? `<span class="tz-tag is-accent">${esc(locGame(v.game_id, v.game_name))}</span>`
              : (v.sub_tags && v.sub_tags[0] ? `<span class="tz-tag is-accent">${esc(locTag(v.sub_tags[0]))}</span>` : "");
            return `
              <article class="tz-card">
                <a class="tz-card-media" href="${viewerUrl(v.id)}">
                  <img src="${thumbUrl(v.id)}" alt="${esc(v.title)}" loading="eager">
                  ${subBadgeHtml}
                  ${dur ? `<span class="tz-badge-br">${dur}</span>` : ""}
                </a>
                <div class="tz-card-body">
                  <div class="tz-card-meta">
                    <span>${esc(v.date)}</span>
                    <span>${esc(categoryLabel(v.category))}</span>
                  </div>
                  <a href="${viewerUrl(v.id)}"><h3 class="tz-card-title">${esc(v.title)}</h3></a>
                  ${isZh() ? `<p class="tz-card-summary">${esc(v.summary_zh || "")}</p>` : ""}
                  <div class="tz-card-tags">${tagHtml}</div>
                </div>
              </article>
            `;
          })
          .join("")}
      </div>
    `;
  }

  function renderChronicleGatewaySection() {
    if (!hasChronicleTab() || (state.data?.talent?.slug !== "roboco")) return "";
    const eras = [
      { dt: t("chrEra1Dt"), ttl: t("chrEra1Ttl"), sub: t("chrEra1Sub"), yr: "2018" },
      { dt: t("chrEra2Dt"), ttl: t("chrEra2Ttl"), sub: t("chrEra2Sub"), yr: "2019" },
      { dt: t("chrEra3Dt"), ttl: t("chrEra3Ttl"), sub: t("chrEra3Sub"), yr: "2021" },
      { dt: t("chrEra4Dt"), ttl: t("chrEra4Ttl"), sub: t("chrEra4Sub"), yr: "2024" },
      { dt: t("chrEra5Dt"), ttl: t("chrEra5Ttl"), sub: t("chrEra5Sub"), yr: "2026" },
    ];
    return `
      <section class="tz-section">
        <div class="tz-chr-gateway">
          <div class="tz-chr-gw-head">
            <h2>${esc(t("chrGatewayTitle"))}</h2>
            <div class="tz-chr-gw-actions">
              <button type="button" class="tz-btn tz-btn-ghost" data-replay-intro="1">${esc(t("chrGatewayReplay"))}</button>
              <button type="button" class="tz-link-btn" data-jump-tab="chronicle">${esc(t("chrGatewayViewAll"))}</button>
            </div>
          </div>
          <p class="tz-chr-gw-sub">${esc(t("chrGatewaySub"))}</p>
          <div class="tz-chr-gw-steps">
            ${eras
              .map(
                (er) => `
              <button type="button" class="tz-chr-gw-step" data-jump-chr-year="${er.yr}">
                <span class="tz-chr-gw-dt">${esc(er.dt)}</span>
                <strong class="tz-chr-gw-ttl">${esc(er.ttl)}</strong>
                <span class="tz-chr-gw-desc">${esc(er.sub)}</span>
              </button>`
              )
              .join("")}
          </div>
        </div>
      </section>
    `;
  }

  function renderOverview() {
    const { stats, featured_vod_ids, featured_game_ids, music_videos } = state.data;
    const featuredVods = featured_vod_ids.map((id) => state.vodById.get(id)).filter(Boolean);
    const featuredGames = featured_game_ids.map((id) => state.gameById.get(id)).filter(Boolean);
    const originals = music_videos.filter((m) => m.kind === "original");

    els.status.textContent = "";
    els.content.innerHTML = `
      <section class="tz-section">
        <div class="tz-section-head">
          <h2>${esc(t("sec3dLive"))}</h2>
          <button type="button" class="tz-link-btn" data-jump-tab="music">${esc(t("viewAllMusic"))}</button>
        </div>
        <div class="tz-grid tz-mobile-swipe-grid">${featuredVods.map((v) => renderVodCard(v)).join("")}</div>
      </section>

      <section class="tz-section">
        <div class="tz-section-head">
          <h2>${esc(t("secOverviewOriginals"))}</h2>
          <button type="button" class="tz-link-btn" data-jump-tab="music">${esc(t("viewAllMusic"))}</button>
        </div>
        ${renderMusicCarousel(originals)}
      </section>

      <section class="tz-section">
        <div class="tz-section-head">
          <h2>${esc(t("secPopularGames"))}</h2>
          <button type="button" class="tz-link-btn" data-jump-tab="games">${esc(t("viewAllGames", { n: stats.game_titles_count }))}</button>
        </div>
        <div class="tz-game-grid">${featuredGames.map(renderGameCard).join("")}</div>
      </section>

      ${renderChronicleGatewaySection()}
    `;
  }

  const WATCHALONG_TITLE_RE = /同時視聴|同時視聽|watch[\s-]?along/i;
  const KUROKAMI_TITLE_RE = /黒上|黑上|くろかみ|kurokami/i;
  function isWatchalongVod(v) {
    if (!v) return false;
    if (WATCHALONG_TITLE_RE.test(String(v.title || ""))) return true;
    return Array.isArray(v.sub_tags) && v.sub_tags.some((tg) => WATCHALONG_TITLE_RE.test(String(tg || "")));
  }

  function renderMusicTab() {
    const { music_videos, vods, stats } = state.data;
    const originals = music_videos.filter((m) => m.kind === "original");
    const covers = music_videos.filter((m) => m.kind === "cover");
    const singingVods = vods.filter(
      (v) => !isWatchalongVod(v) && (v.category === "singing" || (v.tracks && v.tracks.length))
    );

    // Song quick search inside Music tab
    const sq = state.songQuery.trim().toLowerCase();
    let songSearchHtml = "";
    if (sq) {
      const hits = [];
      singingVods.forEach((v) => {
        (v.tracks || []).forEach((tr) => {
          if (tr.title.toLowerCase().includes(sq) || (tr.artist || "").toLowerCase().includes(sq)) {
            hits.push({ vod: v, track: tr });
          }
        });
      });
      songSearchHtml = hits.length
        ? `<div class="tz-song-results">${hits
            .slice(0, 30)
            .map(
              ({ vod, track }) => `
            <div class="tz-song-row">
              <div>
                <strong>${esc(track.title)}</strong>
                ${track.artist ? `<span class="tz-track-artist">${esc(track.artist)}</span>` : ""}
                <div class="tz-track-vod-sub">${esc(vod.date)} · ${esc(vod.title)}</div>
              </div>
              <div class="tz-inline-actions">
                <a class="tz-btn tz-btn-ghost" href="${musicUrl(vod.id, track.t)}">🎧 ${formatDuration(track.t)}</a>
                <a class="tz-btn tz-btn-ghost" href="${viewerUrl(vod.id)}">${esc(t("zhVodShort"))}</a>
              </div>
            </div>`
            )
            .join("")}</div>`
        : `<div class="tz-empty tz-mt-10">${esc(t("songSearchEmpty", { total: stats.song_tracks_count, q: state.songQuery }))}</div>`;
    }

    els.status.textContent = "";
    els.content.innerHTML = `
      <section class="tz-section">
        <div class="tz-section-head">
          <h2>${esc(t("secOriginalSongs", { n: originals.length }))}</h2>
        </div>
        ${renderMusicCarousel(originals)}
      </section>

      <section class="tz-section">
        <div class="tz-section-head">
          <h2>${esc(t("secCoverSongs", { n: covers.length }))}</h2>
        </div>
        ${renderMusicCarousel(covers)}
      </section>

      <section class="tz-section">
        <div class="tz-section-head">
          <h2>${esc(t("secKaraokeLive", { n: singingVods.length }))}</h2>
          ${(() => {
            const firstWithTracks = singingVods.find((v) => v.tracks && v.tracks.length);
            return firstWithTracks
              ? `<a class="tz-link-btn" href="${musicUrl(firstWithTracks.id)}">${esc(t("listenAllKaraoke"))}</a>`
              : "";
          })()}
        </div>
        <div class="tz-search-box tz-song-search-box">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
          <input id="tzSongSearchInput" type="search" value="${esc(state.songQuery)}" placeholder="${esc(t("songSearchPlaceholder", { n: stats.song_tracks_count }))}">
        </div>
        ${songSearchHtml}
        <div class="tz-grid tz-mt-14">${singingVods.map((v) => renderVodCard(v, { showTracklist: true })).join("")}</div>
      </section>
    `;

    const songInput = document.getElementById("tzSongSearchInput");
    if (songInput) {
      songInput.addEventListener("input", (e) => {
        state.songQuery = e.target.value;
        renderMusicTab();
        const nextInput = document.getElementById("tzSongSearchInput");
        if (nextInput) {
          nextInput.focus();
          nextInput.setSelectionRange(nextInput.value.length, nextInput.value.length);
        }
      });
    }
  }

  let lastFilterBarTab = null;

  function captureFilterScrolls(tabKey) {
    const prev =
      lastFilterBarTab === tabKey && els.content
        ? [...els.content.querySelectorAll(".tz-filter-bar")].map((bar) => bar.scrollLeft)
        : [];
    lastFilterBarTab = tabKey;
    return prev;
  }

  function enhanceFilterBars(prevScrolls = []) {
    if (!els.content) return;
    const bars = els.content.querySelectorAll(".tz-filter-bar");
    const applyScroll = () => {
      bars.forEach((bar, idx) => {
        if (prevScrolls[idx] > 0) {
          bar.scrollLeft = prevScrolls[idx];
        }
        const activeChip = bar.querySelector(".tz-chip.active");
        if (activeChip && bar.scrollWidth > bar.clientWidth + 4) {
          const chipLeft = activeChip.offsetLeft;
          const chipRight = chipLeft + activeChip.offsetWidth;
          if (chipLeft < bar.scrollLeft || chipRight > bar.scrollLeft + bar.clientWidth) {
            bar.scrollLeft = Math.max(0, chipLeft - (bar.clientWidth - activeChip.offsetWidth) / 2);
          }
        }
      });
    };

    bars.forEach((bar) => {
      if (!bar.parentElement || bar.parentElement.classList.contains("tz-filter-rail-wrap")) return;
      const wrap = document.createElement("div");
      wrap.className = bar.classList.contains("tz-program-subtabs")
        ? "tz-filter-rail-wrap is-inline"
        : "tz-filter-rail-wrap";
      bar.parentNode.insertBefore(wrap, bar);
      wrap.appendChild(bar);
      const hintBtn = document.createElement("button");
      hintBtn.type = "button";
      hintBtn.className = "tz-tabs-scroll-hint tz-filter-scroll-hint";
      hintBtn.setAttribute("aria-label", "往右查看更多篩選");
      hintBtn.textContent = "›";
      hintBtn.hidden = true;
      wrap.appendChild(hintBtn);
      const syncBarHint = () => {
        const canRight = bar.scrollWidth - bar.clientWidth - bar.scrollLeft > 6;
        const canLeft = bar.scrollLeft > 6;
        hintBtn.hidden = !canRight;
        bar.classList.toggle("is-fade-right", canRight);
        bar.classList.toggle("is-fade-left", canLeft);
      };
      bar._syncBarHint = syncBarHint;
      hintBtn.addEventListener("click", () => {
        bar.scrollBy({ left: Math.max(140, Math.round(bar.clientWidth * 0.65)), behavior: "smooth" });
      });
      bar.addEventListener("scroll", syncBarHint, { passive: true });
    });

    applyScroll();
    bars.forEach((bar) => bar._syncBarHint && bar._syncBarHint());
    requestAnimationFrame(() => {
      applyScroll();
      bars.forEach((bar) => bar._syncBarHint && bar._syncBarHint());
    });
  }

  function renderGamesTab() {
    const prevScrolls = captureFilterScrolls("games");
    const { games } = state.data;

    if (state.selectedGameId && state.gameById.has(state.selectedGameId)) {
      const g = state.gameById.get(state.selectedGameId);
      const eps = g.episode_ids.map((id) => state.vodById.get(id)).filter(Boolean);
      const ordered = state.seriesOrder === "asc" ? eps : [...eps].reverse();

      els.status.textContent = "";
      els.content.innerHTML = `
        <div class="tz-series-header">
          <div>
            <button type="button" class="tz-link-btn tz-back-games-btn" data-close-game="1">${esc(t("backToGames"))}</button>
            <h2 class="tz-series-title">${esc(locGame(g.id, g.name))}</h2>
            <p class="tz-section-sub tz-mt-4">${esc(t("epTotalMeta", { n: g.count, from: g.earliest_date, to: g.latest_date, genre: genreLabel(g.genre) }))}</p>
          </div>
          <div class="tz-inline-actions">
            <button type="button" class="tz-btn tz-btn-ghost" data-toggle-series-order="1">
              ${esc(state.seriesOrder === "desc" ? t("sortDesc") : t("sortAsc"))}
            </button>
            ${eps.length ? `<a class="tz-btn tz-btn-primary" href="${viewerUrl(eps[0].id)}">${esc(t("startFromEp1"))}</a>` : ""}
          </div>
        </div>
        <div class="tz-series-list">
          ${ordered
            .map((v, idx) => {
              const epNum = state.seriesOrder === "asc" ? idx + 1 : eps.length - idx;
              const collabTxt = (v.collabs || []).length
                ? `<span>🤝 ${esc(v.collabs.slice(0, 3).map((id) => locMember(id, state.memberNameById.get(id) || id)).join("・"))}</span>`
                : "";
              return `
                <a class="tz-episode-row" href="${viewerUrl(v.id)}">
                  <div class="tz-ep-num">#${epNum}</div>
                  <img class="tz-ep-thumb" src="${thumbUrl(v.id)}" alt="${esc(v.title)}" loading="lazy">
                  <div class="tz-ep-info">
                    <h3>${esc(v.title)}</h3>
                    ${isZh() && v.summary_zh ? `<p class="tz-ep-summary">${esc(v.summary_zh)}</p>` : ""}
                    <div class="tz-ep-sub">
                      <span>${esc(v.date)}</span>
                      ${v.duration ? `<span>⏱ ${formatDuration(v.duration)}</span>` : ""}
                      ${collabTxt}
                    </div>
                  </div>
                  <span class="tz-btn tz-btn-ghost tz-ep-cta">${esc(t("watchShort"))}</span>
                </a>
              `;
            })
            .join("")}
        </div>
      `;
      return;
    }

    const genreCounts = new Map([["all", games.length]]);
    games.forEach((g) => genreCounts.set(g.genre, (genreCounts.get(g.genre) || 0) + 1));

    let list = state.gameGenre === "all" ? [...games] : games.filter((g) => g.genre === state.gameGenre);
    if (state.gameSort === "recent") {
      list.sort((a, b) => b.latest_date.localeCompare(a.latest_date));
    } else if (state.gameSort === "oldest") {
      list.sort((a, b) => a.earliest_date.localeCompare(b.earliest_date));
    } else {
      list.sort((a, b) => b.count - a.count || b.latest_date.localeCompare(a.latest_date));
    }

    const genres = ["all", "fps", "horror", "nintendo", "sandbox", "party", "action", "survival", "indie", "other"].filter(
      (g) => (genreCounts.get(g) || 0) > 0
    );

    els.status.textContent = "";
    els.content.innerHTML = `
      <div class="tz-program-bar">
        <div class="tz-filter-bar tz-program-subtabs">
          ${genres
            .map(
              (g) =>
                `<button type="button" class="tz-chip ${state.gameGenre === g ? "active" : ""}" data-game-genre="${g}">
                  ${esc(genreLabel(g))}<span class="tz-chip-count">${genreCounts.get(g)}</span>
                </button>`
            )
            .join("")}
        </div>
        <select id="tzGameSort" class="tz-select tz-toolbar-end-ctl" aria-label="Sort">
          <option value="count" ${state.gameSort === "count" ? "selected" : ""}>${esc(t("sortCount"))}</option>
          <option value="recent" ${state.gameSort === "recent" ? "selected" : ""}>${esc(t("sortRecent"))}</option>
          <option value="oldest" ${state.gameSort === "oldest" ? "selected" : ""}>${esc(t("sortOldest"))}</option>
        </select>
      </div>
      <div class="tz-game-grid">${list.map(renderGameCard).join("")}</div>
    `;

    const sortSel = document.getElementById("tzGameSort");
    if (sortSel) {
      sortSel.addEventListener("change", (e) => {
        state.gameSort = e.target.value;
        renderGamesTab();
      });
    }
    enhanceFilterBars(prevScrolls);
  }

  function renderProgramsTab() {
    const prevScrolls = captureFilterScrolls("programs");
    const { vods, talent, collab_roster, stats, program_tabs } = state.data;
    const customTabs = Array.isArray(program_tabs) && program_tabs.length ? program_tabs : null;

    const rawSubTabs = customTabs
      ? customTabs.map((pt) => {
          if (pt.kind === "zatsudan") return { id: pt.id, kind: pt.kind, label: t("subZatsudan", { n: stats.zatsudan_count }), cfg: pt };
          if (pt.kind === "collab") return { id: pt.id, kind: pt.kind, label: t("subCollab", { n: stats.collab_vod_count }), cfg: pt };
          const cnt = Array.isArray(pt.video_ids) ? pt.video_ids.length : stats.event_vod_count;
          return { id: pt.id, kind: pt.kind, label: `${pt.label} (${cnt})`, cfg: pt };
        })
      : [
          { id: "zatsudan", kind: "zatsudan", label: t("subZatsudan", { n: stats.zatsudan_count }), cfg: null },
          { id: "event", kind: "event", label: t("subEvent", { n: stats.event_vod_count }), cfg: null },
          { id: "collab", kind: "collab", label: t("subCollab", { n: stats.collab_vod_count }), cfg: null },
        ];

    const kindRank = (k) => (k === "zatsudan" ? 0 : k === "event" ? 1 : k === "collab" ? 2 : 3);
    const extraCustomTabs = [];
    if (!rawSubTabs.some((s) => s.id === "watchalong")) {
      const waIds = vods.filter(isWatchalongVod).map((v) => v.id);
      if (waIds.length > 0) {
        const waLabel = i18n.getLang() === "ja" ? "🎬 同時視聴" : i18n.getLang() === "en" ? "🎬 Watchalong" : "🎬 同時視聽";
        extraCustomTabs.push({
          id: "watchalong",
          kind: "custom",
          label: `${waLabel} (${waIds.length})`,
          cfg: { id: "watchalong", kind: "custom", label: waLabel, video_ids: waIds },
        });
      }
    }
    if (talent?.slug === "fubuki" && !rawSubTabs.some((s) => s.id === "kurokami")) {
      const kuroIds = vods.filter((v) => KUROKAMI_TITLE_RE.test(String(v?.title || ""))).map((v) => v.id);
      if (kuroIds.length > 0) {
        const kuroLabel = i18n.getLang() === "ja" ? "🖤 黒上フブキ" : i18n.getLang() === "en" ? "🖤 Kurokami" : "🖤 黑上（黒上フブキ）";
        extraCustomTabs.push({
          id: "kurokami",
          kind: "custom",
          label: `${kuroLabel} (${kuroIds.length})`,
          cfg: { id: "kurokami", kind: "custom", label: kuroLabel, video_ids: kuroIds },
        });
      }
    }
    const subTabs = [...rawSubTabs, ...extraCustomTabs].sort((a, b) => kindRank(a.kind) - kindRank(b.kind));

    const activeTabObj = subTabs.find((s) => s.id === state.programSub) || subTabs[0];
    if (activeTabObj && activeTabObj.id !== state.programSub) {
      state.programSub = activeTabObj.id;
    }

    let filtered = [];
    let extraFilterHtml = "";

    if (activeTabObj.kind === "custom" && activeTabObj.cfg) {
      const idSet = new Set(activeTabObj.cfg.video_ids || []);
      filtered = vods.filter((v) => idSet.has(v.id));
    } else if (activeTabObj.kind === "zatsudan") {
      const base = vods.filter((v) => v.category === "zatsudan");
      const tagCounts = new Map();
      base.forEach((v) => (v.sub_tags || []).forEach((tg) => tagCounts.set(tg, (tagCounts.get(tg) || 0) + 1)));
      const sortedTags = [
        ["all", base.length],
        ...[...tagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
      ];
      extraFilterHtml = `<div class="tz-filter-bar tz-subfilter-rail">${sortedTags
        .map(
          ([tg, c]) =>
            `<button type="button" class="tz-chip ${state.zatsudanTag === tg ? "active" : ""}" data-zatsudan-tag="${esc(tg)}">
              ${tg === "all" ? esc(t("allZatsudan")) : esc(locTag(tg))}<span class="tz-chip-count">${c}</span>
            </button>`
        )
        .join("")}</div>`;
      filtered = state.zatsudanTag === "all" ? base : base.filter((v) => (v.sub_tags || []).includes(state.zatsudanTag));
    } else if (activeTabObj.kind === "event") {
      const cfgEv = activeTabObj.cfg;
      const base = cfgEv && Array.isArray(cfgEv.video_ids)
        ? (() => {
            const idSet = new Set(cfgEv.video_ids);
            return vods.filter((v) => idSet.has(v.id));
          })()
        : vods.filter((v) => v.category === "event" || v.is_milestone);
      const subFilters = cfgEv && Array.isArray(cfgEv.sub_filters) && cfgEv.sub_filters.length ? cfgEv.sub_filters : null;
      if (subFilters) {
        const buckets = [
          { id: "all", label: "全部企劃", ids: null, count: base.length },
          ...subFilters.map((sf) => ({ id: sf.id, label: sf.label, ids: new Set(sf.video_ids || []), count: (sf.video_ids || []).length })),
        ];
        extraFilterHtml = `<div class="tz-filter-bar tz-subfilter-rail">${buckets
          .map(
            (b) =>
              `<button type="button" class="tz-chip ${state.eventTag === b.id ? "active" : ""}" data-event-tag="${esc(b.id)}">
                ${esc(b.label)}<span class="tz-chip-count">${b.count}</span>
              </button>`
          )
          .join("")}</div>`;
        const activeBucket = buckets.find((b) => b.id === state.eventTag) || buckets[0];
        filtered = activeBucket.ids ? base.filter((v) => activeBucket.ids.has(v.id)) : base;
      } else {
        filtered = base;
      }
    } else {
      const base = vods.filter((v) => (v.collabs || []).length > 0);
      const presets = talent.unit_presets || [];
      extraFilterHtml = `
        <div class="tz-filter-bar">
          <button type="button" class="tz-chip ${state.collabUnit === "all" && state.collabMember === "all" ? "active" : ""}" data-collab-reset="1">${esc(t("allCollabs"))}<span class="tz-chip-count">${base.length}</span></button>
          ${presets
            .map(
              (u) =>
                `<button type="button" class="tz-chip ${state.collabUnit === u.id ? "active" : ""}" data-collab-unit="${esc(u.id)}">✨ ${esc(locUnit(u.id, u.label))}</button>`
            )
            .join("")}
        </div>
        <div class="tz-filter-bar">
          ${collab_roster
            .slice(0, 18)
            .map(
              (m) =>
                `<button type="button" class="tz-chip ${state.collabMember === m.id ? "active" : ""}" data-collab-member="${esc(m.id)}">
                  ${esc(locMember(m.id, m.name))}<span class="tz-chip-count">${m.count}</span>
                </button>`
            )
            .join("")}
        </div>
      `;
      if (state.collabUnit !== "all") {
        const unit = presets.find((u) => u.id === state.collabUnit);
        const set = new Set(unit ? unit.members : []);
        filtered = base.filter((v) => (v.collabs || []).some((m) => set.has(m)));
      } else if (state.collabMember !== "all") {
        filtered = base.filter((v) => (v.collabs || []).includes(state.collabMember));
      } else {
        filtered = base;
      }
    }

    const years = [...new Set(filtered.map((v) => v.year).filter((y) => y && y !== "unknown"))].sort().reverse();
    if (state.programYear !== "all") {
      filtered = filtered.filter((v) => v.year === state.programYear);
    }
    const programSubCount = filtered.filter((v) => v && v.has_zh_sub && !v.embed_blocked).length;
    if (state.programSubOnly) {
      filtered = filtered.filter((v) => v && v.has_zh_sub && !v.embed_blocked);
    }

    const visible = filtered.slice(0, state.programLimit);
    els.status.textContent = "";

    const programSubChip = programSubCount > 0 || state.programSubOnly
      ? `<button type="button" class="tz-chip tz-chip--sub ${state.programSubOnly ? "active" : ""}" data-toggle-program-sub="1">${esc(isZh() ? "中文字幕" : t("chrZhSubPill"))}<span class="tz-chip-count">${programSubCount}</span></button>`
      : "";

    els.content.innerHTML = `
      <div class="tz-program-bar">
        <div class="tz-filter-bar tz-program-subtabs">
          ${subTabs
            .map(
              (s) =>
                `<button type="button" class="tz-chip ${state.programSub === s.id ? "active" : ""}" data-program-sub="${s.id}">${esc(s.label)}</button>`
            )
            .join("")}
          ${programSubChip}
        </div>
        <select id="tzProgramYear" class="tz-select tz-toolbar-end-ctl" aria-label="Year">
          <option value="all" ${state.programYear === "all" ? "selected" : ""}>${esc(t("allYears"))}</option>
          ${years.map((y) => `<option value="${y}" ${state.programYear === y ? "selected" : ""}>${y}</option>`).join("")}
        </select>
      </div>
      ${extraFilterHtml}
      ${
        visible.length
          ? `<div class="tz-grid" id="tzProgramsGrid">${visible.map((v) => renderVodCard(v)).join("")}</div>`
          : `<div class="tz-empty">${esc(t("filterEmpty"))}</div>`
      }
      ${
        filtered.length > visible.length
          ? `<div class="tz-load-more tz-infinite-sentinel" id="tzInfiniteSentinel" aria-hidden="true"></div>`
          : ""
      }
    `;

    attachInfiniteScroll({
      container: document.getElementById("tzProgramsGrid"),
      sentinel: document.getElementById("tzInfiniteSentinel"),
      items: filtered,
      initialCount: visible.length,
      step: 36,
      renderItem: (v) => renderVodCard(v),
      onLimitChange: (n) => {
        state.programLimit = n;
      },
    });

    const yrSel = document.getElementById("tzProgramYear");
    if (yrSel) {
      yrSel.addEventListener("change", (e) => {
        state.programYear = e.target.value;
        state.programLimit = 36;
        renderProgramsTab();
      });
    }
    enhanceFilterBars(prevScrolls);
  }

  function renderNonLiveTab() {
    const { non_live_videos } = state.data;
    const specials = non_live_videos.filter((v) => v.kind !== "shorts");
    const shorts = non_live_videos.filter((v) => v.kind === "shorts");

    els.status.textContent = "";
    els.content.innerHTML = `
      <section class="tz-section">
        <div class="tz-section-head">
          <h2>${esc(t("secSpecialVideos", { n: specials.length }))}</h2>
        </div>
        <div class="tz-grid-music">
          ${specials
            .map(
              (v) => `
            <article class="tz-card">
              <a class="tz-card-media" href="${ytUrl(v.id)}" data-open-media="${esc(v.id)}" data-media-title="${esc(v.title)}" data-media-meta="${esc(t("nonliveSpecialMeta"))} · ${esc(v.date)}">
                <img src="${thumbUrl(v.id)}" alt="${esc(v.title)}" loading="lazy">
                <span class="tz-badge-tl is-special">${esc(t("nonliveSpecialBadge"))}</span>
                ${v.duration ? `<span class="tz-badge-br">${formatDuration(v.duration)}</span>` : ""}
              </a>
              <div class="tz-card-body">
                <div class="tz-card-meta"><span>${esc(v.date)}</span><span>${esc(t("nonliveChannelTag"))}</span></div>
                <a href="${ytUrl(v.id)}" data-open-media="${esc(v.id)}" data-media-title="${esc(v.title)}" data-media-meta="${esc(t("nonliveSpecialMeta"))} · ${esc(v.date)}">
                  <h3 class="tz-card-title">${esc(v.title)}</h3>
                </a>
              </div>
            </article>`
            )
            .join("")}
        </div>
      </section>

      <section class="tz-section">
        <div class="tz-section-head">
          <h2>${esc(t("secShorts", { n: shorts.length }))}</h2>
        </div>
        <div class="tz-shorts-grid">
          ${shorts
            .map(
              (v) => `
            <button type="button" class="tz-short-card" data-open-media="${esc(v.id)}" data-media-title="${esc(v.title)}" data-media-meta="YouTube Shorts · ${esc(v.date)}" data-media-short="1">
              <div class="tz-short-media">
                <img src="${thumbUrl(v.id)}" alt="${esc(v.title)}" loading="lazy">
                <span class="tz-badge-tl is-mv">Shorts</span>
                ${v.duration ? `<span class="tz-badge-br">${formatDuration(v.duration)}</span>` : ""}
              </div>
              <div class="tz-short-body">
                <span class="tz-short-date">${esc(v.date)}</span>
                <h3>${esc(v.title)}</h3>
              </div>
            </button>`
            )
            .join("")}
        </div>
      </section>
    `;
  }

  const streamCatalogs = new WeakMap();

  function streamSelection(vods, year, category) {
    let catalog = streamCatalogs.get(vods);
    if (!catalog) {
      const byYear = new Map();
      for (const vod of vods) {
        if (!vod.year) continue;
        if (!byYear.has(vod.year)) byYear.set(vod.year, []);
        byYear.get(vod.year).push(vod);
      }
      catalog = { byYear, years: [...byYear.keys()].filter(y => y !== "all" && y !== "unknown").sort().reverse() };
      streamCatalogs.set(vods, catalog);
    }
    const last = catalog.last;
    if (last && last.year === year && last.category === category) return last;
    const pool = year === "all" ? vods : catalog.byYear.get(year) || [];
    const all = category === "all" ? pool : pool.filter(v => v.category === category);
    const subtitled = all.filter(v => v.has_zh_sub && !v.embed_blocked);
    catalog.last = { year, category, all, subtitled, years: catalog.years, byYear: catalog.byYear };
    return catalog.last;
  }

  function renderAllStreamsTab() {
    const prevScrolls = captureFilterScrolls("all");
    const { vods } = state.data;
    const selection = streamSelection(vods, state.allYear, state.allCategory);
    const { years, byYear, subtitled } = selection;
    const allSubCount = subtitled.length;
    const source = state.allSubOnly ? subtitled : selection.all;
    const list = state.allOrder === "asc" ? [...source].reverse() : source;

    const visible = list.slice(0, state.allLimit);
    els.status.textContent = "";

    const cats = [
      { id: "all", label: t("allTypes") },
      { id: "game", label: t("cat_game") },
      { id: "zatsudan", label: t("cat_zatsudan") },
      { id: "singing", label: t("cat_singing") },
      { id: "event", label: t("cat_event") },
    ];
    const allSubChip = allSubCount > 0 || state.allSubOnly
      ? `<button type="button" class="tz-chip tz-chip--sub ${state.allSubOnly ? "active" : ""}" data-toggle-all-sub="1">${esc(isZh() ? "中文字幕" : t("chrZhSubPill"))}<span class="tz-chip-count">${allSubCount}</span></button>`
      : "";

    els.content.innerHTML = `
      <div class="tz-program-bar">
        <div class="tz-filter-bar tz-program-subtabs">
          <button type="button" class="tz-chip ${state.allYear === "all" ? "active" : ""}" data-all-year="all">
            ${esc(t("allYears"))}<span class="tz-chip-count">${vods.length}</span>
          </button>
          ${years
            .map(
              (y) =>
                `<button type="button" class="tz-chip ${state.allYear === y ? "active" : ""}" data-all-year="${y}">
                  ${y}<span class="tz-chip-count">${byYear.get(y).length}</span>
                </button>`
            )
            .join("")}
        </div>
        <button type="button" class="tz-btn tz-btn-ghost tz-toolbar-end-ctl" data-toggle-all-order="1">
          ${esc(state.allOrder === "desc" ? t("sortDesc") : t("sortAsc"))}
        </button>
      </div>
      <div class="tz-filter-bar">
        ${cats
          .map(
            (c) =>
              `<button type="button" class="tz-chip ${state.allCategory === c.id ? "active" : ""}" data-all-cat="${c.id}">
                ${esc(c.label)}
              </button>`
          )
          .join("")}
        ${allSubChip}
      </div>
      ${
        visible.length
          ? `<div class="tz-grid" id="tzAllGrid">${visible.map((v) => renderVodCard(v)).join("")}</div>`
          : `<div class="tz-empty">${esc(t("filterEmpty"))}</div>`
      }
      ${
        list.length > visible.length
          ? `<div class="tz-load-more tz-infinite-sentinel" id="tzInfiniteSentinel" aria-hidden="true"></div>`
          : ""
      }
    `;

    attachInfiniteScroll({
      container: document.getElementById("tzAllGrid"),
      sentinel: document.getElementById("tzInfiniteSentinel"),
      items: list,
      initialCount: visible.length,
      step: 36,
      renderItem: (v) => renderVodCard(v),
      onLimitChange: (n) => {
        state.allLimit = n;
      },
    });
    enhanceFilterBars(prevScrolls);
  }

  function formatVisitTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
  }

  function buildVisitViewerHref(vid, day, sec) {
    const params = new URLSearchParams();
    params.set("stream", vid);
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) params.set("day", day);
    if (sec > 0) params.set("t", String(Math.floor(sec)));
    return `/viewer/?${params.toString()}`;
  }

  const VISITS_FEED_URL =
    "https://subtitles.holodocchi.com/data/member-chats/feed.v1.json";

  const VISITS_FALLBACK_CHANNELS = {
    "UC9LSiN9hXI55svYEBrrK-tw": "響咲リオナ",
    "UCuI_opAVX6qbxZY-a-AxFuQ": "虎金妃笑虎",
    "UCjk2nKmHzgH5Xy-C5qYRd5A": "水宮枢",
    "UCKMWFR6lAstLa7Vbf5dH7ig": "輪堂千速",
    "UCGzTVXqMQHa4AgJVJIVvtDQ": "綺々羅々ヴィヴィ",
    "UC8eitCE9Z6EwUCs-VUi1blg": "Achichi Mela",
    "UCROQtXcp2loQEmvpe5rhJzQ": "Sorashina Sopia",
    "UCy9mgxB8pn2C4aNK_MPthDQ": "Suzuna Tsuzuri",
    "UCSjQDxud2HkAO2DVD3lwxmw": "百灯キョーコ",
  };

  function ensureVisitsFeedLoaded() {
    if (state.visitsFeed || state.visitsLoading) return;
    state.visitsLoading = true;
    Promise.allSettled([
      fetch(VISITS_FEED_URL).then((r) => (r.ok ? r.json() : null)),
      fetch("/data/search/member-aliases.v1.json").then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([feedRes, aliasRes]) => {
        const nameMap = Object.assign({}, VISITS_FALLBACK_CHANNELS);
        const aliasData = aliasRes.status === "fulfilled" ? aliasRes.value : null;
        for (const m of Array.isArray(aliasData?.members) ? aliasData.members : []) {
          const cid = String(m?.channel_id || "").trim();
          const cname = String(m?.canonical_name || "").trim();
          if (cid && cname) nameMap[cid] = cname;
        }
        state.visitsChannelNames = nameMap;
        const data = feedRes.status === "fulfilled" ? feedRes.value : null;
        state.visitsFeed = data && Array.isArray(data.videos) ? data.videos : [];
        state.visitsLoading = false;
        if (state.activeTab === "visits") renderVisitsTab();
      })
      .catch(() => {
        state.visitsFeed = [];
        state.visitsLoading = false;
        if (state.activeTab === "visits") renderVisitsTab();
      });
  }

  function renderVisitsTab() {
    if (!state.visitsFeed) {
      ensureVisitsFeedLoaded();
      els.content.innerHTML = `<div class="tz-empty">${esc(t("visitsLoading"))}</div>`;
      return;
    }

    const cid = state.data?.talent?.channel_id || "";
    const chNames = state.visitsChannelNames || {};
    const incoming = [];
    const outgoing = [];
    for (const v of state.visitsFeed) {
      const msgs = Array.isArray(v.m) ? v.m : [];
      const hcid = v.hcid || "";
      const hc = v.hc || chNames[hcid] || "";
      for (const row of msgs) {
        const [sec, acid, rawAname, zh, orig] = row;
        const aname = chNames[acid] || String(rawAname || "").replace(/^@/, "").trim();
        const entry = {
          v: v.v,
          d: v.d || "",
          t: v.t || "",
          hcid,
          hc,
          sec: Number(sec) || 0,
          acid: acid || "",
          aname,
          zh: zh || "",
          orig: orig || "",
        };
        if (hcid === cid) {
          incoming.push(entry);
        } else if (acid === cid) {
          outgoing.push(entry);
        }
      }
    }

    const activePool = state.visitsDirection === "outgoing" ? outgoing : incoming;

    // Count messages by counterpart member for quick filter pills
    const counterCounts = new Map();
    for (const item of activePool) {
      const key = state.visitsDirection === "outgoing" ? item.hc || item.hcid : item.aname || item.acid;
      if (!key) continue;
      counterCounts.set(key, (counterCounts.get(key) || 0) + 1);
    }
    const topCounters = [...counterCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12);

    const filtered =
      state.visitsMember === "all"
        ? activePool
        : activePool.filter((item) => {
            const key = state.visitsDirection === "outgoing" ? item.hc || item.hcid : item.aname || item.acid;
            return key === state.visitsMember;
          });

    const visible = filtered.slice(0, state.visitsLimit);
    const uniqueVids = new Set(activePool.map((x) => x.v)).size;

    const renderVisitCard = (item) => {
      const href = buildVisitViewerHref(item.v, item.d, item.sec);
      const who =
        state.visitsDirection === "outgoing"
          ? t("visitsToChannel", { ch: item.hc || t("visitsOtherChannel") })
          : item.aname || t("visitsMemberFallback");
      const preferOrig = i18n.getLang() === "ja";
      const mainText = preferOrig ? item.orig || item.zh : item.zh || item.orig;
      const subText = preferOrig ? (item.zh && item.orig && item.zh !== item.orig ? item.zh : "") : (item.orig && item.zh && item.orig !== item.zh ? item.orig : "");
      return `
        <a class="tz-visit-card" href="${esc(href)}">
          <div class="tz-visit-meta">
            <span class="tz-visit-time">${esc(formatVisitTime(item.sec))}</span>
            <span class="tz-visit-who">${esc(who)}</span>
            ${item.d ? `<span class="tz-visit-date">${esc(item.d)}</span>` : ""}
          </div>
          <div class="tz-visit-zh">${renderVisitTextHtml(mainText)}</div>
          ${subText ? `<div class="tz-visit-orig">${renderVisitTextHtml(subText)}</div>` : ""}
          ${item.t ? `<div class="tz-visit-stream">${esc(item.t)}</div>` : ""}
        </a>
      `;
    };

    els.content.innerHTML = `
      <div class="tz-visits-head">
        <div class="tz-visits-dirs" role="group" aria-label="${esc(t("visitsDirAria"))}">
          <button type="button" class="tz-chip ${state.visitsDirection === "incoming" ? "active" : ""}" data-visits-dir="incoming">${esc(t("visitsIncomingTab", { n: incoming.length }))}</button>
          <button type="button" class="tz-chip ${state.visitsDirection === "outgoing" ? "active" : ""}" data-visits-dir="outgoing">${esc(t("visitsOutgoingTab", { n: outgoing.length }))}</button>
        </div>
        <p class="tz-visits-summary">${esc(
          state.visitsDirection === "incoming"
            ? t("visitsIncomingSummary", { n: incoming.length, vids: uniqueVids })
            : outgoing.length
              ? t("visitsOutgoingSummary", { n: outgoing.length, vids: uniqueVids })
              : t("visitsOutgoingPending")
        )}</p>
        ${
          topCounters.length > 1
            ? `<div class="tz-visits-members" role="group" aria-label="${esc(t("visitsFilterAria"))}">
                <button type="button" class="tz-chip ${state.visitsMember === "all" ? "active" : ""}" data-visits-member="all">${esc(t("visitsAllFilter", { n: activePool.length }))}</button>
                ${topCounters
                  .map(
                    ([name, cnt]) =>
                      `<button type="button" class="tz-chip ${state.visitsMember === name ? "active" : ""}" data-visits-member="${esc(name)}">${esc(name)} (${cnt})</button>`
                  )
                  .join("")}
              </div>`
            : ""
        }
      </div>
      ${
        visible.length
          ? `<div class="tz-visits-grid" id="tzVisitsGrid">${visible.map(renderVisitCard).join("")}</div>`
          : `<div class="tz-empty">${esc(
              state.visitsDirection === "outgoing"
                ? t("visitsOutgoingEmpty")
                : t("visitsFilterEmpty")
            )}</div>`
      }
      ${
        filtered.length > visible.length
          ? `<div class="tz-load-more tz-infinite-sentinel" id="tzInfiniteSentinel" aria-hidden="true"></div>`
          : ""
      }
    `;

    attachInfiniteScroll({
      container: document.getElementById("tzVisitsGrid"),
      sentinel: document.getElementById("tzInfiniteSentinel"),
      items: filtered,
      initialCount: visible.length,
      step: 40,
      renderItem: renderVisitCard,
      onLimitChange: (n) => {
        state.visitsLimit = n;
      },
    });
  }

  function renderVoicesTab() {
    const packs = (state.data && state.data.voice_packs) || [];
    const credit = state.data && state.data.voice_packs_credit;
    const lang = i18n.getLang();

    const countByKind = {
      all: packs.length,
      asmr: packs.filter((p) => p.kind === "asmr").length,
      milestone: packs.filter((p) => p.kind === "milestone").length,
      situation: packs.filter((p) => p.kind === "situation").length,
    };

    const filtered =
      state.voiceFilter === "all"
        ? packs
        : packs.filter((p) => p.kind === state.voiceFilter);

    const kindLabel = (k) => {
      if (k === "asmr") return t("voiceAsmr");
      if (k === "milestone") return t("voiceMilestone");
      return t("voiceSituation");
    };

    const creditHtml = credit
      ? (() => {
          const handleClean = String(credit.handle || "").replace(/^@/, "");
          const profileUrl = credit.profile_url || (handleClean ? `https://x.com/${encodeURIComponent(handleClean)}` : credit.url);
          return `<div class="tz-voice-credit">
            <span>${esc(t("voiceCreditPrefix"))}</span>
            <a class="tz-voice-credit-link" href="${esc(profileUrl)}" target="_blank" rel="noopener noreferrer">${esc(credit.handle || credit.name)}</a>
            <span class="tz-voice-credit-sep" aria-hidden="true">·</span>
            <a class="tz-voice-credit-link" href="${esc(credit.url)}" target="_blank" rel="noopener noreferrer">${esc(t("voiceSourcePost"))}</a>
            ${credit.updated_at ? `<span class="tz-voice-credit-sep" aria-hidden="true">·</span><span class="tz-voice-credit-date">${esc(credit.updated_at)}</span>` : ""}
          </div>`;
        })()
      : "";

    els.status.textContent = "";
    els.content.innerHTML = `
      <section class="tz-section">
        <div class="tz-section-head tz-voice-head">
          <h2>${esc(t("secVoicePacks", { n: filtered.length }))}</h2>
          ${creditHtml}
        </div>
        <div class="tz-filter-row tz-mb-16">
          ${[
            ["all", t("voiceAll")],
            ["asmr", t("voiceAsmr")],
            ["milestone", t("voiceMilestone")],
            ["situation", t("voiceSituation")],
          ]
            .map(
              ([k, label]) =>
                `<button type="button" class="tz-chip${state.voiceFilter === k ? " active" : ""}" data-voice-filter="${k}">${esc(label)} <span class="tz-chip-count">${countByKind[k]}</span></button>`
            )
            .join("")}
        </div>
        <div class="tz-voice-grid">
          ${filtered
            .map((p) => {
              const mainTitle =
                (lang === "ja" ? p.title : lang === "en" ? p.title_en : p.title_zh) || p.title;
              const origTitle = lang !== "ja" && mainTitle !== p.title ? p.title : "";
              const note = (lang === "ja" ? p.note_ja : lang === "en" ? p.note_en : p.note_zh) || p.note_zh || "";
              return `
                <a class="tz-voice-card" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">
                  <div class="tz-voice-card-top">
                    <span class="tz-voice-badge is-${esc(p.kind || "situation")}">${esc(kindLabel(p.kind))}</span>
                    <span class="tz-voice-cta">${esc(t("voiceShopBtn"))}</span>
                  </div>
                  <h3 class="tz-voice-title">${esc(mainTitle)}</h3>
                  ${origTitle ? `<p class="tz-voice-orig">${esc(origTitle)}</p>` : ""}
                  ${note ? `<p class="tz-voice-note">${esc(note)}</p>` : ""}
                </a>
              `;
            })
            .join("")}
        </div>
      </section>
    `;
  }

  // ============================================================================
  // Chronicle ("大事記") Tab — 52-Week Annual Heatmap + Coordinate Beacon + Timeline
  // ============================================================================
  const CHR_DAY_MS = 86400000;

  function syncChronicleToolbarStickyTop() {
    const subbar = document.querySelector(".tz-subbar");
    const toolbar = els.content && els.content.querySelector(".tz-chr-toolbar");
    if (!subbar || !toolbar) return;
    const subStyle = window.getComputedStyle(subbar);
    const subTop = parseFloat(subStyle.top) || 58;
    toolbar.style.top = `${Math.round(subTop + subbar.offsetHeight + 4)}px`;
  }

  window.addEventListener("resize", syncChronicleToolbarStickyTop, { passive: true });
  const CHR_ORIGIN_DAY = Math.round(Date.parse("2018-03-09T00:00:00Z") / CHR_DAY_MS);

  const ROBOCO_SUBS_CURVE = [
    ["2018-03-09", 0],
    ["2018-05-07", 20000],
    ["2019-06-02", 100000],
    ["2020-08-22", 300000],
    ["2021-03-20", 580000],
    ["2022-05-02", 780000],
    ["2023-05-23", 930000],
    ["2024-04-12", 1000000],
    ["2025-11-02", 1110000],
    ["2026-10-10", 1200000],
    ["2026-12-25", 1210000],
  ];

  // Trilingual milestone descriptions for flagship chronicle moments
  const CURATED_NOTES_I18N = {
    "s9x-a0yB-2g": {
      ja: "初の全身3D立ち雑談生放送『ロボ子、ついに立ってしゃべる』。",
      en: "First full-3D standing talk livestream: “Roboco Finally Stands and Talks.”",
    },
    "gGliH-d4D44": {
      ja: "チャンネル登録者2万人突破記念、春夜の全身3Dお花見感謝配信。",
      en: "Celebrating 20,000 subscribers beneath glowing 3D cherry blossoms.",
    },
    "UXuMSLOUhgs": {
      ja: "初のソロオリジナル楽曲『FICTION』MV公開。透明感とエレクトロが融合した原点。",
      en: "Debut solo original song “FICTION” MV—airy vocals woven into cool electronic beats.",
    },
    "B8y4N63ab8I": {
      ja: "チャンネル登録者10万人銀盾突破を記念した全身3D配信。",
      en: "Full-3D celebration stream marking 100,000 subscribers and her Silver Play Button.",
    },
    "Eck6xeVUp78": {
      ja: "登録者30万人突破記念・初の全身3Dソロアイドルライブ開催。",
      en: "300,000-subscriber celebration & her first full-3D solo idol concert.",
    },
    "7xP_6f3v49Q": {
      ja: "活動3周年記念・全編バラード限定の3Dライブ『Robot Memory』。",
      en: "3rd Anniversary all-ballad 3D concert “Robot Memory”.",
    },
    "5A_RqpENxvg": {
      ja: "切なく優しい歌声が響くバラードオリジナル曲『コトノハ』MV。",
      en: "Heartfelt ballad original song “Kotonoha” MV.",
    },
    "W2ynaIXlGb8": {
      ja: "チヂミ料理オフコラボにて誕生した伝説のPON名場面「ネギとニラ事件」。",
      en: "Legendary pancake off-collab comedy moment: “Green Onion vs. Garlic Chives”.",
    },
    "7v-5bEx1oNM": {
      ja: "新機材歌枠の開幕、髪の毛が丸ごと消えたまま登場した伝説の「はげーぼー」放送事故。",
      en: "Legendary broadcast PON where she slid onto her karaoke stream completely bald beneath floating cat ears.",
    },
    "h514IzBDefM": {
      ja: "誕生日3Dライブとともに公開された代表オリジナル曲『glory days』MV。",
      en: "Signature original anthem “glory days” MV released alongside her birthday 3D Live.",
    },
    "Ju5HSXJcN-0": {
      ja: "6年間の軌跡が結実し、ろぼさーと共に登録者100万人金盾を迎えた歴史的歌枠。",
      en: "Historic endurance karaoke stream crossing 1,000,000 subscribers alongside her fans.",
    },
    "b2gMqYqyBbE": {
      ja: "フルアニメーション映像で描かれるオリジナル楽曲『with∅』MV。",
      en: "Full-animation original music video “with∅”.",
    },
    "Q4CnanSxtLY": {
      ja: "深夜の定例縦型歌枠『Midnight RBmelody #8』——艶やかな低音ボーカルが初見リスナーを魅了。",
      en: "Late-night vertical karaoke “Midnight RBmelody #8” showcasing her captivating low register.",
    },
    "9uv6ihLUXtQ": {
      ja: "深海3Dライブにて待望の1stソロアルバム『Jewel Memory』（新曲3曲を含む全10曲）と新曲『現世アリス』を発表。",
      en: "Deep-sea 3D Live unveiling her 1st solo album “Jewel Memory” (10 tracks including 3 new songs) & “Utsushiyo Alice”.",
    },
    "_buc53b7gs8": {
      ja: "1stアルバム『Jewel Memory』収録のリード新曲『現世アリス』MV。",
      en: "Lead new track “Utsushiyo Alice” MV from her 1st solo album “Jewel Memory”.",
    },
    "L3u53Hflr_k": {
      ja: "活動8年半の時を越えて実現した、ホロライブ0期生初のLive2D「新人初配信」。",
      en: "Eight and a half years after launch—hololive Gen 0's miraculous first-ever Live2D “rookie debut stream”.",
    },
    "jCy5SoVLZqo": {
      ja: "Live2Dお披露目翌日の耐久歌枠にてチャンネル登録者120万人を達成。",
      en: "Endurance karaoke stream surpassing 1,200,000 subscribers the day after her Live2D debut.",
    },
    "uUckK82qZkM": {
      ja: "『hololive Dreams』最新オリジナル楽曲『微熱 (slight fever)』Official Music Video。",
      en: "“hololive Dreams” latest original song “slight fever (微熱)” Official Music Video.",
    },
  };

  function parseChrDay(iso) {
    const clean = String(iso || "").slice(0, 10).replace(/\./g, "-");
    const ms = Date.parse(`${clean}T00:00:00Z`);
    return Number.isFinite(ms) ? Math.round(ms / CHR_DAY_MS) : CHR_ORIGIN_DAY;
  }

  function formatChrDotDate(dayInt) {
    return new Date(Math.round(dayInt) * CHR_DAY_MS).toISOString().slice(0, 10).replace(/-/g, ".");
  }

  function estimateRobocoSubs(iso) {
    const d = parseChrDay(iso);
    const firstD = parseChrDay(ROBOCO_SUBS_CURVE[0][0]);
    if (d <= firstD) return 0;
    for (let i = 1; i < ROBOCO_SUBS_CURVE.length; i++) {
      const d0 = parseChrDay(ROBOCO_SUBS_CURVE[i - 1][0]);
      const d1 = parseChrDay(ROBOCO_SUBS_CURVE[i][0]);
      if (d <= d1) {
        const v0 = ROBOCO_SUBS_CURVE[i - 1][1];
        const v1 = ROBOCO_SUBS_CURVE[i][1];
        const k = (d - d0) / Math.max(1, d1 - d0);
        return Math.round(v0 + (v1 - v0) * k);
      }
    }
    return 1210000;
  }

  function formatWeekdayLabel(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
    if (!m) return "";
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    const idx = dt.getDay();
    const lang = i18n.getLang();
    if (lang === "ja") return ["(日)", "(月)", "(火)", "(水)", "(木)", "(金)", "(土)"][idx];
    if (lang === "en") return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][idx];
    return ["週日", "週一", "週二", "週三", "週四", "週五", "週六"][idx];
  }

  function monthLabel(m) {
    const lang = i18n.getLang();
    if (lang === "en") {
      return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1];
    }
    return `${m}月`;
  }

  function ensureChronicleIndex() {
    if (state.chrIndexBuilt || !state.data) return;
    state.chrIndexBuilt = true;

    const entries = [];
    const dateMap = {};
    const seenIds = new Set();

    const bumpDate = (dt, special, title) => {
      if (!dt) return;
      if (!dateMap[dt]) dateMap[dt] = { count: 0, special: false, titles: [] };
      dateMap[dt].count += 1;
      if (special) dateMap[dt].special = true;
      if (title && dateMap[dt].titles.length < 2) dateMap[dt].titles.push(title);
    };

    const tlMilestones = new Set();
    (state.data.timeline || []).forEach((yObj) => {
      (yObj.milestones || []).forEach((ms) => {
        if (ms.id) tlMilestones.add(ms.id);
      });
    });
    const featSet = new Set(state.data.featured_vod_ids || []);
    Object.keys(CURATED_NOTES_I18N).forEach((id) => tlMilestones.add(id));

    (state.data.vods || []).forEach((v) => {
      const dt = String(v.date || "").slice(0, 10);
      const yr = dt.slice(0, 4);
      if (!yr || yr.length !== 4) return;
      seenIds.add(v.id);
      const tags = v.sub_tags || [];
      const is3d = tags.some((tg) => tg.includes("3D LIVE"));
      const isOutfit = tags.some((tg) => tg.includes("新衣裝"));
      const isAnniv = tags.some((tg) => tg.includes("生日／週年"));
      const isMs = Boolean(v.is_milestone) || tlMilestones.has(v.id) || featSet.has(v.id);
      const isCurated = isMs || v.category === "event" || is3d || isOutfit || isAnniv;
      const stampKey = is3d
        ? "chrStamp3dLive"
        : isOutfit
        ? "chrStampOutfit"
        : isMs
        ? "chrStampMilestone"
        : "chrStampEvent";
      bumpDate(dt, isCurated, v.title);
      entries.push({
        uid: `v-${v.id}`,
        id: v.id,
        kind: "vod",
        date: dt,
        year: yr,
        mmdd: dt.slice(5).replace("-", "."),
        title: v.title || "",
        duration: Number(v.duration || 0),
        hasZh: Boolean(v.has_zh_sub && !v.embed_blocked),
        category: v.category || "game",
        isCurated,
        stampKey,
        summaryZh: v.summary_zh || "",
        tracksCount: Array.isArray(v.tracks) ? v.tracks.length : 0,
      });
    });

    (state.data.music_videos || []).forEach((m) => {
      const dt = String(m.date || "").slice(0, 10);
      const yr = dt.slice(0, 4);
      if (!yr || yr.length !== 4 || seenIds.has(m.id)) return;
      seenIds.add(m.id);
      bumpDate(dt, true, m.title);
      entries.push({
        uid: `m-${m.id}`,
        id: m.id,
        kind: "mv",
        date: dt,
        year: yr,
        mmdd: dt.slice(5).replace("-", "."),
        title: m.title || "",
        duration: Number(m.duration || 0),
        hasZh: Boolean(m.has_zh_sub),
        category: "singing",
        isCurated: true,
        stampKey: m.kind === "original" ? "chrStampOrigMv" : "chrStampCoverMv",
        summaryZh: m.summary_zh || "",
        tracksCount: 0,
      });
    });

    // Ensure 『微熱』 Official MV (uUckK82qZkM) is indexed in Chronicle if not yet in music_videos
    if (state.data.talent?.slug === "roboco" && !seenIds.has("uUckK82qZkM")) {
      seenIds.add("uUckK82qZkM");
      bumpDate("2026-11-13", true, "【ホロドリ】『微熱』ロボ子さん (Official Music Video)");
      entries.push({
        uid: "m-uUckK82qZkM",
        id: "uUckK82qZkM",
        kind: "mv",
        date: "2026-11-13",
        year: "2026",
        mmdd: "11.13",
        title: "【ホロドリ】『微熱』ロボ子さん (Official Music Video)",
        duration: 130,
        hasZh: false,
        category: "singing",
        isCurated: true,
        stampKey: "chrStampOrigMv",
        summaryZh: "《hololive Dreams》最新個人原創曲《微熱 (slight fever)》官方 MV 公開。",
        tracksCount: 0,
      });
    }

    // Annual March 9 Debut & Anniversary Ceremony Anchors (2018–2026)
    if (state.data.talent?.slug === "roboco") {
      for (let y = 2018; y <= 2026; y++) {
        const dt = `${y}-03-09`;
        const anniv = y - 2018;
        bumpDate(dt, true, "03.09");
        entries.push({
          uid: `c-${y}`,
          id: "",
          kind: "ceremony",
          anniv,
          date: dt,
          year: String(y),
          mmdd: "03.09",
          title: "",
          duration: 0,
          hasZh: false,
          category: "event",
          isCurated: true,
          stampKey: anniv === 0 ? "chrStampDebut" : "chrStampAnniv",
          summaryZh: "",
          tracksCount: 0,
        });
      }
    }

    state.chrEntries = entries;
    for (const entry of entries) {
      if (!entry.isCurated) continue;
      state.chrCuratedTotal++;
      state.chrCuratedMonths.add(entry.date.slice(0, 7));
    }
    state.chrDateMap = dateMap;

    const latestDate = (state.data.vods && state.data.vods[0] && state.data.vods[0].date) || "2026-12-24";
    state.chrBeaconCurDay = parseChrDay(latestDate);
    state.chrBeaconDstDay = state.chrBeaconCurDay;
    state.chrHmYear = latestDate.slice(0, 4) || "2026";
  }

  function localizedChrSummary(item) {
    const lang = i18n.getLang();
    if (item.kind === "ceremony") {
      return item.anniv === 0 ? t("chrCeremonyDebutDesc") : t("chrCeremonyAnnivDesc", { n: item.anniv });
    }
    const custom = item.id && CURATED_NOTES_I18N[item.id];
    if (lang !== "zh" && custom && custom[lang]) return custom[lang];
    if (lang === "zh") return item.summaryZh || "";
    return "";
  }

  function updateBeaconDom(dayVal) {
    const elDate = document.getElementById("tzChrBeaconDate");
    const elSubs = document.getElementById("tzChrBeaconSubs");
    const elDay = document.getElementById("tzChrBeaconDay");
    if (!elDate || !elSubs || !elDay) return;
    const dotDate = formatChrDotDate(dayVal);
    const iso = dotDate.replace(/\./g, "-");
    const subs = estimateRobocoSubs(iso);
    const relDays = Math.max(0, Math.round(dayVal - CHR_ORIGIN_DAY));
    elDate.textContent = dotDate;
    elSubs.textContent = t("chrBeaconSubs", { n: subs.toLocaleString("en-US") });
    elDay.textContent = t("chrBeaconDay", { n: relDays.toLocaleString("en-US") });
  }

  function rollChronicleBeaconTo(iso) {
    if (!iso) return;
    state.chrBeaconDstDay = parseChrDay(iso);
    if (state.chrBeaconRaf) return;
    const step = () => {
      const diff = state.chrBeaconDstDay - state.chrBeaconCurDay;
      if (Math.abs(diff) < 0.75) {
        state.chrBeaconCurDay = state.chrBeaconDstDay;
        state.chrBeaconRaf = 0;
      } else {
        state.chrBeaconCurDay += diff * 0.24;
        state.chrBeaconRaf = requestAnimationFrame(step);
      }
      updateBeaconDom(state.chrBeaconCurDay);
    };
    state.chrBeaconRaf = requestAnimationFrame(step);
  }

  const rowsByChronicle = new WeakMap();

  function firstChronicleRow(rows, threshold) {
    // Year sections stack vertically. Read live bounds so expanding a row needs no invalidation.
    let lo = 0, hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (rows[mid].getBoundingClientRect().bottom < threshold) lo = mid + 1;
      else hi = mid;
    }
    return rows[lo];
  }

  window.addEventListener(
    "scroll",
    () => {
      if (state.activeTab !== "chronicle" || state.query.trim()) return;
      const root = els.content.firstElementChild;
      if (!root) return;
      let rows = rowsByChronicle.get(root);
      if (!rows) {
        rows = els.content.querySelectorAll("[data-tl-dt]");
        rowsByChronicle.set(root, rows);
      }
      const row = firstChronicleRow(rows, 175);
      if (row) rollChronicleBeaconTo(row.dataset.tlDt);
    },
    { passive: true }
  );

  function chronicleGroups(mode, sort) {
    const key = mode + "/" + sort;
    if (state.chrGroups.has(key)) return state.chrGroups.get(key);
    const byYear = Object.create(null);
    for (const entry of state.chrEntries) {
      if (mode === "curated" && !entry.isCurated) continue;
      (byYear[entry.year] ||= []).push(entry);
    }
    // Sort each direction independently to preserve input order for same-day entries.
    for (const rows of Object.values(byYear)) {
      rows.sort((a, b) => sort === "desc" ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date));
    }
    state.chrGroups.set(key, byYear);
    return byYear;
  }

  let lastHeatmap;
  function chronicleHeatmap(hmYearNum, lang) {
    if (lastHeatmap && lastHeatmap.year === hmYearNum && lastHeatmap.lang === lang
        && lastHeatmap.dates === state.chrDateMap) return lastHeatmap;
    const jan1 = new Date(hmYearNum, 0, 1);
    const gridStart = new Date(hmYearNum, 0, 1 - ((jan1.getDay() + 6) % 7));
    const monthCols = {};
    const sqHtml = [];
    let activeDays = 0;
    let annualTotalEntries = 0;

    for (let w = 0; w < 53; w++) {
      for (let d = 0; d < 7; d++) {
        const cur = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + w * 7 + d);
        const cy = cur.getFullYear();
        const cm = cur.getMonth() + 1;
        const cd = cur.getDate();
        const iso = `${cy}-${String(cm).padStart(2, "0")}-${String(cd).padStart(2, "0")}`;
        if (cy === hmYearNum && cd === 1 && !monthCols[cm]) monthCols[cm] = w + 1;
        if (cy !== hmYearNum) {
          sqHtml.push('<span class="tz-hm-sq is-out" aria-hidden="true"></span>');
          continue;
        }
        const rec = state.chrDateMap[iso];
        const cnt = rec ? rec.count : 0;
        if (cnt > 0) {
          activeDays += 1;
          annualTotalEntries += cnt;
        }
        const lv = cnt === 0 ? "" : cnt === 1 ? " lv-1" : cnt === 2 ? " lv-2" : cnt === 3 ? " lv-3" : " lv-4";
        const sp = rec && rec.special ? " is-special" : "";
        const hasCls = cnt > 0 ? " has-data" : "";
        const label = cnt > 0
          ? `${t("chrHeatmapCellCount", { date: iso, n: cnt })}${rec.titles.length ? " — " + rec.titles[0] : ""}`
          : t("chrHeatmapCellEmpty", { date: iso });
        sqHtml.push(
          `<button type="button" class="tz-hm-sq${lv}${sp}${hasCls}" data-chr-date="${iso}" data-chr-tip="${esc(label)}" aria-label="${esc(label)}"></button>`
        );
      }
    }

    const monthBtnsHtml = [];
    for (let m = 1; m <= 12; m++) {
      const col = monthCols[m] || (m * 4 - 3);
      const ym = `${hmYearNum}-${String(m).padStart(2, "0")}`;
      monthBtnsHtml.push(
        `<button type="button" class="tz-hm-m-btn" data-hm-col="${col}" data-chr-month="${ym}">${esc(monthLabel(m))}</button>`
      );
    }

    lastHeatmap = {
      year: hmYearNum, lang, dates: state.chrDateMap, activeDays, annualTotalEntries,
      months: monthBtnsHtml.join(""), cells: sqHtml.join(""),
    };
    return lastHeatmap;
  }

  function renderChronicleTab() {
    ensureChronicleIndex();
    const years = ["2026", "2025", "2024", "2023", "2022", "2021", "2020", "2019", "2018"];
    const hmYearNum = Number(state.chrHmYear) || 2026;
    const lang = i18n.getLang();
    const wLabels = lang === "en"
      ? ["Mon", "", "Wed", "", "Fri", "", ""]
      : lang === "ja"
      ? ["月", "", "水", "", "金", "", ""]
      : ["一", "", "三", "", "五", "", ""];

    const { activeDays, annualTotalEntries, months, cells } = chronicleHeatmap(hmYearNum, lang);
    const curatedTotal = state.chrCuratedTotal;
    const fullTotal = state.chrEntries.length;
    const byYear = chronicleGroups(state.chrMode, state.chrSort);
    const orderedYears = (state.chrSort === "desc" ? years : [...years].reverse()).filter(
      (y) => byYear[y] && byYear[y].length
    );

    const chaptersHtml = orderedYears
      .map((y) => {
        const arr = byYear[y];
        const lim = state.chrMode === "curated" ? 999 : (state.chrLimitByYear[y] || 40);
        const rowsHtml = arr
          .slice(0, lim)
          .map((it) => {
            const spotCls = state.chrSpotlitDate && state.chrSpotlitDate === it.date ? " is-spotlit" : "";
            const wday = formatWeekdayLabel(it.date);
            const stampTxt = it.stampKey === "chrStampAnniv" ? t("chrStampAnniv", { n: it.anniv }) : t(it.stampKey);
            const summary = localizedChrSummary(it);
            const dtNodeHtml = `
              <div class="tz-tl-dt-col">
                <strong>${esc(it.mmdd)}</strong>
                ${wday ? `<span class="tz-tl-wday">${esc(wday)}</span>` : ""}
              </div>
              <div class="tz-tl-node-col"><span class="tz-tl-node"></span></div>
            `;

            if (it.isCurated) {
              if (it.kind === "ceremony") {
                const cerTitle = it.anniv === 0 ? t("chrCeremonyDebutTitle") : t("chrCeremonyAnnivTitle", { n: it.anniv });
                return `
                  <article class="tz-tl-row is-feat${spotCls}" data-tl-dt="${esc(it.date)}">
                    ${dtNodeHtml}
                    <div class="tz-tl-feat-card is-ceremony">
                      <div class="tz-tl-body">
                        <div>
                          <div class="tz-tl-badges"><span class="tz-tl-stamp">${esc(stampTxt)}</span></div>
                          <h4 class="tz-tl-title">${esc(cerTitle)}</h4>
                          ${summary ? `<p class="tz-tl-summary">${esc(summary)}</p>` : ""}
                        </div>
                      </div>
                    </div>
                  </article>
                `;
              }

              const dur = formatDuration(it.duration);
              const mediaMeta = `${stampTxt} · ${it.date}`;
              return `
                <article class="tz-tl-row is-feat${spotCls}" data-tl-dt="${esc(it.date)}">
                  ${dtNodeHtml}
                  <div class="tz-tl-feat-card">
                    <a class="tz-tl-media" href="${ytUrl(it.id)}" data-open-media="${esc(it.id)}" data-media-title="${esc(it.title)}" data-media-meta="${esc(mediaMeta)}" ${it.kind === "vod" ? 'data-media-vod="1"' : ""}>
                      <img src="${thumbUrl(it.id)}" alt="${esc(it.title)}" loading="lazy">
                      ${dur ? `<span class="tz-badge-br">${dur}</span>` : ""}
                    </a>
                    <div class="tz-tl-body">
                      <div>
                        <div class="tz-tl-badges">
                          <span class="tz-tl-stamp">${esc(stampTxt)}</span>
                          ${it.hasZh ? `<span class="tz-tl-zh-pill">${esc(t("chrZhSubPill"))}</span>` : ""}
                          ${it.tracksCount ? `<span class="tz-tag">${esc(t("chrTracksBadge", { n: it.tracksCount }))}</span>` : ""}
                        </div>
                        <h4 class="tz-tl-title">${esc(it.title)}</h4>
                        ${summary ? `<p class="tz-tl-summary">${esc(summary)}</p>` : ""}
                      </div>
                      <div class="tz-tl-actions">
                        <button type="button" class="tz-btn tz-btn-ghost" data-open-media="${esc(it.id)}" data-media-title="${esc(it.title)}" data-media-meta="${esc(mediaMeta)}" ${it.kind === "vod" ? 'data-media-vod="1"' : ""}>${esc(t("chrPreviewBtn"))}</button>
                        ${it.kind === "vod" ? `<a class="tz-link-btn" href="${viewerUrl(it.id)}">${esc(t("zhVodShort"))} →</a>` : `<a class="tz-link-btn" href="${ytUrl(it.id)}" target="_blank" rel="noopener noreferrer">${esc(t("openYoutube"))}</a>`}
                      </div>
                    </div>
                  </div>
                </article>
              `;
            }

            const isOpen = state.chrOpenLedger.has(it.uid);
            const dur = formatDuration(it.duration);
            return `
              <article class="tz-tl-row${spotCls}" data-tl-dt="${esc(it.date)}">
                ${dtNodeHtml}
                <div class="tz-tl-ledger" data-toggle-ledger="${esc(it.uid)}">
                  <div class="tz-tl-ledger-top">
                    <span class="tz-tl-ledger-ttl">${esc(it.title)}</span>
                    <span class="tz-tl-ledger-meta">
                      ${it.tracksCount ? `<span>${esc(t("chrTracksBadge", { n: it.tracksCount }))}</span>` : ""}
                      ${it.hasZh ? `<span class="tz-tl-zh-pill">${esc(t("chrZhSubPill"))}</span>` : ""}
                      ${dur ? `<span>${dur}</span>` : ""}
                    </span>
                  </div>
                  ${
                    isOpen
                      ? `<div class="tz-tl-ledger-detail">
                          <span>${esc(summary || categoryLabel(it.category))}</span>
                          <div class="tz-inline-actions">
                            <button type="button" class="tz-btn tz-btn-ghost" data-open-media="${esc(it.id)}" data-media-title="${esc(it.title)}" data-media-meta="${esc(it.date)}" data-media-vod="1">${esc(t("chrPreviewBtn"))}</button>
                            <a class="tz-link-btn" href="${viewerUrl(it.id)}">${esc(t("zhVodShort"))} →</a>
                          </div>
                        </div>`
                      : ""
                  }
                </div>
              </article>
            `;
          })
          .join("");

        return `
          <section class="tz-chr-year-sec" id="tz-chr-year-${y}">
            <div class="tz-chr-year-head">
              <h3>${esc(t("chrYearHeading", { y }))}</h3>
              <span class="tz-chr-year-count">${esc(t("chrYearMeta", { n: arr.length }))}</span>
            </div>
            <div class="tz-plumb-wrap">${rowsHtml}</div>
            ${
              arr.length > lim
                ? `<div class="tz-chr-more-wrap">
                    <button type="button" class="tz-btn tz-btn-ghost" data-chr-more-year="${y}">
                      ${esc(t("chrMoreYear", { y, cur: lim, total: arr.length }))}
                    </button>
                  </div>`
                : ""
            }
          </section>
        `;
      })
      .join("");

    const initDotDate = formatChrDotDate(state.chrBeaconCurDay);
    const initSubs = estimateRobocoSubs(initDotDate.replace(/\./g, "-"));
    const initRelDays = Math.max(0, Math.round(state.chrBeaconCurDay - CHR_ORIGIN_DAY));

    els.status.textContent = "";
    els.content.innerHTML = `
      <section class="tz-chr-matrix" aria-label="${esc(t("chrHeatmapTitle"))}">
        <div class="tz-chr-matrix-top">
          <div class="tz-chr-matrix-title-group">
            <h2>${esc(t("chrHeatmapTitle"))}</h2>
            <span class="tz-chr-matrix-stats">${esc(t("chrHeatmapStats", { year: state.chrHmYear, days: activeDays, count: annualTotalEntries }))}</span>
          </div>
          <div class="tz-chr-year-pills">
            ${years
              .map(
                (y) =>
                  `<button type="button" class="tz-chr-yr-chip${state.chrHmYear === y ? " active" : ""}" data-chr-hm-year="${y}">${y}</button>`
              )
              .join("")}
          </div>
        </div>
        <div class="tz-hm-scroll">
          <div class="tz-hm-inner">
            <div class="tz-hm-months">${months}</div>
            <div class="tz-hm-grid-wrap">
              <div class="tz-hm-w-lbls" aria-hidden="true">
                ${wLabels.map((w) => `<span>${esc(w)}</span>`).join("")}
              </div>
              <div class="tz-hm-grid">${cells}</div>
            </div>
          </div>
        </div>
        <div class="tz-hm-foot">
          <span class="tz-hm-hover-readout" id="tzHmHoverReadout">${esc(t("chrHeatmapHintDefault"))}</span>
          <span class="tz-hm-legend">
            <span>${esc(t("chrLegendLess"))}</span>
            <span class="tz-hm-leg-sq"></span>
            <span class="tz-hm-leg-sq lv-1"></span>
            <span class="tz-hm-leg-sq lv-2"></span>
            <span class="tz-hm-leg-sq lv-4"></span>
            <span>${esc(t("chrLegendMore"))}</span>
            <span class="tz-hm-leg-sq is-special"></span>
            <span>${esc(t("chrLegendMilestone"))}</span>
          </span>
        </div>
      </section>

      <div class="tz-chr-toolbar">
        <div class="tz-chr-mode-group">
          <button type="button" class="tz-chip ${state.chrMode === "curated" ? "active" : ""}" data-chr-mode="curated">${esc(t("chrModeCurated", { n: curatedTotal }))}</button>
          <button type="button" class="tz-chip ${state.chrMode === "full" ? "active" : ""}" data-chr-mode="full">${esc(t("chrModeFull", { n: fullTotal }))}</button>
        </div>
        <div class="tz-coord-beacon" aria-live="off">
          <span class="tz-cb-bracket">[</span>
          <span class="tz-cb-date" id="tzChrBeaconDate">${esc(initDotDate)}</span>
          <span class="tz-cb-bracket">]</span>
          <span class="tz-cb-sep">·</span>
          <span class="tz-cb-subs" id="tzChrBeaconSubs">${esc(t("chrBeaconSubs", { n: initSubs.toLocaleString("en-US") }))}</span>
          <span class="tz-cb-sep">·</span>
          <span class="tz-cb-day" id="tzChrBeaconDay">${esc(t("chrBeaconDay", { n: initRelDays.toLocaleString("en-US") }))}</span>
        </div>
        <div class="tz-inline-actions">
          <button type="button" class="tz-btn tz-btn-ghost" data-chr-toggle-sort="1">
            ${esc(state.chrSort === "desc" ? t("chrSortDesc") : t("chrSortAsc"))}
          </button>
          <button type="button" class="tz-btn tz-btn-ghost" data-replay-intro="1">${esc(t("replayIntroBtn"))}</button>
        </div>
      </div>

      <div class="tz-filter-bar">
        ${orderedYears
          .map(
            (y) =>
              `<button type="button" class="tz-chip" data-chr-scroll-year="${y}">${esc(t("chrYearJump", { y }))}</button>`
          )
          .join("")}
      </div>

      ${chaptersHtml}
    `;

    // CSP-safe gridColumn placement via CSSOM (avoids HTML inline styling)
    els.content.querySelectorAll("[data-hm-col]").forEach((btn) => {
      btn.style.gridColumn = btn.dataset.hmCol;
    });
    syncChronicleToolbarStickyTop();

    const readout = document.getElementById("tzHmHoverReadout");
    if (readout) {
      const grid = els.content.querySelector(".tz-hm-grid");
      if (grid) {
        grid.addEventListener("pointerover", (e) => {
          const sq = e.target.closest("[data-chr-tip]");
          if (sq) readout.textContent = sq.dataset.chrTip;
        });
        grid.addEventListener("pointerleave", () => {
          readout.textContent = t("chrHeatmapHintDefault");
        });
      }
    }
  }

  function renderActiveView() {
    clearInfiniteScroll();
    els.tabs.querySelectorAll(".tz-tab").forEach((btn) => {
      const on = btn.dataset.tab === state.activeTab;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", String(on));
    });

    const hasSearch = Boolean(state.query.trim());
    if (els.recentStrip) {
      els.recentStrip.hidden = hasSearch || state.activeTab === "chronicle";
    }

    if (hasSearch) {
      renderSearchResults(state.query);
      return;
    }

    switch (state.activeTab) {
      case "chronicle":
        renderChronicleTab();
        break;
      case "all":
        renderAllStreamsTab();
        break;
      case "music":
        renderMusicTab();
        break;
      case "games":
        renderGamesTab();
        break;
      case "programs":
        renderProgramsTab();
        break;
      case "nonlive":
        renderNonLiveTab();
        break;
      case "visits":
        renderVisitsTab();
        break;
      case "voices":
        renderVoicesTab();
        break;
      default:
        renderOverview();
        break;
    }
    requestAnimationFrame(syncCarouselArrows);
  }

  function pickRandomVod() {
    if (!state.data || !els.energyModal || !els.energyStage) return;
    const pool = state.data.vods;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (!pick) return;

    const tag = pick.game_id
      ? locGame(pick.game_id, pick.game_name)
      : (pick.sub_tags && pick.sub_tags[0] ? locTag(pick.sub_tags[0]) : categoryLabel(pick.category) || "");
    const dur = formatDuration(pick.duration);

    const lang = i18n.getLang();
    const talent = state.data.talent || {};
    const energyKicker =
      (talent.energy_kicker_i18n && (talent.energy_kicker_i18n[lang] || talent.energy_kicker_i18n.zh)) ||
      t("energyKicker");

    els.energyStage.innerHTML = "";
    const cardHtml = `
      <div class="tz-energy-card">
        <div class="tz-energy-top">
          <span class="tz-energy-kicker">${esc(energyKicker)}</span>
          <button type="button" class="tz-energy-close" data-close-energy="1" aria-label="${esc(t("close"))}">×</button>
        </div>
        <a class="tz-energy-media" href="${viewerUrl(pick.id)}">
          <img src="${thumbUrl(pick.id)}" alt="${esc(pick.title)}">
          ${dur ? `<span class="tz-badge-br">${dur}</span>` : ""}
        </a>
        <div class="tz-energy-body">
          <div class="tz-energy-meta">
            <span>${esc(pick.date)}</span>
            ${tag ? `<span class="tz-tag is-accent">${esc(tag)}</span>` : ""}
          </div>
          <h3>${esc(pick.title)}</h3>
          ${isZh() && pick.summary_zh ? `<p class="tz-energy-summary">${esc(pick.summary_zh)}</p>` : ""}
          <div class="tz-energy-actions">
            <a class="tz-btn tz-btn-primary" href="${viewerUrl(pick.id)}">${esc(t("watchNow"))}</a>
            <button type="button" class="tz-btn tz-btn-ghost" data-reroll-energy="1">${esc(t("rerollEnergy"))}</button>
          </div>
        </div>
      </div>
    `;

    if (!els.energyModal.open) {
      els.energyModal.showModal();
    }
    requestAnimationFrame(() => {
      els.energyStage.innerHTML = cardHtml;
    });
  }

  function scrollToSubbar() {
    const subbar = document.querySelector(".tz-subbar");
    if (!subbar) return;
    const top = subbar.getBoundingClientRect().top + window.scrollY - 62;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  }

  function bindEvents() {
    els.tabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".tz-tab");
      if (!btn) return;
      state.activeTab = btn.dataset.tab;
      if (state.activeTab !== "games") state.selectedGameId = null;
      state.query = "";
      if (els.searchInput) els.searchInput.value = "";
      if (els.searchClear) els.searchClear.hidden = true;
      syncUrl();
      renderActiveView();
      scrollToSubbar();
    });

    if (els.searchInput) {
      els.searchInput.addEventListener("input", (e) => {
        state.query = e.target.value;
        if (els.searchClear) els.searchClear.hidden = !state.query;
        syncUrl();
        renderActiveView();
      });
    }

    if (els.searchClear) {
      els.searchClear.addEventListener("click", () => {
        state.query = "";
        els.searchInput.value = "";
        els.searchClear.hidden = true;
        syncUrl();
        renderActiveView();
        els.searchInput.focus();
      });
    }

    if (els.randomBtn) {
      els.randomBtn.addEventListener("click", pickRandomVod);
    }

    if (els.replayIntroBtn) {
      els.replayIntroBtn.addEventListener("click", () => {
        if (window.RobocoChronicleIntro && typeof window.RobocoChronicleIntro.replay === "function") {
          window.RobocoChronicleIntro.replay();
        }
      });
    }

    if (els.jumpChronicleBtn) {
      els.jumpChronicleBtn.addEventListener("click", () => {
        if (!hasChronicleTab()) return;
        state.activeTab = "chronicle";
        state.selectedGameId = null;
        state.query = "";
        if (els.searchInput) els.searchInput.value = "";
        if (els.searchClear) els.searchClear.hidden = true;
        syncUrl();
        renderActiveView();
        scrollToSubbar();
      });
    }

    if (els.energyModal) {
      els.energyModal.addEventListener("click", (e) => {
        if (e.target === els.energyModal || e.target.closest("[data-close-energy]")) {
          els.energyModal.close();
          return;
        }
        if (e.target.closest("[data-reroll-energy]")) {
          pickRandomVod();
        }
      });
    }

    if (els.recentStrip) {
      els.recentStrip.addEventListener("click", (e) => {
        const jumpBtn = e.target.closest("[data-jump-tab]");
        if (!jumpBtn) return;
        state.activeTab = jumpBtn.dataset.jumpTab;
        state.selectedGameId = null;
        state.query = "";
        if (els.searchInput) els.searchInput.value = "";
        if (els.searchClear) els.searchClear.hidden = true;
        syncUrl();
        renderActiveView();
        scrollToSubbar();
      });
    }

    els.content.addEventListener("click", (e) => {
      const carBtn = e.target.closest("[data-carousel-dir]");
      if (carBtn) {
        const wrap = carBtn.closest(".tz-carousel-wrap");
        const track = wrap && wrap.querySelector(".tz-carousel-track");
        if (track) {
          const dir = Number(carBtn.dataset.carouselDir || 1);
          track.scrollBy({ left: dir * 636, behavior: "smooth" });
        }
        return;
      }

      const jumpBtn = e.target.closest("[data-jump-tab]");
      if (jumpBtn) {
        state.activeTab = jumpBtn.dataset.jumpTab;
        if (jumpBtn.dataset.jumpSub) state.programSub = jumpBtn.dataset.jumpSub;
        state.selectedGameId = null;
        syncUrl();
        renderActiveView();
        scrollToSubbar();
        return;
      }

      const openGame = e.target.closest("[data-open-game]");
      if (openGame) {
        state.activeTab = "games";
        state.selectedGameId = openGame.dataset.openGame;
        state.query = "";
        if (els.searchInput) els.searchInput.value = "";
        if (els.searchClear) els.searchClear.hidden = true;
        syncUrl();
        renderActiveView();
        scrollToSubbar();
        return;
      }

      if (e.target.closest("[data-close-game]")) {
        state.selectedGameId = null;
        syncUrl();
        renderActiveView();
        scrollToSubbar();
        return;
      }

      if (e.target.closest("[data-toggle-series-order]")) {
        state.seriesOrder = state.seriesOrder === "asc" ? "desc" : "asc";
        renderGamesTab();
        return;
      }

      const genreBtn = e.target.closest("[data-game-genre]");
      if (genreBtn) {
        state.gameGenre = genreBtn.dataset.gameGenre;
        renderGamesTab();
        return;
      }

      const voiceFilterBtn = e.target.closest("[data-voice-filter]");
      if (voiceFilterBtn) {
        state.voiceFilter = voiceFilterBtn.dataset.voiceFilter;
        renderVoicesTab();
        return;
      }

      const progSub = e.target.closest("[data-program-sub]");
      if (progSub) {
        state.programSub = progSub.dataset.programSub;
        state.programYear = "all";
        state.programLimit = 36;
        syncUrl();
        renderProgramsTab();
        return;
      }

      const zTag = e.target.closest("[data-zatsudan-tag]");
      if (zTag) {
        state.zatsudanTag = zTag.dataset.zatsudanTag;
        state.programLimit = 36;
        renderProgramsTab();
        return;
      }

      const evTag = e.target.closest("[data-event-tag]");
      if (evTag) {
        state.eventTag = evTag.dataset.eventTag;
        state.programLimit = 36;
        renderProgramsTab();
        return;
      }

      if (e.target.closest("[data-collab-reset]")) {
        state.collabUnit = "all";
        state.collabMember = "all";
        state.programLimit = 36;
        renderProgramsTab();
        return;
      }

      const cUnit = e.target.closest("[data-collab-unit]");
      if (cUnit) {
        state.collabUnit = cUnit.dataset.collabUnit;
        state.collabMember = "all";
        state.programLimit = 36;
        renderProgramsTab();
        return;
      }

      const cMem = e.target.closest("[data-collab-member]");
      if (cMem) {
        state.collabMember = cMem.dataset.collabMember;
        state.collabUnit = "all";
        state.programLimit = 36;
        renderProgramsTab();
        return;
      }

      if (e.target.closest("[data-load-more]")) {
        state.programLimit += 36;
        renderProgramsTab();
        return;
      }

      const allYr = e.target.closest("[data-all-year]");
      if (allYr) {
        state.allYear = allYr.dataset.allYear;
        state.allLimit = 36;
        renderAllStreamsTab();
        return;
      }

      const allCat = e.target.closest("[data-all-cat]");
      if (allCat) {
        state.allCategory = allCat.dataset.allCat;
        state.allLimit = 36;
        renderAllStreamsTab();
        return;
      }

      if (e.target.closest("[data-toggle-program-sub]")) {
        state.programSubOnly = !state.programSubOnly;
        state.programLimit = 36;
        renderProgramsTab();
        return;
      }

      if (e.target.closest("[data-toggle-all-sub]")) {
        state.allSubOnly = !state.allSubOnly;
        state.allLimit = 36;
        renderAllStreamsTab();
        return;
      }

      if (e.target.closest("[data-toggle-all-order]")) {
        state.allOrder = state.allOrder === "desc" ? "asc" : "desc";
        renderAllStreamsTab();
        return;
      }

      if (e.target.closest("[data-all-more]")) {
        state.allLimit += 36;
        renderAllStreamsTab();
        return;
      }

      const visitsDir = e.target.closest("[data-visits-dir]");
      if (visitsDir) {
        state.visitsDirection = visitsDir.dataset.visitsDir === "outgoing" ? "outgoing" : "incoming";
        state.visitsMember = "all";
        state.visitsLimit = 40;
        renderVisitsTab();
        return;
      }

      const visitsMember = e.target.closest("[data-visits-member]");
      if (visitsMember) {
        state.visitsMember = visitsMember.dataset.visitsMember || "all";
        state.visitsLimit = 40;
        renderVisitsTab();
        return;
      }

      if (e.target.closest("[data-visits-more]")) {
        state.visitsLimit += 40;
        renderVisitsTab();
        return;
      }

      const openTracklist = e.target.closest("[data-open-tracklist]");
      if (openTracklist) {
        const vid = openTracklist.dataset.openTracklist;
        const vod = state.vodById.get(vid);
        if (vod && vod.tracks && vod.tracks.length && els.modal) {
          els.modal.classList.remove("is-video-mode");
          els.modalMeta.textContent = t("setlistModalMeta", { n: vod.tracks.length, date: vod.date });
          els.modalTitle.textContent = vod.title;
          els.modalYtLink.href = musicUrl(vod.id);
          els.modalYtLink.removeAttribute("target");
          els.modalYtLink.removeAttribute("rel");
          els.modalYtLink.textContent = t("listenStreamOnly");
          els.modalBody.innerHTML = `
            <ul class="tz-tracklist tz-modal-tracklist">
              ${vod.tracks
                .map(
                  (tr) =>
                    `<li class="tz-track-item"><a href="${musicUrl(vod.id, tr.t)}">
                      <span class="tz-track-time">${formatDuration(tr.t)}</span>
                      <span class="tz-track-name">${esc(tr.title)}</span>
                      ${tr.artist ? `<span class="tz-track-artist">${esc(tr.artist)}</span>` : ""}
                    </a></li>`
                )
                .join("")}
            </ul>
          `;
          els.modal.showModal();
        }
        return;
      }

      const playTrack = e.target.closest("[data-play-track]");
      if (playTrack) {
        e.preventDefault();
        openMediaModal({
          videoId: playTrack.dataset.playTrack,
          title: `${playTrack.dataset.trackTitle} — ${playTrack.dataset.vodTitle}`,
          meta: t("trackPreviewMeta", { time: formatDuration(playTrack.dataset.trackStart) }),
          startSec: Number(playTrack.dataset.trackStart || 0),
          vodLink: true,
        });
        return;
      }

      if (e.target.closest("[data-replay-intro]")) {
        if (window.RobocoChronicleIntro && typeof window.RobocoChronicleIntro.replay === "function") {
          window.RobocoChronicleIntro.replay();
        }
        return;
      }

      const jumpChrYr = e.target.closest("[data-jump-chr-year]");
      if (jumpChrYr) {
        const yr = jumpChrYr.dataset.jumpChrYear;
        state.activeTab = "chronicle";
        state.chrHmYear = yr;
        state.selectedGameId = null;
        syncUrl();
        renderActiveView();
        requestAnimationFrame(() => {
          const sec = document.getElementById(`tz-chr-year-${yr}`);
          if (sec) {
            const top = sec.getBoundingClientRect().top + window.scrollY - 168;
            window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
          } else {
            scrollToSubbar();
          }
        });
        return;
      }

      const chrHmYearBtn = e.target.closest("[data-chr-hm-year]");
      if (chrHmYearBtn) {
        state.chrHmYear = chrHmYearBtn.dataset.chrHmYear;
        renderChronicleTab();
        return;
      }

      const chrModeBtn = e.target.closest("[data-chr-mode]");
      if (chrModeBtn) {
        state.chrMode = chrModeBtn.dataset.chrMode === "full" ? "full" : "curated";
        state.chrSpotlitDate = "";
        renderChronicleTab();
        return;
      }

      if (e.target.closest("[data-chr-toggle-sort]")) {
        state.chrSort = state.chrSort === "desc" ? "asc" : "desc";
        renderChronicleTab();
        return;
      }

      const chrScrollYr = e.target.closest("[data-chr-scroll-year]");
      if (chrScrollYr) {
        const yr = chrScrollYr.dataset.chrScrollYear;
        state.chrHmYear = yr;
        const sec = document.getElementById(`tz-chr-year-${yr}`);
        if (sec) {
          const top = sec.getBoundingClientRect().top + window.scrollY - 168;
          window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
        }
        return;
      }

      const chrMoreYr = e.target.closest("[data-chr-more-year]");
      if (chrMoreYr) {
        const yr = chrMoreYr.dataset.chrMoreYear;
        state.chrLimitByYear[yr] = (state.chrLimitByYear[yr] || 40) + 60;
        renderChronicleTab();
        return;
      }

      const chrMonthBtn = e.target.closest("[data-chr-month]");
      if (chrMonthBtn) {
        const ym = chrMonthBtn.dataset.chrMonth;
        const yr = ym.slice(0, 4);
        ensureChronicleIndex();
        const hasCuratedInMonth = state.chrCuratedMonths.has(ym);
        if (!hasCuratedInMonth && state.chrMode === "curated") {
          state.chrMode = "full";
        }
        state.chrLimitByYear[yr] = 999;
        renderChronicleTab();
        requestAnimationFrame(() => {
          const hit = els.content.querySelector(`[data-tl-dt^="${ym}"]`) || document.getElementById(`tz-chr-year-${yr}`);
          if (hit) {
            const top = hit.getBoundingClientRect().top + window.scrollY - 172;
            window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
          }
        });
        return;
      }

      const chrDateBtn = e.target.closest("[data-chr-date]");
      if (chrDateBtn && chrDateBtn.classList.contains("has-data")) {
        const dt = chrDateBtn.dataset.chrDate;
        const yr = dt.slice(0, 4);
        ensureChronicleIndex();
        const hasCuratedOnDate = state.chrDateMap[dt]?.special;
        if (!hasCuratedOnDate) state.chrMode = "full";
        state.chrLimitByYear[yr] = 999;
        state.chrSpotlitDate = dt;
        renderChronicleTab();
        rollChronicleBeaconTo(dt);
        requestAnimationFrame(() => {
          const hit = els.content.querySelector(`[data-tl-dt="${dt}"]`);
          if (hit) {
            const top = hit.getBoundingClientRect().top + window.scrollY - 176;
            window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
          }
        });
        return;
      }

      const ledgerToggle = e.target.closest("[data-toggle-ledger]");
      if (ledgerToggle && !e.target.closest("a, button")) {
        const uid = ledgerToggle.dataset.toggleLedger;
        if (state.chrOpenLedger.has(uid)) state.chrOpenLedger.delete(uid);
        else state.chrOpenLedger.add(uid);
        renderChronicleTab();
        return;
      }

      const openMedia = e.target.closest("[data-open-media]");
      if (openMedia) {
        e.preventDefault();
        openMediaModal({
          videoId: openMedia.dataset.openMedia,
          title: openMedia.dataset.mediaTitle,
          meta: openMedia.dataset.mediaMeta,
          isShort: openMedia.dataset.mediaShort === "1",
          vodLink: openMedia.dataset.mediaVod === "1",
        });
      }
    });

    window.addEventListener("resize", syncCarouselArrows);

    // Prefetch VOD subtitles/chapters on 120ms hover & stash 0ms instant handoff meta on /viewer/ click
    const prefetchedIds = new Set();
    let hoverTimer = null;
    const subBase = String(window.HOLOVIEWER_CONFIG?.vodSubtitleStaticBase || window.HOLOVIEWER_CONFIG?.vodSubtitleAvailability?.base || "").replace(/\/$/, "");
    const extractViewerStreamId = (anchor) => {
      if (!anchor || !anchor.href) return "";
      try {
        const u = new URL(anchor.href, window.location.origin);
        if (!u.pathname.startsWith("/viewer")) return "";
        const sid = u.searchParams.get("stream") || "";
        return /^[A-Za-z0-9_-]{11}$/.test(sid) ? sid : "";
      } catch {
        return "";
      }
    };
    const triggerPrefetch = (vid) => {
      if (!vid || !subBase || prefetchedIds.has(vid)) return;
      prefetchedIds.add(vid);
      const vod = state.vodById.get(vid);
      if (!vod || vod.has_zh_sub !== false) {
        fetch(`${subBase}/data/subtitles/videos/${vid}.json`, { mode: "cors", credentials: "omit" }).catch(() => {});
        fetch(`${subBase}/data/chapters/videos/${vid}.json`, { mode: "cors", credentials: "omit" }).catch(() => {});
      }
    };
    document.addEventListener("pointerover", (e) => {
      const a = e.target.closest?.('a[href*="/viewer/"]');
      const vid = extractViewerStreamId(a);
      if (!vid || prefetchedIds.has(vid)) return;
      if (hoverTimer) window.clearTimeout(hoverTimer);
      hoverTimer = window.setTimeout(() => triggerPrefetch(vid), 120);
    });
    document.addEventListener("click", (e) => {
      const a = e.target.closest?.('a[href*="/viewer/"]');
      const vid = extractViewerStreamId(a);
      if (!vid) return;
      triggerPrefetch(vid);
      const vod = state.vodById.get(vid);
      const talent = state.data?.talent || {};
      try {
        sessionStorage.setItem(
          "hv_instant_handoff_v1",
          JSON.stringify({
            video_id: vid,
            title: String(vod?.title || ""),
            channel_id: String(talent.channel_id || ""),
            channel_name: String(talent.name_ja || talent.name_zh || ""),
            avatar_url: String(talent.avatar_url || ""),
            member_accent: String(talent.theme?.accent || ""),
            saved_at: Date.now(),
          })
        );
      } catch {}
    });

    if (els.modalClose) els.modalClose.addEventListener("click", closeMediaModal);
    if (els.modal) {
      els.modal.addEventListener("click", (e) => {
        if (e.target === els.modal) {
          closeMediaModal();
          return;
        }
        const playTrack = e.target.closest("[data-play-track]");
        if (playTrack) {
          e.preventDefault();
          openMediaModal({
            videoId: playTrack.dataset.playTrack,
            title: `${playTrack.dataset.trackTitle} — ${playTrack.dataset.vodTitle}`,
            meta: t("trackPreviewMeta", { time: formatDuration(playTrack.dataset.trackStart) }),
            startSec: Number(playTrack.dataset.trackStart || 0),
            vodLink: true,
          });
        }
      });
      els.modal.addEventListener("close", () => {
        els.modalBody.innerHTML = "";
      });
    }

    if (els.stats) {
      els.stats.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-stat-tab]");
        if (!btn) return;
        state.activeTab = btn.dataset.statTab;
        if (btn.dataset.statSub) state.programSub = btn.dataset.statSub;
        if (btn.dataset.statSubonly === "1") {
          state.allSubOnly = true;
          state.allYear = "all";
          state.allCategory = "all";
          state.allLimit = 36;
        } else if (btn.dataset.statTab === "all") {
          state.allSubOnly = false;
        }
        state.selectedGameId = null;
        state.query = "";
        if (els.searchInput) els.searchInput.value = "";
        if (els.searchClear) els.searchClear.hidden = true;
        syncUrl();
        renderActiveView();
        if (btn.dataset.statSong === "1") {
          const songInput = document.getElementById("tzSongSearchInput");
          if (songInput) {
            const target = songInput.closest("section") || songInput;
            const y = target.getBoundingClientRect().top + window.scrollY - 76;
            window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
            if (window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
              songInput.focus({ preventScroll: true });
            }
          }
        } else {
          scrollToSubbar();
        }
      });
    }

    // Hero artwork carousel initialized dynamically in setupHeroCarousel() after talent JSON loads
  }

  let heroCarouselStarted = false;
  function setupHeroCarousel() {
    if (heroCarouselStarted || !state.data) return;
    heroCarouselStarted = true;
    const talent = state.data.talent || {};
    const imgA = document.getElementById("tzHeroArtA");
    const imgB = document.getElementById("tzHeroArtB");
    const artCreditEl = document.getElementById("tzArtCredit");
    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const slides = Array.isArray(talent.hero_slides) && talent.hero_slides.length
      ? talent.hero_slides
      : (imgA && imgA.getAttribute("src") ? [{ src: imgA.getAttribute("src"), pos: "50% 15%" }] : []);
    if (!slides.length || !imgA) return;

    imgA.style.objectPosition = slides[0].pos || "50% 15%";
    if (imgA.getAttribute("src") !== slides[0].src) imgA.src = slides[0].src;
    imgA.classList.add("is-active");
    if (imgB) imgB.classList.remove("is-active");

    if (artCreditEl) {
      const creditLabel = talent.illustrator && (talent.illustrator.label || talent.illustrator.handle);
      const creditUrl = slides[0].url || (talent.illustrator && talent.illustrator.url);
      if (creditLabel && creditUrl) {
        artCreditEl.href = creditUrl;
        artCreditEl.textContent = `Illust. ${creditLabel} ↗`;
        artCreditEl.hidden = false;
      } else {
        artCreditEl.hidden = true;
      }
    }

    if (slides.length > 1 && imgB && !reducedMotion) {
      slides.forEach((s) => {
        const pre = new Image();
        pre.src = s.src;
      });

      const HOLD_MS = 9000;
      const FADE_MS = 2200;
      let idx = 0;
      let showingA = true;
      let timerId = null;

      const scheduleNext = (delay) => {
        if (timerId) window.clearTimeout(timerId);
        timerId = window.setTimeout(advanceSlide, delay);
      };

      const loadImage = (img, slide) =>
        new Promise((resolve) => {
          img.onload = null;
          img.onerror = null;
          img.style.objectPosition = slide.pos || "50% 15%";
          const finish = () => {
            if (typeof img.decode === "function") {
              img.decode().catch(() => {}).finally(resolve);
            } else {
              resolve();
            }
          };
          if (img.getAttribute("src") === slide.src && img.complete && img.naturalWidth > 0) {
            finish();
            return;
          }
          img.onload = () => {
            img.onload = null;
            finish();
          };
          img.onerror = () => {
            img.onerror = null;
            resolve();
          };
          img.src = slide.src;
        });

      async function advanceSlide() {
        if (document.hidden) {
          scheduleNext(2000);
          return;
        }
        idx = (idx + 1) % slides.length;
        const nextSlide = slides[idx];
        const incoming = showingA ? imgB : imgA;
        const outgoing = showingA ? imgA : imgB;

        await loadImage(incoming, nextSlide);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            incoming.classList.add("is-active");
            outgoing.classList.remove("is-active");
            if (artCreditEl && nextSlide.url) artCreditEl.href = nextSlide.url;
            showingA = !showingA;
            scheduleNext(FADE_MS + HOLD_MS);
          });
        });
      }

      scheduleNext(HOLD_MS);
    }
  }

  function setupTabsScrollHint() {
    if (!els.tabs || els.tabs.parentElement.classList.contains("tz-tabs-wrap")) return;
    const wrap = document.createElement("div");
    wrap.className = "tz-tabs-wrap";
    els.tabs.parentNode.insertBefore(wrap, els.tabs);
    wrap.appendChild(els.tabs);

    const hintBtn = document.createElement("button");
    hintBtn.type = "button";
    hintBtn.className = "tz-tabs-scroll-hint";
    hintBtn.setAttribute("aria-label", t("moreTabs"));
    hintBtn.textContent = "›";
    hintBtn.hidden = true;
    wrap.appendChild(hintBtn);

    const syncHint = () => {
      const hasOverflow = els.tabs.scrollWidth > els.tabs.clientWidth + 8;
      const atEnd = els.tabs.scrollLeft + els.tabs.clientWidth >= els.tabs.scrollWidth - 8;
      hintBtn.hidden = !hasOverflow || atEnd;
      wrap.classList.toggle("is-at-end", !hasOverflow || atEnd);
    };

    hintBtn.addEventListener("click", () => {
      els.tabs.scrollBy({ left: 220, behavior: "smooth" });
    });
    els.tabs.addEventListener("scroll", syncHint, { passive: true });
    window.addEventListener("resize", syncHint, { passive: true });
    requestAnimationFrame(syncHint);
    window.setTimeout(syncHint, 400);
  }

  function hintBtnLabelSync() {
    const btn = document.querySelector(".tz-tabs-scroll-hint");
    if (btn) btn.setAttribute("aria-label", t("moreTabs"));
  }

  async function init() {
    readUrlState();
    bindEvents();
    setupTabsScrollHint();
    mountBulletinBoard(false);
    try {
      const res = await fetch(indexUrl, { cache: "default" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      state.data = data;
      data.vods.forEach((v) => state.vodById.set(v.id, v));
      data.games.forEach((g) => state.gameById.set(g.id, g));
      data.collab_roster.forEach((m) => state.memberNameById.set(m.id, m.name));
      renderHero();
      setupHeroCarousel();
      renderNewsStrip();
      mountBulletinBoard(false);
      renderRecentStrip();
      renderActiveView();
      fetchLiveAndUpcoming();
      i18n.onChange(() => {
        hintBtnLabelSync();
        renderHero();
        renderNewsStrip();
        mountBulletinBoard(true);
        renderLiveStrip();
        renderRecentStrip();
        renderActiveView();
      });
    } catch (err) {
      els.status.textContent = t("loadZoneError", { msg: err.message });
    }
  }

  init();
})();
