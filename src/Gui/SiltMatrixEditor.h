/***********************************************************************
SiltMatrixEditor.h
Dear ImGui widget that edits an N x N matrix of values in [-1, 1], such as
the attraction matrix between species.

Layout: one species marker per column (top) and per row (left), in the
species' colour, and an N x N grid of square cells with a 1 px gap between
them. A cell's colour blends from the Background token towards Accent for
positive values and towards Danger for negative values, in proportion to
|value|. The hovered cell gets a Text-coloured outline and a tooltip with
its value.

Editing: left click adds one step, right click subtracts one step (both
clamped to [-1, 1]), middle click resets the cell to 0.

The widget owns no data: it reads values through 'get' and reports every
edit through 'set'. Species colours are supplied by the caller.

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
	// Called once per edit; newValue is in [-1, 1].
	using SetFn = std::function<void(int row, int col, double newValue)>;

	struct Cell { int row; int col; };

	// Draws the editor at the cursor, as a square that fills min(size.x, size.y);
	// a size component <= 0 means the available content region in that direction.
	// speciesColors must hold n colours. Returns the hovered cell, or none.
	std::optional<Cell> draw(const char* id, int n,
		const std::vector<ImVec4>& speciesColors,
		const GetFn& get, const SetFn& set,
		double step = 0.1, ImVec2 size = ImVec2(0, 0));
}
