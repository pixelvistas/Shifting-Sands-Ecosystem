/***********************************************************************
SiltStyle.cpp
SILT interface theme; see SiltStyle.h. Every colour slot is set from the
SILT colour tokens or from shades derived from them below.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "SiltStyle.h"

#include "ofxImGui.h"
#include "IconsFontAwesome5.h"
#include <GLFW/glfw3.h>
#include <cstdarg>

#ifndef IMGUI_ENABLE_FREETYPE
#error "SILT's theme requires the FreeType font loader: define OFXIMGUI_FONTLOADER_FREETYPE (PATCHES.md, section 1)."
#endif
#include "imgui_freetype.h"

using namespace SiltStyle;

namespace
{
	float g_contentScale = 1.0f;

	// ---- Sizes (scaled by the content scale in setup()) -------------------------------
	float const WindowRounding    = 10.0f;
	float const ChildRounding     = 8.0f;
	float const PopupRounding     = 8.0f;
	float const FrameRounding     = 6.0f;
	float const GrabRounding      = 6.0f;
	float const ScrollbarRounding = 6.0f;
	float const TabRounding       = 6.0f;

	// ---- Fonts: Droid Sans 16 px, Font Awesome 5 Free Solid merged in ------------------
	float const DefaultFontSize = 16.0f;
	char const* const TextFontFile = "fonts/DroidSans.ttf";
	char const* const IconFontFile = "fonts/fa-solid-900.ttf";

	void setupSizes(ImGuiStyle& style)
	{
		style.WindowRounding = scale(WindowRounding);
		style.ChildRounding = scale(ChildRounding);
		style.PopupRounding = scale(PopupRounding);
		style.FrameRounding = scale(FrameRounding);
		style.GrabRounding = scale(GrabRounding);
		style.ScrollbarRounding = scale(ScrollbarRounding);
		style.TabRounding = scale(TabRounding);
	}

	void setupColors(ImGuiStyle& style)
	{
		ImVec4 const background = color(Token::Background);
		ImVec4 const panel      = color(Token::Panel);
		ImVec4 const raised     = color(Token::Raised);
		ImVec4 const line       = color(Token::Line);
		ImVec4 const text       = color(Token::Text);
		ImVec4 const textDim    = color(Token::TextDim);
		ImVec4 const accent     = color(Token::Accent);
		ImVec4 const secondary  = color(Token::AccentSecondary);
		ImVec4 const warning    = color(Token::Warning);
		ImVec4 const transparent(0, 0, 0, 0);

		// Derived shades. Hover lifts a surface towards Text; active tints it with
		// the accent of its role. Headers and tabs use Accent secondary, deepened
		// towards Background at rest and full strength when active.
		ImVec4 const raisedHovered    = mix(raised, text, 0.08f);
		ImVec4 const raisedActive     = mix(raised, accent, 0.30f);
		ImVec4 const lineHovered      = mix(line, text, 0.15f);
		ImVec4 const lineSoft         = mix(line, background, 0.40f);
		ImVec4 const secondaryRest    = mix(secondary, background, 0.45f);
		ImVec4 const secondaryHovered = mix(secondary, background, 0.20f);
		ImVec4 const secondaryDimmed  = mix(secondary, background, 0.70f);
		ImVec4 const accentRest       = mix(accent, background, 0.25f);

		ImVec4* c = style.Colors;

		c[ImGuiCol_Text] = text;
		c[ImGuiCol_TextDisabled] = textDim;
		c[ImGuiCol_TextLink] = accent;
		c[ImGuiCol_TextSelectedBg] = color(Token::Accent, 0.30f);
		c[ImGuiCol_InputTextCursor] = text;

		c[ImGuiCol_WindowBg] = background;
		c[ImGuiCol_ChildBg] = transparent;
		c[ImGuiCol_PopupBg] = panel;
		c[ImGuiCol_MenuBarBg] = panel;
		c[ImGuiCol_Border] = line;
		c[ImGuiCol_BorderShadow] = transparent;

		c[ImGuiCol_TitleBg] = panel;
		c[ImGuiCol_TitleBgActive] = raised;
		c[ImGuiCol_TitleBgCollapsed] = background;

		c[ImGuiCol_FrameBg] = raised;
		c[ImGuiCol_FrameBgHovered] = raisedHovered;
		c[ImGuiCol_FrameBgActive] = raisedActive;

		c[ImGuiCol_Button] = raised;
		c[ImGuiCol_ButtonHovered] = raisedHovered;
		c[ImGuiCol_ButtonActive] = raisedActive;

		c[ImGuiCol_CheckMark] = accent;
		c[ImGuiCol_CheckboxSelectedBg] = raised;
		c[ImGuiCol_SliderGrab] = accentRest;
		c[ImGuiCol_SliderGrabActive] = accent;

		c[ImGuiCol_Header] = secondaryRest;
		c[ImGuiCol_HeaderHovered] = secondaryHovered;
		c[ImGuiCol_HeaderActive] = secondary;

		c[ImGuiCol_Separator] = line;
		c[ImGuiCol_SeparatorHovered] = secondary;
		c[ImGuiCol_SeparatorActive] = accent;

		c[ImGuiCol_ResizeGrip] = line;
		c[ImGuiCol_ResizeGripHovered] = secondary;
		c[ImGuiCol_ResizeGripActive] = accent;

		c[ImGuiCol_ScrollbarBg] = transparent;
		c[ImGuiCol_ScrollbarGrab] = line;
		c[ImGuiCol_ScrollbarGrabHovered] = lineHovered;
		c[ImGuiCol_ScrollbarGrabActive] = secondary;

		c[ImGuiCol_Tab] = panel;
		c[ImGuiCol_TabHovered] = secondaryHovered;
		c[ImGuiCol_TabSelected] = secondaryRest;
		c[ImGuiCol_TabSelectedOverline] = accent;
		c[ImGuiCol_TabDimmed] = background;
		c[ImGuiCol_TabDimmedSelected] = secondaryDimmed;
		c[ImGuiCol_TabDimmedSelectedOverline] = line;

		c[ImGuiCol_DockingPreview] = color(Token::Accent, 0.40f);
		c[ImGuiCol_DockingEmptyBg] = background;

		c[ImGuiCol_PlotLines] = accent;
		c[ImGuiCol_PlotLinesHovered] = warning;
		c[ImGuiCol_PlotHistogram] = accent;
		c[ImGuiCol_PlotHistogramHovered] = warning;

		c[ImGuiCol_TableHeaderBg] = panel;
		c[ImGuiCol_TableBorderStrong] = line;
		c[ImGuiCol_TableBorderLight] = lineSoft;
		c[ImGuiCol_TableRowBg] = transparent;
		c[ImGuiCol_TableRowBgAlt] = color(Token::Panel, 0.40f);

		c[ImGuiCol_TreeLines] = line;
		c[ImGuiCol_DragDropTarget] = accent;
		c[ImGuiCol_DragDropTargetBg] = color(Token::Accent, 0.15f);
		c[ImGuiCol_UnsavedMarker] = warning;

		c[ImGuiCol_NavCursor] = accent;
		c[ImGuiCol_NavWindowingHighlight] = color(Token::Accent, 0.70f);
		c[ImGuiCol_NavWindowingDimBg] = color(Token::Background, 0.60f);
		c[ImGuiCol_ModalWindowDimBg] = color(Token::Background, 0.60f);
	}

	// Droid Sans with Font Awesome Solid merged in; light hinting for the icons.
	void setupFonts(ofxImGui::Gui& gui)
	{
		float const size = DefaultFontSize * g_contentScale;

		ImFont* textFont = gui.addFont(TextFontFile, size, nullptr, nullptr, true);
		if (textFont == nullptr) {
			ofLogError("SiltStyle") << "could not load " << ofToDataPath(TextFontFile, true);
			return;
		}

		ImFontConfig configMerge;
		configMerge.MergeMode = true;
		configMerge.FontLoaderFlags = ImGuiFreeTypeLoaderFlags_LightHinting;
		static const ImWchar rangesIcons[] = {ICON_MIN_FA, ICON_MAX_FA, 0};
		if (gui.addFont(IconFontFile, size, &configMerge, rangesIcons) == nullptr) {
			ofLogError("SiltStyle") << "could not load " << ofToDataPath(IconFontFile, true);
		}
	}
}

ImVec4 SiltStyle::color(ImU32 token, float alpha)
{
	ImVec4 v = ImGui::ColorConvertU32ToFloat4(token);
	v.w = alpha;
	return v;
}

ImVec4 SiltStyle::mix(const ImVec4& a, const ImVec4& b, float t)
{
	return ImVec4(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, a.w + (b.w - a.w) * t);
}

ImVec4 SiltStyle::statusColor(Status status)
{
	switch (status) {
	case Status::Ok:      return color(Token::Accent);
	case Status::Warning: return color(Token::Warning);
	case Status::Error:   return color(Token::Danger);
	}
	return color(Token::Text);
}

void SiltStyle::statusText(Status status, const char* fmt, ...)
{
	va_list args;
	va_start(args, fmt);
	ImGui::PushStyleColor(ImGuiCol_Text, statusColor(status));
	ImGui::TextV(fmt, args);
	ImGui::PopStyleColor();
	va_end(args);
}

void SiltStyle::setup(ofxImGui::Gui& gui, GLFWwindow* window)
{
	float yScale = 1.0f;
	if (window != nullptr) {
		glfwGetWindowContentScale(window, &g_contentScale, &yScale);
	}
	if (g_contentScale <= 0.0f) {
		g_contentScale = 1.0f;
	}

	// Start from Dear ImGui's default style (ofxImGui's setup() applies its own theme),
	// then scale every size by the content scale.
	auto& style = ImGui::GetStyle();
	style = ImGuiStyle();
	style.ScaleAllSizes(g_contentScale);

	setupSizes(style);
	setupColors(style);
	setupFonts(gui);

	ofLogNotice("SiltStyle") << "theme applied, content scale " << g_contentScale;
}

float SiltStyle::contentScale()
{
	return g_contentScale;
}

float SiltStyle::scale(float value)
{
	return g_contentScale * value;
}
