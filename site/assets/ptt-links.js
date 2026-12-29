'use strict';

(()=>{
 const URL_RE=/https?:\/\/[^\s<>"']+/gi;
 const TRAILING=/[.,!?;:\)\]\}、。！？；：」』】]+$/;
 const IMAGE_EXT=/\.(?:avif|gif|jpe?g|png|webp)$/i;
 const IMAGE_HOSTS=new Set(['i.imgur.com','i.urusai.cc','i.meee.com.tw','dec.2chan.net']);
 const NON_IMAGE_HOSTS=new Set(['youtube.com','www.youtube.com','m.youtube.com','youtu.be','www.youtu.be']);
 const previewMedia=window.matchMedia('(hover:hover) and (pointer:fine)');
 let preview=null;
 let previewImage=null;
 let previewTimer=0;
 let previewLink=null;
 let pointerX=0;
 let pointerY=0;

 function splitTrailing(raw){
  const match=String(raw||'').match(TRAILING);
  if(!match)return [String(raw||''),''];
  return [String(raw||'').slice(0,-match[0].length),match[0]];
 }
 function parsedUrl(raw){
  try{
   const url=new URL(raw);
   if(url.protocol!=='http:'&&url.protocol!=='https:')return null;
   return url;
  }catch{return null}
 }
 function isImageUrl(raw){
  const url=parsedUrl(raw);
  if(!url||NON_IMAGE_HOSTS.has(url.hostname.toLowerCase()))return false;
  return IMAGE_EXT.test(url.pathname)||IMAGE_HOSTS.has(url.hostname.toLowerCase());
 }
 function ensurePreview(){
  if(preview)return preview;
  preview=document.createElement('div');
  preview.className='ptt-link-preview';
  preview.hidden=true;
  preview.setAttribute('aria-hidden','true');
  previewImage=document.createElement('img');
  previewImage.alt='';
  previewImage.decoding='async';
  previewImage.referrerPolicy='no-referrer';
  preview.append(previewImage);
  document.body.append(preview);
  return preview;
 }
 function positionPreview(){
  if(!preview||preview.hidden)return;
  const margin=14;
  const gap=14;
  const rect=preview.getBoundingClientRect();
  let left=pointerX+gap;
  let top=pointerY+gap;
  if(left+rect.width+margin>window.innerWidth)left=Math.max(margin,pointerX-rect.width-gap);
  if(top+rect.height+margin>window.innerHeight)top=Math.max(margin,pointerY-rect.height-gap);
  preview.style.left=Math.round(left)+'px';
  preview.style.top=Math.round(top)+'px';
 }
 function hidePreview(){
  clearTimeout(previewTimer);
  previewTimer=0;
  previewLink=null;
  if(preview){
   preview.hidden=true;
   previewImage.removeAttribute('src');
  }
 }
 function schedulePreview(link,event){
  if(!previewMedia.matches||link.dataset.previewFailed==='1')return;
  clearTimeout(previewTimer);
  previewLink=link;
  pointerX=event.clientX;pointerY=event.clientY;
  previewTimer=window.setTimeout(()=>{
   if(previewLink!==link)return;
   ensurePreview();
   previewImage.onload=()=>{if(previewLink===link){preview.hidden=false;positionPreview()}};
   previewImage.onerror=()=>{link.dataset.previewFailed='1';hidePreview()};
   previewImage.src=link.href;
  },250);
 }
 function makeLink(urlText){
  const link=document.createElement('a');
  link.className='ptt-content-link'+(isImageUrl(urlText)?' is-image':'');
  link.href=urlText;
  link.target='_blank';
  link.rel='noopener noreferrer';
  link.referrerPolicy='no-referrer';
  link.textContent=urlText;
  if(link.classList.contains('is-image')){
   link.addEventListener('pointerenter',event=>schedulePreview(link,event));
   link.addEventListener('pointermove',event=>{pointerX=event.clientX;pointerY=event.clientY;positionPreview()});
   link.addEventListener('pointerleave',hidePreview);
   link.addEventListener('blur',hidePreview);
  }
  return link;
 }
 function appendLinkedContent(container,value){
  const text=String(value??'');
  container.replaceChildren();
  let cursor=0;
  URL_RE.lastIndex=0;
  for(const match of text.matchAll(URL_RE)){
   const index=match.index??0;
   if(index>cursor)container.append(document.createTextNode(text.slice(cursor,index)));
   const [urlText,trailing]=splitTrailing(match[0]);
   const url=parsedUrl(urlText);
   if(url&&urlText){
    container.append(makeLink(url.href));
    if(trailing)container.append(document.createTextNode(trailing));
   }else{
    container.append(document.createTextNode(match[0]));
   }
   cursor=index+match[0].length;
  }
  if(cursor<text.length)container.append(document.createTextNode(text.slice(cursor)));
  return container;
 }

// Keep the full timeline in memory. Only rows around the viewport enter
// the DOM. Offscreen heights are estimates; anchor to an actual visible
// row across window shifts so wrapped messages never accumulate drift.
function createVodPttWindow(feed,makeRow){
 const before=document.createElement('div'),after=document.createElement('div');
 for(const spacer of [before,after])spacer.setAttribute('aria-hidden','true');
 function rowEstimate(){
  const raw=typeof getComputedStyle==='function'
   ?parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ptt-font-size'))
   :NaN;
  const fs=Number.isFinite(raw)&&raw>0?raw:14;
  return Math.max(24,Math.round(fs*2.3));
 }
 let start=0,end=0,source=null,count=0,scrollRaf=0;
 function reset(){
  if(scrollRaf){cancelAnimationFrame(scrollRaf);scrollRaf=0}
  source=null;
  start=end=count=0;
  feed.style.removeProperty('overflow-anchor');
 }
 function draw(rows,visible,tail){
  if(!visible){
   reset();
   feed.replaceChildren();
   return;
  }
  const estimate=rowEstimate();
  const capacity=Math.max(120,Math.ceil(feed.clientHeight/18)+60);
  const same=source===rows&&before.parentNode===feed;
  let first=0,anchor=null,offset=0;
  if(tail)first=Math.max(0,visible-capacity);
  else if(same){
   const y=feed.getBoundingClientRect().top;
   const top=before.getBoundingClientRect().bottom;
   const bottom=after.getBoundingClientRect().top;
   if(y<top-1)first=Math.max(0,start-Math.ceil((top-y)/estimate)-30);
   else if(y>=bottom)first=end+Math.floor((y-bottom)/estimate)-30;
   else{
    let i=start;
    anchor=before.nextElementSibling;
    while(anchor!==after&&anchor.getBoundingClientRect().bottom<=y){
     anchor=anchor.nextElementSibling;
     i++;
    }
    if(anchor===after)anchor=null;
    if(anchor)offset=anchor.getBoundingClientRect().top;
    first=(i-start>=15&&bottom-y>=feed.clientHeight+300)?start:i-30;
   }
  }
  first=Math.max(0,Math.min(first,visible-capacity));
  const last=Math.min(first+capacity,visible);
  if(same&&first===start&&last===end&&visible===count){
   before.style.height=(start*estimate)+'px';
   after.style.height=((visible-end)*estimate)+'px';
   return;
  }
  if(!same){
   feed.style.overflowAnchor='none';
   feed.replaceChildren(before,after);
   start=end=first;
  }
  // Keep overlapping nodes and their link handlers intact.
  while(start<end&&start<first){before.nextElementSibling.remove();start++}
  while(end>start&&end>last){after.previousElementSibling.remove();end--}
  if(start===end)start=end=first;
  while(start>first)before.after(makeRow(rows[--start]));
  while(end<last)after.before(makeRow(rows[end++]));
  before.style.height=(start*estimate)+'px';
  after.style.height=((visible-end)*estimate)+'px';
  source=rows;
  count=visible;
  if(tail)feed.scrollTop=feed.scrollHeight;
  else if(anchor?.parentNode===feed)feed.scrollTop+=anchor.getBoundingClientRect().top-offset;
 }
 function scroll(){
  if(!source||before.parentNode!==feed||!feed.clientHeight)return;
  // A scrollbar jump into the bottom spacer precedes measurement of the
  // final wrapped lines. Pin the actual last row once those rows exist.
  const atEnd=feed.scrollHeight-feed.scrollTop-feed.clientHeight<=1;
  draw(source,count,atEnd);
 }
 function scrollDeferred(){
  if(scrollRaf)return;
  scrollRaf=requestAnimationFrame(()=>{
   scrollRaf=0;
   scroll();
  });
 }
 return {draw,scroll,scrollDeferred,reset};
}
 window.HOLOVIEWER_PTT_LINKS=Object.freeze({appendLinkedContent,isImageUrl,createVodPttWindow});
})();
