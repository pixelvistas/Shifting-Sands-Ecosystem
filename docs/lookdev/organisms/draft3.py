"""SILT organism catalogue, draft 3: the sun star and marine snow are removed; copepods are added."""
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import draft as d1
from draft import splat, grid, finish, colony, ciliate, lens, LIGHT
from draft2 import spokestar, burr, twin, filament, line, ICE

AMBER = np.array([1.0, 0.55, 0.22], np.float32)
RUST = np.array([0.95, 0.38, 0.12], np.float32)
EDGE = np.array([0.95, 0.95, 0.88], np.float32)


def bezier(p0, p1, p2, n):
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2


def copepod(img, cx, cy, s, length_mm=14.0, angle=0.0, sweep=0.0, gut=1.0, seed=1, pigment=AMBER, gutc=RUST, eye=(1.0, 0.15, 0.05), edge=EDGE):
    EDGE_ = np.asarray(edge, np.float32)
    """Seen from above, head toward +x in its own frame. sweep 0: antennae spread sideways (resting);
    1: swept back along the body (mid hop). gut: how orange its insides are."""
    r = np.random.default_rng(seed)
    L, fl = length_mm * s, d1.FLOOR
    ca, sa = math.cos(angle), math.sin(angle)
    to = lambda u, v: (cx + u * ca - v * sa, cy + u * sa + v * ca)

    # body: the front (prosome) is a long egg, the tail (urosome) a chain of narrow segments
    sl, X, Y = grid(img, cx, cy, 0.75 * L)
    U, V = X * ca + Y * sa, -X * sa + Y * ca
    front, back, hw = 0.48 * L, -0.08 * L, 0.16 * L
    tt = np.clip((U - back) / (front - back), 0, 1)
    halfw = hw * np.sqrt(np.clip(4 * tt * (1 - tt) * (0.55 + 0.45 * tt) / 0.62, 0, None))
    sdf = np.where((U > back - 0.02 * L) & (U < front), np.abs(V) - halfw, 1e3)
    w = max(0.0055 * L, fl)
    nrm = np.clip(-(V * LIGHT[1] + U * LIGHT[0]) / (np.abs(V) + np.abs(U) + 1e-6) * -1, 0, 1)
    rim = np.exp(-(sdf ** 2) / (2 * w * w)) * (0.0055 * L / w) * (0.55 + 0.9 * nrm)
    inside = 0.5 * (1 - np.tanh(sdf / w))
    # segment lines across the front, faint
    seg = sum(np.exp(-((U - u0) ** 2) / (2 * w * w)) for u0 in (0.05 * L, 0.15 * L, 0.24 * L, 0.33 * L)) * inside * 0.10
    # the gut: an orange streak along the axis
    gutline = np.exp(-(V ** 2) / (2 * (0.045 * L) ** 2)) * inside * np.clip((U - back) / (0.4 * L), 0, 1)
    img[sl] += (rim * 0.9 + seg)[..., None] * EDGE_
    img[sl] += (inside * 0.10)[..., None] * np.asarray(pigment)
    img[sl] += (gutline * 0.45 * gut)[..., None] * np.asarray(gutc)
    # eye: one small red spot at the front
    splat(img, *to(0.42 * L, 0), 0.012 * L, np.asarray(eye), 1.6)

    # tail: four narrowing segments, then two short forks with long fine bristles
    u = back
    for k, (ln, wd) in enumerate(((0.07, 0.055), (0.06, 0.045), (0.055, 0.038), (0.05, 0.032))):
        uc = u - ln * L / 2
        sl2, X2, Y2 = grid(img, *to(uc, 0), 0.08 * L)
        U2, V2 = X2 * ca + Y2 * sa, -X2 * sa + Y2 * ca
        e = np.sqrt((U2 / (0.5 * ln * L)) ** 2 + (V2 / (wd * L)) ** 2)
        img[sl2] += (np.exp(-((e - 1) ** 2) / (2 * (max(w, fl) / (wd * L)) ** 2)) * 0.4 + (e < 1) * 0.08)[..., None] * EDGE_
        u -= ln * L
    for side in (-1, 1):
        base = np.array(to(u, side * 0.02 * L))
        tip = np.array(to(u - 0.06 * L, side * 0.04 * L))
        line(img, *base, *tip, 0.004 * L, EDGE_, 0.4)
        for b in range(3):
            end = np.array(to(u - (0.25 + 0.08 * b) * L, side * (0.06 + 0.07 * b) * L))
            line(img, *tip, *end, 0.0025 * L, EDGE_, lambda t: 0.25 * (1 - 0.6 * t))

    # legs: four pairs of short feathered strokes along the sides of the front
    for k in range(4):
        u0 = (0.08 + 0.07 * k) * L
        for side in (-1, 1):
            a0 = np.array(to(u0, side * 0.145 * L))
            a1 = np.array(to(u0 - 0.07 * L, side * 0.23 * L))
            line(img, *a0, *a1, 0.0022 * L, EDGE_, 0.20)

    # antennae: long, thin, segmented, from the front, spread sideways or swept back along the body
    for side in (-1, 1):
        p0 = np.array([0.40 * L, side * 0.07 * L])
        spread = np.array([0.45 * L, side * 0.95 * L])
        swept = np.array([-0.45 * L, side * 0.32 * L])
        p2 = (1 - sweep) * spread + sweep * swept
        p1 = p0 + (1 - sweep) * np.array([0.15 * L, side * 0.45 * L]) + sweep * np.array([0.05 * L, side * 0.28 * L])
        pts = bezier(p0, p1, p2, max(30, int(3 * L / max(fl, 0.6))))
        for i, (u, v) in enumerate(pts):
            t = i / (len(pts) - 1)
            splat(img, *to(u, v), 0.0026 * L * (1 - 0.4 * t), EDGE_, 0.40 * (1 - 0.4 * t))
        for k in range(1, 12):                                       # joints
            u, v = pts[int(k / 12 * (len(pts) - 1))]
            splat(img, *to(u, v), 0.0045 * L, EDGE_, 0.25)
        tipu, tipv = pts[-1]
        for b in range(3):                                           # bristles at the tip
            a = math.atan2(pts[-1][1] - pts[-4][1], pts[-1][0] - pts[-4][0]) + (b - 1) * 0.5
            line(img, *to(tipu, tipv), *to(tipu + 0.09 * L * math.cos(a), tipv + 0.09 * L * math.sin(a)),
                 max(0.0025 * L, fl), EDGE_, lambda t: 0.25 * (1 - t))


def zoom(fn, size, s, ss=2, **kw):
    d1.FLOOR = 0.35 * ss
    img = np.zeros((size * ss, size * ss, 3), np.float32)
    fn(img, size * ss / 2, size * ss / 2, s * ss, **kw)
    return finish(img, 3.0, size, size)


def strip(w, h, ppm, ss=6):
    d1.FLOOR = 0.35 * ss
    img = np.zeros((h * ss, w * ss, 3), np.float32)
    s = ppm * ss
    d1.debris(img, s, int(w * h / 700), seed=11)
    at = lambda x, y: (x * ss, y * ss)
    colony(img, *at(90, 95), s, radius_mm=26, cells=1100, seed=21)
    colony(img, *at(610, 170), s, radius_mm=19, cells=900, daughters=6, seed=22)
    for i, (x, y, rm) in enumerate(((450, 60, 6.5), (230, 250, 5.5))):
        ciliate(img, *at(x, y), s, radius_mm=rm, seed=30 + i)
    for i, (x, y, L, a) in enumerate(((560, 50, 17, 0.4), (395, 235, 15, -0.9), (765, 120, 16, 1.6))):
        lens(img, *at(x, y), s, length_mm=L, angle=a, seed=40 + i)
    for i, (x, y, rm) in enumerate(((330, 160, 13.0), (700, 250, 10.0))):
        spokestar(img, *at(x, y), s, radius_mm=rm, spokes=10 + i, seed=80 + i)
    burr(img, *at(480, 150), s, radius_mm=9.0, seed=90)
    twin(img, *at(110, 225), s, radius_mm=8.0, seed=100)
    twin(img, *at(770, 40), s, radius_mm=5.5, angle=-0.4, split=0.55, seed=101)
    filament(img, *at(560, 225), s, length_mm=55, width_mm=3.2, angle=-0.25, seed=110)
    for i, (x, y, L, a, sw, g) in enumerate(((250, 110, 18, 2.4, 0.0, 1.0), (690, 75, 16, -0.6, 0.9, 0.4), (160, 40, 13, 0.3, 0.3, 1.0))):
        copepod(img, *at(x, y), s, length_mm=L, angle=a, sweep=sw, gut=g, seed=120 + i)
    return finish(img, 1.2, w, h)


if __name__ == "__main__":
    top = strip(800, 300, 1.2)
    top2 = cv2.resize(top, (1600, 600), interpolation=cv2.INTER_NEAREST)
    Z = 520
    panels = [
        (zoom(copepod, Z, 19.0, length_mm=14, angle=-math.pi / 2, sweep=0.0, gut=1.0, seed=1), "Copepod, resting", "antennae spread wide, orange gut, red eye"),
        (zoom(copepod, Z, 22.0, length_mm=14, angle=-2.2, sweep=0.9, gut=0.35, seed=2), "Copepod, mid hop", "antennae swept back; a paler individual"),
        (zoom(copepod, Z, 12.0, length_mm=16, angle=-0.4, sweep=0.4, gut=0.8, seed=3), "Copepod, closer to sand scale", "the outline and antennae carry it; details fade"),
    ]
    W, gap, T = 1640, 20, 80
    H = T + 600 + 60 + Z + 90
    sheet = Image.new("RGB", (W, H), (14, 14, 16))
    sheet.paste(Image.fromarray(top2), (20, T))
    dr = ImageDraw.Draw(sheet)
    F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    fb, f = ImageFont.truetype(F.replace(".ttf", "-Bold.ttf"), 22), ImageFont.truetype(F, 16)
    dr.text((20, 18), "SILT organisms, draft 3", font=fb, fill=(235, 235, 235))
    dr.text((20, 48), "On the sand: colonial sphere, ciliated sphere, lens, spoked star, glass burr, twin jelly cell, filament, copepod (1.2 px/mm, shown at 2x)", font=f, fill=(170, 170, 175))
    dr.text((20, T + 600 + 22), "Copepods, zoomed in on the desktop", font=fb, fill=(235, 235, 235))
    for i, (p, a, b) in enumerate(panels):
        x = 20 + i * (Z + gap)
        y = T + 600 + 60
        sheet.paste(Image.fromarray(p), (x, y))
        dr.text((x, y + Z + 12), a, font=fb, fill=(235, 235, 235))
        dr.text((x, y + Z + 42), b, font=f, fill=(170, 170, 175))
    sheet.save("silt_organisms_draft3.png")
    print("ok")
