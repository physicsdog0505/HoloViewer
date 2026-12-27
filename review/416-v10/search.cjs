const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const file=n=>fs.readFileSync('site/assets/'+n+'.js','utf8');
const app=file('app'),viewer=file('viewer-standalone');
function cut(a,b,text=app){
 const i=text.indexOf(a),j=text.indexOf(b,i);
 assert(i>=0&&j>i,a);return text.slice(i,j)
}
const helpers=[
 cut('const PTT_ARCHIVE_ANCHOR=', 'async function resolveVideoMetadata'),
 cut('function standaloneViewerUrl(', 'function openStandaloneViewer('),
 cut('function homeLifecycleBucket(', 'const HOME_TAIPEI_DAY_FORMATTER'),
 cut('function homeTodayLifecycleBucket(', 'function homeCard('),
 cut('function normalizeHistorySearchText(', 'function historyQuery('),
 cut('function historyAliasIndex(', 'function parseHistorySearchQuery('),
 cut('function collabEventStreams(', 'function collabEventMap(')
].join('\n');
const registry=JSON.parse(fs.readFileSync('site/data/search/member-aliases.v1.json','utf8'));
const aliases=['35','大小姐','486','兔子'];
const members=aliases.map(n=>registry.members.find(m=>m.aliases.some(x=>x.value===n)));
const rows=members.map((m,i)=>({video_id:String(i).repeat(11),channel_name:m.canonical_name,
 channel_id:m.channel_id,title:i<2?'APEX':'Minecraft',lifecycle_state:'live',
 actual_start:'2026-12-20T10:00:00Z',actual_end:'2026-12-20T12:00:00Z'}));
const [a,b,c,d]=rows.map(t=>t.video_id);
const events=[{label:'A',streams:rows.slice(0,2)},{label:'B',streams:rows.slice(2)}];
const tools={};
const env={crypto:require('node:crypto').webcrypto,structuredClone,URL,URLSearchParams,location:{origin:'https://localhost'},
 document:{getElementById:()=>null,modelContext:{registerTool:async t=>{tools[t.name]=t}}},
 homeCatalogRows:rows,api:async()=>({schema_version:'public-experience-v1',kind:'collab',events}),
 requestHomeCatalogRows:async()=>rows,loadHistoryMemberAliases:async()=>registry,taipeiDay:()=>'2026-12-26',
 loadYoutubeHistorySearchMonth:async()=>({items:rows}),loadVodSubtitleAvailabilityIndex:async()=>({available:true,ids:new Set([b])}),
 HOLOVIEWER_DAILY_DIGEST:{fetchMonthArtifact:async()=>({days:{'2026-12-20':{}}})},
 HOLOVIEWER_DIGEST_COLLAB:{deriveDigestCollabEvents:()=>events}};
env.window=env;
vm.runInNewContext(file('agent-discovery')+'\n'+helpers+'\n'+app.slice(app.indexOf('// #416:')),env);
const {search,prepare}=env.HoloDocchiDiscovery;
const boot=cut('function extractStreamIdParam(','let shareTargetFallbackState',viewer)+
 cut('const rawStreamParams=[','const requestedPttMode=',viewer)+
 'output=[streams[primaryIndex].videoId,streams[audioMaster].videoId,layout,workspaceLayout]';
const start=url=>{const ctx={URL,params:new URL(url).searchParams,window:{}};vm.runInNewContext(boot,ctx);return [...ctx.output]};
const both={members:['35','百鬼']},collab={...both,mode:'collabs'},month='2026-12';
const plan=(r,ids,extra={})=>prepare({revision:r.revision,ids,...extra});
let count=0;
function ok(value,expected,label){assert.deepEqual(value,expected,label);count++;console.log('PASS',label)}
(async()=>{
 let r=await search(both);
 ok(r.total,2,'individual union');
 ok((await search({members:['Miko','大小姐']})).total,2,'real registry names');
 r=await search(collab);ok(r.total,1,'same event');
 ok(start(plan(r,[b,a],{primary:a,audio:b}).url),[a,b,'primary','focus'],'real viewer parses reversed roles');
 ok(plan(r,[b,b]).code,'invalid_selection','duplicates');
 ok(plan(r,[a,c]).code,'not_in_results','outside results');
 ok(plan(r,[a,b],{audio:c}).code,'invalid_role','unknown audio');
 ok((await search({mode:'collabs',members:['35','486']})).total,0,'simultaneous not a collab');
 r=await search({mode:'collabs',members:['35','486'],match:'any'});
 ok(r.total,2,'OR events');ok(plan(r,[a,c]).code,'different_events','no cross-event join');
 ok((await search({members:['bogus']})).code,'unknown_member','unknown alias');
 ok((await search({month:'2026-13'})).code,'invalid_query','bad month');
 ok((await search({keyword:'minecraft'})).total,2,'keyword');
 ok((await search({subtitles:'only'})).code,'history_required','history scope');
 r=await search({...collab,month});
 ok(r.total,1,'monthly events');
 const p=plan(r,[a,b],{primary:b,audio:a});
 ok(start(p.url),[b,a,'primary','focus'],'archive roles');
 ok(new URL(p.url).searchParams.get('w').split(',').length,2,'archive windows');
 r=await search({month});
 ok(new URL(plan(r,[a,b]).url).searchParams.has('w'),false,'independent archives do not activate shared timeline');
 rows[1].actual_start='2026-12-20T12:05:00Z';
 r=await search({...collab,month});
 ok(plan(r,[a,b]).code,'no_overlap','reject invalid synchronized windows');
 rows[1].actual_start=rows[0].actual_start;
 ok((await search({month,subtitles:'prefer'})).results[0].tracks[0].videoId,b,'subtitle preference');
 r=await search({month,subtitles:'only'});ok(r.total,1,'subtitle restriction');
 ok(start(plan(r,[b]).url)[0],b,'single archive boot');
 ok((await search({...collab,month,subtitles:'only'})).total,0,'subtitle cannot erase required member');
 env.loadVodSubtitleAvailabilityIndex=async()=>({available:false});
 ok((await search({month,subtitles:'only'})).code,'subtitles_unavailable','no false negative');
 ok((await search({month,subtitles:'prefer'})).subtitleIndex,'unknown','unknown fallback');
 ok(plan(r,[b]).code,'stale','revision invalidation');
 rows[0].lifecycle_state='upcoming';
 r=await search(both);ok(plan(r,[a,b]).code,'mixed_states','mixed states');
 rows[0].lifecycle_state='live';ok(plan(r,[a]).code,'stale','state changed');
 rows[0].stale=true;ok((await search({...both,status:'live'})).total,1,'stale live excluded');delete rows[0].stale;
 env.loadHistoryMemberAliases=async()=>({members:[...registry.members,{channel_id:'other',aliases:[{value:'35',strength:'strong'}]}]});
 ok((await search(both)).code,'ambiguous_member','ambiguous aliases');
 env.loadHistoryMemberAliases=async()=>registry;
 const [old,fresh]=await Promise.all([search(both),search(both)]);
 ok([old.code,fresh.code],['superseded','ok'],'concurrent requests');
 const q=JSON.parse(await tools.holodocchi_search.execute(collab));
 const link=JSON.parse(await tools.holodocchi_prepare_viewer.execute({revision:q.revision,ids:[b,a]}));
 ok(start(link.url),[b,b,'primary','focus'],'WebMCP stub to viewer');
 const extra=Array.from({length:21},(_,i)=>({...rows[0],video_id:'video'+String(i).padStart(6,'0')}));
 env.requestHomeCatalogRows=async()=>extra;
 ok((await search()).more,true,'paged result');
 ok((await search({page:2})).results.length,1,'page 2');
 env.requestHomeCatalogRows=async()=>rows;
 env.api=async()=>{throw Error('offline')};
 ok((await search(collab)).code,'source_unavailable','source failure');
 console.log(count,'tests passed');
})().catch(err=>{console.error(err);process.exitCode=1});
