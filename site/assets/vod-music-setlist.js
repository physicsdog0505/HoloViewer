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

  function createController(opts) {
    const { tabEl, paneEl, getPlayer, onHasSetlistChange } = opts || {};
    let currentVideoId = null;
    let currentDetail = null;
    let skipTalkEnabled = false;
    let lastActivePos = -1;
    let skipLockUntil = 0;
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
      lastActivePos = -1;
      stopPoll();
      if (tabEl) tabEl.hidden = true;
      if (paneEl) {
        paneEl.hidden = true;
        paneEl.innerHTML = "";
      }
      if (typeof onHasSetlistChange === "function") onHasSetlistChange(false);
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

    function renderPane() {
      if (!paneEl || !currentDetail) return;
      const tracks = currentDetail.tracks || [];
      paneEl.innerHTML = "";

      const controls = document.createElement("div");
      controls.className = "vod-music-controls";

      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "vod-music-btn";
      prevBtn.innerHTML = `<svg width="13" height="13" viewBox="0 0 20 20" style="vertical-align:-2px;margin-right:4px" aria-hidden="true"><rect x="3.2" y="4.8" width="2" height="10.4" rx="1" fill="currentColor"/><path d="M15.8 5.4a1 1 0 0 0-1.52-.85l-7.5 4.6a1 1 0 0 0 0 1.7l7.5 4.6a1 1 0 0 0 1.52-.85V5.4z" fill="currentColor"/></svg><span></span>`;
      prevBtn.querySelector("span").textContent = i18nT("vodPrev", null, "上一首");
      prevBtn.onclick = () => {
        const idx = lastActivePos > 0 ? lastActivePos - 1 : 0;
        if (tracks[idx]) seekToTrack(tracks[idx]);
      };

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "vod-music-btn";
      nextBtn.innerHTML = `<span></span><svg width="13" height="13" viewBox="0 0 20 20" style="vertical-align:-2px;margin-left:4px" aria-hidden="true"><path d="M4.2 5.4a1 1 0 0 1 1.52-.85l7.5 4.6a1 1 0 0 1 0 1.7l-7.5 4.6a1 1 0 0 1-1.52-.85V5.4z" fill="currentColor"/><rect x="14.8" y="4.8" width="2" height="10.4" rx="1" fill="currentColor"/></svg>`;
      nextBtn.querySelector("span").textContent = i18nT("vodNext", null, "下一首");
      nextBtn.onclick = () => {
        const idx = lastActivePos >= 0 && lastActivePos + 1 < tracks.length ? lastActivePos + 1 : 0;
        if (tracks[idx]) seekToTrack(tracks[idx]);
      };

      const skipLabel = document.createElement("label");
      skipLabel.className = "vod-music-skip-toggle";
      const skipChk = document.createElement("input");
      skipChk.type = "checkbox";
      skipChk.checked = skipTalkEnabled;
      skipChk.onchange = () => {
        skipTalkEnabled = skipChk.checked;
      };
      skipLabel.append(skipChk, document.createTextNode(i18nT("vodSkipTalk", null, " Skip 雜談")));

      controls.append(prevBtn, nextBtn, skipLabel);
      paneEl.appendChild(controls);

      const list = document.createElement("div");
      list.className = "vod-music-list";
      tracks.forEach((tr, idx) => {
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

        if (pos !== lastActivePos) {
          lastActivePos = pos;
          if (paneEl) {
            paneEl.querySelectorAll(".vod-music-item").forEach((el) => {
              el.classList.toggle("active", Number(el.dataset.pos) === pos);
            });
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
    nextSkipTalkTarget,
    createController,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = API;
  } else {
    root.HoloViewerVodMusicSetlist = API;
  }
})(typeof window !== "undefined" ? window : globalThis);
