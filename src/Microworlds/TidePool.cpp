/***********************************************************************
TidePool.cpp - see TidePool.h

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#include "TidePool.h"
#include "Gui/SiltStyle.h"
#include "Gui/IconsFontAwesome5.h"
#include "Gui/SiltMatrixEditor.h"
#include "imgui.h"

#include <algorithm>
#include <chrono>
#include <cstring>
#include <fstream>
#include <numeric>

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
	binRank.allocate(MaxParticles * 2 * sizeof(uint32_t), nullptr, GL_DYNAMIC_DRAW);
	sortedIndex.allocate(MaxParticles * sizeof(uint32_t), nullptr, GL_DYNAMIC_DRAW);
	orderedIndex.allocate(MaxParticles * sizeof(uint32_t), nullptr, GL_DYNAMIC_DRAW);
	uint32_t zero[7] = {0, 0, 0, 0, 0, 0, 0};
	stats.allocate(sizeof(zero), zero, GL_DYNAMIC_READ);
	speciesBuffer.allocate(MaxSpecies * sizeof(Species), nullptr, GL_DYNAMIC_DRAW);
	life.allocate((LifeHeader + MaxSpecies) * sizeof(uint32_t), nullptr, GL_DYNAMIC_READ);
	statsReadback.allocate(sizeof(zero), zero, GL_STREAM_READ);
	lifeReadback.allocate((LifeHeader + MaxSpecies) * sizeof(uint32_t), nullptr, GL_STREAM_READ);
	grainClaim.allocate(MaxParticles * sizeof(uint32_t), nullptr, GL_DYNAMIC_DRAW);
	contactVel.allocate(MaxParticles * 2 * sizeof(float), nullptr, GL_DYNAMIC_DRAW);
	speciesSlots.allocate((SlotsHeader + MaxSpecies) * sizeof(uint32_t), nullptr, GL_DYNAMIC_DRAW);
	speciesReadback.allocate(MaxSpecies * sizeof(Species), nullptr, GL_STREAM_READ);
	slotsReadback.allocate(SlotsHeader * sizeof(uint32_t), nullptr, GL_STREAM_READ);
	allocateGrid();
	loadShaders();

	glGenQueries(4, timerQueries);
	look.setup(domain);
	if (!mainWindow) mainWindow = ofGetCurrentWindow().get();
	reset();
}

TidePool::~TidePool()
{
	// Vertex array objects belong to their windows' contexts, which are gone by
	// now; only the shared objects are released here.
	dropReadback();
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
	glVertexAttribPointer(1, 2, GL_FLOAT, GL_FALSE, sizeof(Particle), (const void*)offsetof(Particle, vel));
	glVertexAttribPointer(4, 1, GL_FLOAT, GL_FALSE, sizeof(Particle), (const void*)offsetof(Particle, density));
	glVertexAttribIPointer(5, 1, GL_UNSIGNED_INT, sizeof(Particle), (const void*)offsetof(Particle, flags));
	glVertexAttribIPointer(6, 1, GL_UNSIGNED_INT, sizeof(Particle), (const void*)offsetof(Particle, id));
	glVertexAttribIPointer(7, 1, GL_UNSIGNED_INT, sizeof(Particle), (const void*)offsetof(Particle, species));
	glVertexAttribPointer(8, 1, GL_FLOAT, GL_FALSE, sizeof(Particle), (const void*)offsetof(Particle, energy));
	glVertexAttribPointer(9, 1, GL_FLOAT, GL_FALSE, sizeof(Particle), (const void*)offsetof(Particle, age));
	glVertexAttribPointer(10, 1, GL_FLOAT, GL_FALSE, sizeof(Particle), (const void*)offsetof(Particle, heading));
	glVertexAttribPointer(11, 1, GL_FLOAT, GL_FALSE, sizeof(Particle), (const void*)offsetof(Particle, stillTime));
	glVertexAttribPointer(12, 2, GL_FLOAT, GL_FALSE, sizeof(Particle), (const void*)offsetof(Particle, drift));
	glVertexAttribPointer(13, 1, GL_FLOAT, GL_FALSE, sizeof(Particle), (const void*)offsetof(Particle, hueDrift));
	for (GLuint location : {0u, 1u, 4u, 5u, 6u, 7u, 8u, 9u, 10u, 11u, 12u, 13u}) glEnableVertexAttribArray(location);
	glBindBuffer(GL_ARRAY_BUFFER, 0);
}

void TidePool::allocateGrid()
{
	float const h = params.smoothingLength;
	gridSize = glm::ivec2((int)std::ceil(domain.width / h), (int)std::ceil(domain.height / h));
	numCells = gridSize.x * gridSize.y;
	numBins = numCells * 3;  // one bin per (grid cell, element)
	binCount.allocate(numBins * sizeof(uint32_t), nullptr, GL_DYNAMIC_DRAW);
	binStart.allocate((numBins + 1) * sizeof(uint32_t), nullptr, GL_DYNAMIC_DRAW);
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
	loadCompute(rankBins, "rank_bins.comp");
	loadCompute(gather, "gather.comp");
	loadCompute(density, "density.comp");
	loadCompute(integrate, "integrate.comp");
	loadCompute(divide, "divide.comp");
	loadCompute(census, "census.comp");
	loadCompute(contact, "contact.comp");
	loadCompute(retire, "retire.comp");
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
	dropReadback();
	numParticles = 0;
	numWater = 0;
	numSilt = 0;
	numLiving = 0;
	suspendedSilt = 0;
	depositedSilt = 0;
	nextId = 0;
	stepIndex = 0;
	rng.seed(params.seed);
	birthRate = deathRate = 0.0;
	birthsLastFrame = deathsLastFrame = 0;
	bondedCells = bondCount = 0;
	foundSpecies();
	{
		int const n = std::min(params.founderSilt, std::min(params.siltCap, MaxSilt));
		if (n > 0) append(stratified(n, ElementSilt | StateDeposited));
	}
	scatterCells(params.founderCells);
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
	// Remove the water and keep silt and cells: read the particles back and write
	// the rest back in their current order. A rare user action, so a read-back is
	// simpler than a GPU compaction pass.
	std::vector<Particle> kept;
	if (numSilt + numLiving > 0) {
		glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
		kept.reserve(numSilt + numLiving);
		const Particle* p = particlesA.map<Particle>(GL_READ_ONLY);
		if (p) {
			for (int k = 0; k < numParticles; k++) {
				if ((p[k].flags & 0xffu) != ElementWater) kept.push_back(p[k]);
			}
			particlesA.unmap();
		}
	}
	dropReadback();
	numParticles = 0;
	numWater = 0;
	numSilt = 0;
	numLiving = 0;
	std::fill(population.begin(), population.end(), 0);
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
	if (numParticles + (int)added.size() > MaxParticles) {
		ofLogWarning("TidePool") << "storage full: " << added.size() << " particles not added";
		return;
	}
	dropReadback();
	glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
	particlesA.updateData(numParticles * sizeof(Particle), added.size() * sizeof(Particle), added.data());
	numParticles += (int)added.size();
	for (const auto& p : added) {
		uint32_t const element = p.flags & 0xffu;
		if (element == ElementSilt) numSilt++;
		else if (element == ElementCell) {
			numLiving++;
			if (p.species < population.size()) population[p.species]++;
		}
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
	nWater = std::min(nWater, std::max(std::min(params.particleCap, MaxWater) - numWater, 0));
	nSilt = std::min(nSilt, std::max(std::min(params.siltCap, MaxSilt) - numSilt, 0));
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
	int const n = std::min(params.scatterCount, std::min(params.siltCap, MaxSilt) - numSilt);
	if (n <= 0) return;
	append(stratified(n, ElementSilt | StateDeposited));
}

void TidePool::rain()
{
	int const n = std::min(params.rainCount, std::min(params.particleCap, MaxWater) - numWater);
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
	if (!frozen && (!paused || stepRequested)) simulateFrame();
	fenceWrites();  // the projector's context waits for the simulation's writes
}

TidePoolLook::Frame TidePool::lookFrame()
{
	TidePoolLook::Frame f;
	f.domain = &domain;
	f.numParticles = numParticles;
	f.smoothingLength = params.smoothingLength;
	f.restDensity = params.restDensity;
	f.grainMm = params.contactDistance;
	f.speciesBuffer = speciesBuffer.getId();
	f.simTime = (float)simTime;
	f.bindParticles = [this]() { bindPointAttributes(); };
	return f;
}

void TidePool::simulateFrame()
{
	collectReadback();  // the previous frame's statistics, for the CFL limit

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
	bool const simulated = numParticles > 0 && terrain;
	if (simulated) {
		// Births, deaths and the census start from zero each frame
		glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
		std::vector<uint32_t> zeros(LifeHeader + MaxSpecies, 0u);
		life.updateData(0, zeros.size() * sizeof(uint32_t), zeros.data());
		beginPassTiming();
		for (int s = 0; s < substeps; s++) simulateSubstep((float)dt);
		census.begin();
		setCommonUniforms(census);
		census.dispatchCompute(groups(numParticles), 1, 1);
		census.end();
		barrier();
		// Retire extinct species and list the free slots for the next frame
		// (step 3c): freeCount and taken start from zero; founded and retired
		// count on from the reset.
		uint32_t const clearSlots[2] = {0u, 0u};
		glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
		speciesSlots.updateData(0, sizeof(clearSlots), clearSlots);
		retire.begin();
		setUniform1ui(retire, "speciesCapacity", (uint32_t)MaxSpecies);
		retire.dispatchCompute((MaxSpecies + 63) / 64, 1, 1);
		retire.end();
		barrier();
		markPass(6);
		endPassTiming();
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
	queueReadback(simulated);
}

void TidePool::queueReadback(bool withLife)
{
	dropReadback();
	if (numParticles == 0) return;
	glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
	stats.copyTo(statsReadback);
	if (withLife) {
		life.copyTo(lifeReadback);
		speciesBuffer.copyTo(speciesReadback);
		speciesSlots.copyTo(slotsReadback, 0, 0, SlotsHeader * sizeof(uint32_t));
	}
	readbackHasLife = withLife;
	readbackSpeciesSerial = speciesUploadSerial;
	readbackReady = glFenceSync(GL_SYNC_GPU_COMMANDS_COMPLETE, 0);
}

void TidePool::collectReadback()
{
	// The previous frame's copies: by now both windows have drawn and swapped,
	// so the fence has normally signalled and this does not wait.
	if (!readbackReady) {
		readbackMs = 0.0;
		return;
	}
	auto const waitStart = std::chrono::steady_clock::now();
	glClientWaitSync(readbackReady, GL_SYNC_FLUSH_COMMANDS_BIT, 1000000000ull);
	readbackMs = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - waitStart).count();
	readStats();
	if (readbackHasLife) {
		readLife();
		readSpecies();
	}
	dropReadback();
}

void TidePool::dropReadback()
{
	// Particles added or removed on the CPU make a pending readback stale.
	if (readbackReady) glDeleteSync(readbackReady);
	readbackReady = nullptr;
}

void TidePool::setCommonUniforms(const ofShader& s) const
{
	setUniform1ui(s, "numParticles", (uint32_t)numParticles);
	s.setUniform4f("domainMm", domain.x, domain.y, domain.width, domain.height);
	s.setUniform2i("gridSize", gridSize.x, gridSize.y);
	s.setUniform1f("smoothingLength", params.smoothingLength);
}

void TidePool::buildGrid()
{
	// Uniform grid, cell size h, as a counting sort over (grid cell, element)
	// bins: count, prefix sum, scatter, reproducible order within bins, gather.
	// Expects the simulation's buffers bound (simulateSubstep).
	auto run = [&](ofShader& s, GLuint numGroups, bool bins) {
		s.begin();
		setCommonUniforms(s);
		if (bins) setUniform1ui(s, "numBins", (uint32_t)numBins);
		s.dispatchCompute(numGroups, 1, 1);
		s.end();
		barrier();
	};
	run(clearCells, groups(numBins), true);
	run(count, groups(numParticles), false);
	run(scan, 1, true);
	run(scatter, groups(numParticles), false);
	run(rankBins, groups(numParticles), false);
	run(gather, groups(numParticles), false);
}

void TidePool::simulateSubstep(float dt)
{
	particlesA.bindBase(GL_SHADER_STORAGE_BUFFER, 0);
	particlesB.bindBase(GL_SHADER_STORAGE_BUFFER, 1);
	binCount.bindBase(GL_SHADER_STORAGE_BUFFER, 2);
	binStart.bindBase(GL_SHADER_STORAGE_BUFFER, 3);
	binRank.bindBase(GL_SHADER_STORAGE_BUFFER, 4);
	sortedIndex.bindBase(GL_SHADER_STORAGE_BUFFER, 5);
	stats.bindBase(GL_SHADER_STORAGE_BUFFER, 6);
	orderedIndex.bindBase(GL_SHADER_STORAGE_BUFFER, 7);
	speciesBuffer.bindBase(GL_SHADER_STORAGE_BUFFER, 8);
	life.bindBase(GL_SHADER_STORAGE_BUFFER, 9);
	grainClaim.bindBase(GL_SHADER_STORAGE_BUFFER, 10);
	contactVel.bindBase(GL_SHADER_STORAGE_BUFFER, 11);
	speciesSlots.bindBase(GL_SHADER_STORAGE_BUFFER, 12);

	auto run = [&](ofShader& s, GLuint numGroups, const std::function<void()>& uniforms) {
		s.begin();
		setCommonUniforms(s);
		if (uniforms) uniforms();
		s.dispatchCompute(numGroups, 1, 1);
		s.end();
		barrier();
	};
	buildGrid();
	markPass(0);

	// SPH
	run(density, groups(numParticles), [&]() {
		density.setUniform1f("restDensity", params.restDensity);
		density.setUniform1f("stiffness", params.stiffness);
	});
	markPass(1);
	// Integration, one dispatch per element present (each is timed on its own)
	auto integrateElement = [&](uint32_t element) {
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
			integrate.setUniform1f("cellResponseTime", params.cellResponseTime);
			integrate.setUniform1f("contactTime", params.contactTime);
			integrate.setUniform1f("socialCount", params.socialCount);
			integrate.setUniform1f("bondAdhesion", params.bondAdhesion);
			integrate.setUniform1f("bondStiffness", params.bondStiffness);
			integrate.setUniform1f("bondDamping", params.bondDamping);
			integrate.setUniform1f("bondBreak", params.bondBreak);
			integrate.setUniform1f("bondShare", params.bondShare);
			setUniform1ui(integrate, "bondMax", (uint32_t)params.bondMax);
			integrate.setUniform1f("kinCost", params.kinCost);
			integrate.setUniform1f("detritusLife", params.detritusLife);
			integrate.setUniform1f("affinityAccel", params.affinityAccel);
			integrate.setUniform1f("bandWidth", params.bandWidth);
			integrate.setUniform1f("lightFlux", params.lightFlux);
			integrate.setUniform1f("dryUpkeep", params.dryUpkeep);
			setUniform1ui(integrate, "elementPass", element);
		});
	};
	if (numWater > 0) integrateElement(ElementWater);
	markPass(2);
	if (numSilt > 0) integrateElement(ElementSilt);
	markPass(3);
	if (numLiving > 0) {
		run(contact, groups(numParticles), [&]() {
			contact.setUniform1f("dt", dt);
			contact.setUniform1f("overlapRelaxTime", params.overlapRelaxTime);
			contact.setUniform1f("crowdViscosity", params.crowdViscosity);
		});
		integrateElement(ElementCell);
	}
	markPass(4);
	if (numLiving > 0) {
		run(divide, groups(numParticles), [&]() {
			setUniform1ui(divide, "stepIndex", stepIndex);
			divide.setUniform1f("reachRadii", params.divisionReach);
			divide.setUniform1f("bondAdhesion", params.bondAdhesion);
			divide.setUniform1f("mutationSize", params.mutationSize);
			divide.setUniform1f("dt", dt);
			divide.setUniform1f("wasteDrop", params.wasteDrop);
			divide.setUniform1f("colourDrift", params.colourDrift);
			{
				// Each division: d' = (1 - k) d + step N(0, 1), clamped to the
				// limit. The stationary spread is step / sqrt(2 k), so
				// k = (step / spread)^2 / 2.
				float const step = glm::radians(params.hueStepDeg);
				float const spread = glm::radians(std::max(params.hueSpreadDeg, params.hueStepDeg));
				divide.setUniform3f("hueDrift", step, 0.5f * (step / spread) * (step / spread), glm::radians(params.hueLimitDeg));
			}
		});
	}
	markPass(5);
	stepIndex++;
}

void TidePool::beginPassTiming()
{
	PassTimes& t = passTimes;
	int const slot = t.frame % PassTimes::Frames;
	if (!t.queries[slot][0]) glGenQueries(PassTimes::MaxMarks, t.queries[slot]);
	// Results of this slot's previous frame (Frames frames ago)
	if (t.frame >= PassTimes::Frames && t.used[slot] > 1) {
		GLint available = 0;
		glGetQueryObjectiv(t.queries[slot][t.used[slot] - 1], GL_QUERY_RESULT_AVAILABLE, &available);
		if (available) {
			double sum[NumPasses] = {};
			GLuint64 previous = 0;
			glGetQueryObjectui64v(t.queries[slot][0], GL_QUERY_RESULT, &previous);
			for (int m = 1; m < t.used[slot]; m++) {
				GLuint64 stamp = 0;
				glGetQueryObjectui64v(t.queries[slot][m], GL_QUERY_RESULT, &stamp);
				sum[t.names[slot][m]] += (stamp - previous) * 1e-6;
				previous = stamp;
			}
			std::copy(sum, sum + NumPasses, passMs);
		}
	}
	t.names[slot].assign(1, -1);
	t.used[slot] = 1;
	glQueryCounter(t.queries[slot][0], GL_TIMESTAMP);
}

void TidePool::markPass(int pass)
{
	PassTimes& t = passTimes;
	int const slot = t.frame % PassTimes::Frames;
	if (t.used[slot] == 0 || t.used[slot] >= PassTimes::MaxMarks) return;
	t.names[slot].push_back(pass);
	glQueryCounter(t.queries[slot][t.used[slot]++], GL_TIMESTAMP);
}

void TidePool::endPassTiming()
{
	passTimes.frame++;
}

void TidePool::readLife()
{
	const uint32_t* l = lifeReadback.map<uint32_t>(GL_READ_ONLY);
	if (!l) return;
	birthsLastFrame = (int)l[0];
	deathsLastFrame = (int)l[1];
	bondedCells = (int)l[2];
	bondCount = (int)l[3] / 2;  // each bond is counted at both ends
	organicGrains = (int)l[4];
	population.assign(MaxSpecies, 0);
	int living = 0;
	livingSpecies = 0;
	for (int s = 0; s < MaxSpecies; s++) {
		population[s] = (int)l[LifeHeader + s];
		living += population[s];
		if (population[s] > 0) livingSpecies++;
	}
	lifeReadback.unmap();
	// Divisions turn grains into cells and deaths turn cells into grains
	numLiving = living;
	numSilt = numParticles - numWater - numLiving;
	double const frameSeconds = lastSubstep * lastSubsteps;
	if (frameSeconds > 0.0) {
		double const k = std::min(1.0, frameSeconds / 2.0);  // about 2 s of smoothing
		birthRate += k * (birthsLastFrame / frameSeconds - birthRate);
		deathRate += k * (deathsLastFrame / frameSeconds - deathRate);
	}
}

void TidePool::readSpecies()
{
	// The GPU founds species (division) and retires them (retire pass), so the
	// CPU's table mirrors the GPU's. A copy queued before the CPU's last
	// upload is older than the CPU's table and is skipped.
	const uint32_t* h = slotsReadback.map<uint32_t>(GL_READ_ONLY);
	if (h) {
		speciesFounded = (int)h[2];
		speciesRetired = (int)h[3];
		slotsReadback.unmap();
	}
	if (readbackSpeciesSerial != speciesUploadSerial) return;
	const Species* t = speciesReadback.map<Species>(GL_READ_ONLY);
	if (!t) return;
	std::copy(t, t + MaxSpecies, species.begin());
	speciesReadback.unmap();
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
	uint32_t* s = statsReadback.map<uint32_t>(GL_READ_ONLY);
	if (s) {
		std::memcpy(&maxSpeed, &s[0], sizeof(float));
		std::memcpy(&maxDensity, &s[1], sizeof(float));
		meanSpeed = numWater > 0 ? (float)s[2] / numWater : 0.0f;
		std::memcpy(&maxSlope, &s[3], sizeof(float));
		suspendedSilt = (int)s[4];
		depositedSilt = (int)s[5];
		maxCellCount = (int)s[6];
		statsReadback.unmap();
	}
}

void TidePool::draw(const ofRectangle& targetPx)
{
	// The simulation writes in the main context; another window's context
	// waits for those writes before reading.
	glMemoryBarrier(GL_VERTEX_ATTRIB_ARRAY_BARRIER_BIT | GL_TEXTURE_FETCH_BARRIER_BIT);
	if (simulationDone) glWaitSync(simulationDone, 0, GL_TIMEOUT_IGNORED);
	look.draw(targetPx, lookFrame(), ofGetCurrentWindow().get() == mainWindow);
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
	ImGui::SliderInt("Water cap", &params.particleCap, 1000, MaxWater);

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
	params.scatterCount = ofClamp(params.scatterCount, 1, MaxSilt);
	ImGui::SliderInt("Silt cap", &params.siltCap, 1000, MaxSilt);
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

	ImGui::SeparatorText("Cells");
	if (ImGui::Button(ICON_FA_BRAILLE " Scatter cells")) scatterCells(params.founderCells);
	ImGui::SameLine();
	ImGui::SetNextItemWidth(ImGui::GetFontSize() * 6);
	ImGui::InputInt("##cellCount", &params.founderCells, 1000, 10000);
	params.founderCells = ofClamp(params.founderCells, 1, MaxCells);
	ImGui::SliderFloat("Affinity A (mm/s\xc2\xb2)", &params.affinityAccel, 0.0f, 500.0f, "%.0f");
	ImGui::SliderFloat("Affinity band w (mm)", &params.bandWidth, 0.5f, 6.0f, "%.1f");
	ImGui::SliderFloat("Contact time tau_c (s)", &params.contactTime, 0.01f, 0.5f, "%.3f", ImGuiSliderFlags_Logarithmic);
	ImGui::SliderFloat("Overlap relaxation T_o (s)", &params.overlapRelaxTime, 0.01f, 0.5f, "%.3f", ImGuiSliderFlags_Logarithmic);
	ImGui::SliderFloat("Crowd viscosity (1/s)", &params.crowdViscosity, 0.0f, 30.0f, "%.1f");
	ImGui::SliderFloat("Averaging count N_s", &params.socialCount, 1.0f, 40.0f, "%.0f");
	ImGui::SliderFloat("Bonding adhesion", &params.bondAdhesion, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Bond stiffness (1/s^2)", &params.bondStiffness, 0.0f, 2000.0f, "%.0f");
	ImGui::SliderFloat("Bond damping (1/s)", &params.bondDamping, 0.0f, 50.0f, "%.1f");
	ImGui::SliderFloat("Bond break (x rest)", &params.bondBreak, 1.05f, 3.0f, "%.2f");
	ImGui::SliderFloat("Bond energy share (1/s)", &params.bondShare, 0.0f, 5.0f, "%.2f");
	ImGui::SliderInt("Bonds per cell (max)", &params.bondMax, 1, 8);
	ImGui::SliderFloat("Kin crowding cost (per neighbour)", &params.kinCost, 0.0f, 0.3f, "%.3f");
	ImGui::SliderFloat("Cell response time tau (s)", &params.cellResponseTime, 0.01f, 2.0f, "%.3f", ImGuiSliderFlags_Logarithmic);
	ImGui::SliderFloat("Light \xce\xa6 (E/mm\xc2\xb2/s)", &params.lightFlux, 0.0f, 4.0f, "%.2f");
	ImGui::SliderFloat("Upkeep on dry sand (share)", &params.dryUpkeep, 0.0f, 1.0f, "%.2f");
	ImGui::SliderFloat("Division reach (radii)", &params.divisionReach, 1.0f, 8.0f, "%.1f");
	ImGui::Text("Cells: %d of %d species; births %.0f/s, deaths %.0f/s", numLiving, livingSpecies, birthRate, deathRate);
	ImGui::Text("Species founded by mutation: %d; extinct: %d", speciesFounded, speciesRetired);
	ImGui::Text("Detritus grains: %d", organicGrains);
	ImGui::SliderFloat("Detritus decay time (s)", &params.detritusLife, 1.0f, 300.0f, "%.0f", ImGuiSliderFlags_Logarithmic);
	ImGui::SliderFloat("Waste dropped at (E)", &params.wasteDrop, 0.1f, 20.0f, "%.1f");
	ImGui::SliderFloat("Founding share of eaters", &params.consumerShare, 0.0f, 0.5f, "%.3f");
	ImGui::SameLine(); ImGui::TextDisabled("(at reset)");
	ImGui::SliderFloat("Mutation size", &params.mutationSize, 0.0f, 4.0f, "%.2f");
	ImGui::SliderFloat("Colour drift (Oklab per unit)", &params.colourDrift, 0.0f, 0.02f, "%.4f");
	ImGui::SliderFloat("Hue step per division (deg)", &params.hueStepDeg, 0.0f, 10.0f, "%.1f");
	ImGui::SliderFloat("Lineage hue spread (deg)", &params.hueSpreadDeg, 1.0f, 60.0f, "%.0f");
	ImGui::SliderFloat("Lineage hue limit (deg)", &params.hueLimitDeg, 0.0f, 90.0f, "%.0f");
	ImGui::SliderFloat("Founders' mutation probability", &params.founderMutation, 0.0f, 0.05f, "%.4f");
	ImGui::SameLine(); ImGui::TextDisabled("(at reset)");
	ImGui::Text("Bonds: %d, joining %d cells", bondCount, bondedCells);

	look.drawGui(mainWindow, projectorWindow);

	ImGui::SeparatorText("Performance");
	ImGui::Text("Particles: water %d / %d, silt %d / %d, cells %d", numWater, params.particleCap, numSilt, params.siltCap, numLiving);
	ImGui::Text("Frame interval: %.2f ms (CPU, held at the refresh rate by vsync)", ofGetLastFrameTime() * 1000.0);
	ImGui::Text("GPU simulation: %.2f ms", gpuMs);
	{
		std::string line;
		char buf[48];
		for (int k = 0; k < NumPasses; k++) {
			snprintf(buf, sizeof(buf), "%s%s %.2f", k ? ", " : "", PassNames[k], passMs[k]);
			line += buf;
		}
		ImGui::TextWrapped("  passes (ms): %s", line.c_str());
		ImGui::Text("CPU wait on readback: %.2f ms; fullest grid bin: %d particles", readbackMs, maxCellCount);
	}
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

// ---------------------------------------------------------------- cells

float TidePool::gaussian01()
{
	// Box-Muller from the seeded generator (platform-independent)
	float const r1 = std::max(uniform01(), 1e-7f);
	float const r2 = uniform01();
	return std::sqrt(-2.0f * std::log(r1)) * std::cos(2.0f * (float)PI * r2);
}

glm::vec3 TidePool::oklabToLinearSrgb(float L, float C, float hue)
{
	// Bjoern Ottosson's published Oklab -> linear sRGB matrices
	float const a = C * std::cos(hue), b = C * std::sin(hue);
	float const l_ = L + 0.3963377774f * a + 0.2158037573f * b;
	float const m_ = L - 0.1055613458f * a - 0.0638541728f * b;
	float const s_ = L - 0.0894841775f * a - 1.2914855480f * b;
	float const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
	glm::vec3 const rgb(4.0767416621f * l - 3.3077115913f * m + 0.2309699292f * s,
	                    -1.2684380046f * l + 2.6097574011f * m - 0.3413193965f * s,
	                    -0.0041960863f * l - 0.7034186147f * m + 1.7076147010f * s);
	return glm::clamp(rgb, glm::vec3(0.0f), glm::vec3(1.0f));
}

void TidePool::foundSpecies()
{
	// The catalogue's eight founders (docs/ORGANISMS.md, section 4): five
	// producers here and three eaters below. One particle is one organism.
	// Colours: the catalogue's Oklab lightness and chroma, with the hue of the
	// founder's palette colour (SiltStyle tokens: membrane green #7bc491 at
	// 152.9 deg, violet #9b7fd1 at 298.7, rose #d16f8e at 1.0, teal #4fb3a9
	// at 186.4, the glass burr at teal + 25 = 211.4; cream #eadfc4 at 88.5,
	// orange #e08a4f at 53.5).
	// Sizes on the sand (the catalogue's ranges): the radius is the
	// equivalent radius R of the organism's area, its outline having semi-axes
	// R sqrt(e) and R / sqrt(e) for its elongation e, so an elongated organism's
	// length is 2 R sqrt(e). Each organism is drawn within its range by a
	// per-organism size spread (form[1].w, a share of R either way).
	//   colonial sphere   radius 1.3 to 1.9 mm        R 1.6,  spread 0.19
	//   twin jelly cell   radius 1.0 to 1.25 mm, two cells side by side,
	//                     e 1.8                       R 1.12, spread 0.11
	//   lens              2.4 to 3.4 mm long, e 4.5   R 0.68, spread 0.17
	//   spoked star       radius 1.3 to 1.9 mm        R 1.6,  spread 0.19
	//   glass burr        radius 1.0 to 1.4 mm        R 1.2,  spread 0.17
	//   ciliated sphere   radius 1.1 to 1.5 mm        R 1.3,  spread 0.15
	//   filament          10 to 18 mm long, 1.1 mm wide, e 12.7
	//                                                 R 1.96, spread 0.29
	//   copepod           7 to 10 mm long, e 3        R 2.45, spread 0.18
	//
	// Self-recognition. Each founder's surface vector s is a random unit
	// vector; its receptor is k s plus a deviation of its own (components
	// N(0, 0.15^2)), with k = 0.8. A species' affinity for itself is then about
	// 0.8, while its affinity for another species, k s_a.s_b plus the deviation,
	// is about 0 with a spread of about 0.3 (random unit vectors in 8
	// dimensions have products of spread 1/sqrt(8)): some pairs attract weakly,
	// others repel. Cells therefore gather with their own species, and mixing
	// happens mainly where patches meet. (The previous founders shared one
	// ancestral vector, which made all affinities nearly equal and every patch
	// an even mix of all six species.)
	//
	// Metabolism (step 3b), in energy units E. The founders are evenly matched,
	// so that no species wins by its metabolism alone: photosynthesis efficiency
	// p = 0.5 (the share of the absorbed light kept), upkeep u = 0.5 p Phi0 pi R^2
	// with the reference flux Phi0 = 1 E/(mm^2 s), and a division energy of
	// 5 E (R / 1 mm)^2, so every founder needs the same time to divide (about
	// 6.4 s when isolated). At Phi0 an isolated cell nets half its gross gain,
	// and a crowd stops growing where (1 - e^(-L))/L = 0.5, at a cover L of
	// about 1.6. Cells in contact cover about 0.9, so a patch of touching cells
	// sustains itself and the population is limited by silt. (An upkeep of
	// 0.8 p Phi0 pi R^2, the first version, set that limit at a cover of 0.45:
	// touching cells starved and patches thinned to a sparse stand.) Lifespans
	// differ a little (60 to 80 s).
	// Adhesion (traits.x) decides bonding (step 3d), after how each organism
	// gathers in the catalogue: the twin jelly cell bonds tightly at the
	// touching distance (hexagonal sheets), the spoked star tightly (clumps
	// of clumps), the glass burr loosely (rest 1.3 d, clumps), and the
	// colonial sphere (dense scatter) and the lens (streams) stay unbonded.
	using OrganismForm::Organism;
	struct Founder { Organism organism; float L, C, hueDeg, radiusMm, lifespanS, adhesion, elongation, sizeSpread; };
	const Founder founders[] = {
		{Organism::ColonialSphere, 0.82f, 0.17f, 152.9f, 1.6f, 65.0f, 0.0f, 1.0f, 0.19f},
		{Organism::TwinJellyCell, 0.76f, 0.13f, 298.7f, 1.12f, 70.0f, 0.85f, 1.8f, 0.11f},
		{Organism::Lens, 0.68f, 0.16f, 1.0f, 0.68f, 75.0f, 0.0f, 4.5f, 0.17f},
		{Organism::SpokedStar, 0.78f, 0.13f, 186.4f, 1.6f, 80.0f, 0.75f, 1.0f, 0.19f},
		{Organism::GlassBurr, 0.72f, 0.13f, 211.4f, 1.2f, 60.0f, 0.45f, 1.0f, 0.17f},
	};
	float const Photosynthesis = 0.5f;
	float const SelfRecognition = 0.8f;  // k
	species.assign(MaxSpecies, Species{});
	founderShare.fill(0.0f);
	numFounders = 0;
	for (const Founder& f : founders) {
		Species s{};
		s.look = glm::vec4(f.L, f.C, glm::radians(f.hueDeg), f.radiusMm);
		for (int k = 0; k < 2; k++) {
			for (int c = 0; c < 4; c++) s.surface[k][c] = gaussian01();
		}
		float const unit = 1.0f / std::sqrt(glm::dot(s.surface[0], s.surface[0]) + glm::dot(s.surface[1], s.surface[1]));
		for (int k = 0; k < 2; k++) {
			s.surface[k] *= unit;
			for (int c = 0; c < 4; c++) s.receptor[k][c] = SelfRecognition * s.surface[k][c] + 0.15f * gaussian01();
		}
		// Slow wandering (0.4 mm/s, persistence 3 s): producers drift little,
		// so a patch keeps its place and its own species
		s.motion = glm::vec4(0.4f, 3.0f, 0.0f, 0.0f);
		float const area = (float)PI * f.radiusMm * f.radiusMm;
		s.metabolism = glm::vec4(Photosynthesis, 0.5f * Photosynthesis * area,
		                         5.0f * f.radiusMm * f.radiusMm, f.lifespanS);
		s.traits = glm::vec4(f.adhesion, params.founderMutation, 0.0f, 1.0f);
		s.diet = glm::vec4(0.0f, 0.6f, 0.25f, 0.0f);  // no bite, no scavenging
		// Form: the organism and its catalogue joint; the form genes keep
		// their defaults until the organisms are drawn (catalogue step 3)
		s.formPlan.x = OrganismForm::pack(OrganismForm::cataloguePlan(f.organism));
		s.form[0].x = f.elongation;
		s.form[1].w = f.sizeSpread;
		founderShare[numFounders] = 1.0f;
		species[numFounders++] = s;
	}

	// Concept 4: three founders that take no light and live by eating. Their
	// diets are genes like any other (jaw vector, bite rate, assimilation,
	// waste share, scavenging rate); what they do follows from them.
	// They are the catalogue's three eaters: the ciliated sphere (grazer,
	// formerly teal), the copepod (predator, formerly orange) and the filament
	// (scavenger, formerly green-cyan), with the catalogue's colours. The
	// copepod is the animal; until the food web (catalogue step 5) gives it
	// its own body and behaviour, it is founded like the others.
	//  - grazer: jaw along the mean of the light users' surfaces (edibility
	//    0 to 1 against each), bite 25 E/s, receptor drawn to the same surfaces
	//    and away from the predator's surface;
	//  - predator: jaw along the grazer's surface (and half along the scavenger's), a
	//    weak component (0.25) along the light users' mean, bite 40 E/s,
	//    receptor drawn to the grazer's surface;
	//  - scavenger: no jaw, scavenging rate 20 E/s (takes energy from
	//    detritus grains it touches), receptor drawn to the light users'
	//    surfaces, so it stays among the mats where cells die.
	// (First test: with the predator's jaw on the grazer alone and the scavenger drawn to
	// nothing, both died out within 60 s: the predator met its sparse prey too
	// rarely at 3 mm/s, and the scavenger wandered on dry sand while detritus
	// accumulated inside the mats.)
	// All three: photosynthesis 0, a quarter of the light users' upkeep per
	// area (a slower metabolism: at the light users' rate a cell without light
	// starved in about 6 s from its division energy, too short to find food;
	// in the first test the scavenger died out within 5 s), the same division
	// energy per area, assimilation 0.6 to 0.7, waste share 0.2 to 0.25. They are founded at a share of the light users' numbers
	// (params.consumerShare each).
	{
		auto unit8 = [](glm::vec4 v[2]) {
			float const n = std::sqrt(glm::dot(v[0], v[0]) + glm::dot(v[1], v[1]));
			if (n > 1e-8f) { v[0] /= n; v[1] /= n; }
		};
		glm::vec4 light[2] = {glm::vec4(0.0f), glm::vec4(0.0f)};
		for (int k = 0; k < numFounders; k++) { light[0] += species[k].surface[0]; light[1] += species[k].surface[1]; }
		unit8(light);
		struct Eater { Organism organism; float L, C, hueDeg, radiusMm, lifespanS, speed, persistence, bite, assimilation, waste, scavenge; uint32_t vacuoles; float elongation, sizeSpread; };
		const Eater eaters[] = {
			{Organism::CiliatedSphere, 0.70f, 0.15f, 1.0f, 1.3f, 90.0f, 2.0f, 1.0f, 25.0f, 0.6f, 0.25f, 0.0f, 2u, 1.0f, 0.15f},  // grazer
			{Organism::Copepod, 0.70f, 0.15f, 53.5f, 2.45f, 120.0f, 3.0f, 1.5f, 40.0f, 0.7f, 0.2f, 0.0f, 0u, 3.0f, 0.18f},  // predator
			{Organism::Filament, 0.86f, 0.07f, 88.5f, 1.96f, 90.0f, 1.0f, 2.0f, 0.0f, 0.7f, 0.2f, 20.0f, 0u, 12.7f, 0.29f},  // scavenger
		};
		int const first = numFounders;
		for (const Eater& f : eaters) {
			Species s{};
			s.look = glm::vec4(f.L, f.C, glm::radians(f.hueDeg), f.radiusMm);
			for (int k = 0; k < 2; k++) for (int c = 0; c < 4; c++) s.surface[k][c] = gaussian01();
			unit8(s.surface);
			for (int k = 0; k < 2; k++) for (int c = 0; c < 4; c++) s.receptor[k][c] = SelfRecognition * s.surface[k][c] + 0.15f * gaussian01();
			s.motion = glm::vec4(f.speed, f.persistence, 0.0f, 0.0f);
			s.formPlan.x = OrganismForm::pack(OrganismForm::cataloguePlan(f.organism, f.vacuoles));
			s.form[0].x = f.elongation;
			s.form[1].w = f.sizeSpread;
			float const area = (float)PI * f.radiusMm * f.radiusMm;
			s.metabolism = glm::vec4(0.0f, 0.125f * Photosynthesis * area, 5.0f * f.radiusMm * f.radiusMm, f.lifespanS);
			s.traits = glm::vec4(0.0f, params.founderMutation, 0.0f, 1.0f);
			s.diet = glm::vec4(f.bite, f.assimilation, f.waste, f.scavenge);
			founderShare[numFounders] = params.consumerShare;
			species[numFounders++] = s;
		}
		Species& grazer = species[first];
		Species& predator = species[first + 1];
		Species& scavenger = species[first + 2];
		for (int k = 0; k < 2; k++) {
			grazer.jaw[k] = 1.6f * light[k];
			grazer.receptor[k] += 0.6f * light[k] - 0.6f * predator.surface[k];
			predator.jaw[k] = 1.6f * grazer.surface[k] + 0.8f * scavenger.surface[k] + 0.25f * light[k];
			predator.receptor[k] += 0.8f * grazer.surface[k];
			scavenger.receptor[k] += 0.6f * light[k];
		}
	}
	population.assign(MaxSpecies, 0);
	livingSpecies = numFounders;
	speciesFounded = speciesRetired = 0;
	uploadSpecies();
}

void TidePool::uploadSpecies()
{
	// The whole table and the free-slot list (at reset): every slot after the
	// founders is free.
	glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
	speciesBuffer.updateData(0, species.size() * sizeof(Species), species.data());
	std::vector<uint32_t> slots(SlotsHeader + MaxSpecies, 0u);
	slots[0] = (uint32_t)(MaxSpecies - numFounders);  // freeCount
	for (int k = numFounders; k < MaxSpecies; k++) slots[SlotsHeader + (k - numFounders)] = (uint32_t)k;
	speciesSlots.updateData(0, slots.size() * sizeof(uint32_t), slots.data());
	speciesUploadSerial++;
	fenceWrites();
}

void TidePool::uploadSpeciesSlot(int k)
{
	// One slot (an edit in the Species window): the GPU may have founded other
	// species since the CPU's mirror was read, so only this slot is written.
	glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
	speciesBuffer.updateData(k * sizeof(Species), sizeof(Species), &species[k]);
	speciesUploadSerial++;
	fenceWrites();
}

void TidePool::scatterCells(int n)
{
	n = std::min(n, std::max(MaxCells - numLiving, 0));
	// Each living species in proportion to its founding share
	std::vector<int> living;
	std::vector<float> cumulative;
	float total = 0.0f;
	for (int k = 0; k < (int)species.size(); k++) {
		if (species[k].traits.w <= 0.5f) continue;
		total += k < (int)founderShare.size() ? founderShare[k] : 1.0f;
		living.push_back(k);
		cumulative.push_back(total);
	}
	if (n <= 0 || living.empty() || total <= 0.0f) return;
	std::vector<Particle> added = stratified(n, ElementCell);
	for (Particle& p : added) {
		float const x = uniform01() * total;
		size_t pick = std::upper_bound(cumulative.begin(), cumulative.end(), x) - cumulative.begin();
		p.species = (uint32_t)living[std::min(pick, living.size() - 1)];
		p.heading = 2.0f * (float)PI * uniform01();
		// Ages and energies spread, so the founders do not divide or die in step
		const glm::vec4& m = species[p.species].metabolism;
		p.energy = m.z * (0.25f + 0.5f * uniform01());
		p.age = m.w * 0.5f * uniform01();
	}
	append(added);
}

float TidePool::affinity(int a, int b) const
{
	const Species& A = species[a];
	const Species& B = species[b];
	float const d = glm::dot(A.receptor[0], B.surface[0]) + glm::dot(A.receptor[1], B.surface[1]);
	return ofClamp(d, -1.0f, 1.0f);
}

void TidePool::setAffinity(int a, int b, float value)
{
	// Changes receptor_a along surface_b and surface_b along receptor_a by equal
	// amounts t (r' = r + t s/|s|^2, s' = s + t r/|r|^2), the smallest joint change
	// of this form. The new product is d + 2t + c t^2 with c = d/(|r|^2 |s|^2), so
	// t = (v - d)/(1 + sqrt(1 + c (v - d))). If that root does not exist, only the
	// receptor changes: r' = r + (v - d) s/|s|^2. Other affinities of a's receptor
	// and b's surface change with them; that is what a genome-based table implies.
	Species& A = species[a];
	Species& B = species[b];
	auto dot8 = [](const glm::vec4* x, const glm::vec4* y) { return glm::dot(x[0], y[0]) + glm::dot(x[1], y[1]); };
	glm::vec4 r[2] = {A.receptor[0], A.receptor[1]};
	glm::vec4 s[2] = {B.surface[0], B.surface[1]};
	float const d = dot8(r, s);
	float const rr = dot8(r, r), ss = dot8(s, s);
	float const delta = value - d;
	if (ss < 1e-8f) return;
	float const c = rr > 1e-8f ? d / (rr * ss) : 0.0f;
	float const disc = 1.0f + c * delta;
	if (rr > 1e-8f && disc >= 0.0f) {
		float const t = delta / (1.0f + std::sqrt(disc));
		for (int k = 0; k < 2; k++) {
			A.receptor[k] = r[k] + (t / ss) * s[k];
			B.surface[k] = s[k] + (t / rr) * r[k];
		}
	} else {
		for (int k = 0; k < 2; k++) A.receptor[k] = r[k] + (delta / ss) * s[k];
	}
	uploadSpeciesSlot(a);
	if (b != a) uploadSpeciesSlot(b);
}

void TidePool::drawSpeciesGui()
{
	int const n = MaxSpecies;
	std::vector<ImVec4> colors(n);
	for (int k = 0; k < n; k++) {
		const glm::vec4& look = species[k].look;
		glm::vec3 const lin = oklabToLinearSrgb(look.x, look.y, look.z);
		colors[k] = ImVec4(std::pow(lin.x, 1.0f / 2.2f), std::pow(lin.y, 1.0f / 2.2f), std::pow(lin.z, 1.0f / 2.2f), 1.0f);
	}
	// The living species (cells counted in the last census), most cells first
	std::vector<int> order;
	for (int k = 0; k < n; k++) if (speciesPopulation(k) > 0) order.push_back(k);
	std::stable_sort(order.begin(), order.end(), [&](int x, int y) { return speciesPopulation(x) > speciesPopulation(y); });

	ImGui::Text("%d living species, %d cells", (int)order.size(), numLiving);
	float const projectorScale = look.projectorPxPerMm(domain.width);
	if (ImGui::BeginTable("species", 9, ImGuiTableFlags_SizingFixedFit | ImGuiTableFlags_RowBg | ImGuiTableFlags_ScrollY,
	                      ImVec2(0.0f, ImGui::GetTextLineHeightWithSpacing() * 14.0f))) {
		ImGui::TableSetupScrollFreeze(0, 1);
		ImGui::TableSetupColumn("");
		ImGui::TableSetupColumn("Species");
		ImGui::TableSetupColumn("Organism");
		ImGui::TableSetupColumn("Cells");
		ImGui::TableSetupColumn("Radius");
		ImGui::TableSetupColumn("Diameter (projector)");
		ImGui::TableSetupColumn("Light p");
		ImGui::TableSetupColumn("Bite (E/s)");
		ImGui::TableSetupColumn("Scavenge (E/s)");
		ImGui::TableHeadersRow();
		for (int k : order) {
			ImGui::TableNextRow();
			ImGui::TableNextColumn();
			ImGui::ColorButton(("##sw" + std::to_string(k)).c_str(), colors[k], ImGuiColorEditFlags_NoTooltip | ImGuiColorEditFlags_NoBorder,
			                   ImVec2(ImGui::GetFontSize(), ImGui::GetFontSize()));
			ImGui::TableNextColumn();
			ImGui::Text("#%d", k);
			ImGui::TableNextColumn();
			ImGui::TextUnformatted(OrganismForm::organismName(OrganismForm::unpack(species[k].formPlan.x).organism));
			ImGui::TableNextColumn();
			ImGui::Text("%d", speciesPopulation(k));
			ImGui::TableNextColumn();
			ImGui::Text("%.2f mm", species[k].look.w);
			ImGui::TableNextColumn();
			if (projectorScale > 0.0f) ImGui::Text("%.1f px", 2.0f * species[k].look.w * projectorScale);
			else ImGui::TextUnformatted("-");
			ImGui::TableNextColumn();
			ImGui::Text("%.2f", species[k].metabolism.x);
			ImGui::TableNextColumn();
			ImGui::Text("%.1f", species[k].diet.x);
			ImGui::TableNextColumn();
			ImGui::Text("%.1f", species[k].diet.w);
		}
		ImGui::EndTable();
	}

	// Affinity among the listed species: row = the species that is drawn (its
	// receptor), column = the species it is drawn to (its surface).
	int const m = std::min((int)order.size(), 10);
	ImGui::SeparatorText("Affinity (row drawn to column)");
	std::vector<ImVec4> shown(m);
	for (int k = 0; k < m; k++) shown[k] = colors[order[k]];
	float const side = std::min(ImGui::GetContentRegionAvail().x, ImGui::GetFontSize() * 18.0f);
	SiltMatrixEditor::draw("affinity", m, shown,
		[&](int row, int col) { return (double)affinity(order[row], order[col]); },
		[&](int row, int col, double v) { setAffinity(order[row], order[col], (float)v); },
		0.1, ImVec2(side, side));
}

namespace
{
	// Snapshot file: header, particles, species table, free-slot list
	struct SnapshotHeader {
		char magic[8] = {'S', 'I', 'L', 'T', 'S', 'N', 'A', 'P'};
		uint32_t version = 1;
		uint32_t particleSize = 0, speciesSize = 0;
		uint32_t numParticles = 0, maxSpecies = 0, slotWords = 0;
		uint32_t nextId = 0, numFounders = 0;
		float domain[4] = {0, 0, 0, 0};
		double simTime = 0.0;
	};
}

bool TidePool::saveSnapshot(const std::string& name)
{
	if (name.empty()) return false;
	// Every write issued so far must be complete before the buffers are mapped
	glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT | GL_SHADER_STORAGE_BARRIER_BIT);
	glFinish();
	std::vector<Particle> kept;
	kept.reserve(numSilt + numLiving);
	if (const Particle* p = particlesA.map<Particle>(GL_READ_ONLY)) {
		for (int k = 0; k < numParticles; k++) {
			if ((p[k].flags & 0xffu) != ElementWater) kept.push_back(p[k]);
		}
		particlesA.unmap();
	}
	std::vector<Species> table(MaxSpecies);
	if (const Species* sp = speciesBuffer.map<Species>(GL_READ_ONLY)) {
		std::copy(sp, sp + MaxSpecies, table.begin());
		speciesBuffer.unmap();
	}
	std::vector<uint32_t> slots(SlotsHeader + MaxSpecies, 0u);
	if (const uint32_t* sl = speciesSlots.map<uint32_t>(GL_READ_ONLY)) {
		std::copy(sl, sl + slots.size(), slots.begin());
		speciesSlots.unmap();
	}

	SnapshotHeader head;
	head.particleSize = sizeof(Particle);
	head.speciesSize = sizeof(Species);
	head.numParticles = (uint32_t)kept.size();
	head.maxSpecies = MaxSpecies;
	head.slotWords = (uint32_t)slots.size();
	head.nextId = nextId;
	head.numFounders = (uint32_t)numFounders;
	head.domain[0] = domain.x;
	head.domain[1] = domain.y;
	head.domain[2] = domain.width;
	head.domain[3] = domain.height;
	head.simTime = simTime;

	ofDirectory::createDirectory(SnapshotDir, true, true);
	std::string const path = ofToDataPath(std::string(SnapshotDir) + name + ".snap", true);
	std::ofstream out(path, std::ios::binary);
	out.write((const char*)&head, sizeof(head));
	out.write((const char*)kept.data(), kept.size() * sizeof(Particle));
	out.write((const char*)table.data(), table.size() * sizeof(Species));
	out.write((const char*)slots.data(), slots.size() * sizeof(uint32_t));
	bool const ok = out.good();
	snapshotStatus = ok ? "saved " + name + ": " + ofToString(kept.size()) + " particles, t " + ofToString(simTime, 1) + " s"
	                    : "could not write " + path;
	ofLogNotice("TidePool") << "snapshot " << snapshotStatus;
	return ok;
}

bool TidePool::loadSnapshot(const std::string& name)
{
	std::string const path = ofToDataPath(std::string(SnapshotDir) + name + ".snap", true);
	std::ifstream in(path, std::ios::binary);
	SnapshotHeader head, expected;
	if (!in.read((char*)&head, sizeof(head)) || std::memcmp(head.magic, expected.magic, 8) != 0 || head.version != expected.version) {
		snapshotStatus = "not a snapshot: " + path;
		return false;
	}
	// Layout changes make an old snapshot unreadable rather than misread
	// A table saved before the form block (176-byte species records) or with
	// the first form layout (256 bytes, superseded) has the same fields first;
	// its species are read with the default form
	constexpr uint32_t SpeciesSizeWithoutForm = 176, SpeciesSizeFirstForm = 256;
	bool const withoutForm = head.speciesSize == SpeciesSizeWithoutForm || head.speciesSize == SpeciesSizeFirstForm;
	if (head.particleSize != sizeof(Particle) || (head.speciesSize != sizeof(Species) && !withoutForm) || head.maxSpecies != (uint32_t)MaxSpecies
	    || head.slotWords != (uint32_t)(SlotsHeader + MaxSpecies) || head.numParticles > (uint32_t)MaxParticles) {
		snapshotStatus = "snapshot layout differs from this build: " + path;
		return false;
	}
	std::vector<Particle> particles(head.numParticles);
	std::vector<Species> table(MaxSpecies);
	std::vector<uint32_t> slots(head.slotWords);
	in.read((char*)particles.data(), particles.size() * sizeof(Particle));
	if (withoutForm) {
		std::vector<char> record(head.speciesSize);
		for (Species& s : table) {
			in.read(record.data(), record.size());
			std::memcpy((void*)&s, record.data(), SpeciesSizeWithoutForm);
		}
	} else {
		in.read((char*)table.data(), table.size() * sizeof(Species));
	}
	in.read((char*)slots.data(), slots.size() * sizeof(uint32_t));
	if (!in) {
		snapshotStatus = "snapshot truncated: " + path;
		return false;
	}

	dropReadback();
	numParticles = numWater = numSilt = numLiving = 0;
	suspendedSilt = depositedSilt = 0;
	population.assign(MaxSpecies, 0);
	species = table;
	numFounders = (int)head.numFounders;
	glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
	speciesBuffer.updateData(0, species.size() * sizeof(Species), species.data());
	speciesSlots.updateData(0, slots.size() * sizeof(uint32_t), slots.data());
	speciesUploadSerial++;
	append(particles);
	livingSpecies = (int)std::count_if(population.begin(), population.end(), [](int n) { return n > 0; });
	nextId = head.nextId;
	simTime = head.simTime;
	maxSpeed = maxDensity = maxSlope = meanSpeed = 0.0f;
	frozen = true;
	snapshotStatus = "loaded " + name + ": " + ofToString(particles.size()) + " particles, t " + ofToString(simTime, 1) + " s";
	ofLogNotice("TidePool") << "snapshot " << snapshotStatus;
	return true;
}

void TidePool::drawBenchGui()
{
	char buf[128];
	snprintf(buf, sizeof(buf), "%s", snapshotName.c_str());
	ImGui::SetNextItemWidth(ImGui::GetFontSize() * 10);
	if (ImGui::InputText("Snapshot", buf, sizeof(buf))) snapshotName = buf;
	ImGui::SameLine();
	if (ImGui::Button(ICON_FA_CAMERA " Save")) saveSnapshot(snapshotName);
	ImGui::SameLine();
	if (ImGui::Button(ICON_FA_FOLDER_OPEN " Load")) loadSnapshot(snapshotName);
	ImGui::SameLine();
	ImGui::Checkbox("Frozen (no simulation)", &frozen);
	ImGui::SameLine();
	if (ImGui::Button(ICON_FA_IMAGE " Save image")) {
		ofDirectory::createDirectory(SnapshotDir, true, true);
		std::string const path = ofToDataPath(std::string(SnapshotDir) + snapshotName + "_look.png", true);
		look.requestBenchImage(path);
		snapshotStatus = "image: " + path;
	}
	if (!snapshotStatus.empty()) ImGui::TextDisabled("%s", snapshotStatus.c_str());
	look.drawBenchGui(lookFrame());
}
