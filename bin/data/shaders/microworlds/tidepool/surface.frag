// Tide-pool look, fields: the water surface height h_s (mm).
//   h_s = depthScale (R - mean R)                  depth's deviation from its local mean
//       + rippleMm min(|u| / rippleSpeed, 2) N(x, t)  ripples, growing with the water speed
//       + wet waveMm sum_i a_i sin(k_i . x - w_i t + p_i)   optional slow wave spectrum
// N is smooth value noise in two octaves (cells of 6 and 3 mm) evolving in time;
// the waves are a fixed procedural spectrum (wavelengths 12 to 40 mm, periods
// 2.5 to 6 s), chosen for a slow shimmer in calm pools, not from a dispersion
// relation. wet eases from 0 below the shoreline level to 1 a little inside it.
// Output: (h_s, wet, R, |u|).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430
#pragma include "look_hash.glsl"

uniform sampler2D depth;       // (R, R u.x, R u.y, -)
uniform sampler2D meanDepth;   // the same, blurred
uniform vec2 fieldSize;
uniform float texelMm;
uniform float time;
uniform float depthScaleMm;
uniform float rippleMm;
uniform float rippleSpeed;
uniform float waveMm;
uniform float shoreLevel;
out vec4 outputColor;

const float PI = 3.14159265358979;

float lattice(ivec3 c)
{
	return lookRandom(uint(c.x) * 73856093u ^ uint(c.y) * 19349663u, uint(c.z) + 7u) * 2.0 - 1.0;
}

// Value noise on a cubic lattice with smooth (quintic) interpolation, in [-1, 1]
float valueNoise(vec3 p)
{
	ivec3 c = ivec3(floor(p));
	vec3 f = fract(p);
	vec3 s = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	float n000 = lattice(c), n100 = lattice(c + ivec3(1, 0, 0));
	float n010 = lattice(c + ivec3(0, 1, 0)), n110 = lattice(c + ivec3(1, 1, 0));
	float n001 = lattice(c + ivec3(0, 0, 1)), n101 = lattice(c + ivec3(1, 0, 1));
	float n011 = lattice(c + ivec3(0, 1, 1)), n111 = lattice(c + ivec3(1, 1, 1));
	float x00 = mix(n000, n100, s.x), x10 = mix(n010, n110, s.x);
	float x01 = mix(n001, n101, s.x), x11 = mix(n011, n111, s.x);
	return mix(mix(x00, x10, s.y), mix(x01, x11, s.y), s.z);
}

void main()
{
	vec2 uv = gl_FragCoord.xy / fieldSize;
	vec4 d = texture(depth, uv);
	float R = d.x;
	float meanR = texture(meanDepth, uv).x;
	vec2 u = R > 1e-4 ? d.yz / R : vec2(0.0);
	float speed = length(u);
	float wet = smoothstep(shoreLevel, shoreLevel + 0.4, R);
	vec2 xMm = gl_FragCoord.xy * texelMm;

	float hs = depthScaleMm * (R - meanR);
	float ripples = 0.67 * valueNoise(vec3(xMm / 6.0, time * 1.3)) + 0.33 * valueNoise(vec3(xMm / 3.0, time * 2.1 + 17.0));
	hs += rippleMm * min(speed / rippleSpeed, 2.0) * ripples;

	float waves = 0.0;
	for (int i = 0; i < 5; i++) {
		float wavelength = 12.0 * pow(40.0 / 12.0, float(i) / 4.0);
		float period = 2.5 + 3.5 * lookRandom(uint(i), 31u);
		float angle = 2.0 * PI * lookRandom(uint(i), 37u);
		float phase = 2.0 * PI * lookRandom(uint(i), 41u);
		vec2 k = (2.0 * PI / wavelength) * vec2(cos(angle), sin(angle));
		waves += sqrt(wavelength / 40.0) * sin(dot(k, xMm) - 2.0 * PI * time / period + phase);
	}
	hs += wet * waveMm * waves / 5.0;

	outputColor = vec4(hs, wet, R, speed);
}
