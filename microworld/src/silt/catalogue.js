// SILT: the catalogue's organisms as Tidemote's founders (SILT's docs/ORGANISMS.md, section 4; SILT's
// docs/PROCESS_NOTES.md, "microworld step 5"). Each is built from Tidemote's own system (a body plan from
// src/genome.js's archetypes, a cell shape, a bond kind, the jelly gene, hairs), with its genes set to the
// catalogue's entry and its colour the catalogue's founder colour (src/silt/palette.js). They replace Tidemote's
// founders; abiogenesis still makes random sparks, in the palette's hues.

import { archetypeGenome, finalizeGenome } from '../genome.js';
import { DEFAULT_K } from '../shaders.js';
import { FOUNDER_COLOURS } from './palette.js';

const mix = (a, b, t) => a + (b - a) * t;
// every cell of a founder is of its first type (one shape, one colour: a catalogue organism is one kind of cell)
const ONE_TYPE = [[1, 0, 0], [1, 0, 0], [1, 0, 0]];
// Tidemote's cell shapes (CELL_SHAPES in src/genome.js) used here
const SHAPE = { lobose: 0, filose: 1, radiate: 2, desmid: 3, spindle: 5, vacuolate: 8, beadChain: 10 };

/**
 * The organisms, in the catalogue's order (the organism index). base: Tidemote's body plan the founder starts from;
 * set(g, r): its genes as the catalogue describes it. The copepod (7) is not built from cells (microworld step 6).
 * Sizes follow the catalogue's sizes on the sand, as a share of a cell of about 1.2 mm.
 */
export const ORGANISMS = [
  {
    // a packed body of many small cells inside a jelly hull (Tidemote's jelly bond, a sheathed producer)
    id: 'colonial-sphere', role: 'producer', base: 'reef',
    set: (g, r) => Object.assign(g, { calcify: 0, adhesion: mix(0.82, 0.88, r()), jelly: mix(0.6, 1, r()), advect: mix(0.25, 0.5, r()),
      size: mix(0.45, 0.6, r()), radius: mix(0.5, 0.65, r()), shape: SHAPE.lobose }),
  },
  {
    // two cells joined at a waist inside a jelly envelope: the desmid's twin outline, sheathed, in small bodies
    id: 'twin-jelly-cell', role: 'producer', base: 'reef',
    set: (g, r) => Object.assign(g, { calcify: 0, advect: mix(0.4, 0.7, r()), adhesion: mix(0.7, 0.8, r()), jelly: mix(0.6, 1, r()), size: mix(0.85, 1.05, r()), radius: mix(0.7, 0.85, r()), shape: SHAPE.desmid }),
  },
  {
    // the diatom's lens: a rigid pointed ellipse, gliding along its long axis, in streams with the flow
    id: 'lens', role: 'producer', base: 'plankton',
    set: (g, r) => Object.assign(g, { adhesion: 0, jelly: 0, swim: mix(0.15, 0.3, r()), align: mix(0.6, 0.9, r()), size: mix(1.1, 1.4, r()),
      radius: mix(0.75, 0.9, r()), shape: SHAPE.spindle }),
  },
  {
    // a body joined by glassy threads (Tidemote's thread bond: a loose calcifier), its cells fine-spoked
    id: 'spoked-star', role: 'producer', base: 'reef',
    set: (g, r) => Object.assign(g, { calcify: mix(0.35, 0.5, r()), adhesion: mix(0.35, 0.55, r()), jelly: 0, advect: mix(0.3, 0.6, r()),
      size: mix(0.9, 1.2, r()), radius: mix(0.75, 0.9, r()), shape: SHAPE.filose }),
  },
  {
    // the radiate shape with a mineral wall (a calcified cell's wall is drawn doubled)
    id: 'glass-burr', role: 'producer', base: 'reef',
    set: (g, r) => Object.assign(g, { advect: mix(0.3, 0.6, r()), calcify: mix(0.45, 0.55, r()), adhesion: mix(0.2, 0.35, r()), jelly: 0, size: mix(0.8, 1.0, r()),
      radius: mix(0.7, 0.85, r()), shape: SHAPE.radiate }),
  },
  {
    // an eater with hairs: a grazing swimmer (Tidemote draws a swimmer's cilia), round, with ring vacuoles
    id: 'ciliated-sphere', role: 'grazer', base: 'grazer',
    set: (g, r) => Object.assign(g, { swim: mix(0.8, 1.2, r()), adhesion: 0, jelly: 0, size: mix(0.9, 1.1, r()), radius: mix(0.7, 0.85, r()),
      shape: SHAPE.vacuolate }),
  },
  {
    // a chain of cells: a tree that grows as a single filament (no branches), eating husks (a scavenger)
    id: 'filament', role: 'scavenger', base: 'filament',
    set: (g, r) => {
      Object.assign(g, { photo: 0, dGlint: 0.05, dHusk: 0.9, dFlesh: 0.05, calcify: 0, adhesion: mix(0.75, 0.85, r()), jelly: 0,
        size: mix(0.8, 1.0, r()), radius: mix(0.55, 0.7, r()), shape: SHAPE.beadChain });
      // (growth genes, as packed: a tree, its branching interval 0, so a single filament; curl small)
      g.grow = [mix(0.6, 1, r()), mix(0.1, 0.3, r()), 0, mix(0.4, 0.6, r()), 0, 0];
      return g;
    },
  },
  { id: 'copepod', role: 'predator', base: null, animal: true },
];
/** The organisms a world can be founded with (the copepod is not grown from cells). */
export const FOUNDABLE = ORGANISMS.map((o, i) => i).filter((i) => ORGANISMS[i].base);

/** A founder of catalogue organism `index`, suited to water at t0 degrees: Tidemote's body plan set to the entry. */
export function catalogueGenome(index, r = Math.random, K = DEFAULT_K, t0 = 19) {
  const o = ORGANISMS[index];
  const g = archetypeGenome(o.base, r, K, t0);
  // (a filament keeps its plan's two alternating cell types, which hold its chain together; the rest are one type)
  if (o.id !== 'filament') g.dev = ONE_TYPE.map((row) => row.slice());
  // (none grows as a tree but the filament: a reef's plan may, as a coral)
  g.grow = [0.2, ...g.grow.slice(1)];
  o.set(g, r);
  const c = FOUNDER_COLOURS[index];
  Object.assign(g, { hue: c.hue, sat: c.sat, lum: c.lum, roleHue: 0, organism: index });
  // (Tidemote's founders are built all light or none: the catalogue's producers keep that)
  if (o.role === 'producer') g.photo = Math.max(g.photo, 0.95);
  return finalizeGenome(g, K);
}
