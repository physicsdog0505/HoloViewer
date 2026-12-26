(() => {
  "use strict";

  const INTRO_SEEN_KEY = "holodocchi.roboco.intro_seen.v1";
  const DAY_MS = 86400000;
  // Mobile browsers (iOS Safari / Android Chrome) only allow 1 unmuted video stream at a time.
  // On mobile, keep Roboco livestream clips muted inline (playing video + synced subtitles) so BGM never interrupts or fights for audio focus.
  const IS_MOBILE_SINGLE_AUDIO = (() => {
    try {
      const ua = navigator.userAgent || "";
      if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)) return true;
      if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return true;
    } catch {}
    return false;
  })();

  function parseDay(str) {
    return Math.round(Date.parse(str.replace(/\./g, "-") + "T00:00:00Z") / DAY_MS);
  }

  function formatDay(days) {
    return new Date(Math.round(days) * DAY_MS).toISOString().slice(0, 10).replace(/-/g, ".");
  }

  const ORIGIN_DAY = parseDay("2018.03.09");
  const END_DAY = parseDay("2026.12.19");
  const TOTAL_DAYS = Math.max(1, END_DAY - ORIGIN_DAY);

  // glory days (h514IzBDefM): 165.00 BPM, Bar 1 at 0.32s, massive kick drum drop at 12.020s
  const OPENING_SYNC = {
    vid: "h514IzBDefM",
    ytStart: 0.28,
    ytDrumDrop: 12.005,
    rewindEnd: 8.77,
    blackoutStart: 10.23,
    beamStreak: 11.58,
    lockAt: 11.725,
    dwell: 4.36
  };

  // Official animated Music Video for 『微熱』(slight fever) — 130s full 16:9 MV
  const FINALE_MV = {
    vid: "uUckK82qZkM",
    start: 0.0
  };

  const MEDIA = {
    wall_src: "/assets/talent/roboco/chronicle/wall.webp",
    cols: 41,
    tile_w: 36,
    tile_h: 20,
    heroes: [
      ["9StzQ_2Jt6w", "2018-03-23", "⚡5 【全身雑談】 ロボ子、ついに立ってしゃべる", "/assets/talent/roboco/chronicle/h00.webp"],
      ["gGliH-d4D44", "2018-05-07", "⚡20【全身雑談】ボクと一緒にお花見しませんか？ふふっ【2万人記念枠】", "/assets/talent/roboco/chronicle/h01.webp"],
      ["c_8YPZe_0wE", "2019-06-02", "【3D全身配信】10万人記念に沢山撃ちこむ!!!!!!🎾【ホロライブ/ロボ子さん】", "/assets/talent/roboco/chronicle/h02.webp"],
      ["YniuHEH1S5c", "2019-06-17", "#1【Cooking Simulator】寝起きでもまっかせなさーーーい！！！天才コックは遅れて参上！！【ホロライブ/ロボ子さん】", "/assets/talent/roboco/chronicle/h03.webp"],
      ["i35Bvbais-8", "2020-01-31", "Minecraft #60｜資源鯖更新✨寝起きのダイヤほり！！！！【ホロライブ/ロボ子さん】", "/assets/talent/roboco/chronicle/h04.webp"],
      ["Y5G0p-lrDlM", "2020-04-21", "【APEX】寝起きのAPEX💤ダメージがほしい！！！【ホロライブ/ロボ子さん】", "/assets/talent/roboco/chronicle/h05.webp"],
      ["Eck6xeVUp78", "2020-08-22", "【3D全身配信】３０万人記念！アイドルライブ【ホロライブ/ロボ子さん】", "/assets/talent/roboco/chronicle/h06.webp"],
      ["QA8KoMko9u8", "2021-03-20", "【３D全身】３周年記念🎉泣いて笑って…バラードオンリーライブ-Robot Memory-【ホロライブ/ロボ子さん】", "/assets/talent/roboco/chronicle/h07.webp"],
      ["Lw3sBpkC3Rw", "2022-03-04", "【＃ロボ子4周年記念LIVE 】４周年３D IDOL LIVE🎉cuteにcoolに楽しんでIKZ🎉 【3D LIVE】", "/assets/talent/roboco/chronicle/h08.webp"],
      ["2ISrlJUE08A", "2023-05-23", "【全身３D/ #ロボ子爆誕2023】Glory Days 💎今年で７才になったよ！大人可愛い新衣装でアイドルIKZ✨【ロボ子さん /ホロライブ】", "/assets/talent/roboco/chronicle/h09.webp"],
      ["Ju5HSXJcN-0", "2024-04-12", "【㊗歌枠】100万人ありがとうううの追いお祝いしよお！！最近のお話やお歌Rdy✨　＃shorts 【ホロライブ/ロボ子さん】", "/assets/talent/roboco/chronicle/h10.webp"],
      ["jpWarRAWZYI", "2024-04-13", "【振り返り】懐かしい姿をお披露目👀100万人の軌跡をふりかえってみる？【ホロライブ / ロボ子さん】", "/assets/talent/roboco/chronicle/h11.webp"],
      ["BA-YWCSgkQo", "2025-05-23", "【３DLIVE】新衣装初お披露目❤本日限定開店！はろーぼ飯店へようこそ🐉　【ホロライブ/  #ロボ子爆誕2025】", "/assets/talent/roboco/chronicle/h12.webp"],
      ["_4Auvb80at0", "2025-09-13", "【 縦型/歌枠】NO1.今日からはじまる 定期歌枠 ➡ Midnight RBmelody  🎶 【ホロライブ/ ロボ子さん #ろぼめろでぃ】", "/assets/talent/roboco/chronicle/h13.webp"],
      ["d3jngrVr4zM", "2026-01-16", "【朝活】 寝起きの声が優しいので歌いたい＞＜ご飯ももぐもぐする！！【ホロライブ/ロボ子さん】", "/assets/talent/roboco/chronicle/h14.webp"],
      ["9uv6ihLUXtQ", "2026-08-02", "【3DLIVE】重大告知付き！ 今年は深海で #ロボ子海底3Dライブ  🪸　【ホロライブ/ロボ子さん】", "/assets/talent/roboco/chronicle/h15.webp"],
      ["L3u53Hflr_k", "2026-10-09", "【 初配信 】２Ｄではろ～ぼ～！ロボ子さんです！…8年の時を超えて？    #ホロドリ【ホロライブ/ ロボ子さん 】", "/assets/talent/roboco/chronicle/h16.webp"],
      ["jCy5SoVLZqo", "2026-10-10", "【 120万人耐久】120万人達成で重大告知解禁!??　新アプリを使ってうたっちゃお！！【ホロライブ/ ロボ子さん 】", "/assets/talent/roboco/chronicle/h17.webp"],
      ["N_kV4Ke49js", "2026-05-31", "【 歌枠】NO24.寝起きなのでもぐもぐ雑談してから🎤ろぼめろでぃ～ RBmelody 🎶 【ホロライブ/ ロボ子さん #ろぼめろでぃ】", "/assets/talent/roboco/chronicle/h18.webp"],
      ["_buc53b7gs8", "2026-08-02", "現世アリス  :Robocosan Original Song", "/assets/talent/roboco/chronicle/h19.webp"],
      ["hCU0zK0ghpQ", "2026-05-23", "きゅうくらりん/ロボ子さん cover", "/assets/talent/roboco/chronicle/h20.webp"],
      ["b2gMqYqyBbE", "2024-10-19", "【アニメMV】with∅：Robocosan Original Song", "/assets/talent/roboco/chronicle/h21.webp"],
      ["iz1CAkDctL4", "2023-11-12", "アザミナ：Robocosan Original Song", "/assets/talent/roboco/chronicle/h22.webp"],
      ["h514IzBDefM", "2023-05-23", "glory days：Robocosan Original Song", "/assets/talent/roboco/chronicle/h23.webp"],
      ["K8n-pGOrpzc", "2022-09-04", "リルビ-little bit-：Robocosan Original Song", "/assets/talent/roboco/chronicle/h24.webp"],
      ["5A_RqpENxvg", "2021-09-24", "コトノハ：Robocosan Original Song", "/assets/talent/roboco/chronicle/h25.webp"],
      ["UXuMSLOUhgs", "2019-04-28", "FICTION ：Robocosan Original Song", "/assets/talent/roboco/chronicle/h26.webp"],
      ["Klsca1OcwH8", "2018-11-10", "【ロボ子さん】メルティランドナイトメア【オリジナルMV】", "/assets/talent/roboco/chronicle/h27.webp"],
      ["e_EqIA6ZWqs", "2018-05-03", "【歌ってみた】ロボ子、あっかんべーだ　歌ってみた。【オリジナルPV 】", "/assets/talent/roboco/chronicle/h28.webp"],
      ["jVlnoaqlC8o", "2025-06-13", "【 Chil🌃】寝起きの夜行性なので深夜のチルチルソングを・・・・・【ホロライブ/ ロボ子さん】", "/assets/talent/roboco/chronicle/h29.webp"],
      ["W2ynaIXlGb8", "2022-05-02", "【オフコラボ】空腹のシャチが釣れた！🎣作って食べるLet’ｓチヂミパーティ🎉【ホロライブ/ #クローボー 🍀】", "/assets/talent/roboco/chronicle/h30.webp"],
      ["Q4CnanSxtLY", "2025-11-02", "【 縦型/歌枠】NO８.💜 ごりごりに 低音強化 定期歌枠 ➡ Midnight RBmelody  🎶 【ホロライブ/ ロボ子さん #ろぼめろでぃ】", "/assets/talent/roboco/chronicle/h31.webp"],
      ["7v-5bEx1oNM", "2023-02-18", "【歌】総額OOO万円！NEW機材で音質が一気に変わった歌枠🎙【 #ロボ子生放送 /ホロライブ】", "/assets/talent/roboco/chronicle/h32.webp"]
    ]
  };

  const UI_I18N = {
    zh: {
      coverCode: "ROBOCOSAN · 2018.03.09 — 2026.12",
      coverTitle: "三千二百十四日。",
      coverLead: "歡迎來到蘿蔔子推し專區。在展開 1,613 場直播典藏之前，邀請你伴隨《glory days》與九段真實直播原音，走過零期生跨越八年半的星海軌跡——並於終章《微熱》MV 與大事紀要後進入專區。",
      btnPlayIntro: "▶ 播放八年軌跡序幕",
      btnSkipCover: "略過開場，直接進入專區 →",
      topIdent: "ROBOCOSAN // 2018 — 2026",
      btnFlowing: "巡航中",
      btnHolding: "已暫停",
      btnSoundOn: "音響 ON",
      btnSoundOff: "音響 OFF",
      btnNextZoneTop: "進入蘿蔔子專區 →",
      btnNextZoneTopShort: "進入專區 →",
      lblSubscribers: "SUBSCRIBERS",
      lblArchive: "ARCHIVE",
      lblDay: "DAY",
      lblTMinus: "T-MINUS",
      originSub: "GENERATION 0  ·  DAY 0000",
      originTitleHtml: '<span class="rc-nw">零期生　／　</span><span class="rc-nw">ロボ子さん、始動。</span>',
      liveVoicePrefix: "實況原音 · ",
      liveRemainTpl: "原音 {s}s",
      spatialHint: "滾輪或左右拖曳可自由穿梭年份座標 · 點擊下方菱形跳轉關鍵時刻",
      wall1611: "三千二百十四日・全部真實直播記憶",
      wall1M: "六年軌跡・從單幅記憶拉遠至一千六百場星海",
      wall8Y: "八年半後・第一次 Live2D 初配信",
      creditsKicker: "▷ HOLOLIVE GENERATION 0 // CHRONICLE ROLL",
      creditsTitle: "三千二百十四日。",
      creditsSubtitle: "ロボ子さん 活動大事紀要（2018 — 2026）",
      creditsSongPill: "♪ 片尾曲 ── 《微熱 (slight fever)》 ロボ子さん",
      castRoleVoice: "VOICE & PERFORMANCE",
      castNameVoice: "ロボ子さん（蘿蔔子 / Robocosan）",
      castRoleSong: "ENDING THEME MV",
      castNameSong: "《微熱》 歌唱：ロボ子さん ／ 作詞・作曲・編曲：今野耕輔",
      castRoleRecord: "CHRONICLE RECORD",
      castNameRecord: "3,214 DAYS · 1,613+ STREAMS · 1,200,000+ SUBSCRIBERS",
      castRoleDedicate: "DEDICATED TO",
      castNameDedicate: "致每一位陪伴至今的「電池君（ろぼさー）」",
      codaTitle: "再一次，初次見面。",
      codaSub: "AND THE STREAM GOES ON...",
      codaEnterBtn: "進入蘿蔔子推し專區 →",
      dockNowPlaying: "♪ 正在播放：ロボ子さん《微熱 (slight fever)》Official MV",
      dockAutoHint: "（MV 播畢後將自動進入專區）",
      btnPauseScroll: "暫停滾動",
      btnResumeScroll: "繼續滾動",
      btnReplay: "重新播放",
      btnEnterZoneDock: "進入蘿蔔子專區 →"
    },
    ja: {
      coverCode: "ROBOCOSAN · 2018.03.09 — 2026.12",
      coverTitle: "三千二百十四日。",
      coverLead: "ロボ子さん推し専区へようこそ。1,613本の配信アーカイブを開く前に、『glory days』と9つの生配信肉声クリップで辿る8年半の軌跡をご覧ください。エンディング『微熱』MVのあと自動的に専区へ移動します。",
      btnPlayIntro: "▶ 8年の軌跡プロローグを再生",
      btnSkipCover: "スキップして専区へ入る →",
      topIdent: "ROBOCOSAN // 2018 — 2026",
      btnFlowing: "再生中",
      btnHolding: "一時停止",
      btnSoundOn: "音声 ON",
      btnSoundOff: "音声 OFF",
      btnNextZoneTop: "ロボ子さん専区へ →",
      btnNextZoneTopShort: "専区へ →",
      lblSubscribers: "登録者数",
      lblArchive: "配信記録",
      lblDay: "DAY",
      lblTMinus: "T-MINUS",
      originSub: "GENERATION 0  ·  DAY 0000",
      originTitleHtml: '<span class="rc-nw">ホロライブ0期生　／　</span><span class="rc-nw">ロボ子さん、始動。</span>',
      liveVoicePrefix: "生配信原音 · ",
      liveRemainTpl: "残り {s}s",
      spatialHint: "ホイールや左右ドラッグで時間を移動 · ダイヤ印クリックで各節目へジャンプ",
      wall1611: "三千二百十四日・全配信アーカイブの記憶",
      wall1M: "6年の軌跡・1,600本の星海から100万人達成へ",
      wall8Y: "8年半越し・初めての Live2D 初配信",
      creditsKicker: "▷ HOLOLIVE GENERATION 0 // CHRONICLE ROLL",
      creditsTitle: "三千二百十四日。",
      creditsSubtitle: "ロボ子さん 活動年表（2018 — 2026）",
      creditsSongPill: "♪ エンディングテーマ ── 『微熱 (slight fever)』 ロボ子さん",
      castRoleVoice: "VOICE & PERFORMANCE",
      castNameVoice: "ロボ子さん (Robocosan)",
      castRoleSong: "ENDING THEME MV",
      castNameSong: "『微熱』 歌唱：ロボ子さん ／ 作詞・作曲・編曲：今野耕輔",
      castRoleRecord: "CHRONICLE RECORD",
      castNameRecord: "3,214 DAYS · 1,613+ STREAMS · 1,200,000+ SUBSCRIBERS",
      castRoleDedicate: "DEDICATED TO",
      castNameDedicate: "すべての「ろぼさー」のみんなへ",
      codaTitle: "もう一度、はじめまして。",
      codaSub: "AND THE STREAM GOES ON...",
      codaEnterBtn: "ロボ子さん推し専区へ入る →",
      dockNowPlaying: "♪ 再生中：ロボ子さん『微熱 (slight fever)』Official MV",
      dockAutoHint: "（MV終了後に自動で専区へ移動します）",
      btnPauseScroll: "スクロール停止",
      btnResumeScroll: "スクロール再開",
      btnReplay: "最初から再生",
      btnEnterZoneDock: "ロボ子さん専区へ →"
    },
    en: {
      coverCode: "ROBOCOSAN · 2018.03.09 — 2026.12",
      coverTitle: "3,214 Days.",
      coverLead: "Welcome to the Robocosan Oshi Archive. Before exploring all 1,613+ streams, journey through 8.5 years of Gen-0 memories set to “glory days”, 9 real livestream voice moments, and the “slight fever” Official MV finale.",
      btnPlayIntro: "▶ Play 8-Year Chronicle",
      btnSkipCover: "Skip Intro to Archive →",
      topIdent: "ROBOCOSAN // 2018 — 2026",
      btnFlowing: "Playing",
      btnHolding: "Paused",
      btnSoundOn: "Sound ON",
      btnSoundOff: "Sound OFF",
      btnNextZoneTop: "Enter Robocosan Zone →",
      btnNextZoneTopShort: "Archive →",
      lblSubscribers: "SUBSCRIBERS",
      lblArchive: "ARCHIVE",
      lblDay: "DAY",
      lblTMinus: "T-MINUS",
      originSub: "GENERATION 0  ·  DAY 0000",
      originTitleHtml: '<span class="rc-nw">GENERATION 0  /  </span><span class="rc-nw">ROBOCOSAN, LAUNCH.</span>',
      liveVoicePrefix: "LIVE VOICE · ",
      liveRemainTpl: "CLIP {s}s",
      spatialHint: "Scroll or drag horizontally to scrub through time · Click diamonds to jump",
      wall1611: "3,214 Days · Every Real Livestream Memory",
      wall1M: "Six Years · Pulling Back Across 1,600+ Streams to 1,000,000",
      wall8Y: "8.5 Years Later · Her First-Ever Live2D Debut",
      creditsKicker: "▷ HOLOLIVE GENERATION 0 // CHRONICLE ROLL",
      creditsTitle: "3,214 Days.",
      creditsSubtitle: "Robocosan Activity Chronicle (2018 — 2026)",
      creditsSongPill: "♪ Ending Theme — “slight fever (微熱)” by Robocosan",
      castRoleVoice: "VOICE & PERFORMANCE",
      castNameVoice: "Robocosan (ロボ子さん)",
      castRoleSong: "ENDING THEME MV",
      castNameSong: "“slight fever (微熱)” — Vocals: Robocosan / Music & Lyrics: Kosuke Konno",
      castRoleRecord: "CHRONICLE RECORD",
      castNameRecord: "3,214 DAYS · 1,613+ STREAMS · 1,200,000+ SUBSCRIBERS",
      castRoleDedicate: "DEDICATED TO",
      castNameDedicate: "Every “Robosa” cheering across the years",
      codaTitle: "Nice to Meet You, Once Again.",
      codaSub: "AND THE STREAM GOES ON...",
      codaEnterBtn: "Enter Robocosan Archive →",
      dockNowPlaying: "♪ Playing: Robocosan “slight fever (微熱)” Official MV",
      dockAutoHint: "(Enters archive automatically after MV)",
      btnPauseScroll: "Pause Scroll",
      btnResumeScroll: "Resume Scroll",
      btnReplay: "Replay Intro",
      btnEnterZoneDock: "Enter Archive →"
    }
  };

  const FINAL_CLUNK_STEPS = [
    { at: 8.77, date: "2018.03.15", hero: 3 },
    { at: 9.13, date: "2018.03.13", hero: 2 },
    { at: 9.50, date: "2018.03.11", hero: 1 },
    { at: 9.86, date: "2018.03.10", hero: 0 },
    { at: OPENING_SYNC.lockAt, date: "2018.03.09", hero: 0 }
  ];

  const RAW_BEATS = [
    {
      id: "b1",
      runDur: OPENING_SYNC.lockAt,
      dwell: OPENING_SYNC.dwell,
      era: "ORIGIN // GEN-0",
      fromDate: "2026.12.19",
      lockDate: "2018.03.09",
      fromSubs: 1200000,
      lockSubs: 0,
      fromVod: 1613,
      lockVod: 0,
      hero: 0,
      mode: "countdown",
      eyebrow: "",
      gold: false,
      i18n: {
        zh: { pin: "2018.03.09 出道始動", title: "", desc: "" },
        ja: { pin: "2018.03.09 活動始動", title: "", desc: "" },
        en: { pin: "2018.03.09 Debut Launch", title: "", desc: "" }
      },
      clip: null
    },
    {
      id: "b2",
      runDur: 2.2,
      dwell: 4.0,
      era: "2018 // FIRST STAND",
      fromDate: "2018.03.09",
      lockDate: "2018.03.23",
      fromSubs: 0,
      lockSubs: 5000,
      fromVod: 0,
      lockVod: 1,
      hero: 0,
      mode: "wall_intro_dive",
      eyebrow: "2018.03.23 · STREAM #0001",
      gold: false,
      i18n: {
        zh: {
          pin: "2018.03.23 初次站立",
          title: "第一次站起身，隔著螢幕與世界對話。",
          desc: "從一千六百多場直播星海俯衝定位至第一場紀錄——《ロボ子、ついに立ってしゃべる》。"
        },
        ja: {
          pin: "2018.03.23 初めての立ち雑談",
          title: "初めて立ち上がり、画面越しに世界と語り合った夜。",
          desc: "1,600本を超える配信の星海から最初の記憶『ロボ子、ついに立ってしゃべる』へ。"
        },
        en: {
          pin: "2018.03.23 Standing Up to Speak",
          title: "Standing up for the very first time to greet the world.",
          desc: "Diving across 1,600+ archived streams straight to Stream #1: “Roboco Finally Stands and Talks.”"
        }
      },
      clip: null
    },
    {
      id: "b3",
      runDur: 1.8,
      dwell: 18.6,
      era: "2018 // 20,000 SAKURA",
      fromDate: "2018.03.23",
      lockDate: "2018.05.07",
      fromSubs: 5000,
      lockSubs: 20000,
      fromVod: 1,
      lockVod: 12,
      hero: 1,
      mode: "gallery_gaze",
      eyebrow: "2018.05.07 · 20,000 SUBSCRIBERS",
      gold: false,
      i18n: {
        zh: {
          pin: "2018.05.07 兩萬人賞花 [原音]",
          title: "兩萬人的春夜賞花邀約。",
          desc: "伴隨全身 3D 賞花包廂與早期翻唱 PV，向最初的兩萬名觀眾溫柔道謝。"
        },
        ja: {
          pin: "2018.05.07 2万人お花見放送 [原音]",
          title: "2万人の春夜、桜を眺めながらの感謝配信。",
          desc: "全身3Dのお花見ステージで、最初に見つけてくれた2万人のリスナーへ感謝を伝えた夜。"
        },
        en: {
          pin: "2018.05.07 20K Sakura Night [Voice]",
          title: "A spring cherry-blossom night for 20,000 subscribers.",
          desc: "Thanking her earliest 20,000 viewers beneath glowing 3D cherry blossoms."
        }
      },
      clip: {
        vid: "gGliH-d4D44",
        start: 54.4,
        end: 72.0,
        lines: {
          zh: [
            [1.6, "「欸，看旁邊，旁邊有櫻花耶！」"],
            [6.6, "「很漂亮對吧，這裡真的超漂亮的！」"],
            [10.6, "「閃閃發光的！晚安，恭喜兩萬訂閱，謝謝大家～！」"]
          ],
          ja: [
            [1.6, "「え、横見て！横に桜があるよ！」"],
            [6.6, "「綺麗でしょ、ここめっちゃ綺麗なんだよ！」"],
            [10.6, "「キラキラしてる！こんばんは、2万人おめでとう、ありがとう～！」"]
          ],
          en: [
            [1.6, "“Hey, look over there—there are cherry blossoms!”"],
            [6.6, "“Isn't it gorgeous? This place is seriously so pretty!”"],
            [10.6, "“It's sparkling! Good evening, congrats on 20,000 subscribers—thank you!”"]
          ]
        }
      }
    },
    {
      id: "b4",
      runDur: 2.3,
      dwell: 3.8,
      era: "2019 // 1ST ORIGINAL MV",
      fromDate: "2018.05.07",
      lockDate: "2019.04.28",
      fromSubs: 20000,
      lockSubs: 75000,
      fromVod: 12,
      lockVod: 68,
      hero: 26,
      mode: "editorial_frame",
      eyebrow: "2019.04.28 · ORIGINAL SONG",
      gold: false,
      i18n: {
        zh: {
          pin: "2019.04.28 首支原創曲 FICTION",
          title: "首支個人原創曲《FICTION》。",
          desc: "冷冽電音與透明感聲線交織，奠定舞台上帥氣與空靈並存的音樂標誌。"
        },
        ja: {
          pin: "2019.04.28 初オリジナル曲『FICTION』",
          title: "初のソロオリジナル曲『FICTION』公開。",
          desc: "エレクトロなサウンドと透明感ある歌声が交差し、クールで儚い音楽性を確立。"
        },
        en: {
          pin: "2019.04.28 1st Original “FICTION”",
          title: "First solo original song: “FICTION”.",
          desc: "Cool electronic beats intertwined with her airy vocals, defining her signature stage sound."
        }
      },
      clip: null
    },
    {
      id: "b5",
      runDur: 1.7,
      dwell: 3.8,
      era: "2019 // 100,000 SILVER",
      fromDate: "2019.04.28",
      lockDate: "2019.06.02",
      fromSubs: 75000,
      lockSubs: 100000,
      fromVod: 68,
      lockVod: 79,
      hero: 2,
      mode: "silver_lock",
      eyebrow: "2019.06.02 · 100,000 SUBSCRIBERS",
      gold: true,
      i18n: {
        zh: {
          pin: "2019.06.02 十萬訂閱銀盾",
          title: "十萬訂閱銀盾突破，全身 3D 揮拍紀念。",
          desc: "跨越第一道六位數里程碑，頻道邁入高密度實況與大型企劃爆發期。"
        },
        ja: {
          pin: "2019.06.02 登録者10万人銀盾突破",
          title: "チャンネル登録者10万人突破、全身3Dで記念配信。",
          desc: "最初の大きな節目を超え、高頻度配信と大型コラボ企画の時代へ。"
        },
        en: {
          pin: "2019.06.02 100K Silver Play Button",
          title: "Surpassing 100,000 subscribers in full 3D.",
          desc: "Crossing her first six-figure milestone and kicking off an era of daily streams."
        }
      },
      clip: null
    },
    {
      id: "b6",
      runDur: 3.2,
      dwell: 16.4,
      era: "2020 // 300,000 3D IDOL LIVE",
      fromDate: "2019.06.02",
      lockDate: "2020.08.22",
      fromSubs: 100000,
      lockSubs: 300000,
      fromVod: 79,
      lockVod: 312,
      hero: 6,
      mode: "vertical_columns_brake",
      eyebrow: "2020.08.22 · 300,000 SUBSCRIBERS",
      gold: true,
      i18n: {
        zh: {
          pin: "2020.08.22 30萬 3D Live [原音]",
          title: "五道反向直播瀑布急煞——首場全身 3D 個人演唱會。",
          desc: "高密度開台推進人氣飆升，站上屬於自己的 30 萬訂閱純歌偶像舞台。"
        },
        ja: {
          pin: "2020.08.22 30万人記念3Dライブ [原音]",
          title: "30万人突破記念——初の全身3Dソロアイドルライブ。",
          desc: "日々の積み重ねが実を結び、念願の3Dソロライブステージで歌声を響かせた。"
        },
        en: {
          pin: "2020.08.22 300K 3D Idol Live [Voice]",
          title: "Five cascading stream columns brake into her first 3D solo idol concert.",
          desc: "Celebrating 300,000 subscribers on her very own full-3D concert stage."
        }
      },
      clip: {
        vid: "Eck6xeVUp78",
        start: 365.6,
        end: 381.0,
        lines: {
          zh: [
            [1.6, "「大家，謝謝你們來看我的 3D 偶像演唱會！」"],
            [9.4, "「『馬上就喝水？』——人家真的很緊張嘛！」"]
          ],
          ja: [
            [1.6, "「みんなー！3Dアイドルライブ見に来てくれてありがとうー！」"],
            [9.4, "「『早速お水？』って——だって緊張してるんだもん！」"]
          ],
          en: [
            [1.6, "“Everyone, thank you so much for coming to my 3D Idol Live!”"],
            [9.4, "“‘Water break already?’ — Hey, I'm super nervous up here!”"]
          ]
        }
      }
    },
    {
      id: "b7",
      runDur: 2.3,
      dwell: 3.8,
      era: "2021 // 613 STREAMS & ROBOT MEMORY",
      fromDate: "2020.08.22",
      lockDate: "2021.03.20",
      fromSubs: 300000,
      lockSubs: 580000,
      fromVod: 312,
      lockVod: 518,
      hero: 7,
      mode: "diagonal_cross_ribbons",
      eyebrow: "2021.03.20 · 3RD ANNIVERSARY",
      gold: false,
      i18n: {
        zh: {
          pin: "2021.03.20 三週年 613 場陪伴",
          title: "兩年狂開 613 場直播，化作三週年抒情夜《Robot Memory》。",
          desc: "2020 至 2021 幾乎夜夜亮燈的陪伴，在三週年凝聚成整晚只唱抒情曲的溫柔舞台。"
        },
        ja: {
          pin: "2021.03.20 3周年『Robot Memory』",
          title: "2年間で613本の配信、3周年バラードライブ『Robot Memory』へ。",
          desc: "ほぼ毎日灯り続けた配信の温もりが、バラード縛りの特別な3周年ステージに結晶。"
        },
        en: {
          pin: "2021.03.20 3rd Anniv. & 613 Streams",
          title: "613 streams in two years, culminating in her 3rd Anniversary ballad night “Robot Memory”.",
          desc: "Nearly nightly companionship distilled into a heartfelt all-ballad 3D concert."
        }
      },
      clip: null
    },
    {
      id: "b8",
      runDur: 2.4,
      dwell: 14.0,
      era: "2022 // COOL STAGE × PON",
      fromDate: "2021.03.20",
      lockDate: "2022.05.02",
      fromSubs: 580000,
      lockSubs: 780000,
      fromVod: 518,
      lockVod: 786,
      hero: 30,
      mode: "counter_horizontal_duality",
      eyebrow: "2022.05.02 · UNSCRIPTED COMEDY",
      gold: false,
      i18n: {
        zh: {
          pin: "2022.05.02 青蔥韭菜 PON [原音]",
          title: "舞台上帥氣全開，下台卻分不清青蔥與韭菜。",
          desc: "四週年《Cute & Cool》與原創曲連發之際，韓式煎餅聯動誕生傳奇的「青蔥韭菜事件」。"
        },
        ja: {
          pin: "2022.05.02 ネギとニラ事件 [原音]",
          title: "ステージでは最高にクール、降りればネギとニラを間違える愛おしさ。",
          desc: "4周年ライブ『Cute & Cool』の裏で生まれた、チヂミ料理オフコラボの伝説的PON名場面。"
        },
        en: {
          pin: "2022.05.02 Green Onion vs. Chives PON [Voice]",
          title: "Effortlessly cool on stage—yet mixing up green onions and chives off stage.",
          desc: "Right alongside her 4th Anniversary “Cute & Cool” era came the legendary pancake off-collab PON."
        }
      },
      clip: {
        vid: "W2ynaIXlGb8",
        start: 1384.2,
        end: 1397.2,
        lines: {
          zh: [
            [2.2, "「剛才有一瞬間，我也以為是韭菜。」"],
            [5.8, "「結果——是蔥啊！！」"]
          ],
          ja: [
            [2.2, "「さっき一瞬ね、ニラかなって思ったの。」"],
            [5.8, "「——ネギだぁぁ！！」"]
          ],
          en: [
            [2.2, "“For a second there, I thought they were garlic chives too...”"],
            [5.8, "“Turns out—IT'S GREEN ONION!!”"]
          ]
        }
      }
    },
    {
      id: "b9",
      runDur: 1.9,
      dwell: 29.2,
      era: "2023 // HAGE-BO BROADCAST PON",
      fromDate: "2022.05.02",
      lockDate: "2023.02.18",
      fromSubs: 780000,
      lockSubs: 890000,
      fromVod: 786,
      lockVod: 933,
      hero: 32,
      mode: "shutter_align",
      eyebrow: "2023.02.18 · LEGENDARY OPENING PON",
      gold: false,
      i18n: {
        zh: {
          pin: "2023.02.18 開台光頭放送事故 [原音]",
          title: "百萬新器材歌回一開場，頭髮卻整組消失了。",
          desc: "OP 剛播畢切進房間，頂著光滑光頭與懸浮貓耳呆萌入鏡，十幾秒後才驚覺大喊「等一下！」慌張切回片頭。"
        },
        ja: {
          pin: "2023.02.18 開幕はげーぼー放送事故 [原音]",
          title: "新機材お披露目歌枠の開幕、髪の毛が丸ごと消えていた伝説の夜。",
          desc: "OP明けにツルツルの頭と浮遊ネコミミで登場し、十数秒ご機嫌に揺れたあと気づいて絶叫・即OPへ逆戻り。"
        },
        en: {
          pin: "2023.02.18 Bald Opening PON [Voice]",
          title: "Opening her new-gear karaoke stream with her entire hair missing.",
          desc: "Sliding in completely bald beneath floating cat ears—vibing happily before realizing in sheer panic."
        }
      },
      clip: {
        vid: "7v-5bEx1oNM",
        start: 126.0,
        end: 154.2,
        lines: {
          zh: [
            [1.5, "（OP 剛播畢切進直播間——毫無察覺的光頭蘿蔔子直接滑入畫面）"],
            [10.0, "（頂著懸浮貓耳與光滑光頭，跟著背景音樂開心晃腦中……）"],
            [21.0, "「等一下……等一下、等一下啦！！」（驚覺禿頭慌張切回 OP）"]
          ],
          ja: [
            [1.5, "（OP明け——何も気づかずツルツル頭のロボ子さんが画面にスライドイン）"],
            [10.0, "（浮いたネコミミと光る頭のまま、BGMに合わせてご機嫌に揺れる……）"],
            [21.0, "「ちょっと待って……ちょっと待って、待ってー！！」（慌ててOPへ逃走）"]
          ],
          en: [
            [1.5, "(Right after the intro—an oblivious, completely bald Robocosan slides into frame)"],
            [10.0, "(Happily swaying to the BGM with floating cat ears and a shiny bald head...)"],
            [21.0, "“Wait a second... WAIT, HOLD ON!!” (Panics and slams the OP back on)"]
          ]
        }
      }
    },
    {
      id: "b10",
      runDur: 1.6,
      dwell: 3.6,
      era: "2023 // GLORY DAYS",
      fromDate: "2023.02.18",
      lockDate: "2023.05.23",
      fromSubs: 890000,
      lockSubs: 930000,
      fromVod: 933,
      lockVod: 981,
      hero: 23,
      mode: "glory_duo",
      eyebrow: "2023.05.23 · ORIGINAL & NEW LOOK",
      gold: false,
      i18n: {
        zh: {
          pin: "2023.05.23 glory days",
          title: "《glory days》——邁向百萬前夕的耀眼姿態。",
          desc: "大人可愛新衣裝與代表原創曲同步公開，六年累積的光芒正推向最高潮。"
        },
        ja: {
          pin: "2023.05.23『glory days』公開",
          title: "『glory days』——100万人目前、もっとも眩しい輝き。",
          desc: "大人可愛い新衣装と代表オリジナル曲を同時公開し、6年間の歩みがクライマックスへ。"
        },
        en: {
          pin: "2023.05.23 “glory days”",
          title: "“glory days” — Shining bright on the eve of one million.",
          desc: "Debuting a chic new outfit alongside her anthemic original song."
        }
      },
      clip: null
    },
    {
      id: "b11",
      runDur: 5.8,
      dwell: 14.0,
      era: "2024 // 1,000,000 GOLD MILESTONE",
      fromDate: "2023.05.23",
      lockDate: "2024.04.12",
      fromSubs: 930000,
      lockSubs: 1000000,
      fromVod: 981,
      lockVod: 1135,
      hero: 10,
      mode: "cosmos_pull_million",
      eyebrow: "2024.04.12 · 1,000,000 SUBSCRIBERS",
      gold: true,
      i18n: {
        zh: {
          pin: "2024.04.12 百萬訂閱達成 [原音]",
          title: "一千六百場星海匯聚——一百萬訂閱金盾達成。",
          desc: "從單幅畫面拉遠俯瞰六年累積的每一格真實直播，鎖定突破百萬訂閱的歷史瞬間。"
        },
        ja: {
          pin: "2024.04.12 登録者100万人達成 [原音]",
          title: "6年間の星海がひとつに——チャンネル登録者100万人達成。",
          desc: "積み重ねたすべての配信タイルが輝き、ろぼさーと共に100万人の金盾を迎えた歴史的瞬間。"
        },
        en: {
          pin: "2024.04.12 1,000,000 Subscribers [Voice]",
          title: "A galaxy of streams converges—1,000,000 subscribers achieved.",
          desc: "Six years of perseverance crowned with YouTube's Golden Play Button alongside her fans."
        }
      },
      clip: {
        vid: "Ju5HSXJcN-0",
        start: 287.2,
        end: 300.2,
        lines: {
          zh: [
            [1.9, "「嗨，我是蘿蔔子！」"],
            [3.8, "「我們突破一百萬訂閱啦！真的非常謝謝大家！」"],
            [8.2, "「能和大家一起見證太好了，真的好開心喔！」"]
          ],
          ja: [
            [1.9, "「どうもー、ロボ子でーす！」"],
            [3.8, "「100万人突破しましたー！本当にみんなありがとうー！」"],
            [8.2, "「みんなと一緒に見届けられてよかった、めっちゃ嬉しい！」"]
          ],
          en: [
            [1.9, "“Hi everyone, I'm Roboco!”"],
            [3.8, "“We just passed 1,000,000 subscribers! Thank you all so, so much!”"],
            [8.2, "“I'm so glad we could witness this moment together—I'm overjoyed!”"]
          ]
        }
      }
    },
    {
      id: "b12",
      runDur: 2.5,
      dwell: 11.0,
      era: "2025 // MIDNIGHT RBMELODY",
      fromDate: "2024.04.12",
      lockDate: "2025.11.02",
      fromSubs: 1000000,
      lockSubs: 1110000,
      fromVod: 1135,
      lockVod: 1412,
      hero: 31,
      mode: "nocturnal_strip",
      eyebrow: "2025.11.02 · MIDNIGHT LOW-VOICE",
      gold: false,
      i18n: {
        zh: {
          pin: "2025.11.02 深夜低音歌回 [原音]",
          title: "深夜定期歌回，令人驚豔的磁性低音。",
          desc: "從動畫 MV《with∅》、飯店 3D Live 到《Midnight RBmelody》，用帥氣低音征服初見觀眾。"
        },
        ja: {
          pin: "2025.11.02 深夜の低音歌枠 [原音]",
          title: "深夜の定例歌枠『Midnight RBmelody』、初見を射抜く艶やかな低音。",
          desc: "アニメMV『with∅』や『はろーぼ飯店』を経て、大人びた低音ボーカルが新たなファンを魅了。"
        },
        en: {
          pin: "2025.11.02 Midnight Low-Voice Karaoke [Voice]",
          title: "Midnight RBmelody—captivating first-time listeners with her velvety low vocals.",
          desc: "From animated MV “with∅” to late-night vertical karaoke sessions showcasing her rich lower register."
        }
      },
      clip: {
        vid: "Q4CnanSxtLY",
        start: 4503.2,
        end: 4513.2,
        lines: {
          zh: [
            [1.9, "「第一次來的觀眾說喜歡我的聲音，太好了，好開心！」"]
          ],
          ja: [
            [1.9, "「初見さんが『声好き』って言ってくれてよかった、嬉しい～！」"]
          ],
          en: [
            [1.9, "“First-time viewers are saying they love my voice—yay, that makes me so happy!”"]
          ]
        }
      }
    },
    {
      id: "b13",
      runDur: 2.1,
      dwell: 43.9,
      era: "2026 // DEEP SEA & JEWEL MEMORY",
      fromDate: "2025.11.02",
      lockDate: "2026.08.02",
      fromSubs: 1110000,
      lockSubs: 1170000,
      fromVod: 1412,
      lockVod: 1548,
      hero: 15,
      mode: "abyssal_reveal",
      eyebrow: "2026.08.02 · 1ST SOLO ALBUM JEWEL MEMORY",
      gold: true,
      i18n: {
        zh: {
          pin: "2026.08.02 首張個人專輯發表 [原音 43s]",
          title: "潛入深海 3D 舞台，完整發表首張個人專輯《Jewel Memory》。",
          desc: "水下舞台與新曲《現世アリス》齊發，親自介紹收錄 10 首曲目與 3 首全新歌曲的第一張個人專輯。"
        },
        ja: {
          pin: "2026.08.02 1stフルアルバム発表 [原音 43s]",
          title: "深海3Dライブにて、待望の1stソロアルバム『Jewel Memory』発表。",
          desc: "新曲3曲を含む全10曲収録——8年間の歌声を宝石箱に詰め込んだ初のフルアルバムを自身の言葉で紹介。"
        },
        en: {
          pin: "2026.08.02 1st Solo Album Reveal [Voice 43s]",
          title: "Beneath a deep-sea 3D stage, unveiling her 1st solo album “Jewel Memory”.",
          desc: "Introducing her long-awaited first album in full—10 tracks including 3 brand-new songs."
        }
      },
      clip: {
        vid: "9uv6ihLUXtQ",
        start: 3383.8,
        end: 3426.72,
        fadeOutSec: 0.62,
        visOutSec: 0.72,
        lines: {
          zh: [
            [1.6, "「好的！就是這樣——我居然要出首張個人專輯啦！！」"],
            [7.7, "「詳細資訊請大家到販售網站確認看看喔！」"],
            [13.4, "「好的，讓大家久等了！終於順利推出第一張專輯，好開心！」"],
            [22.1, "「欸，這張專輯的主視覺是不是超級無敵帥氣的呀？」"],
            [27.3, "「裡面到底收錄了哪些歌呢——總共有 10 首歌，」"],
            [34.0, "「而其中居然有 3 首是全新的歌曲喔！請大家好好期待！」"]
          ],
          ja: [
            [1.6, "「はい！ということで——なんとアルバムが出ちゃいまーす！！」"],
            [7.7, "「詳細は販売サイトの方で確認してみてねー！」"],
            [13.4, "「はい、お待たせしました！無事アルバムが出せて嬉しい！」"],
            [22.1, "「え、めちゃくちゃかっこよくない？キービジュアル！」"],
            [27.3, "「何が入ってるんだろうね、全部で10曲入ってて、」"],
            [34.0, "「そのうちなんと3曲が新曲となっておりまーす！楽しみにしててねー！」"]
          ],
          en: [
            [1.6, "“Alright! So there you have it—I'm finally releasing my first solo album!!”"],
            [7.7, "“Please check out all the details over on the store page!”"],
            [13.4, "“Thank you all for waiting! I'm so happy we could finally make this album happen!”"],
            [22.1, "“Hey, isn't the key visual seriously super cool?!”"],
            [27.3, "“As for what's inside—there are 10 tracks in total,”"],
            [34.0, "“and 3 of them are brand-new songs! Please look forward to it!”"]
          ]
        }
      }
    },
    {
      id: "b14",
      runDur: 2.4,
      dwell: 13.2,
      era: "2026 // 8 YEARS LATER, 2D DEBUT",
      fromDate: "2026.08.02",
      lockDate: "2026.10.09",
      fromSubs: 1170000,
      lockSubs: 1195000,
      fromVod: 1548,
      lockVod: 1579,
      hero: 16,
      mode: "wall_return_dive",
      eyebrow: "2026.10.09 · FIRST LIVE2D DEBUT",
      gold: true,
      i18n: {
        zh: {
          pin: "2026.10.09 八年半後 Live2D 初配信 [原音]",
          title: "跨越八年半，第一次 Live2D「初配信」。",
          desc: "再度拉遠掠過八年半星海，降落於零期生奇蹟般的「新人初配信」之夜。"
        },
        ja: {
          pin: "2026.10.09 8年半越し Live2D 初配信 [原音]",
          title: "8年半の時を越えて、初めての Live2D「新人初配信」。",
          desc: "ずっと3Dで歩んできた0期生が迎えた、奇跡のように愛おしい「初配信」の夜。"
        },
        en: {
          pin: "2026.10.09 Live2D Debut 8.5 Years Later [Voice]",
          title: "Eight and a half years later—her very first Live2D “Debut Stream”.",
          desc: "Soaring across 8.5 years of 3D history to land on Gen 0's miraculous “rookie debut” night."
        }
      },
      clip: {
        vid: "L3u53Hflr_k",
        start: 2282.2,
        end: 2294.4,
        lines: {
          zh: [
            [2.5, "「我是加入零期生的新人，請多多指教！」"]
          ],
          ja: [
            [2.5, "「0期生に入りました新人です、よろしくお願いしまーす！」"]
          ],
          en: [
            [2.5, "“I'm the brand-new rookie joining Gen 0—pleased to meet you!”"]
          ]
        }
      }
    },
    {
      id: "b15",
      runDur: 1.1,
      dwell: 19.6,
      era: "2026 // 1,200,000 & ONWARD",
      fromDate: "2026.10.09",
      lockDate: "2026.10.10",
      fromSubs: 1195000,
      lockSubs: 1200000,
      fromVod: 1579,
      lockVod: 1580,
      hero: 17,
      mode: "finale_lock",
      eyebrow: "2026.10.10 · 1,200,000 SUBSCRIBERS",
      gold: true,
      i18n: {
        zh: {
          pin: "2026.10.10 120萬訂閱達成 [原音]",
          title: "隔日衝破一百二十萬訂閱——緩緩淡入最新曲《微熱》MV 片尾。",
          desc: "從 2018.03.09 到 1,613 場直播歸檔，座標永遠指向下一次開台。"
        },
        ja: {
          pin: "2026.10.10 登録者120万人達成 [原音]",
          title: "翌日120万人突破——そして最新曲『微熱』MVエンディングへ。",
          desc: "2018年3月9日から1,613本のアーカイブへ。座標はいつも、次の配信を指している。"
        },
        en: {
          pin: "2026.10.10 1,200,000 Subscribers [Voice]",
          title: "Breaking 1,200,000 the very next day—fading into the “slight fever” MV finale.",
          desc: "From 2018.03.09 across 1,613+ archived streams, the coordinates always point to her next broadcast."
        }
      },
      clip: {
        vid: "jCy5SoVLZqo",
        start: 3021.6,
        end: 3041.2,
        fadeOutSec: 2.35,
        visOutSec: 2.55,
        lines: {
          zh: [
            [1.8, "「喔喔！喔喔！哇啊——達成一百二十萬人了！」"],
            [7.2, "「謝謝大家！啊，突破了！大家果然都在算準時機對吧！」"],
            [15.4, "「真的非常謝謝大家！！」"]
          ],
          ja: [
            [1.8, "「おっ、おっ、わぁぁ——120万人いったー！！」"],
            [7.2, "「ありがとうー！あ、超えた！みんなタイミング合わせてたでしょ！」"],
            [15.4, "「みんな本当にありがとうー！！」"]
          ],
          en: [
            [1.8, "“Oh, oh—whoaaa! We reached 1,200,000 subscribers!!”"],
            [7.2, "“Thank you! Ah, we passed it! You were all timing that together, weren't you?!”"],
            [15.4, "“Thank you all so, so much!!”"]
          ]
        }
      }
    }
  ];

  const CREDITS_ERAS_I18N = {
    zh: [
      {
        era: "CHAPTER I · 2018 — 零期生始動與最初的四季",
        items: [
          ["2018.03.04", "YouTube 官方頻道開設，高規格機器人甦醒前夕"],
          ["2018.03.09", "<strong>零期生「ロボ子さん」正式始動</strong>・首支影片投稿"],
          ["2018.03.23", "首場全身 3D 雜談直播《ロボ子、ついに立ってしゃべる》"],
          ["2018.05.03", "早期代表翻唱 PV《あっかんべーだ》公開"],
          ["2018.05.07", "<strong>突破 20,000 訂閱</strong>・春夜 3D 賞花感謝直播"],
          ["2018.11.10", "翻唱 MV《メルティランドナイトメア》公開"]
        ]
      },
      {
        era: "CHAPTER II · 2019–2020 — 原創曲誕生與首場個人演唱會",
        items: [
          ["2019.04.28", "<strong>首支個人原創曲《FICTION》</strong>MV 公開"],
          ["2019.06.02", "<strong>突破 100,000 訂閱銀盾</strong>・全身 3D 網球揮拍紀念"],
          ["2019.06.17", "《Cooking Simulator》起床天才主廚系列實況開跑"],
          ["2020.01.31", "《Minecraft》資源服晨間挖鑽與日常高密度開台"],
          ["2020.04.21", "《APEX》晨間特訓與射擊遊戲實況熱潮"],
          ["2020.08.22", "<strong>突破 300,000 訂閱</strong>・首場全身 3D 個人偶像演唱會"]
        ]
      },
      {
        era: "CHAPTER III · 2021–2022 — 夜夜亮燈的陪伴與反差魅力",
        items: [
          ["2021.03.20", "出道三週年純抒情曲 3D Live<strong>《Robot Memory》</strong>（兩年狂開 613 場直播）"],
          ["2021.09.24", "抒情原創曲《コトノハ》MV 公開"],
          ["2022.03.04", "四週年 3D Idol Live《Cute & Cool》雙面魅力全開"],
          ["2022.05.02", "線下韓式煎餅聯動・傳奇 PON 名場面<strong>「青蔥韭菜事件」</strong>"],
          ["2022.09.04", "輕快原創曲《リルビ -little bit-》MV 公開"]
        ]
      },
      {
        era: "CHAPTER IV · 2023–2024 — 傳奇迷因、耀眼新裝與百萬金盾",
        items: [
          ["2023.02.18", "百萬新器材歌回開台放送事故<strong>「光頭蘿蔔子（はげーぼー）」</strong>誕生"],
          ["2023.02.19", "緊急企劃《#ロボ子さん新しい髪よ》向ろぼさー徵集假髮素材"],
          ["2023.05.23", "生日 3D Live 新衣裝發表＆代表原創曲<strong>《glory days》</strong>公開"],
          ["2023.11.12", "暗黑魅惑曲風原創曲《アザミナ》MV 公開"],
          ["2024.04.12", "<strong>頻道突破 1,000,000 訂閱金盾達成</strong>・百萬感謝歌回"],
          ["2024.04.13", "歷代造型軌跡總回顧《100万人の軌跡をふりかえってみる？》"],
          ["2024.10.19", "全動畫 MV 原創曲<strong>《with∅》</strong>公開"]
        ]
      },
      {
        era: "CHAPTER V · 2025–2026 — 深夜低音、首張專輯與八年半的初配信",
        items: [
          ["2025.05.23", "生日 3D Live《はろーぼ飯店》中華風新衣裝初披露"],
          ["2025.09.13", "深夜定期直式歌回系列<strong>《Midnight RBmelody》</strong>正式啟動"],
          ["2025.11.02", "《Midnight RBmelody #8》磁性低音強化歌回驚豔初見聽眾"],
          ["2026.08.02", "海底 3D Live 發表<strong>首張個人專輯《Jewel Memory》</strong>＆新曲《現世アリス》"],
          ["2026.10.09", "跨越八年半時光・零期生首次<strong> Live2D「新人初配信」</strong>"],
          ["2026.10.10", "<strong>耐久歌回突破 1,200,000 訂閱里程碑</strong>"],
          ["2026.11.13", "《hololive Dreams》最新原創曲<strong>《微熱 (slight fever)》</strong>Official MV 公開"],
          ["2026.12.25", "累計 <strong>3,214 日 · 1,613+ 場直播記憶歸檔</strong>——故事仍在繼續"]
        ]
      }
    ],
    ja: [
      {
        era: "CHAPTER I · 2018 — 0期生始動と最初の四季",
        items: [
          ["2018.03.04", "YouTube公式チャンネル開設、高性能ロボット起動前夜"],
          ["2018.03.09", "<strong>ホロライブ0期生「ロボ子さん」正式始動</strong>・初動画投稿"],
          ["2018.03.23", "初の全身3D雑談生放送『ロボ子、ついに立ってしゃべる』"],
          ["2018.05.03", "初期代表歌ってみたPV『あっかんべーだ』公開"],
          ["2018.05.07", "<strong>チャンネル登録者20,000人突破</strong>・春夜の3Dお花見記念放送"],
          ["2018.11.10", "歌ってみたMV『メルティランドナイトメア』公開"]
        ]
      },
      {
        era: "CHAPTER II · 2019–2020 — オリジナル曲誕生と初ソロライブ",
        items: [
          ["2019.04.28", "<strong>初のソロオリジナル曲『FICTION』</strong>MV公開"],
          ["2019.06.02", "<strong>登録者100,000人銀盾突破</strong>・全身3D記念配信"],
          ["2019.06.17", "『Cooking Simulator』寝起き天才シェフ実況シリーズ開始"],
          ["2020.01.31", "『Minecraft』朝活ダイヤ掘り＆高密度配信の日々"],
          ["2020.04.21", "『APEX Legends』朝練＆FPS長時間耐久ブーム"],
          ["2020.08.22", "<strong>登録者300,000人突破</strong>・初の全身3Dソロアイドルライブ開催"]
        ]
      },
      {
        era: "CHAPTER III · 2021–2022 — 毎晩灯る配信とギャップの魅力",
        items: [
          ["2021.03.20", "活動3周年バラード限定3D Live<strong>『Robot Memory』</strong>（2年間で613本配信）"],
          ["2021.09.24", "バラードオリジナル曲『コトノハ』MV公開"],
          ["2022.03.04", "4周年3D Idol Live『Cute & Cool』二面性の魅力全開"],
          ["2022.05.02", "チヂミ料理オフコラボ・伝説のPON<strong>「ネギとニラ事件」</strong>誕生"],
          ["2022.09.04", "オリジナル曲『リルビ -little bit-』MV公開"]
        ]
      },
      {
        era: "CHAPTER IV · 2023–2024 — 伝説のミーム、新衣装と100万人金盾",
        items: [
          ["2023.02.18", "新機材歌枠の開幕放送事故<strong>「はげーぼー」</strong>爆誕"],
          ["2023.02.19", "緊急企画『#ロボ子さん新しい髪よ』でろぼさーからウィッグ素材募集"],
          ["2023.05.23", "誕生日3Dライブ新衣装＆代表オリジナル曲<strong>『glory days』</strong>公開"],
          ["2023.11.12", "ダークで魅惑的なオリジナル曲『アザミナ』MV公開"],
          ["2024.04.12", "<strong>チャンネル登録者1,000,000人金盾達成</strong>・100万人耐久歌枠"],
          ["2024.04.13", "歴代姿振り返り配信『100万人の軌跡をふりかえってみる？』"],
          ["2024.10.19", "フルアニメMVオリジナル曲<strong>『with∅』</strong>公開"]
        ]
      },
      {
        era: "CHAPTER V · 2025–2026 — 深夜の低音、1stアルバムと8年半越しの初配信",
        items: [
          ["2025.05.23", "誕生日3Dライブ『はろーぼ飯店』チャイナ風新衣装お披露目"],
          ["2025.09.13", "深夜の定例縦型歌枠シリーズ<strong>『Midnight RBmelody』</strong>始動"],
          ["2025.11.02", "『Midnight RBmelody #8』艶やかな低音歌枠が初見リスナーを魅了"],
          ["2026.08.02", "深海3Dライブにて<strong>1stソロアルバム『Jewel Memory』</strong>＆新曲『現世アリス』発表"],
          ["2026.10.09", "8年半の時を越えて・0期生初の<strong>Live2D「新人初配信」</strong>"],
          ["2026.10.10", "<strong>耐久歌枠にて登録者1,200,000人マイルストーン達成</strong>"],
          ["2026.11.13", "『hololive Dreams』最新オリジナル曲<strong>『微熱 (slight fever)』</strong>Official MV公開"],
          ["2026.12.25", "累計 <strong>3,214日 · 1,613本以上の配信アーカイブ</strong>——物語はこれからも続く"]
        ]
      }
    ],
    en: [
      {
        era: "CHAPTER I · 2018 — Gen-0 Launch & First Four Seasons",
        items: [
          ["2018.03.04", "Official YouTube channel opens on the eve of the high-spec robot's awakening"],
          ["2018.03.09", "<strong>hololive Gen 0 “Robocosan” officially launches</strong> with her first video"],
          ["2018.03.23", "First full-3D talk livestream: “Roboco Finally Stands and Talks”"],
          ["2018.05.03", "Signature early cover PV “Akkanbe-da” released"],
          ["2018.05.07", "<strong>20,000 Subscribers milestone</strong> · Spring night 3D sakura celebration"],
          ["2018.11.10", "Cover MV “Melty Land Nightmare” released"]
        ]
      },
      {
        era: "CHAPTER II · 2019–2020 — First Original Song & First Solo 3D Concert",
        items: [
          ["2019.04.28", "<strong>1st solo original song “FICTION”</strong> MV premiere"],
          ["2019.06.02", "<strong>100,000 Subscribers Silver Play Button</strong> · Full-3D celebration stream"],
          ["2019.06.17", "Just-woke-up chef series in “Cooking Simulator” kicks off"],
          ["2020.01.31", "Morning diamond mining in “Minecraft” & high-frequency daily streams"],
          ["2020.04.21", "Morning “Apex Legends” practice & FPS endurance boom"],
          ["2020.08.22", "<strong>300,000 Subscribers</strong> · First full-3D solo idol concert"]
        ]
      },
      {
        era: "CHAPTER III · 2021–2022 — Nightly Companionship & Gap-Moe Charm",
        items: [
          ["2021.03.20", "3rd Anniversary all-ballad 3D Live <strong>“Robot Memory”</strong> (613 streams in 2 years)"],
          ["2021.09.24", "Ballad original song “Kotonoha” MV released"],
          ["2022.03.04", "4th Anniversary 3D Idol Live “Cute & Cool”"],
          ["2022.05.02", "Legendary off-collab cooking PON: <strong>“Green Onion vs. Garlic Chives”</strong>"],
          ["2022.09.04", "Upbeat original song “little bit” MV released"]
        ]
      },
      {
        era: "CHAPTER IV · 2023–2024 — Legendary Memes, Glory Days & One Million Gold",
        items: [
          ["2023.02.18", "Legendary new-gear karaoke broadcast accident: <strong>“Bald Roboco (Hage-bo)”</strong>"],
          ["2023.02.19", "Emergency hashtag project “#RobocosanNewHair” crowdsourcing wigs from fans"],
          ["2023.05.23", "Birthday 3D Live new outfit & anthem original song <strong>“glory days”</strong>"],
          ["2023.11.12", "Dark electro original song “Azamina” MV released"],
          ["2024.04.12", "<strong>1,000,000 Subscribers Gold Play Button</strong> achieved in endurance karaoke"],
          ["2024.04.13", "Full costume retrospective: “Looking Back on the Road to 1 Million”"],
          ["2024.10.19", "Full-animation original MV <strong>“with∅”</strong> released"]
        ]
      },
      {
        era: "CHAPTER V · 2025–2026 — Midnight Low Vocals, 1st Album & 2D Debut",
        items: [
          ["2025.05.23", "Birthday 3D Live “Hellobo Restaurant” & Chinese-inspired outfit reveal"],
          ["2025.09.13", "Late-night vertical karaoke series <strong>“Midnight RBmelody”</strong> launches"],
          ["2025.11.02", "“Midnight RBmelody #8” low-voice showcase captivates first-time listeners"],
          ["2026.08.02", "Deep-sea 3D Live unveils <strong>1st solo album “Jewel Memory”</strong> & “Utsushiyo Alice”"],
          ["2026.10.09", "8.5 years after launch · Gen 0's first-ever <strong>Live2D “Rookie Debut Stream”</strong>"],
          ["2026.10.10", "<strong>1,200,000 Subscribers milestone</strong> reached in endurance karaoke"],
          ["2026.11.13", "“hololive Dreams” latest original song <strong>“slight fever (微熱)”</strong> Official MV"],
          ["2026.12.25", "<strong>3,214 Days · 1,613+ Streams Archived</strong> — and the story continues"]
        ]
      }
    ]
  };

  let cursorT = 0;
  const BEATS = RAW_BEATS.map((b, idx) => {
    const tStart = cursorT;
    const tLock = tStart + b.runDur;
    const tEnd = tLock + b.dwell;
    cursorT = tEnd;
    return Object.assign({}, b, { index: idx, tStart, tLock, tEnd });
  });
  const TOTAL_DURATION = cursorT;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function smoothstep(x) { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); }
  function ramp(x, a, b) { return b <= a ? (x >= b ? 1 : 0) : smoothstep((x - a) / (b - a)); }
  function easeInOutCubic(x) { const c = clamp(x, 0, 1); return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2; }
  function easeOutExpo(x) { const c = clamp(x, 0, 1); return c === 1 ? 1 : 1 - Math.pow(2, -10 * c); }
  function hash01(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return s - Math.floor(s); }

  function chronoAccelEase(u) {
    const c = clamp(u, 0, 1);
    if (c < 0.18) { const k = c / 0.18; return 0.06 * k * k; }
    if (c < 0.78) { const k = (c - 0.18) / 0.60; return 0.06 + 0.84 * smoothstep(k); }
    const k = (c - 0.78) / 0.22;
    return 0.90 + 0.10 * (1 - Math.pow(1 - k, 3));
  }

  function escapeHtml(s) {
    return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function formatProtectedHtml(text) {
    const escaped = escapeHtml(text);
    const tokenRe = /(《[^》]+》[。！？]?|『[^』]+』[。！？]?|「[^」]+」[。！？]?|“[^”]+”[.,!?]?|ロボ子さん|蘿蔔子|Robocosan|Live2D|Jewel Memory|Midnight RBmelody|Robot Memory|glory days|FICTION|with∅|3D\s*個人演唱會[。]?|3D\s*偶像演唱會|3D\s*舞台|3D\s*Live|3Dソロアイドルライブ|1stソロアルバム|一百二十萬訂閱|一百萬訂閱|十萬訂閱|兩萬人|\d[\d,]*\s*(?:場直播|本の配信|訂閱|万人|人|subscribers|streams))/g;
    return escaped.replace(tokenRe, '<span class="rc-nw">$1</span>');
  }

  function getLang() {
    if (window.TALENT_I18N && typeof window.TALENT_I18N.getLang === "function") {
      const l = window.TALENT_I18N.getLang();
      if (l === "zh" || l === "ja" || l === "en") return l;
    }
    try {
      const saved = localStorage.getItem("holodocchi.talent.lang");
      if (saved === "zh" || saved === "ja" || saved === "en") return saved;
    } catch {}
    return "zh";
  }

  function ui(key, vars) {
    const lang = getLang();
    const table = UI_I18N[lang] || UI_I18N.zh;
    let s = table[key] ?? UI_I18N.zh[key] ?? key;
    if (vars) {
      Object.keys(vars).forEach((k) => {
        s = s.replaceAll(`{${k}}`, String(vars[k]));
      });
    }
    return s;
  }

  function beatText(beat) {
    const lang = getLang();
    return (beat.i18n && (beat.i18n[lang] || beat.i18n.zh)) || { pin: "", title: "", desc: "" };
  }

  function clipLines(clip) {
    if (!clip || !clip.lines) return [];
    const lang = getLang();
    return clip.lines[lang] || clip.lines.zh || [];
  }

  const overlay = document.getElementById("rcIntroOverlay");
  if (!overlay) return;

  const els = {
    overlay,
    canvas: document.getElementById("rcStageCanvas"),
    topIdent: document.getElementById("rcTopIdentText"),
    flowBtn: document.getElementById("rcFlowBtn"),
    soundBtn: document.getElementById("rcSoundBtn"),
    nextZoneTopBtn: document.getElementById("rcNextZoneTopBtn"),
    landmark: document.getElementById("rcChronoLandmark"),
    era: document.getElementById("rcChronoEra"),
    stateTag: document.getElementById("rcChronoStateTag"),
    date: document.getElementById("rcChronoDate"),
    subsLbl: document.getElementById("rcSubsLbl"),
    subs: document.getElementById("rcChronoSubs"),
    dayLbl: document.getElementById("rcChronoDayLbl"),
    day: document.getElementById("rcChronoDay"),
    vodLbl: document.getElementById("rcVodLbl"),
    vod: document.getElementById("rcChronoVod"),
    compass: document.getElementById("rcHorizonCompass"),
    tip: document.getElementById("rcHorizonTip"),
    progress: document.getElementById("rcHorizonProgress"),
    needle: document.getElementById("rcHorizonNeedle"),
    pins: document.getElementById("rcHorizonPins"),
    crtBeam: document.getElementById("rcCrtBeam"),
    evaCard: document.getElementById("rcEvaOriginCard"),
    evaSub: document.getElementById("rcEvaOriginSub"),
    evaTitle: document.getElementById("rcEvaOriginTitle"),
    liveBox: document.getElementById("rcLiveStageBox"),
    liveBadge: document.getElementById("rcLiveBadge"),
    liveRemain: document.getElementById("rcLiveRemain"),
    subBar: document.getElementById("rcLiveSubtitleBar"),
    subText: document.getElementById("rcLiveSubtitleText"),
    placard: document.getElementById("rcEditorialPlacard"),
    pKicker: document.getElementById("rcPlacardKicker"),
    pTitle: document.getElementById("rcPlacardTitle"),
    pDesc: document.getElementById("rcPlacardDesc"),
    hint: document.getElementById("rcSpatialHint"),
    outroCurtain: document.getElementById("rcOutroCurtain"),
    cover: document.getElementById("rcCoverGate"),
    coverCode: document.getElementById("rcCoverCode"),
    coverTitle: document.getElementById("rcCoverTitle"),
    coverLead: document.getElementById("rcCoverLead"),
    enterBtn: document.getElementById("rcEnterBtn"),
    skipCoverBtn: document.getElementById("rcSkipCoverBtn"),
    finale: document.getElementById("rcFinaleGate"),
    finaleMvStage: document.getElementById("rcFinaleMvStage"),
    creditsViewport: document.getElementById("rcCreditsViewport"),
    creditsTrack: document.getElementById("rcCreditsTrack"),
    dockNowPlaying: document.getElementById("rcDockNowPlaying"),
    dockAutoHint: document.getElementById("rcDockAutoHint"),
    creditsPauseBtn: document.getElementById("rcCreditsPauseBtn"),
    restartBtn: document.getElementById("rcRestartBtn"),
    enterZoneDockBtn: document.getElementById("rcEnterZoneDockBtn")
  };

  const ctx = els.canvas.getContext("2d", { alpha: false });
  let W = window.innerWidth;
  let H = window.innerHeight;
  let DPR = 1;
  const wallLayoutCache = { key: "", tiles: [], midTile: null, dstTile: null };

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
      img.data[i + 3] = 10;
    }
    gctx.putImageData(img, 0, 0);
  })();
  let grainPattern = null;

  let assetsLoaded = false;
  const wallImg = new Image();
  const heroImgs = MEDIA.heroes.map(() => new Image());

  function ensureAssetsLoaded() {
    if (assetsLoaded) return;
    assetsLoaded = true;
    wallImg.src = MEDIA.wall_src;
    MEDIA.heroes.forEach((item, idx) => {
      const img = heroImgs[idx];
      img.decoding = "async";
      // Local assets are native 1280x720 HD WebP; fall back to YouTube maxresdefault -> hqdefault only if local fails
      img.onerror = () => {
        img.onerror = () => {
          img.onerror = null;
          img.src = "https://i.ytimg.com/vi/" + item[0] + "/hqdefault.jpg";
        };
        img.src = "https://i.ytimg.com/vi/" + item[0] + "/maxresdefault.jpg";
      };
      img.src = item[3];
    });
  }

  const HERO_TILE_MAP = {
    0: 0, 12: 1, 68: 26, 79: 2, 110: 3, 178: 4, 230: 5,
    312: 6, 518: 7, 595: 25, 690: 8, 786: 30, 845: 24,
    934: 32, 981: 9, 982: 23, 1055: 22, 1135: 10, 1136: 11,
    1215: 21, 1320: 12, 1355: 29, 1385: 13, 1412: 31, 1465: 14,
    1510: 20, 1518: 18, 1548: 15, 1549: 19, 1579: 16, 1580: 17
  };

  const state = {
    overlayActive: false,
    rafId: 0,
    phase: "cover",
    t: 0,
    hold: false,
    muted: false,
    bgmStarted: false,
    currentBgmVid: "",
    bgmCurrentVol: 54,
    bgmTargetVol: 54,
    lastTs: 0,
    pointerX: 0,
    pointerY: 0,
    panX: 0,
    panY: 0,
    drag: null,
    wheelResumeTimer: null,
    lastTickDate: "",
    lastClunkIdx: -1,
    lastLockedBeatId: "",
    flashAlpha: 0,
    flashColor: "#f5f2eb",
    activeClipBeatId: "",
    prewarmBeatId: "",
    ytVoiceShowing: false,
    lastStopVoiceAt: 0,
    clipTriggeredAt: 0,
    clipRetryCount: 0,
    lastWatchdogAt: 0,
    tipHideTimer: null,
    finalePrewarmed: false,
    blackoutSnapped: false,
    originSlammed: false,
    slamTimer: null,
    lastSubText: "",
    lastFormattedTitle: "",
    outroBlackAlpha: 0,
    finaleSongActive: false,
    finaleAutoExitTimer: null,
    creditsScrollY: 0,
    creditsPaused: false,
    creditsUserHoldUntil: 0,
    creditsDrag: null,
    bgmClock: {
      active: false,
      playing: false,
      lastRawYt: -1,
      lastRawAt: 0,
      smoothYt: 0.28,
      waitStartAt: 0
    },
    clipAudioEnv: 0,
    clipVisEnv: 0,
    clipPlayStartedAt: 0,
    lastSentVoiceVol: -1,
    lastSentBgmVol: -1,
    lastSentFinaleVol: -1,
    finaleCurrentVol: 0
  };

  function getStageRect() {
    const topSafe = W < 820 ? 142 : 118;
    const botSafe = W < 640 ? 194 : 184;
    const availH = Math.max(145, H - topSafe - botSafe);
    const availW = W < 720 ? W * 0.92 : Math.min(W * 0.72, 920);
    const sw = Math.round(Math.min(availW, availH * (16 / 9)));
    const sh = Math.round(sw * 0.5625);
    const sx = Math.round((W - sw) * 0.5);
    const sy = Math.round(topSafe + (availH - sh) * 0.32);
    return { x: sx, y: sy, w: sw, h: sh, cx: sx + sw * 0.5, cy: sy + sh * 0.5 };
  }

  function syncLiveBoxRect() {
    const r = getStageRect();
    els.liveBox.style.left = r.x + "px";
    els.liveBox.style.top = r.y + "px";
    els.liveBox.style.width = r.w + "px";
    els.liveBox.style.height = r.h + "px";
    if (els.subBar) {
      els.subBar.style.top = Math.round(r.y + r.h + 9) + "px";
      const subW = Math.min(W * 0.94, Math.max(r.w, Math.min(W * 0.88, 680)));
      els.subBar.style.width = Math.round(subW) + "px";
    }
  }

  function resize() {
    if (!state.overlayActive && overlay.hidden) return;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    els.canvas.width = Math.floor(W * DPR);
    els.canvas.height = Math.floor(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    grainPattern = ctx.createPattern(grainCanvas, "repeat");
    wallLayoutCache.key = "";
    syncLiveBoxRect();
    syncFinaleMvPosition();
    if (els.nextZoneTopBtn) {
      els.nextZoneTopBtn.textContent = ui(W < 560 ? "btnNextZoneTopShort" : "btnNextZoneTop");
    }
  }
  window.addEventListener("resize", resize);

  // WebAudio procedural ticks & SSR drop reinforcement
  let audioCtx = null;
  function ensureAudio() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx && Ctx) audioCtx = new Ctx();
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  }

  function playOpticalTick(strength) {
    if (state.muted || !audioCtx || audioCtx.state !== "running") return;
    try {
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(580 + strength * 520, now);
      osc.frequency.exponentialRampToValueAtTime(160 + strength * 90, now + 0.028);
      g.gain.setValueAtTime(0.014 + strength * 0.032, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.036);
    } catch {}
  }

  function playBlackoutGlitchSnap() {
    if (state.muted || !audioCtx || audioCtx.state !== "running") return;
    try {
      const now = audioCtx.currentTime;
      const bufLen = Math.floor(audioCtx.sampleRate * 0.055);
      const buf = audioCtx.createBuffer(1, bufLen, audioCtx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
      const src = audioCtx.createBufferSource();
      src.buffer = buf;
      const bp = audioCtx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(1650, now);
      bp.Q.setValueAtTime(2.4, now);
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(0.12, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      src.connect(bp);
      bp.connect(g);
      g.connect(audioCtx.destination);
      src.start(now);
    } catch {}
  }

  function playHolodoriSlam() {
    if (state.muted || !audioCtx || audioCtx.state !== "running") return;
    try {
      const now = audioCtx.currentTime;
      const sub = audioCtx.createOscillator();
      const sg = audioCtx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(148, now);
      sub.frequency.exponentialRampToValueAtTime(44, now + 0.09);
      sub.frequency.exponentialRampToValueAtTime(27, now + 0.92);
      sg.gain.setValueAtTime(0.001, now);
      sg.gain.linearRampToValueAtTime(0.42, now + 0.012);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.98);
      sub.connect(sg);
      sg.connect(audioCtx.destination);
      sub.start(now);
      sub.stop(now + 1.02);
    } catch {}
  }

  function playSubImpact(heavy) {
    if (heavy) {
      playHolodoriSlam();
      return;
    }
    if (state.muted || !audioCtx || audioCtx.state !== "running") return;
    try {
      const now = audioCtx.currentTime;
      const sub = audioCtx.createOscillator();
      const sg = audioCtx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(58, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.45);
      sg.gain.setValueAtTime(0.001, now);
      sg.gain.linearRampToValueAtTime(0.11, now + 0.016);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
      sub.connect(sg);
      sg.connect(audioCtx.destination);
      sub.start(now);
      sub.stop(now + 0.52);
    } catch {}
  }

  // YouTube Decks: Voice Clip Player, BGM (glory days) Player, and Finale Frosted MV (微熱) Player
  let ytApiRequested = false;
  let ytSecondaryRequested = false;
  let ytVoicePlayer = null;
  let ytVoiceReady = false;
  let ytBgmPlayer = null;
  let ytBgmReady = false;
  let ytBgmCuedVid = "";
  let ytFinalePlayer = null;
  let ytFinaleReady = false;

  function ensureYouTubeApi(includeSecondary) {
    if (includeSecondary !== false) ytSecondaryRequested = true;
    if (window.YT && window.YT.Player) {
      initYouTubeDecks();
      return;
    }
    if (ytApiRequested) return;
    ytApiRequested = true;
    const prevCb = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = function () {
      if (typeof prevCb === "function") prevCb();
      initYouTubeDecks();
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    document.head.appendChild(s);
  }

  function initYouTubeDecks() {
    if (!state.overlayActive || !window.YT || !window.YT.Player) return;
    const originParam = window.location.protocol.startsWith("http") ? window.location.origin : undefined;

    // Always preload the lightweight BGM player first (even on cover gate) so mobile tap gestures can start audio synchronously!
    if (!ytBgmPlayer) {
      const bgmVars = { playsinline: 1, controls: 0, rel: 0, loop: 1, modestbranding: 1 };
      if (originParam) bgmVars.origin = originParam;
      ytBgmPlayer = new window.YT.Player("rcYtBgmMount", {
        width: "240",
        height: "135",
        videoId: OPENING_SYNC.vid,
        playerVars: bgmVars,
        events: {
          onReady: () => {
            ytBgmReady = true;
            ytBgmCuedVid = OPENING_SYNC.vid;
            ytBgmPlayer.setVolume(58);
            if (state.muted) ytBgmPlayer.mute();
            if (state.phase === "flowing" && state.overlayActive) {
              if (state.bgmClock.active && state.t < BEATS[0].tEnd) {
                startOpeningGlorySync();
              } else {
                syncBgmTrack();
              }
            } else {
              try {
                ytBgmPlayer.cueVideoById({ videoId: OPENING_SYNC.vid, startSeconds: OPENING_SYNC.ytStart });
              } catch {}
            }
          },
          onStateChange: (ev) => {
            if (ev.data === 0 && state.phase === "flowing" && state.bgmStarted && state.overlayActive) {
              try {
                ytBgmPlayer.seekTo(OPENING_SYNC.ytStart, true);
                ytBgmPlayer.playVideo();
              } catch {}
            } else if (ev.data === 0 && state.phase === "ended" && IS_MOBILE_SINGLE_AUDIO && state.finaleSongActive && state.overlayActive) {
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
    }

    if (!ytSecondaryRequested) return;

    if (!ytVoicePlayer) {
      const voiceVars = { playsinline: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, modestbranding: 1, iv_load_policy: 3 };
      if (IS_MOBILE_SINGLE_AUDIO) voiceVars.mute = 1;
      if (originParam) voiceVars.origin = originParam;
      ytVoicePlayer = new window.YT.Player("rcYtVoiceMount", {
        width: "100%",
        height: "100%",
        videoId: "gGliH-d4D44",
        playerVars: voiceVars,
        events: {
          onReady: () => {
            ytVoiceReady = true;
            ytVoicePlayer.setVolume(0);
            if (state.muted || IS_MOBILE_SINGLE_AUDIO) ytVoicePlayer.mute();
            ytVoicePlayer.pauseVideo();
          },
          onStateChange: (ev) => {
            if (!state.activeClipBeatId && !state.prewarmBeatId) {
              if (ev.data === 1) ytVoicePlayer.pauseVideo();
              return;
            }
            if (ev.data === 1) {
              // If currently pre-warming silently in background, keep playing at 0.002 opacity so YouTube's initial pause/play bezel burns off invisibly!
              if (state.activeClipBeatId) {
                if (!state.ytVoiceShowing) {
                  state.ytVoiceShowing = true;
                  state.clipPlayStartedAt = performance.now();
                }
                els.liveBox.classList.remove("prewarming");
                els.liveBox.classList.add("active");
              }
            } else if (ev.data === 0 && state.activeClipBeatId) {
              // Ignore stale ENDED events emitted by the previous clip right after loadVideoById() switches videos!
              if (performance.now() - state.clipTriggeredAt > 1800) {
                stopVoiceClip();
              }
            }
          },
          onError: () => stopVoiceClip()
        }
      });
    }

    if (!ytFinalePlayer) {
      const mvVars = { playsinline: 1, controls: 0, rel: 0, modestbranding: 1, iv_load_policy: 3, disablekb: 1 };
      if (IS_MOBILE_SINGLE_AUDIO) mvVars.mute = 1;
      if (originParam) mvVars.origin = originParam;
      ytFinalePlayer = new window.YT.Player("rcYtFinaleMvMount", {
        width: "100%",
        height: "100%",
        videoId: FINALE_MV.vid,
        playerVars: mvVars,
        events: {
          onReady: () => {
            ytFinaleReady = true;
            ytFinalePlayer.setVolume(0);
            if (state.muted || IS_MOBILE_SINGLE_AUDIO) ytFinalePlayer.mute();
            if (state.phase === "ended" && state.overlayActive) {
              startFinaleMvDeck(false);
            } else if (state.finalePrewarmed && state.overlayActive) {
              startFinaleMvDeck(true);
            } else {
              try { ytFinalePlayer.pauseVideo(); } catch {}
            }
          },
          onStateChange: (ev) => {
            // Auto-transition to Robocosan Talent Zone once 『微熱』 MV finishes playing!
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
    }
  }

  function startFinaleMvDeck(isPrewarm) {
    if (!isPrewarm) {
      state.finaleSongActive = true;
      // On mobile (iOS/Android), route 『微熱』 audio through the ALREADY-UNLOCKED ytBgmPlayer deck so
      // mobile autoplay policy never mutes or blocks the ending song, while ytFinalePlayer plays muted video visually!
      if (IS_MOBILE_SINGLE_AUDIO) {
        state.finalePrewarmed = false;
        state.finaleCurrentVol = 18;
        state.lastSentFinaleVol = -1;
        ensureYouTubeApi(true);
        if (ytBgmReady && ytBgmPlayer && ytBgmPlayer.loadVideoById) {
          state.currentBgmVid = FINALE_MV.vid;
          ytBgmCuedVid = FINALE_MV.vid;
          state.bgmStarted = true;
          try {
            if (state.muted) ytBgmPlayer.mute();
            else ytBgmPlayer.unMute();
            ytBgmPlayer.setVolume(state.muted ? 0 : 18);
            ytBgmPlayer.loadVideoById({ videoId: FINALE_MV.vid, startSeconds: FINALE_MV.start });
          } catch {}
        }
        if (ytFinaleReady && ytFinalePlayer && ytFinalePlayer.loadVideoById) {
          try {
            ytFinalePlayer.mute();
            ytFinalePlayer.setVolume(0);
            ytFinalePlayer.loadVideoById({ videoId: FINALE_MV.vid, startSeconds: FINALE_MV.start });
          } catch {}
        }
        return;
      }

      if (ytBgmReady && ytBgmPlayer && ytBgmPlayer.pauseVideo) {
        try { ytBgmPlayer.pauseVideo(); } catch {}
      }
      // If already pre-playing in the J-cut audio bridge during b15's fade-out, continue seamlessly with zero reload!
      if (state.finalePrewarmed && ytFinaleReady && ytFinalePlayer && ytFinalePlayer.getPlayerState) {
        state.finalePrewarmed = false;
        try {
          if (state.muted) ytFinalePlayer.mute();
          else ytFinalePlayer.unMute();
          const pSt = ytFinalePlayer.getPlayerState();
          if (pSt === 1 || pSt === 3) {
            return;
          }
        } catch {}
      }
    }
    state.finaleCurrentVol = isPrewarm ? 0 : 12;
    state.lastSentFinaleVol = -1;
    ensureYouTubeApi();
    if (!ytFinaleReady || !ytFinalePlayer || !ytFinalePlayer.loadVideoById) return;
    try {
      if (state.muted || IS_MOBILE_SINGLE_AUDIO) ytFinalePlayer.mute();
      else ytFinalePlayer.unMute();
      ytFinalePlayer.setVolume(isPrewarm || state.muted || IS_MOBILE_SINGLE_AUDIO ? 0 : 12);
      ytFinalePlayer.loadVideoById({ videoId: FINALE_MV.vid, startSeconds: FINALE_MV.start });
    } catch {}
  }

  function startOpeningGlorySync() {
    state.bgmClock.active = true;
    state.bgmClock.playing = false;
    state.bgmClock.lastRawYt = -1;
    state.bgmClock.lastRawAt = 0;
    state.bgmClock.smoothYt = OPENING_SYNC.ytStart;
    state.bgmClock.waitStartAt = performance.now();
    state.bgmCurrentVol = state.muted ? 0 : 58;
    state.bgmTargetVol = state.muted ? 0 : 58;

    ensureYouTubeApi(true);
    if (ytBgmReady && ytBgmPlayer && ytBgmPlayer.playVideo) {
      state.currentBgmVid = OPENING_SYNC.vid;
      state.bgmStarted = true;
      try {
        if (state.muted) ytBgmPlayer.mute();
        else ytBgmPlayer.unMute();
        ytBgmPlayer.setVolume(state.muted ? 0 : 58);
        if (ytBgmCuedVid === OPENING_SYNC.vid) {
          ytBgmPlayer.seekTo(OPENING_SYNC.ytStart, true);
          ytBgmPlayer.playVideo();
        } else if (ytBgmPlayer.loadVideoById) {
          ytBgmCuedVid = OPENING_SYNC.vid;
          ytBgmPlayer.loadVideoById({ videoId: OPENING_SYNC.vid, startSeconds: OPENING_SYNC.ytStart });
        }
      } catch {}
    }
  }

  function syncBgmTrack() {
    if (state.phase !== "flowing" || !state.overlayActive) return;
    state.finaleSongActive = false;
    if (!ytBgmReady || !ytBgmPlayer || !ytBgmPlayer.loadVideoById) return;
    if (state.muted) ytBgmPlayer.mute();
    else ytBgmPlayer.unMute();

    if (state.currentBgmVid !== OPENING_SYNC.vid || !state.bgmStarted) {
      state.currentBgmVid = OPENING_SYNC.vid;
      state.bgmStarted = true;
      try {
        ytBgmPlayer.loadVideoById({ videoId: OPENING_SYNC.vid, startSeconds: OPENING_SYNC.ytStart });
        ytBgmPlayer.setVolume(Math.round(state.bgmCurrentVol));
      } catch {}
    } else {
      try {
        const st = ytBgmPlayer.getPlayerState();
        if (st !== 1 && st !== 3 && !state.hold) ytBgmPlayer.playVideo();
      } catch {}
    }
  }

  const CLIP_FADE_IN_SEC = 1.35;
  const CLIP_FADE_OUT_SEC = 1.55;
  const CLIP_VIS_IN_SEC = 0.95;
  const CLIP_VIS_OUT_SEC = 1.45;

  function isTimelineInBgmDuckZone() {
    if (IS_MOBILE_SINGLE_AUDIO) return false;
    if (state.phase !== "flowing" || state.hold || state.drag) return false;
    for (let i = 0; i < BEATS.length; i++) {
      const b = BEATS[i];
      if (!b.clip) continue;
      const clipLen = b.clip.end - b.clip.start;
      const fadeOut = b.clip.fadeOutSec || CLIP_FADE_OUT_SEC;
      const duckStart = b.tLock - 1.35;
      const duckEnd = b.id === "b15" ? (b.tEnd + 1.0) : (b.tLock + clipLen - Math.min(1.45, fadeOut));
      if (state.t >= duckStart && state.t <= duckEnd) return true;
    }
    return Boolean(state.activeClipBeatId && state.ytVoiceShowing);
  }

  function updateBgmAndFinaleAudio(dt) {
    const safeDt = dt || 0.0167;
    if (state.phase === "ended") {
      const targetFin = state.muted ? 0 : 84;
      state.finaleCurrentVol += (targetFin - state.finaleCurrentVol) * (1 - Math.exp(-safeDt / 0.85));
      const vInt = Math.round(clamp(state.finaleCurrentVol, 0, 100));
      const audioDeck = IS_MOBILE_SINGLE_AUDIO ? (ytBgmReady ? ytBgmPlayer : null) : (ytFinaleReady ? ytFinalePlayer : null);
      if (vInt !== state.lastSentFinaleVol && audioDeck && audioDeck.setVolume) {
        state.lastSentFinaleVol = vInt;
        try { audioDeck.setVolume(vInt); } catch {}
      }
      return;
    }

    // Smooth J-cut audio bridge: swell 『微熱』 MV gently from 0 -> 46 during the final 1.65s of b15's fade-to-black (desktop only)!
    if (state.finalePrewarmed && state.phase === "flowing" && !IS_MOBILE_SINGLE_AUDIO) {
      const bridgeK = smoothstep(clamp((state.outroBlackAlpha - 0.25) / 0.75, 0, 1));
      const targetBridge = (state.muted || state.hold) ? 0 : (46 * bridgeK);
      state.finaleCurrentVol += (targetBridge - state.finaleCurrentVol) * (1 - Math.exp(-safeDt / 0.35));
      const vInt = Math.round(clamp(state.finaleCurrentVol, 0, 100));
      if (vInt !== state.lastSentFinaleVol && ytFinaleReady && ytFinalePlayer && ytFinalePlayer.setVolume) {
        state.lastSentFinaleVol = vInt;
        try { ytFinalePlayer.setVolume(vInt); } catch {}
      }
    }

    const duckZone = isTimelineInBgmDuckZone();
    const bgmDisabled = state.muted || state.phase !== "flowing";
    const baseTarget = bgmDisabled ? 0 : (duckZone ? 10 : 58);
    const outroFadeScale = clamp(1 - state.outroBlackAlpha * 1.06, 0, 1);
    state.bgmTargetVol = baseTarget * outroFadeScale;

    const tau = bgmDisabled ? 0.18 : (state.bgmTargetVol < state.bgmCurrentVol ? 0.62 : 0.96);
    state.bgmCurrentVol += (state.bgmTargetVol - state.bgmCurrentVol) * (1 - Math.exp(-safeDt / tau));

    const volInt = Math.round(clamp(state.bgmCurrentVol, 0, 100));
    if (volInt !== state.lastSentBgmVol && ytBgmReady && ytBgmPlayer && ytBgmPlayer.setVolume) {
      state.lastSentBgmVol = volInt;
      try { ytBgmPlayer.setVolume(volInt); } catch {}
    }
  }

  function updateVoiceClipEnvelope(dt, now) {
    const safeDt = dt || 0.0167;
    if (!state.activeClipBeatId || !state.ytVoiceShowing || state.hold) {
      state.clipAudioEnv = 0;
      state.clipVisEnv = 0;
      els.liveBox.style.opacity = state.prewarmBeatId ? "0.002" : "0";
      if (els.subBar) els.subBar.style.opacity = "";
      return;
    }
    const curBeat = findBeat(state.t);
    if (!curBeat || !curBeat.clip || curBeat.id !== state.activeClipBeatId) return;

    const clipLen = Math.max(1, curBeat.clip.end - curBeat.clip.start);
    const clipElapsed = Math.max(0, state.t - curBeat.tLock);
    const wallElapsed = state.clipPlayStartedAt > 0 ? Math.max(0, (now - state.clipPlayStartedAt) / 1000) : 0;
    const clipRem = Math.max(0, clipLen - clipElapsed);

    const fadeOutSec = curBeat.clip.fadeOutSec || CLIP_FADE_OUT_SEC;
    const visOutSec = curBeat.clip.visOutSec || CLIP_VIS_OUT_SEC;

    const inA = Math.min(smoothstep(clipElapsed / CLIP_FADE_IN_SEC), smoothstep(wallElapsed / 0.95));
    const outA = smoothstep(clamp(clipRem / fadeOutSec, 0, 1));
    const curtainAudioScale = curBeat.id === "b15" ? clamp(1 - state.outroBlackAlpha * 0.92, 0, 1) : 1;
    const targetA = (shouldMuteVoiceClip() ? 0 : (inA * outA)) * curtainAudioScale;
    state.clipAudioEnv += (targetA - state.clipAudioEnv) * (1 - Math.exp(-safeDt / 0.075));

    const voiceVol = Math.round(clamp(state.clipAudioEnv * 92, 0, 95));
    if (voiceVol !== state.lastSentVoiceVol && ytVoiceReady && ytVoicePlayer && ytVoicePlayer.setVolume) {
      state.lastSentVoiceVol = voiceVol;
      try { ytVoicePlayer.setVolume(voiceVol); } catch {}
    }

    const inV = Math.min(smoothstep(clipElapsed / CLIP_VIS_IN_SEC), smoothstep(wallElapsed / 0.65));
    // For b15, keep live video visible behind #rcOutroCurtain so it never pops back to a static image during fade-out!
    const outV = curBeat.id === "b15" ? 1 : smoothstep(clamp(clipRem / visOutSec, 0, 1));
    const targetV = inV * outV;
    state.clipVisEnv += (targetV - state.clipVisEnv) * (1 - Math.exp(-safeDt / 0.075));

    // Pixel-locked 1:1 frame (no scale pulse) so stage box never shifts on start/stop!
    els.liveBox.style.opacity = state.clipVisEnv.toFixed(3);
    els.liveBox.style.transform = "translate3d(0, 0, 0)";

    if (els.subBar && els.subBar.classList.contains("active")) {
      const subFade = Math.min(smoothstep(wallElapsed / 0.45), smoothstep(clamp(clipRem / Math.min(1.05, visOutSec), 0, 1)));
      els.subBar.style.opacity = subFade.toFixed(3);
    }
  }

  function stopVoiceClip() {
    state.activeClipBeatId = "";
    state.prewarmBeatId = "";
    state.ytVoiceShowing = false;
    state.lastStopVoiceAt = performance.now();
    state.clipRetryCount = 0;
    state.clipAudioEnv = 0;
    state.clipVisEnv = 0;
    state.clipPlayStartedAt = 0;
    state.lastSentVoiceVol = -1;
    els.liveBox.classList.remove("active", "prewarming");
    els.liveBox.style.opacity = "0";
    els.liveBox.style.transform = "";
    if (els.subBar) {
      els.subBar.classList.remove("active");
      els.subBar.style.opacity = "";
    }
    state.lastSubText = "";
    if (ytVoiceReady && ytVoicePlayer && ytVoicePlayer.pauseVideo) {
      try {
        ytVoicePlayer.setVolume(0);
        ytVoicePlayer.pauseVideo();
      } catch {}
    }
  }

  function prewarmUpcomingVoiceClip() {
    if (state.phase !== "flowing" || state.hold || state.drag || state.activeClipBeatId) return;
    // Wait 380ms after stopVoiceClip() pauseVideo() so YouTube's iframe finishes pausing before loading the next clip!
    if (performance.now() - state.lastStopVoiceAt < 380) return;
    let candidate = null;
    for (let i = 0; i < BEATS.length; i++) {
      const b = BEATS[i];
      if (!b.clip) continue;
      const dtToLock = b.tLock - state.t;
      if (dtToLock > 0.12 && dtToLock <= 2.25) {
        candidate = b;
        break;
      }
    }
    if (!candidate || state.prewarmBeatId === candidate.id) return;
    ensureYouTubeApi();
    if (!ytVoiceReady || !ytVoicePlayer || !ytVoicePlayer.loadVideoById) return;

    state.prewarmBeatId = candidate.id;
    state.clipTriggeredAt = performance.now();
    state.ytVoiceShowing = false;
    state.clipAudioEnv = 0;
    state.clipVisEnv = 0;
    state.lastSentVoiceVol = 0;

    // Render on-stage at 0.002 opacity so browser decodes video & clears YouTube's initial play/pause icon before tLock!
    els.liveBox.classList.remove("active");
    els.liveBox.classList.add("prewarming");
    els.liveBox.style.opacity = "0.002";
    els.liveBadge.textContent = ui("liveVoicePrefix") + candidate.lockDate;

    const dtToLock = Math.max(0.2, candidate.tLock - state.t);
    // Subtract ~0.58s typical YouTube buffer startup so ytPos lands right at candidate.clip.start when state.t hits tLock
    const preLead = clamp(dtToLock - 0.58, 0.25, 1.55);
    const preStart = Math.max(0, candidate.clip.start - preLead);
    try {
      ytVoicePlayer.setVolume(0);
      if (state.muted || IS_MOBILE_SINGLE_AUDIO) ytVoicePlayer.mute();
      else ytVoicePlayer.unMute();
      ytVoicePlayer.loadVideoById({
        videoId: candidate.clip.vid,
        startSeconds: preStart,
        endSeconds: candidate.clip.end + 1.6
      });
    } catch {}
  }

  function stopAllMedia() {
    clearTimeout(state.finaleAutoExitTimer);
    stopVoiceClip();
    state.bgmStarted = false;
    state.finaleSongActive = false;
    state.finalePrewarmed = false;
    state.bgmClock.active = false;
    if (ytBgmReady && ytBgmPlayer && ytBgmPlayer.pauseVideo) {
      try { ytBgmPlayer.pauseVideo(); } catch {}
    }
    if (ytFinaleReady && ytFinalePlayer && ytFinalePlayer.pauseVideo) {
      try { ytFinalePlayer.pauseVideo(); } catch {}
    }
  }

  function shouldMuteVoiceClip() {
    if (state.muted) return true;
    if (!IS_MOBILE_SINGLE_AUDIO) return false;
    // On mobile, mute voice clips ONLY when BGM is actually playing so LINE WebView users aren't left in total silence if BGM was blocked!
    try {
      if (ytBgmReady && ytBgmPlayer && ytBgmPlayer.getPlayerState && ytBgmPlayer.getPlayerState() === 1) {
        return true;
      }
    } catch {}
    return false;
  }

  function triggerVoiceClipForBeat(beat) {
    if (!beat.clip) {
      stopVoiceClip();
      return;
    }
    if (state.activeClipBeatId === beat.id) {
      // Self-healing watchdog: if clip is active but hasn't become visible yet, poll state & kick/retry if YouTube stalled!
      if (!state.ytVoiceShowing && ytVoiceReady && ytVoicePlayer && ytVoicePlayer.getPlayerState) {
        const nowMs = performance.now();
        if (nowMs - state.lastWatchdogAt >= 280) {
          state.lastWatchdogAt = nowMs;
          try {
            const pSt = ytVoicePlayer.getPlayerState();
            const waitedMs = nowMs - state.clipTriggeredAt;
            if (pSt === 1) {
              state.ytVoiceShowing = true;
              state.clipPlayStartedAt = nowMs;
              els.liveBox.classList.remove("prewarming");
              els.liveBox.classList.add("active");
            } else if ((pSt === 2 || pSt === 5 || pSt === -1) && waitedMs > 420 && waitedMs <= 1650) {
              if (shouldMuteVoiceClip()) ytVoicePlayer.mute();
              else ytVoicePlayer.unMute();
              ytVoicePlayer.playVideo();
            } else if (pSt !== 1 && waitedMs > 1650 && state.clipRetryCount < 2 && ytVoicePlayer.loadVideoById) {
              state.clipRetryCount++;
              state.clipTriggeredAt = nowMs;
              const offset = Math.max(0, state.t - beat.tLock);
              const startAt = Math.min(beat.clip.end - 1.2, beat.clip.start + offset);
              if (shouldMuteVoiceClip()) ytVoicePlayer.mute();
              else ytVoicePlayer.unMute();
              ytVoicePlayer.setVolume(0);
              ytVoicePlayer.loadVideoById({
                videoId: beat.clip.vid,
                startSeconds: startAt,
                endSeconds: beat.clip.end + 1.5
              });
            }
          } catch {}
        }
      }
      return;
    }

    // Seamless promotion from background pre-play (zero reload, zero YouTube pause/play icon flash!)
    if (state.prewarmBeatId === beat.id && ytVoiceReady && ytVoicePlayer && ytVoicePlayer.getPlayerState) {
      state.prewarmBeatId = "";
      state.activeClipBeatId = beat.id;
      state.clipTriggeredAt = performance.now();
      state.clipRetryCount = 0;
      state.clipAudioEnv = 0;
      state.clipVisEnv = 0;
      state.lastSentVoiceVol = -1;
      els.liveBadge.textContent = ui("liveVoicePrefix") + beat.lockDate;
      els.liveBox.classList.remove("prewarming");
      try {
        if (shouldMuteVoiceClip()) ytVoicePlayer.mute();
        else ytVoicePlayer.unMute();
        const pSt = ytVoicePlayer.getPlayerState();
        if (pSt === 1) {
          state.ytVoiceShowing = true;
          state.clipPlayStartedAt = performance.now();
          els.liveBox.classList.add("active");
          const ytPos = ytVoicePlayer.getCurrentTime ? ytVoicePlayer.getCurrentTime() : beat.clip.start;
          // Only seek if way off (> 1.45s); otherwise let natural playback glide with zero seek icon!
          if (Math.abs(ytPos - beat.clip.start) > 1.45) {
            ytVoicePlayer.seekTo(beat.clip.start, true);
          }
          return;
        }
        if (pSt === 3) {
          // Still finishing buffer from prewarm; watchdog + onStateChange will promote cleanly
          return;
        }
      } catch {}
    }

    ensureYouTubeApi();
    state.prewarmBeatId = "";
    state.activeClipBeatId = beat.id;
    state.clipTriggeredAt = performance.now();
    state.clipRetryCount = 0;
    state.ytVoiceShowing = false;
    state.clipAudioEnv = 0;
    state.clipVisEnv = 0;
    state.clipPlayStartedAt = 0;
    state.lastSentVoiceVol = -1;
    els.liveBox.classList.remove("prewarming");
    els.liveBox.style.opacity = "0";
    els.liveBadge.textContent = ui("liveVoicePrefix") + beat.lockDate;
    if (ytVoiceReady && ytVoicePlayer && ytVoicePlayer.loadVideoById) {
      if (shouldMuteVoiceClip()) ytVoicePlayer.mute();
      else ytVoicePlayer.unMute();
      const offset = Math.max(0, state.t - beat.tLock);
      const startAt = Math.min(beat.clip.end - 1.2, beat.clip.start + offset);
      try {
        ytVoicePlayer.setVolume(0);
        ytVoicePlayer.loadVideoById({
          videoId: beat.clip.vid,
          startSeconds: startAt,
          endSeconds: beat.clip.end + 1.5
        });
      } catch {}
    }
  }

  function findBeat(t) {
    for (let i = BEATS.length - 1; i >= 0; i--) {
      if (t >= BEATS[i].tStart) return BEATS[i];
    }
    return BEATS[0];
  }

  function evaluateTimeline(t) {
    const b0 = BEATS[0];
    if (t < b0.tEnd) {
      let dateStr = "2018.03.09";
      let dayVal = ORIGIN_DAY;
      let subs = 0;
      let vod = 0;
      let clunkIdx = -1;
      let rewindHero = 0;

      if (t < OPENING_SYNC.rewindEnd) {
        const u = clamp(t / OPENING_SYNC.rewindEnd, 0, 1);
        const k = Math.pow(u, 0.82);
        dayVal = Math.round(lerp(END_DAY, parseDay("2018.03.16"), k));
        dateStr = formatDay(dayVal);
        subs = Math.round(lerp(1200000, 0, Math.pow(u, 0.72)));
        vod = Math.round(lerp(1613, 0, k));
        rewindHero = Math.floor((1 - u) * 24) % MEDIA.heroes.length;
      } else if (t < OPENING_SYNC.lockAt) {
        for (let i = 0; i < FINAL_CLUNK_STEPS.length; i++) {
          if (t >= FINAL_CLUNK_STEPS[i].at) {
            clunkIdx = i;
            dateStr = FINAL_CLUNK_STEPS[i].date;
            rewindHero = FINAL_CLUNK_STEPS[i].hero;
          }
        }
        dayVal = parseDay(dateStr);
      } else {
        clunkIdx = FINAL_CLUNK_STEPS.length - 1;
        dateStr = "2018.03.09";
        dayVal = ORIGIN_DAY;
      }

      const locked = t >= OPENING_SYNC.lockAt;
      const inBlackout = t >= (OPENING_SYNC.blackoutStart + 0.24) && t < OPENING_SYNC.lockAt;
      const ascendK = easeInOutCubic(clamp((t - (OPENING_SYNC.lockAt + 2.91)) / 1.45, 0, 1));
      return {
        beat: b0, dateStr, dayVal,
        relDays: Math.max(0, dayVal - ORIGIN_DAY),
        isCountdown: !locked, inBlackout, subs, vod, locked, ascendK, clunkIdx, rewindHero
      };
    }

    const beat = findBeat(t);
    const locked = t >= beat.tLock;
    let dayVal = parseDay(beat.lockDate);
    let dateStr = beat.lockDate;
    let subs = beat.lockSubs;
    let vod = beat.lockVod;

    if (!locked) {
      const u = clamp((t - beat.tStart) / Math.max(0.05, beat.tLock - beat.tStart), 0, 1);
      const k = chronoAccelEase(u);
      dayVal = Math.round(lerp(parseDay(beat.fromDate), parseDay(beat.lockDate), k));
      dateStr = formatDay(dayVal);
      subs = Math.round(lerp(beat.fromSubs, beat.lockSubs, Math.pow(k, 1.18)));
      vod = Math.round(lerp(beat.fromVod, beat.lockVod, k));
    }

    return {
      beat, dateStr, dayVal,
      relDays: Math.max(0, dayVal - ORIGIN_DAY),
      isCountdown: false, subs, vod, locked, ascendK: 1, clunkIdx: -1, rewindHero: beat.hero
    };
  }

  function buildHorizonPins() {
    els.pins.innerHTML = "";
    BEATS.forEach((b) => {
      const d = parseDay(b.lockDate);
      const pct = clamp((d - ORIGIN_DAY) / TOTAL_DAYS, 0, 1) * 100;
      const pin = document.createElement("button");
      pin.type = "button";
      pin.className = "rc-horizon-pin" + (b.clip ? " has-voice" : "");
      pin.style.left = pct.toFixed(2) + "%";
      pin.dataset.beatId = b.id;
      pin.setAttribute("aria-label", beatText(b).pin);
      pin.addEventListener("mouseenter", () => {
        els.tip.textContent = beatText(b).pin;
        els.tip.style.left = clamp(pct, 14, 86) + "%";
        els.tip.classList.add("show");
        if (IS_MOBILE_SINGLE_AUDIO) {
          clearTimeout(state.tipHideTimer);
          state.tipHideTimer = setTimeout(() => els.tip.classList.remove("show"), 1400);
        }
      });
      pin.addEventListener("mouseleave", () => els.tip.classList.remove("show"));
      pin.addEventListener("click", (ev) => {
        ev.stopPropagation();
        els.tip.classList.remove("show");
        ensureAudio();
        warpToTime(b.id === "b1" ? (OPENING_SYNC.lockAt + 0.03) : b.tStart + 0.02);
      });
      els.pins.appendChild(pin);
    });

    els.compass.addEventListener("click", (ev) => {
      const rect = els.compass.getBoundingClientRect();
      const ratio = clamp((ev.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
      const targetDay = ORIGIN_DAY + ratio * TOTAL_DAYS;
      let bestBeat = BEATS[1];
      let bestDist = Infinity;
      BEATS.forEach((b, idx) => {
        if (idx === 0) return;
        const dist = Math.abs(parseDay(b.lockDate) - targetDay);
        if (dist < bestDist) { bestDist = dist; bestBeat = b; }
      });
      ensureAudio();
      warpToTime(bestBeat.tStart + 0.02);
    });
  }
  buildHorizonPins();

  function triggerHolodoriSlam() {
    els.crtBeam.classList.remove("fire");
    void els.crtBeam.offsetWidth;
    els.crtBeam.classList.add("fire");

    overlay.classList.remove("slam-shake");
    els.landmark.classList.remove("slam-drop");
    els.evaCard.classList.remove("slam-drop");
    void overlay.offsetWidth;
    overlay.classList.add("slam-shake");
    els.landmark.classList.add("slam-drop");
    els.evaCard.classList.add("slam-drop");

    clearTimeout(state.slamTimer);
    state.slamTimer = setTimeout(() => {
      overlay.classList.remove("slam-shake");
      els.landmark.classList.remove("slam-drop");
      els.evaCard.classList.remove("slam-drop");
    }, 520);

    state.flashAlpha = 0.62;
    state.flashColor = "#fffaf0";
    if (state.muted) playHolodoriSlam();
  }

  function triggerDateClunk(isFinalOrigin) {
    els.date.classList.remove("clunk");
    void els.date.offsetWidth;
    els.date.classList.add("clunk");
    setTimeout(() => els.date.classList.remove("clunk"), 150);
    if (isFinalOrigin) triggerHolodoriSlam();
  }

  function updateUI(info) {
    if (state.phase === "cover") {
      overlay.classList.remove("is-blackout");
      els.landmark.classList.remove("visible");
      els.evaCard.classList.remove("show");
      els.placard.classList.remove("show");
      if (els.subBar) els.subBar.classList.remove("active");
      els.flowBtn.hidden = true;
      els.nextZoneTopBtn.hidden = true;
      state.outroBlackAlpha = 0;
      if (els.outroCurtain) els.outroCurtain.style.opacity = "0";
      stopVoiceClip();
      return;
    }

    if (state.phase === "ended") {
      overlay.classList.remove("is-blackout");
      els.landmark.classList.remove("visible");
      els.evaCard.classList.remove("show");
      els.placard.classList.remove("show");
      if (els.subBar) els.subBar.classList.remove("active");
      els.flowBtn.hidden = true;
      els.nextZoneTopBtn.hidden = false;
      if (els.outroCurtain) els.outroCurtain.style.opacity = "1";
      return;
    }

    els.nextZoneTopBtn.hidden = false;
    const lastBeat = BEATS[BEATS.length - 1];
    if (state.t > lastBeat.tEnd - 2.65) {
      state.outroBlackAlpha = smoothstep(clamp((state.t - (lastBeat.tEnd - 2.65)) / 2.55, 0, 1));
    } else {
      state.outroBlackAlpha = 0;
    }
    if (els.outroCurtain) {
      els.outroCurtain.style.opacity = state.outroBlackAlpha.toFixed(3);
    }

    const isBlackout = Boolean(info.inBlackout);
    overlay.classList.toggle("is-blackout", isBlackout);

    els.flowBtn.hidden = false;
    els.flowBtn.textContent = state.hold ? ui("btnHolding") : ui("btnFlowing");
    els.flowBtn.classList.toggle("active-hold", state.hold);

    els.landmark.classList.toggle("visible", !isBlackout && state.outroBlackAlpha < 0.92);
    const k = info.ascendK;
    const dockY = W < 820 ? 84 : 64;
    const curY = lerp(H * 0.45, dockY, k);
    const maxFitScale = clamp((W - 20) / 560, 0.50, 1.0);
    const undockedScale = Math.min(1.0, maxFitScale);
    const dockedScale = W < 640 ? Math.min(0.60, maxFitScale) : 0.53;
    const curScale = lerp(undockedScale, dockedScale, k);
    els.landmark.style.top = curY.toFixed(1) + "px";
    els.landmark.style.transform = "translate3d(-50%, -50%, 0) scale(" + curScale.toFixed(4) + ")";
    els.landmark.style.opacity = isBlackout ? "0" : (1 - state.outroBlackAlpha).toFixed(3);
    els.landmark.classList.toggle("docked", k > 0.45);
    els.landmark.classList.toggle("is-locked", info.locked);
    els.landmark.classList.toggle("is-running", !info.locked);
    els.landmark.classList.toggle("gold-milestone", Boolean(info.beat.gold));

    els.era.textContent = info.beat.era;
    if (state.hold) {
      els.stateTag.textContent = "◈ HOLD";
      els.stateTag.className = "rc-chrono-state-tag locked";
    } else if (state.bgmClock.active && !state.bgmClock.playing && state.t < 0.05) {
      els.stateTag.textContent = "♪ SYNCING...";
      els.stateTag.className = "rc-chrono-state-tag running";
    } else if (info.locked) {
      els.stateTag.textContent = info.beat.id === "b1" ? "★ SSR ORIGIN" : (info.beat.clip ? "● VOICE LIVE" : "● LOCKED");
      els.stateTag.className = "rc-chrono-state-tag locked";
    } else {
      els.stateTag.textContent = info.isCountdown ? "◀ REWIND" : "▶ CHRONO ACCEL";
      els.stateTag.className = "rc-chrono-state-tag running";
    }

    els.date.textContent = info.dateStr;
    els.subs.textContent = info.subs.toLocaleString("en-US");
    els.dayLbl.textContent = info.isCountdown ? ui("lblTMinus") : ui("lblDay");
    els.day.textContent = info.relDays.toLocaleString("en-US");
    els.vod.textContent = "#" + info.vod.toLocaleString("en-US");

    const pct = clamp((info.dayVal - ORIGIN_DAY) / TOTAL_DAYS, 0, 1) * 100;
    els.progress.style.width = pct.toFixed(2) + "%";
    els.needle.style.left = pct.toFixed(2) + "%";

    els.pins.querySelectorAll(".rc-horizon-pin").forEach((p) => {
      p.classList.toggle("active", p.dataset.beatId === info.beat.id && info.locked);
    });

    if (state.t < OPENING_SYNC.blackoutStart - 0.1) {
      state.blackoutSnapped = false;
      state.originSlammed = false;
    }

    if (state.phase === "flowing" && !state.drag) {
      syncBgmTrack();
      if (state.t >= OPENING_SYNC.rewindEnd && state.t < OPENING_SYNC.blackoutStart) {
        if (info.clunkIdx !== state.lastClunkIdx && info.clunkIdx >= 0 && info.clunkIdx < FINAL_CLUNK_STEPS.length - 1) {
          state.lastClunkIdx = info.clunkIdx;
          triggerDateClunk(false);
        }
      } else if (state.t >= OPENING_SYNC.blackoutStart && state.t < OPENING_SYNC.lockAt) {
        if (!state.blackoutSnapped) {
          state.blackoutSnapped = true;
        }
      } else if (state.t >= OPENING_SYNC.lockAt && state.t < OPENING_SYNC.lockAt + 1.2) {
        if (!state.originSlammed) {
          state.originSlammed = true;
          state.lastClunkIdx = FINAL_CLUNK_STEPS.length - 1;
          triggerDateClunk(true);
        }
      } else if (state.t >= OPENING_SYNC.lockAt + 1.2) {
        if (!info.locked && info.dateStr !== state.lastTickDate) {
          state.lastTickDate = info.dateStr;
          playOpticalTick(0.15);
        }
        if (info.locked && state.lastLockedBeatId !== info.beat.id) {
          state.lastLockedBeatId = info.beat.id;
          playOpticalTick(0.75);
          playSubImpact(Boolean(info.beat.gold));
          state.flashAlpha = info.beat.gold ? 0.24 : 0.1;
          state.flashColor = info.beat.gold ? "#fff1d0" : "#f5f2eb";
        }
      }
    }

    const clipDur = info.beat.clip ? (info.beat.clip.end - info.beat.clip.start) : 0;
    const withinClipWindow = Boolean(info.beat.clip && info.locked && (state.t - info.beat.tLock) < clipDur + 0.35);

    if (withinClipWindow && state.phase === "flowing" && !state.drag && !state.hold) {
      triggerVoiceClipForBeat(info.beat);
      const rem = Math.max(0, (info.beat.tLock + clipDur) - state.t);
      els.liveRemain.textContent = ui("liveRemainTpl", { s: rem.toFixed(1) });
    } else if (!withinClipWindow || info.beat.id !== state.activeClipBeatId) {
      if (state.activeClipBeatId) stopVoiceClip();
      if (state.phase === "flowing" && !state.drag && !state.hold && state.outroBlackAlpha < 0.05) {
        prewarmUpcomingVoiceClip();
      }
    }

    // J-cut pre-play 『微熱』 MV 2.35s before b15 ends so YouTube's play icon clears & ambient intro bridges seamlessly!
    if (state.phase === "flowing" && !state.drag && !state.hold && state.t >= lastBeat.tEnd - 2.35 && !state.finalePrewarmed) {
      state.finalePrewarmed = true;
      els.finale.hidden = false;
      els.finale.classList.add("prewarming");
      startFinaleMvDeck(true);
    }

    els.evaCard.classList.toggle("show", state.t >= OPENING_SYNC.lockAt && state.t < (OPENING_SYNC.lockAt + 3.45));

    const bt = beatText(info.beat);
    const showPlacard = state.phase === "flowing" && state.outroBlackAlpha < 0.99 && state.t >= BEATS[1].tStart && Boolean(bt.title) && (info.locked || state.t >= info.beat.tLock - 0.18);
    els.placard.classList.toggle("show", showPlacard);
    if (showPlacard) {
      els.pKicker.textContent = info.beat.eyebrow;
      const cacheKey = getLang() + ":" + bt.title;
      if (state.lastFormattedTitle !== cacheKey) {
        state.lastFormattedTitle = cacheKey;
        els.pTitle.innerHTML = formatProtectedHtml(bt.title);
      }
      els.pDesc.textContent = bt.desc;
    }

    if (els.subBar && els.subText) {
      if (withinClipWindow && !state.hold && state.outroBlackAlpha < 0.99) {
        const elapsed = Math.max(0, state.t - info.beat.tLock);
        const lines = clipLines(info.beat.clip);
        let activeLine = "";
        for (let i = 0; i < lines.length; i++) {
          if (elapsed >= lines[i][0] - 0.25) activeLine = lines[i][1];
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

  function drawUncropped16x9(img, dx, dy, dw, dh) {
    if (!img || !img.naturalWidth) return;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const target = 16 / 9;
    let sw = iw;
    let sh = iw / target;
    if (sh > ih) { sh = ih; sw = ih * target; }
    ctx.drawImage(img, (iw - sw) * 0.5, (ih - sh) * 0.5, sw, sh, dx, dy, dw, dh);
  }

  function drawWallTile(tileId, dx, dy, dw, dh) {
    const heroIdx = HERO_TILE_MAP[tileId];
    if (heroIdx !== undefined && dw > 44 && heroImgs[heroIdx] && heroImgs[heroIdx].naturalWidth) {
      drawUncropped16x9(heroImgs[heroIdx], dx, dy, dw, dh);
      return;
    }
    // Never stretch 36x20px wall.webp micro-tiles onto medium/large cards (> 68px wide); render 1280x720 HD hero instead!
    if (dw > 68 && heroImgs.length > 0) {
      const hdHero = heroImgs[((tileId * 17 + 5) % heroImgs.length + heroImgs.length) % heroImgs.length];
      if (hdHero && hdHero.naturalWidth) {
        drawUncropped16x9(hdHero, dx, dy, dw, dh);
        return;
      }
    }
    if (wallImg.naturalWidth) {
      const col = tileId % MEDIA.cols;
      const row = Math.floor(tileId / MEDIA.cols);
      ctx.drawImage(wallImg, col * MEDIA.tile_w, row * MEDIA.tile_h, MEDIA.tile_w, MEDIA.tile_h, dx, dy, dw, dh);
    } else {
      drawUncropped16x9(heroImgs[tileId % heroImgs.length], dx, dy, dw, dh);
    }
  }

  function getWallLayout(srcTileId, dstTileId) {
    const cols = 41;
    const key = cols + ":" + srcTileId + ":" + dstTileId;
    if (wallLayoutCache.key === key) return wallLayoutCache;
    const midSlot = 20 * cols + 20;
    const dstSlot = 17 * cols + 25;
    const ids = Array.from({ length: 1611 }, (_, i) => i);
    const sIdx = ids.indexOf(clamp(srcTileId, 0, 1610));
    if (sIdx >= 0) { const t1 = ids[midSlot]; ids[midSlot] = ids[sIdx]; ids[sIdx] = t1; }
    const dIdx = ids.indexOf(clamp(dstTileId, 0, 1610));
    if (dIdx >= 0) { const t2 = ids[dstSlot]; ids[dstSlot] = ids[dIdx]; ids[dIdx] = t2; }
    const tiles = ids.map((id, slot) => ({
      id,
      gx: (slot % cols) - 20,
      gy: Math.floor(slot / cols) - 19.5,
      depth: (hash01(slot + 71) - 0.5) * 0.22,
      role: slot === midSlot ? 1 : slot === dstSlot ? 2 : 0
    }));
    wallLayoutCache.key = key;
    wallLayoutCache.tiles = tiles;
    wallLayoutCache.midTile = tiles[midSlot];
    wallLayoutCache.dstTile = tiles[dstSlot];
    return wallLayoutCache;
  }

  function renderMosaicFlightToStage(p, opts) {
    const lay = getWallLayout(opts.srcTile, opts.dstTile);
    const stage = getStageRect();
    const wideTileW = Math.min(W / 34, H / 19);
    let tileSize, camX, camY, air, centerX = W * 0.5, centerY = H * 0.5;

    if (opts.startWide) {
      const diveK = easeInOutCubic(ramp(p, 0.24, 1.0));
      tileSize = Math.exp(lerp(Math.log(wideTileW * 1.16), Math.log(stage.w), diveK));
      camX = lerp(0, lay.dstTile.gx, easeInOutCubic(ramp(p, 0.14, 0.96)));
      camY = lerp(0, lay.dstTile.gy, easeInOutCubic(ramp(p, 0.14, 0.96)));
      centerX = lerp(W * 0.5, stage.cx, diveK);
      centerY = lerp(H * 0.52, stage.cy, diveK);
      air = (1 - ramp(p, 0.72, 0.98)) * 0.85;
    } else {
      const pullOut = easeInOutCubic(ramp(p, 0.0, 0.44));
      const diveIn = easeInOutCubic(ramp(p, 0.64, 1.0));
      const midSize = Math.exp(lerp(Math.log(stage.w), Math.log(wideTileW), pullOut));
      tileSize = Math.exp(lerp(Math.log(midSize), Math.log(stage.w), diveIn));
      const panK = easeInOutCubic(ramp(p, 0.42, 0.92));
      camX = lerp(lay.midTile.gx, lay.dstTile.gx, panK);
      camY = lerp(lay.midTile.gy, lay.dstTile.gy, panK);
      centerX = lerp(stage.cx, W * 0.5, pullOut * (1 - diveIn));
      centerY = lerp(stage.cy, H * 0.52, pullOut * (1 - diveIn));
      air = ramp(p, 0.1, 0.42) * (1 - ramp(p, 0.74, 0.98));
    }

    camX += state.panX * 1.5 * air;
    camY += state.panY * 1.1 * air;

    ctx.fillStyle = "#040407";
    ctx.fillRect(0, 0, W, H);

    const diagR2 = W * W + H * H;
    const roll = Math.sin(p * Math.PI) * 0.055 * (opts.invertTilt ? -1 : 1) * air;
    const cs = Math.cos(roll), sn = Math.sin(roll);
    let targetBox = null;

    ctx.save();
    for (let i = 0; i < lay.tiles.length; i++) {
      const tile = lay.tiles[i];
      const ux = (tile.gx - camX) * tileSize;
      const uy = (tile.gy - camY) * tileSize * 0.5625;
      if (Math.abs(ux) > W * 0.85 + tileSize || Math.abs(uy) > H * 0.85 + tileSize) continue;
      const r2 = (ux * ux + uy * uy) / diagR2;
      const z = 1 + r2 * 0.4 * air + (tile.role ? 0 : tile.depth * air);
      const sx = centerX + (ux * cs - uy * sn) / z;
      const sy = centerY + (ux * sn + uy * cs) / z;
      const sw = (tileSize / z) * (1 - 0.04 * air);
      const sh = sw * 0.5625;
      if (sx + sw * 0.55 < 0 || sy + sh * 0.55 < 0 || sx - sw * 0.55 > W || sy - sh * 0.55 > H) continue;
      ctx.globalAlpha = (tile.role !== 2 && p > 0.75) ? clamp(1 - (p - 0.75) / 0.24, 0.06, 1) : 1;
      if (tile.role === 1 && opts.srcHero !== undefined) {
        drawUncropped16x9(heroImgs[opts.srcHero], sx - sw * 0.5, sy - sh * 0.5, sw, sh);
      } else if (tile.role === 2 && opts.dstHero !== undefined) {
        drawUncropped16x9(heroImgs[opts.dstHero], sx - sw * 0.5, sy - sh * 0.5, sw, sh);
        targetBox = [sx - sw * 0.5, sy - sh * 0.5, sw, sh];
      } else {
        drawWallTile(tile.id, sx - sw * 0.5, sy - sh * 0.5, sw, sh);
      }
    }
    ctx.restore();

    if (targetBox && p > 0.52) {
      ctx.save();
      ctx.strokeStyle = "rgba(230, 198, 135, " + ramp(p, 0.52, 0.82).toFixed(3) + ")";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(targetBox[0], targetBox[1], targetBox[2], targetBox[3]);
      ctx.restore();
    }

    if (opts.centerBig && air > 0.26) {
      const la = clamp((air - 0.26) / 0.52, 0, 1);
      ctx.save();
      ctx.fillStyle = "rgba(4, 4, 7, " + (0.54 * la).toFixed(3) + ")";
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = la;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const bigSz = Math.min(W * 0.18, H * 0.125);
      ctx.font = "900 " + Math.round(bigSz) + "px 'Shippori Mincho', 'Noto Serif TC', serif";
      ctx.fillStyle = "#f5f2eb";
      ctx.fillText(opts.centerBig, W * 0.5, H * 0.5);
      const lblSz = clamp(Math.min(W * 0.034, H * 0.023), 12, 23);
      ctx.font = "600 " + Math.round(lblSz) + "px 'Shippori Mincho', 'Noto Serif TC', serif";
      ctx.fillStyle = "#e6c687";
      ctx.fillText(opts.centerLabel, W * 0.5, H * 0.5 + bigSz * 0.66);
      ctx.restore();
    }
  }

  function renderAmbientBackdrop(heroIdx, alpha) {
    const img = heroImgs[heroIdx];
    if (!img || !img.naturalWidth) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    const fitW = Math.max(W, H * (16 / 9)) * 1.16;
    const fitH = fitW * 0.5625;
    drawUncropped16x9(img, (W - fitW) * 0.5 - state.panX * 14, (H - fitH) * 0.5 - state.panY * 10, fitW, fitH);
    ctx.restore();
    const rad = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.1, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.62);
    rad.addColorStop(0, "rgba(5, 5, 8, 0.55)");
    rad.addColorStop(1, "rgba(4, 4, 7, 0.96)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, W, H);
  }

  function renderUncroppedHeroStage(heroIdx, opts) {
    const o = opts || {};
    const r = getStageRect();
    const scale = o.scale || 1;
    const sw = scale === 1 ? r.w : Math.round(r.w * scale);
    const sh = scale === 1 ? r.h : Math.round(r.h * scale);
    // Keep clip-capable beats pixel-locked at (0, 0) parallax so starting/stopping the video NEVER shifts the stage frame!
    const allowParallax = o.noParallax ? 0 : 1;
    const sx = scale === 1 && !allowParallax ? r.x : Math.round(r.cx - sw * 0.5 + state.panX * 12 * allowParallax);
    const sy = scale === 1 && !allowParallax ? r.y : Math.round(r.cy - sh * 0.5 + state.panY * 8 * allowParallax);

    ctx.save();
    ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
    ctx.shadowColor = "rgba(0, 0, 0, 0.88)";
    ctx.shadowBlur = 46;
    ctx.shadowOffsetY = 14;
    ctx.fillStyle = "#07070b";
    ctx.fillRect(sx, sy, sw, sh);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
    drawUncropped16x9(heroImgs[heroIdx], sx, sy, sw, sh);
    ctx.strokeStyle = o.gold ? "rgba(230, 198, 135, 0.58)" : "rgba(245, 242, 235, 0.28)";
    ctx.lineWidth = 1;
    ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
    ctx.restore();
  }

  function renderContactRibbon(opts) {
    ctx.save();
    ctx.translate(opts.cx, opts.cy);
    ctx.rotate(opts.angle || 0);
    ctx.globalAlpha = opts.alpha === undefined ? 1 : opts.alpha;
    const cardW = opts.cardW;
    const cardH = cardW * 0.5625;
    const step = cardW + (opts.gap || 14);
    const count = Math.ceil((Math.hypot(W, H) * 1.25) / step) + 3;
    const baseIdx = Math.floor(opts.scroll);
    const frac = opts.scroll - baseIdx;

    for (let i = -count; i <= count; i++) {
      const pos = (i - frac) * step;
      const seqIdx = (((i + baseIdx) % opts.pool.length) + opts.pool.length) % opts.pool.length;
      const item = opts.pool[seqIdx];
      const x = opts.vertical ? -cardW * 0.5 : pos - cardW * 0.5;
      const y = opts.vertical ? pos - cardH * 0.5 : -cardH * 0.5;
      if (item.type === "hero") drawUncropped16x9(heroImgs[item.id], x, y, cardW, cardH);
      else drawWallTile(item.id, x, y, cardW, cardH);
      ctx.strokeStyle = "rgba(245, 242, 235, 0.14)";
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, cardW, cardH);
    }
    ctx.restore();
  }

  function drawStageWatermark(text, isGold, alpha) {
    if (alpha <= 0.01) return;
    const sz = Math.min(W * 0.15, H * 0.19);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.font = "900 " + Math.round(sz) + "px 'Shippori Mincho', 'Noto Serif TC', serif";
    ctx.fillStyle = isGold ? "#e6c687" : "#f5f2eb";
    ctx.fillText(text, W - Math.max(24, W * 0.045), H * 0.52);
    ctx.restore();
  }

  function applyFilmGrain() {
    if (!grainPattern) return;
    ctx.save();
    ctx.translate((state.t * 89) % 128, (state.t * 51) % 128);
    ctx.fillStyle = grainPattern;
    ctx.fillRect(-128, -128, W + 256, H + 256);
    ctx.restore();
  }

  const POOL_2020 = (() => {
    const hList = [4, 5, 6, 2, 3, 27, 28, 7, 0, 1, 26, 25, 8, 30, 24, 9];
    return Array.from({ length: 32 }, (_, i) => ({
      type: "hero",
      id: hList[(i * 3 + Math.floor(i / 5)) % hList.length]
    }));
  })();

  const POOL_2021 = (() => {
    const hList = [7, 25, 6, 8, 4, 5, 24, 30, 32, 9, 23, 22, 10, 11];
    return Array.from({ length: 28 }, (_, i) => ({
      type: "hero",
      id: hList[(i * 5 + Math.floor(i / 4)) % hList.length]
    }));
  })();

  const POOL_ORIGINALS = [26, 25, 24, 23, 22, 21, 19, 8, 9, 12].map((id) => ({ type: "hero", id }));
  const POOL_NIGHT = [21, 12, 13, 29, 31, 14, 18, 20].map((id) => ({ type: "hero", id }));

  function renderCoverCanvas(nowSec) {
    ctx.fillStyle = "#040407";
    ctx.fillRect(0, 0, W, H);
    renderAmbientBackdrop(23, 0.24);
    renderContactRibbon({
      cx: W * 0.75,
      cy: H * 0.5,
      angle: -0.17,
      vertical: true,
      cardW: Math.min(W * 0.25, 320),
      gap: 16,
      scroll: nowSec * 0.26,
      alpha: 0.34,
      pool: POOL_ORIGINALS
    });
    applyFilmGrain();
  }

  function renderCreditsBackdropCanvas(nowSec) {
    ctx.fillStyle = "#020205";
    ctx.fillRect(0, 0, W, H);
    const cols = W < 640 ? 4 : 7;
    const cw = W / cols;
    const ch = cw * 0.5625;
    ctx.save();
    ctx.globalAlpha = 0.055;
    for (let c = 0; c < cols; c++) {
      const speed = 14 + (c % 3) * 6;
      const offset = (nowSec * speed + c * 97) % (ch + 16);
      const rows = Math.ceil(H / (ch + 16)) + 2;
      for (let r = -1; r < rows; r++) {
        const y = r * (ch + 16) - offset;
        const x = c * cw + 6;
        const tileId = (((c * 131 + (r + Math.floor((nowSec * speed + c * 97) / (ch + 16))) * 37) % 1611) + 1611) % 1611;
        drawWallTile(tileId, x, y, cw - 12, ch);
      }
    }
    ctx.restore();

    ctx.save();
    for (let i = 0; i < 26; i++) {
      const seed = hash01(i * 19.3 + 7);
      const px = (((seed + Math.sin(nowSec * 0.25 + i) * 0.04) % 1) + 1) % 1 * W;
      const py = H - (((nowSec * (0.03 + hash01(i + 3) * 0.035) + hash01(i * 5.1)) % 1) * (H + 40)) + 20;
      const rad = 1.1 + hash01(i * 11) * 1.8;
      ctx.globalAlpha = 0.16 + 0.18 * Math.sin(nowSec * 1.7 + i);
      ctx.fillStyle = i % 3 === 0 ? "#ff8da8" : "#e6c687";
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    applyFilmGrain();
  }

  function renderScene(info) {
    const t = state.t;
    const beat = info.beat;
    const runU = clamp((t - beat.tStart) / Math.max(0.05, beat.tLock - beat.tStart), 0, 1);
    const lockU = clamp((t - beat.tLock) / Math.max(0.1, beat.tEnd - beat.tLock), 0, 1);

    ctx.fillStyle = "#040407";
    ctx.fillRect(0, 0, W, H);

    if (beat.mode === "countdown") {
      if (t < OPENING_SYNC.blackoutStart + 0.24) {
        const r = getStageRect();
        const fadeOutEnd = OPENING_SYNC.blackoutStart + 0.22;
        const suckU = clamp(t / OPENING_SYNC.blackoutStart, 0, 1);
        ctx.save();
        for (let i = 0; i < 18; i++) {
          const cycle = ((i / 18) + suckU * 3.2) % 1;
          const dist = (1 - cycle) * Math.hypot(W, H) * 0.58;
          const ang = i * 0.72 + suckU * 2.6;
          const cw = lerp(Math.min(W * 0.22, 220), 26, cycle);
          const ch = cw * 0.5625;
          const cx = W * 0.5 + Math.cos(ang) * dist;
          const cy = H * 0.48 + Math.sin(ang) * dist * 0.62;
          ctx.globalAlpha = (1 - cycle) * 0.25 * (1 - ramp(t, OPENING_SYNC.blackoutStart - 0.15, fadeOutEnd));
          drawUncropped16x9(heroImgs[(i * 2 + info.rewindHero) % heroImgs.length], cx - cw * 0.5, cy - ch * 0.5, cw, ch);
        }
        ctx.restore();

        ctx.save();
        ctx.globalAlpha = (t < OPENING_SYNC.rewindEnd ? 0.15 : 0.23) * (1 - ramp(t, OPENING_SYNC.blackoutStart - 0.10, fadeOutEnd));
        drawUncropped16x9(heroImgs[info.rewindHero], r.x, r.y, r.w, r.h);
        ctx.restore();

        if (t > OPENING_SYNC.blackoutStart - 0.12) {
          const su = clamp((t - (OPENING_SYNC.blackoutStart - 0.12)) / 0.36, 0, 1);
          const arm = Math.sin(su * Math.PI) * Math.min(W, H) * 0.24;
          ctx.save();
          ctx.translate(W * 0.5, H * 0.45);
          ctx.rotate(-0.14);
          ctx.fillStyle = "#ffffff";
          ctx.globalAlpha = Math.sin(su * Math.PI) * 0.96;
          ctx.beginPath();
          ctx.moveTo(0, -arm);
          ctx.quadraticCurveTo(3, -3, arm * 1.18, 0);
          ctx.quadraticCurveTo(3, 3, 0, arm);
          ctx.quadraticCurveTo(-3, 3, -arm * 1.18, 0);
          ctx.quadraticCurveTo(-3, -3, 0, -arm);
          ctx.fill();
          ctx.restore();
        }
        applyFilmGrain();
        return;
      }

      if (t < OPENING_SYNC.lockAt) {
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, W, H);
        if (t >= OPENING_SYNC.beamStreak) {
          const dropU = clamp((t - OPENING_SYNC.beamStreak) / Math.max(0.02, OPENING_SYNC.lockAt - OPENING_SYNC.beamStreak), 0, 1);
          const headY = lerp(0, H * 0.46, dropU * dropU);
          const grad = ctx.createLinearGradient(0, Math.max(0, headY - H * 0.38), 0, headY);
          grad.addColorStop(0, "rgba(255, 246, 224, 0)");
          grad.addColorStop(0.7, "rgba(230, 198, 135, 0.55)");
          grad.addColorStop(1, "rgba(255, 255, 255, 0.98)");
          ctx.fillStyle = grad;
          ctx.fillRect(W * 0.5 - 2, Math.max(0, headY - H * 0.38), 4, Math.min(headY, H * 0.38));
        }
        return;
      }

      const dtSlam = t - OPENING_SYNC.lockAt;
      if (dtSlam < 0.42) {
        const beamK = 1 - dtSlam / 0.42;
        const beamW = lerp(6, Math.min(W * 0.42, 360), Math.pow(beamK, 0.55));
        const grad = ctx.createLinearGradient((W - beamW) * 0.5, 0, (W + beamW) * 0.5, 0);
        grad.addColorStop(0, "rgba(109, 243, 255, 0)");
        grad.addColorStop(0.28, "rgba(109, 243, 255, " + (0.38 * beamK).toFixed(3) + ")");
        grad.addColorStop(0.5, "rgba(255, 250, 235, " + (0.92 * beamK).toFixed(3) + ")");
        grad.addColorStop(0.72, "rgba(214, 50, 84, " + (0.45 * beamK).toFixed(3) + ")");
        grad.addColorStop(1, "rgba(214, 50, 84, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect((W - beamW) * 0.5, 0, beamW, H * 0.72);
      }

      if (dtSlam < 0.95) {
        const starK = Math.pow(1 - dtSlam / 0.95, 1.8);
        const cx = W * 0.5;
        const cy = H * 0.45;
        const flareR = Math.min(W, H) * (0.28 + 0.16 * (1 - starK));
        const rad = ctx.createRadialGradient(cx, cy, 2, cx, cy, flareR);
        rad.addColorStop(0, "rgba(255, 255, 255, " + (0.96 * starK).toFixed(3) + ")");
        rad.addColorStop(0.22, "rgba(255, 236, 179, " + (0.68 * starK).toFixed(3) + ")");
        rad.addColorStop(0.55, "rgba(214, 50, 84, " + (0.25 * starK).toFixed(3) + ")");
        rad.addColorStop(1, "rgba(5, 5, 8, 0)");
        ctx.fillStyle = rad;
        ctx.fillRect(0, 0, W, H);

        ctx.save();
        ctx.globalAlpha = starK * 0.92;
        const hLen = W * (0.46 + 0.22 * (1 - starK));
        const hGrad = ctx.createLinearGradient(cx - hLen, cy, cx + hLen, cy);
        hGrad.addColorStop(0, "rgba(255, 244, 214, 0)");
        hGrad.addColorStop(0.5, "rgba(255, 255, 255, 1)");
        hGrad.addColorStop(1, "rgba(255, 244, 214, 0)");
        ctx.fillStyle = hGrad;
        ctx.fillRect(cx - hLen, cy - 2.2, hLen * 2, 4.4);
        ctx.restore();
      }

      if (dtSlam < 1.65) {
        const waveU = clamp(dtSlam / 1.45, 0, 1);
        const rx = easeOutExpo(waveU) * Math.min(W * 0.58, 620);
        const ry = rx * 0.21;
        ctx.save();
        ctx.strokeStyle = "rgba(230, 198, 135, " + ((1 - waveU) * 0.72).toFixed(3) + ")";
        ctx.lineWidth = lerp(3.2, 0.6, waveU);
        ctx.beginPath();
        ctx.ellipse(W * 0.5, H * 0.585, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        ctx.stroke();

        for (let s = 0; s < 28; s++) {
          const ang = (s / 28) * Math.PI * 2 + 0.3;
          const sp = 0.4 + hash01(s * 7.7) * 0.8;
          const px = W * 0.5 + Math.cos(ang) * rx * sp;
          const py = H * 0.585 + Math.sin(ang) * ry * sp - easeOutExpo(waveU) * (28 + hash01(s * 3.1) * 95);
          ctx.globalAlpha = (1 - waveU) * 0.85;
          ctx.fillStyle = s % 3 === 0 ? "#6df3ff" : (s % 3 === 1 ? "#ffe699" : "#ff6b9d");
          ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
        }
        ctx.restore();
      }

      const glow = ctx.createRadialGradient(W * 0.5, H * 0.54, 10, W * 0.5, H * 0.54, Math.min(W, H) * 0.48);
      const ga = clamp(1 - dtSlam / 3.2, 0.12, 0.42);
      glow.addColorStop(0, "rgba(214, 50, 84, " + (ga * 0.45).toFixed(3) + ")");
      glow.addColorStop(0.55, "rgba(230, 198, 135, " + (ga * 0.18).toFixed(3) + ")");
      glow.addColorStop(1, "rgba(5, 5, 8, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      const lineW = W * 0.66 * easeOutExpo(dtSlam / 0.72);
      ctx.fillStyle = "rgba(230, 198, 135, 0.55)";
      ctx.fillRect((W - lineW) * 0.5, H * 0.585, lineW, 1);
      applyFilmGrain();
      return;
    }

    if (beat.mode === "wall_intro_dive") {
      if (!info.locked) {
        renderMosaicFlightToStage(runU, {
          startWide: true, srcTile: 1135, dstTile: 0, srcHero: 10, dstHero: 0,
          centerBig: "1,613", centerLabel: ui("wall1611")
        });
      } else {
        renderAmbientBackdrop(0, 0.18);
        renderUncroppedHeroStage(0, { scale: 1 });
      }
      applyFilmGrain();
      return;
    }

    if (beat.mode === "gallery_gaze") {
      renderAmbientBackdrop(1, 0.18);
      renderContactRibbon({
        cx: W * 0.5, cy: H * 0.5, angle: -0.08, vertical: false,
        cardW: Math.min(W * 0.24, 290), gap: 18,
        scroll: (info.locked ? 1 : runU) * 2.2 + lockU * 0.35, alpha: 0.16,
        pool: [{ type: "hero", id: 28 }, { type: "hero", id: 27 }, { type: "hero", id: 0 }, { type: "hero", id: 1 }]
      });
      const enterK = info.locked ? 1 : easeInOutCubic(runU);
      renderUncroppedHeroStage(1, { scale: info.locked ? 1 : (0.92 + 0.08 * enterK), alpha: 0.35 + 0.65 * enterK, noParallax: true });
      drawStageWatermark("20,000", false, info.locked ? 0.11 : 0);
      applyFilmGrain();
      return;
    }

    if (beat.mode === "editorial_frame") {
      renderAmbientBackdrop(26, 0.2);
      renderContactRibbon({
        cx: W * 0.16, cy: H * 0.5, angle: 0, vertical: true,
        cardW: Math.min(W * 0.18, 220), gap: 14,
        scroll: (runU * 2.8) + lockU * 0.4, alpha: 0.18, pool: POOL_ORIGINALS
      });
      const enterK = info.locked ? 1 : easeInOutCubic(runU);
      renderUncroppedHeroStage(26, { scale: 0.94 + 0.06 * enterK, alpha: 0.3 + 0.7 * enterK });
      applyFilmGrain();
      return;
    }

    if (beat.mode === "silver_lock") {
      renderAmbientBackdrop(2, 0.18);
      drawStageWatermark("100,000", true, info.locked ? 0.18 : 0.05);
      renderUncroppedHeroStage(2, { scale: info.locked ? 1 : 0.93 + 0.07 * easeOutExpo(runU), gold: info.locked });
      applyFilmGrain();
      return;
    }

    if (beat.mode === "vertical_columns_brake") {
      const cols = W < 640 ? 3 : 5;
      const colW = (W / cols) * 0.9;
      const scrollDist = (1 - Math.pow(1 - runU, 2.8)) * 10.5;
      for (let c = 0; c < cols; c++) {
        renderContactRibbon({
          cx: ((c + 0.5) / cols) * W, cy: H * 0.5, angle: 0, vertical: true,
          cardW: colW, gap: 12, scroll: c * 3.1 + (c % 2 === 0 ? 1 : -1) * scrollDist,
          alpha: info.locked ? 0.15 : 0.78, pool: POOL_2020
        });
      }
      if (info.locked) {
        const zK = easeOutExpo(clamp(lockU * 3.2, 0, 1));
        drawStageWatermark("300,000", true, 0.18 * zK);
        renderUncroppedHeroStage(6, { scale: zK > 0.995 ? 1 : lerp(0.5, 1.0, zK), gold: true, noParallax: true });
      }
      applyFilmGrain();
      return;
    }

    if (beat.mode === "diagonal_cross_ribbons") {
      const move = (1 - Math.pow(1 - runU, 2.5)) * 7.2 + lockU * 0.35;
      const cardW = Math.min(W * 0.32, 390);
      const ribA = info.locked ? 0.15 : 0.82;
      renderContactRibbon({ cx: W * 0.5, cy: H * 0.24, angle: -0.15, vertical: false, cardW, gap: 14, scroll: move, alpha: ribA, pool: POOL_2021 });
      renderContactRibbon({ cx: W * 0.5, cy: H * 0.52, angle: 0.13, vertical: false, cardW, gap: 14, scroll: -move * 1.1 + 2.2, alpha: ribA, pool: POOL_2020 });
      renderContactRibbon({ cx: W * 0.5, cy: H * 0.8, angle: -0.15, vertical: false, cardW, gap: 14, scroll: move * 0.9 + 4.8, alpha: ribA, pool: POOL_2021 });
      if (info.locked) {
        const zK = easeOutExpo(clamp(lockU * 2.8, 0, 1));
        drawStageWatermark("613", false, 0.14 * zK);
        renderUncroppedHeroStage(7, { scale: lerp(0.75, 1.0, zK), alpha: zK });
      }
      applyFilmGrain();
      return;
    }

    if (beat.mode === "counter_horizontal_duality") {
      const cardW = Math.min(W * 0.36, 440);
      const ribA = info.locked ? 0.13 : 0.84;
      const sc = runU * 5.2 + lockU * 0.25;
      renderContactRibbon({ cx: W * 0.5, cy: H * 0.33, angle: -0.05, vertical: false, cardW, gap: 16, scroll: sc, alpha: ribA, pool: POOL_ORIGINALS });
      renderContactRibbon({ cx: W * 0.5, cy: H * 0.69, angle: -0.05, vertical: false, cardW, gap: 16, scroll: -sc + 3, alpha: ribA, pool: POOL_ORIGINALS });
      if (info.locked) renderUncroppedHeroStage(30, { scale: 1.0, noParallax: true });
      applyFilmGrain();
      return;
    }

    if (beat.mode === "shutter_align") {
      renderAmbientBackdrop(32, 0.16);
      const r = getStageRect();
      const bands = 6;
      const snapK = info.locked ? 1 : easeInOutCubic(runU);
      for (let i = 0; i < bands; i++) {
        const by = r.y + (i / bands) * r.h;
        const bh = r.h / bands + 1;
        const dx = (1 - snapK) * (i % 2 === 0 ? 1 : -1) * W * 0.22;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, by, W, bh);
        ctx.clip();
        drawUncropped16x9(heroImgs[32], r.x + dx, r.y, r.w, r.h);
        ctx.restore();
      }
      if (info.locked) {
        ctx.strokeStyle = "rgba(245, 242, 235, 0.3)";
        ctx.lineWidth = 1;
        ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      }
      applyFilmGrain();
      return;
    }

    if (beat.mode === "glory_duo") {
      renderAmbientBackdrop(9, 0.22);
      const r = getStageRect();
      ctx.save();
      ctx.globalAlpha = 0.34;
      drawUncropped16x9(heroImgs[9], r.x - r.w * 0.14, r.y - r.h * 0.05, r.w * 0.86, r.h * 0.86);
      ctx.restore();
      renderUncroppedHeroStage(23, { scale: info.locked ? 1 : 0.94 + 0.06 * runU });
      applyFilmGrain();
      return;
    }

    if (beat.mode === "cosmos_pull_million") {
      if (!info.locked) {
        renderMosaicFlightToStage(runU, {
          startWide: false, srcTile: 982, dstTile: 1135, srcHero: 23, dstHero: 10,
          centerBig: "1,000,000", centerLabel: ui("wall1M")
        });
      } else {
        renderAmbientBackdrop(11, 0.22);
        const flare = ctx.createRadialGradient(W * 0.5, H * 0.48, 10, W * 0.5, H * 0.48, Math.hypot(W, H) * 0.5);
        flare.addColorStop(0, "rgba(230, 198, 135, 0.2)");
        flare.addColorStop(1, "rgba(230, 198, 135, 0)");
        ctx.fillStyle = flare;
        ctx.fillRect(0, 0, W, H);
        drawStageWatermark("1,000,000", true, 0.2);
        renderUncroppedHeroStage(10, { scale: 1, gold: true, noParallax: true });
      }
      applyFilmGrain();
      return;
    }

    if (beat.mode === "nocturnal_strip") {
      renderAmbientBackdrop(31, 0.18);
      renderContactRibbon({
        cx: W * 0.86, cy: H * 0.5, angle: 0.04, vertical: true,
        cardW: Math.min(W * 0.2, 240), gap: 14, scroll: runU * 3.8 + lockU * 0.6, alpha: 0.34, pool: POOL_NIGHT
      });
      renderUncroppedHeroStage(31, { scale: info.locked ? 1 : 0.93 + 0.07 * runU, noParallax: true });
      applyFilmGrain();
      return;
    }

    if (beat.mode === "abyssal_reveal") {
      renderAmbientBackdrop(19, 0.22);
      const sea = ctx.createLinearGradient(0, 0, 0, H);
      sea.addColorStop(0, "rgba(7, 30, 52, 0.32)");
      sea.addColorStop(1, "rgba(4, 9, 20, 0.5)");
      ctx.fillStyle = sea;
      ctx.fillRect(0, 0, W, H);
      renderUncroppedHeroStage(15, { scale: info.locked ? 1 : 0.94 + 0.06 * runU, gold: info.locked, noParallax: true });
      applyFilmGrain();
      return;
    }

    if (beat.mode === "wall_return_dive") {
      if (!info.locked) {
        renderMosaicFlightToStage(runU, {
          startWide: false, invertTilt: true, srcTile: 1548, dstTile: 1579, srcHero: 15, dstHero: 16,
          centerBig: "8 YEARS", centerLabel: ui("wall8Y")
        });
      } else {
        renderAmbientBackdrop(16, 0.2);
        renderUncroppedHeroStage(16, { scale: 1, gold: true, noParallax: true });
      }
      applyFilmGrain();
      return;
    }

    if (beat.mode === "finale_lock") {
      renderAmbientBackdrop(17, 0.22);
      drawStageWatermark("1,200,000", true, info.locked ? 0.22 : 0.06);
      renderUncroppedHeroStage(17, { scale: 1, gold: true, alpha: 1 - state.outroBlackAlpha, noParallax: true });
      applyFilmGrain();
      if (state.outroBlackAlpha > 0.002) {
        ctx.save();
        ctx.globalAlpha = state.outroBlackAlpha;
        ctx.fillStyle = "#020205";
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }
  }

  // Build & Sync Scrolling Chronicle End-Credits + Frosted Feathered 『微熱』 MV Slot
  function buildCreditsRollDOM() {
    if (!els.creditsTrack) return;
    const lang = getLang();
    const eras = CREDITS_ERAS_I18N[lang] || CREDITS_ERAS_I18N.zh;
    let html = "";
    html += '<div class="rc-credits-header">';
    html += '  <div class="rc-credits-kicker">' + escapeHtml(ui("creditsKicker")) + '</div>';
    html += '  <h2 class="rc-credits-main-title">' + escapeHtml(ui("creditsTitle")) + '</h2>';
    html += '  <div class="rc-credits-subtitle">' + escapeHtml(ui("creditsSubtitle")) + '</div>';
    html += '  <div class="rc-credits-song-pill">' + escapeHtml(ui("creditsSongPill")) + '</div>';
    html += '</div>';

    eras.forEach((group) => {
      html += '<div class="rc-credits-era-block">';
      html += '  <div class="rc-credits-era-title">' + escapeHtml(group.era) + '</div>';
      group.items.forEach((row) => {
        html += '  <div class="rc-credits-row">';
        html += '    <div class="rc-credits-dt">' + escapeHtml(row[0]) + '</div>';
        html += '    <div class="rc-credits-ev">' + row[1] + '</div>';
        html += '  </div>';
      });
      html += '</div>';
    });

    html += '<div class="rc-credits-cast-block">';
    html += '  <div class="rc-credits-cast-item"><span class="rc-credits-cast-role">' + escapeHtml(ui("castRoleVoice")) + '</span><span class="rc-credits-cast-name">' + escapeHtml(ui("castNameVoice")) + '</span></div>';
    html += '  <div class="rc-credits-cast-item"><span class="rc-credits-cast-role">' + escapeHtml(ui("castRoleSong")) + '</span><span class="rc-credits-cast-name">' + escapeHtml(ui("castNameSong")) + '</span></div>';
    html += '  <div class="rc-credits-cast-item"><span class="rc-credits-cast-role">' + escapeHtml(ui("castRoleRecord")) + '</span><span class="rc-credits-cast-name">' + escapeHtml(ui("castNameRecord")) + '</span></div>';
    html += '  <div class="rc-credits-cast-item"><span class="rc-credits-cast-role">' + escapeHtml(ui("castRoleDedicate")) + '</span><span class="rc-credits-cast-name rc-credits-robosa-line"><img class="rc-credits-robosa-icon" src="/assets/oshi/mascots/mascot_02_robosa.svg" alt=""><span>' + escapeHtml(ui("castNameDedicate")) + '</span></span></div>';
    html += '</div>';

    html += '<div class="rc-credits-coda" id="rcCreditsCoda">';
    html += '  <div class="rc-coda-mv-slot" id="rcCodaMvSlot" aria-hidden="true"></div>';
    html += '  <h3 class="rc-credits-coda-title">' + escapeHtml(ui("codaTitle")) + '</h3>';
    html += '  <div class="rc-credits-coda-sub">' + escapeHtml(ui("codaSub")) + '</div>';
    html += '</div>';

    els.creditsTrack.innerHTML = html;
    syncFinaleMvPosition();
  }

  function getCreditsMinScrollY() {
    if (!els.creditsTrack || !els.creditsViewport) return -2000;
    const vh = els.creditsViewport.clientHeight || H;
    const slotEl = document.getElementById("rcCodaMvSlot");
    const codaEl = document.getElementById("rcCreditsCoda");
    const subEl = codaEl && codaEl.querySelector(".rc-credits-coda-sub");
    if (slotEl && subEl) {
      const blockTop = slotEl.offsetTop;
      const blockBottom = subEl.offsetTop + subEl.offsetHeight;
      const blockMid = (blockTop + blockBottom) * 0.5;
      return Math.min(0, vh * 0.49 - blockMid);
    }
    if (codaEl) {
      const codaVisualH = codaEl.offsetHeight - vh * 0.42;
      const codaCenter = codaEl.offsetTop + Math.max(220, codaVisualH) * 0.50;
      return Math.min(0, vh * 0.50 - codaCenter);
    }
    const th = els.creditsTrack.offsetHeight || 2400;
    return Math.min(0, -(th - vh * 0.72));
  }

  function syncFinaleMvPosition() {
    if (!els.finaleMvStage || state.phase !== "ended") return;
    const slot = document.getElementById("rcCodaMvSlot");
    const vp = els.creditsViewport;
    if (!slot || !vp) return;

    const vpH = vp.clientHeight || H;
    const slotRect = slot.getBoundingClientRect();
    const gateRect = els.finale.getBoundingClientRect();
    const slotCenterInGate = (slotRect.top - gateRect.top) + slotRect.height * 0.5;

    // As #rcCodaMvSlot rises from below viewport toward center, smoothly lock #rcFinaleMvStage 1:1 onto #rcCodaMvSlot
    // so it NEVER overlaps #rcCreditsCoda's title or Enter button!
    const revealK = smoothstep(clamp((vpH * 1.10 - slotCenterInGate) / Math.max(120, vpH * 0.62), 0, 1));
    const targetY = lerp(vpH * 0.42, slotCenterInGate, revealK);
    const alpha = lerp(0.16, 1.0, revealK);
    const blurPx = lerp(8, 0, revealK);
    const scale = lerp(0.95, 1.0, revealK);

    els.finaleMvStage.style.top = targetY.toFixed(1) + "px";
    els.finaleMvStage.style.opacity = alpha.toFixed(3);
    els.finaleMvStage.style.filter = blurPx > 0.15 ? ("blur(" + blurPx.toFixed(2) + "px)") : "none";
    els.finaleMvStage.style.transform = "translate3d(-50%, -50%, 0) scale(" + scale.toFixed(4) + ")";
  }

  function applyCreditsTransform() {
    if (!els.creditsTrack) return;
    els.creditsTrack.style.transform = "translate3d(0, " + state.creditsScrollY.toFixed(1) + "px, 0)";
    syncFinaleMvPosition();
  }

  function applyStaticUiTexts() {
    const lang = getLang();
    if (els.coverCode) els.coverCode.textContent = ui("coverCode");
    if (els.coverTitle) els.coverTitle.textContent = ui("coverTitle");
    if (els.coverLead) els.coverLead.textContent = ui("coverLead");
    if (els.enterBtn) els.enterBtn.textContent = ui("btnPlayIntro");
    if (els.skipCoverBtn) els.skipCoverBtn.textContent = ui("btnSkipCover");
    if (els.topIdent) els.topIdent.textContent = ui("topIdent");
    if (els.flowBtn) els.flowBtn.textContent = state.hold ? ui("btnHolding") : ui("btnFlowing");
    if (els.soundBtn) els.soundBtn.textContent = state.muted ? ui("btnSoundOff") : ui("btnSoundOn");
    if (els.nextZoneTopBtn) els.nextZoneTopBtn.textContent = ui(W < 560 ? "btnNextZoneTopShort" : "btnNextZoneTop");
    if (els.subsLbl) els.subsLbl.textContent = ui("lblSubscribers");
    if (els.vodLbl) els.vodLbl.textContent = ui("lblArchive");
    if (els.evaSub) els.evaSub.textContent = ui("originSub");
    if (els.evaTitle) els.evaTitle.innerHTML = ui("originTitleHtml");
    if (els.hint) els.hint.textContent = ui("spatialHint");
    if (els.dockNowPlaying) els.dockNowPlaying.textContent = ui("dockNowPlaying");
    if (els.dockAutoHint) els.dockAutoHint.textContent = ui("dockAutoHint");
    if (els.creditsPauseBtn) els.creditsPauseBtn.textContent = state.creditsPaused ? ui("btnResumeScroll") : ui("btnPauseScroll");
    if (els.restartBtn) els.restartBtn.textContent = ui("btnReplay");

    overlay.querySelectorAll("[data-rc-lang]").forEach((btn) => {
      const on = btn.dataset.rcLang === lang;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", String(on));
    });

    state.lastFormattedTitle = "";
    state.lastSubText = "";
    buildCreditsRollDOM();
    if (state.phase === "ended") applyCreditsTransform();
    if (state.overlayActive) updateUI(evaluateTimeline(state.t));
  }

  function setPhase(p) {
    const prev = state.phase;
    state.phase = p;
    els.cover.hidden = p !== "cover";
    if (p === "ended") {
      els.finale.hidden = false;
      els.finale.classList.remove("prewarming");
      state.creditsPaused = false;
      if (els.creditsPauseBtn) {
        els.creditsPauseBtn.textContent = ui("btnPauseScroll");
        els.creditsPauseBtn.classList.remove("active-hold");
      }
      buildCreditsRollDOM();
      const vh = (els.creditsViewport && els.creditsViewport.clientHeight) || H;
      state.creditsScrollY = vh * 0.54;
      applyCreditsTransform();
      requestAnimationFrame(() => els.finale.classList.add("active"));
      stopVoiceClip();
      startFinaleMvDeck(false);
      return;
    }

    els.finale.classList.remove("active", "prewarming");
    els.finale.hidden = true;
    state.finalePrewarmed = false;
    clearTimeout(state.finaleAutoExitTimer);
    if (prev === "ended") {
      state.finaleSongActive = false;
      state.currentBgmVid = "";
      state.bgmStarted = false;
      if (ytFinaleReady && ytFinalePlayer && ytFinalePlayer.pauseVideo) {
        try { ytFinalePlayer.pauseVideo(); } catch {}
      }
    }
    if (p !== "flowing") {
      stopVoiceClip();
      if (p === "cover" && ytBgmReady && ytBgmPlayer && ytBgmPlayer.pauseVideo) {
        try { ytBgmPlayer.pauseVideo(); } catch {}
      }
    }
  }

  function warpToTime(sec) {
    stopVoiceClip();
    state.bgmClock.active = false;
    state.t = clamp(sec, 0, TOTAL_DURATION - 0.05);
    state.lastLockedBeatId = "";
    state.lastClunkIdx = -1;
    if (state.phase === "cover" || state.phase === "ended") setPhase("flowing");
    state.lastTs = performance.now();
    const info = evaluateTimeline(state.t);
    updateUI(info);
    renderScene(info);
  }

  function startPlaybackFromZero() {
    ensureAudio();
    ensureAssetsLoaded();
    ensureYouTubeApi();
    state.t = 0;
    state.hold = false;
    state.bgmStarted = false;
    state.currentBgmVid = "";
    state.lastLockedBeatId = "";
    state.lastClunkIdx = -1;
    state.blackoutSnapped = false;
    state.originSlammed = false;
    state.outroBlackAlpha = 0;
    setPhase("flowing");
    startOpeningGlorySync();
    state.lastTs = performance.now();
    els.hint.classList.add("show");
    setTimeout(() => els.hint.classList.remove("show"), 5000);
  }

  function openIntroOverlay(autoPlay) {
    ensureAssetsLoaded();
    overlay.hidden = false;
    overlay.classList.remove("is-dissolving");
    document.body.classList.add("rc-intro-active");
    state.overlayActive = true;
    resize();
    applyStaticUiTexts();

    if (autoPlay) {
      startPlaybackFromZero();
    } else {
      state.t = 0;
      state.hold = false;
      setPhase("cover");
      updateUI(evaluateTimeline(0));
      // Preload only the lightweight BGM player on the Cover Gate so mobile tap starts audio synchronously!
      ensureYouTubeApi(false);
    }

    cancelAnimationFrame(state.rafId);
    state.lastTs = performance.now();
    state.rafId = requestAnimationFrame(loop);
  }

  function completeAndEnterZone() {
    try {
      localStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {}
    stopAllMedia();
    state.overlayActive = false;
    cancelAnimationFrame(state.rafId);
    overlay.classList.add("is-dissolving");
    document.body.classList.remove("rc-intro-active");

    // Clean ?intro=1 query param if present so refresh goes directly to Talent Zone
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.has("intro")) {
        u.searchParams.delete("intro");
        history.replaceState(null, "", u.pathname + (u.search ? u.search : "") + u.hash);
      }
    } catch {}

    setTimeout(() => {
      if (!state.overlayActive) {
        overlay.hidden = true;
        overlay.classList.remove("is-dissolving");
      }
    }, 840);
  }

  // Event Bindings
  els.enterBtn.addEventListener("click", startPlaybackFromZero);
  els.skipCoverBtn.addEventListener("click", completeAndEnterZone);
  els.nextZoneTopBtn.addEventListener("click", completeAndEnterZone);
  els.restartBtn.addEventListener("click", startPlaybackFromZero);

  els.flowBtn.addEventListener("click", () => {
    state.hold = !state.hold;
    state.lastTs = performance.now();
    if (state.hold) {
      stopVoiceClip();
      if (ytBgmReady && ytBgmPlayer && ytBgmPlayer.pauseVideo) {
        try { ytBgmPlayer.pauseVideo(); } catch {}
      }
    } else if (state.phase === "flowing") {
      syncBgmTrack();
    }
    updateUI(evaluateTimeline(state.t));
  });

  els.soundBtn.addEventListener("click", () => {
    ensureAudio();
    state.muted = !state.muted;
    els.soundBtn.textContent = state.muted ? ui("btnSoundOff") : ui("btnSoundOn");
    [ytVoicePlayer, ytBgmPlayer, ytFinalePlayer].forEach((pl) => {
      if (!pl) return;
      try {
        if (state.muted || (IS_MOBILE_SINGLE_AUDIO && (pl === ytVoicePlayer || pl === ytFinalePlayer))) pl.mute();
        else pl.unMute();
      } catch {}
    });
  });

  overlay.addEventListener("click", (e) => {
    const langBtn = e.target.closest("[data-rc-lang]");
    if (langBtn) {
      const nextLang = langBtn.dataset.rcLang;
      if (window.TALENT_I18N && typeof window.TALENT_I18N.setLang === "function") {
        window.TALENT_I18N.setLang(nextLang);
      } else {
        try { localStorage.setItem("holodocchi.talent.lang", nextLang); } catch {}
        applyStaticUiTexts();
      }
    }
  });

  if (window.TALENT_I18N && typeof window.TALENT_I18N.onChange === "function") {
    window.TALENT_I18N.onChange(() => {
      if (state.overlayActive) applyStaticUiTexts();
    });
  }

  if (els.finale) {
    els.finale.addEventListener("wheel", (e) => {
      if (state.phase !== "ended") return;
      e.preventDefault();
      e.stopPropagation();
      const minY = getCreditsMinScrollY();
      const maxY = H * 0.62;
      state.creditsScrollY = clamp(state.creditsScrollY - e.deltaY * 0.85, minY, maxY);
      state.creditsUserHoldUntil = performance.now() + 1800;
      applyCreditsTransform();
    }, { passive: false });
  }

  if (els.creditsViewport) {
    els.creditsViewport.addEventListener("pointerdown", (e) => {
      if (state.phase !== "ended") return;
      if (e.target.closest("button, a")) return;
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

  overlay.addEventListener("wheel", (e) => {
    if (!state.overlayActive || state.phase === "cover" || state.phase === "ended") return;
    e.preventDefault();
    state.bgmClock.active = false;
    stopVoiceClip();
    const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * 0.015;
    state.t = clamp(state.t + delta, 0, TOTAL_DURATION - 0.1);
    state.drag = { wheel: true };
    clearTimeout(state.wheelResumeTimer);
    state.wheelResumeTimer = setTimeout(() => {
      state.drag = null;
      state.lastTs = performance.now();
    }, 650);
    updateUI(evaluateTimeline(state.t));
  }, { passive: false });

  overlay.addEventListener("pointermove", (e) => {
    if (!state.overlayActive) return;
    state.pointerX = (e.clientX / Math.max(1, W)) - 0.5;
    state.pointerY = (e.clientY / Math.max(1, H)) - 0.5;
    if (state.drag && !state.drag.wheel) {
      const dx = e.clientX - state.drag.startX;
      state.t = clamp(state.drag.startT + (dx / Math.max(1, W)) * 38, 0, TOTAL_DURATION - 0.1);
      updateUI(evaluateTimeline(state.t));
    }
  });

  overlay.addEventListener("pointerdown", (e) => {
    if (!state.overlayActive || state.phase === "cover" || state.phase === "ended") return;
    if (e.target.closest("button, a, header, .rc-horizon-compass, .rc-live-stage-box")) return;
    ensureAudio();
    // If mobile browser is still waiting for audio unlock at t=0, use this tap to start BGM synchronously without canceling beat-sync!
    if (state.bgmClock.active && !state.bgmClock.playing && state.t < 0.1 && ytBgmReady && ytBgmPlayer && ytBgmPlayer.playVideo) {
      try {
        if (!state.muted) ytBgmPlayer.unMute();
        ytBgmPlayer.setVolume(state.muted ? 0 : 58);
        ytBgmPlayer.seekTo(OPENING_SYNC.ytStart, true);
        ytBgmPlayer.playVideo();
      } catch {}
      return;
    }
    stopVoiceClip();
    state.bgmClock.active = false;
    state.drag = { wheel: false, startX: e.clientX, startT: state.t };
    try { overlay.setPointerCapture(e.pointerId); } catch {}
  });

  overlay.addEventListener("pointerup", (e) => {
    if (!state.drag || state.drag.wheel) return;
    const moved = Math.abs(e.clientX - state.drag.startX);
    state.drag = null;
    state.lastTs = performance.now();
    if (moved < 5) {
      state.hold = !state.hold;
      if (state.hold) stopVoiceClip();
      updateUI(evaluateTimeline(state.t));
    }
  });

  overlay.addEventListener("pointercancel", () => { state.drag = null; });

  window.addEventListener("keydown", (e) => {
    if (!state.overlayActive) return;
    if (e.key === "Escape") {
      completeAndEnterZone();
      return;
    }
    if (state.phase === "cover") return;
    if (state.phase === "ended") {
      if (e.code === "Space" && e.target.tagName !== "BUTTON") {
        e.preventDefault();
        if (els.creditsPauseBtn) els.creditsPauseBtn.click();
      }
      return;
    }
    if (e.code === "Space" && e.target.tagName !== "BUTTON") {
      e.preventDefault();
      els.flowBtn.click();
    } else if (e.key === "ArrowRight") {
      warpToTime(state.t + 5);
    } else if (e.key === "ArrowLeft") {
      warpToTime(state.t - 5);
    }
  });

  function loop(now) {
    if (!state.overlayActive) return;
    const rawDt = (now - state.lastTs) / 1000;
    const dt = (state.lastTs > 0 && rawDt > 0) ? Math.min(0.08, rawDt) : 0.0167;
    state.panX += (state.pointerX - state.panX) * 0.08;
    state.panY += (state.pointerY - state.panY) * 0.08;

    if (state.phase === "flowing" && !state.hold && !state.drag) {
      let synced = false;
      if (state.bgmClock.active && state.t < BEATS[0].tEnd) {
        let handled = false;
        if (ytBgmReady && ytBgmPlayer && ytBgmPlayer.getPlayerState && ytBgmPlayer.getCurrentTime) {
          try {
            const pState = ytBgmPlayer.getPlayerState();
            const rawYt = ytBgmPlayer.getCurrentTime();
            if (pState === 1 && rawYt >= 0 && rawYt < 24) {
              if (!state.bgmClock.playing || Math.abs(rawYt - state.bgmClock.lastRawYt) > 0.0005) {
                if (!state.bgmClock.playing) {
                  state.bgmClock.playing = true;
                  state.bgmClock.smoothYt = rawYt;
                }
                state.bgmClock.lastRawYt = rawYt;
                state.bgmClock.lastRawAt = now;
              }
              const predictedYt = state.bgmClock.lastRawYt + Math.min(0.35, (now - state.bgmClock.lastRawAt) / 1000);
              const err = predictedYt - state.bgmClock.smoothYt;
              if (Math.abs(err) > 0.28) state.bgmClock.smoothYt = predictedYt;
              else state.bgmClock.smoothYt += dt + err * 0.35;
              const mappedT = clamp(state.bgmClock.smoothYt - OPENING_SYNC.ytStart, 0, BEATS[0].tEnd + 0.05);
              state.t = Math.max(state.t, mappedT);
              if (state.t >= BEATS[0].tEnd) state.bgmClock.active = false;
              synced = true;
              handled = true;
            }
          } catch {}
        }
        if (!handled) {
          if (now - state.bgmClock.waitStartAt < 8500) synced = true;
          else state.bgmClock.active = false;
        }
      }

      if (!synced && state.activeClipBeatId && state.ytVoiceShowing && ytVoiceReady && ytVoicePlayer && ytVoicePlayer.getCurrentTime) {
        const curBeat = findBeat(state.t);
        if (curBeat.id === state.activeClipBeatId && curBeat.clip) {
          try {
            const ytPos = ytVoicePlayer.getCurrentTime();
            if (ytPos >= curBeat.clip.start - 0.3 && ytPos <= curBeat.clip.end + 0.8) {
              const mappedT = curBeat.tLock + Math.max(0, ytPos - curBeat.clip.start);
              if (mappedT >= state.t - 0.12) {
                state.t = Math.min(curBeat.tEnd, mappedT);
                synced = true;
              }
              if (ytPos >= curBeat.clip.end - 0.08) {
                stopVoiceClip();
                if (curBeat.id === "b15") {
                  state.t = TOTAL_DURATION;
                  setPhase("ended");
                } else {
                  state.t = curBeat.tEnd + 0.01;
                }
                synced = true;
              }
            }
          } catch {}
        }
      }

      if (!synced) state.t += dt;
      if (state.t >= TOTAL_DURATION) {
        state.t = TOTAL_DURATION;
        setPhase("ended");
      }
    } else if (state.phase === "ended") {
      if (!state.creditsPaused && !state.creditsDrag && now >= state.creditsUserHoldUntil) {
        const minY = getCreditsMinScrollY();
        if (state.creditsScrollY > minY) {
          // ~44px/sec scroll arrives at Coda around ~74s of the 130s Official MV, leaving 55s to enjoy the feathered MV climax!
          state.creditsScrollY = Math.max(minY, state.creditsScrollY - dt * 44);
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

  // First-visit routing check
  function checkInitialEntry() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("skip_intro") === "1") return;
    if (params.get("intro") === "1") {
      openIntroOverlay(false);
      return;
    }
    // Deep link to specific tab/game/search bypasses intro so user reaches target view immediately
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

  window.RobocoChronicleIntro = {
    replay: () => openIntroOverlay(true),
    openGate: () => openIntroOverlay(false),
    enterZone: completeAndEnterZone,
    warpToTime,
    resetFirstVisit: () => {
      try { localStorage.removeItem(INTRO_SEEN_KEY); } catch {}
      openIntroOverlay(false);
    }
  };

  checkInitialEntry();
})();
