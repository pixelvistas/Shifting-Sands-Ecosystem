/***********************************************************************
TidePool.h - the tide-pool microworld (concept 1: water on a terrain)

Water is a two-dimensional SPH fluid in the plane of the sandbox. A
particle's position is the footprint of a parcel of water; where water is
deeper, particles pack more densely, and pressure spreads them until it
balances the downslope pull of the terrain. Runoff, channel flow and the
extent and level of pools are not programmed: they emerge from the forces
below. Only the physics is explicit.

  density     rho_i = sum_j m_j W_poly6(|x_i - x_j|, h)            (2D Poly6)
  pressure    p_i = stiffness * max(0, rho_i - rho0)
  momentum    dv_i/dt = - sum_j m_j (p_i/rho_i^2 + p_j/rho_j^2) grad W_spiky
                        + sum_j m_j nu (1/rho_i + 1/rho_j) (r_ij . grad W_spiky) / (r_ij^2 + 0.01 h^2) v_ij
                        - g grad(H)                               (H: terrain height)
                        - bedFriction v_i
                        + wall repulsion
All of it runs as compute shaders on particles held in shader storage
buffers, with a uniform grid (cell size h) rebuilt on the GPU every substep.
The formulation, constants and references are recorded in docs/PROCESS_NOTES.md.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "Microworld.h"
#include <cstdint>
#include <map>
#include <memory>
#include <random>

class TidePool : public Microworld
{
public:
	struct Parameters {
		float smoothingLength = 8.0f;     // h, mm (kernel support radius and grid cell size)
		float restDensity = 1.0f / 9.0f;  // rho0, particle masses per mm^2 (3 mm spacing)
		float stiffness = 1.0e6f;         // k, mm^2/s^2; sound speed c = sqrt(k)
		float viscosity = 100.0f;         // nu, kinematic, mm^2/s
		float gravity = 9810.0f;          // g, mm/s^2
		float bedFriction = 3.0f;         // linear drag of the sand bed, 1/s
		bool emitterOn = true;
		float emitterRate = 2000.0f;      // particles per second
		int rainCount = 5000;             // particles per rain burst
		int particleCap = 50000;
		int maxSubsteps = 40;             // per frame
		uint32_t seed = 1;                // emission random seed
	};

	// Particle layout in the storage buffers (std430). Mirrors common.glsl.
	struct Particle {
		glm::vec2 pos;
		glm::vec2 vel;
		float mass;
		float density;
		float pressure;
		uint32_t id;
	};
	static_assert(sizeof(Particle) == 32, "Particle must match the std430 layout");

	static constexpr int MaxParticles = 200000;   // storage capacity; the cap may not exceed it
	static constexpr double FrameStepSeconds = 1.0 / 60.0;  // simulated time per update()
	static constexpr float CflNumber = 0.4f;

	~TidePool() override;
	void setup(const ofRectangle& domainMm) override;
	void setTerrain(const ofTexture& heightMm) override;
	void update(double dtSeconds) override;
	void draw(const ofRectangle& targetPx) override;
	void drawGui() override;
	void reset() override;
	const std::string& name() const override { return title; }

	// Inflow: centre of a short line on the uphill side and the flow direction.
	void setEmitter(const glm::vec2& positionMm, const glm::vec2& direction);

	void rain();
	void drain();
	void setPaused(bool p) { paused = p; }
	void stepOnce() { stepRequested = true; }

	Parameters params;

	int particleCount() const { return numParticles; }
	double substepSeconds() const { return lastSubstep; }
	int substepsPerFrame() const { return lastSubsteps; }
	double simulationMs() const { return gpuMs; }

private:
	void allocateGrid();
	void loadShaders();
	void emit(double simSeconds);
	void append(const std::vector<Particle>& added);
	void simulateSubstep(float dt);
	void setCommonUniforms(const ofShader& s) const;
	double cflSubstep() const;
	float uniform01();  // platform-independent uniform [0, 1) from the seeded generator
	void readStats();

	std::string title = "Tide pool";
	ofRectangle domain;
	const ofTexture* terrain = nullptr;
	glm::vec2 terrainTexelMm{2.0f, 2.0f};

	glm::vec2 emitterPos{50.0f, 470.0f};
	glm::vec2 emitterDir{1.0f, 0.0f};
	float emitterWidthMm = 30.0f;
	double emitterCarry = 0.0;  // fractional particles owed by the emitter

	ofBufferObject particlesA, particlesB, cellCount, cellStart, cellRank, sortedIndex, stats;
	ofShader clearCells, count, scan, scatter, sortCells, gather, density, integrate;
	ofShader pointShader;
	// Point rendering reads the particle buffer as vertex attributes. The main
	// and projector windows share buffers but not vertex array objects, so each
	// window has its own VAO. A buffer written in the main context is guaranteed
	// visible in the projector context only once those writes have completed
	// (simulationDone, waited on before drawing) and the buffer is attached again
	// in the reading context (the attribute pointers are re-specified per draw).
	std::map<const ofAppBaseWindow*, GLuint> pointVaos;
	GLsync simulationDone = nullptr;
	void bindPointAttributes();
	void fenceWrites();

	glm::ivec2 gridSize{0, 0};
	int numCells = 0;
	float gridSmoothingLength = 0.0f;  // h the grid was allocated for

	int numParticles = 0;
	uint32_t nextId = 0;
	std::mt19937 rng;

	bool paused = false;
	bool stepRequested = false;
	float maxSpeed = 0.0f;     // mm/s, from the previous step
	float maxDensity = 0.0f;
	float meanSpeed = 0.0f;    // mm/s
	float maxSlope = 0.0f;     // steepest |grad H| under a particle
	double simTime = 0.0;
	double lastSubstep = 0.0;
	int lastSubsteps = 0;
	bool capped = false;       // the substep cap limited the last frame (slow motion)
	double gpuMs = 0.0;
	GLuint timerQueries[4] = {0, 0, 0, 0};
	int timerFrame = 0;
};
