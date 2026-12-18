// Tide pool: an organism's form, as stored in the species table (form,
// formPlan). One particle is one organism (docs/ORGANISMS.md, section 4).
// Mirrors OrganismForm.h, which documents the layout; change the two
// together. Include after species.glsl.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).

// The catalogue's organisms, in section 4's order
const uint OrganismColonialSphere = 0u;
const uint OrganismTwinJellyCell = 1u;
const uint OrganismLens = 2u;
const uint OrganismSpokedStar = 3u;
const uint OrganismGlassBurr = 4u;
const uint OrganismCiliatedSphere = 5u;
const uint OrganismFilament = 6u;
const uint OrganismCopepod = 7u;  // the animal
const uint NoOrganism = 15u;

// How an organism's own parts are joined in the drawing
const uint JointNone = 0u;
const uint JointEnvelope = 1u;
const uint JointThreads = 2u;

// The form's packed integers (formPlan.x)
uint organismOf(Species s) { return s.formPlan.x & 15u; }
uint jointOf(Species s)    { return (s.formPlan.x >> 4) & 3u; }
uint vacuolesOf(Species s) { return (s.formPlan.x >> 6) & 3u; }
bool isAnimal(Species s)   { return organismOf(s) == OrganismCopepod; }

// The form's continuous genes
float elongationOf(Species s)     { return s.form[0].x; }
float wallOf(Species s)           { return s.form[0].y; }
float jellyOf(Species s)          { return s.form[0].z; }
float granuleDensityOf(Species s) { return s.form[0].w; }
float pigmentShareOf(Species s)   { return s.form[1].x; }
float vesicleShareOf(Species s)   { return s.form[1].y; }
float nucleusSizeOf(Species s)    { return s.form[1].z; }
float sizeSpreadOf(Species s)     { return s.form[1].w; }
