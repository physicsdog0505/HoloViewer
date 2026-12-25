(function () {
  "use strict";

  var POS_STORAGE_KEY = "holodocchi_feedback_fab_pos_v1";
  var VIEWPORT_MARGIN = 8;
  var DRAG_THRESHOLD = 6;

  function buildDiscussHref() {
    var qs = new URLSearchParams();
    var pathname = window.location.pathname || "/";
    if (/^\/[A-Za-z0-9/_-]{0,79}$/.test(pathname)) {
      qs.set("from", pathname);
    }
    try {
      var cur = new URLSearchParams(window.location.search);
      var vid = (cur.get("v") || cur.get("video") || cur.get("stream") || cur.get("host") || "").trim();
      if (/^[A-Za-z0-9_-]{11}$/.test(vid)) {
        qs.set("v", vid);
      }
    } catch (_e) {
    }
    var query = qs.toString();
    return query ? "/discuss/?" + query : "/discuss/";
  }

  function readSavedPos() {
    try {
      var raw = window.localStorage.getItem(POS_STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.x === "number" &&
        typeof parsed.y === "number" &&
        Number.isFinite(parsed.x) &&
        Number.isFinite(parsed.y)
      ) {
        return { x: parsed.x, y: parsed.y };
      }
    } catch (_e) {
    }
    return null;
  }

  function savePos(x, y) {
    try {
      window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify({ x: Math.round(x), y: Math.round(y) }));
    } catch (_e) {
    }
  }

  function clampPos(x, y, width, height) {
    var maxX = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);
    var maxY = Math.max(VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN);
    return {
      x: Math.min(Math.max(VIEWPORT_MARGIN, x), maxX),
      y: Math.min(Math.max(VIEWPORT_MARGIN, y), maxY),
    };
  }

  function applyPos(el, x, y) {
    var rect = el.getBoundingClientRect();
    var width = rect.width || el.offsetWidth || 96;
    var height = rect.height || el.offsetHeight || 36;
    var clamped = clampPos(x, y, width, height);
    el.style.left = clamped.x + "px";
    el.style.top = clamped.y + "px";
    el.style.right = "auto";
    el.style.bottom = "auto";
    return clamped;
  }

  function attachDrag(link) {
    var activePointerId = null;
    var startClientX = 0;
    var startClientY = 0;
    var startLeft = 0;
    var startTop = 0;
    var hasDragged = false;
    var suppressClick = false;
    var hasCustomPos = false;

    var saved = readSavedPos();
    if (saved) {
      applyPos(link, saved.x, saved.y);
      hasCustomPos = true;
    }

    link.draggable = false;
    link.addEventListener("dragstart", function (ev) {
      ev.preventDefault();
    });

    link.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      var rect = link.getBoundingClientRect();
      activePointerId = ev.pointerId;
      startClientX = ev.clientX;
      startClientY = ev.clientY;
      startLeft = rect.left;
      startTop = rect.top;
      hasDragged = false;
      suppressClick = false;
      try {
        link.setPointerCapture(ev.pointerId);
      } catch (_e) {
      }
    });

    link.addEventListener("pointermove", function (ev) {
      if (activePointerId === null || ev.pointerId !== activePointerId) return;
      var dx = ev.clientX - startClientX;
      var dy = ev.clientY - startClientY;
      if (!hasDragged) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        hasDragged = true;
        suppressClick = true;
        link.classList.add("is-dragging");
      }
      applyPos(link, startLeft + dx, startTop + dy);
      hasCustomPos = true;
    });

    function finishDrag(ev) {
      if (activePointerId === null || ev.pointerId !== activePointerId) return;
      activePointerId = null;
      try {
        if (link.hasPointerCapture && link.hasPointerCapture(ev.pointerId)) {
          link.releasePointerCapture(ev.pointerId);
        }
      } catch (_e) {
      }
      if (hasDragged) {
        link.classList.remove("is-dragging");
        var rect = link.getBoundingClientRect();
        var finalPos = applyPos(link, rect.left, rect.top);
        savePos(finalPos.x, finalPos.y);
      }
    }

    link.addEventListener("pointerup", finishDrag);
    link.addEventListener("pointercancel", finishDrag);

    link.addEventListener("click", function (ev) {
      if (suppressClick) {
        suppressClick = false;
        ev.preventDefault();
        ev.stopPropagation();
        return;
      }
      link.href = buildDiscussHref();
    });

    window.addEventListener("resize", function () {
      if (!hasCustomPos) return;
      var rect = link.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      applyPos(link, rect.left, rect.top);
    });
  }

  function isDedicatedViewerPath(pathname) {
    var path = String(pathname || "/");
    if (path.length > 1 && path.charAt(path.length - 1) === "/") path = path.slice(0, -1);
    return path === "/viewer" || path === "/watchalong-viewer" ||
      path === "/viewer/index.html" || path === "/watchalong-viewer/index.html";
  }

  function mountFab() {
    var cfg = window.HOLOVIEWER_CONFIG && window.HOLOVIEWER_CONFIG.discussion;
    if (cfg && cfg.enabled === false) return;
    if (window.location.pathname.indexOf("/discuss") === 0) return;
    // Viewer surfaces put a YouTube player in the bottom-right corner.
    // The home shell hides the same button via body.custom-session-watching.
    if (isDedicatedViewerPath(window.location.pathname)) return;
    if (document.getElementById("holodocchiFeedbackFab")) return;

    var link = document.createElement("a");
    link.id = "holodocchiFeedbackFab";
    link.className = "feedback-fab";
    link.href = buildDiscussHref();
    link.setAttribute("aria-label", "前往討論與問題回報專串（可拖曳移動）");
    link.title = "點擊前往問題回報，長按拖曳可移動位置";

    var dot = document.createElement("span");
    dot.className = "feedback-fab-dot";
    dot.setAttribute("aria-hidden", "true");

    var label = document.createElement("span");
    label.textContent = "問題回報";

    link.appendChild(dot);
    link.appendChild(label);
    document.body.appendChild(link);
    attachDrag(link);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountFab);
  } else {
    mountFab();
  }
})();
