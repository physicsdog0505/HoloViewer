const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||chromium.executablePath(),args:['--disable-gpu']});
 try{
 for(const [w,h,reducedMotion] of [[1280,720,"no-preference"],[390,844,"no-preference"],[844,390,"reduce"]]){
  const p=await browser.newPage({viewport:{width:w,height:h},reducedMotion});
  const errors=[];p.on("pageerror",e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await p.route('**/ayame/chronicle-v8.html',async route=>{
    const r=await route.fetch();await route.fulfill({response:r,headers:{...r.headers(),'content-security-policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'"}});
  });
  await p.route('https://**',route=>route.abort());
  await p.goto((process.env.ROOT||"http://127.0.0.1:8739")+"/ayame/chronicle-v8.html");
  p.setDefaultTimeout(4000);
  await p.click('[data-action="play"]');
  await p.waitForTimeout(230);
  assert(await p.evaluate(()=>AyameChronicleIntro.time()>0));
  await p.click('[data-action="pause"]');
  const t=await p.evaluate(()=>AyameChronicleIntro.time());
  await p.waitForTimeout(130);
  assert.equal(t,await p.evaluate(()=>AyameChronicleIntro.time()));
  const test=await p.evaluate(()=>{
   const d=AyameChronicleIntro,wrap=document.querySelector(".av8"),sec=[];
   for(let n=1;n<=17;n++){
    d.jumpToBeatId("b"+n);d.pause();sec.push(d.time());
    for(const dt of [.001,.3,1.3])d.warpToTime(sec.at(-1)+dt);
   }
   for(const t of [8.6,13.1,42.2,46.7,53.28,87.25,111.12,145.77,148.6,148.97,149.35,155,161.5,182,210,227,260,284.6,311,316.5,320,325,330,333.6,335,337,339,341,343,344.5,345.5,347,348,349,351,353.5])d.warpToTime(t);
   return {sec,duration:d.duration,styles:wrap.querySelectorAll("[style]").length};
  });
  assert.equal(test.styles,0);assert.equal(test.duration,353.6);assert.equal(test.sec[16],333.6);
  await p.click('[data-action="lang"]');
  await p.click('[data-action="sound"]');
  await p.selectOption("select","b7");
  await p.click('[data-action="typing"]');
  await p.click('[data-action="pause"]');
  await p.locator("input").fill("148.6");assert.equal(await p.evaluate(()=>AyameChronicleIntro.time()),148.6);
  await p.locator('footer [data-action="last"]').click();
  assert(await p.evaluate(()=>AyameChronicleIntro.time()>=333.6));
  await p.evaluate(()=>AyameChronicleIntro.warpToTime(353.54));
  await p.waitForSelector('.av-credits:not([hidden])');
  await p.locator('.av-credits [data-action="play"]').click();
  assert(await p.evaluate(()=>AyameChronicleIntro.time()<2));
  // Local mock tests the recovery path without making any external media requests.
  await p.evaluate(()=>{
    window.YT={Player:class{
      constructor(id,c){this.opts=c;setTimeout(()=>this.opts.events.onReady(),0)}
      mute(){} unMute(){} pauseVideo(){}
      loadVideoById(req){window.received=req;this.opts.events.onError({data:101})}
    }};
  });
  await p.click('[data-action="voice"]');
  await p.waitForTimeout(100);
  await p.evaluate(()=>AyameChronicleIntro.warpToTime(110));
  assert.equal(await p.evaluate(()=>window.received?.videoId),'TDcuzEGHDSE');
  assert((await p.locator('.ay-live-stage-box').isHidden()));
  assert.deepEqual(errors,[]);
  console.log(w,h,reducedMotion,"PASS");await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
