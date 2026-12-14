/***********************************************************************
SiltMatrixEditor.cpp
Port of Particle Life's ImGuiMatrix.java; see SiltMatrixEditor.h. Comments
in quotes are the original's.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "SiltMatrixEditor.h"

#include <algorithm>
#include <cmath>
#include <cstdio>

namespace
{
	// Java Math.round(double): floor(x + 0.5)
	double javaRound(double value)
	{
		return std::floor(value + 0.5);
	}

	// MathUtils.tolerantFloor
	double tolerantFloor(double value, double threshold)
	{
		double x = javaRound(value);
		if (std::abs(x - value) < threshold) {
			return x;
		}
		return std::floor(value);
	}

	// MathUtils.tolerantCeil
	double tolerantCeil(double value, double threshold)
	{
		double x = javaRound(value);
		if (std::abs(x - value) < threshold) return x;
		return std::ceil(value);
	}

	// MathUtils.clamp
	double clamp(double value, double min, double max)
	{
		return std::max(min, std::min(max, value));
	}

	// ImGuiUtils.helpMarker(" ? ", text)
	void helpMarker(const char* label, const char* text)
	{
		ImGui::SameLine();
		ImGui::TextDisabled("%s", label);
		if (ImGui::IsItemHovered()) {
			ImGui::BeginTooltip();
			ImGui::PushTextWrapPos(ImGui::GetFontSize() * 35.0f);
			ImGui::TextUnformatted(text);
			ImGui::PopTextWrapPos();
			ImGui::EndTooltip();
		}
	}
}

std::optional<std::pair<int, int>> SiltMatrixEditor::draw(float w, float h, int matrixSize,
	const std::vector<ImVec4>& palette, const GetFn& get, const SetFn& set, double stepSize)
{
	IM_ASSERT((int)palette.size() >= matrixSize);

	ImDrawList* drawList = ImGui::GetWindowDrawList();

	ImVec2 cursor = ImGui::GetCursorScreenPos();

	float rectSize = (std::min(w, h)) / (matrixSize + 1);

	// draw matrix values
	for (int i = 0; i < matrixSize; i++) {
		for (int j = 0; j < matrixSize; j++) {
			float x = cursor.x + rectSize + j * rectSize;
			float y = cursor.y + rectSize + i * rectSize;
			float value = (float)get(i, j);

			ImU32 color = value >= 0 ? ImGui::ColorConvertFloat4ToU32(ImVec4(0, value, 0, 1)) : ImGui::ColorConvertFloat4ToU32(ImVec4(-value, 0, 0, 1));
			drawList->AddRectFilled(ImVec2(x, y), ImVec2(x + rectSize, y + rectSize), color);
		}
	}

	// "draw a background-colored rounded rectangle around the matrix
	//  to give the matrix rounded corners"
	float cornerRadius = 8;
	drawList->AddRect(ImVec2(cursor.x + rectSize - cornerRadius, cursor.y + rectSize - cornerRadius),
		ImVec2(cursor.x + rectSize * (1 + matrixSize) + cornerRadius, cursor.y + rectSize * (1 + matrixSize) + cornerRadius),
		ImGui::GetColorU32(ImGuiCol_WindowBg), 2 * cornerRadius, 2 * cornerRadius, 0);
	// ImGui >= 1.92.8 orders AddRect(..., rounding, thickness, flags); the Java binding
	// orders (..., rounding, flags, thickness). Same values: rounding 16, thickness 16, flags 0.

	float circleRadius = rectSize / 2.0f * 0.8f;

	// draw colored circles (rows)
	for (int i = 0; i < matrixSize; i++) {
		float x = cursor.x;
		float y = cursor.y + rectSize + i * rectSize;
		const ImVec4& color = palette[i];
		drawList->AddCircleFilled(ImVec2(x + rectSize / 2.0f, y + rectSize / 2.0f), circleRadius, ImGui::ColorConvertFloat4ToU32(color), 32);
	}

	// draw colored circles (columns)
	for (int j = 0; j < matrixSize; j++) {
		float x = cursor.x + rectSize + rectSize * j;
		float y = cursor.y;
		const ImVec4& color = palette[j];
		drawList->AddCircleFilled(ImVec2(x + rectSize / 2.0f, y + rectSize / 2.0f), circleRadius,
			ImGui::ColorConvertFloat4ToU32(color), 32);
	}

	// draw hovering highlight & tooltip
	bool hovering = false;
	int iHovering = 0;
	int jHovering = 0;
	for (int i = 0; i < matrixSize; i++) {
		for (int j = 0; j < matrixSize; j++) {
			float x = cursor.x + rectSize + j * rectSize;
			float y = cursor.y + rectSize + i * rectSize;
			float value = (float)get(i, j);

			if (ImGui::IsMouseHoveringRect(ImVec2(x, y), ImVec2(x + rectSize, y + rectSize))) {
				drawList->AddRect(ImVec2(x, y), ImVec2(x + rectSize, y + rectSize),
					ImGui::ColorConvertFloat4ToU32(ImVec4(1, 1, 1, 1)), 4);
				ImGui::SetTooltip("%5.2f", value);

				hovering = true;
				iHovering = i;
				jHovering = j;
			}
		}
	}

	// user interaction
	if (hovering) {
		double previousValue = get(iHovering, jHovering);
		double val = previousValue;
		if (ImGui::IsMouseClicked(ImGuiMouseButton_Left, true)) {
			val = tolerantFloor((previousValue + stepSize) / stepSize, 0.001) * stepSize;
		}
		if (ImGui::IsMouseClicked(ImGuiMouseButton_Right, true)) {
			val = tolerantCeil((previousValue - stepSize) / stepSize, 0.001) * stepSize;
		}
		if (ImGui::IsMouseClicked(ImGuiMouseButton_Middle)) {
			val = 0;
		}
		val = clamp(val, -1, 1);
		if (val != previousValue) {
			set(iHovering, jHovering, val);
		}
	}

	ImGui::Dummy(ImVec2(w, h));

	char help[160];
	std::snprintf(help, sizeof(help),
		"Click with different mouse buttons to change values:\nLeft +%.2f.\nRight -%.2f.\nMiddle 0.", stepSize, stepSize);
	helpMarker(" ? ", help);

	if (hovering) return std::make_pair(iHovering, jHovering);
	return std::nullopt;
}
