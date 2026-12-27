from pathlib import Path
import re,sys
a=Path('site/assets')
s=Path('site/m/index.html').read_text()
panel=re.search('<dialog id="songLab".*?</dialog>',s,re.S)[0].replace('關閉分頁前請另存私人歌單。','本頁為離線示範，曲目與私人儲存均為模擬，測試聲會實際播放。').replace('建立私人歌單','模擬建立私人歌單').replace('複製正在編輯的歌單','加入示範歌單').replace('   <div id="labEdges">','''   <details open><summary>模擬 Agent 直接指定秒數</summary><div class="labLine"><input id="demoStart" aria-label="指定開始秒數" placeholder="開始秒" value="281.3"><input id="demoEnd" aria-label="指定結束秒數" placeholder="結束秒" value="468.4"><button id="demoApply">一次設定</button></div><small>留空的端點保持原值。僅會變更選取的歌曲。</small></details>
   <div id="labEdges">''')
pl=(a/'music-playlists.js').read_text()
js=(a/'music-studio.js').read_text().replace('const report=r=>status(labels[r.code]||r.code);',"""const report=r=>status(r.code==='requested'?'模擬播放 · '+window.previewText:r.code==='created'?'模擬完成，未送出資料':labels[r.code]||r.code);""")
Path(sys.argv[1]).write_text('''<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HoloDocchi · 單首校正</title><style>body{margin:8vw;background:#0c1018;color:#ecf2fa;font:16px/1.65 system-ui}main{margin:auto;max-width:580px}small,summary{color:#93e6d3}summary{cursor:pointer}details{margin:10px 0}#labOpen,#songLab #demoApply{background:#93e6d3;color:#102420;border-radius:8px;font:inherit;padding:9px 14px;border:0;cursor:pointer}
'''+(a/'music-studio.css').read_text()+'''</style><main><small>HOLODOCCHI　/　10</small><h1>單首校正</h1><p>示範使用虛構歌曲。試著讓 Agent 一次指定時間，再手動微調其中一端。</p><button id="labOpen">回到歌單</button></main>'''+panel+'<script>'+pl[pl.index('  function roundTenth'):pl.index('  function resolvePlaylistItemWindow')]+'''
window.HoloMusicPlaylists={formatTimeCode,parseFlexibleTimeInput};
'''+js+'''
const video_id='DemoVideo01';
const streams=[{video_id,channel_name:'示範場次',duration_seconds:900,tracks:['星港','夏夜電車','小島日記'].map((t,i)=>({t,i:i+1,s:60+220*i,e:250+220*i,sg:[i===1?'百鬼':'Miko']}))}];
const $=id=>document.getElementById(id);
let clock=null;
mountSongLab({demo:true,scope:()=>'demo10',catalog:()=>({streams,memberIndex:{canonicalByName:new Map([['大小姐','百鬼'],['百鬼','百鬼']])},songMap:new Map()}),
 auth:()=>true,radio:()=>false,clock:()=>clock,
 owned:()=>({playlist:{is_owner:true},items:streams[0].tracks.map(t=>({...t,video_id}))}),
 preview:(videoId,a,b,trackIndex)=>{clock={videoId,trackIndex,seconds:a};window.previewText=formatTimeCode(a)+' – '+formatTimeCode(b)},
 play:(b,i)=>{const t=b.items[i];clock={videoId:t.video_id,trackIndex:t.track_index,seconds:t.custom_start_seconds??t.base_start_seconds};window.previewText=t.title+' · '+formatTimeCode(clock.seconds)},
 save:req=>({ok:true,data:{playlist:{id:'demo',visibility:'private'},items:req.initial_items}})});
const lab=window.HoloSongLab,ids=lab.find().results.map(x=>x.id);
if(lab.read().storage!=='session'){
 lab.modify({revision:lab.read().revision,action:'add',ids});
 lab.modify({revision:lab.read().revision,action:'select',id:ids[1]});
}
$('labOpen').click();
$('demoApply').onclick=()=>{
 const r=lab.read(),q={id:r.selected,revision:r.revision,reason:'示範指令 · 直接指定秒數'};
 for(const edge of ['Start','End']){
  const val=$('demo'+edge).value.trim();
  if(val)q[edge.toLowerCase()]=Number(val);
 }
 const result=lab.setTimes(q);
 $('labStatus').textContent=result.code==='applied'?'已一次設定本曲，請查看校正紀錄。':result.code==='review_first'?'請先採用或略過現有建議。':'請檢查本曲的起訖秒數。';
};
$('labStatus').textContent='離線示範 · A/B 顯示模擬試聽區間，只有「播放測試聲」會發聲。';
</script></html>''')
