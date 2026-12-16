"""SILT organism catalogue, draft 4: draft 3's organisms in SILT's own palette (SiltStyle tokens and swatches).
Walls, rims and spines share one pale structural colour; pigments keep each palette colour's hue, raised in
lightness and chroma so they glow on black (Oklab)."""
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import draft as d1
from draft import colony, ciliate, lens, finish
from draft2 import spokestar, burr, twin, filament
from draft3 import copepod


def srgb_to_lin(c):
    c = np.asarray(c, float)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lin_to_oklab(c):
    l = 0.4122214708 * c[0] + 0.5363325363 * c[1] + 0.0514459929 * c[2]
    m = 0.2119034982 * c[0] + 0.6806995451 * c[1] + 0.1073969566 * c[2]
    s = 0.0883024619 * c[0] + 0.2817188376 * c[1] + 0.6299787005 * c[2]
    l, m, s = np.cbrt([l, m, s])
    return np.array([0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
                     1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
                     0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s])


def oklab_to_lin(L, a, b):
    l_, m_, s_ = L + 0.3963377774 * a + 0.2158037573 * b, L - 0.1055613458 * a - 0.0638541728 * b, L - 0.0894841775 * a - 1.2914855480 * b
    l, m, s = l_ ** 3, m_ ** 3, s_ ** 3
    return np.array([4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
                     -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
                     -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s])


def hexrgb(h):
    return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255.0


def vivid(h, L=0.80, C=0.15, dhue=0.0):
    """The palette colour's hue at lightness L and chroma C (Oklab), pulled in until it fits sRGB."""
    lab = lin_to_oklab(srgb_to_lin(hexrgb(h)))
    hue = math.atan2(lab[2], lab[1]) + math.radians(dhue)
    while C > 0:
        c = oklab_to_lin(L, C * math.cos(hue), C * math.sin(hue))
        if c.min() >= 0 and c.max() <= 1:
            return c.astype(np.float32)
        C -= 0.005
    return oklab_to_lin(L, 0, 0).astype(np.float32)


# SILT's palette (src/Gui/SiltStyle.h and the species swatches in SiltStylePreview.cpp)
P = {"text": 0xece4ea, "green": 0x7bc491, "violet": 0x9b7fd1, "orange": 0xe08a4f, "cream": 0xeadfc4,
     "teal": 0x4fb3a9, "ochre": 0xc9a14a, "rose": 0xd16f8e}
WALL = srgb_to_lin(hexrgb(P["text"])).astype(np.float32)          # one pale structural colour for every wall
GREEN = vivid(P["green"], 0.86, 0.17)
VIOLET = vivid(P["violet"], 0.70, 0.15)
ORANGE = vivid(P["orange"], 0.74, 0.15)
DEEP_ORANGE = vivid(P["orange"], 0.62, 0.16)
CREAM = vivid(P["cream"], 0.88, 0.05)
TEAL = vivid(P["teal"], 0.80, 0.13)
BLUE_TEAL = vivid(P["teal"], 0.74, 0.13, dhue=25)
OCHRE = vivid(P["ochre"], 0.82, 0.14)
ROSE = vivid(P["rose"], 0.70, 0.16)

STYLE = {
    "colony": dict(pigment=GREEN, wall=WALL, second=VIOLET * 0.6),
    "ciliate": dict(wall=WALL, pigment=ROSE),
    "lens": dict(pigment=VIOLET),
    "spokestar": dict(pigment=TEAL, wall=WALL),
    "burr": dict(pigment=BLUE_TEAL, wall=WALL),
    "twin": dict(pigment=OCHRE, wall=WALL),
    "filament": dict(pigment=CREAM, wall=WALL),
    "copepod": dict(pigment=ORANGE, gutc=DEEP_ORANGE, eye=ROSE, edge=WALL),
}


def zoom(fn, size, s, style, ss=2, **kw):
    d1.FLOOR = 0.35 * ss
    img = np.zeros((size * ss, size * ss, 3), np.float32)
    fn(img, size * ss / 2, size * ss / 2, s * ss, **STYLE[style], **kw)
    return finish(img, 3.0, size, size)


def strip(w, h, ppm, ss=6):
    d1.FLOOR = 0.35 * ss
    img = np.zeros((h * ss, w * ss, 3), np.float32)
    s = ppm * ss
    d1.debris(img, s, int(w * h / 700), seed=11)
    at = lambda x, y: (x * ss, y * ss)
    colony(img, *at(90, 95), s, radius_mm=26, cells=1100, seed=21, **STYLE["colony"])
    colony(img, *at(610, 170), s, radius_mm=19, cells=900, daughters=6, seed=22, **STYLE["colony"])
    for i, (x, y, rm) in enumerate(((450, 60, 6.5), (230, 250, 5.5))):
        ciliate(img, *at(x, y), s, radius_mm=rm, seed=30 + i, **STYLE["ciliate"])
    for i, (x, y, L, a) in enumerate(((560, 50, 17, 0.4), (395, 235, 15, -0.9), (765, 120, 16, 1.6))):
        lens(img, *at(x, y), s, length_mm=L, angle=a, seed=40 + i, **STYLE["lens"])
    for i, (x, y, rm) in enumerate(((330, 160, 13.0), (700, 250, 10.0))):
        spokestar(img, *at(x, y), s, radius_mm=rm, spokes=10 + i, seed=80 + i, **STYLE["spokestar"])
    burr(img, *at(480, 150), s, radius_mm=9.0, seed=90, **STYLE["burr"])
    twin(img, *at(110, 225), s, radius_mm=8.0, seed=100, **STYLE["twin"])
    twin(img, *at(770, 40), s, radius_mm=5.5, angle=-0.4, split=0.55, seed=101, **STYLE["twin"])
    filament(img, *at(560, 225), s, length_mm=55, width_mm=3.2, angle=-0.25, seed=110, **STYLE["filament"])
    for i, (x, y, L, a, sw, g) in enumerate(((250, 110, 18, 2.4, 0.0, 1.0), (690, 75, 16, -0.6, 0.9, 0.4), (160, 40, 13, 0.3, 0.3, 1.0))):
        copepod(img, *at(x, y), s, length_mm=L, angle=a, sweep=sw, gut=g, seed=120 + i, **STYLE["copepod"])
    return finish(img, 1.2, w, h)


if __name__ == "__main__":
    top = cv2.resize(strip(800, 300, 1.2), (1600, 600), interpolation=cv2.INTER_NEAREST)
    Z = 395
    panels = [
        (zoom(colony, Z, 7.5, "colony", radius_mm=24, cells=1700, daughters=9, seed=5), "Colonial sphere", "green daughters, pale cells", "green"),
        (zoom(ciliate, Z, 28.0, "ciliate", radius_mm=6, seed=6), "Ciliated sphere", "pale; faint rose granules", "rose"),
        (zoom(lens, Z, 22.0, "lens", length_mm=15.5, seed=7), "Lens", "violet valve, pale wall", "violet"),
        (zoom(spokestar, Z, 15.0, "spokestar", radius_mm=12, seed=8), "Spoked star", "teal beads on pale threads", "teal"),
        (zoom(burr, Z, 19.0, "burr", radius_mm=8.5, seed=9), "Glass burr", "teal shell, shifted bluer", "teal"),
        (zoom(twin, Z, 14.0, "twin", radius_mm=5.5, seed=10), "Twin jelly cell", "ochre granules, pale envelope", "ochre"),
        (zoom(filament, Z, 6.8, "filament", length_mm=52, width_mm=3.0, seed=11), "Filament", "cream body, pale wall", "cream"),
        (zoom(copepod, Z, 14.5, "copepod", length_mm=14, angle=-2.2, sweep=0.9, gut=0.8, seed=2), "Copepod", "orange body, rose eye", "orange"),
    ]
    W, gap, T = 1660, 20, 80
    rowh = Z + 86
    H = T + 600 + 60 + 2 * rowh + 20
    sheet = Image.new("RGB", (W, H), tuple(int(v * 255) for v in hexrgb(0x0b0a0e)))
    sheet.paste(Image.fromarray(top), (20, T))
    dr = ImageDraw.Draw(sheet)
    F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    fb, f = ImageFont.truetype(F.replace(".ttf", "-Bold.ttf"), 22), ImageFont.truetype(F, 15)
    txt, dim = tuple(int(v * 255) for v in hexrgb(P["text"])), tuple(int(v * 255) for v in hexrgb(0x9a8f9e))
    dr.text((20, 18), "SILT organisms, draft 4: SILT's palette", font=fb, fill=txt)
    dr.text((20, 48), "On the sand (1.2 px/mm, shown at 2x). Each swatch pair: the palette colour as in the UI, then as glowing pigment.", font=f, fill=dim)
    dr.text((20, T + 600 + 22), "Zoomed in on the desktop", font=fb, fill=txt)
    for i, (p, a, b, key) in enumerate(panels):
        x = 20 + (i % 4) * (Z + gap)
        y = T + 600 + 60 + (i // 4) * rowh
        sheet.paste(Image.fromarray(p), (x, y))
        ui = tuple(int(v * 255) for v in hexrgb(P[key]))
        glow = {"green": GREEN, "rose": ROSE, "violet": VIOLET, "teal": TEAL, "ochre": OCHRE, "cream": CREAM, "orange": ORANGE}[key]
        if a == "Glass burr":
            glow = BLUE_TEAL
        g8 = tuple(int(round(v * 255)) for v in np.where(glow <= 0.0031308, 12.92 * glow, 1.055 * np.power(glow, 1 / 2.4) - 0.055))
        dr.rectangle([x, y + Z + 12, x + 22, y + Z + 34], fill=ui)
        dr.rectangle([x + 26, y + Z + 12, x + 48, y + Z + 34], fill=g8)
        dr.text((x + 58, y + Z + 10), a, font=fb, fill=txt)
        dr.text((x, y + Z + 44), b, font=f, fill=dim)
    sheet.save("silt_organisms_draft4.png")
    print("ok")
