// Tide-pool look, scene: one silt grain's light (see grain.vert for the model).
// Chip mode finds the facet under the pixel (the triangle apex-P_k-P_k+1 that
// contains it), shades it, and antialiases the outline over one pixel; the
// outline wanders by two low harmonics of the angle, so no chip is a regular
// polygon. Point mode is a Gaussian footprint with the chip's total light.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430
#pragma include "look_hash.glsl"

uniform float glintGain;
uniform float sparkGain;
flat in uint grainId;
flat in int sides;
flat in float baseAngle;
flat in vec3 apex;
flat in float albedo;
flat in vec2 rock;
flat in float sparkWeight;
flat in float radiusPx;
flat in float chipMix;
flat in float pointAmplitude;
flat in float lightGain;
flat in float spriteSize;
out vec4 outputColor;

const float PI = 3.14159265358979;
const vec3 ToLight = vec3(-0.45, -0.55, 0.70);
const float PointSigma = 0.6;
uniform vec3 tint;  // the grains' mineral colour (linear)

vec2 corner(int k)
{
	float a = baseAngle + 2.0 * PI * float(k) / float(sides);
	return (0.8 + 0.35 * lookRandom(grainId, 100u + uint(k))) * vec2(cos(a), sin(a));
}

// signed area test: positive when p lies left of a->b
float side(vec2 a, vec2 b, vec2 p) { return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); }

void main()
{
	vec2 offsetPx = (gl_PointCoord - 0.5) * spriteSize;  // y down, as the domain
	float light = 0.0;

	if (chipMix < 1.0) {
		float r2 = dot(offsetPx, offsetPx);
		light += (1.0 - chipMix) * pointAmplitude * exp(-0.5 * r2 / (PointSigma * PointSigma));
	}

	if (chipMix > 0.0) {
		vec2 v = offsetPx / radiusPx;
		vec3 L = normalize(ToLight);
		vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
		float orientation = side(corner(0), corner(1), apex.xy) >= 0.0 ? 1.0 : -1.0;
		for (int k = 0; k < sides; k++) {
			vec2 a = corner(k), b = corner((k + 1) % sides);
			// inside the facet's wedge from the apex
			// (the facets' wedges from the apex partition the plane about it)
			if (orientation * side(apex.xy, a, v) < 0.0 || orientation * side(b, apex.xy, v) < 0.0) continue;
			// distance inside the outer edge a->b, in unit radii, and the wandering outline
			vec2 edge = b - a;
			float inside = orientation * side(a, b, v) / length(edge);
			float angle = atan(v.y, v.x);
			float wander = 0.05 * sin(3.0 * angle + 6.2832 * lookRandom(grainId, 20u))
			             + 0.035 * sin(5.0 * angle + 6.2832 * lookRandom(grainId, 21u));
			float coverage = clamp((inside + wander) * radiusPx + 0.5, 0.0, 1.0);
			vec3 n = normalize(cross(vec3(edge, 0.0), apex - vec3(a, 0.0)));
			if (n.z < 0.0) n = -n;
			n = normalize(n + vec3(rock, 0.0));
			float nh = max(dot(n, H), 0.0);
			float shade = albedo * max(dot(n, L), 0.0) + glintGain * pow(nh, 24.0) + sparkWeight * sparkGain * pow(nh, 160.0);
			light += chipMix * coverage * shade;
			break;
		}
	}

	if (light <= 0.0) discard;
	outputColor = vec4(lightGain * light * tint, 1.0);
}
