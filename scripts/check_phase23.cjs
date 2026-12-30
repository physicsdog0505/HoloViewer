// Offline cold-load estimate. Count static local JS/CSS once per URL per page.
// No live requests, images, API bodies, device timings or traffic weighting.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const {gzipSync} = require('node:zlib');
const {createHash} = require('node:crypto');
const base = process.argv[2] || '8f62249bffc3145bfc16369c1e459ca08a75c58d';
const routes = ['', 'viewer','watchalong-viewer','m','discuss','me','daily','ptt-today',
  'learn','glossary','oshi','textbook','privacy','terms','aki','haato','ayame','azki',
  'miko','pekora','robocosan','sora','subaru','suisei'];
const cache = new Map();
function asset(old,path) {
  const key = old+path;
  if (!cache.has(key)) {
    const data = old ? execFileSync('git',['show',base+':'+path],{maxBuffer:8*1024*1024}) : fs.readFileSync(path);
    assert.ok(data.length,path);
    const hash = createHash('sha256').update(data).digest('hex').slice(0,8);
    cache.set(key,{gzip:gzipSync(data).length,hash,data});
  }
  return cache.get(key);
}
function measure(old,path) {
  const html = asset(old,path).data.toString().replace(/<!--[\s\S]*?-->/g,'');
  const urls = new Set(), hints = [];
  for (const [tag] of html.matchAll(/<(?:script|link)\b[^>]*>/gi)) {
    const url = tag.match(/\b(?:src|href)=["'](\/assets\/[^"'?]+\.(?:js|css)(?:\?[^"']*)?)["']/i)?.[1];
    if (!url) continue;
    if (/\brel=["']preload["']/.test(tag)) hints.push(url);
    else if (/^<script\b|\brel=["']stylesheet["']/i.test(tag)) urls.add(url);
  }
  for (const url of hints) assert.ok(urls.has(url),path+' unmatched preload '+url);
  assert.ok(urls.size,path);
  let gzip=0;
  for (const url of urls) {
    const file='site'+url.split('?')[0];
    const current=asset(old,file);
    gzip+=current.gzip;
    if (!old && !file.includes('/home-digest.') && current.hash!==asset(true,file).hash) {
      assert.equal(url.split('?')[1],'v='+current.hash,path+' stale version '+url);
    }
  }
  return gzip;
}
let totalBefore=0,totalAfter=0;
for (const route of routes) {
  const path='site/'+(route?route+'/':'')+'index.html';
  const before=measure(true,path),after=measure(false,path);
  console.log(path,before,after,((after/before-1)*100).toFixed(2)+'%');
  totalBefore+=before;
  totalAfter+=after;
}
console.log('Separate cold loads, gzip bytes',totalBefore,totalAfter);
