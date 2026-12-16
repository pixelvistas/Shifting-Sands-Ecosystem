"""SILT organism catalogue, draft 2: adds the sun star, spoked star, glass burr, twin jelly cell, filament
and marine snow to draft 1's colonial sphere, ciliated sphere and lens."""
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import draft as d1
from draft import splat, grid, finish, colony, ciliate, lens, LIGHT

GOLD = np.array([1.0, 0.72, 0.32], np.float32)
ICE = np.array([0.70, 0.92, 1.0], np.float32)
BLUE = np.array([0.35, 0.65, 1.0], np.float32)


def line(img, x0, y0, x1, y1, sigma, col, amp, step=None):
    L = math.hypot(x1 - x0, y1 - y0)
    n = max(2, int(L / (step or max(0.7 * sigma, 0.5))))
    for t in np.linspace(0, 1, n):
        a = amp(t) if callable(amp) else amp
        splat(img, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, sigma, col, a)


def disc(img, cx, cy, R, soft, col, level):
    sl, X, Y = grid(img, cx, cy, R + 4 * soft)
    dd = np.sqrt(X * X + Y * Y)
    img[sl] += (0.5 * (1 - np.tanh((dd - R) / soft)) * level)[..., None] * col


def ring(img, cx, cy, R, w, col, level, lit=False):
    if w < d1.FLOOR:  # too thin to draw: widen to the floor, keeping its light
        level *= w / d1.FLOOR
        w = d1.FLOOR
    sl, X, Y = grid(img, cx, cy, R + 4 * w)
    dd = np.sqrt(X * X + Y * Y) + 1e-6
    f = np.exp(-((dd - R) ** 2) / (2 * w * w))
    if lit:
        f = f * (0.25 + 1.0 * np.clip((X * LIGHT[0] + Y * LIGHT[1]) / dd, 0, 1) ** 2)
    img[sl] += (f * level)[..., None] * col


# ------------------------------------------------------------------ sun star: dense golden spines, dark core
def sunstar(img, cx, cy, s, radius_mm=7.0, seed=1):
    r = np.random.default_rng(seed)
    R, fl = radius_mm * s, d1.FLOOR
    disc(img, cx, cy, 0.42 * R, max(0.05 * R, fl), GOLD * 0.5, 0.10)       # dim body
    ring(img, cx, cy, 0.42 * R, max(0.06 * R, fl), GOLD, 0.55)             # bright dense shell
    for _ in range(int(240 * min(1, R / 40) + 40)):                         # granules in the shell
        a, q = r.uniform(0, 2 * math.pi), R * r.uniform(0.30, 0.50)
        splat(img, cx + q * math.cos(a), cy + q * math.sin(a), 0.015 * R, GOLD, 0.15 + 0.8 * r.random() ** 6)
    n = 260
    for k in range(n):                                                      # spines
        a = 2 * math.pi * (k + r.random()) / n
        L = R * r.uniform(0.75, 1.0)
        line(img, cx + 0.45 * R * math.cos(a), cy + 0.45 * R * math.sin(a), cx + L * math.cos(a), cy + L * math.sin(a),
             max(0.0028 * R, fl), GOLD, lambda t: 0.30 * (1 - 0.7 * t))


# ------------------------------------------------------------------ spoked star: beads on fine spokes
def spokestar(img, cx, cy, s, radius_mm=11.0, spokes=11, seed=2, pigment=ICE, wall=ICE):
    r = np.random.default_rng(seed)
    R, fl = radius_mm * s, d1.FLOOR
    splat(img, cx, cy, 0.06 * R, np.array([1.0, 1.0, 0.95]), 3.0)   # bright centre
    ring(img, cx, cy, 0.14 * R, 0.012 * R, wall, 0.5)
    a0 = r.uniform(0, 2 * math.pi)
    for k in range(spokes):
        a = a0 + 2 * math.pi * k / spokes + r.normal(0, 0.04)
        L = R * r.uniform(0.85, 1.0)
        ca, sa = math.cos(a), math.sin(a)
        line(img, cx + 0.14 * R * ca, cy + 0.14 * R * sa, cx + L * ca, cy + L * sa, 0.006 * R, wall, 0.12)
        for t, amp in ((0.5, 0.9), (1.0, 2.0)):                             # a bead midway, a bright one at the tip
            splat(img, cx + L * t * ca, cy + L * t * sa, (0.018 if t == 1 else 0.012) * R, pigment, amp)
        # faint web between neighbouring spokes at mid length
        b = a + 2 * math.pi / spokes
        line(img, cx + 0.5 * L * ca, cy + 0.5 * L * sa, cx + 0.5 * L * math.cos(b), cy + 0.5 * L * math.sin(b),
             max(0.004 * R, fl), pigment, 0.05)


# ------------------------------------------------------------------ glass burr: blue glassy body, white core
def burr(img, cx, cy, s, radius_mm=8.0, seed=3, pigment=BLUE, wall=ICE):
    r = np.random.default_rng(seed)
    R, fl = radius_mm * s, d1.FLOOR
    sl, X, Y = grid(img, cx, cy, 1.4 * R)
    dd = np.sqrt(X * X + Y * Y) + 1e-6
    ang = np.arctan2(Y, X)
    edge = 0.72 * R * (1 + 0.07 * np.cos(9 * ang + 1.3))                    # a lobed, polygonal outline
    inside = 0.5 * (1 - np.tanh((dd - edge) / max(0.03 * R, fl)))
    rim = np.exp(-((dd - edge) ** 2) / (2 * max(0.025 * R, fl) ** 2)) * (0.025 * R / max(0.025 * R, fl))
    tex = 1 + 0.4 * np.cos(dd / max(0.05 * R, 2 * fl)) * np.cos(5 * ang)    # glassy mesh shading
    img[sl] += (inside * 0.16 * tex + rim * 0.45)[..., None] * pigment
    for _ in range(70):                                                     # short soft spines
        a = r.uniform(0, 2 * math.pi)
        e = 0.72 * R * (1 + 0.07 * math.cos(9 * a + 1.3))
        L = R * r.uniform(0.15, 0.32)
        line(img, cx + e * math.cos(a), cy + e * math.sin(a), cx + (e + L) * math.cos(a), cy + (e + L) * math.sin(a),
             max(0.012 * R, fl), pigment, lambda t: 0.18 * (1 - t))
    splat(img, cx, cy, 0.10 * R, np.array([1.0, 0.98, 0.9]), 2.2)   # glowing core
    for k in range(8):                                                      # star rays from the core
        a = 2 * math.pi * k / 8 + 0.2
        line(img, cx, cy, cx + 0.6 * R * math.cos(a), cy + 0.6 * R * math.sin(a), 0.01 * R, wall,
             lambda t: 0.25 * (1 - t))


# ------------------------------------------------------------------ twin jelly cell: two cells in one envelope
def twin(img, cx, cy, s, radius_mm=5.5, angle=0.6, split=0.75, seed=4, pigment=ICE, wall=ICE, side_tint=1.0):
    r = np.random.default_rng(seed)
    R, fl = radius_mm * s, d1.FLOOR
    ca, sa = math.cos(angle), math.sin(angle)
    off = split * R * 0.62
    sl, X, Y = grid(img, cx, cy, 2.2 * R)
    U = X * ca + Y * sa
    V = -X * sa + Y * ca
    d1_, d2_ = np.sqrt((U - off) ** 2 + V * V), np.sqrt((U + off) ** 2 + V * V)
    k = 0.25 * R                                                            # smooth union: a waist, not a cut
    h = np.clip(0.5 + 0.5 * (d2_ - d1_) / k, 0, 1)
    sdf = (d2_ * (1 - h) + d1_ * h - k * h * (1 - h)) - R
    w = max(0.02 * R, fl)
    jelly = np.exp(-((sdf - 0.22 * R) ** 2) / (2 * (0.05 * R) ** 2)) * 0.25  # envelope halo
    hull = np.exp(-(sdf ** 2) / (2 * w * w)) * 0.75 * (0.02 * R / w)
    inside = 0.5 * (1 - np.tanh(sdf / w))
    wallline = np.exp(-(U ** 2) / (2 * w * w)) * (np.abs(V) < 0.8 * R) * inside * 0.4   # the dividing wall
    img[sl] += (jelly + hull + wallline + inside * 0.05)[..., None] * np.asarray(wall)
    for side in (-1, 1):                                                    # granular insides of each cell
        for _ in range(int(900 * min(1, R / 60) + 40)):
            q, b = 0.78 * R * math.sqrt(r.random()), r.uniform(0, 2 * math.pi)
            u, v = side * off + q * math.cos(b), q * math.sin(b)
            if side * u < 0.05 * R:
                continue
            k = r.random()
            gc = np.array([1.15, 0.98, 0.75]) * np.mean(pigment) if k < 1 / 12 else (np.array([0.75, 0.9, 1.2]) * np.mean(pigment) if k < 2 / 12 else np.asarray(pigment) * (side_tint if side > 0 else 1.0))
            splat(img, cx + u * ca - v * sa, cy + u * sa + v * ca, 0.008 * R, gc * r.uniform(0.85, 1.15), 0.10 + 1.2 * r.random() ** 6)


# ------------------------------------------------------------------ filament: a long translucent tapering body
def filament(img, cx, cy, s, length_mm=42.0, width_mm=2.6, angle=-0.35, seed=5, pigment=ICE, wall=ICE):
    wall_c = wall
    R, fl = width_mm * 0.5 * s, d1.FLOOR
    L = length_mm * s
    ca, sa = math.cos(angle), math.sin(angle)
    sl, X, Y = grid(img, cx, cy, 0.6 * L)
    U = X * ca + Y * sa
    V = -X * sa + Y * ca
    t = np.clip(U / L + 0.5, 0, 1)
    centre = 0.10 * L * np.sin(math.pi * t * 1.6 - 0.4)                    # a gentle bend
    halfw = R * np.where(t < 0.08, np.sqrt(np.clip(t / 0.08, 0, 1)), 1.0) * np.where(t > 0.6, 1 - 0.85 * (np.clip(t - 0.6, 0, None) / 0.4) ** 1.3, 1.0)
    sdf = np.abs(V - centre) - halfw
    sdf = np.where((U < -0.5 * L) | (U > 0.5 * L), 1e3, sdf)
    w = max(0.10 * R, fl)
    wall = np.exp(-(sdf ** 2) / (2 * w * w)) * (0.10 * R / w)
    inside = 0.5 * (1 - np.tanh(sdf / w))
    img[sl] += (wall * 0.9)[..., None] * np.asarray(wall_c) + (inside * 0.12)[..., None] * np.asarray(pigment)
    core = np.exp(-((V - centre) ** 2) / (2 * max(0.15 * R, fl) ** 2)) * inside * (t > 0.1) * (t < 0.7)
    img[sl] += (core * 0.25)[..., None] * np.asarray(pigment)   # a faint gut line


# ------------------------------------------------------------------ marine snow: golden aggregates of debris
def snow(img, cx, cy, s, size_mm=8.0, seed=6):
    r = np.random.default_rng(seed)
    S, fl = size_mm * s, d1.FLOOR
    x, y, a = cx, cy, r.uniform(0, 2 * math.pi)
    cols = [GOLD, np.array([1.0, 0.92, 0.75]), np.array([0.85, 0.55, 0.3])]
    for _ in range(int(500 * min(1, S / 60) + 25)):
        a += r.normal(0, 0.8)
        x += 0.018 * S * math.cos(a)
        y += 0.018 * S * math.sin(a)
        if math.hypot(x - cx, y - cy) > 0.5 * S:
            x, y = cx + r.normal(0, 0.15 * S), cy + r.normal(0, 0.15 * S)
        splat(img, x, y, r.uniform(0.004, 0.018) * S, cols[r.integers(3)], 0.15 + 1.2 * r.random() ** 4)


def zoom(fn, size, s, ss=2, dseed=20, **kw):
    d1.FLOOR = 0.35 * ss
    img = np.zeros((size * ss, size * ss, 3), np.float32)
    pass
    fn(img, size * ss / 2, size * ss / 2, s * ss, **kw)
    return finish(img, 3.0, size, size)


def strip(w, h, ppm, ss=6):
    d1.FLOOR = 0.35 * ss
    img = np.zeros((h * ss, w * ss, 3), np.float32)
    s = ppm * ss
    d1.debris(img, s, int(w * h / 700), seed=11)
    at = lambda x, y: (x * ss, y * ss)
    for i, (x, y) in enumerate(((330, 40), (720, 250), (40, 160), (520, 290))):
        snow(img, *at(x, y), s, size_mm=r_(6, 12, i), seed=60 + i)
    colony(img, *at(90, 95), s, radius_mm=26, cells=1100, seed=21)
    colony(img, *at(610, 170), s, radius_mm=19, cells=900, daughters=6, seed=22)
    for i, (x, y, rm) in enumerate(((450, 60, 6.5), (230, 250, 5.5))):
        ciliate(img, *at(x, y), s, radius_mm=rm, seed=30 + i)
    for i, (x, y, L, a) in enumerate(((560, 50, 17, 0.4), (395, 235, 15, -0.9), (765, 120, 16, 1.6))):
        lens(img, *at(x, y), s, length_mm=L, angle=a, seed=40 + i)
    for i, (x, y, rm) in enumerate(((250, 120, 7.5), (700, 55, 6.0), (160, 265, 5.0))):
        sunstar(img, *at(x, y), s, radius_mm=rm, seed=70 + i)
    for i, (x, y, rm) in enumerate(((330, 160, 13.0), (700, 250, 10.0))):
        spokestar(img, *at(x, y), s, radius_mm=rm, spokes=10 + i, seed=80 + i)
    burr(img, *at(480, 150), s, radius_mm=9.0, seed=90)
    twin(img, *at(110, 225), s, radius_mm=8.0, seed=100)
    twin(img, *at(770, 40), s, radius_mm=5.5, angle=-0.4, split=0.55, seed=101)
    filament(img, *at(560, 225), s, length_mm=55, width_mm=3.2, angle=-0.25, seed=110)
    return finish(img, 1.2, w, h)


def r_(a, b, i):
    return a + (b - a) * ((i * 0.618) % 1)


if __name__ == "__main__":
    PPM = 1.2
    top = strip(800, 300, PPM)
    top2 = cv2.resize(top, (1600, 600), interpolation=cv2.INTER_NEAREST)
    Z = 520
    panels = [
        (zoom(sunstar, Z, 32.0, radius_mm=7.5, seed=7), "Sun star", "eater, 10-16 mm; dense golden spines, dark core"),
        (zoom(spokestar, Z, 20.0, radius_mm=12, seed=8), "Spoked star", "colony on glassy threads, 20-26 mm; beads at the tips"),
        (zoom(burr, Z, 26.0, radius_mm=8.5, seed=9), "Glass burr", "mineral cell, 14-18 mm; lobed blue shell, lit core"),
        (zoom(twin, Z, 19.0, radius_mm=5.5, seed=10), "Twin jelly cell", "producer, 12-18 mm; dividing inside one envelope"),
        (zoom(filament, Z, 9.0, length_mm=52, width_mm=3.0, seed=11), "Filament", "long flexible body, 40-60 mm; bright double wall"),
        (zoom(snow, Z, 45.0, size_mm=9, seed=12), "Marine snow", "detritus aggregate, 5-12 mm; the matter layer"),
    ]
    W, gap, T = 1640, 20, 80
    H = T + 600 + 60 + 2 * (Z + 90)
    sheet = Image.new("RGB", (W, H), (14, 14, 16))
    sheet.paste(Image.fromarray(top2), (20, T))
    dr = ImageDraw.Draw(sheet)
    F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    fb, f = ImageFont.truetype(F.replace(".ttf", "-Bold.ttf"), 22), ImageFont.truetype(F, 16)
    dr.text((20, 18), "SILT organisms, draft 2", font=fb, fill=(235, 235, 235))
    dr.text((20, 48), "On the sand, all nine together: projector pixels at 1.2 px/mm, shown at 2x", font=f, fill=(170, 170, 175))
    dr.text((20, T + 600 + 22), "New organisms, zoomed in on the desktop", font=fb, fill=(235, 235, 235))
    for i, (p, a, b) in enumerate(panels):
        x = 20 + (i % 3) * (Z + gap)
        y = T + 600 + 60 + (i // 3) * (Z + 90)
        sheet.paste(Image.fromarray(p), (x, y))
        dr.text((x, y + Z + 12), a, font=fb, fill=(235, 235, 235))
        dr.text((x, y + Z + 42), b, font=f, fill=(170, 170, 175))
    sheet.save("silt_organisms_draft2.png")
    print("ok")
