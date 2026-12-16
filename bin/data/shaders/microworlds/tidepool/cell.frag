// Tide pool look: a cell's body. An offset p (pixels) from the centre is
// taken to body coordinates q = toBody p / (s R) (the unit disc; cell.vert
// gives the stretch and the area-restoring swell s), with the taper
// narrowing the front: rho = |(q.x, q.y (1 + taper q.x))|.
// Outline as a signed distance D (units of R, negative inside):
//   body:     (rho - 1) s w, with w the half-width across the heading
//             (a conservative distance scale for the stretched disc);
//   contacts: for each neighbour that presses, the half-plane beyond its
//             meeting line, x = (p / R) . n - meet, joined to the body by a
//             smooth maximum of radius giveWay * press, so the outline gives
//             way only on that side, flattest where it presses hardest;
//   D = smooth maximum of the body and every contact's half-plane.
// Then:
//   inside (D < 0):  colour (1 + rim (1 - smoothstep(0, 0.4 w, -D)))
//   speck:  speckGain exp(-|q - 0.4 e|^2 / (2 sigma^2)) times the colour
//           mixed toward white by speckWhite, e a per-cell direction,
//           sigma = speckSize (at least 0.35 px / R)
// times the brightness from the cell's state (cell.vert),
// averaged over a 3 x 3 grid of samples in the pixel, so a disc a few
// pixels across is drawn with its area-weighted light (no flicker as it moves).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430
#pragma include "cell_form.glsl"

uniform float cellGain;
uniform float rimGain;
uniform float speckGain;
uniform float speckSize;
uniform float speckWhite;
uniform float giveWay;     // rounding of the outline where it meets a neighbour, per unit of press

flat in vec3 colour;
flat in float radiusPx;
flat in float spritePx;
flat in vec2 speckDir;
flat in float brightness;
flat in mat2 toBody;
flat in float taper;
flat in float swell;
flat in float halfWidth;
flat in uint contact[MaxContacts];
out vec4 outputColor;

// Smooth maximum of a and b, rounding the corner within k of it (k > 0)
float smoothMax(float a, float b, float k)
{
	float h = max(k - abs(a - b), 0.0) / k;
	return max(a, b) + 0.25 * k * h * h;
}

void main()
{
	// Unpacked once per fragment
	vec2 dir[MaxContacts];
	float meet[MaxContacts], soft[MaxContacts];
	int n = 0;
	for (uint k = 0u; k < MaxContacts; k++) {
		if (contact[k] == 0u) continue;
		float press;
		bool kin;
		unpackContact(contact[k], dir[n], meet[n], press, kin);
		soft[n] = max(giveWay * press, 0.02);
		n++;
	}

	vec2 centre = (gl_PointCoord - 0.5) * spritePx;  // this pixel's centre, from the disc centre
	vec2 speckAt = 0.4 * speckDir;                    // body coordinates
	float sigma = max(speckSize, 0.35 / radiusPx);    // body coordinates
	float body = 0.0, speck = 0.0;
	for (int j = -1; j <= 1; j++) {
		for (int i = -1; i <= 1; i++) {
			vec2 p = (centre + vec2(float(i), float(j)) / 3.0) / radiusPx;  // units of R
			vec2 q = toBody * p / swell;
			float rho = length(vec2(q.x, q.y * (1.0 + taper * q.x)));
			float D = (rho - 1.0) * swell * halfWidth;
			for (int k = 0; k < n; k++) D = smoothMax(D, dot(p, dir[k]) - meet[k], soft[k]);
			if (D >= 0.0) continue;
			body += 1.0 + rimGain * (1.0 - smoothstep(0.0, 0.4 * halfWidth, -D));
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
