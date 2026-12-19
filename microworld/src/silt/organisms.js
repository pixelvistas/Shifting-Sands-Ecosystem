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
import { POD_PTS, P_SPINE, P_ANT, P_FORK, P_EYE, P_RING, P_SPOT, P_DROP, P_STAR, SPINE, ANT_S, RINGS, SPOTS, DROPS } from './podbody.js';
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

// ---- the copepod, after its reference (docs/lookdev/organisms/copepod_reference.png), in its own pass over the
// scene's cells, drawn from its soft body's nodes (src/silt/podbody.js): one instance a copepod (its centre and length
// in world units, how far its drawing reaches; its brightness, gut and growth; its eyes' size; its functional genes,
// as drawn; its four colours), and its points in a storage buffer (POD_PTS a copepod, in lengths from its centre,
// world axes); and one instance a cloud of light a startle left (drawn first, behind the copepods).
// Its prosome is a long ellipse through the spine's front nodes (each a disc of its half-width, joined by round cones
// and blended smoothly), its outline scalloped at each segment, laid over what lies behind it (the pass's over blend,
// engine.js): its interior glows in its inner colour, saturated by its store gene, deeper along its gut, with its oil
// drops (store) lighter in it and its pigment star behind its eyes. Its tail is a column of rings, dark inside with a
// glowing core in its light colour. Its outline, segment lines, ring outlines, antennae (with their spines, by its
// sense gene, and feathered tips) and the fans of its fork (their width and bristles by its thrust gene) are lines of
// light in its shell colour; its spots (by its flash gene), its antennae's roots and its tail's cores are light in its
// light colour. Its eyes are dark, ringed in its shell colour, with a glint. All of it blooms with the rest of the
// scene. Lines narrower than the pool's thinnest stroke are drawn at it with their light kept (podLn).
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
// a: its centre x, y, its length, how far its drawing reaches (lengths); b: its seed (bits), brightness, gut, growth;
// c: its eyes' radius (lengths), its sense, flash and thrust genes; d: its store gene, its oil drops, its antennae's
// spines, 0; then its colours: shell, inner, pigment, light (linear)
struct PodOne { a: vec4f, b: vec4f, c: vec4f, d: vec4f, shell: vec4f, inner: vec4f, pig: vec4f, light: vec4f };
// a cloud: a: its centre x, y, its spread (world units), its age (s); b: its dots, its seed (bits), its fading (1 to 0),
// a dot's radius (world units); col: its light
struct CloudOne { a: vec4f, b: vec4f, col: vec4f };
// how many copepods and clouds; its eyes' colour; the copepods; the clouds
struct PodDraw { n: vec4u, eye: vec4f, pods: array<PodOne, ${POD_MAX}>, clouds: array<CloudOne, ${POD_MAX}> };
@group(0) @binding(0) var<uniform> view: PodView;
@group(0) @binding(1) var<uniform> pd: PodDraw;
// its points (podDrawPoints): the spine (a node, then its half-width), antennae, legs, fork, eyes, rings, spots, drops,
// star
@group(0) @binding(2) var<storage, read> pp: array<vec2f>;
const POD_PTS = ${POD_PTS}u;
const P_SPINE = ${P_SPINE}u;
const P_ANT = ${P_ANT}u;
const P_FORK = ${P_FORK}u;
const P_EYE = ${P_EYE}u;
const P_RING = ${P_RING}u;
const P_SPOT = ${P_SPOT}u;
const P_DROP = ${P_DROP}u;
const P_STAR = ${P_STAR}u;
const SPINE = ${SPINE}u;
const ANT_S = ${ANT_S}u;
const RINGS = ${RINGS}u;
const SPOTS = ${SPOTS}u;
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
  let corner = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  var centre: vec2f;
  var halfW: f32;
  var vs: f32;
  if (ii < nc) {
    // a cloud (in world units from its centre)
    let c = pd.clouds[ii];
    o.k = ii; o.cl = 1u;
    centre = c.a.xy;
    halfW = c.a.z * 1.6 + 4.0 * c.b.w;
    vs = halfW;
  } else {
    let k = ii - nc;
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
  // (a copepod's in lengths from its centre, a cloud's in world units, the world's axes)
  o.v = corner * vs;
  return o;
}
fn atan2z(y: f32, x: f32) -> f32 { return select(atan2(y, x), 0.0, x == 0.0 && y == 0.0); }
fn podP(k: u32, i: u32) -> vec2f { return pp[k * POD_PTS + i]; }
// a round cone from a (radius ra) to b (radius rb): the distance from its outline (Quilez's)
fn podCone(p: vec2f, a: vec2f, b: vec2f, ra: f32, rb: f32) -> f32 {
  let ba = b - a;
  let l2 = dot(ba, ba);
  let rr = ra - rb;
  let a2 = l2 - rr * rr;
  if (a2 <= 1e-9) { return min(length(p - a) - ra, length(p - b) - rb); }
  let il2 = 1.0 / l2;
  let pa = p - a;
  let y = dot(pa, ba);
  let z = y - l2;
  let xv = pa * l2 - ba * y;
  let x2 = dot(xv, xv);
  let y2 = y * y * l2;
  let z2 = z * z * l2;
  let k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) { return sqrt(x2 + z2) * il2 - rb; }
  if (sign(y) * a2 * y2 < k) { return sqrt(x2 + y2) * il2 - ra; }
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - ra;
}
fn podSmin(a: f32, b: f32, k: f32) -> f32 { let h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
// a line of light: its profile at distance d, sigma w, never narrower than the floor fl, its light kept when widened
fn podLn(d: f32, w: f32, fl: f32) -> f32 { let s = max(w, fl); return (w / s) * exp(-d * d / (2.0 * s * s)); }
// the prosome at p: the distance from its (scalloped) outline; how far across it (0 its axis, 1 its edge); its gut's
// share there; and its segment lines
struct PodB { sd: f32, across: f32, gut: f32, seg: f32 };
fn podProsome(k: u32, p: vec2f, w: f32, fl: f32) -> PodB {
  var o = PodB(1e3, 1.0, 0.0, 0.0);
  var best = 1e3;
  for (var i = 0u; i < 4u; i++) {
    let a = podP(k, P_SPINE + 2u * i);
    let b = podP(k, P_SPINE + 2u * i + 2u);
    let ra = podP(k, P_SPINE + 2u * i + 1u).x;
    let rb = podP(k, P_SPINE + 2u * i + 3u).x;
    let d = podCone(p, a, b, ra, rb);
    o.sd = podSmin(o.sd, d, 0.02);
    let ba = b - a;
    let t = clamp(dot(p - a, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0);
    let off = p - (a + ba * t);
    let ad = length(off);
    if (d < best) { best = d; o.across = clamp(ad / max(mix(ra, rb, t), 1e-4), 0.0, 1.0); }
    // the gut: a deeper streak along its axis, to one side
    o.gut = max(o.gut, exp(-sqr2(ad - 0.02) / (2.0 * 0.04 * 0.04)));
  }
  // the scallops: a notch in its outline at each segment's boundary, and a faint line across it there
  for (var i = 1u; i < 5u; i++) {
    let b = podP(k, P_SPINE + 2u * i);
    let dir = normalize(podP(k, P_SPINE + 2u * i - 2u) - b + vec2f(1e-9));
    let al = dot(p - b, dir) - 0.035;
    o.sd += 0.009 * exp(-al * al / (2.0 * 0.012 * 0.012)) * smoothstep(0.55, 0.95, o.across);
    o.seg += podLn(al, w, fl) * smoothstep(0.98, 0.6, o.across);
  }
  return o;
}
// the tail's rings at p: the distance from the nearest ring's outline, and from its centre
fn podRings(k: u32, p: vec2f) -> vec2f {
  let R = podP(k, P_RING + RINGS).x;
  var o = vec2f(1e3, 1e3);
  for (var i = 0u; i < RINGS; i++) {
    let r = R * (1.0 - 0.08 * f32(i) / f32(RINGS - 1u));
    let d = length(p - podP(k, P_RING + i));
    if (d - r < o.x) { o = vec2f(d - r, d / r); }
  }
  return o;
}
// a smooth tapered curve through n points from index i0: its nearest distance and how far along it (0..1), and the
// segment it is nearest
fn podNear(k: u32, p: vec2f, i0: u32, n: u32) -> vec3f {
  var best = vec3f(1e9, 0.0, 0.0);
  for (var s = 0u; s + 1u < n; s++) {
    let sg = siltSeg(p, podP(k, i0 + s), podP(k, i0 + s + 1u));
    if (sg.x < best.x) { best = vec3f(sg.x, (f32(s) + sg.y) / f32(n - 1u), f32(s)); }
  }
  return best;
}
// a fan of nb bristles from a, along dir, spread over +-half (radians), each ln long: its light at p
fn podFan(p: vec2f, a: vec2f, dir: f32, half: f32, ln: f32, nb: u32, w: f32, fl: f32) -> f32 {
  var l = 0.0;
  for (var b = 0u; b < nb; b++) {
    let f = f32(b) / f32(nb - 1u) * 2.0 - 1.0;
    let an = dir + f * half;
    let sg = siltSeg(p, a, a + ln * (1.0 - 0.15 * abs(f)) * vec2f(cos(an), sin(an)));
    l += podLn(sg.x, w * (1.0 - 0.5 * sg.y), fl) * (1.0 - 0.4 * sg.y);
  }
  return l;
}
// What it is at v (lengths from its centre): its solid body's colour (premultiplied) and coverage, and its light (added)
struct PodL { body: vec3f, cov: f32, light: vec3f };
fn podDraw(k: u32, v: vec2f, fl: f32, px: f32) -> PodL {
  let q = pd.pods[k];
  let seed = bitcast<u32>(q.b.x);
  let sense = q.c.y;
  let flash = q.c.z;
  let thrust = q.c.w;
  let store = q.d.x;
  let shell = q.shell.rgb;
  let lightC = q.light.rgb;
  // its interior: its inner colour, saturated by its store gene
  let lumI = dot(q.inner.rgb, SILT_LUMA);
  let inner = max(mix(vec3f(lumI), q.inner.rgb, 0.7 + store), vec3f(0.0));
  let aa = max(px, 0.5 * fl);
  let w = max(0.0035, fl);
  var o = PodL(vec3f(0.0), 0.0, vec3f(0.0));
  // its prosome
  let pr = podProsome(k, v, w, fl);
  let covP = 0.5 * (1.0 - siltTanh(pr.sd / aa));
  // (its interior: brighter in the middle, deeper at its edges and along its gut)
  var fill = inner * (0.55 + 0.45 * (1.0 - pr.across * pr.across)) * (1.0 - 0.25 * pr.gut * q.b.z);
  // its interior mottled (soft blotches, deeper and lighter, about its drops' places), and its oil drops lighter in it
  let nd = u32(q.d.y);
  var mot = 0.0;
  for (var i = 0u; i < ${DROPS}u; i++) {
    let dd = length(v - podP(k, P_DROP + i));
    mot += (siltR(seed, 70u + i) - 0.5) * exp(-dd * dd / (2.0 * 0.055 * 0.055));
    if (i < nd) {
      let rd = 0.026 + 0.012 * siltR(seed, 40u + i);
      fill = mix(fill, mix(inner, vec3f(1.0, 0.92, 0.55), 0.3) * 1.2, (1.0 - smoothstep(rd * 0.2, rd, dd)) * 0.75);
    }
  }
  fill *= clamp(1.0 + 0.7 * mot, 0.6, 1.4);
  // its pigment star, behind its eyes: rays from a soft core
  {
    let sv = v - podP(k, P_STAR);
    let rp = length(sv) / 0.07;
    let th = atan2z(sv.y, sv.x) + TAU * siltR(seed, 3u);
    let ray = pow(0.5 + 0.5 * cos(8.0 * th), 6.0);
    let star = (exp(-rp * rp * 4.0) + 0.8 * ray * (1.0 - smoothstep(0.25, 1.0, rp))) * step(rp, 1.0);
    fill = mix(fill, q.pig.rgb * 1.05, clamp(star, 0.0, 1.0) * 0.85);
  }
  // its tail's rings, under the prosome: dark inside, a glowing core in its light colour
  let rg = podRings(k, v);
  let covR = 0.5 * (1.0 - siltTanh(rg.x / aa));
  let ringFill = inner * 0.06 + shell * 0.05;
  o.cov = max(covP, covR);
  o.body = mix(ringFill * covR, fill * covP, covP);
  // ... and their outlines, and their cores (by its flash gene)
  o.light += shell * podLn(rg.x, w * 0.8, fl) * 0.9 * (1.0 - covP);
  o.light += lightC * exp(-rg.y * rg.y / (2.0 * 0.22 * 0.22)) * (0.4 + 0.8 * flash) * (1.0 - covP);
  // the prosome's outline (a bright line, and a fainter one just inside it) and its segment lines
  o.light += shell * (podLn(pr.sd, w, fl) * 1.0 + podLn(pr.sd + 0.014, w * 0.7, fl) * 0.3 + pr.seg * 0.1 * covP);
  // its spots (flash): a pair at each segment, on its outline
  let sr = 0.009 + 0.014 * flash;
  for (var i = 0u; i < SPOTS; i++) {
    let d2 = dot(v - podP(k, P_SPOT + i), v - podP(k, P_SPOT + i));
    o.light += lightC * siltSplat(d2, sr, 0.45 + 1.0 * flash, fl);
  }
  // its eyes: dark, ringed in its shell colour, with a glint
  let er = q.c.x;
  for (var s = 0u; s < 2u; s++) {
    let c = podP(k, P_EYE + s);
    let de = length(v - c);
    let disc = 1.0 - smoothstep(er - aa, er + aa, de);
    o.body = mix(o.body, pd.eye.rgb, disc);
    o.cov = max(o.cov, disc);
    o.light += shell * podLn(de - er, w * 0.7, fl) * 0.8;
    o.light += vec3f(1.0) * siltSplat(dot(v - c - vec2f(-0.3, -0.35) * er, v - c - vec2f(-0.3, -0.35) * er), er * 0.18, 0.7, fl);
  }
  // the head's forward direction
  let fwd = normalize(podP(k, P_SPINE) - podP(k, P_SPINE + 2u) + vec2f(1e-9));
  // its antennae: thin tapered lines, spines along their front (sense), feathered tips, glowing roots
  let ns = u32(q.d.z);
  for (var s = 0u; s < 2u; s++) {
    let i0 = P_ANT + s * ANT_S;
    let nr = podNear(k, v, i0, ANT_S);
    o.light += shell * podLn(nr.x, mix(0.004, 0.0025, nr.y), fl) * 1.0;
    let root = podP(k, i0);
    o.light += lightC * siltSplat(dot(v - root, v - root), 0.012, 0.35 + 0.9 * flash, fl);
    let tip = podP(k, i0 + ANT_S - 1u);
    let td = tip - podP(k, i0 + ANT_S - 2u);
    o.light += shell * podFan(v, tip, atan2z(td.y, td.x), 0.55, 0.06, 5u, 0.0022, fl) * 0.9;
    if (nr.x < 0.08) {
      for (var j = 0u; j < ns; j++) {
        let f = (0.1 + 0.82 * (f32(j) + 0.5) / f32(ns)) * f32(ANT_S - 1u);
        let ia = min(u32(f), ANT_S - 2u);
        let a = podP(k, i0 + ia);
        let b = podP(k, i0 + ia + 1u);
        let at = mix(a, b, f - f32(ia));
        let tg = normalize(b - a + vec2f(1e-9));
        var nn = vec2f(-tg.y, tg.x);
        if (dot(nn, fwd) < 0.0) { nn = -nn; }
        let sl = 0.042 * (1.0 - 0.35 * f / f32(ANT_S - 1u));
        let sg = siltSeg(v, at, at + sl * normalize(nn * 0.8 - tg * 0.6));
        o.light += shell * podLn(sg.x, 0.0022 * (1.0 - 0.5 * sg.y), fl) * 0.9;
      }
    }
  }
  // its fork: a short stub a side, and a fan of bristles (thrust: its width and the bristles' length)
  let fs = 0.7 + 0.7 * thrust;
  let tailEnd = podP(k, P_SPINE + 2u * (SPINE - 1u));
  for (var s = 0u; s < 2u; s++) {
    let tip = podP(k, P_FORK + 3u * s + 1u);
    let end = podP(k, P_FORK + 3u * s + 2u);
    o.light += shell * podLn(siltSeg(v, tailEnd, tip).x, 0.004, fl) * 1.0;
    let d = end - tip;
    o.light += shell * podFan(v, tip, atan2z(d.y, d.x), 0.35 * fs, length(d), 5u, 0.003, fl) * 1.1;
  }
  return o;
}
@fragment fn fsPod(i: PodVO) -> PodOut {
  if (i.cl == 1u) {
    // a cloud of light a startle left: dots of its light, spread from its centre, a dense core and a few strays,
    // fading as it ages
    let c = pd.clouds[i.k];
    let seed = bitcast<u32>(c.b.y);
    let fl = SILT_STROKE / view.ppu;
    let R = c.a.z * (0.6 + 0.4 * (1.0 - exp(-c.a.w / 0.35))) * (1.0 + 0.12 * c.a.w);
    var l = 0.0;
    let n = u32(c.b.x);
    for (var j = 0u; j < n; j++) {
      let th = TAU * siltR(seed, j);
      let u = siltR(seed, j + 997u);
      let at = vec2f(cos(th), sin(th)) * R * pow(u, 1.2) * (1.0 + 0.9 * step(0.93, siltR(seed, j + 3001u)));
      let dr = c.b.w * (0.45 + 0.9 * siltR(seed, j + 5003u));
      l += siltSplat(dot(i.v - at, i.v - at), dr, 0.55 + 0.6 * siltR(seed, j + 7001u), fl);
    }
    let rgb = c.col.rgb * l * c.b.z * c.b.z * view.pointGain;
    return PodOut(vec4f(rgb, 0.0), vec4f(rgb, 0.0));
  }
  let q = pd.pods[i.k];
  let L = q.a.z * view.ppu;
  let r = 0.5 * L;
  let bright = q.b.y * view.pointGain;
  let lumI = dot(q.inner.rgb, SILT_LUMA);
  let inner = max(mix(vec3f(lumI), q.inner.rgb, 0.7 + q.d.x), vec3f(0.0));
  let pig = mix(inner, q.shell.rgb, 0.35) * bright;
  // rule 1: below 2.8 px a radius a soft point in its colours (Tidemote's sprite, radius half its length)
  let uv = i.v / 0.5;
  let t = max(0.0, 1.0 - dot(uv, uv) / 0.7225);
  let far = t * t / 0.7225;
  let lod = smoothstep(2.8, 6.0, r);
  if (lod <= 0.0) { let c = vec4f(pig * far, far * 0.6); return PodOut(c, c); }
  let px = 1.0 / L;
  let fl = SILT_STROKE * px;
  // the middle tier: its body solid in its interior's colour, its outline a line of its shell's
  let full = smoothstep(6.0, 9.0, r);
  var rgb = vec3f(0.0);
  var cov = 0.0;
  if (full > 0.0) {
    let f = podDraw(i.k, i.v, fl, px);
    rgb = f.body * POD_FILL * bright + f.light * POD_LINE * bright;
    cov = f.cov;
  }
  if (full < 1.0) {
    let pr = podProsome(i.k, i.v, fl, fl);
    let rg = podRings(i.k, i.v);
    let sd = min(pr.sd, rg.x);
    let ringCov = 0.5 * (1.0 - siltTanh(sd / fl));
    let rgbRing = inner * POD_FILL * bright * ringCov + q.shell.rgb * podLn(sd, fl, fl) * POD_LINE * bright;
    rgb = select(rgbRing, mix(rgbRing, rgb, full), full > 0.0);
    cov = select(ringCov, mix(ringCov, cov, full), full > 0.0);
  }
  let c = vec4f(mix(pig * far, rgb, lod), mix(far * 0.6, cov, lod));
  return PodOut(c, c);
}
// its solid interior's brightness and its lines' light, against its colours and brightness
const POD_FILL = 0.42;
const POD_LINE = 1.0;
`;
