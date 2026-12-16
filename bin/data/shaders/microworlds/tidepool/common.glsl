// Tide pool: data layout and helpers shared by the SPH compute passes.
// Units: millimetres, seconds; mass in particle-mass units (m = 1 by default).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).

// One particle of any element (std430, 88 bytes). Mirrors TidePool::Particle.
struct Particle {
	vec2 pos;            // mm, domain coordinates
	vec2 vel;            // mm/s
	float mass;          // particle-mass units
	float density;       // water: mass per mm^2 (2D number density times mass)
	float pressure;      // water: stiffness * max(0, density - restDensity)
	uint id;             // emission index (stable across sorting)
	uint flags;          // element (bits 0-7) and state bits
	float stillTime;     // silt: time the local water has been slower than the deposition speed, s; cell: time on dry sand (drying), s
	float waterFraction; // silt: share of the kernel support covered by water (Shepard sum)
	float waterSpeed;    // silt: speed of the interpolated local water velocity, mm/s
	vec2 drift;          // silt: turbulent drift velocity (Ornstein-Uhlenbeck), mm/s; cell: squeeze (xx - yy, 2 xy) of the pressing tensor
	uint species;        // cell: slot in the species table
	float energy;        // cell: stored energy (step 3b)
	float age;           // cell: s
	float heading;       // cell: direction of self-propulsion, radians
	uint bond0;          // cell: id of a cell this one keeps a bond to (NoBond: none)
	uint bond1;          // cell: id of a second kept bond
	float waste;         // cell: undigested energy held until it is dropped as detritus (concept 4)
	float spare;         // (padding)
};
const uint NoBond = 0xffffffffu;

const uint ElementMask = 0xffu;
const uint ElementWater = 0u;
const uint ElementSilt = 1u;
const uint ElementCell = 2u;
const uint StateDeposited = 0x100u;  // silt: resting on the bed
const uint StateOrganic = 0x200u;    // silt: detritus, a grain carrying organic energy (concept 4)

uint elementOf(Particle p) { return p.flags & ElementMask; }
bool isWater(Particle p) { return elementOf(p) == ElementWater; }
bool isDeposited(Particle p) { return (p.flags & StateDeposited) != 0u; }
bool isCell(Particle p) { return elementOf(p) == ElementCell; }
bool isOrganic(Particle p) { return (p.flags & StateOrganic) != 0u; }
// cell: how many bonds it had at the end of the last step (kept and held by
// others), in bits 16-23
const uint BondDegreeShift = 16u;
const uint BondDegreeMask = 0xff0000u;
uint bondDegreeOf(Particle p) { return (p.flags & BondDegreeMask) >> BondDegreeShift; }

// Bond lists (step 2 revision), rebuilt every substep in grid order (the index
// of pb): for the cell at grid index j, entries j*BondStride +
//   0, 1   the grid index of the partner its bond0 / bond1 names, once that
//          partner has listed it as a keeper (NoBond otherwise);
//   2      how many cells keep a bond to it (may exceed MaxKeepers; read
//          min(count, MaxKeepers));
//   3..8   the grid indices of those keepers.
// The gather pass clears them; bond_back.comp fills them.
const uint BondStride = 10u;
const uint MaxKeepers = 6u;
layout(std430, binding = 13) buffer BondLists { uint bondList[]; };

// Unsorted particle state (input of the grid build; output of integration)
layout(std430, binding = 0) buffer ParticlesA { Particle pa[]; };
// Particles in grid-cell order (input of density and forces)
layout(std430, binding = 1) buffer ParticlesB { Particle pb[]; };
// The neighbour grid (cell size h) is built as a counting sort over bins: one
// bin per (grid cell, element), bin = 3 cell + element, so each grid cell holds
// its water, then its silt, then its cells.
// Particles per bin
layout(std430, binding = 2) buffer BinCount { uint binCount[]; };
// Exclusive prefix sum of binCount; binStart[numBins] = numParticles
layout(std430, binding = 3) buffer BinStart { uint binStart[]; };
// Per unsorted particle: (bin, rank of its atomic increment within the bin)
layout(std430, binding = 4) buffer BinRank { uvec2 binRank[]; };
// Per slot: the particle placed there by its atomic rank (order not reproducible)
layout(std430, binding = 5) buffer SortedIndex { uint sortedIndex[]; };
// Per slot: the particle in reproducible order, ascending index within each bin
layout(std430, binding = 7) buffer OrderedIndex { uint orderedIndex[]; };
// Per-step statistics of the water: maxima as float bits (non-negative floats
// order as uints), the sum of particle speeds rounded to whole mm/s, and the
// steepest terrain slope |grad H| under any water particle; and the numbers of
// suspended and deposited silt grains
layout(std430, binding = 6) buffer Stats {
	uint maxSpeedBits; uint maxDensityBits; uint speedSum; uint maxSlopeBits;
	uint suspendedCount; uint depositedCount;
	uint maxCellCount;  // particles in the fullest grid cell
};
// Life (step 3b): births and deaths over the frame, and the census of each
// species, counted after the frame's last substep. Cleared by the CPU at the
// start of each frame.
// The census also counts the cells with at least one bond and the bond ends
// (twice the number of bonds), from the bond degree each cell recorded.
// It also counts the detritus grains (organic silt).
layout(std430, binding = 9) buffer Life { uint births; uint deaths; uint bondedCells; uint bondEnds; uint organicGrains; uint spareCount; uint population[]; };
// Per particle slot: the slot + 1 of the cell that claimed this silt grain for
// a division in the current substep (0: unclaimed). Cleared by count.comp.
layout(std430, binding = 10) buffer GrainClaim { uint grainClaim[]; };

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

uint binOf(uint cell, uint element) { return 3u * cell + element; }
// Slot ranges of a grid cell c (cell-ordered particles):
//   water [waterBegin, siltBegin), silt [siltBegin, cellsBegin), cells [cellsBegin, gridCellEnd)
uint waterBegin(uint c) { return binStart[3u * c]; }
uint siltBegin(uint c) { return binStart[3u * c + 1u]; }
uint cellsBegin(uint c) { return binStart[3u * c + 2u]; }
uint gridCellEnd(uint c) { return binStart[3u * c + 3u]; }

// 2D kernels, support radius h (normalised over the disc of radius h)
// Poly6:  W(r) = 4 / (pi h^8) (h^2 - r^2)^3
float poly6(float r2, float h)
{
	float d = h * h - r2;
	return d > 0.0 ? 4.0 / (PI * pow(h, 8.0)) * d * d * d : 0.0;
}

// Poly6 gradient: grad W = -24 / (pi h^8) (h^2 - r^2)^2 r
vec2 poly6Gradient(vec2 r, float r2, float h)
{
	float d = h * h - r2;
	return d > 0.0 ? (-24.0 / (PI * pow(h, 8.0)) * d * d) * r : vec2(0.0);
}

// Spiky: W(r) = 10 / (pi h^5) (h - r)^3;  grad W = -30 / (pi h^5) (h - r)^2 r/|r|
vec2 spikyGradient(vec2 r, float dist, float h)
{
	float d = h - dist;
	return (-30.0 / (PI * pow(h, 5.0)) * d * d / dist) * r;
}

// Counter-based random numbers (PCG hash): a function of a particle's id and
// the step index, so a run is reproducible and independent of particle order.
uint pcgHash(uint v)
{
	uint state = v * 747796405u + 2891336453u;
	uint word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
	return (word >> 22u) ^ word;
}

float random01(uint a, uint b, uint stream)
{
	return float(pcgHash(a ^ pcgHash(b ^ pcgHash(stream))) >> 8) * (1.0 / 16777216.0);
}
