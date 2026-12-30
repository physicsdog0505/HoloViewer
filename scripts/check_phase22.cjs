// Offline comparison with the Phase 21 player. No network or playback timers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const path = 'site/assets/music-zone.js';
const base = process.argv[2] || 'ea7e524dc241296e1c01bcb786720afa13a484b6';
const old = execFileSync('git',['show',base+':'+path],{encoding:'utf8'});
const source = fs.readFileSync(path,'utf8');
function section(s,a,b) {
  const start=s.indexOf(a), end=s.indexOf(b,start);
  assert.ok(start>=0 && end>start,a);
  return s.slice(start,end);
}
function player(s) {
  const constants=s.match(/  const TRACK_(?:START_PAD|END_PAD|FADEOUT)_SEC = [^;]+;/g);
  const original=s===old ? 'function findPlayingTrack(tracks,now,durationSeconds){ const state={currentStream:{duration_seconds:durationSeconds}};'+
    section(old,'    const matching = tracks.find((t) => {','    if (matching &&')+'return matching;}' : '';
  return vm.runInNewContext(constants.join('\n')+section(s,'  function computeTrackWindow(', '  function buildBrowseUrl(')+
    original+';({findPlayingTrack,computeTrackWindow})');
}
const before=player(old), after=player(source);
let checks=0;
for(const keys of [[],[1],[1,2,3,4],[3,1,1,9],[NaN,undefined,3,4],['2',2,0,1]]) {
  const rows=keys.map((track_index,i)=>({track_index,start_seconds:i*10,end_seconds:i===2?null:i*10+8}));
  for(const duration of [null,23,90]) {
    for(let i=-10;i<=410;i++) {
      assert.equal(after.findPlayingTrack(rows,i/10,duration),before.findPlayingTrack(rows,i/10,duration));
      checks++;
    }
    for(const key of [...keys,-1]) for(const override of [null,{customStartSeconds:5,customEndSeconds:12},
      {customEndSeconds:20},{precise:true,effectiveStartSeconds:10,effectiveEndSeconds:15}]) {
      const args=[rows,key,duration,override];
      assert.deepEqual({...after.computeTrackWindow(...args)},{...before.computeTrackWindow(...args)});
      checks++;
    }
  }
}
console.log(checks,'track comparisons passed');
for(const size of [100,500]) {
  let reads=0;
  const tracks=Array.from({length:size},(_,i)=>({get track_index(){ reads++; return i; },start_seconds:i*10,end_seconds:i*10+8}));
  assert.equal(before.findPlayingTrack(tracks,size*10+5,null),undefined);
  const original=reads;
  reads=0;
  assert.equal(after.findPlayingTrack(tracks,size*10+5,null),undefined);
  assert.equal(reads,size);
  console.log(size,'tracks, index reads for full scan',original,'->',reads);
}

class Node {
  constructor(){ this.children=[]; }
  get firstChild(){return this.children[0];}
  appendChild(el){ this.children.push(el); el.parentNode=this; }
  insertBefore(fragment,ref){
    const pos=ref===null?this.children.length:this.children.indexOf(ref);
    assert.ok(pos>=0);
    this.children.splice(pos,0,...fragment.children);
  }
  remove(){ if(this.parentNode) this.parentNode.children.splice(this.parentNode.children.indexOf(this),1); }
  replaceChildren(){ this.children=[]; }
  removeAttribute(){}
}
const lists={mzStreamList:new Node(),mzSongList:new Node()};
const observers=[];
class Observer {
  constructor(cb,opts){ this.cb=cb; assert.equal(opts.rootMargin,'600px'); }
  observe(){observers.push(this);}
  disconnect(){this.off=true;}
  fire(){this.cb([{isIntersecting:true}]);}
}
const context={
  $:key=>lists[key],document:{createElement:()=>new Node(),createDocumentFragment:()=>new Node()},
  createStreamCardElement:id=>({id}),createSongCardElement:id=>({id}),IntersectionObserver:Observer
};
const api=vm.runInNewContext(section(source,'  let activeBrowseList','  // Each catalog')+
  section(source,'  function renderStreamCards(','  function createSongCardElement(')+
  '({releaseBrowseList,renderStreamCards,renderSongCards})',context);
const rows=Array.from({length:110},(_,i)=>i);
const streams=lists.mzStreamList, songs=lists.mzSongList;
assert.ok(section(source,'  function renderBrowseResults()', '    if (state.viewTab === "playlists")').includes('releaseBrowseList();'));
for(let i=0;i<100;i++) {
  api.renderStreamCards(rows);
  const first=observers.at(-1);
  assert.equal(streams.children.length,31);
  const staleClick=streams.children.at(-1).onclick;
  first.fire();
  assert.equal(streams.children.length,61);
  api.releaseBrowseList();
  assert.ok(first.off);
  api.renderSongCards(rows);
  const second=observers.at(-1);
  first.fire(); staleClick();
  assert.equal(streams.children.length,0);
  assert.equal(songs.children.length,41);
  assert.ok(!second.off);
  songs.children.at(-1).onclick();
  second.fire(); second.fire();
  assert.deepEqual(songs.children.map(el=>el.id),rows);
  assert.ok(second.off);
  api.releaseBrowseList();
  assert.equal(songs.children.length,0);
}
context.IntersectionObserver=undefined;
api.renderStreamCards(rows);
for(let i=0;i<3;i++) streams.children.at(-1).onclick();
assert.deepEqual(streams.children.map(el=>el.id),rows);
api.releaseBrowseList();
api.renderSongCards([]);
assert.equal(songs.children.length,0);
console.log('100 list cycles, stale callbacks, empty list and manual paging passed');
