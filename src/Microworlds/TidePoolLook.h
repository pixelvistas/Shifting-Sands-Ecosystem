/***********************************************************************
TidePoolLook.h - how the tide pool is drawn

The participant sees the cells. Water and silt stay in the simulation as
the medium and the raw material and are hidden by default (debug toggles
show them as plain points).

Scene, per window, in the HDR scene buffer (Darkfield):
  cells   one disc per cell, in its species' colour at its radius in
          millimetres, with a slightly brighter rim and a small bright speck
          off-centre, so a dense patch reads as many distinct cells. Each
          disc is shaded by 3 x 3 supersampling of its pixels, so a disc a few
          pixels across keeps its light as it moves across the pixel grid.
Then Darkfield adds a faint halo around bright, dense areas, applies a
hue-preserving shoulder and holds the background at black.

Nothing here draws or places a group of cells: every visible structure is
the sum of single cells.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "ofMain.h"
#include "Darkfield.h"

#include <functional>

class TidePoolLook
{
public:
	struct Params {
		float cellGain = 0.39f;       // scene light of a cell disc (1: its genome colour); from the calibration
		float rimGain = 0.6f;         // extra light at the rim (outer 40 % of the radius)
		float speckGain = 2.8f;       // peak of the off-centre speck, added to the disc
		float speckSize = 0.30f;      // speck sigma, share of the radius
		float speckWhite = 0.05f;      // how far the speck's colour is mixed toward white
		// Cells drawn from their state (step 4)
		float hungryBrightness = 0.55f;  // brightness at zero energy (1 when ready to divide)
		float pulseDepth = 0.06f;        // relative depth of the slow brightness pulse
		float pulsePeriod = 2.5f;        // s
		float birthFlash = 1.2f;         // extra brightness at birth, fading over flashTime
		float flashTime = 0.4f;          // s
		float grownSize = 0.2f;          // radius grows by this share from a new cell to one ready to divide
		float squeezeGain = 1.2f;        // flattening per unit of anisotropic overlap
		float dryTime = 6.0f;            // s on dry sand to look fully dried
		float cellVariation = 0.15f;  // per-cell brightness spread (factor 1 +- this), so mats read as many cells
		bool showWater = false;       // debug
		bool showSilt = false;        // debug
		bool showTerrain = true;      // terrain shading behind the image (main window only)
		Darkfield::Optics optics;
	};

	// Oklab statistics of the projector image ("Measure look")
	struct Measurement {
		bool valid = false;
		int width = 0, height = 0;
		float backgroundL = 0.0f;      // median lightness of all pixels
		float blackShare = 0.0f;       // share of pixels exactly black
		float litShare = 0.0f;         // share of lit pixels (L > LitL)
		float litMedianL = 0.0f, p90 = 0.0f, p99 = 0.0f;  // lightness among lit pixels
		float litChroma = 0.0f;        // median chroma of lit pixels
		float brightChroma = 0.0f;     // median chroma of the brightest 10 % of lit pixels
		std::vector<std::pair<std::string, float>> hues;  // chroma-weighted hue shares of lit pixels
	};
	static constexpr float LitL = 0.02f;

	struct Frame {
		const ofRectangle* domain = nullptr;
		int numParticles = 0;
		float smoothingLength = 8.0f;
		float restDensity = 0.1f;
		float simTime = 0.0f;                 // s, for the cells' pulse
		float grainMm = 1.5f;                 // silt grain-cluster diameter (debug points)
		GLuint speciesBuffer = 0;             // the species table (shader storage, bound at 8)
		std::function<void()> bindParticles;  // binds this window's particle VAO
	};

	void setup(const ofRectangle& domainMm);
	void draw(const ofRectangle& targetPx, const Frame& frame, bool mainWindow);
	void drawGui(const ofAppBaseWindow* mainWindow, const ofAppBaseWindow* projectorWindow);
	void requestMeasurement() { measureRequested = true; }
	const Measurement& lastMeasurement() const { return measurement; }

	Params params;

	// Projector pixels per millimetre (0 until the projector has drawn)
	float projectorPxPerMm(float domainWidthMm) const { return domainWidthMm > 0.0f ? projectorTarget.width / domainWidthMm : 0.0f; }

private:
	void measure();

	ofShader cellShader, debugShader;
	Darkfield darkfield;
	bool measureRequested = false;
	Measurement measurement;
	ofRectangle projectorTarget;  // the domain's rectangle on the projector (measured area)
	std::vector<const ofAppBaseWindow*> windows;  // windows drawn so far (timing report)
};
