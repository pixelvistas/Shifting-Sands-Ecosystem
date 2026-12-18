// Tide pool look: the catalogue's organisms in the detail tier (docs/ORGANISMS.md,
// section 4; drawing rule 1, r >= 6 px), after silt_organisms_draft6.png
// zoomed in. Included by cell.frag; needs look_hash.glsl.
//
// Coordinates: p is the pixel's position in the organism's own frame, x along
// its heading (the front), y across, in units of its larger semi-axis A, so
// the outline of a round organism is the unit circle and that of an elongated
// one reaches x = +-1 and y = +-B/A.
//
// Light: every part is drawn as a normalised profile times a level in units of
// the organism's colours (Colours below), and cell.frag multiplies the sum by
// the cell gain. Lines and dots narrower than the smallest spot are drawn at
// the smallest spot with their light lowered by the ratio of the widths or
// areas (rule 2), so fine hairs and granules do not glow when small.
//
// Colours (rules 3 to 5, 7, section 3): P the pigment, P2 the second cell type
// (12 degrees further in hue, 0.06 darker), G the cool grey of the same
// luminance, O the resolved outline (45 % colour), W the wall (the pigment
// 60 % toward the cool grey). Granules take P, but one in twelve is warm gold
// and one in twelve cool blue.
//
// Nothing here is noise: the parts are placed by the organism's id hash, so
// each organism keeps its own pattern as it moves.
// This file is part of SILT, a fork of the Magic Sand, distributed under the
// GNU General Public License, version 2 or later (see COPYING).

struct Colours { vec3 P, P2, G, O, W; };

float drawSpot = 0.01;      // the smallest spot, in units of A (set by cell.frag)
float drawPixVar = 1e-4;    // a pixel's variance, in units of A^2 (set by cell.frag)
float drawPx = 0.1;         // one pixel, in units of A (set by cell.frag)

const float TwoPi = 6.2831853;

float lum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 atLum(vec3 tint, float l) { return tint * l / max(lum(tint), 1e-6); }
vec3 whiteOf(vec3 c) { return vec3(lum(c)); }

// A line of half-width w at distance d, light per unit length proportional to w
float lineAt(float d, float w)
{
	float s = max(w, drawSpot);
	float v = s * s + drawPixVar;
	return (w / sqrt(v)) * exp(-0.5 * d * d / v);
}

// A dot of radius r at c, light proportional to r^2
float dotAt(vec2 p, vec2 c, float r)
{
	float s = max(r, drawSpot);
	float v = s * s + drawPixVar;
	vec2 q = p - c;
	return (r * r / v) * exp(-0.5 * dot(q, q) / v);
}

// Inside a signed distance, antialiased over a pixel
float inside(float sdf) { return clamp(0.5 - sdf / drawPx, 0.0, 1.0); }
// Inside with a soft edge of width s
float insideSoft(float sdf, float s) { return 1.0 - smoothstep(-s, s, sdf); }

float segment(vec2 p, vec2 a, vec2 b)
{
	vec2 pa = p - a, ba = b - a;
	float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0);
	return length(pa - ba * h);
}

float rnd(uint id, uint k) { return lookRandom(id, 100u + k); }

vec3 granuleTint(Colours c, float h)
{
	if (h < 1.0 / 12.0) return atLum(vec3(1.0, 0.72, 0.32), lum(c.P));   // warm gold
	if (h < 2.0 / 12.0) return atLum(vec3(0.45, 0.68, 1.0), lum(c.P));   // cool blue
	return c.P;
}

vec2 rot(vec2 v, float a) { float cs = cos(a), sn = sin(a); return vec2(cs * v.x - sn * v.y, sn * v.x + cs * v.y); }

// Granules on a jittered grid of the given spacing, present with odds, inside
// whatever mask the caller applies; returns colour
vec3 granules(vec2 p, Colours c, uint id, float spacing, float radius, float odds, float steep)
{
	vec3 sum = vec3(0.0);
	vec2 cell = floor(p / spacing);
	for (int j = -1; j <= 1; j++) {
		for (int i = -1; i <= 1; i++) {
			vec2 g = cell + vec2(i, j);
			uint key = id ^ (uint(int(g.x) + 4096) * 73856093u) ^ (uint(int(g.y) + 4096) * 19349663u);
			if (lookRandom(key, 1u) > odds) continue;
			vec2 at = (g + vec2(lookRandom(key, 2u), lookRandom(key, 3u))) * spacing;
			float b = steep > 0.0 ? 0.08 + 2.0 * pow(lookRandom(key, 4u), steep) : 0.6 + 0.4 * lookRandom(key, 4u);
			sum += b * dotAt(p, at, radius) * granuleTint(c, lookRandom(key, 5u));
		}
	}
	return sum;
}

// 0: colonial sphere. A thin wall with a double row of points at the rim, a
// dark interior seen through a lattice of tiny cells (denser toward the rim,
// where the shell is seen edge-on), and 3 to 9 bright daughter colonies.
vec3 drawColonialSphere(vec2 p, Colours c, uint id)
{
	float r = length(p);
	vec3 col = inside(r - 1.0) * 0.16 * c.P;
	col += lineAt(r - 1.0, 0.012) * 1.1 * c.O + lineAt(r - 1.0, 0.04) * 0.12 * c.O;
	// The rim's double row
	float th = atan(p.y, p.x);
	for (int row = 0; row < 2; row++) {
		float rr = row == 0 ? 0.972 : 0.935;
		float n = floor(TwoPi * rr / 0.042);
		float offset = 0.5 * float(row);
		float a = (floor(th / TwoPi * n - offset + 0.5) + offset) * TwoPi / n;
		col += dotAt(p, rr * vec2(cos(a), sin(a)), 0.010) * 0.9 * mix(c.P, c.W, 0.3);
	}
	// The shell's lattice of cells (rows offset by half a step)
	float s = 0.058;
	vec2 cell = floor(vec2(p.x / s, p.y / (0.866 * s)));
	for (int j = -1; j <= 1; j++) {
		for (int i = -1; i <= 1; i++) {
			vec2 g = cell + vec2(i, j);
			vec2 at = vec2((g.x + 0.5 * mod(g.y, 2.0)) * s, g.y * 0.866 * s);
			uint key = id ^ (uint(int(g.x) + 4096) * 73856093u) ^ (uint(int(g.y) + 4096) * 19349663u);
			at += (vec2(lookRandom(key, 2u), lookRandom(key, 3u)) - 0.5) * 0.25 * s;
			float ra = length(at);
			if (ra > 0.92) continue;
			float b = 0.3 + 0.7 * smoothstep(0.35, 0.92, ra);
			col += b * dotAt(p, at, 0.0085) * mix(c.P, c.W, 0.35);
		}
	}
	// Daughter colonies: bright pigmented discs with a faint dot pattern,
	// some soft as if out of focus, some of the second cell type
	int n = 3 + int(rnd(id, 0u) * 6.99);
	for (int k = 0; k < 9; k++) {
		if (k >= n) break;
		uint kk = uint(k) * 8u;
		float a = TwoPi * rnd(id, 1u + kk);
		vec2 at = 0.56 * sqrt(rnd(id, 2u + kk)) * vec2(cos(a), sin(a));
		float rd = 0.11 + 0.06 * rnd(id, 3u + kk);
		float soft = rnd(id, 4u + kk) < 0.3 ? 0.05 : 0.012;
		vec3 dc = rnd(id, 5u + kk) < 0.2 ? c.P2 : c.P;
		float m = insideSoft(length(p - at) - rd, soft);
		float pattern = 0.85 + 0.15 * cos(TwoPi * p.x / 0.03) * cos(TwoPi * p.y / 0.03);
		col += m * 0.95 * pattern * dc + lineAt(length(p - at) - rd, 0.01) * 0.25 * dc;
	}
	return col;
}

// Smooth minimum (polynomial)
float smoothMin(float a, float b, float k)
{
	float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
	return mix(b, a, h) - k * h * (1.0 - h);
}

// 1: twin jelly cell. Two cells joined at a waist, a straight wall between
// them, fine granules in the pigment, all in one jelly envelope with a faint
// halo beyond it (its joint: the envelope).
vec3 drawTwinJellyCell(vec2 p, Colours c, uint id, float halfWidth)
{
	float rho = 0.94 * halfWidth;
	float cx = 0.9 - rho;
	float body = smoothMin(length(p - vec2(cx, 0.0)) - rho, length(p + vec2(cx, 0.0)) - rho, 0.3);
	float envelope = body - 0.11;
	vec3 col = inside(body) * 0.3 * c.P;
	col += inside(body + 0.02) * granules(p, c, id, 0.034, 0.0065, 0.55, 0.0) * 0.7;
	col += lineAt(body, 0.012) * 1.5 * c.O;
	col += lineAt(p.x, 0.007) * inside(body + 0.04) * 0.8 * c.W;
	// The envelope: its edge, the jelly inside it and the halo beyond
	col += lineAt(envelope, 0.03) * 0.3 * c.W;
	col += inside(envelope) * (1.0 - inside(body)) * 0.07 * c.W;
	col += (1.0 - inside(envelope)) * exp(-max(envelope, 0.0) / 0.05) * 0.08 * c.W;
	return col;
}

// 2: lens. A rigid pointed ellipse with blunt tips, a very bright wall with
// colour fringes (warm outside, green inside), translucent pigment with
// cross-striations, a bright line along the axis broken at the middle, and a
// dark band across the middle with a bright central point.
vec3 drawLens(vec2 p, Colours c, float halfWidth)
{
	float x = clamp(p.x, -1.0, 1.0);
	float w = halfWidth * (1.0 - x * x) + 0.012;
	float slope = 2.0 * halfWidth * abs(x);
	float sdf = (abs(p.y) - w) / sqrt(1.0 + slope * slope);
	sdf = max(sdf, abs(p.x) - 1.0);
	float band = smoothstep(0.03, 0.07, abs(p.x));
	float striae = 0.8 + 0.2 * cos(TwoPi * p.x * 30.0);
	vec3 col = inside(sdf) * 0.5 * striae * (0.3 + 0.7 * band) * c.P;
	col += lineAt(p.y, 0.006) * smoothstep(0.05, 0.09, abs(p.x)) * (1.0 - smoothstep(0.82, 0.92, abs(p.x))) * 0.9 * c.W;
	col += dotAt(p, vec2(0.0), 0.018) * 1.2 * mix(c.W, whiteOf(c.P), 0.5);
	col += lineAt(sdf, 0.010) * 1.5 * c.O;
	col += lineAt(sdf - 0.02, 0.007) * 0.35 * atLum(vec3(1.0, 0.62, 0.32), lum(c.O));
	col += lineAt(sdf + 0.02, 0.007) * 0.3 * atLum(vec3(0.5, 1.0, 0.55), lum(c.O));
	return col;
}

// 3: spoked star. Eight to twelve fine spokes (its joint: glassy threads) from
// a bright centre, a bead midway along each and a brighter bead at the tip,
// and a faint web between the spokes at mid length.
vec3 drawSpokedStar(vec2 p, Colours c, uint id)
{
	int n = 8 + int(rnd(id, 0u) * 4.99);
	float a0 = TwoPi * rnd(id, 1u);
	vec3 white = mix(c.P, whiteOf(c.P), 0.75);
	vec3 col = dotAt(p, vec2(0.0), 0.09) * 2.2 * white + dotAt(p, vec2(0.0), 0.2) * 0.25 * c.P;
	vec2 firstMid = vec2(0.0), prevMid = vec2(0.0);
	for (int k = 0; k < 12; k++) {
		if (k >= n) break;
		float a = a0 + TwoPi * float(k) / float(n) + 0.15 * (rnd(id, 2u + uint(k)) - 0.5);
		vec2 d = vec2(cos(a), sin(a));
		float len = 0.86 + 0.1 * rnd(id, 20u + uint(k));
		col += lineAt(segment(p, 0.08 * d, len * d), 0.0065) * 0.9 * c.P;
		vec2 mid = 0.47 * len * d;
		col += dotAt(p, mid, 0.02) * 1.0 * c.P;
		col += dotAt(p, len * d, 0.03) * 1.7 * mix(c.P, white, 0.3);
		if (k > 0) col += lineAt(segment(p, prevMid, mid), 0.004) * 0.35 * c.P;
		else firstMid = mid;
		prevMid = mid;
	}
	col += lineAt(segment(p, prevMid, firstMid), 0.004) * 0.35 * c.P;
	return col;
}

// 4: glass burr. A lobed translucent shell (nine lobes) with short soft spines,
// a glassy mesh shading, and a glowing white core with faint rays.
vec3 drawGlassBurr(vec2 p, Colours c, uint id)
{
	float r = length(p);
	float th = atan(p.y, p.x);
	float phase = TwoPi * rnd(id, 0u);
	float shell = 0.68 * (1.0 + 0.09 * cos(9.0 * th + phase));
	float sdf = (r - shell) * 0.95;
	float mesh = 0.5 + 0.5 * cos(17.0 * p.x + 2.5 * sin(8.0 * p.y + phase)) * cos(17.0 * p.y + 2.5 * sin(8.0 * p.x));
	vec3 col = inside(sdf) * c.P * (0.22 + 0.18 * mesh) * (0.6 + 0.7 * smoothstep(0.25, 0.68, r));
	col += lineAt(sdf, 0.03) * 0.75 * c.O;
	// Spines: the nearest of 30, from the shell outward
	float m = 30.0;
	float k = floor((th - phase) / TwoPi * m + 0.5);
	for (int j = -1; j <= 1; j++) {
		float kk = k + float(j);
		uint key = uint(int(kk) + 64);
		float a = phase + kk * TwoPi / m + 0.08 * (rnd(id, 30u + key % 64u) - 0.5);
		vec2 d = vec2(cos(a), sin(a));
		float base = 0.68 * (1.0 + 0.09 * cos(9.0 * a + phase)) - 0.02;
		float len = 0.16 + 0.14 * rnd(id, 100u + key % 64u);
		float along = dot(p, d) - base;
		float across = dot(p, vec2(-d.y, d.x));
		float t = clamp(along / len, 0.0, 1.0);
		float on = step(0.0, along) * step(along, len);
		col += on * lineAt(across, 0.014 * (1.0 - 0.6 * t)) * (1.0 - t) * 0.8 * c.P;
	}
	// The glowing core and its rays
	vec3 white = mix(c.P, whiteOf(c.P), 0.85);
	col += dotAt(p, vec2(0.0), 0.08) * 2.6 * white + dotAt(p, vec2(0.0), 0.22) * 0.45 * white;
	float rays = 8.0;
	float rk = floor((th - phase) / TwoPi * rays + 0.5);
	float ra = phase + rk * TwoPi / rays;
	float across = dot(p, vec2(-sin(ra), cos(ra)));
	col += step(0.0, dot(p, vec2(cos(ra), sin(ra)))) * lineAt(across, 0.005) * (1.0 - smoothstep(0.0, 0.62, r)) * 0.7 * white;
	return col;
}

// 5: ciliated sphere (an eater). A hairline membrane brighter on the lit
// side, a fringe of short curved hairs, a clear interior with an off-centre
// granular mass (most specks faint, a few near white), two or three
// ring-shaped vacuoles and sparse dust.
vec3 drawCiliatedSphere(vec2 p, Colours c, uint id, vec2 lightDir, uint vacuoles)
{
	float r = length(p);
	vec2 n = p / max(r, 1e-5);
	float lit = max(dot(n, lightDir), 0.0);
	vec3 col = inside(r - 1.0) * c.G * 0.1 * (1.0 + 1.2 * max(dot(p, lightDir), 0.0));
	col += lineAt(r - 1.0, 0.009) * (0.9 + 0.9 * lit) * c.O;
	// Hairs: the nearest of 72, each curving as it leaves the membrane
	float th = atan(p.y, p.x);
	float t = r - 1.0;
	if (t > -0.01 && t < 0.24) {
		float m = 72.0;
		float curve = 0.9;
		float k = floor((th - curve * t) / TwoPi * m + 0.5);
		for (int j = -1; j <= 1; j++) {
			float kk = k + float(j);
			uint key = uint(int(kk) + 128) % 128u;
			float a = kk * TwoPi / m + 0.05 * (rnd(id, 10u + key) - 0.5) + curve * t;
			float len = 0.12 + 0.08 * rnd(id, 140u + key);
			float dth = th - a;
			dth = dth - TwoPi * floor(dth / TwoPi + 0.5);
			float on = step(0.0, t) * (1.0 - smoothstep(0.75 * len, len, t));
			col += on * lineAt(dth * r, 0.0045) * 1.0 * c.O;
		}
	}
	float within = inside(r - 0.98);
	// The granular mass (specks drawn steeply)
	vec2 mass = vec2(0.28, -0.06);
	float massR = 0.3;
	col += within * insideSoft(length(p - mass) - massR, 0.04) * granules(p, c, id, 0.028, 0.008, 0.85, 6.0);
	// Vacuoles: rings
	for (uint k = 0u; k < 3u; k++) {
		if (k >= max(vacuoles, 2u)) break;
		vec2 at = vec2(-0.42 + 0.14 * float(k), 0.03 + 0.02 * float(k));
		col += lineAt(length(p - at) - 0.085, 0.01) * 0.9 * c.O;
	}
	// Sparse dust
	col += within * granules(p + vec2(3.7), c, id ^ 0x5bd1e995u, 0.09, 0.0055, 0.25, 0.0) * 0.5;
	return col;
}

// 6: filament (an eater). A long, gently bending body tapering to a point at
// the front, rounded at the back, with a bright double wall, a dim interior
// and a faint central line.
vec3 drawFilament(vec2 p, Colours c, uint id, float halfWidth)
{
	float amp = 0.05 + 0.06 * rnd(id, 0u);
	float phase = TwoPi * rnd(id, 1u);
	float x = clamp(p.x, -1.0, 1.0);
	float yc = amp * sin(2.2 * x + phase);
	float slope = 2.2 * amp * cos(2.2 * x + phase);
	float w = halfWidth * pow(clamp((1.0 - x) / 0.45, 0.0, 1.0), 0.8) * sqrt(clamp((x + 1.0) / (1.5 * halfWidth), 0.0, 1.0));
	float across = (p.y - yc) / sqrt(1.0 + slope * slope);
	float sdf = max(abs(across) - w, abs(p.x) - 1.0);
	vec3 col = inside(sdf) * 0.14 * c.G;
	col += inside(sdf + 0.3 * w) * lineAt(across, 0.004) * 0.35 * c.O;
	col += lineAt(sdf, 0.008) * 1.1 * c.O + lineAt(sdf + 0.35 * w, 0.005) * 0.45 * c.O;
	return col;
}

// Ellipse signed distance (first order)
float ellipseSdf(vec2 p, vec2 centre, vec2 semi)
{
	vec2 q = (p - centre) / semi;
	float k = length(q);
	vec2 grad = (p - centre) / (semi * semi * max(k, 1e-4));
	return (k - 1.0) / max(length(grad), 1e-4);
}

// 7: copepod, the animal: a see-through egg-shaped front body with faint
// segment lines, an orange gut and a rose eye at the front; four narrowing
// tail segments ending in two short forks with long fine bristles; four pairs
// of short legs; two long jointed antennae with bristles at the tips, spread
// wide at rest and swept back along the body mid hop (sweep 0 to 1).
vec3 drawCopepod(vec2 p, Colours c, float sweep)
{
	vec2 q = vec2(p.x, abs(p.y));  // the body is symmetric
	vec3 col = vec3(0.0);
	float body = ellipseSdf(p, vec2(0.22, 0.0), vec2(0.42, 0.27));
	col += inside(body) * 0.1 * c.O + lineAt(body, 0.01) * 1.0 * c.O;
	for (int k = 0; k < 4; k++) {
		float xs = 0.0 + 0.13 * float(k);
		col += lineAt(p.x - xs, 0.005) * inside(body + 0.03) * 0.3 * c.O;
	}
	float gut = ellipseSdf(p, vec2(0.18, 0.0), vec2(0.27, 0.12));
	col += insideSoft(gut, 0.03) * 0.75 * c.P;
	col += dotAt(q, vec2(0.58, 0.05), 0.028) * 1.4 * atLum(vec3(0.85, 0.22, 0.38), 1.2 * lum(c.P));
	// The tail: four narrowing segments, two forks, long bristles
	for (int k = 0; k < 4; k++) {
		vec2 at = vec2(-0.26 - 0.11 * float(k), 0.0);
		float rr = 0.07 - 0.008 * float(k);
		float d = length(p - at) - rr;
		col += lineAt(d, 0.008) * 0.85 * c.O + inside(d) * 0.12 * c.O;
	}
	col += lineAt(segment(q, vec2(-0.62, 0.0), vec2(-0.72, 0.06)), 0.006) * 0.9 * c.O;
	col += lineAt(segment(q, vec2(-0.72, 0.06), vec2(-1.0, 0.17)), 0.0035) * 0.6 * c.O;
	col += lineAt(segment(q, vec2(-0.72, 0.06), vec2(-0.99, 0.06)), 0.0035) * 0.6 * c.O;
	// Legs
	for (int k = 0; k < 4; k++) {
		float xk = 0.3 - 0.12 * float(k);
		col += lineAt(segment(q, vec2(xk, 0.22), vec2(xk - 0.07, 0.35)), 0.006) * 0.7 * c.O;
	}
	// Antennae: base, two joints and the tip, from spread to swept back
	vec2 a0 = vec2(0.6, 0.07);
	vec2 a1 = mix(vec2(0.56, 0.45), vec2(0.45, 0.2), sweep);
	vec2 a2 = mix(vec2(0.28, 0.8), vec2(0.0, 0.29), sweep);
	vec2 a3 = mix(vec2(-0.18, 0.95), vec2(-0.45, 0.33), sweep);
	col += (lineAt(segment(q, a0, a1), 0.006) + lineAt(segment(q, a1, a2), 0.005) + lineAt(segment(q, a2, a3), 0.004)) * 0.9 * c.O;
	col += (dotAt(q, a1, 0.012) + dotAt(q, a2, 0.01)) * 0.8 * c.O;
	vec2 dir = normalize(a3 - a2);
	for (int k = -1; k <= 1; k++) {
		vec2 b = rot(dir, 0.5 * float(k));
		col += lineAt(segment(q, a3, a3 + 0.08 * b), 0.003) * 0.6 * c.O;
	}
	return col;
}

// How far each organism's drawing reaches beyond its outline, in units of A
// (for the sprite's size)
float drawExtent(uint organism)
{
	if (organism == 1u) return 1.25;  // the envelope's halo
	if (organism == 5u) return 1.25;  // hairs
	if (organism == 7u) return 1.1;   // antennae and bristles
	return 1.08;
}

vec3 drawOrganism(uint organism, vec2 p, Colours c, uint id, float halfWidth, vec2 lightDir, uint vacuoles, float sweep)
{
	if (organism == 0u) return drawColonialSphere(p, c, id);
	if (organism == 1u) return drawTwinJellyCell(p, c, id, halfWidth);
	if (organism == 2u) return drawLens(p, c, halfWidth);
	if (organism == 3u) return drawSpokedStar(p, c, id);
	if (organism == 4u) return drawGlassBurr(p, c, id);
	if (organism == 5u) return drawCiliatedSphere(p, c, id, lightDir, vacuoles);
	if (organism == 6u) return drawFilament(p, c, id, halfWidth);
	return drawCopepod(p, c, sweep);
}
