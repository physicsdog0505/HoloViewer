/* Lightweight VOD Setlist Panel for HoloViewer (#595).
 * Only activates in single-stream VOD mode when `/music/v1/streams/{videoId}.json` exists.
 * Preserves PTT, full playback, seek, prev/next, optional skip-talk toggle;
 * no cross-stream auto-advance, no summary or clips (#589).
 */
(function (root) {
  "use strict";

  function formatTime(totalSeconds) {
    const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const mm = String(mins).padStart(2, "0");
    const ss = String(secs).padStart(2, "0");
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function findActiveTrackIndex(tracks, currentTime) {
    const t = Number(currentTime);
    if (!Number.isFinite(t) || !Array.isArray(tracks) || tracks.length === 0) return -1;
    for (let i = 0; i < tracks.length; i++) {
      const tr = tracks[i];
      const start = Number(tr.start_seconds || 0);
      const end = tr.end_seconds !== null && tr.end_seconds !== undefined ? Number(tr.end_seconds) : null;
      if (end !== null) {
        if (t >= start && t < end) return i;
      } else {
        const nextStart = i + 1 < tracks.length ? Number(tracks[i + 1].start_seconds) : Infinity;
        if (t >= start && t < nextStart) return i;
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
      const end = tr.end_seconds !== null && tr.end_seconds !== undefined ? Number(tr.end_seconds) : null;
      const eligible = Boolean(tr.auto_skip_eligible && end !== null);
      if (eligible && t >= end - 0.4) {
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

    function reset() {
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
      skipLockUntil = Date.now() + 1600;
      try {
        player.seekTo(Math.max(0, Math.floor(track.start_seconds || 0)), true);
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
      prevBtn.textContent = "⏮ 上一首";
      prevBtn.onclick = () => {
        const idx = lastActivePos > 0 ? lastActivePos - 1 : 0;
        if (tracks[idx]) seekToTrack(tracks[idx]);
      };

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "vod-music-btn";
      nextBtn.textContent = "下一首 ⏭";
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
      skipLabel.append(skipChk, document.createTextNode(" Skip 雜談"));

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

        if (skipTalkEnabled && Date.now() >= skipLockUntil && pos >= 0) {
          const next = nextSkipTalkTarget(tracks, now, pos);
          if (next) {
            seekToTrack(next);
            return;
          }
        }

        if (pos !== lastActivePos) {
          lastActivePos = pos;
          if (paneEl) {
            paneEl.querySelectorAll(".vod-music-item").forEach((el) => {
              el.classList.toggle("active", Number(el.dataset.pos) === pos);
            });
          }
        }
      }, 450);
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
        const res = await fetch(`${musicBaseUrl()}/streams/${encodeURIComponent(videoId)}.json`, {
          cache: "no-store",
        });
        if (!res.ok) return false;
        const detail = await res.json();
        if (videoId !== currentVideoId) return false;
        if (!detail || !Array.isArray(detail.tracks) || detail.tracks.length === 0) return false;

        currentDetail = detail;
        if (tabEl) {
          tabEl.textContent = `歌單 (${detail.tracks.length})`;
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
