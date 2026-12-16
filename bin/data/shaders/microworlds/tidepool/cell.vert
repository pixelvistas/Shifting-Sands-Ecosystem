// Tide pool look: one point sprite per cell (other elements are skipped),
// drawn by size on screen (docs/ORGANISMS.md, drawing rules 1 and 2;
// cell.frag draws the tiers).
//
// The cell's shape: an ellipse of radius R stretched along its heading by the
// species' elongation a (form gene; semi-axes A = R sqrt(a), B = R / sqrt(a),
// area kept), with
//   R = species radius (1 + grownSize (f - 1)) (1 - 0.2 dry),
// f the energy over the division energy (0 to 1) and dry the time on dry sand
// over dryTime (0 to 1).
//
// Its light: the shape filled evenly at its brightness (the light budget,
// light pi A B, in units of the species colour per pixel), times
//  - the per-cell factor (1 +- cellVariation),
//  - mix(hungryBrightness, 1, f),
//  - a slow pulse of depth pulseDepth with a per-cell phase,
//  - a flash of birthFlash fading as exp(-age / flashTime),
//  - (1 - 0.5 dry), the colour moving toward a dull sandy grey as it dries.
// Every tier spends the same budget, so a cell's light does not change as it
// crosses from one tier to the next.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430
#pragma include "look_hash.glsl"
#pragma include "species.glsl"
#pragma include "organism.glsl"

layout(location = 0) in vec2 position;   // mm
layout(location = 5) in uint flags;
layout(location = 6) in uint id;
layout(location = 7) in uint species;
layout(location = 8) in float energy;
layout(location = 9) in float age;       // s
layout(location = 10) in float heading;  // radians
layout(location = 11) in float dryFor;   // s on dry sand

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
uniform float dryTime;         // s
uniform float minSpot;         // smallest drawable spot (Gaussian sigma), px
uniform float ringWidth;       // ring tier: the ring's sigma, share of R
uniform float wallWidth;       // detail tier: the wall's sigma, share of R

flat out vec3 colour;          // linear light per pixel of an evenly filled shape
flat out vec2 axis;            // heading (unit)
flat out vec2 semiAxes;        // A, B (px)
flat out float spritePx;

void main()
{
	colour = vec3(0.0);
	axis = vec2(1.0, 0.0);
	semiAxes = vec2(0.0);
	spritePx = 0.0;
	if ((flags & 0xffu) != 2u) {           // not a cell
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);  // outside the clip volume
		gl_PointSize = 1.0;
		return;
	}
	// The species table (binding 8), as the simulation last wrote it
	Species sp = speciesTable[species];
	float fed = clamp(energy / max(sp.metabolism.z, 1e-6), 0.0, 1.0);
	float dry = clamp(dryFor / dryTime, 0.0, 1.0);

	float radiusPx = sp.look.w * (1.0 + grownSize * (fed - 1.0)) * (1.0 - 0.2 * dry) * pxPerMm;
	float elongation = max(elongationOf(sp), 1.0);
	semiAxes = radiusPx * vec2(sqrt(elongation), 1.0 / sqrt(elongation));
	axis = vec2(cos(heading), sin(heading));

	// Colour and brightness from state
	vec3 c = oklabLchToLinearSrgb(sp.look.xyz);
	float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
	c = mix(c, luma * vec3(1.05, 0.95, 0.80), 0.7 * dry);
	float phase = lookRandom(id, 4u);
	float pulse = 1.0 + pulseDepth * sin(6.2831853 * (simTime / pulsePeriod + phase));
	float flash = 1.0 + birthFlash * exp(-age / flashTime);
	float brightness = (1.0 + cellVariation * (2.0 * lookRandom(id, 2u) - 1.0))
	                 * mix(hungryBrightness, 1.0, fed) * pulse * flash * (1.0 - 0.5 * dry);
	colour = c * brightness;

	// The sprite covers the widest tier: the soft point's or the ring's tails
	float point = max(0.5 * semiAxes.x, minSpot);
	float ring = max(max(ringWidth, wallWidth) * radiusPx, minSpot);
	spritePx = ceil(2.0 * (max(semiAxes.x + 3.0 * ring, 3.0 * point) + 1.5));

	vec2 uv = (position - domain.xy) / domain.zw;
	gl_Position = vec4(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y, 0.0, 1.0);
	gl_PointSize = spritePx;
}
