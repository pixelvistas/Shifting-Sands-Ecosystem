"""SILT organisms, draft 8: mats as texture. Organisms are 2-5 mm on the sand (2-6 px), so a mat is thousands of
points; each is drawn by level of detail (a coloured dot under ~3 px of radius, a ring with a dark middle to ~6 px,
full detail beyond). Mats come from smooth noise fields per species, warped by a flow field, and may overlap; each
species packs with its own texture (sheets, streams, clumps of clumps, dense scatter); small clusters drift in the
open water."""
import math
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import draft as d1
from draft import colony, ciliate, lens, finish, splat
from draft2 import spokestar, burr, twin, filament
from draft3 import copepod
from draft6 import style, mutant
from draft4 import P, hexrgb

import draft5
from draft5 import lch
# Draft 9 colours: no ochre. Twin-cell sheets are lavender (palette violet); lens streams rose-magenta (palette rose).
draft5.FOUNDERS["twin"] = (lch(P["violet"], 0.76, 0.13), True)
draft5.FOUNDERS["lens"] = (lch(P["rose"], 0.68, 0.16), True)
d1.BLOOM = 0.12  # a soft glow only about the brightest points

W_MM, H_MM = 667.0, 250.0
rng = np.random.default_rng(11)
GRID = 1.0  # field resolution, mm


def fbm(scale_mm, octaves=4, seed=0):
    r = np.random.default_rng(seed)
    out = np.zeros((int(H_MM / GRID), int(W_MM / GRID)), np.float32)
    amp, sc, tot = 1.0, scale_mm, 0.0
    for _ in range(octaves):
        gh, gw = max(2, int(H_MM / sc) + 3), max(2, int(W_MM / sc) + 3)
        small = r.normal(0, 1, (gh, gw)).astype(np.float32)
        out += amp * cv2.resize(small, (out.shape[1], out.shape[0]), interpolation=cv2.INTER_CUBIC)
        tot += amp
        amp *= 0.5
        sc *= 0.5
    return out / tot


def sample(field, x, y):
    i, j = int(min(max(y / GRID, 0), field.shape[0] - 1)), int(min(max(x / GRID, 0), field.shape[1] - 1))
    return float(field[i, j])


# flow: a stream function; mats are warped along it and streams follow it
PSI = fbm(160, 3, seed=1) * 60.0
FY, FX = np.gradient(PSI)
FLOW_ANGLE = np.arctan2(-FX, FY).astype(np.float32)  # direction along the streamlines


def warped(field, amount=25.0):
    h, w = field.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    mx = xx + amount * np.cos(FLOW_ANGLE)
    my = yy + amount * np.sin(FLOW_ANGLE)
    return cv2.remap(field, mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)


SPECIES = {
    # name: (field scale mm, threshold, texture, size range mm)
    "twin": (110, 0.46, "sheet", (1.0, 1.25)),
    "colony": (90, 0.47, "scatter", (1.3, 1.9)),
    "lens": (130, 0.43, "stream", (2.4, 3.4)),
    "spokestar": (100, 0.49, "clumps", (1.3, 1.9)),
    "burr": (80, 0.52, "clumps", (1.0, 1.4)),
}
# How far each species' colour wanders across space (degrees of hue, either way), as relatives settle together
HUE_SPAN = {"twin": 55.0, "colony": 35.0, "lens": 60.0, "spokestar": 30.0, "burr": 30.0}
# Old, dim sheets in the background: (species drawn, field scale, threshold, brightness, lightness, chroma)
DIM = [("twin", 150, 0.62, 0.14, 0.86, 0.03), ("colony", 140, 0.64, 0.13, 0.80, 0.08)]


def build_scene():
    scene = []
    for k, (sp, (scale, thr, tex, (lo, hi))) in enumerate(SPECIES.items()):
        field = warped(fbm(scale, 4, seed=10 + k))
        field = (field - field.mean()) / (field.std() + 1e-6) * 0.35
        lineage_field = fbm(60, 2, seed=40 + k)
        spacing = (2.6 if tex == 'sheet' else 2.3) * (lo + hi) / 2
        pts = []
        if tex == "sheet":  # a jittered hexagonal lattice, rows turned along the flow
            for row in range(int(H_MM / (spacing * 0.866)) + 2):
                for col in range(int(W_MM / spacing) + 2):
                    x = col * spacing + (spacing / 2 if row % 2 else 0) + rng.normal(0, 0.12 * spacing)
                    y = row * spacing * 0.866 + rng.normal(0, 0.12 * spacing)
                    pts.append((x, y))
        elif tex == "stream":  # dense along bands of the stream function
            for _ in range(int(W_MM * H_MM / spacing ** 2 * 1.6)):
                x, y = rng.uniform(0, W_MM), rng.uniform(0, H_MM)
                band = (sample(PSI, x, y) / 9.0) % 1.0
                if band < 0.32:
                    pts.append((x, y))
        elif tex == "clumps":  # clumps of 3-12, gathered into larger clumps
            for _ in range(int(W_MM * H_MM / spacing ** 2 / 7)):
                cx, cy = rng.uniform(0, W_MM), rng.uniform(0, H_MM)
                for _ in range(int(rng.integers(3, 13))):
                    q, a = spacing * 1.2 * math.sqrt(rng.random()), rng.uniform(0, 2 * math.pi)
                    pts.append((cx + q * math.cos(a), cy + q * math.sin(a)))
        else:  # dense scatter
            for _ in range(int(W_MM * H_MM / spacing ** 2 * 0.9)):
                pts.append((rng.uniform(0, W_MM), rng.uniform(0, H_MM)))
        (L0, C0, h0), _ = draft5.FOUNDERS[sp]
        hue_f = fbm(150, 3, seed=60 + k)
        hue_f = hue_f / (np.abs(hue_f).max() + 1e-6)
        lc_f = fbm(90, 2, seed=80 + k)
        lacy = fbm(7, 2, seed=90 + k)  # small clumps with gaps
        for x, y in pts:
            if not (0 < x < W_MM and 0 < y < H_MM):
                continue
            v = sample(field, x, y) - thr
            # inside: almost always; at the edge: thinning into a scatter; everywhere: gathered into lacy clumps
            if rng.random() > 1 / (1 + math.exp(-v / 0.022)):
                continue
            if rng.random() > (0.55 if tex == "sheet" else 0.35) + (0.45 if tex == "sheet" else 0.65) * (sample(lacy, x, y) > (-0.25 if tex == "sheet" else -0.05)):
                continue
            # colour genes vary continuously over space (relatives settle together), with a little noise per cell
            core = min(1.0, max(0.0, v / 0.25))
            genes = (float(np.clip(L0 + 0.05 * sample(lc_f, x, y) + rng.normal(0, 0.01), 0.55, 0.9)),
                     float(np.clip(C0 * (0.8 + 0.45 * core) + 0.04 * sample(lc_f, x, y) + rng.normal(0, 0.005), 0.04, 0.21)),
                     h0 + HUE_SPAN[sp] * sample(hue_f, x, y) + rng.normal(0, 3.0))
            # brightness from how well fed: mat cores glow, edges and thin stretches are dimmer
            energy = 0.40 + 0.85 * min(1.0, max(0.0, v / 0.25)) ** 1.5 + rng.normal(0, 0.08)
            ang = sample(FLOW_ANGLE, x, y) + rng.normal(0, 0.35)
            scene.append((sp, x, y, rng.uniform(lo, hi), genes, int(rng.integers(1 << 30)), ang, float(np.clip(energy, 0.3, 1.35))))
    # green specks: small colonies sprinkled through the other species' mats
    occupied = [(x, y) for sp_, x, y, *_ in scene if sp_ != "colony"]
    (Lc, Cc, hc), _ = draft5.FOUNDERS["colony"]
    for _ in range(len(occupied) // 9):
        x, y = occupied[int(rng.integers(len(occupied)))]
        x, y = x + rng.normal(0, 2.0), y + rng.normal(0, 2.0)
        scene.append(("colony", x, y, rng.uniform(0.8, 1.1), (Lc, Cc * 1.1, hc + rng.normal(0, 10)), int(rng.integers(1 << 30)), 0.0, rng.uniform(0.6, 1.0)))
    # dim background sheets: old, pale, spread thin
    for j, (sp, scale, thr, bright, L, C) in enumerate(DIM):
        field = warped(fbm(scale, 4, seed=200 + j))
        field = (field - field.mean()) / (field.std() + 1e-6) * 0.35
        lo, hi = SPECIES[sp][3]
        spacing = 2.4 * (lo + hi) / 2
        h0 = draft5.FOUNDERS[sp][0][2]
        for row in range(int(H_MM / (spacing * 0.866)) + 2):
            for col in range(int(W_MM / spacing) + 2):
                x = col * spacing + (spacing / 2 if row % 2 else 0) + rng.normal(0, 0.15 * spacing)
                y = row * spacing * 0.866 + rng.normal(0, 0.15 * spacing)
                if not (0 < x < W_MM and 0 < y < H_MM) or sample(field, x, y) < thr:
                    continue
                scene.append((sp, x, y, rng.uniform(lo, hi) * 0.8, (L, C, h0 + rng.normal(0, 8)), int(rng.integers(1 << 30)),
                              rng.uniform(0, 2 * math.pi), bright * rng.uniform(0.7, 1.2)))
    # drifting clusters of every kind in the open water
    for _ in range(45):
        sp = rng.choice(list(SPECIES))
        lo, hi = SPECIES[sp][3]
        cx, cy = rng.uniform(0, W_MM), rng.uniform(0, H_MM)
        for _ in range(int(rng.integers(2, 8))):
            q, a = 2.5 * hi * math.sqrt(rng.random()), rng.uniform(0, 2 * math.pi)
            scene.append((sp, cx + q * math.cos(a), cy + q * math.sin(a), rng.uniform(lo, hi), None, int(rng.integers(1 << 30)), rng.uniform(0, 2 * math.pi), 0.7))
    # eaters: ciliates along mat edges and in the open, copepods, filaments
    prod = [(x, y) for _, x, y, *_ in scene]
    for _ in range(200):
        x, y = prod[int(rng.integers(len(prod)))]
        scene.append(("ciliate", x + rng.normal(0, 6), y + rng.normal(0, 6), rng.uniform(1.1, 1.5), None, int(rng.integers(1 << 30)), 0.0, 0.85))
    for _ in range(18):
        x, y = prod[int(rng.integers(len(prod)))]
        scene.append(("copepod", x + rng.normal(0, 10), y + rng.normal(0, 10), rng.uniform(7, 10), None, int(rng.integers(1 << 30)), rng.uniform(0, 2 * math.pi), 0.9))
    for _ in range(22):
        scene.append(("filament", rng.uniform(0, W_MM), rng.uniform(0, H_MM), rng.uniform(10, 18), None, int(rng.integers(1 << 30)), rng.uniform(0, 2 * math.pi), 0.8))
    return scene


LUMA = np.array([0.2126, 0.7152, 0.0722])


def body_colour(sp, st):
    """The colour a small organism shows as a whole: its outline's colour, or its pigment where that is brighter."""
    for key in ("wall", "edge", "pigment"):
        if key in st:
            c = np.asarray(st[key], np.float32)
            return c / max(float(c @ LUMA), 1e-6) * 0.75
    return np.array([0.75, 0.75, 0.75], np.float32)


def draw(img, scene, s, ss, ox, oy, margin_mm=25):
    """s: canvas px per mm (supersampled); ss: supersampling. Level of detail by the radius in output pixels."""
    H, W = img.shape[:2]
    for sp, x, y, r, genes, seed, ang, energy in scene:
        px, py = (x - ox) * s, (y - oy) * s
        if px < -margin_mm * s or py < -margin_mm * s or px > W + margin_mm * s or py > H + margin_mm * s:
            continue
        reach = r if sp not in ("lens", "copepod", "filament") else 0.5 * r
        rpx = reach * s / ss  # output pixels
        small = rpx < 6.0
        st_raw = style(sp, genes, small=small)
        st = {kk: (np.asarray(vv, np.float32) * energy if isinstance(vv, np.ndarray) else vv) for kk, vv in st_raw.items()}
        if rpx < 2.8 and sp not in ("copepod", "filament"):
            col = body_colour(sp, st_raw) * energy  # brightness from how well fed survives the dot path
            if sp == "lens":  # a short bright streak along its length
                for t in (-0.3, 0, 0.3):
                    splat(img, px + t * r * s * math.cos(ang), py + t * r * s * math.sin(ang), 0.13 * r * s, col, 1.0)
            else:
                splat(img, px, py, 0.36 * r * s, col, 1.1)
            continue
        rr = np.random.default_rng(seed)
        if sp == "colony":
            colony(img, px, py, s, radius_mm=r, cells=int(min(900, 28 * r * r)), daughters=int(rr.integers(3, 8)), seed=seed, **st)
        elif sp == "twin":
            twin(img, px, py, s, radius_mm=r, angle=ang, split=rr.uniform(0.4, 0.8), seed=seed, **st)
        elif sp == "lens":
            lens(img, px, py, s, length_mm=r, angle=ang, seed=seed, **st)
        elif sp == "spokestar":
            spokestar(img, px, py, s, radius_mm=r, spokes=int(rr.integers(8, 12)), seed=seed, **st)
        elif sp == "burr":
            burr(img, px, py, s, radius_mm=r, seed=seed, **st)
        elif sp == "ciliate":
            ciliate(img, px, py, s, radius_mm=r, seed=seed, **st)
        elif sp == "copepod":
            copepod(img, px, py, s, length_mm=r, angle=ang, sweep=rr.uniform(0, 1), gut=rr.uniform(0.4, 1), seed=seed, **st)
        elif sp == "filament":
            filament(img, px, py, s, length_mm=r, width_mm=1.1, angle=ang, seed=seed, **st)


def render(scene, w, h, s, ox, oy, ss, bloom):
    d1.FLOOR = 0.35 * ss
    img = np.zeros((h * ss, w * ss, 3), np.float32)
    d1.debris(img, s * ss, max(1, int(0.0016 * (w / s) * (h / s))), seed=int(ox * 7 + oy))
    draw(img, scene, s * ss, ss, ox, oy)
    return finish(img, bloom, w, h)


if __name__ == "__main__":
    scene = build_scene()
    print(len(scene), "organisms")
    full = render(scene, 800, 300, 1.2, 0, 0, 3, 1.2)
    cv2.imwrite("mats4_projector.png", cv2.cvtColor(full, cv2.COLOR_RGB2BGR))
    pts = np.array([(x, y) for _, x, y, *_ in scene])
    kinds = np.array([sp for sp, *_ in scene])

    def busy(p):
        near = np.hypot(pts[:, 0] - p[0], pts[:, 1] - p[1]) < 20
        return near.sum() * len(set(kinds[near])) ** 2
    cand = [(x, y) for sp, x, y, *_ in scene if sp == "colony" and 40 < x < W_MM - 40 and 40 < y < H_MM - 40]
    zx, zy = max(cand[::7], key=busy)
    Z = 520
    z1s, z2s = 5.0, 22.0
    z1 = render(scene, Z, Z, z1s, zx - Z / z1s / 2, zy - Z / z1s / 2, 2, 2.0)
    z2 = render(scene, Z, Z, z2s, zx - Z / z2s / 2, zy - Z / z2s / 2, 2, 3.0)
    top = cv2.resize(full, (1600, 600), interpolation=cv2.INTER_NEAREST)
    Wd, gap, T = 1640, 20, 80
    Hd = T + 600 + 60 + Z + 70
    sheet = Image.new("RGB", (Wd, Hd), tuple(int(v * 255) for v in hexrgb(0x0b0a0e)))
    sheet.paste(Image.fromarray(top), (20, T))
    dr = ImageDraw.Draw(sheet)
    for zs, col in ((z1s, (236, 228, 234)), (z2s, (209, 111, 142))):
        half = Z / zs / 2 * 1.2 * 2
        cxp, cyp = 20 + zx * 1.2 * 2, T + zy * 1.2 * 2
        dr.rectangle([cxp - half, cyp - half, cxp + half, cyp + half], outline=col, width=2)
    F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    fb, f = ImageFont.truetype(F.replace(".ttf", "-Bold.ttf"), 22), ImageFont.truetype(F, 15)
    txt, dim = tuple(int(v * 255) for v in hexrgb(P["text"])), tuple(int(v * 255) for v in hexrgb(0x9a8f9e))
    dr.text((20, 18), "SILT organisms, draft 10: gradients", font=fb, fill=txt)
    dr.text((20, 48), f"{len(scene)} organisms, 1-3 mm on the sand (1.2 px/mm, shown at 2x). Boxes: the two zoomed views.", font=f, fill=dim)
    y = T + 600 + 22
    dr.text((20, y), "Zooming in on the desktop", font=fb, fill=txt)
    sheet.paste(Image.fromarray(z1), (20, y + 38))
    sheet.paste(Image.fromarray(z2), (20 + Z + gap, y + 38))
    dr.text((20 + 2 * (Z + gap), y + 50), "Left: 5 px/mm (white box).\nThe texture resolves into\norganisms drawn as rings.\n\nRight: 22 px/mm (rose box).\nFull detail: colonies with\ndaughters, twin cells, lenses,\nstars and burrs.", font=f, fill=dim, spacing=8)
    sheet.save("silt_organisms_draft10.png")
    print("ok")
