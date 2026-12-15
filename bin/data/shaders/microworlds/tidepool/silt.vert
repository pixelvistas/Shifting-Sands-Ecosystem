// Tide pool placeholder rendering of silt: small grey points, deposited
// grains dimmer than suspended ones.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform mat4 modelViewProjectionMatrix;  // domain mm -> clip (set by openFrameworks)
uniform float pointSizePx;
uniform float suspendedGrey;
uniform float depositedGrey;
layout(location = 0) in vec2 position;   // Particle.pos
layout(location = 5) in uint flags;      // Particle.flags
out float grey;

void main()
{
	// Silt only: other elements are placed outside the clip volume
	if ((flags & 0xffu) != 1u) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		gl_PointSize = 1.0;
		grey = 0.0;
		return;
	}
	gl_Position = modelViewProjectionMatrix * vec4(position, 0.0, 1.0);
	gl_PointSize = pointSizePx;
	grey = (flags & 0x100u) != 0u ? depositedGrey : suspendedGrey;
}
