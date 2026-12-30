// Run from repo root. Validate the initial resource graph without fetching assets.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const {execFileSync} = require("node:child_process");
const base = process.argv[2] || "8f62249bffc3145bfc16369c1e459ca08a75c58d";
function tags(html, pattern) {
  return Array.from(html.matchAll(pattern),m=>m[0]);
}
function url(tag) {
  return tag.match(/(?:src|href)="([^"]+)"/)[1];
}
function graph(html) {
  return {
    scripts:tags(html,/<script\b[^>]*\bsrc="[^"]+"[^>]*>/g),
    styles:tags(html,/<link rel="stylesheet"[^>]*>/g),
    hints:tags(html,/<link rel="preload"[^>]*>/g)
  };
}
const tools = ["/assets/ai-help.js","/assets/feedback-fab.js"];
const optional = new Set(tools.flatMap(js=>[js,js.replace(/\.js$/,".css")]));
for(const route of ["","viewer","watchalong-viewer"]) {
  const path = route ? "site/"+route+"/index.html" : "site/index.html";
  const old = execFileSync("git",["show",base+":"+path],{encoding:"utf8"});
  const html = fs.readFileSync(path,"utf8");
  const a=graph(old), b=graph(html);
  if (!route) {
    const appHash=require("node:crypto").createHash("sha256").update(fs.readFileSync("site/assets/app.js")).digest("hex").slice(0,8);
    a.scripts=a.scripts.map(tag=>tag.replace(/\/assets\/app\.js\?v=[a-f0-9]{8}/,"/assets/app.js?v="+appHash));
    for (const [ext,tags] of [["js",a.scripts],["css",a.styles]]) {
      const path="/assets/home-digest."+ext;
      const hash=require("node:crypto").createHash("sha256").update(fs.readFileSync("site"+path)).digest("hex").slice(0,8);
      const i=tags.findIndex(t=>url(t).split("?")[0]==="/assets/daily-digest."+ext);
      assert.ok(i>=0);
      tags[i]=tags[i].replace(url(tags[i]),path+"?v="+hash);
    }
  }
  // Phase 18 versions these scripts. Keep the exact base tag for unchanged files.
  if (route==="viewer") {
    for (const name of ["viewing-timeline-core","viewing-timeline-viewer-adapter","viewer-standalone"]) {
      const src="/assets/"+name+".js";
      const data=fs.readFileSync("site"+src);
      const original=execFileSync("git",["show",base+":site"+src]);
      if (data.equals(original)) continue;
      const version=require("node:crypto").createHash("sha256").update(data).digest("hex").slice(0,8);
      const i=a.scripts.findIndex(tag=>url(tag).split("?")[0]===src);
      assert.ok(i>=0,src);
      a.scripts[i]=a.scripts[i].replace(url(a.scripts[i]),src+"?v="+version);
    }
  }
  const retain = tag => !route || !optional.has(url(tag).split("?")[0]);
  assert.deepEqual(b.scripts,a.scripts.filter(retain),path+" script order and attributes");
  assert.deepEqual(b.styles,a.styles.filter(retain),path+" stylesheet cascade");
  assert.equal(html.indexOf("<body")>html.indexOf(b.styles[0]),true);
  for(const name of ["site-theme.js","oshi-theme-engine.js"]) {
    const script=b.scripts.find(tag=>url(tag).split("?")[0].endsWith("/"+name));
    assert.ok(script && html.indexOf(script)<html.indexOf(b.styles[0]));
  }
  const used=new Set();
  for(const hint of b.hints) {
    const kind=hint.match(/as="(style|script)"/)[1];
    const target=(kind==="style"?b.styles:b.scripts).filter(tag=>url(tag)===url(hint));
    assert.equal(target.length,1,"preload must match exactly one existing URL including its version");
    assert.ok(!used.has(url(hint)) && !/crossorigin|integrity/.test(hint+target[0]));
    used.add(url(hint));
  }
  assert.ok(used.size>=3);
  if(route) {
    assert.ok(html.includes('rel="preconnect" href="https://www.youtube.com"'));
    assert.equal(b.scripts.filter(t=>url(t)==="https://www.youtube.com/iframe_api").length,1);
    for(const suffix of ["","/","/index.html"]) for(const js of tools) {
      // If either tool attempts to mount, the stub document lacks the DOM methods it needs.
      const context={window:{location:{pathname:"/"+route+suffix}},document:{readyState:"interactive"}};
      vm.runInNewContext(fs.readFileSync("site"+js,"utf8"),context);
    }
  }
  console.log(path,"scripts",a.scripts.length,b.scripts.length,"styles",a.styles.length,b.styles.length,"preloads",used.size);
}
console.log("Removed source bytes per viewer",Array.from(optional).reduce((n,path)=>n+fs.statSync("site"+path).size,0));
