'use strict';
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.HoloViewerGrid24Core=Object.freeze(api);
})(typeof globalThis!=='undefined'?globalThis:null,function(){
 const GRID_COLS=24;
 const GRID_ROWS=24;
 const MIN_W=3;
 const MIN_H=4;
 const VIDEO_ID_RE=/^[A-Za-z0-9_-]{11}$/;
 const CHAT_ID_RE=/^chat(\d*)$/i;
 const PTT_ID_RE=/^ptt(\d*)$/i;

 function toGridNum(ch){
  const code=String(ch||'').charCodeAt(0)-65;
  return Number.isInteger(code)&&code>=0&&code<=24?code:null;
 }
 function fromGridNum(n){
  const v=Math.max(0,Math.min(24,Math.round(Number(n)||0)));
  return String.fromCharCode(65+v);
 }

 function clampCell(cell){
  const w=Math.max(MIN_W,Math.min(GRID_COLS,Math.round(Number(cell.w)||MIN_W)));
  const h=Math.max(MIN_H,Math.min(GRID_ROWS,Math.round(Number(cell.h)||MIN_H)));
  const x=Math.max(0,Math.min(GRID_COLS-w,Math.round(Number(cell.x)||0)));
  const y=Math.max(0,Math.min(GRID_ROWS-h,Math.round(Number(cell.y)||0)));
  return {...cell,x,y,w,h};
 }

 function rectsOverlap(a,b){
  return a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
 }

 function extractEncodedPart(input){
  const raw=String(input||'').trim();
  if(!raw)return '';
  const mvIdx=raw.indexOf('/multiview/');
  let part=mvIdx>=0?raw.slice(mvIdx+'/multiview/'.length):raw;
  part=part.split('?')[0].split('#')[0];
  try{part=decodeURIComponent(part)}catch{}
  return part.trim();
 }

 function parseHolodexMultiview(input){
  const encoded=extractEncodedPart(input);
  if(!encoded)return {ok:false,error:'empty',cells:[],videoIds:[]};
  const tokens=encoded.split(',').map(t=>t.trim()).filter(Boolean);
  const cells=[];
  const videoIds=[];
  const seenVideos=new Set();
  let hasPrimaryPanel=false;
  let nextExtraChatIdx=1;

  for(const token of tokens){
   if(token.length<4)continue;
   const x=toGridNum(token[0]);
   const y=toGridNum(token[1]);
   const w=toGridNum(token[2]);
   const h=toGridNum(token[3]);
   if(x===null||y===null||w===null||h===null||w<=0||h<=0)continue;
   const payload=token.slice(4);
   if(!payload)continue;

   const pttMatch=PTT_ID_RE.exec(payload);
   const chatMatch=CHAT_ID_RE.exec(payload);
   if(pttMatch){
    if(!hasPrimaryPanel){
     hasPrimaryPanel=true;
     cells.push(clampCell({id:'ptt0',kind:'ptt',chatIndex:0,x,y,w,h}));
    }else{
     const idx=nextExtraChatIdx++;
     cells.push(clampCell({id:'chat'+idx,kind:'chat',chatIndex:idx,videoIndex:idx,x,y,w,h}));
    }
    continue;
   }
   if(chatMatch){
    const rawIdx=chatMatch[1]?Number(chatMatch[1]):0;
    if(!hasPrimaryPanel&&rawIdx===0){
     hasPrimaryPanel=true;
     cells.push(clampCell({id:'ptt0',kind:'ptt',chatIndex:0,x,y,w,h}));
    }else{
     const idx=Math.max(nextExtraChatIdx,rawIdx||nextExtraChatIdx);
     nextExtraChatIdx=idx+1;
     cells.push(clampCell({id:'chat'+idx,kind:'chat',chatIndex:idx,videoIndex:rawIdx,x,y,w,h}));
    }
    continue;
   }
   // Standard 11-char YouTube ID (also handles optional 'YT' prefix if present)
   let vid=payload;
   if(vid.length===13&&vid.startsWith('YT')&&VIDEO_ID_RE.test(vid.slice(2))){
    vid=vid.slice(2);
   }
   if(VIDEO_ID_RE.test(vid)&&!seenVideos.has(vid)){
    seenVideos.add(vid);
    videoIds.push(vid);
    cells.push(clampCell({id:'video:'+vid,kind:'video',videoId:vid,x,y,w,h}));
   }
  }

  if(!cells.length)return {ok:false,error:'no_valid_cells',cells:[],videoIds:[]};
  return {ok:true,error:'',cells,videoIds};
 }

 function encodeHolodexMultiview(cells,{holodexCompat=false}={}){
  if(!Array.isArray(cells)||!cells.length)return '';
  let chatCounter=0;
  return cells.map(raw=>{
   const c=clampCell(raw);
   const prefix=fromGridNum(c.x)+fromGridNum(c.y)+fromGridNum(c.w)+fromGridNum(c.h);
   if(c.kind==='video'&&VIDEO_ID_RE.test(String(c.videoId||''))){
    return prefix+c.videoId;
   }
   if(c.kind==='ptt'){
    const tag=holodexCompat?('chat'+(chatCounter++)):'ptt0';
    return prefix+tag;
   }
   if(c.kind==='chat'){
    const idx=Number.isInteger(c.chatIndex)?c.chatIndex:(++chatCounter);
    return prefix+'chat'+idx;
   }
   return '';
  }).filter(Boolean).join(',');
 }

 function toHolodexUrl(cells){
  const encoded=encodeHolodexMultiview(cells,{holodexCompat:true});
  if(!encoded)return '';
  return 'https://holodex.net/multiview/'+encoded.replace(/,/g,'%2C');
 }

 function splitGridArea(count,areaX,areaY,areaW,areaH){
  if(count<=0)return [];
  const cols=count===1?1:Math.ceil(Math.sqrt(count));
  const rows=Math.ceil(count/cols);
  const rects=[];
  for(let r=0;r<rows;r++){
   const rowStart=r*cols;
   const rowCount=Math.min(cols,count-rowStart);
   const y0=areaY+Math.floor((r*areaH)/rows);
   const y1=areaY+Math.floor(((r+1)*areaH)/rows);
   for(let c=0;c<rowCount;c++){
    const x0=areaX+Math.floor((c*areaW)/rowCount);
    const x1=areaX+Math.floor(((c+1)*areaW)/rowCount);
    rects.push({x:x0,y:y0,w:Math.max(MIN_W,x1-x0),h:Math.max(MIN_H,y1-y0)});
   }
  }
  return rects;
 }

 function buildDefaultLayout(videoIds,{includePtt=true,preset='auto'}={}){
  const vids=(Array.isArray(videoIds)?videoIds:[]).filter(id=>VIDEO_ID_RE.test(String(id||'')));
  const cells=[];

  if(preset==='dualchat-5'&&vids.length>=1){
   const slots=[
    {x:0,y:0,w:8,h:12},
    {x:0,y:12,w:8,h:12},
    {x:8,y:0,w:8,h:12},
    {x:16,y:0,w:8,h:12},
    {x:16,y:12,w:8,h:12}
   ];
   vids.slice(0,5).forEach((vid,i)=>cells.push({id:'video:'+vid,kind:'video',videoId:vid,...slots[i]}));
   cells.push({id:'ptt0',kind:'ptt',chatIndex:0,x:8,y:12,w:4,h:12});
   cells.push({id:'chat1',kind:'chat',chatIndex:1,videoIndex:Math.min(1,Math.max(0,vids.length-1)),x:12,y:12,w:4,h:12});
   return cells;
  }

  if(preset==='focus-ptt'&&vids.length>=2){
   const mainW=17,sideW=7;
   cells.push({id:'video:'+vids[0],kind:'video',videoId:vids[0],x:0,y:0,w:mainW,h:24});
   const rest=vids.slice(1);
   const pttH=includePtt?10:0;
   const sideVidH=24-pttH;
   const sideRects=splitGridArea(rest.length,mainW,0,sideW,sideVidH);
   rest.forEach((vid,i)=>cells.push({id:'video:'+vid,kind:'video',videoId:vid,...sideRects[i]}));
   if(includePtt)cells.push({id:'ptt0',kind:'ptt',chatIndex:0,x:mainW,y:sideVidH,w:sideW,h:pttH});
   return cells;
  }

  if(preset==='equal-full'||!includePtt){
   const rects=splitGridArea(vids.length,0,0,GRID_COLS,GRID_ROWS);
   vids.forEach((vid,i)=>cells.push({id:'video:'+vid,kind:'video',videoId:vid,...rects[i]}));
   return cells;
  }

  // Default 'auto': videos on left 18 cols, PTT panel on right 6 cols
  const pttW=6;
  const videoW=GRID_COLS-pttW;
  const rects=splitGridArea(vids.length,0,0,videoW,GRID_ROWS);
  vids.forEach((vid,i)=>cells.push({id:'video:'+vid,kind:'video',videoId:vid,...rects[i]}));
  cells.push({id:'ptt0',kind:'ptt',chatIndex:0,x:videoW,y:0,w:pttW,h:GRID_ROWS});
  return cells;
 }

 function moveOrSwapCell(cells,id,targetX,targetY){
  const list=cells.map(c=>({...c}));
  const idx=list.findIndex(c=>c.id===id);
  if(idx<0)return {cells:list,action:'none'};
  const moving=list[idx];
  const nx=Math.max(0,Math.min(GRID_COLS-moving.w,Math.round(targetX)));
  const ny=Math.max(0,Math.min(GRID_ROWS-moving.h,Math.round(targetY)));

  // Check if dragged center lands inside another cell -> swap coordinates cleanly
  const cx=nx+moving.w/2;
  const cy=ny+moving.h/2;
  const swapIdx=list.findIndex((other,i)=>i!==idx&&cx>=other.x&&cx<other.x+other.w&&cy>=other.y&&cy<other.y+other.h);
  if(swapIdx>=0){
   const target=list[swapIdx];
   const tmp={x:moving.x,y:moving.y,w:moving.w,h:moving.h};
   list[idx]={...moving,x:target.x,y:target.y,w:target.w,h:target.h};
   list[swapIdx]={...target,x:tmp.x,y:tmp.y,w:tmp.w,h:tmp.h};
   return {cells:list,action:'swap',swappedWith:target.id};
  }

  const candidate={...moving,x:nx,y:ny};
  const collides=list.some((other,i)=>i!==idx&&rectsOverlap(candidate,other));
  if(!collides){
   list[idx]=candidate;
   return {cells:list,action:'move'};
  }
  return {cells:list,action:'blocked'};
 }

 function resizeCell(cells,id,targetW,targetH){
  const list=cells.map(c=>({...c}));
  const idx=list.findIndex(c=>c.id===id);
  if(idx<0)return {cells:list,changed:false};
  const cell=list[idx];
  let w=Math.max(MIN_W,Math.min(GRID_COLS-cell.x,Math.round(targetW)));
  let h=Math.max(MIN_H,Math.min(GRID_ROWS-cell.y,Math.round(targetH)));

  // Clamp against blocking neighbors without overlapping
  const others=list.filter((_,i)=>i!==idx);
  // First clamp width against neighbors overlapping vertically with proposed height
  for(const o of others){
   if(cell.y<o.y+o.h&&cell.y+h>o.y&&o.x>=cell.x+cell.w){
    if(cell.x+w>o.x)w=Math.max(MIN_W,o.x-cell.x);
   }
  }
  // Then clamp height against neighbors overlapping horizontally with clamped width
  for(const o of others){
   if(cell.x<o.x+o.w&&cell.x+w>o.x&&o.y>=cell.y+cell.h){
    if(cell.y+h>o.y)h=Math.max(MIN_H,o.y-cell.y);
   }
  }
  // Final safety check
  const candidate={...cell,w,h};
  if(others.some(o=>rectsOverlap(candidate,o))){
   return {cells:list,changed:false};
  }
  const changed=w!==cell.w||h!==cell.h;
  list[idx]=candidate;
  return {cells:list,changed};
 }

 function findFreeSlot(cells,prefW=6,prefH=12){
  for(let y=0;y<=GRID_ROWS-prefH;y++){
   for(let x=0;x<=GRID_COLS-prefW;x++){
    const cand={x,y,w:prefW,h:prefH};
    if(!cells.some(c=>rectsOverlap(cand,c)))return cand;
   }
  }
  for(let y=0;y<=GRID_ROWS-MIN_H;y++){
   for(let x=0;x<=GRID_COLS-MIN_W;x++){
    const cand={x,y,w:MIN_W,h:MIN_H};
    if(!cells.some(c=>rectsOverlap(cand,c)))return cand;
   }
  }
  return null;
 }

 function splitLargestCellForNew(cells,newCell){
  const list=cells.map(c=>({...c}));
  let bestIdx=-1,bestArea=0;
  list.forEach((c,i)=>{
   const area=c.w*c.h;
   if(area>bestArea&&(c.w>=MIN_W*2||c.h>=MIN_H*2)){bestArea=area;bestIdx=i}
  });
  if(bestIdx<0)return null;
  const host=list[bestIdx];
  if(host.w>=host.h&&host.w>=MIN_W*2){
   const w1=Math.floor(host.w/2);
   const w2=host.w-w1;
   list[bestIdx]={...host,w:w1};
   list.push(clampCell({...newCell,x:host.x+w1,y:host.y,w:w2,h:host.h}));
   return list;
  }
  if(host.h>=MIN_H*2){
   const h1=Math.floor(host.h/2);
   const h2=host.h-h1;
   list[bestIdx]={...host,h:h1};
   list.push(clampCell({...newCell,x:host.x,y:host.y+h1,w:host.w,h:h2}));
   return list;
  }
  return null;
 }

 function syncCellsWithStreams(cells,videoIds,{includePtt=true}={}){
  const validIds=new Set((Array.isArray(videoIds)?videoIds:[]).filter(id=>VIDEO_ID_RE.test(String(id||''))));
  if(!Array.isArray(cells)||!cells.length){
   return buildDefaultLayout([...validIds],{includePtt});
  }
  let next=cells.filter(c=>c.kind!=='video'||validIds.has(c.videoId)).map(c=>({...c}));
  const presentVideos=new Set(next.filter(c=>c.kind==='video').map(c=>c.videoId));
  for(const vid of validIds){
   if(presentVideos.has(vid))continue;
   const free=findFreeSlot(next,8,12);
   if(free){
    next.push({id:'video:'+vid,kind:'video',videoId:vid,...free});
   }else{
    const split=splitLargestCellForNew(next,{id:'video:'+vid,kind:'video',videoId:vid});
    if(split)next=split;
    else next.push(clampCell({id:'video:'+vid,kind:'video',videoId:vid,x:0,y:0,w:6,h:6}));
   }
  }
  if(includePtt&&!next.some(c=>c.kind==='ptt')){
   const free=findFreeSlot(next,6,12);
   if(free)next.push({id:'ptt0',kind:'ptt',chatIndex:0,...free});
  }
  return next;
 }

 function scaleCellsHorizontally(cells,fromW,toW){
  if(!cells.length||fromW<=0||toW<=0)return cells.map(c=>({...c}));
  return cells.map(c=>{
   const x0=Math.round((c.x*toW)/fromW);
   const x1=Math.round(((c.x+c.w)*toW)/fromW);
   return clampCell({...c,x:x0,w:Math.max(MIN_W,x1-x0)});
  });
 }

 function addPttColumn(cells,colW=6){
  const list=cells.map(c=>({...c}));
  if(list.some(c=>c.kind==='ptt'))return list;
  const free=findFreeSlot(list,colW,GRID_ROWS)||findFreeSlot(list,4,12);
  if(free){
   list.push({id:'ptt0',kind:'ptt',chatIndex:0,...free});
   return list;
  }
  const targetW=GRID_COLS-colW;
  const scaled=scaleCellsHorizontally(list,GRID_COLS,targetW);
  scaled.push({id:'ptt0',kind:'ptt',chatIndex:0,x:targetW,y:0,w:colW,h:GRID_ROWS});
  return scaled;
 }

 function addExtraChatCell(cells,videoCount=1){
  const list=cells.map(c=>({...c}));
  const usedChatIndexes=new Set(list.filter(c=>c.kind==='chat'||c.kind==='ptt').map(c=>Number(c.chatIndex)||0));
  let idx=1;
  while(usedChatIndexes.has(idx))idx++;
  const newCell={id:'chat'+idx,kind:'chat',chatIndex:idx,videoIndex:Math.min(idx,Math.max(0,videoCount-1))};
  const free=findFreeSlot(list,4,12);
  if(free){
   list.push({...newCell,...free});
   return list;
  }
  // Prefer splitting the PTT panel if large enough, else largest cell
  const pttIdx=list.findIndex(c=>c.kind==='ptt'&&(c.w>=MIN_W*2||c.h>=MIN_H*2));
  if(pttIdx>=0){
   const host=list[pttIdx];
   if(host.w>=MIN_W*2){
    const w1=Math.floor(host.w/2),w2=host.w-w1;
    list[pttIdx]={...host,w:w1};
    list.push({...newCell,x:host.x+w1,y:host.y,w:w2,h:host.h});
    return list;
   }
   const h1=Math.floor(host.h/2),h2=host.h-h1;
   list[pttIdx]={...host,h:h1};
   list.push({...newCell,x:host.x,y:host.y+h1,w:host.w,h:h2});
   return list;
  }
  const split=splitLargestCellForNew(list,newCell);
  return split||list;
 }

 function removeCell(cells,id){
  const removed=cells.find(c=>c.id===id);
  const remaining=cells.filter(c=>c.id!==id).map(c=>({...c}));
  if(removed&&remaining.length&&removed.y===0&&removed.h===GRID_ROWS&&removed.x+removed.w===GRID_COLS){
   const allLeft=remaining.every(c=>c.x+c.w<=removed.x);
   if(allLeft&&removed.x>0){
    return scaleCellsHorizontally(remaining,removed.x,GRID_COLS);
   }
  }
  return remaining;
 }

 return Object.freeze({
  GRID_COLS,
  GRID_ROWS,
  MIN_W,
  MIN_H,
  parseHolodexMultiview,
  encodeHolodexMultiview,
  toHolodexUrl,
  buildDefaultLayout,
  clampCell,
  rectsOverlap,
  moveOrSwapCell,
  resizeCell,
  syncCellsWithStreams,
  addPttColumn,
  addExtraChatCell,
  removeCell
 });
});
