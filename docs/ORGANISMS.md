# SILT organism catalogue

This document specifies how SILT's organisms look up close. Since 2026-12-19 the microworld's ecology is Tidemote's own: its founders, body plans, species and colours are Tidemote's, and this catalogue no longer defines which species exist or what colour they are. Instead, every Tidemote species is one of the catalogue's seven organisms (colonial sphere, twin jelly cell, lens, spoked star, glass burr, ciliated sphere and copepod; the filament was removed on 2026-12-19), mapped from its genome (section 4, "From genome to organism"), and is drawn as that organism at every level of detail (section 2, rule 1): a point in its colour when smallest, the organism's own outline at the outline level, and its full drawing up close. Tidemote's finish stays (bloom, colour handling, stroke weight); Tidemote's cell shapes, shape atlas and appendages are never drawn for any species. Sections 3 and 5, and the founder colours, are kept as the record of the earlier design and are superseded where they define species, colours or simulation behaviour. The reference renders and the scripts that produced them are in `docs/lookdev/organisms/`. The scripts are look-development sketches, not code to port: they stand in for the simulation with noise fields, and they draw on the CPU.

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

*Superseded (2026-12-19): colour is Tidemote's own (random hues that drift freely at mutation). Each organism is drawn in its Tidemote species' colour; the rules below are the earlier design.*

- Colour is stored in each species' genome as Oklab lightness, chroma and hue.
- Founders take their hues from SILT's palette (`SiltStyle`), raised in lightness and chroma so they glow on black.
- **Colour drifts a little at every division**, not only when a new species is founded. Because daughters settle beside their mothers, relatives stay together and hue changes smoothly across a mat. This is the source of the gradients visible from afar. Over many generations a lineage may drift up to about 60° of hue either way; drift stays close to the palette rather than wandering the whole wheel.
- A second cell type within one body is drawn 12° further in hue and 0.06 darker.

## 4. The organisms

**The simulated unit and the organism.** In the microworld, Tidemote's cell is the simulated unit: the particle that moves, feeds, divides and dies. The colonial sphere and the twin jelly cell are bodies of several cells, bonded together and drawn as one organism. The lens, the spoked star, the glass burr and the ciliated sphere are single cells, each drawn as the whole organism. The copepod is one animal, added to Tidemote's engine. Tidemote's own limits on bodies apply; SILT adds none (no pair limit for the twin, no size cap for the colony).

### From genome to organism

Each Tidemote species is drawn up close as one catalogue organism, chosen from its genome in this order (the first rule that applies):

| Tidemote species | Drawn as |
|---|---|
| a calcifying producer whose bonds are glass threads | spoked star |
| any other calcifier | glass burr |
| an eater (grazers and the other eaters) | ciliated sphere |
| a producer that forms no bonds (free single cells) | lens |
| a producer body in a jelly sheath | colonial sphere |
| any other bonded producer body (tissue) | twin jelly cell, each cell drawn granular |

The copepod is not a Tidemote species; it stays its own animal. Each organism keeps its Tidemote species' colour and is drawn as its organism at every level of detail. The copepod eats the species drawn as colonial spheres, ciliated spheres and lenses (diatoms, which real copepods graze).

In the simulation no species grows tails, flagella, beating stalks, nets or trees of any kind: the genes and growth that make them are read as off, in founding, mutation and the simulation, so they cannot arise by mutation either, and no long chain forms. A species that carries the tree gene in a saved world grows as an ordinary bonded producer, drawn as a twin jelly cell or a colonial sphere by the rules above. Tidemote's ecology, colour genetics and mats are otherwise unchanged.

### Founder colours

*Superseded (2026-12-19): the founders and their colours are Tidemote's. Only the copepod's colour (orange) is still used.*

| Organism | Palette colour | Oklab L | Oklab C | Role |
|---|---|---|---|---|
| Colonial sphere | membrane green `#7bc491` | 0.82 | 0.17 | producer |
| Twin jelly cell | violet `#9b7fd1` (lavender) | 0.76 | 0.13 | producer |
| Lens | rose `#d16f8e` (rose-magenta) | 0.68 | 0.16 | producer |
| Spoked star | teal `#4fb3a9` | 0.78 | 0.13 | producer |
| Glass burr | teal, hue +25° (blue-teal) | 0.72 | 0.13 | producer |
| Ciliated sphere | rose `#d16f8e`, as a trace | 0.70 | 0.15 | eater (grazer) |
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

### Copepod

The one animal. It cannot be grown from cells: it is a single creature drawn from a fixed body plan, with behaviour of its own. Since 2026-12-19 its look follows `docs/lookdev/organisms/draft15_copepod.py` (its body) and `draft17_copepod_biolum.py` (its lights), whose output is `silt_copepod_biolum.png`, and it evolves (below). It has no particle body: its body is a kinematic drawing laid out along its heading every frame (`microworld/src/silt/podpose.js`), so it can never fold, flip or tangle.

- **Body:** a glassy shell lit from its rim: a bright rim line (white mixed into its shell colour), a soft halo just inside it and a faint fill, notched at each segment, with faint segment lines. Through it an interior mass in its inner colour, lobed and mottled and densest along the middle, hides part of what lies behind it. A pigment star of short rays sits behind the head; oil drops lie further back.
- **Eyes:** two small black marble eyes at the front corners of the head, each with a faint rim and a glint.
- **Lights:** luminous spots in its light colour along both sides of the prosome, at the core of the first four tail segments and at the antennae's bases, each with a soft halo; they flare when it is startled, its other colours dimming a little beside them.
- **Tail:** five glassy, tapering segments. It is a follow-the-leader chain: each segment trails the one before it along the path the copepod actually swam, so the tail curves through turns and straightens on straight runs, each joint bending at most 20°.
- **Fan:** five feathered setae a side from the tail's end, opening a little wider during a hop's thrust and closing as it coasts.
- **Antennae:** two long jointed antennae from the head, out to the sides and a little forward, one held slightly higher than the other, with spines along their front edge and four setae at each tip. The reference's sweep sets their pose, 0 spread at rest to 1 swept back mid-hop, driven by its speed against the hop's peak speed and eased (about 0.1 s in, 0.3 s out); at rest they sway gently, the two out of phase.
- **Startle:** a startle leaves a cloud of small dots of its light colour trailing behind where it fled, fading over 2.5 s.
- **Behaviour:** cruises slowly in smooth, meandering curves, with sudden hops now and then along its heading; turns toward the prey it senses; a hovering hand's shade within about a quarter of the sandbox draws it in with quick, aimed hops until it is in the dark, where it stays while the hand does, hunting only the prey under it, its lights at full strength (four times their glow in light), and feeds more in the dark (it senses farther and catches more, and its lights glow brighter); when the shade lifts it drifts out of the returning light toward any shade that remains; turns away from other copepods and from the shore, which it never crosses. A hand touching the water near it, or moving faster than about 0.5 m/s near it, startles it into an escape hop; a slow hovering hand does not. In the microworld this is a steering agent in Reynolds' manner (`microworld/src/silt/copepod.js`).
- **Growth:** a young one is laid at half the adult's length and plumper, and grows to the adult's size and proportions over about two minutes while it is eating; a starving one stops growing.
- **Genes:** five functional genes, each 0 to 1, founders 0.5; a young one inherits its parent's with a normal deviate of 0.05 a generation, clamped to 0..1, and its generation is its parent's + 1 (founders 0). Each has a benefit and a cost, and each is drawn:

| Gene | Benefit | Cost (energy) | Drawn as |
|---|---|---|---|
| size | adult length 7 to 12 mm; reach and hop distance scale with length | its drain times (length / 9.5 mm)² | the whole body's length |
| sense | sensing range 3 to 8 lengths | a further 30 % of its drain times (sense − 0.5) | antenna length (0.75 to 1.25 of the reference's) and the spines along them (9 to 25; 17 at 0.5, as in the reference) |
| flash | escape hop 3 to 9 lengths | each startle 0.02 + 0.06 × flash | its lights' size (0.6 to 1.4) and brightness (0.5 to 1.5), and its startle cloud's density |
| thrust | hops 1 to 1.6 times as far, their thrust dying away faster (time constant 1.25 to 0.75 of 0.09 s) | each hop 0.002 + 0.008 × thrust | its tail fan: its setae's length (0.7 to 1.4) and spread |
| store | largest energy 0.8 to 1.6 | lays at 0.9 of its largest energy, so later | its oil drops (0 to 6) and its interior's saturation |

  Four colour genes (shell, inner, pigment, light), also 0 to 1 and inherited the same way, turn each of its four colours round the Oklab hue circle from the founders' (sampled from the reference; a whole turn over 0..1, lightness and chroma kept). They carry no function. The specimen panel shows a copepod's colours as swatches, its five functional genes as bars and its generation; the census shows the population's average of each functional gene.
- **On the sand:** 7–12 mm long as an adult; along mat edges.

### Duckweed

- **Reference:** `docs/lookdev/organisms/draft18_duckweed.py` (`raft()`, `frond_sdf()`; its sheet `silt_duckweed.png`).
- **What it is:** not a species but the pool's duckweed event (Lemna floating on the water), drawn in focus. Fronds are rounded, slightly lopsided ovals with a notch at the base, in clusters of one to four joined at the notch. Each cluster has its own green (Oklab L 0.76 to 0.84, C 0.19, hue 118 to 146). Each frond has a translucent body brighter toward its tip, a darker base, three faint veins, a glossy highlight and a lit rim, and shades the fronds it lies over. The water between the fronds is dark. No roots are drawn.
- **The raft:** it covers the area the event shades, densest in the middle and ragged at its edge. During the event the clusters bud daughters at their notches, so the raft slowly thickens. It drifts within the pool and, as the event ends, off the pool's nearest edge. A touching hand pushes the fronds aside, and the raft closes up behind it.
- **Detail:** below about 12 px a frond, only its fill and rim.

### Husks

Husks are split by how the cell died. An ordinary death (age, starvation in light, being eaten, drying, frost, scalding) leaves Tidemote's own husk, the folded membrane, drawn and timed exactly as before the catalogue husks. A cell that dies under shade, where the light at its position, smoothed over the last 10 s, was below half of full light, leaves the catalogue's dead form of its organism, as described below. Energy and food value for eaters are the same for both kinds; the dead forms rot faster, over about a minute, so a shaded patch's pale field of shells and skeletons clears while the patch regrows. A dead form is drawn at a fixed pale brightness, whatever the cell's dimming when it died, so the field reads pale against the darkened mat.

A cell that dies under shade leaves a husk drawn as the dead form of the organism it was, in the catalogue's strokes (`siltHuskColor`, `src/silt/organisms.js`; sheet: `lookdev/organisms/husk_forms.png`, rendered by `microworld/tools/silt/husks.mjs`):

* Lens: the empty glass shell. Its wall, raphe and fine striae remain; the interior colour is gone.
* Spoked star and glass burr: the bare glass skeleton (spokes, web and centre ring; rim, spines and rays), with no glow and no fill.
* Colonial sphere: the sphere collapsed into a smaller wrinkled outline, creased across, a few of its cells left and no daughter colonies.
* Twin jelly cell: the envelope deflated and creased, flattened across the pair, its two cells shrunken into dim lumps of granules.
* Ciliated sphere: a faint, slightly slack ring with its cilia gone.

The form is recorded at death in the husk's `info` (bits 6 to 8, `HUSK_FORM`: the organism plus one) only when the cell died under shade; 0 marks every other husk (ordinary deaths, dung, spawned husks, older saves), which is drawn as Tidemote's husk. The simulation reckons it from the genome as the drawing does, except that it cannot repeat the drawing's hashed choice among bond kinds, so an occasional spoked star leaves a glass burr's skeleton or the other way round; both are bare glass. A husk starts at the colour the cell died with, drained a quarter of the way toward a pale grey-brown of the same brightness; as it rots (its energy falling from a full body's toward `huskMin`) it drains further and dims, and it comes apart by its kind:

* Rigid husks (lens, spoked star, glass burr) break into a few clean, sharp-edged pieces: the spoked star and glass burr along two or three straight cuts near the middle (four to seven pieces), the lens along three cuts across its length (four segments). As it rots, each piece moves out from the middle and a little aside and turns slightly, so that by half rotted there are gaps of background between them; they fade, and by nearly gone only two or three faint pieces are left, well apart (the lens's two end segments). Each piece is drawn as its own part of the husk only, its light added, so overlapping pieces never hide each other. A break is sharp (one pixel) through the skeleton; on the glass burr it is feathered over two pixels where it crosses the soft glow about the rim and the spines, so the halo does not end in straight lines.
* Soft husks (colonial sphere, twin jelly cell, ciliated sphere) thin out: the body fades first, the outline breaks into short arcs with widening gaps, and the husk crumbles into fine specks that drift outward and fade.

A husk's drawing takes 0.8 of its quad and the quad is enlarged by as much, so a fresh husk keeps its size and drifting pieces and specks always stay inside the quad. Nothing is painted over a husk. Rot timing and the husk's role as food are Tidemote's, unchanged.

## 5. What the simulation must produce

*Superseded (2026-12-19): the simulation is Tidemote's, unchanged; what follows is the earlier design's target.*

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
