// This copy is never authoritative for history, gap detection or cursor positions.
export const FIELDS=['push_id','aid','source_line','kind','author','content',
  'occurred_at','floor','source_url'];
const taipeiDay=ms=>new Date(ms+28800000).toISOString().slice(0,10);
export async function readDirect(db,now,onlyToday=false) {
  try {
    const row=await db.prepare('SELECT generated_ms,payload FROM ptt_direct_snapshot WHERE id=1').first();
    if(!row || !Number.isSafeInteger(row.generated_ms) || row.generated_ms>now ||
       now-row.generated_ms>90000 || taipeiDay(row.generated_ms)!==taipeiDay(now) ||
       typeof row.payload!=='string' || new TextEncoder().encode(row.payload).length>1800000) return null;
    const {pushes,more}=JSON.parse(row.payload);
    if(!Array.isArray(pushes)||pushes.length!==1000||typeof more!=='boolean')return null;
    const ids=new Set(), today=taipeiDay(now), previous=taipeiDay(now-86400000);
    let last=-Infinity, todayCount=0;
    for(const p of pushes){
      if(!p || !FIELDS.every(k=>Object.hasOwn(p,k)) || Object.keys(p).length!==FIELDS.length ||
         !/^ptt:v1:[a-f0-9]{64}$/.test(p.push_id) || ids.has(p.push_id) ||
         typeof p.aid!=='string'||!Number.isSafeInteger(p.source_line)||p.source_line<1||
         typeof p.author!=='string'||typeof p.content!=='string'||typeof p.occurred_at!=='string'||
         ![null,'推','噓','→'].includes(p.kind) ||
         !(p.floor===null||Number.isSafeInteger(p.floor)&&p.floor>0) ||
         !/^https:\/\/www\.ptt\.cc\/bbs\/C_Chat\/M\.\d+\.A\.[a-fA-F0-9]{3}\.html$/.test(p.source_url))return null;
      const time=Date.parse(p.occurred_at);
      if(!Number.isFinite(time)||time>row.generated_ms||time<last)return null;
      last=time;
      const day=taipeiDay(time);
      if(day===today)todayCount++;
      else if(day!==previous)return null;
      ids.add(p.push_id);
    }
    if(onlyToday && !todayCount)return null;
    return {pushes:onlyToday?pushes.slice(-todayCount):pushes,more};
  }catch{return null}
}
