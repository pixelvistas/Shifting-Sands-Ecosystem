/***********************************************************************
SiltSettings.cpp - shipped defaults and runtime copies of the settings files
This file is part of SILT, a fork of Magic Sand, distributed under the
GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "SiltSettings.h"
#include "ofMain.h"

void SiltSettings::installDefaults() {
	ofDirectory defaults(DefaultsDir);
	if (!defaults.exists()) {
		ofLogWarning("SiltSettings") << "installDefaults(): no defaults directory " << defaults.getAbsolutePath();
		return;
	}
	defaults.listDir();
	for (const auto& file : defaults) {
		if (!file.isFile())
			continue;
		std::string runtimePath = std::string(RuntimeDir) + file.getFileName();
		if (ofFile::doesFileExist(runtimePath))
			continue;
		if (ofFile::copyFromTo(file.getAbsolutePath(), runtimePath, true, false))
			ofLogNotice("SiltSettings") << "installDefaults(): created " << runtimePath << " from the shipped default";
		else
			ofLogError("SiltSettings") << "installDefaults(): could not create " << runtimePath;
	}
}
