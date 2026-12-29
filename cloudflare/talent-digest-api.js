// Edge-cached single-talent recent digest API (/api/daily-digest/talent?slug=<slug>&lang=<zh|ja|en>)
// Slices the multi-MB full-site monthly digest into a tiny ~10-25 KB per-talent payload cached at Cloudflare Edge.

const TALENT_STATIC_BASE = "https://holoviewer-talent-static-assets.singlebagel.workers.dev";
const DAILY_DIGEST_BASE = "https://holoviewer-daily-digest-static-assets.singlebagel.workers.dev";
const TAIPEI = "Asia/Taipei";
const CACHE_VERSION = "v1";

function taipeiDay(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TAIPEI,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function normToken(raw) {
  if (!raw) return "";
  return String(raw)
    .normalize("NFKC")
    .toLowerCase()
    .replace(/兔/g, "兎")
    .replace(/櫻/g, "桜")
    .replace(/ch\.?$/i, "")
    .replace(/[\s\u3000·・\-_/()（）【】\[\]]+/g, "")
    .trim();
}

function buildMatcher(talentData, slug) {
  const t = (talentData && talentData.talent) || {};
  const vodSet = new Set();
  const listKeys = ["vods", "all_vods", "music_videos", "non_live_videos", "recent_streams"];
  for (const key of listKeys) {
    const arr = talentData && talentData[key];
    if (!Array.isArray(arr)) continue;
    for (const item of arr) {
      if (!item) continue;
      if (typeof item === "string") vodSet.add(item);
      else {
        const vid = item.id || item.video_id || item.videoId;
        if (vid && typeof vid === "string") vodSet.add(vid);
      }
    }
  }

  const aliases = new Set();
  const cjkTokens = new Set();
  const latinTokens = new Set();
  const rawNames = [
    t.name_zh,
    t.name_jp,
    t.name_en,
    t.display_name,
    t.channel_name,
    slug,
    ...(Array.isArray(t.aliases) ? t.aliases : []),
  ];
  for (const raw of rawNames) {
    if (!raw || typeof raw !== "string") continue;
    const n = normToken(raw);
    if (n.length >= 2) aliases.add(n);
    const cleaned = raw.replace(/\s*ch\.?\s*$/i, "").trim();
    for (const part of cleaned.split(/[\s\u3000・·/／()（）]+/)) {
      const pn = normToken(part);
      if (pn.length >= 2 && /[\u3040-\u30ff\u4e00-\u9fff]/.test(pn)) {
        cjkTokens.add(pn);
      } else if (pn.length >= 4 && /^[a-z0-9]+$/.test(pn) && pn !== "hololive" && pn !== "official") {
        latinTokens.add(pn);
      }
    }
  }

  const matchesName = (raw) => {
    const n = normToken(raw);
    if (!n) return false;
    if (aliases.has(n)) return true;
    for (const tok of cjkTokens) {
      if (n.includes(tok)) return true;
    }
    const lower = String(raw || "").toLowerCase();
    for (const lat of latinTokens) {
      if (new RegExp(`\\b${lat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lower)) {
        return true;
      }
    }
    return false;
  };

  return { vodSet, matchesName };
}

async function fetchEdgeJson(url) {
  try {
    const res = await fetch(url, {
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function fetchMonthForLang(month, lang) {
  if (lang && lang !== "zh") {
    const i18nUrl = `${DAILY_DIGEST_BASE}/data/daily-digest/months/${encodeURIComponent(lang)}/${encodeURIComponent(month)}.json`;
    const i18nData = await fetchEdgeJson(i18nUrl);
    if (i18nData && i18nData.days && typeof i18nData.days === "object") {
      return i18nData;
    }
  }
  const zhUrl = `${DAILY_DIGEST_BASE}/data/daily-digest/months/${encodeURIComponent(month)}.json`;
  const zhData = await fetchEdgeJson(zhUrl);
  return zhData && zhData.days && typeof zhData.days === "object" ? zhData : null;
}

function sliceMonthForTalent(monthJson, cutoffDay, matcher, outDays) {
  let matchedStreams = 0;
  const days = (monthJson && monthJson.days) || {};
  const dayKeys = Object.keys(days).sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));

  for (const dk of dayKeys) {
    if (dk < cutoffDay) continue;
    const dayObj = days[dk];
    if (!dayObj || typeof dayObj !== "object") continue;

    const ownedDayVids = new Set(matcher.vodSet);
    const matchedDayStreams = [];
    const dStreams = Array.isArray(dayObj.streams) ? dayObj.streams : [];
    for (const sr of dStreams) {
      if (!sr || sr.verification_status === "unverified") continue;
      const vid = sr.video_id || "";
      if (!(vid && matcher.vodSet.has(vid)) && !matcher.matchesName(sr.channel_name)) continue;
      if (vid) ownedDayVids.add(vid);
      matchedDayStreams.push(sr);
      matchedStreams += 1;
    }

    const matchedDayAnns = [];
    const dAnns = Array.isArray(dayObj.announcements) ? dayObj.announcements : [];
    for (const an of dAnns) {
      if (!an) continue;
      const vids = Array.isArray(an.video_ids) ? an.video_ids.filter(Boolean) : [];
      const names = Array.isArray(an.member_names) ? an.member_names.filter(Boolean) : [];
      const anyOwned = vids.some((v) => ownedDayVids.has(v));
      const allOwned = vids.length > 0 && vids.every((v) => ownedDayVids.has(v));
      const nameHit = names.some((n) => matcher.matchesName(n));
      if (!anyOwned && !nameHit) continue;
      if (!allOwned && names.length > 3) continue;
      const titleHit = matcher.matchesName(an.short_title || an.title || "");
      if (!anyOwned && !titleHit) continue;
      matchedDayAnns.push(an);
    }

    const matchedDayStories = [];
    const dStories = Array.isArray(dayObj.stories) ? dayObj.stories : [];
    for (const st of dStories) {
      if (!st) continue;
      const vids = Array.isArray(st.video_ids) ? st.video_ids.filter(Boolean) : [];
      const names = Array.isArray(st.member_names) ? st.member_names.filter(Boolean) : [];
      const anyOwned = vids.some((v) => ownedDayVids.has(v));
      const allOwned = vids.length > 0 && vids.every((v) => ownedDayVids.has(v));
      const nameHit = names.some((n) => matcher.matchesName(n));
      if (!anyOwned && !nameHit) continue;
      if (!(names.length <= 1 && (allOwned || names.length === 1))) continue;
      matchedDayStories.push(st);
    }

    if (matchedDayStreams.length || matchedDayAnns.length || matchedDayStories.length) {
      outDays[dk] = {
        target_day: dk,
        streams: matchedDayStreams,
        announcements: matchedDayAnns,
        stories: matchedDayStories,
      };
    }
  }
  return matchedStreams;
}

export async function handleTalentDigestApiRoute(request, url, ctx) {
  if (url.pathname !== "/api/daily-digest/talent") return null;

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, OPTIONS",
        "Access-Control-Max-Age": "86400",
      },
    });
  }
  if (request.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  const rawSlug = (url.searchParams.get("slug") || "").trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,40}$/.test(rawSlug)) {
    return new Response(JSON.stringify({ error: "Invalid slug" }), {
      status: 400,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
  const SLUG_ALIAS = { robocosan: "roboco" };
  const jsonSlug = SLUG_ALIAS[rawSlug] || rawSlug;
  const rawLang = (url.searchParams.get("lang") || "zh").trim().toLowerCase();
  const lang = rawLang === "en" || rawLang === "ja" ? rawLang : "zh";

  const cacheKeyUrl = `https://holodocchi.com/api/daily-digest/talent?slug=${encodeURIComponent(jsonSlug)}&lang=${lang}&cv=${CACHE_VERSION}`;
  const cacheKey = new Request(cacheKeyUrl, { method: "GET" });
  const cache = typeof caches !== "undefined" ? caches.default : null;

  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const h = new Headers(hit.headers);
      h.set("X-Digest-Cache", "HIT");
      return new Response(hit.body, { status: hit.status, headers: h });
    }
  }

  const today = taipeiDay();
  const todayDate = new Date(`${today}T00:00:00+08:00`);
  const dayOfMonth = Number(today.slice(8, 10)) || 15;
  const cutoffDay = taipeiDay(new Date(todayDate.getTime() - 30 * 86400000));
  const curMonth = today.slice(0, 7);
  const [cy, cm] = curMonth.split("-").map(Number);
  const prevMonth = cm === 1 ? `${cy - 1}-12` : `${cy}-${String(cm - 1).padStart(2, "0")}`;

  const needPrevUpfront = dayOfMonth <= 20;
  const [talentData, curMonthJson, prevMonthJsonEarly] = await Promise.all([
    fetchEdgeJson(`${TALENT_STATIC_BASE}/data/talent/${encodeURIComponent(jsonSlug)}.json`),
    fetchMonthForLang(curMonth, lang),
    needPrevUpfront ? fetchMonthForLang(prevMonth, lang) : Promise.resolve(null),
  ]);

  if (!talentData || !talentData.talent) {
    return new Response(JSON.stringify({ error: "Talent not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }

  const matcher = buildMatcher(talentData, jsonSlug);
  const outDays = {};
  const monthsLoaded = [];

  let curCount = 0;
  if (curMonthJson) {
    monthsLoaded.push(curMonth);
    curCount = sliceMonthForTalent(curMonthJson, cutoffDay, matcher, outDays);
  }

  let prevMonthJson = prevMonthJsonEarly;
  if (!prevMonthJson && curCount < 4) {
    prevMonthJson = await fetchMonthForLang(prevMonth, lang);
  }
  if (prevMonthJson) {
    monthsLoaded.push(prevMonth);
    sliceMonthForTalent(prevMonthJson, cutoffDay, matcher, outDays);
  }

  const t = talentData.talent || {};
  const payload = {
    schema_version: 1,
    kind: "holodocchi.talent_recent_digest",
    slug: rawSlug,
    lang,
    today,
    cutoff_day: cutoffDay,
    months_loaded: monthsLoaded,
    talent: {
      slug: t.slug || rawSlug,
      name_zh: t.name_zh || "",
      name_jp: t.name_jp || "",
      name_en: t.name_en || "",
      display_name: t.display_name || "",
      channel_name: t.channel_name || "",
      avatar_url: t.avatar_url || t.avatar_yt || "",
      theme: t.theme || {},
    },
    days: outDays,
  };

  const body = JSON.stringify(payload);
  const resHeaders = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "public, max-age=300, s-maxage=900",
    "Access-Control-Allow-Origin": "*",
    "X-Digest-Cache": "MISS",
  };
  const response = new Response(body, { status: 200, headers: resHeaders });

  if (cache && ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }
  return response;
}
