/***********************************************************************
SiltService.h - SILT as a service of the microworld's desktop window

The microworld (microworld/, an Electron app) is SILT's only interface.
SILT runs out of sight (--service) and handles the Kinect, the
calibration and the sand bridge. This class is the control side of the
bridge's WebSocket: JSON text messages beside the binary sand frames.

Page to SILT (every message has "to": "silt"):
  {op: "hello"}                        the schema, the values and the status
  {op: "set", name, value}             one setting, by name (saved)
  {op: "do", name, ...}                an action (see SiltService.cpp)
  {op: "preview", which: [...], hz}    preview images wanted ("depth",
                                       "color"); an empty list stops them
SILT to page (every message has "silt": its kind):
  {silt: "schema", settings: [...]}    the settings: name, label, group,
                                       type, range, unit
  {silt: "values", values: {...}}      their current values (on change)
  {silt: "status", ...}                twice a second: Kinect, projector,
                                       sand region, base plane,
                                       calibration, frame rate, frames
  {silt: "preview", which, w, h, data} a small JPEG (base64)
  {silt: "error", text}
Other text messages are the microworld's replies to SILT's own
commands (MicroworldControl) and go there.

SILT's settings files stay the single source of truth: the Kinect's
in settings/kinectProjectorSettings.xml (Magic Sand's), the rest in
settings/silt.json.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "ofMain.h"
#include "SandBridge.h"
#include "MicroworldControl.h"

class KinectProjector;

class SiltService
{
public:
	void setup(SandBridge* bridge, KinectProjector* kinect, MicroworldControl* microworld);
	// Messages, status, previews and the sand colour's measurement; after the sand bridge's update.
	void update();
	// Saved now (on exit; changes are otherwise saved a second after the last one).
	void save();

	// Wired by ofApp
	std::function<void(glm::vec2 uv, float sign, float dt)> sculpt;  // the test sandbox raised (+1) or dug (-1)
	std::function<void()> resetSand;                                 // the test sandbox levelled again
	std::function<void()> waterDefault;                              // the water back to its default, from the sand
	std::function<bool()> sandFromKinect;                            // whether the sand is the Kinect's (else the test sandbox)
	std::function<bool()> projectorShown;                            // whether SILT's projector window is shown
	bool* waterChosen = nullptr;                                     // the water level was set by hand
	bool debugUi = false;
	bool projectorFound = false;                                     // a second display for the projector

	// The projector shows white while the sand's colour is measured.
	bool projectorWhite() const { return measure.stage != 0; }

private:
	struct Setting {
		std::string name, label, group, type, unit, help;
		float min = 0, max = 1, step = 0;
		bool persist = true;
		std::function<ofJson()> get;
		std::function<void(const ofJson&)> set;
	};
	void define();
	void add(Setting s) { settings.push_back(std::move(s)); }
	Setting* find(const std::string& name);
	void handle(const ofJson& m);
	void action(const std::string& name, const ofJson& m);
	void send(const ofJson& m);
	void sendSchema();
	void sendValues();
	ofJson status();
	void sendPreview(const std::string& which);
	void updateMeasure();
	void load();

	SandBridge* bridge = nullptr;
	KinectProjector* kinect = nullptr;
	MicroworldControl* microworld = nullptr;
	std::vector<Setting> settings;
	int lastClients = 0;
	float statusAt = -1, valuesDirtyAt = -1, saveDueAt = -1;
	std::vector<std::string> previews;
	float previewHz = 4;
	std::map<std::string, float> previewAt;

	// the page's look on the projector over coloured sand (applied by the page; kept here)
	glm::vec3 sandColour{1, 1, 1};
	float compensation = 0, blackLevel = 0;
	struct Measure { int stage = 0; float t0 = 0; glm::dvec3 sum{0}; double n = 0; } measure;
};
