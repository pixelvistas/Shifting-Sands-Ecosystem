// SILT's hands as the world's hand (src/silthands.js): the sequence a participant's hand goes through.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSiltHands, HANDS } from '../src/silthands.js';

// A stand-in for the page: a hand that records what it is told, a pipette that takes 3 cells when it draws and sets
// them down over a few frames, and a world 100 × 50 whose left half is under water.
function rig() {
  const log = [];
  const hand = {
    tool: 'none', held: false,
    set(id) { this.tool = id; this.held = false; log.push(['set', id]); },
    down(x, y) { this.held = true; log.push(['down', this.tool, Math.round(x), Math.round(y)]); },
    move() {},
    up() { this.held = false; },
    rods: [],
    setRods(list) { this.rods = list; },
  };
  const p = { count: 0, drawing: 0, spitting: false, draws: [], spits: [] };
  const api = {
    hand, simTime: () => 0, grid: () => [100, 50], rim: 4, minReach: 0.6,
    wetAt: (x) => x < 50,
    pipetteCount: () => p.count, pipetteFits: () => p.count < 10,
    pullBusy: () => p.drawing > 0,
    startDraw: (x, y, r, held) => { p.draws.push({ x, y, r, held }); p.drawing = 2; },
    spitAt: (x, y) => { p.spits.push({ x, y }); p.spitting = true; },
    spitting: () => p.spitting, stopSpit: () => { p.spitting = false; },
  };
  const s = createSiltHands(api);
  // one frame of the hand: tip, palm and contact at (x, y) (shares of the map), touching or not
  const at = (x, y, touching, id = 1) => [{ id, tipX: x, tipY: y, tipMm: touching ? 0 : 80, palmX: x, palmY: y, radius: 0.05, topMm: 80, touching,
    contactX: x, contactY: y, contactR: touching ? 0.03 : 0 }];
  let t = 0;
  const step = (hands, dt = 1 / 30) => {
    t += dt;
    s.frame(hands, t);
    // (the pipette's work goes on frame by frame)
    if (p.drawing && --p.drawing === 0) p.count = 3;
    if (p.spitting && p.count > 0) p.count--;
    s.tick(t);
  };
  return { s, hand, p, at, step, log, time: () => t };
}

test('hovering is the shade under the palm, touching is a rod as wide as the contact', () => {
  const { s, hand, at, step } = rig();
  step(at(0.3, 0.5, false));
  assert.equal(s.mode, 'hover');
  assert.equal(hand.tool, 'shade');
  assert.ok(hand.held, 'the shade is pressed: full strength under the hand');
  step(at(0.7, 0.5, true));
  assert.equal(s.mode, 'touch');
  assert.equal(hand.rods.length, 1);
  assert.ok(Math.abs(hand.rods[0].x - 70) < 1e-9 && Math.abs(hand.rods[0].y - 25) < 1e-9);
  assert.ok(Math.abs(hand.rods[0].r - 3) < 1e-9, "the contact's radius: 0.03 of the width");
  const r = s.reticle();
  assert.ok(Math.abs(r.x - 70) < 1e-9 && Math.abs(r.y - 25) < 1e-9);
});

test('every hand touching is a rod; one hovering is none', () => {
  const { hand, at, step } = rig();
  step([...at(0.2, 0.5, true, 1), ...at(0.6, 0.3, true, 2), ...at(0.8, 0.7, false, 3)]);
  assert.deepEqual(hand.rods.map((r) => r.id).sort(), [1, 2]);
  step(at(0.6, 0.3, true, 2));
  assert.deepEqual(hand.rods.map((r) => r.id), [2], 'a hand lifted is out of the water at once');
});

test('touching water and lifting draws up, more the longer it stayed in; carried until it touches again', () => {
  const { s, hand, p, at, step } = rig();
  for (let k = 0; k < 30; k++) step(at(0.3, 0.5, true)); // a second in the water
  step(at(0.3, 0.5, false)); // lifted
  assert.equal(s.mode, 'draw');
  assert.equal(hand.tool, 'pipette');
  assert.equal(p.draws.length, 1);
  assert.ok(p.draws[0].held > 0.9 && p.draws[0].held < 1.1, 'drawn as a press held as long as the hand stayed in');
  assert.ok(Math.abs(p.draws[0].x - 30) < 1e-9, 'drawn where the hand left the water');
  for (let k = 0; k < Math.ceil(HANDS.draw * 30) + 3; k++) step(at(0.35, 0.5, false));
  assert.equal(s.mode, 'carry');
  assert.ok(s.carried(), 'what it carries is drawn on the hand');
  assert.equal(hand.tool, 'shade');
  step(at(0.8, 0.4, true)); // touches down elsewhere
  assert.equal(s.mode, 'release');
  assert.deepEqual(p.spits, [{ x: 80, y: 20 }]);
  for (let k = 0; k < 5; k++) step(at(0.8, 0.4, true));
  assert.equal(p.count, 0);
  assert.equal(s.mode, 'after', 'still touching: neither pushes nor draws them up again');
  assert.equal(hand.rods.length, 0, 'the hand setting them down is no rod');
  step(at(0.8, 0.4, false));
  step(at(0.8, 0.4, false));
  assert.equal(s.mode, 'hover');
  assert.equal(p.draws.length, 1, 'nothing drawn up again');
});

test('a dry touch draws nothing; a hand gone or held too long sets them down where it is', () => {
  const { s, p, at, step, time } = rig();
  for (let k = 0; k < 30; k++) step(at(0.7, 0.5, true)); // dry
  step(at(0.7, 0.5, false));
  assert.equal(s.mode, 'hover');
  assert.equal(p.draws.length, 0);
  // in the water, lifted, carried: then the hand leaves
  for (let k = 0; k < 30; k++) step(at(0.3, 0.5, true));
  for (let k = 0; k < Math.ceil(HANDS.draw * 30) + 4; k++) step(at(0.4, 0.5, false));
  assert.equal(s.mode, 'carry');
  for (let k = 0; k < Math.ceil(HANDS.gone * 30) + 2; k++) step([]);
  assert.equal(s.mode, 'release');
  assert.ok(Math.abs(p.spits[0].x - 40) < 1e-9, 'set down at the last place the hand was');
  // carried too long
  for (let k = 0; k < 10; k++) step([]);
  for (let k = 0; k < 30; k++) step(at(0.3, 0.5, true));
  for (let k = 0; k < Math.ceil(HANDS.draw * 30) + 4; k++) step(at(0.4, 0.5, false));
  assert.equal(s.mode, 'carry');
  const t0 = time();
  while (time() - t0 < HANDS.carryMax + 0.1) step(at(0.45, 0.5, false), 0.5);
  assert.equal(s.mode === 'release' || s.mode === 'hover', true);
  assert.equal(p.spits.length, 2);
});

test('hands are kept inside the sandbox wall', () => {
  const { s, at, step } = rig();
  step(at(0.0, 1.0, true));
  const r = s.reticle();
  assert.ok(r.x >= 4.5 && r.y <= 50 - 4.5);
});
