// Tide pool look: one point sprite per cell (other elements are skipped).
// The cell is drawn from its state (step 4) and its contacts (look step a):
//  - outline: a disc of radius R mapped by M = Rot(heading) D, where
//    D = diag(sqrt(a), 1/sqrt(a)) stretches it along the heading by the
//    species' aspect a (area kept); R and the stretch as in cell_form.glsl;
//  - contacts: the cell's contact words (cell_contacts.comp), passed to the
//    fragment stage, which lets the outline give way toward each neighbour
//    that presses on it. The area the outline gives up is returned by
//    swelling the whole outline by s = sqrt(pi / (pi - lost)), at most
//    maxSwell, with lost the summed area of the unit-disc segments beyond the
//    meeting lines (an estimate in the unstretched frame);
//  - size: R grows from birth to division and shrinks as the cell dries;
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
#pragma include "species.glsl"
#pragma include "cell_form.glsl"

// The contacts, MaxContacts words per particle in draw order (binding 14)
layout(std430, binding = 14) readonly buffer CellContacts { uint cellContact[]; };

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
uniform float maxSwell;        // largest area-restoring swell of the outline
uniform float dryTime;         // s

flat out vec3 colour;
flat out float radiusPx;
flat out float spritePx;
flat out vec2 speckDir;
flat out float brightness;
flat out mat2 toBody;          // pixel offset -> body coordinates (unit radius)
flat out float taper;
flat out float swell;          // area-restoring swell of the outline (1: none)
flat out float halfWidth;      // the stretched outline's half-width across its heading, units of R
flat out uint contact[MaxContacts];

void main()
{
	colour = vec3(0.0);
	radiusPx = 0.0;
	spritePx = 0.0;
	speckDir = vec2(1.0, 0.0);
	brightness = 0.0;
	toBody = mat2(1.0);
	taper = 0.0;
	swell = 1.0;
	halfWidth = 1.0;
	for (uint k = 0u; k < MaxContacts; k++) contact[k] = 0u;
	if ((flags & 0xffu) != 2u) {           // not a cell
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);  // outside the clip volume
		gl_PointSize = 1.0;
		return;
	}
	// The species table (binding 8), as the simulation last wrote it
	Species sp = speciesTable[species];
	float fed = clamp(energy / max(sp.metabolism.z, 1e-6), 0.0, 1.0);
	float dry = clamp(dryFor / dryTime, 0.0, 1.0);

	radiusPx = cellDrawRadius(sp.look.w, fed, dry, grownSize) * pxPerMm;

	// Outline: stretched along the heading
	float aspect = max(sp.motion.z, 1.0);
	taper = sp.motion.w;
	halfWidth = 1.0 / sqrt(aspect);
	vec2 e = vec2(cos(heading), sin(heading));
	mat2 rot = mat2(e, vec2(-e.y, e.x));
	mat2 stretch = mat2(sqrt(aspect), 0.0, 0.0, 1.0 / sqrt(aspect));
	toBody = inverse(rot * stretch);

	// Contacts, and the swell that returns the area they take
	float lost = 0.0;
	for (uint k = 0u; k < MaxContacts; k++) {
		uint w = cellContact[uint(gl_VertexID) * MaxContacts + k];
		contact[k] = w;
		if (w == 0u) continue;
		vec2 dir;
		float meet, press;
		bool kin;
		unpackContact(w, dir, meet, press, kin);
		float t = clamp(meet, 0.0, 1.0);
		lost += acos(t) - t * sqrt(1.0 - t * t);
	}
	swell = min(sqrt(3.14159265 / max(3.14159265 - lost, 1e-3)), maxSwell);
	float extent = sqrt(aspect) * swell;   // largest stretch of the unit disc
	spritePx = ceil(2.0 * radiusPx * extent + 2.0);

	// Colour and brightness from state
	vec3 c = oklabLchToLinearSrgb(sp.look.xyz);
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
