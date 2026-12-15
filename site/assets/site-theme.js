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
  }

  function mountToggles() {
    // 1. Desktop sidebar rail button
    var railNav = document.querySelector(".client-rail .rail-nav");
    if (railNav && !railNav.querySelector("[data-site-theme-toggle]")) {
      var railBtn = document.createElement("button");
      railBtn.type = "button";
      railBtn.className = "site-theme-rail-btn";
      railBtn.setAttribute("data-site-theme-toggle", "rail");
      railBtn.innerHTML =
        '<span class="rail-icon">' + svgIcons() + '</span>' +
        '<span class="rail-label">深色模式</span>';
      railBtn.addEventListener("click", toggleTheme);
      railNav.appendChild(railBtn);
    }

    // 2. Topbar button (mobile & quick access)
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
      topbar.appendChild(topBtn);
    }

    updateButtons();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountToggles);
  } else {
    mountToggles();
  }
})();
