/***********************************************************************
Darkfield.h - the optical stage of SILT's darkfield look

A microworld draws what scatters light into a floating-point scene buffer;
this stage turns that scene into the displayed image, the same way whatever
the scene contains (silt now, organic matter later):

  1. glow:   the bright parts at a quarter of the resolution, blurred
             (halation and veiling flare);
  2. optics: rims from the positive high-pass, the point-or-edge test, the
             achromat's colour fringes, the glow, SILT's AgX tone curve and
             the grade, written to the window.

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
		float tapMm = 0.8f;          // high-pass tap distance (clamped to 1..2 px)
		float rimGain = 1.2f;        // rims on the bright side of edges
		float fringeGain = 0.25f;    // achromat fringes (purple outside, yellow-green inside)
		float glowThreshold = 0.6f;  // scene level above which light spreads into the glow
		float glowRadiusMm = 3.0f;   // Gaussian sigma of the glow
		float halation = 0.12f;      // warm halation from the glow
		float veil = 0.05f;          // neutral veiling flare from the glow
		float exposure = 1.0f;       // scene multiplier before the tone curve
		float contrast = 1.05f;      // grade: power about display mid-grey
		float blackLevel = 0.004f;   // grade: display level pressed to true black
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

	// Per-pass timestamps of the current window: markPass() ends the pass
	// called name; the scene's own passes are marked by the caller.
	void beginTiming();
	void markPass(const char* name);
	void endTiming();
	const Timing& timing(const ofAppBaseWindow* window) const;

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

	ofShader brightShader, blurShader, opticsShader;
	std::map<const ofAppBaseWindow*, Target> targets;
	Timing noTiming;
};
