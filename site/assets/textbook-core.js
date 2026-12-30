(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.HoloTextbookCore = api;
})(typeof globalThis !== "undefined" ? globalThis : window, function () {
  "use strict";

  function isLocalPreviewHost(hostname) {
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  }

  function resolveTextbookAssetConfig(config, loc) {
    const cfg = (config && config.japaneseTextbook) || {};
    const host = (loc && loc.hostname) || "";
    const base = isLocalPreviewHost(host)
      ? (cfg.localPreviewBase || "/learn-static")
      : (cfg.base || "https://holoviewer-learn-static-assets.singlebagel.workers.dev");
    return {
      base: String(base).replace(/\/+$/, ""),
      indexPath: cfg.indexPath || "/data/textbook/index.json",
      unitPathTemplate: cfg.unitPathTemplate || "/data/textbook/units/{id}.json",
      refPathTemplate: cfg.refPathTemplate || "/data/textbook/reference/{ref}.json"
    };
  }

  function buildIndexUrl(assetCfg) {
    return assetCfg.base + assetCfg.indexPath;
  }

  function buildUnitUrl(assetCfg, unitId) {
    return assetCfg.base + assetCfg.unitPathTemplate.replace("{id}", encodeURIComponent(String(unitId || "")));
  }

  function buildRefUrl(assetCfg, refId) {
    return assetCfg.base + assetCfg.refPathTemplate.replace("{ref}", encodeURIComponent(String(refId || "")));
  }

  function getUnitIdFromSearch(search) {
    const params = new URLSearchParams(search || "");
    const id = params.get("unit");
    return id ? id.trim() : "";
  }

  function getRefIdFromSearch(search) {
    const params = new URLSearchParams(search || "");
    const ref = params.get("ref");
    return ref ? ref.trim() : "";
  }

  const LANG_LABELS = { en: "英", fr: "法", de: "德", es: "西", pt: "葡" };

  function formatOriginLang(lang) {
    return LANG_LABELS[lang] || lang || "";
  }

  function normalizeQuery(q) {
    return String(q || "").trim().toLowerCase();
  }

  function filterUnits(units, opts) {
    const list = Array.isArray(units) ? units : [];
    const level = (opts && opts.level) || "all";
    const week = (opts && opts.week) ? String(opts.week) : "all";
    const query = normalizeQuery(opts && opts.query);
    return list.filter(function (unit) {
      if (level !== "all" && unit.level !== level) {
        return false;
      }
      if (week !== "all" && String(unit.week || "") !== week) {
        return false;
      }
      if (!query) {
        return true;
      }
      const cache = opts && opts.searchTextCache;
      if (cache && cache.has(unit)) {
        return cache.get(unit).indexOf(query) !== -1;
      }
      const haystack = [
        unit.badge,
        unit.week_badge || "",
        unit.title,
        unit.subtitle,
        unit.level,
        unit.can_do,
        Array.isArray(unit.grammar_focus) ? unit.grammar_focus.join(" ") : "",
        Array.isArray(unit.featured_members) ? unit.featured_members.join(" ") : ""
      ].join(" ").toLowerCase();
      if (cache) {
        cache.set(unit, haystack);
      }
      return haystack.indexOf(query) !== -1;
    });
  }

  function groupUnitsByWeek(units, weeksMeta) {
    const list = Array.isArray(units) ? units : [];
    const metaMap = {};
    if (Array.isArray(weeksMeta)) {
      for (let i = 0; i < weeksMeta.length; i += 1) {
        const wm = weeksMeta[i];
        if (wm && wm.week) {
          metaMap[String(wm.week)] = wm;
        }
      }
    }
    const groups = [];
    const byWeek = {};
    for (let i = 0; i < list.length; i += 1) {
      const u = list[i];
      const wk = String(u.week || Math.floor(i / 2) + 1);
      if (!byWeek[wk]) {
        const wm = metaMap[wk] || {};
        byWeek[wk] = {
          week: Number(wk) || 1,
          title: wm.title || ("Week " + wk),
          goal: wm.goal || "",
          month_label: wm.month_label || (Number(wk) <= 4 ? "第 1 個月・零基礎打底" : "第 2 個月・N5 聽力實戰"),
          units: []
        };
        groups.push(byWeek[wk]);
      }
      byWeek[wk].units.push(u);
    }
    groups.sort(function (a, b) { return a.week - b.week; });
    return groups;
  }

  function scoreQuiz(questions, selections) {
    const list = Array.isArray(questions) ? questions : [];
    const answers = selections || {};
    let answered = 0;
    let correct = 0;
    for (let i = 0; i < list.length; i += 1) {
      const q = list[i];
      const chosen = answers[q.id];
      if (typeof chosen === "number") {
        answered += 1;
        if (chosen === q.answer_index) {
          correct += 1;
        }
      }
    }
    return {
      total: list.length,
      answered: answered,
      correct: correct,
      completed: list.length > 0 && answered === list.length
    };
  }

  return {
    isLocalPreviewHost: isLocalPreviewHost,
    resolveTextbookAssetConfig: resolveTextbookAssetConfig,
    buildIndexUrl: buildIndexUrl,
    buildUnitUrl: buildUnitUrl,
    buildRefUrl: buildRefUrl,
    getUnitIdFromSearch: getUnitIdFromSearch,
    getRefIdFromSearch: getRefIdFromSearch,
    formatOriginLang: formatOriginLang,
    filterUnits: filterUnits,
    groupUnitsByWeek: groupUnitsByWeek,
    scoreQuiz: scoreQuiz
  };
});
