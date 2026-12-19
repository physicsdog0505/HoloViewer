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

// 5. Add extra chat cell & sync streams
const baseLayout=Core.buildDefaultLayout(['aaaaaaaaaaa','bbbbbbbbbbb'],{includePtt:true,preset:'auto'});
assert.strictEqual(baseLayout.length,3);
const withExtra=Core.addExtraChatCell(baseLayout,2);
assert.strictEqual(withExtra.length,4,'Should split PTT or find space for extra chat');
assert.ok(withExtra.some(c=>c.kind==='chat'));

const synced=Core.syncCellsWithStreams(baseLayout,['aaaaaaaaaaa','bbbbbbbbbbb','ccccccccccc'],{includePtt:true});
assert.strictEqual(synced.filter(c=>c.kind==='video').length,3,'Should auto-place new video');

// 6. Video-only 7-stream Holodex URL (fills 100% of 24x24, 0 chats) + full-column PTT add & remove
const sevenVideoUrl='https://holodex.net/multiview/AAJMoNNxUcxpXcM%2CAMJMiJqQojGuZGM%2CJAJMN2ceXGfhRto%2CJMJMHhYw2jQ3D_I%2CSAGIKwch3yTEk98%2CSIGIPZT_3RynGKY%2CSQGIm8jVzrmn2U4';
const parsed7=Core.parseHolodexMultiview(sevenVideoUrl);
assert.strictEqual(parsed7.ok,true);
assert.strictEqual(parsed7.cells.length,7);
assert.strictEqual(parsed7.cells.some(c=>c.kind==='ptt'||c.kind==='chat'),false);

const withPttCol=Core.addPttColumn(parsed7.cells,6);
assert.strictEqual(withPttCol.length,8);
const pttCol=withPttCol.find(c=>c.kind==='ptt');
assert.deepStrictEqual({x:pttCol.x,y:pttCol.y,w:pttCol.w,h:pttCol.h},{x:18,y:0,w:6,h:24},'PTT should get a full 6x24 right column');
// Verify zero overlaps after horizontal compression
for(let i=0;i<withPttCol.length;i++){
 for(let j=i+1;j<withPttCol.length;j++){
  assert.strictEqual(Core.rectsOverlap(withPttCol[i],withPttCol[j]),false,`Cells ${withPttCol[i].id} and ${withPttCol[j].id} must not overlap`);
 }
}

const afterRemovePtt=Core.removeCell(withPttCol,'ptt0');
assert.strictEqual(afterRemovePtt.length,7);
assert.strictEqual(Math.max(...afterRemovePtt.map(c=>c.x+c.w)),24,'Removing full-height right PTT column should expand videos back to 24 cols');
// Verify syncCellsWithStreams does NOT resurrect removed ptt0
const syncedAfterRemove=Core.syncCellsWithStreams(afterRemovePtt,parsed7.videoIds,{includePtt:true});
assert.strictEqual(syncedAfterRemove.some(c=>c.kind==='ptt'),false,'syncCellsWithStreams must not resurrect removed chat panel');

// 7. Invalid URL safety
assert.strictEqual(Core.parseHolodexMultiview('https://holodex.net/multiview').ok,false);
assert.strictEqual(Core.parseHolodexMultiview('').ok,false);

console.log('test_multiview_grid24_core.js: ALL PASSED');
