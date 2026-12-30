const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {gzipSync} = require('node:zlib');
require('./build_home_digest.cjs');
const read = name => fs.readFileSync('site/assets/'+name);
const month = '2026-12';
const valid = {kind:'holodocchi.daily_digest_month',schema_version:1,month,days:{}};
const single = {kind:'holodocchi.daily_digest',target_day:'2026-12-01'};
const cases = [valid,single,{...single,target_day:'2026-11-30'},{...valid,month:'2026-11'},
  {...valid,schema_version:2},null,'http','offline','bad-json','no-config','parallel'];

async function run(name, scenario) {
  const calls = [];
  const dailyDigest = scenario==='no-config' ? {} : {base:'https://example.invalid/',pathTemplate:'/months/{month}.json'};
  const window = {HOLOVIEWER_CONFIG:{dailyDigest}};
  vm.runInNewContext(read(name+'.js').toString(), {window, async fetch(url, options) {
    calls.push([url, {...options}]);
    if (scenario==='offline') throw Error('offline');
    return {ok:scenario!=='http', async json() {
      if (scenario==='bad-json') throw SyntaxError();
      return scenario==='parallel' ? valid : scenario;
    }};
  }});
  const get = window.HOLOVIEWER_DAILY_DIGEST.fetchMonthArtifact;
  assert.equal(await get('invalid'),null);
  assert.equal(calls.length,0);
  const values = await Promise.all(Array.from({length:scenario==='parallel'?2:1},()=>get(month)));
  values.push(await get(month),await get('2026-11'));
  return {calls,values:JSON.parse(JSON.stringify(values))};
}
(async()=>{
  for (const scenario of cases) {
    const baseline=await run('daily-digest',scenario);
    assert.deepEqual(await run('home-digest',scenario),baseline);
    assert.equal(baseline.calls.length,scenario==='no-config'?0:scenario==='parallel'?3:2);
  }
  console.log(cases.length,'request and result comparisons passed');
  for (const name of ['daily-digest','home-digest']) {
    const files=['.css','.js'].map(ext=>read(name+ext));
    console.log(name,files.reduce((n,f)=>n+f.length,0),'bytes',files.reduce((n,f)=>n+gzipSync(f).length,0),'gzip');
  }
})().catch(error=>{console.error(error);process.exitCode=1});
