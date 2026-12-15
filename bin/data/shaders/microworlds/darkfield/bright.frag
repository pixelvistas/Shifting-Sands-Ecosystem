// Darkfield glow, step 1: the scene above a threshold at a quarter of its
// resolution. Each output texel covers a 4 x 4 block of scene texels, read as
// four bilinear taps at the centres of its 2 x 2 sub-blocks (an exact box mean).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform sampler2D scene;
uniform vec2 sceneSize;
uniform float threshold;
out vec4 outputColor;

void main()
{
	vec2 base = floor(gl_FragCoord.xy) * 4.0;  // scene texel of the block's corner
	vec3 sum = vec3(0.0);
	for (int j = 0; j < 2; j++) {
		for (int i = 0; i < 2; i++) {
			vec2 centre = base + vec2(1.0 + 2.0 * float(i), 1.0 + 2.0 * float(j));
			vec3 c = texture(scene, centre / sceneSize).rgb;
			// only what exceeds the threshold spreads (by its brightest channel, so hue is kept)
			float peak = max(c.r, max(c.g, c.b));
			sum += c * (max(peak - threshold, 0.0) / max(peak, 1e-6));
		}
	}
	outputColor = vec4(sum * 0.25, 1.0);
}
