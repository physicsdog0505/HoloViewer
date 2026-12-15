// #48 production-compatible D1 read routes; not deployed.
// Intended to be mounted into the existing Cloudflare Worker, not a second Worker.
// GET /v1/ptt/today?day=YYYY-MM-DD&limit=300
// GET /v1/ptt/history?day=YYYY-MM-DD&limit=200&after=<push_id>
// GET /v1/ptt/recent?limit=1000
const dayRe = /^\d{4}-\d{2}-\d{2}$/;
const keys = ['push_id','aid','source_line','kind','author','content','occurred_at','floor','source_url'];
const select = keys.join(',');
const TAIL_DELTA_CAP = 500;
const TAIL_HEAD_TTL_SECONDS = 15;
const WINDOW_CACHE_TTL_SECONDS = 300;
const PAST_DAY_SCOPE_TTL_SECONDS = 300;
const TAIL_HEAD_CACHE_HOST = 'https://edge-cache.holoviewer.internal';
const tailHeadInFlight = new Map();
const tailHeadMem = new WeakMap();
const windowInFlight = new Map();
const binary = (a, b) => a === b ? 0 : a > b ? 1 : -1;
const recentDesc = (a, b) => b.occurred_at.localeCompare(a.occurred_at)
  || b.aid.localeCompare(a.aid)
  || b.source_line - a.source_line
  || b.push_id.localeCompare(a.push_id);
const todayDesc = (a, b) => binary(b.occurred_at, a.occurred_at)
  || binary(b.aid, a.aid)
  || b.source_line - a.source_line
  || binary(b.push_id, a.push_id);
const json = (body, status = 200, cacheControl = null) => new Response(JSON.stringify(body), {
  status, headers: {
    'content-type':'application/json; charset=utf-8',
    'cache-control': cacheControl ?? (status === 200 ? 'public, max-age=15, s-maxage=15' : 'no-store')
  }
});

function defaultEdgeCache() {
  try { return globalThis.caches?.default ?? null; } catch { return null; }
}

async function readSharedTailHead(db, cache, days) {
  if (!cache || typeof cache.match !== 'function') return null;
  const cacheKey = `${TAIL_HEAD_CACHE_HOST}/v1/ptt/_tail-head?day=${days[0]}`;
  const cacheReq = new Request(cacheKey, { method: 'GET' });
  try {
    const hit = await cache.match(cacheReq);
    if (hit && hit.status === 200) {
      const parsed = await hit.json();
      if (parsed && Number.isSafeInteger(parsed.top) && Array.isArray(parsed.rows)) return parsed;
    }
  } catch {}
  let shared = tailHeadInFlight.get(cacheKey);
  let isLeader = false;
  if (!shared) {
    isLeader = true;
    shared = (async () => {
      const ceiling = await db.prepare('SELECT rowid AS top_id FROM ptt_pushes ORDER BY rowid DESC LIMIT 1').first();
      const top = ceiling?.top_id ?? 0;
      if (!Number.isSafeInteger(top) || top < 0) return null;
      const byDay = tailHeadMem.get(db) || new Map();
      const prev = byDay.get(days[0]);
      let payload;
      if (prev && prev.top === top) {
        payload = prev;
      } else if (prev && top > prev.top && top - prev.top <= TAIL_DELTA_CAP) {
        const sql = 'SELECT rowid AS _rowid,day,' + select + ' FROM ptt_pushes NOT INDEXED WHERE rowid>? AND rowid<=? AND day IN (?,?)';
        const res = await db.prepare(sql).bind(prev.top, top, days[0], days.at(-1)).all();
        const added = Array.isArray(res?.results) ? res.results : [];
        const minRowid = Math.max(0, top - TAIL_DELTA_CAP);
        const merged = [...prev.rows, ...added].filter(r => r._rowid > minRowid);
        payload = { top, minRowid, rows: merged };
      } else {
        const minRowid = Math.max(0, top - TAIL_DELTA_CAP);
        let rows = [];
        if (top > 0) {
          const sql = 'SELECT rowid AS _rowid,day,' + select + ' FROM ptt_pushes NOT INDEXED WHERE rowid>? AND rowid<=? AND day IN (?,?)';
          const res = await db.prepare(sql).bind(minRowid, top, days[0], days.at(-1)).all();
          rows = Array.isArray(res?.results) ? res.results : [];
        }
        payload = { top, minRowid, rows };
      }
      byDay.set(days[0], payload);
      tailHeadMem.set(db, byDay);
      if (typeof cache.put === 'function') {
        try {
          await cache.put(cacheReq, new Response(JSON.stringify(payload), {
            status: 200,
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': `public, max-age=${TAIL_HEAD_TTL_SECONDS}, s-maxage=${TAIL_HEAD_TTL_SECONDS}`
            }
          }));
        } catch {}
      }
      return payload;
    })();
    tailHeadInFlight.set(cacheKey, shared);
  }
  try { return await shared; } finally { if (isLeader) tailHeadInFlight.delete(cacheKey); }
}

async function peekSharedTailHead(cache, days) {
  if (!cache || typeof cache.match !== 'function') return null;
  const cacheKey = `${TAIL_HEAD_CACHE_HOST}/v1/ptt/_tail-head?day=${days[0]}`;
  try {
    const hit = await cache.match(new Request(cacheKey, { method: 'GET' }));
    if (hit && hit.status === 200) {
      const parsed = await hit.json();
      if (parsed && Number.isSafeInteger(parsed.top) && Array.isArray(parsed.rows)) return parsed;
    }
  } catch {}
  return null;
}

function cursorTop(tailCursor) {
  if (typeof tailCursor !== 'string') return null;
  const dot = tailCursor.lastIndexOf('.');
  if (dot < 0) return null;
  const raw = tailCursor.slice(dot + 1);
  if (!/^\d{1,16}$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

// Watermark-validated window cache (TTL 300s).
// Validates cached full windows against MAX(rowid):
// - unchanged top -> 0 full-window D1 reads
// - small delta (<= TAIL_DELTA_CAP) -> merge only delta rows (or reuse warm _tail-head)
// - cold miss / large jump -> run full SQL once and cache with top watermark.
async function readWindowCached(db, cache, cacheKey, days, limit, descComparator, knownTop, fetchFull) {
  if (!cache || typeof cache.match !== 'function') return fetchFull();
  let shared = windowInFlight.get(cacheKey);
  let isLeader = false;
  if (!shared) {
    isLeader = true;
    shared = (async () => {
      const cacheReq = new Request(cacheKey, { method: 'GET' });
      let cached = null;
      try {
        const hit = await cache.match(cacheReq);
        if (hit && hit.status === 200) {
          const parsed = await hit.json();
          if (parsed && Number.isSafeInteger(parsed.top) && Array.isArray(parsed.projected) && typeof parsed.hasMore === 'boolean') {
            cached = parsed;
          }
        }
      } catch {}

      let top = Number.isSafeInteger(knownTop) && knownTop >= 0 ? knownTop : null;
      const head = await peekSharedTailHead(cache, days);
      if (top === null && head) top = head.top;
      if (top === null) {
        const ceiling = await db.prepare('SELECT rowid AS top_id FROM ptt_pushes ORDER BY rowid DESC LIMIT 1').first();
        const t = ceiling?.top_id ?? 0;
        if (Number.isSafeInteger(t) && t >= 0) top = t;
      }

      if (cached && top !== null) {
        if (cached.top === top) {
          return { projected: cached.projected, hasMore: cached.hasMore };
        }
        if (top > cached.top && top - cached.top <= TAIL_DELTA_CAP) {
          let added = null;
          if (head && head.top === top && cached.top >= head.minRowid) {
            added = head.rows.filter(r => r._rowid > cached.top && (r.day === days[0] || r.day === days.at(-1)));
          } else {
            const sql = 'SELECT ' + select + ' FROM ptt_pushes NOT INDEXED WHERE rowid>? AND rowid<=? AND day IN (?,?)';
            const res = await db.prepare(sql).bind(cached.top, top, days[0], days.at(-1)).all();
            if (Array.isArray(res?.results)) added = res.results;
          }
          if (added !== null) {
            let projected = cached.projected;
            let hasMore = cached.hasMore;
            if (added.length) {
              const byId = new Map(cached.projected.map(r => [r.push_id, r]));
              for (const row of added) {
                const proj = Object.fromEntries(keys.map(k => [k, row[k] ?? null]));
                byId.set(proj.push_id, proj);
              }
              const merged = [...byId.values()].sort(descComparator);
              projected = merged.slice(0, limit).reverse();
              hasMore = Boolean(cached.hasMore) || merged.length > limit;
            }
            const next = { top, projected, hasMore };
            if (typeof cache.put === 'function') {
              try {
                await cache.put(cacheReq, new Response(JSON.stringify(next), {
                  status: 200,
                  headers: {
                    'content-type': 'application/json; charset=utf-8',
                    'cache-control': `public, max-age=${WINDOW_CACHE_TTL_SECONDS}, s-maxage=${WINDOW_CACHE_TTL_SECONDS}`
                  }
                }));
              } catch {}
            }
            return { projected, hasMore };
          }
        }
      }

      const fresh = await fetchFull();
      if (top !== null && typeof cache.put === 'function') {
        try {
          await cache.put(cacheReq, new Response(JSON.stringify({ top, projected: fresh.projected, hasMore: fresh.hasMore }), {
            status: 200,
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': `public, max-age=${WINDOW_CACHE_TTL_SECONDS}, s-maxage=${WINDOW_CACHE_TTL_SECONDS}`
            }
          }));
        } catch {}
      }
      return fresh;
    })();
    windowInFlight.set(cacheKey, shared);
  }
  try { return await shared; } finally { if (isLeader) windowInFlight.delete(cacheKey); }
}

async function readTodayScopeCached(db, day, cache, ttlSeconds = TAIL_HEAD_TTL_SECONDS) {
  if (cache && typeof cache.match === 'function') {
    const cacheKey = `${TAIL_HEAD_CACHE_HOST}/v1/ptt/_today-scope?day=${day}`;
    const cacheReq = new Request(cacheKey, { method: 'GET' });
    try {
      const hit = await cache.match(cacheReq);
      if (hit && hit.status === 200) {
        const parsed = await hit.json();
        if (parsed && Array.isArray(parsed.threads) && Array.isArray(parsed.scope)) return parsed;
      }
    } catch {}
    const scope = await db.prepare('SELECT aid,last_success_at,has_gap FROM ptt_provider_state WHERE day=? ORDER BY aid').bind(day).all();
    const threads = await db.prepare('SELECT aid FROM ptt_threads WHERE day=? ORDER BY aid').bind(day).all();
    const payload = { scope: scope.results || [], threads: threads.results || [] };
    if (payload.threads.length && typeof cache.put === 'function') {
      try {
        await cache.put(cacheReq, new Response(JSON.stringify(payload), {
          status: 200,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': `public, max-age=${ttlSeconds}, s-maxage=${ttlSeconds}`
          }
        }));
      } catch {}
    }
    return payload;
  }
  const scope = await db.prepare('SELECT aid,last_success_at,has_gap FROM ptt_provider_state WHERE day=? ORDER BY aid').bind(day).all();
  const threads = await db.prepare('SELECT aid FROM ptt_threads WHERE day=? ORDER BY aid').bind(day).all();
  return { scope: scope.results || [], threads: threads.results || [] };
}

export function publicPttFreshness(lastSuccess, nowMs = Date.now()) {
  const checkedMs = typeof lastSuccess === 'string' ? Date.parse(lastSuccess) : NaN;
  const ageMs = nowMs - checkedMs;
  if (!Number.isFinite(checkedMs) || !Number.isFinite(ageMs) || ageMs < 0) return 'unknown';
  return ageMs <= 30000 ? 'fresh' : 'stale';
}

export function publicPttDayFreshness(threads, stateRows, nowMs = Date.now()) {
  if (!Array.isArray(threads) || threads.length === 0) return 'unknown';
  const states = new Map((stateRows || []).map(row => [row.aid, row.last_success_at]));
  const grades = threads.map(row => publicPttFreshness(states.get(row.aid) ?? null, nowMs));
  return grades.includes('unknown') ? 'unknown'
    : grades.includes('stale') ? 'stale' : 'fresh';
}

function taipeiDayParts(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA',{
    timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(new Date(nowMs));
  const out=Object.fromEntries(parts.filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
  const today=`${out.year}-${out.month}-${out.day}`;
  const noonUtc=new Date(today+'T04:00:00Z');
  const previous=new Date(noonUtc.getTime()-86400000).toISOString().slice(0,10);
  return {today,previous};
}

// Opt-in rolling window. The ordinary writer appends pushes (including late
// arrivals) and enriches existing IDs in place. This is a short-lived insert
// watermark, not a durable history cursor. Clients periodically rebase for edits.
// Capture the ceiling BEFORE the snapshot: concurrent inserts may be delivered
// twice, never skipped. The client deduplicates by push_id.
async function tailRead(u, db, days, limit, cache = defaultEdgeCache()) {
  if (u.searchParams.get('tail') !== '1') return {};
  const prefix = (days.length === 2 ? 'r' : 't') + '.' + days[0] + '.' + limit + '.';
  const token = u.searchParams.get('since') || '';
  const value = token.startsWith(prefix) ? token.slice(prefix.length) : '';
  const hasValidFrom = /^\d{1,16}$/.test(value);
  const from = hasValidFrom ? Number(value) : NaN;
  const maxDelta = Math.min(limit, TAIL_DELTA_CAP);

  // Fast path: serve incremental polls from the 20s shared edge-cached tail head
  // (0 D1 reads when multiple users/tabs poll within the same 20s window).
  if (hasValidFrom && cache) {
    const head = await readSharedTailHead(db, cache, days);
    if (head && from <= head.top && head.top - from <= maxDelta && from >= head.minRowid) {
      const snapshot = { tail_cursor: prefix + head.top };
      const pushes = from === head.top ? [] : head.rows
        .filter(r => r._rowid > from && (r.day === days[0] || r.day === days.at(-1)))
        .map(row => Object.fromEntries(keys.map(k => [k, row[k] ?? null])));
      return { ...snapshot, schema_version: 'ptt-tail-delta-v1', base_cursor: token, pushes };
    }
    if (head && (from > head.top || head.top - from > maxDelta)) {
      return { tail_cursor: prefix + head.top };
    }
  }

  const ceiling = await db.prepare('SELECT rowid AS top_id FROM ptt_pushes ORDER BY rowid DESC LIMIT 1').first();
  const top = ceiling?.top_id ?? 0;
  if (!Number.isSafeInteger(top) || top < 0) return {};
  const snapshot = {tail_cursor:prefix + top};
  // A large gap/reconnect costs at most one fresh window. Bound the actual
  // rowid range even if every insertion belongs to a different day.
  if (!hasValidFrom || from > top || top-from > maxDelta) return snapshot;
  let pushes = [];
  if (top > from) {
    const sql = 'SELECT '+select+' FROM ptt_pushes NOT INDEXED WHERE rowid>? AND rowid<=? AND day IN (?,?)';
    const result = await db.prepare(sql).bind(from,top,days[0],days.at(-1)).all();
    pushes = result.results;
    if (!Array.isArray(pushes)) throw Error('Missing tail results');
  }
  return {...snapshot, schema_version:'ptt-tail-delta-v1', base_cursor:token, pushes};
}

export async function handlePttRecentRead(request, db, {nowMs=Date.now(),cache=defaultEdgeCache()}={}) {
  const u=new URL(request.url);
  if(u.pathname!=='/v1/ptt/recent') return null;
  const limit=Number(u.searchParams.get('limit')||'1000');
  if(!Number.isInteger(limit)||limit<1||limit>1000)
    return json({error:'invalid limit'},400);
  const {today,previous}=taipeiDayParts(nowMs);
  try {
    const sql=`SELECT ${select} FROM ptt_pushes WHERE day=? ORDER BY occurred_at DESC,aid DESC,source_line DESC,push_id DESC LIMIT ?`;
    const tail=await tailRead(u,db,[today,previous],limit,cache);
    const window={kind:'recent-tail',taipei_days:[previous,today]};
    if (tail.base_cursor) return json({...tail,window,day:null,as_of:new Date(nowMs).toISOString()},200,'no-store');
    // Writer enforces Taipei day from UTC occurred_at. If today already
    // proves has_more, no row from yesterday can enter the visible window.
    // Otherwise request only the exact number of rows needed from yesterday.
    const winKey = `${TAIL_HEAD_CACHE_HOST}/v1/ptt/_win-recent?day=${today}&limit=${limit}`;
    const {projected, hasMore} = await readWindowCached(
      db, cache, winKey, [today, previous], limit, recentDesc, cursorTop(tail.tail_cursor),
      async () => {
        const current = await db.prepare(sql).bind(today, limit + 1).all();
        const curRows = current.results || [];
        const priorNeed = limit + 1 - curRows.length;
        const prior = priorNeed <= 0 ? {results:[]} :
          await db.prepare(sql).bind(previous, priorNeed).all();
        const rows = [...curRows, ...(prior.results || [])];
        rows.sort(recentDesc);
        const visible = rows.slice(0, limit).reverse();
        return {
          projected: visible.map(row => Object.fromEntries(keys.map(k => [k, row[k] ?? null]))),
          hasMore: rows.length > limit
        };
      }
    );
    return json({
      schema_version:'public-consumer-v1',
      day:null,
      as_of:new Date(nowMs).toISOString(),
      freshness:{status:'unknown',last_success_at:null},
      completeness:{status:'partial',gap:null},
      checkpoint:null,
      pushes:projected,
      page:{limit,has_more:hasMore,next_checkpoint:null},
      window,...tail
    });
  } catch (_error) {
    return json({error:'PTT source unavailable'},503);
  }
}

export async function handlePttD1Read(request, db, {cache=defaultEdgeCache()}={}) {
  const u = new URL(request.url);
  if (u.pathname === '/v1/ptt/recent') return handlePttRecentRead(request, db, {cache});
  const history = u.pathname === '/v1/ptt/history';
  if (!history && u.pathname !== '/v1/ptt/today') return null;
  const day = u.searchParams.get('day') || '';
  const limit = Number(u.searchParams.get('limit') || (history ? '200' : '300'));
  if (!dayRe.test(day) || new Date(day + 'T00:00:00Z').toISOString().slice(0,10) !== day
      || !Number.isInteger(limit) || limit < 1 || limit > (history ? 200 : 300)) {
    return json({error:'invalid day/limit'}, 400);
  }
  try {
    const isPastDay = day < taipeiDayParts().today;
    const {scope: scopeRows, threads: threadRows} = await readTodayScopeCached(
      db, day, history ? null : cache, isPastDay ? PAST_DAY_SCOPE_TTL_SECONDS : TAIL_HEAD_TTL_SECONDS
    );
    if (!threadRows.length) return json({error:'PTT source unavailable'}, 503);
    const asOf = new Date().toISOString();
    // Keyset cursor is a *last push_id*. Never use it alone as an
    // unverified global ordering cursor: resolve its order tuple first.
    const after = history ? u.searchParams.get('after') : null;
    let anchor = null;
    if (after) {
      anchor = await db.prepare('SELECT occurred_at,aid,source_line,push_id FROM ptt_pushes WHERE day=? AND push_id=?')
        .bind(day, after).first();
      if (!anchor) return json({error:'expired history anchor', gap:true}, 409);
    }
    let sql = `SELECT ${select} FROM ptt_pushes WHERE day=?`;
    const binds = [day];
    if (anchor) {
      sql += ' AND (occurred_at,aid,source_line,push_id)>(?,?,?,?)';
      binds.push(anchor.occurred_at,anchor.aid,anchor.source_line,anchor.push_id);
    }
    sql += ` ORDER BY occurred_at ${history ? 'ASC' : 'DESC'},aid ${history ? 'ASC' : 'DESC'},source_line ${history ? 'ASC' : 'DESC'},push_id ${history ? 'ASC' : 'DESC'} LIMIT ?`;
    binds.push(limit + 1);
    const tail = history ? {} : await tailRead(u,db,[day],limit,cache);
    const required = new Set(threadRows.map(row=>row.aid));
    const evidence = new Map(scopeRows.map(row=>[row.aid,row]));
    const checks = [...required].map(aid=>evidence.get(aid)?.last_success_at ?? null);
    const freshness = publicPttDayFreshness(threadRows, scopeRows);
    const lastSuccess = checks.every(Boolean) ? checks.sort()[0] : null;
    const gap = scopeRows.some(x=>Boolean(x.has_gap));
    if (tail.base_cursor) return json({...tail,day,as_of:asOf,
      freshness:{status:freshness,last_success_at:lastSuccess},
      completeness:{status:'partial',gap}},200,'no-store');
    let projected, hasMore;
    if (history) {
      const got = await db.prepare(sql).bind(...binds).all();
      const raw = got.results || [];
      const visible = raw.slice(0, limit);
      hasMore = raw.length > limit;
      projected = visible.map(row => Object.fromEntries(keys.map(k => [k, row[k] ?? null])));
    } else {
      const winKey = `${TAIL_HEAD_CACHE_HOST}/v1/ptt/_win-today?day=${day}&limit=${limit}`;
      ({projected, hasMore} = await readWindowCached(
        db, cache, winKey, [day], limit, todayDesc, cursorTop(tail.tail_cursor),
        async () => {
          const got = await db.prepare(sql).bind(...binds).all();
          const raw = got.results || [];
          const visible = raw.slice(0, limit).reverse();
          return {
            projected: visible.map(row => Object.fromEntries(keys.map(k => [k, row[k] ?? null]))),
            hasMore: raw.length > limit
          };
        }
      ));
    }
    return json({
      schema_version:'public-consumer-v1', day, as_of:asOf, ...tail,
      freshness:{status:freshness,last_success_at:lastSuccess},
      completeness:{status:'partial',gap},
      checkpoint:null,
      pushes:projected,
      page:{limit,has_more:hasMore,next_checkpoint:history && hasMore && projected.length ? projected.at(-1).push_id : null}
    });
  } catch (_error) {
    return json({error:'PTT source unavailable'},503);
  }
}

// Integration contract for the existing holoviewer-public-api router:
// add a dispatch to this handler only for PTT routes, passing the EXISTING
// env.DB binding to holoviewer-public-v1. No second Worker or DB is created.
export async function handlePttPublicRead(request, env) {
  if (!request || request.method !== 'GET') {
    return new Response(JSON.stringify({error:'method_not_allowed'}), {
      status:405,headers:{'allow':'GET','content-type':'application/json'}
    });
  }
  if (!env?.DB || typeof env.DB.prepare !== 'function') {
    return new Response(JSON.stringify({error:'PTT source unavailable'}), {
      status:503,headers:{'content-type':'application/json'}
    });
  }
  return handlePttD1Read(request, env.DB);
}
