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
out float brightness;

void main()
{
	gl_Position = modelViewProjectionMatrix * vec4(position, 0.0, 1.0);
	gl_PointSize = pointSizePx;
	brightness = density / restDensity;
}
