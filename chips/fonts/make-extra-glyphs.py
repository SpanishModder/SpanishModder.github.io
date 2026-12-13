"""
Genera chips/fonts/m6x11-extra.ttf: SOLO los glifos que le faltan a
m6x11 (tildes, ñ, −, ·, →, palos de la baraja, ✓, ⚠...), dibujados en
la misma rejilla de píxeles. La fuente original se sigue cargando desde
/joker_poker/m6x11.ttf; esta se usa con unicode-range como complemento.

Uso (necesita fontTools):  python make-extra-glyphs.py
"""
import os
from fontTools.ttLib import TTFont
from fontTools.pens.pointInsidePen import PointInsidePen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.fontBuilder import FontBuilder

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "..", "joker_poker", "m6x11.ttf")
OUT = os.path.join(HERE, "m6x11-extra.ttf")
PX = 64  # unidades por píxel (1024 upm / 16)

src = TTFont(SRC)
gs = src.getGlyphSet()
hm = src["hmtx"]


def bitmap(name):
    """Devuelve (avance_px, set de píxeles (x, y)) de un glifo de m6x11."""
    adv = hm[name][0] // PX
    pts = set()
    for y in range(-4, 14):
        for x in range(0, adv + 1):
            p = PointInsidePen(gs, (x * PX + PX / 2, y * PX + PX / 2))
            gs[name].draw(p)
            if p.getResult():
                pts.add((x, y))
    return adv, pts


def art(rows, top, left=0):
    """Píxeles a partir de un dibujo ASCII; `top` = fila superior."""
    pts = set()
    for i, row in enumerate(rows):
        for j, c in enumerate(row):
            if c == "#":
                pts.add((left + j, top - i))
    return pts


ACUTE_LO = ["..##", ".##."]           # filas 10-9, sobre minúsculas
ACUTE_HI = ["..##", ".##."]           # filas 13-12, sobre mayúsculas
TILDE = ["..####", "####.."]
DIER = ["##..##"]

glyphs = {}  # char -> (adv, pts)


def compose(ch, base, mark, top, left=1, drop=None):
    adv, pts = bitmap(base)
    if drop:
        pts = {p for p in pts if not drop(p)}
    glyphs[ch] = (adv, pts | art(mark, top, left))


for ch, base in zip("áéóú", "aeou"):
    compose(ch, base, ACUTE_LO, 10, 1)
for ch, base in zip("ÁÉÍÓÚ", "AEIOU"):
    compose(ch, base, ACUTE_HI, 13, 1)
# í: la i sin punto + tilde
compose("í", "i", [".##", "##."], 10, 0, drop=lambda p: p[1] >= 9)
glyphs["í"] = (4, glyphs["í"][1])
compose("ñ", "n", TILDE, 10, 0)
compose("Ñ", "N", TILDE, 13, 0)
compose("ü", "u", DIER, 9, 0)
compose("Ü", "U", DIER, 13, 0)

_, hy = bitmap("hyphen")
glyphs["−"] = (7, hy)
glyphs["·"] = (3, art(["##", "##"], 5, 0))
glyphs["—"] = (11, art(["##########", "##########"], 5, 0))
glyphs["…"] = (9, art(["##.##.##", "##.##.##"], 1, 0))
glyphs["→"] = (8, art([
    "....##.",
    ".....##",
    "#######",
    "#######",
    ".....##",
    "....##.",
], 7, 0))
glyphs["≥"] = (7, art([
    "##....",
    ".###..",
    "...###",
    ".###..",
    "##....",
    "......",
    "######",
], 8, 0))
glyphs["♥"] = (8, art([
    ".##.##.",
    "#######",
    "#######",
    "#######",
    ".#####.",
    "..###..",
    "...#...",
], 8, 0))
glyphs["♦"] = (8, art([
    "...#...",
    "..###..",
    ".#####.",
    "#######",
    ".#####.",
    "..###..",
    "...#...",
], 8, 0))
glyphs["♠"] = (8, art([
    "...#...",
    "..###..",
    ".#####.",
    "#######",
    "#######",
    ".#.#.#.",
    "...#...",
    "..###..",
], 8, 0))
glyphs["♣"] = (8, art([
    "..###..",
    "..###..",
    "#######",
    "#######",
    "##.#.##",
    "...#...",
    "..###..",
], 8, 0))
glyphs["✓"] = (9, art([
    "......##",
    ".....###",
    "##..###.",
    "###.##..",
    ".####...",
    "..##....",
], 7, 0))
glyphs["⚠"] = (9, art([
    "...##...",
    "...##...",
    "..####..",
    "..#..#..",
    ".##..##.",
    ".######.",
    "###..###",
    "########",
], 8, 0))
glyphs["▸"] = (6, art(["##...", "####.", "#####", "####.", "##..."], 7, 0))
glyphs["▾"] = (8, art(["#######", ".#####.", "..###..", "...#..."], 6, 0))


def draw(pts):
    pen = TTGlyphPen(None)
    rows = {}
    for x, y in pts:
        rows.setdefault(y, []).append(x)
    for y, xs in rows.items():
        xs.sort()
        start = prev = xs[0]
        for x in xs[1:] + [None]:
            if x is not None and x == prev + 1:
                prev = x
                continue
            x0, x1, y0, y1 = start * PX, (prev + 1) * PX, y * PX, (y + 1) * PX
            pen.moveTo((x0, y0)); pen.lineTo((x0, y1)); pen.lineTo((x1, y1)); pen.lineTo((x1, y0))
            pen.closePath()
            if x is not None:
                start = prev = x
    return pen.glyph()


names = [".notdef"] + ["u%04X" % ord(c) for c in glyphs]
fb = FontBuilder(1024, isTTF=True)
fb.setupGlyphOrder(names)
fb.setupCharacterMap({ord(c): "u%04X" % ord(c) for c in glyphs})
gl = {".notdef": TTGlyphPen(None).glyph()}
metrics = {".notdef": (448, 0)}
for c, (adv, pts) in glyphs.items():
    n = "u%04X" % ord(c)
    gl[n] = draw(pts)
    metrics[n] = (adv * PX, min((x for x, _ in pts), default=0) * PX)
fb.setupGlyf(gl)
fb.setupHorizontalMetrics(metrics)
fb.setupHorizontalHeader(ascent=src["hhea"].ascent, descent=src["hhea"].descent)
fb.setupNameTable({"familyName": "m6x11 extra", "styleName": "Regular"})
fb.setupOS2(sTypoAscender=src["hhea"].ascent, sTypoDescender=src["hhea"].descent,
            usWinAscent=src["hhea"].ascent, usWinDescent=-src["hhea"].descent)
fb.setupPost()
fb.save(OUT)
print("ok:", OUT, "".join(glyphs))
