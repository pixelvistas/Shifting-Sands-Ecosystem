// terrainGrey - dim grey shading of a microworld height field (development view).
// Grey level rises with height; a weak hillshade makes the channel and the
// hollow's rim legible. This file is part of SILT, a fork of the Magic Sand,
// distributed under the GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform sampler2D heightTex;   // height in millimetres (R32F)
uniform vec2 heightRangeMm;    // (min, max)
in vec2 uv;
out vec4 outputColor;

void main()
{
	vec2 texel = 1.0 / vec2(textureSize(heightTex, 0));
	float h = texture(heightTex, uv).r;
	float t = clamp((h - heightRangeMm.x) / (heightRangeMm.y - heightRangeMm.x), 0.0, 1.0);
	// Height difference across one texel in each direction (mm per texel)
	float dx = texture(heightTex, uv + vec2(texel.x, 0)).r - texture(heightTex, uv - vec2(texel.x, 0)).r;
	float dy = texture(heightTex, uv + vec2(0, texel.y)).r - texture(heightTex, uv - vec2(0, texel.y)).r;
	float shade = clamp(-(dx + dy) * 0.15, -0.05, 0.05);  // light from the top left
	float grey = 0.05 + 0.25 * t + shade;
	outputColor = vec4(vec3(grey), 1.0);
}
