# Organism look development

Sketches behind `docs/ORGANISMS.md`. They draw on the CPU in Python (numpy, OpenCV, Pillow) and stand in for the
simulation with noise fields; they are references for the look, not code to port.

| File | What it draws |
|---|---|
| `draft.py` | colonial sphere, ciliated sphere, lens, debris; shared drawing helpers (`splat` conserves light below the smallest spot) |
| `draft2.py` | spoked star, glass burr, twin jelly cell, filament |
| `draft3.py` | copepod |
| `draft4.py`, `draft5.py`, `draft6.py` | the palette, colour genes, walls from species colour, size-dependent outline colour; `draft6.py` renders `silt_organisms_draft6.png` |
| `mats.py` | dense mats with gradients, energy brightness, lacy texture and dim sheets; renders `silt_organisms_draft10.png` |
| `measure.py` | lit area, median lightness and chroma (Oklab) of any image: `python3 measure.py image.png` |

Run from this folder: `python3 draft6.py`, `python3 mats.py`.
