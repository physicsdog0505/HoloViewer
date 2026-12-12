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
