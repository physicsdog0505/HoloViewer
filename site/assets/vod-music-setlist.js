/* Lightweight VOD Setlist Panel for HoloViewer (#595).
 * Only activates in single-stream VOD mode when `/music/v1/streams/{videoId}.json` exists.
 * Preserves PTT, full playback, seek, prev/next, optional skip-talk toggle;
 * no cross-stream auto-advance, no summary or clips (#589).
 */
(function (root) {
  "use strict";

  function i18nT(key, vars, fallback) {
    if (root && root.HoloDocchiMusicI18n && typeof root.HoloDocchiMusicI18n.t === "function") {
      return root.HoloDocchiMusicI18n.t(key, vars);
    }
    return fallback;
  }

  function formatTime(totalSeconds) {
    const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const mm = String(mins).padStart(2, "0");
    const ss = String(secs).padStart(2, "0");
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  const TRACK_START_PAD_SEC = 1.0;
  const TRACK_END_PAD_SEC = 1.0;
  const TRACK_FADEOUT_SEC = 1.8;

  function computeTrackWindow(tracks, idx) {
    if (!Array.isArray(tracks) || idx < 0 || idx >= tracks.length) {
      return { effectiveStart: 0, fadeStart: null, hardEnd: null };
    }
    const tr = tracks[idx];
    const prev = idx > 0 ? tracks[idx - 1] : null;
    const next = idx + 1 < tracks.length ? tracks[idx + 1] : null;
    const rawStart = Math.max(0, Number(tr.start_seconds || 0));
    const minStart =
      prev && prev.end_seconds !== null && prev.end_seconds !== undefined
        ? Math.max(0, Number(prev.end_seconds))
        : 0;
    const effectiveStart = Math.max(0, Math.min(rawStart, Math.max(minStart, rawStart - TRACK_START_PAD_SEC)));
    if (tr.end_seconds === null || tr.end_seconds === undefined) {
      return { effectiveStart, fadeStart: null, hardEnd: null };
    }
    const rawEnd = Number(tr.end_seconds);
    const maxEnd = next && Number.isFinite(Number(next.start_seconds)) ? Number(next.start_seconds) : Infinity;
    const desiredHardEnd = rawEnd + TRACK_END_PAD_SEC + TRACK_FADEOUT_SEC;
    const hardEnd = Math.max(rawEnd, Math.min(desiredHardEnd, maxEnd));
    const fadeStart = hardEnd <= rawEnd + 0.05 ? hardEnd : Math.max(rawEnd, hardEnd - TRACK_FADEOUT_SEC);
    return { effectiveStart, fadeStart, hardEnd };
  }

  function findActiveTrackIndex(tracks, currentTime) {
    const t = Number(currentTime);
    if (!Number.isFinite(t) || !Array.isArray(tracks) || tracks.length === 0) return -1;
    for (let i = 0; i < tracks.length; i++) {
      const win = computeTrackWindow(tracks, i);
      if (win.hardEnd !== null) {
        if (t >= win.effectiveStart && t < win.hardEnd) return i;
      } else {
        const nextStart = i + 1 < tracks.length ? computeTrackWindow(tracks, i + 1).effectiveStart : Infinity;
        if (t >= win.effectiveStart && t < nextStart) return i;
      }
    }
    return -1;
  }

  function nextSkipTalkTarget(tracks, currentTime, activeIdx) {
    if (!Array.isArray(tracks) || tracks.length === 0) return null;
    const t = Number(currentTime);
    if (!Number.isFinite(t)) return null;
    if (activeIdx >= 0 && activeIdx < tracks.length) {
      const tr = tracks[activeIdx];
      const win = computeTrackWindow(tracks, activeIdx);
      const eligible = Boolean(tr.auto_skip_eligible && win.hardEnd !== null);
      if (eligible && t >= win.hardEnd) {
        return activeIdx + 1 < tracks.length ? tracks[activeIdx + 1] : null;
      }
    }
    return null;
  }

  function mergeTimelineItems(tracks, chapters) {
    const items = [];
    const trackList = Array.isArray(tracks) ? tracks : [];
    const chapterList = Array.isArray(chapters) ? chapters : [];
    trackList.forEach((track, trackPos) => {
      const startMs = Math.max(0, Math.round(Number(track.start_seconds || 0) * 1000));
      items.push({ kind: "track", startMs, trackPos, track });
    });
    chapterList.forEach((chapter, chapterPos) => {
      const startMs = Math.max(0, Math.round(Number(chapter.start_ms || 0)));
      items.push({ kind: "chapter", startMs, chapterPos, chapter });
    });
    items.sort((a, b) => {
      const secA = Math.floor(a.startMs / 1000);
      const secB = Math.floor(b.startMs / 1000);
      if (secA !== secB) return secA - secB;
      if (a.kind !== b.kind) return a.kind === "chapter" ? -1 : 1;
      return (a.trackPos ?? a.chapterPos ?? 0) - (b.trackPos ?? b.chapterPos ?? 0);
    });
    return items;
  }

  function findActiveChapterIndex(chapters, currentMs) {
    const ms = Number(currentMs);
    if (!Number.isFinite(ms) || ms < 0 || !Array.isArray(chapters) || chapters.length === 0) return -1;
    for (let i = 0; i < chapters.length; i++) {
      const ch = chapters[i];
      if (ms >= ch.start_ms && ms < ch.end_ms) return i;
    }
    return -1;
  }

  function computeTrackProgress(tracks, idx, currentTime) {
    if (!Array.isArray(tracks) || idx < 0 || idx >= tracks.length) return 0;
    const t = Number(currentTime);
    if (!Number.isFinite(t)) return 0;
    const win = computeTrackWindow(tracks, idx);
    const endSec =
      win.hardEnd !== null
        ? win.hardEnd
        : idx + 1 < tracks.length
        ? computeTrackWindow(tracks, idx + 1).effectiveStart
        : null;
    if (endSec === null || !Number.isFinite(endSec) || endSec <= win.effectiveStart) return 0;
    return Math.max(0, Math.min(1, (t - win.effectiveStart) / (endSec - win.effectiveStart)));
  }

  function computeChapterProgress(chapter, currentMs) {
    if (!chapter || !Number.isFinite(Number(currentMs))) return 0;
    const span = Number(chapter.end_ms) - Number(chapter.start_ms);
    if (!Number.isFinite(span) || span <= 0) return 0;
    return Math.max(0, Math.min(1, (Number(currentMs) - Number(chapter.start_ms)) / span));
  }

  function musicBaseUrl() {
    const base =
      typeof window !== "undefined" &&
      window.HOLOVIEWER_CONFIG &&
      window.HOLOVIEWER_CONFIG.musicStaticBase &&
      location.hostname !== "localhost" &&
      location.hostname !== "127.0.0.1"
        ? String(window.HOLOVIEWER_CONFIG.musicStaticBase).replace(/\/+$/, "")
        : "";
    return `${base}/music/v1`;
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

  function createController(opts) {
    const { tabEl, paneEl, getPlayer, onHasSetlistChange } = opts || {};
    let currentVideoId = null;
    let currentDetail = null;
    let currentChapters = null;
    let skipTalkEnabled = false;
    let lastActivePos = -1;
    let lastActiveChapterPos = -1;
    let skipLockUntil = 0;
    let userScrolledUntil = 0;
    let pollTimer = null;
    let fadeBaseVolume = null;
    let isFadingOut = false;
    const probedMissing = new Set();
    let manifestHashesPromise = null;

    function loadManifestHashes() {
      if (manifestHashesPromise) return manifestHashesPromise;
      manifestHashesPromise = fetch(`${musicBaseUrl()}/manifest.json`, { cache: "default" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => (data && data.stream_hashes && typeof data.stream_hashes === "object" ? data.stream_hashes : null))
        .catch(() => null);
      return manifestHashesPromise;
    }

    function restoreFadeVolume(player) {
      if (!isFadingOut) return;
      const base = fadeBaseVolume;
      isFadingOut = false;
      fadeBaseVolume = null;
      const p = player || (typeof getPlayer === "function" ? getPlayer() : null);
      if (p && typeof p.setVolume === "function" && Number.isFinite(base)) {
        try {
          p.setVolume(Math.max(0, Math.min(100, Math.round(base))));
        } catch {}
      }
    }

    function reset() {
      restoreFadeVolume();
      currentVideoId = null;
      currentDetail = null;
      currentChapters = null;
      lastActivePos = -1;
      lastActiveChapterPos = -1;
      stopPoll();
      if (tabEl) tabEl.hidden = true;
      if (paneEl) {
        paneEl.hidden = true;
        paneEl.innerHTML = "";
      }
      if (typeof onHasSetlistChange === "function") onHasSetlistChange(false);
    }

    function setChapters(chaptersDetail) {
      const next =
        chaptersDetail &&
        Array.isArray(chaptersDetail.chapters) &&
        chaptersDetail.chapters.length > 0 &&
        (!currentVideoId || !chaptersDetail.videoId || chaptersDetail.videoId === currentVideoId)
          ? chaptersDetail
          : null;
      if (next === currentChapters) return;
      currentChapters = next;
      lastActiveChapterPos = -1;
      if (currentDetail) renderPane();
    }

    function stopPoll() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    }

    function seekToTrack(track) {
      const player = typeof getPlayer === "function" ? getPlayer() : null;
      if (!player || !track) return;
      restoreFadeVolume(player);
      skipLockUntil = Date.now() + 1600;
      const tracks = (currentDetail && currentDetail.tracks) || [];
      const idx = tracks.findIndex((t) => t === track || t.track_index === track.track_index);
      const win = idx >= 0 ? computeTrackWindow(tracks, idx) : { effectiveStart: Math.max(0, Number(track.start_seconds || 0)) };
      try {
        player.seekTo(win.effectiveStart, true);
        if (typeof player.playVideo === "function") player.playVideo();
      } catch {}
    }

    function seekToChapter(chapter) {
      const player = typeof getPlayer === "function" ? getPlayer() : null;
      if (!player || !chapter) return;
      restoreFadeVolume(player);
      skipLockUntil = Date.now() + 1600;
      const targetSec = Math.max(0, Number(chapter.start_ms || 0) / 1000);
      try {
        player.seekTo(targetSec, true);
        if (typeof player.playVideo === "function") player.playVideo();
      } catch {}
    }

    function renderPane() {
      if (!paneEl || !currentDetail) return;
      const tracks = currentDetail.tracks || [];
      paneEl.innerHTML = "";

      const controls = document.createElement("div");
      controls.className = "vod-music-controls";

      const transport = document.createElement("div");
      transport.className = "vod-music-transport";

      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "vod-music-icon-btn";
      const prevTxt = i18nT("vodPrev", null, "上一首");
      prevBtn.setAttribute("aria-label", prevTxt);
      prevBtn.title = prevTxt;
      prevBtn.innerHTML = `<svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true"><rect x="3.2" y="4.6" width="2" height="10.8" rx="1" fill="currentColor"/><path d="M16 5.2a1 1 0 0 0-1.54-.84l-7.6 4.8a1 1 0 0 0 0 1.68l7.6 4.8A1 1 0 0 0 16 14.8V5.2z" fill="currentColor"/></svg>`;
      prevBtn.onclick = () => {
        userScrolledUntil = 0;
        const idx = lastActivePos > 0 ? lastActivePos - 1 : 0;
        if (tracks[idx]) {
          seekToTrack(tracks[idx]);
          if (paneEl) {
            const listEl = paneEl.querySelector(".vod-music-list");
            const itemEl = paneEl.querySelector(`.vod-music-item[data-pos="${idx}"]`);
            scrollItemToCenter(listEl, itemEl);
          }
        }
      };

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "vod-music-icon-btn";
      const nextTxt = i18nT("vodNext", null, "下一首");
      nextBtn.setAttribute("aria-label", nextTxt);
      nextBtn.title = nextTxt;
      nextBtn.innerHTML = `<svg width="17" height="17" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 5.2a1 1 0 0 1 1.54-.84l7.6 4.8a1 1 0 0 1 0 1.68l-7.6 4.8A1 1 0 0 1 4 14.8V5.2z" fill="currentColor"/><rect x="14.8" y="4.6" width="2" height="10.8" rx="1" fill="currentColor"/></svg>`;
      nextBtn.onclick = () => {
        userScrolledUntil = 0;
        const idx = lastActivePos >= 0 && lastActivePos + 1 < tracks.length ? lastActivePos + 1 : 0;
        if (tracks[idx]) {
          seekToTrack(tracks[idx]);
          if (paneEl) {
            const listEl = paneEl.querySelector(".vod-music-list");
            const itemEl = paneEl.querySelector(`.vod-music-item[data-pos="${idx}"]`);
            scrollItemToCenter(listEl, itemEl);
          }
        }
      };

      const countPill = document.createElement("span");
      countPill.className = "vod-music-count";
      countPill.textContent = `${tracks.length} tracks`;

      transport.append(prevBtn, nextBtn, countPill);

      const skipBtn = document.createElement("button");
      skipBtn.type = "button";
      skipBtn.className = "vod-music-skip-pill" + (skipTalkEnabled ? " is-active" : "");
      skipBtn.setAttribute("aria-pressed", String(skipTalkEnabled));
      const skipText = String(i18nT("vodSkipTalk", null, "Skip 雜談")).trim();
      skipBtn.innerHTML = `<span class="vod-music-skip-dot" aria-hidden="true"></span><span></span>`;
      skipBtn.querySelector("span:last-child").textContent = skipText;
      skipBtn.onclick = () => {
        skipTalkEnabled = !skipTalkEnabled;
        skipBtn.classList.toggle("is-active", skipTalkEnabled);
        skipBtn.setAttribute("aria-pressed", String(skipTalkEnabled));
      };

      controls.append(transport, skipBtn);
      paneEl.appendChild(controls);

      const list = document.createElement("div");
      list.className = "vod-music-list";
      const markUserScroll = () => {
        userScrolledUntil = Date.now() + 4000;
      };
      list.addEventListener("wheel", markUserScroll, { passive: true });
      list.addEventListener("touchmove", markUserScroll, { passive: true });
      list.addEventListener("pointerdown", markUserScroll, { passive: true });
      const uiLang =
        root && root.HoloDocchiMusicI18n && typeof root.HoloDocchiMusicI18n.lang === "string"
          ? root.HoloDocchiMusicI18n.lang
          : "zh";
      const overviewText = currentChapters
        ? root && root.HoloViewerVodChapters && typeof root.HoloViewerVodChapters.localizeOverview === "function"
          ? root.HoloViewerVodChapters.localizeOverview(currentChapters, uiLang)
          : currentChapters.overview || ""
        : "";
      if (overviewText) {
        const overviewBox = document.createElement("div");
        overviewBox.className = "vod-chapters-overview";
        overviewBox.textContent = overviewText;
        list.appendChild(overviewBox);
      }
      const chapterList = (currentChapters && currentChapters.chapters) || [];
      const mergedItems = mergeTimelineItems(tracks, chapterList);
      mergedItems.forEach((entry) => {
        if (entry.kind === "track") {
          const tr = entry.track;
          const idx = entry.trackPos;
          const item = document.createElement("button");
          item.type = "button";
          item.className = "vod-music-item" + (idx === lastActivePos ? " active" : "");
          item.dataset.pos = String(idx);
          item.onclick = () => seekToTrack(tr);

          const ts = document.createElement("span");
          ts.className = "vod-music-ts";
          ts.textContent = formatTime(tr.start_seconds);

          const copy = document.createElement("span");
          copy.className = "vod-music-copy";
          const title = document.createElement("strong");
          title.textContent = `${tr.track_index}. ${tr.title_canonical}`;
          copy.appendChild(title);
          if (tr.original_artist) {
            const artist = document.createElement("small");
            artist.textContent = tr.original_artist;
            copy.appendChild(artist);
          }

          item.append(ts, copy);
          list.appendChild(item);
        } else {
          const ch = entry.chapter;
          const chIdx = entry.chapterPos;
          const isChActive = lastActivePos === -1 && chIdx === lastActiveChapterPos;
          const item = document.createElement("button");
          item.type = "button";
          item.className = "vod-music-chapter-item" + (isChActive ? " active" : "");
          item.dataset.chapterPos = String(chIdx);
          item.onclick = () => seekToChapter(ch);

          const ts = document.createElement("span");
          ts.className = "vod-music-chapter-ts";
          ts.textContent = formatTime(Math.floor(ch.start_ms / 1000));

          const locCh =
            root && root.HoloViewerVodChapters && typeof root.HoloViewerVodChapters.localizeChapter === "function"
              ? root.HoloViewerVodChapters.localizeChapter(ch, uiLang)
              : { title: ch.title, summary: ch.summary };
          const copy = document.createElement("span");
          copy.className = "vod-music-chapter-copy";
          const titleRow = document.createElement("span");
          titleRow.className = "vod-music-chapter-title-row";
          const badge = document.createElement("span");
          badge.className = "vod-music-chapter-badge";
          badge.textContent = i18nT("vodChapterBadge", null, "章節");
          const title = document.createElement("strong");
          title.textContent = locCh.title;
          titleRow.append(badge, title);
          copy.appendChild(titleRow);
          if (locCh.summary) {
            const summary = document.createElement("small");
            summary.textContent = locCh.summary;
            copy.appendChild(summary);
          }

          item.append(ts, copy);
          list.appendChild(item);
        }
      });
      paneEl.appendChild(list);
    }

    function startPoll() {
      stopPoll();
      pollTimer = setInterval(() => {
        if (!currentDetail) return;
        const player = typeof getPlayer === "function" ? getPlayer() : null;
        if (!player || typeof player.getCurrentTime !== "function") return;
        const now = player.getCurrentTime();
        if (!Number.isFinite(now)) return;
        const tracks = currentDetail.tracks || [];
        const pos = findActiveTrackIndex(tracks, now);

        if (skipTalkEnabled && Date.now() >= skipLockUntil && lastActivePos >= 0) {
          const curTr = tracks[lastActivePos];
          const win = curTr ? computeTrackWindow(tracks, lastActivePos) : null;
          const next = nextSkipTalkTarget(tracks, now, lastActivePos);
          if (next) {
            restoreFadeVolume(player);
            seekToTrack(next);
            return;
          }
          if (curTr && curTr.auto_skip_eligible && win && win.fadeStart !== null && win.hardEnd !== null && win.hardEnd > win.fadeStart && now >= win.fadeStart && now < win.hardEnd) {
            if (!isFadingOut) {
              let baseVol = 100;
              if (typeof player.getVolume === "function") {
                try {
                  const v = player.getVolume();
                  if (Number.isFinite(v)) baseVol = v;
                } catch {}
              }
              if (baseVol > 0) {
                fadeBaseVolume = baseVol;
                isFadingOut = true;
              }
            }
            if (isFadingOut && typeof player.setVolume === "function") {
              const ratio = Math.max(0, Math.min(1, (win.hardEnd - now) / (win.hardEnd - win.fadeStart)));
              try {
                player.setVolume(Math.round(fadeBaseVolume * ratio));
              } catch {}
            }
          } else if (isFadingOut) {
            restoreFadeVolume(player);
          }
        } else if (isFadingOut) {
          restoreFadeVolume(player);
        }

        const chapterList = (currentChapters && currentChapters.chapters) || [];
        const chPos = chapterList.length ? findActiveChapterIndex(chapterList, now * 1000) : -1;
        const trackPct = pos >= 0 ? `${(computeTrackProgress(tracks, pos, now) * 100).toFixed(2)}%` : "0%";
        const chPct =
          pos === -1 && chPos >= 0
            ? `${(computeChapterProgress(chapterList[chPos], now * 1000) * 100).toFixed(2)}%`
            : "0%";

        if (pos !== lastActivePos || chPos !== lastActiveChapterPos) {
          lastActivePos = pos;
          lastActiveChapterPos = chPos;
          if (paneEl) {
            let activeEl = null;
            paneEl.querySelectorAll(".vod-music-item").forEach((el) => {
              const isAct = Number(el.dataset.pos) === pos;
              el.classList.toggle("active", isAct);
              if (isAct) {
                el.style.setProperty("--item-progress", trackPct);
                activeEl = el;
              } else {
                el.style.removeProperty("--item-progress");
              }
            });
            paneEl.querySelectorAll(".vod-music-chapter-item").forEach((el) => {
              const isAct = pos === -1 && Number(el.dataset.chapterPos) === chPos;
              el.classList.toggle("active", isAct);
              if (isAct) {
                el.style.setProperty("--item-progress", chPct);
                if (!activeEl) activeEl = el;
              } else {
                el.style.removeProperty("--item-progress");
              }
            });
            if (activeEl && !paneEl.hidden && Date.now() > userScrolledUntil) {
              scrollItemToCenter(paneEl.querySelector(".vod-music-list"), activeEl);
            }
          }
        } else if (paneEl) {
          if (pos >= 0) {
            const activeTrackEl = paneEl.querySelector(`.vod-music-item[data-pos="${pos}"]`);
            if (activeTrackEl) activeTrackEl.style.setProperty("--item-progress", trackPct);
          } else if (chPos >= 0) {
            const activeChEl = paneEl.querySelector(`.vod-music-chapter-item[data-chapter-pos="${chPos}"]`);
            if (activeChEl) activeChEl.style.setProperty("--item-progress", chPct);
          }
        }
      }, 150);
    }

    async function probe(videoId, isSingleVod) {
      if (!isSingleVod || !videoId) {
        reset();
        return false;
      }
      if (videoId === currentVideoId && currentDetail) return true;
      if (probedMissing.has(videoId)) {
        reset();
        return false;
      }
      reset();
      currentVideoId = videoId;

      try {
        const hashes = await loadManifestHashes();
        if (videoId !== currentVideoId) return false;
        if (hashes && !Object.prototype.hasOwnProperty.call(hashes, videoId)) {
          probedMissing.add(videoId);
          return false;
        }
        const res = await fetch(`${musicBaseUrl()}/streams/${encodeURIComponent(videoId)}.json`, {
          cache: "default",
        });
        if (!res.ok) {
          if (res.status === 404) probedMissing.add(videoId);
          return false;
        }
        const detail = await res.json();
        if (videoId !== currentVideoId) return false;
        if (!detail || !Array.isArray(detail.tracks) || detail.tracks.length === 0) {
          probedMissing.add(videoId);
          return false;
        }

        currentDetail = detail;
        if (tabEl) {
          tabEl.textContent = i18nT("vodSetlistTab", { count: detail.tracks.length }, `歌單 (${detail.tracks.length})`);
          tabEl.hidden = false;
        }
        renderPane();
        startPoll();
        if (typeof onHasSetlistChange === "function") onHasSetlistChange(true);
        return true;
      } catch {
        return false;
      }
    }

    return {
      probe,
      reset,
      setChapters,
      hasSetlist: () => Boolean(currentDetail),
    };
  }

  const API = {
    TRACK_START_PAD_SEC,
    TRACK_END_PAD_SEC,
    TRACK_FADEOUT_SEC,
    computeTrackWindow,
    formatTime,
    findActiveTrackIndex,
    findActiveChapterIndex,
    computeTrackProgress,
    computeChapterProgress,
    mergeTimelineItems,
    nextSkipTalkTarget,
    createController,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = API;
  } else {
    root.HoloViewerVodMusicSetlist = API;
  }
})(typeof window !== "undefined" ? window : globalThis);
