// The copepod at each extreme of each functional gene (src/silt/copepod.js GENES: size, sense, flash, thrust and store
// at 0 and at 1, the others at 0.5), and a founder (all at 0.5), drawn by the copepod pass's own fsPod
// (src/silt/organisms.js siltPodWGSL) over each pixel of a tile in headless Chromium's WebGPU, from its soft body
// (src/silt/podbody.js) settled at rest, heading up. The founder and the flash extremes are drawn startled, with the
// cloud of light their startle left behind them. Each tile is drawn at the same scale (a 9.5 mm copepod 140 px long),
// so the size gene shows as its length.
//   node tools/silt/copepod_genes.mjs runs/silt/copepod_genes.raw
// writes the tiles (linear light, float RGB) for tools/silt/copepod_sheet.py to lay out beside the reference.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';
import { siltPodWGSL } from '../../src/silt/organisms.js';
import { packPodDraw, podColours, podClouds, traits } from '../../src/silt/copepod.js';
import { createBody, stepBody, podDrawPoints, tailEnd, POD_PTS, BODY } from '../../src/silt/podbody.js';

// (at rest without its idle contractions, so each tile's pose is the same)
BODY.idle = 0;

// (Playwright, from wherever it is installed: NODE_PATH or the project)
const { chromium } = createRequire(import.meta.url)('playwright');

// (a founder's length in pixels: 140, or COPEPOD_PX for a closer look; the tiles grow with it)
const PX = +(process.env.COPEPOD_PX || 140);
export const TW = Math.round(500 * PX / 140), TH = Math.round(440 * PX / 140), PX_PER_MM = PX / 9.5;
// the copepods: [label, genes, startled]
const base = { size: 0.5, sense: 0.5, flash: 0.5, thrust: 0.5, store: 0.5, shell: 0.5, inner: 0.5, pigment: 0.5, light: 0.5 };
export const CASES = [['founder (all 0.5), startled', base, true]];
// (COPEPOD_ONLY: the founder alone, for a closer look)
if (!process.env.COPEPOD_ONLY) for (const k of ['size', 'sense', 'flash', 'thrust', 'store']) for (const v of [0, 1]) CASES.push([`${k} ${v}`, { ...base, [k]: v }, k === 'flash']);

function copepod(genes, startled) {
  // world units: pixels, so a length of tr.mm * PX_PER_MM
  const tr = traits(genes), len = tr.mm * PX_PER_MM;
  const q = { x: TW / 2, y: TH * 0.36, heading: -Math.PI / 2, len, grow: 1, genes, seed: 12345, energy: 0.8, emax: tr.emax };
  const b = createBody(q);
  b.seed = 0;
  for (let k = 0; k < 120; k++) stepBody(b, q, q.x, q.y, 1 / 60);
  const d = podDrawPoints(b, { ...q, seed: q.seed });
  const look = { x: d.cx, y: d.cy, len, reach: d.reach, pts: Array.from(d.pts), eyeR: d.eyeR, seed: q.seed, bright: 1, gut: 1, grow: 1,
    sense: genes.sense, flash: genes.flash, thrust: genes.thrust, store: genes.store, colours: podColours(genes) };
  // (its cloud as the page gives it, podClouds: where its tail was when startled, and drifted back a little since)
  const [tx, ty] = tailEnd(b);
  const clouds = startled ? podClouds([{ genes, len, cloud: { x: tx, y: ty + 0.3 * len, t: 0.5, r: (0.25 + 0.2 * genes.flash) * len, seed: 777 } }]) : [];
  return { look, clouds };
}

const N = 4;
const WGSL = siltPodWGSL(N).replace('@fragment fn fsPod', 'fn fsPod') + /* wgsl */ `
struct T { w: u32, h: u32, _a: u32, _b: u32 };
@group(0) @binding(3) var<storage, read_write> img: array<vec4f>;
@group(0) @binding(4) var<uniform> t: T;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= t.w || id.y >= t.h) { return; }
  let p = vec2f(id.xy) + 0.5;
  var acc = vec3f(0.0);
  for (var k = 0u; k < pd.n.y; k++) {
    let c = pd.clouds[k];
    let h = c.a.z * 1.6 + 4.0 * c.b.w;
    if (max(abs(p.x - c.a.x), abs(p.y - c.a.y)) > h) { continue; }
    acc += fsPod(PodVO(vec4f(0.0), p - c.a.xy, k, 1u)).all.rgb;
  }
  for (var k = 0u; k < pd.n.x; k++) {
    let q = pd.pods[k];
    let v = (p - q.a.xy) / q.a.z;
    if (max(abs(v.x), abs(v.y)) > q.a.w) { continue; }
    let o = fsPod(PodVO(vec4f(0.0), v, k, 0u)).all;
    acc = acc * (1.0 - o.a) + o.rgb;
  }
  img[id.y * t.w + id.x] = vec4f(acc, 1.0);
}
`;

const out = process.argv[2] || 'runs/silt/copepod_genes.raw';
const jobs = CASES.map(([, g, st]) => { const c = copepod(g, st); return { draw: Array.from(packPodDraw([c.look], c.clouds, N)), pts: c.look.pts }; });
const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader'] });
const page = await browser.newPage();
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out + '.html', '<html><body></body></html>');
await page.goto('file://' + out + '.html');
page.on('console', (m) => console.log('page:', m.text()));
const tiles = await page.evaluate(async ({ WGSL, jobs, TW, TH, POD_PTS, N }) => {
  const a = await navigator.gpu.requestAdapter();
  const d = await a.requestDevice();
  const U = GPUBufferUsage;
  const m = d.createShaderModule({ code: WGSL });
  const errs = (await m.getCompilationInfo()).messages.filter((x) => x.type === 'error');
  if (errs.length) throw new Error(errs.map((e) => `${e.lineNum}: ${e.message}`).join('\n'));
  const p = d.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'main' } });
  // the view: no camera, one world unit a pixel (ppu 1), its gains 1
  const vb = new ArrayBuffer(96), vf = new Float32Array(vb);
  vf.set([0, 0, 1e6, 1e6, TW, TH, 1, 1e9, 1, 1, 0, 0], 0);
  const view = d.createBuffer({ size: 96, usage: U.UNIFORM | U.COPY_DST });
  d.queue.writeBuffer(view, 0, vb);
  const tb = d.createBuffer({ size: 16, usage: U.UNIFORM | U.COPY_DST });
  d.queue.writeBuffer(tb, 0, new Uint32Array([TW, TH, 0, 0]));
  const out = [];
  for (const j of jobs) {
    const db = new Float32Array(j.draw);
    const pdb = d.createBuffer({ size: db.byteLength, usage: U.UNIFORM | U.COPY_DST });
    d.queue.writeBuffer(pdb, 0, db);
    const ptsb = d.createBuffer({ size: 8 * POD_PTS * N, usage: U.STORAGE | U.COPY_DST });
    d.queue.writeBuffer(ptsb, 0, new Float32Array(j.pts));
    const img = d.createBuffer({ size: TW * TH * 16, usage: U.STORAGE | U.COPY_SRC });
    d.pushErrorScope('validation');
    const bg = d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: view } }, { binding: 1, resource: { buffer: pdb } },
      { binding: 2, resource: { buffer: ptsb } }, { binding: 3, resource: { buffer: img } }, { binding: 4, resource: { buffer: tb } }] });
    const enc = d.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(p); pass.setBindGroup(0, bg);
    pass.dispatchWorkgroups(Math.ceil(TW / 8), Math.ceil(TH / 8));
    pass.end();
    const st = d.createBuffer({ size: TW * TH * 16, usage: U.COPY_DST | U.MAP_READ });
    enc.copyBufferToBuffer(img, 0, st, 0, TW * TH * 16);
    d.queue.submit([enc.finish()]);
    const err = await d.popErrorScope();
    if (err) throw new Error(err.message);
    await st.mapAsync(GPUMapMode.READ);
    out.push(Array.from(new Float32Array(st.getMappedRange().slice(0))));
  }
  return out;
}, { WGSL, jobs, TW, TH, POD_PTS, N });
await browser.close();
const buf = Buffer.alloc(tiles.length * TW * TH * 12);
let o = 0;
for (const t of tiles) for (let i = 0; i < TW * TH; i++) { buf.writeFloatLE(t[4 * i], o); buf.writeFloatLE(t[4 * i + 1], o + 4); buf.writeFloatLE(t[4 * i + 2], o + 8); o += 12; }
writeFileSync(out, buf);
writeFileSync(out + '.json', JSON.stringify({ TW, TH, labels: CASES.map((c) => c[0]), mm: CASES.map(([, g]) => traits(g).mm) }));
console.log('tiles:', out, `${tiles.length} of ${TW} x ${TH} px`);
