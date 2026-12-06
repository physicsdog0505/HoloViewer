(function () {
  "use strict";

  var path = String((window.location && window.location.pathname) || "");
  if (path === "/discuss" || path.indexOf("/discuss/") === 0) return;

  var host = String((window.location && window.location.hostname) || "");
  if (host === "localhost" || host === "127.0.0.1" || host === "[::1]") return;

  var cfg = (window.HOLOVIEWER_CONFIG && window.HOLOVIEWER_CONFIG.analytics) || {};
  if (cfg.clarityEnabled !== true) return;

  var projectId = String(cfg.clarityProjectId || "").trim();
  if (!/^[A-Za-z0-9]{6,24}$/.test(projectId)) return;

  if (typeof window.clarity === "function") return;
  window.clarity = function () {
    (window.clarity.q = window.clarity.q || []).push(arguments);
  };

  var script = document.createElement("script");
  script.async = true;
  script.src = "https://www.clarity.ms/tag/" + encodeURIComponent(projectId);
  var first = document.getElementsByTagName("script")[0];
  if (first && first.parentNode) {
    first.parentNode.insertBefore(script, first);
  } else if (document.head) {
    document.head.appendChild(script);
  }
})();
