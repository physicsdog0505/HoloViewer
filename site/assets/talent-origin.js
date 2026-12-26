(function () {
  "use strict";

  const STORAGE_KEY = "holodocchi_talent_origin";
  const TALENTS = {
    ayame: {
      href: "/ayame/",
      channelId: "UC7fk0CB07ly8oSl0aqKkqFg",
      icon: "/assets/talent/ayame/poyoyo.svg",
      label: {
        zh: "← 百鬼專區",
        ja: "← 百鬼あやめ専区",
        en: "← Ayame Zone",
      },
      ariaLabel: {
        zh: "返回百鬼組集散地",
        ja: "百鬼あやめ専区へ戻る",
        en: "Back to Ayame Zone",
      },
    },
    roboco: {
      href: "/robocosan/",
      channelId: "UCDqI2jOz0weumE8s7paEk6g",
      icon: "/assets/oshi/mascots/mascot_02_robosa.svg",
      label: {
        zh: "← 蘿蔔子專區",
        ja: "← ロボ子さん専区",
        en: "← Roboco Zone",
      },
      ariaLabel: {
        zh: "返回電池君充電站",
        ja: "ロボ子さん専区へ戻る",
        en: "Back to Robocosan Zone",
      },
    },
    pekora: {
      href: "/pekora/",
      channelId: "UC1DCedRgGHBdm81E1llLhOQ",
      icon: "/assets/oshi/mascots/mascot_16_nousagi.svg",
      label: {
        zh: "← 兔田佩克拉專區",
        ja: "← 兎田ぺこら専区",
        en: "← Pekora Zone",
      },
      ariaLabel: {
        zh: "返回野兔同盟基地",
        ja: "兎田ぺこら専区へ戻る",
        en: "Back to Pekora Zone",
      },
    },
  };

  function getLang() {
    try {
      const saved =
        localStorage.getItem("holodocchi.talent.lang") ||
        localStorage.getItem("holodocchi.daily.lang") ||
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
      if (document.referrer) {
        try {
          const refUrl = new URL(document.referrer);
          if (refUrl.origin === location.origin) {
            const refPath = refUrl.pathname.replace(/\/+$/, "") || "/";
            for (const [slug, cfg] of Object.entries(TALENTS)) {
              const target = cfg.href.replace(/\/+$/, "");
              if (refPath === target) {
                sessionStorage.setItem(STORAGE_KEY, slug);
                return slug;
              }
            }
          }
        } catch {
          // ignore malformed referrer
        }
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
    if (cfg.icon) {
      const img = document.createElement("img");
      img.src = cfg.icon;
      img.alt = "";
      img.className = "talent-origin-pill-ico";
      img.setAttribute("aria-hidden", "true");
      a.appendChild(img);
    }
    const lang = getLang();
    const txt = document.createElement("span");
    txt.textContent = (cfg.label && cfg.label[lang]) || cfg.label.zh;
    a.appendChild(txt);
    return a;
  }

  function swapMobileHomeToTalent(cfg) {
    const homeLink = document.querySelector('.mobile-bottom-dock a[data-mobile-dock-route="home"]');
    if (!homeLink || homeLink.classList.contains("is-talent-home")) return;
    const lang = getLang();
    homeLink.href = cfg.href;
    homeLink.classList.add("is-talent-home");
    homeLink.setAttribute("aria-label", (cfg.ariaLabel && cfg.ariaLabel[lang]) || cfg.ariaLabel.zh);
    homeLink.innerHTML = "";
    const img = document.createElement("img");
    img.src = cfg.icon;
    img.alt = "";
    img.className = "dock-mascot-icon";
    img.setAttribute("aria-hidden", "true");
    homeLink.appendChild(img);
  }

  function mountPills() {
    const path = String(location.pathname || "/");

    // 1. Inside a talent zone -> record origin for this tab (mobile dock stays normal Home 🏠)
    for (const [slug, cfg] of Object.entries(TALENTS)) {
      if (path === cfg.href || path === cfg.href.replace(/\/$/, "")) {
        setOrigin(slug);
        return;
      }
    }

    // 2. Viewer or Music Zone -> show contextual return control
    const isViewer = path.startsWith("/viewer");
    const isMusic = path === "/m" || path.startsWith("/m/");
    if (isViewer || isMusic) {
      const slug = getOrigin();
      if (!slug) return;
      const cfg = TALENTS[slug];
      if (!cfg) return;

      if (isViewer) {
        // Desktop topbar pill
        const topbar = document.querySelector(".viewer-topbar");
        if (topbar && !topbar.querySelector("[data-talent-origin-pill]")) {
          topbar.insertBefore(buildPill(cfg, "talent-origin-pill"), topbar.firstChild);
        }
        // Mobile bottom dock: swap Home 🏠 to talent mascot icon (zero extra vertical chrome!)
        if (cfg.icon) {
          swapMobileHomeToTalent(cfg);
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
  window.addEventListener("pageshow", mountPills);
})();
