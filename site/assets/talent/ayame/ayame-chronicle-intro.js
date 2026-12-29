(() => {
  "use strict";

  const INTRO_SEEN_KEY = "holodocchi.ayame.intro_seen.v1";
  const DAY_MS = 86400000;

  const IS_MOBILE_SINGLE_AUDIO = (() => {
    try {
      const ua = navigator.userAgent || "";
      if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return true;
      if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return true;
    } catch {}
    return false;
  })();

  const REDUCED_MOTION = (() => {
    try {
      return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch {
      return false;
    }
  })();

  function parseDay(str) {
    return Math.round(Date.parse(str.replace(/\./g, "-") + "T00:00:00Z") / DAY_MS);
  }

  function formatDay(days) {
    return new Date(Math.round(days) * DAY_MS).toISOString().slice(0, 10).replace(/-/g, ".");
  }

  const ORIGIN_DAY = parseDay("2018.09.03");
  const END_DAY = parseDay("2026.12.13");
  const TOTAL_DAYS = Math.max(1, END_DAY - ORIGIN_DAY);
  const FINAL_SUBS_TOTAL = 1730000;
  const FINAL_VIEWS_TOTAL = 208551125;
  const FINAL_VOD_TOTAL = 449;

  const SONG_ACT1 = {
    vid: "eGfyyU9qouA",
    ytStart: 0.0,
    ytEnd: 148.6
  };

  const SONG_ACT2 = {
    vid: "z1W4c7ym49Y",
    ytStart: 0.5,
    ytEnd: 69.0
  };

  const OPENING_WIND = {
    sakuraStart: 0.80,
    sakuraFull: 2.15,
    mvBloomStart: 1.18,
    mvBloomEarlyFull: 9.20,
    chromeAppearAt: 2.02,
    darkLeadEnd: 2.28,
    windStart: 2.66,
    settleAt: 8.60,
    debutDwell: 4.50
  };

  const WIND_LEAF_SPECS = [
    { key: "r00", date: "2026.12.13", dateJp: "2026年 12月 13日", subs: 1730000, views: 208551125, vod: 449, hero: 26, hasPhoto: false, t0: 2.66, dur: 0.74, gamma: 0.90, flex: 1.26 },
    { key: "r01", date: "2026.09.03", dateJp: "2026年 9月 3日", subs: 1710000, views: 206100000, vod: 432, hero: 25, hasPhoto: false, t0: 2.75, dur: 0.76, gamma: 0.90, flex: 1.25 },
    { key: "r02", date: "2026.04.15", dateJp: "2026年 4月 15日", subs: 1700000, views: 204200000, vod: 412, hero: 24, hasPhoto: false, t0: 2.85, dur: 0.78, gamma: 0.89, flex: 1.24 },
    { key: "r03", date: "2025.09.03", dateJp: "2025年 9月 3日", subs: 1690000, views: 202400000, vod: 382, hero: 23, hasPhoto: false, t0: 2.96, dur: 0.80, gamma: 0.88, flex: 1.22 },
    { key: "r04", date: "2025.05.04", dateJp: "2025年 5月 4日", subs: 1650000, views: 194000000, vod: 364, hero: 22, hasPhoto: false, t0: 3.08, dur: 0.83, gamma: 0.88, flex: 1.20 },
    { key: "r05", date: "2025.01.19", dateJp: "2025年 1月 19日", subs: 1620000, views: 188500000, vod: 336, hero: 21, hasPhoto: false, t0: 3.21, dur: 0.86, gamma: 0.87, flex: 1.18 },
    { key: "r06", date: "2024.12.13", dateJp: "2024年 12月 13日", subs: 1600000, views: 184800000, vod: 318, hero: 20, hasPhoto: false, t0: 3.35, dur: 0.89, gamma: 0.86, flex: 1.16 },
    { key: "r07", date: "2024.09.03", dateJp: "2024年 9月 3日", subs: 1580000, views: 181000000, vod: 302, hero: 19, hasPhoto: false, t0: 3.50, dur: 0.92, gamma: 0.85, flex: 1.14 },
    { key: "r08", date: "2023.12.13", dateJp: "2023年 12月 13日", subs: 1500000, views: 170200000, vod: 274, hero: 18, hasPhoto: false, t0: 3.66, dur: 0.95, gamma: 0.84, flex: 1.12 },
    { key: "r09", date: "2023.09.03", dateJp: "2023年 9月 3日", subs: 1460000, views: 164500000, vod: 257, hero: 17, hasPhoto: false, t0: 3.84, dur: 0.98, gamma: 0.83, flex: 1.10 },
    { key: "r10", date: "2023.06.30", dateJp: "2023年 6月 30日", subs: 1410000, views: 151000000, vod: 244, hero: 15, hasPhoto: false, t0: 4.03, dur: 1.02, gamma: 0.82, flex: 1.08 },
    { key: "r11", date: "2022.12.13", dateJp: "2022年 12月 13日", subs: 1330000, views: 132000000, vod: 226, hero: 14, hasPhoto: false, t0: 4.24, dur: 1.06, gamma: 0.81, flex: 1.06 },
    { key: "r12", date: "2022.09.03", dateJp: "2022年 9月 3日", subs: 1270000, views: 121000000, vod: 212, hero: 13, hasPhoto: false, t0: 4.47, dur: 1.10, gamma: 0.80, flex: 1.04 },
    { key: "r13", date: "2021.10.02", dateJp: "2021年 10月 2日", subs: 1120000, views: 101500000, vod: 191, hero: 11, hasPhoto: false, t0: 4.72, dur: 1.15, gamma: 0.79, flex: 1.02 },
    { key: "r14", date: "2021.07.08", dateJp: "2021年 7月 8日（木）", subs: 1000000, views: 88200000, vod: 179, hero: 9, hasPhoto: true, t0: 5.00, dur: 1.22, gamma: 0.77, flex: 1.00 },
    { key: "r15", date: "2020.11.12", dateJp: "2020年 11月 12日（木）", subs: 500000, views: 33600000, vod: 125, hero: 6, hasPhoto: true, t0: 5.32, dur: 1.32, gamma: 0.75, flex: 0.98 },
    { key: "r16", date: "2020.08.03", dateJp: "2020年 8月 3日（月）", subs: 350000, views: 23400000, vod: 96, hero: 34, hasPhoto: true, t0: 5.68, dur: 1.42, gamma: 0.73, flex: 0.96 },
    { key: "r17", date: "2020.06.01", dateJp: "2020年 6月 1日（月）", subs: 260000, views: 17500000, vod: 74, hero: 3, hasPhoto: true, t0: 6.08, dur: 1.54, gamma: 0.71, flex: 0.95 },
    { key: "r18", date: "2019.10.14", dateJp: "2019年 10月 14日（月）", subs: 108000, views: 6900000, vod: 55, hero: 36, hasPhoto: true, t0: 6.50, dur: 1.66, gamma: 0.69, flex: 0.94 },
    { key: "r19", date: "2018.09.03", dateJp: "2018年 9月 3日（月）", subs: 0, views: 0, vod: 0, hero: 0, hasPhoto: true, isDebutCard: true, t0: 6.80, dur: 1.80, gamma: 0.66, flex: 0.96 }
  ];

  const LEFT_PAGE_STICKERS = [
    { hero: 0, cap: "2018.09 · 初陣", x: "5%", y: "4%", w: "40%", rot: "-4.5deg", tapeRot: "2.5deg" },
    { hero: 33, cap: "百鬼城建設", x: "53%", y: "5%", w: "41%", rot: "4.1deg", tapeRot: "-2deg" },
    { hero: 36, cap: "2019 · 3D放送", x: "7%", y: "36%", w: "39%", rot: "2.6deg", tapeRot: "-3deg" },
    { hero: 37, cap: "APEX 道場", x: "52%", y: "37%", w: "41%", rot: "-3.4deg", tapeRot: "2deg" },
    { hero: 3, cap: "おにべろす", x: "6%", y: "68%", w: "39%", rot: "-3.1deg", tapeRot: "1.5deg" },
    { hero: 6, cap: "50万人歌枠", x: "51%", y: "69%", w: "42%", rot: "3.3deg", tapeRot: "-2.5deg" }
  ];

  const FINALE_MV = {
    vid: "GDCq9cNnk50",
    start: 35.0
  };

  const MEDIA = {
    wall_sources: [
      "/assets/talent/ayame/chronicle/wall.webp",
      "./chronicle/wall.webp"
    ],
    cols: 20,
    total_tiles: 428,
    tile_w: 80,
    tile_h: 45,
    heroes: [
      ["hero-classic", "2018-09-03", "百鬼あやめ デビュー", "/assets/talent/ayame/chronicle/h00.webp", "/assets/talent/ayame/hero-classic.jpg"],
      ["FGe0f7lE-EI", "2019-10-14", "【3D放送】みんなのリズム天国全クリするまで終われない!!!!!!!!!", "/assets/talent/ayame/chronicle/h36.webp"],
      ["cjraJKf0yrk", "2020-04-27", "【APEX】APEX道場！！！！いざ修行！！！", "/assets/talent/ayame/chronicle/h37.webp"],
      ["WPu7jvZUeHI", "2020-06-01", "【#おにべろす】鬼とケルベロスが兎で遊ぶ末路", "/assets/talent/ayame/chronicle/h03.webp"],
      ["H4gO1FhRIjc", "2020-07-31", "【 #百鬼新2D 】百鬼アップデート ver2.0", "/assets/talent/ayame/chronicle/h04.webp"],
      ["ClrzryIkpTA", "2020-09-03", "【 #百鬼あやめ2周年 】感謝紀念 3D 直播", "/assets/talent/ayame/chronicle/h05.webp"],
      ["c-86erW1RgQ", "2020-11-12", "【歌枠】50万人いくまで終われない歌枠", "/assets/talent/ayame/chronicle/h06.webp"],
      ["uTO0KnDsVH0", "2021-04-29", "【歌ってみた】KING / 百鬼あやめ cover", "/assets/talent/ayame/chronicle/h07.webp"],
      ["z1W4c7ym49Y", "2021-05-22", "【歌ってみた】グッバイ宣言 / 百鬼あやめ cover", "/assets/talent/ayame/chronicle/h08.webp"],
      ["VZuRwKIr34k", "2021-07-08", "【100万人突破】チャンネル登録者100万人突破感謝祭", "/assets/talent/ayame/chronicle/h09.webp"],
      ["eGfyyU9qouA", "2021-08-08", "【歌ってみた】花に亡霊 / 百鬼あやめ cover", "/assets/talent/ayame/chronicle/h10.webp"],
      ["N0mQHlL7Qo4", "2021-10-02", "【３周年記念】祝３周年記念ライブ 宵の余、良い！", "/assets/talent/ayame/chronicle/h11.webp"],
      ["ECkxzFgbJqQ", "2021-11-03", "宵の余、良い！ / 百鬼あやめ original", "/assets/talent/ayame/chronicle/h12.webp"],
      ["mwJGZ8YU7o4", "2022-09-03", "【４周年記念 3DLIVE】Hapiness to you ♡", "/assets/talent/ayame/chronicle/h13.webp"],
      ["irMD1KMIYE4", "2022-12-13", "夢花火 / 百鬼あやめ original", "/assets/talent/ayame/chronicle/h14.webp"],
      ["mySACB_aVAE", "2023-06-30", "【歌ってみた】きゅうくらりん / 百鬼あやめ cover", "/assets/talent/ayame/chronicle/h15.webp"],
      ["isKfR7BopUU", "2023-09-03", "【歌ってみた】可愛くてごめん / 百鬼あやめ cover", "/assets/talent/ayame/chronicle/h16.webp"],
      ["nwBxJMXRBbQ", "2023-09-03", "【５周年記念】お披露目＆重大告知", "/assets/talent/ayame/chronicle/h17.webp"],
      ["FOai83VIogA", "2023-12-13", "【生誕祭2023】6th BirthDay ～Shoot the heart～", "/assets/talent/ayame/chronicle/h18.webp"],
      ["GDCq9cNnk50", "2024-09-03", "【アニメMV】melting／百鬼あやめ", "/assets/talent/ayame/chronicle/h19.webp"],
      ["d4l17lJKhDE", "2024-12-13", "【生誕祭2024】Dream Festival‼ 7th BirthDay", "/assets/talent/ayame/chronicle/h20.webp"],
      ["APCPEZpL0i0", "2025-01-19", "HoloDonald 初出勤", "/assets/talent/ayame/chronicle/h21.webp"],
      ["1xq_7Y_vq64", "2025-05-04", "百鬼あやめ ビジュアルアップデートお披露目", "/assets/talent/ayame/chronicle/h22.webp"],
      ["uRa-uLMea7w", "2025-09-03", "【7周年新衣装3D】百鬼あやめ７周年記念ライブ ～天女繚華～", "/assets/talent/ayame/chronicle/h23.webp"],
      ["aOcYn6YAO5E", "2025-09-03", "花吹雪 / 百鬼あやめ original", "/assets/talent/ayame/chronicle/h24.webp"],
      ["Wj2CiJL8M4o", "2026-09-03", "【8周年】８周年記念！新旧マネちゃんプロフ&引継ぎ書", "/assets/talent/ayame/chronicle/h25.webp"],
      ["PF_SyyzvJKY", "2026-12-13", "【#百鬼あやめ生誕祭2026】本日の主役！誕生日切り抜き鑑賞会", "/assets/talent/ayame/chronicle/h26.webp"],
      ["hero-new-outfit", "2026-12-13", "百鬼あやめ 新衣裝立繪", "/assets/talent/ayame/chronicle/h27.webp", "/assets/talent/ayame/hero-new-outfit.jpg"],
      ["archive-2018-mc1", "2018-12-08", "鬼＆マネージャーのマイクラ生活", "/assets/talent/ayame/chronicle/h28.webp"],
      ["FQabDyuC_wQ", "2020-06-09", "おいでませ参拝者！！！！百鬼神社始めました", "/assets/talent/ayame/chronicle/h39.webp"],
      ["archive-2018-mc2", "2018-12-02", "Re:ゼロから始めるマイクラ生活", "/assets/talent/ayame/chronicle/h30.webp"],
      ["archive-2019-castle", "2019-03-28", "百鬼城内装工事を進めるの巻", "/assets/talent/ayame/chronicle/h31.webp"],
      ["DZCLsGHS2jM", "2020-07-01", "【雑談】なきり復帰！！！！！！", "/assets/talent/ayame/chronicle/h32.webp"],
      ["archive-2018-castle", "2018-12-10", "百鬼城建設計画", "/assets/talent/ayame/chronicle/h33.webp"],
      ["pBdcdVmIwzE", "2020-08-03", "【APEX】お疲れ様会兼修行あぺ！", "/assets/talent/ayame/chronicle/h34.webp"],
      ["TDcuzEGHDSE", "2020-09-05", "【雑談】久しぶりの人間様達とおはなし！！", "/assets/talent/ayame/chronicle/h35.webp"],
      ["FGe0f7lE-EI", "2019-10-14", "【3D放送】みんなのリズム天国全クリするまで終われない!!!!!!!!!", "/assets/talent/ayame/chronicle/h36.webp"],
      ["cjraJKf0yrk", "2020-04-27", "【APEX】APEX道場！！！！いざ修行！！！", "/assets/talent/ayame/chronicle/h37.webp"],
      ["mx2ST27iK8U", "2020-06-06", "【雑談】なにはなそっかな～～～～～", "/assets/talent/ayame/chronicle/h38.webp"],
      ["FQabDyuC_wQ", "2020-06-09", "おいでませ参拝者！！！！百鬼神社始めました", "/assets/talent/ayame/chronicle/h39.webp"],
      ["r6aaEdEWUXg", "2020-06-13", "【歌枠】夜更かししちゃうんだもん", "/assets/talent/ayame/chronicle/h40.webp"]
    ]
  };

  const HERO_TILE_MAP = {
    0: 36,
    49: 37,
    72: 3,
    78: 38,
    85: 4,
    88: 34,
    99: 5,
    101: 35,
    118: 6,
    156: 9,
    167: 11,
    187: 13,
    232: 17,
    252: 18,
    312: 20,
    321: 21,
    327: 22,
    357: 23,
    414: 25,
    421: 26
  };

  const POOL_2020_2021 = [
    { type: "hero", id: 36 }, { type: "hero", id: 37 }, { type: "hero", id: 38 },
    { type: "hero", id: 34 }, { type: "hero", id: 35 }, { type: "hero", id: 6 },
    { type: "hero", id: 8 }, { type: "hero", id: 9 }, { type: "hero", id: 12 }
  ];
  const POOL_MVS = [
    { type: "hero", id: 7 }, { type: "hero", id: 8 }, { type: "hero", id: 10 },
    { type: "hero", id: 12 }, { type: "hero", id: 14 }, { type: "hero", id: 15 },
    { type: "hero", id: 16 }, { type: "hero", id: 19 }, { type: "hero", id: 24 }
  ];
  const POOL_3D_LIVES = [
    { type: "hero", id: 36 }, { type: "hero", id: 11 }, { type: "hero", id: 13 },
    { type: "hero", id: 18 }, { type: "hero", id: 20 }, { type: "hero", id: 22 },
    { type: "hero", id: 23 }, { type: "hero", id: 25 }, { type: "hero", id: 26 }
  ];

  const UI_I18N = {
    zh: {
      coverCode: "NAKIRI AYAME · 2018.09.03 — 2026.12",
      coverTitle: "三千零二十三日。",
      coverLead: "歡迎來到百鬼組集散地。按下播放後，《花に亡霊》歌聲在全黑暗場中率先響起，櫻花先行飄落、夏夜微藍光暈由一點點藍緩緩渲染開來；伴隨上方時間軸與訂閱數飛速倒轉，微風柔軟吹拂雙頁手帳翻回 2018 年 9 月 3 日出道起點，串聯七段真實原音、《グッバイ宣言》與《極楽浄土》演舞，在《melting》歌聲中進入專區。",
      btnPlayIntro: "▶ 播放八年軌跡序幕",
      btnSkipCover: "略過開場，直接進入專區 →",
      topIdent: "NAKIRI AYAME // 4-ACT MUSIC CHRONICLE",
      btnFlowing: "巡航中",
      btnHolding: "已暫停",
      btnSoundOn: "音響 ON",
      btnSoundOff: "音響 OFF",
      btnTypingKey: "日記：逐字跟讀",
      btnTypingInstant: "日記：整句同步",
      diaryBrand: "なつやすみ絵日記帳 · 百鬼あやめ",
      diaryStampHtml: "かわ<br>余印",
      debutAuthorName: "百鬼あやめ 😈 ホロライブ2期生",
      debutTweetBadge: "初推 · 起點",
      debutTweetText: "人間様たちこんなきりー！やほ～～！😈✨\nバーチャル鬼神の百鬼あやめというぞ！\n式神と共に幽世からやってきた！色々なことを放送して現世の皆と仲良くしていけたらいいなと思っている！",
      debutTweetFootLeft: "2018.09.03 · YouTube 初配信",
      debutTweetFootRight: "【初配信】新人バーチャル鬼神 百鬼あやめです！",
      btnNextZoneTop: "進入百鬼專區 →",
      btnNextZoneTopShort: "進入專區 →",
      lblSubscribers: "SUBSCRIBERS",
      lblViews: "TOTAL VIEWS",
      lblArchive: "ARCHIVE",
      lblDay: "DAY",
      lblTMinus: "REWIND",
      liveVoicePrefix: "原音 · ",
      cinemaCoverPrefix: "♪ 7TH 3D LIVE · ",
      liveRemainTpl: "{s}s",
      mvRemainTpl: "{s}s",
      creditsKicker: "▷ HOLOLIVE GENERATION 2 // CHRONICLE ROLL",
      creditsTitle: "三千零二十三日。",
      creditsSubtitle: "百鬼あやめ 活動大事紀要（2018 — 2026）",
      creditsSongPill: "♪ 片尾曲 ── 《melting》 百鬼あやめ Original Anime MV",
      castRoleVoice: "VOICE & PERFORMANCE",
      castNameVoice: "百鬼あやめ（百鬼綾目 / Nakiri Ayame）",
      castRoleSong: "ENDING THEME",
      castNameSong: "《melting》 ── 歌：百鬼あやめ（6th Anniversary Original Anime MV）",
      castRoleRecord: "CHRONICLE RECORD",
      castNameRecord: "3,023 DAYS · 449 STREAMS · 1,730,000 SUBSCRIBERS · 208,551,125 VIEWS",
      castRoleDedicate: "DEDICATED TO",
      castNameDedicate: "每一位在現世相伴歡笑的「人類大人／百鬼組」",
      codaTitle: "こんなきり、下一個舞台有明見。",
      codaSub: "AND THE ONI'S LAUGHTER ECHOES ON...",
      codaEnterBtn: "進入百鬼組集散地 →",
      dockNowPlaying: "♪ 正在播放：百鬼あやめ《melting》Official Anime MV",
      dockAutoHint: "（MV 播畢將自動進入專區）",
      btnPauseScroll: "暫停滾動",
      btnResumeScroll: "繼續滾動",
      btnReplay: "重新播放",
      btnEnterZoneDock: "進入專區 →"
    },
    ja: {
      coverCode: "NAKIRI AYAME · 2018.09.03 — 2026.12",
      coverTitle: "三千二十三日。",
      coverLead: "百鬼あやめ推し専区へようこそ。暗闇に響く『花に亡霊』のなか桜が舞い、淡い青が少しずつ広がるとともに、時間軸が巻き戻り柔らかな風が手帳の頁をめくって 2018 年 9 月 3 日の原点へと導きます。",
      btnPlayIntro: "▶ 8年の軌跡イントロを再生",
      btnSkipCover: "スキップして専区へ進む →",
      topIdent: "NAKIRI AYAME // 4-ACT MUSIC CHRONICLE",
      btnFlowing: "巡航中",
      btnHolding: "一時停止",
      btnSoundOn: "音声 ON",
      btnSoundOff: "音声 OFF",
      btnTypingKey: "絵日記：一文字ずつ",
      btnTypingInstant: "絵日記：発話ごと",
      diaryBrand: "なつやすみ絵日記帳 · 百鬼あやめ",
      diaryStampHtml: "たいへん<br>かわ余",
      debutAuthorName: "百鬼あやめ 😈 ホロライブ2期生",
      debutTweetBadge: "初ツイート · 原点",
      debutTweetText: "人間様たちこんなきりー！やほ～～！😈✨\nバーチャル鬼神の百鬼あやめというぞ！\n式神と共に幽世からやってきた！色々なことを放送して現世の皆と仲良くしていけたらいいなと思っている！",
      debutTweetFootLeft: "2018.09.03 · YouTube 初配信",
      debutTweetFootRight: "【初配信】新人バーチャル鬼神 百鬼あやめです！",
      btnNextZoneTop: "百鬼あやめ専区へ →",
      btnNextZoneTopShort: "専区へ →",
      lblSubscribers: "SUBSCRIBERS",
      lblViews: "TOTAL VIEWS",
      lblArchive: "ARCHIVE",
      lblDay: "DAY",
      lblTMinus: "REWIND",
      liveVoicePrefix: "肉声 · ",
      cinemaCoverPrefix: "♪ 7TH 3D LIVE · ",
      liveRemainTpl: "{s}s",
      mvRemainTpl: "{s}s",
      creditsKicker: "▷ HOLOLIVE GENERATION 2 // CHRONICLE ROLL",
      creditsTitle: "三千二十三日。",
      creditsSubtitle: "百鬼あやめ 活動年表（2018 — 2026）",
      creditsSongPill: "♪ エンディングテーマ ── 『melting』 百鬼あやめ",
      castRoleVoice: "VOICE & PERFORMANCE",
      castNameVoice: "百鬼あやめ（ホロライブ2期生 / Nakiri Ayame）",
      castRoleSong: "ENDING THEME",
      castNameSong: "『melting』 ── 歌：百鬼あやめ（6周年記念オリジナルアニメMV）",
      castRoleRecord: "CHRONICLE RECORD",
      castNameRecord: "3,023 DAYS · 449 STREAMS · 1,730,000 SUBSCRIBERS · 208,551,125 VIEWS",
      castRoleDedicate: "DEDICATED TO",
      castNameDedicate: "現世で共に笑い歩んでくれたすべての「人間様・百鬼組」へ",
      codaTitle: "こんなきり、次の舞台・有明で。",
      codaSub: "AND THE ONI'S LAUGHTER ECHOES ON...",
      codaEnterBtn: "百鬼組アーカイブへ入る →",
      dockNowPlaying: "♪ 再生中：百鬼あやめ『melting』Official Anime MV",
      dockAutoHint: "（MV終了後に自動で専区へ移動します）",
      btnPauseScroll: "スクロール停止",
      btnResumeScroll: "スクロール再開",
      btnReplay: "最初から再生",
      btnEnterZoneDock: "専区へ進む →"
    },
    en: {
      coverCode: "NAKIRI AYAME · 2018.09.03 — 2026.12",
      coverTitle: "3,023 Days.",
      coverLead: "Welcome to the Nakiri Ayame Archive. From darkness, “Hana ni Bourei” rises as sakura petals drift first and a wisp of summer blue slowly blooms outward, while the top chronicle counter rewinds and a soft breeze riffles her open diary back to September 3, 2018.",
      btnPlayIntro: "▶ Play 8-Year Chronicle Intro",
      btnSkipCover: "Skip Intro & Enter Archive →",
      topIdent: "NAKIRI AYAME // 4-ACT MUSIC CHRONICLE",
      btnFlowing: "CRUISING",
      btnHolding: "PAUSED",
      btnSoundOn: "SOUND ON",
      btnSoundOff: "SOUND OFF",
      btnTypingKey: "Diary: Typewriter",
      btnTypingInstant: "Diary: Phrase Sync",
      diaryBrand: "SUMMER PICTURE DIARY · NAKIRI AYAME",
      diaryStampHtml: "KAWAYO<br>PASS",
      debutAuthorName: "Nakiri Ayame 😈 hololive Gen 2",
      debutTweetBadge: "FIRST POST · DEBUT",
      debutTweetText: "人間様たちこんなきりー！やほ～～！😈✨\nバーチャル鬼神の百鬼あやめというぞ！\nCame from Kakuriyo with my shikigami—hoping to get along with everyone in this world through all kinds of streams!",
      debutTweetFootLeft: "2018.09.03 · YouTube Debut",
      debutTweetFootRight: "【Debut】New Virtual Oni God Nakiri Ayame!",
      btnNextZoneTop: "Enter Ayame Archive →",
      btnNextZoneTopShort: "Enter →",
      lblSubscribers: "SUBSCRIBERS",
      lblViews: "TOTAL VIEWS",
      lblArchive: "ARCHIVE",
      lblDay: "DAY",
      lblTMinus: "REWIND",
      liveVoicePrefix: "VOICE · ",
      cinemaCoverPrefix: "♪ 7TH 3D LIVE · ",
      liveRemainTpl: "{s}s",
      mvRemainTpl: "{s}s",
      creditsKicker: "▷ HOLOLIVE GENERATION 2 // CHRONICLE ROLL",
      creditsTitle: "3,023 Days.",
      creditsSubtitle: "Nakiri Ayame Activity Chronicle (2018 — 2026)",
      creditsSongPill: "♪ Ending Theme ── “melting” by Nakiri Ayame",
      castRoleVoice: "VOICE & PERFORMANCE",
      castNameVoice: "Nakiri Ayame (hololive JP Generation 2)",
      castRoleSong: "ENDING THEME",
      castNameSong: "“melting” ── Vocals: Nakiri Ayame (6th Anniversary Anime MV)",
      castRoleRecord: "CHRONICLE RECORD",
      castNameRecord: "3,023 DAYS · 449 STREAMS · 1,730,000 SUBSCRIBERS · 208,551,125 VIEWS",
      castRoleDedicate: "DEDICATED TO",
      castNameDedicate: "Every “Dear Human” & Nakiri-gumi who laughed alongside her",
      codaTitle: "Konnakiri — see you at Ariake Arena.",
      codaSub: "AND THE ONI'S LAUGHTER ECHOES ON...",
      codaEnterBtn: "Enter Nakiri-gumi Archive →",
      dockNowPlaying: "♪ Now Playing: Nakiri Ayame “melting” Official Anime MV",
      dockAutoHint: "(Enters archive automatically when MV finishes)",
      btnPauseScroll: "Pause Scroll",
      btnResumeScroll: "Resume Scroll",
      btnReplay: "Replay Intro",
      btnEnterZoneDock: "Enter Archive →"
    }
  };

  const RAW_BEATS = [
    {
      id: "b1",
      act: 1,
      diaryPage: 0,
      runDur: OPENING_WIND.settleAt,
      dwell: OPENING_WIND.debutDwell,
      era: "ACT I · 2018.09.03 // DEBUT",
      fromDate: "2026.12.13",
      lockDate: "2018.09.03",
      fromSubs: FINAL_SUBS_TOTAL,
      lockSubs: 0,
      fromViews: FINAL_VIEWS_TOTAL,
      lockViews: 0,
      fromVod: FINAL_VOD_TOTAL,
      lockVod: 0,
      hero: 0,
      mode: "wind_diary_debut",
      eyebrow: "2018.09.03",
      gold: true,
      diarySpec: {
        isDebutCard: true,
        hero: 0,
        pageLabel: "DEBUT · 2018.09.03",
        archiveMeta: "2018.09.03 · @nakiriayame 初推 ＆ YouTube 初配信",
        dateJp: "2018年 9月 3日（月）",
        weather: "sun",
        cues: {
          zh: [[0.18, "2018年9月3日。這一天，百鬼あやめ出道。"]],
          ja: [[0.18, "2018年9月3日。この日、百鬼あやめデビュー。"]],
          en: [[0.18, "September 3, 2018. On this day, Nakiri Ayame made her debut."]]
        }
      },
      i18n: {
        zh: { pin: "2018.09.03 百鬼あやめ出道", title: "" },
        ja: { pin: "2018.09.03 百鬼あやめデビュー", title: "" },
        en: { pin: "2018.09.03 Nakiri Ayame Debut", title: "" }
      },
      clip: null
    },
    {
      id: "b2",
      act: 1,
      diaryPage: 1,
      runDur: 0.40,
      dwell: 17.20,
      era: "ACT I · 絵日記 01 / 07",
      fromDate: "2018.09.03",
      lockDate: "2019.10.14",
      fromSubs: 0,
      lockSubs: 108000,
      fromViews: 0,
      lockViews: 6900000,
      fromVod: 0,
      lockVod: 55,
      hero: 36,
      mode: "picture_diary",
      eyebrow: "2019.10.14",
      gold: false,
      diarySpec: {
        hero: 36,
        pageLabel: "PAGE 01 / 07",
        archiveMeta: "2019.10.14 · 【3D放送】みんなのリズム天国全クリするまで終われない!!!!!!!!!",
        dateJp: "2019年 10月 14日（月）",
        weather: "sun",
        cues: {
          zh: [
            [0.25, "「喂～各位人類大人們！百鬼安安！呀吼～！」"],
            [7.60, "「超級久違的 3D 直播喔！」"],
            [11.60, "「3D 耶——！有在看嗎？有在看嗎？耶——！」"]
          ],
          ja: [
            [0.25, "「おーい、人間様たちー！こんなきりー！やっほー！」"],
            [7.60, "「めちゃめちゃ久しぶりの3D放送だよ！」"],
            [11.60, "「3Dイェーイ！見てる？見てる？イェーイ！」"]
          ],
          en: [
            [0.25, "“Hey there, dear humans! Konnakiri! Yahoo~!”"],
            [7.60, "“It's a super long-awaited 3D stream today!”"],
            [11.60, "“3D yay—! Are you watching? Are you watching? Yay—!”"]
          ]
        }
      },
      i18n: {
        zh: { pin: "2019.10.14 繪日記① 3D 元氣招呼", title: "" },
        ja: { pin: "2019.10.14 絵日記① 3D元気な挨拶", title: "" },
        en: { pin: "2019.10.14 Diary ① 3D Greeting", title: "" }
      },
      clip: {
        kind: "voice",
        vid: "FGe0f7lE-EI",
        start: 74.6,
        end: 91.8,
        lines: { zh: [], ja: [], en: [] }
      }
    },
    {
      id: "b3",
      act: 1,
      diaryPage: 2,
      runDur: 0.40,
      dwell: 15.60,
      era: "ACT I · 絵日記 02 / 07",
      fromDate: "2019.10.14",
      lockDate: "2020.04.27",
      fromSubs: 108000,
      lockSubs: 210000,
      fromViews: 6900000,
      lockViews: 14200000,
      fromVod: 55,
      lockVod: 70,
      hero: 37,
      mode: "picture_diary",
      eyebrow: "2020.04.27",
      gold: false,
      diarySpec: {
        hero: 37,
        pageLabel: "PAGE 02 / 07",
        archiveMeta: "2020.04.27 · 【APEX】APEX道場！！！！いざ修行！！！",
        dateJp: "2020年 4月 27日（月）",
        weather: "moon",
        cues: {
          zh: [
            [0.15, "「哈啊……等一下，剛才手抖到不行耶！」"],
            [5.00, "「而且你看現在，游標整個抖到噗嚕噗嚕的啦！啊哈哈！」"],
            [11.50, "「太棒啦——！第一場就拿下冠軍啦！好耶！」"]
          ],
          ja: [
            [0.15, "「はぁ…ちょっと、超震えた今！」"],
            [5.00, "「しかも今さ、カーソルめっちゃぷるぷる震えとるよ今！あははっ！」"],
            [11.50, "「やったー！初手チャンポン取ったー！やったぁ！」"]
          ],
          en: [
            [0.15, "“Haa... wait, my hands were shaking so hard just now!”"],
            [5.00, "“Look—my cursor is still trembling like crazy right now! Ahaha!”"],
            [11.50, "“Yay—! Took Champion on the very first match! Woohoo!”"]
          ]
        }
      },
      i18n: {
        zh: { pin: "2020.04.27 繪日記② 手抖首場奪冠", title: "" },
        ja: { pin: "2020.04.27 絵日記② 初手チャンポン", title: "" },
        en: { pin: "2020.04.27 Diary ② Shaky First Win", title: "" }
      },
      clip: {
        kind: "voice",
        vid: "cjraJKf0yrk",
        start: 1922.5,
        end: 1938.1,
        lines: { zh: [], ja: [], en: [] }
      }
    },
    {
      id: "b4",
      act: 1,
      diaryPage: 3,
      runDur: 0.40,
      dwell: 18.30,
      era: "ACT I · 絵日記 03 / 07",
      fromDate: "2020.04.27",
      lockDate: "2020.06.01",
      fromSubs: 210000,
      lockSubs: 260000,
      fromViews: 14200000,
      lockViews: 17500000,
      fromVod: 70,
      lockVod: 74,
      hero: 3,
      mode: "picture_diary",
      eyebrow: "2020.06.01",
      gold: false,
      diarySpec: {
        hero: 3,
        pageLabel: "PAGE 03 / 07",
        archiveMeta: "2020.06.01 · 【#おにべろす】鬼とケルベロスが兎で遊ぶ末路",
        dateJp: "2020年 6月 1日（月）",
        weather: "sun",
        cues: {
          zh: [
            [0.05, "「哇哈哈哈哈……！」"],
            [6.58, "「哈哈哈……嗯！」"],
            [13.22, "「啊哈哈，畢竟這只是第一關嘛！」"]
          ],
          ja: [
            [0.05, "「わははははっ……！」"],
            [6.58, "「はははっ……んっ！」"],
            [13.22, "「あはは、まあこれ1面だからね！」"]
          ],
          en: [
            [0.05, "“Wahahahaha...!”"],
            [6.58, "“Hahaha... mm!”"],
            [13.22, "“Ahaha, well this is still just Stage 1!”"]
          ]
        }
      },
      i18n: {
        zh: { pin: "2020.06.01 繪日記③ 兔子人爆笑", title: "" },
        ja: { pin: "2020.06.01 絵日記③ 兎で大爆笑", title: "" },
        en: { pin: "2020.06.01 Diary ③ Bunny Man Laugh", title: "" }
      },
      clip: {
        kind: "voice",
        vid: "WPu7jvZUeHI",
        start: 675.5,
        end: 693.8,
        lines: { zh: [], ja: [], en: [] }
      }
    },
    {
      id: "b5",
      act: 1,
      diaryPage: 4,
      runDur: 0.40,
      dwell: 14.80,
      era: "ACT I · 絵日記 04 / 07",
      fromDate: "2020.06.01",
      lockDate: "2020.06.06",
      fromSubs: 260000,
      lockSubs: 272000,
      fromViews: 17500000,
      lockViews: 18400000,
      fromVod: 74,
      lockVod: 75,
      hero: 38,
      mode: "picture_diary",
      eyebrow: "2020.06.06",
      gold: false,
      diarySpec: {
        hero: 38,
        pageLabel: "PAGE 04 / 07",
        archiveMeta: "2020.06.06 · 【雑談】なにはなそっかな～～～～～",
        dateJp: "2020年 6月 6日（土）",
        weather: "moon",
        cues: {
          zh: [
            [0.30, "「吉魯啊，今天一直坐在余的膝蓋上，」"],
            [5.40, "「現在也還坐在上面呢，呵呵！」"],
            [9.20, "「一邊開雜談直播，大概吉魯也在旁邊聽著吧。」"]
          ],
          ja: [
            [0.30, "「じるがさ、余の膝の上に今日ずっと乗っておってさ、」"],
            [5.40, "「今も乗っておるんだけど、ふふっ！」"],
            [9.20, "「雑談配信をしながら、たぶんじるも聞いておるっていう感じになるんだけど。」"]
          ],
          en: [
            [0.30, "“Jiru has been sitting right on my lap this whole day,”"],
            [5.40, "“He's still sitting right here even now, hehe!”"],
            [9.20, "“While we chat on stream, it feels like Jiru is listening along beside us.”"]
          ]
        }
      },
      i18n: {
        zh: { pin: "2020.06.06 繪日記④ 膝上的吉魯陪聊", title: "" },
        ja: { pin: "2020.06.06 絵日記④ 膝の上のじる", title: "" },
        en: { pin: "2020.06.06 Diary ④ Jiru on Her Lap", title: "" }
      },
      clip: {
        kind: "voice",
        vid: "mx2ST27iK8U",
        start: 313.6,
        end: 328.4,
        lines: { zh: [], ja: [], en: [] }
      }
    },
    {
      id: "b6",
      act: 1,
      diaryPage: 5,
      runDur: 0.40,
      dwell: 20.60,
      era: "ACT I · 絵日記 05 / 07",
      fromDate: "2020.06.06",
      lockDate: "2020.08.03",
      fromSubs: 272000,
      lockSubs: 330000,
      fromViews: 18400000,
      lockViews: 22400000,
      fromVod: 75,
      lockVod: 88,
      hero: 34,
      mode: "picture_diary",
      eyebrow: "2020.08.03",
      gold: false,
      diarySpec: {
        hero: 34,
        pageLabel: "PAGE 05 / 07",
        archiveMeta: "2020.08.03 · 【APEX】お疲れ様会兼修行あぺ！",
        dateJp: "2020年 8月 3日（月）",
        weather: "cloud",
        cues: {
          zh: [
            [0.05, "「直播的時候雖然一直在笑，但其實余真的又害羞、又覺得超級不甘心的……」"],
            [6.65, "「老實說真的不甘心到快氣炸了，真的哭得好慘，超級不甘心……」"],
            [16.74, "「余真的絕對想要變強，所以練習會拚命加油的！」"]
          ],
          ja: [
            [0.05, "「配信ではずっと笑ってたけど、本当は恥ずかしいし、めっちゃ悔しくて……」"],
            [6.65, "「正直悔しすぎてめっちゃ泣いた、本当に悔しくて……」"],
            [16.74, "「余、絶対強くなりたいから、練習めっちゃ頑張る！」"]
          ],
          en: [
            [0.05, "“I kept smiling on stream, honestly I felt so shy and so frustrated...”"],
            [6.65, "“Truthfully I was so frustrated I cried so hard—it really hurt...”"],
            [16.74, "“I definitely want to get stronger, so I'll practice with everything I've got!”"]
          ]
        }
      },
      i18n: {
        zh: { pin: "2020.08.03 繪日記⑤ 不甘心的眼淚", title: "" },
        ja: { pin: "2020.08.03 絵日記⑤ 悔し涙と決意", title: "" },
        en: { pin: "2020.08.03 Diary ⑤ Tears & Resolve", title: "" }
      },
      clip: {
        kind: "voice",
        vid: "pBdcdVmIwzE",
        start: 9010.4,
        end: 9031.0,
        lines: { zh: [], ja: [], en: [] }
      }
    },
    {
      id: "b7",
      act: 1,
      diaryPage: 6,
      runDur: 0.40,
      dwell: 21.60,
      era: "ACT I · 絵日記 06 / 07",
      fromDate: "2020.08.03",
      lockDate: "2020.09.05",
      fromSubs: 330000,
      lockSubs: 400000,
      fromViews: 22400000,
      lockViews: 26800000,
      fromVod: 88,
      lockVod: 101,
      hero: 35,
      mode: "picture_diary",
      eyebrow: "2020.09.05",
      gold: true,
      diarySpec: {
        hero: 35,
        pageLabel: "PAGE 06 / 07",
        archiveMeta: "2020.09.05 · 【雑談】久しぶりの人間様達とおはなし！！",
        dateJp: "2020年 9月 5日（土）",
        weather: "moon",
        cues: {
          zh: [
            [0.28, "「然後希望能在那個舞台上，唱余的原創曲呢。」"],
            [9.52, "「要是能實現就好了……」"],
            [12.14, "「在大家面前，希望能充滿自信地唱跳余的歌就好了。」"]
          ],
          ja: [
            [0.28, "「そしてそのステージで、余のオリジナル曲を歌いたいなって。」"],
            [9.52, "「叶えられたらいいなあ……」"],
            [12.14, "「みんなの前で、自信を持って余の歌を歌って踊れたらいいな。」"]
          ],
          en: [
            [0.28, "“And on that solo live stage, I want to sing my own original songs.”"],
            [9.52, "“I really hope it comes true someday...”"],
            [12.14, "“In front of everyone, I want to sing and dance my songs with confidence.”"]
          ]
        }
      },
      i18n: {
        zh: { pin: "2020.09.05 繪日記⑥ 原創曲與演唱會之夢", title: "" },
        ja: { pin: "2020.09.05 絵日記⑥ ソロライブの夢", title: "" },
        en: { pin: "2020.09.05 Diary ⑥ Solo Live Dream", title: "" }
      },
      clip: {
        kind: "voice",
        vid: "TDcuzEGHDSE",
        start: 3435.0,
        end: 3456.6,
        lines: { zh: [], ja: [], en: [] }
      }
    },
    {
      id: "b8",
      act: 1,
      diaryPage: 7,
      runDur: 0.40,
      dwell: 24.60,
      era: "ACT I · 絵日記 07 / 07",
      fromDate: "2020.09.05",
      lockDate: "2020.11.12",
      fromSubs: 400000,
      lockSubs: 500000,
      fromViews: 26800000,
      lockViews: 33600000,
      fromVod: 101,
      lockVod: 125,
      hero: 6,
      mode: "picture_diary",
      eyebrow: "2020.11.12",
      gold: true,
      diarySpec: {
        hero: 6,
        pageLabel: "PAGE 07 / 07",
        archiveMeta: "2020.11.12 · 【歌枠】50万人いくまで終われない…！？久しぶりの歌枠！！！",
        dateJp: "2020年 11月 12日（木）",
        weather: "sun",
        cues: {
          zh: [
            [0.17, "「真的非常感謝大家讓余達成 50 萬訂閱！」"],
            [4.84, "「能夠和各位人類大人一起迎接這個時刻真的太好了，真的好開心。」"],
            [15.10, "「看到大家留言說『我一直相信妳一定能達成』，余真的覺得超級開心！」"]
          ],
          ja: [
            [0.17, "「50万人達成させてくれて、みんな本当にありがとう！」"],
            [4.84, "「人間様たちと一緒にこの瞬間を迎えられて本当によかった、めっちゃ嬉しい。」"],
            [15.10, "「『絶対いけるって信じてたよ』って言葉を見て、余ほんとにすごく嬉しかった！」"]
          ],
          en: [
            [0.17, "“Thank you all so much for bringing me to 500,000 subscribers!”"],
            [4.84, "“Being able to welcome this moment together with you dear humans makes me so happy.”"],
            [15.10, "“Seeing your messages saying ‘I always believed you'd make it’ truly meant everything!”"]
          ]
        }
      },
      i18n: {
        zh: { pin: "2020.11.12 繪日記⑦ 五十萬訂閱達成", title: "" },
        ja: { pin: "2020.11.12 絵日記⑦ 50万人達成", title: "" },
        en: { pin: "2020.11.12 Diary ⑦ 500K Milestone", title: "" }
      },
      clip: {
        kind: "voice",
        vid: "c-86erW1RgQ",
        start: 7709.7,
        end: 7734.3,
        lines: { zh: [], ja: [], en: [] }
      }
    },
    {
      id: "b9",
      act: 2,
      runDur: 2.8,
      dwell: 9.8,
      era: "ACT II · 2021.05.22 // GOODBYE SENGEN",
      fromDate: "2020.11.12",
      lockDate: "2021.05.22",
      fromSubs: 500000,
      lockSubs: 880000,
      fromViews: 33600000,
      lockViews: 74500000,
      fromVod: 125,
      lockVod: 168,
      hero: 8,
      mode: "vortex_wall_explosion",
      eyebrow: "2021.05.22 · COVER MV",
      gold: true,
      i18n: {
        zh: { pin: "2021.05.22 《グッバイ宣言》", title: "【歌ってみた】グッバイ宣言 / 百鬼あやめ cover" },
        ja: { pin: "2021.05.22 『グッバイ宣言』", title: "【歌ってみた】グッバイ宣言 / 百鬼あやめ cover" },
        en: { pin: "2021.05.22 “Goodbye Sengen”", title: "Goodbye Sengen / Nakiri Ayame cover" }
      },
      clip: null
    },
    {
      id: "b10",
      act: 2,
      runDur: 1.6,
      dwell: 16.9,
      era: "ACT II · 2021.07.08 // 1,000,000 SUBSCRIBERS",
      fromDate: "2021.05.22",
      lockDate: "2021.07.08",
      fromSubs: 880000,
      lockSubs: 1000000,
      fromViews: 74500000,
      lockViews: 88200000,
      fromVod: 168,
      lockVod: 179,
      hero: 9,
      mode: "ribbon_focus_gold",
      eyebrow: "2021.07.08 · 1,000,000 SUBSCRIBERS",
      gold: true,
      i18n: {
        zh: { pin: "2021.07.08 百萬訂閱達成 [原音]", title: "" },
        ja: { pin: "2021.07.08 登録者100万人突破 [肉声]", title: "" },
        en: { pin: "2021.07.08 1,000,000 Subscribers [Voice]", title: "" }
      },
      clip: {
        kind: "voice",
        vid: "VZuRwKIr34k",
        start: 329.0,
        end: 345.9,
        lines: {
          zh: [
            [0.16, "「頻道訂閱數突破一百萬人啦！太好了，謝謝大家！」"],
            [10.80, "「一百萬人了呢，大家都說恭喜——謝謝大家，真的非常感謝！」"]
          ],
          ja: [
            [0.16, "「チャンネル登録者100万人突破しましたー！やったー、ありがとう！」"],
            [10.80, "「100万人だよ、みんなおめでとうって——本当にありがとうございます！」"]
          ],
          en: [
            [0.16, "“We passed 1,000,000 subscribers! Yay, thank you everyone!”"],
            [10.80, "“One million people—thank you all so very much!”"]
          ]
        }
      }
    },
    {
      id: "b11",
      act: 2,
      runDur: 2.6,
      dwell: 10.6,
      era: "ACT II · 2021.11 – 2022.12 // ORIGINALS & 100M+ VIEWS",
      fromDate: "2021.07.08",
      lockDate: "2022.12.13",
      fromSubs: 1000000,
      lockSubs: 1330000,
      fromViews: 88200000,
      lockViews: 132000000,
      fromVod: 179,
      lockVod: 226,
      hero: 12,
      secondaryHero: 14,
      mode: "slot_reel_overshoot",
      eyebrow: "2021.11.03 · 2022.12.13 · ORIGINAL SONGS",
      gold: true,
      i18n: {
        zh: { pin: "2022.12.13 《宵の余、良い！》＆《夢花火》", title: "《宵の余、良い！》 · 《夢花火》 / 百鬼あやめ original" },
        ja: { pin: "2022.12.13 『宵の余、良い！』＆『夢花火』", title: "『宵の余、良い！』 · 『夢花火』 / 百鬼あやめ original" },
        en: { pin: "2022.12.13 “Yoi no Yo, Yoi!” & “Yumehanabi”", title: "“Yoi no Yo, Yoi!” · “Yumehanabi” / Nakiri Ayame original" }
      },
      clip: null
    },
    {
      id: "b12",
      act: 2,
      runDur: 1.6,
      dwell: 13.6,
      era: "ACT II · 2023.09.03 // 5TH ANNIVERSARY",
      fromDate: "2022.12.13",
      lockDate: "2023.09.03",
      fromSubs: 1330000,
      lockSubs: 1460000,
      fromViews: 132000000,
      lockViews: 164500000,
      fromVod: 226,
      lockVod: 257,
      hero: 17,
      secondaryHero: 16,
      mode: "dual_ribbon_focus",
      eyebrow: "2023.09.03 · 5TH ANNIVERSARY",
      gold: false,
      i18n: {
        zh: { pin: "2023.09.03 五週年紀念 [原音]", title: "" },
        ja: { pin: "2023.09.03 5周年記念配信 [肉声]", title: "" },
        en: { pin: "2023.09.03 5th Anniversary [Voice]", title: "" }
      },
      clip: {
        kind: "voice",
        vid: "nwBxJMXRBbQ",
        start: 671.6,
        end: 685.2,
        lines: {
          zh: [
            [0.22, "「欸等等、等等——『現在高二，小六的時候認識的』！？欸，好可怕！」"],
            [6.04, "「欸，高二是幾歲啊？17 歲左右嗎？」"]
          ],
          ja: [
            [0.22, "「えっ待って待って——『今高2、小6の時に知った』！？え、こわっ！」"],
            [6.04, "「え、高2って何歳？17歳ぐらい？」"]
          ],
          en: [
            [0.22, "“Wait, hold on—‘I'm a high school sophomore now and found you in 6th grade’!? Whoa!”"],
            [6.04, "“Wait, how old is a sophomore—around seventeen!?”"]
          ]
        }
      }
    },
    {
      id: "b13",
      act: 2,
      runDur: 2.8,
      dwell: 5.4,
      era: "ACT II · 2025.05.04 // VISUAL UPDATE",
      fromDate: "2023.09.03",
      lockDate: "2025.05.04",
      fromSubs: 1460000,
      lockSubs: 1650000,
      fromViews: 164500000,
      lockViews: 194000000,
      fromVod: 257,
      lockVod: 364,
      hero: 22,
      mode: "lantern_spiral_collapse",
      eyebrow: "2025.05.04 · VISUAL UPDATE",
      gold: true,
      i18n: {
        zh: { pin: "2025.05.04 視覺升級お披露目", title: "百鬼あやめ ビジュアルアップデートお披露目" },
        ja: { pin: "2025.05.04 ビジュアルアップデート", title: "百鬼あやめ ビジュアルアップデートお披露目" },
        en: { pin: "2025.05.04 Visual Update Reveal", title: "Nakiri Ayame Visual Update Reveal" }
      },
      clip: null
    },
    {
      id: "b14",
      act: 2,
      runDur: 0.5,
      dwell: 9.8,
      era: "2025.01.19 // HOLODONALD",
      fromDate: "2025.05.04",
      lockDate: "2025.05.04",
      fromSubs: 1650000,
      lockSubs: 1660000,
      fromViews: 194000000,
      lockViews: 196500000,
      fromVod: 364,
      lockVod: 368,
      hero: 21,
      mode: "pre_stage_hush",
      eyebrow: "2025.01.19",
      gold: false,
      i18n: {
        zh: { pin: "2025「歡迎光臨，えへへ！」 [原音]", title: "" },
        ja: { pin: "2025「いらっしゃいませ、えへへ！」 [肉声]", title: "" },
        en: { pin: "2025 “Welcome, ehehe!” [Voice]", title: "" }
      },
      clip: {
        kind: "voice",
        vid: "APCPEZpL0i0",
        start: 7130.6,
        end: 7140.2,
        fadeOutSec: 1.0,
        visOutSec: 0.9,
        lines: {
          zh: [
            [0.60, "「歡迎光臨——」"],
            [5.65, "「欸嘿嘿！」"]
          ],
          ja: [
            [0.60, "「いらっしゃいませ——」"],
            [5.65, "「えへへっ！」"]
          ],
          en: [
            [0.60, "“Welcome—”"],
            [5.65, "“Ehehe!”"]
          ]
        }
      }
    },
    {
      id: "b15",
      act: 3,
      runDur: 0.6,
      dwell: 89.2,
      era: "ACT III · 2025.09.03 // 7TH ANNIV 3D LIVE ～天女繚華～",
      fromDate: "2025.05.04",
      lockDate: "2025.09.03",
      fromSubs: 1660000,
      lockSubs: 1690000,
      fromViews: 196500000,
      lockViews: 202400000,
      fromVod: 368,
      lockVod: 382,
      hero: 23,
      mode: "tennyo_cinema_dance",
      eyebrow: "2025.09.03 · 7TH ANNIVERSARY 3D LIVE",
      gold: true,
      i18n: {
        zh: { pin: "2025.09.03 七週年《極楽浄土》演舞 [舞台]", title: "" },
        ja: { pin: "2025.09.03 7周年『極楽浄土』演舞 [3D LIVE]", title: "" },
        en: { pin: "2025.09.03 7th Live “Gokuraku Jodo”", title: "" }
      },
      clip: {
        kind: "mv",
        songLabel: "《極楽浄土》 / 百鬼あやめ 7周年記念ライブ ～天女繚華～",
        glowA: "rgba(226, 46, 76, 0.48)",
        glowB: "rgba(238, 192, 110, 0.34)",
        vid: "uRa-uLMea7w",
        start: 1176.0,
        end: 1264.4,
        fadeOutSec: 2.5,
        visOutSec: 2.2,
        lines: {
          zh: [
            [31.6, "♪ 月明かり昇る頃 灯る赤提灯"],
            [57.4, "♪ さあ 極楽浄土 歌えや歌え 心のままに"]
          ],
          ja: [
            [31.6, "♪ 月明かり昇る頃 灯る赤提灯"],
            [57.4, "♪ さあ 極楽浄土 歌えや歌え 心のままに"]
          ],
          en: [
            [31.6, "♪ Tsukiakari noboru koro tomoru aka-chochin"],
            [57.4, "♪ Saa Gokuraku Jodo utae ya utae kokoro no mama ni"]
          ]
        }
      }
    },
    {
      id: "b16",
      act: 4,
      runDur: 0.8,
      dwell: 16.4,
      era: "ACT IV · 2026.09.03 – 12.13 // 8TH ANNIVERSARY",
      fromDate: "2025.09.03",
      lockDate: "2026.12.13",
      fromSubs: 1690000,
      lockSubs: FINAL_SUBS_TOTAL,
      fromViews: 202400000,
      lockViews: FINAL_VIEWS_TOTAL,
      fromVod: 382,
      lockVod: FINAL_VOD_TOTAL,
      hero: 25,
      mode: "finale_lock",
      eyebrow: "2026.09.03 – 12.13",
      gold: true,
      i18n: {
        zh: { pin: "2026.12.13 八週年致謝 →《melting》 [原音]", title: "" },
        ja: { pin: "2026.12.13 8周年感謝 →『melting』 [肉声]", title: "" },
        en: { pin: "2026.12.13 8th Year → “melting” [Voice]", title: "" }
      },
      clip: {
        kind: "voice",
        vid: "Wj2CiJL8M4o",
        start: 293.4,
        end: 309.8,
        fadeOutSec: 2.2,
        visOutSec: 2.2,
        lines: {
          zh: [
            [0.08, "「8 週年！既然迎來了 8 週年——」"],
            [4.12, "「多虧了大家、托各位的福，竟然已經 8 週年了！」"],
            [11.20, "「這到底是怎麼一回事啊！雖然覺得不可思議——」"]
          ],
          ja: [
            [0.08, "「8周年！8周年を迎えたということで——」"],
            [4.12, "「みんなのおかげで、皆様のおかげでなんと8周年！」"],
            [11.20, "「どういうことだこれは！不思議だなと思いつつ——」"]
          ],
          en: [
            [0.08, "“8th Anniversary! Now that we've reached 8 years—”"],
            [4.12, "“Thanks to every single one of you, it's already been 8 whole years!”"],
            [11.20, "“How did that even happen!? It feels almost surreal—”"]
          ]
        }
      }
    }
  ];

  let accT = 0;
  const BEATS = RAW_BEATS.map((b) => {
    const tStart = accT;
    const tLock = accT + b.runDur;
    const tEnd = tLock + b.dwell;
    accT = tEnd;
    return Object.assign({}, b, { tStart, tLock, tEnd });
  });
  const TOTAL_DURATION = accT;
  const ACT2_START_T = BEATS[8].tStart;
  const ACT2_MUSIC_END_T = BEATS[12].tEnd;

  const CREDITS_ERAS_I18N = {
    zh: [
      {
        era: "2018 — 2019 // 幽世降臨與 3D 節奏天國耐久",
        items: [
          ["2018.09.03", "以 hololive JP 二期生身分<strong>正式出道降臨現世</strong>，「人間様たち、こんなきりー！」開啟八年物語"],
          ["2018.12.10", "展開<strong>《百鬼城建設計画》</strong>與二期生、FAMS 夥伴共築麥塊早期經典回憶"],
          ["2019.05 — 09", "3D 全身披露與麥塊釣魚傳奇，YouTube 頻道<strong>突破 10 萬銀盾</strong>"],
          ["2019.10.14", "經典<strong>《3D 節奏天國全破耐久》</strong>激戰逾五小時半，活力笑聲傳遍現世"]
        ]
      },
      {
        era: "2020 // 道場初手奪冠、兔子人狂笑、悔恨眼淚與五十萬歌回",
        items: [
          ["2020.04.27", "<strong>《APEX 道場》</strong>鑽石場首戰手抖奪下初手冠軍，開啟認真練槍修行之路"],
          ["2020.06.01", "鬼貝洛斯<strong>《Super Bunny Man》</strong>第一關失控狂笑與愛貓吉魯膝上陪聊日常"],
          ["2020.08 — 09", "<strong>Live2D ver.2.0 升級</strong>、賽後不甘心落淚誓言變強，並許下「個人演唱會唱跳原創曲」夢想"],
          ["2020.11.12", "舉辦<strong>「50 萬人達成前不結束」耐久歌回</strong>，與人類大人共同跨越五十萬訂閱大關"]
        ]
      },
      {
        era: "2021 — 2022 // 四千萬《グッバイ宣言》、百萬金盾與原創曲圓夢",
        items: [
          ["2021.05.22", "現象級翻唱<strong>《グッバイ宣言》MV</strong> 發布（累計突破 <strong>4,000 萬次觀看</strong>殿堂紀錄）"],
          ["2021.07.08", "YouTube 頻道正式突破 <strong>1,000,000 訂閱金盾</strong>，舉辦「ばたばた感謝祭」"],
          ["2021.08.08", "夏日透明感抒情翻唱<strong>《花に亡霊》MV</strong> 公開"],
          ["2021.10.02", "三週年 3D 演唱會首唱首支個人原創單曲<strong>《宵の余、良い！》</strong>，頻道<strong>總觀看正式破億</strong>"],
          ["2022.12.13", "生誕祭公開第二支個人原創單曲<strong>《夢花火》MV</strong>，冬夜祭典煙火旋律深入人心"]
        ]
      },
      {
        era: "2023 — 2024 // 五週年單曲連發與全動畫原創曲《melting》",
        items: [
          ["2023.03 — 06", "第三首原創單曲<strong>《かわ世》</strong>與人氣翻唱<strong>《きゅうくらりん》MV</strong> 接連公開"],
          ["2023.09.03", "出道<strong>五週年紀念直播</strong>暨翻唱<strong>《可愛くてごめん》MV</strong> 雙重獻禮"],
          ["2024.09.03", "出道<strong>六週年</strong>公開首支全動畫原創 MV<strong>《melting》</strong>，頻道跨越 160 萬訂閱"],
          ["2024.12.13", "2024 生誕祭 3D 演唱會<strong>《Dream Festival‼》</strong>與跨年倒數陪伴百鬼組迎新"]
        ]
      },
      {
        era: "2025 — 2027 // 天女繚華《極楽浄土》、雙億觀看與有明アリーナ",
        items: [
          ["2025.05.04", "<strong>百鬼あやめ Visual Update</strong> 全新視覺升級披露，動態細節全面革新"],
          ["2025.09.03", "七週年新衣裝 3D Live<strong>《天女繚華》</strong>（神演舞<strong>《極楽浄土》</strong>＆新原創曲<strong>《花吹雪》</strong>），<strong>總觀看突破 2 億次</strong>"],
          ["2026.09.03", "出道<strong>八週年紀念特別企劃</strong>公開新舊經紀人爆笑交接書"],
          ["2026.12.13", "<strong>2026 生誕祭剪輯鑑賞會</strong>，達成 <strong>173 萬訂閱・208,551,125 次總觀看</strong>"],
          ["2027.02.13–14", "邁向東京・有明アリーナ <strong>AyaFubuMi 1st Live「百花繚乱あやふぶみ」</strong>兩日公演"]
        ]
      }
    ],
    ja: [
      {
        era: "2018 — 2019 // 現世降臨と3Dリズム天国耐久",
        items: [
          ["2018.09.03", "ホロライブ2期生として<strong>デビュー降臨</strong>、「人間様たち、こんなきりー！」から始まる物語"],
          ["2019.05 — 10", "<strong>チャンネル登録者10万人銀盾突破</strong>と<strong>『3Dみんなのリズム天国全クリ耐久』</strong>達成"]
        ]
      },
      {
        era: "2020 // 初手チャンポン・百鬼リウムの笑い声・悔し涙・50万人歌枠",
        items: [
          ["2020.04 — 06", "<strong>『APEX道場』</strong>初手チャンポン、鬼べロス<strong>『Super Bunny Man』</strong>大爆笑回と愛猫じるの日常"],
          ["2020.08 — 09", "<strong>Live2D ver.2.0</strong>お披露目、大会の悔し涙と「オリジナル曲＆ソロライブ」の夢を語る"],
          ["2020.11.12", "<strong>50万人いくまで終われない歌枠</strong>にて人間様と共に登録者50万人達成"]
        ]
      },
      {
        era: "2021 — 2023 // 『グッバイ宣言』4,000万再生・100万人金盾・総再生1億突破",
        items: [
          ["2021.05.22", "<strong>『グッバイ宣言』cover MV</strong>公開（累計<strong>4,000万再生超</strong>の金字塔）"],
          ["2021.07.08", "YouTubeチャンネル登録者<strong>1,000,000人（金盾）突破</strong>「ばたばた感謝祭」"],
          ["2021.08.08", "夏の情景を澄んだ歌声で描いた<strong>『花に亡霊』cover MV</strong>公開"],
          ["2021.11.03", "初オリジナル曲<strong>『宵の余、良い！』MV</strong>公開、<strong>総再生1億回突破</strong>"],
          ["2022.12.13", "2ndオリジナル曲<strong>『夢花火』MV</strong>公開"],
          ["2023.09.03", "活動<strong>5周年記念配信</strong>＆<strong>『可愛くてごめん』cover MV</strong>公開"]
        ]
      },
      {
        era: "2024 — 2027 // 『melting』・7周年『極楽浄土』・総再生2億回突破・有明へ",
        items: [
          ["2024.09.03", "活動6周年・フルアニメオリジナルMV<strong>『melting』</strong>公開"],
          ["2025.05.04", "<strong>ビジュアルアップデート</strong>お披露目配信"],
          ["2025.09.03", "7周年新衣装3Dライブ<strong>『天女繚華』</strong>にて圧巻の<strong>『極楽浄土』</strong>演舞＆<strong>『花吹雪』</strong>公開、<strong>総再生2億回突破</strong>"],
          ["2026.12.13", "<strong>8周年＆生誕祭2026</strong>を経て、<strong>登録者173万人・総再生208,551,125回到達</strong>"],
          ["2027.02.13–14", "東京・有明アリーナ <strong>AyaFubuMi 1st Live「百花繚乱あやふぶみ」</strong>開催へ"]
        ]
      }
    ],
    en: [
      {
        era: "2018 — 2020 // PICTURE DIARY DAWN, 3D ENDURANCE, TEARS & 500K SINGING STREAM",
        items: [
          ["2018.09.03", "<strong>Hololive JP Gen 2 Debut</strong> — greeting “Dear Humans” with her first Konnakiri"],
          ["2019.10.14", "<strong>100,000 subscribers</strong> and iconic 5.5-hour <strong>3D Rhythm Heaven Clear Endurance</strong>"],
          ["2020.04 — 11", "<strong>APEX Dojo</strong> first win, <strong>Super Bunny Man</strong> laughter, Jiru chats, tournament resolve, solo-live dream & <strong>500K singing milestone</strong>"]
        ]
      },
      {
        era: "2021 — 2023 // 40M GOODBYE SENGEN, GOLDEN SHIELD & 100M+ VIEWS",
        items: [
          ["2021.05.22", "<strong>“Goodbye Sengen” Cover MV</strong> released (surpassing <strong>40,000,000+ views</strong>)"],
          ["2021.07.08", "Surpassed <strong>1,000,000 YouTube Subscribers</strong> (Golden Play Button)"],
          ["2021.08.08", "Released lyrical summer cover <strong>“Hana ni Bourei”</strong>"],
          ["2021.11 – 2023.09", "<strong>“Yoi no Yo, Yoi!”</strong>, <strong>“Yumehanabi”</strong> & <strong>“Kawaikute Gomen”</strong> surge past 164M views"]
        ]
      },
      {
        era: "2024 — 2027 // MELTING, 7TH LIVE GOKURAKU JODO, 208M+ VIEWS & ARIAKE",
        items: [
          ["2024.09.03", "6th Anniversary Full-Anime Original MV <strong>“melting”</strong>"],
          ["2025.09.03", "7th Anniversary 3D Live <strong>“Tennyo Ryouka”</strong> featuring <strong>“Gokuraku Jodo”</strong> & <strong>200,000,000+ Total Views</strong>"],
          ["2026.12.13", "8th Anniversary & 2026 Birthday — reaching <strong>1.73M Subscribers & 208,551,125 Total Views</strong>"],
          ["2027.02.13–14", "Next Stage: <strong>AyaFubuMi 1st Live “Hyakka Ryoran AyaFubuMi”</strong> at Ariake Arena"]
        ]
      }
    ]
  };

  // Data-only entry point. Never initialise the legacy player alongside v8.
  if (document.currentScript?.hasAttribute("data-chronicle-story")) {
    window.AyameChronicleStory = {
      RAW_BEATS, MEDIA, OPENING_WIND, WIND_LEAF_SPECS, HERO_TILE_MAP, UI_I18N,
      CREDITS_ERAS_I18N, parseDay, formatDay, ORIGIN_DAY, TOTAL_DAYS,
      clamp, lerp, hash01, smoothstep, chronoAccelEase
    };
    return;
  }

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function smoothstep(x) { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); }
  function easeOutExpo(x) { const c = clamp(x, 0, 1); return c === 1 ? 1 : 1 - Math.pow(2, -10 * c); }
  function hash01(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return s - Math.floor(s); }

  function chronoAccelEase(u) {
    const c = clamp(u, 0, 1);
    if (c < 0.36) return 0.5 * Math.pow(c / 0.36, 2.25) * 0.36;
    if (c < 0.72) return 0.18 + ((c - 0.36) / 0.36) * 0.64;
    const t = (c - 0.72) / 0.28;
    return 0.82 + (1 - Math.pow(1 - t, 2.4)) * 0.18;
  }

  function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function formatProtectedHtml(text) {
    const safe = escapeHtml(text);
    return safe.replace(/(《[^》]+》|『[^』]+』|〈[^〉]+〉|“[^”]+”|\d[\d,.]*\s*(?:萬人|萬|億|場|年|日|秒|%|\+))/g, '<span class="ay-nw">$1</span>');
  }

  let langOverride = "";
  function getLang() {
    if (langOverride && UI_I18N[langOverride]) return langOverride;
    try {
      const saved = localStorage.getItem("holodocchi.talent.lang");
      if (saved && UI_I18N[saved]) return saved;
    } catch {}
    const docLang = (document.documentElement.lang || navigator.language || "zh").toLowerCase();
    if (docLang.startsWith("ja")) return "ja";
    if (docLang.startsWith("en")) return "en";
    return "zh";
  }

  function ui(key, vars) {
    const lang = getLang();
    const dict = UI_I18N[lang] || UI_I18N.zh;
    let s = dict[key] !== undefined ? dict[key] : (UI_I18N.zh[key] || "");
    if (vars) {
      Object.keys(vars).forEach((k) => {
        s = s.replace("{" + k + "}", vars[k]);
      });
    }
    return s;
  }

  const state = {
    overlayActive: false,
    rafId: 0,
    phase: "cover",
    t: 0,
    hold: false,
    muted: false,
    diaryTypingMode: REDUCED_MOTION ? "instant" : "typewriter",
    lastDiaryPageKey: "",
    lastDialogueHtmlKey: "",
    windSoundMask: 0,
    windSettledSoundFired: false,
    stickersHydrated: false,
    sakuraClock: 0,
    singlePageTurn: null,
    musicLeadUnlocked: false,
    playClickedAt: 0,
    lastTs: 0,
    lastTickDate: "",
    lastLockedBeatId: "",
    act2Slammed: false,
    act3Slammed: false,
    flashAlpha: 0,
    flashColor: "#fff5e4",
    pointerX: 0,
    pointerY: 0,
    smoothPX: 0,
    smoothPY: 0,
    drag: null,
    activeClipBeatId: "",
    activeClipIsMv: false,
    activeClipInDiary: false,
    activeVoiceDeckIdx: 0,
    ytVoiceShowing: false,
    bgm1CurrentVol: 66,
    bgm2CurrentVol: 0,
    lastSentBgm1Vol: -1,
    lastSentBgm2Vol: -1,
    act1Started: false,
    act2Started: false,
    act2Prewarmed: false,
    clipTriggeredAt: 0,
    clipPlayStartedAt: 0,
    clipAudioEnv: 0,
    clipVisEnv: 0,
    lastSentVoiceVol: -1,
    lastSubText: "",
    lastFormattedTitle: "",
    outroBlackAlpha: 0,
    finalePrewarmed: false,
    finaleSongActive: false,
    finaleCurrentVol: 0,
    lastSentFinaleVol: -1,
    finaleAutoExitTimer: 0,
    turnOverlayTimer: 0,
    creditsScrollY: 0,
    creditsPaused: false,
    creditsUserHoldUntil: 0,
    creditsDrag: null
  };

  function getDiarySpec(beat) {
    if (!beat || (beat.mode !== "picture_diary" && beat.mode !== "wind_diary_debut")) return null;
    return beat.diarySpec || null;
  }

  function getEffectiveClip(beat) {
    if (!beat) return null;
    return beat.clip || null;
  }

  function getEffectiveHero(beat) {
    if (!beat) return 0;
    const ds = getDiarySpec(beat);
    if (ds && typeof ds.hero === "number") return ds.hero;
    return beat.hero || 0;
  }

  function beatText(beat) {
    const lang = getLang();
    return (beat.i18n && (beat.i18n[lang] || beat.i18n.zh)) || { pin: "", title: "" };
  }

  function clipLines(clip) {
    if (!clip || !clip.lines) return [];
    const lang = getLang();
    return clip.lines[lang] || clip.lines.zh || [];
  }

  const typingCache = new Map();
  function buildCueTypingSchedule(str, lang, startOffset, maxDuration) {
    const maxKey = maxDuration ? maxDuration.toFixed(2) : "0";
    const key = lang + "|" + startOffset.toFixed(2) + "|" + maxKey + "|" + str;
    if (typingCache.has(key)) return typingCache.get(key);
    const items = [];
    let rel = 0;
    if (!str) {
      const emptyRes = { items, endAt: startOffset };
      typingCache.set(key, emptyRes);
      return emptyRes;
    }
    if (lang === "en") {
      const words = str.match(/\S+\s*/g) || [str];
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        items.push({ rel, text: w });
        let step = 0.082 + Math.min(0.05, w.trim().length * 0.006);
        if (/[,.;:!?—”"]\s*$/.test(w)) step += 0.12;
        rel += step;
      }
    } else if (lang === "ja") {
      const chars = Array.from(str);
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        items.push({ rel, text: ch });
        let step = 0.046;
        if (/[ー〜～]/.test(ch)) step = 0.028;
        else if (/[\u4e00-\u9faf]/.test(ch)) step = 0.068;
        else if (/[、。！？…」』\s]/.test(ch)) step = 0.13;
        rel += step;
      }
    } else {
      const chars = Array.from(str);
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        items.push({ rel, text: ch });
        let step = 0.054 + hash01(i * 3.7) * 0.015;
        if (/[，、。！？～—…」』\s]/.test(ch)) step = 0.135;
        rel += step;
      }
    }
    const scale = (maxDuration && rel > maxDuration && rel > 0.05) ? (maxDuration / rel) : 1;
    const scaledItems = items.map((it) => ({ at: startOffset + it.rel * scale, text: it.text }));
    const res = { items: scaledItems, endAt: startOffset + rel * scale };
    typingCache.set(key, res);
    return res;
  }

  function evaluateSyncedDiaryCues(cues, elapsedSec, totalDur, lang, isInstant) {
    if (!cues || !cues.length) {
      return { rows: [], allDone: true };
    }
    const rows = [];
    let allDone = true;
    for (let i = 0; i < cues.length; i++) {
      const startAt = cues[i][0];
      const fullText = cues[i][1] || "";
      const nextAt = i + 1 < cues.length ? cues[i + 1][0] : Math.max(startAt + 1.8, totalDur - 0.35);
      const budget = Math.max(0.7, (nextAt - startAt) * 0.88);
      if (elapsedSec < startAt) {
        allDone = false;
        continue;
      }
      if (isInstant || REDUCED_MOTION) {
        const isCur = i === cues.length - 1 || elapsedSec < nextAt;
        rows.push({ text: fullText, showCursor: false, isCurrent: isCur });
        if (i === cues.length - 1 && elapsedSec < startAt + 0.6) allDone = false;
      } else {
        const sched = buildCueTypingSchedule(fullText, lang, startAt, budget);
        let out = "";
        for (let k = 0; k < sched.items.length; k++) {
          if (elapsedSec >= sched.items[k].at) out += sched.items[k].text;
          else break;
        }
        const cueDone = elapsedSec >= sched.endAt + 0.05;
        if (!cueDone) allDone = false;
        const isCur = !cueDone || i === cues.length - 1 || elapsedSec < nextAt;
        rows.push({ text: out, showCursor: !cueDone, isCurrent: isCur });
      }
    }
    if (rows.length < cues.length) allDone = false;
    return { rows, allDone };
  }

  function buildLeftPageStickersMarkup() {
    const parts = [];
    for (let i = 0; i < LEFT_PAGE_STICKERS.length; i++) {
      const st = LEFT_PAGE_STICKERS[i];
      parts.push(
        '<div class="ay-memory-sticker">' +
          '<img class="ay-memory-sticker-img" data-sticker-hero="' + st.hero + '" alt="" src="">' +
          '<span class="ay-memory-sticker-cap">' + escapeHtml(st.cap) + '</span>' +
        '</div>'
      );
    }
    return parts.join("");
  }

  function ensureZoneHooksAndOverlay() {
    const tabs = document.getElementById("tzTabs");
    if (tabs && !tabs.querySelector('[data-tab="chronicle"]')) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "tab");
      btn.className = "tz-tab";
      btn.setAttribute("data-tab", "chronicle");
      btn.setAttribute("aria-selected", "false");
      btn.setAttribute("data-i18n", "tabChronicle");
      btn.textContent = "大事記";
      const overviewBtn = tabs.querySelector('[data-tab="overview"]');
      if (overviewBtn && overviewBtn.nextSibling) {
        tabs.insertBefore(btn, overviewBtn.nextSibling);
      } else {
        tabs.appendChild(btn);
      }
    }

    const randomBtn = document.getElementById("tzRandomBtn");
    if (randomBtn && !document.getElementById("tzReplayIntroBtn")) {
      let group = randomBtn.closest(".tz-hero-cta-group");
      if (!group && randomBtn.parentElement) {
        group = document.createElement("div");
        group.className = "tz-hero-cta-group";
        randomBtn.parentElement.insertBefore(group, randomBtn);
        group.appendChild(randomBtn);
      }
      if (group) {
        const replayBtn = document.createElement("button");
        replayBtn.id = "tzReplayIntroBtn";
        replayBtn.type = "button";
        replayBtn.className = "tz-hero-sec-btn";
        replayBtn.setAttribute("data-i18n", "replayIntroBtn");
        replayBtn.textContent = "▶ 重映八年序幕";
        replayBtn.addEventListener("click", () => openIntroOverlay(true));
        group.appendChild(replayBtn);

        if (!document.getElementById("tzJumpChronicleBtn")) {
          const jumpBtn = document.createElement("button");
          jumpBtn.id = "tzJumpChronicleBtn";
          jumpBtn.type = "button";
          jumpBtn.className = "tz-hero-sec-btn";
          jumpBtn.setAttribute("data-i18n", "jumpChronicleBtn");
          jumpBtn.textContent = "📅 八年大事記";
          jumpBtn.addEventListener("click", () => {
            const tabBtn = document.querySelector('#tzTabs [data-tab="chronicle"]');
            if (tabBtn) tabBtn.click();
          });
          group.appendChild(jumpBtn);
        }
      }
    }

    let existing = document.getElementById("ayIntroOverlay");
    if (existing) return existing;

    const wrap = document.createElement("div");
    wrap.id = "ayIntroOverlay";
    wrap.hidden = true;
    wrap.setAttribute("aria-label", "Nakiri Ayame 8-Year Chronicle Intro v7");
    wrap.innerHTML = [
      '<div class="ay-act1-mv-backdrop" id="ayAct1MvBackdrop" aria-hidden="true">',
      '  <div class="ay-act1-mv-panoramic">',
      '    <img class="ay-act1-mv-fallback" id="ayAct1MvFallbackImg" alt="" src="">',
      '    <div class="ay-act1-mv-yt-wrap"><div id="ayYtBgmMount"></div></div>',
      '  </div>',
      '  <div class="ay-act1-mv-tint"></div>',
      '</div>',
      '<canvas id="ayStageCanvas"></canvas>',
      '<canvas id="ayBookFlipCanvas" aria-hidden="true"></canvas>',
      '<div class="ay-bgm-hidden-deck" aria-hidden="true"><div id="ayYtBgm2Mount"></div></div>',
      '<div class="ay-reg-mark ay-reg-tl"></div>',
      '<div class="ay-reg-mark ay-reg-tr"></div>',
      '<div class="ay-reg-mark ay-reg-bl"></div>',
      '<div class="ay-reg-mark ay-reg-br"></div>',
      '<header class="ay-top-bar">',
      '  <div class="ay-site-ident"><span class="ay-ident-dot"></span><span id="ayTopIdentText">NAKIRI AYAME // 4-ACT MUSIC CHRONICLE</span></div>',
      '  <div class="ay-corner-tools">',
      '    <div class="ay-lang-group" role="group" aria-label="Language">',
      '      <button type="button" class="ay-lang-pill" data-ay-lang="zh">繁中</button>',
      '      <button type="button" class="ay-lang-pill" data-ay-lang="ja">日本語</button>',
      '      <button type="button" class="ay-lang-pill" data-ay-lang="en">EN</button>',
      '    </div>',
      '    <button type="button" class="ay-diary-tool-pill" id="ayDiaryTypingBtn" hidden>日記：逐字跟讀</button>',
      '    <button type="button" class="ay-micro-btn" id="ayFlowBtn" hidden>巡航中</button>',
      '    <button type="button" class="ay-micro-btn" id="aySoundBtn">音響 ON</button>',
      '    <button type="button" class="ay-next-zone-btn" id="ayNextZoneTopBtn" hidden>進入百鬼專區 →</button>',
      '  </div>',
      '</header>',
      '<section class="ay-chrono-landmark" id="ayChronoLandmark" aria-label="Chronicle Coordinate">',
      '  <div class="ay-chrono-meta-row">',
      '    <span id="ayChronoEra">ACT I · 2018.09.03</span>',
      '    <span class="ay-chrono-state-tag" id="ayChronoStateTag">● LOCKED</span>',
      '  </div>',
      '  <div class="ay-date-bracket-wrap">',
      '    <span class="ay-bracket-glyph">[</span>',
      '    <div class="ay-chrono-date" id="ayChronoDate">2018.09.03</div>',
      '    <span class="ay-bracket-glyph">]</span>',
      '  </div>',
      '  <div class="ay-chrono-metrics">',
      '    <div class="ay-m-cell"><span class="ay-m-lbl" id="aySubsLbl">SUBSCRIBERS</span><span class="ay-m-val subs" id="ayChronoSubs">0</span></div>',
      '    <span class="ay-m-div"></span>',
      '    <div class="ay-m-cell"><span class="ay-m-lbl" id="ayViewsLbl">TOTAL VIEWS</span><span class="ay-m-val views" id="ayChronoViews">0</span></div>',
      '    <span class="ay-m-div"></span>',
      '    <div class="ay-m-cell"><span class="ay-m-lbl" id="ayChronoDayLbl">DAY</span><span class="ay-m-val" id="ayChronoDay">0</span></div>',
      '    <span class="ay-m-div"></span>',
      '    <div class="ay-m-cell"><span class="ay-m-lbl" id="ayVodLbl">ARCHIVE</span><span class="ay-m-val" id="ayChronoVod">#0</span></div>',
      '  </div>',
      '  <div class="ay-horizon-compass" id="ayHorizonCompass">',
      '    <div class="ay-horizon-tip" id="ayHorizonTip">2018.09.03</div>',
      '    <div class="ay-horizon-rail"></div>',
      '    <div class="ay-horizon-progress" id="ayHorizonProgress"></div>',
      '    <div class="ay-horizon-needle" id="ayHorizonNeedle"></div>',
      '    <div id="ayHorizonPins"></div>',
      '    <div class="ay-horizon-years"><span>2018</span><span>19</span><span>20</span><span>21</span><span>22</span><span>23</span><span>24</span><span>25</span><span>2026</span></div>',
      '  </div>',
      '</section>',
      '<section class="ay-picture-diary-stage" id="ayPictureDiary" aria-label="Summer Picture Diary">',
      '  <div class="ay-diary-3d-rig" id="ayDiary3dRig">',
      '    <div class="ay-diary-outside-meta">',
      '      <span id="ayDiaryOutsidePage">DEBUT · 2018.09.03</span>',
      '      <span class="ay-diary-outside-title" id="ayDiaryOutsideTitle">2018.09.03 · @nakiriayame 初推 ＆ YouTube 初配信</span>',
      '    </div>',
      '    <div class="ay-diary-hardcover-shell">',
      '      <div class="ay-diary-bookmark-ribbon" aria-hidden="true"></div>',
      '      <div class="ay-diary-book-spread">',
      '        <div class="ay-diary-left-page" id="ayDiaryLeftPage" aria-hidden="true">',
      '          <div class="ay-left-page-header"><span>百鬼組の記憶 · 手帳貼紙</span><span class="ay-left-page-sub">2018.09 —</span></div>',
      '          <div class="ay-sticker-collage" id="ayStickerCollage">' + buildLeftPageStickersMarkup() + '</div>',
      '          <div class="ay-left-page-note"><span>なつやすみ絵日記</span><span>No. 01</span></div>',
      '        </div>',
      '        <div class="ay-book-spine-crease" id="ayBookSpineCrease" aria-hidden="true"></div>',
      '        <div class="ay-diary-notebook" id="ayDiaryNotebook">',
      '        <div class="ay-diary-header-row">',
      '          <div class="ay-diary-book-brand"><span id="ayDiaryBrandText">なつやすみ絵日記帳 · 百鬼あやめ</span><span class="ay-diary-page-badge" id="ayDiaryBadge">♪ 花に亡霊</span></div>',
      '          <div class="ay-diary-date-weather">',
      '            <span id="ayDiaryDateJp">2018年 9月 3日（月）</span>',
      '            <span class="ay-diary-weather-strip" aria-hidden="true">',
      '              <i class="ay-diary-w-icon is-circled" data-w="sun">☀</i>',
      '              <i class="ay-diary-w-icon" data-w="cloud">☁</i>',
      '              <i class="ay-diary-w-icon" data-w="moon">🌙</i>',
      '            </span>',
      '          </div>',
      '        </div>',
      '        <div class="ay-diary-draw-box">',
      '          <div class="ay-diary-photo-inner" id="ayDiaryPhotoFrame">',
      '            <img class="ay-diary-photo-img" id="ayDiaryPhotoImg" alt="" src="">',
      '            <div class="ay-diary-debut-card" id="ayDiaryDebutCard">',
      '              <div class="ay-debut-tweet-paper">',
      '                <div class="ay-debut-tweet-head">',
      '                  <img class="ay-debut-tweet-avatar" id="ayDebutTweetAvatar" alt="" src="">',
      '                  <div class="ay-debut-tweet-author">',
      '                    <span class="ay-debut-tweet-name" id="ayDebutAuthorName">百鬼あやめ 😈 ホロライブ2期生</span>',
      '                    <span class="ay-debut-tweet-handle">@nakiriayame</span>',
      '                  </div>',
      '                  <span class="ay-debut-tweet-badge" id="ayDebutTweetBadge">初推 · 起點</span>',
      '                </div>',
      '                <p class="ay-debut-tweet-body" id="ayDebutTweetBody"></p>',
      '                <div class="ay-debut-tweet-foot">',
      '                  <span id="ayDebutTweetFootLeft">2018.09.03 · YouTube 初配信</span>',
      '                  <span id="ayDebutTweetFootRight">【初配信】新人バーチャル鬼神 百鬼あやめです！</span>',
      '                </div>',
      '              </div>',
      '            </div>',
      '          </div>',
      '        </div>',
      '          <div class="ay-diary-comp-box">',
      '            <div class="ay-diary-dialogue-lines" id="ayDiaryDialogueLines"></div>',
      '            <div class="ay-diary-stamp" id="ayDiaryStamp">かわ<br>余印</div>',
      '          </div>',
      '        </div>',
      '      </div>',
      '    </div>',
      '  </div>',
      '</section>',
      '<div class="ay-cinema-letterbox" id="ayCinemaLetterbox" aria-hidden="true">',
      '  <div class="ay-cinema-ambient-glow"></div>',
      '  <div class="ay-cinema-matte-top"></div>',
      '  <div class="ay-cinema-matte-bottom"></div>',
      '</div>',
      '<div class="ay-live-stage-box" id="ayLiveStageBox">',
      '  <div class="ay-live-top-strip"><span class="ay-live-badge" id="ayLiveBadge">VOICE</span><span class="ay-live-remain" id="ayLiveRemain"></span></div>',
      '  <div class="ay-voice-deck-slot" id="ayVoiceSlotA"><div id="ayYtVoiceMountA"></div></div>',
      '  <div class="ay-voice-deck-slot" id="ayVoiceSlotB"><div id="ayYtVoiceMountB"></div></div>',
      '  <div class="ay-cinema-mv-frost-ring"></div>',
      '  <div class="ay-cinema-mv-edge-melt"></div>',
      '</div>',
      '<div class="ay-live-subtitle-bar" id="ayLiveSubtitleBar" aria-live="polite">',
      '  <span class="ay-live-sub-dot" aria-hidden="true"></span>',
      '  <span class="ay-live-sub-text" id="ayLiveSubtitleText"></span>',
      '</div>',
      '<article class="ay-editorial-placard" id="ayEditorialPlacard">',
      '  <div class="ay-placard-main">',
      '    <div class="ay-placard-kicker" id="ayPlacardKicker"></div>',
      '    <h2 class="ay-placard-title" id="ayPlacardTitle"></h2>',
      '    <p class="ay-placard-desc" id="ayPlacardDesc"></p>',
      '  </div>',
      '</article>',
      '<div class="ay-outro-curtain" id="ayOutroCurtain" aria-hidden="true"></div>',
      '<section class="ay-cover-gate" id="ayCoverGate">',
      '  <div class="ay-gate-card">',
      '    <div class="ay-gate-code" id="ayCoverCode">NAKIRI AYAME · 2018.09.03 — 2026.12</div>',
      '    <h1 class="ay-gate-h1" id="ayCoverTitle">三千零二十三日。</h1>',
      '    <p class="ay-gate-lead" id="ayCoverLead"></p>',
      '    <div class="ay-gate-actions">',
      '      <button type="button" class="ay-btn-enter" id="ayEnterBtn">▶ 播放八年軌跡序幕</button>',
      '      <button type="button" class="ay-btn-skip-cover" id="aySkipCoverBtn">略過開場，直接進入專區 →</button>',
      '    </div>',
      '  </div>',
      '</section>',
      '<section class="ay-finale-gate" id="ayFinaleGate" hidden>',
      '  <div class="ay-finale-mv-stage" id="ayFinaleMvStage" aria-hidden="true">',
      '    <div class="ay-finale-mv-feather">',
      '      <div id="ayYtFinaleMvMount"></div>',
      '      <div class="ay-finale-mv-frost-ring"></div>',
      '      <div class="ay-finale-mv-edge-melt"></div>',
      '    </div>',
      '  </div>',
      '  <div class="ay-credits-viewport" id="ayCreditsViewport"><div class="ay-credits-track" id="ayCreditsTrack"></div></div>',
      '  <footer class="ay-credits-dock-bar">',
      '    <div class="ay-credits-now-playing"><span id="ayDockNowPlaying">♪ 正在播放：百鬼あやめ《melting》Official Anime MV</span><span class="ay-credits-auto-hint" id="ayDockAutoHint"></span></div>',
      '    <div class="ay-credits-actions">',
      '      <button type="button" class="ay-micro-btn" id="ayCreditsPauseBtn">暫停滾動</button>',
      '      <button type="button" class="ay-micro-btn" id="ayRestartBtn">重新播放</button>',
      '      <button type="button" class="ay-next-zone-btn" id="ayEnterZoneDockBtn">進入專區 →</button>',
      '    </div>',
      '  </footer>',
      '</section>'
    ].join("\n");

    document.body.insertBefore(wrap, document.body.firstChild);
    return wrap;
  }

  const overlay = ensureZoneHooksAndOverlay();
  if (!overlay) return;

  const els = {
    overlay,
    act1MvBackdrop: document.getElementById("ayAct1MvBackdrop"),
    act1MvFallbackImg: document.getElementById("ayAct1MvFallbackImg"),
    canvas: document.getElementById("ayStageCanvas"),
    bookFlipCanvas: document.getElementById("ayBookFlipCanvas"),
    topIdent: document.getElementById("ayTopIdentText"),
    diaryTypingBtn: document.getElementById("ayDiaryTypingBtn"),
    flowBtn: document.getElementById("ayFlowBtn"),
    soundBtn: document.getElementById("aySoundBtn"),
    nextZoneTopBtn: document.getElementById("ayNextZoneTopBtn"),
    landmark: document.getElementById("ayChronoLandmark"),
    era: document.getElementById("ayChronoEra"),
    stateTag: document.getElementById("ayChronoStateTag"),
    date: document.getElementById("ayChronoDate"),
    subsLbl: document.getElementById("aySubsLbl"),
    subs: document.getElementById("ayChronoSubs"),
    viewsLbl: document.getElementById("ayViewsLbl"),
    views: document.getElementById("ayChronoViews"),
    dayLbl: document.getElementById("ayChronoDayLbl"),
    day: document.getElementById("ayChronoDay"),
    vodLbl: document.getElementById("ayVodLbl"),
    vod: document.getElementById("ayChronoVod"),
    compass: document.getElementById("ayHorizonCompass"),
    tip: document.getElementById("ayHorizonTip"),
    progress: document.getElementById("ayHorizonProgress"),
    needle: document.getElementById("ayHorizonNeedle"),
    pins: document.getElementById("ayHorizonPins"),
    diaryStage: document.getElementById("ayPictureDiary"),
    diary3dRig: document.getElementById("ayDiary3dRig"),
    diaryNotebook: document.getElementById("ayDiaryNotebook"),
    diaryOutsidePage: document.getElementById("ayDiaryOutsidePage"),
    diaryOutsideTitle: document.getElementById("ayDiaryOutsideTitle"),
    diaryLeftPage: document.getElementById("ayDiaryLeftPage"),
    stickerCollage: document.getElementById("ayStickerCollage"),
    bookSpineCrease: document.getElementById("ayBookSpineCrease"),
    diaryBrandText: document.getElementById("ayDiaryBrandText"),
    diaryDateJp: document.getElementById("ayDiaryDateJp"),
    diaryPhotoFrame: document.getElementById("ayDiaryPhotoFrame"),
    diaryPhotoImg: document.getElementById("ayDiaryPhotoImg"),
    diaryDebutCard: document.getElementById("ayDiaryDebutCard"),
    debutAvatar: document.getElementById("ayDebutTweetAvatar"),
    debutAuthorName: document.getElementById("ayDebutAuthorName"),
    debutBadge: document.getElementById("ayDebutTweetBadge"),
    debutBody: document.getElementById("ayDebutTweetBody"),
    debutFootLeft: document.getElementById("ayDebutTweetFootLeft"),
    debutFootRight: document.getElementById("ayDebutTweetFootRight"),
    diaryDialogueLines: document.getElementById("ayDiaryDialogueLines"),
    diaryStamp: document.getElementById("ayDiaryStamp"),
    cinemaLetterbox: document.getElementById("ayCinemaLetterbox"),
    liveBox: document.getElementById("ayLiveStageBox"),
    voiceSlotA: document.getElementById("ayVoiceSlotA"),
    voiceSlotB: document.getElementById("ayVoiceSlotB"),
    liveBadge: document.getElementById("ayLiveBadge"),
    liveRemain: document.getElementById("ayLiveRemain"),
    subBar: document.getElementById("ayLiveSubtitleBar"),
    subText: document.getElementById("ayLiveSubtitleText"),
    placard: document.getElementById("ayEditorialPlacard"),
    pKicker: document.getElementById("ayPlacardKicker"),
    pTitle: document.getElementById("ayPlacardTitle"),
    pDesc: document.getElementById("ayPlacardDesc"),
    outroCurtain: document.getElementById("ayOutroCurtain"),
    cover: document.getElementById("ayCoverGate"),
    coverCode: document.getElementById("ayCoverCode"),
    coverTitle: document.getElementById("ayCoverTitle"),
    coverLead: document.getElementById("ayCoverLead"),
    enterBtn: document.getElementById("ayEnterBtn"),
    skipCoverBtn: document.getElementById("aySkipCoverBtn"),
    finale: document.getElementById("ayFinaleGate"),
    finaleMvStage: document.getElementById("ayFinaleMvStage"),
    creditsViewport: document.getElementById("ayCreditsViewport"),
    creditsTrack: document.getElementById("ayCreditsTrack"),
    dockNowPlaying: document.getElementById("ayDockNowPlaying"),
    dockAutoHint: document.getElementById("ayDockAutoHint"),
    creditsPauseBtn: document.getElementById("ayCreditsPauseBtn"),
    restartBtn: document.getElementById("ayRestartBtn"),
    enterZoneDockBtn: document.getElementById("ayEnterZoneDockBtn")
  };

  const stickerImgNodes = Array.from(els.stickerCollage ? els.stickerCollage.querySelectorAll(".ay-memory-sticker-img") : []);

  const ctx = els.canvas.getContext("2d", { alpha: true });
  const bctx = els.bookFlipCanvas ? els.bookFlipCanvas.getContext("2d", { alpha: true }) : null;
  let W = window.innerWidth;
  let H = window.innerHeight;
  let DPR = 1;

  const grainCanvas = document.createElement("canvas");
  grainCanvas.width = 128;
  grainCanvas.height = 128;
  (() => {
    const gctx = grainCanvas.getContext("2d");
    const img = gctx.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = (((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1 * 255;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 9;
    }
    gctx.putImageData(img, 0, 0);
  })();
  let grainPattern = null;

  const ambientSakuraPetals = Array.from({ length: 48 }, (_, i) => ({
    x: hash01(i * 3.1 + 0.13),
    y: hash01(i * 7.3 + 0.29),
    r: (i % 8 === 0 ? 8.2 : 3.9) + hash01(i * 5.9) * 4.5,
    vy: 0.018 + hash01(i * 11.1) * 0.022,
    vx: -0.023 - hash01(i * 13.7) * 0.019,
    swayAmp: 0.008 + hash01(i * 15.1) * 0.008,
    swayFreq: 0.46 + hash01(i * 9.3) * 0.40,
    phase: hash01(i * 17.3) * Math.PI * 2,
    spinSpeed: 0.70 + hash01(i * 19.1) * 1.12,
    warmGold: i % 5 === 0,
    softBokeh: i % 8 === 0
  }));

  const PAGE_TEX_W = 480;
  const PAGE_TEX_H = 516;
  const CURVE_STRIPS = 56;
  const pageTexCache = new Map();
  let backPageTexCanvas = null;

  let assetsLoaded = false;
  const wallImg = new Image();
  const heroImgs = MEDIA.heroes.map(() => new Image());

  function loadWithFallback(imgEl, urls) {
    const queue = urls.filter(Boolean).slice();
    const tryNext = () => {
      if (!queue.length) return;
      imgEl.src = queue.shift();
    };
    imgEl.onerror = tryNext;
    imgEl.onload = () => {
      if (imgEl.naturalWidth > 0 && imgEl.naturalWidth < 140 && queue.length > 0) {
        tryNext();
      }
    };
    tryNext();
  }

  function ensureAssetsLoaded() {
    if (assetsLoaded) return;
    assetsLoaded = true;
    loadWithFallback(wallImg, MEDIA.wall_sources);
    MEDIA.heroes.forEach((item, idx) => {
      const vid = item[0];
      const primaryPath = item[3];
      const relPath = primaryPath ? primaryPath.replace("/assets/talent/ayame/", "./") : "";
      const explicitFallback = item[4] || "";
      const isYtId = /^[A-Za-z0-9_-]{11}$/.test(vid);
      const candidates = [
        primaryPath,
        relPath,
        explicitFallback,
        isYtId ? ("https://i.ytimg.com/vi/" + vid + "/maxresdefault.jpg") : "",
        isYtId ? ("https://i.ytimg.com/vi/" + vid + "/hqdefault.jpg") : "",
        "/assets/talent/ayame/hero-classic.jpg"
      ];
      loadWithFallback(heroImgs[idx], candidates);
    });
  }

  function hydrateWindLeafThumbnails() {
    if (els.act1MvFallbackImg && !els.act1MvFallbackImg.getAttribute("src") && heroImgs[10] && heroImgs[10].src) {
      els.act1MvFallbackImg.src = heroImgs[10].src;
    }
    if (!state.stickersHydrated) {
      let allStickersReady = true;
      for (let i = 0; i < stickerImgNodes.length; i++) {
        const el = stickerImgNodes[i];
        if (!el.getAttribute("src")) {
          const hIdx = Number(el.getAttribute("data-sticker-hero") || 0);
          if (heroImgs[hIdx] && heroImgs[hIdx].src) {
            el.src = heroImgs[hIdx].src;
          } else {
            allStickersReady = false;
          }
        }
      }
      state.stickersHydrated = allStickersReady;
    }
  }

  function getStageRect() {
    const topSafe = W < 640 ? 152 : 168;
    const botSafe = W < 640 ? 148 : 146;
    const availH = Math.max(150, H - topSafe - botSafe);
    const availW = W * (W < 640 ? 0.90 : 0.72);
    const w = Math.min(availW, availH * (16 / 9), 900);
    const h = w * (9 / 16);
    return { x: (W - w) * 0.5, y: topSafe + (availH - h) * 0.46, w, h };
  }

  function getCinemaStageRect() {
    const topSafe = W < 640 ? 150 : 156;
    const botSafe = W < 640 ? 140 : 146;
    const availH = Math.max(170, H - topSafe - botSafe);
    const availW = Math.min(W * (W < 640 ? 0.94 : 0.90), 1180);
    const cinemaAspect = W < 640 ? 1.88 : 2.04;
    const w = Math.min(availW, availH * cinemaAspect);
    const h = w / cinemaAspect;
    return { x: (W - w) * 0.5, y: topSafe + (availH - h) * 0.48, w, h };
  }

  function getDiaryLiveRect() {
    if (els.diaryPhotoFrame && els.diaryStage && els.diaryStage.classList.contains("is-open")) {
      const b = els.diaryPhotoFrame.getBoundingClientRect();
      if (b.width > 40 && b.height > 30) {
        return { x: b.left, y: b.top, w: b.width, h: b.height };
      }
    }
    return getStageRect();
  }

  function syncLiveBoxRect(useCinema, inDiary) {
    const r = useCinema ? getCinemaStageRect() : (inDiary ? getDiaryLiveRect() : getStageRect());
    els.liveBox.style.left = r.x.toFixed(1) + "px";
    els.liveBox.style.top = r.y.toFixed(1) + "px";
    els.liveBox.style.width = r.w.toFixed(1) + "px";
    els.liveBox.style.height = r.h.toFixed(1) + "px";
    els.liveBox.classList.toggle("is-diary-photo", Boolean(inDiary && !useCinema));
  }

  function triggerPhysicalDiaryTurnOverlay(prevBeat) {
    if (REDUCED_MOTION || !prevBeat) return;
    const ds = getDiarySpec(prevBeat);
    if (!ds) return;
    state.singlePageTurn = {
      key: "ep_" + prevBeat.id,
      dateJp: ds.dateJp || prevBeat.lockDate,
      hero: typeof ds.hero === "number" ? ds.hero : prevBeat.hero,
      hasPhoto: true,
      isDebutCard: Boolean(ds.isDebutCard),
      startedAt: performance.now(),
      durMs: 680
    };
  }

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    els.canvas.width = Math.round(W * DPR);
    els.canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    if (els.bookFlipCanvas && bctx) {
      els.bookFlipCanvas.width = Math.round(W * DPR);
      els.bookFlipCanvas.height = Math.round(H * DPR);
      bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      bctx.imageSmoothingEnabled = true;
      bctx.imageSmoothingQuality = "high";
    }
    grainPattern = ctx.createPattern(grainCanvas, "repeat");
    syncLiveBoxRect(state.activeClipIsMv, state.activeClipInDiary);
    if (state.phase === "ended") syncFinaleMvPosition();
  }
  window.addEventListener("resize", resize);

  let audioCtx = null;
  function ensureAudio() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function playOpticalTick(strength) {
    if (state.muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1120 + strength * 360, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.022);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.016 * strength, now + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.026);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  function playWindPageFlutter(strength) {
    if (state.muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const dur = 0.08 + (1 - strength) * 0.13;
    const len = Math.max(64, Math.floor(audioCtx.sampleRate * dur));
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    const amp = 0.015 + strength * 0.028;
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * amp;
    }
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(920 + strength * 720, now);
    filter.Q.setValueAtTime(0.8, now);
    src.connect(filter);
    filter.connect(audioCtx.destination);
    src.start(now);
  }

  function playPaperSettleRest() {
    if (state.muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(148, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.09);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.026, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  function playPaperTurnSound() {
    playWindPageFlutter(0.58);
  }

  function playSubImpact(heavy) {
    if (state.muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(heavy ? 110 : 86, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + (heavy ? 0.40 : 0.22));
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(heavy ? 0.14 : 0.055, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (heavy ? 0.44 : 0.25));
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.46);
  }

  let ytApiLoaded = false;
  let ytSecondaryRequested = false;
  let ytBgmPlayer = null;
  let ytBgmReady = false;
  let ytBgm2Player = null;
  let ytBgm2Ready = false;
  let ytFinalePlayer = null;
  let ytFinaleReady = false;

  const voiceDecks = [
    { idx: 0, mountId: "ayYtVoiceMountA", slotEl: els.voiceSlotA, player: null, ready: false, prewarmKey: "", prewarmStart: 0, prewarmParked: false, activeKey: "" },
    { idx: 1, mountId: "ayYtVoiceMountB", slotEl: els.voiceSlotB, player: null, ready: false, prewarmKey: "", prewarmStart: 0, prewarmParked: false, activeKey: "" }
  ];

  function getActiveVoiceDeck() {
    return voiceDecks[state.activeVoiceDeckIdx] || voiceDecks[0];
  }

  function getIdleVoiceDeck() {
    const activeIdx = state.activeClipBeatId ? state.activeVoiceDeckIdx : -1;
    if (activeIdx === 0 && !IS_MOBILE_SINGLE_AUDIO) return voiceDecks[1];
    return voiceDecks[0];
  }

  function applyYoutubeIframePolicies(player) {
    if (!player || typeof player.getIframe !== "function") return;
    try {
      const ifr = player.getIframe();
      if (!ifr) return;
      ifr.referrerPolicy = "strict-origin-when-cross-origin";
      ifr.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      ifr.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share");
    } catch {}
  }

  function ensureYouTubeApi(includeSecondary) {
    if (includeSecondary) ytSecondaryRequested = true;
    if (window.YT && window.YT.Player) {
      initYouTubeDecks();
      return;
    }
    if (ytApiLoaded) return;
    ytApiLoaded = true;
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      if (typeof prevReady === "function") {
        try { prevReady(); } catch {}
      }
      initYouTubeDecks();
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    document.head.appendChild(s);
  }

  function buildVoiceDeckPlayer(deck, originParam) {
    if (deck.player) return;
    const voiceVars = { playsinline: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, enablejsapi: 1 };
    if (IS_MOBILE_SINGLE_AUDIO) voiceVars.mute = 1;
    if (originParam) voiceVars.origin = originParam;
    deck.player = new window.YT.Player(deck.mountId, {
      width: "100%",
      height: "100%",
      videoId: deck.idx === 0 ? "FGe0f7lE-EI" : "cjraJKf0yrk",
      playerVars: voiceVars,
      events: {
        onReady: (ev) => {
          const pl = (ev && ev.target) || deck.player;
          applyYoutubeIframePolicies(pl);
          deck.ready = true;
          if (pl && pl.setVolume) pl.setVolume(0);
          if ((state.muted || IS_MOBILE_SINGLE_AUDIO) && pl && pl.mute) pl.mute();
          if (pl && pl.pauseVideo) pl.pauseVideo();
        },
        onStateChange: (ev) => {
          const pl = deck.player;
          if (!pl) return;
          if (deck.activeKey && state.activeClipBeatId === deck.activeKey) {
            if (ev.data === 1) {
              if (!state.ytVoiceShowing) {
                state.ytVoiceShowing = true;
                state.clipPlayStartedAt = performance.now();
              }
              deck.slotEl.classList.remove("is-prewarm");
              deck.slotEl.classList.add("is-active");
              els.liveBox.classList.remove("prewarming");
              els.liveBox.classList.add("active");
            } else if (ev.data === 0 && performance.now() - state.clipTriggeredAt > 1800) {
              stopVoiceClip();
            }
            return;
          }
          if (deck.prewarmKey && !deck.activeKey) {
            if (ev.data === 1 && !deck.prewarmParked) {
              deck.prewarmParked = true;
              try {
                pl.pauseVideo();
                pl.seekTo(deck.prewarmStart, true);
              } catch {}
            }
            return;
          }
          if (ev.data === 1) {
            try { pl.pauseVideo(); } catch {}
          }
        },
        onError: () => {
          if (deck.activeKey && state.activeClipBeatId === deck.activeKey) {
            state.ytVoiceShowing = false;
            els.liveBox.classList.remove("active", "prewarming");
            els.liveBox.style.opacity = "0";
          }
        }
      }
    });
    applyYoutubeIframePolicies(deck.player);
  }

  function initYouTubeDecks() {
    if (!state.overlayActive || !window.YT || !window.YT.Player) return;
    const rawOrigin = window.location.origin || "";
    const originParam = (/^https?:$/.test(window.location.protocol) && rawOrigin && rawOrigin !== "null") ? rawOrigin : undefined;

    if (!ytBgmPlayer) {
      const bgmVars = { playsinline: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, rel: 0, modestbranding: 1, enablejsapi: 1 };
      if (originParam) bgmVars.origin = originParam;
      ytBgmPlayer = new window.YT.Player("ayYtBgmMount", {
        width: "100%",
        height: "100%",
        videoId: SONG_ACT1.vid,
        playerVars: bgmVars,
        events: {
          onReady: (ev) => {
            const pl = (ev && ev.target) || ytBgmPlayer;
            applyYoutubeIframePolicies(pl);
            ytBgmReady = true;
            if (pl && pl.setVolume) pl.setVolume(66);
            if (state.muted && pl && pl.mute) pl.mute();
            if (state.phase === "flowing" && state.overlayActive) {
              syncBgmTrack(true);
            } else {
              try {
                if (pl && pl.cueVideoById) pl.cueVideoById({ videoId: SONG_ACT1.vid, startSeconds: SONG_ACT1.ytStart });
              } catch {}
            }
          },
          onStateChange: (ev) => {
            if (ev.data === 1 && !state.musicLeadUnlocked) {
              state.musicLeadUnlocked = true;
            }
          }
        }
      });
      applyYoutubeIframePolicies(ytBgmPlayer);
    }

    if (!ytSecondaryRequested) return;

    if (!ytBgm2Player && !IS_MOBILE_SINGLE_AUDIO) {
      const bgm2Vars = { playsinline: 1, controls: 0, rel: 0, modestbranding: 1, enablejsapi: 1 };
      if (originParam) bgm2Vars.origin = originParam;
      ytBgm2Player = new window.YT.Player("ayYtBgm2Mount", {
        width: "240",
        height: "135",
        videoId: SONG_ACT2.vid,
        playerVars: bgm2Vars,
        events: {
          onReady: (ev) => {
            const pl = (ev && ev.target) || ytBgm2Player;
            applyYoutubeIframePolicies(pl);
            ytBgm2Ready = true;
            if (pl && pl.setVolume) pl.setVolume(0);
            if (state.muted && pl && pl.mute) pl.mute();
            try {
              if (pl && pl.cueVideoById) pl.cueVideoById({ videoId: SONG_ACT2.vid, startSeconds: SONG_ACT2.ytStart });
            } catch {}
            if (state.phase === "flowing" && state.t >= ACT2_START_T && state.t < ACT2_MUSIC_END_T) {
              syncBgmTrack(true);
            }
          }
        }
      });
      applyYoutubeIframePolicies(ytBgm2Player);
    }

    buildVoiceDeckPlayer(voiceDecks[0], originParam);
    if (!IS_MOBILE_SINGLE_AUDIO) {
      buildVoiceDeckPlayer(voiceDecks[1], originParam);
    }

    if (!ytFinalePlayer) {
      const mvVars = { playsinline: 1, controls: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, disablekb: 1, enablejsapi: 1 };
      if (IS_MOBILE_SINGLE_AUDIO) mvVars.mute = 1;
      if (originParam) mvVars.origin = originParam;
      ytFinalePlayer = new window.YT.Player("ayYtFinaleMvMount", {
        width: "100%",
        height: "100%",
        videoId: FINALE_MV.vid,
        playerVars: mvVars,
        events: {
          onReady: (ev) => {
            const pl = (ev && ev.target) || ytFinalePlayer;
            applyYoutubeIframePolicies(pl);
            ytFinaleReady = true;
            if (pl && pl.setVolume) pl.setVolume(0);
            if ((state.muted || IS_MOBILE_SINGLE_AUDIO) && pl && pl.mute) pl.mute();
            if (state.phase === "ended" && state.overlayActive) {
              startFinaleMvDeck(false);
            } else if (state.finalePrewarmed && state.overlayActive) {
              startFinaleMvDeck(true);
            } else {
              try { if (pl && pl.pauseVideo) pl.pauseVideo(); } catch {}
            }
          },
          onStateChange: (ev) => {
            if (ev.data === 0 && state.phase === "ended" && state.finaleSongActive && state.overlayActive) {
              clearTimeout(state.finaleAutoExitTimer);
              state.finaleAutoExitTimer = setTimeout(() => {
                if (state.overlayActive && state.phase === "ended") {
                  completeAndEnterZone();
                }
              }, 1100);
            }
          }
        }
      });
      applyYoutubeIframePolicies(ytFinalePlayer);
    }
  }

  function startFinaleMvDeck(isPrewarm) {
    if (!isPrewarm) {
      state.finaleSongActive = true;
      clearTimeout(state.finaleAutoExitTimer);
      if (ytBgmReady && ytBgmPlayer && ytBgmPlayer.pauseVideo && !IS_MOBILE_SINGLE_AUDIO) {
        try { ytBgmPlayer.pauseVideo(); } catch {}
      }
      if (ytBgm2Ready && ytBgm2Player && ytBgm2Player.pauseVideo) {
        try { ytBgm2Player.pauseVideo(); } catch {}
      }
      if (IS_MOBILE_SINGLE_AUDIO && ytBgmReady && ytBgmPlayer && ytBgmPlayer.loadVideoById) {
        try {
          if (state.muted) ytBgmPlayer.mute();
          else ytBgmPlayer.unMute();
          state.finaleCurrentVol = state.muted ? 0 : 80;
          state.lastSentFinaleVol = -1;
          ytBgmPlayer.setVolume(Math.round(state.finaleCurrentVol));
          ytBgmPlayer.loadVideoById({ videoId: FINALE_MV.vid, startSeconds: FINALE_MV.start });
        } catch {}
      }
    }

    ensureYouTubeApi(true);
    if (!ytFinaleReady || !ytFinalePlayer || !ytFinalePlayer.loadVideoById) return;
    const shouldMuteMvVisual = state.muted || IS_MOBILE_SINGLE_AUDIO;
    try {
      if (isPrewarm) {
        state.finaleCurrentVol = 0;
        state.lastSentFinaleVol = 0;
        ytFinalePlayer.setVolume(0);
        if (shouldMuteMvVisual) ytFinalePlayer.mute();
        else ytFinalePlayer.unMute();
        ytFinalePlayer.loadVideoById({ videoId: FINALE_MV.vid, startSeconds: FINALE_MV.start });
      } else if (state.finalePrewarmed) {
        if (shouldMuteMvVisual) ytFinalePlayer.mute();
        else ytFinalePlayer.unMute();
        const st = ytFinalePlayer.getPlayerState ? ytFinalePlayer.getPlayerState() : -1;
        if (st !== 1 && st !== 3) ytFinalePlayer.playVideo();
      } else {
        state.finaleCurrentVol = 0;
        state.lastSentFinaleVol = -1;
        ytFinalePlayer.setVolume(0);
        if (shouldMuteMvVisual) ytFinalePlayer.mute();
        else ytFinalePlayer.unMute();
        ytFinalePlayer.loadVideoById({ videoId: FINALE_MV.vid, startSeconds: FINALE_MV.start });
      }
    } catch {}
  }

  function startOpeningSongSync() {
    state.act1Started = false;
    state.act2Started = false;
    state.act2Prewarmed = false;
    state.finaleSongActive = false;
    state.musicLeadUnlocked = false;
    state.playClickedAt = performance.now();
    ensureYouTubeApi(true);
    syncBgmTrack(true);
  }

  function syncBgmTrack(forceSeek) {
    if (state.phase !== "flowing" || !state.overlayActive) return;
    state.finaleSongActive = false;

    if (state.t < ACT2_START_T) {
      const targetPos = clamp(SONG_ACT1.ytStart + state.t, 0, SONG_ACT1.ytEnd);
      if (ytBgmReady && ytBgmPlayer) {
        try {
          if (state.muted) ytBgmPlayer.mute();
          else ytBgmPlayer.unMute();
          if (!state.act1Started) {
            state.act1Started = true;
            ytBgmPlayer.loadVideoById({ videoId: SONG_ACT1.vid, startSeconds: targetPos });
          } else if (forceSeek) {
            ytBgmPlayer.seekTo(targetPos, true);
            if (!state.hold) ytBgmPlayer.playVideo();
          } else if (!state.hold) {
            const st = ytBgmPlayer.getPlayerState ? ytBgmPlayer.getPlayerState() : -1;
            if (st === 1 && !state.musicLeadUnlocked) state.musicLeadUnlocked = true;
            if (st !== 1 && st !== 3) ytBgmPlayer.playVideo();
          }
        } catch {}
      }
      if (ytBgm2Ready && ytBgm2Player) {
        if (state.t >= ACT2_START_T - 5.0 && !state.act2Prewarmed) {
          state.act2Prewarmed = true;
          try {
            ytBgm2Player.setVolume(0);
            ytBgm2Player.cueVideoById({ videoId: SONG_ACT2.vid, startSeconds: SONG_ACT2.ytStart });
          } catch {}
        } else if (state.act2Started) {
          state.act2Started = false;
          try { ytBgm2Player.pauseVideo(); } catch {}
        }
      }
    } else if (state.t >= ACT2_START_T && state.t < ACT2_MUSIC_END_T) {
      const act2Offset = clamp(SONG_ACT2.ytStart + (state.t - ACT2_START_T), SONG_ACT2.ytStart, SONG_ACT2.ytEnd);
      if (IS_MOBILE_SINGLE_AUDIO) {
        if (ytBgmReady && ytBgmPlayer) {
          try {
            if (!state.act2Started || forceSeek) {
              state.act2Started = true;
              state.act1Started = false;
              ytBgmPlayer.loadVideoById({ videoId: SONG_ACT2.vid, startSeconds: act2Offset });
            } else if (!state.hold) {
              const st = ytBgmPlayer.getPlayerState ? ytBgmPlayer.getPlayerState() : -1;
              if (st !== 1 && st !== 3) ytBgmPlayer.playVideo();
            }
          } catch {}
        }
      } else {
        if (ytBgmReady && ytBgmPlayer && state.act1Started && state.t > ACT2_START_T + 0.6) {
          state.act1Started = false;
          try { ytBgmPlayer.pauseVideo(); } catch {}
        }
        if (ytBgm2Ready && ytBgm2Player) {
          try {
            if (state.muted) ytBgm2Player.mute();
            else ytBgm2Player.unMute();
            if (!state.act2Started) {
              state.act2Started = true;
              ytBgm2Player.loadVideoById({ videoId: SONG_ACT2.vid, startSeconds: act2Offset });
            } else if (forceSeek) {
              ytBgm2Player.seekTo(act2Offset, true);
              if (!state.hold) ytBgm2Player.playVideo();
            } else if (!state.hold) {
              const st = ytBgm2Player.getPlayerState ? ytBgm2Player.getPlayerState() : -1;
              if (st !== 1 && st !== 3) ytBgm2Player.playVideo();
            }
          } catch {}
        }
      }
    } else {
      if (state.act1Started && ytBgmReady && ytBgmPlayer) {
        state.act1Started = false;
        try { ytBgmPlayer.pauseVideo(); } catch {}
      }
      if (state.act2Started) {
        state.act2Started = false;
        if (ytBgm2Ready && ytBgm2Player) {
          try { ytBgm2Player.pauseVideo(); } catch {}
        }
        if (IS_MOBILE_SINGLE_AUDIO && ytBgmReady && ytBgmPlayer) {
          try { ytBgmPlayer.pauseVideo(); } catch {}
        }
      }
    }
  }

  const CLIP_FADE_IN_SEC = 0.28;
  const CLIP_FADE_OUT_SEC = 1.05;
  const CLIP_VIS_IN_SEC = 0.14;
  const CLIP_VIS_OUT_SEC = 0.65;

  function getTimelineAudioZones() {
    let inMvSwitch = false;
    let inVoiceDuck = false;
    if (state.phase !== "flowing" || state.hold || state.drag) {
      return { inMvSwitch: false, inVoiceDuck: false };
    }
    for (let i = 0; i < BEATS.length; i++) {
      const b = BEATS[i];
      const clip = getEffectiveClip(b);
      if (!clip) continue;
      const clipStartT = b.mode === "picture_diary" ? b.tStart : b.tLock;
      const clipLen = clip.end - clip.start;
      const fadeOut = clip.fadeOutSec || CLIP_FADE_OUT_SEC;
      if (clip.kind === "mv") {
        const mvStart = clipStartT - 1.0;
        const mvEnd = clipStartT + clipLen;
        if (state.t >= mvStart && state.t <= mvEnd) inMvSwitch = true;
      } else if (!IS_MOBILE_SINGLE_AUDIO) {
        const duckStart = clipStartT - 0.35;
        const duckEnd = clipStartT + clipLen - Math.min(0.6, fadeOut * 0.5);
        if (state.t >= duckStart && state.t <= duckEnd) inVoiceDuck = true;
      }
    }
    if (state.activeClipBeatId && state.ytVoiceShowing) {
      if (state.activeClipIsMv) inMvSwitch = true;
      else if (!IS_MOBILE_SINGLE_AUDIO) inVoiceDuck = true;
    }
    return { inMvSwitch, inVoiceDuck };
  }

  function updateBgmAndFinaleAudio(dt) {
    const safeDt = dt || 0.0167;
    if (state.phase === "ended") {
      const targetFin = state.muted ? 0 : 86;
      state.finaleCurrentVol += (targetFin - state.finaleCurrentVol) * (1 - Math.exp(-safeDt / 0.85));
      const vInt = Math.round(clamp(state.finaleCurrentVol, 0, 100));
      const audioDeck = IS_MOBILE_SINGLE_AUDIO ? (ytBgmReady ? ytBgmPlayer : null) : (ytFinaleReady ? ytFinalePlayer : null);
      if (vInt !== state.lastSentFinaleVol && audioDeck && audioDeck.setVolume) {
        state.lastSentFinaleVol = vInt;
        try { audioDeck.setVolume(vInt); } catch {}
      }
      return;
    }

    if (state.finalePrewarmed && state.phase === "flowing" && !IS_MOBILE_SINGLE_AUDIO) {
      const bridgeK = smoothstep(clamp((state.outroBlackAlpha - 0.15) / 0.85, 0, 1));
      const targetBridge = (state.muted || state.hold) ? 0 : (54 * bridgeK);
      state.finaleCurrentVol += (targetBridge - state.finaleCurrentVol) * (1 - Math.exp(-safeDt / 0.42));
      const vInt = Math.round(clamp(state.finaleCurrentVol, 0, 100));
      if (vInt !== state.lastSentFinaleVol && ytFinaleReady && ytFinalePlayer && ytFinalePlayer.setVolume) {
        state.lastSentFinaleVol = vInt;
        try { ytFinalePlayer.setVolume(vInt); } catch {}
      }
    }

    const zones = getTimelineAudioZones();
    const disabled = state.muted || state.phase !== "flowing" || state.hold;

    let target1 = 0;
    let target2 = 0;
    if (!disabled && !zones.inMvSwitch) {
      if (state.t < ACT2_START_T) {
        const tailFade = 1 - smoothstep(clamp((state.t - (ACT2_START_T - 2.3)) / 2.2, 0, 1));
        target1 = (zones.inVoiceDuck ? 16 : 68) * tailFade;
      } else if (state.t >= ACT2_START_T && state.t < ACT2_MUSIC_END_T) {
        const tailFade2 = 1 - smoothstep(clamp((state.t - (ACT2_MUSIC_END_T - 2.0)) / 1.95, 0, 1));
        target2 = (zones.inVoiceDuck ? 15 : 78) * tailFade2;
      }
    }

    state.bgm1CurrentVol += (target1 - state.bgm1CurrentVol) * (1 - Math.exp(-safeDt / 0.28));
    state.bgm2CurrentVol += (target2 - state.bgm2CurrentVol) * (1 - Math.exp(-safeDt / 0.24));

    if (IS_MOBILE_SINGLE_AUDIO) {
      const mobVol = Math.round(clamp(state.t < ACT2_START_T ? state.bgm1CurrentVol : state.bgm2CurrentVol, 0, 100));
      if (mobVol !== state.lastSentBgm1Vol && ytBgmReady && ytBgmPlayer && ytBgmPlayer.setVolume) {
        state.lastSentBgm1Vol = mobVol;
        try { ytBgmPlayer.setVolume(mobVol); } catch {}
      }
    } else {
      const v1 = Math.round(clamp(state.bgm1CurrentVol, 0, 100));
      if (v1 !== state.lastSentBgm1Vol && ytBgmReady && ytBgmPlayer && ytBgmPlayer.setVolume) {
        state.lastSentBgm1Vol = v1;
        try { ytBgmPlayer.setVolume(v1); } catch {}
      }
      const v2 = Math.round(clamp(state.bgm2CurrentVol, 0, 100));
      if (v2 !== state.lastSentBgm2Vol && ytBgm2Ready && ytBgm2Player && ytBgm2Player.setVolume) {
        state.lastSentBgm2Vol = v2;
        try { ytBgm2Player.setVolume(v2); } catch {}
      }
    }
  }

  function shouldMuteClipAudio(clip) {
    if (state.muted) return true;
    if (clip && clip.kind === "mv") return false;
    if (!IS_MOBILE_SINGLE_AUDIO) return false;
    return state.t < ACT2_MUSIC_END_T;
  }

  function applyCinemaStageTheme(beat, clip, active) {
    const isMv = Boolean(active && clip && clip.kind === "mv");
    const inDiary = Boolean(active && beat && beat.mode === "picture_diary");
    if (state.activeClipIsMv !== isMv || state.activeClipInDiary !== inDiary) {
      state.activeClipIsMv = isMv;
      state.activeClipInDiary = inDiary;
      syncLiveBoxRect(isMv, inDiary);
    } else if (inDiary) {
      syncLiveBoxRect(false, true);
    }
    overlay.classList.toggle("is-cinema-mv", isMv);
    els.liveBox.classList.toggle("is-mv-cinema", isMv);
    if (isMv) {
      overlay.style.setProperty("--ay-mv-glow-a", clip.glowA || "rgba(226, 46, 76, 0.44)");
      overlay.style.setProperty("--ay-mv-glow-b", clip.glowB || "rgba(238, 192, 110, 0.3)");
    }
  }

  function formatBadgeForBeat(beat, clip) {
    if (!beat || !clip) return "";
    if (clip.kind === "mv") {
      return ui("cinemaCoverPrefix") + (clip.songLabel || beat.lockDate);
    }
    return ui("liveVoicePrefix") + beat.lockDate;
  }

  function getActualClipElapsed(beat, clip) {
    if (!beat || !clip) return 0;
    const baseStartT = beat.mode === "picture_diary" ? beat.tStart : beat.tLock;
    const fallback = Math.max(0, state.t - baseStartT);
    const deck = getActiveVoiceDeck();
    if (deck && deck.activeKey === beat.id && deck.ready && deck.player && typeof deck.player.getCurrentTime === "function") {
      try {
        const st = deck.player.getPlayerState ? deck.player.getPlayerState() : -1;
        if (st === 1 || st === 2) {
          const ytPos = deck.player.getCurrentTime();
          if (ytPos >= clip.start - 0.5 && ytPos <= clip.end + 2.5) {
            return Math.max(0, ytPos - clip.start);
          }
        } else if ((st === 3 || st === -1) && performance.now() - state.clipTriggeredAt < 2400) {
          return 0;
        }
      } catch {}
    }
    return fallback;
  }

  function updateVoiceClipEnvelope(dt, now) {
    const safeDt = dt || 0.0167;
    const hasAnyPrewarm = voiceDecks.some((d) => Boolean(d.prewarmKey));
    if (!state.activeClipBeatId || state.hold) {
      state.clipAudioEnv = 0;
      state.clipVisEnv = 0;
      els.liveBox.style.opacity = hasAnyPrewarm ? "0.002" : "0";
      if (els.subBar) els.subBar.style.opacity = "";
      return;
    }
    const curBeat = findBeat(state.t);
    const clip = getEffectiveClip(curBeat);
    const deck = getActiveVoiceDeck();
    if (!curBeat || !clip || curBeat.id !== state.activeClipBeatId || !deck) return;

    const inDiary = curBeat.mode === "picture_diary";
    if (inDiary) {
      syncLiveBoxRect(false, true);
    }

    const isMv = clip.kind === "mv";
    const clipLen = Math.max(1, clip.end - clip.start);
    const clipElapsed = getActualClipElapsed(curBeat, clip);
    const wallElapsed = state.clipPlayStartedAt > 0 ? Math.max(0, (now - state.clipPlayStartedAt) / 1000) : (state.ytVoiceShowing ? 0.3 : 0);
    const clipRem = Math.max(0, clipLen - clipElapsed);

    const fadeInSec = isMv ? 0.95 : CLIP_FADE_IN_SEC;
    const fadeOutSec = clip.fadeOutSec || (isMv ? 2.4 : CLIP_FADE_OUT_SEC);
    const visOutSec = clip.visOutSec || (isMv ? 2.1 : (inDiary ? 0.25 : CLIP_VIS_OUT_SEC));

    const inA = state.ytVoiceShowing ? Math.min(smoothstep(Math.max(0.08, clipElapsed) / fadeInSec), smoothstep(Math.max(0.08, wallElapsed) / 0.25)) : 0;
    const outA = smoothstep(clamp(clipRem / fadeOutSec, 0, 1));
    const curtainAudioScale = curBeat.id === "b16" ? clamp(1 - state.outroBlackAlpha * 0.92, 0, 1) : 1;
    const targetA = (shouldMuteClipAudio(clip) ? 0 : (inA * outA)) * curtainAudioScale;
    state.clipAudioEnv += (targetA - state.clipAudioEnv) * (1 - Math.exp(-safeDt / (isMv ? 0.1 : 0.055)));

    const maxClipVol = isMv ? 90 : 94;
    const voiceVol = Math.round(clamp(state.clipAudioEnv * maxClipVol, 0, 96));
    if (voiceVol !== state.lastSentVoiceVol && deck.ready && deck.player && deck.player.setVolume) {
      state.lastSentVoiceVol = voiceVol;
      try {
        if (shouldMuteClipAudio(clip)) deck.player.mute();
        else deck.player.unMute();
        deck.player.setVolume(voiceVol);
      } catch {}
    }

    const inV = inDiary ? (state.ytVoiceShowing ? 1 : 0.98) : (state.ytVoiceShowing ? Math.min(smoothstep(Math.max(0.06, clipElapsed) / CLIP_VIS_IN_SEC), smoothstep(Math.max(0.06, wallElapsed) / 0.25)) : 0.002);
    const outV = curBeat.id === "b16" ? 1 : (inDiary ? (clipRem > 0.06 ? 1 : 0.4) : smoothstep(clamp(clipRem / visOutSec, 0, 1)));
    const targetV = inV * outV;
    state.clipVisEnv += (targetV - state.clipVisEnv) * (1 - Math.exp(-safeDt / (inDiary ? 0.04 : 0.07)));

    els.liveBox.style.opacity = state.clipVisEnv.toFixed(3);
    els.liveBox.style.transform = "translate3d(0, 0, 0)";

    if (els.subBar && els.subBar.classList.contains("active")) {
      const subFade = Math.min(smoothstep(Math.max(0.1, wallElapsed) / 0.3), smoothstep(clamp(clipRem / Math.min(1.0, visOutSec + 0.3), 0, 1)));
      els.subBar.style.opacity = subFade.toFixed(3);
    }
  }

  function stopVoiceClip(keepPrewarms) {
    state.activeClipBeatId = "";
    state.ytVoiceShowing = false;
    state.clipPlayStartedAt = 0;
    state.clipAudioEnv = 0;
    state.clipVisEnv = 0;
    state.lastSentVoiceVol = -1;
    applyCinemaStageTheme(null, null, false);
    els.liveBox.classList.remove("active", "is-diary-photo");
    if (!keepPrewarms) els.liveBox.classList.remove("prewarming");
    els.liveBox.style.opacity = keepPrewarms ? "0.002" : "0";
    if (els.subBar) {
      els.subBar.classList.remove("active");
      els.subBar.style.opacity = "";
    }
    state.lastSubText = "";
    voiceDecks.forEach((d) => {
      if (d.activeKey || !keepPrewarms) {
        d.activeKey = "";
        if (!keepPrewarms) {
          d.prewarmKey = "";
          d.prewarmParked = false;
          d.slotEl.classList.remove("is-prewarm");
        }
        d.slotEl.classList.remove("is-active");
        if (d.ready && d.player) {
          try {
            d.player.setVolume(0);
            d.player.pauseVideo();
          } catch {}
        }
      }
    });
  }

  function prewarmUpcomingVoiceClip() {
    const idleDeck = getIdleVoiceDeck();
    if (!idleDeck || !idleDeck.ready || !idleDeck.player || idleDeck.activeKey) return;

    let candidate = null;
    for (let i = 0; i < BEATS.length; i++) {
      const b = BEATS[i];
      const clip = getEffectiveClip(b);
      if (!clip || b.id === state.activeClipBeatId) continue;
      const triggerT = b.mode === "picture_diary" ? b.tStart : b.tLock;
      const lead = triggerT - state.t;
      if (lead > 0.08 && lead <= 5.6) {
        candidate = { beat: b, clip };
        break;
      }
    }
    if (!candidate) return;
    const preKey = candidate.beat.id + ":" + candidate.clip.vid;
    if (idleDeck.prewarmKey === preKey) return;

    idleDeck.prewarmKey = preKey;
    idleDeck.prewarmStart = Math.max(0, candidate.clip.start);
    idleDeck.prewarmParked = false;
    idleDeck.slotEl.classList.remove("is-active");
    idleDeck.slotEl.classList.add("is-prewarm");

    if (!state.activeClipBeatId) {
      syncLiveBoxRect(candidate.clip.kind === "mv", candidate.beat.mode === "picture_diary");
      els.liveBox.classList.add("prewarming");
      els.liveBox.style.opacity = "0.002";
    }

    try {
      idleDeck.player.mute();
      idleDeck.player.setVolume(0);
      if (IS_MOBILE_SINGLE_AUDIO) {
        idleDeck.player.cueVideoById({
          videoId: candidate.clip.vid,
          startSeconds: idleDeck.prewarmStart
        });
      } else {
        idleDeck.player.loadVideoById({
          videoId: candidate.clip.vid,
          startSeconds: idleDeck.prewarmStart
        });
      }
    } catch {}
  }

  function triggerVoiceClipForBeat(beat) {
    const clip = getEffectiveClip(beat);
    if (!beat || !clip) return;
    if (state.activeClipBeatId === beat.id) return;

    ensureYouTubeApi(true);
    const preKey = beat.id + ":" + clip.vid;
    let targetDeck = voiceDecks.find((d) => d.prewarmKey === preKey && d.ready);
    if (!targetDeck) {
      targetDeck = getIdleVoiceDeck();
    }
    if (!targetDeck || !targetDeck.ready || !targetDeck.player || !targetDeck.player.loadVideoById) return;

    const wasPrewarmed = targetDeck.prewarmKey === preKey;
    const otherDeck = voiceDecks.find((d) => d.idx !== targetDeck.idx);
    if (otherDeck) {
      otherDeck.activeKey = "";
      otherDeck.slotEl.classList.remove("is-active");
      if (otherDeck.ready && otherDeck.player && !otherDeck.prewarmKey) {
        try {
          otherDeck.player.setVolume(0);
          otherDeck.player.pauseVideo();
        } catch {}
      }
    }

    state.activeVoiceDeckIdx = targetDeck.idx;
    state.activeClipBeatId = beat.id;
    targetDeck.activeKey = beat.id;
    targetDeck.prewarmKey = "";
    targetDeck.slotEl.classList.remove("is-prewarm");
    targetDeck.slotEl.classList.add("is-active");

    state.ytVoiceShowing = Boolean(wasPrewarmed && targetDeck.prewarmParked);
    state.clipTriggeredAt = performance.now();
    state.clipPlayStartedAt = state.ytVoiceShowing ? performance.now() : 0;
    state.clipAudioEnv = 0;
    state.clipVisEnv = beat.mode === "picture_diary" ? 1 : 0;
    state.lastSentVoiceVol = -1;

    applyCinemaStageTheme(beat, clip, true);
    els.liveBadge.textContent = formatBadgeForBeat(beat, clip);
    els.liveBox.classList.remove("prewarming");
    els.liveBox.classList.add("active");

    const baseStartT = beat.mode === "picture_diary" ? beat.tStart : beat.tLock;
    const offset = Math.max(0, state.t - baseStartT);
    const startAt = clip.start + Math.min(offset, Math.max(0, (clip.end - clip.start) - 1.0));

    try {
      targetDeck.player.setVolume(0);
      if (shouldMuteClipAudio(clip)) targetDeck.player.mute();
      else targetDeck.player.unMute();
      if (wasPrewarmed && offset < 0.65) {
        targetDeck.player.seekTo(startAt, true);
        targetDeck.player.playVideo();
      } else {
        targetDeck.player.loadVideoById({
          videoId: clip.vid,
          startSeconds: startAt,
          endSeconds: clip.end + 1.4
        });
      }
    } catch {}
  }

  function stopAllMedia() {
    stopVoiceClip(false);
    state.act1Started = false;
    state.act2Started = false;
    state.act2Prewarmed = false;
    state.finaleSongActive = false;
    clearTimeout(state.finaleAutoExitTimer);
    if (ytBgmReady && ytBgmPlayer) {
      try { ytBgmPlayer.pauseVideo(); } catch {}
    }
    if (ytBgm2Ready && ytBgm2Player) {
      try { ytBgm2Player.pauseVideo(); } catch {}
    }
    if (ytFinaleReady && ytFinalePlayer) {
      try { ytFinalePlayer.pauseVideo(); } catch {}
    }
  }

  function findBeat(t) {
    for (let i = BEATS.length - 1; i >= 0; i--) {
      if (t >= BEATS[i].tStart) return BEATS[i];
    }
    return BEATS[0];
  }

  const WIND_MILESTONE_POINTS = WIND_LEAF_SPECS.map((sp, idx) => ({
    tMark: idx === 0 ? OPENING_WIND.windStart : (idx === WIND_LEAF_SPECS.length - 1 ? OPENING_WIND.settleAt : (sp.t0 + sp.dur * 0.62)),
    day: parseDay(sp.date),
    subs: sp.subs,
    views: sp.views,
    vod: sp.vod,
    hero: sp.hero
  }));

  function smootherstep01(x) {
    const c = clamp(x, 0, 1);
    return c * c * c * (c * (c * 6 - 15) + 10);
  }

  function evaluateLeafProgress(spec, t) {
    if (t <= spec.t0) return { started: false, done: false, p: 0 };
    const u = clamp((t - spec.t0) / spec.dur, 0, 1);
    if (u >= 1) return { started: true, done: true, p: 1 };
    const warped = Math.pow(u, spec.gamma || 0.80);
    return { started: true, done: false, p: smootherstep01(warped) };
  }

  function evaluateContinuousWindMetrics(t) {
    const first = WIND_MILESTONE_POINTS[0];
    const last = WIND_MILESTONE_POINTS[WIND_MILESTONE_POINTS.length - 1];
    if (t <= first.tMark) {
      return { dayVal: first.day, subs: first.subs, views: first.views, vod: first.vod, hero: first.hero, settled: false };
    }
    if (t >= last.tMark) {
      return { dayVal: last.day, subs: last.subs, views: last.views, vod: last.vod, hero: last.hero, settled: true };
    }
    for (let i = 0; i < WIND_MILESTONE_POINTS.length - 1; i++) {
      const a = WIND_MILESTONE_POINTS[i];
      const b = WIND_MILESTONE_POINTS[i + 1];
      if (t >= a.tMark && t <= b.tMark) {
        const k = clamp((t - a.tMark) / Math.max(0.01, b.tMark - a.tMark), 0, 1);
        return {
          dayVal: lerp(a.day, b.day, k),
          subs: Math.round(lerp(a.subs, b.subs, k)),
          views: Math.round(lerp(a.views, b.views, k)),
          vod: Math.round(lerp(a.vod, b.vod, k)),
          hero: k < 0.5 ? a.hero : b.hero,
          settled: false
        };
      }
    }
    return { dayVal: last.day, subs: last.subs, views: last.views, vod: last.vod, hero: last.hero, settled: true };
  }

  function evaluateAct1BlueProgression(t) {
    if (state.phase !== "flowing" || t < OPENING_WIND.mvBloomStart || t >= ACT2_START_T) {
      return { early: 0, song: 0, tail: 0 };
    }
    const earlySpan = Math.max(0.4, OPENING_WIND.mvBloomEarlyFull - OPENING_WIND.mvBloomStart);
    const early = smoothstep(clamp((t - OPENING_WIND.mvBloomStart) / earlySpan, 0, 1));
    const song = smoothstep(clamp((t - 7.50) / 88.0, 0, 1));
    const tail = 1 - smoothstep(clamp((t - (ACT2_START_T - 1.30)) / 1.25, 0, 1));
    return { early: early * tail, song: song * tail, tail };
  }

  function evaluateAct1SakuraAlpha(t) {
    if (t < OPENING_WIND.sakuraStart) return 0;
    const fadeIn = smoothstep(clamp((t - OPENING_WIND.sakuraStart) / Math.max(0.2, OPENING_WIND.sakuraFull - OPENING_WIND.sakuraStart), 0, 1));
    if (t < OPENING_WIND.settleAt) return fadeIn * 0.82;
    const settleCalm = lerp(0.82, 0.54, smoothstep(clamp((t - OPENING_WIND.settleAt) / 2.4, 0, 1)));
    return fadeIn * settleCalm;
  }

  function evaluateTimeline(t) {
    const b0 = BEATS[0];
    if (t < b0.tEnd) {
      const isDarkLead = t < OPENING_WIND.darkLeadEnd;
      const wm = evaluateContinuousWindMetrics(t);
      const locked = t >= OPENING_WIND.settleAt;
      const relDays = Math.max(0, Math.round(wm.dayVal - ORIGIN_DAY));
      return {
        beat: b0,
        locked,
        isDarkLead,
        isWindRewind: !isDarkLead && !locked,
        wind: wm,
        inBlackout: false,
        rewindHero: wm.hero,
        dayVal: wm.dayVal,
        dateStr: formatDay(wm.dayVal),
        relDays,
        subs: wm.subs,
        views: wm.views,
        vod: wm.vod,
        ascendK: 1
      };
    }

    const beat = findBeat(t);
    const locked = t >= beat.tLock;
    const d0 = parseDay(beat.fromDate);
    const d1 = parseDay(beat.lockDate);
    let dayVal = d1;
    let subs = beat.lockSubs;
    let views = beat.lockViews;
    let vod = beat.lockVod;

    if (!locked) {
      const u = clamp((t - beat.tStart) / Math.max(0.05, beat.tLock - beat.tStart), 0, 1);
      const e = chronoAccelEase(u);
      dayVal = lerp(d0, d1, e);
      subs = Math.round(lerp(beat.fromSubs, beat.lockSubs, e));
      views = Math.round(lerp(beat.fromViews, beat.lockViews, e));
      vod = Math.round(lerp(beat.fromVod, beat.lockVod, e));
    }

    const preStageBlackout = beat.id === "b14" && t >= beat.tEnd - 0.50;

    return {
      beat,
      locked,
      isDarkLead: false,
      isWindRewind: false,
      wind: null,
      inBlackout: preStageBlackout,
      rewindHero: getEffectiveHero(beat),
      dayVal,
      dateStr: formatDay(dayVal),
      relDays: Math.max(0, Math.round(dayVal - ORIGIN_DAY)),
      subs,
      views,
      vod,
      ascendK: 1
    };
  }

  function buildHorizonPins() {
    els.pins.innerHTML = "";
    BEATS.forEach((b) => {
      const bt = beatText(b);
      const clip = getEffectiveClip(b);
      const day = parseDay(b.lockDate);
      const pct = clamp((day - ORIGIN_DAY) / TOTAL_DAYS, 0, 1) * 100;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ay-horizon-pin" + (clip ? (clip.kind === "mv" ? " has-mv" : " has-voice") : "");
      btn.style.left = pct.toFixed(2) + "%";
      btn.dataset.beatId = b.id;
      btn.setAttribute("aria-label", bt.pin || b.lockDate);
      btn.addEventListener("mouseenter", () => {
        const curBt = beatText(b);
        els.tip.textContent = curBt.pin || b.lockDate;
        els.tip.style.left = pct.toFixed(2) + "%";
        els.tip.classList.add("show");
      });
      btn.addEventListener("mouseleave", () => els.tip.classList.remove("show"));
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        ensureAudio();
        const targetT = b.mode === "picture_diary" ? (b.tStart + 0.02) : (b.tLock + 0.02);
        warpToTime(targetT);
      });
      els.pins.appendChild(btn);
    });
  }

  els.compass.addEventListener("click", (e) => {
    const rect = els.compass.getBoundingClientRect();
    const ratio = clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const targetDay = ORIGIN_DAY + ratio * TOTAL_DAYS;
    let bestBeat = BEATS[0];
    let bestDist = Infinity;
    BEATS.forEach((b) => {
      const d = Math.abs(parseDay(b.lockDate) - targetDay);
      if (d < bestDist) {
        bestDist = d;
        bestBeat = b;
      }
    });
    ensureAudio();
    const targetT = bestBeat.id === "b1" ? (OPENING_WIND.settleAt + 0.05) : (bestBeat.mode === "picture_diary" ? bestBeat.tStart + 0.02 : bestBeat.tLock + 0.02);
    warpToTime(targetT);
  });

  function updateWindRewindAudio(info) {
    if (!info.isWindRewind) return;
    const t = state.t;
    for (let i = 0; i < WIND_LEAF_SPECS.length; i++) {
      const spec = WIND_LEAF_SPECS[i];
      const kin = evaluateLeafProgress(spec, t);
      const bit = 1 << i;
      if (kin.started && !(state.windSoundMask & bit) && !state.drag && !state.hold) {
        state.windSoundMask |= bit;
        if (i < 12 && i % 2 === 1) continue;
        const strength = clamp(0.84 - (i / WIND_LEAF_SPECS.length) * 0.54, 0.24, 0.84);
        playWindPageFlutter(strength);
      }
    }
    if (t >= OPENING_WIND.settleAt - 0.22 && !state.windSettledSoundFired && !state.drag && !state.hold) {
      state.windSettledSoundFired = true;
      playPaperSettleRest();
    }
  }

  function renderDiaryDialogueDOM(rows, isDebut) {
    if (!els.diaryDialogueLines) return;
    const key = (isDebut ? "D|" : "V|") + rows.map((r) => r.text + (r.showCursor ? "_" : "") + (r.isCurrent ? "*" : "")).join("||");
    if (state.lastDialogueHtmlKey === key) return;
    state.lastDialogueHtmlKey = key;
    let html = "";
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const cls = "ay-diary-spoken-row" + (r.isCurrent ? " is-current" : "") + (isDebut ? " is-debut-handwriting" : "");
      html += '<p class="' + cls + '"><span>' + escapeHtml(r.text) + '</span>' + (r.showCursor ? '<span class="ay-diary-pen-cursor"></span>' : '') + '</p>';
    }
    els.diaryDialogueLines.innerHTML = html;
  }

  function updatePictureDiaryUI(info) {
    if (!els.diaryStage) return;
    hydrateWindLeafThumbnails();
    const isDiaryBeat = state.phase === "flowing" && (info.beat.mode === "picture_diary" || info.beat.mode === "wind_diary_debut");
    const visibleDiary = isDiaryBeat && !info.isDarkLead;
    const isClosing = visibleDiary && state.t >= ACT2_START_T - 0.85;

    if (els.diaryTypingBtn) els.diaryTypingBtn.hidden = !(visibleDiary && !info.isWindRewind);

    if (!visibleDiary) {
      els.diaryStage.classList.remove("is-open", "is-closing", "is-debut-angled");
      els.diaryStage.classList.toggle("is-wind-rewinding", Boolean(isDiaryBeat && info.isDarkLead));
      state.lastDiaryPageKey = "";
      return;
    }

    const ds = getDiarySpec(info.beat);
    const isDebut = Boolean(ds && ds.isDebutCard);

    els.diaryStage.classList.toggle("is-open", !isClosing);
    els.diaryStage.classList.toggle("is-closing", isClosing);
    els.diaryStage.classList.toggle("is-wind-rewinding", Boolean(info.isWindRewind));
    els.diaryStage.classList.toggle("is-debut-angled", Boolean(isDebut && !info.isWindRewind));

    updateWindRewindAudio(info);
    if (!ds) return;

    if (info.isWindRewind) {
      let landedIdx = -1;
      for (let i = 0; i < WIND_LEAF_SPECS.length; i++) {
        if (state.t >= WIND_LEAF_SPECS[i].t0 + WIND_LEAF_SPECS[i].dur) {
          landedIdx = i;
        }
      }
      const landedSpec = landedIdx >= 0 ? WIND_LEAF_SPECS[landedIdx] : WIND_LEAF_SPECS[0];
      const showDebutBase = Boolean(landedSpec.isDebutCard);
      const showPhotoBase = Boolean(landedSpec.hasPhoto && !showDebutBase);

      if (els.diaryDebutCard) els.diaryDebutCard.hidden = !showDebutBase;
      if (els.diaryPhotoImg) {
        els.diaryPhotoImg.classList.toggle("is-video-mode", !showPhotoBase);
        if (showPhotoBase) {
          const hIdx = typeof landedSpec.hero === "number" ? landedSpec.hero : 26;
          if (heroImgs[hIdx] && heroImgs[hIdx].src && els.diaryPhotoImg.getAttribute("src") !== heroImgs[hIdx].src) {
            els.diaryPhotoImg.src = heroImgs[hIdx].src;
          }
        }
      }
      const drawBoxEl = els.diaryNotebook ? els.diaryNotebook.querySelector(".ay-diary-draw-box") : null;
      if (drawBoxEl) {
        drawBoxEl.style.opacity = (showPhotoBase || showDebutBase) ? "1" : "0";
      }
      if (els.diaryDateJp) els.diaryDateJp.textContent = landedSpec.dateJp;
      renderDiaryDialogueDOM([], false);
      if (els.diaryStamp) els.diaryStamp.classList.remove("is-stamped");
      return;
    }

    const drawBoxEl = els.diaryNotebook ? els.diaryNotebook.querySelector(".ay-diary-draw-box") : null;
    if (drawBoxEl) drawBoxEl.style.opacity = "1";

    if (els.diaryDebutCard) {
      els.diaryDebutCard.hidden = !isDebut;
      if (isDebut && els.debutAvatar && !els.debutAvatar.getAttribute("src") && heroImgs[0] && heroImgs[0].src) {
        els.debutAvatar.src = heroImgs[0].src;
      }
    }
    if (els.diaryPhotoImg) {
      els.diaryPhotoImg.classList.toggle("is-video-mode", !isDebut);
    }

    const lang = getLang();
    const pageKey = info.beat.id;
    if (state.lastDiaryPageKey !== pageKey) {
      const prevKey = state.lastDiaryPageKey;
      const prevBeatObj = prevKey ? BEATS.find((b) => b.id === prevKey) : null;
      state.lastDiaryPageKey = pageKey;
      state.lastDialogueHtmlKey = "";
      if (els.diaryOutsidePage) els.diaryOutsidePage.textContent = ds.pageLabel || "";
      if (els.diaryOutsideTitle) els.diaryOutsideTitle.textContent = ds.archiveMeta || "";
      if (els.diaryDateJp) els.diaryDateJp.textContent = ds.dateJp || info.beat.lockDate;

      const heroIdx = typeof ds.hero === "number" ? ds.hero : info.beat.hero;
      if (els.diaryPhotoImg && heroImgs[heroIdx] && heroImgs[heroIdx].src) {
        els.diaryPhotoImg.src = heroImgs[heroIdx].src;
      }

      els.diaryStage.querySelectorAll(".ay-diary-w-icon").forEach((ic) => {
        ic.classList.toggle("is-circled", ic.getAttribute("data-w") === (ds.weather || "sun"));
      });

      if (prevBeatObj && info.beat.id !== "b1") {
        triggerPhysicalDiaryTurnOverlay(prevBeatObj);
        playPaperTurnSound();
      }
    }

    const cues = (ds.cues && (ds.cues[lang] || ds.cues.zh)) || [];
    const effClip = getEffectiveClip(info.beat);
    const clipElapsed = isDebut
      ? Math.max(0, state.t - OPENING_WIND.settleAt)
      : getActualClipElapsed(info.beat, effClip);
    const totalDur = isDebut
      ? OPENING_WIND.debutDwell
      : (effClip ? (effClip.end - effClip.start) : info.beat.dwell);

    const synced = evaluateSyncedDiaryCues(
      cues,
      clipElapsed,
      totalDur,
      lang,
      state.diaryTypingMode === "instant"
    );
    renderDiaryDialogueDOM(synced.rows, isDebut);
    if (els.diaryStamp) {
      els.diaryStamp.classList.toggle("is-stamped", Boolean(synced.allDone && clipElapsed > 1.2));
    }
  }

  function updateUI(info) {
    if (state.phase === "cover") {
      overlay.classList.remove("is-blackout", "is-cinema-mv", "is-music-dark-lead");
      els.landmark.classList.remove("visible");
      els.placard.classList.remove("show");
      if (els.diaryStage) els.diaryStage.classList.remove("is-open", "is-closing", "is-wind-rewinding", "is-debut-angled");
      if (els.diaryTypingBtn) els.diaryTypingBtn.hidden = true;
      if (els.subBar) els.subBar.classList.remove("active");
      els.flowBtn.hidden = true;
      els.nextZoneTopBtn.hidden = true;
      state.outroBlackAlpha = 0;
      if (els.outroCurtain) els.outroCurtain.style.opacity = "0";
      stopVoiceClip(false);
      return;
    }

    if (state.phase === "ended") {
      overlay.classList.remove("is-blackout", "is-cinema-mv", "is-music-dark-lead");
      els.landmark.classList.remove("visible");
      els.placard.classList.remove("show");
      if (els.diaryStage) els.diaryStage.classList.remove("is-open", "is-closing", "is-wind-rewinding", "is-debut-angled");
      if (els.diaryTypingBtn) els.diaryTypingBtn.hidden = true;
      if (els.subBar) els.subBar.classList.remove("active");
      els.flowBtn.hidden = true;
      els.nextZoneTopBtn.hidden = false;
      if (els.outroCurtain) els.outroCurtain.style.opacity = "1";
      return;
    }

    const hideChromeForIntro = Boolean(state.t < OPENING_WIND.chromeAppearAt);
    overlay.classList.toggle("is-music-dark-lead", hideChromeForIntro);

    els.nextZoneTopBtn.hidden = hideChromeForIntro;
    const lastBeat = BEATS[BEATS.length - 1];
    if (state.t > lastBeat.tEnd - 3.2) {
      state.outroBlackAlpha = smoothstep(clamp((state.t - (lastBeat.tEnd - 3.2)) / 3.1, 0, 1));
    } else {
      state.outroBlackAlpha = 0;
    }
    if (els.outroCurtain) {
      els.outroCurtain.style.opacity = state.outroBlackAlpha.toFixed(3);
    }

    const isBlackout = Boolean(info.inBlackout);
    overlay.classList.toggle("is-blackout", isBlackout);

    els.flowBtn.hidden = hideChromeForIntro;
    els.flowBtn.textContent = state.hold ? ui("btnHolding") : ui("btnFlowing");
    els.flowBtn.classList.toggle("active-hold", state.hold);

    const showLandmark = !hideChromeForIntro && !isBlackout && state.outroBlackAlpha < 0.92;
    els.landmark.classList.toggle("visible", showLandmark);
    const dockY = W < 820 ? 86 : 78;
    const maxFitScale = clamp((W - 18) / 720, 0.44, 1.0);
    const dockedScale = W < 640 ? Math.min(0.50, maxFitScale) : Math.min(0.48, maxFitScale);
    els.landmark.style.top = dockY.toFixed(1) + "px";
    els.landmark.style.transform = "translate3d(-50%, -50%, 0) scale(" + dockedScale.toFixed(4) + ")";
    const landmarkIntroFade = info.beat.id === "b1" ? smoothstep(clamp((state.t - OPENING_WIND.chromeAppearAt) / 0.62, 0, 1)) : 1;
    els.landmark.style.opacity = (!showLandmark ? 0 : landmarkIntroFade * (1 - state.outroBlackAlpha)).toFixed(3);
    els.landmark.classList.add("docked");
    els.landmark.classList.toggle("is-locked", info.locked);
    els.landmark.classList.toggle("is-running", !info.locked);
    els.landmark.classList.toggle("gold-milestone", Boolean(info.beat.gold && info.locked));

    const effClip = getEffectiveClip(info.beat);
    els.era.textContent = info.isWindRewind ? ("ACT I · REWIND // " + info.dateStr) : info.beat.era;
    if (state.hold) {
      els.stateTag.textContent = "◈ HOLD";
      els.stateTag.className = "ay-chrono-state-tag locked";
    } else if (info.isWindRewind) {
      els.stateTag.textContent = "◀ REWIND · 花に亡霊";
      els.stateTag.className = "ay-chrono-state-tag running";
    } else if (info.beat.mode === "picture_diary" || info.beat.mode === "wind_diary_debut") {
      els.stateTag.textContent = "✎ 絵日記 · 花に亡霊";
      els.stateTag.className = "ay-chrono-state-tag locked";
    } else if (info.locked) {
      if (effClip && effClip.kind === "mv") {
        els.stateTag.textContent = "♪ 7TH 3D LIVE";
        els.stateTag.className = "ay-chrono-state-tag cinema";
      } else if (effClip) {
        els.stateTag.textContent = "● VOICE";
        els.stateTag.className = "ay-chrono-state-tag locked";
      } else {
        els.stateTag.textContent = "♪ グッバイ宣言";
        els.stateTag.className = "ay-chrono-state-tag cinema";
      }
    } else {
      els.stateTag.textContent = "▶ CHRONICLE";
      els.stateTag.className = "ay-chrono-state-tag running";
    }

    els.date.textContent = info.dateStr;
    els.subs.textContent = info.subs.toLocaleString("en-US");
    els.views.textContent = info.views.toLocaleString("en-US");
    els.views.classList.toggle("is-hundred-million", info.views >= 100000000);
    els.dayLbl.textContent = info.isWindRewind ? ui("lblTMinus") : ui("lblDay");
    els.day.textContent = info.relDays.toLocaleString("en-US");
    els.vod.textContent = "#" + info.vod.toLocaleString("en-US");

    const pct = clamp((info.dayVal - ORIGIN_DAY) / TOTAL_DAYS, 0, 1) * 100;
    els.progress.style.width = pct.toFixed(2) + "%";
    els.needle.style.left = pct.toFixed(2) + "%";

    els.pins.querySelectorAll(".ay-horizon-pin").forEach((p) => {
      p.classList.toggle("active", p.dataset.beatId === info.beat.id);
    });

    if (state.t < ACT2_START_T - 0.5) state.act2Slammed = false;
    if (state.t < BEATS[14].tStart - 0.5) state.act3Slammed = false;

    if (state.phase === "flowing" && !state.drag) {
      syncBgmTrack(false);

      if (state.t >= ACT2_START_T && state.t < ACT2_START_T + 0.9 && !state.act2Slammed) {
        state.act2Slammed = true;
        playSubImpact(true);
        state.flashAlpha = 0.36;
        state.flashColor = "#ffdbe2";
      }

      if (state.t >= BEATS[14].tStart && state.t < BEATS[14].tStart + 0.9 && !state.act3Slammed) {
        state.act3Slammed = true;
        playSubImpact(true);
        state.flashAlpha = 0.34;
        state.flashColor = "#ffe8b8";
      }

      if (info.isWindRewind && info.dateStr !== state.lastTickDate) {
        state.lastTickDate = info.dateStr;
      }
      if (state.t >= ACT2_START_T) {
        if (!info.locked && info.dateStr !== state.lastTickDate) {
          state.lastTickDate = info.dateStr;
          playOpticalTick(0.12);
        }
        if (info.locked && state.lastLockedBeatId !== info.beat.id) {
          state.lastLockedBeatId = info.beat.id;
          playOpticalTick(0.55);
          playSubImpact(Boolean(info.beat.gold));
          state.flashAlpha = info.beat.gold ? 0.18 : 0.08;
          state.flashColor = info.beat.gold ? "#fff1d0" : "#f7efe6";
        }
      }
    }

    const isDiaryVideo = info.beat.mode === "picture_diary";
    const clipTriggerT = isDiaryVideo ? info.beat.tStart : info.beat.tLock;
    const clipDur = effClip ? (effClip.end - effClip.start) : 0;
    const withinClipWindow = Boolean(effClip && state.t >= clipTriggerT && (state.t - clipTriggerT) < clipDur + 0.35);

    if (withinClipWindow && state.phase === "flowing" && !state.drag && !state.hold) {
      triggerVoiceClipForBeat(info.beat);
      const actualEl = getActualClipElapsed(info.beat, effClip);
      const rem = Math.max(0, clipDur - actualEl);
      const tplKey = effClip.kind === "mv" ? "mvRemainTpl" : "liveRemainTpl";
      els.liveRemain.textContent = ui(tplKey, { s: rem.toFixed(1) });
      prewarmUpcomingVoiceClip();
    } else {
      if (state.activeClipBeatId && (!withinClipWindow || info.beat.id !== state.activeClipBeatId)) {
        stopVoiceClip(true);
      }
      if (state.phase === "flowing" && !state.drag && !state.hold && state.outroBlackAlpha < 0.05) {
        prewarmUpcomingVoiceClip();
      }
    }

    updatePictureDiaryUI(info);

    if (state.phase === "flowing" && !state.drag && !state.hold && state.t >= lastBeat.tEnd - 3.4 && !state.finalePrewarmed) {
      state.finalePrewarmed = true;
      els.finale.hidden = false;
      els.finale.classList.add("prewarming");
      startFinaleMvDeck(true);
    }

    const bt = beatText(info.beat);
    const isDiaryMode = info.beat.mode === "picture_diary" || info.beat.mode === "wind_diary_debut";
    const showPlacard = !isDiaryMode && !effClip && state.phase === "flowing" && state.outroBlackAlpha < 0.99 && state.t >= ACT2_START_T && Boolean(bt.title) && (info.locked || state.t >= info.beat.tLock - 0.2);
    els.placard.classList.toggle("show", showPlacard);
    if (showPlacard) {
      els.pKicker.textContent = info.beat.eyebrow;
      const cacheKey = getLang() + ":" + bt.title;
      if (state.lastFormattedTitle !== cacheKey) {
        state.lastFormattedTitle = cacheKey;
        els.pTitle.innerHTML = formatProtectedHtml(bt.title);
      }
      els.pDesc.textContent = "";
    }

    if (els.subBar && els.subText) {
      if (!isDiaryMode && withinClipWindow && !state.hold && state.outroBlackAlpha < 0.99) {
        const elapsed = getActualClipElapsed(info.beat, effClip);
        const lines = clipLines(effClip);
        let activeLine = "";
        for (let i = 0; i < lines.length; i++) {
          if (elapsed >= lines[i][0] - 0.12) activeLine = lines[i][1];
        }
        if (activeLine) {
          els.subBar.classList.add("active");
          if (state.lastSubText !== activeLine) {
            state.lastSubText = activeLine;
            els.subText.textContent = activeLine;
            els.subText.classList.remove("sub-pop");
            void els.subText.offsetWidth;
            els.subText.classList.add("sub-pop");
          }
        } else {
          els.subBar.classList.remove("active");
          state.lastSubText = "";
        }
      } else {
        els.subBar.classList.remove("active");
        els.subBar.style.opacity = "";
        state.lastSubText = "";
      }
    }
  }

  function drawUncropped16x9To(targetCtx, img, dx, dy, dw, dh) {
    if (!targetCtx || !img || !img.naturalWidth || dw <= 0 || dh <= 0) return;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const cleanH = Math.min(ih, iw / (16 / 9));
    const cleanY = (ih - cleanH) * 0.5;
    const target = dw / dh;
    let sw = iw;
    let sh = iw / target;
    if (sh > cleanH) {
      sh = cleanH;
      sw = sh * target;
    }
    const sx = (iw - sw) * 0.5;
    const sy = cleanY + (cleanH - sh) * 0.44;
    targetCtx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  }

  function drawUncropped16x9(img, dx, dy, dw, dh) {
    drawUncropped16x9To(ctx, img, dx, dy, dw, dh);
  }

  function drawWallTile(tileId, dx, dy, dw, dh) {
    const heroOverride = HERO_TILE_MAP[tileId];
    if (heroOverride !== undefined && heroImgs[heroOverride] && heroImgs[heroOverride].naturalWidth) {
      drawUncropped16x9(heroImgs[heroOverride], dx, dy, dw, dh);
      return;
    }
    if (wallImg && wallImg.naturalWidth) {
      const col = tileId % MEDIA.cols;
      const row = Math.floor(tileId / MEDIA.cols);
      ctx.drawImage(wallImg, col * MEDIA.tile_w, row * MEDIA.tile_h, MEDIA.tile_w, MEDIA.tile_h, dx, dy, dw, dh);
    } else {
      ctx.fillStyle = "#140910";
      ctx.fillRect(dx, dy, dw, dh);
    }
  }

  function renderAmbientBackdrop(heroIdx, alpha) {
    const img = heroImgs[heroIdx];
    if (!img || !img.naturalWidth) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    drawUncropped16x9(img, -W * 0.08, -H * 0.08, W * 1.16, H * 1.16);
    ctx.restore();
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.48, Math.min(W, H) * 0.08, W * 0.5, H * 0.5, Math.max(W, H) * 0.76);
    vig.addColorStop(0, "rgba(5, 3, 7, 0.48)");
    vig.addColorStop(1, "rgba(3, 1, 5, 0.94)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }

  function traceNotchedSakuraPetal(c, r) {
    c.beginPath();
    c.moveTo(0, r * 0.96);
    c.bezierCurveTo(-r * 0.60, r * 0.62, -r * 0.88, -r * 0.20, -r * 0.34, -r * 0.88);
    c.quadraticCurveTo(-r * 0.12, -r * 1.04, 0, -r * 0.72);
    c.quadraticCurveTo(r * 0.12, -r * 1.04, r * 0.34, -r * 0.88);
    c.bezierCurveTo(r * 0.88, -r * 0.20, r * 0.60, r * 0.62, 0, r * 0.96);
    c.closePath();
  }

  function drawLuminousSakuraPetal(c, x, y, r, rot, spin, warmGold, glowBoost, baseAlpha) {
    if (baseAlpha <= 0.01) return;
    const flipX = clamp(Math.cos(spin), -1, 1);
    const absFlip = Math.max(0.22, Math.abs(flipX));
    const glint = Math.pow(Math.max(0, Math.cos(spin * 1.0)), 4);

    c.save();
    c.translate(x, y);

    const glowR = r * (2.2 + glint * 0.85);
    const haloAlpha = baseAlpha * (0.16 + glowBoost * 0.22 + glint * 0.18);
    if (haloAlpha > 0.015) {
      const halo = c.createRadialGradient(0, 0, r * 0.15, 0, 0, glowR);
      if (warmGold) {
        halo.addColorStop(0, "rgba(255, 240, 206, " + haloAlpha.toFixed(3) + ")");
        halo.addColorStop(0.55, "rgba(246, 206, 148, " + (haloAlpha * 0.34).toFixed(3) + ")");
        halo.addColorStop(1, "rgba(246, 206, 148, 0)");
      } else {
        halo.addColorStop(0, "rgba(255, 224, 235, " + haloAlpha.toFixed(3) + ")");
        halo.addColorStop(0.55, "rgba(244, 166, 190, " + (haloAlpha * 0.34).toFixed(3) + ")");
        halo.addColorStop(1, "rgba(244, 166, 190, 0)");
      }
      c.fillStyle = halo;
      c.beginPath();
      c.arc(0, 0, glowR, 0, Math.PI * 2);
      c.fill();
    }

    c.rotate(rot);
    c.scale(flipX >= 0 ? absFlip : -absFlip, 0.78 + 0.22 * Math.sin(spin * 0.7));
    c.globalAlpha = clamp(baseAlpha * (0.86 + glint * 0.18), 0, 1);

    const grad = c.createLinearGradient(0, r * 0.9, 0, -r * 0.95);
    if (warmGold) {
      grad.addColorStop(0, "#fffdf6");
      grad.addColorStop(0.48, "#fce6c4");
      grad.addColorStop(1, "#e8be86");
    } else {
      grad.addColorStop(0, "#fff7fa");
      grad.addColorStop(0.52, "#fad0dd");
      grad.addColorStop(1, "#eb9ab2");
    }
    traceNotchedSakuraPetal(c, r);
    c.fillStyle = grad;
    c.fill();

    if (glint > 0.08) {
      c.strokeStyle = "rgba(255, 249, 234, " + (0.68 * glint).toFixed(3) + ")";
      c.lineWidth = 0.85;
      c.stroke();
    }

    c.restore();
  }

  function renderFloatingPetals(clockSec, alphaScale) {
    if (alphaScale <= 0.008) return;
    for (let i = 0; i < ambientSakuraPetals.length; i++) {
      const p = ambientSakuraPetals[i];
      const rawX = p.x + clockSec * p.vx + Math.sin(clockSec * p.swayFreq + p.phase) * p.swayAmp;
      const rawY = p.y + clockSec * p.vy + Math.cos(clockSec * (p.swayFreq * 0.82) + p.phase) * (p.swayAmp * 0.65);
      const px = (((rawX % 1.16) + 1.16) % 1.16 - 0.08) * W;
      const py = (((rawY % 1.16) + 1.16) % 1.16 - 0.08) * H;
      const rot = clockSec * 0.76 + p.phase;
      const spin = clockSec * p.spinSpeed + p.phase;
      const baseA = p.softBokeh ? 0.28 : (p.warmGold ? 0.54 : 0.48);
      drawLuminousSakuraPetal(ctx, px, py, p.r, rot, spin, p.warmGold, 0.46, baseA * alphaScale);
    }
  }

  function getBackPageTexture() {
    if (backPageTexCanvas) return backPageTexCanvas;
    const c = document.createElement("canvas");
    c.width = PAGE_TEX_W;
    c.height = PAGE_TEX_H;
    const g = c.getContext("2d");

    const bg = g.createLinearGradient(0, 0, PAGE_TEX_W, 0);
    bg.addColorStop(0, "#eee4cf");
    bg.addColorStop(0.20, "#f7f0e2");
    bg.addColorStop(0.80, "#faf4e7");
    bg.addColorStop(0.95, "#ebe1cd");
    bg.addColorStop(1, "#d5c7ae");
    g.fillStyle = bg;
    g.fillRect(0, 0, PAGE_TEX_W, PAGE_TEX_H);

    g.fillStyle = "rgba(88, 102, 86, 0.13)";
    for (let y = 14; y < PAGE_TEX_H - 12; y += 18) {
      for (let x = 16; x < PAGE_TEX_W - 16; x += 18) {
        g.fillRect(x, y, 1.1, 1.1);
      }
    }

    g.strokeStyle = "rgba(74, 96, 80, 0.10)";
    g.lineWidth = 1;
    for (let y = 62; y < PAGE_TEX_H - 28; y += 28) {
      g.beginPath();
      g.moveTo(24, y);
      g.lineTo(PAGE_TEX_W - 28, y);
      g.stroke();
    }

    g.fillStyle = "rgba(104, 86, 68, 0.12)";
    g.fillRect(36, 78, 190, 4);
    g.fillRect(36, 106, 250, 4);
    g.fillRect(36, 134, 150, 4);
    g.fillRect(36, 190, 220, 4);
    g.fillRect(36, 218, 180, 4);

    g.strokeStyle = "rgba(102, 82, 60, 0.28)";
    g.lineWidth = 1.2;
    g.strokeRect(0.6, 0.6, PAGE_TEX_W - 1.2, PAGE_TEX_H - 1.2);

    backPageTexCanvas = c;
    return c;
  }

  function getFrontPageTexture(spec) {
    const wantPhoto = Boolean(spec.hasPhoto || spec.isDebutCard);
    const hIdx = typeof spec.hero === "number" ? spec.hero : 0;
    const img = heroImgs[hIdx];
    const hasHero = Boolean(wantPhoto && img && img.naturalWidth > 40);
    const cacheKey = (spec.key || spec.dateJp || "p") + "|" + (spec.isDebutCard ? "debut" : (wantPhoto ? "photo" : "note"));
    const existing = pageTexCache.get(cacheKey);
    if (existing && (!wantPhoto || existing.hasHero || !hasHero)) {
      return existing.canvas;
    }

    const c = existing ? existing.canvas : document.createElement("canvas");
    c.width = PAGE_TEX_W;
    c.height = PAGE_TEX_H;
    const g = c.getContext("2d");

    const bg = g.createLinearGradient(0, 0, PAGE_TEX_W, 0);
    bg.addColorStop(0, "#d6c9b0");
    bg.addColorStop(0.05, "#ece2ce");
    bg.addColorStop(0.16, "#faf5e8");
    bg.addColorStop(0.74, "#f8f1e2");
    bg.addColorStop(1, "#efe5cf");
    g.fillStyle = bg;
    g.fillRect(0, 0, PAGE_TEX_W, PAGE_TEX_H);

    g.fillStyle = "rgba(88, 102, 86, 0.14)";
    for (let y = 14; y < PAGE_TEX_H - 12; y += 18) {
      for (let x = 20; x < PAGE_TEX_W - 16; x += 18) {
        g.fillRect(x, y, 1.1, 1.1);
      }
    }

    g.strokeStyle = "rgba(74, 96, 80, 0.36)";
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(26, 44);
    g.lineTo(PAGE_TEX_W - 22, 44);
    g.stroke();

    g.fillStyle = "#4a5f50";
    g.font = '600 11.5px "Klee One", "Yu Mincho", "Noto Serif TC", serif';
    g.fillText("なつやすみ絵日記帳", 28, 31);

    g.fillStyle = "#742127";
    g.font = '700 13px "Klee One", "Yu Mincho", "Noto Serif TC", serif';
    g.textAlign = "right";
    g.fillText(spec.dateJp || "", PAGE_TEX_W - 48, 31);
    g.textAlign = "left";

    g.fillStyle = "#b5332a";
    g.font = "700 12px sans-serif";
    g.fillText("☀", PAGE_TEX_W - 38, 31);
    g.strokeStyle = "rgba(196, 48, 40, 0.74)";
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(PAGE_TEX_W - 32, 26.5, 8.8, 0, Math.PI * 2);
    g.stroke();

    if (!wantPhoto) {
      g.strokeStyle = "rgba(74, 96, 80, 0.20)";
      g.lineWidth = 1;
      for (let ly = 80; ly < PAGE_TEX_H - 34; ly += 28) {
        g.beginPath();
        g.moveTo(30, ly);
        g.lineTo(PAGE_TEX_W - 26, ly);
        g.stroke();
      }
      g.fillStyle = "rgba(184, 72, 66, 0.34)";
      g.fillRect(30, 58, 2.2, PAGE_TEX_H - 92);

      const seedBase = (spec.subs || 17) % 97;
      g.fillStyle = "rgba(74, 52, 42, 0.22)";
      for (let row = 0; row < 10; row++) {
        if (row === 4) continue;
        const wFrac = 0.38 + hash01(seedBase + row * 4.1) * 0.44;
        g.fillRect(44, 66 + row * 28, (PAGE_TEX_W - 84) * wFrac, 4.2);
      }
    } else {
      const fx = 28;
      const fy = 58;
      const fw = PAGE_TEX_W - 50;
      const fh = Math.round(fw * (9 / 16));
      g.fillStyle = "#fffdf7";
      g.fillRect(fx, fy, fw, fh);
      g.strokeStyle = "rgba(118, 102, 82, 0.38)";
      g.lineWidth = 1.2;
      g.strokeRect(fx, fy, fw, fh);

      const ix = fx + 5;
      const iy = fy + 5;
      const iw = fw - 10;
      const ih = fh - 10;

      if (spec.isDebutCard) {
        const cg = g.createLinearGradient(0, iy, 0, iy + ih);
        cg.addColorStop(0, "#fffdf8");
        cg.addColorStop(1, "#f7efe0");
        g.fillStyle = cg;
        g.fillRect(ix, iy, iw, ih);

        const tx = ix + 18;
        const ty = iy + 18;
        const tw = iw - 36;
        const th = ih - 36;
        g.fillStyle = "#ffffff";
        g.fillRect(tx, ty, tw, th);
        g.strokeStyle = "rgba(112, 92, 72, 0.26)";
        g.lineWidth = 1;
        g.strokeRect(tx, ty, tw, th);

        if (hasHero) {
          g.save();
          g.beginPath();
          g.arc(tx + 28, ty + 28, 14, 0, Math.PI * 2);
          g.clip();
          drawUncropped16x9To(g, img, tx + 14, ty + 14, 28, 28);
          g.restore();
        }
        g.fillStyle = "#1d1916";
        g.font = '700 12px "Noto Sans JP", "PingFang TC", sans-serif';
        g.fillText("百鬼あやめ 😈 ホロライブ2期生", tx + 50, ty + 25);
        g.fillStyle = "#6e6259";
        g.font = "10px monospace";
        g.fillText("@nakiriayame", tx + 50, ty + 39);

        g.fillStyle = "#241e1a";
        g.font = '11.5px "Noto Sans JP", "Noto Sans TC", sans-serif';
        g.fillText("人間様たちこんなきりー！やほ～～！😈✨", tx + 16, ty + 68);
        g.fillText("バーチャル鬼神の百鬼あやめというぞ！", tx + 16, ty + 88);
        g.fillText("式神と共に幽世からやってきた！", tx + 16, ty + 108);
      } else if (hasHero) {
        g.fillStyle = "#181210";
        g.fillRect(ix, iy, iw, ih);
        drawUncropped16x9To(g, img, ix, iy, iw, ih);
      } else {
        g.fillStyle = "#24191c";
        g.fillRect(ix, iy, iw, ih);
      }

      g.save();
      g.fillStyle = "rgba(224, 196, 150, 0.58)";
      g.translate(fx + 24, fy + 1);
      g.rotate(-0.08);
      g.fillRect(-18, -5, 36, 10);
      g.restore();

      g.save();
      g.fillStyle = "rgba(224, 196, 150, 0.58)";
      g.translate(fx + fw - 24, fy + 1);
      g.rotate(0.07);
      g.fillRect(-18, -5, 36, 10);
      g.restore();

      const cyBox = fy + fh + 14;
      const chBox = PAGE_TEX_H - cyBox - 18;
      g.fillStyle = "rgba(253, 249, 239, 0.62)";
      g.fillRect(fx, cyBox, fw, chBox);
      g.fillStyle = "rgba(184, 72, 66, 0.40)";
      g.fillRect(fx, cyBox, 2.5, chBox);

      g.strokeStyle = "rgba(74, 96, 80, 0.22)";
      for (let ly = cyBox + 28; ly < cyBox + chBox - 6; ly += 28) {
        g.beginPath();
        g.moveTo(fx + 4, ly);
        g.lineTo(fx + fw - 4, ly);
        g.stroke();
      }
      if (!spec.isDebutCard) {
        g.fillStyle = "rgba(74, 52, 44, 0.22)";
        g.fillRect(fx + 14, cyBox + 14, fw * 0.66, 4.5);
        g.fillRect(fx + 14, cyBox + 42, fw * 0.48, 4.5);
      }
    }

    g.strokeStyle = "rgba(102, 82, 60, 0.34)";
    g.lineWidth = 1.2;
    g.strokeRect(0.6, 0.6, PAGE_TEX_W - 1.2, PAGE_TEX_H - 1.2);

    pageTexCache.set(cacheKey, { canvas: c, hasHero });
    return c;
  }

  function computeCurvedEdge3D(pe, flex, isForward, Wp) {
    const sinP = Math.sin(Math.PI * pe);
    const pSpine = smoothstep(clamp((pe - 0.03) / 0.85, 0, 1));
    const curlWave = flex * sinP * (0.38 * Math.pow(1 - pe, 2.35) - 0.54 * Math.pow(pe, 0.92));
    const archAmp = 0.16 * flex * sinP;
    const ds = 1 / CURVE_STRIPS;
    const xs = new Float32Array(CURVE_STRIPS + 1);
    const zs = new Float32Array(CURVE_STRIPS + 1);
    const ths = new Float32Array(CURVE_STRIPS + 1);
    let x = 0;
    let z = 0;
    const signX = isForward ? -1 : 1;

    for (let k = 0; k < CURVE_STRIPS; k++) {
      const sm = (k + 0.5) / CURVE_STRIPS;
      let q = pSpine + curlWave * Math.pow(sm, 1.32) + archAmp * Math.sin(Math.PI * sm);
      q = clamp(q, 0, 1);
      const theta = Math.PI * (1 - q);
      if (k === 0) ths[0] = theta;
      x += ds * Wp * Math.cos(theta) * signX;
      z += ds * Wp * Math.sin(theta);
      xs[k + 1] = x;
      zs[k + 1] = z;
      ths[k + 1] = theta;
    }
    return { xs, zs, ths };
  }

  function drawPageCastShadow(cx, cy, Wp, Hp, minX, maxX, peakZ, alphaScale, allowLeftWing) {
    if (!bctx || peakZ <= 1.2 || alphaScale <= 0.01) return;
    const liftNorm = clamp(peakZ / Math.max(80, Wp * 0.95), 0, 1);
    const shadowAlpha = clamp(Math.sin(liftNorm * Math.PI) * 0.28 * alphaScale, 0, 0.28);
    if (shadowAlpha <= 0.008) return;

    const topY = cy - Hp * 0.5;
    if (maxX > 2) {
      const reachR = clamp(maxX + peakZ * 0.22, 8, Wp);
      const gr = bctx.createLinearGradient(cx, 0, cx + reachR, 0);
      gr.addColorStop(0, "rgba(20, 12, 7, " + shadowAlpha.toFixed(3) + ")");
      gr.addColorStop(0.58, "rgba(20, 12, 7, " + (shadowAlpha * 0.42).toFixed(3) + ")");
      gr.addColorStop(1, "rgba(20, 12, 7, 0)");
      bctx.fillStyle = gr;
      bctx.fillRect(cx, topY, reachR, Hp);
    }
    if (allowLeftWing && minX < -2) {
      const reachL = clamp(-minX + peakZ * 0.20, 8, Wp);
      const gl = bctx.createLinearGradient(cx, 0, cx - reachL, 0);
      gl.addColorStop(0, "rgba(20, 12, 7, " + (shadowAlpha * 0.95).toFixed(3) + ")");
      gl.addColorStop(0.58, "rgba(20, 12, 7, " + (shadowAlpha * 0.40).toFixed(3) + ")");
      gl.addColorStop(1, "rgba(20, 12, 7, 0)");
      bctx.fillStyle = gl;
      bctx.fillRect(cx - reachL, topY, reachL, Hp);
    }
  }

  function drawCurvedDiarySheet(frontTex, backTex, cx, cy, Wp, Hp, p, flex, isForward, sheetAlpha, allowLeftWing) {
    if (!bctx || sheetAlpha <= 0.008) return;
    const twist = 0.064 * Math.sin(Math.PI * p) * Math.min(1.15, flex);
    const pTop = clamp(p - twist, 0, 1);
    const pBot = clamp(p + twist, 0, 1);

    const top3D = computeCurvedEdge3D(pTop, flex, isForward, Wp);
    const bot3D = computeCurvedEdge3D(pBot, flex, isForward, Wp);

    const focal = Math.max(1150, Wp * 3.6);
    const topX = new Float32Array(CURVE_STRIPS + 1);
    const topY = new Float32Array(CURVE_STRIPS + 1);
    const botX = new Float32Array(CURVE_STRIPS + 1);
    const botY = new Float32Array(CURVE_STRIPS + 1);
    const midZ = new Float32Array(CURVE_STRIPS);

    let minX3 = 0;
    let maxX3 = 0;
    let peakZ = 0;

    for (let i = 0; i <= CURVE_STRIPS; i++) {
      const xt = top3D.xs[i];
      const zt = top3D.zs[i];
      const xb = bot3D.xs[i];
      const zb = bot3D.zs[i];

      if (xt < minX3) minX3 = xt;
      if (xb < minX3) minX3 = xb;
      if (xt > maxX3) maxX3 = xt;
      if (xb > maxX3) maxX3 = xb;
      if (zt > peakZ) peakZ = zt;
      if (zb > peakZ) peakZ = zb;

      const pt = focal / Math.max(240, focal - zt * 0.72);
      const pb = focal / Math.max(240, focal - zb * 0.72);

      topX[i] = cx + xt * pt;
      topY[i] = cy - Hp * 0.5 * pt - zt * 0.22;
      botX[i] = cx + xb * pb;
      botY[i] = cy + Hp * 0.5 * pb - zb * 0.17;
    }

    drawPageCastShadow(cx, cy, Wp, Hp, minX3, maxX3, peakZ, sheetAlpha, allowLeftWing);

    const order = new Array(CURVE_STRIPS);
    for (let k = 0; k < CURVE_STRIPS; k++) {
      midZ[k] = 0.25 * (top3D.zs[k] + top3D.zs[k + 1] + bot3D.zs[k] + bot3D.zs[k + 1]);
      order[k] = k;
    }
    order.sort((a, b) => midZ[a] - midZ[b]);

    const sw = PAGE_TEX_W / CURVE_STRIPS;
    const nominalStripW = Wp / CURVE_STRIPS;

    for (let idx = 0; idx < CURVE_STRIPS; idx++) {
      const k = order[idx];
      const x0t = topX[k];
      const y0t = topY[k];
      const x1t = topX[k + 1];
      const y1t = topY[k + 1];
      const x0b = botX[k];
      const y0b = botY[k];
      const x1b = botX[k + 1];
      const y1b = botY[k + 1];

      const dxTop = x1t - x0t;
      const dyTop = y1t - y0t;
      const dxBot = x1b - x0b;
      const dyBot = y1b - y0b;
      const dxMid = 0.5 * (dxTop + dxBot);
      const dyMid = 0.5 * (dyTop + dyBot);
      const segLen = Math.hypot(dxMid, dyMid);

      if (Math.abs(dxMid) < 0.26 || segLen < 0.14) {
        bctx.save();
        bctx.globalAlpha = sheetAlpha * 0.90;
        bctx.strokeStyle = "#f9f2e4";
        bctx.lineWidth = 1.3;
        bctx.beginPath();
        bctx.moveTo(0.5 * (x0t + x1t), 0.5 * (y0t + y1t));
        bctx.lineTo(0.5 * (x0b + x1b), 0.5 * (y0b + y1b));
        bctx.stroke();
        bctx.restore();
        continue;
      }

      const pad = 0.58 / Math.max(0.35, segLen);
      const thAvg = 0.5 * (top3D.ths[k + 1] + bot3D.ths[k + 1]);
      const foreshorten = clamp(Math.abs(dxMid) / Math.max(0.5, nominalStripW), 0, 1);
      const gutterProximity = 1 - clamp(k / 8, 0, 1);
      const shadeAlpha = clamp((1 - foreshorten) * 0.26 + gutterProximity * 0.15 * Math.sin(Math.PI * p), 0, 0.40);
      const lightBell = Math.exp(-Math.pow((thAvg - 1.10) / 0.44, 2)) + 0.72 * Math.exp(-Math.pow((thAvg - 2.04) / 0.40, 2));
      const sheenAlpha = clamp(lightBell * 0.25 * Math.sin(Math.PI * p), 0, 0.28);

      const vxAvg = 0.5 * ((x0b - x0t) + (x1b - x1t));
      const vyAvg = 0.5 * ((y0b - y0t) + (y1b - y1t));

      bctx.save();
      bctx.globalAlpha = sheetAlpha;

      if (dxMid > 0) {
        const ux = dxMid * (1 + pad);
        const uy = dyMid * (1 + pad);
        const sx = k * sw;
        bctx.transform(ux / sw, uy / sw, vxAvg / PAGE_TEX_H, vyAvg / PAGE_TEX_H, x0t - dxMid * pad * 0.35, y0t - dyMid * pad * 0.35);
        bctx.drawImage(frontTex, sx, 0, sw, PAGE_TEX_H, 0, 0, sw, PAGE_TEX_H);
      } else {
        const ux = -dxMid * (1 + pad);
        const uy = -dyMid * (1 + pad);
        const sx = (CURVE_STRIPS - 1 - k) * sw;
        bctx.transform(ux / sw, uy / sw, vxAvg / PAGE_TEX_H, vyAvg / PAGE_TEX_H, x1t + dxMid * pad * 0.35, y1t + dyMid * pad * 0.35);
        bctx.drawImage(backTex, sx, 0, sw, PAGE_TEX_H, 0, 0, sw, PAGE_TEX_H);
      }

      if (shadeAlpha > 0.01) {
        bctx.fillStyle = "rgba(28, 17, 11, " + shadeAlpha.toFixed(3) + ")";
        bctx.fillRect(0, 0, sw, PAGE_TEX_H);
      }
      if (sheenAlpha > 0.01) {
        bctx.fillStyle = "rgba(255, 251, 242, " + sheenAlpha.toFixed(3) + ")";
        bctx.fillRect(0, 0, sw, PAGE_TEX_H);
      }

      bctx.restore();
    }

    bctx.save();
    bctx.globalAlpha = sheetAlpha * 0.72;
    bctx.strokeStyle = "rgba(218, 204, 180, 0.85)";
    bctx.lineWidth = 1.05;
    bctx.beginPath();
    bctx.moveTo(topX[0], topY[0]);
    for (let i = 1; i <= CURVE_STRIPS; i++) bctx.lineTo(topX[i], topY[i]);
    bctx.lineTo(botX[CURVE_STRIPS], botY[CURVE_STRIPS]);
    for (let i = CURVE_STRIPS - 1; i >= 0; i--) bctx.lineTo(botX[i], botY[i]);
    bctx.stroke();
    bctx.restore();
  }

  function renderBookFlipCanvas(info, nowMs) {
    if (!bctx) return;
    bctx.clearRect(0, 0, W, H);
    if (state.phase !== "flowing" || !els.diaryNotebook || !els.diaryStage) return;
    if (!els.diaryStage.classList.contains("is-open") && !els.diaryStage.classList.contains("is-closing")) return;

    const t = state.t;
    const inRewindWindow = t >= OPENING_WIND.darkLeadEnd && t < OPENING_WIND.settleAt;
    const turn = state.singlePageTurn;
    const inSingleTurn = Boolean(turn && (nowMs - turn.startedAt) < turn.durMs);

    if (turn && !inSingleTurn) {
      state.singlePageTurn = null;
    }
    if (!inRewindWindow && !inSingleTurn) return;

    const nb = els.diaryNotebook.getBoundingClientRect();
    if (nb.width < 40 || nb.height < 40) return;

    const cx = nb.left;
    const cy = nb.top + nb.height * 0.5;
    const Wp = nb.width;
    const Hp = nb.height;
    const backTex = getBackPageTexture();

    if (inRewindWindow) {
      const diaryAppearAlpha = smoothstep(clamp((t - OPENING_WIND.darkLeadEnd) / 0.55, 0, 1));
      if (diaryAppearAlpha <= 0.008) return;

      let nextLeftIdx = -1;
      const airborne = [];

      for (let i = 0; i < WIND_LEAF_SPECS.length; i++) {
        const sp = WIND_LEAF_SPECS[i];
        const kin = evaluateLeafProgress(sp, t);
        if (!kin.done && kin.started) {
          airborne.push({ idx: i, spec: sp, p: kin.p });
        } else if (!kin.started && nextLeftIdx === -1) {
          nextLeftIdx = i;
        }
      }

      if (nextLeftIdx >= 0) {
        bctx.save();
        bctx.globalAlpha = diaryAppearAlpha;
        bctx.drawImage(backTex, cx - Wp, cy - Hp * 0.5, Wp, Hp);
        bctx.restore();
      }

      for (let a = 0; a < airborne.length; a++) {
        const item = airborne[a];
        const fTex = getFrontPageTexture(item.spec);
        drawCurvedDiarySheet(fTex, backTex, cx, cy, Wp, Hp, item.p, item.spec.flex || 1.0, false, diaryAppearAlpha, true);
      }

      if (airborne.length > 0) {
        bctx.save();
        bctx.globalAlpha = diaryAppearAlpha * 0.68;
        const spGrad = bctx.createLinearGradient(cx - 14, 0, cx + 16, 0);
        spGrad.addColorStop(0, "rgba(20, 12, 7, 0)");
        spGrad.addColorStop(0.5, "rgba(16, 9, 5, 0.28)");
        spGrad.addColorStop(1, "rgba(20, 12, 7, 0)");
        bctx.fillStyle = spGrad;
        bctx.fillRect(cx - 14, cy - Hp * 0.5, 30, Hp);
        bctx.restore();
      }
      return;
    }

    if (inSingleTurn && turn) {
      const u = clamp((nowMs - turn.startedAt) / turn.durMs, 0, 1);
      const p = smootherstep01(Math.pow(u, 0.82));
      const allowFullLeft = W >= 820;
      const fadeLeft = allowFullLeft ? (1 - smoothstep(clamp((p - 0.80) / 0.20, 0, 1))) : (1 - smoothstep(clamp((p - 0.62) / 0.38, 0, 1)));
      const fTex = getFrontPageTexture(turn);
      drawCurvedDiarySheet(fTex, backTex, cx, cy, Wp, Hp, p, 1.02, true, fadeLeft, allowFullLeft);
    }
  }

  function renderUncroppedHeroStage(heroIdx, opts) {
    const o = opts || {};
    const img = heroImgs[heroIdx];
    const r = o.cinema ? getCinemaStageRect() : getStageRect();
    const sc = o.scale !== undefined ? o.scale : 1;
    const al = o.alpha !== undefined ? o.alpha : 1;
    const px = o.noParallax ? 0 : state.smoothPX * 9;
    const py = o.noParallax ? 0 : state.smoothPY * 6;
    const dw = r.w * sc;
    const dh = r.h * sc;
    const dx = r.x + (r.w - dw) * 0.5 + px;
    const dy = r.y + (r.h - dh) * 0.5 + py;

    ctx.save();
    ctx.globalAlpha = al;
    ctx.shadowColor = o.gold ? "rgba(230, 195, 132, 0.28)" : "rgba(216, 46, 73, 0.24)";
    ctx.shadowBlur = 42;
    drawUncropped16x9(img, dx, dy, dw, dh);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = o.gold ? "rgba(230, 195, 132, 0.65)" : "rgba(247, 241, 232, 0.28)";
    ctx.lineWidth = o.gold ? 1.5 : 1;
    ctx.strokeRect(dx + 0.5, dy + 0.5, dw - 1, dh - 1);
    ctx.restore();
  }

  function renderContactRibbon(opts) {
    const cardW = opts.cardW;
    const cardH = cardW * (9 / 16);
    const step = (opts.vertical ? cardH : cardW) + opts.gap;
    const frac = ((opts.scroll % 1) + 1) % 1;
    const baseIdx = Math.floor(opts.scroll);

    ctx.save();
    ctx.translate(opts.cx, opts.cy);
    if (opts.angle) ctx.rotate(opts.angle);
    ctx.globalAlpha = opts.alpha;

    for (let k = -4; k <= 4; k++) {
      const pos = (k - frac) * step;
      const dx = opts.vertical ? -cardW * 0.5 : pos - cardW * 0.5;
      const dy = opts.vertical ? pos - cardH * 0.5 : -cardH * 0.5;
      if (opts.pool && opts.pool.length) {
        const pIdx = (((baseIdx + k) % opts.pool.length) + opts.pool.length) % opts.pool.length;
        const item = opts.pool[pIdx];
        drawUncropped16x9(heroImgs[item.id], dx, dy, cardW, cardH);
      } else {
        const tId = (((baseIdx * 7 + k * 13) % MEDIA.total_tiles) + MEDIA.total_tiles) % MEDIA.total_tiles;
        drawWallTile(tId, dx, dy, cardW, cardH);
      }
    }
    ctx.restore();
  }

  function drawStageWatermark(text, isGold, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = isGold ? "#e6c384" : "#f7f1e8";
    ctx.font = "600 " + Math.round(clamp(W * 0.13, 54, 168)) + 'px "JetBrains Mono", monospace';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, W * 0.5, H * 0.5);
    ctx.restore();
  }

  function applyFilmGrain() {
    if (!grainPattern) return;
    ctx.save();
    ctx.fillStyle = grainPattern;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function syncAct1MvBackdropOpacity(op) {
    if (!els.act1MvBackdrop) return;
    els.act1MvBackdrop.style.opacity = clamp(op, 0, 0.95).toFixed(3);
  }

  function renderAct1BlueBloomStage(t) {
    const bp = evaluateAct1BlueProgression(t);
    const mvOp = bp.early * 0.34 + bp.song * 0.48;
    syncAct1MvBackdropOpacity(mvOp);
    ctx.clearRect(0, 0, W, H);

    if (bp.early <= 0.002 && bp.song <= 0.002) {
      ctx.fillStyle = "#020308";
      ctx.fillRect(0, 0, W, H);
    } else {
      const diag = Math.hypot(W, H);
      const baseDarkAlpha = clamp(1 - (bp.early * 0.26 + bp.song * 0.34), 0.38, 1);
      ctx.fillStyle = "rgba(3, 8, 20, " + baseDarkAlpha.toFixed(3) + ")";
      ctx.fillRect(0, 0, W, H);

      const cx1 = W * (0.50 + 0.025 * Math.sin(t * 0.18));
      const cy1 = H * (0.43 + 0.020 * Math.cos(t * 0.15));
      const r1 = diag * (0.14 + 0.38 * bp.early + 0.34 * bp.song);
      const g1 = ctx.createRadialGradient(cx1, cy1, 10, cx1, cy1, r1);
      const aCore = clamp(0.18 * bp.early + 0.34 * bp.song, 0, 0.56);
      const aMid = clamp(0.11 * bp.early + 0.24 * bp.song, 0, 0.40);
      g1.addColorStop(0, "rgba(68, 146, 232, " + aCore.toFixed(3) + ")");
      g1.addColorStop(0.46, "rgba(28, 78, 156, " + aMid.toFixed(3) + ")");
      g1.addColorStop(1, "rgba(6, 16, 38, 0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, W, H);

      const cx2 = W * (0.34 + 0.05 * Math.cos(t * 0.12));
      const cy2 = H * (0.32 + 0.03 * Math.sin(t * 0.14));
      const r2 = diag * (0.12 + 0.28 * bp.early + 0.30 * bp.song);
      const g2 = ctx.createRadialGradient(cx2, cy2, 8, cx2, cy2, r2);
      const aMist = clamp(0.08 * bp.early + 0.22 * bp.song, 0, 0.32);
      g2.addColorStop(0, "rgba(104, 182, 246, " + aMist.toFixed(3) + ")");
      g2.addColorStop(0.55, "rgba(36, 94, 178, " + (aMist * 0.48).toFixed(3) + ")");
      g2.addColorStop(1, "rgba(8, 22, 52, 0)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, W, H);

      const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.26, W * 0.5, H * 0.5, diag * 0.72);
      vig.addColorStop(0, "rgba(2, 6, 16, 0)");
      vig.addColorStop(1, "rgba(2, 4, 12, 0.68)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    }

    const sakuraAlpha = evaluateAct1SakuraAlpha(t);
    if (sakuraAlpha > 0.005) {
      renderFloatingPetals(state.sakuraClock, sakuraAlpha);
    }
    if (bp.early > 0.05) {
      applyFilmGrain();
    }
  }

  function renderCoverCanvas(nowSec) {
    syncAct1MvBackdropOpacity(0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#040206";
    ctx.fillRect(0, 0, W, H);
    renderAmbientBackdrop(0, 0.24);
    renderContactRibbon({
      cx: W * 0.5, cy: H * 0.5, angle: -0.1, vertical: false,
      cardW: Math.min(W * 0.26, 300), gap: 18,
      scroll: nowSec * 0.14, alpha: 0.11, pool: POOL_MVS
    });
    renderFloatingPetals(nowSec, 0.72);
    applyFilmGrain();
    if (bctx) bctx.clearRect(0, 0, W, H);
  }

  function renderCreditsBackdropCanvas(nowSec) {
    syncAct1MvBackdropOpacity(0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#030106";
    ctx.fillRect(0, 0, W, H);
    renderAmbientBackdrop(19, 0.2);
    renderFloatingPetals(nowSec, 0.65);
    applyFilmGrain();
    if (bctx) bctx.clearRect(0, 0, W, H);
  }

  function renderScene(info) {
    const t = state.t;
    const beat = info.beat;
    const effClip = getEffectiveClip(beat);
    const runU = clamp((t - beat.tStart) / Math.max(0.05, beat.tLock - beat.tStart), 0, 1);
    const lockU = clamp((t - beat.tLock) / Math.max(0.1, beat.tEnd - beat.tLock), 0, 1);
    const isCinemaBeat = Boolean(effClip && effClip.kind === "mv" && info.locked);

    if (beat.mode === "wind_diary_debut" || beat.mode === "picture_diary") {
      renderAct1BlueBloomStage(t);
      return;
    }

    syncAct1MvBackdropOpacity(0);
    ctx.clearRect(0, 0, W, H);

    ctx.fillStyle = "#040206";
    ctx.fillRect(0, 0, W, H);

    if (beat.mode === "vortex_wall_explosion") {
      renderAmbientBackdrop(8, 0.24);
      const roll = Math.sin(t * 2.3) * 0.11 * (info.locked ? 0.35 : 1);
      ctx.save();
      ctx.translate(W * 0.5, H * 0.52);
      ctx.rotate(roll);
      const count = 48;
      const speedPhase = (t - ACT2_START_T) * 1.45;
      for (let i = 0; i < count; i++) {
        const depth = (((i / count) + speedPhase * 0.42) % 1);
        const radius = lerp(32, Math.hypot(W, H) * 0.66, Math.pow(depth, 1.35));
        const ang = i * 0.78 + speedPhase * (i % 2 === 0 ? 0.65 : -0.48);
        const cw = lerp(42, Math.min(W * 0.26, 280), depth);
        const ch = cw * (9 / 16);
        const tx = Math.cos(ang) * radius - cw * 0.5;
        const ty = Math.sin(ang) * radius * 0.64 - ch * 0.5;
        ctx.globalAlpha = Math.sin(depth * Math.PI) * (info.locked ? 0.34 : 0.86);
        drawWallTile((i * 9) % MEDIA.total_tiles, tx, ty, cw, ch);
      }
      ctx.restore();

      if (info.locked) {
        const popK = easeOutExpo(clamp(lockU * 3.4, 0, 1));
        drawStageWatermark("40,000,000+", true, 0.18 * popK);
        renderUncroppedHeroStage(8, { scale: lerp(0.58, 1.0, popK), gold: true });
      }
      renderFloatingPetals(state.sakuraClock, 0.75);
      applyFilmGrain();
      return;
    }

    if (beat.mode === "ribbon_focus_gold") {
      const fastScroll = (t - beat.tStart) * 4.2;
      const cardW = Math.min(W * 0.3, 340);
      for (let row = 0; row < 4; row++) {
        renderContactRibbon({
          cx: W * 0.5,
          cy: H * (0.2 + row * 0.22),
          angle: -0.14,
          vertical: false,
          cardW,
          gap: 12,
          scroll: (row % 2 === 0 ? 1 : -1) * fastScroll + row * 2.1,
          alpha: info.locked ? 0.18 : 0.76
        });
      }
      if (info.locked) {
        drawStageWatermark("1,000,000", true, 0.18);
        renderUncroppedHeroStage(9, { scale: 0.98, gold: true, noParallax: true });
      }
      renderFloatingPetals(state.sakuraClock, 0.8);
      applyFilmGrain();
      return;
    }

    if (beat.mode === "slot_reel_overshoot") {
      const cols = W < 640 ? 3 : 5;
      const colW = (W / cols) * 0.92;
      const spring = info.locked ? (Math.exp(-5.5 * lockU) * Math.sin(lockU * 18) * 0.42) : 0;
      const spinDist = (info.locked ? 16.0 + spring : (1 - Math.pow(1 - runU, 2.2)) * 16.0);
      for (let c = 0; c < cols; c++) {
        renderContactRibbon({
          cx: ((c + 0.5) / cols) * W,
          cy: H * 0.5,
          angle: 0,
          vertical: true,
          cardW: colW,
          gap: 10,
          scroll: c * 3.7 + (c % 2 === 0 ? 1 : -1) * spinDist,
          alpha: info.locked ? 0.22 : 0.86,
          pool: c % 2 === 0 ? POOL_MVS : POOL_2020_2021
        });
      }

      if (info.locked) {
        const fanK = easeOutExpo(clamp(lockU * 3.0, 0, 1));
        drawStageWatermark("100M+", true, 0.18 * fanK);
        const r = getStageRect();
        ctx.save();
        ctx.translate(r.x + r.w * 0.36, r.y + r.h * 0.52);
        ctx.rotate(-0.08 * fanK);
        ctx.globalAlpha = 0.82 * fanK;
        drawUncropped16x9(heroImgs[12], -r.w * 0.38, -r.h * 0.38, r.w * 0.76, r.h * 0.76);
        ctx.strokeStyle = "rgba(230, 195, 132, 0.68)";
        ctx.strokeRect(-r.w * 0.38, -r.h * 0.38, r.w * 0.76, r.h * 0.76);
        ctx.restore();

        ctx.save();
        ctx.translate(r.x + r.w * 0.62, r.y + r.h * 0.5);
        ctx.rotate(0.055 * fanK);
        ctx.globalAlpha = fanK;
        drawUncropped16x9(heroImgs[14], -r.w * 0.42, -r.h * 0.42, r.w * 0.84, r.h * 0.84);
        ctx.strokeStyle = "rgba(255, 232, 178, 0.88)";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(-r.w * 0.42, -r.h * 0.42, r.w * 0.84, r.h * 0.84);
        ctx.restore();
      }
      applyFilmGrain();
      return;
    }

    if (beat.mode === "dual_ribbon_focus") {
      const sc = (t - beat.tStart) * 3.4;
      const cardW = Math.min(W * 0.34, 390);
      renderContactRibbon({ cx: W * 0.5, cy: H * 0.28, angle: 0.12, vertical: false, cardW, gap: 14, scroll: sc, alpha: info.locked ? 0.18 : 0.8, pool: POOL_MVS });
      renderContactRibbon({ cx: W * 0.5, cy: H * 0.72, angle: -0.12, vertical: false, cardW, gap: 14, scroll: -sc * 1.15, alpha: info.locked ? 0.18 : 0.8, pool: POOL_3D_LIVES });

      if (info.locked) {
        const r = getStageRect();
        ctx.save();
        ctx.globalAlpha = 0.38;
        drawUncropped16x9(heroImgs[16], r.x - r.w * 0.14, r.y - r.h * 0.08, r.w * 0.72, r.h * 0.72);
        ctx.restore();
        renderUncroppedHeroStage(17, { scale: 0.98, gold: false, noParallax: true });
      }
      applyFilmGrain();
      return;
    }

    if (beat.mode === "lantern_spiral_collapse") {
      renderAmbientBackdrop(22, 0.24);
      const totalProg = clamp((t - beat.tStart) / Math.max(0.1, beat.tEnd - beat.tStart), 0, 1);
      ctx.save();
      ctx.translate(W * 0.5, H * 0.5);
      const cards = 40;
      for (let i = 0; i < cards; i++) {
        const baseR = ((i + 1) / cards) * Math.hypot(W, H) * 0.58;
        const collapseR = baseR * (1 - smoothstep(totalProg) * 0.88);
        const ang = i * 0.62 + totalProg * 6.4;
        const cw = lerp(Math.min(W * 0.2, 210), 28, smoothstep(totalProg));
        const ch = cw * (9 / 16);
        ctx.globalAlpha = (1 - totalProg * 0.55) * 0.76;
        drawWallTile((i * 11 + 40) % MEDIA.total_tiles, Math.cos(ang) * collapseR - cw * 0.5, Math.sin(ang) * collapseR * 0.62 - ch * 0.5, cw, ch);
      }
      ctx.restore();
      if (info.locked) {
        renderUncroppedHeroStage(22, { scale: lerp(1.0, 0.88, lockU), gold: true, alpha: 1 - lockU * 0.35 });
      }
      renderFloatingPetals(state.sakuraClock, 0.9);
      applyFilmGrain();
      return;
    }

    if (beat.mode === "pre_stage_hush") {
      if (info.inBlackout) {
        ctx.fillStyle = "#010002";
        ctx.fillRect(0, 0, W, H);
        return;
      }
      renderAmbientBackdrop(21, 0.14);
      renderUncroppedHeroStage(21, { scale: 0.96, alpha: 0.92, noParallax: true });
      renderFloatingPetals(state.sakuraClock * 0.6, 0.35);
      applyFilmGrain();
      return;
    }

    if (beat.mode === "tennyo_cinema_dance") {
      renderAmbientBackdrop(23, isCinemaBeat ? 0.38 : 0.26);
      drawStageWatermark("200,000,000+", true, isCinemaBeat ? 0.08 : 0.18);
      renderUncroppedHeroStage(23, {
        cinema: isCinemaBeat,
        scale: info.locked ? 1 : 0.94 + 0.06 * runU,
        gold: true,
        noParallax: true
      });
      renderFloatingPetals(state.sakuraClock * 1.15, 0.95);
      applyFilmGrain();
      return;
    }

    if (beat.mode === "finale_lock") {
      renderAmbientBackdrop(25, 0.24);
      drawStageWatermark("208,551,125", true, info.locked ? 0.16 : 0.05);
      renderUncroppedHeroStage(25, { scale: 1, gold: true, alpha: 1 - state.outroBlackAlpha, noParallax: true });
      renderFloatingPetals(state.sakuraClock, 0.8 * (1 - state.outroBlackAlpha));
      applyFilmGrain();
      if (state.outroBlackAlpha > 0.002) {
        ctx.save();
        ctx.globalAlpha = state.outroBlackAlpha;
        ctx.fillStyle = "#030105";
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }
  }

  function buildCreditsRollDOM() {
    if (!els.creditsTrack) return;
    const lang = getLang();
    const eras = CREDITS_ERAS_I18N[lang] || CREDITS_ERAS_I18N.zh;
    let html = "";
    html += '<div class="ay-credits-header">';
    html += '  <div class="ay-credits-kicker">' + escapeHtml(ui("creditsKicker")) + '</div>';
    html += '  <h2 class="ay-credits-main-title">' + escapeHtml(ui("creditsTitle")) + '</h2>';
    html += '  <div class="ay-credits-subtitle">' + escapeHtml(ui("creditsSubtitle")) + '</div>';
    html += '  <div class="ay-credits-song-pill">' + escapeHtml(ui("creditsSongPill")) + '</div>';
    html += '</div>';

    eras.forEach((group) => {
      html += '<div class="ay-credits-era-block">';
      html += '  <div class="ay-credits-era-title">' + escapeHtml(group.era) + '</div>';
      group.items.forEach((row) => {
        html += '  <div class="ay-credits-row">';
        html += '    <div class="ay-credits-dt">' + escapeHtml(row[0]) + '</div>';
        html += '    <div class="ay-credits-ev">' + row[1] + '</div>';
        html += '  </div>';
      });
      html += '</div>';
    });

    html += '<div class="ay-credits-cast-block">';
    html += '  <div class="ay-credits-cast-item"><div class="ay-credits-cast-role">' + escapeHtml(ui("castRoleVoice")) + '</div><div class="ay-credits-cast-name">' + escapeHtml(ui("castNameVoice")) + '</div></div>';
    html += '  <div class="ay-credits-cast-item"><div class="ay-credits-cast-role">' + escapeHtml(ui("castRoleSong")) + '</div><div class="ay-credits-cast-name">' + escapeHtml(ui("castNameSong")) + '</div></div>';
    html += '  <div class="ay-credits-cast-item"><div class="ay-credits-cast-role">' + escapeHtml(ui("castRoleRecord")) + '</div><div class="ay-credits-cast-name">' + escapeHtml(ui("castNameRecord")) + '</div></div>';
    html += '  <div class="ay-credits-cast-item"><div class="ay-credits-cast-role">' + escapeHtml(ui("castRoleDedicate")) + '</div><div class="ay-credits-cast-name ay-credits-nakirigumi-line"><span>' + escapeHtml(ui("castNameDedicate")) + '</span></div></div>';
    html += '</div>';

    html += '<div class="ay-credits-coda" id="ayCreditsCoda">';
    html += '  <div class="ay-coda-mv-slot" id="ayCodaMvSlot" aria-hidden="true"></div>';
    html += '  <h3 class="ay-credits-coda-title">' + escapeHtml(ui("codaTitle")) + '</h3>';
    html += '  <div class="ay-credits-coda-sub">' + escapeHtml(ui("codaSub")) + '</div>';
    html += '  <button type="button" class="ay-coda-enter-btn" id="ayCodaEnterZoneBtn">' + escapeHtml(ui("codaEnterBtn")) + '</button>';
    html += '</div>';

    els.creditsTrack.innerHTML = html;
    const codaBtn = document.getElementById("ayCodaEnterZoneBtn");
    if (codaBtn) codaBtn.addEventListener("click", completeAndEnterZone);
  }

  function getCreditsMinScrollY() {
    if (!els.creditsTrack || !els.creditsViewport) return -2000;
    const vh = els.creditsViewport.clientHeight || H;
    const codaEl = document.getElementById("ayCreditsCoda");
    if (codaEl) {
      const btnEl = document.getElementById("ayCodaEnterZoneBtn");
      const contentH = btnEl ? (btnEl.offsetTop + btnEl.offsetHeight) : codaEl.offsetHeight;
      const codaCenter = codaEl.offsetTop + contentH * 0.5;
      return -(codaCenter - vh * 0.5);
    }
    const th = els.creditsTrack.offsetHeight || 2400;
    return -Math.max(0, th - vh * 0.62);
  }

  function syncFinaleMvPosition() {
    if (!els.finaleMvStage) return;
    const slot = document.getElementById("ayCodaMvSlot");
    const vp = els.creditsViewport;
    if (!slot || !vp) return;

    const vh = vp.clientHeight || H;
    const slotCenterInVp = slot.offsetTop + slot.offsetHeight * 0.5 + state.creditsScrollY;
    const dist = Math.max(0, slotCenterInVp - vh * 0.36);
    const arriveK = 1 - smoothstep(clamp(dist / (vh * 0.65), 0, 1));

    const ambientY = vp.offsetTop + vh * 0.40;
    const dockedY = vp.offsetTop + slotCenterInVp;
    const curY = lerp(ambientY, dockedY, arriveK);
    const scale = lerp(1.06, 1.0, arriveK);
    const opacity = lerp(0.22, 0.98, Math.pow(arriveK, 1.12));
    const blurPx = lerp(1.4, 0, smoothstep(clamp((arriveK - 0.1) / 0.72, 0, 1)));

    els.finaleMvStage.style.top = curY.toFixed(1) + "px";
    els.finaleMvStage.style.transform = "translate3d(-50%, -50%, 0) scale(" + scale.toFixed(4) + ")";
    els.finaleMvStage.style.opacity = opacity.toFixed(3);
    els.finaleMvStage.style.filter = blurPx > 0.06 ? ("blur(" + blurPx.toFixed(2) + "px)") : "none";
  }

  function applyCreditsTransform() {
    if (!els.creditsTrack) return;
    els.creditsTrack.style.transform = "translate3d(0, " + state.creditsScrollY.toFixed(1) + "px, 0)";
    syncFinaleMvPosition();
  }

  function syncDiaryButtonsText() {
    if (els.diaryTypingBtn) {
      els.diaryTypingBtn.textContent = state.diaryTypingMode === "instant" ? ui("btnTypingInstant") : ui("btnTypingKey");
    }
  }

  function applyStaticUiTexts() {
    const lang = getLang();
    overlay.querySelectorAll("[data-ay-lang]").forEach((btn) => {
      btn.classList.toggle("active", btn.getAttribute("data-ay-lang") === lang);
    });
    if (els.coverCode) els.coverCode.textContent = ui("coverCode");
    if (els.coverTitle) els.coverTitle.textContent = ui("coverTitle");
    if (els.coverLead) els.coverLead.textContent = ui("coverLead");
    if (els.enterBtn) els.enterBtn.textContent = ui("btnPlayIntro");
    if (els.skipCoverBtn) els.skipCoverBtn.textContent = ui("btnSkipCover");
    if (els.topIdent) els.topIdent.textContent = ui("topIdent");
    if (els.soundBtn) els.soundBtn.textContent = state.muted ? ui("btnSoundOff") : ui("btnSoundOn");
    if (els.flowBtn) els.flowBtn.textContent = state.hold ? ui("btnHolding") : ui("btnFlowing");
    if (els.nextZoneTopBtn) els.nextZoneTopBtn.textContent = W < 640 ? ui("btnNextZoneTopShort") : ui("btnNextZoneTop");
    if (els.diaryBrandText) els.diaryBrandText.textContent = ui("diaryBrand");
    if (els.diaryStamp) els.diaryStamp.innerHTML = ui("diaryStampHtml");
    if (els.debutAuthorName) els.debutAuthorName.textContent = ui("debutAuthorName");
    if (els.debutBadge) els.debutBadge.textContent = ui("debutTweetBadge");
    if (els.debutBody) els.debutBody.textContent = ui("debutTweetText");
    if (els.debutFootLeft) els.debutFootLeft.textContent = ui("debutTweetFootLeft");
    if (els.debutFootRight) els.debutFootRight.textContent = ui("debutTweetFootRight");
    if (els.subsLbl) els.subsLbl.textContent = ui("lblSubscribers");
    if (els.viewsLbl) els.viewsLbl.textContent = ui("lblViews");
    if (els.vodLbl) els.vodLbl.textContent = ui("lblArchive");
    if (els.dockNowPlaying) els.dockNowPlaying.textContent = ui("dockNowPlaying");
    if (els.dockAutoHint) els.dockAutoHint.textContent = ui("dockAutoHint");
    if (els.creditsPauseBtn) els.creditsPauseBtn.textContent = state.creditsPaused ? ui("btnResumeScroll") : ui("btnPauseScroll");
    if (els.restartBtn) els.restartBtn.textContent = ui("btnReplay");
    if (els.enterZoneDockBtn) els.enterZoneDockBtn.textContent = ui("btnEnterZoneDock");

    syncDiaryButtonsText();
    state.lastFormattedTitle = "";
    state.lastSubText = "";
    state.lastDiaryPageKey = "";
    state.lastDialogueHtmlKey = "";
    buildHorizonPins();
    buildCreditsRollDOM();
    if (state.phase === "ended") applyCreditsTransform();
  }

  function setPhase(p) {
    state.phase = p;
    els.cover.hidden = p !== "cover";
    if (p === "ended") {
      stopVoiceClip(false);
      state.creditsPaused = false;
      if (els.creditsPauseBtn) {
        els.creditsPauseBtn.textContent = ui("btnPauseScroll");
        els.creditsPauseBtn.classList.remove("active-hold");
      }
      buildCreditsRollDOM();
      els.finale.hidden = false;
      const vh = (els.creditsViewport && els.creditsViewport.clientHeight) || H;
      state.creditsScrollY = vh * 0.54;
      applyCreditsTransform();
      els.finale.classList.remove("prewarming");
      void els.finale.offsetWidth;
      els.finale.classList.add("active");
      startFinaleMvDeck(false);
    } else {
      els.finale.classList.remove("active", "prewarming");
      els.finale.hidden = true;
      state.finaleSongActive = false;
      state.finalePrewarmed = false;
      clearTimeout(state.finaleAutoExitTimer);
      if (ytFinaleReady && ytFinalePlayer && ytFinalePlayer.pauseVideo) {
        try { ytFinalePlayer.pauseVideo(); } catch {}
      }
    }
    if (p !== "flowing") stopVoiceClip(false);
  }

  function warpToTime(sec) {
    state.musicLeadUnlocked = true;
    state.t = clamp(sec, 0, TOTAL_DURATION);
    state.lastLockedBeatId = "";
    state.lastDiaryPageKey = "";
    state.lastDialogueHtmlKey = "";
    state.windSoundMask = 0;
    state.windSettledSoundFired = sec >= OPENING_WIND.settleAt;
    state.singlePageTurn = null;
    state.outroBlackAlpha = 0;
    if (els.outroCurtain) els.outroCurtain.style.opacity = "0";
    stopVoiceClip(false);
    if (state.phase !== "flowing") setPhase("flowing");
    syncBgmTrack(true);
  }

  function setDiaryTypingMode(mode) {
    state.diaryTypingMode = mode === "instant" ? "instant" : "typewriter";
    state.lastDialogueHtmlKey = "";
    syncDiaryButtonsText();
    window.dispatchEvent(new CustomEvent("ayame:diary-mode-change", { detail: { typing: state.diaryTypingMode } }));
  }

  function startPlaybackFromZero() {
    ensureAssetsLoaded();
    hydrateWindLeafThumbnails();
    ensureAudio();
    state.t = 0;
    state.hold = false;
    state.lastTickDate = "";
    state.lastLockedBeatId = "";
    state.lastDiaryPageKey = "";
    state.lastDialogueHtmlKey = "";
    state.windSoundMask = 0;
    state.windSettledSoundFired = false;
    state.singlePageTurn = null;
    state.act2Slammed = false;
    state.act3Slammed = false;
    state.outroBlackAlpha = 0;
    if (els.outroCurtain) els.outroCurtain.style.opacity = "0";
    stopVoiceClip(false);
    setPhase("flowing");
    startOpeningSongSync();
  }

  function openIntroOverlay(autoPlay) {
    ensureAssetsLoaded();
    hydrateWindLeafThumbnails();
    state.overlayActive = true;
    overlay.classList.remove("is-dissolving", "is-cinema-mv", "is-music-dark-lead");
    overlay.hidden = false;
    document.body.classList.add("ay-intro-active");
    applyStaticUiTexts();
    resize();
    ensureYouTubeApi(true);

    state.lastTs = performance.now();
    if (!state.rafId) {
      state.rafId = requestAnimationFrame(loop);
    }

    if (autoPlay) {
      startPlaybackFromZero();
    } else {
      stopAllMedia();
      setPhase("cover");
    }
  }

  function completeAndEnterZone() {
    try {
      localStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {}
    stopAllMedia();
    overlay.classList.add("is-dissolving");
    document.body.classList.remove("ay-intro-active");
    setTimeout(() => {
      state.overlayActive = false;
      overlay.hidden = true;
      overlay.classList.remove("is-dissolving", "is-cinema-mv", "is-music-dark-lead");
      if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
    }, 780);
  }

  overlay.querySelectorAll("[data-ay-lang]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("data-ay-lang");
      if (!next || !UI_I18N[next]) return;
      langOverride = next;
      try {
        localStorage.setItem("holodocchi.talent.lang", next);
      } catch {}
      const mainLangBtn = document.querySelector('.tz-lang-btn[data-lang="' + next + '"]');
      if (mainLangBtn) {
        try { mainLangBtn.click(); } catch {}
      }
      applyStaticUiTexts();
    });
  });

  if (els.diaryTypingBtn) {
    els.diaryTypingBtn.addEventListener("click", () => {
      setDiaryTypingMode(state.diaryTypingMode === "instant" ? "typewriter" : "instant");
    });
  }

  els.enterBtn.addEventListener("click", () => {
    try { localStorage.setItem(INTRO_SEEN_KEY, "1"); } catch {}
    startPlaybackFromZero();
  });

  els.skipCoverBtn.addEventListener("click", completeAndEnterZone);
  els.nextZoneTopBtn.addEventListener("click", completeAndEnterZone);
  if (els.enterZoneDockBtn) els.enterZoneDockBtn.addEventListener("click", completeAndEnterZone);

  els.restartBtn.addEventListener("click", () => {
    startPlaybackFromZero();
  });

  els.flowBtn.addEventListener("click", () => {
    ensureAudio();
    state.hold = !state.hold;
    if (state.hold) {
      stopVoiceClip(false);
      if (ytBgmReady && ytBgmPlayer) {
        try { ytBgmPlayer.pauseVideo(); } catch {}
      }
      if (ytBgm2Ready && ytBgm2Player) {
        try { ytBgm2Player.pauseVideo(); } catch {}
      }
    } else {
      syncBgmTrack(true);
    }
  });

  els.soundBtn.addEventListener("click", () => {
    ensureAudio();
    state.muted = !state.muted;
    els.soundBtn.textContent = state.muted ? ui("btnSoundOff") : ui("btnSoundOn");
    els.soundBtn.classList.toggle("active-hold", state.muted);
    if (ytBgmReady && ytBgmPlayer) {
      try {
        if (state.muted) ytBgmPlayer.mute();
        else ytBgmPlayer.unMute();
      } catch {}
    }
    if (ytBgm2Ready && ytBgm2Player) {
      try {
        if (state.muted) ytBgm2Player.mute();
        else ytBgm2Player.unMute();
      } catch {}
    }
    const deck = getActiveVoiceDeck();
    if (deck && deck.ready && deck.player && state.activeClipBeatId) {
      const curBeat = findBeat(state.t);
      const effClip = getEffectiveClip(curBeat);
      try {
        if (shouldMuteClipAudio(effClip)) deck.player.mute();
        else deck.player.unMute();
      } catch {}
    }
    if (ytFinaleReady && ytFinalePlayer) {
      try {
        if (state.muted || IS_MOBILE_SINGLE_AUDIO) ytFinalePlayer.mute();
        else ytFinalePlayer.unMute();
      } catch {}
    }
  });

  overlay.addEventListener("wheel", (e) => {
    if (!state.overlayActive) return;
    if (state.phase === "flowing") {
      e.preventDefault();
      ensureAudio();
      state.musicLeadUnlocked = true;
      const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * 0.012;
      state.t = clamp(state.t + delta, 0, TOTAL_DURATION);
    } else if (state.phase === "ended") {
      e.preventDefault();
      const minY = getCreditsMinScrollY();
      const maxY = H * 0.62;
      state.creditsScrollY = clamp(state.creditsScrollY - e.deltaY * 0.85, minY, maxY);
      state.creditsUserHoldUntil = performance.now() + 1800;
      applyCreditsTransform();
    }
  }, { passive: false });

  if (els.creditsViewport) {
    els.creditsViewport.addEventListener("pointerdown", (e) => {
      if (state.phase !== "ended") return;
      if (e.target.closest("button")) return;
      state.creditsDrag = { startY: e.clientY, baseScroll: state.creditsScrollY };
      try { els.creditsViewport.setPointerCapture(e.pointerId); } catch {}
    });
    els.creditsViewport.addEventListener("pointermove", (e) => {
      if (!state.creditsDrag || state.phase !== "ended") return;
      const dy = e.clientY - state.creditsDrag.startY;
      state.creditsScrollY = clamp(state.creditsDrag.baseScroll + dy, getCreditsMinScrollY(), H * 0.62);
      state.creditsUserHoldUntil = performance.now() + 1800;
      applyCreditsTransform();
    });
    els.creditsViewport.addEventListener("pointerup", () => { state.creditsDrag = null; });
    els.creditsViewport.addEventListener("pointercancel", () => { state.creditsDrag = null; });
  }

  if (els.creditsPauseBtn) {
    els.creditsPauseBtn.addEventListener("click", () => {
      state.creditsPaused = !state.creditsPaused;
      els.creditsPauseBtn.textContent = state.creditsPaused ? ui("btnResumeScroll") : ui("btnPauseScroll");
      els.creditsPauseBtn.classList.toggle("active-hold", state.creditsPaused);
    });
  }

  window.addEventListener("pointermove", (e) => {
    if (!state.overlayActive) return;
    state.pointerX = (e.clientX / Math.max(1, W)) * 2 - 1;
    state.pointerY = (e.clientY / Math.max(1, H)) * 2 - 1;
    if (state.drag && state.phase === "flowing") {
      const dx = e.clientX - state.drag.startX;
      state.t = clamp(state.drag.baseT - dx * 0.036, 0, TOTAL_DURATION);
    }
  });

  els.canvas.addEventListener("pointerdown", (e) => {
    if (state.phase !== "flowing") return;
    ensureAudio();
    state.musicLeadUnlocked = true;
    state.drag = { startX: e.clientX, baseT: state.t };
    els.canvas.setPointerCapture(e.pointerId);
  });

  els.canvas.addEventListener("pointerup", () => {
    if (state.drag) {
      state.drag = null;
      syncBgmTrack(true);
    }
  });

  els.canvas.addEventListener("pointercancel", () => { state.drag = null; });

  window.addEventListener("keydown", (e) => {
    if (!state.overlayActive) return;
    if (e.code === "Escape") {
      e.preventDefault();
      completeAndEnterZone();
      return;
    }
    if (state.phase === "flowing") {
      if (e.code === "Space") {
        e.preventDefault();
        els.flowBtn.click();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        const cur = findBeat(state.t);
        const idx = BEATS.indexOf(cur);
        if (idx < BEATS.length - 1) {
          const nb = BEATS[idx + 1];
          warpToTime((nb.mode === "picture_diary" ? nb.tStart : nb.tLock) + 0.02);
        } else {
          setPhase("ended");
        }
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        const cur = findBeat(state.t);
        const idx = BEATS.indexOf(cur);
        if (state.t - cur.tStart > 2.2 || idx <= 0) {
          warpToTime(cur.tStart + 0.02);
        } else {
          const pb = BEATS[idx - 1];
          warpToTime((pb.mode === "picture_diary" ? pb.tStart : pb.tLock) + 0.02);
        }
      }
    } else if (state.phase === "ended" && e.code === "Space") {
      e.preventDefault();
      if (els.creditsPauseBtn) els.creditsPauseBtn.click();
    }
  });

  function loop(now) {
    if (!state.overlayActive) {
      state.rafId = 0;
      return;
    }
    const dt = state.lastTs ? Math.min(0.05, (now - state.lastTs) / 1000) : 0.016;
    if (!state.hold) state.sakuraClock += dt;
    state.smoothPX += (state.pointerX - state.smoothPX) * 0.07;
    state.smoothPY += (state.pointerY - state.smoothPY) * 0.07;

    if (state.phase === "flowing" && !state.hold && !state.drag) {
      if (!state.musicLeadUnlocked) {
        if (now - state.playClickedAt > 1800) {
          state.musicLeadUnlocked = true;
        } else if (ytBgmReady && ytBgmPlayer && ytBgmPlayer.getPlayerState) {
          try {
            if (ytBgmPlayer.getPlayerState() === 1) state.musicLeadUnlocked = true;
          } catch {}
        }
      }

      if (!state.musicLeadUnlocked && state.t >= 0.08) {
        state.t = 0.08;
      } else {
        let synced = false;
        const curBeat = findBeat(state.t);
        const effClip = getEffectiveClip(curBeat);
        const deck = getActiveVoiceDeck();
        const baseStartT = curBeat.mode === "picture_diary" ? curBeat.tStart : curBeat.tLock;

        if (state.activeClipBeatId && effClip && curBeat.id === state.activeClipBeatId && deck && deck.ready && deck.player && state.t >= baseStartT) {
          const clipDur = effClip.end - effClip.start;
          try {
            const vState = deck.player.getPlayerState ? deck.player.getPlayerState() : -1;
            if ((vState === 3 || vState === -1) && now - state.clipTriggeredAt < 2200) {
              synced = true;
            } else if (vState === 1 && deck.player.getCurrentTime) {
              const ytPos = deck.player.getCurrentTime();
              if (ytPos >= effClip.start - 0.8 && ytPos <= effClip.end + 1.5) {
                const targetT = baseStartT + Math.max(0, ytPos - effClip.start);
                if (targetT <= baseStartT + clipDur + 0.25) {
                  const diff = targetT - state.t;
                  if (Math.abs(diff) > 0.65) state.t = targetT;
                  else state.t += dt + diff * 0.22;
                  synced = true;
                }
              }
            }
          } catch {}
        }

        if (!synced) state.t += dt;
        if (state.t >= TOTAL_DURATION) {
          state.t = TOTAL_DURATION;
          setPhase("ended");
        }
      }
    } else if (state.phase === "ended") {
      if (!state.creditsPaused && !state.creditsDrag && now >= state.creditsUserHoldUntil) {
        const minY = getCreditsMinScrollY();
        if (state.creditsScrollY > minY) {
          state.creditsScrollY = Math.max(minY, state.creditsScrollY - dt * 42);
          applyCreditsTransform();
        }
      }
    }
    state.lastTs = now;

    if (state.phase === "cover") {
      renderCoverCanvas(now / 1000);
    } else if (state.phase === "ended") {
      updateUI(evaluateTimeline(TOTAL_DURATION));
      renderCreditsBackdropCanvas(now / 1000);
    } else {
      const info = evaluateTimeline(state.t);
      updateUI(info);
      renderScene(info);
      renderBookFlipCanvas(info, now);
    }

    updateVoiceClipEnvelope(dt, now);
    updateBgmAndFinaleAudio(dt);

    if (state.flashAlpha > 0.004) {
      ctx.save();
      ctx.globalAlpha = state.flashAlpha;
      ctx.fillStyle = state.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      state.flashAlpha *= 0.85;
    } else {
      state.flashAlpha = 0;
    }

    state.rafId = requestAnimationFrame(loop);
  }

  function checkInitialEntry() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("skip_intro") === "1") return;
    if (params.get("intro") === "1") {
      openIntroOverlay(false);
      return;
    }
    if (params.has("tab") || params.has("game") || params.has("q") || params.has("sub")) {
      return;
    }
    let seen = false;
    try {
      seen = localStorage.getItem(INTRO_SEEN_KEY) === "1";
    } catch {}
    if (!seen) {
      openIntroOverlay(false);
    }
  }

  function jumpToDebutPage() {
    if (!state.overlayActive) openIntroOverlay(false);
    ensureAudio();
    ensureYouTubeApi(true);
    state.hold = false;
    warpToTime(OPENING_WIND.settleAt + 0.05);
  }

  function jumpToWindRewind() {
    if (!state.overlayActive) openIntroOverlay(false);
    ensureAudio();
    ensureYouTubeApi(true);
    state.hold = false;
    warpToTime(OPENING_WIND.chromeAppearAt);
  }

  function jumpToBeatId(beatId) {
    const target = BEATS.find((b) => b.id === beatId);
    if (!target) return;
    if (!state.overlayActive) openIntroOverlay(false);
    ensureAudio();
    ensureYouTubeApi(true);
    state.hold = false;
    if (beatId === "b1") {
      startPlaybackFromZero();
    } else {
      const targetT = target.mode === "picture_diary" ? (target.tStart + 0.04) : (target.tLock + 0.04);
      warpToTime(targetT);
      if (getEffectiveClip(target)) {
        triggerVoiceClipForBeat(target);
      }
    }
  }

  function jumpToFinaleCredits() {
    if (!state.overlayActive) openIntroOverlay(false);
    ensureAudio();
    state.hold = false;
    state.t = TOTAL_DURATION;
    setPhase("ended");
  }

  const publicApi = {
    replay: () => openIntroOverlay(true),
    openGate: () => openIntroOverlay(false),
    enterZone: completeAndEnterZone,
    warpToTime,
    jumpToBeatId,
    jumpToDebutPage,
    jumpToWindRewind,
    jumpToFinaleCredits,
    setDiaryTypingMode,
    getDiaryModes: () => ({ typing: state.diaryTypingMode }),
    resetFirstVisit: () => {
      try { localStorage.removeItem(INTRO_SEEN_KEY); } catch {}
      openIntroOverlay(false);
    }
  };

  window.AyameChronicleIntro = publicApi;
  if (!window.RobocoChronicleIntro) {
    window.RobocoChronicleIntro = publicApi;
  }

  checkInitialEntry();
})();
