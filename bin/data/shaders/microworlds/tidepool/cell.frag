// Tide pool look: an organism drawn by its size on screen (docs/ORGANISMS.md,
// drawing rules 1 to 7). With R the radius in output pixels (the larger
// semi-axis A for an elongated organism):
//   R < 2.8        a soft point in the body colour, an elongated organism a
//                  short streak along its length;
//   2.8 <= R < 6   its outline as a bright ring round a dark middle;
//   R >= 6         full detail: the organism's own outline and interior
//                  (organism_draw.glsl). A species without an organism keeps
//                  the ring.
// The tiers cross over within half a pixel of each threshold.
//
// Colour (rules 3 and 5). The point takes the body colour (the pigment). The
// ring is the pigment moved toward the cool grey of the same luminance,
// keeping outlineColourSmall of the colour; the detail tier's outlines keep
// outlineColourResolved. In the ring tier the middle is the pigment for a
// producer and the cool grey for an eater, whose middle also keeps only
// eaterInterior of a producer's share of the light; the rest goes to its ring.
//
// Light. The point and ring tiers spend the cell's whole budget, the light of
// its shape filled evenly (pi A B times the colour, cell.vert), so its light is
// the same in both and at every size. Each part is a normalised profile times
// its share of the budget:
//   point:  a 2D Gaussian with the shape's second moments (sigma = half each
//           semi-axis);
//   ring:   a Gaussian across the outline (sigma ringWidth R), its light per
//           unit length the ring's share over the outline's length;
//   middle: the rest, spread evenly over the inside.
// The detail tier draws each part at a level in units of the organism's
// colours, chosen so that an organism's mean level over its outline is of the
// order of the evenly filled shape's; its light is therefore close to, not
// exactly, the other tiers'. Within it, rule 2 holds part by part.
// No sigma is under minSpot (the smallest drawable spot, 0.35 px). Narrower
// points and lines are drawn at that size, and normalisation lowers their
// brightness by the ratio of the areas or widths. Each profile is taken over
// the whole pixel: its variance is widened by a pixel's (1/12 px^2 per axis),
// so it is evaluated once at the pixel's centre and still sums to its share.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430
#pragma include "look_hash.glsl"
#pragma include "organism_draw.glsl"

uniform float cellGain;        // scene light of an evenly filled shape (1: its genome colour)
uniform float minSpot;         // px
uniform float ringWidth;       // share of R
uniform float ringShare;       // ring tier: the ring's share of the budget (the rest fills the middle)
uniform float outlineColourSmall;
uniform float outlineColourResolved;
uniform float eaterInterior;

flat in vec3 pigment;
flat in vec3 coolGrey;
flat in float producer;
flat in vec3 pigment2;
flat in uint organism;
flat in uint organismId;
flat in uint vacuoles;
flat in float sweep;
flat in vec2 axis;
flat in vec2 semiAxes;
flat in float spritePx;
out vec4 outputColor;

const float PI = 3.14159265;
const float PixelVariance = 1.0 / 12.0;
const vec2 ScreenLight = vec2(-0.7071, -0.7071);  // the lit side: toward the top left of the image

float gauss1(float x, float variance)
{
	return exp(-0.5 * x * x / variance) / sqrt(2.0 * PI * variance);
}

void main()
{
	vec2 p = (gl_PointCoord - 0.5) * spritePx;              // this pixel's centre, from the cell's centre (px)
	vec2 u = vec2(dot(p, axis), p.x * axis.y - p.y * axis.x); // along, across the heading
	float A = semiAxes.x, B = semiAxes.y;
	float budget = cellGain * PI * A * B;                    // times colour

	// Tier weights: the ring comes in around R = 2.8 px, the detail around R = 6 px
	float toRing = smoothstep(2.55, 3.05, A);
	float toDetail = organism < 8u ? smoothstep(5.75, 6.25, A) : 0.0;

	vec3 light = vec3(0.0);
	// Point: the shape's second moments (sigma = half each semi-axis), at least minSpot
	if (toRing < 1.0) {
		vec2 variance = max(0.5 * vec2(A, B), vec2(minSpot));
		variance = variance * variance + PixelVariance;
		light += (1.0 - toRing) * budget * gauss1(u.x, variance.x) * gauss1(u.y, variance.y) * pigment;
	}
	// Ring and middle, sharing the budget
	if (toRing > 0.0 && toDetail < 1.0) {
		// Signed distance to the ellipse, px (first-order: (rho - 1) / |grad rho|)
		vec2 q = u / vec2(A, B);
		float rho = length(q);
		vec2 grad = u / (vec2(A, B) * vec2(A, B) * max(rho, 1e-4));
		float d = (rho - 1.0) / max(length(grad), 1e-4);
		// The outline's length (Ramanujan's approximation)
		float h = (A - B) * (A - B) / ((A + B) * (A + B));
		float perimeter = PI * (A + B) * (1.0 + 3.0 * h / (10.0 + sqrt(4.0 - 3.0 * h)));
		float share = 1.0 - (1.0 - ringShare) * mix(eaterInterior, 1.0, producer);  // rule 5
		float sigma = max(ringWidth * A, minSpot);
		float ring = share * budget / perimeter * gauss1(d, sigma * sigma + PixelVariance);
		// The middle: what the ring leaves, evenly over the inside (its edge
		// taken over the pixel, so it sums to the inside's area)
		float middle = (1.0 - share) * cellGain * clamp(0.5 - d, 0.0, 1.0);
		vec3 outline = mix(coolGrey, pigment, outlineColourSmall);
		vec3 interior = mix(coolGrey, pigment, producer);
		light += toRing * (1.0 - toDetail) * (ring * outline + middle * interior);
	}
	// Detail: the organism itself, in units of A
	if (toDetail > 0.0) {
		drawPx = 1.0 / A;
		drawSpot = minSpot / A;
		drawPixVar = PixelVariance / (A * A);
		Colours c;
		c.P = pigment;
		c.P2 = pigment2;
		c.G = coolGrey;
		c.O = mix(coolGrey, pigment, outlineColourResolved);
		c.W = mix(pigment, coolGrey, 0.6);  // rule 4
		vec2 lightDir = vec2(dot(ScreenLight, axis), ScreenLight.x * axis.y - ScreenLight.y * axis.x);
		vec3 detail = drawOrganism(organism, u / A, c, organismId, B / A, lightDir, vacuoles, sweep);
		light += toRing * toDetail * cellGain * detail;
	}
	if (max(light.r, max(light.g, light.b)) <= 1e-5) discard;
	outputColor = vec4(light, 1.0);
}
