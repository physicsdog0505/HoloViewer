(function () {
  "use strict";

  const Core = window.HoloLearnCore;
  const assetCfg = Core.resolveLearnAssetConfig(window.HOLOVIEWER_CONFIG || {}, window.location);
  const LEARN_PROGRESS_KEY = "holodocchi_learn_progress_v1";

  function loadLearnProgress() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(LEARN_PROGRESS_KEY) || "null");
      if (raw && typeof raw === "object") {
        return {
          lastLessonId: typeof raw.lastLessonId === "string" ? raw.lastLessonId : "",
          lastCardIndex: Number.isInteger(raw.lastCardIndex) && raw.lastCardIndex >= 0 ? raw.lastCardIndex : 0,
          visited: raw.visited && typeof raw.visited === "object" ? raw.visited : {},
          completed: raw.completed && typeof raw.completed === "object" ? raw.completed : {}
        };
      }
    } catch (_e) {}
    return { lastLessonId: "", lastCardIndex: 0, visited: {}, completed: {} };
  }

  function saveLearnProgress(mutator) {
    const next = loadLearnProgress();
    mutator(next);
    try {
      window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify(next));
    } catch (_e) {}
    return next;
  }

  const state = {
    indexData: null,
    catalogTab: "all",
    memberId: "all",
    level: "all",
    query: "",
    activeLesson: null,
    lessonMode: "subtitle", // "subtitle" | "study" | "full-review"
    subLang: "ja", // "ja" | "zh"
    cardIndex: 0,
    followVideo: true,
    activeSubtitleIndex: -1,
    playbackMode: "normal", // "normal" | "sentence" | "full-review"
    playbackBounds: null,
    seekGuardUntil: 0,
    clipEndAutoPaused: false,
    reviewEnded: false,
    activeTtsBtn: null,
    ttsTimer: null,
    activeCardTokens: [],
    player: null,
    playerReady: false,
    ytApiPromise: null,
    pollTimer: null
  };

  const els = {
    catalogView: document.getElementById("learnCatalogView"),
    catalogStatus: document.getElementById("learnCatalogStatus"),
    catalogContent: document.getElementById("learnCatalogContent"),
    searchInput: document.getElementById("learnSearchInput"),
    memberFilters: document.getElementById("learnMemberFilters"),
    levelFilters: document.getElementById("learnLevelFilters"),
    viewTabs: Array.from(document.querySelectorAll("[data-catalog-tab]")),

    lessonView: document.getElementById("learnLessonView"),
    lessonBackBtn: document.getElementById("lessonBackBtn"),
    lessonMemberPill: document.getElementById("lessonMemberPill"),
    lessonTopTitle: document.getElementById("lessonTopTitle"),
    modeButtons: Array.from(document.querySelectorAll("[data-lesson-mode]")),
    fullReviewBtn: document.getElementById("lessonFullReviewBtn"),
    subtitleBar: document.getElementById("lessonSubtitleBar"),
    studyBar: document.getElementById("lessonStudyBar"),
    langButtons: Array.from(document.querySelectorAll("[data-sub-lang]")),
    clipClock: document.getElementById("lessonClipClock"),
    prevCardBtn: document.getElementById("lessonPrevCardBtn"),
    nextCardBtn: document.getElementById("lessonNextCardBtn"),
    cardCounter: document.getElementById("lessonCardCounter"),
    followBtn: document.getElementById("lessonFollowBtn"),
    followStatus: document.getElementById("lessonFollowStatus"),
    contentScroll: document.getElementById("lessonContentScroll"),
    subtitlePanel: document.getElementById("lessonSubtitlePanel"),
    studyPanel: document.getElementById("lessonStudyPanel"),
    reviewPanel: document.getElementById("lessonReviewPanel"),
    reviewStateTitle: document.getElementById("reviewStateTitle"),
    reviewStateDesc: document.getElementById("reviewStateDesc"),
    reviewReplayBtn: document.getElementById("reviewReplayBtn"),
    reviewToSubtitleBtn: document.getElementById("reviewToSubtitleBtn"),
    reviewToStudyBtn: document.getElementById("reviewToStudyBtn")
  };

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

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

  function loadYouTubeApi() {
    if (window.YT && window.YT.Player) {
      return Promise.resolve(window.YT);
    }
    if (state.ytApiPromise) {
      return state.ytApiPromise;
    }
    state.ytApiPromise = new Promise(function (resolve) {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (typeof prev === "function") {
          prev();
        }
        resolve(window.YT);
      };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      document.head.appendChild(script);
    });
    return state.ytApiPromise;
  }

  function renderFilterPills() {
    if (!state.indexData) {
      return;
    }
    clearNode(els.memberFilters);
    const allMemberBtn = el("button", "learn-pill" + (state.memberId === "all" ? " active" : ""), "全部成員");
    allMemberBtn.type = "button";
    allMemberBtn.addEventListener("click", function () {
      state.memberId = "all";
      renderFilterPills();
      renderCatalog();
    });
    els.memberFilters.appendChild(allMemberBtn);

    (state.indexData.members || []).forEach(function (member) {
      const btn = el("button", "learn-pill" + (state.memberId === member.id ? " active" : ""), member.nickname + " · " + member.name);
      btn.type = "button";
      btn.addEventListener("click", function () {
        state.memberId = member.id;
        renderFilterPills();
        renderCatalog();
      });
      els.memberFilters.appendChild(btn);
    });

    clearNode(els.levelFilters);
    const allLevelBtn = el("button", "learn-pill" + (state.level === "all" ? " active" : ""), "全部程度");
    allLevelBtn.type = "button";
    allLevelBtn.addEventListener("click", function () {
      state.level = "all";
      renderFilterPills();
      renderCatalog();
    });
    els.levelFilters.appendChild(allLevelBtn);

    (state.indexData.levels || []).forEach(function (lvl) {
      const btn = el("button", "learn-pill" + (state.level === lvl.id ? " active" : ""), lvl.label);
      btn.type = "button";
      btn.addEventListener("click", function () {
        state.level = lvl.id;
        renderFilterPills();
        renderCatalog();
      });
      els.levelFilters.appendChild(btn);
    });
  }

  function buildLessonCard(lesson, progress) {
    const prog = progress || loadLearnProgress();
    const isDone = Boolean(prog.completed[lesson.id]);
    const isVisited = Boolean(prog.visited[lesson.id]);
    const card = el("button", "learn-card" + (isDone ? " is-completed" : isVisited ? " is-in-progress" : ""));
    card.type = "button";
    card.addEventListener("click", function () {
      openLesson(lesson.id, true);
    });

    const thumb = el("div", "learn-card-thumb");
    const img = document.createElement("img");
    img.src = lesson.thumbnail || ("https://i.ytimg.com/vi/" + encodeURIComponent(lesson.video_id) + "/hqdefault.jpg");
    img.alt = lesson.title;
    img.loading = "lazy";
    thumb.appendChild(img);
    thumb.appendChild(el("span", "learn-card-level", lesson.level_label || ""));
    if (isDone) {
      thumb.appendChild(el("span", "learn-card-progress-badge is-done", "✓ 已完成"));
    } else if (isVisited) {
      thumb.appendChild(el("span", "learn-card-progress-badge is-visited", "學習中"));
    }
    thumb.appendChild(el("span", "learn-card-duration", Core.formatDurationBadge(lesson.duration_sec)));
    card.appendChild(thumb);

    const body = el("div", "learn-card-body");
    const memberRow = el("div", "learn-card-member");
    const dot = el("span", "learn-card-dot");
    dot.style.background = lesson.member_accent || "#A65788";
    memberRow.appendChild(dot);
    memberRow.appendChild(el("span", "", lesson.member_name + "（" + lesson.member_nickname + "）"));
    body.appendChild(memberRow);

    body.appendChild(el("h3", "learn-card-title", lesson.title));
    body.appendChild(el("p", "learn-card-sub", lesson.subtitle || ""));

    if (lesson.learning_outcome) {
      body.appendChild(el("div", "learn-outcome-box", "學習成果：" + lesson.learning_outcome));
    }

    const stats = el("div", "learn-card-stats");
    if (lesson.vocab_count) {
      stats.appendChild(el("span", "", lesson.vocab_count + " 個單字"));
    }
    if (lesson.grammar_count) {
      stats.appendChild(el("span", "", lesson.grammar_count + " 個文法"));
    }
    if (lesson.has_karaoke) {
      stats.appendChild(el("span", "learn-karaoke-pill", "日文逐詞卡拉OK"));
    }
    if (Array.isArray(lesson.textbook_units) && lesson.textbook_units.length > 0) {
      stats.appendChild(el("span", "learn-unit-pill", "對應 " + lesson.textbook_units.map(function (u) { return u.replace("unit-", "U"); }).join(" / ")));
    }
    if (stats.childNodes.length > 0) {
      body.appendChild(stats);
    }

    if (Array.isArray(lesson.key_points) && lesson.key_points.length > 0) {
      const tags = el("div", "learn-card-tags");
      lesson.key_points.forEach(function (kp) {
        tags.appendChild(el("span", "learn-tag", kp));
      });
      body.appendChild(tags);
    }

    card.appendChild(body);
    return card;
  }

  function renderGroupedCatalog(groups, filteredLessons) {
    const byId = new Map();
    filteredLessons.forEach(function (lesson) {
      byId.set(lesson.id, lesson);
    });

    const list = el("div", "learn-group-list");
    let shownGroups = 0;

    (groups || []).forEach(function (group) {
      const matchedItems = (group.items || []).filter(function (item) {
        return byId.has(item.lesson_id);
      });
      if (matchedItems.length === 0) {
        return;
      }
      shownGroups += 1;
      const box = el("section", "learn-group-box");
      box.appendChild(el("h2", "", group.title));
      if (group.unit_id) {
        const unitLink = el("a", "learn-unit-jump", "📖 先複習基礎教材 " + group.unit_id.replace("unit-", "Unit ") + " 單字與盲聽片語 →");
        unitLink.href = "/textbook/?unit=" + encodeURIComponent(group.unit_id);
        box.appendChild(unitLink);
      }
      if (group.description) {
        box.appendChild(el("p", "learn-group-desc", group.description));
      }
      const itemsWrap = el("div", "learn-group-items");
      matchedItems.forEach(function (item) {
        const lesson = byId.get(item.lesson_id);
        const row = el("button", "learn-group-item");
        row.type = "button";
        row.addEventListener("click", function () {
          openLesson(lesson.id, true);
        });

        const head = el("div", "learn-group-item-head");
        const memberSpan = el("span", "", lesson.member_name + " · " + lesson.level_label);
        memberSpan.style.color = lesson.member_accent || "#A65788";
        head.appendChild(memberSpan);
        head.appendChild(el("span", "", Core.formatDurationBadge(lesson.duration_sec)));
        row.appendChild(head);

        row.appendChild(el("div", "learn-group-item-title", lesson.title));
        if (item.usage_note) {
          row.appendChild(el("div", "learn-usage-note", "用法重點：" + item.usage_note));
        }
        itemsWrap.appendChild(row);
      });
      box.appendChild(itemsWrap);
      list.appendChild(box);
    });

    if (shownGroups === 0) {
      list.appendChild(el("p", "learn-status", "目前篩選條件下沒有對應教材，試著清除搜尋或切換篩選。"));
    }
    els.catalogContent.appendChild(list);
  }

  function renderCatalog() {
    if (!state.indexData) {
      return;
    }
    const allLessons = state.indexData.lessons || [];
    const progress = loadLearnProgress();
    const completedCount = allLessons.filter(function (l) { return Boolean(progress.completed[l.id]); }).length;
    const filtered = Core.filterLessons(allLessons, {
      memberId: state.memberId,
      level: state.level,
      query: state.query
    });

    els.catalogStatus.textContent = "共 " + filtered.length + " 堂教材" + (completedCount > 0 ? " · 已完成 " + completedCount + " / " + allLessons.length + " 堂" : "");
    clearNode(els.catalogContent);

    if (progress.lastLessonId && !state.query) {
      const resumeLesson = allLessons.find(function (l) { return l.id === progress.lastLessonId; });
      if (resumeLesson) {
        const banner = el("div", "learn-resume-banner");
        const copy = el("div", "learn-resume-copy");
        copy.appendChild(el("span", "learn-resume-eyebrow", progress.completed[resumeLesson.id] ? "✓ 上次已完成" : "繼續上次練習"));
        copy.appendChild(el("strong", "learn-resume-title", resumeLesson.member_name + "：" + resumeLesson.title));
        const resumeBtn = el("button", "learn-resume-btn", "▶ 繼續練習");
        resumeBtn.type = "button";
        resumeBtn.addEventListener("click", function () {
          openLesson(resumeLesson.id, true);
        });
        banner.appendChild(copy);
        banner.appendChild(resumeBtn);
        els.catalogContent.appendChild(banner);
      }
    }

    if (state.catalogTab === "all") {
      if (filtered.length === 0) {
        els.catalogContent.appendChild(el("p", "learn-status", "找不到符合條件的教材，試著換個關鍵字。"));
        return;
      }
      const grid = el("div", "learn-grid");
      filtered.forEach(function (lesson) {
        grid.appendChild(buildLessonCard(lesson, progress));
      });
      els.catalogContent.appendChild(grid);
    } else if (state.catalogTab === "curriculum") {
      renderGroupedCatalog(state.indexData.curriculum_units || [], filtered);
    } else if (state.catalogTab === "situations") {
      renderGroupedCatalog(state.indexData.situations, filtered);
    } else {
      renderGroupedCatalog(state.indexData.topics, filtered);
    }
  }

  function updateLessonUrl(lessonId) {
    const url = new URL(window.location.href);
    if (lessonId) {
      url.searchParams.set("lesson", lessonId);
    } else {
      url.searchParams.delete("lesson");
    }
    window.history.pushState({ lessonId: lessonId || null }, "", url.toString());
  }

  function stopPolling() {
    if (state.pollTimer) {
      window.clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
  }

  function destroyPlayer() {
    stopPolling();
    state.playerReady = false;
    if (state.player && typeof state.player.destroy === "function") {
      try {
        state.player.destroy();
      } catch (_err) {
        // ignore teardown errors
      }
    }
    state.player = null;
  }

  function closeLesson(pushHistory) {
    destroyPlayer();
    state.activeLesson = null;
    subtitleRows.length = 0;
    highlightedToken = -1;
    document.body.classList.remove("learn-lesson-active");
    els.lessonView.hidden = true;
    els.catalogView.hidden = false;
    renderCatalog();
    if (pushHistory) {
      updateLessonUrl(null);
    }
  }

  function getCurrentPlayerTime() {
    if (!state.player || !state.playerReady || typeof state.player.getCurrentTime !== "function") {
      return state.activeLesson ? state.activeLesson.meta.clip_start : 0;
    }
    const t = state.player.getCurrentTime();
    return Number.isFinite(t) ? t : state.activeLesson.meta.clip_start;
  }

  function seekAndPlay(sec, rate) {
    if (!state.player || !state.playerReady) {
      return;
    }
    state.seekGuardUntil = Date.now() + 900;
    if (window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (_err) {
        // ignore
      }
    }
    if (rate && typeof state.player.setPlaybackRate === "function") {
      try {
        state.player.setPlaybackRate(rate);
      } catch (_err) {
        // ignore
      }
    }
    state.player.seekTo(sec, true);
    state.player.playVideo();
  }

  function supportsJapaneseTts() {
    return typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
  }

  function pickJapaneseVoice() {
    if (!supportsJapaneseTts()) {
      return null;
    }
    const voices = window.speechSynthesis.getVoices() || [];
    const jaVoices = voices.filter(function (v) {
      return v.lang && v.lang.toLowerCase().indexOf("ja") === 0;
    });
    if (jaVoices.length === 0) {
      return null;
    }
    return jaVoices.find(function (v) {
      return /kyoko|google|o-ren|haruka/i.test(v.name || "");
    }) || jaVoices[0];
  }

  function stopTtsSync() {
    if (state.ttsTimer) {
      window.clearInterval(state.ttsTimer);
      state.ttsTimer = null;
    }
    const quoteEl = els.studyPanel.querySelector(".quote-ja");
    if (quoteEl) {
      quoteEl.classList.remove("is-syncing");
      quoteEl.querySelectorAll(".quote-tok").forEach(function (span) {
        span.classList.remove("is-spoken", "is-current");
      });
    }
  }

  function speakJapanese(text, triggerBtn, rate, syncQuoteEl) {
    if (!supportsJapaneseTts() || !text) {
      return;
    }
    pausePlayer();
    stopTtsSync();
    if (state.activeTtsBtn) {
      state.activeTtsBtn.classList.remove("speaking");
      state.activeTtsBtn = null;
    }
    try {
      window.speechSynthesis.cancel();
      const str = String(text);
      const utter = new window.SpeechSynthesisUtterance(str);
      utter.lang = "ja-JP";
      const chosenRate = rate || 0.88;
      utter.rate = chosenRate;
      const voice = pickJapaneseVoice();
      if (voice) {
        utter.voice = voice;
      }
      if (triggerBtn) {
        state.activeTtsBtn = triggerBtn;
        triggerBtn.classList.add("speaking");
      }

      let gotBoundary = false;
      let spans = [];
      let charOffsets = [];
      if (syncQuoteEl) {
        clearNode(syncQuoteEl);
        syncQuoteEl.classList.add("is-syncing");
        let cursor = 0;
        Array.from(str).forEach(function (ch) {
          const sp = el("span", "quote-tok", ch);
          syncQuoteEl.appendChild(sp);
          spans.push(sp);
          charOffsets.push(cursor);
          cursor += ch.length;
        });

        const highlightByCharIndex = function (idx) {
          spans.forEach(function (sp, i) {
            const pos = charOffsets[i];
            sp.classList.toggle("is-spoken", pos < idx);
            sp.classList.toggle("is-current", pos >= idx && pos <= idx + 1);
          });
        };

        utter.onboundary = function (ev) {
          if (typeof ev.charIndex === "number") {
            gotBoundary = true;
            highlightByCharIndex(ev.charIndex);
          }
        };

        // Smooth fallback for iOS Safari where onboundary often does not fire for Japanese voices
        const estDurationMs = Math.max(900, (str.length * 165) / chosenRate);
        const startedAt = Date.now();
        state.ttsTimer = window.setInterval(function () {
          if (gotBoundary) {
            return;
          }
          const ratio = Math.min(1, (Date.now() - startedAt) / estDurationMs);
          const idx = Math.min(spans.length - 1, Math.floor(ratio * spans.length));
          spans.forEach(function (sp, i) {
            sp.classList.toggle("is-spoken", i < idx);
            sp.classList.toggle("is-current", i === idx);
          });
          if (ratio >= 1 && state.ttsTimer) {
            window.clearInterval(state.ttsTimer);
            state.ttsTimer = null;
          }
        }, 55);
      }

      const clearSpeaking = function () {
        stopTtsSync();
        if (triggerBtn) {
          triggerBtn.classList.remove("speaking");
        }
        if (state.activeTtsBtn === triggerBtn) {
          state.activeTtsBtn = null;
        }
        if (syncQuoteEl && state.lessonMode === "study") {
          renderStudyCard();
        }
      };
      utter.onend = clearSpeaking;
      utter.onerror = clearSpeaking;
      window.speechSynthesis.speak(utter);
    } catch (_err) {
      stopTtsSync();
    }
  }

  function makeTtsButton(text, label, ariaLabel, rate, syncQuoteEl) {
    const btn = el("button", "tts-btn", label || "🔊");
    btn.type = "button";
    btn.setAttribute("aria-label", ariaLabel || ("發音：" + text));
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      speakJapanese(text, btn, rate, syncQuoteEl);
    });
    return btn;
  }

  function pausePlayer() {
    if (state.player && state.playerReady && typeof state.player.pauseVideo === "function") {
      state.player.pauseVideo();
    }
  }

  const subtitleRows = [];
  let highlightedToken = -1;
  function renderSubtitleList() {
    if (!state.activeLesson) {
      return;
    }
    clearNode(els.subtitlePanel);
    subtitleRows.length = 0;
    highlightedToken = -1;
    const clipStart = state.activeLesson.meta.clip_start;
    (state.activeLesson.subtitles || []).forEach(function (sub, idx) {
      const btn = el("button", "subtitle-row" + (idx === state.activeSubtitleIndex ? " active" : ""));
      btn.type = "button";
      btn.dataset.subIndex = String(idx);
      const relStart = Math.max(0, sub.start - clipStart);
      const hasKaraoke = Array.isArray(sub.tokens) && sub.tokens.length > 0;
      const metaLabel = Core.formatClock(relStart) + " · " + (sub.speaker || "") + (hasKaraoke ? " · 逐詞跟音" : "");
      btn.appendChild(el("span", "subtitle-row-time", metaLabel));

      const textWrap = el("span", "subtitle-row-text");
      if (hasKaraoke) {
        sub.tokens.forEach(function (tok, tIdx) {
          const span = el("span", "karaoke-token", tok.text);
          span.dataset.tokenIndex = String(tIdx);
          textWrap.appendChild(span);
        });
      } else {
        textWrap.textContent = sub.ja;
      }
      btn.appendChild(textWrap);

      if (state.subLang === "bilingual" && sub.zh) {
        btn.appendChild(el("span", "subtitle-row-zh", sub.zh));
      }

      btn.addEventListener("click", function () {
        state.playbackMode = "normal";
        state.playbackBounds = null;
        state.clipEndAutoPaused = false;
        removeClipEndedBanner();
        seekAndPlay(sub.start, 1);
      });
      subtitleRows.push({ row: btn, tokens: btn.querySelectorAll(".karaoke-token") });
      els.subtitlePanel.appendChild(btn);
    });
    if (state.clipEndAutoPaused) {
      renderClipEndedBanner();
    }
  }

  function removeClipEndedBanner() {
    const existing = els.subtitlePanel.querySelector(".clip-ended-banner");
    if (existing) {
      existing.remove();
    }
  }

  function renderClipEndedBanner() {
    if (!state.activeLesson || els.subtitlePanel.querySelector(".clip-ended-banner")) {
      return;
    }
    const banner = el("div", "clip-ended-banner");
    banner.appendChild(el("strong", "", "本課片段已播完，主影片已自動暫停"));
    const actions = el("div", "clip-ended-actions");
    const replayBtn = el("button", "review-secondary-btn", "從頭重播");
    replayBtn.type = "button";
    replayBtn.addEventListener("click", function () {
      state.playbackMode = "normal";
      state.playbackBounds = null;
      state.clipEndAutoPaused = false;
      removeClipEndedBanner();
      seekAndPlay(state.activeLesson.meta.clip_start, 1);
    });
    const reviewBtn = el("button", "review-primary-btn", "整段原速複聽");
    reviewBtn.type = "button";
    reviewBtn.addEventListener("click", startFullReview);
    actions.appendChild(replayBtn);
    actions.appendChild(reviewBtn);
    banner.appendChild(actions);
    els.subtitlePanel.appendChild(banner);
  }

  function scrollSubtitleRowToCenter(row) {
    if (!row || !els.contentScroll) {
      return;
    }
    const containerRect = els.contentScroll.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    const rowOffsetInScroll = (rowRect.top - containerRect.top) + els.contentScroll.scrollTop;
    const targetTop = Core.computeCenteredScrollTop(
      els.contentScroll.clientHeight,
      rowOffsetInScroll,
      rowRect.height
    );
    els.contentScroll.scrollTo({ top: targetTop, behavior: "smooth" });
  }

  function updateKaraokeHighlight(subIdx, currentSec) {
    if (!state.activeLesson || state.lessonMode !== "subtitle") {
      return;
    }
    if (subIdx < 0) {
      return;
    }
    const sub = state.activeLesson.subtitles[subIdx];
    if (!sub || !Array.isArray(sub.tokens) || sub.tokens.length === 0) {
      return;
    }
    const activeTokIdx = Core.findActiveTokenIndex(sub.tokens, currentSec);
    const entry = subtitleRows[subIdx];
    if (!entry || highlightedToken === activeTokIdx) return;
    highlightedToken = activeTokIdx;
    entry.tokens.forEach(function (span, idx) {
      span.classList.toggle("is-current", idx === activeTokIdx);
      span.classList.toggle("is-spoken", activeTokIdx !== -1 && idx < activeTokIdx);
    });
  }

  function updateActiveSubtitleHighlight(newIdx, currentSec) {
    if (newIdx !== state.activeSubtitleIndex) {
      const previous = subtitleRows[state.activeSubtitleIndex];
      if (previous) {
        previous.row.classList.remove("active");
        previous.tokens.forEach(span => span.classList.remove("is-current", "is-spoken"));
      }
      state.activeSubtitleIndex = newIdx;
      highlightedToken = -1;
      const next = subtitleRows[newIdx];
      if (next) {
        next.row.classList.add("active");
        if (state.lessonMode === "subtitle") scrollSubtitleRowToCenter(next.row);
      }
    }
    updateKaraokeHighlight(newIdx, currentSec);
  }

  function renderStudyCard() {
    if (!state.activeLesson) {
      return;
    }
    const cards = state.activeLesson.cards || [];
    if (cards.length === 0) {
      return;
    }
    const idx = Math.max(0, Math.min(state.cardIndex, cards.length - 1));
    state.cardIndex = idx;
    const card = cards[idx];

    els.cardCounter.textContent = (idx + 1) + " / " + cards.length;
    els.prevCardBtn.disabled = idx === 0;
    els.nextCardBtn.disabled = idx === cards.length - 1;
    els.followBtn.hidden = state.followVideo;
    els.followStatus.hidden = !state.followVideo;

    clearNode(els.studyPanel);

    if (idx === 0 && state.activeLesson.meta && Array.isArray(state.activeLesson.meta.learning_goals) && state.activeLesson.meta.learning_goals.length > 0) {
      const goalsBox = el("section", "lesson-goals-banner");
      goalsBox.appendChild(el("div", "lesson-goals-title", "本課學習目標"));
      const ul = el("ul", "lesson-goals-list");
      state.activeLesson.meta.learning_goals.forEach(function (g) {
        ul.appendChild(el("li", "", g));
      });
      goalsBox.appendChild(ul);
      if (Array.isArray(state.activeLesson.meta.textbook_units) && state.activeLesson.meta.textbook_units.length > 0) {
        const unitLinksRow = el("div", "lesson-unit-links");
        state.activeLesson.meta.textbook_units.forEach(function (uid) {
          const a = el("a", "learn-unit-jump", "📖 對應教材 " + uid.replace("unit-", "Unit ") + " →");
          a.href = "/textbook/?unit=" + encodeURIComponent(uid);
          unitLinksRow.appendChild(a);
        });
        goalsBox.appendChild(unitLinksRow);
      }
      els.studyPanel.appendChild(goalsBox);
    }

    const head = el("div", "study-card-head");
    head.appendChild(el("h2", "study-card-title", card.title));
    const listenBtn = el("button", "listen-sentence-btn" + (state.playbackMode === "sentence" ? " playing" : ""), "▶ 聽這句");
    listenBtn.type = "button";
    listenBtn.addEventListener("click", function () {
      state.playbackMode = "sentence";
      state.playbackBounds = { start: card.listen_start, end: card.listen_end };
      state.clipEndAutoPaused = false;
      removeClipEndedBanner();
      seekAndPlay(card.listen_start, 1);
      renderStudyCard();
    });
    head.appendChild(listenBtn);
    els.studyPanel.appendChild(head);

    // Live quote block
    const quoteBlock = el("section", "study-block study-block-quote");
    const quoteHead = el("div", "quote-actions-row");
    quoteHead.appendChild(el("span", "study-badge study-badge-live", "直播原句"));
    const quoteJaEl = el("div", "quote-ja");
    const cardTokens = Core.collectTokensForRange(state.activeLesson.subtitles, card.listen_start, card.listen_end);
    state.activeCardTokens = cardTokens;
    if (cardTokens.length > 0) {
      cardTokens.forEach(function (tok, tIdx) {
        const sp = el("span", "quote-tok", tok.text);
        sp.dataset.cardTokIdx = String(tIdx);
        quoteJaEl.appendChild(sp);
      });
    } else {
      quoteJaEl.textContent = card.quote_ja;
    }
    if (supportsJapaneseTts()) {
      quoteHead.appendChild(makeTtsButton(card.quote_ja, "🔊 清楚朗讀", "標準日文慢速朗讀原句", 0.85, quoteJaEl));
    }
    quoteBlock.appendChild(quoteHead);
    quoteBlock.appendChild(quoteJaEl);
    if (card.quote_reading) {
      quoteBlock.appendChild(el("div", "quote-reading", card.quote_reading));
    }
    quoteBlock.appendChild(el("div", "quote-zh", card.quote_zh));
    els.studyPanel.appendChild(quoteBlock);

    // Full sentence structure breakdown
    if (Array.isArray(card.breakdown) && card.breakdown.length > 0) {
      const bdBlock = el("section", "study-block");
      bdBlock.appendChild(el("span", "study-badge study-badge-primary", "整句結構拆解"));
      const bdList = el("div", "breakdown-list");
      card.breakdown.forEach(function (part) {
        const row = el("div", "breakdown-row");
        const left = el("div", "breakdown-chunk-wrap");
        const chunkLine = el("div", "breakdown-chunk-line");
        if (supportsJapaneseTts()) {
          const speakChunk = part.reading ? part.reading.replace(/\s+/g, "") : part.chunk;
          chunkLine.appendChild(makeTtsButton(speakChunk, "🔊", "發音：" + part.chunk, 0.85));
        }
        const textStack = el("div", "vocab-word-stack");
        textStack.appendChild(el("span", "breakdown-chunk", part.chunk));
        if (part.reading) {
          textStack.appendChild(el("span", "breakdown-reading", part.reading));
        }
        chunkLine.appendChild(textStack);
        left.appendChild(chunkLine);
        const right = el("div", "breakdown-info");
        if (part.role) {
          right.appendChild(el("span", "breakdown-role", part.role));
        }
        right.appendChild(el("span", "breakdown-meaning", part.meaning));
        row.appendChild(left);
        row.appendChild(right);
        bdList.appendChild(row);
      });
      bdBlock.appendChild(bdList);
      els.studyPanel.appendChild(bdBlock);
    }

    // Complete vocabulary table for this sentence
    if (Array.isArray(card.vocab) && card.vocab.length > 0) {
      const vocabBlock = el("section", "study-block");
      vocabBlock.appendChild(el("span", "study-badge study-badge-extra", "本句單字（" + card.vocab.length + "）"));
      const vList = el("div", "vocab-list");
      card.vocab.forEach(function (v) {
        const row = el("div", "vocab-row");
        const left = el("div", "vocab-left");
        if (supportsJapaneseTts()) {
          const speakText = v.reading ? v.reading.replace(/\s+/g, "") : v.word;
          left.appendChild(makeTtsButton(speakText, "🔊", "發音：" + v.word, 0.85));
        }
        const stack = el("div", "vocab-word-stack");
        stack.appendChild(el("span", "vocab-word", v.word));
        if (v.reading) {
          stack.appendChild(el("span", "vocab-reading", v.reading));
        }
        left.appendChild(stack);
        const right = el("div", "vocab-right");
        if (v.pos) {
          right.appendChild(el("span", "vocab-pos", v.pos));
        }
        right.appendChild(el("span", "vocab-meaning", v.meaning));
        row.appendChild(left);
        row.appendChild(right);
        vList.appendChild(row);
      });
      vocabBlock.appendChild(vList);
      els.studyPanel.appendChild(vocabBlock);
    }

    // Grammar points (new full list)
    if (Array.isArray(card.grammar) && card.grammar.length > 0) {
      const gBlock = el("section", "study-block");
      gBlock.appendChild(el("span", "study-badge study-badge-primary", "句型與文法重點"));
      const gList = el("div", "grammar-list");
      card.grammar.forEach(function (g) {
        const item = el("div", "grammar-item");
        item.appendChild(el("div", "primary-term", g.pattern));
        item.appendChild(el("div", "primary-meaning", g.meaning));
        item.appendChild(el("p", "primary-exp", g.explanation));
        gList.appendChild(item);
      });
      gBlock.appendChild(gList);
      els.studyPanel.appendChild(gBlock);
    }

    // Backwards-compatible primary / extras blocks
    if (card.primary) {
      const primaryBlock = el("section", "study-block");
      primaryBlock.appendChild(el("span", "study-badge study-badge-primary", "主重點"));
      primaryBlock.appendChild(el("div", "primary-term", card.primary.term));
      primaryBlock.appendChild(el("div", "primary-meaning", card.primary.meaning));
      primaryBlock.appendChild(el("p", "primary-exp", card.primary.explanation));
      els.studyPanel.appendChild(primaryBlock);
    }

    if (Array.isArray(card.extras) && card.extras.length > 0) {
      const extraBlock = el("section", "study-block");
      extraBlock.appendChild(el("span", "study-badge study-badge-extra", "補充"));
      const list = el("div", "extra-list");
      card.extras.forEach(function (ex) {
        const item = el("div", "extra-item");
        item.appendChild(el("div", "extra-item-term", ex.term));
        item.appendChild(el("div", "extra-item-note", ex.note));
        list.appendChild(item);
      });
      extraBlock.appendChild(list);
      els.studyPanel.appendChild(extraBlock);
    }

    // Depth blocks: written_vs_spoken, confusable_grammar, listening_trap(s)
    const hasWvs = card.written_vs_spoken && (card.written_vs_spoken.written || card.written_vs_spoken.spoken);
    const hasConf = card.confusable_grammar && (card.confusable_grammar.pair || card.confusable_grammar.explanation);
    const traps = Array.isArray(card.listening_traps)
      ? card.listening_traps.filter(Boolean)
      : (card.listening_trap ? [card.listening_trap] : []);
    if (hasWvs || hasConf || traps.length > 0) {
      const depthBlock = el("section", "study-block depth-box");
      depthBlock.appendChild(el("span", "study-badge study-badge-depth", "深度解析・口語與聽力眉角"));
      if (hasWvs) {
        const wvs = el("div", "depth-compare");
        wvs.appendChild(el("div", "depth-label", "📝 書面語 vs 直播口語對照"));
        if (card.written_vs_spoken.written) {
          wvs.appendChild(el("p", "depth-line", "書面語：" + card.written_vs_spoken.written));
        }
        if (card.written_vs_spoken.spoken) {
          wvs.appendChild(el("p", "depth-line depth-line-spoken", "直播口語：" + card.written_vs_spoken.spoken));
        }
        const diffNote = card.written_vs_spoken.note || card.written_vs_spoken.diff_note;
        if (diffNote) {
          wvs.appendChild(el("p", "depth-note", diffNote));
        }
        depthBlock.appendChild(wvs);
      }
      if (hasConf) {
        const conf = el("div", "depth-confusable");
        conf.appendChild(el("div", "depth-label", "⚖️ 易混淆文法辨析"));
        if (card.confusable_grammar.pair) {
          conf.appendChild(el("p", "depth-pair", card.confusable_grammar.pair));
        }
        if (card.confusable_grammar.explanation) {
          conf.appendChild(el("p", "depth-note", card.confusable_grammar.explanation));
        }
        depthBlock.appendChild(conf);
      }
      if (traps.length > 0) {
        const trapWrap = el("div", "depth-trap");
        trapWrap.appendChild(el("div", "depth-label", "👂 常見聽錯陷阱"));
        traps.forEach(function (t) {
          trapWrap.appendChild(el("p", "depth-note", "• " + t));
        });
        depthBlock.appendChild(trapWrap);
      }
      els.studyPanel.appendChild(depthBlock);
    }

    // Daily examples
    if (Array.isArray(card.daily_examples) && card.daily_examples.length > 0) {
      const dailyBlock = el("section", "study-block study-block-daily");
      dailyBlock.appendChild(el("span", "study-badge study-badge-daily", "日常延伸例句（非直播原句）"));
      card.daily_examples.forEach(function (ex) {
        const item = el("div", "daily-item");
        const headRow = el("div", "daily-head-row");
        headRow.appendChild(el("div", "daily-ja", ex.ja));
        if (supportsJapaneseTts()) {
          headRow.appendChild(makeTtsButton(ex.ja, "🔊", "朗讀例句：" + ex.ja, 0.88));
        }
        item.appendChild(headRow);
        if (ex.reading) {
          item.appendChild(el("div", "daily-reading", ex.reading));
        }
        item.appendChild(el("div", "daily-zh", ex.zh));
        dailyBlock.appendChild(item);
      });
      els.studyPanel.appendChild(dailyBlock);
    }

    if (state.activeLesson.meta && state.activeLesson.meta.verification_note) {
      els.studyPanel.appendChild(el("p", "lesson-verify-note", state.activeLesson.meta.verification_note));
    }
  }

  function updateModeUI() {
    const mode = state.lessonMode;
    els.modeButtons.forEach(function (btn) {
      const active = btn.dataset.lessonMode === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    els.fullReviewBtn.classList.toggle("active", mode === "full-review");

    els.subtitleBar.hidden = mode !== "subtitle";
    els.studyBar.hidden = mode !== "study";
    els.subtitlePanel.hidden = mode !== "subtitle";
    els.studyPanel.hidden = mode !== "study";
    els.reviewPanel.hidden = mode !== "full-review";

    if (mode === "study") {
      renderStudyCard();
    } else if (mode === "subtitle") {
      renderSubtitleList();
    } else if (mode === "full-review") {
      els.reviewStateTitle.textContent = state.reviewEnded
        ? "整段複聽完成！聽懂大意了嗎？"
        : "專心聽原音，不看字幕與提示";
      els.reviewStateDesc.textContent = state.reviewEnded
        ? "已於片段結尾自動暫停。你可以再聽一次，或切回字幕／學習模式核對細節。"
        : "已暫時收起字幕與教材，從片段開頭以 1.0x 原速播放。隨時可以切回「字幕」或「學習」模式。";
    }
  }

  function startFullReview() {
    if (!state.activeLesson) {
      return;
    }
    state.lessonMode = "full-review";
    state.reviewEnded = false;
    state.playbackMode = "full-review";
    state.playbackBounds = {
      start: state.activeLesson.meta.clip_start,
      end: state.activeLesson.meta.clip_end
    };
    updateModeUI();
    seekAndPlay(state.activeLesson.meta.clip_start, 1);
  }

  function startPolling() {
    stopPolling();
    state.pollTimer = window.setInterval(function () {
      if (!state.activeLesson || !state.playerReady) {
        return;
      }
      const now = getCurrentPlayerTime();
      const clipStart = state.activeLesson.meta.clip_start;
      const clipEnd = state.activeLesson.meta.clip_end;
      const relNow = Math.max(0, Math.min(now - clipStart, clipEnd - clipStart));
      const relDur = Math.max(0, clipEnd - clipStart);
      const clock = Core.formatClock(relNow) + " / " + Core.formatClock(relDur) + (state.clipEndAutoPaused ? " · 已播完" : "");

      if (els.clipClock.textContent !== clock) els.clipClock.textContent = clock;
      if (now < clipEnd - 0.5 && state.clipEndAutoPaused) {
        state.clipEndAutoPaused = false;
        removeClipEndedBanner();
      }

      const nowMs = Date.now();
      if (state.seekGuardUntil && state.playbackBounds && now >= state.playbackBounds.start - 0.5 && now < state.playbackBounds.end - 0.25) {
        state.seekGuardUntil = 0;
      }

      if (Core.shouldStopForBounds(state.playbackMode, now, state.playbackBounds, nowMs, state.seekGuardUntil)) {
        const stoppedMode = state.playbackMode;
        state.playbackMode = "normal";
        state.playbackBounds = null;
        pausePlayer();
        if (stoppedMode === "full-review") {
          state.reviewEnded = true;
          if (state.activeLesson) {
            saveLearnProgress(function (p) { p.completed[state.activeLesson.id] = Date.now(); });
          }
          updateModeUI();
        } else if (stoppedMode === "sentence") {
          renderStudyCard();
        }
        return;
      }

      if (Core.shouldAutoPauseAtClipEnd(state.playbackMode, now, clipEnd, state.clipEndAutoPaused, nowMs, state.seekGuardUntil)) {
        state.clipEndAutoPaused = true;
        if (state.activeLesson) {
          saveLearnProgress(function (p) { p.completed[state.activeLesson.id] = Date.now(); });
        }
        pausePlayer();
        els.clipClock.textContent = Core.formatClock(relDur) + " / " + Core.formatClock(relDur) + " · 已播完";
        if (state.lessonMode === "subtitle") {
          renderClipEndedBanner();
        }
        return;
      }

      const subIdx = Core.findActiveSubtitleIndex(state.activeLesson.subtitles, now);
      updateActiveSubtitleHighlight(subIdx, now);

      if (state.lessonMode === "study" && !state.ttsTimer && state.activeCardTokens.length > 0) {
        const quoteEl = els.studyPanel.querySelector(".quote-ja");
        if (quoteEl) {
          const cardTokIdx = Core.findActiveTokenIndex(state.activeCardTokens, now);
          const inCardRange = now >= state.activeCardTokens[0].start - 0.1 && now <= state.activeCardTokens[state.activeCardTokens.length - 1].end + 0.1;
          quoteEl.classList.toggle("is-syncing", inCardRange && cardTokIdx !== -1);
          const spans = quoteEl.querySelectorAll(".quote-tok[data-card-tok-idx]");
          spans.forEach(function (sp, idx) {
            sp.classList.toggle("is-current", inCardRange && idx === cardTokIdx);
            sp.classList.toggle("is-spoken", inCardRange && cardTokIdx !== -1 && idx < cardTokIdx);
          });
        }
      }

      if (state.followVideo) {
        const cardIdx = Core.findActiveCardIndex(state.activeLesson.cards, now);
        if (cardIdx !== -1 && cardIdx !== state.cardIndex) {
          state.cardIndex = cardIdx;
          if (state.lessonMode === "study") {
            renderStudyCard();
            els.contentScroll.scrollTop = 0;
          }
        }
      }
    }, 60);
  }

  function mountYouTubePlayer(lesson) {
    destroyPlayer();
    const mountParent = document.querySelector(".lesson-player-aspect");
    clearNode(mountParent);
    const holder = document.createElement("div");
    holder.id = "lessonYoutubePlayer";
    mountParent.appendChild(holder);

    loadYouTubeApi().then(function (YT) {
      if (!state.activeLesson || state.activeLesson.id !== lesson.id) {
        return;
      }
      state.player = window.HoloViewerYoutubeEmbed.mount(YT,"lessonYoutubePlayer", {
        videoId: lesson.meta.video_id,
        playerVars: {
          start: Math.floor(lesson.meta.clip_start),
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          cc_load_policy: 0
        },
        events: {
          onReady: function () {
            state.playerReady = true;
            startPolling();
          }
        }
      });
    });
  }

  function openLesson(lessonId, pushHistory) {
    els.catalogStatus.textContent = "正在載入課程…";
    fetch(assetCfg.lessonUrl(lessonId), { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) {
          throw new Error("HTTP " + res.status);
        }
        return res.json();
      })
      .then(function (lesson) {
        state.activeLesson = lesson;
        const savedProg = saveLearnProgress(function (p) {
          p.lastLessonId = lesson.id;
          p.visited[lesson.id] = Date.now();
        });
        state.lessonMode = "subtitle";
        state.subLang = "ja";
        state.cardIndex = savedProg.lastLessonId === lesson.id ? Math.min(savedProg.lastCardIndex || 0, Math.max(0, (lesson.cards || []).length - 1)) : 0;
        state.followVideo = true;
        state.activeSubtitleIndex = -1;
        state.playbackMode = "normal";
        state.playbackBounds = null;
        state.clipEndAutoPaused = false;
        state.reviewEnded = false;

        document.body.classList.add("learn-lesson-active");
        els.catalogView.hidden = true;
        els.lessonView.hidden = false;

        els.lessonMemberPill.textContent = lesson.meta.member_nickname || lesson.meta.member_name;
        els.lessonMemberPill.style.background = lesson.meta.member_accent || "#A65788";
        els.lessonTopTitle.textContent = lesson.meta.title;
        els.clipClock.textContent = "0:00 / " + Core.formatClock(lesson.meta.clip_end - lesson.meta.clip_start);

        els.langButtons.forEach(function (btn) {
          btn.classList.toggle("active", btn.dataset.subLang === "ja");
        });

        if (pushHistory) {
          updateLessonUrl(lesson.id);
        }
        updateModeUI();
        mountYouTubePlayer(lesson);
      })
      .catch(function (err) {
        els.catalogStatus.textContent = "載入課程失敗：" + err.message;
      });
  }

  function bindEvents() {
    els.searchInput.addEventListener("input", function () {
      state.query = els.searchInput.value || "";
      renderCatalog();
    });

    els.viewTabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        state.catalogTab = tab.dataset.catalogTab;
        els.viewTabs.forEach(function (t) {
          const active = t === tab;
          t.classList.toggle("active", active);
          t.setAttribute("aria-selected", active ? "true" : "false");
        });
        renderCatalog();
      });
    });

    els.lessonBackBtn.addEventListener("click", function () {
      closeLesson(true);
    });

    els.modeButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        const nextMode = btn.dataset.lessonMode;
        if (state.playbackMode === "full-review") {
          state.playbackMode = "normal";
          state.playbackBounds = null;
        }
        state.lessonMode = nextMode;
        if (nextMode === "study" && state.followVideo && state.activeLesson) {
          const idx = Core.findActiveCardIndex(state.activeLesson.cards, getCurrentPlayerTime());
          if (idx !== -1) {
            state.cardIndex = idx;
          }
        }
        updateModeUI();
      });
    });

    els.fullReviewBtn.addEventListener("click", startFullReview);
    els.reviewReplayBtn.addEventListener("click", startFullReview);

    els.reviewToSubtitleBtn.addEventListener("click", function () {
      state.playbackMode = "normal";
      state.playbackBounds = null;
      state.lessonMode = "subtitle";
      updateModeUI();
    });

    els.reviewToStudyBtn.addEventListener("click", function () {
      state.playbackMode = "normal";
      state.playbackBounds = null;
      state.lessonMode = "study";
      updateModeUI();
    });

    els.langButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.subLang = btn.dataset.subLang;
        els.langButtons.forEach(function (b) {
          b.classList.toggle("active", b === btn);
        });
        renderSubtitleList();
      });
    });

    els.prevCardBtn.addEventListener("click", function () {
      if (!state.activeLesson || state.cardIndex <= 0) {
        return;
      }
      state.followVideo = false;
      state.cardIndex -= 1;
      renderStudyCard();
      els.contentScroll.scrollTop = 0;
    });

    els.nextCardBtn.addEventListener("click", function () {
      if (!state.activeLesson || state.cardIndex >= state.activeLesson.cards.length - 1) {
        return;
      }
      state.followVideo = false;
      state.cardIndex += 1;
      if (state.activeLesson) {
        saveLearnProgress(function (p) {
          p.lastCardIndex = state.cardIndex;
          if (state.cardIndex >= state.activeLesson.cards.length - 1) {
            p.completed[state.activeLesson.id] = Date.now();
          }
        });
      }
      renderStudyCard();
      els.contentScroll.scrollTop = 0;
    });

    els.followBtn.addEventListener("click", function () {
      if (!state.activeLesson) {
        return;
      }
      state.followVideo = true;
      const idx = Core.findActiveCardIndex(state.activeLesson.cards, getCurrentPlayerTime());
      if (idx !== -1) {
        state.cardIndex = idx;
      }
      renderStudyCard();
      els.contentScroll.scrollTop = 0;
    });

    window.addEventListener("popstate", function () {
      const params = new URLSearchParams(window.location.search);
      const lessonId = params.get("lesson");
      if (lessonId) {
        openLesson(lessonId, false);
      } else if (state.activeLesson) {
        closeLesson(false);
      }
    });
  }

  function initHubNavigation() {
    const hubTabs = Array.from(document.querySelectorAll("[data-learn-hub]"));
    const catalogPane = document.getElementById("learnCatalogPane");
    const flashcardView = document.getElementById("learnFlashcardView");
    const listeningView = document.getElementById("learnListeningView");
    if (!hubTabs.length || !catalogPane || !flashcardView || !listeningView) {
      return { setHubView: function () {} };
    }

    if (window.HoloLearnStudio && typeof window.HoloLearnStudio.init === "function") {
      window.HoloLearnStudio.init({
        assetConfig: assetCfg,
        flashcardRoot: flashcardView,
        listeningRoot: listeningView,
        onOpenLesson: function (lessonId) {
          if (lessonId) {
            openLesson(lessonId, true);
          }
        }
      });
    }

    function setHubView(viewName, updateUrl) {
      const next = (viewName === "flashcards" || viewName === "listening") ? viewName : "catalog";
      if (window.HoloLearnStudio && typeof window.HoloLearnStudio.stopAudio === "function") {
        window.HoloLearnStudio.stopAudio();
      }
      hubTabs.forEach(function (btn) {
        const active = btn.dataset.learnHub === next;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
      });
      catalogPane.hidden = next !== "catalog";
      flashcardView.hidden = next !== "flashcards";
      listeningView.hidden = next !== "listening";
      if (next !== "catalog" && window.HoloLearnStudio && typeof window.HoloLearnStudio.activateTab === "function") {
        window.HoloLearnStudio.activateTab(next);
      }
      if (updateUrl && window.history && typeof window.history.replaceState === "function") {
        const url = new URL(window.location.href);
        if (next === "catalog") {
          url.searchParams.delete("view");
          url.searchParams.delete("deck");
        } else {
          url.searchParams.set("view", next);
        }
        window.history.replaceState({}, "", url.pathname + url.search);
      }
    }

    hubTabs.forEach(function (btn) {
      btn.addEventListener("click", function () {
        setHubView(btn.dataset.learnHub, true);
      });
    });

    return { setHubView: setHubView };
  }

  function init() {
    bindEvents();
    const hub = initHubNavigation();
    fetch(assetCfg.indexUrl, { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) {
          throw new Error("HTTP " + res.status);
        }
        return res.json();
      })
      .then(function (data) {
        state.indexData = data;
        renderFilterPills();
        renderCatalog();
        const params = new URLSearchParams(window.location.search);
        const initialLesson = params.get("lesson");
        const initialView = params.get("view");
        const initialDeck = params.get("deck");
        if (initialLesson) {
          openLesson(initialLesson, false);
        } else if (initialView === "flashcards") {
          hub.setHubView("flashcards", false);
          if (initialDeck && window.HoloLearnStudio && typeof window.HoloLearnStudio.openDeck === "function") {
            window.HoloLearnStudio.openDeck(initialDeck);
          }
        } else if (initialView === "listening") {
          hub.setHubView("listening", false);
          if (initialDeck && window.HoloLearnStudio && typeof window.HoloLearnStudio.openListeningFilter === "function") {
            window.HoloLearnStudio.openListeningFilter(initialDeck);
          }
        }
      })
      .catch(function (err) {
        els.catalogStatus.textContent = "載入教材目錄失敗：" + err.message;
      });
  }

  init();
})();
