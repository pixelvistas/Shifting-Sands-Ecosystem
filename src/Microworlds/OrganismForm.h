/***********************************************************************
OrganismForm.h - the layout of a SILT organism's form

An organism is a species of cells and the bodies they build. Its form is
stored in three places:

  - per species, a block of the species table (TidePool::Species::form and
    formPlan, mirrored in organism.glsl): the outline, the proportions, the
    body-plan genes and the interior;
  - per cell, the growth word (TidePool::Particle::growth): where the cell
    stands in a tree body;
  - derived, never stored: the joint kind, how a bond between two cells is
    drawn, worked out from both species' genes (jointKind below and in
    organism.glsl; change the two together).

Layout only: nothing reads these genes yet. The outline family is an index
into SILT's outline set, which is empty until the families are defined
from the catalogue; NoOutline marks a species without one.

Per species (std430, 80 bytes):
  form[0]  outline variant u, outline variant v (0 to 1), wall (0 soft
           membrane to 1 mineral test), elongation (aspect at rest, area kept)
  form[1]  pace stretch (extra aspect per mm/s of swimming), bendiness
           (0 to 1), branch angle (radians), curl (radians per cell, signed)
  form[2]  tail odds (0 to 1), tail length (cells), jelly (0 to 1),
           granule density (per mm^2)
  form[3]  pigment share, vesicle share (0 to 1), nucleus size (share of
           the radius, 0: none), reserved
  formPlan.x  packed integers:
           bits  0-3   outline family (NoOutline: none)
           bits  4-5   growth: 0 single cell, 1 packed body, 2 tree
           bits  6-8   branching pattern: 0 alternate, 1 one-sided,
                       2 opposite, 3 forking, 4 zigzag
           bits  9-10  branch depth (orders that branch again, 0 to 3)
           bits 11-14  branch interval (cells along an axis, 0: none)
           bits 15-16  vacuoles (0 to 3)
  formPlan.yzw  reserved

Per cell, the growth word:
  bits  0-11  generation along its axis
  bits 12-13  turn it grew at: 0 straight, 1 left, 2 right
  bits 14-15  branch order (0 to 3)
The cell's mother is its bond0 (a tree's cells keep only that bond).

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include <cstdint>

namespace OrganismForm
{
	constexpr uint32_t NoOutline = 15u;
	constexpr uint32_t OutlineFamilies = 0u;  // SILT's outline set (empty for now)

	enum class Growth : uint32_t { Single = 0, Packed = 1, Tree = 2 };
	enum class Pattern : uint32_t { Alternate = 0, OneSided = 1, Opposite = 2, Forking = 3, Zigzag = 4 };

	struct Plan {
		uint32_t outline = NoOutline;
		Growth growth = Growth::Single;
		Pattern pattern = Pattern::Alternate;
		uint32_t depth = 0;     // 0 to 3
		uint32_t interval = 0;  // 0 to 15
		uint32_t vacuoles = 0;  // 0 to 3
	};

	inline uint32_t pack(const Plan& p)
	{
		return (p.outline & 15u) | (((uint32_t)p.growth & 3u) << 4) | (((uint32_t)p.pattern & 7u) << 6)
		     | ((p.depth & 3u) << 9) | ((p.interval & 15u) << 11) | ((p.vacuoles & 3u) << 15);
	}

	inline Plan unpack(uint32_t w)
	{
		Plan p;
		p.outline = w & 15u;
		p.growth = (Growth)((w >> 4) & 3u);
		p.pattern = (Pattern)((w >> 6) & 7u);
		p.depth = (w >> 9) & 3u;
		p.interval = (w >> 11) & 15u;
		p.vacuoles = (w >> 15) & 3u;
		return p;
	}

	// The per-cell growth word
	inline uint32_t packGrowth(uint32_t generation, uint32_t turn, uint32_t order)
	{
		return (generation & 0xfffu) | ((turn & 3u) << 12) | ((order & 3u) << 14);
	}
	inline uint32_t generationOf(uint32_t w) { return w & 0xfffu; }
	inline uint32_t turnOf(uint32_t w) { return (w >> 12) & 3u; }
	inline uint32_t orderOf(uint32_t w) { return (w >> 14) & 3u; }

	// How a bond is drawn. A visual choice only: bonds behave alike whatever their kind.
	enum class Joint : uint32_t {
		Wall = 0,    // tissue: the cells share a flat wall, drawn as one line
		Bridge = 1,  // a fine neck of cytoplasm between close cells
		Pad = 2,     // a small knot of gel where the ends of long cells meet
		Strand = 3,  // a tree's mother-to-daughter strand
		Stalk = 4,   // a beating tree's contractile stalk (reserved: SILT has no beat gene yet)
		Thread = 5,  // a glassy hair between loose cells with a mineral wall
		Net = 6,     // streaming strands between loose eaters
		Hull = 7,    // no line: one jelly envelope round the whole body
	};

	// The thresholds of the derivation (organism.glsl holds the same values)
	constexpr float WallFrom = 0.9f;      // tightness from which kin share walls
	constexpr float LooseUntil = 0.5f;    // tightness below which a body is loose
	constexpr float HullFrom = 0.5f;      // jelly gene from which a producer lives in a hull
	constexpr float ProducerFrom = 0.25f; // photosynthesis from which a species is a producer
	constexpr float LongFrom = 1.6f;      // elongation from which cells are long (pads)
	constexpr float MineralFrom = 0.5f;   // wall from which a loose body's joints are glass

	// Inputs of the derivation, read from the two species (a and b) of a bond
	struct JointGenes {
		// how far the lesser adhesion has closed the body toward tissue:
		// (min(adhesion a, adhesion b) - bonding adhesion) / (1 - bonding adhesion)
		float tightness;
		Growth growth;       // the keeping cell's species
		float jelly, photosynthesis, elongation, wall;
	};

	// In order: tissue shares walls; a tree's bonds are strands; a producer
	// with the jelly gene lives in a hull; long cells are glued at their ends;
	// a loose body's joints are glass for a mineral wall, streaming strands for
	// an eater; any other is a bridge.
	inline Joint jointKind(const JointGenes& g)
	{
		if (g.tightness >= WallFrom) return Joint::Wall;
		if (g.growth == Growth::Tree) return Joint::Strand;
		if (g.photosynthesis >= ProducerFrom && g.jelly >= HullFrom) return Joint::Hull;
		if (g.elongation >= LongFrom) return Joint::Pad;
		if (g.tightness < LooseUntil) {
			if (g.wall >= MineralFrom) return Joint::Thread;
			if (g.photosynthesis < ProducerFrom) return Joint::Net;
		}
		return Joint::Bridge;
	}
}
