(() => {
  "use strict";

  const STORAGE_KEY = "holodocchi.daily.lang";
  const SHARED_KEY = "holodocchi.talent.lang";
  const SUPPORTED = new Set(["zh", "ja", "en"]);

  function detectLang() {
    try {
      const q = new URLSearchParams(location.search).get("lang");
      if (q && SUPPORTED.has(q.toLowerCase())) return q.toLowerCase();
    } catch {}
    try {
      const saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(SHARED_KEY);
      if (saved && SUPPORTED.has(saved)) return saved;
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
    return "zh";
  }

  let currentLang = detectLang();

  const DICT = {
    zh: {
      htmlLang: "zh-Hant",
      locale: "zh-TW",
      loading: "正在載入 Docchi News…",
      noDigestAvailable: "目前尚無可用的 Docchi News。",
      noDisplayableContent: "這篇 Docchi News 目前沒有可顯示內容。",
      notGeneratedYet: "{day} Docchi News 尚未產生",
      loadError: "Docchi News 暫時無法載入",
      fallbackNotice: "本日尚未提供此語系翻譯，暫以繁體中文顯示。",
      chooseDate: "選擇日報日期",
      latest: "最新",
      closeCalendar: "關閉日報月曆",
      prevMonth: "上個月",
      nextMonth: "下個月",
      hasDigest: "{day}，有 Docchi News",
      noDigest: "{day}，無 Docchi News",
      todayHappened: "今天發生什麼",
      todayStories: "今日主題",
      leadStory: "今日焦點",
      topicStory: "今日話題",
      announcements: "接下來值得注意",
      categories: "主題分類",
      categoryDefault: "分類",
      coverageLabel: "本日收錄",
      coverageCount: "{n} 場直播",
      relatedStreams: "相關直播",
      moreRelatedStreams: "更多相關直播",
      sourceStreams: "來源直播",
      streamCountSuffix: "{label} {n} 場",
      openHolodocchi: "在 HoloDocchi 觀看（含字幕）→",
      openYoutube: "在 YouTube 開啟 ↗",
      streamInfoFallback: "直播資訊",
      toggleStreamInfo: "切換直播資訊",
      prevStreamCards: "上一組直播卡片",
      nextStreamCards: "下一組直播卡片",
      prevCatCards: "上一組分類直播卡片",
      nextCatCards: "下一組分類直播卡片",
      goToTopic: "前往詳細主題：{title}",
      relatedClips: "精華剪輯",
      clipCount: "{n} 支",
      viewAllClips: "查看全部 {n} 支",
      unverifiedTitle: "內部檢查：未驗證項目",
      unverifiedNote: "僅在 ?debug=1 顯示；Public 預設不呈現未驗證內容。",
      unverifiedStream: "未驗證直播",
      types: {
        merch_and_event: "活動・周邊",
        music: "音樂",
        outfit_reveal: "新衣裝",
        membership_and_schedule: "近期行程",
        collab_preview: "合作預告",
        sponsored_and_schedule: "工商・行程",
        sponsored_and_merch: "工商・商品",
        event_followup: "活動後續",
        event_schedule: "活動排程",
        event_and_merch: "活動・周邊",
        tournament: "賽事",
        merch_and_concert: "周邊・演唱會",
        year_end_schedules: "年末行程",
        member_schedules: "成員行程",
        default: "近期資訊"
      }
    },
    ja: {
      htmlLang: "ja",
      locale: "ja-JP",
      loading: "Docchi News を読み込み中…",
      noDigestAvailable: "現在閲覧可能な Docchi News はありません。",
      noDisplayableContent: "この日の Docchi News には表示できる内容がありません。",
      notGeneratedYet: "{day} の Docchi News はまだ作成されていません",
      loadError: "Docchi News を読み込めませんでした",
      fallbackNotice: "この日の日本語版は準備中のため、繁体字中国語版を表示しています。",
      chooseDate: "日付を選択",
      latest: "最新",
      closeCalendar: "カレンダーを閉じる",
      prevMonth: "前の月",
      nextMonth: "次の月",
      hasDigest: "{day}、Docchi News あり",
      noDigest: "{day}、Docchi News なし",
      todayHappened: "今日のハイライト",
      todayStories: "注目トピック",
      leadStory: "トップ記事",
      topicStory: "注目トピック",
      announcements: "今後の注目情報・告知",
      categories: "カテゴリ別",
      categoryDefault: "カテゴリ",
      coverageLabel: "本日の収録",
      coverageCount: "配信 {n} 件",
      relatedStreams: "関連配信",
      moreRelatedStreams: "その他の関連配信",
      sourceStreams: "ソース配信",
      streamCountSuffix: "{label} {n} 件",
      openHolodocchi: "HoloDocchi で視聴（字幕対応）→",
      openYoutube: "YouTube で開く ↗",
      streamInfoFallback: "配信情報",
      toggleStreamInfo: "配信情報を切り替え",
      prevStreamCards: "前の配信カード",
      nextStreamCards: "次の配信カード",
      prevCatCards: "前のカテゴリカード",
      nextCatCards: "次のカテゴリカード",
      goToTopic: "トピックへ移動：{title}",
      relatedClips: "関連切り抜き",
      clipCount: "{n} 本",
      viewAllClips: "全 {n} 本を見る",
      unverifiedTitle: "内部確認：未検証項目",
      unverifiedNote: "?debug=1 のみ表示。通常公開ページには表示されません。",
      unverifiedStream: "未検証の配信",
      types: {
        merch_and_event: "イベント・グッズ",
        music: "音楽",
        outfit_reveal: "新衣装",
        membership_and_schedule: "今後の予定",
        collab_preview: "コラボ予告",
        sponsored_and_schedule: "案件・予定",
        sponsored_and_merch: "案件・グッズ",
        event_followup: "イベント続報",
        event_schedule: "イベント予定",
        event_and_merch: "イベント・グッズ",
        tournament: "大会・トーナメント",
        merch_and_concert: "グッズ・ライブ",
        year_end_schedules: "年末スケジュール",
        member_schedules: "メンバー予定",
        default: "最新情報"
      }
    },
    en: {
      htmlLang: "en",
      locale: "en-US",
      loading: "Loading Docchi News…",
      noDigestAvailable: "No Docchi News available yet.",
      noDisplayableContent: "No displayable content in this Docchi News issue.",
      notGeneratedYet: "Docchi News for {day} is not available yet",
      loadError: "Unable to load Docchi News right now",
      fallbackNotice: "English translation for this day is coming soon — showing Traditional Chinese.",
      chooseDate: "Select Digest Date",
      latest: "Latest",
      closeCalendar: "Close calendar",
      prevMonth: "Previous month",
      nextMonth: "Next month",
      hasDigest: "{day}, Docchi News available",
      noDigest: "{day}, no Docchi News",
      todayHappened: "Today at a Glance",
      todayStories: "Top Stories",
      leadStory: "Lead Story",
      topicStory: "Featured",
      announcements: "Upcoming & Announcements",
      categories: "By Category",
      categoryDefault: "Category",
      coverageLabel: "Covered Today",
      coverageCount: "{n} streams",
      relatedStreams: "Related Streams",
      moreRelatedStreams: "More Related Streams",
      sourceStreams: "Source Streams",
      streamCountSuffix: "{label} ({n})",
      openHolodocchi: "Watch on HoloDocchi (Subtitles) →",
      openYoutube: "Watch on YouTube ↗",
      streamInfoFallback: "Stream info",
      toggleStreamInfo: "Toggle stream info",
      prevStreamCards: "Previous stream cards",
      nextStreamCards: "Next stream cards",
      prevCatCards: "Previous category cards",
      nextCatCards: "Next category cards",
      goToTopic: "Jump to story: {title}",
      relatedClips: "Related Clips",
      clipCount: "{n} clips",
      viewAllClips: "View all {n} clips",
      unverifiedTitle: "Internal Check: Unverified Items",
      unverifiedNote: "Shown only with ?debug=1; hidden from public view by default.",
      unverifiedStream: "Unverified stream",
      types: {
        merch_and_event: "Event & Merch",
        music: "Music",
        outfit_reveal: "New Outfit",
        membership_and_schedule: "Schedule",
        collab_preview: "Collab Preview",
        sponsored_and_schedule: "Sponsored & Schedule",
        sponsored_and_merch: "Sponsored & Merch",
        event_followup: "Event Follow-up",
        event_schedule: "Event Schedule",
        event_and_merch: "Event & Merch",
        tournament: "Tournament",
        merch_and_concert: "Merch & Concert",
        year_end_schedules: "Year-End Schedule",
        member_schedules: "Member Schedule",
        default: "Updates"
      }
    }
  };

  function getLang() {
    return currentLang;
  }

  function t(key, vars) {
    const table = DICT[currentLang] || DICT.zh;
    let val = table[key] ?? DICT.zh[key] ?? key;
    if (vars && typeof val === "string") {
      for (const [k, v] of Object.entries(vars)) {
        val = val.replaceAll("{" + k + "}", String(v));
      }
    }
    return val;
  }

  function announcementType(type) {
    const table = (DICT[currentLang] || DICT.zh).types || DICT.zh.types;
    const key = String(type || "").trim();
    return table[key] || table.default;
  }

  function applyStaticChrome() {
    const table = DICT[currentLang] || DICT.zh;
    document.documentElement.lang = table.htmlLang;
    const map = [
      ["dailyDigestDateHubTitle", "chooseDate"],
      ["dailyDigestDateToday", "latest"]
    ];
    for (const [id, key] of map) {
      const node = document.getElementById(id);
      if (node) node.textContent = t(key);
    }
    const ariaMap = [
      ["dailyDigestDateClose", "closeCalendar"],
      ["dailyDigestMonthPrev", "prevMonth"],
      ["dailyDigestMonthNext", "nextMonth"]
    ];
    for (const [id, key] of ariaMap) {
      const node = document.getElementById(id);
      if (node) node.setAttribute("aria-label", t(key));
    }
    document.querySelectorAll("[data-daily-lang]").forEach((btn) => {
      const active = btn.getAttribute("data-daily-lang") === currentLang;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function setLang(lang) {
    const next = String(lang || "").toLowerCase();
    if (!SUPPORTED.has(next) || next === currentLang) return;
    currentLang = next;
    try { localStorage.setItem(STORAGE_KEY, next); } catch {}
    try {
      const url = new URL(location.href);
      if (url.searchParams.has("lang")) {
        url.searchParams.set("lang", next);
        history.replaceState(null, "", url.pathname + url.search);
      }
    } catch {}
    applyStaticChrome();
    window.dispatchEvent(new CustomEvent("holodocchi:daily-lang-change", { detail: { lang: next } }));
  }

  function mountSwitcher(container) {
    if (!container || container.querySelector(".daily-lang-switcher")) return;
    const nav = document.createElement("div");
    nav.className = "daily-lang-switcher";
    nav.setAttribute("role", "group");
    nav.setAttribute("aria-label", "Language");
    const opts = [
      ["zh", "繁中"],
      ["ja", "日本語"],
      ["en", "EN"]
    ];
    for (const [code, label] of opts) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "daily-lang-btn";
      btn.setAttribute("data-daily-lang", code);
      btn.textContent = label;
      btn.addEventListener("click", () => setLang(code));
      nav.append(btn);
    }
    container.append(nav);
    applyStaticChrome();
  }

  window.HOLODOCCHI_DAILY_I18N = Object.freeze({
    getLang,
    setLang,
    t,
    announcementType,
    applyStaticChrome,
    mountSwitcher
  });
})();
