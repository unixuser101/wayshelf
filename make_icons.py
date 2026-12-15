"""Draws the Wayshelf app icons from the brand symbol (an open book whose pages
are a landscape, with a gold sun and gold lines for the journey) into app/icons, square as Android, the Play
Store and iPhones need. The symbol's shapes are kept here (a 240 x 210 drawing) and drawn with Pillow.
Run again after the symbol changes.

The symbol itself is not covered by the GNU AGPL: see BRAND.md."""
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent / 'app' / 'icons'
NAVY, TURQUOISE, AQUA, GOLD, WHITE = (11, 45, 74), (0, 143, 155), (78, 202, 196), (218, 169, 77), (255, 255, 255)

# (fill, stroke, stroke width, path) in the order the SVG draws them; paths use M, Q, L and Z only
SHAPES = [
    (NAVY, None, 0, 'M22 62 Q70 28 118 63 Q166 28 218 62 L218 172 Q166 141 120 176 Q74 141 22 172Z'),
    (WHITE, AQUA, 5, 'M32 70 Q76 42 116 74 L116 158 Q76 129 32 156Z M124 74 Q164 42 208 70 L208 156 Q164 129 124 158Z'),
    ('sun',),
    (TURQUOISE, None, 0, 'M39 127 L73 91 L95 112 L113 91 L113 151 Q76 127 39 151Z M127 121 L153 94 L174 115 L195 94 L201 151 Q164 128 127 151Z'),
    (None, GOLD, 8, 'M31 61 Q75 20 119 61 Q164 20 209 61 M18 180 Q72 154 120 183 Q168 154 222 180'),
]


def subpaths(d):
    """The path as lists of points (curves sampled), and whether each is closed."""
    import re
    toks = re.findall(r'[MQLZ]|-?\d+(?:\.\d+)?', d)
    out, cur, i, pos = [], None, 0, (0, 0)
    while i < len(toks):
        t = toks[i]
        if t == 'M':
            cur = [(float(toks[i + 1]), float(toks[i + 2]))]; out.append([cur, False]); pos = cur[0]; i += 3
        elif t == 'L':
            pos = (float(toks[i + 1]), float(toks[i + 2])); cur.append(pos); i += 3
        elif t == 'Q':
            c, e = (float(toks[i + 1]), float(toks[i + 2])), (float(toks[i + 3]), float(toks[i + 4]))
            for k in range(1, 25):
                s = k / 24
                cur.append(((1 - s) ** 2 * pos[0] + 2 * (1 - s) * s * c[0] + s * s * e[0], (1 - s) ** 2 * pos[1] + 2 * (1 - s) * s * c[1] + s * s * e[1]))
            pos = e; i += 5
        elif t == 'Z':
            out[-1][1] = True; i += 1
        else:
            i += 1
    return out


def symbol(width):
    """The symbol on a transparent background, `width` pixels wide (drawn 4x larger, then reduced)."""
    k = width * 4 / 240
    im = Image.new('RGBA', (int(240 * k), int(210 * k)), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for shape in SHAPES:
        if shape[0] == 'sun':
            d.ellipse(((171 - 20) * k, (91 - 20) * k, (171 + 20) * k, (91 + 20) * k), fill=GOLD)
            continue
        fill, stroke, sw, path = shape
        for pts, closed in subpaths(path):
            p = [(x * k, y * k) for x, y in pts]
            if fill:
                d.polygon(p, fill=fill)
            if stroke:
                line = p + [p[0]] if closed else p
                d.line(line, fill=stroke, width=max(1, round(sw * k)), joint='curve')
                if not closed:                      # round ends, as stroke-linecap="round"
                    r = sw * k / 2
                    for x, y in (p[0], p[-1]):
                        d.ellipse((x - r, y - r, x + r, y + r), fill=stroke)
    return im.resize((width, int(width * 210 / 240)), Image.LANCZOS)


def icon(size, share, rounded):
    """A square icon: the symbol, `share` of the width, centred on navy (rounded corners, or full bleed for Android)."""
    s = size * 4
    bg = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    ImageDraw.Draw(bg).rounded_rectangle((0, 0, s - 1, s - 1), radius=int(s * 0.22) if rounded else 0, fill=NAVY)
    mark = symbol(int(s * share))
    bg.alpha_composite(mark, ((s - mark.width) // 2, (s - mark.height) // 2 + int(s * 0.01)))
    return bg.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.png'):
        old.unlink()
    icon(192, 0.80, True).save(OUT / 'icon-192.png')
    icon(512, 0.80, True).save(OUT / 'icon-512.png')
    icon(512, 0.62, False).save(OUT / 'maskable-512.png')        # Android crops to its own shape: keep inside the middle 80%
    icon(180, 0.78, False).convert('RGB').save(OUT / 'apple-touch-icon.png')
    icon(48, 0.86, True).save(OUT / 'favicon-48.png')
    symbol(480).save(OUT / 'symbol-480.png')                       # the symbol alone, for the page header
    print('icons written to', OUT)


if __name__ == '__main__':
    main()
