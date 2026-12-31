(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory(root);
  } else {
    root.HoloViewerMixer = factory(root);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (global) {
  "use strict";

  const STORAGE_KEY = "hv_viewer_mixer_v1";
  const STORAGE_VERSION = 1;
  const MAX_STORED_TRACKS = 50;
  const VALID_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];

  function clampInt(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  function clampRatio(val, fallback = 0.25) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0.1, Math.min(0.5, Math.round(n * 100) / 100));
  }

  function computeTrackOutput({
    videoId,
    track,
    anySolo,
    master,
    duckingEnabled,
    duckMainVideoId,
    duckRatio,
  }) {
    const base = clampInt(track?.base, 0, 100, 100);
    const muted = Boolean(track?.muted);
    const solo = Boolean(track?.solo);
    let effective = base;
    if (muted) effective = 0;
    if (anySolo && !solo) effective = 0;
    if (duckingEnabled && duckMainVideoId && videoId !== duckMainVideoId) {
      effective = effective * clampRatio(duckRatio, 0.25);
    }
    const output = Math.round((effective * clampInt(master, 0, 100, 100)) / 100);
    return Math.max(0, Math.min(100, output));
  }

  function loadPersistedState(storage = global.localStorage) {
    const fallback = {
      version: STORAGE_VERSION,
      master: 100,
      duckingEnabled: false,
      duckRatio: 0.25,
      order: [],
      tracks: {},
    };
    try {
      if (!storage) return fallback;
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || parsed.version !== STORAGE_VERSION) {
        return fallback;
      }
      const tracks = {};
      const order = [];
      const rawTracks = parsed.tracks && typeof parsed.tracks === "object" ? parsed.tracks : {};
      const rawOrder = Array.isArray(parsed.order) ? parsed.order : Object.keys(rawTracks);
      for (const vid of rawOrder) {
        if (!/^[A-Za-z0-9_-]{11}$/.test(String(vid || ""))) continue;
        const entry = rawTracks[vid];
        if (!entry || typeof entry !== "object") continue;
        tracks[vid] = {
          base: clampInt(entry.base, 0, 100, 100),
          muted: Boolean(entry.muted),
        };
        if (!order.includes(vid)) order.push(vid);
      }
      for (const [vid, entry] of Object.entries(rawTracks)) {
        if (!/^[A-Za-z0-9_-]{11}$/.test(vid) || tracks[vid]) continue;
        if (!entry || typeof entry !== "object") continue;
        tracks[vid] = {
          base: clampInt(entry.base, 0, 100, 100),
          muted: Boolean(entry.muted),
        };
        order.push(vid);
      }
      const trimmedOrder = order.slice(-MAX_STORED_TRACKS);
      const trimmedTracks = {};
      for (const vid of trimmedOrder) {
        trimmedTracks[vid] = tracks[vid];
      }
      return {
        version: STORAGE_VERSION,
        master: clampInt(parsed.master, 0, 100, 100),
        duckingEnabled: Boolean(parsed.duckingEnabled),
        duckRatio: clampRatio(parsed.duckRatio, 0.25),
        order: trimmedOrder,
        tracks: trimmedTracks,
      };
    } catch {
      return fallback;
    }
  }

  function savePersistedState(state, storage = global.localStorage) {
    try {
      if (!storage) return;
      const trimmedOrder = (state.order || []).slice(-MAX_STORED_TRACKS);
      const tracksOut = {};
      for (const vid of trimmedOrder) {
        const t = state.tracks[vid];
        if (!t) continue;
        tracksOut[vid] = {
          base: clampInt(t.base, 0, 100, 100),
          muted: Boolean(t.muted),
        };
      }
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: STORAGE_VERSION,
          master: clampInt(state.master, 0, 100, 100),
          duckingEnabled: Boolean(state.duckingEnabled),
          duckRatio: clampRatio(state.duckRatio, 0.25),
          order: trimmedOrder,
          tracks: tracksOut,
        })
      );
    } catch {
      // ignore quota / private mode
    }
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function createController(deps) {
    const storage = deps.storage !== undefined ? deps.storage : global.localStorage;
    const persisted = loadPersistedState(storage);

    let master = persisted.master;
    let duckingEnabled = persisted.duckingEnabled;
    let duckRatio = persisted.duckRatio;
    let duckMainVideoId = "";
    let playbackRate = 1;
    let panelOpen = false;
    let popoutWin = null;
    let popoutMode = "";
    let popoutPollTimer = null;
    let homeParentEl = null;
    let homeNextSiblingEl = null;
    let pageUnloadBound = false;

    const trackMap = new Map(); // videoId -> { base, muted, solo }
    const lruOrder = [...persisted.order];
    for (const [vid, t] of Object.entries(persisted.tracks)) {
      trackMap.set(vid, { base: t.base, muted: t.muted, solo: false });
    }

    const panelEl = deps.panelEl || (typeof document !== "undefined" ? document.getElementById("viewerMixerPanel") : null);
    const toggleBtn = deps.toggleBtn || (typeof document !== "undefined" ? document.getElementById("viewerMixerToggle") : null);
    const mobileBarEl = deps.mobileBarEl || (typeof document !== "undefined" ? document.getElementById("viewerMobileMultiBar") : null);
    const mobileToggleBtn = deps.mobileToggleBtn || (typeof document !== "undefined" ? document.getElementById("viewerMobileMixerToggle") : null);

    // Cache DOM refs per track so dragging faders updates smoothly without destroying focused <input>
    let trackDomRefs = new Map();
    let masterDomRefs = null;
    let renderedSig = "";

    function touchVideoOrder(videoId) {
      if (!/^[A-Za-z0-9_-]{11}$/.test(String(videoId || ""))) return;
      const idx = lruOrder.indexOf(videoId);
      if (idx >= 0) lruOrder.splice(idx, 1);
      lruOrder.push(videoId);
      while (lruOrder.length > MAX_STORED_TRACKS) {
        const oldest = lruOrder.shift();
        const activeIds = getActiveStreams().map((s) => s.videoId);
        if (oldest && !activeIds.includes(oldest)) {
          trackMap.delete(oldest);
        }
      }
    }

    function ensureTrack(videoId) {
      const id = String(videoId || "");
      if (!trackMap.has(id)) {
        trackMap.set(id, { base: 100, muted: false, solo: false });
      }
      touchVideoOrder(id);
      return trackMap.get(id);
    }

    function persist() {
      const tracksObj = {};
      for (const [vid, t] of trackMap.entries()) {
        tracksObj[vid] = { base: t.base, muted: t.muted };
      }
      savePersistedState(
        {
          master,
          duckingEnabled,
          duckRatio,
          order: lruOrder,
          tracks: tracksObj,
        },
        storage
      );
    }

    function getActiveStreams() {
      return typeof deps.getStreams === "function" ? deps.getStreams() : [];
    }

    function getPlayers() {
      return typeof deps.getPlayers === "function" ? deps.getPlayers() : [];
    }

    function isMultiActive() {
      const watchMode = typeof deps.getWatchMode === "function" ? deps.getWatchMode() : "single";
      return watchMode === "multi" && getActiveStreams().length >= 2;
    }

    function ensureValidDuckMain() {
      const streams = getActiveStreams();
      if (!streams.length) {
        duckMainVideoId = "";
        return;
      }
      if (duckMainVideoId && streams.some((s) => s.videoId === duckMainVideoId)) {
        return;
      }
      const audioIdx = typeof deps.getAudioMaster === "function" ? deps.getAudioMaster() : 0;
      duckMainVideoId = streams[audioIdx]?.videoId || streams[0]?.videoId || "";
    }

    function hasAnySolo() {
      const streams = getActiveStreams();
      return streams.some((s) => Boolean(trackMap.get(s.videoId)?.solo));
    }

    function getOutputForIndex(index) {
      const streams = getActiveStreams();
      const stream = streams[index];
      if (!stream) return 0;
      ensureValidDuckMain();
      const track = ensureTrack(stream.videoId);
      const anySolo = hasAnySolo();
      const equalAudioAll = typeof deps.getEqualAudioAll === "function" ? deps.getEqualAudioAll() : true;
      const audioMaster = typeof deps.getAudioMaster === "function" ? deps.getAudioMaster() : 0;

      // In single-channel audio mode (!equalAudioAll) when neither explicit Mixer Solo nor Ducking is active,
      // only audioMaster outputs sound while preserving all tracks' base & M states.
      if (!anySolo && !duckingEnabled && !equalAudioAll && index !== audioMaster) {
        return 0;
      }

      return computeTrackOutput({
        videoId: stream.videoId,
        track,
        anySolo,
        master,
        duckingEnabled,
        duckMainVideoId,
        duckRatio,
      });
    }

    function isIndexAudible(index) {
      if (!isMultiActive()) return false;
      if (typeof deps.isConcealed === "function" && deps.isConcealed(index)) return false;
      return getOutputForIndex(index) > 0;
    }

    function applyToPlayerAt(index, { volumeOnly = false, preservePlayerMute = volumeOnly } = {}) {
      const players = getPlayers();
      const streams = getActiveStreams();
      const player = players[index];
      const stream = streams[index];
      if (!player || !stream) return;

      if (!isMultiActive()) {
        return;
      }

      if (typeof deps.isConcealed === "function" && deps.isConcealed(index)) {
        try {
          if (player.isMuted?.() !== true) player.mute?.();
        } catch {
          // ignore
        }
        return;
      }

      const output = getOutputForIndex(index);
      try {
        if (output > 0) {
          player.setVolume?.(output);
          if (!preservePlayerMute && player.isMuted?.() !== false) player.unMute?.();
        } else {
          const track = ensureTrack(stream.videoId);
          // Keep underlying fader volume synced while muted
          player.setVolume?.(Math.round((track.base * master) / 100));
          if (player.isMuted?.() !== true) player.mute?.();
        }
      } catch {
        // ignore player not ready
      }

      if (!volumeOnly) applyPlaybackRateToPlayerAt(index);
    }

    function isLiveStreamAt(index) {
      if (typeof deps.isStreamLive === "function" && deps.isStreamLive(index)) {
        return true;
      }
      const player = getPlayers()[index];
      try {
        const vd = player?.getVideoData?.();
        if (vd && vd.isLive === true) return true;
      } catch {
        // ignore
      }
      return false;
    }

    function applyPlaybackRateToPlayerAt(index) {
      const player = getPlayers()[index];
      if (!player || typeof player.setPlaybackRate !== "function") return;
      if (isLiveStreamAt(index)) return;
      try {
        if (player.getPlaybackRate?.() !== playbackRate) {
          player.setPlaybackRate(playbackRate);
        }
      } catch {
        // ignore unsupported rate
      }
    }

    function applyAllOutputs({ syncExternalUi = true } = {}) {
      if (typeof global !== "undefined") {
        global.__hvMixerPlaybackRate = playbackRate;
      }
      const streams = getActiveStreams();
      if (isMultiActive()) {
        streams.forEach((_, idx) => applyToPlayerAt(idx));
      }
      updateDomValues();
      if (syncExternalUi && typeof deps.onAudioStateChanged === "function") {
        deps.onAudioStateChanged();
      }
    }

    function syncHostAudioFlagsFromMixer() {
      const streams = getActiveStreams();
      const soloIndices = [];
      const mutedIds = new Set();
      streams.forEach((s, i) => {
        const t = ensureTrack(s.videoId);
        if (t.solo) soloIndices.push(i);
        if (t.muted) mutedIds.add(s.videoId);
      });

      if (typeof deps.syncLegacyFlags === "function") {
        if (soloIndices.length === 1) {
          deps.syncLegacyFlags({
            equalAudioAll: false,
            audioMaster: soloIndices[0],
            mutedIds,
          });
        } else {
          deps.syncLegacyFlags({
            equalAudioAll: true,
            audioMaster: soloIndices.length > 1 ? soloIndices[0] : undefined,
            mutedIds,
          });
        }
      }
    }

    // Track mutations from Mixer UI
    function setTrackBase(videoId, nextBase, { preserveMix = false } = {}) {
      const track = ensureTrack(videoId);
      const previousBase = track.base;
      track.base = clampInt(nextBase, 0, 100, 100);
      if (preserveMix) {
        // Change only the selected fader. Leave routing, Solo and Mute untouched.
        persist();
        const index = getActiveStreams().findIndex(s => s.videoId === videoId);
        const raiseFromZero = !track.muted && previousBase === 0 && track.base > 0;
        if (index >= 0) applyToPlayerAt(index, { volumeOnly: true, preservePlayerMute: !raiseFromZero });
        updateDomValues();
        deps.onAudioStateChanged?.();
        return;
      }
      // Spec 4.2: Dragging fader while muted un-mutes and applies new scale
      if (track.muted && track.base > 0) {
        track.muted = false;
      }
      // If user was in initial single-channel mode (no explicit Solo) and drags another track's fader,
      // promote to multi-channel mixing so that track is heard immediately without touching other tracks.
      const streams = getActiveStreams();
      const equalAudioAll = typeof deps.getEqualAudioAll === "function" ? deps.getEqualAudioAll() : true;
      const audioMaster = typeof deps.getAudioMaster === "function" ? deps.getAudioMaster() : 0;
      if (!hasAnySolo() && !equalAudioAll && streams[audioMaster]?.videoId !== videoId) {
        if (typeof deps.syncLegacyFlags === "function") {
          const mutedIds = new Set(streams.filter((s) => ensureTrack(s.videoId).muted).map((s) => s.videoId));
          deps.syncLegacyFlags({ equalAudioAll: true, mutedIds });
        }
      }
      persist();
      applyAllOutputs();
    }

    // Unlike the original toggle, do not promote a single source to a full mix.
    function setIsolatedMute(videoId, muted) {
      const streams = getActiveStreams();
      const index = streams.findIndex(s => s.videoId === videoId);
      if (index < 0) return;
      ensureTrack(videoId).muted = muted;
      const mutedIds = new Set(streams.filter(s => ensureTrack(s.videoId).muted).map(s => s.videoId));
      deps.syncLegacyFlags?.({ mutedIds });
      persist();
      applyToPlayerAt(index, { volumeOnly: true, preservePlayerMute: false });
      updateDomValues();
      deps.onAudioStateChanged?.();
    }

    function clearAllSolo() {
      const streams = getActiveStreams();
      streams.forEach((s) => {
        ensureTrack(s.videoId).solo = false;
      });
      syncHostAudioFlagsFromMixer();
      persist();
      applyAllOutputs();
    }

    function listenOnly(videoId) {
      const streams = getActiveStreams();
      const index = streams.findIndex(s => s.videoId === videoId);
      if (index < 0) return;
      streams.forEach(s => { ensureTrack(s.videoId).solo = s.videoId === videoId; });
      ensureTrack(videoId).muted = false;
      duckMainVideoId = videoId;
      syncHostAudioFlagsFromMixer();
      persist();
      // Silence the previous source before opening the selected channel.
      streams.forEach((_, i) => {
        if (i !== index) applyToPlayerAt(i, { volumeOnly: true });
      });
      applyToPlayerAt(index, { volumeOnly: true, preservePlayerMute: false });
      updateDomValues();
      deps.onAudioStateChanged?.();
    }

    function toggleTrackMute(videoId, forceValue = undefined) {
      const track = ensureTrack(videoId);
      track.muted = forceValue !== undefined ? Boolean(forceValue) : !track.muted;
      persist();
      syncHostAudioFlagsFromMixer();
      applyAllOutputs();
      return track.muted;
    }

    function toggleTrackSolo(videoId, forceValue = undefined) {
      const track = ensureTrack(videoId);
      const wasAnySolo = hasAnySolo();
      const equalAudioAll = typeof deps.getEqualAudioAll === "function" ? deps.getEqualAudioAll() : true;
      // If currently in single-channel mode (!equalAudioAll, no explicit solo yet) and user clicks S on a track,
      // activate explicit Solo on ONLY that track; when they later un-click S, return cleanly to full multi-track mix!
      if (!wasAnySolo && !equalAudioAll && typeof deps.syncLegacyFlags === "function") {
        const mutedIds = new Set(getActiveStreams().filter((s) => ensureTrack(s.videoId).muted).map((s) => s.videoId));
        deps.syncLegacyFlags({ equalAudioAll: true, mutedIds });
      }
      track.solo = forceValue !== undefined ? Boolean(forceValue) : !track.solo;
      syncHostAudioFlagsFromMixer();
      applyAllOutputs();
      return track.solo;
    }

    function setMasterVolume(nextMaster) {
      master = clampInt(nextMaster, 0, 100, 100);
      persist();
      applyAllOutputs();
    }

    function setDucking({ enabled, mainVideoId, ratio } = {}) {
      if (enabled !== undefined) {
        duckingEnabled = Boolean(enabled);
        if (duckingEnabled) {
          // Clear single-channel lock / Solo so background tracks play at ducked ratio
          for (const s of getActiveStreams()) {
            ensureTrack(s.videoId).solo = false;
          }
          if (typeof deps.syncLegacyFlags === "function") {
            const mutedIds = new Set(getActiveStreams().filter((s) => ensureTrack(s.videoId).muted).map((s) => s.videoId));
            deps.syncLegacyFlags({ equalAudioAll: true, mutedIds });
          }
        }
      }
      if (mainVideoId !== undefined && mainVideoId) {
        duckMainVideoId = String(mainVideoId);
        const idx = getActiveStreams().findIndex((s) => s.videoId === duckMainVideoId);
        if (idx >= 0 && typeof deps.syncLegacyFlags === "function") {
          deps.syncLegacyFlags({ audioMaster: idx });
        }
      }
      if (ratio !== undefined) {
        duckRatio = clampRatio(ratio, 0.25);
      }
      ensureValidDuckMain();
      persist();
      applyAllOutputs();
    }

    function setPlaybackRate(nextRate) {
      const n = Number(nextRate);
      if (!VALID_RATES.includes(n)) return;
      playbackRate = n;
      if (typeof global !== "undefined") {
        global.__hvMixerPlaybackRate = playbackRate;
      }
      getActiveStreams().forEach((_, idx) => applyPlaybackRateToPlayerAt(idx));
      updateDomValues();
    }

    function resetAll() {
      master = 100;
      duckingEnabled = false;
      duckRatio = 0.25;
      playbackRate = 1;
      for (const s of getActiveStreams()) {
        const t = ensureTrack(s.videoId);
        t.base = 100;
        t.muted = false;
        t.solo = false;
      }
      if (typeof deps.syncLegacyFlags === "function") {
        deps.syncLegacyFlags({ equalAudioAll: true, mutedIds: new Set() });
      }
      persist();
      applyAllOutputs();
    }

    // Two-way hooks called from existing viewer-standalone controls (#equalAudioGroup, .player-audio-pick, KeyM)
    function handleExternalEqualModeChange(allOn) {
      const streams = getActiveStreams();
      streams.forEach((s) => {
        const t = ensureTrack(s.videoId);
        t.solo = false;
        if (allOn) t.muted = false;
      });
      persist();
      applyAllOutputs();
    }

    function handleExternalFocusAudioOnIndex(index, { equalModeAll = false } = {}) {
      const streams = getActiveStreams();
      const stream = streams[index];
      if (!stream) return;
      if (equalModeAll) {
        // If any Solo was active, clear Solo first or toggle M directly
        if (hasAnySolo()) {
          streams.forEach((s) => {
            ensureTrack(s.videoId).solo = false;
          });
        }
        toggleTrackMute(stream.videoId);
        return;
      }
      // Single-voice mode: clear any explicit Solo on other tracks, ensure target is unmuted, focus audioMaster
      streams.forEach((s, i) => {
        const t = ensureTrack(s.videoId);
        t.solo = false;
        if (i === index && t.muted) {
          t.muted = false;
        }
      });
      duckMainVideoId = stream.videoId;
      persist();
      applyAllOutputs();
    }

    function handleExternalAudioMasterChange(index) {
      const streams = getActiveStreams();
      const stream = streams[index];
      if (!stream) return;
      if (hasAnySolo()) {
        streams.forEach((s, i) => {
          ensureTrack(s.videoId).solo = i === index;
        });
      }
      if (!duckingEnabled) {
        duckMainVideoId = stream.videoId;
      }
      applyAllOutputs();
    }

    function handleKeyboardMuteToggle(index) {
      const streams = getActiveStreams();
      const target = streams[index] || streams[0];
      if (!target) return false;
      return toggleTrackMute(target.videoId);
    }

    // 200x200px minimum video grid safety guard (Spec 0.3 & 4.2)
    function enforceMinPlayerGeometry() {
      if (typeof document === "undefined") return;
      const dockedOpen = panelOpen && isMultiActive() && !isPoppedOut();
      document.body.classList.toggle("mixer-open", dockedOpen);
      if (!dockedOpen || !panelEl) {
        panelEl?.classList.remove("is-compact");
        return;
      }
      const hosts = document.querySelectorAll(
        "#stage .player-card:not(.viewer-hidden):not([hidden]) .player-host"
      );
      let tooShort = false;
      hosts.forEach((h) => {
        const rect = h.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && rect.height < 208) {
          tooShort = true;
        }
      });
      panelEl.classList.toggle("is-compact", tooShort);
    }

    function isPoppedOut() {
      return Boolean(popoutWin && !popoutWin.closed);
    }

    function copyStylesToPopout(targetWin) {
      const targetDoc = targetWin.document;
      const srcHtml = document.documentElement;
      if (srcHtml.dataset.theme) {
        targetDoc.documentElement.dataset.theme = srcHtml.dataset.theme;
      }
      targetDoc.title = "🎚 音控台 · HoloDocchi";
      if (targetDoc.body) {
        targetDoc.body.className = "mixer-popout-body";
      }
      // 1. Adopt same-origin stylesheets immediately via Constructable Stylesheets (instant, works on about:blank & PiP)
      try {
        if (typeof targetWin.CSSStyleSheet === "function" && "adoptedStyleSheets" in targetDoc) {
          const adopted = [];
          for (const sheet of document.styleSheets) {
            try {
              if (!sheet.href) continue;
              const u = new URL(sheet.href, global.location.href);
              if (u.origin !== global.location.origin) continue;
              const rulesText = Array.from(sheet.cssRules || [])
                .map((r) => r.cssText)
                .join("\n");
              if (!rulesText) continue;
              const cloned = new targetWin.CSSStyleSheet();
              cloned.replaceSync(rulesText);
              adopted.push(cloned);
            } catch {
              // skip unreadable stylesheet
            }
          }
          if (adopted.length) {
            targetDoc.adoptedStyleSheets = adopted;
          }
        }
      } catch {
        // fall through to <link> tags
      }
      // 2. Also append <link rel="stylesheet"> tags for browsers without cross-window adoptedStyleSheets
      const links = document.querySelectorAll('link[rel="stylesheet"]');
      links.forEach((lnk) => {
        if (!lnk.href) return;
        const copy = targetDoc.createElement("link");
        copy.rel = "stylesheet";
        copy.href = lnk.href;
        targetDoc.head.appendChild(copy);
      });
    }

    function isMobileViewport() {
      try {
        if (global.matchMedia && global.matchMedia("(max-width: 760px)").matches) return true;
      } catch {
        // ignore
      }
      return false;
    }

    function computePopoutDimensions(streamCount) {
      const count = Math.max(2, Number(streamCount) || 2);
      const availW = (global.screen && Number(global.screen.availWidth)) || 1280;
      const availH = (global.screen && Number(global.screen.availHeight)) || 800;
      const neededW = count * 97 + 148;
      const width = Math.min(Math.max(540, neededW), Math.min(1080, Math.max(540, availW - 80)));
      const height = Math.min(520, Math.max(460, availH - 120));
      return { width, height };
    }

    function dockPopout({ keepOpen = false } = {}) {
      if (popoutPollTimer) {
        global.clearInterval(popoutPollTimer);
        popoutPollTimer = null;
      }
      const prevWin = popoutWin;
      popoutWin = null;
      popoutMode = "";

      if (panelEl && homeParentEl && panelEl.parentElement !== homeParentEl) {
        try {
          if (homeNextSiblingEl && homeNextSiblingEl.parentElement === homeParentEl) {
            homeParentEl.insertBefore(panelEl, homeNextSiblingEl);
          } else {
            homeParentEl.appendChild(panelEl);
          }
        } catch {
          // ignore
        }
      }
      panelEl?.classList.remove("is-popout");
      if (prevWin && !prevWin.closed) {
        try {
          prevWin.close();
        } catch {
          // ignore
        }
      }
      panelOpen = Boolean(keepOpen) && isMultiActive();
      updateDomValues();
    }

    async function openPopout() {
      if (!isMultiActive() || !panelEl || typeof document === "undefined") return false;
      if (isPoppedOut()) {
        try {
          popoutWin.focus();
        } catch {
          // ignore
        }
        return true;
      }

      if (!homeParentEl && panelEl.parentElement) {
        homeParentEl = panelEl.parentElement;
        homeNextSiblingEl = panelEl.nextSibling;
      } else if (panelEl.parentElement === homeParentEl) {
        homeNextSiblingEl = panelEl.nextSibling;
      }

      const { width: desiredW, height: desiredH } = computePopoutDimensions(getActiveStreams().length);

      let win = null;
      let mode = "";
      if (
        global.documentPictureInPicture &&
        typeof global.documentPictureInPicture.requestWindow === "function"
      ) {
        try {
          win = await global.documentPictureInPicture.requestWindow({
            width: desiredW,
            height: desiredH,
          });
          mode = "pip";
        } catch {
          win = null;
        }
      }
      if (!win && typeof global.open === "function") {
        try {
          win = global.open(
            "",
            "holodocchi-viewer-mixer",
            `popup=yes,width=${desiredW},height=${desiredH},resizable=yes,scrollbars=no`
          );
          if (win) mode = "popup";
        } catch {
          win = null;
        }
      }

      if (!win || !win.document || !win.document.body) {
        // Only if browser completely blocks popout windows, fall back to in-page panel so feature stays usable
        panelOpen = true;
        updateDomValues();
        return false;
      }

      popoutWin = win;
      popoutMode = mode;
      panelOpen = true;
      copyStylesToPopout(win);
      win.document.body.replaceChildren(panelEl);
      panelEl.hidden = false;
      panelEl.classList.add("is-popout");
      panelEl.classList.remove("is-compact");

      const handlePopoutClosed = () => {
        if (popoutWin === win) {
          dockPopout({ keepOpen: false });
        }
      };
      win.addEventListener("pagehide", handlePopoutClosed, { once: true });
      win.addEventListener("beforeunload", handlePopoutClosed, { once: true });
      if (popoutPollTimer) global.clearInterval(popoutPollTimer);
      popoutPollTimer = global.setInterval(() => {
        if (!popoutWin || popoutWin.closed) {
          dockPopout({ keepOpen: false });
        }
      }, 500);

      if (!pageUnloadBound && typeof global.addEventListener === "function") {
        pageUnloadBound = true;
        global.addEventListener("pagehide", () => {
          if (popoutWin && !popoutWin.closed) {
            try {
              popoutWin.close();
            } catch {
              // ignore
            }
          }
        });
      }

      updateDomValues();
      return true;
    }

    function bindFaderInteractions(inputEl, onDeltaValue, getCurrentValue) {
      inputEl.addEventListener(
        "wheel",
        (ev) => {
          ev.preventDefault();
          const step = ev.shiftKey ? 2 : 4;
          const dir = ev.deltaY < 0 ? 1 : -1;
          onDeltaValue(getCurrentValue() + dir * step);
        },
        { passive: false }
      );

      inputEl.addEventListener("keydown", (ev) => {
        const cur = getCurrentValue();
        if (ev.key === "ArrowUp" || ev.key === "ArrowRight") {
          ev.preventDefault();
          onDeltaValue(cur + 1);
        } else if (ev.key === "ArrowDown" || ev.key === "ArrowLeft") {
          ev.preventDefault();
          onDeltaValue(cur - 1);
        } else if (ev.key === "PageUp") {
          ev.preventDefault();
          onDeltaValue(cur + 10);
        } else if (ev.key === "PageDown") {
          ev.preventDefault();
          onDeltaValue(cur - 10);
        } else if (ev.key === "Home") {
          ev.preventDefault();
          onDeltaValue(0);
        } else if (ev.key === "End") {
          ev.preventDefault();
          onDeltaValue(100);
        }
      });
    }

    function updateDomValues() {
      const multi = isMultiActive();
      if (!multi && isPoppedOut()) {
        dockPopout({ keepOpen: false });
        return;
      }
      const popped = isPoppedOut();
      if (toggleBtn) {
        toggleBtn.hidden = !multi;
        toggleBtn.classList.toggle("active", (panelOpen || popped) && multi);
        toggleBtn.setAttribute("aria-expanded", String((panelOpen || popped) && multi));
        toggleBtn.textContent = popped ? "🎚 音控台（獨立視窗）" : "🎚 音控台";
      }
      if (mobileBarEl) {
        mobileBarEl.hidden = !multi;
      }
      if (mobileToggleBtn) {
        mobileToggleBtn.classList.toggle("active", panelOpen && multi);
        mobileToggleBtn.setAttribute("aria-expanded", String(panelOpen && multi));
      }
      if (!panelEl) return;

      const showPanel = (panelOpen || popped) && multi;
      panelEl.hidden = !showPanel;
      if (typeof deps.onTrayVisibilityChange === "function") {
        deps.onTrayVisibilityChange();
      }
      if (!showPanel) {
        enforceMinPlayerGeometry();
        return;
      }

      const streams = getActiveStreams();
      ensureValidDuckMain();
      const sig = streams.map((s) => `${s.videoId}:${s.label || ""}:${s.avatarUrl || ""}`).join("|");
      if (sig !== renderedSig) {
        rebuildPanelDom();
      }

      const countBadge = panelEl.querySelector("#mixerTrackCountBadge");
      if (countBadge) countBadge.textContent = `${streams.length} 軌`;

      const anySolo = hasAnySolo();
      const equalAudioAll = typeof deps.getEqualAudioAll === "function" ? deps.getEqualAudioAll() : true;
      const audioMaster = typeof deps.getAudioMaster === "function" ? deps.getAudioMaster() : 0;

      const duckChk = panelEl.querySelector("#mixerDuckCheckbox");
      if (duckChk) duckChk.checked = duckingEnabled;
      const duckSel = panelEl.querySelector("#mixerDuckMainSelect");
      if (duckSel && duckSel.value !== duckMainVideoId) duckSel.value = duckMainVideoId;
      const duckRange = panelEl.querySelector("#mixerDuckRatioInput");
      if (duckRange) {
        duckRange.value = String(Math.round(duckRatio * 100));
        duckRange.disabled = !duckingEnabled;
      }
      if (duckSel) duckSel.disabled = !duckingEnabled;
      const duckOut = panelEl.querySelector("#mixerDuckRatioValue");
      if (duckOut) duckOut.textContent = `${Math.round(duckRatio * 100)}%`;
      const footBar = panelEl.querySelector(".viewer-mixer-foot");
      if (footBar) footBar.classList.toggle("is-duck-active", duckingEnabled);
      panelEl.classList.toggle("is-ducking-on", duckingEnabled);
      const rateSel = panelEl.querySelector("#mixerRateSelect");
      if (rateSel) rateSel.value = String(playbackRate);

      streams.forEach((stream, idx) => {
        const refs = trackDomRefs.get(stream.videoId);
        if (!refs) return;
        const t = ensureTrack(stream.videoId);
        const out = getOutputForIndex(idx);
        const suppressedBySingle = !anySolo && !duckingEnabled && !equalAudioAll && idx !== audioMaster;
        const suppressedBySolo = anySolo && !t.solo;
        const isMain = duckMainVideoId === stream.videoId;
        const isSilenced = t.muted || suppressedBySolo || suppressedBySingle;

        refs.strip.classList.toggle("is-muted", isSilenced);
        refs.strip.classList.toggle("is-solo", t.solo);
        refs.strip.classList.toggle("is-duck-main", duckingEnabled && isMain);

        if ((refs.fader.ownerDocument || document).activeElement !== refs.fader) {
          refs.fader.value = String(t.base);
        }
        refs.faderShell.style.setProperty("--fader-pct", `${t.base}%`);
        refs.faderShell.style.setProperty("--out-pct", `${out}%`);
        refs.fader.setAttribute("aria-valuenow", String(t.base));
        refs.fader.setAttribute("aria-valuetext", `${t.base}%（實際輸出 ${out}%）`);
        refs.pct.textContent = `${t.base}%`;
        refs.subPct.textContent = t.muted
          ? "已靜音"
          : suppressedBySolo || suppressedBySingle
            ? "未發聲"
            : out !== t.base
              ? `輸出 ${out}%`
              : "直出";

        refs.muteBtn.classList.toggle("active", t.muted);
        refs.muteBtn.setAttribute("aria-pressed", String(t.muted));
        refs.soloBtn.classList.toggle("active", t.solo);
        refs.soloBtn.setAttribute("aria-pressed", String(t.solo));
        refs.headBtn.setAttribute("aria-pressed", String(duckingEnabled && isMain));
        refs.headBtn.title = duckingEnabled
          ? isMain
            ? `${stream.label || vid}（目前主聲道）`
            : `點擊將 ${stream.label || vid} 設為主聲道`
          : stream.label || vid;
        refs.mainBadge.hidden = !(duckingEnabled && isMain);
      });

      if (masterDomRefs) {
        if ((masterDomRefs.fader.ownerDocument || document).activeElement !== masterDomRefs.fader) {
          masterDomRefs.fader.value = String(master);
        }
        masterDomRefs.faderShell.style.setProperty("--fader-pct", `${master}%`);
        masterDomRefs.fader.setAttribute("aria-valuenow", String(master));
        masterDomRefs.pct.textContent = `${master}%`;
      }

      enforceMinPlayerGeometry();
    }

    function buildFaderShell(faderInput, initialPct) {
      const shell = el("div", "viewer-mixer-fader-shell");
      shell.style.setProperty("--fader-pct", `${initialPct}%`);

      const scale = el("div", "viewer-mixer-fader-scale");
      scale.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 5; i += 1) {
        scale.appendChild(el("span", "viewer-mixer-tick"));
      }

      const rail = el("div", "viewer-mixer-fader-rail");
      rail.setAttribute("aria-hidden", "true");
      const fill = el("div", "viewer-mixer-fader-fill");
      rail.appendChild(fill);

      shell.append(scale, rail, faderInput);
      return shell;
    }

    function rebuildPanelDom() {
      if (!panelEl) return;
      const streams = getActiveStreams();
      ensureValidDuckMain();
      renderedSig = streams.map((s) => `${s.videoId}:${s.label || ""}:${s.avatarUrl || ""}`).join("|");
      trackDomRefs = new Map();
      masterDomRefs = null;
      panelEl.replaceChildren();

      // Zone 1: Clean Apple-style Top Header Bar
      const head = el("div", "viewer-mixer-head");
      const titleWrap = el("div", "viewer-mixer-title-group");
      const brandDot = el("span", "viewer-mixer-brand-dot", "🎚");
      brandDot.setAttribute("aria-hidden", "true");
      titleWrap.append(brandDot, el("strong", "viewer-mixer-title", "音控台"));
      const countBadge = el("span", "viewer-mixer-count-pill", `${streams.length} 軌`);
      countBadge.id = "mixerTrackCountBadge";
      titleWrap.appendChild(countBadge);

      const rightActions = el("div", "viewer-mixer-head-actions");
      const rateLabel = el("label", "viewer-mixer-rate-label");
      rateLabel.appendChild(el("span", "", "VOD 倍速"));
      const rateSelect = document.createElement("select");
      rateSelect.id = "mixerRateSelect";
      rateSelect.className = "viewer-mixer-select";
      rateSelect.setAttribute("aria-label", "多視角 VOD 同步倍速");
      for (const r of VALID_RATES) {
        const opt = el("option", "", `${r}x`);
        opt.value = String(r);
        if (r === playbackRate) opt.selected = true;
        rateSelect.appendChild(opt);
      }
      rateSelect.addEventListener("change", () => setPlaybackRate(Number(rateSelect.value)));
      rateLabel.appendChild(rateSelect);

      const resetBtn = el("button", "viewer-mixer-action-btn", "重設");
      resetBtn.type = "button";
      resetBtn.title = "將所有軌道與主音量恢復預設";
      resetBtn.addEventListener("click", resetAll);

      const closeBtn = el("button", "viewer-mixer-action-btn viewer-mixer-close-btn", "關閉");
      closeBtn.type = "button";
      closeBtn.addEventListener("click", () => {
        if (isPoppedOut()) dockPopout({ keepOpen: false });
        else setOpen(false);
      });

      if (deps.openControls && global.createHoloViewerControls && global.crypto?.randomUUID && global.HOLOVIEWER_AGENT_FLAGS?.showHumanButtons === true) {
        head.style.flexWrap = "wrap";
        rightActions.style.flexWrap = "wrap";
        rightActions.style.maxWidth = "100%";
        const independent = el("button", resetBtn.className, "分開調整");
        independent.type = "button";
        independent.addEventListener("click", () => deps.openControls(independent.ownerDocument));
        rightActions.append(independent);
      }
      rightActions.append(rateLabel, resetBtn, closeBtn);
      head.append(titleWrap, rightActions);
      panelEl.appendChild(head);

      // Zone 2: Unified Studio Channel Strips Console Rack (zero gap between channels)
      const body = el("div", "viewer-mixer-strips");
      const deckInner = el("div", "viewer-mixer-deck-inner");
      const channelRack = el("div", "viewer-mixer-rack");

      streams.forEach((stream, idx) => {
        const vid = stream.videoId;
        const t = ensureTrack(vid);
        const accent =
          typeof deps.getStreamAccent === "function" ? deps.getStreamAccent(stream) : "#6faec9";
        const avatarUrl =
          typeof deps.getStreamAvatar === "function" ? deps.getStreamAvatar(stream) : "";

        const strip = el("div", "viewer-mixer-strip");
        strip.dataset.videoId = vid;
        if (/^#[0-9a-fA-F]{6}$/.test(String(accent || ""))) {
          strip.style.setProperty("--mixer-accent", accent);
        }

        const top = el("button", "viewer-mixer-strip-top viewer-mixer-head-btn");
        top.type = "button";
        top.setAttribute("aria-label", `${stream.label || vid} 頻道`);
        top.addEventListener("click", () => {
          if (duckingEnabled) {
            setDucking({ mainVideoId: vid });
          }
        });

        const avWrap = el("span", "viewer-mixer-avatar-wrap");
        const av = el("span", "viewer-mixer-avatar");
        if (avatarUrl) {
          const img = document.createElement("img");
          img.src = avatarUrl;
          img.alt = "";
          img.loading = "lazy";
          img.addEventListener("error", () => {
            av.replaceChildren(el("span", "", [...String(stream.label || "H")][0] || "H"));
          });
          av.appendChild(img);
        } else {
          av.appendChild(el("span", "", [...String(stream.label || "H")][0] || "H"));
        }

        const mainBadge = el("span", "viewer-mixer-main-crown");
        mainBadge.hidden = true;
        mainBadge.setAttribute("aria-label", "MAIN");
        const svgNS = "http://www.w3.org/2000/svg";
        const crownSvg = document.createElementNS(svgNS, "svg");
        crownSvg.setAttribute("viewBox", "0 0 16 16");
        crownSvg.setAttribute("width", "11");
        crownSvg.setAttribute("height", "11");
        crownSvg.setAttribute("aria-hidden", "true");
        const crownPath = document.createElementNS(svgNS, "path");
        crownPath.setAttribute("fill", "currentColor");
        crownPath.setAttribute("d", "M2 12.5h12l-1-7-3 2.5L8 3.5 6 8 3 5.5l-1 7z");
        crownSvg.appendChild(crownPath);
        mainBadge.appendChild(crownSvg);

        avWrap.append(av, mainBadge);
        const nameEl = el("span", "viewer-mixer-name", stream.label || `視角 ${idx + 1}`);
        top.append(avWrap, nameEl);

        const faderWrap = el("div", "viewer-mixer-fader-wrap");
        const fader = document.createElement("input");
        fader.type = "range";
        fader.className = "viewer-mixer-fader";
        fader.min = "0";
        fader.max = "100";
        fader.step = "1";
        fader.value = String(t.base);
        fader.setAttribute("aria-orientation", "vertical");
        fader.setAttribute("aria-label", `${stream.label || `視角 ${idx + 1}`} 音量推桿`);
        fader.setAttribute("aria-valuemin", "0");
        fader.setAttribute("aria-valuemax", "100");
        fader.setAttribute("aria-valuenow", String(t.base));
        fader.addEventListener("input", () => setTrackBase(vid, Number(fader.value)));
        bindFaderInteractions(
          fader,
          (nextVal) => setTrackBase(vid, nextVal),
          () => ensureTrack(vid).base
        );
        const faderShell = buildFaderShell(fader, t.base);
        faderWrap.appendChild(faderShell);

        const readout = el("div", "viewer-mixer-readout");
        const pct = el("output", "viewer-mixer-pct", `${t.base}%`);
        const subPct = el("small", "viewer-mixer-subpct", "直出");
        readout.append(pct, subPct);

        const btnRow = el("div", "viewer-mixer-ms-row");
        const muteBtn = el("button", "viewer-mixer-ms-btn is-m", "M");
        muteBtn.type = "button";
        muteBtn.title = "靜音此軌 (Mute)";
        muteBtn.setAttribute("aria-label", `${stream.label || vid} 靜音`);
        muteBtn.addEventListener("click", () => toggleTrackMute(vid));

        const soloBtn = el("button", "viewer-mixer-ms-btn is-s", "S");
        soloBtn.type = "button";
        soloBtn.title = "獨奏此軌 (Solo)";
        soloBtn.setAttribute("aria-label", `${stream.label || vid} 獨奏`);
        soloBtn.addEventListener("click", () => toggleTrackSolo(vid));

        btnRow.append(muteBtn, soloBtn);
        strip.append(top, faderWrap, readout, btnRow);
        channelRack.appendChild(strip);

        trackDomRefs.set(vid, { strip, fader, faderShell, pct, subPct, muteBtn, soloBtn, headBtn: top, mainBadge });
      });

      deckInner.appendChild(channelRack);

      // Dedicated Master Bus Strip (sits right beside the unified channel rack)
      const masterStrip = el("div", "viewer-mixer-strip is-master");
      const masterTop = el("div", "viewer-mixer-strip-top");
      const masterBadge = el("span", "viewer-mixer-master-badge", "BUS");
      masterTop.append(
        masterBadge,
        el("strong", "viewer-mixer-master-title", "MASTER"),
        el("small", "viewer-mixer-master-sub", "總音量")
      );

      const masterFaderWrap = el("div", "viewer-mixer-fader-wrap");
      const masterFader = document.createElement("input");
      masterFader.type = "range";
      masterFader.className = "viewer-mixer-fader is-master-fader";
      masterFader.min = "0";
      masterFader.max = "100";
      masterFader.step = "1";
      masterFader.value = String(master);
      masterFader.setAttribute("aria-orientation", "vertical");
      masterFader.setAttribute("aria-label", "Master 總音量推桿");
      masterFader.setAttribute("aria-valuemin", "0");
      masterFader.setAttribute("aria-valuemax", "100");
      masterFader.setAttribute("aria-valuenow", String(master));
      masterFader.addEventListener("input", () => setMasterVolume(Number(masterFader.value)));
      bindFaderInteractions(
        masterFader,
        (nextVal) => setMasterVolume(nextVal),
        () => master
      );
      const masterFaderShell = buildFaderShell(masterFader, master);
      masterFaderWrap.appendChild(masterFaderShell);

      const masterReadout = el("div", "viewer-mixer-readout");
      const masterPct = el("output", "viewer-mixer-pct", `${master}%`);
      const masterHint = el("small", "viewer-mixer-subpct", "等比縮放");
      masterReadout.append(masterPct, masterHint);
      const masterFootTag = el("div", "viewer-mixer-master-foot", "MAIN OUT");
      masterStrip.append(masterTop, masterFaderWrap, masterReadout, masterFootTag);
      deckInner.appendChild(masterStrip);

      body.appendChild(deckInner);
      masterDomRefs = { strip: masterStrip, fader: masterFader, faderShell: masterFaderShell, pct: masterPct };
      panelEl.appendChild(body);

      // Zone 3: Clean Dedicated Bottom Ducking Dock Bar
      const foot = el("div", "viewer-mixer-foot");
      const duckToggleLabel = el("label", "viewer-mixer-duck-toggle");
      const duckChk = document.createElement("input");
      duckChk.type = "checkbox";
      duckChk.id = "mixerDuckCheckbox";
      duckChk.className = "viewer-mixer-switch";
      duckChk.checked = duckingEnabled;
      duckChk.addEventListener("change", () => setDucking({ enabled: duckChk.checked }));
      duckToggleLabel.append(duckChk, el("span", "", "主聲道降音"));

      const mainSelect = document.createElement("select");
      mainSelect.id = "mixerDuckMainSelect";
      mainSelect.className = "viewer-mixer-select viewer-mixer-duck-select";
      mainSelect.setAttribute("aria-label", "選擇主聲道");
      streams.forEach((s, idx) => {
        const opt = el("option", "", `${idx + 1}. ${s.label || s.videoId}`);
        opt.value = s.videoId;
        if (s.videoId === duckMainVideoId) opt.selected = true;
        mainSelect.appendChild(opt);
      });
      mainSelect.addEventListener("change", () => setDucking({ mainVideoId: mainSelect.value }));

      const ratioWrap = el("label", "viewer-mixer-ratio-label");
      ratioWrap.appendChild(el("span", "", "背景比例"));
      const ratioInput = document.createElement("input");
      ratioInput.type = "range";
      ratioInput.id = "mixerDuckRatioInput";
      ratioInput.min = "10";
      ratioInput.max = "50";
      ratioInput.step = "5";
      ratioInput.value = String(Math.round(duckRatio * 100));
      ratioInput.setAttribute("aria-label", "背景視角降音比例");
      const ratioVal = el("output", "viewer-mixer-ratio-out", `${Math.round(duckRatio * 100)}%`);
      ratioVal.id = "mixerDuckRatioValue";
      ratioInput.addEventListener("input", () => {
        setDucking({ ratio: Number(ratioInput.value) / 100 });
      });
      ratioWrap.append(ratioInput, ratioVal);

      foot.append(duckToggleLabel, mainSelect, ratioWrap);
      panelEl.appendChild(foot);
    }

    function setOpen(next) {
      panelOpen = Boolean(next) && isMultiActive();
      updateDomValues();
    }

    function toggleOpen() {
      if (isPoppedOut()) {
        dockPopout({ keepOpen: false });
        return;
      }
      if (!isMobileViewport()) {
        if (panelOpen) {
          setOpen(false);
        } else {
          void openPopout();
        }
        return;
      }
      setOpen(!panelOpen);
    }

    if (toggleBtn) {
      toggleBtn.addEventListener("click", toggleOpen);
    }
    if (mobileToggleBtn) {
      mobileToggleBtn.addEventListener("click", () => setOpen(!panelOpen));
    }

    return {
      isOpen: () => panelOpen,
      isPoppedOut,
      getPopoutMode: () => popoutMode,
      openPopout,
      dockPopout,
      setOpen,
      toggleOpen,
      getMasterVolume: () => master,
      setMasterVolume,
      getPlaybackRate: () => playbackRate,
      setPlaybackRate,
      getTrackState: (vid) => ({ ...ensureTrack(vid) }),
      setTrackBase,
      prepareQuietTrack(videoId) {
        const track = ensureTrack(videoId);
        track.solo = false;
        track.muted = true;
      },
      setIsolatedMute,
      clearAllSolo,
      hasAnySolo,
      listenOnly,
      toggleTrackMute,
      toggleTrackSolo,
      getDuckingState: () => ({
        enabled: duckingEnabled,
        mainVideoId: duckMainVideoId,
        ratio: duckRatio,
      }),
      setDucking,
      resetAll,
      getOutputForIndex,
      isIndexAudible,
      applyToPlayerAt,
      applyAllOutputs,
      handleExternalEqualModeChange,
      handleExternalFocusAudioOnIndex,
      handleExternalAudioMasterChange,
      handleKeyboardMuteToggle,
      refreshUi: updateDomValues,
      enforceMinPlayerGeometry,
    };
  }

  return {
    STORAGE_KEY,
    STORAGE_VERSION,
    MAX_STORED_TRACKS,
    VALID_RATES,
    computeTrackOutput,
    loadPersistedState,
    savePersistedState,
    createController,
  };
});
