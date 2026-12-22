(function () {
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
    var dark = isDarkNow();
    var color = dark ? "#111113" : "#faf7f3";
    var managed = head.querySelector('meta[name="theme-color"][data-site-theme-managed="1"]');
    Array.prototype.slice.call(head.querySelectorAll('meta[name="theme-color"]')).forEach(function (m) {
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

  window.__holoSyncMusicThemeChrome = syncThemeChrome;
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncThemeChrome);
  } else {
    syncThemeChrome();
  }
  if (window.matchMedia) {
    var colorMq = window.matchMedia("(prefers-color-scheme: dark)");
    if (typeof colorMq.addEventListener === "function") {
      colorMq.addEventListener("change", syncThemeChrome);
    }
  }
})();
