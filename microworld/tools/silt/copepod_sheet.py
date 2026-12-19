"""Lays out the tiles tools/silt/copepod_genes.mjs renders (a founder and each functional gene's extremes) beside the
copepod's reference (docs/lookdev/organisms/copepod_reference.png).
    python3 tools/silt/copepod_sheet.py runs/silt/copepod_genes.raw ../docs/lookdev/organisms/copepod_genes.png
The tiles are the copepod pass's fsPod output, tone mapped as tools/silt/sheet.py does; a Gaussian glow stands in
for the microworld's bloom pass, which is not part of fsPod.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

EXPOSURE = 2.0
raw, out = Path(sys.argv[1]), Path(sys.argv[2])
meta = json.loads(Path(str(raw) + ".json").read_text())
TW, TH, labels, mm = meta["TW"], meta["TH"], meta["labels"], meta["mm"]
t = np.fromfile(raw, np.float32).reshape(len(labels), TH, TW, 3)
ref_path = Path(__file__).resolve().parents[3] / "docs/lookdev/organisms/copepod_reference.png"


def blur(a, r):
    # a separable Gaussian of sigma r pixels
    x = np.arange(-int(3 * r), int(3 * r) + 1)
    k = np.exp(-x * x / (2 * r * r))
    k /= k.sum()
    a = np.apply_along_axis(lambda m: np.convolve(m, k, mode="same"), 0, a)
    return np.apply_along_axis(lambda m: np.convolve(m, k, mode="same"), 1, a)


def tone(v):
    v = np.maximum(v, 0)
    # the bloom's stand-in: a narrow and a wide glow of the light
    v = v + 0.5 * blur(v, 2.5) + 0.35 * blur(v, 9)
    v = 1 - np.exp(-1.25 * EXPOSURE * v)
    s = np.where(v <= 0.0031308, 12.92 * v, 1.055 * np.power(np.minimum(v, 1), 1 / 2.4) - 0.055)
    return (np.clip(s, 0, 1) * 255).astype(np.uint8)


font = ImageFont.load_default()
try:
    font = ImageFont.truetype("DejaVuSans.ttf", 14)
except OSError:
    pass
COLS, gap, top = 4, 6, 26
rows = -(-len(labels) // COLS)
W, H = COLS * (TW + gap), top + rows * (TH + gap + 20)
sheet = Image.new("RGB", (W, H), (0, 0, 0))
dr = ImageDraw.Draw(sheet)
dr.text((8, 6), "Copepod genes: each functional gene at 0 and 1, the others at 0.5 (fsPod, a Gaussian glow for the bloom)", font=font, fill=(200, 200, 200))
for i, (lab, m) in enumerate(zip(labels, mm)):
    r, c = divmod(i, COLS)
    x, y = c * (TW + gap), top + r * (TH + gap + 20)
    dr.text((x + 8, y + 2), f"{lab}  ({m:.1f} mm)", font=font, fill=(200, 200, 200))
    sheet.paste(Image.fromarray(tone(t[i])), (x, y + 20))
ref = Image.open(ref_path).convert("RGB")
ref = ref.resize((round(ref.width * H / ref.height), H), Image.LANCZOS)
both = Image.new("RGB", (W + 12 + ref.width, H), (0, 0, 0))
both.paste(sheet, (0, 0))
both.paste(ref, (W + 12, 0))
both.save(out)
print("sheet:", out, both.size)
