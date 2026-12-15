// Tide-pool look, scene: the shoreline, a thin line of scattering where the
// relative depth R crosses the shoreline level. The distance to the level set
// is (R - level) / |grad R| (mm), so the line keeps its width in millimetres
// (full width at half maximum widthPx, at most 2 px) whatever the window.
// Scene pixel (i, j) (GL origin, bottom left) shows domain uv (x, 1 - y).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform sampler2D light;   // (I, wet, R, |u|), domain space
uniform vec2 size;         // scene pixels
uniform vec2 fieldSize;
uniform float texelMm;
uniform float pxPerMm;
uniform float level;
uniform float widthPx;
uniform float gain;
out vec4 outputColor;

const vec3 ShoreTint = vec3(0.86, 0.94, 1.0);

void main()
{
	vec2 p = gl_FragCoord.xy / size;
	vec2 uv = vec2(p.x, 1.0 - p.y);
	vec2 e = 1.0 / fieldSize;
	float R = texture(light, uv).z;
	vec2 gradR = vec2(texture(light, uv + vec2(e.x, 0.0)).z - texture(light, uv - vec2(e.x, 0.0)).z,
	                  texture(light, uv + vec2(0.0, e.y)).z - texture(light, uv - vec2(0.0, e.y)).z) / (2.0 * texelMm);
	float g = length(gradR);
	if (g < 1e-3) discard;  // no edge here (open water or dry sand)
	float distancePx = (R - level) / g * pxPerMm;
	float sigma = max(widthPx, 0.5) / 2.3548;
	float line = exp(-0.5 * distancePx * distancePx / (sigma * sigma));
	outputColor = vec4(gain * line * ShoreTint, 1.0);
}
