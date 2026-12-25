(() => {
  "use strict";

  const STORAGE_KEY = "holodocchi.talent.lang";

  function detectLang() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "zh" || saved === "ja" || saved === "en") return saved;
    } catch {}
    const list = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language || "zh-TW"];
    for (const raw of list) {
      const lc = String(raw || "").toLowerCase().trim();
      if (lc === "ja" || lc.startsWith("ja-")) return "ja";
      if (lc === "zh" || lc.startsWith("zh-")) return "zh";
      if (lc === "en" || lc.startsWith("en-")) return "en";
    }
    return "en";
  }

  const DICT = {
    zh: {
      // Shared / Oshi Hub
      oshiTitle: "推し專區",
      oshiEyebrow: "HOLODOCCHI OSHI ARCHIVE",
      gen2Live: "JP 2期生 · 已開館",
      gen0Live: "JP 0期生 · 已開館",
      gen0Soon: "JP 0期生 · 籌備中",
      ayameSub: "百鬼綾目 · 百鬼組集散地",
      ayameStatsLine: "427 場繁中直播 · 65 款遊戲 · 10 首歌曲",
      robocoSub: "蘿蔔子 · 電池君充電站",
      robocoStatsLine: "1,611 場繁中直播 · 175 款遊戲 · 45 首歌曲",
      comingSoon: "即將開館",
      enterZone: "進入專區 →",
      stayTuned: "敬請期待",
      moreTalents: "更多成員專區陸續籌備中",

      // Hero
      zoneEyebrow: "百鬼組集散地 · HOLOLIVE JP 2期生",
      energyBtn: "✦ 補充百鬼能量",
      energyKicker: "✦ 百鬼能量補給",
      watchNow: "立即觀看 →",
      rerollEnergy: "再補一次",
      close: "關閉",
      statStreams: "直播存檔",
      statYears: "收錄年份",
      statHours: "累計時長",
      statSongs: "原創＆翻唱",
      statTracks: "歌回曲目",
      statGames: "遊戲櫃",
      unitStream: "場",
      unitSong: "首",
      unitGame: "款",
      officialSite: "官方特設網站 ↗",
      countdownDays: "倒數 {n} 天",
      countdownToday: "就是今天！",
      subPending: "字幕製作中",
      liveBadge: "LIVE 直播中",
      upcomingBadge: "即將開播",
      watchingNow: "{n} 人觀看中",
      scheduledAt: "預定 {time} 開播",

      // Tabs & Search
      tabOverview: "精選總覽",
      tabAll: "全部直播",
      tabMusic: "音樂＆歌回",
      tabGames: "遊戲櫃",
      tabPrograms: "雜談・企劃・連動",
      tabNonlive: "非直播＆Shorts",
      tabVisits: "串門子紀錄",
      tabVoices: "語音一覽",
      voiceAll: "全部",
      voiceAsmr: "ASMR・耳語",
      voiceMilestone: "生日・週年紀念",
      voiceSituation: "情境・季節・連動",
      voiceShopBtn: "官方商店 ↗",
      voiceCreditPrefix: "整理來源",
      voiceSourcePost: "原整理貼文 ↗",
      searchPlaceholder: "搜尋標題、遊戲、連動成員或曲目…",
      songSearchPlaceholder: "在 {n} 首歌回曲目中搜歌名或原唱…",

      // Links & Actions
      viewAll: "查看全部 →",
      viewAllMusic: "查看全部音樂 →",
      viewAllGames: "查看全部 {n} 款遊戲 →",
      backToGames: "← 返回全部遊戲櫃",
      startFromEp1: "▶ 從 #1 開始追劇",
      watchShort: "觀看 →",
      loadMore: "載入更多（還有 {n} 場）",
      sortDesc: "排序：最新 → 最舊",
      sortAsc: "排序：最舊 → 最新",
      sortCount: "按集數最多",
      sortRecent: "按最近遊玩",
      sortOldest: "按最早遊玩",
      viewSetlist: "🎵 查看本場歌單（{n} 首）→",
      setlistModalMeta: "歌回曲目（{n} 首）· {date}",
      openFullVod: "前往完整 VOD →",
      listenStreamOnly: "🎧 純聽本場 →",
      listenAllKaraoke: "🎧 純聽全部歌回 →",
      openYoutube: "在 YouTube 開啟 ↗",
      watchWithSub: "前往 HoloDocchi 帶繁中字幕觀看 →",
      trackPreviewMeta: "歌回單曲試聽 · 從 {time} 開始",
      epCount: "{n} 集",
      epTotalMeta: "共 {n} 集 · {from} ～ {to} · {genre}",
      searchSummary: "搜尋「{q}」找到 {n} 筆結果",
      searchEmpty: "找不到符合「{q}」的內容。",
      filterEmpty: "目前篩選條件下沒有符合的直播。",

      // Filters
      allYears: "全部年份",
      allTypes: "全部類型",
      allZatsudan: "全部雜談",
      allCollabs: "全部連動",
      subZatsudan: "雜談回 ({n})",
      subEvent: "紀念＆特別企劃 ({n})",
      subCollab: "連動回 ({n})",
      cat_game: "遊戲實況",
      cat_zatsudan: "雜談",
      cat_singing: "歌回＆Live",
      cat_event: "紀念＆企劃",
      genre_all: "全部類型",
      genre_fps: "FPS／射擊",
      genre_horror: "恐怖靈異",
      genre_nintendo: "任天堂／寶可夢",
      genre_sandbox: "Minecraft／沙盒",
      genre_party: "派對／多人",
      genre_action: "動作／RPG",
      genre_survival: "生存建造",
      genre_indie: "獨立／小品",
      genre_other: "其他遊戲",
      series_long: "長篇系列",
      series_short: "短期遊玩",
      series_single: "單回試玩",
      mvOriginalMeta: "原創曲 MV",
      mvCoverMeta: "翻唱曲 Cover",
      carouselPrev: "向左滑動",
      carouselNext: "向右滑動",
      moreTabs: "查看更多分頁",
      searchEmptyHint: "找不到符合「{q}」的內容，試試看其他關鍵字（如：{examples}）。",
      searchGamesHead: "🎮 相關遊戲系列（{n}）",
      searchSongsHead: "🎵 符合的歌回曲目（{n}）",
      searchSongsSub: "點擊直接跳轉開唱秒數",
      playAtTime: "▶ {time} 播放",
      zhVodShort: "繁中 VOD",
      searchMvHead: "🎤 頻道原創＆翻唱 MV（{n}）",
      searchVodsHead: "📺 直播存檔 VOD（{n}）",
      songSearchEmpty: "在 {total} 首已收錄歌回曲目中找不到「{q}」。",
      secOriginalSongs: "原創曲 MV ({n})",
      secCoverSongs: "翻唱曲 Cover ({n})",
      secKaraokeLive: "歌回＆3D Live ({n})",
      secSpecialVideos: "特別影片 ({n})",
      secShorts: "YouTube Shorts ({n})",
      nonliveSpecialMeta: "非直播特別影片",
      nonliveSpecialBadge: "特別影片",
      nonliveChannelTag: "頻道非直播",
      visitsLoading: "載入成員串門子紀錄中…",
      visitsDirAria: "串門子方向",
      visitsFilterAria: "篩選成員",
      visitsIncomingTab: "誰來過她的台 ({n})",
      visitsOutgoingTab: "她去誰的台 ({n})",
      visitsToChannel: "前往 {ch}",
      visitsOtherChannel: "其他頻道",
      visitsMemberFallback: "成員",
      visitsAllFilter: "全部 ({n})",
      visitsIncomingSummary: "共整理 {n} 則成員來訪留言（跨 {vids} 場直播）· 點擊直接跳到該瞬間",
      visitsOutgoingSummary: "共整理 {n} 則外出串門子留言（跨 {vids} 場直播）· 點擊直接跳到該瞬間",
      visitsOutgoingPending: "目前尚未索引到她前往其他成員頻道的留言紀錄，隨全站 VOD 成員留言補齊會自動出現。",
      visitsOutgoingEmpty: "目前尚無外出串門子紀錄。",
      visitsFilterEmpty: "沒有符合條件的串門子留言。",
      loadZoneError: "載入專區資料失敗：{msg}",
    },
    ja: {
      oshiTitle: "推しアーカイブ",
      oshiEyebrow: "HOLODOCCHI OSHI ARCHIVE",
      gen2Live: "JP 2期生 · 公開中",
      gen0Live: "JP 0期生 · 公開中",
      gen0Soon: "JP 0期生 · 準備中",
      ayameSub: "百鬼あやめ · 百鬼組アーカイブ",
      ayameStatsLine: "配信 427 本 · ゲーム 65 タイトル · 楽曲 10 曲",
      robocoSub: "ロボ子さん · ろぼさー充電ステーション",
      robocoStatsLine: "配信 1,611 本 · ゲーム 175 タイトル · 楽曲 45 曲",
      comingSoon: "まもなく公開",
      enterZone: "ページを開く →",
      stayTuned: "Coming Soon",
      moreTalents: "他メンバーの専用ページも順次準備中",

      zoneEyebrow: "百鬼組アーカイブ · HOLOLIVE JP 2期生",
      energyBtn: "✦ 百鬼エネルギー補充",
      energyKicker: "✦ 百鬼エネルギー補充",
      watchNow: "今すぐ見る →",
      rerollEnergy: "もう一回",
      close: "閉じる",
      statStreams: "配信アーカイブ",
      statYears: "収録期間",
      statHours: "総配信時間",
      statSongs: "オリジナル＆歌ってみた",
      statTracks: "歌枠セトリ曲",
      statGames: "ゲーム一覧",
      unitStream: "本",
      unitSong: "曲",
      unitGame: "作",
      officialSite: "公式特設サイト ↗",
      countdownDays: "あと {n} 日",
      countdownToday: "本日開催！",
      subPending: "字幕準備中",
      liveBadge: "LIVE 配信中",
      upcomingBadge: "配信予定",
      watchingNow: "{n} 人視聴中",
      scheduledAt: "{time} 開始予定",

      tabOverview: "おすすめ",
      tabAll: "すべての配信",
      tabMusic: "音楽・歌枠",
      tabGames: "ゲーム一覧",
      tabPrograms: "雑談・企画・コラボ",
      tabNonlive: "動画・Shorts",
      tabVisits: "遊びに来た履歴",
      tabVoices: "ボイス一覧",
      voiceAll: "すべて",
      voiceAsmr: "ASMR・ささやき",
      voiceMilestone: "誕生日・周年記念",
      voiceSituation: "シチュ・季節・コラボ",
      voiceShopBtn: "公式ショップ ↗",
      voiceCreditPrefix: "リスト参考",
      voiceSourcePost: "元ポスト ↗",
      searchPlaceholder: "タイトル、ゲーム名、コラボ相手、曲名で検索…",
      songSearchPlaceholder: "{n} 曲の歌枠セトリから曲名・原曲で検索…",

      viewAll: "すべて見る →",
      viewAllMusic: "音楽一覧を見る →",
      viewAllGames: "全 {n} タイトルを見る →",
      backToGames: "← ゲーム一覧に戻る",
      startFromEp1: "▶ #1 から見る",
      watchShort: "視聴 →",
      loadMore: "もっと見る（残り {n} 本）",
      sortDesc: "並び順：新しい順",
      sortAsc: "並び順：古い順",
      sortCount: "本数が多い順",
      sortRecent: "最近プレイした順",
      sortOldest: "古い順",
      viewSetlist: "🎵 セトリを見る（{n} 曲）→",
      setlistModalMeta: "セットリスト（{n} 曲）· {date}",
      openFullVod: "本編アーカイブへ →",
      listenStreamOnly: "🎧 この歌枠を聴く →",
      listenAllKaraoke: "🎧 歌枠を連続再生 →",
      openYoutube: "YouTube で開く ↗",
      watchWithSub: "HoloDocchi で字幕付き視聴 →",
      trackPreviewMeta: "歌枠プレビュー · {time} から再生",
      epCount: "{n} 本",
      epTotalMeta: "全 {n} 本 · {from} ～ {to} · {genre}",
      searchSummary: "「{q}」の検索結果：{n} 件",
      searchEmpty: "「{q}」に一致する項目が見つかりませんでした。",
      filterEmpty: "条件に一致する配信はありません。",

      allYears: "すべて",
      allTypes: "すべて",
      allZatsudan: "すべての雑談",
      allCollabs: "すべてのコラボ",
      subZatsudan: "雑談 ({n})",
      subEvent: "記念・企画 ({n})",
      subCollab: "コラボ ({n})",
      cat_game: "ゲーム",
      cat_zatsudan: "雑談",
      cat_singing: "歌枠・Live",
      cat_event: "記念・企画",
      genre_all: "すべて",
      genre_fps: "FPS",
      genre_horror: "ホラー",
      genre_nintendo: "任天堂・ポケモン",
      genre_sandbox: "Minecraft・サンドボックス",
      genre_party: "パーティー・マルチ",
      genre_action: "アクション・RPG",
      genre_survival: "サバイバル",
      genre_indie: "インディー",
      genre_other: "その他",
      series_long: "シリーズ",
      series_short: "短期プレイ",
      series_single: "単発",
      mvOriginalMeta: "オリジナル MV",
      mvCoverMeta: "歌ってみた Cover",
      carouselPrev: "前へスクロール",
      carouselNext: "次へスクロール",
      moreTabs: "他のタブを見る",
      searchEmptyHint: "「{q}」に一致する項目が見つかりませんでした。別のキーワード（例：{examples}）をお試しください。",
      searchGamesHead: "🎮 関連ゲームシリーズ（{n}）",
      searchSongsHead: "🎵 一致した歌枠楽曲（{n}）",
      searchSongsSub: "クリックで歌唱開始位置へジャンプ",
      playAtTime: "▶ {time} 再生",
      zhVodShort: "字幕付き VOD",
      searchMvHead: "🎤 オリジナル＆歌ってみた MV（{n}）",
      searchVodsHead: "📺 配信アーカイブ VOD（{n}）",
      songSearchEmpty: "収録済み {total} 曲の歌枠セトリから「{q}」は見つかりませんでした。",
      secOriginalSongs: "オリジナル楽曲 ({n})",
      secCoverSongs: "歌ってみた ({n})",
      secKaraokeLive: "歌枠＆3D Live ({n})",
      secSpecialVideos: "特別動画 ({n})",
      secShorts: "YouTube Shorts ({n})",
      nonliveSpecialMeta: "特別動画",
      nonliveSpecialBadge: "特別動画",
      nonliveChannelTag: "動画コンテンツ",
      visitsLoading: "メンバーのチャット訪問履歴を読み込み中…",
      visitsDirAria: "訪問の方向",
      visitsFilterAria: "メンバーで絞り込み",
      visitsIncomingTab: "配信に来たメンバー ({n})",
      visitsOutgoingTab: "遊びに行った配信 ({n})",
      visitsToChannel: "{ch} の配信へ",
      visitsOtherChannel: "他チャンネル",
      visitsMemberFallback: "メンバー",
      visitsAllFilter: "すべて ({n})",
      visitsIncomingSummary: "メンバーからのコメント {n} 件（計 {vids} 配信）· クリックでその瞬間へジャンプ",
      visitsOutgoingSummary: "他枠への訪問コメント {n} 件（計 {vids} 配信）· クリックでその瞬間へジャンプ",
      visitsOutgoingPending: "他メンバー枠へのコメント履歴はまだ索引されていません。VOD チャットデータの追加に伴い自動反映されます。",
      visitsOutgoingEmpty: "他枠への訪問履歴はまだありません。",
      visitsFilterEmpty: "条件に一致する訪問コメントはありません。",
      loadZoneError: "データの読み込みに失敗しました：{msg}",
    },
    en: {
      oshiTitle: "Oshi Archive",
      oshiEyebrow: "HOLODOCCHI OSHI ARCHIVE",
      gen2Live: "JP Gen 2 · Live",
      gen0Live: "JP Gen 0 · Live",
      gen0Soon: "JP Gen 0 · Coming Soon",
      ayameSub: "Nakiri Ayame · Nakirigumi Hub",
      ayameStatsLine: "427 Streams · 65 Games · 10 Music Videos",
      robocoSub: "Robocosan · Robosa Charging Station",
      robocoStatsLine: "1,611 Streams · 175 Games · 45 Music Videos",
      comingSoon: "Coming Soon",
      enterZone: "Enter Archive →",
      stayTuned: "Stay Tuned",
      moreTalents: "More Talent Archives Coming Soon",

      zoneEyebrow: "NAKIRIGUMI HUB · HOLOLIVE JP GEN 2",
      energyBtn: "✦ Recharge Nakirium",
      energyKicker: "✦ Daily Nakirium Dose",
      watchNow: "Watch Now →",
      rerollEnergy: "Another One",
      close: "Close",
      statStreams: "Streams",
      statYears: "Years",
      statHours: "Total Hours",
      statSongs: "Music Videos",
      statTracks: "Setlist Tracks",
      statGames: "Games",
      unitStream: "",
      unitSong: "",
      unitGame: "",
      officialSite: "Official Site ↗",
      countdownDays: "In {n} days",
      countdownToday: "Today!",
      subPending: "Subtitling",
      liveBadge: "LIVE NOW",
      upcomingBadge: "UPCOMING",
      watchingNow: "{n} watching",
      scheduledAt: "Starts {time}",

      tabOverview: "Overview",
      tabAll: "All Streams",
      tabMusic: "Music & Karaoke",
      tabGames: "Games",
      tabPrograms: "Talk & Collabs",
      tabNonlive: "Videos & Shorts",
      tabVisits: "Member Visits",
      tabVoices: "Voice Packs",
      voiceAll: "All",
      voiceAsmr: "ASMR & Whisper",
      voiceMilestone: "Birthday & Anniv.",
      voiceSituation: "Situation & Collab",
      voiceShopBtn: "Official Shop ↗",
      voiceCreditPrefix: "Curated by",
      voiceSourcePost: "Source Post ↗",
      searchPlaceholder: "Search titles, games, collabs, or songs…",
      songSearchPlaceholder: "Search {n} karaoke tracks by song or artist…",

      viewAll: "View All →",
      viewAllMusic: "All Music →",
      viewAllGames: "All {n} Games →",
      backToGames: "← Back to Games",
      startFromEp1: "▶ Start from #1",
      watchShort: "Watch →",
      loadMore: "Load More ({n} left)",
      sortDesc: "Sort: Newest",
      sortAsc: "Sort: Oldest",
      sortCount: "Most Episodes",
      sortRecent: "Recently Played",
      sortOldest: "Earliest First",
      viewSetlist: "🎵 Setlist ({n} tracks) →",
      setlistModalMeta: "Setlist ({n} tracks) · {date}",
      openFullVod: "Open Full VOD →",
      listenStreamOnly: "🎧 Listen Only →",
      listenAllKaraoke: "🎧 Listen All Karaoke →",
      openYoutube: "Open on YouTube ↗",
      watchWithSub: "Watch with Subtitles on HoloDocchi →",
      trackPreviewMeta: "Karaoke Preview · starts at {time}",
      epCount: "{n} eps",
      epTotalMeta: "{n} episodes · {from} – {to} · {genre}",
      searchSummary: '{n} results for "{q}"',
      searchEmpty: 'No matches found for "{q}".',
      filterEmpty: "No streams match the current filters.",

      allYears: "All Years",
      allTypes: "All",
      allZatsudan: "All Talk",
      allCollabs: "All Collabs",
      subZatsudan: "Talk ({n})",
      subEvent: "Events ({n})",
      subCollab: "Collabs ({n})",
      cat_game: "Gaming",
      cat_zatsudan: "Talk",
      cat_singing: "Karaoke & Live",
      cat_event: "Events",
      genre_all: "All",
      genre_fps: "FPS",
      genre_horror: "Horror",
      genre_nintendo: "Nintendo / Pokémon",
      genre_sandbox: "Minecraft / Sandbox",
      genre_party: "Party / Multi",
      genre_action: "Action / RPG",
      genre_survival: "Survival",
      genre_indie: "Indie",
      genre_other: "Other",
      series_long: "Series",
      series_short: "Short Run",
      series_single: "One-Shot",
      mvOriginalMeta: "Original MV",
      mvCoverMeta: "Cover MV",
      carouselPrev: "Scroll left",
      carouselNext: "Scroll right",
      moreTabs: "More tabs",
      searchEmptyHint: 'No matches found for "{q}". Try keywords like: {examples}.',
      searchGamesHead: "🎮 Related Game Series ({n})",
      searchSongsHead: "🎵 Matching Karaoke Tracks ({n})",
      searchSongsSub: "Click to jump directly to the song timestamp",
      playAtTime: "▶ Play {time}",
      zhVodShort: "Subtitled VOD",
      searchMvHead: "🎤 Original & Cover MVs ({n})",
      searchVodsHead: "📺 Stream Archives ({n})",
      songSearchEmpty: 'No tracks matching "{q}" among {total} indexed karaoke songs.',
      secOriginalSongs: "Original Songs ({n})",
      secCoverSongs: "Cover Songs ({n})",
      secKaraokeLive: "Karaoke & Live ({n})",
      secSpecialVideos: "Special Videos ({n})",
      secShorts: "Shorts ({n})",
      nonliveSpecialMeta: "Special Video",
      nonliveSpecialBadge: "Special",
      nonliveChannelTag: "Uploaded Video",
      visitsLoading: "Loading member chat visits…",
      visitsDirAria: "Visit direction",
      visitsFilterAria: "Filter by member",
      visitsIncomingTab: "Visited Her Stream ({n})",
      visitsOutgoingTab: "Streams She Visited ({n})",
      visitsToChannel: "At {ch}",
      visitsOtherChannel: "another channel",
      visitsMemberFallback: "Member",
      visitsAllFilter: "All ({n})",
      visitsIncomingSummary: "{n} member chat messages across {vids} streams · click to jump to timestamp",
      visitsOutgoingSummary: "{n} outgoing chat visits across {vids} streams · click to jump to timestamp",
      visitsOutgoingPending: "No outgoing member chat visits indexed yet; entries appear automatically as VOD chat archives expand.",
      visitsOutgoingEmpty: "No outgoing member visits yet.",
      visitsFilterEmpty: "No member visits match the selected filter.",
      loadZoneError: "Failed to load archive data: {msg}",
    },
  };

  const SUBTAG_I18N = {
    "一般歌回": { ja: "歌枠", en: "Karaoke" },
    "耐久／接力": { ja: "耐久・リレー", en: "Endurance / Relay" },
    "3D LIVE／紀念": { ja: "3D LIVE・記念", en: "3D Live" },
    "生日／週年": { ja: "誕生日・周年", en: "Birthday / Anniversary" },
    "新衣裝／3D": { ja: "新衣装・3D", en: "New Outfit / 3D" },
    "同時視聽": { ja: "同時視聴", en: "Watchalong" },
    "凸待": { ja: "凸待ち", en: "Call-In" },
    "特別企劃": { ja: "特別企画", en: "Special" },
    "日常閒聊": { ja: "雑談", en: "Free Talk" },
    "貓咪日常": { ja: "猫トーク", en: "Cats" },
    "吃播／晩酌": { ja: "晩酌・食レポ", en: "Drinks & Food" },
    "朝活": { ja: "朝活", en: "Morning Talk" },
    "ASMR／助眠": { ja: "ASMR・睡眠導入", en: "ASMR & Sleep" },
    "料理／開箱": { ja: "料理・開封", en: "Cooking & Unboxing" },
    "慶祝回顧": { ja: "振り返り", en: "Recap" },
    "工商／企劃": { ja: "案件・企画", en: "Sponsored" },
    "家族趣事": { ja: "家族トーク", en: "Family Talk" },
    "單人實況": { ja: "ソロ", en: "Solo" },
    "多人連動": { ja: "コラボ", en: "Collab" },
    "大賽／活動": { ja: "大会・イベント", en: "Tournament" },
    "初見": { ja: "初見プレイ", en: "First Play" },
  };

  const GAME_I18N = {
    "valorant": { ja: "VALORANT", en: "VALORANT" },
    "minecraft": { ja: "Minecraft", en: "Minecraft" },
    "apex": { ja: "Apex Legends", en: "Apex Legends" },
    "mario-kart": { ja: "マリオカート 8DX / ワールド", en: "Mario Kart 8DX / World" },
    "among-us": { ja: "Among Us", en: "Among Us" },
    "fall-guys": { ja: "Fall Guys", en: "Fall Guys" },
    "vcr-rust": { ja: "VCR RUST / RUST", en: "VCR RUST / RUST" },
    "splatoon": { ja: "スプラトゥーン", en: "Splatoon" },
    "hologta": { ja: "ホロGTA (GTA V)", en: "holoGTA (GTA V)" },
    "resident-evil": { ja: "バイオハザード", en: "Resident Evil" },
    "repo": { ja: "R.E.P.O.", en: "R.E.P.O." },
    "monster-hunter": { ja: "モンスターハンター", en: "Monster Hunter" },
    "papers-please": { ja: "Papers, Please", en: "Papers, Please" },
    "pokemon": { ja: "ポケモン", en: "Pokémon" },
    "mario-tennis": { ja: "マリオテニス", en: "Mario Tennis" },
    "fast-food-sim": { ja: "Fast Food Simulator", en: "Fast Food Simulator" },
    "dave-the-diver": { ja: "デイヴ・ザ・ダイバー", en: "DAVE THE DIVER" },
    "mahjong": { ja: "雀魂・麻雀", en: "Mahjong Soul" },
    "7dtd": { ja: "7 Days to Die", en: "7 Days to Die" },
    "street-fighter-6": { ja: "ストリートファイター6", en: "Street Fighter 6" },
    "animal-crossing": { ja: "あつまれ どうぶつの森", en: "Animal Crossing" },
  };

  function localizeSubTag(tag) {
    if (currentLang === "zh") return tag;
    const hit = SUBTAG_I18N[tag];
    return (hit && hit[currentLang]) || tag;
  }

  function localizeGameName(gameId, zhName) {
    if (currentLang === "zh") return zhName;
    const hit = GAME_I18N[gameId];
    return (hit && hit[currentLang]) || zhName;
  }

  let currentLang = detectLang();
  const listeners = new Set();

  function t(key, vars = {}) {
    const table = DICT[currentLang] || DICT.zh;
    let str = table[key] ?? DICT.zh[key] ?? key;
    Object.keys(vars).forEach((k) => {
      str = str.replaceAll(`{${k}}`, String(vars[k]));
    });
    return str;
  }

  function setLang(lang) {
    if (!DICT[lang] || lang === currentLang) return;
    currentLang = lang;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {}
    document.documentElement.lang = lang === "zh" ? "zh-Hant" : lang;
    applyStaticDom();
    listeners.forEach((fn) => fn(currentLang));
  }

  function applyStaticDom() {
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.dataset.i18n;
      if (key) el.textContent = t(key);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.dataset.i18nPlaceholder;
      if (key) el.placeholder = t(key);
    });
    document.querySelectorAll("[data-lang-btn]").forEach((btn) => {
      const on = btn.dataset.langBtn === currentLang;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-pressed", String(on));
    });
  }

  function mountSwitcher() {
    const topbar = document.querySelector(".client-topbar");
    if (!topbar || document.getElementById("tzLangSwitcher")) return;
    const wrap = document.createElement("div");
    wrap.id = "tzLangSwitcher";
    wrap.className = "tz-lang-switcher";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", "Language");
    wrap.innerHTML = `
      <button type="button" class="tz-lang-btn" data-lang-btn="zh">繁中</button>
      <button type="button" class="tz-lang-btn" data-lang-btn="ja">日本語</button>
      <button type="button" class="tz-lang-btn" data-lang-btn="en">EN</button>
    `;
    wrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-lang-btn]");
      if (btn) setLang(btn.dataset.langBtn);
    });
    const status = topbar.querySelector(".top-status");
    if (status) topbar.insertBefore(wrap, status);
    else topbar.appendChild(wrap);
    applyStaticDom();
  }

  window.TALENT_I18N = {
    getLang: () => currentLang,
    setLang,
    t,
    localizeSubTag,
    localizeGameName,
    onChange: (fn) => listeners.add(fn),
    applyStaticDom,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountSwitcher);
  } else {
    mountSwitcher();
  }
})();
