// Tide pool: data layout and helpers shared by the SPH compute passes.
// Units: millimetres, seconds; mass in particle-mass units (m = 1 by default).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).

// One water particle (std430, 32 bytes). Mirrors TidePool::Particle.
struct Particle {
	vec2 pos;        // mm, domain coordinates
	vec2 vel;        // mm/s
	float mass;      // particle-mass units
	float density;   // mass per mm^2 (2D number density times mass)
	float pressure;  // stiffness * max(0, density - restDensity)
	uint id;         // emission index (stable across sorting)
};

// Unsorted particle state (input of the grid build; output of integration)
layout(std430, binding = 0) buffer ParticlesA { Particle pa[]; };
// Particles in grid-cell order (input of density and forces)
layout(std430, binding = 1) buffer ParticlesB { Particle pb[]; };
// Particles per cell
layout(std430, binding = 2) buffer CellCount { uint cellCount[]; };
// Exclusive prefix sum of cellCount; cellStart[numCells] = numParticles
layout(std430, binding = 3) buffer CellStart { uint cellStart[]; };
// Per unsorted particle: (cell index, rank within the cell)
layout(std430, binding = 4) buffer CellRank { uvec2 cellRank[]; };
// Per sorted slot: index of the unsorted particle that occupies it
layout(std430, binding = 5) buffer SortedIndex { uint sortedIndex[]; };
// Per-step statistics: maxima as float bits (non-negative floats order as
// uints), the sum of particle speeds rounded to whole mm/s, and the steepest
// terrain slope |grad H| under any particle
layout(std430, binding = 6) buffer Stats { uint maxSpeedBits; uint maxDensityBits; uint speedSum; uint maxSlopeBits; };

uniform uint numParticles;
uniform vec4 domainMm;     // x, y, width, height
uniform ivec2 gridSize;    // cells in x and y; cell size = smoothingLength
uniform float smoothingLength;

const float PI = 3.14159265358979;

ivec2 cellCoord(vec2 pos)
{
	ivec2 c = ivec2(floor((pos - domainMm.xy) / smoothingLength));
	return clamp(c, ivec2(0), gridSize - 1);
}

uint cellIndex(ivec2 c)
{
	return uint(c.y * gridSize.x + c.x);
}

// 2D kernels, support radius h (normalised over the disc of radius h)
// Poly6:  W(r) = 4 / (pi h^8) (h^2 - r^2)^3
float poly6(float r2, float h)
{
	float d = h * h - r2;
	return d > 0.0 ? 4.0 / (PI * pow(h, 8.0)) * d * d * d : 0.0;
}

// Spiky: W(r) = 10 / (pi h^5) (h - r)^3;  grad W = -30 / (pi h^5) (h - r)^2 r/|r|
vec2 spikyGradient(vec2 r, float dist, float h)
{
	float d = h - dist;
	return (-30.0 / (PI * pow(h, 5.0)) * d * d / dist) * r;
}
