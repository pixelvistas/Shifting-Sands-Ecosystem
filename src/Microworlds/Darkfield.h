/***********************************************************************
Darkfield.h - SILT's dark field: from a scene to the displayed image

A microworld draws what gives off light into a floating-point (HDR) scene
buffer in linear sRGB; this stage turns that scene into the displayed
image on a black field, the same way whatever the scene contains:

  1. halo:    the bright parts at a quarter of the resolution, blurred;
  2. present: scene plus a faint share of the halo, exposure, a
              hue-preserving shoulder (above the knee the brightest channel
              rolls off towards 1, all three channels scaled alike, so a
              colour keeps its hue and saturation), black held at 0, and
              display encoding (2.2 exponent), written to the window.

Framebuffer objects and vertex array objects are not shared between the
main and projector contexts, so each window keeps its own targets. Every
radius is given in millimetres and converted with the window's
pixels-per-millimetre, so the look does not change with the window size.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "ofMain.h"

#include <array>
#include <map>

class Darkfield
{
public:
	struct Optics {
		// Rule 8 of docs/ORGANISMS.md: glow is 0.12 of a blurred copy of the
		// scene, enough to soften only the brightest points
		float glowThreshold = 0.0f;  // local mean scene level (brightest channel, 4 x 4 pixels) above which light spreads into the halo
		float glowRadiusMm = 1.5f;   // Gaussian sigma of the halo
		float glowGain = 0.12f;      // share of the halo added to the image
		float exposure = 1.0f;       // scene multiplier
		float knee = 0.8f;           // start of the shoulder (linear light)
		float blackLevel = 0.003f;   // linear light pressed to true black (the halo's far tail; Oklab L 0.14)
	};

	// Pass timing of one window, in milliseconds (read a few frames late).
	struct Timing {
		std::vector<std::string> names;
		std::vector<double> ms;
		double totalMs = 0.0;
		bool valid = false;
	};

	void setup();  // compiles the shaders (main context)

	// Binds this window's HDR scene buffer (sizePx) and clears it to black.
	// The caller draws the scene with additive blending, then calls endScene().
	void beginScene(const glm::ivec2& sizePx);
	void endScene();

	// Turns the scene into the image inside targetPx of the current window
	// (added to what the window holds; black where nothing scatters).
	void present(const ofRectangle& targetPx, float pxPerMm, const Optics& optics);

	// The buffers and timing used by the calls above belong to the current
	// window, or to key while one is set (an offscreen image drawn in a window
	// that also draws its own, such as the look bench). With a key, present()
	// draws into the currently bound framebuffer of outputHeight pixels.
	void useTarget(const void* key, int outputHeight) { targetKey = key; keyOutputHeight = outputHeight; }
	void useWindowTarget() { targetKey = nullptr; }

	// The current scene's total light: the sum over its pixels of the
	// luminance (Rec. 709 weights, linear). Reads the scene back from the
	// GPU, so it is for measurements only, not for every frame.
	double sceneLight();

	// Per-pass timestamps of the current window: markPass() ends the pass
	// called name; the scene's own passes are marked by the caller.
	void beginTiming();
	void markPass(const char* name);
	void endTiming();
	const Timing& timing(const void* windowOrKey) const;

private:
	struct Target {
		glm::ivec2 size{0, 0};
		GLuint sceneTex = 0, glowTex[2] = {0, 0};
		GLuint sceneFbo = 0, glowFbo[2] = {0, 0};
		GLuint emptyVao = 0;
		GLint savedFbo = 0;
		GLint savedViewport[4] = {0, 0, 0, 0};
		// timestamps: a ring of frames, each with up to MaxMarks marks
		static constexpr int Frames = 4, MaxMarks = 12;
		GLuint queries[Frames][MaxMarks] = {};
		std::vector<std::string> markNames[Frames];
		int frame = 0;
		Timing timing;
	};
	Target& current();
	void allocate(Target& t, const glm::ivec2& size);
	void readTiming(Target& t, int frame);

	ofShader brightShader, blurShader, presentShader;
	std::map<const void*, Target> targets;
	const void* targetKey = nullptr;
	int keyOutputHeight = 0;
	Timing noTiming;
};
