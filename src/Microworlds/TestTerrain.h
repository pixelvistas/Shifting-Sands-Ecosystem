/***********************************************************************
TestTerrain.h - procedural sand height field for development without the Kinect

Covers the domain with heights in millimetres (0 to 300 mm):
  - a gentle overall slope, falling from the left (uphill) edge to the right;
  - one mound;
  - one hollow, a basin deep enough to hold a pool;
  - one narrow channel running downhill from the uphill edge into the hollow.
A later concept replaces it with the calibrated Kinect elevation, passed to the
microworld through the same Microworld::setTerrain() call.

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

	// Height in millimetres at a domain position (analytic, not sampled).
	float heightAt(float xMm, float yMm) const;

	// GL_R32F, GL_TEXTURE_2D, linear filtering, clamped at the edges.
	const ofTexture& texture() const { return tex; }

	// Start of the channel on the uphill edge, in domain millimetres (where an emitter fits).
	glm::vec2 channelHead() const { return channel.front(); }
	// Downhill direction of the channel at its head (unit vector).
	glm::vec2 channelDirection() const { return glm::normalize(channel[1] - channel[0]); }

	// Dim grey shading of the height (development view of the main window).
	void draw(const ofRectangle& targetPx);

private:
	ofRectangle domain;
	std::vector<glm::vec2> channel;  // channel centre line, uphill to downhill
	ofFloatPixels pixels;
	ofTexture tex;
	ofShader shader;
	ofMesh quad;
};
