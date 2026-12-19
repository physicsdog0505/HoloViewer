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
   if(pttMatch||chatMatch){
    if(!hasPrimaryPanel){
     hasPrimaryPanel=true;
     cells.push(clampCell({id:'ptt0',kind:'ptt',chatIndex:0,x,y,w,h}));
    }else{
     // Single unified chat panel mode: merge adjacent chat slots so no gap is left
     const pttCell=cells.find(c=>c.kind==='ptt');
     if(pttCell&&pttCell.y===y&&pttCell.h===h&&pttCell.x+pttCell.w===x){
      pttCell.w=Math.min(GRID_COLS-pttCell.x,pttCell.w+w);
     }else if(pttCell&&pttCell.x===x&&pttCell.w===w&&pttCell.y+pttCell.h===y){
      pttCell.h=Math.min(GRID_ROWS-pttCell.y,pttCell.h+h);
     }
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

 const AUTO_PRESETS={
  1:[{x:0,y:0,w:24,h:24}],
  2:[{x:0,y:0,w:12,h:24},{x:12,y:0,w:12,h:24}],
  3:[{x:0,y:0,w:12,h:24},{x:12,y:0,w:12,h:12},{x:12,y:12,w:12,h:12}],
  4:[{x:0,y:0,w:12,h:12},{x:0,y:12,w:12,h:12},{x:12,y:0,w:12,h:12},{x:12,y:12,w:12,h:12}],
  5:[{x:0,y:0,w:12,h:12},{x:0,y:12,w:12,h:12},{x:12,y:0,w:12,h:8},{x:12,y:8,w:12,h:8},{x:12,y:16,w:12,h:8}],
  6:[{x:0,y:0,w:8,h:12},{x:0,y:12,w:8,h:12},{x:8,y:0,w:8,h:12},{x:8,y:12,w:8,h:12},{x:16,y:0,w:8,h:12},{x:16,y:12,w:8,h:12}],
  7:[
   {x:0,y:0,w:9,h:12},{x:0,y:12,w:9,h:12},
   {x:9,y:0,w:9,h:12},{x:9,y:12,w:9,h:12},
   {x:18,y:0,w:6,h:8},{x:18,y:8,w:6,h:8},{x:18,y:16,w:6,h:8}
  ],
  8:[
   {x:0,y:0,w:10,h:12},{x:0,y:12,w:10,h:12},
   {x:10,y:0,w:7,h:8},{x:10,y:8,w:7,h:8},{x:10,y:16,w:7,h:8},
   {x:17,y:0,w:7,h:8},{x:17,y:8,w:7,h:8},{x:17,y:16,w:7,h:8}
  ],
  9:[
   {x:0,y:0,w:8,h:8},{x:0,y:8,w:8,h:8},{x:0,y:16,w:8,h:8},
   {x:8,y:0,w:8,h:8},{x:8,y:8,w:8,h:8},{x:8,y:16,w:8,h:8},
   {x:16,y:0,w:8,h:8},{x:16,y:8,w:8,h:8},{x:16,y:16,w:8,h:8}
  ]
 };

 function autoGridSlots(count){
  if(count<=0)return [];
  if(AUTO_PRESETS[count])return AUTO_PRESETS[count].map(r=>({...r}));
  return splitGridArea(count,0,0,GRID_COLS,GRID_ROWS);
 }

 function reflowCells(cells){
  const list=cells.map(c=>({...c}));
  const slots=autoGridSlots(list.length);
  return list.map((cell,i)=>clampCell({...cell,...slots[i]}));
 }

 function buildDefaultLayout(videoIds,{includePtt=true,preset='auto'}={}){
  const vids=(Array.isArray(videoIds)?videoIds:[]).filter(id=>VIDEO_ID_RE.test(String(id||'')));
  const cells=[];

  if((preset==='focus'||preset==='focus-2'||preset==='focus-4'||preset==='focus-ptt')&&vids.length>=1){
   const smallCount=vids.length-1;
   if(smallCount===0){
    if(includePtt){
     return [
      {id:'video:'+vids[0],kind:'video',videoId:vids[0],x:0,y:0,w:18,h:24},
      {id:'ptt0',kind:'ptt',chatIndex:0,x:18,y:0,w:6,h:24}
     ];
    }
    return [{id:'video:'+vids[0],kind:'video',videoId:vids[0],x:0,y:0,w:24,h:24}];
   }

   // Smooth Focus family progression: 1+1 -> 1+2 -> 1+3 -> 1+4 -> 1+4+bottom
   const maxRightSmall=preset==='focus-2'?2:4;
   const rightVids=vids.slice(1,1+maxRightSmall);
   const overflowVids=vids.slice(1+maxRightSmall);
   const useTwoColRight=preset==='focus-4'||rightVids.length>=3;
   const sideW=useTwoColRight?8:7;
   const mainW=GRID_COLS-sideW;
   const pttH=includePtt?10:0;
   const sideVidH=GRID_ROWS-pttH;

   if(overflowVids.length){
    const mainH=17;
    const bottomH=GRID_ROWS-mainH;
    cells.push({id:'video:'+vids[0],kind:'video',videoId:vids[0],x:0,y:0,w:mainW,h:mainH});
    const n=overflowVids.length;
    overflowVids.forEach((vid,i)=>{
     const x0=Math.floor((i*mainW)/n);
     const x1=Math.floor(((i+1)*mainW)/n);
     cells.push({id:'video:'+vid,kind:'video',videoId:vid,x:x0,y:mainH,w:Math.max(1,x1-x0),h:bottomH});
    });
   }else{
    cells.push({id:'video:'+vids[0],kind:'video',videoId:vids[0],x:0,y:0,w:mainW,h:GRID_ROWS});
   }

   if(!useTwoColRight){
    // 1 or 2 small videos stacked cleanly on the right
    const count=rightVids.length;
    const rowH=Math.floor(sideVidH/count);
    rightVids.forEach((vid,i)=>{
     const h=i===count-1?(sideVidH-rowH*i):rowH;
     cells.push({id:'video:'+vid,kind:'video',videoId:vid,x:mainW,y:i*rowH,w:sideW,h});
    });
   }else if(rightVids.length===3&&!includePtt){
    // 1 big + 3 small stacked full height (zero chat)
    const rowH=Math.floor(GRID_ROWS/3);
    rightVids.forEach((vid,i)=>{
     const h=i===2?(GRID_ROWS-rowH*2):rowH;
     cells.push({id:'video:'+vid,kind:'video',videoId:vid,x:mainW,y:i*rowH,w:sideW,h});
    });
   }else if(rightVids.length===3){
    // 1 big + 3 small + chat: top row 2 small (4x7 x2), mid row 1 small (8x7), bottom chat (8x10)
    const halfW=Math.floor(sideW/2);
    const hTop=Math.floor(sideVidH/2);
    const hMid=sideVidH-hTop;
    cells.push({id:'video:'+rightVids[0],kind:'video',videoId:rightVids[0],x:mainW,y:0,w:halfW,h:hTop});
    cells.push({id:'video:'+rightVids[1],kind:'video',videoId:rightVids[1],x:mainW+halfW,y:0,w:sideW-halfW,h:hTop});
    cells.push({id:'video:'+rightVids[2],kind:'video',videoId:rightVids[2],x:mainW,y:hTop,w:sideW,h:hMid});
   }else{
    // 4 small videos in clean 2x2 grid inside sideW=8
    const halfW=Math.floor(sideW/2);
    const rows=rightVids.length<=2?1:2;
    const rowH=Math.floor(sideVidH/rows);
    rightVids.forEach((vid,i)=>{
     const r=Math.floor(i/2),c=i%2;
     const w=c===0?halfW:(sideW-halfW);
     const h=r===rows-1?(sideVidH-rowH*r):rowH;
     cells.push({id:'video:'+vid,kind:'video',videoId:vid,x:mainW+(c===0?0:halfW),y:r*rowH,w,h});
    });
   }

   if(includePtt){
    cells.push({id:'ptt0',kind:'ptt',chatIndex:0,x:mainW,y:sideVidH,w:sideW,h:pttH});
   }
   return cells;
  }

  if(preset==='equal-full'||!includePtt){
   const items=vids.map(vid=>({id:'video:'+vid,kind:'video',videoId:vid}));
   return reflowCells(items);
  }

  // Default 'auto': treat PTT chat as one equal cell in the N-cell Holodex auto-grid
  if(vids.length===1&&includePtt){
   return [
    {id:'video:'+vids[0],kind:'video',videoId:vids[0],x:0,y:0,w:18,h:24},
    {id:'ptt0',kind:'ptt',chatIndex:0,x:18,y:0,w:6,h:24}
   ];
  }
  const items=vids.map(vid=>({id:'video:'+vid,kind:'video',videoId:vid}));
  if(includePtt)items.push({id:'ptt0',kind:'ptt',chatIndex:0});
  return reflowCells(items);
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

 function syncCellsWithStreams(cells,videoIds,{includePtt=true,family='auto'}={}){
  const validList=(Array.isArray(videoIds)?videoIds:[]).filter(id=>VIDEO_ID_RE.test(String(id||'')));
  const validIds=new Set(validList);
  if(!Array.isArray(cells)||!cells.length){
   return buildDefaultLayout(validList,{includePtt,preset:family==='custom'?'auto':family});
  }
  const existingVideos=cells.filter(c=>c.kind==='video').map(c=>c.videoId);
  const hasPtt=cells.some(c=>c.kind==='ptt');
  const removedAny=existingVideos.some(id=>!validIds.has(id));
  const addedAny=validList.some(id=>!existingVideos.includes(id));
  let next=cells.filter(c=>c.kind==='ptt'||(c.kind==='video'&&validIds.has(c.videoId))).map(c=>({...c}));
  if(!removedAny&&!addedAny)return next;

  // Custom manually-edited layout: preserve user positions (use free space or split largest cell)
  if(family==='custom'){
   const presentVideos=new Set(next.filter(c=>c.kind==='video').map(c=>c.videoId));
   for(const vid of validList){
    if(presentVideos.has(vid))continue;
    const free=findFreeSlot(next,6,8);
    if(free){
     next.push({id:'video:'+vid,kind:'video',videoId:vid,...free});
    }else{
     const split=splitLargestCellForNew(next,{id:'video:'+vid,kind:'video',videoId:vid});
     if(split)next=split;
     else next.push(clampCell({id:'video:'+vid,kind:'video',videoId:vid,x:0,y:0,w:6,h:6}));
    }
   }
   return next;
  }

  // Preset family evolution (auto / focus / equal-full): preserve order & reflow smoothly
  const orderedVideos=[...existingVideos.filter(id=>validIds.has(id)),...validList.filter(id=>!existingVideos.includes(id))];
  return buildDefaultLayout(orderedVideos,{includePtt:hasPtt,preset:family});
 }

 function addPttColumn(cells,{family='auto'}={}){
  const list=cells.map(c=>({...c}));
  if(list.some(c=>c.kind==='ptt'))return list;
  if(family==='custom'){
   const free=findFreeSlot(list,6,12);
   if(free){
    list.push({id:'ptt0',kind:'ptt',chatIndex:0,...free});
    return list;
   }
   const split=splitLargestCellForNew(list,{id:'ptt0',kind:'ptt',chatIndex:0});
   if(split)return split;
  }
  const vids=list.filter(c=>c.kind==='video').map(c=>c.videoId);
  return buildDefaultLayout(vids,{includePtt:true,preset:family==='equal-full'?'auto':family});
 }

 function removeCell(cells,id,{family='auto'}={}){
  const remaining=cells.filter(c=>c.id!==id).map(c=>({...c}));
  if(!remaining.length)return [];
  if(family==='custom')return remaining;
  const vids=remaining.filter(c=>c.kind==='video').map(c=>c.videoId);
  const hasPtt=remaining.some(c=>c.kind==='ptt');
  return buildDefaultLayout(vids,{includePtt:hasPtt,preset:family});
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
  autoGridSlots,
  reflowCells,
  addPttColumn,
  removeCell
 });
});
