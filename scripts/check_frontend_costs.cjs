// Offline CPU comparisons. Requires a local checkout of the base commit.
// Node timings exclude layout, network, image decode and YouTube.
'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const assert = require('node:assert/strict');
const base = process.argv[2] || '35e9066e82330d0a305e4937c413c7bf82c2158d';
// The benchmark needs pre-virtualization code. Compare request sites against
// the selected release independently, including the later favorites changes.
const requestBase = process.argv[3] || '3b875b2ab1cce79c3d34e3e010c376a51e81b732';
console.log('Benchmark base',base,'request base',requestBase);
const assets = ['app','discuss','learn','music-zone','oshi/oshi-theme-engine',
  'ptt-links','ptt-today','talent-zone','user-system','viewer-standalone','watchalong-standalone'];
const before = {}, after = {};
for (const name of assets) {
  const path = 'site/assets/'+name+'.js';
  before[name] = execFileSync('git',['show',base+':'+path],{encoding:'utf8'});
  after[name] = fs.readFileSync(path,'utf8');
  const calls = src => src.split('\n').filter(line =>
    /\b(fetch|api|setInterval|setTimeout)\s*\(|\b[A-Z_]+(?:POLL|REFRESH)[A-Z_]*\s*=/.test(line));
  const reference = requestBase===base ? before[name] :
    execFileSync('git',['show',requestBase+':'+path],{encoding:'utf8'});
  assert.deepEqual(calls(after[name]), calls(reference), name+' request/timer source changed');
}
function section(s, start, end) {
  const a=s.indexOf(start), b=s.indexOf(end,a);
  assert(a>=0 && b>a, start+' ... '+end);
  return s.slice(a,b);
}
function benchmark(label, left, right) {
  const samples=[[],[]];
  for(let i=0;i<13;i++){
    const results=[];
    for(const n of i%2?[0,1]:[1,0]){
      const t=performance.now();
      results[n]=(n?right:left)();
      if(i>1)samples[n].push(performance.now()-t);
    }
    assert.equal(JSON.stringify(results[1]),JSON.stringify(results[0]),label);
  }
  const [a,b]=samples.map(xs=>xs.sort((x,y)=>x-y)[5]);
  console.log(label,a.toFixed(2),'->',b.toFixed(2),'ms',((1-b/a)*100).toFixed(1)+'% lower');
}
function music(src) {
  const ctx={module:{exports:{}}};
  vm.runInNewContext(src,ctx);
  const core=ctx.module.exports;
  const names=Array.from({length:68},(_,i)=>'メンバー'+String(i).padStart(2,'0'));
  const index=core.buildMemberSearchIndex(names.map((canonical_name,i)=>({canonical_name,channel_id:'c'+i})));
  const streams=Array.from({length:3000},(_,i)=>({
    video_id:String(i),channel_name:names[i%68],channel_id:'c'+i%68,
    tracks:Array.from({length:12},(_,j)=>({i:j,t:'曲'+j,sg:[names[(i+j)%68]]}))
  }));
  return (count,mode)=>{
    const hit=core.searchStreamsAndTracks(streams,new Map(),index,{
      memberFilters:names.slice(0,count),memberMode:mode,includeSongs:true
    });
    assert(hit.matchedStreams.length>0);
    return [hit.matchedStreams.map(x=>[x.stream.video_id,...x.matchedTrackIndices]),
      hit.matchedSongs.map(x=>[x.song_id,x.performances.map(y=>[y.stream.video_id,y.track.i])])];
  };
}
const oldMusic=music(before['music-zone']),newMusic=music(after['music-zone']);
for(const [n,mode] of [[1,'or'],[2,'or'],[2,'and']]){
  benchmark('music '+n+' '+mode,()=>oldMusic(n,mode),()=>newMusic(n,mode));
}
const pushes=Array.from({length:20000},(_,i)=>({
  push_id:String(i),content:'a',occurred_at:new Date(1760000000000+1000*Math.floor(((i*379)%20000)/5)).toISOString()
}));
function ptt(src) {
  const ctx={window:{},node:(tag,textContent)=>({textContent,dataset:{},append(...xs){this.children=xs},setAttribute(){}})};
  vm.runInNewContext(section(src,'function pushKey','function pttAtBottom'),ctx);
  return ()=>pushes.slice(0,1000).map(r=>ctx.pttRow(r).children[1].textContent);
}
benchmark('PTT 1000 (stub DOM)',ptt(before['ptt-today']),ptt(after['ptt-today']));
function timeline(src) {
  const ctx={pttWindow:null,pttFeed:{replaceChildren(){}},pttRows:[],pttEpochs:[],pttVisible:0};
  vm.runInNewContext(section(src,'function pttKey','function pttRow')+
    section(src,'function setPttRows','function syncPttToHost'),ctx);
  return ()=>{ctx.setPttRows(pushes);return ctx.pttRows.map(row=>row.push_id)};
}
const oldTime=timeline(before['watchalong-standalone']),newTime=timeline(after['watchalong-standalone']);
benchmark('watchalong shuffled',oldTime,newTime);
pushes.sort((a,b)=>a.occurred_at.localeCompare(b.occurred_at)||a.push_id.localeCompare(b.push_id));
benchmark('watchalong sorted',oldTime,newTime);
function talent(src) {
  const vods=Array.from({length:3000},(_,i)=>({title:'【雑談】記念配信 vol.'+i,game_name:'テスト',
    collabs:['a','b'],tracks:i%10?[]:Array.from({length:10},(_,j)=>({title:'テスト曲'+j,artist:'アーティスト'}))}));
  const ctx={state:{data:{vods,games:[{name:'テスト'}],music_videos:[{title:'歌枠'}],non_live_videos:[]},
    memberNameById:new Map([['a','百鬼あやめ'],['b','兎田ぺこら']]),contentAliasGroups:[['歌回','歌枠']]}};
  const start=src.includes('const searchByCatalog')?'const searchByCatalog':'function renderSearchResults';
  vm.runInNewContext(section(src,'function normSearchText','fetch("/assets/search/')+
    section(src,start,'const total = matchedGames.length')+
    'return [matchedGames,matchedSongs.map(x=>[x.vod.title,x.track.title]),matchedMv,matchedNonLive,matchedVods.map(x=>x.title)]}',ctx);
  return ()=>['あやめ','テスト曲','歌回','兎田 雑談'].map(ctx.renderSearchResults);
}
benchmark('talent 4 queries (warm)',talent(before['talent-zone']),talent(after['talent-zone']));
console.log('PASS source guards and fixture equivalence');

// The shared window must retain the first release's font and scroll fixes.
assert.equal(section(after['ptt-links'],'function createVodPttWindow',' window.HOLOVIEWER_PTT_LINKS='),
  section(before['viewer-standalone'],'function createVodPttWindow','const vodPttWindow='));
const feed={
  children:[],
  get firstElementChild(){return this.children[0]||null},
  set textContent(value){assert.equal(value,'');this.children=[]},
  insertBefore(row,ref){
    if(row===ref)return;
    row.remove();
    this.children.splice(ref?this.children.indexOf(ref):this.children.length,0,row);
  }
};
function makeRow(message){
  return {
    message, dataset:{pushId:message.push_id},
    get nextElementSibling(){return feed.children[feed.children.indexOf(this)+1]||null},
    remove(){const i=feed.children.indexOf(this);if(i>=0)feed.children.splice(i,1)}
  };
}
const discussion={
  listEl:feed, emptyEl:{}, olderBarEl:null, latestKnownId:null, jumpLatestBtn:null,
  orderedIds:[], messagesById:new Map(), messageRows:new Map(), isNearBottom:()=>false,
  scrollToBottom(){}, createPushNode:makeRow
};
vm.runInNewContext(section(after.discuss,'function mergeAndRender','var MOCK_SESSION_KEY'),discussion);
discussion.mergeAndRender([{id:4},{id:2}],'initial');
const kept=feed.children[0];
discussion.mergeAndRender([{id:1},{id:3}],'older');
discussion.mergeAndRender([{id:4,body:'edit'},{id:5},{id:5}],'poll');
assert.deepEqual(feed.children.map(row=>row.message.id),[1,2,3,4,5]);
assert.equal(feed.children[1],kept);
assert.equal(feed.children[3].message.body,'edit');
feed.children=[];
const live={pttFeed:feed,pttRows:pushes.slice(0,300),pttKey:r=>r.push_id,pttRow:makeRow};
vm.runInNewContext(section(after['watchalong-standalone'],'function renderLivePtt','function syncPttToHost'),live);
live.renderLivePtt();
const first=feed.children.slice();
live.pttRows=pushes.slice(1,301);
live.renderLivePtt();
assert.equal(feed.children.length,300);
assert(first.slice(1).every((el,i)=>el===feed.children[i]));
live.pttRows[0]={...live.pttRows[0],content:'edit'};
live.renderLivePtt();
assert.equal(feed.children[0].message.content,'edit');

let toggles=0;
const rows=Array.from({length:100},()=>({
  row:{classList:{add(){},remove(){}}},
  tokens:[{classList:{toggle(){toggles++},remove(){}}}]
}));
const learning={subtitleRows:rows,highlightedToken:-1,scrollSubtitleRowToCenter(){},
  Core:{findActiveTokenIndex:()=>0},
  state:{activeLesson:{subtitles:rows},activeSubtitleIndex:-1,lessonMode:'subtitle'}};
vm.runInNewContext(section(after.learn,'function updateKaraokeHighlight','function renderStudyCard'),learning);
for(const i of [0,0,0,12,12,-1,99])learning.updateActiveSubtitleHighlight(i,0);
assert.equal(toggles,6);
let scrolls=0;
const transcript={transcriptMode:true,transcriptSearchQuery:'',transcriptAutoFollow:true,
  transcriptRenderedCues:[{start:0,end:5}],transcriptActiveIndex:-1,
  highlightTranscriptIndex(i,scroll){transcript.transcriptActiveIndex=i;if(scroll)scrolls++}};
vm.runInNewContext(section(after['viewer-standalone'],'function findCueIndexAt','function setTranscriptMode'),transcript);
for(let n=0;n<15;n++)transcript.syncTranscriptActiveLine(n/5);
assert.equal(scrolls,1);
transcript.syncTranscriptActiveLine(2,true);
assert.equal(scrolls,2);
console.log('PASS shared window equivalence, discussion, watchalong, learning and transcript');
