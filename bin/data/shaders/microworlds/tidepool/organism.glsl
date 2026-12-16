// Tide pool: an organism's form, as stored in the species table (form,
// formPlan) and in each cell's growth word. Mirrors OrganismForm.h, which
// documents the layout; change the two together. Layout only: nothing reads
// these genes yet. Include after species.glsl.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).

const uint NoOutline = 15u;

const uint GrowthSingle = 0u;
const uint GrowthPacked = 1u;
const uint GrowthTree = 2u;

// The form's packed integers (formPlan.x)
uint outlineOf(Species s)  { return s.formPlan.x & 15u; }
uint growthOf(Species s)   { return (s.formPlan.x >> 4) & 3u; }
uint patternOf(Species s)  { return (s.formPlan.x >> 6) & 7u; }
uint depthOf(Species s)    { return (s.formPlan.x >> 9) & 3u; }
uint intervalOf(Species s) { return (s.formPlan.x >> 11) & 15u; }
uint vacuolesOf(Species s) { return (s.formPlan.x >> 15) & 3u; }

// The form's continuous genes
vec2 outlineVariantOf(Species s) { return s.form[0].xy; }
float wallOf(Species s)          { return s.form[0].z; }
float elongationOf(Species s)    { return s.form[0].w; }
float paceStretchOf(Species s)   { return s.form[1].x; }
float bendinessOf(Species s)     { return s.form[1].y; }
float branchAngleOf(Species s)   { return s.form[1].z; }
float curlOf(Species s)          { return s.form[1].w; }
vec2 tailOf(Species s)           { return s.form[2].xy; }  // odds, length (cells)
float jellyOf(Species s)         { return s.form[2].z; }
float granuleDensityOf(Species s){ return s.form[2].w; }
float pigmentShareOf(Species s)  { return s.form[3].x; }
float vesicleShareOf(Species s)  { return s.form[3].y; }
float nucleusSizeOf(Species s)   { return s.form[3].z; }

// The per-cell growth word
uint packGrowth(uint generation, uint turn, uint order) { return (generation & 0xfffu) | ((turn & 3u) << 12) | ((order & 3u) << 14); }
uint generationOf(uint w) { return w & 0xfffu; }
uint turnOf(uint w)       { return (w >> 12) & 3u; }
uint orderOf(uint w)      { return (w >> 14) & 3u; }

// Joint kinds: how a bond is drawn (a visual choice only)
const uint JointWall = 0u;    // tissue: one shared flat wall
const uint JointBridge = 1u;  // a fine neck between close cells
const uint JointPad = 2u;     // a knot of gel where the ends of long cells meet
const uint JointStrand = 3u;  // a tree's mother-to-daughter strand
const uint JointStalk = 4u;   // a beating tree's stalk (reserved: no beat gene yet)
const uint JointThread = 5u;  // a glassy hair between loose cells with a mineral wall
const uint JointNet = 6u;     // streaming strands between loose eaters
const uint JointHull = 7u;    // one jelly envelope round the whole body

const float JointWallFrom = 0.9;
const float JointLooseUntil = 0.5;
const float JointHullFrom = 0.5;
const float JointProducerFrom = 0.25;
const float JointLongFrom = 1.6;
const float JointMineralFrom = 0.5;

// The joint kind of a bond kept by a cell of species a to one of species b.
// tightness: how far the lesser adhesion has closed the body toward tissue,
// (min(adhesion a, adhesion b) - bonding adhesion) / (1 - bonding adhesion).
uint jointKind(Species a, Species b, float bondingAdhesion)
{
	float tightness = (min(a.traits.x, b.traits.x) - bondingAdhesion) / max(1.0 - bondingAdhesion, 1e-6);
	if (tightness >= JointWallFrom) return JointWall;
	if (growthOf(a) == GrowthTree) return JointStrand;
	if (a.metabolism.x >= JointProducerFrom && jellyOf(a) >= JointHullFrom) return JointHull;
	if (elongationOf(a) >= JointLongFrom) return JointPad;
	if (tightness < JointLooseUntil) {
		if (wallOf(a) >= JointMineralFrom) return JointThread;
		if (a.metabolism.x < JointProducerFrom) return JointNet;
	}
	return JointBridge;
}
