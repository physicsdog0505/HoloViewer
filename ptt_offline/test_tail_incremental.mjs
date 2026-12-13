import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import host from './worker_host/index.mjs';
import {buildPublicCachePolicy} from './worker_host/today/edge-cache.mjs';

const today='2026-12-12',prev='2026-12-11';
const recent='/v1/ptt/recent?limit=1000',live='/v1/ptt/today?day='+today+'&limit=300';
const request=path=>new Request('https://fixture.example'+path);
function setup(t){
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('./d1_migrations/0001_canonical_ptt.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO ptt_threads(day,aid) VALUES ('2026-12-12','a')");
 t.after(()=>db.close());
 t.mock.method(Date,'now',()=>Date.parse(today+'T08:00:00Z'));
 const insert=db.prepare('INSERT INTO ptt_pushes (push_id,aid,day,source_line,author,content,occurred_at) VALUES (?,?,?,?,?,?,?)');
 const add=(i,day=today,time='10:00:00')=>insert.run('p'+i,'a',day,i,'anon','line',day+'T'+time+'Z');
 const logs=[];
 const DB={prepare(sql){
  function bind(...args){
   function run(){
    const rows=db.prepare(sql).all(...args);
    logs.push({sql,args,n:rows.length,plan:db.prepare('EXPLAIN QUERY PLAN '+sql).all(...args).map(r=>r.detail).join(' ')});
    return rows;
   }
   return {all:()=>({results:run()}),first:()=>run()[0]??null};
  }
  return {bind,...bind()};
 }};
 async function get(path){
  logs.length=0;
  const response=await host.fetch(request(path),{DB});
  assert.equal(response.status,200);
  const body=await response.json();
  if(body.base_cursor)assert.equal(response.headers.get('cache-control'),'no-store');
  return body;
 }
 return {add,get,logs,db};
}

test('real SQLite and composed Worker: recent, idle, delayed and same-second inserts, reconnect',async t=>{
 const {add,get,logs}=setup(t);
 for(let i=1;i<=1200;i++){add(i,prev);add(1200+i)}
 const full=await get(recent+'&tail=1');
 assert.equal(full.pushes.length,1000);
 assert.equal(full.page.has_more,true);
 assert.deepEqual(logs.map(l=>l.n),[1,1001]);
 assert.match(logs[1].plan,/idx_ptt_pushes_day_order/);
 const url=recent+'&tail=1&since='+full.tail_cursor;
 const idle=await get(url);
 assert.equal(idle.schema_version,'ptt-tail-delta-v1');
 assert.deepEqual(idle.pushes,[]);
 assert.deepEqual(logs.map(l=>l.n),[1]);
 add(2401);add(2402,today,'09:59:59');add(2403,'2026-12-10');
 const delta=await get(url);
 assert.deepEqual(delta.pushes.map(r=>r.push_id),['p2401','p2402']);
 assert.match(logs[1].plan,/SEARCH ptt_pushes USING INTEGER PRIMARY KEY .*rowid>.*rowid</);
 assert.equal(delta.base_cursor,full.tail_cursor);
 for(let i=2500;i<3600;i++)add(i);
 const reset=await get(url);
 assert.equal(reset.schema_version,'public-consumer-v1');
 assert.deepEqual(reset.pushes,(await get(recent)).pushes);
});

test('yesterday supplies carry, exactly-full has_more, day change and invalid cursor reset',async t=>{
 const {add,get,logs}=setup(t);
 const path='/v1/ptt/recent?limit=2&tail=1';
 add(1,prev);add(2);
 const first=await get(path);
 assert.deepEqual(first.pushes.map(r=>r.push_id),['p1','p2']);
 assert.equal(first.page.has_more,false);
 add(3);
 assert.equal((await get(path)).page.has_more,true);
 assert.equal(logs.at(-1).args.at(-1),1);
 for(const cursor of ['oops',first.tail_cursor.replace(today,prev),first.tail_cursor.replace('.2.','.5.'),'r.'+today+'.2.999']){
  assert.equal((await get(path+'&since='+cursor)).schema_version,'public-consumer-v1');
 }
});

test('today retains freshness and gaps; legacy, history, limit and cache isolation',async t=>{
 const {add,get,db}=setup(t);
 add(1);
 const full=await get(live+'&tail=1');
 db.exec("INSERT INTO ptt_provider_state(day,aid,has_gap) VALUES ('2026-12-12','a',1)");
 const path=live+'&tail=1&since='+full.tail_cursor;
 const delta=await get(path);
 assert.equal(delta.completeness.gap,true);
 assert.equal(delta.freshness.status,'unknown');
 assert.deepEqual(delta.pushes,[]);
 assert.equal((await get(live)).tail_cursor,undefined);
 assert.equal((await get('/v1/ptt/history?day='+today+'&tail=1')).tail_cursor,undefined);
 assert.equal(buildPublicCachePolicy(request(path)),null);
 assert.notEqual(buildPublicCachePolicy(request(live)).key,buildPublicCachePolicy(request(live+'&tail=1')).key);
 assert.equal((await get(recent+'&tail=1&since='+full.tail_cursor)).base_cursor,undefined);
});

test('phase2: 250-push burst stays incremental (cap 500) and shared edge tail-head serves multi-cursor polls with 0 D1 reads',async t=>{
 const {add,get,db}=setup(t);
 for(let i=1;i<=600;i++)add(i);
 const full=await get(recent+'&tail=1');
 for(let i=601;i<=850;i++)add(i);
 const burst=await get(recent+'&tail=1&since='+full.tail_cursor);
 assert.equal(burst.schema_version,'ptt-tail-delta-v1');
 assert.equal(burst.pushes.length,250);
 const {handlePttRecentRead}=await import('./d1_worker_routes.js');
 const store=new Map();
 const fakeCache={
  async match(req){const v=store.get(req.url);return v?v.clone():undefined;},
  async put(req,res){store.set(req.url,res.clone());}
 };
 let sqlCount=0;
 const countedDB={prepare(sql){
  function bind(...args){
   function run(){sqlCount++;return db.prepare(sql).all(...args);}
   return {all:()=>({results:run()}),first:()=>run()[0]??null};
  }
  return {bind,...bind()};
 }};
 const r1=await handlePttRecentRead(request(recent+'&tail=1&since=r.'+today+'.1000.800'),countedDB,{cache:fakeCache});
 const b1=await r1.json();
 assert.equal(b1.pushes.length,50);
 const afterFirst=sqlCount;
 assert.equal(afterFirst,2);
 for(const [from,expectedLen] of [[840,10],[850,0],[700,150]]){
  const r=await handlePttRecentRead(request(recent+'&tail=1&since=r.'+today+'.1000.'+from),countedDB,{cache:fakeCache});
  const b=await r.json();
  assert.equal(b.schema_version,'ptt-tail-delta-v1');
  assert.equal(b.pushes.length,expectedLen);
 }
 assert.equal(sqlCount,afterFirst);
});

test('phase2: idle websub scheduled tick skips public_today_approved_channels and roster cache invalidates on version change',async t=>{
 const {loadApprovedTodayRoster,mountTodayWebSubOnWorker}=await import('./worker_host/today/websub-runtime.mjs');
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('./worker_host/today/0002_today_canonical.sql',import.meta.url),'utf8'));
 db.exec(readFileSync(new URL('./worker_host/today/websub-event-queue.PROPOSED.sql',import.meta.url),'utf8'));
 db.exec("INSERT INTO public_today_catalog_meta(singleton,roster_version,expected_channels,scanned_channels,gap) VALUES (1,'v1',2,2,0)");
 db.exec("INSERT INTO public_today_approved_channels(channel_id,roster_version,activated_at,channel_group) VALUES ('UC1111111111111111111111','v1','2026-12-12T00:00:00Z','hololive'),('UC2222222222222222222222','v1','2026-12-12T00:00:00Z','hololive')");
 t.after(()=>db.close());
 let approvedReads=0;
 const DB={prepare(sql){
  function bind(...args){
   function run(){
    if(sql.includes('public_today_approved_channels'))approvedReads++;
    return db.prepare(sql).all(...args);
   }
   return {all:()=>({results:run()}),first:()=>run()[0]??null};
  }
  return {bind,...bind()};
 }};
 const worker=mountTodayWebSubOnWorker({async fetch(){return new Response('ok')}});
 const out=await worker.scheduled(
  {scheduledTime:Date.parse('2026-12-12T08:05:00Z')},
  {DB,TODAY_WEBSUB_PROCESS_ENABLED:'true',YOUTUBE_API_KEY:'test-key'},
  {}
 );
 assert.equal(out.websub.processing.status,'idle');
 assert.equal(approvedReads,0);
 const r1=await loadApprovedTodayRoster(DB);
 const r2=await loadApprovedTodayRoster(DB);
 assert.equal(r1.version,'v1');
 assert.equal(r2.channels.length,2);
 assert.equal(approvedReads,1);
 db.exec("UPDATE public_today_catalog_meta SET roster_version='v2' WHERE singleton=1");
 db.exec("UPDATE public_today_approved_channels SET roster_version='v2'");
 const r3=await loadApprovedTodayRoster(DB);
 assert.equal(r3.version,'v2');
 assert.equal(approvedReads,2);
});

test('phase3: exact prior-day remainder bound and watermark-validated window cache with delta merge',async t=>{
 const {add,get,logs,db}=setup(t);
 // 1. Partial today (3 rows) + yesterday (10 rows) with limit=5 should query only 5+1-3 = 3 rows from yesterday.
 for(let i=1;i<=10;i++)add(i,prev);
 for(let i=11;i<=13;i++)add(i,today);
 const partial=await get('/v1/ptt/recent?limit=5&tail=1');
 assert.equal(partial.pushes.length,5);
 assert.equal(partial.page.has_more,true);
 assert.equal(logs.at(-1).args[0],prev);
 assert.equal(logs.at(-1).args[1],3);

 // 2. Watermark-validated window cache: unchanged top skips full scan; small delta merges without full scan.
 const {handlePttRecentRead,handlePttD1Read}=await import('./d1_worker_routes.js');
 const store=new Map();
 const fakeCache={
  async match(req){const v=store.get(req.url);return v?v.clone():undefined;},
  async put(req,res){store.set(req.url,res.clone());}
 };
 const sqlLogs=[];
 const trackedDB={prepare(sql){
  function bind(...args){
   function run(){
    const rows=db.prepare(sql).all(...args);
    sqlLogs.push({sql,args,n:rows.length});
    return rows;
   }
   return {all:()=>({results:run()}),first:()=>run()[0]??null};
  }
  return {bind,...bind()};
 }};

 // Cold full read populates _win-recent and preserves tail_cursor
 const r1=await (await handlePttRecentRead(request('/v1/ptt/recent?limit=5&tail=1'),trackedDB,{cache:fakeCache})).json();
 assert.equal(r1.pushes.length,5);
 assert.ok(r1.tail_cursor);
 assert.equal(sqlLogs.filter(l=>l.sql.includes('ORDER BY occurred_at DESC')).length,2);

 // Second call with unchanged top (even from legacy non-tail client): 0 full-window scans!
 sqlLogs.length=0;
 const r2=await (await handlePttRecentRead(request('/v1/ptt/recent?limit=5'),trackedDB,{cache:fakeCache})).json();
 assert.deepEqual(r2.pushes,r1.pushes);
 assert.equal(r2.page.has_more,r1.page.has_more);
 assert.equal(sqlLogs.filter(l=>l.sql.includes('ORDER BY occurred_at DESC')).length,0);
 assert.equal(sqlLogs.reduce((s,l)=>s+l.n,0),1);

 // Add 2 new pushes (one delayed) -> delta merge with 0 full-window scans, exact parity with raw SQL
 add(14,today,'10:05:00');
 add(15,today,'09:59:59');
 sqlLogs.length=0;
 const r3=await (await handlePttRecentRead(request('/v1/ptt/recent?limit=5&tail=1'),trackedDB,{cache:fakeCache})).json();
 assert.ok(r3.tail_cursor && r3.tail_cursor!==r1.tail_cursor);
 assert.equal(sqlLogs.filter(l=>l.sql.includes('ORDER BY occurred_at DESC')).length,0);
 const raw3=await get('/v1/ptt/recent?limit=5');
 assert.deepEqual(r3.pushes,raw3.pushes);
 assert.equal(r3.page.has_more,raw3.page.has_more);

 // Same watermark-validated cache for /v1/ptt/today
 sqlLogs.length=0;
 const t1=await (await handlePttD1Read(request('/v1/ptt/today?day='+today+'&limit=3&tail=1'),trackedDB,{cache:fakeCache})).json();
 assert.equal(t1.pushes.length,3);
 assert.ok(t1.tail_cursor);
 sqlLogs.length=0;
 const t2=await (await handlePttD1Read(request('/v1/ptt/today?day='+today+'&limit=3&tail=1'),trackedDB,{cache:fakeCache})).json();
 assert.deepEqual(t2.pushes,t1.pushes);
 assert.equal(sqlLogs.filter(l=>l.sql.includes('ORDER BY occurred_at DESC')).length,0);
 add(16,today,'10:06:00');
 sqlLogs.length=0;
 const t3=await (await handlePttD1Read(request('/v1/ptt/today?day='+today+'&limit=3&tail=1'),trackedDB,{cache:fakeCache})).json();
 assert.equal(sqlLogs.filter(l=>l.sql.includes('ORDER BY occurred_at DESC')).length,0);
 const rawT3=await get('/v1/ptt/today?day='+today+'&limit=3');
 assert.deepEqual(t3.pushes,rawT3.pushes);
 assert.equal(t3.page.has_more,rawT3.page.has_more);
});
