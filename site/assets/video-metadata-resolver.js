'use strict';
(function(global){
 const VALID_ID=/^[A-Za-z0-9_-]{11}$/;
 function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms))}
 function retryDelaySeconds(payload){
  const raw=Number(payload?.retry_after_seconds);
  return Math.max(2,Math.min(60,Number.isFinite(raw)?raw:5));
 }
 async function readJson(response){
  try{return await response.json()}catch{return {}}
 }
 function baseOf(value){return String(value||'').replace(/\/$/,'')}
 async function fetchJson(apiBase,path,signal=null){
  const base=baseOf(apiBase);
  if(!base||!/^https:\/\//.test(base))return {status:0,payload:{error:'api_not_configured'}};
  if(signal?.aborted)return {status:0,payload:{error:'aborted'},aborted:true};
  try{
   const response=await fetch(base+path,{mode:'cors',credentials:'omit',headers:{Accept:'application/json'},...(signal?{signal}:{})});
   return {status:response.status,payload:await readJson(response)};
  }catch(error){
   if(signal?.aborted||error?.name==='AbortError')return {status:0,payload:{error:'aborted'},aborted:true};
   return {status:0,payload:{error:'transport_error'},transportError:true};
  }
 }
 let cachedManifestPromise=null;
 const cachedYearIndexPromises=new Map();

 async function loadStaticManifest(staticBase,signal=null){
  if(!cachedManifestPromise){
   cachedManifestPromise=fetchJson(staticBase,'/youtube/v1/manifest.json',null)
    .then(res=>(res.status===200&&res.payload&&res.payload.schema_version===1?res.payload:null))
    .catch(()=>null);
  }
  const manifest=await cachedManifestPromise;
  if(signal?.aborted)return null;
  if(!manifest){cachedManifestPromise=null;return null}
  return manifest;
 }

 async function fetchMonthRow(videoId,month,manifest,staticBase,signal=null){
  const entry=(Array.isArray(manifest?.months)?manifest.months:[]).find(item=>item&&String(item.month||'')===month&&typeof item.path==='string');
  if(!entry||!String(entry.path).startsWith('youtube/v1/'))return null;
  const monthResult=await fetchJson(staticBase,'/'+String(entry.path).replace(/^\/+/,''),signal);
  if(monthResult.aborted||monthResult.status!==200)return null;
  const payload=monthResult.payload||{};
  if(payload.schema_version!==1||!Array.isArray(payload.videos))return null;
  const row=payload.videos.find(item=>String(item?.video_id||'')===videoId);
  const start=Date.parse(String(row?.actual_start||'')),end=Date.parse(String(row?.actual_end||''));
  if(row&&Number.isFinite(start)&&Number.isFinite(end)&&end>start){
   return {...row,lifecycle_state:'ended',state:'ended'};
  }
  return null;
 }

 async function findMonthViaYearIndexes(videoId,manifest,staticBase,signal=null){
  const yearEntries=(Array.isArray(manifest?.year_indexes)?manifest.year_indexes:[])
   .filter(item=>item&&typeof item.path==='string'&&String(item.path).startsWith('youtube/v1/'))
   .slice()
   .sort((a,b)=>String(b.year||'').localeCompare(String(a.year||'')));
  const BATCH=4;
  for(let i=0;i<yearEntries.length;i+=BATCH){
   if(signal?.aborted)return '';
   const slice=yearEntries.slice(i,i+BATCH);
   const payloads=await Promise.all(slice.map(entry=>{
    const key=String(entry.path);
    if(!cachedYearIndexPromises.has(key)){
     cachedYearIndexPromises.set(
      key,
      fetchJson(staticBase,'/'+key.replace(/^\/+/,''),null)
       .then(res=>(res.status===200&&res.payload&&typeof res.payload.months==='object'?res.payload:null))
       .catch(()=>null)
     );
    }
    return cachedYearIndexPromises.get(key);
   }));
   if(signal?.aborted)return '';
   for(const payload of payloads){
    if(!payload||!payload.months)continue;
    for(const [month,info] of Object.entries(payload.months)){
     if(Array.isArray(info?.video_ids)&&info.video_ids.includes(videoId)){
      return month;
     }
    }
   }
  }
  return '';
 }

 async function historicalStaticRow(videoId,day,staticBase,signal=null){
  if(!VALID_ID.test(videoId))return null;
  const manifest=await loadStaticManifest(staticBase,signal);
  if(signal?.aborted||!manifest||!Array.isArray(manifest.months))return null;
  const isPublished=(m)=>{
   const st=String(manifest.availability?.month_state?.[m]?.state||manifest.availability?.month_state?.[m]||'').toLowerCase();
   return !st||st==='published'||st==='available';
  };
  const checkedMonths=new Set();
  const candidateMonths=[];
  const reqMonth=String(day||'').slice(0,7);
  if(/^\d{4}-\d{2}$/.test(reqMonth)&&isPublished(reqMonth))candidateMonths.push(reqMonth);
  const latest=manifest.months
   .filter(item=>item&&/^\d{4}-\d{2}$/.test(String(item.month||''))&&typeof item.path==='string'&&isPublished(String(item.month)))
   .sort((a,b)=>String(b.month).localeCompare(String(a.month)))[0];
  if(latest&&!candidateMonths.includes(String(latest.month)))candidateMonths.push(String(latest.month));

  for(const month of candidateMonths){
   checkedMonths.add(month);
   const row=await fetchMonthRow(videoId,month,manifest,staticBase,signal);
   if(signal?.aborted)return null;
   if(row)return row;
  }

  // Full-history fallback: locate exact YYYY-MM via year_indexes (2017–present) even with no ?day= hint
  const discoveredMonth=await findMonthViaYearIndexes(videoId,manifest,staticBase,signal);
  if(signal?.aborted||!discoveredMonth||checkedMonths.has(discoveredMonth))return null;
  if(!isPublished(discoveredMonth))return null;
  return fetchMonthRow(videoId,discoveredMonth,manifest,staticBase,signal);
 }
 async function historicalStaticRowByVideoId(videoId,staticBase,signal=null){
  if(!VALID_ID.test(videoId))return null;
  const manifestResult=await fetchJson(staticBase,'/youtube/v1/manifest.json',signal);
  if(manifestResult.aborted||manifestResult.status!==200)return null;
  const manifest=manifestResult.payload||{};
  if(manifest.schema_version!==1||!Array.isArray(manifest.months)||!Array.isArray(manifest.video_indexes))return null;
  const prefix=videoId[0];
  const indexEntry=manifest.video_indexes.find(item=>
   item&&String(item.prefix||'')===prefix&&typeof item.path==='string'
  );
  if(!indexEntry||!String(indexEntry.path).startsWith('youtube/v1/'))return null;
  const indexResult=await fetchJson(staticBase,'/'+String(indexEntry.path).replace(/^\/+/,''),signal);
  if(indexResult.aborted||indexResult.status!==200)return null;
  const index=indexResult.payload||{};
  if(index.schema_version!==1||index.index_version!==1||String(index.prefix||'')!==prefix||!index.videos||typeof index.videos!=='object')return null;
  const month=String(index.videos[videoId]||'');
  if(!/^\d{4}-\d{2}$/.test(month))return null;
  const monthState=String(manifest.availability?.month_state?.[month]?.state||manifest.availability?.month_state?.[month]||'').toLowerCase();
  if(monthState&&monthState!=='published'&&monthState!=='available')return null;
  const monthEntry=manifest.months.find(item=>item&&String(item.month||'')===month&&typeof item.path==='string');
  if(!monthEntry||!String(monthEntry.path).startsWith('youtube/v1/'))return null;
  const monthResult=await fetchJson(staticBase,'/'+String(monthEntry.path).replace(/^\/+/,''),signal);
  if(monthResult.aborted||monthResult.status!==200)return null;
  const payload=monthResult.payload||{};
  if(payload.schema_version!==1||!Array.isArray(payload.videos))return null;
  const row=payload.videos.find(item=>String(item?.video_id||'')===videoId);
  const start=Date.parse(String(row?.actual_start||'')),end=Date.parse(String(row?.actual_end||''));
  if(!row||!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return null;
  return {...row,lifecycle_state:'ended',state:'ended'};
 }
 async function resolve(videoId,options={}){
  const id=String(videoId||'');
  if(!VALID_ID.test(id))return {status:'invalid',videoId:id,row:null,httpStatus:0};
  const apiBase=baseOf(options.apiBase||global.HOLOVIEWER_CONFIG?.apiBase||'');
  const youtubeStaticBase=baseOf(options.youtubeStaticBase||global.HOLOVIEWER_CONFIG?.youtubeStaticBase||'');
  const preferCatalog=options.preferCatalog!==false;
  const waitForRecovery=options.waitForRecovery!==false;
  const maxAttempts=Math.max(1,Math.min(12,Number(options.maxAttempts)||6));
  const signal=options.signal||null;
  if(signal?.aborted)return {status:'aborted',videoId:id,row:null,httpStatus:0};

  if(preferCatalog){
   const catalog=await fetchJson(apiBase,'/v1/catalog/videos/'+encodeURIComponent(id),signal);
   if(catalog.aborted||signal?.aborted)return {status:'aborted',videoId:id,row:null,httpStatus:0};
   if(catalog.status===200)return {status:'ready',videoId:id,row:catalog.payload,httpStatus:200,source:'catalog'};
  }

  for(let attempt=1;attempt<=maxAttempts;attempt++){
   const query=new URLSearchParams();
   if(/^\d{4}-\d{2}-\d{2}$/.test(String(options.pttDay||'')))query.set('ptt_day',String(options.pttDay));
   const suffix=query.toString()?'?'+query.toString():'';
   const result=await fetchJson(apiBase,'/v1/videos/'+encodeURIComponent(id)+'/metadata'+suffix,signal);
   if(result.aborted||signal?.aborted)return {status:'aborted',videoId:id,row:null,httpStatus:0};
   const payload=result.payload||{};
   if(result.transportError){
    if(youtubeStaticBase){
     const row=await historicalStaticRow(id,String(options.pttDay||''),youtubeStaticBase,signal);
     if(signal?.aborted)return {status:'aborted',videoId:id,row:null,httpStatus:0};
     if(row)return {status:'ready',videoId:id,row,httpStatus:200,source:'youtube-static',attempt};
    }
    return {status:'error',videoId:id,row:payload,httpStatus:0,attempt};
   }
   if(result.status===200)return {status:'ready',videoId:id,row:payload,httpStatus:200,source:'metadata',attempt};
   const pending=result.status===202&&payload.status==='metadata_pending';
   const busy=result.status===429&&payload.error==='recovery_queue_busy';
   if((pending||busy)&&waitForRecovery&&attempt<maxAttempts){
    await sleep(retryDelaySeconds(payload)*1000);
    continue;
   }
   if(pending||busy)return {status:'pending',videoId:id,row:payload,httpStatus:result.status,attempt};
   if(youtubeStaticBase){
    const row=await historicalStaticRow(id,String(options.pttDay||''),youtubeStaticBase,signal);
    if(signal?.aborted)return {status:'aborted',videoId:id,row:null,httpStatus:0};
    if(row)return {status:'ready',videoId:id,row,httpStatus:200,source:'youtube-static',attempt};
   }
   if(result.status===404&&youtubeStaticBase){
    const row=await historicalStaticRowByVideoId(id,youtubeStaticBase,signal);
    if(signal?.aborted)return {status:'aborted',videoId:id,row:null,httpStatus:0};
    if(row)return {status:'ready',videoId:id,row,httpStatus:200,source:'youtube-static-video-index',attempt};
   }
   if(result.status===404&&payload.error==='metadata_not_found_cached'){
    return {status:'not-found',videoId:id,row:payload,httpStatus:404,attempt};
   }
   return {status:'error',videoId:id,row:payload,httpStatus:result.status,attempt};
  }
  return {status:'pending',videoId:id,row:null,httpStatus:202,attempt:maxAttempts};
 }

 window.HoloViewerVideoMetadata=Object.freeze({resolve,retryDelaySeconds,historicalStaticRow});
})(window);
