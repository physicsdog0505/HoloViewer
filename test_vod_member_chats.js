'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const mc = require('./site/assets/vod-member-chats.js');

const SAMPLE_PAYLOAD = {
  schema_version: 'holodocchi-vod-member-chats-v1',
  video_id: 'z2Dwg2stYZE',
  channel_id: 'UCKMWFR6lAstLa7Vbf5dH7ig',
  message_count: 4,
  messages: [
    {
      id: 0,
      offset_ms: 132164,
      author_channel_id: 'UC1uv2Oq6kNxgATlCiez59hw',
      author_name: '@TokoyamiTowa',
      original_text: 'いくぞっ❗',
      zh_tw: '上吧❗',
      is_owner: false,
      is_vtuber: true,
      timestamp_ms: 1797586343363,
    },
    {
      id: 1,
      offset_ms: 133000,
      author_channel_id: 'UCdn5BQ06XqgXoAxIhbqw5Rg',
      author_name: '@ShirakamiFubuki',
      original_text: 'がんばれー！',
      zh_tw: '加油！',
      is_owner: false,
      is_vtuber: true,
      timestamp_ms: 1797586344200,
    },
    {
      id: 2,
      offset_ms: 134000,
      author_channel_id: 'UCKMWFR6lAstLa7Vbf5dH7ig',
      author_name: '@RindoChihaya',
      original_text: '少々お待ちください',
      zh_tw: '請稍等一下',
      is_owner: true,
      is_vtuber: true,
      timestamp_ms: 1797586345200,
    },
    {
      id: 3,
      offset_ms: 135000,
      author_channel_id: 'UCt9H_RpQzhxzlyBxFqrdHqA',
      author_name: '@FUWAMOCOch',
      original_text: 'BAU BAU!',
      zh_tw: 'BAU BAU！',
      is_owner: false,
      is_vtuber: true,
      timestamp_ms: 1797586346200,
    },
  ],
};

test('formatOffset formats MM:SS and H:MM:SS cleanly', () => {
  assert.equal(mc.formatOffset(0), '00:00');
  assert.equal(mc.formatOffset(132164), '02:12');
  assert.equal(mc.formatOffset(4205906), '1:10:05');
});

test('parseAsset validates schema, video_id, and sorts messages', () => {
  const parsed = mc.parseAsset(SAMPLE_PAYLOAD, { expectedVideoId: 'z2Dwg2stYZE' });
  assert.ok(parsed);
  assert.equal(parsed.videoId, 'z2Dwg2stYZE');
  assert.equal(parsed.messageCount, 4);
  assert.equal(parsed.messages[0].zh_tw, '上吧❗');
  assert.equal(mc.parseAsset(SAMPLE_PAYLOAD, { expectedVideoId: 'AAAAAAAAAAA' }), null);
  assert.equal(mc.parseAsset({ schema_version: 'wrong' }), null);
});

test('activeMessagesAt shows 5s window and caps stack at 3 newest', () => {
  const parsed = mc.parseAsset(SAMPLE_PAYLOAD);
  assert.deepEqual(mc.activeMessagesAt(parsed.messages, 130), []);
  assert.deepEqual(
    mc.activeMessagesAt(parsed.messages, 132.5).map((m) => m.id),
    [0]
  );
  // At 135.5s, all 4 are within 5s window -> keep latest 3 (1, 2, 3)
  assert.deepEqual(
    mc.activeMessagesAt(parsed.messages, 135.5).map((m) => m.id),
    [1, 2, 3]
  );
  // At 141s, all expired
  assert.deepEqual(mc.activeMessagesAt(parsed.messages, 141), []);
});

test('latestMessageIndexAt tracks current timeline position', () => {
  const parsed = mc.parseAsset(SAMPLE_PAYLOAD);
  assert.equal(mc.latestMessageIndexAt(parsed.messages, 10), -1);
  assert.equal(mc.latestMessageIndexAt(parsed.messages, 133.2), 1);
  assert.equal(mc.latestMessageIndexAt(parsed.messages, 999), 3);
});

test('resolveAuthorPresentation maps avatar, accent, and dual_color safely', () => {
  const profiles = new Map([
    [
      'UCt9H_RpQzhxzlyBxFqrdHqA',
      {
        display_name: 'FUWAMOCO Ch. hololive',
        avatar_url: 'https://yt3.ggpht.com/test-fwmc',
        member_accent: '#66C9FF',
        member_accent_dual: ['#66C9FF', '#FFACCC'],
        support_mode: 'dual_color',
      },
    ],
    [
      'UCKMWFR6lAstLa7Vbf5dH7ig',
      {
        display_name: 'Chihaya Ch. 輪堂 千速',
        avatar_url: 'javascript:alert(1)',
        member_accent: null,
        support_mode: 'neutral',
      },
    ],
  ]);

  const fwmc = mc.resolveAuthorPresentation(SAMPLE_PAYLOAD.messages[3], profiles);
  assert.equal(fwmc.displayName, 'FUWAMOCO Ch. hololive');
  assert.equal(fwmc.avatarUrl, 'https://yt3.ggpht.com/test-fwmc');
  assert.equal(fwmc.accent, '#66C9FF');
  assert.deepEqual(fwmc.dual, ['#66C9FF', '#FFACCC']);

  const chihaya = mc.resolveAuthorPresentation(SAMPLE_PAYLOAD.messages[2], profiles);
  assert.equal(chihaya.avatarUrl, '');
  assert.equal(chihaya.accent, '#9ab8c4');
  assert.equal(chihaya.dual, null);
});

test('createLoader skips per-video fetch when video_id is absent from index', async () => {
  const requested = [];
  const fetchImpl = async (url) => {
    requested.push(url);
    if (url.endsWith('/data/member-chats/index.json')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ schema_version: 1, video_count: 1, videos: [{ video_id: 'z2Dwg2stYZE', message_count: 4 }] }),
      };
    }
    if (url.endsWith('/data/member-chats/videos/z2Dwg2stYZE.json')) {
      return { ok: true, status: 200, json: async () => SAMPLE_PAYLOAD };
    }
    return { ok: false, status: 404 };
  };

  const loader = mc.createLoader({ baseUrl: 'https://example.workers.dev', fetchImpl });
  const missing = await loader.loadVideo('AAAAAAAAAAA');
  assert.equal(missing, null);
  assert.deepEqual(requested, ['https://example.workers.dev/data/member-chats/index.json']);

  const found = await loader.loadVideo('z2Dwg2stYZE');
  assert.ok(found);
  assert.equal(found.messageCount, 4);
  assert.equal(requested.length, 2);
});
