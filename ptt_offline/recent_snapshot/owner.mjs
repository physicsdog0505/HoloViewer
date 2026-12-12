// No implicit network access. Requires a separately reviewed local invocation.
// No schema changes, automatic retries, credential arguments or raw row logging.
import {setTimeout as delay} from 'node:timers/promises';
import {materializer} from './build.mjs';

export async function runOwner(args,env,send=fetch,log=console.log){
  const [mode,count,...extra]=args;
  if(!['--preview','--write-snapshot'].includes(mode)||extra.length||
     !/^[1-9][0-9]{0,3}$/.test(count)||Number(count)>1440)
    throw Error('usage: owner.mjs --preview|--write-snapshot CYCLES (1..1440)');
  const {CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:token}=env;
  if(!/^[0-9a-f]{32}$/.test(account||'')||!token)throw Error('Missing local Cloudflare configuration');
  const db='64e1a0ee-1455-4377-9640-3922e8f4d061';
  const url='https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+db+'/query';
  let reads=0,writes=0;
  async function query(sql,params){
    if(mode==='--preview'&&!sql.startsWith('SELECT '))throw Error('Preview is read-only');
    const response=await send(url,{method:'POST',signal:AbortSignal.timeout(15000),
      redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({sql,params:params.map(String)})});
    if(!response.ok)throw Error('Query failed');
    const reply=await response.json(),stmt=reply.result?.[0];
    if(!reply.success||reply.result.length!==1||!stmt?.success||!Array.isArray(stmt.results))
      throw Error('Unconfirmed query result');
    reads+=stmt.meta.rows_read;
    writes+=stmt.meta.rows_written;
    if(!Number.isSafeInteger(reads)||!Number.isSafeInteger(writes)||reads>250000||writes>1500)
      throw Error('Session budget reached or unreported');
    return stmt.results;
  }
  const tick=materializer(query,{apply:mode==='--write-snapshot'});
  for(let i=0;i<Number(count);i++){
    const start=Date.now();
    const report=await tick(start);
    log(JSON.stringify({...report,reads,writes}));
    if(i+1<Number(count))await delay(Math.max(0,60000-(Date.now()-start)));
  }
}
if(import.meta.main)runOwner(process.argv.slice(2),process.env).catch(()=>{
  console.error('Stopped. Check arguments, local configuration, limits and remote state before restarting.');
  process.exitCode=1;
});
