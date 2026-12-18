/***********************************************************************
OrganismForm.h - the layout of a SILT organism's form

One particle is one organism, the unit of the catalogue (docs/ORGANISMS.md,
section 4). A colonial sphere's cells, a spoked star's spokes and a twin
cell's two halves are drawn parts of one organism, not simulated cells.
Mats and lacy clusters come from organisms bonded together.

An organism's form is stored per species, in a block of the species table
(TidePool::Species::form and formPlan, mirrored in organism.glsl; change
the two together):

  form[0]  elongation (length over width at rest, area kept; 1 round),
           wall (0 soft membrane to 1 mineral test), jelly (0 to 1),
           granule density (per mm^2)
  form[1]  pigment share, vesicle share (0 to 1), nucleus size (share of
           the radius, 0: none), size spread (each organism drawn at
           R (1 +- spread), within its catalogue range)
  formPlan.x  packed integers:
           bits 0-3  organism: the catalogue's eight, in section 4's order
                     (Organism below); NoOrganism for none
           bits 4-5  joint: how the organism's own parts are joined in
                     the drawing, from its catalogue entry (Joint below)
           bits 6-7  vacuoles (0 to 3)
  formPlan.yzw  reserved

The renderer reads the organism and the genes from catalogue step 3 on.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include <cstdint>

namespace OrganismForm
{
	// The catalogue's organisms (docs/ORGANISMS.md, section 4), in its order
	enum class Organism : uint32_t {
		ColonialSphere = 0,
		TwinJellyCell = 1,
		Lens = 2,
		SpokedStar = 3,
		GlassBurr = 4,
		CiliatedSphere = 5,
		Filament = 6,
		Copepod = 7,  // the animal: a fixed body plan, not grown from cells
	};
	constexpr uint32_t Organisms = 8u;
	constexpr uint32_t NoOrganism = 15u;
	constexpr bool isAnimal(Organism o) { return o == Organism::Copepod; }

	inline const char* organismName(uint32_t organism)
	{
		static const char* const names[Organisms] = {"colonial sphere", "twin jelly cell", "lens", "spoked star",
		                                             "glass burr", "ciliated sphere", "filament", "copepod"};
		return organism < Organisms ? names[organism] : "-";
	}

	// How an organism's own parts are joined in the drawing, from its
	// catalogue entry. Bonds between organisms are a separate matter.
	enum class Joint : uint32_t {
		None = 0,      // nothing drawn (the colonial sphere's bridges leave only the even spacing)
		Envelope = 1,  // one jelly envelope round the parts (the twin jelly cell)
		Threads = 2,   // glassy threads (the spoked star's spokes)
	};

	// Each organism's joint, as its catalogue entry gives it
	constexpr Joint catalogueJoint(Organism o)
	{
		return o == Organism::TwinJellyCell ? Joint::Envelope
		     : o == Organism::SpokedStar ? Joint::Threads
		     : Joint::None;
	}

	struct Plan {
		uint32_t organism = NoOrganism;
		Joint joint = Joint::None;
		uint32_t vacuoles = 0;  // 0 to 3
	};

	inline uint32_t pack(const Plan& p)
	{
		return (p.organism & 15u) | (((uint32_t)p.joint & 3u) << 4) | ((p.vacuoles & 3u) << 6);
	}

	inline Plan unpack(uint32_t w)
	{
		Plan p;
		p.organism = w & 15u;
		p.joint = (Joint)((w >> 4) & 3u);
		p.vacuoles = (w >> 6) & 3u;
		return p;
	}

	inline Plan cataloguePlan(Organism o, uint32_t vacuoles = 0)
	{
		Plan p;
		p.organism = (uint32_t)o;
		p.joint = catalogueJoint(o);
		p.vacuoles = vacuoles;
		return p;
	}
}
