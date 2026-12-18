import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

import {readToday} from './worker_host/today/store.mjs';

const roster='today-scope-fixture';
const channel='UC'+'A'.repeat(22);
const now=new Date('2026-11-05T06:30:00Z'); // 2026-11-05 14:30 Asia/Taipei

function makeDb(){
 const raw=new DatabaseSync(':memory:');
 let todaySql='';
 let todayArgs=[];
 raw.exec(readFileSync(new URL('./worker_host/today/0002_today_canonical.sql',import.meta.url),'utf8'));
 raw.exec(readFileSync(new URL('./worker_host/today/0004_today_read_indexes.sql',import.meta.url),'utf8'));
 raw.exec(`CREATE TABLE public_catalog (
   video_id TEXT PRIMARY KEY, channel_id TEXT, avatar_url TEXT,
   actual_start TEXT, scheduled_start TEXT
 )`);
 raw.prepare(`INSERT INTO public_today_catalog_meta
   (singleton,roster_version,last_success_at,expected_channels,scanned_channels,gap)
   VALUES(1,?,?,1,1,0)`).run(roster,'2026-11-05T06:29:00Z');
 raw.prepare(`INSERT INTO public_today_approved_channels
   (channel_id,roster_version,activated_at,channel_group) VALUES(?,?,?,'hololive')`)
   .run(channel,roster,'2026-11-05T00:00:00Z');
 const insert=raw.prepare(`INSERT INTO public_today_canonical
   (video_id,publisher_channel_id,roster_version,channel_group,title,channel_name,lifecycle_state,
    lifecycle_observed_at,checked_at,scheduled_start,actual_start,actual_end,source_label,source_checksum)
   VALUES(?,?,?,'hololive',?,'Fixture',?,?,?,?,?,?,'YouTube','fixture')`);
 function add({id,state,observed,checked=observed,scheduled=null,start=null,end=null}){
  insert.run(id,channel,roster,id,state,observed,checked,scheduled,start,end);
 }
 function prepared(sql,args=[]){
  return {
   bind(...next){return prepared(sql,next)},
   async first(){return raw.prepare(sql).get(...args)??null},
   async all(){
    if(sql.includes('FROM public_today_canonical')){
     todaySql=sql;
     todayArgs=args;
    }
    return {results:raw.prepare(sql).all(...args)};
   }
  };
 }
 return {
  raw,add,
  db:{prepare(sql){return prepared(sql)}},
  todayPlan(){return raw.prepare('EXPLAIN QUERY PLAN '+todaySql).all(...todayArgs)}
 };
}



test('fresh checked_at keeps live visible when lifecycle observation is old',async()=>{
 const fixture=makeDb();
 const testNow=new Date('2026-11-05T08:00:00Z');

 fixture.add({
  id:'freshcheck1',
  state:'live',
  observed:'2026-11-05T06:00:00Z',
  checked:'2026-11-05T07:55:00Z',
  start:'2026-11-05T06:00:00Z'
 });

 try{
  const result=await readToday(fixture.db,{day:'2026-11-05',now:testNow});
  const stream=result.streams.find(row=>row.video_id==='freshcheck1');

  assert.ok(stream,'fresh checked_at live stream must remain visible');
  assert.equal(stream.lifecycle_state,'live');
  assert.equal(stream.stale,false);

  // Durable fact timestamp remains the old lifecycle observation.
  assert.equal(stream.observed_at,'2026-11-05T06:00:00Z');
 }finally{
  fixture.raw.close();
 }
});

test('Today read scopes ended to Taipei day while preserving cross-midnight and live/upcoming eligibility',async()=>{
 const fixture=makeDb();
 fixture.add({
  id:'todayended1',state:'ended',observed:'2026-11-05T05:10:00Z',
  start:'2026-11-05T03:00:00Z',end:'2026-11-05T05:00:00Z'
 });
 fixture.add({
  id:'crossnight1',state:'ended',observed:'2026-11-05T00:20:00Z',
  start:'2026-11-04T15:30:00Z',end:'2026-11-04T16:10:00Z'
 });
 fixture.add({
  id:'oldended001',state:'ended',observed:'2026-11-05T05:30:00Z',
  start:'2026-08-08T12:00:00Z',end:'2026-08-08T14:00:00Z'
 });
 fixture.add({
  id:'overlong001',state:'ended',observed:'2026-11-05T05:40:00Z',
  start:'2026-11-03T15:00:00Z',end:'2026-11-04T17:00:00Z'
 });
 fixture.add({
  id:'livestream1',state:'live',observed:'2026-11-05T06:20:00Z',
  start:'2026-11-04T15:30:00Z'
 });
 fixture.add({
  id:'upcoming001',state:'upcoming',observed:'2026-11-05T06:20:00Z',
  scheduled:'2026-11-05T09:00:00Z'
 });
 try{
  const result=await readToday(fixture.db,{day:'2026-11-05',now});
  const byId=new Map(result.streams.map(row=>[row.video_id,row]));
  assert.equal(byId.get('todayended1')?.lifecycle_state,'ended');
  assert.equal(byId.get('crossnight1')?.lifecycle_state,'ended');
  assert.equal(byId.has('oldended001'),false);
  assert.equal(byId.has('overlong001'),false);
  assert.equal(byId.get('livestream1')?.lifecycle_state,'live');
  assert.equal(byId.get('upcoming001')?.lifecycle_state,'upcoming');
  assert.deepEqual([...byId.keys()].sort(),[
   'crossnight1','livestream1','todayended1','upcoming001'
  ]);
  const plan=fixture.todayPlan().map(row=>String(row.detail));
  assert.equal(plan.some(detail=>detail.includes('public_today_canonical_ended_at')),true,plan.join('\n'));
  assert.equal(plan.some(detail=>detail.includes('public_today_canonical_started_at')),true,plan.join('\n'));
  assert.equal(plan.some(detail=>detail.includes('public_today_canonical_scheduled_at')),true,plan.join('\n'));
  assert.equal(plan.some(detail=>detail==='SCAN public_today_canonical'),false,plan.join('\n'));
 }finally{
  fixture.raw.close();
 }
});

test('overnight Taipei window (00:00-05:59) preserves previous evening ended streams until 06:00 rollover',async()=>{
 const fixture=makeDb();
 // 2026-11-05 22:00 Asia/Taipei = 2026-11-05T14:00:00Z
 fixture.add({
  id:'eveended001',state:'ended',observed:'2026-11-05T14:05:00Z',
  start:'2026-11-05T10:00:00Z',end:'2026-11-05T14:00:00Z'
 });
 try{
  // At 2026-11-06 01:24 Asia/Taipei (2026-11-05T17:24:00Z), previous evening ended stream stays visible
  const overnightRes=await readToday(fixture.db,{day:'2026-11-06',now:new Date('2026-11-05T17:24:00Z')});
  assert.equal(overnightRes.completeness.overnight,true);
  assert.ok(overnightRes.streams.some(r=>r.video_id==='eveended001'),'evening ended stream must stay visible before 06:00');
  // At 2026-11-06 06:05 Asia/Taipei (2026-11-05T22:05:00Z), rolls over cleanly
  const morningRes=await readToday(fixture.db,{day:'2026-11-06',now:new Date('2026-11-05T22:05:00Z')});
  assert.equal(morningRes.completeness.overnight,false);
  assert.equal(morningRes.streams.some(r=>r.video_id==='eveended001'),false,'previous evening ended stream clears at 06:00');
 }finally{
  fixture.raw.close();
 }
});
