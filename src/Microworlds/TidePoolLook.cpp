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
#include <cmath>

namespace
{
	const std::string ShaderDir = "shaders/microworlds/tidepool/";

	// Display code (2.2 exponent, as Darkfield encodes) to Oklab, with
	// Bjoern Ottosson's published matrices for linear sRGB.
	void oklab(float r8, float g8, float b8, float& L, float& a, float& b)
	{
		float const r = std::pow(r8 / 255.0f, 2.2f), g = std::pow(g8 / 255.0f, 2.2f), bl = std::pow(b8 / 255.0f, 2.2f);
		float const l = std::cbrt(0.4122214708f * r + 0.5363325363f * g + 0.0514459929f * bl);
		float const m = std::cbrt(0.2119034982f * r + 0.6806995451f * g + 0.1073969566f * bl);
		float const s = std::cbrt(0.0883024619f * r + 0.2817188376f * g + 0.6299787005f * bl);
		L = 0.2104542553f * l + 0.7936177850f * m - 0.0040720468f * s;
		a = 1.9779984951f * l - 2.4285922050f * m + 0.4505937099f * s;
		b = 0.0259040371f * l + 0.7827717662f * m - 0.8086757660f * s;
	}

	float percentile(std::vector<float>& v, float p)
	{
		if (v.empty()) return 0.0f;
		size_t const k = std::min(v.size() - 1, (size_t)(p * (v.size() - 1) + 0.5f));
		std::nth_element(v.begin(), v.begin() + k, v.end());
		return v[k];
	}

	// Named Oklab hue ranges (degrees) for the hue report; the names follow the
	// target image's dominant hues.
	struct HueBin { const char* name; float from, to; };
	const HueBin HueBins[] = {
		{"pink", 350.0f, 30.0f},
		{"orange", 30.0f, 70.0f},
		{"gold", 70.0f, 105.0f},
		{"yellow-green", 105.0f, 150.0f},
		{"green-cyan", 150.0f, 210.0f},
		{"sky blue", 210.0f, 265.0f},
		{"lavender", 265.0f, 315.0f},
		{"magenta", 315.0f, 350.0f},
	};
}

void TidePoolLook::setup(const ofRectangle& /*domainMm*/)
{
	cellShader.load(ShaderDir + "cell.vert", ShaderDir + "cell.frag");
	debugShader.load(ShaderDir + "debug_points.vert", ShaderDir + "debug_points.frag");
	darkfield.setup();
}

void TidePoolLook::draw(const ofRectangle& targetPx, const Frame& frame, bool mainWindow)
{
	const ofRectangle& d = *frame.domain;
	glm::ivec2 const size((int)std::round(targetPx.width), (int)std::round(targetPx.height));
	if (size.x <= 0 || size.y <= 0) return;
	float const pxPerMm = size.x / d.width;
	const ofAppBaseWindow* window = ofGetCurrentWindow().get();
	if (std::find(windows.begin(), windows.end(), window) == windows.end()) windows.push_back(window);

	darkfield.beginTiming();
	darkfield.beginScene(size);
	if (frame.numParticles > 0) {
		glEnable(GL_PROGRAM_POINT_SIZE);
		if (params.showWater || params.showSilt) {
			debugShader.begin();
			debugShader.setUniform4f("domain", d.x, d.y, d.width, d.height);
			debugShader.setUniform1f("pxPerMm", pxPerMm);
			debugShader.setUniform1f("grainMm", frame.grainMm);
			debugShader.setUniform1i("showWater", params.showWater ? 1 : 0);
			debugShader.setUniform1i("showSilt", params.showSilt ? 1 : 0);
			frame.bindParticles();
			glDrawArrays(GL_POINTS, 0, frame.numParticles);
			glBindVertexArray(0);
			debugShader.end();
		}
		cellShader.begin();
		// Binding points belong to each context: bind the table here
		glBindBufferBase(GL_SHADER_STORAGE_BUFFER, 8, frame.speciesBuffer);
		cellShader.setUniform4f("domain", d.x, d.y, d.width, d.height);
		cellShader.setUniform1f("pxPerMm", pxPerMm);
		cellShader.setUniform1f("cellGain", params.cellGain);
		cellShader.setUniform1f("rimGain", params.rimGain);
		cellShader.setUniform1f("speckGain", params.speckGain);
		cellShader.setUniform1f("speckSize", params.speckSize);
		cellShader.setUniform1f("speckWhite", params.speckWhite);
		cellShader.setUniform1f("cellVariation", params.cellVariation);
		cellShader.setUniform1f("simTime", frame.simTime);
		cellShader.setUniform1f("hungryBrightness", params.hungryBrightness);
		cellShader.setUniform1f("pulseDepth", params.pulseDepth);
		cellShader.setUniform1f("pulsePeriod", params.pulsePeriod);
		cellShader.setUniform1f("birthFlash", params.birthFlash);
		cellShader.setUniform1f("flashTime", params.flashTime);
		cellShader.setUniform1f("grownSize", params.grownSize);
		cellShader.setUniform1f("squeezeGain", params.squeezeGain);
		cellShader.setUniform1f("dryTime", params.dryTime);
		frame.bindParticles();
		glDrawArrays(GL_POINTS, 0, frame.numParticles);
		glBindVertexArray(0);
		cellShader.end();
		glBindTexture(GL_TEXTURE_2D, 0);
		glDisable(GL_PROGRAM_POINT_SIZE);
	}
	darkfield.markPass("scene");
	darkfield.endScene();

	darkfield.present(targetPx, pxPerMm, params.optics);
	darkfield.endTiming();

	if (!mainWindow) projectorTarget = targetPx;
	if (!mainWindow && measureRequested) {
		measureRequested = false;
		measure();
	}
}

void TidePoolLook::measure()
{
	// The domain's rectangle on the projector (the sandbox), not the letterbox
	int const x0 = (int)std::round(projectorTarget.x);
	int const w = (int)std::round(projectorTarget.width), h = (int)std::round(projectorTarget.height);
	int const y0 = ofGetHeight() - (int)std::round(projectorTarget.y) - h;
	if (w <= 0 || h <= 0) return;
	std::vector<unsigned char> rgba((size_t)w * h * 4);
	glPixelStorei(GL_PACK_ALIGNMENT, 1);
	glReadPixels(x0, y0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());

	size_t const n = (size_t)w * h;
	std::vector<float> all, litL, litC;
	std::vector<std::pair<float, float>> litLC;  // lightness, chroma
	all.reserve(n);
	size_t black = 0;
	std::vector<double> hueWeight(std::size(HueBins), 0.0);
	double hueTotal = 0.0;
	for (size_t i = 0; i < n; i++) {
		const unsigned char* p = &rgba[i * 4];
		if (p[0] == 0 && p[1] == 0 && p[2] == 0) black++;
		float L, a, b;
		oklab(p[0], p[1], p[2], L, a, b);
		all.push_back(L);
		if (L <= LitL) continue;
		float const C = std::sqrt(a * a + b * b);
		litL.push_back(L);
		litC.push_back(C);
		litLC.emplace_back(L, C);
		if (C > 0.02f) {
			float hue = std::atan2(b, a) * 180.0f / (float)PI;
			if (hue < 0.0f) hue += 360.0f;
			for (size_t k = 0; k < std::size(HueBins); k++) {
				const HueBin& bin = HueBins[k];
				bool const inside = bin.from < bin.to ? (hue >= bin.from && hue < bin.to) : (hue >= bin.from || hue < bin.to);
				if (inside) { hueWeight[k] += C; break; }
			}
			hueTotal += C;
		}
	}
	Measurement m;
	m.width = w;
	m.height = h;
	m.blackShare = (float)black / (float)n;
	m.litShare = (float)litL.size() / (float)n;
	m.backgroundL = percentile(all, 0.5f);
	m.litMedianL = percentile(litL, 0.5f);
	m.p90 = percentile(litL, 0.90f);
	m.p99 = percentile(litL, 0.99f);
	m.litChroma = percentile(litC, 0.5f);
	if (!litLC.empty()) {
		std::sort(litLC.begin(), litLC.end(), [](const auto& x, const auto& y) { return x.first > y.first; });
		size_t const top = std::max<size_t>(1, litLC.size() / 10);
		std::vector<float> chroma;
		for (size_t i = 0; i < top; i++) chroma.push_back(litLC[i].second);
		m.brightChroma = percentile(chroma, 0.5f);
	}
	for (size_t k = 0; k < std::size(HueBins); k++) {
		m.hues.emplace_back(HueBins[k].name, hueTotal > 0.0 ? (float)(hueWeight[k] / hueTotal) : 0.0f);
	}
	std::stable_sort(m.hues.begin(), m.hues.end(), [](const auto& x, const auto& y) { return x.second > y.second; });
	m.valid = true;
	measurement = m;

	std::ostringstream hues;
	for (const auto& hue : m.hues) hues << " " << hue.first << " " << std::round(hue.second * 1000.0f) / 10.0f << "%";
	ofLogNotice("TidePoolLook") << "measure look " << w << "x" << h << ": lit " << m.litShare
		<< ", L median " << m.litMedianL << ", p90 " << m.p90 << ", p99 " << m.p99
		<< ", chroma median " << m.litChroma << ", bright chroma " << m.brightChroma
		<< ", background L " << m.backgroundL << ", black " << m.blackShare << "; hues:" << hues.str();
	for (const ofAppBaseWindow* win : windows) {
		const Darkfield::Timing& t = darkfield.timing(win);
		if (!t.valid) continue;
		std::ostringstream line;
		line << (win == ofGetCurrentWindow().get() ? "projector" : "main") << " render " << t.totalMs << " ms:";
		for (size_t i = 0; i < t.names.size(); i++) line << " " << t.names[i] << " " << t.ms[i];
		ofLogNotice("TidePoolLook") << line.str();
	}
}

void TidePoolLook::drawGui(const ofAppBaseWindow* mainWindow, const ofAppBaseWindow* projectorWindow)
{
	ImGui::SeparatorText("Rendering");
	ImGui::Checkbox("Terrain behind the image (main window)", &params.showTerrain);
	ImGui::Checkbox("Show water", &params.showWater);
	ImGui::SameLine();
	ImGui::Checkbox("Show silt", &params.showSilt);
	ImGui::SliderFloat("Cell light", &params.cellGain, 0.1f, 3.0f, "%.2f");
	ImGui::SliderFloat("Cell rim", &params.rimGain, 0.0f, 2.0f, "%.2f");
	ImGui::SliderFloat("Cell speck", &params.speckGain, 0.0f, 4.0f, "%.2f");
	ImGui::SliderFloat("Speck size (of radius)", &params.speckSize, 0.05f, 0.5f, "%.2f");
	ImGui::SliderFloat("Speck whiteness", &params.speckWhite, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Cell brightness variation", &params.cellVariation, 0.0f, 0.5f, "%.2f");
	ImGui::SliderFloat("Hungry brightness", &params.hungryBrightness, 0.1f, 1.0f, "%.2f");
	ImGui::SliderFloat("Pulse depth", &params.pulseDepth, 0.0f, 0.3f, "%.2f");
	ImGui::SliderFloat("Pulse period (s)", &params.pulsePeriod, 0.5f, 10.0f, "%.1f");
	ImGui::SliderFloat("Birth flash", &params.birthFlash, 0.0f, 3.0f, "%.2f");
	ImGui::SliderFloat("Birth flash time (s)", &params.flashTime, 0.05f, 2.0f, "%.2f");
	ImGui::SliderFloat("Growth in size", &params.grownSize, 0.0f, 0.5f, "%.2f");
	ImGui::SliderFloat("Squeeze", &params.squeezeGain, 0.0f, 4.0f, "%.2f");
	ImGui::SliderFloat("Drying time (s)", &params.dryTime, 0.5f, 30.0f, "%.1f");
	Darkfield::Optics& o = params.optics;
	ImGui::SliderFloat("Halo", &o.glowGain, 0.0f, 1.0f, "%.3f");
	ImGui::SliderFloat("Halo radius (mm)", &o.glowRadiusMm, 0.5f, 20.0f, "%.1f");
	ImGui::SliderFloat("Halo threshold", &o.glowThreshold, 0.0f, 2.0f, "%.2f");
	ImGui::SliderFloat("Exposure", &o.exposure, 0.05f, 8.0f, "%.2f", ImGuiSliderFlags_Logarithmic);
	ImGui::SliderFloat("Shoulder knee", &o.knee, 0.3f, 1.0f, "%.2f");

	if (ImGui::Button(ICON_FA_EYE_DROPPER " Measure look")) requestMeasurement();
	if (measurement.valid) {
		const Measurement& m = measurement;
		ImGui::Text("Projector, sandbox area %dx%d, Oklab (target in brackets):", m.width, m.height);
		ImGui::Text("  lit area %.1f %% (22 %%), background L %.3f (0), black %.1f %%",
		            100.0f * m.litShare, m.backgroundL, 100.0f * m.blackShare);
		ImGui::Text("  lit L median %.2f (0.61), p90 %.2f (0.80), p99 %.2f (0.87)", m.litMedianL, m.p90, m.p99);
		ImGui::Text("  lit chroma median %.3f (0.09), brightest 10 %% %.3f (0.11)", m.litChroma, m.brightChroma);
		std::string hues;
		char buf[48];
		for (size_t k = 0; k < std::min<size_t>(5, m.hues.size()); k++) {
			snprintf(buf, sizeof(buf), "%s%s %.0f %%", k ? ", " : "", m.hues[k].first.c_str(), 100.0f * m.hues[k].second);
			hues += buf;
		}
		ImGui::TextWrapped("  hues: %s", hues.c_str());
	}

	auto showTiming = [&](const char* label, const ofAppBaseWindow* window) {
		const Darkfield::Timing& t = darkfield.timing(window);
		if (!t.valid) {
			ImGui::TextDisabled("%s: measuring...", label);
			return;
		}
		std::string line;
		char buf[64];
		for (size_t i = 0; i < t.names.size(); i++) {
			snprintf(buf, sizeof(buf), "%s%s %.2f", i ? ", " : "", t.names[i].c_str(), t.ms[i]);
			line += buf;
		}
		ImGui::Text("%s: %.2f ms (%s)", label, t.totalMs, line.c_str());
	};
	showTiming("Render, main", mainWindow);
	showTiming("Render, projector", projectorWindow);
}
