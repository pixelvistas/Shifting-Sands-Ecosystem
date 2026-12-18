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
	// Messages from the microworld; settings pushed when it connects.
	void update();
	// The window's contents (the caller opens and closes the window). sourceText names where
	// the sand comes from; waterChosen is set when the water level is moved by hand.
	void drawGui(const char* sourceText, bool& waterChosen);

	bool connected() const { return bridge && bridge->clients() > 0; }

private:
	void send(const ofJson& message);
	void launch();
	void sendFounders();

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
	// The catalogue organisms that found a new world (microworld/src/silt/catalogue.js, its order;
	// the copepod is not founded from cells)
	static const int FounderCount = 7;
	bool founders[FounderCount] = {true, true, true, true, true, true, true};
	int copepods = 2;         // how many copepods the pool holds at most (0 to 4)
};
