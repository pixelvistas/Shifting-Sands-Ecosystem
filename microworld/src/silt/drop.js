// SILT: the water a hand scooped up, with the organisms in it, while the hand carries it (src/silthands.js, carried).
//
// - Mixed when scooped: each organism drawn up takes a random place inside the drop, not its place in the pool or a
//   pattern. A body of bonded cells (a twin, a colony) is one unit: its cells packed together about its centre, turning
//   as one.
// - Moving inside the drop: the units are carried by the drop's internal flow, two counter-rotating swirls whose axis
//   turns slowly, plus a little random drift of their own (an Ornstein-Uhlenbeck velocity). They never leave the drop
//   and never overlap: after each step, overlapping units are pushed apart and each is kept inside the drop's rim.
// - Spreading when set down: place() gives each cell, as it is set down, its offset from the contact and its velocity:
//   its unit's place in the drop spread outward (SPREAD), and an outward flow growing toward the drop's rim, as the
//   drop spreads over the surface. The drop's radius grows with the area of what it holds, so the spread scales with
//   how many there are. A body's cells keep their arrangement and share its velocity, so it lands whole.
//
// Pure but for the rng it is given (world units, seconds).

export const DROP = {
  fill: 0.45,      // the share of the drop's area its organisms take, at most (its radius follows from it)
  minShare: 0.3,   // the drop's radius at least, as a share of the hand's
  ease: 0.6,       // s: the drop's radius eases to a new size
  swirl: 0.2,      // the swirls' fastest speed, in drop radii a second
  core: 0.3,       // the swirls' cores, in drop radii (their centres half a radius from the drop's centre)
  turn: 0.08,      // rad/s: how fast the swirls' axis turns
  drift: 0.04,     // the random drift's spread, in drop radii a second
  driftTau: 1.5,   // s: its correlation time
  gap: 0.15,       // the gap kept between units, in cell radii
  spread: 1.6,     // set down, how far out the units' places spread (times their place in the drop)
  push: [0.6, 1.6], // world units a second: the outward flow set down, at the drop's centre and at its rim
};

/** A body's cells packed about its centre: n offsets (in cell spacings), nearest first, on a hexagonal lattice. */
const HEX = (() => {
  const out = [];
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) out.push([i + 0.5 * j, j * Math.sqrt(3) / 2]);
  return out.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
})();
function packed(n) {
  if (n <= 1) return [[0, 0]];
  // (two: side by side, about their middle)
  if (n === 2) return [[-0.5, 0], [0.5, 0]];
  const pts = HEX.slice(0, Math.min(n, HEX.length));
  const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  return pts.map(([x, y]) => [x - mx, y - my]);
}

export function createDrop({ rng = Math.random } = {}) {
  const units = new Map(); // key -> { n, rc, offs, ru, x, y, dx, dy, ang, spin, id }
  let R = 0, t = 0, seq = 0;
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(rng(), 1e-9))) * Math.cos(2 * Math.PI * rng());

  // a random place inside the drop for a unit of radius ru, clear of the others if one can be found
  function placeNew(u) {
    const room = Math.max(0, R - u.ru);
    let best = null, bestGap = -Infinity;
    for (let k = 0; k < 40; k++) {
      const a = 2 * Math.PI * rng(), d = room * Math.sqrt(rng()), x = Math.cos(a) * d, y = Math.sin(a) * d;
      let gap = Infinity;
      for (const o of units.values()) if (o !== u && o.x != null) gap = Math.min(gap, Math.hypot(x - o.x, y - o.y) - o.ru - u.ru);
      if (gap > 0) { best = [x, y]; break; }
      if (gap > bestGap) { bestGap = gap; best = [x, y]; }
    }
    [u.x, u.y] = best;
  }

  // the drop's flow at (x, y): two counter-rotating swirls, their axis turned by phi; and its spin there (rad/s)
  function flow(x, y) {
    const phi = DROP.turn * t, cx = 0.5 * R * Math.cos(phi), cy = 0.5 * R * Math.sin(phi), a = DROP.core * R;
    const G = 2 * a * DROP.swirl * R;
    let vx = 0, vy = 0, w = 0;
    for (const s of [1, -1]) {
      const dx = x - s * cx, dy = y - s * cy, d2 = dx * dx + dy * dy + a * a;
      vx += -s * G * dy / d2; vy += s * G * dx / d2;
      w += s * G * 2 * a * a / (d2 * d2);
    }
    return [vx, vy, w];
  }

  const drop = {
    get radius() { return R; },
    get size() { return units.size; },
    /** Forget what it held (the hand empty). */
    clear() { units.clear(); R = 0; },
    /**
     * What the hand holds now: list [{ key, n (its cells), rc (a cell's radius) }], the hand's radius handR, dt (s).
     * Units new to it are placed at random; those gone are let go.
     */
    sync(list, handR) {
      const keep = new Set();
      let area = 0;
      for (const it of list) {
        keep.add(it.key);
        let u = units.get(it.key);
        if (!u || u.n !== it.n || u.rc !== it.rc) {
          const offs = packed(it.n).map(([x, y]) => [x * 2 * it.rc, y * 2 * it.rc]);
          const ru = Math.max(...offs.map(([x, y]) => Math.hypot(x, y))) + it.rc;
          u = Object.assign(u || { x: null, y: null, dx: 0, dy: 0, ang: 2 * Math.PI * rng(), spin: 0, id: ++seq }, { n: it.n, rc: it.rc, offs, ru });
          units.set(it.key, u);
        }
        area += (u.ru + DROP.gap * u.rc) ** 2;
      }
      for (const k of [...units.keys()]) if (!keep.has(k)) units.delete(k);
      const want = Math.max(DROP.minShare * handR, Math.sqrt(area / DROP.fill));
      R = R > 0 ? R : want;
      drop._want = want;
      for (const u of units.values()) if (u.x == null) placeNew(u);
    },
    /** dt seconds of the drop's flow, the units' drift, and its rim and their spacing kept. */
    step(dt) {
      dt = Math.min(Math.max(dt, 0), 0.05);
      t += dt;
      if (drop._want) R += (drop._want - R) * (1 - Math.exp(-dt / DROP.ease));
      const list = [...units.values()], k = Math.exp(-dt / DROP.driftTau), sd = DROP.drift * R * Math.sqrt(1 - k * k);
      for (const u of list) {
        u.dx = u.dx * k + sd * gauss(); u.dy = u.dy * k + sd * gauss();
        const [vx, vy, w] = flow(u.x, u.y);
        u.x += (vx + u.dx) * dt; u.y += (vy + u.dy) * dt;
        u.ang += 0.5 * w * dt;
      }
      // (overlaps pushed apart, each by half; each kept inside the rim)
      for (let it = 0; it < 4; it++) {
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          for (let j = i + 1; j < list.length; j++) {
            const b = list[j], min = a.ru + b.ru + DROP.gap * Math.min(a.rc, b.rc);
            let ex = b.x - a.x, ey = b.y - a.y;
            if (Math.abs(ex) > min || Math.abs(ey) > min) continue;
            let d = Math.hypot(ex, ey);
            if (d >= min) continue;
            if (d < 1e-9) { const r = 2 * Math.PI * rng(); ex = Math.cos(r); ey = Math.sin(r); d = 1; } else { ex /= d; ey /= d; }
            const p = 0.5 * (min - Math.min(d, min));
            a.x -= ex * p; a.y -= ey * p; b.x += ex * p; b.y += ey * p;
          }
        }
        for (const u of list) {
          const room = Math.max(0, R - u.ru), d = Math.hypot(u.x, u.y);
          if (d > room) { const f = room / d; u.x *= f; u.y *= f; }
        }
      }
    },
    /** Each unit's cells' places (offsets from the drop's centre), for key: [[x, y], ...] in its cells' order. */
    cells(key) {
      const u = units.get(key);
      if (!u) return null;
      const c = Math.cos(u.ang), s = Math.sin(u.ang);
      return u.offs.map(([x, y]) => [u.x + x * c - y * s, u.y + x * s + y * c]);
    },
    /** A unit's stable number (for each cell's look). */
    idOf: (key) => units.get(key)?.id ?? 0,
    /**
     * Set down: cell k of unit key's offset from the contact and its velocity [dx, dy, vx, vy], spread outward from
     * its place in the drop (null for a unit it does not hold).
     */
    place(key, k) {
      const u = units.get(key);
      if (!u) return null;
      const o = u.offs[Math.min(k, u.offs.length - 1)], c = Math.cos(u.ang), s = Math.sin(u.ang);
      const d = Math.hypot(u.x, u.y);
      let ex = d > 1e-9 ? u.x / d : 1, ey = d > 1e-9 ? u.y / d : 0;
      if (d <= 1e-9) { const r = 2 * Math.PI * ((u.id * 0.6180339887) % 1); ex = Math.cos(r); ey = Math.sin(r); }
      const f = R > 0 ? Math.min(1, d / R) : 0, v = DROP.push[0] + (DROP.push[1] - DROP.push[0]) * f;
      return [u.x * DROP.spread + o[0] * c - o[1] * s, u.y * DROP.spread + o[0] * s + o[1] * c, ex * v, ey * v];
    },
  };
  return drop;
}
