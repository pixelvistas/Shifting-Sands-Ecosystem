/***********************************************************************
SiltStyle.cpp
SILT interface theme, taken from ALIEN's source/Gui/Impl/StyleService.cpp
(dark mode) and MainLoopController::pushGlobalStyle(). Every value below is
ALIEN's; see SiltStyle.h.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "SiltStyle.h"

#include "ofxImGui.h"
#include "IconsFontAwesome5.h"
#include <GLFW/glfw3.h>

#ifndef IMGUI_ENABLE_FREETYPE
#error "SILT's theme requires the FreeType font loader: define OFXIMGUI_FONTLOADER_FREETYPE (PATCHES.md, section 1)."
#endif
#include "imgui_freetype.h"

namespace
{
	float g_contentScale = 1.0f;

	// ---- ALIEN StyleService::setupPalette(), dark-mode branch -------------------------
	ImColor const BackgroundColor   = ImColor::HSV(0.583f, 0.316f, 0.075f);  // #0d1013
	ImColor const PanelColor        = ImColor::HSV(0.583f, 0.323f, 0.122f);  // #151a1f
	ImColor const RaisedColor       = ImColor::HSV(0.583f, 0.333f, 0.165f);  // #1c232a
	ImColor const InputColor        = ImColor::HSV(0.583f, 0.350f, 0.157f);  // #1a2128
	ImColor const LineColor         = ImColor::HSV(0.574f, 0.310f, 0.227f);  // #28323a
	ImColor const LineSoftColor     = ImColor::HSV(0.578f, 0.326f, 0.180f);  // #1f272e
	ImColor const TextStrongColor   = ImColor::HSV(0.0f, 0.0f, 1.0f);        // #ffffff
	ImColor const TextBaseColor     = ImColor::HSV(0.564f, 0.055f, 0.925f);  // #dfe7ec
	ImColor const TextDimColor      = ImColor::HSV(0.570f, 0.158f, 0.647f);  // #8b9aa5
	ImColor const TextFaintColor    = ImColor::HSV(0.570f, 0.222f, 0.459f);  // #5b6a75
	ImColor const AccentColor       = ImColor::HSV(0.484f, 0.587f, 0.816f);  // #56d0c4
	ImColor const AccentDeepColor   = ImColor::HSV(0.490f, 0.556f, 0.247f);  // #1c3f3d
	ImColor const AccentLineColor   = ImColor::HSV(0.487f, 0.569f, 0.427f);  // #2f6d68

	ImColor const HeaderColor                = AccentDeepColor;
	ImColor const HeaderActiveColor          = ImColor::HSV(0.489f, 0.548f, 0.329f);  // #265451
	ImColor const HeaderHoveredColor         = RaisedColor;
	ImColor const ActionButtonHoveredColor   = ImColor::HSV(0.583f, 0.321f, 0.220f);  // #262f38
	ImColor const TableHeaderColor           = PanelColor;
	ImColor const TableRowAltColor           = ImColor::HSV(0.583f, 0.323f, 0.122f, 0.4f);

	// ---- ALIEN Const: unscaled global style (MainLoopController::pushGlobalStyle) -----
	float const SliderBarWidth  = 30.0f;  // ImGuiStyleVar_GrabMinSize
	float const WindowsRounding = 10.0f;  // ImGuiStyleVar_WindowRounding

	// ---- Fonts (StyleService::setup(): default font, 16 px, Font Awesome merged) -----
	float const DefaultFontSize = 16.0f;
	char const* const TextFontFile = "fonts/DroidSans.ttf";
	char const* const IconFontFile = "fonts/fa-solid-900.ttf";

	// ALIEN StyleService::setupSizes()
	void setupSizes(ImGuiStyle& style)
	{
		style.FrameRounding = SiltStyle::scale(6.0f);
		style.ChildRounding = SiltStyle::scale(8.0f);
		style.PopupRounding = SiltStyle::scale(8.0f);
		style.GrabRounding = SiltStyle::scale(6.0f);
		style.ScrollbarRounding = SiltStyle::scale(6.0f);
		style.TabRounding = SiltStyle::scale(6.0f);
	}

	// ALIEN StyleService::setupColors(), slot for slot
	void setupColors(ImGuiStyle& style)
	{
		auto transparent = ImColor::HSV(0.0f, 0.0f, 0.0f, 0.0f);

		style.Colors[ImGuiCol_Text] = TextBaseColor.Value;
		style.Colors[ImGuiCol_TextDisabled] = TextFaintColor.Value;

		style.Colors[ImGuiCol_WindowBg] = BackgroundColor.Value;
		style.Colors[ImGuiCol_ChildBg] = transparent.Value;
		style.Colors[ImGuiCol_PopupBg] = PanelColor.Value;
		style.Colors[ImGuiCol_Border] = LineColor.Value;
		style.Colors[ImGuiCol_BorderShadow] = transparent.Value;

		style.Colors[ImGuiCol_FrameBg] = InputColor.Value;
		style.Colors[ImGuiCol_FrameBgHovered] = RaisedColor.Value;
		style.Colors[ImGuiCol_FrameBgActive] = RaisedColor.Value;

		style.Colors[ImGuiCol_TitleBg] = PanelColor.Value;
		style.Colors[ImGuiCol_TitleBgActive] = PanelColor.Value;
		style.Colors[ImGuiCol_TitleBgCollapsed] = BackgroundColor.Value;
		style.Colors[ImGuiCol_MenuBarBg] = PanelColor.Value;

		style.Colors[ImGuiCol_ScrollbarBg] = transparent.Value;
		style.Colors[ImGuiCol_ScrollbarGrab] = LineColor.Value;
		style.Colors[ImGuiCol_ScrollbarGrabHovered] = TextFaintColor.Value;
		style.Colors[ImGuiCol_ScrollbarGrabActive] = AccentLineColor.Value;

		style.Colors[ImGuiCol_CheckMark] = AccentColor.Value;
		style.Colors[ImGuiCol_TextLink] = AccentColor.Value;
		style.Colors[ImGuiCol_SliderGrab] = AccentLineColor.Value;
		style.Colors[ImGuiCol_SliderGrabActive] = AccentColor.Value;

		style.Colors[ImGuiCol_Button] = RaisedColor.Value;
		style.Colors[ImGuiCol_ButtonHovered] = ActionButtonHoveredColor.Value;
		style.Colors[ImGuiCol_ButtonActive] = AccentDeepColor.Value;

		style.Colors[ImGuiCol_Header] = HeaderColor.Value;
		style.Colors[ImGuiCol_HeaderHovered] = HeaderHoveredColor.Value;
		style.Colors[ImGuiCol_HeaderActive] = HeaderActiveColor.Value;

		style.Colors[ImGuiCol_Separator] = LineSoftColor.Value;
		style.Colors[ImGuiCol_SeparatorHovered] = AccentLineColor.Value;
		style.Colors[ImGuiCol_SeparatorActive] = AccentColor.Value;

		style.Colors[ImGuiCol_ResizeGrip] = LineColor.Value;
		style.Colors[ImGuiCol_ResizeGripHovered] = AccentLineColor.Value;
		style.Colors[ImGuiCol_ResizeGripActive] = AccentColor.Value;

		style.Colors[ImGuiCol_Tab] = PanelColor.Value;
		style.Colors[ImGuiCol_TabHovered] = HeaderActiveColor.Value;
		style.Colors[ImGuiCol_TabSelected] = AccentDeepColor.Value;
		style.Colors[ImGuiCol_TabSelectedOverline] = AccentColor.Value;
		style.Colors[ImGuiCol_TabDimmed] = BackgroundColor.Value;
		style.Colors[ImGuiCol_TabDimmedSelected] = PanelColor.Value;
		style.Colors[ImGuiCol_TabDimmedSelectedOverline] = AccentLineColor.Value;

		style.Colors[ImGuiCol_TableHeaderBg] = TableHeaderColor.Value;
		style.Colors[ImGuiCol_TableBorderStrong] = LineColor.Value;
		style.Colors[ImGuiCol_TableBorderLight] = LineSoftColor.Value;
		style.Colors[ImGuiCol_TableRowBg] = transparent.Value;
		style.Colors[ImGuiCol_TableRowBgAlt] = TableRowAltColor.Value;

		style.Colors[ImGuiCol_TextSelectedBg] = AccentDeepColor.Value;
		style.Colors[ImGuiCol_DragDropTarget] = AccentColor.Value;
		style.Colors[ImGuiCol_NavCursor] = AccentLineColor.Value;
	}

	// ALIEN StyleService::setup(): Droid Sans 16 px with Font Awesome Solid merged in.
	// ALIEN applies LightHinting to the merged icon font only (configMerge); the text
	// font is added with a default configuration.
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
		configMerge.FontLoaderFlags = ImGuiFreeTypeLoaderFlags_LightHinting;  // ALIEN: ImGuiFreeTypeBuilderFlags_LightHinting (renamed in ImGui 1.92)
		static const ImWchar rangesIcons[] = {ICON_MIN_FA, ICON_MAX_FA, 0};
		if (gui.addFont(IconFontFile, size, &configMerge, rangesIcons) == nullptr) {
			ofLogError("SiltStyle") << "could not load " << ofToDataPath(IconFontFile, true);
		}
	}
}

void SiltStyle::setup(ofxImGui::Gui& gui, GLFWwindow* window)
{
	float yScale = 1.0f;
	if (window != nullptr) {
		glfwGetWindowContentScale(window, &g_contentScale, &yScale);  // horizontal scale, as ALIEN
	}
	if (g_contentScale <= 0.0f) {
		g_contentScale = 1.0f;
	}

	// Start from Dear ImGui's default style, as ALIEN does (ofxImGui's setup() has
	// applied its own DefaultTheme, which ALIEN does not have).
	auto& style = ImGui::GetStyle();
	style = ImGuiStyle();
	style.ScaleAllSizes(g_contentScale);

	setupSizes(style);
	setupColors(style);

	// MainLoopController::pushGlobalStyle(): pushed every frame there, unscaled.
	// SILT sets them once; the values are the same.
	style.GrabMinSize = SliderBarWidth;
	style.WindowRounding = WindowsRounding;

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
