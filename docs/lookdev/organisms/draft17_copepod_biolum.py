"""The v15 copepod (draft15: its coloured shell and interior, its genes) with bioluminescent spots: calm, they glow
softly along its sides, tail and antenna bases; startled, they flare and it leaves a glowing cloud as it flees. The
light's colour is a gene too, drifting like the others."""
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import draft15_copepod as c15
from draft15_copepod import copepod, halfw, SEGS, founder as f15, mutate as m15, unit
import draft as d1
from draft import finish, splat
from draft5 import to_lin

def founder():
    g = f15(); g['light'] = (0.80, 0.16, 200); return g

def mutate(g, rng, m):
    o = m15(g, rng, m)
    L, C, h = g['light']
    o['light'] = (float(np.clip(L + rng.normal(0, 0.02 * m), 0.74, 0.84)), float(np.clip(C + rng.normal(0, 0.02 * m), 0.14, 0.22)),
                  (h + rng.normal(0, 20 * m)) % 360)
    return o

def lights(img, cx, cy, s, g, startled=False, seed=0, length_mm=14.0):
    L = length_mm * s
    to = lambda u, v: (cx + v * L, cy - u * L)
    col = unit(to_lin(*g['light']))
    k = 1.0 if not startled else 1.9
    places = [(u0 + 0.02, sd * (float(halfw(np.array(u0 + 0.02))) - 0.014)) for u0 in SEGS[:4] for sd in (-1, 1)]
    u = -0.03
    for ln in (0.07, 0.06, 0.055, 0.05):
        places.append((u - ln / 2, 0.0)); u -= ln
    places += [(0.535, sd * 0.055) for sd in (-1, 1)]
    for (pu, pv) in places:
        x, y = to(pu, pv)
        splat(img, x, y, 0.010 * L, col, 1.6 * k)                       # the spot
        splat(img, x, y, 0.030 * L, col, 0.10 * k)                      # its own soft halo
    if startled:
        rng = np.random.default_rng(seed + 4)
        for _ in range(420):
            cu = -0.40 - abs(rng.normal(0, 0.22)); cv = rng.normal(0, 0.05 + 0.22 * (-cu - 0.35))
            x, y = to(cu, cv)
            splat(img, x, y, rng.uniform(0.004, 0.012) * L, col, rng.uniform(0.2, 0.7))

def panel(g, startled, seed, size=420, s=11.5):
    ss = 2
    d1.FLOOR = 0.35 * ss
    img = np.zeros((size * ss, size * ss, 3), np.float32)
    cx, cy = size * ss / 2, size * ss * 0.40
    copepod(img, cx, cy, s * ss, g, seed=seed)
    if startled:
        img *= 0.85                                                   # its own colours dim a little beside the flash
    lights(img, cx, cy, s * ss, g, startled, seed)
    return Image.fromarray(finish(img, 3.0, size, size))

if __name__ == '__main__':
    f = founder()
    rng = np.random.default_rng(7)
    kin = [mutate(f, np.random.default_rng(200 + i), 4.0) for i in range(3)]
    rows = [[('Founder, calm', panel(f, False, 3)), ('Founder, startled', panel(f, True, 3)),
             ('Another lineage, calm', panel(kin[0], False, 4))],
            [('Another lineage, startled', panel(kin[0], True, 4)), ('Another lineage, calm', panel(kin[1], False, 5)),
             ('Another lineage, calm', panel(kin[2], False, 6))]]
    S = 420
    W = Image.new('RGB', (3 * S, 2 * (S + 30)), (0, 0, 0))
    dr = ImageDraw.Draw(W)
    for r, row in enumerate(rows):
        for i, (name, im) in enumerate(row):
            x, y = i * S, r * (S + 30)
            W.paste(im, (x, y + 30))
            dr.text((x + 12, y + 10), name, fill=(200, 200, 200), font=ImageFont.load_default())
    W.save('/home/claude/silt/organisms/silt_copepod_biolum.png')
