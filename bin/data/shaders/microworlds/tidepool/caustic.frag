// Tide-pool look, fields: the light reaching the bed through the surface, in
// the small-slope caustic approximation
//   I = 1 / (1 + k lap(h_s)), clamped to [lightMin, lightMax],
// brighter under a converging (concave down) surface and dimmer under a
// diverging one, then eased to the incident light (1) towards the dry shore
// by the wet weight. The light only scales what scatters it (the grains, the
// shoreline); it is never drawn by itself.
// Output: (I, wet, R, |u|).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform sampler2D surface;   // (h_s, wet, R, |u|)
uniform vec2 fieldSize;
uniform float texelMm;
uniform float k;
uniform float lightMin;
uniform float lightMax;
out vec4 outputColor;

void main()
{
	vec2 uv = gl_FragCoord.xy / fieldSize;
	vec2 e = 1.0 / fieldSize;
	vec4 c = texture(surface, uv);
	float laplacian = (texture(surface, uv + vec2(e.x, 0.0)).x + texture(surface, uv - vec2(e.x, 0.0)).x
	                 + texture(surface, uv + vec2(0.0, e.y)).x + texture(surface, uv - vec2(0.0, e.y)).x
	                 - 4.0 * c.x) / (texelMm * texelMm);
	float denominator = max(1.0 + k * laplacian, 1.0 / lightMax);
	float focused = clamp(1.0 / denominator, lightMin, lightMax);
	outputColor = vec4(mix(1.0, focused, c.y), c.y, c.z, c.w);
}
