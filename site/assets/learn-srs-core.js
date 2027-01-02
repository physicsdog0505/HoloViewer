(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.HoloLearnSrsCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const STORAGE_KEYS = Object.freeze({
    SRS: "holodocchi.learn.srs.v1",
    MISTAKES: "holodocchi.learn.mistakes.v1",
    DAILY: "holodocchi.learn.daily.v1"
  });

  const MINUTE_MS = 60 * 1000;
  const DAY_MS = 24 * 60 * 60 * 1000;
  const GOOD_INTERVAL_DAYS = [3, 7, 14, 30];

  function toTodayKey(nowMs) {
    const d = Number.isFinite(nowMs) ? new Date(nowMs) : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function computeNextReview(prevEntry, rating, nowMs) {
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const prev = prevEntry && typeof prevEntry === "object" ? prevEntry : {};
    const prevReps = Number.isFinite(prev.reps) && prev.reps > 0 ? Math.floor(prev.reps) : 0;
    const prevLapses = Number.isFinite(prev.lapses) && prev.lapses > 0 ? Math.floor(prev.lapses) : 0;

    if (rating === "again") {
      const intervalMs = 10 * MINUTE_MS;
      return {
        reps: 0,
        lapses: prevLapses + 1,
        intervalMs: intervalMs,
        dueAt: now + intervalMs,
        status: "learning",
        lastReviewedAt: now,
        lastRating: "again"
      };
    }

    if (rating === "hard") {
      const intervalMs = 1 * DAY_MS;
      return {
        reps: Math.max(1, prevReps),
        lapses: prevLapses,
        intervalMs: intervalMs,
        dueAt: now + intervalMs,
        status: "review",
        lastReviewedAt: now,
        lastRating: "hard"
      };
    }

    const dayIndex = Math.min(prevReps, GOOD_INTERVAL_DAYS.length - 1);
    const intervalMs = GOOD_INTERVAL_DAYS[dayIndex] * DAY_MS;
    const nextReps = prevReps + 1;
    return {
      reps: nextReps,
      lapses: prevLapses,
      intervalMs: intervalMs,
      dueAt: now + intervalMs,
      status: nextReps >= 2 ? "mastered" : "review",
      lastReviewedAt: now,
      lastRating: "good"
    };
  }

  function hasInSet(mistakeSet, id) {
    if (!mistakeSet || !id) {
      return false;
    }
    if (typeof mistakeSet.has === "function") {
      return mistakeSet.has(id);
    }
    if (Array.isArray(mistakeSet)) {
      return mistakeSet.indexOf(id) !== -1;
    }
    if (typeof mistakeSet === "object") {
      return Boolean(mistakeSet[id]);
    }
    return false;
  }

  function cardMatchesDeck(card, deck) {
    if (!deck || deck === "all") {
      return true;
    }
    const target = String(deck).toLowerCase();
    const cardDeck = String(card.deck || "").toLowerCase();
    const cardLevel = String(card.level || "").toLowerCase();
    const cardCategory = String(card.category || "").toLowerCase();
    const cardUnit = String(card.unit_id || card.unit || "").toLowerCase();
    const cardUnits = Array.isArray(card.units)
      ? card.units.map(function (u) { return String(u).toLowerCase(); })
      : [];

    if (target.indexOf("unit-") === 0) {
      return cardUnit === target || cardDeck === target || cardUnits.indexOf(target) !== -1;
    }
    return (
      cardDeck === target ||
      cardLevel === target ||
      cardCategory === target ||
      cardUnit === target
    );
  }

  function cardMatchesQuery(card, query) {
    if (!query) {
      return true;
    }
    const q = String(query).trim().toLowerCase();
    if (!q) {
      return true;
    }
    const streamEx = card.stream_example || {};
    const dailyEx = card.daily_example || {};
    const haystack = [
      card.ja || card.word || "",
      card.reading || card.kana || "",
      card.zh || card.meaning || "",
      card.pos || "",
      card.note || "",
      card.deck || "",
      card.unit_id || card.unit || "",
      card.unit_title || "",
      streamEx.ja || "",
      streamEx.zh || "",
      dailyEx.ja || "",
      dailyEx.zh || ""
    ].join(" ").toLowerCase();
    return haystack.indexOf(q) !== -1;
  }

  function selectStudyQueue(cards, srsMap, mistakeSet, filter, nowMs) {
    if (!Array.isArray(cards) || cards.length === 0) {
      return [];
    }
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const map = srsMap && typeof srsMap === "object" ? srsMap : {};
    const opts = typeof filter === "string" ? { deck: filter } : (filter && typeof filter === "object" ? filter : {});
    const deck = opts.deck ? String(opts.deck) : "all";
    const unit = opts.unit ? String(opts.unit) : "all";
    const query = opts.query ? String(opts.query) : "";

    const filtered = [];
    for (let i = 0; i < cards.length; i += 1) {
      const card = cards[i];
      if (!card || !card.id) {
        continue;
      }
      const entry = map[card.id] || null;
      const isMistake = hasInSet(mistakeSet, card.id);
      const isDue = Boolean(entry && Number.isFinite(entry.dueAt) && entry.dueAt <= now);

      if (deck === "due") {
        if (!isMistake && !isDue) {
          continue;
        }
      } else if (deck === "mistakes") {
        if (!isMistake) {
          continue;
        }
      } else if (!cardMatchesDeck(card, deck)) {
        continue;
      }

      if (unit && unit !== "all" && !cardMatchesDeck(card, unit)) {
        continue;
      }

      if (!cardMatchesQuery(card, query)) {
        continue;
      }

      let tier = 1;
      let sortDue = Infinity;
      if (isMistake || isDue) {
        tier = 0;
        sortDue = entry && Number.isFinite(entry.dueAt) ? entry.dueAt : 0;
      } else if (entry) {
        tier = 2;
        sortDue = Number.isFinite(entry.dueAt) ? entry.dueAt : Infinity;
      } else {
        tier = 1;
        sortDue = i;
      }

      filtered.push({
        card: card,
        tier: tier,
        sortDue: sortDue,
        originalIndex: i
      });
    }

    filtered.sort(function (a, b) {
      if (a.tier !== b.tier) {
        return a.tier - b.tier;
      }
      if (a.sortDue !== b.sortDue) {
        return a.sortDue - b.sortDue;
      }
      return a.originalIndex - b.originalIndex;
    });

    return filtered.map(function (item) {
      return item.card;
    });
  }

  function getDailyStats(dailyState, todayKey) {
    const key = todayKey || toTodayKey();
    const raw = dailyState && typeof dailyState === "object" && dailyState[key] && typeof dailyState[key] === "object"
      ? dailyState[key]
      : {};
    const flashcards = Number.isFinite(raw.flashcards) && raw.flashcards > 0 ? Math.floor(raw.flashcards) : 0;
    const listening = Number.isFinite(raw.listening) && raw.listening > 0 ? Math.floor(raw.listening) : 0;
    const correct = Number.isFinite(raw.correct) && raw.correct > 0 ? Math.floor(raw.correct) : 0;
    const accuracy = listening > 0 ? Math.round((Math.min(correct, listening) / listening) * 100) : 0;
    return {
      date: key,
      flashcards: flashcards,
      listening: listening,
      correct: correct,
      total: flashcards + listening,
      accuracy: accuracy
    };
  }

  function recordDailyReview(dailyState, todayKey, kind) {
    const key = todayKey || toTodayKey();
    const next = {};
    if (dailyState && typeof dailyState === "object") {
      const keys = Object.keys(dailyState);
      for (let i = 0; i < keys.length; i += 1) {
        const k = keys[i];
        const v = dailyState[k];
        if (v && typeof v === "object") {
          next[k] = {
            flashcards: Number.isFinite(v.flashcards) ? v.flashcards : 0,
            listening: Number.isFinite(v.listening) ? v.listening : 0,
            correct: Number.isFinite(v.correct) ? v.correct : 0
          };
        }
      }
    }
    if (!next[key]) {
      next[key] = { flashcards: 0, listening: 0, correct: 0 };
    }
    if (kind === "flashcard") {
      next[key].flashcards += 1;
    } else if (kind === "listening") {
      next[key].listening += 1;
    } else if (kind === "correct") {
      next[key].correct += 1;
    }
    return next;
  }

  function toHalfWidth(str) {
    return String(str).replace(/[\uFF01-\uFF5E]/g, function (ch) {
      return String.fromCharCode(ch.charCodeAt(0) - 0xFEE0);
    }).replace(/\u3000/g, " ");
  }

  function normalizeJapaneseAnswer(str) {
    if (str === null || str === undefined) {
      return "";
    }
    const half = toHalfWidth(String(str));
    return half
      .replace(/\s+/g, "")
      .replace(/[。！？、・「」『』（）()~～ー….,!?;:'"【】\[\]]+/g, "")
      .toLowerCase()
      .trim();
  }

  function checkClozeAnswer(userInput, target, acceptedReadings) {
    const normalizedInput = normalizeJapaneseAnswer(userInput);
    const normalizedTarget = normalizeJapaneseAnswer(target);
    if (!normalizedInput) {
      return {
        correct: false,
        normalizedInput: normalizedInput,
        normalizedTarget: normalizedTarget
      };
    }
    if (normalizedTarget && normalizedInput === normalizedTarget) {
      return {
        correct: true,
        normalizedInput: normalizedInput,
        normalizedTarget: normalizedTarget
      };
    }
    const extras = Array.isArray(acceptedReadings)
      ? acceptedReadings
      : (typeof acceptedReadings === "string" && acceptedReadings ? [acceptedReadings] : []);
    for (let i = 0; i < extras.length; i += 1) {
      const normExtra = normalizeJapaneseAnswer(extras[i]);
      if (normExtra && normalizedInput === normExtra) {
        return {
          correct: true,
          normalizedInput: normalizedInput,
          normalizedTarget: normalizedTarget
        };
      }
    }
    return {
      correct: false,
      normalizedInput: normalizedInput,
      normalizedTarget: normalizedTarget
    };
  }

  function hashSeed(seed) {
    const str = String(seed === undefined || seed === null ? "0" : seed);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h || 1;
  }

  function createRng(seed) {
    let state = hashSeed(seed);
    return function () {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildListeningChoices(drill, mode, seed) {
    if (!drill || typeof drill !== "object") {
      return [];
    }
    const isJa = mode === "ja";
    const correctText = String(
      isJa
        ? (drill.ja || drill.sentence || "")
        : (drill.zh || drill.meaning || drill.translation || "")
    ).trim();

    const rawDistractors = isJa
      ? (drill.distractors_ja || drill.ja_distractors || drill.choices_ja || [])
      : (drill.distractors_zh || drill.zh_distractors || drill.choices_zh || []);

    const seen = new Set();
    const choices = [];
    if (correctText) {
      seen.add(correctText);
      choices.push({ text: correctText, isCorrect: true });
    }

    if (Array.isArray(rawDistractors)) {
      for (let i = 0; i < rawDistractors.length && choices.length < 4; i += 1) {
        const text = String(rawDistractors[i] || "").trim();
        if (!text || seen.has(text)) {
          continue;
        }
        seen.add(text);
        choices.push({ text: text, isCorrect: false });
      }
    }

    const rng = createRng(seed !== undefined && seed !== null ? seed : ((drill.id || "") + ":" + (mode || "zh")));
    for (let i = choices.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = choices[i];
      choices[i] = choices[j];
      choices[j] = tmp;
    }
    return choices;
  }

  function readStorageJson(key, fallback) {
    try {
      if (typeof localStorage === "undefined") {
        return fallback;
      }
      const raw = localStorage.getItem(key);
      if (!raw) {
        return fallback;
      }
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeStorageJson(key, value) {
    try {
      if (typeof localStorage === "undefined") {
        return false;
      }
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  return {
    STORAGE_KEYS: STORAGE_KEYS,
    toTodayKey: toTodayKey,
    computeNextReview: computeNextReview,
    selectStudyQueue: selectStudyQueue,
    getDailyStats: getDailyStats,
    recordDailyReview: recordDailyReview,
    normalizeJapaneseAnswer: normalizeJapaneseAnswer,
    checkClozeAnswer: checkClozeAnswer,
    buildListeningChoices: buildListeningChoices,
    readStorageJson: readStorageJson,
    writeStorageJson: writeStorageJson
  };
});
