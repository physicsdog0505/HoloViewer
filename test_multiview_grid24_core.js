'use strict';
const assert=require('assert');
const Core=require('./site/assets/multiview-grid24-core.js');

// 1. Parse real user-provided Holodex Multiview URL (5 videos + 2 adjacent chats merged into 1 unified panel)
const sampleUrl='https://holodex.net/multiview/AAIMoNNxUcxpXcM%2CAMIMiJqQojGuZGM%2CIAIMN2ceXGfhRto%2CIMEMchat0%2CMMEMchat1%2CQAIMHhYw2jQ3D_I%2CQMIMKwch3yTEk98';
const parsed=Core.parseHolodexMultiview(sampleUrl);
assert.strictEqual(parsed.ok,true,'Should parse valid Holodex URL');
assert.strictEqual(parsed.cells.length,6,'Should decode 5 videos + 1 merged unified chat panel');
assert.deepStrictEqual(parsed.videoIds,['oNNxUcxpXcM','iJqQojGuZGM','N2ceXGfhRto','HhYw2jQ3D_I','Kwch3yTEk98']);

const v1=parsed.cells.find(c=>c.videoId==='oNNxUcxpXcM');
assert.deepStrictEqual({x:v1.x,y:v1.y,w:v1.w,h:v1.h},{x:0,y:0,w:8,h:12});

const ptt0=parsed.cells.find(c=>c.kind==='ptt');
assert.ok(ptt0,'Adjacent chat0+chat1 should merge into one unified ptt0 cell');
assert.deepStrictEqual({x:ptt0.x,y:ptt0.y,w:ptt0.w,h:ptt0.h},{x:8,y:12,w:8,h:12});

// 2. Round-trip encode (Holodex-compatible & internal)
const holodexUrl=Core.toHolodexUrl(parsed.cells);
assert.ok(holodexUrl.startsWith('https://holodex.net/multiview/'));
const reparsed=Core.parseHolodexMultiview(holodexUrl);
assert.strictEqual(reparsed.ok,true);
assert.strictEqual(reparsed.cells.length,6);
assert.deepStrictEqual(reparsed.videoIds,parsed.videoIds);

const internalEncoded=Core.encodeHolodexMultiview(parsed.cells,{holodexCompat:false});
assert.ok(internalEncoded.includes('IMIMptt0'),'Internal encoding preserves merged ptt0');

// 3. Swap cells by dragging center onto another cell
const swapRes=Core.moveOrSwapCell(parsed.cells,'video:oNNxUcxpXcM',16,0);
assert.strictEqual(swapRes.action,'swap');
assert.strictEqual(swapRes.swappedWith,'video:HhYw2jQ3D_I');
const movedV1=swapRes.cells.find(c=>c.videoId==='oNNxUcxpXcM');
const movedV4=swapRes.cells.find(c=>c.videoId==='HhYw2jQ3D_I');
assert.deepStrictEqual({x:movedV1.x,y:movedV1.y,w:movedV1.w,h:movedV1.h},{x:16,y:0,w:8,h:12});
assert.deepStrictEqual({x:movedV4.x,y:movedV4.y,w:movedV4.w,h:movedV4.h},{x:0,y:0,w:8,h:12});

// 4. Resize cell without overlapping neighbors
const twoCells=[
 {id:'video:aaaaaaaaaaa',kind:'video',videoId:'aaaaaaaaaaa',x:0,y:0,w:10,h:12},
 {id:'ptt0',kind:'ptt',chatIndex:0,x:14,y:0,w:6,h:24}
];
const resizeRes=Core.resizeCell(twoCells,'video:aaaaaaaaaaa',18,16);
assert.strictEqual(resizeRes.changed,true);
const resizedA=resizeRes.cells.find(c=>c.id==='video:aaaaaaaaaaa');
assert.strictEqual(resizedA.w,14,'Width must clamp at neighbor x=14');
assert.strictEqual(resizedA.h,16,'Height can grow freely to 16');

// 5. Default layout & syncing streams (Holodex N-cell auto-reflow)
const baseLayout=Core.buildDefaultLayout(['aaaaaaaaaaa','bbbbbbbbbbb'],{includePtt:true,preset:'auto'});
assert.strictEqual(baseLayout.length,3);
const synced=Core.syncCellsWithStreams(baseLayout,['aaaaaaaaaaa','bbbbbbbbbbb','ccccccccccc'],{includePtt:true});
assert.strictEqual(synced.filter(c=>c.kind==='video').length,3,'Should auto-reflow with new video');
assert.strictEqual(synced.length,4,'3 videos + 1 chat = 4-cell 2x2 grid');

// 6. Video-only 7-stream Holodex URL -> +chat gives full-height 6x24 PTT column, remove reflows back to full 7-cell
const sevenVideoUrl='https://holodex.net/multiview/AAJMoNNxUcxpXcM%2CAMJMiJqQojGuZGM%2CJAJMN2ceXGfhRto%2CJMJMHhYw2jQ3D_I%2CSAGIKwch3yTEk98%2CSIGIPZT_3RynGKY%2CSQGIm8jVzrmn2U4';
const parsed7=Core.parseHolodexMultiview(sevenVideoUrl);
assert.strictEqual(parsed7.ok,true);
assert.strictEqual(parsed7.cells.length,7);
assert.strictEqual(parsed7.cells.some(c=>c.kind==='ptt'||c.kind==='chat'),false);

const withChat8=Core.addPttColumn(parsed7.cells);
assert.strictEqual(withChat8.length,8);
const pttCell8=withChat8.find(c=>c.kind==='ptt');
assert.deepStrictEqual({x:pttCell8.x,y:pttCell8.y,w:pttCell8.w,h:pttCell8.h},{x:18,y:0,w:6,h:24},'Chat should get a full-height 6x24 right column');
for(let i=0;i<withChat8.length;i++){
 for(let j=i+1;j<withChat8.length;j++){
  assert.strictEqual(Core.rectsOverlap(withChat8[i],withChat8[j]),false,`Cells ${withChat8[i].id} and ${withChat8[j].id} must not overlap`);
 }
}

const afterRemovePtt=Core.removeCell(withChat8,'ptt0');
assert.strictEqual(afterRemovePtt.length,7);
assert.deepStrictEqual({x:afterRemovePtt[0].x,y:afterRemovePtt[0].y,w:afterRemovePtt[0].w,h:afterRemovePtt[0].h},{x:0,y:0,w:9,h:12},'Removing chat should cleanly reflow back to 7-cell full-screen layout');
// Verify syncCellsWithStreams does NOT resurrect removed ptt0
const syncedAfterRemove=Core.syncCellsWithStreams(afterRemovePtt,parsed7.videoIds,{includePtt:true});
assert.strictEqual(syncedAfterRemove.some(c=>c.kind==='ptt'),false,'syncCellsWithStreams must not resurrect removed chat panel');

// 7. All 8 built-in presets must have zero overlaps
for(const presetName of ['auto','focus-2','focus-4','stage-strip','dual-chat','twin-4','grid-5-center','equal-full']){
 const pCells=Core.buildDefaultLayout(parsed7.videoIds,{includePtt:presetName!=='equal-full',preset:presetName});
 assert.ok(pCells.length>=2,`${presetName} should produce valid cells`);
 for(let i=0;i<pCells.length;i++){
  for(let j=i+1;j<pCells.length;j++){
   assert.strictEqual(Core.rectsOverlap(pCells[i],pCells[j]),false,`${presetName}: ${pCells[i].id} and ${pCells[j].id} must not overlap`);
  }
 }
}

// 8. Smooth Focus family progression (3 -> 4 videos) and adaptive reflow on stream toggle
const f3=Core.buildDefaultLayout(['aaaaaaaaaaa','bbbbbbbbbbb','ccccccccccc'],{includePtt:true,preset:'focus'});
assert.strictEqual(f3.length,4,'focus with 3 vids + chat = 4 cells (1+2+chat)');
const f4=Core.syncCellsWithStreams(f3,['aaaaaaaaaaa','bbbbbbbbbbb','ccccccccccc','ddddddddddd'],{includePtt:true,family:'focus'});
assert.strictEqual(f4.length,5,'focus 3->4 vids + chat = 5 cells (1+3+chat)');
assert.strictEqual(f4[0].w,16,'focus 1+3+chat keeps main video wide on left');
for(let i=0;i<f4.length;i++){
 for(let j=i+1;j<f4.length;j++){
  assert.strictEqual(Core.rectsOverlap(f4[i],f4[j]),false,'focus 1+3+chat must not overlap');
 }
}
const customBase=[
 {id:'video:aaaaaaaaaaa',kind:'video',videoId:'aaaaaaaaaaa',x:0,y:0,w:12,h:24},
 {id:'ptt0',kind:'ptt',chatIndex:0,x:18,y:0,w:6,h:24}
];
const customAdded=Core.syncCellsWithStreams(customBase,['aaaaaaaaaaa','bbbbbbbbbbb'],{includePtt:true,family:'custom'});
assert.strictEqual(customAdded.length,3,'Adding a stream adaptively reflows to 2 videos + full-height PTT');
const pttAfterToggle=customAdded.find(c=>c.kind==='ptt');
assert.deepStrictEqual({x:pttAfterToggle.x,y:pttAfterToggle.y,w:pttAfterToggle.w,h:pttAfterToggle.h},{x:18,y:0,w:6,h:24});

// 9. 14-stream Minecraft collab stress test (zero overlaps in auto)
const mc14=['HhYw2jQ3D_I','5CumhTtWF-Y','dabPXAppHa8','fDHG1c-OzPw','FFSQWjZnH1A','fzOmYrKDHJg','hReJcn6vJdg','ifGSIlYODVA','LWOM6SrxCdQ','M6-VCnoeq-4','QxCB_K8as94','Y68SoknZFv4','ykQg3EKKTaA','z2Gdu35dSiI'];
const mcLayout=Core.buildDefaultLayout(mc14,{includePtt:true,preset:'auto'});
assert.strictEqual(mcLayout.length,15,'14 videos + 1 chat = 15 cells');
for(let i=0;i<mcLayout.length;i++){
 for(let j=i+1;j<mcLayout.length;j++){
  assert.strictEqual(Core.rectsOverlap(mcLayout[i],mcLayout[j]),false,'14-stream layout must not overlap');
 }
}

// 10. Invalid URL safety
assert.strictEqual(Core.parseHolodexMultiview('https://holodex.net/multiview').ok,false);
assert.strictEqual(Core.parseHolodexMultiview('').ok,false);

// 11. YouTube IFrame 200x200px minimum video-cell guardrail
assert.strictEqual(Core.MIN_VIDEO_PX,200);
const span1280=Core.minVideoGridSpan(1280/24,720/24);
assert.deepStrictEqual(span1280,{minW:4,minH:7},'1280x720 grid requires at least 4x7 cells to stay >= 200x200px');
const resizeBase=[
 {id:'video:aaaaaaaaaaa',kind:'video',videoId:'aaaaaaaaaaa',x:0,y:0,w:12,h:12},
 {id:'ptt0',kind:'ptt',chatIndex:0,x:18,y:0,w:6,h:24}
];
const vidResized=Core.resizeCell(resizeBase,'video:aaaaaaaaaaa',2,2,span1280);
const vCell=vidResized.cells.find(c=>c.id==='video:aaaaaaaaaaa');
assert.deepStrictEqual({w:vCell.w,h:vCell.h},{w:4,h:7},'video cell must clamp to >= 200x200px span');
const pttResized=Core.resizeCell(resizeBase,'ptt0',3,4,span1280);
const pCell=pttResized.cells.find(c=>c.id==='ptt0');
assert.deepStrictEqual({w:pCell.w,h:pCell.h},{w:3,h:4},'ptt chat cell may still resize to MIN_W x MIN_H');

console.log('test_multiview_grid24_core.js: ALL PASSED');
