'use strict';
// One active live window per document. No cursor is persisted across reloads.
window.HoloPttTail=(()=>{
 let state=null,pending=null,lastSuccessAt=0;
 const REBASE_MS=1800000;
 const rendered=new WeakMap();
 const compare=(a,b)=>a<b?-1:a>b?1:0;
 function order(recent){
  const cmp=recent?(a,b)=>a.localeCompare(b):compare;
  return (a,b)=>cmp(a.occurred_at,b.occurred_at)||cmp(a.aid,b.aid)||
   a.source_line-b.source_line||cmp(a.push_id,b.push_id);
 }
 async function read(api,path,day,key){
  const now=Date.now();
  // Inserts are incremental. Rebase every 30 minutes for rare in-place corrections,
  // table rebuilds and long suspensions without triggering frequent full scans.
  const base=state?.key===key&&now-state.started<REBASE_MS?state:null;
  const url=path+'&tail=1';
  let data=await api(url+(base?'&since='+encodeURIComponent(base.cursor):''));
  const recent=path.startsWith('/v1/ptt/recent?');
  const matches=d=>(recent?d?.window?.taipei_days?.at(-1):d?.day)===day;
  if(data?.schema_version==='ptt-tail-delta-v1'){
   if(!base||data.base_cursor!==base.cursor||!matches(data)||!Array.isArray(data.pushes)||!data.tail_cursor){
    data=await api(url);
   }else{
    const previous=base.data;
    const rows=new Map(previous.pushes.map(row=>[row.push_id,row]));
    for(const row of data.pushes)rows.set(row.push_id,row);
    const limit=previous.page.limit;
    const pushes=data.pushes.length?[...rows.values()].sort(order(recent)).slice(-limit):previous.pushes;
    const merged={...previous,...data,schema_version:'public-consumer-v1',pushes,
     page:{...previous.page,has_more:previous.page.has_more||rows.size>limit}};
    delete merged.base_cursor;
    state={...base,cursor:data.tail_cursor,data:merged};
    lastSuccessAt=Date.now();
    return merged;
   }
  }
  // A pre-upgrade API ignores the query flags and returns a normal snapshot.
  state=null;
  if(data?.schema_version!=='public-consumer-v1'||!Array.isArray(data.pushes))throw Error('Invalid PTT snapshot');
  if(data.tail_cursor&&matches(data)&&data.page?.limit===Number(new URLSearchParams(path.split('?')[1]).get('limit'))){
   state={key,started:now,cursor:data.tail_cursor,data};
  }
  lastSuccessAt=Date.now();
  return data;
 }
 function load(api,path,day){
  const key=day+'|'+path;
  if(pending?.key===key)return pending.promise;
  const promise=read(api,path,day,key).finally(()=>{if(pending?.promise===promise)pending=null});
  pending={key,promise};
  return promise;
 }
 function shouldPollOnVisible(minIntervalMs=15000){
  return Date.now()-lastSuccessAt>=minIntervalMs;
 }
 // Keep existing nodes (and text selection). Insert late rows before the
 // next known ID, retaining older carry-over rows outside a today window.
 function reconcile(list,rows,create,limit,retain=true){
  const nodes=new Map([...list.children].map(el=>[el.dataset.pushId,el]));
  const top=list.getBoundingClientRect?.().top;
  const anchor=[...nodes.values()].find(el=>el.getBoundingClientRect?.().bottom>top);
  const offset=anchor?.offsetTop,scroll=list.scrollTop;
  let next=null;
  for(let i=rows.length-1;i>=0;i--){
   const row=rows[i],id=String(row.push_id||row.aid+':'+row.source_line);
   let el=nodes.get(id);
   const old=rendered.get(el);
   if(!el){el=create(row);list.insertBefore(el,next)}
   else if(old&&old!==row&&JSON.stringify(old)!==JSON.stringify(row)){
    const replacement=create(row);
    el.replaceWith(replacement);
    el=replacement;
   }
   rendered.set(el,row);
   nodes.delete(id);
   next=el;
  }
  for(const [id,el] of nodes)if(!retain||!id)el.remove();
  while(list.children.length>limit)list.firstElementChild.remove();
  if(anchor?.isConnected)list.scrollTop=scroll+anchor.offsetTop-offset;
 }
 return {load,reconcile,shouldPollOnVisible};
})();
