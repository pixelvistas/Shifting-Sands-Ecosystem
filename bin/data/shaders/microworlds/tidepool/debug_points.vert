// Tide pool look, debugging: water and silt as plain points.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

layout(location = 0) in vec2 position;   // mm
layout(location = 5) in uint flags;

uniform vec4 domain;
uniform float pxPerMm;
uniform float grainMm;
uniform int showWater;
uniform int showSilt;

flat out vec3 colour;

void main()
{
	uint element = flags & 0xffu;
	bool shown = (element == 0u && showWater != 0) || (element == 1u && showSilt != 0);
	colour = element == 0u ? vec3(0.03, 0.07, 0.14)
	       : ((flags & 0x100u) != 0u ? vec3(0.16, 0.14, 0.11) : vec3(0.28, 0.25, 0.20));
	vec2 uv = (position - domain.xy) / domain.zw;
	gl_Position = shown ? vec4(2.0 * uv.x - 1.0, 1.0 - 2.0 * uv.y, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
	gl_PointSize = element == 0u ? max(3.0 * pxPerMm, 2.0) : max(grainMm * pxPerMm, 1.5);
}
