(()=>{
'use strict';

const VIDEO_RE=/^[A-Za-z0-9_-]{11}$/;
const START_TOLERANCE_MS=20*60*1000;
const HASHTAG_RE=/[#＃][^\s#＃【】「」『』\[\]()（）<>≪≫、。!！?？/／]+/gu;
const STOPWORDS=new Set([
 'hololive','ホロライブ','holostars','ホロスターズ','regloss','holox','uproar','flowglow','english',
 'youtube','live','stream','shorts','配信','初見','雑談','vtuber','ホロドリ','holodream','コラボ','collab',
 '同時視聴','歌枠','切り抜き','2024','2025','2026','2027'
]);

function text(value){return value===undefined||value===null?'':String(value).trim()}
function timeMs(value){
 const ms=Date.parse(text(value));
 return Number.isFinite(ms)?ms:null;
}
function titleHashtags(row){
 const raw=text(row?.title).match(HASHTAG_RE)||[];
 const tags=new Set();
 for(const hit of raw){
  const key=hit.slice(1).toLowerCase();
  if(key.length>=2&&!STOPWORDS.has(key))tags.add('#'+key);
 }
 return tags;
}
function titleTokens(row){
 const hay=text(row?.title).toLowerCase();
 const tokens=new Set();
 for(const re of [/[a-z0-9]{4,}/g,/[ァ-ヶー]{4,}/g,/[一-龠]{3,}/g]){
  for(const match of hay.matchAll(re)){
   const tok=match[0].toLowerCase();
   if(!STOPWORDS.has(tok))tokens.add(tok);
  }
 }
 return tokens;
}
function setsOverlap(a,b){
 for(const x of a)if(b.has(x))return true;
 return false;
}
function windowsOverlap(a,b){
 const wa=completeActualWindow(a),wb=completeActualWindow(b);
 if(wa&&wb)return Math.min(wa.end,wb.end)>Math.max(wa.start,wb.start);
 const sa=timeMs(a?.actual_start)||timeMs(a?.start_at)||timeMs(a?.scheduled_start);
 const sb=timeMs(b?.actual_start)||timeMs(b?.start_at)||timeMs(b?.scheduled_start);
 if(sa===null||sb===null)return false;
 return Math.abs(sa-sb)<=START_TOLERANCE_MS;
}
function extractCoherentSubgroups(rows){
 // When a digest story mixes multiple time slots (e.g. morning practice + evening tournament,
 // or a daily roundup), extract only subsets that BOTH overlap in time AND share a topic/hashtag.
 const tags=rows.map(titleHashtags);
 const toks=rows.map(titleTokens);
 const adj=rows.map(()=>new Set());
 for(let i=0;i<rows.length;i++){
  for(let j=i+1;j<rows.length;j++){
   if(rows[i].channel_id===rows[j].channel_id)continue;
   if(!windowsOverlap(rows[i],rows[j]))continue;
   if(setsOverlap(tags[i],tags[j])||setsOverlap(toks[i],toks[j])){
    adj[i].add(j);adj[j].add(i);
   }
  }
 }
 const visited=new Set();
 const subgroups=[];
 for(let i=0;i<rows.length;i++){
  if(visited.has(i)||!adj[i].size)continue;
  const comp=[];
  const stack=[i];
  visited.add(i);
  while(stack.length){
   const cur=stack.pop();
   comp.push(rows[cur]);
   for(const nxt of adj[cur]){
    if(!visited.has(nxt)){visited.add(nxt);stack.push(nxt);}
   }
  }
  if(new Set(comp.map(r=>r.channel_id)).size>=2)subgroups.push(comp);
 }
 return subgroups;
}
function dominantHashtag(rows){
 const counts=new Map();
 for(const row of rows){
  for(const tag of titleHashtags(row)){
   counts.set(tag,(counts.get(tag)||0)+1);
  }
 }
 let best='',bestCount=0;
 for(const [tag,count] of counts.entries()){
  if(count>bestCount){best=tag;bestCount=count;}
 }
 return best&&bestCount>=2&&bestCount*2>=rows.length?best:'';
}
function expandByDominantHashtag(rows,byId){
 const tag=dominantHashtag(rows);
 if(!tag)return rows;
 const wins=rows.map(completeActualWindow).filter(Boolean);
 if(!wins.length)return rows;
 const spanStart=Math.min(...wins.map(w=>w.start));
 const spanEnd=Math.max(...wins.map(w=>w.end));
 const seenChannels=new Set(rows.map(r=>r.channel_id));
 const seenVideos=new Set(rows.map(r=>r.video_id));
 const extra=[];
 for(const [id,raw] of byId.entries()){
  if(seenVideos.has(id))continue;
  const row=normalizedStream(raw,id);
  if(!row.channel_id||seenChannels.has(row.channel_id))continue;
  if(!titleHashtags(row).has(tag))continue;
  const w=completeActualWindow(row);
  if(!w||Math.min(w.end,spanEnd)<=Math.max(w.start,spanStart))continue;
  seenVideos.add(id);
  seenChannels.add(row.channel_id);
  extra.push(row);
 }
 if(!extra.length)return rows;
 return [...rows,...extra].sort((a,b)=>(timeMs(a.actual_start)||0)-(timeMs(b.actual_start)||0)||a.video_id.localeCompare(b.video_id));
}
function metadataRows(digest,metadata){
 const byId=new Map();
 const add=row=>{
  if(!row||typeof row!=='object')return;
  const id=text(row.video_id);
  if(VIDEO_RE.test(id))byId.set(id,row);
 };
 (Array.isArray(digest?.streams)?digest.streams:[]).forEach(add);
 if(metadata instanceof Map){
  for(const [key,value] of metadata.entries()){
   if(value&&typeof value==='object')add({...value,video_id:text(value.video_id)||text(key)});
  }
 }else if(Array.isArray(metadata)){
  metadata.forEach(add);
 }else if(metadata&&typeof metadata==='object'){
  for(const [key,value] of Object.entries(metadata)){
   if(value&&typeof value==='object')add({...value,video_id:text(value.video_id)||text(key)});
  }
 }
 return byId;
}
function candidateGroups(digest){
 const out=[];
 const push=(kind,index,row)=>{
  if(!row||typeof row!=='object'||!Array.isArray(row.video_ids))return;
  out.push({
   kind,
   index,
   videoIds:row.video_ids,
   label:text(row.title||row.short_title||row.summary||'多人連動')
  });
 };
 (Array.isArray(digest?.stories)?digest.stories:[]).forEach((row,index)=>push('story',index,row));
 (Array.isArray(digest?.overview?.highlights)?digest.overview.highlights:[]).forEach((row,index)=>push('highlight',index,row));
 return out;
}
function validUniqueVideoIds(raw){
 if(!Array.isArray(raw)||raw.length<2)return null;
 const ids=[];
 const seen=new Set();
 for(const value of raw){
  const id=text(value);
  if(!VIDEO_RE.test(id))return null;
  if(!seen.has(id)){seen.add(id);ids.push(id)}
 }
 return ids.length>=2?ids:null;
}
function normalizedStream(row,id){
 const lifecycle=text(row?.lifecycle_state||row?.state).toLowerCase();
 return {
  ...row,
  video_id:id,
  channel_id:text(row?.channel_id),
  channel_name:text(row?.channel_name||row?.channel_title),
  lifecycle_state:lifecycle||'unknown',
  actual_start:text(row?.actual_start),
  actual_end:text(row?.actual_end),
  scheduled_start:text(row?.scheduled_start),
  start_at:text(row?.start_at)
 };
}
function completeActualWindow(row){
 const start=timeMs(row?.actual_start),end=timeMs(row?.actual_end);
 return start!==null&&end!==null&&end>start?{start,end}:null;
}
function timingCompatible(rows){
 if(!Array.isArray(rows)||rows.length<2)return false;
 const windows=rows.map(completeActualWindow);
 const complete=windows.every(Boolean);
 if(complete){
  const latestStart=Math.max(...windows.map(x=>x.start));
  const earliestEnd=Math.min(...windows.map(x=>x.end));
  return earliestEnd>latestStart;
 }
 const known=windows.filter(Boolean);
 for(let i=0;i<known.length;i++){
  for(let j=i+1;j<known.length;j++){
   if(Math.min(known[i].end,known[j].end)<=Math.max(known[i].start,known[j].start))return false;
  }
 }
 const starts=rows.map(row=>timeMs(row?.actual_start)||timeMs(row?.start_at)||timeMs(row?.scheduled_start));
 if(starts.some(value=>value===null))return false;
 return Math.max(...starts)-Math.min(...starts)<=START_TOLERANCE_MS;
}
function stableHash(value){
 let hash=2166136261;
 for(let i=0;i<value.length;i++){
  hash^=value.charCodeAt(i);
  hash=Math.imul(hash,16777619)>>>0;
 }
 return hash.toString(16).padStart(8,'0');
}
function deriveDigestCollabEvents(digest,metadata){
 if(!digest||digest.schema_version!==1||digest.kind!=='holodocchi.daily_digest')return [];
 const day=text(digest.target_day);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||text(digest.timezone)!=='Asia/Taipei')return [];
 const byId=metadataRows(digest,metadata);
 const events=[];
 const seenSets=new Set();
 for(const group of candidateGroups(digest)){
  const ids=validUniqueVideoIds(group.videoIds);
  if(!ids)continue;
  const rows=[];
  let missing=false;
  for(const id of ids){
   const source=byId.get(id);
   if(!source){missing=true;break}
   const row=normalizedStream(source,id);
   if(!row.channel_id){missing=true;break}
   rows.push(row);
  }
  if(missing)continue;
  if(new Set(rows.map(row=>row.channel_id)).size<2)continue;
  const subgroups=timingCompatible(rows)?[rows]:extractCoherentSubgroups(rows);
  for(const baseRows of subgroups){
   const expanded=expandByDominantHashtag(baseRows,byId);
   const sortedIds=expanded.map(r=>r.video_id).sort();
   const key=sortedIds.join(',');
   if(seenSets.has(key))continue;
   if(events.some(existing=>{
    const set=new Set(existing.streams.map(s=>s.video_id));
    return sortedIds.every(id=>set.has(id));
   }))continue;
   seenSets.add(key);
   const syncAvailable=expanded.every(completeActualWindow);
   events.push({
    event_id:'digest-'+day+'-'+stableHash(day+'|'+sortedIds.join('|')),
    day,
    label:group.label||'多人連動',
    confidence:'candidate',
    sync:{available:syncAvailable},
    streams:expanded,
    source:{kind:'daily_digest',target_day:day,group_kind:group.kind,group_index:group.index}
   });
  }
 }
 return events;
}

const api=Object.freeze({deriveDigestCollabEvents,timingCompatible,START_TOLERANCE_MS});
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof window!=='undefined')window.HOLOVIEWER_DIGEST_COLLAB=api;
})();
