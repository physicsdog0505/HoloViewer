"""Generate a review overlay from the exact owner-assembled live assets.

The deployed frontend commit is not present in the public Git repository. This
tool refuses source drift and writes only to a new directory, so the active
owner-local tree can keep every unrelated asset.
"""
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


def replace_once(text, old, new, name):
    if text.count(old) != 1:
        raise ValueError(f'unexpected {name} source')
    return text.replace(old, new)


def edit(name, text):
    replace = lambda old, new: replace_once(text, old, new, name)
    if name == 'config.js':
        return replace('pollIntervalMs: 15000', 'pollIntervalMs: 120000')
    if name == 'ptt-tail.js':
        return replace(' return {load,reconcile,shouldPollOnVisible};', ''' function livePoll(fn){
  let lastAttempt=Date.now();
  return setInterval(()=>{
   if(document.hidden)return;
   const now=Date.now(),hour=new Date(now+8*3600000).getUTCHours();
   const interval=hour>=19&&hour<22?30000:60000;
   if(now>=lastAttempt&&now-lastAttempt<interval-100)return;
   lastAttempt=now;
   fn();
  },30000);
 }
 return {load,reconcile,shouldPollOnVisible,livePoll};''')
    text = replace_once(text, 'const PTT_POLL_MS=60000;\n', '', name)
    if name == 'app.js':
        return replace_once(text, '''const pttPollTimer=setInterval(()=>{
 if(!document.hidden&&$('ptt').classList.contains('active'))loadPtt();
},PTT_POLL_MS);''', '''const pttPollTimer=window.HoloPttTail.livePoll(()=>{
 if($('ptt').classList.contains('active'))loadPtt();
});''', name)
    if name == 'ptt-today.js':
        return replace_once(text, 'const pollTimer=setInterval(()=>{if(!document.hidden)loadPtt()},PTT_POLL_MS);',
                            'const pollTimer=window.HoloPttTail.livePoll(loadPtt);', name)
    if name == 'viewer-standalone.js':
        text = replace_once(text, 'collabPollTimer=setInterval(()=>{if(!document.hidden)reconcileLiveCollab()},10000);',
                            'collabPollTimer=window.HoloPttTail.livePoll(reconcileLiveCollab);', name)
        return replace_once(text, 'const pttPollTimer=setInterval(()=>{if(!document.hidden)loadPtt()},PTT_POLL_MS);',
                            'const pttPollTimer=window.HoloPttTail.livePoll(loadPtt);', name)
    if name == 'watchalong-standalone.js':
        return replace_once(text, 'pttTimer=setInterval(()=>{if(!document.hidden)loadTodayPtt(taipeiDay())},PTT_POLL_MS);',
                            'pttTimer=window.HoloPttTail.livePoll(()=>loadTodayPtt(taipeiDay()));', name)
    raise ValueError('unexpected asset')


def stage(source, output):
    if output.exists():
        raise ValueError('output must not exist')
    rendered = {}
    for name, expected in HASHES.items():
        data = (source / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError('live asset changed before staging: ' + name)
        rendered[name] = edit(name, data.decode())
    output.mkdir(parents=True)
    for name, text in rendered.items():
        (output / name).write_text(text, encoding='utf8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('active_assets', type=Path)
    parser.add_argument('new_overlay', type=Path)
    arguments = parser.parse_args()
    stage(arguments.active_assets, arguments.new_overlay)
