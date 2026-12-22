"""Duckweed (Lemna) floating on the pool, in the catalogue's light style: a raft of fronds, each a rounded, slightly
lopsided oval with a notch at its base where daughters bud, in clusters of one to four joined at the notches; a
translucent green body lit from its rim, three faint veins, a glossy highlight, a darker shadow where one frond lies
over another; dark water between them."""
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import cv2
import draft as d1
from draft import finish
from draft5 import to_lin

def unit(c): return c / max(float(c.max()), 1e-3)

def frond_sdf(X, Y, cx, cy, L, ang, lop):
    """Signed distance (pixels, approx.) to a frond: length L, pointing along ang from its base notch at (cx, cy)."""
    ca, sa = math.cos(ang), math.sin(ang)
    U = (X - cx) * ca + (Y - cy) * sa          # along the frond, 0 at the notch, L at the tip
    V = -(X - cx) * sa + (Y - cy) * ca
    uc = U - 0.5 * L
    a, b = 0.50 * L, 0.45 * L * (1 + lop * np.tanh(V / (0.2 * L)) * 0.12)
    e = np.sqrt((uc / a) ** 2 + (V / b) ** 2)
    sd = (e - 1) * np.minimum(a, b)
    # the notch at the base: a small wedge cut in
    notch = np.sqrt((U + 0.02 * L) ** 2 + (V * 1.6) ** 2) - 0.10 * L
    sd = np.maximum(sd, -notch)
    return sd, U, V

def raft(size=900, seed=5, n_clusters=150, L0=46.0, ss=2):
    rng = np.random.default_rng(seed)
    S = size * ss
    img = np.zeros((S, S, 3), np.float32)
    Y, X = np.mgrid[0:S, 0:S].astype(np.float32)
    green, deep, rimc = unit(to_lin(0.80, 0.19, 132)), unit(to_lin(0.58, 0.15, 140)), unit(to_lin(0.92, 0.14, 120))
    cover = np.zeros((S, S), np.float32)          # what is already covered (later fronds lie over it)
    # cluster centres: a raft, densest in the middle, ragged at its edge
    pts = []
    tries = 0
    while len(pts) < n_clusters and tries < 20000:
        tries += 1
        r = abs(rng.normal(0, 0.30)) * S; th = rng.random() * 2 * math.pi
        p = np.array([S / 2 + r * math.cos(th), S / 2 + r * 0.8 * math.sin(th)])
        if not (0.05 * S < p[0] < 0.95 * S and 0.05 * S < p[1] < 0.95 * S): continue
        if all(np.hypot(*(p - q)) > 1.15 * L0 * ss for q in pts): pts.append(p)
    fronds = []
    for p in pts:
        k = rng.choice([1, 2, 2, 3, 3, 3, 4])
        base_ang = rng.random() * 2 * math.pi
        L = L0 * ss * rng.uniform(0.85, 1.15)
        tone = rng.uniform(-1, 1)
        fronds.append((p, L, base_ang, rng.uniform(-1, 1), 1.0, tone))                 # the mother
        for j in range(1, k):                                                 # daughters, budding from its notch
            a = base_ang + math.pi + (j - (k - 1) / 2 - 0.5) * 1.0 + rng.normal(0, 0.15)
            fronds.append((p, L * rng.uniform(0.55, 0.85), a, rng.uniform(-1, 1), 0.85, tone + rng.normal(0, 0.3)))
    rng.shuffle(fronds)
    for (p, L, ang, lop, gl, tone) in fronds:
        fg = unit(to_lin(0.80 + 0.04 * tone, 0.19, 132 - 14 * tone))
        x0, x1 = int(max(0, p[0] - 1.3 * L)), int(min(S, p[0] + 1.3 * L))
        y0, y1 = int(max(0, p[1] - 1.3 * L)), int(min(S, p[1] + 1.3 * L))
        Xs, Ys = X[y0:y1, x0:x1], Y[y0:y1, x0:x1]
        sd, U, V = frond_sdf(Xs, Ys, p[0], p[1], L, ang, lop)
        w = max(1.2 * ss, 0.012 * L)
        inside = 0.5 * (1 - np.tanh(sd / w))
        rim = np.exp(-(sd ** 2) / (2 * w * w))
        under = cover[y0:y1, x0:x1]
        # a frond lying over others hides them and casts a soft shadow on them just outside its edge
        sh = np.exp(-np.clip(sd - 2 * w, 0, None) / (0.08 * L)) * (sd > 0) * under * 0.6
        reg = img[y0:y1, x0:x1]
        reg *= (1 - 0.92 * inside)[..., None]
        reg *= (1 - sh)[..., None]
        t = np.clip(U / L, 0, 1)
        body = (0.30 + 0.25 * t) * gl                                   # brighter toward the tip
        veins = sum(np.exp(-((V - off * L * t * 0.5) ** 2) / (2 * (0.01 * L) ** 2)) for off in (-0.45, 0.0, 0.45)) * (t > 0.05) * (t < 0.8) * 0.06
        hl = np.exp(-(((U - 0.62 * L) / (0.18 * L)) ** 2 + ((V + 0.12 * L) / (0.10 * L)) ** 2)) * 0.45
        reg += (inside * body)[..., None] * fg + (inside * 0.18 * (1 - t))[..., None] * deep
        reg += (inside * veins)[..., None] * rimc + (inside * hl)[..., None] * np.ones(3, np.float32) * 0.9
        reg += (rim * 0.55)[..., None] * rimc
        cover[y0:y1, x0:x1] = np.maximum(under, inside)
    d1.FLOOR = 0.35 * ss
    return Image.fromarray(finish(img, 3.0, size, size))

if __name__ == '__main__':
    a = raft()
    b = raft(size=900, seed=9, n_clusters=40, L0=120.0)
    W = Image.new('RGB', (1800, 930), (0, 0, 0))
    W.paste(a, (0, 30)); W.paste(b, (900, 30))
    dr = ImageDraw.Draw(W); f = ImageFont.load_default()
    dr.text((12, 10), 'A raft drifting over the pool (full view)', fill=(200, 200, 200), font=f)
    dr.text((912, 10), 'Zoomed in: fronds in clusters of one to four, budding at the notch', fill=(200, 200, 200), font=f)
    W.save('/home/claude/silt/organisms/silt_duckweed.png')
