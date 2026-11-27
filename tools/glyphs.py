# 從字型取出需要的字，存成 SVG 路徑（字型座標：y 向上、em 為 unitsPerEm）
# 用法：python -I glyphs.py <楷體.ttf> <英文斜體.ttf> <輸出.json>
import json, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen

def grab(path, text):
    f = TTFont(path, lazy=True)
    gs, cmap, hmtx = f.getGlyphSet(), f.getBestCmap(), f['hmtx']
    out = {'upm': f['head'].unitsPerEm, 'asc': f['hhea'].ascent, 'desc': f['hhea'].descent, 'g': {}}
    for ch in sorted(set(text)):
        name = cmap.get(ord(ch))
        if name is None:
            print('missing', repr(ch), path); continue
        pen = SVGPathPen(gs)
        gs[name].draw(pen)
        out['g'][ch] = {'d': pen.getCommands(), 'adv': hmtx[name][0]}
    kern = {}
    if 'kern' in f:
        for t in f['kern'].kernTables:
            for (a, b), v in t.kernTable.items():
                kern[a + '|' + b] = v
    return out

kai, fell, dst = sys.argv[1:4]
data = {'kai': grab(kai, '台灣藍鵲'), 'fell': grab(fell, 'Taiwan Blue Magpie ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 &.,·')}
json.dump(data, open(dst, 'w', encoding='utf-8'), ensure_ascii=False)
print({k: (v['upm'], len(v['g']), sum(len(g['d']) for g in v['g'].values())) for k, v in data.items()})
