// Offline DOM comparison against the pre-Phase 21 card renderer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const base = process.argv[2] || '806c23c98f902b3e677f8dc6c97c9c85779835d0';
const path = 'site/assets/music-zone.js';
const old = execFileSync('git',['show',base+':'+path],{encoding:'utf8'});
const current = fs.readFileSync(path,'utf8');

function run(source, count, match, expanded) {
  let images=0, bulk=0;
  const loads=[], snapshots=[], clicks=[];
  class Element {
    constructor(tag) {
      this.tag=tag;
      this.childNodes=[];
      this.events={};
      this.dataset={};
      if(tag==='img') images++;
    }
    set src(value) { loads.push([value,this.loading,this.decoding]); }
    appendChild(el) { el.parent=this; this.childNodes.push(el); }
    append(...els) { els.forEach(el=>this.appendChild(el)); }
    addEventListener(type,fn) { this.events[type]=fn; }
    querySelector() { return {}; }
    replaceWith(el) {
      this.parent.childNodes[this.parent.childNodes.indexOf(this)]=el;
      el.parent=this.parent;
    }
    find(name) {
      if (this.className===name || this.tag===name) return this;
      for(const child of this.childNodes) {
        const found=child.find(name);
        if(found) return found;
      }
    }
    snapshot() { return [this.tag,this.className,this.textContent,this.alt,this.childNodes.map(c=>c.snapshot())]; }
  }
  const state={expandedStreams:new Set(expanded?['v']:[])};
  const playlists={
    createAddTrackButton:()=>new Element('add'),
    createBulkAddStreamButton(spec) {
      assert.equal(spec.tracks.length,count);
      bulk++;
      return new Element('bulk');
    }
  };
  const context={state,document:{createElement:tag=>new Element(tag)},root:{HoloMusicPlaylists:playlists},
    T:(key,args)=>key+JSON.stringify(args),PREVIEW_COUNT:5,formatDate:String,formatTime:String,normalizeText:String,
    resolveMemberDisplayName:(_,name)=>name,dedupeStrings:a=>a,
    makeSelectableClickable:(el,fn)=>{el.onclick=fn;},openPlayerRoute:(...args)=>clicks.push(JSON.stringify(args))};
  const section=(from,to)=>source.slice(source.indexOf('  function '+from+'('),source.indexOf(to,source.indexOf('  function '+from+'(')));
  const render=vm.runInNewContext(section('selectPreviewTracks','\n  /**')+
    section(source.includes('function createTrackPreview(')?'createTrackPreview':'createStreamCardElement','  function renderStreamCards(')+
    '\ncreateStreamCardElement',context);
  const tracks=Array.from({length:count},(_,i)=>({i,s:i*10,t:'Song '+i,a:'Artist',sg:['Guest']}));
  const parent=new Element('list');
  parent.appendChild(render({stream:{video_id:'v',title:'Live',channel_name:'Host',track_count:count,tracks},
    matchedTrackIndices:new Set(match?[count-1]:[])}));
  const first=parent.find('img');
  first.naturalWidth=120;
  first.events.load();
  first.events.error();
  assert.equal(loads.length,2);
  assert.ok(loads[1][0].endsWith('/mqdefault.jpg'));
  for(let n=0;n<=4;n++) {
    snapshots.push(parent.snapshot());
    parent.find('mz-thumb-btn').onclick();
    parent.find('mz-track-preview').childNodes[0].onclick();
    const button=parent.find('mz-expand-btn');
    if(!button || n===4) break;
    button.onclick();
  }
  return {snapshots,clicks,images,bulk,loads};
}
for(const count of [5,6,100]) for(const match of [false,true]) for(const expanded of [false,true]) {
  const before=run(old,count,match,expanded), after=run(current,count,match,expanded);
  assert.deepEqual(after.snapshots,before.snapshots);
  assert.deepEqual(after.clicks,before.clicks);
  assert.equal(after.images,1);
  assert.equal(after.bulk,1);
  assert.equal(after.loads.length,2);
  assert.deepEqual(after.loads[0],[before.loads[0][0],'lazy','async']);
  if(count>5) assert.deepEqual([before.images,before.bulk],[5,5]);
}
console.log('12 card comparisons passed, four toggles: images and bulk buttons each 5 -> 1 including initial render');
