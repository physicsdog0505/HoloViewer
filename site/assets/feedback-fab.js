(function () {
  "use strict";

  // Static shortcut link only — NEVER polls the discussion API on non-discussion pages.
  function buildDiscussHref() {
    var qs = new URLSearchParams();
    var pathname = window.location.pathname || "/";
    if (/^\/[A-Za-z0-9/_-]{0,79}$/.test(pathname)) {
      qs.set("from", pathname);
    }
    try {
      var cur = new URLSearchParams(window.location.search);
      var vid = (cur.get("v") || cur.get("video") || "").trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(vid)) {
        qs.set("v", vid);
      }
    } catch (_e) {
      // Ignore query parse failures
    }
    var query = qs.toString();
    return query ? "/discuss/?" + query : "/discuss/";
  }

  function mountFab() {
    var cfg = window.HOLOVIEWER_CONFIG && window.HOLOVIEWER_CONFIG.discussion;
    if (cfg && cfg.enabled === false) return;
    if (window.location.pathname.indexOf("/discuss") === 0) return;
    if (document.getElementById("holodocchiFeedbackFab")) return;

    var link = document.createElement("a");
    link.id = "holodocchiFeedbackFab";
    link.className = "feedback-fab";
    link.href = buildDiscussHref();
    link.setAttribute("aria-label", "前往討論與問題回報專串");

    var dot = document.createElement("span");
    dot.className = "feedback-fab-dot";
    dot.setAttribute("aria-hidden", "true");

    var label = document.createElement("span");
    label.textContent = "問題回報";

    link.appendChild(dot);
    link.appendChild(label);
    link.addEventListener("click", function () {
      // Refresh href at click time for SPA route transitions (/history, /watchalong, etc.)
      link.href = buildDiscussHref();
    });
    document.body.appendChild(link);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountFab);
  } else {
    mountFab();
  }
})();
