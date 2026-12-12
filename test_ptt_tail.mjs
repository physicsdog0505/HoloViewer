import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
function fixture(){
 const window={};
 let now=0;
 vm.runInNewContext(readFileSync(new URL('./site/assets/ptt-tail.js',import.meta.url),'utf8'),
  {window,Date:{now:()=>now},URLSearchParams});
 return {...window.HoloPttTail,advance:ms=>now+=ms};
}
const day='2026-12-12',path='/v1/ptt/recent?limit=3';
const row=i=>({push_id:'p'+i,source_line:i,occurred_at:'2026-12-12T10:00:00Z',aid:'a',content:'x'});
const full={schema_version:'public-consumer-v1',window:{taipei_days:['2026-12-11',day]},
 pushes:[row(1),row(3)],page:{limit:3,has_more:false},tail_cursor:'a'};
const delta={...full,schema_version:'ptt-tail-delta-v1',base_cursor:'a',tail_cursor:'b',
 pushes:[row(3),row(2)]};
test('coalesces refresh, merges late inserts, deduplicates, caps and rebases',async()=>{
 const f=fixture(),calls=[];
 const replies=[full,delta,{...delta,base_cursor:'b',tail_cursor:'c',pushes:[row(4)]},full,full];
 const api=async url=>{calls.push(url);return replies.shift()};
 const read=()=>f.load(api,path,day);
 await Promise.all([read(),read()]);
 assert.equal(calls.length,1);
 const merged=await read();
 assert.deepEqual(Array.from(merged.pushes,r=>r.source_line),[1,2,3]);
 const capped=await read();
 assert.deepEqual(Array.from(capped.pushes,r=>r.source_line),[2,3,4]);
 assert.equal(capped.page.has_more,true);
 assert.ok(calls[2].endsWith('&since=b'));
 // Still incremental at 10 minutes; rebases at 30 minutes (1,800,000 ms).
 assert.equal(f.shouldPollOnVisible(15000),false);
 f.advance(15000);
 assert.equal(f.shouldPollOnVisible(15000),true);
 f.advance(1800000);
 await read();
 await f.load(api,path,'2026-12-13');
 assert.ok(calls.slice(3).every(url=>!url.includes('since')));
});
test('legacy API, mismatched cursor, retry after network loss and limit change',async()=>{
 const f=fixture(),calls=[];
 const replies=[{...full,tail_cursor:undefined},full,null,{...delta,base_cursor:'wrong'},full,full];
 const api=async url=>{calls.push(url);const data=replies.shift();if(!data)throw Error('offline');return data};
 const read=()=>f.load(api,path,day);
 await read();await read();
 await assert.rejects(read(),/offline/);
 assert.equal(await read(),full);
 await f.load(api,path+'0',day);
 assert.deepEqual(calls.map(url=>url.includes('since')),[false,false,true,true,false,false]);
});
test('DOM keeps old nodes, inserts in order and enforces rolling limits',()=>{
 const {reconcile}=fixture();
 const children=[];
 const list={children,get firstElementChild(){return children[0]},offsetTop:0,scrollTop:0,
  insertBefore(el,before){children.splice(before?children.indexOf(before):children.length,0,el)}};
 const create=r=>({dataset:{pushId:r.push_id},remove(){children.splice(children.indexOf(this),1)}});
 reconcile(list,[row(1),row(3)],create,1000);
 const last=children[1];
 reconcile(list,[row(1),row(2),row(3)],create,1000);
 assert.equal(last,children[2]);
 assert.deepEqual(children.map(el=>el.dataset.pushId),['p1','p2','p3']);
 reconcile(list,Array.from({length:1001},(_,i)=>row(i+1)),create,1000);
 assert.equal(children.length,1000);
 assert.equal(children[0].dataset.pushId,'p2');
 reconcile(list,[row(4)],create,300,false);
 assert.deepEqual(children.map(el=>el.dataset.pushId),['p4']);
});
test('all live readers load the helper before use and keep hidden-tab guard',()=>{
 for(const [page,file] of [['','app'],['viewer/','viewer-standalone'],['watchalong-viewer/','watchalong-standalone'],['ptt-today/','ptt-today']]){
  const html=readFileSync('site/'+page+'index.html','utf8');
  const js=readFileSync('site/assets/'+file+'.js','utf8');
  assert.ok(html.indexOf('assets/ptt-tail.js')>=0&&html.indexOf('assets/ptt-tail.js')<html.indexOf('assets/'+file+'.js'));
  assert.match(js,/HoloPttTail.load/);
  assert.match(js,/!document.hidden/);
 }
});
