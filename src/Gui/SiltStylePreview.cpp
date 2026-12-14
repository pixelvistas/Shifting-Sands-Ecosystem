/***********************************************************************
SiltStylePreview.cpp
See SiltStylePreview.h.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "SiltStylePreview.h"

#include "SiltMatrixEditor.h"
#include "SiltStyle.h"
#include "SiltWindow.h"
#include "IconsFontAwesome5.h"

#include <algorithm>

namespace
{
	ImVec4 hexColor(unsigned int rgb)
	{
		return ImVec4(((rgb >> 16) & 0xff) / 255.0f, ((rgb >> 8) & 0xff) / 255.0f, (rgb & 0xff) / 255.0f, 1.0f);
	}
}

SiltStylePreview::SiltStylePreview()
{
	// Species colours of the reference palette
	for (unsigned int rgb : {0x9b7fd1u, 0xe08a4fu, 0xeadfc4u, 0x4fb3a9u, 0xc9a14au, 0xd16f8eu}) {
		speciesColors.push_back(hexColor(rgb));
	}

	// Sample values on the 0.1 step grid, spanning [-1, 1]: (7i + 3j) mod 21 - 10, in tenths
	for (int i = 0; i < N; i++) {
		for (int j = 0; j < N; j++) {
			matrix[i][j] = ((7 * i + 3 * j) % 21 - 10) / 10.0;
		}
	}
}

void SiltStylePreview::draw(bool* open)
{
	if (!*open) return;

	ImGui::SetNextWindowSize(ImVec2(ImGui::GetFontSize() * 26, ImGui::GetFontSize() * 60), ImGuiCond_FirstUseEver);
	if (SiltWindow::begin(Title, open)) {

		ImGui::SeparatorText("Text");
		ImGui::Text("Base text");
		ImGui::TextDisabled("Disabled text");
		ImGui::TextLink("Text link");
		ImGui::Text(ICON_FA_PLAY " " ICON_FA_PAUSE " " ICON_FA_COG " " ICON_FA_LAYER_GROUP "  icons (Font Awesome 5)");

		ImGui::SeparatorText("Status");
		SiltStyle::statusText(SiltStyle::Status::Ok, ICON_FA_CHECK "  OK (Accent)");
		SiltStyle::statusText(SiltStyle::Status::Warning, ICON_FA_HOURGLASS_HALF "  Warning, in progress (Warning)");
		SiltStyle::statusText(SiltStyle::Status::Error, ICON_FA_TIMES "  Error (Danger)");

		ImGui::SeparatorText("Buttons");
		ImGui::Button("Button");
		ImGui::SameLine();
		ImGui::SmallButton("Small");
		ImGui::SameLine();
		ImGui::BeginDisabled();
		ImGui::Button("Disabled");
		ImGui::EndDisabled();
		ImGui::SameLine();
		ImGui::Button("Tooltip");
		ImGui::SetItemTooltip("Tooltip: PopupBg on Panel, text Base");

		if (ImGui::Button("Open popup")) {
			ImGui::OpenPopup("silt_preview_popup");
		}
		if (ImGui::BeginPopup("silt_preview_popup")) {
			ImGui::Text("Popup");
			ImGui::Separator();
			ImGui::Selectable("Selectable item");
			ImGui::MenuItem("Menu item", "Ctrl+M");
			ImGui::Checkbox("Check in popup", &checkB);
			ImGui::EndPopup();
		}

		ImGui::SeparatorText("Toggles");
		ImGui::Checkbox("Checkbox on", &checkA);
		ImGui::SameLine();
		ImGui::Checkbox("Checkbox off", &checkB);
		ImGui::RadioButton("Radio A", &radio, 0);
		ImGui::SameLine();
		ImGui::RadioButton("Radio B", &radio, 1);

		ImGui::SeparatorText("Inputs");
		ImGui::SliderFloat("Slider float", &sliderF, 0.0f, 1.0f);
		ImGui::SliderInt("Slider int", &sliderI, 1, 40);
		ImGui::DragFloat("Drag float", &dragF, 0.01f, 0.0f, 10.0f);
		ImGui::InputText("Input text", inputText, IM_ARRAYSIZE(inputText));
		ImGui::InputFloat("Input float", &inputF, 0.1f, 1.0f, "%.2f");
		const char* items[] = {"Elevation", "Water", "Vegetation"};
		ImGui::Combo("Combo", &combo, items, IM_ARRAYSIZE(items));

		if (ImGui::CollapsingHeader("Collapsing header", ImGuiTreeNodeFlags_DefaultOpen)) {
			ImGui::BulletText("Header, HeaderHovered, HeaderActive");
			if (ImGui::TreeNode("Tree node")) {
				ImGui::Text("Nested content");
				ImGui::TreePop();
			}
		}

		if (ImGui::BeginTabBar("silt_preview_tabs")) {
			if (ImGui::BeginTabItem("Tab one")) {
				ImGui::Text("TabSelected with overline");
				ImGui::EndTabItem();
			}
			if (ImGui::BeginTabItem("Tab two")) {
				ImGui::Text("Second tab");
				ImGui::EndTabItem();
			}
			ImGui::EndTabBar();
		}

		if (ImGui::BeginTable("silt_preview_table", 3, ImGuiTableFlags_Borders | ImGuiTableFlags_RowBg)) {
			ImGui::TableSetupColumn("Species");
			ImGui::TableSetupColumn("Count");
			ImGui::TableSetupColumn("Share");
			ImGui::TableHeadersRow();
			for (int row = 0; row < 3; row++) {
				ImGui::TableNextRow();
				ImGui::TableNextColumn(); ImGui::Text("Species %d", row + 1);
				ImGui::TableNextColumn(); ImGui::Text("%d", 120 * (row + 1));
				ImGui::TableNextColumn(); ImGui::Text("%.2f", (row + 1) / 6.0f);
			}
			ImGui::EndTable();
		}

		ImGui::SeparatorText("Matrix editor (6 x 6)");
		ImGui::TextDisabled("Left click +0.1, right click -0.1, middle click 0");
		SiltMatrixEditor::draw("preview", N, speciesColors,
			[this](int i, int j) { return matrix[i][j]; },
			[this](int i, int j, double v) { matrix[i][j] = v; },
			0.1, ImVec2(ImGui::GetContentRegionAvail().x, 0));
	}
	SiltWindow::end();
}
