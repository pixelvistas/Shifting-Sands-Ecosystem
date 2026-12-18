/***********************************************************************
TidePoolLook.h - how the tide pool is drawn

The participant sees the cells. Water and silt stay in the simulation as
the medium and the raw material and are hidden by default (debug toggles
show them as plain points).

Scene, per window, in the HDR scene buffer (Darkfield):
  cells   one sprite per cell, drawn by its size on screen (the catalogue's
          level of detail, docs/ORGANISMS.md rules 1 and 2): a soft point,
          a ring round a dark middle, or full detail, each spending the
          same light (cell.frag).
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
		float cellGain = 0.39f;       // scene light of an evenly filled cell (1: its genome colour); from the calibration
		// Level of detail and light conservation (docs/ORGANISMS.md, rules 1 and 2; cell.frag)
		float minSpot = 0.35f;        // smallest drawable spot (Gaussian sigma), output pixels
		float ringWidth = 0.08f;      // ring tier (R 2.8 to 6 px): the ring's sigma, share of R
		float ringShare = 0.8f;       // ring tier: the ring's share of the cell's light (the rest fills the dark middle)
		float wallWidth = 0.025f;     // detail tier (R from 6 px): the wall's sigma, share of R
		float wallShare = 0.5f;       // detail tier: the wall's share of the cell's light
		// Colour (docs/ORGANISMS.md, rules 3 to 6; cell.vert, cell.frag)
		float outlineColourSmall = 0.85f;    // rule 3: the outline's share of species colour while small (the rest cool grey)
		float outlineColourResolved = 0.45f; // rule 3: the same, once the interior resolves (detail tier)
		float eaterInterior = 0.35f;         // rule 5: an eater's interior light relative to a producer's (the rest moves to its wall)
		float brightnessBase = 0.40f;        // rule 6: brightness 0.40 + 0.85 f^1.5
		float brightnessGain = 0.85f;
		float chromaBase = 0.80f;            // rule 6: chroma x (0.8 + 0.45 f)
		float chromaGain = 0.45f;
		float richness = 0.15f;              // rule 7: organisms differ in richness by about 15 %
		// Cells drawn from their state (step 4)
		float pulseDepth = 0.06f;        // relative depth of the slow brightness pulse
		float pulsePeriod = 2.5f;        // s
		float birthFlash = 1.2f;         // extra brightness at birth, fading over flashTime
		float flashTime = 0.4f;          // s
		float grownSize = 0.2f;          // radius grows by this share from a new cell to one ready to divide
		float dryTime = 6.0f;            // s on dry sand to look fully dried
		float cellVariation = 0.08f;  // rule 6: a small per-cell brightness spread (factor 1 +- this)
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
		// The catalogue's measures (docs/ORGANISMS.md section 1, its measure.py):
		// pixels decoded as sRGB, lit where Oklab L > CatalogueLitL
		float catalogueLit = 0.0f, catalogueMedianL = 0.0f, catalogueMedianC = 0.0f, catalogueC90 = 0.0f;
		// Bench: the scene's total light (sum of the HDR scene over its pixels,
		// per projector pixel), which level of detail must not change
		double sceneLight = 0.0;
		int detail = 1;
	};
	static constexpr float CatalogueLitL = 0.35f;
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

	// Look bench (main window): the current particles drawn offscreen at the
	// projector's size, beside the target image at the same pixel scale (one
	// image pixel per screen pixel, times a shared zoom), each with its own
	// "Measure look". drawBenchGui() renders the offscreen image and shows both;
	// it is called inside the main window's interface frame.
	void drawBenchGui(const Frame& frame);
	void requestBenchMeasurement() { benchMeasureRequested = true; }
	void setBenchDetail(int d) { benchDetail = d; }
	// Writes the bench image (at its current detail) to a PNG at the next bench render
	void requestBenchImage(const std::string& path) { benchImagePath = path; }
	const Measurement& benchMeasurement() const { return benchMeasure; }
	const Measurement& targetMeasurement() const { return targetMeasure; }
	// The target image, relative to the data folder (PNG or JPEG)
	static constexpr const char* TargetImagePath = "microworlds/tidepool/look_target.png";
	static Measurement measurePixels(const unsigned char* rgba, int width, int height, bool srgb);
	static void logMeasurement(const char* what, const Measurement& m);

	Params params;

	// Projector pixels per millimetre (0 until the projector has drawn)
	float projectorPxPerMm(float domainWidthMm) const { return domainWidthMm > 0.0f ? projectorTarget.width / domainWidthMm : 0.0f; }

private:
	void drawScene(const Frame& frame, const glm::ivec2& sizePx, float pxPerMm);
	void measureWindow();
	void renderBench(const Frame& frame);
	void loadTarget();
	static void showMeasurement(const Measurement& m);

	GLuint benchTex = 0, benchFbo = 0;
	glm::ivec2 benchSize{0, 0};
	bool benchMeasureRequested = false;
	std::string benchImagePath;
	Measurement benchMeasure, targetMeasure;
	// The target image's own 2D texture (openFrameworks textures may be
	// rectangle textures, which the interface cannot show)
	GLuint targetTex = 0;
	glm::ivec2 targetSize{0, 0};
	bool targetTried = false;
	float benchZoom = 1.0f;
	int benchDetail = 1;  // the bench image's pixel density over the projector's (1, 2 or 4); measured only at 1

	ofShader cellShader, debugShader;
	Darkfield darkfield;
	bool measureRequested = false;
	Measurement measurement;
	ofRectangle projectorTarget;  // the domain's rectangle on the projector (measured area)
	std::vector<const ofAppBaseWindow*> windows;  // windows drawn so far (timing report)
};
