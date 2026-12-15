/***********************************************************************
GpuFrameTimer.cpp - see GpuFrameTimer.h

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "GpuFrameTimer.h"

namespace
{
	bool resultAvailable(GLuint query)
	{
		GLint available = 0;
		glGetQueryObjectiv(query, GL_QUERY_RESULT_AVAILABLE, &available);
		return available != 0;
	}

	GLuint64 result(GLuint query)
	{
		GLuint64 value = 0;
		glGetQueryObjectui64v(query, GL_QUERY_RESULT, &value);
		return value;
	}
}

void GpuFrameTimer::beginMain()
{
	if (mainBegin[0] == 0) {
		glGenQueries(Latency, mainBegin);
		glGenQueries(Latency, mainEnd);
	}
	int const slot = mainFrame % Latency;
	// The slot is reused: read its result first, if the GPU has finished it.
	if (mainIssued[slot] && resultAvailable(mainEnd[slot])) {
		mainResultMs = (result(mainEnd[slot]) - result(mainBegin[slot])) * 1e-6;
		mainValid = true;
		mainIssued[slot] = false;
	}
	if (!mainIssued[slot]) {
		glQueryCounter(mainBegin[slot], GL_TIMESTAMP);
		mainOpen = true;
	}
}

void GpuFrameTimer::endMain()
{
	if (!mainOpen) return;
	int const slot = mainFrame % Latency;
	glQueryCounter(mainEnd[slot], GL_TIMESTAMP);
	mainIssued[slot] = true;
	mainOpen = false;
	mainFrame++;
}

void GpuFrameTimer::beginProjector()
{
	if (projector[0] == 0) glGenQueries(Latency, projector);
	int const slot = projectorFrame % Latency;
	if (projectorIssued[slot] && resultAvailable(projector[slot])) {
		projectorResultMs = result(projector[slot]) * 1e-6;
		projectorIssued[slot] = false;
	}
	if (!projectorIssued[slot]) {
		glBeginQuery(GL_TIME_ELAPSED, projector[slot]);
		projectorOpen = true;
	}
}

void GpuFrameTimer::endProjector()
{
	if (!projectorOpen) return;
	glEndQuery(GL_TIME_ELAPSED);
	projectorIssued[projectorFrame % Latency] = true;
	projectorOpen = false;
	projectorFrame++;
}
