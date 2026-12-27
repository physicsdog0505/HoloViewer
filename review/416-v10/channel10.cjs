const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync('site/assets/playback-tabs.js','utf8');
function mount(kind){
 const events={},ctx={crypto,BroadcastChannel,location:{origin:'https://test.invalid'},setTimeout,
 document:{currentScript:{dataset:{page:kind}},documentElement:{dataset:{}},hidden:true,hasFocus:()=>false,getElementById:()=>null},
 HoloSongLab:{playback:()=>({playing:{playing:true},current:{id:'private'}})},
 addEventListener:(k,fn)=>events[k]=fn};
 ctx.window=ctx.top=ctx;
 vm.runInNewContext(src,ctx);
 return {scan:ctx.HoloPlaybackTabs.scan,close:()=>events.pagehide()};
}
(async()=>{
 const home=mount('home'),music=mount('music');
 try{
  const result=await home.scan();
  assert.equal(result.status,'candidate');
  assert.equal(result.tabs.length,2);
  assert(!JSON.stringify(result).includes('private'));
  music.close();
  assert.equal((await home.scan()).status,'none_reported');
  console.log('Native Node BroadcastChannel passed');
 }finally{home.close();music.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
