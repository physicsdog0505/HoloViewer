"""Offline Chromium checks. Run with Python Playwright and an installed Chromium."""

import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

SITE = Path(__file__).resolve().parents[1] / "site"
ROWS = [
    dict(video_id=f"{i:011}", channel_id=str(i), title="歌枠" if i % 2 else "雑談",
         lifecycle_state="live", group="hololive")
    for i in range(100)
]


def fixture(route):
    url = urlsplit(route.request.url)
    if url.hostname == "fixture.invalid":
        path = (SITE / (url.path.strip("/") or "index.html")).resolve()
        if SITE in path.parents and path.is_file():
            return route.fulfill(path=path)
    if url.path == "/v1/catalog/today":
        return route.fulfill(json={"streams": ROWS})
    if url.path == "/v1/collab/live":
        return route.fulfill(json={
            "schema_version": "public-experience-v1", "kind": "collab",
            "events": [{"event_id": "one", "streams": ROWS[:2]}],
        })
    if route.request.resource_type in ("fetch", "xhr"):
        return route.fulfill(json={})
    return route.fulfill(status=404, body="")


def check_home(browser):
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.route("**/*", fixture)
    page.goto("https://fixture.invalid/")
    page.wait_for_function("document.querySelectorAll('#home-live .stream-collab-entry').length===2")
    result = page.evaluate("""async () => {
      const cards = [...document.querySelectorAll('#home-live .stream-card')];
      await loadHome({force:true});
      const reused = cards.filter(c=>c.isConnected).length;
      const changed = homeCatalogRows.map(row=>({...row}));
      changed[2].title='changed';
      changed.pop();
      renderHomeRows(changed);
      const kept = cards.filter(c=>c.isConnected).length;
      const aliases = await loadHistoryContentAliases();
      const parsed = {keywords:['歌回'],members:[],memberIds:new Set(),contentAliases:aliases};
      const hits = historySearchRows(homeCatalogRows,parsed);
      const cached = historyContentAliasIndex(aliases)===historyContentAliasIndex(aliases);
      const fresh = historyContentAliasIndex({groups:[]}).size===0;
      return [reused,kept,cards[2].isConnected,hits.length,cached,fresh];
    }""")
    assert result == [100, 98, False, 49, True, True], result
    assert not errors, errors
    page.close()


def check_viewer(browser):
    page = browser.new_page()
    source = (SITE / "assets/viewer-standalone.js").read_text(encoding="utf-8")
    page.set_content("""
      <style>
        #feed {height:460px;width:320px;overflow:auto;font:15px/1.45 sans-serif}
        .row {padding:4px;border-bottom:1px solid}
      </style><div id="feed"></div>
    """)
    page.add_script_tag(path=str(SITE / "assets/ptt-links.js"))
    # Exercise the production renderer without YouTube, timers or network.
    for start, stop in [
        ("function buildVodPttPresentationTimes", "const vodPttWindow="),
        ("function updateSubtitleLine", "function renderMobileSubtitlePanel"),
    ]:
        page.add_script_tag(content=source[source.index(start):source.index(stop)])
    page.evaluate("""() => {
      const feed=document.getElementById('feed');
      const rows=Array.from({length:20000},(_,i)=>i);
      const list=window.HOLOVIEWER_PTT_LINKS.createVodPttWindow(feed,i=>{
        const e=document.createElement('div');
        e.className='row';
        e.dataset.i=i;
        e.textContent=i+' '+'直播'.repeat(1+i%50);
        return e;
      });
      function view(){
        const box=feed.getBoundingClientRect();
        return [...feed.querySelectorAll('.row')].filter(e=>{
          const r=e.getBoundingClientRect();
          return r.bottom>box.top && r.top<box.bottom;
        }).map(e=>Number(e.dataset.i));
      }
      function expect(ok, message){if(!ok)throw Error(message)}
      list.draw(rows,20000,true);
      expect(view().at(-1)===19999,'initial tail');
      for(let i=0;i<600;i++){
        feed.scrollTop-=155;
        const first=view()[0];
        list.scroll();
        expect(first!==undefined && first===view()[0],'scroll anchor');
        expect(feed.querySelectorAll('.row').length<=120,'window bound');
      }
      feed.scrollTop=0;
      list.scroll();
      expect(view()[0]===0,'manual top');
      feed.scrollTop=feed.scrollHeight;
      list.scroll();
      expect(view().at(-1)===19999,'manual bottom');
      list.draw(rows,11234,true);
      expect(view().at(-1)===11233,'backward seek');
      feed.style.fontSize='23px';
      feed.style.width='210px';
      feed.scrollTop=feed.scrollHeight;
      list.scroll();
      expect(view().at(-1)===11233,'resized tail');
      list.draw(rows,0,true);
      expect(!feed.children.length,'empty');
      const pushes=Array(3).fill({occurred_at:'2026-02-01T00:00:00Z'});
      const times=buildVodPttPresentationTimes(pushes);
      expect(times[1]-times[0]===20000,'minute interpolation');
      expect(vodPttVisibleCountAt(pushes,times[1],times)===2,'inclusive seek');
      window.viewerSubtitleColorForCue=cue=>cue.color;
      const line=document.createElement('span'), cue={color:'#123456'};
      updateSubtitleLine(line,'字幕',cue);
      const observer=new MutationObserver(()=>{});
      observer.observe(line,{attributes:true,childList:true,subtree:true});
      for(let i=0;i<15;i++)updateSubtitleLine(line,'字幕',cue);
      expect(!observer.takeRecords().length,'unchanged subtitle');
      updateSubtitleLine(line,'字幕',{color:'#abcdef'});
      expect(line.style.getPropertyValue('--subtitle-stroke-color')==='#abcdef','speaker color');
    }""")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        try:
            check_home(browser)
            check_viewer(browser)
        finally:
            browser.close()
    print("PASS home, aliases, VOD PTT, subtitles")
