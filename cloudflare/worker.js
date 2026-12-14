/* Cloudflare Worker for HoloDocchi Music (/m/*)
 * - Routes /m/{videoId} and /m/{videoId}/{startSeconds} directly to /m/index.html
 *   without relaxing CSP or using inline scripts.
 * - Dynamically injects Open Graph / Twitter Card metadata from static
 *   /music/v1/streams/{videoId}.json assets (zero external API calls).
 */

const MUSIC_ROUTE_RE = /^\/m\/([A-Za-z0-9_-]{11})(?:\/(\d+))?\/?$/;

function cleanOneLine(text, maxLen) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (!maxLen || s.length <= maxLen) return s;
  return `${s.slice(0, Math.max(1, maxLen - 1)).trim()}…`;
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
      ? `原唱：${cleanOneLine(targetTrack.original_artist, 40)} · `
      : "";
    return {
      title: `♪ ${songTitle} — ${singers}｜HoloDocchi Music`,
      ogTitle: `♪ ${songTitle} — ${singers}`,
      description: cleanOneLine(
        `${artistPart}${streamTitle}（共 ${trackCount} 首，點開即播並自動跳過雜談）`,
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
    ? `共 ${trackCount} 首：${previewSongs}${tracks.length > 5 ? "…" : ""}｜自動跳過雜談純聽歌`
    : `共 ${trackCount} 首歌曲，點開即播並自動跳過雜談｜HoloDocchi Music`;

  return {
    title: `${member} — ${streamTitle}｜HoloDocchi Music`,
    ogTitle: `${member}｜${streamTitle}`,
    description: cleanOneLine(desc, 160),
    ogImage,
    ogUrl: canonicalUrl,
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const match = url.pathname.match(MUSIC_ROUTE_RE);
    if (!match) {
      return env.ASSETS.fetch(request);
    }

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

    // Read static stream JSON directly from ASSETS (no external API calls)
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
    const rewriter = new MetaRewriter(meta);
    return new HTMLRewriter()
      .on("title", rewriter)
      .on("meta[property^='og:']", rewriter)
      .on("meta[name^='twitter:']", rewriter)
      .on("meta[name='description']", rewriter)
      .transform(htmlRes);
  },
};
