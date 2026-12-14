(function () {
  "use strict";

  const Core = window.HoloTextbookCore;
  const assetCfg = Core.resolveTextbookAssetConfig(window.HOLOVIEWER_CONFIG || {}, window.location);
  const STORAGE_KEY = "holodocchi_textbook_progress_v1";

  const state = {
    indexData: null,
    level: "all",
    query: "",
    activeUnit: null,
    dialogueMode: "stream", // "stream" | "polite"
    quizSelections: {},
    activeTtsBtn: null,
    progress: loadProgress()
  };

  const els = {
    catalogView: document.getElementById("tbCatalogView"),
    heroTitle: document.getElementById("tbHeroTitle"),
    heroCopy: document.getElementById("tbHeroCopy"),
    progressStrip: document.getElementById("tbProgressStrip"),
    searchInput: document.getElementById("tbSearchInput"),
    levelFilters: document.getElementById("tbLevelFilters"),
    catalogStatus: document.getElementById("tbCatalogStatus"),
    catalogGrid: document.getElementById("tbCatalogGrid"),

    unitView: document.getElementById("tbUnitView"),
    backBtn: document.getElementById("tbBackBtn"),
    unitBadge: document.getElementById("tbUnitBadge"),
    unitTopTitle: document.getElementById("tbUnitTopTitle"),
    sectionNav: document.getElementById("tbSectionNav"),
    sectionTabs: Array.from(document.querySelectorAll("[data-sec-target]")),
    unitBody: document.getElementById("tbUnitBody"),

    refView: document.getElementById("tbRefView"),
    refBackBtn: document.getElementById("tbRefBackBtn"),
    refTopTitle: document.getElementById("tbRefTopTitle"),
    refBody: document.getElementById("tbRefBody")
  };

  function hasJapaneseTtsVoice() {
    if (!window.speechSynthesis || typeof window.speechSynthesis.getVoices !== "function") {
      return false;
    }
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) {
      return typeof SpeechSynthesisUtterance === "function";
    }
    return voices.some(function (v) {
      return v.lang && v.lang.toLowerCase().indexOf("ja") === 0;
    });
  }

  function syncTtsButtonsVisibility() {
    const supported = hasJapaneseTtsVoice();
    const btns = document.querySelectorAll(".tb-tts-btn");
    btns.forEach(function (b) {
      b.hidden = !supported;
    });
  }

  if (window.speechSynthesis && "onvoiceschanged" in window.speechSynthesis) {
    window.speechSynthesis.onvoiceschanged = syncTtsButtonsVisibility;
  }

  function loadProgress() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return {};
      }
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_err) {
      return {};
    }
  }

  function saveProgress(unitId, result) {
    state.progress[unitId] = {
      correct: result.correct,
      total: result.total,
      completed: result.completed,
      updatedAt: new Date().toISOString()
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.progress));
    } catch (_err) {
      // ignore storage quota errors
    }
  }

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

  function stopTts() {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    if (state.activeTtsBtn) {
      state.activeTtsBtn.classList.remove("speaking");
      state.activeTtsBtn = null;
    }
  }

  function speakJapanese(text, btn) {
    if (!window.speechSynthesis) {
      return;
    }
    if (state.activeTtsBtn === btn) {
      stopTts();
      return;
    }
    stopTts();
    const cleaned = String(text || "").replace(/www+/gi, "").trim();
    if (!cleaned) {
      return;
    }
    const utter = new SpeechSynthesisUtterance(cleaned);
    utter.lang = "ja-JP";
    utter.rate = 0.88;
    const voices = window.speechSynthesis.getVoices();
    const jaVoice = voices.find(function (v) {
      return v.lang && v.lang.toLowerCase().indexOf("ja") === 0;
    });
    if (jaVoice) {
      utter.voice = jaVoice;
    }
    state.activeTtsBtn = btn;
    btn.classList.add("speaking");
    utter.onend = function () {
      if (state.activeTtsBtn === btn) {
        btn.classList.remove("speaking");
        state.activeTtsBtn = null;
      }
    };
    utter.onerror = function () {
      if (state.activeTtsBtn === btn) {
        btn.classList.remove("speaking");
        state.activeTtsBtn = null;
      }
    };
    window.speechSynthesis.speak(utter);
  }

  function createTtsButton(jaText, label) {
    if (!hasJapaneseTtsVoice()) {
      return null;
    }
    const btn = el("button", "tb-tts-btn", label || "🔊 朗讀");
    btn.type = "button";
    btn.setAttribute("aria-label", "朗讀日文：" + jaText);
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      speakJapanese(jaText, btn);
    });
    return btn;
  }

  function appendIf(parent, child) {
    if (child) {
      parent.appendChild(child);
    }
  }

  function renderOriginBox(origin) {
    if (!origin || typeof origin !== "object") {
      return null;
    }
    const box = el("div", "tb-origin-box");
    const row = el("div", "tb-origin-row");
    const kind = origin.kind || "loan";
    const langLabel = origin.lang ? "（" + Core.formatOriginLang(origin.lang) + "）" : "";

    if (kind === "wasei") {
      row.appendChild(el("span", "tb-origin-badge wasei", "和製英語"));
      if (origin.word) {
        row.appendChild(el("span", "tb-origin-badge loan", "← " + origin.word + langLabel));
      }
    } else if (kind === "shifted") {
      row.appendChild(el("span", "tb-origin-badge shifted", "語意不同"));
      if (origin.word) {
        row.appendChild(el("span", "tb-origin-badge loan", "← " + origin.word + langLabel));
      }
    } else if (kind === "native") {
      row.appendChild(el("span", "tb-origin-badge native", "非外來語"));
    } else {
      row.appendChild(el("span", "tb-origin-badge loan", "← " + (origin.word || "") + langLabel));
    }

    if (origin.short_of) {
      row.appendChild(el("span", "tb-origin-badge loan", "縮略：" + origin.short_of));
    }
    if (origin.confidence === "medium" || origin.confidence === "low") {
      row.appendChild(el("span", "tb-unverified-tag", "來源待確認"));
    }
    box.appendChild(row);

    if (origin.note) {
      box.appendChild(el("div", "tb-origin-note", origin.note));
    }
    return box;
  }

  function createCopyButton(text) {
    const btn = el("button", "tb-copy-btn", "複製");
    btn.type = "button";
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          btn.textContent = "已複製！";
          window.setTimeout(function () {
            btn.textContent = "複製";
          }, 1400);
        }).catch(function () {
          btn.textContent = "複製失敗";
        });
      }
    });
    return btn;
  }

  function renderProgressStrip() {
    if (!state.indexData || !Array.isArray(state.indexData.units)) {
      els.progressStrip.hidden = true;
      return;
    }
    const total = state.indexData.units.length;
    let done = 0;
    for (let i = 0; i < total; i += 1) {
      const p = state.progress[state.indexData.units[i].id];
      if (p && p.completed) {
        done += 1;
      }
    }
    els.progressStrip.textContent = "學習進度：已完成 " + done + " / " + total + " 單元（共 " + total + " 課零基礎到 N5）";
    els.progressStrip.hidden = false;
  }

  function renderLevelFilters() {
    if (!state.indexData) {
      return;
    }
    clearNode(els.levelFilters);
    const levels = ["all"];
    state.indexData.units.forEach(function (u) {
      if (u.level && levels.indexOf(u.level) === -1) {
        levels.push(u.level);
      }
    });

    levels.forEach(function (lv) {
      const label = lv === "all" ? "全部程度" : lv;
      const btn = el("button", "tb-pill" + (state.level === lv ? " active" : ""), label);
      btn.type = "button";
      btn.addEventListener("click", function () {
        state.level = lv;
        renderLevelFilters();
        renderCatalog();
      });
      els.levelFilters.appendChild(btn);
    });
  }

  function renderCatalog() {
    if (!state.indexData) {
      return;
    }
    const units = Core.filterUnits(state.indexData.units, {
      level: state.level,
      query: state.query
    });
    clearNode(els.catalogGrid);

    if (units.length === 0) {
      els.catalogStatus.textContent = "沒有符合篩選條件的單元，試著清空搜尋關鍵字看看。";
      return;
    }
    els.catalogStatus.textContent = "共 " + units.length + " 個基礎單元・點選任一單元開始學習";

    units.forEach(function (unit) {
      const card = el("button", "tb-unit-card");
      card.type = "button";
      card.addEventListener("click", function () {
        openUnit(unit.id, true);
      });

      const top = el("div", "tb-card-top");
      const leftMeta = el("div", "tb-chip-list");
      leftMeta.appendChild(el("span", "tb-badge", unit.badge));
      leftMeta.appendChild(el("span", "tb-level-tag", unit.level));
      if (unit.status === "draft") {
        leftMeta.appendChild(el("span", "tb-level-tag", "骨架草稿"));
      }
      top.appendChild(leftMeta);

      const saved = state.progress[unit.id];
      if (saved && saved.completed) {
        top.appendChild(el("span", "tb-done-tag", "測驗 " + saved.correct + "/" + saved.total));
      }
      card.appendChild(top);

      card.appendChild(el("h2", "", unit.title));
      card.appendChild(el("p", "tb-card-cando", "學完能做到：" + unit.can_do));

      if (Array.isArray(unit.grammar_focus) && unit.grammar_focus.length > 0) {
        const chips = el("div", "tb-chip-list");
        unit.grammar_focus.forEach(function (g) {
          chips.appendChild(el("span", "tb-chip", g));
        });
        card.appendChild(chips);
      }

      const footer = el("div", "tb-card-footer");
      footer.appendChild(el("span", "", unit.pattern_count + " 句型・" + unit.vocab_count + " 單字・" + unit.quiz_count + " 測驗"));
      footer.appendChild(el("span", "", "約 " + unit.estimated_minutes + " 分鐘"));
      card.appendChild(footer);

      els.catalogGrid.appendChild(card);
    });
  }

  function showCatalog(pushUrl) {
    stopTts();
    state.activeUnit = null;
    els.unitView.hidden = true;
    if (els.refView) {
      els.refView.hidden = true;
    }
    els.catalogView.hidden = false;
    document.title = "Hololive 日文基礎教材 · HoloDocchi";
    renderProgressStrip();
    renderCatalog();
    if (pushUrl) {
      window.history.pushState({}, "", window.location.pathname);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function renderUnitOverview(unit) {
    const sec = el("section", "tb-block");
    const header = el("div", "tb-block-header");
    header.appendChild(el("p", "tb-block-kicker", unit.badge + " · " + unit.level + " · 約 " + unit.estimated_minutes + " 分鐘"));
    header.appendChild(el("h2", "", unit.title));
    sec.appendChild(header);

    sec.appendChild(el("p", "tb-overview-text", unit.overview));
    const cando = el("div", "tb-cando-box", "本課學習目標：" + unit.can_do);
    sec.appendChild(cando);

    if (Array.isArray(unit.mindsets) && unit.mindsets.length > 0) {
      unit.mindsets.forEach(function (m) {
        const title = el("h3", "", m.title);
        title.style.marginTop = "16px";
        title.style.marginBottom = "6px";
        title.style.fontSize = "15px";
        sec.appendChild(title);
        const ul = el("ul", "tb-mindset-list");
        (m.points || []).forEach(function (pt) {
          ul.appendChild(el("li", "", pt));
        });
        sec.appendChild(ul);
      });
    }
    return sec;
  }

  function renderPatternsSection(unit) {
    const sec = el("section", "tb-block");
    sec.id = "sec-patterns";
    const header = el("div", "tb-block-header");
    header.appendChild(el("p", "tb-block-kicker", "CORE PATTERNS"));
    header.appendChild(el("h2", "", "核心句型（禮貌標準體 × Hololive 直播口語對照）"));
    sec.appendChild(header);

    const list = el("div", "tb-pattern-list");
    (unit.patterns || []).forEach(function (p, idx) {
      const card = el("div", "tb-pattern-card");
      const head = el("div", "tb-pattern-head");
      head.appendChild(el("h3", "tb-pattern-formula", (idx + 1) + ". " + p.formula));
      if (p.reference) {
        head.appendChild(el("span", "tb-pattern-ref", p.reference));
      }
      card.appendChild(head);
      card.appendChild(el("p", "tb-pattern-meaning", p.meaning));
      card.appendChild(el("p", "tb-pattern-exp", p.explanation));

      const grid = el("div", "tb-compare-grid");
      (p.comparisons || []).forEach(function (c) {
        const item = el("div", "tb-compare-item " + (c.tag === "polite" ? "polite" : "stream"));
        const top = el("div", "tb-compare-top");
        top.appendChild(el("span", "tb-style-badge", c.style));
        appendIf(top, createTtsButton(c.ja, "🔊 朗讀"));
        item.appendChild(top);
        item.appendChild(el("p", "tb-ja-line", c.ja));
        if (c.reading) {
          item.appendChild(el("p", "tb-reading-line", c.reading));
        }
        item.appendChild(el("p", "tb-zh-line", c.zh));
        if (Array.isArray(c.chunks) && c.chunks.length > 0) {
          const chunksWrap = el("div", "tb-chunks-row");
          c.chunks.forEach(function (ch) {
            const pill = el("span", "tb-chunk-pill");
            pill.appendChild(el("strong", "", ch.text));
            pill.appendChild(el("span", "tb-chunk-mean", " " + ch.meaning));
            chunksWrap.appendChild(pill);
          });
          item.appendChild(chunksWrap);
        }
        if (c.note) {
          item.appendChild(el("p", "tb-note-line", "提示：" + c.note));
        }
        grid.appendChild(item);
      });
      card.appendChild(grid);
      list.appendChild(card);
    });
    sec.appendChild(list);
    return sec;
  }

  function renderVocabSection(unit) {
    const sec = el("section", "tb-block");
    sec.id = "sec-vocab";
    const header = el("div", "tb-block-header");
    header.appendChild(el("p", "tb-block-kicker", "VOCABULARY"));
    header.appendChild(el("h2", "", "本課精選高頻單字（點擊朗讀發音）"));
    sec.appendChild(header);

    (unit.vocab_groups || []).forEach(function (grp) {
      const wrap = el("div", "tb-vocab-group");
      wrap.appendChild(el("h3", "", grp.title));
      const grid = el("div", "tb-vocab-grid");
      (grp.items || []).forEach(function (item) {
        const card = el("div", "tb-vocab-card");
        const head = el("div", "tb-vocab-head");
        const left = el("div");
        left.appendChild(el("div", "tb-vocab-word", item.word));
        left.appendChild(el("div", "tb-vocab-reading", item.reading + " · " + item.pos));
        head.appendChild(left);
        appendIf(head, createTtsButton(item.reading || item.word, "🔊"));
        card.appendChild(head);
        card.appendChild(el("div", "tb-vocab-meaning", item.meaning));
        appendIf(card, renderOriginBox(item.origin));
        if (item.tip) {
          card.appendChild(el("div", "tb-vocab-tip", item.tip));
        }
        grid.appendChild(card);
      });
      wrap.appendChild(grid);
      sec.appendChild(wrap);
    });
    return sec;
  }

  function renderDialogueSection(unit) {
    const sec = el("section", "tb-block");
    sec.id = "sec-dialogue";
    const header = el("div", "tb-block-header");
    header.appendChild(el("p", "tb-block-kicker", "MINI DIALOGUE"));
    header.appendChild(el("h2", "", "雙版本迷你對話（禮貌標準 vs 直播口語）"));
    sec.appendChild(header);

    const dlg = unit.dialogues || {};
    const situationEl = el("p", "tb-overview-text", "");
    sec.appendChild(situationEl);

    const tabs = el("div", "tb-dialogue-tabs");
    const streamBtn = el("button", "tb-dialogue-tab" + (state.dialogueMode === "stream" ? " active" : ""), "Hololive 直播口語版");
    streamBtn.type = "button";
    const politeBtn = el("button", "tb-dialogue-tab" + (state.dialogueMode === "polite" ? " active" : ""), "禮貌標準版");
    politeBtn.type = "button";
    tabs.appendChild(streamBtn);
    tabs.appendChild(politeBtn);
    sec.appendChild(tabs);

    const linesContainer = el("div", "tb-dialogue-lines");
    sec.appendChild(linesContainer);

    function drawDialogue() {
      clearNode(linesContainer);
      streamBtn.classList.toggle("active", state.dialogueMode === "stream");
      politeBtn.classList.toggle("active", state.dialogueMode === "polite");
      const active = state.dialogueMode === "polite" ? dlg.polite : dlg.stream;
      const sit = (active && active.situation) || dlg.situation || "";
      situationEl.textContent = sit ? "情境：" + sit : "";
      if (!active || !Array.isArray(active.lines)) {
        return;
      }
      active.lines.forEach(function (line) {
        const box = el("div", "tb-dialogue-line");
        const top = el("div", "tb-dialogue-top");
        top.appendChild(el("span", "tb-speaker-pill", line.speaker));
        appendIf(top, createTtsButton(line.ja, "🔊 朗讀"));
        box.appendChild(top);
        box.appendChild(el("p", "tb-ja-line", line.ja));
        if (line.reading) {
          box.appendChild(el("p", "tb-reading-line", line.reading));
        }
        box.appendChild(el("p", "tb-zh-line", line.zh));
        if (Array.isArray(line.chunks) && line.chunks.length > 0) {
          const chunksWrap = el("div", "tb-chunks-row");
          line.chunks.forEach(function (ch) {
            const pill = el("span", "tb-chunk-pill");
            pill.appendChild(el("strong", "", ch.text));
            pill.appendChild(el("span", "tb-chunk-mean", " " + ch.meaning));
            chunksWrap.appendChild(pill);
          });
          box.appendChild(chunksWrap);
        }
        linesContainer.appendChild(box);
      });
    }

    streamBtn.addEventListener("click", function () {
      state.dialogueMode = "stream";
      drawDialogue();
    });
    politeBtn.addEventListener("click", function () {
      state.dialogueMode = "polite";
      drawDialogue();
    });
    drawDialogue();
    return sec;
  }

  function renderLiveChatSection(unit) {
    const sec = el("section", "tb-block");
    sec.id = "sec-chat";
    const header = el("div", "tb-block-header");
    header.appendChild(el("p", "tb-block-kicker", "LIVE CHAT CHEAT SHEET"));
    header.appendChild(el("h2", "", "聊天室馬上能用的一句話"));
    sec.appendChild(header);

    const list = el("div", "tb-chat-list");
    (unit.live_chat_phrases || []).forEach(function (phrase) {
      const item = el("div", "tb-chat-item");
      const top = el("div", "tb-chat-top");
      top.appendChild(el("span", "tb-style-badge", phrase.tone + " · " + phrase.when));
      const actions = el("div", "tb-chat-actions");
      appendIf(actions, createTtsButton(phrase.ja, "🔊"));
      actions.appendChild(createCopyButton(phrase.ja));
      top.appendChild(actions);
      item.appendChild(top);
      item.appendChild(el("p", "tb-ja-line", phrase.ja));
      if (phrase.reading) {
        item.appendChild(el("p", "tb-reading-line", phrase.reading));
      }
      item.appendChild(el("p", "tb-zh-line", phrase.zh));
      list.appendChild(item);
    });
    sec.appendChild(list);
    return sec;
  }

  function renderQuizSection(unit) {
    const sec = el("section", "tb-block");
    sec.id = "sec-quiz";
    const header = el("div", "tb-block-header");
    header.appendChild(el("p", "tb-block-kicker", "INTERACTIVE QUIZ"));
    header.appendChild(el("h2", "", "隨堂小測驗（共 " + (unit.quiz || []).length + " 題・即時批改）"));
    sec.appendChild(header);

    const list = el("div", "tb-quiz-list");
    const summaryBox = el("div", "tb-quiz-summary");
    sec.appendChild(list);
    sec.appendChild(summaryBox);

    function drawQuiz() {
      clearNode(list);
      const reviewItems = (unit.review && Array.isArray(unit.review.items)) ? unit.review.items : [];
      const questions = reviewItems.concat(unit.quiz || []);
      questions.forEach(function (q, idx) {
        const card = el("div", "tb-quiz-card");
        card.appendChild(el("span", "tb-level-tag", "第 " + (idx + 1) + " 題 · " + (q.type || "測驗")));
        card.appendChild(el("p", "tb-quiz-q", q.question));

        const chosen = state.quizSelections[q.id];
        const hasAnswered = typeof chosen === "number";
        const optsWrap = el("div", "tb-quiz-options");

        (q.options || []).forEach(function (optText, optIdx) {
          const btn = el("button", "tb-quiz-opt", optText);
          btn.type = "button";
          if (hasAnswered) {
            btn.disabled = true;
            if (optIdx === q.answer_index) {
              btn.classList.add("correct");
            } else if (optIdx === chosen && chosen !== q.answer_index) {
              btn.classList.add("wrong");
            }
          }
          btn.addEventListener("click", function () {
            state.quizSelections[q.id] = optIdx;
            const score = Core.scoreQuiz(questions, state.quizSelections);
            if (score.completed) {
              saveProgress(unit.id, score);
            }
            drawQuiz();
          });
          optsWrap.appendChild(btn);
        });
        card.appendChild(optsWrap);

        if (hasAnswered && q.explanation) {
          const verdict = chosen === q.answer_index ? "答對了！" : "再看一次解析：";
          card.appendChild(el("div", "tb-quiz-exp", verdict + " " + q.explanation));
        }
        list.appendChild(card);
      });

      const score = Core.scoreQuiz(questions, state.quizSelections);
      clearNode(summaryBox);
      if (score.completed) {
        summaryBox.appendChild(el("span", "", "測驗完成！得分：" + score.correct + " / " + score.total + " 題"));
      } else {
        summaryBox.appendChild(el("span", "", "已作答 " + score.answered + " / " + score.total + " 題（目前答對 " + score.correct + " 題）"));
      }
      const retryBtn = el("button", "tb-retry-btn", "重新測驗");
      retryBtn.type = "button";
      retryBtn.addEventListener("click", function () {
        state.quizSelections = {};
        drawQuiz();
      });
      summaryBox.appendChild(retryBtn);
    }

    drawQuiz();
    return sec;
  }

  function renderMcCornerSection(unit) {
    if (!Array.isArray(unit.mc_corner) || unit.mc_corner.length === 0) {
      return null;
    }
    const sec = el("section", "tb-block");
    const header = el("div", "tb-block-header");
    header.appendChild(el("p", "tb-block-kicker", "LIVE MC CORNER"));
    header.appendChild(el("h2", "", "🎤 演唱會 MC 小抄（先求聽得出來）"));
    sec.appendChild(header);

    const list = el("div", "tb-chat-list");
    unit.mc_corner.forEach(function (mc) {
      const item = el("div", "tb-chat-item");
      const top = el("div", "tb-chat-top");
      top.appendChild(el("span", "tb-style-badge", mc.scene + (mc.member ? " · " + mc.member : "")));
      appendIf(top, createTtsButton(mc.ja, "🔊 朗讀"));
      item.appendChild(top);
      item.appendChild(el("p", "tb-ja-line", mc.ja));
      if (mc.reading) {
        item.appendChild(el("p", "tb-reading-line", mc.reading));
      }
      item.appendChild(el("p", "tb-zh-line", mc.zh));
      list.appendChild(item);
    });
    sec.appendChild(list);
    return sec;
  }

  function renderScenesSection(unit) {
    if (!Array.isArray(unit.scenes) || unit.scenes.length === 0) {
      return null;
    }
    const sec = el("section", "tb-block");
    const header = el("div", "tb-block-header");
    header.appendChild(el("p", "tb-block-kicker", "LIVE MC SCENES"));
    header.appendChild(el("h2", "", "🎤 演唱會 MC 8 大場景實戰"));
    sec.appendChild(header);

    unit.scenes.forEach(function (sc) {
      const grp = el("div", "tb-vocab-group");
      grp.appendChild(el("h3", "", sc.title));
      const list = el("div", "tb-chat-list");
      (sc.phrases || []).forEach(function (ph) {
        const item = el("div", "tb-chat-item");
        const top = el("div", "tb-chat-top");
        top.appendChild(el("span", "tb-style-badge", "對應 U" + ph.needs_unit + (ph.member ? " · " + ph.member : "")));
        appendIf(top, createTtsButton(ph.ja, "🔊 朗讀"));
        item.appendChild(top);
        item.appendChild(el("p", "tb-ja-line", ph.ja));
        if (ph.reading) {
          item.appendChild(el("p", "tb-reading-line", ph.reading));
        }
        item.appendChild(el("p", "tb-zh-line", ph.zh));
        list.appendChild(item);
      });
      grp.appendChild(list);
      sec.appendChild(grp);
    });
    return sec;
  }

  function renderRelatedClipsSection(unit) {
    if (!Array.isArray(unit.related_clips) || unit.related_clips.length === 0) {
      return null;
    }
    const sec = el("section", "tb-block");
    const header = el("div", "tb-block-header");
    header.appendChild(el("p", "tb-block-kicker", "OPTIONAL LISTENING"));
    header.appendChild(el("h2", "", "延伸閱讀：對應 Holodocchi 原片聽力課"));
    sec.appendChild(header);

    const list = el("div", "tb-clips-list");
    unit.related_clips.forEach(function (clip) {
      const link = el("a", "tb-clip-link");
      link.href = "/learn/?lesson=" + encodeURIComponent(clip.lesson_id);
      link.appendChild(el("div", "tb-clip-title", "▶ " + clip.title));
      if (clip.note) {
        link.appendChild(el("div", "tb-clip-note", clip.note));
      }
      list.appendChild(link);
    });
    sec.appendChild(list);
    return sec;
  }

  function renderUnitPager(unit) {
    const pager = el("nav", "tb-unit-pager");
    pager.setAttribute("aria-label", "單元切換");
    const units = (state.indexData && state.indexData.units) || [];
    const idx = units.findIndex(function (u) { return u.id === unit.id; });

    if (idx > 0) {
      const prev = units[idx - 1];
      const prevBtn = el("button", "tb-pager-btn", "← 上一單元：" + prev.badge);
      prevBtn.type = "button";
      prevBtn.addEventListener("click", function () {
        openUnit(prev.id, true);
      });
      pager.appendChild(prevBtn);
    } else {
      const homeBtn = el("button", "tb-pager-btn", "← 返回單元目錄");
      homeBtn.type = "button";
      homeBtn.addEventListener("click", function () {
        showCatalog(true);
      });
      pager.appendChild(homeBtn);
    }

    if (idx !== -1 && idx < units.length - 1) {
      const next = units[idx + 1];
      const nextBtn = el("button", "tb-pager-btn primary", "下一單元：" + next.badge + " →");
      nextBtn.type = "button";
      nextBtn.addEventListener("click", function () {
        openUnit(next.id, true);
      });
      pager.appendChild(nextBtn);
    }
    return pager;
  }

  function renderUnit(unit) {
    state.activeUnit = unit;
    state.quizSelections = {};
    els.catalogView.hidden = true;
    els.unitView.hidden = false;
    els.unitBadge.textContent = unit.badge;
    els.unitTopTitle.textContent = unit.title;
    document.title = unit.badge + " " + unit.title + " · Hololive 日文基礎教材";

    clearNode(els.unitBody);
    els.unitBody.appendChild(renderUnitOverview(unit));
    els.unitBody.appendChild(renderVocabSection(unit));
    els.unitBody.appendChild(renderPatternsSection(unit));
    els.unitBody.appendChild(renderDialogueSection(unit));
    els.unitBody.appendChild(renderLiveChatSection(unit));
    const scenesSec = renderScenesSection(unit);
    if (scenesSec) {
      els.unitBody.appendChild(scenesSec);
    }
    const mcSec = renderMcCornerSection(unit);
    if (mcSec) {
      els.unitBody.appendChild(mcSec);
    }
    els.unitBody.appendChild(renderQuizSection(unit));
    const clipsSec = renderRelatedClipsSection(unit);
    if (clipsSec) {
      els.unitBody.appendChild(clipsSec);
    }
    els.unitBody.appendChild(renderUnitPager(unit));
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function renderKanaRef(data) {
    let displayMode = "hira"; // "hira" | "kata" | "both"
    const introBlock = el("section", "tb-block");
    introBlock.appendChild(el("p", "tb-block-kicker", "KANA REFERENCE"));
    introBlock.appendChild(el("h2", "", data.title));
    introBlock.appendChild(el("p", "tb-overview-text", data.intro));

    const linksRow = el("div", "tb-ref-bar");
    const imeLink = el("a", "tb-ref-link", "日文輸入法指南 →");
    imeLink.href = "?ref=ime";
    linksRow.appendChild(imeLink);
    const lwLink = el("a", "tb-ref-link", "高頻外來語速查 →");
    lwLink.href = "?ref=loanwords";
    linksRow.appendChild(lwLink);
    introBlock.appendChild(linksRow);

    if (Array.isArray(data.recommended_tools) && data.recommended_tools.length > 0) {
      const h3 = el("h3", "", "推薦假名速讀練習工具");
      h3.style.marginTop = "14px";
      introBlock.appendChild(h3);
      const tList = el("div", "tb-clips-list");
      data.recommended_tools.forEach(function (t) {
        const a = el("a", "tb-clip-link");
        a.href = t.url;
        a.target = "_blank";
        a.rel = "noopener";
        a.appendChild(el("div", "tb-clip-title", t.name + " ↗"));
        a.appendChild(el("div", "tb-clip-note", t.desc));
        tList.appendChild(a);
      });
      introBlock.appendChild(tList);
    }

    if (Array.isArray(data.practice_tips) && data.practice_tips.length > 0) {
      const ul = el("ul", "tb-mindset-list");
      data.practice_tips.forEach(function (pt) {
        ul.appendChild(el("li", "", pt));
      });
      introBlock.appendChild(ul);
    }
    els.refBody.appendChild(introBlock);

    // Anchor bar + display mode toggle
    const ctrlBlock = el("section", "tb-block");
    const modeRow = el("div", "tb-filter-row");
    const modes = [
      { id: "hira", label: "平假名" },
      { id: "kata", label: "片假名" },
      { id: "both", label: "平／片並排" }
    ];
    const sectionsHost = el("div", "tb-unit-body");

    function drawSections() {
      clearNode(modeRow);
      modes.forEach(function (m) {
        const b = el("button", "tb-pill" + (displayMode === m.id ? " active" : ""), m.label);
        b.type = "button";
        b.addEventListener("click", function () {
          displayMode = m.id;
          drawSections();
        });
        modeRow.appendChild(b);
      });

      clearNode(sectionsHost);
      (data.sections || []).forEach(function (sec) {
        const blk = el("section", "tb-block");
        blk.id = sec.id;
        blk.appendChild(el("h2", "", sec.title));
        if (sec.kind === "grid") {
          (sec.groups || []).forEach(function (grp) {
            const wrap = el("div", "tb-vocab-group");
            wrap.appendChild(el("h3", "", grp.label));
            if (grp.tip) {
              wrap.appendChild(el("p", "tb-note-line", grp.tip));
            }
            const grid = el("div", "tb-kana-grid");
            (grp.cells || []).forEach(function (cell) {
              const card = el("div", "tb-kana-cell");
              const glyph = displayMode === "kata" ? cell.kata : (displayMode === "both" ? cell.hira + " / " + cell.kata : cell.hira);
              card.appendChild(el("div", "tb-kana-glyph", glyph));
              card.appendChild(el("div", "tb-kana-romaji", cell.romaji));
              if (cell.ime_alt) {
                card.appendChild(el("div", "tb-kana-alt", "[" + cell.ime_alt + "]"));
              }
              appendIf(card, createTtsButton(cell.hira, "🔊"));
              grid.appendChild(card);
            });
            wrap.appendChild(grid);
            blk.appendChild(wrap);
          });
        } else if (sec.kind === "rules") {
          (sec.rules || []).forEach(function (r) {
            const box = el("div", "tb-chat-item");
            box.style.marginTop = "10px";
            box.appendChild(el("p", "tb-ja-line", r.rule));
            const imeRow = el("div", "tb-origin-row");
            imeRow.appendChild(el("span", "tb-note-line", "輸入法：" + r.ime));
            if (!r.verified) {
              imeRow.appendChild(el("span", "tb-unverified-tag", "未驗證"));
            }
            box.appendChild(imeRow);
            if (Array.isArray(r.examples)) {
              box.appendChild(el("p", "tb-zh-line", "例：" + r.examples.join("　｜　")));
            }
            blk.appendChild(box);
          });
        } else if (sec.kind === "ext") {
          (sec.rows || []).forEach(function (r) {
            const box = el("div", "tb-chat-item");
            box.style.marginTop = "10px";
            const top = el("div", "tb-chat-top");
            top.appendChild(el("strong", "", r.group));
            if (!r.verified) {
              top.appendChild(el("span", "tb-unverified-tag", "未驗證"));
            }
            box.appendChild(top);
            const formatted = Array.isArray(r.items)
              ? r.items.map(function (it) {
                return it.kana + " " + it.romaji + "［" + it.ime + "］";
              }).join("｜")
              : String(r.items || "");
            box.appendChild(el("p", "tb-ja-line", formatted));
            box.appendChild(el("p", "tb-note-line", r.note));
            blk.appendChild(box);
          });
        }
        sectionsHost.appendChild(blk);
      });
    }

    const anchorRow = el("div", "tb-ref-bar");
    (data.sections || []).forEach(function (sec) {
      const a = el("a", "tb-ref-link", sec.title.split("（")[0]);
      a.href = "#" + sec.id;
      anchorRow.appendChild(a);
    });
    const confA = el("a", "tb-ref-link", "易混淆字");
    confA.href = "#confusable";
    anchorRow.appendChild(confA);

    ctrlBlock.appendChild(modeRow);
    ctrlBlock.appendChild(anchorRow);
    els.refBody.appendChild(ctrlBlock);
    els.refBody.appendChild(sectionsHost);
    drawSections();

    // Confusables + 10-question challenge
    if (Array.isArray(data.confusables)) {
      const confBlk = el("section", "tb-block");
      confBlk.id = "confusable";
      confBlk.appendChild(el("h2", "", "易混淆字對照"));
      const list = el("div", "tb-chat-list");
      list.style.marginTop = "10px";
      data.confusables.forEach(function (c) {
        const box = el("div", "tb-chat-item");
        const top = el("div", "tb-chat-top");
        top.appendChild(el("span", "tb-kana-glyph", (c.chars || []).join("  ／  ")));
        top.appendChild(el("span", "tb-style-badge", c.romaji));
        box.appendChild(top);
        box.appendChild(el("p", "tb-zh-line", c.tip));
        list.appendChild(box);
      });
      confBlk.appendChild(list);
      els.refBody.appendChild(confBlk);
    }

    if (Array.isArray(data.confusable_quiz) && data.confusable_quiz.length > 0) {
      els.refBody.appendChild(renderQuizSection({ id: "ref-kana-quiz", quiz: data.confusable_quiz }));
    }
  }

  function renderImeRef(data) {
    const intro = el("section", "tb-block");
    intro.appendChild(el("p", "tb-block-kicker", "JAPANESE IME GUIDE"));
    intro.appendChild(el("h2", "", data.title));
    intro.appendChild(el("p", "tb-overview-text", data.intro));
    if (data.workflow_tip) {
      intro.appendChild(el("div", "tb-cando-box", data.workflow_tip));
    }
    els.refBody.appendChild(intro);

    const platBlk = el("section", "tb-block");
    platBlk.appendChild(el("h2", "", "1. 切換日文輸入法"));
    const pList = el("div", "tb-chat-list");
    pList.style.marginTop = "10px";
    (data.platforms || []).forEach(function (p) {
      const box = el("div", "tb-chat-item");
      const top = el("div", "tb-chat-top");
      top.appendChild(el("strong", "", p.platform));
      if (!p.verified) {
        top.appendChild(el("span", "tb-unverified-tag", "未驗證"));
      }
      box.appendChild(top);
      box.appendChild(el("p", "tb-zh-line", "加入：" + p.setup));
      box.appendChild(el("p", "tb-zh-line", "切換：" + p.toggle));
      box.appendChild(el("p", "tb-note-line", "備註：" + p.note));
      pList.appendChild(box);
    });
    platBlk.appendChild(pList);
    els.refBody.appendChild(platBlk);

    const ruleBlk = el("section", "tb-block");
    ruleBlk.appendChild(el("h2", "", "2. 長音、促音、小假名、ん"));
    const rList = el("div", "tb-chat-list");
    rList.style.marginTop = "10px";
    (data.core_rules || []).forEach(function (r) {
      const box = el("div", "tb-chat-item");
      const top = el("div", "tb-chat-top");
      top.appendChild(el("strong", "", r.target));
      if (!r.verified) {
        top.appendChild(el("span", "tb-unverified-tag", "未驗證"));
      }
      box.appendChild(top);
      box.appendChild(el("p", "tb-zh-line", "打法：" + r.how));
      if (r.example) {
        box.appendChild(el("p", "tb-note-line", "範例：" + r.example));
      }
      rList.appendChild(box);
    });
    ruleBlk.appendChild(rList);
    els.refBody.appendChild(ruleBlk);

    const comboBlk = el("section", "tb-block");
    comboBlk.appendChild(el("h2", "", "3. 片假名專用組合與轉換鍵"));
    if (data.katakana_intro && data.katakana_intro.text) {
      const kIntro = el("div", "tb-cando-box");
      kIntro.appendChild(el("span", "", data.katakana_intro.text + " "));
      if (!data.katakana_intro.verified) {
        kIntro.appendChild(el("span", "tb-unverified-tag", "未驗證"));
      }
      comboBlk.appendChild(kIntro);
    }
    const cList = el("div", "tb-vocab-grid");
    cList.style.marginTop = "10px";
    (data.katakana_combos || []).forEach(function (c) {
      const box = el("div", "tb-vocab-card");
      const top = el("div", "tb-chat-top");
      top.appendChild(el("strong", "", c.kana + " → " + c.key));
      if (!c.verified) {
        top.appendChild(el("span", "tb-unverified-tag", "未驗證"));
      }
      box.appendChild(top);
      box.appendChild(el("div", "tb-vocab-tip", c.example));
      cList.appendChild(box);
    });
    comboBlk.appendChild(cList);

    const kList = el("div", "tb-chat-list");
    kList.style.marginTop = "12px";
    (data.conversion_keys || []).forEach(function (k) {
      const box = el("div", "tb-chat-item");
      const top = el("div", "tb-chat-top");
      top.appendChild(el("strong", "", k.key + "：" + k.effect));
      if (!k.verified) {
        top.appendChild(el("span", "tb-unverified-tag", "未驗證"));
      }
      box.appendChild(top);
      kList.appendChild(box);
    });
    comboBlk.appendChild(kList);
    els.refBody.appendChild(comboBlk);

    const pitBlk = el("section", "tb-block");
    pitBlk.appendChild(el("h2", "", "4. 台灣學習者常見錯誤"));
    const pitList = el("div", "tb-chat-list");
    pitList.style.marginTop = "10px";
    (data.pitfalls || []).forEach(function (pit) {
      const box = el("div", "tb-chat-item" + (pit.severity === "high" ? " tb-pitfall-high" : ""));
      box.appendChild(el("strong", "", pit.mistake));
      box.appendChild(el("p", "tb-zh-line", "原因：" + pit.why));
      box.appendChild(el("p", "tb-note-line", "解法：" + pit.fix));
      pitList.appendChild(box);
    });
    pitBlk.appendChild(pitList);
    els.refBody.appendChild(pitBlk);
  }

  function renderLoanwordsRef(data) {
    let activeFilter = "all";
    const intro = el("section", "tb-block");
    intro.appendChild(el("p", "tb-block-kicker", "LOANWORDS REFERENCE"));
    intro.appendChild(el("h2", "", data.title));
    intro.appendChild(el("p", "tb-overview-text", data.intro));
    if (data.non_en_tip) {
      intro.appendChild(el("div", "tb-cando-box", data.non_en_tip));
    }
    els.refBody.appendChild(intro);

    const filterRow = el("div", "tb-filter-row");
    const host = el("div", "tb-unit-body");
    els.refBody.appendChild(filterRow);
    els.refBody.appendChild(host);

    const filters = [
      { id: "all", label: "全部外來語" },
      { id: "stream", label: "直播（stream）" },
      { id: "concert", label: "演唱會（concert）" },
      { id: "traps", label: "和製／語意偏移陷阱" }
    ];

    function draw() {
      clearNode(filterRow);
      filters.forEach(function (f) {
        const b = el("button", "tb-pill" + (activeFilter === f.id ? " active" : ""), f.label);
        b.type = "button";
        b.addEventListener("click", function () {
          activeFilter = f.id;
          draw();
        });
        filterRow.appendChild(b);
      });

      clearNode(host);
      if (activeFilter === "traps") {
        const blk = el("section", "tb-block");
        blk.appendChild(el("h2", "", "最常混淆的和製英語／語意偏移"));
        const list = el("div", "tb-chat-list");
        list.style.marginTop = "10px";
        (data.traps || []).forEach(function (t) {
          const box = el("div", "tb-chat-item");
          box.appendChild(el("strong", "", t.ja + "（看起來像：" + t.looks_like + "）"));
          box.appendChild(el("p", "tb-zh-line", "日語實際意思：" + t.actual));
          box.appendChild(el("p", "tb-note-line", "英文怎麼說：" + t.english));
          list.appendChild(box);
        });
        blk.appendChild(list);
        host.appendChild(blk);
        return;
      }

      const items = (data.items || []).filter(function (it) {
        return activeFilter === "all" || (Array.isArray(it.tags) && it.tags.indexOf(activeFilter) !== -1);
      });
      const blk = el("section", "tb-block");
      const grid = el("div", "tb-vocab-grid");
      items.forEach(function (item) {
        const card = el("div", "tb-vocab-card");
        const head = el("div", "tb-vocab-head");
        const left = el("div");
        left.appendChild(el("div", "tb-vocab-word", item.word));
        left.appendChild(el("div", "tb-vocab-reading", item.reading));
        head.appendChild(left);
        appendIf(head, createTtsButton(item.reading || item.word, "🔊"));
        card.appendChild(head);
        card.appendChild(el("div", "tb-vocab-meaning", item.meaning));
        appendIf(card, renderOriginBox(item.origin));
        grid.appendChild(card);
      });
      blk.appendChild(grid);
      host.appendChild(blk);
    }

    draw();
  }

  function renderNotFoundRef(refId) {
    els.catalogView.hidden = true;
    els.unitView.hidden = true;
    els.refView.hidden = false;
    els.refTopTitle.textContent = "找不到速查頁";
    document.title = "找不到這個速查頁 · HoloDocchi";
    clearNode(els.refBody);
    const blk = el("section", "tb-block");
    blk.appendChild(el("h2", "", "找不到這個速查頁"));
    blk.appendChild(el("p", "tb-overview-text", "找不到對應的參考頁「" + refId + "」，請從下方選擇現有的速查頁："));
    const bar = el("div", "tb-ref-bar");
    const links = [
      { href: "?ref=kana", label: "假名速查（五十音）" },
      { href: "?ref=ime", label: "日文輸入法指南" },
      { href: "?ref=loanwords", label: "高頻外來語速查" }
    ];
    links.forEach(function (lk) {
      const a = el("a", "tb-ref-link", lk.label);
      a.href = lk.href;
      bar.appendChild(a);
    });
    blk.appendChild(bar);
    els.refBody.appendChild(blk);
  }

  async function openRef(refId, pushUrl) {
    stopTts();
    const allowed = { kana: true, ime: true, loanwords: true };
    if (!allowed[refId]) {
      renderNotFoundRef(refId);
      return;
    }
    try {
      const res = await window.fetch(Core.buildRefUrl(assetCfg, refId));
      if (!res.ok) {
        throw new Error("HTTP " + res.status);
      }
      const data = await res.json();
      els.catalogView.hidden = true;
      els.unitView.hidden = true;
      els.refView.hidden = false;
      els.refTopTitle.textContent = data.title || refId;
      document.title = (data.title || refId) + " · HoloDocchi";
      clearNode(els.refBody);
      if (refId === "kana") {
        renderKanaRef(data);
      } else if (refId === "ime") {
        renderImeRef(data);
      } else if (refId === "loanwords") {
        renderLoanwordsRef(data);
      }
      if (pushUrl) {
        const url = new URL(window.location.href);
        url.searchParams.delete("unit");
        url.searchParams.set("ref", refId);
        window.history.pushState({ ref: refId }, "", url.toString());
      }
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (err) {
      els.catalogStatus.textContent = "載入參考頁失敗：" + err.message;
      showCatalog(false);
    }
  }

  async function openUnit(unitId, pushUrl) {
    stopTts();
    try {
      const res = await window.fetch(Core.buildUnitUrl(assetCfg, unitId));
      if (!res.ok) {
        throw new Error("HTTP " + res.status);
      }
      const unit = await res.json();
      renderUnit(unit);
      if (pushUrl) {
        const url = new URL(window.location.href);
        url.searchParams.set("unit", unit.id);
        window.history.pushState({ unit: unit.id }, "", url.toString());
      }
    } catch (err) {
      els.catalogStatus.textContent = "載入單元失敗：" + err.message;
      showCatalog(false);
    }
  }

  function bindEvents() {
    els.searchInput.addEventListener("input", function () {
      state.query = els.searchInput.value;
      renderCatalog();
    });

    els.backBtn.addEventListener("click", function () {
      showCatalog(true);
    });
    if (els.refBackBtn) {
      els.refBackBtn.addEventListener("click", function () {
        showCatalog(true);
      });
    }

    els.sectionTabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        const targetId = tab.getAttribute("data-sec-target");
        const targetEl = targetId ? document.getElementById(targetId) : null;
        els.sectionTabs.forEach(function (t) {
          t.classList.toggle("active", t === tab);
        });
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    });

    window.addEventListener("popstate", function () {
      const refId = Core.getRefIdFromSearch(window.location.search);
      const unitId = Core.getUnitIdFromSearch(window.location.search);
      if (refId) {
        openRef(refId, false);
      } else if (unitId) {
        openUnit(unitId, false);
      } else {
        showCatalog(false);
      }
    });
  }

  async function init() {
    bindEvents();
    try {
      const res = await window.fetch(Core.buildIndexUrl(assetCfg));
      if (!res.ok) {
        throw new Error("HTTP " + res.status);
      }
      const data = await res.json();
      state.indexData = data;
      if (data.title) {
        els.heroTitle.textContent = data.title;
      }
      if (data.description) {
        els.heroCopy.textContent = data.description;
      }
      renderProgressStrip();
      renderLevelFilters();
      renderCatalog();

      const initialRef = Core.getRefIdFromSearch(window.location.search);
      const initialUnit = Core.getUnitIdFromSearch(window.location.search);
      if (initialRef) {
        openRef(initialRef, false);
      } else if (initialUnit) {
        openUnit(initialUnit, false);
      }
    } catch (err) {
      els.catalogStatus.textContent = "無法載入教材目錄：" + err.message;
    }
  }

  init();
})();
