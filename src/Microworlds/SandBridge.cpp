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
const uint16_t Version = 1, KindFrame = 1;
const size_t HeadBytes = 32;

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

void SandBridge::submit(const std::vector<float>& raw, float minMm, float maxMm, glm::vec2 extent, double now)
{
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
	// Hands: texels risen well above the floor, unless they have been still long enough to be sand
	std::vector<uint8_t> core(n, 0);
	for (size_t i = 0; i < n; ++i) {
		if (!std::isfinite(raw[i])) continue;
		const bool steady = std::fabs(raw[i] - lastRaw[i]) < 2.0f * params.noiseMm;
		still[i] = steady ? still[i] + dt : 0.0f;
		lastRaw[i] = raw[i];
		if (raw[i] - floor[i] > params.handRiseMm && still[i] < params.handSettleSeconds) core[i] = 1;
	}
	const int m = std::max(0, params.handMargin);
	for (int y = 0; y < h; ++y)
		for (int x = 0; x < w; ++x) {
			uint8_t v = 0;
			for (int dy = -m; dy <= m && !v; ++dy)
				for (int dx = -m; dx <= m && !v; ++dx) {
					const int xx = x + dx, yy = y + dy;
					if (xx >= 0 && yy >= 0 && xx < w && yy < h) v = core[(size_t)yy * w + xx];
				}
			hand[(size_t)y * w + x] = v;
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
	std::vector<uint8_t> out(HeadBytes + n * 4);
	put(out, 0, Magic);
	put(out, 4, Version);
	put(out, 6, KindFrame);
	put(out, 8, (uint32_t)w);
	put(out, 12, (uint32_t)h);
	put(out, 16, extent.x);
	put(out, 20, extent.y);
	put(out, 24, params.water);
	put(out, 28, (uint32_t)0);  // hands: none yet
	const float inv = 1.0f / (maxMm - minMm);
	float* heights = reinterpret_cast<float*>(out.data() + HeadBytes);
	for (size_t i = 0; i < n; ++i) heights[i] = ofClamp((floor[i] - minMm) * inv, 0.0f, 1.0f);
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
