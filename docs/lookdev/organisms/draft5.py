"""SILT organism catalogue, draft 5: colour as genes. Founders take their hues from SILT's palette; walls are a pale
cool white derived from each species' own colour; producers glow in their pigment while eaters stay pale and cool;
chroma is restrained; cells vary; and a lineage row shows mutation drifting colour a little around the palette."""
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import draft as d1
from draft import colony, ciliate, lens, finish
from draft2 import spokestar, burr, twin, filament
from draft3 import copepod
from draft4 import P, hexrgb, srgb_to_lin, lin_to_oklab, oklab_to_lin


def lch(h, L, C, dhue=0.0):
    lab = lin_to_oklab(srgb_to_lin(hexrgb(h)))
    return L, C, math.degrees(math.atan2(lab[2], lab[1])) + dhue


def to_lin(L, C, hue):
    while C > 0:
        c = oklab_to_lin(L, C * math.cos(math.radians(hue)), C * math.sin(math.radians(hue)))
        if c.min() >= 0 and c.max() <= 1:
            return c.astype(np.float32)
        C -= 0.004
    return oklab_to_lin(L, 0, 0).astype(np.float32)


def cell_white(col, level=0.80):
    """The pale cool white of a species' walls: 60 % of the way from its colour to a cool grey of the same luminance,
    brought to a wall's brightness."""
    lum = float(np.dot(col, [0.2126, 0.7152, 0.0722]))
    w = 0.4 * col + 0.6 * lum * np.array([0.89, 1.0, 1.26])
    return (w * level / max(float(np.dot(w, [0.2126, 0.7152, 0.0722])), 1e-6)).astype(np.float32)


# Genes per founder: Oklab lightness, chroma, hue (from the palette colour), and whether it is a producer.
# Chroma is restrained (0.08-0.11) against draft 4's 0.13-0.17.
FOUNDERS = {
    "colony":    (lch(P["green"], 0.84, 0.11), True),
    "lens":      (lch(P["violet"], 0.70, 0.10), True),
    "twin":      (lch(P["ochre"], 0.80, 0.10), True),
    "spokestar": (lch(P["teal"], 0.78, 0.09), True),
    "burr":      (lch(P["teal"], 0.72, 0.09, dhue=25), True),
    "filament":  (lch(P["cream"], 0.86, 0.04), False),
    "ciliate":   (lch(P["rose"], 0.70, 0.10), False),
    "copepod":   (lch(P["orange"], 0.70, 0.11), False),
}
GREY = np.array([0.55, 0.60, 0.68], np.float32)  # an eater's dim cool fill


def style(name, genes=None):
    (L, C, h), producer = FOUNDERS[name]
    if genes:
        L, C, h = genes
    col = to_lin(L, C, h)
    wall = cell_white(col)
    role2 = to_lin(L - 0.06, C, h + 12)   # a second role in the same body: slightly shifted and darker
    pig = col if producer else (0.35 * col + 0.65 * GREY * float(np.dot(col, [0.2126, 0.7152, 0.0722])) / 0.6)
    return {
        "colony": dict(pigment=col, wall=wall, second=role2 * 0.6),
        "lens": dict(pigment=col),
        "twin": dict(pigment=col, wall=wall, side_tint=role2 / np.maximum(col, 1e-3)),
        "spokestar": dict(pigment=col, wall=wall),
        "burr": dict(pigment=col, wall=wall),
        "filament": dict(pigment=pig, wall=wall),
        "ciliate": dict(wall=wall, pigment=0.25 * col + 0.75 * wall),
        "copepod": dict(pigment=pig, gutc=to_lin(L - 0.1, C + 0.02, h), eye=to_lin(0.62, 0.14, lch(P["rose"], 0, 0)[2]), edge=wall),
    }[name]


def zoom(fn, size, s, name, ss=2, genes=None, **kw):
    d1.FLOOR = 0.35 * ss
    img = np.zeros((size * ss, size * ss, 3), np.float32)
    fn(img, size * ss / 2, size * ss / 2, s * ss, **style(name, genes), **kw)
    return finish(img, 3.0, size, size)


def strip(w, h, ppm, ss=6):
    d1.FLOOR = 0.35 * ss
    img = np.zeros((h * ss, w * ss, 3), np.float32)
    s = ppm * ss
    d1.debris(img, s, int(w * h / 700), seed=11)
    at = lambda x, y: (x * ss, y * ss)
    colony(img, *at(90, 95), s, radius_mm=26, cells=1100, seed=21, **style("colony"))
    colony(img, *at(610, 170), s, radius_mm=19, cells=900, daughters=6, seed=22, **style("colony", mutant("colony", 1)))
    for i, (x, y, rm) in enumerate(((450, 60, 6.5), (230, 250, 5.5))):
        ciliate(img, *at(x, y), s, radius_mm=rm, seed=30 + i, **style("ciliate"))
    for i, (x, y, L, a) in enumerate(((560, 50, 17, 0.4), (395, 235, 15, -0.9), (765, 120, 16, 1.6))):
        lens(img, *at(x, y), s, length_mm=L, angle=a, seed=40 + i, **style("lens", mutant("lens", i)))
    for i, (x, y, rm) in enumerate(((330, 160, 13.0), (700, 250, 10.0))):
        spokestar(img, *at(x, y), s, radius_mm=rm, spokes=10 + i, seed=80 + i, **style("spokestar"))
    burr(img, *at(480, 150), s, radius_mm=9.0, seed=90, **style("burr"))
    twin(img, *at(110, 225), s, radius_mm=8.0, seed=100, **style("twin"))
    twin(img, *at(770, 40), s, radius_mm=5.5, angle=-0.4, split=0.55, seed=101, **style("twin", mutant("twin", 2)))
    filament(img, *at(560, 225), s, length_mm=55, width_mm=3.2, angle=-0.25, seed=110, **style("filament"))
    for i, (x, y, L, a, sw, g) in enumerate(((250, 110, 18, 2.4, 0.0, 1.0), (690, 75, 16, -0.6, 0.9, 0.4), (160, 40, 13, 0.3, 0.3, 1.0))):
        copepod(img, *at(x, y), s, length_mm=L, angle=a, sweep=sw, gut=g, seed=120 + i, **style("copepod"))
    return finish(img, 1.2, w, h)


C_MAX = 0.13


def mutant(name, k, generations=None):
    """A descendant's colour genes: each generation nudges hue by N(0, 6 deg), lightness by N(0, 0.02) and chroma
    by N(0, 0.008), kept in the vivid band."""
    (L, C, h), _ = FOUNDERS[name]
    r = np.random.default_rng(1000 + 17 * k + hash(name) % 97)
    for _ in range(generations or (k + 1) * 3):
        h += r.normal(0, 6.0)
        L = float(np.clip(L + r.normal(0, 0.02), 0.6, 0.9))
        C = float(np.clip(C + r.normal(0, 0.008), 0.03, C_MAX))
    return (L, C, h)


if __name__ == "__main__":
    top = cv2.resize(strip(800, 300, 1.2), (1600, 600), interpolation=cv2.INTER_NEAREST)
    Z = 395
    panels = [
        (zoom(colony, Z, 7.5, "colony", radius_mm=24, cells=1700, daughters=9, seed=5), "Colonial sphere", "producer: glows green"),
        (zoom(ciliate, Z, 28.0, "ciliate", radius_mm=6, seed=6), "Ciliated sphere", "eater: pale, rose only a trace"),
        (zoom(lens, Z, 22.0, "lens", length_mm=15.5, seed=7), "Lens", "producer: violet valve"),
        (zoom(spokestar, Z, 15.0, "spokestar", radius_mm=12, seed=8), "Spoked star", "producer: teal beads"),
        (zoom(burr, Z, 19.0, "burr", radius_mm=8.5, seed=9), "Glass burr", "producer: blue-teal shell"),
        (zoom(twin, Z, 14.0, "twin", radius_mm=5.5, seed=10), "Twin jelly cell", "producer: ochre, second cell shifted"),
        (zoom(filament, Z, 6.8, "filament", length_mm=52, width_mm=3.0, seed=11), "Filament", "eater: pale cream"),
        (zoom(copepod, Z, 14.5, "copepod", length_mm=14, angle=-2.2, sweep=0.9, gut=0.8, seed=2), "Copepod", "eater: cool body, orange gut"),
    ]
    T = 195
    lineage = []
    for name, fn, s, kw in (("colony", colony, 3.6, dict(radius_mm=24, cells=1200, daughters=7, seed=5)),
                            ("twin", twin, 7.0, dict(radius_mm=5.5, seed=10))):
        for k in range(4):
            genes = None if k == 0 else mutant(name, k, generations=6 * k)
            lineage.append((zoom(fn, T, s, name, genes=genes, **kw), name, k))

    W, gap, top_y = 1660, 20, 80
    rowh = Z + 76
    H = top_y + 600 + 60 + 2 * rowh + 60 + T + 50
    sheet = Image.new("RGB", (W, H), tuple(int(v * 255) for v in hexrgb(0x0b0a0e)))
    sheet.paste(Image.fromarray(top), (20, top_y))
    dr = ImageDraw.Draw(sheet)
    F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    fb, f = ImageFont.truetype(F.replace(".ttf", "-Bold.ttf"), 22), ImageFont.truetype(F, 15)
    txt, dim = tuple(int(v * 255) for v in hexrgb(P["text"])), tuple(int(v * 255) for v in hexrgb(0x9a8f9e))
    dr.text((20, 18), "SILT organisms, draft 5: colour as genes", font=fb, fill=txt)
    dr.text((20, 48), "Palette hues as founders' genes; walls a pale white from each species' own colour; producers glow, eaters pale. On the sand at 1.2 px/mm, shown at 2x.", font=f, fill=dim)
    y0 = top_y + 600 + 22
    dr.text((20, y0), "Zoomed in on the desktop", font=fb, fill=txt)
    for i, (p, a, b) in enumerate(panels):
        x = 20 + (i % 4) * (Z + gap)
        y = y0 + 38 + (i // 4) * rowh
        sheet.paste(Image.fromarray(p), (x, y))
        dr.text((x, y + Z + 8), a, font=fb, fill=txt)
        dr.text((x, y + Z + 38), b, font=f, fill=dim)
    y = y0 + 38 + 2 * rowh + 10
    dr.text((20, y), "Lineages: a founder, then descendants after 6, 12 and 18 generations of drift", font=fb, fill=txt)
    for i, (p, name, k) in enumerate(lineage):
        x = 20 + i * (T + 9) + (20 if i >= 4 else 0)
        sheet.paste(Image.fromarray(p), (x, y + 36))
        dr.text((x, y + 36 + T + 6), "founder" if k == 0 else f"+{6 * k} generations", font=f, fill=dim)
    sheet.save("silt_organisms_draft5.png")
    print("ok")
