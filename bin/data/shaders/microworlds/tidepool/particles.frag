// Tide pool placeholder rendering: soft round point, brightness proportional
// to the particle's density relative to the rest density, in SILT's Accent.
#version 430

uniform vec3 colour;        // Accent #7bc491
uniform float intensity;    // brightness of one particle at rest density
in float brightness;
out vec4 outputColor;

void main()
{
	vec2 q = gl_PointCoord * 2.0 - 1.0;
	float r2 = dot(q, q);
	if (r2 > 1.0) discard;
	float falloff = (1.0 - r2) * (1.0 - r2);
	outputColor = vec4(colour * (intensity * brightness * falloff), 1.0);
}
