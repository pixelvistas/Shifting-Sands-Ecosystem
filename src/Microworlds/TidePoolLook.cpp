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

	// Display code to linear light: the 2.2 exponent Darkfield encodes with,
	// or the sRGB transfer function of an image file.
	float decode(float v8, bool srgb)
	{
		float const v = v8 / 255.0f;
		if (!srgb) return std::pow(v, 2.2f);
		return v <= 0.04045f ? v / 12.92f : std::pow((v + 0.055f) / 1.055f, 2.4f);
	}

	// Display code to Oklab, with Bjoern Ottosson's published matrices for
	// linear sRGB.
	void oklab(float r8, float g8, float b8, float& L, float& a, float& b, bool srgb)
	{
		float const r = decode(r8, srgb), g = decode(g8, srgb), bl = decode(b8, srgb);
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
	drawScene(frame, size, pxPerMm);
	darkfield.present(targetPx, pxPerMm, params.optics);
	darkfield.endTiming();

	if (!mainWindow) projectorTarget = targetPx;
	if (!mainWindow && measureRequested) {
		measureRequested = false;
		measureWindow();
	}
}

void TidePoolLook::drawScene(const Frame& frame, const glm::ivec2& size, float pxPerMm)
{
	const ofRectangle& d = *frame.domain;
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
		cellShader.setUniform1f("minSpot", params.minSpot);
		cellShader.setUniform1f("ringWidth", params.ringWidth);
		cellShader.setUniform1f("ringShare", params.ringShare);
		cellShader.setUniform1f("wallWidth", params.wallWidth);
		cellShader.setUniform1f("wallShare", params.wallShare);
		cellShader.setUniform1f("cellVariation", params.cellVariation);
		cellShader.setUniform1f("simTime", frame.simTime);
		cellShader.setUniform1f("outlineColourSmall", params.outlineColourSmall);
		cellShader.setUniform1f("outlineColourResolved", params.outlineColourResolved);
		cellShader.setUniform1f("eaterInterior", params.eaterInterior);
		cellShader.setUniform2f("brightnessLaw", params.brightnessBase, params.brightnessGain);
		cellShader.setUniform2f("chromaLaw", params.chromaBase, params.chromaGain);
		cellShader.setUniform1f("richness", params.richness);
		cellShader.setUniform1f("pulseDepth", params.pulseDepth);
		cellShader.setUniform1f("pulsePeriod", params.pulsePeriod);
		cellShader.setUniform1f("birthFlash", params.birthFlash);
		cellShader.setUniform1f("flashTime", params.flashTime);
		cellShader.setUniform1f("grownSize", params.grownSize);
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
}

void TidePoolLook::measureWindow()
{
	// The domain's rectangle on the projector (the sandbox), not the letterbox
	int const x0 = (int)std::round(projectorTarget.x);
	int const w = (int)std::round(projectorTarget.width), h = (int)std::round(projectorTarget.height);
	int const y0 = ofGetHeight() - (int)std::round(projectorTarget.y) - h;
	if (w <= 0 || h <= 0) return;
	std::vector<unsigned char> rgba((size_t)w * h * 4);
	glPixelStorei(GL_PACK_ALIGNMENT, 1);
	glReadPixels(x0, y0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());
	measurement = measurePixels(rgba.data(), w, h, false);
	logMeasurement("projector", measurement);
	for (const ofAppBaseWindow* win : windows) {
		const Darkfield::Timing& t = darkfield.timing(win);
		if (!t.valid) continue;
		std::ostringstream line;
		line << (win == ofGetCurrentWindow().get() ? "projector" : "main") << " render " << t.totalMs << " ms:";
		for (size_t i = 0; i < t.names.size(); i++) line << " " << t.names[i] << " " << t.ms[i];
		ofLogNotice("TidePoolLook") << line.str();
	}
}

TidePoolLook::Measurement TidePoolLook::measurePixels(const unsigned char* rgba, int w, int h, bool srgb)
{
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
		oklab(p[0], p[1], p[2], L, a, b, srgb);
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
	// The catalogue's measures, as its measure.py takes them (sRGB decoding,
	// lit where L > 0.35), so they compare with docs/ORGANISMS.md section 1
	{
		std::vector<float> catL, catC;
		for (size_t i = 0; i < n; i++) {
			const unsigned char* p = &rgba[i * 4];
			float L, a, b;
			oklab(p[0], p[1], p[2], L, a, b, true);
			if (L <= CatalogueLitL) continue;
			catL.push_back(L);
			catC.push_back(std::sqrt(a * a + b * b));
		}
		m.catalogueLit = (float)catL.size() / (float)n;
		m.catalogueMedianL = percentile(catL, 0.5f);
		std::vector<float> c90 = catC;
		m.catalogueMedianC = percentile(catC, 0.5f);
		m.catalogueC90 = percentile(c90, 0.9f);
	}
	m.valid = true;
	return m;
}

void TidePoolLook::logMeasurement(const char* what, const Measurement& m)
{
	std::ostringstream hues;
	for (const auto& hue : m.hues) hues << " " << hue.first << " " << std::round(hue.second * 1000.0f) / 10.0f << "%";
	ofLogNotice("TidePoolLook") << "catalogue measures, " << what << ": lit " << m.catalogueLit << ", L median " << m.catalogueMedianL
		<< ", C median " << m.catalogueMedianC << ", C p90 " << m.catalogueC90;
	ofLogNotice("TidePoolLook") << "measure look, " << what << " " << m.width << "x" << m.height << ": lit " << m.litShare
		<< ", L median " << m.litMedianL << ", p90 " << m.p90 << ", p99 " << m.p99
		<< ", chroma median " << m.litChroma << ", bright chroma " << m.brightChroma
		<< ", background L " << m.backgroundL << ", black " << m.blackShare << "; hues:" << hues.str();
}

void TidePoolLook::renderBench(const Frame& frame)
{
	// The projector's sandbox area, or 1280 px wide before the projector has drawn
	const ofRectangle& d = *frame.domain;
	int const w = (projectorTarget.width > 0 ? (int)std::round(projectorTarget.width) : 1280) * benchDetail;
	glm::ivec2 const size(w, std::max(1, (int)std::round(w * d.height / d.width)));
	if (size != benchSize) {
		if (benchTex) {
			glDeleteTextures(1, &benchTex);
			glDeleteFramebuffers(1, &benchFbo);
		}
		glGenTextures(1, &benchTex);
		glBindTexture(GL_TEXTURE_2D, benchTex);
		glTexStorage2D(GL_TEXTURE_2D, 1, GL_RGBA8, size.x, size.y);
		glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
		glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);  // pixels stay visible when zoomed
		glBindTexture(GL_TEXTURE_2D, 0);
		glGenFramebuffers(1, &benchFbo);
		glBindFramebuffer(GL_FRAMEBUFFER, benchFbo);
		glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, benchTex, 0);
		benchSize = size;
	}
	GLint savedFbo = 0, viewport[4];
	glGetIntegerv(GL_DRAW_FRAMEBUFFER_BINDING, &savedFbo);
	glGetIntegerv(GL_VIEWPORT, viewport);
	glBindFramebuffer(GL_FRAMEBUFFER, benchFbo);
	glViewport(0, 0, size.x, size.y);
	glClearColor(0, 0, 0, 1);
	glClear(GL_COLOR_BUFFER_BIT);

	// The bench has its own scene buffers, so the window's image is unaffected
	float const pxPerMm = size.x / d.width;
	darkfield.useTarget(&benchFbo, size.y);
	darkfield.beginTiming();
	drawScene(frame, size, pxPerMm);
	double sceneLight = -1.0;
	if (benchMeasureRequested) sceneLight = darkfield.sceneLight() / ((double)benchDetail * benchDetail);
	darkfield.present(ofRectangle(0, 0, size.x, size.y), pxPerMm, params.optics);
	darkfield.endTiming();
	darkfield.useWindowTarget();

	if (benchMeasureRequested) {
		benchMeasureRequested = false;
		// The image's statistics belong to the projector's pixels (1x); at a
		// higher detail only the scene's light is measured (the level-of-detail check)
		if (benchDetail == 1) {
			std::vector<unsigned char> rgba((size_t)size.x * size.y * 4);
			glPixelStorei(GL_PACK_ALIGNMENT, 1);
			glReadPixels(0, 0, size.x, size.y, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());
			benchMeasure = measurePixels(rgba.data(), size.x, size.y, false);
			logMeasurement("bench", benchMeasure);
		}
		benchMeasure.sceneLight = sceneLight;
		benchMeasure.detail = benchDetail;
		ofLogNotice("TidePoolLook") << "bench scene light at " << benchDetail << "x: " << sceneLight << " (per projector pixel area)";
		const Darkfield::Timing& t = darkfield.timing(&benchFbo);
		if (t.valid) {
			std::ostringstream line;
			line << "bench render " << t.totalMs << " ms:";
			for (size_t i = 0; i < t.names.size(); i++) line << " " << t.names[i] << " " << t.ms[i];
			ofLogNotice("TidePoolLook") << line.str();
		}
		if (targetTex) logMeasurement("target", targetMeasure);
	}
	if (!benchImagePath.empty()) {
		ofPixels px;
		px.allocate(size.x, size.y, OF_PIXELS_RGBA);
		glPixelStorei(GL_PACK_ALIGNMENT, 1);
		glReadPixels(0, 0, size.x, size.y, GL_RGBA, GL_UNSIGNED_BYTE, px.getData());
		px.mirror(true, false);  // GL's rows run bottom-up
		px.setImageType(OF_IMAGE_COLOR);
		ofSaveImage(px, benchImagePath);
		ofLogNotice("TidePoolLook") << "bench image written: " << benchImagePath;
		benchImagePath.clear();
	}
	glBindFramebuffer(GL_FRAMEBUFFER, savedFbo);
	glViewport(viewport[0], viewport[1], viewport[2], viewport[3]);
}

void TidePoolLook::loadTarget()
{
	targetTried = true;
	if (targetTex) glDeleteTextures(1, &targetTex);
	targetTex = 0;
	targetSize = glm::ivec2(0);
	targetMeasure = Measurement();
	std::string path = TargetImagePath;
	if (!ofFile::doesFileExist(path)) path = ofFilePath::removeExt(path) + ".jpg";
	ofPixels px;
	if (!ofFile::doesFileExist(path) || !ofLoadImage(px, path)) return;
	px.setImageType(OF_IMAGE_COLOR_ALPHA);
	targetSize = glm::ivec2((int)px.getWidth(), (int)px.getHeight());
	glGenTextures(1, &targetTex);
	glBindTexture(GL_TEXTURE_2D, targetTex);
	glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
	glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA8, targetSize.x, targetSize.y, 0, GL_RGBA, GL_UNSIGNED_BYTE, px.getData());
	glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
	glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
	glBindTexture(GL_TEXTURE_2D, 0);
	// The file's own pixels, measured once (sRGB transfer)
	targetMeasure = measurePixels(px.getData(), targetSize.x, targetSize.y, true);
	logMeasurement("target", targetMeasure);
}

void TidePoolLook::showMeasurement(const Measurement& m)
{
	if (!m.valid) {
		ImGui::TextDisabled("not measured");
		return;
	}
	ImGui::Text("catalogue: lit %.3f, L median %.2f, C median %.3f, C p90 %.3f",
	            m.catalogueLit, m.catalogueMedianL, m.catalogueMedianC, m.catalogueC90);
	if (m.sceneLight > 0.0) ImGui::Text("scene light %.4g (measured at %dx)", m.sceneLight, m.detail);
	ImGui::Text("lit %.1f %%, black %.1f %%", 100.0f * m.litShare, 100.0f * m.blackShare);
	ImGui::Text("L median %.2f, p90 %.2f, p99 %.2f", m.litMedianL, m.p90, m.p99);
	ImGui::Text("chroma median %.3f, brightest 10 %% %.3f", m.litChroma, m.brightChroma);
	std::string hues;
	char buf[48];
	for (size_t k = 0; k < std::min<size_t>(5, m.hues.size()); k++) {
		snprintf(buf, sizeof(buf), "%s%s %.0f %%", k ? ", " : "", m.hues[k].first.c_str(), 100.0f * m.hues[k].second);
		hues += buf;
	}
	ImGui::TextWrapped("hues: %s", hues.c_str());
}

void TidePoolLook::drawBenchGui(const Frame& frame)
{
	if (!targetTried) loadTarget();
	renderBench(frame);

	if (ImGui::Button(ICON_FA_EYE_DROPPER " Measure look")) requestBenchMeasurement();
	ImGui::SameLine();
	if (ImGui::Button("Reload target")) loadTarget();
	ImGui::SameLine();
	ImGui::SetNextItemWidth(ImGui::GetFontSize() * 8);
	ImGui::SliderFloat("Zoom", &benchZoom, 0.25f, 8.0f, "%.2fx", ImGuiSliderFlags_Logarithmic);
	ImGui::SameLine();
	// Detail renders the same image at a higher pixel density (shapes below a
	// few pixels become visible); the image keeps its size, and is measured at 1x
	ImGui::SetNextItemWidth(ImGui::GetFontSize() * 5);
	const char* details[] = {"1x", "2x", "4x"};
	int detailIndex = benchDetail == 4 ? 2 : benchDetail - 1;
	if (ImGui::Combo("Detail", &detailIndex, details, 3)) benchDetail = detailIndex == 2 ? 4 : detailIndex + 1;
	ImGui::TextDisabled("Catalogue targets (docs/ORGANISMS.md): reference frame lit 0.21, L median 0.59, C median 0.085, C p90 0.145;"
	                    " draft 10 lit 0.155, L 0.54, C 0.076, C p90 0.110");

	// Both images at the same pixel scale: one image pixel to one screen pixel,
	// times the shared zoom. A shared scroll region keeps them side by side.
	ImVec2 const benchPx(benchSize.x * benchZoom / benchDetail, benchSize.y * benchZoom / benchDetail);
	ImVec2 const targetPx = targetTex ? ImVec2(targetSize.x * benchZoom, targetSize.y * benchZoom) : benchPx;
	float const columnW = std::max(benchPx.x, targetPx.x);
	if (ImGui::BeginTable("bench", 2, ImGuiTableFlags_ScrollX | ImGuiTableFlags_ScrollY | ImGuiTableFlags_BordersInnerV,
	                      ImVec2(0, ImGui::GetContentRegionAvail().y))) {
		ImGui::TableSetupColumn("SILT (projector image)", ImGuiTableColumnFlags_WidthFixed, columnW);
		ImGui::TableSetupColumn("Target", ImGuiTableColumnFlags_WidthFixed, columnW);
		ImGui::TableSetupScrollFreeze(0, 1);
		ImGui::TableHeadersRow();
		ImGui::TableNextRow();
		ImGui::TableSetColumnIndex(0);
		showMeasurement(benchMeasure);
		ImGui::TableSetColumnIndex(1);
		if (targetTex) showMeasurement(targetMeasure);
		else ImGui::TextDisabled("No target image: place it at bin/data/%s", TargetImagePath);
		ImGui::TableNextRow();
		ImGui::TableSetColumnIndex(0);
		// The bench texture holds GL's bottom-up rows
		if (benchTex) ImGui::Image(ImTextureRef((ImTextureID)benchTex), benchPx, ImVec2(0, 1), ImVec2(1, 0));
		ImGui::TableSetColumnIndex(1);
		if (targetTex) ImGui::Image(ImTextureRef((ImTextureID)targetTex), targetPx);
		ImGui::EndTable();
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
	ImGui::SliderFloat("Smallest spot (px)", &params.minSpot, 0.2f, 1.0f, "%.2f");
	ImGui::SliderFloat("Ring width (of R)", &params.ringWidth, 0.02f, 0.3f, "%.3f");
	ImGui::SliderFloat("Ring share of light", &params.ringShare, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Wall width (of R)", &params.wallWidth, 0.005f, 0.1f, "%.3f");
	ImGui::SliderFloat("Wall share of light", &params.wallShare, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Cell brightness variation", &params.cellVariation, 0.0f, 0.5f, "%.2f");
	ImGui::SeparatorText("Colour (catalogue rules 3 to 6)");
	ImGui::SliderFloat("Outline colour, small", &params.outlineColourSmall, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Outline colour, resolved", &params.outlineColourResolved, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Eater interior light", &params.eaterInterior, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Brightness at no energy", &params.brightnessBase, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Brightness gain (x f^1.5)", &params.brightnessGain, 0.0f, 1.5f, "%.2f");
	ImGui::SliderFloat("Chroma at no energy", &params.chromaBase, 0.0f, 1.5f, "%.2f");
	ImGui::SliderFloat("Chroma gain (x f)", &params.chromaGain, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Richness spread", &params.richness, 0.0f, 0.5f, "%.2f");
	ImGui::SliderFloat("Pulse depth", &params.pulseDepth, 0.0f, 0.3f, "%.2f");
	ImGui::SliderFloat("Pulse period (s)", &params.pulsePeriod, 0.5f, 10.0f, "%.1f");
	ImGui::SliderFloat("Birth flash", &params.birthFlash, 0.0f, 3.0f, "%.2f");
	ImGui::SliderFloat("Birth flash time (s)", &params.flashTime, 0.05f, 2.0f, "%.2f");
	ImGui::SliderFloat("Growth in size", &params.grownSize, 0.0f, 0.5f, "%.2f");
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
