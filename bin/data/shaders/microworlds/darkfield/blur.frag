// Darkfield glow, step 2: a separable Gaussian along one axis.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform sampler2D source;
uniform vec2 sourceSize;
uniform vec2 direction;  // (1, 0) or (0, 1)
uniform float sigma;     // texels
out vec4 outputColor;

void main()
{
	vec2 uv = gl_FragCoord.xy / sourceSize;
	vec2 stepUv = direction / sourceSize;
	int radius = int(ceil(3.0 * sigma));
	vec3 sum = vec3(0.0);
	float weights = 0.0;
	for (int k = -radius; k <= radius; k++) {
		float w = exp(-0.5 * float(k * k) / (sigma * sigma));
		sum += w * texture(source, uv + float(k) * stepUv).rgb;
		weights += w;
	}
	outputColor = vec4(sum / weights, 1.0);
}
