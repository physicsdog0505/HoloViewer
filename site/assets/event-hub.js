(() => {
  'use strict';

  const core = window.HoloEventHubCore;
  if (!core) return;

  const $ = id => document.getElementById(id);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function applyTheme(dark) {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    document.body.classList.toggle('dark-mode', dark);
    const btn = $('eventThemeToggle');
    if (btn) {
      btn.setAttribute('aria-pressed', String(dark));
      btn.textContent = dark ? '切換淺色模式' : '切換深色模式';
    }
  }

  function initTheme() {
    let saved = null;
    try {
      saved = window.localStorage.getItem('holodocchi_theme');
    } catch {}
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches === true;
    applyTheme(saved === 'dark' ? true : saved === 'light' ? false : prefersDark);
    const btn = $('eventThemeToggle');
    if (btn) {
      btn.addEventListener('click', () => {
        const next = document.documentElement.getAttribute('data-theme') !== 'dark';
        applyTheme(next);
        try {
          window.localStorage.setItem('holodocchi_theme', next ? 'dark' : 'light');
        } catch {}
      });
    }
  }

  function resolveEventId() {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('event');
    if (fromQuery && /^[a-z0-9-]+$/i.test(fromQuery)) return fromQuery.toLowerCase();
    const fromBody = document.body?.dataset?.eventId;
    if (fromBody && /^[a-z0-9-]+$/i.test(fromBody)) return fromBody.toLowerCase();
    return 'shinshun-2027';
  }

  async function fetchJsonSafe(url) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async function loadMemberMap() {
    const map = new Map();
    const registry = await fetchJsonSafe('/assets/oshi/oshi-registry-all-68.json');
    for (const m of Array.isArray(registry?.members) ? registry.members : []) {
      if (m?.channel_id) {
        map.set(m.channel_id, {
          channel_id: m.channel_id,
          name_zh: m.name_zh || m.name_jp || m.channel_id,
          name_jp: m.name_jp || '',
          nickname_zh: m.nickname_zh || ''
        });
      }
    }
    return map;
  }

  async function loadStreams(eventConfig) {
    const cfg = window.HOLOVIEWER_CONFIG || {};
    const apiBase = cfg.apiBase || 'https://holoviewer-public-api.singlebagel.workers.dev';
    const ytBase = cfg.youtubeStaticBase || 'https://holoviewer-youtube-static-assets.singlebagel.workers.dev';

    const byId = new Map();
    const addStream = s => {
      if (!s || !core.validVideoId(s.video_id)) return;
      if (!byId.has(s.video_id)) {
        byId.set(s.video_id, s);
      } else {
        byId.set(s.video_id, { ...byId.get(s.video_id), ...s });
      }
    };

    const todayData = await fetchJsonSafe(apiBase + '/v1/catalog/today');
    for (const s of Array.isArray(todayData?.streams) ? todayData.streams : []) {
      addStream(s);
    }

    const manifest = await fetchJsonSafe(ytBase + '/youtube/v1/manifest.json');
    const months = Array.isArray(manifest?.months) ? manifest.months : [];
    const targetMonths = new Set();
    const startIso = String(eventConfig.main_start_at || '');
    if (/^20\d\d-\d\d/.test(startIso)) {
      const y = Number(startIso.slice(0, 4));
      const m = Number(startIso.slice(5, 7));
      targetMonths.add(String(y) + '-' + String(m).padStart(2, '0'));
      const prevY = m === 1 ? y - 1 : y;
      const prevM = m === 1 ? 12 : m - 1;
      targetMonths.add(String(prevY) + '-' + String(prevM).padStart(2, '0'));
    }

    const toFetch = months.filter(row => targetMonths.has(row.month) && row.path).slice(-2);
    const monthPayloads = await Promise.all(toFetch.map(row => fetchJsonSafe(ytBase + row.path)));
    for (const payload of monthPayloads) {
      for (const v of Array.isArray(payload?.videos) ? payload.videos : []) {
        addStream(v);
      }
    }

    return [...byId.values()];
  }

  function makeActionControl(videoIds, label, disabledReason, isArchive) {
    const url = core.buildMultiViewerUrl(videoIds, { archive: isArchive });
    if (!url) {
      const btn = el('button', 'event-action-btn is-disabled', disabledReason);
      btn.type = 'button';
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
      return btn;
    }
    const link = el('a', 'event-action-btn', label + '（' + core.uniqueValidIds(videoIds).length + ' 視角）');
    link.href = url;
    return link;
  }

  function renderMemberChips(channelIds, memberMap) {
    const wrap = el('div', 'event-member-list');
    if (!Array.isArray(channelIds) || !channelIds.length) {
      wrap.append(el('p', 'event-empty-hint', '陣容以官方發表為準，待核對官方發表影片後更新。'));
      return wrap;
    }
    for (const cid of channelIds) {
      const m = memberMap.get(cid);
      const label = m ? m.name_zh : cid;
      wrap.append(el('span', 'event-member-chip', label));
    }
    return wrap;
  }

  function renderStreamCard(stream, memberMap, badgeText) {
    const card = el('article', 'event-stream-card');
    const metaRow = el('div', 'event-stream-meta');
    if (badgeText) {
      metaRow.append(el('span', 'event-badge event-badge-practice', badgeText));
    }
    const member = memberMap.get(stream.channel_id);
    const name = stream.channel_name || member?.name_zh || stream.channel_id || '未知頻道';
    metaRow.append(el('span', 'event-stream-channel', name));
    const when = stream.actual_start || stream.scheduled_start || stream.start_at || stream.published_at;
    if (when) {
      metaRow.append(el('span', 'event-stream-time', core.formatTaipeiTime(when, false)));
    }
    const title = el('h4', 'event-stream-title', stream.title || stream.video_id);
    const link = el('a', 'event-stream-link', '開啟觀看');
    link.href = '/viewer/?stream=' + encodeURIComponent(stream.video_id);
    card.append(metaRow, title, link);
    return card;
  }

  function renderPage(eventConfig, allStreams, memberMap, nowMs = Date.now()) {
    const mainStreams = allStreams.filter(s => core.isMainEventStream(s, eventConfig));
    const phase = core.resolveEventPhase(eventConfig, mainStreams, nowMs);
    const isArchive = phase === 'archive';

    document.title = (eventConfig.title || '活動頁') + '｜HoloDocchi';
    const titleEl = $('eventTitle');
    if (titleEl) titleEl.textContent = eventConfig.title || '活動專區';
    const subEl = $('eventSubtitle');
    if (subEl) subEl.textContent = eventConfig.subtitle || '';
    const dateEl = $('eventDateDisplay');
    if (dateEl) dateEl.textContent = '本番時間：' + core.formatTaipeiTime(eventConfig.main_start_at, true);

    const sourcesEl = $('eventOfficialSources');
    if (sourcesEl) {
      sourcesEl.replaceChildren();
      const sources = Array.isArray(eventConfig.official_sources) ? eventConfig.official_sources : [];
      for (let i = 0; i < sources.length; i++) {
        const a = el('a', 'event-source-link', sources.length === 1 ? '官方發表影片' : '官方來源 ' + (i + 1));
        a.href = sources[i];
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        sourcesEl.append(a);
      }
    }

    const verifyBanner = $('eventVerifyNotice');
    if (verifyBanner) {
      verifyBanner.replaceChildren();
      if (eventConfig.verified_at) {
        verifyBanner.className = 'event-notice event-notice-verified';
        verifyBanner.append(
          el('strong', null, '官方陣容已核對（' + eventConfig.verified_at + '）'),
          el('p', null, '活動資料由人工依官方發表影片整理，最終賽程與出場變動仍以官方公告為準。')
        );
      } else {
        verifyBanner.className = 'event-notice event-notice-unverified';
        verifyBanner.append(
          el('strong', null, '陣容以官方發表為準'),
          el('p', null, '本活動名單與種目分組尚待依官方發表影片核對完成，目前不顯示推測名單；核對完成後將更新完整 4 隊與 8 種目成員。練習台追蹤已優先啟用。')
        );
      }
    }

    const phaseBanner = $('eventPhaseBanner');
    if (phaseBanner) {
      phaseBanner.replaceChildren();
      phaseBanner.className = 'event-phase-banner is-' + phase;
      if (phase === 'pre') {
        phaseBanner.append(
          el('span', 'event-phase-tag', '賽前模式・練習台追蹤中'),
          el('p', null, '本番預計於 ' + core.formatTaipeiTime(eventConfig.main_start_at, true) + ' 開跑。以下已自動整理活動練習台，開播後將切換為本番多視角模式。')
        );
      } else if (phase === 'live') {
        const liveCount = mainStreams.filter(s => !core.isStreamEnded(s)).length;
        phaseBanner.append(
          el('span', 'event-phase-tag', '本番進行中'),
          el('p', null, '開播時刻：' + core.formatTaipeiTime(eventConfig.main_start_at, true) + ' · 目前偵測到 ' + liveCount + ' 個相關視角。進入多視角將自動沿用你原本的音控台設定。')
        );
      } else {
        phaseBanner.append(
          el('span', 'event-phase-tag', '本番已結束・依種目補檔模式'),
          el('p', null, '活動已結束，以下自動切換為依種目與分隊整理的存檔補檔清單，點擊多視角補檔將沿用觀看頁既有連動時間對齊。')
        );
      }
    }

    const teamsContainer = $('eventTeamsGrid');
    if (teamsContainer) {
      teamsContainer.replaceChildren();
      const teams = Array.isArray(eventConfig.teams) ? eventConfig.teams : [];
      for (const team of teams) {
        const card = el('article', 'event-card event-team-card team-' + (team.team_id || 'default'));
        const head = el('div', 'event-card-head');
        head.append(el('h3', null, team.name + ' 隊'));
        const matched = core.matchStreamsForChannels(
          isArchive ? mainStreams : allStreams.filter(s => core.isMainEventStream(s, eventConfig) || !core.isStreamEnded(s)),
          team.channel_ids
        );
        const ids = matched.map(s => s.video_id);
        const disabledReason = !team.channel_ids?.length
          ? '陣容待官方核對'
          : (isArchive ? '目前找不到可補檔存檔' : '目前無可看直播');
        head.append(makeActionControl(ids, isArchive ? '多視角補檔' : '一鍵開多視角', disabledReason, isArchive));
        card.append(head, renderMemberChips(team.channel_ids, memberMap));
        teamsContainer.append(card);
      }
    }

    const segmentsHeading = $('eventSegmentsHeading');
    if (segmentsHeading) {
      segmentsHeading.textContent = isArchive ? '依種目補檔清單' : '種目列表與一鍵多視角';
    }
    const segmentsContainer = $('eventSegmentsGrid');
    if (segmentsContainer) {
      segmentsContainer.replaceChildren();
      const segments = [...(Array.isArray(eventConfig.segments) ? eventConfig.segments : [])]
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
      for (const seg of segments) {
        const card = el('article', 'event-card event-segment-card');
        const head = el('div', 'event-card-head');
        const displayName = seg.name ? ('#' + seg.order + ' ' + seg.name) : ('種目 ' + seg.order + '（待官方核對）');
        head.append(el('h3', null, displayName));
        const matched = core.matchStreamsForChannels(
          isArchive ? mainStreams : allStreams.filter(s => core.isMainEventStream(s, eventConfig) || !core.isStreamEnded(s)),
          seg.channel_ids
        );
        const ids = matched.map(s => s.video_id);
        const disabledReason = !seg.channel_ids?.length
          ? '出場名單待核對'
          : (isArchive ? '目前無此種目存檔' : '目前無可看直播');
        head.append(makeActionControl(ids, isArchive ? '開啟本種目多視角補檔' : '一鍵開多視角', disabledReason, isArchive));
        card.append(head, renderMemberChips(seg.channel_ids, memberMap));
        if (isArchive && matched.length) {
          const vodList = el('div', 'event-vod-list');
          for (const s of matched) {
            vodList.append(renderStreamCard(s, memberMap, '存檔'));
          }
          card.append(vodList);
        }
        segmentsContainer.append(card);
      }
    }

    const practiceContainer = $('eventPracticeGroups');
    if (practiceContainer) {
      practiceContainer.replaceChildren();
      const grouped = core.groupPracticeStreams(allStreams, eventConfig);
      if (!grouped.length) {
        practiceContainer.append(
          el('p', 'event-empty-box', '目前尚未偵測到符合規則的活動練習台（需含官方活動標籤或同時含活動名稱與「練習」，並自動排除見守／同時視聽台）。')
        );
      } else {
        for (const group of grouped) {
          const section = el('div', 'event-practice-group');
          const gHead = el('div', 'event-practice-group-head');
          gHead.append(
            el('h3', null, group.name + '（' + group.streams.length + '）'),
            makeActionControl(group.streams.map(s => s.video_id), '一鍵開本組練習台', '無可開視角', false)
          );
          const grid = el('div', 'event-stream-grid');
          for (const s of group.streams) {
            grid.append(renderStreamCard(s, memberMap, '練習台'));
          }
          section.append(gHead, grid);
          practiceContainer.append(section);
        }
      }
    }
  }

  async function boot() {
    initTheme();
    const eventId = resolveEventId();
    const statusEl = $('eventLoadStatus');
    const eventConfig = await fetchJsonSafe('/data/events/' + encodeURIComponent(eventId) + '.json');
    if (!eventConfig || eventConfig.kind !== 'holodocchi.event') {
      if (statusEl) statusEl.textContent = '找不到對應的活動資料，請稍後再試或回到首頁。';
      return;
    }
    const [memberMap, streams] = await Promise.all([loadMemberMap(), loadStreams(eventConfig)]);
    if (statusEl) statusEl.hidden = true;
    renderPage(eventConfig, streams, memberMap);
  }

  window.HoloEventHub = Object.freeze({ renderPage, boot });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { void boot(); });
  } else {
    void boot();
  }
})();
