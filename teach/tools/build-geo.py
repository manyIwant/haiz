#!/usr/bin/env python3
"""Build HAIZ Teach geographic assets from Natural Earth (public domain).

Inputs (download from https://github.com/nvkelso/natural-earth-vector and naciscdn.org):
  ne_50m_land.geojson, ne_50m_coastline.geojson, ne_10m_rivers_lake_centerlines.geojson,
  NE1_50M_SR_W/NE1_50M_SR_W.tif   (shaded relief, natural colours)
Outputs (teach/assets/geo/):
  earth-2048.jpg  earth-1024.jpg   equirectangular colour texture for the globe
  land-1024.png                    land mask (white = land) — the globe's ink rendering is drawn from it
  china-early.json                 coastline + major rivers clipped to 95–125°E, 18–45°N, simplified
Usage: python3 -I tools/build-geo.py <src-dir> <out-dir>
"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
Image.MAX_IMAGE_PIXELS = None

tif = next((src / 'ne1' / 'NE1_50M_SR_W').glob('*.tif'))
im = Image.open(tif).convert('RGB')
im.resize((2048, 1024), Image.LANCZOS).save(out / 'earth-2048.jpg', quality=86)
im.resize((1024, 512), Image.LANCZOS).save(out / 'earth-1024.jpg', quality=84)

W, H = 2048, 1024
mask = Image.new('L', (W, H), 0)
d = ImageDraw.Draw(mask)
land = json.load(open(src / 'ne_50m_land.json'))
def px(lon, lat):
    return ((lon + 180) / 360 * W, (90 - lat) / 180 * H)
for f in land['features']:
    g = f['geometry']
    polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
    for poly in polys:
        d.polygon([px(*p) for p in poly[0]], fill=255)
        for hole in poly[1:]:
            d.polygon([px(*p) for p in hole], fill=0)
mask.resize((1024, 512), Image.LANCZOS).save(out / 'land-1024.png', optimize=True)

# China region: coastline + rivers (scalerank-filtered), Douglas–Peucker simplified
BOX = (95, 125, 18, 45)
def inbox(p):
    return BOX[0] <= p[0] <= BOX[1] and BOX[2] <= p[1] <= BOX[3]
def dp(pts, eps):
    if len(pts) < 3:
        return pts
    (x1, y1), (x2, y2) = pts[0], pts[-1]
    dx, dy = x2 - x1, y2 - y1
    n = (dx * dx + dy * dy) ** 0.5 or 1e-9
    i, dmax = 0, 0
    for k in range(1, len(pts) - 1):
        x0, y0 = pts[k]
        dist = abs(dy * x0 - dx * y0 + x2 * y1 - y2 * x1) / n
        if dist > dmax:
            i, dmax = k, dist
    if dmax > eps:
        return dp(pts[: i + 1], eps)[:-1] + dp(pts[i:], eps)
    return [pts[0], pts[-1]]
def clip_lines(coords):
    runs, cur = [], []
    for p in coords:
        if inbox(p):
            cur.append([round(p[0], 3), round(p[1], 3)])
        elif cur:
            runs.append(cur); cur = []
    if cur:
        runs.append(cur)
    return [dp(r, 0.03) for r in runs if len(r) > 1]
coast = []
for f in json.load(open(src / 'ne_50m_coastline.json'))['features']:
    g = f['geometry']
    lines = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
    for l in lines:
        coast += clip_lines(l)
rivers = []
names = {}
for f in json.load(open(src / 'ne_10m_rivers_lake_centerlines.json'))['features']:
    p = f['properties']
    keep = {'Wei', 'Fen', 'Luo', 'Huai', 'Huai He', 'Yi', 'Liao', 'Min', 'Qiantang', 'Han', 'Xiang'}
    if (p.get('scalerank') or 99) > 6 and (p.get('name') or '') not in keep:
        continue
    g = f['geometry']
    if not g:
        continue
    lines = g['coordinates'] if g['type'] == 'MultiLineString' else [g['coordinates']]
    nm = p.get('name_zh') or p.get('name') or ''
    for l in lines:
        for r in clip_lines(l):
            rivers.append({'name': nm, 'en': p.get('name') or '', 'rank': p.get('scalerank'), 'pts': r})
json.dump({'source': 'Natural Earth 1:50m coastline, 1:10m rivers (public domain)', 'box': BOX, 'coast': coast, 'rivers': rivers},
          open(out / 'china-early.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('ok', len(coast), 'coast runs', len(rivers), 'river runs')

# regional shaded relief for the early-China map: 95–125°E, 18–45°N, 30 px per degree (equirectangular crop)
W0, H0 = im.size
ppd = W0 / 360
box = (int((95 + 180) * ppd), int((90 - 45) * ppd), int((125 + 180) * ppd), int((90 - 18) * ppd))
im.crop(box).resize((900, 810), Image.LANCZOS).save(out / 'china-relief.jpg', quality=82)
