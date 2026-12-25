(function (global) {
  "use strict";

  const core = global.HoloViewerRelayCore;

  function resolveSharedDestination(targetUrlObj) {
    if (!targetUrlObj || !core) return null;
    const sp = targetUrlObj.searchParams;
    const hasShareParams = sp.has("url") || sp.has("text") || sp.has("title");
    if (!hasShareParams) return null;

    const rawUrl = sp.get("url") || "";
    const rawText = sp.get("text") || "";
    const rawTitle = sp.get("title") || "";

    for (const candidate of [rawUrl, rawText, rawTitle]) {
      if (!candidate) continue;
      const urlTokens = String(candidate).match(/https?:\/\/[^\s"'<>]+/gi) || [];
      for (const tok of urlTokens) {
        try {
          const cleaned = tok.replace(/[),.!?，。！？】」』)\]]+$/u, "");
          const u = new URL(cleaned);
          if (
            (u.hostname === "holodocchi.com" ||
              u.hostname === "www.holodocchi.com" ||
              u.hostname === global.location.hostname) &&
            u.pathname.startsWith("/viewer")
          ) {
            const relay = core.parseRelayParam(u.searchParams.getAll("relay"));
            if (relay.length) {
              return {
                kind: "relay",
                videoIds: relay,
                href: core.buildRelayViewerUrl(relay),
              };
            }
            const multi = [
              ...u.searchParams.getAll("stream"),
              ...u.searchParams.getAll("v"),
              ...u.searchParams.getAll("streams").flatMap((x) => String(x || "").split(",")),
            ]
              .map((x) => core.extractVideoId(x))
              .filter(Boolean);
            const dedup = [...new Set(multi)];
            if (dedup.length > 1) {
              return {
                kind: "multi",
                videoIds: dedup,
                href: `/viewer/?streams=${dedup.join(",")}&ptt=video`,
              };
            }
            if (dedup.length === 1) {
              return {
                kind: "single",
                videoId: dedup[0],
                videoIds: dedup,
                href: `/viewer/?stream=${dedup[0]}&ptt=video`,
              };
            }
          }
        } catch {
          // ignore
        }
      }
      const ids = core.extractYoutubeIdsFromText(candidate);
      if (ids.length > 0) {
        return {
          kind: "single",
          videoId: ids[0],
          videoIds: [ids[0]],
          href: `/viewer/?stream=${ids[0]}&ptt=video`,
        };
      }
    }

    const fallbackQ = new URLSearchParams();
    if (rawUrl) fallbackQ.set("url", rawUrl);
    if (rawText) fallbackQ.set("text", rawText);
    if (rawTitle) fallbackQ.set("title", rawTitle);
    return {
      kind: "unmatched",
      raw: { url: rawUrl, text: rawText, title: rawTitle },
      href: `/viewer/?${fallbackQ.toString()}`,
    };
  }

  function handleLaunchUrl(rawTargetUrl) {
    if (!rawTargetUrl) return;
    let parsed;
    try {
      parsed = new URL(String(rawTargetUrl), global.location.origin);
    } catch {
      return;
    }
    if (parsed.origin !== global.location.origin) return;

    const shared = resolveSharedDestination(parsed);
    const onViewer =
      global.location.pathname === "/viewer/" ||
      global.location.pathname === "/viewer" ||
      global.location.pathname === "/viewer/index.html";

    if (shared) {
      if (onViewer && typeof global.HoloViewerApplyLaunchShare === "function") {
        global.HoloViewerApplyLaunchShare(shared);
        return;
      }
      global.location.href = shared.href;
      return;
    }

    if (
      onViewer &&
      parsed.pathname.startsWith("/viewer") &&
      typeof global.HoloViewerApplyLaunchUrl === "function"
    ) {
      global.HoloViewerApplyLaunchUrl(parsed);
      return;
    }

    const dest = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    const current = `${global.location.pathname}${global.location.search}${global.location.hash}`;
    if (dest && dest !== current) {
      global.location.href = dest;
    }
  }

  if (
    "launchQueue" in global &&
    global.launchQueue &&
    typeof global.launchQueue.setConsumer === "function"
  ) {
    try {
      global.launchQueue.setConsumer((launchParams) => {
        if (launchParams && launchParams.targetURL) {
          handleLaunchUrl(launchParams.targetURL);
        }
      });
    } catch {
      // ignore unsupported launchQueue implementation
    }
  }

  global.HoloViewerPwaLaunch = {
    resolveSharedDestination,
    handleLaunchUrl,
  };
})(window);
