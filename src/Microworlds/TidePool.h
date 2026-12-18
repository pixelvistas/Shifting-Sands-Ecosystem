/***********************************************************************
TidePool.h - the tide-pool microworld: water, silt and cells in one
particle engine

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
Silt (concept 2) is carried by the water, deposited and eroded by speed
thresholds. Cells (concept 3) are the third element: each belongs to a
species, a genome in a GPU species table. Between cells i and j, with
contact distance d = R_i + R_j and band width w:
  contact     a_i += (d - r)/tau_c^2 r_hat                    (r < d)
  affinity    a_i -= A alpha_ij B((r - d)/w) r_hat            (d <= r < d + w)
              alpha_ij = clamp(receptor_i . surface_j, -1, 1)
              B(x) = 16 x^2 (1 - x)^2
and each cell is dragged towards the local water velocity, damped by the
bed, and propelled along a persistent random heading. Cells live on light
(step 3b): a flux per unit area that crowded cells share, minus upkeep. A
cell divides when its energy reaches its species' division energy, turning
a nearby silt grain into its daughter; it dies when its energy runs out or
its lifespan ends, and becomes a silt grain. Matter cycles; nothing caps a
population directly. Nothing places or
draws a group of cells: patches form from these forces alone.
All of it runs as compute shaders on particles held in shader storage
buffers, with a uniform grid (cell size h) rebuilt on the GPU every substep.
The formulation, constants and references are recorded in docs/PROCESS_NOTES.md.

This file is part of SILT, a fork of the Magic Sand, and is distributed
under the GNU General Public License, version 2 or later (see COPYING).
***********************************************************************/

#pragma once

#include "Microworld.h"
#include "TidePoolLook.h"
#include "OrganismForm.h"
#include <array>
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
		int particleCap = 50000;          // water particles

		// Silt (concept 2)
		float siltFraction = 0.10f;       // share of the emitted particles that are silt
		int siltCap = 200000;
		int scatterCount = 5000;          // grains per "scatter silt"
		float depositionSpeed = 15.0f;    // u_d, mm/s
		float erosionSpeed = 60.0f;       // u_e, mm/s; kept above u_d
		float settlingTime = 0.5f;        // s below u_d before a grain deposits
		float responseTime = 0.05f;       // tau, s (drag towards the water velocity)
		float diffusion = 0.05f;          // eddy diffusivity K = diffusion max(|u|, floor) h
		float driftTime = 0.5f;           // T, s: correlation time of the turbulent drift
		float driftFloorSpeed = 2.0f;     // mm/s: water speed the drift amplitude never falls below
		float cohesion = 5.0f;            // mm/s added to u_e per deposited grain in contact
		float contactDistance = 1.5f;     // d_c, mm (grain-cluster diameter)
		// Cells (concept 3)
		int founderCells = 300;           // cells scattered at reset
		int founderSilt = 35000;          // deposited silt scattered at reset (the material of growth). Silt
		                                  // limits the population, so this sets the lit area: 35300 cells in
		                                  // dense patches light about 21.6 % of the projector image (target 22 %)
		float lightFlux = 1.0f;           // Phi, energy per mm^2 per s (uniform over the sandbox)
		float dryUpkeep = 0.15f;          // share of the upkeep paid on dry sand (no light there)
		float divisionReach = 4.0f;       // a dividing cell finds its grain within this many radii
		float cellResponseTime = 0.1f;    // tau, s (drag towards the water velocity)
		float contactTime = 0.05f;        // tau_c, s (soft contact push, stiffness 1/tau_c^2; the contact pass parts overlaps)
		float overlapRelaxTime = 0.05f;   // T_o, s: overlapping cells part fast enough to undo the overlap in this time
		float crowdViscosity = 6.0f;      // nu, 1/s: touching cells take on each other's mean motion at this rate
		float socialCount = 12.0f;        // N_s: past this many cells within reach, affinity forces are averaged
		// Bonds (step 3d)
		float bondAdhesion = 0.3f;        // species with adhesion from this value bond
		float bondStiffness = 400.0f;     // k_b, 1/s^2
		float bondDamping = 10.0f;        // c_b, 1/s
		float bondBreak = 1.4f;           // a bond breaks past this multiple of its rest length (at most h)
		float bondShare = 0.5f;           // 1/s: energy flow along a bond per unit of energy difference
		// Kin crowding (step 3): upkeep x (1 + kinCost x touching same-species
		// cells that are not bond partners)
		float kinCost = 0.05f;
		// Mutation (step 3c)
		float founderMutation = 0.004f;   // founders' probability that a daughter founds a new species
		float mutationSize = 1.0f;        // scale of every trait's nudge
		float colourDrift = 0.004f;       // Oklab distance per unit of summed trait draws
		// Colour drift at every division (docs/ORGANISMS.md, section 3)
		float hueStepDeg = 3.0f;          // a daughter's hue step (standard deviation), degrees
		float hueSpreadDeg = 25.0f;       // the lineages' spread of hue about the species colour (the pull back sets it)
		float hueLimitDeg = 60.0f;        // no lineage drifts further than this
		// Eating and detritus (concept 4)
		float consumerShare = 0.04f;      // founding share of each founder that lives by eating (light users: 1)
		float detritusLife = 30.0f;       // s: decay time of a detritus grain's energy
		float wasteDrop = 3.0f;           // E: held waste dropped as detritus from this amount
		int bondMax = 6;                  // a cell takes no new bond once it has this many (kept and held)
		float affinityAccel = 150.0f;     // A, mm/s^2 at |alpha| = 1, band centre
		float bandWidth = 4.0f;           // w, mm (limited to h - d)
		int maxSubsteps = 40;             // per frame
		uint32_t seed = 1;                // emission random seed
	};

	// Particle layout in the storage buffers (std430). Mirrors common.glsl.
	static constexpr uint32_t NoBond = 0xffffffffu;
	struct Particle {
		glm::vec2 pos;
		glm::vec2 vel;
		float mass;
		float density;
		float pressure;
		uint32_t id;
		uint32_t flags;       // element (bits 0-7) and state
		float stillTime;      // silt: time below the deposition speed, s; cell: time on dry sand, s
		float waterFraction;  // silt: Shepard sum of the water
		float waterSpeed;     // silt: local water speed, mm/s
		glm::vec2 drift;      // silt: turbulent drift velocity, mm/s; cell: squeeze (drawing)
		uint32_t species;     // cell: species slot
		float energy;         // cell: stored energy (step 3b)
		float age;            // cell: s
		float heading;        // cell: direction of self-propulsion, radians
		uint32_t bond0 = NoBond;  // cell: id of a cell this one keeps a bond to
		uint32_t bond1 = NoBond;  // cell: id of a second kept bond
		float waste = 0.0f;       // cell: undigested energy held until dropped as detritus
		float hueDrift = 0.0f;    // cell: its lineage's hue offset from the species colour, radians
	};
	static_assert(sizeof(Particle) == 88, "Particle must match the std430 layout");
	static constexpr uint32_t ElementWater = 0u;
	static constexpr uint32_t ElementSilt = 1u;
	static constexpr uint32_t ElementCell = 2u;
	static constexpr uint32_t StateDeposited = 0x100u;
	static constexpr uint32_t StateOrganic = 0x200u;   // silt: detritus (organic energy)

	// A species: a genome in the GPU species table. Mirrors species.glsl.
	static constexpr int GenomeVectorLength = 8;
	struct Species {
		glm::vec4 look;         // Oklab L, C, hue (radians); radius, mm
		glm::vec4 surface[2];
		glm::vec4 receptor[2];
		glm::vec4 motion;       // speed mm/s, heading persistence s, -, -
		glm::vec4 metabolism;   // photosynthesis, upkeep 1/s, division energy, lifespan s
		glm::vec4 traits;       // adhesion, mutation probability, -, alive
		glm::vec4 jaw[2];       // what the species can eat (against the eaten cell's surface)
		glm::vec4 diet;         // bite rate E/s, assimilation, waste share, scavenging rate E/s
		// The organism's form (OrganismForm.h): elongation, wall, jelly,
		// granule density; pigment share, vesicle share, nucleus size, size spread
		glm::vec4 form[2] = {glm::vec4(1.0f, 0.0f, 0.0f, 0.0f), glm::vec4(0.0f)};
		glm::uvec4 formPlan = glm::uvec4(OrganismForm::pack(OrganismForm::Plan{}), 0u, 0u, 0u);  // organism, joint, vacuoles
	};
	static_assert(sizeof(Species) == 224, "Species must match the std430 layout");
	static constexpr int MaxSpecies = 1024;

	static constexpr int MaxParticles = 400000;  // storage capacity, all elements
	static constexpr int MaxWater = 100000;      // upper limits of the caps
	static constexpr int MaxSilt = 250000;
	static constexpr int MaxCells = 250000;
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
	void scatterSilt();  // deposited silt sprinkled evenly over the domain
	void drain();        // removes all water; silt and cells stay
	void scatterCells(int n);  // cells of the living species, spread evenly

	// Species (the Species window)
	int speciesCount() const { return livingSpecies; }   // living species (last census)
	int speciesCapacity() const { return MaxSpecies; }
	const Species& speciesAt(int s) const { return species[s]; }
	int speciesPopulation(int s) const { return s < (int)population.size() ? population[s] : 0; }
	float affinity(int a, int b) const;          // clamp(receptor_a . surface_b, -1, 1)
	void setAffinity(int a, int b, float value); // adjusts receptor_a and surface_b
	static glm::vec3 oklabToLinearSrgb(float L, float C, float hue);
	void drawSpeciesGui();

	// Look bench. A snapshot holds the cells and silt (not the water), the
	// species table and its free-slot list, and the simulated time. While
	// frozen, the simulation does not advance and the windows draw the
	// particles as they are, so the look can be compared and measured on a
	// fixed scene. Snapshots are stored under SnapshotDir in the data folder.
	static constexpr const char* SnapshotDir = "microworlds/tidepool/snapshots/";
	bool saveSnapshot(const std::string& name);
	bool loadSnapshot(const std::string& name);  // and freezes
	bool isFrozen() const { return frozen; }
	void setFrozen(bool f) { frozen = f; }
	void drawBenchGui();
	void setPaused(bool p) { paused = p; }
	void stepOnce() { stepRequested = true; }

	Parameters params;
	TidePoolLook look;

	// The windows the microworld draws in: the main window (with the
	// interface) and the projector window. Set once by the application.
	void setWindows(const ofAppBaseWindow* main, const ofAppBaseWindow* projector)
	{
		mainWindow = main;
		projectorWindow = projector;
	}

	int particleCount() const { return numParticles; }
	double substepSeconds() const { return lastSubstep; }
	int substepsPerFrame() const { return lastSubsteps; }
	double simulationMs() const { return gpuMs; }

private:
	void allocateGrid();
	void loadShaders();
	void emit(double simSeconds);
	void append(const std::vector<Particle>& added);
	void simulateFrame();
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
	double emitterCarry = 0.0;  // fractional water particles owed by the emitter
	double siltCarry = 0.0;     // fractional silt grains owed by the emitter

	ofBufferObject particlesA, particlesB, binCount, binStart, binRank, sortedIndex, stats, orderedIndex;
	ofBufferObject speciesBuffer;
	// The species table: MaxSpecies slots, founded and retired on the GPU
	// (step 3c); the CPU mirrors it from the per-frame readback and writes
	// whole-table uploads only at reset, single slots on edits.
	std::vector<Species> species;
	ofBufferObject speciesSlots;            // free-slot list (species.glsl, binding 12)
	ofBufferObject speciesReadback, slotsReadback;
	static constexpr int SlotsHeader = 4;   // freeCount, taken, founded, retired
	int numFounders = 0, livingSpecies = 0, speciesFounded = 0, speciesRetired = 0;
	int organicGrains = 0;
	std::array<float, MaxSpecies> founderShare{};  // founding weights at reset
	uint64_t speciesUploadSerial = 0, readbackSpeciesSerial = 0;
	void uploadSpeciesSlot(int k);
	void readSpecies();
	std::vector<int> population;   // cells per species
	void foundSpecies();
	void uploadSpecies();
	float gaussian01();
	ofShader clearCells, count, scan, scatter, rankBins, gather, density, integrate, divide, census, contact, retire;
	void buildGrid();
	ofBufferObject life, grainClaim;  // births, deaths, census; division claims
	ofBufferObject contactVel;        // cell velocities after the contact pass (grid order)
	static constexpr int LifeHeader = 6;  // births, deaths, bonded cells, bond ends, organic grains, spare
	int birthsLastFrame = 0, deathsLastFrame = 0;
	int bondedCells = 0, bondCount = 0;
	double birthRate = 0.0, deathRate = 0.0;  // per simulated second, smoothed
	void readLife();

	// Per-pass GPU time of the simulation (timestamps, summed over the frame's
	// substeps, read a few frames late) and the CPU time spent waiting on the
	// per-frame readbacks.
	struct PassTimes {
		static constexpr int Frames = 4, MaxMarks = 512;
		GLuint queries[Frames][MaxMarks] = {};
		std::vector<int> names[Frames];  // pass index of each mark (mark 0: start)
		int used[Frames] = {};
		int frame = 0;
	} passTimes;
	static constexpr const char* PassNames[] = {"grid", "water density", "water forces", "silt", "cells (contact, forces)", "division", "census"};
	static constexpr int NumPasses = 7;
	double passMs[NumPasses] = {};
	double readbackMs = 0.0;  // CPU wait for the previous frame's readback
	// The statistics and census of a frame are copied on the GPU into
	// readback buffers behind a fence and read at the start of the next frame,
	// so the CPU never waits for the frame it has just submitted.
	ofBufferObject statsReadback, lifeReadback;
	GLsync readbackReady = nullptr;
	bool readbackHasLife = false;
	void queueReadback(bool withLife);
	void collectReadback();
	void dropReadback();
	void beginPassTiming();
	void markPass(int pass);
	void endPassTiming();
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
	TidePoolLook::Frame lookFrame();
	const ofAppBaseWindow* mainWindow = nullptr;
	const ofAppBaseWindow* projectorWindow = nullptr;

	glm::ivec2 gridSize{0, 0};
	int numCells = 0;
	int numBins = 0;           // grid cells x elements
	float gridSmoothingLength = 0.0f;  // h the grid was allocated for

	int numParticles = 0;      // all elements
	int numWater = 0;
	int numSilt = 0;
	int numLiving = 0;         // cells
	uint32_t nextId = 0;
	uint32_t stepIndex = 0;    // substeps since reset (GPU random-number stream)
	std::mt19937 rng;

	bool paused = false;
	bool stepRequested = false;
	bool frozen = false;           // look bench: no simulation
	std::string snapshotName = "dense_mats";
	std::string snapshotStatus;
	float maxSpeed = 0.0f;     // mm/s, from the previous step
	float maxDensity = 0.0f;
	float meanSpeed = 0.0f;    // mm/s
	float maxSlope = 0.0f;     // steepest |grad H| under a water particle
	int suspendedSilt = 0;
	int depositedSilt = 0;
	int maxCellCount = 0;      // particles of one element in the fullest grid cell (last substep)
	std::vector<Particle> stratified(int n, uint32_t flags);
	double simTime = 0.0;
	double lastSubstep = 0.0;
	int lastSubsteps = 0;
	bool capped = false;       // the substep cap limited the last frame (slow motion)
	double gpuMs = 0.0;
	GLuint timerQueries[4] = {0, 0, 0, 0};
	int timerFrame = 0;
};
