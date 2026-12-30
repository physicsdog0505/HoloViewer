// Compare the viewer's timeline math offline. No players, timers or network requests.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const {execFileSync} = require("node:child_process");
const base = process.argv[2] || "4371e099496ed6e765d3cf4ace34b015ad9661c0";
function read(name,old) {
  const path = "site/assets/"+name+".js";
  return old ? execFileSync("git",["show",base+":"+path],{encoding:"utf8"}) : fs.readFileSync(path,"utf8");
}
function load(name,old) {
  const mod={exports:{}};
  new Function("module","globalThis",read(name,old))(mod,{});
  return mod.exports;
}
const versions=[true,false].map(old=>{
  const core=load("viewing-timeline-core",old);
  const adapter=load("viewing-timeline-viewer-adapter",old);
  const src=read("viewer-standalone",old);
  const from=src.indexOf(old?" let defaultMasterMs=0;":"function defaultViewingStart(");
  const to=src.indexOf(old?" try{\n  viewingSession=session;":"function initViewingTimeline(",from);
  assert.ok(from>=0 && to>from);
  const start=new Function("session",src.slice(from,to)+(old?"return defaultMasterMs":"return defaultViewingStart(session)"));
  return {core,adapter,start};
});
const [before,after]=versions;
function fixture(count,length) {
  return {session_id:"test",schema_version:before.core.SCHEMA,absolute_start_ms:1000,
    master_end_ms:1000+length*1500,povs:Array.from({length:count},(_,i)=>({
      pov_id:"p"+i,segments:Array.from({length},(_,j)=>({
        segment_id:"s"+j,video_id:j%3?"abcdefghijk":"lmnopqrstuv",
        master_start_ms:i*50+j*1500,master_end_ms:i*50+j*1500+(j%2?1500:1000),
        source_start_ms:(j%4)*500
      }))
    }))};
}
const session=fixture(4,8);
session.povs.push({pov_id:"empty",segments:[]});
const [a,b]=versions.map(v=>v.adapter.create(session,{timeline:v.core}));
const fallback=after.adapter.create(session,{timeline:before.core});
const sources={p0:"abcdefghijk",p1:"lmnopqrstuv",p2:"xxxxxxxxxxx"};
let samples=0;
for(const time of [-1,0,1,session.master_end_ms,...session.povs.flatMap(p=>p.segments.flatMap(s=>
  [s.master_start_ms-1,s.master_start_ms,s.master_end_ms-1,s.master_end_ms]))]) {
  for(const ctrl of [a,b,fallback])ctrl.setMasterTimeMs(time);
  assert.deepEqual(b.plan(sources),a.plan(sources));
  assert.deepEqual(fallback.plan(sources),a.plan(sources));
  assert.deepEqual(after.core.resolveAll(session,time),session.povs.map(p=>before.core.resolvePov(session,p.pov_id,time)));
  for(const source of [-1,0,499.9,500,999,1500,3001,Infinity]) {
    assert.equal(b.masterFromSource("p0","abcdefghijk",source),a.masterFromSource("p0","abcdefghijk",source));
  }
  samples++;
}
assert.throws(()=>after.core.resolveAll(session,1.5),/master time invalid/);
assert.throws(()=>b.resolution("missing"),/unknown pov/);
session.povs[1].segments[1].master_start_ms=51;
assert.throws(()=>b.plan(),/segment overlap/);
console.log("Matching timeline samples",samples);
for(const count of [1,2,4,8]) for(const len of [0,1,3,16]) {
  const s=fixture(count,len);
  // Different coverage per viewpoint, including tied start/end boundaries.
  s.povs.forEach((p,i)=>{p.segments=p.segments.slice(i%3);});
  assert.equal(after.start(s),before.start(s));
}
function measure(label,fns,n) {
  assert.deepEqual(fns[1](),fns[0]());
  const samples=[[],[]];
  for(let i=0;i<11;i++) for(const k of [i%2,1-i%2]) {
    const t=performance.now();
    for(let j=0;j<n;j++)fns[k]();
    if(i>=2)samples[k].push(performance.now()-t);
  }
  console.log(label,"median ms",samples.map(s=>s.sort((x,y)=>x-y)[4].toFixed(3)));
}
for(const [count,len,n] of [[2,1,1000],[4,20,200],[8,100,25]]) {
  const s=fixture(count,len);
  const plans=versions.map(v=>{
    const ctrl=v.adapter.create(s,{timeline:v.core,initialMasterTimeMs:len*1200});
    return ()=>ctrl.plan(sources);
  });
  measure(count+" POV x "+len+" segments, "+n+" plans",plans,n);
  if(len===100)measure("10 default start calculations",versions.map(v=>()=>v.start(s)),10);
}
