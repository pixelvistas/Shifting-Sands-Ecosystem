// SILT's husks beside the organisms they were (docs/ORGANISMS.md, Husks): each catalogue cell's organism alive, then
// its dead form (siltHuskColor, src/silt/organisms.js) fresh, half rotted and nearly gone, each in its founder's
// colour on black, no bloom, each tile its husk's whole quad (a faint frame at its edge), in headless Chromium's WebGPU (SwiftShader where there is no GPU):
//   node tools/silt/husks.mjs [--out docs/lookdev/organisms/husk_forms.png] [--size 240]
// The colonial sphere alive is drawn here from its parts (siltSphereHalf front and back, its wall and three daughters),
// as siltColonyColor draws a body's drawer. Needs Playwright (NODE_PATH to a global install is enough).
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { siltOrganismsWGSL, SILT_SUMS, SILT_DRAW_WGSL } from '../../src/silt/organisms.js';
import { FOUNDER_COLOURS, oklabToLinear } from '../../src/silt/palette.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('--out', 'docs/lookdev/organisms/husk_forms.png'));
const tile = +arg('--size', 240);
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

// the parts of the drawing module the husks need, cut out of it (the rest needs Tidemote's draw module)
const cut = (from, to) => { const a = SILT_DRAW_WGSL.indexOf(from), b = to ? SILT_DRAW_WGSL.indexOf(to, a) : SILT_DRAW_WGSL.length; if (a < 0 || b < 0) throw new Error(from); return SILT_DRAW_WGSL.slice(a, b); };
const HUSK = cut('fn siltRgb(', '// A colonial sphere') + cut('// SILT: a husk drawn as the dead form', null);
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
// form: SILT_ORG + 1; rot < 0: alive
const DRAW = STUBS + siltOrganismsWGSL(SILT_SUMS) + HUSK + /* wgsl */ `
struct D { form: u32, n: u32, rot: f32, seed: u32, col: vec4f, wall: vec4f, second: vec4f, husk: vec4f };
@group(0) @binding(0) var<uniform> d: D;
@group(0) @binding(1) var<storage, read_write> img: array<vec4f>;
fn alive(w: vec2f, px: f32) -> vec3f {
  var S = 0.72;
  switch (d.form) {
    case 2u: { S = 0.6; }
    case 3u: { S = 0.85; }
    case 4u: { S = 0.85; }
    case 5u: { S = 0.75; }
    case 6u: { S = 0.78; }
    default: {}
  }
  // (alive at the size its husk is drawn: its unit SILT_HUSK_PAD of the quad's)
  let Sp = S * SILT_HUSK_PAD;
  let v = w / Sp;
  let c = SiltCtx(SILT_STROKE / (px * Sp), 1.0 / (px * Sp), d.seed, SILT_LIGHT, px * Sp);
  let col = d.col.rgb;
  let xs = dot(col, SILT_LUMA) / SILT_REF;
  if (d.form == 1u) {
    // the colonial sphere: its cells seen through it, its wall, three daughters
    var acc = vec3f(0.0);
    let r2 = dot(v, v);
    if (r2 < 0.9999) {
      let z = sqrt(1.0 - r2);
      acc += col * 0.6 * (siltSphereHalf(vec3f(v, z), v, d.seed, false, c.fl) + siltSphereHalf(vec3f(v, -z), v, d.seed, true, c.fl));
    }
    let hw = max(0.006, c.fl);
    acc += SILT_HULL * xs * 6.0 * exp(-(length(v) - 1.015) * (length(v) - 1.015) / (2.0 * hw * hw)) * (0.006 / hw);
    for (var k = 0u; k < 3u; k++) {
      let a = TAU * (f32(k) / 3.0 + siltR(d.seed, 40u + k));
      let dg = siltDaughter(v, 0.45 * vec2f(cos(a), sin(a)), d.seed, k, c.fl);
      acc += d.second.rgb * 1.4 * dg.val;
    }
    return acc;
  }
  var L = siltZero();
  switch (d.form) {
    case 2u: { L = siltTwin(v, c); }
    case 3u: { L = siltLens(v, c); }
    case 4u: { L = siltStar(v, c); }
    case 5u: { L = siltBurr(v, c); }
    default: { L = siltCiliate(v, c); }
  }
  return siltRgb(L, col, d.wall.rgb, d.second.rgb, xs);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= d.n || id.y >= d.n) { return; }
  // (the husk's whole quad, radius 1, and a little past it, its edge marked faintly: anything clipped would show)
  let half = 1.06;
  let h = 2.0 * half / f32(d.n);
  let w = vec2f(-half + (f32(id.x) + 0.5) * h, -half + (f32(id.y) + 0.5) * h);
  let px = 1.0 / h;
  var rgb = vec3f(0.0);
  if (d.rot < 0.0) { rgb = alive(w, px); }
  else { rgb = siltHuskColor(w, d.form, d.husk.rgb, px, d.seed, d.rot).rgb; }
  let e = abs(max(abs(w.x), abs(w.y)) - 1.0);
  rgb += vec3f(0.05) * (1.0 - smoothstep(0.0, 1.5 / px, e));
  img[id.y * d.n + id.x] = vec4f(rgb, 1.0);
}
`;

// rows: the organism (SILT_ORG + 1) and its founder colour's index in FOUNDER_COLOURS
const rows = [
  { name: 'Lens', form: 3, f: 3 },
  { name: 'Spoked star', form: 4, f: 4 },
  { name: 'Glass burr', form: 5, f: 6 },
  { name: 'Colonial sphere', form: 1, f: 0 },
  { name: 'Twin jelly cell', form: 2, f: 1 },
  { name: 'Ciliated sphere', form: 6, f: 2 },
];
const stages = [-1, 0, 0.5, 0.85];
const lin = (f) => oklabToLinear([f.L, f.C * Math.cos(f.oklabHue), f.C * Math.sin(f.oklabHue)]).map((v) => Math.max(0, v));
const luma = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
// huskTone (src/shaders.js), matterGain 1
const huskTone = (h, r) => { const l = Math.max(luma(h), 0.04); const pale = [0.62, 0.56, 0.47].map((v) => v * l / 0.5617); return h.map((v, k) => (v + (pale[k] - v) * (0.25 + 0.65 * r)) * (1 - 0.6 * r) * 1.1); };
const jobs = [];
for (const r of rows) {
  const f = FOUNDER_COLOURS[r.f];
  const col = lin(f);
  const lum = luma(col);
  const w = col.map((v, k) => 0.4 * v + 0.6 * lum * [0.89, 1, 1.26][k]);
  const wl = luma(w);
  const wall = col.map((v, k) => (0.45 * v / lum + 0.55 * w[k] / wl) * 0.8 * (lum / 0.34));
  const second = oklabToLinear([f.L - 0.06, f.C * Math.cos(f.oklabHue + 0.2094), f.C * Math.sin(f.oklabHue + 0.2094)]).map((v) => Math.max(0, v));
  for (const s of stages) jobs.push({ form: r.form, rot: s, col, wall, second, husk: huskTone(col, Math.max(0, s)) });
}

const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader'] });
const page = await browser.newPage();
mkdirSync(dirname(out), { recursive: true });
const html = out + '.html';
writeFileSync(html, '<html><body></body></html>');
await page.goto('file://' + html);
const tiles = await page.evaluate(async ({ DRAW, jobs, n }) => {
  const a = await navigator.gpu.requestAdapter();
  const d = await a.requestDevice();
  const U = GPUBufferUsage;
  const m = d.createShaderModule({ code: DRAW });
  const errs = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (errs.length) throw new Error(errs.map((e) => `${e.lineNum}: ${e.message}`).join('\n'));
  const p = d.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'main' } });
  const res = [];
  for (const j of jobs) {
    const u = d.createBuffer({ size: 80, usage: U.UNIFORM | U.COPY_DST });
    const ab = new ArrayBuffer(80), dv = new DataView(ab), f = new Float32Array(ab);
    dv.setUint32(0, j.form, true); dv.setUint32(4, n, true); dv.setFloat32(8, j.rot, true); dv.setUint32(12, 1234567, true);
    f.set(j.col, 4); f.set(j.wall, 8); f.set(j.second, 12); f.set(j.husk, 16);
    d.queue.writeBuffer(u, 0, ab);
    const img = d.createBuffer({ size: n * n * 16, usage: U.STORAGE | U.COPY_SRC });
    const bg = d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: u } }, { binding: 1, resource: { buffer: img } }] });
    const st = d.createBuffer({ size: n * n * 16, usage: U.COPY_DST | U.MAP_READ });
    const enc = d.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(p); pass.setBindGroup(0, bg); pass.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8)); pass.end();
    enc.copyBufferToBuffer(img, 0, st, 0, n * n * 16);
    d.queue.submit([enc.finish()]);
    await st.mapAsync(GPUMapMode.READ);
    res.push(Array.from(new Float32Array(st.getMappedRange().slice(0))));
  }
  return res;
}, { DRAW, jobs, n: tile });
await browser.close();

// raw tiles for the labelled sheet (tools/silt/husk_sheet.py), and an unlabelled PNG
const NC = stages.length, NR = rows.length;
const W = tile * NC, H = tile * NR;
const tone = (v) => { const t = 1 - Math.exp(-1.25 * v); const s = t <= 0.0031308 ? 12.92 * t : 1.055 * Math.pow(Math.min(1, t), 1 / 2.4) - 0.055; return Math.round(Math.max(0, Math.min(1, s)) * 255); };
const zlib = await import('node:zlib');
const px = Buffer.alloc((W * 3 + 1) * H);
for (let r = 0; r < NR; r++) for (let c = 0; c < NC; c++) {
  const t = tiles[r * NC + c];
  for (let y = 0; y < tile; y++) for (let x = 0; x < tile; x++) {
    const i = (y * tile + x) * 4, Y = r * tile + y, j = Y * (W * 3 + 1) + 1 + (c * tile + x) * 3;
    px[j] = tone(t[i]); px[j + 1] = tone(t[i + 1]); px[j + 2] = tone(t[i + 2]);
  }
}
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
const chunk = (t, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(t, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(px)), chunk('IEND', Buffer.alloc(0))]));
console.log('husk sheet:', out, '| rows:', rows.map((r) => r.name).join(', '), '| columns: alive, dead fresh, half rotted, nearly gone');
