// SILT: the participants' hands over the sandbox, as Tidemote's hand (SILT's docs/PROCESS_NOTES.md, "microworld step
// 4"). SILT finds the hands in its height map and sends each with its fingertip, the tip's height above the sand, its
// palm and its size, and where it touches the sand and how widely (src/sand.js).
//
// - touching the sand or the water: every hand touching is a Touch rod of its own, as wide as its contact with the
//   sand, pushing cells and grains aside and stirring the water with the rod's wake (hand.setRods);
//
// One hand at a time is followed for the rest (Tidemote's hand words hold one tool):
//
// - hovering over the sand: the shade, under the palm, the hand's size; every hovering hand casts one, not only the one
//   followed (hand.setShades: up to 8, each taking more of the light the lower the palm);
// - touching the water and lifting away: the pipette draws up the organisms about the touch, from farther and faster
//   the longer the hand stayed in, at the place it left;
// - what it drew up is carried on the hand while it is in the air (drawn at the palm, which is where the projector's
//   pixels fall on the hand: SILT's map is in projector space), and set down where the hand next touches, or where it
//   is if it leaves the sandbox or holds them longer than HANDS.carryMax.
//
// Pure but for the api the page gives (positions in world units).

export const HANDS = {
  lost: 0.4, // seconds without a frame naming hands before they are taken as gone
  gone: 0.6, // seconds the hand followed may be missing from the frames before it is let go
  dwell: 0.15, // seconds in the water at least before lifting away draws up
  draw: 0.45, // seconds the pipette draws for, from the moment the hand lifts away
  carryMax: 20, // seconds carried at most before they are set down where the hand is
  maxShare: 0.15, // the shade's and the draw's reach at most, as a share of the sandbox's width
  edge: 0.02, // a hand whose palm is this near the map's edge (a share) is leaving the sandbox
};

/**
 * api: {
 *   hand (src/hand.js), simTime(), grid() -> [gw, gh] (world units), rim (world units), minReach,
 *   wetAt(x, y) whether the world point is under the water,
 *   pipetteCount(), pipetteFits(), pullBusy(),
 *   startDraw(x, y, reach, heldSeconds), spitAt(x, y), spitting(), stopSpit(),
 * }
 * The page calls frame(hands, t) with each sand frame's hands (t in seconds, its clock), tick(t) every frame before it
 * reads reticle() (the virtual pointer: { x, y, r } in world units, or null) and carried() (where the carried
 * organisms are drawn: { x, y, r } or null).
 */
export function createSiltHands(api) {
  const { hand } = api;
  let hands = [], handsAt = -Infinity;
  let mode = 'idle'; // idle, hover, touch, draw, carry, release, after (set down, the hand still touching)
  let cur = null, curAt = -Infinity; // the hand followed, and when it was last seen
  let touchAt = 0, wet = false, lastTip = null, until = 0, carryId = null, carryAt = 0, lastPalm = null;
  let point = null, reach = 0, carryPt = null;

  // a hand from SILT's frame in world units, kept inside the sandbox's wall
  function toWorld(a) {
    const [gw, gh] = api.grid(), lo = api.rim + 0.5;
    const cx = (v, g) => Math.min(g - lo, Math.max(lo, v * g));
    return {
      id: a.id, tip: [cx(a.tipX, gw), cx(a.tipY, gh)], palm: [cx(a.palmX, gw), cx(a.palmY, gh)],
      r: Math.min(HANDS.maxShare * gw, Math.max(api.minReach, a.radius * gw)), tipMm: a.tipMm, touching: !!a.touching,
      // (its contact with the sand: the rod, as wide as it)
      contact: [cx(a.contactX, gw), cx(a.contactY, gh)], cr: Math.max(api.minReach, a.contactR * gw),
      leaving: Math.min(a.palmX, a.palmY, 1 - a.palmX, 1 - a.palmY) < HANDS.edge,
      // (the palm's mean height over the sand, mm: its shade's strength)
      topMm: Number.isFinite(a.topMm) ? a.topMm : a.tipMm,
    };
  }
  // the hand to follow when none is: the one touching lowest, else the largest
  const pick = (hs) => hs.filter((h) => h.touching).sort((a, b) => a.tipMm - b.tipMm)[0] || [...hs].sort((a, b) => b.r - a.r)[0] || null;
  const set = (tool) => { if (hand.tool !== tool) hand.set(tool, api.simTime()); };
  function idle() {
    if (mode !== 'idle') { hand.up(api.simTime()); set('none'); }
    mode = 'idle'; point = null;
  }
  function release(at) {
    hand.up(api.simTime());
    set('pipette');
    point = at; reach = api.minReach; carryPt = null;
    api.spitAt(...at);
    mode = 'release';
  }

  return {
    get mode() { return mode; },
    frame(list, t) {
      hands = (list || []).map(toWorld);
      handsAt = t;
    },
    tick(t) {
      const hs = t - handsAt < HANDS.lost ? hands : [];
      let h = carryId != null ? hs.find((x) => x.id === carryId) || null : cur ? hs.find((x) => x.id === cur.id) || null : null;
      if (!h && carryId == null && (!cur || t - curAt > HANDS.gone)) h = pick(hs);
      if (h) { cur = h; curAt = t; lastPalm = h.palm; }
      const gone = !h && t - curAt > HANDS.gone;
      const st = api.simTime();
      // every hand touching the sand is a rod, but the one setting down what it carried (it neither pushes them away
      // nor draws them up again until it has lifted)
      const keep = mode === 'release' || mode === 'after' ? (cur ? cur.id : carryId) : null;
      hand.setRods(hs.filter((x) => x.touching && x.id !== keep).map((x) => ({ id: x.id, x: x.contact[0], y: x.contact[1], r: x.cr })));
      // every hand hovering over the sand casts a shade, its disc the palm's (the drawn shadow's), stronger the lower
      hand.setShades(hs.filter((x) => !x.touching).map((x) => ({ id: x.id, x: x.palm[0], y: x.palm[1], r: x.r, mm: x.topMm })));
      switch (mode) {
        case 'draw':
          // (the pipette draws at the place the hand left, then what it took is carried)
          if (t < until || api.pullBusy()) return;
          if (api.pipetteCount() > 0) { mode = 'carry'; carryId = cur ? cur.id : null; carryAt = t; set('shade'); point = null; }
          else idle();
          return;
        case 'release':
          if (api.spitting() && api.pipetteCount() > 0) return;
          api.stopSpit();
          carryId = null;
          // (the hand that set them down is still in the water: it neither pushes them away nor draws them up again
          // until it has lifted)
          if (h && h.touching) { hand.up(st); set('none'); point = null; mode = 'after'; } else idle();
          return;
        case 'after':
          if (!h || !h.touching) idle();
          return;
        case 'carry': {
          if (!h) {
            if (gone) release(lastPalm || point || [api.grid()[0] / 2, api.grid()[1] / 2]);
            return;
          }
          if (h.touching) { release(h.contact); return; }
          if (h.leaving || t - carryAt > HANDS.carryMax) { release(h.palm); return; }
          // (in the air: the shade under it, and what it carries drawn on it)
          set('shade');
          if (!hand.held) hand.down(...h.palm, st); else hand.move(...h.palm);
          point = h.palm; reach = h.r; carryPt = { x: h.palm[0], y: h.palm[1], r: h.r };
          return;
        }
        default:
          if (!h) { if (gone || !cur) idle(); return; }
          if (h.touching) {
            // (its rod is among the rods above; followed, it is watched for the pipette's draw as it lifts)
            if (mode !== 'touch') { hand.up(st); set('none'); touchAt = t; wet = false; mode = 'touch'; }
            wet ||= api.wetAt(...h.contact);
            lastTip = h.contact; point = h.contact; reach = h.cr;
            return;
          }
          if (mode === 'touch') {
            hand.up(st);
            if (wet && t - touchAt >= HANDS.dwell && api.pipetteFits()) {
              set('pipette');
              point = lastTip; reach = h.r;
              api.startDraw(...lastTip, h.r, t - touchAt);
              until = t + HANDS.draw; mode = 'draw';
              return;
            }
          }
          if (mode !== 'hover') { set('shade'); hand.down(...h.palm, st); mode = 'hover'; } else hand.move(...h.palm);
          point = h.palm; reach = h.r;
      }
    },
    reticle() { return point ? { x: point[0], y: point[1], r: reach } : null; },
    carried() { return mode === 'carry' ? carryPt : null; },
  };
}
