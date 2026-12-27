// From repository root: node review/416-v11/compact.cjs /path/to/demo.html
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const dir=path.resolve(__dirname,'../416-v10');
function fixture(file,expr){
 const s=fs.readFileSync(path.join(dir,file+'.cjs'),'utf8');
 const end=s.indexOf('(async()=>{');
 assert(end>0);
 return new Function('require','__dirname','process',s.slice(0,end)+'\nreturn '+expr)(require,dir,process);
}
let passed=0;
function eq(a,b,label){assert.deepEqual(a,b,label);passed++}
const bytes=o=>Buffer.byteLength(JSON.stringify(o));
const metrics=[];
function measure(task,full,compact){
 const size=xs=>xs.map(bytes).reduce((a,b)=>a+b,0);
 const large=size(full),small=size(compact);
 assert(small<large,task);
 metrics.push({task,fullCalls:full.length,compactCalls:compact.length,fullBytes:large,compactBytes:small});
}
(async()=>{
 const {mount,music,fixture:makeViewer}=fixture('session','({mount,music,fixture})');
 const home=mount('home');
 eq(home.guide({task:'timing'}).code,'unsupported_task','wrong page');
 eq(home.guide({task:'live'}).first,'holodocchi_search');
 const {search,prepare,rows,events,both,collab,a,b,tools,month}=fixture('search','({search,prepare,rows,events,both,collab,a,b,tools,month})');
 const normal=await search({...both,status:'live'});
 const prepared=prepare({revision:normal.revision,ids:[a,b]});
 const plan={...both,status:'live',prepareLive:true};
 const fast=JSON.parse(await tools.holodocchi_search.execute(plan));
 eq(fast.code,'prepared');eq(fast.url,prepared.url);
 measure('live pair',[normal,prepared],[fast]);
 eq((await search({...plan,members:['百鬼','35']})).primary,b);
 eq((await search({...plan,month})).code,'invalid_plan');
 eq((await search({...plan,members:['35','35']})).code,'duplicate_member');
 eq((await search({...plan,members:['35','486'],mode:'collabs'})).code,'no_match');
 eq((await search({...plan,mode:'collabs'})).code,'prepared');
 rows.push({...rows[0],video_id:'ZZZZZZZZZZZ'});
 eq((await search(plan)).code,'ambiguous_stream');
 rows.pop();
 const archived=await search({...collab,month,compact:true});
 eq(archived.results[0].tracks[1].subtitles,'listed');
 eq(prepare({revision:archived.revision,ids:[a,b]}).code,'prepared');
 const v=makeViewer(3),s=mount('viewer',v.c);
 await Promise.resolve();
 const invoke=async(name,args)=>JSON.parse(await s.tools.get('holodocchi_session_'+name).execute(args));
 const recipe=await invoke('guide',{task:'volume'});
 eq(recipe.first,'holodocchi_session_read');
 measure('task guide',[s.guide()],[recipe]);
 const x=await invoke('read',{compact:true,videoId:v.b});
 eq(x.tracks.length,1);eq(x.tracks[0].label,'486');
 eq((await invoke('read',{videoId:'bogus'})).code,'unknown_video');
 const command={...v.cmd(30),revision:x.revision,compact:true};
 const receipt=await v.c.HoloDocchiViewer.executeAndCheck(command);
 eq(receipt.code,'confirmed');eq(receipt.track.base,30);eq('state' in receipt,false);
 eq((await v.c.HoloDocchiViewer.executeAndCheck(command)).code,'duplicate');
 const baseline=makeViewer(3);
 measure('known volume',[baseline.read(),baseline.execute(baseline.cmd(30))],[x,receipt]);
 const all=await invoke('read',{compact:true});
 const levels=all.tracks.slice(1).map(t=>({videoId:t.videoId,value:36}));
 const mix=await invoke('run',s.cmd('mix',{compact:true,levels}));
 eq(mix.code,'confirmed');eq(mix.changed.length,2);eq(mix.canRestore,true);
 eq(mix.changed.some(t=>t.videoId===all.tracks[0].videoId),false);
 eq((await s.do('restore',{compact:true})),'confirmed');
 const bad=await s.run(s.cmd('mix',{compact:true,levels,tabId:'wrong'}));
 eq(bad.code,'wrong_tab');eq('state' in bad,false);
 eq((await s.do('mix',{compact:true,revision:'old',levels})),'stale');
 eq((await s.do('mix',{compact:true,levels:[levels[0],levels[0]]})),'invalid');
 const m=music(),m2=music();
 const input=m.read({compact:true});
 eq('items' in input,false);
 const next=await m.run(m.cmd('next',{compact:true}));
 eq(next.code,'confirmed');eq(next.position,2);eq('state' in next,false);
 measure('next song',[m2.read(),await m2.run(m2.cmd('next'))],[input,next]);
 const {tools:mt}=fixture('demo10','({tools})');
 await Promise.resolve();
 const song=async(name,args={})=>JSON.parse(await mt.get('holodocchi_music_'+name).execute(args));
 const d=await song('draft',{compact:true});
 eq('items' in d,false);eq(d.title,'夏夜電車');
 const q={id:d.selected,revision:d.revision,compact:true,start:281.3,end:468.4,reason:'specified'};
 const changed=await song('set_times',q);
 eq(changed.code,'applied');eq(changed.start,281.3);eq(changed.end,468.4);
 eq((await song('set_times',q)).code,'stale');
 eq((await song('draft')).items.length,3);
 for(const n of [3,30,100,500]){
  const tracks=Array.from({length:n},(_,i)=>({i:i+1,s:100+210*i,e:270+210*i,t:'Demo '+(i+1),sg:['Ayame']}));
  const core=require(process.cwd()+'/site/assets/music-studio.js');
  const lab=global.HoloMusicStudioCore.create({catalog:()=>({streams:[{video_id:'DemoVideo01',tracks}]}),clock:()=>null});
  lab.modify({revision:lab.read().revision,action:'album',videoId:'DemoVideo01'});
  const before=lab.read(),short=lab.read({compact:true});
  const out=lab.modify({id:short.selected,revision:short.revision,action:'setTimes',reason:'specified',start:101.3,end:269.2});
  const after=lab.read();
  eq(out.code,'applied');eq(after.current.start,101.3);
  measure(n+' songs read',[before],[short]);
 }
 console.log(passed,'checks passed');
 console.log(JSON.stringify(metrics,null,2));
})().catch(e=>{console.error(e);process.exitCode=1});
