/***********************************************************************
Main.cpp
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


#include "ofMain.h"
#include "ofApp.h"
#include <GLFW/glfw3.h> // glfwGetMonitors() etc. below; formerly reached only through ofxImGui.h

// SILT version; also shown in the SILT > About dialog (ofApp.cpp).
extern const std::string SiltVersion = "0.1.0";

bool setWindowDimensions(ofGLFWWindowSettings& settings, int windowsNum) {
	int count;
	GLFWmonitor** monitors = glfwGetMonitors(&count);
	cout << "Number of screens found: " << count << endl;
	if (count > windowsNum) {
		int xM; int yM;
		glfwGetMonitorPos(monitors[windowsNum], &xM, &yM); // We take the first monitor
		const GLFWvidmode * desktopMode = glfwGetVideoMode(monitors[windowsNum]);

        cout << "Monitor " << windowsNum << " size: " << desktopMode->width << "x" << desktopMode->height << endl;
		
		if (windowsNum == 0)
		{
			// Make main window almost full screen - but just a bit of space around to be able to grab other windows
			settings.setSize(desktopMode->width * 4.0 / 5.0, desktopMode->height * 4.0 / 5.0);
		}
		else
		{
			// Projector window full screen
			settings.setSize(desktopMode->width, desktopMode->height);
		}

		settings.setPosition(ofVec2f(xM, yM));

		return true;
	}
	else {
		settings.setSize(1600, 800);
		settings.setPosition(ofVec2f(0, 0));
		return false;
	}

}

//========================================================================
int main(int argc, char* argv[]) {
	// SILT runs as a service of the microworld's desktop window (microworld/desktop starts it with --service): no
	// window of its own but the projector's, shown only while calibration projects its patterns. --debug-ui shows the
	// main window with SILT's former ImGui windows, for development.
	bool service = false, debugUi = false;
	for (int i = 1; i < argc; i++) {
		const std::string a = argv[i];
		if (a == "--service") service = true;
		else if (a == "--debug-ui") debugUi = true;
	}
	ofGLFWWindowSettings settings;
	// OpenGL 4.3 core profile (programmable renderer): compute shaders for the microworlds.
	// The projector window shares this context (shareContextWith below) and so has the same version.
	settings.setGLVersion(4, 3);
//	setFirstWindowDimensions(settings);
	settings.setSize(1600, 800);
    settings.setPosition(ofVec2f(0, 0));
	settings.resizable = true;
	settings.decorated = true;
	settings.title = "SILT " + SiltVersion;
	settings.visible = !service || debugUi;
	shared_ptr<ofAppBaseWindow> mainWindow = ofCreateWindow(settings);
    
	setWindowDimensions(settings, 0);
	mainWindow->setWindowPosition(ofGetScreenWidth() / 2 - settings.getWidth() / 2, ofGetScreenHeight() / 2 - settings.getHeight() / 2);
	mainWindow->setWindowShape(settings.getWidth(), settings.getHeight());
    
	const bool projectorFound = setWindowDimensions(settings, 1);
	settings.resizable = false;
	settings.visible = !service || debugUi;
	settings.decorated = false;
	settings.shareContextWith = mainWindow;
	shared_ptr<ofAppBaseWindow> secondWindow = ofCreateWindow(settings);
	secondWindow->setVerticalSync(false);

	shared_ptr<ofApp> mainApp(new ofApp);
	ofAddListener(secondWindow->events().draw, mainApp.get(), &ofApp::drawProjWindow);
	mainApp->projWindow = secondWindow;
	mainApp->serviceMode = service;
	mainApp->debugUi = debugUi;
	mainApp->projectorFound = projectorFound;
		
	ofRunApp(mainWindow, mainApp);
	ofRunMainLoop();
}
