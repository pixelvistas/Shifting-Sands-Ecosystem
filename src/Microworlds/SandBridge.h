/***********************************************************************
SandBridge.h - the sandbox sent to the microworld program (Tidemote, in
microworld/) over a local WebSocket

Each update takes a height map of the sandbox in projector space (the
calibrated Kinect surface, or the test terrain when no Kinect is
connected), keeps only the sand from it, and sends it about 30 times a
second as the frame microworld/src/sand.js reads.

Keeping only the sand:
  - smoothing: each texel follows an exponential average of its raw
    height, so single-frame Kinect noise never reaches the floor;
  - persistence: the floor (the committed height) takes a texel's
    average only once it has differed from the floor by more than the
    noise band for settleSeconds without a break, so shorelines change
    when the sand does and do not flicker;
  - hands: a texel more than handRiseMm above the floor is a hand (with
    a margin around it) and is never committed, unless it stays still
    for handSettleSeconds, which a hand does not and a dropped heap of
    sand does.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "ofMain.h"
#include "LocalWebSocket.h"

class SandBridge
{
public:
	struct Params {
		float smoothing = 0.25f;        // weight of each new raw frame in the average (0..1)
		float noiseMm = 3.0f;           // differences within this band never reach the floor
		float settleSeconds = 0.5f;     // how long a difference must persist to be committed
		float handRiseMm = 40.0f;       // above the floor by more than this: a hand
		float handSettleSeconds = 3.0f; // a "hand" still for this long is sand after all
		int handMargin = 2;             // texels around a hand also held
		float water = 0.35f;            // the water's height on the normalised scale (0..1)
		float rateHz = 30.0f;           // frames sent per second
	};
	Params params;

	// The map's size (projector space, row 0 the projector image's top) and the port.
	void setup(int width, int height, int port = 47830);
	void exit();

	int width() const { return w; }
	int height() const { return h; }
	bool listening() const { return server.listening(); }
	int clients() const { return server.clients(); }
	std::string error() const { return server.lastError(); }

	// One raw height map in millimetres, w × h (NaN where nothing was measured), the heights
	// that map to 0 and 1 on the normalised scale, and the sandbox's extent (any unit: only its
	// aspect is used). Filters it into the floor and sends a frame when one is due.
	void submit(const std::vector<float>& rawMm, float minMm, float maxMm, glm::vec2 extent, double nowSeconds);

	// The floor (mm) and which texels the last frame held as hands.
	const std::vector<float>& floorMm() const { return floor; }
	const std::vector<uint8_t>& handMask() const { return hand; }
	const ofTexture& preview() const { return previewTex; }
	float rangeMinMm() const { return lastMin; }
	float rangeMaxMm() const { return lastMax; }
	int framesSent() const { return sent; }

	// Text messages from the microworld (the control channel) and to it.
	std::vector<std::string> takeMessages() { return server.takeMessages(); }
	void sendText(const std::string& text) { server.sendText(text); }

private:
	void filter(const std::vector<float>& raw, double now, float dt);
	void send(float minMm, float maxMm, glm::vec2 extent);
	void updatePreview(float minMm, float maxMm);

	LocalWebSocket server;
	int w = 0, h = 0;
	std::vector<float> avg, floor, pendingSince, still, lastRaw;
	std::vector<uint8_t> hand;
	bool primed = false;
	double lastNow = 0, lastSend = -1;
	float lastMin = 0, lastMax = 1;
	int sent = 0;
	ofTexture previewTex;
};
