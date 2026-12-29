// Run from the repository root with Node. No browser, service or credentials required.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const base = process.argv[2] || '3b875b2ab1cce79c3d34e3e010c376a51e81b732';
const read = (name,old=false) => {
  const path='site/assets/'+name+'.js';
  return old ? execFileSync('git',['show',base+':'+path],{encoding:'utf8'}) : fs.readFileSync(path,'utf8');
};
for(const file of ['app','home-event-cards','oshi-wall']){
  const calls=src=>src.split('\n').filter(line=>/\b(fetch|api|setInterval|setTimeout)\s*\(/.test(line));
  assert.deepEqual(calls(read(file)),calls(read(file,true)),file+' request or timer source changed');
}
function part(code,from,to){
  const start=code.indexOf(from),end=code.indexOf(to,start);
  assert(start>=0 && end>start,from);
  return code.slice(start,end);
}
const fixtures=JSON.parse(fs.readFileSync('site/assets/search/history-content-aliases.v1.json','utf8'));
const tags=new Map();
function search(old){
  const code=read('app',old);
  const ctx={window:{HoloHistoryChaptersSearch:{getVideoTagsText:id=>tags.get(id)}}};
  vm.runInNewContext([
    part(code,'function createRowIndex','function homeBuckets'),
    part(code,'function historyStartIndex','function uniqueSortedHistoryRows'),
    part(code,'function normalizeHistorySearchText','function historyQuery'),
    part(code,'function historyAliasTokens','function historyAliasIndex'),
    part(code,'function historyMemberAliases(','function renderHistorySearchIntent')
  ].join('\n'),ctx);
  return ctx.historySearchRows;
}
const member=(id,names)=>({channel_id:id,aliases:names.map(value=>({value,strength:'strong'}))});
const a=member('videoHost1',['百鬼あやめ','Nakiri Ayame','Ayame']);
const b=member('videoHost2',['ぺこら','兔子','Pekora']);
a.aliases.push({strength:'strong',value:'ignored',enabled:false},{strength:'strong',value:'queryonly',match_scope:'query_only'});
const rows=Array.from({length:1000},(_,i)=>({
  video_id:String(i),title:['百鬼 あやめ 歌枠','ayamex ignored','歌回 ぺこら','Ｎａｋｉｒｉ Ａｙａｍｅ','兔子 karaoke','queryonly','星の歌','off collab'][i%8],
  channel_id:['videoHost1','videoHost2','other'][i%3],
  actual_start:new Date(1720000000000+i*1000).toISOString()
}));
const parse=(members,keywords)=>({members,keywords,memberIds:new Set(members.map(m=>m.channel_id)),
  weakHints:[{member:b,term:'連動'}],contentAliases:fixtures});
const cases=[parse([a,b],['歌回']),parse([a],[]),parse([],['off collab']),parse([],['videoHost2']),parse([],['歌枠','ぺこら'])];
const orig=search(true),next=search(false);
for(const phase of [0,1]){
  if(phase)tags.set('1','百鬼あやめ 歌枠');
  for(const q of cases){
    const result=next(rows,q);
    assert.equal(JSON.stringify(result),JSON.stringify(orig(rows,q)));
    if(q===cases[0])assert.equal(result.some(x=>x.item.video_id==='1'),!!phase);
  }
}
const samples=[[],[]];
for(let i=0;i<9;i++){
  for(const k of i%2?[0,1]:[1,0]){
    const t=performance.now();
    (k?next:orig)(rows,cases[0]);
    if(i>1)samples[k].push(performance.now()-t);
  }
}
console.log('History search median ms (base, candidate)',samples.map(x=>x.sort((a,b)=>a-b)[3].toFixed(2)));

// Only mock the DOM operations used by the two widgets.
class Element {
  constructor(){this.children=[];this.attrs={};this.style={};this.events={};this.className=''}
  get firstElementChild(){return this.children[0]||null}
  get nextElementSibling(){return this.parent.children[this.parent.children.indexOf(this)+1]||null}
  get classList(){return {contains:k=>this.className.split(' ').includes(k)}}
  getAttribute(k){return this.attrs[k]}
  setAttribute(k,v){this.attrs[k]=String(v)}
  addEventListener(k,fn){this.events[k]=fn}
  remove(){if(this.parent)this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null}
  insertBefore(node,ref){node.remove();node.parent=this;this.children.splice(ref?this.children.indexOf(ref):this.children.length,0,node)}
  appendChild(node){this.insertBefore(node,null)}
  replaceChildren(...children){for(const c of [...this.children])c.remove();for(const c of children)this.appendChild(c)}
  querySelector(selector){
    const [,k,v]=selector.match(/^\[([^=]+)="([^"]+)"\]$/);
    if(this.attrs[k]===v)return this;
    for(const c of this.children){const found=c.querySelector(selector);if(found)return found}
    return null;
  }
}
function dom(){
  const nodes={};
  return {documentElement:new Element(),createElement:()=>new Element(),createDocumentFragment:()=>new Element(),
    getElementById:id=>nodes[id]??=new Element()};
}
async function ticker(old){
  const cfg=JSON.parse(fs.readFileSync('site/data/home-events/holo-tetsusen-2026.json','utf8'));
  const start=Date.parse(cfg.start_at);
  let now=start-2000000,tick,reads=0;
  const document=dom(),events={},requests=[];
  const ctx={document,window:{addEventListener:(name,fn)=>events[name]=fn},
    Date:class extends Date{static now(){return now}},CSS:{escape:v=>v},URLSearchParams,URL,
    localStorage:{getItem(){return null},setItem(){},removeItem(){}},
    setInterval(fn,ms){assert.equal(ms,1000);tick=fn;return 1},clearInterval(){},
    async fetch(path){requests.push(path);return {ok:true,json:async()=>path.endsWith('/index.json')?{events:['config']}:cfg}}};
  vm.runInNewContext(read('home-event-cards',old),ctx);
  await new Promise(resolve=>setImmediate(resolve));
  const root=document.getElementById('home-event-cards');
  const rows=[{get video_id(){reads++;return 'aaaaaaaaaaa'},title:'test'}];
  events['hv:home-catalog']({detail:{rows}});
  const phases=[];
  function step(ms){
    now=ms;tick();
    phases.push([root.querySelector('[data-hec-event-id="'+cfg.id+'"]')?.className,
      root.querySelector('[data-hec-countdown="'+cfg.id+'"]')?.textContent]);
  }
  reads=0;
  for(let i=1;i<=60;i++)step(now+1000);
  const idleReads=reads;
  for(const ms of [start-1800000,start,start-1,start,Date.parse(cfg.archive_at),Date.parse(cfg.hide_at)])step(ms);
  return {phases,requests,idleReads};
}
async function wall(){
  const document=dom(),events={};
  const members=Array.from({length:68},(_,i)=>({member_key:'key'+i,name_jp:'Name'+i,branch:'hololive_jp',channel_id:String(i)}));
  let state={primaryOshi:'none',selectedOshis:[]};
  const engine={init:async()=>{},getRegistry:()=>({members}),loadState:()=>state,
    getMember:key=>members.find(m=>m.member_key===key),createIconElement:()=>new Element(),
    saveState(patch){state={...state,...patch};events['holodocchi:oshi-change']()}};
  const window={HoloOshiEngine:engine,addEventListener:(k,fn)=>events[k]=fn};
  vm.runInNewContext(read('oshi-wall'),{document,window,fetch:async()=>({ok:true,json:async()=>[]})});
  await new Promise(resolve=>setImmediate(resolve));
  const grid=document.getElementById('oshiWallGrid'),all=[...grid.children];
  assert.equal(all.length,68);
  const input=value=>document.getElementById('oshiWallSearch').events.input({target:{value}});
  input('Name12');assert.equal(grid.children.length,1);assert.equal(grid.firstElementChild,all[12]);
  input('nothing');input('');assert(all.every((c,i)=>grid.children[i]===c));
  engine.saveState({primaryOshi:'key2',selectedOshis:['key2']});
  assert.equal(grid.children.filter((c,i)=>c===all[i]).length,67);
  document.getElementById('oshiResetThemeBtn').events.click();
  assert.equal(grid.children[2].getAttribute('data-oshi-spotlight'),undefined);
}
(async()=>{
  const first=await ticker(true),second=await ticker(false);
  assert.deepEqual(first.phases,second.phases);
  assert.deepEqual(first.requests,second.requests);
  assert(first.idleReads>0);assert.equal(second.idleReads,0);
  await wall();
  console.log('PASS history scores & ordering, countdown, clock jumps, phase changes, request trace, 68 wall cards');
})().catch(err=>{console.error(err);process.exitCode=1});
