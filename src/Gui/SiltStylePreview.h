/***********************************************************************
SiltStylePreview.h
"Style preview" tool window: every themed control and a 6 x 6 matrix
editor with sample values, as the visual reference for SILT's theme (in the
manner of Dear ImGui's demo window).

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "imgui.h"

#include <array>
#include <vector>

class SiltStylePreview
{
public:
	SiltStylePreview();

	static constexpr const char* Title = "Style preview";

	// Draws the window while *open is true.
	void draw(bool* open);

private:
	static constexpr int N = 6;
	std::array<std::array<double, N>, N> matrix;
	std::vector<ImVec4> speciesColors;

	// sample control state
	bool checkA = true;
	bool checkB = false;
	int radio = 0;
	float sliderF = 0.35f;
	int sliderI = 12;
	float dragF = 1.5f;
	char inputText[64] = "Sand";
	float inputF = 0.25f;
	int combo = 0;
};
