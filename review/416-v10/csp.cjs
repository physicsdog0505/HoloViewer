// CSP and merge-path regression checks for V10 dialogs and entry pages.
const fs=require('node:fs'),assert=require('node:assert/strict');
const read=p=>fs.readFileSync(p,'utf8');
let passed=0;
function check(name,fn){fn();console.log('PASS',name);passed++}

check('V10 dialog scripts have no inline style tags or attributes',()=>{
  for(const file of ['site/assets/agent-discovery.js','site/assets/viewer-controls.js']){
    const src=read(file);
    assert.equal(/<style[\s>]/i.test(src),false,file+' still injects <style>');
    assert.equal(/\sstyle\s*=/.test(src),false,file+' still injects style=');
  }
});
check('dialog styles live in external stylesheets',()=>{
  assert.match(read('site/index.html'),/href="\/assets\/agent-discovery\.css/);
  assert.match(read('site/viewer/index.html'),/href="\/assets\/viewer-controls\.css/);
  assert.match(read('site/assets/agent-discovery.css'),/\.hd-find/);
  assert.match(read('site/assets/viewer-controls.css'),/\.hd-viewer-controls/);
});
check('home entry uses root-relative assets',()=>{
  const html=read('site/index.html');
  assert.equal(/(?:src|href)="assets\//.test(html),false);
  assert.match(html,/src="\/assets\/agent-discovery\.js/);
  assert.match(html,/src="\/assets\/daily-digest\.js/);
});
check('music playback tabs sit outside the song lab dialog',()=>{
  const html=read('site/m/index.html');
  const dialog=html.slice(html.indexOf('<dialog id="songLab"'),html.indexOf('</dialog>'));
  assert.equal(dialog.includes('id="playbackTabs"'),false);
  assert.match(html,/id="playbackTabs"/);
  assert.match(html,/id="labOpen"/);
});
console.log(passed,'tests passed');
