import {
  resolveAiOrSessionAuth,
  isSameOriginMutation,
  parseJsonBody,
  jsonResponse,
} from "./user-auth-api.js";

const TALENT_STATIC_BASE = "https://holoviewer-talent-static-assets.singlebagel.workers.dev";
const DAILY_DIGEST_BASE = "https://holoviewer-daily-digest-static-assets.singlebagel.workers.dev";
const VOD_SUBTITLE_BASE = "https://holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev";

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
const YEAR_RE = /^\d{4}$/;
const TALENT_SLUG_RE = /^[a-z][a-z0-9_-]{1,23}$/;

const DEFAULT_FIND_LIMIT = 10;
const MAX_FIND_LIMIT = 50;
const EDGE_CACHE_TTL_SEC = 300;

const KNOWN_TALENT_ZONES = [
  {
    slug: "ayame",
    channel_id: "UC7fk0CB07ly8oSl0aqKkqFg",
    name_zh: "百鬼綾目",
    name_jp: "百鬼あやめ",
    name_en: "Nakiri Ayame",
    aliases: [
      "ayame",
      "nakiri ayame",
      "nakiri",
      "nakiriayame",
      "10_nakiri_ayame",
      "百鬼綾目",
      "百鬼あやめ",
      "百鬼",
      "大小姐",
      "百鬼大小姐",
      "阿鬼",
      "余",
      "お嬢",
      "なきりあやめ",
      "yodayo",
    ],
  },
  {
    slug: "roboco",
    channel_id: "UCDqI2jOz0weumE8s7paEk6g",
    name_zh: "蘿蔔子",
    name_jp: "ロボ子さん",
    name_en: "Robocosan",
    aliases: [
      "roboco",
      "robocosan",
      "roboco-san",
      "02_roboco",
      "02_roboco_san",
      "蘿蔔子",
      "ロボ子さん",
      "ロボ子",
      "ろぼこ",
      "rbc",
      "高性能",
    ],
  },
  {
    slug: "pekora",
    channel_id: "UC1DCedRgGHBdm81E1llLhOQ",
    name_zh: "兔田佩克拉",
    name_jp: "兎田ぺこら",
    name_en: "Usada Pekora",
    aliases: [
      "pekora",
      "usada pekora",
      "usada",
      "usadapekora",
      "16_usada_pekora",
      "兔田佩克拉",
      "兎田ぺこら",
      "佩克拉",
      "ぺこら",
      "ぺこーら",
      "兔子",
      "族長",
      "peko",
    ],
  },
  {
    slug: "subaru",
    channel_id: "UCvzGlP9oQwU--Y0r9id_jnA",
    name_zh: "大空昴",
    name_jp: "大空スバル",
    name_en: "Oozora Subaru",
    aliases: [
      "subaru",
      "oozora subaru",
      "oozora",
      "oozorasubaru",
      "12_oozora_subaru",
      "大空昴",
      "大空スバル",
      "スバル",
      "すばる",
      "486",
      "鴨鴨",
      "鴨子",
      "shuba",
    ],
  },
];

const ALLOWED_CATEGORIES = [
  "game",
  "zatsudan",
  "singing",
  "event",
  "music_original",
  "music_cover",
  "non_live_special",
  "shorts",
  "collab",
];

const CATEGORY_ALIAS_MAP = new Map([
  ["game", "game"],
  ["games", "game"],
  ["gaming", "game"],
  ["遊戲", "game"],
  ["ゲーム", "game"],
  ["實況", "game"],
  ["遊戲實況", "game"],
  ["zatsudan", "zatsudan"],
  ["talk", "zatsudan"],
  ["chat", "zatsudan"],
  ["chatting", "zatsudan"],
  ["asmr", "zatsudan"],
  ["雜談", "zatsudan"],
  ["雑談", "zatsudan"],
  ["閒聊", "zatsudan"],
  ["singing", "singing"],
  ["karaoke", "singing"],
  ["music", "singing"],
  ["song", "singing"],
  ["歌回", "singing"],
  ["歌枠", "singing"],
  ["唱歌", "singing"],
  ["歌", "singing"],
  ["event", "event"],
  ["events", "event"],
  ["special", "event"],
  ["milestone", "event"],
  ["watchalong", "event"],
  ["企劃", "event"],
  ["活動", "event"],
  ["紀念", "event"],
  ["生日", "event"],
  ["週年", "event"],
  ["同時視聽", "event"],
  ["重大發表", "event"],
  ["music_original", "music_original"],
  ["original", "music_original"],
  ["原創", "music_original"],
  ["原創曲", "music_original"],
  ["オリ曲", "music_original"],
  ["music_cover", "music_cover"],
  ["cover", "music_cover"],
  ["翻唱", "music_cover"],
  ["翻唱曲", "music_cover"],
  ["歌ってみた", "music_cover"],
  ["non_live_special", "non_live_special"],
  ["special_video", "non_live_special"],
  ["企劃影片", "non_live_special"],
  ["非直播", "non_live_special"],
  ["shorts", "shorts"],
  ["short", "shorts"],
  ["短片", "shorts"],
  ["collab", "collab"],
  ["collabs", "collab"],
  ["連動", "collab"],
  ["多人連動", "collab"],
  ["コラボ", "collab"],
]);

function aiJsonResponse(data, status = 200, extraHeaders = {}) {
  return jsonResponse(data, status, {
    "access-control-allow-origin": "*",
    ...extraHeaders,
  });
}

function cachedPublicJsonResponse(data, maxAgeSec = EDGE_CACHE_TTL_SEC, isHead = false) {
  return new Response(isHead ? null : JSON.stringify(data), {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": `public, max-age=${maxAgeSec}`,
      "x-content-type-options": "nosniff",
      "access-control-allow-origin": "*",
    },
  });
}

function corsPreflightResponse(methods) {
  return new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": methods,
      "access-control-allow-headers": "Authorization, Content-Type, X-HoloDocchi-Token",
      "access-control-max-age": "86400",
    },
  });
}

function normText(s) {
  return String(s || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function cleanText(val, maxLen) {
  return String(val || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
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

function recentYmList(todayYmd, count = 2) {
  const [yStr, mStr] = String(todayYmd || "2026-12-28").split("-");
  let y = Number(yStr) || 2026;
  let m = Number(mStr) || 12;
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(`${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m < 1) {
      m = 12;
      y -= 1;
    }
  }
  return out;
}

function normalizeCategoryParam(rawCategory) {
  const key = normText(rawCategory);
  if (!key || key === "all") return { category: "", error: false };
  const mapped = CATEGORY_ALIAS_MAP.get(key);
  if (mapped) return { category: mapped, error: false };
  return { category: "", error: true };
}

function mapDailyProgramTypeToCategory(programType, streamTitle = "") {
  const pt = normText(programType);
  const title = normText(streamTitle);
  if (pt.includes("short") || title.includes("#shorts")) return "shorts";
  if (pt === "music_video") {
    if (title.includes("original") || title.includes("オリジナル") || title.includes("オリ曲")) {
      return "music_original";
    }
    return "music_cover";
  }
  if (pt.includes("karaoke") || pt === "music") return "singing";
  if (pt.includes("game") || pt.includes("gaming") || pt.includes("ttrpg")) return "game";
  if (
    pt.includes("zatsudan") ||
    pt.includes("talk") ||
    pt.includes("radio") ||
    pt === "asmr" ||
    pt === "drawing"
  ) {
    return "zatsudan";
  }
  if (
    pt.includes("event") ||
    pt.includes("birthday") ||
    pt.includes("anniversary") ||
    pt.includes("announcement") ||
    pt.includes("variety") ||
    pt.includes("watchalong") ||
    pt.includes("milestone") ||
    pt.includes("news") ||
    pt.includes("sponsored") ||
    pt === "pr" ||
    pt === "collab" ||
    pt.includes("premiere")
  ) {
    return "event";
  }
  if (title.includes("歌枠") || title.includes("karaoke") || title.includes("歌回")) return "singing";
  if (title.includes("雑談") || title.includes("雜談") || title.includes("zatsudan")) return "zatsudan";
  return "event";
}

function stripChannelSuffix(channelName) {
  return cleanText(
    String(channelName || "")
      .replace(/\s*(?:Ch\.?|Channel)\s*(?:[-/｜|・]\s*)?(?:hololive|HOLOSTARS).*$/i, "")
      .replace(/\s*Ch\.?$/i, ""),
    60
  );
}

function matchKnownTalent(rawQuery, channelIdHint = "") {
  if (channelIdHint) {
    const byCid = KNOWN_TALENT_ZONES.find((t) => t.channel_id === channelIdHint);
    if (byCid) return byCid;
  }
  const q = normText(rawQuery);
  if (!q) return null;
  if (CHANNEL_ID_RE.test(String(rawQuery || "").trim())) {
    return KNOWN_TALENT_ZONES.find((t) => t.channel_id === String(rawQuery).trim()) || null;
  }
  for (const t of KNOWN_TALENT_ZONES) {
    if (t.aliases.some((a) => normText(a) === q)) return t;
  }
  for (const t of KNOWN_TALENT_ZONES) {
    if (t.aliases.some((a) => normText(a).includes(q) || (q.length >= 2 && q.includes(normText(a))))) {
      return t;
    }
  }
  return null;
}

async function resolveMemberSpec(rawMember, url, env) {
  const trimmed = String(rawMember || "").trim();
  if (!trimmed) return null;

  const directKnown = matchKnownTalent(trimmed);
  if (directKnown) {
    return {
      found: true,
      knownTalent: directKnown,
      slug: directKnown.slug,
      channel_id: directKnown.channel_id,
      display_name: directKnown.name_zh,
      match_terms: Array.from(
        new Set([directKnown.name_zh, directKnown.name_jp, directKnown.name_en, ...directKnown.aliases].map(normText))
      ).filter(Boolean),
    };
  }

  let assetChannelId = CHANNEL_ID_RE.test(trimmed) ? trimmed : "";
  let assetCanonical = "";
  const assetTerms = new Set([normText(trimmed)]);

  if (env?.ASSETS && typeof env.ASSETS.fetch === "function") {
    const q = normText(trimmed);
    const [aliasRes, musicRes] = await Promise.allSettled([
      env.ASSETS.fetch(new Request(new URL("/data/search/member-aliases.v1.json", url.origin))).then((r) =>
        r.ok ? r.json() : null
      ),
      env.ASSETS.fetch(new Request(new URL("/music/v1/index/members.json", url.origin))).then((r) =>
        r.ok ? r.json() : null
      ),
    ]);
    const aliasData = aliasRes.status === "fulfilled" ? aliasRes.value : null;
    const musicData = musicRes.status === "fulfilled" ? musicRes.value : null;

    const matchEntry = (membersList, exactOnly) => {
      for (const m of Array.isArray(membersList) ? membersList : []) {
        if (!m?.channel_id) continue;
        const rawAliases = Array.isArray(m.aliases)
          ? m.aliases
              .filter((a) => (typeof a === "string" ? Boolean(a) : a && a.enabled !== false))
              .map((a) => (typeof a === "string" ? a : a.value))
          : [];
        const names = [m.canonical_name, m.display_name, ...rawAliases].filter(Boolean);
        const hit = assetChannelId
          ? m.channel_id === assetChannelId
          : exactOnly
            ? names.some((n) => normText(n) === q)
            : names.some((n) => normText(n).includes(q));
        if (hit) {
          assetChannelId = m.channel_id;
          assetCanonical = assetCanonical || m.canonical_name || m.display_name || trimmed;
          names.forEach((n) => assetTerms.add(normText(n)));
          return true;
        }
      }
      return false;
    };

    if (!matchEntry(aliasData?.members, true)) {
      if (!matchEntry(musicData?.members, true)) {
        matchEntry(aliasData?.members, false);
      }
    } else {
      matchEntry(musicData?.members, true);
    }
  }

  const viaChannelKnown = assetChannelId ? matchKnownTalent("", assetChannelId) : null;
  if (viaChannelKnown) {
    viaChannelKnown.aliases.forEach((a) => assetTerms.add(normText(a)));
    assetTerms.add(normText(viaChannelKnown.name_zh));
    assetTerms.add(normText(viaChannelKnown.name_jp));
    assetTerms.add(normText(viaChannelKnown.name_en));
    return {
      found: true,
      knownTalent: viaChannelKnown,
      slug: viaChannelKnown.slug,
      channel_id: viaChannelKnown.channel_id,
      display_name: viaChannelKnown.name_zh,
      match_terms: Array.from(assetTerms).filter(Boolean),
    };
  }

  const candidateSlug = TALENT_SLUG_RE.test(normText(trimmed)) ? normText(trimmed) : "";
  return {
    found: Boolean(assetChannelId || candidateSlug),
    knownTalent: null,
    slug: candidateSlug || null,
    channel_id: assetChannelId || null,
    display_name: assetCanonical || trimmed,
    match_terms: Array.from(assetTerms).filter(Boolean),
  };
}

async function expandSearchTokenGroups(rawQ, url, env) {
  const tokens = normText(rawQ).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  let groups = [];
  if (env?.ASSETS && typeof env.ASSETS.fetch === "function") {
    try {
      const res = await env.ASSETS.fetch(
        new Request(new URL("/assets/search/history-content-aliases.v1.json", url.origin))
      );
      if (res.ok) {
        const data = await res.json();
        groups = (Array.isArray(data?.groups) ? data.groups : [])
          .map((g) => (Array.isArray(g) ? g.map(normText).filter(Boolean) : []))
          .filter((g) => g.length > 1);
      }
    } catch {
      groups = [];
    }
  }
  const whole = tokens.join(" ");
  for (const grp of groups) {
    if (grp.includes(whole)) return [grp];
  }
  return tokens.map((tok) => {
    const set = new Set([tok]);
    for (const grp of groups) {
      if (grp.includes(tok)) grp.forEach((a) => set.add(a));
    }
    return Array.from(set);
  });
}

async function fetchStaticJson(targetUrl, timeoutMs = 4500) {
  try {
    const res = await fetch(targetUrl, {
      headers: { accept: "application/json", "user-agent": "HoloDocchi-AI-SearchOps/1.0" },
      cf: { cacheEverything: true, cacheTtl: EDGE_CACHE_TTL_SEC },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function loadChaptersMap() {
  const data = await fetchStaticJson(`${VOD_SUBTITLE_BASE}/data/chapters/index.json`, 4000);
  const map = new Map();
  if (Array.isArray(data?.videos)) {
    for (const row of data.videos) {
      const vid = String(row?.video_id || "").trim();
      if (VIDEO_ID_RE.test(vid)) {
        map.set(vid, Math.max(1, Number(row?.chapter_count || 1)));
      }
    }
  }
  return map;
}

function collectStreamsFromTalentJson(talentData, fallbackInfo, chapterMap) {
  if (!talentData || typeof talentData !== "object") return [];
  const tMeta = talentData.talent || {};
  const slug = String(tMeta.slug || fallbackInfo?.slug || "").trim() || null;
  const channelId = String(tMeta.channel_id || fallbackInfo?.channel_id || "").trim() || null;
  const memberName =
    cleanText(tMeta.name_zh || tMeta.name_jp || fallbackInfo?.name_zh || slug || "Hololive", 60);
  const memberNameJp = cleanText(tMeta.name_jp || fallbackInfo?.name_jp || "", 60);
  const memberNameEn = cleanText(tMeta.name_en || fallbackInfo?.name_en || "", 60);

  const out = [];

  const pushEntry = (raw, forcedCategory) => {
    const vid = String(raw?.id || raw?.video_id || "").trim();
    if (!VIDEO_ID_RE.test(vid)) return;
    const date = String(raw?.date || "").trim();
    const year = String(raw?.year || (date.length >= 4 ? date.slice(0, 4) : "")).trim();
    const durNum = Number(raw?.duration);
    const durationSec = Number.isFinite(durNum) && durNum >= 0 ? Math.round(durNum) : null;
    const category = forcedCategory || String(raw?.category || "event").trim();
    const subTags = Array.isArray(raw?.sub_tags) ? raw.sub_tags.filter(Boolean) : [];
    const collabs = Array.isArray(raw?.collabs) ? raw.collabs.filter(Boolean) : [];
    const trackTitles = Array.isArray(raw?.tracks)
      ? raw.tracks.map((tr) => `${tr?.title || ""} ${tr?.artist || ""}`.trim()).filter(Boolean)
      : [];
    const chapterCount = chapterMap.get(vid) || 0;

    out.push({
      video_id: vid,
      title: cleanText(raw?.title || "", 200),
      member: memberName,
      member_jp: memberNameJp || null,
      member_slug: slug,
      channel_id: channelId,
      date: date || null,
      year: YEAR_RE.test(year) ? year : null,
      category,
      duration_sec: durationSec,
      viewer_url: `/viewer/?v=${vid}`,
      has_chapters: chapterCount > 0,
      chapter_count: chapterCount,
      has_subtitles: Boolean(raw?.has_zh_sub || chapterCount > 0),
      summary: raw?.summary_zh ? cleanText(raw.summary_zh, 240) : null,
      game_id: raw?.game_id || null,
      game_name: raw?.game_name || null,
      game_genre: raw?.game_genre || null,
      sub_tags: subTags,
      collabs,
      is_milestone: Boolean(raw?.is_milestone),
      source: "talent_archive",
      _search_title: normText(raw?.title || ""),
      _search_meta: normText(
        [
          memberName,
          memberNameJp,
          memberNameEn,
          slug || "",
          raw?.game_name || "",
          raw?.game_id || "",
          ...subTags,
          ...collabs,
        ].join(" ")
      ),
      _search_body: normText([raw?.summary_zh || "", ...trackTitles].join(" ")),
      _is_collab: collabs.length > 0 || subTags.some((st) => String(st).includes("連動")),
    });
  };

  for (const v of Array.isArray(talentData.vods) ? talentData.vods : []) {
    pushEntry(v, "");
  }
  for (const mv of Array.isArray(talentData.music_videos) ? talentData.music_videos : []) {
    pushEntry(mv, mv?.kind === "original" ? "music_original" : "music_cover");
  }
  for (const nl of Array.isArray(talentData.non_live_videos) ? talentData.non_live_videos : []) {
    pushEntry(nl, nl?.kind === "shorts" ? "shorts" : "non_live_special");
  }

  return out;
}

function collectStreamsFromDailyMonth(monthData, chapterMap) {
  if (!monthData || typeof monthData?.days !== "object" || !monthData.days) return [];
  const out = [];
  const dayKeys = Object.keys(monthData.days).sort((a, b) => b.localeCompare(a));

  for (const dayKey of dayKeys) {
    const dayObj = monthData.days[dayKey];
    const streams = Array.isArray(dayObj?.streams) ? dayObj.streams : [];
    for (const s of streams) {
      const vid = String(s?.video_id || "").trim();
      if (!VIDEO_ID_RE.test(vid)) continue;

      const rawChannelName = String(s?.channel_name || "").trim();
      const known = matchKnownTalent(stripChannelSuffix(rawChannelName)) || matchKnownTalent(rawChannelName);
      const memberLabel = known
        ? known.name_zh
        : stripChannelSuffix(rawChannelName) || rawChannelName || "Hololive";

      const startMs = Date.parse(String(s?.actual_start || ""));
      const endMs = Date.parse(String(s?.actual_end || ""));
      const durationSec =
        Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
          ? Math.round((endMs - startMs) / 1000)
          : null;

      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(dayKey)
        ? dayKey
        : /^\d{4}-\d{2}-\d{2}/.test(String(s?.actual_start || ""))
          ? String(s.actual_start).slice(0, 10)
          : null;
      const yearStr = dateStr ? dateStr.slice(0, 4) : null;
      const title = cleanText(s?.stream_title || s?.title || "", 200);
      const category = mapDailyProgramTypeToCategory(s?.program_type, title);
      const topics = Array.isArray(s?.topics) ? s.topics.filter(Boolean) : [];
      const setlistText = Array.isArray(s?.setlist)
        ? s.setlist.map((tr) => (typeof tr === "string" ? tr : tr?.title || "")).filter(Boolean)
        : [];
      const chapterCount = chapterMap.get(vid) || 0;
      const ptNorm = normText(s?.program_type || "");

      out.push({
        video_id: vid,
        title,
        member: memberLabel,
        member_jp: known ? known.name_jp : null,
        member_slug: known ? known.slug : null,
        channel_id: known ? known.channel_id : null,
        date: dateStr,
        year: yearStr,
        category,
        duration_sec: durationSec,
        viewer_url: `/viewer/?v=${vid}`,
        has_chapters: chapterCount > 0,
        chapter_count: chapterCount,
        has_subtitles: chapterCount > 0,
        summary: s?.summary ? cleanText(s.summary, 240) : null,
        game_id: null,
        game_name: null,
        game_genre: null,
        sub_tags: topics,
        collabs: [],
        is_milestone: ptNorm.includes("birthday") || ptNorm.includes("anniversary") || ptNorm === "milestone",
        source: "daily_digest",
        _raw_channel: normText(rawChannelName),
        _search_title: normText(title),
        _search_meta: normText([memberLabel, rawChannelName, ...topics].join(" ")),
        _search_body: normText([s?.summary || "", ...setlistText].join(" ")),
        _is_collab: ptNorm.includes("collab") || topics.some((tp) => String(tp).includes("連動")),
      });
    }
  }
  return out;
}

function scoreCandidate(item, rawQueryNorm, tokenGroups) {
  if (tokenGroups.length === 0) return 1;
  const fullBlob = `${item._search_title} ${item._search_meta} ${item._search_body}`;
  for (const grp of tokenGroups) {
    if (!grp.some((alias) => fullBlob.includes(alias))) {
      return 0;
    }
  }
  let score = 10;
  if (rawQueryNorm && item._search_title.includes(rawQueryNorm)) {
    score += 30;
  }
  let titleHits = 0;
  let metaHits = 0;
  for (const grp of tokenGroups) {
    if (grp.some((alias) => item._search_title.includes(alias))) titleHits += 1;
    else if (grp.some((alias) => item._search_meta.includes(alias))) metaHits += 1;
  }
  score += titleHits * 10 + metaHits * 5;
  if (item.has_chapters) score += 2;
  return score;
}

function stripInternalFields(item) {
  const {
    _raw_channel,
    _search_title,
    _search_meta,
    _search_body,
    _is_collab,
    ...cleanItem
  } = item;
  return cleanItem;
}

async function handleFindStream(request, env, url, ctx) {
  const isHead = request.method === "HEAD";
  const rawQ = String(url.searchParams.get("q") || "").trim();
  const rawMember = String(url.searchParams.get("member") || "").trim();
  const rawCategory = String(url.searchParams.get("category") || "").trim();
  const rawYear = String(url.searchParams.get("year") || "").trim();
  const onlyChapters =
    url.searchParams.get("has_chapters") === "1" || url.searchParams.get("has_chapters") === "true";
  const onlySubtitles =
    url.searchParams.get("has_subtitles") === "1" || url.searchParams.get("has_subtitles") === "true";

  if (rawYear && !YEAR_RE.test(rawYear)) {
    return aiJsonResponse(
      { error: "invalid_year", hint: "year 必須為 4 位數西元年，例如 2026。" },
      400
    );
  }

  const { category, error: invalidCategory } = normalizeCategoryParam(rawCategory);
  if (invalidCategory) {
    return aiJsonResponse(
      {
        error: "invalid_category",
        allowed_categories: ALLOWED_CATEGORIES,
        hint: `category 支援：${ALLOWED_CATEGORIES.join(", ")}（亦支援中文別名如 遊戲、雜談、歌回、企劃、連動）。`,
      },
      400
    );
  }

  const rawLimit = Number(url.searchParams.get("limit") ?? DEFAULT_FIND_LIMIT);
  const limit =
    Number.isFinite(rawLimit) && rawLimit >= 1
      ? Math.min(MAX_FIND_LIMIT, Math.floor(rawLimit))
      : DEFAULT_FIND_LIMIT;
  const rawOffset = Number(url.searchParams.get("offset") ?? 0);
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? Math.floor(rawOffset) : 0;

  const cache = typeof caches !== "undefined" && caches?.default ? caches.default : null;
  const cacheKeyUrl = `${url.origin}/ai/v1/find-stream.json?q=${encodeURIComponent(normText(rawQ))}&m=${encodeURIComponent(normText(rawMember))}&c=${encodeURIComponent(category)}&y=${encodeURIComponent(rawYear)}&ch=${onlyChapters ? 1 : 0}&sub=${onlySubtitles ? 1 : 0}&o=${offset}&l=${limit}`;
  const cacheKey = new Request(cacheKeyUrl, { method: "GET" });

  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        return isHead ? new Response(null, { status: hit.status, headers: hit.headers }) : hit;
      }
    } catch {}
  }

  const todayYmd = taipeiTodayYmd();
  const currentYear = todayYmd.slice(0, 4);
  const recentMonths = recentYmList(todayYmd, 2).filter((ym) => (!rawYear ? true : ym.startsWith(rawYear)));

  const [memberSpec, tokenGroups, chapterMap] = await Promise.all([
    rawMember ? resolveMemberSpec(rawMember, url, env) : Promise.resolve(null),
    rawQ ? expandSearchTokenGroups(rawQ, url, env) : Promise.resolve([]),
    loadChaptersMap(),
  ]);

  const candidatesById = new Map();
  const sourcesUsed = [];
  let upstreamFetchAttempted = 0;
  let upstreamFetchSucceeded = 0;

  const addCandidate = (entry) => {
    if (!candidatesById.has(entry.video_id)) {
      candidatesById.set(entry.video_id, entry);
    }
  };

  if (memberSpec) {
    let loadedTalentJson = false;
    if (memberSpec.slug) {
      upstreamFetchAttempted += 1;
      const tJson = await fetchStaticJson(`${TALENT_STATIC_BASE}/data/talent/${memberSpec.slug}.json`, 4500);
      if (tJson) {
        upstreamFetchSucceeded += 1;
        loadedTalentJson = true;
        sourcesUsed.push(`talent:${memberSpec.slug}`);
        for (const item of collectStreamsFromTalentJson(tJson, memberSpec.knownTalent, chapterMap)) {
          addCandidate(item);
        }
      }
    }

    const monthsToScan = loadedTalentJson
      ? !rawYear || rawYear === currentYear
        ? recentMonths.slice(0, 1)
        : []
      : recentMonths;

    if (monthsToScan.length > 0) {
      upstreamFetchAttempted += monthsToScan.length;
      const monthPayloads = await Promise.all(
        monthsToScan.map((ym) => fetchStaticJson(`${DAILY_DIGEST_BASE}/data/daily-digest/months/${ym}.json`, 5000))
      );
      for (let i = 0; i < monthPayloads.length; i++) {
        const mData = monthPayloads[i];
        if (!mData) continue;
        upstreamFetchSucceeded += 1;
        sourcesUsed.push(`daily_digest:${monthsToScan[i]}`);
        for (const item of collectStreamsFromDailyMonth(mData, chapterMap)) {
          const matchesMember =
            (memberSpec.channel_id && item.channel_id && item.channel_id === memberSpec.channel_id) ||
            (memberSpec.slug && item.member_slug && item.member_slug === memberSpec.slug) ||
            memberSpec.match_terms.some(
              (term) =>
                term &&
                (normText(item.member).includes(term) ||
                  (item._raw_channel && item._raw_channel.includes(term)) ||
                  (term.length >= 2 && item._search_title.includes(term)))
            );
          if (matchesMember) addCandidate(item);
        }
      }
    }
  } else {
    const talentPromises = KNOWN_TALENT_ZONES.map(async (tz) => ({
      tz,
      data: await fetchStaticJson(`${TALENT_STATIC_BASE}/data/talent/${tz.slug}.json`, 4500),
    }));
    const monthsToScan = !rawYear || rawYear === currentYear ? recentMonths.slice(0, 1) : [];
    const monthPromises = monthsToScan.map(async (ym) => ({
      ym,
      data: await fetchStaticJson(`${DAILY_DIGEST_BASE}/data/daily-digest/months/${ym}.json`, 5000),
    }));

    upstreamFetchAttempted += KNOWN_TALENT_ZONES.length + monthsToScan.length;
    const [talentLoaded, monthLoaded] = await Promise.all([
      Promise.all(talentPromises),
      Promise.all(monthPromises),
    ]);

    for (const { tz, data } of talentLoaded) {
      if (!data) continue;
      upstreamFetchSucceeded += 1;
      sourcesUsed.push(`talent:${tz.slug}`);
      for (const item of collectStreamsFromTalentJson(data, tz, chapterMap)) {
        addCandidate(item);
      }
    }
    for (const { ym, data } of monthLoaded) {
      if (!data) continue;
      upstreamFetchSucceeded += 1;
      sourcesUsed.push(`daily_digest:${ym}`);
      for (const item of collectStreamsFromDailyMonth(data, chapterMap)) {
        addCandidate(item);
      }
    }
  }

  const rawQueryNorm = normText(rawQ);
  const matched = [];

  for (const item of candidatesById.values()) {
    if (rawYear && item.year !== rawYear) continue;
    if (category) {
      if (category === "collab") {
        if (!item._is_collab) continue;
      } else if (item.category !== category) {
        continue;
      }
    }
    if (onlyChapters && !item.has_chapters) continue;
    if (onlySubtitles && !item.has_subtitles) continue;

    const score = scoreCandidate(item, rawQueryNorm, tokenGroups);
    if (score <= 0) continue;
    matched.push({ item, score });
  }

  matched.sort((a, b) => {
    if (tokenGroups.length > 0 && b.score !== a.score) {
      return b.score - a.score;
    }
    const da = a.item.date || "";
    const db = b.item.date || "";
    if (db !== da) return db.localeCompare(da);
    return b.score - a.score;
  });

  const totalMatches = matched.length;
  const sliced = matched.slice(offset, offset + limit).map((x) => stripInternalFields(x.item));
  const isUpstreamError = upstreamFetchAttempted > 0 && upstreamFetchSucceeded === 0;

  const payload = {
    ok: !isUpstreamError,
    schema_version: 1,
    status: isUpstreamError ? "upstream_error" : sliced.length > 0 ? "ok" : "not_found",
    query: {
      q: rawQ || null,
      member: rawMember || null,
      resolved_member: memberSpec ? memberSpec.display_name : null,
      member_slug: memberSpec?.slug || null,
      channel_id: memberSpec?.channel_id || null,
      category: category || null,
      year: rawYear || null,
      has_chapters: onlyChapters || null,
      has_subtitles: onlySubtitles || null,
      offset,
      limit,
    },
    sources_scanned: sourcesUsed,
    total_matches: totalMatches,
    result_count: sliced.length,
    next_offset: offset + sliced.length < totalMatches ? offset + sliced.length : null,
    results: sliced,
    navigate_tip: "可將任一筆 viewer_url 直接傳入 POST /ai/v1/navigate { \"url\": viewer_url } 開啟播放。",
  };

  if (isUpstreamError) {
    return aiJsonResponse(payload, 502);
  }

  const res = cachedPublicJsonResponse(payload, EDGE_CACHE_TTL_SEC, false);
  if (cache) {
    try {
      const putTask = cache.put(cacheKey, res.clone());
      if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(putTask);
      else await putTask;
    } catch {}
  }

  return isHead ? new Response(null, { status: res.status, headers: res.headers }) : res;
}

async function requireAiUserAuth(request, env, url, isMutation) {
  const auth = await resolveAiOrSessionAuth(request, env);
  if (auth.invalidToken) {
    return {
      errorResponse: aiJsonResponse(
        {
          error: "invalid_ai_token",
          hint: "AI Token 無效、已過期或已撤銷，請至 https://holodocchi.com/me/ 重新產生。",
        },
        401
      ),
    };
  }
  if (!auth.userId) {
    return {
      errorResponse: aiJsonResponse(
        {
          error: "unauthorized",
          hint: "請帶入 Authorization: Bearer <AI Token>（可於 https://holodocchi.com/me/ 產生），或於已登入的同源瀏覽器分頁呼叫。",
        },
        401
      ),
    };
  }
  if (isMutation && auth.authMethod === "session" && !isSameOriginMutation(request, url)) {
    return {
      errorResponse: aiJsonResponse({ error: "forbidden_origin" }, 403),
    };
  }
  return { auth };
}

function validateFavoriteTarget(rawType, rawId) {
  const targetType = String(rawType || "").trim();
  if (targetType !== "video" && targetType !== "channel") {
    return {
      error: "invalid_target_type",
      hint: 'target_type 必須為 "video" 或 "channel"。',
    };
  }
  const targetId = String(rawId || "").trim();
  if (targetType === "video" && !VIDEO_ID_RE.test(targetId)) {
    return {
      error: "invalid_target_id",
      hint: "target_type 為 video 時，target_id 必須為 11 碼 YouTube 影片 ID。",
    };
  }
  if (targetType === "channel" && !CHANNEL_ID_RE.test(targetId)) {
    return {
      error: "invalid_target_id",
      hint: "target_type 為 channel 時，target_id 必須為 UC 開頭的 24 碼 YouTube 頻道 ID。",
    };
  }
  return { targetType, targetId };
}

function serializeFavoriteRow(row) {
  let meta = {};
  try {
    const parsed = JSON.parse(row.meta_json || "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) meta = parsed;
  } catch {
    meta = {};
  }
  const isVideo = row.target_type === "video";
  return {
    target_type: row.target_type,
    target_id: row.target_id,
    is_primary: Boolean(row.is_primary),
    meta,
    viewer_url: isVideo ? `/viewer/?v=${row.target_id}` : null,
    created_at: Number(row.created_at || 0),
  };
}

async function handleListAiFavorites(request, env, url) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  const { auth, errorResponse } = await requireAiUserAuth(request, env, url, false);
  if (errorResponse) return errorResponse;

  const rawType = String(url.searchParams.get("type") || url.searchParams.get("target_type") || "").trim();
  if (rawType && rawType !== "all" && rawType !== "video" && rawType !== "channel") {
    return aiJsonResponse(
      {
        error: "invalid_type",
        hint: "type 查詢參數僅支援 video 或 channel（省略則回傳全部收藏）。",
      },
      400
    );
  }

  const filterType = rawType === "video" || rawType === "channel" ? rawType : "";
  const res = filterType
    ? await env.USER_DB.prepare(
        `SELECT target_type, target_id, is_primary, meta_json, created_at
         FROM favorites
         WHERE user_id = ? AND target_type = ?
         ORDER BY is_primary DESC, created_at DESC`
      )
        .bind(auth.userId, filterType)
        .all()
    : await env.USER_DB.prepare(
        `SELECT target_type, target_id, is_primary, meta_json, created_at
         FROM favorites
         WHERE user_id = ?
         ORDER BY is_primary DESC, created_at DESC`
      )
        .bind(auth.userId)
        .all();

  const favorites = (res.results || []).map(serializeFavoriteRow);
  const primaryEntry = favorites.find((f) => f.target_type === "channel" && f.is_primary) || null;
  const channelCount = favorites.filter((f) => f.target_type === "channel").length;
  const videoCount = favorites.filter((f) => f.target_type === "video").length;

  return aiJsonResponse({
    ok: true,
    auth_method: auth.authMethod,
    filter_type: filterType || "all",
    primary_channel_id: primaryEntry ? primaryEntry.target_id : null,
    counts: {
      total: favorites.length,
      channels: channelCount,
      videos: videoCount,
    },
    favorites,
  });
}

async function handleUpsertAiFavorite(request, env, url) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  const { auth, errorResponse } = await requireAiUserAuth(request, env, url, true);
  if (errorResponse) return errorResponse;

  const body = await parseJsonBody(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return aiJsonResponse({ error: "invalid_json" }, 400);
  }

  const validated = validateFavoriteTarget(body.target_type, body.target_id);
  if (validated.error) {
    return aiJsonResponse({ error: validated.error, hint: validated.hint }, 400);
  }
  const { targetType, targetId } = validated;

  const hasExplicitPrimary = body.is_primary !== undefined && body.is_primary !== null;
  if (hasExplicitPrimary && targetType === "video" && Boolean(body.is_primary)) {
    return aiJsonResponse(
      {
        error: "invalid_is_primary",
        hint: "僅頻道收藏（target_type = channel）可設為主推（is_primary: true）。",
      },
      400
    );
  }

  const isPrimaryInt = targetType === "channel" && Boolean(body.is_primary) ? 1 : 0;

  const metaObj = {};
  if (body.meta !== undefined && body.meta !== null) {
    if (typeof body.meta !== "object" || Array.isArray(body.meta)) {
      return aiJsonResponse({ error: "invalid_meta", hint: "meta 必須為 JSON 物件。" }, 400);
    }
    const videoTitle = cleanText(body.meta.video_title || body.meta.title || "", 180);
    const channelName = cleanText(body.meta.channel_name || body.meta.name || "", 100);
    const rawCid =
      body.meta.channel_id !== undefined && body.meta.channel_id !== null
        ? String(body.meta.channel_id).trim()
        : "";
    if (rawCid && !CHANNEL_ID_RE.test(rawCid)) {
      return aiJsonResponse(
        {
          error: "invalid_channel_id",
          hint: "meta.channel_id 必須為 UC 開頭的 24 碼 YouTube 頻道 ID。",
        },
        400
      );
    }
    if (videoTitle) metaObj.video_title = videoTitle;
    if (rawCid) metaObj.channel_id = rawCid;
    if (channelName) metaObj.channel_name = channelName;
  }

  const now = Math.floor(Date.now() / 1000);
  const metaJson = JSON.stringify(metaObj);
  const stmts = [];

  if (isPrimaryInt === 1 && targetType === "channel") {
    stmts.push(
      env.USER_DB.prepare(
        "UPDATE favorites SET is_primary = 0 WHERE user_id = ? AND target_type = 'channel'"
      ).bind(auth.userId)
    );
  }

  if (hasExplicitPrimary) {
    stmts.push(
      env.USER_DB.prepare(
        `INSERT INTO favorites (user_id, target_type, target_id, is_primary, meta_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, target_type, target_id) DO UPDATE SET
           is_primary = excluded.is_primary,
           meta_json = CASE WHEN excluded.meta_json != '{}' THEN excluded.meta_json ELSE favorites.meta_json END`
      ).bind(auth.userId, targetType, targetId, isPrimaryInt, metaJson, now)
    );
  } else {
    stmts.push(
      env.USER_DB.prepare(
        `INSERT INTO favorites (user_id, target_type, target_id, is_primary, meta_json, created_at)
         VALUES (?, ?, ?, 0, ?, ?)
         ON CONFLICT(user_id, target_type, target_id) DO UPDATE SET
           meta_json = CASE WHEN excluded.meta_json != '{}' THEN excluded.meta_json ELSE favorites.meta_json END`
      ).bind(auth.userId, targetType, targetId, metaJson, now)
    );
  }

  await env.USER_DB.batch(stmts);

  const savedRow = await env.USER_DB.prepare(
    "SELECT target_type, target_id, is_primary, meta_json, created_at FROM favorites WHERE user_id = ? AND target_type = ? AND target_id = ?"
  )
    .bind(auth.userId, targetType, targetId)
    .first();

  const serialized = savedRow
    ? serializeFavoriteRow(savedRow)
    : {
        target_type: targetType,
        target_id: targetId,
        is_primary: Boolean(isPrimaryInt),
        meta: metaObj,
        viewer_url: targetType === "video" ? `/viewer/?v=${targetId}` : null,
        created_at: now,
      };

  return aiJsonResponse({
    ok: true,
    favorited: true,
    ...serialized,
  });
}

async function handleDeleteAiFavorite(request, env, url) {
  if (!env?.USER_DB) return aiJsonResponse({ error: "db_not_configured" }, 503);
  const { auth, errorResponse } = await requireAiUserAuth(request, env, url, true);
  if (errorResponse) return errorResponse;

  const body = await parseJsonBody(request);
  const rawType =
    body?.target_type ?? url.searchParams.get("target_type") ?? url.searchParams.get("type") ?? "";
  const rawId =
    body?.target_id ?? url.searchParams.get("target_id") ?? url.searchParams.get("id") ?? "";

  const validated = validateFavoriteTarget(rawType, rawId);
  if (validated.error) {
    return aiJsonResponse({ error: validated.error, hint: validated.hint }, 400);
  }
  const { targetType, targetId } = validated;

  const delRes = await env.USER_DB.prepare(
    "DELETE FROM favorites WHERE user_id = ? AND target_type = ? AND target_id = ?"
  )
    .bind(auth.userId, targetType, targetId)
    .run();

  return aiJsonResponse({
    ok: true,
    favorited: false,
    deleted: Number(delRes?.meta?.changes ?? 0) > 0,
    target_type: targetType,
    target_id: targetId,
  });
}

export async function handleAiSearchOpsApi(request, env, url, ctx) {
  const { pathname } = url;
  const method = request.method;

  if (pathname === "/ai/v1/find-stream.json" || pathname === "/ai/v1/find-stream") {
    if (method === "OPTIONS") return corsPreflightResponse("GET, HEAD, OPTIONS");
    if (method === "GET" || method === "HEAD") {
      return handleFindStream(request, env, url, ctx);
    }
    return aiJsonResponse({ error: "method_not_allowed" }, 405, { allow: "GET, HEAD, OPTIONS" });
  }

  if (pathname === "/ai/v1/favorites" || pathname === "/ai/v1/favorites/") {
    if (method === "OPTIONS") return corsPreflightResponse("GET, POST, DELETE, OPTIONS");
    if (method === "GET") return handleListAiFavorites(request, env, url);
    if (method === "POST") return handleUpsertAiFavorite(request, env, url);
    if (method === "DELETE") return handleDeleteAiFavorite(request, env, url);
    return aiJsonResponse({ error: "method_not_allowed" }, 405, {
      allow: "GET, POST, DELETE, OPTIONS",
    });
  }

  return null;
}
