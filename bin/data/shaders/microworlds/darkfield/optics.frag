// Darkfield optics: turns the HDR scene into the displayed image.
//
// Local structure, from four taps n_k at a distance r (1 to 2 px) about each
// pixel c (Y: luminance):
//   high-pass       s = c - mean_k n_k
//   point measure   q = clamp(min_k d_k / max_k d_k, 0, 1),  d_k = Y(c) - Y(n_k)
//                   (near 1 for an isolated bright point, whose four
//                   differences are alike; near 0 across an edge)
//   extent          X = smoothstep(0.3, 0.7, max_k min(Y(c + 3 e_k), Y(c + 6 e_k)) / Y(c))
//                   over the four axis directions e_k: near 1 where the bright
//                   region continues 6 px in some direction (both taps lit, so
//                   a gap between separate grains does not count), 0 for a
//                   feature only a few pixels across
//   inside edge     E = (1 - q) X max(Y(s), 0)
// Rims: max(s, 0), nearly white and slightly cool, weighted by 1 - q: light is
// added only where a pixel exceeds its surroundings, the bright side of an edge.
// Fringes (an achromatic objective's residual colour): yellow-green on the
// inside of an edge (E at the pixel) and purple just outside it (the largest
// E among the four taps, where the pixel itself is darker than its mean).
// Points and features a few pixels across get neither: q and X remove them,
// and their E is zero for the taps beside them, so fine glitter is not ringed.
// Then the glow (warm halation and a neutral veil), the exposure, SILT's AgX
// tone curve and the grade (black level and contrast).
//
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform sampler2D scene;
uniform sampler2D glow;
uniform vec2 origin;      // window pixel of the target's lower left corner
uniform vec2 size;        // target size in pixels (the scene's size)
uniform float tapPx;
const float ExtentPx = 6.0;
uniform float edgeFade;
uniform float rimGain;
uniform float fringeGain;
uniform float halation;
uniform float veil;
uniform float exposure;
uniform float contrast;
uniform float blackLevel;
out vec4 outputColor;

const vec3 RimTint = vec3(0.93, 0.97, 1.0);
const vec3 FringeInside = vec3(0.40, 0.55, 0.0);
const vec3 FringeOutside = vec3(0.45, 0.10, 0.85);
const vec3 HalationTint = vec3(1.0, 0.55, 0.30);
const vec3 VeilTint = vec3(0.92, 0.95, 1.0);

float luminance(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

vec3 sceneAt(vec2 px) { return texture(scene, px / size).rgb; }

// Inside-edge strength E and point measure q at a pixel centre px
vec2 edgeAndPoint(vec2 px, out vec3 highPass)
{
	vec3 c = sceneAt(px);
	vec3 n0 = sceneAt(px + vec2(tapPx, 0.0));
	vec3 n1 = sceneAt(px - vec2(tapPx, 0.0));
	vec3 n2 = sceneAt(px + vec2(0.0, tapPx));
	vec3 n3 = sceneAt(px - vec2(0.0, tapPx));
	highPass = c - 0.25 * (n0 + n1 + n2 + n3);
	float yc = luminance(c);
	vec4 d = yc - vec4(luminance(n0), luminance(n1), luminance(n2), luminance(n3));
	float dMax = max(max(d.x, d.y), max(d.z, d.w));
	float dMin = min(min(d.x, d.y), min(d.z, d.w));
	float q = dMax > 0.0 ? clamp(dMin / dMax, 0.0, 1.0) : 0.0;
	float far = 0.0;
	for (int k = 0; k < 4; k++) {
		vec2 e = k == 0 ? vec2(1.0, 0.0) : k == 1 ? vec2(-1.0, 0.0) : k == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
		far = max(far, min(luminance(sceneAt(px + 0.5 * ExtentPx * e)), luminance(sceneAt(px + ExtentPx * e))));
	}
	float extent = smoothstep(0.3, 0.7, far / max(yc, 1e-6));
	float e = (1.0 - q) * extent * max(luminance(highPass), 0.0);
	return vec2(e, q * extent + (1.0 - extent));
}

// SILT's tone curve: Troy Sobotka's AgX definition (config.ocio, commit
// a66ad4b): inset matrix, log2 allocation over [-12.47393, +4.026069] stops,
// then the AgX_Default_Contrast curve, here as SILT's own degree-7 fit
// (tools/agx_fit.py; max error 0.0028 of display range). Output is
// display-encoded for a 2.2-exponent display.
vec3 toneCurve(vec3 hdr)
{
	vec3 v = max(hdr, vec3(0.0));
	vec3 inset = vec3(dot(v, vec3(0.842479062253094, 0.0784335999999992, 0.0792237451477643)),
	                  dot(v, vec3(0.0423282422610123, 0.878468636469772, 0.0791661274605434)),
	                  dot(v, vec3(0.0423756549057051, 0.0784336, 0.879142973793104)));
	const float lo = -12.47393, hi = 4.026069;
	vec3 x = clamp((log2(max(inset, vec3(1e-10))) - lo) / (hi - lo), 0.0, 1.0);
	// Horner form of sum_{p=1..7} a_p x^p (no constant term: black stays black)
	vec3 y = vec3(-15.56319);
	y = y * x + 69.43204;
	y = y * x - 113.8209;
	y = y * x + 82.16461;
	y = y * x - 24.59248;
	y = y * x + 3.460966;
	y = y * x - 0.08183674;
	y = y * x;
	return clamp(y, 0.0, 1.0);
}

vec3 grade(vec3 v)
{
	v = max(v - blackLevel, 0.0) / (1.0 - blackLevel);
	vec3 lowHalf = 0.5 * pow(2.0 * v, vec3(contrast));
	vec3 highHalf = 1.0 - 0.5 * pow(2.0 * (1.0 - v), vec3(contrast));
	return mix(lowHalf, highHalf, step(0.5, v));
}

void main()
{
	vec2 px = gl_FragCoord.xy - origin;
	vec3 c = sceneAt(px);

	vec3 hp;
	vec2 eq = edgeAndPoint(px, hp);
	vec3 hpUnused;
	float outside = 0.0;
	if (luminance(hp) < 0.0) {
		outside = max(max(edgeAndPoint(px + vec2(tapPx, 0.0), hpUnused).x, edgeAndPoint(px - vec2(tapPx, 0.0), hpUnused).x),
		              max(edgeAndPoint(px + vec2(0.0, tapPx), hpUnused).x, edgeAndPoint(px - vec2(0.0, tapPx), hpUnused).x));
	}

	vec3 hdr = c;
	vec3 rim = max(hp, vec3(0.0));
	rim = mix(rim, vec3(luminance(rim)) * RimTint, 0.7);
	hdr += edgeFade * rimGain * (1.0 - eq.y) * rim;
	hdr += edgeFade * fringeGain * (eq.x * FringeInside + outside * FringeOutside);

	vec3 g = texture(glow, px / size).rgb;
	hdr += g * (halation * HalationTint + veil * VeilTint);

	outputColor = vec4(grade(toneCurve(hdr * exposure)), 1.0);
}
