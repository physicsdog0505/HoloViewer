(()=>{
'use strict';

const SCHEMA_VERSION=1;
const KIND='holodocchi.daily_digest';
const TAIPEI='Asia/Taipei';
const DATE_RE=/^\d{4}-\d{2}-\d{2}$/;
function i18n(){return window.HOLODOCCHI_DAILY_I18N||null}
function activeLang(){return i18n()?.getLang?.()||'zh'}
function tr(key,vars){return i18n()?.t?.(key,vars)??key}

function el(tag,className,text){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(text!==undefined&&text!==null)node.textContent=String(text);
  return node;
}
function appendInlineBold(node,value){
  const raw=String(value);
  if(!raw.includes('*')){
    node.textContent=raw;
    return;
  }
  const re=/\*\*([^*\n]+?)\*\*|\*([^*\n]+?)\*/g;
  let lastIndex=0;
  let match;
  while((match=re.exec(raw))!==null){
    if(match.index>lastIndex)node.append(document.createTextNode(raw.slice(lastIndex,match.index)));
    const inline=document.createElement(match[1]!==undefined?'strong':'em');
    inline.textContent=match[1]!==undefined?match[1]:match[2];
    node.append(inline);
    lastIndex=re.lastIndex;
  }
  if(lastIndex<raw.length)node.append(document.createTextNode(raw.slice(lastIndex)));
}
function richEl(tag,className,value){
  const node=document.createElement(tag);
  if(className)node.className=className;
  if(value!==undefined&&value!==null)appendInlineBold(node,value);
  return node;
}
function text(value){return value===undefined||value===null?'':String(value).trim()}
function taipeiDay(now=new Date()){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:TAIPEI,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
  const map=Object.fromEntries(parts.map(part=>[part.type,part.value]));
  return map.year+'-'+map.month+'-'+map.day;
}
function displayDay(day){return DATE_RE.test(day)?day.replaceAll('-','/'):day}
function siteDateLabel(day){
  if(!DATE_RE.test(day))return day;
  const date=new Date(day+'T12:00:00Z');
  if(!Number.isFinite(date.getTime()))return day;
  const pieces=new Intl.DateTimeFormat('en-US',{
    timeZone:'Asia/Taipei',
    weekday:'short',
    month:'short',
    day:'2-digit',
    year:'numeric'
  }).formatToParts(date);
  const parts=Object.fromEntries(pieces.filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
  return (parts.weekday+' · '+parts.month+' '+parts.day+', '+parts.year).toUpperCase();
}
function config(){const cfg=window.HOLOVIEWER_CONFIG?.dailyDigest;return cfg&&typeof cfg==='object'?cfg:{}}
function artifactUrl(day,lang='zh'){
  const cfg=config();
  const base=text(cfg.base).replace(/\/$/,'');
  let template=text(cfg.pathTemplate);
  if(lang&&lang!=='zh'){
    template=text(cfg.i18nPathTemplate)||(template.includes('/months/{month}.json')?template.replace('/months/{month}.json','/months/{lang}/{month}.json'):'');
  }
  if(!template||!DATE_RE.test(day))return '';
  const month=day.slice(0,7);
  const path=template
    .replaceAll('{lang}',encodeURIComponent(lang||'zh'))
    .replaceAll('{month}',encodeURIComponent(month))
    .replaceAll('{date}',encodeURIComponent(day));
  if(!path.startsWith('/'))return '';
  return base?base+path:path;
}
function relatedClipsUrl(day){
  const cfg=config();
  const base=text(cfg.base).replace(/\/$/,'');
  const template=text(cfg.relatedClipsPathTemplate);
  if(!template||!DATE_RE.test(day))return '';
  const month=day.slice(0,7);
  const path=template
    .replaceAll('{month}',encodeURIComponent(month))
    .replaceAll('{date}',encodeURIComponent(day));
  if(!path.startsWith('/'))return '';
  return base?base+path:path;
}

const PUBLIC_LAYOUTS=new Set(['brief','lead','split','editorial','compact','rail','timeline','chips']);
const OVERVIEW_LAYOUTS=new Set(['compact','rail','lead']);

function publicText(value){
  return text(value)
    .replace(/\x60[A-Za-z0-9_-]{11}\x60/g,'')
    .replace(/([（(])\s*\x60?\[\d{2,4}\]\x60?\s*[，,、]\s*/g,'$1')
    .replace(/\x60?\[\d{2,4}\]\x60?\s*/g,'')
    .replace(/\x60([^`\n]+?)\x60/g,'$1')
    .replace(/\(\s*\)/g,'')
    .replace(/（\s*）/g,'')
    .replace(/\s{2,}/g,' ')
    .trim();
}
function clampText(value,max=46){
  const raw=publicText(value);
  if(raw.length<=max)return raw;
  return raw.slice(0,Math.max(1,max-1)).trimEnd()+'…';
}
function shortHeadline(value,max=42){
  const raw=publicText(value);
  if(!raw)return '';
  const parts=raw.split(/[：:]/);
  const candidate=parts[0]&&parts[0].length>=8?parts[0]:raw;
  return clampText(candidate,max);
}
function paragraphChunks(value,{min=2,max=3}={}){
  const raw=publicText(value);
  if(!raw)return [];
  const sentences=activeLang()==='en'
    ?(raw.split(/(?<=[.!?])\s+/).map(item=>item.trim()).filter(Boolean))
    :(raw.match(/[^。！？]+[。！？]?/g)?.map(item=>item.trim()).filter(Boolean)||[raw]);
  if(sentences.length<=1)return [raw];
  const sep=activeLang()==='en'?' ':'';
  const charPerChunk=activeLang()==='en'?320:150;
  const target=Math.min(max,Math.max(min,Math.ceil(raw.length/charPerChunk)));
  const size=Math.ceil(sentences.length/target);
  const chunks=[];
  for(let i=0;i<sentences.length;i+=size)chunks.push(sentences.slice(i,i+size).join(sep));
  return chunks.slice(0,max);
}
function appendParagraphs(parent,value,className){
  const chunks=paragraphChunks(value);
  chunks.forEach(chunk=>parent.append(richEl('p',className,chunk)));
}
function appendStoryEditorialCopy(parent,value){
  const chunks=paragraphChunks(value,{min:2,max:5});
  if(chunks.length<3){
    chunks.forEach(chunk=>parent.append(richEl('p','daily-story-summary',chunk)));
    return;
  }
  const split=Math.ceil(chunks.length/2);
  const columns=el('div','daily-story-summary-columns');
  const left=el('div','daily-story-summary-column');
  const right=el('div','daily-story-summary-column');
  chunks.slice(0,split).forEach(chunk=>left.append(richEl('p','daily-story-summary',chunk)));
  chunks.slice(split).forEach(chunk=>right.append(richEl('p','daily-story-summary',chunk)));
  columns.append(left,right);
  parent.append(columns);
}
function storyVisualLayout(count,{largeOrdinal=0,explicit=''}={}){
  const requested=publicText(explicit).toLowerCase();
  if(count>=6&&(requested==='hero-full-carousel'||requested==='mosaic-carousel'))return requested;
  if(count<=1)return 'feature-single-wide';
  if(count===2)return 'duo';
  if(count===3)return 'triptych';
  if(count===4)return 'quad';
  if(count===5)return 'three-two';
  return largeOrdinal%2===0?'hero-full-carousel':'mosaic-carousel';
}
function storyVisual(videoIds,byId,{onSelect=null,layout='six-grid'}={}){
  const ids=storyVisibleIds(videoIds,byId);
  if(!ids.length)return null;

  const shell=el('div','daily-story-visual-shell');
  const visual=el('div','daily-story-visual');
  visual.dataset.count=String(ids.length);
  visual.dataset.visualLayout=layout;
  const cropCycle=['center','upper','left','right','center','upper','left','right','center'];

  ids.forEach((id,index)=>{
    const figure=el('figure','daily-story-visual-item');
    figure.dataset.slot=String(index+1);
    figure.dataset.videoId=id;
    figure.dataset.crop=cropCycle[index%cropCycle.length];
    figure.dataset.page=String(Math.floor(index/5));
    if(onSelect){
      figure.classList.add('is-selectable');
      figure.tabIndex=0;
      figure.setAttribute('role','button');
      figure.setAttribute('aria-expanded','false');
      figure.setAttribute('aria-label','切換直播資訊');
      const select=()=>{
        const expanded=onSelect(id,index)===true;
        visual.querySelectorAll('.daily-story-visual-item').forEach(node=>{
          node.classList.toggle('is-selected',node===figure);
          node.setAttribute('aria-expanded',node===figure&&expanded?'true':'false');
        });
      };
      if(index===0)figure.classList.add('is-selected');
      figure.addEventListener('click',select);
      figure.addEventListener('keydown',event=>{
        if(event.key==='Enter'||event.key===' '){
          event.preventDefault();
          select();
        }
      });
    }
    const img=thumbnailImage(id);
    if(img)figure.append(img);
    visual.append(figure);
  });

  if((layout==='mosaic-carousel'||layout==='hero-full-carousel')&&ids.length>5){
    let start=0;
    let timer=null;
    const maxStart=Math.max(1,ids.length-5);
    const applyWindow=()=>{
      visual.dataset.windowStart=String(start);
      visual.classList.add('is-changing');
      visual.querySelectorAll('.daily-story-visual-item').forEach((node,index)=>{
        const slot=index-start+1;
        const visible=slot>=1&&slot<=5;
        node.hidden=!visible;
        if(visible)node.dataset.slot=String(slot);
      });
      requestAnimationFrame(()=>requestAnimationFrame(()=>visual.classList.remove('is-changing')));
    };
    const rotate=()=>{
      start=start>=maxStart?0:start+1;
      applyWindow();
    };
    const startRotation=()=>{
      if(timer)clearInterval(timer);
      timer=setInterval(rotate,5000);
    };
    applyWindow();
    startRotation();
    shell.addEventListener('mouseenter',()=>{if(timer){clearInterval(timer);timer=null}});
    shell.addEventListener('mouseleave',startRotation);
    shell.append(visual);
  }else{
    shell.append(visual);
  }
  return shell;
}
function publicLayout(source,fallback){
  const requested=text(source?.layout_template||source?.display_template||source?.layout).toLowerCase();
  return PUBLIC_LAYOUTS.has(requested)?requested:fallback;
}
function streamMap(artifact){
  return new Map((Array.isArray(artifact?.streams)?artifact.streams:[]).map(row=>[String(row?.video_id||''),row]));
}
function youtubeUrl(videoId){return /^[A-Za-z0-9_-]{11}$/.test(String(videoId||''))?'https://www.youtube.com/watch?v='+videoId:''}
function thumbnailCandidates(videoId){
  const id=String(videoId||'');
  if(!/^[A-Za-z0-9_-]{11}$/.test(id))return [];
  return [
    'https://i.ytimg.com/vi/'+id+'/maxresdefault.jpg',
    'https://i.ytimg.com/vi/'+id+'/sddefault.jpg',
    'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg',
    'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg'
  ];
}
function thumbnailUrl(videoId){return thumbnailCandidates(videoId)[0]||''}
function thumbnailImage(videoId,{loading='lazy'}={}){
  const candidates=thumbnailCandidates(videoId);
  if(!candidates.length)return null;
  const img=el('img');img.alt='';img.loading=loading;img.referrerPolicy='no-referrer';
  let index=0;
  const next=()=>{if(index<candidates.length)img.src=candidates[index++]};
  img.addEventListener('error',next);
  next();
  return img;
}
function publicTypeLabel(type){
  if(text(type)==='concert')return '';
  if(i18n()?.announcementType)return i18n().announcementType(type);
  return {
    merch_and_event:'活動・周邊',
    concert:'',
    music:'音樂',
    outfit_reveal:'新衣裝',
    membership_and_schedule:'近期行程',
    collab_preview:'合作預告',
    sponsored_and_schedule:'工商・行程',
    sponsored_and_merch:'工商・商品'
  }[text(type)]||'近期資訊';
}
function streamReference(videoId,byId){
  const row=byId.get(videoId);
  const details=el('details','daily-stream-ref');
  const head=el('summary','daily-stream-ref-head');
  const thumb=thumbnailUrl(videoId);
  if(thumb){
    const img=thumbnailImage(videoId);
    if(img)head.append(img);
  }
  const copy=el('span','daily-stream-ref-copy');
  copy.append(el('span','',clampText(row?.title||tr('streamInfoFallback'),62)));
  head.append(copy);
  details.append(head);

  const body=el('div','daily-stream-ref-detail');
  const summary=publicText(row?.summary);
  if(summary)body.append(richEl('p','',summary));
  const topics=Array.isArray(row?.topics)?row.topics.map(publicText).filter(Boolean).slice(0,4):[];
  if(topics.length){
    const chips=el('div','daily-stream-topic-chips');
    topics.forEach(topic=>chips.append(el('span','',topic)));
    body.append(chips);
  }
  const actions=el('div','daily-stream-actions');
  if(videoId){
    const viewerLink=el('a','daily-stream-youtube daily-stream-holodocchi',tr('openHolodocchi'));
    viewerLink.href='/viewer/?stream='+encodeURIComponent(videoId)+'&ptt=video';
    viewerLink.target='_blank';viewerLink.rel='noopener noreferrer';
    actions.append(viewerLink);
  }
  const href=text(row?.youtube_url)||youtubeUrl(videoId);
  if(href){
    const link=el('a','daily-stream-youtube',tr('openYoutube'));
    link.href=href;link.target='_blank';link.rel='noopener noreferrer';actions.append(link);
  }
  if(actions.childElementCount)body.append(actions);
  details.append(body);
  return details;
}
function storyVisibleIds(videoIds,byId){
  return [...new Set((Array.isArray(videoIds)?videoIds:[]).map(String).filter(id=>byId.has(id)))].slice(0,9);
}
function storyDetailRail(ids,byId){
  const visible=storyVisibleIds(ids,byId);
  if(!visible.length)return null;

  const shell=el('div','daily-story-detail-shell');
  shell.hidden=true;
  shell.dataset.expanded='false';
  let activeVideoId='';
  if(visible.length<=2)shell.classList.add('is-small-set');
  const rail=el('div','daily-story-detail-rail');
  rail.dataset.openState='closed';

  const setGroupOpen=(open)=>{
    rail.dataset.openState=open?'open':'closed';
    rail.querySelectorAll('.daily-stream-ref').forEach(node=>{node.open=open});
  };

  visible.forEach((id,index)=>{
    const card=streamReference(id,byId);
    card.dataset.videoId=id;
    card.dataset.index=String(index);
    if(index===0)card.classList.add('is-selected');
    const summary=card.querySelector('summary');
    if(summary){
      summary.addEventListener('click',event=>{
        event.preventDefault();
        shell.hidden=true;
        shell.dataset.expanded='false';
        activeVideoId='';
        setGroupOpen(false);
      });
    }
    rail.append(card);
  });

  const controls=el('div','daily-story-detail-controls');
  const prev=el('button','daily-story-detail-arrow','←');
  const next=el('button','daily-story-detail-arrow','→');
  prev.type='button';next.type='button';
  prev.setAttribute('aria-label','上一組直播卡片');
  next.setAttribute('aria-label','下一組直播卡片');

  const step=()=>Math.max(rail.clientWidth*0.92,300);
  prev.addEventListener('click',()=>rail.scrollBy({left:-step(),behavior:'smooth'}));
  next.addEventListener('click',()=>rail.scrollBy({left:step(),behavior:'smooth'}));
  controls.append(prev,next);

  rail.selectVideo=(id,{open=false}={})=>{
    const target=rail.querySelector('.daily-stream-ref[data-video-id="'+CSS.escape(String(id))+'"]');
    if(!target)return;
    rail.querySelectorAll('.daily-stream-ref').forEach(node=>node.classList.toggle('is-selected',node===target));
    if(open)setGroupOpen(true);
    target.scrollIntoView({behavior:'smooth',block:'nearest',inline:'start'});
  };

  shell.append(rail,controls);
  shell.rail=rail;
  shell.selectVideo=(id,options)=>rail.selectVideo(id,options);
  shell.setGroupOpen=setGroupOpen;
  shell.toggleVideo=(id)=>{
    const videoId=String(id);
    if(!shell.hidden&&activeVideoId===videoId){
      shell.hidden=true;
      shell.dataset.expanded='false';
      setGroupOpen(false);
      return false;
    }
    activeVideoId=videoId;
    shell.hidden=false;
    shell.dataset.expanded='true';
    setGroupOpen(true);
    rail.selectVideo(videoId,{open:true});
    return true;
  };
  return shell;
}
function appendReferences(parent,ids,byId,{label=tr('relatedStreams')}={}){
  const valid=[...new Set((Array.isArray(ids)?ids:[]).map(String).filter(id=>byId.has(id)))];
  if(!valid.length)return;
  const drawer=el('details','daily-source-drawer');
  drawer.append(el('summary','daily-source-drawer-label',tr('streamCountSuffix',{label,n:valid.length})));
  const refs=el('div','daily-stream-refs');
  valid.forEach(id=>refs.append(streamReference(id,byId)));
  drawer.append(refs);
  parent.append(drawer);
}
function section(title,className='',layout=''){
  const wrap=el('section','daily-v1-section'+(className?' '+className:''));
  if(layout)wrap.dataset.layout=layout;
  wrap.append(el('h2','daily-v1-section-title',title));
  return wrap;
}
function renderCoverage(target,artifact){
  const total=Number(artifact?.coverage?.total_streams||0);
  if(!total)return;
  const bar=el('div','daily-coverage daily-public-coverage');
  bar.append(el('span','daily-coverage-label',tr('coverageLabel')));
  bar.append(el('strong','',tr('coverageCount',{n:total})));
  target.append(bar);
}
function overviewLayoutLabEnabled(){
  return new URLSearchParams(location.search).get('layoutlab')==='1';
}
function overviewHighlightModel(item){
  if(item&&typeof item==='object'&&!Array.isArray(item)){
    return {
      title:publicText(item.short_title||item.title),
      summary:publicText(item.summary||item.public_summary),
      videoIds:Array.isArray(item.video_ids)?item.video_ids.map(text).filter(Boolean):[]
    };
  }
  const raw=publicText(item);
  const parts=raw.split(/[：:]/);
  return {
    title:publicText(parts[0]||raw),
    summary:publicText(parts.length>1?parts.slice(1).join('：'):raw),
    videoIds:[]
  };
}
function overviewCardTitle(item){
  return overviewHighlightModel(item).title;
}
function applyArtifactOverviewLayout(grid,layout,highlights){
  applyOverviewLayout(grid,layout,highlights);
  // Keep the frozen Auto-Fit CSS path while recording that layout authority came from the artifact.
  grid.dataset.layoutSource='auto';
  grid.dataset.layoutAuthority='artifact';
}
function overviewAutoLayout(highlights){
  const lengths=highlights.slice(0,5).map(item=>overviewCardTitle(item).length);
  const first=lengths[0]||0;
  const max=Math.max(0,...lengths);
  const average=lengths.length?lengths.reduce((sum,n)=>sum+n,0)/lengths.length:0;
  const longCount=lengths.filter(length=>length>32).length;
  if(first>34||max>46)return 'lead';
  if(longCount>=2||average>29)return 'rail';
  return 'compact';
}
function applyOverviewLayout(grid,mode,highlights){
  const resolved=mode==='auto'?overviewAutoLayout(highlights):mode;
  grid.dataset.layout=resolved;
  grid.dataset.layoutSource=mode==='auto'?'auto':'manual';
  grid.querySelectorAll('.daily-highlight-card').forEach((card,index)=>{
    card.dataset.titleLength=String(overviewCardTitle(highlights[index]||'').length);
  });
}
function restoreOverviewFlow(flow){
  if(!flow)return;
  const original=flow.dataset.originalText||[...flow.querySelectorAll('.daily-overview-summary')].map(node=>publicText(node.textContent)).join('');
  if(!original)return;
  flow.dataset.originalText=original;
  flow.replaceChildren();
  appendParagraphs(flow,original,'daily-overview-summary');
}
function applyOverviewCopyLayout(wrap,mode){
  wrap.dataset.copyLayout=mode;
  const flow=wrap.querySelector('.daily-overview-summary-flow');
  if(!flow)return;
  restoreOverviewFlow(flow);
}
function overviewLayoutLab(wrap,grid,highlights){
  if(!overviewLayoutLabEnabled())return null;
  const lab=el('div','daily-layout-lab');
  const cardGroup=el('div','daily-layout-lab-group');
  cardGroup.append(el('span','daily-layout-lab-label','CARD'));
  const modes=[
    ['auto','Auto Fit'],
    ['compact','Compact Grid'],
    ['rail','Wide Rail'],
    ['lead','Lead + Grid']
  ];
  modes.forEach(([mode,label],index)=>{
    const button=el('button','daily-layout-lab-tab',label);
    button.type='button';
    button.dataset.layout=mode;
    if(index===0)button.classList.add('is-active');
    button.addEventListener('click',()=>{
      cardGroup.querySelectorAll('.daily-layout-lab-tab').forEach(node=>node.classList.toggle('is-active',node===button));
      applyOverviewLayout(grid,mode,highlights);
    });
    cardGroup.append(button);
  });

  const copyGroup=el('div','daily-layout-lab-group');
  copyGroup.append(el('span','daily-layout-lab-label','INTRO'));
  const copyModes=[
    ['left','Left'],
    ['center','Center'],
    ['right','Right'],
    ['columns','Two-column']
  ];
  copyModes.forEach(([mode,label],index)=>{
    const button=el('button','daily-layout-lab-tab',label);
    button.type='button';
    button.dataset.copyLayout=mode;
    if(index===0)button.classList.add('is-active');
    button.addEventListener('click',()=>{
      copyGroup.querySelectorAll('.daily-layout-lab-tab').forEach(node=>node.classList.toggle('is-active',node===button));
      applyOverviewCopyLayout(wrap,mode);
    });
    copyGroup.append(button);
  });

  lab.append(cardGroup,copyGroup);
  return lab;
}
function renderOverview(target,artifact,byId){
  const overview=artifact?.overview||{};
  const highlights=Array.isArray(overview.highlights)?overview.highlights.map(overviewHighlightModel).filter(item=>item.title||item.summary):[];
  if(!highlights.length&&!publicText(overview.public_summary||overview.summary))return;
  const wrap=section(tr('todayHappened'),'daily-overview','brief');
  applyOverviewCopyLayout(wrap,'left');
  const intro=publicText(overview.public_summary||overview.summary);
  if(intro){
    const cleaned=intro.replace(/^.*?共計\s*\d+\s*場[^。]*。\s*/,'');
    if(cleaned){
      const introFlow=el('div','daily-overview-summary-flow');
      appendParagraphs(introFlow,cleaned,'daily-overview-summary');
      wrap.append(introFlow);
    }
  }
  if(highlights.length){
    const stories=Array.isArray(artifact?.stories)?artifact.stories:[];
    const grid=el('div','daily-highlight-grid');
    highlights.slice(0,5).forEach((item,index)=>{
      const card=el('article','daily-highlight-card');
      card.dataset.accent=String((index%3)+1);
      const story=stories[index];
      const firstVideo=[...(item.videoIds||[]),...(Array.isArray(story?.video_ids)?story.video_ids:[])]
        .map(String).find(id=>byId.has(id));
      if(firstVideo){
        const media=el('div','daily-highlight-media');
        const img=thumbnailImage(firstVideo,{loading:index===0?'eager':'lazy'});
        if(img)media.append(img);
        card.append(media);
      }
      const copy=el('div','daily-highlight-copy');
      const rawTitle=publicText(item.title);
      copy.append(el('h3','',shortHeadline(rawTitle,64)));
      copy.append(richEl('p','',clampText(item.summary,170)));
      card.append(copy);
      if(story){
        const targetId='daily-story-'+String(index+1);
        card.classList.add('is-jumpable');
        card.tabIndex=0;
        card.setAttribute('role','link');
        card.setAttribute('aria-label',tr('goToTopic',{title:rawTitle}));
        const jump=()=>{
          const target=document.getElementById(targetId);
          if(target){
            history.replaceState(null,'','#'+targetId);
            target.scrollIntoView({behavior:'smooth',block:'start'});
          }
        };
        card.addEventListener('click',event=>{
          if(event.target.closest('a,button,summary,details'))return;
          jump();
        });
        card.addEventListener('keydown',event=>{
          if(event.key==='Enter'||event.key===' '){
            event.preventDefault();
            jump();
          }
        });
      }
      grid.append(card);
    });
    const artifactLayout=text(artifact?.overview_layout).toLowerCase();
    if(OVERVIEW_LAYOUTS.has(artifactLayout)){
      applyArtifactOverviewLayout(grid,artifactLayout,highlights);
    }else{
      applyOverviewLayout(grid,'auto',highlights);
      grid.dataset.layoutAuthority='legacy-auto';
    }
    const lab=overviewLayoutLab(wrap,grid,highlights);
    if(lab)wrap.append(lab);
    wrap.append(grid);
  }
  target.append(wrap);
}
const VALID_OTHER_CLIP_LANGS=new Set(['id','ko','es','fr','de','th','vi','ru','pt','tl','fil','ms','it','pl','tr']);
function normalizeClipLang(raw){
  const v=publicText(raw).toLowerCase().trim();
  if(!v)return '';
  if(v==='zh'||v.startsWith('zh-'))return 'zh';
  if(v==='ja'||v==='jp'||v.startsWith('ja-'))return 'ja';
  if(v==='en'||v.startsWith('en-'))return 'en';
  if(VALID_OTHER_CLIP_LANGS.has(v))return v;
  return '';
}
function sortClipsForLang(clips,uiLang){
  const order=uiLang==='en'?['en','ja','zh']:uiLang==='ja'?['ja','en','zh']:['zh','ja','en'];
  const rankOf=clip=>{
    const norm=normalizeClipLang(clip?.lang);
    if(!norm)return order.length+1;
    const idx=order.indexOf(norm);
    return idx>=0?idx:order.length;
  };
  return clips
    .map((clip,idx)=>({clip,idx,rank:rankOf(clip)}))
    .sort((a,b)=>(a.rank-b.rank)||(a.idx-b.idx))
    .map(item=>item.clip);
}
function relatedClipLink(clip){
  const videoId=text(clip?.video_id);
  const href=text(clip?.youtube_url)||youtubeUrl(videoId);
  if(!href)return null;
  const link=el('a','daily-related-clip');
  link.href=href;
  link.target='_blank';
  link.rel='noopener noreferrer';
  const img=thumbnailImage(videoId);
  if(img){
    const media=el('span','daily-related-clip-media');
    media.append(img);
    link.append(media);
  }
  const body=el('span','daily-related-clip-copy');
  const meta=el('span','daily-related-clip-meta');
  const normLang=normalizeClipLang(clip?.lang);
  const channel=publicText(clip?.channel_name);
  if(normLang)meta.append(el('span','daily-related-clip-lang',normLang.toUpperCase()));
  if(channel)meta.append(el('span','daily-related-clip-channel',channel));
  if(meta.childElementCount)body.append(meta);
  body.append(el('strong','daily-related-clip-title',clampText(clip?.title||'YouTube clip',86)));
  link.append(body);
  return link;
}
function renderRelatedClips(card,storyRow){
  if(!card||!storyRow)return;
  const rawClips=Array.isArray(storyRow.clips)?storyRow.clips.filter(item=>item&&typeof item==='object'):[];
  if(!rawClips.length)return;
  const clips=sortClipsForLang(rawClips,activeLang());
  card.querySelector('.daily-related-clips')?.remove();

  const section=el('section','daily-related-clips');
  const head=el('div','daily-related-clips-head');
  head.append(el('h4','daily-related-clips-title',tr('relatedClips')));
  head.append(el('span','daily-related-clips-count',tr('clipCount',{n:clips.length})));
  section.append(head);

  const primary=el('div','daily-related-clips-grid');
  clips.slice(0,3).forEach(clip=>{
    const link=relatedClipLink(clip);
    if(link)primary.append(link);
  });
  if(primary.childElementCount)section.append(primary);

  if(clips.length>3){
    const more=el('details','daily-related-clips-more');
    more.append(el('summary','daily-related-clips-more-label',tr('viewAllClips',{n:clips.length})));
    const rest=el('div','daily-related-clips-list');
    clips.slice(3).forEach(clip=>{
      const link=relatedClipLink(clip);
      if(link)rest.append(link);
    });
    if(rest.childElementCount){
      more.append(rest);
      section.append(more);
    }
  }
  if(primary.childElementCount||section.querySelector('.daily-related-clips-list'))card.append(section);
}
function applyRelatedClips(target,sidecar){
  if(!target||!sidecar||sidecar.schema_version!==1||sidecar.kind!=='holodocchi.daily_digest.related_clips')return false;
  const rows=Array.isArray(sidecar.stories)?sidecar.stories:[];
  let applied=0;
  rows.forEach(row=>{
    const index=Number(row?.story_index);
    if(!Number.isInteger(index)||index<0)return;
    const card=target.querySelector('.daily-story-card[data-story-index="'+String(index)+'"]');
    if(!card)return;
    const before=card.querySelector('.daily-related-clips');
    renderRelatedClips(card,row);
    if(!before&&card.querySelector('.daily-related-clips'))applied++;
  });
  return applied>0;
}
function storyAutoLayout(story){
  return publicLayout(story,'editorial');
}
function singleImageStoryVariant(story,ordinal){
  const requested=publicText(story?.single_image_layout).toLowerCase();
  if(requested==='editorial-side'||requested==='wide')return requested;
  return ordinal%2===0?'editorial-side':'wide';
}
function renderStories(target,artifact,byId){
  const stories=Array.isArray(artifact?.stories)?artifact.stories:[];
  if(!stories.length)return;
  const wrap=section(tr('todayStories'),'daily-stories','editorial');
  const list=el('div','daily-story-list');
  let singleImageOrdinal=0;
  let largeVisualOrdinal=0;
  stories.forEach((story,index)=>{
    const layout=storyAutoLayout(story);
    const card=el('article','daily-story-card');
    card.dataset.layout=layout;
    card.dataset.storyIndex=String(index);
    card.id='daily-story-'+String(index+1);
    const visibleIds=storyVisibleIds(story.video_ids,byId);
    card.dataset.streamCount=String(visibleIds.length);
    if(visibleIds.length===1){
      const variant=singleImageStoryVariant(story,singleImageOrdinal++);
      card.dataset.singleImageLayout=variant;
      if(variant==='editorial-side')card.classList.add('is-feature-story');
    }
    const eyebrow=el('div','daily-story-eyebrow');
    eyebrow.append(el('span','',index===0?tr('leadStory'):tr('topicStory')));
    card.append(eyebrow);

    const headline=publicText(story.title)||publicText(story.short_title);
    const headlineNode=headline?el('h3','daily-story-title',headline):null;
    if(headlineNode)card.append(headlineNode);

    const summary=publicText(story.editorial_summary||story.public_summary||story.summary);
    let copy=null;
    if(summary){
      copy=el('div','daily-story-summary-block');
      appendStoryEditorialCopy(copy,summary);
      card.append(copy);
    }
    const requestedReaderMode=publicText(story.reader_mode)==='inline'?'inline':'summary_with_details';
    const hasEditorialSummary=Boolean(publicText(story.editorial_summary));
    const readerMode=(visibleIds.length<=2&&hasEditorialSummary)?'inline':requestedReaderMode;
    card.dataset.readerMode=readerMode;
    const detailRail=storyDetailRail(story.video_ids,byId);
    const largeOrdinal=visibleIds.length>=6?largeVisualOrdinal++:0;
    const visualLayout=storyVisualLayout(visibleIds.length,{
      largeOrdinal,
      explicit:story.visual_layout
    });
    const visual=storyVisual(story.video_ids,byId,{
      layout:visualLayout,
      onSelect:(videoId)=>{
        if(!detailRail)return false;
        return detailRail.toggleVideo(videoId);
      }
    });
    const magazineFlowEligible=
      visibleIds.length===1 &&
      card.dataset.singleImageLayout==='editorial-side' &&
      Boolean(summary) &&
      summary.length>=360 &&
      Boolean(visual);

    if(magazineFlowEligible){
      card.classList.add('is-magazine-flow');
      const flow=el('div','daily-story-magazine-flow');
      if(headlineNode)flow.append(headlineNode);
      const chunks=paragraphChunks(summary,{min:3,max:6});
      chunks.forEach((chunk,chunkIndex)=>{
        flow.append(richEl('p','daily-story-summary',chunk));
        if(chunkIndex===0&&visual)flow.append(visual);
      });
      if(!chunks.length&&visual)flow.append(visual);
      if(copy)copy.remove();
      card.append(flow);
    }else if(visual){
      card.append(visual);
    }
    if(detailRail)card.append(detailRail);
    const allIds=[...new Set((Array.isArray(story.video_ids)?story.video_ids:[]).map(String).filter(id=>byId.has(id)))];
    if(allIds.length>9)appendReferences(card,allIds.slice(9),byId,{label:tr('moreRelatedStreams')});
    list.append(card);
  });
  wrap.append(list);target.append(wrap);
}
function renderAnnouncements(target,artifact,byId){
  const rows=Array.isArray(artifact?.announcements)?artifact.announcements:[];
  if(!rows.length)return;
  const wrap=section(tr('announcements'),'daily-announcements','timeline');
  const timeline=el('div','daily-announcement-timeline');
  rows.forEach(row=>{
    const card=el('article','daily-announcement-card');
    const when=el('div','daily-announcement-when');
    const typeLabel=publicTypeLabel(row.type);
    if(typeLabel)when.append(el('span','daily-announcement-type',typeLabel));
    if(publicText(row.event_date_text))when.append(el('time','',publicText(row.event_date_text)));
    card.append(when);
    if(publicText(row.title))card.append(el('h3','',publicText(row.title)));
    if(publicText(row.summary))card.append(richEl('p','',publicText(row.summary)));
    appendReferences(card,row.video_ids,byId,{label:tr('sourceStreams')});
    timeline.append(card);
  });
  wrap.append(timeline);target.append(wrap);
}
function renderCategories(target,artifact,byId){
  const rows=(Array.isArray(artifact?.categories)?artifact.categories:[])
    .filter(row=>{
      const key=text(row?.key).toLowerCase();
      const label=publicText(row?.label);
      return key!=='unverified_streams'
        && key!=='performance'
        && key!=='performances'
        && label!=='表演'
        && label!=='演出';
    });
  if(!rows.length)return;
  const wrap=section(tr('categories'),'daily-categories','list');
  const panels=el('div','daily-category-panels');

  rows.forEach((row,index)=>{
    const ids=[...new Set((Array.isArray(row.video_ids)?row.video_ids:[]).map(String).filter(id=>byId.has(id)))];
    if(!ids.length)return;

    const panel=el('details','daily-category');
    panel.id='daily-category-'+String(index);
    panel.append(el('summary','',publicText(row.label)||tr('categoryDefault')));

    const body=el('div','daily-category-body');
    const refs=el('div','daily-stream-refs daily-category-stream-refs');
    refs.dataset.openState='closed';

    const setGroupOpen=(open)=>{
      refs.dataset.openState=open?'open':'closed';
      refs.querySelectorAll('.daily-stream-ref').forEach(node=>{node.open=open});
    };

    ids.forEach(videoId=>{
      const card=streamReference(videoId,byId);
      const summary=card.querySelector('summary');
      if(summary){
        summary.addEventListener('click',event=>{
          event.preventDefault();
          setGroupOpen(refs.dataset.openState!=='open');
        });
      }
      refs.append(card);
    });

    const controls=el('div','daily-category-controls');
    const prev=el('button','daily-category-arrow','←');
    const next=el('button','daily-category-arrow','→');
    prev.type='button';next.type='button';
    prev.setAttribute('aria-label','上一組分類直播卡片');
    next.setAttribute('aria-label','下一組分類直播卡片');
    const step=()=>Math.max(refs.clientWidth*.92,300);
    prev.addEventListener('click',()=>refs.scrollBy({left:-step(),behavior:'smooth'}));
    next.addEventListener('click',()=>refs.scrollBy({left:step(),behavior:'smooth'}));
    controls.append(prev,next);

    body.append(refs,controls);
    panel.append(body);
    panels.append(panel);
  });

  wrap.append(panels);
  target.append(wrap);
}
function renderUnverified(target,artifact,byId){
  const debug=new URLSearchParams(location.search).get('debug')==='1';
  if(!debug)return;
  const rows=Array.isArray(artifact?.unverified)?artifact.unverified:[];
  if(!rows.length)return;
  const wrap=section(tr('unverifiedTitle'),'daily-unverified','compact');
  wrap.append(el('p','daily-unverified-note',tr('unverifiedNote')));
  rows.forEach(row=>{
    const item=el('article','daily-unverified-item'),stream=byId.get(String(row.video_id||''));
    item.append(el('strong','',publicText(stream?.channel_name)||tr('unverifiedStream')));
    if(publicText(stream?.title))item.append(el('span','',publicText(stream.title)));
    if(publicText(row.reason))item.append(el('p','',publicText(row.reason)));
    wrap.append(item);
  });
  target.append(wrap);
}
function renderArtifact(target,artifact){
  target.replaceChildren();
  const byId=streamMap(artifact);
  renderCoverage(target,artifact);
  renderOverview(target,artifact,byId);
  renderStories(target,artifact,byId);
  renderAnnouncements(target,artifact,byId);
  renderCategories(target,artifact,byId);
  renderUnverified(target,artifact,byId);
  return target.childElementCount>0;
}

async function fetchRelatedClips(day){
  const url=relatedClipsUrl(day);
  if(!url)return null;
  try{
    const response=await fetch(url,{credentials:'omit',cache:'no-cache'});
    if(!response.ok)return null;
    const payload=await response.json();
    if(!payload||payload.schema_version!==1||payload.kind!=='holodocchi.daily_digest.related_clips')return null;
    if(text(payload.target_day)!==day)return null;
    return payload;
  }catch{
    return null;
  }
}

async function fetchArtifactForLang(day,lang){
  const url=artifactUrl(day,lang);
  if(!url)return {state:'MISSING',artifact:null,reason:'unconfigured',lang};
  let response;
  const localPreview=location.hostname==='localhost'||location.hostname==='127.0.0.1';
  const monthlyShard=text(config().pathTemplate).includes('{month}');
  try{response=await fetch(url,{credentials:'omit',cache:(localPreview||monthlyShard||day===taipeiDay())?'no-cache':'force-cache'})}
  catch{return {state:'ERROR',artifact:null,reason:'network',lang}}
  if(response.status===404)return {state:'MISSING',artifact:null,reason:'not_found',lang};
  if(!response.ok)return {state:'ERROR',artifact:null,reason:'http_'+response.status,lang};
  let payload;
  try{payload=await response.json()}catch{return {state:'ERROR',artifact:null,reason:'invalid_json',lang}}
  let artifact=payload;
  if(payload?.kind==='holodocchi.daily_digest_month'){
    const month=day.slice(0,7);
    if(payload.schema_version!==1||text(payload.month)!==month||!payload.days||typeof payload.days!=='object'){
      return {state:'ERROR',artifact:null,reason:'month_schema',lang};
    }
    artifact=payload.days[day]||null;
    if(!artifact)return {state:'MISSING',artifact:null,reason:'day_not_in_month',lang};
  }
  if(!artifact||artifact.schema_version!==SCHEMA_VERSION||artifact.kind!==KIND)return {state:'ERROR',artifact:null,reason:'schema',lang};
  if(text(artifact.target_day)!==day||artifact.timezone!==TAIPEI)return {state:'ERROR',artifact:null,reason:'day_mismatch',lang};
  return {state:artifact?.coverage?.complete===true?'READY':'PARTIAL',artifact,reason:'',lang,fallback:false};
}
async function fetchArtifact(day,lang=activeLang()){
  if(lang&&lang!=='zh'){
    const localized=await fetchArtifactForLang(day,lang);
    if(localized.state==='READY'||localized.state==='PARTIAL')return localized;
    const base=await fetchArtifactForLang(day,'zh');
    if(base.state==='READY'||base.state==='PARTIAL')return {...base,fallback:true,requestedLang:lang};
    return base;
  }
  return fetchArtifactForLang(day,'zh');
}
function setStatus(node,message,kind=''){if(!node)return;node.textContent=message;node.dataset.state=kind;node.hidden=!message}
function selectedDay(){const query=new URLSearchParams(location.search).get('date')||'';return DATE_RE.test(query)?query:''}
function setDailyUrl(day){const url=new URL(location.href);url.searchParams.set('date',day);location.href=url.pathname+url.search}
function monthKey(day){return DATE_RE.test(day)?day.slice(0,7):taipeiDay().slice(0,7)}
function shiftMonth(key,delta){const [year,month]=key.split('-').map(Number);const date=new Date(Date.UTC(year,month-1+delta,1,12));return date.getUTCFullYear()+'-'+String(date.getUTCMonth()+1).padStart(2,'0')}
function monthLabel(key){const [year,month]=key.split('-').map(Number);return new Intl.DateTimeFormat(tr('locale')||'zh-TW',{timeZone:'UTC',year:'numeric',month:'long'}).format(new Date(Date.UTC(year,month-1,1,12)))}

const monthArtifactCache=new Map();
const monthDayCache=new Map();
async function fetchMonthArtifact(month){
  if(!/^\d{4}-\d{2}$/.test(text(month)))return null;
  if(monthArtifactCache.has(month))return monthArtifactCache.get(month);
  const probe=month+'-01',url=artifactUrl(probe);
  if(!url){monthArtifactCache.set(month,null);return null}
  try{
    const response=await fetch(url,{credentials:'omit',cache:'no-cache'});
    if(!response.ok){monthArtifactCache.set(month,null);return null}
    const payload=await response.json();
    if(payload?.kind==='holodocchi.daily_digest_month'&&payload.schema_version===1&&text(payload.month)===month&&payload.days&&typeof payload.days==='object'){
      monthArtifactCache.set(month,payload);
      return payload;
    }
    if(payload?.kind===KIND&&DATE_RE.test(text(payload.target_day))){
      const day=text(payload.target_day);
      const wrapped={schema_version:1,kind:'holodocchi.daily_digest_month',month,days:day.startsWith(month+'-')?{[day]:payload}:{}};
      monthArtifactCache.set(month,wrapped);
      return wrapped;
    }
  }catch{}
  monthArtifactCache.set(month,null);
  return null;
}
async function fetchMonthDays(month){
  if(monthDayCache.has(month))return monthDayCache.get(month);
  const payload=await fetchMonthArtifact(month);
  const days=payload?.days&&typeof payload.days==='object'
    ?Object.keys(payload.days).filter(day=>DATE_RE.test(day)&&day.startsWith(month+'-')).sort()
    :[];
  monthDayCache.set(month,days);
  return days;
}
async function latestAvailableDay(today){
  let month=monthKey(today);
  for(let offset=0;offset<24;offset++){
    const days=(await fetchMonthDays(month)).filter(day=>day<=today);
    if(days.length)return days[days.length-1];
    month=shiftMonth(month,-1);
  }
  return '';
}
function renderDailyTitle(node,day){
  if(!node)return;
  node.textContent=siteDateLabel(day);
}
function initDailyDateHub(day,today){
  const dialog=document.getElementById('dailyDigestDateHub'),trigger=document.getElementById('dailyDigestDateTrigger'),grid=document.getElementById('dailyDigestDateGrid'),label=document.getElementById('dailyDigestMonthLabel'),prev=document.getElementById('dailyDigestMonthPrev'),next=document.getElementById('dailyDigestMonthNext'),latestButton=document.getElementById('dailyDigestDateToday'),close=document.getElementById('dailyDigestDateClose');
  if(!dialog||!trigger||!grid||!label)return;
  let month=monthKey(day),renderSerial=0;trigger.textContent=siteDateLabel(day);
  async function render(){
    const serial=++renderSerial;
    label.textContent=monthLabel(month);grid.replaceChildren();
    const available=new Set(await fetchMonthDays(month));
    if(serial!==renderSerial)return;
    const [year,monthNumber]=month.split('-').map(Number),first=new Date(Date.UTC(year,monthNumber-1,1,12)),start=first.getUTCDay(),days=new Date(Date.UTC(year,monthNumber,0,12)).getUTCDate();
    for(let slot=0;slot<42;slot++){
      const number=slot-start+1;
      if(number<1||number>days){grid.append(el('span','daily-date-hub-day is-empty'));continue}
      const value=month+'-'+String(number).padStart(2,'0'),button=el('button','daily-date-hub-day');
      button.type='button';button.append(el('strong','daily-date-hub-day-number',number));
      if(value===day)button.classList.add('is-selected');
      if(available.has(value)){
        button.classList.add('is-available');
        const mark=el('span','daily-date-hub-day-mark');
        mark.setAttribute('aria-hidden','true');
        const icon=el('img');
        icon.src='/assets/docchi-news-open-newspaper.svg';
        icon.alt='';
        mark.append(icon);
        button.append(mark);
        button.setAttribute('aria-label',tr('hasDigest',{day:value}));
        button.addEventListener('click',()=>setDailyUrl(value));
      }else{
        button.disabled=true;
        button.classList.add('is-unavailable');
        button.setAttribute('aria-label',tr('noDigest',{day:value}));
      }
      grid.append(button);
    }
    next.disabled=month>=monthKey(today);
  }
  trigger.addEventListener('click',()=>{month=monthKey(day);render();dialog.showModal()});
  prev.addEventListener('click',()=>{month=shiftMonth(month,-1);render()});
  next.addEventListener('click',()=>{if(month<monthKey(today)){month=shiftMonth(month,1);render()}});
  latestButton.addEventListener('click',async()=>{const latest=await latestAvailableDay(today);if(latest)setDailyUrl(latest)});
  close.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
}
async function loadAndRenderDay(day,content,status){
  setStatus(status,tr('loading'),'loading');content.replaceChildren();
  const result=await fetchArtifact(day,activeLang());
  if(result.state==='READY'||result.state==='PARTIAL'){
    const rendered=renderArtifact(content,result.artifact);
    if(rendered){
      if(result.fallback){
        content.prepend(el('p','daily-i18n-fallback-banner',tr('fallbackNotice')));
      }
      setStatus(status,'',result.state);
      void fetchRelatedClips(day).then(sidecar=>{
        if(sidecar)applyRelatedClips(content,sidecar);
      });
    }else setStatus(status,tr('noDisplayableContent'),result.state);
  }else if(result.state==='MISSING')setStatus(status,tr('notGeneratedYet',{day:displayDay(day)}),'MISSING');
  else setStatus(status,tr('loadError'),'ERROR');
}
function initFeedSubscribe(){
  const wrap=document.querySelector('.daily-feed-subscribe');
  const btn=document.getElementById('dailyFeedCopyBtn');
  if(!wrap||!btn)return;
  const label=btn.querySelector('.daily-feed-copy-label');
  const status=document.getElementById('dailyFeedCopyStatus');
  const hint=document.getElementById('dailyFeedCopyHint');
  const fallback=document.getElementById('dailyFeedFallback');
  const fallbackInput=document.getElementById('dailyFeedFallbackInput');
  const feedUrl=text(wrap.dataset.feedUrl)||'https://holodocchi.com/daily/feed.xml';
  let resetTimer=0;
  if(fallbackInput){
    fallbackInput.value=feedUrl;
    fallbackInput.addEventListener('click',()=>{fallbackInput.select()});
  }
  btn.addEventListener('click',async()=>{
    if(resetTimer){clearTimeout(resetTimer);resetTimer=0}
    let copied=false;
    if(navigator.clipboard&&typeof navigator.clipboard.writeText==='function'){
      try{
        await navigator.clipboard.writeText(feedUrl);
        copied=true;
      }catch{
        copied=false;
      }
    }
    if(hint)hint.hidden=false;
    if(copied){
      btn.classList.add('is-copied');
      if(label)label.textContent='已複製';
      if(status){status.textContent='已複製 RSS 訂閱網址';status.hidden=false}
      if(fallback)fallback.hidden=true;
      resetTimer=setTimeout(()=>{
        btn.classList.remove('is-copied');
        if(label)label.textContent='RSS 訂閱';
      },4000);
    }else{
      btn.classList.remove('is-copied');
      if(label)label.textContent='RSS 訂閱';
      if(status){status.textContent='無法自動複製，請手動複製網址';status.hidden=false}
      if(fallback)fallback.hidden=false;
      if(fallbackInput){
        fallbackInput.value=feedUrl;
        fallbackInput.focus();
        fallbackInput.select();
      }
    }
  });
}

function selectedTalentSlug(){
  const raw=new URLSearchParams(location.search).get('talent')||'';
  return /^[a-z0-9_-]{2,40}$/i.test(raw.trim())?raw.trim().toLowerCase():'';
}
function normToken(v){
  return String(v||'').normalize('NFKC').toLowerCase().replace(/ch\.?$/i,'').replace(/[\s\u3000·・\-_/()（）【】\[\]]+/g,'').trim();
}
const _personalTalentMemCache=new Map();
const _personalMonthMemCache=new Map();
const _personalEdgeMemCache=new Map();
const PERSONAL_SS_TTL_MS=10*60*1000;

function readSessionCache(key){
  try{
    const raw=sessionStorage.getItem(key);
    if(!raw)return null;
    const parsed=JSON.parse(raw);
    if(!parsed||typeof parsed!=='object'||!parsed.ts||Date.now()-parsed.ts>PERSONAL_SS_TTL_MS){
      sessionStorage.removeItem(key);
      return null;
    }
    return parsed.data||null;
  }catch{return null}
}
function writeSessionCache(key,data){
  try{
    sessionStorage.setItem(key,JSON.stringify({ts:Date.now(),data}));
  }catch{}
}
async function fetchTalentDigestEdge(slug,lang){
  const memKey=`${slug}|${lang}`;
  if(_personalEdgeMemCache.has(memKey))return _personalEdgeMemCache.get(memKey);
  const ssKey=`hd_td_v1:${slug}:${lang}`;
  const ssHit=readSessionCache(ssKey);
  if(ssHit&&ssHit.days&&ssHit.talent){
    _personalEdgeMemCache.set(memKey,ssHit);
    return ssHit;
  }
  try{
    const r=await fetch(`/api/daily-digest/talent?slug=${encodeURIComponent(slug)}&lang=${encodeURIComponent(lang)}`,{credentials:'omit',cache:'default'});
    if(r.ok){
      const payload=await r.json();
      if(payload&&payload.kind==='holodocchi.talent_recent_digest'&&payload.days&&payload.talent){
        _personalEdgeMemCache.set(memKey,payload);
        writeSessionCache(ssKey,payload);
        return payload;
      }
    }
  }catch{}
  return null;
}
async function fetchTalentJsonCached(slug){
  if(_personalTalentMemCache.has(slug))return _personalTalentMemCache.get(slug);
  const r=await fetch(`https://holoviewer-talent-static-assets.singlebagel.workers.dev/data/talent/${encodeURIComponent(slug)}.json`,{credentials:'omit',cache:'default'});
  if(!r.ok)throw new Error('HTTP '+r.status);
  const data=await r.json();
  _personalTalentMemCache.set(slug,data);
  return data;
}
async function fetchMonthForLang(month,lang){
  const memKey=`${month}|${lang}`;
  if(_personalMonthMemCache.has(memKey))return _personalMonthMemCache.get(memKey);
  const probe=month+'-01';
  const url=artifactUrl(probe,lang);
  if(url){
    try{
      const r=await fetch(url,{credentials:'omit',cache:'default'});
      if(r.ok){
        const payload=await r.json();
        if(payload&&payload.days&&typeof payload.days==='object'){
          _personalMonthMemCache.set(memKey,payload);
          return payload;
        }
      }
    }catch{}
  }
  const fallback=await fetchMonthArtifact(month).catch(()=>null);
  if(fallback&&fallback.days)_personalMonthMemCache.set(memKey,fallback);
  return fallback;
}
const PERSONAL_I18N={
  zh:{
    pageSuffix:'近期資訊',
    backTo:(n)=>`回到 ${n} 專區`,
    glance:'近 30 天焦點',
    summary:(n,s,a)=>`${n} 近 30 天共收錄 ${s} 場個人直播${a?`與 ${a} 則專屬公告`:''}。`,
    countUnit:(c)=>`${c} 場`,
    bundleTitle:(rng,n,c)=>`${rng} ${n} 精選場次合輯（${c} 場）`,
    bundleShort:(rng,c)=>`${rng} 精選合輯（${c} 場）`,
    expandCh:(r,t)=>`▾ 展開其餘 ${r} 個章節（共 ${t} 章）`,
    collapseCh:'▴ 收合章節',
    noData:(n)=>`近 30 天尚無 ${n} 的單人資訊收錄紀錄。`,
    latestFallback:(n)=>`${n} 最新直播紀錄`,
    weekFallback:(n,c)=>`${n} 共 ${c} 場直播紀錄`,
  },
  ja:{
    pageSuffix:'最近のまとめ',
    backTo:(n)=>`${n} 専区へ戻る`,
    glance:'直近30日間のハイライト',
    summary:(n,s,a)=>`${n} の直近30日間：配信 ${s} 件${a?`・お知らせ ${a} 件`:''}。`,
    countUnit:(c)=>`${c} 件`,
    bundleTitle:(rng,n,c)=>`${rng} ${n} 配信まとめ（${c} 件）`,
    bundleShort:(rng,c)=>`${rng} 配信まとめ（${c} 件）`,
    expandCh:(r,t)=>`▾ 残り ${r} チャプターを表示（全 ${t} 章）`,
    collapseCh:'▴ チャプターを閉じる',
    noData:(n)=>`直近30日間の ${n} の配信まとめはまだありません。`,
    latestFallback:(n)=>`${n} の最新配信`,
    weekFallback:(n,c)=>`${n} 配信 ${c} 件`,
  },
  en:{
    pageSuffix:'Recent Updates',
    backTo:(n)=>`Back to ${n} Zone`,
    glance:'LAST 30 DAYS',
    summary:(n,s,a)=>`${n} · ${s} streams${a?` & ${a} announcements`:''} in the last 30 days.`,
    countUnit:(c)=>`${c} streams`,
    bundleTitle:(rng,n,c)=>`${rng} ${n} Highlights (${c} streams)`,
    bundleShort:(rng,c)=>`${rng} Highlights (${c} streams)`,
    expandCh:(r,t)=>`▾ Show ${r} more chapters (${t} total)`,
    collapseCh:'▴ Hide chapters',
    noData:(n)=>`No recent updates found for ${n} in the last 30 days.`,
    latestFallback:(n)=>`Latest stream from ${n}`,
    weekFallback:(n,c)=>`${c} streams by ${n}`,
  },
};
const TALENT_MASCOT_MAP={
  ayame:'/assets/oshi/mascots/mascot_10_poyoyo.svg',
  roboco:'/assets/oshi/mascots/mascot_02_robosa.svg',
  robocosan:'/assets/oshi/mascots/mascot_02_robosa.svg',
  azki:'/assets/oshi/mascots/mascot_03_kaitakusha.svg',
  pekora:'/assets/oshi/mascots/mascot_16_nousagi.svg',
  subaru:'/assets/oshi/mascots/mascot_12_subarudoduck.svg',
  suisei:'/assets/oshi/mascots/mascot_05_takoyaki.svg',
  sora:'/assets/oshi/mascots/mascot_01_ankimo.svg',
  miko:'/assets/oshi/mascots/mascot_04_35p.svg',
};
const TALENT_ZONE_ROUTE={
  roboco:'/robocosan/',
  robocosan:'/robocosan/',
};
async function loadAndRenderTalentPersonalDaily(talentSlug,content,status,title,pageHead){
  setStatus(status,tr('loading'),'loading');
  content.replaceChildren();
  const dateHub=document.getElementById('daily-date-hub');
  if(dateHub)dateHub.hidden=true;
  const subBar=document.querySelector('.daily-feed-subscribe');
  if(subBar){subBar.hidden=true;subBar.style.display='none';}
  const lang=activeLang();
  const L=PERSONAL_I18N[lang]||PERSONAL_I18N.zh;
  try{
    const today=taipeiDay();
    const todayDate=new Date(`${today}T00:00:00+08:00`);
    const dayOfMonth=Number(today.slice(8,10))||15;
    const cutoffDate=new Date(todayDate.getTime()-30*86400000);
    const cutoffDay=taipeiDay(cutoffDate);
    const curMonth=today.slice(0,7);
    const [cy,cm]=curMonth.split('-').map(Number);
    const prevMonth=cm===1?`${cy-1}-12`:`${cy}-${String(cm-1).padStart(2,'0')}`;

    let t={};
    let vodSet=new Set();
    let months=[];
    let isPreSliced=false;

    // Fast path: edge-cached ~15KB single-talent slice (or 0ms sessionStorage hit)
    const edgeData=await fetchTalentDigestEdge(talentSlug,lang);
    if(edgeData&&edgeData.talent&&edgeData.days){
      t=edgeData.talent;
      months=[{days:edgeData.days}];
      isPreSliced=true;
    }else{
      // Fallback: parallel fetch talent.json + curMonth (and prevMonth only when day <= 20)
      const needPrevUpfront=dayOfMonth<=20;
      const [tData,curMo,prevMoEarly]=await Promise.all([
        fetchTalentJsonCached(talentSlug),
        fetchMonthForLang(curMonth,lang),
        needPrevUpfront?fetchMonthForLang(prevMonth,lang):Promise.resolve(null),
      ]);
      t=tData.talent||{};
      vodSet=new Set((Array.isArray(tData.vods)?tData.vods:[]).map(v=>v&&v.id).filter(Boolean));
      if(curMo&&curMo.days)months.push(curMo);
      if(prevMoEarly&&prevMoEarly.days)months.push(prevMoEarly);
    }

    const displayName=(lang==='en'?(t.name_en||t.name_jp||t.name_zh):lang==='ja'?(t.name_jp||t.name_zh):(t.name_zh||t.name_jp))||talentSlug;
    const tzAccent=(t.theme&&t.theme.accent)||'#a65788';
    document.title=`${displayName} ${L.pageSuffix} · Docchi News`;
    if(title)title.textContent=`${displayName} ${L.pageSuffix}`;
    if(pageHead){
      const oldNav=pageHead.querySelector('.daily-talent-nav');
      const existingSwitcher=pageHead.querySelector('.daily-lang-switcher');
      if(oldNav){
        if(existingSwitcher&&oldNav.contains(existingSwitcher))pageHead.appendChild(existingSwitcher);
        oldNav.remove();
      }
      const nav=el('div','daily-talent-nav');
      nav.style.display='flex';
      nav.style.alignItems='center';
      nav.style.justifyContent='space-between';
      nav.style.flexWrap='wrap';
      nav.style.gap='12px';
      nav.style.width='100%';
      nav.style.marginTop='10px';
      const backA=document.createElement('a');
      backA.className='daily-talent-back-pill';
      backA.href=TALENT_ZONE_ROUTE[talentSlug]||`/${encodeURIComponent(talentSlug)}/`;
      backA.style.display='inline-flex';
      backA.style.alignItems='center';
      backA.style.gap='9px';
      backA.style.padding='7px 15px 7px 11px';
      backA.style.borderRadius='999px';
      backA.style.border=`1.5px solid color-mix(in srgb, ${tzAccent} 38%, rgba(128,128,128,0.22))`;
      backA.style.background=`linear-gradient(135deg, color-mix(in srgb, ${tzAccent} 13%, var(--surface, #fffdfa)), var(--surface, #fffdfa))`;
      backA.style.color='var(--text, #242321)';
      backA.style.fontSize='13px';
      backA.style.fontWeight='800';
      backA.style.textDecoration='none';
      backA.style.boxShadow=`0 4px 14px color-mix(in srgb, ${tzAccent} 14%, transparent)`;
      backA.style.transition='transform 0.14s ease, box-shadow 0.14s ease';
      backA.addEventListener('pointerenter',()=>{backA.style.transform='translateY(-1px)';});
      backA.addEventListener('pointerleave',()=>{backA.style.transform='';});

      const arrow=el('span','','←');
      arrow.style.color=tzAccent;
      arrow.style.fontWeight='900';
      backA.appendChild(arrow);

      const mascotSrc=TALENT_MASCOT_MAP[talentSlug]||t.avatar_url||'';
      if(mascotSrc){
        const img=document.createElement('img');
        img.src=mascotSrc;
        img.alt='';
        img.style.width='22px';
        img.style.height='22px';
        img.style.objectFit='contain';
        img.style.imageRendering=TALENT_MASCOT_MAP[talentSlug]?'pixelated':'auto';
        if(!TALENT_MASCOT_MAP[talentSlug])img.style.borderRadius='50%';
        img.onerror=()=>{img.style.display='none';};
        backA.appendChild(img);
      }
      backA.appendChild(el('span','',L.backTo(displayName)));
      nav.appendChild(backA);
      if(existingSwitcher){
        existingSwitcher.style.margin='0';
        existingSwitcher.style.alignSelf='center';
        nav.appendChild(existingSwitcher);
      }
      pageHead.appendChild(nav);
    }

    const aliasSet=new Set();
    [t.name_zh,t.name_jp,t.name_en,t.display_name,t.channel_name,talentSlug,...(Array.isArray(t.aliases)?t.aliases:[])].forEach(a=>{
      const n=normToken(a);
      if(n.length>=2)aliasSet.add(n);
    });
    const matchesName=(raw)=>{
      const n=normToken(raw);
      if(!n)return false;
      for(const a of aliasSet){if(n===a||n.includes(a)||a.includes(n))return true}
      return false;
    };

    const streams=[];
    const streamRecords=[];
    const announcements=[];
    const seenVids=new Set();
    const seenAnns=new Set();

    const collectFromMonths=(monthList)=>{
      for(const mo of monthList){
        const dayKeys=Object.keys(mo.days||{}).sort((a,b)=>a<b?1:a>b?-1:0);
        for(const dk of dayKeys){
          if(dk<cutoffDay)continue;
          const dayObj=mo.days[dk];
          if(!dayObj||typeof dayObj!=='object')continue;
          const shortDay=dk.slice(5).replace('-','/');
          const ownedDayVids=new Set(vodSet);

          const dStreams=Array.isArray(dayObj.streams)?dayObj.streams:[];
          for(const sr of dStreams){
            if(!sr||sr.verification_status==='unverified')continue;
            const vid=sr.video_id||'';
            if(!isPreSliced&&!(vid&&vodSet.has(vid))&&!matchesName(sr.channel_name))continue;
            if(vid)ownedDayVids.add(vid);
            if(vid&&seenVids.has(vid))continue;
            if(vid)seenVids.add(vid);
            const enriched={
              ...sr,
              stream_title:`[${shortDay}] ${sr.stream_title||displayName}`,
            };
            streams.push(enriched);
            streamRecords.push({
              day:dk,
              month:dk.slice(0,7),
              shortDay,
              vid,
              sr:enriched,
              rawTitle:sr.stream_title||displayName,
              summary:sr.public_summary||sr.summary||'',
              isRich:Boolean((sr.announcement_ids&&sr.announcement_ids.length)||(sr.summary||'').length>=95||sr.summary_depth==='deep'),
            });
          }

          const dAnns=Array.isArray(dayObj.announcements)?dayObj.announcements:[];
          for(const an of dAnns){
            if(!an)continue;
            if(!isPreSliced){
              const vids=Array.isArray(an.video_ids)?an.video_ids.filter(Boolean):[];
              const names=Array.isArray(an.member_names)?an.member_names.filter(Boolean):[];
              const hit=vids.some(v=>ownedDayVids.has(v))||names.some(matchesName);
              if(!hit)continue;
              const anyOwned=vids.some(v=>ownedDayVids.has(v));
              const allOwned=vids.length>0&&vids.every(v=>ownedDayVids.has(v));
              const titleHit=matchesName(an.short_title||an.title||'');
              if(!allOwned&&names.length>3)continue;
              if(!anyOwned&&!titleHit)continue;
            }
            const key=`${dk}:${an.title||an.id||''}`;
            if(seenAnns.has(key))continue;
            seenAnns.add(key);
            announcements.push({
              ...an,
              title:`[${shortDay}] ${an.title||''}`,
            });
          }
        }
      }
    };
    collectFromMonths(months);
    if(!isPreSliced&&months.length===1&&streams.length<4){
      const prevMoLate=await fetchMonthForLang(prevMonth,lang);
      if(prevMoLate&&prevMoLate.days)collectFromMonths([prevMoLate]);
    }

    if(!streams.length&&!announcements.length){
      setStatus(status,L.noData(displayName),'MISSING');
      return;
    }

    // Group last 30 days into weekly buckets (7-day rolling weeks from today)
    function weekBucketIndex(dayStr){
      const dMs=new Date(`${dayStr}T00:00:00+08:00`).getTime();
      const diffDays=Math.max(0,Math.floor((todayDate.getTime()-dMs)/86400000));
      return Math.min(4,Math.floor(diffDays/7));
    }

    const stories=[];
    const weekFirstStoryIndex=new Map();
    const weekMap=new Map();
    let briefBuf=[];
    const markWeekAnchor=(dayStr,storyIdx)=>{
      const wi=weekBucketIndex(dayStr);
      if(!weekFirstStoryIndex.has(wi))weekFirstStoryIndex.set(wi,storyIdx);
    };
    const flushBrief=()=>{
      if(!briefBuf.length)return;
      const storyIdx=stories.length;
      if(briefBuf.length===1){
        const r=briefBuf[0];
        markWeekAnchor(r.day,storyIdx);
        stories.push({
          id:`personal-s-${r.day}-${r.vid||storyIdx}`,
          title:`[${r.shortDay}] ${r.rawTitle}`,
          short_title:`[${r.shortDay}] ${r.rawTitle}`,
          public_summary:r.summary,
          member_names:[displayName],
          video_ids:r.vid?[r.vid]:[],
          rank:storyIdx+1,
        });
      }else{
        const firstDay=briefBuf[briefBuf.length-1].shortDay;
        const lastDay=briefBuf[0].shortDay;
        markWeekAnchor(briefBuf[0].day,storyIdx);
        const rangeLabel=firstDay===lastDay?lastDay:`${firstDay}–${lastDay}`;
        const combinedSummary=briefBuf
          .map(r=>`• [${r.shortDay}] ${r.summary||r.rawTitle}`)
          .join('\n');
        stories.push({
          id:`personal-bundle-${storyIdx}`,
          title:L.bundleTitle(rangeLabel,displayName,briefBuf.length),
          short_title:L.bundleShort(rangeLabel,briefBuf.length),
          editorial_summary:combinedSummary,
          public_summary:combinedSummary,
          member_names:[displayName],
          video_ids:briefBuf.map(r=>r.vid).filter(Boolean),
          rank:storyIdx+1,
        });
      }
      briefBuf=[];
    };

    for(const r of streamRecords){
      const wi=weekBucketIndex(r.day);
      if(!weekMap.has(wi))weekMap.set(wi,[]);
      weekMap.get(wi).push(r);
      if(!r.summary&&!r.vid)continue;
      if(r.isRich&&stories.length<10){
        flushBrief();
        const storyIdx=stories.length;
        markWeekAnchor(r.day,storyIdx);
        stories.push({
          id:`personal-feat-${r.day}-${r.vid||storyIdx}`,
          title:`[${r.shortDay}] ${r.rawTitle}`,
          short_title:`[${r.shortDay}] ${r.rawTitle}`,
          editorial_summary:r.summary,
          public_summary:r.summary,
          member_names:[displayName],
          video_ids:r.vid?[r.vid]:[],
          rank:storyIdx+1,
        });
      }else{
        briefBuf.push(r);
        if(briefBuf.length>=3)flushBrief();
      }
    }
    flushBrief();

    // Top overview: 1 full-width Hero card (latest stream) + 4 balanced 2x2 weekly jump cards below
    const weekEntries=Array.from(weekMap.entries()).sort((a,b)=>a[0]-b[0]);
    const weeklyJumpTargets=[];
    const overviewHighlights=[];

    const latestRec=streamRecords.find(r=>r.vid&&(r.summary||r.rawTitle))||streamRecords[0];
    if(latestRec){
      weeklyJumpTargets.push('daily-story-1');
      overviewHighlights.push({
        title:`[${latestRec.shortDay}] ${latestRec.rawTitle}`,
        summary:latestRec.summary||L.latestFallback(displayName),
        video_ids:latestRec.vid?[latestRec.vid]:[],
        rank:1,
      });
    }

    weekEntries.slice(0,4).forEach(([wi,recs],idx)=>{
      const newest=recs[0].shortDay;
      const oldest=recs[recs.length-1].shortDay;
      const rangeStr=newest===oldest?newest:`${oldest}–${newest}`;
      const topRec=recs.find(x=>x.isRich)||recs[0];
      const topics=recs.slice(0,3).map(x=>x.rawTitle.replace(/【[^】]*】/g,'').trim()).filter(Boolean).slice(0,2);
      const summaryLine=topRec.summary||topics.join('、')||L.weekFallback(displayName,recs.length);
      const targetStoryIdx=weekFirstStoryIndex.has(wi)?weekFirstStoryIndex.get(wi):0;
      weeklyJumpTargets.push(`daily-story-${targetStoryIdx+1}`);
      overviewHighlights.push({
        title:`${rangeStr} · ${L.countUnit(recs.length)}`,
        summary:summaryLine,
        video_ids:recs.map(x=>x.vid).filter(Boolean).slice(0,4),
        rank:idx+2,
      });
    });

    // Bottom weekly archive index (date range only)
    const categories=weekEntries.map(([wi,recs])=>{
      const newest=recs[0].shortDay;
      const oldest=recs[recs.length-1].shortDay;
      const rangeStr=newest===oldest?newest:`${oldest}–${newest}`;
      return {
        key:`week-${wi}`,
        label:`${rangeStr}（${L.countUnit(recs.length)}）`,
        video_ids:recs.map(x=>x.vid).filter(Boolean),
      };
    });

    const personalArtifact={
      schema_version:SCHEMA_VERSION,
      kind:KIND,
      target_day:today,
      overview:{
        layout:'lead',
        summary:L.summary(displayName,streams.length,announcements.length),
        highlights:overviewHighlights,
      },
      stories,
      announcements,
      streams,
      categories,
      unverified:[],
    };

function formatChapterTs(ms){
  const totalSec=Math.max(0,Math.floor(Number(ms||0)/1000));
  const h=Math.floor(totalSec/3600);
  const m=Math.floor((totalSec%3600)/60);
  const s=totalSec%60;
  const pad=n=>String(n).padStart(2,'0');
  return h>0?`${h}:${pad(m)}:${pad(s)}`:`${pad(m)}:${pad(s)}`;
}
async function enrichPersonalDailyWithChapters(content,stories,lang){
  const subBase=String(window.HOLOVIEWER_CONFIG?.vodSubtitleStaticBase||window.HOLOVIEWER_CONFIG?.vodSubtitleAvailability?.base||'').replace(/\/+$/,'');
  if(!subBase||!content||!Array.isArray(stories)||!stories.length)return;
  const targets=[];
  stories.forEach((st,idx)=>{
    const vids=Array.isArray(st.video_ids)?st.video_ids.filter(Boolean):[];
    if(vids.length===1&&targets.length<14){
      targets.push({idx,vid:vids[0]});
    }
  });
  await Promise.all(targets.map(async({idx,vid})=>{
    try{
      const res=await fetch(`${subBase}/data/chapters/videos/${encodeURIComponent(vid)}.json`,{credentials:'omit',cache:'force-cache'});
      if(!res.ok)return;
      const data=await res.json();
      const chs=Array.isArray(data?.chapters)?data.chapters:[];
      const ov=(lang==='en'?data?.overview_i18n?.en:lang==='ja'?data?.overview_i18n?.ja:data?.overview)||data?.overview||'';
      if(!chs.length&&!ov)return;
      const card=content.querySelector(`#daily-story-${idx+1}`);
      if(!card||card.querySelector('.daily-personal-chapters'))return;
      // Keep left-column thumbnail locked in its exact original spot right under the title (zero shift when chapters expand)
      card.style.alignItems='start';
      card.style.gridTemplateRows='min-content min-content min-content 1fr';
      const vis=card.querySelector('.daily-story-visual');
      if(vis){
        vis.style.alignSelf='start';
        vis.style.position='static';
        vis.style.marginTop='14px';
      }
      const box=el('div','daily-personal-chapters');
      box.style.marginTop='10px';
      box.style.paddingTop='10px';
      box.style.borderTop='1px dashed var(--line, rgba(128,128,128,0.22))';
      const existingCopyLen=(card.querySelector('.daily-story-summary-block')?.textContent||'').trim().length;
      if(ov&&ov.length>40&&existingCopyLen<30){
        const ovP=el('p','daily-story-copy',ov);
        ovP.style.margin='0 0 8px';
        ovP.style.fontWeight='600';
        box.appendChild(ovP);
      }
      if(chs.length){
        const renderChRow=(ch)=>{
          const row=el('div','daily-ch-row');
          row.style.display='grid';
          row.style.gridTemplateColumns='52px minmax(0,1fr)';
          row.style.gap='8px';
          row.style.padding='4px 0';
          row.style.fontSize='13px';
          row.style.lineHeight='1.55';
          const sec=Math.max(0,Math.floor(Number(ch.start_ms||0)/1000));
          const tsA=el('a','daily-ch-ts',formatChapterTs(ch.start_ms));
          tsA.href=`/viewer/?streams=${encodeURIComponent(vid)}&t=${sec}`;
          tsA.style.fontFamily='ui-monospace,SFMono-Regular,Menlo,monospace';
          tsA.style.fontSize='12px';
          tsA.style.fontWeight='700';
          tsA.style.color='var(--brand-main, #a65788)';
          tsA.style.textDecoration='none';
          const loc=(lang==='en'?ch.i18n?.en:lang==='ja'?ch.i18n?.ja:null)||{};
          const chTitle=loc.title||ch.title||'';
          const chSum=loc.summary||ch.summary||'';
          const body=el('div','daily-ch-body');
          const strong=el('strong','',chTitle);
          body.appendChild(strong);
          if(chSum){
            body.appendChild(document.createTextNode(` — ${chSum}`));
          }
          row.append(tsA,body);
          return row;
        };
        const previewCount=5;
        const listWrap=el('div','daily-ch-list');
        chs.slice(0,previewCount).forEach(ch=>listWrap.appendChild(renderChRow(ch)));
        box.appendChild(listWrap);
        if(chs.length>previewCount){
          const extraWrap=el('div','daily-ch-extra');
          extraWrap.hidden=true;
          chs.slice(previewCount).forEach(ch=>extraWrap.appendChild(renderChRow(ch)));
          box.appendChild(extraWrap);

          const toggleBtn=el('button','daily-ch-toggle',L.expandCh(chs.length-previewCount,chs.length));
          toggleBtn.type='button';
          toggleBtn.style.marginTop='8px';
          toggleBtn.style.padding='4px 12px';
          toggleBtn.style.borderRadius='999px';
          toggleBtn.style.border='1px solid var(--line, rgba(128,128,128,0.28))';
          toggleBtn.style.background='transparent';
          toggleBtn.style.cursor='pointer';
          toggleBtn.style.fontSize='12px';
          toggleBtn.style.fontWeight='700';
          toggleBtn.style.color='var(--muted, #6e6a63)';
          toggleBtn.addEventListener('click',()=>{
            const opening=extraWrap.hidden;
            extraWrap.hidden=!opening;
            toggleBtn.textContent=opening
              ?L.collapseCh
              :L.expandCh(chs.length-previewCount,chs.length);
          });
          box.appendChild(toggleBtn);
        }
      }
      const summaryBlock=card.querySelector('.daily-story-summary-block');
      if(summaryBlock)summaryBlock.appendChild(box);
      else card.appendChild(box);
    }catch{}
  }));
}

    const rendered=renderArtifact(content,personalArtifact);
    if(rendered){
      // Force lead hero card on top so the first weekly card renders full-width with large visual
      const hlGrid=content.querySelector('.daily-highlight-grid');
      if(hlGrid)hlGrid.dataset.layout='lead';
      // Replace "今日" / "TODAY AT A GLANCE" labels in personal mode only
      content.querySelectorAll('h2, .daily-section-title, .daily-story-eyebrow span').forEach((node)=>{
        const txt=node.textContent||'';
        if(/今天發生什麼|TODAY AT A GLANCE|今日のまとめ/i.test(txt))node.textContent=L.glance;
        else if(txt.includes('今日'))node.textContent=txt.replace(/今日/g,'當日');
      });
      // Wire top weekly overview cards to jump directly to that week's first story
      const hlCards=content.querySelectorAll('.daily-highlight-card');
      hlCards.forEach((hc,i)=>{
        const targetId=weeklyJumpTargets[i];
        if(!targetId)return;
        hc.style.cursor='pointer';
        hc.addEventListener('click',(ev)=>{
          if(ev.target.closest('a'))return;
          const dest=document.getElementById(targetId);
          if(dest)dest.scrollIntoView({behavior:'smooth',block:'start'});
        });
      });
      setStatus(status,'','READY');
      void enrichPersonalDailyWithChapters(content,stories,lang);
    }
    else setStatus(status,tr('noDisplayableContent'),'MISSING');
  }catch(err){
    setStatus(status,tr('loadError'),'ERROR');
  }
}

async function initDaily(){
  const root=document.getElementById('daily-digest-page');if(!root)return;
  const content=document.getElementById('daily-digest-content'),status=document.getElementById('daily-digest-status'),title=document.getElementById('daily-digest-date-label');
  const pageHead=root.querySelector('.daily-digest-page-head');
  if(pageHead&&i18n()?.mountSwitcher)i18n().mountSwitcher(pageHead);
  i18n()?.applyStaticChrome?.();
  initFeedSubscribe();
  const talentSlug=selectedTalentSlug();
  if(talentSlug){
    const topTrigger=document.getElementById('dailyDigestDateTrigger');
    if(topTrigger){
      topTrigger.removeAttribute('aria-haspopup');
      topTrigger.removeAttribute('aria-controls');
      topTrigger.title='前往全站 Docchi News 每日日報';
      topTrigger.addEventListener('click',()=>{location.href='/daily/';});
    }
    await loadAndRenderTalentPersonalDaily(talentSlug,content,status,title,pageHead);
    window.addEventListener('holodocchi:daily-lang-change',()=>{
      void loadAndRenderTalentPersonalDaily(talentSlug,content,status,title,pageHead);
    });
    return;
  }
  const today=taipeiDay();
  let day=selectedDay();
  setStatus(status,tr('loading'),'loading');content.replaceChildren();
  if(!day){
    day=await latestAvailableDay(today);
    if(!day){
      if(title)title.textContent='Docchi News';
      setStatus(status,tr('noDigestAvailable'),'MISSING');
      return;
    }
    const url=new URL(location.href);url.searchParams.set('date',day);history.replaceState(null,'',url.pathname+url.search);
  }
  renderDailyTitle(title,day);
  initDailyDateHub(day,today);
  await loadAndRenderDay(day,content,status);
  window.addEventListener('holodocchi:daily-lang-change',()=>{
    void loadAndRenderDay(day,content,status);
  });
}
window.HOLOVIEWER_DAILY_DIGEST=Object.freeze({schemaVersion:SCHEMA_VERSION,kind:KIND,taipeiDay,fetchArtifact,fetchMonthArtifact,fetchMonthDays,fetchRelatedClips,renderArtifact,applyRelatedClips});
if(typeof document!=='undefined')document.addEventListener('DOMContentLoaded',initDaily,{once:true});
})();