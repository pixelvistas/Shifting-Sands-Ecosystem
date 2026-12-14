/***********************************************************************
SiltStyle.h
SILT interface theme: colour tokens, status colours, sizes and fonts,
applied once to the Dear ImGui context of the main window.

The colour tokens were sampled from SILT's microcosm output and its microcosm
palette (see docs/PROCESS_NOTES.md). Every interface colour is a token or a
shade derived from tokens in SiltStyle.cpp.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "imgui.h"

struct GLFWwindow;
namespace ofxImGui { class Gui; }

namespace SiltStyle
{
	// ---- Colour tokens ------------------------------------------------------------
	namespace Token
	{
		constexpr ImU32 rgb(unsigned int hex) { return IM_COL32((hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff, 0xff); }

		constexpr ImU32 Background      = rgb(0x0b0a0e);
		constexpr ImU32 Panel           = rgb(0x15121b);
		constexpr ImU32 Raised          = rgb(0x1e1a26);
		constexpr ImU32 Line            = rgb(0x2e2838);
		constexpr ImU32 Text            = rgb(0xece4ea);
		constexpr ImU32 TextDim         = rgb(0x9a8f9e);
		constexpr ImU32 Accent          = rgb(0x7bc491);
		constexpr ImU32 AccentSecondary = rgb(0x7c5978);
		constexpr ImU32 Warning         = rgb(0xc9a14a);
		constexpr ImU32 Danger          = rgb(0xd16f8e);
	}

	// Token as a float colour, with optional alpha.
	ImVec4 color(ImU32 token, float alpha = 1.0f);
	// Linear blend a + (b - a) * t of two colours (alpha included), t in [0, 1].
	ImVec4 mix(const ImVec4& a, const ImVec4& b, float t);

	// ---- Status colours -------------------------------------------------------------
	// Ok: Accent. Warning (also in-progress states): Warning. Error: Danger.
	enum class Status { Ok, Warning, Error };
	ImVec4 statusColor(Status status);
	// ImGui::TextColored with the colour of 'status'.
	void statusText(Status status, const char* fmt, ...) IM_FMTARGS(2);

	// ---- Windows --------------------------------------------------------------------
	// Background opacity of every tool window (90 %; 95 % for a maximized window),
	// multiplied by ImGuiStyle::Alpha at use (SiltWindow::begin).
	constexpr float WindowAlpha = 0.9f;
	constexpr float MaximizedWindowAlpha = 0.95f;

	// Applies the theme once, after gui.setup(): resets the style, scales all sizes by
	// the content scale of 'window', sets the roundings and colours, and loads Droid
	// Sans with Font Awesome 5 Free Solid merged in (bin/data/fonts/).
	void setup(ofxImGui::Gui& gui, GLFWwindow* window);

	// Content scale of the main window (glfwGetWindowContentScale, horizontal),
	// as determined in setup(); 1 before setup().
	float contentScale();

	// value * contentScale()
	float scale(float value);
}
