// SILT's organisms drawn alone (src/silt/organisms.js), offscreen in headless Chromium's WebGPU (SwiftShader where there
// is no GPU), for looking at and for measuring:
//   node tools/silt/organisms.mjs [--out runs/silt/organisms.png] [--size 260]
// writes a sheet of the seven catalogue organisms at three radii (12, 30 and 110 px), as cellColor draws them (no
// cilia, no contacts, no animation), and prints each one's area / pi (radii squared), its outline's length against a
// disc's of the same area (in 25ths) and the mean of its light over the outline before SILT_GAIN: the numbers
// SILT_MEASURED in organisms.js holds. Needs Playwright (NODE_PATH to a global install is enough).
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { SILT_ORGANISMS_WGSL, SILT_PLAN } from '../../src/silt/organisms.js';
import { FOUNDER_COLOURS } from '../../src/silt/palette.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = resolve(arg('--out', 'runs/silt/organisms.png'));
const tile = +arg('--size', 260);
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

// the founders' colours by plan (catalogue order: colony, twin, lens, star, burr, ciliate, filament)
const colOf = { 0: 0, 3: 1, 5: 2, 1: 3, 2: 4, 8: 5, 10: 6 };
const plans = [SILT_PLAN.colony, SILT_PLAN.ciliate, SILT_PLAN.lens, SILT_PLAN.star, SILT_PLAN.burr, SILT_PLAN.twin, SILT_PLAN.filament];
const names = ['Colonial sphere', 'Ciliated sphere', 'Lens', 'Spoked star', 'Glass burr', 'Twin jelly cell', 'Filament'];

// what the organisms' WGSL takes from Tidemote's draw module
const STUBS = /* wgsl */ `
const TAU = 6.28318530718;
const TO_LIGHT = vec2f(-0.633, -0.774);
fn sqr(x: f32) -> f32 { return x * x; }
fn atan2z(y: f32, x: f32) -> f32 { return select(atan2(y, x), 0.0, x == 0.0 && y == 0.0); }
fn pcgHash(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn renderHash(id: u32) -> f32 { return f32(pcgHash(id)) / 4294967296.0; }
fn smin(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / max(k, 1e-5); return min(a, b) - h * h * k * 0.25; }
fn sdSeg(p: vec2f, a: vec2f, b: vec2f) -> f32 { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0); return length(pa - ba * h); }
fn polygonRadius(a: f32, sides: f32, roundness: f32) -> f32 { let sector = TAU / sides; let th = a - sector * floor(a / sector + 0.5); return mix(cos(sector * 0.5) / cos(th), 1.0, roundness); }
fn cellWhite(col: vec3f) -> vec3f { return mix(col, vec3f(dot(col, vec3f(0.2126, 0.7152, 0.0722))) * vec3f(0.89, 1.0, 1.26), 0.6); }
`;
const SHADER = STUBS + SILT_ORGANISMS_WGSL + /* wgsl */ `
struct U { plan: u32, mode: u32, rpx: f32, size: f32, col: vec4f, s: vec2f, seed: f32, _p: f32 };
@group(0) @binding(0) var<uniform> u: U;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = array<vec2f, 3>(vec2f(-1.0, -1.0), vec2f(3.0, -1.0), vec2f(-1.0, 3.0));
  return vec4f(p[i], 0.0, 1.0);
}
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let q = (fc.xy - u.size * 0.5) / u.rpx * vec2f(1.0, -1.0);
  let aa = 0.75 / u.rpx;
  let sd = siltSD(u.plan, q, u.s);
  let body = 1.0 - smoothstep(-aa, aa, sd);
  let l = siltLook(u.plan, q, u.s, u.rpx, aa, u.seed);
  if (u.mode == 1u) {
    // measuring: coverage, light (gain taken off), the outline's band (a pixel wide), 1
    let raw = (l.c + l.w) / siltGain(u.plan);
    return vec4f(body, raw * body, select(0.0, 1.0, abs(sd) * u.rpx < 0.5), 1.0);
  }
  let lum = dot(u.col.rgb, vec3f(0.2126, 0.7152, 0.0722));
  let tint = lum * select(vec3f(0.78, 0.90, 1.18), vec3f(1.2, 0.98, 0.7), l.t > 0.0) * abs(l.t);
  let lin = (u.col.rgb * max(l.c, 0.0) + cellWhite(u.col.rgb) * max(l.w, 0.0) + tint + l.x * lum) * body * 0.42;
  // a filmic shoulder, then sRGB
  let tm = lin / (1.0 + lin * 0.6);
  return vec4f(pow(clamp(tm, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)), 1.0);
}`;

const page = `<!doctype html><canvas id=c></canvas><script>
window.run = async (shader, jobs, size, mSize) => {
  const ad = await navigator.gpu.requestAdapter();
  const dev = await ad.requestDevice();
  const errs = [];
  dev.addEventListener('uncapturederror', (e) => errs.push(e.error.message));
  const mod = dev.createShaderModule({ code: shader });
  const info = await mod.getCompilationInfo();
  for (const m of info.messages) if (m.type === 'error') errs.push(m.lineNum + ':' + m.linePos + ' ' + m.message);
  if (errs.length) return { errs };
  const mk = (fmt) => dev.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs' }, fragment: { module: mod, entryPoint: 'fs', targets: [{ format: fmt }] } });
  const pView = mk('rgba8unorm'), pMeas = mk('rgba32float');
  const ub = dev.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const draw = async (p, j, fmt, sz, bpp) => {
    const tex = dev.createTexture({ size: [sz, sz], format: fmt, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const bpr = Math.ceil(sz * bpp / 256) * 256, buf = dev.createBuffer({ size: bpr * sz, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const a = new ArrayBuffer(48), f = new Float32Array(a), w = new Uint32Array(a);
    w[0] = j.plan; w[1] = fmt === 'rgba32float' ? 1 : 0; f[2] = j.rpx; f[3] = sz; f.set(j.col, 4); f[8] = j.s[0]; f[9] = j.s[1]; f[10] = j.seed;
    dev.queue.writeBuffer(ub, 0, a);
    const bg = dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ub } }] });
    const enc = dev.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: tex.createView(), loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
    pass.setPipeline(p); pass.setBindGroup(0, bg); pass.draw(3); pass.end();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: bpr }, [sz, sz]);
    dev.queue.submit([enc.finish()]);
    await buf.mapAsync(GPUMapMode.READ);
    const copy = buf.getMappedRange().slice(0); buf.unmap();
    return { copy, bpr };
  };
  const out = [];
  for (const j of jobs) {
    const res = {};
    if (j.measure) {
      const { copy, bpr } = await draw(pMeas, j, 'rgba32float', mSize, 16);
      let cov = 0, light = 0, band = 0;
      for (let y = 0; y < mSize; y++) { const row = new Float32Array(copy, y * bpr, mSize * 4); for (let x = 0; x < mSize; x++) { cov += row[4 * x]; light += row[4 * x + 1]; band += row[4 * x + 2]; } }
      res.area = cov / (j.rpx * j.rpx) / Math.PI; res.mean = light / cov; res.perim = band / j.rpx;
    } else {
      const { copy, bpr } = await draw(pView, j, 'rgba8unorm', size, 4);
      const px = new Uint8ClampedArray(size * size * 4);
      for (let y = 0; y < size; y++) px.set(new Uint8Array(copy, y * bpr, size * 4), y * size * 4);
      res.px = Array.from(px);
    }
    out.push(res);
  }
  return { errs, out };
};
</script>`;

const browser = await chromium.launch({ args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-webgpu-adapter=swiftshader', '--disable-gpu-watchdog'] });
const pg = await browser.newPage();
// (WebGPU wants a secure context: a file is one, a page set from a string is not)
const pageFile = resolve(dirname(out), '.organisms-page.html');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(pageFile, page);
await pg.goto('file://' + pageFile);
const radii = [12, 30, 110];
const jobs = [];
for (const plan of plans) {
  const col = FOUNDER_COLOURS[colOf[plan]].rgb.map((v) => Math.pow(v, 2.2));
  const base = { plan, col: [...col, 1], s: [0.5, 0.3], seed: 0.37 };
  jobs.push({ ...base, measure: true, rpx: 200 });
  for (const rpx of radii) jobs.push({ ...base, rpx: rpx * (tile / 260) * (rpx === 110 ? 1 : 1) });
}
const res = await pg.evaluate(([s, j, size, m]) => window.run(s, j, size, m), [SHADER, jobs, tile, 512]);
await browser.close();
rmSync(pageFile, { force: true });
if (res.errs?.length) { console.error(res.errs.join('\n')); process.exit(1); }
// the sheet: a row an organism, its three radii side by side
const W = tile * radii.length, H = tile * plans.length, sheet = new Uint8ClampedArray(W * H * 4);
let k = 0;
console.log('plan  name              area/pi  edge(25ths)  mean');
for (let r = 0; r < plans.length; r++) {
  const m = res.out[k++];
  const disc = 2 * Math.PI * Math.sqrt(m.area);
  console.log(`${String(plans[r]).padEnd(5)} ${names[r].padEnd(17)} ${m.area.toFixed(4).padStart(7)}  ${String(Math.round((m.perim / disc) * 25)).padStart(11)}  ${m.mean.toFixed(4)}`);
  for (let c = 0; c < radii.length; c++) {
    const px = res.out[k++].px;
    for (let y = 0; y < tile; y++) sheet.set(px.slice(y * tile * 4, (y + 1) * tile * 4), ((r * tile + y) * W + c * tile) * 4);
  }
}
// PNG by hand (no dependency): unfiltered scanlines, deflated by zlib
const { deflateSync, crc32 } = await import('node:zlib');
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'ascii'); data.copy(b, 8); b.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])) >>> 0, 8 + data.length); return b; };
const raw = Buffer.alloc(H * (W * 4 + 1));
for (let y = 0; y < H; y++) { raw[y * (W * 4 + 1)] = 0; Buffer.from(sheet.buffer, y * W * 4, W * 4).copy(raw, y * (W * 4 + 1) + 1); }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 6;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`wrote ${out} (${W}×${H}: rows ${names.join(', ')}; columns radius ${radii.join(', ')} px)`);
