/***********************************************************************
SiltWindow.cpp
See SiltWindow.h.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "SiltWindow.h"
#include "SiltStyle.h"

#include "imgui_internal.h"  // ImGuiSettingsHandler, AddSettingsHandler, MarkIniSettingsDirty

#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace
{
	struct RegisteredWindow
	{
		std::string title;
		bool* open;
	};
	std::vector<RegisteredWindow> g_windows;

	char const* const HandlerTypeName = "SiltWindows";

	void* readOpen(ImGuiContext*, ImGuiSettingsHandler*, const char* name)
	{
		// One entry, [SiltWindows][State]; any non-null pointer selects it.
		return std::strcmp(name, "State") == 0 ? (void*)&g_windows : nullptr;
	}

	void readLine(ImGuiContext*, ImGuiSettingsHandler*, void*, const char* line)
	{
		// "<title>=<0|1>"; the title may contain spaces but not '='.
		const char* eq = std::strrchr(line, '=');
		if (eq == nullptr) return;
		std::string title(line, eq - line);
		int value = 0;
		if (std::sscanf(eq + 1, "%d", &value) != 1) return;
		for (auto& w : g_windows) {
			if (w.title == title) *w.open = value != 0;
		}
	}

	void writeAll(ImGuiContext*, ImGuiSettingsHandler* handler, ImGuiTextBuffer* buf)
	{
		buf->appendf("[%s][State]\n", handler->TypeName);
		for (auto const& w : g_windows) {
			buf->appendf("%s=%d\n", w.title.c_str(), *w.open ? 1 : 0);
		}
		buf->append("\n");
	}
}

bool SiltWindow::begin(const char* title, bool* open, ImGuiWindowFlags flags, bool maximized)
{
	float const alpha = maximized ? SiltStyle::MaximizedWindowAlpha : SiltStyle::WindowAlpha;
	ImGui::SetNextWindowBgAlpha(alpha * ImGui::GetStyle().Alpha);

	bool const wasOpen = open == nullptr || *open;
	bool const visible = ImGui::Begin(title, open, flags);
	if (open != nullptr && wasOpen != *open) {
		markDirty();  // closed with the title-bar button
	}
	return visible;
}

void SiltWindow::end()
{
	ImGui::End();
}

void SiltWindow::registerWindow(const char* title, bool* open)
{
	g_windows.push_back({title, open});
}

void SiltWindow::setup()
{
	ImGuiSettingsHandler handler;
	handler.TypeName = HandlerTypeName;
	handler.TypeHash = ImHashStr(HandlerTypeName);
	handler.ReadOpenFn = readOpen;
	handler.ReadLineFn = readLine;
	handler.WriteAllFn = writeAll;
	ImGui::AddSettingsHandler(&handler);
}

void SiltWindow::markDirty()
{
	ImGui::MarkIniSettingsDirty();
}
