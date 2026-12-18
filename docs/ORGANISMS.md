# SILT organism catalogue

This document specifies SILT's organisms and how they are drawn. It is the design to build from: implementations derive from it, not from other projects' organisms. The reference renders and the scripts that produced them are in `docs/lookdev/organisms/`. The scripts are look-development sketches, not code to port: they stand in for the simulation with noise fields, and they draw on the CPU.

## 1. The look

Dense mats are the main look. On the sand, a mat is a texture of thousands of small bright points with dark gaps between them. Colour drifts smoothly across each mat, the well-fed cores glow, and older sheets lie dim behind the living ones. Zooming in on the desktop resolves the points into individual organisms with darkfield detail.

Reference renders: `silt_organisms_draft10.png` (mats on the sand, two zoom levels) and `silt_organisms_draft6.png` (every organism in full detail, with lineages).

### Measured targets

Measured in Oklab over lit pixels (L > 0.35) with `measure.py`. The first row is the private reference frame; the second is draft 10.

| | Lit area | Median L | Median C | C, 90th percentile |
|---|---|---|---|---|
| Reference frame | 0.21 | 0.59 | 0.085 | 0.145 |
| Draft 10 | 0.155 | 0.54 | 0.076 | 0.110 |

The look bench's Measure look should report these four numbers. Lit area and the 90th-percentile chroma are expected to rise as the simulation produces denser, better-fed mats.

## 2. Drawing rules

These rules apply to every organism, including ones added later.

1. **Level of detail by size on screen.** With r the organism's radius in output pixels:
   - r < 2.8: a single soft point in the organism's body colour (a lens is a short streak along its length);
   - 2.8 ≤ r < 6: its outline as a bright ring around a dark middle, with the simple shape of its plan;
   - r ≥ 6: full detail (interior, hairs, spines, daughters, joints).
2. **Light is conserved below the smallest spot.** Any point, line or rim narrower than the smallest drawable spot (0.35 output pixels) is drawn at that size with its brightness reduced by the ratio of the areas (points) or widths (lines and rims). Without this, small organisms glow white.
3. **Outline colour depends on size.** While an organism is small, its outline is about 85 % its species' colour. As its interior resolves, the outline whitens to about 45 % colour. This keeps the sand saturated while the zoomed view reads as darkfield.
4. **Walls derive from each species' colour.** The pale wall colour is the species' colour moved 60 % of the way toward a cool grey of the same luminance (the grey tinted by 0.89, 1.0, 1.26 in linear RGB), then brought to wall brightness.
5. **Producers glow; eaters stay pale.** A producer's interior is filled with its pigment. An eater's interior is a dim cool grey; its colour appears only in its wall, its granules and, for animals, its gut.
6. **Brightness and saturation follow energy.** With f the energy over the division energy, clamped to [0, 1]: brightness is 0.40 + 0.85 f^1.5, with a small random spread per cell; chroma is multiplied by 0.8 + 0.45 f. Well-fed mat cores therefore glow and edges fade.
7. **Interiors vary.** Most granules take the body's colour; one in twelve is warm gold and one in twelve cool blue. Daughters and cells differ in richness by about 15 %.
8. **Little bloom.** Glow is 0.12 of a blurred copy of the scene, enough to soften only the brightest points.
9. **Debris.** About 0.0016 fragments per square millimetre: faint specks, rods and soft clumps in varied colours.
10. **Background.** The projector outputs black and the sand acts as the floor. A desktop preview draws a faint mottled floor at about L 0.2.

## 3. Colour genes

- Colour is stored in each species' genome as Oklab lightness, chroma and hue.
- Founders take their hues from SILT's palette (`SiltStyle`), raised in lightness and chroma so they glow on black.
- **Colour drifts a little at every division**, not only when a new species is founded. Because daughters settle beside their mothers, relatives stay together and hue changes smoothly across a mat. This is the source of the gradients visible from afar. Over many generations a lineage may drift up to about 60° of hue either way; drift stays close to the palette rather than wandering the whole wheel.
- A second cell type within one body is drawn 12° further in hue and 0.06 darker.

## 4. The organisms

**The simulated unit and the organism.** In the microworld, Tidemote's cell is the simulated unit: the particle that moves, feeds, divides and dies. The colonial sphere, the twin jelly cell and the filament are bodies of several cells, bonded together and drawn as one organism. A twin jelly cell's body holds exactly two cells: each bonds to at most one other, and a daughter born to a pair does not join it but starts a new pair with its own next division. The lens, the spoked star, the glass burr and the ciliated sphere are single cells, each drawn as the whole organism. The copepod is one animal. Larger structures, such as mats and lacy clusters, come from organisms bonded together (section 5).

In SILT's species table, the organism is an index from 0 to 7, in this section's order: colonial sphere, twin jelly cell, lens, spoked star, glass burr, ciliated sphere, filament, copepod. The copepod is marked as the animal. Each species also stores the joint of its catalogue entry: none drawn for the colonial sphere, the envelope for the twin jelly cell, threads for the spoked star, and none for the others.

### Founder colours

| Organism | Palette colour | Oklab L | Oklab C | Role |
|---|---|---|---|---|
| Colonial sphere | membrane green `#7bc491` | 0.82 | 0.17 | producer |
| Twin jelly cell | violet `#9b7fd1` (lavender) | 0.76 | 0.13 | producer |
| Lens | rose `#d16f8e` (rose-magenta) | 0.68 | 0.16 | producer |
| Spoked star | teal `#4fb3a9` | 0.78 | 0.13 | producer |
| Glass burr | teal, hue +25° (blue-teal) | 0.72 | 0.13 | producer |
| Ciliated sphere | rose `#d16f8e`, as a trace | 0.70 | 0.15 | eater (grazer) |
| Filament | cream `#eadfc4` | 0.86 | 0.07 | eater (scavenger) |
| Copepod | orange `#e08a4f` | 0.70 | 0.15 | eater (predator) |

The food-web roles are a proposal, to be settled when the food web is designed.

### Colonial sphere

- **Outline:** a thin circle; the wall seen edge-on gives a double row of points at the rim.
- **Body plan:** a hollow ball of hundreds of tiny cells on a near-hexagonal lattice; the colony is the organism.
- **Joints:** fine bridges between cells, never drawn; their only trace is the even spacing.
- **Interior:** dark, holding 3–9 daughter colonies as bright pigmented discs with their own faint dot pattern; some soft, as if out of focus.
- **Life cycle:** daughters grow inside and are released when the parent breaks open.
- **On the sand:** radius 1.3–1.9 mm; dense scatter, and small specks sprinkled through other species' mats.

### Twin jelly cell

- **Outline:** two cells joined at a waist inside one jelly envelope, with a faint halo beyond the hull.
- **Joints:** the shared envelope; a straight wall between the two cells.
- **Interior:** fine granules in the pigment, with the gold and blue exceptions.
- **On the sand:** radius 1.0–1.25 mm; packs into hexagonal sheets whose rows follow the flow, broken into lacy clusters.

### Lens

- **Outline:** a rigid pointed ellipse, about 4.5 times as long as wide, with slightly blunt tips.
- **Wall:** very bright, with colour fringes (warm outside, green inside).
- **Interior:** translucent pigment with fine cross-striations, a bright line along the long axis broken at the middle, and a dark band across the middle with a bright central point.
- **Behaviour:** glides along its long axis.
- **On the sand:** 2.4–3.4 mm long; forms streams aligned with the flow.

### Spoked star

- **Body plan:** 8–12 fine spokes from a bright centre, a bead midway along each and a brighter bead at the tip, with a faint web between spokes at mid length.
- **Joints:** glassy threads (the spokes).
- **On the sand:** radius 1.3–1.9 mm; gathers in clumps of clumps.

### Glass burr

- **Outline:** a lobed, translucent shell (about nine lobes) with short soft spines.
- **Interior:** a glassy mesh shading and a glowing white core with faint rays.
- **On the sand:** radius 1.0–1.4 mm; clumps of clumps.

### Ciliated sphere

- **Outline:** a round cell with a hairline membrane, brighter on the lit side.
- **Surface:** a fringe of short curved hairs, mostly pointing outward.
- **Interior:** clear, with an off-centre granular mass (specks whose brightness is drawn steeply: most faint, a few near white), two or three ring-shaped vacuoles, and sparse dust.
- **On the sand:** radius 1.1–1.5 mm; grazes along mat edges.

### Filament

- **Outline:** a long, gently bending body that tapers to a point at one end, with a bright double wall.
- **Interior:** dim, with a faint central line.
- **On the sand:** 10–18 mm long, about 1.1 mm wide; crosses open water.

### Copepod

The one animal. It cannot be grown from cells: it is a single creature drawn from a fixed body plan, with behaviour of its own.

- **Body:** a see-through egg-shaped front body with faint segment lines, an orange gut and a rose eye at the front.
- **Tail:** four narrowing segments, ending in two short forks with long fine bristles.
- **Legs:** four pairs of short strokes at the sides.
- **Antennae:** two long, thin, jointed antennae with bristles at the tips; spread wide at rest, swept back along the body mid hop.
- **Behaviour:** swims in sudden hops; a natural candidate to startle at hands over the sand.
- **On the sand:** 7–10 mm long; along mat edges.

## 5. What the simulation must produce

The reference renders imitate with noise fields what the simulation is meant to produce. None of these fields should be implemented in SILT; each must come from the model:

| In the renders | In SILT |
|---|---|
| Mat shapes from warped noise | growth from where producers thrive, cut back by grazing; mats are organisms bonded together |
| Smooth colour gradients | colour drift at every division, daughters settling beside mothers |
| Bright cores, dim edges | energy from light and crowding |
| Lacy clusters | a few organisms bonded together |
| Sheets with rows along the flow | packing and contact forces, aligned by water flow |
| Dim background sheets | dormant or dying mats, fading as their energy falls |
| Eaters along mat edges | grazers and predators following their food |

## 6. Order of work

1. **Renderer:** the level-of-detail scheme and light conservation (rules 1–2), on the look bench with a saved snapshot.
2. **Colour:** colour genes in Oklab, walls derived from species colour, size-dependent outline colour, producer and eater fills, energy-driven brightness (rules 3–6).
3. **Organisms:** each organism's outline and interior, one at a time, checked against `silt_organisms_draft6.png` when zoomed in.
4. **Simulation:** per-division colour drift with daughters placed beside mothers; then mats should form; measure against section 1.
5. **Food web and the copepod**, once roles are settled.

## 7. Open decisions

- The food-web roles in section 4.
- How the copepod responds to hands and to changes in the sand.
- Whether long runs may eventually drift outside the palette.
