import {legacyHistory as defaultLegacyHistory,legacyVideo as defaultLegacyVideo} from './legacy-compat.mjs';
/** #47 legacy Worker shell behavior-preserving reviewable seam. Never deploy without exact owner source comparison. */
import {handleTodayRead} from './worker-read.mjs';
import {handleExperienceRead} from './experience-read.mjs';
import {handleChannelProfilesBatchRead} from './channel-profile-read.mjs';
import {withSharedEdgeCache} from './edge-cache.mjs';
function allowed(env){return new Set(String(env?.ALLOWED_ORIGIN??'').split(',').map(x=>x.trim()).filter(Boolean));}
function wrap(response,origin,origins){
 const headers=new Headers(response.headers);
 headers.set('x-content-type-options','nosniff');
 headers.set('vary','Origin');
 if(origin&&origins.has(origin)){
  headers.set('access-control-allow-origin',origin);
  headers.set('access-control-allow-methods','GET, OPTIONS');
  headers.set('access-control-allow-headers','Accept');
  if(response.status===204)headers.set('access-control-max-age','600');
 }
 return new Response(response.body,{status:response.status,headers});
}
function json(data,status=200,age=0){
 return new Response(JSON.stringify(data),{status,headers:{
  'content-type':'application/json; charset=utf-8',
  'cache-control':'public, max-age='+age,
  'x-content-type-options':'nosniff'
 }});
}
export function createExistingApiRouter({legacyHistory=defaultLegacyHistory,legacyVideo=defaultLegacyVideo,pttHandler=null,cache=undefined}={}){
 return {async fetch(request,env,ctx){
  const u=new URL(request.url),origin=request.headers.get('origin');
  const origins=allowed(env);
  if(origin&&!origins.has(origin))return wrap(json({error:'origin_not_allowed'},403),origin,origins);
  if(request.method==='OPTIONS'){
   if(!origin)return wrap(json({error:'origin_required'},400),origin,origins);
   return wrap(new Response(null,{status:204}),origin,origins);
  }
  if(request.method!=='GET')return wrap(json({error:'method_not_allowed'},405),origin,origins);
  if(u.pathname==='/health')return wrap(json({
   service:'holoviewer-public-read',
   status:env?.DB?'database_bound':'database_not_bound',
   schema:'v1'
  },env?.DB?200:503),origin,origins);
  if(!env?.DB)return wrap(json({error:'database_not_bound'},503),origin,origins);
  const produce=async ()=>{
   if(u.pathname==='/v1/catalog/today')return handleTodayRead(request,env);
   if(u.pathname==='/v1/channels/profiles')return handleChannelProfilesBatchRead(request,env);
   if(u.pathname.startsWith('/v1/collab/'))return handleExperienceRead(request,env);
   if((u.pathname==='/v1/ptt/today'||u.pathname==='/v1/ptt/history'||u.pathname==='/v1/ptt/recent')&&pttHandler)return pttHandler(request,env);
   if(u.pathname==='/v1/history'&&legacyHistory)return legacyHistory(request,env);
   if(u.pathname.startsWith('/v1/catalog/videos/')&&legacyVideo)return legacyVideo(request,env);
   return json({error:'not_found'},404);
  };
  let response;
  try {
   response=await withSharedEdgeCache(request,produce,{ctx,cache,recentSnapshot:env.PTT_RECENT_SNAPSHOT_READ==='true'});
  } catch (error) {
   response=json({error:'read_projection_unavailable'},503);
  }
  return wrap(response,origin,origins);
 }};
}
