// SILT: the sandbox feeds the pool. SILT (the openFrameworks host that reads the sand with a Kinect) serves the sand's
// height map in projector space, and the hands over it, on a local WebSocket about 30 times a second; this module
// reads those frames and hands them to the page (main.js), which makes the sand the floor (Engine.setSand) and the
// hands the touch rod.
//
// The page connects only when asked: a #sand= in its hash (the desktop app adds it for --sand, or when the
// SILT_SAND environment variable is set), with the server's URL or nothing for SAND_URL. Without it the pool's floor
// is the world's own, as before.
//
// A frame is one binary message, little-endian:
//   0  u32 magic 'SILT' (SAND_MAGIC)     4  u16 version (4; 3 read too) 6  u16 kind (1: a sand frame)
//   8  u32 w                             12 u32 h                    (the height map's size, projector space)
//   16 f32 sandbox width                 20 f32 sandbox height       (its extent, any unit: the world takes its aspect)
//   24 f32 water height (0..1, the heights' scale)
//   28 u32 hands
//   32 f32 sandbox width (mm)            36 f32 sandbox height (mm)  (its real size, from SILT's calibration: the
//                                                                     Kinect ROI's corners cast onto the base plane;
//                                                                     0 when unknown. Version 4 only: a version 3
//                                                                     frame has no such fields and its heights start
//                                                                     at 32)
//   40 w × h f32 heights, row 0 the projector image's top, each normalised to 0..1 (0 the lowest sand SILT maps)
//   then hands × 12 f32, each hand: its id (the same while SILT tracks it), its fingertip x, y (0..1 across the
//   projector image), the tip's height above the sand (mm), its palm x, y, its size about the palm (a share of the
//   image's width), its mean height above the sand there (mm), whether it touches (1) or hovers (0), and its contact
//   with the sand: the centre x, y of the hand's texels touching the sand and the radius of a disc as wide (a share
//   of the image's width; the fingertip and 0 while it hovers). Positions are in projector space, so the projector's
//   pixels at a point of the hand fall on the hand itself.

export const SAND_URL = 'ws://127.0.0.1:47830';
export const SAND_MAGIC = 0x544c4953; // 'SILT'
const KIND_FRAME = 1, HAND = 12;
const HEADS = { 3: 32, 4: 40 }; // each version's header size (bytes)

/** The server's URL a #sand= in the hash asks for (its value, or SAND_URL for none); null: the page does not connect. */
export function sandUrl(hash) {
  const m = /[#&]sand(?:=([^&]*))?/.exec(hash || '');
  if (!m) return null;
  const v = m[1] ? decodeURIComponent(m[1]) : '';
  return /^wss?:\/\//.test(v) ? v : SAND_URL;
}

/**
 * One frame (an ArrayBuffer) read: { w, h, extent: [w, h], mm: [w, h] (the sandbox's real size in mm) or null, water,
 * heights, hands: [{ id, tipX, tipY, tipMm, palmX, palmY, radius, topMm, touching, contactX, contactY, contactR }] },
 * or null.
 */
export function readFrame(buf) {
  if (!(buf instanceof ArrayBuffer) || buf.byteLength < 32) return null;
  const v = new DataView(buf);
  const HEAD = HEADS[v.getUint16(4, true)];
  if (v.getUint32(0, true) !== SAND_MAGIC || !HEAD || v.getUint16(6, true) !== KIND_FRAME || buf.byteLength < HEAD) return null;
  const w = v.getUint32(8, true), h = v.getUint32(12, true), nh = v.getUint32(28, true);
  if (!(w >= 2 && h >= 2 && w * h <= 1 << 22) || nh > 64 || buf.byteLength < HEAD + (w * h + nh * HAND) * 4) return null;
  const ex = [v.getFloat32(16, true), v.getFloat32(20, true)];
  if (!(ex[0] > 0 && ex[1] > 0)) return null;
  const mw = HEAD >= 40 ? v.getFloat32(32, true) : 0, mh = HEAD >= 40 ? v.getFloat32(36, true) : 0;
  const mm = mw > 0 && mh > 0 && Number.isFinite(mw) && Number.isFinite(mh) ? [mw, mh] : null;
  const heights = new Float32Array(buf, HEAD, w * h).slice();
  const hands = [];
  for (let k = 0, at = HEAD + w * h * 4; k < nh; k++, at += HAND * 4) {
    const f = (i) => v.getFloat32(at + i * 4, true);
    if (![1, 2, 4, 5, 6, 9, 10, 11].every((i) => Number.isFinite(f(i)))) continue;
    hands.push({ id: f(0), tipX: f(1), tipY: f(2), tipMm: f(3), palmX: f(4), palmY: f(5), radius: f(6), topMm: f(7), touching: f(8) > 0.5,
      contactX: f(9), contactY: f(10), contactR: f(11) });
  }
  return { w, h, extent: ex, mm, water: v.getFloat32(24, true), heights, hands };
}

/**
 * Keep a connection to SILT at `url`: each frame read goes to onFrame, each control message (a text message holding
 * JSON: SILT's Microworld window, docs in SILT's PROCESS_NOTES.md) to onMessage, a lost or refused connection is
 * tried again every RETRY_MS, and onState hears 'open' and 'closed'. Returns { send(obj), close() }: send writes obj
 * as JSON to SILT while connected.
 */
export function connectSand(url, { onFrame, onMessage = () => {}, onState = () => {} }) {
  const RETRY_MS = 2000;
  let ws = null, ended = false, timer = 0;
  const open = () => {
    if (ended) return;
    try { ws = new WebSocket(url); } catch { timer = setTimeout(open, RETRY_MS); return; }
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => onState('open');
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') { let m = null; try { m = JSON.parse(e.data); } catch { /* not a message */ } if (m && typeof m === 'object') onMessage(m); return; }
      const f = readFrame(e.data); if (f) onFrame(f);
    };
    ws.onclose = () => { ws = null; onState('closed'); if (!ended) timer = setTimeout(open, RETRY_MS); };
    ws.onerror = () => {};
  };
  open();
  return {
    send(obj) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); },
    close() { ended = true; clearTimeout(timer); if (ws) ws.close(); },
  };
}
