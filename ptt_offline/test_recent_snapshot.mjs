import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import host from './worker_host/index.mjs';
import {materializer} from './recent_snapshot/build.mjs';
import {READ,delta,MAX_AGE_MS,REBUILD_MS} from './recent_snapshot/read.mjs';

const day='2026-12-12',yesterday='2026-12-11';
const initial=Date.parse(day+'T10:00:00Z');
const route='/v1/ptt/recent?limit=1000';
function fixture(t){
  let now=initial;
  t.mock.timers.enable({apis:['Date'],now});
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const migrate=file=>db.exec(readFileSync(new URL(file,import.meta.url),'utf8'));
  migrate('d1_migrations/0001_canonical_ptt.sql');
  db.exec("INSERT INTO ptt_threads(day,aid) VALUES ('2026-12-12','a')");
  const put=db.prepare(`INSERT INTO ptt_pushes
    (day,push_id,source_line,occurred_at,author,content,aid,source_record_key)
    VALUES (?,?,?,?,'demo',?,?,'MUST_NOT_BE_PUBLIC')`);
  let i=0;
  function add(n,d=day,time='09:30:00',content='推文'){
    while(n-->0)put.run(d,'id'+(++i),i,d+'T'+time+'Z',content,i%2?'Z':'a');
  }
  const calls=[];
  function run(sql,args){
    const rows=db.prepare(sql).all(...args);
    calls.push({sql,count:rows.length});
    return rows;
  }
  const query=(sql,args)=>run(sql,args.map(String));
  const DB={prepare(sql){
    const bind=(...args)=>({first:()=>run(sql,args)[0]??null,all:()=>({results:run(sql,args)})});
    return {bind,...bind()};
  }};
  async function get(enabled,path=route){
    calls.length=0;
    const env={DB,PTT_RECENT_SNAPSHOT_READ:enabled?'true':'false'};
    const response=await host.fetch(new Request('https://example.test'+path),env);
    assert.equal(response.status,200);
    const body=await response.text();
    assert.ok(!body.includes('MUST_NOT_BE_PUBLIC'));
    return JSON.parse(body);
  }
  async function parity(hit){
    const reference=await get(false);
    assert.ok(!calls.some(c=>c.sql===READ));
    assert.deepEqual(await get(true),reference);
    assert.equal(calls.some(c=>c.sql.includes('ORDER BY occurred_at DESC')), !hit);
    return reference;
  }
  return {add,db,calls,query,get,parity,advance:ms=>t.mock.timers.tick(ms),
    install:()=>migrate('recent_snapshot/0001_recent_snapshot.sql'),
    tick:materializer(query,{apply:true})};
}

test('disabled, missing, empty, corrupt or expired snapshot falls back to the original query',async t=>{
  const f=fixture(t);
  f.add(4);
  await f.parity(false);
  f.install();await f.parity(false);
  await f.tick();await f.parity(true);
  f.db.exec("UPDATE ptt_recent_snapshot SET payload='{}'");
  await f.parity(false);
  f.advance(1000);
  await materializer(f.query,{apply:true})();
  f.advance(MAX_AGE_MS+1);
  await f.parity(false);
});

test('today/yesterday, same-second ties, late arrivals, 1000 boundary and midnight',async t=>{
  const f=fixture(t);
  f.install();f.add(1200,yesterday);f.add(999);
  await f.tick();await f.parity(true);
  f.add(1);await f.parity(true);
  f.advance(1000);await f.tick();await f.parity(true);
  f.add(1,day,'09:29:59');await f.parity(true);
  f.advance(1000);await f.tick();await f.parity(true);
  f.advance(6*3600000);
  await f.parity(false);
  f.add(2,'2026-12-13','00:02:00');
  await f.tick();await f.parity(true);
});

test('preview never writes; idle ticks skip writes; small deltas avoid full reads; large gaps fail over',async t=>{
  const f=fixture(t);
  f.install();f.add(1111);
  assert.equal((await materializer(f.query)()).status,'preview');
  assert.ok(f.calls.every(c=>c.sql.startsWith('SELECT')));
  await f.tick();f.calls.length=0;
  f.advance(10000);
  assert.equal((await f.tick()).status,'unchanged');
  assert.deepEqual(f.calls.map(c=>c.count),[1]);
  f.add(5);await f.parity(true);
  assert.deepEqual(f.calls.map(c=>c.count),[1,5]);
  f.calls.length=0;
  await f.tick();
  assert.deepEqual(f.calls.map(c=>c.count),[1,5,1]);
  f.add(101);await f.parity(false);
  f.advance(10000);await f.tick();await f.parity(true);
  f.add(1100);f.advance(10000);
  assert.equal((await f.tick()).reset,true);
  await f.parity(true);
  for(const [sql,args,pattern] of [[READ,[day],/SEARCH ptt_recent_snapshot USING INTEGER PRIMARY KEY/],
    [delta,[2,10,day,yesterday],/SEARCH ptt_pushes USING INTEGER PRIMARY KEY .*rowid>.*rowid</]]){
    const plan=f.db.prepare('EXPLAIN QUERY PLAN '+sql).all(...args).map(r=>r.detail).join(' ');
    assert.match(plan,pattern);
    assert.doesNotMatch(plan,/SCAN ptt_pushes/);
  }
});

test('in-flight insert rejects stale writer, older process cannot overwrite, rebase reflects edits',async t=>{
  const f=fixture(t);
  f.install();f.add(3);
  const raced=materializer((sql,args)=>{
    if(sql.startsWith('INSERT'))f.add(1);
    return f.query(sql,args);
  },{apply:true});
  assert.equal((await raced()).status,'superseded');
  await f.parity(false);
  f.advance(10000);await f.tick();
  assert.equal((await materializer(f.query,{apply:true})(initial)).status,'superseded');
  f.db.exec("UPDATE ptt_pushes SET floor=11 WHERE push_id='id1'");
  f.advance(REBUILD_MS);
  await f.tick();
  assert.equal((await f.parity(true)).pushes.find(r=>r.push_id==='id1').floor,11);
});

test('no effect on cursor, smaller windows, today or history; oversize never written',async t=>{
  const f=fixture(t);
  f.install();f.add(2);await f.tick();
  for(const path of [route+'&tail=1',route+'&since=old','/v1/ptt/recent?limit=25',
    '/v1/ptt/today?day='+day,'/v1/ptt/history?day='+day]){
    const original=await f.get(false,path);
    assert.deepEqual(await f.get(true,path),original);
    assert.ok(!f.calls.some(c=>c.sql===READ));
  }
  f.add(1000,day,'09:31:00','推'.repeat(650));
  f.advance(1000);f.calls.length=0;
  await assert.rejects(f.tick(),/storage budget/);
  assert.ok(!f.calls.some(c=>c.sql.startsWith('INSERT')));
});

import {runOwner} from './recent_snapshot/owner.mjs';
import {withSharedEdgeCache} from './worker_host/today/edge-cache.mjs';

test('owner CLI requires explicit mode, limits cycles and never writes in preview',async t=>{
  const f=fixture(t);
  f.install();f.add(5);
  const env={CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'fake'};
  const reports=[];
  async function mock(url,options){
    assert.equal(new URL(url).hostname,'api.cloudflare.com');
    assert.equal(options.redirect,'error');
    const {sql,params}=JSON.parse(options.body);
    const results=f.query(sql,params);
    return Response.json({success:true,result:[{success:true,results,
      meta:{rows_read:results.length,rows_written:Number(sql.startsWith('INSERT'))}}]});
  }
  const run=args=>runOwner(args,env,mock,line=>reports.push(JSON.parse(line)));
  for(const args of [[],['--write-snapshot','1441'],['--preview','0'],['--preview','2','extra']])
    await assert.rejects(run(args),/usage/);
  assert.equal(f.calls.length,0);
  await run(['--preview','1']);
  assert.equal(reports[0].writes,0);
  assert.ok(f.calls.every(c=>c.sql.startsWith('SELECT')));
  await run(['--write-snapshot','1']);
  assert.equal(reports[1].writes,1);
  await f.parity(true);
});

test('flag rollback uses the old edge key even with a client snapshot parameter',async()=>{
  const keys=[];
  const cache={match:async r=>{keys.push(r.url)},put:async()=>{}};
  for(const recentSnapshot of [false,true,false]){
    await withSharedEdgeCache(new Request('https://example.test'+route+'&snapshot=v1'),
      async()=>Response.json({ok:true}),{cache,recentSnapshot});
  }
  assert.equal(keys.length,3);
  assert.equal(keys[0],keys[2]);
  assert.notEqual(keys[0],keys[1]);
});
