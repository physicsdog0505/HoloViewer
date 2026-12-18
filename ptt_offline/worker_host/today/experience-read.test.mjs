import test from 'node:test';
import assert from 'node:assert/strict';
import {detectCollabCandidates} from './experience-read.mjs';

const C1='UC'+'A'.repeat(22);
const C2='UC'+'B'.repeat(22);
const C3='UC'+'C'.repeat(22);

test('explicit HoloARK candidates preserve accepted 06:00 Taipei event-day grouping',()=>{
  const events=detectCollabCandidates([
    {video_id:'aaaaaaaaaaa',channel_id:C1,channel_name:'A',title:'【ホロARK】day',lifecycle_state:'live',actual_start:'2026-10-15T16:30:00Z'},
    {video_id:'bbbbbbbbbbb',channel_id:C2,channel_name:'B',title:'【ホロARK】day',lifecycle_state:'live',actual_start:'2026-10-15T17:10:00Z'},
  ]);
  assert.equal(events.length,1);
  assert.equal(events[0].candidate,true);
  assert.equal(events[0].event_id,'ark:2026-10-15');
  assert.deepEqual(events[0].streams.map(x=>x.video_id),['aaaaaaaaaaa','bbbbbbbbbbb']);
  assert.equal(events[0].sync.available,false);
});

test('generic shared-topic requires distinct channels and starts within 20 minutes',()=>{
  const rows=[
    {video_id:'aaaaaaaaaaa',channel_id:C1,channel_name:'A',title:'Misty Mountain Gaming Collab Cooking',lifecycle_state:'upcoming',scheduled_start:'2026-10-16T10:00:00Z'},
    {video_id:'bbbbbbbbbbb',channel_id:C2,channel_name:'B',title:'Misty Mountain Gaming Collab Dinner',lifecycle_state:'upcoming',scheduled_start:'2026-10-16T10:15:00Z'},
    {video_id:'ccccccccccc',channel_id:C3,channel_name:'C',title:'Misty Mountain Gaming Collab Later',lifecycle_state:'upcoming',scheduled_start:'2026-10-16T11:00:00Z'},
  ];
  const events=detectCollabCandidates(rows);
  assert.equal(events.length,1);
  assert.equal(events[0].event_key,'shared-topic');
  assert.deepEqual(events[0].streams.map(x=>x.video_id),['aaaaaaaaaaa','bbbbbbbbbbb']);
});

test('verified ended POVs expose relative sync offsets only with actual bounds',()=>{
  const events=detectCollabCandidates([
    {video_id:'aaaaaaaaaaa',channel_id:C1,channel_name:'A',title:'【ホロARK】day',lifecycle_state:'ended',actual_start:'2026-10-15T15:00:00Z',actual_end:'2026-10-15T17:00:00Z'},
    {video_id:'bbbbbbbbbbb',channel_id:C2,channel_name:'B',title:'【ホロARK】day',lifecycle_state:'ended',actual_start:'2026-10-15T15:05:00Z',actual_end:'2026-10-15T17:05:00Z'},
  ]);
  assert.equal(events.length,1);
  assert.equal(events[0].sync.available,true);
  assert.equal(events[0].sync.basis,'youtube_actual_start');
  assert.equal(events[0].streams[0].sync_offset_ms,0);
  assert.equal(events[0].streams[1].sync_offset_ms,300000);
});

test('single stream or same-channel rows never become a collab event',()=>{
  assert.deepEqual(detectCollabCandidates([
    {video_id:'aaaaaaaaaaa',channel_id:C1,channel_name:'A',title:'Misty Mountain Gaming Collab',lifecycle_state:'live',actual_start:'2026-10-16T10:00:00Z'}
  ]),[]);
  assert.deepEqual(detectCollabCandidates([
    {video_id:'aaaaaaaaaaa',channel_id:C1,channel_name:'A',title:'Misty Mountain Gaming Collab',lifecycle_state:'live',actual_start:'2026-10-16T10:00:00Z'},
    {video_id:'bbbbbbbbbbb',channel_id:C1,channel_name:'A',title:'Misty Mountain Gaming Collab',lifecycle_state:'live',actual_start:'2026-10-16T10:05:00Z'}
  ]),[]);
});

test('unrelated same-time YouTube streams never merge via source_label',()=>{
  const C3='UC'+'C'.repeat(22);
  const C4='UC'+'D'.repeat(22);
  const events=detectCollabCandidates([
    {video_id:'vcr00000001',channel_id:C1,channel_name:'Uyu',source_label:'YouTube',title:'VCRSTORY #6',lifecycle_state:'live',actual_start:'2026-12-18T09:20:00Z'},
    {video_id:'vcr00000002',channel_id:C2,channel_name:'Fuma',source_label:'YouTube',title:'VCRSTORY #6 回胴王',lifecycle_state:'live',actual_start:'2026-12-18T09:22:00Z'},
    {video_id:'mk000000001',channel_id:C3,channel_name:'Okayu',source_label:'YouTube',title:'【#ホロ年末CUP2026】本番当日',lifecycle_state:'upcoming',scheduled_start:'2026-12-18T09:30:00Z'},
    {video_id:'mk000000002',channel_id:C4,channel_name:'Miko',source_label:'YouTube',title:'【#ホロ年末CUP2026】本番いくにぇ',lifecycle_state:'upcoming',scheduled_start:'2026-12-18T09:30:00Z'}
  ]);
  assert.equal(events.length,2,'VCRSTORY and Mario Kart must stay two separate events');
  assert.deepEqual(events.map(e=>e.streams.map(s=>s.video_id).sort()).sort(),[
    ['mk000000001','mk000000002'],
    ['vcr00000001','vcr00000002']
  ]);
});

test('shared #hashtag groups streams across >20min window and supports TODAY_COLLAB_OVERRIDES_JSON',()=>{
  const C3='UC'+'C'.repeat(22);
  const events=detectCollabCandidates([
    {video_id:'mkA00000001',channel_id:C1,channel_name:'GroupA',title:'【#ホロ年末CUP2026】A組',lifecycle_state:'live',actual_start:'2026-12-18T09:00:00Z'},
    {video_id:'mkB00000002',channel_id:C2,channel_name:'GroupB',title:'【＃ホロ年末CUP2026】B組',lifecycle_state:'upcoming',scheduled_start:'2026-12-18T11:30:00Z'},
    {video_id:'bad00000003',channel_id:C3,channel_name:'Excluded',title:'【#ホロ年末CUP2026】Noise',lifecycle_state:'live',actual_start:'2026-12-18T09:05:00Z'}
  ],JSON.stringify({exclude_video_ids:['bad00000003']}));
  assert.equal(events.length,1);
  assert.equal(events[0].event_key,'hashtag');
  assert.match(events[0].event_id,/^hashtag:2026-12-18:[0-9a-f]{8}$/);
  assert.deepEqual(events[0].streams.map(s=>s.video_id),['mkA00000001','mkB00000002']);

  const pinned=detectCollabCandidates([
    {video_id:'nye00000001',channel_id:C1,channel_name:'Official',title:'2026-2027 年越し特別番組',lifecycle_state:'upcoming',scheduled_start:'2026-12-31T13:00:00Z'},
    {video_id:'nye00000002',channel_id:C2,channel_name:'Side',title:'年越しカウントダウン裏話',lifecycle_state:'upcoming',scheduled_start:'2026-12-31T15:00:00Z'}
  ],JSON.stringify({pin_rules:[{id:'nye-2026',label:'ホロライブ跨年特別節目',match:['年越し'],day:'2026-12-31'}]}));
  assert.equal(pinned.length,1);
  assert.equal(pinned[0].event_id,'pinned:2026-12-31:nye-2026');
  assert.equal(pinned[0].label,'ホロライブ跨年特別節目');
});
