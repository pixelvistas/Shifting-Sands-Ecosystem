/***********************************************************************
TestTerrain.h - an untouched sandbox for development without the Kinect

Covers the domain with heights in millimetres (0 to 300 mm), as freshly
levelled sand: nearly flat, with a gentle natural unevenness of a few
millimetres and a few very low rises. There is no fixed relief: water and
land come from the sand alone, so with the default water level (the sand's
median height plus 10 mm, ofApp) flat sand is mostly water with a few low
patches of land, and land appears where the sand is built up.

The field can be sculpted (raise, dig) with a soft brush, standing in for
hands on the sand; changes are kept until reset() levels it again.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "ofMain.h"

class TestTerrain
{
public:
	// domainMm: the area covered; texelMm: grid spacing of the height field.
	void setup(const ofRectangle& domainMm, float texelMm = 2.0f);

	// Height in millimetres at a domain position (the field, bilinearly sampled).
	float heightAt(float xMm, float yMm) const;

	// Sculpt with a soft brush centred at a domain position: deltaMm at the centre (positive raises, negative
	// digs), falling smoothly to zero at radiusMm.
	void sculpt(float xMm, float yMm, float radiusMm, float deltaMm);

	// Level the sand again: the untouched sandbox.
	void reset();

	// Increases each time the field changes (sculpting, reset), so callers can tell a new field.
	int revision() const { return rev; }

	// GL_R32F, GL_TEXTURE_2D, linear filtering, clamped at the edges.
	const ofTexture& texture() const { return tex; }

	// Where an emitter fits: the middle of the left edge, pointing into the domain.
	glm::vec2 emitterHead() const { return {0.05f * domain.width, 0.5f * domain.height}; }
	glm::vec2 emitterDirection() const { return {1.0f, 0.0f}; }

	// Dim grey shading of the height (development view of the main window).
	void draw(const ofRectangle& targetPx);

private:
	float untouchedAt(float xMm, float yMm) const;
	void upload();

	ofRectangle domain;
	int nx = 0, ny = 0;
	int rev = 0;
	struct Bump { glm::vec2 c; float sigma, heightMm; };
	std::vector<Bump> bumps;   // the unevenness and the low rises
	ofFloatPixels pixels;
	ofTexture tex;
	ofShader shader;
	ofMesh quad;
};
