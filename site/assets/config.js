window.HOLOVIEWER_AGENT_FLAGS = Object.freeze({
  discovery: true,
  tabs: true,
  viewerControl: true,
  musicTransport: true,
  musicStudio: true,
  showHumanButtons: false
});

window.HOLOVIEWER_CONFIG = Object.freeze({
  apiBase: "https://holoviewer-public-api.singlebagel.workers.dev",
  youtubeStaticBase: "https://holoviewer-youtube-static-assets.singlebagel.workers.dev",
  watchalongStaticBase: "https://holoviewer-watchalong-static-assets.singlebagel.workers.dev",
  vodSubtitleStaticBase: "https://holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev",
  talentStaticBase: "https://holoviewer-talent-static-assets.singlebagel.workers.dev",
  vodSubtitleAvailability: Object.freeze({
    base: "https://holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev",
    indexPath: "/data/subtitles/index.json",
    catalogPath: "/data/subtitles/catalog.json",
    memberChatsIndexPath: "/data/member-chats/index.json",
    memberChatsFeedPath: "/data/member-chats/feed.v1.json",
    chaptersIndexPath: "/data/chapters/index.json",
    chaptersSearchIndexPath: "/data/chapters/search-index.v1.json"
  }),
  dailyDigest: Object.freeze({
    base: "https://holoviewer-daily-digest-static-assets.singlebagel.workers.dev",
    pathTemplate: "/data/daily-digest/months/{month}.json",
    i18nPathTemplate: "/data/daily-digest/months/{lang}/{month}.json",
    relatedClipsPathTemplate: "/data/daily-digest/{month}/{date}-related-clips.json"
  }),
  japaneseLearning: Object.freeze({
    base: "https://holoviewer-learn-static-assets.singlebagel.workers.dev",
    localPreviewBase: "/learn-static",
    indexPath: "/data/learn/index.json",
    lessonPathTemplate: "/data/learn/lessons/{id}.json"
  }),
  japaneseTextbook: Object.freeze({
    base: "https://holoviewer-learn-static-assets.singlebagel.workers.dev",
    localPreviewBase: "/learn-static",
    indexPath: "/data/textbook/index.json",
    unitPathTemplate: "/data/textbook/units/{id}.json",
    refPathTemplate: "/data/textbook/reference/{ref}.json"
  }),
  discussion: Object.freeze({
    enabled: true,
    apiBase: "https://holoviewer-discussion-api.singlebagel.workers.dev",
    messagesPath: "/api/discussion/v1/messages",
    healthPath: "/api/health",
    pollIntervalMs: 15000,
    pageSize: 50
  }),
  analytics: Object.freeze({
    clarityEnabled: true,
    clarityProjectId: "zowpchxtd1"
  }),
  pttArchiveMonths: Object.freeze({
    "2020-01": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-01.json"
    }),
    "2020-02": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-02.json"
    }),
    "2020-03": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-03.json"
    }),
    "2020-04": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-04.json"
    }),
    "2020-05": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-05.json"
    }),
    "2020-06": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-06.json"
    }),
    "2020-07": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-07.json"
    }),
    "2020-08": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-08.json"
    }),
    "2020-09": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-09.json"
    }),
    "2020-10": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-10.json"
    }),
    "2020-11": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-11.json"
    }),
    "2020-12": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2020-12.json"
    }),
    "2021-01": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-01.json"
    }),
    "2021-02": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-02.json"
    }),
    "2021-03": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-03.json"
    }),
    "2021-04": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-04.json"
    }),
    "2021-05": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-05.json"
    }),
    "2021-06": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-06.json"
    }),
    "2021-07": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-07.json"
    }),
    "2021-08": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-08.json"
    }),
    "2021-09": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-09.json"
    }),
    "2021-10": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-10.json"
    }),
    "2021-11": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-11.json"
    }),
    "2021-12": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2021-12.json"
    }),
    "2022-01": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-01.json"
    }),
    "2022-02": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-02.json"
    }),
    "2022-03": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-03.json"
    }),
    "2022-04": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-04.json"
    }),
    "2022-05": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-05.json"
    }),
    "2022-06": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-06.json"
    }),
    "2022-07": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-07.json"
    }),
    "2022-08": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-08.json"
    }),
    "2022-09": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-09.json"
    }),
    "2022-10": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-10.json"
    }),
    "2022-11": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-11.json"
    }),
    "2022-12": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2022-12.json"
    }),
    "2023-01": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-01.json"
    }),
    "2023-02": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-02.json"
    }),
    "2023-03": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-03.json"
    }),
    "2023-04": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-04.json"
    }),
    "2023-05": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-05.json"
    }),
    "2023-06": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-06.json"
    }),
    "2023-07": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-07.json"
    }),
    "2023-08": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-08.json"
    }),
    "2023-09": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-09.json"
    }),
    "2023-10": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-10.json"
    }),
    "2023-11": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-11.json"
    }),
    "2023-12": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2023-12.json"
    }),
    "2024-01": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-01.json"
    }),
    "2024-02": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-02.json"
    }),
    "2024-03": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-03.json"
    }),
    "2024-04": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-04.json"
    }),
    "2024-05": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-05.json"
    }),
    "2024-06": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-06.json"
    }),
    "2024-07": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-07.json"
    }),
    "2024-08": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-08.json"
    }),
    "2024-09": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-09.json"
    }),
    "2024-10": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-10.json"
    }),
    "2024-11": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-11.json"
    }),
    "2024-12": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2024-12.json"
    }),
    "2025-01": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-01.json"
    }),
    "2025-02": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-02.json"
    }),
    "2025-03": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-03.json"
    }),
    "2025-04": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-04.json"
    }),
    "2025-05": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-05.json"
    }),
    "2025-06": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-06.json"
    }),
    "2025-07": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-07.json"
    }),
    "2025-08": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-08.json"
    }),
    "2025-09": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-09.json"
    }),
    "2025-10": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-10.json"
    }),
    "2025-11": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-11.json"
    }),
    "2025-12": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2025-12.json"
    }),
    "2026-01": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-01.json"
    }),
    "2026-02": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-02.json"
    }),
    "2026-03": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-03.json"
    }),
    "2026-04": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-04.json"
    }),
    "2026-05": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-05.json"
    }),
    "2026-06": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-06.json"
    }),
    "2026-07": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-07.json"
    }),
    "2026-08": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-full-offline.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-08.json"
    }),
    "2026-09": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-pilot.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-09.json"
    }),
    "2026-10": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-2026-10.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-10.json"
    }),
    "2026-11": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-2026-11.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-11.json"
    }),
    "2026-12": Object.freeze({
      base: "https://holoviewer-ptt-static-assets-2026-12.singlebagel.workers.dev",
      manifest: "/ptt/v1/manifests/static-assets-full-2026-12.json"
    })
  })
});
