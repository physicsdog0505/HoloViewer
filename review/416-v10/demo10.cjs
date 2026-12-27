const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(process.argv[2],'utf8');
class El{
 children=[];value='';textContent='';
 append(...xs){this.children.push(...xs)}
 replaceChildren(...xs){this.children=xs}
 setAttribute(k,v){this[k]=v}
 showModal(){this.open=true}
 close(){this.open=false;this.onclose?.()}
 select(){}
 click(){assert(!this.disabled);return this.onclick()}
 all(){return [this,...this.children.flatMap(x=>x instanceof El?x.all():[])]}
}
let beeps=0;
const nodes=new Map([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],new El()]));
const get=id=>nodes.get(id),tools=new Map();
const ctx={setTimeout:fn=>queueMicrotask(fn),crypto,structuredClone,document:{getElementById:get,createElement:()=>new El(),modelContext:{registerTool:t=>tools.set(t.name,t)}},
 AudioContext:class{sampleRate=8000;currentTime=0;async resume(){}async close(){}createBuffer(){return {getChannelData:()=>new Float32Array(1200)}}createBufferSource(){return {connect(){},start(){beeps++}}}}};
ctx.window=ctx.top=ctx.self=ctx;
vm.runInNewContext(html.split('<script>')[1].split('</script>')[0],ctx);
const read=ctx.HoloSongLab.read;
const press=name=>get('labEdges').all().find(x=>x.textContent===name).click();
(async()=>{
 await Promise.resolve();
 assert.equal(tools.size,7);
 const call=async(name,args={})=>JSON.parse(await tools.get('holodocchi_music_'+name).execute(args));
 assert.equal((await call('capabilities')).agentAudio,'unknown');
 assert.equal((await call('capabilities')).simulation,true);
 get('labInspect').click();
 assert.match(get('labDiagnostics').textContent,/7 個/);
 const s=await call('draft');
 assert.equal(s.current.start,280);
 const q={revision:s.revision,id:s.selected,start:281.3,end:468.4,reason:'test'};
 assert.equal((await call('set_times',q)).code,'applied');
 assert.equal((await call('set_times',q)).code,'stale');
 assert.equal(read().current.end,468.4);
 for(const n of [-5,-1,-.5,-.1,.1,.5,1,5]){
  const name=(n>0?'+':'')+n+' 秒';
  assert.equal(get('labEdges').all().filter(x=>x.textContent===name).length,2);
  press(name);assert.equal(read().proposal.start,Math.round((281.3+n)*10)/10);
  get('labDiscard').click();
 }
 press('+0.5 秒');press('採用開頭');
 assert.equal(read().current.start,281.8);
 assert.match(get('labHistory').textContent,/面板採用/);
 await press('A 原始');assert.equal(read().playing.seconds,270);
 await press('B 目前');assert.equal(read().playing.seconds,271.8);
 get('labUndo').click();assert.equal(read().current.start,281.3);
 get('labUndo').click();assert.equal(read().current.start,280);
 get('demoStart').value='284.5';get('demoEnd').value='';get('demoApply').click();
 assert.equal(read().current.start,284.5);assert.equal(read().current.end,470);
 await get('labProbe').click();assert(beeps>=2&&beeps<=6);
 get('labAnswer').value=String(beeps);get('labCheckAudio').click();
 assert.match(get('labStatus').textContent,/次數相符/);
 console.log('V10 simulated UI, WebMCP + probe passed');
})().catch(e=>{console.error(e);process.exitCode=1});
