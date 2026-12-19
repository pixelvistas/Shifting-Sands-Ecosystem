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
// Neighbouring nodes are joined by distance constraints that hold their length (stiff springs), and each joint has an
// angular spring that pulls it back toward its rest angle (nearly stiff in the prosome, supple in the tail, soft in the
// limbs), corrected on both sides of the joint where both are free, with the joint's centroid kept where it was so the
// correction adds no momentum. The nodes are integrated by Verlet with anisotropic water drag (the velocity across the
// body's axis damped ten times as strongly as along it, as resistive force theory has it for slender swimmers), in
// substeps, the constraints relaxed a few times each substep, and then every joint held to its hard range exactly, from
// the head outward, by turning everything beyond it rigidly (its lengths and its further joints unchanged), with each
// antenna kept on its own side of the body's axis.
//
// Only the head is steered: the head's rigid segment (the head node and the first body node) is placed by the steering's
// position and heading (copepod.js), and everything else follows through the springs, so the body's axis follows the
// heading, the tail trails and swings, and the antennae lag, flex and settle.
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
// a side), eyes; then the tail's rings (RINGS centres and one point holding their radius), the luminous spots (SPOTS:
// a pair at each segment of the prosome), the oil drops (DROPS places; how many are drawn is its store gene's) and the
// pigment star's centre
export const RINGS = 5, SPOTS = 8, DROPS = 6;
export const P_SPINE = 0, P_ANT = 2 * SPINE, P_LEG = P_ANT + 2 * ANT_S, P_FORK = P_LEG + 2 * LEGS * LEG_S, P_EYE = P_FORK + 6;
export const P_RING = P_EYE + 2, P_SPOT = P_RING + RINGS + 1, P_DROP = P_SPOT + SPOTS, P_STAR = P_DROP + DROPS;
export const POD_PTS = P_STAR + 1;

export const BODY = {
  // the spine's places along the body, and the tail's half-widths (lengths; the prosome's follow its egg shape)
  // (the reference's proportions: the prosome a long ellipse 0.6 of the length, the tail a column of five rings 0.27,
  // the fork's fans the rest)
  spineU: [0.36, 0.24, 0.12, 0.0, -0.08, -0.19, -0.26, -0.33, -0.41],
  tailR: [0.045, 0.043, 0.041, 0.039],
  ringR: 0.045,          // a tail ring's radius
  forkLen: 0.13,         // the fork's bristles (lengths), at a thrust gene of 0.5 (times 0.7 to 1.4 by it)
  legU: [0.08, 0.15, 0.22, 0.29],
  legAt: [2, 2, 1, 1],   // the spine node each pair of legs hangs from
  legLen: 0.045,         // each leg link
  legBack: 0.8,          // rad: a leg's rest sweep back from straight out
  legStroke: 0.9,        // rad: ... more in a hop's stroke
  tailFlex: 0.28,        // rad a tail joint flexes in a stroke
  antFold: 0.45,         // how far a stroke folds the antennae back (0 to 1; the drag folds them more)
  eyeR: 0.026,           // an eye's radius (lengths; a young one's 1.25 times)
  // integration
  dragAlong: 4,          // /s: water drag on a node's velocity along the body's axis there
  dragAcross: 40,        // /s: ... and across it, ten times stronger (resistive force theory)
  sub: 1 / 240,          // s: the longest substep
  iters: 6,              // constraint relaxations a substep
  // the angular springs' stiffness (per relaxation, at 60 substeps of a second: stepBody scales it): the prosome nearly
  // rigid, the tail supple, the antennae and legs soft
  kPro: 0.9, kTail: 0.25, kAntBase: 0.45, kAnt: 0.16, kLeg: 0.5, kFork: 0.35,
  // the joints' hard limits (rad): the prosome's bends, the tail's, an antenna's first joint (its own side of the
  // body's axis: between these angles from it), an antenna's later joints, a leg's root and joints, the fork's, about
  // their rest angles where marked
  limPro: 8 * Math.PI / 180,
  limTail: 25 * Math.PI / 180,
  antSide: [0.15, 2.4],
  limAnt: 35 * Math.PI / 180,     // about its rest angle
  limLegRoot: 10 * Math.PI / 180, // about its rest angle
  limLeg: 0.5,                    // about its rest angle (which the stroke sweeps)
  limFork: 30 * Math.PI / 180,    // about its rest angle
  // the stroke's rise and fall (s), and the idle contractions' size
  strokeRise: 0.04, strokeFall: 0.15, idle: 1,
};

const plumpOf = (g) => 1.35 + (1 - 1.35) * g;
const tailOf = (g) => 0.6 + 0.4 * g;
// the prosome's half-width at u (a long ellipse, as the reference has it: its front at 0.44, its back at -0.15)
function halfAt(u) {
  return 0.13 * Math.sqrt(Math.max(0, 1 - ((u - 0.15) / 0.27) ** 2));
}
// its genes' scales of its drawing (clamped: even the extremes keep the reference's body plan): its antennae's length
// (sense) and its fork's fans (thrust)
export const antScale = (genes) => 0.75 + 0.5 * Math.min(1, Math.max(0, genes?.sense ?? 0.5));
export const fanScale = (genes) => 0.7 + 0.7 * Math.min(1, Math.max(0, genes?.thrust ?? 0.5));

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
// the head's rigid segment: the head node and the first body node, both placed by the steering
const PINNED = 2;
// the links (node pairs) and joints: { a, b, c, k (stiffness), sp (the spine node, for its muscles' bend; -1),
// lim: how its angle is limited (abs: [lo, hi] in itself; rel: ± about its rest angle), base (its a and b are the
// body's: only its outer node turns) }
const LINKS = [], JOINTS = [];
CHAINS.forEach((c, ci) => {
  const n = c.nodes, from = c.kind === 'spine' ? 0 : 1;
  for (let j = from; j + 1 < n.length; j++) if (!(n[j] < PINNED && n[j + 1] < PINNED)) LINKS.push([n[j], n[j + 1]]);
  // (an antenna's side: the first two chains after the spine are the antennae, right then left: sd -1, +1)
  const sd = c.kind === 'ant' ? (ci === 1 ? -1 : 1) : 0;
  for (let j = 1; j + 1 < n.length; j++) {
    const jt = { a: n[j - 1], b: n[j], c: n[j + 1], sp: -1, base: c.kind !== 'spine' && j === 1 };
    // (both sides turn when the inner node is free and the chain's own: on the spine behind the head's segment, on a limb
    // from its second joint past its root)
    jt.two = c.kind === 'spine' ? n[j - 1] >= PINNED : n[j - 1] >= SPINE;
    if (c.kind === 'spine') {
      const tail = n[j] >= 5;
      Object.assign(jt, { k: tail ? BODY.kTail : BODY.kPro, sp: n[j], abs: tail ? BODY.limTail : BODY.limPro });
    } else if (c.kind === 'ant') {
      if (j === 1) Object.assign(jt, { k: BODY.kAntBase, side: sd });
      else Object.assign(jt, { k: BODY.kAnt, rel: BODY.limAnt });
    } else if (c.kind === 'leg') Object.assign(jt, { k: BODY.kLeg, rel: j === 1 ? BODY.limLegRoot : BODY.limLeg });
    else Object.assign(jt, { k: BODY.kFork, rel: BODY.limFork });
    JOINTS.push(jt);
  }
});

/**
 * The rest shape (lengths, the body's own frame, the head at the origin): node positions [u, v] interleaved, and the
 * spine's half-widths. g its growth; m its muscles { leg (extra sweep back, rad, a side's legs by pair: [k]), fold (0 to 1),
 * bend (the spine's extra bend by node, rad) }.
 */
export function restShape(g = 1, m = null, genes = null) {
  const plump = plumpOf(g), ts = tailOf(g);
  const pos = new Float64Array(2 * NODES), rad = new Float64Array(SPINE);
  const h = BODY.spineU[0];
  // the spine: the prosome's nodes where they are, the tail's spaced by its shorter length on a young one
  for (let i = 0; i < SPINE; i++) {
    const u = i < 5 ? BODY.spineU[i] : BODY.spineU[4] + (BODY.spineU[i] - BODY.spineU[4]) * ts;
    pos[2 * i] = u - h; pos[2 * i + 1] = 0;
    rad[i] = i < 5 ? Math.max(0.06, halfAt(BODY.spineU[i])) * plump : BODY.tailR[i - 5] * (1.2 + (1 - 1.2) * g);
  }
  // the antennae: from the head's front corners out to the sides in a gentle arc, their tips a little ahead of their
  // roots (the reference's), spread at rest and folded toward the swept pose by the stroke; their length by its sense
  // gene
  const fold = m ? Math.min(1, m.fold) : 0, as = antScale(genes);
  for (let s = 0; s < 2; s++) {
    const sd = s ? 1 : -1;
    const p0 = [0.41, sd * 0.075 * plump];
    const p2 = [0.74 + (-0.45 - 0.74) * fold, sd * (1.05 + (0.32 - 1.05) * fold)];
    const p1 = [0.70 + (0.46 - 0.70) * fold, sd * (0.42 + (0.28 - 0.42) * fold)];
    for (let j = 0; j < ANT; j++) {
      const t = j / (ANT - 1), a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
      const i = I_ANT + s * ANT + j;
      const u = a * p0[0] + b * p1[0] + c * p2[0], v = a * p0[1] + b * p1[1] + c * p2[1];
      pos[2 * i] = p0[0] + (u - p0[0]) * as - h;
      pos[2 * i + 1] = p0[1] + (v - p0[1]) * as;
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
  // the fork: from the last tail segment, a short stub a side, then its fan of bristles, the two fans diverging
  // (their bristles' length by its thrust gene; a young one's shorter)
  const fl = BODY.forkLen * fanScale(genes) * ts;
  for (let s = 0; s < 2; s++) {
    const sd = s ? 1 : -1, i = I_FORK + s * FORK, e = pos[2 * (SPINE - 1)];
    pos[2 * i] = e - 0.03 * ts; pos[2 * i + 1] = sd * 0.014;
    pos[2 * (i + 1)] = pos[2 * i] - fl * Math.cos(0.26); pos[2 * (i + 1) + 1] = pos[2 * i + 1] + sd * fl * Math.sin(0.26);
  }
  return { pos, rad };
}

const angle = (ax, ay, bx, by) => Math.atan2(ax * by - ay * bx, ax * bx + ay * by);

/** A new body for q (its head at q.x, q.y, facing q.heading, q.len long, growth q.grow): its nodes at rest. */
export function createBody(q) {
  const { pos } = restShape(q.grow ?? 1, null, q.genes);
  const x = new Float64Array(2 * NODES), c = Math.cos(q.heading), s = Math.sin(q.heading);
  for (let i = 0; i < NODES; i++) {
    const u = pos[2 * i] * q.len, v = pos[2 * i + 1] * q.len;
    x[2 * i] = q.x + c * u - s * v; x[2 * i + 1] = q.y + s * u + c * v;
  }
  return { x, px: Float64Array.from(x), t: 0, stroke: 0, strokeT: 1e9, flex: 1, seed: Math.random() * 100, hd: q.heading };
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

// turn node i about node o by r (radians)
function turn(x, i, o, r) {
  const c = Math.cos(r), s = Math.sin(r), dx = x[2 * i] - x[2 * o], dy = x[2 * i + 1] - x[2 * o + 1];
  x[2 * i] = x[2 * o] + dx * c - dy * s; x[2 * i + 1] = x[2 * o + 1] + dx * s + dy * c;
}
// each joint's subtree: the nodes beyond it (its outer node and everything that hangs from that side), which the
// limits pass turns rigidly about the joint. On the spine, the spine behind it with the legs and fork hanging there;
// on a limb, the rest of its chain
const SUBTREE = JOINTS.map((jt) => {
  if (jt.abs != null) {
    const out = [];
    for (let i = jt.c; i < SPINE; i++) out.push(i);
    for (const c of CHAINS) if ((c.kind === 'leg' || c.kind === 'fork') && c.nodes[1] >= jt.c) out.push(...c.nodes.slice(2));
    return Int32Array.from(out);
  }
  const ch = CHAINS.find((c) => c.kind !== 'spine' && c.nodes.indexOf(jt.c) >= 2);
  return Int32Array.from(ch.nodes.slice(ch.nodes.indexOf(jt.c)));
});

// an antenna joint's side (-1 right, +1 left; 0 elsewhere)
const ANT_SIDE = Int8Array.from(JOINTS.map((jt) => {
  const ch = CHAINS.findIndex((c) => c.kind === 'ant' && c.nodes.indexOf(jt.c) >= 2);
  return ch < 0 ? 0 : ch === 1 ? -1 : 1;
}));
// how far from the axis an antenna's nodes are kept, in head segments
const SIDE_GAP = 0.08;
// the joint angle nearest want that keeps jt's outer node on side sd of the body's axis (the line through the head
// node, along the head's segment), given its angle th now; want itself if no turn can (its own node is across)
function sideArc(x, jt, sd, want, th, t = jt.c) {
  const fx = x[0] - x[2], fy = x[1] - x[3], fl = Math.hypot(fx, fy) || 1, ux = fx / fl, uy = fy / fl;
  const vb = ux * (x[2 * jt.b + 1] - x[1]) - uy * (x[2 * jt.b] - x[0]);
  const dx = x[2 * t] - x[2 * jt.b], dy = x[2 * t + 1] - x[2 * jt.b + 1], r = Math.hypot(dx, dy) || 1e-9;
  // the node's direction from the joint, in the head's frame, at the wanted angle
  const phi = Math.atan2(ux * dy - uy * dx, ux * dx + uy * dy) + (want - th);
  const s0 = (SIDE_GAP * fl - sd * vb) / r;   // sd * sin(phi) must be at least this
  if (s0 > 1) return want;
  if (sd * Math.sin(phi) >= s0) return want;
  const a = Math.asin(Math.max(-1, s0));
  const ends = sd > 0 ? [a, Math.PI - a] : [-Math.PI + a, -a];
  let best = want, bd = Infinity;
  for (const e of ends) {
    const d = Math.atan2(Math.sin(e - phi), Math.cos(e - phi));
    if (Math.abs(d) < bd) { bd = Math.abs(d); best = want + d; }
  }
  return best;
}

// the joint whose outer node is i (-1 for the head's nodes)
const JOINT_OF = new Int32Array(NODES).fill(-1);
JOINTS.forEach((jt, k) => { JOINT_OF[jt.c] = k; });
// an antenna's nodes back on its own side of the body's axis where its own joint could not put them within its range:
// the joints nearer the head take up the rest of the turn, each within its range, nearest first
function antennaSides(x, lo, hi) {
  for (let s = 0; s < 2; s++) for (let pass = 0; pass < 2; pass++) for (let m = 0; m < ANT; m++) {
    const t = I_ANT + s * ANT + m, sd = s ? 1 : -1;
    for (let k = JOINT_OF[t], c = t; k >= 0 && c >= I_ANT + s * ANT; c = JOINTS[k].b, k = JOINT_OF[c]) {
      const jt = JOINTS[k];
      const th = angle(x[2 * jt.b] - x[2 * jt.a], x[2 * jt.b + 1] - x[2 * jt.a + 1], x[2 * jt.c] - x[2 * jt.b], x[2 * jt.c + 1] - x[2 * jt.b + 1]);
      const free = sideArc(x, jt, sd, th, th, t);
      if (free === th) break;    // on its side
      const want = Math.min(hi[k], Math.max(lo[k], free));
      if (want !== th) for (const i of SUBTREE[k]) turn(x, i, jt.b, want - th);
      if (want === free) break;
    }
  }
}

// the body's axis at node i (a unit vector toward the head): along the spine, from its neighbours; on a limb, along
// the link to the node it hangs from
const AXIS_FROM = new Int32Array(NODES).fill(-1);
for (const c of CHAINS) if (c.kind !== 'spine') for (let j = 2; j < c.nodes.length; j++) AXIS_FROM[c.nodes[j]] = c.nodes[j - 1];

/**
 * One step of dt seconds: the head's rigid segment (the head node and the first body node) placed by the steering, its
 * head node moved from where it was to (hx, hy) and turned from its last heading to heading; the rest by Verlet with
 * anisotropic water drag, held by the springs and then by each joint's hard limits. q: its len and grow.
 */
export function stepBody(b, q, hx, hy, dt, heading = q.heading) {
  if (!(dt > 0)) return;
  const n = Math.max(1, Math.min(8, Math.ceil(dt / BODY.sub))), h = dt / n;
  const m = muscles(b);
  const { pos } = restShape(q.grow ?? 1, m, q.genes);
  const L = q.len;
  // the rest lengths and angles of this step's rest shape (the spine's bent by its muscles)
  const rest = LINKS.map(([i, j]) => Math.hypot(pos[2 * j] - pos[2 * i], pos[2 * j + 1] - pos[2 * i + 1]) * L);
  const restA = JOINTS.map((jt) => angle(pos[2 * jt.b] - pos[2 * jt.a], pos[2 * jt.b + 1] - pos[2 * jt.a + 1], pos[2 * jt.c] - pos[2 * jt.b], pos[2 * jt.c + 1] - pos[2 * jt.b + 1])
    + (jt.sp >= 0 ? m.bend[jt.sp] : 0));
  // each joint's hard range [lo, hi]
  const lo = new Float64Array(JOINTS.length), hi = new Float64Array(JOINTS.length);
  JOINTS.forEach((jt, k) => {
    if (jt.abs != null) { lo[k] = -jt.abs; hi[k] = jt.abs; }
    else if (jt.side) { lo[k] = jt.side > 0 ? BODY.antSide[0] : -BODY.antSide[1]; hi[k] = jt.side > 0 ? BODY.antSide[1] : -BODY.antSide[0]; }
    else { lo[k] = restA[k] - jt.rel; hi[k] = restA[k] + jt.rel; }
  });
  // each joint's stiffness for this many relaxations a substep (so the same at any substep and count)
  const kOf = JOINTS.map((jt) => 1 - Math.pow(1 - Math.min(0.99, jt.k * 60 * h), 1 / BODY.iters));
  const x = b.x, px = b.px;
  const along = Math.exp(-BODY.dragAlong * h), across = Math.exp(-BODY.dragAcross * h);
  const h0x = x[0], h0y = x[1], hd0 = b.hd ?? heading, dh = angle(Math.cos(hd0), Math.sin(hd0), Math.cos(heading), Math.sin(heading));
  const neck = rest.length ? Math.hypot(pos[2], pos[3]) * L : 0;
  const ax = new Float64Array(2 * NODES);
  // one joint's angle moved by d: its outer node turned about it, and its inner node turned the other way, half each,
  // where the inner node is free and of the same chain (a limb never turns the spine, nor the steered head). A
  // two-sided correction then shifts its three nodes back so their centroid stays where it was: the correction is
  // internal and adds no momentum (without this, each relaxation's net shift became velocity in the next Verlet step
  // and grew without bound)
  const bend = (jt, d) => {
    const wa = jt.two ? 0.5 : 0, wc = 1 - wa;
    if (!wa) { turn(x, jt.c, jt.b, d); return; }
    const ax0 = x[2 * jt.a], ay0 = x[2 * jt.a + 1], cx0 = x[2 * jt.c], cy0 = x[2 * jt.c + 1];
    turn(x, jt.c, jt.b, d * wc);
    turn(x, jt.a, jt.b, -d * wa);
    const sx = (x[2 * jt.a] - ax0 + x[2 * jt.c] - cx0) / 3, sy = (x[2 * jt.a + 1] - ay0 + x[2 * jt.c + 1] - cy0) / 3;
    x[2 * jt.a] -= sx; x[2 * jt.a + 1] -= sy; x[2 * jt.b] -= sx; x[2 * jt.b + 1] -= sy; x[2 * jt.c] -= sx; x[2 * jt.c + 1] -= sy;
  };
  for (let s = 1; s <= n; s++) {
    // the body's axis at each node, before it moves
    for (let i = 0; i < NODES; i++) {
      let dx, dy;
      if (i < SPINE) { const f = Math.max(0, i - 1), t = Math.min(SPINE - 1, i + 1); dx = x[2 * f] - x[2 * t]; dy = x[2 * f + 1] - x[2 * t + 1]; }
      else { const f = AXIS_FROM[i] >= 0 ? AXIS_FROM[i] : i; dx = x[2 * f] - x[2 * i]; dy = x[2 * f + 1] - x[2 * i + 1]; }
      const l = Math.hypot(dx, dy) || 1;
      ax[2 * i] = dx / l; ax[2 * i + 1] = dy / l;
    }
    // Verlet with anisotropic drag: the velocity across the axis damped ten times as strongly as along it
    for (let i = PINNED; i < NODES; i++) {
      const vx = x[2 * i] - px[2 * i], vy = x[2 * i + 1] - px[2 * i + 1];
      const tx = ax[2 * i], ty = ax[2 * i + 1], va = vx * tx + vy * ty;
      const nx = (vx - va * tx) * across + va * tx * along, ny = (vy - va * ty) * across + va * ty * along;
      px[2 * i] = x[2 * i]; px[2 * i + 1] = x[2 * i + 1];
      x[2 * i] += nx; x[2 * i + 1] += ny;
    }
    // the head's rigid segment, placed by the steering: the head node where it is steered, the first body node behind
    // it along its heading
    const f = s / n, hd = hd0 + dh * f, cx = Math.cos(hd), cy = Math.sin(hd);
    for (let i = 0; i < PINNED; i++) { px[2 * i] = x[2 * i]; px[2 * i + 1] = x[2 * i + 1]; }
    x[0] = h0x + (hx - h0x) * f; x[1] = h0y + (hy - h0y) * f;
    x[2] = x[0] - cx * neck; x[3] = x[1] - cy * neck;
    for (let it = 0; it < BODY.iters; it++) {
      // the springs that hold their length (the head's segment does not move: it is steered)
      for (let l = 0; l < LINKS.length; l++) {
        const [i, j] = LINKS[l];
        const dx = x[2 * j] - x[2 * i], dy = x[2 * j + 1] - x[2 * i + 1], d = Math.hypot(dx, dy) || 1e-9;
        const e = (d - rest[l]) / d, wi = i < PINNED ? 0 : 1, wj = j < PINNED ? 0 : 1, w = wi + wj;
        if (!w) continue;
        x[2 * i] += (wi / w) * e * dx; x[2 * i + 1] += (wi / w) * e * dy;
        x[2 * j] -= (wj / w) * e * dx; x[2 * j + 1] -= (wj / w) * e * dy;
      }
      // the angular springs toward each joint's rest angle, then its hard limits; an error is clamped, never taken
      // the other way round
      for (let k = 0; k < JOINTS.length; k++) {
        const jt = JOINTS[k];
        const th = angle(x[2 * jt.b] - x[2 * jt.a], x[2 * jt.b + 1] - x[2 * jt.a + 1], x[2 * jt.c] - x[2 * jt.b], x[2 * jt.c + 1] - x[2 * jt.b + 1]);
        const want = Math.min(hi[k], Math.max(lo[k], th + (Math.min(hi[k], Math.max(lo[k], restA[k])) - th) * kOf[k]));
        if (want !== th) bend(jt, want - th);
      }
    }
    // the hard limits, exactly: from the head outward (the spine, then each limb from its root), a joint outside its
    // range is brought to the nearer end of it by turning its whole subtree rigidly about it, which keeps every length
    // and every joint further out as it was. An error is clamped, never taken the other way round
    for (let k = 0; k < JOINTS.length; k++) {
      const jt = JOINTS[k];
      const th = angle(x[2 * jt.b] - x[2 * jt.a], x[2 * jt.b + 1] - x[2 * jt.a + 1], x[2 * jt.c] - x[2 * jt.b], x[2 * jt.c + 1] - x[2 * jt.b + 1]);
      let want = Math.min(hi[k], Math.max(lo[k], th));
      // an antenna's joint also keeps its outer node on the antenna's own side of the body's axis (the head's segment,
      // extended back along the body): its angle limited to the arc that leaves that node there
      if (ANT_SIDE[k]) want = Math.min(hi[k], Math.max(lo[k], sideArc(x, jt, ANT_SIDE[k], want, th)));
      if (want !== th) for (const i of SUBTREE[k]) turn(x, i, jt.b, want - th);
    }
    antennaSides(x, lo, hi);
  }
  b.lo = lo; b.hi = hi;
  b.hd = heading;
  b.t += dt;
  if (b.strokeT < 1e8) { b.strokeT += dt; if (b.strokeT > BODY.strokeRise + 6 * BODY.strokeFall) b.strokeT = 1e9; }
}

/** The joints' bends now (radians) and whether each antenna is on its own side: for checks. */
export function bodyState(b) {
  const x = b.x;
  // each joint's angle th, its range at the last step [lo, hi], and its bend dev: the angle itself on the spine and at
  // an antenna's base, its turn from its rest angle (the middle of its range) elsewhere
  const bends = JOINTS.map((jt, k) => {
    const th = angle(x[2 * jt.b] - x[2 * jt.a], x[2 * jt.b + 1] - x[2 * jt.a + 1], x[2 * jt.c] - x[2 * jt.b], x[2 * jt.c + 1] - x[2 * jt.b + 1]);
    const lo = b.lo ? b.lo[k] : -Infinity, hi = b.hi ? b.hi[k] : Infinity;
    return { b: jt.b, kind: jt.abs != null ? (jt.b >= 5 ? 'tail' : 'pro') : jt.side ? 'antBase' : jt.rel === BODY.limAnt ? 'ant' : 'other',
      th, lo, hi, dev: jt.rel != null && b.lo ? th - (lo + hi) / 2 : th };
  });
  return { bends };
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
  // a place on its body: f along the spine (a node's index, fractional) and v across it (a share of its half-width
  // there, + to its left)
  const plump = 1.35 + (1 - 1.35) * (q.grow ?? 1);
  const along = (f, v) => {
    const i = Math.max(0, Math.min(SPINE - 2, Math.floor(f))), t = f - i;
    const ax = x[2 * i], ay = x[2 * i + 1], bx = x[2 * i + 2], by = x[2 * i + 3];
    const ex = ax - bx, ey = ay - by, el = Math.hypot(ex, ey) || 1;
    const r = (rad[i] + (rad[i + 1] - rad[i]) * t) * L;
    return [ax + (bx - ax) * t - (ey / el) * v * r, ay + (by - ay) * t + (ex / el) * v * r];
  };
  // the tail's rings: RINGS evenly along the tail, from just behind the prosome to its last node
  const tail = [[x[8], x[9]]];
  for (let i = 5; i < SPINE; i++) tail.push([x[2 * i], x[2 * i + 1]]);
  const segL = tail.slice(1).map((p, k) => Math.hypot(p[0] - tail[k][0], p[1] - tail[k][1]));
  const total = segL.reduce((a, b) => a + b, 0), rr = BODY.ringR * plump * L, s0 = Math.min(total * 0.5, (rad[4] * 0.7) * L + rr);
  for (let k = 0; k < RINGS; k++) {
    let d = s0 + ((total - s0) * k) / (RINGS - 1), j = 0;
    while (j < segL.length - 1 && d > segL[j]) { d -= segL[j]; j++; }
    const t = segL[j] > 0 ? Math.min(1, d / segL[j]) : 0;
    put(P_RING + k, tail[j][0] + (tail[j + 1][0] - tail[j][0]) * t, tail[j][1] + (tail[j + 1][1] - tail[j][1]) * t);
  }
  out[2 * (P_RING + RINGS)] = BODY.ringR * plump;
  // its luminous spots: a pair at the side of each segment of the prosome, on its outline
  for (let k = 0; k < SPOTS / 2; k++) for (let s = 0; s < 2; s++) { const p = along(1.15 + k * 0.9, (s ? 1 : -1) * 0.82); put(P_SPOT + 2 * k + s, p[0], p[1]); }
  // its oil drops' places, fixed for it (its seed): within the middle of its prosome
  let h = (q.seed >>> 0) || 1;
  const rnd = () => { h ^= h << 13; h >>>= 0; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h / 4294967296; };
  for (let k = 0; k < DROPS; k++) { const p = along(1.1 + 2.6 * rnd(), (2 * rnd() - 1) * 0.55); put(P_DROP + k, p[0], p[1]); }
  // the pigment star: behind its eyes, on its axis
  { const p = along(0.55, 0); put(P_STAR, p[0], p[1]); }
  // (plus the body's half-width, up to 0.24 on a young one, and the bristles beyond the last points)
  return { cx, cy, reach: reach + 0.3, pts: out, eyeR: er };
}

/** Where its tail ends (world): its last spine node. */
export function tailEnd(b) { return [b.x[2 * (SPINE - 1)], b.x[2 * (SPINE - 1) + 1]]; }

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
