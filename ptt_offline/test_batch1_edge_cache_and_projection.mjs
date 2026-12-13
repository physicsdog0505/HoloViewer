import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPublicCachePolicy, withSharedEdgeCache} from './worker_host/today/edge-cache.mjs';
import {createExistingApiRouter} from './worker_host/today/api-shell.mjs';
import {composeFullPttOnExistingApi} from './full_ptt_api_composition.mjs';
import {mountTodayPublisherOnCombinedApi} from './worker_host/today/today-private-post.mjs';
import {readChannelProfiles} from './worker_host/today/channel-profile.mjs';
import {readToday} from './worker_host/today/store.mjs';

function makeFakeCache() {
  const store = new Map();
  let matchCount = 0;
  let putCount = 0;
  return {
    get matchCount() { return matchCount; },
    get putCount() { return putCount; },
    get size() { return store.size; },
    keys() { return [...store.keys()]; },
    async match(req) {
      matchCount += 1;
      const key = typeof req === 'string' ? req : req.url;
      const hit = store.get(key);
      return hit ? hit.clone() : undefined;
    },
    async put(req, res) {
      putCount += 1;
      const key = typeof req === 'string' ? req : req.url;
      store.set(key, res.clone());
    }
  };
}

test('cache key canonicalization, Taipei-day rollover, and cursor separation', () => {
  const beforeMidnight = new Date('2026-12-06T15:59:30Z'); // 2026-12-06 23:59:30 Asia/Taipei
  const afterMidnight = new Date('2026-12-06T16:00:30Z');  // 2026-12-07 00:00:30 Asia/Taipei

  const pDefault = buildPublicCachePolicy(new Request('https://api.example/v1/catalog/today'), beforeMidnight);
  const pExplicit = buildPublicCachePolicy(
    new Request('https://api.example/v1/catalog/today?day=2026-12-06&limit=200&offset=0&utm_source=x'),
    beforeMidnight
  );
  assert.equal(pDefault.key, pExplicit.key);
  assert.equal(pDefault.ttlSeconds, 60);
  const pPastCatalog = buildPublicCachePolicy(
    new Request('https://api.example/v1/catalog/today?day=2026-12-05&limit=200&offset=0'),
    beforeMidnight
  );
  assert.equal(pPastCatalog.ttlSeconds, 300);

  const pTodayPtt = buildPublicCachePolicy(new Request('https://api.example/v1/ptt/today?day=2026-12-06&limit=300'), beforeMidnight);
  const pPastPtt = buildPublicCachePolicy(new Request('https://api.example/v1/ptt/today?day=2026-12-05&limit=300'), beforeMidnight);
  assert.equal(pTodayPtt.ttlSeconds, 30);
  assert.equal(pPastPtt.ttlSeconds, 600);

  const pTodayHist = buildPublicCachePolicy(new Request('https://api.example/v1/ptt/history?day=2026-12-06&limit=200'), beforeMidnight);
  const pPastHist = buildPublicCachePolicy(new Request('https://api.example/v1/ptt/history?day=2026-12-05&limit=200'), beforeMidnight);
  assert.equal(pTodayHist.ttlSeconds, 15);
  assert.equal(pPastHist.ttlSeconds, 600);

  const pNextDay = buildPublicCachePolicy(new Request('https://api.example/v1/catalog/today'), afterMidnight);
  assert.notEqual(pDefault.key, pNextDay.key);
  assert.match(pNextDay.key, /day=2026-12-07/);

  const pRecentBefore = buildPublicCachePolicy(new Request('https://api.example/v1/ptt/recent'), beforeMidnight);
  const pRecentExplicit = buildPublicCachePolicy(new Request('https://api.example/v1/ptt/recent?limit=1000'), beforeMidnight);
  const pRecentAfter = buildPublicCachePolicy(new Request('https://api.example/v1/ptt/recent'), afterMidnight);
  assert.equal(pRecentBefore.key, pRecentExplicit.key);
  assert.notEqual(pRecentBefore.key, pRecentAfter.key);

  const pHist1 = buildPublicCachePolicy(new Request('https://api.example/v1/ptt/history?day=2026-12-06&limit=200'));
  const pHist2 = buildPublicCachePolicy(new Request('https://api.example/v1/ptt/history?day=2026-12-06&limit=200&after=push_100'));
  const pHist3 = buildPublicCachePolicy(new Request('https://api.example/v1/ptt/history?day=2026-12-06&limit=200&after=push_200'));
  assert.notEqual(pHist1.key, pHist2.key);
  assert.notEqual(pHist2.key, pHist3.key);

  const pProf1 = buildPublicCachePolicy(new Request('https://api.example/v1/channels/profiles?id=UC1111111111111111111111,UC2222222222222222222222'));
  const pProf2 = buildPublicCachePolicy(new Request('https://api.example/v1/channels/profiles?id=UC2222222222222222222222&id=UC1111111111111111111111&id=UC1111111111111111111111'));
  assert.equal(pProf1.key, pProf2.key);
  assert.equal(pProf1.ttlSeconds, 300);
});

test('private routes, health, non-GET, and authenticated/cookie requests bypass cache', () => {
  assert.equal(buildPublicCachePolicy(new Request('https://api.example/health')), null);
  assert.equal(buildPublicCachePolicy(new Request('https://api.example/private/ptt/publish', {method: 'POST'})), null);
  assert.equal(buildPublicCachePolicy(new Request('https://api.example/private/ptt/publish')), null);
  assert.equal(buildPublicCachePolicy(new Request('https://api.example/internal/today/one-shot', {method: 'POST'})), null);
  assert.equal(buildPublicCachePolicy(new Request('https://api.example/v1/catalog/today', {method: 'POST'})), null);
  assert.equal(
    buildPublicCachePolicy(new Request('https://api.example/v1/catalog/today', {
      headers: {Authorization: 'Bearer secret'}
    })),
    null
  );
  assert.equal(
    buildPublicCachePolicy(new Request('https://api.example/v1/catalog/today', {
      headers: {Cookie: 'session=abc'}
    })),
    null
  );
});

test('CORS isolation across origins on warm cache and 403 enforcement for disallowed origin', async () => {
  const cache = makeFakeCache();
  let pttCalls = 0;
  const router = createExistingApiRouter({
    cache,
    pttHandler: async () => {
      pttCalls += 1;
      return new Response(JSON.stringify({ok: true, pushes: []}), {
        status: 200,
        headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=15, s-maxage=15'}
      });
    }
  });
  const env = {
    DB: {prepare() { throw new Error('unexpected DB call'); }},
    ALLOWED_ORIGIN: 'https://holodocchi.com,https://preview.holodocchi.com'
  };

  // First request from Origin A -> MISS, populates cache
  const r1 = await router.fetch(
    new Request('https://api.example/v1/ptt/today?day=2026-12-06&limit=300', {
      headers: {Origin: 'https://holodocchi.com'}
    }),
    env
  );
  assert.equal(r1.status, 200);
  assert.equal(r1.headers.get('access-control-allow-origin'), 'https://holodocchi.com');
  assert.equal(r1.headers.get('vary'), 'Origin');
  assert.equal(r1.headers.get('x-holoviewer-cache'), 'MISS');
  assert.equal(pttCalls, 1);

  // Second request from Origin B -> HIT with Origin B CORS (never Origin A!)
  const r2 = await router.fetch(
    new Request('https://api.example/v1/ptt/today?day=2026-12-06&limit=300', {
      headers: {Origin: 'https://preview.holodocchi.com'}
    }),
    env
  );
  assert.equal(r2.status, 200);
  assert.equal(r2.headers.get('access-control-allow-origin'), 'https://preview.holodocchi.com');
  assert.equal(r2.headers.get('vary'), 'Origin');
  assert.equal(r2.headers.get('x-holoviewer-cache'), 'HIT');
  assert.equal(pttCalls, 1);

  // Disallowed Origin C -> 403 even on warm cache
  const r3 = await router.fetch(
    new Request('https://api.example/v1/ptt/today?day=2026-12-06&limit=300', {
      headers: {Origin: 'https://evil.example'}
    }),
    env
  );
  assert.equal(r3.status, 403);
  assert.equal(r3.headers.get('access-control-allow-origin'), null);
  assert.equal(pttCalls, 1);

  // No Origin -> HIT without ACAO header
  const r4 = await router.fetch(
    new Request('https://api.example/v1/ptt/today?day=2026-12-06&limit=300'),
    env
  );
  assert.equal(r4.status, 200);
  assert.equal(r4.headers.get('access-control-allow-origin'), null);
  assert.equal(r4.headers.get('x-holoviewer-cache'), 'HIT');
  assert.equal(pttCalls, 1);
});

test('non-200 / expired cursor 409 / 503 responses are never cached', async () => {
  const cache = makeFakeCache();
  let calls = 0;
  const statuses = [409, 503, 200];
  const produce = async () => {
    const status = statuses[calls++] ?? 200;
    return new Response(JSON.stringify({status, calls}), {
      status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': status === 200 ? 'public, max-age=15, s-maxage=15' : 'no-store'
      }
    });
  };
  const req = new Request('https://api.example/v1/ptt/history?day=2026-12-06&limit=200&after=expired_id');

  const r1 = await withSharedEdgeCache(req, produce, {cache});
  assert.equal(r1.status, 409);
  assert.equal(cache.putCount, 0);

  const r2 = await withSharedEdgeCache(req, produce, {cache});
  assert.equal(r2.status, 503);
  assert.equal(cache.putCount, 0);

  const r3 = await withSharedEdgeCache(req, produce, {cache});
  assert.equal(r3.status, 200);
  assert.equal(cache.putCount, 1);

  const r4 = await withSharedEdgeCache(req, produce, {cache});
  assert.equal(r4.status, 200);
  assert.equal(r4.headers.get('x-holoviewer-cache'), 'HIT');
  assert.equal(calls, 3);
});

test('in-isolate request coalescing deduplicates concurrent cold misses', async () => {
  const cache = makeFakeCache();
  let dbCalls = 0;
  const produce = async () => {
    dbCalls += 1;
    await new Promise(resolve => setTimeout(resolve, 20));
    return new Response(JSON.stringify({call: dbCalls}), {
      status: 200,
      headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=15'}
    });
  };
  const req = new Request('https://api.example/v1/catalog/today?day=2026-12-06');
  const [a, b, c] = await Promise.all([
    withSharedEdgeCache(req, produce, {cache}),
    withSharedEdgeCache(req, produce, {cache}),
    withSharedEdgeCache(req, produce, {cache})
  ]);
  assert.equal(dbCalls, 1);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(c.status, 200);
  assert.deepEqual(await a.json(), {call: 1});
  assert.deepEqual(await b.json(), {call: 1});
  assert.deepEqual(await c.json(), {call: 1});
  const flags = [a, b, c].map(r => r.headers.get('x-holoviewer-cache')).sort();
  assert.deepEqual(flags, ['COALESCED', 'COALESCED', 'MISS']);
});

test('composed host keeps private write routes completely isolated from cache', async () => {
  const combined = mountTodayPublisherOnCombinedApi(
    composeFullPttOnExistingApi(createExistingApiRouter, {
      verifyAuthority: async () => ({ok: false}),
      verifyCanonicalRemap: async () => ({ok: false})
    })
  );
  const r1 = await combined.fetch(new Request('https://api.example/private/ptt/publish', {method: 'POST'}), {});
  assert.equal(r1.status, 503);
  assert.equal(r1.headers.get('x-holoviewer-cache'), null);

  const r2 = await combined.fetch(new Request('https://api.example/internal/today/one-shot', {method: 'POST'}), {});
  assert.equal(r2.status, 503);
  assert.equal(r2.headers.get('x-holoviewer-cache'), null);
});

test('readChannelProfiles queries canonical first and skips avoidable legacy scans', async () => {
  const CH_COMPLETE = 'UC1DCedRgGHBdm81E1llLhOQ';
  const CH_PARTIAL = 'UCdn5BQ06XqgXoAxIhbqw5Rg';
  const CH_LEGACY_ONLY = 'UC1opHUrw8rvnsjaWkYiSCmw';
  const executedSql = [];

  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async all() {
              executedSql.push({sql, args});
              if (sql.includes('FROM public_channel_profiles')) {
                return {
                  results: [
                    {
                      channel_id: CH_COMPLETE,
                      channel_name: 'Pekora Ch.',
                      display_name: 'Usada Pekora',
                      avatar_url: 'https://yt3.ggpht.com/pekora.jpg',
                      channel_group: 'hololive',
                      member_accent: '#66CCFF',
                      member_accent_dual: null,
                      support_mode: 'solid',
                      support_color_source: 'canonical',
                      profile_revision: 'rev-1',
                      updated_at: '2026-12-06T00:00:00Z'
                    },
                    {
                      channel_id: CH_PARTIAL,
                      channel_name: 'Fubuki Ch.',
                      display_name: 'Shirakami Fubuki',
                      avatar_url: null,
                      channel_group: 'hololive',
                      member_accent: null,
                      member_accent_dual: null,
                      support_mode: 'neutral',
                      support_color_source: null,
                      profile_revision: 'rev-2',
                      updated_at: '2026-12-06T00:00:00Z'
                    }
                  ]
                };
              }
              if (sql.includes('FROM public_today_channel_profiles')) {
                return {
                  results: [
                    {
                      channel_id: CH_PARTIAL,
                      channel_title: 'Fubuki Ch.',
                      avatar_url: 'https://yt3.ggpht.com/fubuki.jpg'
                    }
                  ]
                };
              }
              if (sql.includes('FROM public_history')) {
                return {
                  results: [
                    {
                      channel_id: CH_LEGACY_ONLY,
                      channel_name: 'Aqua Ch.',
                      avatar_url: 'https://yt3.ggpht.com/aqua.jpg'
                    }
                  ]
                };
              }
              return {results: []};
            }
          };
        }
      };
    }
  };

  // Case 1: Fully canonical channel -> ONLY 1 SQL query, ZERO legacy scans!
  executedSql.length = 0;
  const completeOnly = await readChannelProfiles(db, [CH_COMPLETE]);
  assert.equal(executedSql.length, 1);
  assert.match(executedSql[0].sql, /FROM public_channel_profiles/);
  assert.equal(completeOnly.get(CH_COMPLETE).avatar_url, 'https://yt3.ggpht.com/pekora.jpg');

  // Case 2: Canonical channel missing only avatar_url -> stops after public_today_channel_profiles,
  // NEVER touches public_catalog, public_today_approved_channels, public_today_canonical, or public_history!
  executedSql.length = 0;
  const partialOnly = await readChannelProfiles(db, [CH_PARTIAL]);
  assert.equal(executedSql.length, 2);
  assert.match(executedSql[0].sql, /FROM public_channel_profiles/);
  assert.match(executedSql[1].sql, /FROM public_today_channel_profiles/);
  assert.equal(partialOnly.get(CH_PARTIAL).avatar_url, 'https://yt3.ggpht.com/fubuki.jpg');
  assert.equal(partialOnly.get(CH_PARTIAL).channel_name, 'Fubuki Ch.');

  // Case 3: Mixed request -> legacy fallback only binds missing channels, never CH_COMPLETE,
  // and still recovers CH_LEGACY_ONLY from public_history.
  executedSql.length = 0;
  const mixed = await readChannelProfiles(db, [CH_COMPLETE, CH_PARTIAL, CH_LEGACY_ONLY]);
  for (const q of executedSql.slice(1)) {
    assert.ok(!q.args.includes(CH_COMPLETE), `complete channel must not be passed to legacy query: ${q.sql}`);
  }
  const historyQuery = executedSql.find(q => q.sql.includes('FROM public_history'));
  assert.ok(historyQuery);
  assert.deepEqual(historyQuery.args, [CH_LEGACY_ONLY]);
  assert.equal(mixed.get(CH_LEGACY_ONLY).channel_name, 'Aqua Ch.');
  assert.equal(mixed.get(CH_LEGACY_ONLY).avatar_url, 'https://yt3.ggpht.com/aqua.jpg');
  assert.equal(mixed.get(CH_LEGACY_ONLY).support_mode, 'neutral');
});

test('readToday uses explicit column projection instead of SELECT * / SELECT c.*', async () => {
  const executedSql = [];
  const db = {
    prepare(sql) {
      executedSql.push(sql);
      return {
        async first() {
          return {
            roster_version: 'r1',
            last_success_at: '2026-12-06T12:00:00Z',
            scanned_channels: 60,
            gap: 0,
            checkpoint: 'cp_12345678'
          };
        },
        bind() {
          return {
            async all() {
              return {
                results: [{
                  video_id: 'abcDEF12345',
                  publisher_channel_id: 'UC1DCedRgGHBdm81E1llLhOQ',
                  channel_group: 'hololive',
                  title: 'Test Stream',
                  channel_name: 'Pekora Ch.',
                  lifecycle_state: 'live',
                  lifecycle_observed_at: '2026-12-06T11:55:00Z',
                  checked_at: '2026-12-06T11:59:00Z',
                  scheduled_start: '2026-12-06T11:50:00Z',
                  actual_start: '2026-12-06T11:55:00Z',
                  actual_end: null,
                  source_label: 'cadence',
                  trusted_channel_avatar: 'https://yt3.ggpht.com/pekora.jpg'
                }]
              };
            }
          };
        }
      };
    }
  };

  const out = await readToday(db, {day: '2026-12-06', now: new Date('2026-12-06T12:00:00Z')});
  assert.equal(out.streams.length, 1);
  assert.equal(out.streams[0].video_id, 'abcDEF12345');
  assert.equal(out.streams[0].lifecycle_state, 'live');
  for (const sql of executedSql) {
    assert.ok(!/SELECT\s+\*/i.test(sql), `unexpected SELECT * in ${sql}`);
    assert.ok(!/SELECT\s+c\.\*/i.test(sql), `unexpected SELECT c.* in ${sql}`);
  }
});
