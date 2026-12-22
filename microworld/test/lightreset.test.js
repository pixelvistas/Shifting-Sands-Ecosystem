import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/engine.js';
import { SILT_SHADES } from '../src/shaders.js';
import { createCopepods } from '../src/silt/copepod.js';

// The light's history across a new world (Engine._resetLight, _siltLight, lightAt), on an engine with no GPU: the
// thermal buffer's writes are only counted.
function stubEngine(grid) {
  const e = Object.create(Engine.prototype);
  e.grid = grid;
  e.siltShades = new Float32Array(4 * SILT_SHADES);
  e.lightNow = null; e.lightPast = null; e.lightDiff = null; e.lightBox = null;
  e.writes = 0;
  e.b = { thermal: {} };
  e.device = { queue: { writeBuffer: () => { e.writes++; } } };
  return e;
}

test('a new world with copepods present: their light lookups never throw, and give null until its first step', () => {
  const e = stubEngine([40, 20]);
  const pods = createCopepods({ rng: () => 0.5, wetAt: (x) => x < 30, world: () => e.grid, edgeSpot: () => [29, 10] });
  pods.setLimit(3);
  pods.reset(() => [10, 10]);
  const light = (x, y) => e.lightAt(x, y);
  // a shade held, then lifted: the field is alive
  e.siltShades.set([10, 10, 4, 0.85], 0);
  for (let k = 0; k < 120; k++) { e._siltLight(1 / 60); pods.tick(1 / 60, [], [{ x: 10, y: 10, r: 4, s: 0.85 }], light); }
  e.siltShades.fill(0);
  e._siltLight(1 / 60);
  assert.ok(e.lightAt(10, 10).change > 0, 'a dawn where the shade was');

  // the state that stopped the world: lightNow dropped while lightDiff lived on
  const keep = e.lightNow;
  e.lightNow = null;
  assert.equal(e.lightAt(10, 10), null);
  e.lightNow = keep;

  // a new world, on a grid of another size, the copepods still there: every lookup before its first step is null
  e._resetLight();
  assert.equal(e.lightNow, null); assert.equal(e.lightPast, null); assert.equal(e.lightDiff, null); assert.equal(e.lightBox, null);
  e.grid = [50, 24];
  assert.equal(e.lightAt(10, 10), null);
  assert.doesNotThrow(() => { for (let k = 0; k < 30; k++) pods.tick(1 / 60, [], [], light); });

  // and stepped: the history is sized to the new grid, and the lookups answer
  assert.doesNotThrow(() => {
    for (let k = 0; k < 60; k++) { e._siltLight(1 / 60); pods.tick(1 / 60, [], [], light); }
  });
  assert.equal(e.lightNow.length, 50 * 24);
  const l = e.lightAt(10, 10);
  assert.ok(l && l.change === 0 && l.now === 1, 'a fresh, steady light');

  // a grid changed under a live history (no reset): lookups are null until the next step sizes it again
  e.grid = [30, 30];
  assert.equal(e.lightAt(5, 5), null);
  assert.doesNotThrow(() => pods.tick(1 / 60, [], [], light));
});
