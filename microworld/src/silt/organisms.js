// SILT's organisms, drawn as Shelby's catalogue draws them (docs/ORGANISMS.md, section 4; the geometry of
// docs/lookdev/organisms/draft.py, draft2.py and draft3.py, which silt_organisms_draft6.png shows): colony(), twin(),
// lens(), spokestar(), burr(), ciliate() and copepod(), with their proportions, counts, curves and light as
// the scripts set them. The species are Tidemote's own, with their own colours; each is shown, at every level of detail,
// as the catalogue organism its genome maps to (siltOrgOfG), by siltColor in place of Tidemote's cellColor, through
// Tidemote's own point pipeline, so its light goes into the scene, the trails, the bloom and the colour handling as
// every cell's does. Tidemote's cell shapes, shape atlas and appendages are never drawn for a species.
//
// How the scripts' drawing becomes a shader's:
// - Units: each drawing in the units its script draws it in (R, a lens's half-length a, a copepod's length L), and
//   those in the cell's radius (siltScale): every pixel works out its own light, where the script added spots.
// - The scripts' spots (splat) are gaussians whose sigma never falls below a floor, their light kept (amp times the
//   ratio of the areas); the floor here is Tidemote's stroke (SILT_STROKE px, the gaussian of Tidemote's thinnest
//   line, 0.75 px across), not the scripts' 0.35 px. A script's line() is a row of spots spaced max(0.7 sigma, 0.5 px
//   of its twice-supersampled canvas) apart, so as one stroke its light is the spots' times sqrt(2 pi) sigma over the
//   spacing (siltLine).
// - Counts drawn at random (a ciliate's 700 specks, a twin's granules, a colony's cells) are the same number per area
//   on a jittered grid (one spot per grid cell, at a random place in it, from a hash of the organism's seed), so each
//   pixel reads only the spots near it; hairs, spines and spokes are read by their sector of the circle.
// - The scripts' light (LIGHT, from the upper left) falls in the frame each script uses: the ciliate's in the image's,
//   the lens's and the copepod's in their own (the scripts do not turn LIGHT with them).
// - Light is conserved (docs/ORGANISMS.md, rule 2, as Tidemote's cells conserve it): a drawing's light, summed over
//   it, is its distant sprite's (pi/3 of its colour, in radii squared), from the sums SILT_SUMS gives (measured by
//   tools/silt/organisms.mjs over the very functions here), so an organism holds its light as it resolves.
// - Detail by zoom (docs/ORGANISMS.md, rule 1): below 2.8 px a radius a round point in the species' colour; from 2.8
//   to 6 px the organism's outline as a ring of Tidemote's stroke (its colour 85 % the species' own, rule 3); from 6
//   to 9 px the full drawing comes in (its walls 45 % the species' colour).
// - Bodies: a colonial sphere is drawn whole by one cell of its body (its drawer); a twin cell draws a whole twin about
//   itself, turned along its partner when the partner lies beside it (a cell's mother or daughter is seldom beside it
//   in a packed sheet, so a twin is never split across two cells; SILT_BODY_WGSL packs the partner in the record). Every drawing fits its cell's quad (siltReach, and pointCell's margin
//   for the outline tier's stroke): nothing is clipped at any level of detail.
//
// The copepod is not a cell: its own pass (SILT_POD_WGSL) draws it over the scene's cells, into the same scene and bloom.

// The organisms (catalogue order, docs/ORGANISMS.md, section 4)
import { POD_PTS, P_TAIL, P_ANTC, TAIL, SEGS } from './podpose.js';
export const SILT_ORG = { colony: 0, twin: 1, lens: 2, star: 3, burr: 4, ciliate: 5, copepod: 6 };

// The light each drawing sums to (tools/silt/organisms.mjs, at 120 px a unit), by term: p the species' colour, w its
// wall colour, s its second colour, g warm and cool granules, x the absolute tints (luminance), xw the wall-tinted
// fringes (r, g, b); in the drawing's units squared (the twin's per lobe radius squared); o the outline's length in those units; a colony's daughter's dp (its pigment) and ds (a violet one's); the
// copepod's per length squared
export const SILT_SUMS = {
  colony: { p: 0, w: 0.0843, s: 0, g: [0, 0], x: 0, xw: [0, 0, 0], o: 6.28, dp: 0.735, ds: 0.174 },
  twin: { p: 0.0711, w: 0.89, s: 0.0692, g: [0.0134, 0.0146], x: 0, xw: [0, 0, 0], o: 8.24 },
  lens: { p: 0.18, w: 0, s: 0, g: [0, 0], x: 0.0221, xw: [0.141, 0.249, 0.204], o: 4.45 },
  star: { p: 0.0596, w: 0.0697, s: 0, g: [0, 0], x: 0.0676, xw: [0, 0, 0], o: 9.44 },
  burr: { p: 0.564, w: 0.0533, s: 0, g: [0, 0], x: 0.135, xw: [0, 0, 0], o: 4.53 },
  ciliate: { p: 0.0133, w: 0.209, s: 0, g: [0, 0], x: 0.0553, xw: [0, 0, 0], o: 6.28 },
  copepod: { edge: 0.0701, pig: 0.0157, gut: 0.0179, eye: 0.00145, o: 1.14 },
};

const F = (x) => (Number.isInteger(x) ? `${x}.0` : String(x));
const v2 = (a) => `vec2f(${F(a[0])}, ${F(a[1])})`;
const v3 = (a) => `vec3f(${F(a[0])}, ${F(a[1])}, ${F(a[2])})`;
const sumOf = (o) => `SiltL(${F(o.p)}, ${F(o.w)}, ${F(o.s)}, ${v2(o.g)}, vec3f(${F(o.x)}), ${v3(o.xw)}, 0.0)`;
const cells = Object.keys(SILT_SUMS).filter((k) => k !== 'copepod');
const sumCases = (sums) => cells.map((k) => `    case ${SILT_ORG[k]}u: { return ${sumOf(sums[k])}; }`).join('\n');
const ringCases = (sums) => cells.map((k) => `    case ${SILT_ORG[k]}u: { return ${F(sums[k].o)}; }`).join('\n');

// The shared helpers: hashes, the scripts' spots and lines, colours (needs from its module: renderHash, TAU)
const SILT_COMMON_WGSL = /* wgsl */ `
const SILT_LIGHT = vec2f(-0.6, -0.8);
const SILT_RT2PI = 2.5066283;
const SILT_LUMA = vec3f(0.2126, 0.7152, 0.0722);
// the floor of a spot's sigma, in pixels: the gaussian of Tidemote's thinnest stroke (0.75 px across)
const SILT_STROKE = 0.53;
// the scripts' colours' luminance (an Oklab lightness of 0.7): the absolute tints are scaled by a colour's against it
const SILT_REF = 0.34;
fn siltR(s: u32, k: u32) -> f32 { return renderHash(s ^ (k * 2654435761u + 0x9e3779b9u)); }
fn siltR2(s: u32, k: u32) -> vec2f { return vec2f(siltR(s, k), siltR(s, k + 7919u)); }
// a normal deviate (Box-Muller)
fn siltN(s: u32, k: u32) -> f32 { return sqrt(-2.0 * log(max(siltR(s, k), 1e-6))) * cos(TAU * siltR(s, k + 104729u)); }
fn siltCell(c: vec2i) -> u32 { return (bitcast<u32>(c.x) * 1597334677u) ^ (bitcast<u32>(c.y) * 3812015801u); }
fn sqr2(x: f32) -> f32 { return x * x; }
// tanh, safe far out (WGSL's is NaN past about 44 on Metal, and sooner elsewhere)
fn siltTanh(x: f32) -> f32 { return 1.0 - 2.0 / (exp(2.0 * clamp(x, -15.0, 15.0)) + 1.0); }
// splat(): a spot of sigma sig, spread to the floor fl if narrower, its light kept; d2 its squared distance
fn siltSplat(d2: f32, sig: f32, amp: f32, fl: f32) -> f32 {
  let s = max(sig, fl);
  return amp * (sig * sig) / (s * s) * exp(-d2 / (2.0 * s * s));
}
// line(): a row of such spots spaced step apart, as one stroke; d its distance from the row
fn siltLine(d: f32, sig: f32, amp: f32, fl: f32, step: f32) -> f32 {
  let s = max(sig, fl);
  return amp * (sig * sig) / (s * s) * min(SILT_RT2PI * s / max(step, 1e-6), 40.0) * exp(-d * d / (2.0 * s * s));
}
// its spacing: max(0.7 sigma, half a pixel of the scripts' twice-supersampled canvas), px a pixel
fn siltStep(sig: f32, px: f32) -> f32 { return max(0.7 * sig, 0.25 * px); }
// the distance from p to the segment a..b, and how far along it the nearest point is (0..1)
fn siltSeg(p: vec2f, a: vec2f, b: vec2f) -> vec2f {
  let ab = b - a;
  let t = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-12), 0.0, 1.0);
  return vec2f(length(p - a - ab * t), t);
}
fn siltWrap(a: f32) -> f32 { return a - TAU * round(a / TAU); }
// a wall's colour (draft6.py's wall_of): share of the species' colour, the rest its pale cool white (cell_white),
// at a wall's brightness (0.8 where the colour's is SILT_REF)
fn siltWall(col: vec3f, share: f32) -> vec3f {
  let lum = max(dot(col, SILT_LUMA), 1e-6);
  let w = 0.4 * col + 0.6 * lum * vec3f(0.89, 1.0, 1.26);
  let white = w / max(dot(w, SILT_LUMA), 1e-6);
  return (share * col / lum + (1.0 - share) * white) * 0.8 * (lum / SILT_REF);
}
fn siltOklab(c: vec3f) -> vec3f {
  let l = pow(max(0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b, 0.0), 1.0 / 3.0);
  let m = pow(max(0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b, 0.0), 1.0 / 3.0);
  let s = pow(max(0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b, 0.0), 1.0 / 3.0);
  return vec3f(0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s);
}
fn siltLinear(o: vec3f) -> vec3f {
  let l = o.x + 0.3963377774 * o.y + 0.2158037573 * o.z;
  let m = o.x - 0.1055613458 * o.y - 0.0638541728 * o.z;
  let s = o.x - 0.0894841775 * o.y - 1.2914855480 * o.z;
  let L = l * l * l;
  let M = m * m * m;
  let S = s * s * s;
  return max(vec3f(4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.7076147010 * S), vec3f(0.0));
}
// the species' second colour (draft6.py's role2): 0.06 darker in Oklab lightness (of 0.7), its hue turned 12 degrees
fn siltSecond(col: vec3f) -> vec3f {
  let o = siltOklab(col);
  let a = 12.0 * TAU / 360.0;
  let ab = vec2f(o.y * cos(a) - o.z * sin(a), o.y * sin(a) + o.z * cos(a));
  return siltLinear(vec3f(o.x * (1.0 - 0.06 / 0.7), ab));
}
`;

// Which catalogue drawing a Tidemote species is shown as up close (docs/ORGANISMS.md, section 4), read from its
// genome alone, so the simulation (the copepod's prey, podPrey) and the drawing agree; thread: whether its own bonds
// are glass threads (bondKindOf, the drawing's alone; the simulation passes false). In order: a calcifier a spoked star if it is a producer bonded by threads, else a glass burr; any other eater a ciliated
// sphere; a producer that forms no bonds a lens, one in a jelly sheath a colonial sphere, any other a twin jelly cell.
// (0.15: Tidemote's DEFAULT_K.adhMin, the adhesion a species forms bonds above.)
export const SILT_ORG_WGSL = /* wgsl */ `
fn siltOrgOfG(kind: u32, thread: bool) -> u32 {
  let g = &genomes[kind];
  let producer = (*g).photo > 0.55;
  let bonds = (*g).adhesion > 0.15;
  if ((*g).calcify > 0.0) { return select(${SILT_ORG.burr}u, ${SILT_ORG.star}u, producer && bonds && thread); }
  if (!producer) { return ${SILT_ORG.ciliate}u; }
  if (!bonds) { return ${SILT_ORG.lens}u; }
  return select(${SILT_ORG.twin}u, ${SILT_ORG.colony}u, (*g).tail.w >= 0.5);
}
`;

// The cells' drawings: pure functions of a point in the drawing's own units (needs from its module: renderHash, TAU,
// genomes). sums: the measured light (SILT_SUMS, or the measuring tool's zeros).
export const siltOrganismsWGSL = (sums = SILT_SUMS) => /* wgsl */ `// i18n-ignore (WGSL)
// ---- SILT's organisms (src/silt/organisms.js)
${SILT_COMMON_WGSL}
const SILT_NONE = 255u;
${SILT_ORG_WGSL}
// a drawing's light by term: p the species' colour, w its wall colour, s its second colour, g warm and cool granules,
// x absolute tints, xw tints by the wall's hue; cov how much of the pixel it covers (the composite's coverage)
struct SiltL { p: f32, w: f32, s: f32, g: vec2f, x: vec3f, xw: vec3f, cov: f32 };
fn siltZero() -> SiltL { return SiltL(0.0, 0.0, 0.0, vec2f(0.0), vec3f(0.0), vec3f(0.0), 0.0); }
// what a drawing needs: the floor (the stroke) and a pixel, in its own units, its seed, LIGHT in its frame, and its
// size (px a unit)
struct SiltCtx { fl: f32, px: f32, seed: u32, lt: vec2f, size: f32 };
// the catalogue drawing a living species is shown as (SILT_ORG_WGSL), at every level of detail: a point in its colour,
// its organism's outline, its full drawing (siltColor); px is kept for the callers' sake
fn siltOrgOf(kind: u32) -> u32 {
  // (its own bonds' kind reckoned from the genome, bondKindOf, not the world's table bondSp: the pipette's bore and
  // the studio draw from genomes of their own, and bind no table)
  return siltOrgOfG(kind, bondKindOf(kind, kind, 0u, 0u) == BOND_THREAD);
}
fn siltOrgAt(kind: u32, px: f32) -> u32 {
  return select(SILT_NONE, siltOrgOf(kind), kind >= FIRST_LIFE);
}
// a drawing's unit in its cell's radii, and how far past its radius its quad must reach
fn siltScale(org: u32) -> f32 {
  switch (org) {
    case 2u: { return 1.3; }   // lens: its half-length
    case 4u: { return 1.2; }   // glass burr: R (its body's edge at 0.72 R)
    default: { return 1.0; }   // ciliated sphere, spoked star: R; the bodies: a radius
  }
}
fn siltReach(org: u32) -> f32 {
  switch (org) {
    case 1u: { return 1.35; }  // twin: its whole envelope and halo, (1.465 + 0.45) SILT_TWIN_R
    case 2u: { return 1.45; }  // lens: 1.08 of its half-length 1.3
    case 4u: { return 1.4; }   // glass burr: 1.15 of its R 1.2
    case 5u: { return 1.3; }   // ciliated sphere: its hairs, to 1.25
    default: { return 1.15; }  // spoked star: its spokes' tips, to 1.1
  }
}
fn siltSums(org: u32) -> SiltL {
  switch (org) {
${sumCases(sums)}
    default: { return siltZero(); }
  }
}
fn siltRingLen(org: u32) -> f32 {
  switch (org) {
${ringCases(sums)}
    default: { return 6.28; }
  }
}

// ---- ciliate() (draft.py): ciliated sphere, R = 1
fn siltCiliate(v: vec2f, c: SiltCtx) -> SiltL {
  var o = siltZero();
  let d = length(v) + 1e-6;
  if (d > 1.25) { return o; }
  let fl = c.fl;
  let lit = 0.15 + 0.85 * sqr2(clamp(dot(v, c.lt) / d, 0.0, 1.0));
  let w = max(0.010, fl);
  o.w += exp(-sqr2(d - 1.0) / (2.0 * w * w)) * (0.010 / w) * (0.25 + 1.1 * lit);
  // the dim see-through body, a little milkier toward one edge
  let inside = 0.5 * (1.0 - siltTanh((d - 1.0) / max(0.01, fl)));
  let ca = siltR(c.seed, 1u) * TAU;
  let mk = v - 0.55 * vec2f(cos(ca), sin(ca));
  let milky = exp(-dot(mk, mk) / (2.0 * 0.28 * 0.28));
  o.x += inside * (0.010 + 0.07 * milky) * vec3f(0.75, 0.9, 1.0);
  o.cov = inside;
  // hairs: 75 short curved strokes all round
  if (d > 0.99 && d < 1.13) {
    let th = atan2(v.y, v.x);
    let k0 = i32(round(th / TAU * 75.0));
    for (var j = -4; j <= 4; j++) {
      let k = u32((k0 + j + 750) % 75);
      let a = TAU * (f32(k) + siltR(c.seed, 100u + k) * 0.6) / 75.0;
      let L = 0.05 + 0.06 * siltR(c.seed, 200u + k);
      let bend = (0.6 + 0.8 * siltR(c.seed, 300u + k)) * select(-1.0, 1.0, siltR(c.seed, 400u + k) < 0.8);
      let t = clamp((d - 1.01) / L, 0.0, 1.0);
      let ang = a + bend * (0.12 * t * t + 0.08 * t);
      let past = (d - 1.01) - L * t;
      let dd = sqrt(sqr2(siltWrap(th - ang) * d) + past * past);
      // (its spots: max(6, its length over the scripts' floor, 0.35 px) of them)
      let steps = max(6.0, floor(L / (0.35 * c.px)));
      o.w += siltLine(dd, 0.004, 0.35 * (1.0 - 0.7 * t), fl, L / (steps - 1.0));
    }
  }
  // the granular mass off centre: 700 specks, most faint, a few near white (its colour: 0.35 the species', 0.65 wall)
  let ga = siltR(c.seed, 2u) * TAU;
  let gm = v - 0.25 * vec2f(cos(ga), sin(ga));
  let gu = vec2f(gm.x, gm.y / 0.85);
  if (length(gu) < 0.37) {
    let h = 0.022106;
    let base = vec2i(floor(gu / h));
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let cc = base + vec2i(x, y);
        let cs = siltCell(cc) ^ c.seed;
        let pc = (vec2f(cc) + siltR2(cs, 11u)) * h;
        if (length(pc) > 0.33) { continue; }
        let dv = gm - vec2f(pc.x, 0.85 * pc.y);
        let s = siltSplat(dot(dv, dv), 0.007, 0.08 + 0.9 * pow(siltR(cs, 13u), 8.0), fl);
        o.p += 0.35 * s;
        o.w += 0.65 * s;
      }
    }
  }
  // vacuoles: three thin rings with dark middles, across from the mass
  let va = ga + 3.14159265 * (0.6 + 0.8 * siltR(c.seed, 3u));
  let vc = 0.45 * vec2f(cos(va), sin(va));
  for (var k = 0u; k < 3u; k++) {
    let rv = 0.07 + 0.05 * siltR(c.seed, 20u + k);
    let dv = v - (vc + 0.06 * vec2f(siltN(c.seed, 30u + k), siltN(c.seed, 40u + k)));
    if (max(abs(dv.x), abs(dv.y)) < 1.4 * rv) {
      o.w += exp(-sqr2(length(dv) - rv) / (2.0 * sqr2(max(0.012, fl)))) * 0.55;
    }
  }
  // sparse dust: 90 specks
  if (d < 0.96) {
    let h = 0.17195;
    let base = vec2i(floor(v / h));
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let cc = base + vec2i(x, y);
        let cs = siltCell(cc) ^ (c.seed * 3u + 17u);
        let pc = (vec2f(cc) + siltR2(cs, 51u)) * h;
        if (length(pc) > 0.92) { continue; }
        let dv = v - pc;
        o.w += siltSplat(dot(dv, dv), 0.005, 0.05 + 0.5 * pow(siltR(cs, 53u), 6.0), fl);
      }
    }
  }
  return o;
}

// ---- lens() (draft.py): a = 1, x along its length
fn siltLensSD(v: vec2f) -> f32 {
  let b = 1.0 / 4.5;
  let k = 0.22 * b;
  let a2 = 1.0 - k;
  let b2 = b - k;
  let rho = (a2 * a2 + b2 * b2) / (2.0 * b2);
  return max(length(vec2f(v.x, v.y - (rho - b2))) - rho, length(vec2f(v.x, v.y + (rho - b2))) - rho) - k;
}
fn siltLens(v: vec2f, c: SiltCtx) -> SiltL {
  var o = siltZero();
  if (abs(v.x) > 1.08 || abs(v.y) > 1.08) { return o; }
  let fl = c.fl;
  let b = 1.0 / 4.5;
  let sdf = siltLensSD(v);
  let w = max(0.035 * b, fl);
  let dlt = 1.1 * w;
  let k = 0.035 * b / w;
  let r0 = exp(-sdf * sdf / (2.0 * w * w)) * k;
  let rp = exp(-sqr2(sdf - dlt) / (2.0 * w * w)) * k;
  let rm = exp(-sqr2(sdf + dlt) / (2.0 * w * w)) * k;
  let n = vec2f(v.x, v.y * 4.5);
  let lit = 0.55 + 0.45 * clamp(dot(n, c.lt) / (length(n) + 1e-6), 0.0, 1.0);
  // the bright wall, fringed: warmer outside, greener inside
  o.xw += vec3f(0.35 * rp + 0.55 * r0, 0.60 * rm + 1.0 * r0, 0.30 * rp + 1.0 * r0) * (2.6 * lit);
  let inside = 0.5 * (1.0 - siltTanh(sdf / max(w, fl)));
  o.cov = inside;
  // the translucent valve, finely striated across, dark across the middle
  let striae = 1.0 + 0.35 * cos(TAU * v.x / max(0.022, 2.2 * fl));
  let band = 1.0 - 0.85 * exp(-sqr2(v.x / 0.07));
  o.p += inside * 0.30 * striae * band;
  // the bright line along it, broken at the middle, a faint companion each side
  let wl = max(0.012 * b, fl);
  let span = smoothstep(0.06 - c.px, 0.06 + c.px, abs(v.x)) * (1.0 - smoothstep(0.88 - c.px, 0.88 + c.px, abs(v.x)));
  let wav = 0.01 * b * sin(v.x / 0.2);
  var lines = 0.9 * exp(-sqr2(v.y - wav) / (2.0 * wl * wl));
  lines += 0.18 * exp(-sqr2(v.y - 0.22 * b - wav) / (2.0 * wl * wl));
  lines += 0.18 * exp(-sqr2(v.y + 0.22 * b - wav) / (2.0 * wl * wl));
  o.x += lines * span * inside * vec3f(0.85, 0.95, 1.0);
  // the central nodule
  o.x += siltSplat(dot(v, v), 0.06 * b, 0.8, fl) * vec3f(0.9, 0.95, 1.0);
  return o;
}

// ---- spokestar() (draft2.py): R = 1, 10 to 12 spokes
fn siltStarN(seed: u32) -> f32 { return 10.0 + floor(siltR(seed, 5u) * 2.999); }
fn siltStar(v: vec2f, c: SiltCtx) -> SiltL {
  var o = siltZero();
  let d = length(v);
  if (d > 1.1) { return o; }
  let fl = c.fl;
  // the bright centre and its ring
  o.x += siltSplat(d * d, 0.06, 3.0, fl) * vec3f(1.0, 1.0, 0.95);
  var rw = 0.012;
  var lv = 0.5;
  if (rw < fl) { lv *= rw / fl; rw = fl; }
  o.w += exp(-sqr2(d - 0.14) / (2.0 * rw * rw)) * lv;
  o.cov = 0.5 * (1.0 - siltTanh((d - 0.14) / max(0.012, fl)));
  let n = siltStarN(c.seed);
  let a0 = siltR(c.seed, 6u) * TAU;
  let sec = TAU / n;
  let k0 = i32(round(siltWrap(atan2(v.y, v.x) - a0) / sec));
  let wsig = max(0.004, fl);
  for (var j = -1; j <= 1; j++) {
    let k = u32((k0 + j + 3 * i32(n)) % i32(n));
    let a = a0 + sec * f32(k) + 0.04 * siltN(c.seed, 60u + k);
    let L = 0.85 + 0.15 * siltR(c.seed, 70u + k);
    let u = vec2f(cos(a), sin(a));
    let sp = siltSeg(v, 0.14 * u, L * u);
    o.w += siltLine(sp.x, 0.006, 0.12, fl, siltStep(0.006, c.px));
    // a bead midway, a brighter one at the tip
    let m = v - 0.5 * L * u;
    let e = v - L * u;
    o.p += siltSplat(dot(m, m), 0.012, 0.9, fl) + siltSplat(dot(e, e), 0.018, 2.0, fl);
    // the faint web to the next spoke, at mid length
    let wb = siltSeg(v, 0.5 * L * u, 0.5 * L * vec2f(cos(a + sec), sin(a + sec)));
    o.p += siltLine(wb.x, wsig, 0.05, fl, siltStep(wsig, c.px));
  }
  return o;
}

// ---- burr() (draft2.py): R = 1
fn siltBurrEdge(a: f32) -> f32 { return 0.72 * (1.0 + 0.07 * cos(9.0 * a + 1.3)); }
fn siltBurr(v: vec2f, c: SiltCtx) -> SiltL {
  var o = siltZero();
  let d = length(v) + 1e-6;
  if (d > 1.15) { return o; }
  let fl = c.fl;
  let ang = atan2(v.y, v.x);
  let edge = siltBurrEdge(ang);
  let inside = 0.5 * (1.0 - siltTanh((d - edge) / max(0.03, fl)));
  let rw = max(0.025, fl);
  let rim = exp(-sqr2(d - edge) / (2.0 * rw * rw)) * (0.025 / rw);
  let tex = 1.0 + 0.4 * cos(d / max(0.05, 2.0 * fl)) * cos(5.0 * ang);
  o.p += inside * 0.16 * tex + rim * 0.45;
  o.cov = inside;
  // 70 short soft spines
  let ssig = max(0.012, fl);
  let k0 = i32(floor(siltWrap(ang) / TAU * 70.0 + 70.0));
  for (var j = -1; j <= 1; j++) {
    let k = u32((k0 + j + 140) % 70);
    let a = TAU * (f32(k) + siltR(c.seed, 500u + k)) / 70.0;
    let e = siltBurrEdge(a);
    let L = 0.15 + 0.17 * siltR(c.seed, 600u + k);
    let u = vec2f(cos(a), sin(a));
    let sp = siltSeg(v, e * u, (e + L) * u);
    o.p += siltLine(sp.x, ssig, 0.18 * (1.0 - sp.y), fl, siltStep(ssig, c.px));
  }
  // the glowing core, and eight rays from it
  o.x += siltSplat(d * d, 0.10, 2.2, fl) * vec3f(1.0, 0.98, 0.9);
  if (d < 0.65) {
    let r0 = i32(round(siltWrap(ang - 0.2) / (TAU / 8.0)));
    for (var j = -1; j <= 1; j++) {
      let a = TAU * f32(r0 + j) / 8.0 + 0.2;
      let sp = siltSeg(v, vec2f(0.0), 0.6 * vec2f(cos(a), sin(a)));
      o.w += siltLine(sp.x, 0.01, 0.25 * (1.0 - sp.y), fl, siltStep(0.01, c.px));
    }
  }
  return o;
}

// ---- twin() (draft2.py): its lobes' R = 1, U along the pair, the lobes at +-0.465 (split 0.75)
const SILT_TWIN_OFF = 0.465;
// a twin's lobe radius in its cell's radii: each cell draws a whole twin, sized so twins in a sheet of touching cells
// (2 radii apart) pack as silt_organisms_draft10.png shows them, envelope to envelope
const SILT_TWIN_R = 0.68;
// how near its partner must be (radii) for a twin to turn along it
const SILT_TWIN_NEAR = 2.2;
fn siltTwinSD(v: vec2f) -> f32 {
  let d1 = length(v - vec2f(SILT_TWIN_OFF, 0.0));
  let d2 = length(v + vec2f(SILT_TWIN_OFF, 0.0));
  let k = 0.25;
  let h = clamp(0.5 + 0.5 * (d2 - d1) / k, 0.0, 1.0);
  return d2 * (1.0 - h) + d1 * h - k * h * (1.0 - h) - 1.0;
}
fn siltTwin(v: vec2f, c: SiltCtx) -> SiltL {
  var o = siltZero();
  let fl = c.fl;
  let sdf = siltTwinSD(v);
  if (sdf > 0.45) { return o; }
  let w = max(0.02, fl);
  let jelly = exp(-sqr2(sdf - 0.22) / (2.0 * 0.05 * 0.05)) * 0.25;
  let hull = exp(-sdf * sdf / (2.0 * w * w)) * 0.75 * (0.02 / w);
  let inside = 0.5 * (1.0 - siltTanh(sdf / w));
  let wl = exp(-v.x * v.x / (2.0 * w * w)) * select(0.0, 1.0, abs(v.y) < 0.8) * inside * 0.4;
  o.w += jelly + hull + wl + inside * 0.05;
  o.cov = inside;
  // each cell's granules: 900 min(1, R / 60) + 40 within 0.78 R of its middle (R in the scripts' supersampled px),
  // 1 in 12 warm, 1 in 12 cool, the rest its pigment (the +U cell's its second colour)
  let side = select(-1.0, 1.0, v.x >= 0.0);
  let gc = v - vec2f(side * SILT_TWIN_OFF, 0.0);
  if (length(gc) < 0.81) {
    let n = 900.0 * min(1.0, 2.0 * c.size / 60.0) + 40.0;
    let h = 0.04508;
    let base = vec2i(floor(gc / h));
    for (var y = -1; y <= 1; y++) {
      for (var x = -1; x <= 1; x++) {
        let cc = base + vec2i(x, y);
        let cs = siltCell(cc) ^ (c.seed + select(0u, 0x5bd1e995u, side > 0.0));
        if (siltR(cs, 71u) * 940.0 > n) { continue; }
        let pc = (vec2f(cc) + siltR2(cs, 73u)) * h;
        if (length(pc) > 0.78 || side * (pc.x + side * SILT_TWIN_OFF) < 0.05) { continue; }
        let dv = gc - pc;
        let s = siltSplat(dot(dv, dv), 0.008, (0.10 + 1.2 * pow(siltR(cs, 75u), 6.0)) * (0.85 + 0.3 * siltR(cs, 77u)), fl);
        let kk = siltR(cs, 79u);
        if (kk < 1.0 / 12.0) { o.g.x += s; }
        else if (kk < 2.0 / 12.0) { o.g.y += s; }
        else if (side > 0.0) { o.s += s; }
        else { o.p += s; }
      }
    }
  }
  return o;
}

// ---- colony() (draft.py), a cell's share, in radii: its lattice points (its part of the sphere's cells, seen
// through, the back half dimmer and softer; planes: the kin it keeps to its side of, xy a normal and z where) and, well
// fed (dg), a daughter colony, a bright pigmented disc (1 in 9 violet). As many cells per area as the script's 1700 on
// its sphere, a colony's cell (a simulated one) about 0.29 of the colony's radius across.
// colony() (draft.py), drawn whole by one cell of each body (its drawer, siltColonyBody), in units of the sphere's
// radius about its centre (w). The somatic cells: about 1,400 points on the sphere (a cube's faces gridded SILT_CUBE a
// side at equal angles, each node jittered), seen through it, the back half dimmer and softer; the gel wall: a faint
// pale-green hairline just outside the sphere; daughter colonies: bright pigmented discs inside it, the last violet.
const SILT_CUBE = 15;
const SILT_CELLSIG = 0.0045;
const SILT_HULL = vec3f(0.10, 0.16, 0.09);
// the somatic cells' light in w units squared: half the points in front (1.6), half behind (0.55, 1.5 times as wide)
const SILT_LATTICE_SUM = ${F(0.5 * 6 * 15 * 15 * 2 * Math.PI * 0.0045 * 0.0045 * (1.6 + 0.55 * 2.25))};
// the wall's: its ring at 1.015, of strength 0.006 at its width
const SILT_HULL_SUM = ${F(2 * Math.PI * 1.015 * 2.5066283 * 0.006)};
// the points of the sphere's half (back or front) nearest P, a point on that half, splatted at w (their projections)
fn siltSphereHalf(P: vec3f, w: vec2f, seed: u32, back: bool, fl: f32) -> f32 {
  let A = abs(P);
  var ax = 0u;
  if (A.y >= A.x && A.y >= A.z) { ax = 1u; } else if (A.z >= A.x && A.z >= A.y) { ax = 2u; }
  let e1 = (ax + 1u) % 3u;
  let e2 = (ax + 2u) % 3u;
  let sg = select(-1.0, 1.0, P[ax] >= 0.0);
  let m = f32(SILT_CUBE);
  // (the face's coordinates at equal angles, -1..1)
  let ua = atan(P[e1] / A[ax]) * 1.2732395;
  let ub = atan(P[e2] / A[ax]) * 1.2732395;
  let g = vec2i(floor((vec2f(ua, ub) + 1.0) * 0.5 * m));
  let face = ax * 2u + select(0u, 1u, sg > 0.0);
  let sig = SILT_CELLSIG * select(1.0, 1.5, back);
  var acc = 0.0;
  for (var dj = -1; dj <= 1; dj++) {
    for (var di = -1; di <= 1; di++) {
      let c = g + vec2i(di, dj);
      if (c.x < 0 || c.y < 0 || c.x >= SILT_CUBE || c.y >= SILT_CUBE) { continue; }
      let ns = siltCell(c + vec2i(i32(face) * 101, 0)) ^ seed;
      let u = (vec2f(c) + 0.5 + 0.5 * (siltR2(ns, 1u) - 0.5)) * (2.0 / m) - 1.0;
      var q = vec3f(0.0);
      q[ax] = sg;
      q[e1] = tan(u.x * 0.7853982);
      q[e2] = tan(u.y * 0.7853982);
      q = normalize(q);
      if ((q.z < 0.0) != back) { continue; }
      let dv = w - q.xy;
      acc += siltSplat(dot(dv, dv), sig, select(1.6, 0.55, back) * (0.8 + 0.4 * siltR(ns, 2u)), fl);
    }
  }
  return acc;
}
// a daughter colony k of the drawer's (its offset from the centre in w, rank k of kd): its disc and rim, its radius
// and its light's sum in w units squared (unit colour)
struct SiltDaughter { val: f32, rd: f32, sum: f32 };
fn siltDaughter(w: vec2f, at: vec2f, seed: u32, k: u32, fl: f32) -> SiltDaughter {
  let rd = 0.11 + 0.06 * siltR(seed, 300u + k);
  let off = at * min(1.0, max(0.78 - rd, 0.0) / max(length(at), 1e-6));
  let pick = u32(siltR(seed, 310u + k) * 4.0);
  let blur = max(select(select(0.04, 0.12, pick == 2u), 0.25, pick == 3u) * rd, fl);
  let sr = max(0.06 * rd, blur);
  let dd = length(w - off);
  let disc = 0.5 * (1.0 - siltTanh((dd - rd) / (1.2 * blur)));
  let rim = exp(-sqr2(dd - 0.92 * rd) / (2.0 * sr * sr));
  let val = disc * (0.75 + 0.25 * clamp(dd / rd, 0.0, 1.0)) + 0.25 * rim;
  let sum = 3.14159265 * rd * rd * 0.9166667 + 0.25 * 6.2831853 * 0.92 * rd * SILT_RT2PI * sr;
  return SiltDaughter(val, rd, sum);
}

`;
export const SILT_ORGANISMS_WGSL = siltOrganismsWGSL();

// A catalogue species' cell in Tidemote's point pipeline (needs from DRAW_WGSL: PO, Particle, view, detailLOD,
// localPoint, renderHash, SPRITE_COVER); siltColor takes cellColor's place for it in pointColor
export const SILT_DRAW_WGSL = /* wgsl */ `// i18n-ignore (WGSL)
// ---- SILT's organisms drawn (src/silt/organisms.js)
// A drawing's light as colours: SILT_REF scales the absolute tints with the colour's brightness
fn siltRgb(L: SiltL, col: vec3f, wall: vec3f, second: vec3f, xs: f32) -> vec3f {
  let mean = (col.r + col.g + col.b) / 3.0;
  let wn = wall / max(max(wall.r, max(wall.g, wall.b)), 1e-6);
  return col * L.p + wall * L.w + second * L.s + (vec3f(1.15, 0.98, 0.75) * L.g.x + vec3f(0.75, 0.9, 1.2) * L.g.y) * mean
    + (L.x + L.xw * wn) * xs;
}
// A colonial sphere's body, drawn by its drawer (morph.x 1: siltColonyBody; morph.y its cells, z the sphere's radius
// in the drawer's radii, w its daughters; bonds0[0] the sphere's centre from the drawer, then its daughters' places,
// bonds0[1..2], bonds1[0..2], contact[0..2], contact2[0]). Its light is its cells' sprites' together, as they fade in
// detail (each of the other cells keeps its sprite's share, 1 - lod, and draws nothing more).
fn siltColonyColor(i: PO, p: Particle, far: f32, lod: f32) -> vec4f {
  if (i.morph.x < 0.5) { return vec4f(i.col * far * (1.0 - lod), far * SPRITE_COVER * (1.0 - lod)); }
  let px = i.geom.x;
  let col = i.col;
  let lum = max(dot(col, SILT_LUMA), 1e-6);
  let n = max(i.morph.y, 1.0);
  let R = max(i.morph.z, 1.0);
  let kd = u32(i.morph.w);
  let wall = siltWall(col, 0.45);
  let second = siltSecond(col);
  let xs = lum / SILT_REF;
  let seed = u32(renderHash(p.id) * 16777215.0);
  let c = unpack2x16float(i.bondOffset[0]);
  let w = (i.uv - c) / R;
  // the stroke in w units
  let fl = SILT_STROKE / (px * R);
  // the somatic cells, front and back (at the limb, both halves' points crowd: the wall seen edge-on)
  let r2 = min(dot(w, w), 0.9999);
  let zf = sqrt(1.0 - r2);
  let ww = w * inverseSqrt(max(dot(w, w), 1e-12) / r2);
  let cells = siltSphereHalf(vec3f(ww, zf), w, seed, false, fl) + siltSphereHalf(vec3f(ww, -zf), w, seed, true, fl);
  // the gel wall: a hairline just outside the sphere (0.006 of its radius, or the stroke, its light kept)
  let hw = max(0.006, fl);
  let hull = exp(-sqr2(length(w) - 1.015) / (2.0 * hw * hw)) * (0.006 / hw);
  var rgb = wall * cells + SILT_HULL * (hull * xs);
  var sum = dot(wall, SILT_LUMA) * SILT_LATTICE_SUM + dot(SILT_HULL, SILT_LUMA) * xs * SILT_HULL_SUM;
  // the daughter colonies, the best fed of its cells, at their places; the last violet and dim
  for (var k = 0u; k < min(kd, 9u); k++) {
    var word = 0u;
    switch (k) {
      case 0u: { word = i.bondOffset[1]; }
      case 1u: { word = i.bondOffset[2]; }
      case 2u: { word = i.bondFrame[0]; }
      case 3u: { word = i.bondFrame[1]; }
      case 4u: { word = i.bondFrame[2]; }
      case 5u: { word = i.contact[0]; }
      case 6u: { word = i.contact[1]; }
      case 7u: { word = i.contact[2]; }
      default: { word = i.contact2[0]; }
    }
    let d = siltDaughter(w, (unpack2x16float(word) - c) / R, seed, k, fl);
    let violet = k + 1u == kd && kd > 1u;
    let dc = select(col * (0.85 + 0.25 * siltR(seed, 320u + k)), second, violet);
    let level = select(0.55, 0.18, violet);
    rgb += dc * (d.val * level);
    sum += dot(dc, SILT_LUMA) * level * d.sum;
  }
  // light conserved: the body's n sprites' light (pi/3 of the colour a cell, in radii squared), over the sphere's
  // drawing summed in w units (R squared radii each)
  rgb *= 1.0471976 * lum * n / (max(sum, 1e-6) * R * R);
  let cov = 1.0 - smoothstep(0.98, 1.03, length(w));
  return vec4f(mix(col * far, rgb, lod), mix(far * SPRITE_COVER, cov, lod));
}
fn siltColor(i: PO, p: Particle, kind: u32, org: u32, far: f32) -> vec4f {
  let px = i.geom.x;
  let lod = detailLOD(min(px, view.pointSize));
  if (lod <= 0.0) { return vec4f(i.col * far, far * SPRITE_COVER); }
  if (org == 0u) { return siltColonyColor(i, p, far, lod); }
  let col = i.col;
  let lum = max(dot(col, SILT_LUMA), 1e-6);
  // rule 1: the outline ring until 6 px a radius, the full drawing in from 6 to 9 px; rule 3: its walls' colour
  let full = smoothstep(6.0, 9.0, px);
  let wall = siltWall(col, mix(0.85, 0.45, full));
  let second = siltSecond(col);
  let xs = lum / SILT_REF;
  let seed = u32(renderHash(p.id) * 16777215.0);
  let dir = i.geom.zw;
  let unit = siltScale(org);
  // a pixel and the stroke, in the drawing's units
  let pxu = 1.0 / (px * unit);
  var ctx = SiltCtx(SILT_STROKE * pxu, pxu, seed, SILT_LIGHT, px * unit);
  var L = siltZero();
  var sums = siltSums(org);
  // how much of its drawing the cell holds, in the drawing's units squared against radii
  var area = unit * unit;
  // the middle tier: the outline's distance (radii)
  var sd = 1e9;
  let uv = i.uv;
  switch (org) {
    case 0u: {
      // (drawn whole by its body's drawer below; never reached)
    }
    case 1u: {
      // the whole twin about the cell (morph.x 1 and bond 0: its partner's offset), turned along its partner when the
      // partner lies beside it, else along its heading; never half a twin shared with a cell elsewhere
      let o = unpack2x16float(i.bondOffset[0]);
      let near = i.morph.x > 0.5 && dot(o, o) > 1e-4 && dot(o, o) < SILT_TWIN_NEAR * SILT_TWIN_NEAR;
      let ax = select(dir, o * inverseSqrt(max(dot(o, o), 1e-8)), near);
      let R = SILT_TWIN_R;
      let w = localPoint(uv, ax) / R;
      ctx = SiltCtx(SILT_STROKE / (px * R), 1.0 / (px * R), seed, SILT_LIGHT, px * R);
      L = siltTwin(w, ctx);
      sd = siltTwinSD(w) * R;
      area = R * R;
    }
    case 2u: {
      let w = localPoint(uv, dir) / unit;
      L = siltLens(w, ctx);
      sd = siltLensSD(w) * unit;
    }
    case 3u: {
      let w = localPoint(uv, dir) / unit;
      L = siltStar(w, ctx);
      // (its outline: its centre's ring and its spokes)
      let n = siltStarN(seed);
      let a0 = siltR(seed, 6u) * TAU;
      let a = a0 + TAU / n * round(siltWrap(atan2(w.y, w.x) - a0) / (TAU / n));
      let u = vec2f(cos(a), sin(a));
      sd = min(abs(length(w) - 0.14), siltSeg(w, 0.14 * u, 0.92 * u).x) * unit;
    }
    case 4u: {
      let w = localPoint(uv, dir) / unit;
      L = siltBurr(w, ctx);
      sd = (length(w) - siltBurrEdge(atan2(w.y, w.x))) * unit;
    }
    case 5u: {
      let w = localPoint(uv, dir);
      // (the ciliate's light in the image's frame, turned into its own)
      ctx.lt = localPoint(SILT_LIGHT, dir);
      L = siltCiliate(w, ctx);
      sd = length(w) - 1.0;
    }
    default: {}
  }
  // light conserved: the drawing's sum is the sprite's, pi/3 of its colour
  let lightTo = 1.0471976 * lum;
  let sumLum = max(dot(siltRgb(sums, col, wall, second, xs), SILT_LUMA) * area, 1e-6);
  let rgbFull = siltRgb(L, col, wall, second, xs) * (lightTo / sumLum);
  // the middle tier: its outline as a ring of Tidemote's stroke, in its wall's colour, its light the sprite's
  let fl = SILT_STROKE / px;
  var rgbRing = vec3f(0.0);
  var covRing = 0.0;
  if (full < 1.0) {
    {
      let len = siltRingLen(org) * select(unit, sqrt(area), org == 1u);
      rgbRing = wall * exp(-sd * sd / (2.0 * fl * fl)) * (lightTo / (max(dot(wall, SILT_LUMA), 1e-6) * max(len, 0.1) * fl * SILT_RT2PI));
      covRing = 0.5 * (1.0 - siltTanh(sd / fl));
    }
  }
  let rgb = mix(rgbRing, rgbFull, full);
  let cv = clamp(mix(covRing, L.cov, full), 0.0, 1.0);
  return vec4f(mix(i.col * far, rgb, lod), mix(far * SPRITE_COVER, cv, lod));
}
// SILT: a husk drawn as the dead form of the organism its cell was (docs/ORGANISMS.md, Husks), in the catalogue's
// strokes: the lens an empty glass shell (its wall, raphe and striae, no interior), the spoked star and the glass burr a
// bare glass skeleton (spokes, web, rim, spines and rays, no glow or fill), the colonial sphere collapsed and wrinkled
// (no daughters), the twin jelly cell's envelope deflated and creased about two shrunken cells, the ciliated sphere a
// faint ring with no cilia. form: SILT_ORG + 1 (0: unknown, drawn as a collapsed sphere); w the point in the husk's
// own frame (1: its quad's radius); px its pixels a unit; r how far it has rotted (0..1): it fades, and breaks into
// angular fragments that drift apart, the last of them gone.
const SILT_GLASS = vec3f(0.86, 0.92, 1.0);
// how much of its quad a husk's drawing takes (its unit SILT_HUSK_PAD of the living drawing's), so its fragments stay
// inside the quad wherever they drift (huskSize, src/shaders.js, enlarges the quad by as much, so a fresh husk keeps
// its size)
const SILT_HUSK_PAD = 0.8;
// A rigid husk broken (lens, spoked star, glass burr): two or three straight cuts across it, not quite through its
// middle, make four to seven clean pieces. As it rots (r) each moves out from the middle and a little aside, and turns
// a little about its own middle, so gaps open between them; they fade, and past half rotted all but two or three of
// them go, the last ones faint and well apart. Each piece is drawn as its own part of the husk only, its light added
// (siltHuskColor sums them), so where pieces overlap neither hides the other.
// (q: the point in the unbroken husk; keep: the piece's fading there; edge: the point's distance inside the piece's
// edges, in pixels, negative outside)
struct SiltPiece { q: vec2f, keep: f32, edge: f32 };
// (a lens, long and thin, is cut three times across its length, into segments; the round ones two or three times
// through near the middle)
fn siltHuskCuts(seed: u32, form: u32) -> u32 { return select(select(2u, 3u, siltR(seed, 950u) < 0.7), 3u, form == 3u); }
// piece k (a pattern of sides of the cuts, one bit a cut) at w: the point in the unbroken husk, and how much of the
// piece is there (its edges sharp, a pixel of smoothing)
fn siltHuskPiece(w: vec2f, k: u32, seed: u32, r: f32, px: f32, form: u32) -> SiltPiece {
  let nl = siltHuskCuts(seed, form);
  let lens = form == 3u;
  var nrm = array<vec2f, 3>();
  var off = array<f32, 3>();
  let a0 = siltR(seed, 951u) * 3.14159265;
  for (var j = 0u; j < 3u; j++) {
    var a = a0 + f32(j) * 3.14159265 / f32(nl) + 0.35 * (siltR(seed, 952u + j) - 0.5);
    off[j] = 0.12 * (siltR(seed, 956u + j) - 0.5);
    if (lens) {
      // (across its length: the cuts' normals near its axis, the cuts spread along it)
      a = 0.5 * (siltR(seed, 952u + j) - 0.5);
      off[j] = 0.28 * (f32(j) - 1.0) + 0.08 * (siltR(seed, 956u + j) - 0.5);
    }
    nrm[j] = vec2f(cos(a), sin(a));
  }
  // the piece's way out: the sum of its sides' normals
  var dir = vec2f(0.0);
  for (var j = 0u; j < nl; j++) { dir += select(-1.0, 1.0, ((k >> j) & 1u) != 0u) * nrm[j]; }
  dir = dir / max(length(dir), 1e-3);
  let side = vec2f(-dir.y, dir.x);
  let t = r * ((0.15 + 0.05 * siltR(seed, 960u + k)) * dir + 0.04 * (siltR(seed, 970u + k) - 0.5) * side);
  let th = r * 0.35 * (siltR(seed, 980u + k) - 0.5);
  let piv = 0.3 * dir;
  let e = w - piv - t;
  let cs = cos(th);
  let sn = sin(th);
  let q = vec2f(cs * e.x + sn * e.y, -sn * e.x + cs * e.y) + piv;
  var inside = 1e9;
  for (var j = 0u; j < nl; j++) {
    inside = min(inside, select(-1.0, 1.0, ((k >> j) & 1u) != 0u) * (dot(q, nrm[j]) - off[j]));
  }
  var keep = 1.0;
  // fading, each at its own pace; two or three of them (by the cuts) last, the rest gone between 0.5 and 0.8
  keep *= 1.0 - (0.65 + 0.2 * siltR(seed, 985u + k)) * smoothstep(0.25, 0.95, r);
  let np = 1u << nl;
  let first = u32(siltR(seed, 995u) * f32(np)) % np;
  // (a lens's two end segments last: all of its cuts' sides alike)
  let last = select(((k + np - first) % np) < nl, k == 0u || k == np - 1u, lens);
  if (!last) {
    keep *= 1.0 - smoothstep(0.0, 0.06, r - (0.5 + 0.3 * siltR(seed, 990u + k)));
  }
  return SiltPiece(q, keep, inside * px);
}
// How much a point of a glass burr's husk (v in its drawing's units, a pixel pv of them) lies on its hard skeleton, its
// rim's line or a ray, rather than in the soft glow about the rim or on a spine: there a break stays sharp, elsewhere it
// is feathered
fn siltHuskBurrCore(v: vec2f, pv: f32) -> f32 {
  let d = length(v) + 1e-6;
  let ang = atan2(v.y, v.x);
  let w = max(1.5 * pv, 0.012);
  var core = exp(-sqr2(d - siltBurrEdge(ang)) / (2.0 * w * w));
  if (d < 0.65) {
    let a = TAU * round(siltWrap(ang - 0.2) / (TAU / 8.0)) / 8.0 + 0.2;
    let sp = siltSeg(v, vec2f(0.0), 0.6 * vec2f(cos(a), sin(a)));
    core = max(core, exp(-sp.x * sp.x / (2.0 * w * w)));
  }
  return core;
}
// A soft husk's outline breaking (colonial sphere, twin jelly cell, ciliated sphere): cut into short arcs about its
// middle, the gaps between them widening and more arcs lost as it rots (a: the angle at the point, px its pixels a
// unit, d its distance from the middle)
fn siltHuskArcs(a: f32, d: f32, seed: u32, r: f32, px: f32) -> f32 {
  if (r < 0.05) { return 1.0; }
  let n = 26.0;
  let u = (a / TAU + 0.5) * n;
  let k = u32(floor(u)) % 26u;
  let f = fract(u);
  let gap = 0.08 + 0.3 * r;
  let aa = n / max(TAU * d * px, 1e-3);
  var m = smoothstep(gap * 0.5, gap * 0.5 + aa, f) * smoothstep(gap * 0.5, gap * 0.5 + aa, 1.0 - f);
  m *= select(0.0, 1.0, siltR(seed, 1000u + k) > 1.25 * r - 0.2);
  return m;
}
// A soft husk crumbling: fine specks where it lay, drifting out and away as it rots, then fading (w in its quad's
// radii; inside tells whether a point, in its drawing's units, lies within the husk; S its unit in the quad's radii)
fn siltHuskOutline(form: u32, v: vec2f, seed: u32) -> f32 {
  let d = length(v) + 1e-6;
  if (form == 2u) { return siltTwinSD(vec2f(v.x, v.y * 1.25)) + 0.08; }
  if (form == 6u) { return d - 0.96; }
  let a = atan2(v.y, v.x);
  let s1 = siltR(seed, 1u) * TAU;
  let s2 = siltR(seed, 2u) * TAU;
  return d - 0.82 * (1.0 + 0.10 * sin(3.0 * a + s1) + 0.06 * sin(5.0 * a + s2) + 0.03 * sin(11.0 * a + s1));
}
fn siltHuskSpecks(w: vec2f, form: u32, S: f32, seed: u32, r: f32, px: f32) -> f32 {
  let amt = smoothstep(0.08, 0.35, r) * (1.0 - smoothstep(0.7, 1.0, r));
  if (amt <= 0.0) { return 0.0; }
  let h = 0.08;
  let base = vec2i(floor(w / h));
  let sig = max(0.008, 0.6 / px);
  var acc = 0.0;
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      let cc = base + vec2i(x, y);
      let cs = siltCell(cc) ^ (seed * 7u + 3u);
      let src = (vec2f(cc) + 0.2 + 0.6 * siltR2(cs, 1u)) * h;
      let sd = siltHuskOutline(form, src / S, seed);
      if (sd > 0.02 || siltR(cs, 3u) > 0.75) { continue; }
      let out = src / max(length(src), 1e-3);
      let ra = siltR(cs, 5u) * TAU;
      let at = src + r * (0.10 * siltR(cs, 7u) * out + 0.05 * vec2f(cos(ra), sin(ra)));
      let dv = w - at;
      // (brighter where the outline was)
      let rim = 0.5 + 0.8 * exp(-sd * sd / (2.0 * 0.05 * 0.05));
      acc += siltSplat(dot(dv, dv), sig, 0.9 * rim * (0.6 + 0.8 * siltR(cs, 9u)), 0.0);
    }
  }
  return acc * amt;
}
fn siltHuskLens(v: vec2f, c: SiltCtx) -> SiltL {
  var L = siltLens(v, c);
  // (the valve's fine striae stay as glass, faint; its colour gone; the nodule and raphe dimmer)
  L.w += 0.25 * L.p;
  L.p = 0.0;
  L.x *= 0.6;
  L.xw *= 0.8;
  L.cov *= 0.25;
  return L;
}
fn siltHuskStar(v: vec2f, c: SiltCtx) -> SiltL {
  var L = siltStar(v, c);
  // (no glowing centre; its beads and web glass)
  L.w += 0.6 * L.p;
  L.p = 0.0;
  L.x = vec3f(0.0);
  L.cov *= 0.2;
  return L;
}
fn siltHuskBurr(v: vec2f, c: SiltCtx) -> SiltL {
  var o = siltZero();
  let d = length(v) + 1e-6;
  if (d > 1.15) { return o; }
  let fl = c.fl;
  let ang = atan2(v.y, v.x);
  let edge = siltBurrEdge(ang);
  let rw = max(0.025, fl);
  o.w += exp(-sqr2(d - edge) / (2.0 * rw * rw)) * (0.025 / rw) * 0.55;
  o.cov = 0.15 * (0.5 * (1.0 - siltTanh((d - edge) / max(0.03, fl))));
  let ssig = max(0.012, fl);
  let k0 = i32(floor(siltWrap(ang) / TAU * 70.0 + 70.0));
  for (var j = -1; j <= 1; j++) {
    let k = u32((k0 + j + 140) % 70);
    let a = TAU * (f32(k) + siltR(c.seed, 500u + k)) / 70.0;
    let e = siltBurrEdge(a);
    let L = 0.15 + 0.17 * siltR(c.seed, 600u + k);
    let u = vec2f(cos(a), sin(a));
    let sp = siltSeg(v, e * u, (e + L) * u);
    o.w += siltLine(sp.x, ssig, 0.16 * (1.0 - sp.y), fl, siltStep(ssig, c.px));
  }
  if (d < 0.65) {
    let r0 = i32(round(siltWrap(ang - 0.2) / (TAU / 8.0)));
    for (var j = -1; j <= 1; j++) {
      let a = TAU * f32(r0 + j) / 8.0 + 0.2;
      let sp = siltSeg(v, vec2f(0.0), 0.6 * vec2f(cos(a), sin(a)));
      o.w += siltLine(sp.x, 0.01, 0.2 * (1.0 - sp.y), fl, siltStep(0.01, c.px));
    }
  }
  return o;
}
fn siltHuskCiliate(v: vec2f, c: SiltCtx) -> SiltL {
  var o = siltZero();
  let d = length(v) + 1e-6;
  if (d > 1.1) { return o; }
  let fl = c.fl;
  let lit = 0.15 + 0.85 * sqr2(clamp(dot(v, c.lt) / d, 0.0, 1.0));
  let w = max(0.012, fl);
  // (its pellicle, a little slack: the ring wavers)
  let rr = 0.96 + 0.025 * sin(atan2(v.y, v.x) * 5.0 + siltR(c.seed, 1u) * TAU);
  o.w += exp(-sqr2(d - rr) / (2.0 * w * w)) * (0.012 / w) * (0.2 + 0.6 * lit);
  let inside = 0.5 * (1.0 - siltTanh((d - rr) / max(0.01, fl)));
  o.x += inside * 0.003 * vec3f(0.75, 0.9, 1.0);
  o.cov = 0.2 * inside;
  return o;
}
// a collapsed sphere: a smaller wrinkled outline, creases across it, a few of its cells left, dim (no daughters)
fn siltHuskColony(v: vec2f, c: SiltCtx) -> SiltL {
  var o = siltZero();
  let d = length(v) + 1e-6;
  if (d > 1.1) { return o; }
  let fl = c.fl;
  let a = atan2(v.y, v.x);
  let s1 = siltR(c.seed, 1u) * TAU;
  let s2 = siltR(c.seed, 2u) * TAU;
  let R = 0.82 * (1.0 + 0.10 * sin(3.0 * a + s1) + 0.06 * sin(5.0 * a + s2) + 0.03 * sin(11.0 * a + s1));
  let hw = max(0.012, fl);
  o.w += exp(-sqr2(d - R) / (2.0 * hw * hw)) * (0.012 / hw) * 0.9;
  let inside = 0.5 * (1.0 - siltTanh((d - R) / max(0.02, fl)));
  o.cov = 0.4 * inside;
  // creases: four curved folds across it
  for (var k = 0u; k < 4u; k++) {
    let ca = siltR(c.seed, 10u + k) * 3.14159265;
    let u = vec2f(cos(ca), sin(ca));
    let nrm = vec2f(-u.y, u.x);
    let off = (siltR(c.seed, 20u + k) - 0.5) * 0.9 * R;
    let t = dot(v, u);
    let dd = dot(v, nrm) - off - 0.12 * sin(t * 4.0 + f32(k) * 1.7);
    let fw = max(0.01, fl);
    o.w += exp(-dd * dd / (2.0 * fw * fw)) * (0.01 / fw) * 0.35 * inside * (1.0 - smoothstep(0.5, 0.95, abs(t) / R));
  }
  // a few of its somatic cells, dim specks
  let h = 0.09;
  let base = vec2i(floor(v / h));
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let cc = base + vec2i(x, y);
      let cs = siltCell(cc) ^ c.seed;
      if (siltR(cs, 3u) > 0.45) { continue; }
      let pc = (vec2f(cc) + siltR2(cs, 5u)) * h;
      if (length(pc) > 0.9 * R) { continue; }
      let dv = v - pc;
      o.p += siltSplat(dot(dv, dv), 0.012, 0.35, fl);
    }
  }
  return o;
}
// the twin's envelope deflated and creased, its two cells shrunken
fn siltHuskTwin(v: vec2f, c: SiltCtx) -> SiltL {
  var o = siltZero();
  let fl = c.fl;
  // (flattened across, its edge wavering)
  let q = vec2f(v.x, v.y * 1.25);
  let sdf = siltTwinSD(q) + 0.05 * sin(atan2(v.y, v.x) * 7.0 + siltR(c.seed, 1u) * TAU) + 0.08;
  if (sdf > 0.3) { return o; }
  let w = max(0.02, fl);
  let inside = 0.5 * (1.0 - siltTanh(sdf / w));
  o.w += exp(-sdf * sdf / (2.0 * w * w)) * 0.55 * (0.02 / w) + inside * 0.03;
  o.cov = 0.4 * inside;
  // creases along the pair
  for (var k = 0u; k < 3u; k++) {
    let yk = (f32(k) - 1.0) * 0.32 + 0.08 * (siltR(c.seed, 10u + k) - 0.5);
    let dd = v.y - yk - 0.06 * sin(v.x * 5.0 + f32(k) * 2.1 + siltR(c.seed, 20u) * TAU);
    let fw = max(0.012, fl);
    o.w += exp(-dd * dd / (2.0 * fw * fw)) * (0.012 / fw) * 0.3 * inside * (1.0 - smoothstep(0.6, 1.2, abs(v.x)));
  }
  // its two cells, shrunken: small dim lumps of granules
  let side = select(-1.0, 1.0, v.x >= 0.0);
  let gc = v - vec2f(side * 0.42, 0.0);
  let lr = 0.42;
  let lump = 0.5 * (1.0 - siltTanh((length(gc) - lr) / max(0.04, fl)));
  let hh = 0.06;
  let base = vec2i(floor(gc / hh));
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let cc = base + vec2i(x, y);
      let cs = siltCell(cc) ^ (c.seed + select(0u, 0x5bd1e995u, side > 0.0));
      if (siltR(cs, 71u) > 0.6) { continue; }
      let pc = (vec2f(cc) + siltR2(cs, 73u)) * hh;
      if (length(pc) > lr) { continue; }
      let dv = gc - pc;
      let sp = siltSplat(dot(dv, dv), 0.01, 0.35 + 0.5 * pow(siltR(cs, 75u), 4.0), fl);
      if (side > 0.0) { o.s += sp; } else { o.p += sp; }
    }
  }
  o.p += 0.06 * lump;
  return o;
}
// a husk's light as colours: its own colour for what is left of its body, a pale cool glass for its walls and
// skeleton (dimmed with the husk), the absolute tints at its brightness
fn siltHuskColor(w: vec2f, form: u32, col: vec3f, px: f32, seed: u32, r: f32) -> vec4f {
  // (nothing past its quad: what is drawn here is all of it)
  if (max(abs(w.x), abs(w.y)) > 1.0) { return vec4f(0.0); }
  // its drawing's unit in the quad's radii
  var S = 0.72;
  switch (form) {
    case 2u: { S = 0.6; }    // twin: its envelope to about 1.4 S
    case 3u: { S = 0.85; }   // lens: its half-length
    case 4u: { S = 0.85; }   // spoked star
    case 5u: { S = 0.75; }   // glass burr: its spines to 1.15 S
    case 6u: { S = 0.78; }   // ciliated sphere
    default: {}
  }
  S *= SILT_HUSK_PAD;
  let rigid = form >= 3u && form <= 5u;
  let lum = max(dot(col, SILT_LUMA), 1e-6);
  // (its glass keeps a tint of the colour it died with, as the husk's colour drains)
  let tint = mix(SILT_GLASS / dot(SILT_GLASS, SILT_LUMA), col / lum, 0.55);
  let glass = tint * lum;
  var rgb = vec3f(0.0);
  var alpha = 0.0;
  // (unbroken, one piece: the whole husk; broken, each piece's own light added)
  let np = select(1u, 1u << siltHuskCuts(seed, form), rigid && r >= 0.02);
  for (var k = 0u; k < np; k++) {
    var q = w;
    var cover = 1.0;
    if (np > 1u) {
      let pc = siltHuskPiece(w, k, seed, r, px, form);
      q = pc.q;
      // (a break sharp, a pixel; a glass burr's feathered over two where it crosses the glow and spines)
      var edge = clamp(pc.edge + 0.5, 0.0, 1.0);
      if (form == 5u) {
        let soft = smoothstep(-1.0, 1.0, pc.edge);
        edge = mix(soft, edge, siltHuskBurrCore(q / S, 1.0 / (px * S)));
      }
      cover = pc.keep * edge;
    }
    if (cover <= 0.0) { continue; }
    let v = q / S;
    let ctx = SiltCtx(SILT_STROKE / (px * S), 1.0 / (px * S), seed, SILT_LIGHT, px * S);
    var L = siltZero();
    switch (form) {
      case 2u: { L = siltHuskTwin(v, ctx); }
      case 3u: { L = siltHuskLens(v, ctx); }
      case 4u: { L = siltHuskStar(v, ctx); }
      case 5u: { L = siltHuskBurr(v, ctx); }
      case 6u: { L = siltHuskCiliate(v, ctx); }
      default: { L = siltHuskColony(v, ctx); }
    }
    if (!rigid) {
      // thinning: its body fades first, its outline breaks into arcs and goes after
      let body = 1.0 - smoothstep(0.1, 0.7, r);
      L.p *= body;
      L.s *= body;
      L.x *= body;
      L.cov *= body;
      // (the arcs on its outline only; the creases and folds within fade with its body)
      let sd = siltHuskOutline(form, v, seed);
      let near = exp(-sd * sd / (2.0 * 0.07 * 0.07));
      let arcs = siltHuskArcs(atan2(v.y, v.x), length(q), seed, r, px) * (1.0 - smoothstep(0.35, 0.9, r));
      L.w *= mix(body, arcs, near);
    }
    let xs = lum / SILT_REF;
    rgb += siltRgb(L, col, glass, col * 0.85, xs) * cover;
    alpha = max(alpha, clamp(L.cov, 0.0, 1.0) * cover);
  }
  if (!rigid) {
    let sp = siltHuskSpecks(w, form, S, seed, r, px);
    rgb += mix(col, glass, 0.5) * sp;
    alpha = max(alpha, clamp(sp, 0.0, 1.0) * 0.5);
  }
  return vec4f(rgb, alpha);
}

`;

// What a catalogue cell's record carries for its body, from pointCell (DRAW_WGSL) to siltColor: a twin's partner (its
// offset in bonds0[0], morph.x 1 and morph.y its seed). Needs: intent, bondsIn, parts, swayAt, swayFresh,
// drawnPosWith, wrapd, view, renderHash.
export const SILT_BODY_WGSL = /* wgsl */ `// i18n-ignore (WGSL)
// ---- SILT's bodies, for a catalogue cell's drawing (src/silt/organisms.js)
fn siltMother(ii: u32, k: u32) -> u32 {
  let m = intent[ii].z;
  if (m < arrayLength(&parts) && m != ii && parts[m].kind == k) { return m; }
  return 0xffffffffu;
}
fn siltChild(ii: u32, k: u32) -> u32 {
  let inN = min(bondsIn[ii * 5u], 4u);
  for (var c = 0u; c < inN; c++) {
    let j = bondsIn[ii * 5u + 1u + c];
    if (j < arrayLength(&parts) && j != ii && parts[j].kind == k && intent[j].z == ii) { return j; }
  }
  return 0xffffffffu;
}
fn siltOffset(index: u32, at: vec2f, px: f32) -> vec2f {
  let q = parts[index];
  let st = swayAt(q.id);
  let has = swayFresh(st, q.id);
  return wrapd(drawnPosWith(q, st, has) - at) * view.ppu / px;
}
struct SiltBody { bonds: vec2u, morph: vec4f, has: bool };
// A colonial sphere's body, as its cell ii sees it: a walk of its kind's cells joined by bonds (kept or keeping, up to
// 48). Its drawer is the cell of lowest id; for the drawer, the sphere: its centre (the cells' mean, from ii, in ii's
// radii), its radius (to the farthest cell's edge), its cells, and its best fed (up to 9, a quarter of its cells)
// as daughter colonies at their places.
struct SiltColony { drawer: bool, n: u32, c: vec2f, R: f32, kd: u32, d: array<vec2f, 9> };
fn siltColonyBody(ii: u32, k: u32, at: vec2f, px: f32) -> SiltColony {
  var o: SiltColony;
  var seen: array<u32, 48>;
  var off: array<vec2f, 48>;
  seen[0] = ii;
  off[0] = vec2f(0.0);
  var n = 1u;
  var h = 0u;
  let me = parts[ii].id;
  o.drawer = true;
  while (h < n) {
    let x = seen[h];
    h++;
    let inN = min(bondsIn[x * 5u], 4u);
    for (var e = 0u; e < 2u + inN; e++) {
      var y = 0xffffffffu;
      if (e == 0u) { y = intent[x].z; } else if (e == 1u) { y = intent[x].w; } else { y = bondsIn[x * 5u + e - 1u]; }
      if (y >= arrayLength(&parts) || y == x || parts[y].kind != k) { continue; }
      var dup = false;
      for (var m = 0u; m < n; m++) { dup = dup || seen[m] == y; }
      if (dup || n >= 48u) { continue; }
      seen[n] = y;
      off[n] = siltOffset(y, at, px);
      if (parts[y].id < me) { o.drawer = false; }
      n++;
    }
  }
  o.n = n;
  if (!o.drawer) { return o; }
  var c = vec2f(0.0);
  for (var m = 0u; m < n; m++) { c += off[m]; }
  c /= f32(n);
  var R = 1.0;
  for (var m = 0u; m < n; m++) { R = max(R, length(off[m] - c) + 1.0); }
  o.c = c;
  o.R = R;
  // the best fed, in order (an insertion into the nine kept)
  let kd = min(9u, n / 4u);
  var en: array<f32, 9>;
  for (var m = 0u; m < 9u; m++) { en[m] = -1e9; }
  for (var m = 0u; m < n; m++) {
    var e = parts[seen[m]].energy;
    var at2 = off[m];
    for (var q = 0u; q < kd; q++) {
      if (e > en[q]) {
        let te = en[q]; let ta = o.d[q];
        en[q] = e; o.d[q] = at2;
        e = te; at2 = ta;
      }
    }
  }
  o.kd = kd;
  return o;
}
fn siltBody(ii: u32, k: u32, org: u32, at: vec2f, px: f32) -> SiltBody {
  var b = SiltBody(vec2u(0u), vec4f(0.0), false);
  let NO = 0xffffffffu;
  if (org == 1u) {
    // a twin: its body is a pair, a mother and the daughter who keeps her (the one bond either holds, made at the
    // daughter's birth; a later daughter is alone until her own first division)
    b.has = true;
    var partner = siltMother(ii, k);
    if (partner == NO) { partner = siltChild(ii, k); }
    if (partner != NO) {
      let o = siltOffset(partner, at, px);
      if (dot(o, o) < 16.0) {
        b.bonds.x = pack2x16float(o);
        b.morph = vec4f(1.0, renderHash(parts[partner].id), 0.0, 0.0);
      }
    }
  }
  return b;
}
`;

// ---- the copepod, after its reference (docs/lookdev/organisms/draft15_copepod.py, copepod(), and
// draft17_copepod_biolum.py, lights(); their output, silt_copepod_biolum.png), in its own pass over the scene's cells.
// Its body is a kinematic drawing (src/silt/podpose.js): its prosome, eyes and antennae laid out in its body's frame
// along its heading (u along it toward the head, v across it, in lengths), its tail's joints following the path it
// swam. One instance a copepod (PodOne: its centre at u = 0.2, its length and reach; its seed, brightness, growth and
// flare; its heading, its fan's opening; its functional genes; its drops and spines; its four colours), its points in a
// storage buffer (POD_PTS a copepod: its tail's joints in lengths from its centre, the world's axes; its antennae's
// curves in its body's frame); and one instance a cloud of light a startle left (drawn first, behind the copepods).
// As in the reference, it is light: a glassy shell lit at its rim (a bright rim line, a soft halo inside it, a faint
// fill, its segment lines), an interior mass seen through it that hides what lies behind it in part, a pigment star
// behind its head, oil drops (its store gene), a tail of glassy segments, a feathered fan (thrust), jointed antennae
// with spines along their front edge (their number by sense) and setae at their tips, two black marble eyes with a
// glint, and its bioluminescent spots (flash), flaring when startled. The reference's sums are drawn in order, its
// occlusions (the mass, the eyes) as the pass's premultiplied over blend (engine.js): the light so far darkened by an
// occluder, and the occluder's coverage taken from what lies behind. All of it blooms with the rest of the scene.
// Lines and spots narrower than the pool's thinnest stroke are drawn at it with their light kept (siltSplat, siltLine).
export const siltPodWGSL = (POD_MAX) => /* wgsl */ `// i18n-ignore (WGSL)
const TAU = 6.28318530718;
fn renderHash(v: u32) -> f32 {
  var h = v * 747796405u + 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  h = (h >> 22u) ^ h;
  return f32(h) / 4294967296.0;
}
${SILT_COMMON_WGSL}
struct PodView {
  cam: vec2f, world: vec2f, res: vec2f,
  ppu: f32, pointSize: f32, pointGain: f32, lineGain: f32,
  linkR: f32, time: f32, selId: u32, matterGain: f32,
  focusOn: u32, roleMask: u32, stateMode: u32, mute: f32,
  memberKind: u32, memberN: u32, detail: u32, culled: u32,
};
// a: its centre x, y (world, at u = 0.2), its length (world units), how far its drawing reaches (lengths); b: its seed
// (bits), brightness, growth, flare; c: its heading (unit vector), its fan's opening, 0; d: its sense, flash, thrust
// and store genes; e: its oil drops, its antennae's spines, its lights' calm glow (1 in full light, up to 2 in deep
// shade; 0 read as 1), 0; then its colours: shell, inner, pigment, light
// (linear, each its brightest channel 1)
struct PodOne { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, shell: vec4f, inner: vec4f, pig: vec4f, light: vec4f };
// a cloud: a: its origin x, y (where the copepod's u = 0 was), its length then, its age (s); b: its dots, its seed
// (bits), its fading (1 to 0), its flash gene; c: its heading then (unit vector); col: its light
struct CloudOne { a: vec4f, b: vec4f, c: vec4f, col: vec4f };
// how many copepods and clouds, and 1 with a hand's drop of water; the drop (its centre, radius); the copepods; the
// clouds
struct PodDraw { n: vec4u, pad: vec4f, pods: array<PodOne, ${POD_MAX}>, clouds: array<CloudOne, ${POD_MAX}> };
@group(0) @binding(0) var<uniform> view: PodView;
@group(0) @binding(1) var<uniform> pd: PodDraw;
@group(0) @binding(2) var<storage, read> pp: array<vec2f>;
const POD_PTS = ${POD_PTS}u;
const P_TAIL = ${P_TAIL}u;
const P_ANTC = ${P_ANTC}u;
const TAILN = ${TAIL.length}u;
// its tail's segments' half-widths, and where its shell's segments meet (podpose.js TAIL, SEGS)
fn podTailW(i: u32) -> f32 { var a = array<f32, ${TAIL.length}>(${TAIL.map((t) => t[1].toFixed(4)).join(', ')}); return a[min(i, ${TAIL.length - 1}u)]; }
fn podSeg(i: u32) -> f32 { var a = array<f32, 4>(${SEGS.slice(0, 4).map((x) => x.toFixed(3)).join(', ')}); return a[min(i, 3u)]; }
// where the cloud's box is centred, behind its origin, and its half-size (lengths)
const CLOUD_U = -0.72;
const CLOUD_HALF = 0.85;
struct PodVO {
  @builtin(position) pos: vec4f,
  @location(0) v: vec2f,
  @location(1) @interpolate(flat) k: u32,
  @location(2) @interpolate(flat) cl: u32,
};
struct PodOut { @location(0) all: vec4f, @location(1) live: vec4f };
@vertex fn vsPod(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> PodVO {
  var o: PodVO;
  o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  o.v = vec2f(0.0);
  let nc = pd.n.y;
  let nd = pd.n.z;
  let corner = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  var centre: vec2f;
  var halfW: f32;
  var vs: f32;
  if (ii < nc) {
    // a cloud (in lengths from its box's centre, the world's axes)
    let c = pd.clouds[ii];
    o.k = ii; o.cl = 1u;
    centre = c.a.xy + c.c.xy * CLOUD_U * c.a.z;
    vs = CLOUD_HALF * (1.0 + 0.15 * c.a.w);
    halfW = vs * c.a.z;
  } else if (ii < nc + nd) {
    // the water a hand carries (in its radii from its centre)
    o.k = 0u; o.cl = 2u;
    centre = pd.pad.xy;
    vs = 1.2;
    halfW = vs * pd.pad.z;
  } else {
    let k = ii - nc - nd;
    if (k >= pd.n.x) { return o; }
    let q = pd.pods[k];
    o.k = k; o.cl = 0u;
    centre = q.a.xy;
    halfW = q.a.w * q.a.z;
    vs = q.a.w;
  }
  var dc = centre - view.cam;
  dc -= view.world * round(dc / view.world);
  let mid = dc * view.ppu;
  let half = halfW * view.ppu;
  if (any(abs(mid) > view.res * 0.5 + vec2f(half))) { return o; }
  let scr = mid + corner * half;
  o.pos = vec4f(scr.x / (view.res.x * 0.5), -scr.y / (view.res.y * 0.5), 0.0, 1.0);
  o.v = corner * vs;
  return o;
}
fn atan2z(y: f32, x: f32) -> f32 { return select(atan2(y, x), 0.0, x == 0.0 && y == 0.0); }
// a world-axes offset from its centre (lengths) in its body's frame, for heading f
fn podBody(p: vec2f, f: vec2f) -> vec2f { return vec2f(0.2 + dot(p, f), -p.x * f.y + p.y * f.x); }
// its tail's joint i in its body's frame
fn podJ(k: u32, i: u32, f: vec2f) -> vec2f { return podBody(pp[k * POD_PTS + P_TAIL + i], f); }
// the prosome's half-width at u (the reference's halfw)
fn podHalfw(u: f32) -> f32 {
  let t = clamp((u + 0.02) / 0.56, 0.0, 1.0);
  return 0.112 * sqrt(max(4.0 * t * (1.0 - t) * (0.55 + 0.45 * t) / 0.62, 0.0)) * max(1.12 - 0.12 * t, 0.0);
}
// smooth value noise of about unit spread, cells sz across (the reference's blurred noise, its stand-in)
fn podNoise(p: vec2f, sz: f32, s: u32) -> f32 {
  let g = p / sz;
  let i = vec2i(floor(g));
  let f = g - floor(g);
  let w = f * f * (3.0 - 2.0 * f);
  let a = siltR(s ^ siltCell(i), 0u);
  let b = siltR(s ^ siltCell(i + vec2i(1, 0)), 0u);
  let c = siltR(s ^ siltCell(i + vec2i(0, 1)), 0u);
  let d = siltR(s ^ siltCell(i + vec2i(1, 1)), 0u);
  return (mix(mix(a, b, w.x), mix(c, d, w.x), w.y) - 0.5) / 0.18;
}
// a point on an antenna's curve, and its direction
fn podBez(a: vec2f, b: vec2f, c: vec2f, t: f32) -> vec2f { let s = 1.0 - t; return s * s * a + 2.0 * s * t * b + t * t * c; }
fn podBezD(a: vec2f, b: vec2f, c: vec2f, t: f32) -> vec2f { return normalize(2.0 * (1.0 - t) * (b - a) + 2.0 * t * (c - b) + vec2f(1e-9)); }
// a line of the reference's (draft2.line): from a to b, sigma sg, its brightness amp0 at a to amp1 at b
fn podLine(p: vec2f, a: vec2f, b: vec2f, sg: f32, amp0: f32, amp1: f32, fl: f32, px: f32) -> f32 {
  let s = siltSeg(p, a, b);
  return siltLine(s.x, sg, mix(amp0, amp1, s.y), fl, siltStep(sg, px));
}
// The reference's sums in order: what lies behind kept by (1 - cov), then its light added (premultiplied)
struct PodL { rgb: vec3f, cov: f32 };
fn podOcc(o: ptr<function, PodL>, m: f32) { (*o).rgb *= 1.0 - m; (*o).cov = 1.0 - (1.0 - (*o).cov) * (1.0 - m); }
// b: its body frame; w: its rim's sigma; fl: the floor; px: a pixel (lengths); full: its full detail
fn podDraw(k: u32, b: vec2f, w0: vec2f, fl: f32, px: f32, full: bool) -> PodL {
  let q = pd.pods[k];
  let seed = bitcast<u32>(q.b.x);
  let f = q.c.xy;
  let grow = q.b.z;
  let flare = q.b.w;
  let sense = q.d.x;
  let flash = q.d.y;
  let thrust = q.d.z;
  let store = q.d.w;
  let w = w0.x;
  // its proportions as a young one: plumper, its eyes larger
  let plump = mix(1.35, 1.0, grow);
  let eyeS = mix(1.25, 1.0, grow);
  let shell = q.shell.rgb;
  let rimc = 0.18 * vec3f(1.0) + 0.82 * shell;
  // its interior: its inner colour, saturated by its store gene
  let inner = max(mix(vec3f(dot(q.inner.rgb, SILT_LUMA)), q.inner.rgb, 0.4 + 1.2 * store), vec3f(0.0));
  let pig = q.pig.rgb;
  let lc = q.light.rgb;
  var o = PodL(vec3f(0.0), 0.0);
  let U = b.x;
  let V = b.y / plump;
  // ---- the prosome: its rim, a halo inside it, a faint fill, its segment lines
  var hw = podHalfw(U);
  for (var i = 0u; i < 4u; i++) {
    let u0 = podSeg(i);
    hw -= 0.012 * exp(-sqr2(U - u0) / (2.0 * 0.010 * 0.010));
  }
  let sd = select(1e3, (abs(V) - hw) * plump, U > -0.03 && U < 0.545);
  let inside = 0.5 * (1.0 - siltTanh(sd / w));
  let rim = exp(-sd * sd / (2.0 * w * w));
  let halo = exp(-sqr2(sd + 2.5 * w) / (2.0 * sqr2(2.0 * w))) * inside;
  o.rgb += rim * 0.95 * rimc + halo * 0.30 * shell + inside * 0.12 * shell;
  var seg = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let u0 = podSeg(i);
    seg += exp(-sqr2(U - u0) / (2.0 * sqr2(0.7 * w)));
  }
  o.rgb += seg * inside * 0.12 * rimc;
  // ---- its interior: a mass seen through its shell, lobed and mottled, densest along its middle
  if (inside > 1e-3) {
    var n1 = 0.0;
    var n2 = 0.0;
    if (full) { n1 = podNoise(b, 0.0875, seed + 1u); n2 = podNoise(b, 0.03, seed + 2u); }
    let core = exp(-V * V / (2.0 * sqr2(0.070 + 0.012 * n1))) * clamp(U / 0.08, 0.0, 1.0) * clamp((0.50 - U) / 0.10, 0.0, 1.0);
    let mass = clamp(core * (0.85 + 0.30 * n1 + 0.12 * n2), 0.0, 1.3) * inside;
    podOcc(&o, 0.75 * clamp(mass, 0.0, 1.0));
    o.rgb += mass * 1.25 * inner;
    // its pigment star behind its head
    let pu = U - 0.42;
    let ang = atan2z(pu, V);
    let rr = length(vec2f(pu, V));
    let star = 1.6 * exp(-rr / (0.030 * (1.0 + 0.35 * cos(6.0 * ang + f32(seed % 1000u))))) * inside;
    o.rgb += clamp(star, 0.0, 1.0) * 2.0 * pig;
    // its oil drops (its store gene)
    if (full) {
      let nd = u32(q.e.x);
      for (var i = 0u; i < nd; i++) {
        let c = vec2f(0.06 + 0.25 * siltR(seed, 40u + i), (siltR(seed, 50u + i) - 0.5) * 0.10 * plump);
        o.rgb += inner * siltSplat(dot(b - c, b - c), 0.016, 0.8, fl);
      }
    }
  }
  // ---- its tail: glassy segments along the path it swam
  for (var i = 0u; i < TAILN; i++) {
    let ja = podJ(k, i, f);
    let jb = podJ(k, i + 1u, f);
    let m = 0.5 * (ja + jb);
    let dm = b - m;
    if (dot(dm, dm) > 0.08 * 0.08) { continue; }
    let ln = max(length(ja - jb), 1e-4);
    let ax = (ja - jb) / ln;
    let wd = podTailW(i);
    let e = length(vec2f(dot(dm, ax) / (0.62 * ln), (-dm.x * ax.y + dm.y * ax.x) / wd));
    o.rgb += (exp(-sqr2(e - 1.0) / (2.0 * sqr2(w / wd))) * 0.6 + clamp(1.0 - e, 0.0, 1.0) * 0.25) * rimc;
  }
  // ---- its fan: five feathered setae a side from its tail's end, wider by its thrust gene, opened in a hop's thrust
  {
    let je = podJ(k, TAILN, f);
    let fw = normalize(podJ(k, TAILN - 1u, f) - je + vec2f(1e-9));
    let ac = vec2f(-fw.y, fw.x);
    if (dot(b - je, b - je) < 0.25 * 0.25) {
      let fsc = 0.7 + 0.7 * thrust;
      let open = 1.0 + 0.4 * q.c.z;
      for (var s = 0u; s < 2u; s++) {
        let side = f32(s) * 2.0 - 1.0;
        let base = je + 0.01 * fw + side * 0.018 * ac;
        for (var bi = 0u; bi < 5u; bi++) {
          let a = side * (4.0 + 9.0 * f32(bi)) * open * mix(1.0, fsc, 0.6) * 0.017453293;
          let ln = (0.13 - 0.012 * abs(f32(bi) - 1.0)) * fsc;
          let end = base - ln * cos(a) * fw + ln * sin(a) * ac;
          o.rgb += rimc * podLine(b, base, end, 0.0030, 0.45, 0.225, fl, px);
          if (full) {
            for (var j = 1u; j < 5u; j++) {
              let p = mix(base, end, f32(j) / 5.0);
              o.rgb += rimc * podLine(b, p, p - 0.012 * fw + 0.010 * ac, 0.0015, 0.12, 0.12, fl, px);
              o.rgb += rimc * podLine(b, p, p - 0.012 * fw - 0.010 * ac, 0.0015, 0.12, 0.12, fl, px);
            }
          }
        }
      }
    }
  }
  // ---- its antennae: jointed, spines along their front edge (sense), setae at their tips
  let ns = u32(q.e.y);
  for (var s = 0u; s < 2u; s++) {
    let side = f32(s) * 2.0 - 1.0;
    let a0 = pp[k * POD_PTS + P_ANTC + 3u * s];
    let a1 = pp[k * POD_PTS + P_ANTC + 3u * s + 1u];
    let a2 = pp[k * POD_PTS + P_ANTC + 3u * s + 2u];
    // the reference's 160 spots along it, as one line: its spacing
    let ds = 0.5 * (length(a1 - a0) + length(a2 - a1) + length(a2 - a0)) / 159.0;
    var best = vec2f(1e9, 0.0);
    var prev = a0;
    for (var j = 1u; j <= 20u; j++) {
      let t = f32(j) / 20.0;
      let cur = podBez(a0, a1, a2, t);
      let sg = siltSeg(b, prev, cur);
      if (sg.x < best.x) { best = vec2f(sg.x, (f32(j - 1u) + sg.y) / 20.0); }
      prev = cur;
    }
    if (best.x > 0.12) { continue; }
    let t = best.y;
    o.rgb += rimc * siltLine(best.x, 0.0060 * (1.0 - 0.55 * t), 0.50 * (1.0 - 0.3 * t), fl, max(ds, 0.25 * px));
    if (full && best.x < 0.06) {
      for (var j = 0u; j < ns; j++) {
        let kk = 10.0 + 144.0 * f32(j) / f32(max(ns, 2u) - 1u);
        let tk = kk / 159.0;
        let at = podBez(a0, a1, a2, tk);
        let dn = podBezD(a0, a1, a2, tk);
        var nrm = vec2f(dn.y, -dn.x) * side;
        if (nrm.x < 0.0) { nrm = -nrm; }
        o.rgb += rimc * siltSplat(dot(b - at, b - at), 0.0075 * (1.0 - 0.5 * kk / 160.0), 0.35, fl);
        let ln = 0.040 * (1.0 - 0.4 * kk / 160.0) * (0.8 + 0.4 * siltR(seed, 300u + 40u * s + j));
        o.rgb += rimc * podLine(b, at, at + (nrm + dn) * ln * 0.7, 0.0018, 0.30, 0.30, fl, px);
      }
    }
    if (full) {
      let d = podBezD(a0, a1, a2, 1.0);
      let an = atan2z(d.y, d.x);
      for (var j = 0u; j < 4u; j++) {
        let a = an + (f32(j) - 1.5) * 0.35;
        o.rgb += rimc * podLine(b, a2, a2 + 0.09 * vec2f(cos(a), sin(a)), 0.0018, 0.30, 0.0, fl, px);
      }
    }
  }
  // ---- its eyes: two small black marbles at the front corners of its head, a glint on each (lit from the upper left
  // of the screen, as the reference draws them)
  let R = 0.024 * eyeS;
  for (var s = 0u; s < 2u; s++) {
    let side = f32(s) * 2.0 - 1.0;
    let e = vec2f(0.505, side * 0.072 * plump);
    let d = length(b - e) / R;
    let cov = 0.5 * (1.0 - siltTanh((d - 1.0) / max(fl / R, 0.08)));
    podOcc(&o, cov);
    o.rgb += exp(-sqr2(d - 1.0) / (2.0 * 0.08 * 0.08)) * 0.35 * rimc;
    // (the glint's place, the screen's upper left of the eye, in its body's frame)
    let gs = vec2f(-0.35, -0.38) * R;
    let g = e + vec2f(dot(gs, f), -gs.x * f.y + gs.y * f.x);
    o.rgb += vec3f(1.0) * siltSplat(dot(b - g, b - g), 0.17 * R, 2.0, fl);
  }
  // ---- its lights (draft17): spots along its sides, its tail's cores and its antennae's bases; flaring when startled,
  // its own colours dimmed a little beside the flash
  o.rgb *= 1.0 - 0.15 * flare;
  let kf = (max(q.e.z, 1.0) + 0.9 * flare) * (0.5 + flash);
  let ls = 0.6 + 0.8 * flash;
  var l = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let u0 = podSeg(i) + 0.02;
    let vv = (podHalfw(u0) - 0.014) * plump;
    let d0 = b - vec2f(u0, vv);
    let d1 = b - vec2f(u0, -vv);
    let mt = 0.5 * (podJ(k, i, f) + podJ(k, i + 1u, f));
    let d2 = b - mt;
    for (var j = 0u; j < 3u; j++) {
      let dd = select(select(d2, d1, j == 1u), d0, j == 0u);
      let r2 = dot(dd, dd);
      l += siltSplat(r2, 0.010 * ls, 1.6, fl) + siltSplat(r2, 0.030 * ls, 0.10, fl);
    }
  }
  for (var s = 0u; s < 2u; s++) {
    let dd = b - vec2f(0.535, (f32(s) * 2.0 - 1.0) * 0.055);
    let r2 = dot(dd, dd);
    l += siltSplat(r2, 0.010 * ls, 1.6, fl) + siltSplat(r2, 0.030 * ls, 0.10, fl);
  }
  o.rgb += lc * l * kf;
  return o;
}
@fragment fn fsPod(i: PodVO) -> PodOut {
  if (i.cl == 2u) {
    // a hand's drop of water: a soft disc in the pool's water colour, lit faintly from the upper left, with a gentle
    // rim; over what lies under the hand
    let r = length(i.v);
    let px = 1.0 / max(pd.pad.z * view.ppu, 1e-3);
    let soft = max(0.03, 1.5 * px);
    let inside = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, r);
    let rim = exp(-sqr2(r - 0.97) / (2.0 * sqr2(max(0.025, px))));
    let lit = clamp(0.5 - 0.35 * dot(i.v, normalize(vec2f(1.0, 1.0))), 0.0, 1.0);
    let rgb = (DROP_WATER * (0.6 + 0.8 * lit) * inside + DROP_RIM * rim * (0.6 + 0.8 * lit)) * view.pointGain;
    let c = vec4f(rgb, DROP_COVER * inside);
    return PodOut(c, c);
  }
  if (i.cl == 1u) {
    // a cloud of light a startle left (draft17): dots of its light trailing behind where it fled, fading as it ages
    let c = pd.clouds[i.k];
    let seed = bitcast<u32>(c.b.y);
    let len = c.a.z;
    let fl = SILT_STROKE / (view.ppu * len);
    let spread = 1.0 + 0.15 * c.a.w;
    let d = i.v + c.c.xy * CLOUD_U;
    let cb = vec2f(dot(d, c.c.xy), -d.x * c.c.y + d.y * c.c.x) / spread;
    var l = 0.0;
    let n = u32(c.b.x);
    for (var j = 0u; j < n; j++) {
      let cu = -0.40 - abs(siltN(seed, 3u * j)) * 0.22;
      let cv = siltN(seed, 3u * j + 1u) * (0.05 + 0.22 * (-cu - 0.35));
      let dr = vec2f(cu, cv) - cb;
      let r2 = dot(dr, dr);
      if (r2 > 0.0016) { continue; }
      l += siltSplat(r2, mix(0.004, 0.012, siltR(seed, 3u * j + 2u)), mix(0.2, 0.7, siltR(seed, 3u * j + 50021u)), fl);
    }
    let rgb = c.col.rgb * l * c.b.z * c.b.z * view.pointGain * POD_GAIN;
    return PodOut(vec4f(rgb, 0.0), vec4f(rgb, 0.0));
  }
  let q = pd.pods[i.k];
  let L = q.a.z * view.ppu;
  let r = 0.5 * L;
  let bright = q.b.y * view.pointGain * POD_GAIN;
  // rule 1: below 2.8 px a radius a soft point in its colours (Tidemote's sprite, radius half its length)
  let uv = i.v / 0.5;
  let t = max(0.0, 1.0 - dot(uv, uv) / 0.7225);
  let far = t * t / 0.7225;
  // (its lights' share brighter in the dark, its calm glow: copepods gathered under a hand show as clusters of light)
  let pt = mix(q.inner.rgb, q.shell.rgb, 0.4) * 0.6 + q.light.rgb * (0.25 * max(q.e.z, 1.0));
  let lod = smoothstep(2.8, 6.0, r);
  if (lod <= 0.0) { let c = vec4f(pt * far * bright, far * 0.4); return PodOut(c, c); }
  let px = 1.0 / L;
  let fl = SILT_STROKE * px;
  let w = max(0.0055, fl);
  let b = podBody(i.v, q.c.xy);
  // the middle tier its outline, its interior and eyes, without its fine detail; the full tier all of it
  let full = smoothstep(6.0, 9.0, r);
  var o = PodL(vec3f(0.0), 0.0);
  if (full > 0.0) { o = podDraw(i.k, b, vec2f(w, 0.0), fl, px, true); }
  if (full < 1.0) {
    let m = podDraw(i.k, b, vec2f(w, 0.0), fl, px, false);
    o = PodL(mix(m.rgb, o.rgb, full), mix(m.cov, o.cov, full));
  }
  let c = vec4f(mix(pt * far, o.rgb, lod) * bright, mix(far * 0.4, o.cov, lod));
  return PodOut(c, c);
}
// its light against the scene's (the reference's light units into the pool's)
const POD_GAIN = 1.0;
// a hand's drop of water: its water's colour (the pool's, faintly lit), its rim's, and how much of what lies under it
// it hides
const DROP_WATER = vec3f(0.010, 0.015, 0.022);
const DROP_RIM = vec3f(0.045, 0.065, 0.080);
const DROP_COVER = 0.85;
`;
