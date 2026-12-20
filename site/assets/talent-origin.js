(function () {
  "use strict";

  const STORAGE_KEY = "holodocchi_talent_origin";
  const TALENTS = {
    ayame: {
      href: "/ayame/",
      channelId: "UC7fk0CB07ly8oSl0aqKkqFg",
      label: {
        zh: "← 百鬼專區",
        ja: "← 百鬼あやめ専区",
        en: "← Ayame Zone",
      },
    },
  };

  function getLang() {
    try {
      const saved =
        localStorage.getItem("holodocchi_talent_lang") ||
        localStorage.getItem("holodocchi_music_lang") ||
        localStorage.getItem("holodocchi_lang") ||
        "";
      if (saved === "ja" || saved === "en" || saved === "zh") return saved;
    } catch {
      // ignore storage errors
    }
    const nav = String((navigator.languages && navigator.languages[0]) || navigator.language || "zh").toLowerCase();
    if (nav.startsWith("ja")) return "ja";
    if (nav.startsWith("en")) return "en";
    return "zh";
  }

  function getOrigin() {
    try {
      const qp = new URLSearchParams(location.search).get("from");
      if (qp && TALENTS[qp]) {
        sessionStorage.setItem(STORAGE_KEY, qp);
        return qp;
      }
      const saved = sessionStorage.getItem(STORAGE_KEY);
      return saved && TALENTS[saved] ? saved : null;
    } catch {
      return null;
    }
  }

  function setOrigin(slug) {
    try {
      if (slug && TALENTS[slug]) {
        sessionStorage.setItem(STORAGE_KEY, slug);
      }
    } catch {
      // ignore
    }
  }

  function clearOrigin() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    document.body.classList.remove("has-talent-origin");
    document.querySelectorAll("[data-talent-origin-pill]").forEach((el) => el.remove());
  }

  function syncChannel(channelId) {
    const slug = getOrigin();
    if (!slug || !channelId) return;
    const cfg = TALENTS[slug];
    if (cfg && cfg.channelId && String(channelId).trim() !== cfg.channelId) {
      clearOrigin();
    }
  }

  function buildPill(cfg, extraClass) {
    const a = document.createElement("a");
    a.href = cfg.href;
    a.className = extraClass;
    a.setAttribute("data-talent-origin-pill", "1");
    const lang = getLang();
    a.textContent = (cfg.label && cfg.label[lang]) || cfg.label.zh;
    return a;
  }

  function mountPills() {
    const path = String(location.pathname || "/");

    // 1. Inside a talent zone -> record origin for this tab
    for (const [slug, cfg] of Object.entries(TALENTS)) {
      if (path === cfg.href || path === cfg.href.replace(/\/$/, "")) {
        setOrigin(slug);
        return;
      }
    }

    // 2. Viewer or Music Zone -> show contextual back-pill if originated from a talent zone
    const isViewer = path.startsWith("/viewer");
    const isMusic = path === "/m" || path.startsWith("/m/");
    if (isViewer || isMusic) {
      const slug = getOrigin();
      if (!slug) return;
      const cfg = TALENTS[slug];
      if (!cfg) return;

      if (isViewer) {
        document.body.classList.add("has-talent-origin");
        const topbar = document.querySelector(".viewer-topbar");
        if (topbar && !topbar.querySelector("[data-talent-origin-pill]")) {
          topbar.insertBefore(buildPill(cfg, "talent-origin-pill"), topbar.firstChild);
        }
        const shell = document.querySelector(".viewer-shell");
        if (shell && !shell.querySelector(".talent-origin-mobile-bar")) {
          const bar = document.createElement("div");
          bar.className = "talent-origin-mobile-bar";
          bar.setAttribute("data-talent-origin-pill", "1");
          bar.appendChild(buildPill(cfg, "talent-origin-pill talent-origin-pill--mobile"));
          shell.insertBefore(bar, shell.firstChild);
        }
      } else if (isMusic) {
        const actions = document.querySelector(".mz-topbar-actions");
        if (actions && !actions.querySelector("[data-talent-origin-pill]")) {
          actions.insertBefore(buildPill(cfg, "mz-btn mz-btn-ghost mz-talent-origin-pill"), actions.firstChild);
        }
      }
      return;
    }

    // 3. Navigated to any general site page -> clear contextual origin
    clearOrigin();
  }

  window.HOLODOCCHI_TALENT_ORIGIN = {
    get: getOrigin,
    set: setOrigin,
    clear: clearOrigin,
    syncChannel: syncChannel,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountPills, { once: true });
  } else {
    mountPills();
  }
})();
