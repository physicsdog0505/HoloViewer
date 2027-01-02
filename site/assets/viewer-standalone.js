'use strict';
// Instantiate each formatter on first use, then share it across timeline ticks.
const viewerTime=(()=>{
 const formats=new Map();
 function format(key,options){
  if(!formats.has(key))formats.set(key,new Intl.DateTimeFormat(key==='day'?'en-CA':'zh-TW',{timeZone:'Asia/Taipei',...options}));
  return formats.get(key);
 }
 function day(date){
  const parts=format('day',{year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
  const out=Object.fromEntries(parts.filter(part=>part.type!=='literal').map(part=>[part.type,part.value]));
  return out.year+'-'+out.month+'-'+out.day;
 }
 function clock(date,seconds=false){
  const options={hour:'2-digit',minute:'2-digit',hour12:false};
  if(seconds)options.second='2-digit';
  return format(seconds?'seconds':'minutes',options).format(date);
 }
 return {day,clock};
})();

const API_BASE=String(window.HOLOVIEWER_CONFIG?.apiBase||'').replace(/\/$/,'');
const PTT_ARCHIVE_MONTHS=window.HOLOVIEWER_CONFIG?.pttArchiveMonths||{};
const PTT_ARCHIVE_ANCHOR='youtube-liveStreamingDetails-actualStartTime';
const PTT_ARCHIVE_SCHEMA='ptt-r2-archive-v1';
const PTT_POLL_MS=20000;
const VOD_PTT_HISTORY_PAGE_CAP=20;
let params=new URLSearchParams(location.search);
const FOCUS_VISIBLE_SLOTS=4;
const CAROUSEL_PREWARM_LEAD_MS=5000;
const CAROUSEL_WARM_POOL_THRESHOLD=8;
const EQUAL_MOUNT_IMMEDIATE=4;
const EQUAL_MOUNT_BATCH_SIZE=2;
const EQUAL_MOUNT_BATCH_MS=180;
const HOME_FILTER_KEY='holoviewer-live-filter';
const HOME_FILTERS=new Set(['hololive','holostars','mekpark','all']);
function extractStreamIdParam(raw){
 const s=String(raw||'').trim();
 if(/^[A-Za-z0-9_-]{11}$/.test(s))return s;
 try{
  const u=new URL(s);
  if(['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be','www.youtu.be'].includes(u.hostname.toLowerCase())){
   const cand=u.hostname.toLowerCase().includes('youtu.be')
    ?u.pathname.split('/')[1]
    :u.pathname==='/watch'
     ?u.searchParams.get('v')
     :['live','embed','shorts','v'].includes(u.pathname.split('/')[1])
      ?u.pathname.split('/')[2]
      :'';
   if(/^[A-Za-z0-9_-]{11}$/.test(String(cand||'')))return String(cand);
  }
 }catch{}
 return '';
}
let shareTargetFallbackState=null;
function normalizeIncomingShareParams(sp){
 if(!sp.has('url')&&!sp.has('text')&&!sp.has('title'))return null;
 const rawUrl=String(sp.get('url')||'').trim();
 const rawText=String(sp.get('text')||'').trim();
 const rawTitle=String(sp.get('title')||'').trim();
 const extractFromCandidate=candidate=>{
  if(!candidate)return null;
  const direct=extractStreamIdParam(candidate);
  if(direct)return `/viewer/?stream=${direct}&ptt=video`;
  const tokens=String(candidate).match(/https?:\/\/[^\s"'<>]+/gi)||[];
  for(const rawTok of tokens){
   const cleaned=rawTok.replace(/[),.!?，。！？】」』)\]]+$/u,'');
   const yt=extractStreamIdParam(cleaned);
   if(yt)return `/viewer/?stream=${yt}&ptt=video`;
   try{
    const parsed=new URL(cleaned);
    if((parsed.hostname==='holodocchi.com'||parsed.hostname==='www.holodocchi.com'||parsed.hostname===location.hostname)&&parsed.pathname.startsWith('/viewer')){
     const relayVals=window.HoloViewerRelayCore?window.HoloViewerRelayCore.parseRelayParam(parsed.searchParams.getAll('relay')):[];
     if(relayVals.length)return `/viewer/?relay=${relayVals.join(',')}&ptt=video`;
     const foundIds=[
      ...parsed.searchParams.getAll('stream'),
      ...parsed.searchParams.getAll('v'),
      ...parsed.searchParams.getAll('streams').flatMap(x=>String(x||'').split(','))
     ].map(extractStreamIdParam).filter(Boolean);
     const uniq=[...new Set(foundIds)];
     if(uniq.length>1)return `/viewer/?streams=${uniq.join(',')}&ptt=video`;
     if(uniq.length===1)return `/viewer/?stream=${uniq[0]}&ptt=video`;
    }
   }catch{}
  }
  if(window.HoloViewerRelayCore){
   const ids=window.HoloViewerRelayCore.extractYoutubeIdsFromText(candidate);
   if(ids.length)return `/viewer/?stream=${ids[0]}&ptt=video`;
  }
  return null;
 };
 for(const field of [rawUrl,rawText,rawTitle]){
  const targetHref=extractFromCandidate(field);
  if(targetHref)return {matched:true,href:targetHref};
 }
 return {matched:false,raw:{url:rawUrl,text:rawText,title:rawTitle}};
}
{
 const hasDirectStream=params.has('stream')||params.has('streams')||params.has('v')||params.has('relay')||params.has('grid')||params.has('holodex')||params.has('collab_event');
 if(!hasDirectStream){
  const shareResult=normalizeIncomingShareParams(params);
  if(shareResult?.matched){
   history.replaceState(null,'',shareResult.href);
   params=new URLSearchParams(location.search);
  }else if(shareResult&&!shareResult.matched){
   shareTargetFallbackState=shareResult.raw;
  }
 }
}
const rawStreamParams=[
 ...params.getAll('stream'),
 ...params.getAll('v'),
 ...params.getAll('streams').flatMap(v=>String(v||'').split(','))
];
const initialRelayIds=window.HoloViewerRelayCore?window.HoloViewerRelayCore.parseRelayParam(params.getAll('relay')):[];
const explicitRelayStreamId=initialRelayIds.length
 ?(rawStreamParams.map(extractStreamIdParam).find(id=>initialRelayIds.includes(id))||'')
 :'';
function readBootCatalogMap(){
 try{
  const raw=localStorage.getItem('holoviewer-home-catalog-v1')||sessionStorage.getItem('holoviewer-home-catalog-v1');
  const parsed=JSON.parse(raw||'null');
  const map=new Map();
  for(const r of Array.isArray(parsed?.rows)?parsed.rows:[]){
   const id=String(r?.video_id||'');
   if(id)map.set(id,r);
  }
  return map;
 }catch{return new Map();}
}
const initialRelayStartIndex=initialRelayIds.length&&window.HoloViewerRelayCore
 ?window.HoloViewerRelayCore.resolveInitialRelayIndex(initialRelayIds,readBootCatalogMap(),explicitRelayStreamId)
 :0;
const effectiveInitialStreamIds=initialRelayIds.length
 ?[initialRelayIds[initialRelayStartIndex]||initialRelayIds[0]]
 :[...new Set(rawStreamParams.map(extractStreamIdParam).filter(Boolean))];
const streams=effectiveInitialStreamIds.map(id=>({videoId:id,label:id,channelId:''}));
const initialPrimaryStreamId=streams[0]?.videoId||'';
const rawChParam=String(params.get('ch')||'').trim();
if(streams.length===1&&/^UC[A-Za-z0-9_-]{22}$/.test(rawChParam)){
 streams[0].channelId=rawChParam;
 window.HoloUser?.trackVideoMeta?.(streams[0].videoId,{channel_id:rawChParam,channel_name:'',video_title:''});
}
const rawRequestedDay=String(params.get('day')||params.get('date')||'').trim();
const requestedDay=/^\d{4}-\d{2}-\d{2}$/.test(rawRequestedDay)?rawRequestedDay:'';
const initialGridParam=String(params.get('grid')||params.get('holodex')||'').trim();
let pendingInitialGridParam=initialGridParam;
if(!streams.length&&initialGridParam&&window.HoloViewerGrid24Core){
 const parsedInit=window.HoloViewerGrid24Core.parseHolodexMultiview(initialGridParam);
 if(parsedInit.ok){
  parsedInit.videoIds.forEach(id=>streams.push({videoId:id,label:id,channelId:''}));
 }
}
let layout=['equal','stack','primary','grid24'].includes(params.get('layout'))?params.get('layout'):(initialGridParam?'grid24':'equal');
let workspaceLayout=['sidebar','focus'].includes(params.get('workspace'))?params.get('workspace'):'sidebar';
let primaryIndex=Math.max(0,Math.min(Math.max(0,streams.length-1),Number(params.get('primary'))||0));
const rawAudioParam=params.get('audio');
let audioMaster=rawAudioParam!==null&&/^\d+$/.test(rawAudioParam)
 ?Math.max(0,Math.min(Math.max(0,streams.length-1),Number(rawAudioParam)))
 :primaryIndex;
let watchMode=initialRelayIds.length?'single':(params.get('mode')==='multi'||streams.length>1?'multi':'single');
const requestedPttMode=params.get('ptt')||'live';
const collabEventId=String(params.get('collab_event')||'');
const collabKind=['live','vod'].includes(params.get('collab_kind'))?params.get('collab_kind'):'';
const collabDay=/^\d{4}-\d{2}-\d{2}$/.test(String(params.get('collab_day')||''))?String(params.get('collab_day')):'';
const collabSyncVerified=collabKind==='vod'&&params.get('collab_sync')==='verified';
const collabManaged=Boolean(collabEventId&&collabKind);
function parseTimeParam(raw){
 const text=String(raw||'').trim();
 if(!text)return null;
 if(/^\d+(?:\.\d+)?s?$/i.test(text)){
  const val=Number(text.replace(/s$/i,''));
  return Number.isFinite(val)&&val>=0?Math.floor(val):null;
 }
 const hms=/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i.exec(text);
 if(hms&&(hms[1]||hms[2]||hms[3])){
  const total=(Number(hms[1]||0)*3600)+(Number(hms[2]||0)*60)+Number(hms[3]||0);
  return Number.isFinite(total)&&total>=0?total:null;
 }
 const colon=/^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/.exec(text);
 if(colon){
  const total=colon[3]!==undefined
   ?(Number(colon[1])*3600)+(Number(colon[2])*60)+Number(colon[3])
   :(Number(colon[1])*60)+Number(colon[2]);
  return Number.isFinite(total)&&total>=0?total:null;
 }
 return null;
}
const initialSeekSeconds=parseTimeParam(params.get('t')||params.get('start'));
function encodeCompactWindow(win){
 if(!win)return '';
 const startMs=Date.parse(String(win.start||'')),endMs=Date.parse(String(win.end||''));
 if(!/^[A-Za-z0-9_-]{11}$/.test(String(win.videoId||''))||!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs)return '';
 const startSec=Math.floor(startMs/1000);
 const durSec=Math.max(1,Math.round((endMs-startMs)/1000));
 return `${win.videoId}.${startSec.toString(36)}.${durSec.toString(36)}`;
}
function parseArchiveWindows(){
 const map=new Map();
 for(const raw of params.getAll('w').flatMap(v=>String(v||'').split(','))){
  const parts=String(raw||'').trim().split('.');
  if(parts.length!==3)continue;
  const [videoId,startB36,durB36]=parts;
  if(!/^[A-Za-z0-9_-]{11}$/.test(videoId)||!/^[0-9a-z]+$/i.test(startB36)||!/^[0-9a-z]+$/i.test(durB36))continue;
  const startSec=parseInt(startB36,36),durSec=parseInt(durB36,36);
  if(!Number.isFinite(startSec)||!Number.isFinite(durSec)||startSec<=0||durSec<=0)continue;
  const start=new Date(startSec*1000).toISOString().replace(/\.\d{3}Z$/,'Z');
  const end=new Date((startSec+durSec)*1000).toISOString().replace(/\.\d{3}Z$/,'Z');
  map.set(videoId,{videoId,start,end,anchorSource:PTT_ARCHIVE_ANCHOR,scheduledStart:''});
 }
 for(const raw of params.getAll('ptt_window')){
  const parts=String(raw).split('|');
  if(parts.length!==4&&parts.length!==5)continue;
  const [videoId,start,end,anchorSource,scheduledStart='']=parts;
  const startMs=Date.parse(start),endMs=Date.parse(end),scheduledMs=Date.parse(scheduledStart);
  if(!/^[A-Za-z0-9_-]{11}$/.test(videoId)||anchorSource!==PTT_ARCHIVE_ANCHOR||
     !Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs)continue;
  map.set(videoId,{videoId,start,end,anchorSource,
   scheduledStart:Number.isFinite(scheduledMs)&&Math.abs(scheduledMs-startMs)<=43200000?scheduledStart:''});
 }
 return map;
}
const archiveWindows=parseArchiveWindows();
const archiveVodEntry=requestedPttMode==='video';

const stage=document.getElementById('stage');
const workspace=document.querySelector('.viewer-workspace');
const liveRail=document.getElementById('viewerLiveRail');
const liveList=document.getElementById('viewerLiveList');
const liveRefreshButton=document.getElementById('viewerLiveRefresh');
const controls=document.getElementById('viewerControls');
const persistentPlaybackControls=document.getElementById('persistentPlaybackControls');
const settingsButton=document.getElementById('viewerSettings');
const shareTimeButton=document.getElementById('viewerShareTime');
const mobileShareTimeButton=document.getElementById('mobileShareTime');
const callModeButton=document.getElementById('viewerCallMode');
const toggleSidebarButton=document.getElementById('viewerToggleSidebar');
const fullscreenButton=document.getElementById('viewerFullscreen');
const immersiveToggleSidebarButton=document.getElementById('viewerImmersiveToggleSidebar');
const immersiveExitButton=document.getElementById('viewerImmersiveExit');
const viewerLocalSubtitleFileA=document.getElementById('viewerLocalSubtitleFileA');
const viewerLocalSubtitleFileB=document.getElementById('viewerLocalSubtitleFileB');
const viewerLocalSubtitleNameA=document.getElementById('viewerLocalSubtitleNameA');
const viewerLocalSubtitleNameB=document.getElementById('viewerLocalSubtitleNameB');
const viewerLocalSubtitleClearA=document.getElementById('viewerLocalSubtitleClearA');
const viewerLocalSubtitleClearB=document.getElementById('viewerLocalSubtitleClearB');
const viewerLocalSubtitleStatus=document.getElementById('viewerLocalSubtitleStatus');
const viewerLocalSubtitleFontSize=document.getElementById('viewerLocalSubtitleFontSize');
const viewerLocalSubtitleFontValue=document.getElementById('viewerLocalSubtitleFontValue');
const multiModeSwitch=document.getElementById('multiModeSwitch');
const focusChoices=document.getElementById('focusChoices');
const focusChoicesPrev=document.getElementById('focusChoicesPrev');
const focusChoicesNext=document.getElementById('focusChoicesNext');
const focusCarouselStatus=document.getElementById('focusCarouselStatus');
const syncPlayback=document.getElementById('syncPlayback');
const playAll=document.getElementById('playAll');
const pauseAll=document.getElementById('pauseAll');
const equalAudioGroup=document.getElementById('equalAudioGroup');
const collabAutoSyncControl=document.getElementById('collabAutoSyncControl');
const collabAutoSyncInput=document.getElementById('collabAutoSync');
const carousel=document.getElementById('focusCarousel');
const carouselControl=document.getElementById('carouselControl');
const carouselIntervalGroup=document.getElementById('carouselIntervalGroup');
const carouselInterval=document.getElementById('focusCarouselInterval');
const carouselOutput=document.getElementById('focusCarouselIntervalOutput');
const pttPanel=document.getElementById('pttPanel');
const pttFeed=document.getElementById('pttFeed');
const pttMeta=document.getElementById('pttMeta');
const pttTitle=document.getElementById('pttTitle');
const pttShowFloor=document.getElementById('pttShowFloor');
const pttNewest=document.getElementById('pttNewest');
const pttFontSize=document.getElementById('pttFontSize');
const pttFontValue=document.getElementById('pttFontValue');
const discussionPttTab=document.getElementById('discussionPttTab');
const discussionYoutubeTab=document.getElementById('discussionYoutubeTab');
const discussionMusicTab=document.getElementById('discussionMusicTab');
const youtubeChatPane=document.getElementById('youtubeChatPane');
const youtubeChatFrame=document.getElementById('youtubeChatFrame');
const youtubeChatStatus=document.getElementById('youtubeChatStatus');
const vodMusicSetlistPane=document.getElementById('vodMusicSetlistPane');
const vodChaptersPane=document.getElementById('vodChaptersPane');
const mobileSubtitlePanel=document.getElementById('mobileSubtitlePanel');
const mobileSubtitleControl=document.getElementById('mobileSubtitleControl');
const mobileSubtitleSwitch=document.getElementById('mobileSubtitleSwitch');
const mobileSubtitleBody=document.getElementById('mobileSubtitleBody');
const mobileSubtitleText=document.getElementById('mobileSubtitleText');
const mobileSubtitleAiBar=document.getElementById('mobileSubtitleAiBar');
const mobileSubtitleTranscriptBtn=document.getElementById('mobileSubtitleTranscriptBtn');
const mobileSubtitleReportLink=document.getElementById('mobileSubtitleReportLink');
const vodTranscriptPane=document.getElementById('vodTranscriptPane');
const vodTranscriptSearch=document.getElementById('vodTranscriptSearch');
const vodTranscriptCount=document.getElementById('vodTranscriptCount');
const vodTranscriptBack=document.getElementById('vodTranscriptBack');
const vodTranscriptList=document.getElementById('vodTranscriptList');
const vodTranscriptFollow=document.getElementById('vodTranscriptFollow');
const viewerLocalSubtitlePanel=document.getElementById('viewerLocalSubtitlePanel');
const viewerSubtitleReportLink=document.getElementById('viewerSubtitleReportLink');
const viewerSubtitleAiMetaNote=document.getElementById('viewerSubtitleAiMetaNote');
const viewerMemberChatsToggle=document.getElementById('viewerMemberChatsToggle');
const viewerMemberChatsTimeline=document.getElementById('viewerMemberChatsTimeline');
const viewerExternalTray=document.getElementById('viewerExternalTray');
const viewerRelayBar=document.getElementById('viewerRelayBar');
const viewerMixerPanel=document.getElementById('viewerMixerPanel');
const viewerMixerToggle=document.getElementById('viewerMixerToggle');
const viewerMobileMultiBar=document.getElementById('viewerMobileMultiBar');
const viewerMobileMixerToggle=document.getElementById('viewerMobileMixerToggle');
const viewerSubtitleReportTray=document.getElementById('viewerSubtitleReportTray');
function syncViewerExternalTray(){
 if(!viewerExternalTray)return;
 const anyOpen=[viewerMobileMultiBar,viewerSubtitleReportTray,viewerMixerPanel,viewerRelayBar].some(el=>el&&!el.hidden&&el.parentElement===viewerExternalTray&&(el!==viewerMobileMultiBar||mobileViewerMedia.matches));
 viewerExternalTray.hidden=!anyOpen;
 document.body.classList.toggle('has-external-tray',anyOpen);
}
let relayController=null;
let mixerController=null;
let subtitleReportController=null;

const players=[];
const playerCards=[];
const grid24Controller=window.HoloViewerGrid24UI?.createController?.({
 workspace,
 pttPanel,
 toolbarMount:(bar)=>{
  const mainEl=document.querySelector('.viewer-main');
  if(mainEl&&mainEl.parentNode)mainEl.parentNode.insertBefore(bar,mainEl);
  else controls?.append(bar);
 },
 getStreams:()=>streams,
 getPlayerCards:()=>playerCards,
 getPlayers:()=>players,
 getPttContext:()=>pttContext,
 getStreamAvatarUrl:(stream)=>streamAvatarUrl(stream),
 isStreamTimelineVisible:(idx)=>viewingPovVisible(idx),
 isSidebarHidden:()=>isSidebarEffectivelyHidden(),
 onSyncSidebarHidden:(hidden)=>{
  if(Boolean(hidden)!==sidebarHidden){
   sidebarHidden=Boolean(hidden);
   document.body.classList.toggle('sidebar-hidden',sidebarHidden);
   syncSidebarToggleButtons();
  }
 },
 onStreamActivated:(idx)=>{
  if(idx<0||idx>=streams.length)return;
  const player=players[idx];
  if(!player){
   if(window.YT?.Player)mountPlayerAt(idx,true);
   return;
  }
  try{
   if(mixerController&&watchMode==='multi'&&streams.length>1){
    mixerController.applyToPlayerAt(idx);
   }else{
    const shouldUnmute=equalAudioAll&&currentLayoutPreset()==='equal'
     ?!equalAudioMutedIds.has(String(streams[idx]?.videoId||''))
     :idx===audioMaster;
    if(shouldUnmute){if(player.isMuted?.()!==false)player.unMute();}
    else{if(player.isMuted?.()!==true)player.mute();}
   }
   if(window.YT?.PlayerState){
    syncExpected.set(player,{state:YT.PlayerState.PLAYING,until:Date.now()+1200});
   }
   player.playVideo?.();
  }catch{}
 },
 onImportHolodex:(videoIds,importedCells)=>{
  if(!Array.isArray(videoIds)||!videoIds.length)return;
  if(videoIds.length>1&&watchMode!=='multi'){
   watchMode='multi';
   applyModeClass();
  }
  const wanted=new Set(videoIds);
  for(let i=streams.length-1;i>=0;i--){
   if(!wanted.has(streams[i].videoId)){
    removeMultiStreamInternal(i,{allowEmpty:true,deferUi:true});
   }
  }
  videoIds.forEach(vid=>{
   if(!streams.some(s=>s.videoId===vid)){
    const row=catalogRows.find(item=>String(item?.video_id||'')===vid)||{video_id:vid,title:vid};
    appendMultiStream(row,{focusExisting:false,deferUi:true});
   }
  });
  if(primaryIndex>=streams.length)primaryIndex=0;
  if(audioMaster>=streams.length)audioMaster=0;
  layout='grid24';
  lockedIndex=null;
  grid24Controller?.setCells(importedCells);
  renderControls();
  applyLayout();
  if(window.YT?.Player){
   streams.forEach((_,idx)=>{if(!players[idx])mountPlayerAt(idx,false)});
  }
  renderLiveRail(catalogRows);
  resolvePrimaryPtt();
  updateUrl();
 },
 onLayoutChanged:()=>{
  updateUrl();
  if(pttFollowing)repinPttAfterLayout({force:true});
 }
})||null;
const viewerLocalSubtitleSlots={A:null,B:null};
const viewerVodSubtitleCache=new Map();
let viewerVodSubtitle=null;
let viewerLocalSubtitleMode='holodocchi';
let viewerLocalSubtitleTimer=null;
let staticVodMetaIndexPromise=null;
let staticChannelProfilesPromise=null;
let catalogRows=[];
const syncExpected=new WeakMap();
const focusResumePlayers=new WeakSet();
const focusPausePending=new WeakSet();
const focusSuppressedPlayers=new WeakSet();
const viewingClockResumes=new WeakMap();
const timelineGapPovs=new Set();
let carouselTimer=null;
let carouselPrewarmTimer=null;
let staggeredMountTimer=null;
const prewarmedIndexes=new Set();
let multiPlaybackIntent=null;
let subtitleOverlayDirty=false;
let viewerReadyForPlayers=false;
let settingsTouchedByUser=false;
const NAV_MIX_STORAGE_KEY='holodocchi-viewer-nav-mix';
function currentStreamsMixKey(){
 return streams.map(s=>s.videoId).filter(Boolean).sort().join(',');
}
function saveNavMixState(mixOn){
 try{
  const key=currentStreamsMixKey();
  if(!key||streams.length<2)return;
  sessionStorage.setItem(NAV_MIX_STORAGE_KEY,JSON.stringify({key,mixAll:Boolean(mixOn),ts:Date.now()}));
 }catch{}
}
function loadRestoredNavMixState(){
 try{
  const key=currentStreamsMixKey();
  if(!key||streams.length<2)return false;
  const raw=sessionStorage.getItem(NAV_MIX_STORAGE_KEY);
  if(!raw)return false;
  const parsed=JSON.parse(raw);
  if(!parsed||parsed.key!==key)return false;
  if(Date.now()-Number(parsed.ts||0)>120000)return false;
  return Boolean(parsed.mixAll);
 }catch{return false}
}
let equalAudioAll=loadRestoredNavMixState();
const equalAudioMutedIds=new Set();
let collabAutoSyncEnabled=false;
let lockedIndex=workspaceLayout==='focus'?primaryIndex:null;
// "focus" is accepted only as a legacy URL marker for Lock. Runtime geometry
// stays sidebar for both Carousel and Lock so PTT never changes containers/rows.
workspaceLayout='sidebar';
let secondaryOffset=0;
const mobileViewerMedia=window.matchMedia('(max-width:760px), (max-width:900px) and (orientation:landscape)');
const mobilePortraitMedia=window.matchMedia('(max-width:760px) and (orientation:portrait)');
const desktopSidebarMedia=window.matchMedia('(min-width:901px)');
let mobileSubtitleOpen=false;
let sidebarHidden=false;
function isTraditionalChineseLocale(){
 const list=Array.isArray(navigator.languages)&&navigator.languages.length
  ?navigator.languages
  :[navigator.language||''];
 const cleaned=list.map(x=>String(x||'').trim().toLowerCase()).filter(Boolean);
 if(!cleaned.length)return true;
 if(cleaned.some(lang=>/^zh-(tw|hk|mo|hant)\b/.test(lang)))return true;
 if(cleaned[0]==='zh'){
  try{
   const tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';
   return tz==='Asia/Taipei'||tz==='Asia/Hong_Kong'||tz==='Asia/Macau';
  }catch{return true;}
 }
 return false;
}
const isNonZhTwUser=!isTraditionalChineseLocale();
let userManuallyPickedDiscussion=false;
let userManuallyToggledSidebar=false;
let immersiveBarTimer=null;
let pttFollowing=true;
let pttLoaded=false;
let pttLayoutRepinTimer=null;
let pttResizeFrame=null;
let pttLayoutTransitionDepth=0;
let pttUserScrollIntentUntil=0;
let pttResizeObserver=null;
let discussionSource='ptt';
let youtubeChatSyncTimer=null;
let youtubeChatIdentity='';
let youtubeChatMetadataPromise=null;
let pttContext={mode:'unresolved',videoId:'',start:'',end:'',day:''};
let pttResolveToken=0;
let pttVodRows=[];
let pttVodPresentationTimes=[];
let pttVodVisibleCount=0;
let pttVodPollTimer=null;
let pttVodLastSample=null;
let pttVodHasPlayed=false;
let confirmedLiveIds=new Set();
let draggedLiveId='';
let collabEvent=null;
let collabRoster=new Map();
let collabPollTimer=null;
let collabVodTimer=null;
let collabAbsoluteMs=null;
let collabReconciling=false;
let viewingSession=null;
let viewingAdapter=null;
let viewingTimer=null;
let viewingReconciling=false;
let viewingLastUrlSecond=-1;
let viewingClockPovId='';
let viewingClockPolicy=null;
let viewingClockSample=null;
let viewingResyncPending=false;
let viewingVisiblePovs=null;
let viewingRunIntent=false;
const viewingTimelineCore=window.HoloViewerViewingTimeline||null;
// PARKED: share-link timeline restore is intentionally disabled because browser\n// autoplay/user-gesture rules can make URL-restored master time diverge from\n// the actual YouTube player clock. Keep timeline runtime, but never serialize/restore it.\nconst viewingShareState=null;
const viewingAdapterFactory=window.HoloViewerTimelineViewerAdapter||null;
function viewingTimelineActive(){return Boolean(viewingSession&&viewingAdapter)}

const CALL_DEFAULT_BEAT_MS=500;
let callEnabled=false;
let callBeatMs=CALL_DEFAULT_BEAT_MS;
let callTapTimes=[];
let callOverlay=null;
let callHud=null;
let callHeldDirection='';
let callDirectionStartedAt=0;
let callLastDirection='';
let callLastDirectionAt=0;
let callWaveTimer=null;
let callSpaceHeld=false;
let callWakeTaps=[];
let callAutoBeatTimer=null;
let callHintTimer=null;

function api(path){
 if(!API_BASE||!/^https:\/\//.test(API_BASE))return Promise.reject(new Error('正式 API 未設定'));
 return fetch(API_BASE+path,{mode:'cors',credentials:'omit',headers:{Accept:'application/json'}}).then(response=>{
  if(!response.ok)throw new Error('API HTTP '+response.status);
  return response.json();
 });
}
async function videoMetadata(id,{pttDay=''}={}){
 const result=await window.HoloViewerVideoMetadata?.resolve(id,{
  apiBase:API_BASE,preferCatalog:true,waitForRecovery:true,maxAttempts:6,
  pttDay:/^\d{4}-\d{2}-\d{2}$/.test(String(pttDay||''))?String(pttDay):''
 });
 if(result?.status==='ready')return result.row;
 const error=new Error(result?.status||'metadata unavailable');
 error.metadataResult=result||null;
 throw error;
}
function node(tag,text,className){
 const el=document.createElement(tag);
 if(text!==undefined&&text!==null)el.textContent=String(text);
 if(className)el.className=className;
 return el;
}
function safeAvatar(raw){
 try{
  const u=new URL(String(raw||''));
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['yt3.ggpht.com','yt3.googleusercontent.com','i.ytimg.com'].includes(u.hostname)?u.href:'';
 }catch{return ''}
}
function catalogName(row){return String(row?.channel_title||row?.channel_name||row?.title||row?.video_id||'Hololive')}
function homeLiveFilter(){try{const value=localStorage.getItem(HOME_FILTER_KEY);return HOME_FILTERS.has(value)?value:'hololive'}catch{return 'hololive'}}
function catalogGroup(row){return String(row?.group||row?.channel_group||'other').toLowerCase()}
function accentFor(row){
 const audited=String(row?.member_accent||'');
 return /^#[0-9a-fA-F]{6}$/.test(audited)?audited:'#9ab8c4';
}
const VIEWER_MEMBER_ACCENTS=[
 [['ロボ子','ROBOCO'],'#d85a8a'],
 [['ときのそら','TOKINO SORA'],'#397fc4'],
 [['AZKI'],'#c94a52'],
 [['さくらみこ','SAKURA MIKO'],'#dc6f9f'],
 [['アキ・ローゼンタール','AKI ROSENTHAL'],'#69a56f'],
 [['白上フブキ','SHIRAKAMI FUBUKI'],'#4b97c8'],
 [['夏色まつり','NATSUIRO MATSURI'],'#d87932'],
 [['百鬼あやめ','NAKIRI AYAME'],'#c84b55'],
 [['癒月ちょこ','YUZUKI CHOCO','CHOCO CH.'],'#d85a8a'],
 [['大空スバル','OOZORA SUBARU'],'#a68118'],
 [['大神ミオ','OOKAMI MIO'],'#69a56f'],
 [['兎田ぺこら','USADA PEKORA','PEKORA CH.'],'#4b97c8'],
 [['不知火フレア','SHIRANUI FLARE'],'#d87932'],
 [['白銀ノエル','SHIROGANE NOEL'],'#7d7d7d'],
 [['宝鐘マリン','HOUSHOU MARINE'],'#c84b55'],
 [['天音かなた','AMANE KANATA'],'#4b97c8'],
 [['常闇トワ','TOKOYAMI TOWA'],'#7751a8'],
 [['雪花ラミィ','YUKIHANA LAMY'],'#4b97c8'],
 [['獅白ぼたん','SHISHIRO BOTAN'],'#7d7d7d'],
 [['尾丸ポルカ','OMARU POLKA'],'#c84b55']
];
function viewerMemberAccent(value){
 const text=String(value||'').toUpperCase();
 for(const [needles,accent] of VIEWER_MEMBER_ACCENTS){
  if(needles.some(word=>text.includes(word.toUpperCase())))return accent;
 }
 return '';
}
function viewerSubtitleSpeaker(cue){
 return String(cue?.speakerKey||cue?.speakerId||cue?.speaker||'').trim();
}
function viewerPrimaryAuthor(){
 try{return String(players[primaryIndex]?.getVideoData?.()?.author||'')}catch{return ''}
}
function subtitleReadableStrokeColor(hex){
 const raw=String(hex||'').trim();
 if(!/^#[0-9a-fA-F]{6}$/.test(raw))return '#111111';
 let r=parseInt(raw.slice(1,3),16)/255;
 let g=parseInt(raw.slice(3,5),16)/255;
 let b=parseInt(raw.slice(5,7),16)/255;
 const toLin=c=>c<=0.03928?c/12.92:Math.pow((c+0.055)/1.055,2.4);
 const lum=0.2126*toLin(r)+0.7152*toLin(g)+0.0722*toLin(b);
 // White subtitle text needs a dark enough stroke (contrast >= ~4.5:1, relative luminance <= 0.18).
 if(lum<=0.18)return raw;
 const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
 // Pure white / silver / very low-saturation accents (e.g. Zeta, Fubuki, Noel, Botan, Shiori, Uyu)
 // would blend into white subtitle text; map to a crisp slate-charcoal stroke.
 if(d<0.08)return '#3B4252';
 let h=0;
 if(max===r)h=((g-b)/d+(g<b?6:0))/6;
 else if(max===g)h=((b-r)/d+2)/6;
 else h=((r-g)/d+4)/6;
 const l0=(max+min)/2;
 const s0=d/(1-Math.abs(2*l0-1));
 const s=Math.min(0.92,Math.max(s0,0.58));
 // Binary-search HSL lightness down until WCAG luminance <= 0.17 (preserving member hue).
 const hslToRgb=(hh,ss,ll)=>{
  const hue2rgb=(p,q,t)=>{
   if(t<0)t+=1;if(t>1)t-=1;
   if(t<1/6)return p+(q-p)*6*t;
   if(t<1/2)return q;
   if(t<2/3)return p+(q-p)*(2/3-t)*6;
   return p;
  };
  const q=ll<0.5?ll*(1+ss):ll+ss-ll*ss,p=2*ll-q;
  return [hue2rgb(p,q,hh+1/3),hue2rgb(p,q,hh),hue2rgb(p,q,hh-1/3)];
 };
 let lo=0.14,hi=Math.min(l0,0.48);
 for(let i=0;i<10;i++){
  const mid=(lo+hi)/2;
  const [cr,cg,cb]=hslToRgb(h,s,mid);
  const cl=0.2126*toLin(cr)+0.7152*toLin(cg)+0.0722*toLin(cb);
  if(cl>0.17)hi=mid;else lo=mid;
 }
 const [fr,fg,fb]=hslToRgb(h,s,lo);
 const toHex=v=>Math.round(Math.max(0,Math.min(1,v))*255).toString(16).padStart(2,'0');
 return '#'+toHex(fr)+toHex(fg)+toHex(fb);
}
function viewerSubtitleColorForCue(cue){
 const explicit=String(cue?.speakerAccent||'');
 if(/^#[0-9a-fA-F]{6}$/.test(explicit))return subtitleReadableStrokeColor(explicit);
 const speaker=viewerSubtitleSpeaker(cue);
 if(speaker){
  const speakerAccent=viewerMemberAccent(speaker);
  if(speakerAccent)return subtitleReadableStrokeColor(speakerAccent);
 }
 const stream=streams[primaryIndex];
 const catalogAccent=stream?accentFor(streamCatalogRow(stream)||{}):'';
 if(catalogAccent&&catalogAccent!=='#9ab8c4')return subtitleReadableStrokeColor(catalogAccent);
 return subtitleReadableStrokeColor(viewerMemberAccent(viewerPrimaryAuthor())||'#111111');
}
function streamCatalogRow(stream){
 return catalogRows.find(row=>String(row?.video_id||'')===String(stream?.videoId||''))||null;
}
function streamAvatarUrl(stream){
 return safeAvatar(stream?.avatarUrl||streamCatalogRow(stream)?.avatar_url||'');
}
function applyFocusAccent(button,stream){
 const row=streamCatalogRow(stream)||{};
 const accent=accentFor(row);
 button.style.setProperty('--member-accent',accent);
 const dual=Array.isArray(row?.member_accent_dual)?row.member_accent_dual:[];
 if(String(row?.support_mode||'')==='dual_color'&&dual.length===2&&dual.every(value=>/^#[0-9a-fA-F]{6}$/.test(String(value)))){
  button.dataset.supportMode='dual_color';
  button.style.setProperty('--member-accent-dual','linear-gradient(135deg,'+dual[0]+' 0 50%,'+dual[1]+' 50% 100%)');
 }
}
function currentLayoutPreset(){
 if(layout==='equal'||layout==='stack'||layout==='grid24')return 'equal';
 return lockedIndex!==null?'focus':'primary';
}
function setLayoutPreset(preset){
 // Snapshot follow before ANY lock/carousel geometry mutation. renderControls()
 // changes focus classes before applyLayout(), which can fire a synthetic scroll
 // and falsely mark a live PTT feed as "not following".
 const wasFollowing=pttFollowing||pttAtBottom();
 pttLayoutTransitionDepth+=1;
 try{
  if(preset==='equal'){layout='equal';lockedIndex=null}
  else if(preset==='stack'){layout='stack';lockedIndex=null}
  else if(preset==='grid24'){layout='grid24';lockedIndex=null}
  else if(preset==='focus'){layout='primary';lockedIndex=primaryIndex;equalAudioAll=false;equalAudioMutedIds.clear()}
  else{layout='primary';lockedIndex=null;equalAudioAll=false;equalAudioMutedIds.clear()}
  workspaceLayout='sidebar';
  carousel.checked=preset!=='equal'&&preset!=='stack'&&preset!=='grid24';
  secondaryOffset=0;
  renderControls();
  applyLayout();
  if(preset!=='equal'&&preset!=='stack'&&preset!=='grid24')setAudioMaster(primaryIndex);
  startCarousel();
 }finally{
  pttLayoutTransitionDepth=Math.max(0,pttLayoutTransitionDepth-1);
 }
 if(wasFollowing){
  pttFollowing=true;
  repinPttAfterLayout({force:true});
 }
}
function showSettings(){
 document.body.classList.add('settings-open');
 controls.hidden=false;
 settingsButton.classList.add('active');
 settingsButton.setAttribute('aria-expanded','true');
}
function hideSettings(){
 document.body.classList.remove('settings-open');
 controls.hidden=true;
 settingsButton.classList.remove('active');
 settingsButton.setAttribute('aria-expanded','false');
}
function applyModeClass(){
 document.body.classList.toggle('mode-single',watchMode==='single');
 document.body.classList.toggle('mode-multi',watchMode==='multi');
 if(watchMode==='single'){
  hideSettings();
 }else if(!settingsTouchedByUser&&streams.length>=1&&desktopSidebarMedia.matches){
  showSettings();
 }
}
function buildViewerQuery({includeTimestamp=false,timestampSeconds=null}={}){
 const q=new URLSearchParams();
 const activeRelayIds=relayController?.isActive?.()?relayController.getRelayIds():initialRelayIds;
 if(activeRelayIds.length){
  q.set('relay',activeRelayIds.join(','));
  if(includeTimestamp&&streams.length===1){
   q.set('stream',streams[0].videoId);
  }
 }else if(streams.length>1)q.set('streams',streams.map(stream=>stream.videoId).join(','));
 else if(streams.length===1){
  q.set('stream',streams[0].videoId);
  if(requestedDay&&streams[0].videoId===initialPrimaryStreamId)q.set('day',requestedDay);
  if(rawChParam&&streams[0].videoId===initialPrimaryStreamId)q.set('ch',rawChParam);
 }
 const preset=currentLayoutPreset()==='focus'?'focus':'sidebar';
 const resolvedPttMode=pttContext.mode==='live'?'live':(pttContext.mode==='vod'?'video':requestedPttMode);
 const preserveArchiveWindows=collabManaged||streams.length>1||resolvedPttMode==='video';
 if(watchMode==='multi'&&layout!=='equal')q.set('layout',layout);
 if(watchMode==='multi'&&layout==='grid24'&&grid24Controller){
  const encodedGrid=grid24Controller.getEncodedParam();
  if(encodedGrid)q.set('grid',encodedGrid);
 }
 if(preset!=='sidebar')q.set('workspace',preset);
 if(resolvedPttMode&&resolvedPttMode!=='live')q.set('ptt',resolvedPttMode);
 if(preserveArchiveWindows&&archiveWindows.size){
  const compact=[...archiveWindows.values()].map(encodeCompactWindow).filter(Boolean);
  if(compact.length)q.set('w',compact.join(','));
 }
 if(primaryIndex>0)q.set('primary',String(primaryIndex));
 if(audioMaster!==primaryIndex)q.set('audio',String(audioMaster));
 if(watchMode==='multi'&&streams.length<=1)q.set('mode','multi');
 if(collabManaged){
  q.set('collab_event',collabEventId);
  q.set('collab_kind',collabKind);
  if(collabDay)q.set('collab_day',collabDay);
  if(collabSyncVerified)q.set('collab_sync','verified');
 }
 if(includeTimestamp&&Number.isFinite(timestampSeconds)&&timestampSeconds>0){
  q.set('t',String(Math.floor(timestampSeconds)));
 }
 return q;
}
function currentShareSeconds(){
 if(viewingTimelineActive()&&Number.isFinite(viewingAdapter.masterTimeMs)){
  return Math.max(0,Math.floor(viewingAdapter.masterTimeMs/1000));
 }
 const player=players[primaryIndex];
 if(player&&typeof player.getCurrentTime==='function'){
  try{
   const sec=Number(player.getCurrentTime());
   if(Number.isFinite(sec)&&sec>=0)return Math.floor(sec);
  }catch{}
 }
 return Number.isFinite(initialSeekSeconds)?initialSeekSeconds:0;
}
function formatShareTimestamp(totalSeconds){
 const sec=Math.max(0,Math.floor(Number(totalSeconds)||0));
 const h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),s=sec%60;
 return h>0?`${h}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`:`${m}:${String(s).padStart(2,'0')}`;
}
const initialLangOverride=(()=>{
 try{
  const raw=String(new URLSearchParams(location.search).get('lang')||'').toLowerCase().trim();
  return ['zh','ja','en'].includes(raw)?raw:'';
 }catch{return '';}
})();
function updateUrl(){
 const keepInitialT=Number.isFinite(initialSeekSeconds)&&initialSeekSeconds>0;
 const q=buildViewerQuery({includeTimestamp:keepInitialT,timestampSeconds:initialSeekSeconds});
 if(initialLangOverride)q.set('lang',initialLangOverride);
 history.replaceState(null,'','/viewer/?'+q.toString().replace(/%2C/gi,','));
 refreshYoutubeChat();
 refreshVodMusicSetlist();
}
function bindShareTimeButton(btn,defaultLabel='分享時間點'){
 if(!btn)return;
 let shareResetTimer=null;
 btn.addEventListener('click',async()=>{
  const sec=currentShareSeconds();
  const q=buildViewerQuery({includeTimestamp:sec>0,timestampSeconds:sec});
  const shareUrl=`${location.origin}/viewer/?${q.toString().replace(/%2C/gi,',')}`;
  let copied=false;
  try{
   if(navigator.clipboard?.writeText){
    await navigator.clipboard.writeText(shareUrl);
    copied=true;
   }
  }catch{}
  if(!copied){
   try{
    const ta=document.createElement('textarea');
    ta.value=shareUrl;ta.setAttribute('readonly','');ta.style.position='fixed';ta.style.opacity='0';
    document.body.appendChild(ta);ta.select();copied=document.execCommand('copy');ta.remove();
   }catch{}
  }
  if(!copied&&typeof navigator.share==='function'){
   try{await navigator.share({url:shareUrl});copied=true;}catch{}
  }
  clearTimeout(shareResetTimer);
  btn.textContent=copied?(sec>0?`已複製 ${formatShareTimestamp(sec)}`:'已複製連結'):'複製失敗';
  btn.classList.toggle('is-copied',copied);
  shareResetTimer=setTimeout(()=>{
   btn.textContent=defaultLabel;
   btn.classList.remove('is-copied');
  },2200);
 });
}
bindShareTimeButton(shareTimeButton,'分享時間點');
bindShareTimeButton(mobileShareTimeButton,'分享時間點');

function callEditableTarget(target){
 if(!(target instanceof Element))return false;
 return Boolean(target.closest('input,textarea,select,[contenteditable="true"]'));
}
function callBpm(){return Math.round(60000/Math.max(240,Math.min(1200,callBeatMs)))}
function callUpdateHud(label='待機'){
 if(!callOverlay)return;
 const beat=Math.round(callBeatMs);
 callOverlay.style.setProperty('--call-beat',beat+'ms');
 callOverlay.style.setProperty('--call-beat-2',beat*2+'ms');
 callOverlay.style.setProperty('--call-beat-4',beat*4+'ms');
 if(callHud)callHud.textContent='Call · '+callBpm()+' BPM · '+label;
}
function callHint(label){
 callUpdateHud(label);
 if(!callHud)return;
 callHud.classList.add('call-hint');
 clearTimeout(callHintTimer);
 callHintTimer=setTimeout(()=>callHud?.classList.remove('call-hint'),1300);
}
function stopCallAutoBeat(){
 clearInterval(callAutoBeatTimer);callAutoBeatTimer=null;
}
function startCallAutoBeat(){
 stopCallAutoBeat();
 if(callTapTimes.length<4)return;
 callPulseChest();
 callAutoBeatTimer=setInterval(()=>{
  if(!callEnabled)return;
  callPulseChest();
 },Math.max(240,Math.round(callBeatMs)));
 callHint('已鎖定 '+callBpm()+' BPM');
}
function callClearMotion(){
 if(!callOverlay)return;
 callOverlay.classList.remove('side-two-left','side-two-right','side-fast-left','side-fast-right','side-wave-left','side-wave-right','space-pump');
}
function ensureCallOverlay(){
 if(callOverlay&&callOverlay.isConnected)return callOverlay;
 const overlay=node('div',undefined,'call-overlay');
 overlay.id='viewerCallOverlay';
 overlay.setAttribute('aria-hidden','true');
 const hands=node('div',undefined,'call-hands');
 const left=node('div',undefined,'call-hand left');
 const right=node('div',undefined,'call-hand right');
 left.append(node('span',undefined,'call-stick'));
 right.append(node('span',undefined,'call-stick'));
 hands.append(left,right);
 callHud=node('div','Call · 120 BPM · 待機','call-hud');
 overlay.append(hands,callHud);
 callOverlay=overlay;
 callUpdateHud();
 mountCallOverlay();
 return overlay;
}
function mountCallOverlay(){
 if(!callOverlay)return;
 const card=playerCards[primaryIndex]||playerCards[0];
 if(card&&callOverlay.parentElement!==card)card.append(callOverlay);
}
function setCallMode(on,{hint=false}={}){
 callEnabled=Boolean(on);
 document.body.classList.toggle('call-mode',callEnabled);
 callModeButton.hidden=!callEnabled;
 callModeButton.classList.toggle('active',callEnabled);
 callModeButton.setAttribute('aria-pressed',String(callEnabled));
 if(callEnabled){
  ensureCallOverlay();mountCallOverlay();
  if(hint)callHint('隱藏 Call 已啟動 · 再按 ↓↓ 校拍');
  else callUpdateHud('待機');
 }else{
  stopCallAutoBeat();
  clearTimeout(callWaveTimer);callWaveTimer=null;
  callHeldDirection='';callSpaceHeld=false;callWakeTaps=[];callTapTimes=[];callClearMotion();callUpdateHud('待機');
 }
}
function callTapTempo(now=performance.now()){
 if(callTapTimes.length&&now-callTapTimes[callTapTimes.length-1]>2500){
  callTapTimes=[];stopCallAutoBeat();
 }
 callTapTimes.push(now);
 if(callTapTimes.length>4)callTapTimes.shift();
 if(callTapTimes.length>=2){
  const gaps=[];
  for(let i=1;i<callTapTimes.length;i++)gaps.push(callTapTimes[i]-callTapTimes[i-1]);
  const avg=gaps.reduce((a,b)=>a+b,0)/gaps.length;
  if(avg>=240&&avg<=1200)callBeatMs=avg;
 }
 callUpdateHud('胸前拍 '+callTapTimes.length+'/4');
 if(callTapTimes.length===4)startCallAutoBeat();
}
function callPulseChest(){
 if(!callOverlay)return;
 const hands=callOverlay.querySelector('.call-hands');
 hands?.animate([
  {transform:'translate(-50%,0) scale(1)'},
  {transform:'translate(-50%,5%) scale(.98)',offset:.34},
  {transform:'translate(-50%,-4%) scale(1.02)',offset:.62},
  {transform:'translate(-50%,0) scale(1)'}
 ],{duration:Math.max(180,callBeatMs*.72),easing:'cubic-bezier(.22,.8,.3,1)'});
}
function callFlickUp(){
 if(!callOverlay)return;
 const hands=callOverlay.querySelector('.call-hands');
 hands?.animate([
  {transform:'translate(-50%,0) rotate(0)'},
  {transform:'translate(-50%,-104%) rotate(0)',offset:.58},
  {transform:'translate(-50%,-94%) rotate(0)',offset:.76},
  {transform:'translate(-50%,0) rotate(0)'}
 ],{duration:Math.max(420,callBeatMs*1.35),easing:'cubic-bezier(.2,.68,.3,1)'});
 callUpdateHud('上甩');
}
function callSetSideMotion(direction,mode){
 if(!callOverlay)return;
 callClearMotion();
 const suffix=direction==='left'?'left':'right';
 callOverlay.classList.add(mode==='fast'?'side-fast-'+suffix:mode==='wave'?'side-wave-'+suffix:'side-two-'+suffix);
 callUpdateHud(mode==='fast'?'一拍雨刷':mode==='wave'?'大波浪':'兩拍搖');
}
function callDirectionDown(direction,now=performance.now()){
 if(callHeldDirection===direction)return;
 stopCallAutoBeat();
 clearTimeout(callWaveTimer);
 const switched=callLastDirection&&callLastDirection!==direction&&(now-callLastDirectionAt)<=callBeatMs*2.05;
 callHeldDirection=direction;
 callDirectionStartedAt=now;
 callLastDirection=direction;
 callLastDirectionAt=now;
 callSetSideMotion(direction,switched?'fast':'two');
 callWaveTimer=setTimeout(()=>{
  if(callEnabled&&callHeldDirection===direction&&performance.now()-callDirectionStartedAt>=callBeatMs*1.9){
   callSetSideMotion(direction,'wave');
  }
 },Math.max(160,callBeatMs*1.92));
}
function callDirectionUp(direction){
 if(callHeldDirection!==direction)return;
 clearTimeout(callWaveTimer);callWaveTimer=null;
 callHeldDirection='';
 callClearMotion();
 callUpdateHud('待機');
}
function callSpaceDown(){
 if(callSpaceHeld)return;
 stopCallAutoBeat();
 callSpaceHeld=true;
 callClearMotion();
 callOverlay?.classList.add('space-pump');
 callUpdateHud('連續上舉');
}
function callSpaceUp(){
 if(!callSpaceHeld)return;
 callSpaceHeld=false;
 callOverlay?.classList.remove('space-pump');
 callUpdateHud('待機');
}
function handleCallKeyDown(event){
 if(callEditableTarget(event.target))return;
 const key=event.key;
 if(!callEnabled){
  if(key!=='ArrowDown'||event.repeat)return;
  const now=performance.now();
  callWakeTaps=callWakeTaps.filter(t=>now-t<=800);
  callWakeTaps.push(now);
  if(callWakeTaps.length<2)return;
  event.preventDefault();
  const wake=[...callWakeTaps.slice(-2)];
  setCallMode(true,{hint:true});
  callTapTimes=[];
  wake.forEach(t=>callTapTempo(t));
  callPulseChest();
  callWakeTaps=[];
  return;
 }
 if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight',' '].includes(key))return;
 event.preventDefault();
 if(key==='ArrowDown'){
  if(event.repeat)return;
  callTapTempo();callPulseChest();return;
 }
 if(key==='ArrowUp'){
  if(event.repeat)return;
  stopCallAutoBeat();callFlickUp();return;
 }
 if(key==='ArrowLeft'){if(!event.repeat)callDirectionDown('left');return}
 if(key==='ArrowRight'){if(!event.repeat)callDirectionDown('right');return}
 if(key===' ')callSpaceDown();
}
function handleCallKeyUp(event){
 if(!callEnabled||callEditableTarget(event.target))return;
 if(!['ArrowLeft','ArrowRight',' '].includes(event.key))return;
 event.preventDefault();
 if(event.key==='ArrowLeft')callDirectionUp('left');
 else if(event.key==='ArrowRight')callDirectionUp('right');
 else callSpaceUp();
}

function playerHostId(stream){return 'viewer-player-'+String(stream?.videoId||'').replace(/[^A-Za-z0-9_-]/g,'')}
function playerDisplayLabel(stream){
 const label=String(stream?.label||'').trim();
 const videoId=String(stream?.videoId||'').trim();
 if(!label||label===videoId||/^[A-Za-z0-9_-]{11}$/.test(label))return '';
 return label;
}
function mobileSecondaryIndexes(){
 return playerCards.map((card,index)=>card&&viewingPovVisible(index)&&index!==primaryIndex?index:-1).filter(index=>index>=0);
}
function cycleMobileSecondary(direction){
 if(!mobileViewerMedia.matches||watchMode!=='multi')return;
 const secondaryIndexes=mobileSecondaryIndexes();
 if(secondaryIndexes.length<2)return;
 secondaryOffset=(secondaryOffset+(direction<0?-1:1)+secondaryIndexes.length)%secondaryIndexes.length;
 refreshControlState();
}
function createPlayerCard(index){
 const stream=streams[index];
 const card=node('section',undefined,'player-card');
 card.dataset.index=String(index);
 const label=node('div',playerDisplayLabel(stream),'player-label');
 label.title='點擊切換聲音到此頻道';
 label.addEventListener('click',event=>{
  if(watchMode!=='multi'||streams.length<2)return;
  event.stopPropagation();
  focusAudioOnIndex(Number(card.dataset.index));
 });
 const audioPick=node('button','🔇','player-audio-pick');
 audioPick.type='button';
 audioPick.title='切換聲音到此頻道';
 audioPick.setAttribute('aria-label','切換聲音到此頻道');
 audioPick.addEventListener('click',event=>{
  event.stopPropagation();
  focusAudioOnIndex(Number(card.dataset.index));
 });
 const bookmark=node('button',undefined,'player-bookmark');
 bookmark.type='button';
 const vid=String(stream?.videoId||'');
 bookmark.dataset.bookmarkVideoId=vid;
 bookmark.dataset.bookmarkIconOnly='1';
 const isSaved=Boolean(window.HoloUser?.isFavoriteVideo?.(vid));
 bookmark.classList.toggle('is-saved',isSaved);
 bookmark.setAttribute('aria-pressed',String(isSaved));
 const bmLabel=isSaved?'已收藏（點擊取消收藏）':(window.HoloUser?.getState?.().authenticated?'收藏影片':'登入後可收藏影片');
 bookmark.title=bmLabel;
 bookmark.setAttribute('aria-label',bmLabel);
 if(window.HoloUser?.makeBookmarkSvg)bookmark.append(window.HoloUser.makeBookmarkSvg(isSaved));
 bookmark.addEventListener('click',event=>{
  event.stopPropagation();
  const cur=streams[Number(card.dataset.index)]||stream;
  const curId=String(cur?.videoId||vid);
  window.HoloUser?.toggleFavoriteVideo?.(curId,{
   video_title:String(cur?.title||cur?.label||''),
   channel_id:String(cur?.channelId||''),
   channel_name:String(cur?.channelName||cur?.channelTitle||'')
  });
 });
 const reload=node('button','↻','player-reload');
 reload.type='button';
 reload.title='重新載入此播放器（不影響其他台）';
 reload.setAttribute('aria-label','重新載入此播放器');
 reload.addEventListener('click',event=>{
  event.stopPropagation();
  reloadPlayerAt(Number(card.dataset.index));
 });
 const remove=node('button','×','player-remove');
 remove.type='button';
 remove.title='移除此直播';
 remove.setAttribute('aria-label','移除此直播');
 remove.addEventListener('click',event=>{
  event.stopPropagation();
  removeMultiStream(Number(card.dataset.index));
 });
 const host=node('div',undefined,'player-host');
 host.id=playerHostId(stream);
 const subtitleOverlay=node('div',undefined,'viewer-local-subtitle-overlay');
 subtitleOverlay.hidden=true;
 const single=node('div',undefined,'viewer-local-subtitle-single');
 single.title='點擊展開此句逐字稿';
 single.addEventListener('click',ev=>{
  if(ev.target.closest('a,button'))return;
  if(!activeTranscriptSource())return;
  ev.stopPropagation();
  setTranscriptMode(true);
  syncTranscriptActiveLine(viewerPrimaryCurrentSeconds(),true);
 });
 const comparison=node('div',undefined,'viewer-local-subtitle-comparison');
 comparison.hidden=true;
 const aRow=node('div');
 const aLabel=node('strong','A');
 const aText=node('span');
 const bRow=node('div');
 const bLabel=node('strong','B');
 const bText=node('span');
 aRow.append(aLabel,aText);bRow.append(bLabel,bText);comparison.append(aRow,bRow);
 const aiMeta=node('div',undefined,'viewer-subtitle-ai-meta');
 aiMeta.hidden=true;
 const aiNotice=node('span','AI 翻譯，可能有誤');
 const aiTranscriptBtn=node('button','全文逐字稿','viewer-subtitle-transcript-btn');
 aiTranscriptBtn.type='button';
 aiTranscriptBtn.addEventListener('click',ev=>{ev.stopPropagation();setTranscriptMode(true)});
 const aiReport=node('button','回報翻譯有誤','viewer-subtitle-report-btn');
 aiReport.type='button';
 aiReport.addEventListener('click',ev=>{
  ev.preventDefault();
  ev.stopPropagation();
  subtitleReportController?.openFromCurrentPlayback?.();
 });
 aiMeta.append(aiNotice,aiTranscriptBtn,aiReport);
 subtitleOverlay.append(single,comparison);
 const pager=node('div',undefined,'mobile-secondary-pager');
 const previous=node('button','‹','mobile-secondary-prev');
 previous.type='button';previous.setAttribute('aria-label','上一個副視角');
 const status=node('span','','mobile-secondary-status');
 const next=node('button','›','mobile-secondary-next');
 next.type='button';next.setAttribute('aria-label','下一個副視角');
 previous.addEventListener('click',event=>{event.stopPropagation();cycleMobileSecondary(-1)});
 next.addEventListener('click',event=>{event.stopPropagation();cycleMobileSecondary(1)});
 pager.append(previous,status,next);
 const chromeBar=node('div',undefined,'player-chrome-bar');
 const chromeLeft=node('div',undefined,'player-chrome-left');
 const chromeRight=node('div',undefined,'player-chrome-right');
 chromeLeft.append(audioPick,label);
 chromeRight.append(bookmark,reload,remove);
 chromeBar.append(chromeLeft,aiMeta,chromeRight);
 card.append(host,subtitleOverlay,pager,chromeBar);
 playerCards[index]=card;
 return card;
}
function renderShareFallbackGuide(){
 const box=node('section',undefined,'viewer-share-fallback');
 box.setAttribute('role','region');
 box.setAttribute('aria-label','分享連結引導');
 box.append(node('h2','找不到可以播放的 YouTube 影片連結','viewer-share-fallback-title'));
 box.append(node('p','收到的分享內容中沒有偵測到可嵌入的 YouTube 影片 ID，請在下方貼上 YouTube 連結開始觀看。','viewer-share-fallback-desc'));
 const rawParts=[shareTargetFallbackState?.title,shareTargetFallbackState?.text,shareTargetFallbackState?.url]
  .map(v=>String(v||'').trim()).filter(Boolean);
 if(rawParts.length){
  const receivedWrap=node('div',undefined,'viewer-share-received');
  receivedWrap.append(node('span','收到的內容：','viewer-share-received-label'));
  const receivedBody=node('pre',rawParts.join('\n'),'viewer-share-received-text');
  receivedWrap.append(receivedBody);
  box.append(receivedWrap);
 }
 const formRow=node('div',undefined,'viewer-share-input-row');
 const input=node('input',undefined,'viewer-share-input');
 input.type='url';
 input.placeholder='貼上 YouTube 影片連結或 11 碼影片 ID…';
 input.setAttribute('aria-label','YouTube 影片連結');
 const playBtn=node('button','開始播放','viewer-share-play-btn');
 playBtn.type='button';
 const errMsg=node('p','','viewer-share-error');
 errMsg.hidden=true;
 const submitPaste=()=>{
  const raw=String(input.value||'').trim();
  let id=extractStreamIdParam(raw);
  if(!id&&window.HoloViewerRelayCore){
   const found=window.HoloViewerRelayCore.extractYoutubeIdsFromText(raw);
   if(found.length)id=found[0];
  }
  if(!id){
   errMsg.textContent='請貼上有效的 YouTube 影片連結（例如 youtube.com/watch?v=... 或 youtu.be/...）。';
   errMsg.hidden=false;
   input.focus();
   return;
  }
  errMsg.hidden=true;
  shareTargetFallbackState=null;
  switchSingleStreamInPlace(id,{video_id:id,title:id},{preserveMute:false,autoplay:true});
 };
 playBtn.addEventListener('click',submitPaste);
 input.addEventListener('keydown',ev=>{
  if(ev.key==='Enter'&&!ev.isComposing){
   ev.preventDefault();
   submitPaste();
  }
 });
 formRow.append(input,playBtn);
 const homeRow=node('div',undefined,'viewer-share-actions');
 const homeLink=node('a','前往今日直播 →','viewer-share-home-link');
 homeLink.href='/';
 homeRow.append(homeLink);
 box.append(formRow,errMsg,homeRow);
 return box;
}
function renderShell(){
 stage.replaceChildren();
 playerCards.splice(0,playerCards.length);
 if(!streams.length){
  if(shareTargetFallbackState){
   stage.append(renderShareFallbackGuide());
  }else{
   stage.append(node('div','沒有可播放的 YouTube 影片。','ptt-empty'));
  }
  controls.hidden=true;
  return;
 }
 streams.forEach((_,index)=>stage.append(createPlayerCard(index)));
 ensureDragDropOverlay();
 renderControls();
 applyLayout();
 mountCallOverlay();
}
function renderControls(){
 focusChoices.replaceChildren();
 streams.forEach((stream,index)=>{
  const button=node('button',undefined,'focus-avatar-button');
  button.type='button';
  button.dataset.focusIndex=String(index);
  const lockedHere=currentLayoutPreset()==='focus'&&index===lockedIndex;
  button.title=(lockedHere?'解除鎖定並回到輪播：':currentLayoutPreset()==='focus'?'改鎖定主視角：':'鎖定主視角：')+stream.label;
  button.setAttribute('aria-label',button.title);
  applyFocusAccent(button,stream);
  const avatar=streamAvatarUrl(stream);
  if(avatar){
   const img=document.createElement('img');
   img.src=avatar;
   img.alt='';
   button.append(img);
  }else{
   button.append(node('span',[...String(stream.label||'H')][0]||'H','focus-avatar-fallback'));
  }
  button.addEventListener('click',()=>handleFocusAvatarClick(index));
  focusChoices.append(button);
 });
 if(grid24Controller?.isActive())grid24Controller.renderRoster();
 const multi=watchMode==='multi'&&streams.length>1;
 const focusMode=multi&&currentLayoutPreset()!=='equal';
 playerCards.forEach(card=>{
  const remove=card?.querySelector('.player-remove');if(remove)remove.hidden=!multi;
  const audioPick=card?.querySelector('.player-audio-pick');if(audioPick)audioPick.hidden=!multi;
 });
 const layoutGroupEl=document.getElementById('layoutGroup');
 if(layoutGroupEl){
  layoutGroupEl.hidden=watchMode!=='multi';
  const primaryBtn=layoutGroupEl.querySelector('[data-layout-preset="primary"]');
  if(primaryBtn)primaryBtn.hidden=!multi;
  const stackBtn=document.getElementById('layoutStackBtn');
  if(stackBtn)stackBtn.hidden=!(multi&&streams.length===2);
 }
 const immersiveStackBtn=document.getElementById('viewerImmersiveToggleStack');
 if(immersiveStackBtn){
  immersiveStackBtn.hidden=!(multi&&streams.length===2);
  immersiveStackBtn.textContent=layout==='stack'?'左右均分':'上下均分';
 }
 document.getElementById('focusGroup').hidden=!focusMode;
 if(equalAudioGroup){
  const showEqualAudio=multi&&!focusMode;
  equalAudioGroup.hidden=!showEqualAudio;
  equalAudioGroup.querySelectorAll('[data-equal-audio]').forEach(btn=>{
   const isAll=btn.dataset.equalAudio==='all';
   const active=isAll?equalAudioAll:!equalAudioAll;
   btn.classList.toggle('active',active);
   btn.setAttribute('aria-pressed',String(active));
  });
 }
 if(collabAutoSyncControl){
  const showAutoSync=watchMode==='multi'&&collabManaged&&collabKind==='live';
  collabAutoSyncControl.hidden=!showAutoSync;
  if(collabAutoSyncInput)collabAutoSyncInput.checked=collabAutoSyncEnabled;
 }
 persistentPlaybackControls.hidden=!multi;
 const carouselVisible=multi&&currentLayoutPreset()!=='equal';
 focusCarouselStatus.hidden=!carouselVisible;
 focusCarouselStatus.textContent=currentLayoutPreset()==='focus'?'鎖定':carouselVisible?'↻ '+carouselInterval.value+'s':'';
 carouselControl.hidden=true;
 carouselIntervalGroup.hidden=!focusMode;
 multiModeSwitch.checked=watchMode==='multi';
 applyModeClass();
 settingsButton.classList.toggle('active',!controls.hidden);
 refreshControlState();
 mixerController?.refreshUi?.();
 requestAnimationFrame(updateFocusScrollButtons);
}
function refreshControlState(){
 document.querySelectorAll('[data-layout-preset]').forEach(button=>{
  const preset=currentLayoutPreset();
  const target=button.dataset.layoutPreset;
  const active=target==='grid24'
   ?layout==='grid24'
   :target==='stack'
    ?layout==='stack'
    :target==='equal'
     ?layout==='equal'
     :(target==='primary'&&(preset==='primary'||preset==='focus'));
  button.classList.toggle('active',active);
  button.setAttribute('aria-pressed',String(active));
 });
 [...focusChoices.children].forEach((button,index)=>{
  button.hidden=!viewingPovVisible(index);
  const locked=currentLayoutPreset()==='focus'&&index===lockedIndex;
  button.classList.toggle('active',locked);
  button.setAttribute('aria-pressed',String(locked));
  const label=streams[index]?.label||'Hololive';
  button.title=(locked?'解除鎖定並回到輪播：':currentLayoutPreset()==='focus'?'改鎖定主視角：':'鎖定主視角：')+label;
  button.setAttribute('aria-label',button.title);
 });
 const preset=currentLayoutPreset();
 playerCards.forEach((card,index)=>{
  if(!card)return;
  card.hidden=!viewingPovVisible(index);
  card.classList.remove('primary','secondary-1','secondary-2','secondary-3','viewer-hidden','mobile-primary','mobile-secondary');
  if(preset!=='equal'&&viewingPovVisible(index))card.classList.toggle('primary',index===primaryIndex);
 });
 const mobileTwoUp=mobileViewerMedia.matches&&watchMode==='multi'&&streams.length>1;
 if(mobileTwoUp){
  const secondaryIndexes=mobileSecondaryIndexes();
  const offset=secondaryIndexes.length?((secondaryOffset%secondaryIndexes.length)+secondaryIndexes.length)%secondaryIndexes.length:0;
  const secondaryIndex=secondaryIndexes.length?secondaryIndexes[offset]:-1;
  playerCards.forEach((card,index)=>{
   if(!card||!viewingPovVisible(index))return;
   const show=index===primaryIndex||index===secondaryIndex;
   card.classList.toggle('viewer-hidden',!show);
   card.classList.toggle('mobile-primary',index===primaryIndex);
   card.classList.toggle('mobile-secondary',index===secondaryIndex);
   const status=card.querySelector('.mobile-secondary-status');
   if(status&&index===secondaryIndex)status.textContent=(offset+1)+' / '+secondaryIndexes.length;
  });
 }else if(preset!=='equal'){
  const secondaryIndexes=mobileSecondaryIndexes();
  const visibleCount=Math.min(FOCUS_VISIBLE_SLOTS-1,secondaryIndexes.length);
  const offset=secondaryIndexes.length?secondaryOffset%secondaryIndexes.length:0;
  const visible=new Set(Array.from({length:visibleCount},(_,slot)=>secondaryIndexes[(offset+slot)%secondaryIndexes.length]));
  secondaryIndexes.forEach(index=>playerCards[index]?.classList.toggle('viewer-hidden',!visible.has(index)));
  [...visible].forEach((index,slot)=>playerCards[index]?.classList.add('secondary-'+(slot+1)));
 }
 syncFocusConcealedPlayback();
 syncAudioVisualState();
}
function applyLayout(){
 const wasFollowing=pttFollowing||pttAtBottom();
 const count=Math.max(0,streams.filter((_,index)=>viewingPovVisible(index)).length);
 const useGrid24=watchMode==='multi'&&layout==='grid24'&&count>=1&&!mobileViewerMedia.matches&&Boolean(grid24Controller);
 if(useGrid24){
  const wasEditing=workspace.classList.contains('grid24-editing');
  stage.className='viewer-stage layout-grid24 count-'+Math.max(1,count);
  workspace.className='viewer-workspace layout-grid24 count-'+Math.max(1,count)+(wasEditing?' grid24-editing':'');
  refreshControlState();
  grid24Controller.activate({initialEncoded:pendingInitialGridParam});
  pendingInitialGridParam='';
  updateUrl();
  if(wasFollowing){
   pttFollowing=true;
   repinPttAfterLayout({force:true});
  }
  return;
 }
 if(grid24Controller?.isActive())grid24Controller.deactivate();
 const isTwoStack=watchMode==='multi'&&count===2&&layout==='stack';
 const effective=watchMode==='multi'&&count>1?(layout==='grid24'||layout==='stack'?'equal':layout):'equal';
 const geometryCount=effective==='primary'?Math.min(FOCUS_VISIBLE_SLOTS,count):count;
 stage.className='viewer-stage layout-'+effective+' count-'+Math.max(1,geometryCount);
 workspace.className='viewer-workspace workspace-sidebar layout-'+effective+' count-'+Math.max(1,geometryCount);
 const cols=isTwoStack?1:(count<=1?1:Math.ceil(Math.sqrt(count)));
 const rows=isTwoStack?2:Math.max(1,Math.ceil(count/cols));
 const focusSecondaryCount=Math.min(FOCUS_VISIBLE_SLOTS-1,Math.max(0,geometryCount-1));
 stage.style.setProperty('--viewer-cols',String(cols));
 stage.style.setProperty('--viewer-rows',String(rows));
 stage.style.setProperty('--focus-rows',String(Math.max(1,focusSecondaryCount)));
 workspace.style.setProperty('--focus-secondary-count',String(Math.max(1,focusSecondaryCount)));
 workspace.style.setProperty('--ptt-grid-row',String(focusSecondaryCount+1));
 // Layout changes are CSS-only. Never re-append live iframe cards: moving
 // YouTube iframe DOM nodes can interrupt active playback.
 refreshControlState();
 updateUrl();
 if(wasFollowing){
  pttFollowing=true;
  repinPttAfterLayout({force:true});
 }
}
function isIndexAudioActive(index){
 if(watchMode!=='multi'||streams.length<2)return false;
 if(focusConcealsIndex(index))return false;
 if(mixerController)return mixerController.isIndexAudible(index);
 if(equalAudioAll&&currentLayoutPreset()==='equal'){
  return !equalAudioMutedIds.has(String(streams[index]?.videoId||''));
 }
 return index===audioMaster;
}
function syncAudioVisualState(){
 const multi=watchMode==='multi'&&streams.length>1;
 playerCards.forEach((card,index)=>{
  if(!card)return;
  const active=multi&&isIndexAudioActive(index);
  card.classList.toggle('audio-active',active);
  const btn=card.querySelector('.player-audio-pick');
  if(btn){
   btn.hidden=!multi;
   btn.classList.toggle('is-active',active);
   btn.textContent=active?'🔊':'🔇';
   const name=streams[index]?.label||'此頻道';
   btn.title=equalAudioAll&&currentLayoutPreset()==='equal'
    ?(active?'將此頻道靜音：'+name:'取消靜音：'+name)
    :(active?'目前發聲中：'+name:'切換為只聽：'+name);
   btn.setAttribute('aria-label',btn.title);
  }
 });
}
function setEqualAudioMode(allOn){
 if(watchMode!=='multi'||streams.length<2||currentLayoutPreset()!=='equal')return;
 equalAudioAll=Boolean(allOn);
 equalAudioMutedIds.clear();
 if(mixerController){
  mixerController.handleExternalEqualModeChange(equalAudioAll);
  if(!equalAudioAll)updateUrl();
  renderControls();
  return;
 }
 if(equalAudioAll){
  players.forEach((player,index)=>{
   if(!player||focusConcealsIndex(index))return;
   try{player.unMute()}catch{}
  });
 }else{
  setAudioMaster(audioMaster>=0&&audioMaster<streams.length?audioMaster:primaryIndex);
 }
 renderControls();
}
function focusAudioOnIndex(index){
 if(index<0||index>=streams.length)return;
 if(currentLayoutPreset()==='equal'){
  if(equalAudioAll){
   const id=String(streams[index]?.videoId||'');
   if(!id)return;
   if(mixerController){
    mixerController.handleExternalFocusAudioOnIndex(index,{equalModeAll:true});
    syncAudioVisualState();
    return;
   }
   if(equalAudioMutedIds.has(id)){
    equalAudioMutedIds.delete(id);
    try{players[index]?.unMute?.()}catch{}
   }else{
    equalAudioMutedIds.add(id);
    try{players[index]?.mute?.()}catch{}
   }
   syncAudioVisualState();
   return;
  }
  setAudioMaster(index);
  mixerController?.handleExternalFocusAudioOnIndex?.(index,{equalModeAll:false});
  renderControls();
 }else{
  setPrimary(index);
 }
}
function setAudioMaster(index){
 if(index<0||index>=streams.length)return;
 audioMaster=index;
 if(mixerController&&watchMode==='multi'&&streams.length>1){
  mixerController.handleExternalAudioMasterChange(index);
  syncAudioVisualState();
  updateUrl();
  return;
 }
 players.forEach((player,i)=>{
  if(!player)return;
  try{
   const muted=typeof player.isMuted==='function'?player.isMuted():null;
   if(i===audioMaster){if(muted!==false)player.unMute();}
   else{if(muted!==true)player.mute();}
  }catch{}
 });
 syncAudioVisualState();
 updateUrl();
}
function setPrimary(index,{preserveAudio=false}={}){
 if(index<0||index>=streams.length)return;
 const previousIndex=primaryIndex;
 const primaryChanged=index!==previousIndex;
 const wasFollowing=pttFollowing||pttAtBottom();
 primaryIndex=index;
 secondaryOffset=0;
 if(currentLayoutPreset()==='focus')lockedIndex=index;
 if(viewingTimelineActive()&&streams[index]?.povId){
  try{viewingAdapter.setPrimaryPov(streams[index].povId)}catch{}
 }
 if(!preserveAudio)setAudioMaster(index);
 applyLayout();
 mountCallOverlay();
 // Shared-session PTT follows the session absolute clock, never the selected POV.
 if(primaryChanged&&!viewingTimelineActive())resolvePrimaryPtt();
 if(wasFollowing){
  pttFollowing=true;
  repinPttAfterLayout({force:true});
 }
}
function handleFocusAvatarClick(index){
 if(index<0||index>=streams.length)return;
 if(currentLayoutPreset()==='focus'&&lockedIndex===index){
  setLayoutPreset('primary');
  return;
 }
 if(currentLayoutPreset()!=='focus'){
  // Entering Lock on the current carousel primary must not reload or re-resolve PTT.
  if(index!==primaryIndex)setPrimary(index);
  setLayoutPreset('focus');
  return;
 }
 setPrimary(index);
}
function focusConcealsIndex(index){
 const card=playerCards[index];
 return Boolean(card?.hidden||card?.classList.contains('viewer-hidden'));
}
function readViewerPlayerState(player){
 if(!player||typeof player.getPlayerState!=='function')return null;
 try{const state=player.getPlayerState();return typeof state==='number'?state:null}catch{return null}
}
function viewerStateIsQuiet(state){
 if(!window.YT?.PlayerState||typeof state!=='number')return false;
 return state===YT.PlayerState.UNSTARTED||state===YT.PlayerState.ENDED||state===YT.PlayerState.PAUSED||state===YT.PlayerState.CUED;
}
function pauseViewerIfConcealed(player,{armResume=false}={}){
 if(!player||typeof player.pauseVideo!=='function')return;
 const state=readViewerPlayerState(player);
 if(armResume)focusSuppressedPlayers.delete(player);
 if(!focusSuppressedPlayers.has(player)&&(armResume||state===YT.PlayerState.PLAYING||state===YT.PlayerState.BUFFERING))focusResumePlayers.add(player);
 if(viewerStateIsQuiet(state))return;
 try{
  focusPausePending.add(player);
  syncExpected.set(player,{state:YT.PlayerState.PAUSED,until:Date.now()+900});
  player.pauseVideo();
 }catch{focusPausePending.delete(player);syncExpected.delete(player)}
}
function syncFocusConcealedPlayback(){
 let needsDeferredMount=false;
 playerCards.forEach((card,index)=>{
  const player=players[index];
  if(focusConcealsIndex(index)){
   if(!player)return;
   if(typeof shouldEvictConcealedIndex==='function'&&shouldEvictConcealedIndex(index)){
    destroyPlayerAt(index);
    return;
   }
   if(!window.YT?.PlayerState){
    try{player.pauseVideo()}catch{}
    return;
   }
   pauseViewerIfConcealed(player);
   return;
  }
  if(!player){
   if(typeof viewerReadyForPlayers!=='undefined'&&viewerReadyForPlayers&&window.YT?.Player)needsDeferredMount=true;
   return;
  }
  if(!window.YT?.PlayerState)return;
  focusSuppressedPlayers.delete(player);
  if(!focusResumePlayers.has(player))return;
  if(viewingTimelineActive()&&streams[index]?.povId){
   const resolved=viewingAdapter.resolution(streams[index].povId);
   // Source changes and gaps are reconciled by the timeline before resuming.
   if(resolved?.status!=='READY'||timelineGapPovs.has(streams[index].povId)||String(resolved.video_id)!==String(streams[index].videoId))return;
   if(!viewingSessionPlaying()){focusResumePlayers.delete(player);return;}
   seekViewingResume(player,index,resolved.source_time_ms/1000);
  }
  focusResumePlayers.delete(player);
  const state=readViewerPlayerState(player);
  if(state===YT.PlayerState.PLAYING||state===YT.PlayerState.BUFFERING)return;
  try{
   syncExpected.set(player,{state:YT.PlayerState.PLAYING,until:Date.now()+900});
   player.playVideo();
  }catch{syncExpected.delete(player)}
 });
 if(needsDeferredMount&&typeof mountPlayers==='function')mountPlayers();
}
function syncPlayers(state,sourceIndex){
 if(watchMode!=='multi'||!syncPlayback.checked||streams.length<2)return;
 if(typeof multiPlaybackIntent!=='undefined'){
  if(state===YT.PlayerState.PLAYING)multiPlaybackIntent=true;
  else if(state===YT.PlayerState.PAUSED)multiPlaybackIntent=false;
 }
 if(state===YT.PlayerState.PAUSED)players.forEach(player=>{if(player){focusResumePlayers.delete(player);focusSuppressedPlayers.add(player)}});
 players.forEach((player,index)=>{
  if(!player||index===sourceIndex)return;
  if(focusConcealsIndex(index)){
   pauseViewerIfConcealed(player,{armResume:state===YT.PlayerState.PLAYING});
   return;
  }
  try{
   syncExpected.set(player,{state,until:Date.now()+900});
   if(state===YT.PlayerState.PLAYING)player.playVideo();
   else if(state===YT.PlayerState.PAUSED)player.pauseVideo();
  }catch{}
 });
}
function handlePlayerStateChange(player,state){
 const concealedIndex=players.indexOf(player);
 if(state===YT.PlayerState.PAUSED&&focusPausePending.has(player)){
  focusPausePending.delete(player);
  if(syncExpected.get(player)?.state===state)syncExpected.delete(player);
  return;
 }
 if(concealedIndex>=0&&focusConcealsIndex(concealedIndex)){
  // A hidden player's asynchronous state events cannot change session intent.
  if(state===YT.PlayerState.PLAYING)pauseViewerIfConcealed(player);
  return;
 }
 if(state===YT.PlayerState.PLAYING){
  focusPausePending.delete(player);
  focusSuppressedPlayers.delete(player);
  const playingIndex=players.indexOf(player);
  if(playingIndex>=0&&streams[playingIndex]?.videoId){
   playerErrorRetries.delete(streams[playingIndex].videoId);
   if(!streams[playingIndex].channelId||!streams[playingIndex].title){
    void hydrateStreamFromPlayerData(playingIndex,player);
   }
  }
 }
 if(players[primaryIndex]===player){
  if(typeof relayController!=='undefined')relayController?.handlePlayerStateChange?.(state);
  if(pttVodMode()){
   if(state===YT.PlayerState.PLAYING)pttVodHasPlayed=true;
   syncVodPttTimeline();
  }
 }
 if(state!==YT.PlayerState.PLAYING&&state!==YT.PlayerState.PAUSED)return;
 const expected=syncExpected.get(player);
 if(expected&&Date.now()<expected.until&&expected.state===state){
  syncExpected.delete(player);
  return;
 }
 if(viewingTimelineActive()){
  if(state===YT.PlayerState.PLAYING)viewingRunIntent=true;
  else if(state===YT.PlayerState.PAUSED)viewingRunIntent=false;
 }
 const sourceIndex=players.indexOf(player);
 if(sourceIndex>=0)syncPlayers(state,sourceIndex);
}
function shouldEvictConcealedIndex(index){
 if(!focusConcealsIndex(index))return false;
 const threshold=typeof CAROUSEL_WARM_POOL_THRESHOLD==='number'?CAROUSEL_WARM_POOL_THRESHOLD:8;
 if(streams.length<=threshold)return false;
 if(typeof prewarmedIndexes!=='undefined'&&prewarmedIndexes.has(index))return false;
 return true;
}
function destroyPlayerAt(index){
 const player=players[index];
 if(!player)return;
 focusResumePlayers.delete(player);
 focusPausePending.delete(player);
 focusSuppressedPlayers.delete(player);
 syncExpected.delete(player);
 viewingClockResumes.delete(player);
 players[index]=null;
 try{player.destroy()}catch{}
 const card=playerCards[index];
 const stream=streams[index];
 if(card&&stream){
  card.querySelector('iframe')?.remove();
  if(!card.querySelector('.player-host')){
   const host=node('div',undefined,'player-host');
   host.id=playerHostId(stream);
   const overlay=card.querySelector('.viewer-local-subtitle-overlay');
   if(overlay)card.insertBefore(host,overlay);
   else card.append(host);
  }
 }
}
function desiredMountOptions(index){
 const stream=streams[index];
 if(!stream)return {autoplay:false,seekSeconds:null};
 if(viewingTimelineActive()&&stream.povId){
  const resolved=viewingAdapter.resolution(stream.povId);
  const seek=resolved?.status==='READY'?resolved.source_time_ms/1000:null;
  return {autoplay:viewingSessionPlaying(),seekSeconds:seek};
 }
 const seek=index===primaryIndex&&Number.isFinite(initialSeekSeconds)?initialSeekSeconds:null;
 let autoplay=confirmedLiveIds.has(stream.videoId);
 if(multiPlaybackIntent===true)autoplay=true;
 else if(multiPlaybackIntent===false)autoplay=false;
 return {autoplay,seekSeconds:seek};
}
const playerErrorRetries=new Map();
const playerErrorTimers=new Map();
const NON_RECOVERABLE_YT_ERRORS=new Set([100,101,150]);
function clearPlayerErrorTimer(videoId){
 const t=playerErrorTimers.get(videoId);
 if(t){clearTimeout(t);playerErrorTimers.delete(videoId);}
}
function reloadPlayerAt(index,{auto=false}={}){
 const stream=streams[index];
 if(!stream||!window.YT?.Player)return;
 clearPlayerErrorTimer(stream.videoId);
 if(!auto)playerErrorRetries.delete(stream.videoId);
 const existing=players[index];
 let seekSeconds=null;
 const isLive=confirmedLiveIds.has(stream.videoId)||
  catalogRows.some(r=>String(r?.video_id||'')===stream.videoId&&String(r?.lifecycle_state||r?.state||'').toLowerCase()==='live');
 if(!isLive&&existing&&typeof existing.getCurrentTime==='function'){
  try{
   const cur=Number(existing.getCurrentTime());
   if(Number.isFinite(cur)&&cur>0)seekSeconds=cur;
  }catch{}
 }
 const card=playerCards[index];
 const btn=card?.querySelector('.player-reload');
 if(btn){
  btn.classList.add('is-reloading');
  setTimeout(()=>btn.classList.remove('is-reloading'),900);
 }
 destroyPlayerAt(index);
 const autoplay=isLive||multiPlaybackIntent!==false;
 mountPlayerAt(index,autoplay,seekSeconds);
 setTimeout(()=>{
  if(mixerController&&watchMode==='multi'&&streams.length>1){
   try{mixerController.applyToPlayerAt(index);}catch{}
  }
 },900);
}
const liveBufferSince=new Map();
const liveAutoReloadAt=new Map();
setInterval(()=>{
 if(document.hidden||!window.YT?.PlayerState||multiPlaybackIntent===false)return;
 const now=Date.now();
 for(let i=0;i<streams.length;i++){
  const s=streams[i];
  const p=players[i];
  if(!s||!p||focusConcealsIndex(i))continue;
  const isLive=confirmedLiveIds.has(s.videoId)||
   catalogRows.some(r=>String(r?.video_id||'')===s.videoId&&String(r?.lifecycle_state||r?.state||'').toLowerCase()==='live');
  if(!isLive){liveBufferSince.delete(s.videoId);continue;}
  const st=readViewerPlayerState(p);
  if(st===YT.PlayerState.BUFFERING){
   const started=liveBufferSince.get(s.videoId)||now;
   if(!liveBufferSince.has(s.videoId))liveBufferSince.set(s.videoId,now);
   const lastReload=liveAutoReloadAt.get(s.videoId)||0;
   if(now-started>=18000&&now-lastReload>=60000){
    liveBufferSince.delete(s.videoId);
    liveAutoReloadAt.set(s.videoId,now);
    reloadPlayerAt(i,{auto:true});
   }
  }else{
   liveBufferSince.delete(s.videoId);
  }
 }
},5000);
function handlePlayerError(player,errorCode){
 const index=players.indexOf(player);
 if(index<0)return;
 if(index===primaryIndex&&typeof relayController!=='undefined')relayController?.handlePlayerError?.(errorCode);
 const stream=streams[index];
 if(!stream||NON_RECOVERABLE_YT_ERRORS.has(Number(errorCode)))return;
 const attempts=playerErrorRetries.get(stream.videoId)||0;
 if(attempts>=2)return;
 playerErrorRetries.set(stream.videoId,attempts+1);
 clearPlayerErrorTimer(stream.videoId);
 const delayMs=attempts===0?1500:4000;
 playerErrorTimers.set(stream.videoId,setTimeout(()=>{
  playerErrorTimers.delete(stream.videoId);
  const currentIdx=streams.findIndex(s=>s.videoId===stream.videoId);
  if(currentIdx>=0&&!focusConcealsIndex(currentIdx)){
   reloadPlayerAt(currentIdx,{auto:true});
  }
 },delayMs));
}
function mountPlayerAt(index,autoplay=false,seekSeconds=null){
 if(!window.YT?.Player||players[index]||!streams[index])return;
 const host=document.getElementById(playerHostId(streams[index]));
 if(!host)return;
 const startSec=Number.isFinite(seekSeconds)&&seekSeconds>0?Math.floor(seekSeconds):null;
 const playerVars={playsinline:1,rel:0,enablejsapi:1,origin:location.origin};
 if(startSec)playerVars.start=startSec;
 players[index]=window.HoloViewerYoutubeEmbed.mount(YT,host,{
  videoId:streams[index].videoId,
  playerVars,
  events:{
   onReady:event=>{
    index=players.indexOf(event.target);
    if(index<0)return;
    void hydrateStreamFromPlayerData(index,event.target);
    if(autoplay&&Number.isFinite(seekSeconds)&&seekSeconds>0){try{event.target.seekTo(Math.max(0,seekSeconds),true)}catch{}}
    if(index===primaryIndex&&pttVodMode())setTimeout(()=>syncVodPttTimeline({forceFollow:true}),0);
    if(focusConcealsIndex(index)){
     try{if(index!==audioMaster)event.target.mute()}catch{}
     if(prewarmedIndexes.has(index)&&autoplay&&multiPlaybackIntent!==false){
      try{
       syncExpected.set(event.target,{state:YT.PlayerState.PLAYING,until:Date.now()+1200});
       event.target.playVideo();
      }catch{}
      return;
     }
     pauseViewerIfConcealed(event.target,{armResume:Boolean(autoplay)});
     return;
    }
    if(mixerController&&watchMode==='multi'&&streams.length>1){
     mixerController.applyToPlayerAt(index);
    }else{
     try{
      const shouldUnmute=equalAudioAll&&currentLayoutPreset()==='equal'
       ?!equalAudioMutedIds.has(String(streams[index]?.videoId||''))
       :index===audioMaster;
      if(shouldUnmute)event.target.unMute();else event.target.mute();
     }catch{}
    }
    if(autoplay){
     try{event.target.playVideo()}catch{}
    }
   },
   onStateChange:event=>handlePlayerStateChange(event.target,event.data),
   onError:event=>handlePlayerError(event.target,event.data)
  }
 });
}
function cancelStaggeredMount(){
 clearTimeout(staggeredMountTimer);
 staggeredMountTimer=null;
}
function mountPlayers(){
 cancelStaggeredMount();
 if(!window.YT?.Player)return;
 const visibleUnmounted=[];
 streams.forEach((_,index)=>{
  if(players[index]||focusConcealsIndex(index))return;
  visibleUnmounted.push(index);
 });
 if(!visibleUnmounted.length)return;
 visibleUnmounted.sort((a,b)=>(a===primaryIndex?-1:b===primaryIndex?1:a-b));
 const immediate=visibleUnmounted.splice(0,EQUAL_MOUNT_IMMEDIATE);
 for(const index of immediate){
  const opts=desiredMountOptions(index);
  mountPlayerAt(index,opts.autoplay,opts.seekSeconds);
 }
 if(!visibleUnmounted.length)return;
 const pumpBatch=()=>{
  staggeredMountTimer=null;
  let mounted=0;
  while(visibleUnmounted.length&&mounted<EQUAL_MOUNT_BATCH_SIZE){
   const index=visibleUnmounted.shift();
   if(!streams[index]||players[index]||focusConcealsIndex(index))continue;
   const opts=desiredMountOptions(index);
   mountPlayerAt(index,opts.autoplay,opts.seekSeconds);
   mounted+=1;
  }
  if(visibleUnmounted.length){
   staggeredMountTimer=setTimeout(pumpBatch,EQUAL_MOUNT_BATCH_MS);
  }
 };
 staggeredMountTimer=setTimeout(pumpBatch,EQUAL_MOUNT_BATCH_MS);
}
function destroyPlayers(){
 cancelStaggeredMount();
 prewarmedIndexes.clear();
 players.forEach(player=>{try{player?.destroy()}catch{}});
 players.splice(0,players.length);
}

function switchWatchMode(nextMode){
 if(nextMode===watchMode)return;
 watchMode=nextMode;
 applyModeClass();
 clearInterval(carouselTimer);
 carouselTimer=null;
 clearTimeout(carouselPrewarmTimer);
 carouselPrewarmTimer=null;
 prewarmedIndexes.clear();
 carousel.checked=false;
 lockedIndex=null;
 secondaryOffset=0;
 if(watchMode==='single'&&streams.length>1){
  const selected={...(streams[primaryIndex]||streams[0])};
  destroyPlayers();
  streams.splice(0,streams.length,selected);
  primaryIndex=0;
  audioMaster=0;
  renderShell();
  if(window.YT?.Player)mountPlayerAt(0,false);
  resolvePrimaryPtt();
 }else{
  renderControls();
  applyLayout();
 }
 renderLiveRail(catalogRows);
 updateUrl();
}
function commitSingleStream(row,id){
 if(!streams.length)streams.push({videoId:id,label:catalogName(row),channelId:String(row?.channel_id||'')});
 else{
  streams[0].videoId=id;
  streams[0].label=catalogName(row);
  streams[0].channelId=String(row?.channel_id||'');
  streams[0].avatarUrl=safeAvatar(row?.avatar_url);
 }
 primaryIndex=0;
 audioMaster=0;
 const label=playerCards[0]?.querySelector('.player-label');
 if(label)label.textContent=playerDisplayLabel(streams[0]);
 const bm=playerCards[0]?.querySelector('.player-bookmark');
 if(bm){
  bm.dataset.bookmarkVideoId=id;
  window.HoloUser?.syncBookmarkButtons?.();
 }
 renderControls();
 applyLayout();
 renderLiveRail(catalogRows);
 resolvePrimaryPtt();
}
function switchSingleStreamInPlace(videoId,row={},{preserveMute=true,autoplay=true}={}){
 const id=extractStreamIdParam(videoId);
 if(!id)return;
 shareTargetFallbackState=null;
 if(watchMode!=='single'){
  watchMode='single';
  applyModeClass();
  destroyPlayers();
  streams.splice(0,streams.length);
 }
 const hadCard=Boolean(playerCards[0]&&streams.length===1);
 let wasMuted=false;
 if(preserveMute&&players[0]){
  try{wasMuted=Boolean(players[0].isMuted?.())}catch{}
 }
 const mergedRow=catalogRows.find(r=>String(r?.video_id||'')===id)||row||{video_id:id,title:id};
 if(!hadCard){
  streams.splice(0,streams.length,{
   videoId:id,
   label:catalogName(mergedRow),
   channelId:String(mergedRow?.channel_id||''),
   title:String(mergedRow?.title||id),
   avatarUrl:safeAvatar(mergedRow?.avatar_url)
  });
  primaryIndex=0;
  audioMaster=0;
  renderShell();
  updateUrl();
  resolvePrimaryPtt();
  viewerVodSubtitle=null;
  clearViewerLocalSubtitleOverlays();
  void loadViewerVodSubtitle(id);
  void hydrateVodStreamMetadata();
  if(window.YT?.Player)mountPlayerAt(0,autoplay);
  return;
 }
 commitSingleStream(mergedRow,id);
 streams[0].title=String(mergedRow?.title||id);
 if(streams[0].title&&streams[0].title!==id){
  document.title=streams[0].title+' · HoloDocchi';
 }
 viewerVodSubtitle=null;
 clearViewerLocalSubtitleOverlays();
 void loadViewerVodSubtitle(id);
 void hydrateVodStreamMetadata();
 if(players[0]&&typeof players[0].loadVideoById==='function'){
  try{
   if(autoplay)players[0].loadVideoById(id);
   else if(typeof players[0].cueVideoById==='function')players[0].cueVideoById(id);
   else players[0].loadVideoById(id);
   if(preserveMute&&wasMuted)players[0].mute?.();
  }catch{}
 }else if(window.YT?.Player){
  const host=playerCards[0]?.querySelector('.player-host');
  if(host)host.id=playerHostId(streams[0]);
  mountPlayerAt(0,autoplay);
 }
}
function replaceSingleStream(row){
 const id=String(row?.video_id||'');
 if(!/^[A-Za-z0-9_-]{11}$/.test(id))return;
 if(streams[0]?.videoId===id)return;

 const card=playerCards[0];
 if(!card||!window.YT?.Player)return;

 let wasMuted=false;
 try{wasMuted=Boolean(players[0]?.isMuted?.())}catch{}
 try{players[0]?.destroy()}catch{}
 players[0]=null;
 card.querySelector('iframe')?.remove();
 card.querySelector('.player-host')?.remove();

 // Commit the selected live first, then create one fresh, paused player.
 // No autoplay fallback and no surprise mute: the user presses Play once.
 commitSingleStream(row,id);
 const host=node('div',undefined,'player-host');
 host.id=playerHostId(streams[0]);
 card.append(host);
 players[0]=window.HoloViewerYoutubeEmbed.mount(YT,host,{
  videoId:id,
  playerVars:{playsinline:1,rel:0,enablejsapi:1,autoplay:0,origin:location.origin},
  events:{
   onReady:event=>{
    try{if(wasMuted)event.target.mute();else event.target.unMute()}catch{}
   },
   onStateChange:event=>handlePlayerStateChange(event.target,event.data),
   onError:event=>handlePlayerError(event.target,event.data)
  }
 });
}
function appendMultiStream(row,{focusExisting=true,seekSeconds=null,autoplay=null,deferUi=false}={}){
 const id=String(row?.video_id||'');
 if(!/^[A-Za-z0-9_-]{11}$/.test(id))return;
 const existing=streams.findIndex(stream=>stream.videoId===id);
 if(existing>=0){if(focusExisting)setPrimary(existing);return existing}
 stage.querySelector('.collab-waiting')?.remove();
 const index=streams.length;
 streams.push({videoId:id,label:catalogName(row),channelId:String(row?.channel_id||''),avatarUrl:safeAvatar(row?.avatar_url)});
 const card=createPlayerCard(index);
 stage.append(card);
 players[index]=null;
 if(streams.length===1){primaryIndex=0;audioMaster=0}
 if(deferUi)return index;
 renderControls();
 applyLayout();
 let shouldPlay=Boolean(autoplay);
 if(autoplay===null){try{shouldPlay=players[primaryIndex]?.getPlayerState()===YT.PlayerState.PLAYING}catch{}}
 if(window.YT?.Player&&!focusConcealsIndex(index))mountPlayerAt(index,shouldPlay,seekSeconds);
 renderLiveRail(catalogRows);
 updateUrl();
 return index;
}
function showCollabWaiting(message='目前沒有符合這個多人連動狀態的 POV。'){
 if(streams.length)return;
 stage.replaceChildren(node('div',message,'ptt-empty collab-waiting'));
 controls.hidden=true;
}
function removeMultiStreamInternal(index,{allowEmpty=false,deferUi=false,keepLevels=false}={}){
 if(watchMode!=='multi'||(!allowEmpty&&streams.length<=1)||index<0||index>=streams.length)return;
 const removedWasPrimary=index===primaryIndex;
 const removedWasAudioMaster=index===audioMaster;
 const removedId=String(streams[index]?.videoId||'');
 const removedPlayer=players[index];
 const removedCard=playerCards[index];

 streams.splice(index,1);
 players.splice(index,1);
 playerCards.splice(index,1);
 equalAudioMutedIds.delete(removedId);
 prewarmedIndexes.clear();
 removedCard?.remove();
 try{removedPlayer?.destroy()}catch{}

 if(!streams.length){
  primaryIndex=0;audioMaster=0;lockedIndex=null;secondaryOffset=0;
  if(!deferUi){
   renderControls();renderLiveRail(catalogRows);showCollabWaiting();
   updateUrl();
  }
  return;
 }
 if(index<primaryIndex)primaryIndex-=1;
 else if(removedWasPrimary)primaryIndex=Math.min(index,streams.length-1);
 if(index<audioMaster)audioMaster-=1;
 else if(removedWasAudioMaster)audioMaster=primaryIndex;
 audioMaster=Math.max(0,Math.min(streams.length-1,audioMaster));
 if(currentLayoutPreset()==='focus')lockedIndex=primaryIndex;
 secondaryOffset=0;

 playerCards.forEach((card,i)=>{if(card)card.dataset.index=String(i)});
 if(deferUi)return;
 renderControls();
 applyLayout();
 if(keepLevels){
  // Preserve surviving players' actual volume levels across channel removal (including 2 -> 1).
  if(removedWasAudioMaster&&!(equalAudioAll&&currentLayoutPreset()==='equal'&&streams.length>1)){
   try{
    const nextMaster=players[audioMaster];
    if(nextMaster&&nextMaster.isMuted?.()!==false)nextMaster.unMute?.();
   }catch{}
  }
  mixerController?.refreshUi();
  syncAudioVisualState();
 }else{
  if(streams.length===1){
   try{
    if(!confirmedLiveIds.has(streams[0]?.videoId||''))players[0]?.setPlaybackRate?.(1);
   }catch{}
  }
  if(equalAudioAll&&currentLayoutPreset()==='equal'&&streams.length>1){
   mixerController?.refreshUi?.();
   syncAudioVisualState();
  }else if(removedWasAudioMaster){
   try{
    const nextMaster=players[audioMaster];
    if(nextMaster&&nextMaster.isMuted?.()!==false)nextMaster.unMute?.();
   }catch{}
   mixerController?.refreshUi?.();
   syncAudioVisualState();
  }else{
   mixerController?.refreshUi?.();
   syncAudioVisualState();
  }
 }
 renderLiveRail(catalogRows);
 updateUrl();
 if(removedWasPrimary)resolvePrimaryPtt();
}
function removeMultiStream(index){
 setCollabAutoSync(false);
 removeMultiStreamInternal(index,{allowEmpty:false,keepLevels:true});
}
function addDraggedLive(row){
 const id=String(row?.video_id||'');
 if(!/^[A-Za-z0-9_-]{11}$/.test(id))return;
 if(streams.some(stream=>stream.videoId===id))return;
 setCollabAutoSync(false);
 if(watchMode==='single')switchWatchMode('multi');
 appendMultiStream(row);
}

function ensureDragDropOverlay(){
 let overlay=document.getElementById('viewerDragDropOverlay');
 if(overlay)return overlay;
 overlay=node('div','放開以加入多人觀看','viewer-drag-drop-overlay');
 overlay.id='viewerDragDropOverlay';
 overlay.hidden=true;
 overlay.addEventListener('dragover',event=>{
  if(!/^[A-Za-z0-9_-]{11}$/.test(draggedLiveId))return;
  event.preventDefault();
  if(event.dataTransfer)event.dataTransfer.dropEffect='copy';
  overlay.classList.add('is-active');
 });
 overlay.addEventListener('dragleave',()=>overlay.classList.remove('is-active'));
 overlay.addEventListener('drop',event=>{
  event.preventDefault();
  const id=String(event.dataTransfer?.getData('text/plain')||draggedLiveId||'');
  draggedLiveId='';
  overlay.classList.remove('is-active');
  overlay.hidden=true;
  const row=catalogRows.find(item=>String(item?.video_id||'')===id);
  if(row)addDraggedLive(row);
 });
 workspace.append(overlay);
 return overlay;
}
function showDragDropOverlay(){
 const overlay=ensureDragDropOverlay();
 overlay.hidden=false;
 overlay.classList.add('is-active');
}
function hideDragDropOverlay(){
 const overlay=document.getElementById('viewerDragDropOverlay');
 if(!overlay)return;
 overlay.classList.remove('is-active');
 overlay.hidden=true;
}
function handleLiveRailClick(row){
 if(watchMode==='multi'){
  setCollabAutoSync(false);
  appendMultiStream(row);
 }
 else replaceSingleStream(row);
}
function collabStreams(event){
 const rows=Array.isArray(event?.streams)
  ?event.streams.filter(row=>row&&/^[A-Za-z0-9_-]{11}$/.test(String(row.video_id||'')))
  :[];
 if(rows.length<3)return rows;
 const counts=new Map();
 const tagsPerRow=rows.map(row=>{
  const tags=new Set((String(row?.title||'').match(/[#＃][^\s#＃【】「」『』\[\]()（）<>≪≫、。!！?？/／]+/gu)||[]).map(t=>t.replace(/^＃/,'#').toUpperCase()));
  tags.forEach(t=>counts.set(t,(counts.get(t)||0)+1));
  return tags;
 });
 let dominant='',dominantCount=0;
 for(const [tag,count] of counts.entries()){
  if(count>dominantCount){dominant=tag;dominantCount=count}
 }
 if(dominant&&dominantCount>=3&&dominantCount*2>=rows.length&&dominantCount<rows.length){
  return rows.filter((_,i)=>tagsPerRow[i].has(dominant));
 }
 return rows;
}
function collabState(row){return String(row?.lifecycle_state||row?.state||'unknown').toLowerCase()}
function collabStartMs(row){const ms=Date.parse(String(row?.actual_start||''));return Number.isFinite(ms)?ms:null}
function collabEndMs(row){const ms=Date.parse(String(row?.actual_end||''));return Number.isFinite(ms)?ms:null}
function collabRowFor(id){return collabRoster.get(id)||catalogRows.find(row=>String(row?.video_id||'')===id)||{video_id:id,title:id}}
function applyCollabEvent(event){
 collabEvent=event||null;
 collabRoster=new Map(collabStreams(event).map(row=>[String(row.video_id),row]));
}
async function fetchCollabEvent(){
 if(!collabManaged)return null;
 try{
  const data=await api('/v1/collab/events/'+encodeURIComponent(collabEventId)+(collabDay?'?day='+encodeURIComponent(collabDay):''));
  return data?.event||null;
 }catch{
  try{
   const data=await api('/v1/collab/live');
   const events=Array.isArray(data?.events)?data.events:[];
   const activeIds=new Set([...collabRoster.keys(),...streams.map(stream=>stream.videoId)]);
   return events.find(event=>collabStreams(event).some(row=>activeIds.has(String(row.video_id))))||null;
  }catch{return null}
 }
}
function currentPrimaryAbsoluteMs(){
 if(viewingTimelineActive())return viewingAdapter.absoluteTimeMs();
 if(!streams.length)return Number.isFinite(collabAbsoluteMs)?collabAbsoluteMs:null;
 const row=collabRowFor(streams[primaryIndex]?.videoId);
 const start=collabStartMs(row);
 if(start===null)return Number.isFinite(collabAbsoluteMs)?collabAbsoluteMs:null;
 let seconds=null;
 try{seconds=players[primaryIndex]?.getCurrentTime?.()}catch{}
 if(!Number.isFinite(seconds))return Number.isFinite(collabAbsoluteMs)?collabAbsoluteMs:start;
 return start+Math.max(0,seconds)*1000;
}
function collabTimelinePovId(row){
 const channel=String(row?.channel_id||'');
 return channel||String(row?.video_id||'');
}
function buildCollabViewingSession(event){
 if(!viewingTimelineCore||!viewingAdapterFactory||(collabKind!=='vod'&&!archiveVodEntry)||event?.sync?.available!==true)return null;
 if(event?.viewing_timeline&&typeof event.viewing_timeline==='object'){
  try{viewingTimelineCore.validateSession(event.viewing_timeline);return event.viewing_timeline}catch{return null}
 }
 const rows=collabStreams(event).map(row=>({
  row,start:collabStartMs(row),end:collabEndMs(row)
 })).filter(item=>item.start!==null&&item.end!==null&&item.end>item.start);
 if(rows.length<2)return null;
 const absoluteStart=Math.min(...rows.map(item=>item.start));
 const absoluteEnd=Math.max(...rows.map(item=>item.end));
 const session={
  schema_version:viewingTimelineCore.SCHEMA,
  session_id:String(event?.event_id||collabEventId),
  absolute_start_ms:absoluteStart,
  master_end_ms:absoluteEnd-absoluteStart,
  povs:rows.map(item=>({
   pov_id:collabTimelinePovId(item.row),
   segments:[{
    segment_id:'source:'+String(item.row.video_id),
    master_start_ms:item.start-absoluteStart,
    master_end_ms:item.end-absoluteStart,
    video_id:String(item.row.video_id),
    source_start_ms:0
   }]
  }))
 };
 const revision=String(event?.sync?.revision||event?.source_revision||'');
 if(revision)session.revision=revision;
 try{viewingTimelineCore.validateSession(session);return session}catch{return null}
}
function mapViewingPovsToStreams(session){
 const assigned=new Set();
 for(const pov of session.povs){
  const ids=new Set(pov.segments.map(segment=>String(segment.video_id)));
  const index=streams.findIndex((stream,i)=>!assigned.has(i)&&ids.has(String(stream.videoId)));
  if(index<0)return false;
  streams[index].povId=String(pov.pov_id);assigned.add(index);
 }
 return assigned.size===session.povs.length&&assigned.size===streams.length;
}
function viewingSharedStateFor(_session){
 // Share-link timeline restore is parked; runtime always starts from its own session origin.
 return null;
}
function replaceTimelinePovSource(index,resolved){
 if(index<0||index>=streams.length||resolved?.status!=='READY')return false;
 const stream=streams[index];
 if(String(stream.videoId)===String(resolved.video_id))return false;
 const player=players[index],card=playerCards[index];
 let playing=false,muted=index!==audioMaster;
 try{playing=player?.getPlayerState?.()===YT.PlayerState.PLAYING}catch{}
 if(viewingTimelineActive()&&viewingSessionPlaying())playing=true;
 try{muted=Boolean(player?.isMuted?.())}catch{}
 try{player?.destroy()}catch{}
 players[index]=null;
 stream.videoId=String(resolved.video_id);
 const row=collabRowFor(stream.videoId);
 stream.label=catalogName(row);
 const label=card?.querySelector('.player-label');if(label)label.textContent=playerDisplayLabel(stream);
 const bm=card?.querySelector('.player-bookmark');
 if(bm){
  bm.dataset.bookmarkVideoId=stream.videoId;
  window.HoloUser?.syncBookmarkButtons?.();
 }
 const oldHost=card?.querySelector('.player-host');oldHost?.remove();
 if(card){
  const host=node('div',undefined,'player-host');host.id=playerHostId(stream);card.append(host);
 }
 if(window.YT?.Player&&card){
  mountPlayerAt(index,playing,resolved.source_time_ms/1000);
  if(muted){try{players[index]?.mute?.()}catch{}}
 }
 renderControls();
 return true;
}
function viewingClockStream(){
 if(!viewingTimelineActive()||!viewingClockPovId)return null;
 const index=streams.findIndex(stream=>String(stream?.povId||'')===String(viewingClockPovId));
 return index>=0?{index,stream:streams[index],player:players[index]}:null;
}
function viewingSessionPlaying(){
 if(viewingTimelineActive())return viewingRunIntent;
 return players.some(player=>{
  try{return player?.getPlayerState?.()===YT.PlayerState.PLAYING}catch{return false}
 });
}
function viewingPovVisible(index){
 if(!viewingTimelineActive()||!collabManaged||collabKind!=='vod'||!viewingVisiblePovs)return true;
 const povId=String(streams[index]?.povId||'');
 return Boolean(povId&&viewingVisiblePovs.has(povId));
}
function applyViewingCoverage(plan){
 if(!viewingTimelineActive()||!collabManaged||collabKind!=='vod')return false;
 const next=new Set(plan.filter(item=>item.status==='READY').map(item=>String(item.pov_id)));
 const previous=viewingVisiblePovs||new Set();
 const changed=next.size!==previous.size||[...next].some(id=>!previous.has(id));
 viewingVisiblePovs=next;
 if(!changed)return false;

 playerCards.forEach((card,index)=>{if(card)card.hidden=!viewingPovVisible(index)});
 [...focusChoices.children].forEach((button,index)=>{button.hidden=!viewingPovVisible(index)});

 if(!viewingPovVisible(primaryIndex)){
  const nextPrimary=streams.findIndex((_,index)=>viewingPovVisible(index));
  if(nextPrimary>=0){
   primaryIndex=nextPrimary;
   audioMaster=nextPrimary;
   try{viewingAdapter.setPrimaryPov(streams[nextPrimary].povId)}catch{}
   players.forEach((player,index)=>{
    if(!player)return;
    try{if(index===audioMaster)player.unMute();else player.mute()}catch{}
   });
  }
 }
 applyLayout();
 mountCallOverlay();
 return true;
}
function seekViewingResume(player,index,seconds){
 if(streams[index]?.povId===viewingClockPovId){
  viewingClockResumes.set(player,{until:performance.now()+5000});
  viewingClockSample=null;
 }
 try{player.seekTo(seconds,true)}catch{}
}
function sampleViewingMasterClock(){
 const now=performance.now();
 const owner=viewingClockStream();
 let mapped=null,ownerState=null;
 const activeRate=(typeof owner?.player?.getPlaybackRate==='function'?Number(owner.player.getPlaybackRate()):0)||(typeof window!=='undefined'&&Number(window.__hvMixerPlaybackRate))||1;
 const safeRate=Number.isFinite(activeRate)&&activeRate>0?activeRate:1;
 if(owner?.stream&&!focusConcealsIndex(owner.index)){
  const resolved=viewingAdapter.resolution(owner.stream.povId);
  try{ownerState=owner.player?.getPlayerState?.()}catch{}
  if(resolved?.status==='READY'&&
     [YT.PlayerState.PLAYING,YT.PlayerState.PAUSED,YT.PlayerState.BUFFERING].includes(ownerState)){
   let seconds=null;try{seconds=owner.player?.getCurrentTime?.()}catch{}
   if(Number.isFinite(seconds)){
    const candidate=viewingAdapter.masterFromSource(owner.stream.povId,owner.stream.videoId,seconds*1000);
    const resume=viewingClockResumes.get(owner.player);
    const waitingForSeek=resume&&now<resume.until&&Math.abs(candidate-viewingAdapter.masterTimeMs)>2500*Math.max(1,safeRate);
    if(Number.isFinite(candidate)&&!waitingForSeek){
     viewingClockResumes.delete(owner.player);
     if(viewingClockSample){
      const elapsed=Math.max(0,now-viewingClockSample.wallMs);
      const expected=viewingClockSample.masterMs+
       (ownerState===YT.PlayerState.PLAYING?elapsed*safeRate:0);
      if(Math.abs(candidate-expected)>2500*Math.max(1,safeRate))viewingResyncPending=true;
     }
     viewingClockSample={wallMs:now,masterMs:candidate};
     mapped=candidate;
    }
   }
  }
 }
 if(mapped===null)viewingClockSample=null;
 if(viewingClockPolicy){
  return viewingClockPolicy.step({nowMs:now,running:viewingSessionPlaying(),mappedMasterMs:mapped});
 }
 if(Number.isFinite(mapped))viewingAdapter.setMasterTimeMs(mapped);
 return viewingAdapter.masterTimeMs;
}
function reconcileViewingTimeline({sampleClock=true}={}){
 if(!viewingTimelineActive()||viewingReconciling)return;
 viewingReconciling=true;
 try{
  if(sampleClock)sampleViewingMasterClock();
  const current={},indexByPov=new Map();
  streams.forEach((stream,index)=>{
   const key=String(stream?.povId||'');
   if(!indexByPov.has(key))indexByPov.set(key,index);
   if(stream?.povId)current[stream.povId]=stream.videoId;
  });
  const plan=viewingAdapter.plan(current);
  applyViewingCoverage(plan);
  const resyncOthers=viewingResyncPending;
  viewingResyncPending=false;
  for(const resolved of plan){
   const povId=String(resolved.pov_id);
   const index=indexByPov.get(povId);
   if(index===undefined)continue;
   if(resolved.status!=='READY'){
    timelineGapPovs.add(povId);
    const player=players[index];
    if(player){
     try{
      if(player.getPlayerState?.()===YT.PlayerState.PLAYING){
       syncExpected.set(player,{state:YT.PlayerState.PAUSED,until:Date.now()+900});
       player.pauseVideo?.();
      }
     }catch{}
    }
    continue;
   }
   const resumedFromGap=timelineGapPovs.delete(povId);
   if(resolved.replace){
    replaceTimelinePovSource(index,resolved);
    continue;
   }
   const player=players[index];
   const target=resolved.source_time_ms/1000;
   if(player&&resumedFromGap){
    if(!focusConcealsIndex(index)){
     seekViewingResume(player,index,target);
     focusResumePlayers.delete(player);
    }
    if(viewingSessionPlaying()){
     if(focusConcealsIndex(index)){pauseViewerIfConcealed(player,{armResume:true});continue;}
     try{
      syncExpected.set(player,{state:YT.PlayerState.PLAYING,until:Date.now()+900});
      player.playVideo?.();
     }catch{}
    }
    continue;
   }
   if(player&&resyncOthers&&povId!==viewingClockPovId&&!focusConcealsIndex(index)){
    let currentSeconds=null;try{currentSeconds=player.getCurrentTime?.()}catch{}
    const pRate=(typeof window!=='undefined'&&Number(window.__hvMixerPlaybackRate))||1;
    const tol=1.2*Math.max(1,Number.isFinite(pRate)&&pRate>0?pRate:1);
    if(!Number.isFinite(currentSeconds)||Math.abs(currentSeconds-target)>tol){
     try{player.seekTo(target,true)}catch{}
    }
   }
  }
  collabAbsoluteMs=viewingAdapter.absoluteTimeMs();
  if(pttVodMode()&&pttLoaded)syncVodPttTimeline();
 }finally{viewingReconciling=false}
}
function defaultViewingStart(session){
 // Combine simultaneous starts and ends before comparing coverage at each boundary.
 const changes=new Map();
 for(const pov of session.povs){
  for(const segment of pov.segments){
   const start=segment.master_start_ms,end=segment.master_end_ms;
   changes.set(start,(changes.get(start)||0)+1);
   changes.set(end,(changes.get(end)||0)-1);
  }
 }
 let active=0,bestCount=0,bestTime=0;
 for(const time of [...changes.keys()].sort((a,b)=>a-b)){
  active+=changes.get(time);
  if(active>bestCount){bestCount=active;bestTime=time}
 }
 return bestTime;
}
function initViewingTimeline(event){
 const session=buildCollabViewingSession(event);
 if(!session||!mapViewingPovsToStreams(session))return false;
 const restored=viewingSharedStateFor(session);
 const fallbackPrimary=streams[primaryIndex]?.povId||session.povs[0].pov_id;
 const primary=restored?.primaryPovId||fallbackPrimary;
 const initialMasterTimeMs=Number.isFinite(initialSeekSeconds)
  ?Math.round(initialSeekSeconds*1000)
  :restored?.masterTimeMs??defaultViewingStart(session);
 try{
  viewingSession=session;
  viewingAdapter=viewingAdapterFactory.create(session,{
   timeline:viewingTimelineCore,
   initialMasterTimeMs,
   primaryPovId:primary
  });
  viewingClockPovId=String(session.povs[0]?.pov_id||'');
  viewingClockPolicy=viewingAdapterFactory.createClock(viewingAdapter,{nowMs:performance.now()});
  viewingClockSample=null;viewingResyncPending=false;viewingRunIntent=false;
  viewingVisiblePovs=new Set(viewingAdapter.plan({}).filter(item=>item.status==='READY').map(item=>String(item.pov_id)));
 }catch{
  viewingSession=null;viewingAdapter=null;viewingClockPovId='';viewingClockPolicy=null;viewingVisiblePovs=null;viewingRunIntent=false;return false;
 }
 const restoredIndex=streams.findIndex(stream=>String(stream.povId)===String(viewingAdapter.primaryPovId));
 if(restoredIndex>=0){primaryIndex=restoredIndex;audioMaster=restoredIndex}
 if(!viewingPovVisible(primaryIndex)){
  const firstVisible=streams.findIndex((_,index)=>viewingPovVisible(index));
  if(firstVisible>=0){
   primaryIndex=firstVisible;audioMaster=firstVisible;
   try{viewingAdapter.setPrimaryPov(streams[firstVisible].povId)}catch{}
  }
 }
 const current={};streams.forEach(stream=>{if(stream?.povId)current[stream.povId]=stream.videoId});
 for(const resolved of viewingAdapter.plan(current)){
  if(resolved.status!=='READY')continue;
  const index=streams.findIndex(stream=>String(stream?.povId||'')===String(resolved.pov_id));
  if(index>=0)streams[index].videoId=String(resolved.video_id);
 }
 collabAbsoluteMs=viewingAdapter.absoluteTimeMs();
 // Safe here: init runs before YouTube players are mounted.
 renderShell();
 clearInterval(viewingTimer);
 viewingTimer=setInterval(()=>{if(!document.hidden)reconcileViewingTimeline()},500);
 return true;
}

function desiredVodRowsAt(absoluteMs){
 if(!Number.isFinite(absoluteMs))return [];
 return [...collabRoster.values()].filter(row=>{
  const start=collabStartMs(row),end=collabEndMs(row);
  return start!==null&&end!==null&&end>start&&absoluteMs>=start&&absoluteMs<end;
 }).sort((a,b)=>collabStartMs(a)-collabStartMs(b)||String(a.video_id).localeCompare(String(b.video_id)));
}
function seekVodPlayers(absoluteMs){
 const pRate=(typeof window!=='undefined'&&Number(window.__hvMixerPlaybackRate))||1;
 const tol=1.2*Math.max(1,Number.isFinite(pRate)&&pRate>0?pRate:1);
 streams.forEach((stream,index)=>{
  const row=collabRowFor(stream.videoId),start=collabStartMs(row);
  if(start===null)return;
  const target=(absoluteMs-start)/1000;
  if(target<0)return;
  const player=players[index];if(!player)return;
  let current=null;try{current=player.getCurrentTime()}catch{}
  if(!Number.isFinite(current)||Math.abs(current-target)>tol){try{player.seekTo(target,true)}catch{}}
 });
}
function reconcileCollabRows(desired,{absoluteMs=null}={}){
 if(collabReconciling)return;
 collabReconciling=true;
 try{
  const desiredIds=new Set(desired.map(row=>String(row.video_id)));
  const previousPrimaryId=streams[primaryIndex]?.videoId||'';
  let mutated=false;
  for(let i=streams.length-1;i>=0;i--){
   if(!desiredIds.has(streams[i].videoId)){
    removeMultiStreamInternal(i,{allowEmpty:true,deferUi:true});
    mutated=true;
   }
  }
  let playing=false;
  try{playing=players[primaryIndex]?.getPlayerState?.()===YT.PlayerState.PLAYING}catch{}
  for(const row of desired){
   const id=String(row.video_id);
   if(streams.some(stream=>stream.videoId===id))continue;
   const start=collabStartMs(row);
   const seek=Number.isFinite(absoluteMs)&&start!==null?Math.max(0,(absoluteMs-start)/1000):null;
   appendMultiStream(row,{focusExisting:false,seekSeconds:seek,autoplay:playing,deferUi:true});
   mutated=true;
  }
  if(mutated){
   renderControls();
   applyLayout();
   if(streams.length){
    if(currentLayoutPreset()!=='equal')setAudioMaster(primaryIndex);
    else if(streams[primaryIndex]?.videoId!==previousPrimaryId){
     audioMaster=primaryIndex;
     try{players[primaryIndex]?.unMute?.()}catch{}
    }
    if(viewerReadyForPlayers&&window.YT?.Player)mountPlayers();
   }
   renderLiveRail(catalogRows);
   updateUrl();
   startCarousel();
   if(streams.length&&streams[primaryIndex]?.videoId!==previousPrimaryId)resolvePrimaryPtt();
  }
  if(Number.isFinite(absoluteMs)&&streams.length)seekVodPlayers(absoluteMs);
  if(!streams.length)showCollabWaiting(collabKind==='live'?'等待同一多人連動的新直播開始…':'這個時間點沒有進行中的 POV。');
 }finally{collabReconciling=false}
}
function selectLiveCollabRows(event,currentStreams=[]){
 const all=collabStreams(event);
 const byId=new Map(all.map(row=>[String(row.video_id),row]));
 const live=all.filter(row=>collabState(row)==='live');
 const base=live.length
  ?live
  // Pre-show standby: keep upcoming/waiting rooms visible until the first POV goes live.
  :all.filter(row=>['upcoming','waiting'].includes(collabState(row)));
 const desired=base.slice();
 const seen=new Set(desired.map(row=>String(row.video_id)));
 // Never auto-drop a stream already on screen unless the API explicitly marks it 'ended'.
 // Protects against Collector live-status lag (some POVs still 'upcoming') and shared-topic cluster drift.
 for(const stream of currentStreams){
  const id=String(stream?.videoId||'');
  if(!id||seen.has(id))continue;
  const row=byId.get(id)||collabRowFor(id);
  if(collabState(row)==='ended')continue;
  desired.push(row);
  seen.add(id);
 }
 return desired;
}
function setCollabAutoSync(enabled,{runNow=false}={}){
 const next=Boolean(enabled)&&collabManaged&&collabKind==='live';
 collabAutoSyncEnabled=next;
 if(collabAutoSyncInput)collabAutoSyncInput.checked=next;
 clearInterval(collabPollTimer);
 collabPollTimer=null;
 if(next){
  if(runNow)void reconcileLiveCollab();
  collabPollTimer=setInterval(()=>{if(!document.hidden&&collabAutoSyncEnabled)reconcileLiveCollab()},10000);
 }
}
async function reconcileLiveCollab(){
 if(!collabAutoSyncEnabled)return;
 const event=await fetchCollabEvent();
 if(!event||!collabAutoSyncEnabled)return;
 applyCollabEvent(event);
 const desired=selectLiveCollabRows(event,streams);
 desired.forEach(row=>{if(collabState(row)==='live')confirmedLiveIds.add(String(row.video_id))});
 reconcileCollabRows(desired);
}
function reconcileVodCollab(){
 if(viewingTimelineActive()){reconcileViewingTimeline();return}
 if(!collabEvent?.sync?.available)return;
 const absolute=currentPrimaryAbsoluteMs();
 if(!Number.isFinite(absolute))return;
 collabAbsoluteMs=absolute;
 reconcileCollabRows(desiredVodRowsAt(absolute),{absoluteMs:absolute});
}
async function initCollabManager(){
 if(!collabManaged&&!(archiveVodEntry&&streams.length>=2&&archiveWindows.size>=streams.length))return;
 if((collabKind==='vod'||archiveVodEntry)&&archiveWindows.size){
  const localRows=streams.map(stream=>{
   const window=archiveWindows.get(stream.videoId);
   return window?{video_id:stream.videoId,lifecycle_state:'ended',
    actual_start:window.start,actual_end:window.end}:null;
  }).filter(Boolean);
  if(localRows.length){
   const localSyncAvailable=collabSyncVerified||(localRows.length===streams.length&&localRows.length>=2);
   const event={event_id:collabEventId||'local-vod',sync:{available:localSyncAvailable},streams:localRows};
   applyCollabEvent(event);
   if(localSyncAvailable&&localRows.length===streams.length&&initViewingTimeline(event))return;
   if(localSyncAvailable&&localRows.length===streams.length){
    const starts=localRows.map(collabStartMs).filter(Number.isFinite);
    if(starts.length){
     collabAbsoluteMs=Math.min(...starts);
     reconcileCollabRows(desiredVodRowsAt(collabAbsoluteMs),{absoluteMs:collabAbsoluteMs});
    }
    collabVodTimer=setInterval(()=>{if(!document.hidden)reconcileVodCollab()},500);
   }
   return;
  }
 }
 if(!collabManaged)return;
 const event=await fetchCollabEvent();
 if(!event)return;
 applyCollabEvent(event);
 if(collabKind==='vod'&&event?.sync?.available===true&&initViewingTimeline(event))return;
 if(collabKind==='live'){
  // Default OFF so users can freely add/remove streams; turning the toggle ON enables 10s auto-sync.
  setCollabAutoSync(false);
  renderControls();
  return;
 }
 if(event?.sync?.available===true){
  const starts=[...collabRoster.values()].map(collabStartMs).filter(Number.isFinite);
  if(starts.length){
   collabAbsoluteMs=Math.min(...starts);
   reconcileCollabRows(desiredVodRowsAt(collabAbsoluteMs),{absoluteMs:collabAbsoluteMs});
  }
  collabVodTimer=setInterval(()=>{if(!document.hidden)reconcileVodCollab()},500);
 }
}

function supportStyle(button,row){
 const accent=accentFor(row);
 button.style.setProperty('--member-accent',accent);
 const dual=Array.isArray(row?.member_accent_dual)?row.member_accent_dual:[];
 if(String(row?.support_mode||'')==='dual_color'&&dual.length===2&&dual.every(value=>/^#[0-9a-fA-F]{6}$/.test(String(value)))){
  button.dataset.supportMode='dual_color';
  button.style.setProperty('--member-accent-dual','linear-gradient(135deg,'+dual[0]+' 0 50%,'+dual[1]+' 50% 100%)');
 }
}
let renderedRailKey=null;
function renderLiveRail(rows){
 const activeIds=new Set(streams.map(stream=>stream.videoId));
 const filter=homeLiveFilter();
 const live=rows.filter(row=>{
  const id=String(row?.video_id||'');
  if(String(row?.lifecycle_state||row?.state||'').toLowerCase()!=='live'||!/^[A-Za-z0-9_-]{11}$/.test(id))return false;
  if(filter!=='all'&&catalogGroup(row)!==filter)return false;
  return watchMode!=='multi'||!activeIds.has(id);
 });
 const key=JSON.stringify([live,live.map(row=>activeIds.has(row.video_id))]);
 if(renderedRailKey===key){
  liveRail.hidden=!liveList.childElementCount;
  return;
 }
 liveList.replaceChildren();
 live.forEach(row=>{
  const button=node('button',undefined,'viewer-live-item');
  button.type='button';
  button.draggable=true;
  button.dataset.videoId=String(row.video_id);
  button.title=catalogName(row);
  supportStyle(button,row);
  button.classList.toggle('is-active',activeIds.has(row.video_id));
  const avatar=node('span',undefined,'viewer-live-avatar');
  const url=safeAvatar(row.avatar_url);
  if(url){
   const img=document.createElement('img');
   img.src=url;
   img.alt='';
   img.loading='lazy';
   avatar.append(img);
  }else{
   avatar.append(node('span',[...catalogName(row)][0]||'H'));
  }
  avatar.append(node('i'));
  button.append(avatar,node('strong',catalogName(row)));
  button.addEventListener('click',()=>handleLiveRailClick(row));
  button.addEventListener('dragstart',event=>{
   draggedLiveId=String(row.video_id);
   event.dataTransfer?.setData('text/plain',draggedLiveId);
   if(event.dataTransfer)event.dataTransfer.effectAllowed='copy';
   button.classList.add('is-dragging');
   showDragDropOverlay();
  });
  button.addEventListener('dragend',()=>{
   draggedLiveId='';
   button.classList.remove('is-dragging');
   hideDragDropOverlay();
  });
  liveList.append(button);
 });
 renderedRailKey=key;
 liveRail.hidden=!liveList.childElementCount;
}
window.addEventListener('storage',event=>{if(event.key===HOME_FILTER_KEY)renderLiveRail(catalogRows)});
async function loadStaticChannelProfilesMap(){
 if(!staticChannelProfilesPromise){
  staticChannelProfilesPromise=fetch('/data/channels/profiles.v1.json',{credentials:'same-origin',headers:{Accept:'application/json'}})
   .then(r=>r.ok?r.json():null)
   .then(data=>{
    const map=new Map();
    for(const p of Array.isArray(data?.profiles)?data.profiles:[]){
     const cid=String(p?.channel_id||'');
     if(cid&&(p.channel_name||p.display_name||p.avatar_url))map.set(cid,p);
    }
    return map;
   })
   .catch(()=>{staticChannelProfilesPromise=null;return new Map()});
 }
 return staticChannelProfilesPromise;
}
const CATALOG_REFRESH_INTERVAL_MS=120_000;
const CATALOG_MANUAL_COOLDOWN_MS=30_000;
const CATALOG_VISIBLE_STALE_MS=60_000;
let lastCatalogFetchAt=0;
let lastCatalogManualAt=0;
let catalogFetchInFlight=false;
let catalogCooldownTimer=null;

function syncLiveRefreshButtonState(){
 if(!liveRefreshButton)return;
 const remaining=Math.ceil((CATALOG_MANUAL_COOLDOWN_MS-(Date.now()-lastCatalogManualAt))/1000);
 if(catalogFetchInFlight){
  liveRefreshButton.disabled=true;
  liveRefreshButton.classList.add('is-loading');
  liveRefreshButton.title='正在更新直播列表…';
 }else if(remaining>0){
  liveRefreshButton.disabled=true;
  liveRefreshButton.classList.remove('is-loading');
  liveRefreshButton.title=`已更新，請於 ${remaining} 秒後再試`;
 }else{
  liveRefreshButton.disabled=false;
  liveRefreshButton.classList.remove('is-loading');
  liveRefreshButton.title='重新整理直播中頻道';
 }
}

const SHARED_CATALOG_CACHE_KEY='holoviewer-home-catalog-v1';
function readSharedCatalogCache(){
 try{
  const raw=localStorage.getItem(SHARED_CATALOG_CACHE_KEY)||sessionStorage.getItem(SHARED_CATALOG_CACHE_KEY);
  const cached=JSON.parse(raw||'null');
  if(!cached||cached.day!==taipeiDay()||!Array.isArray(cached.rows)||!cached.rows.length)return null;
  if(!Number.isFinite(cached.savedAt)||(Date.now()-cached.savedAt)>=CATALOG_REFRESH_INTERVAL_MS)return null;
  return cached;
 }catch{return null;}
}
function writeSharedCatalogCache(rows){
 if(!Array.isArray(rows)||!rows.length)return;
 const payload=JSON.stringify({day:taipeiDay(),savedAt:Date.now(),rows});
 try{localStorage.setItem(SHARED_CATALOG_CACHE_KEY,payload);}catch{}
 try{sessionStorage.setItem(SHARED_CATALOG_CACHE_KEY,payload);}catch{}
}

async function loadCatalog({silent=false,force=false}={}){
 if(catalogFetchInFlight)return;
 catalogFetchInFlight=true;
 syncLiveRefreshButtonState();
 try{
  const shared=!force?readSharedCatalogCache():null;
  let rawRows=null;
  let staticProfiles=null;
  if(shared){
   staticProfiles=await loadStaticChannelProfilesMap();
   rawRows=shared.rows;
  }else{
   const [data,profiles]=await Promise.all([api('/v1/catalog/today'),loadStaticChannelProfilesMap()]);
   rawRows=data.streams||data.items;
   staticProfiles=profiles;
   if(Array.isArray(rawRows))writeSharedCatalogCache(rawRows);
  }
  if(!Array.isArray(rawRows))throw new Error('資料格式錯誤');
  const rows=rawRows.map(row=>{
   const cid=String(row?.channel_id||'');
   const p=cid?staticProfiles.get(cid):null;
   if(!p)return row;
   return {
    ...row,
    avatar_url:p.avatar_url||row.avatar_url||'',
    member_accent:row.member_accent||p.member_accent||'',
    member_accent_dual:Array.isArray(row.member_accent_dual)&&row.member_accent_dual.length?row.member_accent_dual:(p.member_accent_dual||[]),
    support_mode:row.support_mode||p.support_mode||''
   };
  });
  catalogRows=rows;
  lastCatalogFetchAt=shared?shared.savedAt:Date.now();
  const byId=new Map(rows.map(row=>[String(row.video_id||''),row]));
  streams.forEach((stream,index)=>{
   const row=byId.get(stream.videoId);
   if(!row)return;
   stream.label=catalogName(row);
   stream.title=String(row.title||stream.title||'');
   stream.channelId=String(row.channel_id||'');
   stream.channelName=String(row.channel_name||row.channel_title||stream.label||'');
   stream.avatarUrl=safeAvatar(row.avatar_url);
   window.HoloUser?.trackVideoMeta?.(stream.videoId,{
    channel_id:stream.channelId,
    channel_name:stream.channelName,
    video_title:stream.title
   });
   const label=playerCards[index]?.querySelector('.player-label');
   if(label)label.textContent=playerDisplayLabel(stream);
  });
  renderControls();
  renderLiveRail(rows);
  relayController?.handleCatalogUpdated?.();
  if(!silent){
   refreshYoutubeChat({force:true});
   refreshVodMusicSetlist();
  }
 }catch{
  if(!silent)liveRail.hidden=true;
 }finally{
  catalogFetchInFlight=false;
  syncLiveRefreshButtonState();
 }
}

liveRefreshButton?.addEventListener('click',()=>{
 if(archiveVodEntry||catalogFetchInFlight)return;
 if(Date.now()-lastCatalogManualAt<CATALOG_MANUAL_COOLDOWN_MS)return;
 lastCatalogManualAt=Date.now();
 clearTimeout(catalogCooldownTimer);
 catalogCooldownTimer=setTimeout(syncLiveRefreshButtonState,CATALOG_MANUAL_COOLDOWN_MS+50);
 void loadCatalog({silent:true,force:true});
});

function taipeiDay(){return viewerTime.day(new Date())}
function taipeiDayForDate(value){
 const date=value instanceof Date?value:new Date(value);
 return Number.isFinite(date.getTime())?viewerTime.day(date):'';
}
function pttKey(row){
 const aid=String(row?.aid||'').trim().replace(/^#/,'');
 const rawLine=row?.source_line;
 const line=(rawLine!==null&&rawLine!==undefined&&rawLine!=='')?Number(rawLine):NaN;
 if(aid&&Number.isInteger(line)&&line>=0)return aid+':'+line;
 return String(row?.source_record_key||row?.push_id||aid+':'+rawLine);
}
function pttRow(row){
 const el=node('div',undefined,'ptt-row');
 el.dataset.pushId=pttKey(row);
 const kind=String(row?.kind||'→');
 const kindEl=node('span',kind,'ptt-kind'+(kind==='噓'?' boo':kind==='→'?' arrow':''));
 const when=new Date(String(row?.occurred_at||''));
 let clock='';
 if(Number.isFinite(when.getTime()))clock=viewerTime.clock(when);
 const time=node('span',clock,'ptt-time');
 const floor=Number.isInteger(row?.floor)&&row.floor>0?row.floor:null;
 const floorEl=node('span',floor===null?'':floor+'樓','ptt-floor');
 if(floor!==null)el.classList.add('has-floor');
 else floorEl.setAttribute('aria-hidden','true');
 const body=node('span',undefined,'ptt-body');
 const content=node('span',undefined,'ptt-content');
 if(window.HOLOVIEWER_PTT_LINKS?.appendLinkedContent)window.HOLOVIEWER_PTT_LINKS.appendLinkedContent(content,row?.content);
 else content.textContent=String(row?.content||'');
 body.append(node('span',String(row?.author||'unknown')+':','ptt-author'),content);
 el.append(kindEl,time,floorEl,body);
 return el;
}
function setPttFloorVisible(show){
 pttPanel.classList.toggle('ptt-floor-hidden',!show);
 pttShowFloor.checked=Boolean(show);
}
pttShowFloor.addEventListener('change',()=>setPttFloorVisible(pttShowFloor.checked));
setPttFloorVisible(Boolean(window.matchMedia?.('(max-width: 900px)')?.matches));

function pttAtBottom(){return pttFeed.scrollHeight-pttFeed.scrollTop-pttFeed.clientHeight<48}
function youtubeChatTarget(){
 const stream=streams[primaryIndex];
 if(!stream)return null;
 const mode=pttContext.mode==='live'?'live':(pttContext.mode==='vod'?'vod':'');
 if(!mode)return null;
 return {videoId:String(stream.videoId||''),channelId:String(stream.channelId||''),mode};
}
async function hydrateYoutubeChatMetadata(){
 const stream=streams[primaryIndex];
 if(!stream||stream.channelId||!stream.videoId)return;
 if(youtubeChatMetadataPromise)return youtubeChatMetadataPromise;
 const targetVideoId=String(stream.videoId);
 youtubeChatMetadataPromise=videoMetadata(targetVideoId,{pttDay:pttContext.day}).then(row=>{
  const current=streams[primaryIndex];
  if(!current||String(current.videoId)!==targetVideoId)return;
  current.channelId=String(row?.channel_id||row?.channelId||'');
  if(!current.channelId)throw new Error('channel_id unavailable');
  if(!current.label||current.label===targetVideoId)current.label=catalogName(row);
  if(!current.avatarUrl)current.avatarUrl=safeAvatar(row?.avatar_url);
 }).catch(()=>{
  setYoutubeChatStatus('這支 VOD 暫時缺少可用的頻道資料');
 }).finally(()=>{youtubeChatMetadataPromise=null});
 return youtubeChatMetadataPromise;
}
function setYoutubeChatStatus(message){
 if(youtubeChatStatus)youtubeChatStatus.textContent=String(message||'');
 youtubeChatPane?.classList.remove('ready');
}
function refreshYoutubeChat({force=false}={}){
 if(discussionSource!=='youtube'||!youtubeChatFrame||!youtubeChatPane)return;
 const target=youtubeChatTarget();
 if(!target){
  youtubeChatIdentity='';
  youtubeChatFrame.removeAttribute('src');
  setYoutubeChatStatus('目前影片尚無可連接的 YouTube Chat');
  return;
 }
 const identity=[target.mode,target.videoId,target.channelId].join('|');
 if(target.mode==='vod'&&!target.channelId){
  youtubeChatIdentity='';
  youtubeChatFrame.removeAttribute('src');
  setYoutubeChatStatus('聊天室資料準備中');
  void hydrateYoutubeChatMetadata().then(()=>{
   if(streams[primaryIndex]?.channelId)refreshYoutubeChat({force:true});
  });
  return;
 }
 let seekSeconds=0;
 if(target.mode==='vod'){
  try{seekSeconds=Number(players[primaryIndex]?.getCurrentTime?.())||0}catch{}
 }
 const url=window.HoloViewerYouTubeChat?.buildUrl?.({...target,seekSeconds})||'';
 if(!url){
  youtubeChatIdentity='';
  youtubeChatFrame.removeAttribute('src');
  setYoutubeChatStatus('YouTube Chat 暫時無法載入');
  return;
 }
 if(force||identity!==youtubeChatIdentity){
  youtubeChatIdentity=identity;
  setYoutubeChatStatus(target.mode==='vod'?'載入聊天室重播中':'連接 YouTube Chat 中');
  youtubeChatFrame.src=url;
 }
 if(target.mode==='vod'){
  try{window.HoloViewerYouTubeChat?.sync?.(youtubeChatFrame,players[primaryIndex]?.getCurrentTime?.())}catch{}
 }
}
function hasVodGuide(){return Boolean(vodMusicSetlist?.hasSetlist?.()||vodChapters?.hasChapters?.())}
function syncVodGuideUI(){
 const hasSetlist=Boolean(vodMusicSetlist?.hasSetlist?.());
 const hasChapters=Boolean(vodChapters?.hasChapters?.());
 const hasAny=hasSetlist||hasChapters;
 vodMusicSetlist?.setChapters?.(hasSetlist&&hasChapters?(vodChapters?.getDetail?.()||null):null);
 if(discussionYoutubeTab)discussionYoutubeTab.hidden=hasAny;
 if(discussionMusicTab){
  discussionMusicTab.hidden=!hasAny;
  if(hasSetlist){
   const count=vodMusicSetlistPane?.querySelectorAll?.('.vod-music-item')?.length||0;
   discussionMusicTab.textContent=window.HoloDocchiMusicI18n?.t?.('vodSetlistTab',{count})||(count?`歌單 (${count})`:'歌單');
  }else if(hasChapters){
   const chCount=vodChapters?.getDetail?.()?.chapters?.length||0;
   discussionMusicTab.textContent=window.HoloDocchiMusicI18n?.t?.('vodChaptersTab',{count:chCount})||(chCount?`章節 (${chCount})`:'章節');
  }
 }
 if(discussionSource==='music'){
  if(vodMusicSetlistPane)vodMusicSetlistPane.hidden=!hasSetlist;
  if(vodChaptersPane)vodChaptersPane.hidden=hasSetlist||!hasChapters;
  if(!hasSetlist&&hasChapters)vodChapters?.syncActive?.();
 }
 if(hasAny&&discussionSource==='youtube')setDiscussionSource('music');
 if(!hasAny&&discussionSource==='music')setDiscussionSource('ptt');
 applyNonZhTwDefaultPanel();
}
function applyNonZhTwDefaultPanel(){
 if(!isNonZhTwUser)return;
 const mode=pttContext.mode;
 if(mode==='live'){
  if(!userManuallyPickedDiscussion)setDiscussionSource('youtube');
  if(!userManuallyToggledSidebar)setSidebarHidden(false);
  return;
 }
 if(mode==='vod'||mode==='unavailable'){
  if(hasVodGuide()){
   if(!userManuallyPickedDiscussion)setDiscussionSource('music');
   if(!userManuallyToggledSidebar)setSidebarHidden(false);
  }else{
   if(!userManuallyToggledSidebar)setSidebarHidden(true);
  }
 }
}
const vodMusicSetlist=window.HoloViewerVodMusicSetlist?.createController?.({
 tabEl:null,
 paneEl:vodMusicSetlistPane,
 getPlayer:()=>players[primaryIndex]||players[0]||null,
 onHasSetlistChange:()=>{
  syncVodGuideUI();
 }
});
const vodChapters=window.HoloViewerVodChapters?.createController?.({
 tabEl:null,
 paneEl:vodChaptersPane,
 getPlayer:()=>players[primaryIndex]||players[0]||null,
 getCurrentSeconds:()=>viewerPrimaryCurrentSeconds(),
 baseUrl:String(window.HOLOVIEWER_CONFIG?.vodSubtitleStaticBase||window.HOLOVIEWER_CONFIG?.vodSubtitleAvailability?.base||''),
 indexPath:String(window.HOLOVIEWER_CONFIG?.vodSubtitleAvailability?.chaptersIndexPath||'/data/chapters/index.json'),
 onHasChaptersChange:()=>{
  syncVodGuideUI();
 }
});
const vodMemberChats=window.HoloViewerVodMemberChats?.createController?.({
 toggleButtonEl:viewerMemberChatsToggle,
 timelineEl:viewerMemberChatsTimeline,
 getOverlayHost:()=>playerCards[primaryIndex]||playerCards[0]||null,
 getCurrentSeconds:()=>viewerPrimaryCurrentSeconds(),
 isPlaying:()=>{
  const player=players[primaryIndex]||players[0]||null;
  if(!player||typeof player.getPlayerState!=='function')return false;
  try{return player.getPlayerState()===1;}catch{return false;}
 },
 seekTo:(seconds)=>{
  const player=players[primaryIndex]||players[0]||null;
  if(!player||!Number.isFinite(seconds))return;
  try{
   player.seekTo(Math.max(0,seconds),true);
   if(typeof player.playVideo==='function')player.playVideo();
  }catch{}
 },
 getProfilesMap:()=>loadStaticChannelProfilesMap(),
 fallbackAccent:(name)=>viewerMemberAccent(name),
 baseUrl:String(window.HOLOVIEWER_CONFIG?.vodSubtitleStaticBase||window.HOLOVIEWER_CONFIG?.vodSubtitleAvailability?.base||''),
 indexPath:String(window.HOLOVIEWER_CONFIG?.vodSubtitleAvailability?.memberChatsIndexPath||'/data/member-chats/index.json')
});
function refreshVodMusicSetlist(){
 const isSingleVod=Boolean(pttContext.mode!=='live'&&(pttVodMode()||archiveVodEntry)&&streams.length===1&&streams[0]?.videoId);
 const vid=isSingleVod?streams[0].videoId:null;
 vodMusicSetlist?.probe?.(vid,isSingleVod);
 vodChapters?.probe?.(vid,isSingleVod);
}
function setDiscussionSource(next){
 const source=next==='youtube'?'youtube':(next==='music'&&hasVodGuide())?'music':'ptt';
 if(source===discussionSource)return;
 discussionSource=source;
 const youtube=source==='youtube';
 const music=source==='music';
 const ptt=source==='ptt';
 const hasSetlist=Boolean(vodMusicSetlist?.hasSetlist?.());
 const hasChapters=Boolean(vodChapters?.hasChapters?.());
 pttPanel.classList.toggle('source-youtube',youtube||music);
 youtubeChatPane.hidden=!youtube;
 if(vodMusicSetlistPane)vodMusicSetlistPane.hidden=!(music&&hasSetlist);
 if(vodChaptersPane)vodChaptersPane.hidden=!(music&&!hasSetlist&&hasChapters);
 discussionPttTab?.classList.toggle('active',ptt);
 discussionYoutubeTab?.classList.toggle('active',youtube);
 discussionMusicTab?.classList.toggle('active',music);
 discussionPttTab?.setAttribute('aria-selected',String(ptt));
 discussionYoutubeTab?.setAttribute('aria-selected',String(youtube));
 discussionMusicTab?.setAttribute('aria-selected',String(music));
 if(music&&!hasSetlist&&hasChapters)vodChapters?.syncActive?.();
 if(youtube)refreshYoutubeChat({force:true});
 else{
  youtubeChatIdentity='';
  youtubeChatFrame?.removeAttribute('src');
  youtubeChatPane?.classList.remove('ready');
 }
}
discussionPttTab?.addEventListener('click',()=>{userManuallyPickedDiscussion=true;setDiscussionSource('ptt')});
discussionYoutubeTab?.addEventListener('click',()=>{userManuallyPickedDiscussion=true;setDiscussionSource('youtube')});
discussionMusicTab?.addEventListener('click',()=>{userManuallyPickedDiscussion=true;setDiscussionSource('music')});
youtubeChatFrame?.addEventListener('load',()=>{
 if(discussionSource==='youtube'&&pttContext.mode==='vod'){
  try{window.HoloViewerYouTubeChat?.sync?.(youtubeChatFrame,players[primaryIndex]?.getCurrentTime?.())}catch{}
 }
 youtubeChatPane?.classList.add('ready');
});
youtubeChatSyncTimer=setInterval(()=>{
 if(document.hidden||discussionSource!=='youtube'||pttContext.mode!=='vod')return;
 try{window.HoloViewerYouTubeChat?.sync?.(youtubeChatFrame,players[primaryIndex]?.getCurrentTime?.())}catch{}
},500);

function markPttUserScrollIntent(ms=1800){pttUserScrollIntentUntil=performance.now()+ms}
function hasPttUserScrollIntent(){return performance.now()<=pttUserScrollIntentUntil}
function repinPttAfterLayout({force=false}={}){
 const shouldFollow=force||pttFollowing;
 clearTimeout(pttLayoutRepinTimer);
 cancelAnimationFrame(pttResizeFrame);
 if(!shouldFollow||pttPanel.hidden||isSidebarEffectivelyHidden())return;
 pttLayoutRepinTimer=setTimeout(()=>{
  pttResizeFrame=requestAnimationFrame(()=>{
   if(pttVodMode())syncVodPttTimeline({forceFollow:true});
   else{
    pttFeed.scrollTop=pttFeed.scrollHeight;
    pttNewest.hidden=true;
    pttFollowing=true;
   }
  });
 },80);
}
function preservePttFollowDuringLayout(change){
 const wasFollowing=pttFollowing||pttAtBottom();
 change();
 if(wasFollowing){
  pttFollowing=true;
  repinPttAfterLayout({force:true});
 }
}
function pttVodMode(){return pttContext.mode==='vod'}
function pttTimelineClock(ms){
 const date=new Date(ms);
 if(!Number.isFinite(date.getTime()))return '';
 return viewerTime.clock(date,true);
}
function vodPttCutoffMs(context,seconds,hasPlayed){
 const startMs=Date.parse(String(context?.start||''));
 if(!Number.isFinite(startMs)||!Number.isFinite(seconds))return null;
 const scheduledMs=Date.parse(String(context?.scheduledStart||''));
 if(!hasPlayed&&seconds<=3&&Number.isFinite(scheduledMs)&&Math.abs(scheduledMs-startMs)<=43200000)return scheduledMs;
 const endMs=Date.parse(String(context?.end||''));
 const raw=startMs+Math.max(0,seconds)*1000;
 return Number.isFinite(endMs)?Math.min(raw,endMs):raw;
}
function vodPttFetchStartMs(context){
 const startMs=Date.parse(String(context?.start||''));
 const scheduledMs=Date.parse(String(context?.scheduledStart||''));
 if(!Number.isFinite(startMs))return null;
 const hasScheduled=Number.isFinite(scheduledMs)&&Math.abs(scheduledMs-startMs)<=43200000;
 const anchorMs=hasScheduled?Math.min(startMs,scheduledMs):startMs;
 return anchorMs-3600000;
}
function pttVodPlaybackMs(){
 if(!pttVodMode())return null;
 if(viewingTimelineActive())return viewingAdapter.absoluteTimeMs();
 let seconds=null;
 try{seconds=players[primaryIndex]?.getCurrentTime?.()}catch{}
 return vodPttCutoffMs(pttContext,seconds,pttVodHasPlayed);
}
function pttToLatest(){
 if(pttVodMode())syncVodPttTimeline({forceFollow:true});
 pttFeed.scrollTop=pttFeed.scrollHeight;
 pttNewest.hidden=true;
 pttFollowing=true;
}
function resetPttFeed(){
 vodPttWindow.reset();
 pttLoaded=false;
 pttFollowing=true;
 pttNewest.hidden=true;
 pttNewest.textContent='最新';
 pttVodRows=[];
 pttVodPresentationTimes=[];
 pttVodVisibleCount=0;
 pttVodLastSample=null;
 pttVodHasPlayed=false;
 pttFeed.replaceChildren();
}
function showPttUnavailable(message,meta='無可用專串'){
 pttPanel.hidden=false;
 pttTitle.textContent='PTT 專串';
 pttMeta.textContent=meta;
 pttFeed.replaceChildren(node('div',message,'ptt-empty'));
 pttNewest.hidden=true;
}
let pttRetryTimer=0;
async function loadLivePtt(){
 pttPanel.hidden=false;
 pttTitle.textContent='PTT 今日專串';
 const day=taipeiDay();
 const beforeAtBottom=pttFollowing||pttAtBottom();
 try{
  let data;
  try{
   data=await api('/v1/ptt/recent?limit=300');
  }catch{
   data=await api('/v1/ptt/today?day='+encodeURIComponent(day)+'&limit=300');
  }
  if(data?.schema_version!=='public-consumer-v1'||!Array.isArray(data.pushes))throw new Error('資料格式錯誤');
  const rows=data.pushes.filter(row=>row&&typeof row.content==='string');
  if(!pttLoaded){
   pttFeed.replaceChildren(...rows.map(pttRow));
   pttLoaded=true;
  }else{
   const seen=new Set([...pttFeed.children].map(el=>el.dataset.pushId));
   rows.forEach(row=>{
    const key=pttKey(row);
    if(!seen.has(key)){pttFeed.append(pttRow(row));seen.add(key)}
   });
   while(pttFeed.children.length>300)pttFeed.firstElementChild?.remove();
  }
  if(pttRetryTimer){clearTimeout(pttRetryTimer);pttRetryTimer=0;}
  const freshness=String(data.freshness?.status||'unknown');
  pttMeta.textContent=day.replaceAll('-','/')+' · '+pttFeed.children.length+' 則 · '+(freshness==='fresh'?'即時':freshness==='stale'?'資料稍舊':'狀態未知');
  if(beforeAtBottom)requestAnimationFrame(pttToLatest);
 }catch{
  pttMeta.textContent=day.replaceAll('-','/')+' · 讀取失敗';
  if(!pttLoaded){
   pttFeed.replaceChildren(node('div','PTT 暫時無法讀取，稍後會自動重試。','ptt-empty'));
   if(!pttRetryTimer){
    pttRetryTimer=setTimeout(()=>{pttRetryTimer=0;if(!pttLoaded&&pttContext.mode==='live')void loadLivePtt();},3000);
   }
  }
 }
}
function verifiedEndedVodWindow(row){
 const lifecycle=String(row?.lifecycle_state||row?.state||'').toLowerCase();
 const start=String(row?.actual_start||''),end=String(row?.actual_end||'');
 const startMs=Date.parse(start),endMs=Date.parse(end);
 if(lifecycle!=='ended'||!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs)return null;
 const scheduledStart=String(row?.scheduled_start||'');
 const scheduledMs=Date.parse(scheduledStart);
 return {start,end,day:taipeiDayForDate(start),anchorSource:PTT_ARCHIVE_ANCHOR,
  scheduledStart:Number.isFinite(scheduledMs)&&Math.abs(scheduledMs-startMs)<=43200000?scheduledStart:''};
}
async function loadTodayPttPayload(day){
 return api('/v1/ptt/today?day='+encodeURIComponent(day)+'&limit=300');
}
async function loadPttDayWindowRows(day,startMs,endMs){
 if(day===taipeiDay()){
  try{
   const latest=await loadTodayPttPayload(day);
   if(latest?.schema_version==='public-consumer-v1'&&Array.isArray(latest.pushes)){
    const timed=latest.pushes.map(row=>({row,ms:Date.parse(String(row?.occurred_at||''))}))
     .filter(item=>item.row&&typeof item.row.content==='string'&&Number.isFinite(item.ms))
     .sort((a,b)=>a.ms-b.ms);
    if(timed.length&&timed[0].ms<=startMs&&timed[timed.length-1].ms>=endMs){
     return {
      rows:dedupeArchiveRows(timed.filter(item=>item.ms>=startMs&&item.ms<endMs).map(item=>item.row)),
      pages:0,incomplete:false,envelope:latest,source:'today-tail'
     };
    }
   }
  }catch{}
 }
 const rows=[],seenCheckpoints=new Set();
 let after='',pages=0,lastEnvelope=null,reachedEnd=false;
 while(pages<VOD_PTT_HISTORY_PAGE_CAP){
  const path='/v1/ptt/history?day='+encodeURIComponent(day)+'&limit=200'+
   (after?'&after='+encodeURIComponent(after):'');
  const data=await api(path);
  if(data?.schema_version!=='public-consumer-v1'||!Array.isArray(data.pushes)||
     !data.page||typeof data.page.has_more!=='boolean')throw new Error('PTT history 資料格式錯誤');
  lastEnvelope=data;pages+=1;
  for(const row of data.pushes){
   if(!row||typeof row.content!=='string')continue;
   const occurred=Date.parse(String(row.occurred_at||''));
   if(!Number.isFinite(occurred))continue;
   if(occurred>=endMs){reachedEnd=true;break}
   if(occurred>=startMs)rows.push(row);
  }
  if(reachedEnd||!data.page.has_more)break;
  const next=String(data.page.next_checkpoint||'');
  if(!next||seenCheckpoints.has(next))throw new Error('PTT history continuation 無法前進');
  seenCheckpoints.add(next);after=next;
 }
 const incomplete=!reachedEnd&&Boolean(lastEnvelope?.page?.has_more);
 return {rows:dedupeArchiveRows(rows),pages,incomplete,envelope:lastEnvelope,source:'history'};
}
function buildVodPttPresentationTimes(rows,epochs=rows.map(row=>Date.parse(String(row?.occurred_at||'')))){
 const times=new Array(rows.length);
 let index=0;
 while(index<rows.length){
  const raw=epochs[index];
  const minuteStart=Math.floor(raw/60000)*60000;
  let end=index+1;
  while(end<rows.length){
   const next=epochs[end];
   if(Math.floor(next/60000)*60000!==minuteStart)break;
   end+=1;
  }
  const count=end-index;
  const minuteOnly=Array.from({length:count},(_,offset)=>
   epochs[index+offset]===minuteStart
  ).every(Boolean);
  for(let offset=0;offset<count;offset++){
   const occurred=epochs[index+offset];
   times[index+offset]=minuteOnly
    ?minuteStart+Math.floor(offset*60000/Math.max(1,count))
    :occurred;
  }
  index=end;
 }
 return times;
}
function vodPttVisibleCountAt(rows,absoluteMs,presentationTimes=null){
 const times=Array.isArray(presentationTimes)&&presentationTimes.length===rows.length
  ?presentationTimes:buildVodPttPresentationTimes(rows);
 let low=0,high=rows.length;
 while(low<high){
  const mid=(low+high)>>1;
  if(times[mid]<=absoluteMs)low=mid+1;
  else high=mid;
 }
 return low;
}
// A missing optional link script must not block player startup.
const vodPttWindow=window.HOLOVIEWER_PTT_LINKS?.createVodPttWindow?.(pttFeed,pttRow)??{
 reset(){},scroll(){},scrollDeferred(){},
 draw(rows,count){pttFeed.replaceChildren(...rows.slice(0,count).map(pttRow))}
};
function setVodPttRows(rows){
 vodPttWindow.reset();
 const entries=[];
 for(const row of Array.isArray(rows)?rows:[]){
  if(!row||typeof row.content!=='string')continue;
  const time=Date.parse(String(row.occurred_at||''));
  if(Number.isFinite(time))entries.push({row,time,key:String(pttKey(row))});
 }
 entries.sort((a,b)=>a.time-b.time||a.key.localeCompare(b.key));
 pttVodRows=entries.map(entry=>entry.row);
 pttVodPresentationTimes=buildVodPttPresentationTimes(pttVodRows,entries.map(entry=>entry.time));
 pttVodVisibleCount=0;
 pttVodLastSample=null;
 pttFeed.replaceChildren();
}
function syncVodPttTimeline({forceFollow=false}={}){
 if(!pttVodMode()||!pttLoaded)return;
 const absoluteMs=pttVodPlaybackMs();
 if(!Number.isFinite(absoluteMs))return;
 const now=performance.now();
 const currentSeconds=Math.max(0,(absoluteMs-Date.parse(pttContext.start))/1000);
 let seeked=forceFollow;
 if(pttVodLastSample){
  const elapsed=Math.max(0,now-pttVodLastSample.wallMs)/1000;
  const expected=pttVodLastSample.seconds+(pttVodLastSample.playing?elapsed:0);
  if(currentSeconds<pttVodLastSample.seconds-.75||Math.abs(currentSeconds-expected)>2.5)seeked=true;
 }
 let playing=false;
 try{playing=players[primaryIndex]?.getPlayerState?.()===YT.PlayerState.PLAYING}catch{}
 pttVodLastSample={seconds:currentSeconds,wallMs:now,playing};

 const visible=vodPttVisibleCountAt(pttVodRows,absoluteMs,pttVodPresentationTimes);
 if(visible!==pttVodVisibleCount||seeked){
  vodPttWindow.draw(pttVodRows,visible,seeked||pttFollowing);
  pttVodVisibleCount=visible;
 }
 if(!visible&&!pttFeed.children.length){
  pttFeed.replaceChildren(node('div','目前播放位置之前尚無 PTT 推文。','ptt-empty'));
 }
 const clock=pttTimelineClock(absoluteMs);
 const label=clock?'最新 · '+clock:'最新';
 if(pttNewest.textContent!==label)pttNewest.textContent=label;
 if(seeked){
  pttFollowing=true;
  requestAnimationFrame(()=>{
   pttFeed.scrollTop=pttFeed.scrollHeight;
   pttNewest.hidden=true;
  });
 }else if(pttFollowing||pttAtBottom()){
  requestAnimationFrame(()=>{
   pttFeed.scrollTop=pttFeed.scrollHeight;
   pttNewest.hidden=true;
  });
 }else{
  pttNewest.hidden=false;
 }
}
function startVodPttTimeline(){
 clearInterval(pttVodPollTimer);
 pttVodPollTimer=setInterval(()=>{if(!document.hidden)syncVodPttTimeline()},500);
 syncVodPttTimeline({forceFollow:true});
}
const archiveManifestCache=new Map();
function archiveIntegrityError(message){
 const error=new Error(message);error.archiveIntegrity=true;return error;
}
function archiveUnavailableError(message){
 const error=new Error(message);error.archiveUnavailable=true;return error;
}
function nextIsoDay(day){
 const date=new Date(day+'T00:00:00Z');
 if(!Number.isFinite(date.getTime()))return '';
 date.setUTCDate(date.getUTCDate()+1);
 return date.toISOString().slice(0,10);
}
function archiveCoverageDays(startMs,endMs){
 const first=taipeiDayForDate(new Date(startMs));
 const last=taipeiDayForDate(new Date(endMs-1));
 if(!first||!last)return [];
 const days=[];for(let day=first;day&&day<=last;day=nextIsoDay(day))days.push(day);
 return days;
}
function archiveMonthKeys(startMs,endMs){
 const firstDay=taipeiDayForDate(new Date(startMs));
 const lastDay=taipeiDayForDate(new Date(endMs-1));
 const first=/^\d{4}-\d{2}-\d{2}$/.test(firstDay)?firstDay.slice(0,7):'';
 const last=/^\d{4}-\d{2}-\d{2}$/.test(lastDay)?lastDay.slice(0,7):'';
 if(!first||!last)return [];
 const cursor=new Date(first+'-01T00:00:00Z');
 const stop=new Date(last+'-01T00:00:00Z');
 const months=[];
 while(cursor<=stop){
  months.push(cursor.toISOString().slice(0,7));
  cursor.setUTCMonth(cursor.getUTCMonth()+1);
 }
 return months;
}
function archiveSourceForMonth(month){
 const raw=PTT_ARCHIVE_MONTHS?.[month];
 const base=String(raw?.base||'').replace(/\/$/,'');
 const manifest=String(raw?.manifest||'');
 if(!/^\d{4}-\d{2}$/.test(month)||!/^https:\/\//.test(base)||!manifest.startsWith('/'))return null;
 return {month,base,manifest};
}
function archiveSourcesForWindow(startMs,endMs){
 const months=archiveMonthKeys(startMs,endMs);
 if(!months.length)throw archiveUnavailableError('歷史 PTT 無法判定 VOD 的 Asia/Taipei 月份');
 const missing=months.filter(month=>!archiveSourceForMonth(month));
 if(missing.length)throw archiveUnavailableError('歷史 PTT 月份來源未設定：'+missing.join(', '));
 return months.map(month=>archiveSourceForMonth(month));
}
function archiveObjectRange(item){
 const startRaw=item?.partition_start??item?.range_start??item?.bucket_start;
 const endRaw=item?.partition_end??item?.range_end??item?.bucket_end;
 const startMs=Date.parse(String(startRaw||'')),endMs=Date.parse(String(endRaw||''));
 if(!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs)return null;
 return {startMs,endMs,start:String(startRaw),end:String(endRaw)};
}
function archiveObjectPushCount(item){
 const value=item?.push_count??item?.pushes;
 return Number.isInteger(value)&&value>=0?value:null;
}
function archiveRangesIntersect(aStart,aEnd,bStart,bEnd){
 return Number.isFinite(aStart)&&Number.isFinite(aEnd)&&Number.isFinite(bStart)&&Number.isFinite(bEnd)&&
  aStart<bEnd&&bStart<aEnd;
}
async function archiveSha256Hex(buffer){
 if(!globalThis.crypto?.subtle)throw new Error('瀏覽器不支援歷史檔案完整性驗證');
 const digest=await crypto.subtle.digest('SHA-256',buffer);
 return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
function validateArchiveManifest(manifest){
 if(manifest?.schema_version!==PTT_ARCHIVE_SCHEMA||manifest?.precision!=='minute'||
    manifest?.timezone!=='UTC'||!Array.isArray(manifest?.objects)||!Array.isArray(manifest?.days))
  throw new Error('歷史 PTT manifest 格式不支援');
 const seen=new Set();
 for(const item of manifest.objects){
  const range=archiveObjectRange(item),pushCount=archiveObjectPushCount(item);
  if(!item||typeof item.key!=='string'||!item.key.endsWith('.json')||seen.has(item.key)||
     !/^[0-9a-f]{64}$/.test(String(item.sha256||''))||!range||pushCount===null)
    throw new Error('歷史 PTT manifest 物件索引無效');
  seen.add(item.key);
 }
 return manifest;
}
async function fetchArchiveManifest(source,force=false){
 const cacheKey=source.month+'|'+source.base+'|'+source.manifest;
 if(archiveManifestCache.has(cacheKey)&&!force)return archiveManifestCache.get(cacheKey);
 const url=source.base+source.manifest;
 let response;
 try{
  response=await fetch(url,{mode:'cors',credentials:'omit',cache:'no-cache',headers:{Accept:'application/json'}});
 }catch(error){
  throw archiveUnavailableError('歷史 PTT '+source.month+' manifest 無法讀取：'+url+' · '+String(error?.message||error));
 }
 if(!response.ok)throw archiveUnavailableError('歷史 PTT '+source.month+' manifest HTTP '+response.status+'：'+url);
 const manifest=validateArchiveManifest(await response.json());
 archiveManifestCache.set(cacheKey,manifest);
 return manifest;
}
async function fetchArchiveObject(source,item){
 const url=source.base+'/'+item.key;
 let response;
 try{
  response=await fetch(url,{mode:'cors',credentials:'omit',cache:'no-cache',headers:{Accept:'application/json'}});
 }catch(error){
  throw archiveUnavailableError('歷史 PTT '+source.month+' object 無法讀取：'+url+' · '+String(error?.message||error));
 }
 if(!response.ok)throw archiveUnavailableError('歷史 PTT '+source.month+' object HTTP '+response.status+'：'+url);
 const contentType=String(response.headers.get('content-type')||'').toLowerCase();
 if(!contentType.startsWith('application/json'))throw archiveIntegrityError('歷史 PTT '+source.month+' object Content-Type 不符：'+url);
 const buffer=await response.arrayBuffer();
 const digest=await archiveSha256Hex(buffer);
 if(digest!==String(item.sha256))throw archiveIntegrityError('歷史 PTT '+source.month+' object SHA 不符：'+url);
 let payload;
 try{payload=JSON.parse(new TextDecoder().decode(buffer))}catch{throw archiveIntegrityError('歷史 PTT '+source.month+' object JSON 無效：'+url)}
 const expectedRange=archiveObjectRange(item);
 const payloadRange=archiveObjectRange(payload);
 const expectedPushCount=archiveObjectPushCount(item);
 if(payload?.schema_version!==PTT_ARCHIVE_SCHEMA||!Array.isArray(payload?.pushes)||
    payload.pushes.length!==expectedPushCount)throw archiveIntegrityError('歷史 PTT '+source.month+' object push count 不符：'+url);
 if(!expectedRange||!payloadRange||payloadRange.startMs!==expectedRange.startMs||
    payloadRange.endMs!==expectedRange.endMs)throw archiveIntegrityError('歷史 PTT '+source.month+' object range 不符：'+url);
 return payload.pushes;
}
function taipeiDayStartMs(day){
 const ms=Date.parse(String(day||'')+'T00:00:00+08:00');
 return Number.isFinite(ms)?ms:null;
}
function archiveDayCoverageStatus(manifest,day){
 const row=Array.isArray(manifest?.days)?manifest.days.find(item=>String(item?.day||'')===String(day||'')):null;
 const status=String(row?.coverage_status||'MISSING');
 return ['COMPLETE','PARTIAL','MISSING','UNKNOWN'].includes(status)?status:'UNKNOWN';
}
async function resolveArchiveDaySlice(day,rangeStart,rangeEnd,playbackEnd=rangeEnd){
 const month=String(day||'').slice(0,7);
 const source=archiveSourceForMonth(month);
 if(!source)throw archiveUnavailableError('歷史 PTT 月份來源未設定：'+month);
 let lastError=null;
 for(let attempt=0;attempt<2;attempt++){
  try{
   const manifest=await fetchArchiveManifest(source,attempt===1);
   const coverageStatus=archiveDayCoverageStatus(manifest,day);
   const plan=archiveObjectPlan([{source,manifest}],rangeStart,rangeEnd);
   const rows=[];
   for(const entry of plan){
    const pushes=await fetchArchiveObject(entry.source,entry.item);
    rows.push(...archiveRowsInPlaybackWindow(pushes,rangeStart,playbackEnd));
   }
   return {day,source,coverageStatus,rows:dedupeArchiveRows(rows),
           objectRequests:plan.map(entry=>entry.source.base+'/'+entry.item.key)};
  }catch(error){
   lastError=error;
   if(attempt===0&&error?.archiveIntegrity){
    archiveManifestCache.clear();
    continue;
   }
   break;
  }
 }
 throw lastError||archiveUnavailableError('歷史 PTT '+day+' 無法讀取');
}
function archiveRowsInPlaybackWindow(rows,rangeStart,playbackEnd){
 return (Array.isArray(rows)?rows:[]).filter(row=>{
  const occurred=Date.parse(String(row?.occurred_at||''));
  return Number.isFinite(occurred)&&occurred>=rangeStart&&occurred<playbackEnd;
 });
}
async function resolveCoverageDrivenVodPtt(context){
 const startMs=Date.parse(String(context?.start||'')),endMs=Date.parse(String(context?.end||''));
 if(context?.anchorSource!==PTT_ARCHIVE_ANCHOR||!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs)
  throw new Error('缺少可信的 YouTube actualStartTime / actualEndTime');
 const fetchStartMs=vodPttFetchStartMs(context)??startMs;
 const days=archiveCoverageDays(fetchStartMs,endMs);
 if(!days.length)throw new Error('VOD PTT 無法判定 Asia/Taipei 日期');
 const rows=[],dayResults=[];
 for(const day of days){
  const dayStart=taipeiDayStartMs(day),nextStart=taipeiDayStartMs(nextIsoDay(day));
  if(!Number.isFinite(dayStart)||!Number.isFinite(nextStart))continue;
  const rangeStart=Math.max(fetchStartMs,dayStart);
  const rangeEnd=Math.min(endMs,nextStart);
  if(rangeEnd<=rangeStart)continue;
  let archive=null,archiveError=null,d1=null,d1Error=null;
  try{archive=await resolveArchiveDaySlice(day,rangeStart,rangeEnd,endMs)}
  catch(error){archiveError=error}
  if(!archive||archive.coverageStatus!=='COMPLETE'){
   try{d1=await loadPttDayWindowRows(day,rangeStart,rangeEnd)}
   catch(error){d1Error=error}
  }
  if(archive?.rows?.length)rows.push(...archive.rows);
  if(d1?.rows?.length)rows.push(...d1.rows);
  dayResults.push({day,rangeStart,rangeEnd,archive,archiveError,d1,d1Error});
 }
 const merged=dedupeArchiveRows(rows);
 const allArchiveComplete=dayResults.length>0&&dayResults.every(item=>item.archive?.coverageStatus==='COMPLETE');
 const d1Days=dayResults.filter(item=>item.d1).map(item=>item.day);
 const d1IncompleteDays=dayResults.filter(item=>item.d1?.incomplete).map(item=>item.day);
 const archiveUnavailableDays=dayResults.filter(item=>!item.archive).map(item=>item.day);
 const unresolvedDays=dayResults.filter(item=>!item.archive&&!item.d1).map(item=>item.day);
 const nonCompleteDays=dayResults.filter(item=>item.archive&&item.archive.coverageStatus!=='COMPLETE').map(item=>item.day);
 return {
  rows:merged,days:dayResults.map(item=>item.day),
  allArchiveComplete,authoritativeZero:allArchiveComplete&&merged.length===0,
  d1Days,d1IncompleteDays,archiveUnavailableDays,unresolvedDays,nonCompleteDays
 };
}
function archiveRowIdentity(row){
 const aid=String(row?.aid||'').trim().replace(/^#/,'');
 const rawLine=row?.source_line;
 const line=(rawLine!==null&&rawLine!==undefined&&rawLine!=='')?Number(rawLine):NaN;
 if(aid&&Number.isInteger(line)&&line>=0)return aid+'|source_line:'+line;
 const stable=String(row?.source_record_key||row?.push_id||'');
 if(stable)return stable;
 const occurred=String(row?.occurred_at||''),author=String(row?.author||row?.user||''),body=String(row?.content||row?.text||'');
 return occurred+'|'+author+'|'+body;
}
function dedupeArchiveRows(rows){
 const sorted=rows.map(row=>({row,time:Date.parse(String(row.occurred_at||''))}));
 sorted.sort(({row:a,time:ta},{row:b,time:tb})=>ta-tb||
  String(a.aid||'').trim().replace(/^#/,'').localeCompare(String(b.aid||'').trim().replace(/^#/,''))||
  (Number(a.source_line)||0)-(Number(b.source_line)||0)||
  String(a.push_id||'').localeCompare(String(b.push_id||''))||
  (Number(a.floor)||0)-(Number(b.floor)||0));
 const seen=new Set(),deduped=[];
 for(const {row} of sorted){
  const key=archiveRowIdentity(row);
  if(!key||seen.has(key))continue;
  seen.add(key);deduped.push(row);
 }
 return deduped;
}
function archiveObjectPlan(archives,startMs,endMs){
 const plan=[];
 for(const archive of archives){
  for(const item of archive.manifest.objects){
   const range=archiveObjectRange(item);
   if(!range||!archiveRangesIntersect(range.startMs,range.endMs,startMs,endMs))continue;
   plan.push({source:archive.source,item,range});
  }
 }
 return plan.sort((a,b)=>a.range.startMs-b.range.startMs||
  a.range.endMs-b.range.endMs||String(a.item.key).localeCompare(String(b.item.key)));
}
async function loadCoverageDrivenVodPtt(context,token){
 pttPanel.hidden=false;
 pttTitle.textContent='PTT 歷史專串';
 pttMeta.textContent='VOD PTT · 判定 Archive coverage / D1 中';
 try{
  const result=await resolveCoverageDrivenVodPtt(context);
  if(token!==pttResolveToken)return;
  setVodPttRows(result.rows);
  pttLoaded=true;pttFollowing=true;pttNewest.hidden=true;
  const dayLabel=result.days.length?result.days.join('～'):(context.day||'').replaceAll('-','/');
  const usedD1=result.d1Days.length>0;
  const archiveUnavailable=result.archiveUnavailableDays.length>0;
  const archiveUnavailableAll=result.days.length>0&&result.archiveUnavailableDays.length===result.days.length;
  const incomplete=result.d1IncompleteDays.length>0;
  let sourceLabel='';
  if(result.allArchiveComplete)sourceLabel='歷史封存完整';
  else if(usedD1&&archiveUnavailableAll)sourceLabel='D1 history · ⚠ Archive 尚不可用';
  else if(usedD1&&!archiveUnavailable)sourceLabel='Archive + D1 · ⚠ 尚未完成封存';
  else if(usedD1&&archiveUnavailable)sourceLabel='Archive + D1 · ⚠ Archive 部分尚不可用';
  else if(archiveUnavailable)sourceLabel='⚠ Archive 尚不可用';
  else sourceLabel='⚠ Archive coverage 尚未 COMPLETE';
  if(incomplete)sourceLabel+=' · ⚠ D1 分頁上限，資料可能不完整';
  if(result.unresolvedDays.length)sourceLabel+=' · ⚠ UNKNOWN / UNAVAILABLE';
  pttMeta.textContent=dayLabel+' · '+result.rows.length+' 則 · VOD · 對齊播放時間 · '+sourceLabel;
  if(!result.rows.length){
   let message='';
   if(result.authoritativeZero)message='這段 VOD 時間範圍內沒有 PTT 推文。';
   else if(result.unresolvedDays.length)message='VOD PTT UNKNOWN / UNAVAILABLE：Archive 與 D1 都無法確認完整資料。';
   else if(incomplete)message='目前沒有取得可顯示推文；D1 分頁達安全上限，資料可能不完整。';
   else message='目前沒有取得可顯示推文；Archive 尚未 COMPLETE，不能宣稱這段真正沒有推文。';
   pttFeed.replaceChildren(node('div',message,'ptt-empty'));
  }
  startVodPttTimeline();
 }catch(error){
  if(token!==pttResolveToken)return;
  const detail=String(error?.message||error);
  pttMeta.textContent='VOD PTT · UNKNOWN / UNAVAILABLE';
  pttFeed.replaceChildren(node('div','VOD PTT UNKNOWN / UNAVAILABLE：'+detail,'ptt-empty'));
 }
}
async function resolveViewingSessionPtt(){
 clearInterval(pttVodPollTimer);pttVodPollTimer=null;
 if(!viewingTimelineActive())return false;
 const token=++pttResolveToken;
 resetPttFeed();pttPanel.hidden=false;pttTitle.textContent='PTT 專串';
 const startMs=viewingSession.absolute_start_ms;
 const endMs=startMs+viewingSession.master_end_ms;
 const start=new Date(startMs).toISOString(),end=new Date(endMs).toISOString();
 pttContext={mode:'vod',videoId:'',start,end,scheduledStart:'',
             day:taipeiDayForDate(start),anchorSource:PTT_ARCHIVE_ANCHOR};
 updateUrl();
 applyNonZhTwDefaultPanel();
 await loadCoverageDrivenVodPtt(pttContext,token);
 return true;
}
async function resolveStaticVodMetadata(videoId){
 const id=String(videoId||'');
 if(!/^[A-Za-z0-9_-]{11}$/.test(id))return null;
 const ytBase=String(window.HOLOVIEWER_CONFIG?.youtubeStaticBase||'').replace(/\/$/,'');
 if(!ytBase||!/^https:\/\//.test(ytBase))return null;
 try{
  if(!staticVodMetaIndexPromise){
   staticVodMetaIndexPromise=fetch(ytBase+'/youtube/v1/manifest.json',{mode:'cors',credentials:'omit',headers:{Accept:'application/json'}})
    .then(r=>r.ok?r.json():null).catch(()=>null);
  }
  const manifest=await staticVodMetaIndexPromise;
  const months=Array.isArray(manifest?.months)?manifest.months.slice():[];
  months.sort((a,b)=>String(b?.month||'').localeCompare(String(a?.month||'')));
  const subBase=String(window.HOLOVIEWER_CONFIG?.vodSubtitleStaticBase||'').replace(/\/$/,'');
  let hintMonth='';
  if(subBase&&/^https:\/\//.test(subBase)){
   try{
    const idxRes=await fetch(subBase+'/data/subtitles/index.json',{mode:'cors',credentials:'omit',headers:{Accept:'application/json'}});
    if(idxRes.ok){
     const idx=await idxRes.json();
     const found=(Array.isArray(idx?.videos)?idx.videos:[]).find(v=>String(v?.video_id||'')===id);
     const staged=String(found?.staged_at||'');
     if(/^\d{4}-\d{2}/.test(staged))hintMonth=staged.slice(0,7);
    }
   }catch{}
  }
  const ordered=hintMonth
   ?[...months.filter(m=>String(m?.month||'')===hintMonth),...months.filter(m=>String(m?.month||'')!==hintMonth)]
   :months;
  const bounded=ordered.slice(0,14);
  for(const entry of bounded){
   const path=String(entry?.path||'').replace(/^\/+/,'');
   if(!path.startsWith('youtube/v1/'))continue;
   try{
    const res=await fetch(ytBase+'/'+path,{mode:'cors',credentials:'omit',headers:{Accept:'application/json'}});
    if(!res.ok)continue;
    const payload=await res.json();
    const row=(Array.isArray(payload?.videos)?payload.videos:[]).find(v=>String(v?.video_id||'')===id);
    if(row){
     const startMs=Date.parse(String(row.actual_start||'')),endMs=Date.parse(String(row.actual_end||''));
     if(Number.isFinite(startMs)&&Number.isFinite(endMs)&&endMs>startMs){
      return {...row,lifecycle_state:'ended',state:'ended'};
     }
    }
   }catch{}
  }
 }catch{}
 return null;
}
async function resolvePrimaryPtt(){
 if(viewingTimelineActive()){await resolveViewingSessionPtt();return}
 clearInterval(pttVodPollTimer);pttVodPollTimer=null;
 const stream=streams[primaryIndex];
 if(!stream){showPttUnavailable('沒有可判定的影片。');return}
 const token=++pttResolveToken;
 const id=stream.videoId;
 resetPttFeed();
 pttPanel.hidden=false;
 pttTitle.textContent='PTT 專串';
 void loadViewerVodSubtitle(id);

 const suppliedWindow=archiveWindows.get(id);
 if(suppliedWindow){
  pttContext={mode:'vod',videoId:id,start:suppliedWindow.start,end:suppliedWindow.end,
              scheduledStart:suppliedWindow.scheduledStart||'',
              day:taipeiDayForDate(suppliedWindow.start),anchorSource:suppliedWindow.anchorSource};
  updateUrl();
  applyNonZhTwDefaultPanel();
  await loadCoverageDrivenVodPtt(pttContext,token);
  return;
 }

 pttMeta.textContent='判定影片狀態中';
 try{
  let row=null;
  const ytStaticBase=String(window.HOLOVIEWER_CONFIG?.youtubeStaticBase||'').replace(/\/$/,'');
  if(requestedDay&&requestedDay<taipeiDay()&&ytStaticBase&&window.HoloViewerVideoMetadata?.historicalStaticRow){
   row=await window.HoloViewerVideoMetadata.historicalStaticRow(id,requestedDay,ytStaticBase);
  }
  if(!row&&archiveVodEntry){
   row=await resolveStaticVodMetadata(id);
  }
  if(!row){
   const catRow=catalogRows.find(item=>String(item?.video_id||'')===id);
   const hintStart=catRow?.actual_start||catRow?.start_at||catRow?.published_at||'';
   const hintDay=requestedDay||(hintStart?taipeiDayForDate(hintStart):'');
   row=await videoMetadata(id,{pttDay:hintDay});
   if(token!==pttResolveToken)return;
   const rowState=String(row?.lifecycle_state||row?.state||'').toLowerCase();
   const hasVerifiedVod=rowState==='ended'&&Boolean(verifiedEndedVodWindow(row));
   if(!['live','upcoming','waiting'].includes(rowState)&&!hasVerifiedVod&&ytStaticBase&&window.HoloViewerVideoMetadata?.historicalStaticRow){
    const staticRow=await window.HoloViewerVideoMetadata.historicalStaticRow(id,hintDay,ytStaticBase);
    if(staticRow)row=staticRow;
   }
  }
  if(token!==pttResolveToken)return;
  const lifecycle=String(row?.lifecycle_state||row?.state||'').toLowerCase();
  if(lifecycle==='live'||(!archiveVodEntry&&['upcoming','waiting'].includes(lifecycle))){
   vodMemberChats?.clear?.();
   pttContext={mode:'live',videoId:id,start:'',end:'',day:taipeiDay()};
   updateUrl();
   applyNonZhTwDefaultPanel();
   await loadLivePtt();
   return;
  }
  if(['upcoming','waiting'].includes(lifecycle)){
   pttContext={mode:'unavailable',videoId:id,start:'',end:'',day:''};
   updateUrl();
   applyNonZhTwDefaultPanel();
   showPttUnavailable('這支影片尚未開始，沒有可連接的 PTT 時間軸。','尚未開始');
   return;
  }
  if(lifecycle==='ended'){
   void loadViewerVodSubtitle(id);
   const vodWindow=verifiedEndedVodWindow(row);
   if(vodWindow){
    const cached={videoId:id,start:vodWindow.start,end:vodWindow.end,
                  anchorSource:vodWindow.anchorSource,scheduledStart:vodWindow.scheduledStart||''};
    archiveWindows.set(id,cached);
    pttContext={mode:'vod',videoId:id,start:cached.start,end:cached.end,
                scheduledStart:cached.scheduledStart,day:vodWindow.day,anchorSource:cached.anchorSource};
    updateUrl();
    applyNonZhTwDefaultPanel();
    await loadCoverageDrivenVodPtt(pttContext,token);
    return;
   }
   pttContext={mode:'unavailable',videoId:id,start:'',end:'',day:''};
   updateUrl();
   applyNonZhTwDefaultPanel();
   showPttUnavailable('這支已結束影片缺少可信的 actualStartTime / actualEndTime，因此不會猜測 PTT 時間軸。','VOD 時間窗不足');
   return;
  }
  pttContext={mode:'unavailable',videoId:id,start:'',end:'',day:''};
  updateUrl();
  applyNonZhTwDefaultPanel();
  showPttUnavailable('目前無法判定這支影片的直播狀態，因此不會連接可能錯誤的 PTT。','狀態無法判定');
 }catch{
  if(token!==pttResolveToken)return;
  const todayRow=catalogRows.find(row=>String(row?.video_id||'')===id);
  const todayState=String(todayRow?.lifecycle_state||todayRow?.state||'').toLowerCase();
  if(todayState==='live'||(!archiveVodEntry&&['upcoming','waiting'].includes(todayState))){
   vodMemberChats?.clear?.();
   pttContext={mode:'live',videoId:id,start:'',end:'',day:taipeiDay()};
   updateUrl();
   applyNonZhTwDefaultPanel();
   await loadLivePtt();
   return;
  }
  const vodWindow=verifiedEndedVodWindow(todayRow);
  if(vodWindow){
   void loadViewerVodSubtitle(id);
   pttContext={mode:'vod',videoId:id,start:vodWindow.start,end:vodWindow.end,
               scheduledStart:vodWindow.scheduledStart||'',
               day:vodWindow.day,anchorSource:vodWindow.anchorSource};
   updateUrl();
   applyNonZhTwDefaultPanel();
   await loadCoverageDrivenVodPtt(pttContext,token);
   return;
  }
  pttContext={mode:'unavailable',videoId:id,start:'',end:'',day:''};
  updateUrl();
  applyNonZhTwDefaultPanel();
  showPttUnavailable('暫時無法取得這支影片的可信 lifecycle / actual time，因此不會誤接其他日期的 PTT。','無法判定');
 }
}
async function loadPtt(){
 if(pttContext.mode==='live')await loadLivePtt();
}

function upcomingCarouselIndexes(){
 if(watchMode!=='multi'||streams.length<2||currentLayoutPreset()==='equal')return [];
 if(mobileViewerMedia.matches){
  const secondaryIndexes=mobileSecondaryIndexes();
  if(secondaryIndexes.length<2)return [];
  const offset=((secondaryOffset%secondaryIndexes.length)+secondaryIndexes.length)%secondaryIndexes.length;
  const nextIndex=secondaryIndexes[(offset+1)%secondaryIndexes.length];
  return focusConcealsIndex(nextIndex)?[nextIndex]:[];
 }
 if(currentLayoutPreset()==='primary'){
  const nextPrimary=(primaryIndex+1)%streams.length;
  const nextSecondaryPool=playerCards.map((card,index)=>card&&viewingPovVisible(index)&&index!==nextPrimary?index:-1).filter(index=>index>=0);
  const nextVisible=[nextPrimary,...nextSecondaryPool.slice(0,Math.min(FOCUS_VISIBLE_SLOTS-1,nextSecondaryPool.length))];
  return nextVisible.filter(index=>focusConcealsIndex(index));
 }
 const secondaryIndexes=mobileSecondaryIndexes();
 const secondaryCount=secondaryIndexes.length;
 if(!secondaryCount)return [];
 const step=Math.min(FOCUS_VISIBLE_SLOTS-1,secondaryCount);
 const nextOffset=(secondaryOffset+step)%secondaryCount;
 const upcoming=[];
 for(let slot=0;slot<step;slot++){
  const idx=secondaryIndexes[(nextOffset+slot)%secondaryCount];
  if(focusConcealsIndex(idx))upcoming.push(idx);
 }
 return upcoming;
}
function prewarmUpcomingCarouselPlayers(){
 carouselPrewarmTimer=null;
 if(document.hidden||!window.YT?.Player||!viewerReadyForPlayers)return;
 const upcoming=upcomingCarouselIndexes();
 prewarmedIndexes.clear();
 upcoming.forEach(index=>prewarmedIndexes.add(index));
 for(const index of upcoming){
  if(!streams[index])continue;
  if(players[index]){
   // Resume already-mounted concealed player muted 5s ahead so YouTube's play/pause
   // overlay fades out off-screen before the carousel rotates it into view.
   if(multiPlaybackIntent!==false&&focusResumePlayers.has(players[index])){
    try{
     const p=players[index];
     if(typeof p.isMuted!=='function'||!p.isMuted())p.mute();
     const st=readViewerPlayerState(p);
     if(st!==YT.PlayerState.PLAYING&&st!==YT.PlayerState.BUFFERING){
      syncExpected.set(p,{state:YT.PlayerState.PLAYING,until:Date.now()+1200});
      p.playVideo();
     }
     focusResumePlayers.delete(p);
    }catch{}
   }
   continue;
  }
  const opts=desiredMountOptions(index);
  mountPlayerAt(index,opts.autoplay,opts.seekSeconds);
 }
 if(streams.length>CAROUSEL_WARM_POOL_THRESHOLD){
  playerCards.forEach((_,index)=>{
   if(players[index]&&shouldEvictConcealedIndex(index))destroyPlayerAt(index);
  });
 }
}
function scheduleCarouselPrewarm(ms){
 clearTimeout(carouselPrewarmTimer);
 carouselPrewarmTimer=null;
 if(watchMode!=='multi'||streams.length<2||currentLayoutPreset()==='equal')return;
 const delay=Math.max(1000,ms-CAROUSEL_PREWARM_LEAD_MS);
 carouselPrewarmTimer=setTimeout(prewarmUpcomingCarouselPlayers,delay);
}
function startCarousel(){
 clearInterval(carouselTimer);
 carouselTimer=null;
 clearTimeout(carouselPrewarmTimer);
 carouselPrewarmTimer=null;
 prewarmedIndexes.clear();
 if(watchMode!=='multi'||streams.length<2)return;
 const ms=Math.max(30,Math.min(60,Number(carouselInterval.value)||30))*1000;
 if(mobileViewerMedia.matches){
  if(currentLayoutPreset()==='equal')return;
  carouselTimer=setInterval(()=>{
   if(document.hidden)return;
   cycleMobileSecondary(1);
   prewarmedIndexes.clear();
   scheduleCarouselPrewarm(ms);
  },ms);
  scheduleCarouselPrewarm(ms);
  return;
 }
 if(currentLayoutPreset()==='equal')return;
 if(currentLayoutPreset()==='primary'){
  carouselTimer=setInterval(()=>{
   if(document.hidden)return;
   setPrimary((primaryIndex+1)%streams.length);
   prewarmedIndexes.clear();
   scheduleCarouselPrewarm(ms);
  },ms);
 }else{
  carouselTimer=setInterval(()=>{
   if(document.hidden)return;
   const secondaryCount=Math.max(0,streams.length-1);
   if(!secondaryCount)return;
   secondaryOffset=(secondaryOffset+Math.min(FOCUS_VISIBLE_SLOTS-1,secondaryCount))%secondaryCount;
   refreshControlState();
   prewarmedIndexes.clear();
   scheduleCarouselPrewarm(ms);
  },ms);
 }
 scheduleCarouselPrewarm(ms);
}
function viewerPrimaryVideoId(){
 return String(streams[primaryIndex]?.videoId||'');
}
async function loadViewerVodSubtitle(videoId){
 void vodMemberChats?.load?.(videoId);
 if(!/^[A-Za-z0-9_-]{11}$/.test(videoId)||!window.HoloViewerVodSubtitles)return null;
 if(viewerVodSubtitleCache.has(videoId)){
  viewerVodSubtitle=viewerVodSubtitleCache.get(videoId);
  refreshMobileSubtitleAvailability();
  return viewerVodSubtitle;
 }
 try{
  const base=String(window.HOLOVIEWER_CONFIG?.vodSubtitleStaticBase||'');
  const loaded=await HoloViewerVodSubtitles.load(videoId,{baseUrl:base});
  if(loaded){viewerVodSubtitleCache.set(videoId,loaded);viewerVodSubtitle=loaded;clearViewerLocalSubtitleOverlays()}
  else if(viewerVodSubtitle?.videoId===videoId)viewerVodSubtitle=null;
  refreshMobileSubtitleAvailability();
  return loaded;
 }catch{
  if(viewerVodSubtitle?.videoId===videoId)viewerVodSubtitle=null;
  refreshMobileSubtitleAvailability();
  return null;
 }
}
function viewerPrimaryCurrentSeconds(){
 try{
  const value=players[primaryIndex]?.getCurrentTime?.();
  return Number.isFinite(value)?value:null;
 }catch{return null}
}
function viewerLocalSubtitleCue(slot,current,{lengthAwareHold=false}={}){
 if(!slot||!window.HoloViewerLocalSubtitles)return null;
 return HoloViewerLocalSubtitles.cueAt(
  slot.cues,
  current,
  {lengthAwareHold}
 );
}
function viewerLocalSubtitleOverlay(){
 return playerCards[primaryIndex]?.querySelector('.viewer-local-subtitle-overlay')||null;
}
function mobileSubtitleSelection(videoId){
 if(viewerLocalSubtitleMode==='A-B'){
  const a=viewerLocalSubtitleSlots.A,b=viewerLocalSubtitleSlots.B;
  if(!a||!b||a.videoId!==videoId||b.videoId!==videoId)return null;
  return {mode:'A-B',a,b};
 }
 const slot=viewerLocalSubtitleMode==='holodocchi'?viewerVodSubtitle:viewerLocalSubtitleSlots[viewerLocalSubtitleMode];
 if(!slot||slot.videoId!==videoId)return null;
 return {mode:'single',slot};
}
function setMobileSubtitleOpen(open,{persist=true}={}){
 mobileSubtitleOpen=Boolean(open);
 if(mobileSubtitleSwitch)mobileSubtitleSwitch.checked=mobileSubtitleOpen;
 refreshMobileSubtitleAvailability();
 if(persist){try{localStorage.setItem('holoviewer-mobile-subtitle-open',mobileSubtitleOpen?'1':'0')}catch{}}
}
function subtitleReportHref(videoId){
 const q=new URLSearchParams({from:'/viewer/',topic:'subtitle'});
 if(/^[A-Za-z0-9_-]{11}$/.test(String(videoId||'')))q.set('v',String(videoId));
 return '/discuss/?'+q.toString();
}
function refreshMobileSubtitleAvailability(){
 const videoId=viewerPrimaryVideoId();
 const selection=mobileSubtitleSelection(videoId);
 const isBuiltInAi=viewerLocalSubtitleMode==='holodocchi'&&Boolean(viewerVodSubtitle&&viewerVodSubtitle.videoId===videoId);
 const isAudioAsr=Boolean(isBuiltInAi&&viewerVodSubtitle&&viewerVodSubtitle.isAudioAsr);
 const asrLabel=isAudioAsr?(viewerVodSubtitle.speakerCount>=2?'🎙️ ASR 聽音精譯・多色語者':'🎙️ ASR 聽音精譯'):'';
 if(viewerSubtitleAiMetaNote){
  viewerSubtitleAiMetaNote.hidden=!isBuiltInAi;
  const firstTxt=viewerSubtitleAiMetaNote.firstChild;
  if(firstTxt&&firstTxt.nodeType===Node.TEXT_NODE){
   firstTxt.nodeValue=isAudioAsr?`${asrLabel}（AI 翻譯，可能有誤）。`:'內建字幕為 AI 翻譯，可能有誤。';
  }
 }
 if(!isBuiltInAi)subtitleReportController?.closeReportBox?.();
 if(viewerLocalSubtitlePanel){
  const hasSub=Boolean(selection);
  viewerLocalSubtitlePanel.hidden=!hasSub;
  if(!hasSub)viewerLocalSubtitlePanel.open=false;
 }
 if(!mobileSubtitlePanel)return;
 const available=Boolean(mobilePortraitMedia.matches&&selection);
 if(mobileSubtitleControl)mobileSubtitleControl.hidden=!available;
 mobileSubtitlePanel.hidden=!(available&&mobileSubtitleOpen);
 if(mobileSubtitleAiBar){
  const isAi=Boolean(available&&mobileSubtitleOpen&&isBuiltInAi);
  mobileSubtitleAiBar.hidden=!isAi;
  const span=mobileSubtitleAiBar.querySelector('span');
  if(span){
   span.textContent=isAudioAsr?`${asrLabel}・AI 翻譯`:'AI 翻譯，可能有誤';
  }
 }
 if(!available&&mobileSubtitleText)mobileSubtitleText.textContent='';
 if(!selection&&transcriptMode)setTranscriptMode(false);
 else if(transcriptMode&&transcriptVideoId!==videoId)renderTranscriptRows();
}

let transcriptMode=false;
let transcriptVideoId='';
let transcriptSearchQuery='';
let transcriptAutoFollow=true;
let transcriptActiveIndex=-1;
let transcriptRenderedCues=[];
let transcriptRowNodes=[];
let transcriptAliasGroups=[];
let transcriptAliasesLoaded=false;

const EXTRA_TRANSCRIPT_ALIASES=[
 ['百鬼あやめ','百鬼','百鬼綾目','百鬼绫目','綾目','绫目','大小姐','阿鬼','阿雅咩','阿亞咩','阿亞美','阿亚美','あやめ','ayame','ojou','お嬢'],
 ['猫又おかゆ','貓又小粥','小粥','貓又','おかゆ','okayu','阿粥'],
 ['戌神ころね','戌神沁音','沁音','狗狗','ころね','korone'],
 ['大空スバル','大空昴','大空','昴','486','鴨子','鴨鴨','スバル','subaru'],
 ['兎田ぺこら','兔田佩克拉','佩克拉','兔田','兔子','ぺこら','pekora'],
 ['白上フブキ','白上吹雪','吹雪','白上','好狐','狐狸','フブキ','fubuki'],
 ['大神ミオ','大神澪','大神','澪','mio','ミオ','澪媽'],
 ['水宮枢','水宮樞','水宮','枢','樞','すう','su']
];

function deriveMemberNameParts(aliasList){
 const out=new Set(aliasList);
 for(const val of aliasList){
  // 3-char CJK full name (e.g. 大空昴, 大神澪, 夏色祭, 櫻巫女) -> 2-char surname (and 2-char given for 1+2 like 櫻巫女)
  if(/^[\u4e00-\u9fff]{3}$/.test(val)){
   out.add(val.slice(0,2));
   if(/^[櫻桜湊星兔兎]/.test(val))out.add(val.slice(1,3));
  }
  // 4-char CJK full name (e.g. 百鬼綾目, 星街彗星, 白上吹雪, 角卷綿芽) -> 2-char surname + 2-char given name
  if(/^[\u4e00-\u9fff]{4}$/.test(val)){
   out.add(val.slice(0,2));
   out.add(val.slice(2,4));
  }
  // 5-char CJK full name (e.g. 兔田佩克拉, 白銀諾艾爾, 獅白牡丹...) -> 2-char surname + 3-char given name
  if(/^[\u4e00-\u9fff]{5}$/.test(val)){
   out.add(val.slice(0,2));
   out.add(val.slice(2,5));
  }
  // Kanji + Kana Japanese full name (e.g. 百鬼あやめ, 大空スバル, 猫又おかゆ, 大神ミオ) -> both parts
  const jk=/^([\u4e00-\u9fff]{1,3})([\u3040-\u30ffー]{2,})$/.exec(val);
  if(jk){
   if(jk[1].length>=2)out.add(jk[1]);
   out.add(jk[2]);
  }
  // Two-word Latin name (e.g. "nakiri ayame") -> both parts if >= 3 chars
  if(/^[a-z]+\s+[a-z]+$/.test(val)){
   const [p1,p2]=val.split(/\s+/);
   if(p1.length>=3)out.add(p1);
   if(p2.length>=3)out.add(p2);
  }
 }
 return [...out];
}

function normTranscriptText(s){
 return String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
}

function ensureTranscriptAliasesLoaded(){
 if(transcriptAliasesLoaded)return;
 transcriptAliasesLoaded=true;
 const seeded=EXTRA_TRANSCRIPT_ALIASES.map(g=>g.map(normTranscriptText).filter(Boolean));
 transcriptAliasGroups=seeded;
 Promise.allSettled([
  fetch('/data/search/member-aliases.v1.json').then(r=>r.ok?r.json():null),
  fetch('/assets/search/history-content-aliases.v1.json').then(r=>r.ok?r.json():null)
 ]).then(([memRes,contentRes])=>{
  const merged=[...seeded];
  const memData=memRes.status==='fulfilled'?memRes.value:null;
  for(const m of Array.isArray(memData?.members)?memData.members:[]){
   const vals=deriveMemberNameParts([
    m.canonical_name,
    ...(Array.isArray(m.aliases)?m.aliases.filter(a=>a&&a.enabled!==false).map(a=>a.value):[])
   ].map(normTranscriptText).filter(v=>v.length>=2));
   if(vals.length>1)merged.push(vals);
  }
  const contentData=contentRes.status==='fulfilled'?contentRes.value:null;
  for(const g of Array.isArray(contentData?.groups)?contentData.groups:[]){
   const vals=(Array.isArray(g)?g:[]).map(normTranscriptText).filter(Boolean);
   if(vals.length>1)merged.push([...new Set(vals)]);
  }
  transcriptAliasGroups=merged;
  if(transcriptMode&&transcriptSearchQuery.trim())renderTranscriptRows();
 }).catch(()=>{});
}

function expandTranscriptTokenGroups(query){
 const rawTokens=normTranscriptText(query).split(/\s+/).filter(Boolean);
 if(!rawTokens.length)return [];
 const stripSuffix=t=>t.replace(/(?:醬|酱|桑|前輩|前辈|先輩|ちゃん|さん|っち|たん|老師|老师)$/,'');
 return rawTokens.map(tok=>{
  const base=stripSuffix(tok)||tok;
  const set=new Set([tok,base]);
  for(const grp of transcriptAliasGroups){
   if(grp.includes(tok)||grp.includes(base))grp.forEach(a=>set.add(a));
  }
  return [...set].sort((a,b)=>b.length-a.length);
 });
}

function makeBigrams(text){
 const clean=normTranscriptText(text).replace(/\s+/g,'');
 if(clean.length<2)return clean?[clean]:[];
 const out=new Set();
 for(let i=0;i<clean.length-1;i++)out.add(clean.slice(i,i+2));
 return [...out];
}

const transcriptTextCache=new WeakMap();
function transcriptCueText(cue){
 const raw=cue.translation||'';
 const cached=transcriptTextCache.get(cue);
 if(cached&&cached.raw===raw)return cached.text;
 const text=normTranscriptText(raw);
 transcriptTextCache.set(cue,{raw,text});
 return text;
}

function filterTranscriptCues(cues,query){
 const tokenGroups=expandTranscriptTokenGroups(query);
 if(!tokenGroups.length)return {items:cues,fuzzy:false,highlightTerms:[]};
 const highlightTerms=[...new Set(tokenGroups.flat())].filter(t=>t.length>=1);

 // 1. Multi-token + alias match on same cue OR adjacent window (+/- 1 cue for split sentences)
 const exactHits=[];
 for(let i=0;i<cues.length;i++){
  const selfText=transcriptCueText(cues[i]);
  if(!selfText)continue;
  const selfAll=tokenGroups.every(aliases=>aliases.some(a=>selfText.includes(a)));
  if(selfAll){
   exactHits.push(cues[i]);
   continue;
  }
  if(tokenGroups.length>1){
   const selfAny=tokenGroups.some(aliases=>aliases.some(a=>selfText.includes(a)));
   if(selfAny){
    const winText=normTranscriptText(
     `${cues[i-1]?.translation||''} ${cues[i].translation||''} ${cues[i+1]?.translation||''}`
    );
    if(tokenGroups.every(aliases=>aliases.some(a=>winText.includes(a)))){
     exactHits.push(cues[i]);
    }
   }
  }
 }
 if(exactHits.length){
  return {items:exactHits,fuzzy:false,highlightTerms};
 }

 // 2. Fuzzy bigram fallback when memory is approximate / wording differs slightly
 const queryBigrams=new Set();
 for(const aliases of tokenGroups){
  for(const a of aliases.slice(0,4)){
   for(const bg of makeBigrams(a))queryBigrams.add(bg);
  }
 }
 const bgList=[...queryBigrams];
 if(!bgList.length)return {items:[],fuzzy:true,highlightTerms};
 const fuzzyHits=[];
 for(let i=0;i<cues.length;i++){
  const text=transcriptCueText(cues[i]);
  if(!text)continue;
  let hits=0;
  for(const bg of bgList){
   if(text.includes(bg))hits+=1;
  }
  if(hits>0)fuzzyHits.push({cue:cues[i],score:hits,idx:i});
 }
 fuzzyHits.sort((a,b)=>b.score-a.score||a.idx-b.idx);
 return {items:fuzzyHits.slice(0,25).map(h=>h.cue),fuzzy:true,highlightTerms:bgList};
}

function appendHighlightedText(container,text,terms){
 const raw=String(text||'');
 if(!terms||!terms.length){
  container.textContent=raw;
  return;
 }
 const lower=raw.normalize('NFKC').toLowerCase();
 const spans=[];
 for(const term of terms){
  let pos=0;
  while(pos<lower.length){
   const idx=lower.indexOf(term,pos);
   if(idx<0)break;
   const end=idx+term.length;
   if(!spans.some(s=>idx<s[1]&&end>s[0]))spans.push([idx,end]);
   pos=end;
  }
  if(spans.length>=6)break;
 }
 if(!spans.length){
  container.textContent=raw;
  return;
 }
 spans.sort((a,b)=>a[0]-b[0]);
 let cursor=0;
 for(const [start,end] of spans){
  if(start>cursor)container.append(document.createTextNode(raw.slice(cursor,start)));
  const mark=document.createElement('mark');
  mark.className='vod-transcript-mark';
  mark.textContent=raw.slice(start,end);
  container.append(mark);
  cursor=end;
 }
 if(cursor<raw.length)container.append(document.createTextNode(raw.slice(cursor)));
}

function formatTranscriptTime(sec){
 const total=Math.max(0,Math.floor(Number(sec)||0));
 const h=Math.floor(total/3600);
 const m=Math.floor((total%3600)/60);
 const s=total%60;
 const mm=String(m).padStart(2,'0');
 const ss=String(s).padStart(2,'0');
 return h>0?`${h}:${mm}:${ss}`:`${mm}:${ss}`;
}

function activeTranscriptSource(){
 const videoId=viewerPrimaryVideoId();
 const slot=viewerLocalSubtitleMode==='holodocchi'?viewerVodSubtitle:viewerLocalSubtitleSlots[viewerLocalSubtitleMode];
 if(!slot||slot.videoId!==videoId||!Array.isArray(slot.cues)||!slot.cues.length)return null;
 return {videoId,cues:slot.cues};
}

function renderTranscriptRows(){
 if(!vodTranscriptList)return;
 ensureTranscriptAliasesLoaded();
 const src=activeTranscriptSource();
 vodTranscriptList.replaceChildren();
 transcriptRowNodes=[];
 transcriptRenderedCues=[];
 transcriptActiveIndex=-1;
 if(!src){
  transcriptVideoId='';
  if(vodTranscriptCount)vodTranscriptCount.textContent='';
  vodTranscriptList.append(node('div','目前沒有可用的逐字稿。','vod-transcript-empty'));
  return;
 }
 transcriptVideoId=src.videoId;
 const q=transcriptSearchQuery.trim();
 const matched=q?filterTranscriptCues(src.cues,q):{items:src.cues,fuzzy:false,highlightTerms:[]};
 const filtered=matched.items;
 const highlightTerms=matched.highlightTerms.filter(t=>t.length>=1).sort((a,b)=>b.length-a.length);
 if(vodTranscriptCount){
  vodTranscriptCount.textContent=q
   ?(matched.fuzzy?`相近 ${filtered.length} 句`:`${filtered.length} / ${src.cues.length}`)
   :`${src.cues.length} 句`;
 }
 if(!filtered.length){
  vodTranscriptList.append(node('div',`找不到與「${q}」相關的台詞，可試試較短的關鍵字或暱稱。`,'vod-transcript-empty'));
  return;
 }
 const frag=document.createDocumentFragment();
 filtered.forEach((cue,idx)=>{
  const row=document.createElement('div');
  row.className='vod-transcript-row';
  row.setAttribute('role','listitem');
  const sec=Math.max(0,Math.floor(Number(cue.start)||0));
  const timeEl=node('span',formatTranscriptTime(sec),'vod-transcript-time');
  const textEl=node('span','','vod-transcript-text');
  appendHighlightedText(textEl,String(cue.translation||''),highlightTerms);
  row.addEventListener('click',()=>{
   const p=players[primaryIndex]||players[0]||null;
   try{
    p?.seekTo?.(sec,true);
    p?.playVideo?.();
   }catch{}
   highlightTranscriptIndex(idx,false);
  });
  row.append(timeEl,textEl);
  frag.append(row);
  transcriptRowNodes.push(row);
  transcriptRenderedCues.push(cue);
 });
 vodTranscriptList.append(frag);
 syncTranscriptActiveLine(viewerPrimaryCurrentSeconds(),true);
}

function highlightTranscriptIndex(nextIdx,scrollToCenter){
 if(nextIdx===transcriptActiveIndex&&!scrollToCenter)return;
 if(transcriptActiveIndex>=0&&transcriptRowNodes[transcriptActiveIndex]){
  transcriptRowNodes[transcriptActiveIndex].classList.remove('is-active');
 }
 transcriptActiveIndex=nextIdx;
 const row=nextIdx>=0?transcriptRowNodes[nextIdx]:null;
 if(row){
  row.classList.add('is-active');
  if(scrollToCenter&&vodTranscriptList){
   const targetTop=Math.max(0,row.offsetTop-(vodTranscriptList.clientHeight/2)+(row.clientHeight/2));
   vodTranscriptList.scrollTo({top:targetTop,behavior:'smooth'});
  }
 }
}

function findCueIndexAt(cues,currentSeconds){
 if(!cues.length||!Number.isFinite(currentSeconds))return -1;
 let lo=0,hi=cues.length-1,ans=-1;
 while(lo<=hi){
  const mid=(lo+hi)>>1;
  if(Number(cues[mid].start)<=currentSeconds){
   ans=mid;lo=mid+1;
  }else{
   hi=mid-1;
  }
 }
 if(ans>=0&&currentSeconds<=Number(cues[ans].end)+2)return ans;
 return ans;
}

function syncTranscriptActiveLine(currentSeconds,forceScroll=false){
 if(!transcriptMode||!transcriptRenderedCues.length)return;
 const nextIdx=findCueIndexAt(transcriptRenderedCues,currentSeconds);
 if(!forceScroll&&nextIdx===transcriptActiveIndex)return;
 const shouldScroll=Boolean((forceScroll||(transcriptAutoFollow&&!transcriptSearchQuery))&&nextIdx>=0);
 highlightTranscriptIndex(nextIdx,shouldScroll);
}

function setTranscriptMode(open){
 const next=Boolean(open&&activeTranscriptSource());
 transcriptMode=next;
 if(pttPanel)pttPanel.classList.toggle('transcript-mode',next);
 if(vodTranscriptPane)vodTranscriptPane.hidden=!next;
 if(next){
  if(pttPanel)pttPanel.hidden=false;
  if(vodTranscriptBack){
   const activeTabBtn=document.querySelector('#discussionTabs [aria-selected="true"], #discussionTabs .active');
   const tabName=activeTabBtn?String(activeTabBtn.textContent||'').replace(/\s*\(\d+\)\s*$/,'').trim():'';
   vodTranscriptBack.textContent=tabName?`返回 ${tabName}`:'返回側欄';
  }
  transcriptAutoFollow=true;
  if(vodTranscriptFollow)vodTranscriptFollow.hidden=true;
  renderTranscriptRows();
 }else if(vodTranscriptFollow){
  vodTranscriptFollow.hidden=true;
 }
}

mobileSubtitleTranscriptBtn?.addEventListener('click',()=>setTranscriptMode(true));
vodTranscriptBack?.addEventListener('click',()=>setTranscriptMode(false));
vodTranscriptSearch?.addEventListener('input',()=>{
 transcriptSearchQuery=String(vodTranscriptSearch.value||'');
 renderTranscriptRows();
});
vodTranscriptFollow?.addEventListener('click',()=>{
 transcriptAutoFollow=true;
 vodTranscriptFollow.hidden=true;
 syncTranscriptActiveLine(viewerPrimaryCurrentSeconds(),true);
});
if(vodTranscriptList){
 const pauseFollow=()=>{
  if(!transcriptMode||!transcriptAutoFollow||transcriptSearchQuery)return;
  transcriptAutoFollow=false;
  if(vodTranscriptFollow)vodTranscriptFollow.hidden=false;
 };
 vodTranscriptList.addEventListener('wheel',pauseFollow,{passive:true});
 vodTranscriptList.addEventListener('touchstart',pauseFollow,{passive:true});
 vodTranscriptList.addEventListener('pointerdown',pauseFollow,{passive:true});
}
function updateSubtitleLine(el,text,cue){
 if(el.textContent!==text)el.textContent=text;
 const color=viewerSubtitleColorForCue(cue);
 if(el.style.getPropertyValue('--subtitle-stroke-color')!==color)el.style.setProperty('--subtitle-stroke-color',color);
}
function setSubtitleHidden(el,hidden){
 if(el.hidden!==hidden)el.hidden=hidden;
}
function renderMobileSubtitlePanel(){
 if(!mobileSubtitlePanel||!mobilePortraitMedia.matches)return;
 const videoId=viewerPrimaryVideoId(),current=viewerPrimaryCurrentSeconds();
 const selection=mobileSubtitleSelection(videoId);
 if(mobileSubtitleControl)setSubtitleHidden(mobileSubtitleControl,!selection);
 setSubtitleHidden(mobileSubtitlePanel,!(selection&&mobileSubtitleOpen));
 if(mobileSubtitleAiBar){
  const isAi=Boolean(selection&&mobileSubtitleOpen&&viewerLocalSubtitleMode==='holodocchi');
  setSubtitleHidden(mobileSubtitleAiBar,!isAi);
 }
 if(!selection||!mobileSubtitleOpen||!Number.isFinite(current)||!mobileSubtitleText)return;
 if(selection.mode==='A-B'){
  const aCue=viewerLocalSubtitleCue(selection.a,current),bCue=viewerLocalSubtitleCue(selection.b,current);
  const parts=[];
  if(aCue?.translation)parts.push('A '+String(aCue.translation));
  if(bCue?.translation)parts.push('B '+String(bCue.translation));
  updateSubtitleLine(mobileSubtitleText,parts.join(' ｜ '),aCue||bCue);
  return;
 }
 const cue=viewerLocalSubtitleCue(
  selection.slot,
  current,
  {lengthAwareHold:viewerLocalSubtitleMode==='holodocchi'}
 );
 updateSubtitleLine(mobileSubtitleText,String(cue?.translation||''),cue);
}
function readMobileSubtitlePreference(){
 let open=!isNonZhTwUser;
 try{
  const saved=localStorage.getItem('holoviewer-mobile-subtitle-open');
  if(saved==='0')open=false;
  else if(saved==='1')open=true;
 }catch{}
 setMobileSubtitleOpen(open,{persist:false});
 refreshMobileSubtitleAvailability();
}
let paintedSubtitleOverlay=null;
function clearViewerLocalSubtitleOverlays(){
 paintedSubtitleOverlay=null;
 playerCards.forEach(card=>{
  const overlay=card?.querySelector('.viewer-local-subtitle-overlay');
  if(overlay)setSubtitleHidden(overlay,true);
  const aiMeta=card?.querySelector('.viewer-subtitle-ai-meta');
  if(aiMeta)setSubtitleHidden(aiMeta,true);
 });
}
function setViewerSubtitleFontSize(value,{persist=true}={}){
 const size=Math.max(18,Math.min(40,Math.round(Number(value)||28)));
 document.documentElement.style.setProperty('--viewer-subtitle-font-size',size+'px');
 if(viewerLocalSubtitleFontSize)viewerLocalSubtitleFontSize.value=String(size);
 if(viewerLocalSubtitleFontValue)viewerLocalSubtitleFontValue.textContent=size+'px';
 if(persist){try{localStorage.setItem('holoviewer-subtitle-font-size',String(size))}catch{}}
 return size;
}
function readViewerSubtitleFontSize(){
 let value=28;
 try{value=Number(localStorage.getItem('holoviewer-subtitle-font-size'))||28}catch{}
 setViewerSubtitleFontSize(value,{persist:false});
}
function refreshViewerLocalSubtitleUi(){
 const a=viewerLocalSubtitleSlots.A,b=viewerLocalSubtitleSlots.B;
 if(viewerLocalSubtitleNameA)viewerLocalSubtitleNameA.textContent=a?a.filename:'未載入';
 if(viewerLocalSubtitleNameB)viewerLocalSubtitleNameB.textContent=b?b.filename:'未載入';
 if(viewerLocalSubtitleClearA)viewerLocalSubtitleClearA.disabled=!a;
 if(viewerLocalSubtitleClearB)viewerLocalSubtitleClearB.disabled=!b;
 const isBuiltInAi=viewerLocalSubtitleMode==='holodocchi';
 if(viewerSubtitleAiMetaNote)viewerSubtitleAiMetaNote.hidden=!isBuiltInAi;
 if(!isBuiltInAi)subtitleReportController?.closeReportBox?.();
 document.querySelectorAll('[data-viewer-local-subtitle-mode]').forEach(button=>{
  const mode=button.dataset.viewerLocalSubtitleMode;
  const available=mode==='holodocchi'||mode==='A'&&Boolean(a)||mode==='B'&&Boolean(b)||mode==='A-B'&&Boolean(a&&b&&a.videoId===b.videoId);
  button.disabled=!available;
  const active=mode===viewerLocalSubtitleMode;
  button.classList.toggle('active',active);
  button.setAttribute('aria-pressed',String(active));
 });
}
function setViewerLocalSubtitleStatus(message,{error=false}={}){
 if(!viewerLocalSubtitleStatus)return;
 viewerLocalSubtitleStatus.textContent=message||'';
 viewerLocalSubtitleStatus.dataset.state=error?'error':'ok';
}
function setViewerLocalSubtitleMode(mode){
 const a=viewerLocalSubtitleSlots.A,b=viewerLocalSubtitleSlots.B;
 if(mode==='A'&&!a)return false;
 if(mode==='B'&&!b)return false;
 if(mode==='A-B'&&(!a||!b||a.videoId!==b.videoId))return false;
 viewerLocalSubtitleMode=mode;
 clearViewerLocalSubtitleOverlays();
 refreshViewerLocalSubtitleUi();
 refreshMobileSubtitleAvailability();
 return true;
}
async function loadViewerLocalSubtitle(slotName,file){
 if(!file)return;
 try{
  if(!window.HoloViewerLocalSubtitles)throw new Error('本機字幕 parser 尚未載入');
  const videoId=viewerPrimaryVideoId();
  if(!/^[A-Za-z0-9_-]{11}$/.test(videoId))throw new Error('目前主視角影片 ID 尚未就緒');
  const body=await file.text();
  const parsed=HoloViewerLocalSubtitles.parseLocalSubtitleFile(file.name,body,{expectedVideoId:videoId});
  const other=viewerLocalSubtitleSlots[slotName==='A'?'B':'A'];
  if(other&&other.videoId!==videoId)throw new Error('A/B 必須是同一支影片');
  viewerLocalSubtitleSlots[slotName]={filename:file.name,format:parsed.format,cues:parsed.cues,videoId};
  setViewerLocalSubtitleMode(slotName);
  setViewerLocalSubtitleStatus(slotName+' 已載入：'+file.name+' · '+parsed.cues.length+' 段');
 }catch(error){
  setViewerLocalSubtitleStatus(String(error?.message||error),{error:true});
 }
}
function clearViewerLocalSubtitle(slotName){
 viewerLocalSubtitleSlots[slotName]=null;
 if(viewerLocalSubtitleMode===slotName||viewerLocalSubtitleMode==='A-B')viewerLocalSubtitleMode='holodocchi';
 clearViewerLocalSubtitleOverlays();
 setViewerLocalSubtitleStatus(slotName+' 已清除');
 refreshViewerLocalSubtitleUi();
 refreshMobileSubtitleAvailability();
}
function renderViewerLocalSubtitle(){
 if(document.hidden)return;
 vodMemberChats?.sync?.();
 const videoId=viewerPrimaryVideoId();
 const selection=mobileSubtitleSelection(videoId);
 if(!selection){
  if(subtitleOverlayDirty){
   renderMobileSubtitlePanel();
   clearViewerLocalSubtitleOverlays();
   subtitleOverlayDirty=false;
  }
  return;
 }
 subtitleOverlayDirty=true;
 renderMobileSubtitlePanel();
 const current=viewerPrimaryCurrentSeconds();
 if(transcriptMode)syncTranscriptActiveLine(current);
 const overlay=viewerSubtitleMutedByKey&&!mobilePortraitMedia.matches?null:viewerLocalSubtitleOverlay();
 if(!overlay||!Number.isFinite(current)){
  if(paintedSubtitleOverlay)clearViewerLocalSubtitleOverlays();
  return;
 }
 if(overlay!==paintedSubtitleOverlay){
  clearViewerLocalSubtitleOverlays();
  paintedSubtitleOverlay=overlay;
 }
 const single=overlay.querySelector('.viewer-local-subtitle-single');
 const comparison=overlay.querySelector('.viewer-local-subtitle-comparison');
 if(viewerLocalSubtitleMode==='A-B'){
  const a=viewerLocalSubtitleSlots.A,b=viewerLocalSubtitleSlots.B;
  if(!a||!b||a.videoId!==videoId||b.videoId!==videoId){
   if(paintedSubtitleOverlay)clearViewerLocalSubtitleOverlays();
   return;
  }
  const aCue=viewerLocalSubtitleCue(a,current),bCue=viewerLocalSubtitleCue(b,current);
  const aiMeta=overlay.closest('.player-card')?.querySelector('.viewer-subtitle-ai-meta');
  if(aiMeta&&!aiMeta.hidden)setSubtitleHidden(aiMeta,true);
  const rows=comparison?.querySelectorAll('span')||[];
  if(single)setSubtitleHidden(single,true);
  if(comparison)setSubtitleHidden(comparison,false);
  if(rows[0]){updateSubtitleLine(rows[0],String(aCue?.translation||'—'),aCue);if(!rows[0].style.color)rows[0].style.color='#fff'}
  if(rows[1]){updateSubtitleLine(rows[1],String(bCue?.translation||'—'),bCue);if(!rows[1].style.color)rows[1].style.color='#fff'}
  setSubtitleHidden(overlay,!(aCue||bCue));
  return;
 }
 const slot=viewerLocalSubtitleMode==='holodocchi'?viewerVodSubtitle:viewerLocalSubtitleSlots[viewerLocalSubtitleMode];
 if(!slot||slot.videoId!==videoId){
  if(paintedSubtitleOverlay)clearViewerLocalSubtitleOverlays();
  return;
 }
 const cue=viewerLocalSubtitleCue(
  slot,
  current,
  {lengthAwareHold:viewerLocalSubtitleMode==='holodocchi'}
 );
 if(single){setSubtitleHidden(single,false);updateSubtitleLine(single,String(cue?.translation||''),cue);if(!single.style.color)single.style.color='#fff'}
 if(comparison)setSubtitleHidden(comparison,true);
 const aiMeta=overlay.closest('.player-card')?.querySelector('.viewer-subtitle-ai-meta');
 if(aiMeta){
  const showAi=Boolean(viewerLocalSubtitleMode==='holodocchi'&&slot&&slot.videoId===videoId);
  setSubtitleHidden(aiMeta,!showAi);
 }
 setSubtitleHidden(overlay,!cue);
}
function startViewerLocalSubtitleLoop(){
 if(viewerLocalSubtitleTimer)return;
 viewerLocalSubtitleTimer=setInterval(renderViewerLocalSubtitle,200);
}
document.querySelectorAll('[data-viewer-local-subtitle-mode]').forEach(button=>{
 button.addEventListener('click',()=>setViewerLocalSubtitleMode(button.dataset.viewerLocalSubtitleMode));
});
viewerLocalSubtitleFileA?.addEventListener('change',async()=>{const file=viewerLocalSubtitleFileA.files?.[0];await loadViewerLocalSubtitle('A',file);viewerLocalSubtitleFileA.value=''});
viewerLocalSubtitleFileB?.addEventListener('change',async()=>{const file=viewerLocalSubtitleFileB.files?.[0];await loadViewerLocalSubtitle('B',file);viewerLocalSubtitleFileB.value=''});
viewerLocalSubtitleClearA?.addEventListener('click',()=>clearViewerLocalSubtitle('A'));
viewerLocalSubtitleClearB?.addEventListener('click',()=>clearViewerLocalSubtitle('B'));
viewerLocalSubtitleFontSize?.addEventListener('input',()=>setViewerSubtitleFontSize(viewerLocalSubtitleFontSize.value));
mobileSubtitleSwitch?.addEventListener('change',()=>setMobileSubtitleOpen(mobileSubtitleSwitch.checked));
mobilePortraitMedia.addEventListener?.('change',()=>{refreshMobileSubtitleAvailability();renderViewerLocalSubtitle()});
readViewerSubtitleFontSize();
if(window.HoloViewerSubtitleReport){
 subtitleReportController=window.HoloViewerSubtitleReport.createController({
  trayEl:viewerSubtitleReportTray,
  isHolodocchiAiMode:()=>{
   const vid=viewerPrimaryVideoId();
   return viewerLocalSubtitleMode==='holodocchi'&&Boolean(viewerVodSubtitle&&viewerVodSubtitle.videoId===vid);
  },
  capturePlaybackSnapshot:()=>{
   const videoId=viewerPrimaryVideoId();
   const cur=viewerPrimaryCurrentSeconds();
   const sec=Number.isFinite(cur)?cur:0;
   const slot=viewerLocalSubtitleMode==='holodocchi'?viewerVodSubtitle:null;
   const cue=slot&&slot.videoId===videoId
    ?viewerLocalSubtitleCue(slot,sec,{lengthAwareHold:true})
    :null;
   return {
    videoId,
    sec,
    cue,
    artifact:String(slot?.translationArtifactId||'')
   };
  },
  closeSubtitleDropdown:()=>{
   if(viewerLocalSubtitlePanel)viewerLocalSubtitlePanel.open=false;
  },
  onTrayVisibilityChange:syncViewerExternalTray
 });
}
viewerSubtitleReportLink?.addEventListener('click',ev=>{
 ev.preventDefault();
 subtitleReportController?.openFromCurrentPlayback?.();
});
mobileSubtitleReportLink?.addEventListener('click',ev=>{
 ev.preventDefault();
 subtitleReportController?.openFromCurrentPlayback?.();
});
refreshViewerLocalSubtitleUi();
readMobileSubtitlePreference();

function readSettings(){
 try{
  const font=Math.max(12,Math.min(26,Number(localStorage.getItem('holoviewer-viewer-ptt-font'))||14));
  pttFontSize.value=String(font);
  pttFontValue.textContent=font+'px';
  document.documentElement.style.setProperty('--ptt-font-size',font+'px');
 }catch{}
}

stage.addEventListener('drop',event=>{
 // Fallback for drops that land outside the overlay.
 if(!/^[A-Za-z0-9_-]{11}$/.test(draggedLiveId))return;
 event.preventDefault();
 const id=String(event.dataTransfer?.getData('text/plain')||draggedLiveId||'');
 draggedLiveId='';
 hideDragDropOverlay();
 const row=catalogRows.find(item=>String(item?.video_id||'')===id);
 if(row)addDraggedLive(row);
});

let viewerSubtitleMutedByKey=isNonZhTwUser;
let viewerKeyHudEl=null;
let viewerKeyHudTimer=null;
function flashViewerKeyHud(text){
 if(!viewerKeyHudEl){
  viewerKeyHudEl=node('div',undefined,'viewer-key-hud');
  viewerKeyHudEl.id='viewerKeyHud';
  viewerKeyHudEl.setAttribute('role','status');
  viewerKeyHudEl.setAttribute('aria-live','polite');
  document.body.append(viewerKeyHudEl);
 }
 viewerKeyHudEl.textContent=text;
 viewerKeyHudEl.classList.add('is-visible');
 if(viewerKeyHudTimer)clearTimeout(viewerKeyHudTimer);
 viewerKeyHudTimer=setTimeout(()=>{viewerKeyHudEl?.classList.remove('is-visible')},1150);
}
function handleViewerShortcutKeyDown(event){
 if(callEnabled||callEditableTarget(event.target)||event.metaKey||event.ctrlKey||event.altKey||event.defaultPrevented||event.isComposing)return;
 const key=event.key;
 const primaryId=viewerPrimaryVideoId();
 const primaryPlayer=players[primaryIndex]||players[0]||null;
 if(key===' '){
  if(event.target&&event.target!==document.body&&event.target.closest?.('button,a,input,textarea,select,summary,[role="button"]'))return;
  if(!primaryPlayer?.getPlayerState)return;
  event.preventDefault();
  try{
   const st=primaryPlayer.getPlayerState();
   if(st===1){primaryPlayer.pauseVideo?.();flashViewerKeyHud('⏸ 已暫停 (Space)');}
   else{primaryPlayer.playVideo?.();flashViewerKeyHud('▶ 繼續播放 (Space)');}
  }catch{}
  return;
 }
 if((key==='m'||key==='M')&&!event.repeat){
  const targetAudioIdx=(audioMaster>=0&&audioMaster<streams.length)?audioMaster:primaryIndex;
  if(mixerController&&watchMode==='multi'&&streams.length>1){
   event.preventDefault();
   const nowMuted=mixerController.handleKeyboardMuteToggle(targetAudioIdx);
   flashViewerKeyHud(nowMuted?'🔇 已靜音 (M)':'🔊 已解除靜音 (M)');
   return;
  }
  const audioPlayer=players[targetAudioIdx]||primaryPlayer;
  if(!audioPlayer?.isMuted)return;
  event.preventDefault();
  try{
   if(audioPlayer.isMuted()){audioPlayer.unMute?.();flashViewerKeyHud('🔊 已解除靜音 (M)');}
   else{audioPlayer.mute?.();flashViewerKeyHud('🔇 已靜音 (M)');}
  }catch{}
  return;
 }
 if((key==='c'||key==='C')&&!event.repeat){
  const selection=mobileSubtitleSelection(primaryId);
  if(!selection)return;
  event.preventDefault();
  if(mobilePortraitMedia.matches){
   const next=!mobileSubtitleOpen;
   setMobileSubtitleOpen(next);
   flashViewerKeyHud(next?'💬 字幕：開啟 (C)':'💬 字幕：關閉 (C)');
  }else{
   viewerSubtitleMutedByKey=!viewerSubtitleMutedByKey;
   if(viewerSubtitleMutedByKey)clearViewerLocalSubtitleOverlays();
   else renderViewerLocalSubtitle();
   flashViewerKeyHud(!viewerSubtitleMutedByKey?'💬 字幕：開啟 (C)':'💬 字幕：關閉 (C)');
  }
  return;
 }
 if((key==='ArrowLeft'||key==='ArrowRight')&&primaryPlayer?.getCurrentTime&&primaryPlayer?.seekTo){
  if(event.target?.closest?.('input,textarea,select,[role="slider"]'))return;
  try{
   const cur=Number(primaryPlayer.getCurrentTime());
   if(!Number.isFinite(cur))return;
   event.preventDefault();
   const delta=key==='ArrowRight'?5:-5;
   primaryPlayer.seekTo(Math.max(0,cur+delta),true);
   flashViewerKeyHud(delta>0?'⏩ 快轉 +5 秒':'⏪ 倒退 -5 秒');
  }catch{}
 }
}
callModeButton.addEventListener('click',()=>setCallMode(false));
document.addEventListener('keydown',handleCallKeyDown);
document.addEventListener('keydown',handleViewerShortcutKeyDown);
document.addEventListener('keyup',handleCallKeyUp);

settingsButton.addEventListener('click',()=>{
 if(watchMode==='single')return;
 settingsTouchedByUser=true;
 if(controls.hidden)showSettings();
 else hideSettings();
});
function updateFocusScrollButtons(){
 if(!focusChoices||!focusChoicesPrev||!focusChoicesNext)return;
 const focusGroup=document.getElementById('focusGroup');
 const width=focusChoices.clientWidth,total=focusChoices.scrollWidth,left=focusChoices.scrollLeft;
 const overflow=!focusGroup?.hidden&&!controls.hidden&&total-width>2;
 if(focusChoicesPrev.hidden===overflow)focusChoicesPrev.hidden=!overflow;
 if(focusChoicesNext.hidden===overflow)focusChoicesNext.hidden=!overflow;
 if(!overflow)return;
 focusChoicesPrev.disabled=left<=2;
 focusChoicesNext.disabled=left+width>=total-2;
}
focusChoicesPrev?.addEventListener('click',()=>{
 focusChoices.scrollBy({left:-240,behavior:'smooth'});
});
focusChoicesNext?.addEventListener('click',()=>{
 focusChoices.scrollBy({left:240,behavior:'smooth'});
});
let focusScrollFrame=0;
function queueFocusScrollButtons(){
 if(focusScrollFrame)return;
 focusScrollFrame=requestAnimationFrame(()=>{
  focusScrollFrame=0;
  updateFocusScrollButtons();
 });
}
focusChoices?.addEventListener('scroll',queueFocusScrollButtons,{passive:true});
focusChoices?.addEventListener('wheel',event=>{
 if(Math.abs(event.deltaY)<=Math.abs(event.deltaX))return;
 if(focusChoices.scrollWidth<=focusChoices.clientWidth)return;
 event.preventDefault();
 focusChoices.scrollLeft+=event.deltaY;
 queueFocusScrollButtons();
},{passive:false});
multiModeSwitch.addEventListener('change',()=>switchWatchMode(multiModeSwitch.checked?'multi':'single'));
syncPlayback.addEventListener('change',()=>{
 if(!syncPlayback.checked||watchMode!=='multi'||streams.length<2)return;
 let state=null;
 try{state=players[primaryIndex]?.getPlayerState()}catch{}
 if(state===YT.PlayerState.PLAYING||state===YT.PlayerState.PAUSED)syncPlayers(state,primaryIndex);
});
document.querySelectorAll('[data-layout-preset]').forEach(button=>button.addEventListener('click',()=>{
 setLayoutPreset(button.dataset.layoutPreset);
}));
equalAudioGroup?.querySelectorAll('[data-equal-audio]').forEach(button=>button.addEventListener('click',()=>{
 setEqualAudioMode(button.dataset.equalAudio==='all');
}));
collabAutoSyncInput?.addEventListener('change',()=>{
 setCollabAutoSync(collabAutoSyncInput.checked,{runNow:collabAutoSyncInput.checked});
});
function flashTransport(button){button.classList.add('is-feedback');clearTimeout(button._feedbackTimer);button._feedbackTimer=setTimeout(()=>button.classList.remove('is-feedback'),300)}
function playViewerAll(){
 flashTransport(playAll);
 multiPlaybackIntent=true;
 if(viewingTimelineActive())viewingRunIntent=true;
 players.forEach((player,index)=>{
  if(!player)return;
  focusSuppressedPlayers.delete(player);
  if(focusConcealsIndex(index)){
   pauseViewerIfConcealed(player,{armResume:true});
   return;
  }
  try{player.playVideo()}catch{}
 });
}
function pauseViewerAll(){
 flashTransport(pauseAll);
 multiPlaybackIntent=false;
 if(viewingTimelineActive())viewingRunIntent=false;
 players.forEach(player=>{
  if(player){focusResumePlayers.delete(player);focusSuppressedPlayers.add(player);}
  try{player?.pauseVideo()}catch{}
 });
}
playAll.addEventListener('click',playViewerAll);
pauseAll.addEventListener('click',pauseViewerAll);
carousel.addEventListener('change',()=>{
 carouselIntervalGroup.hidden=!carousel.checked;
 startCarousel();
});
carouselInterval.addEventListener('input',()=>{
 carouselOutput.textContent=carouselInterval.value+'s';
 if(focusCarouselStatus&&!focusCarouselStatus.hidden&&currentLayoutPreset()==='primary')focusCarouselStatus.textContent='↻ '+carouselInterval.value+'s';
 startCarousel();
});
pttFontSize.addEventListener('input',()=>{
 const size=Math.max(12,Math.min(26,Number(pttFontSize.value)||14));
 pttFontValue.textContent=size+'px';
 document.documentElement.style.setProperty('--ptt-font-size',size+'px');
 try{localStorage.setItem('holoviewer-viewer-ptt-font',String(size))}catch{}
 vodPttWindow.scroll();
 if(pttFollowing)repinPttAfterLayout({force:true});
});
pttFeed.addEventListener('scroll',()=>{
 vodPttWindow.scrollDeferred();
 // Layout/fullscreen/ResizeObserver can change scrollTop without user intent.
 // Only explicit user scroll gestures are allowed to change follow state.
 if(pttLayoutTransitionDepth>0||!hasPttUserScrollIntent())return;
 pttFollowing=pttAtBottom();
 pttNewest.hidden=pttFollowing;
 if(!pttFollowing&&pttVodMode()){
  const ms=pttVodPlaybackMs(),clock=pttTimelineClock(ms);
  pttNewest.textContent=clock?'最新 · '+clock:'最新';
 }
},{passive:true});
pttFeed.addEventListener('wheel',event=>{
 markPttUserScrollIntent();
 if(event.deltaY<0){pttFollowing=false;pttNewest.hidden=false}
},{passive:true});
pttFeed.addEventListener('touchstart',()=>markPttUserScrollIntent(2400),{passive:true});
pttFeed.addEventListener('pointerdown',()=>markPttUserScrollIntent(2400),{passive:true});
if('ResizeObserver' in window){
 pttResizeObserver=new ResizeObserver(()=>{
  vodPttWindow.scroll();
  if(pttFollowing)repinPttAfterLayout({force:true});
 });
 pttResizeObserver.observe(pttFeed);
 pttResizeObserver.observe(pttPanel);
}
pttFeed.addEventListener('dblclick',event=>{
 if(pttContext.mode!=='live')return;
 event.preventDefault();
 window.open('/ptt-today','_blank','noopener,noreferrer');
});
pttNewest.addEventListener('click',pttToLatest);
function isSidebarEffectivelyHidden(){return sidebarHidden&&desktopSidebarMedia.matches}
function syncSidebarToggleButtons(){
 const hidden=Boolean(sidebarHidden);
 const label=hidden?'加回聊天室':'移除聊天室';
 [toggleSidebarButton,immersiveToggleSidebarButton].forEach(button=>{
  if(!button)return;
  button.textContent=label;
  button.classList.toggle('active',hidden);
  button.setAttribute('aria-pressed',String(hidden));
 });
}
function setSidebarHidden(hidden){
 const next=Boolean(hidden);
 if(next===sidebarHidden)return;
 const wasFollowing=pttFollowing||pttAtBottom();
 sidebarHidden=next;
 document.body.classList.toggle('sidebar-hidden',sidebarHidden);
 syncSidebarToggleButtons();
 if(grid24Controller?.isActive())grid24Controller.handleSidebarToggle(isSidebarEffectivelyHidden());
 if(!isSidebarEffectivelyHidden()&&wasFollowing){
  pttFollowing=true;
  repinPttAfterLayout({force:true});
 }
}
function flashImmersiveBar(ms=2600){
 clearTimeout(immersiveBarTimer);
 document.body.classList.add('immersive-bar-visible');
 immersiveBarTimer=setTimeout(()=>{
  document.body.classList.remove('immersive-bar-visible');
 },ms);
}
toggleSidebarButton?.addEventListener('click',()=>{userManuallyToggledSidebar=true;setSidebarHidden(!sidebarHidden)});
immersiveToggleSidebarButton?.addEventListener('click',()=>{
 userManuallyToggledSidebar=true;
 setSidebarHidden(!sidebarHidden);
 immersiveToggleSidebarButton.blur();
 clearTimeout(immersiveBarTimer);
 document.body.classList.remove('immersive-bar-visible');
});
immersiveExitButton?.addEventListener('click',async()=>{
 try{if(document.fullscreenElement)await document.exitFullscreen()}catch{}
});
desktopSidebarMedia.addEventListener?.('change',()=>{
 if(!isSidebarEffectivelyHidden()&&pttFollowing)repinPttAfterLayout({force:true});
});
syncSidebarToggleButtons();
fullscreenButton.addEventListener('click',async()=>{
 const wasFollowing=pttFollowing||pttAtBottom();
 try{
  if(document.fullscreenElement)await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
 }catch{}
 if(wasFollowing){
  pttFollowing=true;
  repinPttAfterLayout({force:true});
 }
});
window.addEventListener('resize',()=>{
 updateFocusScrollButtons();
 mixerController?.enforceMinPlayerGeometry?.();
 const wasFollowing=pttFollowing||pttAtBottom();
 if(!wasFollowing)return;
 pttFollowing=true;
 repinPttAfterLayout({force:true});
},{passive:true});
window.addEventListener('orientationchange',()=>{
 const wasFollowing=pttFollowing||pttAtBottom();
 if(!wasFollowing)return;
 pttFollowing=true;
 repinPttAfterLayout({force:true});
});
mobileViewerMedia.addEventListener?.('change',()=>{
 secondaryOffset=0;
 refreshControlState();
 startCarousel();
});
window.addEventListener('blur',()=>{
 if(!callEnabled)return;
 clearTimeout(callWaveTimer);callWaveTimer=null;callHeldDirection='';callSpaceHeld=false;callClearMotion();callUpdateHud('待機');
});
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&pttContext.mode==='live')loadPtt();
});
window.addEventListener('pagehide',()=>{
 clearInterval(collabPollTimer);clearInterval(collabVodTimer);clearInterval(viewingTimer);clearInterval(pttVodPollTimer);clearInterval(pttPollTimer);clearInterval(viewerLocalSubtitleTimer);clearInterval(youtubeChatSyncTimer);
 clearInterval(carouselTimer);clearTimeout(carouselPrewarmTimer);cancelStaggeredMount();
 clearTimeout(pttLayoutRepinTimer);cancelAnimationFrame(pttResizeFrame);clearTimeout(immersiveBarTimer);
 pttResizeObserver?.disconnect();
});
document.addEventListener('fullscreenchange',()=>{
 const wasFollowing=pttFollowing||pttAtBottom();
 const on=Boolean(document.fullscreenElement);
 document.body.classList.toggle('immersive',on);
 fullscreenButton.textContent=on?'退出沉浸模式':'沉浸模式';
 if(on&&!sidebarHidden)flashImmersiveBar(2600);
 else{
  clearTimeout(immersiveBarTimer);
  document.body.classList.remove('immersive-bar-visible');
 }
 if(wasFollowing){
  pttFollowing=true;
  repinPttAfterLayout({force:true});
 }
});

readSettings();
let openIndependentControls;
if(window.HoloViewerMixer){
 mixerController=window.HoloViewerMixer.createController({
  openControls:doc=>openIndependentControls?.(doc),
  panelEl:viewerMixerPanel,
  toggleBtn:viewerMixerToggle,
  mobileBarEl:viewerMobileMultiBar,
  mobileToggleBtn:viewerMobileMixerToggle,
  getStreams:()=>streams,
  getPlayers:()=>players,
  getWatchMode:()=>watchMode,
  getEqualAudioAll:()=>equalAudioAll&&currentLayoutPreset()==='equal',
  getAudioMaster:()=>audioMaster,
  isConcealed:idx=>focusConcealsIndex(idx),
  isStreamLive:idx=>{
   const vid=streams[idx]?.videoId||'';
   if(!vid)return false;
   if(confirmedLiveIds.has(vid))return true;
   const row=catalogRows.find(r=>String(r?.video_id||'')===vid);
   return String(row?.lifecycle_state||row?.state||'').toLowerCase()==='live';
  },
  getStreamAvatar:stream=>streamAvatarUrl(stream),
  getStreamAccent:stream=>accentFor(streamCatalogRow(stream)||{}),
  syncLegacyFlags:({equalAudioAll:nextAll,audioMaster:nextMaster,mutedIds})=>{
   if(nextAll!==undefined&&currentLayoutPreset()==='equal'){
    equalAudioAll=Boolean(nextAll);
   }
   if(mutedIds instanceof Set){
    equalAudioMutedIds.clear();
    mutedIds.forEach(id=>equalAudioMutedIds.add(id));
   }
   if(typeof nextMaster==='number'&&nextMaster>=0&&nextMaster<streams.length&&nextMaster!==audioMaster){
    audioMaster=nextMaster;
    updateUrl();
   }
  },
  onAudioStateChanged:()=>{
   syncAudioVisualState();
   if(equalAudioGroup){
    equalAudioGroup.querySelectorAll('[data-equal-audio]').forEach(btn=>{
     const isAll=btn.dataset.equalAudio==='all';
     const active=isAll?equalAudioAll:!equalAudioAll;
     btn.classList.toggle('active',active);
     btn.setAttribute('aria-pressed',String(active));
    });
   }
  },
  onTrayVisibilityChange:syncViewerExternalTray
 });
 if(mixerController.getDuckingState().enabled&&watchMode==='multi'&&streams.length>1){
  equalAudioAll=true;
 }
}
if(mixerController && window.createHoloViewerControls && window.crypto?.randomUUID && window.HOLOVIEWER_AGENT_FLAGS?.viewerControl !== false){
 const controls=window.createHoloViewerControls({
  snapshot(){
   const multi=watchMode==='multi'&&streams.length>1;
   const master=mixerController.getMasterVolume();
   const canPin=multi&&layout==='primary'&&!viewingTimelineActive()&&
     streams.length<=(mobileViewerMedia.matches?2:FOCUS_VISIBLE_SLOTS)&&
     streams.every((s,i)=>playerCards[i]&&!focusConcealsIndex(i));
   const sidebar=desktopSidebarMedia.matches?
     (isSidebarEffectivelyHidden()||pttPanel.hidden?'hidden':transcriptMode?'transcript':discussionSource):'mobile';
   const panels=desktopSidebarMedia.matches?['hideSidebar','showPtt','showChat',
     ...(activeTranscriptSource()?['showTranscript']:[]),...(hasVodGuide()?['showGuide']:[])]:[];
   const independent=!collabManaged&&!viewingTimelineActive()&&!relayController?.isActive?.()&&!archiveWindows.size;
   const editable=independent&&layout!=='grid24'&&!archiveVodEntry;
   const canAdd=editable&&streams.length>0&&streams.length<(mobileViewerMedia.matches?2:FOCUS_VISIBLE_SLOTS)
     &&streams.every((_,i)=>!focusConcealsIndex(i)&&players[i]);
   const candidates=canAdd?catalogRows.filter(row=>collabState(row)==='live'&&
     /^[A-Za-z0-9_-]{11}$/.test(row.video_id)&&!streams.some(s=>s.videoId===row.video_id))
     .map(row=>({videoId:row.video_id,label:catalogName(row),channelId:String(row.channel_id||'')})):[];
   const allReady=streams.length>0&&streams.every((s,i)=>playerCards[i]&&!focusConcealsIndex(i)&&
     typeof players[i]?.playVideo==='function'&&typeof players[i]?.pauseVideo==='function'&&
     readViewerPlayerState(players[i])!==null);
   return {
    candidates,sidebar,
    actions:[...panels,...(allReady?['playAll','pauseAll']:[]),...(candidates.length?['addStream']:[])],
    layout:layout==='grid24'?'grid24':currentLayoutPreset(),
    primary:streams[primaryIndex]?.videoId, audioMaster:streams[audioMaster]?.videoId,
    mixAll:equalAudioAll&&currentLayoutPreset()==='equal', master,
    ducking:mixerController.getDuckingState(),
    tracks:streams.map((s,i)=>{
     const {videoId,channelId}=s;
     const player=players[i];
     const visible=!!playerCards[i]&&!focusConcealsIndex(i);
     const track=mixerController.getTrackState(videoId);
     const output=multi&&visible?mixerController.getOutputForIndex(i):null;
     let playerVolume=null,playerMuted=null;
     try{
      const v=player?.getVolume(), m=player?.isMuted();
      if(Number.isFinite(v)&&typeof m==='boolean'){playerVolume=v;playerMuted=m}
     }catch{}
     const actions=[];
     if(editable&&multi&&streams.length<=(mobileViewerMedia.matches?2:FOCUS_VISIBLE_SLOTS))actions.push('removeStream');
     let seconds=null,duration=null;
     const lifecycle=collabState(streamCatalogRow(s));
     const isVod=independent&&!confirmedLiveIds.has(videoId)&&!['live','upcoming','waiting'].includes(lifecycle)&&
       !(pttContext.videoId===videoId&&pttContext.mode==='live')&&
       (lifecycle==='ended'||(pttContext.videoId===videoId&&pttContext.mode==='vod'));
     if(isVod&&visible&&typeof player?.seekTo==='function'&&[1,2].includes(readViewerPlayerState(player))){
      try{
       const now=player.getCurrentTime(),end=player.getDuration();
       if(Number.isFinite(now)&&now>=0&&Number.isFinite(end)&&end>=1){
        seconds=now;duration=end;
        actions.push('seekTo','seekBy');
       }
      }catch{}
     }
     if(streams.length===1&&visible&&playerVolume!==null)actions.push('setTrackMuted');
     if(multi&&visible&&playerVolume!==null){
      actions.push('setTrackVolume','setTrackMuted');
      if(allReady&&master>0&&track.base>0)actions.push('listenOnly');
      if(canPin)actions.push('pinPicture','resumeCarousel');
     }
     return {videoId,channelId,seconds,duration,label:playerDisplayLabel(s)||videoId,visible,...track,
      muted:multi?track.muted:playerMuted,output:multi?output:(playerMuted?0:playerVolume),
      expectedVolume:output===0?Math.round(track.base*master/100):output,
      playerVolume,playerMuted,playerState:readViewerPlayerState(player),actions};
    })
   };
  },
  panel(name){
   userManuallyToggledSidebar=true;
   if(name==='hidden'){setSidebarHidden(true);return}
   setSidebarHidden(false);
   if(name==='transcript'){
    if(!transcriptMode)setTranscriptMode(true);
   }else{
    if(transcriptMode)setTranscriptMode(false);
    userManuallyPickedDiscussion=true;
    setDiscussionSource(name);
   }
  },
  add(id){
   const row=catalogRows.find(r=>r.video_id===id&&collabState(r)==='live');
   if(!row||streams.some(s=>s.videoId===id))return;
   mixerController.prepareQuietTrack(id);
   addDraggedLive(row);
  },
  remove(id){
   const index=streams.findIndex(s=>s.videoId===id);
   if(index<0||streams.length<2)return;
   setCollabAutoSync(false);
   removeMultiStreamInternal(index,{keepLevels:true});
  },
  seek(id,seconds){
   const player=players[streams.findIndex(s=>s.videoId===id)];
   player.seekTo(seconds,true);
  },
  playAll:playViewerAll,
  pauseAll:pauseViewerAll,
  mute(id,value){
   if(streams.length===1){
    if(value)players[0].mute();else players[0].unMute();
   }else mixerController.setIsolatedMute(id,value);
  },
  listenOnly:id=>mixerController.listenOnly(id),
  volume:(id,value)=>mixerController.setTrackBase(id,value,{preserveMix:true}),
  resumeCarousel(id){
   lockedIndex=null;
   setPrimary(streams.findIndex(s=>s.videoId===id),{preserveAudio:true});
   startCarousel();
  },
  pin(id){
   const index=streams.findIndex(s=>s.videoId===id);
   lockedIndex=index;
   setPrimary(index,{preserveAudio:true});
   startCarousel();
  }
 });
 window.HoloDocchiViewer=Object.freeze({read:controls.read,execute:controls.execute,executeAndCheck:controls.executeAndCheck});

 // AI Remote Multi-View Control Bridge (/ai/v1/viewer/* & window.HoloViewerControl)
 (function installViewerAiRemoteControl(){
  // Each entry: [triggers (user input aliases), matchers (safe channel/label substrings, no short numeric/2-letter false positives)]
  const ALIAS_RULES=[
   [['486','subaru','大空','スバル','昂','鴨'],['subaru','大空','スバル','oozora']],
   [['蘿蔔','蘿蔔子','roboco','ロボ子','rbc'],['roboco','ロボ子','蘿蔔']],
   [['35','miko','巫女','みこ','櫻巫女','sakura'],['miko','みこ','巫女','sakura']],
   [['兔子','pekora','佩克拉','ぺこら','兔田'],['pekora','ぺこら','佩克拉','兔田']],
   [['大小姐','百鬼','ayame','あやめ','綾目','余'],['ayame','あやめ','百鬼','綾目']],
   [['阿火','flare','フレア','不知火'],['flare','フレア','不知火','阿火']],
   [['船長','marine','マリン','瑪琳','寶鐘'],['marine','マリン','寶鐘','瑪琳']],
   [['彗星','suisei','星街','すいせい','sui'],['suisei','星街','すいせい']],
   [['狗','korone','ころね','沁音','戌神'],['korone','ころね','戌神','沁音']],
   [['貓','okayu','おかゆ','小粥','貓又'],['okayu','おかゆ','貓又','小粥']],
   [['狐','fubuki','吹雪','フブキ','白上','fbk'],['fubuki','フブキ','白上','吹雪']],
   [['狼','mio','大神','ミオ','澪'],['mio','ミオ','大神']],
   [['團長','noel','ノエル','諾艾爾','白銀'],['noel','ノエル','白銀','諾艾爾']],
   [['天使','kanata','かなた','彼方','天音'],['kanata','かなた','天音','彼方']],
   [['羊','watame','綿芽','わため','角卷'],['watame','わため','角卷','綿芽']],
   [['towa','永遠','トワ','常闇','tmt'],['towa','トワ','常闇','永遠']],
   [['獅白','botan','ぼたん','牡丹'],['botan','ぼたん','獅白','牡丹']],
   [['菈米','lamy','ラミィ','雪花'],['lamy','ラミィ','雪花','菈米']],
   [['座長','polka','ポルカ','波爾卡','尾丸'],['polka','ポルカ','尾丸','波爾卡']],
   [['nene','ねね','桃鈴','音音'],['nene','ねね','桃鈴']],
   [['露依','lui','ルイ','鷹嶺'],['lui','ルイ','鷹嶺','露依']],
   [['博士','koyori','こより','博衣'],['koyori','こより','博衣']],
   [['總帥','laplus','ラプラス','拉普拉斯'],['laplus','ラプラス','拉普拉斯']],
   [['風真','iroha','いろは','伊呂波'],['iroha','いろは','風真']],
   [['拉電','raden','らでん','儒烏風亭'],['raden','らでん','儒烏風亭']],
   [['奏','kanade','音乃瀬','音乃瀨'],['kanade','音乃瀬','音乃瀨']],
   [['社長','ririka','莉莉華','一条'],['ririka','一条','莉莉華']],
   [['番長','hajime','はじめ','轟'],['hajime','はじめ','轟']],
   [['vivi','vv','薇薇','ヴィヴィ','綺綺羅羅'],['vivi','ヴィヴィ','綺綺羅羅','薇薇']],
   [['su','樞','水宮','すう','mizumiya'],['mizumiya','水宮','すう']],
   [['chihaya','千速','輪堂','rindo'],['chihaya','輪堂','千速']],
   [['niko','笑虎','虎金妃','koganei'],['niko','虎金妃','笑虎']],
   [['riona','響咲','リオナ','isaki'],['riona','リオナ','響咲']],
   [['sora','空媽','ときのそら','時乃空'],['sora','ときのそら','時乃空']],
   [['azki','あずき'],['azki','あずき']],
   [['aki','亞綺','アキ','rosenthal'],['rosenthal','アキ','亞綺']],
   [['matsuri','祭','夏色','まつり'],['matsuri','夏色','まつり']],
   [['haato','haachama','赤井','はあと'],['haato','haachama','赤井','はあと']],
   [['choco','巧可','ちょこ','癒月'],['choco','ちょこ','癒月','巧可']],
   [['luna','璐娜','ルーナ','姬森'],['luna','ルーナ','姬森','璐娜']],
   [['calli','mori','死神'],['calliope','mori']],
   [['kiara','火雞','店長'],['kiara','takanashi']],
   [['ina','章魚'],['ninomae','ina\'nis','inanis']],
   [['irys','晶'],['irys']],
   [['kronii','時鐘'],['kronii','ouro']],
   [['bae','老鼠'],['baelz','hakos']],
   [['shiori','詩織'],['shiori','novella']],
   [['bijou','biboo','石頭'],['bijou','koseki']],
   [['nerissa','鳥'],['nerissa','ravencroft']],
   [['fuwamoco','fuwawa','mococo','雙子'],['fuwamoco','fuwawa','mococo']],
   [['elizabeth','erb','女王'],['elizabeth','bloodflame']],
   [['gigi','gg'],['gigi','murin']],
   [['cecilia','cc'],['cecilia','immergreen']],
   [['raora','豹'],['raora','panthera']],
   [['kaela','鐵匠'],['kaela','kovalskia']],
   [['kobo','雨薩'],['kobo','kanaeru']],
   [['zeta','貓貓'],['zeta','vestia']],
   [['moona','月神'],['moona','hoshinova']],
   [['risu','松鼠'],['risu','ayunda']],
   [['iofi','外星'],['iofi','airani']],
   [['ollie','殭屍'],['ollie','kureiji']],
   [['anya','短劍'],['anya','melfissa']],
   [['reine','孔雀'],['reine','pavolia']],
  ];

  function expandMemberMatchers(rawQuery){
   const q=String(rawQuery||'').trim().toLowerCase();
   if(!q)return [];
   for(const [triggers,matchers] of ALIAS_RULES){
    if(triggers.some(a=>q===a)){
     return matchers;
    }
   }
   for(const [triggers,matchers] of ALIAS_RULES){
    if(triggers.some(a=>a.length>=2&&(q.includes(a)||a.includes(q)))){
     return [...new Set([q,...matchers])];
    }
   }
   return [q];
  }

  function resolveTrackMeta(s){
   const row=streamCatalogRow(s);
   const chName=String(row?.channel_name||s?.channelName||'').trim();
   const dispLabel=String(playerDisplayLabel(s)||'').trim();
   const cleanMember=(chName||dispLabel||s?.videoId||'')
    .replace(/\s*(?:Ch\.?|Channel)\s*.*$/i,'')
    .replace(/\s*hololive.*$/i,'')
    .trim();
   return {
    channel_name:chName||dispLabel||'',
    member_name:cleanMember||dispLabel||chName||'',
    label:dispLabel||chName||s?.videoId||'',
    title:String(row?.title||s?.title||'').trim(),
   };
  }

  const VIEWER_AVAILABLE_LAYOUTS=[
   {id:'primary',label:'主視角輪播',mode:'standard'},
   {id:'equal',label:'平均排列',mode:'standard'},
   {id:'focus',label:'鎖定主視角',mode:'standard'},
   {id:'auto',label:'自動滿版＋右側聊天室',mode:'grid24'},
   {id:'focus-2',label:'1 大＋2 小＋聊天室',mode:'grid24'},
   {id:'focus-4',label:'1 大＋4 小＋聊天室',mode:'grid24'},
   {id:'stage-strip',label:'1 大＋底排小窗＋右側聊天室',mode:'grid24'},
   {id:'dual-chat',label:'雙主畫面＋右側聊天室',mode:'grid24'},
   {id:'twin-4',label:'2 大＋4 小＋右側聊天室',mode:'grid24'},
   {id:'grid-5-center',label:'5 窗＋中下聊天室',mode:'grid24'},
   {id:'equal-full',label:'全畫面等分（無聊天室）',mode:'grid24'},
  ];
  const GRID24_PRESET_ID_SET=new Set(['auto','focus-2','focus-4','stage-strip','dual-chat','twin-4','grid-5-center','equal-full']);

  function buildViewerSnapshot(){
   const raw=controls.read();
   const rawTrackById=new Map((raw.tracks||[]).map(t=>[t.videoId,t]));
   const g24Active=Boolean(layout==='grid24'&&grid24Controller?.isActive?.());
   const g24Preset=g24Active?(grid24Controller?.getActivePreset?.()||'auto'):null;
   const g24MainVid=g24Active?(grid24Controller?.getMainVideoId?.()||null):null;
   const soloVideoIds=(raw.tracks||[]).filter(t=>Boolean(t.solo)).map(t=>t.videoId);
   const soloActive=soloVideoIds.length>0;
   const mountedCount=players.filter(Boolean).length;
   const visibleTracks=(raw.tracks||[]).filter((_,i)=>!focusConcealsIndex(i));
   const anyPlayingOrBuffering=visibleTracks.some(t=>t.playerState===1||t.playerState===3);
   const autoplayBlocked=Boolean(multiPlaybackIntent===true&&mountedCount>0&&!anyPlayingOrBuffering);
   return {
    page_path:`${location.pathname}${location.search}`,
    ready_state:mountedCount>0?'ready':'loading',
    user_activated:Boolean(navigator.userActivation?.hasBeenActive),
    autoplay_blocked:autoplayBlocked,
    layout:raw.layout,
    watch_mode:watchMode,
    grid24_active:g24Active,
    grid24_preset:g24Preset,
    grid24_main_video_id:g24MainVid,
    available_layouts:VIEWER_AVAILABLE_LAYOUTS,
    master_volume:raw.master,
    mix_all:Boolean(raw.mixAll)&&!soloActive,
    solo_active:soloActive,
    solo_video_ids:soloVideoIds,
    primary_video_id:raw.primary||streams[primaryIndex]?.videoId||null,
    audio_master_video_id:raw.audioMaster||streams[audioMaster]?.videoId||null,
    sidebar:raw.sidebar,
    immersive:document.body.classList.contains('immersive'),
    ptt_font_size:Number(pttFontSize?.value)||14,
    subtitle_enabled:!viewerSubtitleMutedByKey,
    carousel_enabled:Boolean(carousel?.checked),
    carousel_interval_seconds:Number(carouselInterval?.value)||30,
    client_version:'20261228-nav3',
    tracks:streams.map((s,idx)=>{
     const t=rawTrackById.get(s.videoId)||{};
     const meta=resolveTrackMeta(s);
     return {
      index:idx,
      video_id:s.videoId,
      member_name:meta.member_name,
      channel_name:meta.channel_name,
      label:meta.label,
      title:meta.title,
      channel_id:t.channelId||s.channelId||'',
      volume:t.base??null,
      muted:Boolean(t.muted),
      solo:Boolean(t.solo),
      output_volume:t.output??null,
      is_primary:s.videoId===(g24MainVid||raw.primary||streams[primaryIndex]?.videoId),
      is_audio_master:s.videoId===(raw.audioMaster||streams[audioMaster]?.videoId),
      playing:t.playerState===1,
      player_state:Number.isFinite(t.playerState)?t.playerState:null,
      seconds:Number.isFinite(t.seconds)?Math.round(t.seconds*10)/10:null,
      duration:Number.isFinite(t.duration)?Math.round(t.duration*10)/10:null,
     };
    }),
   };
  }

  function resolveTargetIndex(target){
   if(!target||!streams.length)return -1;
   if(target.video_id){
    const idx=streams.findIndex(s=>s.videoId===target.video_id);
    if(idx>=0)return idx;
   }
   if(Number.isInteger(target.index)&&target.index>=0&&target.index<streams.length){
    return target.index;
   }
   if(target.member){
    const matchers=expandMemberMatchers(target.member);
    // Match ONLY against channel_name / member_name / display label (NEVER against videoId!)
    const metas=streams.map(s=>resolveTrackMeta(s));
    const primaryNames=metas.map(m=>`${m.member_name} ${m.channel_name} ${m.label}`.toLowerCase());
    for(let i=0;i<primaryNames.length;i++){
     if(matchers.some(tok=>primaryNames[i].includes(tok)))return i;
    }
    const titles=metas.map(m=>m.title.toLowerCase());
    for(let i=0;i<titles.length;i++){
     if(matchers.some(tok=>tok.length>=2&&titles[i].includes(tok)))return i;
    }
   }
   return -1;
  }

  async function executeViewerCommand(cmd){
   if(!cmd||typeof cmd!=='object')throw new Error('invalid_command');
   const action=String(cmd.action||'').trim().toLowerCase();
   const multi=watchMode==='multi'&&streams.length>1;

   if(action==='navigate'){
    const targetPath=String(cmd.url||cmd.path||'').trim();
    if(!targetPath.startsWith('/')||targetPath.startsWith('//')||/[\r\n\t\\]/.test(targetPath)){
     throw new Error('invalid_internal_url');
    }
    saveNavMixState(equalAudioAll&&!mixerController?.hasAnySolo?.());
    setTimeout(()=>{window.location.assign(targetPath);},60);
    return {navigating_to:targetPath};
   }else if(action==='open_streams'){
    const vids=Array.isArray(cmd.video_ids)?cmd.video_ids.filter(x=>/^[A-Za-z0-9_-]{11}$/.test(String(x||''))):[];
    if(!vids.length)throw new Error('invalid_video_ids');
    const qs=new URLSearchParams();
    if(vids.length===1)qs.set('stream',vids[0]);
    else qs.set('streams',vids.join(','));
    if(cmd.day&&/^\d{4}-\d{2}-\d{2}$/.test(String(cmd.day)))qs.set('day',String(cmd.day));
    const nextUrl=`/viewer/?${qs.toString()}`;
    setTimeout(()=>{window.location.assign(nextUrl);},60);
    return {navigating_to:nextUrl,video_ids:vids};
   }else if(action==='set_main'){
    const idx=resolveTargetIndex(cmd);
    if(idx<0)throw new Error('target_not_found');
    const preserveAudio=cmd.follow_audio===false;
    lockedIndex=cmd.pin===false?null:idx;
    setPrimary(idx,{preserveAudio});
    if(layout==='grid24'&&grid24Controller?.promoteVideo&&streams[idx]){
     grid24Controller.promoteVideo(streams[idx].videoId);
    }
    if(!preserveAudio&&multi&&mixerController&&streams[idx]){
     try{mixerController.listenOnly(streams[idx].videoId);}catch{}
     saveNavMixState(false);
    }
    startCarousel();
   }else if(action==='set_volume'){
    const idx=resolveTargetIndex(cmd);
    if(idx<0)throw new Error('target_not_found');
    const vid=streams[idx].videoId;
    const vol=Math.max(0,Math.min(100,Math.round(Number(cmd.volume))));
    if(multi&&mixerController){
     if(vol>0&&cmd.unmute!==false){
      try{mixerController.setIsolatedMute(vid,false);}catch{}
     }
     mixerController.setTrackBase(vid,vol,{preserveMix:true});
    }else if(players[idx]){
     if(vol>0&&cmd.unmute!==false)try{players[idx].unMute();}catch{}
     try{players[idx].setVolume(vol);}catch{}
    }
   }else if(action==='adjust_volume'){
    const idx=resolveTargetIndex(cmd);
    if(idx<0)throw new Error('target_not_found');
    const vid=streams[idx].videoId;
    const delta=Math.round(Number(cmd.delta||0));
    if(multi&&mixerController){
     const cur=Number(mixerController.getTrackState(vid)?.base ?? 100);
     const nextVol=Math.max(0,Math.min(100,cur+delta));
     if(nextVol>0&&delta>0){
      try{mixerController.setIsolatedMute(vid,false);}catch{}
     }
     mixerController.setTrackBase(vid,nextVol,{preserveMix:true});
    }else if(players[idx]){
     const cur=Number(players[idx].getVolume?.() ?? 100);
     const nextVol=Math.max(0,Math.min(100,cur+delta));
     try{players[idx].setVolume(nextVol);}catch{}
    }
   }else if(action==='set_muted'){
    const idx=resolveTargetIndex(cmd);
    if(idx<0)throw new Error('target_not_found');
    const vid=streams[idx].videoId;
    const muted=Boolean(cmd.muted);
    if(multi&&mixerController){
     if(!muted&&mixerController.hasAnySolo?.()&&!mixerController.getTrackState(vid)?.solo){
      equalAudioAll=true;
      try{mixerController.clearAllSolo();}catch{}
     }else if(!muted&&!equalAudioAll&&idx!==audioMaster){
      equalAudioAll=true;
      try{mixerController.clearAllSolo?.();}catch{}
      saveNavMixState(true);
     }
     mixerController.setIsolatedMute(vid,muted);
     try{mixerController.applyAllOutputs?.();}catch{}
    }else if(players[idx]){
     if(muted)players[idx].mute();else players[idx].unMute();
    }
   }else if(action==='listen_only'){
    const idx=resolveTargetIndex(cmd);
    if(idx<0)throw new Error('target_not_found');
    if(multi&&mixerController){
     mixerController.listenOnly(streams[idx].videoId);
     saveNavMixState(false);
    }else if(players[idx]){
     try{players[idx].unMute();}catch{}
    }
   }else if(action==='reload_stream'){
    if(cmd.all&&!cmd.video_id&&!cmd.member&&!Number.isInteger(cmd.index)){
     streams.forEach((_,i)=>{
      if(!focusConcealsIndex(i))reloadPlayerAt(i);
     });
    }else{
     const idx=resolveTargetIndex(cmd);
     if(idx<0)throw new Error('target_not_found');
     reloadPlayerAt(idx);
    }
   }else if(action==='mix_audio'){
    if(Number.isFinite(Number(cmd.master_volume))&&mixerController?.setMasterVolume){
     mixerController.setMasterVolume(Math.max(0,Math.min(100,Math.round(Number(cmd.master_volume)))));
    }
    const defVol=Number.isFinite(Number(cmd.default_volume))?Math.max(0,Math.min(100,Math.round(Number(cmd.default_volume)))):35;
    if(multi&&mixerController){
     equalAudioAll=true;
     equalAudioMutedIds.clear();
     // Clear any existing Solo locks first so non-solo tracks are NOT forced to output=0
     try{mixerController.handleExternalEqualModeChange(true);}catch{
      try{mixerController.clearAllSolo?.();}catch{}
     }
     // Unmute all and apply default volume first
     for(const s of streams){
      try{mixerController.setIsolatedMute(s.videoId,false);}catch{}
      try{mixerController.setTrackBase(s.videoId,defVol,{preserveMix:true});}catch{}
     }
     // Apply per-member overrides
     for(const ov of (Array.isArray(cmd.overrides)?cmd.overrides:[])){
      const idx=resolveTargetIndex(ov);
      if(idx<0)continue;
      const vid=streams[idx].videoId;
      if(typeof ov.muted==='boolean'){
       try{mixerController.setIsolatedMute(vid,ov.muted);}catch{}
      }
      if(Number.isFinite(Number(ov.volume))){
       const v=Math.max(0,Math.min(100,Math.round(Number(ov.volume))));
       if(v>0&&ov.muted!==true)try{mixerController.setIsolatedMute(vid,false);}catch{}
       try{mixerController.setTrackBase(vid,v,{preserveMix:true});}catch{}
      }
     }
     try{mixerController.applyAllOutputs?.();}catch{}
     renderControls();
     saveNavMixState(true);
    }
   }else if(action==='set_master_volume'){
    const vol=Math.max(0,Math.min(100,Math.round(Number(cmd.volume))));
    if(mixerController?.setMasterVolume)mixerController.setMasterVolume(vol);
    const applyNow=()=>{
     if(watchMode==='multi'&&streams.length>1&&mixerController){
      for(let i=0;i<streams.length;i++){
       const p=players[i];
       if(!p||typeof p.setVolume!=='function')continue;
       const card=playerCards[i];
       const concealed=focusConcealsIndex(i)||(layout==='grid24'&&card&&!card.classList.contains('grid24-cell'));
       if(concealed)continue;
       const out=Number(mixerController.getOutputForIndex?.(i));
       const targetVol=Number.isFinite(out)?out:vol;
       try{
        p.setVolume(targetVol);
        if(targetVol>0&&p.isMuted?.()!==false)p.unMute?.();
        else if(targetVol===0&&p.isMuted?.()!==true)p.mute?.();
       }catch{}
      }
     }else{
      const p=players[primaryIndex]||players[0];
      if(p&&typeof p.setVolume==='function'){
       try{
        p.setVolume(vol);
        if(vol>0&&p.isMuted?.()!==false)p.unMute?.();
        else if(vol===0&&p.isMuted?.()!==true)p.mute?.();
       }catch{}
      }
     }
    };
    applyNow();
    setTimeout(applyNow,150);
   }else if(action==='play_all'){
    playViewerAll();
    await new Promise(r=>setTimeout(r,650));
    const snap=buildViewerSnapshot();
    if(snap.autoplay_blocked){
     return {
      ...snap,
      warning:'autoplay_blocked',
      autoplay_blocked:true,
      hint:'瀏覽器因未偵測到使用者點擊手勢而阻擋含聲音自動播放，請使用者點一下畫面開始播放。',
     };
    }
    return snap;
   }else if(action==='pause_all'){
    pauseViewerAll();
   }else if(action==='resume_carousel'){
    lockedIndex=null;
    const idx=resolveTargetIndex(cmd);
    if(idx>=0)setPrimary(idx,{preserveAudio:true});
    startCarousel();
   }else if(action==='set_carousel'){
    if(typeof cmd.enabled==='boolean'){
     carousel.checked=cmd.enabled;
     lockedIndex=cmd.enabled?null:primaryIndex;
     carousel.dispatchEvent(new Event('change'));
    }
    if(Number.isFinite(Number(cmd.interval_seconds))&&carouselInterval){
     const iv=Math.max(10,Math.min(60,Math.round(Number(cmd.interval_seconds))));
     carouselInterval.value=String(iv);
     carouselInterval.dispatchEvent(new Event('input'));
    }
    startCarousel();
   }else if(action==='set_layout'){
    const rawLay=String(cmd.layout||'').trim().toLowerCase();
    const lay=rawLay.startsWith('grid24:')?rawLay.slice(7):rawLay;
    if(streams.length>1&&watchMode!=='multi'){
     switchWatchMode('multi');
    }
    let preferredVids=null;
    if(Array.isArray(cmd.members)&&cmd.members.length){
     preferredVids=[];
     for(const m of cmd.members){
      const s=String(m||'').trim();
      const idx=/^[A-Za-z0-9_-]{11}$/.test(s)
       ? resolveTargetIndex({video_id:s})
       : resolveTargetIndex({member:s});
      if(idx>=0&&streams[idx]?.videoId&&!preferredVids.includes(streams[idx].videoId)){
       preferredVids.push(streams[idx].videoId);
      }
     }
    }
    if(['primary','equal','focus','grid24'].includes(lay)){
     setLayoutPreset(lay);
     if(lay==='grid24'&&preferredVids&&preferredVids.length&&grid24Controller?.applyPreset){
      grid24Controller.applyPreset(grid24Controller.getActivePreset?.()||'auto',preferredVids);
      updateUrl();
     }
    }else if(GRID24_PRESET_ID_SET.has(lay)){
     if(layout!=='grid24'||!grid24Controller?.isActive?.()){
      setLayoutPreset('grid24');
     }
     if(!grid24Controller?.isActive?.()){
      throw new Error('grid24_unavailable_in_current_viewport');
     }
     grid24Controller.applyPreset(lay,preferredVids);
     if(preferredVids&&preferredVids.length){
      const firstIdx=streams.findIndex(s=>s.videoId===preferredVids[0]);
      if(firstIdx>=0)primaryIndex=firstIdx;
     }
     updateUrl();
    }else{
     throw new Error(`invalid_layout:${lay}`);
    }
   }else if(action==='set_immersive'){
    const on=Boolean(cmd.enabled);
    document.body.classList.toggle('immersive',on);
    if(fullscreenButton)fullscreenButton.textContent=on?'退出沉浸模式':'沉浸模式';
    if(!on&&document.fullscreenElement){try{await document.exitFullscreen();}catch{}}
    if(on&&!sidebarHidden)flashImmersiveBar(2600);
    repinPttAfterLayout?.({force:true});
   }else if(action==='set_ptt_font_size'){
    const sz=Math.max(12,Math.min(26,Math.round(Number(cmd.size)||14)));
    if(pttFontSize){
     pttFontSize.value=String(sz);
     pttFontSize.dispatchEvent(new Event('input'));
    }
   }else if(action==='set_subtitle'){
    viewerSubtitleMutedByKey=!Boolean(cmd.enabled);
    if(viewerSubtitleMutedByKey)clearViewerLocalSubtitleOverlays();
    flashViewerKeyHud?.(!viewerSubtitleMutedByKey?'💬 字幕：開啟':'💬 字幕：關閉');
   }else if(action==='seek'){
    const sec=Math.max(0,Number(cmd.seconds||0));
    const hasExplicitTarget=Boolean(cmd.video_id||cmd.member||cmd.index!==undefined);
    let idx=hasExplicitTarget?resolveTargetIndex(cmd):-1;
    if(hasExplicitTarget&&idx<0)throw new Error('target_not_found');
    if(idx<0){
     const g24MainVid=layout==='grid24'?grid24Controller?.getMainVideoId?.():null;
     const g24Idx=g24MainVid?streams.findIndex(s=>s.videoId===g24MainVid):-1;
     idx=g24Idx>=0?g24Idx:(primaryIndex>=0&&primaryIndex<streams.length?primaryIndex:0);
    }
    const shouldPlay=cmd.autoplay!==false;
    const syncAll=typeof cmd.sync_all==='boolean'?cmd.sync_all:!hasExplicitTarget;
    const targetIndices=[];
    if(syncAll&&streams.length>1){
     for(let i=0;i<streams.length;i++){
      const card=playerCards[i];
      const isVisible=Boolean(card&&!card.hidden&&!focusConcealsIndex(i)&&(layout!=='grid24'||card.classList.contains('grid24-cell')));
      if(i===idx||isVisible)targetIndices.push(i);
     }
    }else{
     targetIndices.push(idx);
    }
    // Compute optional per-stream start offset when archive/collab start timestamps exist
    const refStartMs=Number(Date.parse(streamCatalogRow(streams[idx])?.actual_start||''));
    let seekedCount=0;
    for(const ti of targetIndices){
     const p=players[ti];
     const vid=streams[ti]?.videoId;
     if(!p||!vid)continue;
     let tSec=sec;
     if(ti!==idx&&Number.isFinite(refStartMs)){
      const sStartMs=Number(Date.parse(streamCatalogRow(streams[ti])?.actual_start||''));
      if(Number.isFinite(sStartMs)){
       tSec=Math.max(0,sec+Math.round((refStartMs-sStartMs)/1000));
      }
     }
     try{
      const pst=readViewerPlayerState(p);
      if(pst===1||pst===2||pst===3){
       if(typeof p.seekTo==='function')p.seekTo(tSec,true);
       if(shouldPlay&&pst!==1&&typeof p.playVideo==='function')p.playVideo();
      }else if(shouldPlay&&typeof p.loadVideoById==='function'){
       p.loadVideoById({videoId:vid,startSeconds:tSec});
      }else if(!shouldPlay&&typeof p.cueVideoById==='function'){
       p.cueVideoById({videoId:vid,startSeconds:tSec});
      }else if(typeof p.seekTo==='function'){
       p.seekTo(tSec,true);
       if(shouldPlay&&typeof p.playVideo==='function')p.playVideo();
      }
      seekedCount+=1;
     }catch{}
    }
    if(seekedCount===0)throw new Error('no_ready_players_to_seek');
    if(typeof pttVodHasPlayed!=='undefined')pttVodHasPlayed=true;
    if(typeof syncVodPttTimeline==='function'){
     try{syncVodPttTimeline({forceFollow:true});}catch{}
     setTimeout(()=>{try{syncVodPttTimeline({forceFollow:true});}catch{}},800);
     setTimeout(()=>{try{syncVodPttTimeline({forceFollow:true});}catch{}},1800);
    }
   }else if(action==='set_sidebar'){
    const p=String(cmd.panel||'').toLowerCase();
    userManuallyToggledSidebar=true;
    if(p==='hidden'){setSidebarHidden(true);}
    else{
     setSidebarHidden(false);
     if(p==='transcript'){if(!transcriptMode)setTranscriptMode(true);}
     else{if(transcriptMode)setTranscriptMode(false);userManuallyPickedDiscussion=true;setDiscussionSource(p);}
    }
   }else{
    throw new Error(`unsupported_action:${action}`);
   }
   return buildViewerSnapshot();
  }

  window.HoloViewerControl={
   getState:buildViewerSnapshot,
   execute:executeViewerCommand,
   navigate:(url)=>executeViewerCommand({action:'navigate',url}),
   openStreams:(videoIds,day)=>executeViewerCommand({
    action:'open_streams',
    video_ids:Array.isArray(videoIds)?videoIds:[videoIds],
    ...(day?{day}:{}),
   }),
   setMain:(memberOrId,followAudio=true)=>executeViewerCommand(
    /^[A-Za-z0-9_-]{11}$/.test(String(memberOrId||''))
     ? {action:'set_main',video_id:memberOrId,follow_audio:followAudio}
     : {action:'set_main',member:String(memberOrId||''),follow_audio:followAudio}
   ),
   setVolume:(memberOrId,volume)=>executeViewerCommand(
    /^[A-Za-z0-9_-]{11}$/.test(String(memberOrId||''))
     ? {action:'set_volume',video_id:memberOrId,volume}
     : {action:'set_volume',member:String(memberOrId||''),volume}
   ),
   adjustVolume:(memberOrId,delta)=>executeViewerCommand(
    /^[A-Za-z0-9_-]{11}$/.test(String(memberOrId||''))
     ? {action:'adjust_volume',video_id:memberOrId,delta}
     : {action:'adjust_volume',member:String(memberOrId||''),delta}
   ),
   mixAudio:(defaultVolume=35,overrides=[])=>executeViewerCommand({action:'mix_audio',default_volume:defaultVolume,overrides}),
   reloadStream:(target)=>executeViewerCommand(Object.assign({action:'reload_stream'},target&&typeof target==='object'?target:{all:true})),
   listenOnly:(memberOrId)=>executeViewerCommand(
    /^[A-Za-z0-9_-]{11}$/.test(String(memberOrId||''))
     ? {action:'listen_only',video_id:memberOrId}
     : {action:'listen_only',member:String(memberOrId||'')}
   ),
   playAll:()=>executeViewerCommand({action:'play_all'}),
   pauseAll:()=>executeViewerCommand({action:'pause_all'}),
   setLayout:(layout)=>executeViewerCommand({action:'set_layout',layout}),
  };

  // Lightweight authenticated WebSocket bridge for HTTP /ai/v1/viewer/command
  let ws=null,reconnectTimer=null,stateTimer=null,retryMs=3000,shouldConnect=false,lastStateJson='';
  function sendState(force=false){
   if(!ws||ws.readyState!==1)return;
   const snap=buildViewerSnapshot();
   const s=JSON.stringify(snap);
   if(!force&&s===lastStateJson)return;
   lastStateJson=s;
   try{ws.send(JSON.stringify({type:'state',state:snap}));}catch{}
  }
  function teardownWs(){
   if(reconnectTimer){clearTimeout(reconnectTimer);reconnectTimer=null;}
   if(stateTimer){clearInterval(stateTimer);stateTimer=null;}
   if(ws){try{ws.close(1000,'logout_or_unload');}catch{}ws=null;}
  }
  function connectWs(){
   if(!shouldConnect||ws)return;
   const proto=location.protocol==='https:'?'wss:':'ws:';
   try{
    const sock=new WebSocket(`${proto}//${location.host}/ai/v1/viewer/ws?v=20261228-nav2&caps=navigate`);
    ws=sock;
    sock.addEventListener('open',()=>{
     retryMs=3000;
     sendState(true);
     setTimeout(()=>sendState(true),1200);
     setTimeout(()=>sendState(true),3000);
     if(!stateTimer){
      stateTimer=setInterval(()=>{if(document.visibilityState!=='hidden')sendState(false);},6000);
     }
    });
    sock.addEventListener('message',async ev=>{
     let msg;try{msg=JSON.parse(ev.data);}catch{return;}
     if(msg?.type==='ai_ctrl_command'&&msg.command){
      const cmdId=msg.command.command_id||'';
      try{
       const result=await executeViewerCommand(msg.command);
       sendState(true);
       if(sock.readyState===1){
        const ackPayload={type:'ack',command_id:cmdId,ok:true};
        if(result&&result.warning)ackPayload.warning=result.warning;
        if(result&&result.autoplay_blocked)ackPayload.autoplay_blocked=true;
        if(result&&result.hint)ackPayload.hint=result.hint;
        sock.send(JSON.stringify(ackPayload));
       }
       setTimeout(()=>sendState(true),350);
      }catch(err){
       if(sock.readyState===1)sock.send(JSON.stringify({type:'ack',command_id:cmdId,ok:false,error:String(err?.message||err)}));
      }
     }
    });
    sock.addEventListener('close',()=>{
     if(ws===sock)ws=null;
     if(stateTimer){clearInterval(stateTimer);stateTimer=null;}
     if(shouldConnect){
      reconnectTimer=setTimeout(()=>{reconnectTimer=null;connectWs();},retryMs);
      retryMs=Math.min(30000,Math.round(retryMs*1.6));
     }
    });
    sock.addEventListener('error',()=>{try{sock.close();}catch{}});
   }catch{ws=null;}
  }
  const syncAuth=st=>{
   const authed=Boolean(st?.authenticated);
   shouldConnect=authed;
   if(authed)connectWs();else teardownWs();
  };
  if(window.HoloUser){
   syncAuth(window.HoloUser.getState?.());
   window.HoloUser.subscribe?.(syncAuth);
  }
  window.addEventListener('beforeunload',teardownWs);
 })();
 openIndependentControls=controls.open;
 const directControls=document.getElementById('viewerIndependentControls');
 if(directControls){
  directControls.hidden=window.HOLOVIEWER_AGENT_FLAGS?.showHumanButtons!==true;
  directControls.addEventListener('click',()=>controls.open(document));
 }
 void controls.register(window.document);
}
carousel.checked=currentLayoutPreset()!=='equal';
renderShell();
applyModeClass();
startCarousel();
startViewerLocalSubtitleLoop();

function tryMountPlayers(){
 if(!viewerReadyForPlayers||!window.YT?.Player)return;
 mountPlayers();
}
function applyStashedStreamMeta(){
 let changed=false;
 try{
  const handoff=JSON.parse(sessionStorage.getItem('hv_instant_handoff_v1')||'null');
  if(handoff&&typeof handoff==='object'&&/^[A-Za-z0-9_-]{11}$/.test(String(handoff.video_id||''))){
   const prev=JSON.parse(sessionStorage.getItem('holoviewer-stream-meta')||'{}');
   const merged=prev&&typeof prev==='object'?{...prev}:{};
   merged[handoff.video_id]={...(merged[handoff.video_id]||{}),...handoff,channel_title:handoff.channel_name||handoff.channel_title||''};
   sessionStorage.setItem('holoviewer-stream-meta',JSON.stringify(merged));
   if(streams.length===1&&streams[0].videoId===handoff.video_id){
    if(handoff.title&&!streams[0].title){
     streams[0].title=String(handoff.title);
     document.title=String(handoff.title)+' · HoloDocchi';
    }
    if(/^#[0-9a-fA-F]{6}$/.test(String(handoff.member_accent||''))){
     document.documentElement.style.setProperty('--viewer-handoff-accent',String(handoff.member_accent));
    }
   }
  }
 }catch{}
 try{
  const raw=JSON.parse(sessionStorage.getItem('holoviewer-stream-meta')||'null');
  if(!raw||typeof raw!=='object')return false;
  const byId=new Map(catalogRows.map(row=>[String(row?.video_id||''),row]));
  streams.forEach((stream,index)=>{
   const row=raw[stream.videoId];
   if(!row||typeof row!=='object')return;
   if(!byId.has(stream.videoId)){catalogRows.push(row);byId.set(stream.videoId,row)}
   const label=catalogName(row);
   if(label&&label!==stream.videoId&&(!stream.label||stream.label===stream.videoId)){
    stream.label=label;changed=true;
    const labelEl=playerCards[index]?.querySelector('.player-label');
    if(labelEl)labelEl.textContent=playerDisplayLabel(stream);
   }
   if(!stream.channelId&&row.channel_id){stream.channelId=String(row.channel_id);changed=true}
   const avatar=safeAvatar(row.avatar_url);
   if(!stream.avatarUrl&&avatar){stream.avatarUrl=avatar;changed=true}
  });
 }catch{}
 if(changed)renderControls();
 return changed;
}
async function hydrateVodStreamMetadata(){
 const missing=streams.filter(s=>!s.avatarUrl||!s.channelId||!s.label||s.label===s.videoId);
 if(!missing.length)return;
 const missingIds=new Set(missing.map(s=>s.videoId));
 const rowById=new Map(catalogRows.map(row=>[String(row?.video_id||''),row]));
 // 1. Resolve video -> channel_id/channel_name from static monthly YouTube JSONs when available.
 const ytBase=String(window.HOLOVIEWER_CONFIG?.youtubeStaticBase||'').replace(/\/$/,'');
 if(ytBase&&/^https:\/\//.test(ytBase)){
  const months=new Set();
  if(/^\d{4}-\d{2}/.test(collabDay))months.add(collabDay.slice(0,7));
  for(const win of archiveWindows.values()){
   const day=taipeiDayForDate(win?.start);
   if(/^\d{4}-\d{2}/.test(day))months.add(day.slice(0,7));
  }
  if(!months.size)months.add(taipeiDay().slice(0,7));
  try{
   if(!staticVodMetaIndexPromise){
    staticVodMetaIndexPromise=fetch(ytBase+'/youtube/v1/manifest.json',{mode:'cors',credentials:'omit',headers:{Accept:'application/json'}})
     .then(r=>r.ok?r.json():null).catch(()=>null);
   }
   const manifest=await staticVodMetaIndexPromise;
   const entries=(Array.isArray(manifest?.months)?manifest.months:[]).filter(m=>months.has(String(m?.month||'')));
   await Promise.all(entries.map(async entry=>{
    const path=String(entry?.path||'').replace(/^\/+/,'');
    if(!path.startsWith('youtube/v1/'))return;
    try{
     const res=await fetch(ytBase+'/'+path,{mode:'cors',credentials:'omit',headers:{Accept:'application/json'}});
     if(!res.ok)return;
     const payload=await res.json();
     for(const row of Array.isArray(payload?.videos)?payload.videos:[]){
      const id=String(row?.video_id||'');
      if(missingIds.has(id))rowById.set(id,{...(rowById.get(id)||{}),...row});
     }
    }catch{}
   }));
  }catch{}
 }
 // 2. Hydrate canonical channel profiles (avatar_url + member_accent) from static snapshot first, falling back to API only for unknown IDs.
 const channelIds=[...new Set(streams.map(s=>String(s.channelId||rowById.get(s.videoId)?.channel_id||'')).filter(id=>/^UC[A-Za-z0-9_-]{22}$/.test(id)))];
 const profiles=new Map();
 if(channelIds.length){
  try{
   const staticProfiles=await loadStaticChannelProfilesMap();
   for(const cid of channelIds){
    const p=staticProfiles.get(cid);
    if(p)profiles.set(cid,p);
   }
  }catch{}
  const missingIds=channelIds.filter(id=>!profiles.has(id));
  if(missingIds.length&&API_BASE&&/^https:\/\//.test(API_BASE)){
   try{
    const q=new URLSearchParams();
    missingIds.slice(0,100).forEach(id=>q.append('id',id));
    const data=await api('/v1/channels/profiles?'+q.toString());
    for(const p of Array.isArray(data?.profiles)?data.profiles:[]){
     const cid=String(p?.channel_id||'');
     if(cid&&(p.channel_name||p.display_name||p.avatar_url))profiles.set(cid,p);
    }
   }catch{}
  }
 }
 let updated=false;
 streams.forEach((stream,index)=>{
  const row=rowById.get(stream.videoId);
  const cid=String(stream.channelId||row?.channel_id||'');
  const profile=profiles.get(cid)||null;
  const merged={
   ...(row||{}),
   video_id:stream.videoId,
   channel_id:cid,
   channel_name:profile?.channel_name||profile?.channel_title||row?.channel_name||row?.channel_title||'',
   channel_title:profile?.channel_title||profile?.channel_name||row?.channel_title||row?.channel_name||'',
   avatar_url:profile?.avatar_url||row?.avatar_url||'',
   member_accent:profile?.member_accent||row?.member_accent||'',
   member_accent_dual:Array.isArray(profile?.member_accent_dual)&&profile.member_accent_dual.length?profile.member_accent_dual:(row?.member_accent_dual||[]),
   support_mode:profile?.support_mode||row?.support_mode||''
  };
  if(cid||merged.avatar_url||merged.channel_name){
   const idx=catalogRows.findIndex(r=>String(r?.video_id||'')===stream.videoId);
   if(idx>=0)catalogRows[idx]=merged;
   else catalogRows.push(merged);
  }
  const nextLabel=catalogName(merged);
  if(nextLabel&&nextLabel!==stream.videoId&&(!stream.label||stream.label===stream.videoId)){
   stream.label=nextLabel;updated=true;
   const labelEl=playerCards[index]?.querySelector('.player-label');
   if(labelEl)labelEl.textContent=playerDisplayLabel(stream);
  }
  if(!stream.channelId&&cid){stream.channelId=cid;updated=true}
  if(!stream.title&&merged.title){stream.title=String(merged.title)}
  if(!stream.channelName&&merged.channel_name){stream.channelName=String(merged.channel_name)}
  const nextAvatar=safeAvatar(merged.avatar_url);
  if(!stream.avatarUrl&&nextAvatar){stream.avatarUrl=nextAvatar;updated=true}
  if(stream.channelId){
   window.HoloUser?.trackVideoMeta?.(stream.videoId,{
    channel_id:stream.channelId,
    channel_name:stream.channelName||stream.label||'',
    video_title:stream.title||''
   });
  }
 });
 if(updated){renderControls();relayController?.render?.();}
}
async function hydrateStreamFromPlayerData(index,player){
 const stream=streams[index];
 if(!stream)return;
 let author='',videoTitle='';
 try{
  const vd=player?.getVideoData?.();
  author=String(vd?.author||'').trim();
  videoTitle=String(vd?.title||'').trim();
 }catch{}
 if(videoTitle&&!stream.title)stream.title=videoTitle;
 if(stream.channelId){
  window.HoloUser?.trackVideoMeta?.(stream.videoId,{
   channel_id:stream.channelId,
   channel_name:stream.channelName||stream.label||author,
   video_title:stream.title||videoTitle
  });
 }
 if(stream.avatarUrl&&stream.channelId)return;
 if(!author)return;
 const norm=s=>String(s||'').trim().toLowerCase();
 const target=norm(author);
 try{
  const staticProfiles=await loadStaticChannelProfilesMap();
  let matched=null;
  for(const p of staticProfiles.values()){
   if(norm(p?.channel_name)===target||norm(p?.display_name)===target||norm(p?.channel_title)===target){
    matched=p;
    break;
   }
  }
  let changed=false;
  if((!stream.label||stream.label===stream.videoId)&&author){
   stream.label=matched?.display_name||matched?.channel_name||author;
   const labelEl=playerCards[index]?.querySelector('.player-label');
   if(labelEl)labelEl.textContent=playerDisplayLabel(stream);
   changed=true;
  }
  if(matched){
   const cid=String(matched.channel_id||'');
   if(!stream.channelId&&cid){stream.channelId=cid;changed=true;}
   if(!stream.channelName){stream.channelName=String(matched.display_name||matched.channel_name||author);}
   const nextAvatar=safeAvatar(matched.avatar_url);
   if(!stream.avatarUrl&&nextAvatar){stream.avatarUrl=nextAvatar;changed=true;}
   if(stream.channelId){
    window.HoloUser?.trackVideoMeta?.(stream.videoId,{
     channel_id:stream.channelId,
     channel_name:stream.channelName||stream.label||author,
     video_title:stream.title||videoTitle
    });
   }
  }
  if(changed){renderControls();relayController?.render?.();}
 }catch{}
}
if(window.HoloViewerRelayUI&&initialRelayIds.length){
 relayController=window.HoloViewerRelayUI.createController({
  initialRelayParams:initialRelayIds,
  explicitStreamId:explicitRelayStreamId,
  barEl:viewerRelayBar,
  getCatalogRows:()=>catalogRows,
  getCatalogMap:()=>readBootCatalogMap(),
  getStreamMeta:vid=>{
   const row=catalogRows.find(r=>String(r?.video_id||'')===vid);
   if(row)return {label:catalogName(row),channelName:String(row.channel_name||row.channel_title||''),title:String(row.title||''),avatarUrl:row.avatar_url||'',accent:row.member_accent||''};
   try{
    const stashed=JSON.parse(sessionStorage.getItem('holoviewer-stream-meta')||'{}')[vid];
    if(stashed)return {label:catalogName(stashed),channelName:String(stashed.channel_name||stashed.channel_title||''),title:String(stashed.title||''),avatarUrl:stashed.avatar_url||'',accent:stashed.member_accent||''};
   }catch{}
   return null;
  },
  getPrimaryPlayerState:()=>readViewerPlayerState(players[primaryIndex]||players[0]),
  playPrimaryPlayer:()=>{try{(players[primaryIndex]||players[0])?.playVideo?.()}catch{}},
  refreshCatalog:()=>loadCatalog({silent:true,force:true}),
  onSwitchVideo:(vid,row,opts)=>switchSingleStreamInPlace(vid,row,opts),
  onTrayVisibilityChange:syncViewerExternalTray
 });
}
window.HoloViewerApplyLaunchShare=function(shared){
 if(!shared)return;
 if(shared.kind==='single'&&shared.videoId){
  if(relayController?.isActive?.()){relayController.destroy();relayController=null;if(viewerRelayBar)viewerRelayBar.hidden=true;syncViewerExternalTray();}
  switchSingleStreamInPlace(shared.videoId,{video_id:shared.videoId,title:shared.videoId},{preserveMute:true,autoplay:true});
  return;
 }
 if(shared.kind==='unmatched'){
  if(relayController?.isActive?.()){relayController.destroy();relayController=null;if(viewerRelayBar)viewerRelayBar.hidden=true;syncViewerExternalTray();}
  destroyPlayers();
  streams.splice(0,streams.length);
  shareTargetFallbackState=shared.raw||{};
  renderShell();
  return;
 }
 if(shared.href)location.href=shared.href;
};
window.HoloViewerApplyLaunchUrl=function(targetUrlObj){
 if(!targetUrlObj)return;
 const sp=targetUrlObj.searchParams;
 const singleVid=extractStreamIdParam(sp.get('stream')||sp.get('v')||'');
 if(singleVid&&!sp.has('streams')&&!sp.has('relay')&&!sp.has('grid')){
  if(relayController?.isActive?.()){relayController.destroy();relayController=null;if(viewerRelayBar)viewerRelayBar.hidden=true;syncViewerExternalTray();}
  switchSingleStreamInPlace(singleVid,{video_id:singleVid,title:singleVid},{preserveMute:true,autoplay:true});
  return;
 }
 const dest=`${targetUrlObj.pathname}${targetUrlObj.search}${targetUrlObj.hash}`;
 if(dest!==`${location.pathname}${location.search}${location.hash}`)location.href=dest;
};
(async()=>{
 applyStashedStreamMeta();
 relayController?.render?.();
 if(!archiveVodEntry||relayController?.isActive?.()){
  await loadCatalog();
  if(streams.some(s=>!s.avatarUrl||!s.label||s.label===s.videoId)){
   void hydrateVodStreamMetadata();
  }
 }else{
  liveRail.hidden=true;
  void hydrateVodStreamMetadata();
 }
 await initCollabManager();
 viewerReadyForPlayers=true;
 tryMountPlayers();
 await resolvePrimaryPtt();
 refreshVodMusicSetlist();
})();
const pttPollTimer=setInterval(()=>{if(!document.hidden)loadPtt()},PTT_POLL_MS);
const catalogPollTimer=setInterval(()=>{
 if(!document.hidden&&!archiveVodEntry)void loadCatalog({silent:true});
},CATALOG_REFRESH_INTERVAL_MS);
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&!archiveVodEntry&&lastCatalogFetchAt>0&&Date.now()-lastCatalogFetchAt>=CATALOG_VISIBLE_STALE_MS){
  void loadCatalog({silent:true});
 }
});

if(window.YT?.Player)tryMountPlayers();
else window.onYouTubeIframeAPIReady=tryMountPlayers;

document.getElementById('viewerImmersiveToggleStack')?.addEventListener('click',()=>{
 if(watchMode==='multi'&&streams.length===2){
  setLayoutPreset(layout==='stack'?'equal':'stack');
 }
});

(function initMobileViewerChromeAutoCollapse(){
 const mq=window.matchMedia?.('(max-width: 760px)');
 const toggleBtn=document.getElementById('mobileChromeToggle');
 const pttHeading=document.querySelector('.ptt-heading');
 const bottomDock=document.querySelector('.mobile-bottom-dock');
 if(!mq)return;
 let collapseTimer=0;
 const IDLE_MS=3500;
 function pinFeedIfFollowing(){
  if(!pttFeed||!pttFollowing||pttPanel?.hidden)return;
  requestAnimationFrame(()=>{
   if(pttFollowing&&pttFeed){
    pttFeed.scrollTop=pttFeed.scrollHeight;
    if(pttNewest)pttNewest.hidden=true;
   }
  });
 }
 function setCollapsed(collapsed){
  if(!mq.matches){
   document.body.classList.remove('mobile-chrome-collapsed');
   return;
  }
  document.body.classList.toggle('mobile-chrome-collapsed',Boolean(collapsed));
  pinFeedIfFollowing();
 }
 function scheduleCollapse(){
  clearTimeout(collapseTimer);
  if(!mq.matches)return;
  collapseTimer=setTimeout(()=>setCollapsed(true),IDLE_MS);
 }
 function expandTemporarily(){
  setCollapsed(false);
  scheduleCollapse();
 }
 if(toggleBtn){
  toggleBtn.addEventListener('click',event=>{
   event.stopPropagation();
   expandTemporarily();
  });
 }
 [pttHeading,bottomDock].forEach(el=>{
  if(!el)return;
  el.addEventListener('pointerdown',()=>scheduleCollapse(),{passive:true});
  el.addEventListener('input',()=>scheduleCollapse(),{passive:true});
  el.addEventListener('change',()=>scheduleCollapse(),{passive:true});
 });
 if(pttFeed){
  pttFeed.addEventListener('pointerdown',()=>{
   if(mq.matches&&!document.body.classList.contains('mobile-chrome-collapsed')){
    clearTimeout(collapseTimer);
    setCollapsed(true);
   }
  },{passive:true});
 }
 if(window.visualViewport){
  window.visualViewport.addEventListener('resize',()=>{
   if(mq.matches)pinFeedIfFollowing();
  });
 }
 mq.addEventListener?.('change',event=>{
  if(!event.matches){
   clearTimeout(collapseTimer);
   document.body.classList.remove('mobile-chrome-collapsed');
  }else{
   scheduleCollapse();
  }
 });
 if(mq.matches)scheduleCollapse();
})();
