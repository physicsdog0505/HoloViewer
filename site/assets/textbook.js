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
    unitBody: document.getElementById("tbUnitBody")
  };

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
    const btn = el("button", "tb-tts-btn", label || "🔊 朗讀");
    btn.type = "button";
    btn.setAttribute("aria-label", "朗讀日文：" + jaText);
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      speakJapanese(jaText, btn);
    });
    return btn;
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
        top.appendChild(createTtsButton(c.ja, "🔊 朗讀"));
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
        head.appendChild(createTtsButton(item.reading || item.word, "🔊"));
        card.appendChild(head);
        card.appendChild(el("div", "tb-vocab-meaning", item.meaning));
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
        top.appendChild(createTtsButton(line.ja, "🔊 朗讀"));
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
      actions.appendChild(createTtsButton(phrase.ja, "🔊"));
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
      top.appendChild(createTtsButton(mc.ja, "🔊 朗讀"));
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
        top.appendChild(createTtsButton(ph.ja, "🔊 朗讀"));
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
      const unitId = Core.getUnitIdFromSearch(window.location.search);
      if (unitId) {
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

      const initialUnit = Core.getUnitIdFromSearch(window.location.search);
      if (initialUnit) {
        openUnit(initialUnit, false);
      }
    } catch (err) {
      els.catalogStatus.textContent = "無法載入教材目錄：" + err.message;
    }
  }

  init();
})();
