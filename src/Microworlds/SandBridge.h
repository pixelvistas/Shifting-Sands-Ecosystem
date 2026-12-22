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
    a margin around it) and is never committed. A body of such texels
    that reaches the map's edge is an arm coming in and stays a hand
    however still it is held; one that does not, and stays still for
    handSettleSeconds, is a heap of sand dropped from a hand.
  - hand positions: each hand (a connected body of hand texels, grown
    out over the fingers lying lower than handRiseMm) is sent with its
    fingertip (the point farthest from where the arm comes in), the
    tip's height above the sand, its palm and its size, and its contact
    with the sand (the centre of its texels lower than touchMm above the
    sand and the radius of a disc as wide: the microworld's rod for that
    hand). Positions are
    in projector space, so the projector's pixels at a hand's palm land
    on the hand itself.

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
		float handSettleSeconds = 1.0f; // a "hand" still for this long is sand after all (a heap left by a hand)
		int handMargin = 2;             // texels around a hand also held
		float fingerMm = 6.0f;          // next to a hand, texels risen more than this are its fingers
		int fingerTexels = 16;          // how far from the hand's body fingers are followed (texels)
		float touchMm = 25.0f;          // a fingertip lower than this above the sand touches it
		int minHandTexels = 4;          // smaller bodies of hand texels are noise
		float water = 0.35f;            // the water's height on the normalised scale (0..1)
		float rateHz = 30.0f;           // frames sent per second
		float testHandSize = 0.08f;     // the test hand's size about its palm, a share of the sandbox's width (about an
		                                // adult hand's shadow on a 1 m sandbox)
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
	// detectHands: false for a surface with no hands in it (the test sandbox, sculpted with the mouse), whose every
	// change is sand: it reaches the floor once it settles, never held back as a hand.
	void submit(const std::vector<float>& rawMm, float minMm, float maxMm, glm::vec2 extent, double nowSeconds, bool detectHands = true);
	// The sandbox's real width and height in millimetres, sent with every frame (0, 0: unknown).
	void setSizeMm(glm::vec2 mm) { sizeMm = mm; }
	glm::vec2 getSizeMm() const { return sizeMm; }

	// The floor (mm) and which texels the last frame held as hands.
	const std::vector<float>& floorMm() const { return floor; }
	const std::vector<uint8_t>& handMask() const { return hand; }
	const ofTexture& preview() const { return previewTex; }
	float rangeMinMm() const { return lastMin; }
	float rangeMaxMm() const { return lastMax; }
	int framesSent() const { return sent; }

	// The hands in the last frame (positions normalised to the map, 0..1, row 0 the top).
	struct Hand {
		int id = 0;
		glm::vec2 tip{0.0f}, palm{0.0f};
		float tipMm = 0.0f;   // the fingertip's height above the sand
		float topMm = 0.0f;   // the hand's mean height above the sand about its palm
		float radius = 0.0f;  // the hand's size about its palm, as a share of the map's width
		// its contact with the sand: the centre of its texels lower than touchMm above the sand, and the radius of a
		// disc as wide (a share of the map's width; the fingertip and 0 when none touch)
		glm::vec2 contact{0.0f};
		float contactRadius = 0.0f;
		bool touching(float touchMm) const { return tipMm < touchMm; }
	};
	const std::vector<Hand>& hands() const { return found; }
	// A hand made by the mouse on the Microworld window's preview (testing without a Kinect):
	// set every frame it is there, at (x, y) normalised, touching or hovering.
	void setTestHand(bool on, glm::vec2 at = glm::vec2(0.0f), bool touching = false);

	// Text messages from the microworld (the control channel) and to it.
	std::vector<std::string> takeMessages() { return server.takeMessages(); }
	void sendText(const std::string& text) { server.sendText(text); }

private:
	void filter(const std::vector<float>& raw, double now, float dt);
	void findHands(const std::vector<float>& raw, std::vector<uint8_t>& core);
	void send(float minMm, float maxMm, glm::vec2 extent);
	glm::vec2 sizeMm{0.0f, 0.0f};
	void updatePreview(float minMm, float maxMm);

	LocalWebSocket server;
	int w = 0, h = 0;
	std::vector<float> avg, floor, pendingSince, still, lastRaw;
	std::vector<uint8_t> hand;
	std::vector<int> label;
	std::vector<Hand> found;
	int nextHandId = 1;
	bool testOn = false, testTouching = false;
	bool handsOn = true;   // the last frame's detectHands
	glm::vec2 testAt{0.0f};
	bool primed = false;
	double lastNow = 0, lastSend = -1;
	float lastMin = 0, lastMax = 1;
	int sent = 0;
	ofTexture previewTex;
};
