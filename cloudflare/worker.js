/* Cloudflare Worker for HoloDocchi Music (/m, /m/, /m/*)
 * - Routes /m/{videoId} and /m/{videoId}/{startSeconds} directly to /m/index.html
 *   without relaxing CSP or using inline scripts.
 * - Dynamically injects Open Graph / Twitter Card metadata from static
 *   /music/v1/ JSON assets (zero external API calls) for:
 *     1. Single track shares (/m/{videoId}/{sec})
 *     2. Full stream shares (/m/{videoId})
 *     3. Member playlists & keyword search shares (/m/?member=...&q=...)
 */

const MUSIC_ROUTE_RE = /^\/m\/([A-Za-z0-9_-]{11})(?:\/(\d+))?\/?$/;

function cleanOneLine(text, maxLen) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!maxLen || s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(1, maxLen - 1)).trim()}…`;
}

function norm(s) {
  return String(s || "").normalize("NFKC").toLowerCase().trim();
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

function buildMetaForStream(detail, videoId, startSec, canonicalUrl) {
  const member = cleanOneLine(detail.channel_name || "Hololive", 40);
  const streamTitle = cleanOneLine(detail.title || "歌回", 90);
  const tracks = Array.isArray(detail.tracks) ? detail.tracks : [];
  const trackCount = detail.track_count || tracks.length;
  const targetTrack = findTrackAtSecond(tracks, startSec);
  const ogImage = `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`;

  if (targetTrack) {
    const songTitle = cleanOneLine(targetTrack.title_canonical || "歌曲", 60);
    const singers =
      Array.isArray(targetTrack.singers) && targetTrack.singers.length > 0
        ? cleanOneLine(targetTrack.singers.join("、"), 40)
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
    ogUrl: canonicalUrl,
  };
}

function buildMetaForBrowseFilter(url, streams, members) {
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

  // Build member alias lookup
  const byName = new Map();
  const byChannel = new Map();
  for (const m of members || []) {
    if (m.channel_id) byChannel.set(m.channel_id, m);
    for (const a of [m.canonical_name, m.display_name, ...(m.aliases || [])]) {
      const k = norm(a);
      if (k) byName.set(k, m);
    }
  }

  const resolvedMembers = rawMembers.map((raw) => {
    const entry = byName.get(norm(raw));
    const aliasSet = new Set([norm(raw)]);
    if (entry) {
      for (const a of [entry.canonical_name, entry.display_name, ...(entry.aliases || [])]) {
        const k = norm(a);
        if (k) aliasSet.add(k);
      }
    }
    return {
      label: entry ? entry.canonical_name || entry.display_name : raw,
      channelId: entry ? entry.channel_id : null,
      aliasSet,
    };
  });

  const tokens = q ? norm(q).split(/\s+/).filter(Boolean) : [];

  const matched = [];
  for (const s of streams || []) {
    if (typeFilter === "karaoke" || typeFilter === "3d_live") {
      if (s.type_bucket !== typeFilter) continue;
    }

    if (resolvedMembers.length > 0) {
      const streamNames = new Set(
        [s.channel_name, ...(s.participants || []), ...(s.tracks || []).flatMap((t) => t.sg || [])]
          .map(norm)
          .filter(Boolean)
      );
      const matchesOne = (rm) =>
        (rm.channelId && s.channel_id === rm.channelId) ||
        Array.from(rm.aliasSet).some((a) => streamNames.has(a));
      const ok = memberMode === "and" ? resolvedMembers.every(matchesOne) : resolvedMembers.some(matchesOne);
      if (!ok) continue;
    }

    if (tokens.length > 0) {
      const hay = norm(
        [
          s.title,
          s.channel_name,
          ...(s.participants || []),
          ...(s.tracks || []).flatMap((t) => [t.t, t.a, ...(t.sg || [])]),
        ].join(" ")
      );
      if (!tokens.every((tok) => hay.includes(tok))) continue;
    }

    matched.push(s);
  }

  const totalTracks = matched.reduce((acc, s) => acc + (s.track_count || (s.tracks || []).length), 0);
  const topStream = matched[0] || null;
  let ogImage = topStream
    ? `https://i.ytimg.com/vi/${topStream.video_id}/maxresdefault.jpg`
    : `${url.origin}/assets/og-music.png`;
  if (resolvedMembers.length === 1 && resolvedMembers[0].channelId && !q && matched.length > 0) {
    ogImage = `${url.origin}/music/v1/og/members/${encodeURIComponent(resolvedMembers[0].channelId)}.jpg`;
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
    if (tag !== "meta") return;
    const prop = el.getAttribute("property");
    const name = el.getAttribute("name");
    if (prop === "og:title" || name === "twitter:title") {
      el.setAttribute("content", this.meta.ogTitle);
    } else if (prop === "og:description" || name === "twitter:description" || name === "description") {
      el.setAttribute("content", this.meta.description);
    } else if (prop === "og:image" || name === "twitter:image") {
      el.setAttribute("content", this.meta.ogImage);
    } else if (prop === "og:url") {
      el.setAttribute("content", this.meta.ogUrl);
    }
  }
}

function rewriteHtml(htmlRes, meta) {
  const rewriter = new MetaRewriter(meta);
  return new HTMLRewriter()
    .on("title", rewriter)
    .on("meta[property^='og:']", rewriter)
    .on("meta[name^='twitter:']", rewriter)
    .on("meta[name='description']", rewriter)
    .transform(htmlRes);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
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
        const [streamsRes, membersRes] = await Promise.all([
          env.ASSETS.fetch(new Request(new URL("/music/v1/index/streams.json", url.origin))),
          env.ASSETS.fetch(new Request(new URL("/music/v1/index/members.json", url.origin))),
        ]);
        if (streamsRes.ok && membersRes.ok) {
          const [streamsIdx, membersIdx] = await Promise.all([streamsRes.json(), membersRes.json()]);
          const meta = buildMetaForBrowseFilter(url, streamsIdx.streams || [], membersIdx.members || []);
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
    try {
      const jsonRes = await env.ASSETS.fetch(
        new Request(new URL(`/music/v1/streams/${encodeURIComponent(videoId)}.json`, url.origin))
      );
      if (jsonRes.ok) {
        detail = await jsonRes.json();
      }
    } catch {
      detail = null;
    }

    if (!detail) {
      return htmlRes;
    }

    const canonicalUrl = `${url.origin}/m/${videoId}${startSec !== null ? `/${startSec}` : ""}`;
    const meta = buildMetaForStream(detail, videoId, startSec, canonicalUrl);
    return rewriteHtml(htmlRes, meta);
  },
};
