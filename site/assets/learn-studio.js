(function () {
  "use strict";

  const Core = window.HoloLearnSrsCore;

  const DECK_FILTERS = [
    { id: "all", label: "全部" },
    { id: "due", label: "到期與錯題" },
    { id: "n5", label: "N5 基礎" },
    { id: "n4", label: "N4 進階實況" },
    { id: "stream", label: "直播口語" },
    { id: "glossary", label: "Hololive 用語" }
  ];

  const LISTENING_MODES = [
    { id: "mcq", label: "盲聽四選一" },
    { id: "cloze", label: "關鍵詞聽寫／填空" },
    { id: "blind", label: "盲聽挑戰模式" }
  ];

  const LISTENING_FILTERS = [
    { id: "all", label: "全部" },
    { id: "mistakes", label: "只練錯題" },
    { id: "n5", label: "N5 基礎" },
    { id: "n4", label: "N4 進階" },
    { id: "stream", label: "直播原音片段" }
  ];

  const state = {
    initialized: false,
    assetConfig: null,
    flashcardRoot: null,
    listeningRoot: null,
    onOpenLesson: null,

    srsMap: {},
    mistakeSet: new Set(),
    dailyState: {},

    flashcards: {
      loaded: false,
      loading: false,
      error: null,
      allCards: [],
      units: [],
      deck: "all",
      unit: "all",
      query: "",
      showReading: true,
      autoSpeak: false,
      queue: [],
      index: 0,
      flipped: false,
      feedbackMsg: ""
    },

    listening: {
      loaded: false,
      loading: false,
      error: null,
      allDrills: [],
      mode: "mcq",
      mcqSubMode: "zh",
      filter: "all",
      queue: [],
      index: 0,
      speed: 1.0,
      answered: false,
      selectedChoiceIdx: -1,
      clozeInput: "",
      clozeResult: null,
      blindRevealed: false,
      seedCounter: 1
    },

    yt: {
      apiPromise: null,
      player: null,
      playerReady: false,
      currentVideoId: null,
      clipStart: 0,
      clipEnd: null,
      seekGuardUntil: 0,
      pollTimer: null,
      pendingPlay: null
    }
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function clearNode(node) {
    if (node) {
      node.replaceChildren();
    }
  }

  function isVisible(node) {
    if (!node) {
      return false;
    }
    if (node.hidden) {
      return false;
    }
    if (node.classList && node.classList.contains("hidden")) {
      return false;
    }
    return node.style.display !== "none";
  }

  function loadPersistedState() {
    if (!Core) {
      return;
    }
    const srs = Core.readStorageJson(Core.STORAGE_KEYS.SRS, {});
    state.srsMap = srs && typeof srs === "object" && !Array.isArray(srs) ? srs : {};

    const mistakes = Core.readStorageJson(Core.STORAGE_KEYS.MISTAKES, []);
    state.mistakeSet = new Set(Array.isArray(mistakes) ? mistakes.map(String) : []);

    const daily = Core.readStorageJson(Core.STORAGE_KEYS.DAILY, {});
    state.dailyState = daily && typeof daily === "object" && !Array.isArray(daily) ? daily : {};
  }

  function saveSrs() {
    if (Core) {
      Core.writeStorageJson(Core.STORAGE_KEYS.SRS, state.srsMap);
    }
  }

  function saveMistakes() {
    if (Core) {
      Core.writeStorageJson(Core.STORAGE_KEYS.MISTAKES, Array.from(state.mistakeSet));
    }
  }

  function saveDaily() {
    if (Core) {
      Core.writeStorageJson(Core.STORAGE_KEYS.DAILY, state.dailyState);
    }
  }

  function addMistake(id) {
    if (!id) {
      return;
    }
    if (!state.mistakeSet.has(id)) {
      state.mistakeSet.add(id);
      saveMistakes();
    }
  }

  function toggleMistake(id) {
    if (!id) {
      return false;
    }
    if (state.mistakeSet.has(id)) {
      state.mistakeSet.delete(id);
      saveMistakes();
      return false;
    }
    state.mistakeSet.add(id);
    saveMistakes();
    return true;
  }

  function removeMistake(id) {
    if (id && state.mistakeSet.has(id)) {
      state.mistakeSet.delete(id);
      saveMistakes();
    }
  }

  function recordDaily(kind) {
    if (!Core) {
      return;
    }
    const key = Core.toTodayKey();
    state.dailyState = Core.recordDailyReview(state.dailyState, key, kind);
    saveDaily();
  }

  /* ==================== Speech Synthesis (TTS) ==================== */

  function stopTts() {
    try {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch (_) {
      // ignore
    }
  }

  function pickJapaneseVoice() {
    try {
      if (!window.speechSynthesis) {
        return null;
      }
      const voices = window.speechSynthesis.getVoices() || [];
      const jaVoices = voices.filter(function (v) {
        return v && typeof v.lang === "string" && v.lang.toLowerCase().indexOf("ja") === 0;
      });
      if (jaVoices.length === 0) {
        return null;
      }
      const preferred = jaVoices.find(function (v) {
        return /kyoko|o-ren|google|nanami|haruka/i.test(v.name || "");
      });
      return preferred || jaVoices[0];
    } catch (_) {
      return null;
    }
  }

  function speakJapanese(text, rate) {
    const clean = String(text || "").trim();
    if (!clean) {
      return false;
    }
    try {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || typeof window.SpeechSynthesisUtterance !== "function") {
        return false;
      }
      window.speechSynthesis.cancel();
      const utter = new window.SpeechSynthesisUtterance(clean);
      utter.lang = "ja-JP";
      utter.rate = Number.isFinite(rate) ? rate : 0.88;
      const voice = pickJapaneseVoice();
      if (voice) {
        utter.voice = voice;
      }
      window.speechSynthesis.speak(utter);
      return true;
    } catch (_) {
      return false;
    }
  }

  /* ==================== YouTube Compact Clip Player ==================== */

  function loadYouTubeApi() {
    if (window.YT && window.YT.Player) {
      return Promise.resolve(window.YT);
    }
    if (state.yt.apiPromise) {
      return state.yt.apiPromise;
    }
    state.yt.apiPromise = new Promise(function (resolve) {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (typeof prev === "function") {
          prev();
        }
        resolve(window.YT);
      };
      const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
      if (!existing) {
        const script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.async = true;
        document.head.appendChild(script);
      }
    });
    return state.yt.apiPromise;
  }

  function stopClipPoll() {
    if (state.yt.pollTimer) {
      window.clearInterval(state.yt.pollTimer);
      state.yt.pollTimer = null;
    }
  }

  function destroyYtPlayer() {
    stopClipPoll();
    if (state.yt.player && typeof state.yt.player.destroy === "function") {
      try {
        state.yt.player.destroy();
      } catch (_) {
        // ignore
      }
    }
    state.yt.player = null;
    state.yt.playerReady = false;
    state.yt.currentVideoId = null;
    state.yt.pendingPlay = null;
  }

  function pauseYtPlayer() {
    stopClipPoll();
    if (state.yt.player && state.yt.playerReady && typeof state.yt.player.pauseVideo === "function") {
      try {
        state.yt.player.pauseVideo();
      } catch (_) {
        // ignore
      }
    }
  }

  function startClipPoll() {
    stopClipPoll();
    if (!Number.isFinite(state.yt.clipEnd)) {
      return;
    }
    state.yt.pollTimer = window.setInterval(function () {
      const p = state.yt.player;
      if (!p || !state.yt.playerReady || typeof p.getCurrentTime !== "function") {
        stopClipPoll();
        return;
      }
      if (Date.now() < state.yt.seekGuardUntil) {
        return;
      }
      try {
        const cur = p.getCurrentTime();
        if (Number.isFinite(cur) && cur >= state.yt.clipEnd) {
          p.pauseVideo();
          stopClipPoll();
        }
      } catch (_) {
        stopClipPoll();
      }
    }, 150);
  }

  function executeYtPlay(drill, rate) {
    const p = state.yt.player;
    if (!p || !state.yt.playerReady) {
      state.yt.pendingPlay = { drill: drill, rate: rate };
      return;
    }
    const startSec = Number.isFinite(drill.listen_start) ? Math.max(0, Number(drill.listen_start)) : 0;
    const endSec = Number.isFinite(drill.listen_end) ? Number(drill.listen_end) : null;
    state.yt.clipStart = startSec;
    state.yt.clipEnd = endSec;
    state.yt.seekGuardUntil = Date.now() + 700;

    try {
      if (typeof p.setPlaybackRate === "function") {
        p.setPlaybackRate(rate);
      }
      if (state.yt.currentVideoId === drill.video_id && typeof p.seekTo === "function") {
        p.seekTo(startSec, true);
        p.playVideo();
      } else if (typeof p.loadVideoById === "function") {
        state.yt.currentVideoId = drill.video_id;
        p.loadVideoById({
          videoId: drill.video_id,
          startSeconds: startSec,
          endSeconds: endSec !== null ? endSec : undefined
        });
      }
      startClipPoll();
    } catch (_) {
      // Fallback to TTS if YT player fails
      speakJapanese(drill.ja || drill.sentence || "", rate === 0.85 ? 0.75 : 0.92);
    }
  }

  function mountOrPlayYtClip(hostId, drill, rate, autoplay) {
    if (!drill || !drill.video_id) {
      return;
    }
    const hostEl = document.getElementById(hostId);
    if (!hostEl) {
      return;
    }
    const playRate = Number.isFinite(rate) ? rate : state.listening.speed;
    if (state.yt.player && state.yt.playerReady && document.getElementById(hostId)) {
      if (autoplay) {
        executeYtPlay(drill, playRate);
      }
      return;
    }
    if (autoplay) {
      state.yt.pendingPlay = { drill: drill, rate: playRate };
    }
    loadYouTubeApi().then(function (YT) {
      const target = document.getElementById(hostId);
      if (!target || !YT || !YT.Player) {
        return;
      }
      const startSec = Number.isFinite(drill.listen_start) ? Math.max(0, Number(drill.listen_start)) : 0;
      const options = {
        width: "100%",
        height: "100%",
        videoId: drill.video_id,
        playerVars: {
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          controls: 1,
          start: Math.floor(startSec)
        },
        events: {
          onReady: function () {
            state.yt.playerReady = true;
            state.yt.currentVideoId = drill.video_id;
            if (state.yt.pendingPlay) {
              const req = state.yt.pendingPlay;
              state.yt.pendingPlay = null;
              executeYtPlay(req.drill, req.rate);
            }
          },
          onStateChange: function (ev) {
            if (ev && window.YT && window.YT.PlayerState) {
              if (ev.data === window.YT.PlayerState.PLAYING) {
                startClipPoll();
              } else if (ev.data === window.YT.PlayerState.PAUSED || ev.data === window.YT.PlayerState.ENDED) {
                stopClipPoll();
              }
            }
          }
        }
      };

      if (window.HoloViewerYoutubeEmbed && typeof window.HoloViewerYoutubeEmbed.mount === "function") {
        state.yt.player = window.HoloViewerYoutubeEmbed.mount(YT, target, options);
      } else {
        state.yt.player = new YT.Player(hostId, options);
      }
    });
  }

  function stopAudio() {
    stopTts();
    pauseYtPlayer();
  }

  /* ==================== Data Fetching ==================== */

  function getBaseUrl() {
    const cfg = state.assetConfig || {};
    return String(cfg.base || "/learn-static").replace(/\/$/, "");
  }

  function getFlashcardsUrl() {
    if (state.assetConfig && state.assetConfig.flashcardsUrl) {
      return state.assetConfig.flashcardsUrl;
    }
    return getBaseUrl() + "/data/learn/flashcards.v1.json";
  }

  function getListeningUrl() {
    if (state.assetConfig && state.assetConfig.listeningUrl) {
      return state.assetConfig.listeningUrl;
    }
    return getBaseUrl() + "/data/learn/listening-drills.v1.json";
  }

  function extractUnits(cards) {
    const seen = new Map();
    for (let i = 0; i < cards.length; i += 1) {
      const c = cards[i];
      const uid = c && (c.unit_id || c.unit);
      if (uid && !seen.has(uid)) {
        seen.set(uid, c.unit_title || uid);
      }
    }
    return Array.from(seen.entries())
      .map(function (pair) {
        return { id: pair[0], title: pair[1] };
      })
      .sort(function (a, b) {
        const na = parseInt(String(a.id).replace(/\D+/g, ""), 10) || 0;
        const nb = parseInt(String(b.id).replace(/\D+/g, ""), 10) || 0;
        return na !== nb ? na - nb : String(a.id).localeCompare(String(b.id));
      });
  }

  function ensureFlashcardsLoaded() {
    const fc = state.flashcards;
    if (fc.loaded || fc.loading) {
      return Promise.resolve();
    }
    fc.loading = true;
    fc.error = null;
    renderFlashcardView();

    return fetch(getFlashcardsUrl())
      .then(function (res) {
        if (!res.ok) {
          throw new Error("HTTP " + res.status);
        }
        return res.json();
      })
      .then(function (data) {
        const items = Array.isArray(data)
          ? data
          : (Array.isArray(data && data.cards) ? data.cards : (Array.isArray(data && data.items) ? data.items : []));
        fc.allCards = items;
        fc.units = extractUnits(items);
        fc.loaded = true;
        fc.loading = false;
        rebuildFlashcardQueue(true);
        renderFlashcardView();
      })
      .catch(function (err) {
        fc.loading = false;
        fc.error = err && err.message ? err.message : "無法載入單字卡資料";
        renderFlashcardView();
      });
  }

  function ensureListeningLoaded() {
    const ls = state.listening;
    if (ls.loaded || ls.loading) {
      return Promise.resolve();
    }
    ls.loading = true;
    ls.error = null;
    renderListeningView();

    return fetch(getListeningUrl())
      .then(function (res) {
        if (!res.ok) {
          throw new Error("HTTP " + res.status);
        }
        return res.json();
      })
      .then(function (data) {
        const items = Array.isArray(data)
          ? data
          : (Array.isArray(data && data.drills) ? data.drills : (Array.isArray(data && data.items) ? data.items : []));
        ls.allDrills = items;
        ls.loaded = true;
        ls.loading = false;
        rebuildListeningQueue(true);
        renderListeningView();
      })
      .catch(function (err) {
        ls.loading = false;
        ls.error = err && err.message ? err.message : "無法載入聽力訓練資料";
        renderListeningView();
      });
  }

  /* ==================== Flashcard SRS Module ==================== */

  function rebuildFlashcardQueue(resetIndex) {
    const fc = state.flashcards;
    if (!Core) {
      fc.queue = fc.allCards.slice();
    } else {
      fc.queue = Core.selectStudyQueue(
        fc.allCards,
        state.srsMap,
        state.mistakeSet,
        { deck: fc.deck, unit: fc.unit, query: fc.query },
        Date.now()
      );
    }
    if (resetIndex || fc.index >= fc.queue.length) {
      fc.index = 0;
    }
    fc.flipped = false;
  }

  function computeFlashcardStats() {
    const now = Date.now();
    const cards = state.flashcards.allCards;
    let dueCount = 0;
    let mistakeCount = 0;
    let masteredCount = 0;

    for (let i = 0; i < cards.length; i += 1) {
      const c = cards[i];
      if (!c || !c.id) {
        continue;
      }
      const entry = state.srsMap[c.id];
      const inMistake = state.mistakeSet.has(c.id);
      if (inMistake) {
        mistakeCount += 1;
      }
      if (inMistake || (entry && Number.isFinite(entry.dueAt) && entry.dueAt <= now)) {
        dueCount += 1;
      }
      if (entry && (entry.status === "mastered" || entry.reps >= 2)) {
        masteredCount += 1;
      }
    }

    const daily = Core ? Core.getDailyStats(state.dailyState, Core.toTodayKey()) : { flashcards: 0 };
    const masteryPct = cards.length > 0 ? Math.round((masteredCount / cards.length) * 100) : 0;
    return {
      reviewedToday: daily.flashcards,
      dueCount: dueCount,
      mistakeCount: mistakeCount,
      masteryPct: masteryPct
    };
  }

  function getDeckBadgeLabel(card) {
    if (!card) {
      return "";
    }
    if (card.unit_title) {
      return card.unit_title;
    }
    if (card.unit_id) {
      return card.unit_id.toUpperCase();
    }
    const found = DECK_FILTERS.find(function (d) {
      return d.id === card.deck || d.id === card.level;
    });
    return found ? found.label : (card.deck || card.level || "單字卡");
  }

  function flipCurrentCard(forceState) {
    const fc = state.flashcards;
    const card = fc.queue[fc.index];
    if (!card) {
      return;
    }
    fc.flipped = typeof forceState === "boolean" ? forceState : !fc.flipped;
    if (fc.flipped && fc.autoSpeak) {
      speakJapanese(card.ja || card.word || "", 0.88);
    }
    renderFlashcardView();
  }

  function rateCurrentCard(rating) {
    const fc = state.flashcards;
    const card = fc.queue[fc.index];
    if (!card || !Core) {
      return;
    }
    const prev = state.srsMap[card.id];
    const next = Core.computeNextReview(prev, rating, Date.now());
    state.srsMap[card.id] = next;
    saveSrs();

    if (rating === "again") {
      addMistake(card.id);
      fc.feedbackMsg = "已標記為不熟，10 分鐘後會再次出現並收入錯題本";
    } else if (rating === "hard") {
      fc.feedbackMsg = "已安排於明天複習";
    } else {
      if (next.status === "mastered") {
        removeMistake(card.id);
      }
      const days = Math.round(next.intervalMs / (24 * 60 * 60 * 1000));
      fc.feedbackMsg = "已熟記！下次複習為 " + days + " 天後";
    }

    recordDaily("flashcard");

    if (fc.index + 1 < fc.queue.length) {
      fc.index += 1;
      fc.flipped = false;
    } else {
      rebuildFlashcardQueue(true);
    }
    renderFlashcardView();
  }

  function renderExampleBlock(title, exampleObj, lessonId) {
    if (!exampleObj || (!exampleObj.ja && !exampleObj.zh)) {
      return null;
    }
    const box = el("div", "ls-example-box");
    const head = el("div", "ls-example-head");
    head.appendChild(el("span", "ls-example-label", title));

    const actions = el("div", "ls-example-actions");
    if (exampleObj.ja) {
      const speakBtn = el("button", "ls-mini-btn", "🔊 朗讀");
      speakBtn.type = "button";
      speakBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        speakJapanese(exampleObj.ja, 0.88);
      });
      actions.appendChild(speakBtn);
    }

    const targetLesson = lessonId || exampleObj.lesson_id;
    if (targetLesson && typeof state.onOpenLesson === "function") {
      const jumpBtn = el("button", "ls-mini-btn ls-mini-btn-accent", "前往實戰課 →");
      jumpBtn.type = "button";
      jumpBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        stopAudio();
        state.onOpenLesson(targetLesson);
      });
      actions.appendChild(jumpBtn);
    }

    head.appendChild(actions);
    box.appendChild(head);

    if (exampleObj.ja) {
      box.appendChild(el("p", "ls-example-ja", exampleObj.ja));
    }
    if (exampleObj.reading && exampleObj.reading !== exampleObj.ja) {
      box.appendChild(el("p", "ls-example-reading", exampleObj.reading));
    }
    if (exampleObj.zh) {
      box.appendChild(el("p", "ls-example-zh", exampleObj.zh));
    }
    return box;
  }

  function renderFlashcardView() {
    const root = state.flashcardRoot;
    if (!root) {
      return;
    }
    const fc = state.flashcards;
    clearNode(root);

    const wrap = el("div", "ls-studio ls-flashcard-studio");

    if (fc.loading) {
      wrap.appendChild(el("div", "ls-state-box", "正在載入單字卡與 SRS 複習進度…"));
      root.appendChild(wrap);
      return;
    }

    if (fc.error) {
      const errBox = el("div", "ls-state-box ls-state-error");
      errBox.appendChild(el("p", "", "載入單字卡失敗：" + fc.error));
      const retry = el("button", "learn-pill active", "重新載入");
      retry.type = "button";
      retry.addEventListener("click", function () {
        fc.loaded = false;
        ensureFlashcardsLoaded();
      });
      errBox.appendChild(retry);
      wrap.appendChild(errBox);
      root.appendChild(wrap);
      return;
    }

    if (!fc.loaded) {
      wrap.appendChild(el("div", "ls-state-box", "切換至此分頁以載入單字卡"));
      root.appendChild(wrap);
      return;
    }

    // 1. Top stats strip
    const stats = computeFlashcardStats();
    const statsStrip = el("div", "ls-stats-strip");

    const statReviewed = el("div", "ls-stat-pill");
    statReviewed.appendChild(el("span", "ls-stat-label", "今日已複習"));
    statReviewed.appendChild(el("strong", "ls-stat-value", stats.reviewedToday + " 張"));
    statsStrip.appendChild(statReviewed);

    const statDue = el("button", "ls-stat-pill ls-stat-clickable");
    statDue.type = "button";
    statDue.appendChild(el("span", "ls-stat-label", "待複習到期"));
    statDue.appendChild(el("strong", "ls-stat-value", stats.dueCount + " 張"));
    statDue.addEventListener("click", function () {
      fc.deck = "due";
      fc.unit = "all";
      rebuildFlashcardQueue(true);
      renderFlashcardView();
    });
    statsStrip.appendChild(statDue);

    const statMistakes = el("button", "ls-stat-pill ls-stat-clickable");
    statMistakes.type = "button";
    statMistakes.appendChild(el("span", "ls-stat-label", "錯題本"));
    statMistakes.appendChild(el("strong", "ls-stat-value ls-stat-warn", stats.mistakeCount + " 題"));
    statMistakes.addEventListener("click", function () {
      fc.deck = "mistakes";
      fc.unit = "all";
      rebuildFlashcardQueue(true);
      renderFlashcardView();
    });
    statsStrip.appendChild(statMistakes);

    const statMastery = el("div", "ls-stat-pill");
    statMastery.appendChild(el("span", "ls-stat-label", "熟記率"));
    statMastery.appendChild(el("strong", "ls-stat-value ls-stat-good", stats.masteryPct + "%"));
    statsStrip.appendChild(statMastery);

    wrap.appendChild(statsStrip);

    // 2. Filter bar
    const filterPanel = el("div", "ls-filter-panel");
    const deckRow = el("div", "ls-pill-row");
    for (let i = 0; i < DECK_FILTERS.length; i += 1) {
      const df = DECK_FILTERS[i];
      const btn = el("button", "learn-pill" + (fc.deck === df.id ? " active" : ""), df.label);
      btn.type = "button";
      btn.addEventListener("click", function () {
        fc.deck = df.id;
        rebuildFlashcardQueue(true);
        renderFlashcardView();
      });
      deckRow.appendChild(btn);
    }
    filterPanel.appendChild(deckRow);

    const subFilterRow = el("div", "ls-subfilter-row");
    const unitSelect = el("select", "ls-select");
    unitSelect.setAttribute("aria-label", "依教科書單元篩選");
    const optAll = el("option", "", "全部單元");
    optAll.value = "all";
    unitSelect.appendChild(optAll);
    for (let i = 0; i < fc.units.length; i += 1) {
      const u = fc.units[i];
      const opt = el("option", "", u.title);
      opt.value = u.id;
      if (fc.unit === u.id) {
        opt.selected = true;
      }
      unitSelect.appendChild(opt);
    }
    unitSelect.value = fc.unit;
    unitSelect.addEventListener("change", function () {
      fc.unit = unitSelect.value || "all";
      rebuildFlashcardQueue(true);
      renderFlashcardView();
    });
    subFilterRow.appendChild(unitSelect);

    const searchInput = el("input", "ls-search-input");
    searchInput.type = "search";
    searchInput.placeholder = "搜尋日文、假名、中文或例句…";
    searchInput.value = fc.query;
    searchInput.addEventListener("input", function () {
      fc.query = searchInput.value;
      rebuildFlashcardQueue(true);
      renderFlashcardView();
    });
    subFilterRow.appendChild(searchInput);
    filterPanel.appendChild(subFilterRow);

    // 3. Options bar
    const optionsBar = el("div", "ls-options-bar");

    const readingToggle = el("button", "ls-toggle-chip" + (fc.showReading ? " active" : ""), fc.showReading ? "顯示假名：開" : "純漢字模式");
    readingToggle.type = "button";
    readingToggle.addEventListener("click", function () {
      fc.showReading = !fc.showReading;
      renderFlashcardView();
    });
    optionsBar.appendChild(readingToggle);

    const ttsToggle = el("button", "ls-toggle-chip" + (fc.autoSpeak ? " active" : ""), fc.autoSpeak ? "翻卡自動朗讀：開" : "翻卡自動朗讀：關");
    ttsToggle.type = "button";
    ttsToggle.addEventListener("click", function () {
      fc.autoSpeak = !fc.autoSpeak;
      renderFlashcardView();
    });
    optionsBar.appendChild(ttsToggle);

    if (fc.queue.length > 0) {
      optionsBar.appendChild(el("span", "ls-queue-counter", "第 " + (fc.index + 1) + " / " + fc.queue.length + " 張"));
    }

    filterPanel.appendChild(optionsBar);
    wrap.appendChild(filterPanel);

    if (fc.feedbackMsg) {
      wrap.appendChild(el("div", "ls-toast", fc.feedbackMsg));
    }

    // 4. Card stage
    const card = fc.queue[fc.index];
    if (!card) {
      const emptyBox = el("div", "ls-state-box");
      emptyBox.appendChild(el("p", "", fc.deck === "due" || fc.deck === "mistakes"
        ? "太棒了！目前沒有待複習的到期或錯題單字卡。"
        : "找不到符合篩選條件的單字卡。"));
      const resetBtn = el("button", "learn-pill active", "查看全部單字卡");
      resetBtn.type = "button";
      resetBtn.addEventListener("click", function () {
        fc.deck = "all";
        fc.unit = "all";
        fc.query = "";
        rebuildFlashcardQueue(true);
        renderFlashcardView();
      });
      emptyBox.appendChild(resetBtn);
      wrap.appendChild(emptyBox);
      root.appendChild(wrap);
      return;
    }

    const stage = el("div", "ls-card-stage");
    const cardShell = el("div", "ls-flashcard" + (fc.flipped ? " is-flipped" : ""));
    const isBookmarked = state.mistakeSet.has(card.id);
    const wordJa = card.ja || card.word || "";
    const wordReading = card.reading || card.kana || "";
    const wordZh = card.zh || card.meaning || "";

    if (!fc.flipped) {
      const front = el("div", "ls-card-face ls-card-front");
      front.addEventListener("click", function () {
        flipCurrentCard(true);
      });

      const topRow = el("div", "ls-card-top");
      topRow.appendChild(el("span", "ls-badge", getDeckBadgeLabel(card)));

      const starBtn = el("button", "ls-star-btn" + (isBookmarked ? " active" : ""), isBookmarked ? "★ 錯題本" : "☆ 收藏錯題");
      starBtn.type = "button";
      starBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        toggleMistake(card.id);
        renderFlashcardView();
      });
      topRow.appendChild(starBtn);
      front.appendChild(topRow);

      const center = el("div", "ls-card-center");
      center.appendChild(el("div", "ls-card-word", wordJa));
      if (fc.showReading && wordReading && wordReading !== wordJa) {
        center.appendChild(el("div", "ls-card-reading", wordReading));
      }
      if (card.pos) {
        center.appendChild(el("span", "ls-pos-pill", card.pos));
      }
      front.appendChild(center);

      const frontActions = el("div", "ls-card-front-actions");
      const speakBtn = el("button", "ls-speak-btn", "🔊 朗讀");
      speakBtn.type = "button";
      speakBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        speakJapanese(wordJa, 0.88);
      });
      frontActions.appendChild(speakBtn);

      const flipBtn = el("button", "ls-flip-btn", "翻面看中文與例句 (Space)");
      flipBtn.type = "button";
      flipBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        flipCurrentCard(true);
      });
      frontActions.appendChild(flipBtn);
      front.appendChild(frontActions);

      cardShell.appendChild(front);
    } else {
      const back = el("div", "ls-card-face ls-card-back");

      const topRow = el("div", "ls-card-top");
      topRow.appendChild(el("span", "ls-badge", getDeckBadgeLabel(card)));

      const topRight = el("div", "ls-card-top-right");
      const speakBtn = el("button", "ls-mini-btn", "🔊 朗讀");
      speakBtn.type = "button";
      speakBtn.addEventListener("click", function () {
        speakJapanese(wordJa, 0.88);
      });
      topRight.appendChild(speakBtn);

      const starBtn = el("button", "ls-star-btn" + (isBookmarked ? " active" : ""), isBookmarked ? "★ 錯題本" : "☆ 收藏錯題");
      starBtn.type = "button";
      starBtn.addEventListener("click", function () {
        toggleMistake(card.id);
        renderFlashcardView();
      });
      topRight.appendChild(starBtn);
      topRow.appendChild(topRight);
      back.appendChild(topRow);

      const backHeader = el("div", "ls-card-back-head");
      const wordLine = el("div", "ls-card-back-word-row");
      wordLine.appendChild(el("span", "ls-card-back-word", wordJa));
      if (wordReading && wordReading !== wordJa) {
        wordLine.appendChild(el("span", "ls-card-back-reading", "（" + wordReading + "）"));
      }
      if (card.pos) {
        wordLine.appendChild(el("span", "ls-pos-pill", card.pos));
      }
      backHeader.appendChild(wordLine);
      backHeader.appendChild(el("div", "ls-card-meaning", wordZh));
      back.appendChild(backHeader);

      const streamBox = renderExampleBlock("直播原句", card.stream_example, card.lesson_id);
      if (streamBox) {
        back.appendChild(streamBox);
      }

      const dailyBox = renderExampleBlock("日常例句", card.daily_example, null);
      if (dailyBox) {
        back.appendChild(dailyBox);
      }

      if (card.note) {
        const noteBox = el("div", "depth-box ls-note-box");
        noteBox.appendChild(el("strong", "", "補充筆記："));
        noteBox.appendChild(el("span", "", card.note));
        back.appendChild(noteBox);
      }

      const flipBackBtn = el("button", "ls-mini-btn ls-flip-back-btn", "↺ 翻回正面");
      flipBackBtn.type = "button";
      flipBackBtn.addEventListener("click", function () {
        flipCurrentCard(false);
      });
      back.appendChild(flipBackBtn);

      cardShell.appendChild(back);
    }

    stage.appendChild(cardShell);

    // 5. Bottom SRS action bar or nav bar
    if (fc.flipped) {
      const srsBar = el("div", "ls-srs-bar");

      const againBtn = el("button", "ls-srs-btn ls-srs-again");
      againBtn.type = "button";
      againBtn.appendChild(el("span", "ls-srs-title", "不熟"));
      againBtn.appendChild(el("span", "ls-srs-sub", "10分後重出 (1)"));
      againBtn.addEventListener("click", function () {
        rateCurrentCard("again");
      });
      srsBar.appendChild(againBtn);

      const hardBtn = el("button", "ls-srs-btn ls-srs-hard");
      hardBtn.type = "button";
      hardBtn.appendChild(el("span", "ls-srs-title", "模糊"));
      hardBtn.appendChild(el("span", "ls-srs-sub", "明天複習 (2)"));
      hardBtn.addEventListener("click", function () {
        rateCurrentCard("hard");
      });
      srsBar.appendChild(hardBtn);

      const goodBtn = el("button", "ls-srs-btn ls-srs-good");
      goodBtn.type = "button";
      goodBtn.appendChild(el("span", "ls-srs-title", "已熟記"));
      goodBtn.appendChild(el("span", "ls-srs-sub", "3天+ (3)"));
      goodBtn.addEventListener("click", function () {
        rateCurrentCard("good");
      });
      srsBar.appendChild(goodBtn);

      stage.appendChild(srsBar);
    } else {
      const navRow = el("div", "ls-card-nav");
      const prevBtn = el("button", "learn-pill", "← 上一張");
      prevBtn.type = "button";
      prevBtn.disabled = fc.index <= 0;
      prevBtn.addEventListener("click", function () {
        if (fc.index > 0) {
          fc.index -= 1;
          fc.flipped = false;
          fc.feedbackMsg = "";
          renderFlashcardView();
        }
      });
      navRow.appendChild(prevBtn);

      const shortcutHint = el("span", "ls-shortcut-hint", "快捷鍵：Space 翻面 · 1/2/3 評分 · R 朗讀");
      navRow.appendChild(shortcutHint);

      const nextBtn = el("button", "learn-pill", "跳過下一張 →");
      nextBtn.type = "button";
      nextBtn.disabled = fc.index + 1 >= fc.queue.length;
      nextBtn.addEventListener("click", function () {
        if (fc.index + 1 < fc.queue.length) {
          fc.index += 1;
          fc.flipped = false;
          fc.feedbackMsg = "";
          renderFlashcardView();
        }
      });
      navRow.appendChild(nextBtn);
      stage.appendChild(navRow);
    }

    wrap.appendChild(stage);
    root.appendChild(wrap);
  }

  /* ==================== Listening Drills Module ==================== */

  function drillMatchesFilter(drill, filter) {
    if (!drill || !drill.id) {
      return false;
    }
    if (!filter || filter === "all") {
      return true;
    }
    if (filter === "mistakes") {
      return state.mistakeSet.has(drill.id);
    }
    if (filter === "stream") {
      return Boolean(drill.video_id);
    }
    const target = String(filter).toLowerCase();
    const level = String(drill.level || "").toLowerCase();
    const deck = String(drill.deck || "").toLowerCase();
    const unit = String(drill.unit_id || drill.unit || "").toLowerCase();
    return level === target || deck === target || unit === target;
  }

  function rebuildListeningQueue(resetIndex) {
    const ls = state.listening;
    ls.queue = ls.allDrills.filter(function (d) {
      return drillMatchesFilter(d, ls.filter);
    });
    if (resetIndex || ls.index >= ls.queue.length) {
      ls.index = 0;
    }
    resetDrillInteraction();
  }

  function resetDrillInteraction() {
    const ls = state.listening;
    ls.answered = false;
    ls.selectedChoiceIdx = -1;
    ls.clozeInput = "";
    ls.clozeResult = null;
    ls.blindRevealed = false;
    ls.seedCounter += 1;
  }

  function computeListeningStats() {
    const drills = state.listening.allDrills;
    let mistakeCount = 0;
    for (let i = 0; i < drills.length; i += 1) {
      if (drills[i] && drills[i].id && state.mistakeSet.has(drills[i].id)) {
        mistakeCount += 1;
      }
    }
    const daily = Core ? Core.getDailyStats(state.dailyState, Core.toTodayKey()) : { listening: 0, accuracy: 0 };
    return {
      todayCount: daily.listening,
      accuracy: daily.accuracy,
      mistakeCount: mistakeCount
    };
  }

  function playCurrentDrillAudio(drill, speedOverride) {
    if (!drill) {
      return;
    }
    const rate = Number.isFinite(speedOverride) ? speedOverride : state.listening.speed;
    state.listening.speed = rate;
    if (drill.video_id) {
      mountOrPlayYtClip("lsListeningYtPlayer", drill, rate, true);
    } else {
      speakJapanese(drill.ja || drill.sentence || "", rate === 0.85 ? 0.75 : 0.92);
    }
  }

  function buildClozeChips(drill) {
    const target = String(drill.cloze_answer || drill.target || "").trim();
    const seen = new Set();
    const chips = [];
    if (target) {
      seen.add(target);
      chips.push(target);
    }
    const distractors = Array.isArray(drill.cloze_distractors)
      ? drill.cloze_distractors
      : (Array.isArray(drill.distractors_cloze) ? drill.distractors_cloze : []);
    for (let i = 0; i < distractors.length && chips.length < 4; i += 1) {
      const txt = String(distractors[i] || "").trim();
      if (txt && !seen.has(txt)) {
        seen.add(txt);
        chips.push(txt);
      }
    }
    if (chips.length < 4) {
      const pool = state.listening.allDrills;
      for (let i = 0; i < pool.length && chips.length < 4; i += 1) {
        const cand = String((pool[i] && (pool[i].cloze_answer || pool[i].target)) || "").trim();
        if (cand && !seen.has(cand)) {
          seen.add(cand);
          chips.push(cand);
        }
      }
    }
    // Deterministic shuffle via Core.buildListeningChoices-style seed or simple swap
    const seedStr = (drill.id || "") + ":cloze:" + state.listening.seedCounter;
    let h = 2166136261 >>> 0;
    for (let i = 0; i < seedStr.length; i += 1) {
      h ^= seedStr.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    for (let i = chips.length - 1; i > 0; i -= 1) {
      h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
      const j = h % (i + 1);
      const tmp = chips[i];
      chips[i] = chips[j];
      chips[j] = tmp;
    }
    return chips;
  }

  function advanceListeningDrill() {
    const ls = state.listening;
    stopAudio();
    if (ls.index + 1 < ls.queue.length) {
      ls.index += 1;
      resetDrillInteraction();
    } else {
      rebuildListeningQueue(true);
    }
    renderListeningView();
  }

  function renderDepthExplanation(drill) {
    const container = el("div", "ls-reveal-details");

    const sentenceBox = el("div", "ls-reveal-sentence");
    if (drill.ja) {
      sentenceBox.appendChild(el("p", "ls-reveal-ja", drill.ja));
    }
    if (drill.reading && drill.reading !== drill.ja) {
      sentenceBox.appendChild(el("p", "ls-reveal-reading", drill.reading));
    }
    if (drill.zh) {
      sentenceBox.appendChild(el("p", "ls-reveal-zh", drill.zh));
    }
    container.appendChild(sentenceBox);

    if (Array.isArray(drill.breakdown) && drill.breakdown.length > 0) {
      const bdWrap = el("div", "depth-box ls-breakdown-box");
      bdWrap.appendChild(el("div", "ls-depth-title", "逐字拆解"));
      const bdList = el("div", "ls-breakdown-list");
      for (let i = 0; i < drill.breakdown.length; i += 1) {
        const item = drill.breakdown[i];
        if (!item) {
          continue;
        }
        const chip = el("div", "ls-breakdown-item");
        chip.appendChild(el("span", "ls-bd-ja", item.ja || item.word || item.token || ""));
        if (item.reading && item.reading !== (item.ja || item.word)) {
          chip.appendChild(el("span", "ls-bd-reading", item.reading));
        }
        chip.appendChild(el("span", "ls-bd-zh", item.zh || item.meaning || ""));
        bdList.appendChild(chip);
      }
      bdWrap.appendChild(bdList);
      container.appendChild(bdWrap);
    }

    if (drill.written_vs_spoken) {
      const wvs = drill.written_vs_spoken;
      const cmp = el("div", "depth-compare");
      cmp.appendChild(el("div", "ls-depth-title", "書面語 vs 實況口語"));
      if (typeof wvs === "string") {
        cmp.appendChild(el("p", "", wvs));
      } else {
        const grid = el("div", "ls-compare-grid");
        if (wvs.written) {
          const colW = el("div", "ls-compare-col");
          colW.appendChild(el("span", "ls-compare-label", "書面／教科書"));
          colW.appendChild(el("span", "ls-compare-text", wvs.written));
          grid.appendChild(colW);
        }
        if (wvs.spoken) {
          const colS = el("div", "ls-compare-col");
          colS.appendChild(el("span", "ls-compare-label", "實況口語"));
          colS.appendChild(el("span", "ls-compare-text", wvs.spoken));
          grid.appendChild(colS);
        }
        cmp.appendChild(grid);
        if (wvs.note) {
          cmp.appendChild(el("p", "ls-compare-note", wvs.note));
        }
      }
      container.appendChild(cmp);
    }

    if (drill.listening_trap) {
      const trap = el("div", "depth-trap");
      trap.appendChild(el("strong", "", "⚠ 聽力陷阱："));
      trap.appendChild(el("span", "", drill.listening_trap));
      container.appendChild(trap);
    }

    if (drill.explanation || drill.note) {
      const note = el("div", "depth-box");
      note.appendChild(el("strong", "", "解析："));
      note.appendChild(el("span", "", drill.explanation || drill.note));
      container.appendChild(note);
    }

    if (drill.lesson_id && typeof state.onOpenLesson === "function") {
      const jumpBtn = el("button", "ls-mini-btn ls-mini-btn-accent", "前往原片實戰課 →");
      jumpBtn.type = "button";
      jumpBtn.addEventListener("click", function () {
        stopAudio();
        state.onOpenLesson(drill.lesson_id);
      });
      container.appendChild(jumpBtn);
    }

    return container;
  }

  function renderAudioControls(drill) {
    const ls = state.listening;
    const panel = el("div", "ls-audio-panel");

    if (drill.video_id) {
      const ytWrap = el("div", "ls-yt-shell");
      const ytHost = el("div", "ls-yt-player");
      ytHost.id = "lsListeningYtPlayer";
      ytWrap.appendChild(ytHost);
      panel.appendChild(ytWrap);
    }

    const controls = el("div", "ls-audio-controls");

    const play1x = el("button", "ls-audio-btn" + (ls.speed === 1.0 ? " active" : ""), drill.video_id ? "🔁 1.0x 原音播放" : "🔊 1.0x 朗讀");
    play1x.type = "button";
    play1x.addEventListener("click", function () {
      playCurrentDrillAudio(drill, 1.0);
    });
    controls.appendChild(play1x);

    const playSlow = el("button", "ls-audio-btn" + (ls.speed === 0.85 ? " active" : ""), "🐢 0.85x 慢速重聽");
    playSlow.type = "button";
    playSlow.addEventListener("click", function () {
      playCurrentDrillAudio(drill, 0.85);
    });
    controls.appendChild(playSlow);

    if (drill.video_id) {
      const ttsFallback = el("button", "ls-audio-btn ls-audio-tts", "🔊 TTS 朗讀");
      ttsFallback.type = "button";
      ttsFallback.addEventListener("click", function () {
        pauseYtPlayer();
        speakJapanese(drill.ja || drill.sentence || "", ls.speed === 0.85 ? 0.75 : 0.92);
      });
      controls.appendChild(ttsFallback);
    }

    panel.appendChild(controls);
    return panel;
  }

  function renderListeningView() {
    const root = state.listeningRoot;
    if (!root) {
      return;
    }
    const ls = state.listening;
    destroyYtPlayer();
    clearNode(root);

    const wrap = el("div", "ls-studio ls-listening-studio");

    if (ls.loading) {
      wrap.appendChild(el("div", "ls-state-box", "正在載入聽力特訓題庫…"));
      root.appendChild(wrap);
      return;
    }

    if (ls.error) {
      const errBox = el("div", "ls-state-box ls-state-error");
      errBox.appendChild(el("p", "", "載入聽力題庫失敗：" + ls.error));
      const retry = el("button", "learn-pill active", "重新載入");
      retry.type = "button";
      retry.addEventListener("click", function () {
        ls.loaded = false;
        ensureListeningLoaded();
      });
      errBox.appendChild(retry);
      wrap.appendChild(errBox);
      root.appendChild(wrap);
      return;
    }

    if (!ls.loaded) {
      wrap.appendChild(el("div", "ls-state-box", "切換至此分頁以載入聽力訓練"));
      root.appendChild(wrap);
      return;
    }

    // 1. Top stats strip
    const stats = computeListeningStats();
    const statsStrip = el("div", "ls-stats-strip");

    const statCount = el("div", "ls-stat-pill");
    statCount.appendChild(el("span", "ls-stat-label", "今日聽力題數"));
    statCount.appendChild(el("strong", "ls-stat-value", stats.todayCount + " 題"));
    statsStrip.appendChild(statCount);

    const statAcc = el("div", "ls-stat-pill");
    statAcc.appendChild(el("span", "ls-stat-label", "正確率"));
    statAcc.appendChild(el("strong", "ls-stat-value ls-stat-good", stats.accuracy + "%"));
    statsStrip.appendChild(statAcc);

    const statMistakes = el("button", "ls-stat-pill ls-stat-clickable");
    statMistakes.type = "button";
    statMistakes.appendChild(el("span", "ls-stat-label", "錯題本（點此專練）"));
    statMistakes.appendChild(el("strong", "ls-stat-value ls-stat-warn", stats.mistakeCount + " 題"));
    statMistakes.addEventListener("click", function () {
      ls.filter = "mistakes";
      rebuildListeningQueue(true);
      renderListeningView();
    });
    statsStrip.appendChild(statMistakes);

    wrap.appendChild(statsStrip);

    // 2. Mode tabs
    const modeBar = el("div", "ls-mode-tabs");
    for (let i = 0; i < LISTENING_MODES.length; i += 1) {
      const m = LISTENING_MODES[i];
      const btn = el("button", "ls-mode-tab" + (ls.mode === m.id ? " active" : ""), m.label);
      btn.type = "button";
      btn.addEventListener("click", function () {
        if (ls.mode !== m.id) {
          stopAudio();
          ls.mode = m.id;
          resetDrillInteraction();
          renderListeningView();
        }
      });
      modeBar.appendChild(btn);
    }
    wrap.appendChild(modeBar);

    // 3. Filter bar
    const filterRow = el("div", "ls-pill-row ls-listening-filters");
    for (let i = 0; i < LISTENING_FILTERS.length; i += 1) {
      const f = LISTENING_FILTERS[i];
      const btn = el("button", "learn-pill" + (ls.filter === f.id ? " active" : ""), f.label);
      btn.type = "button";
      btn.addEventListener("click", function () {
        stopAudio();
        ls.filter = f.id;
        rebuildListeningQueue(true);
        renderListeningView();
      });
      filterRow.appendChild(btn);
    }
    wrap.appendChild(filterRow);

    const drill = ls.queue[ls.index];
    if (!drill) {
      const emptyBox = el("div", "ls-state-box");
      emptyBox.appendChild(el("p", "", ls.filter === "mistakes"
        ? "目前聽力錯題本是空的！答錯或在盲聽模式標記模糊的題目會自動收錄在這裡。"
        : "此分類目前沒有可用的聽力題目。"));
      const resetBtn = el("button", "learn-pill active", "切換回全部題目");
      resetBtn.type = "button";
      resetBtn.addEventListener("click", function () {
        ls.filter = "all";
        rebuildListeningQueue(true);
        renderListeningView();
      });
      emptyBox.appendChild(resetBtn);
      wrap.appendChild(emptyBox);
      root.appendChild(wrap);
      return;
    }

    // 4. Drill card
    const card = el("div", "ls-drill-card");

    const cardHead = el("div", "ls-drill-head");
    const badgeText = (drill.level ? String(drill.level).toUpperCase() + " · " : "") +
      (drill.member_name ? drill.member_name + " · " : "") +
      "第 " + (ls.index + 1) + " / " + ls.queue.length + " 題";
    cardHead.appendChild(el("span", "ls-badge", badgeText));

    const inMistakes = state.mistakeSet.has(drill.id);
    const starBtn = el("button", "ls-star-btn" + (inMistakes ? " active" : ""), inMistakes ? "★ 錯題本" : "☆ 收入錯題");
    starBtn.type = "button";
    starBtn.addEventListener("click", function () {
      toggleMistake(drill.id);
      renderListeningView();
    });
    cardHead.appendChild(starBtn);
    card.appendChild(cardHead);

    // Audio / YT section
    card.appendChild(renderAudioControls(drill));

    // Mode-specific body
    if (ls.mode === "mcq") {
      renderMcqBody(card, drill);
    } else if (ls.mode === "cloze") {
      renderClozeBody(card, drill);
    } else {
      renderBlindBody(card, drill);
    }

    wrap.appendChild(card);
    root.appendChild(wrap);

    if (drill.video_id) {
      mountOrPlayYtClip("lsListeningYtPlayer", drill, ls.speed, false);
    }
  }

  function renderMcqBody(card, drill) {
    const ls = state.listening;

    const subToggle = el("div", "ls-subtoggle");
    const btnZh = el("button", "ls-toggle-chip" + (ls.mcqSubMode === "zh" ? " active" : ""), "選中文意思");
    btnZh.type = "button";
    btnZh.addEventListener("click", function () {
      if (ls.mcqSubMode !== "zh") {
        ls.mcqSubMode = "zh";
        resetDrillInteraction();
        renderListeningView();
      }
    });
    const btnJa = el("button", "ls-toggle-chip" + (ls.mcqSubMode === "ja" ? " active" : ""), "選日文原句");
    btnJa.type = "button";
    btnJa.addEventListener("click", function () {
      if (ls.mcqSubMode !== "ja") {
        ls.mcqSubMode = "ja";
        resetDrillInteraction();
        renderListeningView();
      }
    });
    subToggle.appendChild(btnZh);
    subToggle.appendChild(btnJa);
    card.appendChild(subToggle);

    const choices = Core
      ? Core.buildListeningChoices(drill, ls.mcqSubMode, drill.id + ":" + ls.mcqSubMode + ":" + ls.seedCounter)
      : [];

    const grid = el("div", "ls-choices-grid");
    for (let i = 0; i < choices.length; i += 1) {
      const ch = choices[i];
      let cls = "ls-choice-btn";
      if (ls.answered) {
        if (ch.isCorrect) {
          cls += " is-correct";
        } else if (i === ls.selectedChoiceIdx) {
          cls += " is-wrong";
        }
      }
      const btn = el("button", cls);
      btn.type = "button";
      btn.disabled = ls.answered;
      btn.appendChild(el("span", "ls-choice-index", String.fromCharCode(65 + i)));
      btn.appendChild(el("span", "ls-choice-text", ch.text));
      btn.addEventListener("click", function () {
        if (ls.answered) {
          return;
        }
        ls.answered = true;
        ls.selectedChoiceIdx = i;
        recordDaily("listening");
        if (ch.isCorrect) {
          recordDaily("correct");
        } else {
          addMistake(drill.id);
        }
        renderListeningView();
      });
      grid.appendChild(btn);
    }
    card.appendChild(grid);

    if (ls.answered) {
      const chosen = choices[ls.selectedChoiceIdx];
      const banner = el("div", "ls-result-banner " + (chosen && chosen.isCorrect ? "is-correct" : "is-wrong"),
        chosen && chosen.isCorrect
          ? "答對了！"
          : "答錯了，已自動收錄至聽力錯題本。");
      card.appendChild(banner);
      card.appendChild(renderDepthExplanation(drill));

      const nextBtn = el("button", "ls-primary-btn", "下一題 →");
      nextBtn.type = "button";
      nextBtn.addEventListener("click", advanceListeningDrill);
      card.appendChild(nextBtn);
    }
  }

  function renderClozeBody(card, drill) {
    const ls = state.listening;
    const promptText = drill.cloze_prompt || (drill.ja ? drill.ja.replace(drill.cloze_answer || "", "＿＿＿") : "請聽音檔並填入關鍵詞");
    const target = drill.cloze_answer || drill.target || "";
    const accepted = drill.accepted_readings || (drill.cloze_reading ? [drill.cloze_reading] : []);

    const promptBox = el("div", "ls-cloze-prompt-box");
    promptBox.appendChild(el("p", "ls-cloze-prompt", promptText));
    if (drill.cloze_hint) {
      promptBox.appendChild(el("p", "ls-cloze-hint", "提示：" + drill.cloze_hint));
    }
    card.appendChild(promptBox);

    function submitCloze(val) {
      if (ls.answered) {
        return;
      }
      const res = Core
        ? Core.checkClozeAnswer(val, target, accepted)
        : { correct: String(val || "").trim() === String(target).trim() };
      ls.clozeInput = val;
      ls.clozeResult = res;
      ls.answered = true;
      recordDaily("listening");
      if (res.correct) {
        recordDaily("correct");
      } else {
        addMistake(drill.id);
      }
      renderListeningView();
    }

    const formRow = el("div", "ls-cloze-form");
    const input = el("input", "ls-cloze-input");
    input.type = "text";
    input.placeholder = "輸入聽到的日文或假名…";
    input.value = ls.clozeInput;
    input.disabled = ls.answered;
    input.addEventListener("input", function () {
      ls.clozeInput = input.value;
    });
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") {
        ev.preventDefault();
        submitCloze(input.value);
      }
    });
    formRow.appendChild(input);

    const checkBtn = el("button", "ls-primary-btn ls-cloze-submit", "檢查答案");
    checkBtn.type = "button";
    checkBtn.disabled = ls.answered;
    checkBtn.addEventListener("click", function () {
      submitCloze(input.value);
    });
    formRow.appendChild(checkBtn);
    card.appendChild(formRow);

    // Quick-pick chips for mobile-friendly answering
    const chips = buildClozeChips(drill);
    if (chips.length > 0) {
      const chipsWrap = el("div", "ls-cloze-chips-wrap");
      chipsWrap.appendChild(el("span", "ls-chips-label", "快速選詞（手機推薦）："));
      const chipsRow = el("div", "ls-cloze-chips");
      for (let i = 0; i < chips.length; i += 1) {
        const chipText = chips[i];
        let cls = "ls-word-chip";
        if (ls.answered) {
          if (chipText === target) {
            cls += " is-correct";
          } else if (chipText === ls.clozeInput) {
            cls += " is-wrong";
          }
        }
        const chipBtn = el("button", cls, chipText);
        chipBtn.type = "button";
        chipBtn.disabled = ls.answered;
        chipBtn.addEventListener("click", function () {
          submitCloze(chipText);
        });
        chipsRow.appendChild(chipBtn);
      }
      chipsWrap.appendChild(chipsRow);
      card.appendChild(chipsWrap);
    }

    if (ls.answered && ls.clozeResult) {
      const isOk = Boolean(ls.clozeResult.correct);
      const banner = el("div", "ls-result-banner " + (isOk ? "is-correct" : "is-wrong"),
        isOk
          ? "完全正確！答案：" + target
          : "可惜！正確答案是「" + target + "」，已收錄至錯題本。");
      card.appendChild(banner);
      card.appendChild(renderDepthExplanation(drill));

      const nextBtn = el("button", "ls-primary-btn", "下一題 →");
      nextBtn.type = "button";
      nextBtn.addEventListener("click", advanceListeningDrill);
      card.appendChild(nextBtn);
    }
  }

  function renderBlindBody(card, drill) {
    const ls = state.listening;

    if (!ls.blindRevealed) {
      const blindBox = el("div", "ls-blind-stage");
      blindBox.appendChild(el("p", "ls-blind-hint", "先不看任何文字，用 1.0x 原速聽一遍；聽不清楚可切換 0.85x 慢速重聽。"));
      const revealBtn = el("button", "ls-primary-btn ls-reveal-btn", "揭曉逐字拆解與對照");
      revealBtn.type = "button";
      revealBtn.addEventListener("click", function () {
        ls.blindRevealed = true;
        renderListeningView();
      });
      blindBox.appendChild(revealBtn);
      card.appendChild(blindBox);
      return;
    }

    card.appendChild(renderDepthExplanation(drill));

    const selfCheck = el("div", "ls-self-check-bar");
    const understoodBtn = el("button", "ls-srs-btn ls-srs-good", "完全聽懂 ✓");
    understoodBtn.type = "button";
    understoodBtn.addEventListener("click", function () {
      recordDaily("listening");
      recordDaily("correct");
      removeMistake(drill.id);
      advanceListeningDrill();
    });
    selfCheck.appendChild(understoodBtn);

    const fuzzyBtn = el("button", "ls-srs-btn ls-srs-again", "有點模糊 → 收入錯題本");
    fuzzyBtn.type = "button";
    fuzzyBtn.addEventListener("click", function () {
      recordDaily("listening");
      addMistake(drill.id);
      advanceListeningDrill();
    });
    selfCheck.appendChild(fuzzyBtn);

    card.appendChild(selfCheck);
  }

  /* ==================== Keyboard Shortcuts & Visibility Observer ==================== */

  function onKeyDown(ev) {
    if (!isVisible(state.flashcardRoot) || !state.flashcards.loaded) {
      return;
    }
    const tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select") {
      return;
    }
    const fc = state.flashcards;
    const card = fc.queue[fc.index];
    if (!card) {
      return;
    }

    if (ev.code === "Space" || ev.key === " ") {
      ev.preventDefault();
      flipCurrentCard();
    } else if (ev.key === "r" || ev.key === "R") {
      ev.preventDefault();
      speakJapanese(card.ja || card.word || "", 0.88);
    } else if (fc.flipped && ev.key === "1") {
      ev.preventDefault();
      rateCurrentCard("again");
    } else if (fc.flipped && ev.key === "2") {
      ev.preventDefault();
      rateCurrentCard("hard");
    } else if (fc.flipped && ev.key === "3") {
      ev.preventDefault();
      rateCurrentCard("good");
    }
  }

  function observeVisibility(node, onShown, onHidden) {
    if (!node || typeof MutationObserver !== "function") {
      return;
    }
    let wasVisible = isVisible(node);
    const observer = new MutationObserver(function () {
      const nowVisible = isVisible(node);
      if (nowVisible && !wasVisible) {
        onShown();
      } else if (!nowVisible && wasVisible && typeof onHidden === "function") {
        onHidden();
      }
      wasVisible = nowVisible;
    });
    observer.observe(node, { attributes: true, attributeFilter: ["hidden", "class", "style"] });
  }

  /* ==================== Public API ==================== */

  function init(options) {
    const opts = options && typeof options === "object" ? options : {};
    state.assetConfig = opts.assetConfig || null;
    state.flashcardRoot = typeof opts.flashcardRoot === "string"
      ? document.querySelector(opts.flashcardRoot)
      : (opts.flashcardRoot || document.getElementById("learnFlashcardView"));
    state.listeningRoot = typeof opts.listeningRoot === "string"
      ? document.querySelector(opts.listeningRoot)
      : (opts.listeningRoot || document.getElementById("learnListeningView"));
    state.onOpenLesson = typeof opts.onOpenLesson === "function" ? opts.onOpenLesson : null;

    loadPersistedState();

    if (!state.initialized) {
      state.initialized = true;
      document.addEventListener("keydown", onKeyDown);
      observeVisibility(state.flashcardRoot, function () {
        ensureFlashcardsLoaded();
      }, function () {
        stopTts();
      });
      observeVisibility(state.listeningRoot, function () {
        ensureListeningLoaded();
      }, function () {
        stopAudio();
      });
    }

    if (isVisible(state.flashcardRoot)) {
      ensureFlashcardsLoaded();
    }
    if (isVisible(state.listeningRoot)) {
      ensureListeningLoaded();
    }
  }

  function openDeck(deckId) {
    const target = String(deckId || "all");
    if (target.indexOf("unit-") === 0) {
      state.flashcards.deck = "all";
      state.flashcards.unit = target;
    } else {
      state.flashcards.deck = target;
      state.flashcards.unit = "all";
    }
    state.flashcards.feedbackMsg = "";
    if (state.flashcards.loaded) {
      rebuildFlashcardQueue(true);
      renderFlashcardView();
    } else {
      ensureFlashcardsLoaded();
    }
  }

  function openListeningFilter(filterId) {
    state.listening.filter = String(filterId || "all");
    if (state.listening.loaded) {
      rebuildListeningQueue(true);
      renderListeningView();
    } else {
      ensureListeningLoaded();
    }
  }

  function activateTab(tabName) {
    if (tabName === "flashcards") {
      stopAudio();
      ensureFlashcardsLoaded();
    } else if (tabName === "listening") {
      stopTts();
      ensureListeningLoaded();
    } else {
      stopAudio();
    }
  }

  window.HoloLearnStudio = Object.freeze({
    init: init,
    openDeck: openDeck,
    openListeningFilter: openListeningFilter,
    activateTab: activateTab,
    stopAudio: stopAudio
  });
})();
