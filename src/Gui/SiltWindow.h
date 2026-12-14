/***********************************************************************
SiltWindow.h
Floating, translucent tool windows in the manner of ALIEN's AlienWindow
(github.com/chrxh/alien, source/Gui/Impl/AlienWindow.cpp): every tool window
sets its background opacity just before ImGui::Begin.

Window positions and sizes persist through ImGui's own [Window] ini entries.
Whether a window is open is not stored by ImGui; registered windows store it
in a [SiltWindows][State] section of the same ini file.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "imgui.h"

namespace SiltWindow
{
	// Begins a tool window: SetNextWindowBgAlpha(0.9 * style.Alpha), or 0.95 when
	// maximized, then ImGui::Begin(title, open, flags). As with ImGui::Begin,
	// end() must be called whatever this returns.
	bool begin(const char* title, bool* open, ImGuiWindowFlags flags = 0, bool maximized = false);
	void end();

	// Registers a window's open flag for persistence. The flag must outlive the
	// ImGui context. Call before the first frame (before the ini file is read).
	void registerWindow(const char* title, bool* open);

	// Installs the ini settings handler. Call once after gui.setup(), before the
	// first frame.
	void setup();

	// Marks the ini file dirty after an open flag was changed outside begin()
	// (e.g. by a menu item), so the change is saved.
	void markDirty();
}
