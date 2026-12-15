/***********************************************************************
GpuFrameTimer.h - GPU time of a whole frame, both windows

The frame interval measured on the CPU is held at the display refresh by
vsync, so it cannot show what a frame costs. This timer measures the GPU
time the frame's commands take:
  - main window: from the start of ofApp::update() (simulation included)
    to the end of the main window's draw (ImGui included), with two
    GL_TIMESTAMP queries;
  - projector window: its whole draw, with a GL_TIME_ELAPSED query.
Query objects are not shared between OpenGL contexts, so each window's
queries are created in, and only used from, its own context. Results are
read a few frames later (ring of Latency slots), so the timer never waits
for the GPU.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "ofMain.h"

class GpuFrameTimer
{
public:
	// Main window context: call first in ofApp::update() and last in ofApp::draw().
	void beginMain();
	void endMain();
	// Projector window context: call first and last in the projector's draw.
	void beginProjector();
	void endProjector();

	double mainMs() const { return mainResultMs; }
	double projectorMs() const { return projectorResultMs; }
	double totalMs() const { return mainResultMs + projectorResultMs; }
	bool valid() const { return mainValid; }

private:
	static constexpr int Latency = 4;

	GLuint mainBegin[Latency] = {};
	GLuint mainEnd[Latency] = {};
	GLuint projector[Latency] = {};
	bool mainIssued[Latency] = {};
	bool projectorIssued[Latency] = {};
	int mainFrame = 0;
	int projectorFrame = 0;
	bool mainOpen = false;
	bool projectorOpen = false;

	double mainResultMs = 0.0;
	double projectorResultMs = 0.0;
	bool mainValid = false;
};
