// Run from the repo root. Synthetic data only, no login or network.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const base = process.argv[2] || "e26c8dc90a316885cca3ffa6d8ecfcb8289e355c";
const path = "site/assets/me-dashboard.js";
const sources = [execFileSync("git", ["show", base + ":" + path], {encoding:"utf8"}), fs.readFileSync(path,"utf8")];
function part(src,start,end) {
  const i = src.indexOf(start), j = src.indexOf(end,i+1);
  assert.ok(i>=0 && j>i,start);
  return src.slice(i,j);
}

// Compare the actual chart series before SVG layout and sub-day expansion.
const chart = sources.map(src => new Function("dailyTotalRows","currentMetric","currentRange","selectedYear","selectedMonth",
  "const selectedChannelIds=['A'], dailyByChannelObj={A:dailyTotalRows};"+
  part(src,"  function pickRowMetricValue","  function computeChannelsForMetric")+
  part(src,"    const metric = currentMetric;\n    const totalMap","    let isHourlyView")+"return keys;"));
const days = Array.from({length:2700},(_,i)=>({
  stat_date:new Date(Date.UTC(2020,0,1+(i*137)%2700)).toISOString().slice(0,10),
  watch_seconds:i%91,watch_count:i%5,video_count:i%3
}));
const leap = {stat_date:"2024-02-29",watch_seconds:42,watch_count:3,video_count:2};
let cases=0;
for (const rows of [[],[leap],[leap,{...leap,watch_seconds:0}],days]) {
  for (const metric of ["seconds","views","videos"]) {
    for (const [range,year] of [["all"],["year","2024"],["year","2018"],["month"],["7d"],["30d"]]) {
      const [a,b]=chart.map(fn=>fn(rows,metric,range,year,"2024-02"));
      assert.deepEqual(b,a);
      cases++;
    }
  }
}
console.log("Matching chart series",cases);

function page(src) {
  let created=0,writes=0;
  function node(tag) {
    created++;
    const classes = new Set();
    return {
      tag,children:[],dataset:{},attrs:{},classes,style:{setProperty(){}},
      classList:{toggle:(k,on)=>on?classes.add(k):classes.delete(k),add:k=>classes.add(k),remove:k=>classes.delete(k)},
      get firstElementChild(){return this.children[0]||null;},
      get nextElementSibling(){const cs=this.parent.children;return cs[cs.indexOf(this)+1]||null;},
      setAttribute(k,v){writes++;this.attrs[k]=v;},
      getAttribute(k){return this.attrs[k]??null;},
      addEventListener(k,fn){this[k]=fn;},
      insertBefore(c,next){
        if(c.parent)c.remove();
        c.parent=this;
        this.children.splice(next?this.children.indexOf(next):this.children.length,0,c);
      },
      remove(){const cs=this.parent.children;cs.splice(cs.indexOf(this),1);this.parent=null;},
      appendChild(c){
        if(c.tag==="fragment") for(const item of [...c.children]) this.appendChild(item);
        else this.insertBefore(c,null);
      },
      replaceChildren(...cs){this.children=[];for(const c of cs)this.appendChild(c);},
      querySelectorAll(){return this.children.filter(c=>c.dataset.videoId);},
      querySelector(sel){
        for(const child of this.children){
          if((child.className||"").split(" ").includes(sel.slice(1)))return child;
          const found=child.querySelector(sel);
          if(found)return found;
        }
      }
    };
  }
  const nodes=new Map();
  const $=id=>{if(!nodes.has(id))nodes.set(id,node(id));return nodes.get(id);};
  const data=Array.from({length:200},(_,i)=>({target_id:"v"+i,created_at:1700000000,meta:{
    video_title:(i%2?"Stream":"Story")+" "+i,channel_id:"ch"+i%3,channel_name:"Member "+i%3
  }}));
  const history=[{video_id:"v0",last_position:21,watch_seconds:32}];
  const window={__meMusicPlaylistsCache:[{title:"List",id:"test",item_count:1}]};
  const deps={$,window,document:{createElement:node,createTextNode:text=>({textContent:text}),createDocumentFragment:()=>node("fragment")},
    memberById:new Map(),selectedSavedVideos:new Set(),justArrivedSubIds:new Set(),
    liveSubtitleIdsCache:new Set(),favTranslationStatusCache:{queued:{v0:{position:8}}},
    syncSavedNewBadge(){},activeMeTab:"saved"};
  const code=part(src,"  function el(","  function svgEl")+
    part(src,"  function formatDuration(","  function getChannelMetricValue")+
    part(src,"  function formatPosition(","  function rangeDisplayLabel")+
    part(src,"  function resolveSavedSubtitleStatus","  let isDashboardUnlocked")+
    part(src,"  function updateSavedSelectionBar","  function renderOshiKitSettings");
  const render=new Function(...Object.keys(deps),'let savedSubFilter="all";'+code+"return renderSavedVideosTab;")(...Object.values(deps));
  const grid=$("meSavedGrid");
  const draw=(q="")=>{
    $("meSavedSearch").value=q;
    render(data,history,{authenticated:true});
  };
  function snapshot(n) {
    return [n.className,n.textContent,n.title,n.href,n.src,n.dataset?.videoId,{...n.attrs},
      Array.from(n.classes||[]),n.hidden,n.children?.map(snapshot)];
  }
  function view() {
    return ["meSavedGrid","meSavedPlaylistsGrid","meSavedSelectCount","meSavedSubChips"].map(id=>snapshot($(id)));
  }
  draw();
  created=0;
  for(const q of ["s","st","str","stre",""])draw(q);
  const nodesCreated=created;
  writes=0;
  grid.firstElementChild.click();
  const selectionWrites=writes;
  const results=[view()];
  grid.firstElementChild.querySelector(".me-saved-pick-btn").click({stopPropagation(){}});
  history[0].last_position=99;
  deps.favTranslationStatusCache.queued.v0.position=3;
  draw();results.push(view());
  deps.liveSubtitleIdsCache.add("v0");
  deps.justArrivedSubIds.add("v0");
  window.__meMusicPlaylistsCache=[];
  data.reverse();
  draw();results.push(view());
  $("meSavedSubChips").children[1].click();
  results.push(view());
  $("meSavedSubChips").children[0].click();
  $("meSavedStatusFilter").value="unwatched";
  $("meSavedChannelFilter").value="ch2";
  draw();results.push(view());
  draw("not found");results.push(view());
  data.length=0;
  draw();results.push(view());
  return {results,nodesCreated,selectionWrites};
}
const [a,b]=sources.map(page);
assert.deepEqual(b.results,a.results);
assert.ok(b.nodesCreated<a.nodesCreated && b.selectionWrites<a.selectionWrites);
console.log("Nodes across five searches",a.nodesCreated,b.nodesCreated);
console.log("Attribute writes for one selection",a.selectionWrites,b.selectionWrites);
