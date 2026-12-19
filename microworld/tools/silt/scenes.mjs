// The catalogue's seven organisms as the microworld draws them (src/silt/organisms.js), in small mats of cells, at three
// zooms: the record pipeline's own siltColor for each cell (the colonial sphere by its body's drawer, the twin about
// itself) and the copepod pass's own fsPod, run over each pixel of a tile in
// headless Chromium's WebGPU. Each cell is drawn over the quad pointCell (src/shaders.js) gives it: siltReach and the
// outline tier's margin, so anything a drawing loses to its quad is lost here too.
//   node tools/silt/organisms.mjs --render runs/silt/render.raw
// writes the tiles (linear light, float RGB) for tools/silt/sheet.py to lay out beside silt_organisms_draft6.png.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { siltOrganismsWGSL, siltPodWGSL, SILT_SUMS, SILT_DRAW_WGSL } from '../../src/silt/organisms.js';
import { FOUNDER_COLOURS, oklabToLinear } from '../../src/silt/palette.js';
import { POD_COLOURS } from '../../src/silt/copepod.js';
import { createBody, stepBody, bodyStroke, podDrawPoints, POD_PTS } from '../../src/silt/podbody.js';

// the copepod's two poses, from its soft body (podbody.js), 6 cell radii long: at rest, and mid hop (its head driven
// forward for a few steps after a stroke); each its draw words (PodOne) and its points
function podPoses() {
  const L = 6, out = [];
  for (const hop of [false, true]) {
    const q = { x: hop ? 0.75 * L : -0.35 * L, y: 0, heading: -0.5, len: L, grow: 1 };
    const b = createBody(q);
    for (let k = 0; k < 90; k++) stepBody(b, q, q.x, q.y, 1 / 60);
    if (hop) {
      bodyStroke(b);
      for (let k = 0; k < 6; k++) { q.x += Math.cos(q.heading) * 0.4 * L; q.y += Math.sin(q.heading) * 0.4 * L; stepBody(b, q, q.x, q.y, 1 / 60); }
      for (const p of [b.x, b.px]) for (let i = 0; i < p.length; i += 2) { p[i] -= 1.2 * L * Math.cos(q.heading); p[i + 1] -= 1.2 * L * Math.sin(q.heading); }
    }
    const d = podDrawPoints(b, q);
    out.push({ one: [d.cx, d.cy, L, d.reach, 0, 1, 1, 1, d.eyeR, 0, 0, 0], pts: Array.from(d.pts) });
  }
  return out;
}

// px a cell's radius at each zoom: a point (below 2.8), the outline (2.8 to 6), the full drawing (from 9)
export const ZOOMS = [2.2, 4.5, 30];
export const TILE = 300;
const REACH = [1.15, 1.35, 1.45, 1.15, 1.4, 1.3];
// the cells' organisms (the copepod, the last row, is drawn by its own pass)
const NCELL = REACH.length;
const STROKE = 0.53;

// a half float, as pack2x16float packs it
const f16 = (v) => {
  const f = new Float32Array([v]);
  const x = new Uint32Array(f.buffer)[0];
  const s = (x >>> 16) & 0x8000;
  let e = ((x >>> 23) & 0xff) - 112;
  let m = x & 0x7fffff;
  if (e <= 0) return s;
  if (e >= 31) return s | 0x7c00;
  m = Math.round(m / 8192);
  if (m === 1024) { e++; m = 0; }
  return s | (e << 10) | m;
};
const pack = (x, y) => (f16(x) | (f16(y) << 16)) >>> 0;

const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const gauss = (r) => Math.sqrt(-2 * Math.log(Math.max(r(), 1e-9))) * Math.cos(2 * Math.PI * r());

// a jittered hexagonal lattice within a disc (radii)
function lattice(r, spacing, radius, keep = 1) {
  const pts = [];
  for (let row = -Math.ceil(radius / (spacing * 0.866)); row <= Math.ceil(radius / (spacing * 0.866)); row++) {
    for (let col = -Math.ceil(radius / spacing) - 1; col <= Math.ceil(radius / spacing) + 1; col++) {
      const x = col * spacing + (row & 1 ? spacing / 2 : 0) + gauss(r) * 0.12 * spacing;
      const y = row * spacing * 0.866 + gauss(r) * 0.12 * spacing;
      if (Math.hypot(x, y) < radius && r() < keep) pts.push([x, y]);
    }
  }
  return pts;
}

// a cell: its place and heading (radii), its record's body words, its id
const cell = (x, y, a, id, extra = {}) => ({ x, y, dir: [Math.cos(a), Math.sin(a)], id, morph: [0, 0, 0, 0], b: [0, 0, 0], f: [0, 0, 0], k: [0, 0, 0, 0], ...extra });

function scene(org) {
  const r = rng(1000 + 77 * org);
  const flow = 0.5;
  const cells = [];
  let id = 1 + 100000 * org;
  if (org === 0) {
    // colonial spheres: bodies of 7 to 30 cells, each drawn by its drawer (the lowest id), the rest culled up close
    const bodies = [[0, 0, 26], [-11, 7, 12], [10, -9, 18], [12, 9, 7], [-10, -10, 9]];
    for (const [bx, by, n] of bodies) {
      const pts = [];
      for (let m = 0; m < n; m++) { const q = 1.05 * Math.sqrt(m + 0.5) , a = m * 2.39996; pts.push([bx + q * Math.cos(a), by + q * Math.sin(a)]); }
      const cx = pts.reduce((s, p) => s + p[0], 0) / n, cy = pts.reduce((s, p) => s + p[1], 0) / n;
      let R = 1;
      for (const p of pts) R = Math.max(R, Math.hypot(p[0] - cx, p[1] - cy) + 1);
      const kd = Math.min(9, Math.floor(n / 4));
      const d = [];
      for (let m = 0; m < kd; m++) { const p = pts[Math.floor(r() * n)]; d.push(pack(p[0] - pts[0][0], p[1] - pts[0][1])); }
      while (d.length < 9) d.push(0);
      pts.forEach(([x, y], m) => {
        const c = cell(x, y, r() * 6.283, id++);
        if (m === 0) {
          c.drawer = true;
          c.morph = [1, n, R, kd];
          c.b = [pack(cx - x, cy - y), d[0], d[1]];
          c.f = [d[2], d[3], d[4]];
          c.k = [d[5], d[6], d[7], d[8]];
          c.reach = Math.hypot(cx - x, cy - y) + 1.06 * R + 0.2;
        }
        cells.push(c);
      });
    }
  } else if (org === 1) {
    // a twin sheet, packed as cells touch (2 radii apart); some cells' partners beside them, some far off
    const pts = lattice(r, 2.0, 13, 0.92);
    const cs = pts.map(([x, y]) => cell(x, y, flow + 0.35 * gauss(r), id++));
    for (let m = 0; m < cs.length; m++) {
      const c = cs[m];
      if (c.morph[0] > 0) continue;
      const u = r();
      if (u < 0.45) {
        const near = cs.filter((o) => o !== c && o.morph[0] === 0 && Math.hypot(o.x - c.x, o.y - c.y) < 2.2);
        if (near.length) {
          const o = near[Math.floor(r() * near.length)];
          c.morph = [1, 0, 0, 0]; o.morph = [1, 0, 0, 0];
          c.b[0] = pack(o.x - c.x, o.y - c.y); o.b[0] = pack(c.x - o.x, c.y - o.y);
        }
      } else if (u < 0.75) {
        // a partner elsewhere, 3 to 3.9 radii off (siltBody keeps it below 4)
        const a = r() * 6.283, q = 3 + 0.9 * r();
        c.morph = [1, 0, 0, 0]; c.b[0] = pack(q * Math.cos(a), q * Math.sin(a));
      }
    }
    cells.push(...cs);
  } else {
    // lenses in a stream along the flow; stars and burrs in clumps; ciliates scattered
    const spacing = { 2: 3.0, 3: 2.3, 4: 2.3, 5: 2.7 }[org];
    const keep = { 2: 0.7, 3: 0.75, 4: 0.75, 5: 0.5 }[org];
    for (const [x, y] of lattice(r, spacing, 13, keep)) cells.push(cell(x, y, org === 2 ? flow + 0.25 * gauss(r) : r() * 6.283, id++));
  }
  for (const c of cells) if (c.reach === undefined) c.reach = REACH[org];
  return cells;
}

const lin = (f) => oklabToLinear([f.L, f.C * Math.cos(f.oklabHue), f.C * Math.sin(f.oklabHue)]).map((v) => Math.max(0, v));

const CELLS = /* wgsl */ `
const TAU = 6.28318530718;
fn renderHash(v: u32) -> f32 {
  var h = v * 747796405u + 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  h = (h >> 22u) ^ h;
  return f32(h) / 4294967296.0;
}
struct Genome { dev: vec4u, photo: f32, adhesion: f32, calcify: f32, shape: f32, tail: vec4f };
@group(1) @binding(0) var<storage, read> genomes: array<Genome>;
const FIRST_LIFE = 1u;
const BOND_THREAD = 3u;
fn bondKindOf(a: u32, b: u32, c: u32, d: u32) -> u32 { return 0u; }
` + siltOrganismsWGSL(SILT_SUMS) + /* wgsl */ `
// what siltColor reads of the record pipeline's fragment (PO), the particle and the view
struct PO { uv: vec2f, col: vec3f, geom: vec4f, morph: vec4f, bondOffset: vec3u, bondFrame: vec3u, contact: vec3u, contact2: vec3u };
struct Particle { id: u32 };
struct V { pointSize: f32, detail: u32 };
var<private> view: V = V(1e9, 1u);
const SPRITE_COVER = 0.7;
fn detailLOD(radius: f32) -> f32 { return smoothstep(2.8, 6.0, radius) * f32(view.detail); }
fn localPoint(v: vec2f, dir: vec2f) -> vec2f { return vec2f(dot(v, dir), dot(v, vec2f(-dir.y, dir.x))); }
fn spriteFalloff(uv: vec2f) -> f32 {
  let d2 = dot(uv, uv);
  if (d2 >= 1.0) { return 0.0; }
  let t = max(0.0, 1.0 - d2 / 0.7225);
  return t * t / 0.7225;
}
` + SILT_DRAW_WGSL + /* wgsl */ `
struct C { pos: vec2f, dir: vec2f, col: vec3f, reach: f32, morph: vec4f, b: vec4u, f: vec4u, k: vec4u };
struct U { n: u32, size: u32, org: u32, _a: u32, px: f32, _b: f32, _c: f32, _d: f32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read> cells: array<C>;
@group(0) @binding(2) var<storage, read_write> img: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= u.size || id.y >= u.size) { return; }
  let p = (vec2f(id.xy) + 0.5 - 0.5 * f32(u.size)) / u.px;
  let lod = detailLOD(u.px);
  var acc = vec3f(0.0);
  for (var m = 0u; m < u.n; m++) {
    let c = cells[m];
    // the quad pointCell gives it (src/shaders.js): its reach and the outline tier's margin
    let q = c.reach + (3.0 * SILT_STROKE + 1.0) / max(u.px, 1.0);
    let uv = p - c.pos;
    if (max(abs(uv.x), abs(uv.y)) > q) { continue; }
    if (u.org == 0u && c.morph.x < 0.5 && lod >= 1.0) { continue; }
    let i = PO(uv, c.col, vec4f(u.px, 0.0, c.dir), c.morph, c.b.xyz, c.f.xyz, c.k.xyz, vec3u(c.k.w, 0u, 0u));
    let o = siltColor(i, Particle(c.b.w), FIRST_LIFE, u.org, spriteFalloff(uv));
    acc += o.rgb;
  }
  img[id.y * u.size + id.x] = vec4f(acc, 1.0);
}
`;

const POD = siltPodWGSL(4).replace('@fragment fn fsPod', 'fn fsPod') + /* wgsl */ `
struct T { size: u32, _a: u32, _b: u32, _c: u32 };
@group(0) @binding(3) var<storage, read_write> img: array<vec4f>;
@group(0) @binding(4) var<uniform> t: T;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= t.size || id.y >= t.size) { return; }
  let scr = vec2f(id.xy) + 0.5 - 0.5 * f32(t.size);
  var acc = vec3f(0.0);
  for (var k = 0u; k < pd.n.x; k++) {
    let q = pd.pods[k];
    let mid = q.a.xy * view.ppu;
    let half = q.a.w * q.a.z * view.ppu;
    let corner = (scr - mid) / half;
    if (max(abs(corner.x), abs(corner.y)) > 1.0) { continue; }
    acc += fsPod(PodVO(vec4f(0.0), corner * q.a.w, k)).all.rgb;
  }
  img[id.y * t.size + id.x] = vec4f(acc, 1.0);
}
`;

export async function renderSheet(chromium, out) {
  const scenes = [];
  for (let org = 0; org < NCELL; org++) {
    const col = lin(FOUNDER_COLOURS[org]);
    scenes.push(scene(org).map((c) => ({ ...c, col })));
  }
  const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader'] });
  const page = await browser.newPage();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out + '.html', '<html><body></body></html>');
  await page.goto('file://' + out + '.html');
  page.on('console', (m) => console.log('page:', m.text()));
  const tiles = await page.evaluate(async ({ CELLS, POD, scenes, ZOOMS, TILE, pod, NCELL, poses, POD_PTS }) => {
    const a = await navigator.gpu.requestAdapter();
    const d = await a.requestDevice();
    const U = GPUBufferUsage;
    const pipe = async (code) => {
      const m = d.createShaderModule({ code });
      const errs = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
      if (errs.length) throw new Error(errs.map((e) => `${e.lineNum}: ${e.message}`).join('\n'));
      return d.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'main' } });
    };
    const read = async (buf, size) => {
      const st = d.createBuffer({ size, usage: U.COPY_DST | U.MAP_READ });
      const enc = d.createCommandEncoder();
      enc.copyBufferToBuffer(buf, 0, st, 0, size);
      d.queue.submit([enc.finish()]);
      await st.mapAsync(GPUMapMode.READ);
      return Array.from(new Float32Array(st.getMappedRange().slice(0)));
    };
    const go = async (p, entries) => {
      d.pushErrorScope('validation');
      const bg = d.createBindGroup({ layout: p.getBindGroupLayout(0), entries });
      const enc = d.createCommandEncoder();
      const pass = enc.beginComputePass();
      pass.setPipeline(p); pass.setBindGroup(0, bg);
      pass.dispatchWorkgroups(Math.ceil(TILE / 8), Math.ceil(TILE / 8));
      pass.end();
      d.queue.submit([enc.finish()]);
      const err = await d.popErrorScope();
      if (err) throw new Error(err.message);
    };
    const cp = await pipe(CELLS);
    const pp = await pipe(POD);
    const out = [];
    for (let org = 0; org < NCELL; org++) {
      const cs = scenes[org];
      const ab = new ArrayBuffer(cs.length * 96), f = new Float32Array(ab), w = new Uint32Array(ab);
      cs.forEach((c, m) => {
        const o = m * 24;
        f.set([c.x, c.y, c.dir[0], c.dir[1], c.col[0], c.col[1], c.col[2], c.reach, ...c.morph], o);
        w.set([c.b[0], c.b[1], c.b[2], c.id, c.f[0], c.f[1], c.f[2], 0, c.k[0], c.k[1], c.k[2], c.k[3]], o + 12);
      });
      const cb = d.createBuffer({ size: ab.byteLength, usage: U.STORAGE | U.COPY_DST });
      d.queue.writeBuffer(cb, 0, ab);
      const row = [];
      for (const px of ZOOMS) {
        const ub = new ArrayBuffer(32), dv = new DataView(ub);
        dv.setUint32(0, cs.length, true); dv.setUint32(4, TILE, true); dv.setUint32(8, org, true); dv.setFloat32(16, px, true);
        const u = d.createBuffer({ size: 32, usage: U.UNIFORM | U.COPY_DST });
        d.queue.writeBuffer(u, 0, ub);
        const img = d.createBuffer({ size: TILE * TILE * 16, usage: U.STORAGE | U.COPY_SRC });
        await go(cp, [{ binding: 0, resource: { buffer: u } }, { binding: 1, resource: { buffer: cb } }, { binding: 2, resource: { buffer: img } }]);
        row.push(await read(img, TILE * TILE * 16));
      }
      out.push(row);
    }
    // the copepod: two, at rest (antennae spread) and mid hop (swept back), 6 cell radii long
    const row = [];
    for (const px of ZOOMS) {
      const vb = new ArrayBuffer(96), vf = new Float32Array(vb), vu = new Uint32Array(vb);
      vf.set([0, 0, 1e6, 1e6, TILE, TILE, px, 1e9, 1, 1, 0, 0], 0);
      vu[20] = 1;
      const view = d.createBuffer({ size: 96, usage: U.UNIFORM | U.COPY_DST });
      d.queue.writeBuffer(view, 0, vb);
      const L = 6;
      // (PodDraw: a head of 80 bytes, then 48 a copepod for the 4 slots this module was made with: its place, heading
      // and length; sweep, brightness, gut; growth and where its pupils look)
      const db = new ArrayBuffer(80 + 48 * 4), df = new Float32Array(db), du = new Uint32Array(db);
      du[0] = 2;
      df.set([...pod.pig, 0, ...pod.gut, 0, ...pod.eye, 0, ...pod.edge, 0], 4);
      poses.forEach((p, k) => df.set(p.one, 20 + 12 * k));
      const pdb = d.createBuffer({ size: 80 + 48 * 4, usage: U.UNIFORM | U.COPY_DST });
      d.queue.writeBuffer(pdb, 0, db);
      const ptsb = d.createBuffer({ size: 8 * POD_PTS * 4, usage: U.STORAGE | U.COPY_DST });
      d.queue.writeBuffer(ptsb, 0, new Float32Array(poses.flatMap((p) => p.pts)));
      const tb = d.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST });
      d.queue.writeBuffer(tb, 0, new Uint32Array([TILE, 0, 0, 0]));
      const img = d.createBuffer({ size: TILE * TILE * 16, usage: U.STORAGE | U.COPY_SRC });
      await go(pp, [{ binding: 0, resource: { buffer: view } }, { binding: 1, resource: { buffer: pdb } }, { binding: 2, resource: { buffer: ptsb } }, { binding: 3, resource: { buffer: img } }, { binding: 4, resource: { buffer: tb } }]);
      row.push(await read(img, TILE * TILE * 16));
    }
    out.push(row);
    return out;
  }, { CELLS, POD, scenes, ZOOMS, TILE, pod: POD_COLOURS, NCELL, poses: podPoses(), POD_PTS });
  await browser.close();
  // tiles: NCELL + 1 rows (organisms, the copepod last) by 3 zooms, TILE square, RGB float32
  const buf = Buffer.alloc((NCELL + 1) * ZOOMS.length * TILE * TILE * 12);
  let o = 0;
  for (const row of tiles) for (const t of row) for (let i = 0; i < TILE * TILE; i++) { buf.writeFloatLE(t[4 * i], o); buf.writeFloatLE(t[4 * i + 1], o + 4); buf.writeFloatLE(t[4 * i + 2], o + 8); o += 12; }
  writeFileSync(out, buf);
  console.log('tiles:', out, `${NCELL + 1} x ${ZOOMS.length} of ${TILE} px, at ${ZOOMS.join(', ')} px a radius`);
}
