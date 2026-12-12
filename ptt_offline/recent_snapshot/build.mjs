// Owner-side materializer. query(sql,params) returns only published D1 results.
// Keep the SQL candidates, not just the visible 1000: the API applies a final
// JS locale sort, which can differ from SQLite BINARY at timestamp ties.
import {cols,append,delta,TOP,MAX_BYTES,REBUILD_MS,checksum} from './read.mjs';

const seed=`SELECT ${cols} FROM ptt_pushes WHERE day=?
 ORDER BY occurred_at DESC,aid DESC,source_line DESC,push_id DESC LIMIT 1001`;
const write=`INSERT INTO ptt_recent_snapshot
 (id,day,ceiling,built_ms,checked_ms,digest,payload)
 SELECT 1,?,?,?,?,?,? WHERE CAST(? AS INTEGER)=(${TOP})
 ON CONFLICT(id) DO UPDATE SET day=excluded.day,ceiling=excluded.ceiling,
 built_ms=excluded.built_ms,checked_ms=excluded.checked_ms,
 digest=excluded.digest,payload=excluded.payload
 WHERE excluded.checked_ms>ptt_recent_snapshot.checked_ms
 RETURNING checked_ms`;

const dayAt=ms=>new Date(ms+8*3600000).toISOString().slice(0,10);
export function materializer(query,{apply=false}={}){
  let state=null;
  return async function tick(now=Date.now()){
    const day=dayAt(now), previous=dayAt(now-86400000);
    const [{ceiling}]=await query(TOP,[]);
    if(!Number.isSafeInteger(ceiling)||ceiling<0)throw Error('Invalid insertion watermark');
    const reset=!state||state.day!==day||ceiling<state.ceiling||
      ceiling-state.ceiling>1000||now-state.built>=REBUILD_MS||now<state.built;
    if(!reset && state.ceiling===ceiling) return {status:'unchanged'};
    let current,prior,built;
    if(reset){
      built=now;
      current=await query(seed,[day]);
      prior=current.length>1000?[]:await query(seed,[previous]);
    }else{
      built=state.built;
      const rows=ceiling===state.ceiling?[]:
        await query(delta,[state.ceiling,ceiling,day,previous]);
      current=append(state.current,rows.filter(r=>r.day===day));
      prior=current.length>1000?[]:append(state.prior,rows.filter(r=>r.day===previous));
    }
    const candidates={current,prior};
    const payload=JSON.stringify(candidates);
    const bytes=new TextEncoder().encode(payload).length;
    if(bytes>MAX_BYTES)throw Error('Snapshot exceeds storage budget');
    const digest=await checksum(day,ceiling,built,now,payload);
    if(apply){
      const result=await query(write,[day,ceiling,built,now,digest,payload,ceiling]);
      if(result.length!==1||result[0].checked_ms!==now) return {status:'superseded'};
    }
    state={day,built,ceiling,current,prior};
    return {status:apply?'stored':'preview',day,reset,bytes,count:Math.min(1000,current.length+prior.length)};
  };
}
