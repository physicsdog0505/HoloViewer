(() => {
  'use strict';

  const VIDEO_ID_RE = /^[\w-]{11}$/;

  function extractVideoIdFromHref(href) {
    if (!href) return null;
    try {
      const url = new URL(href, window.location.origin);
      const id = url.searchParams.get('stream');
      return id && VIDEO_ID_RE.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  function enhanceWatchalongCards() {
    const mainVid = document.body?.dataset?.mainVideoId || '';
    if (!VIDEO_ID_RE.test(mainVid)) return;

    const container = document.getElementById('eventPracticeGroups');
    if (!container) return;

    const cards = container.querySelectorAll('.event-stream-card');
    for (const card of cards) {
      if (card.dataset.comboEnhanced === '1') continue;
      const singleLink = card.querySelector('a.event-stream-link');
      const memberVid = extractVideoIdFromHref(singleLink?.getAttribute('href'));
      if (!memberVid || memberVid === mainVid) {
        card.dataset.comboEnhanced = '1';
        continue;
      }

      const comboLink = document.createElement('a');
      comboLink.className = 'event-action-btn';
      comboLink.href = '/viewer/?streams=' + encodeURIComponent(mainVid + ',' + memberVid) + '&mode=multi';
      comboLink.textContent = '官方主台＋此成員多視角';
      card.append(comboLink);
      card.dataset.comboEnhanced = '1';
    }
  }

  function boot() {
    const container = document.getElementById('eventPracticeGroups');
    if (!container) return;
    enhanceWatchalongCards();
    const observer = new MutationObserver(() => enhanceWatchalongCards());
    observer.observe(container, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
