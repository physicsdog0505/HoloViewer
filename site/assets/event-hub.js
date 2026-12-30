(function (root) {
  'use strict';

  const core = root.HoloEventHubCore;
  if (!core) return;

  const PHASE_TICK_MS = 15000;
  let runtimeState = null;
  let phaseTimerId = 0;

  const $ = id => root.document?.getElementById(id) || null;

  function el(tag, className, text) {
    const node = root.document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function applyTheme(dark) {
    if (!root.document) return;
    root.document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    root.document.body?.classList.toggle('dark-mode', dark);
    const btn = $('eventThemeToggle');
    if (btn) {
      btn.setAttribute('aria-pressed', String(dark));
      btn.textContent = dark ? '切換淺色模式' : '切換深色模式';
    }
  }

  function initTheme() {
    let saved = null;
    try {
      saved = root.localStorage?.getItem('holodocchi_theme') ?? null;
    } catch {}
    const prefersDark = root.matchMedia?.('(prefers-color-scheme: dark)').matches === true;
    applyTheme(saved === 'dark' ? true : saved === 'light' ? false : prefersDark);
    const btn = $('eventThemeToggle');
    if (btn) {
      btn.addEventListener('click', () => {
        const next = root.document.documentElement.getAttribute('data-theme') !== 'dark';
        applyTheme(next);
        try {
          root.localStorage?.setItem('holodocchi_theme', next ? 'dark' : 'light');
        } catch {}
      });
    }
  }

  function resolveEventId() {
    const params = new URLSearchParams(root.location?.search || '');
    const fromQuery = params.get('event');
    if (fromQuery && /^[a-z0-9-]+$/i.test(fromQuery)) return fromQuery.toLowerCase();
    const fromBody = root.document?.body?.dataset?.eventId;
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
    const cfg = root.HOLOVIEWER_CONFIG || {};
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
      const endIso = String(eventConfig.main_end_at || '');
      if (/^20\d\d-\d\d/.test(endIso)) {
        targetMonths.add(endIso.slice(0, 7));
      }
    }

    const buildAssetUrl = (base, relPath) => {
      const p = String(relPath || '');
      if (/^https?:\/\//i.test(p)) return p;
      return String(base || '').replace(/\/+$/, '') + '/' + p.replace(/^\/+/, '');
    };
    const toFetch = months.filter(row => targetMonths.has(row.month) && row.path).slice(-3);
    const monthPayloads = await Promise.all(toFetch.map(row => fetchJsonSafe(buildAssetUrl(ytBase, row.path))));
    for (const payload of monthPayloads) {
      for (const v of Array.isArray(payload?.videos) ? payload.videos : []) {
        addStream(v);
      }
    }

    return [...byId.values()];
  }

  function makeActionControl(videoIds, label, disabledReason, isArchive, extraOptions = {}) {
    const uniqueIds = core.uniqueValidIds(videoIds);
    if (!uniqueIds.length) {
      const btn = el('button', 'event-action-btn is-disabled', disabledReason);
      btn.type = 'button';
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
      return btn;
    }
    if (uniqueIds.length === 1 && extraOptions.allowSingle === true) {
      const single = el('a', 'event-action-btn', extraOptions.singleLabel || label);
      single.href = '/viewer/?stream=' + encodeURIComponent(uniqueIds[0]);
      return single;
    }
    const url = core.buildMultiViewerUrl(uniqueIds, {
      archive: isArchive,
      layout: extraOptions.layout,
      primary: extraOptions.primary,
      audio: extraOptions.audio
    });
    if (!url) {
      const btn = el('button', 'event-action-btn is-disabled', disabledReason);
      btn.type = 'button';
      btn.disabled = true;
      btn.setAttribute('aria-disabled', 'true');
      return btn;
    }
    const link = el('a', 'event-action-btn', label + '（' + uniqueIds.length + ' 視角）');
    link.href = url;
    return link;
  }

  function renderMemberChips(channelIds, memberMap) {
    const wrap = el('div', 'event-member-list');
    if (!Array.isArray(channelIds) || !channelIds.length) {
      wrap.append(el('p', 'event-empty-hint', '陣容以官方發表為準，待核對官方發表後更新。'));
      return wrap;
    }
    for (const cid of channelIds) {
      const m = memberMap.get(cid);
      const label = m ? m.name_zh : (cid === 'UCJFZiqLMntJufDCHc6bQixg' ? 'hololive 公式主台' : cid === 'UCozx5csNhCx1wsVq3SZVkBQ' ? 'hololive 公式サブ / AR' : cid);
      wrap.append(el('span', 'event-member-chip', label));
    }
    return wrap;
  }

  function lifecycleBadgeClass(state) {
    if (state === 'live') return 'event-badge event-badge-live';
    if (state === 'ended') return 'event-badge event-badge-ended';
    return 'event-badge event-badge-waiting';
  }

  function renderStreamCard(stream, memberMap, badgeText, options = {}) {
    const card = el('article', 'event-stream-card');
    const metaRow = el('div', 'event-stream-meta');
    if (options.roleBadge) {
      metaRow.append(el('span', 'event-badge event-badge-official', options.roleBadge));
    }
    if (badgeText) {
      const badgeCls = options.badgeClass || 'event-badge event-badge-practice';
      metaRow.append(el('span', badgeCls, badgeText));
    }
    const member = memberMap.get(stream.channel_id);
    const name = member?.name_zh || stream.channel_name || stream.channel_id || '未知頻道';
    metaRow.append(el('span', 'event-stream-channel', name));
    const when = stream.actual_start || stream.scheduled_start || stream.start_at || stream.published_at;
    if (when) {
      metaRow.append(el('span', 'event-stream-time', core.formatTaipeiTime(when, false)));
    }
    const title = el('h4', 'event-stream-title', stream.title || stream.video_id);
    const actions = el('div', 'event-stream-actions');
    const link = el('a', 'event-stream-link', options.singleLabel || '開啟觀看');
    link.href = '/viewer/?stream=' + encodeURIComponent(stream.video_id);
    actions.append(link);

    const mainVid = options.comboMainVideoId;
    if (core.validVideoId(mainVid) && stream.video_id !== mainVid) {
      const combo = el('a', 'event-action-btn', options.comboLabel || '官方主台＋此視角（2 視角）');
      combo.href = core.buildMultiViewerUrl([mainVid, stream.video_id], {
        layout: 'equal',
        primary: 0,
        audio: 0,
        archive: options.isArchive === true
      });
      actions.append(combo);
      card.dataset.comboEnhanced = '1';
    } else if (options.suppressComboEnhancer === true) {
      card.dataset.comboEnhanced = '1';
    }

    card.append(metaRow, title, actions);
    return card;
  }

  function renderOfficialSources(eventConfig) {
    const sourcesEl = $('eventOfficialSources');
    if (!sourcesEl) return;
    sourcesEl.replaceChildren();
    const sources = Array.isArray(eventConfig.official_sources) ? eventConfig.official_sources : [];
    for (let i = 0; i < sources.length; i++) {
      const entry = sources[i];
      const href = typeof entry === 'string' ? entry : entry?.url;
      if (!href) continue;
      const defaultLabel = sources.length === 1 ? '官方發表影片' : '官方來源 ' + (i + 1);
      const label = (typeof entry === 'object' && entry?.label) ? entry.label : defaultLabel;
      const a = el('a', 'event-source-link', label);
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      sourcesEl.append(a);
    }
  }

  function renderCountdownPage(eventConfig, allStreams, memberMap, nowMs = Date.now()) {
    const collected = core.collectCountdownStreams(allStreams, eventConfig);
    const { officialStreams, memberStreams, allEventStreams } = collected;
    const phase = core.resolveEventPhase(eventConfig, allEventStreams, nowMs);
    const isArchive = phase === 'archive';
    const mainVid = eventConfig.official_main_video_id || officialStreams[0]?.video_id || '';

    if (root.document) {
      root.document.title = (eventConfig.title || '跨年活動專區') + '｜HoloDocchi';
    }
    const titleEl = $('eventTitle');
    if (titleEl) titleEl.textContent = eventConfig.title || '跨年活動專區';
    const subEl = $('eventSubtitle');
    if (subEl) subEl.textContent = eventConfig.subtitle || '';
    const dateEl = $('eventDateDisplay');
    if (dateEl) dateEl.textContent = '開播時間：' + core.formatTaipeiTime(eventConfig.main_start_at, true);

    renderOfficialSources(eventConfig);

    const verifyBanner = $('eventVerifyNotice');
    if (verifyBanner) {
      verifyBanner.replaceChildren();
      verifyBanner.className = 'event-notice event-notice-verified';
      const verifiedDate = eventConfig.verified_at || '2026-12-30';
      verifyBanner.append(
        el('strong', null, '官方節目表已核對（' + verifiedDate + '）'),
        el('p', null, '所有節目時刻已由日本時間（JST）換算為台北時間（Asia/Taipei），官方節目表與成員個人同時視聽清單分開呈現，最終時刻與出演內容以 Hololive 官方公告為準。')
      );
    }

    const phaseBanner = $('eventPhaseBanner');
    if (phaseBanner) {
      phaseBanner.replaceChildren();
      phaseBanner.className = 'event-phase-banner is-' + phase;
      const totalViews = allEventStreams.length;
      const liveViews = allEventStreams.filter(s => core.resolveStreamLifecycle(s, phase).state === 'live').length;
      if (phase === 'pre') {
        phaseBanner.append(
          el('span', 'event-phase-tag', '開播前倒數・同時視聽自動追蹤中'),
          el('p', null, '官方跨年特番預計於 ' + core.formatTaipeiTime(eventConfig.main_start_at, true) + ' 開播。目前已彙整 ' + officialStreams.length + ' 個官方轉播台與 ' + memberStreams.length + ' 個成員跨年同時視聽待機室，開播時刻到達後將自動切換為直播進行中狀態。')
        );
      } else if (phase === 'live') {
        phaseBanner.append(
          el('span', 'event-phase-tag', '跨年特番直播進行中'),
          el('p', null, '開播時刻：' + core.formatTaipeiTime(eventConfig.main_start_at, true) + ' · 目前共彙整 ' + totalViews + ' 個跨年視角（' + liveViews + ' 台直播中）。進入多視角將自動保留你原本的音控台設定。')
        );
      } else {
        phaseBanner.append(
          el('span', 'event-phase-tag', '跨年特番已結束・回顧補檔模式'),
          el('p', null, '2026▷2027 跨年特番已結束，以下自動切換為官方主台與成員跨年同時視聽回顧存檔清單。')
        );
      }
    }

    const practiceHeading = $('eventPracticeHeading');
    if (practiceHeading) {
      practiceHeading.textContent = isArchive
        ? '官方跨年轉播台與成員同時視聽回顧存檔'
        : '官方跨年轉播台與成員同時視聽清單';
    }

    const practiceContainer = $('eventPracticeGroups');
    if (practiceContainer) {
      practiceContainer.replaceChildren();

      // 1. Official Broadcast Streams (Official Main + Official AR Watchalong)
      if (officialStreams.length) {
        const offSection = el('div', 'event-practice-group event-official-group');
        const offHead = el('div', 'event-practice-group-head');
        const offIds = officialStreams.map(s => s.video_id);
        offHead.append(
          el('h3', null, '官方跨年主台 ＆ AR 攝影棚見守台（' + officialStreams.length + '）'),
          makeActionControl(
            offIds,
            isArchive ? '開啟官方雙視角補檔' : '一鍵開官方主台＋AR 見守台',
            '目前無可開官方視角',
            isArchive,
            { layout: 'equal', primary: 0, audio: 0, allowSingle: true, singleLabel: '前往官方主台觀看' }
          )
        );
        const offGrid = el('div', 'event-stream-grid');
        for (const s of officialStreams) {
          const lc = core.resolveStreamLifecycle(s, phase);
          offGrid.append(
            renderStreamCard(s, memberMap, lc.label, {
              roleBadge: s.official_badge || '官方直播',
              badgeClass: lifecycleBadgeClass(lc.state),
              singleLabel: isArchive ? '開啟回顧存檔' : '單開此官方台',
              comboMainVideoId: mainVid,
              comboLabel: isArchive ? '官方主台＋AR 見守補檔（2 視角）' : '官方主台＋AR 見守（2 視角）',
              isArchive,
              suppressComboEnhancer: true
            })
          );
        }
        offSection.append(offHead, offGrid);
        practiceContainer.append(offSection);
      }

      // 2. Member Watchalong / Countdown Streams (Chronologically sorted, never force-bucketed into segments)
      const memSection = el('div', 'event-practice-group event-member-watchalong-group');
      const memHead = el('div', 'event-practice-group-head');
      const mainPlusMembers = core.uniqueValidIds([mainVid, ...memberStreams.map(s => s.video_id)]);
      memHead.append(
        el('h3', null, '成員跨年同時視聽／倒數台（依開播時間排序 · ' + memberStreams.length + ' 台）'),
        memberStreams.length
          ? makeActionControl(
              mainPlusMembers,
              isArchive ? '官方主台＋全部成員同時視聽補檔' : '一鍵開官方主台＋全部成員視角',
              '目前無成員同時視聽',
              isArchive,
              { layout: 'equal', primary: 0, audio: 0 }
            )
          : makeActionControl([], '', '目前無成員同時視聽', isArchive)
      );
      memSection.append(memHead);

      if (!memberStreams.length) {
        memSection.append(
          el('p', 'event-empty-box', '目前尚未偵測到成員個人跨年同時視聽或倒數待機室；新待機室建立後將自動依實際開播時間排序列入。')
        );
      } else {
        const memGrid = el('div', 'event-stream-grid');
        for (const s of memberStreams) {
          const lc = core.resolveStreamLifecycle(s, phase);
          memGrid.append(
            renderStreamCard(s, memberMap, lc.label, {
              badgeClass: lifecycleBadgeClass(lc.state),
              singleLabel: isArchive ? '開啟成員存檔' : '單開成員視角',
              comboMainVideoId: mainVid,
              comboLabel: isArchive ? '官方主台＋此成員補檔（2 視角）' : '官方主台＋此成員多視角',
              isArchive,
              suppressComboEnhancer: true
            })
          );
        }
        memSection.append(memGrid);
      }
      practiceContainer.append(memSection);
    }

    // 3. Official Program Schedule (Kept strictly separate from member watchalongs)
    const segmentsHeading = $('eventSegmentsHeading');
    if (segmentsHeading) {
      segmentsHeading.textContent = isArchive
        ? '12/31 台北時間官方節目表（回顧補檔）'
        : '12/31 台北時間官方節目表';
    }
    const segmentsContainer = $('eventSegmentsGrid');
    if (segmentsContainer) {
      segmentsContainer.replaceChildren();
      const segments = [...(Array.isArray(eventConfig.segments) ? eventConfig.segments : [])]
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
      for (const seg of segments) {
        const card = el('article', 'event-card event-segment-card');
        const head = el('div', 'event-card-head');
        const displayName = seg.name ? ('#' + seg.order + ' ' + seg.name) : ('節目段落 ' + seg.order);
        head.append(el('h3', null, displayName));
        const segOfficialIds = Array.isArray(seg.official_video_ids) && seg.official_video_ids.length
          ? seg.official_video_ids
          : (mainVid ? [mainVid] : []);
        head.append(
          makeActionControl(
            segOfficialIds,
            isArchive ? '開啟官方轉播補檔' : '開啟官方轉播多視角',
            '待官方開播',
            isArchive,
            {
              layout: 'equal',
              primary: 0,
              audio: 0,
              allowSingle: true,
              singleLabel: isArchive ? '前往官方主台補檔' : '前往官方主台觀看'
            }
          )
        );
        card.append(head, renderMemberChips(seg.channel_ids, memberMap));
        segmentsContainer.append(card);
      }
    }

    // 4. Official & Featured Cast Roster Groups (No "隊" suffix, matched strictly within countdown event streams)
    const teamsHeading = $('eventTeamsHeading');
    if (teamsHeading) {
      teamsHeading.textContent = '官方頻道與特番出演成員名單';
    }
    const teamsContainer = $('eventTeamsGrid');
    if (teamsContainer) {
      teamsContainer.replaceChildren();
      const teams = Array.isArray(eventConfig.teams) ? eventConfig.teams : [];
      for (const team of teams) {
        const card = el('article', 'event-card event-team-card team-' + (team.team_id || 'default'));
        const head = el('div', 'event-card-head');
        head.append(el('h3', null, team.name));
        const matched = core.matchStreamsForChannels(allEventStreams, team.channel_ids);
        const ids = team.team_id === 'official'
          ? matched.map(s => s.video_id)
          : (matched.length ? core.uniqueValidIds([mainVid, ...matched.map(s => s.video_id)]) : []);
        if (ids.length) {
          head.append(
            makeActionControl(
              ids,
              isArchive ? '開啟回顧多視角' : '開啟官方主台＋群組視角',
              '目前無個人開台',
              isArchive,
              {
                layout: 'equal',
                primary: 0,
                audio: 0,
                allowSingle: true,
                singleLabel: isArchive ? '前往官方主台補檔' : '前往官方主台觀看'
              }
            )
          );
        } else if (core.validVideoId(mainVid)) {
          const mainLink = el('a', 'event-source-link', isArchive ? '於官方主台出演（查看存檔）' : '於官方主台出演');
          mainLink.href = '/viewer/?stream=' + encodeURIComponent(mainVid);
          head.append(mainLink);
        }
        card.append(head, renderMemberChips(team.channel_ids, memberMap));
        teamsContainer.append(card);
      }
    }

    return phase;
  }

  function renderPage(eventConfig, allStreams, memberMap, nowMs = Date.now()) {
    if (core.isCountdownEvent(eventConfig)) {
      return renderCountdownPage(eventConfig, allStreams, memberMap, nowMs);
    }

    const mainStreams = allStreams.filter(s => core.isMainEventStream(s, eventConfig));
    const phase = core.resolveEventPhase(eventConfig, mainStreams, nowMs);
    const isArchive = phase === 'archive';

    if (root.document) {
      root.document.title = (eventConfig.title || '活動頁') + '｜HoloDocchi';
    }
    const titleEl = $('eventTitle');
    if (titleEl) titleEl.textContent = eventConfig.title || '活動專區';
    const subEl = $('eventSubtitle');
    if (subEl) subEl.textContent = eventConfig.subtitle || '';
    const dateEl = $('eventDateDisplay');
    if (dateEl) dateEl.textContent = '本番時間：' + core.formatTaipeiTime(eventConfig.main_start_at, true);

    renderOfficialSources(eventConfig);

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

    return phase;
  }

  function computeCurrentPhase(state, nowMs = Date.now()) {
    if (!state?.eventConfig) return null;
    if (core.isCountdownEvent(state.eventConfig)) {
      const { allEventStreams } = core.collectCountdownStreams(state.streams, state.eventConfig);
      return core.resolveEventPhase(state.eventConfig, allEventStreams, nowMs);
    }
    const mainStreams = state.streams.filter(s => core.isMainEventStream(s, state.eventConfig));
    return core.resolveEventPhase(state.eventConfig, mainStreams, nowMs);
  }

  function checkPhaseTransition(nowMs = Date.now()) {
    if (!runtimeState?.eventConfig) return false;
    const nextPhase = computeCurrentPhase(runtimeState, nowMs);
    if (nextPhase && nextPhase !== runtimeState.lastPhase) {
      runtimeState.lastPhase = renderPage(
        runtimeState.eventConfig,
        runtimeState.streams,
        runtimeState.memberMap,
        nowMs
      );
      return true;
    }
    return false;
  }

  function setRuntimeState(eventConfig, streams, memberMap, nowMs = Date.now()) {
    const renderedPhase = renderPage(eventConfig, streams, memberMap, nowMs);
    runtimeState = {
      eventConfig,
      streams: Array.isArray(streams) ? streams : [],
      memberMap: memberMap instanceof Map ? memberMap : new Map(),
      lastPhase: renderedPhase
    };
    return renderedPhase;
  }

  function startPhaseWatcher() {
    if (phaseTimerId || typeof root.setInterval !== 'function') return;
    phaseTimerId = root.setInterval(() => {
      checkPhaseTransition(Date.now());
    }, PHASE_TICK_MS);
    root.document?.addEventListener?.('visibilitychange', () => {
      if (root.document.visibilityState === 'visible') {
        checkPhaseTransition(Date.now());
      }
    });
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
    setRuntimeState(eventConfig, streams, memberMap, Date.now());
    startPhaseWatcher();
  }

  root.HoloEventHub = Object.freeze({
    renderPage,
    setRuntimeState,
    checkPhaseTransition,
    boot
  });

  if (root.document) {
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', () => { void boot(); });
    } else if ($('eventTitle') || $('eventPracticeGroups')) {
      void boot();
    }
  }
})(globalThis);
