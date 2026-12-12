"""Stage six reviewed live assets into a NEW directory. No network or deployment."""
import argparse
import hashlib
from pathlib import Path

HASHES = {
    'config.js': 'f64481672dba213d3f098227c3c83ea97aa3e888b249e555fe534b96af4f0fcd',
    'app.js': '372f2684635f1f6515c215c76999e83426e474818c3158384ef054386a4b5f4e',
    'ptt-tail.js': '1b0ae3f02302745cc0309ea2bb228041cce12ef1e8383c54684bd538fc28c68c',
    'ptt-today.js': 'fb5f3016858990017b7c971d454c540315cfdb6aa74b480d87d0833db30a0309',
    'viewer-standalone.js': '191210b637c10bde037ba858346d8a34ad69b72b738580e2fb3f64e1ca412df7',
    'watchalong-standalone.js': '1cf6aa22262a6a96d410accdec92f9f662e125d9c02393ddf5b68865aed1f764',
}


def edit(name, text):
    def replace(old, new):
        nonlocal text
        if text.count(old) != 1:
            raise ValueError(f'unexpected {name} source')
        text = text.replace(old, new)

    if name == 'config.js':
        replace('pollIntervalMs: 15000', 'pollIntervalMs: 120000')
    elif name == 'ptt-tail.js':
        replace('return {load,reconcile,shouldPollOnVisible};', """
 // Check on a 30s tick. A hidden tab does not queue catch-up requests.
 function livePoll(fn){
  let last=Date.now();
  return setInterval(()=>{
   if(document.hidden)return;
   const now=Date.now(),hour=new Date(now+8*3600000).getUTCHours();
   const period=hour>=19&&hour<22?30000:60000;
   if(now>=last&&now-last<period-100)return;
   last=now;
   fn();
  },30000);
 }
 return {load,reconcile,shouldPollOnVisible,livePoll};""")
    else:
        replace('const PTT_POLL_MS=60000;', '''// An older cached helper keeps the original minute cadence.
const livePoll=window.HoloPttTail?.livePoll||((fn)=>setInterval(()=>{
 if(!document.hidden)fn();
},60000));''')
        if name == 'app.js':
            replace("""const pttPollTimer=setInterval(()=>{
 if(!document.hidden&&$('ptt').classList.contains('active'))loadPtt();
},PTT_POLL_MS);""", """const pttPollTimer=livePoll(()=>{
 if($('ptt').classList.contains('active'))loadPtt();
});""")
        elif name == 'watchalong-standalone.js':
            replace('setInterval(()=>{if(!document.hidden)loadTodayPtt(taipeiDay())},PTT_POLL_MS)',
                    'livePoll(()=>loadTodayPtt(taipeiDay()))')
        else:
            replace('setInterval(()=>{if(!document.hidden)loadPtt()},PTT_POLL_MS)', 'livePoll(loadPtt)')
            if name == 'viewer-standalone.js':
                replace('setInterval(()=>{if(!document.hidden)reconcileLiveCollab()},10000)',
                        'livePoll(reconcileLiveCollab)')
    return text


def stage(src, out):
    result = {}
    for name, expected in HASHES.items():
        data = (src / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError('review changed live asset before staging: ' + name)
        result[name] = edit(name, data.decode())
    out.mkdir(exist_ok=False, parents=True)
    for name, text in result.items():
        (out / name).write_text(text, encoding='utf8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('assets', type=Path)
    parser.add_argument('new_overlay', type=Path)
    args = parser.parse_args()
    stage(args.assets, args.new_overlay)
