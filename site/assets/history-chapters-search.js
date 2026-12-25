'use strict';
(function () {
  const CFG = (typeof window !== 'undefined' && window.HOLOVIEWER_CONFIG) || {};
  const SUB_BASE = String(
    (CFG.vodSubtitleAvailability && CFG.vodSubtitleAvailability.base) ||
    CFG.vodSubtitleStaticBase ||
    'https://holoviewer-vod-subtitles-static-assets.singlebagel.workers.dev'
  ).replace(/\/$/, '');
  const INDEX_PATH = String(
    (CFG.vodSubtitleAvailability && CFG.vodSubtitleAvailability.chaptersSearchIndexPath) ||
    '/data/chapters/search-index.v1.json'
  );
  const INDEX_URL = SUB_BASE + INDEX_PATH;
  const MEMBER_ALIASES_URL = '/data/search/member-aliases.v1.json';
  const CONTENT_ALIASES_URL = '/assets/search/history-content-aliases.v1.json';
  const PAGE_SIZE = 60;

  const FALLBACK_CHANNELS = {
    'UC9LSiN9hXI55svYEBrrK-tw': '響咲リオナ',
    'UCuI_opAVX6qbxZY-a-AxFuQ': '虎金妃笑虎',
    'UCjk2nKmHzgH5Xy-C5qYRd5A': '水宮枢',
    'UCKMWFR6lAstLa7Vbf5dH7ig': '輪堂千速',
    'UCGzTVXqMQHa4AgJVJIVvtDQ': '綺々羅々ヴィヴィ',
    'UC8eitCE9Z6EwUCs-VUi1blg': 'Achichi Mela',
    'UCROQtXcp2loQEmvpe5rhJzQ': 'Sorashina Sopia',
    'UCy9mgxB8pn2C4aNK_MPthDQ': 'Suzuna Tsuzuri',
    'UCSjQDxud2HkAO2DVD3lwxmw': '百灯キョーコ'
  };

  const EXTRA_ALIASES = [
    ['百鬼あやめ', '百鬼', '百鬼綾目', '百鬼绫目', '綾目', '绫目', '大小姐', '阿鬼', '阿雅咩', '阿亞咩', '阿亞美', '阿亚美', 'あやめ', 'ayame', 'ojou', 'お嬢'],
    ['猫又おかゆ', '貓又小粥', '小粥', '貓又', 'おかゆ', 'okayu', '阿粥'],
    ['戌神ころね', '戌神沁音', '沁音', '狗狗', 'ころね', 'korone'],
    ['大空スバル', '大空昴', '大空', '昴', '486', '鴨子', '鴨鴨', 'スバル', 'subaru'],
    ['兎田ぺこら', '兔田佩克拉', '佩克拉', '兔田', '兔子', 'ぺこら', 'pekora'],
    ['白上フブキ', '白上吹雪', '吹雪', '白上', '好狐', '狐狸', 'フブキ', 'fubuki'],
    ['大神ミオ', '大神澪', '大神', '澪', 'mio', 'ミオ', '澪媽'],
    ['水宮枢', '水宮樞', '水宮', '枢', '樞', 'すう', 'su']
  ];

  let activeTab = 'streams'; // 'streams' | 'chapters'
  let userPinnedTab = false;
  let submittedQuery = '';
  let loadPromise = null;
  let chaptersIndex = null;
  let videoTagsById = new Map();
  let aliasGroups = [];
  let currentMatches = [];
  let currentHighlightTerms = [];
  let currentFuzzy = false;
  let renderedCount = 0;

  function normText(s) {
    return String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function deriveMemberNameParts(aliasList) {
    const out = new Set(aliasList);
    for (const val of aliasList) {
      if (/^[\u4e00-\u9fff]{3}$/.test(val)) {
        out.add(val.slice(0, 2));
        if (/^[櫻桜湊星兔兎]/.test(val)) out.add(val.slice(1, 3));
      }
      if (/^[\u4e00-\u9fff]{4}$/.test(val)) {
        out.add(val.slice(0, 2));
        out.add(val.slice(2, 4));
      }
      if (/^[\u4e00-\u9fff]{5}$/.test(val)) {
        out.add(val.slice(0, 2));
        out.add(val.slice(2, 5));
      }
      const jk = /^([\u4e00-\u9fff]{1,3})([\u3040-\u30ffー]{2,})$/.exec(val);
      if (jk) {
        if (jk[1].length >= 2) out.add(jk[1]);
        out.add(jk[2]);
      }
      if (/^[a-z]+\s+[a-z]+$/.test(val)) {
        const parts = val.split(/\s+/);
        if (parts[0].length >= 3) out.add(parts[0]);
        if (parts[1].length >= 3) out.add(parts[1]);
      }
    }
    return [...out];
  }

  function buildAliasGroups(memData, contentData) {
    const merged = EXTRA_ALIASES.map(g => g.map(normText).filter(Boolean));
    for (const m of Array.isArray(memData && memData.members) ? memData.members : []) {
      const raw = [
        m.canonical_name,
        ...(Array.isArray(m.aliases) ? m.aliases.filter(a => a && a.enabled !== false).map(a => a.value) : [])
      ].map(normText).filter(v => v.length >= 2);
      const vals = deriveMemberNameParts(raw);
      if (vals.length > 1) merged.push(vals);
    }
    for (const g of Array.isArray(contentData && contentData.groups) ? contentData.groups : []) {
      const vals = (Array.isArray(g) ? g : []).map(normText).filter(Boolean);
      if (vals.length > 1) merged.push([...new Set(vals)]);
    }
    return merged;
  }

  function expandTokenGroups(query, groups) {
    const rawTokens = normText(query).split(/\s+/).filter(Boolean);
    if (!rawTokens.length) return [];
    const stripSuffix = t => t.replace(/(?:醬|酱|桑|前輩|前辈|先輩|ちゃん|さん|っち|たん|老師|老师)$/, '');
    return rawTokens.map(tok => {
      const base = stripSuffix(tok) || tok;
      const set = new Set([tok, base]);
      for (const grp of groups) {
        if (grp.includes(tok) || grp.includes(base)) {
          for (const a of grp) set.add(a);
        }
      }
      return [...set].sort((a, b) => b.length - a.length);
    });
  }

  function makeBigrams(text) {
    const clean = normText(text).replace(/\s+/g, '');
    if (clean.length < 2) return clean ? [clean] : [];
    const out = new Set();
    for (let i = 0; i < clean.length - 1; i++) out.add(clean.slice(i, i + 2));
    return [...out];
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = n => String(n).padStart(2, '0');
    return h > 0 ? h + ':' + pad(m) + ':' + pad(r) : pad(m) + ':' + pad(r);
  }

  function buildViewerHref(videoId, day, startSec) {
    const params = new URLSearchParams();
    params.set('stream', videoId);
    params.set('ptt', 'video');
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) params.set('day', day);
    if (startSec > 0) params.set('t', String(Math.floor(startSec)));
    return '/viewer/?' + params.toString();
  }

  function appendHighlighted(el, text, terms) {
    const str = String(text || '');
    if (!terms || !terms.length) {
      el.textContent = str;
      return;
    }
    const lower = str.toLowerCase();
    const sorted = terms.filter(t => t && t.length >= 1).sort((a, b) => b.length - a.length).slice(0, 24);
    const ranges = [];
    for (const term of sorted) {
      let pos = 0;
      while (pos < lower.length) {
        const idx = lower.indexOf(term, pos);
        if (idx === -1) break;
        ranges.push([idx, idx + term.length]);
        pos = idx + term.length;
      }
    }
    if (!ranges.length) {
      el.textContent = str;
      return;
    }
    ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged = [];
    for (const r of ranges) {
      if (!merged.length || r[0] > merged[merged.length - 1][1]) {
        merged.push([r[0], r[1]]);
      } else if (r[1] > merged[merged.length - 1][1]) {
        merged[merged.length - 1][1] = r[1];
      }
    }
    let cursor = 0;
    for (const [start, end] of merged) {
      if (start > cursor) el.appendChild(document.createTextNode(str.slice(cursor, start)));
      const mark = document.createElement('mark');
      mark.className = 'history-chapter-mark';
      mark.textContent = str.slice(start, end);
      el.appendChild(mark);
      cursor = end;
    }
    if (cursor < str.length) el.appendChild(document.createTextNode(str.slice(cursor)));
  }

  function searchChapters(indexList, query, groups) {
    if (!Array.isArray(indexList)) return { items: [], fuzzy: false, highlightTerms: [] };
    const tokenGroups = expandTokenGroups(query, groups);
    if (!tokenGroups.length) return { items: [], fuzzy: false, highlightTerms: [] };

    const highlightTerms = [...new Set(tokenGroups.flat())].filter(t => t.length >= 1);
    const hits = [];
    for (const vid of indexList) {
      let hostBonus = 0;
      if (vid.normChannel) {
        for (const aliases of tokenGroups) {
          if (aliases.some(a => vid.normChannel.includes(a))) {
            hostBonus = 1;
            break;
          }
        }
      }
      for (const ch of vid.ch) {
        let allMatched = true;
        let score = 0;
        for (const aliases of tokenGroups) {
          let tokBest = 0;
          for (const a of aliases) {
            if (ch.normTitle.includes(a)) { tokBest = Math.max(tokBest, 4); break; }
            if (ch.normSummary.includes(a)) { tokBest = Math.max(tokBest, 3); }
            else if (vid.normTags && vid.normTags.includes(a)) { tokBest = Math.max(tokBest, 3); }
            else if (vid.normVideo.includes(a)) { tokBest = Math.max(tokBest, 2); }
          }
          if (tokBest === 0) {
            allMatched = false;
            break;
          }
          score += tokBest;
        }
        if (allMatched) {
          hits.push({ vid, ch, hostBonus, score });
        }
      }
    }
    if (hits.length) {
      hits.sort((a, b) =>
        b.hostBonus - a.hostBonus ||
        (b.vid.d || '').localeCompare(a.vid.d || '') ||
        b.score - a.score ||
        a.ch.s - b.ch.s
      );
      return { items: hits, fuzzy: false, highlightTerms };
    }

    const qBigrams = new Set();
    for (const aliases of tokenGroups) {
      for (const a of aliases.slice(0, 3)) {
        for (const bg of makeBigrams(a)) qBigrams.add(bg);
      }
    }
    if (!qBigrams.size) return { items: [], fuzzy: false, highlightTerms };
    const fuzzyHits = [];
    for (const vid of indexList) {
      for (const ch of vid.ch) {
        const text = ch.normTitle + ch.normSummary + (vid.normTags || '');
        let overlap = 0;
        for (const bg of qBigrams) {
          if (text.includes(bg)) overlap++;
        }
        const ratio = overlap / qBigrams.size;
        if (overlap >= 2 && ratio >= 0.25) {
          fuzzyHits.push({ vid, ch, score: ratio * 10 + overlap });
        }
      }
    }
    fuzzyHits.sort((a, b) => b.score - a.score || (b.vid.d || '').localeCompare(a.vid.d || ''));
    return { items: fuzzyHits.slice(0, 30), fuzzy: fuzzyHits.length > 0, highlightTerms };
  }

  function ensureLoaded() {
    if (loadPromise) return loadPromise;
    loadPromise = Promise.allSettled([
      fetch(INDEX_URL).then(r => (r.ok ? r.json() : null)),
      fetch(MEMBER_ALIASES_URL).then(r => (r.ok ? r.json() : null)),
      fetch(CONTENT_ALIASES_URL).then(r => (r.ok ? r.json() : null))
    ]).then(([idxRes, memRes, contentRes]) => {
      const idxData = idxRes.status === 'fulfilled' ? idxRes.value : null;
      const memData = memRes.status === 'fulfilled' ? memRes.value : null;
      const contentData = contentRes.status === 'fulfilled' ? contentRes.value : null;
      aliasGroups = buildAliasGroups(memData, contentData);
      if (!idxData || !Array.isArray(idxData.videos)) {
        chaptersIndex = [];
        return false;
      }
      const channelNameById = Object.assign({}, FALLBACK_CHANNELS);
      for (const m of Array.isArray(memData && memData.members) ? memData.members : []) {
        const cid = String(m && m.channel_id || '').trim();
        const cname = String(m && m.canonical_name || '').trim();
        if (cid && cname) channelNameById[cid] = cname;
      }
      videoTagsById = new Map();
      chaptersIndex = idxData.videos.map(v => {
        const cid = String(v.cid || '');
        const c = String(v.c || channelNameById[cid] || '');
        const tags = Array.isArray(v.tags) ? v.tags.map(x => String(x || '').trim()).filter(Boolean) : [];
        const vid = String(v.v || '');
        if (vid && tags.length) videoTagsById.set(vid, tags.join(' '));
        return {
          v: vid,
          d: String(v.d || ''),
          cid,
          c,
          t: String(v.t || ''),
          tags,
          normChannel: normText(c),
          normTags: normText(tags.join(' ')),
          normVideo: normText(c + ' ' + (v.t || '') + ' ' + (v.d || '')),
          ch: (Array.isArray(v.ch) ? v.ch : []).map(row => ({
            s: Number(row[0]) || 0,
            title: String(row[1] || ''),
            summary: String(row[2] || ''),
            normTitle: normText(row[1] || ''),
            normSummary: normText(row[2] || '')
          }))
        };
      });
      return true;
    }).catch(() => {
      chaptersIndex = [];
      return false;
    });
    return loadPromise;
  }

  function renderCard(item, highlightTerms) {
    const a = document.createElement('a');
    a.className = 'history-chapter-card';
    a.href = buildViewerHref(item.vid.v, item.vid.d, item.ch.s);

    const meta = document.createElement('div');
    meta.className = 'history-chapter-meta';

    const timePill = document.createElement('span');
    timePill.className = 'history-chapter-time';
    timePill.textContent = formatTime(item.ch.s);
    meta.appendChild(timePill);

    if (item.vid.c) {
      const chName = document.createElement('span');
      chName.className = 'history-chapter-channel';
      appendHighlighted(chName, item.vid.c, highlightTerms);
      meta.appendChild(chName);
    }

    if (item.vid.d) {
      const dateEl = document.createElement('span');
      dateEl.className = 'history-chapter-date';
      dateEl.textContent = item.vid.d;
      meta.appendChild(dateEl);
    }
    a.appendChild(meta);

    const titleEl = document.createElement('div');
    titleEl.className = 'history-chapter-title';
    appendHighlighted(titleEl, item.ch.title, highlightTerms);
    a.appendChild(titleEl);

    if (item.ch.summary) {
      const sumEl = document.createElement('div');
      sumEl.className = 'history-chapter-summary';
      appendHighlighted(sumEl, item.ch.summary, highlightTerms);
      a.appendChild(sumEl);
    }

    if (item.vid.t) {
      const streamEl = document.createElement('div');
      streamEl.className = 'history-chapter-stream';
      appendHighlighted(streamEl, item.vid.t, highlightTerms);
      a.appendChild(streamEl);
    }

    return a;
  }

  function renderChapterResults(container, query) {
    container.replaceChildren();
    if (chaptersIndex === null) {
      const loading = document.createElement('p');
      loading.className = 'history-chapter-status';
      loading.textContent = '載入中文章節索引中…';
      container.appendChild(loading);
      return;
    }

    const q = String(query || '').trim();
    renderedCount = 0;

    const status = document.createElement('div');
    status.className = 'history-chapter-status';
    if (!currentMatches.length) {
      status.textContent = '找不到符合「' + q + '」的中文章節，試試其他關鍵字或成員名稱。';
    } else if (currentFuzzy) {
      status.textContent = '沒有完全符合的章節，以下為「' + q + '」的相近話題（' + currentMatches.length + ' 筆）：';
    } else {
      status.textContent = '找到 ' + currentMatches.length + ' 個符合「' + q + '」的章節 · 點擊直接跳到該時間點';
    }
    container.appendChild(status);

    if (!currentMatches.length) return;

    const grid = document.createElement('div');
    grid.className = 'history-chapter-grid';
    container.appendChild(grid);

    const moreWrap = document.createElement('div');
    moreWrap.className = 'history-chapter-more-wrap';
    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'subtle-action history-chapter-more';

    function appendBatch() {
      const frag = document.createDocumentFragment();
      const end = Math.min(currentMatches.length, renderedCount + PAGE_SIZE);
      for (let i = renderedCount; i < end; i++) {
        frag.appendChild(renderCard(currentMatches[i], currentHighlightTerms));
      }
      grid.appendChild(frag);
      renderedCount = end;
      if (renderedCount < currentMatches.length) {
        moreBtn.textContent = '顯示更多（剩餘 ' + (currentMatches.length - renderedCount) + ' 筆）';
        if (!moreWrap.parentNode) container.appendChild(moreWrap);
      } else if (moreWrap.parentNode) {
        moreWrap.remove();
      }
    }

    moreBtn.addEventListener('click', appendBatch);
    moreWrap.appendChild(moreBtn);
    appendBatch();
  }

  function init() {
    const searchInput = document.getElementById('historySearch');
    const tabsWrap = document.getElementById('historySearchTabs');
    const tabStreams = document.getElementById('historyTabStreams');
    const tabChapters = document.getElementById('historyTabChapters');
    const streamsCountEl = document.getElementById('historyTabStreamsCount');
    const chaptersCountEl = document.getElementById('historyTabChaptersCount');
    const resultsEl = document.getElementById('historyChapterResults');
    const historyList = document.getElementById('history-list');
    const historyEmpty = document.getElementById('history-empty');
    const historyLoading = document.getElementById('history-loading');
    const historySummary = document.getElementById('history-search-summary');
    const listSection = historyList ? historyList.closest('section.section') : null;
    const pagination = document.getElementById('history-pagination');
    const channelFilters = document.getElementById('history-channel-filters');
    const statusRow = document.querySelector('#historyDynamic .history-status-row');

    if (!searchInput || !tabsWrap || !tabStreams || !tabChapters || !resultsEl) return;

    function applyTabVisibility() {
      const q = submittedQuery;
      const hasQuery = q.length > 0;
      tabsWrap.hidden = !hasQuery;
      const showChapters = hasQuery && activeTab === 'chapters';

      tabStreams.setAttribute('aria-selected', showChapters ? 'false' : 'true');
      tabChapters.setAttribute('aria-selected', showChapters ? 'true' : 'false');
      resultsEl.hidden = !showChapters;
      if (listSection) listSection.hidden = showChapters;
      if (pagination) pagination.hidden = showChapters;
      if (statusRow) statusRow.hidden = showChapters;
      if (channelFilters && showChapters) channelFilters.hidden = true;

      if (showChapters) {
        renderChapterResults(resultsEl, q);
      }
    }

    function readStreamCount() {
      const txt = historySummary ? String(historySummary.textContent || '') : '';
      const m = /(\d+)\s*筆/.exec(txt);
      if (m) return Number(m[1]);
      if (historyEmpty && !historyEmpty.hidden) return 0;
      return null;
    }

    function syncStreamTabAndAutoSwitch() {
      const inputQ = String(searchInput.value || '').trim();
      if (!inputQ) {
        if (submittedQuery || !tabsWrap.hidden || activeTab !== 'streams') {
          submittedQuery = '';
          runChapterSearch('');
        } else if (streamsCountEl) {
          streamsCountEl.textContent = '';
        }
        return;
      }
      if (!submittedQuery) return;
      const loading = historyLoading && !historyLoading.hidden;
      const count = readStreamCount();
      tabStreams.classList.toggle('is-loading', Boolean(loading));
      if (streamsCountEl) {
        if (loading) {
          streamsCountEl.textContent = count > 0 ? '(搜尋中 ' + count + '+)' : '(搜尋中…)';
        } else if (count === null) {
          streamsCountEl.textContent = '(搜尋中…)';
        } else if (count === 0) {
          streamsCountEl.textContent = '(0 · 無結果)';
        } else {
          streamsCountEl.textContent = '(' + count + ')';
        }
      }
      const emptyVisible = historyEmpty && !historyEmpty.hidden && (!historyList || historyList.children.length === 0);
      if (!userPinnedTab && !loading && emptyVisible && currentMatches.length > 0 && activeTab !== 'chapters') {
        activeTab = 'chapters';
        applyTabVisibility();
      }
    }

    function runChapterSearch(query) {
      const q = String(query || '').trim();
      submittedQuery = q;
      if (!q) {
        activeTab = 'streams';
        userPinnedTab = false;
        currentMatches = [];
        currentHighlightTerms = [];
        currentFuzzy = false;
        if (chaptersCountEl) chaptersCountEl.textContent = '';
        if (streamsCountEl) streamsCountEl.textContent = '';
        applyTabVisibility();
        return;
      }

      if (streamsCountEl) streamsCountEl.textContent = '(…)';

      if (chaptersIndex === null) {
        if (chaptersCountEl) chaptersCountEl.textContent = '(…)';
        applyTabVisibility();
        ensureLoaded().then(() => {
          if (submittedQuery === q) runChapterSearch(q);
        });
        return;
      }

      const res = searchChapters(chaptersIndex, q, aliasGroups);
      currentMatches = res.items;
      currentHighlightTerms = res.highlightTerms;
      currentFuzzy = res.fuzzy;
      if (chaptersCountEl) {
        chaptersCountEl.textContent = '(' + currentMatches.length + ')';
      }
      applyTabVisibility();
      syncStreamTabAndAutoSwitch();
    }

    tabStreams.addEventListener('click', () => {
      userPinnedTab = true;
      activeTab = 'streams';
      applyTabVisibility();
    });

    tabChapters.addEventListener('click', () => {
      userPinnedTab = true;
      activeTab = 'chapters';
      applyTabVisibility();
    });

    // Sync with app.js: app.js submits search on Enter (or mobile keyboard Search)
    // and resets search when the input is cleared.
    searchInput.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key !== 'Enter') return;
      userPinnedTab = false;
      activeTab = 'streams';
      runChapterSearch(searchInput.value);
    });

    searchInput.addEventListener('input', () => {
      if (!String(searchInput.value || '').trim()) {
        runChapterSearch('');
      }
    });

    window.addEventListener('popstate', () => {
      if (location.pathname !== '/history') return;
      const q = new URLSearchParams(location.search).get('q') || '';
      userPinnedTab = false;
      activeTab = 'streams';
      runChapterSearch(q);
    });

    // If page loaded directly with /history?q=...
    const initialQ = String(searchInput.value || '').trim();
    if (initialQ) {
      runChapterSearch(initialQ);
    }

    // Watch app.js updates to #history-list / #history-empty / #history-search-summary
    if (typeof MutationObserver !== 'undefined') {
      const mo = new MutationObserver(() => {
        syncStreamTabAndAutoSwitch();
      });
      if (historySummary) mo.observe(historySummary, { childList: true, characterData: true, subtree: true });
      if (historyEmpty) mo.observe(historyEmpty, { attributes: true, attributeFilter: ['hidden'] });
      if (historyLoading) mo.observe(historyLoading, { attributes: true, attributeFilter: ['hidden'] });
      if (historyList) mo.observe(historyList, { childList: true });
    }
  }

  function getVideoTagsText(videoId) {
    return videoTagsById.get(String(videoId || '')) || '';
  }

  if (typeof window !== 'undefined') {
    window.HoloHistoryChaptersSearch = {
      normText,
      deriveMemberNameParts,
      buildAliasGroups,
      expandTokenGroups,
      searchChapters,
      formatTime,
      buildViewerHref,
      ensureLoaded,
      getVideoTagsText
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})();
