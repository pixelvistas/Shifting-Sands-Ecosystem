/***********************************************************************
TestTerrain.cpp - see TestTerrain.h

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "TestTerrain.h"
#include "Microworld.h"

#include <random>

namespace
{
	// Freshly levelled sand: its mean height, about a third of the way up the range
	float const LevelMm = 100.0f;
	// Natural unevenness: many broad, shallow bumps and dips of a few millimetres
	int const UnevenCount = 60;
	float const UnevenMm = 2.5f;          // each bump's height, up or down, at most
	float const UnevenSigmaMinMm = 25.0f;
	float const UnevenSigmaMaxMm = 80.0f;
	// A few very low rises: just above the default water (the median plus 10 mm), they are the few patches of land
	int const RiseCount = 4;
	float const RiseMinMm = 13.0f;
	float const RiseMaxMm = 19.0f;
	float const RiseSigmaMinMm = 45.0f;
	float const RiseSigmaMaxMm = 80.0f;
	// The same sandbox every time
	unsigned const Seed = 20261219u;
}

void TestTerrain::setup(const ofRectangle& domainMm, float texelMm)
{
	domain = domainMm;
	float const W = domain.width, H = domain.height;

	std::mt19937 rng(Seed);
	auto uni = [&](float a, float b) { return std::uniform_real_distribution<float>(a, b)(rng); };
	bumps.clear();
	for (int k = 0; k < UnevenCount; k++)
		bumps.push_back({{uni(0, W), uni(0, H)}, uni(UnevenSigmaMinMm, UnevenSigmaMaxMm), uni(-UnevenMm, UnevenMm)});
	for (int k = 0; k < RiseCount; k++)
		bumps.push_back({{uni(0.12f * W, 0.88f * W), uni(0.15f * H, 0.85f * H)}, uni(RiseSigmaMinMm, RiseSigmaMaxMm), uni(RiseMinMm, RiseMaxMm)});

	nx = (int)std::ceil(W / texelMm);
	ny = (int)std::ceil(H / texelMm);
	pixels.allocate(nx, ny, 1);

	ofTextureData td;
	td.textureTarget = GL_TEXTURE_2D;
	td.glInternalFormat = GL_R32F;
	td.width = nx;
	td.height = ny;
	td.tex_w = nx;
	td.tex_h = ny;
	tex.allocate(td);
	tex.setTextureMinMagFilter(GL_LINEAR, GL_LINEAR);
	tex.setTextureWrap(GL_CLAMP_TO_EDGE, GL_CLAMP_TO_EDGE);
	reset();

	shader.load("shaders/microworlds/terrainGrey.vert", "shaders/microworlds/terrainGrey.frag");

	quad.clear();
	quad.setMode(OF_PRIMITIVE_TRIANGLE_STRIP);
	quad.addVertex({0, 0, 0}); quad.addTexCoord({0, 0});
	quad.addVertex({1, 0, 0}); quad.addTexCoord({1, 0});
	quad.addVertex({0, 1, 0}); quad.addTexCoord({0, 1});
	quad.addVertex({1, 1, 0}); quad.addTexCoord({1, 1});

	ofLogNotice("TestTerrain") << "height field " << nx << " x " << ny << " texels, " << texelMm << " mm per texel";
}

float TestTerrain::untouchedAt(float x, float y) const
{
	float h = LevelMm;
	for (const Bump& b : bumps) {
		glm::vec2 const d = glm::vec2(x, y) - b.c;
		h += b.heightMm * std::exp(-glm::dot(d, d) / (2 * b.sigma * b.sigma));
	}
	return ofClamp(h, Microworlds::MinHeightMm, Microworlds::MaxHeightMm);
}

void TestTerrain::reset()
{
	for (int j = 0; j < ny; j++)
		for (int i = 0; i < nx; i++)
			pixels[(size_t)j * nx + i] = untouchedAt((i + 0.5f) * domain.width / nx, (j + 0.5f) * domain.height / ny);
	upload();
}

float TestTerrain::heightAt(float x, float y) const
{
	if (nx == 0 || ny == 0) return Microworlds::MinHeightMm;
	// texel centres sit at (i + 0.5) texels
	float const fx = ofClamp(x / domain.width * nx - 0.5f, 0.0f, nx - 1.0f);
	float const fy = ofClamp(y / domain.height * ny - 0.5f, 0.0f, ny - 1.0f);
	int const i0 = (int)fx, j0 = (int)fy;
	int const i1 = std::min(i0 + 1, nx - 1), j1 = std::min(j0 + 1, ny - 1);
	float const tx = fx - i0, ty = fy - j0;
	auto at = [&](int i, int j) { return pixels[(size_t)j * nx + i]; };
	return ofLerp(ofLerp(at(i0, j0), at(i1, j0), tx), ofLerp(at(i0, j1), at(i1, j1), tx), ty);
}

void TestTerrain::sculpt(float x, float y, float radiusMm, float deltaMm)
{
	if (nx == 0 || ny == 0 || radiusMm <= 0) return;
	float const tw = domain.width / nx, th = domain.height / ny;
	int const i0 = std::max(0, (int)std::floor((x - radiusMm) / tw)), i1 = std::min(nx - 1, (int)std::ceil((x + radiusMm) / tw));
	int const j0 = std::max(0, (int)std::floor((y - radiusMm) / th)), j1 = std::min(ny - 1, (int)std::ceil((y + radiusMm) / th));
	for (int j = j0; j <= j1; j++)
		for (int i = i0; i <= i1; i++) {
			float const r = glm::length(glm::vec2((i + 0.5f) * tw - x, (j + 0.5f) * th - y)) / radiusMm;
			if (r >= 1) continue;
			// a soft brush: a raised cosine, full at the centre and flat at the rim
			float const w = 0.5f + 0.5f * std::cos(glm::pi<float>() * r);
			float& h = pixels[(size_t)j * nx + i];
			h = ofClamp(h + deltaMm * w, Microworlds::MinHeightMm, Microworlds::MaxHeightMm);
		}
	upload();
}

void TestTerrain::upload()
{
	tex.loadData(pixels);
	rev++;
}

void TestTerrain::draw(const ofRectangle& targetPx)
{
	if (!tex.isAllocated()) return;
	shader.begin();
	shader.setUniformTexture("heightTex", tex, 1);
	shader.setUniform2f("heightRangeMm", Microworlds::MinHeightMm, Microworlds::MaxHeightMm);
	ofPushMatrix();
	ofTranslate(targetPx.x, targetPx.y);
	ofScale(targetPx.width, targetPx.height);
	quad.draw();
	ofPopMatrix();
	shader.end();
}
