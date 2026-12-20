/* Automatic 3-language UI localization (zh / ja / en) for HoloDocchi Music & VOD Setlist.
 * Detects browser language automatically via navigator.languages (no manual switcher).
 */
(function (root) {
  "use strict";

  // Apply persisted theme immediately (CSP-safe, zero inline script)
  try {
    const savedTheme = typeof localStorage !== "undefined" ? localStorage.getItem("holodocchi.music.theme") : null;
    if (savedTheme === "dark" || savedTheme === "light") {
      document.documentElement.dataset.theme = savedTheme;
    }
  } catch (_) {}

  function detectUiLang(langs) {
    if (!Array.isArray(langs) && typeof location !== "undefined" && location.search) {
      try {
        const qp = String(new URLSearchParams(location.search).get("lang") || "").toLowerCase().trim();
        if (qp === "ja" || qp.startsWith("ja-")) return "ja";
        if (qp === "zh" || qp.startsWith("zh-")) return "zh";
        if (qp === "en" || qp.startsWith("en-")) return "en";
      } catch (_) {}
    }
    const list =
      Array.isArray(langs) && langs.length > 0
        ? langs
        : typeof navigator !== "undefined"
        ? Array.isArray(navigator.languages) && navigator.languages.length > 0
          ? navigator.languages
          : [navigator.language || ""]
        : ["zh-TW"];
    for (const raw of list) {
      const lc = String(raw || "").toLowerCase().trim();
      if (!lc) continue;
      if (lc === "ja" || lc.startsWith("ja-")) return "ja";
      if (lc === "zh" || lc.startsWith("zh-")) return "zh";
      if (lc === "en" || lc.startsWith("en-")) return "en";
    }
    return "en";
  }

  const STRINGS = {
    zh: {
      backToList: "返回列表",
      backShort: "列表",
      themeToDark: "切換深色模式",
      themeToLight: "切換淺色模式",
      searchPlaceholder: "搜尋成員、歌名、原唱、動畫名或別名…",
      docchiStream: "Docchi 歌回",
      docchiAll: "Docchi 全站",
      docchiStreamTitle: "隨機挑一場歌回從頭聽",
      docchiAllTitle: "跨場隨機連播全站單曲",
      tabStreams: "場次列表",
      tabSongs: "歌曲版本",
      typeKaraoke: "歌回",
      type3dLive: "3D Live",
      memberAll: "成員：全部",
      memberOne: "成員：{name}",
      memberMany: "成員：{count} 人（{mode}）",
      memberModeOr: "任一",
      memberModeAnd: "共同",
      memberModeOrBtn: "任一成員",
      memberModeAndBtn: "共同出場",
      memberFilterPlaceholder: "快速篩選成員名稱…",
      memberDone: "完成",
      memberGroupAll: "全部",
      memberNoMatch: "沒有符合的成員",
      sortLabel: "排序",
      sortLatest: "最新",
      sortOldest: "最舊",
      recentTitle: "近期聆聽",
      recentClear: "清除本機紀錄",
      recentClearedToast: "已清除本機近期聆聽紀錄",
      randomFiltered: "隨機聽這批結果（{count} 個版本）",
      shareList: "分享清單",
      emptyTitle: "找不到符合條件的歌回或歌曲",
      emptyDesc: "試試看更換關鍵字、原唱或清除類型篩選。",
      resetFilters: "重設篩選",
      summaryAll: "共收錄 {streams} 場可公開嵌入音樂直播，{songs} 首不重複歌曲",
      summaryFiltered: "{parts}：找到 {streams} 場、{songs} 首不重複歌曲",
      summaryKeyword: "關鍵字「{q}」",
      summaryMemberOne: "成員「{name}」",
      summaryMemberMany: "{mode}「{names}」",
      playSongs: "純聽歌開播",
      trackCount: "{count} 首",
      expandAllTracks: "展開全部 {count} 首",
      collapseTracks: "收合歌單",
      versionCount: "{count} 個演唱版本",
      autoplayGateMsg: "瀏覽器暫停了自動播放，點擊即可繼續純聽歌連播。",
      autoplayResume: "繼續播放",
      autoSkipActive: "純聽歌跳雜談中",
      autoSkipManual: "本首無曲尾時間（不自動跳）",
      selectSongPrompt: "選擇一首歌曲開始播放",
      originalArtist: "原唱：{artist}",
      sungBy: "演唱：{singers}",
      modeSiteNewest: "連播：全站最新",
      modeChannelNewest: "連播：同頻道",
      modeStopAfter: "連播：播完停止",
      modeRandomStream: "連播：隨機整場",
      modeRandomTrack: "連播：跨場隨機歌曲",
      miniModeSiteNewest: "全站最新連播",
      miniModeChannelNewest: "同頻道連播",
      miniModeStopAfter: "播完停止",
      miniModeRandomStream: "隨機整場",
      miniModeRandomTrack: "跨場隨機",
      miniModeFilteredRandom: "搜尋結果隨機",
      shareTrack: "分享單曲",
      shareStream: "分享整場",
      shareX: "分享",
      shareXTitle: "分享目前歌曲到 X（手機開啟系統分享）",
      shareXAria: "分享到 X",
      shareListTitle: "分享這份歌單清單到 X（手機開啟系統分享）",
      shareListAria: "分享清單到 X",
      minimize: "縮小",
      minimizeTitle: "縮小為迷你播放器（邊聽邊找歌）",
      minimizeAria: "縮小為迷你播放器",
      pocketBtn: "聽歌",
      pocketBtnTitle: "Apple Music 風格專注聽歌畫面（保持螢幕喚醒）",
      pocketBtnAria: "開啟專注聽歌畫面",
      pocketClose: "離開專注聽歌畫面",
      tabSetlist: "歌單",
      tabDetails: "摘要與雜談",
      tabClips: "剪片",
      setlistHeading: "本場歌單",
      setlistMeta: "共 {total} 首（{playable} 首支援自動跳雜談）",
      followCurrent: "回到目前歌曲",
      noSummary: "（本場尚無摘要）",
      talksHeading: "雜談章節",
      talksClipOnly: "僅看有剪片段落",
      talksEmpty: "本場沒有獨立雜談章節（或目前篩選無結果）。",
      clipsHeading: "相關剪片",
      noAutoSkipWarn: "曲尾未確認（不自動跳轉）",
      copiedTrackLink: "已複製單曲分享連結",
      copiedStreamLink: "已複製整場分享連結",
      modeSwitched: "連播模式：{mode}",
      autoSkippedTo: "自動跳過雜談 → {title}",
      streamNotFound: "找不到此場歌單資料，已返回列表",
      noRandomStream: "目前沒有可隨機播放的歌回",
      noRandomTrack: "目前沒有可隨機播放的曲目",
      noFilteredTrack: "目前搜尋結果沒有可自動連播的曲目",
      startFilteredRandom: "開始隨機播放這批搜尋結果（共 {count} 個版本）",
      stopStreamCompleted: "本場歌單已播完（播完停止模式）",
      stopChannelEnd: "已播完此頻道最後一場歌回",
      stopSiteEnd: "已播完目前收錄的最後一場歌回",
      stopSingleExhausted: "目前只有一首／一場候選，已停止連播",
      stopNoCandidates: "沒有可連播的下一首候選",
      playerErrorPause: "播放器連續發生錯誤（代碼 {code}），已暫停自動略過",
      playerErrorSkip: "此影片暫時無法嵌入播放（代碼 {code}），自動跳往下一場…",
      loadError: "載入歌單索引失敗",
      playLabel: "播放",
      pauseLabel: "暫停",
      vodSetlistTab: "歌單 ({count})",
      vodChaptersTab: "章節 ({count})",
      vodChapterBadge: "章節",
      vodPrev: "上一首",
      vodNext: "下一首",
      vodSkipTalk: " Skip 雜談",
    },
    ja: {
      backToList: "一覧へ戻る",
      backShort: "一覧",
      themeToDark: "ダークモードに切替",
      themeToLight: "ライトモードに切替",
      searchPlaceholder: "メンバー・曲名・原曲・アニメ名で検索…",
      docchiStream: "Docchi 歌枠",
      docchiAll: "Docchi 全曲",
      docchiStreamTitle: "ランダムな歌枠を最初から再生",
      docchiAllTitle: "全配信からランダム連続再生",
      tabStreams: "配信一覧",
      tabSongs: "曲別バージョン",
      typeKaraoke: "歌枠",
      type3dLive: "3Dライブ",
      memberAll: "メンバー：すべて",
      memberOne: "メンバー：{name}",
      memberMany: "メンバー：{count} 名（{mode}）",
      memberModeOr: "いずれか",
      memberModeAnd: "共演",
      memberModeOrBtn: "いずれか",
      memberModeAndBtn: "共演のみ",
      memberFilterPlaceholder: "メンバー名を絞り込み…",
      memberDone: "完了",
      memberGroupAll: "すべて",
      memberNoMatch: "該当するメンバーがいません",
      sortLabel: "並び替え",
      sortLatest: "新着順",
      sortOldest: "古い順",
      recentTitle: "最近聴いた曲",
      recentClear: "履歴を消去",
      recentClearedToast: "再生履歴を消去しました",
      randomFiltered: "検索結果をシャッフル（{count} 件の歌唱）",
      shareList: "リストをシェア",
      emptyTitle: "該当する配信や曲が見つかりません",
      emptyDesc: "キーワードや絞り込み条件を変更してみてください。",
      resetFilters: "条件をリセット",
      summaryAll: "全 {streams} 配信・{songs} 曲を収録",
      summaryFiltered: "{parts}：{streams} 配信・{songs} 曲（重複除く）",
      summaryKeyword: "「{q}」",
      summaryMemberOne: "{name}",
      summaryMemberMany: "{mode}「{names}」",
      playSongs: "曲だけ再生",
      trackCount: "{count} 曲",
      expandAllTracks: "全 {count} 曲を表示",
      collapseTracks: "折りたたむ",
      versionCount: "{count} バージョン",
      autoplayGateMsg: "ブラウザの制限で自動再生が一時停止しました。クリックして再開します。",
      autoplayResume: "再生を再開",
      autoSkipActive: "雑談スキップ中",
      autoSkipManual: "終了時刻未確認（手動）",
      selectSongPrompt: "曲を選んで再生を開始",
      originalArtist: "原曲：{artist}",
      sungBy: "歌唱：{singers}",
      modeSiteNewest: "全配信（新着）",
      modeChannelNewest: "同チャンネル",
      modeStopAfter: "この配信まで",
      modeRandomStream: "ランダム配信",
      modeRandomTrack: "全曲シャッフル",
      miniModeSiteNewest: "全配信（新着）",
      miniModeChannelNewest: "同チャンネル連続",
      miniModeStopAfter: "この配信まで",
      miniModeRandomStream: "ランダム配信",
      miniModeRandomTrack: "全曲シャッフル",
      miniModeFilteredRandom: "検索結果シャッフル",
      shareTrack: "曲を共有",
      shareStream: "配信共有",
      shareX: "シェア",
      shareXTitle: "この曲を X でシェア（スマホは共有メニュー）",
      shareXAria: "X でシェア",
      shareListTitle: "このリストを X でシェア（スマホは共有メニュー）",
      shareListAria: "リストを X でシェア",
      minimize: "ミニ",
      minimizeTitle: "ミニプレーヤーに縮小",
      minimizeAria: "ミニプレーヤーに縮小",
      pocketBtn: "聴く",
      pocketBtnTitle: "集中リスニング画面（スリープ防止）",
      pocketBtnAria: "集中リスニング画面を開く",
      pocketClose: "集中リスニング画面を閉じる",
      tabSetlist: "セトリ",
      tabDetails: "概要・雑談",
      tabClips: "切り抜き",
      setlistHeading: "セットリスト",
      setlistMeta: "全 {total} 曲（{playable} 曲が雑談スキップ対応）",
      followCurrent: "再生中の曲へ",
      noSummary: "（概要なし）",
      talksHeading: "雑談チャプター",
      talksClipOnly: "切り抜きありのみ",
      talksEmpty: "雑談チャプターはありません。",
      clipsHeading: "関連切り抜き",
      noAutoSkipWarn: "終了時刻未確認（スキップなし）",
      copiedTrackLink: "曲の共有リンクをコピーしました",
      copiedStreamLink: "配信の共有リンクをコピーしました",
      modeSwitched: "連続再生：{mode}",
      autoSkippedTo: "雑談スキップ → {title}",
      streamNotFound: "配信データが見つかりませんでした",
      noRandomStream: "再生可能な歌枠がありません",
      noRandomTrack: "再生可能な曲がありません",
      noFilteredTrack: "連続再生できる曲がありません",
      startFilteredRandom: "検索結果からシャッフル再生（全 {count} 件）",
      stopStreamCompleted: "この配信のセトリを再生し終えました",
      stopChannelEnd: "このチャンネルの最後の歌枠まで再生しました",
      stopSiteEnd: "収録されている最後の歌枠まで再生しました",
      stopSingleExhausted: "候補が1曲のみのため停止しました",
      stopNoCandidates: "次に再生できる候補がありません",
      playerErrorPause: "再生エラーが続いたため一時停止しました（コード {code}）",
      playerErrorSkip: "埋め込み再生できない動画のため次へスキップします（コード {code}）",
      loadError: "セトリデータの読み込みに失敗しました",
      playLabel: "再生",
      pauseLabel: "一時停止",
      vodSetlistTab: "セトリ ({count})",
      vodChaptersTab: "チャプター ({count})",
      vodChapterBadge: "チャプター",
      vodPrev: "前の曲",
      vodNext: "次の曲",
      vodSkipTalk: " 雑談スキップ",
    },
    en: {
      backToList: "Back to List",
      backShort: "List",
      themeToDark: "Switch to Dark Mode",
      themeToLight: "Switch to Light Mode",
      searchPlaceholder: "Search member, song, artist, anime…",
      docchiStream: "Docchi Stream",
      docchiAll: "Docchi Shuffle",
      docchiStreamTitle: "Play a random karaoke stream from track 1",
      docchiAllTitle: "Shuffle tracks across all streams",
      tabStreams: "Streams",
      tabSongs: "Songs",
      typeKaraoke: "Karaoke",
      type3dLive: "3D Live",
      memberAll: "Member: All",
      memberOne: "Member: {name}",
      memberMany: "Members: {count} ({mode})",
      memberModeOr: "Any",
      memberModeAnd: "Together",
      memberModeOrBtn: "Any Member",
      memberModeAndBtn: "Together",
      memberFilterPlaceholder: "Filter members…",
      memberDone: "Done",
      memberGroupAll: "All",
      memberNoMatch: "No matching members",
      sortLabel: "Sort",
      sortLatest: "Latest",
      sortOldest: "Oldest",
      recentTitle: "Recently Played",
      recentClear: "Clear History",
      recentClearedToast: "Cleared local play history",
      randomFiltered: "Shuffle Results ({count} versions)",
      shareList: "Share List",
      emptyTitle: "No matching streams or songs",
      emptyDesc: "Try another keyword, artist, or reset filters.",
      resetFilters: "Reset Filters",
      summaryAll: "{streams} streams · {songs} unique songs",
      summaryFiltered: "{parts}: {streams} streams · {songs} unique songs",
      summaryKeyword: "\"{q}\"",
      summaryMemberOne: "{name}",
      summaryMemberMany: "{mode}: {names}",
      playSongs: "Play Songs",
      trackCount: "{count} songs",
      expandAllTracks: "Show all {count} songs",
      collapseTracks: "Collapse",
      versionCount: "{count} versions",
      autoplayGateMsg: "Autoplay was paused by your browser. Click to resume.",
      autoplayResume: "Resume",
      autoSkipActive: "Auto-Skip Talk",
      autoSkipManual: "No end time (manual)",
      selectSongPrompt: "Select a song to start playing",
      originalArtist: "Original: {artist}",
      sungBy: "Vocal: {singers}",
      modeSiteNewest: "Latest",
      modeChannelNewest: "Same Channel",
      modeStopAfter: "Stop After",
      modeRandomStream: "Random Stream",
      modeRandomTrack: "Shuffle All",
      miniModeSiteNewest: "Latest Autoplay",
      miniModeChannelNewest: "Same Channel",
      miniModeStopAfter: "Stop After Stream",
      miniModeRandomStream: "Random Stream",
      miniModeRandomTrack: "Shuffle All",
      miniModeFilteredRandom: "Shuffle Results",
      shareTrack: "Share Song",
      shareStream: "Share Stream",
      shareX: "Share",
      shareXTitle: "Share this song to X (uses system share on mobile)",
      shareXAria: "Share to X",
      shareListTitle: "Share this playlist to X (uses system share on mobile)",
      shareListAria: "Share playlist to X",
      minimize: "Mini",
      minimizeTitle: "Minimize to floating mini-player",
      minimizeAria: "Minimize to mini-player",
      pocketBtn: "Focus",
      pocketBtnTitle: "Apple Music-style Focus Listening View (Screen Awake)",
      pocketBtnAria: "Open focus listening view",
      pocketClose: "Exit focus listening view",
      tabSetlist: "Setlist",
      tabDetails: "Summary & Talk",
      tabClips: "Clips",
      setlistHeading: "Setlist",
      setlistMeta: "{total} songs ({playable} with auto-skip)",
      followCurrent: "Now Playing",
      noSummary: "(No summary available)",
      talksHeading: "Talk Chapters",
      talksClipOnly: "With clips only",
      talksEmpty: "No talk chapters available.",
      clipsHeading: "Related Clips",
      noAutoSkipWarn: "End time unverified (no auto-skip)",
      copiedTrackLink: "Copied song link",
      copiedStreamLink: "Copied stream link",
      modeSwitched: "Mode: {mode}",
      autoSkippedTo: "Skipped talk → {title}",
      streamNotFound: "Stream setlist not found",
      noRandomStream: "No streams available for random play",
      noRandomTrack: "No tracks available for shuffle",
      noFilteredTrack: "No auto-playable tracks in current results",
      startFilteredRandom: "Shuffling current results ({count} versions)",
      stopStreamCompleted: "Stream setlist finished",
      stopChannelEnd: "Reached the last stream of this channel",
      stopSiteEnd: "Reached the end of catalog",
      stopSingleExhausted: "Only 1 track available; playback stopped",
      stopNoCandidates: "No next track available",
      playerErrorPause: "Multiple playback errors (code {code}); paused",
      playerErrorSkip: "Video unavailable for embed (code {code}); skipping…",
      loadError: "Failed to load setlist index",
      playLabel: "Play",
      pauseLabel: "Pause",
      vodSetlistTab: "Setlist ({count})",
      vodChaptersTab: "Chapters ({count})",
      vodChapterBadge: "Chapter",
      vodPrev: "Prev",
      vodNext: "Next",
      vodSkipTalk: " Skip Talk",
    },
  };

  const activeLang = detectUiLang();

  function t(key, vars, langOverride) {
    const lang = langOverride || activeLang;
    const dict = STRINGS[lang] || STRINGS.en;
    let str = dict[key] !== undefined ? dict[key] : STRINGS.zh[key] || key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
      }
    }
    return str;
  }

  function applyDomI18n() {
    if (typeof document === "undefined") return;
    document.documentElement.lang = activeLang === "ja" ? "ja" : activeLang === "en" ? "en" : "zh-Hant";
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (key) el.textContent = t(key);
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      const key = el.getAttribute("data-i18n-placeholder");
      if (key) el.setAttribute("placeholder", t(key));
    });
    document.querySelectorAll("[data-i18n-title]").forEach((el) => {
      const key = el.getAttribute("data-i18n-title");
      if (key) el.setAttribute("title", t(key));
    });
    document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
      const key = el.getAttribute("data-i18n-aria");
      if (key) el.setAttribute("aria-label", t(key));
    });
  }

  const API = {
    lang: activeLang,
    detectUiLang,
    t,
    applyDomI18n,
    STRINGS,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = API;
  } else {
    root.HoloDocchiMusicI18n = API;
  }
})(typeof window !== "undefined" ? window : globalThis);
