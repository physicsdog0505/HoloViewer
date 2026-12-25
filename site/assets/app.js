'use strict';
const config=window.HOLOVIEWER_CONFIG||{};
const WATCHALONG_STATIC_BASE=String(config.watchalongStaticBase||'').replace(/\/$/,'');
function watchalongStaticUrl(path){if(!/^https:\/\//.test(WATCHALONG_STATIC_BASE))throw new Error('Watchalong Static Assets 未設定');return WATCHALONG_STATIC_BASE+path}
const $=id=>document.getElementById(id);
const names={home:'今日直播',single:'自訂觀看',multi:'多人連動',history:'歷史直播',ptt:'PTT 今日專串',watchalong:'同時視聽','custom-session':'自訂觀看','ptt-focus':'PTT 今日專串'};
const stored=(()=>{try{return JSON.parse(sessionStorage.getItem('hvMulti')||'[]')}catch{return []}})();
const state={multi:Array.isArray(stored)?stored.filter(x=>typeof x==='string'&&/^[\w-]{11}$/.test(x)):[],offset:0};
function node(tag,text,cls){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el}
function message(target,text){const box=$(target);box.replaceChildren(node('div',text,'notice'))}
function videoId(input){let t=input.trim();if(/^[\w-]{11}$/.test(t))return t;try{const u=new URL(t);if(!['youtube.com','www.youtube.com','m.youtube.com','youtu.be','www.youtu.be'].includes(u.hostname))return null;t=u.hostname.includes('youtu.be')?u.pathname.split('/')[1]:u.pathname==='/watch'?u.searchParams.get('v'):['live','embed','shorts'].includes(u.pathname.split('/')[1])?u.pathname.split('/')[2]:null;return /^[\w-]{11}$/.test(t||'')?t:null}catch{return null}}
function ytEmbedOrigin(){
 return (window.HoloUser&&typeof window.HoloUser.getYtEmbedOrigin==='function')?window.HoloUser.getYtEmbedOrigin():'https://www.youtube-nocookie.com';
}
function youtubeEmbedUrl(id){
 const url=new URL(ytEmbedOrigin()+'/embed/'+encodeURIComponent(id));
 url.searchParams.set('enablejsapi','1');
 // Tie iframe API commands to this Public site; never copy a fixed test origin.
 if(/^https?:$/.test(window.location.protocol))url.searchParams.set('origin',window.location.origin);
 return url.toString();
}
function withYoutubeEmbedAllow(allow){
 return window.HoloViewerYoutubeEmbed.withAllow(allow);
}
function frame(id){const f=document.createElement('iframe');f.className='frame';f.title='YouTube player '+id;f.allow=withYoutubeEmbedAllow('accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share');f.src=youtubeEmbedUrl(id);f.referrerPolicy='strict-origin-when-cross-origin';f.allowFullscreen=true;return f}
function single(id,target='single-player'){if(!id){if($(target))message(target,'請輸入有效的 YouTube 網址或影片 ID。');return}if(!$(target)){openStandaloneViewer([id],{pttMode:'video'});return}$(target).replaceChildren(frame(id))}
function renderMulti(){sessionStorage.setItem('hvMulti',JSON.stringify(state.multi))}

/* 4174 client_home._english_home_date: %a · %b %d, %Y, uppercase. */
function clientTopbarDate(day){
 if(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(day||''))return '';
 const date=new Date(day+'T12:00:00Z');
 if(!Number.isFinite(date.getTime()))return '';
 const pieces=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',weekday:'short',month:'short',day:'2-digit',year:'numeric'}).formatToParts(date);
 const parts=Object.fromEntries(pieces.filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
 return (parts.weekday+' · '+parts.month+' '+parts.day+', '+parts.year).toUpperCase();
}

// Time Hub V2 static event registry. Identity is stable channel_id only.
// Date data is a frontend pilot sourced from official Hololive talent/profile information.
// Avatar/profile presentation reuses already-loaded Public catalog rows by exact channel_id.
// No title/name heuristic is allowed here.
const TIME_HUB_MEMBERS=[
"UCp6993wxpyDPHUpavwDFqgg|ときのそら|05-15|2017-09-07",
"UCDqI2jOz0weumE8s7paEk6g|ロボ子さん|05-23|2018-03-04",
"UC0TXe_LYZ4scaW2XMyi5_kw|AZKi|07-01|2018-11-15",
"UC-hM6YJuNYVAmUWxeIr9FeA|さくらみこ|03-05|2018-08-01",
"UC5CwaMl1eIgY8h02uZw7u8A|星街すいせい|03-22|2018-03-22",
"UCFTLzh12_nrtzqBPsTCqenA|アキ・ローゼンタール|02-17|2018-06-01",
"UC1CfXB_kRs3C-zaeTG3oGyg|赤井はあと|08-10|2018-06-02",
"UCdn5BQ06XqgXoAxIhbqw5Rg|白上フブキ|10-05|2018-06-01",
"UCQ0UDLQCjY0rmuxCDE38FGg|夏色まつり|07-22|2018-06-01",
"UC7fk0CB07ly8oSl0aqKkqFg|百鬼あやめ|12-13|2018-09-03",
"UC1suqwovbL1kzsoaZgFZLKg|癒月ちょこ|02-14|2018-09-04",
"UCvzGlP9oQwU--Y0r9id_jnA|大空スバル|07-02|2018-09-16",
"UCp-5t9SrOQwXMU7iIjQfARg|大神ミオ|08-20|2018-12-07",
"UCvaTdHTWBGv3MKj3KVqJVCw|猫又おかゆ|02-22|2019-04-06",
"UChAnqc_AY5_I3Px5dig3X1Q|戌神ころね|10-01|2019-04-13",
"UC1DCedRgGHBdm81E1llLhOQ|兎田ぺこら|01-12|2019-07-17",
"UCvInZx9h3jC2JzsIzoOebWg|不知火フレア|04-02|2019-08-07",
"UCdyqAaZDKHXg4Ahi7VENThQ|白銀ノエル|11-24|2019-08-08",
"UCCzUftO8KOVkV4wQG1vkUvg|宝鐘マリン|07-30|2019-08-11",
"UCqm3BQLlJfvkTsX_hvm0UmA|角巻わため|06-06|2019-12-29",
"UC1uv2Oq6kNxgATlCiez59hw|常闇トワ|08-08|2020-01-03",
"UCa9Y57gfeY0Zro_noHRVrnw|姫森ルーナ|10-10|2020-01-04",
"UCFKOVgVbGmX65RxO3EtH3iw|雪花ラミィ|11-15|2020-08-12",
"UCAWSyEs_Io8MtpY3m-zqILA|桃鈴ねね|03-02|2020-08-13",
"UCUKD-uaobj9jiqB-VXt71mA|獅白ぼたん|09-08|2020-08-14",
"UCK9V2B22uJYu3N7eR_BT9QA|尾丸ポルカ|01-30|2020-08-16",
"UCENwRMx5Yh42zWpzURebzTw|ラプラス・ダークネス|05-25|2021-11-26",
"UCs9_O1tRPMQTHQ-N_L6FU2g|鷹嶺ルイ|06-11|2021-11-27",
"UC6eWCld0KwmyHFbAqK3V-Rw|博衣こより|03-15|2021-11-28",
"UCIBY1ollUsauvVi4hW4cumw|沙花叉クロヱ|05-18|2021-11-29",
"UC_vMYWcDjmfdpH6r4TTn1MQ|風真いろは|06-18|2021-11-30",
"UCOyYb1c43VlX9rc_lT6NKQw|Ayunda Risu|01-15|2020-04-10",
"UCP0BspO_AMEe3aQqqpo89Dg|Moona Hoshinova|02-15|2020-04-11",
"UCAoy6rzhSf4ydcYjJw3WoVg|Airani Iofifteen|07-15|2020-04-12",
"UCYz_5n-uDuChHtLo7My1HnQ|Kureiji Ollie|10-13|2020-12-04",
"UC727SQYUvx5pDDGQpTICNWg|Anya Melfissa|03-12|2020-12-05",
"UChgTyjG-pdNvxxhdsXfHQ5Q|Pavolia Reine|09-09|2020-12-06",
"UCTvHWSfBZgtxE4sILOaurIQ|Vestia Zeta|11-07|2022-03-25",
"UCZLZ8Jjx_RN2CXloOmgTHVg|Kaela Kovalskia|08-30|2022-03-26",
"UCjLEmnpCNeisMxy134KPwWw|Kobo Kanaeru|12-12|2022-03-27",
"UCL_qhgtOy0dy1Agp8vkySQg|Mori Calliope|04-04|2020-09-12",
"UCHsx4Hqa-1ORjQTh9TYDhww|Takanashi Kiara|07-06|2020-09-12",
"UCMwGHR0BTZuLsmjY_NT5Pwg|Ninomae Ina'nis|05-20|2020-09-13",
"UCyl1z3jo3XHR1riLFKG5UAg|Watson Amelia|01-06|2020-09-13",
"UC8rcEBzJSleTkf_-agPM20g|IRyS|03-07|2021-07-11",
"UCmbs8T6MWqUHP1tIQvSgKrg|Ouro Kronii|03-14|2021-08-23",
"UCgmPnx-EEeOrZSg5Tiw7ZRQ|Hakos Baelz|02-29|2021-08-23",
"UCgnfPPb9JI3e9A4cXHnWbyg|Shiori Novella|05-02|2023-07-30",
"UC9p_lqQ0FEDz327Vgf5JwqA|Koseki Bijou|04-14|2023-07-30",
"UC_sFNM0z0MWm9A6WlKPuMMg|Nerissa Ravencroft|11-21|2023-07-31",
"UCt9H_RpQzhxzlyBxFqrdHqA|Fuwawa Abyssgard|02-01|2023-07-31",
"UCt9H_RpQzhxzlyBxFqrdHqA|Mococo Abyssgard|02-02|2023-07-31",
"UCW5uhrG1eCBYditmhL0Ykjw|Elizabeth Rose Bloodflame|04-25|2024-06-22",
"UCDHABijvPBnJm7F-KlNME3w|Gigi Murin|10-18|2024-06-22",
"UCvN5h1ShZtc7nly3pezRayg|Cecilia Immergreen|11-11|2024-06-23",
"UCl69AEx4MdqMZH7Jtsm7Tig|Raora Panthera|05-11|2024-06-23",
"UCWQtYtq9EOB4-I5P-3fh8lA|音乃瀬奏|04-20|2023-09-09",
"UCtyWhCj3AqKh2dXctLkDtng|一条莉々華|05-12|2023-09-09",
"UCdXAk5MpyLD8594lm_OvtGQ|儒烏風亭らでん|02-04|2023-09-10",
"UC1iA6_NT4mtAcIII6ygrvCw|轟はじめ|06-07|2023-09-10",
"UC9LSiN9hXI55svYEBrrK-tw|響咲リオナ|05-29|2024-11-09",
"UCuI_opAVX6qbxZY-a-AxFuQ|虎金妃笑虎|07-25|2024-11-09",
"UCjk2nKmHzgH5Xy-C5qYRd5A|水宮枢|06-16|2024-11-09",
"UCKMWFR6lAstLa7Vbf5dH7ig|輪堂千速|07-08|2024-11-09",
"UCGzTVXqMQHa4AgJVJIVvtDQ|綺々羅々ヴィヴィ|08-27|2024-11-09",
"UC8eitCE9Z6EwUCs-VUi1blg|Achichi Mela|04-16|2026-09-24",
"UCROQtXcp2loQEmvpe5rhJzQ|Sorashina Sopia|06-13|2026-09-24",
"UCy9mgxB8pn2C4aNK_MPthDQ|Suzuna Tsuzuri|06-28|2026-09-25",
"UCSjQDxud2HkAO2DVD3lwxmw|百灯キョーコ|05-08|2026-09-25"
].map(row=>{
 const [channelId,name,birthday,debut]=row.split('|');
 return {channelId,name,birthday,debut};
});
let timeHubMonth=taipeiDay().slice(0,7);
let timeHubSelected=taipeiDay();

function timeHubDayParts(day){
 const [year,month,date]=String(day).split('-').map(Number);
 return {year,month,date,monthDay:String(month).padStart(2,'0')+'-'+String(date).padStart(2,'0')};
}
function timeHubMonthShift(monthKey,delta){
 const [year,month]=monthKey.split('-').map(Number);
 const date=new Date(Date.UTC(year,month-1+delta,1,12));
 return date.getUTCFullYear()+'-'+String(date.getUTCMonth()+1).padStart(2,'0');
}
function timeHubMonthLabel(monthKey){
 const [year,month]=monthKey.split('-').map(Number);
 return new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'long',year:'numeric'}).format(new Date(Date.UTC(year,month-1,1))).toUpperCase();
}
function timeHubRecurringEvents(day){
 const {year,monthDay}=timeHubDayParts(day);
 const events=[];
 for(const member of TIME_HUB_MEMBERS){
  if(member.birthday===monthDay)events.push({type:'birthday',channelId:member.channelId,name:member.name,label:'BIRTHDAY'});
  if(member.debut&&member.debut.slice(5)===monthDay){
   const years=year-Number(member.debut.slice(0,4));
   if(years>=1)events.push({type:'anniversary',channelId:member.channelId,name:member.name,label:years+'TH ANNIV.'});
  }
 }
 return events;
}
function timeHubProfileRow(channelId){
 const id=String(channelId||'');
 return canonicalChannelProfileCache.get(id)
  ||homeCatalogRows.find(row=>String(row?.channel_id||'')===id)
  ||null;
}
function timeHubAvatar(event){
 const wrap=node('span',undefined,'time-hub-avatar');
 wrap.dataset.channelId=String(event?.channelId||'');
 const row=timeHubProfileRow(event?.channelId);
 if(row){
  const avatar=homeAvatarChild(row,event.name);
  if(avatar?.tagName==='IMG'){wrap.append(avatar);return wrap}
 }
 wrap.append(node('span',String(event?.name||'H').trim().slice(0,1).toUpperCase(),'time-hub-avatar-fallback'));
 return wrap;
}
function timeHubMonthEvents(monthKey){
 const [year,month]=monthKey.split('-').map(Number);
 const days=new Date(Date.UTC(year,month,0,12)).getUTCDate();
 const events=[];
 for(let number=1;number<=days;number++){
  const day=monthKey+'-'+String(number).padStart(2,'0');
  timeHubRecurringEvents(day).forEach(event=>events.push({...event,day}));
 }
 return events;
}
function renderTimeHubAgenda(){
 const specials=$('timeHubSpecials');specials.replaceChildren();
 if(!timeHubSelected){
  $('timeHubSelectedLabel').textContent=timeHubMonthLabel(timeHubMonth);
  const monthly=timeHubMonthEvents(timeHubMonth);
  monthly.forEach(event=>{
   const item=node('div',undefined,'time-hub-special '+event.type);
   const avatar=timeHubAvatar(event);avatar.classList.add('is-'+event.type);
   const copy=node('div',undefined,'time-hub-special-copy');
   const date=new Date(event.day+'T12:00:00Z');
   const dayLabel=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'2-digit'}).format(date).toUpperCase();
   copy.append(node('span',dayLabel+' · '+event.label,'time-hub-special-type'),node('strong',event.name));
   item.append(avatar,copy);specials.append(item);
  });
  if(!monthly.length)specials.append(node('p','這個月沒有生日或出道週年。','time-hub-empty'));
  return;
 }
 const day=timeHubSelected;
 const date=new Date(day+'T12:00:00Z');
 $('timeHubSelectedLabel').textContent=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'2-digit'}).format(date).toUpperCase();
 const fixed=timeHubRecurringEvents(day);
 fixed.forEach(event=>{
  const item=node('div',undefined,'time-hub-special '+event.type);
  const avatar=timeHubAvatar(event);avatar.classList.add('is-'+event.type);
  const copy=node('div',undefined,'time-hub-special-copy');
  copy.append(node('span',event.label,'time-hub-special-type'),node('strong',event.name));
  item.append(avatar,copy);specials.append(item);
 });
 if(!fixed.length)specials.append(node('p','這天沒有生日或出道週年。','time-hub-empty'));
}
function renderTimeHub(){
 const [year,month]=timeHubMonth.split('-').map(Number);
 $('timeHubMonth').textContent=timeHubMonthLabel(timeHubMonth);
 const grid=$('timeHubGrid');grid.replaceChildren();
 const first=new Date(Date.UTC(year,month-1,1,12)),start=first.getUTCDay();
 const days=new Date(Date.UTC(year,month,0,12)).getUTCDate();
 for(let slot=0;slot<42;slot++){
  const number=slot-start+1;
  if(number<1||number>days){grid.append(node('span',undefined,'time-hub-day is-empty'));continue}
  const day=timeHubMonth+'-'+String(number).padStart(2,'0');
  const fixed=timeHubRecurringEvents(day);
  const button=node('button',undefined,'time-hub-day');
  button.type='button';button.dataset.day=day;
  button.classList.toggle('is-today',day===taipeiDay());
  button.classList.toggle('is-selected',day===timeHubSelected);
  button.append(node('strong',String(number),'time-hub-day-number'));
  if(fixed.length){
   const people=node('span',undefined,'time-hub-day-people');
   fixed.slice(0,3).forEach(event=>{
    const avatar=timeHubAvatar(event);
    avatar.classList.add('is-'+event.type);
    avatar.title=event.label+' · '+event.name;
    people.append(avatar);
   });
   button.append(people);
   if(fixed.length>3)button.append(node('small','+'+(fixed.length-3),'time-hub-more'));
  }
  button.onclick=()=>{timeHubSelected=day;renderTimeHub()};
  grid.append(button);
 }
 renderTimeHubAgenda();
}
function openTimeHub(){
 if(!$('timeHub')||$('page-title').disabled)return;
 timeHubMonth=taipeiDay().slice(0,7);timeHubSelected=taipeiDay();renderTimeHub();
 $('timeHub').showModal();
 loadCanonicalChannelProfiles(TIME_HUB_MEMBERS.map(member=>member.channelId))
  .then(()=>{if($('timeHub')?.open)renderTimeHub()})
  .catch(()=>{});
}

function updateClientTopbar(routeName){
 const historyDay=$('historyDate').value||historyBounds().latest;
 const label=routeName==='home'?clientTopbarDate(taipeiDay()):
  routeName==='history'?clientTopbarDate(historyDay):'';
 $('page-title').textContent=label;
 $('page-title').disabled=routeName!=='home'&&routeName!=='history';
 $('page-title').dataset.topbarRoute=routeName;
 $('page-title').classList.toggle('history-time-machine',routeName==='history');
 $('page-title').setAttribute('aria-haspopup',routeName==='home'?'dialog':routeName==='history'?'true':'false');
 $('page-title').setAttribute('aria-label',
  routeName==='home'?'開啟月份行程':
  routeName==='history'?'選擇歷史直播日期':'目前頁面日期');
}


let activeRoute='';
function route(r,{pushHistory=false,skipHistory=false}={}){
 // Hash query belongs to the session, not the route key.
 r=String(r||'').split('?')[0];
 if(!names[r])r='home';
 if(r!=='home')stopHomeHoverPreview();
 const reenteringHistory=r==='history'&&activeRoute&&activeRoute!=='history';
 if(reenteringHistory){
  $('historySearch').value='';
  $('historyDate').value=historyBounds().latest;
  state.offset=0;
  historyChannelSelection.clear();
  historyChannelFacetContext='';
 }
 activeRoute=r;
 const collabTopCalendar=$('collabCalendarTrigger');
 if(collabTopCalendar)collabTopCalendar.hidden=r!=='multi';
 // A viewing route without mounted players must never display an empty workspace.
 if(r==='custom-session'&&!viewing.ids.length){
  const params=new URLSearchParams(location.hash.split('?').slice(1).join('?'));
  let recoverable=params.getAll('stream').some(id=>/^[A-Za-z0-9_-]{11}$/.test(id));
  try{const saved=JSON.parse(sessionStorage.getItem('hvCustomViewing')||'null');recoverable=recoverable||(Array.isArray(saved?.ids)&&saved.ids.some(id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id)));}catch{}
  if(!recoverable)r='single';
 }
 const pageId=r==='ptt-focus'?'ptt':r;
 document.querySelectorAll('.page').forEach(el=>el.classList.toggle('active',el.id===pageId));
 const activeNav=r==='custom-session'?'single':pageId;
 document.querySelectorAll('[data-route]').forEach(el=>el.classList.toggle('active',el.dataset.route===activeNav));
 document.querySelectorAll('[data-mobile-route]').forEach(el=>el.classList.toggle('active',el.dataset.mobileRoute===activeNav));
 document.querySelectorAll('[data-mobile-dock-route]').forEach(el=>el.classList.toggle('active',el.dataset.mobileDockRoute===activeNav));
 updateClientTopbar(r);$('mobileNav').hidden=true;$('mobileNavButton').setAttribute('aria-expanded','false');
 // Canonical public routes use clean paths. Only the internal viewing session
 // keeps hash state because it carries mounted-player/session parameters.
 const canonicalPath={
  home:'/',history:'/history',single:'/custom-view',multi:'/collab',
  watchalong:'/watchalong',ptt:'/ptt-today', 'ptt-focus':'/ptt-today?focus=1'
 }[r]||'/';
 const sessionUrl=r==='custom-session'&&viewing.ids.length
  ?'/custom-view#custom-session?'+new URLSearchParams([
    ...viewing.ids.map(id=>['stream',id]),
    ['layout',viewing.layout],['primary',String(viewing.primary)],
    ['audio',String(viewing.audio)],['ptt',viewing.ptt||'video']
   ]).toString()
  :r==='custom-session'&&location.hash.startsWith('#custom-session?')
   ?'/custom-view'+location.hash
   :canonicalPath;
 if(!skipHistory){
  const curUrl=location.pathname+location.search+location.hash;
  if(pushHistory&&sessionUrl!==curUrl)history.pushState(null,'',sessionUrl);
  else history.replaceState(null,'',sessionUrl);
 }
 const viewerActive=r==='custom-session';
 if(!viewerActive)window.hvStopFocusCarousel?.();
 $('viewer-4174-css').media='not all';
 const transplantCss=document.getElementById('viewer-4174-transplant-css');
 if(transplantCss)transplantCss.media=viewerActive?'all':'not all';
 document.body.classList.toggle('custom-session-watching',viewerActive);
 if(!viewerActive&&document.body.classList.contains('custom-immersive')){
  window.hvExit4174Immersive?.();
 }
 document.body.classList.toggle('home-wide',r==='home'||r==='history');
 document.body.classList.toggle('ptt-focus-mode',r==='ptt-focus');
 document.body.classList.toggle('watchalong-wide',r==='watchalong');
 $('ptt-focus').textContent=r==='ptt-focus'?'退出專注':'⛶ 專注模式';
 $('ptt-floor-toggle').hidden=r!=='ptt-focus';
 $('live-channel-rail').hidden=!$('live-channel-list').childElementCount;
 window.hvEnsureLiveRail?.();
 if(r==='home')loadHome();
 if(r==='history')loadHistory();
 if(r==='ptt'||r==='ptt-focus')loadPtt();
 if(r==='single')loadCustomLibrary();
 if(r==='multi')loadCollab();
 if(r==='watchalong')window.hvLoadWatchalongLanding?.();
}
async function api(path){if(!config.apiBase||!/^https:\/\//.test(config.apiBase))throw Error('尚未設定正式 Worker API');const base=config.apiBase.replace(/\/$/,'');const response=await fetch(base+path,{mode:'cors',credentials:'omit',headers:{Accept:'application/json'}});if(!response.ok)throw Error('API HTTP '+response.status);return response.json()}
function catalogCard(item,container){if(!item||! /^[\w-]{11}$/.test(item.video_id||''))return;const card=node('div',undefined,'card');card.append(node('strong',String(item.title||item.video_id)));card.append(node('p',String(item.channel_name||item.lifecycle_state||''),'sub'));const btn=node('button','單人觀看');btn.onclick=()=>openStandaloneViewer([item.video_id],{pttMode:'video'});card.append(btn);card.append(' ');const multi=node('button','加入多人','secondary');multi.onclick=()=>{if(!state.multi.includes(item.video_id))state.multi.push(item.video_id);renderMulti();openStandaloneViewer(state.multi.slice(),{pttMode:'video'})};card.append(multi);container.append(card)}
const HOME_FILTER_KEY='holoviewer-live-filter';
const HOME_FILTERS=new Set(['hololive','holostars','mekpark','all']);
const selectedHomeVideos=new Set();
const HOME_HOVER_PREVIEW_DELAY_MS=300;
let homeHoverPreviewFrame=0;
let homeHoverPreviewStartedAt=0;
let homeHoverPreviewThumb=null;
function homeHoverPreviewSupported(){
 return window.matchMedia('(hover:hover) and (pointer:fine)').matches;
}
function homeHoverPreviewUrl(id){
 const url=new URL(ytEmbedOrigin()+'/embed/'+encodeURIComponent(id));
 url.searchParams.set('autoplay','1');
 url.searchParams.set('mute','1');
 url.searchParams.set('controls','0');
 url.searchParams.set('playsinline','1');
 url.searchParams.set('rel','0');
 if(/^https?:$/.test(window.location.protocol))url.searchParams.set('origin',window.location.origin);
 return url.toString();
}
function cancelHomeHoverPreviewDelay(){
 if(homeHoverPreviewFrame)window.cancelAnimationFrame(homeHoverPreviewFrame);
 homeHoverPreviewFrame=0;
 homeHoverPreviewStartedAt=0;
}
function stopHomeHoverPreview(thumb=null){
 cancelHomeHoverPreviewDelay();
 const target=thumb||homeHoverPreviewThumb;
 if(target){
  target.querySelector('.home-hover-preview')?.remove();
  target.classList.remove('hover-preview-active');
 }
 if(!thumb||homeHoverPreviewThumb===thumb)homeHoverPreviewThumb=null;
}
function scheduleHomeHoverPreview(thumb,id){
 if(!homeHoverPreviewSupported())return;
 cancelHomeHoverPreviewDelay();
 homeHoverPreviewStartedAt=performance.now();
 const tick=now=>{
  if(!thumb.isConnected||!thumb.matches(':hover')){cancelHomeHoverPreviewDelay();return}
  if(now-homeHoverPreviewStartedAt<HOME_HOVER_PREVIEW_DELAY_MS){
   homeHoverPreviewFrame=window.requestAnimationFrame(tick);
   return;
  }
  cancelHomeHoverPreviewDelay();
  if(homeHoverPreviewThumb&&homeHoverPreviewThumb!==thumb)stopHomeHoverPreview(homeHoverPreviewThumb);
  if(thumb.querySelector('.home-hover-preview'))return;
  const preview=document.createElement('iframe');
  preview.className='home-hover-preview';
  preview.title='YouTube 靜音預覽';
  preview.allow=withYoutubeEmbedAllow('autoplay; encrypted-media; picture-in-picture');
  preview.src=homeHoverPreviewUrl(id);
  preview.referrerPolicy='strict-origin-when-cross-origin';
  preview.tabIndex=-1;
  preview.setAttribute('aria-hidden','true');
  thumb.append(preview);
  thumb.classList.add('hover-preview-active');
  homeHoverPreviewThumb=thumb;
 };
 homeHoverPreviewFrame=window.requestAnimationFrame(tick);
}
const historyVodWindows=new Map();
const PTT_ARCHIVE_ANCHOR='youtube-liveStreamingDetails-actualStartTime';
function trustedArchiveWindow(item){
 const videoId=String(item?.video_id||'');
 const start=String(item?.actual_start||'');
 const end=String(item?.actual_end||'');
 const startMs=Date.parse(start),endMs=Date.parse(end);
 if(!/^[A-Za-z0-9_-]{11}$/.test(videoId)||!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs)return null;
 return {videoId,start,end,anchorSource:PTT_ARCHIVE_ANCHOR};
}
function archiveScheduledStart(item,window){
 const scheduledStart=String(item?.scheduled_start||'');
 const scheduledMs=Date.parse(scheduledStart),actualMs=Date.parse(String(window?.start||''));
 return Number.isFinite(scheduledMs)&&Number.isFinite(actualMs)&&Math.abs(scheduledMs-actualMs)<=43200000?scheduledStart:'';
}
function appendArchiveWindow(query,window){
 if(!window)return;
 query.append('ptt_window',[window.videoId,window.start,window.end,window.anchorSource,window.scheduledStart||''].join('|'));
}
function encodeCompactArchiveWindow(window){
 if(!window)return '';
 const startMs=Date.parse(String(window.start||'')),endMs=Date.parse(String(window.end||''));
 if(!/^[A-Za-z0-9_-]{11}$/.test(String(window.videoId||''))||!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs)return '';
 const startSec=Math.floor(startMs/1000);
 const durSec=Math.max(1,Math.round((endMs-startMs)/1000));
 return `${window.videoId}.${startSec.toString(36)}.${durSec.toString(36)}`;
}
async function resolveVideoMetadata(id){
 try{
  const result=await window.HoloViewerVideoMetadata?.resolve(id,{
   apiBase:config.apiBase,preferCatalog:true,waitForRecovery:false,maxAttempts:1
  });
  return result?.status==='ready'?result.row:null;
 }catch{return null}
}
async function resolveVodWindow(id){
 const row=await resolveVideoMetadata(id);
 if(!row||String(row?.lifecycle_state||row?.state||'').toLowerCase()!=='ended')return null;
 const window=trustedArchiveWindow({...row,video_id:String(row?.video_id||id)});
 if(!window)return null;
 window.scheduledStart=archiveScheduledStart(row,window);
 return window;
}
function homeFilter(){try{const x=localStorage.getItem(HOME_FILTER_KEY);return HOME_FILTERS.has(x)?x:'hololive'}catch{return 'hololive'}}
function setHomeFilter(value){if(!HOME_FILTERS.has(value))return;try{localStorage.setItem(HOME_FILTER_KEY,value)}catch{}applyHomeFilter(value)}
function applyHomeFilter(value=homeFilter()){
 document.querySelectorAll('#homeDynamic .stream-card').forEach(card=>{card.hidden=value!=='all'&&card.dataset.group!==value});
 document.querySelectorAll('#live-channel-list .live-channel-rail-item').forEach(card=>{card.hidden=(value!=='all'&&card.dataset.group!==value)||(watchMode==='multi'&&viewing.ids.includes(card.dataset.liveVideoId))});
 document.querySelectorAll('#homeDynamic .stream-filter-button').forEach(button=>button.classList.toggle('active',button.dataset.filter===value));
 renderHomeHighlights(homeCatalogRows,value);
}
function homeSelection(){
 document.querySelectorAll('#homeDynamic .stream-card[data-multiview-id],#historyDynamic .stream-card[data-multiview-id]').forEach(card=>{const on=selectedHomeVideos.has(card.dataset.multiviewId);card.classList.toggle('multi-selected',on);card.setAttribute('aria-selected',String(on))});
 const count=selectedHomeVideos.size;for(const [bar,countEl,watch] of [['multiSelectBar','multiSelectCount','multiWatch'],['historyMultiSelectBar','historyMultiSelectCount','historyMultiWatch']]){
  $(bar).hidden=!count;$(countEl).textContent='已選 '+count+' 個影片';$(watch).textContent=count>1?'開始多視角觀看':'觀看選取影片';
 }
}
function standaloneViewerUrl(ids,{vodWindows=null,pttMode=''}={}){
 const clean=[...new Set(ids.filter(id=>/^[A-Za-z0-9_-]{11}$/.test(String(id||''))))];
 if(!clean.length)return '';
 const q=new URLSearchParams();
 if(clean.length>1)q.set('streams',clean.join(','));
 else q.set('stream',clean[0]);
 if(pttMode==='live'||pttMode==='video')q.set('ptt',pttMode);
 if(vodWindows){
  const compact=clean.map(id=>encodeCompactArchiveWindow(vodWindows.get(id))).filter(Boolean);
  if(compact.length)q.set('w',compact.join(','));
 }
 return '/viewer/?'+q.toString().replace(/%2C/gi,',');
}
function openStandaloneViewer(ids,options={}){
 const href=standaloneViewerUrl(ids,options);
 if(href)location.href=href;
}

/* Fallback member accents from pinned 4174 client_home._CHANNEL_ACCENT_RULES.
   Audited member-ID palette should override when the reviewed Public schema exists. */
const HOME_CHANNEL_ACCENTS=[
 [["ロボ子", "ROBOCO"], '#d85a8a'],
 [["ときのそら", "TOKINO SORA"], '#397fc4'],
 [["AZKI",], '#c94a52'],
 [["さくらみこ", "SAKURA MIKO"], '#dc6f9f'],
 [["アキ・ローゼンタール", "AKI ROSENTHAL"], '#69a56f'],
 [["白上フブキ", "SHIRAKAMI FUBUKI"], '#4b97c8'],
 [["夏色まつり", "NATSUIRO MATSURI"], '#d87932'],
 [["百鬼あやめ", "NAKIRI AYAME"], '#c84b55'],
 [["癒月ちょこ", "YUZUKI CHOCO", "CHOCO CH."], '#d85a8a'],
 [["大空スバル", "OOZORA SUBARU"], '#a68118'],
 [["大神ミオ", "OOKAMI MIO"], '#69a56f'],
 [["兎田ぺこら", "USADA PEKORA"], '#4b97c8'],
 [["不知火フレア", "SHIRANUI FLARE"], '#d87932'],
 [["白銀ノエル", "SHIROGANE NOEL"], '#7d7d7d'],
 [["宝鐘マリン", "HOUSHOU MARINE"], '#c84b55'],
 [["天音かなた", "AMANE KANATA"], '#4b97c8'],
 [["常闇トワ", "TOKOYAMI TOWA"], '#7751a8'],
 [["雪花ラミィ", "YUKIHANA LAMY"], '#4b97c8'],
 [["獅白ぼたん", "SHISHIRO BOTAN"], '#7d7d7d'],
 [["尾丸ポルカ", "OMARU POLKA"], '#c84b55']
];
function homeChannelAccent(item){
 const audited=String(item.member_accent||'');
 if(/^#[0-9a-fA-F]{6}$/.test(audited))return audited;
 const mode=String(item?.support_mode||'');
 // Accepted 4174 semantics: an explicit audited neutral row stays neutral.
 // Name fallback is only for payloads that do not expose support_mode at all.
 if(mode==='neutral'||mode==='solid'||mode==='dual_color')return '';
 const title=String(item.channel_title||item.channel_name||'').toUpperCase();
 for(const [needles,accent] of HOME_CHANNEL_ACCENTS)if(needles.some(word=>title.includes(word.toUpperCase())))return accent;
 return '';
}
function applyHomeSupportStyle(el,item){
 const accent=homeChannelAccent(item);
 if(accent){el.style.setProperty('--member-accent',accent);el.dataset.supportAccent='1'}
 const dual=Array.isArray(item?.member_accent_dual)?item.member_accent_dual:[];
 const validDual=dual.length===2&&dual.every(value=>/^#[0-9a-fA-F]{6}$/.test(String(value)));
 const mode=String(item?.support_mode||'');
 if(mode==='dual_color'&&validDual){
  el.dataset.supportMode='dual_color';
  el.style.setProperty('--member-accent',String(dual[0]));
  el.style.setProperty('--member-accent-secondary',String(dual[1]));
  el.style.setProperty('--member-accent-dual','linear-gradient(135deg,'+dual[0]+' 0 50%,'+dual[1]+' 50% 100%)');
 }else if(accent){
  el.dataset.supportMode=mode==='neutral'?'neutral':'solid';
 }
}
const HOME_START_FORMATTER=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function homeStartLabel(item,{includeYear=false}={}){
 const legacy=String(item?.start_label||item?.start_time_label||'').trim();
 if(legacy&&!includeYear)return legacy;
 const raw=String(item?.start_at||item?.actual_start||item?.scheduled_start||'').trim();
 if(!raw)return legacy||'時間未明';
 const date=new Date(raw);
 if(!Number.isFinite(date.getTime()))return legacy||'時間未明';
 const parts=HOME_START_FORMATTER.formatToParts(date);
 const out=Object.fromEntries(parts.filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
 return (includeYear?out.year+'/':'')+out.month+'/'+out.day+' '+out.hour+':'+out.minute;
}
function historyDurationLabel(item){
 const start=Date.parse(String(item?.actual_start||item?.start_at||item?.scheduled_start||''));
 const end=Date.parse(String(item?.actual_end||item?.end_at||''));
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return '';
 const minutes=Math.max(1,Math.round((end-start)/60000));
 const hours=Math.floor(minutes/60),rest=minutes%60;
 return hours?(hours+'小時'+(rest?rest+'分':'')):(minutes+'分');
}
function homeAvatarUrl(item){
 const cid=String(item?.channel_id||'');
 const staticUrl=cid?String(canonicalChannelProfileCache.get(cid)?.avatar_url||''):'';
 const raw=staticUrl||String(item?.avatar_url||'');
 try{
  const u=new URL(raw);
  if(u.protocol!=='https:'||u.username||u.password||u.port)return '';
  return ['yt3.ggpht.com','yt3.googleusercontent.com','i.ytimg.com'].includes(u.hostname)?u.href:'';
 }catch{return ''}
}
function homeAvatarChild(item,name){
 const url=homeAvatarUrl(item);
 if(url){const img=node('img',undefined,'channel-avatar-img');img.src=url;img.alt='';img.loading='lazy';img.decoding='async';return img}
 const first=[...name].find(c=>/[a-zA-Z0-9]/.test(c))||'H';
 return node('span',first.toUpperCase(),'channel-avatar-fallback');
}

function homeDisplayMetadataByChannel(rows){
 const byChannel=new Map();
 for(const row of Array.isArray(rows)?rows:[]){
  const channelId=String(row?.channel_id||'');
  if(!channelId||byChannel.has(channelId))continue;
  byChannel.set(channelId,row);
 }
 return byChannel;
}
const STATIC_CHANNEL_PROFILES_PATH='/data/channels/profiles.v1.json';
const canonicalChannelProfileCache=new Map();
let staticChannelProfilesPromise=null;
let canonicalChannelProfilesBatchInFlight=null;
function normalizeCanonicalChannelProfile(profile){
 if(!profile||typeof profile!=='object')return null;
 const channelId=String(profile.channel_id||'');
 if(!/^UC[A-Za-z0-9_-]{22}$/.test(channelId))return null;
 return {
  channel_id:channelId,
  channel_name:String(profile.channel_name||profile.display_name||''),
  channel_title:String(profile.display_name||profile.channel_name||''),
  avatar_url:String(profile.avatar_url||''),
  group:String(profile.group||''),
  member_accent:String(profile.member_accent||''),
  member_accent_dual:Array.isArray(profile.member_accent_dual)?profile.member_accent_dual:[],
  support_mode:String(profile.support_mode||''),
  support_color_source:profile.support_color_source||null
 };
}
function hasCanonicalProfilePresentation(profile){
 return Boolean(profile&&(profile.channel_name||profile.channel_title||profile.avatar_url));
}
async function loadStaticChannelProfiles(){
 if(staticChannelProfilesPromise)return staticChannelProfilesPromise;
 staticChannelProfilesPromise=fetch(STATIC_CHANNEL_PROFILES_PATH,{credentials:'same-origin',headers:{Accept:'application/json'}})
  .then(res=>res.ok?res.json():null)
  .then(data=>{
   const rows=Array.isArray(data?.profiles)?data.profiles:[];
   for(const raw of rows){
    const profile=normalizeCanonicalChannelProfile(raw);
    if(hasCanonicalProfilePresentation(profile))canonicalChannelProfileCache.set(profile.channel_id,profile);
   }
   return rows.length>0;
  })
  .catch(()=>{
   staticChannelProfilesPromise=null;
   return false;
  });
 return staticChannelProfilesPromise;
}
async function loadCanonicalChannelProfiles(channelIds){
 const ids=[...new Set((Array.isArray(channelIds)?channelIds:[]).map(String).filter(id=>/^UC[A-Za-z0-9_-]{22}$/.test(id)))];
 if(!ids.length)return new Map();
 await loadStaticChannelProfiles();
 const missing=ids.filter(id=>!canonicalChannelProfileCache.has(id));
 if(missing.length&&config.apiBase){
  if(canonicalChannelProfilesBatchInFlight)await canonicalChannelProfilesBatchInFlight;
  const stillMissing=missing.filter(id=>!canonicalChannelProfileCache.has(id));
  if(stillMissing.length){
   const query=new URLSearchParams();
   stillMissing.slice(0,100).forEach(id=>query.append('id',id));
   canonicalChannelProfilesBatchInFlight=api('/v1/channels/profiles?'+query.toString())
    .then(data=>{
     for(const raw of Array.isArray(data?.profiles)?data.profiles:[]){
      const profile=normalizeCanonicalChannelProfile(raw);
      if(hasCanonicalProfilePresentation(profile))canonicalChannelProfileCache.set(profile.channel_id,profile);
     }
    })
    .catch(()=>{})
    .finally(()=>{canonicalChannelProfilesBatchInFlight=null});
   await canonicalChannelProfilesBatchInFlight;
  }
 }
 const out=new Map();
 for(const id of ids){
  const profile=canonicalChannelProfileCache.get(id);
  if(profile)out.set(id,profile);
 }
 return out;
}
async function historyDisplayMetadataByChannel(items,catalogRows){
 const fallback=homeDisplayMetadataByChannel(catalogRows);
 const ids=[...new Set((Array.isArray(items)?items:[]).map(item=>String(item?.channel_id||'')).filter(id=>/^UC[A-Za-z0-9_-]{22}$/.test(id)))];
 const canonical=await loadCanonicalChannelProfiles(ids);
 const byChannel=new Map();
 for(const id of ids){
  if(canonical.has(id))byChannel.set(id,canonical.get(id));
  else if(fallback.has(id))byChannel.set(id,fallback.get(id));
 }
 return byChannel;
}
function historyDisplayRow(item,byChannel){
 const channelId=String(item?.channel_id||'');
 const profile=byChannel?.get(channelId);
 if(!profile)return item;
 return {
  ...item,
  channel_name:profile.channel_name||profile.channel_title||item.channel_name||'',
  channel_title:profile.channel_title||profile.channel_name||item.channel_title||'',
  avatar_url:profile.avatar_url||item.avatar_url||'',
  member_accent:profile.member_accent||item.member_accent||'',
  member_accent_dual:Array.isArray(profile.member_accent_dual)&&profile.member_accent_dual.length?profile.member_accent_dual:item.member_accent_dual,
  support_mode:profile.support_mode||item.support_mode||'',
  support_color_source:profile.support_color_source||item.support_color_source||null,
  group:profile.group||profile.channel_group||item.group||item.channel_group||'other'
 };
}

let homeCollabEvents=[],homeCollabByVideo=new Map();
function collabEventStreams(event){
 const rows=Array.isArray(event?.streams)?event.streams.filter(x=>x&&/^[A-Za-z0-9_-]{11}$/.test(String(x.video_id||''))):[];
 if(rows.length<3)return rows;
 const counts=new Map();
 const tagsPerRow=rows.map(row=>{
  const tags=new Set((String(row?.title||'').match(/[#＃][^\s#＃【】「」『』\[\]()（）<>≪≫、。!！?？/／]+/gu)||[]).map(t=>t.replace(/^＃/,'#').toUpperCase()));
  tags.forEach(t=>counts.set(t,(counts.get(t)||0)+1));
  return tags;
 });
 let dominant='',dominantCount=0;
 for(const [tag,count] of counts.entries()){
  if(count>dominantCount){dominant=tag;dominantCount=count}
 }
 if(dominant&&dominantCount>=3&&dominantCount*2>=rows.length&&dominantCount<rows.length){
  return rows.filter((_,i)=>tagsPerRow[i].has(dominant));
 }
 return rows;
}
function collabEventMap(data,historyDay=''){
 const events=data?.schema_version==='public-experience-v1'&&data?.kind==='collab'&&Array.isArray(data.events)?data.events:[];
 const map=new Map();
 for(const raw of events){
  const event=historyDay?{...raw,_history_day:historyDay}:raw;
  if(collabEventStreams(event).length<2)continue;
  for(const stream of collabEventStreams(event))map.set(stream.video_id,event);
 }
 return map;
}
function setHomeCollabEvents(data){
 const events=data?.schema_version==='public-experience-v1'&&data?.kind==='collab'&&Array.isArray(data.events)?data.events:[];
 homeCollabEvents=events.filter(event=>collabEventStreams(event).length>1);
 homeCollabByVideo=collabEventMap(data);
}
function collabDetailUrl(event){
 const eventId=String(event?.event_id||'');if(!eventId||!config.apiBase)return '';
 return config.apiBase.replace(/\/$/,'')+'/v1/collab/events/'+encodeURIComponent(eventId);
}
function verifiedTimelineStartsForEvent(event){
 if(event?.sync?.available!==true)return {};
 const starts={};
 for(const stream of collabEventStreams(event)){
  const seconds=Date.parse(String(stream.actual_start||''))/1000;
  if(Number.isFinite(seconds))starts[stream.video_id]=seconds;
 }
 return starts;
}
function stashViewerStreamMeta(rows){
 if(!Array.isArray(rows)||!rows.length)return;
 try{
  const prev=JSON.parse(sessionStorage.getItem('holoviewer-stream-meta')||'{}');
  const next=prev&&typeof prev==='object'?{...prev}:{};
  for(const row of rows){
   const id=String(row?.video_id||'');
   if(!/^[A-Za-z0-9_-]{11}$/.test(id))continue;
   const entry={
    video_id:id,
    channel_id:String(row.channel_id||''),
    channel_name:String(row.channel_name||row.channel_title||''),
    channel_title:String(row.channel_title||row.channel_name||''),
    avatar_url:String(row.avatar_url||''),
    member_accent:String(row.member_accent||''),
    member_accent_dual:Array.isArray(row.member_accent_dual)?row.member_accent_dual:[],
    support_mode:String(row.support_mode||'')
   };
   if(entry.channel_name||entry.avatar_url||entry.channel_id)next[id]=entry;
  }
  const keys=Object.keys(next);
  if(keys.length>120){
   for(const oldKey of keys.slice(0,keys.length-120))delete next[oldKey];
  }
  sessionStorage.setItem('holoviewer-stream-meta',JSON.stringify(next));
 }catch{}
}
function openStandaloneCollab(event){
 const roster=collabEventStreams(event);
 if(roster.length<2)return;
 stashViewerStreamMeta(roster);
 const isLive=roster.some(x=>['live','upcoming','waiting'].includes(String(x.lifecycle_state||'').toLowerCase()));
 const initial=isLive
  ?roster.filter(x=>String(x.lifecycle_state||'').toLowerCase()==='live')
  :roster;
 const fallback=isLive&&initial.length===0
  ?roster.filter(x=>['upcoming','waiting'].includes(String(x.lifecycle_state||'').toLowerCase()))
  :initial;
 const ids=(fallback.length?fallback:roster).map(x=>x.video_id);
 const q=new URLSearchParams();
 if(ids.length>1)q.set('streams',ids.join(','));
 else if(ids.length===1)q.set('stream',ids[0]);
 q.set('ptt',isLive?'live':'video');
 q.set('collab_event',String(event.event_id||''));
 q.set('collab_kind',isLive?'live':'vod');
 if(!isLive){
  if(event?.sync?.available===true)q.set('collab_sync','verified');
  const compact=roster.map(row=>encodeCompactArchiveWindow(trustedArchiveWindow(row))).filter(Boolean);
  if(compact.length)q.set('w',compact.join(','));
 }
 const collabDay=String(event._history_day||event.day||'');
 if(/^\d{4}-\d{2}-\d{2}$/.test(collabDay))q.set('collab_day',collabDay);
 location.href='/viewer/?'+q.toString().replace(/%2C/gi,',');
}
function openCollabEvent(event){openStandaloneCollab(event)}
function collabEntry(event){
 const streams=collabEventStreams(event);
 if(streams.length<2)return null;
 const entry=node('span',undefined,'stream-collab-entry');
 entry.dataset.collabEventId=String(event.event_id||'');
 entry.setAttribute('role','button');
 entry.tabIndex=0;
 entry.title='開啟多人連動';
 entry.append(node('span','👥','collab-glyph'),node('span','多人','collab-entry-label'));
 entry.querySelector('.collab-glyph').setAttribute('aria-hidden','true');
 entry.onclick=e=>{e.preventDefault();e.stopPropagation();openStandaloneCollab(event)};
 entry.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();openStandaloneCollab(event)}};
 return entry;
}
function homeLifecycleBucket(item){
 const lifecycle=String(item?.lifecycle_state||'unknown').toLowerCase();
 if(lifecycle==='live')return item?.stale===true?'unknown':'live';
 if(lifecycle==='unknown')return 'unknown';
 if(lifecycle==='upcoming'||lifecycle==='waiting')return 'upcoming';
 if(lifecycle==='ended')return 'ended';
 return 'unknown';
}
const HOME_TAIPEI_DAY_FORMATTER=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
function homeTaipeiDayForTimestamp(raw){
 const ms=Date.parse(String(raw||'').trim());
 if(!Number.isFinite(ms))return '';
 const parts=HOME_TAIPEI_DAY_FORMATTER.formatToParts(new Date(ms));
 const value=Object.fromEntries(parts.filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
 return value.year+'-'+value.month+'-'+value.day;
}
function homeEndedInTodayScope(item,today=taipeiDay()){
 const todayStart=Date.parse(today+'T00:00:00+08:00');
 if(!Number.isFinite(todayStart))return false;
 const nowMs=Date.now();
 const inEarlyMorningBuffer=nowMs>=todayStart&&nowMs<todayStart+6*60*60*1000;
 const carryStart=inEarlyMorningBuffer?todayStart-6*60*60*1000:todayStart;
 const todayEnd=todayStart+24*60*60*1000;
 const endMs=Date.parse(String(item?.actual_end||item?.end_at||'').trim());
 if(Number.isFinite(endMs))return endMs>=carryStart&&endMs<todayEnd;
 const startMs=Date.parse(String(item?.actual_start||item?.start_at||item?.scheduled_start||'').trim());
 return Number.isFinite(startMs)&&startMs>=carryStart&&startMs<todayEnd;
}
function homeTodayLifecycleBucket(item,today=taipeiDay()){
 const bucket=homeLifecycleBucket(item);
 if(bucket!=='ended')return bucket;
 return homeEndedInTodayScope(item,today)?'ended':'unknown';
}
function homeCard(item,container,{collabMap=homeCollabByVideo,history=false}={}){
 if(!item||! /^[A-Za-z0-9_-]{11}$/.test(item.video_id||''))return;
 if(history&&String(item.lifecycle_state||item.state||'').toLowerCase()!=='ended')return;
 const id=item.video_id;const lifecycle=String(item.lifecycle_state||'unknown').toLowerCase();
 const lifecycleBucket=homeLifecycleBucket(item);
 const group=String(item.group||item.channel_group||'other').toLowerCase();
 const archiveWindow=history?trustedArchiveWindow(item):null;
 if(history&&archiveWindow)historyVodWindows.set(id,{...archiveWindow,scheduledStart:archiveScheduledStart(item,archiveWindow)});
 const href=standaloneViewerUrl([id],{vodWindows:history?historyVodWindows:null,pttMode:history?'video':''});
 const card=node('a',undefined,'client-card stream-card');card.href=href;card.dataset.group=group;card.dataset.channelId=String(item.channel_id||'');card.id='stream-'+id;
 applyHomeSupportStyle(card,item);
 const chId=String(item.channel_id||'');
 const isFavChannel=Boolean(chId&&window.HoloUser?.isFavoriteChannel?.(chId));
 if(isFavChannel)card.classList.add('hv-fav-card-highlight');
 const states={live:['LIVE','live'],waiting:['等待中','upcoming'],upcoming:['即將開始','upcoming'],ended:['已結束','ended'],unknown:['狀態待更新','']};
 const status=lifecycleBucket==='unknown'?states.unknown:(states[lifecycle]||states.unknown);
 if(lifecycleBucket!=='unknown'){card.dataset.multiviewId=id;card.setAttribute('aria-selected','false')}
 const thumb=node('div',undefined,'card-thumb');const img=node('img');img.src='https://i.ytimg.com/vi/'+id+'/hq720.jpg';img.alt='';img.loading='lazy';img.decoding='async';const fallbackThumb=()=>{if(img.dataset.thumbFallback==='1')return;img.dataset.thumbFallback='1';img.src='https://i.ytimg.com/vi/'+id+'/mqdefault.jpg'};img.addEventListener('error',fallbackThumb);img.addEventListener('load',()=>{if(img.naturalWidth>0&&img.naturalWidth<=120)fallbackThumb()});thumb.append(img);
 const youTube=node('span','YouTube ↗','youtube-source-link');youTube.role='link';youTube.tabIndex=0;youTube.dataset.youtubeHref='https://www.youtube.com/watch?v='+id;thumb.append(youTube);
 const bookmark=node('button',undefined,'card-bookmark-btn');bookmark.type='button';bookmark.dataset.bookmarkVideoId=id;bookmark.dataset.bookmarkIconOnly='1';
 const isSavedVid=Boolean(window.HoloUser?.isFavoriteVideo?.(id));
 bookmark.classList.toggle('is-saved',isSavedVid);bookmark.setAttribute('aria-pressed',String(isSavedVid));
 const bmLabel=isSavedVid?'已收藏（點擊取消收藏）':(window.HoloUser?.getState?.().authenticated?'收藏影片':'登入後可收藏影片');
 bookmark.title=bmLabel;bookmark.setAttribute('aria-label',bmLabel);
 if(window.HoloUser?.makeBookmarkSvg)bookmark.append(window.HoloUser.makeBookmarkSvg(isSavedVid));
 bookmark.addEventListener('click',event=>{
  event.preventDefault();event.stopPropagation();
  const chTitle=String(item.channel_title||item.channel_name||'');
  window.HoloUser?.toggleFavoriteVideo?.(id,{video_title:String(item.title||''),channel_id:chId,channel_name:chTitle});
 });
 bookmark.addEventListener('dblclick',event=>{event.preventDefault();event.stopPropagation()});
 thumb.append(bookmark);
 const overlay=node('div',undefined,'thumb-overlay');
 if(!history)overlay.append(node('span',status[0],'thumb-badge '+status[1]));
 if(history&&historySubtitleAvailabilityIds.has(id))overlay.append(node('span','中文字幕','thumb-badge subtitle-ready'));
 const time=homeStartLabel(item,{includeYear:history});const duration=history?historyDurationLabel(item):'';overlay.append(node('span',time+(duration?' · '+duration:''),'thumb-time'));thumb.append(overlay);
 if(!history&&lifecycleBucket==='live'){
  thumb.dataset.hoverPreviewVideoId=id;
  thumb.addEventListener('mouseenter',()=>scheduleHomeHoverPreview(thumb,id));
  thumb.addEventListener('mouseleave',()=>stopHomeHoverPreview(thumb));
 }
 card.append(thumb);
 const meta=node('div',undefined,'yt-meta');const ring=node('span',undefined,'channel-avatar-ring');const name=String(item.channel_title||item.channel_name||'頻道資訊待補');
 ring.append(homeAvatarChild(item,name));meta.append(ring);
 const copy=node('div',undefined,'yt-copy');copy.append(node('h3',String(item.title||id),'stream-title'));
 const chNameEl=node('div',name,'channel-name');
 if(isFavChannel)chNameEl.append(node('span','關注','hv-fav-badge'));
 copy.append(chNameEl);
 const viewers=Number(item.concurrent_viewers);if(lifecycleBucket==='live'&&Number.isInteger(viewers)&&viewers>0)copy.append(node('div',new Intl.NumberFormat('zh-TW').format(viewers)+' 人正在觀看','live-viewers'));meta.append(copy);card.append(meta);
 const collab=collabMap.get(id);const collabButton=collabEntry(collab);if(collabButton)card.append(collabButton);
 function toggleCardSelection(){
  if(selectedHomeVideos.has(id))selectedHomeVideos.delete(id);else selectedHomeVideos.add(id);
  homeSelection();
 }
 card.addEventListener('click',event=>{
  if(event.target.closest('.stream-collab-entry,.card-bookmark-btn'))return;
  const source=event.target.closest('[data-youtube-href]');
  if(source){event.preventDefault();event.stopPropagation();window.open(source.dataset.youtubeHref,'_blank','noopener,noreferrer');return}
  event.preventDefault();if(!card.dataset.multiviewId){openStandaloneViewer([id]);return}
  const mobileInput=window.matchMedia('(max-width:760px)').matches;
  if(mobileInput){toggleCardSelection();return}
  // First desktop click selects immediately. The second click of a double-click
  // reverts that transient selection before dblclick opens the viewer.
  toggleCardSelection();
 });
 card.addEventListener('dblclick',event=>{
  if(window.matchMedia('(max-width:760px)').matches)return;
  if(event.target.closest('.stream-collab-entry,[data-youtube-href],.card-bookmark-btn'))return;
  event.preventDefault();
  toggleCardSelection();
  location.href=href;
 });
 card.addEventListener('keydown',event=>{if((event.key==='Enter'||event.key===' ')&&event.target.matches('[data-youtube-href]')){event.preventDefault();event.stopPropagation();window.open(event.target.dataset.youtubeHref,'_blank','noopener,noreferrer')}});
 if(!history&&isFavChannel)container.prepend(card);else container.append(card);
}
function homeRail(items){const box=$('live-channel-list');box.replaceChildren();const seen=new Set();
 items.forEach(item=>{const id=item.video_id;if(!/^[A-Za-z0-9_-]{11}$/.test(id||''))return;const key=item.channel_id||item.channel_name||item.channel_title||id;if(seen.has(key))return;seen.add(key);
 const link=node('a',undefined,'live-channel-rail-item');link.href='#stream-'+id;link.dataset.liveVideoId=id;link.dataset.channelId=String(item.channel_id||'');link.dataset.group=String(item.group||item.channel_group||'other').toLowerCase();
 const avatar=node('span',undefined,'live-channel-avatar');const name=String(item.channel_title||item.channel_name||'頻道資訊待補');
 applyHomeSupportStyle(link,item);
 const avatarNode=homeAvatarChild(item,name);if(!avatarNode.matches('img'))avatarNode.className='';avatar.append(avatarNode);avatar.append(node('i'));link.append(avatar);link.append(node('strong',name));
 link.onclick=event=>{event.preventDefault();if($('custom-session').classList.contains('active')){selectWatchRailVideo(id,name);return}const card=$('stream-'+id);card?.scrollIntoView({block:'center',behavior:'smooth'})};box.append(link)});
 $('live-channel-rail').hidden=!box.children.length;
 applyHomeFilter();refreshWatchRail();
}

/* Accepted 4174 high-signal carousel selection rules from pinned client_home.py. */
const HOME_HIGHLIGHT_RULES=[
 [120,'三期生告知',['3期生','三期生']],
 [105,'重大告知',['重大告知','重要告知','IMPORTANT ANNOUNCEMENT','BIG ANNOUNCEMENT']],
 [100,'初配信',['DEBUT','RE-DEBUT','初配信','デビュー']],
 [95,'周年',['ANNIVERSARY','周年','記念配信']],
 [92,'新衣裝',['NEW OUTFIT','OUTFIT REVEAL','新衣装','新衣裝','衣装お披露目','新衣装お披露目']],
 [90,'生日',['誕生日','BIRTHDAY','生日']],
 [85,'3D LIVE',['3D LIVE','3DLIVE','3Dライブ']],
 [75,'大型聯動',['大型コラボ','大型聯動','COLLAB','コラボ']],
 [65,'歌回',['歌枠','歌回','KARAOKE','SINGING STREAM','SINGING']],
 [60,'新造型',['NEW HAIRSTYLE','髪型お披露目','NEW MODEL','MODEL REVEAL','LIVE2D']]
];
function homeHighlightMatch(item){
 const title=String(item.title||'')+' '+String(item.source_label||'');
 const upper=title.toUpperCase();let bestScore=0,bestLabel='';
 for(const [score,label,keys] of HOME_HIGHLIGHT_RULES){
  let found=keys.some(x=>upper.includes(x.toUpperCase()));
  if(label==='三期生告知')found=found&&['告知','重大','終了','結束','ANNOUNCEMENT'].some(x=>upper.includes(x));
  if(found&&score>bestScore){bestScore=score;bestLabel=label}
 }
 if(bestScore&&homeLifecycleBucket(item)==='live')bestScore+=5;
 return {score:bestScore,label:bestLabel};
}
function chooseHomeHighlights(rows){
 const seen=new Set();const candidates=[];
 for(const row of rows){
  const id=String(row?.video_id||'');
  if(!/^[A-Za-z0-9_-]{11}$/.test(id)||seen.has(id))continue;
  seen.add(id);
  const bucket=homeLifecycleBucket(row);
  if(bucket!=='live'&&bucket!=='upcoming')continue;
  const match=homeHighlightMatch(row);
  if(match.score)candidates.push({row,label:match.label,score:match.score});
 }
 candidates.sort((a,b)=>b.score-a.score||String(a.row.video_id).localeCompare(String(b.row.video_id)));
 // Public does not currently expose verified collab-candidate IDs; dedupe by
 // video ID only, never invent shared event identity from titles or dates.
 return candidates.slice(0,6);
}
function renderHomeHighlights(rows,filter=homeFilter()){
 const visibleRows=(filter==='all'?rows:rows.filter(row=>String(row?.group||row?.channel_group||'other').toLowerCase()===filter));
 const picks=chooseHomeHighlights(visibleRows);
 const highlights=$('home-highlights'),announcement=$('home-announcements');
 highlights.replaceChildren();announcement.replaceChildren();
 const announce=picks.filter(x=>['生日','重大告知','三期生告知'].includes(x.label));
 if(announce.length){
  const aside=node('aside',undefined,'home-announcements');aside.setAttribute('aria-label','生日及重要直播消息');
  aside.append(node('span','📣 最新提醒','announcement-heading'));
  const messages=node('div',undefined,'announcement-messages');
  messages.dataset.announcementCount=String(announce.length);
  const track=node('div',undefined,'announcement-track');
  announce.forEach((pick,i)=>{
   const message=node('span',undefined,'announcement-entry');message.dataset.announcementIndex=String(i);message.hidden=i!==0;
   const link=node('a');link.href=standaloneViewerUrl([pick.row.video_id],{pttMode:'video'});
   link.append(node('strong',pick.label),document.createTextNode(' · '+String(pick.row.channel_title||pick.row.channel_name||'Hololive')+'：'+String(pick.row.title||'')));
   link.onclick=e=>{e.preventDefault();openStandaloneViewer([pick.row.video_id],{pttMode:'video'})};
   message.append(link);track.append(message);
  });
  messages.append(track);aside.append(messages);announcement.append(aside);
 }
 if(!picks.length)return;
 const section=node('section',undefined,'section highlight-section');
 const heading=node('div',undefined,'section-head');const title=node('div');title.append(node('h2','近期焦點'));heading.append(title);section.append(heading);
 const carousel=node('div',undefined,'highlight-carousel');carousel.setAttribute('aria-label','近期焦點輪播');carousel.dataset.activeSlide='0';
 picks.forEach((pick,i)=>{
  const row=pick.row,id=row.video_id;const state=String(row.lifecycle_state||row.state||'').toLowerCase();
  const slide=node('div',undefined,'highlight-slide');slide.dataset.slide=String(i);slide.hidden=i!==0;
  const card=node('a',undefined,'home-highlight');card.href=standaloneViewerUrl([id],{pttMode:'video'});
  card.onclick=e=>{if(e.target.closest('[data-youtube-href]'))return;e.preventDefault();openStandaloneViewer([id],{pttMode:'video'})};
  const thumb=node('div',undefined,'highlight-thumb');const img=node('img');img.src='https://i.ytimg.com/vi/'+id+'/hqdefault.jpg';img.alt='';img.loading='lazy';thumb.append(img);
  const source=node('span','YouTube ↗','youtube-source-link');source.dataset.youtubeHref='https://www.youtube.com/watch?v='+id;source.setAttribute('role','link');source.tabIndex=0;
  source.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();window.open(source.dataset.youtubeHref,'_blank','noopener,noreferrer')});
  source.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();window.open(source.dataset.youtubeHref,'_blank','noopener,noreferrer')}});
  thumb.append(source);card.append(thumb);
  const copy=node('div',undefined,'highlight-copy');const badges=node('div',undefined,'highlight-badges');
  badges.append(node('span',pick.label,'highlight-type'));
  badges.append(node('span',state==='live'?'LIVE':state==='ended'?'已結束':'即將開始','highlight-state'+(state==='live'?' is-live':'')));
  copy.append(badges);copy.append(node('h3',String(row.title||id)));
  copy.append(node('p',String(row.channel_title||row.channel_name||'頻道資訊待補')+' · '+String(row.start_label||''),'highlight-channel'));
  copy.append(node('span','前往觀看 →','highlight-cta'));card.append(copy);slide.append(card);carousel.append(slide);
 });
 if(picks.length>1){
  const controls=node('div',undefined,'highlight-controls');
  const prev=node('button','‹','highlight-prev');prev.type='button';prev.setAttribute('aria-label','上一則重點');
  const dots=node('div',undefined,'highlight-dots');
  const next=node('button','›','highlight-next');next.type='button';next.setAttribute('aria-label','下一則重點');
  const show=index=>{
   const n=(index+picks.length)%picks.length;carousel.dataset.activeSlide=String(n);
   carousel.querySelectorAll('.highlight-slide').forEach((el,i)=>el.hidden=i!==n);
   carousel.querySelectorAll('.highlight-dot').forEach((el,i)=>el.classList.toggle('active',i===n));
  };
  picks.forEach((_,i)=>{const dot=node('button',undefined,'highlight-dot'+(i===0?' active':''));dot.type='button';dot.dataset.slideTo=String(i);dot.setAttribute('aria-label','顯示第 '+(i+1)+' 則重點');dot.onclick=()=>show(i);dots.append(dot)});
  prev.onclick=()=>show(Number(carousel.dataset.activeSlide||0)-1);
  next.onclick=()=>show(Number(carousel.dataset.activeSlide||0)+1);
  controls.append(prev,dots,next);carousel.append(controls);
 }
 section.append(carousel);highlights.append(section);
}

const HOME_CATALOG_CACHE_KEY='holoviewer-home-catalog-v1';
const HOME_CATALOG_FRESH_TTL_MS=120_000;
let homeLoadInFlight=false;
let homeCatalogRows=[];
let homeCatalogPromise=null;
function readHomeCatalogEntry(){
 try{
  const raw=localStorage.getItem(HOME_CATALOG_CACHE_KEY)||sessionStorage.getItem(HOME_CATALOG_CACHE_KEY);
  const cached=JSON.parse(raw||'null');
  if(!cached||cached.day!==taipeiDay()||!Array.isArray(cached.rows))return null;
  return cached;
 }catch{return null}
}
function readHomeCatalogCache(){
 const cached=readHomeCatalogEntry();
 return cached?cached.rows:[];
}
function writeHomeCatalogCache(rows){
 const payload=JSON.stringify({day:taipeiDay(),savedAt:Date.now(),rows});
 try{localStorage.setItem(HOME_CATALOG_CACHE_KEY,payload)}catch{}
 try{sessionStorage.setItem(HOME_CATALOG_CACHE_KEY,payload)}catch{}
}
function acceptHomeCatalogRows(rows){
 if(!Array.isArray(rows))throw Error('資料格式錯誤');
 homeCatalogRows=rows;
 customCatalogCache=rows;
 writeHomeCatalogCache(rows);
 return rows;
}
function requestHomeCatalogRows({force=false}={}){
 if(!force){
  const cached=readHomeCatalogEntry();
  if(cached&&cached.rows.length&&Number.isFinite(cached.savedAt)&&(Date.now()-cached.savedAt)<HOME_CATALOG_FRESH_TTL_MS){
   homeCatalogRows=cached.rows;
   customCatalogCache=cached.rows;
   return loadStaticChannelProfiles().then(()=>cached.rows);
  }
 }
 if(homeCatalogPromise)return homeCatalogPromise;
 homeCatalogPromise=Promise.all([api('/v1/catalog/today'),loadStaticChannelProfiles()])
  .then(([data])=>acceptHomeCatalogRows(data.streams||data.items))
  .finally(()=>{homeCatalogPromise=null});
 return homeCatalogPromise;
}
async function ensureLiveRail(){
 const cached=homeCatalogRows.length?homeCatalogRows:readHomeCatalogCache();
 if(cached.length){
  homeCatalogRows=cached;
  customCatalogCache=cached;
  homeRail(homeBuckets(cached).live);
 }
 if(!config.apiBase)return;
 try{
  const rows=await requestHomeCatalogRows();
  homeRail(homeBuckets(rows).live);
 }catch{}
}
window.hvEnsureLiveRail=ensureLiveRail;
function renderHomeRows(rows){
 homeCatalogRows=rows;
 customCatalogCache=rows;
 window.hvCustomCatalog?.(rows);
 const buckets=homeBuckets(rows);
 for(const key of Object.keys(buckets)){
  const el=$('home-'+key);
  el.replaceChildren();
  if(key==='unknown'){
   $('home-unknown-section').hidden=true;
   continue;
  }
  buckets[key].forEach(item=>homeCard(item,el));
  $('home-'+key+'-section').hidden=!el.children.length;
 }
 const allowed=new Set(rows.map(item=>item.video_id));
 for(const id of selectedHomeVideos){if(!allowed.has(id))selectedHomeVideos.delete(id)}
 homeSelection();
 homeRail(buckets.live);
 applyHomeFilter();
 $('home-empty').textContent=rows.length?'':'目前沒有今天的直播資料。';
 document.documentElement.classList.add('home-hydrated');
 if($('timeHub')?.open)renderTimeHub();
}
function homeTimestamp(item,fields){
 for(const field of fields){
  const raw=String(item?.[field]||'').trim();
  if(!raw)continue;
  const ms=Date.parse(raw);
  if(Number.isFinite(ms))return ms;
 }
 return null;
}
function homeStartTimestamp(item){return homeTimestamp(item,['actual_start','scheduled_start','start_at'])}
function homeEndTimestamp(item){return homeTimestamp(item,['actual_end','end_at'])}
function homeStableId(item){return String(item?.video_id||'')}
function homeBuckets(rows){
 const buckets={live:[],upcoming:[],unknown:[],ended:[]};
 rows.forEach(item=>{
  buckets[homeTodayLifecycleBucket(item)].push(item);
 });
 const chronological=(a,b)=>{
  const at=homeStartTimestamp(a),bt=homeStartTimestamp(b);
  if(at===null&&bt!==null)return 1;
  if(at!==null&&bt===null)return -1;
  if(at!==null&&bt!==null&&at!==bt)return at-bt;
  return homeStableId(a).localeCompare(homeStableId(b));
 };
 buckets.live.sort(chronological);
 buckets.upcoming.sort(chronological);
 buckets.unknown.sort(chronological);
 buckets.ended.sort((a,b)=>{
  const ae=homeEndTimestamp(a),be=homeEndTimestamp(b);
  const aVerified=ae!==null,bVerified=be!==null;
  if(aVerified!==bVerified)return aVerified?-1:1;
  const av=aVerified?ae:homeStartTimestamp(a);
  const bv=bVerified?be:homeStartTimestamp(b);
  if(av===null&&bv!==null)return 1;
  if(av!==null&&bv===null)return -1;
  if(av!==null&&bv!==null&&av!==bv)return bv-av;
  return homeStableId(b).localeCompare(homeStableId(a));
 });
 return buckets;
}
async function loadHomeCollab(){
 try{
  const [collabData]=await Promise.all([api('/v1/collab/live'),loadStaticChannelProfiles()]);
  setHomeCollabEvents(collabData);
  if(homeCatalogRows.length)renderHomeRows(homeCatalogRows);
 }catch{}
}
async function loadHome(){
 stopHomeHoverPreview();
 if(homeLoadInFlight)return;
 const cachedRows=homeCatalogRows.length?[]:readHomeCatalogCache();
 if(cachedRows.length)renderHomeRows(cachedRows);
 if(!config.apiBase){
  document.documentElement.classList.add('home-hydrated');
  $('home-empty').textContent='正式直播資料 API 尚未接通。';
  return;
 }
 homeLoadInFlight=true;
 if(!cachedRows.length)$('home-empty').textContent='';
 try{
  const rows=await requestHomeCatalogRows();
  renderHomeRows(rows);
  $('connection').textContent='API 已連線';
  loadHomeCollab();
 }catch(e){
  document.documentElement.classList.add('home-hydrated');
  if(!homeCatalogRows.length)$('home-empty').textContent='無法讀取正式直播資料：'+e.message;
 }
 finally{homeLoadInFlight=false}
}
$('page-title').onclick=()=>{
 const routeName=$('page-title').dataset.topbarRoute||'';
 if(routeName==='home'){openTimeHub();return}
 if(routeName==='history'){openHistoryHub();return}
};
$('timeHubClose').onclick=()=>$('timeHub').close();
$('timeHubToday').onclick=()=>{timeHubMonth=taipeiDay().slice(0,7);timeHubSelected=taipeiDay();renderTimeHub()};
$('timeHubPrev').onclick=()=>{timeHubMonth=timeHubMonthShift(timeHubMonth,-1);timeHubSelected='';renderTimeHub()};
$('timeHubNext').onclick=()=>{timeHubMonth=timeHubMonthShift(timeHubMonth,1);timeHubSelected='';renderTimeHub()};
$('timeHub').addEventListener('click',event=>{if(event.target===$('timeHub'))$('timeHub').close()});

function taipeiDay(){const p=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const o=Object.fromEntries(p.filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));return o.year+'-'+o.month+'-'+o.day}
function shiftDay(day,delta){const date=new Date(day+'T00:00:00Z');date.setUTCDate(date.getUTCDate()+delta);return date.toISOString().slice(0,10)}
function historyBounds(){const today=taipeiDay();return {latest:shiftDay(today,-1)}}
function historyDateValid(day){const b=historyBounds();return /^\d{4}-\d{2}-\d{2}$/.test(day)&&day<=b.latest}
function historyLink(label,day,page=1){const params=new URLSearchParams();params.set('date',day);if(page>1)params.set('page',String(page));const link=node('a',label,'subtle-action');link.href='/history?'+params.toString();link.onclick=e=>{e.preventDefault();historySubtitleDiscoveryEnabled=false;historySubtitleFilterEnabled=false;$('historyDate').value=day;state.offset=(page-1)*50;loadHistory()};return link}
const HISTORY_SUBTITLE_PARAM='subtitles';
const HISTORY_SUBTITLE_VALUE='zh-TW';
const HISTORY_SUBTITLE_DISCOVERY_PARAM='view';
const HISTORY_SUBTITLE_DISCOVERY_VALUE='subtitles';
let historySubtitleFilterEnabled=false;
let historySubtitleDiscoveryEnabled=false;
let historySubtitleAvailabilityIds=new Set();
let historySubtitleIndexState='idle';
const vodSubtitleMonthCache=new Map();
function vodSubtitleAvailabilityConfig(){const cfg=config.vodSubtitleAvailability;return cfg&&typeof cfg==='object'?cfg:{}}
function vodSubtitleAvailabilityBase(){
 const cfg=vodSubtitleAvailabilityConfig(),base=String(cfg.base||'').replace(/\/$/,'');
 if(base)return /^https:\/\//.test(base)?base:'';
 return /^(localhost|127\.0\.0\.1)$/.test(location.hostname)?'':'';
}
function vodSubtitleAvailabilityUrl(){
 const cfg=vodSubtitleAvailabilityConfig(),path=String(cfg.indexPath||'');
 if(!path.startsWith('/data/subtitles/'))return '';
 const base=vodSubtitleAvailabilityBase();
 if(base)return base+path;
 return /^(localhost|127\.0\.0\.1)$/.test(location.hostname)?path:'';
}
function vodSubtitleCatalogUrl(){
 const cfg=vodSubtitleAvailabilityConfig(),path=String(cfg.catalogPath||'/data/subtitles/catalog.json');
 if(!path.startsWith('/data/subtitles/'))return '';
 const base=vodSubtitleAvailabilityBase();
 if(base)return base+path;
 return /^(localhost|127\.0\.0\.1)$/.test(location.hostname)?path:'';
}
function vodSubtitleMonthUrl(month){
 if(!/^\d{4}-\d{2}$/.test(String(month)))return '';
 const base=vodSubtitleAvailabilityBase(),path='/data/subtitles/manifests/by-vod-month/'+month+'.json';
 if(base)return base+path;
 return /^(localhost|127\.0\.0\.1)$/.test(location.hostname)?path:'';
}
const VOD_SUBTITLE_CATALOG_TTL_MS=60000;
let vodSubtitleCatalogCache=null;
let vodSubtitleCatalogSavedAt=0;
let vodSubtitleCatalogPromise=null;
async function loadVodSubtitleCatalog(){
 const url=vodSubtitleCatalogUrl();
 if(!url)return null;
 const now=Date.now();
 if(vodSubtitleCatalogCache&&now-vodSubtitleCatalogSavedAt<VOD_SUBTITLE_CATALOG_TTL_MS)return vodSubtitleCatalogCache;
 if(vodSubtitleCatalogPromise)return vodSubtitleCatalogPromise;
 vodSubtitleCatalogPromise=fetch(url,{mode:url.startsWith('https://')?'cors':'same-origin',credentials:'omit',headers:{Accept:'application/json'},cache:'no-cache'})
  .then(response=>{if(!response.ok)throw Error('Subtitle catalog HTTP '+response.status);return response.json()})
  .then(data=>{
   if(data?.schema_version!==1||!Array.isArray(data.videos))throw Error('Subtitle catalog format');
   const items=uniqueSortedHistoryRows(data.videos);
   if(!items.length&&data.videos.length)throw Error('Subtitle catalog empty');
   const result={items,total:items.length,has_more:false,source:'vod-subtitle-catalog'};
   vodSubtitleCatalogCache=result;
   vodSubtitleCatalogSavedAt=Date.now();
   return result;
  })
  .catch(()=>null)
  .finally(()=>{vodSubtitleCatalogPromise=null});
 return vodSubtitleCatalogPromise;
}
async function loadVodSubtitleAvailabilityIndex(){
 const url=vodSubtitleAvailabilityUrl();
 if(!url)return {available:false,ids:new Set(),reason:'unconfigured'};
 try{
  const response=await fetch(url,{mode:url.startsWith('https://')?'cors':'same-origin',credentials:'omit',headers:{Accept:'application/json'},cache:'no-cache'});
  if(!response.ok)throw Error('Subtitle index HTTP '+response.status);
  const data=await response.json();
  if(data?.schema_version!==1||!Array.isArray(data.videos))throw Error('Subtitle index format');
  const ids=new Set(data.videos.map(row=>typeof row==='string'?row:String(row?.video_id||'')).filter(id=>/^[A-Za-z0-9_-]{11}$/.test(id)));
  return {available:true,ids,reason:''};
 }catch(error){return {available:false,ids:new Set(),reason:String(error?.message||error)}}
}
async function loadVodSubtitleMonthIds(month){
 if(vodSubtitleMonthCache.has(month))return vodSubtitleMonthCache.get(month);
 const url=vodSubtitleMonthUrl(month);
 if(!url){const empty=new Set();vodSubtitleMonthCache.set(month,empty);return empty}
 try{
  const response=await fetch(url,{mode:url.startsWith('https://')?'cors':'same-origin',credentials:'omit',headers:{Accept:'application/json'},cache:'no-cache'});
  if(response.status===404){const empty=new Set();vodSubtitleMonthCache.set(month,empty);return empty}
  if(!response.ok)throw Error('Subtitle month HTTP '+response.status);
  const data=await response.json();
  if(data?.schema_version!==1||data.month!==month||!Array.isArray(data.videos))throw Error('Subtitle month format');
  const ids=new Set(data.videos.map(row=>String(row?.video_id||'')).filter(id=>/^[A-Za-z0-9_-]{11}$/.test(id)));
  vodSubtitleMonthCache.set(month,ids);
  return ids;
 }catch(error){
  const fallback=new Set([...historySubtitleAvailabilityIds]);
  return fallback;
 }
}
function historySubtitleConstraintEnabled(){return historySubtitleDiscoveryEnabled||historySubtitleFilterEnabled}
function historySubtitleFilterRows(rows){return historySubtitleConstraintEnabled()?rows.filter(row=>historySubtitleAvailabilityIds.has(String(row?.video_id||''))):rows}
function renderHistorySubtitleControls(){
 const entry=$('historySubtitleDiscovery'),status=$('historySubtitleFilterStatus');if(!entry||!status)return;
 const configured=Boolean(vodSubtitleAvailabilityUrl());
 const active=historySubtitleConstraintEnabled();
 entry.hidden=!configured;
 entry.disabled=configured&&historySubtitleIndexState==='unavailable';
 entry.setAttribute('aria-pressed',String(active));
 entry.textContent=active?'✓ 中文字幕':'中文字幕';
 status.hidden=true;status.textContent='';
}
function historyStateUrl(day,query=''){
 const params=new URLSearchParams();params.set('date',day);if(query)params.set('q',query);
 if(historySubtitleDiscoveryEnabled)params.set(HISTORY_SUBTITLE_DISCOVERY_PARAM,HISTORY_SUBTITLE_DISCOVERY_VALUE);
 else if(historySubtitleFilterEnabled)params.set(HISTORY_SUBTITLE_PARAM,HISTORY_SUBTITLE_VALUE);
 return '/history?'+params.toString();
}
const YOUTUBE_HISTORY_MANIFEST_PATH='/youtube/v1/manifest.json';
const YOUTUBE_HISTORY_MANIFEST_TTL_MS=60000;
const youtubeHistoryMonthCache=new Map();
let youtubeHistoryManifestCache=null;
let youtubeHistoryManifestSavedAt=0;
let youtubeHistoryManifestPromise=null;
function youtubeStaticBase(){
 return String(config.youtubeStaticBase||'').replace(/\/$/,'');
}
function youtubeStaticUrl(path){
 const base=youtubeStaticBase();
 if(!base)throw new Error('YouTube 歷史 Static Assets 尚未設定');
 const logical=String(path||'').replace(/^\/+/, '');
 if(!logical.startsWith('youtube/v1/'))throw new Error('YouTube 歷史 path 不合法');
 return base+'/'+logical;
}
async function fetchYoutubeStaticJson(path,{manifest=false}={}){
 const response=await fetch(youtubeStaticUrl(path),{
  mode:'cors',credentials:'omit',headers:{Accept:'application/json'},
  cache:manifest?'no-cache':'default'
 });
 if(!response.ok)throw new Error('YouTube Static HTTP '+response.status);
 return response.json();
}
async function loadYoutubeHistoryManifest(){
 const now=Date.now();
 if(youtubeHistoryManifestCache&&now-youtubeHistoryManifestSavedAt<YOUTUBE_HISTORY_MANIFEST_TTL_MS)return youtubeHistoryManifestCache;
 if(youtubeHistoryManifestPromise)return youtubeHistoryManifestPromise;
 youtubeHistoryManifestPromise=fetchYoutubeStaticJson(YOUTUBE_HISTORY_MANIFEST_PATH,{manifest:true})
  .then(data=>{
   if(data?.schema_version!==1||!Array.isArray(data.months))throw new Error('YouTube 歷史 manifest 格式錯誤');
   youtubeHistoryManifestCache=data;
   youtubeHistoryManifestSavedAt=Date.now();
   return data;
  })
  .finally(()=>{youtubeHistoryManifestPromise=null});
 return youtubeHistoryManifestPromise;
}
function youtubeHistoryMonthState(manifest,month){
 const raw=manifest?.availability?.month_state?.[month];
 if(typeof raw==='string')return raw;
 if(raw&&typeof raw==='object')return String(raw.state||raw.status||'');
 return '';
}
function youtubeHistoryUnavailable(message){
 const error=new Error(message);error.code='HISTORY_STATIC_UNAVAILABLE';return error;
}
function youtubeHistoryMonthEntry(manifest,month){
 return (manifest?.months||[]).find(item=>{
  if(!item||typeof item.path!=='string')return false;
  const itemMonth=String(item.month||'');
  return itemMonth===month||item.path.endsWith('/'+month+'.json');
 })||null;
}
function historyPublishedMonths(manifest){
 return [...new Set((manifest?.availability?.published_months||[]).filter(month=>/^\d{4}-\d{2}$/.test(String(month))))].sort();
}
function applyHistoryAvailability(manifest,day){
 const input=$('historyDate'),published=historyPublishedMonths(manifest);
 if(published.length)input.min=published[0]+'-01';else input.removeAttribute('min');
 input.max=historyBounds().latest;
}
async function loadYoutubeHistoryMonth(day){
 const month=String(day||'').slice(0,7);
 if(!/^\d{4}-\d{2}$/.test(month))throw new Error('YouTube 歷史月份不合法');
 const manifest=await loadYoutubeHistoryManifest();
 const monthState=youtubeHistoryMonthState(manifest,month).toLowerCase();
 if(monthState&&monthState!=='published'&&monthState!=='available')throw youtubeHistoryUnavailable('YouTube 歷史月份尚未公開');
 const entry=youtubeHistoryMonthEntry(manifest,month);
 if(!entry)throw youtubeHistoryUnavailable('YouTube 歷史月份尚未公開');
 const cacheKey=String(entry.path||'');
 if(youtubeHistoryMonthCache.has(cacheKey))return youtubeHistoryMonthCache.get(cacheKey);
 const payload=await fetchYoutubeStaticJson(entry.path);
 if(payload?.schema_version!==1||!Array.isArray(payload.videos))throw new Error('YouTube 歷史月份格式錯誤');
 if(payload.month&&payload.month!==month)throw new Error('YouTube 歷史月份識別不一致');
 youtubeHistoryMonthCache.set(cacheKey,payload);
 return payload;
}
function youtubeHistoryVideoStart(row){
 return String(row?.actual_start||row?.scheduled_start||row?.start_at||row?.published_at||'');
}
const YOUTUBE_HISTORY_DAY_FORMATTER=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
function youtubeHistoryTaipeiDay(row){
 const raw=youtubeHistoryVideoStart(row);
 const ms=Date.parse(raw);
 if(!Number.isFinite(ms))return '';
 const parts=YOUTUBE_HISTORY_DAY_FORMATTER.formatToParts(new Date(ms));
 const p=Object.fromEntries(parts.filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
 return p.year+'-'+p.month+'-'+p.day;
}
function normalizeYoutubeHistoryVideo(row){
 if(!row||typeof row!=='object')return null;
 const videoId=String(row.video_id||'');
 if(!/^[A-Za-z0-9_-]{11}$/.test(videoId))return null;
 const liveArchive=row.is_live===true||Number(row.is_live)===1;
 const start=String(row.actual_start||'');
 const end=String(row.actual_end||'');
 const availability=String(row.availability||'unknown').toLowerCase();
 if(!liveArchive||!Number.isFinite(Date.parse(start))||!Number.isFinite(Date.parse(end))||Date.parse(end)<=Date.parse(start))return null;
 if(availability==='private'||availability==='unavailable')return null;
 return {
  ...row,
  video_id:videoId,
  channel_id:String(row.channel_id||''),
  channel_name:row.channel_name||row.channel_title||'',
  channel_title:row.channel_title||row.channel_name||'',
  title:String(row.title||videoId),
  actual_start:row.actual_start||row.start_at||'',
  scheduled_start:row.scheduled_start||'',
  actual_end:row.actual_end||row.end_at||'',
  lifecycle_state:'ended'
 };
}
function youtubeHistoryPayloadMonthsForDay(day){
 const selected=String(day||'').slice(0,7);
 if(!/^\d{4}-\d{2}$/.test(selected))return [];
 if(String(day||'').slice(8,10)!=='01')return [selected];
 const previous=shiftDay(day,-1).slice(0,7);
 return previous===selected?[selected]:[previous,selected];
}
async function youtubeHistoryPayloadsForTaipeiMonth(month){
 const payloads=[];
 for(const candidate of youtubeHistoryPayloadMonthsForDay(month+'-01')){
  try{payloads.push(await loadYoutubeHistoryMonth(candidate+'-01'))}
  catch(error){
   if(candidate!==month&&error?.code==='HISTORY_STATIC_UNAVAILABLE')continue;
   throw error;
  }
 }
 return payloads;
}
function uniqueSortedHistoryRows(rows){
 const seen=new Set();
 return rows.map(normalizeYoutubeHistoryVideo)
  .filter(row=>row&&!seen.has(row.video_id)&&seen.add(row.video_id))
  .sort((a,b)=>Date.parse(String(b.actual_start||b.scheduled_start||0))-Date.parse(String(a.actual_start||a.scheduled_start||0))||String(b.video_id).localeCompare(String(a.video_id)));
}
let historyHubMonth='';
let historyHubSelected='';
let historyHubGeneration=0;
let historyHubMemberQuery='';
function historyHubMonthAvailable(manifest,month){
 return historyPublishedMonths(manifest).includes(month);
}
function historyHubDayRows(rows,month){
 const byDay=new Map();
 for(const row of rows){
  const day=youtubeHistoryTaipeiDay(row);
  if(!day.startsWith(month+'-'))continue;
  if(!byDay.has(day))byDay.set(day,[]);
  byDay.get(day).push(row);
 }
 return byDay;
}
function historyHubImportantLabels(rows){
 const labels=[];
 for(const item of rows){
  const match=homeHighlightMatch({...item,lifecycle_state:'ended'});
  if(match.label&&!labels.includes(match.label))labels.push(match.label);
 }
 return labels.slice(0,2);
}
function historyHubAgendaRows(rows){
 return rows.slice().sort((a,b)=>
  Date.parse(String(a.actual_start||a.scheduled_start||0))-Date.parse(String(b.actual_start||b.scheduled_start||0))
  ||String(a.video_id||'').localeCompare(String(b.video_id||''))
 );
}
function historyHubMemberFilterState(rows,query,memberRegistry,contentRegistry){
 const raw=String(query||'').trim();
 if(!raw)return {rows,members:[],parsed:null};
 const parsed=parseHistorySearchQuery(raw,memberRegistry,contentRegistry);
 const matched=historySearchRows(rows,parsed).map(row=>row.item);
 return {rows:matched,members:parsed.members,parsed};
}
function historyHubFilteredDayAvatars(dayRows,members,displayByChannel){
 if(members.length<1||members.length>3)return [];
 const out=[];
 for(const member of members){
  const id=String(member?.channel_id||'');
  if(!id)continue;
  const ownRaw=dayRows.find(item=>String(item?.channel_id||'')===id);
  if(ownRaw){
   out.push({item:historyDisplayRow(ownRaw,displayByChannel),appearance:'own'});
   continue;
  }
  if(!dayRows.some(item=>historyMemberMatched(item,member)))continue;
  const profile=displayByChannel?.get(id)||canonicalChannelProfileCache.get(id);
  if(profile)out.push({item:profile,appearance:'guest'});
 }
 return out;
}
function historyHubGoDay(day){
 if(!historyDateValid(day))return;
 $('historyHub').close();
 $('historySearch').value='';
 state.offset=0;
 historyChannelSelection.clear();
 historyChannelFacetContext='';
 historySetDay(day);
}
function historyHubAgendaRow(item){
 const row=node('button',undefined,'history-hub-agenda-row');row.type='button';
 const name=String(item?.channel_name||item?.channel_title||'Hololive');
 const ring=node('span',undefined,'channel-avatar-ring');ring.append(homeAvatarChild(item,name));
 const copy=node('span',undefined,'history-hub-agenda-copy');
 const time=homeStartLabel(item,{includeYear:false});
 copy.append(node('strong',time+' · '+name),node('span',String(item?.title||item?.video_id||'')));
 row.append(ring,copy);
 row.onclick=()=>historyHubGoDay(historyHubSelected);
 return row;
}
async function renderHistoryHub(){
 const generation=++historyHubGeneration;
 const manifest=await loadYoutubeHistoryManifest();
 if(generation!==historyHubGeneration)return;
 const published=historyPublishedMonths(manifest);
 if(!published.length)throw new Error('沒有已發布的 History 月份');
 if(!historyHubMonthAvailable(manifest,historyHubMonth)){
  historyHubMonth=published[published.length-1];
  historyHubSelected=historyBounds().latest.startsWith(historyHubMonth)?historyBounds().latest:historyHubMonth+'-01';
 }
 $('historyHubMonth').textContent=timeHubMonthLabel(historyHubMonth);
 $('historyHubPrev').disabled=!published.some(month=>month<historyHubMonth);
 $('historyHubNext').disabled=!published.some(month=>month>historyHubMonth);
 const payloads=await youtubeHistoryPayloadsForTaipeiMonth(historyHubMonth);
 if(generation!==historyHubGeneration)return;
 const allRows=uniqueSortedHistoryRows(payloads.flatMap(payload=>payload.videos));
 const [aliasRegistry,contentAliasRegistry]=historyHubMemberQuery
  ?await Promise.all([loadHistoryMemberAliases(),loadHistoryContentAliases()])
  :[null,null];
 if(generation!==historyHubGeneration)return;
 const filtered=historyHubMemberFilterState(allRows,historyHubMemberQuery,aliasRegistry,contentAliasRegistry);
 const rows=filtered.rows,resolvedMembers=filtered.members;
 const byDay=historyHubDayRows(rows,historyHubMonth);
 const displayByChannel=await historyDisplayMetadataByChannel(rows,homeCatalogRows);
 const resolvedMemberProfiles=await loadCanonicalChannelProfiles(resolvedMembers.map(member=>member.channel_id));
 for(const [channelId,profile] of resolvedMemberProfiles)displayByChannel.set(channelId,profile);
 if(generation!==historyHubGeneration)return;
 const grid=$('historyHubGrid');grid.replaceChildren();
 const [year,month]=historyHubMonth.split('-').map(Number);
 const first=new Date(Date.UTC(year,month-1,1,12)),startDay=first.getUTCDay();
 const days=new Date(Date.UTC(year,month,0,12)).getUTCDate();
 for(let slot=0;slot<42;slot++){
  const number=slot-startDay+1;
  if(number<1||number>days){grid.append(node('span',undefined,'time-hub-day is-empty'));continue}
  const day=historyHubMonth+'-'+String(number).padStart(2,'0');
  const dayRows=(byDay.get(day)||[]).map(item=>historyDisplayRow(item,displayByChannel));
  const button=node('button',undefined,'time-hub-day history-hub-day');button.type='button';button.dataset.day=day;
  button.disabled=!historyDateValid(day);
  button.classList.toggle('is-selected',day===historyHubSelected);
  button.classList.toggle('is-today',day===taipeiDay());
  button.append(node('strong',String(number),'time-hub-day-number'));
  if(dayRows.length){
   button.append(node('small',dayRows.length+' 場','history-hub-count'));
   const filteredAvatars=historyHubFilteredDayAvatars(byDay.get(day)||[],resolvedMembers,displayByChannel);
   if(filteredAvatars.length){
    const avatars=node('span',undefined,'history-hub-filter-avatars');
    filteredAvatars.forEach(entry=>{
     const item=entry.item;
     const avatar=node('span',undefined,'history-hub-filter-avatar is-'+entry.appearance);
     const name=String(item?.channel_name||item?.channel_title||'Hololive');
     avatar.title=entry.appearance==='own'?name+' · 本人頻道直播':name+' · 出現在其他頻道直播';
     avatar.append(homeAvatarChild(item,name));
     avatars.append(avatar);
    });
    button.append(avatars);
   }
   const labels=historyHubImportantLabels(dayRows);
   if(labels.length){
    const markers=node('span',undefined,'history-hub-markers');
    labels.forEach(label=>markers.append(node('span',label,'history-hub-marker')));
    button.append(markers);
   }
  }
  button.onclick=()=>{historyHubSelected=day;renderHistoryHub().catch(()=>{})};
  button.ondblclick=event=>{event.preventDefault();historyHubGoDay(day)};
  grid.append(button);
 }
 const selectedRows=historyHubAgendaRows((byDay.get(historyHubSelected)||[]).map(item=>historyDisplayRow(item,displayByChannel)));
 const memberSuffix=historyHubMemberQuery?' · '+historyHubMemberQuery:'';
 $('historyHubSelectedLabel').textContent=historyHubSelected.replaceAll('-','/')+' · '+selectedRows.length+' 場直播'+memberSuffix;
 const agenda=$('historyHubAgenda');agenda.replaceChildren();
 if(selectedRows.length)selectedRows.forEach(item=>agenda.append(historyHubAgendaRow(item)));
 else agenda.append(node('p','這一天沒有歷史直播。','time-hub-empty'));
}
async function openHistoryHub(){
 if(!$('historyHub'))return;
 const selected=$('historyDate').value||historyBounds().latest;
 historyHubSelected=historyDateValid(selected)?selected:historyBounds().latest;
 historyHubMonth=historyHubSelected.slice(0,7);
 $('historyHub').showModal();
 try{await renderHistoryHub()}catch(error){
  $('historyHubAgenda').replaceChildren(node('p','歷史直播月曆暫時無法載入：'+error.message,'time-hub-empty'));
 }
}
function historyHubMoveMonth(delta){
 loadYoutubeHistoryManifest().then(manifest=>{
  const published=historyPublishedMonths(manifest);
  const index=published.indexOf(historyHubMonth);
  if(index<0)return;
  const next=published[index+delta];if(!next)return;
  historyHubMonth=next;
  const latest=historyBounds().latest;
  historyHubSelected=latest.startsWith(next)?latest:next+'-01';
  renderHistoryHub().catch(()=>{});
 });
}
$('historyHubClose').onclick=()=>$('historyHub').close();
$('historyHubLatest').onclick=()=>historyHubGoDay(historyBounds().latest);
$('historyHubPrev').onclick=()=>historyHubMoveMonth(-1);
$('historyHubNext').onclick=()=>historyHubMoveMonth(1);
$('historyHubSelectedAction').onclick=()=>historyHubGoDay(historyHubSelected);
$('historyHubMemberSearch').addEventListener('keydown',event=>{
 if(event.isComposing||event.keyCode===229)return;
 if(event.key!=='Enter')return;
 event.preventDefault();
 historyHubMemberQuery=String(event.target.value||'').trim();
 renderHistoryHub().catch(()=>{});
});
$('historyHubMemberSearch').addEventListener('input',event=>{
 if(String(event.target.value||'').trim())return;
 historyHubMemberQuery='';
 renderHistoryHub().catch(()=>{});
});
$('historyHub').addEventListener('click',event=>{if(event.target===$('historyHub'))$('historyHub').close()});
$('historyHubAgenda').addEventListener('wheel',event=>{
 const box=event.currentTarget;
 const atTop=box.scrollTop<=0&&event.deltaY<0;
 const atBottom=Math.ceil(box.scrollTop+box.clientHeight)>=box.scrollHeight&&event.deltaY>0;
 if(atTop||atBottom)event.preventDefault();
},{passive:false});

async function loadYoutubeHistoryDay(day,offset=0,limit=50){
 const payloads=await youtubeHistoryPayloadsForTaipeiMonth(String(day).slice(0,7));
 const rows=uniqueSortedHistoryRows(payloads.flatMap(payload=>payload.videos).filter(row=>youtubeHistoryTaipeiDay(row)===day));
 const page=rows.slice(offset,offset+limit);
 return {items:page,total:rows.length,has_more:offset+page.length<rows.length,source:'youtube-static'};
}
async function loadYoutubeHistorySearchMonth(day){
 const month=String(day||'').slice(0,7);
 const payloads=await youtubeHistoryPayloadsForTaipeiMonth(month);
 const rows=uniqueSortedHistoryRows(payloads.flatMap(payload=>payload.videos).filter(row=>youtubeHistoryTaipeiDay(row).slice(0,7)===month));
 return {items:rows,total:rows.length,has_more:false,source:'youtube-static',search_month:month};
}
const HISTORY_DISCOVERY_BATCH_SIZE=30;
let historyDiscoveryTarget=HISTORY_DISCOVERY_BATCH_SIZE;
let historyDiscoveryContext='';
function resetHistoryDiscoveryTarget(){historyDiscoveryTarget=HISTORY_DISCOVERY_BATCH_SIZE;historyDiscoveryContext=''}
async function loadYoutubeHistoryDiscovery({manifest,parsedSearch=null,subtitleOnly=false,target=HISTORY_DISCOVERY_BATCH_SIZE,onProgress=null}={}){
 const months=historyPublishedMonths(manifest).slice().sort().reverse();
 const hasReadyIndex=subtitleOnly&&historySubtitleIndexState==='ready'&&historySubtitleAvailabilityIds.size>0;
 const effectiveTarget=hasReadyIndex?Math.max(target,historySubtitleAvailabilityIds.size):target;
 const multiMemberSearch=Boolean(parsedSearch&&parsedSearch.members&&parsedSearch.members.length>=2);
 const collected=[];const partialCollected=[];const matchedSubIds=new Set();let scanned=0;
 for(const month of months){
  let monthIds=null;
  if(subtitleOnly){
   if(hasReadyIndex){
    monthIds=historySubtitleAvailabilityIds;
   }else{
    monthIds=await loadVodSubtitleMonthIds(month);
    if(!monthIds.size){scanned+=1;continue}
   }
  }
  const payload=await loadYoutubeHistorySearchMonth(month+'-01');
  let rows=payload.items;
  if(subtitleOnly){
   rows=rows.filter(row=>{
    const vid=String(row?.video_id||'');
    if(!monthIds.has(vid))return false;
    matchedSubIds.add(vid);
    return true;
   });
  }
  const before=collected.length;
  if(parsedSearch){
   const scoredRows=historySearchRows(rows,parsedSearch);
   if(multiMemberSearch){
    for(const r of scoredRows){
     if(r.score.allMembers)collected.push(r.item);
     else if(partialCollected.length<effectiveTarget)partialCollected.push(r.item);
    }
   }else{
    collected.push(...scoredRows.map(r=>r.item));
   }
  }else{
   collected.push(...rows);
  }
  scanned+=1;
  const hasMore=scanned<months.length&&(!hasReadyIndex||matchedSubIds.size<historySubtitleAvailabilityIds.size);
  if(collected.length>before&&typeof onProgress==='function'){
   await onProgress({items:uniqueSortedHistoryRows(collected),has_more:hasMore,months_scanned:scanned});
  }
  if(hasReadyIndex&&matchedSubIds.size>=historySubtitleAvailabilityIds.size)break;
  if(collected.length>=effectiveTarget)break;
 }
 const finalPool=multiMemberSearch&&collected.length<10
  ?[...collected,...partialCollected.slice(0,Math.max(0,effectiveTarget-collected.length))]
  :collected;
 const items=uniqueSortedHistoryRows(finalPool);
 const hasMore=scanned<months.length&&(!hasReadyIndex||matchedSubIds.size<historySubtitleAvailabilityIds.size);
 return {items,total:items.length,has_more:hasMore,source:'youtube-static-discovery',months_scanned:scanned};
}
async function loadLegacyHistoryDay(day,offset=0){
 return api('/v1/history?day='+encodeURIComponent(day)+'&limit=50&offset='+offset);
}
async function loadHistoryData(day,offset=0){
 try{
  return await loadYoutubeHistoryDay(day,offset,50);
 }catch(staticError){
  if(staticError?.code==='HISTORY_STATIC_UNAVAILABLE')throw staticError;
  const legacy=await loadLegacyHistoryDay(day,offset);
  return {...legacy,source:'legacy-api',static_error:String(staticError?.message||staticError)};
 }
}
const HISTORY_MEMBER_ALIASES_PATH='/data/search/member-aliases.v1.json';
let historyMemberAliasesPromise=null;
function normalizeHistorySearchText(value){
 return String(value||'').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' ');
}
function historyQuery(){return String($('historySearch')?.value||'').trim()}
function historyNormalizeDateToken(token,yearHint=''){
 const raw=String(token||'').normalize('NFKC').trim().replace(/[.]/g,'/').replace(/-/g,'/');
 const parts=raw.split('/').filter(Boolean);
 if(parts.length!==2&&parts.length!==3)return '';
 const fallbackYear=/^\d{4}$/.test(String(yearHint))?Number(yearHint):Number(taipeiDay().slice(0,4));
 const year=parts.length===3?Number(parts[0]):fallbackYear;
 const month=Number(parts.length===3?parts[1]:parts[0]);
 const day=Number(parts.length===3?parts[2]:parts[1]);
 if(!Number.isInteger(year)||!Number.isInteger(month)||!Number.isInteger(day))return '';
 const date=new Date(Date.UTC(year,month-1,day));
 if(date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day)return '';
 return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
}
function historyNormalizeRangeEnd(day){
 const latest=historyBounds().latest,today=taipeiDay();
 if(day===today)return latest;
 return day;
}
function parseHistoryDateIntent(raw,yearHint=''){
 const value=String(raw||'').normalize('NFKC').trim();
 if(!value)return null;
 const range=value.match(/^\s*(\d{1,4}[\/.\-]\d{1,2}(?:[\/.\-]\d{1,2})?)\s*[~～]\s*(\d{1,4}[\/.\-]\d{1,2}(?:[\/.\-]\d{1,2})?)?\s*$/);
 if(range){
  const start=historyNormalizeDateToken(range[1],yearHint);
  const requestedEnd=range[2]?historyNormalizeDateToken(range[2],start.slice(0,4)||yearHint):historyBounds().latest;
  const end=historyNormalizeRangeEnd(requestedEnd);
  if(!start||!requestedEnd||!end||start>end)return {kind:'invalid_range'};
  const span=Math.floor((Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000)+1;
  if(!historyDateValid(start)||!historyDateValid(end))return {kind:'invalid_range'};
  return {kind:'range',start,end,span,openEnded:!range[2],clampedToLatest:requestedEnd!==end};
 }
 const single=value.match(/^\s*\d{1,4}[\/.\-]\d{1,2}(?:[\/.\-]\d{1,2})?\s*$/);
 if(single){
  const day=historyNormalizeDateToken(value,yearHint);
  if(day&&historyDateValid(day))return {kind:'day',day};
 }
 return null;
}
function parseHistoryCombinedIntent(raw,yearHint=''){
 const value=String(raw||'').normalize('NFKC').trim();
 if(!value)return {dateIntent:null,query:''};
 const range=value.match(/(\d{1,4}[\/.\-]\d{1,2}(?:[\/.\-]\d{1,2})?)\s*[~～]\s*(\d{1,4}[\/.\-]\d{1,2}(?:[\/.\-]\d{1,2})?)?/);
 if(range){
  const dateIntent=parseHistoryDateIntent(range[0],yearHint);
  return {dateIntent,query:value.replace(range[0],' ').replace(/\s+/g,' ').trim()};
 }
 const single=value.match(/(\d{1,4}[\/.\-]\d{1,2}(?:[\/.\-]\d{1,2})?)/);
 if(single){
  const dateIntent=parseHistoryDateIntent(single[0],yearHint);
  if(dateIntent?.kind==='day'){
   return {dateIntent:{kind:'range',start:dateIntent.day,end:dateIntent.day,span:1},query:value.replace(single[0],' ').replace(/\s+/g,' ').trim(),singleDay:dateIntent.day};
  }
 }
 return {dateIntent:null,query:value};
}
function historyMonthsBetween(start,end){
 const months=[];
 let cursor=start.slice(0,7);
 const last=end.slice(0,7);
 while(cursor<=last){
  months.push(cursor);
  const [y,m]=cursor.split('-').map(Number);
  const next=new Date(Date.UTC(y,m,1));
  cursor=next.toISOString().slice(0,7);
 }
 return months;
}
async function loadYoutubeHistoryRange(start,end){
 const months=historyMonthsBetween(start,end);
 const payloads=[];
 for(const month of months){
  try{payloads.push(await loadYoutubeHistoryMonth(month+'-01'))}
  catch(error){if(error?.code==='HISTORY_STATIC_UNAVAILABLE')continue;throw error}
 }
 const rows=uniqueSortedHistoryRows(payloads.flatMap(payload=>payload.videos).filter(row=>{
  const day=youtubeHistoryTaipeiDay(row);
  return day>=start&&day<=end;
 }));
 return {items:rows,total:rows.length,has_more:false,source:'youtube-static',search_range:{start,end}};
}
async function loadHistoryMemberAliases(){
 if(historyMemberAliasesPromise)return historyMemberAliasesPromise;
 historyMemberAliasesPromise=fetch(HISTORY_MEMBER_ALIASES_PATH,{credentials:'same-origin',headers:{Accept:'application/json'}})
  .then(response=>{if(!response.ok)throw Error('Alias HTTP '+response.status);return response.json()})
  .then(data=>{if(data?.schema_version!==1||!Array.isArray(data.members))throw Error('Alias 資料格式錯誤');return data})
  .catch(()=>null);
 return historyMemberAliasesPromise;
}

const HISTORY_CONTENT_ALIASES_PATH='/assets/search/history-content-aliases.v1.json';
let historyContentAliasesPromise=null;
async function loadHistoryContentAliases(){
 if(historyContentAliasesPromise)return historyContentAliasesPromise;
 historyContentAliasesPromise=fetch(HISTORY_CONTENT_ALIASES_PATH,{credentials:'same-origin',headers:{Accept:'application/json'}})
  .then(response=>{if(!response.ok)throw Error('Content Alias HTTP '+response.status);return response.json()})
  .then(data=>{if(data?.schema_version!==1||!Array.isArray(data.groups))throw Error('Content Alias 資料格式錯誤');return data})
  .catch(()=>null);
 return historyContentAliasesPromise;
}
function historyAliasTokens(value){return normalizeHistorySearchText(value).split(' ').filter(Boolean)}
function historyAliasMatchesText(text,alias){
 const normalizedText=normalizeHistorySearchText(text),normalizedAlias=normalizeHistorySearchText(alias);
 if(!normalizedAlias)return false;
 if(/[\u3040-\u30ff\u3400-\u9fff]/u.test(normalizedAlias))return normalizedText.replace(/ /g,'').includes(normalizedAlias.replace(/ /g,''));
 const aliasTokens=historyAliasTokens(normalizedAlias),textTokens=new Set(historyAliasTokens(normalizedText));
 return aliasTokens.length===1?textTokens.has(aliasTokens[0]):normalizedText.includes(normalizedAlias);
}
function historyAliasIndex(registry,strength){
 const map=new Map();
 for(const member of registry?.members||[]){
  for(const alias of member?.aliases||[]){
   if(alias?.enabled===false||alias?.strength!==strength)continue;
   const key=normalizeHistorySearchText(alias.value);
   if(!key)continue;
   if(!map.has(key))map.set(key,new Map());
   const id=String(member?.channel_id||'');
   if(id&&!map.get(key).has(id))map.get(key).set(id,member);
  }
 }
 return new Map([...map].map(([key,members])=>[key,[...members.values()]]));
}
function parseHistorySearchQuery(raw,registry,contentRegistry){
 const terms=historyCollapseContentAliasPhrases(normalizeHistorySearchText(raw),contentRegistry).split(' ').filter(Boolean);
 const strong=historyAliasIndex(registry,'strong'),weak=historyAliasIndex(registry,'weak');
 const members=[],memberIds=new Set(),consumed=new Set(),weakHints=[];
 const acceptStrong=(member,indexes)=>{
  const id=String(member?.channel_id||'');if(!id||memberIds.has(id))return;
  members.push(member);memberIds.add(id);indexes.forEach(index=>consumed.add(index));
 };
 const aliases=[...strong.entries()]
  .map(([alias,matches])=>({alias,matches,tokens:historyAliasTokens(alias)}))
  .filter(row=>row.matches.length===1&&row.tokens.length)
  .sort((a,b)=>b.tokens.length-a.tokens.length||b.alias.length-a.alias.length);
 for(let start=0;start<terms.length;start++){
  if(consumed.has(start))continue;
  for(const row of aliases){
   const end=start+row.tokens.length;
   if(end>terms.length)continue;
   const indexes=Array.from({length:row.tokens.length},(_,offset)=>start+offset);
   if(indexes.some(index=>consumed.has(index)))continue;
   if(indexes.every((index,offset)=>terms[index]===row.tokens[offset])){
    acceptStrong(row.matches[0],indexes);
    break;
   }
  }
 }
 for(let index=0;index<terms.length;index++){
  if(consumed.has(index))continue;
  const matches=weak.get(terms[index])||[];
  if(matches.length===1){
   weakHints.push({term:terms[index],member:matches[0]});
   consumed.add(index);
  }
 }
 const keywords=terms.filter((_,index)=>!consumed.has(index));
 return {
  raw:String(raw||''),
  members,
  memberIds,
  weakHints,
  keywords,
  contentAliases:contentRegistry,
  intent:members.length?'member':'text'
 };
}
function historyMemberAliases(member){
 return (member?.aliases||[])
  .filter(alias=>alias?.enabled!==false&&alias?.strength==='strong'&&alias?.match_scope!=='query_only')
  .map(alias=>alias.value);
}
function historyMemberMatched(item,member){
 if(String(item?.channel_id||'')===String(member?.channel_id||''))return true;
 const extraTags=window.HoloHistoryChaptersSearch?.getVideoTagsText?.(item?.video_id)||'';
 const text=[item?.title,item?.channel_name,item?.channel_title,extraTags].filter(Boolean).join(' ');
 return historyMemberAliases(member).some(alias=>historyAliasMatchesText(text,alias));
}
function historyContentAliasGroups(registry){
 return (registry?.groups||[])
  .filter(group=>Array.isArray(group)&&group.length>1)
  .map(group=>group.map(value=>normalizeHistorySearchText(value)).filter(Boolean));
}
function historyContentAliasIndex(registry){
 const index=new Map();
 for(const group of historyContentAliasGroups(registry)){
  for(const alias of group)index.set(alias.replace(/ /g,''),group);
 }
 return index;
}
function historyContentAliasPhrases(registry){
 return historyContentAliasGroups(registry)
  .flatMap(group=>group.map(alias=>({alias,tokens:alias.split(' ').filter(Boolean),compact:alias.replace(/ /g,'')})))
  .filter(row=>row.tokens.length>1)
  .sort((a,b)=>b.tokens.length-a.tokens.length||b.alias.length-a.alias.length);
}
function historyCollapseContentAliasPhrases(value,registry){
 const terms=normalizeHistorySearchText(value).split(' ').filter(Boolean);
 const phrases=historyContentAliasPhrases(registry),out=[];
 for(let i=0;i<terms.length;){
  let match=null;
  for(const row of phrases){
   if(i+row.tokens.length>terms.length)continue;
   if(row.tokens.every((token,offset)=>terms[i+offset]===token)){match=row;break}
  }
  if(match){out.push(match.compact);i+=match.tokens.length}else{out.push(terms[i]);i+=1}
 }
 return out.join(' ');
}
function historyKeywordVariants(keyword,registry){
 const normalized=normalizeHistorySearchText(keyword);
 const compact=normalized.replace(/ /g,'');
 return historyContentAliasIndex(registry).get(compact)||[normalized];
}
function historyKeywordMatches(item,keyword,contentRegistry){
 const extraTags=window.HoloHistoryChaptersSearch?.getVideoTagsText?.(item?.video_id)||'';
 const text=[item?.title,item?.channel_name,item?.channel_title,item?.channel_id,extraTags].filter(Boolean).join(' ');
 return historyKeywordVariants(keyword,contentRegistry).some(variant=>historyAliasMatchesText(text,variant));
}
function historySearchScore(item,parsed){
 const matched=parsed.members.filter(member=>historyMemberMatched(item,member)).length;
 const keywordMatched=parsed.keywords.filter(keyword=>historyKeywordMatches(item,keyword,parsed.contentAliases)).length;
 const weakHintMatched=(parsed.weakHints||[]).filter(hint=>historyMemberMatched(item,hint.member)||historyKeywordMatches(item,hint.term,parsed.contentAliases)).length;
 const allMembers=parsed.members.length>0&&matched===parsed.members.length;
 const allKeywords=parsed.keywords.length===0||keywordMatched===parsed.keywords.length;
 const hostRequested=parsed.memberIds.has(String(item?.channel_id||''))?1:0;
 return {matched,keywordMatched,weakHintMatched,allMembers,allKeywords,hostRequested};
}
function historySearchRows(items,parsed){
 const scored=items.map(item=>({item,score:historySearchScore(item,parsed)}));
 let filtered;
 if(parsed.members.length){
  filtered=scored.filter(row=>row.score.matched>0&&row.score.allKeywords);
 }else{
  filtered=scored.filter(row=>row.score.allKeywords&&parsed.keywords.length>0);
 }
 filtered.sort((a,b)=>
  Number(b.score.allMembers)-Number(a.score.allMembers)||
  b.score.matched-a.score.matched||
  b.score.weakHintMatched-a.score.weakHintMatched||
  b.score.hostRequested-a.score.hostRequested||
  b.score.keywordMatched-a.score.keywordMatched||
  Date.parse(String(b.item.actual_start||b.item.scheduled_start||0))-Date.parse(String(a.item.actual_start||a.item.scheduled_start||0))
 );
 return filtered;
}
function renderHistorySearchIntent(parsed,rows){
 const box=$('history-search-intent');
 if(!box)return;
 box.replaceChildren();
 if(!parsed?.raw||!parsed.members.length){box.hidden=true;return}
 const label=document.createElement('span');
 label.className='history-search-intent-label';
 label.textContent='已辨識成員：';
 box.append(label);
 for(const member of parsed.members){
  const chip=document.createElement('span');
  chip.className='history-search-chip';
  chip.textContent=member.canonical_name;
  box.append(chip);
 }
 if(parsed.keywords.length){
  const keyword=document.createElement('span');
  keyword.className='history-search-chip';
  keyword.textContent='關鍵字：'+parsed.keywords.join(' ');
  box.append(keyword);
 }
 if(historySubtitleIndexState==='ready'){
  const subtitle=document.createElement('button');
  const subActive=historySubtitleConstraintEnabled();
  subtitle.type='button';subtitle.className='history-subtitle-filter';subtitle.textContent=subActive?'✓ 中文字幕':'中文字幕';
  subtitle.setAttribute('aria-pressed',String(subActive));
  subtitle.onclick=()=>{
   if(historySubtitleConstraintEnabled()){
    historySubtitleDiscoveryEnabled=false;historySubtitleFilterEnabled=false;
   }else{
    historySubtitleFilterEnabled=true;
   }
   state.offset=0;historyChannelSelection.clear();historyChannelFacetContext='';resetHistoryDiscoveryTarget();
   history.pushState(null,'',historyStateUrl($('historyDate').value,historyQuery()));
   loadHistory();
  };
  box.append(subtitle);
 }
 const note=document.createElement('span');
 note.className='history-search-intent-note';
 if(parsed.members.length>1){
  const full=rows.filter(row=>row.score.allMembers).length;
  const partial=rows.length-full;
  note.textContent='優先顯示同時相關的結果'+(partial?'，其後列出個別相關 '+partial+' 筆':'');
 }else{
  note.textContent='已套用粉絲暱稱／別名對照';
 }
 box.append(note);
 box.hidden=false;
}
function historyChrome(){
 const b=historyBounds(),input=$('historyDate');
 input.max=b.latest;
 if(!historyDateValid(input.value)){input.value=b.latest;state.offset=0}
 const selected=input.value,next=shiftDay(selected,1);
 $('historyPrevDay').disabled=!historyDateValid(shiftDay(selected,-1));
 $('historyNextDay').disabled=!historyDateValid(next);
 $('historyYesterday').disabled=selected===b.latest;
 const query=historyQuery();
 $('history-heading').textContent=query||historySubtitleDiscoveryEnabled?'搜尋結果':'';
 renderHistorySubtitleControls();
 if($('history').classList.contains('active'))updateClientTopbar('history');
}
function historySetDay(day){
 if(!historyDateValid(day))return;
 historySubtitleDiscoveryEnabled=false;historySubtitleFilterEnabled=false;resetHistoryDiscoveryTarget();
 $('historyDate').value=day;state.offset=0;loadHistory();
}
const historyChannelSelection=new Set();
let historyChannelFacetContext='';
let historyChannelFacetRows=[];
let historyChannelFacetCollabMap=new Map();
function historyChannelFacetEntries(rows){
 const map=new Map();
 for(const row of rows){
  const channelId=String(row?.channel_id||'');
  if(!channelId)continue;
  if(!map.has(channelId))map.set(channelId,{channelId,count:0,row});
  map.get(channelId).count+=1;
 }
 return [...map.values()].sort((a,b)=>b.count-a.count||String(a.row?.channel_name||a.row?.channel_title||a.channelId).localeCompare(String(b.row?.channel_name||b.row?.channel_title||b.channelId)));
}
const HISTORY_SEARCH_BATCH_SIZE=HISTORY_DISCOVERY_BATCH_SIZE;
let historySearchRenderLimit=HISTORY_SEARCH_BATCH_SIZE;
let historySearchLoadMoreObserver=null;
let historySearchSummaryState=null;
let historySearchSourceHasMore=false;
let historyDiscoveryLoading=false;
const historyRenderedVideoIds=new Set();
function setHistoryLoading(active){
 historyDiscoveryLoading=Boolean(active);
 const el=$('history-loading');if(el)el.hidden=!historyDiscoveryLoading;
}
function resetHistorySearchRenderLimit(){
 historySearchRenderLimit=HISTORY_SEARCH_BATCH_SIZE;
 historySearchSourceHasMore=false;
 if(historySearchLoadMoreObserver){historySearchLoadMoreObserver.disconnect();historySearchLoadMoreObserver=null}
}
function updateHistorySearchSummary(facetResult){
 const state=historySearchSummaryState;if(!state)return;
 const filtered=historyChannelSelection.size?facetResult.filteredCount:state.resultCount;
 const progress=filtered>facetResult.renderedCount?' · 已顯示 '+facetResult.renderedCount+' 筆':'';
 const facetLabel=historyChannelSelection.size?' · 篩選後 '+facetResult.filteredCount+' 筆':'';
 if(state.dateIntent?.kind==='range'){
  const searchLabel=state.searchQuery?' · 搜尋：'+state.searchQuery:'';
  $('history-search-summary').textContent=state.dateIntent.start+' ～ '+state.dateIntent.end+searchLabel+' · 找到 '+state.resultCount+' 筆'+facetLabel+progress;
  return;
 }
 const resolved=state.parsedSearch?.members?.map(member=>member.canonical_name).join(' + ')||'';
 const intent=state.parsedSearch?.intent==='member_set'?' · 多人/連動意圖':state.parsedSearch?.intent==='member'?' · 成員搜尋':'';
 const prefix=resolved?'辨識：'+resolved+intent+' · ':'';
 const countLabel=historySearchSourceHasMore?'已載入 '+state.resultCount+' 筆':'找到 '+state.resultCount+' 筆';
 $('history-search-summary').textContent=prefix+countLabel+facetLabel+progress;
}
function armHistorySearchLoadMore(button){
 if(historySearchLoadMoreObserver){historySearchLoadMoreObserver.disconnect();historySearchLoadMoreObserver=null}
 if(!button||!('IntersectionObserver' in window))return;
 historySearchLoadMoreObserver=new IntersectionObserver(entries=>{
  if(entries.some(entry=>entry.isIntersecting))button.click();
 },{rootMargin:'600px 0px'});
 historySearchLoadMoreObserver.observe(button);
}
function renderHistoryChannelFacets(rows){
 const box=$('history-channel-filters');if(!box)return;
 box.replaceChildren();
 const entries=historyChannelFacetEntries(rows);
 box.hidden=entries.length<2;
 if(box.hidden)return;
 for(const entry of entries){
  const item=entry.row;
  const button=node('button',undefined,'history-channel-filter');button.type='button';
  button.dataset.channelId=entry.channelId;
  button.setAttribute('aria-pressed',String(historyChannelSelection.has(entry.channelId)));
  applyHomeSupportStyle(button,item);
  const ring=node('span',undefined,'channel-avatar-ring');
  ring.append(homeAvatarChild(item,String(item.channel_name||item.channel_title||'H')));
  button.append(ring,node('span',String(item.channel_name||item.channel_title||entry.channelId),'history-channel-filter-name'),node('span',String(entry.count),'history-channel-filter-count'));
  button.onclick=()=>{
   if(historyChannelSelection.has(entry.channelId))historyChannelSelection.delete(entry.channelId);else historyChannelSelection.add(entry.channelId);
   resetHistorySearchRenderLimit();
   renderHistoryChannelFacets(historyChannelFacetRows);
   renderHistoryFacetCards();
  };
  box.append(button);
 }
 if(historyChannelSelection.size){
  const clear=node('button','清除篩選','history-channel-filter-clear');clear.type='button';
  clear.onclick=()=>{historyChannelSelection.clear();resetHistorySearchRenderLimit();renderHistoryChannelFacets(historyChannelFacetRows);renderHistoryFacetCards()};
  box.append(clear);
 }
}
function updateHistoryChannelFacetCounts(rows){
 const box=$('history-channel-filters');if(!box||box.hidden)return;
 const counts=new Map(historyChannelFacetEntries(rows).map(entry=>[entry.channelId,entry.count]));
 for(const button of box.querySelectorAll('.history-channel-filter')){
  const channelId=String(button.dataset.channelId||'');
  const count=button.querySelector('.history-channel-filter-count');
  if(count&&counts.has(channelId))count.textContent=String(counts.get(channelId));
 }
}
function historyFacetFilteredRows(){
 if(!historyChannelSelection.size)return historyChannelFacetRows;
 return historyChannelFacetRows.filter(row=>historyChannelSelection.has(String(row?.channel_id||'')));
}
function renderHistoryFacetCards({append=false}={}){
 const list=$('history-list');
 if(!append){list.replaceChildren();historyVodWindows.clear();historyRenderedVideoIds.clear()}
 const rows=historyFacetFilteredRows();
 const rendered=rows.slice(0,historySearchRenderLimit);
 const fragment=document.createDocumentFragment();
 for(const item of rendered){
  const id=String(item?.video_id||'');
  if(append&&historyRenderedVideoIds.has(id))continue;
  homeCard(item,fragment,{collabMap:historyChannelFacetCollabMap,history:true});
  if(id)historyRenderedVideoIds.add(id);
 }
 if(fragment.childNodes.length)list.append(fragment);
 const validPool=historyChannelSelection.size?historyChannelFacetSourceRows:rendered;
 const ids=new Set(validPool.map(item=>item.video_id));for(const id of selectedHomeVideos){if(!ids.has(id))selectedHomeVideos.delete(id)}if(!append||selectedHomeVideos.size)homeSelection();
 $('history-empty').hidden=Boolean(rendered.length);
 const pagination=$('history-pagination');pagination.replaceChildren();
 if(!historyDiscoveryLoading&&(rendered.length<rows.length||historySearchSourceHasMore)){
  const label=rendered.length<rows.length?'載入更多（'+rendered.length+' / '+rows.length+'）':'載入更早結果';
  const more=node('button',label,'subtle-action');more.type='button';
  more.onclick=async()=>{
   if(rendered.length<rows.length){
    historySearchRenderLimit=Math.min(rows.length,historySearchRenderLimit+HISTORY_SEARCH_BATCH_SIZE);
    renderHistoryFacetCards({append:true});
    return;
   }
   more.disabled=true;
   historyDiscoveryTarget+=HISTORY_DISCOVERY_BATCH_SIZE;
   historySearchRenderLimit=historyDiscoveryTarget;
   await loadHistory({append:true});
  };
  pagination.append(more);
  armHistorySearchLoadMore(more);
 }else if(historySearchLoadMoreObserver){
  historySearchLoadMoreObserver.disconnect();historySearchLoadMoreObserver=null;
 }
 const result={filteredCount:rows.length,renderedCount:rendered.length};
 updateHistorySearchSummary(result);
 return result;
}
let historyLoadGeneration=0;
async function loadHistory({append=false}={}){
 const generation=++historyLoadGeneration;
 if(!append){resetHistorySearchRenderLimit();historySearchSummaryState=null;historyRenderedVideoIds.clear()}

 historyChrome();const day=$('historyDate').value,query=historyQuery(),error=$('history-error');error.hidden=true;error.textContent='';
 const list=$('history-list'),pagination=$('history-pagination');
 if(!append){
  list.replaceChildren();pagination.replaceChildren();$('history-empty').hidden=true;$('history-search-summary').textContent='';
  const intentBox=$('history-search-intent');if(intentBox){intentBox.replaceChildren();intentBox.hidden=true}
  const channelFilters=$('history-channel-filters');if(channelFilters){channelFilters.replaceChildren();channelFilters.hidden=true}
 }
 if(!config.youtubeStaticBase&&!config.apiBase){error.textContent='History 資料來源尚未設定。';error.hidden=false;return}
 try{
  const combinedIntent=parseHistoryCombinedIntent(query,day.slice(0,4));
  const dateIntent=combinedIntent.dateIntent,searchQuery=combinedIntent.query;
  if(dateIntent?.kind==='invalid_range')throw Error('日期區間格式或範圍不正確');
  const pureDateIntent=parseHistoryDateIntent(query,day.slice(0,4));
  if(pureDateIntent?.kind==='day'){
   historySubtitleDiscoveryEnabled=false;historySubtitleFilterEnabled=false;resetHistoryDiscoveryTarget();
   $('historyDate').value=pureDateIntent.day;$('historySearch').value='';state.offset=0;
   return loadHistory();
  }

  const manifestPromise=config.youtubeStaticBase?loadYoutubeHistoryManifest().catch(()=>null):Promise.resolve(null);
  const subtitleIndexPromise=loadVodSubtitleAvailabilityIndex();
  const aliasesPromise=searchQuery?loadHistoryMemberAliases():Promise.resolve(null);
  const contentAliasesPromise=searchQuery?loadHistoryContentAliases():Promise.resolve(null);
  const chapterTagsPromise=searchQuery&&window.HoloHistoryChaptersSearch?.ensureLoaded?window.HoloHistoryChaptersSearch.ensureLoaded().catch(()=>false):Promise.resolve(false);
  const catalogPromise=config.apiBase
   ?(homeCatalogRows.length?Promise.resolve({streams:homeCatalogRows}):requestHomeCatalogRows().then(rows=>({streams:rows})).catch(()=>null))
   :Promise.resolve(null);
  const [manifest,subtitleIndex,aliasRegistry,contentAliasRegistry,catalogData]=await Promise.all([manifestPromise,subtitleIndexPromise,aliasesPromise,contentAliasesPromise,catalogPromise,chapterTagsPromise]);
  if(generation!==historyLoadGeneration)return;
  if(manifest)applyHistoryAvailability(manifest,day);
  historySubtitleAvailabilityIds=subtitleIndex.available?subtitleIndex.ids:new Set();
  historySubtitleIndexState=subtitleIndex.available?'ready':'unavailable';
  if(!subtitleIndex.available){historySubtitleDiscoveryEnabled=false;historySubtitleFilterEnabled=false}
  renderHistorySubtitleControls();
  const catalogRows=Array.isArray(catalogData?.streams||catalogData?.items)?(catalogData.streams||catalogData.items):[];

  const parsedSearch=searchQuery?parseHistorySearchQuery(searchQuery,aliasRegistry,contentAliasRegistry):null;
  const discoverySource=!dateIntent&&Boolean(searchQuery||historySubtitleDiscoveryEnabled);
  let data;
  if(dateIntent?.kind==='range'){
   data=await loadYoutubeHistoryRange(dateIntent.start,dateIntent.end);
  }else if(discoverySource){
   const subtitleOnly=historySubtitleConstraintEnabled();
   const context=[searchQuery,subtitleOnly?'subtitles':'all'].join('|');
   if(historyDiscoveryContext!==context){historyDiscoveryContext=context;historyDiscoveryTarget=HISTORY_DISCOVERY_BATCH_SIZE}
   const subtitleCatalog=subtitleOnly?await loadVodSubtitleCatalog():null;
   if(generation!==historyLoadGeneration)return;
   if(subtitleCatalog&&subtitleCatalog.items.length){
    let mergedItems=subtitleCatalog.items;
    if(manifest){
     const liveCurrent=await loadYoutubeHistorySearchMonth(taipeiDay()).catch(()=>null);
     if(generation!==historyLoadGeneration)return;
     const liveSubRows=Array.isArray(liveCurrent?.items)
      ?liveCurrent.items.filter(row=>historySubtitleAvailabilityIds.has(String(row?.video_id||'')))
      :[];
     if(liveSubRows.length){
      mergedItems=uniqueSortedHistoryRows([...liveSubRows,...subtitleCatalog.items]);
     }
    }
    data={...subtitleCatalog,items:mergedItems,total:mergedItems.length};
   }else{
    if(!manifest)throw Error('YouTube 歷史 manifest 暫時無法使用');
    setHistoryLoading(true);
    data=await loadYoutubeHistoryDiscovery({
     manifest,parsedSearch,subtitleOnly,target:historyDiscoveryTarget,
     onProgress:async progress=>{
      if(generation!==historyLoadGeneration)return;
      const progressDisplayByChannel=await historyDisplayMetadataByChannel(progress.items,catalogRows);
      if(generation!==historyLoadGeneration)return;
      let progressItems=progress.items.map(item=>historyDisplayRow({...item,lifecycle_state:'ended'},progressDisplayByChannel));
      progressItems=historySubtitleFilterRows(progressItems);
      historyChannelFacetRows=progressItems;
      historyChannelFacetCollabMap=new Map();
      historySearchSourceHasMore=Boolean(progress.has_more);
      historySearchSummaryState=query?{dateIntent,searchQuery,parsedSearch,resultCount:progressItems.length}:null;
      if(searchQuery||historySubtitleDiscoveryEnabled){
       const progressSearchRows=searchQuery?historySearchRows(progressItems,parsedSearch):[];
       if(searchQuery&&!historyRenderedVideoIds.size)renderHistorySearchIntent(parsedSearch,progressSearchRows);
       if(historySubtitleDiscoveryEnabled){
        renderHistoryChannelFacets(historyChannelFacetRows);
       }else if(!historyRenderedVideoIds.size){
        renderHistoryChannelFacets(historyChannelFacetRows);
       }else{
        updateHistoryChannelFacetCounts(historyChannelFacetRows);
       }
      }
      renderHistoryFacetCards({append:true});
     }
    });
    setHistoryLoading(false);
   }
  }else{
   historyDiscoveryContext='';
   data=await loadHistoryData(day,state.offset);
  }
  if(generation!==historyLoadGeneration)return;
  if(!Array.isArray(data.items))throw Error('資料格式錯誤');

  const dayMode=!query&&!historySubtitleDiscoveryEnabled;
  const collabData=dayMode&&config.apiBase
   ?await api('/v1/collab/history?day='+encodeURIComponent(day)+'&limit=100&offset=0').catch(()=>null)
   :null;
  const displayByChannel=await historyDisplayMetadataByChannel(data.items,catalogRows);
  if(generation!==historyLoadGeneration)return;

  let endedItems=data.items.map(item=>historyDisplayRow({...item,lifecycle_state:'ended'},displayByChannel));
  let searchRows=[];
  if(searchQuery){
   searchRows=historySearchRows(endedItems,parsedSearch);
   endedItems=searchRows.map(row=>row.item);
  }
  endedItems=historySubtitleFilterRows(endedItems);
  const resultCount=endedItems.length;
  const historyCollabByVideo=collabData?collabEventMap(collabData,day):new Map();
  const progressiveMode=Boolean(query||historySubtitleDiscoveryEnabled);
  historySearchSourceHasMore=Boolean(discoverySource&&data.has_more===true);
  const facetContext=[day,query,historySubtitleConstraintEnabled()?'subtitles':'all',historySubtitleDiscoveryEnabled?'discovery':'standard'].join('|');
  if(historyChannelFacetContext!==facetContext){historyChannelSelection.clear();historyChannelFacetContext=facetContext}
  historyChannelFacetRows=progressiveMode?endedItems:[];
  historyChannelFacetCollabMap=historyCollabByVideo;
  historySearchSummaryState=query?{dateIntent,searchQuery,parsedSearch,resultCount}:null;
  if(query||historySubtitleDiscoveryEnabled){
   if(query&&!historyRenderedVideoIds.size)renderHistorySearchIntent(parsedSearch,searchRows);
   if(historySubtitleDiscoveryEnabled){
    renderHistoryChannelFacets(historyChannelFacetRows);
   }else if(!historyRenderedVideoIds.size){
    renderHistoryChannelFacets(historyChannelFacetRows);
   }else{
    updateHistoryChannelFacetCounts(historyChannelFacetRows);
   }
  }
  const facetResult=progressiveMode
   ?renderHistoryFacetCards({append:append||historyRenderedVideoIds.size>0})
   :(()=>{historyVodWindows.clear();historyRenderedVideoIds.clear();endedItems.forEach(item=>homeCard(item,list,{collabMap:historyCollabByVideo,history:true}));const ids=new Set(endedItems.map(item=>item.video_id));for(const id of selectedHomeVideos){if(!ids.has(id))selectedHomeVideos.delete(id)}homeSelection();$('history-empty').hidden=Boolean(endedItems.length);return {filteredCount:endedItems.length,renderedCount:endedItems.length}})();
  const total=Number(data.total||0);

  if(query){
   if(dateIntent?.kind==='range'){
    $('history-empty').textContent=searchQuery?'已搜尋此日期區間，找不到符合條件的直播。':'這個日期區間沒有可顯示的已結束直播。';
   }else{
    const subHint=historySubtitleConstraintEnabled()?'（目前已開啟「中文字幕」，關閉後可搜尋更多存檔）':'';
    $('history-empty').textContent='已搜尋完所有可用月份，找不到符合條件的直播。'+subHint;
   }
   updateHistorySearchSummary(facetResult);
  }else if(historySubtitleDiscoveryEnabled){
   $('history-empty').textContent='目前沒有可顯示的中文字幕直播。';
  }else{
   $('history-empty').textContent='這一天沒有可顯示的已結束直播，或歷史資料尚未接入。';
  }

  const notices=[];
  if(data.source==='legacy-api'&&data.static_error)notices.push('YouTube 歷史 Static Assets 暫時不可用，已使用既有 History API。');
  if(dayMode&&!collabData&&endedItems.length&&config.apiBase)notices.push('多人連動資料暫時無法讀取。');
  if(notices.length){error.textContent=notices.join(' ');error.hidden=false}
  if(!progressiveMode){
   const page=Math.floor(state.offset/50)+1;if(page>1)pagination.append(historyLink('上一頁',day,page-1));
   if(data.items.length&&((Number.isFinite(total)&&total>state.offset+data.items.length)||data.has_more===true))pagination.append(historyLink('下一頁',day,page+1));
  }
  if($('history').classList.contains('active'))history.replaceState(null,'',historyStateUrl(day,query?$('historySearch').value.trim():''));
 }catch(e){
  if(generation!==historyLoadGeneration)return;
  setHistoryLoading(false);
  $('history-search-summary').textContent='';
  error.textContent='無法讀取歷史直播：'+e.message;error.hidden=false
 }
}
function collabEventState(event){
 const streams=collabEventStreams(event);
 if(streams.some(x=>x.lifecycle_state==='live'))return 'live';
 if(streams.some(x=>x.lifecycle_state==='upcoming'))return 'upcoming';
 return 'ended';
}
function collabEventCard(event){
 const streams=collabEventStreams(event);if(streams.length<2)return null;
 const ordered=streams.slice().sort((a,b)=>Date.parse(a.actual_start||a.scheduled_start||a.start_at||0)-Date.parse(b.actual_start||b.scheduled_start||b.start_at||0)||String(a.video_id).localeCompare(String(b.video_id)));
 const first=ordered[0],status=collabEventState(event);
 const card=node('a',undefined,'collab-event-card '+status);card.href='#custom-session';
 card.onclick=e=>{e.preventDefault();if(e.target.closest('[data-youtube-href]'))return;openCollabEvent(event)};
 const thumb=node('div',undefined,'collab-event-thumb');const img=node('img');img.src='https://i.ytimg.com/vi/'+first.video_id+'/hqdefault.jpg';img.alt='';img.loading='lazy';thumb.append(img);
 const youtube=node('span','YouTube ↗','youtube-source-link');youtube.role='link';youtube.tabIndex=0;youtube.dataset.youtubeHref='https://www.youtube.com/watch?v='+first.video_id;
 youtube.onclick=e=>{e.preventDefault();e.stopPropagation();window.open(youtube.dataset.youtubeHref,'_blank','noopener,noreferrer')};
 youtube.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();window.open(youtube.dataset.youtubeHref,'_blank','noopener,noreferrer')}};
 thumb.append(youtube);
 thumb.append(node('span',status==='live'?'LIVE':status==='upcoming'?'稍後':'已結束','status-pill '+status));card.append(thumb);
 const dateTimes=streams.map(x=>Date.parse(x.actual_start||x.scheduled_start||x.start_at||'')).filter(Number.isFinite);
 const dateLabel=dateTimes.length?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(Math.max(...dateTimes)):'日期未明';
 const copy=node('div',undefined,'collab-event-copy');const kicker=node('div',undefined,'collab-event-kicker');
 kicker.append(node('span',dateLabel),node('span',String(event.confidence||'candidate')));copy.append(kicker);
 copy.append(node('h3',String(event.label||'多人連動').replace(/候選/g,'').replace(/[ ·]+$/g,'')||'多人連動'));
 const avatars=node('div',undefined,'collab-avatars'),seenChannels=new Set();
 for(const stream of ordered){
  const channel=String(stream.channel_id||stream.channel_name||stream.video_id);if(seenChannels.has(channel))continue;seenChannels.add(channel);
  const avatar=node('span',undefined,'collab-avatar');avatar.title=String(stream.channel_name||'');
  const url=homeAvatarUrl(stream);if(url){const av=node('img');av.src=url;av.alt='';av.loading='lazy';avatar.append(av)}else avatar.append(node('span',(String(stream.channel_name||'H')[0]||'H').toUpperCase()));
  avatars.append(avatar);
 }
 copy.append(avatars);
 const live=streams.filter(x=>x.lifecycle_state==='live').length;
 const upcoming=streams.filter(x=>['upcoming','waiting'].includes(x.lifecycle_state)).length;
 const ended=streams.filter(x=>x.lifecycle_state==='ended').length;
 const parts=[streams.length+' 個 POV'];
 if(live)parts.push(live+' 個直播中');
 if(upcoming)parts.push(upcoming+' 個稍後開始');
 if(ended)parts.push(ended+' 個已結束');
 copy.append(node('p',parts.join(' · ')+' · 進入多人連動畫面'));card.append(copy);return card;
}
const DIGEST_COLLAB_BATCH_SIZE=7;
let digestCollabMonthCursor='',digestCollabPendingDays=[],digestCollabArtifacts=new Map(),digestCollabLoadedDays=new Set(),digestCollabEventsByDay=new Map(),digestCollabCalendarCache=new Map(),digestCollabMonthsScanned=0,digestCollabExhausted=false,digestCollabLoading=false,digestCollabSelectedDay='',digestCollabCalendarPreviewDay='',digestCollabCalendarMonth='';
function digestCollabShiftMonth(month,delta){
 const parts=String(month||'').split('-').map(Number);
 if(parts.length!==2||!Number.isInteger(parts[0])||!Number.isInteger(parts[1]))return '';
 const date=new Date(Date.UTC(parts[0],parts[1]-1+delta,1,12));
 return date.getUTCFullYear()+'-'+String(date.getUTCMonth()+1).padStart(2,'0');
}
function digestCollabMonthLabel(month){
 const [year,value]=String(month||'').split('-').map(Number);
 if(!Number.isInteger(year)||!Number.isInteger(value))return '';
 return new Intl.DateTimeFormat('zh-TW',{timeZone:'UTC',year:'numeric',month:'long'}).format(new Date(Date.UTC(year,value-1,1,12)));
}
function resetDigestCollabRecent(){
 digestCollabMonthCursor=taipeiDay().slice(0,7);
 digestCollabPendingDays=[];
 digestCollabArtifacts=new Map();
 digestCollabLoadedDays=new Set();
 digestCollabEventsByDay=new Map();
 digestCollabCalendarCache=new Map();
 digestCollabMonthsScanned=0;
 digestCollabExhausted=false;
 digestCollabSelectedDay='';
 digestCollabCalendarPreviewDay='';
 digestCollabCalendarMonth=taipeiDay().slice(0,7);
 updateDigestCollabTopbar();
 const days=$('collab-digest-days');if(days)days.replaceChildren();
 const empty=$('collab-digest-empty');if(empty){empty.hidden=false;empty.textContent='讀取 Daily Digest 近期連動中…'}
 const more=$('collab-digest-more');if(more)more.hidden=true;
 const search=$('collabSearch');if(search)search.value='';
 const summary=$('collab-search-summary');if(summary)summary.textContent='';
}
async function fillDigestCollabPending(minimum=DIGEST_COLLAB_BATCH_SIZE){
 const api=window.HOLOVIEWER_DAILY_DIGEST;
 if(!api?.fetchMonthArtifact){digestCollabExhausted=true;return}
 const today=taipeiDay();
 while(digestCollabPendingDays.length<minimum&&!digestCollabExhausted){
  if(digestCollabMonthsScanned>=24){digestCollabExhausted=true;break}
  const month=digestCollabMonthCursor;
  digestCollabMonthCursor=digestCollabShiftMonth(month,-1);
  digestCollabMonthsScanned+=1;
  const payload=await api.fetchMonthArtifact(month);
  const days=payload?.days&&typeof payload.days==='object'
   ?Object.keys(payload.days).filter(day=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&day.startsWith(month+'-')&&day<=today).sort().reverse()
   :[];
  for(const day of days){
   if(digestCollabLoadedDays.has(day)||digestCollabPendingDays.includes(day))continue;
   const artifact=payload.days[day];
   if(!artifact||artifact.schema_version!==1||artifact.kind!=='holodocchi.daily_digest'||String(artifact.target_day||'')!==day)continue;
   digestCollabArtifacts.set(day,artifact);
   digestCollabPendingDays.push(day);
  }
 }
}
async function digestCollabMetadataForDay(day){
 const rows=[];
 try{
  const history=await loadYoutubeHistorySearchMonth(day);
  if(Array.isArray(history?.items))rows.push(...history.items);
 }catch{}
 if(day===taipeiDay()){
  try{
   const todayRows=homeCatalogRows.length?homeCatalogRows:await requestHomeCatalogRows();
   if(Array.isArray(todayRows))rows.push(...todayRows);
  }catch{}
 }
 const byId=new Map();
 for(const row of rows){
  const id=String(row?.video_id||'');
  if(!/^[A-Za-z0-9_-]{11}$/.test(id))continue;
  byId.set(id,row);
 }
 return byId;
}
async function hydrateDigestCollabProfiles(metadataMaps){
 const channelIds=[];
 for(const metadata of metadataMaps){
  if(!(metadata instanceof Map))continue;
  for(const row of metadata.values()){
   const channelId=String(row?.channel_id||'');
   if(/^UC[A-Za-z0-9_-]{22}$/.test(channelId))channelIds.push(channelId);
  }
 }
 const profiles=await loadCanonicalChannelProfiles(channelIds);
 if(!profiles.size)return;
 for(const metadata of metadataMaps){
  if(!(metadata instanceof Map))continue;
  for(const [videoId,row] of metadata){
   const profile=profiles.get(String(row?.channel_id||''));
   if(!profile)continue;
   metadata.set(videoId,{
    ...row,
    channel_name:profile.channel_name||profile.channel_title||row.channel_name||row.channel_title||'',
    channel_title:profile.channel_title||profile.channel_name||row.channel_title||row.channel_name||'',
    avatar_url:profile.avatar_url||row.avatar_url||'',
    member_accent:profile.member_accent||row.member_accent||'',
    member_accent_dual:Array.isArray(profile.member_accent_dual)&&profile.member_accent_dual.length?profile.member_accent_dual:row.member_accent_dual,
    support_mode:profile.support_mode||row.support_mode||'',
    support_color_source:profile.support_color_source||row.support_color_source||null,
    group:profile.group||row.group||row.channel_group||'other'
   });
  }
 }
}
function digestCollabQuery(){
 return String($('collabSearch')?.value||'').normalize('NFKC').trim().toLocaleLowerCase();
}
function digestCollabEventMatches(day,event,query){
 if(!query)return true;
 const q=query.replaceAll('-','/');
 const fields=[day,day.slice(5),day.replaceAll('-','/'),day.slice(5).replace('-','/'),event?.label];
 for(const stream of Array.isArray(event?.streams)?event.streams:[]){
  fields.push(stream?.channel_name,stream?.channel_title,stream?.title,stream?.video_id);
 }
 return fields.some(value=>String(value||'').normalize('NFKC').toLocaleLowerCase().includes(q));
}
function renderLiveCollabSections(){
 const query=digestCollabQuery();
 const buckets={live:[],upcoming:[],ended:[]};
 for(const event of homeCollabEvents){
  if(digestCollabEventMatches(taipeiDay(),event,query))buckets[collabEventState(event)].push(event);
 }
 for(const [state,events] of Object.entries(buckets)){
  const section=$('collab-'+state),grid=section.querySelector('.collab-event-grid');
  grid.replaceChildren();
  for(const event of events){const card=collabEventCard(event);if(card)grid.append(card)}
  section.hidden=!grid.children.length;
 }
 return Object.values(buckets).reduce((sum,events)=>sum+events.length,0);
}
function latestLoadedDigestCollabDay(){
 const days=[...digestCollabEventsByDay.entries()].filter(([,events])=>Array.isArray(events)&&events.length).map(([day])=>day).sort().reverse();
 return days[0]||'';
}
function updateDigestCollabTopbar(){
 const trigger=$('collabCalendarTrigger');if(!trigger)return;
 const day=digestCollabSelectedDay||latestLoadedDigestCollabDay()||taipeiDay();
 trigger.textContent=clientTopbarDate(day);
 trigger.setAttribute('aria-label',(digestCollabSelectedDay?'目前篩選 '+day+'；':'')+'開啟多人連動月曆');
}
function renderDigestCollabResults(){
 const host=$('collab-digest-days'),empty=$('collab-digest-empty'),summary=$('collab-search-summary'),filterRow=$('collab-filter-row'),filterDay=$('collab-filter-day');
 if(!host)return;
 if(filterRow)filterRow.hidden=!digestCollabSelectedDay;
 if(filterDay)filterDay.textContent=digestCollabSelectedDay?digestCollabSelectedDay.slice(5).replace('-','/'):'';
 updateDigestCollabTopbar();
 host.replaceChildren();
 const query=digestCollabQuery();
 let eventCount=0,dayCount=0;
 const days=[...digestCollabEventsByDay.keys()].sort().reverse();
 for(const day of days){
  if(digestCollabSelectedDay&&day!==digestCollabSelectedDay)continue;
  const events=(digestCollabEventsByDay.get(day)||[]).filter(event=>digestCollabEventMatches(day,event,query));
  if(!events.length)continue;
  const group=node('section',undefined,'collab-digest-day');
  group.dataset.day=day;
  const head=node('div',undefined,'section-head');
  head.append(node('h3',day.slice(5).replace('-','/')));
  const grid=node('div',undefined,'collab-event-grid');
  for(const event of events){
   const card=collabEventCard({...event,_history_day:day});
   if(card){grid.append(card);eventCount+=1}
  }
  if(!grid.children.length)continue;
  group.append(head,grid);host.append(group);dayCount+=1;
 }
 if(summary){
  if(digestCollabSelectedDay)summary.textContent=digestCollabSelectedDay.replaceAll('-','/')+' · '+eventCount+' 個多人連動';
  else if(query)summary.textContent='搜尋「'+$('collabSearch').value.trim()+'」· '+eventCount+' 個結果';
  else summary.textContent='';
 }
 if(empty){
  empty.hidden=eventCount>0;
  if(!eventCount){
   empty.textContent=(query||digestCollabSelectedDay)
    ?'目前已載入的多人連動中沒有符合條件的結果。'
    :(digestCollabExhausted&&!digestCollabPendingDays.length
      ?'目前已發布的 Daily Digest 中沒有符合高精度條件的多人連動。'
      :'目前載入的 Daily Digest 中沒有符合高精度條件的多人連動。');
  }
 }
 return {eventCount,dayCount};
}
async function digestCollabEventsForMonth(month){
 if(digestCollabCalendarCache.has(month))return digestCollabCalendarCache.get(month);
 const api=window.HOLOVIEWER_DAILY_DIGEST;
 const out=new Map();
 if(!api?.fetchMonthArtifact){digestCollabCalendarCache.set(month,out);return out}
 const payload=await api.fetchMonthArtifact(month);
 if(!payload?.days||typeof payload.days!=='object'){digestCollabCalendarCache.set(month,out);return out}
 let historyRows=[];
 try{
  const history=await loadYoutubeHistorySearchMonth(month+'-01');
  if(Array.isArray(history?.items))historyRows=history.items;
 }catch{}
 const byId=new Map();
 for(const row of historyRows){
  const id=String(row?.video_id||'');
  if(/^[A-Za-z0-9_-]{11}$/.test(id))byId.set(id,row);
 }
 if(month===taipeiDay().slice(0,7)){
  try{
   const todayRows=homeCatalogRows.length?homeCatalogRows:await requestHomeCatalogRows();
   for(const row of Array.isArray(todayRows)?todayRows:[]){
    const id=String(row?.video_id||'');
    if(/^[A-Za-z0-9_-]{11}$/.test(id))byId.set(id,row);
   }
  }catch{}
 }
 for(const [day,artifact] of Object.entries(payload.days)){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>taipeiDay())continue;
  const events=window.HOLOVIEWER_DIGEST_COLLAB?.deriveDigestCollabEvents(artifact,byId)||[];
  if(events.length)out.set(day,events);
 }
 digestCollabCalendarCache.set(month,out);
 return out;
}
async function loadDigestCollabDay(day){
 const api=window.HOLOVIEWER_DAILY_DIGEST;
 if(!api?.fetchMonthArtifact)return [];
 const month=day.slice(0,7),payload=await api.fetchMonthArtifact(month);
 const artifact=payload?.days?.[day];
 if(!artifact)return [];
 const metadata=await digestCollabMetadataForDay(day);
 await hydrateDigestCollabProfiles([metadata]);
 const events=window.HOLOVIEWER_DIGEST_COLLAB?.deriveDigestCollabEvents(artifact,metadata)||[];
 digestCollabArtifacts.set(day,artifact);
 digestCollabLoadedDays.add(day);
 digestCollabEventsByDay.set(day,events);
 return events;
}
function collabAgendaEventRow(event){
 const row=node('div',undefined,'collab-date-agenda-event');
 const copy=node('div',undefined,'collab-date-agenda-copy');
 copy.append(node('strong',String(event?.label||'多人連動')));
 copy.append(node('span',(Array.isArray(event?.streams)?event.streams.length:0)+' POV'));
 row.append(copy);
 return row;
}
function renderDigestCollabCalendarAgenda(available){
 const day=digestCollabCalendarPreviewDay;
 const label=$('collabDateSelectedLabel'),agenda=$('collabDateAgenda'),action=$('collabDateSelectedAction');
 if(!label||!agenda||!action)return;
 agenda.replaceChildren();
 if(!day){
  label.textContent='選擇有多人連動的日期';
  action.disabled=true;
  agenda.append(node('p','單擊日期可先預覽當天連動；雙擊可直接進入。','time-hub-empty'));
  return;
 }
 const events=available.get(day)||[];
 label.textContent=clientTopbarDate(day);
 action.disabled=!events.length;
 if(!events.length){
  agenda.append(node('p','這一天沒有可用的多人連動。','time-hub-empty'));
  return;
 }
 for(const event of events)agenda.append(collabAgendaEventRow(event));
}
async function applyDigestCollabCalendarDay(day){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return;
 digestCollabSelectedDay=day;
 await loadDigestCollabDay(day);
 renderDigestCollabResults();
 $('collabDateHub')?.close();
 $('collab-digest-recent')?.scrollIntoView({behavior:'smooth',block:'start'});
}
async function renderDigestCollabCalendar(){
 const grid=$('collabDateGrid'),label=$('collabMonthLabel'),next=$('collabMonthNext');
 if(!grid||!label)return;
 const month=digestCollabCalendarMonth||taipeiDay().slice(0,7);
 label.textContent=digestCollabMonthLabel(month);grid.replaceChildren();
 const available=await digestCollabEventsForMonth(month);
 const [year,monthNumber]=month.split('-').map(Number),first=new Date(Date.UTC(year,monthNumber-1,1,12)),start=first.getUTCDay(),days=new Date(Date.UTC(year,monthNumber,0,12)).getUTCDate();
 for(let slot=0;slot<42;slot++){
  const number=slot-start+1;
  if(number<1||number>days){grid.append(node('span',undefined,'daily-date-hub-day is-empty'));continue}
  const day=month+'-'+String(number).padStart(2,'0'),button=node('button',undefined,'daily-date-hub-day');
  button.type='button';button.append(node('strong',String(number),'daily-date-hub-day-number'));
  if(day===(digestCollabCalendarPreviewDay||digestCollabSelectedDay))button.classList.add('is-selected');
  const events=available.get(day)||[];
  if(events.length){
   button.classList.add('is-available');
   const mark=node('span',undefined,'daily-date-hub-day-mark collab-date-mark');
   const icon=node('span',undefined,'collab-shared-icon');
   icon.setAttribute('aria-hidden','true');
   mark.append(icon);button.append(mark);
   button.setAttribute('aria-label',day+'，'+events.length+' 個多人連動');
   button.onclick=()=>{
    digestCollabCalendarPreviewDay=day;
    renderDigestCollabCalendar();
   };
   button.ondblclick=event=>{
    event.preventDefault();
    void applyDigestCollabCalendarDay(day);
   };
  }else{
   button.disabled=true;button.classList.add('is-unavailable');button.setAttribute('aria-label',day+'，無多人連動');
  }
  grid.append(button);
 }
 if(next)next.disabled=month>=taipeiDay().slice(0,7);
 renderDigestCollabCalendarAgenda(available);
}
async function loadDigestCollabRecent(reset=false){
 if(digestCollabLoading)return;
 digestCollabLoading=true;
 const more=$('collab-digest-more');
 if(reset)resetDigestCollabRecent();
 try{
  await fillDigestCollabPending(DIGEST_COLLAB_BATCH_SIZE);
  const batch=digestCollabPendingDays.splice(0,DIGEST_COLLAB_BATCH_SIZE);
  const metadataByDay=new Map();
  for(const day of batch)metadataByDay.set(day,await digestCollabMetadataForDay(day));
  await hydrateDigestCollabProfiles([...metadataByDay.values()]);
  for(const day of batch){
   digestCollabLoadedDays.add(day);
   const artifact=digestCollabArtifacts.get(day);
   const metadata=metadataByDay.get(day)||new Map();
   const events=window.HOLOVIEWER_DIGEST_COLLAB?.deriveDigestCollabEvents(artifact,metadata)||[];
   digestCollabEventsByDay.set(day,events);
  }
  renderDigestCollabResults();
  if(more)more.hidden=digestCollabExhausted&&!digestCollabPendingDays.length;
 }catch(e){
  const empty=$('collab-digest-empty');
  if(empty){empty.hidden=false;empty.textContent='Daily Digest 近期連動暫時無法讀取。'}
  if(more)more.hidden=true;
 }finally{
  digestCollabLoading=false;
 }
}
async function loadCollab(){
 for(const id of ['collab-live','collab-upcoming','collab-ended']){
  const section=$(id);section.hidden=true;section.querySelector('.collab-event-grid').replaceChildren();
 }
 $('collab-empty').hidden=false;$('collab-empty').textContent='讀取多人連動中…';
 try{
  const data=await api('/v1/collab/live');
  setHomeCollabEvents(data);
  renderLiveCollabSections();
  $('collab-empty').hidden=homeCollabEvents.length>0;
  if(!homeCollabEvents.length)$('collab-empty').textContent='目前沒有偵測到可用的多人連動。';
 }catch(e){
  $('collab-empty').hidden=false;$('collab-empty').textContent='多人連動資料暫時無法讀取。';
 }
 await loadDigestCollabRecent(true);
}
$('collab-digest-more').onclick=()=>loadDigestCollabRecent(false);
$('collabSearch').addEventListener('input',()=>{renderLiveCollabSections();renderDigestCollabResults()});
$('collabCalendarTrigger').onclick=()=>{digestCollabCalendarMonth=(digestCollabSelectedDay||latestLoadedDigestCollabDay()||taipeiDay()).slice(0,7);digestCollabCalendarPreviewDay=digestCollabSelectedDay||latestLoadedDigestCollabDay()||'';renderDigestCollabCalendar().then(()=>$('collabDateHub').showModal()).catch(()=>{})};
$('collabMonthPrev').onclick=()=>{digestCollabCalendarMonth=digestCollabShiftMonth(digestCollabCalendarMonth,-1);digestCollabCalendarPreviewDay='';renderDigestCollabCalendar().catch(()=>{})};
$('collabMonthNext').onclick=()=>{if(digestCollabCalendarMonth<taipeiDay().slice(0,7)){digestCollabCalendarMonth=digestCollabShiftMonth(digestCollabCalendarMonth,1);digestCollabCalendarPreviewDay='';renderDigestCollabCalendar().catch(()=>{})}};
function clearDigestCollabDayFilter(){
 digestCollabSelectedDay='';
 renderDigestCollabResults();
}
$('collabDateLatest').onclick=()=>{clearDigestCollabDayFilter();$('collabDateHub').close()};
$('collabDateSelectedAction').onclick=()=>{if(digestCollabCalendarPreviewDay)void applyDigestCollabCalendarDay(digestCollabCalendarPreviewDay)};
$('collabClearDate').onclick=()=>clearDigestCollabDayFilter();
$('collabDateClose').onclick=()=>$('collabDateHub').close();
$('collabDateHub').addEventListener('click',event=>{if(event.target===$('collabDateHub'))$('collabDateHub').close()});

let pttLastGoodCount=0,pttLastGoodDay='',pttCarryLoadedFor='',pttLoadInFlight=false,pttFollowing=true,pttProgrammatic=false;
function pttAtBottom(){
 const list=$('ptt-list');
 return list.scrollHeight-list.scrollTop-list.clientHeight<48;
}
function pttToLatest(force=false){
 const list=$('ptt-list');
 if(!force&&!pttFollowing)return;
 pttProgrammatic=true;list.scrollTop=list.scrollHeight;
 requestAnimationFrame(()=>requestAnimationFrame(()=>{pttProgrammatic=false}));
 $('ptt-newest').hidden=true;
}
function pttRow(row){
 const push=node('div',undefined,'push');
 push.dataset.pushId=String(row.push_id||row.aid+':'+row.source_line);
 const kind=String(row.kind||'→');
 const kindEl=node('div',kind,'ptt-push-kind '+(kind==='噓'?'kind-boo':kind==='→'?'kind-arrow':''));
 const meta=node('div',undefined,'ptt-push-meta');
 const when=new Date(String(row.occurred_at||''));
 if(Number.isFinite(when.getTime())){
  const label=new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hour12:false}).format(when);
  meta.append(node('time',label,'ptt-push-time'));
 }
 if(Number.isInteger(row.floor)&&row.floor>0)meta.append(node('span',row.floor+'樓','ptt-push-floor'));
 const body=node('div',undefined,'ptt-push-body');
 body.append(node('span',String(row.author||'unknown')+':','ptt-push-author'));
 body.append(node('span',String(row.content||''),'ptt-push-content'));
 push.append(kindEl,meta,body);
 if(row.source_url){
  push.title='點兩下開啟 PTT 原文';
  push.ondblclick=()=>window.open(String(row.source_url),'_blank','noopener,noreferrer');
 }
 return push;
}
function pttApplyFloorPreference(show){
 document.body.classList.toggle('ptt-floor-hidden',!show);
 $('ptt-show-floor').checked=show;
 try{localStorage.setItem('holoviewer-ptt-show-floor',String(Boolean(show)))}catch{}
}
function pttInitControls(){
 const list=$('ptt-list'),latest=$('ptt-newest');
 let show=true;try{show=localStorage.getItem('holoviewer-ptt-show-floor')!=='false'}catch{}
 pttApplyFloorPreference(show);
 latest.onclick=()=>{pttFollowing=true;pttToLatest(true)};
 list.addEventListener('wheel',event=>{
  if(event.deltaY<0)pttFollowing=false;
  else if(event.deltaY>0&&pttAtBottom())pttFollowing=true;
 },{passive:true});
 list.addEventListener('scroll',()=>{
  if(pttProgrammatic)return;
  pttFollowing=pttAtBottom();
  latest.hidden=pttFollowing;
 },{passive:true});
 $('ptt-show-floor').onchange=()=>pttApplyFloorPreference($('ptt-show-floor').checked);
}

const PTT_CARRY_CACHE_KEY='holoviewer-ptt-carry-v1';
const PTT_HISTORY_PAGE_LIMIT=200;
const PTT_HISTORY_PAGE_CAP=100;
function readPttCarryCache(day){
 try{
  const cached=JSON.parse(sessionStorage.getItem(PTT_CARRY_CACHE_KEY)||'null');
  return cached?.day===day&&Array.isArray(cached.rows)?cached.rows:[];
 }catch{return []}
}
function writePttCarryCache(day,rows){
 try{sessionStorage.setItem(PTT_CARRY_CACHE_KEY,JSON.stringify({day,rows:rows.slice(-1000)}))}catch{}
}
async function loadPttHistoryTail(day){
 const cached=readPttCarryCache(day);
 if(cached.length)return cached.slice(-1000);
 const tail=[],seenCheckpoints=new Set();
 let after='',pages=0,lastEnvelope=null;
 while(pages<PTT_HISTORY_PAGE_CAP){
  const path='/v1/ptt/history?day='+encodeURIComponent(day)+'&limit='+PTT_HISTORY_PAGE_LIMIT+
   (after?'&after='+encodeURIComponent(after):'');
  const data=await api(path);
  if(data?.schema_version!=='public-consumer-v1'||!Array.isArray(data.pushes)||
     !data.page||typeof data.page.has_more!=='boolean')throw new Error('PTT history carry 格式錯誤');
  lastEnvelope=data;pages+=1;
  for(const row of data.pushes){
   if(!row||typeof row.content!=='string')continue;
   tail.push(row);
   if(tail.length>1000)tail.shift();
  }
  if(!data.page.has_more)break;
  const next=String(data.page.next_checkpoint||'');
  if(!next||seenCheckpoints.has(next))throw new Error('PTT history carry continuation 無法前進');
  seenCheckpoints.add(next);after=next;
 }
 if(lastEnvelope?.page?.has_more)throw new Error('PTT history carry 超過安全分頁上限');
 writePttCarryCache(day,tail);
 return tail;
}

async function loadPtt(){
 if(pttLoadInFlight)return;
 const today=taipeiDay();
 const meta=$('ptt-today-meta'),list=$('ptt-list'),empty=$('ptt-empty'),latest=$('ptt-newest');
 if(!pttLastGoodCount){
  meta.textContent=today.replaceAll('-','/')+' · 讀取中 · 純 PTT 閱讀';
  empty.hidden=false;empty.textContent='讀取今日 PTT 推文中…';
 }
 if(!config.apiBase){
  meta.textContent=today.replaceAll('-','/')+' · API 未設定 · 純 PTT 閱讀';
  if(!pttLastGoodCount){empty.hidden=false;empty.textContent='PTT 正式 API 尚未接通。'}
  return;
 }
 pttLoadInFlight=true;
 try{
  let carryRows=[];
  if(!pttLastGoodCount&&pttCarryLoadedFor!==today){
   pttCarryLoadedFor=today;
   const previous=shiftDay(today,-1);
   carryRows=await loadPttHistoryTail(previous).catch(()=>[]);
  }
  const data=await api('/v1/ptt/today?day='+encodeURIComponent(today)+'&limit=300');
  if(data?.schema_version!=='public-consumer-v1'||!Array.isArray(data.pushes))throw Error('資料格式錯誤');
  let pushes=data.pushes;
  if(!pttLastGoodCount&&data.page?.has_more){
   const recent=await api('/v1/ptt/recent?limit=1000').catch(()=>null);
   if(recent?.schema_version==='public-consumer-v1'&&Array.isArray(recent.pushes)&&
      recent.window?.taipei_days?.at(-1)===today&&recent.pushes.length>=pushes.length){
    carryRows=[];
    pushes=recent.pushes;
   }
  }
  const todayRows=pushes.filter(row=>row&&typeof row.content==='string');
  const seenRows=new Set();
  const rows=[...carryRows,...todayRows].filter(row=>{
   const key=String(row.push_id||row.aid+':'+row.source_line);
   if(seenRows.has(key))return false;seenRows.add(key);return true;
  }).slice(-1000);
  const wasEmpty=!pttLastGoodCount;
  const nearBottom=pttFollowing||pttAtBottom();
  const previousScroll=list.scrollTop;
  if(wasEmpty){
   const frag=document.createDocumentFragment();
   rows.forEach(row=>frag.append(pttRow(row)));
   list.replaceChildren(frag);
  }else{
   const seen=new Set([...list.children].map(el=>el.dataset.pushId));
   for(const row of rows){
    const key=String(row.push_id||row.aid+':'+row.source_line);
    if(!seen.has(key)){list.append(pttRow(row));seen.add(key)}
   }
   while(list.children.length>1000)list.firstElementChild?.remove();
  }
  pttLastGoodCount=list.children.length;pttLastGoodDay=today;
  const freshness=String(data.freshness?.status||'unknown');
  const freshnessLabel=freshness==='fresh'?'即時':freshness==='stale'?'資料稍舊':'狀態未知';
  meta.textContent=today.replaceAll('-','/')+' · '+pttLastGoodCount+' 則推文 · '+freshnessLabel+' · 純 PTT 閱讀';
  list.hidden=!pttLastGoodCount;empty.hidden=Boolean(pttLastGoodCount);
  if(!pttLastGoodCount)empty.textContent='目前沒有今天的推文。';
  if(pttLastGoodCount){
   if(wasEmpty||nearBottom){pttFollowing=true;requestAnimationFrame(()=>requestAnimationFrame(()=>pttToLatest(true)))}
   else{list.scrollTop=previousScroll;latest.hidden=false}
  }
 }catch(e){
  meta.textContent=today.replaceAll('-','/')+' · 後端暫未就緒 · 60 秒後重試 · 純 PTT 閱讀';
  if(!pttLastGoodCount){
   list.hidden=true;empty.hidden=false;latest.hidden=true;
   empty.textContent='今日 PTT 後端資料暫未就緒；頁面會每 60 秒自動重試。';
  }
 }finally{pttLoadInFlight=false}
}
pttInitControls();
document.querySelectorAll('#homeDynamic .stream-filter-button').forEach(button=>button.addEventListener('click',()=>setHomeFilter(button.dataset.filter)));
window.addEventListener('storage',event=>{if(event.key===HOME_FILTER_KEY){applyHomeFilter();applyCustomLibraryFilter()}});
$('historyMultiClear').onclick=()=>{selectedHomeVideos.clear();homeSelection()};
$('historyMultiWatch').onclick=()=>{const ids=[...selectedHomeVideos];if(!ids.length)return;openStandaloneViewer(ids,{vodWindows:historyVodWindows,pttMode:'video'})};
$('multiClear').onclick=()=>{selectedHomeVideos.clear();homeSelection()};
$('multiWatch').onclick=()=>{const ids=[...selectedHomeVideos];if(!ids.length)return;openStandaloneViewer(ids)};
$('ptt-refresh').onclick=event=>{event.preventDefault();loadPtt()};
$('ptt-focus').onclick=event=>{event.preventDefault();route($('ptt').classList.contains('active')&&document.body.classList.contains('ptt-focus-mode')?'ptt':'ptt-focus')};
document.querySelectorAll('[data-page-link]').forEach(link=>link.addEventListener('click',event=>{event.preventDefault();route(link.dataset.pageLink)}));
let customCatalogCache=null;
const customHistoryCache=new Map();
function customLibraryFilter(){return homeFilter()}
function applyCustomLibraryFilter(value=customLibraryFilter()){
 document.querySelectorAll('#custom-live-picker .live-picker-item,#custom-history-picker .live-picker-item').forEach(card=>{
  card.hidden=value!=='all'&&card.dataset.group!==value;
 });
 document.querySelectorAll('[data-custom-filter]').forEach(button=>{
  button.classList.toggle('active',button.dataset.customFilter===value);
 });
 const liveBox=$('custom-live-picker'),historyBox=$('custom-history-picker');
 const liveVisible=[...liveBox.children].some(card=>!card.hidden);
 const historyVisible=[...historyBox.children].some(card=>!card.hidden);
 if(liveBox.children.length)$('custom-live-empty').hidden=liveVisible;
 if(historyBox.children.length)$('custom-history-empty').hidden=historyVisible;
}
function setCustomLibraryFilter(value){
 if(!HOME_FILTERS.has(value))return;
 setHomeFilter(value);
 applyCustomLibraryFilter(value);
}
let customHistoryLoadInFlight=false;
function customHistoryBounds(){
 const today=taipeiDay();
 return {earliest:shiftDay(today,-30),latest:today};
}
function customHistoryDateValid(day){
 const b=customHistoryBounds();
 return /^\d{4}-\d{2}-\d{2}$/.test(day)&&day>=b.earliest&&day<=b.latest;
}
async function loadCustomLibrary(){
 try{
  if(customCatalogCache===null){
   const data=await api('/v1/catalog/today');
   if(!Array.isArray(data.streams||data.items))throw Error('資料格式錯誤');
   customCatalogCache=data.streams||data.items;
  }
  window.hvCustomCatalog?.(customCatalogCache);
 }catch(e){
  $('custom-live-empty').textContent='無法讀取目前直播：'+e.message;
  $('custom-live-empty').hidden=false;
 }
}
async function loadCustomHistory(day){
 if(customHistoryLoadInFlight)return;
 const bounds=customHistoryBounds();
 const input=$('customHistoryDate');
 input.min=bounds.earliest;input.max=bounds.latest;
 const selected=customHistoryDateValid(day)?day:(customHistoryDateValid(input.value)?input.value:bounds.latest);
 input.value=selected;
 const empty=$('custom-history-empty');
 if(customHistoryCache.has(selected)){
  window.hvCustomHistory?.(customHistoryCache.get(selected),selected);
  return;
 }
 customHistoryLoadInFlight=true;
 empty.hidden=false;empty.textContent='讀取 '+selected.replaceAll('-','/')+' 歷史影片中…';
 try{
  let rows;
  if(selected===taipeiDay()){
   if(customCatalogCache===null){
    const data=await api('/v1/catalog/today');
    if(!Array.isArray(data.streams||data.items))throw Error('資料格式錯誤');
    customCatalogCache=data.streams||data.items;
   }
   rows=homeBuckets(customCatalogCache).ended;
  }else{
   const data=await api('/v1/history?day='+encodeURIComponent(selected)+'&limit=50&offset=0');
   if(!Array.isArray(data.items))throw Error('資料格式錯誤');
   rows=data.items;
  }
  customHistoryCache.set(selected,rows);
  window.hvCustomHistory?.(rows,selected);
 }catch(e){
  empty.hidden=false;empty.textContent='無法讀取歷史影片：'+e.message;
 }finally{customHistoryLoadInFlight=false}
}
function sessionMute(iframe,mute){
 if(!iframe?.contentWindow)return;
 iframe.contentWindow.postMessage(JSON.stringify({event:'command',func:mute?'mute':'unMute',args:[]}), ytEmbedOrigin());
}
const viewing={ids:[],layout:'auto',primary:0,audio:0,ptt:'video'};
const viewerPttPanel=$('custom-session-ptt-panel');
// 4174 watching controls — preserve mounted YouTube iframe instances.
let watchMode='single';
function refreshWatchMode(){
 const single=watchMode==='single';
 $('watchSingleMode').setAttribute('aria-pressed',String(single));
 $('watchMultiMode').setAttribute('aria-pressed',String(!single));
 $('watchModeToggle').setAttribute('aria-checked',String(!single));
 document.body.classList.toggle('watch-multi',!single);
 refreshWatchRail();
}
function setWatchMode(next){watchMode=next;refreshWatchMode();$('session-status').textContent=next==='single'?'已切換至單人模式：點頭像替換直播':'已切換至多人模式：點頭像新增視角'}
$('watchSingleMode').onclick=()=>setWatchMode('single');
$('watchMultiMode').onclick=()=>setWatchMode('multi');
$('watchModeToggle').onclick=()=>setWatchMode(watchMode==='single'?'multi':'single');
$('watchSettings').onclick=()=>{
 const open=document.body.classList.toggle('settings-open');
 $('watchSettings').setAttribute('aria-expanded',String(open));
};
$('watchImmersive').onclick=()=>$('customImmerse').click();
function syncWatchImmersive(){
 $('watchImmersive').textContent=document.body.classList.contains('custom-immersive')?'退出沉浸模式':'沉浸模式';
}
new MutationObserver(syncWatchImmersive).observe(document.body,{attributes:true,attributeFilter:['class']});
function youtubeCommand(iframe,command,args=[]){
 // YouTube documented iframe postMessage player API: no iframe recreation.
 if(!iframe?.contentWindow)return;
 iframe.contentWindow.postMessage(JSON.stringify({event:'command',func:command,args}),ytEmbedOrigin());
}
// 4174-style linked play/pause. Player state is accepted only from the
// specific mounted YouTube iframe; no polling, guessed seek offsets or reloads.
const ytOrigins=new Set(['https://www.youtube-nocookie.com','https://www.youtube.com']);
const linkedEchoUntil=new WeakMap();
// Pinned 4174 verified-timeline engine. It stays dormant unless the session
// caller supplies a complete, explicitly verified start-time map.
const viewerTimeline=new Map();
let verifiedTimelineStarts=new Map();
function verifiedTimelineComplete(){
 return viewing.ids.length>1&&viewing.ids.every(id=>Number.isFinite(verifiedTimelineStarts.get(id)));
}
function timelineSeconds(iframe){
 const state=viewerTimeline.get(iframe);
 return state&&Number.isFinite(state.currentTime)?Math.max(0,state.currentTime):NaN;
}
function alignVerifiedFollower(iframe,origin){
 if(!verifiedTimelineComplete()||iframe===origin)return true;
 const iframes=[...$('stage').querySelectorAll('.player-card iframe')];
 const followerIndex=iframes.indexOf(iframe),masterIndex=iframes.indexOf(origin);
 if(followerIndex<0||masterIndex<0)return false;
 const masterNow=timelineSeconds(origin),followerNow=timelineSeconds(iframe);
 if(!Number.isFinite(masterNow)||!Number.isFinite(followerNow))return false;
 const expected=verifiedTimelineStarts.get(viewing.ids[masterIndex])+masterNow-verifiedTimelineStarts.get(viewing.ids[followerIndex]);
 if(expected<0)return false;
 const duration=viewerTimeline.get(iframe)?.duration;
 if(Number.isFinite(duration)&&duration>0&&expected>=duration)return false;
 if(Math.abs(followerNow-expected)>.8)youtubeCommand(iframe,'seekTo',[expected,true]);
 return true;
}
function registerViewerPlayer(iframe){
 if(!iframe?.contentWindow)return;
 iframe.contentWindow.postMessage(JSON.stringify({event:'listening',id:String(iframe.closest('.player-card')?.dataset.index||'0')}),ytEmbedOrigin());
}
function linkedPlayPause(event){
 if(!$('syncPlayback').checked||!$('custom-session').classList.contains('active'))return;
 if(!ytOrigins.has(event.origin)||typeof event.data!=='string')return;
 let data;try{data=JSON.parse(event.data)}catch{return}
 const iframes=[...$('stage').querySelectorAll('.player-card iframe')];
 const source=iframes.find(iframe=>iframe.contentWindow===event.source);
 if(data?.event==='infoDelivery'&&source&&data.info&&typeof data.info==='object'){
  const previous=viewerTimeline.get(source)||{};
  viewerTimeline.set(source,{
   currentTime:typeof data.info.currentTime==='number'&&Number.isFinite(data.info.currentTime)?data.info.currentTime:previous.currentTime,
   duration:typeof data.info.duration==='number'&&Number.isFinite(data.info.duration)?data.info.duration:previous.duration
  });
  return;
 }
 if(!data||data.event!=='onStateChange'||![1,2].includes(data.info))return;
 const origin=source;
 if(!origin||Date.now()<(linkedEchoUntil.get(origin)||0))return;
 const command=data.info===1?'playVideo':'pauseVideo';
 for(const iframe of iframes){
  if(iframe===origin)continue;
  if(data.info===1&&verifiedTimelineComplete()&&!alignVerifiedFollower(iframe,origin)){
   linkedEchoUntil.set(iframe,Date.now()+1000);
   youtubeCommand(iframe,'pauseVideo');
   continue;
  }
  linkedEchoUntil.set(iframe,Date.now()+1000);
  youtubeCommand(iframe,command);
 }
}
window.addEventListener('message',linkedPlayPause);

function globalVolume(value){
 const volume=Math.max(0,Math.min(100,Number(value)||0));
 $('globalVolume').value=String(volume);$('immersiveGlobalVolume').value=String(volume);
 $('globalVolumeValue').textContent=volume+'%';$('immersiveGlobalVolumeValue').textContent=volume+'%';
 $('stage').querySelectorAll('iframe').forEach(iframe=>youtubeCommand(iframe,'setVolume',[volume]));
}
$('globalVolume').oninput=event=>globalVolume(event.target.value);
$('immersiveGlobalVolume').oninput=event=>globalVolume(event.target.value);
$('playAll').onclick=()=>$('stage').querySelectorAll('iframe').forEach(iframe=>youtubeCommand(iframe,'playVideo'));
$('pauseAll').onclick=()=>$('stage').querySelectorAll('iframe').forEach(iframe=>youtubeCommand(iframe,'pauseVideo'));
$('videoHeight').oninput=event=>{
 const px=Math.max(360,Math.min(1000,Number(event.target.value)||1000));
 document.querySelector('.custom-player-column').style.setProperty('--custom-video-height',px+'px');
 $('videoHeightValue').textContent=px+'px';
};
$('audioFollowFocus').onchange=()=>{if($('audioFollowFocus').checked){viewing.audio=viewing.primary;sessionAudio()}};
// The pinned 4174 focus carousel rotates the primary view every 10–60 seconds.
// Use animation frames rather than background polling; all mounted players persist.
let focusCarouselFrame=0,focusCarouselDeadline=0;
let focusCarouselSeconds=10;
function stopFocusCarousel(){
 if(focusCarouselFrame)cancelAnimationFrame(focusCarouselFrame);
 focusCarouselFrame=0;focusCarouselDeadline=0;
 $('focusCarousel').classList.remove('active');
 $('focusCarousel').setAttribute('aria-pressed','false');
 $('focusCarousel').textContent='輪播 '+focusCarouselSeconds+'s';
}
window.hvStopFocusCarousel=stopFocusCarousel;
function focusCarouselTick(now){
 if(!focusCarouselFrame)return;
 if(document.hidden||!$('custom-session').classList.contains('active')||viewing.ids.length<2){
  stopFocusCarousel();return;
 }
 if(now>=focusCarouselDeadline){
  setViewerPrimary((viewing.primary+1)%viewing.ids.length,true);
  focusCarouselDeadline=now+focusCarouselSeconds*1000;
 }
 focusCarouselFrame=requestAnimationFrame(focusCarouselTick);
}
function startFocusCarousel(){
 if(viewing.ids.length<2)return;
 stopFocusCarousel();
 $('audioFollowFocus').checked=true;
 setViewerPrimary(viewing.primary,true);
 $('focusCarousel').classList.add('active');
 $('focusCarousel').setAttribute('aria-pressed','true');
 $('focusCarousel').textContent='停止輪播';
 focusCarouselDeadline=performance.now()+focusCarouselSeconds*1000;
 focusCarouselFrame=requestAnimationFrame(focusCarouselTick);
}
$('focusCarousel').onclick=()=>{
 if(focusCarouselFrame)stopFocusCarousel();else startFocusCarousel();
};
$('focusCarouselInterval').oninput=()=>{
 focusCarouselSeconds=Math.max(10,Math.min(60,Number($('focusCarouselInterval').value)||10));
 $('focusCarouselIntervalOutput').textContent=focusCarouselSeconds+' 秒';
 if(focusCarouselFrame)focusCarouselDeadline=performance.now()+focusCarouselSeconds*1000;
 else $('focusCarousel').textContent='輪播 '+focusCarouselSeconds+'s';
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopFocusCarousel()});
window.addEventListener('pagehide',stopFocusCarousel);
function setViewerPrimary(index,fromCarousel=false){
 if(!fromCarousel)stopFocusCarousel();
 if(!Number.isInteger(index)||index<0||index>=viewing.ids.length)return;
 // Original 4174 primary selection is also the target for single-mode rail replacement.
 replacementTarget=index;
 viewing.primary=index;
 // Accepted 4174 setPrimary() selects primary geometry, not merely a badge.
 viewing.layout='primary';
 if($('audioFollowFocus').checked){viewing.audio=index;sessionAudio()}
 sessionLayout();
}
function renderFocusChoices(){
 const box=$('focusChoices');box.replaceChildren();
 viewing.ids.forEach((id,index)=>{
  const button=node('button','Focus '+String.fromCharCode(65+index));button.type='button';
  button.dataset.focusIndex=String(index);button.classList.toggle('active',index===viewing.primary);
  button.onclick=()=>setViewerPrimary(index);
  box.append(button);
 });
}


function makeWatchCard(id,index){
 const card=node('div',undefined,'player-card');card.dataset.index=String(index);
 const wrap=node('div',undefined,'video-wrap');const player=frame(id);wrap.append(player);card.append(wrap);
 const controls=node('div',undefined,'player-controls');const copy=node('div');copy.append(node('div','影片 '+(index+1),'player-label'));
 const actions=node('div',undefined,'player-actions');const primary=node('button','主視角','master');primary.type='button';
 primary.onclick=()=>setViewerPrimary(index);
 const youtube=node('a','YouTube ↗','player-youtube-link');youtube.href='https://www.youtube.com/watch?v='+id;youtube.target='_blank';youtube.rel='noopener noreferrer';
 actions.append(primary,youtube);controls.append(copy,actions);card.append(controls);
 player.addEventListener('load',()=>{registerViewerPlayer(player);sessionMute(player,index!==viewing.audio);globalVolume($('globalVolume').value)});
 return card;
}
let replacementTarget=0;
function refreshWatchRail(){
 const ids=new Set(viewing.ids);
 document.querySelectorAll('.live-channel-rail-item[data-live-video-id]').forEach(link=>{
  link.hidden=(homeFilter()!=='all'&&link.dataset.group!==homeFilter())||(watchMode==='multi'&&ids.has(link.dataset.liveVideoId));
 });
}
function selectWatchRailVideo(id,title){
 if(!/^[A-Za-z0-9_-]{11}$/.test(id)||!viewing.ids.length)return;
 if(watchMode==='multi'){
  if(viewing.ids.includes(id))return;
  const index=viewing.ids.length;viewing.ids.push(id);verifiedTimelineStarts.delete(id);if(viewing.ids.length>1)$('syncPlayback').checked=true;
  $('stage').append(makeWatchCard(id,index));
  const option=node('option',String(index+1)+' · '+id);option.value=String(index);$('session-audio').append(option);
  renderFocusChoices();sessionLayout();sessionAudio();refreshWatchRail();
  $('session-status').textContent='已新增視角 '+String.fromCharCode(65+index)+'：'+title;
  return;
 }
 const index=viewing.ids.length===1?0:Math.min(replacementTarget,viewing.ids.length-1);
 if(viewing.ids[index]===id||viewing.ids.some((v,i)=>i!==index&&v===id))return;
 viewing.ids[index]=id;verifiedTimelineStarts.delete(id);
 const card=$('stage').querySelectorAll('.player-card')[index];if(!card)return;
 const iframe=card.querySelector('iframe');if(!iframe)return;
 // Only the replaced player may navigate. Other iframes stay mounted and playing.
 viewerTimeline.delete(iframe);
 iframe.src=youtubeEmbedUrl(id);
 card.querySelector('.player-label').textContent=title;
 card.querySelector('.player-youtube-link').href='https://www.youtube.com/watch?v='+id;
 const option=$('session-audio').options[index];if(option)option.textContent=String(index+1)+' · '+id;
 renderFocusChoices();sessionLayout();refreshWatchRail();
 $('session-status').textContent='已切換視角 '+String.fromCharCode(65+index)+'：'+title;
}

function sessionLayout(){
 const stage=$('stage');const n=viewing.ids.length;
 stage.style.setProperty('--columns',String(viewing.layout==='equal'?Math.max(1,Math.ceil(Math.sqrt(n))):viewing.layout==='primary'&&n>1?2:Math.max(1,Math.ceil(Math.sqrt(n)))));
 document.body.classList.toggle('layout-primary',viewing.layout==='primary'&&$('custom-session').classList.contains('active'));
 stage.querySelectorAll('.player-card').forEach((el,i)=>{
  el.classList.toggle('primary',i===viewing.primary);
  el.classList.toggle('replacement-target',i===replacementTarget);
  const button=el.querySelector('.master');
  if(button)button.setAttribute('aria-pressed',String(i===viewing.primary));
 });
 document.querySelectorAll('[data-session-layout]').forEach(btn=>btn.classList.toggle('active',btn.dataset.sessionLayout===viewing.layout));
 $('focusChoices').querySelectorAll('[data-focus-index]').forEach(btn=>btn.classList.toggle('active',Number(btn.dataset.focusIndex)===viewing.primary));
}
function sessionAudio(){
 const sel=$('session-audio');sel.value=String(viewing.audio);
 $('stage').querySelectorAll('.player-card iframe').forEach((el,i)=>sessionMute(el,i!==viewing.audio));
}
window.hvOpenCustomSession=function(ids,opts={}){
 const clean=[...new Set(ids.map(id=>videoId(String(id||''))).filter(Boolean))];
 if(!clean.length)return;
 const savedSession={ids:clean,layout:opts.layout||'auto',ptt:opts.ptt||'video',primary:opts.primary||0,audio:opts.audio||0};
 if(typeof opts.collabPollUrl==='string'&&opts.collabPollUrl)savedSession.collabPollUrl=opts.collabPollUrl;
 if(typeof opts.collabLabel==='string'&&opts.collabLabel)savedSession.collabLabel=opts.collabLabel;
 if(opts.verifiedTimelineStarts&&typeof opts.verifiedTimelineStarts==='object')savedSession.verifiedTimelineStarts=opts.verifiedTimelineStarts;
 if(Array.isArray(opts.streamMetadata)&&opts.streamMetadata.length)savedSession.streamMetadata=opts.streamMetadata;
 try{sessionStorage.setItem('hvCustomViewing',JSON.stringify(savedSession));}catch{}
 viewing.ids=clean;
 viewing.ptt=opts.ptt==='live'?'live':'video';
 viewing.layout=['auto','equal','primary'].includes(opts.layout)?opts.layout:'auto';
 viewing.primary=Math.max(0,Math.min(clean.length-1,Number(opts.primary)||0));
 viewing.audio=Math.max(0,Math.min(clean.length-1,Number(opts.audio)||0));
 replacementTarget=0;
 watchMode=clean.length>1?'multi':'single';

 const section=$('custom-session');
 if(typeof window.render4174SharedViewerDOM!=='function'||typeof window.mount4174SharedViewer!=='function'){
  section.replaceChildren(Object.assign(document.createElement('p'),{className:'form-error',textContent:'4174 viewer transplant assets failed to load.'}));
  route('custom-session');
  return;
 }
 section.replaceChildren(window.render4174SharedViewerDOM(viewing.ptt==='live'));
 route('custom-session');

 const streamMetadata=new Map([...document.querySelectorAll('.live-channel-rail-item[data-live-video-id]')].map(item=>[
  item.dataset.liveVideoId,
  {label:item.dataset.title||item.dataset.channel||item.dataset.liveVideoId,channelId:item.dataset.channelId||item.dataset.channel||''}
 ]));
 const collabMetadata=new Map((Array.isArray(opts.streamMetadata)?opts.streamMetadata:[])
  .filter(x=>x&&clean.includes(x.videoId)).map(x=>[x.videoId,x]));
 const streams=clean.map((id,index)=>{
  const meta=collabMetadata.get(id)||streamMetadata.get(id)||{};
  return {videoId:id,label:meta.label||('Stream '+(index+1)),channelId:meta.channelId||''};
 });
 window.mount4174SharedViewer({
  streams,
  layout:viewing.layout,
  primaryIndex:viewing.primary,
  audioMasterIndex:viewing.audio,
  singlePttKind:viewing.ptt==='live'?'live':'',
  translationA:[],
  translationB:[],
  verifiedTimelineStarts:opts.verifiedTimelineStarts&&typeof opts.verifiedTimelineStarts==='object'?opts.verifiedTimelineStarts:{},
  manualTimelineStarts:{},
  collabPollUrl:typeof opts.collabPollUrl==='string'?opts.collabPollUrl:'',
  collabLabel:typeof opts.collabLabel==='string'?opts.collabLabel:''
 });
};
$('session-audio').onchange=()=>{viewing.audio=Number($('session-audio').value)||0;sessionAudio()};
document.querySelectorAll('[data-session-layout]').forEach(btn=>btn.onclick=()=>{viewing.layout=btn.dataset.sessionLayout;sessionLayout()});
function navigateSidebarLink(event,destination){
 if(destination==='ptt'||destination==='music'){
  // PTT and Music (/m) are standalone routes. Allow the browser to navigate
  // normally so the SPA does not intercept or swallow the click.
  if(event.detail>0)event.currentTarget.blur();
  return;
 }
 event.preventDefault();route(destination,{pushHistory:true});
 // Pointer clicks must not leave :focus-within latched after SPA navigation.
 // Keep keyboard focus for accessible navigation and rail expansion.
 if(event.detail>0)event.currentTarget.blur();
}
document.querySelectorAll('[data-home-quick]').forEach(link=>link.addEventListener('click',event=>navigateSidebarLink(event,link.dataset.homeQuick)));
document.querySelectorAll('[data-route]').forEach(link=>link.addEventListener('click',event=>navigateSidebarLink(event,link.dataset.route)));
document.querySelectorAll('[data-mobile-route]').forEach(link=>link.addEventListener('click',event=>navigateSidebarLink(event,link.dataset.mobileRoute)));
document.querySelectorAll('[data-mobile-dock-route]').forEach(link=>link.addEventListener('click',event=>navigateSidebarLink(event,link.dataset.mobileDockRoute)));document.querySelectorAll('.rail-brand,.mobile-top-brand').forEach(link=>link.addEventListener('click',event=>navigateSidebarLink(event,'home')));$('mobileNavButton').onclick=()=>{const opening=$('mobileNav').hidden;$('mobileNav').hidden=!opening;$('mobileNavButton').setAttribute('aria-expanded',String(opening))};{
 const params=new URLSearchParams(location.search);
 const requested=params.get('date');
 $('historyDate').value=historyDateValid(requested)?requested:historyBounds().latest;
 $('historySearch').value=params.get('q')||'';
 historySubtitleDiscoveryEnabled=params.get(HISTORY_SUBTITLE_DISCOVERY_PARAM)===HISTORY_SUBTITLE_DISCOVERY_VALUE;
 historySubtitleFilterEnabled=!historySubtitleDiscoveryEnabled&&params.get(HISTORY_SUBTITLE_PARAM)===HISTORY_SUBTITLE_VALUE;
 renderHistorySubtitleControls();
 $('historySubtitleDiscovery').addEventListener('click',()=>{
  if(historySubtitleIndexState==='unavailable')return;
  const active=historySubtitleConstraintEnabled();
  historySubtitleDiscoveryEnabled=!active;
  historySubtitleFilterEnabled=false;state.offset=0;historyChannelSelection.clear();historyChannelFacetContext='';resetHistoryDiscoveryTarget();
  history.pushState(null,'',historyStateUrl($('historyDate').value,historyQuery()));
  loadHistory();
 });
 $('historyDate').addEventListener('change',event=>{if(historyDateValid(event.target.value)){historySubtitleDiscoveryEnabled=false;historySubtitleFilterEnabled=false;resetHistoryDiscoveryTarget();state.offset=0;loadHistory()}});
 $('historyPrevDay').onclick=()=>historySetDay(shiftDay($('historyDate').value,-1));
 $('historyNextDay').onclick=()=>historySetDay(shiftDay($('historyDate').value,1));
 $('historyYesterday').onclick=()=>historySetDay(historyBounds().latest);
 $('historySearch').addEventListener('keydown',event=>{
  if(event.isComposing||event.keyCode===229)return;
  if(event.key!=='Enter')return;
  event.preventDefault();
  state.offset=0;resetHistoryDiscoveryTarget();
  loadHistory();
 });
 $('historySearch').addEventListener('input',event=>{
  if(String(event.target.value||'').trim())return;
  state.offset=0;historySubtitleFilterEnabled=false;resetHistoryDiscoveryTarget();
  loadHistory();
 });
}
window.addEventListener('popstate',()=>{
 const p=location.pathname;
 const targetRoute=p==='/history'?'history':p==='/custom-view'?'single':p==='/collab'?'multi':p==='/watchalong'?'watchalong':'home';
 if(targetRoute==='history'){
  const params=new URLSearchParams(location.search),requested=params.get('date');
  $('historyDate').value=historyDateValid(requested)?requested:historyBounds().latest;
  $('historySearch').value=params.get('q')||'';
  historySubtitleDiscoveryEnabled=params.get(HISTORY_SUBTITLE_DISCOVERY_PARAM)===HISTORY_SUBTITLE_DISCOVERY_VALUE;
  historySubtitleFilterEnabled=!historySubtitleDiscoveryEnabled&&params.get(HISTORY_SUBTITLE_PARAM)===HISTORY_SUBTITLE_VALUE;
  renderHistorySubtitleControls();
  state.offset=0;historyChannelSelection.clear();historyChannelFacetContext='';resetHistoryDiscoveryTarget();
 }
 route(targetRoute,{skipHistory:true});
});
renderMulti();
const hashRoute=location.hash.substring(1).split('?')[0];
const pathRoute=location.pathname==='/history'?'history':
 location.pathname==='/ptt-today'?(new URLSearchParams(location.search).get('focus')==='1'?'ptt-focus':'ptt'):
 location.pathname==='/custom-view'?(hashRoute==='custom-session'?'custom-session':'single'):
 location.pathname==='/collab'?'multi':
 location.pathname==='/watchalong'?'watchalong':
 location.pathname==='/'?'home':'';
const legacyHashRoute=['home','history','single','multi','watchalong'].includes(hashRoute)?hashRoute:'';
const initialRoute=hashRoute==='custom-session'?'custom-session':legacyHashRoute||pathRoute||hashRoute||'home';
route(initialRoute);

const homePollTimer=setInterval(()=>{
 if(!document.hidden&&($('home').classList.contains('active')||$('custom-session').classList.contains('active')))loadHome();
},30000);
const PTT_POLL_MS=60000;
const pttPollTimer=setInterval(()=>{
 if(!document.hidden&&$('ptt').classList.contains('active'))loadPtt();
},PTT_POLL_MS);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden)return;
 if($('home').classList.contains('active')||$('custom-session').classList.contains('active'))loadHome();
 if($('ptt').classList.contains('active'))loadPtt();
});
window.addEventListener('pagehide',()=>{
 clearInterval(homePollTimer);clearInterval(pttPollTimer);
},{once:true});

/* Accepted 4174 custom-view selection controller with public read-only catalog adapter. */
(function(){

const items=[];const list=document.getElementById('list');const input=document.getElementById('url');
const streamMetadata=new Map([...document.querySelectorAll('[data-live-pick]')].map(b=>[b.dataset.livePick,{channel:b.dataset.channel||b.dataset.livePick,title:b.dataset.title||'',avatar:b.dataset.avatar||''}]));
function streamLabel(id){const m=streamMetadata.get(id);return m?(m.channel+(m.title?' · '+m.title:'')):id;}
const primary=document.getElementById('primary'),audio=document.getElementById('audio'),count=document.getElementById('selectedCount');
let primaryId=null,audioId=null,dragId=null;
function moveStream(from,to){
  if(from===to||from<0||to<0||from>=items.length||to>=items.length)return;
  const [item]=items.splice(from,1);items.splice(to,0,item);render();
}
function render(){
  list.replaceChildren();count.textContent=String(items.length);
  if(primaryId!==null&&!items.includes(primaryId))primaryId=items[0]||null;
  if(audioId!==null&&!items.includes(audioId))audioId=items[0]||null;
  if(primaryId===null)primaryId=items[0]||null;
  if(audioId===null)audioId=items[0]||null;
  if(!items.length){const e=document.createElement('div');e.className='empty-selection';e.textContent='尚未加入影片';list.appendChild(e);}
  items.forEach((value,index)=>{
    const row=document.createElement('div');row.className='selected-item';row.draggable=true;row.dataset.video=value;
    if(value===primaryId)row.classList.add('is-primary');
    const grip=document.createElement('button');grip.type='button';grip.className='drag-handle';grip.textContent='⠿';grip.title='拖曳排序；也可使用 Alt 加上下方向鍵';grip.setAttribute('aria-label','拖曳或鍵盤排序 '+value);
    grip.onkeydown=e=>{if(e.altKey&&(e.key==='ArrowUp'||e.key==='ArrowDown')){e.preventDefault();moveStream(index,index+(e.key==='ArrowUp'?-1:1));}};
    const metadata=streamMetadata.get(value);
    const avatar=document.createElement('img');avatar.className='selected-avatar';avatar.alt='';avatar.loading='lazy';avatar.src=metadata?.avatar||'/favicon.ico';avatar.onerror=()=>{avatar.onerror=null;avatar.style.visibility='hidden';};
    const name=document.createElement('div');name.className='selected-name';
    const channel=document.createElement('span');channel.className='selected-channel';channel.textContent=(index+1)+' · '+(metadata?.channel||value);
    const title=document.createElement('span');title.className='selected-title';title.textContent=metadata?.title||'';name.title=streamLabel(value);name.append(channel,title);
    const choice=document.createElement('label');choice.className='primary-choice';
    const radio=document.createElement('input');radio.type='radio';radio.name='mainVideo';radio.value=value;radio.checked=value===primaryId;radio.setAttribute('aria-label','設為主視角 '+value);
    radio.onchange=()=>{primaryId=value;render();};
    const label=document.createElement('span');label.textContent=radio.checked?'主視角':'設為主視角';choice.append(radio,label);
    const actions=document.createElement('div');actions.className='item-actions';
    [['↑',-1],['↓',1]].forEach(([label,delta])=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.title=delta<0?'往前':'往後';b.onclick=()=>moveStream(index,index+delta);actions.appendChild(b);});
    const rm=document.createElement('button');rm.type='button';rm.textContent='×';rm.title='移除';rm.onclick=()=>{items.splice(index,1);render();};actions.appendChild(rm);
    row.addEventListener('dragstart',e=>{dragId=value;row.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',value);});
    row.addEventListener('dragover',e=>{e.preventDefault();row.classList.add('drag-over');});
    row.addEventListener('dragleave',()=>row.classList.remove('drag-over'));
    row.addEventListener('drop',e=>{e.preventDefault();row.classList.remove('drag-over');if(dragId!==null)moveStream(items.indexOf(dragId),items.indexOf(value));});
    row.addEventListener('dragend',()=>{dragId=null;list.querySelectorAll('.selected-item').forEach(r=>r.classList.remove('dragging','drag-over'));});
    row.append(grip,avatar,name,choice,actions);list.appendChild(row);
  });
  document.querySelectorAll('[data-live-pick]').forEach(button=>button.setAttribute('aria-pressed',String(items.includes(button.dataset.livePick))));
  const multiview=items.length>1;
  document.getElementById('layoutControl').hidden=!multiview;
  document.getElementById('layout').disabled=!multiview;
  if(!multiview)document.getElementById('layout').value='auto';
  primary.replaceChildren();audio.replaceChildren();
  items.forEach((value,index)=>{
    for(const select of [primary,audio]){const o=document.createElement('option');o.value=String(index);o.textContent=(index+1)+' · '+streamLabel(value);select.appendChild(o);}
  });
  primary.disabled=!items.length;audio.disabled=!items.length;
  primary.value=String(Math.max(0,items.indexOf(primaryId)));
  audio.value=String(Math.max(0,items.indexOf(audioId)));
}
function addStream(value){
 const id=videoId(String(value||''));
 const error=document.getElementById('custom-error');
 const status=document.getElementById('custom-selection-status');
 if(!id){error.textContent='請提供有效的 YouTube 直播或影片連結。';error.hidden=false;status.textContent='';return false;}
 if(items.includes(id)){status.textContent='這支影片已在清單中；按「開始觀看」即可開啟。';return true;}
 error.hidden=true;items.push(id);render();
 status.textContent='已加入 '+items.length+' 支影片；按下方「開始觀看」開啟播放器。';
 return true;
}
function bindCustomPicker(box){
 box.addEventListener('click',event=>{
  const button=event.target.closest('[data-live-pick]');if(!button)return;
  if(event.target.closest('[data-youtube-href]')){event.preventDefault();event.stopPropagation();window.open('https://www.youtube.com/watch?v='+button.dataset.livePick,'_blank','noopener,noreferrer');return}
  const value=button.dataset.livePick;if(items.includes(value))items.splice(items.indexOf(value),1);else addStream(value);render();
 });
 box.addEventListener('keydown',event=>{
  if(event.key!=='Enter'&&event.key!==' ')return;
  const button=event.target.closest('[data-live-pick]');if(!button)return;
  event.preventDefault();event.stopPropagation();
  if(event.target.closest('[data-youtube-href]')){window.open('https://www.youtube.com/watch?v='+button.dataset.livePick,'_blank','noopener,noreferrer');return}
  button.click();
 });
}
bindCustomPicker(document.getElementById('custom-live-picker'));
bindCustomPicker(document.getElementById('custom-history-picker'));
document.querySelectorAll('[data-custom-filter]').forEach(button=>button.addEventListener('click',()=>setCustomLibraryFilter(button.dataset.customFilter)));
document.querySelectorAll('[data-library-tab]').forEach(tab=>tab.addEventListener('click',()=>{
  const history=tab.dataset.libraryTab==='history';
  document.querySelectorAll('[data-library-tab]').forEach(b=>b.setAttribute('aria-selected',String(b===tab)));
  document.getElementById('liveLibrary').hidden=history;
  document.getElementById('historyLibrary').hidden=!history;
  if(history)loadCustomHistory(document.getElementById('customHistoryDate').value);
}));
document.getElementById('customHistoryDate').addEventListener('change',event=>loadCustomHistory(event.target.value));
document.getElementById('displayMode').onclick=()=>{
  const gallery=document.querySelector('.live-picker-list');if(!gallery)return;
  gallery.classList.toggle('compact');document.getElementById('displayMode').textContent=gallery.classList.contains('compact')?'詳細卡片':'精簡列表';
};
audio.addEventListener('change',()=>{audioId=items[Number(audio.value)]||null;});
document.getElementById('add').onclick=()=>{const value=input.value.trim();if(!value){document.getElementById('custom-error').textContent='請先貼上 YouTube 網址或影片 ID。';document.getElementById('custom-error').hidden=false;return;}if(addStream(value))input.value='';input.focus();};
input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();document.getElementById('add').click();}});
document.getElementById('start').onclick=async()=>{
  if(!items.length){alert('請先加入至少一個影片。');return;}
  const missing=items.filter(id=>!historyVodWindows.has(id));
  if(missing.length){
    await Promise.all(missing.map(async id=>{
      const window=await resolveVodWindow(id);
      if(window)historyVodWindows.set(id,window);
    }));
  }
  const q=new URLSearchParams();
  if(items.length>1)q.set('streams',items.join(','));
  else if(items.length===1)q.set('stream',items[0]);
  const layoutVal=items.length===1?'equal':document.getElementById('layout').value;
  if(layoutVal!=='equal')q.set('layout',layoutVal);
  const selectedHistory=items.length>0&&items.every(id=>historyVodWindows.has(id));
  const pttMode=selectedHistory?'video':document.getElementById('pttMode').value;
  if(pttMode&&pttMode!=='live')q.set('ptt',pttMode);
  if(selectedHistory){
   const compact=items.map(id=>encodeCompactArchiveWindow(historyVodWindows.get(id))).filter(Boolean);
   if(compact.length)q.set('w',compact.join(','));
  }
  const primaryIdx=Math.max(0,items.indexOf(primaryId));
  const audioIdx=Math.max(0,items.indexOf(audioId));
  if(primaryIdx>0)q.set('primary',String(primaryIdx));
  if(audioIdx!==primaryIdx)q.set('audio',String(audioIdx));
  location.href='/viewer/?'+q.toString().replace(/%2C/gi,',');
};
render();
applyCustomLibraryFilter();
{
 const bounds=customHistoryBounds(),input=document.getElementById('customHistoryDate');
 input.min=bounds.earliest;input.max=bounds.latest;if(!customHistoryDateValid(input.value))input.value=bounds.latest;
}

function renderCustomLibraryRows(rows,box,empty){
 box.replaceChildren();
 for(const row of rows){
  const id=String(row?.video_id||'');if(!/^[A-Za-z0-9_-]{11}$/.test(id))continue;
  const channel=String(row.channel_title||row.channel_name||'Hololive');const title=String(row.title||id);
  const avatar=String(row.avatar_url||'');
  streamMetadata.set(id,{channel,title,avatar:/^https:\/\/(yt3\.ggpht\.com|i\.ytimg\.com)\//.test(avatar)?avatar:''});
  const card=node('div',undefined,'live-picker-item');card.setAttribute('role','button');card.tabIndex=0;card.dataset.livePick=id;card.dataset.group=String(row.group||row.channel_group||'other').toLowerCase();card.setAttribute('aria-pressed',String(items.includes(id)));
  const cover=node('div');cover.style.position='relative';const img=node('img');img.src='https://i.ytimg.com/vi/'+id+'/hq720.jpg';img.alt='';img.loading='lazy';const fallbackCover=()=>{if(img.dataset.thumbFallback==='1')return;img.dataset.thumbFallback='1';img.src='https://i.ytimg.com/vi/'+id+'/mqdefault.jpg'};img.addEventListener('error',fallbackCover);img.addEventListener('load',()=>{if(img.naturalWidth>0&&img.naturalWidth<=120)fallbackCover()});cover.append(img);
  const source=node('span','YouTube ↗','youtube-source-link');source.setAttribute('role','link');source.tabIndex=0;source.dataset.youtubeHref='https://www.youtube.com/watch?v='+id;cover.append(source);card.append(cover);
  const label=node('span');const strong=node('strong',channel);label.append(strong,document.createTextNode(' · '+title));card.append(label);box.append(card);
 }
 empty.hidden=box.childElementCount>0;
 applyCustomLibraryFilter();
}
window.hvCustomCatalog=function(rows){
 const liveRows=homeBuckets(Array.isArray(rows)?rows:[]).live;
 renderCustomLibraryRows(liveRows,document.getElementById('custom-live-picker'),document.getElementById('custom-live-empty'));
 render();
};
window.hvCustomHistory=function(rows,day){
 const box=document.getElementById('custom-history-picker'),empty=document.getElementById('custom-history-empty');
 const historyRows=(Array.isArray(rows)?rows:[]).slice().sort((a,b)=>{
  const at=homeStartTimestamp(a),bt=homeStartTimestamp(b);
  if(at===null&&bt!==null)return 1;
  if(at!==null&&bt===null)return -1;
  if(at!==null&&bt!==null&&at!==bt)return bt-at;
  return homeStableId(b).localeCompare(homeStableId(a));
 });
 historyRows.forEach(row=>{
  const window=trustedArchiveWindow(row);
  if(!window)return;
  window.scheduledStart=archiveScheduledStart(row,window);
  historyVodWindows.set(window.videoId,window);
 });
 renderCustomLibraryRows(historyRows,box,empty);
 if(!box.childElementCount){empty.hidden=false;empty.textContent=day.replaceAll('-','/')+' 沒有歷史影片。'}
 render();
};
window.hvCustomAdd=addStream;

})();


// Accepted 4174 watchalong landing mode/tab interactions.
(function(){

const recentWatchSearch=document.getElementById('recentWatchSearch');
let activeWatchGroup='all';
function filterRecentWatchalong(){
  const query=recentWatchSearch?.value.trim().toLocaleLowerCase()||'';
  let visible=0;
  document.querySelectorAll('#recentWatchGrid .recent-watch-card').forEach(card=>{
    const groupMatch=activeWatchGroup==='all'||(card.dataset.group||'').split(' ').includes(activeWatchGroup);
    const textMatch=!query||(card.dataset.search||'').toLocaleLowerCase().includes(query);
    card.hidden=!(groupMatch&&textMatch);
    if(!card.hidden)visible++;
  });
  const empty=document.getElementById('recentWatchNoMatches');
  if(empty)empty.hidden=visible!==0;
}
recentWatchSearch?.addEventListener('input',filterRecentWatchalong);
document.querySelectorAll('[data-watch-group]').forEach(button=>button.addEventListener('click',()=>{
  activeWatchGroup=button.dataset.watchGroup||'all';
  document.querySelectorAll('[data-watch-group]').forEach(item=>item.classList.toggle('active',item===button));
  filterRecentWatchalong();
}));
const watchalongStaticGrid=document.getElementById('watchalongStaticGrid');
const watchalongStaticEmpty=document.getElementById('watchalongStaticEmpty');
const watchalongTodaySection=document.getElementById('watchalong-today');
const watchalongTodayGrid=document.getElementById('watchalongTodayGrid');
const watchalongTodayEmpty=document.getElementById('watchalongTodayEmpty');
const watchalongPastGrid=document.getElementById('watchalongPastGrid');
const watchalongPastEmpty=document.getElementById('watchalongPastEmpty');
const watchalongPastSearch=document.getElementById('watchalongPastSearch');
let watchalongPastRows=[];
function watchalongPastSearchText(row){
 return normalizeHistorySearchText([row?.title,row?.channel_name,row?.channel_title,row?.channel_id].filter(Boolean).join(' '));
}
function renderWatchalongPastRows(curatedHosts=new Set()){
 if(!watchalongPastGrid)return;
 watchalongPastGrid.replaceChildren();
 const query=normalizeHistorySearchText(watchalongPastSearch?.value||'');
 const terms=query.split(' ').filter(Boolean);
 const rows=watchalongPastRows.filter(row=>{
  if(!terms.length)return true;
  const text=watchalongPastSearchText(row);
  return terms.every(term=>text.includes(term));
 });
 for(const row of rows){
  const videoId=String(row.video_id||'');
  const isCurated=curatedHosts.has(videoId);
  const card=watchalongLandingCard({
   videoId,title:String(row.title||videoId),day:youtubeHistoryTaipeiDay(row),
   status:isCurated?'精選已收錄':'已結束',
   action:isCurated?'直接開始觀看 →':'使用這場建立 →',
   hostLabel:String(row.channel_name||row.channel_title||'Hololive'),profile:row,compact:true,
   href:isCurated?'/watchalong-viewer/?watchalong_event='+encodeURIComponent(videoId):'',
   onpick:isCurated?null:()=>pickWatchalongHost(videoId)
  });
  if(card)watchalongPastGrid.append(card);
 }
 if(watchalongPastEmpty){
  watchalongPastEmpty.hidden=Boolean(watchalongPastGrid.childElementCount);
  if(!watchalongPastGrid.childElementCount)watchalongPastEmpty.textContent=query?'找不到符合搜尋條件的同時視聽直播。':'最近兩個月沒有符合辨識規則的同時視聽直播。';
 }
}
watchalongPastSearch?.addEventListener('keydown',event=>{
 if(event.isComposing||event.keyCode===229)return;
 if(event.key!=='Enter')return;
 event.preventDefault();
 renderWatchalongPastRows(new Set((window.hvWatchalongCuratedHosts||[])));
});
watchalongPastSearch?.addEventListener('input',event=>{
 if(String(event.target.value||'').trim())return;
 renderWatchalongPastRows(new Set((window.hvWatchalongCuratedHosts||[])));
});
function watchalongCandidateTitle(title){
 return /(同時視聴|同時視聽|watch\s*along)/i.test(String(title||''));
}
function watchalongHostLabel(title){
 const text=String(title||'');
 const jp=text.match(/【[^】]*\/([^/【】]+)】\s*$/);
 return jp?.[1]?.trim()||'Hololive';
}
function watchalongProfileByChannel(channelId,fallback=null){
 const id=String(channelId||'');
 return canonicalChannelProfileCache.get(id)||fallback||null;
}
function watchalongCardImage(videoId,title,badge=''){
 const thumb=document.createElement('div');thumb.className='watchalong-static-thumb';
 const img=document.createElement('img');
 img.src='https://i.ytimg.com/vi/'+encodeURIComponent(videoId)+'/hqdefault.jpg';
 img.alt=String(title||'');
 img.loading='lazy';thumb.append(img);
 if(badge){const pill=document.createElement('span');pill.className='watchalong-card-badge';pill.textContent=badge;thumb.append(pill)}
 return thumb;
}
function watchalongIdentity(profile,label){
 const identity=document.createElement('div');identity.className='watchalong-card-identity';
 const avatar=document.createElement('span');avatar.className='watchalong-card-avatar';
 const avatarUrl=homeAvatarUrl(profile||{});
 if(avatarUrl){
  const img=document.createElement('img');img.className='channel-avatar-img';img.src=avatarUrl;img.alt='';img.loading='lazy';avatar.append(img);
 }else{
  const fallback=document.createElement('span');fallback.className='watchalong-avatar-fallback';
  const name=String(label||profile?.channel_name||profile?.channel_title||'Holo').trim();
  fallback.textContent=([...[...name]].find(c=>/[A-Za-z0-9一-龠ぁ-んァ-ヶ]/.test(c))||'H').toUpperCase();
  avatar.append(fallback);
 }
 const name=document.createElement('span');name.className='watchalong-card-host';name.textContent=String(label||'Hololive');
 identity.append(avatar,name);return identity;
}
function watchalongLandingCard({videoId,title,day='',detail='',action='開始同時視聽 →',href='',onpick=null,status='',profile=null,hostLabel='',featured=false,compact=false,badge=''}) {
 if(!/^[A-Za-z0-9_-]{11}$/.test(String(videoId||'')))return null;
 const item=profile||{channel_name:hostLabel};
 const label=hostLabel||item.channel_name||item.channel_title||'Hololive';
 const card=document.createElement('a');card.className='watchalong-static-card'+(featured?' watchalong-featured-card':'')+(compact?' watchalong-compact-card':'');
 applyHomeSupportStyle(card,{...item,channel_name:label});
 card.href=href||'#manual';
 if(typeof onpick==='function')card.onclick=event=>{if(event.target.closest('[data-youtube-href]'))return;event.preventDefault();onpick()};
 card.append(watchalongCardImage(videoId,title,badge));
 const body=document.createElement('div');body.className='watchalong-static-body';
 const meta=document.createElement('div');meta.className='watchalong-static-meta';
 if(day){const dayEl=document.createElement('span');dayEl.textContent=String(day);meta.append(dayEl)}
 if(detail){const detailEl=document.createElement('span');detailEl.textContent=String(detail);meta.append(detailEl)}
 if(status){const statusEl=document.createElement('span');statusEl.className='watchalong-card-status';statusEl.textContent=String(status);meta.append(statusEl)}
 const titleEl=document.createElement('strong');titleEl.textContent=String(title||videoId);
 const actions=document.createElement('div');actions.className='watchalong-card-actions';
 const actionEl=document.createElement('span');actionEl.className='watchalong-static-action';actionEl.textContent=action;
 const youtube=document.createElement('span');youtube.className='watchalong-youtube-link';youtube.role='link';youtube.tabIndex=0;youtube.dataset.youtubeHref='https://www.youtube.com/watch?v='+videoId;youtube.textContent='YouTube ↗';
 youtube.onclick=event=>{event.preventDefault();event.stopPropagation();window.open(youtube.dataset.youtubeHref,'_blank','noopener,noreferrer')};
 youtube.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();window.open(youtube.dataset.youtubeHref,'_blank','noopener,noreferrer')}};
 actions.append(actionEl,youtube);
 body.append(meta,watchalongIdentity(item,label),titleEl,actions);card.append(body);return card;
}
function pickWatchalongHost(videoId){
 const input=document.querySelector('#watchalongBuilder input[name="master"]');
 if(!input)return;
 input.value='https://www.youtube.com/watch?v='+videoId;
 document.getElementById('manual')?.scrollIntoView({behavior:'smooth',block:'start'});
 input.focus();
}
async function loadWatchalongLanding(){
 if(!watchalongStaticGrid||!watchalongStaticEmpty)return;
 watchalongStaticGrid.replaceChildren();
 watchalongTodayGrid?.replaceChildren();
 watchalongPastGrid?.replaceChildren();
 try{
  const [manifestResponse,todayResult,historyManifest]=await Promise.all([
   fetch(watchalongStaticUrl('/data/watchalong/manifest.json'),{mode:'cors',credentials:'omit',cache:'no-store',headers:{Accept:'application/json'}}),
   api('/v1/catalog/today').catch(()=>null),
   loadYoutubeHistoryManifest().catch(()=>null)
  ]);
  if(!manifestResponse.ok)throw new Error('HTTP '+manifestResponse.status);
  const manifest=await manifestResponse.json();
  if(manifest?.schema_version!=='holoviewer-watchalong-manifest-v1'||!Array.isArray(manifest.events))throw new Error('manifest');
  const todayRows=Array.isArray(todayResult?.streams||todayResult?.items)?(todayResult.streams||todayResult.items):[];
  const published=historyPublishedMonths(historyManifest);
  const recentMonths=published.slice(-2);
  const historyPayloads=(await Promise.all(recentMonths.map(month=>loadYoutubeHistoryMonth(month+'-01').catch(()=>null)))).filter(Boolean);
  const historyRows=uniqueSortedHistoryRows(historyPayloads.flatMap(payload=>payload.videos))
   .filter(row=>watchalongCandidateTitle(row?.title));
  const watchalongChannelIds=[...new Set(historyRows.map(row=>String(row?.channel_id||'')).filter(id=>/^UC[A-Za-z0-9_-]{22}$/.test(id)))];
  const canonical=await loadCanonicalChannelProfiles(watchalongChannelIds);
  watchalongPastRows=historyRows.map(row=>historyDisplayRow(row,canonical));
  const curatedHosts=new Set();
  const events=manifest.events.slice().sort((a,b)=>String(b.session_day||'').localeCompare(String(a.session_day||'')));
  for(const entry of events){
   const eventId=String(entry?.event_id||'');
   const videoId=String(entry?.master_video_id||eventId);
   if(!/^[A-Za-z0-9_-]{11}$/.test(eventId)||!/^[A-Za-z0-9_-]{11}$/.test(videoId))continue;
   curatedHosts.add(videoId);
   const hostLabel=watchalongHostLabel(entry.title);
   const historyFallback=watchalongPastRows.find(row=>String(row.video_id||'')===videoId)||null;
   const profile=historyFallback;
   const card=watchalongLandingCard({
    videoId,title:String(entry.title||eventId),day:String(entry.session_day||''),
    detail:String(entry.source_count||0)+' 集',hostLabel,profile,featured:true,badge:'HoloDocchi 精選',
    action:'直接開始觀看 →',
    href:'/watchalong-viewer/?watchalong_event='+encodeURIComponent(eventId)
   });
   if(card)watchalongStaticGrid.append(card);
  }
  watchalongStaticEmpty.hidden=watchalongStaticGrid.childElementCount>0;
  if(!watchalongStaticGrid.childElementCount)watchalongStaticEmpty.textContent='目前沒有可直接觀看的精選同時視聽。';

  window.hvWatchalongCuratedHosts=[...curatedHosts];
  renderWatchalongPastRows(curatedHosts);

  const candidates=todayRows.filter(row=>homeTodayLifecycleBucket(row)!=='unknown'&&watchalongCandidateTitle(row?.title));
  for(const row of candidates){
   const videoId=String(row?.video_id||'');
   const state=String(row?.lifecycle_state||'');
   const status=state==='live'?'直播中':(['upcoming','waiting'].includes(state)?'稍後':'今天');
   const label=String(row?.channel_name||row?.channel_title||'Hololive');
   const channelId=String(row?.channel_id||'');
   const profile=watchalongProfileByChannel(channelId,row);
   const card=watchalongLandingCard({
    videoId,title:String(row?.title||videoId),day:taipeiDay(),status,
    hostLabel:label,profile,compact:true,action:'使用這場建立 →',onpick:()=>pickWatchalongHost(videoId)
   });
   if(card)watchalongTodayGrid?.append(card);
  }
  if(watchalongTodayEmpty){
   watchalongTodayEmpty.hidden=Boolean(watchalongTodayGrid?.childElementCount);
   if(!watchalongTodayGrid?.childElementCount)watchalongTodayEmpty.textContent='今天目前沒有符合同時視聽辨識規則的直播。';
  }
  if(watchalongTodaySection)watchalongTodaySection.hidden=!watchalongTodayGrid?.childElementCount;
 }catch{
  watchalongStaticGrid.replaceChildren();
  watchalongStaticEmpty.hidden=false;
  watchalongStaticEmpty.textContent='精選同時視聽暫時無法載入。';
  if(watchalongPastEmpty){watchalongPastEmpty.hidden=false;watchalongPastEmpty.textContent='過去同時視聽直播暫時無法載入。'}
  if(watchalongTodayEmpty){watchalongTodayEmpty.hidden=false;watchalongTodayEmpty.textContent='今日同時視聽暫時無法載入。'}
 }
}
window.hvLoadWatchalongLanding=loadWatchalongLanding;
if(initialRoute==='watchalong')loadWatchalongLanding();

const youtubePanel=document.getElementById('youtubePanel');
const externalPanel=document.getElementById('externalPanel');
const youtubeMode=document.getElementById('youtubeMode');
const singleFields=document.getElementById('singleFields');
const playlistFields=document.getElementById('playlistFields');
function applySourceKind(){
  const kind=document.querySelector('input[name="source_kind"]:checked')?.value||'youtube';
  youtubePanel.hidden=kind!=='youtube';
  externalPanel.hidden=kind!=='external';
}
document.querySelectorAll('input[name="source_kind"]').forEach(input=>input.addEventListener('change',applySourceKind));
document.querySelectorAll('[data-youtube-mode]').forEach(button=>button.addEventListener('click',()=>{
  youtubeMode.value=button.dataset.youtubeMode;
  document.querySelectorAll('[data-youtube-mode]').forEach(item=>item.classList.toggle('active',item===button));
  singleFields.hidden=youtubeMode.value!=='single';
  playlistFields.hidden=youtubeMode.value!=='playlist';
}));
applySourceKind();

const watchForm=document.getElementById('watchalongBuilder');
watchForm.addEventListener('submit',event=>{
 event.preventDefault();
 const form=new FormData(watchForm);
 const master=videoId(String(form.get('master')||''));
 const error=document.getElementById('watch-error');
 if(!master){error.textContent='Hololive 主影片無法辨識，請確認 YouTube URL 或 Video ID。';error.hidden=false;return}
 if(form.get('source_kind')==='external'){
  error.textContent='第一版同時視聽先支援 YouTube 片源；外部平台仍保留在 4174 規格，但 Public 暫不啟動。';error.hidden=false;return;
 }
 const q=new URLSearchParams();q.set('host',master);
 if(form.get('youtube_mode')==='playlist'){
  let playlist='';
  try{const u=new URL(String(form.get('playlist')||''));playlist=u.searchParams.get('list')||''}catch{}
  if(!/^[A-Za-z0-9_-]{10,64}$/.test(playlist)){error.textContent='請提供有效的 YouTube Playlist URL。';error.hidden=false;return}
  q.set('playlist',playlist);
  const start=Math.max(1,Number(form.get('playlist_start'))||1);q.set('playlist_start',String(start));
 }else{
  const source=videoId(String(form.get('source')||''));
  if(!source){error.textContent='請提供有效的 YouTube 片源網址或 Video ID。';error.hidden=false;return}
  q.set('source',source);
 }
 error.hidden=true;location.href='/watchalong-viewer/?'+q.toString();
});
})();

// Recover the last explicitly opened session after a tab reload/deep link.
// Without saved valid IDs, route to selection rather than an empty player shell.
(function restoreCustomSession(){
 if(location.hash.split('?')[0]!=='#custom-session')return;
 const params=new URLSearchParams(location.hash.split('?').slice(1).join('?'));
 const urls=params.getAll('stream');
 // An explicit URL is authoritative: never substitute an unrelated saved session.
 const ids=urls.length
  ?[...new Set(urls.filter(id=>/^[A-Za-z0-9_-]{11}$/.test(id)))]
  :[];
 let saved=null;try{saved=JSON.parse(sessionStorage.getItem('hvCustomViewing')||'null')}catch{}
 const recovered=urls.length?ids:(Array.isArray(saved?.ids)?saved.ids.filter(id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id)):[]);
 if(!recovered.length){route('single');return;}
 const legacyPtt=urls.length?params.get('ptt'):saved?.ptt;
 openStandaloneViewer(recovered,{pttMode:legacyPtt==='live'?'live':'video'});
})();
