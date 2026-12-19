"""Generate an offline proof for selected JP mascots, using only Python 3."""
import base64, html, json, sys
from pathlib import Path

root = Path(__file__).resolve().parent
rows = json.loads((root / 'jp.json').read_text(encoding='utf8'))
assert [r['no'] for r in rows] == [f'{i:02}' for i in range(1, 32)]
ids = [i.zfill(2) for i in sys.argv[1:]] or ['02', '10']
page = ['''<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>JP 2D 縮圖檢查</title>
<style>body{font:16px/1.6 system-ui;background:#f5f4f9;color:#31273f;margin:4% auto;max-width:820px;padding:0 14px}
article{padding:14px;background:white;border-radius:16px;margin:24px 0}h2{margin:0}section{display:flex;align-items:center;justify-content:space-around;flex-wrap:wrap;text-align:center;padding:10px 0;border-radius:10px}section+section{background:#272538;color:white}img{display:block;margin:auto}small{display:block}</style><h1>JP 吉祥物 · 2D</h1>''']
for i in ids:
    row = next((r for r in rows if r['no']==i), None)
    if not row:
        raise SystemExit('Unknown ID '+i)
    print(json.dumps(row, ensure_ascii=False))
    page.append('<article><h2>'+html.escape(i+' '+row['name']+' · '+row['who'])+'</h2>'+html.escape(row['keep']))
    paths = sorted((root/'static').glob('mascot_'+i+'_*.svg'))
    if not paths:
        page.append('<p>待繪</p>')
    for path in paths + sorted((root/'motion').glob(row['motion'] if 'motion' in row else 'mascot_'+i+'_*.svg')):
        uri = 'data:image/svg+xml;base64,'+base64.b64encode(path.read_bytes()).decode()
        group = ''.join(f'<div><img width="{n}" src="{uri}" alt="{i}"><small>{n} px</small></div>' for n in [28,44,48,96])
        page.append('<h3>'+html.escape(path.stem)+'</h3><section>'+group+'</section><section>'+group+'</section>')
    page.append('</article>')
Path('preview.html').write_text(''.join(page)+'</html>', encoding='utf8')
