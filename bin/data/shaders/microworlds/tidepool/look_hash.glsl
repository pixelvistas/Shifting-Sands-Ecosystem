// Integer hash for the look's per-grain and per-cell randomness: Chris
// Wellons's "lowbias32" (public domain), and helpers mapping it to [0, 1).
uint lookHash(uint x)
{
	x ^= x >> 16;
	x *= 0x7feb352du;
	x ^= x >> 15;
	x *= 0x846ca68bu;
	x ^= x >> 16;
	return x;
}
float lookRandom(uint id, uint stream) { return float(lookHash(id * 0x9e3779b9u + stream * 0x632be5abu + 1u) >> 8) / 16777216.0; }
