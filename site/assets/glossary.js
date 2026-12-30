(function () {
  "use strict";

  const core = window.HoloGlossaryCore;
  if (!core) {
    return;
  }

  const els = {
    searchInput: document.getElementById("glossarySearchInput"),
    memberSelect: document.getElementById("glossaryMemberSelect"),
    catTabs: document.querySelectorAll("[data-glossary-category]"),
    statusText: document.getElementById("glossaryStatus"),
    resetBtn: document.getElementById("glossaryResetBtn"),
    grid: document.getElementById("glossaryGrid"),
    modalBackdrop: document.getElementById("glossaryModalBackdrop"),
    modalClose: document.getElementById("glossaryModalClose"),
    modalTitle: document.getElementById("glossaryModalTitle"),
    modalReading: document.getElementById("glossaryModalReading"),
    modalBadge: document.getElementById("glossaryModalBadge"),
    modalMeaning: document.getElementById("glossaryModalMeaning"),
    modalOrigin: document.getElementById("glossaryModalOrigin"),
    modalAliasesWrap: document.getElementById("glossaryModalAliasesWrap"),
    modalAliases: document.getElementById("glossaryModalAliases"),
    modalMembersWrap: document.getElementById("glossaryModalMembersWrap"),
    modalMembers: document.getElementById("glossaryModalMembers"),
    modalSourcesWrap: document.getElementById("glossaryModalSourcesWrap"),
    modalSources: document.getElementById("glossaryModalSources"),
    modalLessonsWrap: document.getElementById("glossaryModalLessonsWrap"),
    modalLessons: document.getElementById("glossaryModalLessons"),
    modalCopyBtn: document.getElementById("glossaryModalCopyBtn")
  };

  // The loaded catalog is immutable. Keep derived data local to this page.
  const searchTextCache = new WeakMap();
  const cards = new WeakMap();

  const state = {
    terms: [],
    memberMap: new Map(),
    category: "all",
    memberKey: "all",
    query: "",
    activeTermId: ""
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
    if (!node) {
      return;
    }
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function getMemberLabel(memberKey) {
    const info = state.memberMap.get(memberKey);
    if (!info) {
      return memberKey;
    }
    if (info.name_zh && info.name_jp && info.name_zh !== info.name_jp) {
      return info.name_zh + "（" + info.name_jp + "）";
    }
    return info.name_zh || info.name_jp || memberKey;
  }

  function getMemberShortLabel(memberKey) {
    const info = state.memberMap.get(memberKey);
    if (!info) {
      return memberKey;
    }
    return info.name_zh || info.name_jp || memberKey;
  }

  function syncUrl() {
    if (!window.history || typeof window.history.replaceState !== "function") {
      return;
    }
    const params = new URLSearchParams();
    if (state.category !== "all") {
      params.set("category", state.category);
    }
    if (state.memberKey !== "all") {
      params.set("member", state.memberKey);
    }
    if (state.query.trim()) {
      params.set("q", state.query.trim());
    }
    if (state.activeTermId) {
      params.set("term", state.activeTermId);
    }
    const qs = params.toString();
    const nextUrl = qs ? window.location.pathname + "?" + qs : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }

  function populateMemberSelect() {
    if (!els.memberSelect) {
      return;
    }
    clearNode(els.memberSelect);
    els.memberSelect.appendChild(el("option", "", "全部成員（不限）"));
    els.memberSelect.lastChild.value = "all";

    const generalOpt = el("option", "", "共通用語（不限單一成員）");
    generalOpt.value = "general";
    els.memberSelect.appendChild(generalOpt);

    const usedKeys = new Set();
    for (let i = 0; i < state.terms.length; i += 1) {
      const mKeys = Array.isArray(state.terms[i].member_keys) ? state.terms[i].member_keys : [];
      for (let j = 0; j < mKeys.length; j += 1) {
        usedKeys.add(mKeys[j]);
      }
    }

    const sortedKeys = Array.from(usedKeys).sort();
    for (let i = 0; i < sortedKeys.length; i += 1) {
      const mk = sortedKeys[i];
      const opt = el("option", "", getMemberLabel(mk));
      opt.value = mk;
      els.memberSelect.appendChild(opt);
    }

    if (state.memberKey !== "all" && state.memberKey !== "general" && !usedKeys.has(state.memberKey)) {
      const extraOpt = el("option", "", getMemberLabel(state.memberKey));
      extraOpt.value = state.memberKey;
      els.memberSelect.appendChild(extraOpt);
    }
    els.memberSelect.value = state.memberKey;
  }

  function syncCategoryTabs() {
    els.catTabs.forEach(function (btn) {
      const isActive = btn.getAttribute("data-glossary-category") === state.category;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    });
  }

  function openTermModal(term) {
    if (!term || !els.modalBackdrop) {
      return;
    }
    state.activeTermId = term.term_id;
    syncUrl();

    const catInfo = core.CATEGORY_META[term.category] || { label: term.category };
    els.modalTitle.textContent = term.term_ja || "";
    els.modalReading.textContent = term.reading || "";
    els.modalBadge.textContent = catInfo.label;
    els.modalMeaning.textContent = term.meaning_zh || "";
    els.modalOrigin.textContent = term.origin_zh || "";

    clearNode(els.modalAliases);
    const aliases = Array.isArray(term.aliases) ? term.aliases : [];
    els.modalAliasesWrap.hidden = aliases.length === 0;
    aliases.forEach(function (alias) {
      els.modalAliases.appendChild(el("span", "glossary-alias-chip", alias));
    });

    clearNode(els.modalMembers);
    const mKeys = Array.isArray(term.member_keys) ? term.member_keys : [];
    els.modalMembersWrap.hidden = false;
    if (mKeys.length === 0) {
      els.modalMembers.appendChild(el("span", "glossary-member-chip is-general", "Hololive 共通用語"));
    } else {
      mKeys.forEach(function (mk) {
        const chip = el("button", "glossary-member-chip", getMemberLabel(mk));
        chip.type = "button";
        chip.addEventListener("click", function () {
          state.memberKey = mk;
          if (els.memberSelect) {
            els.memberSelect.value = mk;
          }
          closeTermModal();
          renderGrid();
        });
        els.modalMembers.appendChild(chip);
      });
    }

    clearNode(els.modalSources);
    const sources = Array.isArray(term.sources) ? term.sources.filter(function (s) {
      return s && s.video_id;
    }) : [];
    els.modalSourcesWrap.hidden = sources.length === 0;
    sources.forEach(function (src) {
      const link = el(
        "a",
        "glossary-source-link",
        "▶ " + (src.note || "前往觀看頁") + "（" + core.formatTimecode(src.t) + "）"
      );
      link.href = core.buildViewerUrl(src.video_id, src.t);
      els.modalSources.appendChild(link);
    });

    clearNode(els.modalLessons);
    const lessonIds = Array.isArray(term.learn_lesson_ids) ? term.learn_lesson_ids : [];
    els.modalLessonsWrap.hidden = lessonIds.length === 0;
    lessonIds.forEach(function (lessonId) {
      const link = el("a", "glossary-learn-link", "📖 前往日文課程：" + lessonId);
      link.href = core.buildLearnLessonUrl(lessonId);
      els.modalLessons.appendChild(link);
    });

    if (els.modalCopyBtn) {
      els.modalCopyBtn.textContent = "複製詞條連結";
    }
    els.modalBackdrop.hidden = false;
    if (els.modalClose) {
      els.modalClose.focus();
    }
  }

  function closeTermModal() {
    if (!els.modalBackdrop) {
      return;
    }
    els.modalBackdrop.hidden = true;
    state.activeTermId = "";
    syncUrl();
  }

  function buildCard(term) {
    const card = el("article", "glossary-card");
    card.setAttribute("data-term-id", term.term_id);

    const head = el("div", "glossary-card-head");
    const titleWrap = el("div", "");
    titleWrap.appendChild(el("h2", "glossary-term-title", term.term_ja));
    if (term.reading) {
      titleWrap.appendChild(el("p", "glossary-term-reading", term.reading));
    }
    const catInfo = core.CATEGORY_META[term.category] || { shortLabel: term.category };
    head.appendChild(titleWrap);
    head.appendChild(el("span", "glossary-cat-badge", catInfo.shortLabel));
    card.appendChild(head);

    card.appendChild(el("p", "glossary-meaning", term.meaning_zh));
    if (term.origin_zh) {
      card.appendChild(el("p", "glossary-origin", term.origin_zh));
    }

    const aliases = Array.isArray(term.aliases) ? term.aliases : [];
    if (aliases.length > 0) {
      const aliasRow = el("div", "glossary-aliases");
      aliases.forEach(function (a) {
        aliasRow.appendChild(el("span", "glossary-alias-chip", a));
      });
      card.appendChild(aliasRow);
    }

    const memberRow = el("div", "glossary-members");
    const mKeys = Array.isArray(term.member_keys) ? term.member_keys : [];
    if (mKeys.length === 0) {
      memberRow.appendChild(el("span", "glossary-member-chip is-general", "共通用語"));
    } else {
      mKeys.forEach(function (mk) {
        const mBtn = el("button", "glossary-member-chip", getMemberShortLabel(mk));
        mBtn.type = "button";
        mBtn.addEventListener("click", function () {
          state.memberKey = mk;
          if (els.memberSelect) {
            els.memberSelect.value = mk;
          }
          renderGrid();
        });
        memberRow.appendChild(mBtn);
      });
    }
    card.appendChild(memberRow);

    const actions = el("div", "glossary-card-actions");
    const sources = Array.isArray(term.sources) ? term.sources.filter(function (s) {
      return s && s.video_id;
    }) : [];
    if (sources.length > 0) {
      const firstSrc = sources[0];
      const srcLink = el("a", "glossary-source-link", "▶ 出處 " + core.formatTimecode(firstSrc.t));
      srcLink.href = core.buildViewerUrl(firstSrc.video_id, firstSrc.t);
      actions.appendChild(srcLink);
    }

    const lessonIds = Array.isArray(term.learn_lesson_ids) ? term.learn_lesson_ids : [];
    if (lessonIds.length > 0) {
      const learnLink = el("a", "glossary-learn-link", "📖 對應日文課");
      learnLink.href = core.buildLearnLessonUrl(lessonIds[0]);
      actions.appendChild(learnLink);
    }

    const detailBtn = el("button", "glossary-detail-btn", "查看詳情");
    detailBtn.type = "button";
    detailBtn.addEventListener("click", function () {
      openTermModal(term);
    });
    actions.appendChild(detailBtn);

    card.appendChild(actions);
    return card;
  }

  function renderGrid() {
    if (!els.grid) {
      return;
    }
    const filtered = core.filterTerms(state.terms, {
      category: state.category,
      memberKey: state.memberKey,
      searchTextCache,
      query: state.query,
      memberMap: state.memberMap
    });

    const isFiltered = state.category !== "all" || state.memberKey !== "all" || state.query.trim() !== "";
    if (els.resetBtn) {
      els.resetBtn.hidden = !isFiltered;
    }
    if (els.statusText) {
      els.statusText.textContent = "目前顯示 " + filtered.length + " 條詞條（共收錄 " + state.terms.length + " 條已確認詞條）";
    }

    clearNode(els.grid);
    if (filtered.length === 0) {
      els.grid.appendChild(el("div", "glossary-empty", "找不到符合條件的詞條，試試換個關鍵字或清除篩選條件。"));
    } else {
      const frag = document.createDocumentFragment();
      for (let i = 0; i < filtered.length; i += 1) {
        const term = filtered[i];
        let card = cards.get(term);
        if (!card) {
          card = buildCard(term);
          cards.set(term, card);
        }
        card.classList.toggle("is-highlighted", state.activeTermId === term.term_id);
        frag.appendChild(card);
      }
      els.grid.appendChild(frag);
    }
    syncCategoryTabs();
    syncUrl();
  }

  function applyInitialParams() {
    const params = new URLSearchParams(window.location.search);
    const cat = params.get("category");
    if (cat && (cat === "all" || core.CATEGORY_META[cat])) {
      state.category = cat;
    }
    const member = params.get("member");
    if (member) {
      state.memberKey = member;
    }
    const q = params.get("q");
    if (q) {
      state.query = q;
      if (els.searchInput) {
        els.searchInput.value = q;
      }
    }
    const termId = params.get("term");
    if (termId) {
      state.activeTermId = termId;
    }
  }

  function bindEvents() {
    if (els.searchInput) {
      els.searchInput.addEventListener("input", function () {
        state.query = els.searchInput.value;
        renderGrid();
      });
    }
    if (els.memberSelect) {
      els.memberSelect.addEventListener("change", function () {
        state.memberKey = els.memberSelect.value || "all";
        renderGrid();
      });
    }
    els.catTabs.forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.category = btn.getAttribute("data-glossary-category") || "all";
        renderGrid();
      });
    });
    if (els.resetBtn) {
      els.resetBtn.addEventListener("click", function () {
        state.category = "all";
        state.memberKey = "all";
        state.query = "";
        if (els.searchInput) {
          els.searchInput.value = "";
        }
        if (els.memberSelect) {
          els.memberSelect.value = "all";
        }
        renderGrid();
      });
    }
    if (els.modalClose) {
      els.modalClose.addEventListener("click", closeTermModal);
    }
    if (els.modalBackdrop) {
      els.modalBackdrop.addEventListener("click", function (ev) {
        if (ev.target === els.modalBackdrop) {
          closeTermModal();
        }
      });
    }
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && els.modalBackdrop && !els.modalBackdrop.hidden) {
        closeTermModal();
      }
    });
    if (els.modalCopyBtn) {
      els.modalCopyBtn.addEventListener("click", function () {
        const shareUrl = window.location.origin + core.buildGlossaryTermUrl(state.activeTermId);
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          navigator.clipboard.writeText(shareUrl).then(function () {
            els.modalCopyBtn.textContent = "已複製連結";
          }).catch(function () {
            els.modalCopyBtn.textContent = "請從網址列複製";
          });
        } else {
          els.modalCopyBtn.textContent = "請從網址列複製";
        }
      });
    }
  }

  function init() {
    applyInitialParams();
    bindEvents();

    Promise.allSettled([
      fetch("/data/glossary/terms.v1.json").then(function (r) {
        if (!r.ok) {
          throw new Error("HTTP " + r.status);
        }
        return r.json();
      }),
      fetch("/assets/oshi/oshi-registry-all-68.json").then(function (r) {
        return r.ok ? r.json() : null;
      })
    ]).then(function (results) {
      const termsRes = results[0];
      const regRes = results[1];

      if (regRes.status === "fulfilled" && regRes.value && Array.isArray(regRes.value.members)) {
        regRes.value.members.forEach(function (m) {
          if (m && m.member_key) {
            state.memberMap.set(m.member_key, m);
          }
        });
      }

      if (termsRes.status !== "fulfilled" || !termsRes.value || !Array.isArray(termsRes.value.terms)) {
        if (els.statusText) {
          els.statusText.textContent = "詞條資料暫時無法載入，請稍後再試。";
        }
        return;
      }

      state.terms = core.filterPublicTerms(termsRes.value.terms, false);
      populateMemberSelect();
      renderGrid();

      if (state.activeTermId) {
        const target = core.findTermById(state.terms, state.activeTermId, false);
        if (target) {
          openTermModal(target);
        }
      }
    });
  }

  init();
})();
