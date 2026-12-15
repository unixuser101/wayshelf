"""Builds app/world.json, the world map in the traveller's passport, from Natural Earth's 1:50m countries
(public domain, https://www.naturalearthdata.com; the GeoJSON copy at github.com/nvkelso/natural-earth-vector).

    python tools/build_world.py <ne_50m_admin_0_countries.geojson>

Each entry: ISO 3166 code -> [SVG path, label x, label y, size]. The map is a plain latitude/longitude projection, 2 units
to a degree, from 84°N to 58°S (Antarctica left off), outlines simplified to what a phone screen can show. A country too
small to see (Malta, San Marino) is drawn as a dot at its label point when visited.
"""
import json
import math
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'app' / 'world.json'
K, TOP, BOTTOM = 2.0, 84.0, -58.0                    # units per degree; the latitudes kept
TOL = 0.35                                           # simplification, in map units (0.18 degrees)
FIX = {'FRA': 'FR', 'NOR': 'NO', 'KOS': 'XK', 'CYN': 'CY', 'SOL': 'SO', 'SAH': 'EH', 'TWN': 'TW'}   # Natural Earth's own codes
EXTRA = {'GF': (4.0, -53.0), 'GP': (16.25, -61.55), 'MQ': (14.65, -61.0), 'RE': (-21.1, 55.5), 'YT': (-12.8, 45.15),
         'GI': (36.14, -5.35), 'BQ': (12.18, -68.25), 'CC': (-12.15, 96.85), 'CX': (-10.45, 105.69), 'SJ': (78.2, 15.6),
         'TK': (-9.2, -171.8), 'UM': (19.3, 166.6), 'BV': (-54.4, 3.4), 'AQ': (-75.0, 0.0)}


def xy(lon, lat):
    return ((lon + 180.0) * K, (TOP - max(BOTTOM - 2, min(TOP, lat))) * K)


def simplify(pts, tol):
    """Douglas–Peucker."""
    if len(pts) < 4:
        return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]; bx, by = pts[b]; dx, dy = bx - ax, by - ay; n = math.hypot(dx, dy) or 1e-9
        best, at = 0.0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            d = abs(dy * px - dx * py + bx * ay - by * ax) / n if (dx or dy) else math.hypot(px - ax, py - ay)
            if d > best:
                best, at = d, i
        if best > tol and at > 0:
            keep[at] = True; stack += [(a, at), (at, b)]
    return [p for p, k in zip(pts, keep) if k]


def area(pts):
    return abs(sum(pts[i][0] * pts[i - 1][1] - pts[i - 1][0] * pts[i][1] for i in range(len(pts)))) / 2


def main(src):
    data = json.loads(Path(src).read_text(encoding='utf-8'))
    out = {}
    for f in data['features']:
        p = f['properties']
        cc = p.get('ISO_A2_EH') if p.get('ISO_A2_EH') not in (None, '-99') else p.get('ISO_A2')
        if cc in (None, '-99'):
            cc = FIX.get(p.get('ADM0_A3'))
        if not cc or cc == 'AQ':
            continue
        g = f['geometry']
        polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
        rings, size = [], 0.0
        for poly in polys:
            for ring in poly[:1]:                    # outer rings only: lakes are not needed at this scale
                pts = [xy(lon, lat) for lon, lat in ring]
                if max(y for _, y in pts) <= 0 or min(y for _, y in pts) >= (TOP - BOTTOM) * K:
                    continue
                a = area(pts); size += a
                if a < 0.6:                          # islands too small to see
                    continue
                s = simplify(pts, TOL)
                if len(s) >= 3:
                    rings.append('M' + 'L'.join(f'{x:.1f},{y:.1f}' for x, y in s) + 'Z')
        lx, ly = xy(p.get('LABEL_X') or 0, p.get('LABEL_Y') or 0)
        prev = out.get(cc)
        out[cc] = [(prev[0] if prev else '') + ''.join(rings), round(lx, 1), round(ly, 1), round(size + (prev[3] if prev else 0), 1)]
    # places with no outline of their own (France's overseas departments are drawn with France; the rest are specks):
    # a dot at where they are, and Antarctica along the bottom edge
    for cc, (lat, lon) in EXTRA.items():
        if cc not in out:
            x, y = xy(lon, lat)
            out[cc] = ['', round(x, 1), round(min(y, (TOP - BOTTOM) * K - 3), 1), 0]
    OUT.write_text(json.dumps(out, separators=(',', ':')), encoding='utf-8')
    tiny = sorted(cc for cc, v in out.items() if not v[0] or v[3] < 4)
    print(f'{len(out)} countries and territories, {OUT.stat().st_size // 1024} KB -> {OUT}')
    print('drawn as a dot (too small):', ' '.join(tiny))


if __name__ == '__main__':
    main(sys.argv[1])
