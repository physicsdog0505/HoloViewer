import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import host from './worker_host/index.mjs';
import {withSharedEdgeCache} from './worker_host/today/edge-cache.mjs';

const recent='/v1/ptt/recent?limit=1000';
const today='/v1/ptt/today?day=2026-12-13&limit=300';
const now=Date.parse('2026-12-12T18:10:00Z');
function aidFor(url){
  const [,epoch,suffix]=/M\.(\d+)\.A\.([A-F0-9]{3})/.exec(url);
  const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  const value=(BigInt(epoch)<<12n)|BigInt(parseInt(suffix,16));
  let aid='';
  for(let index=7;index>=0;index--)aid+=alphabet[Number((value>>BigInt(index*6))&63n)];
  return aid;
}
function setup(t){
  t.mock.timers.enable({apis:['Date'],now});
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  for(const file of ['d1_migrations/0001_canonical_ptt.sql','direct/schema.sql'])
    db.exec(readFileSync(new URL(file,import.meta.url),'utf8'));
  db.exec("INSERT INTO ptt_threads(day,aid) VALUES ('2026-12-13','a')");
  db.exec("INSERT INTO ptt_pushes(push_id,aid,day,source_line,author,content,occurred_at) VALUES('old','a','2026-12-13',1,'a','fallback','2026-12-12T17:00:00Z')");
  const pushes=Array.from({length:1000},(_,i)=>({
    push_id:'ptt:v1:'+i.toString(16).padStart(64,'0'), aid:'1h78DNdX',source_line:i+1,
    author:'u',kind:'推',content:'測試',floor:i+1,
    occurred_at:i<950?'2026-12-12T15:59:00Z':'2026-12-12T16:01:00Z',
    source_url:'https://www.ptt.cc/bbs/C_Chat/M.1797030743.A.9E1.html'
  }));
  function install(data=pushes,ms=now,checked=now,more=true){
    const payload=JSON.stringify({candidates:data,more});
    const digest=createHash('sha256').update(payload).digest('hex');
    db.prepare('INSERT OR REPLACE INTO ptt_direct_snapshot VALUES(1,?,?,?,?)')
      .run(ms,checked,digest,payload);
  }
  const calls=[];
  const DB={prepare(sql){
    function bind(...args){
      function run(){calls.push(sql);return db.prepare(sql).all(...args)}
      return {first:()=>run()[0]??null,all:()=>({results:run()})};
    }
    return {bind,...bind()};
  }};
  async function get(path,enabled=true){
    calls.length=0;
    const response=await host.fetch(new Request('https://unit.test'+path),
      {DB,PTT_DIRECT_READ:enabled?'true':'false'});
    assert.equal(response.status,200);
    return response.json();
  }
  return {db,get,pushes,install,calls};
}

test('legacy and initial tail read a single row, live today keeps only today and scope',async t=>{
  const f=setup(t);
  f.install();
  for(const path of [recent,recent+'&tail=1']){
    const data=await f.get(path);
    assert.deepEqual(data.pushes,f.pushes);
    assert.equal(data.page.has_more,true);
    assert.equal(f.calls.length,1);
    assert.match(f.calls[0],/ptt_direct_snapshot/);
    assert.equal(data.tail_cursor,undefined);
  }
  const live=await f.get(today+'&tail=1');
  assert.deepEqual(live.pushes,f.pushes.slice(-50));
  assert.equal(live.page.has_more,false);
  assert.equal(live.freshness.status,'unknown');
  assert.ok(!f.calls.some(sql=>sql.includes('FROM ptt_pushes')));
  f.install(f.pushes.map(p=>({...p,occurred_at:'2026-12-12T17:01:00Z'})));
  const full=await f.get(today+'&tail=1');
  assert.equal(full.pushes.length,300);
  assert.equal(full.page.has_more,true);
});

test('flag off, history, non-tail VOD and in-flight cursors retain canonical reads',async t=>{
  const f=setup(t);
  f.install();
  for(const [path,enabled] of [[recent,false],[today,true],
      ['/v1/ptt/history?day=2026-12-13',true],[recent+'&tail=1&since=bad',true]]){
    assert.equal((await f.get(path,enabled)).pushes[0].push_id,'old');
    assert.ok(!f.calls.some(sql=>sql.includes('ptt_direct_snapshot')));
  }
});

test('expired, stale-source, corrupt, duplicate, leaked field or missing table falls back',async t=>{
  const f=setup(t);
  const fallback=async()=>assert.equal((await f.get(recent)).pushes[0].push_id,'old');
  await fallback();
  for(const ms of [now-90001,now+1]){f.install(f.pushes,ms);await fallback()}
  f.install([],now,now,false);await fallback();
  f.install(f.pushes,now,now-300001);await fallback();
  f.install(f.pushes.with(0,f.pushes[1]));await fallback();
  f.install(f.pushes.with(0,{...f.pushes[0],source_record_key:'private'}));await fallback();
  f.db.exec("UPDATE ptt_direct_snapshot SET payload='{'");await fallback();
  f.db.exec('DROP TABLE ptt_direct_snapshot');await fallback();
});

test('rollback separates edge keys, and yesterday expires at Taipei midnight',async t=>{
  const f=setup(t);
  f.install();
  const keys=[];
  const cache={match:async req=>{keys.push(req.url)},put:async()=>{}};
  for(const direct of [false,true,false]){
    await withSharedEdgeCache(new Request('https://unit.test'+recent+'&direct=v1'),
      async()=>Response.json({ok:true}),{cache,direct});
  }
  assert.equal(keys[0],keys[2]);
  assert.notEqual(keys[0],keys[1]);
  t.mock.timers.setTime(Date.parse('2026-12-13T16:00:01Z'));
  f.install(f.pushes,Date.now()-2000);
  assert.equal((await f.get(recent)).pushes[0].push_id,'old');
});

test('100 simultaneous requests coalesce within one Worker isolate',async t=>{
  const f=setup(t);
  f.install();
  let reads=0;
  const {readDirect}=await import('./direct/read.mjs');
  const db={prepare(sql){return {first(){
    reads++;
    return f.db.prepare(sql).get();
  }}}};
  const request=new Request('https://unit.test'+recent+'&tail=1');
  const cache={match:async()=>null,put:async()=>{}};
  const produce=async()=>Response.json(await readDirect(db,now));
  const results=await Promise.all(Array.from({length:100},()=>
    withSharedEdgeCache(request,produce,{direct:true,cache})));
  assert.equal(reads,1);
  assert.equal(results.filter(r=>r.headers.get('x-holoviewer-cache')==='COALESCED').length,99);
  for(const r of results)assert.equal((await r.json()).rows.length,1000);
});

test('Worker applies locale order after receiving the SQL-sized candidate set',async t=>{
  const f=setup(t),candidates=[];
  for(let index=0;index<1001;index++){
    const epoch=1797030743+index;
    const url=`https://www.ptt.cc/bbs/C_Chat/M.${epoch}.A.9E1.html`;
    candidates.push({...f.pushes[0],source_line:index+1,source_url:url,aid:aidFor(url),
      push_id:'ptt:v1:'+(index+2000).toString(16).padStart(64,'0'),
      occurred_at:'2026-12-12T17:02:00Z'});
  }
  f.install(candidates);
  const expected=candidates.slice().sort((a,b)=>b.occurred_at.localeCompare(a.occurred_at)||
    b.aid.localeCompare(a.aid)||b.source_line-a.source_line||b.push_id.localeCompare(a.push_id))
    .slice(0,1000).reverse();
  assert.deepEqual((await f.get(recent)).pushes,expected);
});
