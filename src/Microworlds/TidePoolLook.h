/***********************************************************************
TidePoolLook.h - the tide pool's darkfield scene

What in the tide pool scatters light, drawn into the darkfield scene, and
the optics applied to it (Darkfield). Clear water scatters nothing and is not
drawn: a pool shows through its shoreline, the light its surface focuses and
the silt it carries.

Fields, in domain space at FieldTexelMm, computed once a frame in the main
context (the projector reads the shared textures):
  depth     water particles splatted with the Poly6 kernel: relative depth
            R = rho / rho0 and momentum R u;
  mean      R blurred with a Gaussian (the local mean depth);
  surface   h_s = depthScale (R - mean R) + ripples (growing with |u|)
            + an optional low-amplitude wave spectrum in wet areas, mm;
  light     I = clamp(1 / (1 + k lap(h_s))), eased to the incident light
            (1) towards the dry shore. It lights the scene; it is never drawn.
Scene, per window, in its HDR buffer:
  shoreline the level set R = shoreLevel, a Gaussian line about 1 mm wide
            and at most 2 px;
  grains    silt as faceted chips lit from one direction (when a grain is a
            few pixels across) or as Gaussian points carrying the chip's mean
            light (below about a pixel); a share of the grains rock and flash.
            Everything is scaled by the light at the grain.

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
	static constexpr float FieldTexelMm = 2.0f;

	struct Params {
		// water surface and caustic light
		float depthScaleMm = 6.0f;     // water depth at rest density (R = 1), mm
		float meanRadiusMm = 12.0f;    // sigma of the local mean depth, mm
		float rippleMm = 0.05f;        // ripple height at the reference speed, mm
		float rippleSpeed = 100.0f;    // reference water speed of the ripples, mm/s
		bool waves = true;             // low-amplitude wave spectrum in wet areas
		float waveMm = 0.02f;          // its amplitude, mm
		float causticK = 30.0f;        // k of 1 / (1 + k lap h_s), mm
		float lightMin = 0.25f;        // clamp of the caustic light
		float lightMax = 3.0f;
		float shoreLevel = 0.35f;      // relative depth of the shoreline
		float shoreWidthMm = 1.0f;     // full width at half maximum (at most 2 px)
		float shoreGain = 0.9f;
		// grains (starting values; see docs/PROCESS_NOTES.md, Provenance)
		float grainGain = 1.0f;        // scattering of a grain under the incident light
		ofFloatColor grainTint;        // mineral colour; default: SILT's ochre token (Warning), see setup()
		float glintGain = 0.35f;       // the small specular glint of every chip
		float sparkShare = 0.3f;       // share of grains that rock and flash
		float sparkGain = 8.0f;        // flash peak: about ten times a grain's mean diffuse light (about 0.8)
		float rockSuspendedS = 1.8f;   // rocking period of a suspended grain, s
		float rockDepositedS = 5.0f;   // rocking period of a deposited grain, s
		// display
		bool showTerrain = true;       // terrain shading behind the image (main window only)
		Darkfield::Optics optics;
	};

	// Oklab statistics of the projector image ("Measure look")
	struct Measurement {
		bool valid = false;
		float backgroundL = 0.0f;    // median lightness of all pixels
		float p90 = 0.0f, p99 = 0.0f;  // lightness percentiles among lit pixels (L > 0.02)
		float brightChroma = 0.0f;   // median chroma of the brightest 10 % of lit pixels
		float blackShare = 0.0f;     // share of pixels exactly black
		float lightMean = 1.0f, lightStd = 0.0f, lightLo = 1.0f, lightHi = 1.0f;  // caustic light under water (wet > 0.5)
		int width = 0, height = 0;
	};

	struct Frame {
		const ofRectangle* domain = nullptr;
		int numParticles = 0;
		float smoothingLength = 8.0f;
		float restDensity = 0.1f;
		float grainMm = 1.5f;              // grain-cluster diameter
		std::function<void()> bindParticles;  // binds this window's particle VAO
	};

	void setup(const ofRectangle& domainMm);
	void updateFields(const Frame& frame);  // main context, after the simulation
	void draw(const ofRectangle& targetPx, const Frame& frame, bool mainWindow);
	void drawGui(const ofAppBaseWindow* mainWindow, const ofAppBaseWindow* projectorWindow);
	void requestMeasurement() { measureRequested = true; }

	Params params;

private:
	void measure();

	glm::ivec2 fieldSize{0, 0};
	GLuint depthTex = 0, meanTex[2] = {0, 0}, surfaceTex = 0, lightTex = 0;
	GLuint depthFbo = 0, meanFbo[2] = {0, 0}, surfaceFbo = 0, lightFbo = 0;
	ofShader splatShader, blurShader, surfaceShader, causticShader, shoreShader, grainShader;
	Darkfield darkfield;

	GLuint fieldQueries[4][2] = {};
	int fieldFrame = 0;
	double fieldMs = 0.0;

	bool measureRequested = false;
	Measurement measurement;
	std::map<const ofAppBaseWindow*, GLuint> emptyVaos;  // per context, for full-screen passes
};
