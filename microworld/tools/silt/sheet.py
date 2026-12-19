"""Lays out the tiles tools/silt/scenes.mjs renders (8 organisms by 3 zooms) beside silt_organisms_draft6.png.
    python3 tools/silt/sheet.py runs/silt/render.raw ../docs/lookdev/organisms/microworld_render.png
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

TILE, ROWS, COLS = 300, 8, 3
ZOOMS = [2.2, 4.5, 30]
NAMES = ["Colonial sphere", "Twin jelly cell", "Lens", "Spoked star", "Glass burr", "Ciliated sphere", "Filament", "Copepod"]
TIERS = ["point", "outline", "full drawing"]
EXPOSURE = 2.0

raw, out = Path(sys.argv[1]), Path(sys.argv[2])
draft = Path(__file__).resolve().parents[3] / "docs/lookdev/organisms/silt_organisms_draft6.png"
t = np.fromfile(raw, np.float32).reshape(ROWS, COLS, TILE, TILE, 3)


def tone(v):
    v = 1 - np.exp(-1.25 * EXPOSURE * np.maximum(v, 0))
    s = np.where(v <= 0.0031308, 12.92 * v, 1.055 * np.power(np.minimum(v, 1), 1 / 2.4) - 0.055)
    return (np.clip(s, 0, 1) * 255).astype(np.uint8)


font = ImageFont.load_default()
try:
    font = ImageFont.truetype("DejaVuSans.ttf", 15)
except OSError:
    pass
gap, left, top = 6, 150, 34
W, H = left + COLS * (TILE + gap), top + ROWS * (TILE + gap)
sheet = Image.new("RGB", (W, H), (0, 0, 0))
dr = ImageDraw.Draw(sheet)
for c, (z, tier) in enumerate(zip(ZOOMS, TIERS)):
    dr.text((left + c * (TILE + gap) + 8, 8), f"{z} px a radius: {tier}", font=font, fill=(200, 200, 200))
for r in range(ROWS):
    dr.text((8, top + r * (TILE + gap) + TILE // 2 - 8), NAMES[r], font=font, fill=(200, 200, 200))
    for c in range(COLS):
        sheet.paste(Image.fromarray(tone(t[r, c])), (left + c * (TILE + gap), top + r * (TILE + gap)))
ref = Image.open(draft).convert("RGB")
ref = ref.resize((round(ref.width * H / ref.height), H), Image.LANCZOS)
both = Image.new("RGB", (W + 12 + ref.width, H), (0, 0, 0))
both.paste(sheet, (0, 0))
both.paste(ref, (W + 12, 0))
both.save(out)
print("sheet:", out, both.size)
