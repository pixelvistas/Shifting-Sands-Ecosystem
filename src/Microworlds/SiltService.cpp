/***********************************************************************
SiltService.cpp - SILT as a service of the microworld's desktop window

Actions ({to: "silt", op: "do", name, ...}):
  confirm               the calibration's message answered (its OK)
  cancel                a calibration under way abandoned
  detectRoi             the sand region found from the depth (Magic Sand)
  drawRoi               the sand region drawn by hand on the depth view
  setRoi {x, y, w, h}   the sand region set by hand (Kinect pixels)
  autoAdjustRoi         the sand region fitted to the projected area
  basePlane             the base plane taken from the flattened sand
  calibrateProjector    the projector-Kinect calibration (the chessboard)
  showRoi {on}          the sand region drawn on the sand
  start                 the projector handed to the pool (Magic Sand's RUN)
  stop                  back to setup
  waterDefault          the water level back to its default
  resetSand             the test sandbox levelled
  sculpt {u, v, sign, dt}   the test sandbox raised or dug
  testHand {on, x, y, touch}  a hand stood in for by the pointer
  measureSand           the sand's colour measured under white light
  quit                  SILT closes

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "SiltService.h"
#include "../KinectProjector/KinectProjector.h"

#include <algorithm>

namespace {
const char* SettingsFile = "settings/silt.json";

std::string base64(const ofBuffer& b)
{
	static const char* t = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
	const unsigned char* d = reinterpret_cast<const unsigned char*>(b.getData());
	const size_t n = b.size();
	std::string out;
	out.reserve((n + 2) / 3 * 4);
	for (size_t i = 0; i < n; i += 3) {
		const uint32_t v = (uint32_t)d[i] << 16 | (i + 1 < n ? (uint32_t)d[i + 1] << 8 : 0) | (i + 2 < n ? d[i + 2] : 0);
		out += t[(v >> 18) & 63];
		out += t[(v >> 12) & 63];
		out += i + 1 < n ? t[(v >> 6) & 63] : '=';
		out += i + 2 < n ? t[v & 63] : '=';
	}
	return out;
}
template <typename T> T num(const ofJson& j, const char* key, T fallback)
{
	auto it = j.find(key);
	if (it == j.end() || !it->is_number()) return fallback;
	return it->get<T>();
}
const char* level(SiltStyle::Status s)
{
	return s == SiltStyle::Status::Ok ? "ok" : s == SiltStyle::Status::Error ? "error" : "warning";
}
}

void SiltService::setup(SandBridge* b, KinectProjector* k, MicroworldControl* m)
{
	bridge = b;
	kinect = k;
	microworld = m;
	define();
	load();
}

SiltService::Setting* SiltService::find(const std::string& name)
{
	for (Setting& s : settings)
		if (s.name == name) return &s;
	return nullptr;
}

void SiltService::define()
{
	auto& p = bridge->params;
	auto f = [this](std::string name, std::string label, std::string group, float* v, float lo, float hi, float step, std::string unit, std::string help = "") {
		Setting s;
		s.name = name; s.label = label; s.group = group; s.type = "float"; s.min = lo; s.max = hi; s.step = step; s.unit = unit; s.help = help;
		s.get = [v]() { return ofJson(*v); };
		s.set = [v, lo, hi](const ofJson& j) { if (j.is_number()) *v = ofClamp(j.get<float>(), lo, hi); };
		add(s);
	};
	auto i = [this](std::string name, std::string label, std::string group, int* v, int lo, int hi, std::string unit, std::string help = "") {
		Setting s;
		s.name = name; s.label = label; s.group = group; s.type = "int"; s.min = (float)lo; s.max = (float)hi; s.step = 1; s.unit = unit; s.help = help;
		s.get = [v]() { return ofJson(*v); };
		s.set = [v, lo, hi](const ofJson& j) { if (j.is_number()) *v = std::max(lo, std::min(hi, (int)std::lround(j.get<double>()))); };
		add(s);
	};

	// ---- Sand: the water level (its default comes from the sand: the median height plus 10 mm)
	{
		Setting s;
		s.name = "sand.water"; s.label = "Water level"; s.group = "sand"; s.type = "float"; s.min = 0; s.max = 1; s.step = 0.001f;
		s.help = "On the sand's height scale (0: the lowest sand SILT maps, 1: the highest).";
		s.get = [this]() { return ofJson(bridge->params.water); };
		s.set = [this](const ofJson& j) {
			if (!j.is_number()) return;
			bridge->params.water = ofClamp(j.get<float>(), 0.0f, 1.0f);
			if (waterChosen) *waterChosen = true;
		};
		add(s);
		Setting c;
		c.name = "sand.waterChosen"; c.label = "Water level set by hand"; c.group = "sand"; c.type = "bool";
		c.get = [this]() { return ofJson(waterChosen && *waterChosen); };
		c.set = [this](const ofJson& j) {
			if (!j.is_boolean() || !waterChosen) return;
			*waterChosen = j.get<bool>();
			if (!*waterChosen && waterDefault) waterDefault();
		};
		add(c);
	}

	// ---- Filter: the sand's smoothing and the hands found over it (SandBridge)
	f("filter.smoothing", "Smoothing", "filter", &p.smoothing, 0.02f, 1.0f, 0.01f, "", "How quickly the floor follows the sand (1: at once).");
	f("filter.noiseMm", "Noise band", "filter", &p.noiseMm, 0.0f, 20.0f, 0.1f, "mm", "Changes smaller than this are the Kinect's noise.");
	f("filter.settleSeconds", "Settle", "filter", &p.settleSeconds, 0.0f, 3.0f, 0.05f, "s", "How long a change must last to reach the floor.");
	f("filter.handRiseMm", "Hand rise", "filter", &p.handRiseMm, 10.0f, 200.0f, 1.0f, "mm", "How far above the floor a body counts as a hand.");
	f("filter.handSettleSeconds", "Hand settle", "filter", &p.handSettleSeconds, 0.5f, 10.0f, 0.1f, "s", "How long something must stay still before it is sand, not a hand.");
	i("filter.handMargin", "Hand margin", "filter", &p.handMargin, 0, 8, "texels", "Texels around a hand also held back from the floor.");
	f("filter.fingerMm", "Finger rise", "filter", &p.fingerMm, 2.0f, 30.0f, 1.0f, "mm", "The height that marks a fingertip.");
	i("filter.fingerTexels", "Finger reach", "filter", &p.fingerTexels, 0, 40, "texels", "How far from the palm a fingertip is looked for.");
	f("filter.touchMm", "Touch below", "filter", &p.touchMm, 5.0f, 80.0f, 1.0f, "mm", "A hand lower than this over the sand touches it.");
	f("sand.testHandSize", "Test hand size", "sand", &p.testHandSize, 0.01f, 0.25f, 0.005f, "", "The test hand's size about its palm, a share of the sandbox's width (0.08: about an adult hand's shadow on a 1 m sandbox).");

	// ---- Kinect: Magic Sand's depth filtering (saved in kinectProjectorSettings.xml)
	auto kb = [this](std::string name, std::string label, std::function<bool()> get, std::function<void(bool)> set, std::string help) {
		Setting s;
		s.name = name; s.label = label; s.group = "kinect"; s.type = "bool"; s.persist = false; s.help = help;
		s.get = [get]() { return ofJson(get()); };
		s.set = [this, set](const ofJson& j) { if (j.is_boolean()) { set(j.get<bool>()); kinect->saveSettingsNow(); } };
		add(s);
	};
	kb("kinect.spatialFiltering", "Spatial filtering", [this]() { return kinect->getSpatialFiltering(); }, [this](bool v) { kinect->setSpatialFiltering(v); }, "Smooths the depth image across neighbouring pixels.");
	kb("kinect.inpainting", "Inpaint outliers", [this]() { return kinect->getInPainting(); }, [this](bool v) { kinect->setInPainting(v); }, "Repairs depth pixels with no reading.");
	kb("kinect.fullFrameFiltering", "Full frame filtering", [this]() { return kinect->getFullFrameFiltering(); }, [this](bool v) { kinect->setFullFrameFiltering(v); }, "Filters the whole depth image, not only the sand region.");
	kb("kinect.quickReaction", "Quick reaction", [this]() { return kinect->getFollowBigChanges(); }, [this](bool v) { kinect->setFollowBigChanges(v); }, "Follows large changes at once instead of averaging them in.");
	{
		Setting s;
		s.name = "kinect.averaging"; s.label = "Averaging"; s.group = "kinect"; s.type = "int"; s.min = 1; s.max = 40; s.step = 1; s.unit = "frames"; s.persist = false;
		s.help = "Depth frames averaged together.";
		s.get = [this]() { return ofJson(kinect->getAveragingSlots()); };
		s.set = [this](const ofJson& j) { if (j.is_number()) { kinect->setAveragingSlots((int)std::lround(j.get<double>())); kinect->saveSettingsNow(); } };
		add(s);
	}

	// ---- Pool: what SILT keeps for the microworld (MicroworldControl sends it there)
	{
		Setting s;
		s.name = "pool.autoEvents"; s.label = "Occasional events on their own"; s.group = "pool"; s.type = "bool";
		s.get = [this]() { return ofJson(microworld->getAutoEvents()); };
		s.set = [this](const ofJson& j) { if (j.is_boolean()) microworld->setAutoEvents(j.get<bool>()); };
		add(s);
		Setting c;
		c.name = "pool.copepods"; c.label = "Copepods (at most)"; c.group = "pool"; c.type = "int"; c.min = 0; c.max = 32; c.step = 1;
		c.get = [this]() { return ofJson(microworld->getCopepods()); };
		c.set = [this](const ofJson& j) { if (j.is_number()) microworld->setCopepods((int)std::lround(j.get<double>())); };
		add(c);
	}

	// ---- Colour on the sand: the page corrects the projector's image for the sand's colour and lifts its black
	{
		Setting s;
		s.name = "colour.sand"; s.label = "Sand colour"; s.group = "colour"; s.type = "color";
		s.help = "The sand's colour under white light (measured, or picked).";
		s.get = [this]() { return ofJson::array({sandColour.r, sandColour.g, sandColour.b}); };
		s.set = [this](const ofJson& j) {
			if (!j.is_array() || j.size() != 3) return;
			for (int k = 0; k < 3; k++) if (j[k].is_number()) sandColour[k] = ofClamp(j[k].get<float>(), 0.05f, 1.0f);
		};
		add(s);
	}
	f("colour.compensation", "Compensation", "colour", &compensation, 0.0f, 1.0f, 0.01f, "", "How far the projector's colours are corrected for the sand's colour (0: not at all).");
	f("colour.blackLevel", "Black level", "colour", &blackLevel, 0.0f, 0.3f, 0.005f, "", "Image values up to this are projected as black, so faint light does not tint the sand.");

	// ---- Calibration: the sand region drawn on the sand (not saved)
	{
		Setting s;
		s.name = "calib.showRoi"; s.label = "Show the sand region on the sand"; s.group = "calibration"; s.type = "bool"; s.persist = false;
		s.get = [this]() { return ofJson(kinect->isShowingROIonProjector()); };
		s.set = [this](const ofJson& j) { if (j.is_boolean()) kinect->showROIonProjector(j.get<bool>()); };
		add(s);
	}
}

void SiltService::load()
{
	ofFile file(ofToDataPath(SettingsFile));
	if (!file.exists()) return;
	ofJson j;
	try { j = ofLoadJson(file.getAbsolutePath()); } catch (...) { ofLogWarning("SiltService") << "Could not read " << SettingsFile; return; }
	if (!j.is_object()) return;
	// (the water's level before whether it was chosen: setting the level marks it chosen)
	for (const char* first : {"sand.water", "sand.waterChosen"})
		if (j.contains(first)) if (Setting* s = find(first)) s->set(j[first]);
	for (Setting& s : settings)
		if (s.persist && j.contains(s.name) && s.name != "sand.water" && s.name != "sand.waterChosen") s.set(j[s.name]);
	ofLogNotice("SiltService") << "Settings loaded from " << SettingsFile;
}

void SiltService::save()
{
	ofJson j = ofJson::object();
	for (const Setting& s : settings)
		if (s.persist) j[s.name] = s.get();
	if (!ofSavePrettyJson(SettingsFile, j)) ofLogWarning("SiltService") << "Could not write " << SettingsFile;
	saveDueAt = -1;
}

void SiltService::send(const ofJson& m)
{
	if (bridge && bridge->clients() > 0) bridge->sendText(m.dump());
}

void SiltService::sendSchema()
{
	ofJson list = ofJson::array();
	for (const Setting& s : settings) {
		ofJson e = {{"name", s.name}, {"label", s.label}, {"group", s.group}, {"type", s.type}};
		if (s.type == "float" || s.type == "int") { e["min"] = s.min; e["max"] = s.max; e["step"] = s.step; }
		if (!s.unit.empty()) e["unit"] = s.unit;
		if (!s.help.empty()) e["help"] = s.help;
		list.push_back(e);
	}
	send({{"silt", "schema"}, {"settings", list}});
}

void SiltService::sendValues()
{
	ofJson v = ofJson::object();
	for (const Setting& s : settings) v[s.name] = s.get();
	send({{"silt", "values"}, {"values", v}});
}

ofJson SiltService::status()
{
	const ofRectangle roi = kinect->getKinectROI();
	const ofVec2f kr = kinect->getKinectRes();
	const ofVec4f eq = kinect->getBasePlaneEq();
	const ofVec2f mm = bridge->getSizeMm();
	const ofVec2f pr = kinect->getProjectorRes();
	const auto prompt = kinect->currentPrompt();
	const auto state = kinect->GetApplicationState();
	const float range = bridge->rangeMaxMm() - bridge->rangeMinMm();
	ofJson j = {
		{"silt", "status"},
		{"version", 1},
		{"debugUi", debugUi},
		{"fps", ofGetFrameRate()},
		{"kinect", {{"open", kinect->isKinectOpened()}, {"fps", kinect->getKinectFps()}, {"res", {kr.x, kr.y}}}},
		{"projector", {{"found", projectorFound}, {"res", {pr.x, pr.y}}, {"shown", projectorShown ? projectorShown() : false}}},
		{"roi", {{"defined", kinect->isROICalibrated()}, {"rect", {roi.x, roi.y, roi.width, roi.height}}, {"drawing", kinect->isManualROIActive()}}},
		{"basePlane", {{"found", kinect->isBasePlaneComputed()}, {"eq", {eq.x, eq.y, eq.z, eq.w}}}},
		{"calibration", {
			{"calibrated", kinect->isCalibrated()},
			{"state", state == KinectProjector::APPLICATION_STATE_RUNNING ? "running" : state == KinectProjector::APPLICATION_STATE_CALIBRATING ? "calibrating" : "setup"},
			{"text", kinect->getCalibrationText()},
			{"level", level(kinect->getCalibrationStatus())},
			{"prompt", prompt.shown ? ofJson({{"title", prompt.title}, {"message", prompt.message}, {"needsOk", prompt.needsOk}}) : ofJson()},
		}},
		{"sizeMm", {mm.x, mm.y}},
		{"sand", {
			{"source", sandFromKinect && sandFromKinect() ? "kinect" : "test"},
			{"framesSent", bridge->framesSent()},
			{"minMm", bridge->rangeMinMm()}, {"maxMm", bridge->rangeMaxMm()},
			{"waterMm", bridge->rangeMinMm() + bridge->params.water * range},
			{"hands", (int)bridge->hands().size()},
		}},
		{"measuring", measure.stage != 0},
	};
	return j;
}

void SiltService::sendPreview(const std::string& which)
{
	const int w = 320, h = 240;
	ofPixels out;
	if (which == "color") {
		const ofPixels& c = kinect->getColorPixels();
		if (!c.isAllocated() || c.getWidth() == 0) return;
		out = c;
		out.resize(w, h);
	} else if (which == "depth") {
		const ofFloatPixels& d = kinect->getDepthPixels();
		if (!d.isAllocated() || d.getWidth() == 0) return;
		const int dw = d.getWidth(), dh = d.getHeight();
		// the range of the valid depths (mm), from a sample: near is bright
		std::vector<float> v;
		v.reserve(dw * dh / 16);
		for (int y = 0; y < dh; y += 4)
			for (int x = 0; x < dw; x += 4) { const float z = d[y * dw + x]; if (z > 1 && z < 4000) v.push_back(z); }
		float lo = 500, hi = 1500;
		if (v.size() > 16) {
			std::nth_element(v.begin(), v.begin() + v.size() / 50, v.end()); lo = v[v.size() / 50];
			std::nth_element(v.begin(), v.begin() + v.size() * 49 / 50, v.end()); hi = v[v.size() * 49 / 50];
		}
		const float inv = 1.0f / std::max(1.0f, hi - lo);
		out.allocate(w, h, OF_PIXELS_GRAY);
		for (int y = 0; y < h; y++)
			for (int x = 0; x < w; x++) {
				const float z = d[(y * dh / h) * dw + x * dw / w];
				out[y * w + x] = (z > 1 && z < 4000) ? (unsigned char)ofClamp(255.0f * (1.0f - (z - lo) * inv) * 0.85f + 30.0f, 30, 255) : 0;
			}
	} else {
		return;
	}
	ofBuffer jpeg;
	if (!ofSaveImage(out, jpeg, OF_IMAGE_FORMAT_JPEG, OF_IMAGE_QUALITY_MEDIUM)) return;
	send({{"silt", "preview"}, {"which", which}, {"w", w}, {"h", h}, {"data", base64(jpeg)}});
}

void SiltService::action(const std::string& name, const ofJson& m)
{
	if (name == "confirm") kinect->confirmPrompt();
	else if (name == "cancel") kinect->cancelCalibration();
	else if (name == "detectRoi") kinect->startAutomaticROIDetection();
	else if (name == "drawRoi") kinect->StartManualROIDefinition();
	else if (name == "setRoi") kinect->setKinectROIRect(ofRectangle(num<float>(m, "x", 0), num<float>(m, "y", 0), num<float>(m, "w", 0), num<float>(m, "h", 0)));
	else if (name == "autoAdjustRoi") kinect->autoAdjustROI();
	else if (name == "basePlane") kinect->acquireBasePlane();
	else if (name == "calibrateProjector") kinect->startAutomaticKinectProjectorCalibration();
	else if (name == "showRoi") kinect->showROIonProjector(m.value("on", false));
	else if (name == "start") { if (kinect->GetApplicationState() != KinectProjector::APPLICATION_STATE_RUNNING) kinect->startApplication(); }
	else if (name == "stop") kinect->stopApplication();
	else if (name == "waterDefault") { if (waterChosen) *waterChosen = false; if (waterDefault) waterDefault(); }
	else if (name == "resetSand") { if (waterChosen) *waterChosen = false; if (resetSand) resetSand(); }
	else if (name == "sculpt") {
		if (sculpt && !(sandFromKinect && sandFromKinect()))
			sculpt(glm::vec2(num<float>(m, "u", 0), num<float>(m, "v", 0)), num<float>(m, "sign", 1) < 0 ? -1.0f : 1.0f, ofClamp(num<float>(m, "dt", 0.016f), 0.0f, 0.1f));
	}
	else if (name == "testHand") bridge->setTestHand(m.value("on", false), glm::clamp(glm::vec2(num<float>(m, "x", 0), num<float>(m, "y", 0)), glm::vec2(0), glm::vec2(1)), m.value("touch", false));
	else if (name == "measureSand") {
		if (!kinect->isKinectOpened() || !kinect->isROICalibrated()) { send({{"silt", "error"}, {"text", "Measuring the sand's colour needs the Kinect and the sand region."}}); return; }
		measure = Measure();
		measure.stage = 1;
		measure.t0 = ofGetElapsedTimef();
	}
	else if (name == "quit") ofExit();
	else send({{"silt", "error"}, {"text", "Unknown action: " + name}});
	statusAt = -1;
}

void SiltService::handle(const ofJson& m)
{
	const std::string op = m.value("op", "");
	if (op == "hello") { sendSchema(); sendValues(); send(status()); }
	else if (op == "set") {
		Setting* s = find(m.value("name", ""));
		if (!s || !m.contains("value")) { send({{"silt", "error"}, {"text", "Unknown setting: " + m.value("name", "")}}); return; }
		s->set(m["value"]);
		valuesDirtyAt = ofGetElapsedTimef();
		if (s->persist) saveDueAt = ofGetElapsedTimef() + 1.0f;
	}
	else if (op == "do") action(m.value("name", ""), m);
	else if (op == "preview") {
		previews.clear();
		if (m.contains("which") && m["which"].is_array())
			for (const auto& w : m["which"]) if (w.is_string()) previews.push_back(w.get<std::string>());
		previewHz = ofClamp(num<float>(m, "hz", 4), 0.5f, 10.0f);
	}
}

void SiltService::updateMeasure()
{
	if (measure.stage == 0) return;
	const float t = ofGetElapsedTimef() - measure.t0;
	// white on the sand for a moment (the camera's exposure settles), then the colour camera averaged over the region
	if (measure.stage == 1 && t > 1.2f) measure.stage = 2;
	if (measure.stage == 2) {
		const ofPixels& c = kinect->getColorPixels();
		const ofRectangle r = kinect->getKinectROI();
		if (c.isAllocated() && c.getNumChannels() >= 3) {
			const int cw = c.getWidth(), ch = c.getHeight(), nc = c.getNumChannels();
			for (int y = (int)r.getTop(); y < (int)r.getBottom() && y < ch; y += 4)
				for (int x = (int)r.getLeft(); x < (int)r.getRight() && x < cw; x += 4) {
					const unsigned char* px = &c.getData()[(y * cw + x) * nc];
					measure.sum += glm::dvec3(px[0], px[1], px[2]);
					measure.n += 1;
				}
		}
		if (t > 1.8f) {
			if (measure.n > 0) {
				glm::dvec3 a = measure.sum / measure.n;
				const double top = std::max({a.r, a.g, a.b, 1.0});
				sandColour = glm::clamp(glm::vec3(a / top), glm::vec3(0.05f), glm::vec3(1.0f));
				saveDueAt = ofGetElapsedTimef() + 0.2f;
				valuesDirtyAt = ofGetElapsedTimef();
			} else {
				send({{"silt", "error"}, {"text", "The colour camera gave no image to measure."}});
			}
			measure = Measure();
			statusAt = -1;
		}
	}
}

void SiltService::update()
{
	if (!bridge) return;
	const float now = ofGetElapsedTimef();
	const int n = bridge->clients();
	if (n == 0) previews.clear();
	lastClients = n;
	for (const std::string& text : bridge->takeMessages()) {
		ofJson m;
		try { m = ofJson::parse(text); } catch (...) { continue; }
		if (!m.is_object()) continue;
		if (m.value("to", "") == "silt") handle(m);
		else microworld->receive(m);
	}
	updateMeasure();
	if (n > 0 && (statusAt < 0 || now - statusAt >= 0.5f)) {
		statusAt = now;
		send(status());
		// (the values as well, when they changed: by the page, a measurement or SILT's debug interface)
		static std::string last;
		ofJson v = ofJson::object();
		for (const Setting& s : settings) v[s.name] = s.get();
		const std::string d = v.dump();
		if (d != last || valuesDirtyAt >= 0) { last = d; valuesDirtyAt = -1; send({{"silt", "values"}, {"values", v}}); }
	}
	for (const std::string& w : previews) {
		float& at = previewAt[w];
		if (now - at >= 1.0f / previewHz) { at = now; sendPreview(w); }
	}
	if (saveDueAt >= 0 && now >= saveDueAt) save();
}
