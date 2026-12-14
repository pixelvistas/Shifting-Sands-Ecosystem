/***********************************************************************
Microworld.h - interface between the SILT app and a microworld

A microworld is a simulation that runs on the sandbox terrain. The app
drives it through this interface without knowing which one it runs.

Units: millimetres and seconds. The domain is the sandbox footprint in
millimetres; the terrain is a height field in millimetres covering it.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "ofMain.h"
#include <string>

namespace Microworlds
{
	// Sandbox footprint used until a calibrated rig (or rig profile) supplies the real one:
	// 1000 x 625 mm (16:10). To be replaced by the rig's measured footprint.
	const ofRectangle DefaultDomainMm(0, 0, 1000, 625);

	// Sand height range of the sandbox, in millimetres.
	constexpr float MinHeightMm = 0.0f;
	constexpr float MaxHeightMm = 300.0f;
}

class Microworld
{
public:
	virtual ~Microworld() = default;

	// Called once. domainMm: the sandbox footprint in millimetres (a closed box).
	virtual void setup(const ofRectangle& domainMm) = 0;
	// Height field in millimetres covering the domain: single-channel float texture,
	// GL_TEXTURE_2D, texel (0, 0) at the domain origin.
	virtual void setTerrain(const ofTexture& heightMm) = 0;
	// Advances the simulation by dtSeconds of wall-clock time.
	virtual void update(double dtSeconds) = 0;
	// Draws the microworld into targetPx (window pixels), mapping the domain onto it.
	virtual void draw(const ofRectangle& targetPx) = 0;
	// Draws the microworld's controls (inside an ImGui window owned by the caller).
	virtual void drawGui() = 0;
	// Returns to the starting state.
	virtual void reset() = 0;
	virtual const std::string& name() const = 0;
};
