"""Copepod after a darkfield photograph (no egg sacs): a glassy blue-white shell lit from its rim, notched at each
segment; an orange interior seen through it with a darker star of pigment behind the head; long jointed antennae held
out to the sides with spines along their front edge; a tapering tail ending in a short feathered fan; two small black
marble eyes. Colours are genes (Oklab L, C, hue): shell, interior, pigment; drifting from parent to young."""
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import draft as d1
d1.BLOOM *= 0.35          # less bloom than the catalogue's sheets
from draft import grid, finish, splat
from draft2 import line
from draft3 import bezier
from draft5 import to_lin

def halfw(u):                    # prosome half-width (lengths): an oval, fullest a little ahead of the middle
    t = np.clip((u + 0.02) / 0.56, 0, 1)
    return 0.112 * np.sqrt(np.clip(4 * t * (1 - t) * (0.55 + 0.45 * t) / 0.62, 0, None)) * np.clip(1.12 - 0.12 * t, 0, None)

SEGS = (0.07, 0.17, 0.26, 0.35, 0.44)     # where the shell's segments meet (a notch in its side at each)

def unit(c): return c / max(float(c.max()), 1e-3)

def noise(shape, sigma, seed):
    r = np.random.default_rng(seed).random(shape).astype(np.float32)
    r = cv2.GaussianBlur(r, (0, 0), sigma)
    return (r - r.mean()) / (r.std() + 1e-6)

def copepod(img, cx, cy, s, g, length_mm=14.0, seed=0, mirror=False):
    rng = np.random.default_rng(seed)
    L, fl = length_mm * s, d1.FLOOR
    to = lambda u, v: (cx + v * L, cy - u * L)                   # head up
    shell, inner, pig = unit(to_lin(*g['shell'])), unit(to_lin(*g['inner'])), unit(to_lin(*g['pigment']))
    rimc = 0.18 * np.array([1.0, 1.0, 1.0], np.float32) + 0.82 * shell
    w = max(0.0055 * L, fl)
    # ---- the prosome
    sl, X, Y = grid(img, cx, cy, 0.62 * L)
    U, V = -Y / L, X / L
    hw = halfw(U)
    for u0 in SEGS:                                                # notches: the side steps in where segments meet
        hw = hw - 0.012 * np.exp(-((U - u0) ** 2) / (2 * 0.010 ** 2)) * (u0 < 0.40)
    sdf = np.where((U > -0.03) & (U < 0.545), (np.abs(V) - hw) * L, 1e3)
    inside = 0.5 * (1 - np.tanh(sdf / w))
    rim = np.exp(-(sdf ** 2) / (2 * w * w))
    halo = np.exp(-((sdf + 2.5 * w) ** 2) / (2 * (2.0 * w) ** 2)) * inside
    img[sl] += (rim * 0.95)[..., None] * rimc + (halo * 0.30)[..., None] * shell + (inside * 0.20)[..., None] * shell * 0.6
    seg = sum(np.exp(-((U - u0) ** 2) / (2 * (0.7 * w / L) ** 2)) for u0 in SEGS[:4]) * inside * 0.12
    img[sl] += seg[..., None] * rimc
    # the interior: an orange mass seen through the shell, lobed and mottled, densest along the middle
    n1, n2 = noise(U.shape, 0.035 * L, seed + 1), noise(U.shape, 0.012 * L, seed + 2)
    core = np.exp(-(V ** 2) / (2 * (0.070 + 0.012 * n1) ** 2)) * np.clip((U + 0.0) / 0.08, 0, 1) * np.clip((0.50 - U) / 0.10, 0, 1)
    mass = np.clip(core * (0.85 + 0.30 * n1 + 0.12 * n2), 0, 1.3) * inside
    img[sl] *= (1 - 0.75 * np.clip(mass, 0, 1))[..., None]
    img[sl] += (mass * 1.25)[..., None] * inner
    # the pigment star behind the head: a few short rays of a deeper colour
    pu, pv = 0.42, 0.0
    ang = np.arctan2(U - pu, V - pv)
    rr = np.sqrt((U - pu) ** 2 + (V - pv) ** 2)
    star = 1.6 * np.exp(-rr / (0.030 * (1 + 0.35 * np.cos(6 * ang + seed)))) * inside
    img[sl] += (np.clip(star, 0, 1) * 2.0)[..., None] * pig
    for k in range(int(g['oil'])):                                 # oil drops further back
        splat(img, *to(0.06 + 0.25 * rng.random(), (rng.random() - 0.5) * 0.10), 0.016 * L, inner, 0.8)
    # ---- the tail: tapering segments, then a short fan of feathered setae
    u = -0.03
    for ln, wd in ((0.07, 0.048), (0.06, 0.040), (0.055, 0.034), (0.05, 0.029), (0.045, 0.025)):
        sl2, X2, Y2 = grid(img, *to(u - ln / 2, 0), 0.08 * L)
        U2, V2 = -Y2 / L, X2 / L
        e = np.sqrt((U2 / (0.62 * ln)) ** 2 + (V2 / wd) ** 2)
        img[sl2] += (np.exp(-((e - 1) ** 2) / (2 * (w / (wd * L)) ** 2)) * 0.6 + np.clip(1 - e, 0, 1) * 0.25)[..., None] * rimc
        u -= ln
    for side in (-1, 1):
        base = (u + 0.01, side * 0.018)
        for b in range(5):
            a = math.radians(side * (4 + 9 * b))
            ln = 0.13 - 0.012 * abs(b - 1)
            end = (base[0] - ln * math.cos(a), base[1] + ln * math.sin(a))
            line(img, *to(*base), *to(*end), 0.0030 * L, rimc, lambda t: 0.45 * (1 - 0.5 * t))
            for k in range(1, 5):                                  # feathering
                t = k / 5
                p = (base[0] + (end[0] - base[0]) * t, base[1] + (end[1] - base[1]) * t)
                for sd in (-1, 1):
                    line(img, *to(*p), *to(p[0] - 0.012, p[1] + sd * 0.010), 0.0015 * L, rimc, 0.12)
    # ---- antennae: out to the sides and a little forward, jointed, spines along the front edge, setae at the tip
    for side in (-1, 1):
        lift = 0.10 if (side > 0) != mirror else 0.02             # held a little unevenly, as in life
        p0 = np.array([0.53, side * 0.05])
        p1 = np.array([0.80 + lift * 0.5, side * 0.42])
        p2 = np.array([0.74 + lift, side * 1.02])
        pts = bezier(p0, p1, p2, 160)
        for i, (qu, qv) in enumerate(pts):
            t = i / (len(pts) - 1)
            splat(img, *to(qu, qv), 0.0060 * L * (1 - 0.55 * t), rimc, 0.50 * (1 - 0.3 * t))
        for k in range(10, 160, 9):                                # joints and their spines
            qu, qv = pts[k]
            d = pts[min(k + 1, 159)] - pts[k]
            dn = d / (np.hypot(*d) or 1)
            nrm = np.array([dn[1], -dn[0]]) * (1 if side > 0 else -1)   # toward the front edge
            if nrm[0] < 0: nrm = -nrm
            splat(img, *to(qu, qv), 0.0075 * L * (1 - 0.5 * k / 160), rimc, 0.35)
            ln = 0.040 * (1 - 0.4 * k / 160) * (0.8 + 0.4 * rng.random())
            tip = (qu + nrm[0] * ln * 0.7 + dn[0] * ln * 0.7, qv + nrm[1] * ln * 0.7 + dn[1] * ln * 0.7)
            line(img, *to(qu, qv), *to(*tip), 0.0018 * L, rimc, 0.30)
        tu, tv = pts[-1]
        d = pts[-1] - pts[-6]
        a0 = math.atan2(d[1], d[0])
        for b in range(4):
            a = a0 + (b - 1.5) * 0.35
            line(img, *to(tu, tv), *to(tu + 0.09 * math.cos(a), tv + 0.09 * math.sin(a)), 0.0018 * L, rimc,
                 lambda t: 0.30 * (1 - t))
    # ---- eyes: two small black marbles at the front corners of the head
    for side in (-1, 1):
        R = 0.024 * L
        ex, ey = to(0.505, side * 0.072)
        sl3, X3, Y3 = grid(img, ex, ey, 1.6 * R)
        d = np.sqrt(X3 * X3 + Y3 * Y3) / R
        cov = 0.5 * (1 - np.tanh((d - 1) / max(fl / R, 0.08)))
        img[sl3] *= (1 - cov)[..., None]
        img[sl3] += (np.exp(-((d - 1) ** 2) / (2 * 0.08 ** 2)) * 0.35)[..., None] * rimc
        splat(img, ex - 0.35 * R, ey - 0.38 * R, 0.17 * R, np.ones(3, np.float32), 2.0)

def founder():
    return {'shell': (0.78, 0.15, 235), 'inner': (0.76, 0.20, 65), 'pigment': (0.62, 0.23, 35), 'oil': 2}

def mutate(g, rng, m):
    out = {}
    for k in ('shell', 'inner', 'pigment'):
        L, C, h = g[k]
        out[k] = (float(np.clip(L + rng.normal(0, 0.03 * m), 0.60, 0.82)), float(np.clip(C + rng.normal(0, 0.03 * m), 0.13, 0.26)),
                  (h + rng.normal(0, 25 * m)) % 360)
    out['oil'] = int(np.clip(g['oil'] + rng.integers(-1, 2), 0, 5))
    return out

if __name__ == '__main__':
    rng = np.random.default_rng(7)
    f = founder()
    lineage = [f]
    for _ in range(4):
        lineage.append(mutate(lineage[-1], rng, 1.0))
    distant = [mutate(f, np.random.default_rng(100 + i), 4.5) for i in range(5)]
    CW, CH, ss = 300, 300, 2
    W = Image.new('RGB', (5 * CW, 2 * CH + 60), (0, 0, 0))
    dr = ImageDraw.Draw(W)
    font = ImageFont.load_default()
    for row, gs in enumerate((lineage, distant)):
        for i, g in enumerate(gs):
            d1.FLOOR = 0.35 * ss
            img = np.zeros((CH * ss, CW * ss, 3), np.float32)
            copepod(img, CW * ss / 2, CH * ss * 0.42, 9.0 * ss, g, seed=row * 10 + i, mirror=bool(i % 2))
            W.paste(Image.fromarray(finish(img, 3.0, CW, CH)), (i * CW, row * (CH + 30) + 30))
    dr.text((12, 10), 'One lineage: founder, then each a young one of the last', fill=(200, 200, 200), font=font)
    dr.text((12, CH + 40), 'Distant lineages: the same genes after many generations of drift', fill=(200, 200, 200), font=font)
    W.save('/home/claude/silt/organisms/silt_copepod_v15.png')
    # one large, for comparing with the photograph
    d1.FLOOR = 0.35 * ss
    img = np.zeros((520 * ss, 760 * ss, 3), np.float32)
    copepod(img, 380 * ss, 250 * ss, 16.0 * ss, f, seed=3)
    Image.fromarray(finish(img, 3.0, 760, 520)).save('/home/claude/silt/organisms/silt_copepod_v15_large.png')
