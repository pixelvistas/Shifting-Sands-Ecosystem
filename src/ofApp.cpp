/***********************************************************************
ofApp.cpp - main openframeworks app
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

#include "ofApp.h"
#include "Gui/SiltStyle.h"
#include "Gui/SiltWindow.h"
#include "Settings/SiltSettings.h"
#include <GLFW/glfw3.h>
#include <iostream>
#include <thread>

std::atomic<bool> ofApp::parentGone{false};

void ofApp::setup() {
	// OF basics
	ofSetFrameRate(60);
	ofBackground(0);
	ofSetVerticalSync(true);
	ofSetLogLevel(OF_LOG_VERBOSE);
	ofSetLogLevel("ofThread", OF_LOG_WARNING);
	ofSetLogLevel("ofFbo", OF_LOG_ERROR);
	ofSetLogLevel("ofShader", OF_LOG_ERROR);
	ofSetLogLevel("ofxKinect", OF_LOG_WARNING);

	// OpenGL context (4.3 core, programmable renderer: main.cpp)
	ofLogNotice("ofApp") << "OpenGL " << (const char*)glGetString(GL_VERSION)
		<< " | GLSL " << (const char*)glGetString(GL_SHADING_LANGUAGE_VERSION)
		<< " | vendor " << (const char*)glGetString(GL_VENDOR)
		<< " | renderer " << (const char*)glGetString(GL_RENDERER)
		<< " | programmable renderer " << (ofIsGLProgrammableRenderer() ? "yes" : "no");

	// Runtime settings files (gitignored) are created from the shipped defaults on first run
	SiltSettings::installDefaults();

	// Setup kinectProjector
	kinectProjector = std::make_shared<KinectProjector>(projWindow);
	kinectProjector->setup(true);
	
	// Setup sandSurfaceRenderer
	sandSurfaceRenderer = new SandSurfaceRenderer(kinectProjector, projWindow);
	sandSurfaceRenderer->setup(true);
	
	// Retrieve variables
	ofVec2f kinectRes = kinectProjector->getKinectRes();
	ofVec2f projRes = ofVec2f(projWindow->getWidth(), projWindow->getHeight());
	ofRectangle kinectROI = kinectProjector->getKinectROI();
	updateMainWindowROI();

	mapGameController.setup(kinectProjector);
	mapGameController.setProjectorRes(projRes);
	mapGameController.setKinectRes(kinectRes);
	mapGameController.setKinectROI(kinectROI);

	boidGameController.setup(kinectProjector);
	boidGameController.setProjectorRes(projRes);
	boidGameController.setKinectRes(kinectRes);
	boidGameController.setKinectROI(kinectROI);

	// ofxImGui (develop): render explicitly with imgui.draw() in draw() (autoDraw off),
	// keep sizes unscaled as before, and persist window state in bin/data/settings/.
	// (only with --debug-ui: SILT's interface is the microworld's desktop window)
	if (debugUi) {
	imgui.setAutoContentScale(false);
	imgui.iniFileName = ofToDataPath("settings/imgui.ini", true);
	imgui.setup(nullptr, false, ImGuiConfigFlags_None, true);

	// SILT interface theme and fonts, scaled by the main window's content scale
	auto glfwMainWindow = dynamic_cast<ofAppGLFWWindow*>(ofGetWindowPtr());
	SiltStyle::setup(imgui, glfwMainWindow ? glfwMainWindow->getGLFWWindow() : nullptr);
	}

	// Tool windows whose open state is stored in the ini file
	SiltWindow::registerWindow("Sandbox", &showSandboxWindow);
	SiltWindow::registerWindow("Status", &showStatusWindow);
	SiltWindow::registerWindow(SiltStylePreview::Title, &showStylePreview);
	SiltWindow::registerWindow("Microworld", &showMicroworldWindow);
	SiltWindow::registerWindow("Tide pool", &showTidePoolWindow);
	SiltWindow::registerWindow("Species", &showSpeciesWindow);
	SiltWindow::registerWindow("Look bench", &showLookBenchWindow);
	SiltWindow::setup();

	// Tide-pool microworld on the test terrain (development without the Kinect)
	testTerrain.setup(Microworlds::DefaultDomainMm);
	tidePool.setWindows(ofGetCurrentWindow().get(), projWindow.get());
	tidePool.setup(Microworlds::DefaultDomainMm);
	tidePool.setTerrain(testTerrain.texture());
	tidePool.setEmitter(testTerrain.emitterHead(), testTerrain.emitterDirection());

	// The sand bridge: a height map at 160 texels across, with the projector's aspect
	{
		const int bw = 160;
		const int bh = std::max(2, (int)std::round(bw * projRes.y / std::max(1.0f, projRes.x)));
		sandBridge.setup(bw, bh);
		ofFboSettings fs;
		fs.width = bw;
		fs.height = bh;
		fs.internalformat = GL_R32F;
		fs.useDepth = false;
		fs.minFilter = GL_NEAREST;
		fs.maxFilter = GL_NEAREST;
		sandHeightFbo.allocate(fs);
		// bin/data/../.. is the repository, where tools/microworld/start.* lives
		microworldControl.setup(&sandBridge, ofFilePath::getAbsolutePath(ofToDataPath("../..", true)));
		// Without a Kinect the test sandbox is sculpted on the Sand preview: a soft brush, raising or digging
		microworldControl.sculpt = [this](glm::vec2 uv, float sign, float dt) {
			if (sandFromKinect) return;
			const ofRectangle& d = Microworlds::DefaultDomainMm;
			testTerrain.sculpt(d.x + uv.x * d.width, d.y + uv.y * d.height, SculptRadiusMm, sign * SculptRateMmPerS * std::min(dt, 0.1f));
		};
		microworldControl.resetSand = [this]() {
			testTerrain.reset();
			waterDefaultPending = true;
		};
		microworldControl.waterDefault = [this]() { waterDefaultPending = true; };
	}

	// The control channel: the desktop window's Setup and Pool tabs
	service.setup(&sandBridge, kinectProjector.get(), &microworldControl);
	service.sculpt = microworldControl.sculpt;
	service.resetSand = microworldControl.resetSand;
	service.waterDefault = microworldControl.waterDefault;
	service.waterChosen = &sandWaterChosen;
	service.sandFromKinect = [this]() { return sandFromKinect; };
	service.projectorShown = [this]() { return projectorVisible; };
	service.debugUi = debugUi;
	service.projectorFound = projectorFound;

	if (serviceMode) {
		// The desktop app holds SILT's stdin open; when it closes (the app quit, or crashed), SILT closes too, saving.
		std::thread([]() {
			char c;
			while (std::cin.get(c)) {}
			parentGone = true;
		}).detach();
		projectorVisible = debugUi;
	}
}

void ofApp::exit()
{
	service.save();
}

void ofApp::updateProjectorVisibility()
{
	// In service mode the projector belongs to the pool; SILT's window covers it only while calibration projects its
	// patterns (the chessboard, the sand region) or the sand's colour is measured under white light.
	if (!serviceMode || debugUi) return;
	const bool want = kinectProjector->needsProjector() || service.projectorWhite();
	if (want == projectorVisible) return;
	projectorVisible = want;
	auto w = dynamic_cast<ofAppGLFWWindow*>(projWindow.get());
	if (!w || !w->getGLFWWindow()) return;
	GLFWwindow* g = w->getGLFWWindow();
	if (want) {
		glfwSetWindowAttrib(g, GLFW_FLOATING, GLFW_TRUE);  // above the pool's full-screen window
		glfwShowWindow(g);
	} else {
		glfwHideWindow(g);
	}
}

void ofApp::updateSandBridge()
{
	const int bw = sandBridge.width(), bh = sandBridge.height();
	std::vector<float> raw((size_t)bw * bh);
	float minMm, maxMm;
	glm::vec2 extent;
	sandFromKinect = kinectProjector->isKinectOpened() && kinectProjector->isCalibrated();
	if (sandFromKinect) {
		// The calibrated surface, in projector space (the image the projector shows, scaled down)
		float seaMm;
		sandSurfaceRenderer->renderHeightMap(sandHeightFbo, minMm, maxMm, seaMm);
		ofFloatPixels px;
		sandHeightFbo.readToPixels(px);
		const size_t ch = std::max<size_t>(1, px.getNumChannels());
		for (int y = 0; y < bh; ++y)
			for (int x = 0; x < bw; ++x) {
				const float v = px.getData()[((size_t)y * bw + x) * ch];
				raw[(size_t)y * bw + x] = v < -1e8f ? NAN : v;
			}
		extent = glm::vec2(projWindow->getWidth(), projWindow->getHeight());
		// a new calibration (or base plane) sets the water anew from the sand
		if (kinectProjector->isCalibrationUpdated() || kinectProjector->isBasePlaneUpdated()) waterDefaultPending = true;
		// the sandbox's real size (mm), from the existing calibration: recomputed whenever the ROI or the base plane changes
		const ofRectangle roi = kinectProjector->getKinectROI();
		const ofVec4f plane = kinectProjector->getBasePlaneEq();
		if (roi != sandSizeRoi || plane != sandSizePlane || kinectProjector->isCalibrationUpdated() || kinectProjector->isBasePlaneUpdated()) {
			sandSizeRoi = roi;
			sandSizePlane = plane;
			const ofVec2f mm = kinectProjector->getSandboxSizeMm();
			sandBridge.setSizeMm(glm::vec2(mm.x, mm.y));
			ofLogNotice("ofApp") << "Sandbox size from calibration: " << mm.x << " x " << mm.y << " mm";
		}
	} else {
		// No Kinect: the test terrain over its domain, which has the projector's aspect
		const ofRectangle& d = Microworlds::DefaultDomainMm;
		for (int y = 0; y < bh; ++y)
			for (int x = 0; x < bw; ++x)
				raw[(size_t)y * bw + x] = testTerrain.heightAt(d.x + (x + 0.5f) / bw * d.width, d.y + (y + 0.5f) / bh * d.height);
		minMm = Microworlds::MinHeightMm;
		maxMm = Microworlds::MaxHeightMm;
		extent = glm::vec2(d.width, d.height);
		sandBridge.setSizeMm(extent);  // the test terrain's domain is in mm
		sandSizeRoi = ofRectangle();
	}
	// The default water level comes from the sand itself, as in the AR sandbox: just above flat sand (its median
	// height plus WaterAboveMedianMm), so flat sand is mostly water with only its highest bumps dry. It is set on
	// start, after calibration, when the sand's source or range changes and after Reset, then held at that height,
	// so building up makes land and digging makes deeper water. A level chosen by hand overrides it.
	if (sandFromKinect != lastSandFromKinect || minMm != lastSandMinMm || maxMm != lastSandMaxMm) waterDefaultPending = true;
	lastSandFromKinect = sandFromKinect;
	lastSandMinMm = minMm;
	lastSandMaxMm = maxMm;
	if (waterDefaultPending && !sandWaterChosen && maxMm > minMm) {
		std::vector<float> h;
		h.reserve(raw.size());
		for (float v : raw)
			if (std::isfinite(v)) h.push_back(v);
		if (!h.empty()) {
			std::nth_element(h.begin(), h.begin() + h.size() / 2, h.end());
			const float waterMm = h[h.size() / 2] + WaterAboveMedianMm;
			sandBridge.params.water = ofClamp((waterMm - minMm) / (maxMm - minMm), 0.0f, 1.0f);
			waterDefaultPending = false;
		}
	}
	sandBridge.submit(raw, minMm, maxMm, extent, ofGetElapsedTimef(), sandFromKinect);
}

void ofApp::drawMicroworldWindow()
{
	if (!showMicroworldWindow) {
		return;
	}
	ImGui::SetNextWindowSize(ImVec2(ImGui::GetFontSize() * 26, ImGui::GetFontSize() * 40), ImGuiCond_FirstUseEver);
	if (SiltWindow::begin("Microworld", &showMicroworldWindow)) {
		microworldControl.drawGui(sandFromKinect ? "Kinect (calibrated surface)" : "test terrain (no Kinect)", sandWaterChosen);
	}
	SiltWindow::end();
}

bool ofApp::testTerrainMode() const
{
	return !kinectProjector->isKinectOpened()
	    && kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_SETUP;
}

bool ofApp::microworldActive() const
{
	return runTidePool && testTerrainMode();
}

ofRectangle ofApp::fitDomain(const ofRectangle& domain, const ofRectangle& area)
{
	float scale = std::min(area.width / domain.width, area.height / domain.height);
	float w = domain.width * scale;
	float h = domain.height * scale;
	return ofRectangle(area.x + (area.width - w) / 2, area.y + (area.height - h) / 2, w, h);
}


void ofApp::update() {
	frameTimer.beginMain();
    // Call kinectProjector->update() first during the update function()
	kinectProjector->update();
   	sandSurfaceRenderer->update();
    
    //if (kinectProjector->isROIUpdated())
	if (kinectProjector->getKinectROI() != mapGameController.getKinectROI())
	{
		ofRectangle kinectROI = kinectProjector->getKinectROI();
		mapGameController.setKinectROI(kinectROI);
		boidGameController.setKinectROI(kinectROI);
	}

	mapGameController.update();
	boidGameController.update();

	if (microworldActive()) {
		tidePool.update(ofGetLastFrameTime());
	}
	updateSandBridge();
	microworldControl.update();
	// the saved calibration, once the Kinect is open: the Setup tab then knows what is calibrated
	if (!calibrationRestored && kinectProjector->isKinectOpened()) {
		calibrationRestored = true;
		kinectProjector->restoreSavedCalibration();
	}
	service.update();
	updateProjectorVisibility();
	if (parentGone) ofExit();
}


void ofApp::draw() 
{
	if (!debugUi) {
		// SILT's interface is the microworld's desktop window; started by hand without --service, SILT says so
		if (!serviceMode) {
			ofSetColor(236, 228, 234);
			ofDrawBitmapString("SILT runs as the service of the microworld's desktop window.\n"
				"Start the app with tools/microworld/start (it starts SILT), or run SILT with --debug-ui for its own windows.", 24, 40);
		}
		frameTimer.endMain();
		return;
	}
	// Sandbox view behind all UI: drawn at Kinect resolution, as before, and scaled
	// as a whole to mainWindowROI (fit to the window, aspect ratio preserved).
	updateMainWindowROI();
	ofVec2f kinectRes = kinectProjector->getKinectRes();
	float w = kinectRes.x;
	float h = kinectRes.y;

	ofPushMatrix();
	ofTranslate(mainWindowROI.x, mainWindowROI.y);
	ofScale(mainWindowROI.width / w, mainWindowROI.height / h);

	if (kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_RUNNING)
	{
		sandSurfaceRenderer->drawMainWindow(0, 0, w, h);
		boidGameController.drawMainWindow(0, 0, w, h);
	}

	if (!microworldActive()) {
		kinectProjector->drawMainWindow(0, 0, w, h);
	}

	ofPopMatrix();

	if (testTerrainMode() && !runTidePool) {
		// The test terrain the microworld receives as its floor, while no Kinect is connected
		testTerrain.draw(fitDomain(Microworlds::DefaultDomainMm, ofRectangle(0, 0, ofGetWidth(), ofGetHeight())));
	}
	if (microworldActive()) {
		// Development view: the darkfield image, optionally over a dim grey
		// shading of the terrain height (the projector never shows the terrain)
		ofRectangle target = fitDomain(Microworlds::DefaultDomainMm, ofRectangle(0, 0, ofGetWidth(), ofGetHeight()));
		if (tidePool.look.params.showTerrain) testTerrain.draw(target);
		tidePool.draw(target);
	}

	imgui.begin();
		drawMenuBar();
		kinectProjector->drawGui(&showSandboxWindow, &showStatusWindow);
		if (kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_RUNNING) {
			sandSurfaceRenderer->drawGui();
		}
		stylePreview.draw(&showStylePreview);
		drawMicroworldWindow();
		drawTidePoolWindow();
		drawSpeciesWindow();
		drawLookBenchWindow();
		drawAboutPopup();
	imgui.end();
	imgui.draw();
	frameTimer.endMain();
}

void ofApp::updateMainWindowROI()
{
	ofVec2f kinectRes = kinectProjector->getKinectRes();
	float winW = ofGetWidth();
	float winH = ofGetHeight();
	if (kinectRes.x <= 0 || kinectRes.y <= 0 || winW <= 0 || winH <= 0)
		return;
	float scale = std::min(winW / kinectRes.x, winH / kinectRes.y);
	float w = kinectRes.x * scale;
	float h = kinectRes.y * scale;
	mainWindowROI = ofRectangle((winW - w) / 2, (winH - h) / 2, w, h);
}

glm::vec2 ofApp::toKinectCoords(int x, int y) const
{
	ofVec2f kinectRes = kinectProjector->getKinectRes();
	return glm::vec2((x - mainWindowROI.x) * kinectRes.x / mainWindowROI.width,
	                 (y - mainWindowROI.y) * kinectRes.y / mainWindowROI.height);
}

void ofApp::drawMenuBar()
{
	if (!ImGui::BeginMainMenuBar())
		return;

	if (ImGui::BeginMenu("SILT")) {
		if (ImGui::MenuItem("About SILT")) {
			openAboutPopup = true;
		}
		ImGui::Separator();
		if (ImGui::MenuItem("Quit")) {
			ofExit();
		}
		ImGui::EndMenu();
	}

	if (ImGui::BeginMenu("Sandbox")) {
		kinectProjector->drawSandboxMenuItems();
		ImGui::EndMenu();
	}

	if (ImGui::BeginMenu("Windows")) {
		bool changed = false;
		changed |= ImGui::MenuItem("Sandbox", nullptr, &showSandboxWindow);
		changed |= ImGui::MenuItem("Status", nullptr, &showStatusWindow);
		changed |= ImGui::MenuItem("Microworld", nullptr, &showMicroworldWindow);
		changed |= ImGui::MenuItem("Tide pool (SILT)", nullptr, &showTidePoolWindow);
		changed |= ImGui::MenuItem("Species", nullptr, &showSpeciesWindow);
		changed |= ImGui::MenuItem("Look bench", nullptr, &showLookBenchWindow);
		changed |= ImGui::MenuItem(SiltStylePreview::Title, nullptr, &showStylePreview);
		if (changed) {
			SiltWindow::markDirty();
		}
		ImGui::EndMenu();
	}

	ImGui::EndMainMenuBar();
}

void ofApp::drawAboutPopup()
{
	if (openAboutPopup) {
		ImGui::OpenPopup("About SILT");
		openAboutPopup = false;
	}
	ImVec2 center(ofGetWidth() * 0.5f, ofGetHeight() * 0.5f);
	ImGui::SetNextWindowPos(center, ImGuiCond_Appearing, ImVec2(0.5f, 0.5f));
	if (ImGui::BeginPopupModal("About SILT", nullptr, ImGuiWindowFlags_AlwaysAutoResize)) {
		ImGui::Text("SILT %s", SiltVersion.c_str());
		ImGui::Separator();
		ImGui::Text("SILT is a fork of Magic Sand by Thomas Wolf and Rasmus R. Paulsen,");
		ImGui::Text("itself adapted from the Augmented Reality Sandbox (SARndbox) of Oliver Kreylos.");
		ImGui::Text("Distributed under the GNU General Public License, version 2 or later (see COPYING).");
		ImGui::Spacing();
		ImGui::TextDisabled("Fonts: Droid Sans (Apache 2.0), Font Awesome 5 Free Solid (SIL OFL 1.1).");
		ImGui::Spacing();
		if (ImGui::Button("OK", ImVec2(120, 0))) {
			ImGui::CloseCurrentPopup();
		}
		ImGui::EndPopup();
	}
}

void ofApp::drawProjWindow(ofEventArgs &args) 
{
	frameTimer.beginProjector();
	drawProjectorContent();
	frameTimer.endProjector();
}

void ofApp::drawProjectorContent()
{
	if (service.projectorWhite()) {
		// the sand's colour is being measured
		ofBackground(255);
		return;
	}
	if (!projectorVisible) return;  // (hidden: the pool has the projector)
	if (kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_RUNNING)
	{
		sandSurfaceRenderer->drawProjectorWindow();
		mapGameController.drawProjectorWindow();
		boidGameController.drawProjectorWindow();
	}
	if (microworldActive()) {
		// The sand itself is the terrain on the installation: the darkfield image on black
		ofClear(0, 0, 0, 255);
		tidePool.draw(fitDomain(Microworlds::DefaultDomainMm, ofRectangle(0, 0, ofGetWidth(), ofGetHeight())));
		return;
	}
	kinectProjector->drawProjectorWindow();
}

void ofApp::drawTidePoolWindow()
{
	if (!showTidePoolWindow) {
		return;
	}
	ImGui::SetNextWindowSize(ImVec2(ImGui::GetFontSize() * 32, 0), ImGuiCond_FirstUseEver);
	if (SiltWindow::begin("Tide pool", &showTidePoolWindow)) {
		ImGui::Checkbox("Run SILT's own tide pool", &runTidePool);
		ImGui::SameLine();
		ImGui::TextDisabled("(set aside; off by default)");
		if (!runTidePool) {
			ImGui::TextDisabled("The microworld is the microworld program: see the Microworld window.");
		} else if (microworldActive()) {
			tidePool.drawGui();
			// Appended to the Performance section that ends the microworld's controls
			// (two lines in both cases, so the window's first-use size fits them)
			if (frameTimer.valid()) {
				ImGui::Text("GPU frame: %.2f ms, both windows", frameTimer.totalMs());
				ImGui::Text("  main window %.2f ms (simulation included), projector %.2f ms",
				            frameTimer.mainMs(), frameTimer.projectorMs());
			} else {
				ImGui::TextDisabled("GPU frame: measuring...");
				ImGui::TextDisabled("  main window (simulation included), projector");
			}
		} else {
			SiltStyle::statusText(SiltStyle::Status::Warning,
				"%s runs on the test terrain while no Kinect is connected and the sandbox is in setup.",
				tidePool.name().c_str());
		}
	}
	SiltWindow::end();
}

void ofApp::drawSpeciesWindow()
{
	if (!showSpeciesWindow) {
		return;
	}
	float const width = ImGui::GetFontSize() * 22;
	ImGui::SetNextWindowSize(ImVec2(width, ImGui::GetFontSize() * 34), ImGuiCond_FirstUseEver);
	// First use: at the right edge, clear of the Microworld window
	ImGui::SetNextWindowPos(ImVec2(ofGetWidth() - width - ImGui::GetFontSize(), ImGui::GetFrameHeight() * 2.0f),
	                        ImGuiCond_FirstUseEver);
	if (SiltWindow::begin("Species", &showSpeciesWindow)) {
		if (microworldActive()) {
			tidePool.drawSpeciesGui();
		} else {
			SiltStyle::statusText(SiltStyle::Status::Warning,
				"%s runs on the test terrain while no Kinect is connected and the sandbox is in setup.",
				tidePool.name().c_str());
		}
	}
	SiltWindow::end();
}

void ofApp::drawLookBenchWindow()
{
	if (!showLookBenchWindow) {
		return;
	}
	ImGui::SetNextWindowSize(ImVec2(ofGetWidth() * 0.8f, ofGetHeight() * 0.7f), ImGuiCond_FirstUseEver);
	if (SiltWindow::begin("Look bench", &showLookBenchWindow)) {
		if (microworldActive()) {
			tidePool.drawBenchGui();
		} else {
			SiltStyle::statusText(SiltStyle::Status::Warning,
				"%s runs on the test terrain while no Kinect is connected and the sandbox is in setup.",
				tidePool.name().c_str());
		}
	}
	SiltWindow::end();
}

void ofApp::keyPressed(int key) 
{
	if (key == 'c')
	{
		kinectProjector->SaveKinectColorImage();
	}
	else if (key == 'd')
	{
		kinectProjector->SaveFilteredDepthImage();
	}
	else if (key == ' ')
	{
		if (kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_RUNNING && 
			boidGameController.isIdle()) // do not start map game if boidgame is not idle
		{
			if (mapGameController.isIdle())
			{
				mapGameController.setDebug(kinectProjector->getDumpDebugFiles());
				mapGameController.StartGame();
			}
			else
			{
				mapGameController.ButtonPressed();
			}
		}
		else if (kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_SETUP)
		{
			// Try to start the application
			kinectProjector->startApplication();
		}
	}
	else if (key == 'f' || key == 'r')
	{
		if (kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_RUNNING)
		{
			if (mapGameController.isIdle())
			{
				boidGameController.setDebug(kinectProjector->getDumpDebugFiles());
				boidGameController.StartGame(2);
			}
			else 
			{
				mapGameController.EndButtonPressed();
			}
		}
	}
	else if (key == '1') // Absolute beginner
	{
		if (kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_RUNNING && mapGameController.isIdle())
		{
			boidGameController.setDebug(kinectProjector->getDumpDebugFiles());
			boidGameController.StartGame(0);
		}
	}
	else if (key == '2') 
	{
		if (kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_RUNNING && mapGameController.isIdle())
		{
			boidGameController.setDebug(kinectProjector->getDumpDebugFiles());
			boidGameController.StartGame(1);
		}
	}
	else if (key == '3')
	{
		if (kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_RUNNING && mapGameController.isIdle())
		{
			boidGameController.setDebug(kinectProjector->getDumpDebugFiles());
			boidGameController.StartGame(2);
		}
	}
	else if (key == '4')
	{
		if (kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_RUNNING && mapGameController.isIdle())
		{
			boidGameController.setDebug(kinectProjector->getDumpDebugFiles());
			boidGameController.StartGame(3);
		}
	}
	else if (key == 'm')
	{
		if (kinectProjector->GetApplicationState() == KinectProjector::APPLICATION_STATE_RUNNING && mapGameController.isIdle())
		{
			boidGameController.setDebug(kinectProjector->getDumpDebugFiles());
			boidGameController.StartSeekMotherGame();
		}
	}
	else if (key == 't')
	{
		mapGameController.setDebug(kinectProjector->getDumpDebugFiles());
		mapGameController.RealTimeTestMe();
	}
	else if (key == 'w')
	{
		mapGameController.setDebug(kinectProjector->getDumpDebugFiles());
		mapGameController.DebugTestMe();
	}
}

void ofApp::keyReleased(int key) {

}

void ofApp::mouseMoved(int x, int y) {

}

void ofApp::mouseDragged(int x, int y, int button) {

	// The sandbox view lies behind the tool windows: ignore what ImGui handles
	if (!debugUi || ImGui::GetIO().WantCaptureMouse)
		return;

	// We assume that we only use this during ROI annotation
	glm::vec2 k = toKinectCoords(x, y);
	kinectProjector->mouseDragged((int)std::floor(k.x), (int)std::floor(k.y), button);
}

void ofApp::mousePressed(int x, int y, int button) 
{
	if (!debugUi || ImGui::GetIO().WantCaptureMouse)
		return;

	if (mainWindowROI.inside((float)x, (float)y))
	{
		glm::vec2 k = toKinectCoords(x, y);
		kinectProjector->mousePressed((int)std::floor(k.x), (int)std::floor(k.y), button);
	}
}

void ofApp::mouseReleased(int x, int y, int button) {
	if (!debugUi || ImGui::GetIO().WantCaptureMouse)
		return;

	// We assume that we only use this during ROI annotation
	glm::vec2 k = toKinectCoords(x, y);
	kinectProjector->mouseReleased((int)std::floor(k.x), (int)std::floor(k.y), button);

}

void ofApp::mouseEntered(int x, int y) {

}

void ofApp::mouseExited(int x, int y) {

}

void ofApp::windowResized(int w, int h) {

}

void ofApp::gotMessage(ofMessage msg) {

}

void ofApp::dragEvent(ofDragInfo dragInfo) {

}

