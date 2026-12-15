// Tide-pool look, fields: one water particle's share of the relative depth
// R = sum_j m_j W(r) / rho0 and of the momentum R u, with the 2D Poly6 kernel
// W(r) = 4 / (pi h^8) (h^2 - r^2)^3 (the simulation's density kernel; m = 1).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform float texelMm;
uniform float h;
uniform float restDensity;
in vec2 particleVelocity;
in float spriteTexels;
out vec4 outputColor;

const float PI = 3.14159265358979;

void main()
{
	// gl_PointCoord is measured from the sprite's exact centre, so the offset is sub-texel
	vec2 offsetMm = (gl_PointCoord - 0.5) * spriteTexels * texelMm;
	float r2 = dot(offsetMm, offsetMm);
	float h2 = h * h;
	if (r2 >= h2) discard;
	float d = h2 - r2;
	float w = 4.0 / (PI * h2 * h2 * h2 * h2) * d * d * d / restDensity;
	outputColor = vec4(w, w * particleVelocity, 0.0);
}
