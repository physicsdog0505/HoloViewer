/**
 * Shared Cloudflare Edge Cache (`caches.default`) + in-isolate request coalescing
 * for read-only public API endpoints.
 *
 * Security & correctness invariants:
 * - Only GET requests to explicitly allowlisted public read-only paths are cached.
 * - Never caches private/internal/health routes, non-GET methods, requests carrying
 *   Authorization or Cookie headers, or non-200 / non-JSON responses.
 * - Stores origin-agnostic JSON payloads under a canonicalized internal cache key;
 *   per-request CORS (`Access-Control-Allow-Origin`, `Vary: Origin`) is applied
 *   OUTSIDE the cache by `api-shell.mjs`.
 * - Preserves PTT incremental cursor semantics (`day`, `limit`, `after` in key) and
 *   Taipei-day boundary rollover for default-day routes (`/v1/catalog/today`, `/v1/ptt/recent`).
 */

const CACHE_HOST = 'https://edge-cache.holoviewer.internal';
const inFlight = new Map();

function taipeiDay(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);
}

/**
 * Returns `{ key: string, ttlSeconds: number }` for cache-eligible public GET requests,
 * or `null` when the request must bypass shared edge caching.
 */
export function buildPublicCachePolicy(request, now = new Date()) {
  if (!request || request.method !== 'GET') return null;
  if (request.headers?.has('authorization') || request.headers?.has('cookie')) return null;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return null;
  }

  const path = url.pathname;
  // Explicit exclusion of non-public / health / mutation namespaces.
  if (
    path === '/health' ||
    path.startsWith('/private/') ||
    path.startsWith('/internal/')
  ) {
    return null;
  }

  const params = new URLSearchParams();

  if (path === '/v1/catalog/today') {
    const day = url.searchParams.get('day') ?? taipeiDay(now);
    const limit = url.searchParams.get('limit') ?? '200';
    const offset = url.searchParams.get('offset') ?? '0';
    params.set('day', day);
    params.set('limit', limit);
    params.set('offset', offset);
    return { key: `${CACHE_HOST}${path}?${params.toString()}`, ttlSeconds: 45 };
  }

  if (path === '/v1/channels/profiles') {
    const rawIds = url.searchParams
      .getAll('id')
      .flatMap(v => String(v || '').split(','))
      .map(v => v.trim())
      .filter(Boolean);
    const deduped = [...new Set(rawIds)].sort();
    if (!deduped.length) return null;
    params.set('id', deduped.join(','));
    return { key: `${CACHE_HOST}${path}?${params.toString()}`, ttlSeconds: 300 };
  }

  if ((path === '/v1/ptt/today' || path === '/v1/ptt/recent') &&
      url.searchParams.get('tail') === '1') {
    // Separate full opt-in snapshots from legacy responses. Don't persist
    // per-cursor requests in the shared cache or coalesce distinct cursors.
    if (url.searchParams.has('since')) return null;
    params.set('tail','1');
  }

  if (path === '/v1/ptt/today') {
    const day = url.searchParams.get('day') ?? '';
    const limit = url.searchParams.get('limit') ?? '300';
    if (!day) return null;
    params.set('day', day);
    params.set('limit', limit);
    return { key: `${CACHE_HOST}${path}?${params.toString()}`, ttlSeconds: 30 };
  }

  if (path === '/v1/ptt/recent') {
    const limit = url.searchParams.get('limit') ?? '1000';
    // Include Taipei day so the 2-day rolling window rolls over cleanly at midnight.
    params.set('day', taipeiDay(now));
    params.set('limit', limit);
    return { key: `${CACHE_HOST}${path}?${params.toString()}`, ttlSeconds: 30 };
  }

  if (path === '/v1/ptt/history') {
    const day = url.searchParams.get('day') ?? '';
    const limit = url.searchParams.get('limit') ?? '200';
    const after = url.searchParams.get('after');
    if (!day) return null;
    params.set('day', day);
    params.set('limit', limit);
    if (after !== null && after !== '') params.set('after', after);
    return { key: `${CACHE_HOST}${path}?${params.toString()}`, ttlSeconds: 15 };
  }

  if (path.startsWith('/v1/collab/')) {
    const entries = [...url.searchParams.entries()].sort(
      (a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])
    );
    for (const [k, v] of entries) params.append(k, v);
    const qs = params.toString();
    return { key: qs ? `${CACHE_HOST}${path}?${qs}` : `${CACHE_HOST}${path}`, ttlSeconds: 60 };
  }

  if (path === '/v1/history') {
    const entries = [...url.searchParams.entries()].sort(
      (a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])
    );
    for (const [k, v] of entries) params.append(k, v);
    const qs = params.toString();
    return { key: qs ? `${CACHE_HOST}${path}?${qs}` : `${CACHE_HOST}${path}`, ttlSeconds: 60 };
  }

  return null;
}

function defaultCacheStorage() {
  try {
    return globalThis.caches?.default ?? null;
  } catch {
    return null;
  }
}

function isCacheableResponse(response) {
  if (!response || response.status !== 200) return false;
  const ct = String(response.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) return false;
  const cc = String(response.headers.get('cache-control') || '').toLowerCase();
  if (cc.includes('no-store') || cc.includes('private')) return false;
  return true;
}

function buildStoredResponse(bodyText, status, sourceHeaders, ttlSeconds) {
  const headers = new Headers();
  headers.set('content-type', sourceHeaders.get('content-type') || 'application/json; charset=utf-8');
  headers.set('cache-control', `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}`);
  headers.set('x-content-type-options', 'nosniff');
  return new Response(bodyText, { status, headers });
}

/**
 * Executes `produce()` with shared edge cache lookup + in-isolate request coalescing.
 * Falls back transparently to `produce()` if `caches.default` is unavailable or throws.
 */
export async function withSharedEdgeCache(
  request,
  produce,
  { ctx = null, direct = false, cache = defaultCacheStorage(), now = new Date() } = {}
) {
  const policy = buildPublicCachePolicy(request, now);
  if (!policy) return produce();
  if (direct) {
    const {pathname,searchParams:q}=new URL(request.url);
    if (!q.has('since') && (
        (pathname==='/v1/ptt/recent' && Number(q.get('limit')||1000)===1000) ||
        (pathname==='/v1/ptt/today' && q.get('tail')==='1' && q.get('day')===taipeiDay(now) &&
         Number(q.get('limit')||300)===300))) {
      policy.key+='&direct=v1';
      policy.ttlSeconds=15;
    }
  }

  const cacheReq = new Request(policy.key, { method: 'GET' });

  if (cache && typeof cache.match === 'function') {
    try {
      const hit = await cache.match(cacheReq);
      if (hit && hit.status === 200) {
        const headers = new Headers(hit.headers);
        headers.set('x-holoviewer-cache', 'HIT');
        return new Response(hit.body, { status: hit.status, headers });
      }
    } catch {
      // Cache read failure must never break the public API; fall through to origin.
    }
  }

  let sharedPromise = inFlight.get(policy.key);
  let isLeader = false;
  if (!sharedPromise) {
    isLeader = true;
    sharedPromise = (async () => {
      const produced = await produce();
      if (!isCacheableResponse(produced)) {
        return { cacheable: false, response: produced };
      }
      const bodyText = await produced.text();
      const sourceHeaders = new Headers(produced.headers);
      if (cache && typeof cache.put === 'function') {
        const toStore = buildStoredResponse(bodyText, produced.status, sourceHeaders, policy.ttlSeconds);
        const putPromise = Promise.resolve()
          .then(() => cache.put(cacheReq, toStore))
          .catch(() => {});
        if (ctx && typeof ctx.waitUntil === 'function') {
          ctx.waitUntil(putPromise);
        } else {
          await putPromise;
        }
      }
      return {
        cacheable: true,
        bodyText,
        status: produced.status,
        sourceHeaders,
        ttlSeconds: policy.ttlSeconds
      };
    })();
    inFlight.set(policy.key, sharedPromise);
  }

  try {
    const result = await sharedPromise;
    if (!result.cacheable) {
      if (isLeader) return result.response;
      // Non-cacheable responses (e.g. 400/409/503) cannot share a single consumed stream.
      return produce();
    }
    const resp = buildStoredResponse(
      result.bodyText,
      result.status,
      result.sourceHeaders,
      result.ttlSeconds
    );
    resp.headers.set('x-holoviewer-cache', isLeader ? 'MISS' : 'COALESCED');
    return resp;
  } finally {
    if (isLeader) inFlight.delete(policy.key);
  }
}
