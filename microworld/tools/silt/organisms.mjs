// SILT's organisms (src/silt/organisms.js) measured and drawn alone, in headless Chromium's WebGPU (SwiftShader where
// there is no GPU):
//   node tools/silt/organisms.mjs [--out runs/silt/organisms.png] [--size 300] [--px 120]
// or, with --render runs/silt/render.raw, the eight in small mats at three zooms as the microworld draws them
// (tools/silt/scenes.mjs; tools/silt/sheet.py lays the tiles out beside silt_organisms_draft6.png)
// prints SILT_SUMS: each drawing's light summed over it by term (the species' colour, its wall's, its second colour,
// warm and cool granules, absolute tints, wall-tinted fringes), averaged over several seeds, and its outline's length,
// at --px a unit, for siltColor and fsPod to conserve light by; and writes a sheet of the eight organisms at full
// detail (each in its founder's colour, on black, no bloom) to set beside docs/lookdev/organisms/silt_organisms_draft6.png.
// Needs Playwright (NODE_PATH to a global install is enough).
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { siltOrganismsWGSL, siltPodWGSL, SILT_SUMS, SILT_DRAW_WGSL } from '../../src/silt/organisms.js';
import { FOUNDER_COLOURS, oklabToLinear } from '../../src/silt/palette.js';
import { POD_COLOURS } from '../../src/silt/copepod.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('--out', 'runs/silt/organisms.png'));
const renderOut = arg('--render', null);
const tile = +arg('--size', 300);
const PX = +arg('--px', 120);
const SEEDS = 6;
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

// what the organisms' WGSL takes from Tidemote's draw module
const STUBS = /* wgsl */ `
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
`;
const zeros = Object.fromEntries(Object.keys(SILT_SUMS).map((k) => [k, { p: 0, w: 0, s: 0, g: [0, 0], x: 0, xw: [0, 0, 0], o: 1 }]));
// one organism's light at v (its drawing's units), by term, and its outline's distance; for the colony dg its daughter
const MEASURE = /* wgsl */ `
struct M { l: SiltL, sd: f32 };
fn measure(org: u32, v: vec2f, seed: u32, px: f32, dg: f32) -> M {
  let c = SiltCtx(SILT_STROKE / px, 1.0 / px, seed, SILT_LIGHT, px);
  var m = M(siltZero(), 1e9);
  switch (org) {
    case 0u: {
      // (a colonial sphere is drawn whole by its body's drawer, its light summed analytically: nothing to measure)
    }
    case 1u: { m.l = siltTwin(v, c); m.sd = siltTwinSD(v); }
    case 2u: { m.l = siltLens(v, c); m.sd = siltLensSD(v); }
    case 3u: {
      m.l = siltStar(v, c);
      let n = siltStarN(seed);
      let a0 = siltR(seed, 6u) * TAU;
      let a = a0 + TAU / n * round(siltWrap(atan2(v.y, v.x) - a0) / (TAU / n));
      let u = vec2f(cos(a), sin(a));
      m.sd = min(abs(length(v) - 0.14), siltSeg(v, 0.14 * u, 0.92 * u).x);
    }
    case 4u: { m.l = siltBurr(v, c); m.sd = length(v) - siltBurrEdge(atan2(v.y, v.x)); }
    case 5u: { m.l = siltCiliate(v, c); m.sd = length(v) - 1.0; }
    default: {
      // a stretch of filament in the middle of a chain of 11, 1.7 radii a link: per radius of length, 1.7 of it
      let mom = vec2f(-1.7, 0.0);
      let kid = vec2f(1.7, 0.0);
      m.l = siltFilament(v, c, mom, kid, 5.0, 11.0);
    }
  }
  return m;
}
`;
const SUM = STUBS + siltOrganismsWGSL(zeros) + MEASURE + /* wgsl */ `
struct U { org: u32, n: u32, half: f32, px: f32, dg: f32, seed: u32, _a: u32, _b: u32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> rows: array<f32>;
// a row of the grid, summed: p, w, s, gx, gy, x's luminance, xw r g b, the outline's ring (its length times sqrt(2 pi) fl)
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let y = id.x;
  if (y >= u.n) { return; }
  let h = 2.0 * u.half / f32(u.n);
  var acc = array<f32, 10>();
  let fl = SILT_STROKE / u.px;
  for (var x = 0u; x < u.n; x++) {
    let v = vec2f(-u.half + (f32(x) + 0.5) * h, -u.half + (f32(y) + 0.5) * h);
    let m = measure(u.org, v, u.seed, u.px, u.dg);
    acc[0] += m.l.p; acc[1] += m.l.w; acc[2] += m.l.s; acc[3] += m.l.g.x; acc[4] += m.l.g.y;
    acc[5] += dot(m.l.x, SILT_LUMA); acc[6] += m.l.xw.r; acc[7] += m.l.xw.g; acc[8] += m.l.xw.b;
    acc[9] += exp(-m.sd * m.sd / (2.0 * fl * fl));
  }
  for (var k = 0u; k < 10u; k++) { rows[y * 10u + k] = acc[k] * h * h; }
}
`;
// the copepod's sums: x its edge, y its pigment, z its gut (full), w its eye; and its outline
const POD = siltPodWGSL(4) .replace(/@group\(0\) @binding\(0\) var<uniform> view: PodView;/, '@group(1) @binding(0) var<uniform> view: PodView;')
  .replace(/@group\(0\) @binding\(1\) var<uniform> pd: PodDraw;/, '@group(1) @binding(1) var<uniform> pd: PodDraw;') + /* wgsl */ `
struct U { org: u32, n: u32, half: f32, px: f32, dg: f32, seed: u32, _a: u32, _b: u32 };
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> rows: array<f32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let y = id.x;
  if (y >= u.n) { return; }
  let h = 2.0 * u.half / f32(u.n);
  var acc = array<f32, 10>();
  let fl = SILT_STROKE / u.px;
  for (var x = 0u; x < u.n; x++) {
    let v = vec2f(-u.half + (f32(x) + 0.5) * h, -u.half + (f32(y) + 0.5) * h);
    let l = podSum(v, u.dg, u.px);
    acc[0] += l.x; acc[1] += l.y; acc[2] += l.z; acc[3] += l.w;
    let sd = podBody(v);
    acc[9] += exp(-sd * sd / (2.0 * fl * fl));
  }
  for (var k = 0u; k < 10u; k++) { rows[y * 10u + k] = acc[k] * h * h; }
}
`;
// the sheet: each organism at full detail, its light by term in its founder's colours
const DRAW = STUBS + siltOrganismsWGSL(zeros) + MEASURE + /* wgsl */ `
struct D { org: u32, n: u32, half: f32, px: f32, col: vec4f, wall: vec4f, second: vec4f };
@group(0) @binding(0) var<uniform> d: D;
@group(0) @binding(1) var<storage, read_write> img: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= d.n || id.y >= d.n) { return; }
  let h = 2.0 * d.half / f32(d.n);
  let v = vec2f(-d.half + (f32(id.x) + 0.5) * h, -d.half + (f32(id.y) + 0.5) * h);
  let m = measure(d.org, v, 1234567u, d.px, 1.0);
  let col = d.col.rgb;
  let wall = d.wall.rgb;
  let mean = (col.r + col.g + col.b) / 3.0;
  let wn = wall / max(max(wall.r, max(wall.g, wall.b)), 1e-6);
  let xs = dot(col, SILT_LUMA) / SILT_REF;
  let rgb = col * m.l.p + wall * m.l.w + d.second.rgb * m.l.s + (vec3f(1.15, 0.98, 0.75) * m.l.g.x + vec3f(0.75, 0.9, 1.2) * m.l.g.y) * mean
    + (m.l.x + m.l.xw * wn) * xs;
  img[id.y * d.n + id.x] = vec4f(rgb, 1.0);
}
`;

const names = ['Colonial sphere', 'Twin jelly cell', 'Lens', 'Spoked star', 'Glass burr', 'Ciliated sphere', 'Filament', 'Copepod'];
const keys = ['colony', 'twin', 'lens', 'star', 'burr', 'ciliate', 'filament', 'copepod'];
// each drawing's reach (its units), and how many of them its sheet tile spans
const halfOf = [1.05, 2.0, 1.1, 1.12, 1.15, 1.2, 1.0, 1.1];
const lin = (f) => oklabToLinear([f.L, f.C * Math.cos(f.oklabHue), f.C * Math.sin(f.oklabHue)]).map((v) => Math.max(0, v));

if (renderOut) {
  const { renderSheet } = await import('./scenes.mjs');
  await renderSheet(chromium, resolve(renderOut));
  process.exit(0);
}
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader'] });
const page = await browser.newPage();
// (a file page: WebGPU needs a secure context)
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out + '.html', '<html><body></body></html>');
await page.goto('file://' + out + '.html');
page.on('console', (m) => console.log('page:', m.text()));
const res = await page.evaluate(async ({ SUM, POD, DRAW, halfOf, PX, SEEDS, tile, cols }) => {
  const a = await navigator.gpu.requestAdapter();
  const d = await a.requestDevice();
  const U = GPUBufferUsage;
  const run = async (code, entries, n, wx, wy = 1) => {
    const m = d.createShaderModule({ code });
    const info = await m.getCompilationInfo();
    const errs = info.messages.filter((x) => x.type === 'error');
    if (errs.length) throw new Error(errs.map((e) => `${e.lineNum}: ${e.message}`).join('\n'));
    d.pushErrorScope('validation');
    const p = d.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'main' } });
    const bg = d.createBindGroup({ layout: p.getBindGroupLayout(0), entries });
    const enc = d.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(p); pass.setBindGroup(0, bg);
    // (its group 1, genomes or the copepod's view and draw, is never read here: not in its layout)
    pass.dispatchWorkgroups(wx, wy);
    pass.end();
    d.queue.submit([enc.finish()]);
    const err = await d.popErrorScope();
    if (err) throw new Error(err.message);
  };
  const read = async (buf, size) => {
    const st = d.createBuffer({ size, usage: U.COPY_DST | U.MAP_READ });
    const enc = d.createCommandEncoder();
    enc.copyBufferToBuffer(buf, 0, st, 0, size);
    d.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    return new Float32Array(st.getMappedRange().slice(0));
  };
  const sums = async (code, org, half, dg, seed, px) => {
    const n = Math.ceil(2 * half * px);
    const u = d.createBuffer({ size: 32, usage: U.UNIFORM | U.COPY_DST });
    const ab = new ArrayBuffer(32), dv = new DataView(ab);
    dv.setUint32(0, org, true); dv.setUint32(4, n, true); dv.setFloat32(8, half, true); dv.setFloat32(12, px, true);
    dv.setFloat32(16, dg, true); dv.setUint32(20, seed, true);
    d.queue.writeBuffer(u, 0, ab);
    const rows = d.createBuffer({ size: n * 40, usage: U.STORAGE | U.COPY_SRC });
    await run(code, [{ binding: 0, resource: { buffer: u } }, { binding: 1, resource: { buffer: rows } }], n, Math.ceil(n / 64));
    const f = await read(rows, n * 40);
    const t = new Array(10).fill(0);
    for (let y = 0; y < n; y++) for (let k = 0; k < 10; k++) t[k] += f[y * 10 + k];
    return t;
  };
  const mean = async (code, org, half, dg, px) => {
    const t = new Array(10).fill(0);
    for (let s = 0; s < SEEDS; s++) (await sums(code, org, half, dg, 977 + 7919 * s, px)).forEach((v, k) => { t[k] += v / SEEDS; });
    return t;
  };
  const out = {};
  for (let org = 0; org < 7; org++) out[org] = await mean(SUM, org, halfOf[org], 0, PX);
  out.daughter = await mean(SUM, 0, halfOf[0], 1, PX);
  out.pod = await sums(POD, 0, halfOf[7], 0, 0, PX * 2);
  out.podSwept = await sums(POD, 0, halfOf[7], 1, 0, PX * 2);
  // the sheet
  const sheet = [];
  for (let org = 0; org < 7; org++) {
    const n = tile;
    const u = d.createBuffer({ size: 64, usage: U.UNIFORM | U.COPY_DST });
    const ab = new ArrayBuffer(64), dv = new DataView(ab), f = new Float32Array(ab);
    dv.setUint32(0, org, true); dv.setUint32(4, n, true); dv.setFloat32(8, halfOf[org], true); dv.setFloat32(12, n / (2 * halfOf[org]), true);
    f.set(cols[org].col, 4); f.set(cols[org].wall, 8); f.set(cols[org].second, 12);
    d.queue.writeBuffer(u, 0, ab);
    const img = d.createBuffer({ size: n * n * 16, usage: U.STORAGE | U.COPY_SRC });
    await run(DRAW, [{ binding: 0, resource: { buffer: u } }, { binding: 1, resource: { buffer: img } }], n, Math.ceil(n / 8), Math.ceil(n / 8));
    sheet.push(Array.from(await read(img, n * n * 16)));
  }
  return { out, sheet };
}, { SUM, POD, DRAW, halfOf, PX, SEEDS, tile, cols: FOUNDER_COLOURS.slice(0, 7).map((f) => {
  const col = lin(f);
  const lum = col[0] * 0.2126 + col[1] * 0.7152 + col[2] * 0.0722;
  const w = col.map((v, k) => 0.4 * v + 0.6 * lum * [0.89, 1, 1.26][k]);
  const wl = w[0] * 0.2126 + w[1] * 0.7152 + w[2] * 0.0722;
  const wall = col.map((v, k) => (0.45 * v / lum + 0.55 * w[k] / wl) * 0.8 * (lum / 0.34));
  const s = oklabToLinear([f.L - 0.06, f.C * Math.cos(f.oklabHue + 0.2094), f.C * Math.sin(f.oklabHue + 0.2094)]).map((v) => Math.max(0, v));
  return { col: [...col, 0], wall: [...wall, 0], second: [...s, 0] };
}) });
await browser.close();

const r4 = (x) => +x.toPrecision(3);
const SUMS = {};
for (let org = 0; org < 7; org++) {
  const t = res.out[org];
  const k = keys[org];
  const fl = 0.53 / PX;
  const o = { p: r4(t[0]), w: r4(t[1]), s: r4(t[2]), g: [r4(t[3]), r4(t[4])], x: r4(t[5]), xw: [r4(t[6]), r4(t[7]), r4(t[8])], o: r4(t[9] / (fl * 2.5066283)) };
  if (k === 'filament') { for (const f of ['p', 'w', 's', 'x']) o[f] = r4(o[f] / 1.7); o.g = o.g.map((v) => r4(v / 1.7)); o.xw = o.xw.map((v) => r4(v / 1.7)); o.o = 2; }
  if (k === 'colony') { o.o = 6.28; o.dp = r4((res.out.daughter[0] - t[0]) * 9 / 8); o.ds = r4((res.out.daughter[2] - t[2]) * 9); }
  SUMS[k] = o;
}
const pod = res.out.pod, flp = 0.53 / (PX * 2);
SUMS.copepod = { edge: r4(pod[0]), pig: r4(pod[1]), gut: r4(pod[2]), eye: r4(pod[3]), o: r4(pod[9] / (flp * 2.5066283)), sweptEdge: r4(res.out.podSwept[0]) };
console.log('SILT_SUMS =', JSON.stringify(SUMS, null, 1));

// the sheet, as a PPM-free PNG through a tiny encoder (no dependencies)
const zlib = await import('node:zlib');
const W = tile * 7, H = tile;
const px = Buffer.alloc((W * 3 + 1) * H);
const tone = (v) => { const t = 1 - Math.exp(-1.25 * v); const s = t <= 0.0031308 ? 12.92 * t : 1.055 * Math.pow(Math.min(1, t), 1 / 2.4) - 0.055; return Math.round(Math.max(0, Math.min(1, s)) * 255); };
for (let y = 0; y < H; y++) {
  px[y * (W * 3 + 1)] = 0;
  for (let o = 0; o < 7; o++) for (let x = 0; x < tile; x++) {
    const i = (y * tile + x) * 4, j = y * (W * 3 + 1) + 1 + (o * tile + x) * 3, s = res.sheet[o];
    px[j] = tone(s[i]); px[j + 1] = tone(s[i + 1]); px[j + 2] = tone(s[i + 2]);
  }
}
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
const chunk = (t, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(t, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(px)), chunk('IEND', Buffer.alloc(0))]));
console.log('sheet:', out, names.slice(0, 7).join(', '));
