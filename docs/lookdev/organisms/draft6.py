"""SILT organism catalogue, draft 6: draft 5's colour genes, with Tidemote's level-of-detail rule for walls (a small
organism's outline is ~85 % its species' colour, whitening toward a pale darkfield rim, ~45 % colour, only once its
interior resolves) and pigment chroma raised to the target's range (0.14-0.17)."""
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import draft as d1
from draft import colony, ciliate, lens, finish
from draft2 import spokestar, burr, twin, filament
from draft3 import copepod
from draft4 import P, hexrgb
import draft5
from draft5 import lch, to_lin, cell_white, mutant

LUMA = np.array([0.2126, 0.7152, 0.0722])

draft5.FOUNDERS.update({
    "colony":    (lch(P["green"], 0.82, 0.17), True),
    "lens":      (lch(P["rose"], 0.68, 0.16), True),
    "twin":      (lch(P["violet"], 0.76, 0.13), True),
    "spokestar": (lch(P["teal"], 0.78, 0.13), True),
    "burr":      (lch(P["teal"], 0.72, 0.13, dhue=25), True),
    "filament":  (lch(P["cream"], 0.86, 0.07), False),
    "ciliate":   (lch(P["rose"], 0.70, 0.15), False),
    "copepod":   (lch(P["orange"], 0.70, 0.15), False),
})
FOUNDERS = draft5.FOUNDERS
draft5.C_MAX = 0.18
GREY = np.array([0.55, 0.60, 0.68], np.float32)


def wall_of(col, colour_share, level=0.80):
    """The outline: colour_share of the species' colour, the rest its pale cool white, at a wall's brightness."""
    w = colour_share * col / max(float(col @ LUMA), 1e-6) + (1 - colour_share) * cell_white(col, 1.0)
    return (w * level / max(float(w @ LUMA), 1e-6)).astype(np.float32)


def style(name, genes=None, small=False):
    (L, C, h), producer = FOUNDERS[name]
    if genes:
        L, C, h = genes
    col = to_lin(L, C, h)
    share = 0.85 if small else 0.45
    wall = wall_of(col, share)
    role2 = to_lin(L - 0.06, C, h + 12)
    lum = float(col @ LUMA)
    pig = col if producer else (0.6 * col + 0.4 * GREY * lum / 0.6)
    return {
        "colony": dict(pigment=col, wall=wall, second=role2 * 0.6),
        "lens": dict(pigment=col, wall=wall),
        "twin": dict(pigment=col, wall=wall, side_tint=role2 / np.maximum(col, 1e-3)),
        "spokestar": dict(pigment=col, wall=wall),
        "burr": dict(pigment=col, wall=wall),
        "filament": dict(pigment=pig, wall=wall),
        "ciliate": dict(wall=wall, pigment=(0.6 if small else 0.35) * col + (0.4 if small else 0.65) * wall),
        "copepod": dict(pigment=pig, gutc=to_lin(L - 0.1, min(C + 0.02, 0.18), h), eye=to_lin(0.62, 0.16, lch(P["rose"], 0, 0)[2]), edge=wall),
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
    S = lambda n, g=None: style(n, g, small=True)
    colony(img, *at(90, 95), s, radius_mm=26, cells=1100, seed=21, **S("colony"))
    colony(img, *at(610, 170), s, radius_mm=19, cells=900, daughters=6, seed=22, **S("colony", mutant("colony", 1)))
    for i, (x, y, rm) in enumerate(((450, 60, 6.5), (230, 250, 5.5))):
        ciliate(img, *at(x, y), s, radius_mm=rm, seed=30 + i, **S("ciliate"))
    for i, (x, y, L, a) in enumerate(((560, 50, 17, 0.4), (395, 235, 15, -0.9), (765, 120, 16, 1.6))):
        lens(img, *at(x, y), s, length_mm=L, angle=a, seed=40 + i, **S("lens", mutant("lens", i)))
    for i, (x, y, rm) in enumerate(((330, 160, 13.0), (700, 250, 10.0))):
        spokestar(img, *at(x, y), s, radius_mm=rm, spokes=10 + i, seed=80 + i, **S("spokestar"))
    burr(img, *at(480, 150), s, radius_mm=9.0, seed=90, **S("burr"))
    twin(img, *at(110, 225), s, radius_mm=8.0, seed=100, **S("twin"))
    twin(img, *at(770, 40), s, radius_mm=5.5, angle=-0.4, split=0.55, seed=101, **S("twin", mutant("twin", 2)))
    filament(img, *at(560, 225), s, length_mm=55, width_mm=3.2, angle=-0.25, seed=110, **S("filament"))
    for i, (x, y, L, a, sw, g) in enumerate(((250, 110, 18, 2.4, 0.0, 1.0), (690, 75, 16, -0.6, 0.9, 0.4), (160, 40, 13, 0.3, 0.3, 1.0))):
        copepod(img, *at(x, y), s, length_mm=L, angle=a, sweep=sw, gut=g, seed=120 + i, **S("copepod"))
    return finish(img, 1.2, w, h)


if __name__ == "__main__":
    raw = strip(800, 300, 1.2)
    cv2.imwrite("strip_draft6.png", cv2.cvtColor(raw, cv2.COLOR_RGB2BGR))
    top = cv2.resize(raw, (1600, 600), interpolation=cv2.INTER_NEAREST)
    Z = 395
    panels = [
        (zoom(colony, Z, 7.5, "colony", radius_mm=24, cells=1700, daughters=9, seed=5), "Colonial sphere", "producer: green"),
        (zoom(ciliate, Z, 28.0, "ciliate", radius_mm=6, seed=6), "Ciliated sphere", "eater: rose, paler inside"),
        (zoom(lens, Z, 22.0, "lens", length_mm=15.5, seed=7), "Lens", "producer: rose-magenta"),
        (zoom(spokestar, Z, 15.0, "spokestar", radius_mm=12, seed=8), "Spoked star", "producer: teal"),
        (zoom(burr, Z, 19.0, "burr", radius_mm=8.5, seed=9), "Glass burr", "producer: blue-teal"),
        (zoom(twin, Z, 14.0, "twin", radius_mm=5.5, seed=10), "Twin jelly cell", "producer: lavender"),
        (zoom(filament, Z, 6.8, "filament", length_mm=52, width_mm=3.0, seed=11), "Filament", "eater: cream"),
        (zoom(copepod, Z, 14.5, "copepod", length_mm=14, angle=-2.2, sweep=0.9, gut=0.8, seed=2), "Copepod", "eater: orange"),
    ]
    T = 195
    lineage = []
    for name, fn, s, kw in (("colony", colony, 3.6, dict(radius_mm=24, cells=1200, daughters=7, seed=5)),
                            ("twin", twin, 7.0, dict(radius_mm=5.5, seed=10))):
        for k in range(4):
            lineage.append((zoom(fn, T, s, name, genes=None if k == 0 else mutant(name, k, generations=6 * k), **kw), k))
    W, gap, top_y = 1680, 20, 80
    rowh = Z + 76
    H = top_y + 600 + 60 + 2 * rowh + 60 + T + 50
    sheet = Image.new("RGB", (W, H), tuple(int(v * 255) for v in hexrgb(0x0b0a0e)))
    sheet.paste(Image.fromarray(top), (20, top_y))
    dr = ImageDraw.Draw(sheet)
    F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    fb, f = ImageFont.truetype(F.replace(".ttf", "-Bold.ttf"), 22), ImageFont.truetype(F, 15)
    txt, dim = tuple(int(v * 255) for v in hexrgb(P["text"])), tuple(int(v * 255) for v in hexrgb(0x9a8f9e))
    dr.text((20, 18), "SILT organisms: catalogue colours", font=fb, fill=txt)
    dr.text((20, 48), "Small organisms are drawn mostly in their species' colour; walls whiten toward darkfield only when zoomed in. On the sand at 1.2 px/mm, shown at 2x.", font=f, fill=dim)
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
    for i, (p, k) in enumerate(lineage):
        x = 20 + i * (T + 9) + (20 if i >= 4 else 0)
        sheet.paste(Image.fromarray(p), (x, y + 36))
        dr.text((x, y + 36 + T + 6), "founder" if k == 0 else f"+{6 * k} generations", font=f, fill=dim)
    sheet.save("silt_organisms_draft6.png")
    print("ok")
