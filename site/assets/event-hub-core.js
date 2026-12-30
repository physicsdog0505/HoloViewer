(function (root) {
  'use strict';

  const DEFAULT_EXCLUDES = ['練習見守', '練習同時視聴', '練習同時視聽'];
  const DEFAULT_WATCHALONG_EXCLUDES = ['切り抜き', 'メン限', 'メンバー限定', 'members only', 'members-only', '🔒'];
  const VIDEO_ID_RE = /^[\w-]{11}$/;

  function normalizeText(value) {
    return String(value || '').normalize('NFKC').trim().toLowerCase();
  }

  function validVideoId(id) {
    return typeof id === 'string' && VIDEO_ID_RE.test(id);
  }

  function uniqueValidIds(list) {
    const out = [];
    const seen = new Set();
    for (const item of Array.isArray(list) ? list : []) {
      const id = typeof item === 'string' ? item : item?.video_id;
      if (validVideoId(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function isCountdownEvent(eventConfig) {
    const kind = String(eventConfig?.event_type || eventConfig?.event_mode || '').toLowerCase();
    return kind === 'countdown' || kind === 'variety';
  }

  function getStreamStartMs(stream) {
    if (!stream) return Number.POSITIVE_INFINITY;
    const raw = stream.actual_start || stream.scheduled_start || stream.start_at || stream.published_at || '';
    const ms = Date.parse(String(raw));
    return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY;
  }

  function getOptionalTagText(videoId) {
    try {
      const helper = root.HoloHistoryChaptersSearch;
      if (typeof helper?.getVideoTagsText === 'function' && validVideoId(videoId)) {
        return String(helper.getVideoTagsText(videoId) || '');
      }
    } catch {}
    return '';
  }

  function collectOfficialIdSet(eventConfig) {
    const ids = new Set();
    if (validVideoId(eventConfig?.official_main_video_id)) {
      ids.add(eventConfig.official_main_video_id);
    }
    for (const id of Array.isArray(eventConfig?.streams?.main) ? eventConfig.streams.main : []) {
      if (validVideoId(id)) ids.add(id);
    }
    for (const item of Array.isArray(eventConfig?.official_streams) ? eventConfig.official_streams : []) {
      if (validVideoId(item?.video_id)) ids.add(item.video_id);
    }
    return ids;
  }

  function collectOfficialChannelSet(eventConfig) {
    const set = new Set();
    for (const cid of Array.isArray(eventConfig?.official_channels) ? eventConfig.official_channels : []) {
      if (typeof cid === 'string' && cid.trim()) set.add(cid.trim());
    }
    for (const item of Array.isArray(eventConfig?.official_streams) ? eventConfig.official_streams : []) {
      if (typeof item?.channel_id === 'string' && item.channel_id.trim()) set.add(item.channel_id.trim());
    }
    return set;
  }

  function isMembersOnlyStream(stream) {
    if (!stream) return false;
    if (stream.members_only === true || stream.is_members_only === true) return true;
    const avail = String(stream.availability || '').toLowerCase();
    if (avail && avail !== 'public') return true;
    return false;
  }

  function isPracticeStream(stream, eventConfig) {
    if (!stream || !eventConfig) return false;
    if (isCountdownEvent(eventConfig)) return false;

    const vid = stream.video_id;
    const officialIds = collectOfficialIdSet(eventConfig);
    if (validVideoId(vid) && officialIds.has(vid)) return false;

    const manual = Array.isArray(eventConfig.streams?.practice) ? eventConfig.streams.practice : [];
    if (validVideoId(vid) && manual.includes(vid)) return true;

    const title = normalizeText(stream.title);
    if (!title) return false;

    const rules = eventConfig.practice_rules || {};
    const excludes = (Array.isArray(rules.exclude_keywords) && rules.exclude_keywords.length
      ? rules.exclude_keywords
      : DEFAULT_EXCLUDES).map(normalizeText).filter(Boolean);
    if (excludes.some(word => title.includes(word))) return false;

    const hashtags = (Array.isArray(rules.hashtags) && rules.hashtags.length
      ? rules.hashtags
      : (Array.isArray(eventConfig.hashtags) ? eventConfig.hashtags : []))
      .map(h => normalizeText(h).replace(/^#/, ''))
      .filter(Boolean);
    if (hashtags.some(tag => title.includes('#' + tag))) return true;

    const titleKeywords = (Array.isArray(rules.title_keywords) ? rules.title_keywords : ['練習'])
      .map(normalizeText)
      .filter(Boolean);
    const eventKeywords = (Array.isArray(rules.event_keywords) && rules.event_keywords.length
      ? rules.event_keywords
      : [eventConfig.title])
      .map(normalizeText)
      .filter(Boolean);

    const hasPracticeWord = titleKeywords.some(word => title.includes(word));
    const hasEventWord = eventKeywords.some(word => title.includes(word));
    return hasPracticeWord && hasEventWord;
  }

  function classifyPracticeSegment(stream, eventConfig, extraTagText = '') {
    if (isCountdownEvent(eventConfig)) return 'unclassified';
    const segments = Array.isArray(eventConfig?.segments) ? eventConfig.segments : [];
    const combined = normalizeText(
      [stream?.title || '', extraTagText || getOptionalTagText(stream?.video_id)].join(' ')
    );
    if (!combined) return 'unclassified';
    for (const seg of segments) {
      const keywords = Array.isArray(seg.practice_keywords) ? seg.practice_keywords : [];
      if (keywords.some(kw => {
        const norm = normalizeText(kw);
        return norm && combined.includes(norm);
      })) {
        return seg.segment_id;
      }
    }
    return 'unclassified';
  }

  function isStreamEnded(stream) {
    if (!stream) return false;
    const lc = String(stream.lifecycle_state || stream.state || '').toLowerCase();
    if (lc === 'ended') return true;
    if (stream.actual_end && Number.isFinite(Date.parse(stream.actual_end))) return true;
    return false;
  }

  function isStreamWatchable(stream) {
    if (!stream || !validVideoId(stream.video_id)) return false;
    if (isMembersOnlyStream(stream)) return false;
    const status = String(stream.status || '').toLowerCase();
    if (status === 'private' || status === 'deleted' || status === 'removed') return false;
    return true;
  }

  function resolveStreamLifecycle(stream, phase = 'pre') {
    if (isStreamEnded(stream)) {
      return { state: 'ended', label: '已結束' };
    }
    const lc = String(stream?.lifecycle_state || stream?.state || '').toLowerCase();
    if (lc === 'live') {
      return { state: 'live', label: '直播中' };
    }
    if (phase === 'archive') {
      return { state: 'ended', label: '已結束' };
    }
    if (stream?.actual_start && !stream?.actual_end && Number.isFinite(Date.parse(stream.actual_start)) && lc !== 'upcoming' && lc !== 'waiting') {
      return { state: 'live', label: '直播中' };
    }
    return { state: 'upcoming', label: '待機室' };
  }

  function isMemberWatchalongStream(stream, eventConfig, officialIds = null, officialChannels = null) {
    if (!stream || !eventConfig || !isStreamWatchable(stream)) return false;
    const vid = stream.video_id;
    const offIds = officialIds || collectOfficialIdSet(eventConfig);
    if (offIds.has(vid)) return false;

    const manualWatchalong = Array.isArray(eventConfig.streams?.watchalong) ? eventConfig.streams.watchalong : [];
    const isManual = manualWatchalong.includes(vid);

    const offChans = officialChannels || collectOfficialChannelSet(eventConfig);
    if (!isManual && stream.channel_id && offChans.has(stream.channel_id)) {
      return false;
    }
    if (isManual) return true;

    const rules = eventConfig.watchalong_rules || eventConfig.practice_rules || {};
    const title = normalizeText(stream.title);
    if (!title) return false;

    const excludes = (Array.isArray(rules.exclude_keywords) && rules.exclude_keywords.length
      ? rules.exclude_keywords
      : DEFAULT_WATCHALONG_EXCLUDES).map(normalizeText).filter(Boolean);
    if (excludes.some(word => title.includes(word))) return false;

    const winFrom = Date.parse(eventConfig.watchalong_window?.from || '');
    const winTo = Date.parse(eventConfig.watchalong_window?.to || '');
    const startMs = getStreamStartMs(stream);
    if (Number.isFinite(startMs)) {
      if (Number.isFinite(winFrom) && startMs < winFrom) return false;
      if (Number.isFinite(winTo) && startMs >= winTo) return false;
    } else if (Number.isFinite(winFrom) || Number.isFinite(winTo)) {
      return false;
    }

    const hashtags = (Array.isArray(rules.hashtags) && rules.hashtags.length
      ? rules.hashtags
      : (Array.isArray(eventConfig.hashtags) ? eventConfig.hashtags : []))
      .map(h => normalizeText(h).replace(/^#/, ''))
      .filter(Boolean);
    if (hashtags.some(tag => title.includes('#' + tag) || title.includes(tag))) {
      return true;
    }

    const keywords = (Array.isArray(rules.keywords) && rules.keywords.length
      ? rules.keywords
      : (Array.isArray(rules.title_keywords) ? rules.title_keywords : []))
      .map(normalizeText)
      .filter(Boolean);
    return keywords.some(kw => title.includes(kw));
  }

  function sortStreamsByStartTime(streams) {
    const lifecycleOrder = s => {
      const state = resolveStreamLifecycle(s, 'live').state;
      if (state === 'live') return 0;
      if (state === 'upcoming') return 1;
      return 2;
    };
    return [...(Array.isArray(streams) ? streams : [])].sort((a, b) => {
      const ta = getStreamStartMs(a);
      const tb = getStreamStartMs(b);
      if (ta !== tb) {
        if (!Number.isFinite(ta)) return 1;
        if (!Number.isFinite(tb)) return -1;
        return ta - tb;
      }
      const la = lifecycleOrder(a);
      const lb = lifecycleOrder(b);
      if (la !== lb) return la - lb;
      const ca = String(a?.channel_name || a?.channel_id || '');
      const cb = String(b?.channel_name || b?.channel_id || '');
      const cmp = ca.localeCompare(cb);
      if (cmp !== 0) return cmp;
      return String(a?.video_id || '').localeCompare(String(b?.video_id || ''));
    });
  }

  function collectCountdownStreams(streams, eventConfig) {
    const list = Array.isArray(streams) ? streams : [];
    const byId = new Map();
    for (const s of list) {
      if (!isStreamWatchable(s)) continue;
      if (!byId.has(s.video_id)) {
        byId.set(s.video_id, s);
      } else {
        byId.set(s.video_id, { ...byId.get(s.video_id), ...s });
      }
    }

    const officialIds = collectOfficialIdSet(eventConfig);
    const officialChannels = collectOfficialChannelSet(eventConfig);
    const officialStreams = [];
    const seen = new Set();

    const configuredOfficial = Array.isArray(eventConfig?.official_streams) ? eventConfig.official_streams : [];
    for (const item of configuredOfficial) {
      const vid = item?.video_id;
      if (!validVideoId(vid) || seen.has(vid)) continue;
      seen.add(vid);
      const liveRow = byId.get(vid);
      if (liveRow) {
        officialStreams.push({
          ...item,
          ...liveRow,
          role: item.role || 'official',
          official_badge: item.badge || '官方直播'
        });
      } else {
        officialStreams.push({
          ...item,
          lifecycle_state: 'upcoming',
          role: item.role || 'official',
          official_badge: item.badge || '官方直播'
        });
      }
    }

    for (const vid of Array.isArray(eventConfig?.streams?.main) ? eventConfig.streams.main : []) {
      if (!validVideoId(vid) || seen.has(vid)) continue;
      seen.add(vid);
      const liveRow = byId.get(vid);
      officialStreams.push(
        liveRow
          ? { ...liveRow, role: 'official', official_badge: '官方直播' }
          : {
              video_id: vid,
              channel_id: [...officialChannels][0] || '',
              title: eventConfig?.title || vid,
              start_at: eventConfig?.main_start_at || '',
              lifecycle_state: 'upcoming',
              role: 'official',
              official_badge: '官方直播'
            }
      );
    }

    const rawMembers = [];
    for (const s of byId.values()) {
      if (seen.has(s.video_id)) continue;
      if (!isMemberWatchalongStream(s, eventConfig, officialIds, officialChannels)) continue;
      seen.add(s.video_id);
      rawMembers.push(s);
    }

    const memberStreams = sortStreamsByStartTime(rawMembers);
    return {
      officialStreams,
      memberStreams,
      allEventStreams: [...officialStreams, ...memberStreams]
    };
  }

  function isMainEventStream(stream, eventConfig) {
    if (!stream || !eventConfig || !isStreamWatchable(stream)) return false;
    const vid = stream.video_id;
    const officialIds = collectOfficialIdSet(eventConfig);
    if (officialIds.has(vid)) return true;

    if (isCountdownEvent(eventConfig)) {
      return isMemberWatchalongStream(stream, eventConfig, officialIds, collectOfficialChannelSet(eventConfig));
    }

    const manualPractice = Array.isArray(eventConfig.streams?.practice) ? eventConfig.streams.practice : [];
    if (manualPractice.includes(vid)) return false;

    const startMs = Date.parse(eventConfig.main_start_at || '');
    const streamTime = Date.parse(stream.actual_start || stream.scheduled_start || stream.start_at || stream.published_at || '');
    if (Number.isFinite(startMs) && Number.isFinite(streamTime)) {
      const diffHours = (streamTime - startMs) / 3600000;
      if (diffHours < -6 || diffHours > 36) return false;
    }

    const title = normalizeText(stream.title);
    const rules = eventConfig.practice_rules || {};
    const excludes = (Array.isArray(rules.exclude_keywords) && rules.exclude_keywords.length
      ? rules.exclude_keywords
      : DEFAULT_EXCLUDES).map(normalizeText).filter(Boolean);
    if (excludes.some(word => title.includes(word))) return false;

    const hashtags = (Array.isArray(eventConfig.hashtags) ? eventConfig.hashtags : [])
      .map(h => normalizeText(h).replace(/^#/, ''))
      .filter(Boolean);
    const titleHasTag = hashtags.some(tag => title.includes('#' + tag) || title.includes(tag));
    if (!titleHasTag) return false;

    const memberIds = collectEventChannelIds(eventConfig);
    if (memberIds.size > 0 && stream.channel_id && !memberIds.has(stream.channel_id)) {
      return false;
    }
    return true;
  }

  function collectEventChannelIds(eventConfig) {
    const ids = new Set();
    for (const team of Array.isArray(eventConfig?.teams) ? eventConfig.teams : []) {
      for (const cid of Array.isArray(team.channel_ids) ? team.channel_ids : []) {
        if (typeof cid === 'string' && cid.trim()) ids.add(cid.trim());
      }
    }
    for (const seg of Array.isArray(eventConfig?.segments) ? eventConfig.segments : []) {
      for (const cid of Array.isArray(seg.channel_ids) ? seg.channel_ids : []) {
        if (typeof cid === 'string' && cid.trim()) ids.add(cid.trim());
      }
    }
    return ids;
  }

  function resolveEventPhase(eventConfig, mainStreams = [], nowMs = Date.now()) {
    const startMs = Date.parse(eventConfig?.main_start_at || '');
    const endMs = Date.parse(eventConfig?.main_end_at || '');
    if (Number.isFinite(endMs) && nowMs >= endMs) {
      const list = Array.isArray(mainStreams) ? mainStreams : [];
      const anyExplicitLive = list.some(s => String(s?.lifecycle_state || s?.state || '').toLowerCase() === 'live');
      if (!anyExplicitLive) return 'archive';
      return 'live';
    }
    if (Number.isFinite(startMs) && nowMs < startMs) return 'pre';
    if (Number.isFinite(startMs) && nowMs >= startMs) {
      const list = Array.isArray(mainStreams) ? mainStreams : [];
      if (isCountdownEvent(eventConfig)) {
        const officialIds = collectOfficialIdSet(eventConfig);
        const officialRows = list.filter(s => officialIds.has(s?.video_id));
        const anyNonEnded = list.some(s => !isStreamEnded(s));
        if (officialRows.length > 0 && officialRows.every(isStreamEnded) && !anyNonEnded) {
          return 'archive';
        }
        return 'live';
      }
      if (list.length > 0 && list.every(isStreamEnded)) return 'archive';
      if (!Number.isFinite(endMs) && nowMs >= startMs + 36 * 3600 * 1000 && !list.some(s => !isStreamEnded(s))) {
        return 'archive';
      }
      return 'live';
    }
    return 'pre';
  }

  function shouldShowHomeBanner(eventConfig, nowMs = Date.now()) {
    if (!eventConfig) return false;
    const untilMs = Date.parse(eventConfig.home_banner_until || '');
    if (Number.isFinite(untilMs)) return nowMs <= untilMs;
    const endMs = Date.parse(eventConfig.main_end_at || '');
    if (Number.isFinite(endMs)) return nowMs <= endMs + 14 * 24 * 3600 * 1000;
    const startMs = Date.parse(eventConfig.main_start_at || '');
    if (Number.isFinite(startMs)) return nowMs <= startMs + 14 * 24 * 3600 * 1000;
    return true;
  }

  function buildMultiViewerUrl(videoIds, options = {}) {
    const ids = uniqueValidIds(videoIds);
    if (!ids.length) return null;
    if (ids.length === 1 && options.singleFallback === true) {
      return '/viewer/?stream=' + encodeURIComponent(ids[0]);
    }
    const params = new URLSearchParams();
    params.set('streams', ids.join(','));
    params.set('mode', 'multi');
    if (ids.length > 4 || options.grid === true) {
      params.set('layout', 'grid24');
    } else if (options.layout === 'equal' || options.layout === 'primary' || options.layout === 'grid24') {
      params.set('layout', options.layout);
    }
    if (Number.isInteger(options.primary) && options.primary >= 0 && options.primary < ids.length) {
      params.set('primary', String(options.primary));
    }
    if (Number.isInteger(options.audio) && options.audio >= 0 && options.audio < ids.length) {
      params.set('audio', String(options.audio));
    }
    if (options.archive === true && typeof options.windowParam === 'string' && options.windowParam.trim()) {
      params.set('w', options.windowParam.trim());
    }
    return '/viewer/?' + params.toString();
  }

  function formatTaipeiTime(isoString, includeLabel = true) {
    const ms = Date.parse(isoString || '');
    if (!Number.isFinite(ms)) return '待官方公布';
    const formatted = new Intl.DateTimeFormat('zh-TW', {
      timeZone: 'Asia/Taipei',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date(ms)).replace(/\s+/g, ' ').trim();
    return includeLabel ? formatted + '（台北時間）' : formatted;
  }

  function matchStreamsForChannels(streams, channelIds) {
    const set = new Set((Array.isArray(channelIds) ? channelIds : []).filter(Boolean));
    if (!set.size) return [];
    const seen = new Set();
    const out = [];
    for (const s of Array.isArray(streams) ? streams : []) {
      if (!isStreamWatchable(s)) continue;
      if (!set.has(s.channel_id) || seen.has(s.video_id)) continue;
      seen.add(s.video_id);
      out.push(s);
    }
    return out;
  }

  function groupPracticeStreams(streams, eventConfig) {
    if (isCountdownEvent(eventConfig)) return [];
    const groups = new Map();
    const segments = [...(Array.isArray(eventConfig?.segments) ? eventConfig.segments : [])]
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    for (const seg of segments) {
      groups.set(seg.segment_id, {
        segment_id: seg.segment_id,
        name: seg.name || ('種目 ' + (seg.order ?? '')),
        streams: []
      });
    }
    groups.set('unclassified', {
      segment_id: 'unclassified',
      name: '未分類',
      streams: []
    });
    const seen = new Set();
    for (const s of Array.isArray(streams) ? streams : []) {
      if (!isStreamWatchable(s) || seen.has(s.video_id)) continue;
      if (!isPracticeStream(s, eventConfig)) continue;
      seen.add(s.video_id);
      const segId = classifyPracticeSegment(s, eventConfig);
      const bucket = groups.get(segId) || groups.get('unclassified');
      bucket.streams.push(s);
    }
    return [...groups.values()].filter(g => g.streams.length > 0);
  }

  root.HoloEventHubCore = Object.freeze({
    normalizeText,
    validVideoId,
    uniqueValidIds,
    isCountdownEvent,
    getStreamStartMs,
    collectOfficialIdSet,
    collectOfficialChannelSet,
    isPracticeStream,
    classifyPracticeSegment,
    isStreamEnded,
    isStreamWatchable,
    resolveStreamLifecycle,
    isMemberWatchalongStream,
    sortStreamsByStartTime,
    collectCountdownStreams,
    isMainEventStream,
    collectEventChannelIds,
    resolveEventPhase,
    shouldShowHomeBanner,
    buildMultiViewerUrl,
    formatTaipeiTime,
    matchStreamsForChannels,
    groupPracticeStreams
  });
})(globalThis);
