// Tide pool: the species table. Each species is a genome; a cell holds the
// slot of its species. Mirrors TidePool::Species (std430, 128 bytes).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).

const int GenomeVectorLength = 8;

struct Species {
	vec4 look;         // Oklab lightness, chroma, hue (radians); radius, mm
	vec4 surface[2];   // what the species presents to others
	vec4 receptor[2];  // what the species responds to
	vec4 motion;       // self-propelled speed (mm/s), heading persistence time (s), -, -
	vec4 metabolism;   // photosynthesis, upkeep (1/s), division energy, lifespan (s)
	vec4 traits;       // adhesion, mutation probability, -, alive (1) or free (0)
};

layout(std430, binding = 8) readonly buffer SpeciesTable { Species speciesTable[]; };

// How strongly a cell of species a is drawn to a cell of species b:
// a's receptor against b's surface, clamped to [-1, 1].
float affinity(uint a, uint b)
{
	return clamp(dot(speciesTable[a].receptor[0], speciesTable[b].surface[0])
	           + dot(speciesTable[a].receptor[1], speciesTable[b].surface[1]), -1.0, 1.0);
}

float speciesRadius(uint s) { return speciesTable[s].look.w; }
