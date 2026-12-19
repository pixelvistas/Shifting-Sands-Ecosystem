// SILT's copepod (docs/ORGANISMS.md, section 4, Copepod): the catalogue's one animal. It is not grown from cells: each
// copepod is a single creature with a fixed body plan and behaviour of its own, simulated here on the page and drawn
// by the engine's copepod pass (podLooks, below). The engine only lets it eat and sense (sim.pods,
// podTakes in src/shaders.js): a colony or a ciliate within its mouth's reach is eaten, and the prey within its
// sensing range is summed for it, every step.
//
// Behaviour, all of it local:
// - it rests, feeding at its mouth, then hops: a sudden thrust that dies away within a fraction of a second;
// - a hop heads toward the prey it senses (the centroid of their offsets), else turns at random, and lands only in
//   water (a hop that would cross dry sand tries another way);
// - a hand near it over the sand startles it into a longer escape hop away from the hand;
// - stranded (the sand under it raised above the water), it hops toward water, and dies if it finds none;
// - it spends energy by the second and gains it by meals; well fed, it lays a young one beside it while the pool holds
//   fewer than its limit; starved, it dies. While the pool has room and none is left, one comes in from the water's
//   edge after a while, and the page can drop one into open water at once (add).
// Each keeps the record the specimen panel shows (podRecord): its energy, meals eaten, young laid, age, and whether it
// is resting, hopping or escaping.
//
// Units: the world's (grid units). A cell of the catalogue's 1.3 mm radius is drawn 0.085 units across its radius at
// size 1 (fmt.js cellRadius), which sets MM; the catalogue's copepod is 7 to 10 mm long.

import { POD_MAX } from '../shaders.js';
import { FOUNDER_COLOURS, oklabToLinear } from './palette.js';
import { SILT_ORG } from './organisms.js';

export const MM = 0.085 / 1.3;

export const POD = {
  length: [7, 10],    // mm, body and tail, mouth to fork
  reach: 0.12,        // the mouth's reach, a share of the length
  sense: 5,           // how far it senses prey, in lengths
  hop: [1.5, 3],      // a hop's distance, in lengths
  escape: [4, 6],     // an escape hop's distance, in lengths
  tau: 0.09,          // s: how fast a hop's thrust dies away (exponential)
  rest: [0.5, 2],     // s between hops while hungry (sated: twice as long)
  turn: Math.PI / 3,  // the largest random turn of a hop that senses nothing (either way)
  aim: Math.PI / 6,   // the scatter about the prey's way
  startle: 3,         // a hand within this many lengths (plus its own size) startles it
  startleMm: 150,     // ... while lower than this over the sand
  refractory: 0.4,    // s after an escape before it startles again
  drain: 1 / 150,     // energy a second (starved from full in 2.5 minutes)
  meal: 0.05,         // energy a meal
  lay: 0.9,           // energy at which it lays a young one, which takes...
  layCost: 0.45,      // ...this much
  strand: 3,          // s it survives on dry sand
  arrive: 45,         // s before one comes in, while the pool has room and none is left
};

const lerp = (a, b, t) => a + (b - a) * t;
const range = (r, u) => lerp(r[0], r[1], u);

/**
 * The copepods of one pool. env: { rng() → 0..1, wetAt(x, y) → bool, world() → [W, H], edgeSpot() → [x, y] | null
 * (a wet place near the water's edge) }.
 */
export function createCopepods(env) {
  const rng = env.rng || Math.random;
  let pods = [], limit = 2, since = 0, nextId = 1;

  const wetPath = (x, y, dx, dy) => {
    for (let s = 1; s <= 4; s++) if (!env.wetAt(x + (dx * s) / 4, y + (dy * s) / 4)) return false;
    return true;
  };
  const inWorld = (x, y) => { const [W, H] = env.world(); return x > 0 && y > 0 && x < W && y < H; };

  function make(x, y, heading, energy = 0.6) {
    const len = range(POD.length, rng()) * MM;
    return { id: nextId++, x, y, heading, vx: 0, vy: 0, len, energy, rest: range(POD.rest, rng()), t: 0, hopT: 1e9,
      dry: 0, calm: 0, phase: rng() * 6.283, meals: 0, sense: null, age: 0, laid: 0, escape: false };
  }

  // a hop from q: way a (radians), distance d (world units); the nearest way to it that stays in water, tried out
  // to either side; false when none does
  function hop(q, a, d, escape = false) {
    for (let k = 0; k < 9; k++) {
      const b = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
      const dx = Math.cos(b) * d, dy = Math.sin(b) * d;
      if (!inWorld(q.x + dx, q.y + dy) || !wetPath(q.x, q.y, dx, dy)) continue;
      q.heading = b;
      const v0 = d / POD.tau; // a thrust dying away as exp(-t/tau) carries it d
      q.vx = Math.cos(b) * v0; q.vy = Math.sin(b) * v0;
      q.hopT = 0;
      q.escape = escape;
      return true;
    }
    return false;
  }

  return {
    get list() { return pods; },
    get limit() { return limit; },
    /** How many the pool holds at most (0 to POD_MAX). */
    setLimit(n) { limit = Math.max(0, Math.min(POD_MAX, Math.round(n))); if (pods.length > limit) pods.length = limit; },
    /** One more copepod at once, at a wet place (spot() → [x, y] | null), while the pool has room; it, or null. */
    add(spot) {
      if (pods.length >= limit) return null;
      const s = spot();
      if (!s) return null;
      const q = make(s[0], s[1], rng() * 6.283);
      pods.push(q);
      since = 0;
      return q;
    },
    /** The living copepod with this id, or null. */
    find(id) { return pods.find((q) => q.id === id) || null; },
    /**
     * The copepod under a point (world units): the one whose body, mouth to tail fork, passes nearest it within
     * slack (world units) of its own half-width; or null.
     */
    at(x, y, slack) {
      let best = null, bd = Infinity;
      for (const q of pods) {
        const cx = Math.cos(q.heading), cy = Math.sin(q.heading);
        const u = Math.max(-0.5 * q.len, Math.min(0.5 * q.len, (x - q.x) * cx + (y - q.y) * cy));
        const d = Math.hypot(x - q.x - u * cx, y - q.y - u * cy) - 0.15 * q.len;
        if (d < slack && d < bd) { bd = d; best = q; }
      }
      return best;
    },
    /** A new world: `limit` copepods at wet places (spot() → [x, y] | null). */
    reset(spot) {
      pods = []; since = 0;
      for (let k = 0; k < limit; k++) { const s = spot(); if (s) pods.push(make(s[0], s[1], rng() * 6.283)); }
    },
    /** What the engine read back (Engine.onPods), in the order of the last slots(). */
    sensed(list) {
      list.forEach((r, k) => {
        const q = pods[k];
        if (!q) return;
        if (r.meals) { q.energy = Math.min(1, q.energy + r.meals * POD.meal); q.meals += r.meals; }
        q.sense = r.sensed ? [r.dx / r.sensed, r.dy / r.sensed] : null;
      });
    },
    /**
     * Simulated seconds dt (0: paused). hands: [{ x, y, r, mm }] in world units, mm their height over the sand.
     */
    tick(dt, hands = []) {
      if (!(dt > 0)) return;
      const born = [];
      for (const q of pods) {
        q.t += dt; q.calm -= dt; q.phase += dt * 6; q.age += dt;
        q.energy -= POD.drain * dt;
        // the thrust dying away
        if (q.hopT < 1e8) {
          q.hopT += dt;
          const k = Math.exp(-dt / POD.tau), m = POD.tau * (1 - k);
          q.x += q.vx * m; q.y += q.vy * m;
          q.vx *= k; q.vy *= k;
          if (q.hopT > 5 * POD.tau) { q.vx = q.vy = 0; q.hopT = 1e9; q.t = 0; q.escape = false; q.rest = range(POD.rest, rng()) * (q.energy > 0.7 ? 2 : 1); }
        }
        const [W, H] = env.world();
        q.x = Math.min(W - 1e-3, Math.max(1e-3, q.x)); q.y = Math.min(H - 1e-3, Math.max(1e-3, q.y));
        // a hand near: away from it
        if (q.calm <= 0) {
          const h = hands.find((h) => h.mm < POD.startleMm && Math.hypot(q.x - h.x, q.y - h.y) < POD.startle * q.len + h.r);
          if (h && hop(q, Math.atan2(q.y - h.y, q.x - h.x) + (rng() - 0.5) * 0.6, range(POD.escape, rng()) * q.len, true)) { q.calm = POD.refractory; continue; }
        }
        // stranded: toward water, or dry
        if (!env.wetAt(q.x, q.y)) {
          q.dry += dt;
          if (q.hopT > 1e8) hop(q, rng() * 6.283, range(POD.escape, rng()) * q.len, true);
          continue;
        }
        q.dry = 0;
        if (q.hopT < 1e8 || q.t < q.rest) continue;
        // a hop: toward the prey it senses, else a turn at random
        const a = q.sense ? Math.atan2(q.sense[1], q.sense[0]) + (rng() - 0.5) * 2 * POD.aim : q.heading + (rng() - 0.5) * 2 * POD.turn;
        if (!hop(q, a, range(POD.hop, rng()) * q.len)) { q.heading += Math.PI * (0.5 + rng()); q.t = 0; }
        // well fed: a young one beside it
        if (q.energy > POD.lay && pods.length + born.length < limit) {
          q.energy -= POD.layCost;
          q.laid++;
          born.push(make(q.x, q.y, q.heading + Math.PI + (rng() - 0.5), POD.layCost * 0.8));
        }
      }
      pods = pods.filter((q) => q.energy > 0 && q.dry < POD.strand).concat(born);
      // one comes in from the water's edge, while the pool has room and none is left
      since = pods.length ? 0 : since + dt;
      if (limit > 0 && since > POD.arrive) {
        const s = env.edgeSpot?.();
        if (s) { pods.push(make(s[0], s[1], rng() * 6.283)); since = 0; }
      }
    },
    /** The engine's slots (Engine.setPods): each mouth, its reach and sensing range. */
    slots() {
      return pods.map((q) => {
        const m = mouth(q);
        return { x: m[0], y: m[1], reach: POD.reach * q.len, sense: POD.sense * q.len };
      });
    },
  };
}

/**
 * What the specimen panel shows of a copepod: its energy (0..1), meals eaten, young laid, age (simulated seconds),
 * length (mm), where it is, and what it is doing: 'rest', 'hop' or 'escape'.
 */
export function podRecord(q) {
  return { id: q.id, x: q.x, y: q.y, energy: Math.max(0, q.energy), meals: q.meals, laid: q.laid, age: q.age,
    mm: q.len / MM, state: q.hopT < 1e8 ? (q.escape ? 'escape' : 'hop') : 'rest' };
}

// where its mouth is: the front of the body, a little behind the tip of the head
export function mouth(q) {
  const f = 0.42 * q.len;
  return [q.x + Math.cos(q.heading) * f, q.y + Math.sin(q.heading) * f];
}

// ------------------------------------------------------------------------------------------------- drawing
// Drawn by the engine's copepod pass (SILT_POD_WGSL in src/silt/organisms.js: copepod() of the catalogue's draft3.py,
// in the scene with the cells, through Tidemote's bloom and look), from what podLooks gives Engine.setPodLooks: each
// copepod's place, heading, length, how far its antennae are swept back (0 spread at rest, 1 swept back mid hop: by
// its speed, a hop's thrust), its brightness by its energy and how full its gut is; and its colours, the catalogue's
// for it (POD_COLOURS: draft6.py's style for an eater).

const GREY = [0.55, 0.60, 0.68];
const LUMA = [0.2126, 0.7152, 0.0722];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lin = (L, C, h) => oklabToLinear([L, C * Math.cos(h), C * Math.sin(h)]).map((v) => Math.max(0, v));
// a wall's colour (draft6.py's wall_of): share of the colour, the rest its pale cool white, at a wall's brightness
function wallOf(col, share, level = 0.8) {
  const lum = dot3(col, LUMA);
  const w = col.map((v, k) => 0.4 * v + 0.6 * lum * [0.89, 1.0, 1.26][k]);
  const wl = dot3(w, LUMA);
  return col.map((v, k) => (share * v / lum + (1 - share) * w[k] / wl) * level);
}

/** The copepod's colours, linear: its body's pigment, its gut, its eye, its edge (each [r, g, b]). */
export const POD_COLOURS = (() => {
  const f = FOUNDER_COLOURS[SILT_ORG.copepod];
  const col = lin(f.L, f.C, f.oklabHue);
  const lum = dot3(col, LUMA);
  const rose = FOUNDER_COLOURS[SILT_ORG.ciliate].oklabHue;
  return {
    pig: col.map((v, k) => 0.6 * v + 0.4 * GREY[k] * lum / 0.6),
    gut: lin(f.L - 0.1, Math.min(f.C + 0.02, 0.18), f.oklabHue),
    eye: lin(0.62, 0.16, rose),
    edge: wallOf(col, 0.45),
  };
})();

/** What the copepod pass draws of each copepod (Engine.setPodLooks). */
export function podLooks(list) {
  return list.map((q) => {
    const v0 = Math.hypot(q.vx || 0, q.vy || 0);
    return {
      x: q.x, y: q.y, heading: q.heading, len: q.len,
      sweep: Math.min(1, (v0 / ((2 * q.len) / POD.tau)) * 3),
      bright: 0.55 + 0.45 * Math.min(1, q.energy / 0.7),
      gut: 0.5 + 0.5 * Math.min(1, Math.max(0, q.energy)),
    };
  });
}
