// Darkfield glow, step 1: the scene's local mean above a threshold, at a
// quarter of its resolution. Each output texel covers a 4 x 4 block of scene
// texels, read as four bilinear taps at the centres of its 2 x 2 sub-blocks
// (an exact box mean). The threshold applies to the block's mean, not to
// single pixels, so the glow rises over dense areas (many lit pixels) and not
// around isolated bright points.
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
	vec3 mean = vec3(0.0);
	for (int j = 0; j < 2; j++) {
		for (int i = 0; i < 2; i++) {
			vec2 centre = base + vec2(1.0 + 2.0 * float(i), 1.0 + 2.0 * float(j));
			mean += 0.25 * texture(scene, centre / sceneSize).rgb;
		}
	}
	// only what exceeds the threshold spreads (by its brightest channel, so hue is kept)
	float peak = max(mean.r, max(mean.g, mean.b));
	outputColor = vec4(mean * (max(peak - threshold, 0.0) / max(peak, 1e-6)), 1.0);
}
