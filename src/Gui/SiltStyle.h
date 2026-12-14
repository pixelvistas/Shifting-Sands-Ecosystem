/***********************************************************************
SiltStyle.h
SILT interface theme: the dark-mode palette, sizes and fonts of ALIEN
(github.com/chrxh/alien, source/Gui/Impl/StyleService.cpp), applied once to
the Dear ImGui context of the main window.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "imgui.h"

struct GLFWwindow;
namespace ofxImGui { class Gui; }

namespace SiltStyle
{
	// Window background opacity used by every tool window (ALIEN Const::WindowAlpha /
	// Const::MaximizedWindowAlpha), multiplied by ImGuiStyle::Alpha at use.
	constexpr float WindowAlpha = 0.9f;
	constexpr float MaximizedWindowAlpha = 0.95f;

	// Applies the theme once, after gui.setup(): resets the style, scales all sizes
	// by the content scale of 'window', sets ALIEN's roundings and colours, and loads
	// Droid Sans with Font Awesome 5 Free Solid merged in (bin/data/fonts/).
	void setup(ofxImGui::Gui& gui, GLFWwindow* window);

	// Content scale of the main window (glfwGetWindowContentScale, horizontal),
	// as determined in setup(); 1 before setup().
	float contentScale();

	// value * contentScale(), as ALIEN's scale().
	float scale(float value);
}
