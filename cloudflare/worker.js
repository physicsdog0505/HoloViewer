/* Cloudflare Worker for HoloDocchi Music (/m, /m/*)
 * - Routes /m/{videoId} and /m/{videoId}/{startSeconds} directly to /m/index.html
 *   without relaxing CSP or using inline scripts.
 * - Dynamically injects Open Graph / Twitter Card / canonical metadata from static
 *   /music/v1/ JSON assets (zero external API calls) for:
 *     1. Single track shares (/m/{videoId}/{sec})
 *     2. Full stream shares (/m/{videoId})
 *     3. Member playlists & keyword search shares (/m/?member=...&q=...)
 */

const MUSIC_ROUTE_RE = /^\/m\/([A-Za-z0-9_-]{11})(?:\/(\d+))?\/?$/;
const VIEWER_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const VOD_SUBTITLE_BASE = "https://holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev";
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
  async fetch(request, env) {
    const url = new URL(request.url);

    // -2. Explicit UTF-8 content-types for /llms.txt, /llms-full.txt, /robots.txt, /sitemap.xml
    //     so browsers render Traditional Chinese without mojibake and never hit SPA fallback.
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
        headers: request.headers,
      });
      const htmlRes = await env.ASSETS.fetch(indexReq);
      if (!htmlRes.ok) return htmlRes;

      try {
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
        const rawTitle = cleanOneLine(info?.title || "", 90);
        const author = cleanOneLine(info?.author_name || "Hololive", 40);
        if (!rawTitle) return htmlRes;
        const hasSub = subHeadRes.status === "fulfilled" && subHeadRes.value.status === 200;
        const hasMaxres = maxresHeadRes.status === "fulfilled" && maxresHeadRes.value.ok;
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
          ogUrl: `${url.origin}/viewer/${url.search}`,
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
        headers: request.headers,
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
      return env.ASSETS.fetch(request);
    }

    // 2. Stream / Track share page (/m/{videoId} or /m/{videoId}/{sec})
    const videoId = match[1];
    const startSec = match[2] !== undefined ? Number(match[2]) : null;
    const indexReq = new Request(new URL("/m/index.html", url.origin), {
      method: "GET",
      headers: request.headers,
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

    const canonicalUrl = `${url.origin}/m/${videoId}${startSec !== null ? `/${startSec}` : ""}`;
    const memberLookup = buildMemberLookup(members);
    const meta = buildMetaForStream(detail, videoId, startSec, canonicalUrl, memberLookup);
    return rewriteHtml(htmlRes, meta);
  },
};
