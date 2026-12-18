// SILT's copepod (docs/ORGANISMS.md, section 4, Copepod): the catalogue's one animal. It is not grown from cells: each
// copepod is a single creature with a fixed body plan and behaviour of its own, simulated here on the page and drawn
// over the world (the page's GPU overlay, src/gpunotes.js). The engine only lets it eat and sense (sim.pods,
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
//   edge after a while.
//
// Units: the world's (grid units). A cell of the catalogue's 1.3 mm radius is drawn 0.085 units across its radius at
// size 1 (fmt.js cellRadius), which sets MM; the catalogue's copepod is 7 to 10 mm long.

import { POD_MAX } from '../shaders.js';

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
      dry: 0, calm: 0, phase: rng() * 6.283, meals: 0, sense: null };
  }

  // a hop from q: way a (radians), distance d (world units); the nearest way to it that stays in water, tried out
  // to either side; false when none does
  function hop(q, a, d) {
    for (let k = 0; k < 9; k++) {
      const b = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
      const dx = Math.cos(b) * d, dy = Math.sin(b) * d;
      if (!inWorld(q.x + dx, q.y + dy) || !wetPath(q.x, q.y, dx, dy)) continue;
      q.heading = b;
      const v0 = d / POD.tau; // a thrust dying away as exp(-t/tau) carries it d
      q.vx = Math.cos(b) * v0; q.vy = Math.sin(b) * v0;
      q.hopT = 0;
      return true;
    }
    return false;
  }

  return {
    get list() { return pods; },
    get limit() { return limit; },
    /** How many the pool holds at most (0 to POD_MAX). */
    setLimit(n) { limit = Math.max(0, Math.min(POD_MAX, Math.round(n))); if (pods.length > limit) pods.length = limit; },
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
        q.t += dt; q.calm -= dt; q.phase += dt * 6;
        q.energy -= POD.drain * dt;
        // the thrust dying away
        if (q.hopT < 1e8) {
          q.hopT += dt;
          const k = Math.exp(-dt / POD.tau), m = POD.tau * (1 - k);
          q.x += q.vx * m; q.y += q.vy * m;
          q.vx *= k; q.vy *= k;
          if (q.hopT > 5 * POD.tau) { q.vx = q.vy = 0; q.hopT = 1e9; q.t = 0; q.rest = range(POD.rest, rng()) * (q.energy > 0.7 ? 2 : 1); }
        }
        const [W, H] = env.world();
        q.x = Math.min(W - 1e-3, Math.max(1e-3, q.x)); q.y = Math.min(H - 1e-3, Math.max(1e-3, q.y));
        // a hand near: away from it
        if (q.calm <= 0) {
          const h = hands.find((h) => h.mm < POD.startleMm && Math.hypot(q.x - h.x, q.y - h.y) < POD.startle * q.len + h.r);
          if (h && hop(q, Math.atan2(q.y - h.y, q.x - h.x) + (rng() - 0.5) * 0.6, range(POD.escape, rng()) * q.len)) { q.calm = POD.refractory; continue; }
        }
        // stranded: toward water, or dry
        if (!env.wetAt(q.x, q.y)) {
          q.dry += dt;
          if (q.hopT > 1e8) hop(q, rng() * 6.283, range(POD.escape, rng()) * q.len);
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

// where its mouth is: the front of the body, a little behind the tip of the head
export function mouth(q) {
  const f = 0.42 * q.len;
  return [q.x + Math.cos(q.heading) * f, q.y + Math.sin(q.heading) * f];
}

// ------------------------------------------------------------------------------------------------- drawing
// Drawn on a CanvasRenderingContext2D or the page's GPU overlay (gpunotes.js: moveTo, lineTo, arc, fill, stroke,
// globalAlpha, lineWidth, fillStyle, strokeStyle), in pixels: px(x, y) → [sx, sy] the world point's pixel, ppx the
// pixels a world unit. Level of detail and light as the catalogue's drawing rules 1 and 2 say: below a radius of
// 2.8 px a soft point in its body colour, below 6 px its outline as a ring with its plan's simple shape, else all of
// it; anything narrower than 0.35 px drawn at 0.35 px, dimmed by the ratio of the widths.

const ORANGE = [224, 138, 79];   // the gut (the catalogue's founder colour, #e08a4f)
const ROSE = [232, 120, 150];    // the eye
const SHELL = [214, 226, 240];   // the see-through body's hairline walls, a cool white
const MIN_PX = 0.35;

const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;

/** Draw every copepod. g: the context; time: seconds (its legs' beat). */
export function drawCopepods(g, list, px, ppx, time = 0) {
  for (const q of list) drawCopepod(g, q, px, ppx, time);
}

export function drawCopepod(g, q, px, ppx, time = 0) {
  const L = q.len * ppx, r = L / 2;
  const [cx, cy] = px(q.x, q.y);
  const ca = Math.cos(q.heading), sa = Math.sin(q.heading);
  // body frame: u forward (toward the head), v to the side, in body lengths; to pixels
  const P = (u, v) => [cx + (ca * u - sa * v) * L, cy + (sa * u + ca * v) * L];
  const bright = 0.55 + 0.45 * Math.min(1, q.energy / 0.7);
  const line = (pts, w, c, a) => {
    const ww = Math.max(w, MIN_PX);
    g.globalAlpha = 1;
    g.strokeStyle = rgba(c, a * bright * (w / ww));
    g.lineWidth = ww;
    g.beginPath();
    pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };
  const fill = (pts, c, a) => {
    g.globalAlpha = 1;
    g.fillStyle = rgba(c, a * bright);
    g.beginPath();
    pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  };
  // the front body: an egg, blunter at the head, from u = -0.05 to +0.45 of the length
  const egg = (n = 28, grow = 1) => {
    const out = [];
    for (let k = 0; k < n; k++) {
      const t = (k / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      const half = 0.25 * grow, w = 0.13 * grow * (1 + 0.18 * c);
      out.push(P(0.2 + half * c, w * s));
    }
    return out;
  };

  if (r < 2.8) {
    // a soft point in its body colour (the gut's), its light kept: a disc under the smallest spot dimmed by area
    const d = Math.max(r * 0.6, MIN_PX), a = Math.min(1, (r * 0.6) ** 2 / d ** 2);
    g.globalAlpha = 1;
    g.fillStyle = rgba(ORANGE, 0.85 * a * bright);
    g.beginPath(); g.arc(cx, cy, d, 0, Math.PI * 2); g.fill();
    return;
  }
  // mid hop the antennae sweep back along the body; at rest they spread wide
  const v0 = Math.hypot(q.vx || 0, q.vy || 0), sweep = Math.min(1, v0 / ((2 * q.len) / POD.tau) * 3);
  const ring = r < 6;
  const hair = Math.max(0.6, L * 0.012);
  // the tail: four narrowing segments behind the body, swaying a little, ending in two forks
  const sway = Math.sin(q.phase) * 0.04 * (1 - sweep);
  const tail = [];
  for (let k = 0; k <= 4; k++) tail.push([-0.05 - k * 0.09, sway * k * k * 0.25]);
  if (ring) {
    // its outline as a ring around a dark middle, with the simple shape of its plan: the egg and the tail's line
    line([...egg(20), egg(20)[0]], 1, ORANGE, 0.85);
    line(tail.map(([u, v]) => P(u, v)), 1, ORANGE, 0.7);
    return;
  }
  // the front body: see-through, a hairline wall, brighter on the lit side (the upper left of the image)
  fill(egg(), [10, 12, 16], 0.55);
  line([...egg(), egg()[0]], hair, SHELL, 0.75);
  line(egg(28, 0.96).slice(16, 26), hair * 1.6, SHELL, 0.25);
  // faint segment lines across the body
  for (const u of [0.04, 0.12, 0.2, 0.28]) {
    const w = 0.13 * Math.sqrt(Math.max(0, 1 - ((u - 0.2) / 0.25) ** 2)) * (1 + 0.18 * ((u - 0.2) / 0.25));
    line([P(u, -w * 0.92), P(u - 0.012, 0), P(u, w * 0.92)], hair, SHELL, 0.22);
  }
  // the orange gut down its middle, and the rose eye at the front
  const gut = [];
  for (let k = 0; k <= 12; k++) { const t = (k / 12) * Math.PI * 2; gut.push(P(0.15 + 0.17 * Math.cos(t), 0.04 * Math.sin(t) * (1 + 0.3 * Math.cos(t)))); }
  fill(gut, ORANGE, 0.75 * (0.5 + 0.5 * Math.min(1, q.energy)));
  const [ex, ey] = P(0.41, 0);
  g.globalAlpha = 1; g.fillStyle = rgba(ROSE, 0.95 * bright);
  g.beginPath(); g.arc(ex, ey, Math.max(MIN_PX, 0.022 * L), 0, Math.PI * 2); g.fill();
  // the tail's four segments, narrowing, and its two forks with long fine bristles
  for (let k = 0; k < 4; k++) {
    const [u0, v0s] = tail[k], [u1, v1] = tail[k + 1], w0 = 0.045 * (1 - k * 0.18), w1 = 0.045 * (1 - (k + 1) * 0.18);
    line([P(u0, v0s - w0), P(u1, v1 - w1), P(u1, v1 + w1), P(u0, v0s + w0), P(u0, v0s - w0)], hair, SHELL, 0.6);
  }
  const [fu, fv] = tail[4];
  for (const s of [-1, 1]) {
    const tip = [fu - 0.07, fv + s * 0.04];
    line([P(fu, fv + s * 0.012), P(...tip)], hair * 1.2, SHELL, 0.7);
    for (const b of [-0.5, 0, 0.5]) line([P(...tip), P(tip[0] - 0.16, tip[1] + s * (0.03 + b * 0.04))], hair * 0.6, SHELL, 0.45);
  }
  // four pairs of short legs at the sides, beating in a wave
  for (let k = 0; k < 4; k++) {
    const u = 0.26 - k * 0.07, beat = Math.sin(time * 14 + k * 0.9 + q.phase) * 0.02 * (1 + 3 * sweep);
    for (const s of [-1, 1]) line([P(u, s * 0.1), P(u - 0.05 - beat, s * 0.17)], hair * 1.1, SHELL, 0.55);
  }
  // two long jointed antennae: spread wide at rest, swept back mid hop, with bristles at the tips
  for (const s of [-1, 1]) {
    const pts = [[0.4, s * 0.06]];
    let a = s * lerp(1.45, 2.75, sweep), u = 0.4, v = s * 0.06;
    for (let k = 0; k < 4; k++) { u += Math.cos(a) * 0.13; v += Math.sin(a) * 0.13; pts.push([u, v]); a += s * lerp(0.12, 0.04, sweep); }
    line(pts.map(([x, y]) => P(x, y)), hair, SHELL, 0.6);
    for (const [x, y] of pts.slice(1, 4)) line([P(x, y), P(x + 0.02, y + s * 0.02)], hair * 0.6, SHELL, 0.35);
    for (const b of [-0.6, 0, 0.6]) line([P(u, v), P(u + Math.cos(a + b) * 0.08, v + Math.sin(a + b) * 0.08)], hair * 0.5, SHELL, 0.4);
  }
}
