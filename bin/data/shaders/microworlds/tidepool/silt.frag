// Tide pool placeholder rendering of silt: soft round grey point.
#version 430

in float grey;
out vec4 outputColor;

void main()
{
	vec2 q = gl_PointCoord * 2.0 - 1.0;
	float r2 = dot(q, q);
	if (r2 > 1.0) discard;
	outputColor = vec4(vec3(grey), (1.0 - r2) * (1.0 - r2));
}
