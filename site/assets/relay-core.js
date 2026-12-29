(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.HoloViewerRelayCore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const RELAY_MAX_LEGS = 40;
  const MIN_GAP_MS = 10 * 60 * 1000;
  const MAX_GAP_MS = 45 * 60 * 1000;
  const EARLY_LIVE_TOLERANCE_MS = 60 * 1000;
  const OVERDUE_UPCOMING_MS = 15 * 60 * 1000;
  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

  const YOUTUBE_HOSTS = new Set([
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
    "youtu.be",
    "www.youtu.be",
  ]);

  const REACTION_EXCLUSION_PATTERNS = [
    "リレー聞いて",
    "リレーを聞いて",
    "リレー聴いて",
    "リレーを聴いて",
    "リレー同時視聴",
    "リレー見る",
    "リレーを見る",
    "リレー視聴",
    "リレー鑑賞",
    "リレー見ながら",
    "リレー聞きながら",
    "リレー聴きながら",
    "relay watchalong",
    "watching relay",
  ];

  const UNARCHIVED_PATTERNS = Object.freeze([
    "unarchived",
    "no archive",
    "no-archive",
    "アーカイブなし",
    "アーカイブ無し",
    "ノーアーカイブ",
    "不存檔",
    "無存檔",
    "不會留檔",
    "沒有存檔",
  ]);

  const MEMBERS_ONLY_PATTERNS = Object.freeze([
    "メン限",
    "メンバー限定",
    "メンバーシップ",
    "members only",
    "member only",
    "members-only",
    "membership",
    "會員限定",
    "會限",
  ]);

  const CONTENT_TYPE_PATTERNS = Object.freeze({
    singing: Object.freeze(["歌枠", "karaoke", "singing", "歌回", "唱歌"]),
    watchalong: Object.freeze(["同時視聴", "watchalong", "watch along", "同時視聽"]),
    asmr: Object.freeze(["asmr"]),
    chat: Object.freeze(["雑談", "zatsudan", "free talk", "雜談"]),
    celebration: Object.freeze(["誕生日", "記念", "周年", "anniversary", "birthday", "慶祝"]),
  });

  const UNEMBEDDABLE_PATTERNS = [
    "メン限",
    "メンバー限定",
    "members only",
    "member only",
    "members-only",
    "unarchived",
    "アーカイブなし",
    "アーカイブ無し",
    "ノーアーカイブ",
  ];

  const TAIPEI_DAY_FMT = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  const TAIPEI_TIME_FMT = new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  function extractVideoId(raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (VIDEO_ID_RE.test(s)) return s;
    try {
      const u = new URL(s);
      const host = u.hostname.toLowerCase();
      if (YOUTUBE_HOSTS.has(host)) {
        const segs = u.pathname.split("/").filter(Boolean);
        let cand = "";
        if (host.includes("youtu.be")) {
          cand = segs[0] || "";
        } else if (u.pathname === "/watch") {
          cand = u.searchParams.get("v") || "";
        } else if (segs.length >= 2 && ["live", "embed", "shorts", "v"].includes(segs[0])) {
          cand = segs[1] || "";
        }
        if (VIDEO_ID_RE.test(cand)) return cand;
      }
    } catch {
      // ignore invalid URL
    }
    return "";
  }

  function extractYoutubeIdsFromText(raw) {
    const text = String(raw || "").trim();
    if (!text) return [];
    const out = [];
    const pushUnique = (id) => {
      if (VIDEO_ID_RE.test(id) && !out.includes(id)) out.push(id);
    };
    const direct = extractVideoId(text);
    if (direct) {
      pushUnique(direct);
      return out;
    }
    const urlMatches = text.match(/https?:\/\/[^\s"'<>]+/gi) || [];
    for (const rawUrl of urlMatches) {
      const cleaned = rawUrl.replace(/[),.!?，。！？】」』)\]]+$/u, "");
      const ytId = extractVideoId(cleaned);
      if (ytId) {
        pushUnique(ytId);
        continue;
      }
      try {
        const parsed = new URL(cleaned);
        if (
          (parsed.hostname === "holodocchi.com" ||
            parsed.hostname === "www.holodocchi.com" ||
            parsed.hostname === "localhost" ||
            parsed.hostname === "127.0.0.1") &&
          parsed.pathname.startsWith("/viewer")
        ) {
          const relayIds = parseRelayParam(parsed.searchParams.getAll("relay"));
          if (relayIds.length) {
            relayIds.forEach(pushUnique);
            continue;
          }
          for (const k of ["stream", "v"]) {
            for (const val of parsed.searchParams.getAll(k)) {
              const id = extractVideoId(val);
              if (id) pushUnique(id);
            }
          }
          for (const val of parsed.searchParams.getAll("streams")) {
            for (const part of String(val || "").split(",")) {
              const id = extractVideoId(part);
              if (id) pushUnique(id);
            }
          }
        }
      } catch {
        // ignore non-URL token
      }
    }
    return out;
  }

  function parseRelayParam(rawValues, maxLegs = RELAY_MAX_LEGS) {
    const list = Array.isArray(rawValues) ? rawValues : [rawValues];
    const seen = new Set();
    const result = [];
    const cap = Math.max(1, Math.min(RELAY_MAX_LEGS, Number(maxLegs) || RELAY_MAX_LEGS));
    for (const entry of list) {
      for (const token of String(entry || "").split(",")) {
        const id = extractVideoId(token);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        result.push(id);
        if (result.length >= cap) return result;
      }
    }
    return result;
  }

  function buildRelayViewerUrl(videoIds, options = {}) {
    const ids = parseRelayParam(videoIds);
    if (!ids.length) return "";
    const ptt = options.pttMode || "video";
    const q = new URLSearchParams();
    q.set("relay", ids.join(","));
    if (options.currentVideoId && ids.includes(options.currentVideoId) && options.currentVideoId !== ids[0]) {
      q.set("stream", options.currentVideoId);
    }
    if (ptt) q.set("ptt", ptt);
    return "/viewer/?" + q.toString().replace(/%2C/gi, ",");
  }

  function normalizeTitle(title) {
    return String(title || "").normalize("NFKC").toLowerCase();
  }

  function isRelayReactionExcluded(title) {
    const norm = normalizeTitle(title);
    if (!norm) return false;
    return REACTION_EXCLUSION_PATTERNS.some((pat) => norm.includes(pat));
  }

  function isPotentiallyUnembeddable(item) {
    const norm = normalizeTitle(
      `${item?.title || ""} ${item?.source_label || ""}`
    );
    if (!norm) return false;
    return UNEMBEDDABLE_PATTERNS.some((pat) => norm.includes(pat));
  }

  function isUnarchived(item) {
    const raw =
      typeof item === "string"
        ? item
        : `${item?.title || ""} ${item?.source_label || ""}`;
    const norm = normalizeTitle(raw);
    if (!norm) return false;
    return UNARCHIVED_PATTERNS.some((pat) => norm.includes(pat));
  }

  function isMembersOnly(item) {
    const raw =
      typeof item === "string"
        ? item
        : `${item?.title || ""} ${item?.source_label || ""}`;
    const norm = normalizeTitle(raw);
    if (!norm) return false;
    return MEMBERS_ONLY_PATTERNS.some((pat) => norm.includes(pat));
  }

  function classifyContentTypes(item) {
    const rawTitle = typeof item === "string" ? item : String(item?.title || "");
    const norm = normalizeTitle(rawTitle);
    const matched = [];
    if (norm) {
      for (const [typeKey, keywords] of Object.entries(CONTENT_TYPE_PATTERNS)) {
        if (keywords.some((kw) => norm.includes(kw))) {
          matched.push(typeKey);
        }
      }
    }
    if (isUnarchived(item)) {
      matched.push("unarchived");
    }
    return matched;
  }

  function matchesContentType(item, contentFilter) {
    const filterKey = String(contentFilter || "all").toLowerCase();
    if (!filterKey || filterKey === "all") return true;
    return classifyContentTypes(item).includes(filterKey);
  }

  function taipeiDayFromMs(ms) {
    if (!Number.isFinite(ms)) return "";
    try {
      const parts = TAIPEI_DAY_FMT.formatToParts(new Date(ms));
      const map = {};
      for (const p of parts) {
        if (p.type !== "literal") map[p.type] = p.value;
      }
      return `${map.year}-${map.month}-${map.day}`;
    } catch {
      return "";
    }
  }

  function formatTaipeiTime(rawOrMs) {
    const ms = typeof rawOrMs === "number" ? rawOrMs : Date.parse(String(rawOrMs || ""));
    if (!Number.isFinite(ms)) return "";
    try {
      return TAIPEI_TIME_FMT.format(new Date(ms));
    } catch {
      return "";
    }
  }

  function streamStartMs(item) {
    for (const key of ["start_at", "scheduled_start", "actual_start"]) {
      const raw = String(item?.[key] || "").trim();
      if (!raw) continue;
      const ms = Date.parse(raw);
      if (Number.isFinite(ms)) return ms;
    }
    return null;
  }

  function extractRelayCandidatesKeys(item, startMs) {
    const rawTitle = String(item?.title || "");
    const norm = normalizeTitle(rawTitle);
    if (!norm || isRelayReactionExcluded(rawTitle)) return [];

    const keys = [];
    const tagRegex = /[#＃]([^\s#＃【】「」『』\[\]()（）<>≪≫、。!！?？/／]+)/gu;
    let match;
    while ((match = tagRegex.exec(rawTitle)) !== null) {
      const rawTagBody = match[1];
      const normBody = normalizeTitle(rawTagBody);
      if (normBody.includes("リレー") || normBody.includes("relay")) {
        keys.push({
          kind: "hashtag",
          key: "tag:#" + normBody,
          label: "#" + rawTagBody.normalize("NFKC"),
        });
      }
    }
    if (keys.length > 0) return keys;

    const day = taipeiDayFromMs(startMs);
    if (!day) return [];
    if (norm.includes("歌枠リレー")) {
      keys.push({ kind: "keyword", key: `kw:歌枠リレー:${day}`, label: "歌枠リレー" });
    } else if (norm.includes("リレー配信")) {
      keys.push({ kind: "keyword", key: `kw:リレー配信:${day}`, label: "リレー配信" });
    } else if (/(?:^|[^a-z0-9])relay(?:$|[^a-z0-9])/i.test(norm)) {
      keys.push({ kind: "keyword", key: `kw:relay:${day}`, label: "Relay 接力直播" });
    }
    return keys;
  }

  function normalizeLifecycle(raw) {
    const s = String(raw || "unknown").toLowerCase();
    if (s === "live") return "live";
    if (s === "upcoming" || s === "waiting") return "upcoming";
    if (s === "ended") return "ended";
    if (s === "stale") return "stale";
    return "unknown";
  }

  function splitIntoRelayChains(sortedItems) {
    if (sortedItems.length < 2) return [];
    const chains = [];
    let current = [sortedItems[0]];
    for (let i = 1; i < sortedItems.length; i += 1) {
      const prev = sortedItems[i - 1];
      const next = sortedItems[i];
      const gap = next.startMs - prev.startMs;
      if (gap >= MIN_GAP_MS && gap <= MAX_GAP_MS) {
        current.push(next);
      } else {
        if (current.length >= 2) chains.push(current);
        current = [next];
      }
    }
    if (current.length >= 2) chains.push(current);
    return chains;
  }

  function detectRelays(streams, options = {}) {
    if (!Array.isArray(streams) || streams.length < 2) return [];
    const groupFilter = String(options.groupFilter || "all").toLowerCase();
    const groups = new Map();

    for (const item of streams) {
      const videoId = extractVideoId(item?.video_id);
      if (!videoId) continue;
      if (
        groupFilter &&
        groupFilter !== "all" &&
        String(item?.group || item?.channel_group || "other").toLowerCase() !== groupFilter
      ) {
        continue;
      }
      const startMs = streamStartMs(item);
      if (!Number.isFinite(startMs)) continue;
      if (item?.stale === true && normalizeLifecycle(item?.lifecycle_state) === "live") continue;

      const candidateKeys = extractRelayCandidatesKeys(item, startMs);
      if (!candidateKeys.length) continue;

      const entry = {
        videoId,
        title: String(item?.title || videoId),
        channelId: String(item?.channel_id || ""),
        channelName: String(item?.channel_title || item?.channel_name || videoId),
        group: String(item?.group || item?.channel_group || "other").toLowerCase(),
        avatarUrl: String(item?.avatar_url || ""),
        memberAccent: String(item?.member_accent || ""),
        memberAccentDual: Array.isArray(item?.member_accent_dual) ? item.member_accent_dual : [],
        supportMode: String(item?.support_mode || ""),
        lifecycleState: normalizeLifecycle(item?.lifecycle_state),
        startAt: String(item?.start_at || item?.scheduled_start || item?.actual_start || ""),
        startMs,
        unembeddableHint: isPotentiallyUnembeddable(item),
        raw: item,
      };

      for (const gk of candidateKeys) {
        if (!groups.has(gk.key)) {
          groups.set(gk.key, { key: gk.key, kind: gk.kind, label: gk.label, items: [] });
        }
        groups.get(gk.key).items.push(entry);
      }
    }

    const relays = [];
    const usedVideoSetKeys = new Set();

    for (const grp of groups.values()) {
      const byChannel = new Map();
      const noChannel = [];
      const seenVid = new Set();
      for (const it of grp.items) {
        if (seenVid.has(it.videoId)) continue;
        seenVid.add(it.videoId);
        if (!it.channelId) {
          noChannel.push(it);
          continue;
        }
        const prev = byChannel.get(it.channelId);
        if (!prev || it.startMs < prev.startMs) {
          byChannel.set(it.channelId, it);
        }
      }
      const deduped = [...byChannel.values(), ...noChannel].sort(
        (a, b) => a.startMs - b.startMs || a.videoId.localeCompare(b.videoId)
      );
      const chains = splitIntoRelayChains(deduped);
      for (const chain of chains) {
        const legs = chain.slice(0, RELAY_MAX_LEGS);
        if (legs.length < 2) continue;
        const sig = legs.map((l) => l.videoId).join(",");
        if (usedVideoSetKeys.has(sig)) continue;
        usedVideoSetKeys.add(sig);

        const allEnded = legs.every((l) => l.lifecycleState === "ended");
        let liveIndex = -1;
        for (let i = 0; i < legs.length; i += 1) {
          if (legs[i].lifecycleState === "live") liveIndex = i;
        }
        const firstUpcomingIndex = legs.findIndex((l) => l.lifecycleState === "upcoming");
        const endedCount = legs.filter((l) => l.lifecycleState === "ended").length;

        let statusText = "";
        if (allEnded) {
          statusText = `全 ${legs.length} 棒已結束・可依序補檔`;
        } else if (liveIndex >= 0) {
          statusText = `目前第 ${liveIndex + 1} / ${legs.length} 棒直播中：${legs[liveIndex].channelName}`;
        } else if (endedCount > 0 && firstUpcomingIndex >= 0) {
          statusText = `下一棒第 ${firstUpcomingIndex + 1} 棒（${formatTaipeiTime(legs[firstUpcomingIndex].startMs)}）：${legs[firstUpcomingIndex].channelName}`;
        } else if (firstUpcomingIndex === 0) {
          statusText = `預計 ${formatTaipeiTime(legs[0].startMs)} 開跑・共 ${legs.length} 棒`;
        } else {
          statusText = `共 ${legs.length} 棒`;
        }

        relays.push({
          id: `${grp.key}:${legs[0].videoId}`,
          key: grp.key,
          kind: grp.kind,
          label: grp.label,
          legs,
          legCount: legs.length,
          firstStartMs: legs[0].startMs,
          firstStartTimeLabel: formatTaipeiTime(legs[0].startMs),
          allEnded,
          liveIndex,
          firstUpcomingIndex,
          statusText,
          viewerUrl: buildRelayViewerUrl(legs.map((l) => l.videoId)),
        });
      }
    }

    relays.sort((a, b) => {
      const aLive = a.liveIndex >= 0 ? 0 : a.allEnded ? 2 : 1;
      const bLive = b.liveIndex >= 0 ? 0 : b.allEnded ? 2 : 1;
      if (aLive !== bLive) return aLive - bLive;
      return a.firstStartMs - b.firstStartMs;
    });

    const contentFilter = String(options.contentFilter || "all").toLowerCase();
    if (contentFilter && contentFilter !== "all") {
      return relays.filter((r) =>
        r.legs.some((leg) => matchesContentType(leg.raw || leg, contentFilter))
      );
    }

    return relays;
  }

  function resolveInitialRelayIndex(relayIds, catalogById, explicitStreamId = "") {
    if (!Array.isArray(relayIds) || !relayIds.length) return 0;
    if (explicitStreamId && relayIds.includes(explicitStreamId)) {
      return relayIds.indexOf(explicitStreamId);
    }
    if (!(catalogById instanceof Map) || catalogById.size === 0) {
      return 0;
    }
    const states = relayIds.map((id) => normalizeLifecycle(catalogById.get(id)?.lifecycle_state));
    const hasAnyKnown = states.some((s) => s !== "unknown");
    if (!hasAnyKnown) return 0;
    const allEnded = states.every((s) => s === "ended" || s === "unknown") && states.some((s) => s === "ended") && !states.some((s) => s === "live" || s === "upcoming");
    if (allEnded) return 0;
    let latestLive = -1;
    for (let i = 0; i < states.length; i += 1) {
      if (states[i] === "live") latestLive = i;
    }
    if (latestLive >= 0) return latestLive;
    const firstUpcoming = states.findIndex((s) => s === "upcoming");
    if (firstUpcoming >= 0) return firstUpcoming;
    return 0;
  }

  function isVodCatchupMode(relayIds, catalogById) {
    if (!Array.isArray(relayIds) || !relayIds.length) return false;
    if (!(catalogById instanceof Map) || catalogById.size === 0) return true;
    let hasLiveOrUpcoming = false;
    for (const id of relayIds) {
      const row = catalogById.get(id);
      if (!row) continue;
      const st = normalizeLifecycle(row.lifecycle_state);
      if (st === "live" || st === "upcoming") {
        hasLiveOrUpcoming = true;
        break;
      }
    }
    return !hasLiveOrUpcoming;
  }

  function evaluateAutoSwitch({
    currentIndex,
    relayIds,
    catalogById,
    playerEnded = false,
    nextWasUpcoming = false,
    pausedByUser = false,
    vodMode = false,
    nowMs = Date.now(),
  }) {
    if (!Array.isArray(relayIds) || currentIndex < 0 || currentIndex >= relayIds.length) {
      return { action: "none" };
    }
    const isLast = currentIndex >= relayIds.length - 1;
    const currentId = relayIds[currentIndex];
    const currentRow = catalogById instanceof Map ? catalogById.get(currentId) : null;
    const currentCatalogEnded = normalizeLifecycle(currentRow?.lifecycle_state) === "ended";

    if (isLast) {
      if (playerEnded || (!vodMode && currentCatalogEnded)) {
        return { action: "finished" };
      }
      return { action: "none" };
    }

    const nextIndex = currentIndex + 1;
    const nextId = relayIds[nextIndex];
    const nextRow = catalogById instanceof Map ? catalogById.get(nextId) : null;
    const nextState = normalizeLifecycle(nextRow?.lifecycle_state);
    const nextStartMs = streamStartMs(nextRow);

    if (vodMode) {
      if (playerEnded) {
        return { action: "immediate_next", nextIndex, reason: "vod_ended" };
      }
      return { action: "none" };
    }

    if (pausedByUser) {
      return { action: "paused", nextIndex };
    }

    if (nextState === "upcoming") {
      if (Number.isFinite(nextStartMs) && nowMs - nextStartMs >= OVERDUE_UPCOMING_MS) {
        return { action: "next_overdue", nextIndex };
      }
      if (playerEnded || currentCatalogEnded) {
        return { action: "waiting_next", nextIndex };
      }
      return { action: "none" };
    }

    if (playerEnded) {
      return { action: "countdown", nextIndex, reason: "player_ended" };
    }
    if (currentCatalogEnded && (nextState === "live" || nextState === "ended" || nextState === "unknown")) {
      return { action: "countdown", nextIndex, reason: "catalog_ended" };
    }
    if (
      nextState === "live" &&
      (nextWasUpcoming || !currentRow || normalizeLifecycle(currentRow?.lifecycle_state) === "live") &&
      (!Number.isFinite(nextStartMs) || nowMs >= nextStartMs - EARLY_LIVE_TOLERANCE_MS)
    ) {
      if (nextWasUpcoming || (Number.isFinite(nextStartMs) && nowMs >= nextStartMs - EARLY_LIVE_TOLERANCE_MS)) {
        return { action: "countdown", nextIndex, reason: "next_live" };
      }
    }

    return { action: "none" };
  }

  return {
    RELAY_MAX_LEGS,
    MIN_GAP_MS,
    MAX_GAP_MS,
    EARLY_LIVE_TOLERANCE_MS,
    OVERDUE_UPCOMING_MS,
    extractVideoId,
    extractYoutubeIdsFromText,
    parseRelayParam,
    buildRelayViewerUrl,
    normalizeTitle,
    UNARCHIVED_PATTERNS,
    MEMBERS_ONLY_PATTERNS,
    CONTENT_TYPE_PATTERNS,
    isRelayReactionExcluded,
    isPotentiallyUnembeddable,
    isUnarchived,
    isMembersOnly,
    classifyContentTypes,
    matchesContentType,
    taipeiDayFromMs,
    formatTaipeiTime,
    streamStartMs,
    detectRelays,
    resolveInitialRelayIndex,
    isVodCatchupMode,
    evaluateAutoSwitch,
  };
});
