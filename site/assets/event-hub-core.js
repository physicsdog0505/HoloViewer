(function (root) {
  'use strict';

  const DEFAULT_EXCLUDES = ['練習見守', '練習同時視聴', '練習同時視聽'];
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

  function getOptionalTagText(videoId) {
    try {
      const helper = root.HoloHistoryChaptersSearch;
      if (typeof helper?.getVideoTagsText === 'function' && validVideoId(videoId)) {
        return String(helper.getVideoTagsText(videoId) || '');
      }
    } catch {}
    return '';
  }

  function isPracticeStream(stream, eventConfig) {
    if (!stream || !eventConfig) return false;
    const vid = stream.video_id;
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
    if (stream.lifecycle_state === 'ended') return true;
    if (stream.actual_end && Number.isFinite(Date.parse(stream.actual_end))) return true;
    return false;
  }

  function isStreamWatchable(stream) {
    if (!stream || !validVideoId(stream.video_id)) return false;
    if (stream.availability && stream.availability !== 'public') return false;
    return true;
  }

  function isMainEventStream(stream, eventConfig) {
    if (!stream || !eventConfig || !isStreamWatchable(stream)) return false;
    const vid = stream.video_id;
    const manualMain = Array.isArray(eventConfig.streams?.main) ? eventConfig.streams.main : [];
    if (manualMain.includes(vid)) return true;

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
    if (Number.isFinite(endMs) && nowMs >= endMs) return 'archive';
    if (Number.isFinite(startMs) && nowMs < startMs) return 'pre';
    if (Number.isFinite(startMs) && nowMs >= startMs) {
      const list = Array.isArray(mainStreams) ? mainStreams : [];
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
    }).format(new Date(ms));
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
    isPracticeStream,
    classifyPracticeSegment,
    isStreamEnded,
    isStreamWatchable,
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
