// #48 production-compatible D1 read routes; not deployed.
// Intended to be mounted into the existing Cloudflare Worker, not a second Worker.
// GET /v1/ptt/today?day=YYYY-MM-DD&limit=300
// GET /v1/ptt/history?day=YYYY-MM-DD&limit=200&after=<push_id>
// GET /v1/ptt/recent?limit=1000
const dayRe = /^\d{4}-\d{2}-\d{2}$/;
const keys = ['push_id','aid','source_line','kind','author','content','occurred_at','floor','source_url'];
const select = keys.join(',');
const json = (body, status = 200, cacheControl = null) => new Response(JSON.stringify(body), {
  status, headers: {
    'content-type':'application/json; charset=utf-8',
    'cache-control': cacheControl ?? (status === 200 ? 'public, max-age=15, s-maxage=15' : 'no-store')
  }
});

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
async function tailRead(u, db, days, limit) {
  if (u.searchParams.get('tail') !== '1') return {};
  const prefix = (days.length === 2 ? 'r' : 't') + '.' + days[0] + '.' + limit + '.';
  const token = u.searchParams.get('since') || '';
  const value = token.startsWith(prefix) ? token.slice(prefix.length) : '';
  const ceiling = await db.prepare('SELECT rowid AS top_id FROM ptt_pushes ORDER BY rowid DESC LIMIT 1').first();
  const top = ceiling?.top_id ?? 0;
  if (!Number.isSafeInteger(top) || top < 0) return {};
  const snapshot = {tail_cursor:prefix + top};
  const from = Number(value);
  // A large gap/reconnect costs at most one fresh window. Bound the actual
  // rowid range even if every insertion belongs to a different day.
  if (!/^\d{1,16}$/.test(value) || from > top || top-from > Math.min(limit,128)) return snapshot;
  let pushes = [];
  if (top > from) {
    const sql = 'SELECT '+select+' FROM ptt_pushes NOT INDEXED WHERE rowid>? AND rowid<=? AND day IN (?,?)';
    const result = await db.prepare(sql).bind(from,top,days[0],days.at(-1)).all();
    pushes = result.results;
    if (!Array.isArray(pushes)) throw Error('Missing tail results');
  }
  return {...snapshot, schema_version:'ptt-tail-delta-v1', base_cursor:token, pushes};
}

export async function handlePttRecentRead(request, db, {nowMs=Date.now()}={}) {
  const u=new URL(request.url);
  if(u.pathname!=='/v1/ptt/recent') return null;
  const limit=Number(u.searchParams.get('limit')||'1000');
  if(!Number.isInteger(limit)||limit<1||limit>1000)
    return json({error:'invalid limit'},400);
  const {today,previous}=taipeiDayParts(nowMs);
  try {
    const sql=`SELECT ${select} FROM ptt_pushes WHERE day=? ORDER BY occurred_at DESC,aid DESC,source_line DESC,push_id DESC LIMIT ?`;
    const tail=await tailRead(u,db,[today,previous],limit);
    const window={kind:'recent-tail',taipei_days:[previous,today]};
    if (tail.base_cursor) return json({...tail,window,day:null,as_of:new Date(nowMs).toISOString()},200,'no-store');
    // Writer enforces Taipei day from UTC occurred_at. If today already
    // proves has_more, no row from yesterday can enter the visible window.
    const current=await db.prepare(sql).bind(today,limit+1).all();
    const prior=current.results.length>limit ? {results:[]} :
      await db.prepare(sql).bind(previous,current.results.length===limit?1:limit+1).all();
    const rows=[...(current.results||[]),...(prior.results||[])];
    rows.sort((a,b)=>b.occurred_at.localeCompare(a.occurred_at)||b.aid.localeCompare(a.aid)||b.source_line-a.source_line||b.push_id.localeCompare(a.push_id));
    const visible=rows.slice(0,limit).reverse();
    const projected=visible.map(row=>Object.fromEntries(keys.map(k=>[k,row[k]??null])));
    return json({
      schema_version:'public-consumer-v1',
      day:null,
      as_of:new Date(nowMs).toISOString(),
      freshness:{status:'unknown',last_success_at:null},
      completeness:{status:'partial',gap:null},
      checkpoint:null,
      pushes:projected,
      page:{limit,has_more:rows.length>limit,next_checkpoint:null},
      window,...tail
    });
  } catch (_error) {
    return json({error:'PTT source unavailable'},503);
  }
}

export async function handlePttD1Read(request, db) {
  const u = new URL(request.url);
  if (u.pathname === '/v1/ptt/recent') return handlePttRecentRead(request, db);
  const history = u.pathname === '/v1/ptt/history';
  if (!history && u.pathname !== '/v1/ptt/today') return null;
  const day = u.searchParams.get('day') || '';
  const limit = Number(u.searchParams.get('limit') || (history ? '200' : '300'));
  if (!dayRe.test(day) || new Date(day + 'T00:00:00Z').toISOString().slice(0,10) !== day
      || !Number.isInteger(limit) || limit < 1 || limit > (history ? 200 : 300)) {
    return json({error:'invalid day/limit'}, 400);
  }
  try {
    const scope = await db.prepare('SELECT aid,last_success_at,has_gap FROM ptt_provider_state WHERE day=? ORDER BY aid')
      .bind(day).all();
    const threads = await db.prepare('SELECT aid FROM ptt_threads WHERE day=? ORDER BY aid').bind(day).all();
    if (!threads.results?.length) return json({error:'PTT source unavailable'}, 503);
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
    const tail = history ? {} : await tailRead(u,db,[day],limit);
    const got = tail.base_cursor ? {results:[]} : await db.prepare(sql).bind(...binds).all();
    const raw = got.results || [];
    // History uses forward paging. Today serves newest N in consumer order.
    const visible = history ? raw.slice(0,limit) : raw.slice(0,limit).reverse();
    const hasMore = raw.length > limit;
    const required = new Set(threads.results.map(row=>row.aid));
    const evidence = new Map((scope.results || []).map(row=>[row.aid,row]));
    const checks = [...required].map(aid=>evidence.get(aid)?.last_success_at ?? null);
    const freshness = publicPttDayFreshness(threads.results, scope.results);
    const lastSuccess = checks.every(Boolean) ? checks.sort()[0] : null;
    const gap = (scope.results || []).some(x=>Boolean(x.has_gap));
    if (tail.base_cursor) return json({...tail,day,as_of:asOf,
      freshness:{status:freshness,last_success_at:lastSuccess},
      completeness:{status:'partial',gap}},200,'no-store');
    const projected = visible.map(row => Object.fromEntries(keys.map(k=>[k,row[k] ?? null])));
    return json({
      schema_version:'public-consumer-v1', day, as_of:asOf, ...tail,
      freshness:{status:freshness,last_success_at:lastSuccess},
      completeness:{status:'partial',gap},
      checkpoint:null,
      pushes:projected,
      page:{limit,has_more:hasMore,next_checkpoint:history && hasMore && visible.length ? visible.at(-1).push_id : null}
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
