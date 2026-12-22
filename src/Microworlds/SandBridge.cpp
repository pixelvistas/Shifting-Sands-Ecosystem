/***********************************************************************
SandBridge.cpp - the sandbox sent to the microworld program

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "SandBridge.h"

#include <cmath>
#include <cstring>

namespace {
// The frame's layout: microworld/src/sand.js
const uint32_t Magic = 0x544c4953u;   // 'SILT'
const uint16_t Version = 4, KindFrame = 1;
// per hand: id, tip x, y, tip height, palm x, y, radius, top height, touching, contact x, y, contact radius
const size_t HandFloats = 12;
const size_t HeadBytes = 40;

template <typename T> void put(std::vector<uint8_t>& out, size_t at, T v) { std::memcpy(out.data() + at, &v, sizeof(T)); }
}

void SandBridge::setup(int width, int height, int port)
{
	w = width;
	h = height;
	const size_t n = (size_t)w * h;
	avg.assign(n, 0.0f);
	floor.assign(n, 0.0f);
	pendingSince.assign(n, -1.0f);
	still.assign(n, 0.0f);
	lastRaw.assign(n, 0.0f);
	hand.assign(n, 0);
	primed = false;
	// GL_TEXTURE_2D, not openFrameworks' default rectangle texture: ImGui binds every image as
	// a 2D texture, and a rectangle texture's name bound there fails and leaves the font atlas bound
	{
		ofTextureData td;
		td.width = w;
		td.height = h;
		td.textureTarget = GL_TEXTURE_2D;
		td.glInternalFormat = GL_R32F;
		previewTex.allocate(td);
	}
	previewTex.setTextureMinMagFilter(GL_NEAREST, GL_NEAREST);
	previewTex.setSwizzle(GL_TEXTURE_SWIZZLE_G, GL_RED);   // one channel shown grey
	previewTex.setSwizzle(GL_TEXTURE_SWIZZLE_B, GL_RED);
	if (!server.start(port))
		ofLogWarning("SandBridge") << "could not listen on 127.0.0.1:" << port << ": " << server.lastError();
	else
		ofLogNotice("SandBridge") << "listening on ws://127.0.0.1:" << port;
}

void SandBridge::exit()
{
	server.stop();
}

void SandBridge::submit(const std::vector<float>& raw, float minMm, float maxMm, glm::vec2 extent, double now, bool detectHands)
{
	handsOn = detectHands;
	if (raw.size() != avg.size() || !(maxMm > minMm)) return;
	const float dt = primed ? (float)std::max(0.0, now - lastNow) : 0.0f;
	lastNow = now;
	filter(raw, now, dt);
	lastMin = minMm;
	lastMax = maxMm;
	if (lastSend < 0 || now - lastSend >= 1.0 / std::max(1.0f, params.rateHz) - 1e-3) {
		lastSend = now;
		send(minMm, maxMm, extent);
		updatePreview(minMm, maxMm);
	}
}

void SandBridge::filter(const std::vector<float>& raw, double now, float dt)
{
	const size_t n = avg.size();
	if (!primed) {
		// The first frame is the floor as it is (nothing to compare it with)
		for (size_t i = 0; i < n; ++i) {
			const float v = std::isfinite(raw[i]) ? raw[i] : 0.0f;
			avg[i] = floor[i] = lastRaw[i] = v;
		}
		primed = true;
		return;
	}
	// Hands: texels risen well above the floor (findHands lets a body of them that does not reach
	// the map's edge, and has been still long enough, be sand: a heap dropped from a hand)
	std::vector<uint8_t> core(n, 0);
	for (size_t i = 0; i < n; ++i) {
		if (!std::isfinite(raw[i])) continue;
		const bool steady = std::fabs(raw[i] - lastRaw[i]) < 2.0f * params.noiseMm;
		still[i] = steady ? still[i] + dt : 0.0f;
		lastRaw[i] = raw[i];
		if (handsOn && raw[i] - floor[i] > params.handRiseMm) core[i] = 1;
	}
	findHands(raw, core);
	const int m = std::max(0, params.handMargin);
	for (int y = 0; y < h; ++y)
		for (int x = 0; x < w; ++x) {
			uint8_t v = 0;
			for (int dy = -m; dy <= m && !v; ++dy)
				for (int dx = -m; dx <= m && !v; ++dx) {
					const int xx = x + dx, yy = y + dy;
					if (xx >= 0 && yy >= 0 && xx < w && yy < h) v = core[(size_t)yy * w + xx];
				}
			hand[(size_t)y * w + x] = v || label[(size_t)y * w + x] > 0;
		}
	// The floor: smoothed, and changed only by a difference that persists
	const float a = ofClamp(params.smoothing, 0.01f, 1.0f);
	for (size_t i = 0; i < n; ++i) {
		if (hand[i] || !std::isfinite(raw[i])) { pendingSince[i] = -1.0f; continue; }
		avg[i] += (raw[i] - avg[i]) * a;
		if (std::fabs(avg[i] - floor[i]) <= params.noiseMm) { pendingSince[i] = -1.0f; continue; }
		if (pendingSince[i] < 0.0f) pendingSince[i] = (float)now;
		else if (now - pendingSince[i] >= params.settleSeconds) { floor[i] = avg[i]; pendingSince[i] = -1.0f; }
	}
}

void SandBridge::send(float minMm, float maxMm, glm::vec2 extent)
{
	if (server.clients() == 0) return;
	const size_t n = floor.size();
	std::vector<Hand> all = found;
	if (testOn) {
		Hand t;
		t.id = -1;
		t.tip = t.palm = testAt;
		t.tipMm = testTouching ? 0.0f : 80.0f;
		t.topMm = testTouching ? 20.0f : 100.0f;
		t.radius = params.testHandSize;
		t.contact = testAt;
		t.contactRadius = testTouching ? 0.03f : 0.0f;
		all.push_back(t);
	}
	const size_t nh = std::min<size_t>(all.size(), 64);
	std::vector<uint8_t> out(HeadBytes + (n + nh * HandFloats) * 4);
	put(out, 0, Magic);
	put(out, 4, Version);
	put(out, 6, KindFrame);
	put(out, 8, (uint32_t)w);
	put(out, 12, (uint32_t)h);
	put(out, 16, extent.x);
	put(out, 20, extent.y);
	put(out, 24, params.water);
	put(out, 28, (uint32_t)nh);
	put(out, 32, sizeMm.x);  // the sandbox's real size (mm), 0 when unknown
	put(out, 36, sizeMm.y);
	const float inv = 1.0f / (maxMm - minMm);
	float* heights = reinterpret_cast<float*>(out.data() + HeadBytes);
	for (size_t i = 0; i < n; ++i) heights[i] = ofClamp((floor[i] - minMm) * inv, 0.0f, 1.0f);
	float* hs = reinterpret_cast<float*>(out.data() + HeadBytes + n * 4);
	for (size_t k = 0; k < nh; ++k) {
		const Hand& a = all[k];
		const bool touching = a.touching(params.touchMm);
		const float rec[HandFloats] = {(float)a.id, a.tip.x, a.tip.y, a.tipMm, a.palm.x, a.palm.y, a.radius, a.topMm,
		                               touching ? 1.0f : 0.0f, a.contact.x, a.contact.y, touching ? a.contactRadius : 0.0f};
		std::memcpy(hs + k * HandFloats, rec, sizeof rec);
	}
	server.publishBinary(std::move(out));
	++sent;
}

void SandBridge::updatePreview(float minMm, float maxMm)
{
	// The floor as the microworld sees it, with the water: below it dark blue-grey, above it sand
	// (a single channel: the ImGui window tints it), hands shown as holes.
	ofFloatPixels px;
	px.allocate(w, h, OF_PIXELS_GRAY);
	const float inv = 1.0f / (maxMm - minMm);
	for (size_t i = 0; i < floor.size(); ++i) {
		const float v = ofClamp((floor[i] - minMm) * inv, 0.0f, 1.0f);
		px[i] = hand[i] ? 0.0f : (v <= params.water ? 0.15f + 0.25f * v / std::max(1e-3f, params.water) : 0.45f + 0.55f * v);
	}
	previewTex.loadData(px);
}

void SandBridge::setTestHand(bool on, glm::vec2 at, bool touching)
{
	testOn = on;
	testAt = at;
	testTouching = touching;
}

void SandBridge::findHands(const std::vector<float>& raw, std::vector<uint8_t>& core)
{
	// Each body of hand texels (4-connected), grown out over the texels next to it that have risen
	// more than fingerMm, up to fingerTexels away: fingers lying on the sand are lower than a hand's
	// body but are hand all the same, and are held out of the floor with it.
	const size_t n = (size_t)w * h;
	label.assign(n, 0);
	std::vector<Hand> now;
	std::vector<int> queue, dist(n, 0);
	auto rise = [&](size_t i) { return std::isfinite(raw[i]) ? raw[i] - floor[i] : -1e9f; };
	int nextLabel = 1;
	for (size_t s = 0; s < n; ++s) {
		if (!core[s] || label[s]) continue;
		const int lab = nextLabel++;
		// the body
		std::vector<int> body{(int)s};
		label[s] = lab;
		for (size_t q = 0; q < body.size(); ++q) {
			const int i = body[q], x = i % w, y = i / w;
			const int nb[4][2] = {{x - 1, y}, {x + 1, y}, {x, y - 1}, {x, y + 1}};
			for (auto& p : nb) {
				if (p[0] < 0 || p[1] < 0 || p[0] >= w || p[1] >= h) continue;
				const int j = p[1] * w + p[0];
				if (core[j] && !label[j]) { label[j] = lab; body.push_back(j); }
			}
		}
		// An arm comes in over the sandbox's side: a body that reaches the map's edge is a hand however
		// still it is held. One that does not, still for handSettleSeconds, is sand after all.
		bool edgeBody = false, settled = true;
		for (int i : body) {
			const int x = i % w, y = i / w;
			edgeBody = edgeBody || x == 0 || y == 0 || x == w - 1 || y == h - 1;
			settled = settled && still[i] >= params.handSettleSeconds;
		}
		if ((int)body.size() < std::max(1, params.minHandTexels) || (!edgeBody && settled)) {
			for (int i : body) { label[i] = -1; core[i] = 0; }   // noise or sand: not a hand, not grown
			continue;
		}
		// the fingers
		std::vector<int> all = body;
		for (int i : body) dist[i] = 0;
		for (size_t q = 0; q < all.size(); ++q) {
			const int i = all[q], x = i % w, y = i / w;
			if (dist[i] >= params.fingerTexels) continue;
			const int nb[4][2] = {{x - 1, y}, {x + 1, y}, {x, y - 1}, {x, y + 1}};
			for (auto& p : nb) {
				if (p[0] < 0 || p[1] < 0 || p[0] >= w || p[1] >= h) continue;
				const int j = p[1] * w + p[0];
				if (label[j] || rise(j) <= params.fingerMm) continue;
				label[j] = lab;
				dist[j] = dist[i] + 1;
				all.push_back(j);
			}
		}
		// where the arm comes in: its texels on the map's edge, or else its highest texel
		glm::vec2 entry(0.0f);
		int edge = 0;
		for (int i : body) {
			const int x = i % w, y = i / w;
			if (x == 0 || y == 0 || x == w - 1 || y == h - 1) { entry += glm::vec2(x, y); ++edge; }
		}
		if (edge) entry /= (float)edge;
		else {
			int top = body[0];
			for (int i : body) if (rise(i) > rise(top)) top = i;
			entry = glm::vec2(top % w, top / w);
		}
		// the fingertip: the hand's texel farthest from it; its height: the lowest about it
		int tip = all[0];
		float farthest = -1.0f;
		for (int i : all) {
			const float d = glm::distance(glm::vec2(i % w, i / w), entry);
			if (d > farthest) { farthest = d; tip = i; }
		}
		const glm::vec2 tp(tip % w, tip / w);
		float tipMm = 1e9f;
		glm::vec2 palm(0.0f);
		float top = 0.0f;
		int nearCore = 0, nearAll = 0;
		const float palmTexels = 16.0f;   // about a hand's length on a 1 m sandbox mapped 160 texels across
		for (int i : all) {
			const glm::vec2 p(i % w, i / w);
			const float d = glm::distance(p, tp);
			if (d <= 3.0f) tipMm = std::min(tipMm, rise(i));
			if (d <= palmTexels) {
				++nearAll;
				if (core[i]) { palm += p; top += rise(i); ++nearCore; }
			}
		}
		// its contact with the sand: the texels of it lower than touchMm, as a disc of the same spread about their
		// centre (a uniform disc's radius is sqrt(2) times its points' root-mean-square distance from the centre)
		glm::vec2 cc(0.0f);
		int nc = 0;
		for (int i : all)
			if (rise(i) < params.touchMm) { cc += glm::vec2(i % w, i / w); ++nc; }
		float cr = 0.0f;
		if (nc) {
			cc /= (float)nc;
			float s2 = 0.0f;
			for (int i : all)
				if (rise(i) < params.touchMm) { const glm::vec2 d = glm::vec2(i % w, i / w) - cc; s2 += glm::dot(d, d); }
			cr = std::sqrt(2.0f * s2 / nc) + 0.5f;
		}
		Hand a;
		a.contact = nc ? (cc + 0.5f) / glm::vec2(w, h) : (tp + 0.5f) / glm::vec2(w, h);
		a.contactRadius = nc ? cr / w : 0.0f;
		a.tip = (tp + 0.5f) / glm::vec2(w, h);
		a.palm = nearCore ? (palm / (float)nearCore + 0.5f) / glm::vec2(w, h) : a.tip;
		a.tipMm = std::max(0.0f, tipMm);
		a.topMm = nearCore ? top / nearCore : a.tipMm;
		a.radius = std::sqrt(nearAll / 3.14159265f) / w;
		now.push_back(a);
	}
	for (size_t i = 0; i < n; ++i) if (label[i] < 0) label[i] = 0;
	// The same hand keeps its id from frame to frame: the nearest of the last frame's, if near enough
	std::vector<bool> used(found.size(), false);
	for (Hand& a : now) {
		int best = -1;
		float bd = 0.15f;
		for (size_t k = 0; k < found.size(); ++k) {
			const float d = glm::distance(a.palm, found[k].palm);
			if (!used[k] && d < bd) { bd = d; best = (int)k; }
		}
		if (best >= 0) { a.id = found[best].id; used[best] = true; }
		else a.id = nextHandId++;
	}
	found = std::move(now);
}
