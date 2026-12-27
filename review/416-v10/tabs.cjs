const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const fixture=new Function('require',fs.readFileSync(__dirname+'/check.cjs','utf8').split('let passed=0;')[0]+';return fixture')(require);
const src=fs.readFileSync('site/assets/playback-tabs.js','utf8');
const channels=new Set(),log=[];
class Channel{
 constructor(){channels.add(this)}
 close(){channels.delete(this)}
 postMessage(data){
  log.push(data);
  for(const dest of channels)if(dest!==this)queueMicrotask(()=>dest.onmessage?.({data:structuredClone(data)}));
 }
}
function mount(kind,c={},BC=Channel){
 const events={},tools={};
 Object.assign(c,{crypto,location:{origin:'https://test.invalid'},setTimeout, BroadcastChannel:BC,
 addEventListener:(k,f)=>events[k]=f,document:{currentScript:{dataset:{page:kind}},documentElement:{dataset:{}},
 modelContext:{registerTool:t=>tools[t.name]=t},hidden:true,hasFocus:()=>false,getElementById:()=>null}});
 c.window=c.top=c;
 vm.runInNewContext(src,c);
 return {...c.HoloPlaybackTabs,tools,events};
}
let n=0;
function eq(a,b,label){assert.deepEqual(a,b,label);console.log('ok',++n,label)}
(async()=>{
 const home=mount('home'),a=fixture(),b=fixture(),ta=mount('viewer',a.c),tb=mount('viewer',b.c);
 const song=mount('music',{HoloSongLab:{playback:()=>({revision:'private',current:{id:'secret'},playing:{title:'test title',playing:false}})}});
 const [one,two]=await Promise.all([home.scan(),ta.scan()]);
 eq(one.status,'ambiguous','multiple playing tabs');
 eq(two.tabs.length,4,'overlapping scans');
 eq(new Set(one.tabs.map(t=>t.tabId)).size,4,'unique document ids');
 eq(one.tabs.find(t=>t.tabId===tb.here().tabId).playing,2,'background players');
 eq(/secret|private|test title|Miko|486|revision|videoId/.test(JSON.stringify(log)),false,'bus omits metadata');
 eq(song.here().selected.id,'secret','local selected song');
 eq(ta.here().tracks[1].label,'486','local player label');
 eq(Object.keys(home.tools).length,2,'read-only tools');
 eq(JSON.parse(await home.tools.holodocchi_tabs_here.execute({})).kind,'home','tool read');
 const cmd=a.cmd(41);
 eq(b.execute(cmd).code,'stale','same video other tab rejected');
 eq(b.writes.length,0,'no write to other tab');
 eq(a.execute(cmd).code,'confirmed','local mixer accepted');
 eq(ta.here().tracks[1].base,41,'verify local volume');
 eq(a.pin().code,'confirmed','local primary');
 eq(ta.here().primary,a.b,'verify local primary');
 eq(tb.here().primary===a.b,false,'other primary unchanged');
 const rogue=new Channel();
 rogue.postMessage({type:'execute',nonce:crypto.randomUUID(),action:'setTrackVolume',value:11});
 await Promise.resolve();
 eq(ta.here().tracks[1].base,41,'bus cannot execute');
 tb.events.pagehide();
 eq((await home.scan()).status,'candidate','closed tab removed');
 tb.events.pageshow();
 eq((await home.scan()).status,'ambiguous','restored tab returns');
 const local=mount('home',{},null);
 eq((await local.scan()).scope,'this_document','fallback');
 a.players.concat(b.players).forEach(p=>p.state=2);
 eq((await home.scan()).status,'none_reported','paused');
 eq((await home.tools.holodocchi_tabs_scan.execute({},{signal:{aborted:true}})),JSON.stringify({code:'cancelled'}),'cancel');
 console.log(n,'tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
