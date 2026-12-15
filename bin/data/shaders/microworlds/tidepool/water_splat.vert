// Tide-pool look, fields: water particles as point sprites over the depth
// field (domain space; texel (i, j) covers domain x = d.x + (i + 0.5) texel,
// y = d.y + (j + 0.5) texel). Other elements are placed outside the clip volume.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform vec4 domain;      // x, y, width, height (mm)
uniform float texelMm;
uniform float h;          // smoothing length, mm
layout(location = 0) in vec2 position;
layout(location = 1) in vec2 velocity;
layout(location = 5) in uint flags;
out vec2 particleVelocity;
out float spriteTexels;

void main()
{
	particleVelocity = velocity;
	spriteTexels = 2.0 * ceil(h / texelMm) + 1.0;
	if ((flags & 0xffu) != 0u) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		gl_PointSize = 1.0;
		return;
	}
	vec2 uv = (position - domain.xy) / domain.zw;
	gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
	gl_PointSize = spriteTexels;
}
