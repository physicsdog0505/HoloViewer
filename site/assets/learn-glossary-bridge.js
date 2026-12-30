(function () {
  "use strict";

  const core = window.HoloGlossaryCore;
  if (!core) {
    return;
  }

  const state = {
    terms: [],
    matcherIndex: [],
    loaded: false,
    lastMatch: null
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

  function renderChips(container, terms) {
    clearNode(container);
    terms.forEach(function (term) {
      const link = el("a", "learn-glossary-chip");
      link.href = core.buildGlossaryTermUrl(term.term_id);
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.appendChild(el("span", "", term.term_ja));
      if (term.meaning_zh) {
        const shortMeaning = term.meaning_zh.length > 16 ? term.meaning_zh.slice(0, 16) + "…" : term.meaning_zh;
        link.appendChild(el("span", "learn-glossary-chip-meaning", shortMeaning));
      }
      container.appendChild(link);
    });
  }

  function ensureCatalogStrip() {
    const controls = document.querySelector(".learn-controls");
    if (!controls || document.getElementById("learnCatalogGlossaryStrip")) {
      return;
    }
    const featured = state.terms.filter(function (t) {
      return Array.isArray(t.learn_lesson_ids) && t.learn_lesson_ids.length > 0;
    }).slice(0, 10);
    if (featured.length === 0) {
      return;
    }

    const box = el("section", "learn-glossary-strip");
    box.id = "learnCatalogGlossaryStrip";
    box.setAttribute("aria-label", "直播常用語字典速查");

    const head = el("div", "learn-glossary-strip-head");
    head.appendChild(el("h2", "learn-glossary-strip-title", "本課常見直播用語（點選查看字典解釋）"));
    const allLink = el("a", "learn-glossary-strip-all", "查看全部用語 →");
    allLink.href = "/glossary/";
    head.appendChild(allLink);
    box.appendChild(head);

    const chips = el("div", "learn-glossary-chips");
    renderChips(chips, featured);
    box.appendChild(chips);
    controls.insertAdjacentElement("afterend", box);
  }

  function renderLessonStrip() {
    const lessonView = document.getElementById("learnLessonView");
    const contentScroll = document.getElementById("lessonContentScroll");
    if (!lessonView || !contentScroll || lessonView.hidden || !state.loaded) {
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const lessonId = params.get("lesson") || "";
    const topTitleEl = document.getElementById("lessonTopTitle");
    const subPanel = document.getElementById("lessonSubtitlePanel");
    const studyPanel = document.getElementById("lessonStudyPanel");

    const textPool = [
      topTitleEl ? topTitleEl.textContent : "",
      subPanel ? subPanel.textContent : "",
      studyPanel ? studyPanel.textContent : ""
    ].join(" ");
    let box = document.getElementById("learnLessonGlossaryStrip");
    const last = state.lastMatch;
    if (last && last.lessonId === lessonId && last.textPool === textPool && last.box === box) {
      return;
    }

    const combined = lessonId ? core.findTermsForLesson(state.terms, lessonId) : [];
    const seen = new Set(combined.map(function (t) { return t.term_id; }));
    const textHits = core.matchSubtitleText(textPool, state.matcherIndex, 6);
    textHits.forEach(function (term) {
      if (!seen.has(term.term_id)) {
        seen.add(term.term_id);
        combined.push(term);
      }
    });

    if (combined.length === 0) {
      state.lastMatch = { lessonId, textPool, box };
      if (box) {
        box.hidden = true;
      }
      return;
    }
    if (!box) {
      box = el("section", "learn-glossary-strip");
      box.id = "learnLessonGlossaryStrip";
      box.setAttribute("aria-label", "本課相關 Hololive 用語");
      const head = el("div", "learn-glossary-strip-head");
      head.appendChild(el("h2", "learn-glossary-strip-title", "本課相關 Hololive 用語"));
      const allLink = el("a", "learn-glossary-strip-all", "開啟用語字典 ↗");
      allLink.href = "/glossary/";
      allLink.target = "_blank";
      allLink.rel = "noopener noreferrer";
      head.appendChild(allLink);
      box.appendChild(head);
      box.appendChild(el("div", "learn-glossary-chips"));
      contentScroll.insertBefore(box, contentScroll.firstChild);
    }

    const chips = box.querySelector(".learn-glossary-chips");
    renderChips(chips, combined.slice(0, 8));
    box.hidden = false;
    state.lastMatch = { lessonId, textPool, box };
  }

  function init() {
    fetch("/data/glossary/terms.v1.json")
      .then(function (res) {
        if (!res.ok) {
          throw new Error("HTTP " + res.status);
        }
        return res.json();
      })
      .then(function (data) {
        if (!data || !Array.isArray(data.terms)) {
          return;
        }
        state.terms = core.filterPublicTerms(data.terms, false);
        state.matcherIndex = core.buildMatcherIndex(state.terms);
        state.loaded = true;

        ensureCatalogStrip();
        renderLessonStrip();

        const lessonView = document.getElementById("learnLessonView");
        const subPanel = document.getElementById("lessonSubtitlePanel");
        const studyPanel = document.getElementById("lessonStudyPanel");
        if (typeof MutationObserver !== "undefined") {
          if (lessonView) {
            new MutationObserver(renderLessonStrip).observe(lessonView, {
              attributes: true,
              attributeFilter: ["hidden"]
            });
          }
          if (subPanel) {
            new MutationObserver(renderLessonStrip).observe(subPanel, { childList: true });
          }
          if (studyPanel) {
            new MutationObserver(renderLessonStrip).observe(studyPanel, { childList: true });
          }
        }
        window.addEventListener("popstate", renderLessonStrip);
      })
      .catch(function () {});
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
