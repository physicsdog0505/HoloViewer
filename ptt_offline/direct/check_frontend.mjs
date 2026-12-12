import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import vm from 'node:vm';

const [base,overlay]=process.argv.slice(2);
const read=(root,name)=>readFileSync(join(root,name+'.js'),'utf8');
for(const name of ['config','app','ptt-tail','ptt-today','viewer-standalone','watchalong-standalone'])
  new vm.Script(read(overlay,name));

const originalApp=read(base,'app'),changedApp=read(overlay,'app');
const home=s=>s.slice(s.indexOf('let lastHomeVisibleFetchAt'),s.indexOf('const PTT_POLL_MS='));
assert.ok(home(originalApp).length>100);
assert.ok(changedApp.includes(home(originalApp)));
assert.equal(read(overlay,'config'),read(base,'config').replace('pollIntervalMs: 15000','pollIntervalMs: 120000'));
assert.match(read(overlay,'viewer-standalone'),/livePoll\(reconcileLiveCollab\)/);
assert.match(read(overlay,'watchalong-standalone'),/livePoll\(\(\)=>loadTodayPtt/);

let now=Date.parse('2026-12-12T10:58:00Z'),timer;
class Clock extends Date{constructor(...args){super(...(args.length?args:[now]))}static now(){return now}}
const document={hidden:false},window={};
vm.runInNewContext(read(overlay,'ptt-tail'),{Date:Clock,window,document,URLSearchParams,
  setInterval(fn,ms){assert.equal(ms,30000);timer=fn;return 1}});
let calls=0;
window.HoloPttTail.livePoll(()=>calls++);
const tick=seconds=>{for(let elapsed=0;elapsed<seconds;elapsed+=30){now+=30000;timer()}};
tick(60);assert.equal(calls,1);
tick(30);assert.equal(calls,1);
tick(30);assert.equal(calls,2);
document.hidden=true;tick(60);assert.equal(calls,2);
document.hidden=false;tick(30);assert.equal(calls,3);
console.log('PASS: exact live hashes, syntax, unchanged home, discussion, Taipei peak and hidden tabs');
