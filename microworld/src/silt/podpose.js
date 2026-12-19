// SILT's copepod body (docs/ORGANISMS.md, section 4, Copepod) as a kinematic drawing: no springs, no integration and no
// constraints. Its place and heading come straight from its steering (copepod.js); the body is laid out along the
// heading every frame, so it can never fold, flip or tangle. The shapes and proportions are the reference's
// (docs/lookdev/organisms/draft15_copepod.py, copepod(); its lights, draft17_copepod_biolum.py, lights()).
//
// - Prosome, eyes and antennae: rigid in the body's frame (u along it toward the head, v across it, in lengths), placed
//   by its position and heading.
// - Tail: a follow-the-leader chain. The copepod keeps the path its tail's root actually swam (its trail); each tail
//   segment points from its joint toward the place on that path its own length further back, so the tail curves
//   through turns and straightens on straight runs, each joint bending at most TAIL_BEND.
// - Antennae: the reference's sweep, 0 spread at rest to 1 swept back mid hop, driven by its speed against its hop's
//   peak speed and eased (SWEEP_IN in, SWEEP_OUT out), with a slow, small sway on the sweep and on each antenna's angle,
//   out of phase between the two.
// - Tail fan: opens a little wider during a hop's thrust and closes as it coasts (eased likewise).
//
// Units: the body frame in lengths (L, its length); world positions in world units. Its place (q.x, q.y) is its head,
// U_HEAD along its body; its mouth is at the front of its prosome.

export const U_HEAD = 0.45;          // where along its body its place (q.x, q.y) is
export const U_FRONT = 0.545;        // the front of its prosome (its mouth)
export const U_TAIL = -0.03;         // the root of its tail (the back of its prosome)
export const SEGS = [0.07, 0.17, 0.26, 0.35, 0.44];   // where the shell's segments meet
// its tail's segments: each one's length and half-width (lengths)
export const TAIL = [[0.07, 0.048], [0.06, 0.040], [0.055, 0.034], [0.05, 0.029], [0.045, 0.025]];
export const TAIL_BEND = 20 * Math.PI / 180;           // the most a tail joint bends
export const SWEEP_IN = 0.1, SWEEP_OUT = 0.3;            // s: the antennae's sweep eased in and out
export const FAN_IN = 0.05, FAN_OUT = 0.25;              // s: the tail fan's opening eased in and out
export const SWAY = { rate: 0.55, sweep: 0.05, angle: 0.035 };  // its sway at rest: Hz, on its sweep, on each antenna's angle (rad)

// the prosome's half-width at u (lengths): an oval, fullest a little ahead of the middle (the reference's halfw)
export function halfw(u) {
  const t = Math.min(1, Math.max(0, (u + 0.02) / 0.56));
  return 0.112 * Math.sqrt(Math.max(0, 4 * t * (1 - t) * (0.55 + 0.45 * t) / 0.62)) * Math.max(0, 1.12 - 0.12 * t);
}
// its genes' scales of its drawing: its antennae's length (sense), its fans' width and bristles (thrust)
export const antScale = (g) => 0.75 + 0.5 * clamp01(g?.sense ?? 0.5);
export const fanScale = (g) => 0.7 + 0.7 * clamp01(g?.thrust ?? 0.5);
// a young one's proportions (growth 0 just laid, 1 adult): plumper, its tail shorter, its eyes larger
export const plumpOf = (grow) => 1.35 + (1 - 1.35) * grow;
export const tailOf = (grow) => 0.6 + 0.4 * grow;
export const eyeOf = (grow) => 1.25 + (1 - 1.25) * grow;
function clamp01(x) { return Math.min(1, Math.max(0, x)); }

// a body-frame place (u, v) in the world, for its place (x, y), heading h and length L (v positive to its right when
// it heads up the screen, as the reference draws it)
export function toWorld(x, y, h, L, u, v) {
  const fx = Math.cos(h), fy = Math.sin(h);
  return [x + ((u - U_HEAD) * fx - v * fy) * L, y + ((u - U_HEAD) * fy + v * fx) * L];
}
// ... and its tail's root
const rootOf = (q) => toWorld(q.x, q.y, q.heading, q.len, U_TAIL, 0);

/** A new pose for q: its tail laid out straight behind it, its antennae spread, its fan closed. */
export function createPose(q) {
  const [rx, ry] = rootOf(q);
  const back = 0.6 * q.len, fx = Math.cos(q.heading), fy = Math.sin(q.heading);
  return { trail: [[rx, ry], [rx - fx * back, ry - fy * back]], sweep: 0, fan: 0, peak: 0, t: 0,
    phase: (q.seed >>> 0) % 1000 / 1000 * 2 * Math.PI };
}

/**
 * One step of dt seconds: the path its tail's root swam, and its antennae's sweep and its fan eased toward its speed
 * against its hop's peak (q.burst, its burst speed now; q.burstPeak, at the hop's start).
 */
export function stepPose(p, q, dt) {
  const L = q.len;
  // the path: its tail's root added where it moved, the path kept a little longer than its tail
  const [rx, ry] = rootOf(q), last = p.trail[0], jump = Math.hypot(rx - last[0], ry - last[1]);
  // (moved far at once, across the world's edge or placed elsewhere: its tail laid out straight behind it again)
  if (jump > 2 * L) { const fx = Math.cos(q.heading), fy = Math.sin(q.heading); p.trail = [[rx, ry], [rx - fx * 0.6 * L, ry - fy * 0.6 * L]]; }
  else if (jump > 0.005 * L) p.trail.unshift([rx, ry]);
  else p.trail[0] = [rx, ry];
  let s = 0;
  for (let i = 1; i < p.trail.length; i++) {
    s += Math.hypot(p.trail[i][0] - p.trail[i - 1][0], p.trail[i][1] - p.trail[i - 1][1]);
    if (s > 0.6 * L) { p.trail.length = i + 1; break; }
  }
  if (!(dt > 0)) return;
  p.t += dt;
  // the sweep and the fan, eased toward its burst's share of its hop's peak speed
  const pk = q.burstPeak || 0, share = pk > 0 ? Math.min(1, Math.max(0, (q.burst || 0) / pk)) : 0;
  const ease = (v, to, tin, tout) => v + (to - v) * (1 - Math.exp(-dt / (to > v ? tin : tout)));
  p.sweep = ease(p.sweep, share, SWEEP_IN, SWEEP_OUT);
  // (the fan opens while the thrust is strong, its first half, and closes as it coasts)
  p.fan = ease(p.fan, Math.min(1, Math.max(0, 2 * share - 1)), FAN_IN, FAN_OUT);
}

/** Moved whole (a copepod placed somewhere else): its path by (dx, dy). */
export function shiftPose(p, dx, dy) { for (const t of p.trail) { t[0] += dx; t[1] += dy; } }

// the place on its path s (world units) behind its start, or its last point extended along its last step
function alongTrail(trail, s) {
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1], b = trail[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (s <= d || i === trail.length - 1) {
      const f = d > 0 ? s / d : 0;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    s -= d;
  }
  return trail[0];
}

/** Its tail's joints (world): its root, then each segment's end, each segment following its path. */
export function tailJoints(p, q) {
  const L = q.len, ts = tailOf(q.grow ?? 1);
  const out = [rootOf(q)];
  // the direction behind its body (its first joint's reference)
  let dx = -Math.cos(q.heading), dy = -Math.sin(q.heading);
  let s = 0;
  for (const [ln] of TAIL) {
    const l = ln * ts * L;
    s += l;
    const j = out[out.length - 1], t = alongTrail(p.trail, s);
    let ex = t[0] - j[0], ey = t[1] - j[1];
    const el = Math.hypot(ex, ey);
    if (el > 1e-9) { ex /= el; ey /= el; } else { ex = dx; ey = dy; }
    // at most TAIL_BEND from the segment before
    const a = Math.atan2(dx * ey - dy * ex, dx * ex + dy * ey), c = Math.max(-TAIL_BEND, Math.min(TAIL_BEND, a));
    const cs = Math.cos(c), sn = Math.sin(c);
    const nx = dx * cs - dy * sn, ny = dx * sn + dy * cs;
    out.push([j[0] + nx * l, j[1] + ny * l]);
    dx = nx; dy = ny;
  }
  return out;
}

/**
 * Its antennae's quadratic curves in its body's frame (lengths): [p0, p1, p2] a side (right, side -1, then left, +1;
 * each [u, v]), the reference's spread pose blended toward its swept pose by its sweep, swaying slowly, its length by
 * its sense gene. The reference holds them a little unevenly (one lifted 0.10, the other 0.02).
 */
export function antennae(p, q) {
  const sw = p ? p.sweep : 0, t = p ? p.t : 0, ph = p ? p.phase : 0, as = antScale(q.genes);
  const out = [];
  for (const side of [-1, 1]) {
    const lift = side > 0 ? 0.10 : 0.02;
    const sway = Math.sin(2 * Math.PI * SWAY.rate * t + ph + (side > 0 ? Math.PI : 0));
    const s = Math.min(1, Math.max(0, sw + SWAY.sweep * (0.5 + 0.5 * sway) * (1 - sw)));
    const p0 = [0.53, side * 0.05];
    const sp1 = [0.80 + lift * 0.5, side * 0.42], sp2 = [0.74 + lift, side * 1.02];
    // the swept pose (draft3.py's, from its root): its tip back along its body, its middle close in
    const wp1 = [p0[0] + 0.05, p0[1] + side * 0.28], wp2 = [p0[0] - 0.85, p0[1] + side * 0.25];
    let p1 = [sp1[0] + (wp1[0] - sp1[0]) * s, sp1[1] + (wp1[1] - sp1[1]) * s];
    let p2 = [sp2[0] + (wp2[0] - sp2[0]) * s, sp2[1] + (wp2[1] - sp2[1]) * s];
    // its sway: turned a little about its root; its length from its root by its sense gene
    const a = SWAY.angle * sway * side, ca = Math.cos(a), sa = Math.sin(a);
    const rot = (pt) => { const du = (pt[0] - p0[0]) * as, dv = (pt[1] - p0[1]) * as; return [p0[0] + du * ca - dv * sa, p0[1] + du * sa + dv * ca]; };
    p1 = rot(p1); p2 = rot(p2);
    out.push(p0, p1, p2);
  }
  return out;
}

// ---- what the copepod pass draws (siltPodWGSL): its points, in lengths from its centre (the world's axes), and its
// antennae's curves in its body's frame
export const P_ORIGIN = 0;          // its body frame's origin (u = 0)
export const P_TAIL = 1;            // its tail's joints (TAIL.length + 1)
export const P_ANTC = P_TAIL + TAIL.length + 1;   // its antennae's curves (six, body frame)
export const POD_PTS = P_ANTC + 6;

/**
 * What the copepod pass draws of q now: its centre (world), how far its drawing reaches (lengths), its heading's unit
 * vector and its points (POD_PTS, see above).
 */
export function podDrawPoints(p, q) {
  const L = q.len, [cx, cy] = toWorld(q.x, q.y, q.heading, L, 0.2, 0);
  const pts = new Float32Array(2 * POD_PTS);
  let reach = 0;
  const put = (k, wx, wy) => {
    const u = (wx - cx) / L, v = (wy - cy) / L;
    pts[2 * k] = u; pts[2 * k + 1] = v;
    reach = Math.max(reach, Math.hypot(u, v));
  };
  const o = toWorld(q.x, q.y, q.heading, L, 0, 0);
  put(P_ORIGIN, o[0], o[1]);
  tailJoints(p, q).forEach((j, k) => put(P_TAIL + k, j[0], j[1]));
  const ac = antennae(p, q);
  ac.forEach((c, k) => { pts[2 * (P_ANTC + k)] = c[0]; pts[2 * (P_ANTC + k) + 1] = c[1]; });
  // (its antennae's reach: their control points bound their curves)
  for (const c of ac) { const w = toWorld(q.x, q.y, q.heading, L, c[0], c[1]); reach = Math.max(reach, Math.hypot((w[0] - cx) / L, (w[1] - cy) / L)); }
  // (plus its fan, its antennae's tip setae and spines, and its spots' halos beyond its points)
  return { cx, cy, reach: reach + 0.2 * fanScale(q.genes) + 0.12, pts, fx: Math.cos(q.heading), fy: Math.sin(q.heading) };
}

/** Where its tail ends (world). */
export function tailEnd(p, q) { const j = tailJoints(p, q); return j[j.length - 1]; }

/** The distance (world units) from (px, py) to its body (negative inside), for picking: its prosome and its tail. */
export function bodyDistance(p, q, px, py) {
  const L = q.len, fx = Math.cos(q.heading), fy = Math.sin(q.heading);
  const dx = (px - q.x) / L, dy = (py - q.y) / L;
  const u = dx * fx + dy * fy + U_HEAD, v = -dx * fy + dy * fx;
  const uc = Math.min(U_FRONT - 0.03, Math.max(0.0, u));
  let best = (Math.hypot(u - uc, v) - halfw(uc) * plumpOf(q.grow ?? 1)) * L;
  const j = tailJoints(p, q);
  for (let k = 0; k + 1 < j.length; k++) {
    const ax = j[k][0], ay = j[k][1], ex = j[k + 1][0] - ax, ey = j[k + 1][1] - ay, l2 = ex * ex + ey * ey || 1e-12;
    const t = Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / l2));
    best = Math.min(best, Math.hypot(px - ax - ex * t, py - ay - ey * t) - TAIL[k][1] * L);
  }
  return best;
}
