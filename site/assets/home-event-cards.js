(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === "object") {
    root.HoloHomeEventCards = api;
  }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  const HOME_CATALOG_CACHE_KEY = "holoviewer-home-catalog-v1";
  const EVENT_CACHE_PREFIX = "hv:home-event-cache:v1:";
  const MOBILE_MEDIA_QUERY = "(max-width:760px), (max-width:900px) and (orientation:landscape)";
  const WEEKDAYS_ZH = ["日", "一", "二", "三", "四", "五", "六"];

  function isValidVideoId(id) {
    return typeof id === "string" && VIDEO_ID_RE.test(id.trim());
  }

  function cleanVideoId(id) {
    return isValidVideoId(id) ? id.trim() : null;
  }

  function normText(raw) {
    if (raw == null) return "";
    const s = String(raw);
    return (typeof s.normalize === "function" ? s.normalize("NFKC") : s).toLowerCase();
  }

  function parseMs(raw) {
    if (raw == null || raw === "") return NaN;
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : NaN;
    const ms = Date.parse(String(raw));
    return Number.isFinite(ms) ? ms : NaN;
  }

  function parseRowStartMs(row) {
    if (!row || typeof row !== "object") return NaN;
    const fields = ["scheduled_start", "actual_start", "start_at"];
    for (let i = 0; i < fields.length; i += 1) {
      const ms = parseMs(row[fields[i]]);
      if (Number.isFinite(ms)) return ms;
    }
    return NaN;
  }

  function isRowUnavailable(row) {
    if (!row || typeof row !== "object") return false;
    const avail = String(row.availability || "").toLowerCase().trim();
    if (avail === "private" || avail === "unavailable" || avail === "deleted" || avail === "removed") {
      return true;
    }
    if (row.is_private === true || row.unavailable === true) return true;
    return false;
  }

  function isRowMembersOnly(row) {
    if (!row || typeof row !== "object") return false;
    if (row.members_only === true || row.is_members_only === true) return true;
    const avail = String(row.availability || "").toLowerCase().trim();
    if (avail === "members_only" || avail === "subscriber_only") return true;
    return false;
  }

  function normalizeLifecycle(row) {
    if (!row || typeof row !== "object") return "unknown";
    if (row.stale === true) return "stale";
    const s = String(row.lifecycle_state || row.status || "").toLowerCase().trim();
    if (s === "live" || s === "upcoming" || s === "waiting" || s === "ended" || s === "stale") {
      return s;
    }
    return "unknown";
  }

  function statusRank(status, isArchive) {
    if (isArchive) {
      if (status === "ended") return 0;
      if (status === "live") return 1;
      if (status === "waiting" || status === "upcoming") return 2;
      return 3;
    }
    if (status === "live") return 0;
    if (status === "waiting" || status === "upcoming") return 1;
    if (status === "ended") return 2;
    return 3;
  }

  function formatTaipeiDateTime(isoStr, timeZone) {
    const tz = timeZone || "Asia/Taipei";
    const ms = parseMs(isoStr);
    if (!Number.isFinite(ms)) return "";
    const dt = new Date(ms);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      weekday: "short",
    }).formatToParts(dt);
    const map = {};
    parts.forEach((p) => {
      if (p.type !== "literal") map[p.type] = p.value;
    });
    const wkMap = { Sun: "日", Mon: "一", Tue: "二", Wed: "三", Thu: "四", Fri: "五", Sat: "六" };
    const wk = wkMap[map.weekday] || WEEKDAYS_ZH[dt.getUTCDay()];
    const hour = map.hour === "24" ? "00" : map.hour;
    const tzLabel = tz === "Asia/Taipei" ? "台北時間" : tz;
    return `${map.month}/${map.day}（${wk}）${hour}:${map.minute}（${tzLabel}）`;
  }

  function formatTaipeiDay(isoStr, timeZone) {
    const tz = timeZone || "Asia/Taipei";
    const ms = parseMs(isoStr);
    if (!Number.isFinite(ms)) return "";
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(ms));
    const map = {};
    parts.forEach((p) => {
      if (p.type !== "literal") map[p.type] = p.value;
    });
    return `${map.year}-${map.month}-${map.day}`;
  }

  function formatCountdown(targetMs, nowMs) {
    const diff = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
    const days = Math.floor(diff / 86400);
    const hours = Math.floor((diff % 86400) / 3600);
    const mins = Math.floor((diff % 3600) / 60);
    const secs = diff % 60;
    const pad = (n) => String(n).padStart(2, "0");
    if (days > 0) {
      return `距離開播還有 ${days} 天 ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
    }
    return `距離開播還有 ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
  }

  function validateEventConfig(cfg) {
    if (!cfg || typeof cfg !== "object") return false;
    if (cfg.enabled === false) return false;
    if (!cfg.id || typeof cfg.id !== "string") return false;
    if (!cfg.title || typeof cfg.title !== "string") return false;
    if (!Array.isArray(cfg.teams)) return false;
    if (!Number.isFinite(parseMs(cfg.show_at)) || !Number.isFinite(parseMs(cfg.start_at))) return false;
    if (!Number.isFinite(parseMs(cfg.archive_at)) || !Number.isFinite(parseMs(cfg.hide_at))) return false;
    return true;
  }

  function buildEarlyIdSet(eventCfg) {
    const set = new Set();
    const list = Array.isArray(eventCfg && eventCfg.early_streams) ? eventCfg.early_streams : [];
    list.forEach((item) => {
      const id = cleanVideoId(item && item.video_id);
      if (id) set.add(id);
    });
    return set;
  }

  function matchesEventRules(row, member, eventCfg, earlyIds) {
    if (!row || !member || !eventCfg) return false;
    if (isRowUnavailable(row) || isRowMembersOnly(row)) return false;
    const vid = cleanVideoId(row.video_id);
    if (!vid) return false;
    if (earlyIds && earlyIds.has(vid)) return false;
    if (!member.channel_id || row.channel_id !== member.channel_id) return false;

    const match = eventCfg.match || {};
    const fromMs = parseMs(match.from);
    const toMs = parseMs(match.to);
    const startMs = parseRowStartMs(row);
    if (!Number.isFinite(startMs)) return false;
    if (Number.isFinite(fromMs) && startMs < fromMs) return false;
    if (Number.isFinite(toMs) && startMs >= toMs) return false;

    const normTitle = normText(row.title);
    if (!normTitle) return false;

    const titleAny = Array.isArray(match.title_any) ? match.title_any : [];
    if (titleAny.length) {
      const anyHit = titleAny.some((kw) => {
        const nkw = normText(kw);
        return nkw && normTitle.includes(nkw);
      });
      if (!anyHit) return false;
    }

    const titleExclude = Array.isArray(match.title_exclude) ? match.title_exclude : [];
    if (titleExclude.length) {
      const exHit = titleExclude.some((kw) => {
        const nkw = normText(kw);
        return nkw && normTitle.includes(nkw);
      });
      if (exHit) return false;
    }

    return true;
  }

  function pickBestCandidate(candidates, eventStartMs, isArchive) {
    if (!candidates || !candidates.length) return null;
    const sorted = candidates.slice().sort((a, b) => {
      const ra = statusRank(normalizeLifecycle(a), isArchive);
      const rb = statusRank(normalizeLifecycle(b), isArchive);
      if (ra !== rb) return ra - rb;
      const sa = parseRowStartMs(a);
      const sb = parseRowStartMs(b);
      const da = Number.isFinite(sa) && Number.isFinite(eventStartMs) ? Math.abs(sa - eventStartMs) : Infinity;
      const db = Number.isFinite(sb) && Number.isFinite(eventStartMs) ? Math.abs(sb - eventStartMs) : Infinity;
      if (da !== db) return da - db;
      return String(a.video_id || "").localeCompare(String(b.video_id || ""));
    });
    return sorted[0];
  }

  function resolveMemberStream(member, eventCfg, rowsById, allRows, earlyIds, isArchive, cachedIds) {
    if (!member) {
      return { videoId: null, status: "missing", source: "none", title: "" };
    }
    const eventStartMs = parseMs(eventCfg.start_at);

    // 1. Manual priority: vod_video_id (archive only) -> video_id (all phases)
    const manualCandidates = isArchive
      ? [cleanVideoId(member.vod_video_id), cleanVideoId(member.video_id)]
      : [cleanVideoId(member.video_id)];

    for (let i = 0; i < manualCandidates.length; i += 1) {
      const manualId = manualCandidates[i];
      if (!manualId) continue;
      const matchedRow = rowsById.get(manualId) || null;
      if (matchedRow && isRowUnavailable(matchedRow)) {
        continue;
      }
      const status = matchedRow
        ? normalizeLifecycle(matchedRow)
        : isArchive
        ? "ended"
        : "waiting";
      return {
        videoId: manualId,
        status,
        source: "manual",
        title: matchedRow ? String(matchedRow.title || "") : "",
      };
    }

    // 2. Auto-match from live catalog + history rows
    const candidates = [];
    for (let i = 0; i < allRows.length; i += 1) {
      const row = allRows[i];
      if (matchesEventRules(row, member, eventCfg, earlyIds)) {
        candidates.push(row);
      }
    }
    if (candidates.length) {
      const best = pickBestCandidate(candidates, eventStartMs, isArchive);
      return {
        videoId: cleanVideoId(best.video_id),
        status: normalizeLifecycle(best),
        source: "auto",
        title: String(best.title || ""),
      };
    }

    // 3. LocalStorage fallback cache (archive phase backup only)
    if (isArchive && cachedIds && member.member_key) {
      const cachedId = cleanVideoId(cachedIds[member.member_key]);
      if (cachedId) {
        const cachedRow = rowsById.get(cachedId) || null;
        if (!cachedRow || !isRowUnavailable(cachedRow)) {
          return {
            videoId: cachedId,
            status: cachedRow ? normalizeLifecycle(cachedRow) : "ended",
            source: "cache",
            title: cachedRow ? String(cachedRow.title || "") : "",
          };
        }
      }
    }

    return { videoId: null, status: "missing", source: "none", title: "" };
  }

  function resolveEventState(eventCfg, allRows, nowMs, cachedIds) {
    if (!validateEventConfig(eventCfg)) {
      return { phase: "hidden", overview: null, teams: [], representatives: [], allMembers: [] };
    }
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const showMs = parseMs(eventCfg.show_at);
    const startMs = parseMs(eventCfg.start_at);
    const archiveMs = parseMs(eventCfg.archive_at);
    const hideMs = parseMs(eventCfg.hide_at);

    if (eventCfg.force_phase === "hidden" || now < showMs || now >= hideMs) {
      return { phase: "hidden", overview: null, teams: [], representatives: [], allMembers: [] };
    }

    const rows = Array.isArray(allRows) ? allRows : [];
    const rowsById = new Map();
    rows.forEach((r) => {
      const vid = cleanVideoId(r && r.video_id);
      if (vid && !rowsById.has(vid)) {
        rowsById.set(vid, r);
      } else if (vid && rowsById.has(vid)) {
        // Prefer richer / live / non-stale row
        const prev = rowsById.get(vid);
        if (statusRank(normalizeLifecycle(r), false) < statusRank(normalizeLifecycle(prev), false)) {
          rowsById.set(vid, r);
        }
      }
    });

    const earlyIds = buildEarlyIdSet(eventCfg);

    // First pass: resolve in non-archive mode to inspect live/ended signals for phase determination
    const probeIsArchive = eventCfg.force_phase === "archive";
    const resolveAll = (isArc) => {
      const ov = eventCfg.overview
        ? {
            ...eventCfg.overview,
            resolved: resolveMemberStream(eventCfg.overview, eventCfg, rowsById, rows, earlyIds, isArc, cachedIds),
          }
        : null;
      const claimedVideoIds = new Set();
      const claimedStaticChannels = new Set();
      if (ov) {
        if (ov.channel_id) claimedStaticChannels.add(ov.channel_id);
        if (ov.resolved && ov.resolved.videoId) claimedVideoIds.add(ov.resolved.videoId);
      }
      const rawTeams = Array.isArray(eventCfg.teams) ? eventCfg.teams : [];
      rawTeams.forEach((team) => {
        (team && Array.isArray(team.members) ? team.members : []).forEach((m) => {
          if (m && m.channel_id) claimedStaticChannels.add(m.channel_id);
        });
      });

      const teams = rawTeams.map((team) => {
        const staticMembers = (team.members || []).map((m) => {
          const res = resolveMemberStream(m, eventCfg, rowsById, rows, earlyIds, isArc, cachedIds);
          if (res && res.videoId) claimedVideoIds.add(res.videoId);
          return {
            ...m,
            resolved: res,
          };
        });
        let members = staticMembers;
        if (team && team.auto_discover === true) {
          const byChannel = new Map();
          for (let i = 0; i < rows.length; i += 1) {
            const r = rows[i];
            const cid = r && typeof r.channel_id === "string" ? r.channel_id.trim() : "";
            const vid = cleanVideoId(r && r.video_id);
            if (!cid || !vid) continue;
            if (claimedVideoIds.has(vid) || claimedStaticChannels.has(cid)) continue;
            if (!matchesEventRules(r, { channel_id: cid }, eventCfg, earlyIds)) continue;
            if (!byChannel.has(cid)) byChannel.set(cid, []);
            byChannel.get(cid).push(r);
          }
          const discovered = [];
          byChannel.forEach((cands, cid) => {
            const best = pickBestCandidate(cands, startMs, isArc);
            if (!best) return;
            const vid = cleanVideoId(best.video_id);
            if (!vid || claimedVideoIds.has(vid)) return;
            claimedVideoIds.add(vid);
            discovered.push({
              name: String(best.channel_name || best.author || cid),
              member_key: `auto_${cid}`,
              channel_id: cid,
              mascot: null,
              resolved: {
                videoId: vid,
                status: normalizeLifecycle(best),
                source: "auto",
                title: String(best.title || ""),
              },
            });
          });
          discovered.sort((a, b) => {
            const ra = statusRank(a.resolved.status, isArc);
            const rb = statusRank(b.resolved.status, isArc);
            if (ra !== rb) return ra - rb;
            return String(a.name).localeCompare(String(b.name));
          });
          members = staticMembers.concat(discovered);
        }
        let rep = null;
        let isFallbackRep = false;
        if (team.representative_member_key) {
          const preferred = members.find((m) => m.member_key === team.representative_member_key);
          if (preferred && preferred.resolved.videoId) {
            rep = preferred;
          }
        }
        if (!rep) {
          const firstAvail = members.find((m) => m.resolved.videoId);
          if (firstAvail) {
            rep = firstAvail;
            isFallbackRep = Boolean(
              team.representative_member_key && firstAvail.member_key !== team.representative_member_key
            );
          }
        }
        return {
          ...team,
          members,
          representative: rep,
          isFallbackRep,
        };
      });
      return { overview: ov, teams };
    };

    let phase = "pre";
    let resolved = resolveAll(probeIsArchive);

    if (eventCfg.force_phase === "archive") {
      phase = "archive";
    } else if (now < startMs) {
      phase = "pre";
    } else {
      const anyMemberLive = resolved.teams.some((t) =>
        t.members.some((m) => m.resolved.videoId && m.resolved.status === "live")
      );
      const ovStatus = resolved.overview && resolved.overview.resolved ? resolved.overview.resolved.status : "none";
      const ovExplicitEnded = Boolean(resolved.overview && ovStatus === "ended");
      const anyLive = anyMemberLive || ovStatus === "live";

      if (ovExplicitEnded && !anyMemberLive) {
        phase = "archive";
      } else if (now >= archiveMs && !anyLive) {
        phase = "archive";
      } else {
        phase = "live";
      }

      if (phase === "archive" && !probeIsArchive) {
        resolved = resolveAll(true);
      }
    }

    const representatives = resolved.teams.map((t) => ({
      teamId: t.id,
      teamName: t.name,
      member: t.representative,
      isFallback: t.isFallbackRep,
    }));

    return {
      phase,
      overview: resolved.overview,
      teams: resolved.teams,
      representatives,
    };
  }

  function buildViewerUrl(videoIds, options) {
    const opts = options || {};
    const limit = Number.isFinite(opts.limit) && opts.limit > 0 ? opts.limit : 16;
    const unique = [];
    const seen = new Set();
    (Array.isArray(videoIds) ? videoIds : []).forEach((raw) => {
      const id = cleanVideoId(raw);
      if (id && !seen.has(id)) {
        seen.add(id);
        unique.push(id);
      }
    });
    const truncated = unique.length > limit;
    const finalIds = unique.slice(0, limit);
    if (!finalIds.length) {
      return { url: "", count: 0, ids: [], truncated: false };
    }

    const ptt = opts.isArchive ? "video" : "live";
    const params = new URLSearchParams();

    if (finalIds.length === 1) {
      params.set("stream", finalIds[0]);
      params.set("ptt", ptt);
      if (opts.isArchive && opts.day) {
        params.set("day", opts.day);
      }
    } else {
      params.set("streams", finalIds.join(","));
      params.set("layout", opts.layout || "equal");
      params.set("primary", "0");
      params.set("audio", "0");
      params.set("ptt", ptt);
    }

    return {
      url: `/viewer/?${params.toString()}`,
      count: finalIds.length,
      ids: finalIds,
      truncated,
    };
  }

  function computeMainCombo(cfg, state, options) {
    const opts = options || {};
    const mobile = Boolean(opts.isMobile);
    const isArchive = state.phase === "archive";
    const limits = (cfg && cfg.limits) || {};
    const desktopLimit = Number(limits.desktop) || 16;
    const mobileLimit = Number(limits.mobile) || 2;
    const dayStr = formatTaipeiDay(cfg && cfg.start_at, cfg && cfg.timezone);
    const ovId = state.overview && state.overview.resolved ? state.overview.resolved.videoId : null;
    const availReps = (state.representatives || []).filter((r) => r.member && r.member.resolved.videoId);

    if (mobile) {
      if (state.overview) {
        let selectedTeamId = opts.mobileOverviewTeamId || null;
        const validTeam = availReps.find((r) => r.teamId === selectedTeamId);
        if (!validTeam) {
          selectedTeamId = availReps.length ? availReps[0].teamId : null;
        }
        const chosenRep = availReps.find((r) => r.teamId === selectedTeamId) || null;
        const ids = [];
        if (ovId) ids.push(ovId);
        if (chosenRep && chosenRep.member) ids.push(chosenRep.member.resolved.videoId);
        return {
          primary: buildViewerUrl(ids, {
            layout: (cfg.layouts && cfg.layouts.overview) || "equal",
            limit: mobileLimit,
            isArchive,
            day: dayStr,
          }),
          ovOnly: ovId
            ? buildViewerUrl([ovId], { limit: 1, isArchive, day: dayStr })
            : { url: "", count: 0, ids: [], truncated: false },
          selectedTeamId,
          availReps,
        };
      }
      const repIds = availReps.slice(0, mobileLimit).map((r) => r.member.resolved.videoId);
      return {
        primary: buildViewerUrl(repIds, {
          layout: (cfg.layouts && cfg.layouts.overview) || "equal",
          limit: mobileLimit,
          isArchive,
          day: dayStr,
        }),
        ovOnly: { url: "", count: 0, ids: [], truncated: false },
        selectedTeamId: null,
        availReps,
      };
    }

    const ids = [];
    if (ovId) ids.push(ovId);
    if (cfg && cfg.main_mode === "all") {
      (state.teams || []).forEach((t) => {
        (t.members || []).forEach((m) => {
          if (m && m.resolved && m.resolved.videoId) {
            ids.push(m.resolved.videoId);
          }
        });
      });
    } else {
      availReps.forEach((r) => {
        if (r.member && r.member.resolved.videoId) {
          ids.push(r.member.resolved.videoId);
        }
      });
    }
    const equalRes = buildViewerUrl(ids, {
      layout: (cfg && cfg.layouts && cfg.layouts.overview) || "equal",
      limit: desktopLimit,
      isArchive,
      day: dayStr,
    });
    const primaryRes =
      ovId && equalRes.count > 1
        ? buildViewerUrl(ids, {
            layout: "primary",
            limit: desktopLimit,
            isArchive,
            day: dayStr,
          })
        : { url: "", count: 0, ids: [], truncated: false };

    return { primary: equalRes, primaryLayout: primaryRes, availReps };
  }

  function sortActiveEvents(entries) {
    const phaseWeight = (p) => (p === "live" || p === "pre" ? 0 : 1);
    return entries.slice().sort((a, b) => {
      const wa = phaseWeight(a.state.phase);
      const wb = phaseWeight(b.state.phase);
      if (wa !== wb) return wa - wb;
      const pa = Number(a.config.priority || 0);
      const pb = Number(b.config.priority || 0);
      if (pb !== pa) return pb - pa;
      return String(a.config.id || "").localeCompare(String(b.config.id || ""));
    });
  }

  function paginateTeamMembers(members, pageSize) {
    const size = Number.isFinite(pageSize) && pageSize > 0 ? pageSize : 4;
    if (!Array.isArray(members) || members.length <= size) {
      return [members || []];
    }
    const pages = [];
    for (let i = 0; i < members.length; i += size) {
      pages.push(members.slice(i, i + size));
    }
    return pages;
  }

  function statusLabel(status, isArchive) {
    if (status === "live") return "直播中";
    if (status === "waiting" || status === "upcoming") return isArchive ? "已結束" : "待機室";
    if (status === "ended") return "已結束";
    if (status === "stale" || status === "unknown") return isArchive ? "已結束" : "待機室";
    return "尚未找到直播";
  }

  function statusBadgeClass(status, isArchive) {
    if (status === "live") return "hec-badge--live";
    if (status === "ended" || (isArchive && status !== "missing")) return "hec-badge--ended";
    if (status === "missing") return "hec-badge--missing";
    return "hec-badge--waiting";
  }

  function formatLabelTemplate(tpl, vars) {
    let out = String(tpl || "");
    Object.keys(vars || {}).forEach((k) => {
      out = out.replace(new RegExp(`\\{${k}\\}`, "g"), String(vars[k]));
    });
    return out;
  }

  const AUTO_EXPAND_BEFORE_START_MS = 30 * 60 * 1000;

  function shouldDefaultExpand(cfg, state, nowMs) {
    if (!state || state.phase === "hidden" || state.phase === "archive") return false;
    if (state.phase === "live") return true;
    const startMs = parseMs(cfg && cfg.start_at);
    if (!Number.isFinite(startMs)) return false;
    return nowMs >= startMs - AUTO_EXPAND_BEFORE_START_MS;
  }


  function readEventCache(eventId) {
    try {
      const raw = localStorage.getItem(EVENT_CACHE_PREFIX + eventId);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeEventCache(eventId, state) {
    try {
      const existing = readEventCache(eventId);
      let changed = false;
      const record = (m) => {
        if (m && m.member_key && m.resolved && m.resolved.videoId && m.resolved.source !== "cache") {
          if (existing[m.member_key] !== m.resolved.videoId) {
            existing[m.member_key] = m.resolved.videoId;
            changed = true;
          }
        }
      };
      if (state.overview) record(state.overview);
      (state.teams || []).forEach((t) => (t.members || []).forEach(record));
      if (changed) {
        localStorage.setItem(EVENT_CACHE_PREFIX + eventId, JSON.stringify(existing));
      }
    } catch (_) {}
  }

  function clearEventCache(eventId) {
    try {
      localStorage.removeItem(EVENT_CACHE_PREFIX + eventId);
    } catch (_) {}
  }

  function readCachedHomeCatalog() {
    try {
      const raw =
        localStorage.getItem(HOME_CATALOG_CACHE_KEY) ||
        sessionStorage.getItem(HOME_CATALOG_CACHE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return parsed && Array.isArray(parsed.rows) ? parsed.rows : [];
    } catch (_) {
      return [];
    }
  }

  function normalizeHistoryVideo(row) {
    if (!row || typeof row !== "object") return null;
    const videoId = cleanVideoId(row.video_id);
    if (!videoId) return null;
    if (isRowUnavailable(row) || isRowMembersOnly(row)) return null;
    return {
      ...row,
      video_id: videoId,
      channel_id: String(row.channel_id || ""),
      title: String(row.title || videoId),
      actual_start: row.actual_start || row.start_at || "",
      scheduled_start: row.scheduled_start || "",
      start_at: row.start_at || row.actual_start || row.scheduled_start || "",
      lifecycle_state: "ended",
    };
  }

  function createEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function createMascotImg(src) {
    if (!src) return null;
    const img = document.createElement("img");
    img.className = "hec-mascot";
    img.src = src;
    img.alt = "";
    img.width = 20;
    img.height = 20;
    img.loading = "lazy";
    img.addEventListener("error", () => {
      img.classList.add("is-broken");
    });
    return img;
  }

  function mountHomeEventCards() {
    if (typeof document === "undefined" || typeof window === "undefined") return;
    const container = document.getElementById("home-event-cards");
    if (!container) return;

    let configs = [];
    let catalogRows = readCachedHomeCatalog();
    let historyRowsByMonth = new Map();
    let historyMonthsRequested = new Set();
    let youtubeManifestPromise = null;
    let tickTimer = null;
    let lastPhaseCheck = null;
    let nextPhaseCheck = Infinity;

    // Catalog and history updates already call renderAll. Between those updates,
    // the clock can only affect phase at a configured boundary.
    function schedulePhaseCheck(nowMs) {
      lastPhaseCheck = nowMs;
      nextPhaseCheck = Infinity;
      for (const cfg of configs) {
        for (const value of [cfg.show_at, cfg.start_at, cfg.archive_at, cfg.hide_at]) {
          const ms = parseMs(value);
          if (ms > nowMs && ms < nextPhaseCheck) nextPhaseCheck = ms;
        }
      }
    }

    // Keep user choices across catalog refreshes.
    // uiState[eventId] = { mobileOverviewTeamId: string|null, mobileTeamPicks: Map, expandedOverride: boolean|null }
    const uiState = new Map();
    function getUiState(eventId) {
      if (!uiState.has(eventId)) {
        uiState.set(eventId, {
          mobileOverviewTeamId: null,
          mobileTeamPicks: new Map(),
          expandedOverride: null,
        });
      }
      return uiState.get(eventId);
    }

    const mq = typeof window.matchMedia === "function" ? window.matchMedia(MOBILE_MEDIA_QUERY) : null;
    let isMobile = mq ? mq.matches : false;

    function getAllRows() {
      const merged = catalogRows.slice();
      historyRowsByMonth.forEach((rows) => {
        for (let i = 0; i < rows.length; i += 1) merged.push(rows[i]);
      });
      return merged;
    }

    async function loadHistoryMonthsForEvent(cfg) {
      const months = Array.isArray(cfg.history_months) ? cfg.history_months : [];
      const ytBase = String(
        (window.HOLOVIEWER_CONFIG && window.HOLOVIEWER_CONFIG.youtubeStaticBase) || ""
      ).replace(/\/+$/, "");
      if (!ytBase || !months.length) return;

      const toLoad = months.filter((m) => /^\d{4}-\d{2}$/.test(m) && !historyMonthsRequested.has(m));
      if (!toLoad.length) return;
      toLoad.forEach((m) => historyMonthsRequested.add(m));

      try {
        if (!youtubeManifestPromise) {
          youtubeManifestPromise = fetch(`${ytBase}/youtube/v1/manifest.json`, { credentials: "omit" })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
        }
        const manifest = await youtubeManifestPromise;
        if (!manifest || typeof manifest !== "object") return;
        const manifestMonths = manifest.months || {};

        let loadedAny = false;
        await Promise.all(
          toLoad.map(async (month) => {
            const entry = Array.isArray(manifestMonths)
              ? manifestMonths.find((x) => x && x.month === month)
              : manifestMonths[month];
            const path = entry && entry.path ? String(entry.path) : "";
            if (!path) return;
            const url = path.startsWith("http") ? path : `${ytBase}${path.startsWith("/") ? "" : "/"}${path}`;
            try {
              const res = await fetch(url, { credentials: "omit" });
              if (!res.ok) return;
              const payload = await res.json();
              if (!payload || !Array.isArray(payload.videos)) return;
              const normalized = payload.videos.map(normalizeHistoryVideo).filter(Boolean);
              historyRowsByMonth.set(month, normalized);
              lastPhaseCheck = null;
              loadedAny = true;
            } catch (_) {}
          })
        );
        if (loadedAny) renderAll();
      } catch (_) {}
    }

    function captureFocusDescriptor() {
      const active = document.activeElement;
      if (!active || !container.contains(active)) return null;
      const key = active.getAttribute("data-hec-focus-key");
      return key ? { key } : null;
    }

    function restoreFocusDescriptor(desc) {
      if (!desc || !desc.key) return;
      const target = container.querySelector(`[data-hec-focus-key="${CSS.escape(desc.key)}"]`);
      if (target && typeof target.focus === "function") {
        target.focus({ preventScroll: true });
      }
    }

    function buildMainComboData(cfg, state, uState) {
      const res = computeMainCombo(cfg, state, {
        isMobile,
        mobileOverviewTeamId: uState.mobileOverviewTeamId,
      });
      if (isMobile && state.overview) {
        uState.mobileOverviewTeamId = res.selectedTeamId;
      }
      return res;
    }

    function getMobileTeamSelectedIds(team, uState, mobileLimit) {
      const availMembers = team.members.filter((m) => m.resolved.videoId);
      const availKeySet = new Set(availMembers.map((m) => m.member_key));
      let pickSet = uState.mobileTeamPicks.get(team.id);
      if (!pickSet) {
        pickSet = new Set(availMembers.slice(0, mobileLimit).map((m) => m.member_key));
        uState.mobileTeamPicks.set(team.id, pickSet);
      } else {
        // Drop unavailable keys while preserving user picks; refill if empty and members appeared
        Array.from(pickSet).forEach((k) => {
          if (!availKeySet.has(k)) pickSet.delete(k);
        });
        if (pickSet.size === 0 && availMembers.length > 0) {
          availMembers.slice(0, mobileLimit).forEach((m) => pickSet.add(m.member_key));
        }
      }
      const ids = [];
      team.members.forEach((m) => {
        if (pickSet.has(m.member_key) && m.resolved.videoId && ids.length < mobileLimit) {
          ids.push(m.resolved.videoId);
        }
      });
      return { pickSet, ids };
    }

    function renderEventCard(cfg, state, nowMs) {
      const isArchive = state.phase === "archive";
      const isPre = state.phase === "pre";
      const limits = cfg.limits || {};
      const desktopLimit = Number(limits.desktop) || 16;
      const mobileLimit = Number(limits.mobile) || 2;
      const teamPageSize = Number(limits.team_page) || 4;
      const labels = cfg.labels || {};
      const dayStr = formatTaipeiDay(cfg.start_at, cfg.timezone);
      const uState = getUiState(cfg.id);
      const isExpanded =
        uState.expandedOverride !== null
          ? Boolean(uState.expandedOverride)
          : shouldDefaultExpand(cfg, state, nowMs);

      const card = createEl(
        "article",
        `hec-card hec-card--${state.phase}${isExpanded ? "" : " is-collapsed"}`
      );
      card.setAttribute("data-hec-event-id", cfg.id);

      const bodyId = `hec-body-${String(cfg.id || "event").replace(/[^a-zA-Z0-9_-]/g, "")}`;
      const combo = buildMainComboData(cfg, state, uState);
      const mainBtnLabel = isArchive
        ? labels.archive_main || "看回顧"
        : labels.main || "一鍵開啟多視角";

      const toggleExpanded = () => {
        uState.expandedOverride = !isExpanded;
        renderAll();
      };

      const header = createEl("header", "hec-head");
      header.addEventListener("click", (e) => {
        if (e.target && e.target.closest("a, button, input, select, label")) return;
        toggleExpanded();
      });
      const titleGroup = createEl("div", "hec-title-group");
      const titleRow = createEl("div", "hec-title-row");
      const h2 = createEl("h2", "hec-title", isArchive ? `${cfg.title} 回顧` : cfg.title);
      titleRow.appendChild(h2);

      const phasePill = createEl(
        "span",
        `hec-phase-pill hec-phase-pill--${state.phase}`,
        isPre ? "即將開播" : isArchive ? "活動回顧" : "活動進行中"
      );
      titleRow.appendChild(phasePill);
      titleGroup.appendChild(titleRow);

      if (cfg.subtitle && isExpanded) {
        titleGroup.appendChild(createEl("p", "hec-subtitle", cfg.subtitle));
      }
      header.appendChild(titleGroup);

      const metaGroup = createEl("div", "hec-meta-group");
      const timeText = formatTaipeiDateTime(cfg.start_at, cfg.timezone);
      if (timeText) {
        metaGroup.appendChild(createEl("span", "hec-start-time", timeText));
      }
      if (isPre) {
        const cd = createEl("span", "hec-countdown", formatCountdown(parseMs(cfg.start_at), nowMs));
        cd.setAttribute("data-hec-countdown", cfg.id);
        metaGroup.appendChild(cd);
      }
      if (!isExpanded && combo.primary.url) {
        const quickA = createEl("a", "hec-btn hec-btn--primary hec-btn--compact");
        quickA.href = combo.primary.url;
        quickA.target = "_blank";
        quickA.rel = "noopener noreferrer";
        const suffix = combo.primary.count > 0 ? `（${combo.primary.count}）` : "";
        quickA.textContent = `${mainBtnLabel}${suffix}`;
        const refreshQuickHref = () => {
          const freshState = resolveEventState(cfg, getAllRows(), Date.now(), readEventCache(cfg.id));
          const freshCombo = buildMainComboData(cfg, freshState, uState);
          if (freshCombo.primary.url) quickA.href = freshCombo.primary.url;
        };
        quickA.addEventListener("pointerdown", refreshQuickHref);
        quickA.addEventListener("click", refreshQuickHref);
        metaGroup.appendChild(quickA);
      }
      if (cfg.detail_url) {
        const detailA = createEl("a", "hec-source-link", cfg.detail_label || "活動專區 ↗");
        detailA.href = cfg.detail_url;
        metaGroup.appendChild(detailA);
      }
      if (cfg.source_url && isExpanded) {
        const srcA = createEl("a", "hec-source-link", "官方公告 ↗");
        srcA.href = cfg.source_url;
        srcA.target = "_blank";
        srcA.rel = "noopener noreferrer";
        metaGroup.appendChild(srcA);
      }
      const toggleBtn = createEl(
        "button",
        "hec-toggle-btn",
        isExpanded ? "收合 ▴" : "展開視點 ▾"
      );
      toggleBtn.type = "button";
      toggleBtn.setAttribute("aria-expanded", String(isExpanded));
      toggleBtn.setAttribute("aria-controls", bodyId);
      toggleBtn.setAttribute("data-hec-focus-key", `${cfg.id}:toggle`);
      toggleBtn.addEventListener("click", toggleExpanded);
      metaGroup.appendChild(toggleBtn);
      header.appendChild(metaGroup);
      card.appendChild(header);

      const body = createEl("div", "hec-body");
      body.id = bodyId;
      if (!isExpanded) {
        body.hidden = true;
        card.appendChild(body);
        return card;
      }

      const mainBar = createEl("div", "hec-main-bar");

      if (state.overview) {
        const ovRow = createEl("div", "hec-overview-row");
        ovRow.appendChild(createEl("span", "hec-overview-tag", "神視點"));
        const ovMascot = createMascotImg(state.overview.mascot);
        if (ovMascot) ovRow.appendChild(ovMascot);
        const ovId = state.overview.resolved.videoId;
        if (ovId) {
          const ovNameLink = createEl("a", "hec-member-link", state.overview.name);
          ovNameLink.href = buildViewerUrl([ovId], { limit: 1, isArchive, day: dayStr }).url;
          ovNameLink.target = "_blank";
          ovNameLink.rel = "noopener noreferrer";
          ovRow.appendChild(ovNameLink);
        } else {
          ovRow.appendChild(createEl("span", "hec-member-name", state.overview.name));
        }
        ovRow.appendChild(
          createEl(
            "span",
            `hec-badge ${statusBadgeClass(state.overview.resolved.status, isArchive)}`,
            statusLabel(state.overview.resolved.status, isArchive)
          )
        );
        mainBar.appendChild(ovRow);
      }

      const actionsRow = createEl("div", "hec-main-actions");

      if (isMobile && state.overview && combo.availReps.length) {
        const selectWrap = createEl("label", "hec-mobile-select-wrap");
        selectWrap.appendChild(createEl("span", "hec-mobile-select-label", "搭配神視點的隊伍"));
        const select = createEl("select", "hec-mobile-select");
        select.setAttribute("data-hec-focus-key", `${cfg.id}:mobile-ov-select`);
        combo.availReps.forEach((rep) => {
          const opt = document.createElement("option");
          opt.value = rep.teamId;
          opt.textContent = `${rep.teamName}（${rep.member.name}）`;
          if (rep.teamId === combo.selectedTeamId) opt.selected = true;
          select.appendChild(opt);
        });
        select.addEventListener("change", () => {
          uState.mobileOverviewTeamId = select.value;
          renderAll();
        });
        selectWrap.appendChild(select);
        actionsRow.appendChild(selectWrap);
      }

      if (combo.primary.url) {
        const mainA = createEl("a", "hec-btn hec-btn--primary");
        mainA.href = combo.primary.url;
        mainA.target = "_blank";
        mainA.rel = "noopener noreferrer";
        mainA.setAttribute("data-hec-focus-key", `${cfg.id}:main-cta`);
        const suffix = combo.primary.count > 0 ? `（${combo.primary.count} 畫面）` : "";
        mainA.textContent = `${mainBtnLabel}${suffix}`;
        const refreshMainHref = () => {
          const freshState = resolveEventState(cfg, getAllRows(), Date.now(), readEventCache(cfg.id));
          const freshCombo = buildMainComboData(cfg, freshState, uState);
          if (freshCombo.primary.url) mainA.href = freshCombo.primary.url;
        };
        mainA.addEventListener("pointerdown", refreshMainHref);
        mainA.addEventListener("click", refreshMainHref);
        actionsRow.appendChild(mainA);
      } else {
        const disabledBtn = createEl("button", "hec-btn hec-btn--primary is-disabled", `${mainBtnLabel}（尚無可用直播）`);
        disabledBtn.type = "button";
        disabledBtn.disabled = true;
        actionsRow.appendChild(disabledBtn);
      }

      if (!isMobile && combo.primaryLayout && combo.primaryLayout.url) {
        const secA = createEl("a", "hec-btn hec-btn--secondary", "以神視點為主畫面");
        secA.href = combo.primaryLayout.url;
        secA.target = "_blank";
        secA.rel = "noopener noreferrer";
        const refreshSecHref = () => {
          const freshState = resolveEventState(cfg, getAllRows(), Date.now(), readEventCache(cfg.id));
          const freshCombo = buildMainComboData(cfg, freshState, uState);
          if (freshCombo.primaryLayout && freshCombo.primaryLayout.url) {
            secA.href = freshCombo.primaryLayout.url;
          }
        };
        secA.addEventListener("pointerdown", refreshSecHref);
        secA.addEventListener("click", refreshSecHref);
        actionsRow.appendChild(secA);
      }

      if (isMobile && combo.ovOnly && combo.ovOnly.url) {
        const ovOnlyA = createEl("a", "hec-btn hec-btn--secondary", isArchive ? "只看神視點回顧" : "只看神視點");
        ovOnlyA.href = combo.ovOnly.url;
        ovOnlyA.target = "_blank";
        ovOnlyA.rel = "noopener noreferrer";
        actionsRow.appendChild(ovOnlyA);
      }

      mainBar.appendChild(actionsRow);

      // Representatives summary & skipped/truncated notes
      if (cfg.main_mode === "all") {
        if (combo.primary.count > 0) {
          mainBar.appendChild(
            createEl(
              "p",
              "hec-rep-note",
              `主按鈕會一次開啟目前全部 ${combo.primary.count} 個已偵測視角；後續若有新成員開台會自動補入。`
            )
          );
        }
      } else {
        const repParts = [];
        const skippedTeams = [];
        state.representatives.forEach((rep) => {
          if (rep.member && rep.member.resolved.videoId) {
            repParts.push(`${rep.teamName}：${rep.member.name}${rep.isFallback ? "（替代）" : ""}`);
          } else {
            skippedTeams.push(rep.teamName);
          }
        });
        if (repParts.length) {
          mainBar.appendChild(createEl("p", "hec-rep-note", `目前各隊代表：${repParts.join("、")}`));
        }
        if (skippedTeams.length) {
          mainBar.appendChild(createEl("p", "hec-skip-note", `尚未找到直播已略過：${skippedTeams.join("、")}`));
        }
      }
      if (combo.primary.truncated) {
        mainBar.appendChild(
          createEl("p", "hec-skip-note", `超過畫面數量上限，已保留前 ${combo.primary.count} 個畫面。`)
        );
      }

      body.appendChild(mainBar);

      const teamsGrid = createEl("div", "hec-teams-grid");
      state.teams.forEach((team) => {
        const teamCard = createEl("section", "hec-team-card");
        const teamHead = createEl("div", "hec-team-head");
        teamHead.appendChild(createEl("h3", "hec-team-name", team.name));
        const availCount = team.members.filter((m) => m.resolved.videoId).length;
        teamHead.appendChild(createEl("span", "hec-team-count", `${availCount}/${team.members.length} 已就緒`));
        teamCard.appendChild(teamHead);

        const mobilePickInfo = isMobile ? getMobileTeamSelectedIds(team, uState, mobileLimit) : null;

        const memberList = createEl("ul", "hec-member-list");
        team.members.forEach((m) => {
          const li = createEl("li", "hec-member-row");
          const vid = m.resolved.videoId;

          if (isMobile && vid && mobilePickInfo) {
            const cb = document.createElement("input");
            cb.type = "checkbox";
            cb.className = "hec-member-check";
            cb.checked = mobilePickInfo.pickSet.has(m.member_key);
            cb.disabled = !cb.checked && mobilePickInfo.pickSet.size >= mobileLimit;
            cb.setAttribute("aria-label", `選取 ${m.name}`);
            cb.setAttribute("data-hec-focus-key", `${cfg.id}:cb:${team.id}:${m.member_key}`);
            cb.addEventListener("change", () => {
              if (cb.checked) {
                if (mobilePickInfo.pickSet.size < mobileLimit) {
                  mobilePickInfo.pickSet.add(m.member_key);
                }
              } else {
                mobilePickInfo.pickSet.delete(m.member_key);
              }
              renderAll();
            });
            li.appendChild(cb);
          }

          const mascotImg = createMascotImg(m.mascot);
          if (mascotImg) li.appendChild(mascotImg);

          if (vid) {
            const a = createEl("a", "hec-member-link", m.name);
            a.href = buildViewerUrl([vid], { limit: 1, isArchive, day: dayStr }).url;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            li.appendChild(a);
          } else {
            const chA = createEl("a", "hec-member-link hec-member-link--channel", m.name);
            chA.href = `https://www.youtube.com/channel/${encodeURIComponent(m.channel_id)}/streams`;
            chA.target = "_blank";
            chA.rel = "noopener noreferrer";
            li.appendChild(chA);
          }

          if (team.representative && team.representative.member_key === m.member_key) {
            li.appendChild(
              createEl("span", "hec-rep-tag", team.isFallbackRep ? "替代代表" : "代表")
            );
          }

          li.appendChild(
            createEl(
              "span",
              `hec-badge ${statusBadgeClass(m.resolved.status, isArchive)}`,
              statusLabel(m.resolved.status, isArchive)
            )
          );
          memberList.appendChild(li);
        });
        teamCard.appendChild(memberList);

        const teamFoot = createEl("div", "hec-team-foot");
        const teamMissing = team.members.filter((m) => !m.resolved.videoId).map((m) => m.name);

        if (isMobile && mobilePickInfo) {
          const teamUrlRes = buildViewerUrl(mobilePickInfo.ids, {
            layout: (cfg.layouts && cfg.layouts.team) || "equal",
            limit: mobileLimit,
            isArchive,
            day: dayStr,
          });
          if (teamUrlRes.url) {
            const btnText = isArchive
              ? `${team.name} 回顧 ${teamUrlRes.count} 個視點`
              : `${team.name} 開啟 ${teamUrlRes.count} 個視點`;
            const a = createEl("a", "hec-btn hec-btn--team", btnText);
            a.href = teamUrlRes.url;
            a.target = "_blank";
            a.rel = "noopener noreferrer";
            const refreshHref = () => {
              const freshState = resolveEventState(cfg, getAllRows(), Date.now(), readEventCache(cfg.id));
              const freshTeam = freshState.teams.find((t) => t.id === team.id);
              if (!freshTeam) return;
              const freshPick = getMobileTeamSelectedIds(freshTeam, uState, mobileLimit);
              const freshRes = buildViewerUrl(freshPick.ids, {
                layout: (cfg.layouts && cfg.layouts.team) || "equal",
                limit: mobileLimit,
                isArchive: freshState.phase === "archive",
                day: dayStr,
              });
              if (freshRes.url) a.href = freshRes.url;
            };
            a.addEventListener("pointerdown", refreshHref);
            a.addEventListener("click", refreshHref);
            teamFoot.appendChild(a);
          } else {
            const dis = createEl("button", "hec-btn hec-btn--team is-disabled", `${team.name}（尚無直播）`);
            dis.type = "button";
            dis.disabled = true;
            teamFoot.appendChild(dis);
          }
        } else {
          const pages = paginateTeamMembers(team.members, teamPageSize);
          const teamTpl = isArchive
            ? labels.archive_team || "{team} 回顧"
            : labels.team || "{team} 視點";
          const baseLabel = formatLabelTemplate(teamTpl, { team: team.name });

          if (pages.length === 1) {
            const ids = pages[0].map((m) => m.resolved.videoId).filter(Boolean);
            const res = buildViewerUrl(ids, {
              layout: (cfg.layouts && cfg.layouts.team) || "equal",
              limit: desktopLimit,
              isArchive,
              day: dayStr,
            });
            if (res.url) {
              const a = createEl("a", "hec-btn hec-btn--team", baseLabel);
              a.href = res.url;
              a.target = "_blank";
              a.rel = "noopener noreferrer";
              const refreshHref = () => {
                const freshState = resolveEventState(cfg, getAllRows(), Date.now(), readEventCache(cfg.id));
                const freshTeam = freshState.teams.find((t) => t.id === team.id);
                if (!freshTeam) return;
                const freshIds = freshTeam.members.map((m) => m.resolved.videoId).filter(Boolean);
                const freshRes = buildViewerUrl(freshIds, {
                  layout: (cfg.layouts && cfg.layouts.team) || "equal",
                  limit: desktopLimit,
                  isArchive: freshState.phase === "archive",
                  day: dayStr,
                });
                if (freshRes.url) a.href = freshRes.url;
              };
              a.addEventListener("pointerdown", refreshHref);
              a.addEventListener("click", refreshHref);
              teamFoot.appendChild(a);
            } else {
              const dis = createEl("button", "hec-btn hec-btn--team is-disabled", `${team.name}（尚無直播）`);
              dis.type = "button";
              dis.disabled = true;
              teamFoot.appendChild(dis);
            }
          } else {
            const pageRow = createEl("div", "hec-team-pages");
            pages.forEach((group, pIdx) => {
              const ids = group.map((m) => m.resolved.videoId).filter(Boolean);
              const res = buildViewerUrl(ids, {
                layout: (cfg.layouts && cfg.layouts.team) || "equal",
                limit: desktopLimit,
                isArchive,
                day: dayStr,
              });
              const pageLabel = `${team.name} 第 ${pIdx + 1} 組`;
              if (res.url) {
                const a = createEl("a", "hec-btn hec-btn--team hec-btn--page", `${pageLabel}（${res.count}）`);
                a.href = res.url;
                a.target = "_blank";
                a.rel = "noopener noreferrer";
                pageRow.appendChild(a);
              } else {
                const dis = createEl("button", "hec-btn hec-btn--team hec-btn--page is-disabled", `${pageLabel}（尚無）`);
                dis.type = "button";
                dis.disabled = true;
                pageRow.appendChild(dis);
              }
            });
            teamFoot.appendChild(pageRow);
          }
        }

        if (teamMissing.length && availCount > 0) {
          teamFoot.appendChild(createEl("p", "hec-team-skip", `已略過：${teamMissing.join("、")}`));
        }
        teamCard.appendChild(teamFoot);
        teamsGrid.appendChild(teamCard);
      });
      body.appendChild(teamsGrid);

      // Early streams separate note (excluded from official combos)
      const earlyList = Array.isArray(cfg.early_streams) ? cfg.early_streams : [];
      const validEarly = earlyList.filter((e) => e && cleanVideoId(e.video_id));
      if (validEarly.length) {
        const earlyBox = createEl("div", "hec-early-box");
        validEarly.forEach((e) => {
          const a = createEl("a", "hec-early-link", `相關提前配信：${e.label || e.video_id} ↗`);
          a.href = buildViewerUrl([e.video_id], { limit: 1, isArchive, day: dayStr }).url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          earlyBox.appendChild(a);
        });
        body.appendChild(earlyBox);
      }

      if (isMobile) {
        body.appendChild(createEl("p", "hec-mobile-cap-note", `手機版最多同時開 ${mobileLimit} 個畫面`));
      }

      card.appendChild(body);
      return card;
    }

    function renderAll() {
      const nowMs = Date.now();
      const allRows = getAllRows();
      schedulePhaseCheck(nowMs);
      const activeEntries = [];
      let needsTick = false;

      configs.forEach((cfg) => {
        const hideMs = parseMs(cfg.hide_at);
        if (Number.isFinite(hideMs) && nowMs >= hideMs) {
          clearEventCache(cfg.id);
          return;
        }
        const cachedIds = readEventCache(cfg.id);
        const state = resolveEventState(cfg, allRows, nowMs, cachedIds);
        if (state.phase === "hidden") return;

        writeEventCache(cfg.id, state);
        if (state.phase === "archive") {
          void loadHistoryMonthsForEvent(cfg);
        }
        if (state.phase === "pre" || Number.isFinite(hideMs)) {
          needsTick = true;
        }
        activeEntries.push({ config: cfg, state });
      });

      if (!activeEntries.length) {
        container.hidden = true;
        container.replaceChildren();
        stopTicker();
        return;
      }

      const focusDesc = captureFocusDescriptor();
      const sorted = sortActiveEvents(activeEntries);
      const frag = document.createDocumentFragment();
      sorted.forEach(({ config, state }) => {
        frag.appendChild(renderEventCard(config, state, nowMs));
      });
      container.replaceChildren(frag);
      container.hidden = false;
      restoreFocusDescriptor(focusDesc);

      if (needsTick) startTicker();
      else stopTicker();
    }

    function stopTicker() {
      if (tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
    }

    function startTicker() {
      if (tickTimer) return;
      tickTimer = setInterval(() => {
        const nowMs = Date.now();
        let phaseChanged = false;
        const checkPhase = lastPhaseCheck === null || nowMs < lastPhaseCheck || nowMs >= nextPhaseCheck;
        const allRows = checkPhase ? getAllRows() : null;
        if (checkPhase) schedulePhaseCheck(nowMs);
        lastPhaseCheck = nowMs;

        configs.forEach((cfg) => {
          const cardEl = container.querySelector(`[data-hec-event-id="${CSS.escape(cfg.id)}"]`);
          const prevPhase = cardEl
            ? cardEl.classList.contains("hec-card--pre")
              ? "pre"
              : cardEl.classList.contains("hec-card--live")
              ? "live"
              : cardEl.classList.contains("hec-card--archive")
              ? "archive"
              : "hidden"
            : "hidden";
          const nextState = checkPhase
            ? resolveEventState(cfg, allRows, nowMs, readEventCache(cfg.id))
            : { phase: prevPhase };
          const uState = getUiState(cfg.id);
          const wasExpanded = cardEl ? !cardEl.classList.contains("is-collapsed") : false;
          const autoExpandChanged =
            cardEl &&
            uState.expandedOverride === null &&
            shouldDefaultExpand(cfg, nextState, nowMs) !== wasExpanded;
          if (nextState.phase !== prevPhase || autoExpandChanged) {
            phaseChanged = true;
          } else if (nextState.phase === "pre") {
            const cdEl = container.querySelector(`[data-hec-countdown="${CSS.escape(cfg.id)}"]`);
            if (cdEl) {
              const label = formatCountdown(parseMs(cfg.start_at), nowMs);
              if (cdEl.textContent !== label) cdEl.textContent = label;
            }
          }
        });

        if (phaseChanged) {
          renderAll();
        }
      }, 1000);
    }

    async function loadConfigsAndInit() {
      try {
        const idxRes = await fetch("/data/home-events/active.json", { cache: "no-cache" });
        if (!idxRes.ok) return;
        const idxJson = await idxRes.json();
        const paths = Array.isArray(idxJson && idxJson.events) ? idxJson.events : [];
        if (!paths.length) return;

        const loaded = await Promise.all(
          paths.map(async (p) => {
            try {
              const r = await fetch(String(p), { cache: "no-cache" });
              if (!r.ok) return null;
              const j = await r.json();
              return validateEventConfig(j) ? j : null;
            } catch (_) {
              return null;
            }
          })
        );
        configs = loaded.filter(Boolean);
        if (!configs.length) return;

        renderAll();

        // Fallback single fetch if home catalog wasn't already cached/delivered
        if (!catalogRows.length) {
          const apiBase = String(
            (window.HOLOVIEWER_CONFIG && window.HOLOVIEWER_CONFIG.apiBase) || ""
          ).replace(/\/+$/, "");
          if (apiBase) {
            try {
              const res = await fetch(`${apiBase}/v1/catalog/today`, { credentials: "omit" });
              if (res.ok) {
                const data = await res.json();
                const rows = Array.isArray(data && data.streams)
                  ? data.streams
                  : Array.isArray(data && data.items)
                  ? data.items
                  : [];
                if (rows.length && !catalogRows.length) {
                  catalogRows = rows;
                  renderAll();
                }
              }
            } catch (_) {}
          }
        }
      } catch (_) {}
    }

    window.addEventListener("hv:home-catalog", (ev) => {
      const rows = ev && ev.detail && Array.isArray(ev.detail.rows) ? ev.detail.rows : null;
      if (!rows) return;
      catalogRows = rows;
      if (configs.length) renderAll();
    });

    if (mq) {
      const onMqChange = (ev) => {
        isMobile = Boolean(ev.matches);
        if (configs.length) renderAll();
      };
      if (typeof mq.addEventListener === "function") mq.addEventListener("change", onMqChange);
      else if (typeof mq.addListener === "function") mq.addListener(onMqChange);
    }

    void loadConfigsAndInit();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", mountHomeEventCards);
    } else {
      mountHomeEventCards();
    }
  }

  return {
    isValidVideoId,
    cleanVideoId,
    normText,
    parseRowStartMs,
    formatTaipeiDateTime,
    formatTaipeiDay,
    formatCountdown,
    validateEventConfig,
    matchesEventRules,
    resolveMemberStream,
    resolveEventState,
    buildViewerUrl,
    computeMainCombo,
    sortActiveEvents,
    paginateTeamMembers,
    statusLabel,
    normalizeHistoryVideo,
    shouldDefaultExpand,
  };
});
