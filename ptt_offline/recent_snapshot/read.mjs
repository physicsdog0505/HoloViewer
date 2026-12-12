// Optional cache of already published rows. Never trust this table for writes,
// checkpoints, history completeness, or the incremental tail cursor.
export const MAX_BYTES = 1800000;
export const REBUILD_MS = 15 * 60_000;
export const MAX_AGE_MS = REBUILD_MS + 75_000;
export const FIELDS = ['push_id','aid','source_line','kind','author','content',
  'occurred_at','floor','source_url'];
export const TOP = 'SELECT COALESCE(MAX(rowid),0) AS ceiling FROM ptt_pushes';
export const cols=FIELDS.join(',');
export const delta=`SELECT day,${cols} FROM ptt_pushes NOT INDEXED
 WHERE rowid>? AND rowid<=? AND day IN (?,?)`;
const desc=(a,b)=>a===b?0:a>b?-1:1;
export function append(old,added){
  const byId=new Map(old.map(r=>[r.push_id,r]));
  for(const r of added)byId.set(r.push_id,Object.fromEntries(FIELDS.map(k=>[k,r[k]])));
  return [...byId.values()].sort((a,b)=>desc(a.occurred_at,b.occurred_at)||
    desc(a.aid,b.aid)||desc(a.source_line,b.source_line)||desc(a.push_id,b.push_id)).slice(0,1001);
}

const encoder = new TextEncoder();

export async function checksum(day, ceiling, built, checked, payload) {
  const bytes = encoder.encode([day,ceiling,built,checked,payload].join('\n'));
  const hash = await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}

// A single statement observes the snapshot and insertion watermark together.
// Small gaps use an indexed rowid range, never a second full window.
export const READ = `SELECT ceiling,built_ms,checked_ms,digest,payload,(${TOP}) AS tip
 FROM ptt_recent_snapshot WHERE id=1 AND day=?`;

export async function readSnapshot(db, day, previous, now) {
  try {
    const row = await db.prepare(READ).bind(day).first();
    if (!row) return null;
    const {ceiling,tip,built_ms:built,checked_ms:checked,digest,payload} = row;
    if (![ceiling,tip,built,checked].every(Number.isSafeInteger) ||
        ceiling<0 || tip<ceiling || tip-ceiling>100 || built>checked || checked>now ||
        now-built>MAX_AGE_MS || typeof payload!=='string' ||
        encoder.encode(payload).length>MAX_BYTES ||
        await checksum(day,ceiling,built,checked,payload)!==digest) return null;
    let {current,prior}=JSON.parse(payload);
    if (![current,prior].every(a=>Array.isArray(a)&&a.length<=1001)) return null;
    const rows=current.concat(prior);
    const ids = new Set();
    for (const r of rows) {
      if (!r || typeof r.push_id!=='string' || !r.push_id || ids.has(r.push_id) ||
          typeof r.aid!=='string' || !Number.isSafeInteger(r.source_line) ||
          typeof r.occurred_at!=='string' || typeof r.author!=='string' ||
          typeof r.content!=='string' || !FIELDS.every(k=>Object.hasOwn(r,k)) ||
          ![r.kind,r.floor,r.source_url].every(v=>v===null||typeof v==='string'||typeof v==='number'))
        return null;
      ids.add(r.push_id);
    }
    if (tip>ceiling) {
      const added=(await db.prepare(delta).bind(ceiling,tip,day,previous).all()).results;
      if (!Array.isArray(added)) return null;
      current=append(current,added.filter(r=>r.day===day));
      prior=append(prior,added.filter(r=>r.day===previous));
    }
    return current.concat(current.length>1000?[]:current.length===1000?prior.slice(0,1):prior);
  } catch {
    // Includes a deployment before migration or failure of the optional read.
    return null;
  }
}
