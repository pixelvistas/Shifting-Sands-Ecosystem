// Tide pool placeholder rendering: one soft point per water particle.
// The particle buffer is bound as vertex attributes (position and density).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform mat4 modelViewProjectionMatrix;  // domain mm -> clip (set by openFrameworks)
uniform float pointSizePx;
uniform float restDensity;
layout(location = 0) in vec2 position;   // Particle.pos
layout(location = 4) in float density;   // Particle.density
layout(location = 5) in uint flags;      // Particle.flags (element in bits 0-7)
out float brightness;

void main()
{
	// Water only: other elements are placed outside the clip volume
	if ((flags & 0xffu) != 0u) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		gl_PointSize = 1.0;
		brightness = 0.0;
		return;
	}
	gl_Position = modelViewProjectionMatrix * vec4(position, 0.0, 1.0);
	gl_PointSize = pointSizePx;
	brightness = density / restDensity;
}
