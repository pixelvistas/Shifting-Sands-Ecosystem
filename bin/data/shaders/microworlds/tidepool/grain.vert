// Tide-pool look, scene: one silt grain (a cluster of grains, drawn as one
// mineral chip). Non-silt particles are placed outside the clip volume.
//
// Chip model (unit radius, x right, y down as in the domain, z towards the
// viewer): a low pyramid over an irregular polygon of n = 4..7 corners
// P_k (radii 0.8..1.15) with its apex A off centre at height 0.3..0.6. Facet
// k is the triangle (A, P_k, P_k+1); its normal N_k = normalize((P_k+1 - P_k)
// x (A - P_k)). Light comes from one fixed direction shared by the scene;
// a facet's shade is
//   albedo max(N.L, 0) + glint max(N.H, 0)^24 + rocking spark max(N.H, 0)^160
// with H the half vector between L and the view (0, 0, 1). A rocking grain
// tilts all its normals by r(t) = 0.45 (sin(2 pi t / T1 + p1), sin(2 pi t / T2 + p2)),
// periods about the rocking period (shorter while suspended).
// Everything is times the caustic light at the grain and the scattering gain.
//
// Point mode: the chip's light is its facets' area-weighted mean shade times
// its area; below about a pixel the grain is a Gaussian of sigma 0.6 px with
// that total, centred on the exact position, so it does not flicker as it
// crosses the pixel grid. Between a chip radius of 1 and 2 px the two blend.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).
#version 430
#pragma include "look_hash.glsl"

uniform sampler2D light;   // (I, wet, R, |u|), domain space
uniform vec4 domain;       // x, y, width, height (mm)
uniform float pxPerMm;
uniform float grainMm;
uniform float time;
uniform float grainGain;
uniform float glintGain;
uniform float sparkShare;
uniform float sparkGain;
uniform float rockSuspended;
uniform float rockDeposited;
layout(location = 0) in vec2 position;
layout(location = 5) in uint flags;
layout(location = 6) in uint id;

flat out uint grainId;
flat out int sides;
flat out float baseAngle;
flat out vec3 apex;
flat out float albedo;
flat out vec2 rock;
flat out float sparkWeight;
flat out float radiusPx;
flat out float chipMix;
flat out float pointAmplitude;
flat out float lightGain;
flat out float spriteSize;

const float PI = 3.14159265358979;
const vec3 ToLight = vec3(-0.45, -0.55, 0.70);
const float PointSigma = 0.6;

vec2 corner(uint grain, int n, float angle0, int k)
{
	float a = angle0 + 2.0 * PI * float(k) / float(n);
	return (0.8 + 0.35 * lookRandom(grain, 100u + uint(k))) * vec2(cos(a), sin(a));
}

void main()
{
	grainId = id;
	sides = 4;
	baseAngle = 0.0;
	apex = vec3(0.0);
	albedo = 0.0;
	rock = vec2(0.0);
	sparkWeight = 0.0;
	radiusPx = 0.0;
	chipMix = 0.0;
	pointAmplitude = 0.0;
	lightGain = 0.0;
	spriteSize = 1.0;
	if ((flags & 0xffu) != 1u) {
		gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
		gl_PointSize = 1.0;
		return;
	}
	bool deposited = (flags & 0x100u) != 0u;
	vec2 uv = (position - domain.xy) / domain.zw;
	gl_Position = vec4(uv.x * 2.0 - 1.0, 1.0 - 2.0 * uv.y, 0.0, 1.0);

	int n = 4 + int(lookRandom(id, 1u) * 4.0);
	float angle0 = 2.0 * PI * lookRandom(id, 2u);
	vec3 top = vec3(0.5 * (vec2(lookRandom(id, 3u), lookRandom(id, 4u)) - 0.5), 0.3 + 0.3 * lookRandom(id, 5u));
	float reflectance = 0.65 + 0.35 * lookRandom(id, 6u);
	float spark = lookRandom(id, 7u) < sparkShare ? 1.0 : 0.0;
	float period = (deposited ? rockDeposited : rockSuspended) * (0.7 + 0.7 * lookRandom(id, 8u));
	vec2 tilt = spark * 0.45 * vec2(sin(2.0 * PI * time / period + 2.0 * PI * lookRandom(id, 9u)),
	                                sin(2.0 * PI * time / (1.37 * period) + 2.0 * PI * lookRandom(id, 10u)));
	float radius = 0.5 * grainMm * pxPerMm;

	// The chip's mean shade (area weighted) times its area, for the point mode
	vec3 L = normalize(ToLight);
	vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
	float shadeSum = 0.0;
	for (int k = 0; k < n; k++) {
		vec2 a = corner(id, n, angle0, k), b = corner(id, n, angle0, (k + 1) % n);
		vec3 normal = normalize(cross(vec3(b - a, 0.0), top - vec3(a, 0.0)));
		if (normal.z < 0.0) normal = -normal;
		normal = normalize(normal + vec3(tilt, 0.0));
		float nh = max(dot(normal, H), 0.0);
		float shade = reflectance * max(dot(normal, L), 0.0) + glintGain * pow(nh, 24.0) + spark * sparkGain * pow(nh, 160.0);
		float triangleArea = 0.5 * abs((a.x - top.x) * (b.y - top.y) - (b.x - top.x) * (a.y - top.y));
		shadeSum += triangleArea * shade;
	}
	float energy = shadeSum * radius * radius;  // sum of shade x area, in px^2

	sides = n;
	baseAngle = angle0;
	apex = top;
	albedo = reflectance;
	rock = tilt;
	sparkWeight = spark;
	radiusPx = radius;
	chipMix = smoothstep(1.0, 2.0, radius);
	pointAmplitude = energy / (2.0 * PI * PointSigma * PointSigma);
	lightGain = grainGain * texture(light, uv).x;
	float chipSize = chipMix > 0.0 ? 2.0 * 1.2 * radius + 2.0 : 0.0;
	float pointSize = chipMix < 1.0 ? ceil(6.0 * PointSigma) + 1.0 : 0.0;
	spriteSize = max(chipSize, pointSize);
	gl_PointSize = spriteSize;
}
