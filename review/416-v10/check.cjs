// Run from the repository root. Exercise the actual viewer adapter with fake YT I/O.
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const src=name=>fs.readFileSync('site/assets/'+name+'.js','utf8');
const viewer=src('viewer-standalone');
function section(a,b){
 const start=viewer.indexOf(a),end=viewer.indexOf(b,start+1);
 assert(start>=0&&end>start,a);
 return viewer.slice(start,end);
}
const selected=[
 section('function setSidebarHidden(', 'function flashImmersiveBar'),
 section('function isSidebarEffectivelyHidden(', 'function syncSidebarToggleButtons'),
 section('function setDiscussionSource(', 'discussionPttTab?.addEventListener'),
 section('function activeTranscriptSource(', 'function renderTranscriptRows'),
 section('function setTranscriptMode(', '\n}').concat('\n}'),
 section('function appendMultiStream(', 'function ensureDragDropOverlay('),
 section('function switchWatchMode(', 'function commitSingleStream'),
 section('function streamCatalogRow(', 'function streamAvatarUrl'),
 section('function collabState(', '\n}').split('\n')[0],
 section('function catalogName(', '\n}').split('\n')[0],
 section('function playViewerAll()', "playAll.addEventListener('click',playViewerAll)"),
 section('function setPrimary(','function handleFocusAvatarClick'),
 section('function currentLayoutPreset(','function setLayoutPreset'),
 section('function playerDisplayLabel(','function mobileSecondaryIndexes'),
 section('function focusConcealsIndex(','function viewerStateIsQuiet'),
 section('if(mixerController && window.createHoloViewerControls','carousel.checked=currentLayoutPreset()')
].join('\n');
function fixture(n=2,doc){
 const streams=Array.from({length:n},(_,i)=>({videoId:String(i).repeat(11),label:['Miko','486','Ayame','Pekora'][i]}));
 const writes=[];
 const makePlayer=i=>({
  current:120,getCurrentTime(){return this.current},getDuration(){return 600},seekTo(t){this.current=t},
  destroy(){this.destroyed=true},
  v:100,m:false,getVolume(){return this.v},isMuted(){return this.m},state:1,getPlayerState(){return this.state},playVideo(){this.state=1},pauseVideo(){this.state=2},
  setVolume(v){writes.push(i);this.v=v},mute(){this.m=true},unMute(){this.m=false}
 });
 const players=streams.map((s,i)=>makePlayer(i));
 const noop=()=>{};
 const card=()=>({classList:{contains:()=>false},dataset:{},remove(){this.removed=true}});
 const c={setTimeout,document:{...doc,getElementById:()=>null,body:{classList:{toggle:noop}}},
  sidebarHidden:false,desktopSidebarMedia:{matches:true},grid24Controller:null,syncSidebarToggleButtons:noop,
  pttPanel:{hidden:false,classList:{toggle:noop}},transcriptMode:false,discussionSource:'ptt',hasVodGuide:()=>false,
  viewerPrimaryVideoId:()=>streams[c.primaryIndex].videoId,viewerLocalSubtitleMode:'holodocchi',
  viewerVodSubtitle:null,viewerLocalSubtitleSlots:{},vodTranscriptPane:{},vodTranscriptBack:null,vodTranscriptFollow:null,
  transcriptAutoFollow:false,renderTranscriptRows:noop,refreshYoutubeChat:noop,
  vodMusicSetlist:null,vodChapters:null,vodMusicSetlistPane:null,vodChaptersPane:null,youtubeChatPane:{classList:{remove:noop}},
  discussionPttTab:null,discussionYoutubeTab:null,discussionMusicTab:null,youtubeChatIdentity:'',youtubeChatFrame:null,
  confirmedLiveIds:new Set(),catalogRows:[],pttContext:{},collabManaged:false,archiveVodEntry:false,
  archiveWindows:new Map(),relayController:null,secondaryOffset:0,prewarmedIndexes:new Set(),
  equalAudioMutedIds:new Set(),stage:{querySelector:()=>null,append:noop},safeAvatar:()=>null,
  renderControls:noop,renderLiveRail:noop,syncAudioVisualState:noop,updateUrl:noop,setCollabAutoSync:noop,
  createPlayerCard:i=>c.playerCards[i]=card(),YT:{Player:true,PlayerState:{PLAYING:1}},
  mountPlayerAt(i,play){players[i]=makePlayer(i);players[i].state=play?1:2;c.mixerController.applyToPlayerAt(i)},
  applyModeClass:noop,clearTimeout,clearInterval,carouselTimer:null,carouselPrewarmTimer:null,carousel:{},
  flashTransport:noop,playAll:{},pauseAll:{},multiPlaybackIntent:null,
  focusSuppressedPlayers:new Set(),focusResumePlayers:new Set(),crypto:require('node:crypto').webcrypto,streams,players,primaryIndex:0,audioMaster:0,
  FOCUS_VISIBLE_SLOTS:4,lockedIndex:null,layout:'primary',watchMode:'multi',equalAudioAll:false,
  mobileViewerMedia:{matches:false},viewingTimelineActive:()=>false,pttFollowing:true,
  userManuallyToggledSidebar:false,userManuallyPickedDiscussion:false,
  playerCards:streams.map(card),setAudioMaster:i=>c.audioMaster=i,
  applyLayout:noop,mountCallOverlay:noop,resolvePrimaryPtt:noop,repinPttAfterLayout:noop,startCarousel:noop};
 c.window=c;
 const mix=c.mixerController=require(process.cwd()+'/site/assets/viewer-mixer.js').createController({
  storage:null,getStreams:()=>streams,getPlayers:()=>players,getWatchMode:()=>c.watchMode,
  getAudioMaster:()=>c.audioMaster,getEqualAudioAll:()=>c.equalAudioAll&&c.layout==='equal',
  syncLegacyFlags:o=>{
   if(o.equalAudioAll!==undefined&&c.layout==='equal')c.equalAudioAll=o.equalAudioAll;
   if(o.audioMaster!==undefined)c.audioMaster=o.audioMaster
  }
 });
 mix.setMasterVolume(100);
 vm.runInNewContext(src('viewer-controls')+'\n'+selected,c);
 const {read,execute}=c.HoloDocchiViewer;
 let id=0;
 const cmd=(value=60)=>({action:'setTrackVolume',value,videoId:streams[1]?.videoId,revision:read().revision,requestId:String(++id)});
 const pin=()=>execute({...cmd(),action:'pinPicture',value:undefined});
 writes.length=0;
 return {c,read,execute,cmd,pin,writes,mix,players,b:streams[1]?.videoId};
}
let passed=0;
function test(name,fn){fn(fixture());console.log('PASS',name);passed++}
test('inactive channel stays silent',({execute,cmd,writes,c,players})=>{
 assert.equal(execute(cmd()).code,'confirmed');assert.deepEqual(writes,[1]);assert(players[1].m);assert(!c.equalAudioAll)
});
test('mixed volume only writes B',({c,execute,cmd,mix,writes,players})=>{
 c.layout="equal";c.equalAudioAll=true;mix.setMasterVolume(80);writes.length=0;assert.equal(execute(cmd()).code,'confirmed');
 assert.deepEqual(writes,[1]);assert.deepEqual(players.map(p=>p.v),[80,48]);assert(!players[1].m)
});
test('explicit mute preserved',({c,mix,b,cmd,execute,players})=>{
 c.layout="equal";c.equalAudioAll=true;mix.toggleTrackMute(b,true);execute(cmd());assert(mix.getTrackState(b).muted&&players[1].m)
});
test('iframe mute preserved',({c,mix,cmd,execute,players})=>{
 c.layout="equal";c.equalAudioAll=true;mix.applyAllOutputs();players[1].mute();assert.equal(execute(cmd()).code,'confirmed');assert(players[1].m)
});
test('Solo preserved',({mix,execute,cmd,read})=>{
 mix.toggleTrackSolo('00000000000',true);execute(cmd());assert(read().tracks[0].solo);assert.equal(read().tracks[1].output,0)
});
test('Ducking preserved',({mix,execute,cmd,read})=>{
 mix.setDucking({enabled:true,mainVideoId:'00000000000',ratio:0.25});execute(cmd());assert.equal(read().tracks[1].output,15)
});
test('pin without audio writes',({pin,read,b,writes})=>{
 assert.equal(pin().code,'confirmed');assert.equal(read().primary,b);assert.equal(read().audioMaster,'00000000000');assert.deepEqual(writes,[])
});
test('manual controls retain previous behavior',({c,mix,b})=>{
 c.layout="equal";mix.toggleTrackMute(b,true);mix.setTrackBase(b,40);assert(!mix.getTrackState(b).muted);assert(c.equalAudioAll);c.setPrimary(1);assert.equal(c.audioMaster,1)
});
test('duplicate and conflict',({execute,cmd,writes})=>{
 const x=cmd();execute(x);assert.equal(execute(x).code,'duplicate');assert.equal(execute({...x,value:3}).code,'conflict');assert.deepEqual(writes,[1])
});
test('stale snapshot after switch',({cmd,execute,c,writes})=>{
 const x=cmd();c.streams.reverse();assert.equal(execute(x).code,'stale');assert.deepEqual(writes,[])
});
test('reject invalid targets and volumes',({execute,cmd,writes})=>{
 for(const v of [-1,101,NaN,null,2.5,'60'])assert.equal(execute(cmd(v)).code,'invalid_volume');
 assert.equal(execute({...cmd(),videoId:'unknown'}).code,'unknown_video');assert.deepEqual(writes,[])
});
test('player did not apply volume',({execute,cmd,players})=>{
 players[1].setVolume=()=>{};assert.equal(execute(cmd()).code,'unconfirmed')
});
test('hidden or unready',({c,players,execute,cmd})=>{
 c.playerCards[1].hidden=true;assert.equal(execute(cmd()).code,'unavailable');c.playerCards[1].hidden=false;
 players[1]=null;assert.equal(execute(cmd()).code,'unavailable')
});
test('unsupported layouts',({c,pin})=>{
 c.layout='equal';assert.equal(pin().code,'unavailable');assert.equal(fixture(5).pin().code,'unavailable');
 const f=fixture(4);assert.equal(f.pin().code,'confirmed');f.c.mobileViewerMedia.matches=true;assert.equal(f.pin().code,'unavailable')
});
function send(f,action,value){
 const cmd={...f.cmd(),action,value};
 if(action.endsWith('All'))delete cmd.videoId;
 return f.execute(cmd)
}
test('mute is isolated and idempotent',f=>{
 f.c.layout='equal';f.c.equalAudioAll=true;f.mix.applyAllOutputs();f.writes.length=0;
 for(const value of [true,true,false]){
  const r=send(f,'setTrackMuted',value);
  assert.equal(r.code,'confirmed');assert.equal(r.state.tracks[1].playerMuted,value);
  assert.equal(r.state.mixAll,true)
 }
 assert.deepEqual(f.writes,[1,1,1])
});
test('unmute does not reroute an inactive source',f=>{
 send(f,'setTrackMuted',true);
 const r=send(f,'setTrackMuted',false);
 assert.equal(r.state.tracks[1].muted,false);assert(r.state.tracks[1].playerMuted);
 assert(!r.state.mixAll)
});
test('exclusive source leaves picture unchanged',f=>{
 send(f,'setTrackMuted',true);f.writes.length=0;
 const r=send(f,'listenOnly');assert.equal(r.code,'confirmed');
 assert.equal(r.state.audioMaster,f.b);assert.equal(r.state.primary,'00000000000');
 assert.deepEqual(f.players.map(p=>p.m),[true,false]);assert.deepEqual(f.writes,[0,1])
});
test('exclusive source under ducking',f=>{
 f.mix.setDucking({enabled:true,mainVideoId:'00000000000',ratio:.25});
 const r=send(f,'listenOnly');assert.equal(r.code,'confirmed');assert.equal(r.state.tracks[1].output,100)
});
test('zero volume cannot become sole source',f=>{
 f.execute(f.cmd(0));assert.equal(send(f,'listenOnly').code,'unavailable');assert(!f.players[0].m)
});
test('group transport and single viewer',f=>{
 for(const x of [f,fixture(1),fixture(4)]){
  assert.equal(send(x,'pauseAll').code,'confirmed');assert(x.players.every(p=>p.state===2));
  assert.equal(send(x,'playAll').code,'confirmed');assert(x.players.every(p=>p.state===1))
 }
});
test('partial playback identifies failed window',()=>{
 const f=fixture(4);send(f,'pauseAll');f.players[2].playVideo=()=>{};
 const r=send(f,'playAll');assert.equal(r.code,'unconfirmed');assert.deepEqual([...r.pending],['22222222222'])
});
test('ignore stale play command after manual pause',f=>{
 const cmd={requestId:'old',revision:f.read().revision,action:'playAll'};
 f.players[0].pauseVideo();assert.equal(f.execute(cmd).code,'stale')
});
test('hidden track blocks group play',f=>{
 f.c.playerCards[1].hidden=true;assert.equal(send(f,'playAll').code,'unavailable')
});
test('malformed payloads',f=>{
 assert.equal(send(f,'setTrackMuted','false').code,'invalid');
 assert.equal(send(f,'listenOnly',true).code,'invalid');
 assert.equal(f.execute({...f.cmd(),action:'playAll',value:undefined}).code,'invalid');
 assert.equal(send(f,'unknown').code,'unsupported');assert.deepEqual(f.writes,[])
});
const rabbit='Rabbit_1234';
function live(f){
 f.c.catalogRows.push({video_id:rabbit,channel_title:'Pekora',state:'live'});
}
function request(f,action,videoId,value){
 return {...f.cmd(value),action,videoId,value}
}
function vod(f){
 f.c.catalogRows.push({video_id:f.b,lifecycle_state:'ended'});
}
test('add live muted without restarting other players',f=>{
 live(f);const original=f.players.slice();
 const cmd=request(f,'addStream',rabbit);
 const r=f.execute(cmd);
 assert.equal(r.code,'confirmed');assert.equal(r.state.tracks.length,3);
 assert(f.players[2].m);assert.equal(f.players[2].state,1);assert.deepEqual(f.writes,[2]);
 original.forEach((p,i)=>assert.equal(f.players[i],p));
 assert.equal(f.execute(cmd).code,'duplicate');
 assert.equal(f.execute(request(f,'addStream',rabbit)).code,'already_present');
});
test('single to multi preserves pause',()=>{
 const f=fixture(1);live(f);f.c.watchMode='single';f.players[0].pauseVideo();
 const p=f.players[0];assert.equal(f.execute(request(f,'addStream',rabbit)).code,'confirmed');
 assert.equal(f.c.watchMode,'multi');assert.equal(f.players[0],p);assert.equal(f.players[1].state,2)
});
test('do not accept arbitrary ids or upcoming streams',f=>{
 live(f);f.c.catalogRows[0].state='upcoming';
 assert.equal(f.execute(request(f,'addStream',rabbit)).code,'unavailable');
 assert.equal(f.execute(request(f,'addStream','random_1234')).code,'unavailable');
 assert.equal(f.players.length,2)
});
test('candidate went offline',f=>{
 live(f);const cmd=request(f,'addStream',rabbit);f.c.catalogRows[0].state='ended';
 assert.equal(f.execute(cmd).code,'stale')
});
test('loading is not confirmed',f=>{
 live(f);f.c.mountPlayerAt=()=>{};
 assert.equal(f.execute(request(f,'addStream',rabbit)).code,'unconfirmed')
});
test('remove secondary keeps remaining volume and player',f=>{
 const p=f.players[0],other=f.players[1];p.v=33;p.m=true;
 const r=f.execute(request(f,'removeStream',f.b));
 assert.equal(r.code,'confirmed');assert.deepEqual(f.writes,[]);assert.equal(p.v,33);assert(p.m);
 assert.equal(p,f.players[0]);assert(other.destroyed);
 assert.equal(f.execute(request(f,'removeStream',f.c.streams[0].videoId)).code,'unavailable')
});
test('remove primary chooses next, preserves other audio master',()=>{
 const f=fixture(3);f.pin();const r=f.execute(request(f,'removeStream',f.b));
 assert.equal(r.code,'confirmed');assert.equal(r.state.primary,'22222222222');
 assert.equal(r.state.audioMaster,'00000000000');assert.equal(f.c.lockedIndex,1);
 assert.equal(f.c.playerCards[1].dataset.index,'1')
});
test('remove final-position primary chooses previous',f=>{
 f.pin();const r=f.execute(request(f,'removeStream',f.b));assert.equal(r.state.primary,'00000000000')
});
test('remove audio master leaves survivors quiet',f=>{
 send(f,'listenOnly');const r=f.execute(request(f,'removeStream',f.b));
 assert.equal(r.code,'confirmed');assert.equal(r.state.audioMaster,r.state.primary);assert(f.players[0].m)
});
test('managed views and capacity guard',f=>{
 live(f);f.c.collabManaged=true;
 assert(!f.read().candidates.length);assert.equal(f.execute(request(f,'removeStream',f.b)).code,'unavailable');
 f.c.collabManaged=false;f.c.mobileViewerMedia.matches=true;assert(!f.read().candidates.length);
 const full=fixture(4);live(full);assert(!full.read().candidates.length)
});
test('progress does not expire a relative command or move the wrong player',f=>{
 vod(f);const cmd=request(f,'seekBy',f.b,-30);f.players[1].current=125;
 const r=f.execute(cmd);assert.equal(r.code,'confirmed');assert.equal(r.targetSeconds,95);
 assert.equal(f.players[0].current,120);assert.equal(f.execute(cmd).code,'duplicate');assert.equal(f.players[1].current,95)
});
test('absolute jump and range checks',f=>{
 vod(f);assert.equal(send(f,'seekTo',250).code,'confirmed');assert.equal(f.players[1].current,250);
 for(const t of ['40',-1,1.5,Infinity])assert.equal(send(f,'seekTo',t).code,'invalid_time');
 assert.equal(send(f,'seekTo',600).code,'out_of_range');assert.equal(f.players[1].current,250)
});
test('clamp relative jump',f=>{
 vod(f);assert.equal(send(f,'seekBy',-500).targetSeconds,0);
 assert.equal(send(f,'seekBy',1000).targetSeconds,599.9)
});
test('unknown, live, and synchronized streams cannot seek',f=>{
 assert.equal(send(f,'seekBy',30).code,'unavailable');
 vod(f);f.c.confirmedLiveIds.add(f.b);assert.equal(send(f,'seekTo',0).code,'unavailable');
 f.c.confirmedLiveIds.clear();f.c.viewingTimelineActive=()=>true;assert.equal(send(f,'seekBy',30).code,'unavailable')
});
test('VOD metadata for single view, preserves pause',()=>{
 const f=fixture(1);const id=f.c.streams[0].videoId;f.c.pttContext={videoId:id,mode:'vod'};
 f.players[0].pauseVideo();assert.equal(f.execute(request(f,'seekTo',id,12)).code,'confirmed');
 assert.equal(f.players[0].state,2)
});
test('ignored seek reports unconfirmed',f=>{
 vod(f);f.players[1].seekTo=()=>{};assert.equal(send(f,'seekTo',84).code,'unconfirmed')
});

function panel(f,action){return f.execute(request(f,action,undefined))}
test('desktop sidebar actions preserve player selection',f=>{
 f.pin();
 for(const [action,name] of [['hideSidebar','hidden'],['showChat','youtube'],['showPtt','ptt']]){
  const r=panel(f,action);assert.equal(r.code,'confirmed');assert.equal(r.state.sidebar,name);
  assert.equal(r.state.primary,f.b);assert.equal(r.state.audioMaster,'00000000000')
 }
 assert.deepEqual(f.writes,[])
});
test('transcript scoped to current video',f=>{
 assert.equal(panel(f,'showTranscript').code,'unavailable');
 f.c.viewerVodSubtitle={videoId:f.b,cues:[{}]};assert.equal(panel(f,'showTranscript').code,'unavailable');
 f.pin();assert.equal(panel(f,'showTranscript').state.sidebar,'transcript');
 assert.equal(panel(f,'showPtt').state.sidebar,'ptt');
});
test('guide requires existing setlist or chapters',f=>{
 assert.equal(panel(f,'showGuide').code,'unavailable');
 f.c.hasVodGuide=()=>true;assert.equal(panel(f,'showGuide').state.sidebar,'music')
});
test('mobile sidebar not advertised',f=>{
 f.c.desktopSidebarMedia.matches=false;assert.equal(panel(f,'hideSidebar').code,'unavailable')
});
test('restore sound after removing exclusive source',f=>{
 send(f,'listenOnly');f.execute(request(f,'removeStream',f.b));
 const r=f.execute(request(f,'setTrackMuted','00000000000',false));
 assert.equal(r.code,'confirmed');assert.equal(f.players[0].m,false)
});
test('raise volume from zero unmutes player',f=>{
 f.c.layout='equal';f.c.equalAudioAll=true;f.mix.applyAllOutputs();
 assert.equal(f.execute(f.cmd(0)).code,'confirmed');
 assert.equal(f.read().tracks[1].base,0);assert(f.players[1].m);
 const r=f.execute(f.cmd(50));
 assert.equal(r.code,'confirmed');assert.equal(r.state.tracks[1].base,50);
 assert.equal(r.state.tracks[1].muted,false);assert.equal(f.players[1].m,false);
 assert.equal(r.state.tracks[1].playerMuted,false);
});
test('panel marks manual sidebar and discussion choice',f=>{
 assert.equal(panel(f,'showChat').code,'confirmed');
 assert.equal(f.c.userManuallyToggledSidebar,true);
 assert.equal(f.c.userManuallyPickedDiscussion,true);
 f.c.userManuallyPickedDiscussion=false;
 assert.equal(panel(f,'hideSidebar').code,'confirmed');
 assert.equal(f.c.userManuallyToggledSidebar,true);
 assert.equal(f.c.userManuallyPickedDiscussion,false);
});
(async()=>{
 const tools={};
 const f=fixture(2,{modelContext:{registerTool:async t=>{tools[t.name]=t}}});
 await new Promise(resolve=>setImmediate(resolve));
 const reader=tools.holodocchi_viewer_read,writer=tools.holodocchi_viewer_control;
 const state=JSON.parse(await reader.execute({}));
 const cmd={revision:state.revision,action:'listenOnly',requestId:'wm',videoId:f.b};
 assert.equal(JSON.parse(await writer.execute(cmd,{signal:{aborted:true}})).code,'cancelled');
 assert.deepEqual(f.writes,[]);
 assert.equal(JSON.parse(await writer.execute(cmd)).code,'confirmed');
 assert.equal(JSON.parse(await writer.execute(cmd)).code,'duplicate');
 assert.equal(JSON.parse(await reader.execute({})).audioMaster,f.b);
 console.log('PASS WebMCP stub registration, cancellation, control, duplicate and readback');
 const delayed=fixture();
 let count=0;
 delayed.players[1].pauseVideo=function(){count++;setTimeout(()=>this.state=2,10)};
 const res=await delayed.c.HoloDocchiViewer.executeAndCheck({requestId:'wait',revision:delayed.read().revision,action:'pauseAll'});
 assert.equal(res.code,'confirmed');assert.equal(count,1);
 console.log('PASS delayed player response without command replay');
 console.log(passed+2,'tests passed');
})().catch(e=>{console.error(e);process.exitCode=1});
