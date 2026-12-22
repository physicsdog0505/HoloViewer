/* Establish the permissions policy before the iframe's first navigation. */
(function (global) {
  "use strict";

  const restrictions = [
    "media-playback-while-not-visible 'none'",
    "focus-without-user-activation 'none'",
  ];
  const playerAllow = "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen";

  function withAllow(allow) {
    const features = new Set(restrictions.map(token => token.split(" ")[0]));
    const parts = String(allow || "").split(";").map(part => part.trim()).filter(Boolean);
    return [...parts.filter(part => !features.has(part.split(/\s+/)[0])), ...restrictions].join("; ");
  }

  function mount(YT, target, options) {
    const host = typeof target === "string" ? document.getElementById(target) : target;
    if (!host) throw new Error("YouTube player host is missing");
    const iframe = document.createElement("iframe");
    iframe.id = host.id;
    iframe.className = host.className;
    iframe.title = "YouTube video player";
    iframe.width = options.width || "640";
    iframe.height = options.height || "390";
    iframe.allow = withAllow(playerAllow);
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    const useMusic = options && options.context === "music";
    const embedOrigin = useMusic
      ? ((global.HoloUser && typeof global.HoloUser.getMusicYtEmbedOrigin === "function")
          ? global.HoloUser.getMusicYtEmbedOrigin()
          : "https://www.youtube-nocookie.com")
      : ((global.HoloUser && typeof global.HoloUser.getYtEmbedOrigin === "function")
          ? global.HoloUser.getYtEmbedOrigin()
          : "https://www.youtube-nocookie.com");
    const url = new URL(embedOrigin + "/embed/" + (options.videoId ? encodeURIComponent(options.videoId) : "videoseries"));
    const vars = { ...options.playerVars, enablejsapi: 1, origin: location.origin };
    for (const [name, value] of Object.entries(vars)) {
      if (value !== undefined && value !== null) url.searchParams.set(name, String(value));
    }
    iframe.src = url.toString();
    host.replaceWith(iframe);
    return new YT.Player(iframe.id, options);
  }

  global.HoloViewerYoutubeEmbed = Object.freeze({ withAllow, mount });
})(window);
