/***********************************************************************
TestTerrain.cpp - see TestTerrain.h

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "TestTerrain.h"
#include "Microworld.h"

namespace
{
	// Overall slope: height falls linearly from the left edge to the right edge.
	float const SlopeTopMm = 170.0f;     // at x = 0
	float const SlopeGradient = 0.10f;   // mm of height per mm of x (10 %)

	// Mound: Gaussian bump
	glm::vec2 const MoundCentreFrac(0.32f, 0.27f);   // fraction of the domain
	float const MoundHeightMm = 80.0f;
	float const MoundSigmaMm = 85.0f;

	// Hollow: smooth bowl (1 - (r/R)^2)^2, depth below the surrounding slope
	glm::vec2 const HollowCentreFrac(0.76f, 0.67f);
	float const HollowRadiusMm = 140.0f;
	float const HollowDepthMm = 85.0f;

	// Channel: Gaussian trough along a polyline from the uphill edge into the hollow
	float const ChannelDepthMm = 22.0f;
	float const ChannelSigmaMm = 10.0f;  // half-width at 61 % depth

	float distanceToSegment(glm::vec2 p, glm::vec2 a, glm::vec2 b)
	{
		glm::vec2 ab = b - a;
		float t = glm::clamp(glm::dot(p - a, ab) / glm::dot(ab, ab), 0.0f, 1.0f);
		return glm::length(p - (a + t * ab));
	}
}

void TestTerrain::setup(const ofRectangle& domainMm, float texelMm)
{
	domain = domainMm;
	float const W = domain.width, H = domain.height;

	// Channel centre line, from near the left (uphill) edge into the hollow's upstream side
	channel = {
		{0.07f * W, 0.75f * H}, {0.22f * W, 0.80f * H}, {0.38f * W, 0.75f * H},
		{0.52f * W, 0.69f * H}, {0.66f * W, 0.68f * H}};

	int const nx = (int)std::ceil(W / texelMm);
	int const ny = (int)std::ceil(H / texelMm);
	pixels.allocate(nx, ny, 1);
	for (int j = 0; j < ny; j++) {
		for (int i = 0; i < nx; i++) {
			// Texel centres, in domain millimetres
			float x = (i + 0.5f) * W / nx;
			float y = (j + 0.5f) * H / ny;
			pixels[j * nx + i] = heightAt(x, y);
		}
	}

	ofTextureData td;
	td.textureTarget = GL_TEXTURE_2D;
	td.glInternalFormat = GL_R32F;
	td.width = nx;
	td.height = ny;
	td.tex_w = nx;
	td.tex_h = ny;
	tex.allocate(td);
	tex.loadData(pixels);
	tex.setTextureMinMagFilter(GL_LINEAR, GL_LINEAR);
	tex.setTextureWrap(GL_CLAMP_TO_EDGE, GL_CLAMP_TO_EDGE);

	shader.load("shaders/microworlds/terrainGrey.vert", "shaders/microworlds/terrainGrey.frag");

	quad.clear();
	quad.setMode(OF_PRIMITIVE_TRIANGLE_STRIP);
	quad.addVertex({0, 0, 0}); quad.addTexCoord({0, 0});
	quad.addVertex({1, 0, 0}); quad.addTexCoord({1, 0});
	quad.addVertex({0, 1, 0}); quad.addTexCoord({0, 1});
	quad.addVertex({1, 1, 0}); quad.addTexCoord({1, 1});

	ofLogNotice("TestTerrain") << "height field " << nx << " x " << ny << " texels, " << texelMm << " mm per texel";
}

float TestTerrain::heightAt(float x, float y) const
{
	float const W = domain.width, H = domain.height;
	glm::vec2 const p(x, y);

	float h = SlopeTopMm - SlopeGradient * x;

	glm::vec2 const mound(MoundCentreFrac.x * W, MoundCentreFrac.y * H);
	float const dm = glm::length(p - mound);
	h += MoundHeightMm * std::exp(-dm * dm / (2 * MoundSigmaMm * MoundSigmaMm));

	glm::vec2 const hollow(HollowCentreFrac.x * W, HollowCentreFrac.y * H);
	float const rh = glm::length(p - hollow) / HollowRadiusMm;
	if (rh < 1) {
		float const b = 1 - rh * rh;
		h -= HollowDepthMm * b * b;
	}

	float dc = std::numeric_limits<float>::max();
	for (size_t k = 0; k + 1 < channel.size(); k++) {
		dc = std::min(dc, distanceToSegment(p, channel[k], channel[k + 1]));
	}
	h -= ChannelDepthMm * std::exp(-dc * dc / (2 * ChannelSigmaMm * ChannelSigmaMm));

	return ofClamp(h, Microworlds::MinHeightMm, Microworlds::MaxHeightMm);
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
