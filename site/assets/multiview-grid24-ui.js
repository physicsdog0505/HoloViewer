'use strict';
(function(root){
 const Core=root.HoloViewerGrid24Core;
 if(!Core)return;

 function el(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text!==undefined)node.textContent=text;
  return node;
 }

 function createController(deps){
  const {
   workspace,
   pttPanel,
   toolbarMount,
   getStreams,
   getPlayerCards,
   getPlayers,
   getPttContext,
   getStreamAvatarUrl,
   isStreamTimelineVisible,
   isSidebarHidden,
   onSyncSidebarHidden,
   onStreamActivated,
   onImportHolodex,
   onLayoutChanged
  }=deps;

  let active=false;
  let editMode=false;
  let activeFamily='auto';
  const standbyVideoIds=new Set();
  let cells=[];
  const extraChatNodes=new Map();
  let ghostEl=null;
  let dragState=null;
  let toolbarEl=null;
  let rosterEl=null;
  let editBtn=null;
  let presetPopover=null;
  let importPopover=null;
  let importInput=null;
  let importPreview=null;
  let copyHolodexBtn=null;
  let copyTimer=null;

  function allAvailableVideoIds(){
   const streams=getStreams()||[];
   return streams.filter((s,i)=>{
    if(!s?.videoId)return false;
    if(typeof isStreamTimelineVisible==='function'&&!isStreamTimelineVisible(i))return false;
    return true;
   }).map(s=>String(s.videoId));
  }

  function currentVideoIds(){
   const avail=allAvailableVideoIds();
   const visible=avail.filter(id=>!standbyVideoIds.has(id));
   return visible.length?visible:avail.slice(0,1);
  }

  function renderRoster(){
   if(!rosterEl)return;
   const streams=getStreams()||[];
   if(streams.length<=1){
    rosterEl.hidden=true;
    rosterEl.replaceChildren();
    return;
   }
   rosterEl.hidden=false;
   const activeSet=new Set(currentVideoIds());
   rosterEl.replaceChildren();

   const countBadge=el('span','grid24-roster-count',`${activeSet.size}/${streams.length}`);
   countBadge.title='目前顯示中／全部成員數（點擊頭像可開關視窗）';
   rosterEl.append(countBadge);

   streams.forEach((stream,idx)=>{
    const vid=String(stream?.videoId||'');
    if(!vid)return;
    const timelineOk=typeof isStreamTimelineVisible==='function'?isStreamTimelineVisible(idx):true;
    const isOn=timelineOk&&activeSet.has(vid);
    const btn=el('button','grid24-roster-avatar'+(isOn?' is-on':' is-off'));
    btn.type='button';
    btn.disabled=!timelineOk;
    const label=stream?.label||vid;
    btn.title=!timelineOk
     ?`${label}（此時間點尚未開播／已結束）`
     :(isOn?`先收起：${label}`:`加入畫面：${label}`);
    btn.setAttribute('aria-pressed',String(isOn));

    const avatarUrl=typeof getStreamAvatarUrl==='function'?getStreamAvatarUrl(stream):'';
    if(avatarUrl){
     const img=document.createElement('img');
     img.src=avatarUrl;
     img.alt='';
     btn.append(img);
    }else{
     btn.append(el('span','grid24-roster-fallback',[...String(label)][0]||'H'));
    }

    btn.addEventListener('click',()=>{
     if(!timelineOk)return;
     const currentlyOn=activeSet.has(vid);
     if(currentlyOn){
      if(activeSet.size<=1)return; // keep at least 1 visible video
      standbyVideoIds.add(vid);
      const players=getPlayers()||[];
      try{players[idx]?.pauseVideo?.()}catch{}
      render();
      notifyChanged();
     }else{
      standbyVideoIds.delete(vid);
      render();
      if(typeof onStreamActivated==='function'){
       onStreamActivated(idx);
      }else{
       const players=getPlayers()||[];
       try{players[idx]?.playVideo?.()}catch{}
      }
      notifyChanged();
     }
    });
    rosterEl.append(btn);
   });
  }

  function ensureToolbar(){
   if(toolbarEl||!toolbarMount)return toolbarEl;
   toolbarEl=el('div','grid24-toolbar');
   toolbarEl.id='grid24Toolbar';
   toolbarEl.hidden=true;

   editBtn=el('button','grid24-btn grid24-edit-toggle','編輯版面');
   editBtn.type='button';
   editBtn.setAttribute('aria-pressed','false');
   editBtn.title='開啟後可拖拉移動、互換位置與縮放每個視窗';
   editBtn.addEventListener('click',()=>setEditMode(!editMode));

   const presetWrap=el('div','grid24-preset-wrap');
   const presetBtn=el('button','grid24-btn','套用預設 ▾');
   presetBtn.type='button';
   presetBtn.title='選擇版面示意圖快速套用';

   presetPopover=el('div','grid24-preset-popover');
   presetPopover.hidden=true;
   const presetGrid=el('div','grid24-preset-grid');
   const PRESET_CARDS=[
    {
     id:'auto',
     label:'自動滿版＋右側聊天室',
     boxes:[
      {x:0,y:0,w:9,h:12,t:'v'},{x:9,y:0,w:9,h:12,t:'v'},
      {x:0,y:12,w:9,h:12,t:'v'},{x:9,y:12,w:9,h:12,t:'v'},
      {x:18,y:0,w:6,h:24,t:'c'}
     ]
    },
    {
     id:'focus-2',
     label:'1 大＋2 小＋聊天室',
     boxes:[
      {x:0,y:0,w:17,h:24,t:'m'},
      {x:17,y:0,w:7,h:7,t:'v'},{x:17,y:7,w:7,h:7,t:'v'},
      {x:17,y:14,w:7,h:10,t:'c'}
     ]
    },
    {
     id:'focus-4',
     label:'1 大＋4 小＋聊天室',
     boxes:[
      {x:0,y:0,w:16,h:24,t:'m'},
      {x:16,y:0,w:4,h:7,t:'v'},{x:20,y:0,w:4,h:7,t:'v'},
      {x:16,y:7,w:4,h:7,t:'v'},{x:20,y:7,w:4,h:7,t:'v'},
      {x:16,y:14,w:8,h:10,t:'c'}
     ]
    },
    {
     id:'stage-strip',
     label:'1 大＋底排小窗＋右側聊天室',
     boxes:[
      {x:0,y:0,w:18,h:16,t:'m'},
      {x:0,y:16,w:6,h:8,t:'v'},{x:6,y:16,w:6,h:8,t:'v'},{x:12,y:16,w:6,h:8,t:'v'},
      {x:18,y:0,w:6,h:24,t:'c'}
     ]
    },
    {
     id:'dual-chat',
     label:'雙主畫面＋右側聊天室',
     boxes:[
      {x:0,y:0,w:9,h:24,t:'m'},{x:9,y:0,w:9,h:24,t:'m'},
      {x:18,y:0,w:6,h:24,t:'c'}
     ]
    },
    {
     id:'twin-4',
     label:'2 大＋4 小＋右側聊天室',
     boxes:[
      {x:0,y:0,w:12,h:12,t:'m'},{x:0,y:12,w:12,h:12,t:'m'},
      {x:12,y:0,w:6,h:6,t:'v'},{x:12,y:6,w:6,h:6,t:'v'},
      {x:12,y:12,w:6,h:6,t:'v'},{x:12,y:18,w:6,h:6,t:'v'},
      {x:18,y:0,w:6,h:24,t:'c'}
     ]
    },
    {
     id:'grid-5-center',
     label:'5 窗＋中下聊天室',
     boxes:[
      {x:0,y:0,w:8,h:12,t:'v'},{x:8,y:0,w:8,h:12,t:'v'},{x:16,y:0,w:8,h:12,t:'v'},
      {x:0,y:12,w:8,h:12,t:'v'},{x:8,y:12,w:8,h:12,t:'c'},{x:16,y:12,w:8,h:12,t:'v'}
     ]
    },
    {
     id:'equal-full',
     label:'全畫面等分（無聊天室）',
     boxes:[
      {x:0,y:0,w:12,h:12,t:'v'},{x:12,y:0,w:12,h:12,t:'v'},
      {x:0,y:12,w:12,h:12,t:'v'},{x:12,y:12,w:12,h:12,t:'v'}
     ]
    }
   ];

   PRESET_CARDS.forEach(item=>{
    const card=el('button','grid24-preset-card');
    card.type='button';
    const thumb=el('div','grid24-preset-thumb');
    item.boxes.forEach(b=>{
     const cell=el('span','grid24-thumb-cell is-'+b.t);
     cell.style.gridColumn=`${b.x+1} / span ${b.w}`;
     cell.style.gridRow=`${b.y+1} / span ${b.h}`;
     if(b.t==='c')cell.textContent='聊';
     thumb.append(cell);
    });
    const caption=el('span','grid24-preset-label',item.label);
    card.append(thumb,caption);
    card.addEventListener('click',()=>{
     presetPopover.hidden=true;
     applyPreset(item.id);
    });
    presetGrid.append(card);
   });
   presetPopover.append(presetGrid);
   presetBtn.addEventListener('click',()=>{
    if(importPopover)importPopover.hidden=true;
    presetPopover.hidden=!presetPopover.hidden;
   });
   presetWrap.append(presetBtn,presetPopover);

   const importWrap=el('div','grid24-import-wrap');
   const importBtn=el('button','grid24-btn','匯入 Holodex');
   importBtn.type='button';
   importBtn.title='貼上 Holodex Multiview 分享網址直接套用版面';

   importPopover=el('div','grid24-import-popover');
   importPopover.hidden=true;
   const popTitle=el('div','grid24-import-title','貼上 Holodex Multiview 分享網址');
   importInput=el('input','grid24-import-input');
   importInput.type='text';
   importInput.placeholder='https://holodex.net/multiview/AAIM...';
   importPreview=el('div','grid24-import-preview','支援完整網址或版面編碼字串');
   const popActions=el('div','grid24-import-actions');
   const applyBtn=el('button','grid24-btn grid24-btn-primary','套用版面');
   applyBtn.type='button';
   const cancelBtn=el('button','grid24-btn','取消');
   cancelBtn.type='button';
   popActions.append(applyBtn,cancelBtn);
   importPopover.append(popTitle,importInput,importPreview,popActions);

   importInput.addEventListener('input',()=>{
    const res=Core.parseHolodexMultiview(importInput.value);
    if(!importInput.value.trim()){
     importPreview.textContent='支援完整網址或版面編碼字串';
     importPreview.dataset.state='';
     return;
    }
    if(!res.ok){
     importPreview.textContent='無法解析，請確認貼入的是 Holodex 分享連結';
     importPreview.dataset.state='error';
     return;
    }
    const chatCount=res.cells.filter(c=>c.kind==='ptt'||c.kind==='chat').length;
    importPreview.textContent=`解析成功：${res.videoIds.length} 支影片、${chatCount} 個聊天室`;
    importPreview.dataset.state='ok';
   });

   applyBtn.addEventListener('click',()=>{
    const res=Core.parseHolodexMultiview(importInput.value);
    if(!res.ok){
     importPreview.textContent='無法解析，請確認貼入的是 Holodex 分享連結';
     importPreview.dataset.state='error';
     return;
    }
    importPopover.hidden=true;
    importInput.value='';
    standbyVideoIds.clear();
    activeFamily='custom';
    cells=res.cells;
    if(typeof onSyncSidebarHidden==='function'){
     onSyncSidebarHidden(!cells.some(c=>c.kind==='ptt'));
    }
    if(typeof onImportHolodex==='function'){
     onImportHolodex(res.videoIds,cells);
    }else{
     render();
     notifyChanged();
    }
   });
   cancelBtn.addEventListener('click',()=>{importPopover.hidden=true});
   importBtn.addEventListener('click',()=>{
    if(presetPopover)presetPopover.hidden=true;
    importPopover.hidden=!importPopover.hidden;
    if(!importPopover.hidden)importInput.focus();
   });
   importWrap.append(importBtn,importPopover);

   copyHolodexBtn=el('button','grid24-btn','在 Holodex 開啟');
   copyHolodexBtn.type='button';
   copyHolodexBtn.title='將目前版面匯出並另開分頁在 Holodex Multiview 開啟';
   copyHolodexBtn.addEventListener('click',()=>{
    const url=Core.toHolodexUrl(cells);
    if(!url)return;
    window.open(url,'_blank','noopener,noreferrer');
   });

   rosterEl=el('div','grid24-roster');
   rosterEl.id='grid24Roster';
   rosterEl.hidden=true;
   toolbarEl.append(editBtn,presetWrap,importWrap,copyHolodexBtn,rosterEl);
   if(typeof toolbarMount==='function'){
    toolbarMount(toolbarEl);
   }else{
    toolbarMount.append(toolbarEl);
   }
   return toolbarEl;
  }

  function setEditMode(on){
   editMode=Boolean(on)&&active;
   workspace.classList.toggle('grid24-editing',editMode);
   if(editBtn){
    editBtn.classList.toggle('active',editMode);
    editBtn.setAttribute('aria-pressed',String(editMode));
    editBtn.textContent=editMode?'完成編輯':'編輯版面';
   }
  }

  function notifyChanged(){
   if(typeof onLayoutChanged==='function')onLayoutChanged(cells);
  }

  function ensureCellChrome(node,cell,labelText,{removable=false}={}){
   if(!node)return;
   let handle=node.querySelector(':scope > .grid24-drag-handle');
   if(!handle){
    handle=el('div','grid24-drag-handle');
    const title=el('span','grid24-handle-title');
    const sizeBadge=el('span','grid24-handle-size');
    handle.append(title,sizeBadge);
    if(removable){
     const rm=el('button','grid24-handle-remove','×');
     rm.type='button';
     rm.title='移除此聊天室格';
     rm.addEventListener('pointerdown',e=>e.stopPropagation());
     rm.addEventListener('click',e=>{
      e.stopPropagation();
      cells=Core.removeCell(cells,node.dataset.grid24Id||'',{family:activeFamily});
      render();
      notifyChanged();
     });
     handle.append(rm);
    }
    handle.addEventListener('pointerdown',e=>beginPointerOp(e,'move',node.dataset.grid24Id||''));
    node.append(handle);
   }
   node.dataset.grid24Id=cell.id;
   const titleEl=handle.querySelector('.grid24-handle-title');
   const sizeEl=handle.querySelector('.grid24-handle-size');
   if(titleEl)titleEl.textContent=labelText;
   if(sizeEl)sizeEl.textContent=`${cell.w}×${cell.h}`;

   let resize=node.querySelector(':scope > .grid24-resize-handle');
   if(!resize){
    resize=el('div','grid24-resize-handle');
    resize.title='拖拉調整視窗大小';
    resize.addEventListener('pointerdown',e=>beginPointerOp(e,'resize',node.dataset.grid24Id||''));
    node.append(resize);
   }
  }

  function applyCellBox(node,cell){
   if(!node)return;
   node.style.setProperty('--g24-x',String(cell.x));
   node.style.setProperty('--g24-y',String(cell.y));
   node.style.setProperty('--g24-w',String(cell.w));
   node.style.setProperty('--g24-h',String(cell.h));
   node.classList.add('grid24-cell');
  }

  function clearCellBox(node){
   if(!node)return;
   node.style.removeProperty('--g24-x');
   node.style.removeProperty('--g24-y');
   node.style.removeProperty('--g24-w');
   node.style.removeProperty('--g24-h');
   node.classList.remove('grid24-cell');
   delete node.dataset.grid24Id;
  }

  function buildExtraChatUrl(stream){
   if(!stream||!stream.videoId)return '';
   const ctx=typeof getPttContext==='function'?getPttContext():{mode:'live'};
   const mode=ctx?.mode==='vod'?'vod':'live';
   let seekSeconds=0;
   if(mode==='vod'){
    const streams=getStreams()||[];
    const idx=streams.findIndex(s=>s.videoId===stream.videoId);
    const players=getPlayers()||[];
    try{seekSeconds=Number(players[idx]?.getCurrentTime?.())||0}catch{}
   }
   if(root.HoloViewerYouTubeChat?.buildUrl){
    const built=root.HoloViewerYouTubeChat.buildUrl({
     videoId:String(stream.videoId),
     channelId:String(stream.channelId||''),
     mode,
     seekSeconds
    });
    if(built)return built;
   }
   const domain=encodeURIComponent(location.hostname||'localhost');
   return `https://www.youtube.com/live_chat?v=${encodeURIComponent(stream.videoId)}&embed_domain=${domain}`;
  }

  function ensureExtraChatCard(cell){
   const streams=getStreams()||[];
   let card=extraChatNodes.get(cell.id);
   if(!card){
    card=el('aside','grid24-extra-chat');
    const head=el('div','grid24-extra-chat-head');
    const badge=el('span','grid24-extra-chat-badge','YT Chat');
    const select=el('select','grid24-extra-chat-select');
    select.setAttribute('aria-label','選擇聊天室對應影片');
    select.addEventListener('change',()=>{
     const target=cells.find(c=>c.id===cell.id);
     if(target){
      target.videoIndex=Number(select.value)||0;
      refreshExtraChatIframe(card,target);
     }
    });
    const closeBtn=el('button','grid24-extra-chat-close','×');
    closeBtn.type='button';
    closeBtn.title='移除此聊天室格';
    closeBtn.addEventListener('click',()=>{
     cells=Core.removeCell(cells,cell.id);
     render();
     notifyChanged();
    });
    head.append(badge,select,closeBtn);
    const frame=document.createElement('iframe');
    frame.className='grid24-extra-chat-frame';
    frame.title='YouTube Chat';
    frame.referrerPolicy='strict-origin-when-cross-origin';
    card.append(head,frame);
    workspace.append(card);
    extraChatNodes.set(cell.id,card);
   }
   const select=card.querySelector('.grid24-extra-chat-select');
   const selectedIdx=Math.max(0,Math.min(Math.max(0,streams.length-1),Number(cell.videoIndex)||0));
   cell.videoIndex=selectedIdx;
   const optionsKey=streams.map(s=>`${s.videoId}:${s.label||s.videoId}`).join('|');
   if(select.dataset.optionsKey!==optionsKey){
    select.replaceChildren();
    streams.forEach((s,i)=>{
     const opt=document.createElement('option');
     opt.value=String(i);
     opt.textContent=s.label||s.videoId;
     select.append(opt);
    });
    select.dataset.optionsKey=optionsKey;
   }
   select.value=String(selectedIdx);
   refreshExtraChatIframe(card,cell);
   return card;
  }

  function refreshExtraChatIframe(card,cell){
   const streams=getStreams()||[];
   const stream=streams[Number(cell.videoIndex)||0]||streams[0]||null;
   const frame=card.querySelector('.grid24-extra-chat-frame');
   if(!frame)return;
   const nextUrl=buildExtraChatUrl(stream);
   if(nextUrl&&frame.dataset.chatSrc!==nextUrl){
    frame.dataset.chatSrc=nextUrl;
    frame.src=nextUrl;
   }else if(!nextUrl&&frame.dataset.chatSrc){
    delete frame.dataset.chatSrc;
    frame.removeAttribute('src');
   }
  }

  function cleanupUnusedExtraChats(activeIds){
   for(const [id,node] of extraChatNodes.entries()){
    if(!activeIds.has(id)){
     node.remove();
     extraChatNodes.delete(id);
    }
   }
  }

  function ensureGhost(){
   if(!ghostEl){
    ghostEl=el('div','grid24-ghost');
    ghostEl.hidden=true;
    workspace.append(ghostEl);
   }
   return ghostEl;
  }

  function beginPointerOp(event,type,cellId){
   if(!active||!editMode||event.button!==0)return;
   const cell=cells.find(c=>c.id===cellId);
   if(!cell)return;
   event.preventDefault();
   event.stopPropagation();

   const rect=workspace.getBoundingClientRect();
   if(!rect.width||!rect.height)return;
   const ghost=ensureGhost();
   ghost.hidden=false;
   ghost.dataset.state='move';
   applyCellBox(ghost,cell);

   dragState={
    type,
    cellId,
    pointerId:event.pointerId,
    startX:event.clientX,
    startY:event.clientY,
    colW:rect.width/Core.GRID_COLS,
    rowH:rect.height/Core.GRID_ROWS,
    orig:{...cell},
    preview:{...cell},
    action:'none'
   };
   document.body.classList.add('grid24-interacting');
   window.addEventListener('pointermove',onPointerMove);
   window.addEventListener('pointerup',onPointerEnd);
   window.addEventListener('pointercancel',onPointerEnd);
  }

  function onPointerMove(event){
   if(!dragState)return;
   const dxCols=Math.round((event.clientX-dragState.startX)/dragState.colW);
   const dyRows=Math.round((event.clientY-dragState.startY)/dragState.rowH);
   const ghost=ensureGhost();

   if(dragState.type==='move'){
    const nx=dragState.orig.x+dxCols;
    const ny=dragState.orig.y+dyRows;
    const res=Core.moveOrSwapCell(cells,dragState.cellId,nx,ny);
    const updated=res.cells.find(c=>c.id===dragState.cellId)||dragState.orig;
    dragState.preview=updated;
    dragState.action=res.action;
    applyCellBox(ghost,updated);
    ghost.dataset.state=res.action==='swap'?'swap':(res.action==='blocked'?'blocked':'move');
   }else{
    const nw=dragState.orig.w+dxCols;
    const nh=dragState.orig.h+dyRows;
    const minSpan=typeof Core.minVideoGridSpan==='function'
     ?Core.minVideoGridSpan(dragState.colW,dragState.rowH)
     :null;
    const res=Core.resizeCell(cells,dragState.cellId,nw,nh,minSpan);
    const updated=res.cells.find(c=>c.id===dragState.cellId)||dragState.orig;
    dragState.preview=updated;
    dragState.action=res.changed?'resize':'blocked';
    applyCellBox(ghost,updated);
    ghost.dataset.state=res.changed?'move':'blocked';
   }
  }

  function onPointerEnd(){
   if(!dragState)return;
   window.removeEventListener('pointermove',onPointerMove);
   window.removeEventListener('pointerup',onPointerEnd);
   window.removeEventListener('pointercancel',onPointerEnd);
   document.body.classList.remove('grid24-interacting');
   if(ghostEl)ghostEl.hidden=true;

   const {type,cellId,preview,orig,colW,rowH}=dragState;
   dragState=null;

   if(type==='move'){
    const res=Core.moveOrSwapCell(cells,cellId,preview.x,preview.y);
    if(res.action==='move'||res.action==='swap'){
     activeFamily='custom';
     cells=res.cells;
     render();
     notifyChanged();
    }
   }else{
    const minSpan=typeof Core.minVideoGridSpan==='function'
     ?Core.minVideoGridSpan(colW,rowH)
     :null;
    const res=Core.resizeCell(cells,cellId,preview.w,preview.h,minSpan);
    if(res.changed&&(preview.w!==orig.w||preview.h!==orig.h)){
     activeFamily='custom';
     cells=res.cells;
     render();
     notifyChanged();
    }
   }
  }

  function render(){
   if(!active)return;
   const streams=getStreams()||[];
   const cards=getPlayerCards()||[];
   const videoIds=currentVideoIds();
   const includePtt=!isSidebarHidden();
   cells=Core.syncCellsWithStreams(cells,videoIds,{includePtt,family:activeFamily});

   const cardByVideo=new Map();
   streams.forEach((s,i)=>{if(s?.videoId&&cards[i])cardByVideo.set(s.videoId,cards[i])});
   const placedVideos=new Set();

   let pttPlaced=false;

   for(const cell of cells){
    if(cell.kind==='video'){
     const card=cardByVideo.get(cell.videoId);
     if(card){
      placedVideos.add(cell.videoId);
      card.hidden=false;
      card.classList.remove('viewer-hidden');
      applyCellBox(card,cell);
      const stream=streams.find(s=>s.videoId===cell.videoId);
      ensureCellChrome(card,cell,stream?.label||cell.videoId,{removable:false});
     }
    }else if(cell.kind==='ptt'){
     if(pttPanel&&!isSidebarHidden()){
      pttPlaced=true;
      pttPanel.hidden=false;
      applyCellBox(pttPanel,cell);
      ensureCellChrome(pttPanel,cell,'聊天室（PTT / YT）',{removable:true});
     }
    }
   }

   // Hide any standby / unplaced video cards cleanly without destroying their iframes
   streams.forEach((s,i)=>{
    const card=cards[i];
    if(!card||!s?.videoId)return;
    if(!placedVideos.has(s.videoId)){
     clearCellBox(card);
     card.hidden=true;
    }
   });

   if(pttPanel&&!pttPlaced){
    clearCellBox(pttPanel);
    pttPanel.hidden=true;
   }
   if(typeof onSyncSidebarHidden==='function'){
    onSyncSidebarHidden(!pttPlaced);
   }
   renderRoster();
   cleanupUnusedExtraChats(new Set());
  }

  const PRESET_CAPS={
   'dual-chat':2,
   'focus-2':3,
   'focus-4':5,
   'stage-strip':5,
   'grid-5-center':5,
   'twin-4':6
  };

  function applyPreset(presetName,preferredVideoIds=null){
   activeFamily=presetName||'auto';
   const avail=allAvailableVideoIds();
   const availSet=new Set(avail);
   // Build ordered video list: explicit preferredVideoIds > currently visible cells (largest first) > remaining avail
   const ordered=[];
   const seen=new Set();
   const pushVid=vid=>{
    if(vid&&availSet.has(vid)&&!seen.has(vid)){seen.add(vid);ordered.push(vid);}
   };
   if(Array.isArray(preferredVideoIds)&&preferredVideoIds.length){
    preferredVideoIds.forEach(pushVid);
   }else{
    const curVisible=cells
     .filter(c=>c&&c.kind==='video'&&c.videoId)
     .slice()
     .sort((a,b)=>((Number(b.w)||0)*(Number(b.h)||0))-((Number(a.w)||0)*(Number(a.h)||0))||a.y-b.y||a.x-b.x);
    curVisible.forEach(c=>pushVid(c.videoId));
   }
   avail.forEach(pushVid);

   const cap=PRESET_CAPS[presetName]||null;
   let shownVids=ordered;
   if(cap){
    shownVids=ordered.slice(0,cap);
    standbyVideoIds.clear();
    const players=getPlayers()||[];
    const streams=getStreams()||[];
    ordered.slice(cap).forEach(vid=>{
     standbyVideoIds.add(vid);
     const idx=streams.findIndex(s=>s.videoId===vid);
     if(idx>=0){try{players[idx]?.pauseVideo?.()}catch{}}
    });
   }else if(presetName==='auto'||presetName==='equal-full'){
    standbyVideoIds.clear();
   }
   const wantChat=presetName!=='equal-full';
   if(typeof onSyncSidebarHidden==='function'){
    onSyncSidebarHidden(!wantChat);
   }
   cells=Core.buildDefaultLayout(shownVids,{
    includePtt:wantChat,
    preset:presetName
   });
   render();
   notifyChanged();
  }

  function activate({initialEncoded=''}={}){
   active=true;
   ensureToolbar();
   if(toolbarEl)toolbarEl.hidden=false;
   if(initialEncoded){
    const parsed=Core.parseHolodexMultiview(initialEncoded);
    if(parsed.ok){
     cells=parsed.cells;
     activeFamily='custom';
     const presentVids=new Set(parsed.videoIds||[]);
     if(presentVids.size>=1){
      standbyVideoIds.clear();
      for(const vid of allAvailableVideoIds()){
       if(!presentVids.has(vid))standbyVideoIds.add(vid);
      }
     }
    }
   }
   if(!cells.length){
    activeFamily='auto';
    cells=Core.buildDefaultLayout(currentVideoIds(),{includePtt:!isSidebarHidden(),preset:'auto'});
   }
   render();
  }

  function deactivate(){
   if(!active&&!extraChatNodes.size)return;
   active=false;
   setEditMode(false);
   if(toolbarEl)toolbarEl.hidden=true;
   if(presetPopover)presetPopover.hidden=true;
   if(importPopover)importPopover.hidden=true;
   const cards=getPlayerCards()||[];
   cards.forEach(c=>clearCellBox(c));
   if(pttPanel)clearCellBox(pttPanel);
   cleanupUnusedExtraChats(new Set());
  }

  function getEncodedParam(){
   return cells.length?Core.encodeHolodexMultiview(cells,{holodexCompat:false}):'';
  }

  function setCells(nextCells){
   if(Array.isArray(nextCells)&&nextCells.length){
    cells=nextCells.map(c=>Core.clampCell(c));
   }
  }

  let savedCustomWithChat=null;
  let savedCustomWithoutChat=null;

  function scaleCustomVideoCellsHorizontally(videoCells,fromCols,toCols){
   if(!videoCells.length||fromCols<=0||toCols<=0)return null;
   const scaled=videoCells.map(c=>{
    const x0=Math.round((c.x*toCols)/fromCols);
    const x1=Math.max(x0+Core.MIN_W,Math.round(((c.x+c.w)*toCols)/fromCols));
    return Core.clampCell({...c,x:x0,w:Math.min(toCols-x0,x1-x0)});
   });
   for(let i=0;i<scaled.length;i++){
    if(scaled[i].x+scaled[i].w>toCols)return null;
    for(let j=i+1;j<scaled.length;j++){
     if(Core.rectsOverlap(scaled[i],scaled[j]))return null;
    }
   }
   return scaled;
  }

  function handleSidebarToggle(hidden){
   if(!active)return;
   if(activeFamily==='custom'){
    const vidsOnly=cells.filter(c=>c.kind==='video');
    const pttCell=cells.find(c=>c.kind==='ptt');
    if(hidden){
     savedCustomWithChat=cells.map(c=>({...c}));
     if(savedCustomWithoutChat&&savedCustomWithoutChat.length===vidsOnly.length){
      cells=savedCustomWithoutChat.map(c=>({...c}));
     }else if(pttCell&&pttCell.x>=16&&vidsOnly.every(c=>c.x+c.w<=pttCell.x)){
      const expanded=scaleCustomVideoCellsHorizontally(vidsOnly,pttCell.x,Core.GRID_COLS);
      cells=expanded||Core.removeCell(cells,'ptt0',{family:activeFamily});
     }else{
      cells=vidsOnly.length?vidsOnly.map(c=>({...c})):Core.removeCell(cells,'ptt0',{family:activeFamily});
     }
    }else{
     savedCustomWithoutChat=vidsOnly.map(c=>({...c}));
     if(savedCustomWithChat&&savedCustomWithChat.filter(c=>c.kind==='video').length===vidsOnly.length){
      cells=savedCustomWithChat.map(c=>({...c}));
     }else{
      const maxRight=Math.max(1,...vidsOnly.map(c=>c.x+c.w));
      const shrunk=maxRight<=18
       ?vidsOnly.map(c=>({...c}))
       :scaleCustomVideoCellsHorizontally(vidsOnly,Core.GRID_COLS,18);
      if(shrunk){
       cells=[...shrunk,{id:'ptt0',kind:'ptt',chatIndex:0,x:18,y:0,w:6,h:Core.GRID_ROWS}];
      }else{
       cells=Core.addPttColumn(cells,{family:activeFamily});
      }
     }
    }
    render();
    notifyChanged();
    return;
   }
   if(hidden){
    cells=Core.removeCell(cells,'ptt0',{family:activeFamily});
   }else{
    cells=Core.addPttColumn(cells,{family:activeFamily});
   }
   render();
   notifyChanged();
  }

   function getMainVideoId(){
    const videoCells=cells.filter(c=>c&&c.kind==='video');
    if(!videoCells.length)return null;
    let mainCell=videoCells[0];
    for(const c of videoCells){
     const areaC=(Number(c.w)||0)*(Number(c.h)||0);
     const areaM=(Number(mainCell.w)||0)*(Number(mainCell.h)||0);
     if(areaC>areaM||(areaC===areaM&&((c.y<mainCell.y)||(c.y===mainCell.y&&c.x<mainCell.x)))){
      mainCell=c;
     }
    }
    return mainCell?.videoId||null;
   }

   function promoteVideo(videoId){
    const vid=String(videoId||'').trim();
    if(!vid||!active)return false;
    const videoCells=cells.filter(c=>c&&c.kind==='video');
    if(!videoCells.length)return false;
    // Pick the largest video slot (tie-break by top-left: smallest y, then smallest x)
    let mainCell=videoCells[0];
    for(const c of videoCells){
     const areaC=(Number(c.w)||0)*(Number(c.h)||0);
     const areaM=(Number(mainCell.w)||0)*(Number(mainCell.h)||0);
     if(areaC>areaM||(areaC===areaM&&((c.y<mainCell.y)||(c.y===mainCell.y&&c.x<mainCell.x)))){
      mainCell=c;
     }
    }
    if(mainCell.videoId===vid)return true;
    const targetCell=videoCells.find(c=>c.videoId===vid);
    if(targetCell){
     // Swap videoId between mainCell and targetCell so target occupies the big main slot cleanly
     const oldMainVid=mainCell.videoId;
     mainCell.videoId=vid;
     targetCell.videoId=oldMainVid;
    }else{
     // Target is currently in standby: swap it into the main slot
     standbyVideoIds.delete(vid);
     if(mainCell.videoId)standbyVideoIds.add(mainCell.videoId);
     mainCell.videoId=vid;
    }
    render();
    renderRoster();
    notifyChanged();
    if(typeof onStreamActivated==='function'){
     try{onStreamActivated(vid);}catch{}
    }
    return true;
   }

   return Object.freeze({
    activate,
    deactivate,
    render,
    renderRoster,
    applyPreset,
    promoteVideo,
    getMainVideoId,
    setEditMode,
   setCells,
   handleSidebarToggle,
   getCells:()=>cells.map(c=>({...c})),
   getActivePreset:()=>activeFamily,
   getEncodedParam,
   isActive:()=>active
  });
 }

 root.HoloViewerGrid24UI=Object.freeze({createController});
})(typeof globalThis!=='undefined'?globalThis:window);
