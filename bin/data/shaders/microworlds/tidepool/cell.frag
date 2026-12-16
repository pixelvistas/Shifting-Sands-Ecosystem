// Tide pool look: a cell's body. An offset p (pixels) from the centre is
// taken to body coordinates q = toBody p / R (the unit disc; cell.vert gives
// the outline's stretch and squeeze), with the taper narrowing the front:
// rho = |(q.x, q.y (1 + taper q.x))|. Then:
//   inside the disc (rho < 1):  colour (1 + rim smoothstep(0.6, 1, rho))
//   speck:  speckGain exp(-|q - 0.4 e|^2 / (2 sigma^2)) times the colour
//           mixed toward white by speckWhite, e a per-cell direction,
//           sigma = speckSize (at least 0.35 px / R)
// times the brightness from the cell's state (cell.vert),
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
flat in mat2 toBody;
flat in float taper;
out vec4 outputColor;

void main()
{
	vec2 centre = (gl_PointCoord - 0.5) * spritePx;  // this pixel's centre, from the disc centre
	vec2 speckAt = 0.4 * speckDir;                    // body coordinates
	float sigma = max(speckSize, 0.35 / radiusPx);    // body coordinates
	float body = 0.0, speck = 0.0;
	for (int j = -1; j <= 1; j++) {
		for (int i = -1; i <= 1; i++) {
			vec2 q = toBody * (centre + vec2(float(i), float(j)) / 3.0) / radiusPx;
			float rho = length(vec2(q.x, q.y * (1.0 + taper * q.x)));
			if (rho >= 1.0) continue;
			body += 1.0 + rimGain * smoothstep(0.6, 1.0, rho);
			vec2 k = q - speckAt;
			speck += exp(-dot(k, k) / (2.0 * sigma * sigma));
		}
	}
	body /= 9.0;
	speck /= 9.0;
	if (body <= 0.0) discard;
	vec3 light = cellGain * brightness * (body * colour + speckGain * speck * mix(colour, vec3(1.0), speckWhite));
	outputColor = vec4(light, 1.0);
}
