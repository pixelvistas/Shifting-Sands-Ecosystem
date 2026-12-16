// Tide pool: the species table. Each species is a genome; a cell holds the
// slot of its species. Mirrors TidePool::Species (std430, 176 bytes).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).

const int GenomeVectorLength = 8;

struct Species {
	vec4 look;         // Oklab lightness, chroma, hue (radians); radius, mm
	vec4 surface[2];   // what the species presents to others
	vec4 receptor[2];  // what the species responds to
	vec4 motion;       // self-propelled speed (mm/s), heading persistence time (s), aspect, taper (drawing)
	vec4 metabolism;   // photosynthesis, upkeep (1/s), division energy, lifespan (s)
	vec4 traits;       // adhesion, mutation probability, -, alive (1) or free (0)
	vec4 jaw[2];       // concept 4: what the species can eat, matched against the eaten cell's surface
	vec4 diet;         // bite rate (E/s), assimilation (share kept), waste share, scavenging rate (E/s)
};

// Only the division pass (which founds species) and the retire pass write
// the table; they define SPECIES_WRITABLE before including this file.
#ifdef SPECIES_WRITABLE
layout(std430, binding = 8) buffer SpeciesTable { Species speciesTable[]; };
#else
layout(std430, binding = 8) readonly buffer SpeciesTable { Species speciesTable[]; };
#endif

// Free species slots (step 3c): the retire pass lists the slots of extinct
// species at the end of a frame (freeCount, freeSlot); during the next frame
// the division pass takes them in turn (taken, atomically) to found species.
#ifdef SPECIES_SLOTS
layout(std430, binding = 12) buffer SpeciesSlots { uint freeCount; uint taken; uint founded; uint retired; uint freeSlot[]; };
#endif

// Oklab (lightness, chroma, hue) -> linear sRGB, clamped to [0, 1], with Bjoern
// Ottosson's published Oklab matrices (the same as TidePool::oklabToLinearSrgb)
vec3 oklabLchToLinearSrgb(vec3 lch)
{
	float a = lch.y * cos(lch.z), b = lch.y * sin(lch.z);
	float l_ = lch.x + 0.3963377774 * a + 0.2158037573 * b;
	float m_ = lch.x - 0.1055613458 * a - 0.0638541728 * b;
	float s_ = lch.x - 0.0894841775 * a - 1.2914855480 * b;
	float l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
	return clamp(vec3(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
	                  -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
	                  -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s), 0.0, 1.0);
}

// How strongly a cell of species a is drawn to a cell of species b:
// a's receptor against b's surface, clamped to [-1, 1].
float affinity(uint a, uint b)
{
	return clamp(dot(speciesTable[a].receptor[0], speciesTable[b].surface[0])
	           + dot(speciesTable[a].receptor[1], speciesTable[b].surface[1]), -1.0, 1.0);
}

float speciesRadius(uint s) { return speciesTable[s].look.w; }

// How readily a cell of species a eats a touching cell of species b (0 to 1):
// a's jaw against b's surface. A species never eats its own cells.
float edibility(uint a, uint b)
{
	if (a == b) return 0.0;
	return clamp(dot(speciesTable[a].jaw[0], speciesTable[b].surface[0])
	           + dot(speciesTable[a].jaw[1], speciesTable[b].surface[1]), 0.0, 1.0);
}

// Rest length of a bond between two cells of one species, from its adhesion:
// tight species (adhesion 0.8 and more) rest where the two touch, looser ones
// up to 1.3 times the touching distance, so their bodies are open strands.
float bondRest(float adhesion, float touching)
{
	return touching * mix(1.3, 1.0, smoothstep(0.5, 0.8, adhesion));
}

// Satiety: a cell eats at its full bite rate up to its division energy, and
// less beyond it, stopping at 1.5 times the division energy. A cell that can
// divide does so at the division energy; satiety holds the others (on dry
// sand, or without a free grain) from eating without limit.
float hunger(float energy, float divisionEnergy)
{
	return 1.0 - smoothstep(1.0, 1.5, energy / max(divisionEnergy, 1e-6));
}
