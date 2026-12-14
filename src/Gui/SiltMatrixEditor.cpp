/***********************************************************************
SiltMatrixEditor.cpp
See SiltMatrixEditor.h.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "SiltMatrixEditor.h"
#include "SiltStyle.h"

#include <algorithm>
#include <cmath>

namespace
{
	// Gap between neighbouring cells, in pixels
	float const CellGap = 1.0f;

	ImU32 cellColor(double value)
	{
		ImVec4 const background = SiltStyle::color(SiltStyle::Token::Background);
		ImVec4 const towards = SiltStyle::color(value >= 0 ? SiltStyle::Token::Accent : SiltStyle::Token::Danger);
		return ImGui::ColorConvertFloat4ToU32(SiltStyle::mix(background, towards, (float)std::min(1.0, std::abs(value))));
	}

	// value + delta, clamped to [-1, 1]. Sums within a millionth of a step of a step
	// multiple are snapped to it, so repeated steps of 0.1 land on 0.3, not 0.30000000000000004.
	double stepped(double value, double delta, double step)
	{
		double v = value + delta;
		double onGrid = std::round(v / step) * step;
		if (std::abs(v - onGrid) < step * 1e-6) {
			v = onGrid;
		}
		return std::clamp(v, -1.0, 1.0);
	}
}

std::optional<SiltMatrixEditor::Cell> SiltMatrixEditor::draw(const char* id, int n,
	const std::vector<ImVec4>& speciesColors,
	const GetFn& get, const SetFn& set,
	double step, ImVec2 size)
{
	if (n <= 0) return std::nullopt;

	ImVec2 const avail = ImGui::GetContentRegionAvail();
	float const side = std::min(size.x > 0 ? size.x : avail.x, size.y > 0 ? size.y : avail.y);
	// One marker row/column plus n cells along each side
	float const cell = std::floor(side / (n + 1));
	if (cell < 2 * CellGap + 1) return std::nullopt;

	// Whole-pixel origin, so cell edges and the 1 px gaps fall on pixel boundaries
	ImVec2 const cursor = ImGui::GetCursorScreenPos();
	ImVec2 const origin(std::floor(cursor.x), std::floor(cursor.y));
	ImVec2 const gridMin(origin.x + cell, origin.y + cell);

	ImGui::PushID(id);
	// One item covering the whole editor: takes the mouse, so clicking a cell does not
	// move the window, and reports all three buttons.
	ImGui::InvisibleButton("##matrix", ImVec2(cell * (n + 1), cell * (n + 1)),
		ImGuiButtonFlags_MouseButtonLeft | ImGuiButtonFlags_MouseButtonRight | ImGuiButtonFlags_MouseButtonMiddle);
	bool const hoveredItem = ImGui::IsItemHovered();
	ImGui::PopID();

	ImDrawList* drawList = ImGui::GetWindowDrawList();

	// Species markers: rounded swatches, top row (columns) and left column (rows)
	float const inset = std::max(CellGap, std::round(cell * 0.18f));
	float const markerRounding = SiltStyle::scale(3.0f);
	for (int k = 0; k < n; k++) {
		ImU32 col = ImGui::ColorConvertFloat4ToU32(k < (int)speciesColors.size() ? speciesColors[k] : ImGui::GetStyleColorVec4(ImGuiCol_Text));
		float const along = cell * (k + 1);
		drawList->AddRectFilled(ImVec2(origin.x + along + inset, origin.y + inset),
			ImVec2(origin.x + along + cell - inset, origin.y + cell - inset), col, markerRounding);
		drawList->AddRectFilled(ImVec2(origin.x + inset, origin.y + along + inset),
			ImVec2(origin.x + cell - inset, origin.y + along + cell - inset), col, markerRounding);
	}

	// Cells; the gap shows the window background
	std::optional<Cell> hovered;
	ImVec2 const mouse = ImGui::GetIO().MousePos;
	for (int row = 0; row < n; row++) {
		for (int col = 0; col < n; col++) {
			ImVec2 const pMin(gridMin.x + col * cell, gridMin.y + row * cell);
			ImVec2 const pMax(pMin.x + cell - CellGap, pMin.y + cell - CellGap);
			drawList->AddRectFilled(pMin, pMax, cellColor(get(row, col)));
			if (hoveredItem && mouse.x >= pMin.x && mouse.x < pMax.x && mouse.y >= pMin.y && mouse.y < pMax.y) {
				hovered = Cell{row, col};
			}
		}
	}

	if (hovered) {
		int const row = hovered->row, col = hovered->col;
		ImVec2 const pMin(gridMin.x + col * cell, gridMin.y + row * cell);
		ImVec2 const pMax(pMin.x + cell - CellGap, pMin.y + cell - CellGap);

		double value = get(row, col);
		double newValue = value;
		if (ImGui::IsMouseClicked(ImGuiMouseButton_Left)) newValue = stepped(value, +step, step);
		else if (ImGui::IsMouseClicked(ImGuiMouseButton_Right)) newValue = stepped(value, -step, step);
		else if (ImGui::IsMouseClicked(ImGuiMouseButton_Middle)) newValue = 0.0;
		if (newValue != value) {
			set(row, col, newValue);
			value = newValue;
		}

		drawList->AddRect(pMin, pMax, ImGui::GetColorU32(ImGuiCol_Text), 0.0f, SiltStyle::scale(1.5f));
		ImGui::SetTooltip("%+.2f", value);
	}

	return hovered;
}
