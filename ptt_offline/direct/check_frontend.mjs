// Run against the six generated assets. No internet or external packages.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';
const read=(dir,file)=>readFileSync(join(dir,file+'.js'),'utf8');
const [base,overlay]=process.argv.slice(2);
const source=name=>read(overlay,name);
for(const name of ['app','ptt-today','viewer-standalone','watchalong-standalone','config','ptt-tail'])
  new vm.Script(source(name));
const home=s=>s.slice(s.indexOf('let lastHomeVisibleFetchAt'),s.indexOf('const PTT_POLL_MS='));
assert.ok(home(read(base,'app')).length>100);
assert.ok(source('app').includes(home(read(base,'app'))));
assert.equal(source('config'),read(base,'config').replace('pollIntervalMs: 15000','pollIntervalMs: 120000'));
assert.match(source('viewer-standalone'),/livePoll\(reconcileLiveCollab\)/);
assert.match(source('watchalong-standalone'),/livePoll\(\(\)=>loadTodayPtt/);
let now=Date.parse('2026-12-12T10:58:00Z'),tick;
class Clock extends Date {static now(){return now}}
const document={hidden:false},window={};
vm.runInNewContext(source('ptt-tail'),{Date:Clock,window,document,
  setInterval(fn,ms){assert.equal(ms,30000);tick=fn;return 123}});
let calls=0;
assert.equal(window.HoloPttTail.livePoll(()=>calls++),123);
function advance(seconds,expected){
  for(let i=0;i<seconds;i+=30){now+=30000;tick()}
  assert.equal(calls,expected);
}
advance(30,0);advance(30,1);advance(60,2); // 19:00
advance(30,3);
document.hidden=true;advance(60,3);document.hidden=false;
advance(30,4);
now=Date.parse('2026-12-12T13:59:00Z');
advance(30,5);advance(30,5);advance(30,6); // 22:00:30
let requests=[];
for(let i=0;i<2;i++)await window.HoloPttTail.load(async path=>{
  requests.push(path);
  return {schema_version:'public-consumer-v1',pushes:[]};
},'/v1/ptt/recent?limit=1000','2026-12-12');
assert.deepEqual(requests,Array(2).fill('/v1/ptt/recent?limit=1000&tail=1'));
console.log('PASS: six scripts, unchanged home, discussion, Taipei boundaries, background, cursorless snapshot');
