(function (global) {
  "use strict";

  const DEFAULT_CONFIG = {
    base: "https://holoviewer-daily-digest-static-assets.singlebagel.workers.dev",
    pathTemplate: "/data/daily-digest/months/{month}.json",
    i18nPathTemplate: "/data/daily-digest/months/{lang}/{month}.json"
  };

  const DEFAULT_VISIBLE = 4;
  const MAX_EXPANDED = 24;

  const UI_STRINGS = {
    zh: {
      sectionTitle: "近期動態 · Docchi News",
      fullDigestLink: "前往完整日報 ↗",
      badgeMajorAnn: "📢 重要公告",
      badgeAnn: "📢 公告",
      badgeStory: "🔥 焦點",
      badgeStream: "直播摘要",
      watchStream: "看這場直播",
      readDaily: "看當日日報",
      expandText: "展開全文",
      collapseText: "收合摘要",
      showMore: "展開更多（還有 {n} 則）",
      showLess: "收合近期動態"
    },
    ja: {
      sectionTitle: "最近の動向 · Docchi News",
      fullDigestLink: "日報トップへ ↗",
      badgeMajorAnn: "📢 重要告知",
      badgeAnn: "📢 告知",
      badgeStory: "🔥 注目トピック",
      badgeStream: "配信まとめ",
      watchStream: "この配信を見る",
      readDaily: "当日の日報を見る",
      expandText: "全文を表示",
      collapseText: "閉じる",
      showMore: "もっと見る（残り {n} 件）",
      showLess: "折りたたむ"
    },
    en: {
      sectionTitle: "Recent Highlights · Docchi News",
      fullDigestLink: "Full Daily Digest ↗",
      badgeMajorAnn: "📢 Major Notice",
      badgeAnn: "📢 Notice",
      badgeStory: "🔥 Spotlight",
      badgeStream: "Stream Recap",
      watchStream: "Watch Stream",
      readDaily: "Read Daily Digest",
      expandText: "Read more",
      collapseText: "Show less",
      showMore: "Show {n} more",
      showLess: "Show fewer"
    }
  };

  const DEMO_PRESETS = {
    roboco: {
      slug: "roboco",
      talentUrl: "https://holoviewer-talent-static-assets.singlebagel.workers.dev/data/talent/roboco.json",
      talent: {
        slug: "roboco",
        channel_id: "UCDqI2jOz0weumE8s7paEk6g",
        name_jp: "ロボ子さん",
        name_en: "Robocosan",
        name_zh: "蘿蔔子",
        nickname_zh: "高性能機器人 / 蘿蔔子",
        channel_name: "Roboco Ch. - ロボ子",
        generation: "hololive JP 0期生"
      }
    },
    ayame: {
      slug: "ayame",
      talentUrl: "https://holoviewer-talent-static-assets.singlebagel.workers.dev/data/talent/ayame.json",
      talent: {
        slug: "ayame",
        channel_id: "UC7fk0CB07ly8oSl0aqKkqFg",
        name_jp: "百鬼あやめ",
        name_en: "Nakiri Ayame",
        name_zh: "百鬼綾目",
        nickname_zh: "百鬼大小姐",
        channel_name: "Nakiri Ayame Ch. 百鬼あやめ",
        generation: "hololive JP 2期生"
      }
    },
    pekora: {
      slug: "pekora",
      talentUrl: "https://holoviewer-talent-static-assets.singlebagel.workers.dev/data/talent/pekora.json",
      talent: {
        slug: "pekora",
        channel_id: "UC1DCedRgGHBdm81E1llLhOQ",
        name_jp: "兎田ぺこら",
        name_en: "Usada Pekora",
        name_zh: "兔田佩克拉",
        nickname_zh: "族長 / 佩克拉",
        channel_name: "Pekora Ch. 兎田ぺこら",
        generation: "hololive JP 3期生"
      }
    },
    subaru: {
      slug: "subaru",
      talentUrl: "https://holoviewer-talent-static-assets.singlebagel.workers.dev/data/talent/subaru.json",
      talent: {
        slug: "subaru",
        channel_id: "UCvzGlP9oQwU--Y0r9id_jnA",
        name_jp: "大空スバル",
        name_en: "Oozora Subaru",
        name_zh: "大空昴",
        nickname_zh: "鴨鴨 / 486",
        channel_name: "Subaru Ch. 大空スバル",
        generation: "hololive JP 2期生"
      }
    },
    miko: {
      slug: "miko",
      talentUrl: "https://holoviewer-talent-static-assets.singlebagel.workers.dev/data/talent/miko.json",
      talent: {
        slug: "miko",
        channel_id: "UC-hM6YJuNYVAmUWxeIr9FeA",
        name_jp: "さくらみこ",
        name_en: "Sakura Miko",
        name_zh: "櫻巫女",
        nickname_zh: "菁英巫女 / 35",
        channel_name: "Miko Ch. さくらみこ",
        generation: "hololive JP 0期生"
      }
    }
  };

  const monthFetchCache = new Map();
  const containerStates = new WeakMap();
  let mountSeq = 0;

  function normalizeLang(lang) {
    const lc = String(lang || "").toLowerCase().trim();
    if (lc === "ja" || lc.startsWith("ja-")) return "ja";
    if (lc === "en" || lc.startsWith("en-")) return "en";
    return "zh";
  }

  function uiText(lang, key, vars) {
    const dict = UI_STRINGS[normalizeLang(lang)] || UI_STRINGS.zh;
    let out = dict[key] || UI_STRINGS.zh[key] || key;
    if (vars && typeof vars === "object") {
      Object.keys(vars).forEach((k) => {
        out = out.replace(new RegExp("\\{" + k + "\\}", "g"), String(vars[k]));
      });
    }
    return out;
  }

  function escHtml(val) {
    return String(val == null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatSafeSummaryHtml(rawText) {
    const cleaned = String(rawText == null ? "" : rawText).replace(/\r\n/g, "\n").trim();
    if (!cleaned) return "";
    const escaped = escHtml(cleaned);
    const withBold = escaped.replace(/\*\*([^*]+?)\*\*/g, "<strong>$1</strong>");
    return withBold.replace(/\*\*/g, "");
  }

  function stripMarkdownPlain(rawText) {
    return String(rawText == null ? "" : rawText)
      .replace(/\*\*([^*]+?)\*\*/g, "$1")
      .replace(/\*\*/g, "")
      .trim();
  }

  function getTaipeiYearMonth(nowInput) {
    const dt = nowInput instanceof Date ? nowInput : (nowInput ? new Date(nowInput) : new Date());
    const safeDt = Number.isNaN(dt.getTime()) ? new Date() : dt;
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Taipei",
        year: "numeric",
        month: "2-digit"
      }).formatToParts(safeDt);
      const y = parts.find((p) => p.type === "year");
      const m = parts.find((p) => p.type === "month");
      if (y && m) return `${y.value}-${m.value}`;
    } catch (_) {}
    const taipeiMs = safeDt.getTime() + 8 * 3600 * 1000;
    const u = new Date(taipeiMs);
    const yy = u.getUTCFullYear();
    const mm = String(u.getUTCMonth() + 1).padStart(2, "0");
    return `${yy}-${mm}`;
  }

  function getPreviousYearMonth(ym) {
    const match = /^(\d{4})-(\d{2})$/.exec(String(ym || "").trim());
    if (!match) return "";
    let year = Number(match[1]);
    let month = Number(match[2]) - 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
    return `${year}-${String(month).padStart(2, "0")}`;
  }

  function formatShortDate(targetDay) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(targetDay || "").trim());
    if (!m) return String(targetDay || "");
    return `${m[2]}/${m[3]}`;
  }

  function normalizeAliasToken(raw) {
    if (!raw) return "";
    let str = String(raw);
    if (typeof str.normalize === "function") {
      str = str.normalize("NFKC");
    }
    return str
      .toLowerCase()
      .replace(/兔/g, "兎")
      .replace(/櫻/g, "桜")
      .replace(/[\s\u3000・·\-_]+/g, "")
      .trim();
  }

  function escapeRegExp(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function collectMemberVideoIds(talentData) {
    const set = new Set();
    if (!talentData || typeof talentData !== "object") return set;
    const listKeys = ["vods", "all_vods", "music_videos", "non_live_videos", "recent_streams"];
    listKeys.forEach((key) => {
      const arr = talentData[key];
      if (!Array.isArray(arr)) return;
      arr.forEach((item) => {
        if (!item) return;
        if (typeof item === "string") {
          set.add(item);
          return;
        }
        const vid = item.id || item.video_id || item.videoId;
        if (vid && typeof vid === "string") set.add(vid);
      });
    });
    return set;
  }

  function collectMemberVideoTitles(talentData) {
    const map = new Map();
    if (!talentData || typeof talentData !== "object") return map;
    const listKeys = ["vods", "all_vods", "music_videos", "non_live_videos", "recent_streams"];
    listKeys.forEach((key) => {
      const arr = talentData[key];
      if (!Array.isArray(arr)) return;
      arr.forEach((item) => {
        if (!item || typeof item !== "object") return;
        const vid = item.id || item.video_id || item.videoId;
        const title = item.title || item.stream_title || item.short_title || "";
        if (vid && typeof vid === "string" && title && !map.has(vid)) {
          map.set(vid, String(title));
        }
      });
    });
    return map;
  }

  function buildMemberMatcher(talentData) {
    const talent = (talentData && talentData.talent) ? talentData.talent : (talentData || {});
    const vodSet = collectMemberVideoIds(talentData);
    const vodTitleMap = collectMemberVideoTitles(talentData);
    const exactAliases = new Set();
    const cjkChannelTokens = new Set();
    const latinChannelPrefixes = new Set();

    const rawCandidates = [
      talent.name_jp,
      talent.name_en,
      talent.name_zh,
      talent.channel_name
    ];

    if (talent.nickname_zh) {
      String(talent.nickname_zh)
        .split(/[/、,，|]+/)
        .forEach((part) => {
          const p = part.trim();
          if (p.length >= 2) rawCandidates.push(p);
        });
    }

    if (Array.isArray(talent.links)) {
      talent.links.forEach((lk) => {
        if (lk && lk.id === "youtube" && lk.label) {
          rawCandidates.push(lk.label);
        }
      });
    }

    rawCandidates.forEach((raw) => {
      const norm = normalizeAliasToken(raw);
      if (!norm) return;
      exactAliases.add(norm);
      if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(norm)) {
        if (norm.length >= 2) cjkChannelTokens.add(norm);
        ["さん", "ちゃん"].forEach((suffix) => {
          if (norm.endsWith(suffix) && norm.length - suffix.length >= 2) {
            const base = norm.slice(0, -suffix.length);
            exactAliases.add(base);
            cjkChannelTokens.add(base);
          }
        });
      } else {
        const withoutCh = norm.replace(/ch\.?(?:hololive.*)?$/, "");
        if (withoutCh.length >= 3) {
          latinChannelPrefixes.add(withoutCh);
          exactAliases.add(withoutCh);
        }
        if (withoutCh.endsWith("san") && withoutCh.length - 3 >= 4) {
          const baseLatin = withoutCh.slice(0, -3);
          exactAliases.add(baseLatin);
          latinChannelPrefixes.add(baseLatin);
        }
      }
    });

    const slug = normalizeAliasToken(talent.slug);
    if (slug.length >= 4) {
      latinChannelPrefixes.add(slug);
    }

    function matchesVideoIds(videoIds) {
      if (!vodSet.size || !Array.isArray(videoIds)) return false;
      for (let i = 0; i < videoIds.length; i += 1) {
        if (vodSet.has(videoIds[i])) return true;
      }
      return false;
    }

    function matchesMemberNames(memberNames) {
      if (!Array.isArray(memberNames) || !exactAliases.size) return false;
      for (let i = 0; i < memberNames.length; i += 1) {
        const raw = memberNames[i];
        const norm = normalizeAliasToken(raw);
        if (norm && exactAliases.has(norm)) return true;
        const subParts = String(raw || "").split(/[()（）/／]+/);
        for (let j = 0; j < subParts.length; j += 1) {
          const subNorm = normalizeAliasToken(subParts[j]);
          if (subNorm && exactAliases.has(subNorm)) return true;
        }
      }
      return false;
    }

    function matchesChannelName(channelName) {
      if (!channelName) return false;
      const norm = normalizeAliasToken(channelName);
      if (!norm) return false;
      if (exactAliases.has(norm)) return true;
      for (const tok of cjkChannelTokens) {
        if (norm.includes(tok)) return true;
      }
      const lowerRaw = String(channelName).toLowerCase();
      const compactLower = lowerRaw.replace(/\s+/g, "");
      for (const pref of latinChannelPrefixes) {
        const reWord = new RegExp("\\b" + escapeRegExp(pref) + "\\s+(?:ch|channel)\\b", "i");
        const reCompact = new RegExp("(?:^|[^a-z0-9])" + escapeRegExp(pref) + "(?:ch|channel)(?:\\.|[^a-z0-9]|$)", "i");
        if (reWord.test(lowerRaw) || reCompact.test(compactLower)) return true;
      }
      return false;
    }

    function matchesText(rawText) {
      if (!rawText) return false;
      const norm = normalizeAliasToken(rawText);
      if (!norm) return false;
      for (const tok of cjkChannelTokens) {
        if (tok.length >= 2 && norm.includes(tok)) return true;
      }
      const lowerRaw = String(rawText).toLowerCase();
      for (const pref of latinChannelPrefixes) {
        if (pref.length >= 4 && new RegExp("\\b" + escapeRegExp(pref) + "\\b", "i").test(lowerRaw)) return true;
      }
      return false;
    }

    return {
      vodSet,
      vodTitleMap,
      matchesVideoIds,
      matchesMemberNames,
      matchesChannelName,
      matchesText
    };
  }

  function pickPrimaryVideoId(videoIds, memberOwnedIds) {
    if (!Array.isArray(videoIds) || !videoIds.length) return "";
    for (let i = 0; i < videoIds.length; i += 1) {
      const vid = videoIds[i];
      if (vid && memberOwnedIds.has(vid)) return vid;
    }
    return videoIds[0] || "";
  }

  function hasSameOrSubsetVideos(vidsA, vidsB, primaryA, primaryB) {
    if (!Array.isArray(vidsA) || !Array.isArray(vidsB) || !vidsA.length || !vidsB.length) {
      return false;
    }
    const setA = new Set(vidsA);
    const setB = new Set(vidsB);
    if (setA.size === setB.size) {
      let allSame = true;
      for (const v of setA) {
        if (!setB.has(v)) {
          allSame = false;
          break;
        }
      }
      if (allSame) return true;
    }
    if (primaryA && primaryA === primaryB) {
      let aInB = true;
      for (const v of setA) {
        if (!setB.has(v)) {
          aInB = false;
          break;
        }
      }
      let bInA = true;
      for (const v of setB) {
        if (!setA.has(v)) {
          bInA = false;
          break;
        }
      }
      if (aInB || bInA) return true;
    }
    return false;
  }

  function extractMatchedItemsFromMonth(monthJson, matcher, isPreSliced) {
    if (!monthJson || typeof monthJson !== "object" || !monthJson.days) return [];
    const daysObj = monthJson.days;
    const dayKeys = Array.isArray(daysObj)
      ? daysObj.map((d) => d && d.target_day).filter(Boolean)
      : Object.keys(daysObj);

    const sortedDays = dayKeys.slice().sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
    const results = [];

    sortedDays.forEach((dayKey) => {
      const day = Array.isArray(daysObj)
        ? daysObj.find((d) => d && d.target_day === dayKey)
        : daysObj[dayKey];
      if (!day || typeof day !== "object") return;
      const targetDay = day.target_day || dayKey;

      const dayStreams = Array.isArray(day.streams) ? day.streams : [];
      const dayStories = Array.isArray(day.stories) ? day.stories : [];
      const dayAnnouncements = Array.isArray(day.announcements) ? day.announcements : [];

      const memberOwnedDayVids = new Set(matcher.vodSet);
      const matchedStreams = [];

      dayStreams.forEach((sr) => {
        if (!sr) return;
        const vid = sr.video_id || "";
        const hitTier1 = vid ? matcher.matchesVideoIds([vid]) : false;
        const hitTier2 = matcher.matchesChannelName(sr.channel_name);
        if (isPreSliced || hitTier1 || hitTier2) {
          if (vid) memberOwnedDayVids.add(vid);
          if (sr.verification_status !== "unverified" && (sr.summary || sr.public_summary)) {
            matchedStreams.push(sr);
          }
        }
      });

      const annCards = [];
      dayAnnouncements.forEach((an, idx) => {
        if (!an) return;
        const vids = Array.isArray(an.video_ids) ? an.video_ids.filter(Boolean) : [];
        const names = Array.isArray(an.member_names) ? an.member_names.filter(Boolean) : [];
        if (!isPreSliced) {
          const hit = matcher.matchesVideoIds(vids) || matcher.matchesMemberNames(names);
          if (!hit) return;
          // Strict single-Oshi purity: exclude multi-member roundups AND announcements belonging to another member's stream unless this member is in the title
          const anyOwnedVid = vids.some((v) => memberOwnedDayVids.has(v));
          const allOwnedVids = vids.length > 0 && vids.every((v) => memberOwnedDayVids.has(v));
          const titleMentionsMember = matcher.matchesText(an.short_title || an.title || "");
          if (!allOwnedVids && names.length > 3) return;
          if (!anyOwnedVid && !titleMentionsMember) return;
        }
        const sig = an.editorial_signals || {};
        const imp = Number(sig.importance || 4);
        const str = Number(sig.announcement_strength || 4);
        const primaryVid = pickPrimaryVideoId(vids, memberOwnedDayVids);
        annCards.push({
          uid: `${targetDay}:ann:${an.id || idx}`,
          rawId: an.id || "",
          targetDay,
          kind: "announcement",
          isMajor: str >= 4 || imp >= 4,
          title: stripMarkdownPlain(an.short_title || an.title || ""),
          summaryRaw: an.public_summary || an.summary || an.editorial_summary || "",
          eventDateText: stripMarkdownPlain(an.event_date_text || ""),
          videoIds: vids,
          primaryVideoId: primaryVid,
          importance: imp,
          announcementStrength: str
        });
      });

      const storyCards = [];
      dayStories.forEach((st, idx) => {
        if (!st) return;
        const vids = Array.isArray(st.video_ids) ? st.video_ids.filter(Boolean) : [];
        const names = Array.isArray(st.member_names) ? st.member_names.filter(Boolean) : [];
        if (!isPreSliced) {
          const hit = matcher.matchesVideoIds(vids) || matcher.matchesMemberNames(names);
          if (!hit) return;
          // Strict single-Oshi purity: ONLY keep solo stories (drop multi-member editorial bundles; member's own stream summary handles those days cleanly)
          const allOwnedVids = vids.length > 0 && vids.every((v) => memberOwnedDayVids.has(v));
          if (!(names.length <= 1 && (allOwnedVids || names.length === 1))) return;
        }
        const sig = st.editorial_signals || {};
        const imp = Number(sig.importance || 3);
        const str = Number(sig.announcement_strength || 0);
        const primaryVid = pickPrimaryVideoId(vids, memberOwnedDayVids);
        storyCards.push({
          uid: `${targetDay}:story:${st.id || idx}`,
          rawId: st.id || "",
          targetDay,
          kind: "story",
          isMajor: str >= 4,
          title: stripMarkdownPlain(st.short_title || st.title || ""),
          summaryRaw: st.public_summary || st.summary || st.editorial_summary || "",
          eventDateText: "",
          videoIds: vids,
          primaryVideoId: primaryVid,
          importance: imp,
          announcementStrength: str
        });
      });

      const consumedStoryIndices = new Set();
      const mergedEditorialCards = [];

      annCards.forEach((ann) => {
        let mergedIdx = -1;
        for (let i = 0; i < storyCards.length; i += 1) {
          if (consumedStoryIndices.has(i)) continue;
          const st = storyCards[i];
          if (hasSameOrSubsetVideos(ann.videoIds, st.videoIds, ann.primaryVideoId, st.primaryVideoId)) {
            mergedIdx = i;
            break;
          }
        }
        if (mergedIdx >= 0) {
          consumedStoryIndices.add(mergedIdx);
          const st = storyCards[mergedIdx];
          const combinedVids = Array.from(new Set([...ann.videoIds, ...st.videoIds]));
          mergedEditorialCards.push({
            uid: ann.uid,
            rawId: ann.rawId || st.rawId,
            targetDay,
            kind: "announcement",
            isMajor: true,
            title: ann.title || st.title,
            summaryRaw: ann.summaryRaw || st.summaryRaw,
            eventDateText: ann.eventDateText,
            videoIds: combinedVids,
            primaryVideoId: ann.primaryVideoId || st.primaryVideoId || pickPrimaryVideoId(combinedVids, memberOwnedDayVids),
            importance: Math.max(ann.importance, st.importance),
            announcementStrength: Math.max(ann.announcementStrength, st.announcementStrength, 4)
          });
        } else {
          mergedEditorialCards.push(ann);
        }
      });

      storyCards.forEach((st, idx) => {
        if (!consumedStoryIndices.has(idx)) {
          mergedEditorialCards.push(st);
        }
      });

      const coveredVideoIds = new Set();
      const coveredEditorialIds = new Set();
      mergedEditorialCards.forEach((c) => {
        c.videoIds.forEach((v) => coveredVideoIds.add(v));
        if (c.rawId) coveredEditorialIds.add(c.rawId);
      });

      const dayFinal = mergedEditorialCards.slice();

      matchedStreams.forEach((sr, idx) => {
        const vid = sr.video_id || "";
        if (vid && coveredVideoIds.has(vid)) return;
        const srStories = Array.isArray(sr.story_ids) ? sr.story_ids : [];
        const srAnns = Array.isArray(sr.announcement_ids) ? sr.announcement_ids : [];
        if (srStories.some((id) => coveredEditorialIds.has(id))) return;
        if (srAnns.some((id) => coveredEditorialIds.has(id))) return;

        const sig = sr.editorial_signals || {};
        const summaryRaw = sr.public_summary || sr.summary || "";
        let resolvedTitle = stripMarkdownPlain(
          sr.short_title || sr.stream_title || sr.title || (vid && matcher.vodTitleMap ? matcher.vodTitleMap.get(vid) : "") || ""
        );
        if (!resolvedTitle && summaryRaw) {
          const plainSum = stripMarkdownPlain(summaryRaw);
          const firstClause = plainSum.split(/[。！？；\n]/)[0] || plainSum;
          resolvedTitle = firstClause.length > 32 ? `${firstClause.slice(0, 31)}…` : firstClause;
        }
        dayFinal.push({
          uid: `${targetDay}:stream:${vid || idx}`,
          rawId: vid,
          targetDay,
          kind: "stream",
          isMajor: false,
          title: resolvedTitle,
          summaryRaw,
          eventDateText: "",
          videoIds: vid ? [vid] : [],
          primaryVideoId: vid,
          importance: Number(sig.importance || 2),
          announcementStrength: Number(sig.announcement_strength || 0)
        });
      });

      dayFinal.sort((a, b) => {
        const peakA = Math.max(a.importance, a.announcementStrength);
        const peakB = Math.max(b.importance, b.announcementStrength);
        if (peakB !== peakA) return peakB - peakA;
        const sumA = a.importance + a.announcementStrength;
        const sumB = b.importance + b.announcementStrength;
        if (sumB !== sumA) return sumB - sumA;
        const rank = { announcement: 3, story: 2, stream: 1 };
        return (rank[b.kind] || 0) - (rank[a.kind] || 0);
      });

      dayFinal.forEach((item) => {
        if (item.title && item.summaryRaw) {
          results.push(item);
        }
      });
    });

    return results;
  }

  function resolveConfig(customConfig) {
    const globalCfg =
      global.HOLOVIEWER_CONFIG && global.HOLOVIEWER_CONFIG.dailyDigest
        ? global.HOLOVIEWER_CONFIG.dailyDigest
        : {};
    return {
      base: (customConfig && customConfig.base) || globalCfg.base || DEFAULT_CONFIG.base,
      pathTemplate: (customConfig && customConfig.pathTemplate) || globalCfg.pathTemplate || DEFAULT_CONFIG.pathTemplate,
      i18nPathTemplate: (customConfig && customConfig.i18nPathTemplate) || globalCfg.i18nPathTemplate || DEFAULT_CONFIG.i18nPathTemplate
    };
  }

  function buildMonthUrl(cfg, month, lang) {
    const base = String(cfg.base || "").replace(/\/+$/, "");
    if (lang && lang !== "zh" && cfg.i18nPathTemplate) {
      const path = cfg.i18nPathTemplate
        .replace("{lang}", encodeURIComponent(lang))
        .replace("{month}", encodeURIComponent(month));
      return `${base}${path}`;
    }
    const path = cfg.pathTemplate.replace("{month}", encodeURIComponent(month));
    return `${base}${path}`;
  }

  async function fetchJsonOnce(url, fetchImpl) {
    const res = await fetchImpl(url, { credentials: "omit" });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  function fetchMonthWithFallback(month, lang, cfg, fetchImpl) {
    const normLang = normalizeLang(lang);
    const cacheKey = `${cfg.base}|${normLang}|${month}`;
    if (!cfg.disableCache && monthFetchCache.has(cacheKey)) {
      return monthFetchCache.get(cacheKey);
    }

    const runner = (async () => {
      if (normLang !== "zh") {
        const i18nUrl = buildMonthUrl(cfg, month, normLang);
        try {
          return await fetchJsonOnce(i18nUrl, fetchImpl);
        } catch (_) {}
      }
      const zhCacheKey = `${cfg.base}|zh|${month}`;
      if (!cfg.disableCache && normLang !== "zh" && monthFetchCache.has(zhCacheKey)) {
        return monthFetchCache.get(zhCacheKey);
      }
      const zhUrl = buildMonthUrl(cfg, month, "zh");
      const zhPromise = fetchJsonOnce(zhUrl, fetchImpl);
      if (!cfg.disableCache && normLang !== "zh") {
        monthFetchCache.set(zhCacheKey, zhPromise);
      }
      return zhPromise;
    })();

    if (!cfg.disableCache) {
      monthFetchCache.set(cacheKey, runner);
    }
    runner.catch(() => {
      monthFetchCache.delete(cacheKey);
    });
    return runner;
  }

  const TZN_SS_TTL_MS = 10 * 60 * 1000;
  function readTznSession(key) {
    try {
      const raw = global.sessionStorage && global.sessionStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.ts || Date.now() - parsed.ts > TZN_SS_TTL_MS) {
        global.sessionStorage.removeItem(key);
        return null;
      }
      return parsed.data || null;
    } catch (_) {
      return null;
    }
  }
  function writeTznSession(key, data) {
    try {
      if (global.sessionStorage) {
        global.sessionStorage.setItem(key, JSON.stringify({ ts: Date.now(), data }));
      }
    } catch (_) {}
  }

  async function loadTalentRecentNews(options) {
    const opts = options || {};
    const lang = normalizeLang(opts.lang || (global.TALENT_I18N && global.TALENT_I18N.getLang && global.TALENT_I18N.getLang()));
    const cfg = resolveConfig(opts.config);
    const fetchImpl = opts.fetchImpl || global.fetch.bind(global);
    const currentMonth = opts.month || getTaipeiYearMonth(opts.now);
    const prevMonth = getPreviousYearMonth(currentMonth);
    const matcher = buildMemberMatcher(opts.data);
    const tObj = (opts.data && opts.data.talent) || opts.data || {};
    const slug = String(tObj.slug || tObj.id || "").trim().toLowerCase();

    // Fast path #1 & #2: shared 10-min sessionStorage OR ~15KB edge-cached /api/daily-digest/talent
    if (slug && !opts.month && !cfg.disableCache) {
      const ssKey = `hd_td_v1:${slug}:${lang}`;
      let edgePayload = readTznSession(ssKey);
      if (!edgePayload) {
        try {
          const edgeRes = await fetchImpl(
            `/api/daily-digest/talent?slug=${encodeURIComponent(slug)}&lang=${encodeURIComponent(lang)}`,
            { credentials: "omit", cache: "default" }
          );
          if (edgeRes.ok) {
            const j = await edgeRes.json();
            if (j && j.kind === "holodocchi.talent_recent_digest" && j.days) {
              edgePayload = j;
              writeTznSession(ssKey, j);
            }
          }
        } catch (_) {}
      }
      if (edgePayload && edgePayload.days) {
        if (edgePayload.talent && opts.data && opts.data.talent && !opts.data.talent.name_zh) {
          Object.assign(opts.data.talent, edgePayload.talent);
        }
        const edgeMatcher = buildMemberMatcher(edgePayload.talent ? { talent: edgePayload.talent, vods: opts.data && opts.data.vods } : opts.data);
        const edgeItems = extractMatchedItemsFromMonth(edgePayload, edgeMatcher, true);
        return {
          items: edgeItems,
          totalMatched: edgeItems.length,
          monthsLoaded: Array.isArray(edgePayload.months_loaded) ? edgePayload.months_loaded : [currentMonth],
          lang
        };
      }
    }

    let items = [];
    let monthsLoaded = [];

    try {
      const curJson = await fetchMonthWithFallback(currentMonth, lang, cfg, fetchImpl);
      items = extractMatchedItemsFromMonth(curJson, matcher);
      monthsLoaded.push(currentMonth);
    } catch (_) {}

    if (items.length < DEFAULT_VISIBLE && prevMonth) {
      try {
        const prevJson = await fetchMonthWithFallback(prevMonth, lang, cfg, fetchImpl);
        const prevItems = extractMatchedItemsFromMonth(prevJson, matcher);
        monthsLoaded.push(prevMonth);
        const seenKeys = new Set(items.map((it) => `${it.targetDay}|${it.primaryVideoId || it.title}`));
        prevItems.forEach((it) => {
          const dedupKey = `${it.targetDay}|${it.primaryVideoId || it.title}`;
          if (!seenKeys.has(dedupKey)) {
            seenKeys.add(dedupKey);
            items.push(it);
          }
        });
      } catch (_) {}
    }

    items.sort((a, b) => (a.targetDay < b.targetDay ? 1 : a.targetDay > b.targetDay ? -1 : 0));
    return {
      items: items.slice(0, MAX_EXPANDED),
      totalMatched: items.length,
      monthsLoaded,
      lang
    };
  }

  function getBadgeLabel(item, lang) {
    if (item.kind === "announcement") {
      return item.isMajor ? uiText(lang, "badgeMajorAnn") : uiText(lang, "badgeAnn");
    }
    if (item.kind === "story") {
      return item.isMajor ? uiText(lang, "badgeMajorAnn") : uiText(lang, "badgeStory");
    }
    return uiText(lang, "badgeStream");
  }

  function extractAuthorProfile(talentData, lang) {
    const t = (talentData && talentData.talent) || talentData || {};
    const slug = String(t.slug || t.id || "").trim();
    const name =
      (lang === "en" ? t.name_en || t.name_jp || t.name_zh : lang === "ja" ? t.name_jp || t.name_zh : t.name_zh || t.name_jp) ||
      t.display_name ||
      t.name ||
      slug ||
      "HoloDocchi";
    const handle = slug ? `@${slug}_news` : "@docchi_news";
    const avatar =
      t.avatar_yt ||
      t.avatar ||
      (t.avatars && (t.avatars.yt || t.avatars.x_main)) ||
      (slug ? `/assets/talent/${encodeURIComponent(slug)}/avatar-yt.jpg` : "");
    return { slug, name, handle, avatar, initial: String(name).slice(0, 1) };
  }

  function renderCardHtml(item, idx, lang, author, totalCount, pileIdx, slotIdx) {
    const annCls = item.kind === "announcement" || item.isMajor ? " is-announcement" : "";
    const badgeMod = item.kind === "announcement" || item.isMajor
      ? "tzn-badge--announcement"
      : item.kind === "story"
      ? "tzn-badge--story"
      : "tzn-badge--stream";

    const vid = item.primaryVideoId || "";
    const viewerHref = vid
      ? `/viewer/?streams=${encodeURIComponent(vid)}&day=${encodeURIComponent(item.targetDay)}`
      : "";
    const colorIdx = idx % 4;
    const tiltIdx = idx % 5;
    const titleHtml = vid
      ? `<a class="tzn-postit-title-link" href="${escHtml(viewerHref)}">${escHtml(item.title)}</a>`
      : escHtml(item.title);
    const pIdx = Number.isFinite(pileIdx) ? pileIdx : 0;
    const sIdx = Number.isFinite(slotIdx) ? slotIdx : idx;

    return `
      <article class="tzn-postit tzn-color-${colorIdx} tzn-tilt-${tiltIdx}${annCls}" data-tzn-note="${idx}" data-tzn-pile="${pIdx}" data-tzn-slot="${sIdx}" tabindex="0" role="button" aria-label="${escHtml(item.title)}，點擊撕下這張便利貼">
        <div class="tzn-postit-adhesive" aria-hidden="true"></div>
        <div class="tzn-postit-top">
          <time class="tzn-postit-date">${escHtml(formatShortDate(item.targetDay))}</time>
          <span class="tzn-badge ${badgeMod}">${escHtml(getBadgeLabel(item, lang))}</span>
        </div>
        <h3 class="tzn-postit-title">${titleHtml}</h3>
        <p class="tzn-postit-summary">${formatSafeSummaryHtml(item.summaryRaw)}</p>
        <span class="tzn-postit-curl" aria-hidden="true"></span>
      </article>
    `;
  }

  function applyStackPositions(container) {
    const st = containerStates.get(container);
    if (!st || !st.items) return;
    const total = st.items.length;
    const pilePeeled = Array.isArray(st.pilePeeled) ? st.pilePeeled : [st.peeledCount || 0];
    const totalPeeled = pilePeeled.reduce((acc, n) => acc + n, 0);
    const remaining = Math.max(0, total - totalPeeled);

    const notes = container.querySelectorAll("[data-tzn-note]");
    notes.forEach((el) => {
      const pIdx = Number(el.getAttribute("data-tzn-pile") || 0);
      const sIdx = Number(el.getAttribute("data-tzn-slot") || el.getAttribute("data-tzn-note") || 0);
      const peeled = pilePeeled[pIdx] || 0;
      el.classList.remove("is-front", "is-second", "is-third", "is-fourth", "is-queued", "is-torn", "is-peeling");
      if (sIdx < peeled) {
        el.classList.add("is-torn");
        el.setAttribute("aria-hidden", "true");
        el.setAttribute("tabindex", "-1");
      } else {
        const rel = sIdx - peeled;
        if (rel === 0) {
          el.classList.add("is-front");
          el.setAttribute("aria-hidden", "false");
          el.setAttribute("tabindex", "0");
        } else if (rel === 1) {
          el.classList.add("is-second");
          el.setAttribute("aria-hidden", "true");
          el.setAttribute("tabindex", "-1");
        } else if (rel === 2) {
          el.classList.add("is-third");
          el.setAttribute("aria-hidden", "true");
          el.setAttribute("tabindex", "-1");
        } else if (rel === 3) {
          el.classList.add("is-fourth");
          el.setAttribute("aria-hidden", "true");
          el.setAttribute("tabindex", "-1");
        } else {
          el.classList.add("is-queued");
          el.setAttribute("aria-hidden", "true");
          el.setAttribute("tabindex", "-1");
        }
      }
    });

    const emptyEl = container.querySelector("[data-tzn-empty]");
    if (emptyEl) emptyEl.hidden = remaining > 0;

    const counter = container.querySelector("[data-tzn-counter]");
    if (counter) {
      counter.textContent = remaining > 0 ? `剩 ${remaining} 張` : "已全部撕完";
    }
    const resetBtn = container.querySelector("[data-tzn-reset]");
    if (resetBtn) {
      resetBtn.hidden = totalPeeled === 0;
    }
  }

  function bindContainerEvents(container) {
    const existing = containerStates.get(container);
    if (existing && existing.bound) return;

    function peelNote(noteEl) {
      const st = containerStates.get(container);
      if (!st || !st.items || !noteEl) return;
      const pIdx = Number(noteEl.getAttribute("data-tzn-pile") || 0);
      if (st.peelingPiles && st.peelingPiles.has(pIdx)) return;
      if (!st.peelingPiles) st.peelingPiles = new Set();
      st.peelingPiles.add(pIdx);
      noteEl.classList.add("is-peeling");
      setTimeout(() => {
        if (!Array.isArray(st.pilePeeled)) st.pilePeeled = [0];
        st.pilePeeled[pIdx] = (st.pilePeeled[pIdx] || 0) + 1;
        st.peeledCount = st.pilePeeled.reduce((a, b) => a + b, 0);
        st.peelingPiles.delete(pIdx);
        applyStackPositions(container);
      }, 320);
    }

    function resetStack() {
      const st = containerStates.get(container);
      if (!st || (st.peelingPiles && st.peelingPiles.size)) return;
      st.peeledCount = 0;
      st.pilePeeled = (st.pilePeeled || [0]).map(() => 0);
      applyStackPositions(container);
    }

    container.addEventListener("click", (ev) => {
      if (ev.target.closest("a")) return;
      if (ev.target.closest("[data-tzn-reset]")) {
        resetStack();
        return;
      }
      const note = ev.target.closest(".tzn-postit.is-front");
      if (note && container.contains(note)) {
        peelNote(note);
      }
    });

    container.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      if (ev.target.closest("a")) return;
      const note = ev.target.closest(".tzn-postit.is-front");
      if (note && container.contains(note)) {
        ev.preventDefault();
        peelNote(note);
      }
    });
  }

  function renderSkeleton(container, lang) {
    container.hidden = false;
    container.classList.remove("is-ready");
    container.innerHTML = `
      <div class="tzn-head tz-section-head">
        <div class="tzn-head-title-wrap">
          <span class="tzn-head-dot" aria-hidden="true"></span>
          <h2 class="tzn-head-title">${escHtml(uiText(lang, "sectionTitle"))}</h2>
        </div>
        <a class="tzn-daily-link" href="/daily/">${escHtml(uiText(lang, "fullDigestLink"))}</a>
      </div>
      <div class="tzn-skeleton-grid" aria-hidden="true">
        <div class="tzn-skeleton-card"></div>
        <div class="tzn-skeleton-card"></div>
        <div class="tzn-skeleton-card"></div>
      </div>
    `;
  }

  function renderNewsSection(container, items, lang, talentData) {
    if (!items || !items.length) {
      container.hidden = true;
      container.classList.remove("is-ready");
      container.innerHTML = "";
      return;
    }

    // Keep natural recent items (up to 12 from the recent window, whatever this member actually has)
    const deckItems = items.slice(0, 12);
    const author = extractAuthorProfile(talentData, lang);
    const personalDailyHref = author.slug
      ? `/daily/?talent=${encodeURIComponent(author.slug)}`
      : "/daily/";
    const isWide =
      container.classList.contains("is-below-hero") ||
      !container.closest(".tz-hero-board-slot");
    const isDesktopViewport =
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function" ||
      window.matchMedia("(min-width: 901px)").matches;
    const pileCount = isWide && isDesktopViewport && deckItems.length >= 2 ? Math.min(3, deckItems.length) : 1;
    const piles = Array.from({ length: pileCount }, () => []);
    deckItems.forEach((it, idx) => {
      piles[idx % pileCount].push({ item: it, idx });
    });

    const prev = containerStates.get(container) || {};
    containerStates.set(container, {
      bound: Boolean(prev.bound),
      mqBound: Boolean(prev.mqBound),
      seq: prev.seq,
      items: deckItems,
      lang,
      talentData,
      peeledCount: 0,
      pilePeeled: Array(pileCount).fill(0),
      peelingPiles: new Set()
    });
    bindContainerEvents(container);
    containerStates.get(container).bound = true;
    if (!prev.mqBound && typeof window !== "undefined" && typeof window.matchMedia === "function") {
      const mq = window.matchMedia("(min-width: 901px)");
      const onMqChange = () => {
        const cur = containerStates.get(container);
        if (!cur || !cur.items || !container.isConnected) return;
        renderNewsSection(container, cur.items, cur.lang, cur.talentData);
      };
      if (typeof mq.addEventListener === "function") mq.addEventListener("change", onMqChange);
      else if (typeof mq.addListener === "function") mq.addListener(onMqChange);
      containerStates.get(container).mqBound = true;
    }

    const stageInnerHtml =
      pileCount > 1
        ? `<div class="tzn-scattered-layout">
            <div class="tzn-board-left-dock" data-tzn-dock="left" aria-label="專區快速入口預留區"></div>
            <div class="tzn-postit-grid">
              ${piles
                .map(
                  (pile, pIdx) => `
                <div class="tzn-postit-pile tzn-postit-pile--${pIdx}">
                  ${pile
                    .map(({ item, idx }, sIdx) =>
                      renderCardHtml(item, idx, lang, author, deckItems.length, pIdx, sIdx)
                    )
                    .join("")}
                </div>`
                )
                .join("")}
            </div>
          </div>`
        : deckItems
            .map((it, idx) => renderCardHtml(it, idx, lang, author, deckItems.length, 0, idx))
            .join("");

    container.innerHTML = `
      <div class="tzn-board${pileCount > 1 ? " tzn-board--scattered" : ""}">
        <div class="tzn-board-head">
          <div class="tzn-board-title-wrap">
            <span class="tzn-board-tag">📌 近期公佈欄</span>
            <span class="tzn-board-counter" data-tzn-counter="1">剩 ${deckItems.length} 張</span>
          </div>
          <a class="tzn-daily-link" href="${escHtml(personalDailyHref)}">${escHtml(author.name)} 近期資訊 →</a>
        </div>
        <div class="tzn-postit-stage">
          ${stageInnerHtml}
          <div class="tzn-empty-board" data-tzn-empty="1" hidden>
            <div class="tzn-empty-board-msg">✨ 近期 ${deckItems.length} 張便條都看完囉</div>
            <div class="tzn-empty-board-actions">
              <button type="button" class="tzn-reset-pill" data-tzn-reset="1">↻ 重新貼回便條</button>
              <a class="tzn-daily-pill" href="${escHtml(personalDailyHref)}">📰 看完整近期資訊</a>
            </div>
          </div>
        </div>
      </div>
    `;
    applyStackPositions(container);
    container.hidden = false;
    container.classList.add("is-ready");
  }

  function scheduleNonBlocking(taskFn) {
    if (typeof global.requestAnimationFrame === "function") {
      global.requestAnimationFrame(() => {
        setTimeout(taskFn, 0);
      });
    } else {
      setTimeout(taskFn, 0);
    }
  }

  function mount(options) {
    const opts = options || {};
    const container =
      typeof opts.container === "string"
        ? document.querySelector(opts.container)
        : opts.container || document.getElementById("tzRecentNewsSection");

    if (!container || !opts.data) {
      return Promise.resolve({ items: [], mounted: false });
    }

    mountSeq += 1;
    const currentSeq = mountSeq;
    const prev = containerStates.get(container) || {};
    containerStates.set(container, { ...prev, seq: currentSeq });

    const lang = normalizeLang(
      opts.lang || (global.TALENT_I18N && global.TALENT_I18N.getLang && global.TALENT_I18N.getLang())
    );

    if (opts.showSkeleton) {
      renderSkeleton(container, lang);
    }

    return new Promise((resolve) => {
      const execute = async () => {
        try {
          const res = await loadTalentRecentNews({ ...opts, lang });
          const activeState = containerStates.get(container);
          if (!activeState || activeState.seq !== currentSeq || !container.isConnected) {
            resolve({ items: res.items, mounted: false, stale: true });
            return;
          }
          renderNewsSection(container, res.items, res.lang, opts.data);
          if (typeof opts.onLoaded === "function") {
            opts.onLoaded(res);
          }
          resolve({ ...res, mounted: res.items.length > 0 });
        } catch (_) {
          const activeState = containerStates.get(container);
          if (activeState && activeState.seq === currentSeq) {
            container.hidden = true;
            container.innerHTML = "";
          }
          resolve({ items: [], mounted: false });
        }
      };

      if (opts.immediate) {
        execute();
      } else {
        scheduleNonBlocking(execute);
      }
    });
  }

  function initDemoPage() {
    if (typeof document === "undefined" || !document.body) return;
    if (document.body.getAttribute("data-tz-news-demo") !== "true") return;

    const stageEl = document.getElementById("tznDemoStage");
    const sectionEl = document.getElementById("tzRecentNewsSection");
    const heroNameEl = document.getElementById("tznDemoHeroName");
    const heroMetaEl = document.getElementById("tznDemoHeroMeta");
    const diagEl = document.getElementById("tznDemoDiag");
    if (!stageEl || !sectionEl) return;

    const talentDataCache = new Map();
    let activeSlug = "ayame";
    let activeLang = "zh";

    async function resolveDemoTalentData(slug) {
      if (talentDataCache.has(slug)) return talentDataCache.get(slug);
      const preset = DEMO_PRESETS[slug] || DEMO_PRESETS.ayame;
      try {
        const res = await fetch(preset.talentUrl, { credentials: "omit" });
        if (res.ok) {
          const json = await res.json();
          if (json && json.talent) {
            talentDataCache.set(slug, json);
            return json;
          }
        }
      } catch (_) {}
      const fallback = { talent: preset.talent, vods: [] };
      talentDataCache.set(slug, fallback);
      return fallback;
    }

    function syncControlButtons() {
      document.querySelectorAll("[data-demo-talent]").forEach((btn) => {
        const on = btn.getAttribute("data-demo-talent") === activeSlug;
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-pressed", String(on));
      });
      document.querySelectorAll("[data-demo-lang]").forEach((btn) => {
        const on = btn.getAttribute("data-demo-lang") === activeLang;
        btn.classList.toggle("is-active", on);
        btn.setAttribute("aria-pressed", String(on));
      });
      const darkBtn = document.querySelector("[data-demo-theme-toggle]");
      if (darkBtn) {
        const isDark = document.documentElement.getAttribute("data-theme") === "dark";
        darkBtn.classList.toggle("is-active", isDark);
        darkBtn.textContent = isDark ? "☀ 亮色模式" : "☾ 暗色模式";
      }
    }

    async function refreshDemo() {
      syncControlButtons();
      stageEl.setAttribute("data-talent", activeSlug);
      const preset = DEMO_PRESETS[activeSlug] || DEMO_PRESETS.ayame;
      if (heroNameEl) {
        heroNameEl.textContent = `${preset.talent.name_jp}（${preset.talent.name_zh}）`;
      }
      if (heroMetaEl) {
        heroMetaEl.textContent = `${preset.talent.generation} · 專區路由 /${preset.slug}/ · 讀取正式站 months/2026-12.json`;
      }
      if (diagEl) {
        diagEl.textContent = "載入月度日報中…";
      }
      renderSkeleton(sectionEl, activeLang);
      const tData = await resolveDemoTalentData(activeSlug);
      const vodCount = collectMemberVideoIds(tData).size;
      const result = await mount({
        container: sectionEl,
        data: tData,
        lang: activeLang,
        month: "2026-12",
        immediate: true
      });
      if (diagEl) {
        diagEl.textContent = result.items.length
          ? `命中 ${result.totalMatched} 則動態（載入月份：${result.monthsLoaded.join(" + ")}${vodCount ? ` · 專區索引 ${vodCount} 部影片` : " · 名稱與頻道三層比對"}）`
          : "查無近期紀錄（已自動靜默隱藏區塊）";
      }
    }

    document.addEventListener("click", (ev) => {
      const talentBtn = ev.target.closest("[data-demo-talent]");
      if (talentBtn) {
        activeSlug = talentBtn.getAttribute("data-demo-talent") || "ayame";
        refreshDemo();
        return;
      }
      const langBtn = ev.target.closest("[data-demo-lang]");
      if (langBtn) {
        activeLang = langBtn.getAttribute("data-demo-lang") || "zh";
        refreshDemo();
        return;
      }
      const themeBtn = ev.target.closest("[data-demo-theme-toggle]");
      if (themeBtn) {
        const isDark = document.documentElement.getAttribute("data-theme") === "dark";
        if (isDark) document.documentElement.removeAttribute("data-theme");
        else document.documentElement.setAttribute("data-theme", "dark");
        syncControlButtons();
      }
    });

    refreshDemo();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initDemoPage);
    } else {
      initDemoPage();
    }
  }

  global.HoloTalentZoneNews = {
    mount,
    loadTalentRecentNews,
    buildMemberMatcher,
    extractMatchedItemsFromMonth,
    formatSafeSummaryHtml,
    getTaipeiYearMonth,
    getPreviousYearMonth,
    clearCache: () => monthFetchCache.clear()
  };
})(typeof window !== "undefined" ? window : globalThis);
