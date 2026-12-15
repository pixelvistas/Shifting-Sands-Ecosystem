/***********************************************************************
TidePool.cpp - see TidePool.h

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "TidePool.h"
#include "Gui/SiltStyle.h"
#include "Gui/IconsFontAwesome5.h"
#include "imgui.h"

namespace
{
	const std::string ShaderDir = "shaders/microworlds/tidepool/";
	constexpr GLuint GroupSize = 256;

	GLuint groups(int n) { return (GLuint)((n + GroupSize - 1) / GroupSize); }

	void setUniform1ui(const ofShader& s, const char* name, uint32_t v)
	{
		glUniform1ui(s.getUniformLocation(name), v);
	}

	void barrier()
	{
		glMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT);
	}
}

void TidePool::setup(const ofRectangle& domainMm)
{
	domain = domainMm;

	GLint vendorOk = 0;
	glGetIntegerv(GL_MAX_COMPUTE_WORK_GROUP_INVOCATIONS, &vendorOk);
	ofLogNotice("TidePool") << "max compute invocations per workgroup " << vendorOk;

	particlesA.allocate(MaxParticles * sizeof(Particle), nullptr, GL_DYNAMIC_DRAW);
	particlesB.allocate(MaxParticles * sizeof(Particle), nullptr, GL_DYNAMIC_DRAW);
	cellRank.allocate(MaxParticles * 2 * sizeof(uint32_t), nullptr, GL_DYNAMIC_DRAW);
	sortedIndex.allocate(MaxParticles * sizeof(uint32_t), nullptr, GL_DYNAMIC_DRAW);
	uint32_t zero[6] = {0, 0, 0, 0, 0, 0};
	stats.allocate(sizeof(zero), zero, GL_DYNAMIC_READ);
	allocateGrid();
	loadShaders();

	glGenQueries(4, timerQueries);
	reset();
}

TidePool::~TidePool()
{
	// Vertex array objects belong to their windows' contexts, which are gone by
	// now; only the shared objects are released here.
	if (simulationDone) glDeleteSync(simulationDone);
	if (timerQueries[0]) glDeleteQueries(4, timerQueries);
}

void TidePool::bindPointAttributes()
{
	GLuint& vao = pointVaos[ofGetCurrentWindow().get()];
	if (vao == 0) glGenVertexArrays(1, &vao);
	glBindVertexArray(vao);
	glBindBuffer(GL_ARRAY_BUFFER, particlesA.getId());
	glVertexAttribPointer(0, 2, GL_FLOAT, GL_FALSE, sizeof(Particle), (const void*)offsetof(Particle, pos));
	glVertexAttribPointer(4, 1, GL_FLOAT, GL_FALSE, sizeof(Particle), (const void*)offsetof(Particle, density));
	glVertexAttribIPointer(5, 1, GL_UNSIGNED_INT, sizeof(Particle), (const void*)offsetof(Particle, flags));
	glEnableVertexAttribArray(0);
	glEnableVertexAttribArray(4);
	glEnableVertexAttribArray(5);
	glBindBuffer(GL_ARRAY_BUFFER, 0);
}

void TidePool::allocateGrid()
{
	float const h = params.smoothingLength;
	gridSize = glm::ivec2((int)std::ceil(domain.width / h), (int)std::ceil(domain.height / h));
	numCells = gridSize.x * gridSize.y;
	cellCount.allocate(numCells * sizeof(uint32_t), nullptr, GL_DYNAMIC_DRAW);
	cellStart.allocate((numCells + 1) * sizeof(uint32_t), nullptr, GL_DYNAMIC_DRAW);
	gridSmoothingLength = h;
}

void TidePool::loadShaders()
{
	auto loadCompute = [](ofShader& s, const std::string& file) {
		s.setupShaderFromFile(GL_COMPUTE_SHADER, ShaderDir + file);
		s.linkProgram();
	};
	loadCompute(clearCells, "clear_cells.comp");
	loadCompute(count, "count.comp");
	loadCompute(scan, "scan.comp");
	loadCompute(scatter, "scatter.comp");
	loadCompute(sortCells, "sort_cells.comp");
	loadCompute(gather, "gather.comp");
	loadCompute(density, "density.comp");
	loadCompute(integrate, "integrate.comp");
	pointShader.load(ShaderDir + "particles.vert", ShaderDir + "particles.frag");
	siltShader.load(ShaderDir + "silt.vert", ShaderDir + "silt.frag");
}

void TidePool::setTerrain(const ofTexture& heightMm)
{
	terrain = &heightMm;
	terrainTexelMm = glm::vec2(domain.width / heightMm.getWidth(), domain.height / heightMm.getHeight());
}

void TidePool::setEmitter(const glm::vec2& positionMm, const glm::vec2& direction)
{
	emitterPos = positionMm;
	emitterDir = glm::normalize(direction);
}

void TidePool::reset()
{
	numParticles = 0;
	numWater = 0;
	numSilt = 0;
	suspendedSilt = 0;
	depositedSilt = 0;
	nextId = 0;
	stepIndex = 0;
	rng.seed(params.seed);
	emitterCarry = 0.0;
	siltCarry = 0.0;
	simTime = 0.0;
	maxSpeed = 0.0f;
	maxDensity = 0.0f;
	maxSlope = 0.0f;
	meanSpeed = 0.0f;
	stepRequested = false;
}

void TidePool::drain()
{
	// Remove the water and keep the silt: read the particles back and write the
	// grains back in their current order. A rare user action, so a read-back is
	// simpler than a GPU compaction pass.
	std::vector<Particle> kept;
	if (numSilt > 0) {
		glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
		kept.reserve(numSilt);
		const Particle* p = particlesA.map<Particle>(GL_READ_ONLY);
		if (p) {
			for (int k = 0; k < numParticles; k++) {
				if ((p[k].flags & 0xffu) == ElementSilt) kept.push_back(p[k]);
			}
			particlesA.unmap();
		}
	}
	numParticles = 0;
	numWater = 0;
	numSilt = 0;
	append(kept);
	maxSpeed = 0.0f;
	maxDensity = 0.0f;
	maxSlope = 0.0f;
	meanSpeed = 0.0f;
}

float TidePool::uniform01()
{
	return (rng() >> 8) * (1.0f / 16777216.0f);
}

void TidePool::append(const std::vector<Particle>& added)
{
	if (added.empty()) return;
	glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
	particlesA.updateData(numParticles * sizeof(Particle), added.size() * sizeof(Particle), added.data());
	numParticles += (int)added.size();
	for (const auto& p : added) {
		if ((p.flags & 0xffu) == ElementSilt) numSilt++;
		else numWater++;
	}
	fenceWrites();  // rain and silt are added from the interface, after update()
}

void TidePool::fenceWrites()
{
	// Marks the end of the buffer writes issued so far, for the other window's context
	if (simulationDone) glDeleteSync(simulationDone);
	simulationDone = glFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
	glFlush();
}

void TidePool::emit(double simSeconds)
{
	if (!params.emitterOn) return;
	// The emitter rate counts all emitted particles; the silt fraction of them are
	// silt grains, carried in suspension, the rest water.
	float const f = ofClamp(params.siltFraction, 0.0f, 1.0f);
	float const waterRate = params.emitterRate * (1.0f - f);
	emitterCarry += waterRate * simSeconds;
	siltCarry += params.emitterRate * f * simSeconds;
	int nWater = (int)emitterCarry;
	int nSilt = (int)siltCarry;
	emitterCarry -= nWater;
	siltCarry -= nSilt;
	nWater = std::min(nWater, std::max(std::min(params.particleCap, MaxPerElement) - numWater, 0));
	nSilt = std::min(nSilt, std::max(std::min(params.siltCap, MaxPerElement) - numSilt, 0));
	if (nWater + nSilt <= 0) return;

	// Inflow speed chosen so that the emitted water has the rest density:
	// rate = rho0 / m * width * speed.
	float const speed = ofClamp(waterRate / (params.restDensity * emitterWidthMm), 50.0f, 1000.0f);
	float const depth = speed * (float)simSeconds;  // strip length covered in this step
	glm::vec2 const across(-emitterDir.y, emitterDir.x);

	std::vector<Particle> added(nWater + nSilt);
	for (int k = 0; k < (int)added.size(); k++) {
		Particle& p = added[k];
		float const a = (uniform01() - 0.5f) * emitterWidthMm;
		float const b = uniform01() * depth;
		p = Particle{};
		p.pos = emitterPos + across * a + emitterDir * b;
		p.pos = glm::clamp(p.pos, glm::vec2(domain.getMinX(), domain.getMinY()) + 1.0f,
		                   glm::vec2(domain.getMaxX(), domain.getMaxY()) - 1.0f);
		p.vel = emitterDir * speed;
		p.mass = 1.0f;
		p.id = nextId++;
		if (k < nWater) {
			p.flags = ElementWater;
			p.density = params.restDensity;
		} else {
			p.flags = ElementSilt;  // suspended
		}
	}
	append(added);
}

std::vector<TidePool::Particle> TidePool::stratified(int n, uint32_t flags)
{
	// Jittered stratified sampling: a grid of at least n cells with the domain's
	// aspect ratio, n of them chosen by a seeded shuffle, one particle per cell.
	int const nx = (int)std::ceil(std::sqrt(n * domain.width / domain.height));
	int const ny = (int)std::ceil((float)n / nx);
	std::vector<int> cells(nx * ny);
	for (size_t k = 0; k < cells.size(); k++) cells[k] = (int)k;
	for (size_t k = cells.size() - 1; k > 0; k--) {
		size_t r = rng() % (k + 1);
		std::swap(cells[k], cells[r]);
	}
	float const cw = domain.width / nx, ch = domain.height / ny;

	std::vector<Particle> added(n);
	for (int k = 0; k < n; k++) {
		int const c = cells[k];
		Particle& p = added[k];
		p = Particle{};
		p.pos = glm::vec2(domain.x + (c % nx + uniform01()) * cw, domain.y + (c / nx + uniform01()) * ch);
		p.mass = 1.0f;
		p.flags = flags;
		if ((flags & 0xffu) == ElementWater) p.density = params.restDensity;
		p.id = nextId++;
	}
	return added;
}

void TidePool::scatterSilt()
{
	int const n = std::min(params.scatterCount, std::min(params.siltCap, MaxPerElement) - numSilt);
	if (n <= 0) return;
	append(stratified(n, ElementSilt | StateDeposited));
}

void TidePool::rain()
{
	int const n = std::min(params.rainCount, std::min(params.particleCap, MaxPerElement) - numWater);
	if (n <= 0) return;
	append(stratified(n, ElementWater));
}

double TidePool::cflSubstep() const
{
	double const h = params.smoothingLength;
	double const c = std::sqrt((double)params.stiffness);
	// Advection and sound: dt <= C h / (c + v_max)
	double dt = CflNumber * h / (c + maxSpeed);
	// Viscous diffusion: dt <= 0.125 h^2 / nu
	if (params.viscosity > 0) dt = std::min(dt, 0.125 * h * h / params.viscosity);
	// Body forces (terrain gravity g |grad H|, at least g, and the wall force, at most
	// k/h): dt <= 0.25 sqrt(h / a_max). The slope is the steepest under any particle
	// in the previous step.
	double const aMax = params.gravity * std::max(1.0f, maxSlope) + params.stiffness / h;
	dt = std::min(dt, 0.25 * std::sqrt(h / aMax));
	return dt;
}

void TidePool::update(double /*dtSeconds*/)
{
	// The simulation advances a fixed FrameStepSeconds per frame, in equal
	// substeps no longer than the CFL limit. When the cap on substeps would be
	// exceeded, the substep stays at the CFL limit and the frame covers less
	// simulated time (slow motion) rather than becoming unstable.
	if (params.smoothingLength != gridSmoothingLength) allocateGrid();
	if (paused && !stepRequested) return;

	double const dtLimit = cflSubstep();
	int substeps = (int)std::ceil(FrameStepSeconds / dtLimit);
	double dt;
	capped = substeps > params.maxSubsteps;
	if (capped) {
		substeps = params.maxSubsteps;
		dt = dtLimit;
	} else {
		substeps = std::max(substeps, 1);
		dt = FrameStepSeconds / substeps;
	}
	if (stepRequested) {  // step once: a single substep
		substeps = 1;
		capped = false;
		stepRequested = false;
	}
	lastSubstep = dt;
	lastSubsteps = substeps;

	emit(dt * substeps);

	// GPU time of the substeps, read back a few frames later (no stall)
	GLuint const q = timerQueries[timerFrame % 4];
	glBeginQuery(GL_TIME_ELAPSED, q);
	if (numParticles > 0 && terrain) {
		for (int s = 0; s < substeps; s++) simulateSubstep((float)dt);
	}
	glEndQuery(GL_TIME_ELAPSED);
	timerFrame++;
	if (timerFrame >= 4) {
		GLuint const old = timerQueries[timerFrame % 4];
		GLint available = 0;
		glGetQueryObjectiv(old, GL_QUERY_RESULT_AVAILABLE, &available);
		if (available) {
			GLuint64 ns = 0;
			glGetQueryObjectui64v(old, GL_QUERY_RESULT, &ns);
			gpuMs = ns * 1e-6;
		}
	}
	simTime += dt * substeps;
	readStats();
	fenceWrites();
}

void TidePool::setCommonUniforms(const ofShader& s) const
{
	setUniform1ui(s, "numParticles", (uint32_t)numParticles);
	s.setUniform4f("domainMm", domain.x, domain.y, domain.width, domain.height);
	s.setUniform2i("gridSize", gridSize.x, gridSize.y);
	s.setUniform1f("smoothingLength", params.smoothingLength);
}

void TidePool::simulateSubstep(float dt)
{
	particlesA.bindBase(GL_SHADER_STORAGE_BUFFER, 0);
	particlesB.bindBase(GL_SHADER_STORAGE_BUFFER, 1);
	cellCount.bindBase(GL_SHADER_STORAGE_BUFFER, 2);
	cellStart.bindBase(GL_SHADER_STORAGE_BUFFER, 3);
	cellRank.bindBase(GL_SHADER_STORAGE_BUFFER, 4);
	sortedIndex.bindBase(GL_SHADER_STORAGE_BUFFER, 5);
	stats.bindBase(GL_SHADER_STORAGE_BUFFER, 6);

	auto run = [&](ofShader& s, GLuint numGroups, const std::function<void()>& uniforms) {
		s.begin();
		setCommonUniforms(s);
		if (uniforms) uniforms();
		s.dispatchCompute(numGroups, 1, 1);
		s.end();
		barrier();
	};
	auto cellUniform = [&](ofShader& s) { return [&s, this]() { setUniform1ui(s, "numCells", (uint32_t)numCells); }; };

	// Uniform grid, cell size h: count, prefix sum, scatter, order within cells, gather
	run(clearCells, groups(numCells), cellUniform(clearCells));
	run(count, groups(numParticles), nullptr);
	run(scan, 1, cellUniform(scan));
	run(scatter, groups(numParticles), nullptr);
	run(sortCells, groups(numCells), cellUniform(sortCells));
	run(gather, groups(numParticles), nullptr);

	// SPH
	run(density, groups(numParticles), [&]() {
		density.setUniform1f("restDensity", params.restDensity);
		density.setUniform1f("stiffness", params.stiffness);
	});
	run(integrate, groups(numParticles), [&]() {
		integrate.setUniform1f("stiffness", params.stiffness);
		integrate.setUniform1f("viscosity", params.viscosity);
		integrate.setUniform1f("gravity", params.gravity);
		integrate.setUniform1f("bedFriction", params.bedFriction);
		integrate.setUniform1f("dt", dt);
		integrate.setUniformTexture("heightTex", *terrain, 0);
		integrate.setUniform2f("texelMm", terrainTexelMm.x, terrainTexelMm.y);
		integrate.setUniform1f("depositionSpeed", params.depositionSpeed);
		integrate.setUniform1f("erosionSpeed", params.erosionSpeed);
		integrate.setUniform1f("settlingTime", params.settlingTime);
		integrate.setUniform1f("responseTime", params.responseTime);
		integrate.setUniform1f("diffusion", params.diffusion);
		integrate.setUniform1f("driftTime", params.driftTime);
		integrate.setUniform1f("driftFloorSpeed", params.driftFloorSpeed);
		integrate.setUniform1f("cohesion", params.cohesion);
		integrate.setUniform1f("contactDistance", params.contactDistance);
		setUniform1ui(integrate, "stepIndex", stepIndex);
	});
	stepIndex++;
}

void TidePool::readStats()
{
	if (numParticles == 0) {
		maxSpeed = 0.0f;
		maxDensity = 0.0f;
		maxSlope = 0.0f;
	meanSpeed = 0.0f;
		return;
	}
	glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
	uint32_t* s = stats.map<uint32_t>(GL_READ_ONLY);
	if (s) {
		std::memcpy(&maxSpeed, &s[0], sizeof(float));
		std::memcpy(&maxDensity, &s[1], sizeof(float));
		meanSpeed = numWater > 0 ? (float)s[2] / numWater : 0.0f;
		std::memcpy(&maxSlope, &s[3], sizeof(float));
		suspendedSilt = (int)s[4];
		depositedSilt = (int)s[5];
		stats.unmap();
	}
}

void TidePool::draw(const ofRectangle& targetPx)
{
	if (numParticles == 0) return;
	glMemoryBarrier(GL_VERTEX_ATTRIB_ARRAY_BARRIER_BIT);
	if (simulationDone) glWaitSync(simulationDone, 0, GL_TIMEOUT_IGNORED);

	float const pxPerMm = targetPx.width / domain.width;
	float const spacing = 1.0f / std::sqrt(params.restDensity);  // mm between particles at rest
	ImVec4 const accent = SiltStyle::color(SiltStyle::Token::Accent);

	ofPushStyle();
	ofPushMatrix();
	ofTranslate(targetPx.x, targetPx.y);
	ofScale(pxPerMm, targetPx.height / domain.height);
	ofTranslate(-domain.x, -domain.y);

	glEnable(GL_PROGRAM_POINT_SIZE);
	glEnable(GL_BLEND);
	glBlendEquation(GL_MAX);  // a pixel shows the brightest particle covering it
	glBlendFunc(GL_ONE, GL_ONE);
	pointShader.begin();
	pointShader.setUniform1f("pointSizePx", std::max(2.0f, 2.0f * spacing * pxPerMm));
	pointShader.setUniform1f("restDensity", params.restDensity);
	pointShader.setUniform3f("colour", accent.x, accent.y, accent.z);
	pointShader.setUniform1f("intensity", 0.6f);
	bindPointAttributes();
	glDrawArrays(GL_POINTS, 0, numParticles);
	glBindVertexArray(0);
	pointShader.end();
	glBlendEquation(GL_FUNC_ADD);

	// Silt over the water: small grey points, alpha-blended
	if (numSilt > 0) {
		glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
		siltShader.begin();
		siltShader.setUniform1f("pointSizePx", std::max(2.0f, 1.3f * params.contactDistance * pxPerMm));
		siltShader.setUniform1f("suspendedGrey", 0.75f);
		siltShader.setUniform1f("depositedGrey", 0.5f);
		bindPointAttributes();
		glDrawArrays(GL_POINTS, 0, numParticles);
		glBindVertexArray(0);
		siltShader.end();
	}
	glDisable(GL_PROGRAM_POINT_SIZE);

	ofPopMatrix();
	ofPopStyle();
}

void TidePool::drawGui()
{
	ImGui::TextUnformatted(name().c_str());
	ImGui::Separator();

	if (ImGui::Button(paused ? ICON_FA_PLAY " Play" : ICON_FA_PAUSE " Pause")) paused = !paused;
	ImGui::SameLine();
	if (ImGui::Button(ICON_FA_UNDO " Reset")) reset();
	ImGui::SameLine();
	ImGui::BeginDisabled(!paused);
	if (ImGui::Button(ICON_FA_STEP_FORWARD " Step")) stepOnce();
	ImGui::EndDisabled();

	ImGui::SeparatorText("Water");
	ImGui::Checkbox("Emitter", &params.emitterOn);
	ImGui::SliderFloat("Emitter rate (1/s)", &params.emitterRate, 0.0f, 10000.0f, "%.0f");
	if (ImGui::Button(ICON_FA_CLOUD_RAIN " Rain")) rain();
	ImGui::SameLine();
	ImGui::SetNextItemWidth(ImGui::GetFontSize() * 6);
	ImGui::InputInt("##rainCount", &params.rainCount, 1000, 5000);
	params.rainCount = ofClamp(params.rainCount, 1, MaxParticles);
	ImGui::SameLine();
	if (ImGui::Button(ICON_FA_TINT_SLASH " Drain")) drain();
	ImGui::SliderInt("Water cap", &params.particleCap, 1000, MaxPerElement);

	ImGui::SeparatorText("Physics");
	ImGui::SliderFloat("h (mm)", &params.smoothingLength, 4.0f, 20.0f, "%.1f");
	ImGui::SliderFloat("Rest density (1/mm\xc2\xb2)", &params.restDensity, 0.01f, 0.5f, "%.4f", ImGuiSliderFlags_Logarithmic);
	ImGui::SliderFloat("Stiffness (mm\xc2\xb2/s\xc2\xb2)", &params.stiffness, 1.0e4f, 1.0e7f, "%.3g", ImGuiSliderFlags_Logarithmic);
	ImGui::SliderFloat("Viscosity (mm\xc2\xb2/s)", &params.viscosity, 0.0f, 2000.0f, "%.0f");
	ImGui::SliderFloat("g (mm/s\xc2\xb2)", &params.gravity, 0.0f, 20000.0f, "%.0f");
	ImGui::SliderFloat("Bed friction (1/s)", &params.bedFriction, 0.0f, 20.0f, "%.2f");

	ImGui::SeparatorText("Silt");
	ImGui::SliderFloat("Silt fraction of emitter", &params.siltFraction, 0.0f, 1.0f, "%.2f");
	if (ImGui::Button(ICON_FA_BRAILLE " Scatter silt")) scatterSilt();
	ImGui::SameLine();
	ImGui::SetNextItemWidth(ImGui::GetFontSize() * 6);
	ImGui::InputInt("##scatterCount", &params.scatterCount, 1000, 5000);
	params.scatterCount = ofClamp(params.scatterCount, 1, MaxPerElement);
	ImGui::SliderInt("Silt cap", &params.siltCap, 1000, MaxPerElement);
	// u_e is kept above u_d (hysteresis of the threshold of motion)
	ImGui::SliderFloat("Deposition speed u_d (mm/s)", &params.depositionSpeed, 0.0f, 200.0f, "%.1f");
	ImGui::SliderFloat("Erosion speed u_e (mm/s)", &params.erosionSpeed, 1.0f, 500.0f, "%.1f");
	params.erosionSpeed = std::max(params.erosionSpeed, params.depositionSpeed + 1.0f);
	ImGui::SliderFloat("Settling time (s)", &params.settlingTime, 0.0f, 5.0f, "%.2f");
	ImGui::SliderFloat("Response time tau (s)", &params.responseTime, 0.005f, 1.0f, "%.3f", ImGuiSliderFlags_Logarithmic);
	ImGui::SliderFloat("Diffusion", &params.diffusion, 0.0f, 0.5f, "%.3f");
	ImGui::SliderFloat("Drift correlation time (s)", &params.driftTime, 0.05f, 5.0f, "%.2f", ImGuiSliderFlags_Logarithmic);
	ImGui::SliderFloat("Drift floor speed (mm/s)", &params.driftFloorSpeed, 0.0f, 20.0f, "%.1f");
	ImGui::SliderFloat("Cohesion (mm/s per contact)", &params.cohesion, 0.0f, 50.0f, "%.1f");
	ImGui::Text("Silt: %d suspended, %d deposited", suspendedSilt, depositedSilt);

	ImGui::SeparatorText("Performance");
	ImGui::Text("Particles: water %d / %d, silt %d / %d", numWater, params.particleCap, numSilt, params.siltCap);
	ImGui::Text("Frame interval: %.2f ms (CPU, held at the refresh rate by vsync)", ofGetLastFrameTime() * 1000.0);
	ImGui::Text("GPU simulation: %.2f ms", gpuMs);
	ImGui::Text("Timestep: %.3f ms, %d substeps per frame", lastSubstep * 1000.0, lastSubsteps);
	if (capped) {
		double const realTime = lastSubstep * lastSubsteps / FrameStepSeconds;
		ImGui::TextColored(SiltStyle::statusColor(SiltStyle::Status::Warning),
		                   "Substep cap reached: %.0f %% of real time", realTime * 100.0);
	}
	ImGui::Text("Speed: mean %.1f mm/s, max %.0f mm/s", meanSpeed, maxSpeed);
	ImGui::Text("Max density: %.2f rho0", maxDensity / params.restDensity);
	ImGui::Text("Simulated time: %.2f s", simTime);
}
