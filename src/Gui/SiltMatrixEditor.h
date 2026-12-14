/***********************************************************************
SiltMatrixEditor.h
Reusable Dear ImGui widget that edits an N x N matrix of values in [-1, 1].
Port of Particle Life's ImGuiMatrix.draw() (github.com/tom-mohr/particle-life-app,
src/main/java/com/particle_life/app/ImGuiMatrix.java), with its helpers
MathUtils.tolerantFloor/tolerantCeil/clamp and ImGuiUtils.helpMarker.

The widget owns no data: it reads values through 'get' and reports edits
through 'set'. Species colours are supplied by the caller.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "imgui.h"

#include <functional>
#include <optional>
#include <utility>
#include <vector>

namespace SiltMatrixEditor
{
	using GetFn = std::function<double(int row, int col)>;
	// newValue is guaranteed to be in [-1, 1].
	using SetFn = std::function<void(int row, int col, double newValue)>;

	// Draws the matrix in a w x h region at the cursor (cell size = min(w, h) / (n + 1)),
	// followed by a "?" help marker. speciesColors must hold n colours.
	// Left click (repeating) adds stepSize and floors to the step grid, right click
	// (repeating) subtracts stepSize and ceils to the step grid, middle click sets 0.
	// Returns the hovered cell (row, col), or none.
	std::optional<std::pair<int, int>> draw(float w, float h, int n,
		const std::vector<ImVec4>& speciesColors,
		const GetFn& get, const SetFn& set, double stepSize = 0.1);
}
