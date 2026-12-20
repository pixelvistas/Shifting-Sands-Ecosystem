/***********************************************************************
MicroworldControl.cpp - SILT's Microworld window

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "MicroworldControl.h"
#include "../Gui/SiltStyle.h"
#include "ofxImGui.h"

#include <cstdlib>

namespace {
const int ParticleCounts[] = {16384, 32768, 65536, 131072, 262144, 524288};
const char* ParticleNames[] = {"16 k", "32 k", "65 k", "131 k", "262 k", "524 k"};
const char* MicroscopeNames[] = {"Off", "Light", "Full", "Strong"};
const char* GrainNames[] = {"Off", "Fine", "Heavy"};

std::string clock(double seconds)
{
	const long s = (long)std::max(0.0, seconds);
	char b[32];
	std::snprintf(b, sizeof b, "%ld:%02ld:%02ld", s / 3600, (s / 60) % 60, s % 60);
	return b;
}
template <typename T> T get(const ofJson& j, const char* key, T fallback)
{
	auto it = j.find(key);
	if (it == j.end() || it->is_null()) return fallback;
	try { return it->get<T>(); } catch (...) { return fallback; }
}
std::string capitalised(std::string s)
{
	if (!s.empty()) s[0] = (char)std::toupper((unsigned char)s[0]);
	return s;
}
}

void MicroworldControl::setup(SandBridge* b, const std::string& repositoryRoot)
{
	bridge = b;
	root = repositoryRoot;
}

void MicroworldControl::send(const ofJson& message)
{
	if (bridge) bridge->sendText(message.dump());
}

void MicroworldControl::update()
{
	if (!bridge) return;
	const int n = bridge->clients();
	if (n > 0 && lastClients == 0) {
		// a microworld (re)connected: it starts with pool events off; SILT's choice goes to it
		send({{"cmd", "autoEvents"}, {"on", autoEvents}});
		send({{"cmd", "copepods"}, {"value", copepods}});
		send({{"cmd", "listSaves"}});
	}
	if (n == 0) status = ofJson();
	lastClients = n;
}

void MicroworldControl::setAutoEvents(bool on)
{
	autoEvents = on;
	send({{"cmd", "autoEvents"}, {"on", autoEvents}});
}

void MicroworldControl::setCopepods(int n)
{
	copepods = std::max(0, std::min(32, n));
	send({{"cmd", "copepods"}, {"value", copepods}});
}

void MicroworldControl::receive(const ofJson& m)
{
	{
		if (m.contains("status") && m["status"].is_object()) status = m["status"];
		if (m.contains("saves") && m["saves"].is_array()) {
			saves.clear();
			for (const auto& s : m["saves"]) {
				Save v;
				v.id = get<std::string>(s, "id", "");
				v.name = get<std::string>(s, "name", v.id);
				v.savedAt = get<double>(s, "savedAt", 0);
				v.simTime = get<double>(s, "simTime", 0);
				v.count = get<int>(s, "count", 0);
				if (!v.id.empty()) saves.push_back(v);
			}
		}
		if (m.contains("error")) lastError = get<std::string>(m, "cmd", "") + ": " + get<std::string>(m, "error", "");
	}
}

void MicroworldControl::launch()
{
	// tools/microworld/start.* builds the page if needed and starts the desktop app connected to the sand (--sand); this
	// SILT is already running, so the app starts none of its own (--no-silt)
#ifdef TARGET_WIN32
	const std::string cmd = "start \"SILT microworld\" /D \"" + root + "\" cmd /c \"tools\\microworld\\start.cmd --sand --no-silt\"";
#else
	const std::string cmd = "cd \"" + root + "\" && (tools/microworld/start.sh --sand --no-silt > /dev/null 2>&1 &)";
#endif
	const int r = std::system(cmd.c_str());
	launchNote = r == 0 ? "Starting the microworld (the first start installs and builds it)." : "Could not start tools/microworld/start.";
}

void MicroworldControl::drawGui(const char* sourceText, bool& waterChosen)
{
	using SiltStyle::Status;
	const bool on = connected() && status.is_object() && !status.empty();

	// ---- Connection
	if (!bridge->listening()) {
		SiltStyle::statusText(Status::Error, "Sand link not listening: %s", bridge->error().c_str());
	} else if (connected()) {
		SiltStyle::statusText(Status::Ok, "Microworld connected");
	} else {
		SiltStyle::statusText(Status::Warning, "Waiting for the microworld (port 47830)");
	}
	if (!connected()) {
		if (ImGui::Button("Launch microworld")) launch();
		if (!launchNote.empty()) ImGui::TextDisabled("%s", launchNote.c_str());
	} else {
		if (ImGui::Button(get<bool>(status, "desk", false) ? "Show desktop window" : "Open desktop window")) send({{"cmd", "desk"}});
	}
	if (!lastError.empty()) {
		SiltStyle::statusText(Status::Error, "%s", lastError.c_str());
		ImGui::SameLine();
		if (ImGui::SmallButton("Clear")) lastError.clear();
	}

	// ---- Run
	if (ImGui::CollapsingHeader("Run", ImGuiTreeNodeFlags_DefaultOpen)) {
		ImGui::BeginDisabled(!on);
		const bool paused = get<bool>(status, "paused", false);
		if (ImGui::Button(paused ? "Start" : "Stop")) send({{"cmd", paused ? "play" : "pause"}});
		ImGui::SameLine();
		if (ImGui::Button("New world")) send({{"cmd", "newWorld"}});
		ImGui::SetNextItemWidth(ImGui::GetFontSize() * 10);
		ImGui::SliderFloat("Speed", &speed, 0.25f, 16.0f, "%.2f x", ImGuiSliderFlags_Logarithmic);
		if (ImGui::IsItemDeactivatedAfterEdit()) send({{"cmd", "speed"}, {"value", speed}});
		ImGui::SameLine();
		if (ImGui::SmallButton("1x")) { speed = 1.0f; send({{"cmd", "speed"}, {"value", 1}}); }
		ImGui::SameLine();
		if (ImGui::SmallButton("Fast")) send({{"cmd", "speed"}, {"value", "fast"}});
		ImGui::SetNextItemWidth(ImGui::GetFontSize() * 10);
		ImGui::Combo("Particles", &particleChoice, ParticleNames, IM_ARRAYSIZE(ParticleNames));
		ImGui::SameLine();
		if (ImGui::Button("Apply")) send({{"cmd", "particles"}, {"value", ParticleCounts[particleChoice]}});
		ImGui::EndDisabled();
		if (on) {
			ImGui::Text("World time %s  ·  %d particles  ·  %d living  ·  %d species",
				clock(get<double>(status, "simTime", 0)).c_str(), get<int>(status, "count", 0),
				get<int>(status, "living", 0), get<int>(status, "species", 0));
			ImGui::Text("Era: %s  ·  %s", get<std::string>(status, "era", "").c_str(),
				get<std::string>(status, "phase", "").c_str());
		}
	}

	// ---- Copepods: the catalogue's one animal, not founded from cells (microworld/src/silt/copepod.js); the
	// microworld's species are Tidemote's own, drawn up close as the catalogue's organisms (docs/ORGANISMS.md)
	if (ImGui::CollapsingHeader("Copepods")) {
		ImGui::SetNextItemWidth(ImGui::GetFontSize() * 8);
		if (ImGui::SliderInt("Copepods (at most)", &copepods, 0, 32)) send({{"cmd", "copepods"}, {"value", copepods}});
		const ofJson pods = on && status.contains("copepods") ? status["copepods"] : ofJson();
		const int inPool = pods.is_object() && pods.contains("n") ? pods["n"].get<int>() : -1;
		// one more at once, into open water (instead of waiting for a newcomer), while the pool has room
		ImGui::SameLine();
		ImGui::BeginDisabled(!on || inPool >= copepods);
		if (ImGui::Button("Add copepod")) send({{"cmd", "addCopepod"}});
		ImGui::EndDisabled();
		if (inPool >= 0) {
			ImGui::SameLine();
			ImGui::TextDisabled("%d in the pool", inPool);
		}
	}

	// ---- Saved worlds
	if (ImGui::CollapsingHeader("Saved worlds")) {
		ImGui::BeginDisabled(!on);
		ImGui::SetNextItemWidth(ImGui::GetFontSize() * 14);
		ImGui::InputTextWithHint("##name", "name (optional)", saveName, sizeof saveName);
		ImGui::SameLine();
		if (ImGui::Button("Save")) { send({{"cmd", "save"}, {"name", std::string(saveName)}}); saveName[0] = 0; }
		ImGui::SameLine();
		if (ImGui::SmallButton("Refresh")) send({{"cmd", "listSaves"}});
		if (saves.empty()) ImGui::TextDisabled("No saved worlds.");
		for (const Save& s : saves) {
			ImGui::PushID(s.id.c_str());
			if (ImGui::SmallButton("Load")) send({{"cmd", "load"}, {"id", s.id}});
			ImGui::SameLine();
			if (ImGui::SmallButton("Delete")) send({{"cmd", "removeSave"}, {"id", s.id}});
			ImGui::SameLine();
			ImGui::Text("%s  (%s, %d particles)", s.name.c_str(), clock(s.simTime).c_str(), s.count);
			ImGui::PopID();
		}
		ImGui::EndDisabled();
	}

	// ---- Look
	if (ImGui::CollapsingHeader("Look")) {
		ImGui::BeginDisabled(!on);
		const ofJson look = on && status.contains("look") ? status["look"] : ofJson::object();
		float glow = get<float>(look, "glow", 0.012f);
		if (ImGui::SliderFloat("Glow", &glow, 0.0f, 0.05f, "%.3f")) send({{"cmd", "look"}, {"glow", glow}});
		int scope = get<int>(look, "microscope", 2);
		if (ImGui::Combo("Darkfield optics", &scope, MicroscopeNames, IM_ARRAYSIZE(MicroscopeNames))) send({{"cmd", "look"}, {"microscope", scope}});
		int grain = get<int>(look, "grain", 0);
		if (ImGui::Combo("Film grain", &grain, GrainNames, IM_ARRAYSIZE(GrainNames))) send({{"cmd", "look"}, {"grain", grain}});
		float exposure = get<float>(look, "exposure", 1.0f);
		if (ImGui::SliderFloat("Exposure", &exposure, 0.25f, 4.0f, "%.2f", ImGuiSliderFlags_Logarithmic)) send({{"cmd", "look"}, {"exposure", exposure}});
		float trails = get<float>(look, "trails", 0.45f);
		if (ImGui::SliderFloat("Trails", &trails, 0.0f, 0.95f, "%.2f")) send({{"cmd", "look"}, {"trails", trails}});
		bool specks = get<bool>(look, "specks", true);
		if (ImGui::Checkbox("Specks", &specks)) send({{"cmd", "look"}, {"specks", specks}});
		ImGui::EndDisabled();
	}

	// ---- Pool events
	if (ImGui::CollapsingHeader("Pool events")) {
		ImGui::BeginDisabled(!on);
		const ofJson ev = on && status.contains("event") ? status["event"] : ofJson();
		if (ev.is_object()) {
			SiltStyle::statusText(Status::Warning, "%s: %s", capitalised(get<std::string>(ev, "type", "")).c_str(),
				get<std::string>(ev, "phase", "").c_str());
			ImGui::SameLine();
			if (ImGui::SmallButton("End")) send({{"cmd", "endEvent"}});
		} else {
			ImGui::TextDisabled("No event under way.");
		}
		const ofJson types = on && status.contains("events") ? status["events"] : ofJson::array();
		ImGui::BeginDisabled(ev.is_object());
		bool first = true;
		for (const auto& t : types) {
			if (!t.is_string()) continue;
			if (!first) ImGui::SameLine();
			first = false;
			const std::string type = t.get<std::string>();
			if (ImGui::Button(capitalised(type).c_str())) send({{"cmd", "event"}, {"type", type}});
		}
		ImGui::EndDisabled();
		if (ImGui::Checkbox("Occasional events on their own", &autoEvents)) send({{"cmd", "autoEvents"}, {"on", autoEvents}});
		ImGui::EndDisabled();
	}

	// ---- Sand
	if (ImGui::CollapsingHeader("Sand", ImGuiTreeNodeFlags_DefaultOpen)) {
		ImGui::Text("Source: %s", sourceText);
		ImGui::Text("Frames sent: %d", bridge->framesSent());
		const float range = bridge->rangeMaxMm() - bridge->rangeMinMm();
		if (ImGui::SliderFloat("Water level", &bridge->params.water, 0.0f, 1.0f, "%.3f")) waterChosen = true;
		ImGui::SameLine();
		ImGui::TextDisabled("%.0f mm", bridge->rangeMinMm() + bridge->params.water * range);
		if (waterDefault) {
			ImGui::SameLine();
			ImGui::BeginDisabled(!waterChosen);
			if (ImGui::SmallButton("Default")) {
				waterChosen = false;
				waterDefault();
			}
			ImGui::EndDisabled();
			if (ImGui::IsItemHovered(ImGuiHoveredFlags_AllowWhenDisabled))
				ImGui::SetTooltip("The water just above flat sand: the sand's median height plus 10 mm,\n"
				                  "set on start, after calibration and after Reset, then held at that height.");
		}
		if (sculpt) {
			ImGui::TextDisabled("Sculpt: left-drag on the preview raises sand, right-drag digs.");
			if (resetSand) {
				ImGui::SameLine();
				if (ImGui::SmallButton("Reset sand")) {
					waterChosen = false;
					resetSand();
				}
			}
		}
		ImGui::Text("Hands: %d", (int)bridge->hands().size());
		ImGui::SameLine();
		ImGui::Checkbox("Test hand on the preview", &testHand);
		if (ImGui::IsItemHovered())
			ImGui::SetTooltip("The mouse over the preview is a hand: hovering it shades the water, holding the left button touches.\n"
			                  "Touch the water, lift, and touch again elsewhere to carry organisms.");
		const float pw = ImGui::GetContentRegionAvail().x;
		const ImVec2 size(pw, pw * bridge->height() / std::max(1, bridge->width()));
		const ImVec2 at = ImGui::GetCursorScreenPos();
		const ofTexture& t = bridge->preview();
		bool over = false, pressed = false;
		if (t.isAllocated()) {
			ImGui::Image(ImTextureRef((ImTextureID)(uintptr_t)t.getTextureData().textureID), size);
			// (an invisible button over it, so a press is the test hand's and does not move the window)
			ImGui::SetCursorScreenPos(at);
			ImGui::InvisibleButton("##preview", size, ImGuiButtonFlags_MouseButtonLeft | ImGuiButtonFlags_MouseButtonRight);
			over = ImGui::IsItemHovered();
			pressed = ImGui::IsItemActive();
			// the hands found, and the test hand: the palm's size, the fingertip (green: touching)
			ImDrawList* dl = ImGui::GetWindowDrawList();
			const ImU32 touchCol = ImGui::GetColorU32(SiltStyle::statusColor(Status::Ok));
			const ImU32 hoverCol = ImGui::GetColorU32(SiltStyle::statusColor(Status::Warning));
			for (const SandBridge::Hand& a : bridge->hands()) {
				const ImU32 col = a.touching(bridge->params.touchMm) ? touchCol : hoverCol;
				dl->AddCircle(ImVec2(at.x + a.palm.x * size.x, at.y + a.palm.y * size.y), std::max(3.0f, a.radius * size.x), col, 0, 1.5f);
				dl->AddCircleFilled(ImVec2(at.x + a.tip.x * size.x, at.y + a.tip.y * size.y), 3.0f, col);
			}
		}
		const bool test = testHand && (over || pressed);
		glm::vec2 m(0.0f);
		if (test) {
			const ImVec2 mp = ImGui::GetMousePos();
			m = glm::clamp(glm::vec2((mp.x - at.x) / size.x, (mp.y - at.y) / size.y), glm::vec2(0.0f), glm::vec2(1.0f));
		}
		bridge->setTestHand(test, m, test && pressed && ImGui::IsMouseDown(ImGuiMouseButton_Left));
		// sculpting the test sandbox: a drag that began on the preview (left raises, right digs)
		if (sculpt && !testHand && pressed) {
			const ImVec2 mp = ImGui::GetMousePos();
			const glm::vec2 uv((mp.x - at.x) / size.x, (mp.y - at.y) / size.y);
			const float sign = ImGui::IsMouseDown(ImGuiMouseButton_Right) ? -1.0f : 1.0f;
			if (uv.x >= 0 && uv.x <= 1 && uv.y >= 0 && uv.y <= 1) sculpt(uv, sign, ImGui::GetIO().DeltaTime);
		}
		if (ImGui::TreeNode("Filter")) {
			auto& p = bridge->params;
			ImGui::SliderFloat("Smoothing", &p.smoothing, 0.02f, 1.0f, "%.2f");
			ImGui::SliderFloat("Noise band (mm)", &p.noiseMm, 0.0f, 20.0f, "%.1f");
			ImGui::SliderFloat("Settle (s)", &p.settleSeconds, 0.0f, 3.0f, "%.2f");
			ImGui::SliderFloat("Hand rise (mm)", &p.handRiseMm, 10.0f, 200.0f, "%.0f");
			ImGui::SliderFloat("Hand settle (s)", &p.handSettleSeconds, 0.5f, 10.0f, "%.1f");
			ImGui::SliderInt("Hand margin", &p.handMargin, 0, 8);
			ImGui::SliderFloat("Finger rise (mm)", &p.fingerMm, 2.0f, 30.0f, "%.0f");
			ImGui::SliderInt("Finger reach (texels)", &p.fingerTexels, 0, 40);
			ImGui::SliderFloat("Touch below (mm)", &p.touchMm, 5.0f, 80.0f, "%.0f");
			ImGui::TreePop();
		}
	}
}
