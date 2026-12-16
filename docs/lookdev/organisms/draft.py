"""SILT organism catalogue, draft 1: colonial sphere, ciliated sphere, lens, and debris.

Each organism is drawn in linear light by a function taking a canvas, a centre (px) and a scale (px per mm),
so the same description renders zoomed in and at projector scale (supersampled, then area-averaged).
"""
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

rng = np.random.default_rng(7)
FLOOR = 0.35  # smallest drawable spot in canvas px (0.35 output px times the supersampling)
LIGHT = np.array([-0.6, -0.8])  # every cell lit from the upper left


def splat(img, x, y, sigma, col, amp):
    if sigma < FLOOR:  # too small to draw: spread to the smallest spot, keeping its light
        amp *= (sigma / FLOOR) ** 2
        sigma = FLOOR
    r = int(3 * sigma) + 1
    x0, x1 = max(int(x) - r, 0), min(int(x) + r + 2, img.shape[1])
    y0, y1 = max(int(y) - r, 0), min(int(y) + r + 2, img.shape[0])
    if x0 >= x1 or y0 >= y1:
        return
    X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
    g = np.exp(-((X - x) ** 2 + (Y - y) ** 2) / (2 * sigma * sigma)) * amp
    img[y0:y1, x0:x1] += g[..., None] * np.asarray(col, np.float32)


def grid(img, cx, cy, half):
    x0, x1 = max(int(cx - half), 0), min(int(cx + half) + 1, img.shape[1])
    y0, y1 = max(int(cy - half), 0), min(int(cy + half) + 1, img.shape[0])
    x1, y1 = max(x1, x0), max(y1, y0)  # wholly outside: an empty window, never a negative slice end
    X, Y = np.meshgrid(np.arange(x0, x1) + 0.5 - cx, np.arange(y0, y1) + 0.5 - cy)
    return (slice(y0, y1), slice(x0, x1)), X.astype(np.float32), Y.astype(np.float32)


def fib_sphere(n):
    k = np.arange(n) + 0.5
    z = 1 - 2 * k / n
    rr = np.sqrt(1 - z * z)
    phi = k * math.pi * (3 - math.sqrt(5))
    return np.stack([rr * np.cos(phi), rr * np.sin(phi), z], 1)


# ------------------------------------------------------------------ colonial sphere
def colony(img, cx, cy, s, radius_mm=22.0, cells=1400, daughters=8, seed=1, pigment=(0.62, 1.0, 0.10), wall=(0.95, 0.88, 0.95), second=(0.30, 0.22, 0.55)):
    r = np.random.default_rng(seed)
    R = radius_mm * s
    floor = FLOOR
    # gel wall: a faint pale-green hairline
    sl, X, Y = grid(img, cx, cy, R * 1.06)
    d = np.sqrt(X * X + Y * Y)
    w = max(0.006 * R, floor)
    img[sl] += (np.exp(-((d - 1.015 * R) ** 2) / (2 * w * w)) * (0.006 * R / w))[..., None] * np.array([0.10, 0.16, 0.09], np.float32)
    # somatic cells on the sphere, seen through: back half dimmer and softer
    P = fib_sphere(cells)
    P += r.normal(0, 0.004, P.shape)
    for x, y, z in P:
        back = z < 0
        sig = 0.0045 * R * (1.5 if back else 1.0)  # splat spreads it if too small, keeping its light
        tint = np.array(wall) * (1 + r.normal(0, 0.08, 3))
        amp = (0.55 if back else 1.6) * (0.8 + 0.4 * r.random())
        splat(img, cx + R * x, cy + R * y, sig, tint, amp)
    # daughter colonies: bright pigmented discs, some out of focus
    placed = []
    for k in range(daughters):
        for _ in range(200):
            rd = R * r.uniform(0.11, 0.17)
            a, q = r.uniform(0, 2 * math.pi), r.uniform(0, 0.78 * R - rd)
            dx, dy = q * math.cos(a), q * math.sin(a)
            if all(math.hypot(dx - px, dy - py) > rd + pr + 0.03 * R for px, py, pr in placed):
                placed.append((dx, dy, rd))
                break
    for k, (dx, dy, rd) in enumerate(placed):
        violet = k == len(placed) - 1
        blur = max(r.choice([0.04, 0.04, 0.12, 0.25]) * rd, floor)
        col = np.array(second) if violet else np.array(pigment) * r.uniform(0.85, 1.1)
        level = 0.18 if violet else 0.55
        sl, X, Y = grid(img, cx + dx, cy + dy, rd + 4 * blur)
        dd = np.sqrt(X * X + Y * Y)
        disc = 0.5 * (1 - np.tanh((dd - rd) / (1.2 * blur)))
        rim = np.exp(-((dd - 0.92 * rd) ** 2) / (2 * max(0.06 * rd, blur) ** 2))
        img[sl] += (disc * level * (0.75 + 0.25 * (dd / rd).clip(0, 1)) + 0.25 * level * rim)[..., None] * col
        # its own cells, faint, only where they can be resolved
        if rd > 20:
            for x, y, z in fib_sphere(220):
                if z > 0:
                    splat(img, cx + dx + rd * 0.9 * x, cy + dy + rd * 0.9 * y, max(0.03 * rd, blur * 0.6), col, 0.35)


# ------------------------------------------------------------------ ciliated sphere
def ciliate(img, cx, cy, s, radius_mm=6.0, seed=2, wall=(0.70, 0.95, 1.0), pigment=None):
    r = np.random.default_rng(seed)
    R = radius_mm * s
    floor = FLOOR
    col = np.array(wall, np.float32)
    gcol = np.array(pigment if pigment is not None else wall, np.float32)
    sl, X, Y = grid(img, cx, cy, R * 1.25)
    d = np.sqrt(X * X + Y * Y) + 1e-6
    lit = (0.15 + 0.85 * np.clip(-(X * LIGHT[0] + Y * LIGHT[1]) / d * -1, 0, 1) ** 2)
    w = max(0.010 * R, floor)
    img[sl] += (np.exp(-((d - R) ** 2) / (2 * w * w)) * (0.010 * R / w) * (0.25 + 1.1 * lit))[..., None] * col
    # dim see-through body: a cool floor, a little milkier toward one edge
    inside = 0.5 * (1 - np.tanh((d - R) / max(0.01 * R, floor)))
    ca = r.uniform(0, 2 * math.pi)
    milky = np.exp(-(((X - 0.55 * R * math.cos(ca)) ** 2 + (Y - 0.55 * R * math.sin(ca)) ** 2) / (2 * (0.28 * R) ** 2)))
    img[sl] += (inside * (0.010 + 0.07 * milky))[..., None] * np.array([0.75, 0.9, 1.0])
    # hairs: short curved strokes all round, faint and pale
    nh = 75
    for k in range(nh):
        a = 2 * math.pi * (k + r.random() * 0.6) / nh
        L = R * r.uniform(0.05, 0.11)
        bend = r.uniform(0.6, 1.4) * (1 if r.random() < 0.8 else -1)
        steps = max(6, int(L / max(floor, 0.5)))
        for t in np.linspace(0, 1, steps):
            ang = a + bend * 0.12 * t * t
            rr = R * 1.01 + L * t
            px, py = cx + rr * math.cos(ang + 0.08 * bend * t), cy + rr * math.sin(ang + 0.08 * bend * t)
            splat(img, px, py, 0.004 * R, col, 0.35 * (1 - 0.7 * t))
    # granular mass off centre: specks with a steep brightness draw, most faint, a few near white
    ga = r.uniform(0, 2 * math.pi)
    gx, gy = cx + 0.25 * R * math.cos(ga), cy + 0.25 * R * math.sin(ga)
    for _ in range(700):
        q = 0.33 * R * math.sqrt(r.random())
        b = r.uniform(0, 2 * math.pi)
        u = r.random() ** 8
        splat(img, gx + q * math.cos(b), gy + 0.85 * q * math.sin(b), 0.007 * R, gcol, 0.08 + 0.9 * u)
    # vacuoles: thin rings with dark middles, clustered
    va = ga + math.pi * r.uniform(0.6, 1.4)
    vx, vy = cx + 0.45 * R * math.cos(va), cy + 0.45 * R * math.sin(va)
    for k in range(3):
        rv = R * r.uniform(0.07, 0.12)
        ox, oy = vx + r.normal(0, 0.06 * R), vy + r.normal(0, 0.06 * R)
        sl2, X2, Y2 = grid(img, ox, oy, rv * 1.4)
        d2 = np.sqrt(X2 * X2 + Y2 * Y2)
        img[sl2] += (np.exp(-((d2 - rv) ** 2) / (2 * max(0.012 * R, floor) ** 2)) * 0.55)[..., None] * col
    # sparse dust
    for _ in range(90):
        q = 0.92 * R * math.sqrt(r.random())
        b = r.uniform(0, 2 * math.pi)
        splat(img, cx + q * math.cos(b), cy + q * math.sin(b), 0.005 * R, col, 0.05 + 0.5 * r.random() ** 6)


# ------------------------------------------------------------------ lens (pointed mineral cell)
def lens(img, cx, cy, s, length_mm=16.0, angle=0.0, seed=3, pigment=(0.50, 0.55, 1.0), wall=None):
    r = np.random.default_rng(seed)
    a = 0.5 * length_mm * s
    b = a / 4.5
    floor = FLOOR
    k = 0.22 * b  # tip rounding
    a2, b2 = a - k, b - k
    rho = (a2 * a2 + b2 * b2) / (2 * b2)
    sl, X0, Y0 = grid(img, cx, cy, a * 1.08)
    c, sn = math.cos(angle), math.sin(angle)
    X, Y = c * X0 + sn * Y0, -sn * X0 + c * Y0  # body frame: x along the length
    sdf = np.maximum(np.sqrt(X * X + (Y - (rho - b2)) ** 2) - rho, np.sqrt(X * X + (Y + (rho - b2)) ** 2) - rho) - k
    w = max(0.035 * b, floor)
    dlt = 1.1 * w
    rim = lambda o: np.exp(-((sdf - o) ** 2) / (2 * w * w)) * (0.035 * b / w)
    n = np.stack([X, Y * 4.5], -1)
    lit = 0.55 + 0.45 * np.clip(-(n[..., 0] * LIGHT[0] + n[..., 1] * LIGHT[1]) / (np.linalg.norm(n, axis=-1) + 1e-6) * -1, 0, 1)
    out = np.stack([0.35 * rim(dlt) + 0.55 * rim(0), 0.60 * rim(-dlt) + 1.0 * rim(0), 0.30 * rim(dlt) + 1.0 * rim(0)], -1)
    if wall is not None:  # tint the white core of the rim by the species' wall colour, keeping the optical fringes
        out = out * (np.asarray(wall) / max(float(np.max(wall)), 1e-6))
    img[sl] += out * (2.6 * lit)[..., None]
    inside = 0.5 * (1 - np.tanh(sdf / max(w, floor)))
    # translucent lavender-blue valve with fine transverse striae
    striae = 1 + 0.35 * np.cos(2 * math.pi * X / max(0.022 * a, 2.2 * floor))
    band = 1 - 0.85 * np.exp(-(X / (0.07 * a)) ** 2)  # dark band across the middle
    img[sl] += (inside * 0.30 * striae * band)[..., None] * np.array(pigment)
    # the bright line along the long axis, broken at the middle, with a faint companion each side
    wl = max(0.012 * b, floor)
    for off, amp in ((0.0, 0.9), (0.22 * b, 0.18), (-0.22 * b, 0.18)):
        line = np.exp(-((Y - off - 0.01 * b * np.sin(X / (0.2 * a))) ** 2) / (2 * wl * wl))
        span = (np.abs(X) > 0.06 * a) & (np.abs(X) < 0.88 * a)
        img[sl] += (line * span * inside * amp)[..., None] * np.array([0.85, 0.95, 1.0])
    # central nodule
    splat(img, cx, cy, 0.06 * b, np.array([0.9, 0.95, 1.0]), 0.8)


# ------------------------------------------------------------------ debris (the matter layer)
def debris(img, s, n, seed=4, region=None):
    r = np.random.default_rng(seed)
    H, W = img.shape[:2]
    floor = FLOOR
    palette = [np.array(c) for c in ([1.0, 0.70, 0.40], [0.95, 0.85, 0.75], [0.55, 0.85, 1.0], [0.9, 0.6, 0.8], [0.7, 0.95, 0.6])]
    for _ in range(n):
        x, y = r.uniform(0, W), r.uniform(0, H)
        col = palette[r.integers(len(palette))]
        kind = r.random()
        if kind < 0.55:  # speck
            splat(img, x, y, r.uniform(0.08, 0.25) * s, col, 0.06 + 0.9 * r.random() ** 6)
        elif kind < 0.85:  # rod or fragment
            L = r.uniform(0.6, 4.0) * s
            a = r.uniform(0, math.pi)
            m = max(3, int(L / max(floor, 0.6)))
            amp = r.uniform(0.04, 0.16)
            for t in np.linspace(-0.5, 0.5, m):
                splat(img, x + L * t * math.cos(a), y + L * t * math.sin(a), 0.07 * s, col, amp)
        else:  # soft clump, out of focus
            for _ in range(r.integers(3, 8)):
                splat(img, x + r.normal(0, 0.5 * s), y + r.normal(0, 0.5 * s), r.uniform(0.3, 0.8) * s, col, 0.04)


# ------------------------------------------------------------------ finishing
BLOOM = 0.35  # share of the blurred image added back as glow


def finish(lin, bloom_sigma, out_w=None, out_h=None):
    if out_w:
        lin = cv2.resize(lin, (out_w, out_h), interpolation=cv2.INTER_AREA)
    glow = cv2.GaussianBlur(lin, (0, 0), bloom_sigma)
    lin = lin + BLOOM * glow
    t = 1 - np.exp(-1.25 * lin)  # soft shoulder
    srgb = np.where(t <= 0.0031308, 12.92 * t, 1.055 * np.power(np.clip(t, 0, 1), 1 / 2.4) - 0.055)
    return (np.clip(srgb, 0, 1) * 255 + 0.5).astype(np.uint8)


def zoom_panel(fn, size, ss=2, **kw):
    global FLOOR
    FLOOR = 0.35 * ss
    img = np.zeros((size * ss, size * ss, 3), np.float32)
    s = kw.pop("s") * ss
    debris(img, s, 6, seed=kw.pop("dseed", 9))
    fn(img, size * ss / 2, size * ss / 2, s, **kw)
    return finish(img, 3.0, size, size)


def projector_strip(w, h, px_per_mm, ss=6):
    global FLOOR
    FLOOR = 0.35 * ss
    img = np.zeros((h * ss, w * ss, 3), np.float32)
    s = px_per_mm * ss
    debris(img, s, int(w * h / 600), seed=11)
    at = lambda x, y: (x * ss, y * ss)
    colony(img, *at(95, 100), s, radius_mm=26, cells=1100, seed=21)
    colony(img, *at(300, 165), s, radius_mm=20, cells=900, daughters=6, seed=22)
    colony(img, *at(650, 85), s, radius_mm=15, cells=700, daughters=5, seed=23)
    for i, (x, y, rm) in enumerate(((440, 70, 6.0), (470, 205, 7.0), (205, 225, 5.0), (760, 200, 6.0))):
        ciliate(img, *at(x, y), s, radius_mm=rm, seed=30 + i)
    for i, (x, y, L, a) in enumerate(((560, 150, 18, 0.4), (520, 235, 15, -0.9), (190, 40, 16, 2.6), (720, 245, 17, 1.2), (380, 120, 14, -0.2))):
        lens(img, *at(x, y), s, length_mm=L, angle=a, seed=40 + i)
    return finish(img, 1.2, w, h)


if __name__ == "__main__":
    PX_PER_MM = 1.2  # SILT's projector: a 2.5 mm cell is about 6 px across
    strip = projector_strip(800, 280, PX_PER_MM)
    strip2x = cv2.resize(strip, (1600, 560), interpolation=cv2.INTER_NEAREST)
    Z = 520
    pc = zoom_panel(colony, Z, s=10.0, radius_mm=24, cells=1700, daughters=9, seed=5)
    pa = zoom_panel(ciliate, Z, s=36.0, radius_mm=6, seed=6, dseed=12)
    pl = zoom_panel(lens, Z, s=28.0, length_mm=15.5, seed=7, dseed=13)

    W, gap, top = 1640, 20, 80
    H = top + 560 + 70 + Z + 110
    sheet = Image.new("RGB", (W, H), (14, 14, 16))
    sheet.paste(Image.fromarray(strip2x), (20, top))
    for i, p in enumerate((pc, pa, pl)):
        sheet.paste(Image.fromarray(p), (20 + i * (Z + gap), top + 560 + 70))
    d = ImageDraw.Draw(sheet)
    F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    fb = ImageFont.truetype(F.replace(".ttf", "-Bold.ttf"), 22)
    f = ImageFont.truetype(F, 16)
    d.text((20, 18), "SILT organisms, draft 1", font=fb, fill=(235, 235, 235))
    d.text((20, 48), "On the sand: projector pixels at 1.2 px/mm, shown at 2x so each pixel is visible", font=f, fill=(170, 170, 175))
    y = top + 560 + 38
    d.text((20, y), "Zoomed in on the desktop", font=fb, fill=(235, 235, 235))
    labels = [("Colonial sphere", "producer colony, 30-50 mm; cells as points, daughters inside"),
              ("Ciliated sphere", "eater, single cell, 10-14 mm; hairs, granules, vacuoles"),
              ("Lens", "mineral producer, 14-18 mm; bright fringed wall, axial line")]
    for i, (a, b) in enumerate(labels):
        x = 20 + i * (Z + gap)
        d.text((x, top + 560 + 70 + Z + 14), a, font=fb, fill=(235, 235, 235))
        d.text((x, top + 560 + 70 + Z + 44), b, font=f, fill=(170, 170, 175))
    sheet.save("silt_organisms_draft1.png")
    Image.fromarray(strip).save("projector_strip_1to1.png")
    print("ok")
