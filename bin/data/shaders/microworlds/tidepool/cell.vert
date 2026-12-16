// Tide pool look: one point sprite per cell (other elements are skipped).
// The cell is drawn from its state (step 4):
//  - outline: a disc of the species' radius R mapped by M = S Rot(heading) D,
//    where D = diag(sqrt(a), 1/sqrt(a)) stretches it along the heading by the
//    species' aspect a (area kept) and S flattens it by sigma along the axis
//    it is pressed hardest (and widens it by 1/sigma across, area kept);
//    sigma = 1 / (1 + squeezeGain |squeeze|), at least 0.7;
//  - size: R (1 + grownSize (f - 1)) (1 - 0.2 dry), with f = energy over the
//    division energy (0 to 1), so a cell grows from its birth to its division
//    and shrinks as it dries;
//  - brightness: the per-cell factor (1 +- cellVariation) times
//    mix(hungryBrightness, 1, f), a slow pulse of depth pulseDepth with a
//    per-cell phase, and a flash of birthFlash fading as exp(-age / flashTime);
//  - drying: dry = time on dry sand / dryTime (0 to 1) dims the cell by half
//    and pulls its colour toward a dull sandy grey of the same luminance.
// The sprite covers the stretched outline with a one-pixel margin; the
// fragment shader shades it relative to the exact centre in body coordinates.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430
#pragma include "look_hash.glsl"

layout(location = 0) in vec2 position;   // mm
layout(location = 5) in uint flags;
layout(location = 6) in uint id;
layout(location = 7) in uint species;
layout(location = 8) in float energy;
layout(location = 9) in float age;       // s
layout(location = 10) in float heading;  // radians
layout(location = 11) in float dryFor;   // s on dry sand
layout(location = 12) in vec2 squeeze;   // (xx - yy, 2 xy) of the pressing tensor

uniform sampler2D speciesTex;  // row 0: linear colour (rgb), radius mm (a); row 1: aspect, taper, division energy
uniform vec4 domain;           // x, y, width, height (mm)
uniform float pxPerMm;
uniform float cellVariation;   // spread of the per-cell brightness factor
uniform float simTime;         // s
uniform float hungryBrightness;
uniform float pulseDepth;
uniform float pulsePeriod;     // s
uniform float birthFlash;
uniform float flashTime;       // s
uniform float grownSize;
uniform float squeezeGain;
uniform float dryTime;         // s

flat out vec3 colour;
flat out float radiusPx;
flat out float spritePx;
flat out vec2 speckDir;
flat out float brightness;
flat out mat2 toBody;          // pixel offset -> body coordinates (unit radius)
flat out float taper;

void main()
{
	colour = vec3(0.0);
	radiusPx = 0.0;
	spritePx = 0.0;
	speckDir = vec2(1.0, 0.0);
	brightness = 0.0;
	toBody = mat2(1.0);
	taper = 0.0;
	if ((flags & 0xffu) != 2u) {           // not a cell
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);  // outside the clip volume
		gl_PointSize = 1.0;
		return;
	}
	vec4 s0 = texelFetch(speciesTex, ivec2(int(species), 0), 0);
	vec4 s1 = texelFetch(speciesTex, ivec2(int(species), 1), 0);
	float fed = clamp(energy / max(s1.z, 1e-6), 0.0, 1.0);
	float dry = clamp(dryFor / dryTime, 0.0, 1.0);

	radiusPx = s0.a * pxPerMm * (1.0 + grownSize * (fed - 1.0)) * (1.0 - 0.2 * dry);

	// Outline: stretch along the heading, then flatten along the pressing axis
	float aspect = max(s1.x, 1.0);
	taper = s1.y;
	vec2 e = vec2(cos(heading), sin(heading));
	mat2 rot = mat2(e, vec2(-e.y, e.x));
	mat2 stretch = mat2(sqrt(aspect), 0.0, 0.0, 1.0 / sqrt(aspect));
	float m = length(squeeze);
	vec2 n = m > 1e-6 ? vec2(cos(0.5 * atan(squeeze.y, squeeze.x)), sin(0.5 * atan(squeeze.y, squeeze.x))) : vec2(1.0, 0.0);
	float sigma = max(1.0 / (1.0 + squeezeGain * m), 0.7);
	mat2 nn = outerProduct(n, n);
	mat2 flatten = sigma * nn + (mat2(1.0) - nn) / sigma;
	mat2 toPixels = flatten * rot * stretch;
	toBody = inverse(toPixels);
	float extent = sqrt(aspect) / sigma;   // largest stretch of the unit disc
	spritePx = ceil(2.0 * radiusPx * extent + 2.0);

	// Colour and brightness from state
	vec3 c = s0.rgb;
	float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
	colour = mix(c, luma * vec3(1.05, 0.95, 0.80), 0.7 * dry);
	float phase = lookRandom(id, 4u);
	float pulse = 1.0 + pulseDepth * sin(6.2831853 * (simTime / pulsePeriod + phase));
	float flash = 1.0 + birthFlash * exp(-age / flashTime);
	brightness = (1.0 + cellVariation * (2.0 * lookRandom(id, 2u) - 1.0))
	           * mix(hungryBrightness, 1.0, fed) * pulse * flash * (1.0 - 0.5 * dry);

	float angle = 6.2831853 * lookRandom(id, 1u);
	speckDir = vec2(cos(angle), sin(angle));
	vec2 uv = (position - domain.xy) / domain.zw;
	gl_Position = vec4(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y, 0.0, 1.0);
	gl_PointSize = spritePx;
}
