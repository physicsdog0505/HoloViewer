/* HoloViewer Watch Dashboard (/me/) Controller
 * - Safe DOM/SVG construction only, strictly CSP-compliant.
 * - Supports all/30d/7d/year/month synced filtering, 68-member radial exploration constellation,
 *   full 68-member follow picker, and separate video bookmarks (Watch Later).
 */
(function (global) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const SITE_LAUNCH_YEAR = 2026; // Years prior to site launch have no watch records and render disabled
  const DEMO_SEEDED_KEY = "hv_local_demo_seeded_v2";
  const GUEST_MODE_KEY = "hv_me_guest_mode_v1";
  let currentRange = "all"; // all | 30d | 7d | year | month

  function isGuestMode() {
    try {
      return global.sessionStorage.getItem(GUEST_MODE_KEY) === "1";
    } catch {
      return false;
    }
  }

  function setGuestMode(enabled) {
    try {
      if (enabled) global.sessionStorage.setItem(GUEST_MODE_KEY, "1");
      else global.sessionStorage.removeItem(GUEST_MODE_KEY);
    } catch {
      // ignore
    }
  }
  let currentSource = "all"; // all | viewer | music
  let currentMetric = "seconds"; // seconds | views | videos
  const METRIC_ORDER = ["seconds", "views", "videos"];
  let selectedYear = "";
  let selectedMonth = "";
  const selectedChannelIds = new Set(); // multi-select member overlay for trend chart & recent list
  let memberDirectory = []; // [{ channel_id, name, accent, searchText }]
  let memberById = new Map();
  let cachedCloudData = null; // single-fetch cache for instant zero-API filtering

  const $ = (id) => document.getElementById(id);

  function isLocalPreviewHost() {
    return global.location.hostname === "127.0.0.1" || global.location.hostname === "localhost";
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function svgEl(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      node.setAttribute(k, String(v));
    }
    return node;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s === 0) return "0 分鐘";
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (h > 0) return m > 0 ? `${h} 小時 ${m} 分鐘` : `${h} 小時`;
    if (m > 0) return `${m} 分鐘`;
    return "不到 1 分鐘";
  }

  function getChannelMetricValue(c, metric) {
    if (!c) return 0;
    if (metric === "views") return Math.max(0, Number(c.watch_count || 0));
    if (metric === "videos") return Math.max(0, Number(c.video_count || 0));
    return Math.max(0, Number(c.watch_seconds || 0));
  }

  function formatMetricValue(val, metric) {
    const n = Math.max(0, Math.round(Number(val) || 0));
    if (metric === "views") return `${n} 次`;
    if (metric === "videos") return `${n} 支`;
    return formatDuration(n);
  }

  function formatShortMetricValue(val, metric) {
    const n = Math.max(0, Math.round(Number(val) || 0));
    if (metric === "views") return n > 0 ? `${n}次` : "0";
    if (metric === "videos") return n > 0 ? `${n}支` : "0";
    return formatShortDuration(n);
  }

  function pickRowMetricValue(row, metric) {
    if (!row) return 0;
    if (metric === "views") return Math.max(0, Number(row.watch_count || 0));
    if (metric === "videos") return Math.max(0, Number(row.video_count || 0));
    return Math.max(0, Number(row.watch_seconds || 0));
  }

  function computeChannelsForMetric(channels, metric) {
    const list = Array.isArray(channels) ? channels : [];
    const total = list.reduce((sum, c) => sum + getChannelMetricValue(c, metric), 0);
    return list
      .map((c) => {
        const val = getChannelMetricValue(c, metric);
        return {
          ...c,
          metric_value: val,
          percentage: total > 0 ? Math.round((val / total) * 1000) / 10 : 0,
        };
      })
      .filter((c) => c.metric_value > 0)
      .sort((a, b) => b.metric_value - a.metric_value || Number(b.watch_seconds || 0) - Number(a.watch_seconds || 0));
  }

  function formatShortDuration(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = s / 3600;
    if (h >= 1) return `${Math.round(h * 10) / 10}h`;
    const m = Math.round(s / 60);
    return m > 0 ? `${m}m` : "0";
  }

  function formatPosition(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const mm = String(m).padStart(2, "0");
    const ss = String(r).padStart(2, "0");
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function formatDate(unixSec) {
    if (!unixSec) return "";
    const d = new Date(Number(unixSec) * 1000);
    if (!Number.isFinite(d.getTime())) return "";
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function rangeDisplayLabel() {
    if (currentRange === "7d") return "近 7 天";
    if (currentRange === "30d") return "近 30 天";
    if (currentRange === "year" && selectedYear) return `${selectedYear} 年`;
    if (currentRange === "month" && selectedMonth) return `${selectedMonth}`;
    return "全站累計全部";
  }

  async function loadMemberDirectory() {
    if (memberDirectory.length > 0) return;
    const accents = new Map();
    const names = new Map();
    const avatars = new Map();
    const oshiMeta = new Map();
    try {
      const [profRes, aliasRes, oshiRes] = await Promise.all([
        fetch("/data/channels/profiles.v1.json"),
        fetch("/data/search/member-aliases.v1.json"),
        fetch("/assets/oshi/oshi-registry-all-68.json"),
      ]);
      if (profRes.ok) {
        const prof = await profRes.json();
        const rows = Array.isArray(prof) ? prof : prof.channels || prof.profiles || Object.values(prof.by_channel || {});
        for (const r of rows || []) {
          const cid = String(r?.channel_id || "");
          if (!cid) continue;
          if (r.member_accent) accents.set(cid, String(r.member_accent));
          if (r.channel_name || r.display_name) names.set(cid, String(r.display_name || r.channel_name));
          if (r.avatar_url) avatars.set(cid, String(r.avatar_url));
        }
      }
      if (oshiRes.ok) {
        const oshiData = await oshiRes.json();
        for (const m of oshiData.members || []) {
          const cid = String(m?.channel_id || "");
          if (!cid) continue;
          oshiMeta.set(cid, {
            unit: String(m.unit || ""),
            debut_date: String(m.debut_date || ""),
          });
        }
      }
      if (aliasRes.ok) {
        const aliasData = await aliasRes.json();
        for (const m of aliasData.members || []) {
          const cid = String(m.channel_id || "");
          if (!cid || memberById.has(cid)) continue;
          const allAliases = (m.aliases || []).filter((a) => a.enabled !== false).map((a) => String(a.value || ""));
          const om = oshiMeta.get(cid) || {};
          const entry = {
            channel_id: cid,
            name: m.canonical_name || names.get(cid) || cid,
            accent: accents.get(cid) || "#5b8def",
            avatar_url: avatars.get(cid) || "",
            unit: om.unit || "",
            debut_date: om.debut_date || "",
            searchText: `${m.canonical_name || ""} ${names.get(cid) || ""} ${om.unit || ""} ${allAliases.join(" ")}`.toLowerCase(),
          };
          memberDirectory.push(entry);
          memberById.set(cid, entry);
        }
      }
    } catch {
      // Graceful fallback
    }
  }

  function populateYearMonthSelectors() {
    const yearSel = $("meYearSelect");
    const monthSel = $("meMonthSelect");
    const curY = new Date().getFullYear();

    yearSel.replaceChildren(el("option", "", "依年份…"));
    yearSel.options[0].value = "";
    for (let y = curY; y >= curY - 4; y--) {
      const preLaunch = y < SITE_LAUNCH_YEAR;
      const opt = el("option", "", preLaunch ? `${y} 年（建站前無資料）` : `${y} 年`);
      opt.value = String(y);
      if (preLaunch) opt.disabled = true;
      yearSel.appendChild(opt);
    }

    resetMonthSelector(false);
  }

  function resetMonthSelector(enabled) {
    const monthSel = $("meMonthSelect");
    monthSel.replaceChildren();
    if (!enabled) {
      const placeholder = el("option", "", "請先選年份");
      placeholder.value = "";
      monthSel.appendChild(placeholder);
      monthSel.disabled = true;
      return;
    }
    const allOpt = el("option", "", "全年（1–12月）");
    allOpt.value = "";
    monthSel.appendChild(allOpt);
    for (let m = 1; m <= 12; m++) {
      const mm = String(m).padStart(2, "0");
      const opt = el("option", "", `${m} 月`);
      opt.value = mm;
      monthSel.appendChild(opt);
    }
    monthSel.disabled = false;
  }

  function seedLocalPreviewData(force) {
    if (!isLocalPreviewHost()) return false;
    try {
      const existing = global.HoloUser ? global.HoloUser.getAnonWatchHistory() : [];
      if (!force && (existing.length > 0 || global.localStorage.getItem(DEMO_SEEDED_KEY) === "1")) {
        return false;
      }
      const now = Math.floor(Date.now() / 1000);
      const day = 86400;
      const samples = [
        { video_id: "YD37OQtILAQ", channel_id: "UC7fk0CB07ly8oSl0aqKkqFg", channel_name: "百鬼あやめ", video_title: "【#ホロ年末CUP2026】大会本番！！！目指せ優勝！！！！【百鬼あやめ/ホロライブ】", watch_seconds: 6420, last_position: 1845, last_watched_at: now - 900 },
        { video_id: "Dv5fgdBYCMU", channel_id: "UC7fk0CB07ly8oSl0aqKkqFg", channel_name: "百鬼あやめ", video_title: "【#ホロ年末CUP2026】大会前最後の合同練習会！！【百鬼あやめ/ホロライブ】", watch_seconds: 4100, last_position: 920, last_watched_at: now - day },
        { video_id: "INEwkXtZDo0", channel_id: "UCDqI2jOz0weumE8s7paEk6g", channel_name: "ロボ子さん", video_title: "【雑談】ロボ子さんの深夜まったり雑談回", watch_seconds: 5100, last_position: 1200, last_watched_at: now - 2 * day },
        { video_id: "IQL8IuJL3gQ", channel_id: "UCvzGlP9oQwU--Y0r9id_jnA", channel_name: "大空スバル", video_title: "【朝活】おはすば！今週の振り返り雑談", watch_seconds: 3300, last_position: 610, last_watched_at: now - 3 * day },
        { video_id: "PF_SyyzvJKY", channel_id: "UC1DCedRgGHBdm81E1llLhOQ", channel_name: "兎田ぺこら", video_title: "【ゲーム】ぺこらの長時間耐久配信ぺこ！", watch_seconds: 2700, last_position: 430, last_watched_at: now - 5 * day },
        { video_id: "dwm5mJyGS9o", channel_id: "UCdn5BQ06XqgXoAxIhbqw5Rg", channel_name: "白上フブキ", video_title: "【歌枠】ふぶきのお昼まったり歌枠！", watch_seconds: 1950, last_position: 520, last_watched_at: now - 9 * day },
        { video_id: "FqkB5iLK5MQ", channel_id: "UC5CwaMl1eIgY8h02uZw7u8A", channel_name: "星街すいせい", video_title: "【歌枠】すいちゃんの新曲振り返りミニライブ", watch_seconds: 1620, last_position: 310, last_watched_at: now - 14 * day },
        { video_id: "0pht6KJC_Jw", channel_id: "UCp-5t9SrOQwXMU7iIjQfARg", channel_name: "大神ミオ", video_title: "【朝ミオ】月曜の朝はミオと一緒に！", watch_seconds: 1280, last_position: 240, last_watched_at: now - 35 * day },
      ];
      global.localStorage.setItem("hv_anon_watch_v1", JSON.stringify(samples));
      global.localStorage.setItem("hv_anon_favs_v1", JSON.stringify(["UC7fk0CB07ly8oSl0aqKkqFg", "UCDqI2jOz0weumE8s7paEk6g"]));
      global.localStorage.setItem("hv_anon_fav_videos_v1", JSON.stringify(["YD37OQtILAQ", "INEwkXtZDo0"]));
      global.localStorage.setItem(DEMO_SEEDED_KEY, "1");
      return true;
    } catch {
      return false;
    }
  }

  function buildLocalDashboard() {
    const items = global.HoloUser ? global.HoloUser.getAnonWatchHistory() : [];
    const now = Math.floor(Date.now() / 1000);
    const filtered = items.filter((it) => {
      const src = it.source === "music" ? "music" : (it.source === "shorts" ? "shorts" : "viewer");
      if (currentSource !== "all" && src !== currentSource) return false;
      const ts = Number(it.last_watched_at || 0);
      if (currentRange === "7d") return ts >= now - 7 * 86400;
      if (currentRange === "30d") return ts >= now - 30 * 86400;
      if (currentRange === "year" && selectedYear) return formatDate(ts).startsWith(`${selectedYear}-`);
      if (currentRange === "month" && selectedMonth) return formatDate(ts).startsWith(selectedMonth);
      return true;
    });

    const byCh = new Map();
    const byDayTotal = new Map(); // date -> { watch_seconds, watch_count, video_count }
    const byDayByCh = new Map(); // cid -> Map(date -> { watch_seconds, watch_count, video_count })
    const byHourTotal = new Map(); // "YYYY-MM-DD|hour" -> { watch_seconds, watch_count, video_count }
    const byHourByCh = new Map(); // cid -> Map("YYYY-MM-DD|hour" -> { watch_seconds, watch_count, video_count })
    const addBucket = (map, key, secVal, cntVal) => {
      const b = map.get(key) || { watch_seconds: 0, watch_count: 0, video_count: 0 };
      b.watch_seconds += secVal;
      b.watch_count += cntVal;
      b.video_count += 1;
      map.set(key, b);
    };
    let totalSec = 0;
    let totalViews = 0;
    for (const it of filtered) {
      const cid = it.channel_id;
      const sec = Math.max(0, Number(it.watch_seconds || 0));
      const cnt = Math.max(1, Number(it.watch_count || 1));
      totalSec += sec;
      totalViews += cnt;
      const prev = byCh.get(cid) || {
        channel_id: cid,
        channel_name: it.channel_name || memberById.get(cid)?.name || cid,
        watch_seconds: 0,
        watch_count: 0,
        video_count: 0,
        last_watched_at: 0,
      };
      prev.watch_seconds += sec;
      prev.watch_count += cnt;
      prev.video_count += 1;
      prev.last_watched_at = Math.max(prev.last_watched_at, Number(it.last_watched_at || 0));
      if (it.channel_name) prev.channel_name = it.channel_name;
      byCh.set(cid, prev);

      const dStr = it.stat_date || formatDate(it.last_watched_at);
      if (dStr) {
        addBucket(byDayTotal, dStr, sec, cnt);
        const hr = Number.isInteger(Number(it.stat_hour))
          ? Number(it.stat_hour)
          : new Date(Number(it.last_watched_at || now) * 1000).getHours();
        const hk = `${dStr}|${hr}`;
        addBucket(byHourTotal, hk, sec, cnt);
        if (selectedChannelIds.has(cid)) {
          let chMap = byDayByCh.get(cid);
          if (!chMap) {
            chMap = new Map();
            byDayByCh.set(cid, chMap);
          }
          addBucket(chMap, dStr, sec, cnt);
          let chHMap = byHourByCh.get(cid);
          if (!chHMap) {
            chHMap = new Map();
            byHourByCh.set(cid, chHMap);
          }
          addBucket(chHMap, hk, sec, cnt);
        }
      }
    }

    const channels = Array.from(byCh.values())
      .sort((a, b) => b.watch_seconds - a.watch_seconds)
      .map((c) => ({
        ...c,
        percentage: totalSec > 0 ? Math.round((c.watch_seconds / totalSec) * 1000) / 10 : 0,
      }));

    const daily = Array.from(byDayTotal.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([stat_date, b]) => ({ stat_date, ...b }));

    const daily_by_channel = {};
    for (const [cid, chMap] of byDayByCh.entries()) {
      daily_by_channel[cid] = Array.from(chMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([stat_date, b]) => ({ stat_date, ...b }));
    }

    const hourly = Array.from(byHourTotal.entries())
      .map(([hk, b]) => {
        const [stat_date, hrStr] = hk.split("|");
        return { stat_date, stat_hour: Number(hrStr), ...b };
      })
      .sort((a, b) => a.stat_date.localeCompare(b.stat_date) || a.stat_hour - b.stat_hour);

    const hourly_by_channel = {};
    for (const [cid, chHMap] of byHourByCh.entries()) {
      hourly_by_channel[cid] = Array.from(chHMap.entries())
        .map(([hk, b]) => {
          const [stat_date, hrStr] = hk.split("|");
          return { stat_date, stat_hour: Number(hrStr), ...b };
        })
        .sort((a, b) => a.stat_date.localeCompare(b.stat_date) || a.stat_hour - b.stat_hour);
    }

    const state = global.HoloUser ? global.HoloUser.getState() : { favorites: new Set(), favoriteVideos: new Set() };
    const favorites = [
      ...Array.from(state.favorites || []).map((cid) => ({ target_type: "channel", target_id: cid })),
    ];

    const recentFiltered = selectedChannelIds.size > 0
      ? items.filter((it) => selectedChannelIds.has(it.channel_id))
      : items;

    return {
      summary: {
        total_seconds: totalSec,
        total_watch_count: totalViews,
        total_videos: filtered.length,
        total_channels: channels.length,
      },
      channels,
      daily,
      daily_by_channel,
      hourly_date: daily.length > 0 ? daily[0].stat_date : null,
      hourly,
      hourly_by_channel,
      recent: recentFiltered.slice(0, 100),
      favorites,
    };
  }

  function renderBubbleInspector(memberInfo, stat, state) {
    const box = $("meBubbleInspector");
    box.replaceChildren();
    const left = el("div");
    const statusText = stat
      ? `${memberInfo.name} · ${stat.percentage}%（${formatMetricValue(stat.metric_value ?? getChannelMetricValue(stat, currentMetric), currentMetric)}）`
      : `${memberInfo.name} · 尚未探索（去首頁或歷史直播點開她的影片就能點亮這顆星！）`;
    left.appendChild(el("strong", "", statusText));
    box.appendChild(left);

    const isFav = state.favorites.has(memberInfo.channel_id);
    const btn = el("button", "me-follow-btn", isFav ? "✓ 已關注成員" : "+ 關注成員");
    btn.type = "button";
    btn.setAttribute("aria-pressed", String(isFav));
    btn.addEventListener("click", async () => {
      await global.HoloUser.toggleFavoriteChannel(memberInfo.channel_id);
      loadDashboard();
    });
    box.appendChild(btn);
  }

  function fourPointStarPath(x, y, outerR, innerR) {
    const pts = [];
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 - Math.PI / 2;
      const r = k % 2 === 0 ? outerR : innerR;
      pts.push(`${(x + Math.cos(a) * r).toFixed(1)},${(y + Math.sin(a) * r).toFixed(1)}`);
    }
    return `M${pts.join(" L")} Z`;
  }

  let activeConstellationInstance = null;

  function renderConstellation(channels, state) {
    const container = $("meConstellation");
    if (container && global.HoloMeConstellation && typeof global.HoloMeConstellation.render === "function") {
      if (activeConstellationInstance && typeof activeConstellationInstance.destroy === "function") {
        activeConstellationInstance.destroy();
        activeConstellationInstance = null;
      }
      const statByCh = new Map(channels.map((c) => [c.channel_id, c]));
      activeConstellationInstance = global.HoloMeConstellation.render(container, {
        allMembers: memberDirectory,
        channels,
        favorites: state.favorites,
        selectedChannelIds,
        formatValue: (val) => formatMetricValue(val, currentMetric),
        onSelectMember: (memberInfo, stat) => {
          if (stat) {
            if (selectedChannelIds.has(memberInfo.channel_id)) selectedChannelIds.delete(memberInfo.channel_id);
            else selectedChannelIds.add(memberInfo.channel_id);
            renderBubbleInspector(memberInfo, stat, state);
            loadDashboard();
            return;
          }
          renderBubbleInspector(memberInfo, null, state);
        },
      });
      if (channels.length > 0) {
        const topStat = channels[0];
        const topMember = memberById.get(topStat.channel_id) || {
          channel_id: topStat.channel_id,
          name: topStat.channel_name || topStat.channel_id,
        };
        renderBubbleInspector(topMember, statByCh.get(topStat.channel_id), state);
      }
      return;
    }
    return renderConstellationLegacy(channels, state);
  }

  function renderConstellationLegacy(channels, state) {
    const container = $("meConstellation");
    container.replaceChildren();
    const size = 640;
    const cx = size / 2;
    const cy = size / 2;
    const svg = svgEl("svg", { viewBox: `0 0 ${size} ${size}`, role: "img", "aria-label": "Hololive 成員探索星圖" });

    const defs = svgEl("defs");
    svg.appendChild(defs);

    // Shared pinpoint starlight radial gradient for unexplored stars
    const pinGrad = svgEl("radialGradient", { id: "hv-pin-star-glow" });
    pinGrad.appendChild(svgEl("stop", { offset: "0%", "stop-color": "currentColor", "stop-opacity": "0.85" }));
    pinGrad.appendChild(svgEl("stop", { offset: "38%", "stop-color": "currentColor", "stop-opacity": "0.28" }));
    pinGrad.appendChild(svgEl("stop", { offset: "100%", "stop-color": "currentColor", "stop-opacity": "0" }));
    defs.appendChild(pinGrad);

    const statByCh = new Map(channels.map((c) => [c.channel_id, c]));
    const maxSec = Math.max(1, ...channels.map((c) => Number(c.metric_value ?? getChannelMetricValue(c, currentMetric))));

    // Build full list of members (from directory, plus any watched channel not in directory)
    const roster = [...memberDirectory];
    for (const c of channels) {
      if (!memberById.has(c.channel_id)) {
        roster.push({ channel_id: c.channel_id, name: c.channel_name || c.channel_id, accent: "#5b8def", unit: "", debut_date: "" });
      }
    }

    const watched = roster
      .filter((m) => statByCh.has(m.channel_id))
      .sort((a, b) => Number(statByCh.get(b.channel_id).metric_value ?? statByCh.get(b.channel_id).watch_seconds) - Number(statByCh.get(a.channel_id).metric_value ?? statByCh.get(a.channel_id).watch_seconds));
    const unwatched = roster.filter((m) => !statByCh.has(m.channel_id));

    // Clean starry backdrop (no nebula clouds) + outer astrolabe ticks
    const bgG = svgEl("g", { class: "me-astrolabe-bg", "aria-hidden": "true" });
    for (let t = 0; t < 12; t++) {
      const a = (t / 12) * Math.PI * 2;
      const r1 = t % 3 === 0 ? 306 : 310;
      const r2 = 316;
      bgG.appendChild(svgEl("line", {
        x1: (cx + Math.cos(a) * r1).toFixed(1),
        y1: (cy + Math.sin(a) * r1).toFixed(1),
        x2: (cx + Math.cos(a) * r2).toFixed(1),
        y2: (cy + Math.sin(a) * r2).toFixed(1),
        stroke: "currentColor",
        "stroke-opacity": t % 3 === 0 ? "0.24" : "0.11",
        "stroke-width": t % 3 === 0 ? "0.8" : "0.6",
      }));
    }
    // Delicate background stardust scattered cleanly across the canvas
    for (let s = 0; s < 72; s++) {
      const angle = ((s * 137.508) % 360) * (Math.PI / 180);
      const dist = 56 + ((s * 53) % 256);
      const sx = cx + Math.cos(angle) * dist;
      const sy = cy + Math.sin(angle) * dist;
      const sr = s % 9 === 0 ? 1.35 : (s % 3 === 0 ? 0.9 : 0.55);
      bgG.appendChild(svgEl("circle", {
        cx: sx.toFixed(1),
        cy: sy.toFixed(1),
        r: String(sr),
        fill: "currentColor",
        "fill-opacity": (0.1 + (s % 5) * 0.075).toFixed(2),
        class: s % 8 === 0 ? "me-star-twinkle" : "",
      }));
    }
    svg.appendChild(bgG);

    // Hairline inner watched orbit rings
    for (const r of [122, 192]) {
      svg.appendChild(svgEl("circle", {
        cx, cy, r,
        fill: "none",
        stroke: "currentColor",
        "stroke-opacity": "0.14",
        "stroke-width": "0.75",
      }));
    }

    // Group unexplored members into 4 wide, naturally scattered debut-era outer bands
    function debutTierIndex(m) {
      const yr = Number(String(m.debut_date || "").slice(0, 4));
      if (!Number.isFinite(yr) || yr <= 0) return 3;
      if (yr <= 2019) return 0;
      if (yr <= 2021) return 1;
      if (yr <= 2024) return 2;
      return 3;
    }

    const outerRings = [
      { r: 234, speedClass: "me-orbit-ring-1", members: [] },
      { r: 258, speedClass: "me-orbit-ring-2", members: [] },
      { r: 282, speedClass: "me-orbit-ring-3", members: [] },
      { r: 306, speedClass: "me-orbit-ring-4", members: [] },
    ];
    for (const m of unwatched) {
      outerRings[debutTierIndex(m)].members.push(m);
    }

    // Draw outer debut-era rings with naturally dispersed pinpoint starlight nodes
    outerRings.forEach((ring, ringIdx) => {
      if (ring.members.length === 0) return;
      ring.members.sort((a, b) => String(a.debut_date || "9999").localeCompare(String(b.debut_date || "9999")));
      svg.appendChild(svgEl("circle", {
        cx, cy, r: ring.r,
        fill: "none",
        stroke: "currentColor",
        "stroke-opacity": "0.09",
        "stroke-width": "0.65",
        "stroke-dasharray": "1.5 6",
      }));
      const orbitG = svgEl("g", { class: `me-orbit-group ${ring.speedClass}` });
      orbitG.style.transformOrigin = `${cx}px ${cy}px`;
      const offsetAngle = ringIdx * 0.55 - Math.PI / 2;
      ring.members.forEach((m, i) => {
        const seed = (ringIdx + 1) * 31 + i * 17;
        const angleJitter = (((seed * 23) % 15) - 7) * 0.014;
        const radialJitter = (((seed * 41) % 15) - 7) * 1.0; // ±7px natural dispersion within band
        const angle = (i / Math.max(1, ring.members.length)) * Math.PI * 2 + offsetAngle + angleJitter;
        const dist = ring.r + radialJitter;
        const x = cx + Math.cos(angle) * dist;
        const y = cy + Math.sin(angle) * dist;
        const isFav = state.favorites.has(m.channel_id);
        const g = svgEl("g", { class: "bubble-node" });
        // Invisible hit target
        g.appendChild(svgEl("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: "9.5", fill: "transparent" }));
        // Soft pinpoint starlight bloom
        g.appendChild(svgEl("circle", {
          cx: x.toFixed(1),
          cy: y.toFixed(1),
          r: isFav ? "6.2" : (i % 3 === 0 ? "5.2" : "4.2"),
          fill: isFav ? m.accent : "url(#hv-pin-star-glow)",
          "fill-opacity": isFav ? "0.35" : "0.85",
        }));
        // Subtle hairline cross-flare on every 3rd star or favorited star
        if (isFav || i % 3 === 0) {
          const fl = isFav ? 5.2 : 3.8;
          g.appendChild(svgEl("line", {
            x1: (x - fl).toFixed(1), y1: y.toFixed(1), x2: (x + fl).toFixed(1), y2: y.toFixed(1),
            stroke: isFav ? m.accent : "currentColor", "stroke-opacity": isFav ? "0.7" : "0.32", "stroke-width": "0.6",
          }));
          g.appendChild(svgEl("line", {
            x1: x.toFixed(1), y1: (y - fl).toFixed(1), x2: x.toFixed(1), y2: (y + fl).toFixed(1),
            stroke: isFav ? m.accent : "currentColor", "stroke-opacity": isFav ? "0.7" : "0.32", "stroke-width": "0.6",
          }));
        }
        // Crisp luminous star core
        g.appendChild(svgEl("circle", {
          cx: x.toFixed(1),
          cy: y.toFixed(1),
          r: isFav ? "2.1" : (i % 2 === 0 ? "1.65" : "1.3"),
          fill: isFav ? m.accent : "currentColor",
          "fill-opacity": isFav ? "0.95" : "0.78",
        }));
        const title = svgEl("title");
        title.textContent = `${m.name}${m.unit ? ` · ${m.unit}` : ""}（尚未探索）`;
        g.appendChild(title);
        g.addEventListener("click", () => renderBubbleInspector(m, null, state));
        orbitG.appendChild(g);
      });
      svg.appendChild(orbitG);
    });

    // Place watched members using percentage-driven Star System Core rules:
    // - Single Oshi (1 center star): #1 >= 50% (or only 1 watched member)
    // - Binary Oshi (2 orbiting core stars): #1 < 50%, (#1 + #2) >= 60% and #2 >= 15%
    // - Trinary Oshi (3 orbiting core stars): (#1 + #2 + #3) >= 60% and #3 >= 12%
    // - DD Cluster (0 center hog): distributed rings around center
    const watchedOrbitG = svgEl("g", { class: "me-orbit-group me-orbit-watched" });
    watchedOrbitG.style.transformOrigin = `${cx}px ${cy}px`;
    svg.appendChild(watchedOrbitG);

    const pctAt = (idx) => (watched[idx] ? Number(statByCh.get(watched[idx].channel_id)?.percentage || 0) : 0);
    let coreCount = 0;
    if (watched.length === 1 || pctAt(0) >= 50) {
      coreCount = Math.min(1, watched.length);
    } else if (watched.length >= 2 && pctAt(0) + pctAt(1) >= 60 && pctAt(1) >= 15) {
      coreCount = 2;
    } else if (watched.length >= 3 && pctAt(0) + pctAt(1) + pctAt(2) >= 60 && pctAt(2) >= 12) {
      coreCount = 3;
    } else {
      coreCount = 0;
    }

    const placedCore = [];
    const placedInner = [];

    if (coreCount === 1) {
      placedCore.push({ m: watched[0], rankIdx: 0, x: cx, y: cy, radius: 60, stationary: true });
    } else if (coreCount === 2) {
      for (let i = 0; i < 2; i++) {
        const a = i * Math.PI - 0.35;
        placedCore.push({
          m: watched[i],
          rankIdx: i,
          x: cx + Math.cos(a) * 48,
          y: cy + Math.sin(a) * 48,
          radius: 44,
          stationary: false,
        });
      }
    } else if (coreCount === 3) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
        placedCore.push({
          m: watched[i],
          rankIdx: i,
          x: cx + Math.cos(a) * 56,
          y: cy + Math.sin(a) * 56,
          radius: 38,
          stationary: false,
        });
      }
    }

    const restWatched = watched.slice(coreCount);
    const ring1Cap = coreCount === 0 ? 5 : 6;
    const innerRing1 = restWatched.slice(0, ring1Cap);
    const innerRing2 = restWatched.slice(ring1Cap);
    const ring1Dist = coreCount === 0 ? 84 : (coreCount === 1 ? 124 : (coreCount === 2 ? 140 : 146));
    const ring2Dist = coreCount === 0 ? 168 : (coreCount === 1 ? 192 : 198);
    const ring1Rad = coreCount === 0 ? 35 : (coreCount === 1 ? 37 : 32);
    const ring2Rad = coreCount === 0 ? 27 : 25;

    innerRing1.forEach((m, i) => {
      const a = (i / Math.max(1, innerRing1.length)) * Math.PI * 2 - Math.PI / 2 + 0.25;
      placedInner.push({ m, rankIdx: coreCount + i, x: cx + Math.cos(a) * ring1Dist, y: cy + Math.sin(a) * ring1Dist, ring: 1, radius: ring1Rad });
    });
    innerRing2.forEach((m, i) => {
      const a = (i / Math.max(1, innerRing2.length)) * Math.PI * 2 - Math.PI / 2 + 0.75;
      placedInner.push({ m, rankIdx: coreCount + ring1Cap + i, x: cx + Math.cos(a) * ring2Dist, y: cy + Math.sin(a) * ring2Dist, ring: 2, radius: ring2Rad });
    });

    // Razor-thin constellation filaments linking core -> ring 1 -> ring 2
    const linesG = svgEl("g", { class: "me-constellation-lines", "aria-hidden": "true" });
    if (placedCore.length >= 2) {
      for (let i = 0; i < placedCore.length; i++) {
        const a = placedCore[i];
        const b = placedCore[(i + 1) % placedCore.length];
        linesG.appendChild(svgEl("line", {
          x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1),
          stroke: "currentColor", "stroke-opacity": "0.32", "stroke-width": "1", "stroke-dasharray": "3 3",
        }));
      }
    }
    const ring1Pts = placedInner.filter((p) => p.ring === 1);
    const ring2Pts = placedInner.filter((p) => p.ring === 2);
    for (const p of ring1Pts) {
      linesG.appendChild(svgEl("line", {
        x1: cx, y1: cy, x2: p.x.toFixed(1), y2: p.y.toFixed(1),
        stroke: "currentColor", "stroke-opacity": "0.18", "stroke-width": "0.75",
      }));
    }
    for (let i = 0; i < ring1Pts.length; i++) {
      const a = ring1Pts[i];
      const b = ring1Pts[(i + 1) % ring1Pts.length];
      if (ring1Pts.length > 2) {
        linesG.appendChild(svgEl("line", {
          x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1),
          stroke: "currentColor", "stroke-opacity": "0.12", "stroke-width": "0.65", "stroke-dasharray": "2 4",
        }));
      }
    }
    for (const p2 of ring2Pts) {
      if (ring1Pts.length > 0) {
        let nearest = ring1Pts[0];
        let bestD = Infinity;
        for (const p1 of ring1Pts) {
          const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          if (d < bestD) { bestD = d; nearest = p1; }
        }
        linesG.appendChild(svgEl("line", {
          x1: nearest.x.toFixed(1), y1: nearest.y.toFixed(1), x2: p2.x.toFixed(1), y2: p2.y.toFixed(1),
          stroke: "currentColor", "stroke-opacity": "0.14", "stroke-width": "0.65",
        }));
      }
    }
    watchedOrbitG.appendChild(linesG);

    function drawWatchedStar(m, rankIdx, x, y, parentG, opts = {}) {
      const st = statByCh.get(m.channel_id);
      const radius = opts.radius || (rankIdx === 0 ? 60 : (rankIdx <= 6 ? 38 : 27));
      const isCore = Boolean(opts.isCore);
      const isStationary = Boolean(opts.stationary);
      const accent = m.accent || "#5b8def";
      const isFav = state.favorites.has(m.channel_id);
      const g = svgEl("g", {
        class: isStationary
          ? "bubble-node me-watched-star is-primary"
          : (isCore ? "bubble-node me-watched-star is-primary me-bubble-upright" : "bubble-node me-watched-star me-bubble-upright"),
      });
      g.style.setProperty("--star-glow", accent);
      if (!isStationary) {
        g.style.transformOrigin = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
      }

      if (isCore) {
        // Barely-there whisper aura + razor-thin orbit ring + crisp specular glint
        const outerGlowId = `hv-primary-halo-outer-${rankIdx}`;
        const outerGrad = svgEl("radialGradient", { id: outerGlowId });
        outerGrad.appendChild(svgEl("stop", { offset: "0%", "stop-color": accent, "stop-opacity": "0.14" }));
        outerGrad.appendChild(svgEl("stop", { offset: "65%", "stop-color": accent, "stop-opacity": "0.04" }));
        outerGrad.appendChild(svgEl("stop", { offset: "100%", "stop-color": accent, "stop-opacity": "0" }));
        defs.appendChild(outerGrad);
        g.appendChild(svgEl("circle", {
          cx: x.toFixed(1), cy: y.toFixed(1), r: String(radius + 12),
          fill: `url(#${outerGlowId})`,
        }));
        g.appendChild(svgEl("circle", {
          cx: x.toFixed(1), cy: y.toFixed(1), r: String(radius + 4),
          fill: "none", stroke: accent, "stroke-opacity": "0.28", "stroke-width": "0.7",
        }));
        const gx = x + Math.cos(-Math.PI / 4) * (radius + 4);
        const gy = y + Math.sin(-Math.PI / 4) * (radius + 4);
        g.appendChild(svgEl("path", {
          d: fourPointStarPath(gx, gy, 4.4, 1.1),
          fill: "#ffffff",
          "fill-opacity": "0.9",
          class: "me-star-twinkle",
        }));
      } else {
        // Ultra-faint whisper halo
        const starGlowId = `hv-star-glow-${rankIdx}`;
        const starGrad = svgEl("radialGradient", { id: starGlowId });
        starGrad.appendChild(svgEl("stop", { offset: "60%", "stop-color": accent, "stop-opacity": "0.1" }));
        starGrad.appendChild(svgEl("stop", { offset: "100%", "stop-color": accent, "stop-opacity": "0" }));
        defs.appendChild(starGrad);
        g.appendChild(svgEl("circle", {
          cx: x.toFixed(1), cy: y.toFixed(1), r: String(radius + 4),
          fill: `url(#${starGlowId})`,
        }));
      }

      // Base orb backdrop
      g.appendChild(svgEl("circle", {
        cx: x.toFixed(1),
        cy: y.toFixed(1),
        r: String(radius),
        fill: accent,
        "fill-opacity": m.avatar_url ? "0.28" : "0.78",
      }));

      // Full-clarity member portrait (no muddy wash, no text stamped over face)
      if (m.avatar_url) {
        const clipId = `hv-bclip-${rankIdx}`;
        const clip = svgEl("clipPath", { id: clipId });
        clip.appendChild(svgEl("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: String(radius) }));
        defs.appendChild(clip);

        g.appendChild(svgEl("image", {
          href: m.avatar_url,
          x: (x - radius).toFixed(1),
          y: (y - radius).toFixed(1),
          width: String(radius * 2),
          height: String(radius * 2),
          preserveAspectRatio: "xMidYMid slice",
          "clip-path": `url(#${clipId})`,
          opacity: "0.96",
        }));

        // Subtle crystal inner rim sheen (transparent center -> gentle accent edge)
        const rimId = `hv-rim-${rankIdx}`;
        const rimGrad = svgEl("radialGradient", { id: rimId });
        rimGrad.appendChild(svgEl("stop", { offset: "72%", "stop-color": accent, "stop-opacity": "0" }));
        rimGrad.appendChild(svgEl("stop", { offset: "100%", "stop-color": accent, "stop-opacity": "0.42" }));
        defs.appendChild(rimGrad);
        g.appendChild(svgEl("circle", {
          cx: x.toFixed(1),
          cy: y.toFixed(1),
          r: String(radius),
          fill: `url(#${rimId})`,
        }));
      } else {
        // Fallback initials only when no avatar exists
        const initTxt = svgEl("text", {
          x: x.toFixed(1),
          y: (y + 3.5).toFixed(1),
          "text-anchor": "middle",
          fill: "#ffffff",
          "font-size": "9.5",
          "font-weight": "700",
        });
        initTxt.textContent = m.name.slice(0, 3);
        g.appendChild(initTxt);
      }

      // Razor-thin luminous rim (champagne gold for followed, subtle accent hairline for explored)
      g.appendChild(svgEl("circle", {
        cx: x.toFixed(1),
        cy: y.toFixed(1),
        r: String(radius),
        fill: "none",
        stroke: isFav ? "#f5d076" : accent,
        "stroke-opacity": isFav ? "0.95" : "0.78",
        "stroke-width": isFav ? "1.6" : "1.1",
      }));

      // Refined floating caption tucked cleanly BELOW the portrait (never over the face)
      const shortName = m.name.replace(/\s*Ch\.?$/i, "").slice(0, 6);
      const label = svgEl("text", {
        x: x.toFixed(1),
        y: (y + radius + (rankIdx === 0 ? 19 : 16)).toFixed(1),
        "text-anchor": "middle",
        fill: "currentColor",
        "fill-opacity": rankIdx === 0 ? "0.96" : (rankIdx <= 6 ? "0.88" : "0.8"),
        "font-size": rankIdx === 0 ? "16" : (rankIdx <= 6 ? "13" : "11.5"),
        "font-weight": rankIdx === 0 ? "700" : "600",
        "letter-spacing": "0.02em",
      });
      label.textContent = shortName;
      g.appendChild(label);

      const title = svgEl("title");
      title.textContent = `${m.name}：${st.percentage}%（${formatMetricValue(st.metric_value ?? getChannelMetricValue(st, currentMetric), currentMetric)}）— 點擊複選疊加趨勢`;
      g.appendChild(title);
      g.addEventListener("click", () => {
        if (selectedChannelIds.has(m.channel_id)) selectedChannelIds.delete(m.channel_id);
        else selectedChannelIds.add(m.channel_id);
        renderBubbleInspector(m, st, state);
        loadDashboard();
      });
      parentG.appendChild(g);
    }

    for (const p of placedInner) {
      drawWatchedStar(p.m, p.rankIdx, p.x, p.y, watchedOrbitG, { radius: p.radius, isCore: false, stationary: false });
    }
    for (const c of placedCore) {
      drawWatchedStar(c.m, c.rankIdx, c.x, c.y, c.stationary ? svg : watchedOrbitG, { radius: c.radius, isCore: true, stationary: c.stationary });
    }

    container.appendChild(svg);
    if (watched.length > 0) {
      renderBubbleInspector(watched[0], statByCh.get(watched[0].channel_id), state);
    }
  }

  function renderMemberPicker(state, query) {
    const grid = $("meMemberGrid");
    grid.replaceChildren();
    const q = String(query || "").trim().toLowerCase();
    const list = q
      ? memberDirectory.filter((m) => m.searchText.includes(q))
      : memberDirectory;
    if (list.length === 0) {
      grid.appendChild(el("div", "me-empty", "找不到符合的成員。"));
      return;
    }
    for (const m of list) {
      const isFav = state.favorites.has(m.channel_id);
      const chip = el("button", "me-picker-chip", `${isFav ? "✓ " : "+ "}${m.name}`);
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(isFav));
      chip.addEventListener("click", async () => {
        await global.HoloUser.toggleFavoriteChannel(m.channel_id);
        loadDashboard();
      });
      grid.appendChild(chip);
    }
  }

  function renderHeaderAndSettings(state) {
    const topDate = $("meTopDate");
    if (topDate && !topDate.textContent) {
      try {
        const now = new Date();
        const wk = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", weekday: "short" }).format(now).toUpperCase();
        const mon = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", month: "short" }).format(now).toUpperCase();
        const day = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", day: "2-digit" }).format(now);
        const yr = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric" }).format(now);
        topDate.textContent = `${wk} · ${mon} ${day}, ${yr}`;
      } catch {
        // ignore
      }
    }
    const banner = $("meModeBanner");
    const actions = $("meAuthActions");
    const syncToggle = $("meSyncToggle");
    const pauseToggle = $("mePauseToggle");
    const guestBanner = $("meGuestBanner");
    const logoutBtnTop = $("meLogoutBtn");
    const nickSec = $("meNicknameSection");
    const idSec = $("meIdentitiesSection");
    const aiTokenSec = $("meAiTokenSection");
    if (actions) actions.replaceChildren();

    if (state.authenticated && state.user) {
      if (guestBanner) guestBanner.hidden = true;
      if (logoutBtnTop) logoutBtnTop.textContent = "登出";
      { const m = $("meSettingsLogoutBtn"); if (m) m.textContent = "登出帳號"; }
      if (nickSec) nickSec.hidden = false;
      if (idSec) idSec.hidden = false;
      if (aiTokenSec) aiTokenSec.hidden = false;
      if (banner) banner.textContent = `已登入：${state.user.name || "Google 帳號"}（資料已同步至雲端帳號）`;
      syncToggle.disabled = false;
      syncToggle.checked = Boolean(state.user.sync_yt_embed);
      pauseToggle.disabled = false;
      pauseToggle.checked = Boolean(state.user.pause_history);
      {
        const saToggle = $("meShortsAutoplayToggle");
        if (saToggle && global.HoloUser && typeof global.HoloUser.getShortsAutoplay === "function") {
          saToggle.checked = Boolean(global.HoloUser.getShortsAutoplay());
        }
        const maToggle = $("meMusicAutoNextToggle");
        if (maToggle && global.HoloUser && typeof global.HoloUser.getMusicAutoNextStream === "function") {
          maToggle.checked = Boolean(global.HoloUser.getMusicAutoNextStream());
        }
      }

      if (actions) {
        const logoutBtn = el("button", "me-secondary-btn", "登出帳號");
        logoutBtn.type = "button";
        logoutBtn.addEventListener("click", async () => {
          await global.HoloUser.logout();
          loadDashboard();
        });
        actions.appendChild(logoutBtn);
      }
    } else {
      if (guestBanner) guestBanner.hidden = false;
      if (logoutBtnTop) logoutBtnTop.textContent = "登入";
      { const m = $("meSettingsLogoutBtn"); if (m) m.textContent = "登入帳號"; }
      if (nickSec) nickSec.hidden = true;
      if (idSec) idSec.hidden = true;
      if (aiTokenSec) aiTokenSec.hidden = true;
      syncToggle.disabled = true;
      syncToggle.checked = false;
      pauseToggle.disabled = false;
      pauseToggle.checked = Boolean(global.HoloUser && typeof global.HoloUser.getAnonPauseHistory === "function" && global.HoloUser.getAnonPauseHistory());
      {
        const saToggle = $("meShortsAutoplayToggle");
        if (saToggle && global.HoloUser && typeof global.HoloUser.getShortsAutoplay === "function") {
          saToggle.checked = Boolean(global.HoloUser.getShortsAutoplay());
        }
        const maToggle = $("meMusicAutoNextToggle");
        if (maToggle && global.HoloUser && typeof global.HoloUser.getMusicAutoNextStream === "function") {
          maToggle.checked = Boolean(global.HoloUser.getMusicAutoNextStream());
        }
      }

      if (state.configured) {
        if (banner) banner.textContent = "目前為本機匿名紀錄模式。登入 Google 帳號後即可跨裝置同步紀錄，並解鎖「同步觀看紀錄到 YouTube」開關。";
        if (actions) {
          const loginBtn = el("a", "me-primary-btn", "使用 Google 登入");
          loginBtn.href = "/auth/google/start?next=%2Fme%2F";
          actions.appendChild(loginBtn);
        }
      } else {
        if (banner) {
          banner.textContent = isLocalPreviewHost()
            ? "目前為本機預覽模式（已預載示範資料供檢視圖表，實際播放影片也會寫入本機紀錄；正式站設定 Google OAuth 後即自動啟用雲端同步）。"
            : "目前為本機瀏覽器紀錄模式（站長尚未啟用雲端登入設定，本機紀錄仍可正常使用）。";
        }
      }

      if (isLocalPreviewHost() && actions) {
        const demoBtn = el("button", "me-secondary-btn", "重載示範資料");
        demoBtn.type = "button";
        demoBtn.addEventListener("click", async () => {
          seedLocalPreviewData(true);
          await global.HoloUser.refresh();
          loadDashboard();
        });
        actions.appendChild(demoBtn);
      }
    }
  }

  function buildSmoothPaths(points, baseY) {
    if (points.length <= 1) return { lineD: "", areaD: "" };
    let lineD = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 1; i < points.length; i++) {
      const p1 = points[i];
      lineD += ` L ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    const areaD = `${lineD} L ${points[points.length - 1].x.toFixed(1)} ${baseY.toFixed(1)} L ${points[0].x.toFixed(1)} ${baseY.toFixed(1)} Z`;
    return { lineD, areaD };
  }

  function renderDailyChart(dailyTotalRows, dailyByChannelObj, hourlyMeta, recentRows) {
    const box = $("meDailyChart");
    box.replaceChildren();
    const metric = currentMetric;
    const totalMap = new Map((dailyTotalRows || []).map((r) => [r.stat_date, pickRowMetricValue(r, metric)]));
    const activeIds = Array.from(selectedChannelIds);
    const memberMaps = new Map();
    for (const cid of activeIds) {
      const rows = (dailyByChannelObj && dailyByChannelObj[cid]) || [];
      memberMaps.set(cid, new Map(rows.map((r) => [r.stat_date, pickRowMetricValue(r, metric)])));
    }

    const parseDayMs = (dStr) => {
      const [y, m, d] = String(dStr || "").split("-").map(Number);
      if (!y || !m || !d) return NaN;
      return Date.UTC(y, m - 1, d, 12, 0, 0);
    };
    const fmtDayMs = (ms) => {
      const d = new Date(ms);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
    };
    const nowLocal = new Date();
    const todayStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, "0")}-${String(nowLocal.getDate()).padStart(2, "0")}`;
    const targetYear = currentRange === "year" ? selectedYear || String(nowLocal.getFullYear()) : "";
    const yearPrefix = targetYear ? targetYear + "-" : "";
    let firstDay, lastDay;
    for (const [day, value] of totalMap) {
      if (!(value > 0) || (yearPrefix && !day.startsWith(yearPrefix))) continue;
      if (firstDay === undefined || day < firstDay) firstDay = day;
      if (lastDay === undefined || day > lastDay) lastDay = day;
    }
    const earliestDateStr = firstDay ?? todayStr;
    const latestDateStr = lastDay ?? todayStr;

    const pushDailySpan = (startStr, endStr, labelStyle) => {
      const sMs = parseDayMs(startStr);
      const eMs = parseDayMs(endStr);
      if (!Number.isFinite(sMs) || !Number.isFinite(eMs) || sMs > eMs) return;
      for (let ms = sMs; ms <= eMs; ms += 86400 * 1000) {
        const key = fmtDayMs(ms);
        const [, mm, dd] = key.split("-");
        const perMember = {};
        for (const cid of activeIds) perMember[cid] = memberMaps.get(cid)?.get(key) || 0;
        keys.push({
          key,
          label: labelStyle === "day" ? `${Number(dd)}日` : `${mm}/${dd}`,
          totalSec: totalMap.get(key) || 0,
          perMember,
        });
      }
    };

    const pushMonthlySpan = (startYm, endYm, filterYear) => {
      const byMonthTotal = new Map();
      for (const [dStr, sec] of totalMap.entries()) {
        if (filterYear && !dStr.startsWith(`${filterYear}-`)) continue;
        const ym = dStr.slice(0, 7);
        byMonthTotal.set(ym, (byMonthTotal.get(ym) || 0) + sec);
      }
      const byMonthMembers = new Map();
      for (const [cid, mMap] of memberMaps.entries()) {
        const mm = new Map();
        for (const [dStr, sec] of mMap.entries()) {
          if (filterYear && !dStr.startsWith(`${filterYear}-`)) continue;
          const ym = dStr.slice(0, 7);
          mm.set(ym, (mm.get(ym) || 0) + sec);
        }
        byMonthMembers.set(cid, mm);
      }
      let [cy, cm] = startYm.split("-").map(Number);
      const [ey, em] = endYm.split("-").map(Number);
      const multiYear = cy !== ey;
      while (cy < ey || (cy === ey && cm <= em)) {
        const mm = String(cm).padStart(2, "0");
        const ym = `${cy}-${mm}`;
        const perMember = {};
        for (const cid of activeIds) perMember[cid] = byMonthMembers.get(cid)?.get(ym) || 0;
        keys.push({
          key: ym,
          label: multiYear ? `${String(cy).slice(2)}/${mm}` : `${cm}月`,
          totalSec: byMonthTotal.get(ym) || 0,
          perMember,
          drillMonth: { year: String(cy), mm },
        });
        cm += 1;
        if (cm > 12) {
          cm = 1;
          cy += 1;
        }
      }
    };

    const keys = [];
    if (currentRange === "all") {
      const endStr = latestDateStr > todayStr ? latestDateStr : todayStr;
      const spanDays = Math.round((parseDayMs(endStr) - parseDayMs(earliestDateStr)) / (86400 * 1000)) + 1;
      if (spanDays <= 31) {
        pushDailySpan(earliestDateStr, endStr, "md");
      } else {
        pushMonthlySpan(earliestDateStr.slice(0, 7), endStr.slice(0, 7), "");
      }
    } else if (currentRange === "year") {
      const yearEndCap = targetYear === String(nowLocal.getFullYear()) ? todayStr : `${targetYear}-12-31`;
      if (firstDay !== undefined) {
        const yStart = firstDay;
        const yEnd = lastDay > yearEndCap ? lastDay : yearEndCap;
        const spanDays = Math.round((parseDayMs(yEnd) - parseDayMs(yStart)) / (86400 * 1000)) + 1;
        if (spanDays <= 31) {
          pushDailySpan(yStart, yEnd, "md");
        } else {
          pushMonthlySpan(yStart.slice(0, 7), yEnd.slice(0, 7), targetYear);
        }
      } else {
        pushMonthlySpan(`${targetYear}-01`, `${targetYear}-12`, targetYear);
      }
    } else if (currentRange === "month" && selectedMonth) {
      const [yStr, mStr] = selectedMonth.split("-");
      const daysInMonth = new Date(Number(yStr), Number(mStr), 0).getDate();
      const monthStart = `${selectedMonth}-01`;
      const monthEnd = `${selectedMonth}-${String(daysInMonth).padStart(2, "0")}`;
      const startStr = earliestDateStr > monthStart && earliestDateStr <= monthEnd ? earliestDateStr : monthStart;
      const endStr = todayStr < monthEnd && todayStr >= startStr ? todayStr : monthEnd;
      pushDailySpan(startStr, endStr, "day");
    } else {
      const daysToShow = currentRange === "7d" ? 7 : 30;
      const windowStartStr = fmtDayMs(parseDayMs(todayStr) - (daysToShow - 1) * 86400 * 1000);
      const startStr = earliestDateStr > windowStartStr && earliestDateStr <= todayStr ? earliestDateStr : windowStartStr;
      pushDailySpan(startStr, todayStr, "md");
    }

    let isHourlyView = false;
    let hourlyViewDate = "";
    let bucketHours = 0; // 1 | 2 | 4 when in sub-day adaptive mode
    const allDailyKeys = keys.length >= 1 && keys.length <= 14 && keys.every((k) => /^\d{4}-\d{2}-\d{2}$/.test(k.key));
    if (allDailyKeys) {
      const dayList = keys.map((k) => k.key);
      const daySet = new Set(dayList);
      const dayTotalsBefore = new Map(keys.map((k) => [k.key, Number(k.totalSec || 0)]));
      bucketHours = dayList.length <= 3 ? 1 : dayList.length <= 10 ? 2 : 4;
      isHourlyView = true;
      hourlyViewDate = dayList.length === 1 ? dayList[0] : `${dayList[0].slice(5).replace("-", "/")}–${dayList[dayList.length - 1].slice(5).replace("-", "/")}`;

      // Map "YYYY-MM-DD|hour" -> seconds
      const hTotalMap = new Map();
      const hMemberMaps = new Map();
      const coveredDays = new Set();
      for (const cid of activeIds) hMemberMaps.set(cid, new Map());

      const rawHourly = Array.isArray(hourlyMeta?.hourly) ? hourlyMeta.hourly : [];
      for (const r of rawHourly) {
        const d = String(r.stat_date || (dayList.length === 1 ? dayList[0] : ""));
        const hr = Number(r.stat_hour);
        const val = pickRowMetricValue(r, metric);
        if (daySet.has(d) && hr >= 0 && hr <= 23 && val > 0) {
          const k = `${d}|${hr}`;
          hTotalMap.set(k, (hTotalMap.get(k) || 0) + val);
          coveredDays.add(d);
        }
      }
      const hByCh = hourlyMeta?.hourly_by_channel || {};
      for (const cid of activeIds) {
        for (const r of hByCh[cid] || []) {
          const d = String(r.stat_date || (dayList.length === 1 ? dayList[0] : ""));
          const hr = Number(r.stat_hour);
          const val = pickRowMetricValue(r, metric);
          if (daySet.has(d) && hr >= 0 && hr <= 23 && val > 0) {
            const k = `${d}|${hr}`;
            const mm = hMemberMaps.get(cid);
            mm.set(k, (mm.get(k) || 0) + val);
          }
        }
      }

      // Graceful fallback for days captured before watch_hourly_stats existed: bucket from recentRows
      const uncoveredDays = new Set(dayList.filter((d) => !coveredDays.has(d) && (dayTotalsBefore.get(d) || 0) > 0));
      if (uncoveredDays.size > 0 && Array.isArray(recentRows) && recentRows.length > 0) {
        for (const r of recentRows) {
          if (currentSource !== "all" && r.source && r.source !== currentSource) continue;
          const ts = Number(r.last_watched_at || 0);
          if (ts <= 0) continue;
          const dt = new Date(ts * 1000);
          const dStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
          if (!uncoveredDays.has(dStr)) continue;
          const hr = dt.getHours();
          const val = metric === "views"
            ? Math.max(1, Number(r.watch_count || 1))
            : metric === "videos"
              ? 1
              : Number(r.watch_seconds || 0);
          if (val <= 0) continue;
          const k = `${dStr}|${hr}`;
          hTotalMap.set(k, (hTotalMap.get(k) || 0) + val);
          coveredDays.add(dStr);
          if (hMemberMaps.has(r.channel_id)) {
            const mm = hMemberMaps.get(r.channel_id);
            mm.set(k, (mm.get(k) || 0) + val);
          }
        }
      }

      // If any day still had daily total > 0 but zero hourly/recent entries, place it at 12:00 so it's never lost
      for (const d of dayList) {
        const dTot = dayTotalsBefore.get(d) || 0;
        if (dTot > 0 && !coveredDays.has(d)) {
          hTotalMap.set(`${d}|12`, dTot);
        }
      }

      // Aggregate into adaptive N-hour buckets (1h, 2h, 4h, 6h)
      keys.length = 0;
      for (const d of dayList) {
        const shortD = `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
        for (let startHr = 0; startHr < 24; startHr += bucketHours) {
          let sumTotal = 0;
          const perMember = {};
          for (const cid of activeIds) perMember[cid] = 0;
          for (let h = startHr; h < startHr + bucketHours; h++) {
            const hk = `${d}|${h}`;
            sumTotal += hTotalMap.get(hk) || 0;
            for (const cid of activeIds) {
              perMember[cid] += hMemberMaps.get(cid)?.get(hk) || 0;
            }
          }
          const hh = String(startHr).padStart(2, "0");
          const endHh = String(startHr + bucketHours).padStart(2, "0");
          const label = dayList.length === 1
            ? `${hh}:00`
            : (startHr === 0 ? shortD : `${hh}:00`);
          const keyLabel = bucketHours === 1
            ? `${d} ${hh}:00`
            : `${d} ${hh}:00–${endHh}:00`;
          keys.push({
            key: keyLabel,
            label,
            totalSec: sumTotal,
            perMember,
          });
        }
      }
    }

    const hasOverlay = activeIds.length > 0;
    const headingEl = $("meTrendHeading");
    const clearBtn = $("meTrendClearFilter");
    const legend = el("div", "me-trend-legend");
    const metricNoun = metric === "views" ? "點擊次數" : metric === "videos" ? "不重複影片數" : "觀看時長";
    const bucketNote = bucketHours === 1
      ? `${hourlyViewDate} 每小時${metricNoun}趨勢`
      : bucketHours > 1
        ? `${metricNoun}趨勢（${hourlyViewDate} · 每 ${bucketHours} 小時）`
        : `近期每日${metricNoun}趨勢`;
    if (hasOverlay) {
      headingEl.textContent = `${bucketNote} · 已複選 ${activeIds.length} 位成員`;
      clearBtn.hidden = false;
      const totalPill = el("span", "me-legend-pill");
      const totalDot = el("span", "me-legend-dot");
      totalDot.style.background = "rgba(26, 115, 232, 0.45)";
      totalPill.append(totalDot, document.createTextNode("全體總量（淡色背景）"));
      legend.appendChild(totalPill);
      for (const cid of activeIds) {
        const info = memberById.get(cid);
        const pill = el("button", "me-legend-pill");
        pill.type = "button";
        pill.title = "點擊移除此成員";
        const dot = el("span", "me-legend-dot");
        dot.style.background = info?.accent || "#e53935";
        pill.append(dot, document.createTextNode(`${info?.name || cid} ×`));
        pill.addEventListener("click", () => {
          selectedChannelIds.delete(cid);
          loadDashboard();
        });
        legend.appendChild(pill);
      }
    } else {
      headingEl.textContent = bucketNote;
      clearBtn.hidden = true;
      const totalPill = el("span", "me-legend-pill");
      const totalDot = el("span", "me-legend-dot");
      totalDot.style.background = "#1a73e8";
      totalPill.append(totalDot, document.createTextNode("全體總量（點擊下方成員可單選或複選疊加對比）"));
      legend.appendChild(totalPill);
    }
    box.appendChild(legend);

    const isCompactChart = global.innerWidth <= 640;
    const W = isCompactChart ? 460 : 920;
    const H = isCompactChart ? 268 : 252;
    const padL = isCompactChart ? 54 : 62;
    const padR = isCompactChart ? 14 : 24;
    const padT = 32;
    const padB = 44;
    const axisFontSize = isCompactChart ? "12" : "12.5";
    const axisTitleSize = isCompactChart ? "11.5" : "12";
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const baseY = padT + plotH;
    const rawMaxVal = Math.max(0, ...keys.map((s) => s.totalSec));
    const maxSec = metric === "seconds"
      ? Math.max(600, rawMaxVal)
      : Math.max(2, Math.ceil(rawMaxVal / 2) * 2);
    const useBarChart = isHourlyView || keys.length <= 45;

    const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${metricNoun}趨勢圖` });
    const defs = svgEl("defs");

    const totalGrad = svgEl("linearGradient", { id: "hv-total-grad", x1: "0", y1: "0", x2: "0", y2: "1" });
    totalGrad.appendChild(svgEl("stop", { offset: "0%", "stop-color": "#1a73e8", "stop-opacity": hasOverlay ? "0.18" : (useBarChart ? "0.88" : "0.32") }));
    totalGrad.appendChild(svgEl("stop", { offset: "100%", "stop-color": "#1a73e8", "stop-opacity": hasOverlay ? "0.06" : (useBarChart ? "0.55" : "0.02") }));
    defs.appendChild(totalGrad);

    if (useBarChart && !hasOverlay && keys.length >= 2) {
      const trendBgGrad = svgEl("linearGradient", { id: "hv-trend-bg-grad", x1: "0", y1: "0", x2: "0", y2: "1" });
      trendBgGrad.appendChild(svgEl("stop", { offset: "0%", "stop-color": "#1a73e8", "stop-opacity": "0.16" }));
      trendBgGrad.appendChild(svgEl("stop", { offset: "100%", "stop-color": "#1a73e8", "stop-opacity": "0.01" }));
      defs.appendChild(trendBgGrad);
    }

    activeIds.forEach((cid, idx) => {
      const color = memberById.get(cid)?.accent || "#e53935";
      const g = svgEl("linearGradient", { id: `hv-mem-grad-${idx}`, x1: "0", y1: "0", x2: "0", y2: "1" });
      g.appendChild(svgEl("stop", { offset: "0%", "stop-color": color, "stop-opacity": activeIds.length > 1 ? "0.32" : "0.48" }));
      g.appendChild(svgEl("stop", { offset: "100%", "stop-color": color, "stop-opacity": "0.04" }));
      defs.appendChild(g);
    });
    svg.appendChild(defs);

    // Y-axis unit title (top-left)
    const yUnitText = metric === "views"
      ? "縱軸：點擊（次）"
      : metric === "videos"
        ? "縱軸：影片（支）"
        : (isHourlyView && bucketHours > 0 ? `縱軸：每 ${bucketHours}h 時長` : "縱軸：觀看時長");
    const yTitleEl = svgEl("text", {
      x: "4",
      y: "16",
      "text-anchor": "start",
      fill: "currentColor",
      "fill-opacity": "0.68",
      "font-size": axisTitleSize,
      "font-weight": "700",
    });
    yTitleEl.textContent = yUnitText;
    svg.appendChild(yTitleEl);

    // Reference gridlines
    for (const frac of [0, 0.5, 1]) {
      const y = padT + plotH * (1 - frac);
      svg.appendChild(svgEl("line", {
        x1: padL, y1: y.toFixed(1), x2: W - padR, y2: y.toFixed(1),
        stroke: "currentColor", "stroke-opacity": frac === 0 ? "0.24" : "0.12",
        "stroke-dasharray": frac === 0 ? "none" : "3 4",
      }));
      const lbl = svgEl("text", {
        x: padL - 8, y: (y + 4).toFixed(1),
        "text-anchor": "end", fill: "currentColor", "fill-opacity": "0.72", "font-size": axisFontSize, "font-weight": "600",
      });
      lbl.textContent = frac === 0 ? "0" : formatShortMetricValue(maxSec * frac, metric);
      svg.appendChild(lbl);
    }

    // Active-slot average reference line
    const nonZeroVals = keys.map((k) => Number(k.totalSec || 0)).filter((v) => v > 0);
    if (!hasOverlay && nonZeroVals.length >= 2) {
      const avgVal = nonZeroVals.reduce((a, b) => a + b, 0) / nonZeroVals.length;
      if (avgVal > 0 && avgVal < maxSec * 0.92) {
        const avgY = padT + plotH * (1 - avgVal / maxSec);
        svg.appendChild(svgEl("line", {
          x1: padL,
          y1: avgY.toFixed(1),
          x2: W - padR,
          y2: avgY.toFixed(1),
          stroke: "#d97706",
          "stroke-opacity": "0.65",
          "stroke-width": "1.4",
          "stroke-dasharray": "5 4",
          "pointer-events": "none",
        }));
        const avgLbl = svgEl("text", {
          x: (W - padR).toFixed(1),
          y: Math.max(padT + 12, avgY - 5).toFixed(1),
          "text-anchor": "end",
          fill: "#d97706",
          "font-size": axisTitleSize,
          "font-weight": "700",
          "pointer-events": "none",
        });
        avgLbl.textContent = `活躍均 ${formatShortMetricValue(avgVal, metric)}`;
        svg.appendChild(avgLbl);
      }
    }

    const slotW = plotW / Math.max(1, keys.length);
    const totalPts = keys.map((pt, i) => ({
      ...pt,
      x: useBarChart
        ? padL + slotW * (i + 0.5)
        : (keys.length === 1 ? padL + plotW / 2 : padL + (i / (keys.length - 1)) * plotW),
      y: padT + plotH * (1 - pt.totalSec / maxSec),
    }));

    const slotsPerDay = isHourlyView && bucketHours > 0 ? Math.round(24 / bucketHours) : 1;
    const labelStep = isHourlyView && keys.length > 48
      ? (keys.length > 120 ? slotsPerDay * 2 : slotsPerDay)
      : (keys.length > 36 ? 6 : keys.length > 15 ? 3 : 1);

    if (useBarChart) {
      const maxTotalBarW = Math.min(48, Math.max(3, slotW * 0.68));
      const barRx = maxTotalBarW >= 14 ? "5" : maxTotalBarW >= 8 ? "3" : "2";
      // Layer 0: Subtle background trend line & glow behind bars
      if (!hasOverlay && totalPts.length >= 2) {
        const bgPath = buildSmoothPaths(totalPts, baseY);
        if (bgPath.areaD) {
          svg.appendChild(svgEl("path", { d: bgPath.areaD, fill: "url(#hv-trend-bg-grad)", "pointer-events": "none" }));
        }
        if (bgPath.lineD) {
          svg.appendChild(svgEl("path", {
            d: bgPath.lineD,
            fill: "none",
            stroke: "#1a73e8",
            "stroke-opacity": "0.34",
            "stroke-width": "2",
            "stroke-dasharray": "4 3",
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
            "pointer-events": "none",
          }));
        }
      }
      // Layer 1: Total bars (solid blue when no overlay, soft backdrop when comparing members)
      totalPts.forEach((pt) => {
        if (pt.totalSec <= 0) return;
        const barH = Math.max(3, baseY - pt.y);
        const rect = svgEl("rect", {
          x: (pt.x - maxTotalBarW / 2).toFixed(1),
          y: pt.y.toFixed(1),
          width: maxTotalBarW.toFixed(1),
          height: barH.toFixed(1),
          rx: barRx,
          fill: "url(#hv-total-grad)",
          stroke: "#1a73e8",
          "stroke-opacity": hasOverlay ? "0.28" : "0.85",
          "stroke-width": hasOverlay ? "0.8" : "1",
          class: pt.drillMonth ? "me-trend-dot" : "",
        });
        const t = svgEl("title");
        t.textContent = `${pt.key}：${formatMetricValue(pt.totalSec, metric)}${pt.drillMonth ? "（點擊切換至該月）" : ""}`;
        rect.appendChild(t);
        if (pt.drillMonth) {
          rect.addEventListener("click", () => {
            selectedYear = pt.drillMonth.year;
            selectedMonth = `${pt.drillMonth.year}-${pt.drillMonth.mm}`;
            currentRange = "month";
            $("meYearSelect").value = selectedYear;
            resetMonthSelector(true);
            $("meMonthSelect").value = pt.drillMonth.mm;
            updateRangeControlStyles();
            loadDashboard();
          });
        }
        svg.appendChild(rect);
        if (!hasOverlay && keys.length <= 14) {
          const valLbl = svgEl("text", {
            x: pt.x.toFixed(1),
            y: Math.max(12, pt.y - 7).toFixed(1),
            "text-anchor": "middle",
            fill: "currentColor",
            "fill-opacity": "0.82",
            "font-size": "11",
            "font-weight": "700",
          });
          valLbl.textContent = formatShortMetricValue(pt.totalSec, metric);
          svg.appendChild(valLbl);
        }
      });

      // Layer 2: Member comparison grouped bars inside each slot
      if (hasOverlay) {
        const n = activeIds.length;
        const innerGap = keys.length > 24 ? 1 : 3;
        const groupW = Math.min(maxTotalBarW * 0.92, n * 24 + (n - 1) * innerGap);
        const subW = Math.max(3, (groupW - (n - 1) * innerGap) / n);
        const subRx = subW >= 8 ? "3" : "1.5";
        totalPts.forEach((pt) => {
          const startX = pt.x - groupW / 2;
          activeIds.forEach((cid, idx) => {
            const mSec = Number(pt.perMember[cid] || 0);
            if (mSec <= 0) return;
            const info = memberById.get(cid);
            const color = info?.accent || "#e53935";
            const my = padT + plotH * (1 - mSec / maxSec);
            const mh = Math.max(3, baseY - my);
            const mx = startX + idx * (subW + innerGap);
            const rect = svgEl("rect", {
              x: mx.toFixed(1),
              y: my.toFixed(1),
              width: subW.toFixed(1),
              height: mh.toFixed(1),
              rx: subRx,
              fill: color,
              "fill-opacity": "0.88",
            });
            const pct = pt.totalSec > 0 ? Math.round((mSec / pt.totalSec) * 100) : 0;
            const t = svgEl("title");
            t.textContent = `${pt.key} · ${info?.name || cid}：${formatMetricValue(mSec, metric)} / 全體 ${formatMetricValue(pt.totalSec, metric)}（${pct}%）`;
            rect.appendChild(t);
            svg.appendChild(rect);
            if (n <= 2 && keys.length <= 14) {
              const valLbl = svgEl("text", {
                x: (mx + subW / 2).toFixed(1),
                y: Math.max(12, my - 6).toFixed(1),
                "text-anchor": "middle",
                fill: color,
                "font-size": "10.5",
                "font-weight": "700",
              });
              valLbl.textContent = formatShortMetricValue(mSec, metric);
              svg.appendChild(valLbl);
            }
          });
        });
      }
    } else {
      // Polyline chart for > 14 data points (e.g. 30d, full month, 24h)
      const totalPaths = buildSmoothPaths(totalPts, baseY);
      if (totalPaths.areaD) {
        svg.appendChild(svgEl("path", { d: totalPaths.areaD, fill: "url(#hv-total-grad)" }));
        svg.appendChild(svgEl("path", {
          d: totalPaths.lineD,
          fill: "none",
          stroke: "#1a73e8",
          "stroke-opacity": hasOverlay ? "0.32" : "1",
          "stroke-width": hasOverlay ? "1.8" : "2.4",
          "stroke-dasharray": hasOverlay ? "4 4" : "none",
          "stroke-linecap": "round",
          "stroke-linejoin": "round",
        }));
      }

      if (hasOverlay) {
        activeIds.forEach((cid, idx) => {
          const info = memberById.get(cid);
          const color = info?.accent || "#e53935";
          const mPts = keys.map((pt, i) => {
            const mSec = Number(pt.perMember[cid] || 0);
            return { ...pt, colIndex: i, mSec, x: totalPts[i].x, y: padT + plotH * (1 - mSec / maxSec) };
          });
          const mPaths = buildSmoothPaths(mPts, baseY);
          if (mPaths.areaD) {
            svg.appendChild(svgEl("path", { d: mPaths.areaD, fill: `url(#hv-mem-grad-${idx})` }));
            svg.appendChild(svgEl("path", {
              d: mPaths.lineD,
              fill: "none",
              stroke: color,
              "stroke-width": "2.5",
              "stroke-linecap": "round",
              "stroke-linejoin": "round",
            }));
          }
          mPts.forEach((pt) => {
            if (pt.mSec <= 0) return;
            const dot = svgEl("circle", {
              cx: pt.x.toFixed(1),
              cy: pt.y.toFixed(1),
              r: "4",
              fill: color,
              stroke: "#ffffff",
              "stroke-width": "1.5",
              class: "me-trend-dot",
            });
            const pct = pt.totalSec > 0 ? Math.round((pt.mSec / pt.totalSec) * 100) : 0;
            const t = svgEl("title");
            t.textContent = `${pt.key} · ${info?.name || cid}：${formatMetricValue(pt.mSec, metric)} / 全體 ${formatMetricValue(pt.totalSec, metric)}（${pct}%）`;
            dot.appendChild(t);
            svg.appendChild(dot);
          });
        });
      } else {
        totalPts.forEach((pt) => {
          if (pt.totalSec <= 0) return;
          const dot = svgEl("circle", {
            cx: pt.x.toFixed(1),
            cy: pt.y.toFixed(1),
            r: "3.8",
            fill: "#1a73e8",
            stroke: "#ffffff",
            "stroke-width": "1.5",
            class: "me-trend-dot",
          });
          const t = svgEl("title");
          t.textContent = `${pt.key}：${formatMetricValue(pt.totalSec, metric)}${pt.drillMonth ? "（點擊切換至該月）" : ""}`;
          dot.appendChild(t);
          if (pt.drillMonth) {
            dot.addEventListener("click", () => {
              selectedYear = pt.drillMonth.year;
              selectedMonth = `${pt.drillMonth.year}-${pt.drillMonth.mm}`;
              currentRange = "month";
              $("meYearSelect").value = selectedYear;
              resetMonthSelector(true);
              $("meMonthSelect").value = pt.drillMonth.mm;
              updateRangeControlStyles();
              loadDashboard();
            });
          }
          svg.appendChild(dot);
        });
      }
    }

    // X-axis labels
    const showLastTick = !(isHourlyView && keys.length > 48);
    const effectiveLabelStep = isCompactChart && isHourlyView && keys.length > 48
      ? Math.max(labelStep, slotsPerDay * 2)
      : labelStep;
    totalPts.forEach((pt, i) => {
      if (i % effectiveLabelStep === 0 || (showLastTick && i === totalPts.length - 1)) {
        const xLbl = svgEl("text", {
          x: pt.x.toFixed(1),
          y: (H - 22).toFixed(1),
          "text-anchor": "middle",
          fill: "currentColor",
          "fill-opacity": "0.75",
          "font-size": axisFontSize,
          "font-weight": "600",
        });
        xLbl.textContent = pt.label;
        svg.appendChild(xLbl);
      }
    });

    // X-axis meaning title (bottom-center)
    const xAxisText = isHourlyView
      ? (bucketHours === 1 ? "橫軸：日期與時段（每 1 小時一格）" : `橫軸：日期與時段（每 ${bucketHours} 小時一格）`)
      : (keys[0]?.drillMonth ? "橫軸：月份（點擊直條切換至該月）" : "橫軸：日期");
    const xTitleEl = svgEl("text", {
      x: (padL + plotW / 2).toFixed(1),
      y: (H - 4).toFixed(1),
      "text-anchor": "middle",
      fill: "currentColor",
      "fill-opacity": "0.62",
      "font-size": axisTitleSize,
      "font-weight": "600",
    });
    xTitleEl.textContent = xAxisText;
    svg.appendChild(xTitleEl);

    box.appendChild(svg);
  }

  function renderDashboardData(data, state) {
    cachedCloudData = data;
    const rangeLabel = rangeDisplayLabel();
    const summary = data.summary || { total_seconds: 0, total_watch_count: 0, total_videos: 0, total_channels: 0 };
    const rawChannels = Array.isArray(data.channels) ? data.channels : [];
    const channels = computeChannelsForMetric(rawChannels, currentMetric);
    const recent = Array.isArray(data.recent) ? data.recent : [];
    const favChannels = Array.isArray(data.favorites) ? data.favorites.filter((f) => f.target_type === "channel") : [];
    const favVideos = Array.isArray(data.favorites) ? data.favorites.filter((f) => f.target_type === "video") : [];
    const totalRoster = Math.max(68, memberDirectory.length);

    const totalViews =
      summary.total_watch_count !== undefined
        ? Number(summary.total_watch_count || 0)
        : rawChannels.reduce((sum, c) => sum + Number(c.watch_count || 0), 0);

    const srcPrefix =
      currentSource === "viewer"
        ? "影片"
        : currentSource === "music"
          ? "歌回"
          : currentSource === "shorts"
            ? "Shorts "
            : "累計總";
    const kpiTitleByMetric =
      currentMetric === "views"
        ? `${srcPrefix}點擊次數`
        : currentMetric === "videos"
          ? `${srcPrefix}不重複影片`
          : currentSource === "viewer"
            ? "影片觀看時長"
            : currentSource === "music"
              ? "歌回聆聽時長"
              : currentSource === "shorts"
                ? "Shorts 觀看時長"
                : "累計總觀看時長";
    const vidLabel =
      currentSource === "viewer"
        ? "區間觀看影片"
        : currentSource === "music"
          ? "區間聆聽歌回"
          : currentSource === "shorts"
            ? "區間觀看 Shorts"
            : "區間觀看影片";
    const rangeHintEl = $("meRangeHint");
    if (rangeHintEl) rangeHintEl.textContent = `目前統計範圍：${rangeLabel}（總統計、探索星圖與成員佔比皆同步連動）`;
    $("kpiHoursLabel").textContent = `${kpiTitleByMetric}（${rangeLabel}）`;
    const vidLblEl = $("kpiVideosLabel");
    if (vidLblEl) vidLblEl.textContent = vidLabel;
    $("kpiHours").textContent =
      currentMetric === "views"
        ? `${totalViews} 次`
        : currentMetric === "videos"
          ? `${Number(summary.total_videos || 0)} 支`
          : formatDuration(summary.total_seconds);
    $("kpiVideos").textContent =
      currentMetric === "videos"
        ? `${totalViews} 次點擊`
        : `${summary.total_videos} 支`;
    const explored = Math.min(totalRoster, Number(summary.total_channels || 0));
    $("kpiExplored").textContent = `${explored} / ${totalRoster}`;
    $("kpiExploredBar").style.width = `${Math.round((explored / totalRoster) * 100)}%`;
    $("kpiFavorites").textContent = `${favChannels.length} 位 / ${favVideos.length} 支`;

    const rankHead = $("meChannelRankHeading");
    if (rankHead) {
      rankHead.textContent =
        currentMetric === "views"
          ? "最常看成員與點擊佔比"
          : currentMetric === "videos"
            ? "最常看成員與不重複影片佔比"
            : "最常看成員與觀看佔比";
    }

    renderConstellation(channels, state);
    if (global.HoloMeRecapBackup && typeof global.HoloMeRecapBackup.onDashboardRendered === "function") {
      global.HoloMeRecapBackup.onDashboardRendered({
        data,
        state,
        range: currentRange,
        rangeLabel,
        source: currentSource,
        selectedYear,
        selectedMonth,
        memberDirectory,
        memberById,
        refreshDashboard: loadDashboard,
      });
    }
    renderDailyChart(
      data.daily || [],
      data.daily_by_channel || {},
      {
        hourly_date: data.hourly_date || null,
        hourly: data.hourly || [],
        hourly_by_channel: data.hourly_by_channel || {},
      },
      data.recent || []
    );
    renderMemberPicker(state, $("meMemberSearch").value);

    // Channel ranking (synced with time filter)
    const rankBox = $("meChannelRank");
    rankBox.replaceChildren();
    if (channels.length === 0) {
      rankBox.appendChild(el("div", "me-empty", `在「${rangeLabel}」範圍內尚無觀看統計。`));
    } else {
      for (const c of channels.slice(0, 20)) {
        const isSelected = selectedChannelIds.has(c.channel_id);
        const item = el("div", isSelected ? "me-rank-item is-selected" : "me-rank-item");
        const accent = memberById.get(c.channel_id)?.accent;
        if (accent) item.style.setProperty("--me-selected-accent", accent);
        item.title = isSelected ? "再次點擊取消複選" : "點擊複選疊加到上方趨勢圖";
        item.addEventListener("click", (e) => {
          if (e.target.closest("button")) return;
          if (selectedChannelIds.has(c.channel_id)) selectedChannelIds.delete(c.channel_id);
          else selectedChannelIds.add(c.channel_id);
          loadDashboard();
        });
        const top = el("div", "me-rank-top");
        top.appendChild(el("span", "me-rank-name", c.channel_name || memberById.get(c.channel_id)?.name || c.channel_id));

        const meta = el("span", "me-rank-meta");
        meta.appendChild(el("span", "", `${c.percentage}% · ${formatMetricValue(c.metric_value, currentMetric)}`));
        const isFav = state.favorites.has(c.channel_id);
        const followBtn = el("button", "me-follow-btn", isFav ? "✓ 已關注" : "+ 關注");
        followBtn.type = "button";
        followBtn.setAttribute("aria-pressed", String(isFav));
        followBtn.addEventListener("click", async () => {
          await global.HoloUser.toggleFavoriteChannel(c.channel_id);
          loadDashboard();
        });
        meta.appendChild(followBtn);
        top.appendChild(meta);

        const track = el("div", "me-progress-track");
        const fill = el("div", "me-progress-fill");
        fill.style.width = `${Math.max(2, Math.min(100, Number(c.percentage || 0)))}%`;
        if (accent) fill.style.background = accent;
        track.appendChild(fill);

        item.appendChild(top);
        item.appendChild(track);
        rankBox.appendChild(item);
      }
    }

    // Favorite channels (people)
    const favBox = $("meFavList");
    favBox.replaceChildren();
    if (favChannels.length === 0) {
      favBox.appendChild(el("div", "me-empty", "尚未關注任何成員，點右上角「+ 瀏覽全部 68 位成員」或星圖即可加入！"));
    } else {
      const chNameMap = new Map(channels.map((c) => [c.channel_id, c.channel_name]));
      for (const f of favChannels) {
        const row = el("div", "me-fav-item");
        const name = chNameMap.get(f.target_id) || memberById.get(f.target_id)?.name || f.target_id;
        const isPrimary = state.primaryOshi === f.target_id;
        row.appendChild(el("span", "me-rank-name", isPrimary ? `👑 ${name}（主推）` : name));
        const act = el("div", "me-recent-actions");
        const oshiBtn = el("button", "me-follow-btn", isPrimary ? "取消主推" : "設為主推");
        oshiBtn.type = "button";
        oshiBtn.setAttribute("aria-pressed", String(isPrimary));
        oshiBtn.addEventListener("click", async () => {
          await global.HoloUser.setPrimaryOshi(isPrimary ? null : f.target_id);
          loadDashboard();
        });
        act.appendChild(oshiBtn);
        const removeBtn = el("button", "me-secondary-btn", "取消關注");
        removeBtn.type = "button";
        removeBtn.addEventListener("click", async () => {
          await global.HoloUser.toggleFavoriteChannel(f.target_id);
          loadDashboard();
        });
        act.appendChild(removeBtn);
        row.appendChild(act);
        favBox.appendChild(row);
      }
    }

    // Favorite videos (dedicated Saved Videos tab with VOD multi-select)
    renderSavedVideosTab(favVideos, recent, state);

    // Recent watch history (viewer) & Recent music history (/m/) in two separate sections
    function createEmptyCtaIcon(kind) {
      const NS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "0 0 20 20");
      svg.setAttribute("width", "15");
      svg.setAttribute("height", "15");
      svg.setAttribute("aria-hidden", "true");
      svg.setAttribute("class", "me-empty-cta-ico");
      if (kind === "music") {
        const p = document.createElementNS(NS, "path");
        p.setAttribute("d", "M14.5 3.5v8.7a2.8 2.8 0 1 1-1.5-2.48V6.2l-6 1.4v6.6a2.8 2.8 0 1 1-1.5-2.48V5.6l9-2.1Z");
        p.setAttribute("fill", "currentColor");
        svg.appendChild(p);
      } else {
        const p = document.createElementNS(NS, "path");
        p.setAttribute("d", "M6.5 4.8 15.2 10l-8.7 5.2V4.8Z");
        p.setAttribute("fill", "currentColor");
        svg.appendChild(p);
      }
      return svg;
    }

    function renderHistoryRows(container, list, isMusic, emptyText, emptyCta) {
      if (!container) return;
      container.replaceChildren();
      if (list.length === 0) {
        const emptyWrap = el("div", "me-empty");
        emptyWrap.appendChild(el("div", "me-empty-text", emptyText));
        if (emptyCta && emptyCta.href && emptyCta.label) {
          const cta = el("a", isMusic ? "me-empty-cta is-music" : "me-empty-cta");
          cta.href = emptyCta.href;
          cta.appendChild(createEmptyCtaIcon(emptyCta.icon));
          cta.appendChild(el("span", "", emptyCta.label));
          emptyWrap.appendChild(cta);
        }
        container.appendChild(emptyWrap);
        return;
      }
      for (const r of list) {
        const row = el("div", "me-recent-item");
        const img = el("img", "me-recent-thumb");
        img.src = `https://i.ytimg.com/vi/${encodeURIComponent(r.video_id)}/mqdefault.jpg`;
        img.alt = "";
        img.loading = "lazy";
        row.appendChild(img);

        const info = el("div");
        const titleLink = el("a", "me-recent-title", r.video_title || r.video_id);
        const posSec = Math.floor(Number(r.last_position || 0));
        if (isMusic) {
          titleLink.href = posSec > 10
            ? `/m/${encodeURIComponent(r.video_id)}/${posSec}`
            : `/m/${encodeURIComponent(r.video_id)}`;
        } else {
          const posParam = posSec > 10 ? `&t=${posSec}` : "";
          const chParam = r.channel_id ? `&ch=${encodeURIComponent(r.channel_id)}` : "";
          titleLink.href = `/viewer/?stream=${encodeURIComponent(r.video_id)}${posParam}${chParam}`;
        }
        info.appendChild(titleLink);

        const subParts = [
          r.channel_name || memberById.get(r.channel_id)?.name || r.channel_id,
          `累計 ${formatDuration(r.watch_seconds)}`,
        ];
        if (Number(r.watch_count || 0) > 1) {
          subParts.push(`觀看 ${Number(r.watch_count)} 次`);
        }
        if (posSec > 10) {
          subParts.push(`${isMusic ? "續聽點" : "續看點"} ${formatPosition(posSec)}`);
        }
        if (r.last_watched_at) subParts.push(formatDate(r.last_watched_at));
        info.appendChild(el("div", "me-recent-sub", subParts.join(" · ")));
        row.appendChild(info);

        const actWrap = el("div", "me-recent-actions");
        if (state.authenticated) {
          const isSaved = state.favoriteVideos.has(r.video_id);
          const saveBtn = el("button", "me-follow-btn", isSaved ? "✓ 已收藏" : "🔖 收藏影片");
          saveBtn.type = "button";
          saveBtn.setAttribute("aria-pressed", String(isSaved));
          saveBtn.addEventListener("click", async () => {
            const ok = await global.HoloUser.toggleFavoriteVideo(r.video_id, {
              video_title: r.video_title,
              channel_id: r.channel_id,
              channel_name: r.channel_name,
            });
            if (state.authenticated || ok) loadDashboard();
          });
          actWrap.appendChild(saveBtn);
        }

        const delBtn = el("button", "me-secondary-btn", "移除");
        delBtn.type = "button";
        delBtn.addEventListener("click", async () => {
          const srcKey = r.source === "music" ? "music" : (r.source === "shorts" ? "shorts" : "viewer");
          if (state.authenticated) {
            await fetch(`/api/user/watch?video_id=${encodeURIComponent(r.video_id)}&source=${srcKey}`, {
              method: "DELETE",
              credentials: "same-origin",
            });
          } else {
            global.HoloUser.clearAnonWatchHistory(r.video_id, srcKey);
          }
          loadDashboard();
        });
        actWrap.appendChild(delBtn);
        row.appendChild(actWrap);
        container.appendChild(row);
      }
    }

    const viewerRecent = recent.filter((r) => r.source !== "music" && r.source !== "shorts").slice(0, 50);
    const musicRecent = recent.filter((r) => r.source === "music").slice(0, 50);
    const shortsRecent = recent.filter((r) => r.source === "shorts").slice(0, 50);
    renderHistoryRows($("meRecentList"), viewerRecent, false, "目前沒有影片觀看紀錄。", {
      href: "/",
      label: "前往今日直播",
      icon: "live",
    });
    renderHistoryRows($("meRecentMusicList"), musicRecent, true, "目前沒有歌回聆聽紀錄，去 HoloDocchi Music 聽幾首歌就會出現在這裡。", {
      href: "/m",
      label: "前往 HoloDocchi Music",
      icon: "music",
    });
    if ($("meRecentShortsList")) {
      renderHistoryRows($("meRecentShortsList"), shortsRecent, false, "目前沒有 Shorts 觀看紀錄，去推し專區滑幾支短片就會出現在這裡。", {
        href: "/oshi/",
        label: "前往推し專區",
        icon: "live",
      });
    }
  }

  async function loadDashboard() {
    await loadMemberDirectory();
    if (seedLocalPreviewData(false) && global.HoloUser) {
      await global.HoloUser.refresh();
    }
    const state = global.HoloUser ? global.HoloUser.getState() : { loaded: false, authenticated: false, favorites: new Set(), favoriteVideos: new Set() };
    if (!state.loaded && global.HoloUser) {
      await global.HoloUser.refresh();
    }
    const fresh = global.HoloUser.getState();

  const AUTH_ERROR_MESSAGES = {
    discord_already_linked: "此 Discord 帳號已經綁定在另一個 HoloDocchi 帳號，為避免資料遺失已取消本次綁定。",
    google_already_linked: "此 Google 帳號已經綁定在另一個 HoloDocchi 帳號，為避免資料遺失已取消本次綁定。",
    invalid_state: "登入驗證已逾時或狀態無效，請重新操作一次。",
    invalid_discord_state: "Discord 登入驗證已逾時或狀態無效，請重新操作一次。",
    link_requires_session: "請先登入原帳號，再進行帳號綁定。",
    discord_token_failed: "Discord 驗證暫時失敗，請稍後再試。",
    token_exchange_failed: "Google 驗證暫時失敗，請稍後再試。",
  };

  function consumeAuthErrorParam() {
    try {
      const params = new URLSearchParams(global.location.search || "");
      const code = params.get("auth_error");
      if (!code) return "";
      params.delete("auth_error");
      const nextUrl = `${global.location.pathname}${params.toString() ? `?${params.toString()}` : ""}${global.location.hash || ""}`;
      global.history.replaceState(null, "", nextUrl);
      return AUTH_ERROR_MESSAGES[code] || `驗證未完成（${code}），請稍後再試。`;
    } catch {
      return "";
    }
  }

  let pendingAuthErrorMsg = consumeAuthErrorParam();

  let displayNameBound = false;
  function initDisplayNameSetting(fresh) {
    const inp = $("meDisplayNameInput");
    const btn = $("meDisplayNameSaveBtn");
    const statusEl = $("meDisplayNameStatus");
    if (!inp || !btn) return;
    const saved =
      fresh && fresh.user && fresh.user.settings && typeof fresh.user.settings.display_name === "string"
        ? fresh.user.settings.display_name
        : "";
    inp.value = saved;
    if (displayNameBound) return;
    displayNameBound = true;

    const doSave = async () => {
      const nextVal = inp.value.trim().slice(0, 30);
      btn.disabled = true;
      if (statusEl) statusEl.textContent = "儲存中…";
      try {
        const res = await fetch("/api/user/settings", {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ settings: { display_name: nextVal } }),
        });
        if (res.ok) {
          if (statusEl) {
            statusEl.textContent = nextVal ? `已儲存暱稱「${nextVal}」` : "已清空，將使用預設名稱";
          }
          if (global.HoloUser && typeof global.HoloUser.refresh === "function") {
            global.HoloUser.refresh().catch(() => {});
          }
        } else if (statusEl) {
          statusEl.textContent = "儲存失敗，請稍後再試";
        }
      } catch {
        if (statusEl) statusEl.textContent = "網路錯誤，請稍後再試";
      } finally {
        btn.disabled = false;
      }
    };

    btn.addEventListener("click", doSave);
    inp.addEventListener("keydown", (ev) => {
      if (ev.isComposing || ev.keyCode === 229) return;
      if (ev.key === "Enter") {
        ev.preventDefault();
        doSave();
      }
    });
  }

  let aiTokenBound = false;
  async function initAiTokenSetting() {
    const sec = $("meAiTokenSection");
    const issueBtn = $("meAiTokenIssueBtn");
    const revokeBtn = $("meAiTokenRevokeBtn");
    const copyBtn = $("meAiTokenCopyBtn");
    const outWrap = $("meAiTokenOutputWrap");
    const outInput = $("meAiTokenValue");
    const statusEl = $("meAiTokenStatus");
    if (!sec || !issueBtn) return;

    const refreshStatus = async () => {
      try {
        const res = await fetch("/api/user/ai-token", { credentials: "same-origin" });
        if (!res.ok) return;
        const data = await res.json();
        if (data && data.has_token) {
          const ts = data.issued_at ? new Date(data.issued_at * 1000).toLocaleString("zh-TW") : "";
          if (statusEl && (!outWrap || outWrap.hidden)) {
            statusEl.textContent = ts ? `已啟用（版本 #${data.token_version}，產生於 ${ts}）` : `已啟用（版本 #${data.token_version}）`;
          }
          issueBtn.textContent = "重新產生 AI Token";
          if (revokeBtn) revokeBtn.hidden = false;
        } else {
          if (statusEl && (!outWrap || outWrap.hidden)) statusEl.textContent = "尚未產生權杖";
          issueBtn.textContent = "產生 AI Token";
          if (revokeBtn) revokeBtn.hidden = true;
        }
      } catch {
        // non-fatal
      }
    };

    await refreshStatus();
    if (aiTokenBound) return;
    aiTokenBound = true;

    issueBtn.addEventListener("click", async () => {
      issueBtn.disabled = true;
      if (statusEl) statusEl.textContent = "產生中…";
      try {
        const res = await fetch("/api/user/ai-token", { method: "POST", credentials: "same-origin" });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.token) {
          if (outInput) outInput.value = data.token;
          if (outWrap) outWrap.hidden = false;
          if (revokeBtn) revokeBtn.hidden = false;
          issueBtn.textContent = "重新產生 AI Token";
          if (statusEl) statusEl.textContent = "已產生新權杖（僅顯示這一次，請立刻複製；舊權杖已失效）";
        } else if (statusEl) {
          statusEl.textContent = "產生失敗，請重新登入後再試";
        }
      } catch {
        if (statusEl) statusEl.textContent = "網路錯誤，請稍後再試";
      } finally {
        issueBtn.disabled = false;
      }
    });

    if (copyBtn && outInput) {
      copyBtn.addEventListener("click", async () => {
        if (!outInput.value) return;
        try {
          await navigator.clipboard.writeText(outInput.value);
          if (statusEl) statusEl.textContent = "已複製到剪貼簿！可貼給 AI 代理（Authorization: Bearer ...）";
        } catch {
          outInput.select();
          if (statusEl) statusEl.textContent = "已選取權杖，請按 Ctrl/Cmd+C 複製";
        }
      });
    }

    if (revokeBtn) {
      revokeBtn.addEventListener("click", async () => {
        if (!global.confirm("確定要撤銷目前的 AI Token 嗎？外部 AI 代理將立即失去寫入權限。")) return;
        revokeBtn.disabled = true;
        if (statusEl) statusEl.textContent = "撤銷中…";
        try {
          const res = await fetch("/api/user/ai-token", { method: "DELETE", credentials: "same-origin" });
          if (res.ok) {
            if (outInput) outInput.value = "";
            if (outWrap) outWrap.hidden = true;
            revokeBtn.hidden = true;
            issueBtn.textContent = "產生 AI Token";
            if (statusEl) statusEl.textContent = "已撤銷權杖，舊權杖已失效";
          } else if (statusEl) {
            statusEl.textContent = "撤銷失敗，請稍後再試";
          }
        } catch {
          if (statusEl) statusEl.textContent = "網路錯誤，請稍後再試";
        } finally {
          revokeBtn.disabled = false;
        }
      });
    }
  }

  async function loadAndRenderIdentities() {
    const listEl = $("meIdentitiesList");
    const statusEl = $("meIdentityStatus");
    const errEl = $("meIdentityErrorBanner");
    if (!listEl) return;
    if (errEl) {
      if (pendingAuthErrorMsg) {
        errEl.textContent = pendingAuthErrorMsg;
        errEl.hidden = false;
      } else {
        errEl.hidden = true;
      }
    }
    try {
      const res = await fetch("/api/user/identities", { credentials: "same-origin" });
      if (!res.ok) return;
      const data = await res.json();
      const identities = Array.isArray(data.identities) ? data.identities : [];
      const googleIdent = identities.find((i) => i.provider === "google");
      const discordIdent = identities.find((i) => i.provider === "discord");
      const canUnlink = Boolean(googleIdent && discordIdent);
      const nextTarget = encodeURIComponent("/me/?tab=settings");

      const rows = [
        {
          provider: "google",
          label: "Google 帳號",
          configured: Boolean(data.google_configured),
          ident: googleIdent,
          linkUrl: `/auth/google/start?mode=link&next=${nextTarget}`,
          unlinkUrl: "/api/user/identities/google",
        },
        {
          provider: "discord",
          label: "Discord 帳號",
          configured: Boolean(data.discord_configured),
          ident: discordIdent,
          linkUrl: `/auth/discord/start?mode=link&next=${nextTarget}`,
          unlinkUrl: "/api/user/identities/discord",
        },
      ];

      listEl.replaceChildren();
      for (const r of rows) {
        const rowEl = document.createElement("div");
        rowEl.className = "me-setting-row";

        const info = document.createElement("div");
        info.className = "me-setting-info";
        const titleEl = document.createElement("div");
        titleEl.className = "me-setting-title";
        titleEl.textContent = r.label;
        const descEl = document.createElement("div");
        descEl.className = "me-setting-desc";
        if (r.ident) {
          descEl.textContent = r.ident.provider_username
            ? `已連結：${r.ident.provider_username}`
            : `已連結（ID: ${r.ident.provider_user_id}）`;
        } else if (!r.configured) {
          descEl.textContent = "目前尚未啟用此登入方式。";
        } else {
          descEl.textContent = "尚未連結，點擊右側按鈕即可綁定至目前帳號。";
        }
        info.append(titleEl, descEl);

        const actions = document.createElement("div");
        actions.className = "me-identity-actions";

        if (r.ident) {
          const badge = document.createElement("span");
          badge.className = "me-identity-badge";
          badge.textContent = "已連結";
          actions.appendChild(badge);
          if (canUnlink) {
            const unlinkBtn = document.createElement("button");
            unlinkBtn.type = "button";
            unlinkBtn.className = "me-secondary-btn";
            unlinkBtn.textContent = "解除綁定";
            unlinkBtn.addEventListener("click", async () => {
              if (!global.confirm(`確定要解除 ${r.label} 的綁定嗎？`)) return;
              if (statusEl) statusEl.textContent = "處理中…";
              const uRes = await fetch(r.unlinkUrl, { method: "DELETE", credentials: "same-origin" });
              if (uRes.ok) {
                if (statusEl) statusEl.textContent = `已解除 ${r.label} 綁定`;
                await loadAndRenderIdentities();
              } else {
                if (statusEl) statusEl.textContent = "無法解除唯一的登入方式";
              }
            });
            actions.appendChild(unlinkBtn);
          }
        } else if (r.configured) {
          const linkBtn = document.createElement("a");
          linkBtn.className = r.provider === "discord" ? "me-discord-btn" : "me-primary-btn";
          linkBtn.href = r.linkUrl;
          linkBtn.textContent = `綁定 ${r.label}`;
          actions.appendChild(linkBtn);
        }

        rowEl.append(info, actions);
        listEl.appendChild(rowEl);
      }
    } catch {
      // ignore
    }
  }

    const loginGate = $("meLoginGate");
    const authedContent = $("meAuthedContent");
    const logoutBtn = $("meLogoutBtn");
    const nousagiTunerLink = $("meNousagiTunerLink");
    isDashboardUnlocked = Boolean(fresh.authenticated || isGuestMode());
    if (logoutBtn) logoutBtn.hidden = !isDashboardUnlocked;
    if (nousagiTunerLink) nousagiTunerLink.hidden = true;

    if (!isDashboardUnlocked) {
      if (loginGate) {
        const nextPath = `${global.location.pathname || "/me/"}${activeMeTab === "oshi" ? "" : (global.location.search || "")}`;
        const btn = $("meLoginGateBtn");
        if (btn) {
          btn.href = `/auth/google/start?next=${encodeURIComponent(nextPath)}`;
          btn.hidden = fresh.google_configured === false;
        }
        const dcBtn = $("meDiscordLoginBtn");
        if (dcBtn) {
          dcBtn.href = `/auth/discord/start?next=${encodeURIComponent(nextPath)}`;
          dcBtn.hidden = !fresh.discord_configured;
        }
        const errBanner = $("meAuthErrorBanner");
        if (errBanner) {
          if (pendingAuthErrorMsg) {
            errBanner.textContent = pendingAuthErrorMsg;
            errBanner.hidden = false;
          } else {
            errBanner.hidden = true;
          }
        }
      }
      syncMeGateAndPanes();
      return;
    }

    syncMeGateAndPanes();
    renderHeaderAndSettings(fresh);

    if (!fresh.authenticated) {
      renderDashboardData(buildLocalDashboard(), fresh);
      return;
    }

    setGuestMode(false);
    initDisplayNameSetting(fresh);
    initAiTokenSetting();
    loadAndRenderIdentities();

    try {
      const q = new URLSearchParams({ range: currentRange, source: currentSource });
      if (currentRange === "year" && selectedYear) q.set("year", selectedYear);
      if (currentRange === "month" && selectedMonth) q.set("month", selectedMonth);
      if (selectedChannelIds.size > 0) q.set("channel_ids", Array.from(selectedChannelIds).join(","));
      const res = await fetch(`/api/user/dashboard?${q.toString()}`, { credentials: "same-origin" });
      if (res.ok) {
        const data = await res.json();
        renderDashboardData(data, fresh);
        return;
      }
    } catch {
      // fallback to empty structure
    }
    renderDashboardData({ summary: { total_seconds: 0, total_videos: 0, total_channels: 0 }, channels: [], recent: [], daily: [], daily_by_channel: {}, favorites: [] }, fresh);
  }

  function updateRangeControlStyles() {
    const metricTabs = $("meMetricTabs")?.querySelectorAll("button[data-metric]") || [];
    for (const b of metricTabs) {
      const active = b.dataset.metric === currentMetric;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    }

    const sourceTabs = $("meSourceTabs")?.querySelectorAll("button[data-source]") || [];
    for (const b of sourceTabs) {
      const active = b.dataset.source === currentSource;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    }

    const tabs = $("meRangeTabs").querySelectorAll("button[data-range]");
    for (const b of tabs) {
      const active = b.dataset.range === currentRange;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    }
    const isYearOrMonth = currentRange === "year" || currentRange === "month";
    $("meYearSelect").classList.toggle("active", isYearOrMonth);
    $("meMonthSelect").classList.toggle("active", currentRange === "month");
    if (!isYearOrMonth) {
      $("meYearSelect").value = "";
      resetMonthSelector(false);
    }
  }

  function bindControls() {
    $("meSyncToggle").addEventListener("change", async (e) => {
      const checked = e.target.checked;
      $("meSettingStatus").textContent = "儲存中…";
      const res = await global.HoloUser.updateSettings({ sync_yt_embed: checked });
      $("meSettingStatus").textContent = res.ok
        ? (checked ? "已開啟：下次載入播放器將改用標準 YouTube 嵌入" : "已關閉：改回 youtube-nocookie 隱私模式")
        : "儲存失敗，請稍後再試";
    });

    const saToggle = $("meShortsAutoplayToggle");
    if (saToggle && global.HoloUser && typeof global.HoloUser.setShortsAutoplay === "function") {
      saToggle.checked = Boolean(global.HoloUser.getShortsAutoplay());
      saToggle.addEventListener("change", async (e) => {
        const checked = e.target.checked;
        $("meSettingStatus").textContent = "儲存中…";
        const res = await global.HoloUser.setShortsAutoplay(checked);
        $("meSettingStatus").textContent = res && res.ok
          ? (checked ? "已開啟 Shorts 自動連播（可能不計入 YouTube 推播與觀看數）" : "已關閉 Shorts 自動連播（手動點擊可回饋至創作者觀看數與推播）")
          : "儲存失敗，請稍後再試";
      });
    }

    const maToggle = $("meMusicAutoNextToggle");
    if (maToggle && global.HoloUser && typeof global.HoloUser.setMusicAutoNextStream === "function") {
      maToggle.checked = Boolean(global.HoloUser.getMusicAutoNextStream());
      maToggle.addEventListener("change", async (e) => {
        const checked = e.target.checked;
        $("meSettingStatus").textContent = "儲存中…";
        const res = await global.HoloUser.setMusicAutoNextStream(checked);
        $("meSettingStatus").textContent = res && res.ok
          ? (checked ? "已開啟歌回跨場自動連播（後續場次可能不計入 YouTube 觀看數與紀錄）" : "已關閉歌回跨場自動連播（換場時手動點擊，每場皆可回饋創作者觀看數）")
          : "儲存失敗，請稍後再試";
      });
    }

    $("mePauseToggle").addEventListener("change", async (e) => {
      const checked = e.target.checked;
      const st = global.HoloUser ? global.HoloUser.getState() : { authenticated: false };
      if (!st.authenticated) {
        if (global.HoloUser && typeof global.HoloUser.setAnonPauseHistory === "function") {
          global.HoloUser.setAnonPauseHistory(checked);
        }
        $("meSettingStatus").textContent = checked ? "已暫停本機觀看紀錄" : "已恢復本機觀看紀錄";
        return;
      }
      $("meSettingStatus").textContent = "儲存中…";
      const res = await global.HoloUser.updateSettings({ pause_history: checked });
      $("meSettingStatus").textContent = res.ok
        ? (checked ? "已暫停站內觀看紀錄" : "已恢復站內觀看紀錄")
        : "儲存失敗，請稍後再試";
    });

    $("meClearAllBtn").addEventListener("click", async () => {
      if (!global.confirm("確定要清空所有站內觀看紀錄嗎？此動作無法復原。")) return;
      const state = global.HoloUser.getState();
      if (state.authenticated) {
        await fetch("/api/user/watch", { method: "DELETE", credentials: "same-origin" });
      } else {
        global.HoloUser.clearAnonWatchHistory();
      }
      $("meSettingStatus").textContent = "已清空站內觀看紀錄";
      loadDashboard();
    });

    const applyMetricSwitch = (nextMetric) => {
      if (!METRIC_ORDER.includes(nextMetric)) return;
      currentMetric = nextMetric;
      updateRangeControlStyles();
      if (cachedCloudData) {
        const st = global.HoloUser ? global.HoloUser.getState() : { authenticated: false, favorites: new Set(), favoriteVideos: new Set() };
        renderDashboardData(cachedCloudData, st);
      } else {
        loadDashboard();
      }
    };

    const metricTabs = $("meMetricTabs")?.querySelectorAll("button[data-metric]") || [];
    for (const btn of metricTabs) {
      btn.addEventListener("click", () => {
        applyMetricSwitch(btn.dataset.metric || "seconds");
      });
    }

    const kpiPrimaryCard = $("kpiPrimaryCard");
    if (kpiPrimaryCard) {
      const cycleMetric = () => {
        const idx = METRIC_ORDER.indexOf(currentMetric);
        applyMetricSwitch(METRIC_ORDER[(idx + 1) % METRIC_ORDER.length]);
      };
      kpiPrimaryCard.addEventListener("click", cycleMetric);
      kpiPrimaryCard.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          cycleMetric();
        }
      });
    }

    const sourceTabs = $("meSourceTabs")?.querySelectorAll("button[data-source]") || [];
    for (const btn of sourceTabs) {
      btn.addEventListener("click", () => {
        currentSource = btn.dataset.source || "all";
        for (const b of sourceTabs) {
          const active = b.dataset.source === currentSource;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        }
        loadDashboard();
      });
    }

    const tabs = $("meRangeTabs").querySelectorAll("button[data-range]");
    for (const btn of tabs) {
      btn.addEventListener("click", () => {
        currentRange = btn.dataset.range || "all";
        selectedYear = "";
        selectedMonth = "";
        updateRangeControlStyles();
        loadDashboard();
      });
    }

    $("meYearSelect").addEventListener("change", (e) => {
      const val = e.target.value;
      if (!val) {
        currentRange = "all";
        selectedYear = "";
        selectedMonth = "";
        updateRangeControlStyles();
        loadDashboard();
        return;
      }
      currentRange = "year";
      selectedYear = val;
      selectedMonth = "";
      resetMonthSelector(true);
      updateRangeControlStyles();
      loadDashboard();
    });

    $("meMonthSelect").addEventListener("change", (e) => {
      const mm = e.target.value;
      if (!selectedYear) return;
      if (!mm) {
        currentRange = "year";
        selectedMonth = "";
      } else {
        currentRange = "month";
        selectedMonth = `${selectedYear}-${mm}`;
      }
      updateRangeControlStyles();
      loadDashboard();
    });

    $("meTrendClearFilter").addEventListener("click", () => {
      selectedChannelIds.clear();
      loadDashboard();
    });

    $("meTogglePickerBtn").addEventListener("click", () => {
      const picker = $("meMemberPicker");
      picker.hidden = !picker.hidden;
      $("meTogglePickerBtn").textContent = picker.hidden ? "+ 瀏覽全部 68 位成員" : "收合 68 位成員清單";
      if (!picker.hidden) $("meMemberSearch").focus();
    });

    $("meMemberSearch").addEventListener("input", (e) => {
      const state = global.HoloUser ? global.HoloUser.getState() : { favorites: new Set() };
      renderMemberPicker(state, e.target.value);
    });

    // Top-level /me/ page tabs & logout button
    const pageTabs = $("mePageTabs");
    if (pageTabs) {
      pageTabs.querySelectorAll("button[data-me-tab]").forEach((btn) => {
        btn.addEventListener("click", () => setActiveMeTab(btn.dataset.meTab || "overview", true));
      });
    }
    const logoutBtn = $("meLogoutBtn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", async () => {
        const st = global.HoloUser ? global.HoloUser.getState() : { authenticated: false };
        if (!st.authenticated) {
          setGuestMode(false);
          loadDashboard();
          return;
        }
        await global.HoloUser.logout();
        loadDashboard();
      });
    }
    const guestBypassBtn = $("meGuestBypassBtn");
    const settingsLogoutBtn = $("meSettingsLogoutBtn");
    if (settingsLogoutBtn) {
      settingsLogoutBtn.addEventListener("click", () => {
        const top = $("meLogoutBtn");
        if (top) top.click();
      });
    }
    if (guestBypassBtn) {
      guestBypassBtn.addEventListener("click", () => {
        setGuestMode(true);
        loadDashboard();
      });
    }
    const guestSignInBtn = $("meGuestSignInBtn");
    if (guestSignInBtn) {
      guestSignInBtn.addEventListener("click", () => {
        setGuestMode(false);
        loadDashboard();
      });
    }

    // Saved Videos filters & multi-select bar
    const savedSearch = $("meSavedSearch");
    const savedCh = $("meSavedChannelFilter");
    const savedStatus = $("meSavedStatusFilter");
    const rerenderSaved = () => {
      if (!cachedCloudData) return;
      const st = global.HoloUser ? global.HoloUser.getState() : { authenticated: false, favoriteVideos: new Set() };
      const favVideos = Array.isArray(cachedCloudData.favorites)
        ? cachedCloudData.favorites.filter((f) => f.target_type === "video")
        : [];
      renderSavedVideosTab(favVideos, Array.isArray(cachedCloudData.recent) ? cachedCloudData.recent : [], st);
    };
    if (savedSearch) savedSearch.addEventListener("input", rerenderSaved);
    if (savedCh) savedCh.addEventListener("change", rerenderSaved);
    if (savedStatus) savedStatus.addEventListener("change", rerenderSaved);

    const clearSelBtn = $("meSavedSelectClear");
    if (clearSelBtn) {
      clearSelBtn.addEventListener("click", () => {
        selectedSavedVideos.clear();
        updateSavedSelectionBar();
      });
    }
    const watchSelBtn = $("meSavedSelectWatch");
    if (watchSelBtn) {
      watchSelBtn.addEventListener("click", () => {
        const ids = Array.from(selectedSavedVideos);
        if (!ids.length) return;
        const url = ids.length > 1
          ? `/viewer/?streams=${ids.map(encodeURIComponent).join(",")}`
          : `/viewer/?stream=${encodeURIComponent(ids[0])}`;
        global.location.href = url;
      });
    }
  }

  let activeMeTab = "overview";
  const selectedSavedVideos = new Set();
  const justArrivedSubIds = new Set();
  let savedSubFilter = "all"; // all | ready | queued | pending | no_captions | unavailable
  let liveSubtitleIdsCache = null; // Set<string>
  let favTranslationStatusCache = null; // { queued, unavailable, completed }
  let subtitleMetaLoading = false;

  function syncSavedNewBadge() {
    const newBadge = $("meSavedNewBadge");
    const unread = global.HoloUser && typeof global.HoloUser.getUnreadSubtitleNotifs === "function"
      ? global.HoloUser.getUnreadSubtitleNotifs()
      : [];
    justArrivedSubIds.clear();
    for (const n of unread) justArrivedSubIds.add(n.video_id);
    if (!newBadge) return;
    if (unread.length > 0) {
      newBadge.textContent = `+${unread.length > 9 ? "9+" : unread.length}`;
      newBadge.title = `${unread.length} 支收藏影片已完成中文字幕（點開觀看即標為已讀）`;
      newBadge.hidden = false;
    } else {
      newBadge.hidden = true;
    }
  }

  async function ensureSavedSubtitleMeta(onLoaded) {
    if (liveSubtitleIdsCache && favTranslationStatusCache) return;
    if (subtitleMetaLoading) return;
    subtitleMetaLoading = true;
    try {
      const cfg = global.HOLOVIEWER_CONFIG && global.HOLOVIEWER_CONFIG.vodSubtitleAvailability;
      const indexUrl = cfg && cfg.base && cfg.indexPath ? `${cfg.base}${cfg.indexPath}` : "";
      const [idxRes, statusRes] = await Promise.all([
        indexUrl ? fetch(indexUrl).then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null),
        global.HoloUser && typeof global.HoloUser.getFavoritesTranslationStatus === "function"
          ? global.HoloUser.getFavoritesTranslationStatus()
          : fetch("/api/user/favorites-status", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
      ]);

      const idSet = new Set();
      if (idxRes) {
        const rawList = Array.isArray(idxRes)
          ? idxRes
          : idxRes.video_ids || idxRes.videos || idxRes.items || (idxRes.by_video ? Object.keys(idxRes.by_video) : []);
        for (const item of rawList || []) {
          const vid = typeof item === "string" ? item : item && (item.video_id || item.id);
          if (vid) idSet.add(String(vid));
        }
      }
      liveSubtitleIdsCache = idSet;
      favTranslationStatusCache = statusRes && typeof statusRes === "object"
        ? {
            queued: statusRes.queued && typeof statusRes.queued === "object" ? statusRes.queued : {},
            unavailable: statusRes.unavailable && typeof statusRes.unavailable === "object" ? statusRes.unavailable : {},
            completed: statusRes.completed && typeof statusRes.completed === "object" ? statusRes.completed : {},
          }
        : { queued: {}, unavailable: {}, completed: {} };
      if (typeof onLoaded === "function") onLoaded();
    } finally {
      subtitleMetaLoading = false;
    }
  }

  function resolveSavedSubtitleStatus(videoId) {
    // Chinese subtitle ALWAYS takes precedence — even if previously marked no_captions!
    if (
      (liveSubtitleIdsCache && liveSubtitleIdsCache.has(videoId)) ||
      (favTranslationStatusCache && favTranslationStatusCache.completed && favTranslationStatusCache.completed[videoId])
    ) {
      return { key: "ready", label: "中文字幕", title: "已有繁體中文字幕" };
    }
    const qInfo = favTranslationStatusCache && favTranslationStatusCache.queued && favTranslationStatusCache.queued[videoId];
    if (qInfo) {
      const pos = Number(qInfo.position || 0);
      return {
        key: "queued",
        label: "翻譯排隊中",
        title: pos > 0 ? `已排入翻譯佇列（第 ${pos} 順位）` : "已排入翻譯佇列",
      };
    }
    const uInfo = favTranslationStatusCache && favTranslationStatusCache.unavailable && favTranslationStatusCache.unavailable[videoId];
    if (uInfo) {
      const reason = String(uInfo.reason || "no_captions");
      if (reason === "no_captions") {
        return { key: "no_captions", label: "無字幕檔", title: "此影片無公開字幕檔供翻譯" };
      }
      return {
        key: "unavailable",
        label: "無法翻譯",
        title: reason === "members_only" ? "會員限定影片，無法自動翻譯" : "私人或已下架影片",
      };
    }
    return { key: "pending", label: "待排程", title: "等待排程檢查字幕" };
  }

  let isDashboardUnlocked = false;

  function syncMeGateAndPanes() {
    const loginGate = $("meLoginGate");
    const authedContent = $("meAuthedContent");
    const oshiPane = $("mePaneOshi");
    const panes = {
      overview: $("mePaneOverview"),
      saved: $("mePaneSaved"),
      settings: $("mePaneSettings"),
    };

    // "oshi" tab NEVER requires login or guest-mode bypass!
    if (activeMeTab === "oshi") {
      if (oshiPane) oshiPane.hidden = false;
      if (loginGate) loginGate.hidden = true;
      if (authedContent) authedContent.hidden = true;
      const bar = $("meSavedSelectBar");
      if (bar) bar.hidden = true;
      return;
    }

    if (oshiPane) oshiPane.hidden = true;
    if (!isDashboardUnlocked) {
      if (loginGate) loginGate.hidden = false;
      if (authedContent) authedContent.hidden = true;
      const bar = $("meSavedSelectBar");
      if (bar) bar.hidden = true;
      return;
    }

    if (loginGate) loginGate.hidden = true;
    if (authedContent) authedContent.hidden = false;
    for (const [k, pane] of Object.entries(panes)) {
      if (pane) pane.hidden = k !== activeMeTab;
    }
    if (activeMeTab !== "saved") {
      const bar = $("meSavedSelectBar");
      if (bar) bar.hidden = true;
    } else {
      updateSavedSelectionBar();
      syncSavedNewBadge();
    }
  }

  function setActiveMeTab(tabName, updateUrl) {
    const valid = new Set(["overview", "saved", "oshi", "settings"]);
    activeMeTab = valid.has(tabName) ? tabName : "overview";
    const tabs = $("mePageTabs")?.querySelectorAll("button[data-me-tab]") || [];
    for (const btn of tabs) {
      const on = btn.dataset.meTab === activeMeTab;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", String(on));
    }
    syncMeGateAndPanes();
    if (updateUrl && global.history && typeof global.history.replaceState === "function") {
      const u = new URL(global.location.href);
      if (activeMeTab === "overview") u.searchParams.delete("tab");
      else u.searchParams.set("tab", activeMeTab);
      global.history.replaceState(null, "", u.pathname + u.search);
    }
  }

  function updateSavedSelectionBar(changedCard) {
    const grid = $("meSavedGrid");
    if (grid) {
      const cards = changedCard ? [changedCard] : grid.querySelectorAll(".me-saved-card[data-video-id]");
      cards.forEach((card) => {
        const on = selectedSavedVideos.has(card.dataset.videoId);
        if (card.getAttribute("aria-selected") === String(on)) return;
        card.classList.toggle("is-selected", on);
        card.setAttribute("aria-selected", String(on));
        const pickBtn = card.querySelector(".me-saved-pick-btn");
        if (pickBtn) {
          pickBtn.textContent = on ? "✓ 已加入多視角" : "+ 加入多視角";
          pickBtn.setAttribute("aria-pressed", String(on));
        }
      });
    }
    const bar = $("meSavedSelectBar");
    const countEl = $("meSavedSelectCount");
    const watchBtn = $("meSavedSelectWatch");
    const n = selectedSavedVideos.size;
    if (!bar) return;
    bar.hidden = activeMeTab !== "saved" || n === 0;
    if (countEl) countEl.textContent = `已選 ${n} 個影片`;
    if (watchBtn) watchBtn.textContent = n > 1 ? "開始多視角觀看" : "觀看選取影片";
  }

  const renderedPlaylists = new WeakMap();
  function renderSavedMusicPlaylistsSection(state) {
    const section = $("meSavedPlaylistsSection");
    const grid = $("meSavedPlaylistsGrid");
    if (!section || !grid) return;
    if (!state.authenticated) {
      renderedPlaylists.delete(grid);
      section.hidden = true;
      return;
    }
    section.hidden = false;

    const updateHeadCount = (count) => {
      const heading = section.querySelector(".me-panel-head-row h2");
      if (!heading) return;
      let badge = heading.querySelector(".me-pl-head-count");
      if (count > 0) {
        if (!badge) {
          badge = el("span", "me-pl-head-count");
          heading.appendChild(badge);
        }
        badge.textContent = String(count);
      } else if (badge) {
        badge.remove();
      }
    };

    const renderList = (playlists) => {
      if (renderedPlaylists.get(grid) === playlists && grid.firstElementChild) return;
      grid.replaceChildren();
      if (!Array.isArray(playlists) || playlists.length === 0) {
        section.classList.add("is-empty");
        updateHeadCount(0);
        const emptyWrap = el("div", "me-empty");
        const lead = el("div", "me-pl-empty-lead");
        const ico = el("span", "me-pl-empty-ico", "♪");
        ico.setAttribute("aria-hidden", "true");
        lead.appendChild(ico);
        const copy = el("div", "me-pl-empty-copy");
        copy.appendChild(el("div", "me-pl-empty-title", "還沒有建立歌回歌單"));
        copy.appendChild(el("div", "me-empty-text", "到 HoloDocchi Music 收藏喜歡的歌曲，就能在這裡一鍵純聽歌開播。"));
        lead.appendChild(copy);
        emptyWrap.appendChild(lead);
        const cta = el("a", "me-empty-cta is-music", "♪ 建立第一個歌單");
        cta.href = "/m/?tab=playlists";
        emptyWrap.appendChild(cta);
        grid.appendChild(emptyWrap);
        renderedPlaylists.set(grid, playlists);
        return;
      }

      section.classList.remove("is-empty");
      updateHeadCount(playlists.length);

      const visLabel = (v) => (v === "public" ? "公開" : v === "unlisted" ? "不公開連結" : "私人");
      const visKey = (v) => (v === "public" || v === "unlisted" ? v : "private");

      for (const pl of playlists) {
        const card = el("article", "me-pl-card");
        const itemCount = Number(pl.item_count || 0);

        const coverLink = el("a", "me-pl-cover");
        coverLink.href = itemCount > 0
          ? `/m/playlist/${encodeURIComponent(pl.id)}`
          : "/m/?tab=playlists";
        if (pl.cover_video_id) {
          const img = el("img", "me-pl-cover-img");
          const vidEnc = encodeURIComponent(pl.cover_video_id);
          img.src = `https://i.ytimg.com/vi/${vidEnc}/hq720.jpg`;
          img.alt = pl.title || "";
          img.loading = "lazy";
          img.decoding = "async";
          const fb = () => {
            if (img.dataset.thumbFallback === "1") return;
            img.dataset.thumbFallback = "1";
            img.src = `https://i.ytimg.com/vi/${vidEnc}/mqdefault.jpg`;
          };
          img.addEventListener("error", fb);
          img.addEventListener("load", () => {
            if (img.naturalWidth > 0 && img.naturalWidth <= 120) fb();
          });
          coverLink.appendChild(img);
        } else {
          coverLink.appendChild(el("div", "me-pl-cover-empty", "♪"));
        }

        const visBadge = el("span", "me-pl-vis-badge", visLabel(pl.visibility));
        visBadge.dataset.vis = visKey(pl.visibility);
        coverLink.appendChild(visBadge);

        const countText = `${itemCount} 首` + (pl.total_duration_seconds ? ` · ${formatDuration(pl.total_duration_seconds)}` : "");
        coverLink.appendChild(el("span", "me-pl-count-badge", countText));
        card.appendChild(coverLink);

        const body = el("div", "me-pl-body");
        const titleLink = el("a", "me-pl-title", pl.title || "未命名歌單");
        titleLink.href = coverLink.href;
        body.appendChild(titleLink);
        if (pl.description) {
          body.appendChild(el("div", "me-pl-desc", pl.description));
        }

        const actions = el("div", "me-pl-actions");
        if (itemCount > 0) {
          const playLink = el("a", "me-primary-btn me-pl-btn", "▶ 純聽歌開播");
          playLink.href = `/m/playlist/${encodeURIComponent(pl.id)}`;
          actions.appendChild(playLink);
        }
        const manageLink = el("a", "me-secondary-btn me-pl-btn", "編輯歌單");
        manageLink.href = "/m/?tab=playlists";
        actions.appendChild(manageLink);
        body.appendChild(actions);

        card.appendChild(body);
        grid.appendChild(card);
      }
      renderedPlaylists.set(grid, playlists);
    };

    if (Array.isArray(window.__meMusicPlaylistsCache)) {
      renderList(window.__meMusicPlaylistsCache);
      return;
    }

    if (window.__meMusicPlaylistsLoading) return;
    renderedPlaylists.delete(grid);
    window.__meMusicPlaylistsLoading = true;
    section.classList.remove("is-empty");
    grid.replaceChildren(el("div", "me-empty is-status", "載入歌回歌單中…"));
    fetch("/api/user/playlists", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const list = data && Array.isArray(data.playlists) ? data.playlists : [];
        window.__meMusicPlaylistsCache = list;
        renderList(list);
      })
      .catch(() => {
        grid.replaceChildren(el("div", "me-empty is-status", "暫時無法載入歌回歌單。"));
      })
      .finally(() => {
        window.__meMusicPlaylistsLoading = false;
      });
  }

  const savedCardInputs = new WeakMap();
  function renderSavedVideosTab(favVideos, recent, state) {
    const badge = $("meSavedTabCount");
    const workspace = $("meSavedWorkspace");
    const savedGate = $("meSavedLoginGate");
    const grid = $("meSavedGrid");
    if (!workspace || !grid) return;

    renderSavedMusicPlaylistsSection(state);

    if (!state.authenticated) {
      if (badge) badge.hidden = true;
      workspace.hidden = true;
      if (savedGate) {
        savedGate.hidden = false;
        const gBtn = $("meSavedGoogleBtn");
        if (gBtn) gBtn.hidden = state.google_configured === false;
        const dBtn = $("meSavedDiscordBtn");
        if (dBtn) dBtn.hidden = !state.discord_configured;
      }
      selectedSavedVideos.clear();
      updateSavedSelectionBar();
      return;
    }

    if (savedGate) savedGate.hidden = true;
    workspace.hidden = false;
    if (badge) {
      badge.textContent = String(favVideos.length);
      badge.hidden = favVideos.length === 0;
    }
    syncSavedNewBadge();

    // Load live subtitle index + favorites queue status asynchronously on first render
    if (!liveSubtitleIdsCache || !favTranslationStatusCache) {
      ensureSavedSubtitleMeta(() => {
        if (cachedCloudData) {
          const stNow = global.HoloUser ? global.HoloUser.getState() : state;
          const favsNow = Array.isArray(cachedCloudData.favorites)
            ? cachedCloudData.favorites.filter((f) => f.target_type === "video")
            : favVideos;
          renderSavedVideosTab(favsNow, Array.isArray(cachedCloudData.recent) ? cachedCloudData.recent : recent, stNow);
        }
      });
    }

    const recentByVid = new Map((recent || []).map((r) => [r.video_id, r]));
    const enriched = favVideos.map((fv) => {
      const r = recentByVid.get(fv.target_id);
      const m = fv.meta && typeof fv.meta === "object" ? fv.meta : {};
      const channelId = r?.channel_id || m.channel_id || "";
      const member = channelId ? memberById.get(channelId) : null;
      const subStatus = resolveSavedSubtitleStatus(fv.target_id);
      return {
        video_id: fv.target_id,
        created_at: Number(fv.created_at || 0),
        video_title: r?.video_title || m.video_title || fv.target_id,
        channel_id: channelId,
        channel_name: r?.channel_name || m.channel_name || member?.name || "",
        avatar: member?.avatar_url || member?.avatar || "",
        accent: member?.accent || "",
        watch_seconds: Number(r?.watch_seconds || 0),
        last_position: Number(r?.last_position || 0),
        watched: Boolean(r && Number(r.watch_seconds || 0) > 0),
        subStatus,
      };
    });

    // Render subtitle status quick-filter chips
    const chipsWrap = $("meSavedSubChips");
    if (chipsWrap) {
      const counts = { all: enriched.length, ready: 0, queued: 0, pending: 0, no_captions: 0, unavailable: 0 };
      for (const item of enriched) {
        if (item.subStatus && Object.prototype.hasOwnProperty.call(counts, item.subStatus.key)) {
          counts[item.subStatus.key] += 1;
        }
      }
      const chipDefs = [
        { key: "all", label: "全部" },
        { key: "ready", label: "中文字幕" },
        { key: "queued", label: "翻譯排隊中" },
        { key: "pending", label: "待排程" },
        { key: "no_captions", label: "無字幕檔" },
      ];
      if (counts.unavailable > 0) chipDefs.push({ key: "unavailable", label: "無法翻譯" });
      if (savedSubFilter !== "all" && !counts[savedSubFilter]) savedSubFilter = "all";

      chipsWrap.replaceChildren();
      chipsWrap.hidden = enriched.length === 0;
      for (const def of chipDefs) {
        const btn = el("button", `me-sub-chip${savedSubFilter === def.key ? " active" : ""}`);
        btn.type = "button";
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", String(savedSubFilter === def.key));
        btn.appendChild(document.createTextNode(def.label));
        btn.appendChild(el("span", "me-sub-chip-count", String(counts[def.key] || 0)));
        btn.addEventListener("click", () => {
          savedSubFilter = def.key;
          renderSavedVideosTab(favVideos, recent, state);
        });
        chipsWrap.appendChild(btn);
      }
    }

    // Sync channel filter options
    const chSelect = $("meSavedChannelFilter");
    if (chSelect) {
      const prevVal = chSelect.value;
      const chMap = new Map();
      for (const item of enriched) {
        if (item.channel_id || item.channel_name) {
          const key = item.channel_id || item.channel_name;
          if (!chMap.has(key)) chMap.set(key, item.channel_name || item.channel_id);
        }
      }
      chSelect.replaceChildren();
      const allOpt = el("option", "", "全部成員");
      allOpt.value = "";
      chSelect.appendChild(allOpt);
      for (const [k, label] of chMap.entries()) {
        const opt = el("option", "", label);
        opt.value = k;
        chSelect.appendChild(opt);
      }
      chSelect.value = chMap.has(prevVal) ? prevVal : "";
    }

    // Prune removed videos from current selection
    const validIds = new Set(enriched.map((x) => x.video_id));
    for (const id of Array.from(selectedSavedVideos)) {
      if (!validIds.has(id)) selectedSavedVideos.delete(id);
    }

    const q = String($("meSavedSearch")?.value || "").trim().toLowerCase();
    const chFilter = String($("meSavedChannelFilter")?.value || "");
    const statusFilter = String($("meSavedStatusFilter")?.value || "all");

    const filtered = enriched.filter((item) => {
      if (chFilter && item.channel_id !== chFilter && item.channel_name !== chFilter) return false;
      if (statusFilter === "unwatched" && item.watched) return false;
      if (statusFilter === "watched" && !item.watched) return false;
      if (savedSubFilter !== "all" && item.subStatus?.key !== savedSubFilter) return false;
      if (q) {
        const hay = `${item.video_title} ${item.channel_name} ${item.video_id}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    // Float newly translated unread videos to the top so users immediately see them
    if (justArrivedSubIds.size > 0) {
      const completedAtByVid = new Map(
        (global.HoloUser && typeof global.HoloUser.getUnreadSubtitleNotifs === "function"
          ? global.HoloUser.getUnreadSubtitleNotifs()
          : []
        ).map((n) => [n.video_id, Number(n.completed_at || 0)])
      );
      filtered.sort((a, b) => {
        const aNew = justArrivedSubIds.has(a.video_id) ? 1 : 0;
        const bNew = justArrivedSubIds.has(b.video_id) ? 1 : 0;
        if (aNew !== bNew) return bNew - aNew;
        if (aNew && bNew) {
          return (completedAtByVid.get(b.video_id) || 0) - (completedAtByVid.get(a.video_id) || 0);
        }
        return 0;
      });
    }

    if (enriched.length === 0) {
      grid.replaceChildren(el("div", "me-empty", "尚未收藏任何影片。你可以在「今日直播」、「歷史直播」卡片左上角，或播放器右上角點擊書籤圖示加入收藏！"));
      updateSavedSelectionBar();
      return;
    }
    if (filtered.length === 0) {
      grid.replaceChildren(el("div", "me-empty", "沒有符合篩選條件的收藏影片。"));
      updateSavedSelectionBar();
      return;
    }

    // Reuse only visible cards. Subtitle status, progress and NEW can change independently.
    const previous = new Map();
    for (const card of grid.children) {
      if (card.dataset.videoId) previous.set(card.dataset.videoId, card);
    }
    const ordered = [];
    for (const item of filtered) {
      const savedDate = formatDate(item.created_at);
      const signature = JSON.stringify([item, justArrivedSubIds.has(item.video_id), savedDate]);
      const existing = previous.get(item.video_id);
      if (existing && savedCardInputs.get(existing) === signature) {
        previous.delete(item.video_id);
        ordered.push(existing);
        continue;
      }
      const card = el("article", "me-saved-card");
      savedCardInputs.set(card, signature);
      card.dataset.videoId = item.video_id;
      if (item.accent) card.style.setProperty("--me-saved-accent", item.accent);
      const posParam = item.last_position > 10 ? `&t=${Math.floor(item.last_position)}` : "";
      const singleHref = `/viewer/?stream=${encodeURIComponent(item.video_id)}${posParam}`;

      const thumbWrap = el("div", "me-saved-thumb");
      const img = document.createElement("img");
      img.src = `https://i.ytimg.com/vi/${encodeURIComponent(item.video_id)}/hq720.jpg`;
      img.alt = "";
      img.loading = "lazy";
      const fallback = () => {
        if (img.dataset.fb === "1") return;
        img.dataset.fb = "1";
        img.src = `https://i.ytimg.com/vi/${encodeURIComponent(item.video_id)}/mqdefault.jpg`;
      };
      img.addEventListener("error", fallback);
      img.addEventListener("load", () => {
        if (img.naturalWidth > 0 && img.naturalWidth <= 120) fallback();
      });
      thumbWrap.appendChild(img);

      const checkBadge = el("span", "me-saved-check", "✓");
      checkBadge.setAttribute("aria-hidden", "true");
      thumbWrap.appendChild(checkBadge);

      const removeBtn = el("button", "me-saved-remove", "×");
      removeBtn.type = "button";
      removeBtn.title = "移除收藏";
      removeBtn.setAttribute("aria-label", "移除收藏");
      removeBtn.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        await global.HoloUser.toggleFavoriteVideo(item.video_id);
        selectedSavedVideos.delete(item.video_id);
        loadDashboard();
      });
      thumbWrap.appendChild(removeBtn);

      if (item.last_position > 10) {
        thumbWrap.appendChild(el("span", "me-saved-resume", `續看 ${formatPosition(item.last_position)}`));
      } else if (item.watched) {
        thumbWrap.appendChild(el("span", "me-saved-resume", `已看 ${formatDuration(item.watch_seconds)}`));
      }
      card.appendChild(thumbWrap);

      const body = el("div", "me-saved-body");
      if (item.subStatus) {
        const statusRow = el("div", "me-saved-sub-row");
        const statusPill = el("span", `me-sub-badge is-${item.subStatus.key}`, item.subStatus.label);
        statusPill.title = item.subStatus.title || item.subStatus.label;
        statusRow.appendChild(statusPill);
        if (justArrivedSubIds.has(item.video_id)) {
          statusRow.appendChild(el("span", "me-sub-new-pill", "NEW"));
        }
        body.appendChild(statusRow);
      }
      const titleEl = el("div", "me-saved-title", item.video_title);
      body.appendChild(titleEl);

      const metaRow = el("div", "me-saved-meta");
      if (item.avatar) {
        const av = el("img", "me-saved-avatar");
        av.src = item.avatar;
        av.alt = "";
        av.loading = "lazy";
        metaRow.appendChild(av);
      }
      const metaParts = [];
      if (item.channel_name) metaParts.push(item.channel_name);
      if (item.created_at) metaParts.push(`收藏於 ${savedDate}`);
      metaRow.appendChild(el("span", "", metaParts.join(" · ") || item.video_id));
      body.appendChild(metaRow);

      const actions = el("div", "me-saved-actions");
      const watchLink = el("a", "me-secondary-btn me-saved-watch-link", item.last_position > 10 ? "接續觀看" : "單窗觀看");
      watchLink.href = singleHref;
      watchLink.addEventListener("click", (ev) => ev.stopPropagation());
      actions.appendChild(watchLink);

      const pickBtn = el("button", "me-follow-btn me-saved-pick-btn", "+ 加入多視角");
      pickBtn.type = "button";
      pickBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (selectedSavedVideos.has(item.video_id)) selectedSavedVideos.delete(item.video_id);
        else selectedSavedVideos.add(item.video_id);
        updateSavedSelectionBar(card);
      });
      actions.appendChild(pickBtn);
      body.appendChild(actions);
      card.appendChild(body);

      card.addEventListener("click", () => {
        if (selectedSavedVideos.has(item.video_id)) selectedSavedVideos.delete(item.video_id);
        else selectedSavedVideos.add(item.video_id);
        updateSavedSelectionBar(card);
      });
      card.addEventListener("dblclick", (ev) => {
        if (global.matchMedia("(max-width:760px)").matches) return;
        if (ev.target.closest("button,a")) return;
        global.location.href = singleHref;
      });

      ordered.push(card);
    }

    if (!grid.firstElementChild) {
      const fragment = document.createDocumentFragment();
      for (const card of ordered) fragment.appendChild(card);
      grid.appendChild(fragment);
      updateSavedSelectionBar();
      return;
    }
    const keep = new Set(ordered);
    for (const child of Array.from(grid.children)) {
      if (!keep.has(child)) child.remove();
    }
    let cursor = grid.firstElementChild;
    for (const card of ordered) {
      if (cursor === card) cursor = cursor.nextElementSibling;
      else grid.insertBefore(card, cursor);
    }
    updateSavedSelectionBar();
  }

  function renderOshiKitSettings() {
    const engine = global.HoloOshiEngine;
    const modeRow = $("meOshiModeRow");
    const listBox = $("meOshiSelectedList");
    const chipsBox = $("meOshiAddChips");
    if (!engine || !modeRow || !listBox || !chipsBox) return;
    const reg = engine.getRegistry();
    if (!reg) return;
    const st = engine.loadState();

    // 1. Mode selector (Layered / Blend / Live-Auto)
    modeRow.replaceChildren();
    const modes = [
      { id: "layered", label: "Layered（主副分層）" },
      { id: "blend", label: "Blend（雙推手燈混色）" },
      { id: "live-auto", label: "Live-Auto（開播動態接管）" },
    ];
    for (const m of modes) {
      const btn = el("button", "me-follow-btn", m.label);
      btn.type = "button";
      btn.setAttribute("aria-pressed", String((st.mode || "layered") === m.id));
      btn.addEventListener("click", () => {
        engine.saveState({ mode: m.id });
        renderOshiKitSettings();
      });
      modeRow.appendChild(btn);
    }

    // 2. Selected Oshis (1..5) with per-member costume Variant dropdown
    listBox.replaceChildren();
    if (st.selectedOshis.length === 0) {
      listBox.appendChild(el("div", "me-empty", "尚未選取主推，請從下方搜尋加入 1～5 位成員，或前往 /oshi/ 試穿牆挑選。"));
    } else {
      for (const key of st.selectedOshis) {
        const mem = engine.getMember(key);
        if (!mem) continue;
        const isPrimary = st.primaryOshi === key;
        const vId = (st.variants && st.variants[key]) || "default";

        const row = el("div", "me-oshi-row");
        row.setAttribute("data-oshi-scope", key);
        row.setAttribute("data-oshi-variant", vId);

        const left = el("div", "me-oshi-row-left");
        left.appendChild(engine.createIconElement(key, { size: 24, usePixelAsset: true }));
        left.appendChild(el("span", "", `${isPrimary ? "👑 " : ""}#${mem.no} ${mem.name_jp}（${mem.name_zh || ""}）`));
        row.appendChild(left);

        const right = el("div", "me-oshi-row-right");
        const varSel = document.createElement("select");
        varSel.className = "me-select";
        varSel.setAttribute("aria-label", `${mem.name_jp} 服裝風格`);
        for (const [vk, vo] of Object.entries(mem.variants || {})) {
          const opt = el("option", "", vo?.label_zh || vk);
          opt.value = vk;
          if (vk === vId) opt.selected = true;
          varSel.appendChild(opt);
        }
        varSel.addEventListener("change", () => {
          const nextVars = { ...(engine.loadState().variants || {}), [key]: varSel.value };
          engine.saveState({ variants: nextVars });
          renderOshiKitSettings();
        });
        right.appendChild(varSel);

        if (!isPrimary) {
          const promBtn = el("button", "me-follow-btn", "設為第 1 主推");
          promBtn.type = "button";
          promBtn.addEventListener("click", () => {
            engine.saveState({ primaryOshi: key });
            if (global.HoloUser && mem.channel_id) global.HoloUser.setPrimaryOshi(mem.channel_id);
            renderOshiKitSettings();
          });
          right.appendChild(promBtn);
        }

        const rmBtn = el("button", "me-secondary-btn", "移除");
        rmBtn.type = "button";
        rmBtn.addEventListener("click", () => {
          const nextSel = st.selectedOshis.filter((k) => k !== key);
          const nextPri = st.primaryOshi === key ? (nextSel[0] || "none") : st.primaryOshi;
          engine.saveState({ selectedOshis: nextSel, primaryOshi: nextPri });
          const nextMem = nextPri !== "none" ? engine.getMember(nextPri) : null;
          if (global.HoloUser) global.HoloUser.setPrimaryOshi(nextMem ? nextMem.channel_id : null);
          renderOshiKitSettings();
        });
        right.appendChild(rmBtn);

        row.appendChild(right);
        listBox.appendChild(row);
      }
    }

    // 3. Quick add chips (filtered by search)
    chipsBox.replaceChildren();
    const q = String($("meOshiAddSearch")?.value || "").trim().toLowerCase();
    const candidates = (reg.members || []).filter((m) => {
      if (!q) return true;
      return `${m.no} ${m.name_jp} ${m.name_zh || ""} ${m.nickname_zh || ""} ${m.name_en || ""}`.toLowerCase().includes(q);
    });
    for (const m of candidates.slice(0, q ? 30 : 18)) {
      const selected = st.selectedOshis.includes(m.member_key);
      const chip = el("button", "me-picker-chip", `${selected ? "✓ " : "+ "}#${m.no} ${m.name_zh || m.name_jp}`);
      chip.type = "button";
      chip.setAttribute("aria-pressed", String(selected));
      chip.addEventListener("click", () => {
        const cur = engine.loadState();
        let nextSel;
        if (cur.selectedOshis.includes(m.member_key)) {
          nextSel = cur.selectedOshis.filter((k) => k !== m.member_key);
        } else {
          nextSel = [...cur.selectedOshis, m.member_key].slice(0, 5);
        }
        const nextPri = cur.primaryOshi === "none" && nextSel.length > 0 ? nextSel[0] : (nextSel.includes(cur.primaryOshi) ? cur.primaryOshi : (nextSel[0] || "none"));
        engine.saveState({ selectedOshis: nextSel, primaryOshi: nextPri });
        const priMem = nextPri !== "none" ? engine.getMember(nextPri) : null;
        if (global.HoloUser) global.HoloUser.setPrimaryOshi(priMem ? priMem.channel_id : null);
        renderOshiKitSettings();
      });
      chipsBox.appendChild(chip);
    }
  }

  async function boot() {
    const topDate = $("meTopDate");
    if (topDate) {
      try {
        const now = new Date();
        const wk = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", weekday: "short" }).format(now).toUpperCase();
        const mon = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", month: "short" }).format(now).toUpperCase();
        const day = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", day: "2-digit" }).format(now);
        const yr = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric" }).format(now);
        topDate.textContent = `${wk} · ${mon} ${day}, ${yr}`;
      } catch {}
    }
    populateYearMonthSelectors();
    bindControls();
    (function initOverviewFilterToggle() {
      const toggleBtn = $("meFilterToggleBtn");
      const filterBar = $("meOverviewFilterBar");
      const summaryEl = $("meFilterSummaryText");
      if (!toggleBtn || !filterBar) return;
      const syncSummary = () => {
        if (!summaryEl) return;
        const mTxt = (document.querySelector("#meMetricTabs button.active")?.textContent || "時長").trim();
        const sTxt = (document.querySelector("#meSourceTabs button.active")?.textContent || "全部").trim();
        const yVal = $("meYearSelect")?.value || "";
        const moVal = $("meMonthSelect")?.value || "";
        const rTxt = yVal
          ? (moVal ? `${yVal}/${moVal}` : `${yVal} 年`)
          : (document.querySelector("#meRangeTabs button.active")?.textContent || "全部").trim();
        summaryEl.textContent = `${mTxt} · ${sTxt} · ${rTxt}`;
      };
      toggleBtn.addEventListener("click", () => {
        const isCollapsed = filterBar.classList.toggle("is-collapsed");
        toggleBtn.setAttribute("aria-expanded", String(!isCollapsed));
        toggleBtn.classList.toggle("is-open", !isCollapsed);
      });
      filterBar.addEventListener("click", () => setTimeout(syncSummary, 0));
      filterBar.addEventListener("change", () => setTimeout(syncSummary, 0));
      syncSummary();
    })();
    const initTab = new URLSearchParams(global.location.search).get("tab")
      || (global.location.hash ? global.location.hash.replace(/^#/, "") : "");
    if (initTab) setActiveMeTab(initTab, false);
    if (global.HoloOshiEngine) {
      await global.HoloOshiEngine.init({ registryUrl: "/assets/oshi/oshi-registry-all-68.json" });
      renderOshiKitSettings();
      const addInput = $("meOshiAddSearch");
      if (addInput) addInput.addEventListener("input", renderOshiKitSettings);
      global.addEventListener("holodocchi:oshi-change", renderOshiKitSettings);
    }
    loadDashboard();
    global.addEventListener("pageshow", (e) => {
      if (e.persisted) loadDashboard();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})(window);
