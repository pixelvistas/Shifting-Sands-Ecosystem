import test from 'node:test';
import assert from 'node:assert/strict';
import { createCopepods, podLooks, mouth, POD, MM, traits, darkAt } from '../src/silt/copepod.js';
import { POD_PTS, TAIL_BEND, tailJoints, antennae } from '../src/silt/podpose.js';

// a seeded generator, so each test runs the same
const seeded = (s = 1) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
// a pool: water everywhere left of x = 30 in a 40 × 20 world
const pool = (extra = {}) => createCopepods({ rng: seeded(7), wetAt: (x) => x < 30, world: () => [40, 20], edgeSpot: () => [29, 10], ...extra });

test('a new world places as many as the limit, in water', () => {
  const c = pool();
  c.setLimit(3);
  c.reset(() => [10, 10]);
  assert.equal(c.list.length, 3);
  const L = c.list[0].len;
  assert.ok(Math.abs(L - 9.5 * MM) < 1e-9, 'a founder (size 0.5) 9.5 mm long');
});

const angleTo = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

test('it cruises between hops, its heading turning smoothly, always in water', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  const q = c.list[0], start = [q.x, q.y];
  let moved = 0, hopped = false, h0 = q.heading;
  for (let k = 0; k < 600; k++) {
    c.tick(1 / 60);
    if (!c.list[0]) break;
    assert.ok(q.x < 30, 'never on dry sand');
    // never a sudden turn: within the escape turn rate at most (and the cruising rate unless escaping)
    assert.ok(Math.abs(angleTo(h0, q.heading)) <= POD.turnRate / 60 + 1e-9, 'a smooth turn');
    h0 = q.heading;
    assert.ok(Math.hypot(q.cx, q.cy) >= POD.cruiseMin * q.len - 1e-9, 'never still');
    if (q.burst > 0) hopped = true;
    moved = Math.max(moved, Math.hypot(q.x - start[0], q.y - start[1]));
  }
  assert.ok(hopped, 'it hopped');
  assert.ok(moved > q.len, `moved (${moved})`);
});

test('it turns before the shore and never crosses it', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [28, 10]);
  const q = c.list[0];
  q.heading = 0; q.cx = POD.cruiseMax * q.len; q.cy = 0;
  for (let k = 0; k < 20 * 60; k++) { c.tick(1 / 60); assert.ok(q.x < 30, 'never on dry sand'); }
});

test('a hand touching the water near it startles it: a smooth fast turn, then an escape hop away', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  const q = c.list[0];
  q.t = -100; // not due to hop on its own
  q.heading = Math.PI; q.cx = -POD.cruise * q.len; q.cy = 0; // facing the hand
  const hand = [{ x: q.x - 0.3, y: q.y, r: 0.2, touch: true }];
  c.tick(1 / 60, hand);
  assert.ok(q.flee, 'startled');
  assert.equal(q.burst, 0, 'not yet: it turns first');
  const x0 = q.x;
  let h0 = q.heading;
  for (let k = 0; k < 60; k++) {
    c.tick(1 / 60, hand);
    assert.ok(Math.abs(angleTo(h0, q.heading)) <= POD.escapeTurn / 60 + 1e-9, 'a smooth turn');
    h0 = q.heading;
  }
  assert.ok(q.x - x0 > POD.escape[0] * q.len * 0.6, `an escape hop away (${(q.x - x0) / q.len} lengths)`);
});

test('a slow hovering hand does not startle it; its shade draws it in', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  const q = c.list[0];
  q.t = -100;
  const hand = [{ x: q.x - 3, y: q.y, r: 1, touch: false, fast: false }], shade = [{ x: q.x - 3, y: q.y, r: 1.5, s: 0.85 }];
  const d0 = Math.hypot(q.x - shade[0].x, q.y - shade[0].y);
  for (let k = 0; k < 10 * 60; k++) { c.tick(1 / 60, hand, shade); assert.ok(!q.flee, 'never startled'); q.t = Math.min(q.t, -1); }
  assert.ok(Math.hypot(q.x - shade[0].x, q.y - shade[0].y) < d0, 'drawn toward the shade');
});

test('it steers toward sensed prey and gains energy by meals', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  const q = c.list[0];
  q.t = -100; q.heading = Math.PI; q.cx = -POD.cruise * q.len; q.cy = 0;
  c.sensed([{ meals: 2, sensed: 4, dx: 0, dy: 4 }]); // prey below it
  const e = q.energy;
  assert.ok(Math.abs(e - (0.6 + 2 * POD.meal)) < 1e-9);
  for (let k = 0; k < 90; k++) { c.tick(1 / 60); c.sensed([{ meals: 0, sensed: 4, dx: 0, dy: 4 }]); }
  assert.ok(q.vy > Math.abs(q.vx), 'turned toward the prey');
});

test('starved, it dies; well fed, it lays a young one; none left, one comes in from the edge', () => {
  const c = pool();
  c.setLimit(2);
  c.reset(() => [15, 10]);
  c.list[0].energy = POD.lay * c.list[0].emax + 0.05; c.list[0].t = 100; c.list[0].heading = Math.PI; // a hop due, toward open water
  c.list.length = 1;
  c.tick(1 / 60);
  assert.equal(c.list.length, 2, 'laid one');
  const young = c.list[1];
  assert.equal(young.grow, 0, 'a young one');
  assert.ok(Math.abs(young.len - POD.young * young.adult) < 1e-12, 'half the adult length');
  for (const q of c.list) q.energy = 0.001;
  c.tick(1);
  assert.equal(c.list.length, 0, 'starved');
  for (let k = 0; k < POD.arrive + 2; k++) c.tick(1);
  assert.equal(c.list.length, 1, 'one came in');
  assert.deepEqual([c.list[0].x, c.list[0].y], [29, 10]);
});

test('stranded on sand that rose, it dies if no water is near', () => {
  let wet = true;
  const c = pool({ wetAt: () => wet });
  c.setLimit(1);
  c.reset(() => [15, 10]);
  wet = false;
  for (let k = 0; k < 4 * 60; k++) c.tick(1 / 60);
  assert.equal(c.list.length, 0);
});

test('slots: each mouth at the front, its reach and sensing range', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  const q = c.list[0], [s] = c.slots(), m = mouth(q);
  assert.deepEqual([s.x, s.y], m);
  assert.ok(Math.abs(s.reach - POD.reach * q.len) < 1e-12 && Math.abs(s.sense - traits(q.genes).sense * q.len) < 1e-12);
});

test('drawn from its pose: its points finite, its tail behind its head, each joint within its bend', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  const q = c.list[0];
  let most = 0;
  for (let k = 0; k < 600; k++) {
    c.tick(1 / 60);
    const j = tailJoints(q.pose, q);
    let px = -Math.cos(q.heading), py = -Math.sin(q.heading);
    for (let i = 1; i < j.length; i++) {
      const dx = j[i][0] - j[i - 1][0], dy = j[i][1] - j[i - 1][1], l = Math.hypot(dx, dy);
      most = Math.max(most, Math.acos(Math.max(-1, Math.min(1, (px * dx + py * dy) / l))));
      px = dx / l; py = dy / l;
    }
    const e = j[j.length - 1], hx = Math.cos(q.heading), hy = Math.sin(q.heading);
    assert.ok((e[0] - q.x) * hx + (e[1] - q.y) * hy < -0.3 * q.len, 'its tail behind its head');
  }
  assert.ok(most <= TAIL_BEND + 1e-6, `each joint within its bend (${(most * 180 / Math.PI).toFixed(1)} degrees)`);
  const [look] = podLooks(c.list);
  assert.equal(look.pts.length, 2 * POD_PTS);
  assert.ok(look.pts.every(Number.isFinite), 'finite points');
});

test('a hop sweeps the antennae back, and they spread again as it slows', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  const q = c.list[0];
  q.t = -100;
  for (let k = 0; k < 120; k++) c.tick(1 / 60);
  // the left antenna's tip, across the body (lengths)
  const spread = () => Math.abs(antennae(q.pose, q)[5][1]);
  const rest = spread();
  q.t = 100; q.heading = Math.PI; // a hop due, toward open water
  let least = rest;
  for (let k = 0; k < 12; k++) { c.tick(1 / 60); least = Math.min(least, spread()); }
  assert.ok(least < 0.8 * rest, `swept (${least} of ${rest})`);
  q.t = -100;
  for (let k = 0; k < 180; k++) c.tick(1 / 60);
  assert.ok(spread() > 0.8 * rest, 'spread again');
});

test('a young one grows to the adult while eating, and stops while starving', () => {
  const c = pool();
  c.setLimit(2);
  c.reset(() => [15, 10]);
  c.list[0].energy = POD.lay * c.list[0].emax + 0.05; c.list[0].t = 100; c.list[0].heading = Math.PI;
  c.list.length = 1;
  c.tick(1 / 60);
  const young = c.list[1];
  // fed: it grows
  for (let k = 0; k < 60; k++) { young.energy = 0.8; young.fedAgo = 0; c.tick(1); }
  assert.ok(young.grow > 0.45 && young.len > POD.young * young.adult, `grew (${young.grow})`);
  // starving: it stops
  const g = young.grow;
  for (let k = 0; k < 10; k++) { young.energy = 0.1; c.tick(1); }
  assert.equal(young.grow, g, 'stopped growing');
  // fed again, to the adult in about two minutes all told
  for (let k = 0; k < 90; k++) { young.energy = 0.8; young.fedAgo = 0; c.tick(1); }
  assert.equal(young.grow, 1);
  assert.ok(Math.abs(young.len - young.adult) < 1e-12);
  assert.equal(podLooks([young])[0].grow, 1);
});


test('a young one inherits its parent\'s genes, a little changed, and its generation is its parent\'s + 1', () => {
  const c = pool();
  c.setLimit(2);
  c.reset(() => [15, 10]);
  const p = c.list[0];
  p.genes.flash = 0.9;
  p.energy = POD.lay * p.emax + 0.05; p.t = 100; p.heading = Math.PI;
  c.list.length = 1;
  c.tick(1 / 60);
  const young = c.list[1];
  assert.equal(young.gen, p.gen + 1);
  for (const k of Object.keys(p.genes)) assert.ok(young.genes[k] >= 0 && young.genes[k] <= 1);
  assert.ok(Math.abs(young.genes.flash - 0.9) < 0.3, 'near its parent\'s');
});

test('in the dark it senses farther, catches more and glows brighter; at dawn it leaves the returning light', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  const q = c.list[0];
  c.tick(1 / 60);
  const lit = c.slots()[0], litGlow = podLooks([q])[0].glow;
  assert.equal(litGlow, 1);
  // a full shade (the most a shade takes) over it
  const shade = [{ x: q.x, y: q.y, r: 4, s: 0.85 }];
  assert.ok(Math.abs(darkAt(q.x, q.y, shade) - 1) < 1e-9);
  c.tick(1 / 60, [], shade);
  const dark = c.slots()[0];
  assert.ok(Math.abs(dark.reach / lit.reach - POD.nightCatch) < 0.05, `reach ×${dark.reach / lit.reach}`);
  assert.ok(Math.abs(dark.sense / lit.sense - POD.nightSense) < 0.05, `sense ×${dark.sense / lit.sense}`);
  assert.ok(Math.abs(podLooks([q])[0].glow - POD.nightGlow) < 0.05);
  // dawn rising toward +x (a shade lifted there): it turns away, toward −x
  q.heading = Math.PI / 2; q.cx = 0; q.cy = POD.cruise * q.len;
  for (let k = 0; k < 120; k++) c.tick(1 / 60, [], [], () => ({ change: 0.5, gx: 0.2, gy: 0 }));
  assert.ok(Math.cos(q.heading) < -0.3, `heading ${q.heading}`);
});
