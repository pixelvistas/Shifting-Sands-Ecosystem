// Tide pool look, debugging: a soft round point.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

flat in vec3 colour;
out vec4 outputColor;

void main()
{
	vec2 q = gl_PointCoord * 2.0 - 1.0;
	float r2 = dot(q, q);
	if (r2 > 1.0) discard;
	outputColor = vec4(colour * (1.0 - r2), 1.0);
}
