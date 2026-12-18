// Tide pool look: one point sprite per cell (other elements are skipped),
// drawn by size on screen (docs/ORGANISMS.md, drawing rules 1 and 2;
// cell.frag draws the tiers).
//
// The cell's shape: an ellipse of radius R stretched along its heading by the
// species' elongation a (form gene; semi-axes A = R sqrt(a), B = R / sqrt(a),
// area kept), with
//   R = species radius (1 +- size spread) (1 + grownSize (f - 1)) (1 - 0.2 dry),
// f the energy over the division energy (0 to 1) and dry the time on dry sand
// over dryTime (0 to 1).
//
// Its colours (docs/ORGANISMS.md, rules 3 to 7, section 3): the pigment, the
// species' Oklab colour turned by the lineage's hue drift (section 3), its
// chroma times (0.8 + 0.45 f) (rule 6) and the organism's own richness,
// 1 +- richness (rule 7), and a cool
// grey of the same luminance (the grey tinted 0.89, 1.0, 1.26 in linear RGB,
// rule 4). cell.frag mixes them into the outline (rule 3) and the interior
// (pigment for a producer, the grey for an eater, rule 5).
// Its light: the shape filled evenly at its brightness (the light budget,
// pi A B times the colour per pixel), the brightness being
//  - 0.40 + 0.85 f^1.5 (rule 6),
//  - times the per-cell factor (1 +- cellVariation),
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
#pragma include "organism_draw.glsl"

layout(location = 0) in vec2 position;   // mm
layout(location = 1) in vec2 velocity;   // mm/s
layout(location = 5) in uint flags;
layout(location = 6) in uint id;
layout(location = 7) in uint species;
layout(location = 8) in float energy;
layout(location = 9) in float age;       // s
layout(location = 10) in float heading;  // radians
layout(location = 11) in float dryFor;   // s on dry sand
layout(location = 13) in float hueDrift; // radians: the lineage's hue offset (section 3)

uniform vec4 domain;           // x, y, width, height (mm)
uniform float pxPerMm;
uniform float cellVariation;   // spread of the per-cell brightness factor
uniform float simTime;         // s
uniform vec2 brightnessLaw;    // rule 6: base, gain (brightness base + gain f^1.5)
uniform vec2 chromaLaw;        // rule 6: base, gain (chroma times base + gain f)
uniform float richness;        // rule 7: organisms differ in richness (chroma) by this share either way
uniform float pulseDepth;
uniform float pulsePeriod;     // s
uniform float birthFlash;
uniform float flashTime;       // s
uniform float grownSize;
uniform float dryTime;         // s
uniform float minSpot;         // smallest drawable spot (Gaussian sigma), px
uniform float ringWidth;       // ring tier: the ring's sigma, share of R

flat out vec3 pigment;         // linear light per pixel of an evenly filled shape, in the species' colour
flat out vec3 coolGrey;        // the same light in the cool grey of the same luminance
flat out float producer;       // 1: lives by light (interior of pigment); 0: an eater
flat out vec3 pigment2;        // the second cell type: 12 degrees further in hue, 0.06 darker (section 3)
flat out uint organism;        // the catalogue's organism (organism.glsl), or NoOrganism
flat out uint organismId;      // places each organism's parts (organism_draw.glsl)
flat out uint vacuoles;
flat out float sweep;          // the copepod's antennae: 0 spread at rest, 1 swept back mid hop
flat out vec2 axis;            // heading (unit)
flat out vec2 semiAxes;        // A, B (px)
flat out float spritePx;

void main()
{
	pigment = coolGrey = pigment2 = vec3(0.0);
	organism = NoOrganism;
	organismId = id;
	vacuoles = 0u;
	sweep = 0.0;
	producer = 0.0;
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

	float sizeFactor = 1.0 + sizeSpreadOf(sp) * (2.0 * lookRandom(id, 6u) - 1.0);  // within the catalogue's range
	float radiusPx = sp.look.w * sizeFactor * (1.0 + grownSize * (fed - 1.0)) * (1.0 - 0.2 * dry) * pxPerMm;
	float elongation = max(elongationOf(sp), 1.0);
	semiAxes = radiusPx * vec2(sqrt(elongation), 1.0 / sqrt(elongation));
	axis = vec2(cos(heading), sin(heading));

	// Colour and brightness from state
	vec3 lch = sp.look.xyz;
	lch.z += hueDrift;                                                 // section 3
	lch.y *= (chromaLaw.x + chromaLaw.y * fed)                         // rule 6
	       * (1.0 + richness * (2.0 * lookRandom(id, 8u) - 1.0));      // rule 7
	vec3 c = oklabLchToLinearSrgb(lch);
	vec3 Luma = vec3(0.2126, 0.7152, 0.0722);
	float luma = dot(c, Luma);
	c = mix(c, luma * vec3(1.05, 0.95, 0.80), 0.7 * dry);
	luma = dot(c, Luma);
	vec3 tint = vec3(0.89, 1.0, 1.26);
	vec3 grey = luma * tint / dot(tint, Luma);
	float phase = lookRandom(id, 4u);
	float pulse = 1.0 + pulseDepth * sin(6.2831853 * (simTime / pulsePeriod + phase));
	float flash = 1.0 + birthFlash * exp(-age / flashTime);
	float brightness = (1.0 + cellVariation * (2.0 * lookRandom(id, 2u) - 1.0))
	                 * (brightnessLaw.x + brightnessLaw.y * pow(fed, 1.5)) * pulse * flash * (1.0 - 0.5 * dry);
	pigment = c * brightness;
	pigment2 = oklabLchToLinearSrgb(vec3(lch.x - 0.06, lch.y, lch.z + radians(12.0)))
	         * brightness * (1.0 - 0.5 * dry);
	organism = organismOf(sp);
	vacuoles = vacuolesOf(sp);
	sweep = smoothstep(1.2, 2.2, length(velocity) / max(sp.motion.x, 0.1));
	coolGrey = grey * brightness;
	producer = sp.metabolism.x >= 0.25 ? 1.0 : 0.0;

	// The sprite covers the widest tier: the soft point's, the ring's tails or
	// the organism's drawing (organism_draw.glsl)
	float point = max(0.5 * semiAxes.x, minSpot);
	float ring = max(ringWidth * radiusPx, minSpot);
	float detail = organism < 8u ? drawExtent(organism) * semiAxes.x + 3.0 * max(0.04 * semiAxes.x, minSpot) : 0.0;
	spritePx = ceil(2.0 * (max(max(semiAxes.x + 3.0 * ring, 3.0 * point), detail) + 1.5));

	vec2 uv = (position - domain.xy) / domain.zw;
	gl_Position = vec4(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y, 0.0, 1.0);
	gl_PointSize = spritePx;
}
