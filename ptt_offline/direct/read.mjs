// Optional one-row copy. Canonical history, gap evidence and cursors stay in D1.
export const FIELDS=['push_id','aid','source_line','kind','author','content',
  'occurred_at','floor','source_url'];
const MAX_BYTES=1800000,MAX_CANDIDATES=2000,SOURCE_MAX_AGE_MS=5*60_000;
const taipeiDay=ms=>new Date(ms+28800000).toISOString().slice(0,10);
const encoder=new TextEncoder();
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');

async function digest(payload){
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(payload))));
}

function aidMatchesUrl(aid,url){
  const match=/^https:\/\/www\.ptt\.cc\/bbs\/C_Chat\/M\.(\d{9,10})\.A\.([a-fA-F0-9]{3})\.html$/.exec(url);
  if(!match)return false;
  const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  const value=(BigInt(match[1])<<12n)|BigInt(parseInt(match[2],16));
  let expected='';
  for(let index=7;index>=0;index--)expected+=alphabet[Number((value>>BigInt(6*index))&63n)];
  return aid===expected;
}

// Share only the outstanding SQL read. Each request checks its own clock and scope.
const pendingRows = new WeakMap();
async function readRow(db) {
  if (pendingRows.has(db)) return pendingRows.get(db);
  const result=db.prepare(`SELECT generated_ms,source_checked_ms,digest,payload
      FROM ptt_direct_snapshot WHERE id=1`).first();
  pendingRows.set(db,result);
  try { return await result; } finally { pendingRows.delete(db); }
}

export async function readDirect(db,now,onlyToday=false) {
  try {
    const row=await readRow(db);
    if(!row || ![row.generated_ms,row.source_checked_ms].every(Number.isSafeInteger) ||
       row.generated_ms>now || row.source_checked_ms>row.generated_ms ||
       now-row.generated_ms>90_000 || now-row.source_checked_ms>SOURCE_MAX_AGE_MS ||
       taipeiDay(row.generated_ms)!==taipeiDay(now) || typeof row.payload!=='string' ||
       !/^[a-f0-9]{64}$/.test(row.digest) ||
       encoder.encode(row.payload).length>MAX_BYTES || await digest(row.payload)!==row.digest)return null;
    const {candidates,more}=JSON.parse(row.payload);
    if(!Array.isArray(candidates)||!candidates.length||candidates.length>MAX_CANDIDATES||
       typeof more!=='boolean')return null;
    const ids=new Set(),today=taipeiDay(now),previous=taipeiDay(now-86400000);
    const current=[];
    for(const push of candidates){
      if(!push || !FIELDS.every(key=>Object.hasOwn(push,key)) ||
         Object.keys(push).length!==FIELDS.length ||
         !/^ptt:v1:[a-f0-9]{64}$/.test(push.push_id) || ids.has(push.push_id) ||
         typeof push.aid!=='string'||!Number.isSafeInteger(push.source_line)||push.source_line<1||
         typeof push.author!=='string'||typeof push.content!=='string'||
         typeof push.occurred_at!=='string'||![null,'推','噓','→'].includes(push.kind)||
         !(push.floor===null||Number.isSafeInteger(push.floor)&&push.floor>0)||
         !aidMatchesUrl(push.aid,push.source_url))return null;
      const time=Date.parse(push.occurred_at),day=taipeiDay(time);
      if(!Number.isFinite(time)||time>row.generated_ms||(day!==today&&day!==previous))return null;
      ids.add(push.push_id);
      if(day===today)current.push(push);
    }
    if(onlyToday&&!current.length)return null;
    return {rows:onlyToday?current:candidates,more};
  }catch{
    return null;
  }
}
