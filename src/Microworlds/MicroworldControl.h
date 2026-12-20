/***********************************************************************
MicroworldControl.h - SILT's Microworld window: the microworld program
(microworld/, Tidemote) driven from SILT's ImGui interface

Commands go to the microworld as JSON text messages over the sand link
(SandBridge's WebSocket); the microworld answers with its status twice
a second and with its list of saved worlds (microworld/src/main.js,
siltCommand and siltTick). The window also holds the sand bridge: the
connection, a preview of the floor, the water level and the filter.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "ofMain.h"
#include "SandBridge.h"

class MicroworldControl
{
public:
	// The bridge the commands travel over, and the repository's root (to launch the program).
	void setup(SandBridge* bridge, const std::string& repositoryRoot);
	// Settings pushed when the microworld connects.
	void update();
	// A message from the microworld (its status, its saved worlds, an error): SiltService passes on those not its own.
	void receive(const ofJson& m);
	// The pool's settings kept by SILT (settings/silt.json, SiltService): set here, they go to the microworld.
	bool getAutoEvents() const { return autoEvents; }
	void setAutoEvents(bool on);
	int getCopepods() const { return copepods; }
	void setCopepods(int n);
	// The window's contents (the caller opens and closes the window). sourceText names where
	// the sand comes from; waterChosen is set when the water level is moved by hand.
	void drawGui(const char* sourceText, bool& waterChosen);

	// Sculpting the test sandbox (no Kinect), set by the caller; empty: the sand is not editable here.
	// sculpt: a brush stroke at uv (0..1 over the preview), sign +1 raises and -1 digs, for dt seconds.
	std::function<void(glm::vec2 uv, float sign, float dt)> sculpt;
	// Level the sand again (and the water back to its default).
	std::function<void()> resetSand;
	// The water level back to its default, from the sand (the sand's median height plus 10 mm).
	std::function<void()> waterDefault;

	bool connected() const { return bridge && bridge->clients() > 0; }

private:
	void send(const ofJson& message);
	void launch();

	SandBridge* bridge = nullptr;
	std::string root;
	int lastClients = 0;
	ofJson status;                 // the microworld's latest status (empty until one arrives)
	struct Save { std::string id, name; double savedAt = 0, simTime = 0; int count = 0; };
	std::vector<Save> saves;
	std::string lastError;
	bool autoEvents = false;       // pool events of their own accord: off by default
	char saveName[64] = "";
	int particleChoice = 2;
	float speed = 1.0f;
	std::string launchNote;
	bool testHand = false;    // the mouse on the preview stands in for a hand
	int copepods = 2;         // how many copepods the pool holds at most (0 to 32, POD_MAX)
};
