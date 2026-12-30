// Run from repository root. Offline comparison, no browser or live requests.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const base = process.argv[2] || "0fc7d3b3a898f3d5298129f3da5255727bd8f55d";
const path = "site/assets/talent-zone.js";
const before = execFileSync("git", ["show", base + ":" + path], { encoding: "utf8" });
const after = fs.readFileSync(path, "utf8");
const vods = Array.from({length: 3200}, (_, i) => {
  const date = new Date(Date.UTC(2026,11,31) - (i * 157 % 2400) * 86400000).toISOString().slice(0,10);
  return {date, year:i%97 ? date.slice(0,4) : "unknown", id:"v"+i, title:"Video "+i,
    has_zh_sub:i%4===0, category:i%13 ? "game" : "event"};
});
function page(src) {
  function cut(a,b) {
    const start=src.indexOf(a), end=src.indexOf(b,start+1);
    assert.ok(start>=0 && end>start,a);
    return src.slice(start,end);
  }
  const old = src===before;
  const code = "const state = {"+cut('    chrIndexBuilt: false,','  function hasChronicleTab')+
    cut(old ? "  function renderAllStreamsTab" : "  const streamCatalogs", "  function formatVisitTime")+
    cut("  const CHR_DAY_MS", "  function syncChronicleToolbarStickyTop")+
    cut("  const CHR_ORIGIN_DAY","  function updateBeaconDom")+
    cut(old ? '  window.addEventListener(\n    "scroll",\n    () => {\n      if (state.activeTab !== "chronicle"' :
      "  const rowsByChronicle", "  function renderActiveView")+
    "return {state,renderAllStreamsTab,renderChronicleTab,ensureChronicleIndex};";
  let lang="zh", items, scroll, target, rows=[], reads=0, scans=0;
  const content = {firstElementChild:{},querySelectorAll(sel) {
    if (sel!=="[data-tl-dt]") return [];
    scans++;
    return rows;
  }};
  const noop=()=>{};
  const deps = {
    els:{content,status:{}},document:{getElementById:()=>null},
    window:{addEventListener:(_,fn)=>{scroll=fn;}},
    rollChronicleBeaconTo:dt=>{target=dt;}, syncChronicleToolbarStickyTop:noop,
    i18n:{getLang:()=>lang}, isZh:()=>lang==="zh", t:(key,args)=>lang+key+JSON.stringify(args),
    captureFilterScrolls:noop, enhanceFilterBars:noop, attachInfiniteScroll:o=>{items=o.items;},
    renderVodCard:v=>v.id, esc:String, ytUrl:String, viewerUrl:String,
    thumbUrl:String, formatDuration:String, categoryLabel:String
  };
  const api = new Function(...Object.keys(deps),code)(...Object.values(deps));
  const state=api.state;
  Object.assign(state,{activeTab:"chronicle",query:"",data:{talent:{slug:"roboco"},vods}});
  api.ensureChronicleIndex();
  return {
    all(year,category,sub,order) {
      Object.assign(state,{allYear:year,allCategory:category,allSubOnly:sub,allOrder:order,allLimit:36});
      api.renderAllStreamsTab();
      return [content.innerHTML,items];
    },
    chart(language,year,mode,sort,limit=40) {
      lang=language;
      Object.assign(state,{chrHmYear:year,chrMode:mode,chrSort:sort,chrLimitByYear:{"2025":limit}});
      api.renderChronicleTab();
      return content.innerHTML;
    },
    positions(count) {
      content.firstElementChild={};
      let offset=0, expanded=0;
      rows=Array.from({length:count},(_,i)=>({dataset:{tlDt:String(i)},getBoundingClientRect(){
        reads++;
        return {bottom:i*35+offset+(i>=30?expanded:0)};
      }}));
      return (y,h=0)=>{offset=y; expanded=h; target=null; scroll(); return target;};
    },
    stats:()=>({reads,scans})
  };
}
const pages = [page(before),page(after)];
function parity(fn) { assert.deepEqual(fn(pages[1]),fn(pages[0])); }
for (const year of ["all","unknown","2023","2017"]) for (const category of ["all","game","event"]) {
  for (const sub of [true,false]) for (const order of ["asc","desc"]) parity(p=>p.all(year,category,sub,order));
}
for (const lang of ["en","ja","zh"]) for (const year of ["2024","2025"]) {
  for (const mode of ["curated","full"]) for (const sort of ["asc","desc"]) {
    parity(p=>p.chart(lang,year,mode,sort));
    parity(p=>p.chart(lang,year,mode,sort,100));
  }
}
for (const count of [0,1,3200,75]) {
  const [a,b]=pages.map(p=>p.positions(count));
  for (const y of [176,175,174,0,-1700,-68000,-111790,-120000]) {
    for (const h of [0,350,0]) assert.equal(b(y,h),a(y,h));
  }
}
console.log("Parity passed. Scroll geometry reads and row queries",pages.map(p=>p.stats()));
function measure(label,fn) {
  const samples=[[],[]];
  for(let n=0;n<13;n++) for(const i of [n%2,1-n%2]) {
    const start=performance.now();
    fn(pages[i]);
    if(n>=2) samples[i].push(performance.now()-start);
  }
  console.log(label,"median ms",samples.map(a=>a.sort((x,y)=>x-y)[5]));
}
measure("40 filter/order toggles",p=>{
  for(let i=0;i<40;i++) p.all("all","game",Boolean(i%2),i%4<2?"desc":"asc");
});
measure("chronicle HTML",p=>p.chart("zh","2025","full","desc"));
