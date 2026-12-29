(function () {
  "use strict";

  const core = window.HoloGlossaryCore;
  if (!core) {
    return;
  }

  const state = {
    loading: false,
    loaded: false,
    failed: false,
    matcherIndex: [],
    lastMobileText: ""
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

  function isBuiltInSubtitleActive() {
    const aiBar = document.getElementById("mobileSubtitleAiBar");
    if (aiBar && !aiBar.hidden) {
      return true;
    }
    const aiMeta = document.getElementById("viewerSubtitleAiMetaNote");
    if (aiMeta && !aiMeta.hidden) {
      return true;
    }
    const localPanel = document.getElementById("viewerLocalSubtitlePanel");
    if (localPanel) {
      const nameA = document.getElementById("viewerLocalSubtitleNameA");
      const nameB = document.getElementById("viewerLocalSubtitleNameB");
      const hasLocalA = Boolean(nameA && nameA.textContent && nameA.textContent.trim() && nameA.textContent.indexOf("未載入") === -1);
      const hasLocalB = Boolean(nameB && nameB.textContent && nameB.textContent.trim() && nameB.textContent.indexOf("未載入") === -1);
      if (hasLocalA || hasLocalB) {
        return false;
      }
    }
    return true;
  }

  function ensureGlossaryLoaded() {
    if (state.loaded || state.failed) {
      return Promise.resolve(state.loaded);
    }
    if (state.loading) {
      return state.loading;
    }
    state.loading = fetch("/data/glossary/terms.v1.json")
      .then(function (res) {
        if (!res.ok) {
          throw new Error("HTTP " + res.status);
        }
        return res.json();
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.terms)) {
          throw new Error("invalid glossary");
        }
        state.matcherIndex = core.buildMatcherIndex(data.terms);
        state.loaded = true;
        return true;
      })
      .catch(function () {
        state.failed = true;
        return false;
      });
    return state.loading;
  }

  function ensurePopoverNode(hostEl, popoverId) {
    let pop = document.getElementById(popoverId);
    if (!pop && hostEl) {
      pop = el("div", "glossary-sub-popover");
      pop.id = popoverId;
      pop.hidden = true;
      pop.setAttribute("role", "region");
      pop.setAttribute("aria-label", "Hololive 用語解釋");
      hostEl.appendChild(pop);
    }
    return pop;
  }

  function renderPopoverContent(pop, terms, initialIndex) {
    if (!pop || !Array.isArray(terms) || terms.length === 0) {
      return;
    }
    const activeIdx = Math.max(0, Math.min(initialIndex || 0, terms.length - 1));
    const term = terms[activeIdx];
    clearNode(pop);

    const head = el("div", "glossary-sub-popover-head");
    head.appendChild(el("h3", "glossary-sub-popover-title", term.term_ja || ""));
    const closeBtn = el("button", "glossary-sub-popover-close", "✕");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "關閉用語解釋");
    closeBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      pop.hidden = true;
    });
    head.appendChild(closeBtn);
    pop.appendChild(head);

    if (terms.length > 1) {
      const tabs = el("div", "glossary-sub-popover-tabs");
      terms.forEach(function (item, idx) {
        const tBtn = el("button", "glossary-sub-popover-tab" + (idx === activeIdx ? " active" : ""), item.term_ja);
        tBtn.type = "button";
        tBtn.addEventListener("click", function (ev) {
          ev.stopPropagation();
          renderPopoverContent(pop, terms, idx);
        });
        tabs.appendChild(tBtn);
      });
      pop.appendChild(tabs);
    }

    if (term.reading) {
      pop.appendChild(el("p", "glossary-sub-popover-reading", term.reading));
    }
    pop.appendChild(el("p", "glossary-sub-popover-meaning", term.meaning_zh || ""));
    if (term.origin_zh) {
      pop.appendChild(el("p", "glossary-sub-popover-origin", term.origin_zh));
    }

    const link = el("a", "glossary-sub-popover-link", "在用語字典中查看完整條目 ↗");
    link.href = core.buildGlossaryTermUrl(term.term_id);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.addEventListener("click", function (ev) {
      ev.stopPropagation();
    });
    pop.appendChild(link);
    pop.hidden = false;
  }

  function annotateTranscriptRows() {
    const list = document.getElementById("vodTranscriptList");
    const pane = document.getElementById("vodTranscriptPane");
    if (!list || !pane || pane.hidden || !isBuiltInSubtitleActive()) {
      return;
    }
    const rows = list.querySelectorAll(".vod-transcript-row");
    if (rows.length === 0) {
      return;
    }
    ensureGlossaryLoaded().then(function (ok) {
      if (!ok || state.matcherIndex.length === 0) {
        return;
      }
      const popover = ensurePopoverNode(pane, "glossaryTranscriptPopover");
      rows.forEach(function (row) {
        if (row.getAttribute("data-glossary-scanned") === "1") {
          return;
        }
        row.setAttribute("data-glossary-scanned", "1");
        const textEl = row.querySelector(".vod-transcript-text");
        if (!textEl) {
          return;
        }
        const hits = core.matchSubtitleText(textEl.textContent || "", state.matcherIndex, 3);
        if (hits.length === 0) {
          return;
        }
        const btn = el("button", "glossary-hint-trigger", "ⓘ");
        btn.type = "button";
        btn.setAttribute("aria-label", "查看用語解釋：" + hits.map(function (h) { return h.term_ja; }).join("、"));
        btn.addEventListener("click", function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          renderPopoverContent(popover, hits, 0);
        });
        row.appendChild(btn);
      });
    });
  }

  function updateMobileSubtitleHints() {
    const panel = document.getElementById("mobileSubtitlePanel");
    const body = document.getElementById("mobileSubtitleBody");
    const textEl = document.getElementById("mobileSubtitleText");
    if (!panel || !body || !textEl) {
      return;
    }
    let bar = document.getElementById("glossaryMobileHintBar");
    if (panel.hidden || !isBuiltInSubtitleActive()) {
      if (bar) {
        bar.hidden = true;
      }
      return;
    }
    const currentText = String(textEl.textContent || "").trim();
    if (currentText === state.lastMobileText) {
      return;
    }
    state.lastMobileText = currentText;
    if (!currentText) {
      if (bar) {
        clearNode(bar);
        bar.hidden = true;
      }
      return;
    }

    ensureGlossaryLoaded().then(function (ok) {
      if (!ok || state.matcherIndex.length === 0) {
        return;
      }
      const hits = core.matchSubtitleText(currentText, state.matcherIndex, 3);
      if (!bar) {
        bar = el("div", "glossary-mobile-hint-bar");
        bar.id = "glossaryMobileHintBar";
        body.appendChild(bar);
      }
      clearNode(bar);
      if (hits.length === 0) {
        bar.hidden = true;
        return;
      }
      const popover = ensurePopoverNode(panel, "glossaryMobilePopover");
      hits.forEach(function (term, idx) {
        const chip = el("button", "glossary-mobile-hint-chip", "ⓘ " + term.term_ja);
        chip.type = "button";
        chip.setAttribute("aria-label", "查看用語解釋：" + term.term_ja);
        chip.addEventListener("click", function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          renderPopoverContent(popover, hits, idx);
        });
        bar.appendChild(chip);
      });
      bar.hidden = false;
    });
  }

  function init() {
    const transcriptList = document.getElementById("vodTranscriptList");
    const transcriptPane = document.getElementById("vodTranscriptPane");
    const mobilePanel = document.getElementById("mobileSubtitlePanel");
    const mobileText = document.getElementById("mobileSubtitleText");

    if (transcriptList && typeof MutationObserver !== "undefined") {
      const listObs = new MutationObserver(function () {
        annotateTranscriptRows();
      });
      listObs.observe(transcriptList, { childList: true });
    }

    if (transcriptPane && typeof MutationObserver !== "undefined") {
      const paneObs = new MutationObserver(function () {
        if (!transcriptPane.hidden) {
          annotateTranscriptRows();
        }
      });
      paneObs.observe(transcriptPane, { attributes: true, attributeFilter: ["hidden"] });
    }

    if (mobileText && typeof MutationObserver !== "undefined") {
      const textObs = new MutationObserver(function () {
        updateMobileSubtitleHints();
      });
      textObs.observe(mobileText, { childList: true, characterData: true, subtree: true });
    }

    if (mobilePanel && typeof MutationObserver !== "undefined") {
      const panelObs = new MutationObserver(function () {
        updateMobileSubtitleHints();
      });
      panelObs.observe(mobilePanel, { attributes: true, attributeFilter: ["hidden"] });
    }

    annotateTranscriptRows();
    updateMobileSubtitleHints();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
