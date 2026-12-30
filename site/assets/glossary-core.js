(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.HoloGlossaryCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const CATEGORY_META = Object.freeze({
    greeting: Object.freeze({
      key: "greeting",
      label: "招呼語／口頭禪",
      shortLabel: "招呼語",
      description: "成員固定開場、收台問候與代表性口頭禪"
    }),
    meme: Object.freeze({
      key: "meme",
      label: "梗／名場面",
      shortLabel: "梗／名場面",
      description: "圈內老梗、經典反差萌與聊天室互動文化"
    }),
    basic: Object.freeze({
      key: "basic",
      label: "看台基本用語",
      shortLabel: "看台用語",
      description: "應援、看直播、歌回、SC 與會員常見名詞"
    })
  });

  const SUBTITLE_STOPWORDS = new Set([
    "草",
    "余",
    "圧",
    "待って",
    "周年",
    "精華",
    "連動",
    "翻唱",
    "救命",
    "初見",
    "おつ",
    "待機",
    "雜談",
    "雑談"
  ]);

  function normalizeText(value) {
    return String(value || "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  }

  function formatTimecode(seconds) {
    const safe = Number.isFinite(Number(seconds)) && Number(seconds) >= 0 ? Math.floor(Number(seconds)) : 0;
    const hours = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    if (hours > 0) {
      return hours + ":" + String(mins).padStart(2, "0") + ":" + String(secs).padStart(2, "0");
    }
    return mins + ":" + String(secs).padStart(2, "0");
  }

  function buildViewerUrl(videoId, seconds) {
    const cleanId = String(videoId || "").trim();
    if (!cleanId) {
      return "/viewer/";
    }
    const safeSec = Number.isFinite(Number(seconds)) && Number(seconds) > 0 ? Math.floor(Number(seconds)) : 0;
    if (safeSec > 0) {
      return "/viewer/?v=" + encodeURIComponent(cleanId) + "&t=" + safeSec;
    }
    return "/viewer/?v=" + encodeURIComponent(cleanId);
  }

  function buildGlossaryTermUrl(termId) {
    const cleanId = String(termId || "").trim();
    if (!cleanId) {
      return "/glossary/";
    }
    return "/glossary/?term=" + encodeURIComponent(cleanId);
  }

  function buildGlossaryMemberUrl(memberKey) {
    const cleanKey = String(memberKey || "").trim();
    if (!cleanKey) {
      return "/glossary/";
    }
    return "/glossary/?member=" + encodeURIComponent(cleanKey);
  }

  function buildLearnLessonUrl(lessonId) {
    const cleanId = String(lessonId || "").trim();
    if (!cleanId) {
      return "/learn/";
    }
    return "/learn/?lesson=" + encodeURIComponent(cleanId);
  }

  function filterPublicTerms(terms, includeUnreviewed) {
    if (!Array.isArray(terms)) {
      return [];
    }
    if (includeUnreviewed === true) {
      return terms.slice();
    }
    return terms.filter(function (item) {
      return Boolean(item && item.reviewed === true);
    });
  }

  function filterTerms(terms, options) {
    const list = Array.isArray(terms) ? terms : [];
    const opts = options || {};
    const category = opts.category ? String(opts.category) : "all";
    const memberKey = opts.memberKey ? String(opts.memberKey) : "all";
    const query = normalizeText(opts.query || "");
    const memberMap = opts.memberMap || null;

    return list.filter(function (term) {
      if (!term) {
        return false;
      }
      if (opts.includeUnreviewed !== true && term.reviewed !== true) {
        return false;
      }
      if (category !== "all" && term.category !== category) {
        return false;
      }
      const mKeys = Array.isArray(term.member_keys) ? term.member_keys : [];
      if (memberKey === "general") {
        if (mKeys.length > 0) {
          return false;
        }
      } else if (memberKey !== "all") {
        if (mKeys.indexOf(memberKey) === -1) {
          return false;
        }
      }
      if (!query) {
        return true;
      }
      const cache = opts && opts.searchTextCache;
      if (cache && cache.has(term)) {
        return cache.get(term).indexOf(query) !== -1;
      }
      const memberTexts = [];
      if (memberMap && mKeys.length > 0) {
        for (let i = 0; i < mKeys.length; i += 1) {
          const info = memberMap.get ? memberMap.get(mKeys[i]) : memberMap[mKeys[i]];
          if (info) {
            memberTexts.push(info.name_zh || "", info.name_jp || "", info.nickname_zh || "", info.fan_name || "");
          }
        }
      }
      const haystack = normalizeText([
        term.term_id || "",
        term.term_ja || "",
        term.reading || "",
        Array.isArray(term.aliases) ? term.aliases.join(" ") : "",
        term.meaning_zh || "",
        term.origin_zh || "",
        memberTexts.join(" ")
      ].join(" "));
      if (cache) {
        cache.set(term, haystack);
      }
      return haystack.indexOf(query) !== -1;
    });
  }

  function findTermById(terms, termId, includeUnreviewed) {
    const cleanId = String(termId || "").trim();
    if (!cleanId || !Array.isArray(terms)) {
      return null;
    }
    const pool = filterPublicTerms(terms, includeUnreviewed);
    for (let i = 0; i < pool.length; i += 1) {
      if (pool[i] && pool[i].term_id === cleanId) {
        return pool[i];
      }
    }
    return null;
  }

  function findTermsForLesson(terms, lessonId) {
    const cleanId = String(lessonId || "").trim();
    if (!cleanId || !Array.isArray(terms)) {
      return [];
    }
    return filterPublicTerms(terms, false).filter(function (term) {
      return Array.isArray(term.learn_lesson_ids) && term.learn_lesson_ids.indexOf(cleanId) !== -1;
    });
  }

  function isAsciiWord(token) {
    return /^[a-z0-9_-]+$/i.test(token);
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function buildMatcherIndex(terms) {
    const publicTerms = filterPublicTerms(terms, false);
    const entries = [];
    const seen = new Set();

    for (let i = 0; i < publicTerms.length; i += 1) {
      const term = publicTerms[i];
      const candidates = [term.term_ja].concat(Array.isArray(term.aliases) ? term.aliases : []);
      for (let j = 0; j < candidates.length; j += 1) {
        const raw = String(candidates[j] || "").trim();
        if (!raw) {
          continue;
        }
        const norm = normalizeText(raw);
        if (!norm || norm.length < 2) {
          continue;
        }
        if (SUBTITLE_STOPWORDS.has(raw) || SUBTITLE_STOPWORDS.has(norm)) {
          continue;
        }
        const ascii = isAsciiWord(norm);
        if (ascii && norm.length < 3 && norm !== "sc" && norm !== "dd") {
          continue;
        }
        const dedupeKey = term.term_id + "::" + norm;
        if (seen.has(dedupeKey)) {
          continue;
        }
        seen.add(dedupeKey);
        entries.push({
          needle: norm,
          length: norm.length,
          ascii: ascii,
          regex: ascii ? new RegExp("(^|[^a-z0-9])" + escapeRegExp(norm) + "(?=$|[^a-z0-9])", "i") : null,
          term: term
        });
      }
    }

    entries.sort(function (a, b) {
      return b.length - a.length;
    });

    return entries;
  }

  function matchSubtitleText(text, matcherIndex, maxHints) {
    const norm = normalizeText(text);
    if (!norm || !Array.isArray(matcherIndex) || matcherIndex.length === 0) {
      return [];
    }
    const limit = Number.isFinite(maxHints) && maxHints > 0 ? Math.floor(maxHints) : 3;
    const matched = [];
    const matchedIds = new Set();

    for (let i = 0; i < matcherIndex.length; i += 1) {
      const entry = matcherIndex[i];
      if (matchedIds.has(entry.term.term_id)) {
        continue;
      }
      const hit = entry.ascii ? entry.regex.test(norm) : norm.indexOf(entry.needle) !== -1;
      if (hit) {
        matchedIds.add(entry.term.term_id);
        matched.push(entry.term);
        if (matched.length >= limit) {
          break;
        }
      }
    }

    return matched;
  }

  return {
    CATEGORY_META: CATEGORY_META,
    normalizeText: normalizeText,
    formatTimecode: formatTimecode,
    buildViewerUrl: buildViewerUrl,
    buildGlossaryTermUrl: buildGlossaryTermUrl,
    buildGlossaryMemberUrl: buildGlossaryMemberUrl,
    buildLearnLessonUrl: buildLearnLessonUrl,
    filterPublicTerms: filterPublicTerms,
    filterTerms: filterTerms,
    findTermById: findTermById,
    findTermsForLesson: findTermsForLesson,
    buildMatcherIndex: buildMatcherIndex,
    matchSubtitleText: matchSubtitleText
  };
});
