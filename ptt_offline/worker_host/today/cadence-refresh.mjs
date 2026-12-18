import {refreshTodayDiscovery} from './discovery-refresh.mjs';
import {writeEvidence} from './store.mjs';

const ID=/^[A-Za-z0-9_-]{11}$/;
const CHANNEL=/^UC[A-Za-z0-9_-]{22}$/;

function iso(x){return x?new Date(x).toISOString().replace(/\.\d{3}Z$/,'Z'):null;}
function same(a,b){return (a??null)===(b??null);}
function sameLifecycleFacts(base,evidence){
  return base.publisher_channel_id===evidence.channel_id &&
    base.roster_version===evidence.roster_version &&
    base.channel_group===evidence.group &&
    base.title===evidence.title &&
    (base.channel_name??'')===(evidence.channel_name??'') &&
    base.lifecycle_state===evidence.lifecycle_state &&
    same(base.scheduled_start,evidence.scheduled_start) &&
    same(base.actual_start,evidence.actual_start) &&
    same(base.actual_end,evidence.actual_end) &&
    base.source_label===evidence.source_label;
}

export async function refreshKnownTodayLifecycle(env,{fetchImpl=fetch,now=new Date(),limit=50,maxBatches=3}={}){
  if(env?.TODAY_CADENCE_ENABLED!=='true')return {status:'disabled',requests:0,updated:0};
  if(!env?.DB?.prepare||!env?.YOUTUBE_API_KEY)throw Error('Today cadence configuration missing');
  if(!Number.isInteger(limit)||limit<1||limit>50)throw Error('invalid lifecycle refresh limit');
  if(!Number.isInteger(maxBatches)||maxBatches<1||maxBatches>5)throw Error('invalid lifecycle refresh maxBatches');

  const observed_at=now.toISOString().replace(/\.\d{3}Z$/,'Z');
  const unknownCheckCutoff=new Date(now.getTime()-2*3600_000).toISOString().replace(/\.\d{3}Z$/,'Z');
  const unknownMaxAgeCutoff=new Date(now.getTime()-24*3600_000).toISOString().replace(/\.\d{3}Z$/,'Z');
  const totalLimit=limit*maxBatches;

  // Single indexed SELECT (up to 150 rows), then chunk in memory into <=50-ID YouTube videos.list calls.
  const got=await env.DB.prepare(`
    SELECT video_id,publisher_channel_id,roster_version,channel_group,title,channel_name,lifecycle_state,
      lifecycle_observed_at,checked_at,scheduled_start,actual_start,actual_end,source_label,
      EXISTS(
        SELECT 1 FROM public_today_websub_events e
        WHERE e.video_id=public_today_canonical.video_id AND e.status='processed'
      ) AS from_discovery
    FROM public_today_canonical
    WHERE (
      lifecycle_state IN ('live','upcoming')
      AND (checked_at IS NULL OR checked_at<?)
    ) OR (
      lifecycle_state='unknown'
      AND COALESCE(actual_start,scheduled_start,lifecycle_observed_at)>=?
      AND (checked_at IS NULL OR checked_at<?)
    )
    ORDER BY
      CASE lifecycle_state
        WHEN 'live' THEN 0
        WHEN 'upcoming' THEN 1
        ELSE 2
      END ASC,
      checked_at ASC,
      video_id ASC
    LIMIT ?`).bind(observed_at,unknownMaxAgeCutoff,unknownCheckCutoff,totalLimit).all();

  const seen=new Set();
  const allRows=[];
  for(const r of got.results??[]){
    const id=r?.video_id??'';
    if(ID.test(id)&&!seen.has(id)){seen.add(id);allRows.push(r);}
  }
  if(!allRows.length)return {status:'idle',requests:0,updated:0,selected:0};

  let requests=0,updated=0,unchanged=0,missing=0,removed_non_live=0;
  const checkedOnlyIds=[];
  const missingIds=[];

  for(let offset=0;offset<allRows.length;offset+=limit){
    const rows=allRows.slice(offset,offset+limit);
    const ids=rows.map(r=>r.video_id);
    const url=new URL('https://www.googleapis.com/youtube/v3/videos');
    url.searchParams.set('part','snippet,liveStreamingDetails');
    url.searchParams.set('id',ids.join(','));
    url.searchParams.set('key',String(env.YOUTUBE_API_KEY));
    const response=await fetchImpl(url.toString(),{
      headers:{accept:'application/json'},
      signal:AbortSignal.timeout(12000)
    });
    if(!response.ok)throw Error('YouTube videos.list failed HTTP '+response.status);
    requests++;
    const payload=await response.json();
    if(!Array.isArray(payload.items))throw Error('malformed videos.list');
    const byId=new Map(payload.items.map(item=>[item.id,item]));
    const expected=new Map(rows.map(r=>[r.video_id,r]));

    for(const id of ids){
      const base=expected.get(id),v=byId.get(id),s=v?.snippet,d=v?.liveStreamingDetails??{};
      if(!base||!v||!s){
        missing++;
        missingIds.push(id);
        continue;
      }
      if(!CHANNEL.test(base.publisher_channel_id??'')||s.channelId!==base.publisher_channel_id)throw Error('publisher mismatch');
      const actualEnd=iso(d.actualEndTime),actualStart=iso(d.actualStartTime),scheduled=iso(d.scheduledStartTime);
      const hasLivestreamEvidence=Boolean(
        actualEnd || actualStart || scheduled ||
        s.liveBroadcastContent==='live' || s.liveBroadcastContent==='upcoming'
      );
      if(!hasLivestreamEvidence && Boolean(base.from_discovery)){
        await env.DB.prepare('DELETE FROM public_today_canonical WHERE video_id=?').bind(id).run();
        removed_non_live++;
        continue;
      }
      const lifecycle=actualEnd?'ended':s.liveBroadcastContent==='live'?'live':
        s.liveBroadcastContent==='upcoming'?'upcoming':actualStart?'live':'unknown';
      const evidence={
        video_id:id,
        channel_id:base.publisher_channel_id,
        roster_version:base.roster_version,
        group:base.channel_group,
        title:String(s.title??base.title??''),
        channel_name:String(s.channelTitle??base.channel_name??''),
        lifecycle_state:lifecycle,
        observed_at,
        scheduled_start:scheduled,
        actual_start:actualStart,
        actual_end:actualEnd,
        source_label:'YouTube'
      };

      if(sameLifecycleFacts(base,evidence)){
        unchanged++;
        checkedOnlyIds.push(id);
        continue;
      }

      const result=await writeEvidence(env.DB,evidence);
      if(result.changed)updated++;
    }
  }

  // Keep bind count <= 90 per UPDATE (D1/SQLite safe parameter bound).
  const WRITE_CHUNK=90;
  for(let i=0;i<checkedOnlyIds.length;i+=WRITE_CHUNK){
    const chunk=checkedOnlyIds.slice(i,i+WRITE_CHUNK);
    const placeholders=chunk.map(()=>'?').join(',');
    await env.DB.prepare(`UPDATE public_today_canonical
      SET checked_at=?
      WHERE video_id IN (${placeholders})`)
      .bind(observed_at,...chunk).run();
  }
  for(let i=0;i<missingIds.length;i+=WRITE_CHUNK){
    const chunk=missingIds.slice(i,i+WRITE_CHUNK);
    const placeholders=chunk.map(()=>'?').join(',');
    await env.DB.prepare(`UPDATE public_today_canonical
      SET lifecycle_state='unknown', checked_at=?
      WHERE video_id IN (${placeholders}) AND lifecycle_state!='ended'`)
      .bind(observed_at,...chunk).run();
  }

  return {
    status:'refreshed',
    requests,
    selected:allRows.length,
    updated,
    unchanged,
    missing,
    removed_non_live
  };
}

export function shouldRunLifecycleRefresh(now){
  if(!(now instanceof Date)||Number.isNaN(now.getTime()))throw Error('invalid lifecycle cadence time');
  return now.getUTCMinutes()%5===0;
}

export function mountTodayCadence(base,{fetchImpl=fetch}={}){
  if(!base||typeof base.fetch!=='function')throw Error('existing combined worker required');
  return {
    fetch:(request,env,ctx)=>base.fetch(request,env,ctx),
    async scheduled(event,env,ctx){
      if(typeof base.scheduled==='function')await base.scheduled(event,env,ctx);
      const now=Number.isFinite(event?.scheduledTime)?new Date(event.scheduledTime):new Date();
      const lifecycle=shouldRunLifecycleRefresh(now)
        ? await refreshKnownTodayLifecycle(env,{fetchImpl,now})
        : {status:'cadence_skip',requests:0,updated:0};
      const discovery=await refreshTodayDiscovery(env,{fetchImpl,now});
      return {lifecycle,discovery};
    }
  };
}
