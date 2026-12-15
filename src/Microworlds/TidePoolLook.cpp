/***********************************************************************
TidePoolLook.cpp - see TidePoolLook.h

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "TidePoolLook.h"
#include "Gui/IconsFontAwesome5.h"
#include "Gui/SiltStyle.h"
#include "imgui.h"

#include <algorithm>

namespace
{
	const std::string ShaderDir = "shaders/microworlds/tidepool/";
	const std::string DarkfieldDir = "shaders/microworlds/darkfield/";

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

	// sRGB-like display code (2.2 exponent, as the tone curve encodes) to Oklab
	// (Bjoern Ottosson's published matrices for linear sRGB).
	void oklab(float r8, float g8, float b8, float& L, float& C)
	{
		float r = std::pow(r8 / 255.0f, 2.2f), g = std::pow(g8 / 255.0f, 2.2f), b = std::pow(b8 / 255.0f, 2.2f);
		float l = std::cbrt(0.4122214708f * r + 0.5363325363f * g + 0.0514459929f * b);
		float m = std::cbrt(0.2119034982f * r + 0.6806995451f * g + 0.1073969566f * b);
		float s = std::cbrt(0.0883024619f * r + 0.2817188376f * g + 0.6299787005f * b);
		L = 0.2104542553f * l + 0.7936177850f * m - 0.0040720468f * s;
		float a = 1.9779984951f * l - 2.4285922050f * m + 0.4505937099f * s;
		float bb = 0.0259040371f * l + 0.7827717662f * m - 0.8086757660f * s;
		C = std::sqrt(a * a + bb * bb);
	}

	float percentile(std::vector<float>& v, float p)
	{
		if (v.empty()) return 0.0f;
		size_t const k = std::min(v.size() - 1, (size_t)(p * (v.size() - 1) + 0.5f));
		std::nth_element(v.begin(), v.begin() + k, v.end());
		return v[k];
	}
}

void TidePoolLook::setup(const ofRectangle& domainMm)
{
	fieldSize = glm::ivec2((int)std::ceil(domainMm.width / FieldTexelMm), (int)std::ceil(domainMm.height / FieldTexelMm));
	depthTex = makeTexture(GL_RGBA32F, fieldSize);
	depthFbo = makeFbo(depthTex);
	for (int i = 0; i < 2; i++) {
		meanTex[i] = makeTexture(GL_RGBA16F, fieldSize);
		meanFbo[i] = makeFbo(meanTex[i]);
	}
	surfaceTex = makeTexture(GL_RGBA32F, fieldSize);
	surfaceFbo = makeFbo(surfaceTex);
	lightTex = makeTexture(GL_RGBA16F, fieldSize);
	lightFbo = makeFbo(lightTex);
	glBindFramebuffer(GL_FRAMEBUFFER, 0);

	// Silt's colour: SILT's ochre token, in linear light (2.2 exponent), with its
	// brightest channel at 1. Chosen by the calibration: through the tone curve
	// it gives the brightest grains a chroma of about 0.07 (docs/PROCESS_NOTES.md).
	ImVec4 const ochre = SiltStyle::color(SiltStyle::Token::Warning);
	glm::vec3 linear(std::pow(ochre.x, 2.2f), std::pow(ochre.y, 2.2f), std::pow(ochre.z, 2.2f));
	linear /= std::max(linear.x, std::max(linear.y, linear.z));
	params.grainTint = ofFloatColor(linear.x, linear.y, linear.z);

	splatShader.load(ShaderDir + "water_splat.vert", ShaderDir + "water_splat.frag");
	blurShader.load(DarkfieldDir + "fullscreen.vert", DarkfieldDir + "blur.frag");
	surfaceShader.load(DarkfieldDir + "fullscreen.vert", ShaderDir + "surface.frag");
	causticShader.load(DarkfieldDir + "fullscreen.vert", ShaderDir + "caustic.frag");
	shoreShader.load(DarkfieldDir + "fullscreen.vert", ShaderDir + "shoreline.frag");
	grainShader.load(ShaderDir + "grain.vert", ShaderDir + "grain.frag");
	darkfield.setup();
}

void TidePoolLook::updateFields(const Frame& frame)
{
	int const slot = fieldFrame % 4;
	if (!fieldQueries[slot][0]) glGenQueries(2, fieldQueries[slot]);
	if (fieldFrame >= 4) {
		GLint available = 0;
		glGetQueryObjectiv(fieldQueries[slot][1], GL_QUERY_RESULT_AVAILABLE, &available);
		if (available) {
			GLuint64 a = 0, b = 0;
			glGetQueryObjectui64v(fieldQueries[slot][0], GL_QUERY_RESULT, &a);
			glGetQueryObjectui64v(fieldQueries[slot][1], GL_QUERY_RESULT, &b);
			fieldMs = (b - a) * 1e-6;
		}
	}
	glQueryCounter(fieldQueries[slot][0], GL_TIMESTAMP);

	GLint savedFbo = 0, viewport[4];
	glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &savedFbo);
	glGetIntegerv(GL_VIEWPORT, viewport);
	const ofRectangle& d = *frame.domain;
	float const time = ofGetElapsedTimef();
	glViewport(0, 0, fieldSize.x, fieldSize.y);

	// Depth and momentum: water particles splatted with the Poly6 kernel
	glBindFramebuffer(GL_FRAMEBUFFER, depthFbo);
	glClearColor(0, 0, 0, 0);
	glClear(GL_COLOR_BUFFER_BIT);
	if (frame.numParticles > 0) {
		glEnable(GL_BLEND);
		glBlendEquation(GL_FUNC_ADD);
		glBlendFunc(GL_ONE, GL_ONE);
		glEnable(GL_PROGRAM_POINT_SIZE);
		splatShader.begin();
		splatShader.setUniform4f("domain", d.x, d.y, d.width, d.height);
		splatShader.setUniform1f("texelMm", FieldTexelMm);
		splatShader.setUniform1f("h", frame.smoothingLength);
		splatShader.setUniform1f("restDensity", frame.restDensity);
		frame.bindParticles();
		glDrawArrays(GL_POINTS, 0, frame.numParticles);
		glBindVertexArray(0);
		splatShader.end();
		glDisable(GL_PROGRAM_POINT_SIZE);
	}
	glDisable(GL_BLEND);

	GLuint& vao = emptyVaos[ofGetCurrentWindow().get()];
	if (!vao) glGenVertexArrays(1, &vao);
	glBindVertexArray(vao);

	// Local mean of the depth: separable Gaussian
	blurShader.begin();
	blurShader.setUniform1i("source", 0);
	blurShader.setUniform1f("sigma", params.meanRadiusMm / FieldTexelMm);
	blurShader.setUniform2f("sourceSize", fieldSize.x, fieldSize.y);
	GLuint const sources[2] = {depthTex, meanTex[0]};
	for (int pass = 0; pass < 2; pass++) {
		glBindFramebuffer(GL_FRAMEBUFFER, meanFbo[pass == 0 ? 0 : 1]);
		bindTexture(0, sources[pass]);
		blurShader.setUniform2f("direction", pass == 0 ? 1.0f : 0.0f, pass == 0 ? 0.0f : 1.0f);
		glDrawArrays(GL_TRIANGLES, 0, 3);
	}
	blurShader.end();

	// Surface height
	glBindFramebuffer(GL_FRAMEBUFFER, surfaceFbo);
	surfaceShader.begin();
	bindTexture(0, depthTex);
	bindTexture(1, meanTex[1]);
	surfaceShader.setUniform1i("depth", 0);
	surfaceShader.setUniform1i("meanDepth", 1);
	surfaceShader.setUniform2f("fieldSize", fieldSize.x, fieldSize.y);
	surfaceShader.setUniform1f("texelMm", FieldTexelMm);
	surfaceShader.setUniform1f("time", time);
	surfaceShader.setUniform1f("depthScaleMm", params.depthScaleMm);
	surfaceShader.setUniform1f("rippleMm", params.rippleMm);
	surfaceShader.setUniform1f("rippleSpeed", params.rippleSpeed);
	surfaceShader.setUniform1f("waveMm", params.waves ? params.waveMm : 0.0f);
	surfaceShader.setUniform1f("shoreLevel", params.shoreLevel);
	glDrawArrays(GL_TRIANGLES, 0, 3);
	surfaceShader.end();

	// Caustic light
	glBindFramebuffer(GL_FRAMEBUFFER, lightFbo);
	causticShader.begin();
	bindTexture(0, surfaceTex);
	causticShader.setUniform1i("surface", 0);
	causticShader.setUniform2f("fieldSize", fieldSize.x, fieldSize.y);
	causticShader.setUniform1f("texelMm", FieldTexelMm);
	causticShader.setUniform1f("k", params.causticK);
	causticShader.setUniform1f("lightMin", params.lightMin);
	causticShader.setUniform1f("lightMax", params.lightMax);
	glDrawArrays(GL_TRIANGLES, 0, 3);
	causticShader.end();

	bindTexture(1, 0);
	bindTexture(0, 0);
	glBindVertexArray(0);
	glBindFramebuffer(GL_FRAMEBUFFER, savedFbo);
	glViewport(viewport[0], viewport[1], viewport[2], viewport[3]);
	glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
	glQueryCounter(fieldQueries[slot][1], GL_TIMESTAMP);
	fieldFrame++;
}

void TidePoolLook::draw(const ofRectangle& targetPx, const Frame& frame, bool mainWindow)
{
	const ofRectangle& d = *frame.domain;
	glm::ivec2 const size((int)std::round(targetPx.width), (int)std::round(targetPx.height));
	if (size.x <= 0 || size.y <= 0) return;
	float const pxPerMm = size.x / d.width;

	darkfield.beginTiming();
	darkfield.beginScene(size);

	GLuint& vao = emptyVaos[ofGetCurrentWindow().get()];
	if (!vao) glGenVertexArrays(1, &vao);

	// Shoreline
	glBindVertexArray(vao);
	shoreShader.begin();
	bindTexture(0, lightTex);
	shoreShader.setUniform1i("light", 0);
	shoreShader.setUniform2f("size", size.x, size.y);
	shoreShader.setUniform2f("fieldSize", fieldSize.x, fieldSize.y);
	shoreShader.setUniform1f("texelMm", FieldTexelMm);
	shoreShader.setUniform1f("pxPerMm", pxPerMm);
	shoreShader.setUniform1f("level", params.shoreLevel);
	shoreShader.setUniform1f("widthPx", std::min(params.shoreWidthMm * pxPerMm, 2.0f));
	shoreShader.setUniform1f("gain", params.shoreGain);
	glDrawArrays(GL_TRIANGLES, 0, 3);
	shoreShader.end();
	glBindVertexArray(0);

	// Grains
	if (frame.numParticles > 0) {
		glEnable(GL_PROGRAM_POINT_SIZE);
		grainShader.begin();
		bindTexture(0, lightTex);
		grainShader.setUniform1i("light", 0);
		grainShader.setUniform4f("domain", d.x, d.y, d.width, d.height);
		grainShader.setUniform1f("pxPerMm", pxPerMm);
		grainShader.setUniform1f("grainMm", frame.grainMm);
		grainShader.setUniform1f("time", ofGetElapsedTimef());
		grainShader.setUniform1f("grainGain", params.grainGain);
		grainShader.setUniform3f("tint", params.grainTint.r, params.grainTint.g, params.grainTint.b);
		grainShader.setUniform1f("glintGain", params.glintGain);
		grainShader.setUniform1f("sparkShare", params.sparkShare);
		grainShader.setUniform1f("sparkGain", params.sparkGain);
		grainShader.setUniform1f("rockSuspended", params.rockSuspendedS);
		grainShader.setUniform1f("rockDeposited", params.rockDepositedS);
		frame.bindParticles();
		glDrawArrays(GL_POINTS, 0, frame.numParticles);
		glBindVertexArray(0);
		grainShader.end();
		glDisable(GL_PROGRAM_POINT_SIZE);
	}
	bindTexture(0, 0);
	darkfield.markPass("scene");
	darkfield.endScene();

	darkfield.present(targetPx, pxPerMm, params.optics);
	darkfield.endTiming();

	if (!mainWindow && measureRequested) {
		measureRequested = false;
		measure();
	}
}

void TidePoolLook::measure()
{
	int const w = ofGetWidth(), h = ofGetHeight();
	std::vector<unsigned char> rgba((size_t)w * h * 4);
	glPixelStorei(GL_PACK_ALIGNMENT, 1);
	glReadPixels(0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());

	std::vector<float> all, lit;
	std::vector<std::pair<float, float>> litLC;  // lightness, chroma
	all.reserve((size_t)w * h);
	size_t black = 0;
	for (size_t i = 0; i < (size_t)w * h; i++) {
		const unsigned char* p = &rgba[i * 4];
		if (p[0] == 0 && p[1] == 0 && p[2] == 0) black++;
		float L, C;
		oklab(p[0], p[1], p[2], L, C);
		all.push_back(L);
		if (L > 0.02f) {
			lit.push_back(L);
			litLC.emplace_back(L, C);
		}
	}
	Measurement m;
	m.width = w;
	m.height = h;
	m.blackShare = (float)black / (float)all.size();
	m.backgroundL = percentile(all, 0.5f);
	m.p90 = percentile(lit, 0.90f);
	m.p99 = percentile(lit, 0.99f);
	if (!litLC.empty()) {
		std::sort(litLC.begin(), litLC.end(), [](const auto& a, const auto& b) { return a.first > b.first; });
		size_t const n = std::max<size_t>(1, litLC.size() / 10);
		std::vector<float> chroma;
		for (size_t i = 0; i < n; i++) chroma.push_back(litLC[i].second);
		m.brightChroma = percentile(chroma, 0.5f);
	}
	// The caustic light under the water (shared texture, written by the main context)
	std::vector<float> field((size_t)fieldSize.x * fieldSize.y * 4);
	glBindTexture(GL_TEXTURE_2D, lightTex);
	glGetTexImage(GL_TEXTURE_2D, 0, GL_RGBA, GL_FLOAT, field.data());
	glBindTexture(GL_TEXTURE_2D, 0);
	double sum = 0.0, sum2 = 0.0;
	size_t wet = 0;
	m.lightLo = 1e9f;
	m.lightHi = -1e9f;
	for (size_t i = 0; i < (size_t)fieldSize.x * fieldSize.y; i++) {
		if (field[i * 4 + 1] <= 0.5f) continue;
		float const I = field[i * 4];
		sum += I;
		sum2 += (double)I * I;
		m.lightLo = std::min(m.lightLo, I);
		m.lightHi = std::max(m.lightHi, I);
		wet++;
	}
	if (wet > 0) {
		m.lightMean = (float)(sum / wet);
		m.lightStd = (float)std::sqrt(std::max(0.0, sum2 / wet - (sum / wet) * (sum / wet)));
	} else {
		m.lightLo = m.lightHi = 1.0f;
	}
	m.valid = true;
	measurement = m;
	ofLogNotice("TidePoolLook") << "measure look " << w << "x" << h << ": background L " << m.backgroundL
		<< ", p90 " << m.p90 << ", p99 " << m.p99 << ", bright chroma " << m.brightChroma
		<< ", black share " << m.blackShare << ", lit pixels " << lit.size()
		<< "; caustic light under water: mean " << m.lightMean << ", std " << m.lightStd
		<< ", range " << m.lightLo << ".." << m.lightHi << "; fields " << fieldMs << " ms";
	for (const auto& entry : emptyVaos) {
		const Darkfield::Timing& t = darkfield.timing(entry.first);
		if (!t.valid) continue;
		std::ostringstream line;
		line << (entry.first == ofGetCurrentWindow().get() ? "projector" : "main") << " render " << t.totalMs << " ms:";
		for (size_t i = 0; i < t.names.size(); i++) line << " " << t.names[i] << " " << t.ms[i];
		ofLogNotice("TidePoolLook") << line.str();
	}
}

void TidePoolLook::drawGui(const ofAppBaseWindow* mainWindow, const ofAppBaseWindow* projectorWindow)
{
	ImGui::SeparatorText("Rendering");
	ImGui::Checkbox("Terrain behind the image (main window)", &params.showTerrain);
	ImGui::Checkbox("Surface waves", &params.waves);
	ImGui::SliderFloat("Caustic k (mm)", &params.causticK, 0.0f, 200.0f, "%.1f");
	ImGui::SliderFloat("Ripple height (mm)", &params.rippleMm, 0.0f, 0.5f, "%.3f");
	ImGui::SliderFloat("Wave height (mm)", &params.waveMm, 0.0f, 0.2f, "%.3f");
	ImGui::SliderFloat("Shoreline", &params.shoreGain, 0.0f, 4.0f, "%.2f");
	ImGui::SliderFloat("Grain scattering", &params.grainGain, 0.0f, 4.0f, "%.2f");
	ImGui::SliderFloat("Grain glint", &params.glintGain, 0.0f, 2.0f, "%.2f");
	ImGui::ColorEdit3("Grain colour (linear)", &params.grainTint.r, ImGuiColorEditFlags_Float);
	ImGui::SliderFloat("Sparkle share", &params.sparkShare, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Sparkle strength", &params.sparkGain, 0.0f, 20.0f, "%.1f");
	Darkfield::Optics& o = params.optics;
	ImGui::SliderFloat("Rims", &o.rimGain, 0.0f, 4.0f, "%.2f");
	ImGui::SliderFloat("Colour fringes", &o.fringeGain, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Glow radius (mm)", &o.glowRadiusMm, 0.5f, 20.0f, "%.1f");
	ImGui::SliderFloat("Halation", &o.halation, 0.0f, 1.0f, "%.3f");
	ImGui::SliderFloat("Veiling flare", &o.veil, 0.0f, 1.0f, "%.3f");
	ImGui::SliderFloat("Exposure", &o.exposure, 0.05f, 8.0f, "%.2f", ImGuiSliderFlags_Logarithmic);
	ImGui::SliderFloat("Contrast", &o.contrast, 0.5f, 2.0f, "%.2f");
	ImGui::SliderFloat("Black level", &o.blackLevel, 0.0f, 0.05f, "%.4f");

	if (ImGui::Button(ICON_FA_EYE_DROPPER " Measure look")) requestMeasurement();
	if (measurement.valid) {
		const Measurement& m = measurement;
		ImGui::Text("Projector %dx%d, Oklab:", m.width, m.height);
		ImGui::Text("  background L %.3f (target 0), exactly black %.1f %%", m.backgroundL, 100.0f * m.blackShare);
		ImGui::Text("  lit L p90 %.3f (0.55..0.8), p99 %.3f (up to 0.95)", m.p90, m.p99);
		ImGui::Text("  median chroma of the brightest 10 %%: %.3f (about 0.07)", m.brightChroma);
		ImGui::Text("Caustic light under water: mean %.2f, sd %.2f, %.2f..%.2f", m.lightMean, m.lightStd, m.lightLo, m.lightHi);
	}

	auto showTiming = [&](const char* label, const ofAppBaseWindow* window, double extraMs) {
		const Darkfield::Timing& t = darkfield.timing(window);
		if (!t.valid) {
			ImGui::TextDisabled("%s: measuring...", label);
			return;
		}
		std::string line;
		char buf[64];
		if (extraMs > 0.0) {
			snprintf(buf, sizeof(buf), "fields %.2f, ", extraMs);
			line += buf;
		}
		for (size_t i = 0; i < t.names.size(); i++) {
			snprintf(buf, sizeof(buf), "%s%s %.2f", i ? ", " : "", t.names[i].c_str(), t.ms[i]);
			line += buf;
		}
		ImGui::Text("%s: %.2f ms (%s)", label, t.totalMs + extraMs, line.c_str());
	};
	showTiming("Render, main", mainWindow, fieldMs);
	showTiming("Render, projector", projectorWindow, 0.0);
}
