import test from 'node:test';
import assert from 'node:assert/strict';
import { createCopepods, drawCopepods, mouth, POD, MM } from '../src/silt/copepod.js';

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
  assert.ok(L >= 7 * MM && L <= 10 * MM);
});

test('it hops: still between hops, moving during one, always in water', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  const q = c.list[0], start = [q.x, q.y];
  let moved = 0;
  for (let k = 0; k < 600; k++) {
    c.tick(1 / 60);
    if (c.list[0]) assert.ok(c.list[0].x < 30, 'never on dry sand');
    moved = Math.max(moved, Math.hypot(q.x - start[0], q.y - start[1]));
  }
  assert.ok(moved > q.len, `hopped (${moved})`);
});

test('a hand near it startles it away from the hand', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  const q = c.list[0];
  q.t = -100; // not due to hop on its own
  c.tick(1 / 60, [{ x: q.x - 0.3, y: q.y, r: 0.2, mm: 40 }]);
  assert.ok(q.vx > 0, 'thrust away from the hand');
  const x0 = q.x;
  for (let k = 0; k < 30; k++) c.tick(1 / 60);
  assert.ok(q.x - x0 > POD.escape[0] * q.len * 0.8, 'an escape hop');
});

test('it steers toward sensed prey and gains energy by meals', () => {
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  const q = c.list[0];
  q.t = 100; q.heading = Math.PI;
  c.sensed([{ meals: 2, sensed: 4, dx: 0, dy: 4 }]); // prey below it
  const e = q.energy;
  assert.ok(Math.abs(e - (0.6 + 2 * POD.meal)) < 1e-9);
  c.tick(1 / 60);
  assert.ok(q.vy > Math.abs(q.vx), 'hops toward the prey');
});

test('starved, it dies; well fed, it lays a young one; none left, one comes in from the edge', () => {
  const c = pool();
  c.setLimit(2);
  c.reset(() => [15, 10]);
  c.list[0].energy = 1; c.list[0].t = 100;
  c.list.length = 1;
  c.tick(1 / 60);
  assert.equal(c.list.length, 2, 'laid one');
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
  assert.ok(Math.abs(s.reach - POD.reach * q.len) < 1e-12 && Math.abs(s.sense - POD.sense * q.len) < 1e-12);
});

test('drawn at every level of detail without errors, light conserved below the smallest spot', () => {
  const calls = [];
  const g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : (...a) => calls.push([k, ...a])), set: (o, k, v) => { o[k] = v; if (k === 'lineWidth') assert.ok(v >= 0.35); return true; } });
  const c = pool();
  c.setLimit(1);
  c.reset(() => [15, 10]);
  for (const ppx of [2, 10, 40, 400]) drawCopepods(g, c.list, (x, y) => [x * ppx, y * ppx], ppx, 1);
  assert.ok(calls.some((c) => c[0] === 'arc'));
  assert.ok(calls.filter((c) => c[0] === 'stroke').length > 40);
});
