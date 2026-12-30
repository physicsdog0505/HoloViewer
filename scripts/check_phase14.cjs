// Node-only comparison with the Phase 13 source, using synthetic catalog data.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const base = process.argv[2] || "6c696df5a23720320c2fe6aaef8d060fe8430a06";
const path = "site/assets/music-zone.js";
const before = execFileSync("git", ["show", base + ":" + path], { encoding: "utf8" });
const after = fs.readFileSync(path, "utf8");
function load(src) {
  const mod = { exports: {} };
  new Function("module", src)(mod);
  return mod.exports;
}
const old = load(before);
const current = load(after);

// Exercise the page's actual search and random candidate builders without booting the player.
const factory = new Function("searchStreamsAndTracks",
  after.slice(after.indexOf("function createBrowseSearch("), after.indexOf("let browseSearch =")) +
  "return createBrowseSearch;")(current.searchStreamsAndTracks);
const oldCandidates = new Function("matchedSongs", "hasActiveFilter",
  before.slice(before.indexOf("    const filteredCandidates = [];"), before.indexOf("    state.lastSearchCandidates =")) +
  "return filteredCandidates;");

function catalog(core, size) {
  const members = ["Ayame","Fubuki","Sora","Pekora","Miko","Roboco"].map((name,i) => ({
    canonical_name: name, channel_id: "ch"+i, aliases: ["成員"+i, i===0 ? "百鬼" : name]
  }));
  const songs = Array.from({length:97}, (_,i) => ({
    song_id:"s"+i, title_canonical:"Title "+i, aliases:["別名"+i]
  }));
  const streams = Array.from({length:size}, (_,i) => {
    const host = members[i % members.length];
    return {
      video_id:"v"+i, channel_id:host.channel_id, channel_name:host.canonical_name,
      type_bucket:i%3 ? "karaoke" : "3d_live", published_at:"2026-01-"+(10+i%12),
      title:"Night "+i, participants:["Sora"],
      tracks:Array.from({length:20}, (_,j) => ({
        i:j+1, t:j%2 ? "Blue Sky" : "Spring", sid:j ? "s"+((i+j)%97) : "",
        sg:j%5===0 ? [] : j===1 && i%7===0 ? ["Ayame","Fubuki"] : [host.canonical_name],
        s:j*100, e:j%6 ? j*100+90 : null, ec:["verified","estimated","unknown"][j%3]
      }))
    };
  });
  return [streams,core.buildSongMap(songs),core.buildMemberSearchIndex(members)];
}
function pair(size) {
  const data = catalog(old,size);
  return [opts => {
    const r = old.searchStreamsAndTracks(...data,opts);
    r.filteredCandidates = oldCandidates(r.matchedSongs,opts.hasActiveFilter);
    return r;
  },factory(...catalog(current,size))];
}
function options(query, memberFilters, memberMode="or", typeFilter="all", sortBy="latest", songs=false) {
  const hasActiveFilter = Boolean(query.trim() || memberFilters.length || typeFilter!=="all");
  return {query,memberFilters,memberMode,typeFilter,sortBy,includeSongs:songs||hasActiveFilter,hasActiveFilter};
}
const [ref,search] = pair(24);
for (const members of [[],["百鬼"],["Ayame","Fubuki"],["Fubuki","Ayame"],["missing"]]) {
  for (const mode of ["and","or"]) {
    for (const q of ["","Blue","別名3","成員0 Spring","night sky","no hits"]) {
      for (const opt of [options(q,members,mode), options(q,members,mode,"karaoke","oldest",true),
                         options(q,members,mode,"all","latest",true)]) {
        const result = search(opt);
        assert.deepEqual(result,ref(opt));
        assert.equal(search({...opt}),result);
      }
    }
  }
}
const tracks = catalog(current,1)[0][0].tracks;
for (const n of [undefined,1,5,12,25,-1]) {
  for (const ids of [[],[1,2,3,4,5],[1,19,20],[20]]) {
    const args = [tracks,new Set(ids),n];
    assert.deepEqual(current.selectPreviewTracks(...args),old.selectPreviewTracks(...args));
  }
}
const blank = options("",[]);
assert.equal(factory(...catalog(current,2))(blank).matchedStreams.length,2);
assert.equal(factory(...catalog(current,3))(blank).matchedStreams.length,3);

const runs = pair(1000);
for (const [label,queries] of [["typing",["b","bl","blu","blue","blue s"]],["same filter",["blue","blue"]]]) {
  const inputs = queries.map(q=>options(q,["百鬼","Fubuki"],"and"));
  const samples = [[],[]];
  for (let i=0;i<13;i++) {
    for (const k of [i%2,1-i%2]) {
      const start = performance.now();
      for (const o of inputs) runs[k](o);
      if (i>=2) samples[k].push(performance.now()-start);
    }
  }
  console.log(label,"median ms, baseline and candidate",samples.map(a=>a.sort((x,y)=>x-y)[5]));
}
console.log("Phase 14 checks passed");
