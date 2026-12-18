// SILT: the catalogue's founder colours (SILT's docs/ORGANISMS.md, section 4, Founder colours) and the palette that
// colour drift stays near (section 3). Colours are given in Oklab (lightness, chroma, and the hue of a palette colour);
// a genome stores hue, saturation and lightness (HSL of sRGB, roleColor), so each founder's Oklab colour is converted
// once, here. Pure: no imports, so the shaders can take the palette's hues as constants.

const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linearToSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

/** Linear sRGB [r, g, b] to Oklab [L, a, b] (Björn Ottosson's matrices). */
export function linearToOklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** Oklab [L, a, b] to linear sRGB (possibly outside 0..1). */
export function oklabToLinear([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const hexLinear = (hex) => [1, 3, 5].map((i) => srgbToLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
/** The Oklab hue (radians) of a #rrggbb colour. */
export const oklabHue = (hex) => { const [, a, b] = linearToOklab(hexLinear(hex)); return Math.atan2(b, a); };

/**
 * The sRGB colour (0..1) of Oklab lightness L, chroma C and hue h (radians), with its chroma lowered as far as needed
 * to lie inside sRGB (the catalogue's values are targets; the colour kept is reported as `chroma`).
 */
export function oklchToSrgb(L, C, h) {
  let lo = 0, hi = C;
  const at = (c) => oklabToLinear([L, c * Math.cos(h), c * Math.sin(h)]);
  const inside = (v) => v.every((x) => x >= -1e-4 && x <= 1 + 1e-4);
  if (inside(at(C))) lo = C;
  else for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (inside(at(mid))) lo = mid; else hi = mid; }
  return { rgb: at(lo).map((x) => linearToSrgb(Math.min(1, Math.max(0, x)))), chroma: lo };
}

/** sRGB (0..1) to HSL [h 0..1, s, l]. */
export function rgbToHsl([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (d < 1e-9) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

// The founders' colours, in the catalogue's section 4 order (the organism index): palette colour, Oklab L and C, and
// an extra turn of hue in degrees (the glass burr's is the spoked star's teal turned 25°)
export const FOUNDER_COLOURS = [
  { hex: '#7bc491', L: 0.82, C: 0.17 }, // colonial sphere: membrane green
  { hex: '#9b7fd1', L: 0.76, C: 0.13 }, // twin jelly cell: violet
  { hex: '#d16f8e', L: 0.68, C: 0.16 }, // lens: rose
  { hex: '#4fb3a9', L: 0.78, C: 0.13 }, // spoked star: teal
  { hex: '#4fb3a9', L: 0.72, C: 0.13, turn: 25 }, // glass burr: blue-teal
  { hex: '#d16f8e', L: 0.70, C: 0.15 }, // ciliated sphere: rose, as a trace
  { hex: '#eadfc4', L: 0.86, C: 0.07 }, // filament: cream
  { hex: '#e08a4f', L: 0.70, C: 0.15 }, // copepod: orange
].map((f) => {
  const h = oklabHue(f.hex) + ((f.turn || 0) * Math.PI) / 180;
  const { rgb, chroma } = oklchToSrgb(f.L, f.C, h);
  const [hue, sat, lum] = rgbToHsl(rgb);
  return { ...f, oklabHue: h, chroma, rgb, hue, sat, lum };
});

/** The palette's hues (HSL, 0..1), the ones colour drift stays near. */
export const PALETTE_HUES = [...new Set(FOUNDER_COLOURS.map((f) => Math.round(f.hue * 1e4) / 1e4))];
/**
 * How far a hue may drift from the nearest palette hue: 30° either way. The catalogue asks that a lineage drift up to
 * about 60° from its own founder; a genome has no word free to remember its founder's hue (Genome's tail.w, described
 * as spare, holds the jelly gene), and 60° about the nearest of seven palette hues covers nearly the whole wheel, so
 * the limit is taken about the palette, at 30°, which leaves gaps between its regions (SILT's PROCESS_NOTES.md).
 */
export const PALETTE_DRIFT = 30 / 360;
/** The largest change of hue one mutation makes (so a lineage walks between palette regions, never jumps). */
export const HUE_STEP = 10 / 360;
/**
 * A mutation's hue: the parent's, moved by step (clamped to HUE_STEP), kept within PALETTE_DRIFT of the palette hue
 * nearest the parent's, so a lineage stays in its palette region (it moves to a neighbouring one only where two lie
 * closer than PALETTE_DRIFT and it walks across where they overlap).
 */
export const mutateHue = (h, step) => nearPalette((h + Math.max(-HUE_STEP, Math.min(HUE_STEP, step)) + 1) % 1, nearestPalette(h));

/** The palette hue nearest h (0..1). */
export function nearestPalette(h) {
  let best = 0, bd = 2;
  for (const p of PALETTE_HUES) {
    const d = ((h - p + 1.5) % 1) - 0.5;
    if (Math.abs(d) < Math.abs(bd)) { bd = d; best = p; }
  }
  return best;
}
/** h (0..1) kept within PALETTE_DRIFT of the palette hue `anchor`. */
export function nearPalette(h, anchor = nearestPalette(h)) {
  const d = ((h - anchor + 1.5) % 1) - 0.5;
  return (anchor + Math.max(-PALETTE_DRIFT, Math.min(PALETTE_DRIFT, d)) + 1) % 1;
}
/** A spark's hue from a uniform draw u: a palette hue, spread up to half the drift either way. */
export function sparkHue(u) {
  const n = PALETTE_HUES.length, k = Math.min(n - 1, Math.floor(u * n)), f = u * n - k;
  return (PALETTE_HUES[k] + (f - 0.5) * PALETTE_DRIFT + 1) % 1;
}

/** The same two, in WGSL (mutateInto and randomInto in shaders.js). */
export const PALETTE_WGSL = /* wgsl */ `// i18n-ignore (WGSL)
const SILT_HUES = array<f32, ${PALETTE_HUES.length}>(${PALETTE_HUES.map((h) => h.toFixed(4)).join(', ')});
const SILT_DRIFT = ${PALETTE_DRIFT.toFixed(6)};
const SILT_HUE_STEP = ${HUE_STEP.toFixed(6)};
fn nearestPalette(h: f32) -> f32 {
  var best = 0.0;
  var bd = 2.0;
  for (var k = 0u; k < ${PALETTE_HUES.length}u; k++) {
    let d = fract(h - SILT_HUES[k] + 1.5) - 0.5;
    if (abs(d) < abs(bd)) { bd = d; best = SILT_HUES[k]; }
  }
  return best;
}
// a mutant's hue: the parent's h moved by step, as mutateHue in src/silt/palette.js
fn mutateHue(h: f32, step: f32) -> f32 {
  let anchor = nearestPalette(h);
  let d = fract(h + clamp(step, -SILT_HUE_STEP, SILT_HUE_STEP) - anchor + 1.5) - 0.5;
  return fract(anchor + clamp(d, -SILT_DRIFT, SILT_DRIFT) + 1.0);
}
fn sparkHue(u: f32) -> f32 {
  let n = f32(${PALETTE_HUES.length});
  let k = min(n - 1.0, floor(u * n));
  return fract(SILT_HUES[u32(k)] + (u * n - k - 0.5) * SILT_DRIFT + 1.0);
}
`;
