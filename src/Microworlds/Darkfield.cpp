/***********************************************************************
Darkfield.cpp - see Darkfield.h

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "Darkfield.h"

namespace
{
	const std::string ShaderDir = "shaders/microworlds/darkfield/";

	GLuint makeTexture(GLenum format, const glm::ivec2& size)
	{
		GLuint tex = 0;
		glGenTextures(1, &tex);
		glBindTexture(GL_TEXTURE_2D, tex);
		glTexStorage2D(GL_TEXTURE_2D, 1, format, size.x, size.y);
		glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
		glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
		glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
		glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
		glBindTexture(GL_TEXTURE_2D, 0);
		return tex;
	}

	GLuint makeFbo(GLuint tex)
	{
		GLuint fbo = 0;
		glGenFramebuffers(1, &fbo);
		glBindFramebuffer(GL_FRAMEBUFFER, fbo);
		glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0);
		return fbo;
	}

	void bindTexture(int unit, GLuint tex)
	{
		glActiveTexture(GL_TEXTURE0 + unit);
		glBindTexture(GL_TEXTURE_2D, tex);
	}
}

void Darkfield::setup()
{
	brightShader.load(ShaderDir + "fullscreen.vert", ShaderDir + "bright.frag");
	blurShader.load(ShaderDir + "fullscreen.vert", ShaderDir + "blur.frag");
	presentShader.load(ShaderDir + "fullscreen.vert", ShaderDir + "present.frag");
}

Darkfield::Target& Darkfield::current()
{
	return targets[targetKey ? targetKey : (const void*)ofGetCurrentWindow().get()];
}

double Darkfield::sceneLight()
{
	Target& t = current();
	if (!t.sceneTex) return 0.0;
	std::vector<float> rgba((size_t)t.size.x * t.size.y * 4);
	glBindTexture(GL_TEXTURE_2D, t.sceneTex);
	glPixelStorei(GL_PACK_ALIGNMENT, 4);
	glGetTexImage(GL_TEXTURE_2D, 0, GL_RGBA, GL_FLOAT, rgba.data());
	glBindTexture(GL_TEXTURE_2D, 0);
	double sum = 0.0;
	for (size_t i = 0; i < rgba.size(); i += 4)
		sum += 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
	return sum;
}

void Darkfield::allocate(Target& t, const glm::ivec2& size)
{
	if (t.sceneTex) {
		glDeleteTextures(1, &t.sceneTex);
		glDeleteTextures(2, t.glowTex);
		glDeleteFramebuffers(1, &t.sceneFbo);
		glDeleteFramebuffers(2, t.glowFbo);
	}
	t.size = size;
	glm::ivec2 const quarter = glm::max(size / 4, glm::ivec2(1));
	t.sceneTex = makeTexture(GL_RGBA16F, size);
	t.sceneFbo = makeFbo(t.sceneTex);
	for (int i = 0; i < 2; i++) {
		t.glowTex[i] = makeTexture(GL_RGBA16F, quarter);
		t.glowFbo[i] = makeFbo(t.glowTex[i]);
	}
	if (!t.emptyVao) glGenVertexArrays(1, &t.emptyVao);
}

void Darkfield::beginScene(const glm::ivec2& sizePx)
{
	Target& t = current();
	glm::ivec2 const size = glm::max(sizePx, glm::ivec2(1));
	glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &t.savedFbo);
	glGetIntegerv(GL_VIEWPORT, t.savedViewport);
	if (t.size != size) allocate(t, size);
	glBindFramebuffer(GL_FRAMEBUFFER, t.sceneFbo);
	glViewport(0, 0, size.x, size.y);
	glClearColor(0, 0, 0, 0);
	glClear(GL_COLOR_BUFFER_BIT);
	glEnable(GL_BLEND);
	glBlendEquation(GL_FUNC_ADD);
	glBlendFunc(GL_ONE, GL_ONE);
}

void Darkfield::endScene()
{
	Target& t = current();
	glBindFramebuffer(GL_FRAMEBUFFER, t.savedFbo);
	glViewport(t.savedViewport[0], t.savedViewport[1], t.savedViewport[2], t.savedViewport[3]);
}

void Darkfield::present(const ofRectangle& targetPx, float pxPerMm, const Optics& optics)
{
	Target& t = current();
	if (!t.sceneTex) return;
	GLint saved = 0, viewport[4];
	glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &saved);
	glGetIntegerv(GL_VIEWPORT, viewport);
	glm::ivec2 const quarter = glm::max(t.size / 4, glm::ivec2(1));
	glBindVertexArray(t.emptyVao);
	glDisable(GL_BLEND);

	// 1. Glow: the scene above the threshold, at a quarter of the resolution
	//    (each output texel averages its 4 x 4 block with four bilinear taps),
	//    then blurred along x and y. Its sigma follows the window's scale.
	glBindFramebuffer(GL_FRAMEBUFFER, t.glowFbo[0]);
	glViewport(0, 0, quarter.x, quarter.y);
	brightShader.begin();
	bindTexture(0, t.sceneTex);
	brightShader.setUniform1i("scene", 0);
	brightShader.setUniform2f("sceneSize", t.size.x, t.size.y);
	brightShader.setUniform1f("threshold", optics.glowThreshold);
	glDrawArrays(GL_TRIANGLES, 0, 3);
	brightShader.end();
	float const sigma = ofClamp(optics.glowRadiusMm * pxPerMm / 4.0f, 0.5f, 16.0f);
	blurShader.begin();
	blurShader.setUniform1i("source", 0);
	blurShader.setUniform1f("sigma", sigma);
	for (int pass = 0; pass < 2; pass++) {
		glBindFramebuffer(GL_FRAMEBUFFER, t.glowFbo[1 - pass]);
		bindTexture(0, t.glowTex[pass]);
		blurShader.setUniform2f("direction", pass == 0 ? 1.0f : 0.0f, pass == 0 ? 0.0f : 1.0f);
		blurShader.setUniform2f("sourceSize", quarter.x, quarter.y);
		glDrawArrays(GL_TRIANGLES, 0, 3);
	}
	blurShader.end();
	markPass("halo");

	// 2. Present, added to the window inside targetPx (GL's origin is bottom left)
	glBindFramebuffer(GL_FRAMEBUFFER, saved);
	int const winH = targetKey ? keyOutputHeight : ofGetHeight();
	glm::ivec2 const origin((int)std::round(targetPx.x), winH - (int)std::round(targetPx.y) - t.size.y);
	glViewport(origin.x, origin.y, t.size.x, t.size.y);
	glEnable(GL_BLEND);
	glBlendEquation(GL_FUNC_ADD);
	glBlendFunc(GL_ONE, GL_ONE);
	presentShader.begin();
	bindTexture(0, t.sceneTex);
	bindTexture(1, t.glowTex[0]);
	presentShader.setUniform1i("scene", 0);
	presentShader.setUniform1i("glow", 1);
	presentShader.setUniform2f("origin", origin.x, origin.y);
	presentShader.setUniform2f("size", t.size.x, t.size.y);
	presentShader.setUniform1f("glowGain", optics.glowGain);
	presentShader.setUniform1f("exposure", optics.exposure);
	presentShader.setUniform1f("knee", optics.knee);
	presentShader.setUniform1f("blackLevel", optics.blackLevel);
	glDrawArrays(GL_TRIANGLES, 0, 3);
	presentShader.end();
	markPass("present");

	bindTexture(1, 0);
	bindTexture(0, 0);
	glBindVertexArray(0);
	glViewport(viewport[0], viewport[1], viewport[2], viewport[3]);
	glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
}

void Darkfield::beginTiming()
{
	Target& t = current();
	int const slot = t.frame % Target::Frames;
	if (!t.queries[slot][0]) glGenQueries(Target::MaxMarks, t.queries[slot]);
	if (t.frame >= Target::Frames) readTiming(t, slot);  // this slot's previous frame
	t.markNames[slot].clear();
	t.markNames[slot].push_back("");
	glQueryCounter(t.queries[slot][0], GL_TIMESTAMP);
}

void Darkfield::markPass(const char* name)
{
	Target& t = current();
	int const slot = t.frame % Target::Frames;
	int const n = (int)t.markNames[slot].size();
	if (n == 0 || n >= Target::MaxMarks) return;
	t.markNames[slot].push_back(name);
	glQueryCounter(t.queries[slot][n], GL_TIMESTAMP);
}

void Darkfield::endTiming()
{
	current().frame++;
}

void Darkfield::readTiming(Target& t, int slot)
{
	const auto& names = t.markNames[slot];
	if (names.size() < 2) return;
	GLint available = 0;
	glGetQueryObjectiv(t.queries[slot][names.size() - 1], GL_QUERY_RESULT_AVAILABLE, &available);
	if (!available) return;
	std::vector<GLuint64> stamps(names.size());
	for (size_t i = 0; i < names.size(); i++) glGetQueryObjectui64v(t.queries[slot][i], GL_QUERY_RESULT, &stamps[i]);
	t.timing.names.assign(names.begin() + 1, names.end());
	t.timing.ms.resize(names.size() - 1);
	for (size_t i = 1; i < names.size(); i++) t.timing.ms[i - 1] = (stamps[i] - stamps[i - 1]) * 1e-6;
	t.timing.totalMs = (stamps.back() - stamps.front()) * 1e-6;
	t.timing.valid = true;
}

const Darkfield::Timing& Darkfield::timing(const void* windowOrKey) const
{
	auto it = targets.find(windowOrKey);
	return it == targets.end() ? noTiming : it->second.timing;
}
