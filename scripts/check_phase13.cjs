// Run from the repository root. Baseline is the original Phase 12 PR head.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const base = process.argv[2] || "f017659d6b1bc6dbf0d310f49ecfe8abcdbdfb00";
function versions(asset) {
  const path = "site/assets/" + asset + ".js";
  return [execFileSync("git", ["show", base + ":" + path], { encoding: "utf8" }), fs.readFileSync(path, "utf8")];
}
function section(src, from, to) {
  const start = src.indexOf(from);
  const end = src.indexOf(to, start + 1);
  assert.ok(start >= 0 && end > start, from);
  return src.slice(start, end);
}
function compare(name, pair, repeat = 1) {
  assert.deepEqual(pair[1](), pair[0](), name);
  const samples = [[], []];
  for (let n = 0; n < 11; n++) {
    for (const i of [n % 2, 1 - n % 2]) {
      const start = performance.now();
      for (let j = 0; j < repeat; j++) pair[i]();
      if (n >= 2) samples[i].push(performance.now() - start);
    }
  }
  console.log(name, "median ms (base, candidate)", samples.map(a => a.sort((x,y) => x-y)[4].toFixed(2)));
}

const rows = Array.from({ length: 10000 }, (_, i) => ({
  occurred_at: new Date(1700000000000 + ((i * 131) % 2500) * 1000).toISOString(),
  aid: i % 2 ? "#A" : "B", source_line: i % 6000, floor: i, content: String(i)
}));
for (const name of ["viewer-standalone", "watchalong-standalone"]) {
  const fns = versions(name).map(src => new Function(section(src, "function archiveRowIdentity", "function archiveObjectPlan") + "return dedupeArchiveRows")());
  const edge = [{}, { occurred_at: "bad" }, ...rows.slice(0, 4), { ...rows[0], floor: -1 }];
  assert.deepEqual(fns[1](edge), fns[0](edge));
  compare(name + " archive 10k", fns.map(fn => () => fn(rows)));
}

const home = versions("app").map(src => new Function(
  section(src, "const TIME_HUB_MEMBERS=", "let timeHubMonth=") +
  section(src, "function timeHubDayParts", "function timeHubProfileRow") +
  section(src, "function timeHubMonthEvents", "function renderTimeHubAgenda") +
  section(src, "function historyHubAgendaRows", "function historyHubMemberFilterState") +
  "return [timeHubMonthEvents, historyHubAgendaRows]")());
const dates = Array.from({length: 36}, (_,i) => new Date(Date.UTC(2023, i, 1)).toISOString().slice(0,7));
compare("36 calendar months", home.map(([month]) => () => dates.map(month)));
const videos = rows.slice(0, 500).map((r,i) => ({ video_id: String(i), [i%2 ? "actual_start" : "scheduled_start"]: r.occurred_at }));
compare("500 history items", home.map(([,sort]) => () => sort(videos)));

const search = versions("viewer-standalone").map(src => new Function("transcriptAliasGroups",
  section(src, "function normTranscriptText", "function ensureTranscriptAliasesLoaded") +
  section(src, "function expandTranscriptTokenGroups", "function appendHighlightedText") +
  "return filterTranscriptCues")([["兔子","ぺこら"]]));
const cues = Array.from({length: 3000}, (_, i) => ({
  translation: ["ぺこら", "今天的直播", "おはよう　ございます", "ＡＢＣ", ""][i%5], start: i
}));
const queries = ["", "兔子", "兔子 直播", "ａｂｃ", "直播好看", "不存在"];
compare("3k transcript, six queries", search.map(fn => () => queries.map(q => fn(cues, q))));
cues[0].translation = "新內容";
assert.deepEqual(search[1](cues, "新內容"), search[0](cues, "新內容"));

// Compare two real controller runs using a simulated clock, player, DOM and fetch.
async function playback(src, music) {
  const log = [];
  let tick, now = 0, selectors = 0;
  function node() {
    const attrs = {}, classes = new Set();
    const el = {
      attrs, dataset: {}, children: [],
      set innerHTML(value) { this.children = []; },
      set className(value) { classes.clear(); value.split(" ").forEach(v => classes.add(v)); },
      classList: {
        add: k => classes.add(k), remove: k => classes.delete(k),
        toggle: (k, on) => on ? classes.add(k) : classes.delete(k)
      },
      style: { setProperty: (k,v) => attrs[k] = v, removeProperty: k => delete attrs[k] },
      setAttribute: (k,v) => attrs[k] = v, removeAttribute: k => delete attrs[k],
      appendChild(c) { c.parentElement = this; this.children.push(c); },
      append(...cs) { cs.forEach(c => this.appendChild(c)); },
      addEventListener() {}, getBoundingClientRect: () => ({height:0}),
      has: k => classes.has(k),
      all() { return [this, ...this.children.flatMap(c => c.all())]; },
      querySelectorAll(sel) {
        selectors++;
        const [cls, key, val] = sel.slice(1).split(/\[data-|="|"\]/);
        return this.all().filter(c => c.has(cls) && (!key || c.dataset[key === "pos" ? key : "chapterPos"] === val));
      },
      querySelector(sel) { return sel.startsWith("span") ? {} : this.querySelectorAll(sel)[0]; }
    };
    return el;
  }
  const ids = ["abcdefghijk","lmnopqrstuv"];
  const chapters = [{title:"A",start_ms:0,end_ms:16000},{title:"B",start_ms:18000,end_ms:49000}];
  const tracks = [{track_index:1,start_seconds:5,end_seconds:10,auto_skip_eligible:true},
    {track_index:2,start_seconds:20,end_seconds:null},{track_index:3,start_seconds:30,end_seconds:35}];
  const fetch = async (url, opts) => {
    log.push([url, opts]);
    const payload = url.endsWith("index.json") ? {videos:ids} : url.endsWith("manifest.json") ? {} :
      {schema_version:"holodocchi-vod-chapters-v1",video_id:ids.find(id=>url.includes(id)),chapters,tracks};
    return {ok:true,json:async()=>payload};
  };
  const win = {};
  const setInterval = (fn,ms) => { tick=fn; log.push(["interval",ms]); return 1; };
  new Function("window","document","fetch","setInterval","clearInterval",src)(
    win, {createElement:node}, fetch, setInterval, () => {tick=null;});
  const api = music ? win.HoloViewerVodMusicSetlist : win.HoloViewerVodChapters;
  const paneEl = node();
  const player = {getCurrentTime:()=>now,getVolume:()=>80,setVolume:v=>log.push(["volume",v]),seekTo:s=>log.push(["seek",s])};
  const ctrl = api.createController({paneEl,getPlayer:()=>player,baseUrl:"https://example.invalid",fetchImpl:fetch});
  function snapshot() {
    log.push(paneEl.all().filter(c=>c.has("active") || c.attrs["--item-progress"]).map(c=>[c.dataset,{...c.attrs},c.has("active")]));
  }
  for (const id of ids) {
    assert.equal(await ctrl.probe(id,true),true);
    if (music) ctrl.setChapters({videoId:id,chapters});
    paneEl.hidden=false;
    if (music && id===ids[0]) paneEl.all().find(c=>c.has("vod-music-skip-pill")).onclick();
    for (now of [0,2,4,5,10,12,13,17,19,21,29,38,50,1]) {
      tick();
      snapshot();
    }
    if (!music) {
      paneEl.all().find(c=>c.dataset.pos==="1").onclick();
      snapshot();
    }
    ctrl.reset();
    assert.equal(tick,null);
  }
  if (music) assert.ok(log.some(x=>x[0]==="volume") && log.some(x=>x[0]==="seek"));
  return {log,selectors};
}
(async () => {
  for (const name of ["vod-chapters","vod-music-setlist"]) {
    const [a,b] = await Promise.all(versions(name).map(src=>playback(src,name.includes("music"))));
    assert.deepEqual(b.log,a.log);
    console.log(name, "selector calls", a.selectors, b.selectors);
  }
})().catch(err=>{console.error(err);process.exitCode=1;});
