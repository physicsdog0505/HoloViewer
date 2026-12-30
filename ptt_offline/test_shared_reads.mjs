import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handlePttD1Read,handlePttRecentRead} from './d1_worker_routes.js';
import {readDirect} from './direct/read.mjs';

const day='2026-12-13', yesterday='2026-12-12';
const nowMs=Date.parse(day+'T03:00:00Z');
const today='/v1/ptt/today?day='+day+'&tail=1&limit=300&since=t.'+day+'.300.';
const recent='/v1/ptt/recent?limit=1000&tail=1&since=r.'+day+'.1000.';
function setup(t) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(readFileSync(new URL('d1_migrations/0001_canonical_ptt.sql',import.meta.url),'utf8'));
  db.prepare("INSERT INTO ptt_threads(day,aid) VALUES(?,'a')").run(day);
  const add=(id,date)=>db.prepare("INSERT INTO ptt_pushes(push_id,day,source_line,occurred_at,aid,content,author) VALUES(?,?,?,?,'a','x','y')")
    .run(String(id),date,id,date+'T01:00:00Z');
  add(1,day); add(2,yesterday); add(3,day);
  const calls=[], store=new Map();
  const cache={match:async r=>store.get(r.url)?.clone(),put:async(r,v)=>store.set(r.url,v.clone())};
  const binding={prepare(sql){
    function bind(...args){
      const all=async()=>{
        calls.push(sql);
        return {results:db.prepare(sql).all(...args)};
      };
      return {all,first:async()=>(await all()).results[0]};
    }
    return {bind,...bind()};
  }};
  async function get(path){
    const req=new Request('https://fixture.invalid'+path);
    const response=await (path.startsWith('/v1/ptt/recent')?handlePttRecentRead:handlePttD1Read)(req,binding,{nowMs,cache});
    assert.equal(response.status,200);
    return (await response.json()).pushes.map(p=>p.push_id);
  }
  return {db,calls,store,add,get,binding,cache};
}

test('today first cannot hide late prior-day rows from recent, including refresh',async t=>{
  const f=setup(t);
  assert.deepEqual(await f.get(today+1),['3']);
  assert.deepEqual(await f.get(recent+1),['2','3']);
  f.store.clear();
  f.add(4,yesterday);
  assert.deepEqual(await f.get(today+3),[]);
  assert.deepEqual(await f.get(recent+3),['4']);
});
test('concurrent distinct cursors share source reads, never their responses',async t=>{
  const f=setup(t);
  const results=await Promise.all(Array.from({length:50},(_,i)=>f.get(today+(i%3+1))));
  results.forEach((rows,i)=>assert.deepEqual(rows,i%3===2?[]:['3']));
  assert.equal(f.calls.length,4);
  assert.deepEqual(await f.get(recent+1),['2','3']);
  assert.equal(f.calls.length,4);
});
test('concurrent snapshot misses share a query, then retry independently of past errors',async()=>{
  let calls=0;
  const db={prepare:()=>({async first(){calls++;throw Error('offline');}})};
  const results=await Promise.all(Array.from({length:50},()=>readDirect(db,nowMs)));
  assert.ok(results.every(x=>x===null));
  assert.equal(calls,1);
  await readDirect(db,nowMs);
  assert.equal(calls,2);
});

test('same snapshot query preserves caller-specific day and expiry checks',async t=>{
  const f=setup(t);
  f.db.exec(readFileSync(new URL('direct/schema.sql',import.meta.url),'utf8'));
  const {createHash}=await import('node:crypto');
  const payload=JSON.stringify({more:false,candidates:[yesterday,day].map((date,i)=>({
    aid:'1h78DNdX',source_url:'https://www.ptt.cc/bbs/C_Chat/M.1797030743.A.9E1.html',
    push_id:'ptt:v1:'+String(i).repeat(64),source_line:i+1,kind:'推',floor:null,
    author:'test',content:'fixture',occurred_at:date+'T01:00:00Z'
  }))});
  f.db.prepare('INSERT INTO ptt_direct_snapshot VALUES(1,?,?,?,?)').run(
    nowMs,nowMs,createHash('sha256').update(payload).digest('hex'),payload);
  const [both,one,expired]=await Promise.all([readDirect(f.binding,nowMs),
    readDirect(f.binding,nowMs,true),readDirect(f.binding,nowMs+90001)]);
  assert.equal(f.calls.length,1);
  assert.equal(both.rows.length,2);
  assert.equal(one.rows.length,1);
  assert.equal(expired,null);
  await readDirect(f.binding,nowMs);
  assert.equal(f.calls.length,2);
});

test('independent bindings never share outstanding reads',async t=>{
  const a=setup(t), b=setup(t);
  b.add(4,day);
  const rows=await Promise.all([a.get(recent+1),b.get(recent+1)]);
  assert.deepEqual(rows,[['2','3'],['2','3','4']]);
});

test('missing delta results never advance or poison the shared cursor',async t=>{
  const f=setup(t);
  assert.deepEqual(await f.get(recent+1),['2','3']);
  f.add(4,yesterday);
  f.store.clear();
  const prepare=f.binding.prepare;
  f.binding.prepare=sql=>sql.includes('AS _rowid')
    ? {bind:()=>({all:async()=>({})})} : prepare(sql);
  const response=await handlePttRecentRead(new Request('https://fixture.invalid'+recent+3),
    f.binding,{nowMs,cache:f.cache});
  assert.equal(response.status,503);
  assert.equal(f.store.size,0);
  f.binding.prepare=prepare;
  assert.deepEqual(await f.get(recent+3),['4']);
});
