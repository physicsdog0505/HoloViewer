/* VOD Chapters Summary & Timeline Navigation for HoloDocchi Viewer.
 * Asynchronously loads /data/chapters/videos/{videoId}.json (gated by
 * /data/chapters/index.json to avoid unnecessary 404s) without affecting
 * main VOD subtitles or vod-subtitle-core.js.
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.HoloViewerVodChapters = Object.freeze(api);
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const SCHEMA_VERSION = "holodocchi-vod-chapters-v1";
  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  const INDEX_PATH = "/data/chapters/index.json";
  const VIDEO_PATH_PREFIX = "/data/chapters/videos/";

  function formatTimeMs(ms) {
    const totalSeconds = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    const mm = String(mins).padStart(2, "0");
    const ss = String(secs).padStart(2, "0");
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function parseIndex(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    const videos = payload.videos;
    const map = new Map();
    if (Array.isArray(videos)) {
      for (const row of videos) {
        if (typeof row === "string") {
          if (VIDEO_ID_RE.test(row)) map.set(row, 0);
          continue;
        }
        const vid = String(row?.video_id || "");
        if (VIDEO_ID_RE.test(vid)) {
          map.set(vid, Math.max(0, Number(row?.chapter_count) || 0));
        }
      }
      return map;
    }
    if (videos && typeof videos === "object") {
      for (const [vid, val] of Object.entries(videos)) {
        if (!VIDEO_ID_RE.test(vid)) continue;
        const count =
          typeof val === "number"
            ? val
            : Number(val?.chapter_count) || 0;
        map.set(vid, Math.max(0, count));
      }
      return map;
    }
    return null;
  }

  function getUiLang() {
    const lang =
      typeof window !== "undefined" &&
      window.HoloDocchiMusicI18n &&
      typeof window.HoloDocchiMusicI18n.lang === "string"
        ? window.HoloDocchiMusicI18n.lang
        : "zh";
    return lang === "ja" || lang === "en" ? lang : "zh";
  }

  function i18nT(key, vars, fallback) {
    if (
      typeof window !== "undefined" &&
      window.HoloDocchiMusicI18n &&
      typeof window.HoloDocchiMusicI18n.t === "function"
    ) {
      return window.HoloDocchiMusicI18n.t(key, vars);
    }
    return fallback;
  }

  function normalizeI18nStringMap(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === "string" && v.trim()) out[String(k).toLowerCase()] = v.trim();
    }
    return Object.keys(out).length ? out : null;
  }

  function normalizeChapterI18n(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const out = {};
    for (const [k, v] of Object.entries(raw)) {
      if (!v || typeof v !== "object" || Array.isArray(v)) continue;
      const t = typeof v.title === "string" ? v.title.trim() : "";
      const s = typeof v.summary === "string" ? v.summary.trim() : "";
      if (t) out[String(k).toLowerCase()] = { title: t, summary: s };
    }
    return Object.keys(out).length ? out : null;
  }

  function localizeOverview(detail, lang = getUiLang()) {
    if (!detail) return "";
    const lc = String(lang || "zh").toLowerCase();
    if (lc !== "zh" && detail.overview_i18n && typeof detail.overview_i18n[lc] === "string" && detail.overview_i18n[lc]) {
      return detail.overview_i18n[lc];
    }
    return detail.overview || "";
  }

  function localizeChapter(ch, lang = getUiLang()) {
    if (!ch) return { title: "", summary: "" };
    const lc = String(lang || "zh").toLowerCase();
    const loc = lc !== "zh" && ch.i18n && ch.i18n[lc] ? ch.i18n[lc] : null;
    return {
      title: (loc && loc.title) || ch.title || "",
      summary: loc && typeof loc.summary === "string" ? loc.summary : ch.summary || "",
    };
  }

  function parseAsset(payload, { expectedVideoId = "" } = {}) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    if (payload.schema_version !== SCHEMA_VERSION) return null;
    const videoId = String(payload.video_id || "");
    if (!VIDEO_ID_RE.test(videoId)) return null;
    if (expectedVideoId && videoId !== expectedVideoId) return null;
    if (!Array.isArray(payload.chapters)) return null;

    const chapters = [];
    for (let i = 0; i < payload.chapters.length; i++) {
      const row = payload.chapters[i];
      if (!row || typeof row !== "object" || Array.isArray(row)) continue;
      const startMs = Number(row.start_ms);
      const endMs = Number(row.end_ms);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs <= startMs) {
        continue;
      }
      const title = String(row.title || "").trim();
      if (!title) continue;
      const summary = typeof row.summary === "string" ? row.summary.trim() : "";
      const chI18n = normalizeChapterI18n(row.i18n);
      const entry = {
        id: Number.isInteger(row.id) ? row.id : i,
        start_cue_id: Number.isInteger(row.start_cue_id) ? row.start_cue_id : 0,
        end_cue_id: Number.isInteger(row.end_cue_id) ? row.end_cue_id : 0,
        start_ms: Math.round(startMs),
        end_ms: Math.round(endMs),
        title,
        summary,
      };
      if (chI18n) entry.i18n = chI18n;
      chapters.push(entry);
    }

    if (chapters.length === 0) return null;
    chapters.sort((a, b) => a.start_ms - b.start_ms || a.id - b.id);
    const overview = typeof payload.overview === "string" ? payload.overview.trim() : "";
    const overviewI18n = normalizeI18nStringMap(payload.overview_i18n);
    const result = {
      videoId,
      chapterCount: chapters.length,
      overview,
      chapters,
    };
    if (overviewI18n) result.overview_i18n = overviewI18n;
    return result;
  }

  function findActiveChapterIndex(chapters, currentMs) {
    const ms = Number(currentMs);
    if (!Number.isFinite(ms) || ms < 0 || !Array.isArray(chapters) || chapters.length === 0) {
      return -1;
    }
    for (let i = 0; i < chapters.length; i++) {
      const ch = chapters[i];
      if (ms >= ch.start_ms && ms < ch.end_ms) return i;
    }
    return -1;
  }

  function computeChapterProgress(chapter, currentMs) {
    if (!chapter || !Number.isFinite(Number(currentMs))) return 0;
    const span = Number(chapter.end_ms) - Number(chapter.start_ms);
    if (!Number.isFinite(span) || span <= 0) return 0;
    return Math.max(0, Math.min(1, (Number(currentMs) - Number(chapter.start_ms)) / span));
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
          .then((data) => parseIndex(data))
          .catch(() => null);
      }
      return indexPromise;
    }

    async function loadVideo(videoId) {
      if (!VIDEO_ID_RE.test(String(videoId || "")) || !base || typeof fetchImpl !== "function") {
        return null;
      }
      if (videoCache.has(videoId)) return videoCache.get(videoId);
      const indexMap = await loadIndex();
      if (!indexMap || !indexMap.has(videoId)) {
        videoCache.set(videoId, null);
        return null;
      }
      try {
        const res = await fetchImpl(base + VIDEO_PATH_PREFIX + encodeURIComponent(videoId) + ".json", {
          mode: "cors",
          credentials: "omit",
          headers: { Accept: "application/json" },
        });
        if (!res || res.status === 404 || !res.ok) {
          videoCache.set(videoId, null);
          return null;
        }
        const parsed = parseAsset(await res.json(), { expectedVideoId: videoId });
        videoCache.set(videoId, parsed);
        return parsed;
      } catch {
        videoCache.set(videoId, null);
        return null;
      }
    }

    return { loadIndex, loadVideo };
  }

  function createController(opts) {
    const {
      tabEl,
      paneEl,
      getPlayer,
      getCurrentSeconds,
      onHasChaptersChange,
      baseUrl = "",
      indexPath = INDEX_PATH,
      fetchImpl = globalThis.fetch,
    } = opts || {};

    const loader = createLoader({ baseUrl, indexPath, fetchImpl });
    let currentVideoId = null;
    let currentDetail = null;
    let lastActivePos = -1;
    const chapterItems = [];
    let activeItem = null;
    let pollTimer = null;
    let userScrolledUntil = 0;

    function stopPoll() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    function reset() {
      const had = Boolean(currentDetail);
      currentVideoId = null;
      currentDetail = null;
      lastActivePos = -1;
      chapterItems.length = 0;
      activeItem = null;
      stopPoll();
      if (tabEl) tabEl.hidden = true;
      if (paneEl) {
        paneEl.hidden = true;
        paneEl.innerHTML = "";
      }
      if (had && typeof onHasChaptersChange === "function") {
        onHasChaptersChange(false);
      }
    }

    function seekToChapter(chapter) {
      const player = typeof getPlayer === "function" ? getPlayer() : null;
      if (!player || !chapter) return;
      const targetSeconds = Math.max(0, Number(chapter.start_ms || 0) / 1000);
      try {
        if (typeof player.seekTo === "function") player.seekTo(targetSeconds, true);
        if (typeof player.playVideo === "function") player.playVideo();
      } catch {}
    }

    function readCurrentMs() {
      if (typeof getCurrentSeconds === "function") {
        const sec = getCurrentSeconds();
        if (Number.isFinite(sec) && sec >= 0) return sec * 1000;
      }
      const player = typeof getPlayer === "function" ? getPlayer() : null;
      if (player && typeof player.getCurrentTime === "function") {
        try {
          const sec = player.getCurrentTime();
          if (Number.isFinite(sec) && sec >= 0) return sec * 1000;
        } catch {}
      }
      return -1;
    }

    function scrollItemToCenter(listEl, itemEl) {
      if (!listEl || !itemEl) return;
      const listRect = listEl.getBoundingClientRect();
      const itemRect = itemEl.getBoundingClientRect();
      if (!listRect.height || !itemRect.height) return;
      const currentOffset = itemRect.top - listRect.top;
      const desiredOffset = (listRect.height - itemRect.height) / 2;
      const targetTop = Math.max(0, listEl.scrollTop + currentOffset - desiredOffset);
      if (typeof listEl.scrollTo === "function") {
        listEl.scrollTo({ top: targetTop, behavior: "smooth" });
      } else {
        listEl.scrollTop = targetTop;
      }
    }

    function applyActiveHighlight(pos, { autoScroll = false, progressRatio = 0 } = {}) {
      if (!paneEl) return;
      const next = chapterItems[pos] || null;
      if (activeItem && activeItem !== next) {
        activeItem.classList.remove("active");
        activeItem.removeAttribute("aria-current");
        activeItem.style.removeProperty("--item-progress");
      }
      activeItem = next;
      if (activeItem) {
        activeItem.classList.add("active");
        activeItem.setAttribute("aria-current", "true");
        activeItem.style.setProperty("--item-progress", `${(progressRatio * 100).toFixed(2)}%`);
      }
      if (autoScroll && activeItem && !paneEl.hidden && Date.now() > userScrolledUntil) {
        scrollItemToCenter(activeItem.parentElement, activeItem);
      }
    }

    function syncActive() {
      if (!currentDetail) return;
      const currentMs = readCurrentMs();
      if (currentMs < 0) return;
      const pos = findActiveChapterIndex(currentDetail.chapters, currentMs);
      const progressRatio = pos >= 0 ? computeChapterProgress(currentDetail.chapters[pos], currentMs) : 0;
      if (pos !== lastActivePos) {
        lastActivePos = pos;
        applyActiveHighlight(pos, { autoScroll: true, progressRatio });
      } else if (pos >= 0 && activeItem) {
        activeItem.style.setProperty("--item-progress", `${(progressRatio * 100).toFixed(2)}%`);
      }
    }

    function startPoll() {
      stopPoll();
      pollTimer = setInterval(syncActive, 250);
    }

    function renderPane() {
      if (!paneEl || !currentDetail) return;
      paneEl.innerHTML = "";

      chapterItems.length = 0;
      activeItem = null;
      const list = document.createElement("div");
      list.className = "vod-chapters-list";
      const markUserScroll = () => {
        userScrolledUntil = Date.now() + 4000;
      };
      list.addEventListener("wheel", markUserScroll, { passive: true });
      list.addEventListener("touchmove", markUserScroll, { passive: true });
      list.addEventListener("pointerdown", markUserScroll, { passive: true });

      const lang = getUiLang();
      const overviewText = localizeOverview(currentDetail, lang);
      if (overviewText) {
        const overviewBox = document.createElement("div");
        overviewBox.className = "vod-chapters-overview";
        overviewBox.textContent = overviewText;
        list.appendChild(overviewBox);
      }

      currentDetail.chapters.forEach((ch, idx) => {
        const loc = localizeChapter(ch, lang);
        const item = document.createElement("button");
        item.type = "button";
        item.className = "vod-chapter-item" + (idx === lastActivePos ? " active" : "");
        item.dataset.pos = String(idx);
        chapterItems[idx] = item;
        if (idx === lastActivePos) activeItem = item;
        if (idx === lastActivePos) item.setAttribute("aria-current", "true");
        item.onclick = () => {
          lastActivePos = idx;
          applyActiveHighlight(idx, { autoScroll: false });
          seekToChapter(ch);
        };

        const ts = document.createElement("span");
        ts.className = "vod-chapter-ts";
        ts.textContent = formatTimeMs(ch.start_ms);

        const copy = document.createElement("span");
        copy.className = "vod-chapter-copy";
        const title = document.createElement("strong");
        title.textContent = loc.title;
        copy.appendChild(title);
        if (loc.summary) {
          const summary = document.createElement("small");
          summary.textContent = loc.summary;
          copy.appendChild(summary);
        }

        item.append(ts, copy);
        list.appendChild(item);
      });

      paneEl.appendChild(list);
    }

    async function probe(videoId, isSingleVod) {
      if (!isSingleVod || !videoId) {
        reset();
        return false;
      }
      if (videoId === currentVideoId && currentDetail) return true;
      reset();
      currentVideoId = videoId;

      try {
        const detail = await loader.loadVideo(videoId);
        if (videoId !== currentVideoId) return false;
        if (!detail || !detail.chapters.length) return false;

        currentDetail = detail;
        if (tabEl) {
          tabEl.textContent = i18nT("vodChaptersTab", { count: detail.chapters.length }, `章節 (${detail.chapters.length})`);
          tabEl.hidden = false;
        }
        renderPane();
        syncActive();
        startPoll();
        if (typeof onHasChaptersChange === "function") {
          onHasChaptersChange(true);
        }
        return true;
      } catch {
        return false;
      }
    }

    return {
      probe,
      reset,
      syncActive,
      hasChapters: () => Boolean(currentDetail),
      getDetail: () => currentDetail,
    };
  }

  return {
    SCHEMA_VERSION,
    INDEX_PATH,
    VIDEO_PATH_PREFIX,
    formatTimeMs,
    parseIndex,
    parseAsset,
    localizeOverview,
    localizeChapter,
    findActiveChapterIndex,
    computeChapterProgress,
    createLoader,
    createController,
  };
});
