// Tide pool look: one point sprite per cell (other elements are skipped).
// The sprite covers the disc of radius R (mm, from the species) with a
// one-pixel margin; the fragment shader shades it relative to the exact
// centre, so the disc moves continuously across the pixel grid.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430
#pragma include "look_hash.glsl"

layout(location = 0) in vec2 position;   // mm
layout(location = 5) in uint flags;
layout(location = 6) in uint id;
layout(location = 7) in uint species;

uniform sampler2D speciesTex;  // per species: linear colour (rgb), radius mm (a)
uniform vec4 domain;           // x, y, width, height (mm)
uniform float pxPerMm;
uniform float cellVariation;    // spread of the per-cell brightness factor

flat out vec3 colour;
flat out float radiusPx;
flat out float spritePx;
flat out vec2 speckDir;
flat out float brightness;     // per-cell factor, 1 +- cellVariation

void main()
{
	colour = vec3(0.0);
	radiusPx = 0.0;
	spritePx = 0.0;
	speckDir = vec2(1.0, 0.0);
	brightness = 0.0;
	if ((flags & 0xffu) != 2u) {           // not a cell
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);  // outside the clip volume
		gl_PointSize = 1.0;
		return;
	}
	vec4 s = texelFetch(speciesTex, ivec2(int(species), 0), 0);
	colour = s.rgb;
	radiusPx = s.a * pxPerMm;
	spritePx = ceil(2.0 * radiusPx + 2.0);
	float angle = 6.2831853 * lookRandom(id, 1u);
	speckDir = vec2(cos(angle), sin(angle));
	brightness = 1.0 + cellVariation * (2.0 * lookRandom(id, 2u) - 1.0);
	vec2 uv = (position - domain.xy) / domain.zw;
	gl_Position = vec4(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y, 0.0, 1.0);
	gl_PointSize = spritePx;
}
