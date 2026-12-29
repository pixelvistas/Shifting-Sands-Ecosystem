// SILT's copepod (docs/ORGANISMS.md, section 4, Copepod): the catalogue's one animal. It is not grown from cells: each
// copepod is a single creature with a fixed body plan and behaviour of its own, simulated here on the page and drawn
// by the engine's copepod pass (podLooks, below). The engine only lets it eat and sense (sim.pods,
// podTakes in src/shaders.js): a colony, a ciliate or a lens (a diatom) within its mouth's reach is eaten, and the
// prey within its sensing range is summed for it, every step.
//
// Body: a kinematic drawing laid out along its heading every frame (podpose.js), with no springs or integration: its
// place (x, y) is its head; its tail follows the path it swam; its antennae sweep back with a hop's speed and sway at
// rest; its tail fan opens during a hop's thrust.
//
// Movement: a steering agent in the manner of Reynolds (1999, "Steering Behaviors for Autonomous Characters"):
// - Continuous motion. Each copepod has a cruising velocity and a heading. Every step the steering forces are summed,
//   the sum is limited to a maximum force, and the velocity they give turns the heading toward itself at no more than
//   a maximum turn rate; the cruising speed stays between a floor and a ceiling (about half a body length a second).
//   The body and antennae are drawn along the heading, so the drawing turns smoothly with the motion.
// - Wander: a target on a circle projected ahead of it, moved round the circle by a small random jitter each step,
//   steered toward; smooth meandering curves.
// - Seek: toward the prey it senses (the centroid of their offsets from its mouth).
// - Shade: toward the darkness under a hovering hand (the slope of the hands' shade, felt a little beyond its edge), gently,
//   so it drifts into a hovering hand's shadow and lingers there while it stays.
// - Night feeding: in the dark it feeds more, as copepods feed mostly at night: by how dark it is where it is (dark: 0
//   in full light, 1 under the deepest shade), its sensing range grows up to POD.nightSense times and its mouth's
//   reach, and so its catch while cruising, up to POD.nightCatch times; its lights' calm glow up to POD.nightGlow times.
// - Dawn: where a shade has just lifted (the engine's light history, Engine.lightAt), it steers down the dawn's slope,
//   out of the returning light, toward whatever shade remains; once the light has settled, the pull is gone.
// - Shore: it looks ahead along its heading; where the way ahead would cross dry sand it steers toward the nearest way
//   that stays wet, before it reaches the shore. A step that would cross onto dry sand is not taken.
// - Separation: away from other copepods within a few body lengths.
// - Hops: every so often a burst of thrust along its current heading, dying away as exp(-t/tau), while the steering
//   goes on turning it: no change of direction at hop time. A hop that would land on dry sand is shortened or waits.
// - Startle: a hand touching the water near it, or moving faster than POD.startleSpeed near it, is an escape hop away
//   from it: the heading turns fast (but smoothly) toward the escape, and the burst fires once it points nearly there.
//   A slow hovering hand does not startle it: its shade draws it in.
// - Stranded (the sand under it raised above the water), it steers toward the nearest water, and dies if it finds none.
// - It spends energy by the second and gains it by meals; well fed, it lays a young one beside it at a hop while the
//   pool holds fewer than its limit; starved, it dies. While the pool has room and none is left, one comes in from the
//   water's edge after a while, and the page can drop one into open water at once (add).
// Each keeps the record the specimen panel shows (podRecord): its energy, meals eaten, young laid, age, and whether it
// is resting (cruising), hopping or escaping.
//
// Genes (GENES): five functional genes, each 0 to 1, a benefit and a cost each, and each drawn as a visible feature;
// and four colour genes (COLOUR_GENES), its family's colours, which carry no function. Founders have every gene at 0.5;
// a young one inherits its parent's, each moved by a normal deviate of POD.mutate and clamped to 0..1, and its
// generation is its parent's + 1 (a founder's is 0).
// - size: its adult length, 7 to 12 mm (its reach and hops scale with its length); it drains POD.drain times
//   (length / 9.5 mm)² a second.
// - sense: how far it senses prey, 3 to 8 lengths; it drains a further 30 % of POD.drain times (sense - 0.5). Drawn as
//   its antennae's length and the spines along them.
// - flash: its escape hop, 3 to 9 lengths; each startle costs 0.02 + 0.06 flash. Drawn as its luminous spots, and the
//   cloud of light it leaves when startled.
// - thrust: its hops, 1 to 1.6 times as far, their thrust dying away faster; each hop costs 0.002 + 0.008 thrust. Drawn
//   as its tail fans' width and bristles.
// - store: its largest energy, 0.8 to 1.6 (it lasts longer between meals); it lays at 0.9 of that, so later. Drawn as
//   its oil drops (0 to 6) and how saturated its interior is.
//
// Units: the world's (grid units). A cell of the catalogue's 1.3 mm radius is drawn 0.085 units across its radius at
// size 1 (fmt.js cellRadius), which sets MM; the catalogue's copepod is 7 to 10 mm long. Lengths below in body lengths
// (L), times in simulated seconds.

import { POD_MAX } from '../shaders.js';
import { linearToOklab, oklabToLinear } from './palette.js';
import { createPose, stepPose, bodyDistance, podDrawPoints, toWorld, U_FRONT, U_HEAD } from './podpose.js';

export const MM = 0.085 / 1.3;
// the most of the light a shade takes (SHADES.most in src/hand.js)
const SHADE_MOST = 0.85;
/** How dark it is at (x, y) under the hovering hands' shades (as shadeKeep in src/shaders.js): 0 in full light, 1
 * under the deepest shade. */
export function darkAt(x, y, shades) {
  let keep = 1;
  for (const s of shades) {
    const l = Math.hypot(x - s.x, y - s.y);
    if (!(s.r > 0) || l >= s.r) continue;
    const u = Math.min(1, Math.max(0, (l - 0.8 * s.r) / (0.2 * s.r)));
    keep *= 1 - s.s * (1 - u * u * (3 - 2 * u));
  }
  return Math.min(1, Math.max(0, (1 - keep) / SHADE_MOST));
}
const lerp = (a, b, t) => a + (b - a) * t;
const range = (r, u) => lerp(r[0], r[1], u);

export const POD = {
  length: [7, 12],    // mm, body and tail, mouth to fork: an adult's, by its size gene
  lengthRef: 9.5,     // mm: the length that drains POD.drain a second (the drain grows with the length squared)
  reach: 0.12,        // the mouth's reach, a share of the length
  sense: [3, 8],      // how far it senses prey, in lengths, by its sense gene
  senseCost: 0.3,     // ... its drain's share, per unit of sense gene from 0.5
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
  shadeSeek: 1.2,     // the pull toward a hovering hand's shade (wander's is 1): gentle, so it drifts in and lingers
  shadeReach: 2,      // how far beyond a shade it feels it, in the shade's radii
  // the rush into shade (the interaction rule, docs/PROCESS_NOTES.md: lights gather under a hand within 5 to 10 s):
  // within shadeRange of the sandbox's larger side of a shade, one not yet in its dark hops straight for its middle
  shadeRange: 0.25,   // a share of the sandbox's larger side
  rushDark: 0.6,      // ... until it is this dark where it is (dark: 0 in full light, 1 under the deepest shade)
  rushRest: 0.25,     // s between its hops while it rushes
  rushHop: [3, 4.5],  // a rushing hop's distance, in lengths (times its thrust's reach)
  rushTurn: 8,        // rad/s: how fast its heading turns toward the shade
  rushAimed: 0.5,     // rad: it hops once its heading is this near the shade's way
  // once in a shade it stays while the hand does: steered back from its edge, hopping only where it lands well inside,
  // and hunting only the prey inside it
  stayFrom: 0.45,     // the shade's radii from its middle where the pull back begins ...
  stayFull: 0.8,      // ... and where it is at its full weight
  stayWeight: 4,      // its weight (wander's is 1)
  stayHop: 0.75,      // a hop lands within this many of the shade's radii of its middle
  // night and dawn (dark: 0 in full light, 1 under the deepest shade, SHADE_MOST)
  nightSense: 1.5,    // its sensing range in the dark, times its own
  nightCatch: 2,      // its mouth's reach (its catch while cruising) in the dark, times its own
  nightGlow: 4,       // its lights' calm glow in the dark, times its own: at full strength, bright points under a hand
  dawnFlee: 1.5,      // the push out of the returning light (wander's is 1)
  dawnSlope: 0.05,    // ... at its full weight from this slope of the light's rise (per world unit)
  shoreLook: 3,       // L: how far ahead it looks for dry sand (plus how far a burst still carries it)
  shoreWeight: 4,     // the shore's weight
  separate: 2.5,      // L: other copepods within this push it away
  sepWeight: 1.5,     // separation's weight
  // hops
  hop: [1.5, 3],      // a hop's distance, in lengths (times its thrust's reach)
  thrustReach: [1, 1.6],  // a hop's distance, times, by its thrust gene
  thrustTau: [1.25, 0.75], // its thrust's time constant, times tau, by its thrust gene
  hopCost: [0.002, 0.008], // energy a hop: the first plus the second times its thrust gene
  escape: [3, 9],     // an escape hop's distance, in lengths, by its flash gene
  escapeJitter: 0.1,  // ... give or take this share
  startleCost: [0.02, 0.06], // energy a startle: the first plus the second times its flash gene
  cloud: 2.5,         // s the cloud of light a startle leaves lasts
  flare: 0.8,         // s: how fast its lights' flare at a startle dies away
  tau: 0.09,          // s: how fast a hop's thrust dies away (exponential), at a thrust gene of 0.5
  rest: [0.5, 2],     // s between hops while hungry (sated: twice as long)
  aimed: 0.6,         // rad: an escape fires once its heading is this near the escape's way
  startle: 3,         // a hand touching the water, or moving fast, within this many lengths (plus its size) startles it
  startleSpeed: 0.5,  // m/s: a hand moving faster than this is moving fast
  refractory: 0.4,    // s after an escape before it startles again
  // life
  drain: 1 / 150,     // energy a second (starved from full in 2.5 minutes)
  meal: 0.05,         // energy a meal
  store: [0.8, 1.6],  // its largest energy, by its store gene
  lay: 0.9,           // the share of its largest energy at which it lays a young one, which takes...
  layCost: 0.45,      // ...this much
  strand: 3,          // s it survives on dry sand
  // growth: a young one is laid at half the adult's length (and plumper, its tail fork shorter, its eyes larger in
  // proportion: podLooks, the copepod pass) and grows to the adult over about two minutes, while it is eating
  young: 0.5,         // a young one's length, a share of the adult's
  growTime: 120,      // s from laid to adult, while eating
  growFed: 30,        // s since its last meal within which it counts as eating
  growEnergy: 0.25,   // ... and the energy above which (below it, starving, it stops growing)
  arrive: 45,         // s before one comes in, while the pool has room and none is left
  mutate: 0.05,       // a gene's normal deviate from its parent's, each generation
};

/** The functional genes, in the order the panel and census show them. */
export const GENES = ['size', 'sense', 'flash', 'thrust', 'store'];
/** The colour genes: its shell (outline, antennae, tail), inner (its interior), pigment (the star near its head) and
 * light (its spots and cloud). Neutral: free family colours. */
export const COLOUR_GENES = ['shell', 'inner', 'pigment', 'light'];
const founderGenes = () => Object.fromEntries([...GENES, ...COLOUR_GENES].map((k) => [k, 0.5]));
// a young one's genes: its parent's, each moved by a normal deviate (Box-Muller) of POD.mutate, clamped to 0..1
function inherit(g, rng) {
  const o = {};
  for (const k of [...GENES, ...COLOUR_GENES]) {
    const n = Math.sqrt(-2 * Math.log(Math.max(rng(), 1e-12))) * Math.cos(2 * Math.PI * rng());
    o[k] = Math.min(1, Math.max(0, (g[k] ?? 0.5) + POD.mutate * n));
  }
  return o;
}
/** What its genes make of it: adult length (mm), sensing range (lengths), escape (lengths), hop reach (times), thrust's
 * time constant (s), largest energy, the drain's sense share, and its costs. */
export function traits(g) {
  return {
    mm: range(POD.length, g.size), sense: range(POD.sense, g.sense), escape: range(POD.escape, g.flash),
    reach: range(POD.thrustReach, g.thrust), tau: POD.tau * range(POD.thrustTau, g.thrust), emax: range(POD.store, g.store),
    senseDrain: POD.senseCost * (g.sense - 0.5), hopCost: POD.hopCost[0] + POD.hopCost[1] * g.thrust,
    startleCost: POD.startleCost[0] + POD.startleCost[1] * g.flash,
  };
}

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
  function make(x, y, heading, energy = 0.6, grow = 1, genes = founderGenes(), gen = 0) {
    const tr = traits(genes);
    const adult = tr.mm * MM, len = adult * lerp(POD.young, 1, grow), s = POD.cruise * len;
    return { id: nextId++, x, y, heading, len, adult, grow, fedAgo: 0, energy, genes, gen, tr, tau: tr.tau, emax: tr.emax,
      // the cloud of light its last startle left: { x, y (its body's origin then), h (its heading then), t (s since),
      // seed }; and its lights' flare (1 at a startle, dying away)
      cloud: null, flare: 0, seed: Math.floor(rng() * 4294967296), burstPeak: 0,
      // the cruising velocity (steered), the burst's speed along the heading (a hop), the total velocity (drawn)
      cx: Math.cos(heading) * s, cy: Math.sin(heading) * s, burst: 0, vx: Math.cos(heading) * s, vy: Math.sin(heading) * s,
      wander: (rng() - 0.5) * Math.PI, rest: range(POD.rest, rng()), t: 0, hopT: 1e9,
      // an escape waiting to fire: its way (radians) and distance (world units); null for none
      flee: null, dry: 0, calm: 0, phase: rng() * 6.283, meals: 0, sense: null, age: 0, laid: 0, escape: false, pose: null };
  }
  function spawn(x, y, heading, energy, grow, genes, gen) {
    const q = make(x, y, heading, energy, grow, genes, gen);
    q.pose = createPose(q);
    return q;
  }

  // a burst of distance d (world units) along its heading: a thrust dying away as exp(-t/tau) carries it d
  function burst(q, d, escape) {
    q.burst += d / q.tau;
    // (its peak speed: its antennae sweep back and its fan opens against it)
    q.burstPeak = q.burst;
    q.energy -= q.tr.hopCost;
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
  function steer(q, hands, dt, shades, light) {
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
    // the shade it is in (the deepest whose disc holds it), which it stays in
    q.inShade = null;
    for (const s of shades) {
      if (!(s.s > 0.3) || !(s.r > 0)) continue;
      const d = Math.hypot(q.x - s.x, q.y - s.y);
      if (d < s.r && (!q.inShade || s.s > q.inShade.s)) q.inShade = s;
    }
    const inside = (x, y) => !q.inShade || Math.hypot(x - q.inShade.x, y - q.inShade.y) < POD.stayHop * q.inShade.r;
    // seek the prey it senses (in a shade, only the prey inside it)
    if (q.sense && inside(q.x + q.sense[0], q.y + q.sense[1])) toward(q.sense[0], q.sense[1], cruise * POD.seekSpeed, POD.seek);
    if (q.inShade) {
      const s = q.inShade, dx = s.x - q.x, dy = s.y - q.y, d = Math.hypot(dx, dy) / s.r;
      const u = Math.min(1, Math.max(0, (d - POD.stayFrom) / (POD.stayFull - POD.stayFrom)));
      if (u > 0) toward(dx, dy, cruise, POD.stayWeight * u * u * (3 - 2 * u));
    }
    // toward the hovering hands' shade: up the slope of a smooth darkness about each (a Gaussian a shade's radius wide,
    // times the share of the light it takes), so it is felt a little beyond the edge and fades to nothing in the middle
    // (the rush: the nearest shade within shadeRange whose dark it is not yet in; tick hops it there)
    q.rush = null;
    if ((q.dark || 0) < POD.rushDark) {
      const [W, H] = env.world(), reach = POD.shadeRange * Math.max(W, H);
      let best = Infinity;
      for (const s of shades) {
        if (!(s.s > 0.3) || !(s.r > 0)) continue;
        const d = Math.hypot(s.x - q.x, s.y - q.y);
        if (d < reach + s.r && d < best) { best = d; q.rush = { x: s.x, y: s.y, a: Math.atan2(s.y - q.y, s.x - q.x) }; }
      }
    }
    if (q.rush) toward(q.rush.x - q.x, q.rush.y - q.y, POD.cruiseMax * L, 4);
    let gx = 0, gy = 0;
    for (const s of shades) {
      const dx = s.x - q.x, dy = s.y - q.y, d2 = dx * dx + dy * dy, R = s.r;
      if (d2 > (POD.shadeReach * 1.5 * R) ** 2) continue;
      const w = s.s * Math.exp(-d2 / (2 * R * R));
      gx += w * dx / R; gy += w * dy / R;
    }
    const gm = Math.hypot(gx, gy);
    if (gm > 1e-6) toward(gx, gy, cruise, POD.shadeSeek * Math.min(1, gm / 0.5));
    // at dawn, down the slope of the light's rise: out of the returning light (the shade seeking above draws it on to
    // whatever shade remains)
    const lt = light?.(q.x, q.y);
    if (lt && lt.change > 0) {
      const dm = Math.hypot(lt.gx, lt.gy);
      if (dm > 1e-6) toward(-lt.gx, -lt.gy, cruise, POD.dawnFlee * Math.min(1, dm / POD.dawnSlope));
    }
    // separation from other copepods
    for (const o of pods) {
      if (o === q) continue;
      const dx = q.x - o.x, dy = q.y - o.y, d = Math.hypot(dx, dy), R = POD.separate * L;
      if (d < R && d > 1e-9) toward(dx, dy, cruise, POD.sepWeight * (1 - d / R));
    }
    // the shore: looking ahead along its heading (farther while a burst still carries it), toward the nearest way that
    // stays wet; on dry sand, toward the nearest water
    const look = POD.shoreLook * L + q.burst * q.tau;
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
      const q = spawn(s[0], s[1], rng() * 6.283);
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
        const d = q.pose ? bodyDistance(q.pose, q, x, y) : Math.hypot(x - q.x, y - q.y) - 0.15 * q.len;
        if (d < slack && d < bd) { bd = d; best = q; }
      }
      return best;
    },
    /** A new world: `limit` copepods at wet places (spot() → [x, y] | null). */
    reset(spot) {
      pods = []; since = 0;
      for (let k = 0; k < limit; k++) { const s = spot(); if (s) pods.push(spawn(s[0], s[1], rng() * 6.283)); }
    },
    /** What the engine read back (Engine.onPods), in the order of the last slots(). */
    sensed(list) {
      list.forEach((r, k) => {
        const q = pods[k];
        if (!q) return;
        if (r.meals) { q.energy = Math.min(q.emax, q.energy + r.meals * POD.meal); q.meals += r.meals; q.fedAgo = 0; }
        q.sense = r.sensed ? [r.dx / r.sensed, r.dy / r.sensed] : null;
      });
    },
    /**
     * Simulated seconds dt (0: paused). hands: [{ x, y, r, touch, fast }] in world units: each hand's palm (fast: moving
     * faster than POD.startleSpeed) and the contact of each touching the water (touch); shades: the hovering hands'
     * shades, [{ x, y, r, s (the share of the light taken) }]; light: the light's history at a point, (x, y) =>
     * { change, gx, gy } or null (Engine.lightAt).
     */
    tick(dt, hands = [], shades = [], light = null) {
      if (!(dt > 0)) return;
      const born = [];
      const [W, H] = env.world();
      for (const q of pods) {
        const L = q.len;
        q.t += dt; q.calm -= dt; q.phase += dt * 6; q.age += dt; q.fedAgo += dt;
        q.energy -= POD.drain * ((q.len / (POD.lengthRef * MM)) ** 2 + q.tr.senseDrain) * dt;
        if (q.cloud) { q.cloud.t += dt; if (q.cloud.t > POD.cloud) q.cloud = null; }
        q.flare *= Math.exp(-dt / POD.flare);
        // growing, while it is eating and not starving
        if (q.grow < 1 && q.fedAgo < POD.growFed && q.energy > POD.growEnergy) {
          q.grow = Math.min(1, q.grow + dt / POD.growTime);
          q.len = q.adult * lerp(POD.young, 1, q.grow);
        }
        const wet = env.wetAt(q.x, q.y);
        q.dry = wet ? 0 : q.dry + dt;
        // how dark it is where it is (night feeding, its glow)
        q.dark = darkAt(q.x, q.y, shades);

        // a startle: a hand touching the water near it, or moving fast near it; the escape's way, away from it (fired
        // below once aimed)
        if (q.calm <= 0 && !q.flee && wet) {
          const h = hands.find((h) => (h.touch || h.fast) && Math.hypot(q.x - h.x, q.y - h.y) < POD.startle * L + h.r);
          if (h) {
            const away = Math.atan2(q.y - h.y, q.x - h.x) + (rng() - 0.5) * 0.6;
            const d = q.tr.escape * (1 + POD.escapeJitter * (2 * rng() - 1)) * L;
            const b = wetWay(q.x, q.y, away, d);
            if (b != null) {
              q.flee = { a: b, d }; q.calm = POD.refractory;
              // the startle's cost, its lights' flare, and the cloud of light it leaves behind it as it flees
              q.energy -= q.tr.startleCost;
              q.flare = 1;
              const o = toWorld(q.x, q.y, q.heading, L, 0, 0);
              q.cloud = { x: o[0], y: o[1], h: q.heading, len: L, t: 0, seed: Math.floor(rng() * 4294967296) };
            }
          }
        }

        // stranded: the nearest way to water within an escape hop (its far end wet), turned to and burst along
        if (!wet && !q.flee && q.burst * q.tau < 0.2 * L) {
          const d = q.tr.escape * L;
          for (let j = 0; j < 16; j++) {
            const b = q.heading + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * (Math.PI / 8);
            const ex = q.x + Math.cos(b) * d, ey = q.y + Math.sin(b) * d;
            if (inWorld(ex, ey) && env.wetAt(ex, ey)) { q.flee = { a: b, d, dry: true }; break; }
          }
        }

        // the steering forces turn the cruising velocity; the heading follows it within the largest turn rate
        const [fx, fy] = steer(q, hands, dt, shades, light);
        let cx = q.cx + fx * dt, cy = q.cy + fy * dt;
        const want = q.flee ? q.flee.a : q.rush ? q.rush.a : Math.atan2(cy, cx);
        const rate = q.flee ? POD.escapeTurn : q.rush ? POD.rushTurn : POD.turnRate;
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
        // a hop, along the heading as it is, when due (and only where it lands in water); rushing into a shade, often and
        // long, once aimed at it
        const rushing = q.rush && Math.abs(angleTo(q.heading, q.rush.a)) < POD.rushAimed;
        if (wet && !q.flee && q.burst * q.tau < 0.2 * L && (rushing ? q.t >= POD.rushRest : !q.rush && q.t >= q.rest)) {
          let d = hopLength(q, range(rushing ? POD.rushHop : POD.hop, rng()) * q.tr.reach * L);
          // (in a shade: no hop that would carry it out; it waits for a heading that keeps it in)
          if (q.inShade && !rushing && !(Math.hypot(q.x + hx * d - q.inShade.x, q.y + hy * d - q.inShade.y) < POD.stayHop * q.inShade.r)) d = 0;
          q.t = 0;
          q.rest = range(POD.rest, rng()) * (q.energy > 0.7 * q.emax ? 2 : 1);
          if (d > 0) {
            burst(q, d, false);
            // well fed: a young one beside it, behind it
            if (q.energy > POD.lay * q.emax && pods.length + born.length < limit) {
              q.energy -= POD.layCost;
              q.laid++;
              born.push(spawn(q.x - hx * 0.9 * L, q.y - hy * 0.9 * L, q.heading + Math.PI + (rng() - 0.5), POD.layCost * 0.8, 0,
                inherit(q.genes, rng), q.gen + 1));
            }
          }
        }

        // the step: the cruise and the burst along the heading (the burst's exact integral over dt); a step from water
        // onto dry sand is not taken, and stops the burst
        const k = Math.exp(-dt / q.tau), carried = q.burst * q.tau * (1 - k);
        const sx = q.cx * dt + hx * carried, sy = q.cy * dt + hy * carried;
        q.burst *= k;
        if (q.burst * q.tau < 0.02 * L) { q.burst = 0; if (q.hopT < 1e8) { q.hopT = 1e9; q.escape = false; } }
        else q.hopT += dt;
        if (!wet || wetPath(q.x, q.y, sx, sy, 3)) { q.x += sx; q.y += sy; } else { q.burst = 0; q.hopT = 1e9; q.escape = false; }
        q.x = Math.min(W - 1e-3, Math.max(1e-3, q.x)); q.y = Math.min(H - 1e-3, Math.max(1e-3, q.y));
        // its body laid out along its heading: its tail's path, its antennae's sweep and its fan
        if (!q.pose) q.pose = createPose(q);
        stepPose(q.pose, q, dt);
        // the total velocity, as drawn (the antennae sweep back with the burst)
        q.vx = q.cx + hx * q.burst; q.vy = q.cy + hy * q.burst;
      }
      pods = pods.filter((q) => q.energy > 0 && q.dry < POD.strand).concat(born);
      // one comes in from the water's edge, while the pool has room and none is left
      since = pods.length ? 0 : since + dt;
      if (limit > 0 && since > POD.arrive) {
        const s = env.edgeSpot?.();
        if (s) { pods.push(spawn(s[0], s[1], rng() * 6.283)); since = 0; }
      }
    },
    /** The engine's slots (Engine.setPods): each mouth, its reach and sensing range. */
    slots() {
      return pods.map((q) => {
        const m = mouth(q);
        // (in the dark it senses farther and catches more: night feeding)
        const dk = q.dark || 0;
        return { x: m[0], y: m[1], reach: POD.reach * q.len * (1 + (POD.nightCatch - 1) * dk), sense: q.tr.sense * q.len * (1 + (POD.nightSense - 1) * dk) };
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
  return { id: q.id, x: q.x, y: q.y, energy: Math.max(0, q.energy) / q.emax, meals: q.meals, laid: q.laid, age: q.age,
    genes: { ...q.genes }, gen: q.gen, colours: podColours(q.genes),
    mm: q.len / MM, state: q.flee || (q.hopT < 1e8 && q.escape) ? 'escape' : q.hopT < 1e8 ? 'hop' : 'rest' };
}

// where its mouth is: the front of its prosome (podpose.js U_FRONT; its place is its head, U_HEAD)
export function mouth(q) {
  const f = (U_FRONT - U_HEAD) * q.len;
  return [q.x + Math.cos(q.heading) * f, q.y + Math.sin(q.heading) * f];
}

// ------------------------------------------------------------------------------------------------- drawing
// Drawn by the engine's copepod pass (siltPodWGSL in src/silt/organisms.js), after the reference
// (docs/lookdev/organisms/draft15_copepod.py and draft17_copepod_biolum.py), in the scene with the cells, through
// Tidemote's bloom and look, from what podLooks and podClouds give Engine.setPodLooks (packed by packPodDraw): each
// copepod's body as laid out along its heading (podpose.js podDrawPoints: its centre, reach, heading, tail joints and
// antennae's curves), its length, its brightness by its energy, its growth, its lights' flare, its fan's opening, its
// functional genes (each drawn as a feature) and its colours (its colour genes); and the clouds of light startles left.

// the founders' colours (colour genes at 0.5), the reference's (Oklab lightness, chroma, hue in degrees): its shell,
// interior, pigment star and light; each colour gene turns its hue round the Oklab hue circle, a whole turn over 0..1,
// its lightness and chroma kept (its chroma lowered until it lies inside sRGB, as the reference's to_lin does). Each
// is then scaled so its brightest channel is 1 (the reference's unit()).
export const FOUNDER_LCH = { shell: [0.78, 0.15, 235], inner: [0.76, 0.20, 65], pigment: [0.62, 0.23, 35], light: [0.80, 0.16, 200] };
/** A copepod's colours, linear [r, g, b] each (its brightest channel 1), from its colour genes. */
export function podColours(g) {
  const o = {};
  for (const k of COLOUR_GENES) {
    const [L, C0, hd] = FOUNDER_LCH[k], h = (hd * Math.PI) / 180 + ((g?.[k] ?? 0.5) - 0.5) * 2 * Math.PI;
    let C = C0, rgb = null;
    while (C > 0) {
      const c = oklabToLinear([L, C * Math.cos(h), C * Math.sin(h)]);
      if (c.every((v) => v >= 0 && v <= 1)) { rgb = c; break; }
      C -= 0.004;
    }
    rgb = rgb || oklabToLinear([L, 0, 0]);
    const m = Math.max(...rgb, 1e-3);
    o[k] = rgb.map((v) => Math.max(0, v) / m);
  }
  return o;
}
/** The founders' colours. */
export const POD_COLOURS = podColours(null);

/** What the copepod pass draws of each copepod (Engine.setPodLooks). */
export function podLooks(list) {
  return list.map((q) => {
    if (!q.pose) q.pose = createPose(q);
    const d = podDrawPoints(q.pose, q);
    const g = q.genes || {};
    return {
      x: d.cx, y: d.cy, len: q.len, reach: d.reach, pts: d.pts, fx: d.fx, fy: d.fy, seed: q.seed >>> 0,
      bright: 0.55 + 0.45 * Math.min(1, q.energy / (0.7 * (q.emax || 1))),
      // its growth (0 just laid, 1 adult: its proportions), its lights' flare and its fan's opening
      grow: q.grow ?? 1, flare: q.flare || 0, fan: q.pose.fan,
      // its lights' calm glow: 1 in full light, POD.nightGlow in deep shade
      glow: 1 + (POD.nightGlow - 1) * (q.dark || 0),
      // its genes as drawn: its antennae's spines (sense), its lights (flash), its fans (thrust), its oil drops and
      // interior's saturation (store)
      sense: g.sense ?? 0.5, flash: g.flash ?? 0.5, thrust: g.thrust ?? 0.5, store: g.store ?? 0.5,
      colours: podColours(g),
    };
  });
}
/** The clouds of light the copepods' startles left (Engine.setPodLooks): where its body's origin was then and its
 * heading then, its length, how long ago, how many dots (the reference's 420 at a flash gene of 0.5), its fading, its
 * light's colour. */
export function podClouds(list) {
  const out = [];
  for (const q of list) {
    if (!q.cloud) continue;
    const c = q.cloud, f = q.genes?.flash ?? 0.5;
    out.push({ x: c.x, y: c.y, fx: Math.cos(c.h), fy: Math.sin(c.h), len: c.len, t: c.t, n: Math.round(420 * (0.4 + 1.2 * f)),
      seed: c.seed >>> 0, fade: Math.max(0, 1 - c.t / POD.cloud), flash: f, light: podColours(q.genes).light });
  }
  return out;
}
/** The copepod pass's words (PodDraw in siltPodWGSL) for up to N copepods and N clouds, and the water a hand carries
 * (drop: [x, y, radius] or null, src/silt/drop.js): a Float32Array. */
export const PODDRAW_HEAD = 8, POD_ONE = 36, CLOUD_ONE = 16;
export const podDrawFloats = (N) => PODDRAW_HEAD + (POD_ONE + CLOUD_ONE) * N;
export function packPodDraw(looks, clouds, N, f = new Float32Array(podDrawFloats(N)), drop = null) {
  const u = new Uint32Array(f.buffer, f.byteOffset, f.length);
  f.fill(0);
  const n = Math.min(looks.length, N), m = Math.min(clouds.length, N);
  u[0] = n; u[1] = m;
  if (drop) { u[2] = 1; f.set([drop[0], drop[1], drop[2]], 4); }
  for (let k = 0; k < n; k++) {
    const q = looks[k], o = PODDRAW_HEAD + POD_ONE * k, c = q.colours;
    f.set([q.x, q.y, q.len, q.reach, 0, q.bright, q.grow ?? 1, q.flare || 0, q.fx, q.fy, q.fan || 0, 0,
      q.sense, q.flash, q.thrust, q.store, Math.round(6 * q.store), Math.round(9 + 16 * q.sense), q.glow ?? 1, 0,
      ...c.shell, 0, ...c.inner, 0, ...c.pigment, 0, ...c.light, 0], o);
    u[o + 4] = q.seed >>> 0;
  }
  for (let k = 0; k < m; k++) {
    const c = clouds[k], o = PODDRAW_HEAD + POD_ONE * N + CLOUD_ONE * k;
    f.set([c.x, c.y, c.len, c.t, c.n, 0, c.fade, c.flash, c.fx, c.fy, 0, 0, ...c.light, 0], o);
    u[o + 5] = c.seed >>> 0;
  }
  return f;
}
