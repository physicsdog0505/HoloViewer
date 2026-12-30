/* Cloudflare Worker for HoloDocchi (holodocchi.com)
 * - Serves user auth / watch history / playlists / Sync Radio (/api/*, MusicRadioRoomDO).
 * - Serves AI Agent Discovery endpoints (/ai/v1/*, /llms*.txt, /robots.txt, /sitemap.xml)
 *   and markdown content-negotiation on / for AI agents.
 * - Dynamically injects Open Graph / Twitter Card / canonical metadata for:
 *     1. /viewer/?stream=... (with edge-cached YouTube oEmbed + subtitle + thumbnail lookup)
 *     2. /m/pl/{playlistId}, /m/radio/{roomId}, /m/{videoId}, /m/{videoId}/{sec}, /m/?member=...&q=...
 * - Returns clean JSON 404 for missing /music/v1/* assets.
 */

import { handleUserApiRoute } from "./user-auth-api.js";
import { fetchPublicPlaylistOgMeta } from "./music-playlists-api.js";
import { handleAiPlaylistsApiRoute } from "./ai-playlists-api.js";
import { handleAiPlayerApiRoute } from "./ai-player-api.js";
import { handleAiSearchOpsApi } from "./ai-search-ops-api.js";
import { fetchPublicRadioOgMeta, MusicRadioRoomDO } from "./music-radio-api.js";
import { handleTalentDigestApiRoute } from "./talent-digest-api.js";

export { MusicRadioRoomDO };

const CANONICAL_ORIGIN = "https://holodocchi.com";
const MAX_AI_QUERY_LEN = 120;

function stripConditionalHeaders(headers) {
  const clean = new Headers(headers);
  clean.delete("if-none-match");
  clean.delete("if-modified-since");
  return clean;
}

function canonicalOriginFor(url) {
  return url.hostname.endsWith(".workers.dev") ? CANONICAL_ORIGIN : url.origin;
}

const MUSIC_PLAYLIST_ROUTE_RE = /^\/m\/pl\/(pl_[A-Za-z0-9_-]{8,32})\/?$/;
const MUSIC_RADIO_ROUTE_RE = /^\/m\/radio\/(rm_[A-Za-z0-9_-]{8,32})\/?$/;
const MUSIC_ROUTE_RE = /^\/m\/([A-Za-z0-9_-]{11})(?:\/(\d+))?\/?$/;
const VIEWER_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const PUBLIC_API_BASE = "https://holoviewer-public-api.singlebagel.workers.dev";
const YOUTUBE_STATIC_BASE = "https://holoviewer-youtube-static-assets.singlebagel.workers.dev";
const VOD_SUBTITLE_BASE = "https://holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev";
const DAILY_DIGEST_BASE = "https://holoviewer-daily-digest-static-assets.singlebagel.workers.dev";
const SEARCH_ENGINE_BOT_RE = /\b(googlebot|bingbot|slurp|baiduspider|yandexbot|duckduckbot|sogou|applebot(?!-extended))\b/i;
const AI_AGENT_UA_RE = /\b(chatgpt-user|oai-searchbot|gptbot|claude-user|claudebot|claude-web|anthropic-ai|perplexity-user|perplexitybot|google-extended|gemini-deep-research|mistralai-user|deepseek|meta-externalagent|meta-externalfetcher|cohere-ai|youbot|duckassistbot|diffbot|firecrawl|jina|tavily|exa)\b/i;

export function isAiAgentOrMarkdownRequest(request) {
  const accept = String(request.headers.get("accept") || "").toLowerCase();
  if (accept.includes("text/markdown")) {
    return true;
  }
  const ua = String(request.headers.get("user-agent") || "");
  if (!ua || SEARCH_ENGINE_BOT_RE.test(ua)) {
    return false;
  }
  return AI_AGENT_UA_RE.test(ua);
}

function taipeiTodayYmd() {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  } catch {
    return new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  }
}

async function fetchUpstreamJson(targetUrl, timeoutMs = 4500) {
  const res = await fetch(targetUrl, {
    headers: { accept: "application/json", "user-agent": "HoloDocchi-AI-Summary/1" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return null;
  return res.json();
}

function jsonResponse(payload, maxAgeSec, sMaxAgeSec, isHead = false) {
  return new Response(isHead ? null : JSON.stringify(payload), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": `public, max-age=${maxAgeSec}, s-maxage=${sMaxAgeSec}`,
      "x-content-type-options": "nosniff",
      "access-control-allow-origin": "*",
    },
  });
}

async function withEdgeCache(request, url, ctx, ttlMaxAge, ttlSMaxAge, producer, cacheKeyUrl = null) {
  const isHead = request.method === "HEAD";
  const cache = typeof caches !== "undefined" && caches?.default ? caches.default : null;
  const cacheKey = new Request(cacheKeyUrl || `${url.origin}${url.pathname}`, { method: "GET" });
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      return isHead ? new Response(null, { status: hit.status, headers: hit.headers }) : hit;
    }
  }
  const payload = await producer();
  const isError = Boolean(payload && payload.status === "upstream_error");
  const fullRes = jsonResponse(payload, isError ? 0 : ttlMaxAge, isError ? 0 : ttlSMaxAge, false);
  if (cache && !isError) {
    const putPromise = cache.put(cacheKey, fullRes.clone());
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(putPromise);
    else await putPromise;
  }
  return isHead ? new Response(null, { status: fullRes.status, headers: fullRes.headers }) : fullRes;
}

function normQueryText(s) {
  return String(s || "").normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

function fnv1aBucket(str, mod = 16) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % mod;
}

async function resolveMemberChannel(memberQuery, url, env) {
  const q = normQueryText(memberQuery);
  if (!q) return null;
  if (/^UC[A-Za-z0-9_-]{22}$/.test(memberQuery.trim())) {
    return { channel_id: memberQuery.trim(), canonical_name: memberQuery.trim() };
  }
  const [aliasRes, musicMemRes] = await Promise.allSettled([
    env.ASSETS.fetch(new Request(new URL("/data/search/member-aliases.v1.json", url.origin)))
      .then((r) => (r.ok ? r.json() : null)),
    env.ASSETS.fetch(new Request(new URL("/music/v1/index/members.json", url.origin)))
      .then((r) => (r.ok ? r.json() : null)),
  ]);
  const aliasData = aliasRes.status === "fulfilled" ? aliasRes.value : null;
  const musicData = musicMemRes.status === "fulfilled" ? musicMemRes.value : null;

  // 1. Exact alias match in member-aliases.v1.json
  for (const m of Array.isArray(aliasData?.members) ? aliasData.members : []) {
    if (!m?.channel_id) continue;
    const names = [
      m.canonical_name,
      ...(Array.isArray(m.aliases) ? m.aliases.filter((a) => a && a.enabled !== false).map((a) => a.value) : []),
    ];
    if (names.some((n) => normQueryText(n) === q)) {
      return { channel_id: m.channel_id, canonical_name: m.canonical_name || memberQuery.trim() };
    }
  }
  // 2. Exact match in music/v1/index/members.json
  for (const m of Array.isArray(musicData?.members) ? musicData.members : []) {
    if (!m?.channel_id) continue;
    const names = [m.canonical_name, m.display_name, ...(Array.isArray(m.aliases) ? m.aliases : [])];
    if (names.some((n) => normQueryText(n) === q)) {
      return { channel_id: m.channel_id, canonical_name: m.canonical_name || m.display_name || memberQuery.trim() };
    }
  }
  // 3. Partial fallback
  for (const m of Array.isArray(aliasData?.members) ? aliasData.members : []) {
    if (!m?.channel_id) continue;
    const names = [
      m.canonical_name,
      ...(Array.isArray(m.aliases) ? m.aliases.filter((a) => a && a.enabled !== false).map((a) => a.value) : []),
    ];
    if (names.some((n) => normQueryText(n).includes(q))) {
      return { channel_id: m.channel_id, canonical_name: m.canonical_name || memberQuery.trim() };
    }
  }
  return null;
}

async function expandQueryTokens(q, url, env) {
  const rawTokens = normQueryText(q).split(/\s+/).filter(Boolean);
  if (!rawTokens.length) return [];
  let groups = [];
  try {
    const res = await env.ASSETS.fetch(
      new Request(new URL("/assets/search/history-content-aliases.v1.json", url.origin))
    );
    if (res.ok) {
      const payload = await res.json();
      groups = (Array.isArray(payload?.groups) ? payload.groups : [])
        .map((g) => (Array.isArray(g) ? g.map(normQueryText).filter(Boolean) : []))
        .filter((g) => g.length > 1);
    }
  } catch {
    groups = [];
  }
  const whole = rawTokens.join(" ");
  for (const grp of groups) {
    if (grp.includes(whole)) return [grp];
  }
  return rawTokens.map((tok) => {
    const set = new Set([tok]);
    for (const grp of groups) {
      if (grp.includes(tok)) grp.forEach((a) => set.add(a));
    }
    return [...set];
  });
}

function matchesAllTokenGroups(haystack, tokenGroups) {
  if (!tokenGroups.length) return true;
  const hay = normQueryText(haystack);
  if (!hay) return false;
  return tokenGroups.every((aliases) => aliases.some((a) => hay.includes(a)));
}

function stepMonthStr(ym, deltaMonths) {
  const m = String(ym || "").match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + deltaMonths, 1));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${mo}`;
}

async function handleAiFindCollab(request, url, env, ctx) {
  const origin = "https://holodocchi.com";
  const rawMember = String(url.searchParams.get("member") || "").trim().slice(0, MAX_AI_QUERY_LEN);
  const rawQ = String(url.searchParams.get("q") || "").trim().slice(0, MAX_AI_QUERY_LEN);
  const rawMonth = String(url.searchParams.get("month") || "").trim();
  const rawDay = String(url.searchParams.get("day") || "").trim();
  const dayFilter = /^\d{4}-\d{2}-\d{2}$/.test(rawDay) ? rawDay : "";
  const monthParam = /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : dayFilter ? dayFilter.slice(0, 7) : "";
  const limit = Math.max(1, Math.min(40, Number(url.searchParams.get("limit")) || 15));

  const nowTpe = new Date(Date.now() + 8 * 3600 * 1000);
  const currentYm = `${nowTpe.getUTCFullYear()}-${String(nowTpe.getUTCMonth() + 1).padStart(2, "0")}`;
  const monthsToScan = monthParam
    ? [monthParam]
    : [currentYm, stepMonthStr(currentYm, -1), stepMonthStr(currentYm, -2)].filter(Boolean);

  const normKey = `${url.origin}/ai/v1/find-collab.json?m=${encodeURIComponent(normQueryText(rawMember))}&q=${encodeURIComponent(normQueryText(rawQ))}&mo=${monthParam}&d=${dayFilter}&l=${limit}`;

  return withEdgeCache(request, url, ctx, 300, 600, async () => {
    const [resolvedMember, tokenGroups, monthPayloads] = await Promise.all([
      rawMember ? resolveMemberChannel(rawMember, url, env) : Promise.resolve(null),
      rawQ ? expandQueryTokens(rawQ, url, env) : Promise.resolve([]),
      Promise.all(
        monthsToScan.map(async (ym) => ({
          ym,
          data: await fetchUpstreamJson(`${DAILY_DIGEST_BASE}/data/daily-digest/months/${ym}.json`, 4500).catch(() => null),
        }))
      ),
    ]);

    const memberTokens = resolvedMember
      ? [resolvedMember.canonical_name, ...(resolvedMember.aliases || [])].map(normQueryText).filter(Boolean)
      : rawMember
        ? [normQueryText(rawMember)].filter(Boolean)
        : [];

    const scannedMonths = [];
    const results = [];

    for (const { ym, data } of monthPayloads) {
      if (!data || !data.days || typeof data.days !== "object") continue;
      scannedMonths.push(ym);
      const dayKeys = Object.keys(data.days).sort().reverse();
      for (const dayKey of dayKeys) {
        if (dayFilter && dayKey !== dayFilter) continue;
        const dayObj = data.days[dayKey];
        if (!dayObj || !Array.isArray(dayObj.stories)) continue;

        const streamById = new Map();
        for (const s of Array.isArray(dayObj.streams) ? dayObj.streams : []) {
          if (s && s.video_id) streamById.set(s.video_id, s);
        }

        for (const st of dayObj.stories) {
          const vids = Array.isArray(st?.video_ids)
            ? [...new Set(st.video_ids.map((x) => String(x || "").trim()).filter((x) => /^[A-Za-z0-9_-]{11}$/.test(x)))]
            : [];
          if (vids.length < 2) continue;

          const members = Array.isArray(st.member_names) ? st.member_names.map((x) => String(x || "").trim()).filter(Boolean) : [];
          const streamsMeta = vids.map((vid) => {
            const s = streamById.get(vid);
            return {
              video_id: vid,
              channel_name: s?.channel_name || "",
              channel_id: s?.channel_id || "",
              title: s?.title || "",
            };
          });

          if (memberTokens.length > 0) {
            const memberHay = normQueryText(
              [...members, ...streamsMeta.map((s) => s.channel_name), ...streamsMeta.map((s) => s.title)].join(" ")
            );
            const chMatch = resolvedMember?.channel_id && streamsMeta.some((s) => s.channel_id === resolvedMember.channel_id);
            const txtMatch = memberTokens.some((tok) => memberHay.includes(tok));
            if (!chMatch && !txtMatch) continue;
          }

          if (tokenGroups.length > 0) {
            const hay = [
              st.title || "",
              st.short_title || "",
              st.public_summary || "",
              st.editorial_summary || "",
              ...members,
              ...streamsMeta.map((s) => s.title),
            ].join(" ");
            if (!matchesAllTokenGroups(hay, tokenGroups)) continue;
          }

          const rawSummary = String(st.public_summary || st.editorial_summary || "").replace(/\*\*|[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
          results.push({
            day: dayKey,
            title: st.title || st.short_title || "",
            short_title: st.short_title || "",
            program_type: st.program_type || "collab",
            member_names: members,
            stream_count: vids.length,
            video_ids: vids,
            streams: streamsMeta.map(({ video_id, channel_name, title }) => ({ video_id, channel_name, title })),
            summary: rawSummary.slice(0, 180),
            viewer_url: `${origin}/viewer/?streams=${vids.join(",")}&day=${dayKey}`,
          });
          if (results.length >= limit) break;
        }
        if (results.length >= limit) break;
      }
      if (results.length >= limit) break;
    }

    const oldestScanned = monthsToScan[monthsToScan.length - 1];
    const prevYm = oldestScanned ? stepMonthStr(oldestScanned, -1) : null;
    const nextMonthUrl = prevYm
      ? `${origin}/ai/v1/find-collab.json?${new URLSearchParams({
          ...(rawMember ? { member: rawMember } : {}),
          ...(rawQ ? { q: rawQ } : {}),
          month: prevYm,
          limit: String(limit),
        }).toString()}`
      : null;

    return {
      schema_version: 1,
      status: results.length > 0 ? "ok" : "empty",
      query: {
        member: resolvedMember ? resolvedMember.canonical_name : rawMember || null,
        q: rawQ || null,
        month: monthParam || null,
        day: dayFilter || null,
      },
      scanned_months: scannedMonths,
      result_count: results.length,
      results,
      next_month_url: nextMonthUrl,
    };
  }, normKey);
}

async function handleAiFindVideo(request, url, env, ctx) {
  const origin = "https://holodocchi.com";
  const rawMember = String(url.searchParams.get("member") || "").trim().slice(0, MAX_AI_QUERY_LEN);
  const rawQ = String(url.searchParams.get("q") || "").trim().slice(0, MAX_AI_QUERY_LEN);
  const rawYear = String(url.searchParams.get("year") || "").trim();
  const rawFromYear = String(url.searchParams.get("from_year") || "").trim();
  const year = /^\d{4}$/.test(rawYear) ? rawYear : "";
  const fromYear = !year && /^\d{4}$/.test(rawFromYear) ? rawFromYear : "";
  const limit = Math.max(1, Math.min(20, Number(url.searchParams.get("limit")) || 15));

  if (!rawMember && !rawQ) {
    return jsonResponse(
      {
        schema_version: 1,
        status: "usage",
        usage: "請提供 member 或 q 參數，例如：/ai/v1/find-video.json?member=百鬼&q=96貓 APEX",
      },
      60,
      300,
      request.method === "HEAD"
    );
  }

  const normKey = `${url.origin}/ai/v1/find-video.json?m=${encodeURIComponent(normQueryText(rawMember))}&q=${encodeURIComponent(normQueryText(rawQ))}&y=${year}&fy=${fromYear}&l=${limit}`;
  return withEdgeCache(request, url, ctx, 300, 600, async () => {
    const [resolvedMember, tokenGroups, manifest] = await Promise.all([
      rawMember ? resolveMemberChannel(rawMember, url, env) : Promise.resolve(null),
      rawQ ? expandQueryTokens(rawQ, url, env) : Promise.resolve([]),
      fetchUpstreamJson(`${YOUTUBE_STATIC_BASE}/youtube/v1/manifest.json`, 4500).catch(() => null),
    ]);

    if (rawMember && !resolvedMember) {
      return {
        schema_version: 1,
        status: "member_not_found",
        query: { member: rawMember, q: rawQ, year: year || null, from_year: fromYear || null },
        results: [],
        note: "站內成員別名表查無此成員，請嘗試改用官方日文／英文名，或改用 q 關鍵字搜尋。",
      };
    }

    if (!manifest || !Array.isArray(manifest.search_indexes)) {
      return {
        schema_version: 1,
        status: "upstream_error",
        query: {
          member: resolvedMember ? resolvedMember.canonical_name : null,
          channel_id: resolvedMember ? resolvedMember.channel_id : null,
          q: rawQ || null,
          year: year || null,
          from_year: fromYear || null,
        },
        scanned_years: [],
        failed_years: [],
        available_years: [],
        has_more_years: false,
        next_year_url: null,
        result_count: 0,
        results: [],
        note: "無法取得歷史直播年度索引清單（暫時性上游錯誤），請勿判定為查無影片，請稍後重試。",
      };
    }

    const currentYear = Number(taipeiTodayYmd().slice(0, 4)) || 2026;
    const allSearchIndexes = manifest.search_indexes
      .filter((x) => x && /^\d{4}$/.test(String(x.year || "")) && typeof x.path === "string")
      .filter((x) => year ? true : Number(x.year) <= currentYear)
      .sort((a, b) => String(b.year).localeCompare(String(a.year)));
    const allYears = allSearchIndexes.map((x) => String(x.year));

    const WINDOW_SIZE = 3;
    let targetEntries;
    if (year) {
      targetEntries = allSearchIndexes.filter((x) => String(x.year) === year);
    } else if (fromYear) {
      targetEntries = allSearchIndexes.filter((x) => String(x.year) <= fromYear).slice(0, WINDOW_SIZE);
    } else {
      targetEntries = allSearchIndexes.slice(0, WINDOW_SIZE);
    }

    const scannedYears = [];
    const failedYears = [];
    const attemptedYears = [];
    const results = [];
    for (const entry of targetEntries) {
      const entryYear = String(entry.year);
      attemptedYears.push(entryYear);
      const idx = await fetchUpstreamJson(`${YOUTUBE_STATIC_BASE}/${entry.path.replace(/^\/+/, "")}`, 4500).catch(() => null);
      if (!idx || !Array.isArray(idx.documents)) {
        failedYears.push(entryYear);
        continue;
      }
      scannedYears.push(entryYear);
      const docs = idx.documents;
      for (let i = docs.length - 1; i >= 0; i--) {
        const doc = docs[i];
        if (!doc || !VIEWER_VIDEO_ID_RE.test(String(doc.video_id || ""))) continue;
        if (resolvedMember && String(doc.channel_id || "") !== resolvedMember.channel_id) continue;
        if (tokenGroups.length && !matchesAllTokenGroups(doc.title || "", tokenGroups)) continue;
        const month = /^\d{4}-\d{2}$/.test(String(doc.month || "")) ? String(doc.month) : "";
        const dayParam = month ? `&day=${month}-01` : "";
        results.push({
          video_id: doc.video_id,
          title: cleanOneLine(doc.title || "", 120),
          month: month || null,
          channel_id: doc.channel_id || null,
          viewer_url: `${origin}/viewer/?stream=${doc.video_id}${dayParam}`,
        });
        if (results.length >= limit) break;
      }
      if (results.length >= limit) break;
    }

    const oldestAttempted = attemptedYears.length ? attemptedYears[attemptedYears.length - 1] : null;
    const olderYears = oldestAttempted ? allYears.filter((y) => y < oldestAttempted) : [];
    const hasMoreYears = olderYears.length > 0;
    const nextFromYear = hasMoreYears ? olderYears[0] : null;
    const nextUrl = nextFromYear
      ? `${origin}/ai/v1/find-video.json?${new URLSearchParams({
          ...(rawMember ? { member: rawMember } : {}),
          ...(rawQ ? { q: rawQ } : {}),
          from_year: nextFromYear,
        }).toString()}`
      : null;

    const status = results.length
      ? "ok"
      : failedYears.length
        ? "upstream_error"
        : hasMoreYears
          ? "partial_not_found"
          : "not_found";

    return {
      schema_version: 1,
      status,
      query: {
        member: resolvedMember ? resolvedMember.canonical_name : null,
        channel_id: resolvedMember ? resolvedMember.channel_id : null,
        q: rawQ || null,
        year: year || null,
        from_year: fromYear || null,
      },
      scanned_years: scannedYears,
      failed_years: failedYears,
      available_years: allYears,
      has_more_years: hasMoreYears,
      next_year_url: nextUrl,
      result_count: results.length,
      results,
      note: results.length
        ? failedYears.length
          ? `點擊 viewer_url 會自動載入該月份歷史 PTT 專串與站內中文字幕（若有）。注意：${failedYears.join(", ")} 年索引暫時讀取失敗。`
          : "點擊 viewer_url 會自動載入該月份歷史 PTT 專串與站內中文字幕（若有）。"
        : failedYears.length
          ? `無法取得 ${failedYears.join(", ")} 年的歷史索引（暫時性上游錯誤），請勿判定為查無影片，請稍後重試。`
          : hasMoreYears
            ? `目前僅掃描 ${scannedYears.join(", ")} 年尚無結果（未掃描全部年份），請繼續呼叫 next_year_url 往下搜尋更早年份。`
            : "已掃描全部歷史年份，查無符合條件的直播紀錄。",
    };
  }, normKey);
}

async function handleAiFindSong(request, url, env, ctx) {
  const origin = "https://holodocchi.com";
  const rawQ = String(url.searchParams.get("q") || "").trim().slice(0, MAX_AI_QUERY_LEN);
  const rawMember = String(url.searchParams.get("member") || "").trim().slice(0, MAX_AI_QUERY_LEN);
  const limit = Math.max(1, Math.min(20, Number(url.searchParams.get("limit")) || 15));

  if (!rawQ && !rawMember) {
    return jsonResponse(
      {
        schema_version: 1,
        status: "usage",
        usage: "請提供 q（歌名或原唱）或 member（成員），例如：/ai/v1/find-song.json?q=紅蓮華&member=百鬼",
      },
      60,
      300,
      request.method === "HEAD"
    );
  }

  const normKey = `${url.origin}/ai/v1/find-song.json?q=${encodeURIComponent(normQueryText(rawQ))}&m=${encodeURIComponent(normQueryText(rawMember))}&l=${limit}`;
  return withEdgeCache(request, url, ctx, 300, 600, async () => {
    const resolvedMember = rawMember ? await resolveMemberChannel(rawMember, url, env) : null;
    if (rawMember && !resolvedMember) {
      return {
        schema_version: 1,
        status: "member_not_found",
        query: { q: rawQ || null, member: rawMember },
        results: [],
      };
    }

    const qTokens = normQueryText(rawQ).split(/\s+/).filter(Boolean).map((t) => [t]);
    const results = [];

    if (resolvedMember) {
      // Fast path: 1 tiny per-member shard (< 140 KB)
      const res = await env.ASSETS.fetch(
        new Request(new URL(`/ai/v1/music/by-member/${resolvedMember.channel_id}.json`, url.origin))
      );
      if (res.ok) {
        const data = await res.json();
        for (const row of Array.isArray(data?.t) ? data.t : []) {
          const [videoId, startSec, title, artist, day] = row;
          if (qTokens.length && !matchesAllTokenGroups(`${title} ${artist || ""}`, qTokens)) continue;
          results.push({
            title,
            original_artist: artist || null,
            singer: resolvedMember.canonical_name,
            video_id: videoId,
            start_seconds: startSec,
            published_day: day || null,
            music_url: `${origin}/m/${videoId}/${startSec}`,
          });
          if (results.length >= limit) break;
        }
      }
    } else {
      // Song-only search: check exact FNV-1a bucket first (< 105 KB), then remaining buckets if needed
      const normQ = normQueryText(rawQ);
      const primaryBucket = fnv1aBucket(normQ, 16);
      const bucketOrder = [primaryBucket];
      for (let i = 0; i < 16; i++) {
        if (i !== primaryBucket) bucketOrder.push(i);
      }

      const scanBucket = async (b) => {
        const hex = b.toString(16).padStart(2, "0");
        const res = await env.ASSETS.fetch(
          new Request(new URL(`/ai/v1/music/song-shards/${hex}.json`, url.origin))
        );
        if (!res.ok) return { exactTitleHits: [], otherHits: [] };
        const data = await res.json();
        const exactTitleHits = [];
        const otherHits = [];
        for (const item of Array.isArray(data?.s) ? data.s : []) {
          if (!matchesAllTokenGroups(`${item.t} ${item.a || ""}`, qTokens)) continue;
          const isExactTitle = normQueryText(item.t) === normQ;
          const target = isExactTitle ? exactTitleHits : otherHits;
          for (const perf of Array.isArray(item.p) ? item.p : []) {
            const [videoId, startSec, chName, day] = perf;
            target.push({
              title: item.t,
              original_artist: item.a || null,
              singer: chName || null,
              video_id: videoId,
              start_seconds: startSec,
              published_day: day || null,
              music_url: `${origin}/m/${videoId}/${startSec}`,
            });
            if (target.length >= limit) break;
          }
          if (exactTitleHits.length >= limit) break;
        }
        return { exactTitleHits, otherHits };
      };

      const first = await scanBucket(primaryBucket);
      for (const h of first.exactTitleHits) {
        if (results.length < limit) results.push(h);
      }
      for (const h of first.otherHits) {
        if (results.length < limit) results.push(h);
      }
      // Only early-stop when primaryBucket had an exact canonical title match (all same-title entries hash here).
      // Artist queries (e.g. "LiSA"), partial titles, or fuzzy keywords span multiple shards and must scan until limit.
      if (first.exactTitleHits.length === 0 && results.length < limit) {
        const rest = bucketOrder.slice(1);
        for (let i = 0; i < rest.length && results.length < limit; i += 4) {
          const batch = await Promise.all(rest.slice(i, i + 4).map(scanBucket));
          for (const bucketRes of batch) {
            for (const h of bucketRes.exactTitleHits) {
              if (results.length < limit) results.push(h);
            }
            for (const h of bucketRes.otherHits) {
              if (results.length < limit) results.push(h);
            }
          }
        }
      }
    }

    return {
      schema_version: 1,
      status: results.length ? "ok" : "not_found",
      query: {
        q: rawQ || null,
        member: resolvedMember ? resolvedMember.canonical_name : null,
      },
      result_count: results.length,
      results,
      note: results.length
        ? "點擊 music_url 會直接從該首歌曲開唱秒數播放，並自動跳過雜談。"
        : "站內歌回索引查無符合條件的曲目。",
    };
  }, normKey);
}

function compactStream(s, origin) {
  const id = String(s?.video_id || "").trim();
  if (!VIEWER_VIDEO_ID_RE.test(id)) return null;
  return {
    video_id: id,
    title: cleanOneLine(s?.title || "", 120),
    channel_name: cleanOneLine(s?.channel_name || "", 60),
    group: String(s?.group || "").toLowerCase() || "other",
    state: String(s?.lifecycle_state || s?.state || "").toLowerCase() || "unknown",
    start_at: s?.start_at || s?.actual_start || s?.scheduled_start || null,
    viewer_url: `${origin}/viewer/?stream=${id}`,
  };
}

function ageMinutes(isoString) {
  const ms = Date.parse(String(isoString || ""));
  if (!Number.isFinite(ms)) return Infinity;
  return (Date.now() - ms) / 60000;
}

function computeLiveCatalogStatus(catalog, streamCount) {
  if (!catalog) return "unavailable";
  if (streamCount === 0) return "empty";
  return ageMinutes(catalog?.as_of) <= 30 ? "ok" : "delayed";
}

async function loadActiveHomeEventsForAi(env, allStreams, origin) {
  if (!env || !env.ASSETS || typeof env.ASSETS.fetch !== "function") return [];
  const nowMs = Date.now();
  try {
    let idxResp = await env.ASSETS.fetch(new Request(`${origin}/data/home-events/active.json`));
    if (!idxResp.ok) {
      idxResp = await env.ASSETS.fetch(new Request(`${origin}/data/home-events/index.json`));
    }
    if (!idxResp.ok) return [];
    const idxJson = await idxResp.json();
    const paths = Array.isArray(idxJson?.events) ? idxJson.events : [];
    const byChannel = new Map();
    for (const st of Array.isArray(allStreams) ? allStreams : []) {
      const cid = String(st?.channel_id || "").trim();
      const vid = String(st?.video_id || "").trim();
      if (!cid || !VIEWER_VIDEO_ID_RE.test(vid)) continue;
      if (!byChannel.has(cid)) byChannel.set(cid, []);
      byChannel.get(cid).push(st);
    }

    const resolveMemberVid = (member, cfg) => {
      const explicit = String(member?.video_id || "").trim();
      if (VIEWER_VIDEO_ID_RE.test(explicit)) return explicit;
      const cid = String(member?.channel_id || "").trim();
      const candidates = byChannel.get(cid) || [];
      const anyTerms = (Array.isArray(cfg?.match?.title_any) ? cfg.match.title_any : []).map((s) => String(s).toLowerCase());
      const exclTerms = (Array.isArray(cfg?.match?.title_exclude) ? cfg.match.title_exclude : []).map((s) => String(s).toLowerCase());
      const earlySet = new Set(Array.isArray(cfg?.early_streams) ? cfg.early_streams : []);
      for (const st of candidates) {
        const vid = String(st?.video_id || "").trim();
        if (earlySet.has(vid)) continue;
        const titleLower = String(st?.title || "").toLowerCase();
        if (exclTerms.some((t) => t && titleLower.includes(t))) continue;
        if (!anyTerms.length || anyTerms.some((t) => t && titleLower.includes(t))) {
          return vid;
        }
      }
      return null;
    };

    const active = [];
    for (const rel of paths.slice(0, 8)) {
      if (typeof rel !== "string" || !rel.startsWith("/data/home-events/")) continue;
      const evResp = await env.ASSETS.fetch(new Request(`${origin}${rel}`));
      if (!evResp.ok) continue;
      const cfg = await evResp.json();
      if (!cfg || !cfg.enabled) continue;
      const showMs = Date.parse(cfg.show_at || "");
      const hideMs = Date.parse(cfg.hide_at || "");
      if (Number.isFinite(showMs) && nowMs < showMs) continue;
      if (Number.isFinite(hideMs) && nowMs >= hideMs) continue;

      const ovVid = cfg.overview ? resolveMemberVid(cfg.overview, cfg) : null;
      const ovObj = cfg.overview
        ? {
            role: "神視角 / 總覽視點 (overview / god-view)",
            name: String(cfg.overview.name || ""),
            channel_id: String(cfg.overview.channel_id || ""),
            video_id: ovVid,
            viewer_url: ovVid ? `${origin}/viewer/?stream=${ovVid}&ptt=live` : null,
          }
        : null;

      const teams = [];
      const repIds = [];
      const allIds = [];
      const claimedIds = new Set();
      const claimedStaticChannels = new Set();
      if (cfg.overview?.channel_id) claimedStaticChannels.add(String(cfg.overview.channel_id).trim());
      if (ovVid) {
        repIds.push(ovVid);
        allIds.push(ovVid);
        claimedIds.add(ovVid);
      }
      for (const tm of Array.isArray(cfg.teams) ? cfg.teams : []) {
        for (const m of Array.isArray(tm?.members) ? tm.members : []) {
          if (m?.channel_id) claimedStaticChannels.add(String(m.channel_id).trim());
        }
      }
      const matchFromMs = Date.parse(cfg?.match?.from || "");
      const matchToMs = Date.parse(cfg?.match?.to || "");
      const anyTerms = (Array.isArray(cfg?.match?.title_any) ? cfg.match.title_any : []).map((s) => String(s).toLowerCase());
      const exclTerms = (Array.isArray(cfg?.match?.title_exclude) ? cfg.match.title_exclude : []).map((s) => String(s).toLowerCase());
      const earlySet = new Set(
        (Array.isArray(cfg?.early_streams) ? cfg.early_streams : [])
          .map((e) => (typeof e === "string" ? e : String(e?.video_id || "").trim()))
          .filter(Boolean)
      );

      const teamLayout = (cfg.layouts && cfg.layouts.team) || "primary";
      const ovLayout = (cfg.layouts && cfg.layouts.overview) || "equal";
      for (const tm of Array.isArray(cfg.teams) ? cfg.teams : []) {
        const members = [];
        const tmIds = [];
        for (const m of Array.isArray(tm?.members) ? tm.members : []) {
          const vid = resolveMemberVid(m, cfg);
          if (vid) {
            claimedIds.add(vid);
            if (!tmIds.includes(vid)) tmIds.push(vid);
            if (!allIds.includes(vid)) allIds.push(vid);
          }
          members.push({
            name: String(m?.name || ""),
            channel_id: String(m?.channel_id || ""),
            video_id: vid,
            viewer_url: vid ? `${origin}/viewer/?stream=${vid}&ptt=live` : null,
          });
        }
        if (tm?.auto_discover === true) {
          for (const [cid, candidates] of byChannel.entries()) {
            if (!cid || claimedStaticChannels.has(cid)) continue;
            for (const st of candidates) {
              const vid = String(st?.video_id || "").trim();
              if (!VIEWER_VIDEO_ID_RE.test(vid) || claimedIds.has(vid) || earlySet.has(vid)) continue;
              const startMs = Date.parse(st?.actual_start || st?.scheduled_start || st?.start_at || "");
              if (Number.isFinite(matchFromMs) && (!Number.isFinite(startMs) || startMs < matchFromMs)) continue;
              if (Number.isFinite(matchToMs) && (!Number.isFinite(startMs) || startMs >= matchToMs)) continue;
              const titleLower = String(st?.title || "").toLowerCase();
              if (!titleLower || exclTerms.some((t) => t && titleLower.includes(t))) continue;
              if (anyTerms.length && !anyTerms.some((t) => t && titleLower.includes(t))) continue;
              claimedIds.add(vid);
              if (!tmIds.includes(vid)) tmIds.push(vid);
              if (!allIds.includes(vid)) allIds.push(vid);
              members.push({
                name: String(st?.channel_name || cid),
                channel_id: cid,
                video_id: vid,
                viewer_url: `${origin}/viewer/?stream=${vid}&ptt=live`,
              });
              break;
            }
          }
        }
        if (tmIds.length && !repIds.includes(tmIds[0])) repIds.push(tmIds[0]);
        teams.push({
          id: String(tm?.id || ""),
          name: String(tm?.name || ""),
          members,
          video_ids: tmIds,
          viewer_url: tmIds.length > 1
            ? `${origin}/viewer/?streams=${tmIds.join(",")}&layout=${teamLayout}&primary=0&audio=0&ptt=live`
            : tmIds.length === 1
              ? `${origin}/viewer/?stream=${tmIds[0]}&ptt=live`
              : null,
        });
      }

      const mainComboIds = (cfg.main_mode === "all" ? allIds : repIds).slice(0, Number(cfg?.limits?.desktop) || 16);
      active.push({
        id: String(cfg.id || ""),
        title: String(cfg.title || ""),
        subtitle: String(cfg.subtitle || ""),
        start_at: cfg.start_at || null,
        source_url: cfg.source_url || null,
        overview_god_view: ovObj,
        overview_plus_reps_viewer_url: mainComboIds.length > 1
          ? `${origin}/viewer/?streams=${mainComboIds.join(",")}&layout=${ovLayout}&primary=0&audio=0&ptt=live`
          : ovObj?.viewer_url || null,
        teams,
      });
    }
    return active;
  } catch {
    return [];
  }
}

async function handleAiToday(request, url, env, ctx) {
  const origin = "https://holodocchi.com";
  return withEdgeCache(request, url, ctx, 60, 120, async () => {
    const today = taipeiTodayYmd();
    const [catalogRes, collabRes] = await Promise.allSettled([
      fetchUpstreamJson(`${PUBLIC_API_BASE}/v1/catalog/today`, 4500),
      fetchUpstreamJson(`${PUBLIC_API_BASE}/v1/collab/live`, 4500),
    ]);
    const catalog = catalogRes.status === "fulfilled" ? catalogRes.value : null;
    const collab = collabRes.status === "fulfilled" ? collabRes.value : null;
    const allStreams = Array.isArray(catalog?.streams) ? catalog.streams : [];
    const live = [];
    const upcoming = [];
    const stateById = new Map();
    let endedCount = 0;
    let unknownCount = 0;
    for (const raw of allStreams) {
      const item = compactStream(raw, origin);
      if (!item) continue;
      stateById.set(item.video_id, item.state);
      if (item.state === "live") live.push(item);
      else if (item.state === "upcoming" || item.state === "waiting") upcoming.push(item);
      else if (item.state === "ended") endedCount += 1;
      else unknownCount += 1;
    }

    const liveCollabs = [];
    const upcomingCollabs = [];
    for (const ev of Array.isArray(collab?.events) ? collab.events : []) {
      const rawStreams = Array.isArray(ev?.streams) ? ev.streams : [];
      const seen = new Set();
      const participants = [];
      for (const st of rawStreams) {
        const id = String(st?.video_id || "").trim();
        if (!VIEWER_VIDEO_ID_RE.test(id) || seen.has(id)) continue;
        seen.add(id);
        const stState =
          stateById.get(id) ||
          String(st?.lifecycle_state || st?.state || "").toLowerCase() ||
          "unknown";
        participants.push({
          video_id: id,
          channel_name: cleanOneLine(st?.channel_name || "", 40),
          state: stState,
          start_at: st?.start_at || st?.actual_start || null,
        });
      }
      if (participants.length < 2) continue;
      const hasLive = participants.some((p) => p.state === "live");
      const hasUpcoming = participants.some((p) => p.state === "upcoming" || p.state === "waiting");
      const collabState = hasLive ? "live" : hasUpcoming ? "upcoming" : "ended";
      const ids = participants.map((p) => p.video_id);
      const entry = {
        label: cleanOneLine(ev?.label || "多人連動", 80),
        state: collabState,
        channels: participants.map((p) => p.channel_name).filter(Boolean),
        video_ids: ids,
        streams: participants,
        multiview_url: `${origin}/viewer/?streams=${ids.join(",")}`,
      };
      if (collabState === "live") liveCollabs.push(entry);
      else if (collabState === "upcoming") upcomingCollabs.push(entry);
    }

    const UPCOMING_CAP = 100;
    const upcomingReturned = upcoming.slice(0, UPCOMING_CAP);
    const totalCount = live.length + upcoming.length + endedCount + unknownCount;

    const featuredEvents = await loadActiveHomeEventsForAi(env, allStreams, origin);

    return {
      schema_version: 1,
      day: today,
      generated_at: new Date().toISOString(),
      source_as_of: catalog?.as_of || null,
      status: computeLiveCatalogStatus(catalog, totalCount),
      counts: {
        total: totalCount,
        live: live.length,
        upcoming: upcoming.length,
        ended: endedCount,
        unknown: unknownCount,
        live_collabs: liveCollabs.length,
        upcoming_collabs: upcomingCollabs.length,
        featured_events: featuredEvents.length,
      },
      returned: {
        live: live.length,
        upcoming: upcomingReturned.length,
        upcoming_truncated: upcoming.length > UPCOMING_CAP,
        ended_included: false,
      },
      featured_events: featuredEvents,
      live,
      upcoming: upcomingReturned,
      live_collabs: liveCollabs,
      upcoming_collabs: upcomingCollabs,
      multiview_tip: "可任選多個 video_id 組成 https://holodocchi.com/viewer/?streams={id1},{id2},...；大型活動神視角與各隊直連見 featured_events",
    };
  });
}

async function handleAiStatus(request, url, env, ctx) {
  return withEdgeCache(request, url, ctx, 60, 180, async () => {
    const today = taipeiTodayYmd();
    const [catalogRes, pttRes, ytRes, subRes, musicRes] = await Promise.allSettled([
      fetchUpstreamJson(`${PUBLIC_API_BASE}/v1/catalog/today`, 4000),
      fetchUpstreamJson(`${PUBLIC_API_BASE}/v1/ptt/today?day=${encodeURIComponent(today)}&limit=5`, 4000),
      fetchUpstreamJson(`${YOUTUBE_STATIC_BASE}/youtube/v1/manifest.json`, 4000),
      fetchUpstreamJson(`${VOD_SUBTITLE_BASE}/data/subtitles/index.json`, 4000),
      env.ASSETS.fetch(new Request(new URL("/music/v1/index/members.json", url.origin)))
        .then((r) => (r.ok ? r.json() : null)),
    ]);

    const catalog = catalogRes.status === "fulfilled" ? catalogRes.value : null;
    const ptt = pttRes.status === "fulfilled" ? pttRes.value : null;
    const yt = ytRes.status === "fulfilled" ? ytRes.value : null;
    const sub = subRes.status === "fulfilled" ? subRes.value : null;
    const music = musicRes.status === "fulfilled" ? musicRes.value : null;

    const months = Array.isArray(yt?.months)
      ? yt.months.map((m) => String(m?.month || "")).filter((m) => /^\d{4}-\d{2}$/.test(m)).sort()
      : [];

    const catalogStreams = Array.isArray(catalog?.streams) ? catalog.streams : [];
    const liveCatalogStatus = computeLiveCatalogStatus(catalog, catalogStreams.length);

    const pttPushes = Array.isArray(ptt?.pushes) ? ptt.pushes : [];
    let latestPushAt = null;
    let latestPushMs = -Infinity;
    for (const p of pttPushes) {
      const ts = String(p?.occurred_at || "");
      const ms = Date.parse(ts);
      if (Number.isFinite(ms) && ms > latestPushMs) {
        latestPushMs = ms;
        latestPushAt = ts;
      }
    }
    const pttSyncAge = ageMinutes(ptt?.as_of);
    const pttPushAge = latestPushAt ? (Date.now() - latestPushMs) / 60000 : Infinity;
    const pttStatus = !ptt
      ? "unavailable"
      : pttSyncAge <= 30
        ? (pttPushes.length > 0 ? "ok" : "empty")
        : "delayed";
    const pttActivity = !ptt
      ? "unavailable"
      : pttPushes.length === 0
        ? "empty"
        : pttPushAge <= 60
          ? "active"
          : "quiet";

    return {
      schema_version: 1,
      day: today,
      generated_at: new Date().toISOString(),
      status_enum: ["ok", "delayed", "empty", "unavailable"],
      surfaces: {
        live_catalog: catalog
          ? {
              status: liveCatalogStatus,
              as_of: catalog?.as_of || null,
              stream_count: catalogStreams.length,
            }
          : { status: "unavailable" },
        ptt_today: ptt
          ? {
              status: pttStatus,
              activity: pttActivity,
              day: ptt?.day || today,
              as_of: ptt?.as_of || null,
              latest_push_at: latestPushAt,
              has_pushes: pttPushes.length > 0,
            }
          : { status: "unavailable", activity: "unavailable", day: today },
        history_streams: months.length
          ? {
              status: "ok",
              first_month: months[0],
              latest_month: months[months.length - 1],
              month_count: months.length,
            }
          : { status: "unavailable" },
        zh_subtitles: sub
          ? {
              status: "ok",
              video_count: Number(sub?.video_count || (Array.isArray(sub?.videos) ? sub.videos.length : 0)),
            }
          : { status: "unavailable" },
        music: music
          ? {
              status: "ok",
              member_count: Array.isArray(music?.members) ? music.members.length : 0,
            }
          : { status: "unavailable" },
      },
      data_state_definitions: {
        organized: "站內已有完整整理資料",
        pending: "剛開播或剛結束，資料尚未同步完成",
        not_found: "目前索引中查無紀錄（不等於主播沒開播，可能為箱外頻道或別名差異）",
        source_restricted: "原 YouTube 影片為私人、會員限定或已刪除，本站無法播放",
      },
    };
  });
}

function cleanOneLine(text, maxLen) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!maxLen || s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(1, maxLen - 1)).trim()}…`;
}

function norm(s) {
  return String(s || "").normalize("NFKC").toLowerCase().trim();
}

function fnv1aHex(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function buildMemberLookup(members) {
  const byName = new Map();
  const byChannel = new Map();
  const blobByChannel = new Map();
  const blobByName = new Map();
  for (const m of members || []) {
    const canonical = m.canonical_name || m.display_name || "";
    const allNames = [m.canonical_name, m.display_name, ...(m.aliases || [])].filter(Boolean);
    const blob = norm(allNames.join(" "));
    if (m.channel_id) {
      byChannel.set(m.channel_id, m);
      blobByChannel.set(m.channel_id, blob);
    }
    for (const a of allNames) {
      const k = norm(a);
      if (k) {
        if (!byName.has(k)) byName.set(k, m);
        blobByName.set(k, blob);
      }
    }
  }
  return { byName, byChannel, blobByChannel, blobByName };
}

function resolveMemberName(lookup, name, channelId) {
  if (channelId && lookup.byChannel.has(channelId)) {
    const m = lookup.byChannel.get(channelId);
    return m.canonical_name || m.display_name || name || "Hololive";
  }
  const k = norm(name);
  if (k && lookup.byName.has(k)) {
    const m = lookup.byName.get(k);
    return m.canonical_name || m.display_name || name || "Hololive";
  }
  return name || "Hololive";
}

function getMemberBlob(lookup, name, channelId) {
  const parts = [];
  if (channelId && lookup.blobByChannel.has(channelId)) {
    parts.push(lookup.blobByChannel.get(channelId));
  }
  const k = norm(name);
  if (k) {
    parts.push(k);
    if (lookup.blobByName.has(k)) parts.push(lookup.blobByName.get(k));
  }
  return parts.join(" ");
}

function findTrackAtSecond(tracks, startSec) {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;
  if (startSec === null || startSec === undefined || !Number.isFinite(startSec)) {
    return null;
  }
  return (
    tracks.find((t) => Number(t.start_seconds) === startSec) ||
    tracks.find(
      (t) =>
        Number(t.start_seconds) <= startSec &&
        (t.end_seconds === null || t.end_seconds === undefined || startSec < Number(t.end_seconds))
    ) ||
    tracks.reduce((best, t) =>
      Math.abs(Number(t.start_seconds) - startSec) < Math.abs(Number(best.start_seconds) - startSec)
        ? t
        : best
    )
  );
}

function buildMetaForStream(detail, videoId, startSec, canonicalUrl, memberLookup) {
  const member = cleanOneLine(
    resolveMemberName(memberLookup, detail.channel_name, detail.channel_id),
    40
  );
  const streamTitle = cleanOneLine(detail.title || "歌枠", 90);
  const tracks = Array.isArray(detail.tracks) ? detail.tracks : [];
  const trackCount = detail.track_count || tracks.length;
  const targetTrack = findTrackAtSecond(tracks, startSec);
  const ogImage = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;

  if (targetTrack) {
    const songTitle = cleanOneLine(targetTrack.title_canonical || "曲", 60);
    const singers =
      Array.isArray(targetTrack.singers) && targetTrack.singers.length > 0
        ? cleanOneLine(
            targetTrack.singers.map((sg) => resolveMemberName(memberLookup, sg, null)).join("・"),
            40
          )
        : member;
    const artistPart = targetTrack.original_artist
      ? `原曲：${cleanOneLine(targetTrack.original_artist, 40)} · `
      : "";
    return {
      title: `♪ ${songTitle} — ${singers}｜HoloDocchi Music`,
      ogTitle: `♪ ${songTitle} — ${singers}｜HoloDocchi Music`,
      description: cleanOneLine(
        `${artistPart}${streamTitle}（全 ${trackCount} 曲・雑談スキップ再生）`,
        160
      ),
      ogImage,
      ogImageWidth: "1280",
      ogImageHeight: "720",
      ogImageAlt: `${songTitle} — ${singers}`,
      ogUrl: canonicalUrl,
    };
  }

  const previewSongs = tracks
    .slice(0, 5)
    .map((t) => cleanOneLine(t.title_canonical, 24))
    .filter(Boolean)
    .join(" / ");
  const desc = previewSongs
    ? `全 ${trackCount} 曲：${previewSongs}${tracks.length > 5 ? "…" : ""}｜雑談スキップで曲だけ連続再生`
    : `全 ${trackCount} 曲・雑談スキップで曲だけ連続再生｜HoloDocchi Music`;

  return {
    title: `${member} — ${streamTitle}｜HoloDocchi Music`,
    ogTitle: `${member}｜${streamTitle}｜HoloDocchi Music`,
    description: cleanOneLine(desc, 160),
    ogImage,
    ogImageWidth: "1280",
    ogImageHeight: "720",
    ogImageAlt: `${member} — ${streamTitle}`,
    ogUrl: canonicalUrl,
  };
}

function buildMetaForBrowseFilter(url, streams, members, songs) {
  const params = url.searchParams;
  const q = (params.get("q") || "").trim();
  const rawMembers = (params.get("member") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const memberMode = params.get("mode") === "and" ? "and" : "or";
  const typeFilter = params.get("type");

  if (!q && rawMembers.length === 0 && typeFilter !== "karaoke" && typeFilter !== "3d_live") {
    return null;
  }

  const lookup = buildMemberLookup(members);
  const songAliasMap = new Map();
  for (const sg of songs || []) {
    const blob = norm([sg.title_canonical, sg.original_artist, ...(sg.aliases || [])].filter(Boolean).join(" "));
    if (sg.song_id) songAliasMap.set(sg.song_id, blob);
  }

  const resolvedMembers = rawMembers.map((raw) => {
    const entry = lookup.byName.get(norm(raw));
    const label = entry ? entry.canonical_name || entry.display_name : raw;
    return {
      label,
      key: norm(label),
      channelId: entry ? entry.channel_id : null,
    };
  });

  const tokens = q ? norm(q).split(/\s+/).filter(Boolean) : [];

  // Match using the same cross-field algorithm as searchStreamsAndTracks() in music-zone.js
  const matched = [];
  for (const s of streams || []) {
    if (typeFilter === "karaoke" || typeFilter === "3d_live") {
      if (s.type_bucket !== typeFilter) continue;
    }

    const hostBlob = getMemberBlob(lookup, s.channel_name, s.channel_id);
    const participantBlobs = (s.participants || []).map((p) => getMemberBlob(lookup, p, null));
    const streamBlob = [norm(s.title), hostBlob, ...participantBlobs].join(" ");

    if (resolvedMembers.length > 0) {
      const streamHasMember = (rm) => {
        if (rm.channelId && s.channel_id === rm.channelId) return true;
        if (hostBlob.includes(rm.key) || participantBlobs.some((b) => b.includes(rm.key))) return true;
        return (s.tracks || []).some((t) =>
          (t.sg || []).some((sg) => getMemberBlob(lookup, sg, null).includes(rm.key))
        );
      };
      const ok = memberMode === "and" ? resolvedMembers.every(streamHasMember) : resolvedMembers.some(streamHasMember);
      if (!ok) continue;
    }

    if (tokens.length > 0) {
      const streamLevelMatchesAll = tokens.every((tok) => streamBlob.includes(tok));
      let anyTrackMatches = false;
      if (!streamLevelMatchesAll) {
        for (const t of s.tracks || []) {
          const songBlob = (t.sid && songAliasMap.get(t.sid)) || "";
          const singerBlob = (t.sg || []).map((sg) => getMemberBlob(lookup, sg, null)).join(" ");
          const trackBlob = `${norm(t.t)} ${norm(t.a)} ${songBlob} ${singerBlob}`;
          const combined = `${streamBlob} ${trackBlob}`;
          if (tokens.every((tok) => combined.includes(tok))) {
            anyTrackMatches = true;
            break;
          }
        }
      }
      if (!streamLevelMatchesAll && !anyTrackMatches) continue;
    }

    matched.push(s);
  }

  const totalTracks = matched.reduce((acc, s) => acc + (s.track_count || (s.tracks || []).length), 0);
  const topStream = matched[0] || null;
  let ogImage = topStream
    ? `https://i.ytimg.com/vi/${topStream.video_id}/maxresdefault.jpg`
    : `${url.origin}/assets/og-music.png`;
  let ogImageWidth = topStream ? "1280" : "1200";
  let ogImageHeight = topStream ? "720" : "630";

  if (resolvedMembers.length === 1 && resolvedMembers[0].channelId && !q && matched.length > 0) {
    ogImage = `${url.origin}/music/v1/og/members/${encodeURIComponent(resolvedMembers[0].channelId)}.jpg`;
    ogImageWidth = "1200";
    ogImageHeight = "630";
  }

  const memberLabels = resolvedMembers.map((m) => m.label).join(memberMode === "and" ? " × " : "・");
  const typeLabel = typeFilter === "3d_live" ? "3Dライブ" : typeFilter === "karaoke" ? "歌枠" : "歌枠セトリ";

  let heading = "";
  if (memberLabels && q) {
    heading = `♪ ${memberLabels}「${q}」${typeLabel}（${matched.length} 配信）`;
  } else if (memberLabels) {
    heading = `♪ ${memberLabels} ${typeLabel}まとめ（${matched.length} 配信・${totalTracks} 曲）`;
  } else if (q) {
    heading = `♪ 「${q}」ホロライブ歌枠検索（${matched.length} 配信）`;
  } else {
    heading = `♪ ホロライブ ${typeLabel}まとめ（${matched.length} 配信・${totalTracks} 曲）`;
  }

  const seenSongs = new Set();
  const sampleSongs = [];
  for (const s of matched.slice(0, 6)) {
    for (const t of s.tracks || []) {
      if (t.t && !seenSongs.has(t.t)) {
        seenSongs.add(t.t);
        sampleSongs.push(cleanOneLine(t.t, 24));
        if (sampleSongs.length >= 5) break;
      }
    }
    if (sampleSongs.length >= 5) break;
  }

  const desc = sampleSongs.length
    ? `収録曲：${sampleSongs.join(" / ")}…｜雑談スキップで曲だけ連続再生`
    : "ホロライブの歌枠・3Dライブセトリを検索。曲をクリックしてすぐ再生、雑談スキップ対応。";

  return {
    title: `${heading}｜HoloDocchi Music`,
    ogTitle: `${heading}｜HoloDocchi Music`,
    description: cleanOneLine(desc, 160),
    ogImage,
    ogImageWidth,
    ogImageHeight,
    ogImageAlt: heading,
    ogUrl: url.toString(),
  };
}

class MetaRewriter {
  constructor(meta) {
    this.meta = meta;
  }
  element(el) {
    const tag = el.tagName;
    if (tag === "title") {
      el.setInnerContent(this.meta.title);
      return;
    }
    if (tag === "link" && el.getAttribute("rel") === "canonical") {
      el.setAttribute("href", this.meta.ogUrl);
      return;
    }
    if (tag !== "meta") return;
    const prop = el.getAttribute("property");
    const name = el.getAttribute("name");
    if (prop === "og:title" || name === "twitter:title") {
      el.setAttribute("content", this.meta.ogTitle);
    } else if (prop === "og:description" || name === "twitter:description" || name === "description") {
      el.setAttribute("content", this.meta.description);
    } else if (prop === "og:image" || name === "twitter:image") {
      el.setAttribute("content", this.meta.ogImage);
    } else if (prop === "og:image:width" && this.meta.ogImageWidth) {
      el.setAttribute("content", this.meta.ogImageWidth);
    } else if (prop === "og:image:height" && this.meta.ogImageHeight) {
      el.setAttribute("content", this.meta.ogImageHeight);
    } else if (prop === "og:image:alt" && this.meta.ogImageAlt) {
      el.setAttribute("content", this.meta.ogImageAlt);
    } else if (prop === "og:url") {
      el.setAttribute("content", this.meta.ogUrl);
    }
  }
}

function rewriteHtml(htmlRes, meta) {
  const headers = new Headers(htmlRes.headers);
  // Give each dynamically rewritten page its own ETag so it never collides with /m/index.html
  const tagSig = fnv1aHex(`${meta.ogUrl}|${meta.ogTitle}|${meta.ogImage}|${meta.description}`);
  headers.set("ETag", `W/"mz-${tagSig}"`);
  const baseRes = new Response(htmlRes.body, {
    status: htmlRes.status,
    statusText: htmlRes.statusText,
    headers,
  });
  const rewriter = new MetaRewriter(meta);
  return new HTMLRewriter()
    .on("title", rewriter)
    .on("link[rel='canonical']", rewriter)
    .on("meta[property^='og:']", rewriter)
    .on("meta[name^='twitter:']", rewriter)
    .on("meta[name='description']", rewriter)
    .transform(baseRes);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // -4. User Auth (/auth/*), Watch History API (/api/user/*), and Internal Sync API (/api/internal/*)
    if (url.pathname.startsWith("/api/daily-digest/")) {
      const tdRes = await handleTalentDigestApiRoute(request, url, ctx);
      if (tdRes) return tdRes;
    }
    if (
      url.pathname.startsWith("/auth/") ||
      url.pathname.startsWith("/api/user/") ||
      url.pathname.startsWith("/api/playlists/") ||
      url.pathname.startsWith("/api/radio/") ||
      url.pathname.startsWith("/api/internal/")
    ) {
      const apiRes = await handleUserApiRoute(request, env, url);
      if (apiRes) return apiRes;
    }

    // -3.5 AI Operational APIs (/ai/v1/playlists*, /ai/v1/player/*, /ai/v1/viewer/*, /ai/v1/site/*, /ai/v1/navigate, /ai/v1/find-stream.json, /ai/v1/favorites*)
    if (url.pathname === "/ai/v1/playlists" || url.pathname.startsWith("/ai/v1/playlists/")) {
      const aiPlRes = await handleAiPlaylistsApiRoute(request, env, url);
      if (aiPlRes) return aiPlRes;
    }
    if (
      url.pathname === "/ai/v1/find-stream.json" ||
      url.pathname === "/ai/v1/favorites" ||
      url.pathname.startsWith("/ai/v1/favorites/")
    ) {
      const aiSearchOpsRes = await handleAiSearchOpsApi(request, env, url, ctx);
      if (aiSearchOpsRes) return aiSearchOpsRes;
    }
    if (
      url.pathname.startsWith("/ai/v1/player/") ||
      url.pathname.startsWith("/ai/v1/viewer/") ||
      url.pathname.startsWith("/ai/v1/site/") ||
      url.pathname === "/ai/v1/navigate" ||
      url.pathname === "/ai/v1/navigate/"
    ) {
      const aiPlayerRes = await handleAiPlayerApiRoute(request, env, url);
      if (aiPlayerRes) return aiPlayerRes;
    }

    // -3. Edge-cached lightweight AI quick-lookup endpoints (/ai/v1/today.json, /ai/v1/status.json, find-video, find-song)
    if (request.method === "GET" || request.method === "HEAD") {
      if (url.pathname === "/ai/v1/today.json") {
        return handleAiToday(request, url, env, ctx);
      }
      if (url.pathname === "/ai/v1/status.json") {
        return handleAiStatus(request, url, env, ctx);
      }
      if (url.pathname === "/ai/v1/find-video.json") {
        return handleAiFindVideo(request, url, env, ctx);
      }
      if (url.pathname === "/ai/v1/find-collab.json") {
        return handleAiFindCollab(request, url, env, ctx);
      }
      if (url.pathname === "/ai/v1/find-song.json") {
        return handleAiFindSong(request, url, env, ctx);
      }
    }

    // -2.5 Canonical redirects for trailing-slash / alias deep links + /og.png alias + SPA route metadata
    if (request.method === "GET" || request.method === "HEAD") {
      const ALIAS_REDIRECTS = {
        "/news": "/daily/",
        "/news/": "/daily/",
        "/music": "/m",
        "/music/": "/m",
        "/history/": "/history",
        "/collab/": "/collab",
        "/watchalong/": "/watchalong",
        "/custom-view/": "/custom-view",
        "/terms": "/terms/",
        "/privacy": "/privacy/",
      };
      const redirectTarget = ALIAS_REDIRECTS[url.pathname];
      if (redirectTarget) {
        return Response.redirect(`${canonicalOriginFor(url)}${redirectTarget}${url.search}`, 301);
      }

      if (url.pathname === "/og.png") {
        return env.ASSETS.fetch(new Request(new URL("/assets/og-home.png", url.origin), { method: request.method }));
      }

      const SPA_ROUTE_META = {
        "/history": {
          title: "歷史直播搜尋與存檔 — HoloDocchi",
          ogTitle: "歷史直播搜尋與存檔 — HoloDocchi",
          description: "依日期、月曆、成員多語別名與中文字幕快速搜尋 2017–2026 Hololive 歷史直播存檔，一鍵多視角開啟。",
        },
        "/collab": {
          title: "多人連動視角 — HoloDocchi",
          ogTitle: "多人連動視角 — HoloDocchi",
          description: "彙整進行中與近期 Hololive 多人連動視角，一鍵開啟所有連動成員多視角同步觀看。",
        },
        "/watchalong": {
          title: "同時視聽 Watchalong — HoloDocchi",
          ogTitle: "同時視聽 Watchalong — HoloDocchi",
          description: "整理 Hololive 精選與今日同時視聽活動，支援 YouTube 單片／清單與外部平台時間軸對齊。",
        },
        "/custom-view": {
          title: "自訂多視角觀看 — HoloDocchi",
          ogTitle: "自訂多視角觀看 — HoloDocchi",
          description: "貼上任意 YouTube 連結或從影片庫挑選，自由組裝最多 24 格多視角播放器與 PTT 推文同步。",
        },
      };
      const spaMeta = SPA_ROUTE_META[url.pathname];
      if (spaMeta) {
        const indexReq = new Request(new URL("/index.html", url.origin), {
          method: "GET",
          headers: stripConditionalHeaders(request.headers),
        });
        const htmlRes = await env.ASSETS.fetch(indexReq);
        if (!htmlRes.ok) return htmlRes;
        const origin = canonicalOriginFor(url);
        const rewritten = rewriteHtml(htmlRes, {
          title: spaMeta.title,
          ogTitle: spaMeta.ogTitle,
          description: spaMeta.description,
          ogImage: `${origin}/assets/og-home.png`,
          ogImageWidth: "1200",
          ogImageHeight: "630",
          ogImageAlt: spaMeta.ogTitle,
          ogUrl: `${origin}${url.pathname}`,
        });
        return request.method === "HEAD" ? new Response(null, { status: rewritten.status, headers: rewritten.headers }) : rewritten;
      }
    }

    // -2. Explicit UTF-8 content-types & CDN caching for /llms.txt, /llms-full.txt, /robots.txt, /sitemap.xml
    //     so browsers render Traditional Chinese without mojibake and CDN absorbs repeat AI fetches.
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      (url.pathname === "/llms.txt" ||
        url.pathname === "/llms-full.txt" ||
        url.pathname === "/robots.txt" ||
        url.pathname === "/sitemap.xml")
    ) {
      const assetRes = await env.ASSETS.fetch(request);
      if (assetRes.ok) {
        const headers = new Headers(assetRes.headers);
        const ct =
          url.pathname === "/sitemap.xml"
            ? "application/xml; charset=utf-8"
            : "text/plain; charset=utf-8";
        headers.set("content-type", ct);
        headers.set("cache-control", "public, max-age=300, s-maxage=3600");
        headers.set("x-content-type-options", "nosniff");
        return new Response(request.method === "HEAD" ? null : assetRes.body, {
          status: 200,
          headers,
        });
      }
      return assetRes;
    }

    // -1. Homepage AI guide negotiation: serve /llms-full.txt directly to AI fetchers
    //     or `Accept: text/markdown` clients, while keeping human browsers & search bots untouched.
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      (url.pathname === "/" || url.pathname === "/index.html") &&
      isAiAgentOrMarkdownRequest(request)
    ) {
      const guideRes = await env.ASSETS.fetch(
        new Request(new URL("/llms-full.txt", url.origin), { method: request.method })
      );
      if (guideRes.ok) {
        const headers = new Headers(guideRes.headers);
        headers.set("content-type", "text/markdown; charset=utf-8");
        headers.set("cache-control", "public, max-age=300");
        headers.set("vary", "Accept, User-Agent");
        headers.set("x-content-type-options", "nosniff");
        headers.set("x-holodocchi-ai-guide", "llms-full");
        return new Response(request.method === "HEAD" ? null : guideRes.body, {
          status: 200,
          headers,
        });
      }
    }

    // 0. Dynamic Open Graph for /viewer/?stream=... (also supports ?v=... and ?streams=...)
    if (request.method === "GET" && (url.pathname === "/viewer" || url.pathname === "/viewer/")) {
      const rawFirst =
        url.searchParams.get("stream") ||
        url.searchParams.get("v") ||
        (url.searchParams.get("streams") || "").split(",")[0] ||
        "";
      const videoId = String(rawFirst || "").trim();
      if (!VIEWER_VIDEO_ID_RE.test(videoId)) {
        return env.ASSETS.fetch(request);
      }
      const indexReq = new Request(new URL("/viewer/index.html", url.origin), {
        method: "GET",
        headers: stripConditionalHeaders(request.headers),
      });
      const htmlRes = await env.ASSETS.fetch(indexReq);
      if (!htmlRes.ok) return htmlRes;

      try {
        const edgeCache = typeof caches !== "undefined" ? caches.default : null;
        const ogCacheKey = new Request(`${CANONICAL_ORIGIN}/__edge_cache/viewer-og/${encodeURIComponent(videoId)}.json`);
        let cachedOg = null;
        if (edgeCache) {
          try {
            const hit = await edgeCache.match(ogCacheKey);
            if (hit && hit.ok) cachedOg = await hit.json();
          } catch {
            cachedOg = null;
          }
        }
        let rawTitle = "";
        let author = "Hololive";
        let hasSub = false;
        let hasMaxres = false;
        if (cachedOg && cachedOg.rawTitle) {
          rawTitle = cachedOg.rawTitle;
          author = cachedOg.author || "Hololive";
          hasSub = Boolean(cachedOg.hasSub);
          hasMaxres = Boolean(cachedOg.hasMaxres);
        } else {
          const [oembedRes, subHeadRes, maxresHeadRes] = await Promise.allSettled([
            fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`, {
              headers: { accept: "application/json" },
              signal: AbortSignal.timeout(2500),
            }),
            fetch(`${VOD_SUBTITLE_BASE}/data/subtitles/videos/${videoId}.json`, {
              method: "HEAD",
              signal: AbortSignal.timeout(2000),
            }),
            fetch(`https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`, {
              method: "HEAD",
              signal: AbortSignal.timeout(2000),
            }),
          ]);
          if (oembedRes.status !== "fulfilled" || !oembedRes.value.ok) {
            return htmlRes;
          }
          const info = await oembedRes.value.json();
          rawTitle = cleanOneLine(info?.title || "", 90);
          author = cleanOneLine(info?.author_name || "Hololive", 40);
          if (!rawTitle) return htmlRes;
          hasSub = subHeadRes.status === "fulfilled" && subHeadRes.value.status === 200;
          hasMaxres = maxresHeadRes.status === "fulfilled" && maxresHeadRes.value.ok;
          if (edgeCache && ctx && typeof ctx.waitUntil === "function") {
            ctx.waitUntil(
              edgeCache.put(
                ogCacheKey,
                new Response(JSON.stringify({ rawTitle, author, hasSub, hasMaxres }), {
                  headers: {
                    "content-type": "application/json; charset=utf-8",
                    "cache-control": "public, max-age=600",
                  },
                })
              ).catch(() => {})
            );
          }
        }
        const ogImage = hasMaxres
          ? `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`
          : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        const isMulti = Boolean(url.searchParams.get("streams")) && url.searchParams.get("streams").includes(",");
        const subTag = hasSub ? "【中文字幕】" : "";
        const multiTag = isMulti ? "（多視角）" : "";
        const meta = {
          title: `${subTag}${rawTitle} — ${author}${multiTag}｜HoloDocchi`,
          ogTitle: `${subTag}${rawTitle} — ${author}${multiTag}`,
          description: cleanOneLine(
            hasSub
              ? `${author} 直播存檔 · 含繁體中文 AI 翻譯字幕（可能有誤）與 PTT 推文時間軸同步｜HoloDocchi`
              : `${author} · 同步 PTT 推文時間軸｜HoloDocchi`,
            160
          ),
          ogImage,
          ogImageWidth: hasMaxres ? "1280" : "480",
          ogImageHeight: hasMaxres ? "720" : "360",
          ogImageAlt: `${author} — ${rawTitle}`,
          ogUrl: `${canonicalOriginFor(url)}/viewer/${url.search}`,
        };
        return rewriteHtml(htmlRes, meta);
      } catch {
        return htmlRes;
      }
    }

    // 0.5 Return clean 404 JSON for missing /music/v1/* files (instead of SPA 200 index.html)
    if (url.pathname.startsWith("/music/v1/")) {
      const assetRes = await env.ASSETS.fetch(request);
      const ct = String(assetRes.headers.get("content-type") || "").toLowerCase();
      if (assetRes.ok && ct.includes("text/html")) {
        return new Response(JSON.stringify({ error: "not_found" }), {
          status: 404,
          headers: {
            "content-type": "application/json; charset=utf-8",
            "cache-control": "public, max-age=60",
            "x-content-type-options": "nosniff",
          },
        });
      }
      return assetRes;
    }

    // 0.8 Custom Playlist share page (/m/pl/{playlistId})
    const plMatch = url.pathname.match(MUSIC_PLAYLIST_ROUTE_RE);
    if (plMatch && (request.method === "GET" || request.method === "HEAD")) {
      const indexReq = new Request(new URL("/m/index.html", url.origin), {
        method: "GET",
        headers: stripConditionalHeaders(request.headers),
      });
      const htmlRes = await env.ASSETS.fetch(indexReq);
      if (!htmlRes.ok) return htmlRes;
      const meta = await fetchPublicPlaylistOgMeta(plMatch[1], url, env);
      return meta ? rewriteHtml(htmlRes, meta) : htmlRes;
    }

    // 0.9 Sync Radio Room share page (/m/radio/{roomId})
    const radioMatch = url.pathname.match(MUSIC_RADIO_ROUTE_RE);
    if (radioMatch && (request.method === "GET" || request.method === "HEAD")) {
      const indexReq = new Request(new URL("/m/index.html", url.origin), {
        method: "GET",
        headers: stripConditionalHeaders(request.headers),
      });
      const htmlRes = await env.ASSETS.fetch(indexReq);
      if (!htmlRes.ok) return htmlRes;
      const meta = await fetchPublicRadioOgMeta(radioMatch[1], url, env);
      return meta ? rewriteHtml(htmlRes, meta) : htmlRes;
    }

    const match = url.pathname.match(MUSIC_ROUTE_RE);

    // 1. Browse page with member / search query params (/m?member=... or /m/?q=...)
    if (!match && (url.pathname === "/m" || url.pathname === "/m/")) {
      const hasFilter =
        url.searchParams.has("member") ||
        url.searchParams.has("q") ||
        url.searchParams.has("type");
      if (!hasFilter) {
        return env.ASSETS.fetch(request);
      }

      const indexReq = new Request(new URL("/m/index.html", url.origin), {
        method: "GET",
        headers: stripConditionalHeaders(request.headers),
      });
      const htmlRes = await env.ASSETS.fetch(indexReq);
      if (!htmlRes.ok) return htmlRes;

      try {
        const [streamsRes, membersRes, songsRes] = await Promise.all([
          env.ASSETS.fetch(new Request(new URL("/music/v1/index/streams.json", url.origin))),
          env.ASSETS.fetch(new Request(new URL("/music/v1/index/members.json", url.origin))),
          env.ASSETS.fetch(new Request(new URL("/music/v1/index/songs.json", url.origin))),
        ]);
        if (streamsRes.ok && membersRes.ok && songsRes.ok) {
          const [streamsIdx, membersIdx, songsIdx] = await Promise.all([
            streamsRes.json(),
            membersRes.json(),
            songsRes.json(),
          ]);
          const meta = buildMetaForBrowseFilter(
            url,
            streamsIdx.streams || [],
            membersIdx.members || [],
            songsIdx.songs || []
          );
          if (meta) return rewriteHtml(htmlRes, meta);
        }
      } catch {
        // Fall through to static /m/index.html
      }
      return htmlRes;
    }

    if (!match) {
      const assetRes = await env.ASSETS.fetch(request);
      if (url.pathname.startsWith("/data/home-events/") || url.pathname.startsWith("/data/events/")) {
        const headers = new Headers(assetRes.headers);
        headers.set("Cache-Control", "no-cache, no-store, must-revalidate");
        headers.set("CDN-Cache-Control", "no-store");
        headers.set("Cloudflare-CDN-Cache-Control", "no-store");
        return new Response(assetRes.body, {
          status: assetRes.status,
          statusText: assetRes.statusText,
          headers,
        });
      }
      return assetRes;
    }

    // 2. Stream / Track share page (/m/{videoId} or /m/{videoId}/{sec})
    const videoId = match[1];
    const startSec = match[2] !== undefined ? Number(match[2]) : null;
    const indexReq = new Request(new URL("/m/index.html", url.origin), {
      method: "GET",
      headers: stripConditionalHeaders(request.headers),
    });
    const htmlRes = await env.ASSETS.fetch(indexReq);
    if (!htmlRes.ok) {
      return htmlRes;
    }

    let detail = null;
    let members = [];
    try {
      const [jsonRes, membersRes] = await Promise.all([
        env.ASSETS.fetch(new Request(new URL(`/music/v1/streams/${encodeURIComponent(videoId)}.json`, url.origin))),
        env.ASSETS.fetch(new Request(new URL("/music/v1/index/members.json", url.origin))),
      ]);
      if (jsonRes.ok) detail = await jsonRes.json();
      if (membersRes.ok) {
        const parsed = await membersRes.json();
        members = parsed.members || [];
      }
    } catch {
      detail = null;
    }

    if (!detail) {
      return htmlRes;
    }

    const canonicalUrl = `${canonicalOriginFor(url)}/m/${videoId}${startSec !== null ? `/${startSec}` : ""}`;
    const memberLookup = buildMemberLookup(members);
    const meta = buildMetaForStream(detail, videoId, startSec, canonicalUrl, memberLookup);
    return rewriteHtml(htmlRes, meta);
  },
};
