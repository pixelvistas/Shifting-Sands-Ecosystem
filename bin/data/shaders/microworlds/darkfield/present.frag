// Dark field, present: the HDR scene (linear sRGB) to the displayed image.
//   light = exposure (scene + glowGain halo)
//   shoulder: with m the brightest channel, above the knee k
//             m' = k + (1 - k)(1 - exp(-(m - k)/(1 - k))),
//             and all three channels are scaled by m'/m, so a colour keeps its
//             hue and saturation and only its intensity rolls off towards 1
//             (slope 1 at the knee: no visible kink);
//   black:    light below blackLevel (the halo's far tail) is pressed to 0,
//             so the field outside every cell is exactly black;
//   encoding: display code = light^(1/2.2).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform sampler2D scene;
uniform sampler2D glow;
uniform vec2 origin;   // window pixel of the target's lower left corner
uniform vec2 size;     // target size in pixels (the scene's size)
uniform float glowGain;
uniform float exposure;
uniform float knee;
uniform float blackLevel;
out vec4 outputColor;

void main()
{
	vec2 uv = (gl_FragCoord.xy - origin) / size;
	vec3 light = exposure * (texture(scene, uv).rgb + glowGain * texture(glow, uv).rgb);
	light = max(light - blackLevel, 0.0) / (1.0 - blackLevel);
	float m = max(light.r, max(light.g, light.b));
	if (m > knee) {
		float rolled = knee + (1.0 - knee) * (1.0 - exp(-(m - knee) / (1.0 - knee)));
		light *= rolled / m;
	}
	outputColor = vec4(pow(light, vec3(1.0 / 2.2)), 1.0);
}
