// Tide pool look: a cell's disc. At an offset p (pixels) from the centre,
// with rho = |p| / R:
//   inside the disc (rho < 1):  colour (1 + rim smoothstep(0.6, 1, rho))
//   speck:  speckGain exp(-|p - 0.4 R e|^2 / (2 sigma^2)) times the colour
//           mixed toward white by speckWhite, e a per-cell direction,
//           sigma = speckSize R
//           (at least 0.35 px)
// times a per-cell brightness factor (1 +- cellVariation, from the cell's id),
// averaged over a 3 x 3 grid of samples in the pixel, so a disc a few
// pixels across is drawn with its area-weighted light (no flicker as it moves).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430

uniform float cellGain;
uniform float rimGain;
uniform float speckGain;
uniform float speckSize;
uniform float speckWhite;

flat in vec3 colour;
flat in float radiusPx;
flat in float spritePx;
flat in vec2 speckDir;
flat in float brightness;
out vec4 outputColor;

void main()
{
	vec2 centre = (gl_PointCoord - 0.5) * spritePx;  // this pixel's centre, from the disc centre
	vec2 speckAt = 0.4 * radiusPx * speckDir;
	float sigma = max(speckSize * radiusPx, 0.35);
	float body = 0.0, speck = 0.0;
	for (int j = -1; j <= 1; j++) {
		for (int i = -1; i <= 1; i++) {
			vec2 p = centre + vec2(float(i), float(j)) / 3.0;
			float rho = length(p) / radiusPx;
			if (rho >= 1.0) continue;
			body += 1.0 + rimGain * smoothstep(0.6, 1.0, rho);
			vec2 q = p - speckAt;
			speck += exp(-dot(q, q) / (2.0 * sigma * sigma));
		}
	}
	body /= 9.0;
	speck /= 9.0;
	if (body <= 0.0) discard;
	vec3 light = cellGain * brightness * (body * colour + speckGain * speck * mix(colour, vec3(1.0), speckWhite));
	outputColor = vec4(light, 1.0);
}
