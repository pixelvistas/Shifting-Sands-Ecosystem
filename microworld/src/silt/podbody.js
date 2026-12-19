// SILT's copepod body (docs/ORGANISMS.md, section 4, Copepod) as a soft network of particles and springs, in the
// manner of ALIEN's particle creatures (implemented here from the method alone: position-based dynamics, Müller et al.
// 2007, "Position Based Dynamics"; Jakobsen 2001, "Advanced Character Physics") [verify both references before citing
// in the thesis].
//
// The skeleton keeps the catalogue's body plan (copepod() in docs/lookdev/organisms/draft3.py):
// - the spine: the head, four body segments of the prosome, and four narrow tail segments (SPINE nodes, each with the
//   body's half-width there, so the outline is drawn through them);
// - two antennae from the head, each a chain of ANT nodes;
// - four pairs of legs along the sides of the front, each a chain of LEG nodes from the body's edge;
// - the tail fork: two short chains from the last tail segment (its tip, and where its bristles reach).
// Neighbouring nodes are joined by distance constraints that hold their length (stiff springs), and each joint has a
// softer angular spring that pulls it back toward its rest angle. The nodes are integrated by Verlet with water drag on
// every node, in substeps, the constraints relaxed a few times each substep.
//
// Only the head is steered: the page moves the head node (copepod.js steers it), and everything else follows through the
// springs, so the body bends along its path, the tail trails and swings, and the antennae lag, flex and settle.
//
// Muscles act on the rest shape: a hop is a stroke (the legs sweep back, the tail flexes to one side, the antennae fold a
// little, besides what the drag folds), and at rest slow small contractions keep the body alive. Growth (0 just laid,
// 1 adult) sets the proportions; the length itself scales every rest length.
//
// Units: the rest shape in body lengths, in its own frame (u toward the head, v to its left); the nodes in world units.

export const SPINE = 9;
export const ANT = 8;
export const LEG = 3;
export const LEGS = 4;   // pairs
export const FORK = 2;   // nodes a side: its tip, and its bristles' end
// node indices
export const I_ANT = SPINE;                         // two antennae
export const I_LEG = I_ANT + 2 * ANT;               // eight legs: pair k, side s at I_LEG + (2k + s) LEG
export const I_FORK = I_LEG + 2 * LEGS * LEG;       // two forks
export const NODES = I_FORK + 2 * FORK;
// the drawing's points (podDrawPoints, the copepod pass): smooth samples along each chain
export const ANT_S = 3 * (ANT - 1) + 1;
export const LEG_S = 3 * (LEG - 1) + 1;
// a copepod's points (vec2 each) in the pass's storage: the spine (xy, then r), antennae, legs, fork (base, tip, end
// a side), eyes
export const P_SPINE = 0, P_ANT = 2 * SPINE, P_LEG = P_ANT + 2 * ANT_S, P_FORK = P_LEG + 2 * LEGS * LEG_S, P_EYE = P_FORK + 6;
export const POD_PTS = P_EYE + 2;

export const BODY = {
  // the spine's places along the body, and the tail's half-widths (lengths; the prosome's follow its egg shape)
  spineU: [0.36, 0.24, 0.12, 0.0, -0.08, -0.13, -0.19, -0.245, -0.29],
  tailR: [0.048, 0.041, 0.035, 0.029],
  legU: [0.08, 0.15, 0.22, 0.29],
  legAt: [2, 2, 1, 1],   // the spine node each pair of legs hangs from
  legLen: 0.045,         // each leg link
  legBack: 0.8,          // rad: a leg's rest sweep back from straight out
  legStroke: 0.9,        // rad: ... more in a hop's stroke
  tailFlex: 0.28,        // rad a tail joint flexes in a stroke
  antFold: 0.45,         // how far a stroke folds the antennae back (0 to 1; the drag folds them more)
  eyeR: 0.026,           // an eye's radius (lengths; a young one's 1.25 times)
  // integration
  drag: 6,               // /s: water drag on every node
  sub: 1 / 240,          // s: the longest substep
  iters: 6,              // constraint relaxations a substep
  // the angular springs' stiffness (per relaxation, at 60 substeps of a second: podStep scales it)
  kSpine: 0.35, kTail: 0.18, kAntBase: 0.45, kAnt: 0.16, kLeg: 0.5, kFork: 0.35,
  // the stroke's rise and fall (s), and the idle contractions' size
  strokeRise: 0.04, strokeFall: 0.15, idle: 1,
};

const plumpOf = (g) => 1.35 + (1 - 1.35) * g;
const tailOf = (g) => 0.6 + 0.4 * g;
// the prosome's half-width at u (a long egg), as the catalogue's drawing has it
function halfAt(u) {
  const tt = Math.min(1, Math.max(0, (u + 0.08) / 0.56));
  return 0.16 * Math.sqrt(Math.max(4 * tt * (1 - tt) * (0.55 + 0.45 * tt) / 0.62, 0));
}

// The chains: each a list of node indices whose first two give the reference direction for the first joint (the
// links are between the nodes after the first); the spine's own chain links all its nodes.
function chains() {
  const out = [{ nodes: [...Array(SPINE).keys()], kind: 'spine' }];
  for (let s = 0; s < 2; s++) out.push({ nodes: [1, 0, ...Array.from({ length: ANT }, (_, j) => I_ANT + s * ANT + j)], kind: 'ant' });
  for (let k = 0; k < LEGS; k++) for (let s = 0; s < 2; s++) {
    const at = BODY.legAt[k], base = I_LEG + (2 * k + s) * LEG;
    out.push({ nodes: [at - 1, at, ...Array.from({ length: LEG }, (_, j) => base + j)], kind: 'leg' });
  }
  for (let s = 0; s < 2; s++) out.push({ nodes: [SPINE - 2, SPINE - 1, I_FORK + s * FORK, I_FORK + s * FORK + 1], kind: 'fork' });
  return out;
}
const CHAINS = chains();
// the links (node pairs) and joints (a, b, c and their stiffness kind)
const LINKS = [], JOINTS = [];
for (const c of CHAINS) {
  const n = c.nodes, from = c.kind === 'spine' ? 0 : 1;
  for (let j = from; j + 1 < n.length; j++) LINKS.push([n[j], n[j + 1]]);
  for (let j = 1; j + 1 < n.length; j++) {
    if (c.kind === 'spine' && j === 0) continue;
    const k = c.kind === 'spine' ? (n[j] >= 4 ? BODY.kTail : BODY.kSpine)
      : c.kind === 'ant' ? (j === 1 ? BODY.kAntBase : BODY.kAnt) : c.kind === 'leg' ? BODY.kLeg : BODY.kFork;
    JOINTS.push([n[j - 1], n[j], n[j + 1], k, c.kind === 'spine' ? n[j] : -1]);
  }
}

/**
 * The rest shape (lengths, the body's own frame, the head at the origin): node positions [u, v] interleaved, and the
 * spine's half-widths. g its growth; m its muscles { leg (extra sweep back, rad, a side's legs by pair: [k]), fold (0 to 1),
 * bend (the spine's extra bend by node, rad) }.
 */
export function restShape(g = 1, m = null) {
  const plump = plumpOf(g), ts = tailOf(g);
  const pos = new Float64Array(2 * NODES), rad = new Float64Array(SPINE);
  const h = BODY.spineU[0];
  // the spine: the prosome's nodes where they are, the tail's spaced by its shorter length on a young one
  for (let i = 0; i < SPINE; i++) {
    const u = i < 5 ? BODY.spineU[i] : BODY.spineU[4] + (BODY.spineU[i] - BODY.spineU[4]) * ts;
    pos[2 * i] = u - h; pos[2 * i + 1] = 0;
    rad[i] = i < 5 ? Math.max(0.06, halfAt(BODY.spineU[i]) * 0.97) * plump : BODY.tailR[i - 5] * (1.2 + (1 - 1.2) * g);
  }
  // the antennae: along the catalogue's curve, spread at rest, folded toward the swept pose by the stroke
  const fold = m ? Math.min(1, m.fold) : 0;
  for (let s = 0; s < 2; s++) {
    const sd = s ? 1 : -1;
    const p0 = [0.40, sd * 0.07 * plump];
    const p2 = [0.45 + (-0.45 - 0.45) * fold, sd * (0.95 + (0.32 - 0.95) * fold)];
    const p1 = [p0[0] + (1 - fold) * 0.15 + fold * 0.05, p0[1] + sd * ((1 - fold) * 0.45 + fold * 0.28)];
    for (let j = 0; j < ANT; j++) {
      const t = j / (ANT - 1), a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
      const i = I_ANT + s * ANT + j;
      pos[2 * i] = a * p0[0] + b * p1[0] + c * p2[0] - h;
      pos[2 * i + 1] = a * p0[1] + b * p1[1] + c * p2[1];
    }
  }
  // the legs: from the body's edge, out and back, swept further by the stroke
  for (let k = 0; k < LEGS; k++) for (let s = 0; s < 2; s++) {
    const sd = s ? 1 : -1, base = I_LEG + (2 * k + s) * LEG;
    let x = BODY.legU[k] - h, y = sd * 0.145 * plump;
    const beta = BODY.legBack + (m ? m.leg[k] : 0);
    for (let j = 0; j < LEG; j++) {
      if (j > 0) {
        const b = beta + 0.3 * (j - 1);
        x -= Math.sin(b) * BODY.legLen; y += sd * Math.cos(b) * BODY.legLen;
      }
      pos[2 * (base + j)] = x; pos[2 * (base + j) + 1] = y;
    }
  }
  // the fork: from the last tail segment, its tip, then its bristles' end
  for (let s = 0; s < 2; s++) {
    const sd = s ? 1 : -1, i = I_FORK + s * FORK, e = pos[2 * (SPINE - 1)];
    pos[2 * i] = e - 0.06 * ts; pos[2 * i + 1] = sd * 0.04;
    pos[2 * (i + 1)] = e - 0.33 * ts; pos[2 * (i + 1) + 1] = sd * 0.12;
  }
  return { pos, rad };
}

const angle = (ax, ay, bx, by) => Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** A new body for q (its head at q.x, q.y, facing q.heading, q.len long, growth q.grow): its nodes at rest. */
export function createBody(q) {
  const { pos } = restShape(q.grow ?? 1);
  const x = new Float64Array(2 * NODES), c = Math.cos(q.heading), s = Math.sin(q.heading);
  for (let i = 0; i < NODES; i++) {
    const u = pos[2 * i] * q.len, v = pos[2 * i + 1] * q.len;
    x[2 * i] = q.x + c * u - s * v; x[2 * i + 1] = q.y + s * u + c * v;
  }
  return { x, px: Float64Array.from(x), t: 0, stroke: 0, strokeT: 1e9, flex: 1, seed: Math.random() * 100 };
}

/** A hop's muscle stroke begins (its tail flexing to the other side from the last). */
export function bodyStroke(b) { b.strokeT = 0; b.flex = -b.flex; }

// the muscles now: { leg[k], fold, bend[i] }
function muscles(b) {
  const st = b.strokeT < BODY.strokeRise ? b.strokeT / BODY.strokeRise : Math.exp(-(b.strokeT - BODY.strokeRise) / BODY.strokeFall);
  const s = b.strokeT < 1e8 ? st : 0;
  const t = b.t + b.seed, I = BODY.idle;
  const leg = [0, 0, 0, 0].map((_, k) => BODY.legStroke * s + I * 0.12 * Math.sin(2.2 * t + 0.9 * k));
  const bend = new Float64Array(SPINE);
  for (let i = 1; i < SPINE - 1; i++) {
    const tail = i >= 4;
    bend[i] = I * (tail ? 0.07 : 0.03) * Math.sin(0.9 * t + 0.7 * i) + (tail ? b.flex * BODY.tailFlex * s : i === 3 ? b.flex * 0.06 * s : 0);
  }
  return { leg, fold: BODY.antFold * s + I * 0.04 * (1 + Math.sin(0.7 * t)), bend, stroke: s };
}

/**
 * One step of dt seconds: the head moved (kinematically) from where it was to (hx, hy); the rest by Verlet with drag,
 * held by the springs. q: its len and grow.
 */
export function stepBody(b, q, hx, hy, dt) {
  if (!(dt > 0)) return;
  const n = Math.max(1, Math.min(8, Math.ceil(dt / BODY.sub))), h = dt / n;
  const m = muscles(b);
  const { pos } = restShape(q.grow ?? 1, m);
  const L = q.len;
  // the rest lengths and angles of this step's rest shape
  const rest = LINKS.map(([i, j]) => Math.hypot(pos[2 * j] - pos[2 * i], pos[2 * j + 1] - pos[2 * i + 1]) * L);
  const restA = JOINTS.map(([a, bb, c, , sp]) => angle(pos[2 * bb] - pos[2 * a], pos[2 * bb + 1] - pos[2 * a + 1], pos[2 * c] - pos[2 * bb], pos[2 * c + 1] - pos[2 * bb + 1])
    + (sp >= 0 ? m.bend[sp] : 0));
  // each joint's stiffness for this many relaxations a substep (so the same at any substep and count)
  const kOf = JOINTS.map(([, , , k]) => 1 - Math.pow(1 - Math.min(0.99, k * 60 * h), 1 / BODY.iters));
  const x = b.x, px = b.px, damp = Math.exp(-BODY.drag * h);
  const h0x = x[0], h0y = x[1];
  for (let s = 1; s <= n; s++) {
    // Verlet with drag (the head is moved, not integrated)
    for (let i = 1; i < NODES; i++) {
      const vx = (x[2 * i] - px[2 * i]) * damp, vy = (x[2 * i + 1] - px[2 * i + 1]) * damp;
      px[2 * i] = x[2 * i]; px[2 * i + 1] = x[2 * i + 1];
      x[2 * i] += vx; x[2 * i + 1] += vy;
    }
    px[0] = x[0]; px[1] = x[1];
    x[0] = h0x + (hx - h0x) * (s / n); x[1] = h0y + (hy - h0y) * (s / n);
    for (let it = 0; it < BODY.iters; it++) {
      // the springs that hold their length (the head does not move: it is steered)
      for (let l = 0; l < LINKS.length; l++) {
        const [i, j] = LINKS[l];
        const dx = x[2 * j] - x[2 * i], dy = x[2 * j + 1] - x[2 * i + 1], d = Math.hypot(dx, dy) || 1e-9;
        const e = (d - rest[l]) / d, wi = i === 0 ? 0 : 1, wj = 1, w = wi + wj;
        x[2 * i] += (wi / w) * e * dx; x[2 * i + 1] += (wi / w) * e * dy;
        x[2 * j] -= (wj / w) * e * dx; x[2 * j + 1] -= (wj / w) * e * dy;
      }
      // the softer angular springs: each joint's outer node turned about it toward its rest angle
      for (let jn = 0; jn < JOINTS.length; jn++) {
        const [a, bb, c] = JOINTS[jn];
        const ux = x[2 * bb] - x[2 * a], uy = x[2 * bb + 1] - x[2 * a + 1];
        const vx = x[2 * c] - x[2 * bb], vy = x[2 * c + 1] - x[2 * bb + 1];
        const err = wrap(angle(ux, uy, vx, vy) - restA[jn]);
        const r = -err * kOf[jn], cr = Math.cos(r), sr = Math.sin(r);
        x[2 * c] = x[2 * bb] + vx * cr - vy * sr; x[2 * c + 1] = x[2 * bb + 1] + vx * sr + vy * cr;
      }
    }
  }
  b.t += dt;
  if (b.strokeT < 1e8) { b.strokeT += dt; if (b.strokeT > BODY.strokeRise + 6 * BODY.strokeFall) b.strokeT = 1e9; }
}

/** Moved whole (a copepod placed somewhere else): every node by (dx, dy). */
export function shiftBody(b, dx, dy) {
  for (let i = 0; i < NODES; i++) { b.x[2 * i] += dx; b.x[2 * i + 1] += dy; b.px[2 * i] += dx; b.px[2 * i + 1] += dy; }
}

// a Catmull-Rom curve through the nodes ids (world), three samples a span, the last node last
function smooth(x, ids, out) {
  const P = (k) => ids[Math.max(0, Math.min(ids.length - 1, k))];
  for (let j = 0; j + 1 < ids.length; j++) {
    const p0 = P(j - 1), p1 = P(j), p2 = P(j + 1), p3 = P(j + 2);
    for (let s = 0; s < 3; s++) {
      const t = s / 3, t2 = t * t, t3 = t2 * t;
      const f = (k) => 0.5 * (2 * x[2 * p1 + k] + (-x[2 * p0 + k] + x[2 * p2 + k]) * t + (2 * x[2 * p0 + k] - 5 * x[2 * p1 + k] + 4 * x[2 * p2 + k] - x[2 * p3 + k]) * t2
        + (-x[2 * p0 + k] + 3 * x[2 * p1 + k] - 3 * x[2 * p2 + k] + x[2 * p3 + k]) * t3);
      out.push(f(0), f(1));
    }
  }
  const e = ids[ids.length - 1];
  out.push(x[2 * e], x[2 * e + 1]);
}

/** The spine's half-widths (lengths) for growth g. */
export function spineRadii(g = 1) { return restShape(g).rad; }

/**
 * What the copepod pass draws of a body: its centre (world), how far its drawing reaches from it (lengths), and its
 * POD_PTS points (lengths, from the centre, world axes): the spine (each node, then its half-width), the antennae and
 * legs as smooth curves through their nodes, the fork (base, tip, end a side), and the eyes (black, on the head's
 * outline at its widest).
 */
export function podDrawPoints(b, q) {
  const x = b.x, L = q.len, rad = spineRadii(q.grow ?? 1);
  let cx = 0, cy = 0;
  for (let i = 0; i < SPINE; i++) { cx += x[2 * i]; cy += x[2 * i + 1]; }
  cx /= SPINE; cy /= SPINE;
  const w = [];
  for (let i = 0; i < SPINE; i++) w.push(x[2 * i], x[2 * i + 1], NaN, NaN);
  const ant = [], legs = [];
  for (let s = 0; s < 2; s++) smooth(x, [0, ...Array.from({ length: ANT }, (_, j) => I_ANT + s * ANT + j)].slice(1), ant);
  for (let k = 0; k < LEGS; k++) for (let s = 0; s < 2; s++) smooth(x, Array.from({ length: LEG }, (_, j) => I_LEG + (2 * k + s) * LEG + j), legs);
  const fork = [];
  for (let s = 0; s < 2; s++) { const i = I_FORK + s * FORK; fork.push(x[2 * (SPINE - 1)], x[2 * (SPINE - 1) + 1], x[2 * i], x[2 * i + 1], x[2 * i + 2], x[2 * i + 3]); }
  // the eyes: either side of the head node, across the head's axis, set on its outline
  const dx = x[0] - x[2], dy = x[1] - x[3], dl = Math.hypot(dx, dy) || 1, nx = -dy / dl, ny = dx / dl;
  const er = BODY.eyeR * (1.25 + (1 - 1.25) * (q.grow ?? 1)), off = (rad[0] - 0.55 * er) * L;
  const eyes = [x[0] + nx * off, x[1] + ny * off, x[0] - nx * off, x[1] - ny * off];
  const out = new Float32Array(2 * POD_PTS);
  let reach = 0;
  const put = (k, wx, wy) => {
    const u = (wx - cx) / L, v = (wy - cy) / L;
    out[2 * k] = u; out[2 * k + 1] = v;
    reach = Math.max(reach, Math.hypot(u, v));
  };
  for (let i = 0; i < SPINE; i++) { put(P_SPINE + 2 * i, w[4 * i], w[4 * i + 1]); out[2 * (P_SPINE + 2 * i + 1)] = rad[i]; }
  for (let k = 0; k < 2 * ANT_S; k++) put(P_ANT + k, ant[2 * k], ant[2 * k + 1]);
  for (let k = 0; k < 2 * LEGS * LEG_S; k++) put(P_LEG + k, legs[2 * k], legs[2 * k + 1]);
  for (let k = 0; k < 6; k++) put(P_FORK + k, fork[2 * k], fork[2 * k + 1]);
  put(P_EYE, eyes[0], eyes[1]); put(P_EYE + 1, eyes[2], eyes[3]);
  // (plus the body's half-width, up to 0.24 on a young one, and the bristles beyond the last points)
  return { cx, cy, reach: reach + 0.3, pts: out, eyeR: er };
}

/** The distance (world units) from (px, py) to the body's outline (negative inside), for picking. */
export function bodyDistance(b, q, px, py) {
  const x = b.x, rad = spineRadii(q.grow ?? 1), L = q.len;
  let best = Infinity;
  for (let i = 0; i + 1 < SPINE; i++) {
    const ax = x[2 * i], ay = x[2 * i + 1], bx = x[2 * i + 2], by = x[2 * i + 3];
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey || 1e-12;
    const t = Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / l2));
    const d = Math.hypot(px - ax - ex * t, py - ay - ey * t) - (rad[i] + (rad[i + 1] - rad[i]) * t) * L;
    best = Math.min(best, d);
  }
  return best;
}
