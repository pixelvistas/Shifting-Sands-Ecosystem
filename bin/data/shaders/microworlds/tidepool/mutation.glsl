// Tide pool, step 3c: mutation. A new species is a copy of its parent species'
// genome with every trait (43) nudged by a normal draw, scaled by mutationSize.
// Its colour moves in proportion to the genome change: each trait k has a
// fixed direction w_k in Oklab (L, a, b), the same for every mutation, and the
// colour moves by colourDrift sum_k z_k w_k, where z_k is the trait's draw.
// Related genomes therefore have related colours, and a lineage's colour
// wanders as its genome does. Requires common.glsl and species.glsl (writable).
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).

uniform float mutationSize;  // scale of every trait's nudge (1: the defaults below)
uniform float colourDrift;   // Oklab distance per unit of summed trait draws

struct GenomeDraw {
	uint seed;
	uint trait;       // index of the next trait
	vec3 colourStep;  // sum_k z_k w_k
};

// The next trait's standard normal draw, adding its colour direction
float nextDraw(inout GenomeDraw g)
{
	float r1 = max(random01(g.seed, g.trait, 0x6d75u), 1e-7);
	float r2 = random01(g.seed, g.trait, 0x7461u);
	float z = sqrt(-2.0 * log(r1)) * cos(2.0 * PI * r2);
	// Fixed per trait: a direction in (L, a, b), lightness weighted by one half
	vec3 w = vec3(random01(g.trait, 0x636fu, 1u), random01(g.trait, 0x636fu, 2u), random01(g.trait, 0x636fu, 3u)) - 0.5;
	w = normalize(w + vec3(1e-4)) * vec3(0.5, 1.0, 1.0);
	g.colourStep += z * w;
	g.trait++;
	return z;
}

float nudgeFactor(inout GenomeDraw g, float sigma) { return exp(sigma * mutationSize * nextDraw(g)); }
float nudgeBy(inout GenomeDraw g, float sigma) { return sigma * mutationSize * nextDraw(g); }

Species mutate(Species p, uint seed)
{
	GenomeDraw g = GenomeDraw(seed, 0u, vec3(0.0));
	Species q = p;
	// Recognition: surface and receptor vectors
	for (int k = 0; k < 2; k++) {
		for (int c = 0; c < 4; c++) q.surface[k][c] += nudgeBy(g, 0.08);
		for (int c = 0; c < 4; c++) q.receptor[k][c] += nudgeBy(g, 0.08);
	}
	// Motion and shape
	q.motion.x *= nudgeFactor(g, 0.10);
	q.motion.y *= nudgeFactor(g, 0.10);
	q.motion.z = clamp(q.motion.z + nudgeBy(g, 0.08), 1.0, 2.5);
	q.motion.w = clamp(q.motion.w + nudgeBy(g, 0.03), 0.0, 0.4);
	// Size: upkeep and division energy scale with the cell's area
	float radius = clamp(p.look.w * nudgeFactor(g, 0.04), 1.5, 4.0);
	float areaRatio = (radius * radius) / (p.look.w * p.look.w);
	q.look.w = radius;
	// Metabolism
	q.metabolism.x = clamp(q.metabolism.x * nudgeFactor(g, 0.05), 0.1, 1.0);
	q.metabolism.y *= areaRatio * nudgeFactor(g, 0.05);
	q.metabolism.z *= areaRatio * nudgeFactor(g, 0.05);
	q.metabolism.w = clamp(q.metabolism.w * nudgeFactor(g, 0.08), 20.0, 300.0);
	// Adhesion and the mutation probability itself
	q.traits.x = clamp(q.traits.x + nudgeBy(g, 0.06), 0.0, 1.0);
	q.traits.y = clamp(q.traits.y * nudgeFactor(g, 0.10), 0.0, 0.05);
	// Diet (concept 4): jaw, bite rate, assimilation and waste shares,
	// scavenging rate. Bite and scavenging rates also take a small additive
	// nudge, so a species without them can acquire them.
	for (int k = 0; k < 2; k++) {
		for (int c = 0; c < 4; c++) q.jaw[k][c] += nudgeBy(g, 0.08);
	}
	q.diet.x = max(0.0, q.diet.x * nudgeFactor(g, 0.08) + nudgeBy(g, 0.5));
	q.diet.y = clamp(q.diet.y + nudgeBy(g, 0.03), 0.1, 0.9);
	q.diet.z = clamp(q.diet.z + nudgeBy(g, 0.02), 0.0, 0.95 - q.diet.y);
	q.diet.w = max(0.0, q.diet.w * nudgeFactor(g, 0.08) + nudgeBy(g, 0.5));
	q.traits.w = 1.0;  // alive
	// Colour: move in (L, a, b), then keep it in the vivid band of the palette
	vec2 ab = p.look.y * vec2(cos(p.look.z), sin(p.look.z)) + colourDrift * g.colourStep.yz;
	float L = clamp(p.look.x + colourDrift * g.colourStep.x, 0.55, 0.85);
	float C = clamp(length(ab), 0.06, 0.17);
	float hue = length(ab) > 1e-6 ? atan(ab.y, ab.x) : p.look.z;
	q.look.xyz = vec3(L, C, hue);
	return q;
}
