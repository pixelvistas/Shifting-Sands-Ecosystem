/***********************************************************************
ofApp.h - main openframeworks app
Copyright (c) 2016-2017 Thomas Wolf and Rasmus R. Paulsen (people.compute.dtu.dk/rapa)

This file is part of the Magic Sand.

The Magic Sand is free software; you can redistribute it
and/or modify it under the terms of the GNU General Public License as
published by the Free Software Foundation; either version 2 of the
License, or (at your option) any later version.

The Magic Sand is distributed in the hope that it will be
useful, but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
General Public License for more details.

You should have received a copy of the GNU General Public License along
with the Augmented Reality Sandbox; if not, write to the Free Software
Foundation, Inc., 59 Temple Place, Suite 330, Boston, MA 02111-1307 USA
***********************************************************************/

#pragma once

#include "ofMain.h"
#include "ofxImGui.h"
#include "KinectProjector/KinectProjector.h"
#include "SandSurfaceRenderer/SandSurfaceRenderer.h"
#include "Games/MapGameController.h"
#include "Games/BoidGameController.h"
#include "Gui/SiltStylePreview.h"
#include "Microworlds/TestTerrain.h"
#include "Microworlds/TidePool.h"
#include "Microworlds/SandBridge.h"
#include "Microworlds/MicroworldControl.h"
#include "Microworlds/SiltService.h"
#include <atomic>
#include "Diagnostics/GpuFrameTimer.h"

// SILT version (main.cpp)
extern const std::string SiltVersion;

class ofApp : public ofBaseApp {

public:
	void setup();
	void exit();
 
	void update();

	void draw();
	void drawProjWindow(ofEventArgs& args);

	void keyPressed(int key);
	void keyReleased(int key);
	void mouseMoved(int x, int y);
	void mouseDragged(int x, int y, int button);
	void mousePressed(int x, int y, int button);
	void mouseReleased(int x, int y, int button);
	void mouseEntered(int x, int y);
	void mouseExited(int x, int y);
	void windowResized(int w, int h);
	void dragEvent(ofDragInfo dragInfo);
	void gotMessage(ofMessage msg);

	std::shared_ptr<ofAppBaseWindow> projWindow;
	// Set by main.cpp before the app runs: SILT as the microworld's service (--service), its ImGui windows shown
	// (--debug-ui), and whether a second display was found for the projector.
	bool serviceMode = false;
	bool debugUi = false;
	bool projectorFound = false;

private:
	ofxImGui::Gui imgui;
	std::shared_ptr<KinectProjector> kinectProjector;
	SandSurfaceRenderer* sandSurfaceRenderer;
	CMapGameController mapGameController;
	CBoidGameController boidGameController;

	// SILT's own tide pool on the procedural test terrain (set aside: the microworld is now
	// the microworld program, microworld/). On request, it runs in place of the empty
	// sandbox view while no Kinect is connected and the app is in setup.
	TestTerrain testTerrain;
	TidePool tidePool;
	// GPU time of each frame, both windows (shown in the Microworld window)
	GpuFrameTimer frameTimer;
	void drawProjectorContent();
	bool testTerrainMode() const;    // no Kinect and the sandbox in setup: the test terrain stands in
	bool microworldActive() const;   // SILT's own tide pool runs (test terrain mode and runTidePool)
	bool runTidePool = false;
	bool showTidePoolWindow = false;
	void drawTidePoolWindow();
	bool showSpeciesWindow = true;
	void drawSpeciesWindow();
	bool showLookBenchWindow = false;
	void drawLookBenchWindow();

	// The sandbox sent to the microworld program (microworld/, Tidemote) as its pool's floor:
	// the calibrated Kinect surface in projector space, or the test terrain without a Kinect
	SandBridge sandBridge;
	ofFbo sandHeightFbo;
	bool sandWaterChosen = false;   // the water level was set by hand (else the default from the sand)
	bool waterDefaultPending = true; // the default water level is to be set from the sand's next frame
	bool lastSandFromKinect = false;
	float lastSandMinMm = 0, lastSandMaxMm = 0;
	ofRectangle sandSizeRoi;  // the ROI and base plane the sandbox's size (mm) was last computed from
	ofVec4f sandSizePlane;
	static constexpr float WaterAboveMedianMm = 10.0f;  // the default water: the sand's median height plus this
	static constexpr float SculptRadiusMm = 40.0f;      // the test sandbox's brush
	static constexpr float SculptRateMmPerS = 60.0f;    // how fast it raises or digs at its centre
	bool sandFromKinect = false;
	void updateSandBridge();
	// The Microworld window: the microworld program's controls, and the sand bridge
	MicroworldControl microworldControl;
	// The microworld's control channel (the desktop window is SILT's interface)
	SiltService service;
	bool calibrationRestored = false;   // the saved calibration loaded once the Kinect opened
	bool projectorVisible = true;       // SILT's projector window shown (in service mode: only for its patterns)
	void updateProjectorVisibility();
	static std::atomic<bool> parentGone; // the desktop app that started SILT closed its end of stdin
	bool showMicroworldWindow = true;
	void drawMicroworldWindow();
	// Largest rectangle with the domain's aspect ratio centred in area
	static ofRectangle fitDomain(const ofRectangle& domain, const ofRectangle& area);

	// Main window: the sandbox view (Kinect resolution) scaled to fit the window,
	// aspect ratio preserved; recomputed every frame by updateMainWindowROI().
	ofRectangle mainWindowROI;
	void updateMainWindowROI();
	// Window coordinates -> Kinect image coordinates of the sandbox view
	glm::vec2 toKinectCoords(int x, int y) const;

	// SILT interface: main menu bar and tool windows (open state persisted in
	// bin/data/settings/imgui.ini, see Gui/SiltWindow.h)
	void drawMenuBar();
	void drawAboutPopup();
	bool showSandboxWindow = true;
	bool showStatusWindow = true;
	bool showStylePreview = false;
	bool openAboutPopup = false;
	SiltStylePreview stylePreview;
};
