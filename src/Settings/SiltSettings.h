/***********************************************************************
SiltSettings.h - shipped defaults and runtime copies of the settings files
This file is part of SILT, a fork of Magic Sand, distributed under the
GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include <string>

// The repository ships default settings in bin/data/settings/defaults/ (tracked).
// The app reads and writes its runtime copies in bin/data/settings/ (gitignored),
// so running the app never modifies a tracked file.
namespace SiltSettings {

	// Directory of the shipped defaults and of the runtime copies, relative to bin/data
	constexpr const char* DefaultsDir = "settings/defaults/";
	constexpr const char* RuntimeDir = "settings/";

	// Copy every shipped default that has no runtime copy yet into RuntimeDir.
	// Existing runtime files are never overwritten. Call once, before any module loads its settings.
	void installDefaults();
}
