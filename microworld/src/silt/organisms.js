// SILT's organisms drawn at close range (docs/ORGANISMS.md, section 4; docs/lookdev/organisms/silt_organisms_draft6.png):
// the catalogue's own outlines and insides, in Tidemote's shape system. A catalogue organism keeps the plan slot of the
// shape gene catalogue.js gives it (lobose 0, filose 1, radiate 2, desmid 3, spindle 5, vacuolate 8, bead chain 10), and
// in SILT those slots hold the catalogue's outline instead of Tidemote's (bodySD, so the shape atlas, the outline's
// reach, the necks and the contacts all follow it), its area and outline length (bodyArea, bodyEdge, measured by
// tools/silt/organisms.mjs), and its insides (siltLook, which cellColor puts in place of Tidemote's membrane and
// insides from about 6 px a radius, rule 1's full detail). The other plans (4, 6, 7, 9, 11: a spark's) stay
// Tidemote's.
//
// Units are the cell's radius, in its own frame (q: x along its heading, the frame cellOutline warps a little as a
// cell flows). Every outline stays within SHAPE_R (1.25) of the middle, the shape atlas's reach. siltLook returns the
// cell's light as Tidemote's cellColor composes it: c in the species' colour, w in its pale cool white (cellWhite,
// rule 4), t a warm (+) or cool (-) tint, and x a colour of its own (times the cell's luminance); its mean over the
// outline is 1 (SILT_GAIN), so a cell's light holds as it resolves, as Tidemote's does. Lines and points narrower than
// a pixel are drawn a pixel wide, dimmed by the ratio of the widths or areas (rule 2).
//
// GLSL/WGSL here needs from its module: TAU, sqr, smin, sdSeg, atan2z, renderHash, polygonRadius, TO_LIGHT.

// The plans the catalogue's organisms hold, in catalogue.js's SHAPE names
export const SILT_PLAN = { colony: 0, star: 1, burr: 2, twin: 3, lens: 5, ciliate: 8, filament: 10 };

// Measured by tools/silt/organisms.mjs (area / pi in radii squared; the outline's length against a disc's of the same
// area, in 25ths; the light's mean over the outline before SILT_GAIN)
export const SILT_MEASURED = {
  0: { area: 0.9216, edge: 25, mean: 1.3508 },
  1: { area: 0.231, edge: 63, mean: 1.2586 },
  2: { area: 0.5408, edge: 47, mean: 0.8863 },
  3: { area: 0.8567, edge: 26, mean: 0.672 },
  5: { area: 0.2394, edge: 37, mean: 0.8816 },
  8: { area: 1.0, edge: 25, mean: 0.1395 },
  10: { area: 0.3879, edge: 52, mean: 0.4598 },
};

const f = (x) => (Number.isInteger(x) ? `${x}.0` : String(x));
const cases = (key) => Object.entries(SILT_MEASURED).map(([p, m]) => `    case ${p}u: { return ${key(m)}; }`).join('\n');

export const SILT_ORGANISMS_WGSL = /* wgsl */ `// i18n-ignore (WGSL)
// ---- SILT's organisms (src/silt/organisms.js)
fn siltPlan(plan: u32) -> bool { return plan == 0u || plan == 1u || plan == 2u || plan == 3u || plan == 5u || plan == 8u || plan == 10u; }
fn siltH(c: vec2i, k: u32) -> f32 { return renderHash((bitcast<u32>(c.x) * 1597334677u) ^ (bitcast<u32>(c.y) * 3812015801u) ^ k); }
// a line of width w (radii) at distance d, or a point of radius w: never narrower than a pixel (aa), its light kept
fn siltLine(d: f32, w: f32, aa: f32) -> f32 { let ww = max(w, aa); return (w / ww) * exp(-sqr(d / ww) * 2.0); }
fn siltDot(d: f32, w: f32, aa: f32) -> f32 { let ww = max(w, aa); return sqr(w / ww) * exp(-sqr(d / ww) * 2.0); }
// value noise, for the glass burr's mesh
fn siltNoise(v: vec2f, k: u32) -> f32 {
  let c = vec2i(floor(v));
  let t = fract(v);
  let u = t * t * (3.0 - 2.0 * t);
  let a = mix(siltH(c, k), siltH(c + vec2i(1, 0), k), u.x);
  let b = mix(siltH(c + vec2i(0, 1), k), siltH(c + vec2i(1, 1), k), u.x);
  return mix(a, b, u.y);
}

// -- outlines
// Colonial sphere: a thin circle (the hollow ball seen through)
fn siltColonySD(q: vec2f) -> f32 { return length(q) - 0.96; }
// Twin jelly cell: two cells joined at a waist inside one envelope (the hull); its faint halo lies within the outline
const SILT_HALO = 0.17;
fn siltTwinHull(q: vec2f) -> f32 {
  return smin(length(q - vec2f(0.36, 0.0)) - 0.56, length(q + vec2f(0.36, 0.0)) - 0.56, 0.16);
}
// Lens: a rigid pointed ellipse about 4.5 times as long as wide (two arcs), its tips a little blunt
const SILT_LENS_L = 1.12;
const SILT_LENS_W = 0.25;
fn siltLensSD(q: vec2f) -> f32 {
  let R = (SILT_LENS_L * SILT_LENS_L + SILT_LENS_W * SILT_LENS_W) / (2.0 * SILT_LENS_W);
  let p = vec2f(q.x, abs(q.y));
  let arc = length(p + vec2f(0.0, R - SILT_LENS_W)) - R;
  return max(arc, abs(q.x) - SILT_LENS_L * 0.96);
}
// Spoked star: 8 to 12 fine spokes from a bright centre, a bead midway and a brighter one at each tip, a faint web
// between the spokes at mid length. Returns the distances to the centre, the nearest spoke, its mid bead and tip bead,
// and the web.
struct SiltStar { core: f32, spoke: f32, mid: f32, tip: f32, web: f32 };
fn siltStar(q: vec2f, s: vec2f) -> SiltStar {
  let n = 8.0 + floor(s.x * 4.99);
  let sec = TAU / n;
  let turn = s.y * TAU;
  let a = atan2z(q.y, q.x);
  let k = round((a - turn) / sec);
  let ang = k * sec + turn;
  let dir = vec2f(cos(ang), sin(ang));
  let r = length(q);
  var o: SiltStar;
  o.core = r;
  o.spoke = sdSeg(q, dir * 0.12, dir * 0.98);
  o.mid = length(q - dir * 0.52);
  o.tip = length(q - dir * 1.03);
  o.web = abs(r - 0.52 * polygonRadius(a - turn, n, 0.0));
  return o;
}
fn siltStarSD(q: vec2f, s: vec2f) -> f32 {
  let o = siltStar(q, s);
  return min(min(min(o.core - 0.15, o.spoke - 0.024), min(o.mid - 0.05, o.tip - 0.08)), o.web - 0.008);
}
// Glass burr: a translucent shell of about nine lobes with short soft spines
fn siltBurrShell(q: vec2f, s: vec2f) -> f32 {
  let a = atan2z(q.y, q.x);
  return length(q) - (0.66 + 0.065 * cos(a * 9.0 + s.y * TAU));
}
fn siltBurrSpines(q: vec2f, s: vec2f) -> f32 {
  let a = atan2z(q.y, q.x);
  let sp = pow(max(0.0, cos(a * 13.5 + s.x * TAU)), 2.0);
  let spike = pow(sp, 14.0);
  return (length(q) - (0.70 + 0.36 * spike)) * 0.45;
}
fn siltBurrSD(q: vec2f, s: vec2f) -> f32 { return min(siltBurrShell(q, s), siltBurrSpines(q, s)); }
// Ciliated sphere: a round cell (membrane at 0.86) and the fringe of short hairs around it, out to 1.0
const SILT_CILIA_IN = 0.86;
fn siltCiliateSD(q: vec2f) -> f32 { return length(q) - 1.0; }
// Filament: one cell of the chain, a stretch of tube along its heading (away from its mother) with rounded ends
// that overlap its neighbours', so the chain is one long body with an unbroken double wall
fn siltFilamentHW(x: f32) -> f32 { return 0.30; }
fn siltFilamentSD(q: vec2f) -> f32 {
  return sdSeg(q, vec2f(-0.78, 0.0), vec2f(0.78, 0.0)) - siltFilamentHW(q.x);
}
// A catalogue organism's outline for its plan, or 1e9 for a plan that is not one (Tidemote's then)
fn siltSD(plan: u32, q: vec2f, s: vec2f) -> f32 {
  switch (plan) {
    case 0u: { return siltColonySD(q); }
    case 1u: { return siltStarSD(q, s); }
    case 2u: { return siltBurrSD(q, s); }
    case 3u: { return siltTwinHull(q) - SILT_HALO; }
    case 5u: { return siltLensSD(q); }
    case 8u: { return siltCiliateSD(q); }
    case 10u: { return siltFilamentSD(q); }
    default: { return 1e9; }
  }
}
fn siltArea(plan: u32) -> f32 {
  switch (plan) {
${cases((m) => f(m.area))}
    default: { return -1.0; }
  }
}
fn siltEdge(plan: u32) -> f32 {
  switch (plan) {
${cases((m) => f(Math.min(63, m.edge) * 64 + Math.min(63, m.edge)))}
    default: { return -1.0; }
  }
}
fn siltGain(plan: u32) -> f32 {
  switch (plan) {
${cases((m) => f(+(1 / m.mean).toFixed(4)))}
    default: { return 1.0; }
  }
}

// -- insides
struct SiltLook { c: f32, w: f32, t: f32, x: vec3f };

// The hollow ball's cells, a near-hexagonal lattice on the sphere: at the projected point p (radius units, the ball's
// radius R), the share of a point's light here, front and back hemisphere (the back a little dimmer). A point on the ball
// is laid out by its arc from the middle (azimuthal-equidistant), so the lattice crowds toward the rim, where the wall
// seen edge-on gives a double row.
fn siltLattice(p: vec2f, R: f32, aa: f32, k: u32) -> f32 {
  let rho = min(length(p) / R, 0.999);
  let dir = p / max(length(p), 1e-5);
  let th = asin(rho);
  let spacing = 0.085;
  let dotR = 0.016;
  var light = 0.0;
  for (var h = 0u; h < 2u; h++) {
    let arc = select(th, 3.14159265 - th, h == 1u);
    let u = dir * arc * R / spacing + select(vec2f(0.0), vec2f(0.37, 0.21), h == 1u);
    // a hex lattice as two offset rectangular ones
    let a = u - vec2f(round(u.x), round(u.y / 1.7320508) * 1.7320508);
    let b0 = u - vec2f(0.5, 0.8660254);
    let b = b0 - vec2f(round(b0.x), round(b0.y / 1.7320508) * 1.7320508);
    let d = min(length(a), length(b)) * spacing / R;
    // (a point seen at the rim is foreshortened across the ball: its spacing there is cos(th) of it)
    let squash = max(sqrt(1.0 - rho * rho), 0.25);
    light += siltDot(d * mix(1.0, squash, 0.5), dotR, aa / R) * select(1.0, 0.65, h == 1u);
  }
  return light;
}

fn siltColony(q: vec2f, aa: f32, rpx: f32, seed: f32) -> SiltLook {
  var o = SiltLook(0.16, 0.0, 0.0, vec3f(0.0));
  let r = length(q);
  let R = 0.96;
  let rho = r / R;
  // the ball's cells, resolving from about 14 px a radius (where their spacing nears 1.2 px); below it their light is
  // an even glow
  let resolve = smoothstep(14.0, 30.0, rpx);
  let pts = siltLattice(q, R, aa, 0u);
  o.c += mix(0.55, 1.6 * pts, resolve) * (0.55 + 0.45 * smoothstep(0.4, 1.0, rho));
  o.w += mix(0.20, 1.0 * pts, resolve) * (0.5 + 0.5 * smoothstep(0.5, 1.0, rho));
  // the thin circle of the wall, brighter at the rim
  let rim = siltLine(r - R + 0.02, 0.018, aa) + 0.25 * exp(-sqr((rho - 0.96) / 0.06));
  o.c += 0.9 * rim;
  o.w += 0.7 * rim;
  // 3 to 9 daughter colonies inside: bright pigmented discs with a faint dot pattern of their own, some soft, as if out of focus
  let nh = pcgHash(bitcast<u32>(seed * 16777216.0) ^ 0x5bd1e995u);
  let n = 3u + nh % 7u;
  for (var k = 0u; k < 9u; k++) {
    if (k >= n) { break; }
    let hk = renderHash(nh ^ (k * 2654435761u));
    let at = sqrt((f32(k) + 0.5) / f32(n)) * 0.56 * vec2f(cos(f32(k) * 2.39996 + seed * TAU), sin(f32(k) * 2.39996 + seed * TAU));
    let dr = 0.15 + 0.05 * hk;
    let soft = select(0.012, 0.06, hk < 0.3);
    let dd = length(q - at);
    let disc = 1.0 - smoothstep(dr - soft - aa, dr + soft + aa, dd);
    if (disc <= 0.0) { continue; }
    let own = siltLattice((q - at) / dr * 0.96, 0.96, aa / dr, k + 1u);
    let dots = mix(1.0, 0.8 + 0.5 * own, resolve * (1.0 - smoothstep(0.012, 0.06, soft)));
    o.c += disc * 2.6 * dots * (0.85 + 0.3 * hk);
    o.w += disc * 0.35;
  }
  return o;
}

fn siltTwin(q: vec2f, aa: f32, rpx: f32, seed: f32) -> SiltLook {
  var o = SiltLook(0.0, 0.0, 0.0, vec3f(0.0));
  let hull = siltTwinHull(q);
  let cells = hull + 0.08;
  // the faint halo beyond the hull, the jelly between the envelope and the cells, the cells' pigment
  o.c += select(0.0, 0.32 * exp(-max(hull, 0.0) / 0.07), hull > 0.0);
  o.c += select(0.0, 0.30, hull <= 0.0 && cells > 0.0);
  o.c += select(0.0, 0.85, cells <= 0.0);
  // the envelope's line, the cells' wall inside it, and the straight wall between the two cells
  let env = siltLine(hull, 0.016, aa);
  let wall = siltLine(cells, 0.011, aa);
  let mid = siltLine(q.x, 0.012, aa) * select(0.0, 1.0, cells < -0.02);
  o.c += 0.9 * env + 0.6 * wall + 0.5 * mid;
  o.w += 1.2 * env + 0.8 * wall + 0.9 * mid;
  // fine granules in the pigment, most of its colour, one in twelve warm gold and one in twelve cool blue (rule 7)
  if (cells < 0.0) {
    let resolve = smoothstep(12.0, 28.0, rpx);
    let g = q / 0.055;
    let c = vec2i(floor(g));
    let h = siltH(c, 77u);
    let at = (vec2f(c) + 0.25 + 0.5 * vec2f(siltH(c, 11u), siltH(c, 12u))) * 0.055;
    let grain = siltDot(length(q - at), 0.013, aa) * resolve * select(0.0, 1.0, h > 0.35);
    let kind = siltH(c, 13u);
    o.c += grain * 0.9;
    o.w += grain * 0.6;
    o.t += grain * select(select(0.0, -1.6, kind > 11.0 / 12.0), 1.6, kind < 1.0 / 12.0);
  }
  return o;
}

fn siltLens(q: vec2f, aa: f32, rpx: f32) -> SiltLook {
  var o = SiltLook(0.0, 0.0, 0.0, vec3f(0.0));
  let d = siltLensSD(q);
  // translucent pigment with fine cross-striations (resolving from about 20 px a radius)
  let stri = 0.82 + 0.18 * cos(q.x * TAU / 0.045);
  o.c += 0.7 * mix(1.0, stri, smoothstep(20.0, 48.0, rpx)) * select(0.0, 1.0, d < 0.0);
  // the very bright wall, its colour fringes warm outside and green inside
  let wall = siltLine(d + 0.022, 0.016, aa);
  o.c += 1.0 * wall;
  o.w += 1.6 * wall;
  o.t += 0.9 * siltLine(d + 0.004, 0.01, aa);
  o.x += vec3f(0.25, 1.0, 0.45) * 0.6 * siltLine(d + 0.05, 0.012, aa);
  // a bright line along the long axis, broken at the middle; a dark band across the middle with a bright point
  let along = siltLine(q.y, 0.009, aa) * smoothstep(0.06, 0.09, abs(q.x)) * (1.0 - smoothstep(0.85, 0.95, abs(q.x)));
  o.c += 0.5 * along;
  o.w += 1.3 * along;
  let band = 1.0 - 0.75 * (1.0 - smoothstep(0.035, 0.065, abs(q.x)));
  o.c *= band;
  o.w *= band;
  o.w += 2.2 * siltDot(length(q), 0.028, aa);
  return o;
}

fn siltStarLook(q: vec2f, s: vec2f, aa: f32) -> SiltLook {
  var o = SiltLook(0.0, 0.0, 0.0, vec3f(0.0));
  let st = siltStar(q, s);
  let spoke = siltLine(st.spoke, 0.02, aa);
  let mid = siltDot(st.mid, 0.045, aa);
  let tip = siltDot(st.tip, 0.07, aa);
  let web = siltLine(st.web, 0.006, aa) * smoothstep(0.2, 0.35, st.core);
  o.c += 1.0 * spoke + 1.4 * mid + 1.9 * tip + 0.45 * web;
  o.w += 0.5 * spoke + 0.8 * mid + 1.4 * tip + 0.15 * web;
  // the bright centre
  o.c += 1.6 * exp(-sqr(st.core / 0.16));
  o.w += 5.0 * exp(-sqr(st.core / 0.11));
  return o;
}

fn siltBurr(q: vec2f, s: vec2f, aa: f32, rpx: f32) -> SiltLook {
  var o = SiltLook(0.0, 0.0, 0.0, vec3f(0.0));
  let shell = siltBurrShell(q, s);
  let r = length(q);
  let a = atan2z(q.y, q.x);
  // the translucent shell, a glassy mesh shading it, brighter toward its lobed edge
  let mesh = mix(1.0, 0.55 + 0.9 * siltNoise(q * 7.0, 31u), smoothstep(12.0, 30.0, rpx));
  o.c += select(0.0, 0.62 * mesh, shell < 0.0) + 0.6 * siltLine(shell + 0.03, 0.05, aa);
  // the short soft spines
  o.c += select(0.0, 0.55, shell >= 0.0) * smoothstep(0.0, -0.05, siltBurrSpines(q, s));
  // a glowing white core with faint rays
  o.c += 1.2 * exp(-sqr(r / 0.22));
  o.w += 3.6 * exp(-sqr(r / 0.13));
  let rays = exp(-sqr(sin((a - s.y * TAU) * 4.0) * r / 0.012)) * exp(-r / 0.35) * smoothstep(0.08, 0.16, r);
  o.w += 0.9 * rays * smoothstep(10.0, 24.0, rpx);
  return o;
}

fn siltCiliate(q: vec2f, s: vec2f, aa: f32, rpx: f32, seed: f32) -> SiltLook {
  var o = SiltLook(0.0, 0.0, 0.0, vec3f(0.0));
  let r = length(q);
  let inside = select(0.0, 1.0, r < SILT_CILIA_IN);
  // clear and dark inside, a soft pale haze toward the light
  o.c += 0.03 * inside;
  o.w += (0.03 + 0.12 * exp(-sqr(length(q - TO_LIGHT * 0.35) / 0.45))) * inside;
  // a hairline membrane, brighter on the lit side
  let lit = 0.35 + 0.9 * max(0.0, dot(q / max(r, 1e-4), TO_LIGHT));
  let mem = siltLine(r - SILT_CILIA_IN + 0.012, 0.009, aa) * lit;
  o.c += 0.8 * mem;
  o.w += 1.1 * mem;
  let resolve = smoothstep(12.0, 30.0, rpx);
  // the fringe: short hairs from the membrane, mostly outward, each bent a little to one side and fading at its tip;
  // below about 12 px a radius they merge into a faint ring
  let a = atan2z(q.y, q.x);
  let nh = 72.0;
  let ai = floor(a / TAU * nh + 0.5);
  let hh = renderHash(bitcast<u32>(i32(ai) + 4096) ^ 0x9e37u);
  let along = (r - SILT_CILIA_IN) / (0.995 - SILT_CILIA_IN);
  let lean = (0.25 + 0.35 * hh) * along * along;
  let off = (a - (ai + lean * 1.2) * TAU / nh) * r;
  let hair = siltLine(off, 0.006, aa) * smoothstep(-0.02, 0.05, along) * (1.0 - smoothstep(0.6, 1.0, along)) * (0.6 + 0.4 * hh);
  let fringe = mix(0.3 * exp(-sqr((along - 0.3) / 0.35)) * select(0.0, 1.0, along > 0.0), hair, resolve) * lit;
  o.c += 0.9 * fringe;
  o.w += 0.6 * fringe;
  // an off-centre granular mass: specks whose brightness is drawn steeply, most faint and a few near white
  let mc = vec2f(0.24 + 0.1 * s.x, 0.04 - 0.1 * s.y);
  let mm = 1.0 - smoothstep(0.26, 0.33, length(q - mc));
  if (mm > 0.0) {
    let g = q / 0.032;
    let c = vec2i(floor(g));
    let at = (vec2f(c) + 0.2 + 0.6 * vec2f(siltH(c, 21u), siltH(c, 22u))) * 0.032;
    let b = pow(siltH(c, 23u), 5.0);
    let speck = siltDot(length(q - at), 0.011, aa) * mm;
    o.c += mix(0.5 * mm, speck * (0.4 + 2.4 * b), resolve);
    o.w += speck * 2.2 * b * resolve;
  }
  // two or three ring-shaped vacuoles
  let nv = select(2u, 3u, renderHash(bitcast<u32>(seed * 16777216.0) ^ 0x2545u) > 0.5);
  for (var k = 0u; k < 3u; k++) {
    if (k >= nv) { break; }
    let vc = vec2f(-0.40 + 0.17 * f32(k), 0.02 + select(0.0, 0.16, k == 2u));
    let ring = siltLine(length(q - vc) - 0.095, 0.014, aa);
    o.c += 0.9 * ring;
    o.w += 0.8 * ring;
  }
  // sparse dust
  let gd = q / 0.11;
  let cd = vec2i(floor(gd));
  if (siltH(cd, 41u) > 0.8) {
    let at = (vec2f(cd) + 0.2 + 0.6 * vec2f(siltH(cd, 42u), siltH(cd, 43u))) * 0.11;
    let dust = siltDot(length(q - at), 0.009, aa) * inside * resolve;
    o.c += 0.9 * dust;
    o.w += 0.5 * dust;
  }
  return o;
}

fn siltFilament(q: vec2f, aa: f32) -> SiltLook {
  var o = SiltLook(0.0, 0.0, 0.0, vec3f(0.0));
  let d = siltFilamentSD(q);
  // dim inside, with a faint line along it
  o.c += select(0.0, 0.28, d < 0.0);
  let line = siltLine(q.y, 0.008, aa) * select(0.0, 1.0, d < -0.04);
  o.c += 0.25 * line;
  o.w += 0.3 * line;
  // the bright double wall
  let w1 = siltLine(d + 0.014, 0.013, aa);
  let w2 = siltLine(d + 0.065, 0.010, aa) * smoothstep(0.08, 0.14, siltFilamentHW(q.x));
  // (the caps' walls fade where a neighbour's tube overlaps, so the chain shows no cross walls; a chain's ends keep a
  // dimmer cap)
  let cap = 1.0 - 0.65 * smoothstep(0.72, 0.95, abs(q.x));
  o.c += (0.9 * w1 + 0.6 * w2) * cap;
  o.w += (1.3 * w1 + 0.9 * w2) * cap;
  return o;
}

// A catalogue organism's light at q (its own frame), r px a radius (aa: a pixel in radii), as cellColor composes a
// cell's light: its mean over the outline 1 (siltGain)
fn siltLook(plan: u32, q: vec2f, s: vec2f, rpx: f32, aa: f32, seed: f32) -> SiltLook {
  var o: SiltLook;
  switch (plan) {
    case 0u: { o = siltColony(q, aa, rpx, seed); }
    case 1u: { o = siltStarLook(q, s, aa); }
    case 2u: { o = siltBurr(q, s, aa, rpx); }
    case 3u: { o = siltTwin(q, aa, rpx, seed); }
    case 5u: { o = siltLens(q, aa, rpx); }
    case 8u: { o = siltCiliate(q, s, aa, rpx, seed); }
    default: { o = siltFilament(q, aa); }
  }
  let k = siltGain(plan);
  return SiltLook(o.c * k, o.w * k, o.t * k, o.x * k);
}
`;
