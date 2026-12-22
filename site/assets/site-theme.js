/* Shared Dark Mode theme controller for HoloDocchi main site.
 * Syncs with HoloDocchi Music (/m/) via localStorage key "holodocchi.music.theme".
 * Loaded synchronously in <head> (CSP-safe, zero white flash).
 */
(function () {
  "use strict";

  var STORAGE_KEY = "holodocchi.music.theme";

  try {
    var saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "dark" || saved === "light") {
      document.documentElement.dataset.theme = saved;
    }
  } catch (_) {}

  function isDarkNow() {
    var dt = document.documentElement.dataset.theme;
    if (dt === "dark") return true;
    if (dt === "light") return false;
    return Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  }

  function syncThemeChrome() {
    var head = document.head;
    if (!head) return;
    var metas = Array.prototype.slice.call(head.querySelectorAll('meta[name="theme-color"]'));
    // Preserve pages with a fixed non-media theme-color (e.g. /viewer/ #050608)
    if (
      metas.length === 1 &&
      !metas[0].hasAttribute("media") &&
      metas[0].dataset.siteThemeManaged !== "1"
    ) {
      return;
    }
    var dark = isDarkNow();
    var color = dark ? "#111113" : "#faf7f3";
    var managed = head.querySelector('meta[name="theme-color"][data-site-theme-managed="1"]');
    metas.forEach(function (m) {
      if (m !== managed) m.remove();
    });
    if (!managed) {
      managed = document.createElement("meta");
      managed.name = "theme-color";
      managed.dataset.siteThemeManaged = "1";
      head.appendChild(managed);
    }
    managed.setAttribute("content", color);

    var appleStatus = head.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (appleStatus) {
      appleStatus.setAttribute("content", dark ? "black" : "default");
    }
  }

  function svgIcons() {
    return (
      '<svg class="st-ico st-ico-moon" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      "</svg>" +
      '<svg class="st-ico st-ico-sun" viewBox="0 0 24 24" aria-hidden="true">' +
      '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/>' +
      '<path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' +
      "</svg>"
    );
  }

  function updateButtons() {
    var dark = isDarkNow();
    var label = dark ? "切換淺色模式" : "切換深色模式";
    var shortLabel = dark ? "淺色模式" : "深色模式";
    document.querySelectorAll("[data-site-theme-toggle]").forEach(function (btn) {
      btn.setAttribute("aria-label", label);
      btn.title = label;
      var lbl = btn.querySelector(".rail-label");
      if (lbl) lbl.textContent = shortLabel;
    });
  }

  function toggleTheme() {
    var next = isDarkNow() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch (_) {}
    updateButtons();
    syncThemeChrome();
  }

  function mountToggles() {
    // Topbar button (matches /m/ topbar placement and avoids colliding with .live-channel-rail)
    var topbar =
      document.querySelector(".client-topbar") ||
      document.querySelector(".viewer-topbar") ||
      document.querySelector(".watchalong-topbar");
    if (topbar && !topbar.querySelector("[data-site-theme-toggle]")) {
      var topBtn = document.createElement("button");
      topBtn.type = "button";
      topBtn.className = "site-theme-topbar-btn";
      topBtn.setAttribute("data-site-theme-toggle", "topbar");
      topBtn.innerHTML = svgIcons();
      topBtn.addEventListener("click", toggleTheme);
      var userSlot = topbar.querySelector("#hvUserSlot");
      if (userSlot) topbar.insertBefore(topBtn, userSlot);
      else topbar.appendChild(topBtn);
      updateButtons();
      return true;
    }

    updateButtons();
    return Boolean(topbar);
  }

  function initMobileAutoHideBars() {
    if (!window.matchMedia) return;
    var mq = window.matchMedia("(max-width: 760px)");
    var lastY = window.scrollY || 0;
    var progress = 0; // 0 = fully visible, 1 = fully tucked off-screen
    var ticking = false;
    var settleTimer = null;
    var TRAVEL_PX = 68;

    function applyProgress(next, settle) {
      progress = Math.max(0, Math.min(1, next));
      var root = document.documentElement;
      if (settle) {
        document.body.classList.add("mobile-bars-settling");
      } else {
        document.body.classList.remove("mobile-bars-settling");
      }
      root.style.setProperty("--mobile-bars-hide", progress.toFixed(4));
      document.body.classList.toggle("mobile-bars-hidden", progress >= 0.99);
    }

    function scheduleSettle() {
      clearTimeout(settleTimer);
      settleTimer = setTimeout(function () {
        if (progress > 0.01 && progress < 0.99) {
          applyProgress(progress >= 0.45 ? 1 : 0, true);
        }
      }, 130);
    }

    function onScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        ticking = false;
        if (!mq.matches) {
          applyProgress(0, false);
          return;
        }
        var y = Math.max(0, window.scrollY || window.pageYOffset || 0);
        var maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (y <= 16) {
          clearTimeout(settleTimer);
          applyProgress(0, true);
          lastY = y;
          return;
        }
        if (maxScroll > 0 && y >= maxScroll - 4) {
          lastY = y;
          return;
        }
        var active = document.activeElement;
        if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
          clearTimeout(settleTimer);
          applyProgress(0, true);
          lastY = y;
          return;
        }
        var dy = y - lastY;
        lastY = y;
        if (dy === 0) return;
        applyProgress(progress + dy / TRAVEL_PX, false);
        scheduleSettle();
      });
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    if (typeof mq.addEventListener === "function") {
      mq.addEventListener("change", function () {
        if (!mq.matches) {
          clearTimeout(settleTimer);
          applyProgress(0, false);
        }
      });
    }
  }

  function boot() {
    syncThemeChrome();
    mountToggles();
    initMobileAutoHideBars();
    if (window.matchMedia) {
      var colorMq = window.matchMedia("(prefers-color-scheme: dark)");
      if (typeof colorMq.addEventListener === "function") {
        colorMq.addEventListener("change", function () {
          updateButtons();
          syncThemeChrome();
        });
      }
    }
  }

  window.__holoSyncThemeChrome = syncThemeChrome;

  if (document.readyState === "loading") {
    if (typeof MutationObserver !== "undefined" && document.documentElement) {
      var earlyObs = new MutationObserver(function () {
        if (mountToggles()) earlyObs.disconnect();
      });
      earlyObs.observe(document.documentElement, { childList: true, subtree: true });
      document.addEventListener("DOMContentLoaded", function () {
        earlyObs.disconnect();
        boot();
      });
    } else {
      document.addEventListener("DOMContentLoaded", boot);
    }
  } else {
    boot();
  }
})();
