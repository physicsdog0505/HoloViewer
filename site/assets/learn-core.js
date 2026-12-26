(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.HoloLearnCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function formatClock(seconds) {
    const safe = Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds) : 0;
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return mins + ":" + String(secs).padStart(2, "0");
  }

  function formatDurationBadge(seconds) {
    const safe = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
    if (safe < 60) {
      return safe + " 秒";
    }
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return secs === 0 ? mins + " 分鐘" : mins + " 分 " + secs + " 秒";
  }

  function findActiveSubtitleIndex(subtitles, currentSec) {
    if (!Array.isArray(subtitles) || subtitles.length === 0 || !Number.isFinite(currentSec)) {
      return -1;
    }
    for (let i = 0; i < subtitles.length; i += 1) {
      const item = subtitles[i];
      if (currentSec >= item.start && currentSec < item.end) {
        return i;
      }
    }
    if (currentSec >= subtitles[subtitles.length - 1].end) {
      return subtitles.length - 1;
    }
    return -1;
  }

  function findActiveCardIndex(cards, currentSec) {
    if (!Array.isArray(cards) || cards.length === 0) {
      return -1;
    }
    if (!Number.isFinite(currentSec)) {
      return 0;
    }
    let active = 0;
    for (let i = 0; i < cards.length; i += 1) {
      if (currentSec >= cards[i].anchor_sec) {
        active = i;
      } else {
        break;
      }
    }
    return active;
  }

  function findActiveTokenIndex(tokens, currentSec) {
    if (!Array.isArray(tokens) || tokens.length === 0 || !Number.isFinite(currentSec)) {
      return -1;
    }
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (currentSec >= tok.start && currentSec < tok.end) {
        return i;
      }
    }
    if (currentSec >= tokens[tokens.length - 1].end) {
      return tokens.length - 1;
    }
    return -1;
  }

  function shouldStopForBounds(playbackMode, currentSec, bounds, nowMs, seekGuardUntilMs) {
    if (!bounds || !Number.isFinite(currentSec)) {
      return false;
    }
    if (Number.isFinite(nowMs) && Number.isFinite(seekGuardUntilMs) && nowMs < seekGuardUntilMs) {
      return false;
    }
    if (playbackMode === "sentence" && Number.isFinite(bounds.end)) {
      return currentSec >= bounds.end;
    }
    if (playbackMode === "full-review" && Number.isFinite(bounds.end)) {
      return currentSec >= bounds.end;
    }
    return false;
  }

  function shouldAutoPauseAtClipEnd(playbackMode, currentSec, clipEnd, alreadyPaused, nowMs, seekGuardUntilMs) {
    if (playbackMode !== "normal" || alreadyPaused) {
      return false;
    }
    if (Number.isFinite(nowMs) && Number.isFinite(seekGuardUntilMs) && nowMs < seekGuardUntilMs) {
      return false;
    }
    if (!Number.isFinite(currentSec) || !Number.isFinite(clipEnd)) {
      return false;
    }
    return currentSec >= clipEnd;
  }

  function computeCenteredScrollTop(containerHeight, rowOffsetTop, rowHeight) {
    if (!Number.isFinite(containerHeight) || !Number.isFinite(rowOffsetTop) || !Number.isFinite(rowHeight)) {
      return 0;
    }
    return Math.max(0, Math.round(rowOffsetTop - (containerHeight - rowHeight) / 2));
  }

  function collectTokensForRange(subtitles, startSec, endSec) {
    if (!Array.isArray(subtitles) || !Number.isFinite(startSec) || !Number.isFinite(endSec)) {
      return [];
    }
    const out = [];
    for (let i = 0; i < subtitles.length; i += 1) {
      const sub = subtitles[i];
      if (!sub || !Array.isArray(sub.tokens)) {
        continue;
      }
      for (let j = 0; j < sub.tokens.length; j += 1) {
        const tok = sub.tokens[j];
        if (tok.start >= startSec - 0.15 && tok.end <= endSec + 0.35) {
          out.push(tok);
        }
      }
    }
    return out;
  }

  function filterLessons(lessons, filters) {
    if (!Array.isArray(lessons)) {
      return [];
    }
    const memberId = filters && filters.memberId ? String(filters.memberId) : "all";
    const level = filters && filters.level ? String(filters.level) : "all";
    const unitId = filters && filters.unitId ? String(filters.unitId) : "all";
    const query = filters && filters.query ? String(filters.query).trim().toLowerCase() : "";

    return lessons.filter(function (lesson) {
      if (memberId !== "all" && lesson.member_id !== memberId) {
        return false;
      }
      if (level !== "all" && lesson.level !== level) {
        return false;
      }
      if (unitId !== "all") {
        const units = Array.isArray(lesson.textbook_units) ? lesson.textbook_units : [];
        if (units.indexOf(unitId) === -1) {
          return false;
        }
      }
      if (!query) {
        return true;
      }
      const haystack = [
        lesson.title || "",
        lesson.subtitle || "",
        lesson.member_name || "",
        lesson.member_nickname || "",
        lesson.level_label || "",
        Array.isArray(lesson.textbook_units) ? lesson.textbook_units.join(" ") : "",
        Array.isArray(lesson.key_points) ? lesson.key_points.join(" ") : "",
        lesson.search_text || ""
      ].join(" ").toLowerCase();
      return haystack.indexOf(query) !== -1;
    });
  }

  function isLocalPreviewHost(hostname) {
    if (!hostname) {
      return false;
    }
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") {
      return true;
    }
    if (/^192\.168\.\d+\.\d+$/.test(hostname) || /^10\.\d+\.\d+\.\d+$/.test(hostname)) {
      return true;
    }
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/.test(hostname)) {
      return true;
    }
    return (
      hostname.endsWith(".local") ||
      hostname.endsWith(".trycloudflare.com") ||
      hostname.endsWith(".lhr.life") ||
      hostname.endsWith(".pinggy.link")
    );
  }

  function resolveLearnAssetConfig(config, locationObj) {
    const learnCfg = (config && config.japaneseLearning) || {};
    const indexPath = learnCfg.indexPath || "/data/learn/index.json";
    const lessonPathTemplate = learnCfg.lessonPathTemplate || "/data/learn/lessons/{id}.json";
    const search = locationObj && typeof locationObj.search === "string" ? locationObj.search : "";
    const params = new URLSearchParams(search);
    const hostname = locationObj && locationObj.hostname ? String(locationObj.hostname) : "";
    const useLocal = params.get("learn_source") === "local" || (params.get("learn_source") !== "remote" && isLocalPreviewHost(hostname));
    const remoteBase = String(learnCfg.base || "").replace(/\/$/, "");
    const localBase = String(learnCfg.localPreviewBase || "/learn-static").replace(/\/$/, "");
    const base = useLocal ? localBase : (remoteBase || localBase);
    return {
      base: base,
      indexUrl: base + indexPath,
      lessonUrl: function (lessonId) {
        return base + lessonPathTemplate.replace("{id}", encodeURIComponent(String(lessonId)));
      }
    };
  }

  return {
    formatClock: formatClock,
    formatDurationBadge: formatDurationBadge,
    findActiveSubtitleIndex: findActiveSubtitleIndex,
    findActiveCardIndex: findActiveCardIndex,
    findActiveTokenIndex: findActiveTokenIndex,
    shouldStopForBounds: shouldStopForBounds,
    shouldAutoPauseAtClipEnd: shouldAutoPauseAtClipEnd,
    computeCenteredScrollTop: computeCenteredScrollTop,
    collectTokensForRange: collectTokensForRange,
    filterLessons: filterLessons,
    isLocalPreviewHost: isLocalPreviewHost,
    resolveLearnAssetConfig: resolveLearnAssetConfig
  };
});
