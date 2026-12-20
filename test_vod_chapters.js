'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const chapters = require('./site/assets/vod-chapters.js');

const SAMPLE_PAYLOAD = {
  schema_version: 'holodocchi-vod-chapters-v1',
  video_id: 'CsxDayw8s4s',
  chapter_count: 3,
  overview: '整場直播精簡總覽，涵蓋開場閒聊、主線攻略與收尾感謝。',
  chapters: [
    {
      id: 0,
      start_cue_id: 0,
      end_cue_id: 184,
      start_ms: 1240,
      end_ms: 482310,
      title: '開場閒聊與今日目標',
      summary: '跟觀眾打招呼並分享今天的直播主題與近況。',
    },
    {
      id: 1,
      start_cue_id: 185,
      end_cue_id: 620,
      start_ms: 482310,
      end_ms: 3665000,
      title: '主線攻略與 Boss 戰',
      summary: '挑戰新關卡並成功通關。',
    },
    {
      id: 2,
      start_cue_id: 621,
      end_cue_id: 710,
      start_ms: 3665000,
      end_ms: 4120000,
      title: '結尾雜談與道別',
      summary: '預告下次直播時間並跟大家說晚安。',
    },
  ],
};

test('formatTimeMs formats MM:SS and H:MM:SS cleanly', () => {
  assert.equal(chapters.formatTimeMs(0), '00:00');
  assert.equal(chapters.formatTimeMs(1240), '00:01');
  assert.equal(chapters.formatTimeMs(482310), '08:02');
  assert.equal(chapters.formatTimeMs(3665000), '1:01:05');
});

test('parseIndex supports both array and map video indexes', () => {
  const fromArray = chapters.parseIndex({
    schema_version: 1,
    video_count: 2,
    videos: [
      { video_id: 'CsxDayw8s4s', chapter_count: 6 },
      { video_id: 'VzgiaEu59Uk', chapter_count: 4 },
    ],
  });
  assert.equal(fromArray.size, 2);
  assert.equal(fromArray.get('CsxDayw8s4s'), 6);
  assert.equal(fromArray.get('VzgiaEu59Uk'), 4);

  const fromMap = chapters.parseIndex({
    schema_version: 1,
    video_count: 1,
    videos: {
      CsxDayw8s4s: { chapter_count: 6 },
    },
  });
  assert.equal(fromMap.size, 1);
  assert.equal(fromMap.get('CsxDayw8s4s'), 6);

  assert.equal(chapters.parseIndex(null), null);
});

test('parseAsset validates schema, video_id, chapters, and sorts by start_ms', () => {
  const parsed = chapters.parseAsset(SAMPLE_PAYLOAD, { expectedVideoId: 'CsxDayw8s4s' });
  assert.ok(parsed);
  assert.equal(parsed.videoId, 'CsxDayw8s4s');
  assert.equal(parsed.chapterCount, 3);
  assert.equal(parsed.overview, SAMPLE_PAYLOAD.overview);
  assert.equal(parsed.chapters[0].title, '開場閒聊與今日目標');

  assert.equal(chapters.parseAsset(SAMPLE_PAYLOAD, { expectedVideoId: 'AAAAAAAAAAA' }), null);
  assert.equal(chapters.parseAsset({ schema_version: 'wrong', video_id: 'CsxDayw8s4s', chapters: [] }), null);
  assert.equal(chapters.parseAsset({ ...SAMPLE_PAYLOAD, chapters: [] }), null);
});

test('findActiveChapterIndex matches start_ms <= currentMs < end_ms', () => {
  const parsed = chapters.parseAsset(SAMPLE_PAYLOAD);
  assert.equal(chapters.findActiveChapterIndex(parsed.chapters, 0), -1);
  assert.equal(chapters.findActiveChapterIndex(parsed.chapters, 1239), -1);
  assert.equal(chapters.findActiveChapterIndex(parsed.chapters, 1240), 0);
  assert.equal(chapters.findActiveChapterIndex(parsed.chapters, 482309), 0);
  assert.equal(chapters.findActiveChapterIndex(parsed.chapters, 482310), 1);
  assert.equal(chapters.findActiveChapterIndex(parsed.chapters, 3665000), 2);
  assert.equal(chapters.findActiveChapterIndex(parsed.chapters, 4120000), -1);
});

test('computeChapterProgress returns clamped 0..1 progress within chapter', () => {
  const ch = { start_ms: 1000, end_ms: 11000 };
  assert.equal(chapters.computeChapterProgress(ch, 500), 0);
  assert.equal(chapters.computeChapterProgress(ch, 1000), 0);
  assert.equal(chapters.computeChapterProgress(ch, 6000), 0.5);
  assert.equal(chapters.computeChapterProgress(ch, 11000), 1);
  assert.equal(chapters.computeChapterProgress(ch, 20000), 1);
});

test('localizeOverview and localizeChapter resolve ja/en and fall back to zh', () => {
  const withI18n = {
    ...SAMPLE_PAYLOAD,
    overview_i18n: {
      ja: '配信の概要（日本語）',
      en: 'Stream overview (EN)',
    },
    chapters: [
      {
        ...SAMPLE_PAYLOAD.chapters[0],
        i18n: {
          ja: { title: 'オープニング雑談', summary: '挨拶と今日の予定。' },
          en: { title: 'Opening Chat', summary: 'Greeting and stream plan.' },
        },
      },
      SAMPLE_PAYLOAD.chapters[1],
    ],
  };
  const parsed = chapters.parseAsset(withI18n, { expectedVideoId: 'CsxDayw8s4s' });
  assert.equal(chapters.localizeOverview(parsed, 'zh'), SAMPLE_PAYLOAD.overview);
  assert.equal(chapters.localizeOverview(parsed, 'ja'), '配信の概要（日本語）');
  assert.equal(chapters.localizeOverview(parsed, 'en'), 'Stream overview (EN)');
  assert.equal(chapters.localizeOverview(parsed, 'ko'), SAMPLE_PAYLOAD.overview);

  assert.deepEqual(chapters.localizeChapter(parsed.chapters[0], 'ja'), {
    title: 'オープニング雑談',
    summary: '挨拶と今日の予定。',
  });
  assert.deepEqual(chapters.localizeChapter(parsed.chapters[0], 'en'), {
    title: 'Opening Chat',
    summary: 'Greeting and stream plan.',
  });
  // Missing i18n on chapter 1 falls back cleanly to zh
  assert.deepEqual(chapters.localizeChapter(parsed.chapters[1], 'ja'), {
    title: SAMPLE_PAYLOAD.chapters[1].title,
    summary: SAMPLE_PAYLOAD.chapters[1].summary,
  });
});

test('createLoader gates per-video fetches by index.json to avoid 404s', async () => {
  const requested = [];
  const fakeFetch = async (url) => {
    requested.push(url);
    if (url.endsWith('/data/chapters/index.json')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          schema_version: 1,
          video_count: 1,
          videos: [{ video_id: 'CsxDayw8s4s', chapter_count: 3 }],
        }),
      };
    }
    if (url.endsWith('/data/chapters/videos/CsxDayw8s4s.json')) {
      return {
        ok: true,
        status: 200,
        json: async () => SAMPLE_PAYLOAD,
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const loader = chapters.createLoader({
    baseUrl: 'https://example.test',
    fetchImpl: fakeFetch,
  });

  // Missing video should NOT request /videos/AAAAAAAAAAA.json
  const missing = await loader.loadVideo('AAAAAAAAAAA');
  assert.equal(missing, null);
  assert.deepEqual(requested, ['https://example.test/data/chapters/index.json']);

  // Present video should reuse cached index and fetch video file once
  const found = await loader.loadVideo('CsxDayw8s4s');
  assert.ok(found);
  assert.equal(found.chapters.length, 3);
  assert.deepEqual(requested, [
    'https://example.test/data/chapters/index.json',
    'https://example.test/data/chapters/videos/CsxDayw8s4s.json',
  ]);

  // Cached hit does not re-fetch
  const cached = await loader.loadVideo('CsxDayw8s4s');
  assert.equal(cached, found);
  assert.equal(requested.length, 2);
});
