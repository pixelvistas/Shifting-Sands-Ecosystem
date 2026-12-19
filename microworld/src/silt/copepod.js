// SILT's copepod (docs/ORGANISMS.md, section 4, Copepod): the catalogue's one animal. It is not grown from cells: each
// copepod is a single creature with a fixed body plan and behaviour of its own, simulated here on the page and drawn
// by the engine's copepod pass (podLooks, below). The engine only lets it eat and sense (sim.pods,
// podTakes in src/shaders.js): a colony or a ciliate within its mouth's reach is eaten, and the prey within its
// sensing range is summed for it, every step.
//
// Movement: a steering agent in the manner of Reynolds (1999, "Steering Behaviors for Autonomous Characters"):
// - Continuous motion. Each copepod has a cruising velocity and a heading. Every step the steering forces are summed,
//   the sum is limited to a maximum force, and the velocity they give turns the heading toward itself at no more than
//   a maximum turn rate; the cruising speed stays between a floor and a ceiling (about half a body length a second).
//   The body and antennae are drawn along the heading, so the drawing turns smoothly with the motion.
// - Wander: a target on a circle projected ahead of it, moved round the circle by a small random jitter each step,
//   steered toward; smooth meandering curves.
// - Seek: toward the prey it senses (the centroid of their offsets from its mouth).
// - Herd: away from hands hovering low over the sand near it, more strongly the nearer they are.
// - Shore: it looks ahead along its heading; where the way ahead would cross dry sand it steers toward the nearest way
//   that stays wet, before it reaches the shore. A step that would cross onto dry sand is not taken.
// - Separation: away from other copepods within a few body lengths.
// - Hops: every so often a burst of thrust along its current heading, dying away as exp(-t/tau), while the steering
//   goes on turning it: no change of direction at hop time. A hop that would land on dry sand is shortened or waits.
// - Startle: a hand close and low over the sand is an escape hop away from it: the heading turns fast (but smoothly)
//   toward the escape, and the burst fires once it points nearly there.
// - Stranded (the sand under it raised above the water), it steers toward the nearest water, and dies if it finds none.
// - It spends energy by the second and gains it by meals; well fed, it lays a young one beside it at a hop while the
//   pool holds fewer than its limit; starved, it dies. While the pool has room and none is left, one comes in from the
//   water's edge after a while, and the page can drop one into open water at once (add).
// Each keeps the record the specimen panel shows (podRecord): its energy, meals eaten, young laid, age, and whether it
// is resting (cruising), hopping or escaping.
//
// Units: the world's (grid units). A cell of the catalogue's 1.3 mm radius is drawn 0.085 units across its radius at
// size 1 (fmt.js cellRadius), which sets MM; the catalogue's copepod is 7 to 10 mm long. Lengths below in body lengths
// (L), times in simulated seconds.

import { POD_MAX } from '../shaders.js';
import { FOUNDER_COLOURS, oklabToLinear } from './palette.js';
import { SILT_ORG } from './organisms.js';

export const MM = 0.085 / 1.3;

export const POD = {
  length: [7, 10],    // mm, body and tail, mouth to fork
  reach: 0.12,        // the mouth's reach, a share of the length
  sense: 5,           // how far it senses prey, in lengths
  // steering
  cruise: 0.5,        // L/s: its cruising speed between hops
  cruiseMin: 0.25,    // L/s: ... never slower (it always moves, so its heading is always defined)
  cruiseMax: 1.0,     // L/s: ... nor faster
  force: 2.5,         // L/s²: the largest steering force
  turnRate: 2.5,      // rad/s: the fastest its heading turns
  escapeTurn: 12,     // rad/s: ... while it turns to escape
  wanderDist: 2,      // L: how far ahead the wander circle is
  wanderR: 1,         // L: the wander circle's radius
  wanderJitter: 2.5,  // rad/√s: how far the wander target moves round the circle (a random walk)
  seek: 1.5,          // the prey's weight (wander's is 1)
  seekSpeed: 1.6,     // its cruise toward prey, times cruise
  herd: 6,            // L: a low hand within this (plus its own size) herds it away
  herdWeight: 2,      // herding's weight at the hand's edge (it grows toward the hand)
  shoreLook: 3,       // L: how far ahead it looks for dry sand (plus how far a burst still carries it)
  shoreWeight: 4,     // the shore's weight
  separate: 2.5,      // L: other copepods within this push it away
  sepWeight: 1.5,     // separation's weight
  // hops
  hop: [1.5, 3],      // a hop's distance, in lengths
  escape: [4, 6],     // an escape hop's distance, in lengths
  tau: 0.09,          // s: how fast a hop's thrust dies away (exponential)
  rest: [0.5, 2],     // s between hops while hungry (sated: twice as long)
  aimed: 0.6,         // rad: an escape fires once its heading is this near the escape's way
  startle: 3,         // a hand within this many lengths (plus its own size) startles it
  startleMm: 150,     // ... while lower than this over the sand (and herds it, farther out)
  refractory: 0.4,    // s after an escape before it startles again
  // life
  drain: 1 / 150,     // energy a second (starved from full in 2.5 minutes)
  meal: 0.05,         // energy a meal
  lay: 0.9,           // energy at which it lays a young one, which takes...
  layCost: 0.45,      // ...this much
  strand: 3,          // s it survives on dry sand
  // growth: a young one is laid at half the adult's length (and plumper, its tail fork shorter, its eyes larger in
  // proportion: podLooks, the copepod pass) and grows to the adult over about two minutes, while it is eating
  young: 0.5,         // a young one's length, a share of the adult's
  growTime: 120,      // s from laid to adult, while eating
  growFed: 30,        // s since its last meal within which it counts as eating
  growEnergy: 0.25,   // ... and the energy above which (below it, starving, it stops growing)
  // the eyes: where its pupils look, relative to its heading (radians), and how fast they turn
  lookMax: 1.3,
  lookRate: 6,        // rad/s
  arrive: 45,         // s before one comes in, while the pool has room and none is left
};

const lerp = (a, b, t) => a + (b - a) * t;
const range = (r, u) => lerp(r[0], r[1], u);
// the signed difference b − a of two angles, in (−π, π]
const angleTo = (a, b) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d <= -Math.PI) d += 2 * Math.PI; return d; };

/**
 * The copepods of one pool. env: { rng() → 0..1, wetAt(x, y) → bool, world() → [W, H], edgeSpot() → [x, y] | null
 * (a wet place near the water's edge) }.
 */
export function createCopepods(env) {
  const rng = env.rng || Math.random;
  let pods = [], limit = 2, since = 0, nextId = 1;

  const inWorld = (x, y) => { const [W, H] = env.world(); return x > 0 && y > 0 && x < W && y < H; };
  // whether a straight way from (x, y) by (dx, dy) stays in water and in the world (n samples along it)
  const wetPath = (x, y, dx, dy, n = 4) => {
    for (let s = 1; s <= n; s++) { const px = x + (dx * s) / n, py = y + (dy * s) / n; if (!inWorld(px, py) || !env.wetAt(px, py)) return false; }
    return true;
  };
  // the way nearest angle a whose path of length d stays wet, tried out to either side in steps of π/8; or null
  const wetWay = (x, y, a, d) => {
    for (let k = 0; k < 16; k++) {
      const b = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
      if (wetPath(x, y, Math.cos(b) * d, Math.sin(b) * d)) return b;
    }
    return null;
  };

  // grow: 0 a young one just laid, 1 an adult; its length (len) follows from its adult length and its growth
  function make(x, y, heading, energy = 0.6, grow = 1) {
    const adult = range(POD.length, rng()) * MM, len = adult * lerp(POD.young, 1, grow), s = POD.cruise * len;
    return { id: nextId++, x, y, heading, len, adult, grow, fedAgo: 0, look: 0, energy,
      // the cruising velocity (steered), the burst's speed along the heading (a hop), the total velocity (drawn)
      cx: Math.cos(heading) * s, cy: Math.sin(heading) * s, burst: 0, vx: Math.cos(heading) * s, vy: Math.sin(heading) * s,
      wander: (rng() - 0.5) * Math.PI, rest: range(POD.rest, rng()), t: 0, hopT: 1e9,
      // an escape waiting to fire: its way (radians) and distance (world units); null for none
      flee: null, dry: 0, calm: 0, phase: rng() * 6.283, meals: 0, sense: null, age: 0, laid: 0, escape: false };
  }

  // a burst of distance d (world units) along its heading: a thrust dying away as exp(-t/tau) carries it d
  function burst(q, d, escape) {
    q.burst += d / POD.tau;
    q.hopT = 0;
    q.escape = escape;
  }
  // a hop's distance, shortened until the way along its heading stays wet; 0 when even the shortest does not
  function hopLength(q, d) {
    const cx = Math.cos(q.heading), cy = Math.sin(q.heading);
    for (const f of [1, 0.75, 0.5, 0.3]) if (wetPath(q.x, q.y, cx * d * f, cy * d * f, 6)) return d * f;
    return 0;
  }

  // The summed steering force on q (world units/s²), limited to POD.force: [fx, fy]; and the escape's way, when a
  // hand startles it
  function steer(q, hands, dt) {
    const L = q.len, cruise = POD.cruise * L;
    const hx = Math.cos(q.heading), hy = Math.sin(q.heading);
    let fx = 0, fy = 0;
    // toward a desired velocity (Reynolds: steering = desired − velocity), weighted
    const toward = (dx, dy, speed, w) => {
      const m = Math.hypot(dx, dy);
      if (!(m > 1e-9)) return;
      fx += w * ((dx / m) * speed - q.cx);
      fy += w * ((dy / m) * speed - q.cy);
    };
    // wander: the target on a circle ahead, moved round it by a random jitter (a random walk, so the same at any dt)
    q.wander += (rng() - 0.5) * 2 * POD.wanderJitter * Math.sqrt(dt);
    const wa = q.heading + q.wander;
    toward(hx * POD.wanderDist * L + Math.cos(wa) * POD.wanderR * L, hy * POD.wanderDist * L + Math.sin(wa) * POD.wanderR * L, cruise, 1);
    // seek the prey it senses
    if (q.sense) toward(q.sense[0], q.sense[1], cruise * POD.seekSpeed, POD.seek);
    // herd away from low hands near it, more strongly the nearer
    for (const h of hands) {
      if (!(h.mm < POD.startleMm)) continue;
      const dx = q.x - h.x, dy = q.y - h.y, d = Math.hypot(dx, dy), R = POD.herd * L + h.r;
      if (d < R) toward(dx, dy, POD.cruiseMax * L, POD.herdWeight * (1 + 2 * (1 - d / R)));
    }
    // separation from other copepods
    for (const o of pods) {
      if (o === q) continue;
      const dx = q.x - o.x, dy = q.y - o.y, d = Math.hypot(dx, dy), R = POD.separate * L;
      if (d < R && d > 1e-9) toward(dx, dy, cruise, POD.sepWeight * (1 - d / R));
    }
    // the shore: looking ahead along its heading (farther while a burst still carries it), toward the nearest way that
    // stays wet; on dry sand, toward the nearest water
    const look = POD.shoreLook * L + q.burst * POD.tau;
    if (!wetPath(q.x, q.y, hx * look, hy * look)) {
      const b = wetWay(q.x, q.y, q.heading, look) ?? wetWay(q.x, q.y, q.heading, look / 3);
      if (b != null) toward(Math.cos(b), Math.sin(b), cruise, POD.shoreWeight);
      else toward(-hx, -hy, cruise, POD.shoreWeight); // no way out ahead: back the way it came
    }
    // limited to the largest steering force
    const m = Math.hypot(fx, fy), cap = POD.force * L;
    if (m > cap) { fx *= cap / m; fy *= cap / m; }
    return [fx, fy];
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
        if (r.meals) { q.energy = Math.min(1, q.energy + r.meals * POD.meal); q.meals += r.meals; q.fedAgo = 0; }
        q.sense = r.sensed ? [r.dx / r.sensed, r.dy / r.sensed] : null;
      });
    },
    /**
     * Simulated seconds dt (0: paused). hands: [{ x, y, r, mm }] in world units, mm their height over the sand.
     */
    tick(dt, hands = []) {
      if (!(dt > 0)) return;
      const born = [];
      const [W, H] = env.world();
      for (const q of pods) {
        const L = q.len;
        q.t += dt; q.calm -= dt; q.phase += dt * 6; q.age += dt; q.fedAgo += dt;
        q.energy -= POD.drain * dt;
        // growing, while it is eating and not starving
        if (q.grow < 1 && q.fedAgo < POD.growFed && q.energy > POD.growEnergy) {
          q.grow = Math.min(1, q.grow + dt / POD.growTime);
          q.len = q.adult * lerp(POD.young, 1, q.grow);
        }
        const wet = env.wetAt(q.x, q.y);
        q.dry = wet ? 0 : q.dry + dt;

        // a startle: a hand close and low over the sand; the escape's way, away from it (fired below once aimed)
        if (q.calm <= 0 && !q.flee && wet) {
          const h = hands.find((h) => h.mm < POD.startleMm && Math.hypot(q.x - h.x, q.y - h.y) < POD.startle * L + h.r);
          if (h) {
            const away = Math.atan2(q.y - h.y, q.x - h.x) + (rng() - 0.5) * 0.6, d = range(POD.escape, rng()) * L;
            const b = wetWay(q.x, q.y, away, d);
            if (b != null) { q.flee = { a: b, d }; q.calm = POD.refractory; }
          }
        }

        // stranded: the nearest way to water within an escape hop (its far end wet), turned to and burst along
        if (!wet && !q.flee && q.burst * POD.tau < 0.2 * L) {
          const d = POD.escape[1] * L;
          for (let j = 0; j < 16; j++) {
            const b = q.heading + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * (Math.PI / 8);
            const ex = q.x + Math.cos(b) * d, ey = q.y + Math.sin(b) * d;
            if (inWorld(ex, ey) && env.wetAt(ex, ey)) { q.flee = { a: b, d, dry: true }; break; }
          }
        }

        // the steering forces turn the cruising velocity; the heading follows it within the largest turn rate
        const [fx, fy] = steer(q, hands, dt);
        let cx = q.cx + fx * dt, cy = q.cy + fy * dt;
        const want = q.flee ? q.flee.a : Math.atan2(cy, cx);
        // its eyes look where it is steering: the escape's way, else the prey it senses, else where it is turning
        const lookTo = q.flee ? q.flee.a : q.sense ? Math.atan2(q.sense[1], q.sense[0]) : want;
        const lk = Math.max(-POD.lookMax, Math.min(POD.lookMax, angleTo(q.heading, lookTo)));
        q.look += Math.max(-POD.lookRate * dt, Math.min(POD.lookRate * dt, lk - q.look));
        const rate = q.flee ? POD.escapeTurn : POD.turnRate;
        const da = angleTo(q.heading, want), maxD = rate * dt;
        q.heading += Math.max(-maxD, Math.min(maxD, da));
        const speed = Math.min(POD.cruiseMax * L, Math.max(POD.cruiseMin * L, Math.hypot(cx, cy)));
        const hx = Math.cos(q.heading), hy = Math.sin(q.heading);
        q.cx = hx * speed; q.cy = hy * speed;

        // the escape fires once the heading points nearly its way
        if (q.flee && Math.abs(angleTo(q.heading, q.flee.a)) < POD.aimed) {
          const d = q.flee.dry ? q.flee.d : hopLength(q, q.flee.d);
          if (d > 0) burst(q, d, true);
          q.flee = null;
          q.t = 0;
        }
        // a hop, along the heading as it is, when due (and only where it lands in water)
        if (wet && !q.flee && q.burst * POD.tau < 0.2 * L && q.t >= q.rest) {
          const d = hopLength(q, range(POD.hop, rng()) * L);
          q.t = 0;
          q.rest = range(POD.rest, rng()) * (q.energy > 0.7 ? 2 : 1);
          if (d > 0) {
            burst(q, d, false);
            // well fed: a young one beside it, behind it
            if (q.energy > POD.lay && pods.length + born.length < limit) {
              q.energy -= POD.layCost;
              q.laid++;
              born.push(make(q.x - hx * 0.6 * L, q.y - hy * 0.6 * L, q.heading + Math.PI + (rng() - 0.5), POD.layCost * 0.8, 0));
            }
          }
        }

        // the step: the cruise and the burst along the heading (the burst's exact integral over dt); a step from water
        // onto dry sand is not taken, and stops the burst
        const k = Math.exp(-dt / POD.tau), carried = q.burst * POD.tau * (1 - k);
        const sx = q.cx * dt + hx * carried, sy = q.cy * dt + hy * carried;
        q.burst *= k;
        if (q.burst * POD.tau < 0.02 * L) { q.burst = 0; if (q.hopT < 1e8) { q.hopT = 1e9; q.escape = false; } }
        else q.hopT += dt;
        if (!wet || wetPath(q.x, q.y, sx, sy, 3)) { q.x += sx; q.y += sy; } else { q.burst = 0; q.hopT = 1e9; q.escape = false; }
        q.x = Math.min(W - 1e-3, Math.max(1e-3, q.x)); q.y = Math.min(H - 1e-3, Math.max(1e-3, q.y));
        // the total velocity, as drawn (the antennae sweep back with the burst)
        q.vx = q.cx + hx * q.burst; q.vy = q.cy + hy * q.burst;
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
 * length (mm), where it is, and what it is doing: 'rest' (cruising between hops), 'hop' or 'escape' (turning to
 * escape, or in the escape hop).
 */
export function podRecord(q) {
  return { id: q.id, x: q.x, y: q.y, energy: Math.max(0, q.energy), meals: q.meals, laid: q.laid, age: q.age,
    mm: q.len / MM, state: q.flee || (q.hopT < 1e8 && q.escape) ? 'escape' : q.hopT < 1e8 ? 'hop' : 'rest' };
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
  return {
    pig: col.map((v, k) => 0.6 * v + 0.4 * GREY[k] * lum / 0.6),
    gut: lin(f.L - 0.1, Math.min(f.C + 0.02, 0.18), f.oklabHue),
    // its eyes' whites: pale, a little warm (the pupils are near black, in the copepod pass)
    eye: lin(0.93, 0.025, f.oklabHue),
    edge: wallOf(col, 0.45),
  };
})();

/** What the copepod pass draws of each copepod (Engine.setPodLooks). */
export function podLooks(list) {
  return list.map((q) => {
    // (the antennae sweep back with a hop's burst, not with its slow cruise; its body lies along its heading, which
    // follows its velocity)
    const v0 = q.burst || 0;
    return {
      x: q.x, y: q.y, heading: q.heading, len: q.len,
      sweep: Math.min(1, (v0 / ((2 * q.len) / POD.tau)) * 3),
      bright: 0.55 + 0.45 * Math.min(1, q.energy / 0.7),
      gut: 0.5 + 0.5 * Math.min(1, Math.max(0, q.energy)),
      // its growth (0 just laid, 1 adult: its proportions) and where its pupils look, relative to its heading
      grow: q.grow ?? 1, look: q.look || 0,
    };
  });
}
