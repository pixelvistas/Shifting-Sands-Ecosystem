# Process notes

Never add Co-Authored-By or Claude-Session lines to commit messages.

**Interaction rule** (all interaction effects): every effect of a hand on the pool must be visible at full view on the projector, from standing height, within its stated time, without the viewer being told where to look. Times are real seconds at speed 1x, whatever the simulation's time scale (at 1x a simulated second is a real second). The shade's times: within 1 s the mat goes dark under the hand (producers at 25 % brightness and mostly greyed, Volvox streaming out); within 5 to 10 s copepods from about a quarter of the sandbox gather under it, their lights at full strength; within 20 to 30 s the shaded mat dies back into the catalogue's dead forms, a pale field the shape of the shadow, rotting over about a minute; after lifting the survivors build to twice their brightness over 5 to 10 s, each cell at its own pace, and settle over 3 s; as soon as it lifts Volvox pour back, and the dead patch regrows from its edges over the next minute.

## Testing

Do not run tests, gates, benchmarks, measurements or headless simulations, and do not stop for screenshots. Make each change, make sure it builds (`SENTRY_DSN=off npm run build` in `microworld/`, then restore the tracked `dist/`), commit and push to `ss/toolkit-app-imgui193`. Shelby pulls and tests on her own machine. SILT's developer rules and tools, formerly `microworld/CLAUDE.md`, are kept for reference in `microworld/docs/dev-tools.md`; its coding rules (WGSL safety, i18n through `tr()` with `node tools/i18n/extract.mjs`, which is a code generator and not a test) still apply, but its test and lab commands are not run.

## What this branch is

`ss/toolkit-app` is the foundation of SILT (formerly Shifting Sands), a fork of Magic Sand (Thomas Wolf, GPL) on openFrameworks 0.12.1 with an ofxImGui interface. It was assembled on 2026-12-12 from:

- `df2488b`: the working port (oF 0.12.1, Kinect v1 model 1473 streaming, calibration, ImGui interface, addon patches, PATCHES.md)
- `d11a958`: outlier inpainting enabled by default (fixes spike artifacts in the depth mesh)
- `fe77090`: the Kinect driver stack (libfreenect 0.7.5, libusb 1.0.30, `tools/drivers/`, `docs/DRIVER_TEST.md`)

It deliberately contains no ecosystem code: no vegetation or succession model, no hydrology, no Critters, no mycelium, no sonic/puck layer and no Spout. Those remain on other branches and will return as microworlds. Do not reintroduce them or design around them. Magic Sand's original game modes (vehicles, boids, map game) are part of the port.

## Repository rules

- Do not create branches. At the end of each step, commit and push to ss/toolkit-app-imgui193. Never add Co-Authored-By or Claude-Session lines.
- Fix root causes. Derive changes from the source material (upstream code, papers, reference apps), not from stacked workarounds.
- Reference projects (2026-12-15; superseded for Tidemote on 2026-12-18, see the entry "the microworld is Tidemote": Tidemote itself now lives in `microworld/`, and Shelby handles licensing). Tidemote (github.com/thallada/tidemote, GPL-3.0) may be read to understand its techniques for matter motion and dispersion, grain drawing and sparkle, the darkfield optical pass, the water surface and caustic light, and look calibration. It is cloned outside this repository; none of its files are committed. SILT's code is written in its own structure, names and GLSL: nothing is translated or ported line by line, and no constants or functions are copied. If a part of SILT ends up closely following Tidemote's code, stop and report before committing (the user then decides between a rewrite and relicensing SILT under GPL v3 with Tidemote's notice). Other artificial-life and particle projects (ALIEN, Particle Life implementations) stay unread.

## Kinect driver stack

Upstream libfreenect v0.7.5 + libusb (1.0.30 via vcpkg 2026.10.16 on Windows; distro package on Linux), built by `tools/drivers/build_libfreenect_{windows.ps1,linux.sh}`; camera sub-device only (`OFXKINECT_OPEN_MOTOR`, `KinectDriver.props`). The 0.9.3 transplant is kept as a fallback (`_addon_patches/fallback-libfreenect-0.9.3/`, `KinectDriverStack=fallback`). No platform counts as working until `docs/DRIVER_TEST.md` records a pass.

- Windows: depth streams on this stack (2026-11-07, Release x64, v143-built libs, libusbK driver via Zadig). RUN! did not load the saved calibration (uninvestigated); the user recalibrates at the start of each session.
- Linux: compiles, links and initialises; the project needs the C++17-shim and ofxCv fixes on GCC (see `docs/DEVLOG.md`).

## SILT interface (branch `ss/toolkit-app-imgui193`; 2026-12-13, redesigned 2026-12-14)

Built on the ofxImGui pin of step 1 (jvcleave/ofxImGui `develop` `45935a4`, Dear ImGui 1.93.0, FreeType loader; see `PATCHES.md` sections 1-2). SILT has its own visual identity; it does not reproduce another application's theme or widgets.

- Rename. Window title "SILT " + `SiltVersion` ("0.1.0", `src/main.cpp`, replaces `MagicSandVersion`). Executable `SILT` (Release) and `SILT_d` (Debug): `TargetName` in the `.vcxproj`; `APPNAME = SILT` in `config.make` (the oF makefile adds `_debug` for Linux Debug builds). `icon.rc` is unchanged and names `icon.ico` (Release) and `icon_debug.ico` (Debug; still the Magic Sand icon). Magic Sand and SARndbox copyright headers and `COPYING` are kept; README line 1 states the fork and the licence.
- Colour tokens (`SiltStyle::Token`, `src/Gui/SiltStyle.h`), sampled from SILT's microcosm output and its microcosm palette:

  | Token | Hex | Main uses |
  |-------|-----|-----------|
  | Background | `#0b0a0e` | window background, matrix cells at 0 |
  | Panel | `#15121b` | title bars, menu bar, popups, tabs, table headers |
  | Raised | `#1e1a26` | buttons, frames, active title bar |
  | Line | `#2e2838` | borders, separators, scrollbar grab, resize grip |
  | Text | `#ece4ea` | text, hovered matrix cell outline |
  | Text dim | `#9a8f9e` | disabled text |
  | Accent | `#7bc491` | check marks, slider grabs, selection, focus (nav cursor), links; status OK; positive matrix values |
  | Accent secondary | `#7c5978` | headers, selected tabs, hovered separators and grips |
  | Warning | `#c9a14a` | status warning and in-progress |
  | Danger | `#d16f8e` | status error; negative matrix values |

  Every `ImGuiCol_*` slot is a token or a shade derived from tokens in `SiltStyle.cpp` (`SiltStyle::mix`): hover lifts a surface 8 % towards Text, active tints it 30 % towards Accent; headers and selected tabs use Accent secondary deepened 45 % towards Background at rest, 20 % when hovered, full strength when active. Roundings: window 10, child and popup 8, frame, grab, scrollbar and tab 6; all sizes are scaled by the main window's content scale (`glfwGetWindowContentScale`, `ImGuiStyle::ScaleAllSizes`).
- Status colours. `SiltStyle::Status` {Ok, Warning, Error} maps to Accent, Warning and Danger (`statusColor`, `statusText`). The Status window uses them for every line; calibration step messages carry their status (`KinectProjector::setCalibrationText`): failures are Error, success messages Ok, every in-progress or aborted step Warning.
- Fonts. `bin/data/fonts/`: Droid Sans (Apache 2.0, `DroidSans-LICENSE.txt`) at 16 px x scale, with Font Awesome 5 Free Solid 5.10.1 (SIL OFL 1.1, `FontAwesome-OFL-1.1.txt`, `FontAwesome-LICENSE.txt`) merged with `ImGuiFreeTypeLoaderFlags_LightHinting`, loaded through `gui.addFont()`; provenance in `bin/data/fonts/README.md`. `src/Gui/IconsFontAwesome5.h` comes from juliettef/IconFontCppHeaders (zlib).
- Windows. `src/Gui/SiltWindow.{h,cpp}`: `SiltWindow::begin()` sets the background to 90 % (95 % maximized) of `style.Alpha` before `ImGui::Begin`; every tool window goes through it. Open state persists in a `[SiltWindows]` section of `bin/data/settings/imgui.ini` (positions and sizes through ImGui's own `[Window]` sections). The "Magic Sand" panel is now the "Sandbox" window; "Status" is unchanged. Both get a first-use size computed from their content (`ImGuiCond_FirstUseEver`) and stay resizable; a saved ini entry takes precedence. Main menu bar: SILT (About, Quit), Sandbox (RUN!, calibration and ROI actions, reset sea level), Windows (toggles). The sandbox view fills the main window, aspect preserved (letterboxed), replacing the fixed `mainWindowROI`; mouse input reaches the sandbox only when ImGui does not want it. The projector window has no ImGui context and is unchanged.
- Matrix editor. `src/Gui/SiltMatrixEditor.{h,cpp}`, written from SILT's own specification: an N x N grid of values in [-1, 1] with a species colour marker per row (left) and column (top); cell colour blends from Background towards Accent (positive) or Danger (negative) in proportion to |value|, with a 1 px gap between cells; the hovered cell gets a Text outline and a tooltip; left click +step, right click -step (default 0.1, clamped), middle click 0. It owns no data (getter and setter callbacks) and returns the hovered cell. `src/Gui/SiltStylePreview.{h,cpp}` (Windows > Style preview) shows every themed control, the status colours and a 6 x 6 matrix; it is the visual reference for the theme.

## 2026-12-14: status of `ss/toolkit-app-imgui193`

- Step 1 (ofxImGui `45935a4`, Dear ImGui 1.93.0) is accepted on the Windows desktop: build, panels, input, projector window and layout persistence. The rig checks (calibration, RUN!, the calibration popups) are pending because no Kinect was available. The SILT interface (above) has the same rig checks pending.
- Windows build settings (`PATCHES.md`, section 5): OpenCV is linked by pattern (`opencv_*.lib` per configuration), because the current openFrameworks 0.12.1 download ships OpenCV 4.14.0 instead of 4.11.0; `PlatformToolset` is `v145` (Visual Studio 2026), because its prebuilt libraries (OpenCV 4.14.0, FreeImage) need the v145 standard library. Do not revert either. Rebuild the driver libraries with `tools/drivers/build_libfreenect_windows.ps1` after a toolset change.
- Settings files. Shipped defaults are tracked in `bin/data/settings/defaults/` (`calibration.xml`, `kinectProjectorSettings.xml`, `sandSurfaceRendererSettings.xml`). `SiltSettings::installDefaults()` (`src/Settings/`), called first in `ofApp::setup()`, copies each missing one to `bin/data/settings/` (gitignored by `bin/data/settings/*.xml`); the app reads and writes only those copies. `mapGame/ReferenceData/MapReferenceSettings.xml` stays where it is: its writer (`CReferenceMapHandler::WriteToFile`) is never called. The colour-map save is commented out, and `HeightColorMap.xml` is only created when missing.
- The stale root `imgui.ini` was removed; ImGui state lives in `bin/data/settings/imgui.ini` (gitignored).

## 2026-12-14: tide-pool microworld, concept 0 (OpenGL 4.3)

- Both windows run on an OpenGL 4.3 core context (`src/main.cpp`, `setGLVersion(4, 3)`; projector shares the main context), because the microworlds' particle engines are compute shaders. openFrameworks therefore uses its programmable renderer; `SandSurfaceRenderer` loads Magic Sand's `shadersGL3` (equivalent to `shadersGL2`, unchanged); ofxImGui uses its OpenGL 3 backend. `ofApp::setup()` logs GL version, GLSL version, vendor and renderer. Details: `PATCHES.md`, section 6.
- Verified on Linux (Mesa 25.2.8 llvmpipe, which reports 4.5 core): setup-mode projector window pixel-identical to the 2.1 build; main window identical except the live FPS digits and two anti-aliased edge pixels that differ by one level.
- Wide lines: openFrameworks' programmable renderer draws them as geometry (its default line shaders expand a triangle mesh to `ofSetLineWidth`'s width; `glLineWidth` is not used), so they stay wide under 4.3. Every wide-line call site goes through `ofSetLineWidth` and an openFrameworks draw call (no `glLineWidth`, no line-mode meshes). Measured against 2.1: ROI outline (4 px) and boid centre line (3 px) the same width; lines at an angle are the nominal width under 4.3 but were w cos(a) under 2.1, so the map contour and curved outlines are slightly heavier where diagonal; corners are mitered (`PATCHES.md`, section 6). In `PATCHES.md`, cite this branch's commits by subject, not hash: the history is rewritten from time to time.
- Pending on the rig: RUN! and the running sandbox render (elevation and height-map shaders) under 4.3.

## 2026-12-14: tide-pool microworld, concept 1 (water on a terrain)

- Design. SILT's first microworld is a tide pool sculpted by the participant: one particle engine in which everything is a particle of some element (water now; silt and bonding organic particles in later concepts). The rule for the whole microworld: only the physics and the chemistry are explicit; everything else must emerge. No code may describe organisms, species or behaviours. Concept 1 contains water only; it is SILT's own and does not bring back the hydrology of other branches.
- Interface (`src/Microworlds/Microworld.h`): `setup(domainMm)`, `setTerrain(heightMm)`, `update(dtSeconds)`, `draw(targetPx)`, `drawGui()`, `reset()`, `name()`. Units are millimetres and seconds. `Microworlds::DefaultDomainMm` is 1000 x 625 mm (16:10) until the rig's measured footprint replaces it; the domain is a closed box (walls, no wrap). Heights stay in `Microworlds::MinHeightMm`..`MaxHeightMm` (0 to 300 mm).
- Test terrain (`src/Microworlds/TestTerrain.{h,cpp}`): analytic height field on a 2 mm grid (500 x 313 texels, `GL_R32F`): slope of 10 % from 170 mm at the left edge; Gaussian mound (+80 mm, sigma 85 mm) at (0.32, 0.27) of the domain; hollow (1 - (r/R)^2)^2, 85 mm deep, R = 140 mm, at (0.76, 0.67); channel 22 mm deep (Gaussian, sigma 10 mm) along a polyline from (0.07, 0.75) into the hollow; clamped to 0..300 mm. The emitter sits at the channel head, pointing down the channel. A later concept passes the calibrated Kinect elevation through the same `setTerrain()`.
- SPH formulation (`src/Microworlds/TidePool.{h,cpp}`, `bin/data/shaders/microworlds/tidepool/`). Particles carry position, velocity, mass (m = 1), density and pressure; the plane holds the water's footprint, so density stands for depth.
  - Kernels, support radius h, normalised over the disc (2D constants): density uses Poly6, W(r) = 4 / (pi h^8) (h^2 - r^2)^3; pressure and viscosity use the Spiky gradient, W(r) = 10 / (pi h^5) (h - r)^3, grad W = -30 / (pi h^5) (h - r)^2 r/|r|. The 3D constants (315 / (64 pi h^9), 15 / (pi h^6)) do not apply.
  - Density rho_i = sum_j m_j W(|x_ij|), self term included. Equation of state p = k max(0, rho - rho0): no tension. Sound speed c = sqrt(k).
  - Pressure acceleration, symmetric (momentum-conserving): -sum_j m_j (p_i / rho_i^2 + p_j / rho_j^2) grad W_ij.
  - Viscosity (Morris et al. 1997 form of the Laplacian, kinematic nu): sum_j m_j nu (1/rho_i + 1/rho_j) (x_ij . grad W_ij) / (|x_ij|^2 + 0.01 h^2) v_ij.
  - Terrain gravity: a = -g grad(H), the bed-slope term of the shallow-water equations, with grad(H) by central differences over one texel of the bilinearly sampled height texture. It is the gradient of the potential g H, so it does no net work around a closed path and a pool can come to rest; in equilibrium k ln(rho) + g H is constant across a pool, so its level and extent follow from the physics. The first specification, a = -g grad(H) / sqrt(1 + |grad(H)|^2), was replaced on 2026-12-14: that field is not a gradient (its curl, grad f x grad H, is non-zero where the slope's magnitude changes along a contour) and kept a steady circulation of about 10 mm/s mean where the channel meets the hollow's rim.
  - Bed friction: a = -mu v, a physical term, a linear simplification of the friction of the sand bed on a thin water layer (exposed in the window, default 3 /s). It sets how fast runoff flows (terminal speed g |grad H| / mu) and how quickly a pool calms. Pools also settle without it (mu = 0), through viscosity alone and more slowly.
  - Walls: repulsion n (k / h) (1 - d/h)^2 within d < h of each domain edge; positions are then confined to the box with the outward velocity removed, so no particle leaves it.
  - Defaults: h = 8 mm, rho0 = 1/9 per mm^2 (3 mm spacing), k = 1e6 mm^2/s^2 (c = 1000 mm/s, close to the shallow-water wave speed sqrt(g d) for d of about 100 mm), nu = 100 mm^2/s, g = 9810 mm/s^2, mu = 3 /s; emitter 2000 particles/s; rain 5000; cap 50000 (storage 200000).
- Time stepping. Each `update()` advances a fixed 1/60 s of simulated time in n equal substeps of semi-implicit Euler (v += a dt, x += v dt). n = ceil((1/60 s) / dt_max), dt_max = min(0.4 h / (c + v_max), 0.125 h^2 / nu, 0.25 sqrt(h / (g max(1, s_max) + k/h))), with v_max and s_max (the steepest |grad H| under any particle) from the previous frame; the terrain force g |grad H| grows with slope, so the bound follows it. Cap 40 substeps; at the cap the substep stays at dt_max and the frame covers less than 1/60 s (slow motion, shown in the window) instead of going unstable. With the defaults: 1.85 ms and 9 substeps at rest (body-force limit), 1.28 to 1.67 ms and 10 to 13 substeps while the channel runs.
- GPU. Particles live in shader storage buffers; every substep is eight compute passes: clear cells, count (atomic rank), prefix sum (one 1024-invocation workgroup), scatter, sort each cell's indices, gather into cell order, density, forces and integration. Grid cell size h, so a particle reads its 3 x 3 cells only. Sorting within cells makes the particle order, and every floating-point summation order, independent of atomic scheduling: with the fixed seed (1), a reset reproduces the run bit for bit (particle-buffer hash equal 100 frames after start and after reset). Emission jitter uses the top 24 bits of `std::mt19937`, not `std::uniform_real_distribution`, so it is the same on MSVC and libstdc++.
- Two windows, one share group. Buffers, textures and programs are shared with the projector context, vertex array objects are not, so the point renderer keeps one VAO per window. Writes made in the main context are fenced (`glFenceSync` + `glFlush` after the simulation and after rain); the projector waits on the fence and re-specifies its attribute pointers before drawing, as OpenGL requires for shared objects changed in another context.
- Rendering (placeholder): soft round points of 2 x spacing, Accent `#7bc491` times 0.6 rho/rho0, blended with `GL_MAX`. Projector: water only on black. Main window: over a dim grey shading of the height (`shaders/microworlds/terrainGrey.*`), the domain letterboxed in the window.
- App integration. While no Kinect is open and the application state is setup (`KinectProjector::isKinectOpened()`, new), `ofApp` updates the tide pool on the test terrain and draws it in place of the empty sandbox view and of the white setup image on the projector. Calibrated and running: unchanged. "Microworld" window (Windows menu): name, pause/play, reset, step (one substep, while paused), emitter on/off and rate, rain and burst size, drain, particle cap, h, rest density, stiffness, viscosity, g, bed friction, particle count, frame time, GPU simulation time (timer query), timestep, substeps per frame, mean and maximum speed, maximum density, simulated time.
- GPU frame timer (`src/Diagnostics/GpuFrameTimer.{h,cpp}`, 2026-12-15). The CPU frame interval is held at the refresh rate by vsync, so it cannot show a frame's cost. The timer measures the GPU time of the whole frame: in the main context, two `GL_TIMESTAMP` queries from the start of `ofApp::update()` (simulation included) to the end of the main window's draw (ImGui included); in the projector context, a `GL_TIME_ELAPSED` query around its draw. Query objects are not shared between contexts, so each window creates and uses its own. Results are read four frames later, so the timer never waits for the GPU. The Microworld window's Performance section shows the frame interval, the GPU simulation time (its own line) and the GPU frame time with its split between the two windows. Buffer swaps and the clear that openFrameworks issues before each window's draw are outside the measured span.
- References (verify before citing in the thesis): J. J. Monaghan, "Smoothed particle hydrodynamics", Annu. Rev. Astron. Astrophys. 30 (1992) 543-574, and Rep. Prog. Phys. 68 (2005) 1703-1759; M. Muller, D. Charypar, M. Gross, "Particle-based fluid simulation for interactive applications", Proc. ACM SIGGRAPH/Eurographics Symposium on Computer Animation (2003) 154-159; J. P. Morris, P. J. Fox, Y. Zhu, "Modeling low Reynolds number incompressible flows using SPH", J. Comput. Phys. 136 (1997) 214-226.
- Status (Linux, llvmpipe, no GPU): water runs down the channel, pools in the hollow from its lowest point and widens; overflow runs down the slope and collects along the right (lowest) wall; pause, step, reset and drain work; reset reproduces a run bit for bit. Item 3 with a = -g grad(H): emitter on for about 9 s of simulated time (16066 particles), then off; the channel drains completely and the mean speed falls from 130 mm/s (t = 8 s, emitter on) to 37 mm/s at 10 s, 4.4 mm/s at 12 s and 0.72 mm/s at 16 s, then stays between 0.5 and 0.8 mm/s up to 30 s; at most 3 of the 16066 particles exceed 50 mm/s at any time, single particles at the free edge on the hollow's rim and in the domain's corners. Pending on Windows: acceptance of concept 1, including the GPU frame time at 50000 particles (the "GPU frame" line) (on llvmpipe, 4 cores, the simulation takes about 150 ms per frame). Concept 1b (darkfield renderer) starts only after that acceptance.

## 2026-12-15: tide-pool microworld, concept 2 (silt)

- Element. Silt is the second element. Each silt particle stands for a small cluster of grains and carries position, velocity, a state (suspended or deposited, bit `StateDeposited` of `flags`) and a turbulent drift velocity. The particle layout is shared by all elements: 56 bytes in std430 (`common.glsl`, mirrored by `TidePool::Particle` with a `static_assert`), with the element in bits 0-7 of `flags`. Silt uses the same neighbour grid as water. Each cell is ordered by (element, index), water first, so the water passes stop at a cell's first non-water particle instead of scanning past the grains.
- Local water. At each grain the water is interpolated with the Poly6 kernel and normalised (Shepard): phi = sum_water (m_j / rho_j) W_ij, u = sum_water (m_j / rho_j) W_ij v_j / phi. A grain is under water when phi > 0.5 (`WetFraction`); the local water speed is |u| there and 0 on dry sand.
- Transport (suspended). Response-time drag towards the water velocity, dv/dt = (u - v) / tau + a_contact, integrated exactly over the substep (v relaxes to u + tau a_contact with factor exp(-dt / tau)); tau = 0.05 s.
- Turbulent dispersion (changed on 2026-12-15 from a random displacement per substep). Grains move with dx/dt = v + w, where the drift w is an Ornstein-Uhlenbeck process with correlation time T (starting value 0.5 s, see "Provenance of starting values"): dw = -w / T dt + sigma sqrt(2 / T) dW, with variance sigma^2 per component. Taylor's result for a stationary random velocity gives the mean-square displacement per component <x^2> = 2 sigma^2 T (t - T (1 - e^(-t/T))): for t >> T it grows as 2 (sigma^2 T) t, diffusion with K = sigma^2 T, and for t << T as sigma^2 t^2, straight motion at a continuous velocity. Choosing sigma^2 = K / T therefore keeps the long-time spreading at the eddy diffusivity K while making the velocity continuous. The reason for the change: a random displacement sqrt(2 K dt) per substep has an apparent velocity of order sqrt(2 K / dt), which grows as the substep shrinks (9 to 15 substeps a frame) and showed as frame-to-frame jitter. K = diffusion max(|u|, u_floor) h: the amplitude grows with the local water speed, with a floor u_floor (default 2 mm/s) in still water; diffusion = 0.05. The update is exact for any step: w <- w e^(-dt/T) + sigma sqrt(1 - e^(-2 dt/T)) xi, xi standard normal from a counter-based hash of (grain id, substep index), so runs stay reproducible. The free surface is a no-flux boundary of the dispersion: in the surface layer (phi < 0.9, `SurfaceLayer`) the outward component of w (along -grad phi) is reflected. Without this boundary, the dispersion carried grains across the free surface onto the dry banks, where they deposited in lines along the channel. w is zero while a grain is deposited and grows again within about T after it is picked up.
- Deposition. A suspended grain deposits when it is on dry sand, or when the local water speed has stayed below the deposition threshold u_d (default 15 mm/s) for the settling time (default 0.5 s). A deposited grain does not move.
- Erosion and cohesion. A deposited grain under water is suspended again when |u| > u_e + cohesion n_c, where u_e is the erosion threshold (default 60 mm/s), n_c the number of deposited grains within the contact distance and cohesion = 5 mm/s per contact. u_e > u_d is enforced in the interface. The gap between the two thresholds is a hysteresis, a simplified speed-based form of the threshold of motion in sediment transport (Shields criterion): a deposit is stable in slow water and is picked up only by clearly faster flow. Cohesion raises the threshold inside a deposit more than at its edge, so a deposit erodes from its edges rather than all at once.
- Contacts. A suspended grain is pushed out of overlap with any grain within the contact distance d_c (default 1.5 mm): a = (d_c - r) / tau^2 r/|r|.
- Coupling. One-way: water moves silt, silt does not act on the water. This is a known simplification; sediment does not yet load, slow or dam the flow.
- Sources and controls. The inflow emitter carries silt: a share (default 10 %) of the emitted particles are suspended grains, with separate caps for water and silt (default 50000 each, storage up to 100000 each). "Scatter silt" sprinkles deposited grains evenly (stratified) over the domain. Drain removes water only. Silt section of the Microworld window: silt fraction, scatter silt and its count, silt cap, u_d, u_e, settling time, tau, diffusion, drift correlation time, drift floor speed, cohesion, and the suspended and deposited counts.
- Rendering (placeholder until concept 2b): grey soft points over the water placeholder, 0.75 for suspended and 0.5 for deposited grains.
- References (verify before citing in the thesis): A. Shields, "Anwendung der Aehnlichkeitsmechanik und der Turbulenzforschung auf die Geschiebebewegung", Mitteilungen der Preussischen Versuchsanstalt fuer Wasserbau und Schiffbau 26, Berlin (1936), for the threshold of motion; the response-time (Stokes) drag form dv/dt = (u - v)/tau, e.g. M. R. Maxey and J. J. Riley, "Equation of motion for a small rigid sphere in a nonuniform flow", Phys. Fluids 26 (1983) 883-889; G. E. Uhlenbeck and L. S. Ornstein, "On the theory of the Brownian motion", Phys. Rev. 36 (1930) 823-841, for the drift process; G. I. Taylor, "Diffusion by continuous movements", Proc. London Math. Soc. s2-20 (1922) 196-212, for the displacement variance of a correlated random velocity; and its use as a Langevin model of turbulent dispersion, e.g. S. B. Pope, Turbulent Flows, Cambridge University Press (2000), ch. 12.
- Status (2026-12-15; Linux, llvmpipe on 4 CPU cores, no GPU; emitter 2000 particles/s with 30 % silt unless stated):
  - Plumes (acceptance 1): passes. Grains travel down the channel with the water, and the jet entering the hollow spreads into a widening plume across the pool and into the overflow along the right wall.
  - Fan and pool floor (acceptance 2): partial. While the inflow runs, the jet keeps its speed across the hollow and over its far rim, so the water falls below u_d at the pool's flanks (the rims above and below the jet) and in the overflow, not at the mouth; deposits form there and no distinct fan forms at the mouth. After the emitter stops, all suspended silt settles on the pool floor and in the overflow within about 4 s (t = 11.65 s off; 0 suspended, 6990 deposited at t = 18 s). Nothing places silt: both patterns come from the thresholds alone.
  - Re-erosion (acceptance 3): passes. With the pool settled and all silt deposited, raising the emitter rate to 8000 particles/s suspends 5216 of the 6990 deposited grains within about 2.5 s, along the channel, through the pool and in the overflow.
  - Dry sand (acceptance 4): passes. 50000 grains scattered with no water stay deposited, with bit-identical positions, from t = 3.3 s to 10 s.
  - Reproducibility: a reset reproduces the run with silt bit for bit (particle-buffer hash 100 frames after the start of a launch equals the hash 100 frames after a reset with the same settings).
  - GPU time (acceptance 5), simulation only, mean of the last 8 samples: 50000 water, 187 to 207 ms per frame; 50000 water and 50000 silt, 471 ms per frame, so silt adds about 265 to 285 ms on llvmpipe. Before cells were ordered water first, the combination took 719 ms. The remaining cost is the silt pass itself, which reads all water and silt in its 3 x 3 cells. llvmpipe runs compute shaders on the CPU; the figure on a discrete GPU must be measured on Windows ("GPU simulation" with and without "Scatter silt" at 50000).

## 2026-12-15: tide-pool microworld, concept 2b (darkfield renderer; dropped the same day, see concept 3)

- Dropped by the direction change of 2026-12-15 (concept 3): the participant now sees cells, not water. Removed: the water-depth and surface fields, caustic light, shoreline, silt chips and sparkle, the rim and fringe optics, the AgX tone curve and `tools/agx_fit.py`. Kept: the HDR scene buffer, the quarter-resolution glow (now the cells' halo), the per-pass GPU timestamps and the Oklab measurement. The record below describes the dropped renderer.

- Scope. Replaces all placeholder rendering of concepts 1 and 2 (`tidepool/particles.*` and `tidepool/silt.*` removed). Clear water is not drawn: it scatters no light. A pool is seen only through its shoreline and the silt it carries, lit by the light its surface focuses.
- Architecture. Two stages. (1) The scene: what scatters light is drawn additively into a per-window RGBA16F scene buffer (`TidePoolLook`, tide-pool specific). (2) The optics: a full-screen pass turns any scene into the darkfield image, then glow, tone curve and grade (`Darkfield`, generic; it knows nothing of water or silt, so later elements reuse it unchanged). FBOs are per context; the fields are textures computed once per frame in the main context and shared with the projector window after the existing fence.
- Fields (main context, texel 2 mm, `TidePoolLook::FieldTexelMm`). Water particles are splatted with the Poly6 kernel into a depth field R = sum m_j W / rho_0 (the SPH density as a fraction of rest density) and a momentum field; non-water particles are not splatted. R is blurred with a separable Gaussian (radius `meanRadiusMm`, 12 mm) to its local mean.
- Water surface (`surface.frag`). h_s = depthScale (R - mean R) + ripple (|u| / rippleSpeed) N(x, t) + waves W(x, t). N is a two-octave value noise (6 mm and 3 mm cells) drifting with time, so moving water is rougher; W is an optional sum of five low-amplitude travelling waves (wavelengths 12 to 40 mm, periods 2.5 to 6 s; chosen for a slow shimmer, not derived from a dispersion relation), gated by a toggle (default on). Both are confined to wet areas, wet = smoothstep(level, level + 0.4, R).
- Caustic light (`caustic.frag`). I = clamp(1 / (1 + k lap(h_s)), I_min, I_max), with the Laplacian from four taps on the field grid, k = 30 mm, I_min 0.25, I_max 3; the denominator is bounded below by 1 / I_max so it never changes sign. Toward the dry shore I eases to the incident light 1 by the wet weight. Rationale: for a gently curved refracting surface the irradiance at depth follows the Jacobian of the refraction map, which to first order in the surface slope is 1 - k lap(h_s) (the transport-of-intensity form); writing it as 1 / (1 + k lap h_s) keeps it positive where the first-order form would go negative. The field only multiplies the grains' light; it is never drawn by itself.
- Shoreline (`shoreline.frag`). A thin line of scattering where R crosses `shoreLevel` (0.35): the distance to the level set in pixels, (R - level) / |grad R| times pixels per mm, through a Gaussian of full width `shoreWidthMm` (1 mm), at most 2 projector pixels wide at the default domain, tint near white and slightly cool. It is part of the scene, so the optics treat it like any other boundary.
- Grains (`grain.vert/.frag`). Each grain is one point sprite, sized from the contact distance (1.5 mm) in pixels.
  - Resolved (radius above 2 px): a chip, a pyramid over n = 4 to 7 corners (per-grain hash) at radii 0.8 to 1.15, with an off-centre apex at height 0.3 to 0.6; the fragment finds its facet by the apex wedge it lies in and perturbs the outline with two angular sines. Each facet is shaded against one scene-wide light direction: albedo max(N.L, 0) + glint (N.H)^24 + spark (N.H)^160. This gives a lit face, a darker face and a narrow highlight.
  - Unresolved (radius below 1 px): a Gaussian point of fixed width (sigma 0.6 px) whose amplitude is the chip's total shaded energy divided by 2 pi sigma^2, so its summed light is independent of its sub-pixel position and does not flicker as it crosses the pixel grid. Between 1 and 2 px the two blend.
  - Sparkle: a share of grains (`sparkShare`, 30 %) rock, their facet normals tilted by a slow two-axis oscillation with a per-grain phase and period (`rockSuspendedS` 1.8 s, `rockDepositedS` 5 s). When a facet passes through the mirror direction of the light the (N.H)^160 term flashes. Every term is multiplied by the caustic light at the grain, so ripples move the glitter.
  - `sparkGain` = 8: a full flash peaks at about ten times a grain's mean diffuse light (about 0.8), which keeps the 99th percentile of lightness below 0.95 after the tone curve (see the calibration below).
  - Tint: SILT's Warning token `#c9a14a` (ochre), linearised and normalised to a brightest channel of 1. A neutral tint left the brightest pixels at chroma 0.004, because the AgX inset desaturates highlights; the token restores chroma near the 0.07 target.
- Optics (`darkfield/optics.frag`). Four taps at distance r = `tapMm` (0.8 mm, 1.0 px on the projector at 1280 px per 1000 mm and 2.3 px in a 2880 px main window).
  - Rims: R = max(Y(s), 0) with s = c - mean of the taps (the positive high-pass, see "Techniques Used"); added nearly white and slightly cool, never subtracted, so the darker side of an edge receives nothing.
  - Points: q = clamp(min_k d_k / max_k d_k, 0, 1). Rims and fringes are weighted by 1 - q. In addition an extent test X = smoothstep(0.3, 0.7, max_k min(Y(c + 3 e_k), Y(c + 6 e_k)) / Y(c)) requires the structure to continue at 3 and 6 px in some direction; clusters of separate grains 5 px across otherwise produced rings.
  - Fringes: yellow-green inside (where the rim is), purple outside (from the neighbours' rim weight, only where the pixel is darker than its taps), both faint (`fringeGain` 0.25).
  - Resolution fade: edge effects scale by clamp((pixels per mm - 1.5) / 1.5, 0, 1).
  - Glow: a bright pass (brightest channel above `glowThreshold`) at a quarter of the resolution, blurred with sigma = `glowRadiusMm` (3 mm) in pixels, added as halation (warm, 0.12) and veiling flare (neutral, 0.05).
  - Tone curve: AgX inset matrix and log2 allocation over [-12.47393, 4.026069] EV from Sobotka's definition, then SILT's own degree-7 polynomial fit of Sobotka's `AgX_Default_Contrast.spi1d` (no constant term, maximum error 0.0028; `tools/agx_fit.py`, which downloads the LUT from Sobotka's repository at commit a66ad4b1e74952531d95634d60fe25de0025462e; the LUT is not stored in SILT because that repository declares no licence). The output is display encoded; there is no outset matrix.
  - Grade: subtract the black level (0.004) and clamp at 0, so the black field is exactly 0; then a contrast power (1.05).
- Units. All radii are millimetres converted with the current pixels per millimetre, so the look is the same in both windows and at any size; only the fixed sigma of unresolved points (0.6 px) is in pixels, by design.
- Interface. "Rendering" section of the Microworld window: surface, caustic, shoreline, grain and optics strengths and radii, grain colour, wave toggle, terrain toggle (main window only), "Measure look" with its results, and per-pass timings for each window.
- Measure look. Reads the projector image back, decodes it with a 2.2 exponent, converts it to Oklab (Ottosson's matrices) and reports the background lightness (median of all pixels), the 90th and 99th percentiles of lightness among lit pixels (L > 0.02), the median chroma of the brightest 10 % of lit pixels and the share of exactly black pixels; it also reports the caustic light under water.
- Calibration (Linux, llvmpipe; settled pool, 30 % silt in the inflow plus 3000 scattered grains, emitter off for 220 frames before measuring; projector 1600 x 800, target 1280 x 800): background L 0; p90 0.640 (target 0.55 to 0.8); p99 0.820 (up to 0.95); chroma of the brightest 10 % 0.077 (about 0.07); 94.0 % of pixels exactly black. Caustic light under water: mean 1.24, standard deviation 0.77, range 0.25 to 3. The same values with `sparkGain` 6 and 8: at the moment of measurement few grains are in a flash.
- Temporal check: two projector frames 4 s apart over a settled pool differ by more than 0.15 in lightness at 587 lit pixels (29 above 0.3) in the pool and 130 on dry sand, so ripple light and sparkle animate the pool while dry deposits are calmer.
- Main against projector: mean display-linear light over the pool 0.0255 (main) against 0.0290 (projector), ratio 0.88; the remaining difference is the resolution fade of the edge effects, which are fully on in the 2.88 px/mm main window and off at 1.28 px/mm on the projector.
- Cost (llvmpipe, 4 CPU cores; GPU timestamp queries per pass): projector at 1280 x 800, 61.8 ms (scene 11.3, glow 4.0, optics 46.5), plus fields 30.8 ms once per frame; main window at 2880 x 1800, 240 ms (scene 55.2, glow 26.5, optics 158.6). The 4 ms budget must be checked on a GPU (Windows): the Rendering section shows the same split.
- Resemblance to SILT (safeguard 5: implemented from the specification and "Techniques Used" without reopening the clone, then compared). Shared, through the specification: the 30 % sparkle share and 4 to 7 chip sides (starting values, see "Provenance"). Similar techniques, SILT's own form: outline wander as a sum of two angular sines (SILT 0.05 sin 3a + 0.035 sin 5a on the edge distance; SILT 0.12 sin 2a + 0.06 sin 5a on the radius); rocking applied as a tilt of the facet normals; a four-tap high-pass with rims max(hp, 0) mixed toward luminance times a cool tint (SILT mixes 0.7 and only adds; SILT mixes 0.35 and also dims the scene); fringe hues close to SILT's (SILT purple (0.45, 0.10, 0.85) and yellow-green (0.40, 0.55, 0); SILT (0.55, 0.12, 1.0) and (0.3, 0.55, 0)). Identical because both follow Sobotka: the AgX inset matrix and EV range. Changed after the comparison: `sparkGain` 6, equal to SILT's flash constant, is now 8 with its own basis. Not shared: the point measure, the extent test, the outside fringe from the neighbours' rim weight, pyramid facets from an off-centre apex, the energy-preserving Gaussian points, the caustic formula, per-vertex corner radii, the hash and the polynomial AgX fit. Decision (2026-12-15): the user accepted these items as they stand and approved the commit.
- References [verify a darkfield-optics reference, a caustics reference and the AgX reference before citing in the thesis]: D. B. Murphy and M. W. Davidson, Fundamentals of Light Microscopy and Electronic Imaging, 2nd ed., Wiley-Blackwell (2012), chapter on darkfield microscopy; M. R. Teague, "Deterministic phase retrieval: a Green's function solution", J. Opt. Soc. Am. 73 (1983) 1434-1441, for the transport-of-intensity form of the caustic light; M. V. Berry and C. Upstill, "Catastrophe optics: morphologies of caustics and their diffraction patterns", Progress in Optics 18 (1980) 257-346; T. J. Sobotka, AgX (github.com/sobotka/AgX, commit a66ad4b); B. Ottosson, "A perceptual color space for image processing" (2020), for Oklab; C. Wellons, "Prospecting for hash functions" (2018), for the lowbias32 hash.

## 2026-12-15: direction change, and concept 3a (cells that move and cluster)

- Direction. SILT's look target is a population of living cells: a dark field covered in patches and mats of thousands of tiny cells, each a few pixels across, in vivid species colours, with soft, ragged patch edges. Patches are not drawn: they form from cells moving, dividing and sticking together. Water and silt stay in the simulation as the medium and the raw material and are hidden by default ("Show water", "Show silt" in the Rendering section). Only physics, chemistry and genetics are explicit; nothing draws or places patches, colonies or bodies.
- Element. Cells are the third element (`ElementCell` = 2) in the same particle engine and neighbour grid. The particle layout grew to 72 bytes (std430) with `species`, `energy`, `age` and `heading`. Storage: 400000 particles; caps up to 100000 water, 250000 silt, 250000 cells. Each grid cell is ordered water, silt, cells, and every pass reads only the elements it needs (since the performance fix below, the grid is a counting sort over (grid cell, element) bins).
- Species table (`species.glsl`, binding 8; `TidePool::Species`, 128 bytes; capacity 1024). Genome: colour as Oklab lightness, chroma and hue; radius (mm); surface and receptor vectors of 8 numbers each; motility (speed, heading persistence time); metabolism (photosynthesis, upkeep, division energy, lifespan; step 3b); adhesion (3d); mutation probability (3c); an alive flag for slot reuse (3c). In 3a the table is authoritative on the CPU and uploaded when it changes. A second, 1024 x 1 RGBA32F texture holds each species' linear sRGB colour and radius for drawing, so the vertex shader needs no storage buffer.
- Affinity. alpha_AB = clamp(receptor_A . surface_B, -1, 1): how strongly a cell of species A is drawn to a cell of species B. There is no interaction table; interactions follow from the genomes, and they need not be symmetric.
- Forces between cells i and j (`integrate.comp`, `integrateCell`), with contact distance d = R_i + R_j and band width w = min(bandWidth, h - d) (so the interaction stays inside the 3 x 3 grid neighbourhood):
  - contact, r < d: a_i += (d - r) / tau_c^2 r_hat (tau_c = 0.02 s);
  - affinity, d <= r < d + w: a_i -= A alpha_ij B((r - d) / w) r_hat, with B(x) = 16 x^2 (1 - x)^2, a band profile that vanishes with its slope at both ends and peaks at 1 in the middle (SILT's own choice); A = 150 mm/s^2, w = 4 mm.
- Motion of a cell. Water velocity u and wetness chi = smoothstep(0.3, 0.7, phi) from the Shepard sum phi, as for silt. Self-propulsion along a persistent random heading theta, d theta = sqrt(2 / T_p) dW (rotational diffusion, persistence time T_p), with the propulsion scaled so that a free cell swims at its species' speed s:
  dv/dt = chi (u - v) / tau + (chi / tau + mu) s e(theta) - mu v + a,
  integrated implicitly in the damping terms, v' = (v + dt (chi u / tau + (chi / tau + mu) s e + a)) / (1 + dt (chi / tau + mu)), then x += v' dt; tau = 0.1 s, mu = the bed friction (3 /s). Currents carry cells; on dry sand the bed damps them.
- Founders. Six species with the target image's dominant hues, Oklab (L, C, hue): lime (0.80, 0.17, 128 deg), magenta (0.62, 0.22, 335), lavender (0.72, 0.10, 300), sky blue (0.75, 0.11, 235), gold (0.80, 0.14, 85), pink (0.75, 0.12, 0); all inside the sRGB gamut. Radii 1.15, 1.10, 1.00, 1.00, 1.00, 1.00 mm: the low end of the 1 to 2 mm range, because 50000 discs of radius R cover 50000 pi R^2 of the 625000 mm^2 domain, 25 % at R = 1 mm, and the target's lit area is 22 %. Surface and receptor components N(0, 0.4^2) from the seeded generator; motility 1.5 mm/s with a 3 s persistence. Reset founds the six species and scatters 50000 cells (stratified, species uniformly at random).
- Editing an affinity (Species window, `SiltMatrixEditor`). To set alpha_AB to v, receptor_A moves along surface_B and surface_B along receptor_A by equal amounts t: r' = r + t s / |s|^2, s' = s + t r / |r|^2. The new product is d + 2t + c t^2 with d = r . s and c = d / (|r|^2 |s|^2), so t = (v - d) / (1 + sqrt(1 + c (v - d))); where that root does not exist, only the receptor moves, r' = r + (v - d) s / |s|^2. The edited entry is then exact; the other affinities in row A and column B change with it, which is what a genome-based table implies.
- Rendering (`TidePoolLook`, `cell.vert/.frag`). Each cell is a point sprite covering its disc (radius R in mm times pixels per mm, plus one pixel). The disc is shaded relative to its exact centre and averaged over a 3 x 3 grid of samples per pixel, so a disc 2 to 3 pixels across keeps its light as it moves: body = colour (1 + rim smoothstep(0.6, 1, rho)), rho = |p| / R, plus a speck speckGain exp(-|p - 0.4 R e|^2 / (2 sigma^2)) in the colour half-way to white, with a per-cell direction e and sigma = 0.22 R (at least 0.35 px). Scene light = cellGain (0.8) times that. Then `Darkfield`: a halo from the scene above 0.5 at a quarter of the resolution, blurred with sigma 2.5 mm and added at 0.06; a hue-preserving shoulder (above the knee 0.8 the brightest channel rolls off exponentially towards 1, all channels scaled alike); light below 0.003 pressed to black; display encoding with a 2.2 exponent. Water and silt, when shown, are plain dim points.
- Species window (Windows menu). The species sorted by count, with swatch, slot, count and radius, and the affinity matrix of the (up to) ten most common species: row = the species that is drawn, column = the species it is drawn to.
- Measure look, extended. Over the sandbox area of the projector image (the domain's rectangle, without the letterbox), in Oklab: lit share (L > 0.02), lightness median, 90th and 99th percentile of lit pixels, chroma median of lit pixels and of the brightest 10 %, background L, the share of exactly black pixels, and the chroma-weighted shares of named hue ranges among lit pixels with C > 0.02 (pink 350-30 deg, orange 30-70, gold 70-105, yellow-green 105-150, green-cyan 150-210, sky blue 210-265, lavender 265-315, magenta 315-350).
- Look targets (the user's target image, Oklab): lit area about 22 %; lit L median 0.61, p90 0.80, p99 0.87; lit chroma median 0.09, brightest 10 % 0.11; dominant hues yellow-green and magenta, then lavender, sky blue and gold; background black on the projector.
- Status of 3a (Linux, llvmpipe on 4 CPU cores; 50000 cells, no water, about 18 s of simulated time):
  - Sorting (acceptance 1): passes. From a uniform scatter, cells gather into patches with sky-blue cores, rings of pink, lavender, lime and magenta, and loose gold between them; nothing places them.
  - Editing (acceptance 2): passes. Setting gold to gold +1 and sky blue to sky blue -1 (the editor's path) gives gold-cored patches with pink and magenta around them, and sky blue loose; the baseline run with the same seed has sky-blue cores and loose gold.
  - Look, defaults: lit 38.2 % (22 %); lit L median 0.68 (0.61), p90 0.81 (0.80), p99 0.87 (0.87); chroma median 0.106 (0.09), brightest 10 % 0.106 (0.11); background L 0, 61.8 % of the sandbox area exactly black; hues magenta 31 %, yellow-green 23 %, gold 16 %, lavender 12 %, pink 9 %, sky blue 8 %. The lit share is above the target for two reasons: 50000 discs of at least 1 mm radius cover at least 25 % of the domain, and on the projector (1.28 px per mm) a 2.6 px disc lights a 3 x 3 or 4 x 4 block of partly covered pixels.
  - GPU time (simulation, 50000 cells, 9 substeps per frame): 100 to 111 ms on llvmpipe; the render 26 ms on the projector (scene 15.1, halo 3.5, present 7.3) and 37 ms in a 1700 x 1000 main window. The figure on a GPU must be measured on Windows ("GPU simulation" and "GPU frame").

## 2026-12-15: concept 3b (energy, division and death)

- Light. A flux Phi per unit area (energy units E per mm^2 per s), uniform over the sandbox, set by the "Light" slider (default 1). Cells shade one another. The local cover (leaf-area index) of cell i is L_i = sum_j pi R_j^2 W_poly6(r_ij, h), self included (W normalised over the disc of radius h = 8 mm). A canopy of cover L absorbs the share 1 - e^(-L) of the light on its area (Beer-Lambert), divided among its cells by their areas:
  gain_i = p_i Phi pi R_i^2 (1 - e^(-L_i)) / L_i,
  which tends to p Phi pi R^2 for an isolated cell, while the light absorbed by a crowd never exceeds the light falling on its area. p is the species' photosynthesis efficiency.
- Energy and death. dE/dt = gain - upkeep. A cell dies when E <= 0 or when its age reaches its species' lifespan; its particle becomes a deposited silt grain where it stood, so its matter returns as raw material.
- Division (`divide.comp`, after integration in each substep). A cell whose energy has reached its species' division energy looks for the nearest unclaimed silt grain within 4 of its radii (at most h) in its 3 x 3 grid neighbourhood and claims it with an atomic compare-and-swap on a per-slot claim word (cleared in the grid build). The grain's particle becomes the daughter, one parent radius away in a random direction, with half the parent's energy, age 0 and the grain's id; the parent keeps the other half. A cell with no grain in reach does not divide and tries again in the next substep. Silt is therefore the material of growth, and nothing caps a population directly: growth is limited by the light a crowd can share and by the silt within reach.
- Pool. Particles are neither created nor destroyed by life: a birth converts a silt grain in place and a death converts a cell back. The particle store (400000 slots) is the fixed-capacity pool, and the element tag is the alive flag; because a death leaves a silt grain rather than an empty slot, there are no free slots for a free list to hold. (The specification asked for a pool with an alive flag and a free list; the free list was not built, because the specification's own rule, that the grain's particle becomes the daughter, leaves it nothing to do. Reported to the user.)
- Census (`census.comp`). Once per frame, after the last substep, cells are counted per species into the Life buffer (binding 9), which also accumulates births and deaths over the frame; the CPU clears it at the start of the frame and reads it at the end. The cell and silt counts on the CPU follow from it.
- Founder metabolism (first version; superseded, see "why cells stayed scattered" below). Photosynthesis p: lime 0.60, magenta 0.50, lavender 0.50, sky blue 0.45, gold 0.55, pink 0.50; upkeep u = 0.8 p Phi0 pi R^2 with Phi0 = 1, so an isolated cell at the default light nets 0.2 of its gross gain and a crowd stops growing where (1 - e^(-L)) / L = 0.8, at a cover of about 0.45; division energy 2 E; lifespans 70, 80, 60, 90, 50 and 65 s. Founders start with energies spread over 0.25 to 0.75 of the division energy and ages over the first half of their lifespan, so they do not divide or die in step.
- Reset. Founds the six species, scatters 40000 deposited silt grains (`founderSilt`; 40000 cells of the founders' radii cover about 22 % of the domain) and 300 founder cells (`founderCells`). The silt cap rose to 200000.
- Founders evenly matched (second calibration). A first run with photosynthesis 0.45 to 0.60 and 100000 grains: lime (p = 0.60) excluded the others, and the population levelled off at about 70000 cells, an even labyrinth over the whole sandbox, limited by light (cover about 0.45 everywhere), with die-off waves when the founding cohorts reached their lifespans. Now p = 0.5 for all, division energy 2 E (R / 1 mm)^2 (every founder takes the same time to divide), lifespans 60 to 80 s, and 40000 grains, so matter limits the population.
- Status (committed for testing on Windows before verification finished; Linux, llvmpipe, emitter off): from 300 founders the population reaches 38600 cells at 44 s with 1700 grains left, and 40131 at 76 s with 169 grains left, births and deaths balanced at about 255 per second; all six species persist (2100 to 9700 cells each). Screenshots, look values and the GPU time at about 200000 cells are still to be measured.
- Interface. Cells section: light, division reach, and the birth and death rates (per simulated second, smoothed over about 2 s).

## 2026-12-15: performance root cause (Windows check: 4.5 frames per second with about 6000 cells)

- Instrumentation. The Performance section shows the GPU time of each simulation pass (grid, water density, water forces, silt, cells, division, census), the CPU wait for the readback, and the fullest grid bin; the Rendering section shows the render passes of each window (scene, halo, present).
- Finding (Linux, llvmpipe, default scenario with the emitter running). The fullest grid cell held 280 particles, against about 7 at rest density. A particle dump located it: deposited silt piled on the pool floor near (845, 410) mm, up to 288 grains in one 8 mm cell. Two defects combined:
  1. Silt deposition ignored overlap. The contact push acted only on suspended grains, and a grain deposited wherever the flow had stayed slow, so grains carried to the same still point stacked on one another instead of spreading.
  2. The grid build ordered each grid cell with an insertion sort run by one thread per grid cell (`sort_cells.comp`). Its cost grows with the square of the cell's occupancy and runs serially on one GPU thread, so a single pile of 280 grains made the whole pass wait for one thread, in every substep (10 to 12 per frame). On a discrete GPU a serial thread has no latency hiding, so this one thread dominates the frame. (llvmpipe executes serial threads relatively fast, so the effect cannot be measured here; the cause is structural.)
- Fixes.
  1. A suspended grain deposits only where no other grain lies closer than 0.8 d_c (`OverlapFraction`); until then the contact force pushes it aside. Off the water a grain has no turbulent drift. Deposits therefore grow in area instead of stacking. After the fix the fullest bin holds 52 to 72 particles (water in the pool), in the same scenario.
  2. The grid is now a counting sort over (grid cell, element) bins: count, prefix sum, scatter, then a rank pass in which every particle counts the particles of its bin with a lower index and writes itself to that position (`rank_bins.comp`), then the gather. The order within a bin (ascending particle index) is reproducible, as before; the work per particle is the bin's occupancy, spread over all threads. Grid cells are stored as water, silt, cells, and the neighbour loops read the bin boundaries directly (`waterBegin`, `siltBegin`, `cellsBegin`, `gridCellEnd` in `common.glsl`).
  3. The statistics and the census were mapped synchronously at the end of every frame, so the CPU waited for the whole frame's simulation on the GPU before drawing. They are now copied on the GPU into readback buffers behind a fence and read at the start of the next frame (`queueReadback`, `collectReadback`). The CFL limit uses the previous frame's maximum speed, as before. Particles added or removed on the CPU (emitter, rain, scatter, drain, reset) drop a pending readback, so stale counts never overwrite current ones.
- Verification (Linux). A reset reproduces the particle state exactly (hash after 100 frames, before and after a reset). The per-pass times on llvmpipe scale with the particle count and do not show the GPU cost; the Windows numbers decide.

## 2026-12-15: why cells stayed scattered, and the founders' genomes

- Wandering against affinity. On dry sand the affinity band accelerates a pair at up to A alpha (150 mm/s^2 times the affinity); against the bed friction of 3 /s that is a drift of tens of mm/s, far above the 1.5 mm/s wandering speed. Wandering does not scatter cells.
- Water currents. Under water a cell relaxes to the water velocity within 0.1 s. Any velocity difference above about A alpha tau (a few mm/s) across a pair separates it, and the emitter's flow runs at 50 to 500 mm/s, so cells in running water are carried apart. In settled water the drag holds cells in place and affinity acts as on dry sand.
- Affinities. The founders' surface and receptor vectors were independent random vectors, so affinities had zero mean: about half of all pairs, and several species with themselves (lime -1.00), repelled. The founders now descend from one common ancestor: each vector is the ancestor's vector a (a random direction with |a|^2 = 0.4) plus the species' own deviation (components N(0, 0.2^2)), so affinities are positive on average with differences that sort species within mixed patches. This is genetics, not placement.
- Crowding. Upkeep was 0.8 of an isolated cell's gross gain, so a crowd stopped growing at a cover of 0.45; touching cells (cover about 0.9) starved, and a scatter of 30000 cells thinned to 14000 in 18 s. Upkeep is now 0.5 of the gross gain (crowd limit at a cover of about 1.6), with a division energy of 5 E (R / 1 mm)^2, so a patch of touching cells sustains itself and silt limits the population.

## 2026-12-15: lit area and cell rendering calibration

- Lit area. Silt limits the population, so the founder silt sets the lit area: 35300 cells in dense patches light 21.7 to 22.0 % of the projector image (41900 cells lit 25.7 %). `founderSilt` is now 35000 (target 22 %).
- Cell rendering (`TidePoolLook::Params`). Swept on one paused state (35300 cells, settled water) with "Measure look". The disc gain sets the median lightness; the speck's size raises the 90th and 99th percentiles; mixing the speck toward white raises them further but lowers the chroma of the brightest pixels, and the tone curve's shoulder limits how bright a saturated speck can become. A new parameter, speck whiteness (`speckWhite`, previously a fixed 0.5), exposes that trade-off. Defaults: disc 0.42 (was 0.8), rim 0.6 (0.35), speck 2.8 (0.9), speck size 0.30 (0.22), speck whiteness 0.3. Measured with these values (same state): lit 21.7 %, L median 0.641, p90 0.793, p99 0.876, chroma median 0.090, chroma of the brightest 10 % 0.097, background 0.
- Sweep results (L median / p90 / p99 / chroma median / chroma of the brightest 10 %; targets 0.61 / 0.80 / 0.87 / 0.09 / 0.11):
  - previous defaults (0.8, 0.35, 0.9, 0.22, 0.5): 0.735 / 0.821 / 0.879 / 0.105 / 0.110
  - (0.45, 0.6, 2.5, 0.25, 0.5): 0.645 / 0.797 / 0.877 / 0.086 / 0.078
  - (0.45, 0.6, 2.5, 0.25, 0.15): 0.634 / 0.756 / 0.836 / 0.098 / 0.116
  - (0.4, 0.6, 2.5, 0.30, 0.15): 0.620 / 0.745 / 0.827 / 0.095 / 0.114
  No set meets the highlights and the highlight chroma together with the current tone curve; whiteness 0.3 is the compromise.

## 2026-12-16: four corrections against the target image

1. Species segregation. Founders now recognise their own kind: each surface vector is a random unit vector s and each receptor is k s plus a deviation of the species' own (components N(0, 0.15^2)), k = 0.8. Self-affinities come out at 0.6 to 0.9; cross-affinities, k s_a.s_b plus the deviation, spread about 0.3 around zero, so some pairs attract and others repel (seed 1: -0.54 to +0.62). Wandering speed 1.5 -> 0.4 mm/s. The shared-ancestor founders of the previous version are replaced: their nearly equal affinities made every patch an even mix. Growing from 300 founders, patches are now dominated by one species, because daughters are placed beside their parents and same-species contacts hold; mixing occurs where patches meet.
2. Colour. Calibrated with "Measure look" on grown populations (300 founders, emitter off, rain settled, 55 s). Founders at 90 % of the sRGB gamut's chroma limit gave a median chroma of 0.12 to 0.13 for lit pixels (target 0.09) with the brightest 10 % at 0.10 to 0.13 (target 0.11); the speck, mixed toward white, was paler than the body. Founder chroma is now about 61 % of the gamut limit, and the speck keeps the genome colour (speck whiteness 0.05), so the brightest pixels are the most saturated, as in the target. Founders (Oklab L, C, hue): lime (0.80, 0.129, 128 deg), magenta (0.62, 0.169, 335), lavender (0.68, 0.115, 300), sky blue (0.72, 0.095, 235), gold (0.78, 0.102, 85), pink (0.70, 0.122, 0). Disc gain 0.39. Intermediate step (chroma 68 %, disc 0.35): L median 0.578, p90 0.719, p99 0.839, chroma median 0.101, brightest 10 % 0.111. Final values: not yet measured (the user verifies on Windows).
3. Cell rendering. The rim and off-centre speck were implemented, but at a 1 mm radius a cell was 2.6 projector pixels across, where both average out. At 2.5 mm (6.4 px) they resolve. Added a per-cell brightness factor 1 +- 0.15 from the cell's id (`cellVariation`). The glow now thresholds the scene's local mean (4 x 4 pixel blocks) instead of single pixels, so it rises over dense areas and not around isolated points (threshold 0.15, sigma 4 mm, gain 0.15).
4. Projection and water. All founders have a radius of 2.5 mm; the Species window shows each species' diameter in projector pixels (6.4 px at the default projector scale of 1.28 px/mm). Photosynthesis is weighted by the wetness chi, and division requires a water fraction of at least 0.5, so cells grow only in water. On dry sand a cell pays a reduced upkeep (`dryUpkeep`, 0.15 of the upkeep), so it declines over tens of seconds and dies back to silt. Consequence: the population is now bounded by the area of standing water (the light limit, a cover of about 1.6, lies above the cover of touching cells), so the lit area follows the water's extent. With 20000 rain particles settled, the mat filled the band along the lowest wall and the hollow.

## Techniques Used (2026-12-15)

The techniques SILT uses for its matter and its darkfield look, in SILT's own terms. Each is a general method of physics, optics or image processing; SILT's implementation is its own. Tidemote (GPL-3.0, read at commit 4bf7f71) was consulted as a reference for which techniques suit a real-time darkfield view; its code is not followed.

Matter motion
- Response-time drag. A grain relaxes towards the local water velocity with a single time constant, the drag law of a small particle in slow flow, integrated exactly over each step.
- Correlated turbulent dispersion. The random part of a grain's motion is a velocity w with an exponential autocorrelation of time T (an Ornstein-Uhlenbeck process). By Taylor's dispersion result the displacement variance tends to 2 sigma^2 T t, so sigma^2 = K / T sets the eddy diffusivity K, while over times shorter than T the grain moves at a continuous velocity. K follows the local water speed, with a floor.
- Free-surface no-flux boundary. Dispersion may not carry a grain out of the water: at the edge of the water the outward part of the drift is reflected.
- Threshold hysteresis. Deposition below one water speed and erosion above a higher one, the speed form of a threshold of motion; cohesion raises the erosion threshold per deposited neighbour, so deposits wear from their edges.

Water surface and caustic light
- Fields at reduced resolution. Water particles are splatted into depth and velocity fields at a fraction of the output resolution; everything that varies slowly across the image is computed there.
- Surface from depth. The surface height is the depth's deviation from its local mean, with a rippling term that grows with the water speed and an optional low-amplitude wave spectrum confined to wet areas.
- Small-slope caustics. Light reaching the bed through a gently curved surface is brighter where the surface converges it and dimmer where it spreads it: intensity about 1 / (1 + k times the Laplacian of the surface height), clamped, easing to the incident light at the dry shore.
- Light only on scatterers. In darkfield the focused light is seen only where something scatters it, so the caustic field modulates the grains and is never drawn over the water.

Grains
- Resolved grains as faceted chips. A grain several pixels across is a small irregular polygon (4 to 7 sides, edges perturbed), each facet shaded by its own normal against one scene-wide light direction, giving a lit face, a darker face and a narrow specular highlight.
- Unresolved grains as energy-preserving points. Below about a pixel a grain is drawn as a point carrying the chip's mean brightness, with an analytic footprint so its total light does not change as it crosses the pixel grid.
- Rocking sparkle. A share of grains rock slowly, each with its own phase and a period of a few seconds; a facet that turns into the mirror direction of the light produces a narrow specular peak. The peak is scaled by the caustic light at the grain, and suspended grains rock faster than deposited ones.

Optics on the scene
- Scene, then optics. The scatterers are drawn into a floating-point scene buffer; a full-screen pass then applies the optical rules to whatever the scene contains.
- Rims from the positive high-pass. With c the scene at a pixel and n_k the scene at four taps a distance r away, the high-pass is s = c - (1/4) sum_k n_k. Only R = max(s, 0) is added (nearly white, slightly cool). R is non-zero only where the pixel exceeds its surroundings, which across an edge is the brighter side, so no light reaches the darker side; a symmetric unsharp mask or a blur-based glow would also brighten the dark water beside the edge.
- Point or edge. The four tap differences d_k = c - n_k are similar for an isolated bright point and very unequal across an edge (large towards the dark side, near zero or negative along or towards the bright side). The point measure q = clamp(min_k d_k / max_k d_k, 0, 1) is near 1 for a point and near 0 for an edge; the rims and fringes are weighted by 1 - q, so points get neither.
- Achromat fringes. A faint purple just outside a bright edge and a yellow-green just inside, the residual colour error of an achromatic objective.
- Resolution fade. Edge effects fade where features approach the sampling distance, so fine distant detail does not shimmer.
- Halation and veiling flare. A blurred, reduced-resolution copy of the bright parts is added faintly.
- Filmic tone curve. A curve of the AgX family rolls bright colours towards white instead of clipping; the grade then sets contrast and holds the black field at true black.

Look calibration
- Oklab statistics. The projector image is converted to Oklab and summarised by the lightness of the background, the 90th and 99th percentiles of lightness among lit pixels, the median chroma of the brightest tenth, and the share of exactly black pixels; defaults are tuned until a settled, silty pool matches targets measured on darkfield micrographs.

Provenance of starting values (2026-12-15)
- Four defaults reached SILT through the user's specification and equal values SILT uses: 30 % of grains sparkle; chips have 4 to 7 sides; the drift correlation time is 0.5 s; the high-pass taps lie 1 to 2 pixels away. They are starting values only. SILT's final defaults come from its own Oklab calibration ("Measure look"); where a value survives calibration unchanged, the calibration measurement is its basis.

Calibration targets (2026-12-15)
- Source: Oklab measurements of the user's seven darkfield reference images. Measured ranges: background lightness 0 to 0.17; 90th percentile of lightness among lit pixels 0.55 to 0.79; 99th percentile 0.81 to 0.96; median chroma of the brightest 10 % of pixels 0.015 to 0.157, around 0.07.
- SILT's targets: background lightness exactly 0 on the projector (so the sand shows through; stricter than the references, whose backgrounds reach 0.17); 90th percentile 0.55 to 0.8; 99th percentile up to 0.95; median chroma of the brightest 10 % about 0.07.

## 2026-12-16: cell model step 1, crowd forces

- Contact pass (`contact.comp`, before the cell integration in every substep). For each overlapping pair (r < d = R_i + R_j) the cell takes half the shortfall between the separating speed (d - r)/T_o and the pair's present separating speed, away from its neighbour; the corrections are averaged over the overlaps (sum / max(1, k/2)). Cells within 1.25 d relax toward their mean velocity at nu min(1, k/4) (exact decay over the substep). The result is written per cell (`contactVel`, binding 11) and the integration starts from it. Defaults: T_o = 0.05 s, nu = 6 /s.
- Averaging. In the integration, the affinity forces of all cells within reach are scaled by N_s / max(N_s, count), N_s = 12. The position spring is kept as a soft push (tau_c 0.02 -> 0.05 s).
- Test (Linux, llvmpipe; 6000 cells seeded as a random mix, 9000 rain particles settled, emitter off, 30 s): no stacking (fullest grid bin 66 particles, the water), cells packed without visible overlap, small single-species clusters forming from the mix; the population levels at about 8200 cells (births and deaths about 180/s, cells on dry sand dying back). Cell pass (contact and forces) 40 to 44 ms on llvmpipe at 8200 cells.

## 2026-12-16: cell model step 2, bonds and tissue (step 3d)

- State. Each cell keeps up to two bonds (`bond0`, `bond1`: the partner's id; `NoBond` = 0xffffffff), and the particle grows from 72 to 80 bytes. The cell's bond degree at the end of the step (kept and held, either way round) is written to bits 16-23 of `flags`.
- Two-way force without a keeper list. In the integration, each cell scans its same-species grid neighbours and treats a pair as bonded if it keeps the other or the other keeps it (by id). The pair force is therefore computed at both ends from the same pair state, once per pair and cell, and no extra pass is needed. Force: a damped spring along the bond, a = (k_b (r - r_0) + c_b (v_j - v_i)·n) n, with k_b = 400 /s^2 and c_b = 10 /s. This deliberately departs from technique 4 as first written (a separate pass listing keepers): the neighbour scan already visits every partner, because a bond breaks before its length reaches h.
- Rest length from adhesion: r_0 = d·mix(1.3, 1.0, smoothstep(0.5, 0.8, a)), with d = R_i + R_j, so tight species (adhesion 0.8 and more) rest at the touching distance and looser ones form open strands. A bond breaks past 1.4 r_0 (capped at h). A kept bond whose partner is not found intact (torn, dead or gone) is dropped.
- Joining. A cell of an adhesive species (adhesion >= 0.3) with a free slot and fewer than 6 bonds considers the three nearest same-species cells within 1.15 d that have fewer than 6 bonds. A cell in no body may join any of them; a cell already in a body may take only a candidate bonded to one of its own partners (closing a triangle), so two bodies never fuse. A free cell takes one bond per step, and cells that join it in the same step are free themselves, so no step can link two existing bodies.
- Division. An adhesive species' daughter starts bonded to her mother, so bodies grow by division.
- Energy flows along a bond at 0.5 /s times the energy difference, from the richer cell to the poorer. Death clears both slots.
- Founders' adhesion: lime 0.85 and sky blue 0.75 (mats), magenta 0.45 (strands, rest 1.3 d), lavender, gold and pink 0 (loose).
- The census counts bonded cells and bond ends; the Microworld window shows "Bonds: n, joining m cells". New sliders: bonding adhesion, bond stiffness, damping, break, energy share, bonds per cell.
- Test (Linux, llvmpipe; 6000 cells seeded as a random mix, 9000 rain particles, emitter off, 12 s simulated): bonds rise steadily (1138 at 2 s, 2308 at 12 s, joining 2748 cells), with no instability; small single-species clusters of the adhesive species hold together inside the mix, and the non-adhesive species stay single. A second run with the emitter at 8000 particles/s from 5 s swept the central mass downstream without the bonded clusters exploding. Whether bodies tear apart under strong flow was not isolated: the global bond count kept rising with the births, and a per-region count was not measured. llvmpipe ran at about 3 frames per second, so longer runs were not practical here.
- Open: the acceptance checks (coherent mats and strands drifting and breaking under strong flow; loose non-adhesive species) need a longer run on the user's GPU.

## 2026-12-16: cell model step 3, kin crowding upkeep

- Rule. A cell's upkeep is multiplied by 1 + c_k n_k, where n_k counts the cells of its own species within 1.25 d that are not bond partners (bonded in either direction), and c_k = 0.05 (slider "Kin crowding cost"). A cell inside a loose single-species stand of six touching neighbours pays 30 % more upkeep, which at the cover of a packed patch (net gain about 0.16 of the gross gain without the cost) leaves its interior near break-even, while its edges and cells among other species still grow. Bonded bodies, whose members already share energy, are exempt for their own members.
- Rationale. Without it, a non-adhesive species that wins a patch fills it uniformly. With it, monocultures compete with themselves, so loose species interleave at patch edges, while adhesive species can hold dense single-species bodies.
- Test (the same seeded run as step 2: 6000 cells, rain 9000, emitter off, 12 s simulated, identical seed). Adhesive species after 12 s: lime 1177, magenta 1223, sky blue 1140 (step 2: 1177, 1223, 1143), so they are essentially unchanged. Non-adhesive species: lavender 1182, gold 1251, pink 1268 (step 2: 1243, 1318, 1347), about 5 % fewer. The cost acts where intended and spares bodies. The longer-term effect on patch composition needs a longer run on the user's GPU.

## 2026-12-16: cell model step 4, cells drawn from their state

Everything below is drawing only; the simulation's circles, forces and metabolism are unchanged. Nothing draws a body or a colony: each cell is drawn from its own state and from how its neighbours press on it.
- Shape gene. Each species carries an aspect ratio a and a taper t (species table `motion.z`, `motion.w`; row 1 of the species texture with the division energy). The unit disc is stretched by D = diag(sqrt a, 1/sqrt a) along the cell's heading (area kept) and narrowed at the front by rho = |(q_x, q_y (1 + t q_x))|. Founders: lime rods (a 1.6), magenta eggs (1.3, t 0.25), lavender round, sky-blue long rods (1.9), gold near round (1.15, t 0.1), pink teardrops (1.4, t 0.35).
- Squeeze. In the integration, each cell sums a pressing tensor over its neighbours within reach, P = sum w n n^T with w = max(0, 1.1 - r/d), and keeps its anisotropic part (P_xx - P_yy, 2 P_xy), smoothed over 0.15 s (stored in the cell's `drift` field, which only silt uses for motion). Its angle halved gives the axis along which the cell is pressed hardest, and its length gives how much harder than across. The outline is flattened by sigma = max(0.7, 1/(1 + 1.2 |squeeze|)) along that axis and widened by 1/sigma across it (area kept), so cells at a mat's edge or between two neighbours flatten against them, and cells pressed evenly from all sides keep their shape.
- Energy. f = energy / division energy (0 to 1). Brightness is multiplied by mix(0.55, 1, f) (dim when hungry, bright when fed), and the radius by 1 + 0.2 (f - 1), so a cell grows from birth (f about 0.5) to division.
- Pulse and birth. A slow pulse of depth 6 % and period 2.5 s with a per-cell phase, and a flash of +120 % at birth fading as exp(-age / 0.4 s). Founder cells flash once at reset, because their age starts at 0.
- Drying. Time on dry sand (the cell's `stillTime` field) rises at 1 /s where the wetness chi < 0.5 and falls at 3 /s under water. Over the drying time (6 s) the cell shrinks by up to 20 %, dims by half, and its colour moves 70 % toward a dull sandy grey of the same luminance.
- All of these have sliders in the Rendering section.
- Test (the seeded run of steps 2 and 3, 12 s simulated). Shapes read per species (rods, eggs, teardrops, round), aligned with their headings and flattened along contacts; fed cells in the pool are bright, and cells left on dry sand are small, dull and dark.
- Measure look (projector, 1280 x 800): lit 0.213, L median 0.457, p90 0.657, p99 0.811, chroma median 0.049, brightest 10 % chroma 0.103, background L 0, black 0.787. Lightness and median chroma fall below the targets (0.61, 0.80, 0.87; 0.09, 0.11) because in this test most lit pixels outside the pool are drying cells, which this step deliberately dims and desaturates. Retuning the gains to meet the targets with that mix would overbrighten the living mats, so the calibration is to be repeated on a settled pool, with the cells wet, on the user's machine.
- Render cost on llvmpipe: projector 27.8 ms (scene 11.7, halo 6.1, present 10.0). The Windows GPU cost is still to be measured.

## 2026-12-16: concept 3c, mutation

- Founding on the GPU. In the division pass, with the parent species' mutation probability (`traits.y`; founders 0.004, slider "Founders' mutation probability", applied at reset), the daughter founds a new species: she takes the next free slot (an atomic counter over a free-slot list, `SpeciesSlots`, binding 12) and writes a mutated copy of her mother's genome into it. Without a free slot she stays in her mother's species. A founder of a new species starts unbonded, because bonds join one species.
- Mutation (`mutation.glsl`). Every trait is nudged by a standard normal draw z_k times a per-trait scale, all multiplied by the slider "Mutation size" (1): surface and receptor components +0.08 z; speed and heading persistence x exp(0.10 z); aspect +0.08 z (1 to 2.5), taper +0.03 z (0 to 0.4); radius x exp(0.04 z) (1.5 to 4 mm), with upkeep and division energy scaled by the change in area and then x exp(0.05 z) each; photosynthesis x exp(0.05 z) (0.1 to 1); lifespan x exp(0.08 z) (20 to 300 s); adhesion +0.06 z (0 to 1); mutation probability x exp(0.10 z) (0 to 0.05). That makes 27 traits.
- Colour from the genome change. Each trait k has a fixed direction w_k in Oklab (L, a, b), the same for every mutation (from a hash of k, with the lightness weighted by one half). The colour moves by colourDrift sum_k z_k w_k (colourDrift 0.004, about 0.02 in Oklab per mutation, near a just-noticeable difference), and is then kept in the palette's vivid band (L 0.55 to 0.85, C 0.06 to 0.17). A colour therefore moves in proportion to the genome change, related species have related colours, and a lineage's colour wanders as its genome does.
- Census and slot reuse. After the census, a retire pass (`retire.comp`, one invocation per slot) marks every living species with no cells as free, and lists all free slots for the next frame's divisions. Slots of extinct species are thus reused. Totals of founded and retired species are kept since the reset.
- CPU mirror. The species table is now written on the GPU. The CPU mirrors it from the per-frame asynchronous readback (`speciesReadback`, beside the census), uploads the whole table only at reset, and uploads single slots on an affinity edit. A readback queued before the CPU's last upload is skipped, so an edit is not undone by an older copy.
- Drawing reads the species table directly (shader storage binding 8, bound in each window's context; Oklab to linear sRGB in `species.glsl`), so new species are drawn in the frame they are founded. The species texture is removed.
- Species window: the living species (cells in the last census), most cells first, with swatches; the matrix editor shows the affinities among the ten most common. The Microworld window shows the number of living species and the totals of species founded and extinct, with sliders for mutation size and colour drift.
- Test (Linux, llvmpipe at about 2 frames per second; 3000 seeded cells, 20000 silt grains, rain 6000, emitter off, 70 s simulated):

  | t (s) | living species | founded | extinct | largest mutant species |
  |---|---|---|---|---|
  | 10 | 6 | 0 | 0 | - |
  | 20 | 11 | 5 | 0 | 2 cells |
  | 30 | 16 | 10 | 0 | 2 |
  | 40 | 17 | 12 | 1 | 2 |
  | 50 | 19 | 15 | 2 | 4 |
  | 60 | 19 | 17 | 4 | 10 |
  | 70 | 18 | 19 | 7 | 13 (a pink-derived species, L 0.70, C 0.13, hue 4 deg) |

  New species appear at about 0.3 per second at these birth rates, most stay at one or two cells and go extinct, and some grow. Mutant colours lie close to their parents' (for example lavender 300 deg giving 297 deg, lime 128 deg giving 135 deg). Among the founders, the adhesive species gained (magenta 514 to 1163 cells, sky blue 451 to 740, lime 511 to 702) and the loose ones declined (lavender 516 to 401, pink 511 to 340, gold 497 to 333), and patches became dominated by one species. Over 70 s the pool's palette has not visibly drifted yet: that needs the "few minutes" of the acceptance, which on llvmpipe is several hours, so it is to be checked on the user's GPU.

## 2026-12-16: concept 4, food web (eating, detritus, scavenging)

Only genes and physical transfers are explicit. No code names a role: what a species eats follows from its jaw vector against other species' surfaces, and how it lives follows from its rates.
- Genome (species table 128 -> 176 bytes): `jaw[2]` (8 numbers, matched against the eaten cell's `surface`, like the receptor for affinity) and `diet` = (bite rate E/s, assimilation, waste share, scavenging rate E/s). Edibility of b by a = clamp(jaw_a . surface_b, 0, 1), and 0 within a species. Particle 80 -> 88 bytes (`waste`: undigested energy held by a cell).
- Eating (integration pass). For every touching pair of different species (r < 1.15 d), energy flows from the eaten cell to the eater at bite x edibility x hunger(eater), at most the eaten cell's energy over the substep. Both cells compute each flow from the same state of the last substep (as with bonds), so the eaten cell loses what the eater takes. The eater keeps the assimilated share, holds the waste share, and the rest is lost as heat. Hunger (satiety) = 1 - smoothstep(1.0, 1.5, E / division energy): a cell eats fully up to its division energy and stops at 1.5 times it. (The first version stopped eating at the division energy, so eaters could never reach it and divide.) An eaten cell dies when its energy reaches zero, as from starvation. If several eaters drain one cell in the same substep, their takings can exceed its energy by at most one substep's bite each; this error is bounded and was not corrected.
- Detritus. A dying cell becomes a deposited silt grain marked organic, holding its remaining energy and its waste (the husk). A cell holding waste of 3 E or more (`wasteDrop`) drops it on the nearest grain, which becomes organic (dung). Organic energy decays as exp(-t / 30 s) (respiration by organisms too small to simulate), and a grain below 0.01 E is mineral again. Divisions build daughters only from mineral grains, so detritus stays for scavenging.
- Scavenging (division pass). A cell that neither divides nor drops waste in a substep and has a scavenging rate takes energy from a touching organic grain (within R + 1 mm) at that rate times its hunger, keeping the assimilated share and holding the waste share. Waste drops and scavenging use the same per-substep grain claim as division, so a grain serves one cell at a time.
- Energy still enters only as light: everything eaten or scavenged was first captured by photosynthesis, and assimilation, waste and decay only lose energy.
- Mutation covers the new genes (16 more draws; 43 traits). Bite and scavenging rates also take a small additive nudge (sigma 0.5 E/s), so a lineage without them can acquire them.
- Founders that eat (photosynthesis 0, founded at 0.04 of the light users' share each; slider "Founding share of eaters"):
  - teal (R 3 mm, 2 mm/s): jaw 1.6 x the mean of the six light users' surfaces, bite 25 E/s, receptor drawn to the light users and away from orange;
  - orange (R 3.5 mm, 3 mm/s): jaw 1.6 x teal's surface + 0.8 x green-cyan's + 0.25 x the light users' mean, bite 40 E/s, receptor drawn to teal;
  - green-cyan (R 2 mm, 1 mm/s): no jaw, scavenging 20 E/s, receptor drawn to the light users (so it stays among the mats where cells die).
  Their upkeep per area is a quarter of the light users'; at the light users' rate a cell without light starved in about 6 s from its division energy, and green-cyan died out within 5 s. Orange's weak jaw on the light users and both receptor changes were added after the first test, where orange (prey too sparse to meet) and green-cyan (wandering on dry sand) died out within 60 s.
- Species window: columns for light (p), bite and scavenging rates. Microworld window: number of detritus grains, decay time, waste drop and the founding share of eaters.
- Test (Linux, llvmpipe at about 2 frames per second; 3000 seeded cells, 20000 silt grains, rain 6000, emitter off, 70 s simulated; teal, orange, green-cyan counts):

  | t (s) | cells | teal | orange | green-cyan | detritus grains | living species (founded, extinct) |
  |---|---|---|---|---|---|---|
  | 5 | 3007 | 77 | 40 | 15 | 291 | 11 (3, 1) |
  | 20 | 3183 | 185 | 70 | 14 | 798 | 13 (7, 3) |
  | 35 | 2366 | 219 | 99 | 13 | 1258 | 18 (12, 3) |
  | 45 | 2327 | 220 | 93 | 12 | 1663 | 17 (13, 5) |
  | 70 | 2093 | 171 | 84 | 1 | 2335 | 20 (21, 10) |

  Teal grazes the edges of the light users' patches and eats them down: the population fell from about 3400 to 2100 cells, and the pool's mats broke into smaller patches fringed with teal (screenshot). Orange persists on teal at about half its number. A mutant of teal (hue 209 deg, slot 16) grew to 81 cells by 70 s, a second lineage of the same diet. Green-cyan did not establish: it held at 12 to 15 cells for 45 s and then declined to 1, while detritus accumulated (2335 grains at 70 s). Scavenging needs contact with a grain, and green-cyan cannot sense detritus; tuning its genome (speed, reach, upkeep) is the next open item.
- Measure look (70 s): lit 0.087, L median 0.471, p90 0.667, p99 0.831, chroma median 0.072, brightest 10 % 0.111, black 0.913. Lit area is low because grazing has thinned the mats and the light users on dry sand have died back.

## Techniques Used: cell model (2026-12-16)

Read under the upstream rule (learn the technique, write SILT's own implementation): upstream commit e0ae5a3, `docs/tissue.md`, `docs/ecosystem.md`, the "Cells" section of `docs/look.md`, and in `src/shaders.js` the functions `contactMain`, `bondBackMain`, `spriteOfWith` and `cellColor`. Nothing below is ported; SILT's passes, names, formulas and constants are its own and are described with each step.

How SILT's cell model compares (before these steps):
- SILT summed every pair force within reach and kept cells apart with a stiff position spring. SILT's notes describe what that does in a crowd: a cell among many neighbours is driven many times harder than one among few, and a soft or capped core lets attracting clumps collapse and stack.
- SILT has no bonds yet (step 3d); its species interact only through the affinity band.
- SILT draws every cell as a disc with a rim and speck; SILT draws cells from their state (energy, birth, drying) and from a per-species body plan laid along the heading and squeezed against neighbours.
- SILT's metabolism has light per area (as SILT's) and no crowding cost beyond shading.

Techniques taken, in SILT's own words:
1. Averaging pair forces in a crowd. Past a neighbour count, a cell's pair forces are averaged rather than summed (scaled by count limit / count), so a crowd drives a cell no harder than a neighbourhood does.
2. Contact by velocity. A separate pass, before integration, gives each overlapping pair the separating speed that would undo its overlap within a set time, minus the speed at which it already separates, each cell taking half; the corrections are averaged over the overlaps so a cell pressed from many sides is not thrown out. Moving cells by position instead made bodies shake (SILT's measurement).
3. Crowd viscosity. Touching cells take on each other's mean motion at a rate that grows with how many touch, applied as an exact decay over the step, so a packed crowd flows as a thick fluid.
4. Two-way bonds (step 3d). A bond kept by one cell pulls both ends (SILT lists, in a separate pass, the cells that keep a bond to each cell; SILT finds them in the neighbour scan instead, see step 2). A free bond slot may only close a triangle with cells already in the body, so two bodies of one species never fuse. Tight species bond at the touching distance.
5. Kin crowding cost (step 3). Upkeep rises with the number of same-species neighbours, except bond partners, so dense single-species patches pay for their crowding while bodies do not.
6. Drawing from state (step 4). Brightness follows energy (dim when hungry, bright when fed), a slow pulse, a flash at birth; a shape gene per species laid along the cell's heading and compressed where it presses on a neighbour; size following energy and growth; drying cells shrink, dull and darken on dry sand.
7. Food web (concept 4). Grazers, predators and scavengers as diets read from the genome, with bites large enough to eat a patch down faster than it regrows, satiety in hunters, and dung and husks for scavengers; energy enters only as light.

Results for each step are recorded in the step's own section.

## 2026-12-16: look bench

The look now comes before the physics. The bench lets one fixed scene be drawn, compared with the target image and measured, so each change to the drawing is judged against the same cells.

- Snapshot. "Save" in the Look bench window (Windows → Look bench) writes the cells and silt (not the water), the species table, its free-slot list and the simulated time to `bin/data/microworlds/tidepool/snapshots/<name>.snap`. The header records the particle and species record sizes; a snapshot from a build with a different layout is refused, not misread.
- Frozen mode. "Load" replaces the particles with the snapshot's and freezes the simulation (the "Frozen" checkbox): both windows draw the particles as they are, every frame, with the simulated time held, so the pulse and the birth flash stand still. Clearing the checkbox continues the simulation from the snapshot.
- Side by side. The bench renders the current particles offscreen at the projector's sandbox size, with its own scene buffers (the windows' images are unaffected), and shows it beside the target image. Both are shown at one image pixel per screen pixel, times a shared zoom, so a cell and a target cell a few pixels across appear at the same size.
- Measure look. The bench's "Measure look" measures the offscreen image with the same Oklab statistics as the projector measurement. The target image is measured with the same code when it is loaded (its pixels decoded with the sRGB transfer function; SILT's own image with the 2.2 exponent its output is encoded with).
- Detail and image. "Detail" renders the same image at 2x or 4x the projector's pixel density, at the same displayed size, so shapes under a few pixels can be inspected; measurements are always taken at 1x. "Save image" writes the bench image to `snapshots/<name>_look.png`.
- Target image. The file is not in the repository. It is read from `bin/data/microworlds/tidepool/look_target.png` (or `.jpg`); "Reload target" reads it again.

## Techniques Used: SILT's cell drawing (2026-12-16)

Read under the upstream rule (learn the technique, write SILT's own implementation): upstream commit e0ae5a3, the "Cells" section of `docs/look.md`, the Drawing section of `docs/tissue.md`, and in `src/shaders.js` the point sprite's vertex and fragment stages, the outline and reach functions, the shape atlas, the cell colour function, the living-cell target and the composite, bloom and optics passes. Nothing below is ported; SILT's passes, names and constants are its own and are recorded with each step.

How each part contributes to the final image:
1. Shape atlas. Each species' outline is a signed distance, baked once per species into a small texture tile around the cell. Drawing then samples the outline instead of evaluating the body plan per pixel, so rich outlines (lobes, tapers, holes) cost the same as a circle.
2. Outline and reach. The outline is laid in the cell's own frame along its heading, stretched with its area kept. A separate reach function finds how far the outer edge lies in a given direction, marching from outside in, so an interior hole never counts as the edge. Contacts need the reach, not the distance field, to know where two cells meet.
3. Contacts in the vertex stage. For up to six neighbours, the vertex stage finds the direction, where the two outlines would meet (on the line that splits their overlap in proportion to their reaches) and how far each presses past it, and packs these into the sprite's data. The fragment stage then knows, per pixel, which neighbours press and where.
4. Local squeezing. Where a neighbour presses, the cell's coordinates are compressed toward the meeting line inside a band whose breadth grows with the press, so the outline gives way only on that side and its contents (vacuoles, granules) are compressed with it, not cut. Sides with no neighbour keep their shape.
5. Tissue walls. Between cells of one tight species, the outline is filled out toward the shared contact and cut flat at the meeting line, so neighbours share one straight wall and the mat reads as tissue. Facing open water the outline stays round.
6. Membrane and body. The edge is a thin hairline, never thinner than a pixel, brighter on the flank toward the light, a pale cool white mixed with the species colour. A shared wall is drawn once. The body inside is a dim haze, and the light given to the rim is taken from the haze, so a cell's total light holds when it is drawn larger or smaller.
7. Interior. Granules lie on a hashed lattice in the cell's frame, as specks, small rings and soft blobs, in warm and cool tints. Their spacing coarsens as the cell shrinks on screen, and granules too small to resolve are drawn as the even glow they average to, so they never glitter. The nucleus is a dim hollow and vacuoles are rings with dark middles, both following the cell's frame.
8. Living-cell target. Living cells are drawn a second time into their own target. The composite lays them over the matter beneath (grains, husks, stone) where they cover a pixel, rather than averaging with it, so cells stay crisp over a textured floor.
9. Matter. Mineral grains are small faceted chips with a lit face and an edge band, and organic remains are drawn dim, so the floor is visible as texture without competing with the living.
10. Bloom. A chain of downsampled copies and a tent-filtered upsample gives a wide glow, added to the image at a small share.
11. Optics. The composite derives a darkfield look from the image itself: a relief from the brightness gradient against a light direction, a high-pass rim on the bright side of edges, small colour fringes, warm halation and veiling flare from the bloom.
12. Tone and grade. A filmic shoulder maps the linear image to display values, followed by contrast, a black press, saturation and a fine grain.

What SILT takes from this, in order (steps a to e): local squeezing at up to six contacts (4); tissue walls from contacts (5); a small set of SILT's own outline shapes with holes and vacuoles, rim and inner detail (1, 2, 6, 7); a dim, textured matter layer under the living cells (8, 9); glow and halo over the finished scene (10, 11). SILT already has its own tone curve (an AgX fit, see concept 2b) and its own halo.

## 2026-12-16: organisms instead of a shape gene (reading, and a proposed data structure)

The user stopped the work on the per-species aspect-and-taper shape gene (rods, eggs, teardrops): a stretched or tapered ellipse is not what was meant by organisms. The look-bench work stays. Look step a was paused here; its contact pass (`cell_contacts.comp`, `cell_form.glsl`) was removed in catalogue step 1 (below), because the catalogue's level-of-detail rules replace it.

Read under the upstream rule (learn the technique, write SILT's own version): upstream commit e0ae5a3, the twelve outline functions in `src/shaders.js` and the switch that selects them, the plan choice, `PLANS` and `ARCHETYPES` in `src/genome.js`, `docs/growth.md`, the Cells, Bonds, Walls, Bridges, Pads and Hypha and stalk sections of `docs/look.md`, and the bond kinds and the function that picks them. Nothing below is ported; the summary is in SILT's own words.

### What each layer does

1. Cell outline. A species draws its cells in one of twelve outline families, each a signed-distance function in the cell's own frame, modelled on a real protist group: a lobed amoeba, radiating fine or plump arms, a twin-lobed alga with a waist, a horned dinoflagellate, a spindle, a slipper with a groove, a spiral of chambers, a body with a large inner hole, a stalked bell, a bead chain, and a diatom lens. Two continuous per-species values vary a family (number of lobes, arm sweep, where the hole sits). A mineral-content value turns smooth outlines into faceted ones. The family is a gene, but a minority of species have it biased by their traits (mineral users, sticky species, still ones, light users, eaters of flesh, swimmers), so a group's look loosely follows its way of life. All outlines are baked once per species into a small distance texture, so drawing costs the same for every family.
2. Proportions. The outline is stretched along the heading by a species aspect, more the faster the cell moves, with its area kept, bent along its path when it turns, blunt in front and drawn out behind when dragged; a resting or encysted cell rounds up.
3. Body plan. Founders come from seven body-plan archetypes (reef, plankton, grazer, crawler, hunter, scavenger, filament). Each sets ranges for the traits and an attraction matrix between the species' cell roles. Bodies form in two ways. A packed body (mat, clump, tissue) closes triangles among touching kin. A tree grows from its tips by a six-gene growth plan: whether it is a tree, the branch angle, every how many cells it branches, a curl per cell, the branching pattern (alternate, one-sided, opposite, forking, zigzag), and how many orders branch again. Each tree cell keeps one bond, to its mother. Trees hold their angles by a bending force, feed their tips, age slowly once grown, and break where they are bitten. Packed bodies may grow beating tails; trees may beat as swimmers. The archetype tables give each founder group its share of trees and its range for each growth gene.
4. Joint kind. How a bond is drawn is a visual choice only (the physics is the same). It is derived from both cells' genes, not stored. Tissue (adhesion near its maximum) shares a flat wall, drawn as one line. A non-beating tree is a pale strand (hypha), with a producer's daughter in a faint clear cup; a beating tree or tail is a faint glassy stalk that kinks as it contracts; a producer with the jelly gene is wrapped in one faint hull. Any other body takes one of the kinds it qualifies for, picked by a hash of the species: a bridge (a fine neck between close cells), a pad (a knot of gel at the ends of long cells), a thread (a glassy hair, for loose mineral users) or a net (streaming pseudopod strands, for loose eaters). Some kinds also fuse the two outlines into a neck where they nearly touch (walls before they press flat, bridges, nets); the others keep the cells apart.
5. Interior. A hairline membrane just inside the outline, bright on the flank toward the light, sharing one line along a pressed wall; a dim translucent body whose light is mostly granules on a lattice in the cell's frame (specks, small rings, soft blobs, some warm or cool), crowding in bands and leaving a clear margin; a dim hollow nucleus; vacuoles as rings with dark middles; in a light user the specks are its pigment bodies, so producers glow in their colour and eaters read darker.
6. Level of detail by zoom. The thresholds are in pixels per cell radius:

   | Radius (px) | What is drawn |
   |---|---|
   | under about 3 | a soft sprite |
   | about 3 to 6 | the outline fades in; a small cell is a bright ring round a dark middle |
   | from about 7 | the nucleus |
   | from about 9 | the first granules take a share of the ring's light |
   | from about 12 to 40 | the rest of the interior |

   - Bond strips fade in from about 6 to 30 px and are a faint line before.
   - Granules come in level by level as the zoom grows, each new level keeping the previous granules in place, so nothing is replaced while zooming.
   - Total light is held across every threshold, so a cell's colour from afar matches its colour up close.

What this means for SILT: the projector draws cells about 3 px in radius (2.5 mm at about 1.2 px/mm), the bottom of this scale. On the projector an organism therefore reads mostly by its body plan and joints (how cells arrange and connect), its colour and its ring. Outline families and interiors show only on a zoomed view (the bench's detail, or a closer projection). Under the tide-pool rule, a body plan must stay a growth rule (genes that decide where daughters bud and which bonds are kept), never a drawn shape.

### Proposed data structure (SILT, no rendering yet)

A per-species block added to the species table (std430, three vec4, 48 bytes; Species grows from 176 to 224 bytes) and per-cell growth state in the particle record. Mutation nudges the continuous values as it does the other traits; the integers change rarely (a small per-gene probability).

```glsl
// Per species: the organism's form
struct Form {
    // Outline
    uint  outline;         // family index into SILT's own outline set (about 8 families)
    vec2  outlineVariant;  // two continuous parameters within the family, 0 to 1
    float wall;            // 0 soft membrane, 1 mineral test (facets, double line)

    // Proportions
    float elongation;      // aspect along the heading at rest (area kept)
    float paceStretch;     // extra aspect per unit of swimming speed
    float bendiness;       // how far the outline follows a turning path

    // Body plan (genes the simulation reads)
    uint  growth;          // 0 single cell, 1 packed body (mat, clump, tissue), 2 tree
    float branchAngle;     // radians, tree
    uint  branchEvery;     // cells along an axis between branches (0: plain filament)
    float curl;            // turn per cell, radians (signed)
    uint  pattern;         // alternate, one-sided, opposite, forking, zigzag
    uint  branchDepth;     // orders that branch again, 0 to 3
    vec2  tail;            // packed body: odds of starting a tail, tail length (cells)
    float jelly;           // producers: lives in a shared hull above 0.5

    // Interior (drawing only)
    float granuleDensity;  // granules per unit area of the cell
    float pigmentShare;    // share of granules that are pigment bodies (light users)
    float vesicleShare;    // share drawn as small rings
    float nucleusSize;     // relative to the radius (0: none drawn)
    uint  vacuoles;        // 0 to 3
};

// Per cell, in the particle's spare word: tree growth state
//   bits 0-11   generation along its axis
//   bits 12-13  turn it grew at (straight, left, right)
//   bits 14-15  branch order (0 to 3; tails use their own order)
// The mother is the cell's existing bond0 (trees keep only that bond).
```

Derived, not stored:
- Joint kind, from both species' adhesion, growth, beat and jelly (wall, bridge, pad, strand, stalk, thread, net, hull), as a function shared by drawing and any tool, so the joint always agrees with the body plan.
- Founding archetypes: SILT's founders get ranges for these genes per role in the tide pool (mat formers, filaments, single grazers), set by SILT's own design, not by SILT's tables.

Packing. The integers fit one word (outline 4 bits, growth 2, pattern 3, depth 2, every 4, vacuoles 2), so the block can pack into three vec4 with that word bit-cast. Stored this way the layout stays one struct, and old snapshots are refused (the snapshot header checks the record sizes).

## 2026-12-16: organism form layout (accepted; revised 2026-12-18, see below)

The user accepted the proposed structure as a layout: the per-species block, the per-cell growth word, and the joint kind derived from the genes. SILT's twelve outline families and seven archetypes are not used. The outline family is an index into SILT's own outline set, empty for now; the families and the founders come from the user's catalogue. Nothing is rendered from the form yet, and no pass reads it.

- Per species (`src/Microworlds/OrganismForm.h`, mirrored in `bin/data/shaders/microworlds/tidepool/organism.glsl`): `form[4]` (16 floats, one reserved) and `formPlan` (one packed word of integers, three reserved words), 80 bytes. The species record grows from 176 to 256 bytes.
  - The proposal said 48 bytes; the listed genes need 15 floats and the packed word, so the block was rounded up to 80 bytes, with room for later genes.
- Genes:
  - outline: family index (`NoOutline` while the set is empty), two variant values, wall;
  - proportions: elongation, pace stretch, bendiness;
  - body plan: growth (single, packed, tree), branch angle, curl, pattern, depth, interval, tail odds and length, jelly;
  - interior: granule density, pigment share, vesicle share, nucleus size, vacuoles.
- Per cell: the particle's former padding word is now `growth`: generation (12 bits), the turn it grew at (2), branch order (2). Its mother is `bond0`.
- Joint kind: derived, never stored, by `jointKind` (C++ and GLSL; change both together), from tightness (the lesser adhesion over the bonding adhesion, scaled to 0 to 1), growth, jelly, photosynthesis, elongation and wall. The rules are SILT's own and apply in order:
  1. tissue shares walls;
  2. a tree's bonds are strands;
  3. a producer with the jelly gene lives in a hull;
  4. long cells are joined by pads;
  5. a loose body's joints are glass threads for a mineral wall and nets for an eater;
  6. any other bond is a bridge.

  Stalk is reserved until SILT has a beat gene. Unlike SILT's choice, no hash picks among several kinds: the first rule that applies decides.
- Founders: neutral form (no outline, elongation 1, other genes 0). Species that bond (adhesion at or above the bonding adhesion) have growth "packed body", the others "single cell", which matches what the simulation already does. Mutation copies the form unchanged; mutating it comes with the catalogue.
- Snapshots: a snapshot saved before the form block (176-byte species records) still loads, its species taking the default form; the particle record is unchanged in size.

Checks (Linux, software renderer): every shader compiles with the new layout, and `organism.glsl` was compiled in a test-only include. A 3000-cell run behaves as before (bonds, births, contacts). A snapshot from the earlier layout loads, frozen, with its species colours intact.

The species' existing `motion.z` and `motion.w` (aspect and taper from the stopped shape gene) still drive the sprite. They will be retired when the drawing reads the form.

## 2026-12-18: organism form layout revised to the catalogue

The user asked for the layout of 2026-12-16 to follow `docs/ORGANISMS.md` rather than SILT's model of bodies built from cells. The revision rests on one rule, now stated at the head of the catalogue's section 4: **one particle is one organism**. A colonial sphere's cells, a spoked star's spokes and a twin jelly cell's two halves are drawn parts of one organism, not simulated cells. Mats and lacy clusters come from organisms bonded together (section 5, whose table was brought in line).

Changes:

- Outline set: the catalogue's eight organisms, an index from 0 to 7 in section 4's order (`OrganismForm::Organism`, `organismOf` in `organism.glsl`). The copepod is marked as the animal (`isAnimal`). `NoOrganism` (15) marks a species without one. The Species window shows each species' organism.
- Removed: the tree-growth genes (growth, pattern, depth, interval, branch angle, curl, bendiness, pace stretch, tail), the outline variants, the per-cell growth word (the particle word is reserved again, `spare`) and the derived joint kinds with their thresholds.
- Joint: stored per species (`formPlan.x` bits 4 to 5), from the organism's catalogue entry (`catalogueJoint`): none drawn for the colonial sphere, the envelope for the twin jelly cell, threads for the spoked star, none for the others. It describes how the organism's own parts are drawn, not bonds between organisms.
- Kept: elongation, wall, jelly, granule density, pigment share, vesicle share, nucleus size, and the vacuole count, which the ciliated sphere's entry uses (two or three ring-shaped vacuoles).
- Species record: `form[2]` and `formPlan`, 48 bytes; the record shrinks from 256 to 224 bytes. Snapshots with 176-byte records (before the form block) or 256-byte records (the first layout) still load, their species taking the default form.
- The retired shape gene's last traces (`motion.z`, `motion.w` and their mutation) are removed; those two values are unused.

Founders now follow the catalogue: five producers (colonial sphere, twin jelly cell, lens, spoked star, glass burr) and three eaters (ciliated sphere as grazer, copepod as predator, filament as scavenger). Their colours are the catalogue's Oklab lightness and chroma, with the hues of the palette colours named in its table. The eaters keep the diets and receptors of the concept 4 founders whose roles they take (teal, orange and green-cyan). Bonding follows how each organism gathers in the catalogue:

| Organism | Adhesion | Catalogue behaviour |
|---|---|---|
| Twin jelly cell | 0.85 (tight) | hexagonal sheets |
| Spoked star | 0.75 (tight) | clumps of clumps |
| Glass burr | 0.45 (loose, rest 1.3 d) | clumps |
| Colonial sphere | unbonded | dense scatter |
| Lens | unbonded | streams |

All radii stay at 2.5 mm until the organisms are drawn (catalogue step 3). The copepod is founded like the other eaters until the food web gives it its own body and behaviour (step 5).

## Catalogue step 1: level of detail and light conservation (2026-12-16)

The organism catalogue (`docs/ORGANISMS.md`, with its look-development material in `docs/lookdev/organisms/`) is the design for SILT's organisms and drawing. The Python scripts there are sketches; they are not ported, and their noise fields (section 5) are not implemented. This entry records section 6, step 1.

### Design

Each cell is one sprite (`cell.vert`, `cell.frag`), drawn according to its radius in output pixels, r (rule 1):

- r < 2.8: a soft point, a two-dimensional Gaussian with standard deviation max(r/2, smallest spot) along each semi-axis;
- 2.8 <= r < 6: a ring round a dark middle, with the plan's simple outline (an ellipse until the outline set is defined);
- r >= 6: full detail. In this step the detail tier is a thinner wall and a brighter middle; interiors, hairs, spines, daughters and joints come with the organisms (step 3).

Light is conserved by construction. Every cell spends a fixed budget, gain x pi A B (A, B the semi-axes in pixels), whatever its tier:

- the point tier spends all of it in the Gaussian;
- the ring and detail tiers spend a share in the ring, spread along the perimeter (Ramanujan's approximation), and the rest in the middle;
- the tiers blend over half a pixel of radius at each threshold (2.55 to 3.05 px, 5.75 to 6.25 px), so no cell jumps in brightness as it crosses a threshold.

Rule 2 follows from the same construction. A point, ring or wall narrower than the smallest drawable spot (0.35 output pixels) is drawn at that width; its light is fixed by the budget, so its brightness falls by the ratio of the widths (lines, rings) or areas (points). Each Gaussian also includes the variance of a pixel (1/12), so a spot narrower than a pixel keeps its light when it is sampled.

Parameters (Microworld window, Rendering):

| Parameter | Default | Meaning |
|---|---|---|
| Smallest spot | 0.35 px | rule 2 |
| Ring width | 0.08 R | the ring's sigma |
| Ring share of light | 0.8 | ring tier |
| Wall width | 0.025 R | detail tier |
| Wall share of light | 0.5 | detail tier |

The contact pass of look step a (`cell_contacts.comp`, `cell_form.glsl`, `TidePool::prepareDrawing`) was removed: it rebuilt the grid every frame only to squeeze sprites, which the catalogue does not ask for. The sprite no longer reads the aspect and taper genes; its elongation comes from the organism form block (default 1, round).

### Measurement

Measure look now also reports the catalogue's four numbers, taken as its `measure.py` takes them: sRGB decoding, Oklab, lit where L > 0.35, then the lit share, median L, median C and the 90th percentile of C over lit pixels. A numpy reimplementation of the same mathematics, run on the saved bench image, gives the same values to three decimals.

On the look bench, Measure look also sums the scene's light (linear luminance, divided by detail squared, so per projector pixel area), so the level-of-detail rules can be checked: the same snapshot must give the same light at 1x, 2x and 4x.

### Checks (look bench, snapshot `dense_mats_f03000`, 10,400 cells of radius 2.5 mm, frozen)

The bench at 1x draws these cells at r of about 3 px (ring tier); 2x gives about 6 px (the ring-to-detail blend); 4x gives about 12 px (detail). A test-only copy of `cell.vert` with radii halved covered the point tier.

| Run | Scene light at 1x | at 2x | at 4x | Largest difference |
|---|---|---|---|---|
| Radii as stored (ring, blend, detail) | 31,521 | 31,501 | 31,486 | 0.11 % |
| Radii halved (point, ring, blend) | 7,873 | 7,885 | 7,878 | 0.15 % |

Halving the radii quarters the light (31,500 / 4 = 7,875), as the budget requires.

Measure look at 1x, against section 1's table:

| | Lit area | Median L | Median C | C p90 |
|---|---|---|---|---|
| Reference frame | 0.21 | 0.59 | 0.085 | 0.145 |
| Draft 10 | 0.155 | 0.54 | 0.076 | 0.110 |
| SILT, step 1 (radii as stored) | 0.201 | 0.486 | 0.058 | 0.103 |
| SILT, step 1 (radii halved) | 0.056 | 0.448 | 0.070 | 0.108 |

Lightness and chroma are low, as expected before step 2. The renderer does not yet apply rules 3 to 8 (outline and wall colours, pigment, the brightness and chroma laws, granule tints, bloom), and the snapshot's founders still carry the old colours. The lit area is close to the reference only because the cells are larger than the catalogue's (2.5 mm against 1.0 to 1.9 mm) and the pool is densely covered. Step 2 calibrates colour; step 3 brings the catalogue's sizes.

Open: the user's target image is not in the repository, so the bench's target pane is empty. The catalogue's reference frame is the target for section 1's numbers.

## 2026-12-18: catalogue step 2, colour (rules 3 to 8, section 3)

The user's instruction for this and the following steps: do the work, make sure it builds, commit and push; no measurements, reported numbers or screenshot stops. Shelby tests on Windows.

Rules (docs/ORGANISMS.md), as implemented in `cell.vert` and `cell.frag`:

- Rule 3, outline colour by size: the outline is the pigment moved toward a cool grey of the same luminance, keeping 0.85 of the colour while small (point and ring tiers) and 0.45 once the interior resolves (detail tier). It blends with the detail tier's weight.
- Rule 4, wall colour: the cool grey is the luminance of the pigment times the tint (0.89, 1.0, 1.26), normalised to the same luminance, so moving toward it changes chroma but not luminance; the light conservation of step 1 still holds. Rule 4's 60 % mix applies to inner walls, which appear with the organisms (step 3); the outline follows rule 3, whose resolved value (45 % colour) is close to rule 4's 40 %.
- Rule 5, producers and eaters: a producer (photosynthesis at least 0.25) fills its interior with its pigment; an eater's interior is the cool grey and keeps only 0.35 of a producer's interior share of light, the rest moving to its wall, so its colour shows in the wall and its light is conserved.
- Rule 6, energy: brightness 0.40 + 0.85 f^1.5 times a small per-organism spread (1 +- 0.08), with the step 4 pulse, birth flash and drying kept; chroma times 0.8 + 0.45 f.
- Rule 7, richness: each organism's chroma is multiplied by 1 +- 0.15 (per-organism hash). The gold and blue granules belong to the interiors and come with step 3.
- Rule 8, bloom: the dark field's halo now takes a blurred copy of the whole scene (threshold 0) at 0.12, with a 1.5 mm sigma.

All factors are sliders in the Microworld window (Rendering, "Colour (catalogue rules 3 to 6)").

Section 3, colour genes:

- Colour stays in the genome as Oklab lightness, chroma and hue; the founders are the catalogue's eight with its colours (previous entry).
- Colour drifts at every division. Each organism carries its lineage's hue offset (the particle word formerly reserved, `hueDrift`). At division the daughter takes her mother's offset, pulled back by a factor k toward the species colour, plus a normal step: d' = (1 - k) d + s z, clamped to +-60 degrees. With s = 3 degrees and a stationary spread of 25 degrees, k = (s / spread)^2 / 2, about 0.007 per division. Daughters are placed beside their mothers (the division pass already does this), so relatives stay together and hue changes smoothly across a mat. The step, spread and limit are sliders. The catalogue's order of work lists this under step 4 (simulation); the user asked for section 3 in this step, so it is done here.
- The rule for a second cell type in one body (12 degrees further in hue, 0.06 darker) applies to the organisms' drawn parts and comes with step 3.
- Speciation keeps its own colour step (concept 3c), on top of the lineage drift.

Sizes on the sand: each founder has the catalogue's size. The species radius is the equivalent radius R of the organism's area; an elongated organism has semi-axes R sqrt(e) and R / sqrt(e). Each organism is drawn within its catalogue range by a per-organism spread (`form[1].w`, size spread):

| Organism | Catalogue size | R (mm) | Elongation | Spread |
|---|---|---|---|---|
| Colonial sphere | radius 1.3 to 1.9 mm | 1.6 | 1 | 0.19 |
| Twin jelly cell | radius 1.0 to 1.25 mm, two cells | 1.12 | 1.8 | 0.11 |
| Lens | 2.4 to 3.4 mm long | 0.68 | 4.5 | 0.17 |
| Spoked star | radius 1.3 to 1.9 mm | 1.6 | 1 | 0.19 |
| Glass burr | radius 1.0 to 1.4 mm | 1.2 | 1 | 0.17 |
| Ciliated sphere | radius 1.1 to 1.5 mm | 1.3 | 1 | 0.15 |
| Filament | 10 to 18 mm long, 1.1 mm wide | 1.96 | 12.7 | 0.29 |
| Copepod | 7 to 10 mm long | 2.45 | 3 | 0.18 |

The twin jelly cell's and the copepod's elongations are SILT's choices (two cells side by side; a body with its tail); the catalogue gives their sizes but not their proportions. Mutation now keeps the radius within 0.4 to 6 mm (it was 1.5 to 4 mm, which would have pushed the lens to twice its size at its first mutation). Metabolism still scales with each founder's area, so the smaller founders divide sooner; the simulation's balance waits until the look is settled.

Build: Linux, release; the shaders compile at launch and a short run draws the new founders.

## 2026-12-18: catalogue step 3, the organisms in the detail tier

Each of the catalogue's eight organisms is drawn in the detail tier (rule 1, r >= 6 px) after its zoomed tile in `docs/lookdev/organisms/silt_organisms_draft6.png`, in SILT's own GLSL (`bin/data/shaders/microworlds/tidepool/organism_draw.glsl`, included by `cell.frag`; `cell.vert` passes the organism, its id, the second cell type's colour, the vacuole count and the copepod's antenna sweep). The Python sketches were not ported and no noise field is used: every part is placed by the organism's id hash, so each organism keeps its pattern as it moves.

Coordinates are the organism's own frame (x along its heading, y across) in units of its larger semi-axis A. Every part is a normalised profile: lines carry light in proportion to their width and dots in proportion to their area, and both are drawn no narrower than the smallest spot (rule 2), so hairs, bristles and granules lose brightness rather than glow when small.

Colours inside the detail tier: P the pigment, P2 the second cell type (12 degrees further in hue, 0.06 darker, section 3), G the cool grey of the same luminance, O the resolved outline (45 % colour, rule 3), W the wall (the pigment 60 % toward the cool grey, rule 4). Granules take P, with one in twelve warm gold and one in twelve cool blue (rule 7).

| Organism | Drawn as |
|---|---|
| Colonial sphere | a thin wall with a double row of points at the rim; a dark interior behind a jittered hexagonal lattice of tiny cells, denser in light toward the rim; 3 to 9 daughter colonies as bright pigmented discs with a faint dot pattern, about a third soft as if out of focus, one in five of the second cell type |
| Twin jelly cell | two cells joined at a waist (a smooth union of two circles), a straight wall between them, fine granules in the pigment; the jelly envelope (its joint) as a faint band with an edge and a halo beyond |
| Lens | a pointed ellipse with blunt tips; a very bright wall with a warm fringe outside and a green fringe inside; translucent pigment with cross-striations; a bright axial line broken at the middle; a dark central band with a bright point |
| Spoked star | 8 to 12 spokes (its joint: glassy threads) from a bright white centre, a bead midway along each and a brighter bead at the tip, and a faint web joining the mid beads |
| Glass burr | a nine-lobed translucent shell with a glassy mesh shading, brighter toward its rim; about thirty short soft spines; a glowing white core with eight faint rays |
| Ciliated sphere | a hairline membrane brighter on the lit side (toward the top left of the image, whatever the organism's heading); a clear grey interior shaded the same way; seventy-two short hairs curving as they leave the membrane; an off-centre granular mass whose specks are drawn steeply (most faint, a few near white); two ring-shaped vacuoles (the vacuole gene); sparse dust |
| Filament | a gently bending body tapering to a point at the front and rounded at the back, with a bright double wall, a dim grey interior and a faint central line |
| Copepod | a see-through egg-shaped front body with faint segment lines, an orange gut and a rose eye; four narrowing tail segments ending in two short forks with long bristles; four pairs of legs; two jointed antennae with bristles at the tips, spread wide at rest and swept back along the body when it moves faster than its cruising speed (from 1.2 times, fully at 2.2 times) |

The sprite is enlarged to cover each organism's drawing (the envelope's halo, the hairs and the antennae reach up to 1.25 A).

Light: the point and ring tiers keep their exact light budget (step 1). The detail tier draws each part at a level in units of the organism's colours, chosen so that an organism's mean level over its outline is of the order of the evenly filled shape's; its light is close to, but not exactly, the other tiers'. The ring tier's outline and middle now use the ring parameters only; the wall width and wall share sliders of step 1 are removed.

The eaters' colours appear where rule 5 puts them: in their walls, granules and the copepod's gut, with grey interiors.

Build: Linux, release; the shaders compile at launch. A test-only render with radii enlarged five times was compared by eye with draft6's tiles; the twin jelly cell's waist was widened and the ciliated sphere's membrane and hairs brightened after that comparison.

## 2026-12-18: new direction, the microworld is SILT (step 1: SILT brought in unchanged)

SILT's own cell renderer (`TidePool`, `cell.vert`, `cell.frag`, `organism_draw.glsl`) is set aside and left in place. SILT's microworld is now Tidemote itself (github.com/thallada/tidemote, GPL-3.0-or-later), run as its own program, with Shelby's organism catalogue (`docs/ORGANISMS.md`) in place of Tidemote's founders and fed by SILT's sandbox. Shelby handles licensing. The earlier rule against copying Tidemote's code is superseded for `microworld/`.

Step 1: Tidemote's tracked files at commit `5bf0594` ("Highlight: a dimmed cell's flagellum dims with it", upstream `main` on 2026-12-18) are copied unchanged into `microworld/` (523 files, including its own `.gitignore`, `LICENSE`, `CLAUDE.md` and the built `dist/` as upstream keeps it). Nothing in `microworld/` was edited, and the Steam and Workshop parts stay: they do not block the build, since the desktop app starts Steam in a helper process (`desktop/steam.js`, `desktop/steam-helper/`) and goes on without it when Steam is not running.

Building and running (Windows; Node.js 22 or later):

- `tools/microworld/start.cmd` (SILT's, outside `microworld/`) installs both packages on first use (`npm ci` in `microworld/` and in `microworld/desktop/`), then runs the desktop app's own `npm start`: `desktop/scripts/stage.mjs` builds the page (`microworld/build.mjs`, esbuild, into `dist/silt.html`) and stages it as `desktop/page/index.html`, then Electron opens it. `tools/microworld/start.sh` does the same on Linux or macOS.
- Error reports: SILT's build sends error reports to SILT's own Sentry project unless `SENTRY_DSN` is set; the launch scripts set `SENTRY_DSN=off`, which builds the page without a report client (`build.mjs`, `sentryConfig`). Building by hand without it would report SILT's errors to SILT's project.
- Building rewrites `microworld/dist/silt.html`; the copy in the repository is upstream's, so a local build shows as a change there and need not be committed.

Checks (Linux container): both packages install, the page builds, the desktop app stages and Electron starts and opens the page. This container has no GPU, so WebGPU and the simulation itself were not exercised; that check is Shelby's on Windows.

## 2026-12-18: microworld step 2, the sandbox as the pool floor

Additions from the interface design folded in: the height map is smoothed and filtered for persistence, and hands are never sent as terrain.

### The link

- SILT serves the sand on `ws://127.0.0.1:47830` (`src/Microworlds/LocalWebSocket.*`, a minimal RFC 6455 server on its own thread; `src/Microworlds/SandBridge.*`). Each frame is one binary message, laid out in `microworld/src/sand.js`: a 32-byte header (magic `SILT`, version, kind, map size, the sandbox's extent, whose aspect alone is used, the water height, and the number of hands), then the heights, normalised to [0, 1], and then the hands (none until step 4). Text messages travel both ways on the same connection and are reserved for the control channel of step 3.
- Frames are sent at `rateHz` (30) when SILT's own frame rate allows. Under software GL in the container SILT ran at about 5 frames per second, and 41 frames arrived in 8 s.
- The map is 160 texels across, with the projector's aspect (160 × 100 at 1280 × 800), and row 0 is the top of the projector image.
- Source with a calibrated Kinect: `SandSurfaceRenderer::renderHeightMap` draws the Kinect mesh through the existing elevation shader, which projects it with the calibration's `kinectProjMatrix` exactly as the colour map is drawn, into a small GL_R32F buffer. The heights are in millimetres, signed so that higher sand is larger, and texels not covered are marked. The normalisation spans the colour map's range, and the default water height is the colour map's sea level (elevation 0) until it is set by hand.
- Source without a Kinect: the test terrain sampled over its domain (0 to 300 mm).

### Filtering (SandBridge)

- Each texel keeps an exponential average of its raw height (weight 0.25). The floor takes the average only once the two have differed by more than the noise band (3 mm) for `settleSeconds` (0.5 s) without a break, so Kinect noise never moves a shoreline.
- Hands: a texel more than 40 mm above the floor is a hand, with a margin of 2 texels around it. Hand texels are never committed and their averages are not updated. A raised texel that stays still for 3 s is taken as sand after all, so a heap dropped from a hand becomes floor. This detector is a heuristic built on the height map alone. It is untested without a Kinect, and step 4 builds hand positions on it.
- The Sand bridge window (Windows → Sand bridge) shows the connection, the source, the frames sent, the water level (normalised and in mm), a preview of the floor with the water (hands are drawn black), and the filter parameters. In step 3 it is folded into the Microworld window.

### The microworld (SILT, `microworld/`)

- The page connects only when asked: `#sand` in its hash. The desktop app adds it for `--sand [url]`, or when `SILT_SAND` is set (to a URL, or to 1 for the default), and `tools/microworld/start.*` will pass it in step 3. Without it, the pool keeps its own floor exactly as before. Lost connections are retried every 2 s.
- `Engine.setSand` resamples the map bilinearly onto the binning grid and stores it unranked as the relief (thermal block 1), so the water stands at a height: digging makes pools and piling makes land.
- `Engine.pondLevel` replaces the climate's level wherever the GPU reads the water. On the sand, it is the water height SILT sends, lowered by the climate only toward the height below which the climate's share of the floor lies wet. A drought therefore draws the water down, and nothing raises it above the sandbox's water. Era drifts of the floor (`shiftFloor`) are off on the sand. The order in which ice forms is rebuilt over the sand every 5 s, keeping the world's grain field (`iceGrain`, `iceOrderOn`).
- Bounded world: SILT's world is a torus throughout its kernels (about 60 wrap sites, and the neighbour grid wraps modulo its size). The sandbox's wall is therefore built into the floor rather than taken out of the kernels: a rim 4 grid cells wide is always higher than any water (sand is scaled to at most 0.95, the rim is 1). Cells, grains and husks on dry ground are stranded and never carried on (docs/catastrophes.md), so nothing crosses the seam, and the interaction radii (linkR 0.42, filmR 1.2, shoreCalm 1.0 world units) are far inside the rim's width. The hand's rod could still push something across the seam; step 4 confines the hand to the interior.
- Extent: the first frame gives the sandbox's aspect. A running world seeded with another aspect is seeded again with the sandbox's aspect, unless a loaded world's aspect is within 5 % of it, and every later new world takes it.
- Stranding: where the sand rises above the water under living cells, they strand, dry, encyst or die exactly as on SILT's own floor. Nothing is placed into new water. What enters it comes from its edges, apart from cysts that were stranded on that ground before, which wake when it is wetted (SILT's rule). Abiogenesis keeps running as in SILT.
- When SILT disconnects, the floor returns to the world's own (`dropSand`).

### Checks

- SILT builds on Linux. Under Xvfb it served frames that a Node client parsed with `sand.js`'s `readFrame`: a 160 × 80 test-terrain map (domain aspect 1.6), heights 0.03 to 0.73, and water 0.35.
- The microworld page builds (esbuild). SILT's geography, climate and i18n unit tests pass. WebGPU could not run here (no GPU), so the engine's use of the sand is untested: Shelby tests it on Windows.
- To verify there: that world y runs down the screen, as projector row 0 is mapped to grid row 0. The relief is also relit into the floor's light cache on every sand frame (`floorGen` in the cache key), and the cost of that relighting at 30 Hz should be watched.

## 2026-12-18: microworld step 3, the interface (projector, desktop window, SILT's Microworld window)

Replaces the original step 3 with the interface design: a projector view of the world only, a desktop window for inspection, and SILT's settings moved into SILT.

### What was taken out of the build (3a)

- Steam, the Workshop and Steam achievements are removed from the desktop app. `desktop/steam.js`, `desktop/steam-helper/`, the Steam and Workshop IPC handlers, the preload's `steam`, `achieve`, `deck`, `keyboard`, `workshop` and `film` bridges, `steamworks.js`, and the Steam packaging steps are gone. `desktop/worlds.js` keeps saves as files without Steam Cloud or the Workshop. The scripts and tests that only exercised Steam (`smoke.mjs`, `launch-check.mjs`, `steam-build.mjs`, `test/steam*.test.js`) are removed. `microworld/.github/workflows/desktop.yml` still names them, but it does not run in SILT's repository.
- Achievements, species cards, film, controller support and the soundtrack are replaced in the page bundle by stand-ins (`microworld/src/silt/stubs/`, swapped in by the `siltStubs` plugin in `build.mjs`). The stand-ins keep the interfaces `main.js` calls and do nothing, so the page's code is unchanged around them. The bundle shrank from 3.4 MB to 2.85 MB.
- The chronicler stays in the build because its species watch feeds the census and the lineage, but in SILT it tells no stories.

### Projector view (3b)

- `body.silt-projector` hides every panel, the rail, the dock, the menu, captions, hints, annotations and the cursor (`page.css`). `silenceInput` (`src/silt.js`) stops every pointer, key, wheel and touch event on the projector window, so nothing in it can be operated. The intro passes by itself.
- The camera is fixed to the whole world, the sandbox, at zoom 1, on every frame. The auto camera and the live annotations are off. "The zoom of Shelby's zoomed-out reference screenshots" is taken as zoom 1, because the screenshots are not in the repository. If they show a closer zoom, the fixed camera needs only that value.
- The desktop app opens full screen on the projector display: `--display N`, or else the first display that is not the primary one. It opens windowed at 1280 × 800 when there is only one display, unless `--fullscreen` is given.
- The tide's light bands and abiogenesis keep running. The pool events are off unless SILT starts one or allows them (see 3d).

### Desktop window (3c)

- The page opens it itself, with `window.open('about:blank', 'silt-desk')` in the same renderer process. The desktop app allows exactly that frame name, places it on the primary display and titles it "SILT microworld" (`setWindowOpenHandler`). Its WebGPU canvases are configured with the page's own device. This was checked first, in a minimal Electron app (`scratchpad/gputwin`): a child window's canvas configured with the parent's device rendered and read back correctly over alternating frames.
- `src/deskview.js` builds the window: its own camera (wheel zoom about the cursor, drag to pan, 0 or Home for the whole sandbox), a click that selects a cell into the specimen panel, and L for the loupe.
- While the window is zoomed out to the whole sandbox or near it (up to × 1.25), it copies the projector's frame and draws nothing of its own. Zoomed in past that, it draws through SILT's live close-up path (the `specimen` slot of `Engine.frame`: its own cells, stone, bloom and light) at the window's size and from the window's camera. Trails and the eyepiece effects are missing there, as agreed. The loupe uses the same slot at 300 px and × 6.
- The specimen panel and the Field Lab, opened on the census, are moved into the window (`adoptNode`), and their lookups find elements in either document (`byId`). Only one close-up is drawn per frame, so while the window is zoomed in or the loupe is on, the specimen panel's live image pauses (its numbers keep updating). The projector's loupe is not used.

### SILT's Microworld window (3d)

- Commands travel over the sand link as JSON text messages, and the microworld answers with its status every 500 ms and with its list of saved worlds (`siltCommand` and `siltTick` in `microworld/src/main.js`; `src/Microworlds/MicroworldControl.*` in SILT).
- The window (Windows → Microworld, in SILT's palette) holds:
  - connection: its state, Launch microworld (runs `tools/microworld/start.*` with `--sand`), and Open desktop window;
  - Run: start and stop, speed (0.25 to 16, 1×, Fast), particle count (16 k to 524 k), New world, and the world's time, particles, living cells, species, era and phase;
  - Saved worlds: save with an optional name, and load or delete each saved world;
  - Look: glow, darkfield optics (Off, Light, Full, Strong), film grain, exposure, trails and specks;
  - Pool events: a button for each of SILT's events (drought, storm, duckweed, frost), End for the one under way, and "Occasional events on their own", off by default. SILT sends that choice whenever a microworld connects. With it off, the climate's allowed events are none, except one that SILT started;
  - Sand: the source, frames sent, the water level, a preview of the floor, and the filter (this replaces step 2's Sand bridge window).
- Which catalogue founders to seed comes with step 5, when the founders exist.
- SILT's own tide pool (`TidePool`) is left in place, as asked, but is off by default. It has its own window (Windows → Tide pool (SILT)) with a checkbox that runs it. Without a Kinect, and with it off, the main window shows the test terrain that the microworld receives.
- The sand preview showed ImGui's font atlas, and so did step 2's window. The cause was that openFrameworks allocates rectangle textures by default and ImGui binds every image as `GL_TEXTURE_2D`. Binding a rectangle texture's name there fails and leaves the atlas bound. The preview is now allocated as a 2D texture.

### Checks

- SILT builds on Linux, and the page builds with `SENTRY_DSN=off`. The geography, climate and i18n tests pass (the i18n audit included: the desktop window's text goes through `tr()`, under the new area `silt`).
- Both programs ran together under Xvfb, with WebGPU on SwiftShader and 8,192 particles:
  - the projector window showed the world only;
  - the desktop window opened, mirrored the frame, and drew the live close-up when zoomed in (× 37);
  - SILT's Microworld window showed the microworld's status (world time, particles, living cells, species, era), and its Stop paused the microworld, which SILT then showed as paused;
  - the sand preview showed the test terrain.
- Not checked here: the loupe's image, selecting a cell (the click in the test fell on empty water), and save, load and the pool events from SILT. The step 2 note that WebGPU could not run here is superseded: it runs, slowly, on SwiftShader.
- A Chromium window that is entirely off screen stops drawing, and the page's status stops with it. On the rig the projector window is always visible.

## 2026-12-18: microworld step 4, hands

Replaces the original step 4 with the interface design: SILT sends hand positions and their height above the sand, and the microworld turns them into SILT's shade, Touch rod and pipette.

### SILT: finding hands (SandBridge)

- A hand is a 4-connected body of texels more than `handRiseMm` (40 mm) above the floor, grown out over the texels next to it that have risen more than `fingerMm` (6 mm), up to `fingerTexels` (16) away. Fingers lying on the sand are lower than the hand's body but are hand all the same: the grown texels are held out of the floor with it, so fingers resting on the sand never become sand.
- Settling, corrected: in step 2 any hand texel still for `handSettleSeconds` (3 s) became sand, so an arm held still in the water would have been sanded into the floor. Now a body that reaches the map's edge is an arm coming in over the sandbox's side and stays a hand however still it is held. Only a body that does not reach the edge, and is still for 3 s, is a heap of sand dropped from a hand.
- Each hand is sent with:
  - its fingertip: the hand's texel farthest from where the arm comes in (its texels on the map's edge, or else its highest texel);
  - the tip's height above the sand: the lowest within 3 texels of the tip;
  - its palm: the mean of the body's texels within 16 texels (about 10 cm) of the tip;
  - its size there, its mean height above the sand there, and whether it touches (the tip lower than `touchMm`, 25 mm).
- A hand keeps its id from frame to frame: the nearest palm of the last frame, within 15 % of the map.
- The frame's version is now 2. Each hand is nine floats after the heights (`microworld/src/sand.js` documents the layout).
- Drawing on the hand: SILT's map is in projector space (the calibrated mesh projected through `kinectProjMatrix`), so a hand's palm in the map is where the projector's pixels fall on the hand itself, at its height. No separate correction for the height is needed, and the height is sent for the microworld's use.
- Test hand, without a Kinect: in the Microworld window's Sand section, "Test hand on the preview" makes the mouse over the preview a hand. Hovering it is a hand in the air, and holding the left button is a touch. The preview marks each hand (a circle at the palm, a dot at the fingertip; green touching, amber hovering). The filter gains finger rise, finger reach and the touch height.
- Checked here: a scratch build of SILT laid a synthetic arm over the test terrain from the map's left edge, with fingers lying on the sand (+12 mm) and then lifted (+80 mm). The frames read back had the fingertip at the fingers' end, touching at 12 mm and then hovering at 80 mm, with the palm on the arm, one id throughout, and nothing after the arm left.

### The microworld: hands as SILT's hand (`src/silthands.js`)

- Hovering over the sand is the shade, pressed (full strength, up to 90 % of the light taken), under the palm, the hand's size.
- Touching the sand or the water is the Touch rod at the fingertip, a fingertip's reach (1.2 % of the sandbox's width). It pushes the cells and grains under it aside and stirs the water with its wake, as SILT's rod does.
- Touching the water and lifting away is the pipette's draw at the place the hand left. It runs for 0.45 s as a press held for as long as the hand stayed in the water (SILT's pressure: from 0.35 units at 1.5 units a second, to the hand's size at 16 units a second after 1.5 s). So a brief dip takes a cell or a few, and a hand held in takes everything within its reach. A touch of less than 0.15 s, or a dry touch, draws nothing.
- What was drawn up is carried on the hand while it is in the air: drawn at the palm as the cells they are (SILT's tube records, `setTube`), in focus, packed in a spiral at a cell's spacing. The shade stays under the hand meanwhile.
- They are set down where the hand next touches, all of them, at SILT's dispense rate rising with the time held (10 to 600 cells a second). If the hand leaves the sandbox (its palm within 2 % of the map's edge, or missing for 0.6 s) or has carried them for 20 s, they are set down where it is. The hand that set them down then does nothing until it lifts, so it neither pushes them away nor draws them up again.
- Hands are kept inside the sandbox's wall (the rim, `SAND_RIM`), so the rod never pushes anything across the torus's seam.
- Nothing is drawn for the instruments on the projector (no needle, glass or rod), and no reticle: the participant's hand is the instrument.
- One hand at a time is the world's hand, because SILT's hand words hold one tool. The hand followed is the one carrying, else the one already followed, else the lowest touching, else the largest. A second hand does nothing meanwhile. Several hands at once would need the engine's hand words repeated per hand.
- `test/silthands.test.js` drives the sequence against a stand-in page: hover, touch, a lift that draws, carrying, setting down, the hand still touching after, a dry touch, a hand that leaves, and a carry held too long.

### To check on the rig

- The thresholds (40 mm hand, 6 mm finger, 25 mm touch) against real Kinect noise and real hands.
- Whether the fingertip found is the one that touches when a whole hand is laid flat.
- Whether the carried organisms, drawn at the palm, are large enough to see on a hand at the projector's distance.

## 2026-12-18: microworld step 5, the catalogue's founders

The catalogue's organisms (`docs/ORGANISMS.md`, section 4) replace SILT's founders. They are built from SILT's own system, as the direction asks, rather than from the catalogue's "one particle is one organism" layout: a colonial sphere is a body of many cells, as SILT's bodies are.

### The organisms (`microworld/src/silt/catalogue.js`)

Each founder starts from one of SILT's body plans (`archetypeGenome`) with its genes set to the catalogue's entry. Every cell is of the first type except in the filament, whose two alternating types hold its chain together. Only the filament grows as a tree.

| Organism | Built from | Shape | Joint (bond kind) | Other genes |
|---|---|---|---|---|
| Colonial sphere | reef plan, not calcifying, drifting | lobose | jelly: a packed body of small cells in a jelly hull | adhesion 0.82–0.88, jelly gene, small cells |
| Twin jelly cell | reef plan, not calcifying, drifting | desmid (two semicells joined at a waist) | jelly | adhesion 0.7–0.8, jelly gene |
| Lens | plankton plan | spindle (the diatom's pointed ellipse) | none (no adhesion) | aligns with its heading, glides slowly |
| Spoked star | reef plan, drifting | filose | thread: glassy threads between cells (a loose calcifier) | calcify 0.35–0.5, adhesion 0.35–0.55 |
| Glass burr | reef plan, drifting | radiate | thread | calcify 0.45–0.55 (a calcified cell's wall is drawn doubled: the mineral wall), adhesion 0.2–0.35 |
| Ciliated sphere | grazer plan | vacuolate (ring vacuoles) | none | swims (SILT draws a swimmer's cilia) |
| Filament | filament plan, eating husks (scavenger) | bead chain | hypha: a tree grown as a single filament (no branching) | adhesion 0.75–0.85 |

- Close but not exact: the twin jelly cell is drawn by the desmid's twin outline within a jelly body, and its bodies are not limited to two cells. The spoked star's spokes are its cells' fine projections and the threads between cells, not one particle's spokes. No new shape or joint was added, because each organism had one close enough.
- Sizes follow the catalogue's sizes on the sand, relative to each other (the size and radius genes).
- Shapes: SILT draws about a quarter of species in a shape biased by their traits (`choosePlan`) and lets the shape gene mutate. In SILT, every species is drawn in its gene's shape (`SILT_PLANS`, `cellShape`), and the shape never mutates (`mutateInto` keeps its random draw, so the rest of the genome's randomness is unchanged). The shape therefore identifies a lineage's catalogue organism, which stands for the species table's organism index (a genome has no free word to store it).
- New worlds are founded with the chosen organisms only (Microworld window, Founders: checkboxes, applied to the next new world; none chosen means all). Each world draws its own mix of them, as SILT's founding does. No random sparks are among the founders, and SILT's niche rules (at least two of each niche, the cap on hunters) do not apply. The copepod is not founded from cells (step 6). Abiogenesis keeps making sparks.

### Colour (`microworld/src/silt/palette.js`)

- Each founder's colour is the catalogue's Oklab lightness and chroma at its palette colour's Oklab hue (the glass burr's is turned 25°), converted to the genome's HSL. All of them lie inside sRGB except the glass burr, whose chroma is lowered from 0.13 to 0.125 (the nearest in gamut). Its HSL lightness, 0.41, is below the lower bound SILT's mutation clamps to (0.45), so its first mutant is a little lighter.
- Drift near the palette: a mutant's hue moves at most 10° from its parent's (`SILT_HUE_STEP`) and stays within 30° of the palette hue nearest its parent (`mutateHue`, the same in WGSL and JS).
  - Mismatch with the catalogue: it asks for up to about 60° from a lineage's own founder. A genome has no free word to remember the founder's hue (`Genome.tail.w`, commented as spare, holds the jelly gene), and 60° about the nearest of the seven palette hues covers almost the whole wheel. The limit is therefore taken about the palette.
  - In a check of 20 lineages × 500 mutations per founder, lineages stayed within 30° to 93° of their founder's hue. They cross into a neighbouring palette hue only where two lie close (green, teal and blue-teal; rose, orange and cream).
- Sparks of abiogenesis take a palette hue, spread up to 15° either way (`sparkHue` in `randomInto` and `randomGenome`).

### Drawing rules taking precedence

- Rule 5 (producers glow; eaters stay pale): an eater's interior haze is now 90 % of the cell's cool white, up from 52 % (`pale` in `cellColor` and the studio's cell), so its colour shows mostly in its wall and granules. A producer's interior is unchanged: SILT already fills it with its pigment.
- The palette: founders' colours above. Other section 2 rules (the level-of-detail tiers, light conservation, energy-driven brightness) are SILT's own look and are left as they are.

### Checks

- The page builds. All 414 unit tests pass, including the i18n audit.
- Both programs ran together under Xvfb (WebGPU on SwiftShader, 8,192 particles): the changed shaders compiled, and the first cells were in the palette's teal and rose.
- On Windows: whether each organism reads as its catalogue entry when zoomed in on the desktop window, and whether the mats form.

## 2026-12-18: microworld step 6, the copepod

The catalogue's one animal (`docs/ORGANISMS.md`, section 4, Copepod) is a new kind of creature in the engine. It is not grown from cells. Each copepod is a single creature with a fixed body plan, simulated on the page (`microworld/src/silt/copepod.js`) and given two powers in the engine: eating and sensing.

### In the engine (`src/shaders.js`, `src/engine.js`)

- `Sim.pods` (four `vec4f`, appended to the uniform struct; the buffer grew from 912 to 976 bytes, within `SIM_STRIDE`) holds each copepod's mouth, its reach and its sensing range. All zero in SILT and in every headless run.
- In `resolveCount`, after the needle and the pipette:
  - a living cell of the catalogue's prey within a mouth's reach is eaten whole. The prey is told by the shape it is drawn in: a colonial sphere (lobose) or a ciliated sphere (vacuolate), since step 5 fixes a lineage's shape.
  - The meal is counted as a kill in the death ledger. The cell's matter is left where it was as a grain of silt (the copepod's pellet), so silt is conserved, as with the pipette.
  - Every prey cell within a copepod's sensing range adds its offset from the mouth to that copepod's sum (fixed point).
- Four words a copepod (meals, prey sensed, and the two sums) follow the ride list in the hand's ledger region (`H_PODS`; `HAND_WORDS` grew). That region is never saved, so saves are unaffected. The words are copied and cleared every frame while copepods exist (`_podCopy`, `_podRead`, `Engine.onPods`).

### Behaviour (`src/silt/copepod.js`)

- Size: 7 to 10 mm long, in world units through the catalogue's cell scale (a 1.3 mm cell radius is 0.085 units at size 1).
- Hopping:
  - It rests, then hops: a thrust that dies away exponentially (time constant 0.09 s), carrying it 1.5 to 3 body lengths.
  - It rests 0.5 to 2 s between hops, twice as long when well fed.
  - A hop heads toward the centroid of the prey it senses (within 5 lengths, scattered by up to 30°), else turns by up to 60° at random.
  - A hop must stay in water along its whole path. If it would not, the nearest way that does is taken.
- Eating: while resting and hopping, prey within its mouth's reach (0.12 of its length, at the front of the body) is eaten.
- Startling: a hand (its palm or fingertip, from SILT's hand frames) lower than 150 mm over the sand and within 3 lengths plus its own size sends it on an escape hop of 4 to 6 lengths away from the hand. It cannot startle again for 0.4 s.
- Stranding: when the sand under it rises above the water, it hops at random to look for water. It dies after 3 s on dry sand.
- Energy:
  - it spends 1/150 a second and gains 0.05 a meal;
  - above 0.9 it lays a young one beside it, at a cost of 0.45, while the pool holds fewer than its limit;
  - at zero it dies;
  - when none is left, one comes in at the water's edge after 45 s.
  - All these values are starting values for Shelby's testing.
- The limit is set in SILT's Microworld window (Founders: "Copepods (at most)", 0 to 4, default 2). A new world places that many at wet places.
- Section 7's open decision ("How the copepod responds to hands and to changes in the sand") is answered here provisionally by startling and stranding, as the direction asks. It remains Shelby's to settle.

### Drawing

- Copepods are drawn by the page's GPU overlay (`src/gpunotes.js`, otherwise the annotations' layer, which is off in SILT) into the world's frame, after the look, in both windows:
  - the projector's frame (so the desktop window's mirror shows them too);
  - the desktop window's live close-up, through a second overlay that `Engine.frame` encodes over the close-up (`specimen.overlay`).
- They are not lit by the look's bloom or optics, because they are drawn over its result.
- Body plan, after the catalogue:
  - a see-through egg-shaped front body with a hairline wall, brighter on its upper-left side, and faint segment lines;
  - an orange gut (the founder colour `#e08a4f`) that dims as the copepod starves, and a rose eye at the front;
  - four narrowing tail segments ending in two forks with long fine bristles;
  - four pairs of short legs beating in a wave;
  - two long jointed antennae with bristles at the tips, spread wide at rest and swept back along the body mid hop.
- Level of detail and light, after drawing rules 1 and 2:
  - below a radius of 2.8 px, a soft orange point;
  - below 6 px, the egg's ring and the tail's line in orange;
  - above that, full detail;
  - every line narrower than 0.35 px is drawn at 0.35 px, dimmed by the ratio of the widths.
- Brightness follows energy (0.55 to 1).

### Limitations

- At most four copepods (`POD_MAX`), and none in SILT's own modes.
- The prey is recognised by drawn shape. A spark of abiogenesis drawn lobose or vacuolate is prey too.
- The copepod has no body in the physics: cells do not collide with it, and it does not push water.
- Copepods are not kept in saved worlds. A loaded world is given new ones.

### Checks

- The page builds. All 421 unit tests pass, including 8 new ones for the copepod (`test/copepod.test.js`: placement, hopping in water only, startling, steering and meals, laying, starving, arriving, stranding, slots, drawing at every level of detail).
- SILT and the microworld ran together under Xvfb (WebGPU on SwiftShader, 8,192 particles) for 30 s with no shader or page errors. A copepod was drawn in full detail on the projector.
- On Windows: whether copepods find and eat colonies and ciliates, whether their hops read well at the projector's scale, and whether hands startle them.

## 2026-12-18: microworld, the panels' frosted glass off the projector

The projector showed two blurred rectangles: the frosted glass of the Field Lab and the specimen panel. This was also the "dim band" noted at steps 3 and 5.

Cause: the desktop window (`src/deskview.js`) moves those panels into its own document (`adoptNode`). The page's glass tracker (`trackGlass` in `src/glass.js`, over `['lab', 'spec', 'bench', 'held']`) still followed them. It read their rectangles in the desktop window's coordinates, and the engine blurred those rectangles on the projector's canvas.

Fix:
- **Projector.** The tracker counts only panels in its canvas's own document (`el.ownerDocument === canvas.ownerDocument`, connected). It observes that document's body and listens to that window's resizes. The page marks it for re-reading when the desktop window opens or closes (`onOpen`, `onClose`), since no observer sees a node move between documents. The projector's glass list is therefore empty in SILT, and the projector's frame has no glass.
- **Desktop window, close-up mode** (zoomed in past the mirror range):
  - The window keeps a tracker of its own over its close-up canvas, for the panels moved into it.
  - `closeup()` hands their rectangles (in that canvas's pixels) and the blur's sigma to `Engine.frame` with the canvas's texture.
  - The engine runs its glass pass over the close-up after drawing it (`_glass`, now taking a list, a sigma and a slot).
  - The pass keeps separate textures and uniforms per target (`_glassRes`: the view and the close-up), so the two targets do not overwrite each other's uniforms or recreate textures every frame.
  - The close-up canvas is configured with `COPY_SRC`, which the pass needs.
- **Desktop window, mirror mode.** The mirror is a 2D canvas that the engine does not draw, so the panels blur it themselves with CSS `backdrop-filter: blur(6px)`, under `body.desk-mirror`. The window sets that class only while the mirror is shown. In close-up mode the class is off, so the engine's pass is the only blur and the view is not blurred twice.

Checks:
- The page builds. All 421 unit tests pass.
- Under Xvfb (SwiftShader), with the desktop window open:
  - the projector frame shows no blurred rectangle;
  - the desktop window in mirror mode shows the Field Lab frosted over the mirrored frame.
- Not verified here: the close-up glass. The desktop window's close-up draws nothing (all black, read back from its canvas) under SwiftShader at ×3.3, with or without the new glass call. The empty close-up is a separate problem, not caused by this change. It needs a check on Windows, both for the close-up itself and for its glass.

## 2026-12-18: microworld, the catalogue's organisms drawn as themselves

Step 5 founded the catalogue's organisms with SILT's nearest existing shapes. Each organism is now drawn with its own outline and interior, matching its entry in `docs/ORGANISMS.md` (section 4) and `docs/lookdev/organisms/silt_organisms_draft6.png` when zoomed in.

### Where the drawings sit in SILT's shape system

- The new file `microworld/src/silt/organisms.js` (`SILT_ORGANISMS_WGSL`) holds each organism's outline (a signed distance in the cell's own frame, within the shape atlas's reach `SHAPE_R`) and its interior light (`siltLook`).
- Each catalogue organism keeps the plan slot that `catalogue.js` already gives it: colonial sphere 0, spoked star 1, glass burr 2, twin jelly cell 3, lens 5, ciliated sphere 8, filament 10. With `SILT_PLANS`, those slots hold the catalogue's outlines instead of SILT's. New plan indices past 11 were not added, because `spriteFalloff` and the matter sprites reserve 12 and 13.
- Hooks in `DRAW_WGSL` (`src/shaders.js`):
  - `bodySD` returns the catalogue outline for a catalogue plan, so the shape atlas, the outline's reach, the necks and the contacts all follow it;
  - `bodyArea` and `bodyEdge` return the measured area and outline length, so a cell's light holds as it resolves, as SILT's does;
  - `cellColor` blends SILT's membrane and insides into `siltLook` from 5 to 12 px a radius (drawing rule 1's detail tier). Below 5 px the organism is drawn by SILT's far tiers in its species colour;
  - SILT's cilia and flagellar tails are not drawn on catalogue organisms. The ciliated sphere draws its own hair fringe.
- Light conservation: `siltLook`'s mean over the outline is normalised to 1 by a per-plan gain (`siltGain`), as SILT's cells are.

### The organisms

- **Colonial sphere:** a hollow ball whose cells are points on a near-hexagonal lattice, laid out on the sphere (front and back hemispheres), so the lattice crowds toward a brighter rim. It holds 3 to 9 daughter colonies as bright pigmented discs with their own dot pattern, some soft as if out of focus.
- **Twin jelly cell:** two granular cells joined at a waist, with a dividing line, inside one envelope with a faint halo.
- **Lens:** a pointed ellipse with a bright fringed wall, fine cross-striations, a bright line along its length broken at the middle, and a dark central band.
- **Spoked star:** 8 to 12 fine spokes from a bright centre, with a bead midway and a brighter bead at each tip, and a faint web between the spokes at mid length.
- **Glass burr:** a lobed translucent shell with short spines and a glowing core with faint rays.
- **Ciliated sphere:** a dark, clear interior with a hairline membrane, brighter on the lit side. Around it is a fringe of 72 short outward hairs, each bent a little to one side, which merge into a faint ring below about 12 px a radius. Inside are an off-centre granular mass, two or three ring vacuoles and sparse dust.
- **Filament:** each cell of the chain is a stretch of tube with rounded ends overlapping its neighbours', so the chain reads as one long body with an unbroken bright double wall and a faint central line. The caps' walls fade where neighbours overlap, so the chain shows no cross walls.
- **Copepod:** unchanged from step 6 (`src/silt/copepod.js`), drawn by the page's overlay as the catalogue's animal.

### The measuring harness

`microworld/tools/silt/organisms.mjs` renders the seven drawings at 12, 30 and 110 px a radius into a sheet, in headless Chromium WebGPU, using the same WGSL. It also measures each outline's area, outline length and mean light, and those values are written into `SILT_MEASURED`.

Usage:

```bash
NODE_PATH=$(npm root -g) node tools/silt/organisms.mjs --out sheet.png
```

### Founding

- Every new world founds all chosen founders, each with a fair share: the founding plan cycles through the chosen founders (the founder selector's choice, else all of `FOUNDABLE`), in place of the random weighted mix that could leave some out (`engine.js`).
- `seedMain` assigns the colonies to species slots in turn rather than at random.
- A cell's plan no longer depends on its role in SILT (`choosePlan`, `choosePlanAt`, `cellShape`). Before this change, the filament's second cell type was drawn as plan 3, the twin jelly cell.

### Limitations

- The filament is still a chain of cells (SILT's tree growth, as founded in step 5), not one particle. Its two ends are rounded, not tapered to a point, because a cell's drawing does not know whether it ends the chain. Its bend comes from the chain's shape.
- The ciliated sphere's interior is lighter than in draft6, because light conservation raises the whole drawing to a mean of 1 over its mostly empty disc.
- The elongation gene (`bodyAspect`) and SILT's flowing shears still warp every outline slightly, so a colonial sphere is not perfectly round.

### Checks

- The page builds. The draw module compiles with no WGSL errors in Chromium's WebGPU (SwiftShader).
- The harness sheet was compared by eye with draft6.
- Unit tests:
  - 422 pass;
  - the i18n audit passes after its ignore marker was moved;
  - `test/sim.test.mjs` passes when run alone (it timed out only under the full suite's load);
  - `test/linked.test.mjs` (the card page) fails in the same way on the previously committed tree, so this change did not cause it.
- Electron (SwiftShader) runs with no WebGPU errors. Without SILT feeding sand and water, the projector shows no living organisms, and the desktop close-up is black under SwiftShader (see the glass entry). The close-range look is therefore verified only through the harness, not in the running app.

## 2026-12-18: microworld, a smooth shore and the whole world in the desktop close-up

### The shore at SILT's own resolution

Cause: the floor lived only on the simulation's binning grid (`setSand` resamples SILT's height map onto it). The wall that holds cells back (`pondWith` in `simWGSL`) read that grid bilinearly. Bilinear interpolation changes slope at every cell edge, so the wet/dry contour is made of straight runs with a kink at each cell edge, and the cells stopped along those kinks. The drawing read the same grid through a B-spline, smooth but at the grid's coarse scale.

Change:
- `Engine._sandFine` (`src/engine.js`) writes SILT's height map at its own resolution, on the relief's scale, into a new region of the thermal buffer (`SAND_FINE`, after the ice; never saved). The region holds a header (on, map size, grid size, scale, rim) and at most `SAND_FINE_MAX` texels; a larger map is averaged down by whole texels. `dropSand` turns it off.
- `sandFloor(p)` (`sandFineWGSL` in `src/shaders.js`) reads it as a cubic B-spline with its analytic slope, so the shore is curved at every zoom (C2 continuous). Like the grid's B-spline in the post pass, it never undershoots the texels around it, which an interpolating cubic would beside steep sides. The sandbox's rim is a wall, eased in over one unit at its inner edge where the grid's rim cells begin.
- While SILT's sand is the floor, `sandFloor` replaces the grid floor in:
  - the simulation's wall (`pondWith`);
  - the drawing's shore and dry floor (`pondPost`, which also feeds the dry-floor cache);
  - a stranded cell's drying (`dryShown`, via `floorAt`) and the annotations' dry test.
  The simulation's other fields (water temperature, ice, freeze order) stay on the grid.
- SILT already smooths the heights over time and commits only changes that persist for 0.5 s, with hands never committed (`SandBridge`), so the page receives a settled floor.
- The projector: the shore now follows the sand at SILT's resolution rather than the grid's, so its position can move by part of a grid cell where the sand has detail finer than a cell. Its shape stays smooth, as before.

Check: a test render (headless Chromium WebGPU) of a synthetic dug floor (160 × 120 map, 40 × 30 grid) at 100 px a unit. The old wall's contour shows straight runs and corners at the grid's cell edges; the new contour, from the same WGSL as the app, is a smooth curve.

### The whole world in the desktop close-up

Cause: the close-up's final pass (`fsPlain`) was built for the specimen viewer and the cards' portraits. It draws only the scene (cells, matter, stone) with bloom and the light. It leaves out what the main view's composite draws over the scene: the water's surface, the murk, the dry floor and the pool's edge.

Change: a new fragment entry point, `fsDesk` (`POST_WGSL`), with its own pipeline (`pDesk`) and bind group (`_deskBGOf`: the close-up's scene and bloom, the frame's post uniforms, the heat field and the sea). The desktop window's close-up and its loupe ask for it (`world: true` in `src/deskview.js`). Like the loupe's pass without its lens, it draws, at the close-up's own view:
- the water's surface bending the view and focusing the light;
- the heat's shimmer and bubbles;
- the murk and the floor's light;
- the dry floor, the pool's edge and ice (`poolOver`; the dry floor is worked out per pixel, as there is no stone cache at this view);
- the hand's shade and instrument;
- the eyepiece sensor.

It leaves out the main view's trails and its eyepiece field stop and dust, which belong to the main view's own frame. `fsPlain` is unchanged, so the cards' portraits (`src/studiorender.js`, which shares it) are unaffected.

### Checks

- The page builds. The sim, draw, post, note, listen and flagella modules compile with no WGSL errors (Chromium WebGPU, SwiftShader).
- Unit tests: 424 pass. Only the card-page test (`test/linked.test.mjs`) fails, as it did before this change.
- Electron (SwiftShader), fed by SILT's test terrain: no WebGPU errors.
- Not verified here: how the zoomed-in desktop view looks. Under SwiftShader that view stays black, as it did before this change (see the glass entry), and the world grows too slowly here to show cells on the shore.

## 2026-12-18: microworld, the catalogue's organisms drawn from Shelby's scripts

Shelby's instruction overrides the catalogue's earlier "do not port the scripts": `docs/lookdev/organisms/draft.py`, `draft2.py` and `draft3.py` define each organism's geometry, and that geometry is now ported into SILT's renderer in WGSL (`microworld/src/silt/organisms.js`). SILT's twelve cell shapes and its tree-growth plans are no longer used for catalogue species: a catalogue genome's `shape` is `16 + index` (`SILT_SHAPE0`), `cellShape`, `choosePlan` and `choosePlanAt` return the plain plan for it, and flagella are not drawn for it. The earlier plan-slot hooks in `bodySD`, `bodyEdge`, `bodyArea`, `appendages` and `cellColor` were removed.

### How each organism is drawn

- The scripts' strokes become gaussian splats and chains of splats (`siltSplat`, `siltLine`), each splat's width floored at SILT's stroke weight (0.75 px as a gaussian, `SILT_STROKE`), so fine lines keep their light as they narrow below a pixel. Random counts in the scripts (granules, hairs, spines, spokes) are drawn from jittered grids and angular sectors seeded per cell, so the drawing is stable from frame to frame.
- Single-cell organisms (lens, spoked star, glass burr, ciliated sphere) draw the whole organism from `lens()`, `spokestar()`, `burr()` and `ciliate()` on each cell. The scripts' light direction is kept: in the image frame for the ciliate, in the body frame for the lens and the copepod, as the scripts place it.
- Colonial sphere (`colony()`): drawn per body. The hull is SILT's jelly rim; each member cell draws its share of the lattice of small points, clipped by the planes to its kin neighbours and bond partners (`siltPlanes`), and the best-fed cells are drawn as daughter colonies (bright pigmented discs).
- Twin jelly cell (`twin()`): cells are paired by mother and daughter (`siltBody`), and each pair is drawn as one twin cell, both halves granular, joined at a waist inside one envelope with its halo; the lower seed of the pair draws one half and the higher the other.
- Filament (`filament()`): each cell draws its stretch of one continuous tapering tube with a bright double wall, taking its mother and daughter from the body walk and its depth along the chain for the taper.
- Copepod (`copepod()` in `draft3.py`): a pass of its own in the engine's scene (`siltPodWGSL`, `Engine.setPodLooks`), drawn in both views, the pose blending from antennae spread at rest to swept back during a hop. The 2D overlay drawing that preceded it was removed.

### Level of detail and light

Detail follows the catalogue's section 2: SILT's sprite below about 3 px, the outline tier when somewhat closer, the full drawing from about 6 to 9 px a radius. At every tier the drawn light is scaled so that its sum equals the sprite's (π/3 × luminance), from per-term integrals measured once on the GPU by `microworld/tools/silt/organisms.mjs` and kept as `SILT_SUMS`; zooming therefore resolves an organism without brightening or dimming it.

### Open points

- `docs/ORGANISMS.md` section 4 begins "One particle is one organism", but this instruction draws the colony, the twin and the filament per body, across several particles. The newer instruction was followed; the catalogue text was not changed.
- SILT has no two-cell limit on the twin's bonds, so a twin body can hold more than two cells; the drawing pairs them by mother and daughter.
- The colony's hull is still SILT's jelly rim pass, not restyled to the script's hull.
- The copepod was not rendered in the measuring sheet, so its look has not been checked here.
- Fixed while checking: a stale reference to the removed copepod overlay (`deskGL`) stopped the page from starting.

## 2026-12-18: the testing rule

On Shelby's instruction, testing stopped: the unit tests then running were stopped, and no test, gate, benchmark or headless simulation is run from now on (see Testing, at the top). `microworld/CLAUDE.md` was moved with `git mv` to `microworld/docs/dev-tools.md`, with a header saying it is kept as a reference, and its references in `microworld/docs/development.md`, `microworld/docs/performance.md` and `microworld/tools/adapter.mjs` now name the new file.

## 2026-12-18: microworld, the twin's pairs, the colony's hull, and the catalogue's simulated unit

- `docs/ORGANISMS.md`, section 4: the opening paragraph now says that SILT's cell is the simulated unit; that the colonial sphere, the twin jelly cell and the filament are bodies of several cells drawn as one organism; that the lens, spoked star, glass burr and ciliated sphere are single cells; and that the copepod is one animal.
- Twin jelly cell bodies hold exactly two cells (`src/shaders.js`, `siltTwin`). A twin cell keeps one bond at most (its second slot is always cleared) and takes none by contact. When it divides, it marks the daughter to bond to it (bit 30 of its intent's action word) only if it is alone: it keeps no bond and none keeps it. A pair is therefore a mother and her first daughter; a later daughter is born alone and starts a pair of her own at her own first division. The drawing (`siltBody`) now reads the pair from that single bond rather than from a walk of mothers.
- The colonial sphere's hull follows `colony()` in `draft.py` in place of SILT's jelly rim for that species (`fsJellyRim`). The jelly field's kernels carry, in the spare channel of its second target, whether they belong to a colonial sphere, and where they do the rim pass draws a hairline at the hull's edge (SILT's stroke, without the jelly's wobble) in the script's pale-green wall colour, with the wall brighter just inward of it, where it is seen edge-on (a shell's projected thickness grows as 1/√t toward its limb), and none of the jelly's milk, cloud, fibrils or debris. A burst's fluid and flash are kept.
- Checks: the build and a WGSL compile of the drawing and simulation shaders. Nothing was run or measured, by the testing rule.

## 2026-12-19: microworld, the colonial sphere drawn as one sphere

The colonial sphere drew each cell of a body as a whole small colony (a daughter disc and its own lattice), so a body read as a mat of mini-colonies inside an irregular jelly outline. Following `colony()` in `draft.py`:

- One sphere a body (`src/silt/organisms.js`, `siltColonyBody`, `siltColonyColor`). When its draw record is built, each colony cell walks its body over its bonds, kept and keeping, up to 48 cells. The cell of lowest id is the body's drawer. It finds the sphere's centre (the mean of the cells' places), its radius (to the farthest cell's edge), its number of cells, and its best-fed cells (up to 9, a quarter of the body), and draws the whole sphere over a quad that holds it. The other cells keep only their sprites' share as detail fades in, and are not drawn once it is full.
- The sphere as the script draws it. About 1,400 somatic cells are drawn as points on the sphere (a cube's faces gridded 15 a side at equal angles, each node jittered), front and back, the back dimmer and wider, so they crowd toward the limb where the wall is seen edge-on. The gel wall is a faint pale-green hairline at 1.015 of the radius. The best-fed cells are drawn as daughter discs at their places (radius 0.11 to 0.17 of the sphere's, kept inside 0.78 of it), the last violet and dim. The light is summed analytically and scaled to the body's cells' sprites together, so a body neither brightens nor dims as it resolves. The jelly hull is no longer drawn for this species, and the previous session's restyling of that hull was removed.
- Bounded and round (`src/shaders.js`, `siltBodyFull`). A colony cell that divides first counts its body over its bonds; at 40 cells, the daughter is born unbonded and starts a colony of her own (bit 31 of the mother's intent's action word). SILT's joining rule already keeps a lone cell from joining a body and keeps bodies from fusing, so a body never passes 40 cells. Its compactness comes from its tight adhesion.
- Bond lines (`siltBondLong`, in `vsLine` and `vsBridge`): no bond is drawn longer than two cell diameters (four radii of the larger cell), for every species, so no thread is drawn across open water. The bonds themselves are not broken: only their drawing is limited.
- Limitations: the drawer must be in the view's records for its sphere to be drawn, so a body whose drawer lies just outside the view's margin is not drawn until it enters. A daughter's size and blur follow its rank among the best-fed, so a change of rank can change a disc's look. The measuring tool no longer measures the colony, as its light is now summed analytically.
- Checks: the build and a WGSL compile of the drawing and simulation shaders. Nothing was run or measured, by the testing rule.

## 2026-12-19: microworld, long bonds break

On Shelby's choice, bonds past two cell diameters now break in the simulation as well as going undrawn (`src/shaders.js`, `siltBondMax`: four radii of the larger cell, 0.34 world units a unit of size). Each step, a cell drops any kept bond stretched past that length, and a free slot takes up a kin cell only within it. SILT forms bonds out to `linkR` (0.42 world units), which is longer than this limit for a cell of size 1, so without the second rule a loose species would form bonds and break them again at once. The rule applies to every species, including trees and filaments, whose bonds rest near touching; a strand pulled past the limit now parts the body. Checks: the build and a WGSL compile of both shader modules; nothing was run, by the testing rule.

## 2026-12-19: microworld, the terrain not drawn

On Shelby's instruction the microworld no longer draws the terrain, in the projector or the desktop window (`src/shaders.js`, `siltNoTerrain`, true while SILT's sand is the floor). Dry ground and open water are plain black, so on the sandbox the sand itself is the landscape. Removed from the drawing:

- the shoreline: the meniscus's bright contact line, the glow of the surface rising to it and the film's sheen (`poolOver`);
- the water's surface: its bending of the view, the light its waves focus, and the wave crests' sheen and shading (`surfaceAt`, `surfaceNear`, which also cover the storm's sea);
- the dry floor's texture: its mud, cracks and stains (`poolOver`; the stone cache's `fsMudCache` no longer works it out).

The simulation reads the floor exactly as before: where the water is, where cells can live, and where they strand and dry. The murk, the suspended debris, the ice, the hand's shade and the organisms (with their own drying on dry ground) are still drawn. Checks: the build and a WGSL compile of the post shaders; nothing was run, by the testing rule.

## 2026-12-19: microworld, SILT's ecology with the catalogue's drawings up close

On Shelby's change of approach, the microworld's simulation and colour are SILT's again, and the catalogue (`docs/ORGANISMS.md`) now defines only how a species looks up close.

- Restored to SILT's original (as imported unchanged): founding from its archetypes and random sparks, with its food-pyramid and niche rules (`src/engine.js`); random hues that drift freely at mutation, and the shape gene drawn and mutated as before (`mutateInto`, `randomInto`, `src/genome.js`); every species' choice of plan by role and traits (`choosePlan`, `choosePlanAt`, `cellShape`); the eater's interior haze (0.52); flagella for every free swimmer. Removed: the catalogue founding and its fair-share seeding (`src/silt/catalogue.js` deleted), the twin's one-bond pairs, the colony's 40-cell cap, the breaking and the undrawn state of bonds past two cell diameters, and the palette-bound hue drift. No cap on colony size is applied.
- SILT's Microworld window: the Founders checkboxes are removed (`src/Microworlds/MicroworldControl.cpp/.h`); the copepod limit remains, under its own heading. The page no longer accepts a `founders` command or reports founders.
- Kept: the sand bridge and floor, the projector and desktop windows, SILT's settings window, hands, the glass fix, the smooth shore, the undrawn terrain, the SILT title and the copepod.
- From genome to organism (`src/silt/organisms.js`, `siltOrgOfG`): a tree is a filament; a calcifier is a spoked star if it is a producer bonded by glass threads, else a glass burr; any other eater is a ciliated sphere; a producer that forms no bonds is a lens, one in a jelly sheath a colonial sphere, and any other bonded producer a twin jelly cell. The mapping reads the genome alone (the thread test reads the drawing's bond-kind table, `bondSp`), so the copepod's prey (`podPrey`: species drawn as colonial or ciliated spheres) agree between simulation and drawing.
- Level of detail (`siltOrgAt`, `SILT_FULL_PX` = 30 px a radius, the start of SILT's full close-range tier, `fineLOD`): below it SILT's drawing is unchanged at every tier; from it the catalogue drawing replaces `cellColor` as a hard switch. A cross-fade is not possible, because a body's drawing record (`siltBody`, `siltColonyBody`) overwrites the bond and morph fields `cellColor` reads. In full detail a body drawn as a colonial sphere draws no jelly hull; each organism takes its species' SILT colour.
- Known limitations: SILT's flagella are drawn at every zoom, including on cells drawn as ciliated spheres in full detail. Without a size cap, a large jelly body is drawn as several overlapping spheres, each around a local lowest-id drawer of up to 48 cells. A colony cell at the threshold may differ from its drawer for a frame while sizes differ by role.
- Checks: the build, a WGSL compile of the drawing, simulation and post shaders, and a compile and link of the SILT app. Nothing was run or measured, by the testing rule.

## 2026-12-19: water and land from the sand alone

As in the original AR sandbox, water and land now come only from the sand: there is no fixed dry area.

- The test terrain (`src/Microworlds/TestTerrain.*`) is an untouched sandbox in place of the slope, mound, channel and hollow: sand levelled at 100 mm, with a natural unevenness of 60 broad bumps and dips of at most 2.5 mm each (sigma 25 to 80 mm) and four very low rises of 13 to 19 mm (sigma 45 to 80 mm), from a fixed seed, so every reset gives the same sandbox. The field is held as a 2 mm grid and sampled bilinearly (`heightAt`). The old tide-pool renderer's emitter now sits at the middle of the left edge (`emitterHead`, `emitterDirection`), as there is no channel.
- Sculpting without a Kinect: on the Sand preview of SILT's Microworld window, left-drag raises sand and right-drag digs it, with a soft brush (a raised cosine of 40 mm radius, 60 mm/s at its centre; `TestTerrain::sculpt`). With "Test hand on the preview" on, the preview is the test hand instead. The changes are kept until "Reset sand", which levels the sandbox again and returns the water to its default. Sculpting in the microworld's desktop window was not added: its mouse already drives the view, the loupe and the hands, so it is not simple, and it would need a new message from the page back to SILT.
- The default water level (`ofApp::updateSandBridge`) is the sand's median height plus 10 mm (`WaterAboveMedianMm`), so flat sand is mostly water with only the highest bumps and the low rises dry. It is set on start, after a calibration or base-plane update, when the sand's source (Kinect or test sandbox) or its height range changes, and after Reset; then it is held at that height, so building up makes land and digging makes deeper water. It replaces the colour map's sea level as the default. The Water level slider still overrides it; its "Default" button (and Reset sand) returns it to the default, worked out afresh from the sand.
- Checks: the SILT app compiles and links. Nothing was run, by the testing rule.

## 2026-12-19: the catalogue's organisms at every zoom, the sand that changes the world, a uniform background

Three corrections from Shelby.

**1. Only the catalogue's organisms, at every zoom.**
- Drawing (`microworld/src/silt/organisms.js`, `siltOrgAt`): every living species is drawn as the organism its genome maps to at every level of detail, through `siltColor`'s own tiers: a round point in its colour below 2.8 px a radius (SILT's living-cell sprite is a round falloff, `spriteFalloff`, shapes 0 to 11), the organism's outline ring from 2.8 to 6 px, and the full drawing from 6 to 9 px on. A colonial sphere's other cells keep their sprites' share until the drawer's sphere is in full detail. The motion-blurred cells (`fsTubeLive`, the pipette's bore) take their taps from the same drawing.
- SILT's appendages are not drawn for any species (`SILT_ORGS` in `src/shaders.js`): no bridges (`vsBridge`), no bond lines but a spoked star's glass threads (`vsLine`), no jelly hulls (`vsJellyField`), no flagella (the flagella pass is not run, `src/engine.js`). SILT's finish (bloom, colour handling, stroke weight) stays.
- Simulation: no tails (`tailCell`, `bondTail` and the tail bud are off), no beating stalks or swimming trees (`growOf` reads no beat), no nets (`bondKindOf`, and `bondKindLike` in `src/genome.js`), and a tree grows only as the filament's single chain (`growOf`: never branching, no curl, no pattern, no depth). The genes stay in the genome but are read as off, so they cannot arise by mutation. Ecology, colour genetics and mats are SILT's.
- The spoked star's thread test now reckons its own bonds' kind from the genome (`bondKindOf`) instead of the world's bond table (`bondSp`): the pipette's bore draws from genomes of its own and binds no table, so the earlier mapping (111a206) made its pipeline's bind group invalid (a WebGPU validation error, "Number of entries (10) did not match the expected number of entries (11)", found by the headless check).

**2. The sand changes the world.** The path SILT's filtered floor → the WebSocket frame → `setSand` → the simulation's floor (the thermal buffer's floor block and SILT's fine sand, read by `pondWith`) was intact. Two things kept sculpting from changing the world:
- The water followed the sand. On the sandbox the pool's level was a quantile of the sand (`Engine.pondLevel`: the era's share wet), so piling sand raised the water with it and digging lowered it, and the share of dry ground never changed. The water now stands at SILT's height, as in the AR sandbox; only an event that draws the water down (a drought, `levelDrop`, set in `src/climate.js`) bares that share more of the sand.
- On the test sandbox, sculpting with the mouse raised sand faster than the floor's settling, so the rise passed `handRiseMm` and was held out of the floor as a hand for `handSettleSeconds` (3 s). The test sandbox has no hands, so SILT no longer looks for any there (`SandBridge::submit`, `detectHands`); a change reaches the floor about 0.5 to 0.7 s after it settles. With the Kinect, a heap left by a hand now becomes sand after 1 s still (`handSettleSeconds` 1.0, was 3.0); a hand held still on the sand for a second is then taken as sand until it lifts.
- Stranded cells dry and fade within a few seconds: SILT's tunables (`microworld/src/main.js`) set `dryCyst` 0 (no cell rests as a cyst on dry sand) and `dryCost` 0.5 a second (was 0.08). Digging opens water that is colonised from its edges by SILT's own drift and division.

**3. A uniform background.** While SILT's sand is the floor, the drawing treats every pixel as open, deep, level water (`pondPost` returns that), so nothing in the background follows the terrain: no shallows, edges, dry-floor shading or surface over the shore. Debris is drawn the same wet or dry (`dryShown` is 0 for matter). The murk was already uniform. The simulation's wet test (`pondWith`) still reads the sand.

**Check (the one allowed for this task).** The page was run headless (Electron, Xvfb, SwiftShader) against a stand-in sand link that sends flat wet sand, then raises three quarters of it above the water. The first run found the bind-group validation error above (fixed). The second ended when SwiftShader's GPU process hit Chromium's 60-second watchdog. The third, with the watchdog off and 32,768 particles, reported no console errors or warnings and no WebGPU validation errors; the page took the sand as its floor (status `sand: true`, water 0.38 of the relief's scale). SwiftShader ran the world too slowly for any cell to be counted alive, so the stranding after the raise could not be observed: that the changed frame changes the simulation's floor is not confirmed by this run. The SILT app compiles and links.

## 2026-12-19: microworld, whole twins and nothing clipped

Shelby: in mats the twin jelly cells drew as flat-backed, pointed "house" shapes with a stub and a straight bar inside.

**Cause.** Each twin cell drew only its half of a twin shared with its partner (its mother, else its daughter), centred halfway between them and sized to their distance. In a packed sheet a cell's mother or daughter is rarely beside it (up to 4 radii off), so the half was drawn far larger than the cell's quad (`siltReach` 1.95 radii) and cut off by it: the flat backs and points are the quad's edges, the stub and bar the cut-off envelope and dividing wall. The other half, drawn by the partner, never met it.

**Fix** (`microworld/src/silt/organisms.js`).
- Twin: every twin cell draws a whole `twin()` (draft2.py) about itself, turned along its partner when the partner lies within `SILT_TWIN_NEAR` (2.2 radii), else along its own heading. Its lobe radius is `SILT_TWIN_R` = 0.68 radii, so twins in a sheet of touching cells pack envelope to envelope as `silt_organisms_draft10.png` shows; its light is conserved over the whole twin (`area` = R²). Its reach is now 1.35 radii, (1.465 + 0.45) R, envelope and halo included.
- Filament: a cell's stretch runs to halfway along each link, so a link to a mother or daughter far off would have been cut off by its quad the same way. Links are drawn only to a neighbour within `SILT_FIL_LINK` (2.5 radii); a longer link is drawn as two ends. Its reach is now 1.8 radii.
- Ciliated sphere: its hairs reach 1.25 radii, past its quad's 1.2; now 1.3.
- Every quad (`pointCell` in `src/shaders.js`, the colony's drawer's included) gains a margin of three stroke widths and a pixel, `(3 × SILT_STROKE + 1) / px` radii, so the outline tier's ring (a gaussian of SILT's stroke, wide in radii at 2.8 px a radius) is not cut at the quad's edge.
- Checked by organism, for halves across cells and for clipping: the colonial sphere is drawn whole by its drawer over a quad that holds it; the lens, spoked star, glass burr and ciliated sphere are single cells, each within its reach; the copepod has its own pass and quad (1.1 lengths).

**Render (the check allowed for this task).** `tools/silt/organisms.mjs --render` (new: `tools/silt/scenes.mjs`) runs the microworld's own `siltColor` and `fsPod` headless (Chromium, SwiftShader) over small mats of each organism, each cell over the quad `pointCell` gives it, at 2.2, 4.5 and 30 px a radius (point, outline, full drawing); `tools/silt/sheet.py` lays the tiles out beside `silt_organisms_draft6.png` in `docs/lookdev/organisms/microworld_render.png`. The cells' fragment inputs, view and sprite falloff are stubbed with SILT's definitions; the scene's bloom, trails and colour handling are not applied (the sheet is tone-mapped alone, exposure 2). The first render showed whole twins overlapping more than in draft10 (lobe radius 0.77); 0.68 packs them as draft10 does. No other organism differed from draft6 in its form. The measuring tool's stubs were also brought up to date: it no longer compiled after the genome mapping joined the organisms' WGSL.

## 2026-12-19: microworld, the hands and the sand front as Touch's rod; nothing dies of the sand

Shelby: pushing sand must work like SILT's Touch rod, and nothing dies from it.

**Every touching hand is a rod at full size.**
- SILT (`src/Microworlds/SandBridge.cpp`, `findHands`) now sends each hand's contact with the sand: the centre of its texels lower than `touchMm` above the sand, and the radius of a disc of the same spread (√2 times their root-mean-square distance from the centre, plus half a texel). The frame's protocol is version 3, twelve floats a hand (`microworld/src/sand.js`). The preview's test hand has a contact of 0.03 of the width while it touches.
- `microworld/src/silthands.js`: every hand touching the sand is a Touch rod at its contact, as wide as the contact (`HANDS.finger`, the fingertip's reach, is gone), except the hand setting down what it carried, which neither pushes them away nor draws them up until it lifts (as before). The followed hand still draws up with the pipette as it lifts out of the water and carries what it took.
- `microworld/src/hand.js`, `setRods` and `rodWords`: each rod dips in as Touch's rod does when pressed (`EASE.dip`), is out of the water at once when its hand lifts, sweeps what it passed since the world last stepped (`stepped`), and leaves SILT's wake: the same `wake()`, now run for each rod with its own stroke state, its eddies in the hand's shared twenty (`WAKE.n`), their size the largest rod's.
- The simulation (`microworld/src/shaders.js`): `rodPush` is now `rodPushAt` for any rod, unchanged; `handPush` adds every SILT rod (`sim.siltRods`, `sim.siltRodR`, up to `SILT_RODS` 8), each pushing from where the last left the point. The Sim uniform grew from 976 to 1136 bytes (`SIM_BYTES`; the step ring's stride from 1024 to 1280). A lean step is never taken while a SILT rod is in.

**The moving sand front is a rod too.**
- `Engine._sandFront` (`microworld/src/engine.js`): with each sand frame, every grid cell whose floor rose since the last frame (by more than 0.2 % of the relief's range; SILT has already filtered the Kinect's noise: a difference must persist `settleSeconds` before it reaches the floor it sends) and now stands above the water is marked with the step (`SAND_RISE`, a block after SAND_FINE in the thermal buffer, never saved; cleared with a new world and when the sand goes).
- `siltFrontPush` (in `handPush`): for 45 steps after, what lies on a marked cell above the water is pushed down the sand's slope to the water's edge (the distance the floor's slope there gives, plus 0.3 units), at most 0.8 units a step: swept ahead of the sand into the water, as the rod pushes what lies under it to its rim, cells and grains alike, never buried.
- Dug sand: the floor is lower from the frame that carries it, and the water stands in the hollow from that step on (the water's height is fixed; nothing flows in). SILT's persistence filter (`settleSeconds` 0.5) applies to digging as to piling, so a hollow reaches the microworld about half a second after it settles. With the Kinect, sand pushed up beside a hand is held with the hand (it has risen more than `fingerMm`) until the hand leaves; the hand's own rod pushes meanwhile.
- Mouse sculpting on the test sandbox goes through the same path: the sculpted heights → SandBridge's filter → the frame → `setSand` → the front.

**Nothing dies of the sand.** SILT's `dryCyst: 0, dryCost: 0.5` (`microworld/src/main.js`, from the entry "the catalogue's organisms at every zoom") are removed: SILT's defaults apply (`dryCyst` 0.25 a second, `dryCost` 0.08), so a cell still left on land rests as a cyst and wakes when the water returns.

`test/silthands.test.js` is updated to the rods (not run, by the testing rule). The page builds, its WGSL compiles without errors, and the SILT app compiles and links.

## 2026-12-19: the filament removed from the catalogue

The catalogue is now seven organisms: colonial sphere, twin jelly cell, lens, spoked star, glass burr, ciliated sphere and copepod (`docs/ORGANISMS.md`).

- No species grows as a tree. `TREES_ON = false` (in `shaders.js` and `genome.js`) gates every reading of the tree bit of `dev.x` (the growth plan's first gene): in founding, mutation (`grow[0]` is held below 0.5), the growth plan, the body code, the statistics and the studio. A species that carries the tree gene in a saved world therefore grows as an ordinary bonded producer, drawn as a twin jelly cell or a colonial sphere by the existing mapping, and no long chain forms.
- Founding still draws the tree's random number, so each archetype's random stream, and the founders it produces, stay as they were apart from the tree bit.
- Removed: `SILT_ORG.filament` (the copepod is now index 6), its branch in `siltOrgOfG`, its drawing (`siltFilament` and its helpers), the chain-walking in the body code, its light sums and its reach, and its founder colour in `palette.js`. The request named `SILT_LOOK`; no symbol of that name exists, so it was read as the filament's look entries, `SILT_SUMS` and `FOUNDER_COLOURS`.
- The look-development tools (`tools/silt/organisms.mjs`, `scenes.mjs`, `sheet.py`) draw seven organisms. `docs/lookdev/organisms/microworld_render.png` still shows the filament row; it needs a headless re-render, which the testing rule leaves to Shelby or to a granted exception.
- SILT's archetype named "filament" remains as a founder type; it no longer grows as a tree. SILT's old renderer (`OrganismForm.h`, `TidePool.cpp`) still lists a filament and is left in place, as instructed earlier.
- Build: WGSL check without errors, page built. Not run, under the testing rule.

## 2026-12-19: copepods in the interface, up to 32

- Cap. `POD_MAX` is 32 (it was 4). The copepods stay in the Sim uniform: 32 slots add 448 bytes, for 1584 bytes in all, well inside a uniform buffer, so no storage buffer was needed. The uniform's layout is now computed from `POD_MAX` (`SIM_PODS_AT`, `SIM_RODS_AT` in `engine.js`), and the step ring's stride grew from 1280 to 1792 bytes to hold it. The page packs its copepods into the first slots, so the shader's loop over them (`podTakes`) ends at the first empty slot instead of reading all 32 for every cell.
- SILT, Microworld → Copepods: the slider "Copepods (at most)" runs from 0 to 32 (default 2). An **Add copepod** button beside it sends `addCopepod`; the microworld drops one into open water at once (`createCopepods().add`, at a random wet place), and the button is disabled while the pool is full.
- Field Lab census: a Copepods line under the counts, with how many live and their average energy, updated a few times a second.
- Specimen panel: a click on a copepod (in the desktop window, the loupe or the page; it is tested before cells, along its body from mouth to tail fork) selects it. The panel shows "Copepod" with its energy, meals eaten, young laid, age, length and whether it is resting, hopping or escaping (an escape is a hop away from a hand or off dry sand). It follows the copepod while it lives, and the specimen close-up is centred on it. When it dies, the panel keeps its last record and says how long ago it died. Each copepod now keeps its age, young laid and escape state (`podRecord`).
- The desktop window's camera does not follow a selected copepod, as it does not follow a selected cell.
- Build: WGSL check without errors, page built, SILT compiled and linked. Not run, under the testing rule.

## 2026-12-19: copepods as steering agents

The copepod's motion (`microworld/src/silt/copepod.js`) is now a steering agent in the manner of Reynolds (1999, "Steering Behaviors for Autonomous Characters") [verify the reference before citing in the thesis], with the hops kept.

- Continuous motion. Each copepod has a cruising velocity and a heading. Every step the steering forces (each a desired velocity minus the current one, weighted) are summed and limited to a maximum force (2.5 L/s², L a body length). The heading turns toward the resulting velocity at no more than 2.5 rad/s, and the cruising speed stays between 0.25 and 1 L/s (0.5 L/s nominal), so it never sits still and its heading is always defined.
- Wander: a target on a circle of radius 1 L, 2 L ahead, moved round the circle by a random walk (2.5 rad/√s, so independent of the step length).
- Seek: toward the centroid of the prey it senses, at 1.6 times its cruise (weight 1.5).
- Herd: away from hands lower than 150 mm over the sand within 6 L plus the hand's size, more strongly the nearer they are.
- Shore: it looks ahead along its heading (3 L, plus how far a burst still carries it); where that way crosses dry sand it steers toward the nearest way that stays wet (weight 4). A step from water onto dry sand is never taken, and stops a burst.
- Separation: away from other copepods within 2.5 L.
- Hops are bursts of thrust along the current heading that die away as exp(-t/τ), τ = 0.09 s, while the steering keeps turning it, so a hop changes no direction. A hop whose way would reach dry sand is shortened (to 3/4, 1/2 or 0.3) or waits.
- A startle (a hand within 3 L plus its size, below 150 mm) stays an escape hop: the heading turns toward the way away from the hand at up to 12 rad/s, smoothly, and the burst fires once it points within 0.6 rad of it. A stranded copepod turns the same way toward the nearest water within an escape hop and bursts there.
- The body and antennae are drawn along the heading, which follows the velocity; the antennae sweep back with a hop's burst only.
- The specimen panel's state reads "cruising" (between hops), "hopping" or "escaping" (turning to escape, or in the escape hop).
- `test/copepod.test.js` was rewritten for this motion: smooth turns, never still, the shore never crossed, a startle turning before its hop, steering toward prey, and the drawing along the heading. Its old drawing test referred to a function that no longer exists. Not run, under the testing rule.
- Build: page built. Not run.

## 2026-12-19: the copepod restyled after The Bibites

The copepod keeps its body plan from `draft3.py` (segmented body, legs, antennae, tail fork) and the pool's light style, and is drawn as a solid creature (`siltPodWGSL` in `microworld/src/silt/organisms.js`).

- Solid fill. The body and tail segments are opaque, filled with the copepod's orange: 1.2 times along its back (the midline) falling to 0.6 at its edges, the segment lines slightly darker, the gut a deeper streak along the axis. The copepod pass now blends "over" (premultiplied: what it covers is hidden), with the trail's constant on the scene as the cells have, so it covers what lies behind it. The fill is a surface brightness (`POD_FILL` 0.45 of its pigment at its brightness), not a conserved light; its rim, segment lines, legs, antennae and bristles keep the pool's conserved light and stroke weight, are drawn as light with no coverage (added over the fill and the water), and bloom with the rest. At the outline tier the body is also filled, under its ring; the point tier is as before.
- Eyes. Two large round eyes near the front replace the single eyespot: pale warm whites (`POD_COLOURS.eye`, now the whites' colour) with a rim, near-black pupils of 0.55 the eye's radius, offset toward where it looks, and a small highlight. Where it looks is its steering: the escape's way during a startle, else the prey it senses, else where it is turning, relative to its heading, limited to 1.3 rad and turning at up to 6 rad/s.
- Growth. A young one is laid with growth 0: half the adult's length (its reach and sensing scale with it), its body 1.35 times as wide, its tail and fork 0.6 as long, its eyes 0.085 of its length across their radius (0.06 as an adult). It grows linearly to the adult over 120 s while eating (a meal in the last 30 s, and energy above 0.25); a starving one stops growing. Copepods founded with a world, added, or come in from the edge are adults.
- The antennae sweep back with a hop's burst as before; the fork's bristles now also fold in a little (by up to 45 % of their spread).
- The per-copepod draw data grew from 8 to 12 floats (growth, gaze); `tools/silt/scenes.mjs` was updated to match.
- The copepod's light sums (`SILT_SUMS.copepod`) were measured for the earlier drawing. They still scale its lines; the fill is not part of them. Re-measuring them, and the render sheet, needs a headless run.
- `test/copepod.test.js`: a young one at half length; growth while fed, none while starving; pupils turning smoothly toward prey. Not run, under the testing rule.
- Build: the copepod shader and the main shaders checked without errors, page built. Not run.

## 2026-12-19: the copepod's body as a soft particle network

The copepod's body is rebuilt as a network of particles and springs in the manner of ALIEN's particle creatures, keeping the catalogue's body plan (`microworld/src/silt/podbody.js`). ALIEN's source was not read: the method is standard position-based dynamics (Müller et al. 2007; Jakobsen 2001) [verify both references, and how ALIEN's creatures are described, before citing in the thesis].

- Skeleton: 53 nodes. The spine has 9 nodes: the head, four body segments of the prosome and four narrow tail segments, each with the body's half-width there. Each antenna is a chain of 8 nodes from the head, each leg a chain of 3 nodes from the body's edge (four pairs, hung from the spine node nearest them), and each side of the tail fork 2 nodes (its tip, and where its bristles reach).
- Springs: neighbouring nodes are held at their rest length (stiff distance constraints). Each joint has a softer angular spring toward its rest angle, which rotates the joint's outer node about it. Stiffness by kind: spine 0.35, tail 0.18, antenna base 0.45, antenna joints 0.16, legs 0.5, fork 0.35, all scaled so the result does not depend on the substep.
- Integration: Verlet with water drag (6 /s) on every node, in substeps of at most 1/240 s, with six constraint relaxations per substep.
- Only the head is steered: the steering (copepod.js) moves the head node along a straight line over the step, and every other node follows through the springs. The copepod's place (x, y) is now its head node, and its mouth lies 0.1 of its length ahead of it.
- Muscles act on the rest shape. A hop is a stroke, rising over 0.04 s and decaying over 0.15 s: the legs sweep back by 0.9 rad, the tail joints flex by 0.28 rad to one side (alternating hop to hop), and the antennae fold back by 0.45 of the way to the swept pose; the drag folds them further, and the springs open them again as the copepod slows. At rest, slow small sinusoidal contractions run along the body (0.03 rad), the tail (0.07 rad), the legs (0.12 rad of paddling) and the antennae.
- Growth scales every rest length with the copepod's length and sets its proportions: plumper body, shorter tail and fork when young.
- Drawing (`siltPodWGSL`): each copepod's points (its spine nodes and half-widths, Catmull-Rom curves through its antenna and leg nodes at three samples a span, its fork and eyes) go to a storage buffer of 126 points per copepod, in lengths from its centre. The body is the smooth union of round cones between consecutive spine nodes (Quilez's round-cone distance [verify before citing], smoothly blended), filled and rimmed as before, with a segment line at each node. The antennae and legs are tapered lines through their curves, and the fork's three bristles fan from each tip toward its end node.
- Eyes: the large cartoon eyes are removed. There are two small solid black eyes (0.026 of the length in radius, 1.25 times that when young), one on each side of the head node at its widest, set just inside the outline; they move with the head node.
- `POD_COLOURS.eye` is now near black. The copepod's light sums (`SILT_SUMS.copepod`) are no longer measured by `tools/silt/organisms.mjs`, which keeps the last values. `tools/silt/scenes.mjs` draws its two poses from bodies built and stepped with `podbody.js`.
- `test/copepod.test.js`: the gaze test is removed; new tests check that the drawn points are finite, that the tail trails behind the head, and that a hop folds the antennae and they open again. Not run, under the testing rule.
- Build: the copepod shader and the main shaders checked without errors, page built. Not run.

## 2026-12-19: the copepod's soft body held together

In a headless swim the soft body collapsed: a spine joint bent to 117°, the tail came ahead of the head, and both
antennae ended on one side. Changes in `microworld/src/silt/podbody.js`, keeping the particles and springs:

- Anisotropic drag: each node's velocity split along and across the body's axis there (along the spine from its
  neighbours; on a limb, along the link to the node it hangs from), the across part damped ten times as strongly
  (`dragAlong` 4 /s, `dragAcross` 40 /s), after resistive force theory for slender swimmers [verify a resistive force
  theory reference, e.g. Gray and Hancock 1955, before citing in the thesis].
- The head's direction steered: the head node and the first body node form a rigid segment placed each substep by the
  steering's position and heading (the heading interpolated across the substeps).
- A nearly rigid prosome: its joints held within ±8° (stiffness 0.9); the tail's within ±25° (0.25); antennae and legs
  keep soft springs.
- Hard limits on every joint after the springs in each substep: the spine as above; an antenna's first joint within
  0.15 to 2.4 rad of the head's direction on its own side; its later joints within ±35° of rest; a leg's root ±10°,
  its other joints ±0.5 rad; the fork ±30°. Errors are clamped, never reinterpreted the other way round (`wrap()`
  removed). The limits are enforced exactly, from the head outward, by turning each joint's whole subtree rigidly, so
  no length and no joint further out changes. Each antenna node is also kept on its own side of the body's axis (a
  margin of 0.08 head segments); where its own joint cannot do this within its range, the joints nearer the head take
  up the rest, each within its range.
- Angular corrections on both sides of a joint where both nodes are free and of the same chain (the spine behind the
  head's segment; a limb past its root), half each. The first version of this diverged within three frames: a
  two-sided turn about the joint moves the centroid of its three nodes, and Verlet turned that shift into velocity
  that grew without bound. The three nodes are now shifted back so their centroid stays where it was, which makes the
  correction internal (no momentum added); the body is then stable.
- `bodyState` reports each joint's angle, its range at the last step and its bend (the angle on the spine and at an
  antenna's base; the turn from rest elsewhere).

Check (granted for this task): the headless swim (cruise 0.5 lengths/s, a hop every 1.5 s with a random turn of up to
±60°, 10 s at 60 frames/s), at turn rates of 12 rad/s and instant, seeds 1 to 8, each twice (32 runs): largest prosome
bend 8.0° (limit 8°), largest tail bend 25.0° (limit 25°), largest antenna joint bend 35.0° from rest (limit 35°), no
joint outside its range in any frame, each antenna wholly on its own side in 600/600 frames, and the tail behind the
head in 600/600 frames (nearest 0.49 lengths behind).

## 2026-12-19: copepods evolve, and their look shows it

Copepods now carry five functional genes (size, sense, flash, thrust, store) and four colour genes (shell, inner,
pigment, light), each 0 to 1, founders 0.5, inherited with a normal deviate of 0.05 a generation, clamped to 0..1,
with a generation count (founders 0). Benefits and costs as specified (`microworld/src/silt/copepod.js`, `traits`;
`docs/ORGANISMS.md`, Copepod). The copepod's look was rebuilt after Shelby's reference
(`docs/lookdev/organisms/copepod_reference.png`): a scalloped elliptical prosome with a mottled interior, oil drops
and a pigment star; luminous side spots; a tail of five rings with glowing cores; fans of bristles on the fork;
antennae with spines and feathered tips; ringed dark eyes; and a cloud of light left by a startle. Legs are no longer
drawn. The drawing reads each copepod's genes and colours every frame (`podLooks`, `podClouds`, packed by
`packPodDraw`; `siltPodWGSL` in `microworld/src/silt/organisms.js`), and the clouds are drawn as their own instances
in the copepod pass, behind the copepods. The specimen panel shows a copepod's colour swatches, its five genes as bars
and its generation; the census line shows the population's average of each functional gene.

Gene scales are clamped so the extremes keep the reference's body plan: the antennae scale from their roots, which
sit ahead of and outside the eyes, so they never touch them; every drawn feature lies within the copepod's quad
(its points' reach plus 0.3 lengths).

Where the specified ranges and "founders 0.5 reproduces today's values" disagree, the ranges were followed. At 0.5 a
founder is 9.5 mm long (before: 7 to 10 mm at random), senses 5.5 lengths (before: 5), escapes 6 lengths (before: 4
to 6), hops 1.3 times as far as before, and stores up to 1.2 (before: 1). Its drain at 0.5 equals POD.drain, as
before.

Sheet (rendered for this task, as asked): `docs/lookdev/organisms/copepod_genes.png`, a founder (startled) and each
functional gene at 0 and at 1 (the others at 0.5), drawn by the copepod pass's own `fsPod` in headless Chromium's
WebGPU (`microworld/tools/silt/copepod_genes.mjs`, laid out by `copepod_sheet.py`) beside the reference. A Gaussian
glow in the layout stands in for the bloom pass, which is not part of `fsPod`. The unit tests in
`microworld/test/copepod.test.js` were updated to the genes but not run (testing rule).

## 2026-12-19: the copepod's body as a kinematic drawing

The particle-network body (the ALIEN-style approach) is removed: `microworld/src/silt/podbody.js` is deleted, with its use in `copepod.js`, `engine.js`, the copepod pass, the tools and the tests. The copepod has no particle body, and no springs, integration or constraints. Its place and heading come straight from its steering (`copepod.js`, unchanged: cruise, wander, prey, shore, separation, startle, hops as bursts), and its body is laid out along the heading every frame (`microworld/src/silt/podpose.js`), so it cannot fold, flip or tangle.

- Prosome, eyes and antennae are rigid in the body's frame (u along it toward the head, v across it, in lengths). Its place is its head, at u = 0.45; its mouth is the prosome's front, u = 0.545.
- Tail: a follow-the-leader chain. The path the tail's root swam is kept (a little longer than the tail); each segment points from its joint toward the place on that path its own length further back, clamped to 20° from the segment before (the first from the body's axis). A jump of more than two lengths (the world's edge, a copepod placed elsewhere) lays the tail out straight again.
- Antennae: the reference's sweep, from the spread pose (draft15) toward the swept pose (draft3, `sweep`), driven by the burst speed's share of the hop's peak burst speed, eased with time constants 0.1 s in and 0.3 s out; a sway of 0.55 Hz adds up to 0.05 to the sweep and turns each antenna by up to 0.035 rad about its root, the two sides out of phase by π. Their length from the root scales with the sense gene.
- Tail fan: its opening eases (0.05 s in, 0.25 s out) toward the hop's thrust (its burst above half its peak), widening the setae's angles by up to 40 %.

The drawing is a port of `docs/lookdev/organisms/draft15_copepod.py` (`copepod()`) and `draft17_copepod_biolum.py` (`lights()`) into the copepod pass (`siltPodWGSL` in `microworld/src/silt/organisms.js`), in the scripts' order and with their constants: rim, halo and fill of the shell; segment lines; the interior mass (occluding 0.75 of what lies behind it, then lit); the pigment star; oil drops; the tail's elliptical segments, each now centred on its own joint pair; the feathered fan; antennae as the scripts' 160 spots drawn as one line, with beads and spines at their joints and four tip setae; black eyes with a rim and a glint fixed to the screen's upper left; and the lights, flaring by up to 1.9 when startled while its other colours dim by 0.15. The scripts' sums are kept as premultiplied light with the occluders' coverage, so the pass's over blend reproduces them. Founder colours are the scripts' (Oklch shell 0.78/0.15/235, inner 0.76/0.20/65, pigment 0.62/0.23/35, light 0.80/0.16/200), each scaled so its brightest channel is 1 (`unit()`). The scripts' blurred noise fields are replaced by a smooth value noise in the body's frame (cells of 0.0875 and 0.03 lengths) of about unit spread. The startle cloud is the script's: 420 dots at a flash gene of 0.5 (0.4 + 1.2 × flash of that), placed in the body's frame at the moment of the startle.

Genes drawn: size the length; sense the antennae's length and spines (round(9 + 16 × sense)); flash the lights' size and brightness and the cloud's density; thrust the fan's setae (length and spread, 0.7 to 1.4); store the oil drops (round(6 × store)) and the interior's saturation (0.4 to 1.6 of the inner colour's chroma). A young one is plumper (its width 1.35 at birth) with larger eyes (1.25), its tail shorter (0.6). Levels of detail: a soft point below 2.8 px a half-length; from 6 px the drawing without its fine detail (noise, oil drops, spines, feathering, tip setae); the full drawing from 9 px.

Not run (the testing rule): the unit tests in `test/copepod.test.js` were rewritten for the pose (its tail behind its head and each joint within 20° over ten seconds; the antennae sweeping back in a hop and spreading again), and `tools/silt/copepod_genes.mjs` and `tools/silt/scenes.mjs` now build the pose, but none of them was run, and `docs/lookdev/organisms/copepod_genes.png` still shows the earlier drawing. `POD_GAIN` (1.0) sets the scripts' light against the pool's and is untuned. Built: the page build and the WGSL check.

## 2026-12-20: what a hand carries, as organisms in scooped water

The organisms carried on a hand were laid out in a sunflower spiral about the palm (`drawCarry()` in `microworld/src/main.js`), which read as a geometric pattern. They now behave as organisms in a scooped drop of water (`microworld/src/silt/drop.js`, new):

- Mixed when scooped. Each organism the pipette holds is a unit: a body of bonded cells (a twin, a colony) is one unit, its cells packed together on a hexagonal lattice about its centre and turning as one; a card's newborn is a unit of one cell. A unit new to the drop takes a random place inside it, clear of the others where one can be found (40 tries); nothing of its place in the pool or of a pattern is kept. The drop is forgotten once the pipette is empty, so each scoop is mixed afresh.
- Moving inside the drop. The units are carried by the drop's flow: two counter-rotating swirls (vortices with soft cores of 0.3 drop radii, their centres half a radius from the drop's centre, the fastest speed 0.2 drop radii a second), their axis turning at 0.08 rad/s; each unit also drifts with an Ornstein-Uhlenbeck velocity (spread 0.04 drop radii a second, correlation time 1.5 s) and turns with half the flow's vorticity. After each step, four passes push overlapping units apart (a gap of 0.15 cell radii) and keep each inside the rim, so they never leave the drop and never overlap. The drop's radius follows the area of what it holds (at most 45 % of the drop's area is taken), at least 0.3 of the hand's, easing to a new size over 0.6 s.
- The water. The copepod pass draws the drop under the carried cells: a soft disc in the pool's water colour, lit faintly from the upper left, with a gentle rim, hiding 85 % of the pool under the hand (`DROP_WATER`, `DROP_RIM`, `DROP_COVER` in `siltPodWGSL`; `Engine.setDrop`).
- Spreading when set down. When the hand touches down, the drop is set down all at once (as many batches a frame as it takes), not cell by cell from a tip: each cell lands at its unit's place in the drop spread outward 1.6 times from the contact, its body's arrangement kept, and moves outward with the drop's spreading flow, 0.6 world units a second at the drop's centre to 1.6 at its rim, its body's cells sharing one velocity. As the drop's radius grows with what it holds, the spread scales with how many there are. The simulation then takes over.

Not run (the testing rule); the page builds and the copepod pass compiles. The water's colour and rim, the flow's speeds and the spread are first values, untuned.

## 2026-12-20: the hands' shade and how the pool answers it

A hovering hand's shadow takes away the light under it, and the pool responds: producers dim, colonial spheres flee the dark, eaters move in on weakened producers, copepods hide in it.

The shade (`microworld/src/hand.js` `SHADES`, `setShades`; `silthands.js`; `Engine.setSiltShades`)
- Every hovering hand casts a shade, not only the one followed: up to 8 shade discs (`sim.siltShades`, and `Post.shades` for the drawn shadow), replacing the single `sim.hand.lamp` for SILT's hands (the shade tool's lamp is left dark while SILT's shades are set). Each disc is the palm's, the same disc as its drawn shadow, and its edge is soft over the outer fifth of its radius, as the drawn shadow's.
- It takes up to 85 % of the light, all of that with the palm 50 mm over the sand, half at 300 mm (linear between, none from 550 mm), from the palm's mean height (`topMm`).
- It eases in and out with a time constant of 0.1 s, its position following the hand at once, so a sweeping hand casts a moving shadow. The slow responses come from the organisms.
- The simulation's light (`lightAt` through `lampLight`) is multiplied by what the shades leave (`shadeKeep`), so photosynthesis falls under them; the composite's scene light (`lightPost`) and drawn shadow (`shadeOver`) follow the same discs. The draw module's `sunAt` (the silt's sparkle) still sees only the shade tool's lamp.

Producers (lens, twin jelly cell, colonial sphere, spoked star, glass burr: photo above 0.55)
- Each producer's drawn brightness follows its photosynthesis under the shades, eased with a time constant of 1.5 s: fully shaded it fades toward 35 % of its lit brightness, and recovers at the same rate. The brightness is kept in the cell's colour, as its luminance against its role's colour (`SHADE_DIM` in `lifeMain`): SILT's colour mixes pull the hue as before, and the brightness is set after them. A cell more than 10 % below its lit brightness keeps recovering by this rule after its shade has gone; above that, the mixes restore it as before, so a pool no hand has shaded is drawn as before.
- Long shade: under a full shade photosynthesis runs at 15 % of its rate. Whether producers then stop growing after about 20 s and the weaker die after about a minute was not checked (the testing rule): it depends on each species' upkeep and the light it had, and `photo` was not changed. [To check on the sandbox: hold a hand low over a mat for a minute.]

Colonial spheres (Volvox): inside a shade (to 1.1 of its radius) a colonial sphere swims straight away from the shade's middle at its full swimming speed (its swim gene's thrust, as a swimmer with no photosynthesis would have; `VOLVOX_FLEE`). Other motile producers keep the shade tool's gentle push out of the shade's edge (`lightSlope`).

Ciliated spheres (eaters): an eater is drawn toward producers within its sensing range that are dimmed by shade (their colour's luminance against their role's colour, 0.9 down to 0.35), with a pull of up to 0.6 of its eating efficiency (`SHADE_LURE` in `senseMain`), so ciliates gather over tens of seconds where a shade was held.

Copepods (`microworld/src/silt/copepod.js`)
- Shade seeking: a gentle steering force (weight 1.2, wander's 1) up the slope of a smooth darkness about each shade (a Gaussian a shade's radius wide, times its share), felt to about three radii and fading in the middle, so they drift into a hovering hand's shadow and linger. The earlier herding away from hovering hands is removed.
- Startle: only a hand touching the water within 3 body lengths (plus the contact's radius), or a hand whose palm moves faster than 0.5 m/s within 3 body lengths (plus its radius). The palm's speed is measured between SILT's frames on the page's clock. SILT's frames carry the sandbox's real width in millimetres (see "2026-12-20: the sandbox's real size"); `SANDBOX_MM` (1000 mm) in `main.js` is only the fallback for a frame without it.

Desktop window: the Field Lab's census has a toggle, "Show the light field", that draws the hovering hands' shades over the desktop window's view (both the projector frame and the close-up) as faint cool discs, as strong as the share of the light each takes.

Not run (the testing rule): the page builds and every shader module compiles. `test/copepod.test.js`'s startle test now uses a touching hand, and a new test checks that a slow hovering hand does not startle a copepod and that its shade draws it in; neither was run. The strengths (`VOLVOX_FLEE`, `SHADE_LURE`, `shadeSeek`) are first values.

## 2026-12-20: the sandbox's real size

SILT now sends the sandbox's real width and height in millimetres with every sand frame, read from the existing Magic Sand calibration; no calibration step was added.

- Method (`KinectProjector::getSandboxSizeMm`). The four corners of `kinectROI` (Kinect pixels) are cast through the Kinect's camera model onto the base plane. The camera model is the pinhole encoded in `KinectGrabber::getWorldMatrix()`: pixel (x, y) at depth z lies at ((x·m00 + m03)·z, (y·m11 + m13)·z, z), so its ray is d = (x·m00 + m03, y·m11 + m13, 1). The base plane n·p + w = 0 (`basePlaneEq`) meets the ray at t·d with t = −w / (n·d). The width is the mean of the top and bottom edge lengths between the four points, the height the mean of the left and right edge lengths. A corner whose ray is parallel to the plane, or meets it behind the camera, gives (0, 0): unknown.
- Recomputation (`ofApp::updateSandBridge`): whenever the ROI or the base plane differs from the values last used, or the calibration or base plane is reported updated. The result is logged. With the test terrain (no Kinect) the size is the test domain, 1000 × 625 mm.
- Protocol: the sand frame is now version 4, with a 40-byte header; the width and height (f32, mm) are at bytes 32 and 36, and the heights start at 40. `microworld/src/sand.js` reads version 3 frames as before (`mm` null) and version 4 frames (`mm: [w, h]`, null when either is 0). The extent at bytes 16 and 20 is unchanged (projector pixels), so the world's aspect is still the projected image's.
- Use: `podHands` in `main.js` measures the hands' speed in m/s with the frame's width; 1000 mm remains the fallback.
- Not verified on the sandbox: the computed size should be compared with a tape measure of the sand area under the ROI. The ROI is the area the user drew in Kinect pixels, so the size is that area's, at the base plane's height, not necessarily the box's inner walls.


## 2026-12-20: one app, part 1: the plumbing

The microworld's desktop window becomes SILT's only interface; SILT runs out of sight as its service.

- Launch order reversed. `tools/microworld/start.{cmd,sh}` start the Electron app (`microworld/desktop`), which starts SILT itself: `bin/SILT(.exe) --service`, from `bin/` (`--silt PATH` or `SILT_EXE` name another; `--no-silt` starts none; `--debug-ui` is passed on). With SILT started, the page always connects to the sand link (`#sand`). Closing the app stops SILT: SILT reads its stdin until it closes, then saves and exits (`ofApp::parentGone`); the app waits for it up to 4 s, then kills it. A crash of the app closes the pipe too.
- `SILT --service`: the main window and the projector window are created hidden. The projector window is shown, floating above the pool's full-screen window, only while calibration projects its patterns (the chessboard of the projector calibration, the sand area drawn on the sand) or the sand's colour is measured under white light (`KinectProjector::needsProjector`, `ofApp::updateProjectorVisibility`); hidden, it draws nothing. Electron keeps the page drawing while it is covered (no occlusion tracking or background throttling).
- `--debug-ui`: the main window with SILT's former ImGui windows, for development. Without either flag SILT shows only a line saying how to start it. ImGui is not set up at all without `--debug-ui`.
- SILT's "Launch microworld" button (debug interface) starts the app with `--no-silt`, since that SILT is already running.
- The saved calibration (`calibration.xml`, `kinectProjectorSettings.xml`) is now loaded as soon as the Kinect opens (`KinectProjector::restoreSavedCalibration`), not only on RUN!, so the window knows at once what is calibrated.

### The control channel

JSON text messages on the sand link's WebSocket, beside the binary sand frames. `src/Microworlds/SiltService.{h,cpp}` on SILT's side, `microworld/src/silt/console.js` on the page's.

- Page to SILT, each with `"to": "silt"`:
  - `{op: "hello"}`: SILT answers with the schema, the values and the status;
  - `{op: "set", name, value}`: one setting, by name; SILT applies and saves it;
  - `{op: "do", name, ...}`: an action: `confirm` (the calibration's OK), `cancel`, `detectRoi`, `drawRoi`, `setRoi {x, y, w, h}` (Kinect pixels), `autoAdjustRoi`, `basePlane`, `calibrateProjector`, `showRoi {on}`, `start` (Magic Sand's RUN: the projector handed to the pool), `stop`, `waterDefault`, `resetSand`, `sculpt {u, v, sign, dt}`, `testHand {on, x, y, touch}`, `measureSand`, `quit`;
  - `{op: "preview", which: ["depth", "color"], hz}`: preview images wanted (an empty list stops them).
- SILT to page, each with `"silt"` naming its kind:
  - `schema`: every setting with its name, label, group, type (`float`, `int`, `bool`, `color`), range, step, unit and help;
  - `values`: the current values, sent on hello and whenever they change (checked twice a second, so a change from SILT's debug interface or a measurement reaches the page);
  - `status`, twice a second: SILT's frame rate; the Kinect (open, fps, resolution); the projector (a second display found, resolution, SILT's window shown); the sand area (defined, rectangle, being drawn); the base plane (found, equation); the calibration (calibrated, state setup, calibrating or running, the step's text and level, the prompt awaiting OK); the sandbox's size in mm; the sand (source, frames sent, height range, water height, hands);
  - `preview`: `{which, w, h, data}`, a 320 × 240 JPEG in base64 (the depth image, near bright, or the colour camera), at the rate asked (4 a second by default);
  - `error`: `{text}`.
- The microworld's own messages to SILT (its status and saved worlds, for SILT's debug interface) carry no `to` and go to `MicroworldControl` as before; SILT's commands to the world (`{cmd: ...}`) are unchanged.
- Settings (by name): `sand.water`, `sand.waterChosen`; `filter.smoothing`, `filter.noiseMm`, `filter.settleSeconds`, `filter.handRiseMm`, `filter.handSettleSeconds`, `filter.handMargin`, `filter.fingerMm`, `filter.fingerTexels`, `filter.touchMm`; `kinect.spatialFiltering`, `kinect.inpainting`, `kinect.fullFrameFiltering`, `kinect.quickReaction`, `kinect.averaging`; `pool.autoEvents`, `pool.copepods`; `colour.sand`, `colour.compensation`, `colour.blackLevel`; `calib.showRoi`.
- SILT's settings files stay the single source of truth: the Kinect's filtering in Magic Sand's `settings/kinectProjectorSettings.xml`, everything else in `settings/silt.json` (written a second after the last change and on exit; read at start). The page keeps no copy of its own: it shows what SILT sends back. The water level and its filter were not saved before; they are now. The microworld's look (glow, optics, grain, exposure, trails, specks) stays the page's own setting, as it was.

### The window's frame

- The desktop window has tabs along the top (Setup · Pool · Field Lab) and a status bar along the bottom: the Kinect, the projector and the calibration as coloured dots (cyan ok, yellow in progress or missing display, orange error, grey unknown), the pool's frame rate, SILT's, and the sand frames sent; the last error for 8 s. Clicking the bar opens Setup. The world's view lies between the two bars (`#desk-stage`); in Setup it is hidden and draws nothing.
- The window opens on Setup when anything is uncalibrated or SILT has not answered within 3 s, and on the Pool otherwise.
- The Field Lab panel shows on the Field Lab tab only; the specimen panel on the Pool and Field Lab tabs.
- The rows built from SILT's settings use the page's own components (`.opt` rows, `.vol-row` sliders, On/Off chips); their words go through `tr()` in the page (`settingText`), SILT's English labels being the fallback.

Not tested on the rig (the testing rule): the hidden windows, the floating projector window over Electron's full-screen window on Windows, and stopping SILT through stdin.

## 2026-12-20: one app, part 2: the Pool tab

Everything in SILT's former Microworld window is in the desktop window's Pool tab (`microworld/src/silt/poolpanel.js`), a panel docked to the left of the pool's view, in the page's own components (sections with cyan rules, `.opt` rows, chips and buttons):

- Run: Start or Stop, New world, the speed (0.25× to 16×, logarithmic; 1× and Fast), the particle count (16 k to 524 k), and a readout of the world's time, living cells, species, era and phase.
- Copepods: `pool.copepods` (kept by SILT) and Add copepod, with how many are in the pool.
- Saved worlds: save with an optional name; load and delete each.
- Look: glow, darkfield optics, film grain, exposure, trails and specks. These stay the page's own settings, as they were.
- Pool events: one button per event, End for the one under way, and `pool.autoEvents` (kept by SILT).
- Sand: the source (Kinect or test sandbox), the water's height in mm, the hands; `sand.water` with Default (enabled once the level was set by hand); the pointer's tool on the view; Level the test sand. A Filter disclosure holds the nine `filter.*` settings.
- The test sandbox is worked on the pool's view itself (`deskview.setTool`): Sculpt (left button raises, right digs; held still it keeps going, about 30 strokes a second, each with its time) and Test hand (hovering shades the water, the left button touches). Inspect is the view's own drag, zoom and click. Sculpt is offered only while the sand is the test sandbox; leaving the tab sets the pointer back to Inspect.
- The world's commands go through the page's handler for SILT's commands (`siltCommand`), so the Pool tab and SILT's debug window act alike; the world's status is one function (`siltStatus`) for both.

## 2026-12-20: one app, part 3: the Setup tab

`microworld/src/silt/setup.js`: a guide with the steps listed on the left (number, name, a coloured state and a one-line state) and the chosen step on the right: what it needs, the calibration's progress and its message (ok, in progress or error), its actions and settings, and below them the live view that goes with it. It opens on the first step not done.

1. Kinect: connected or not, with its frame rate; the depth view (SILT's preview, near bright). The Kinect's depth filtering (`kinect.*`) is in a disclosure.
2. Sand area: Find automatically (Magic Sand's detection from the depth: it asks for flat sand first), Take the base plane (from the sand as it lies, flattened; new: `KinectProjector::acquireBasePlane`, which Magic Sand only did inside the projector calibration), Fit to the projected area (Magic Sand's Auto Adjust ROI, once calibrated). The area is drawn on the depth view; dragging a corner moves it (the opposite corner stays), dragging from elsewhere draws a new one; on release it goes to SILT (`setRoi`), which saves it. The area's size in mm is shown.
3. Projector: Calibrate the projector (Magic Sand's automatic calibration: the chessboard at ten places, low then high, with a board over the sandbox halfway), Cancel while it runs, a progress bar from Magic Sand's step text, and `calib.showRoi`; the colour camera's view with the sand area. SILT's projector window is shown over the pool only while it projects.
4. Water: `sand.water` and Default; the live sand from the sand frames the page receives, blue under the water (darker deeper), sand above it, hands as rings.
5. Colour on the sand: Measure the sand's colour (SILT's projector window shows white for 1.8 s; the colour camera is averaged over the sand area after 1.2 s, brightest channel scaled to 1), `colour.sand` (or picked), `colour.compensation`, `colour.blackLevel`; swatches of the pool's colours on this sand, uncorrected and corrected; the colour camera's view.
6. Start: a checklist of steps 1 to 5 and Start the pool (enabled once the Kinect, the area, the base plane and the projector are done): the sand area is taken off the sand and Magic Sand's RUN is given; the Pool tab opens. Back to setup undoes it.

- Magic Sand's messages that wait for an OK (flatten the sand, cover the sandbox with a board, a failure) appear in the step that started them, with OK and Cancel. Magic Sand's step texts come from SILT in English.
- The correction for coloured sand is applied by the page to the projector's image, as a CSS filter (an SVG `feComponentTransfer`, sRGB) on its canvas: per channel, out = in × slope + intercept, with gain g = 1 − k (1 − min(a) / a_c) for the sand's colour a and compensation k, and the black level b mapping in ≤ b to 0: slope g / (1 − b), intercept −b g / (1 − b). Full compensation makes a neutral colour reach the eye neutral on this sand, at the cost of brightness. The desktop window copies the canvas itself and so shows the pool uncorrected. This interpretation of "colour compensation and black level" is mine: [check that it is what was meant]. The Kinect's colour camera adjusts its own white balance and exposure, so a measured colour is approximate; the picker corrects it.
- Previews are asked only while a step that shows one is open, on the Setup tab (depth for steps 1 and 2, colour for 3 and 5), and stopped otherwise.

## 2026-12-20: one app, part 4: clean up

- Launch order, in short (details in part 1): `tools/microworld/start.{cmd,sh}` → the Electron app (`microworld/desktop`) → `SILT --service`, hidden, with its stdin held by the app; the app's close ends SILT's stdin, SILT saves its settings and exits, and the app stops it after 4 s if it has not. The projector window appears only for calibration patterns and the colour measurement; otherwise the projector shows the pool.
- Control channel, in short (full list in part 1, "The control channel"): on the sand bridge's WebSocket, JSON beside the binary sand frames. Page to SILT: `{to:'silt', op:'hello'|'set'|'do'|'preview'}`. SILT to page: `{silt:'schema'|'values'|'status'|'preview'|'error'}`. Settings live in `settings/silt.json` (Kinect filtering in Magic Sand's `kinectProjectorSettings.xml`); the page reads and writes them only through the channel.
- SILT's ImGui panels (Sandbox, Status, Microworld, Tide pool, Look bench, the style preview and the sand preview in the Microworld window) are not set up or drawn in a normal run; they exist only with `--debug-ui`. The registration of the tool windows and their ini handler (`SiltWindow::setup`) now also happen only with `--debug-ui`: before, they ran in service mode without an ImGui context, which would have stopped SILT at start.
- Removed: the Species window (`ofApp::drawSpeciesWindow`, its registration and menu item) and `TidePool::drawSpeciesGui`, the old cell app's species table and affinity matrix. The `Species` line left in an existing `imgui.ini` is ignored. `SiltMatrixEditor` stays, as the style preview uses it. SILT's own tide-pool renderer (`TidePool`) stays in place, reachable through `--debug-ui`.

## 2026-12-21: night feeding and dawn

Two additions to the hands' shade (see "the hands' shade and how the pool answers it"), both built on one new field.

The light's history (`Engine._siltLight`, `Engine.lightAt`; `SILT_LIGHT`, `LIGHT_TAU` and `lightChange`, `dawnAt`, `dawnSlope` in `microworld/src/shaders.js`)
- Per grid cell, the page keeps the share of the light the hovering hands' shades leave now (as `shadeKeep`), that share smoothed exponentially over `LIGHT_TAU` = 3 s, and their difference: positive where a shade has just lifted (dawn), negative where one has just fallen. A full shade (0.85 of the light) lifted after a long hold gives +0.85, which decays as e^(−t/3 s).
- It is computed on the page, a step at a time, because only the shades (known to the page) change this light quickly; the Tide's bands and the season change over minutes and are left out. Only the cells under a shade since the field last settled are worked (a box), each shade over its own cells; once no cell differs by 1e-3 and no shade is left, the field is zero again and costs nothing. The difference goes to the simulation as a block of the thermal buffer (`SILT_LIGHT`, a word a grid cell after `SAND_RISE`, never saved), read bilinearly (`lightChange`).
- The Field Lab's light-field toggle now also draws this difference over the desktop window's view: gold where the light has just risen, blue where it has just fallen, as strong as the change, beside the shade discs as before.

Night feeding (copepods; `microworld/src/silt/copepod.js`, `podPrey` in `shaders.js`)
- Copepods also eat the species drawn as lenses (diatoms), as real copepods graze diatoms, beside colonial spheres and ciliated spheres.
- Darkness at a copepod (`darkAt`: 0 in full light, 1 under the deepest shade, from the shades as `shadeKeep` computes them) scales its feeding: its sensing range up to `POD.nightSense` = 1.5 times, and its mouth's reach up to `POD.nightCatch` = 2 times. Every prey within the mouth's reach is eaten each step, so a cruising copepod's catch grows with the width it sweeps, its reach: doubling the reach doubles the catch rate. In full light it feeds as before.
- Its lights' calm glow scales from its brightness in full light to `POD.nightGlow` = 2 times in deep shade (`PodOne.e.z`; in the full drawing the spots' calm glow, the startle's flare added on top as before; at the projector's scale the lights' share of its point), so copepods gathered under a hand show as clusters of light.
- The intended chain: shade weakens the producers (they dim with their photosynthesis), ciliates gather on the weakened prey (`SHADE_LURE`), copepods gather in the dark (`shadeSeek`) and feed there on both, and on the lenses.
- [Not checked (the testing rule): whether a hand held still for about a minute leaves a visibly grazed patch with copepods in it. To check on the sandbox; if it does not, adjust only `POD.nightCatch` and `POD.nightSense`.]

Dawn when a shade lifts
- Producers flare (`lifeMain`, `DAWN_FLARE`, `DAWN_FROM`): where the dawn (the light's rise over 0.85) is above `DAWN_FROM` = 0.6, a producer's drawn brightness is pulled above its lit brightness, by up to 0.4 in proportion, rising with a time constant of 0.15 s and settling back with 0.5 s. After a full shade held long, it peaks at about 1.4 times its lit brightness some 0.45 s after the shade lifts and is back within 3 % about 2 s later (worked out from these constants, not measured). The flare is kept in the cell's colour as the dimming is, and the settling back acts only while a dawn is present, so producers no hand has shaded are drawn as before.
- Colonial spheres swarm back (`VOLVOX_DAWN`): on top of fleeing a shade, a colonial sphere swims up the slope of the dawn (its positive part, from central differences 1.5 and 4 cells wide, so it is felt a few cells outside a lifted shade's rim), at up to 0.8 of its own swimming, full from a slope of 0.05 a world unit; so they pour into the space a hand has just left, and the pull fades as the field settles.
- Copepods leave the returning light (`POD.dawnFlee`, `POD.dawnSlope`): where the light is rising, a copepod steers down the dawn's slope (from `Engine.lightAt`), out of the lifted area, and its shade seeking draws it on to whatever shade remains; once the field has settled, only wander and the rest remain.

Not run (the testing rule): the page builds and every shader module compiles. A new test in `test/copepod.test.js` (night feeding's reach, sense and glow; turning away from a dawn) was written and not run. All strengths are first values.

## 2026-12-22: fix: a new world stopped at 0:00

"Cannot read properties of null": a new world dropped only the light history's `lightNow`, leaving `lightPast`, `lightDiff` and `lightBox`, so `Engine.lightAt` (which checked only `lightDiff`) read the null `lightNow` when the copepods asked for the light. Now `Engine._resetLight` drops all four together (and zeroes their GPU block), `_siltLight` sizes them again whenever any is missing or not the grid's size, and `lightAt` returns null unless all three arrays exist at the grid's size (the copepods take null as no light history). `Engine` is now exported, for the new test `test/lightreset.test.js` (a new world, on another grid, with copepods present and stepped: their lookups must not throw), which was written and not run (the testing rule).

## 2026-12-22: the shade's effects made visible

- Dawn was compiled out: `_stepLean()` returned true as soon as no shade was left, so the lean `lifeMain` (with `IDLE_HAND`) ran while the light history still held a dawn, and the flare and the colonial spheres' return never ran. It now returns false while `lightBox` is non-null (the light history still settling).
- A realistic test hand: the test hand's size (`SandBridge::Params::testHandSize`, was a fixed 0.04) is a setting, `sand.testHandSize`, "Test hand size" in the Pool tab's Sand section, default 0.08 of the sandbox's width (about an adult hand's shadow on a 1 m sandbox).
- The drawn shadow no longer hides the dimming. The composite lit the scene with the shades' light taken away (`lightPost` included `shadeKeepPost`), so everything under a hovering hand was relit to about 15 % before the overlay darkened it further. The scene is now lit without SILT's shades (`lightSeen`, in `sceneLit` and the field pass); `lightPost`, with them, is left for the light and tide maps. The overlay (`shadeOver`) is the only drawn shadow: the shades' covers combined and capped at `SHADE_DRAWN` (25 %), so at most 25 % darker however many overlap. What shows under a hand is the producers' own dimming (to `SHADE_DIM.x`, 35 %).
- Not yet verified visibly: see the verification question raised with the user (the headless page runs at about 0.012 simulated seconds per second here).

## 2026-12-22: duckweed in focus

SILT's out-of-focus duckweed drawing (the green haze, mottled by a blurred net, and the roots) is replaced by a raft of fronds in focus, as `docs/lookdev/organisms/draft18_duckweed.py` draws them (`raft()`, `frond_sdf()`). The event itself is kept: when it comes, how long it stays, its colony (`frondOf`), its shade (`duckShade`) on the simulation's light.

Drawing (`duckRaftOver` in `microworld/src/shaders.js`, called from `poolOver`, so above everything in the water, in the main view, the loupe and the close-up)
- Fronds as `frond_sdf()` (`duckFrond`): an ellipse half its length long and 0.45 of it wide, lopsided by up to 12 %, with a wedge-shaped notch cut at the base. Clusters of one to four share the notch: a mother, and daughters pointing back from it, spread a radian apart, 0.55 to 0.85 of its length. Each cluster has its own tone, which sets its green between the reference's (L 0.76 to 0.84, C 0.19, hue 146 to 118), as in the reference's `fg`.
- Each frond's light is the reference's: a body 0.30 to 0.55 of its green, brighter toward the tip; 0.18 of the deep green toward the base; three veins; a highlight; a rim. Fronds lie over one another in a random order. The two uppermost at each pixel are laid as the reference lays them, each hiding 92 % of what lies under it. The shadow each frond casts just outside its edge (0.6, falling off over 0.08 of its length) darkens the fronds under it. The result passes through the reference's soft shoulder (1 − e^(−1.25 x)), and the water between fronds is darkened by 0.6 of the raft's shade.
- The raft: clusters lie on a jittered grid in the colony's own frame (`DUCK_SPACING` = 1.3 frond lengths apart, so they drift and turn with it), each evaluated with its eight neighbours. A cluster is present by its depth inside the colony's shade, jittered, so the raft covers what `duckShade` shades, densest in the middle and ragged at the edge. The middle holds more daughters per cluster.
- Growth: some daughters are there from the start. The rest bud during the event, over `DUCK_GROW` = 300 s, sooner in the middle, each growing from 0.3 to its full size over `DUCK_BUD` = 20 s. The event's age reaches the composite as `Post.duckC.x` (`eng.duckAge`, from `eventAt`).
- Size: a frond is `K.duckFrond` = 0.52 world units long (8 mm at the catalogue's scale, as giant duckweed, Spirodela, is; common duckweed is 2 to 4 mm, too small to see on the projector). On the projector it is about 10 px. Below `DUCK_DETAIL` (9 to 15 px a frond) it is drawn as its fill and rim only.
- Hands: each hand touching the water leaves a push (`Engine._duckPush`, from SILT's rods): a hole 1.15 of the rod's radius wide. What lay there is pressed into a ring around it (radially, s → √(s² + R²)), so the raft farther off is undisturbed. Each push fades over `DUCK_CLOSE` = 1 s, so the raft closes up behind a moving hand. The eight most recent are kept. The simulation's shade is not opened by a push.

The event (`microworld/src/climate.js`)
- The pool is bounded, so the raft no longer wraps round the world. An event made with the pool's size (`ev.w`, `ev.h`) keeps its colony's center within the pool, its drift reflected at the edges, and in its last 120 s (`DUCK_EXIT`) drifts off the nearest edge, slowly at first, until the whole raft is past it. It is no longer faded out. `duckShade` (in the shaders and `src/flow.js`) no longer wraps. An event saved before this keeps the old fade.

Not run (the testing rule): the page builds and every shader module compiles. The raft has not been seen.

## 2026-12-27: duckweed checked against its reference sheet

`docs/lookdev/organisms/silt_duckweed.png` arrived after the raft was written. Its fronds, clusters, notch nodes, veins, highlight, rims and black water match the port. Two differences were corrected in `duckRaftOver`:
- Glow. The sheet's `finish()` adds back 0.35 of the image blurred by about a tenth of a frond's length, so every frond has a soft halo. The composite's own bloom is taken from the scene before the raft is drawn, so the raft had none. It now carries its own (`DUCK_GLOW` = 0.35): each frond's light is raised by 0.35 × 0.8 (the blur's share inside it), and outside its edge a halo of half its blurred light falls off over 0.1 of its length. Below the detail threshold the halo goes with the rest of the detail.
- Clipping. A cluster's center could be jittered far enough that a frond's tip from two grid cells away fell outside the 3×3 cells searched, and was cut straight. The jitter is now at most 0.075 of a cell, so every frond (at most 1.15 frond lengths long) lies within the cells searched.

Not run (the testing rule): the post shader compiles and the page builds.

## 2026-12-28: shaded producers did not visibly dim — the cause was the colour's 8-bit storage, not the drawing

Report: the shade reached the simulation (the Field Lab's light overlay showed it) and shaded producers lost energy, but nothing visibly dimmed. The suspicion was that a drawing tier normalised a producer's brightness away.

The drawing check (one exception to the testing rule, asked for this task)
- A development hook, `Engine.dimProducers(f)` (reached only through the page's `__silt.eng`; there is no setting in the interface), multiplies every producer's `p.col` by f once. The page's development hook now also carries `deskView`, so a tool can set the desktop window's camera.
- With the world paused, one frame was rendered before and one after `dimProducers(0.35)`, headless (Electron with SwiftShader): the projector's full view, and the desktop window's close-up at a mid zoom and at the full-detail tier.
- Every tier kept the dimming. At the full view, each producer's peak display value fell to a median of 0.69 of what it was, against about 0.62 expected for 0.35 in linear light (bloom and the background make up the rest), and the other cells did not change. At the close-up, a producer's outline fell to about 0.6 after the background was taken away; its bright centre fell less, about 0.85, because it lies high on the display's tone shoulder. The algebra agrees: in `siltColor`, `siltColonyColor`, `siltWall`, `siltSecond` and the light conservation, every term is proportional to the cell's colour, so a scale on `p.col` passes through unchanged. No drawing path discards a producer's brightness, and none was changed.

The cause
- `lifeMain` eases a producer's brightness toward its target by about 1 % of the gap each step (1 − e^(−dt/1.5 s)). `p.col` is stored in 8 bits a channel, and `pack4x8unorm` rounds to the nearest level. Near the target the step is less than half a level, so the rounding put the colour back every step, and the producer stopped partway.
- Measured headless with a hovering hand over the producers: under the shade they fell from 0.94 to 0.68 of their lit brightness and stopped there, against a target of about 0.42 at the shade's centre. Unshaded producers dimmed by the hook stopped at 0.58 on their way back up, against a target of 1. So a shaded producer dimmed only a little, and the difference between shaded and unshaded cells was small.

The fix (`microworld/src/shaders.js`, the producer brightness block in `lifeMain`)
- The new colour is rounded stochastically before it is stored: each channel is rounded up with the chance of its fraction of a level, so the eased step is kept on average. Nothing else changes, and only producers under a shade, flaring or recovering are touched.
- Measured again: under the hand, producers fall to 0.44 within about 4 simulated seconds (the target is about 0.42). Unshaded producers recover from 0.35 to 0.91 within 4 s, where the block hands back to the colour mixes by design.

Sheet: `docs/lookdev/shade_dim_check.png`. Part 1 is the dim check at the three zooms, rendered with the fixed build (the fix touches only the simulation, so the drawing is the same in both builds; the check on the build without the fix gave the same result, as described above). Part 2 is the measured brightness under the hand and on recovery, before and after the fix. Frames taken with the shade on were left out: in those worlds the hand stayed over the producers for only about 2 simulated seconds, and the colonial sphere steered out of the shade, so they compared different cells.

## 2026-12-29: husks as the catalogue's dead forms

SILT's husk drawing (the folded membrane, `huskLight`) was replaced by a dead version of each catalogue organism (`docs/ORGANISMS.md`, Husks).

* Simulation (`src/shaders.js`): every death that makes a husk (starved, old, scalded, dried, killed, grazed, needled) records the organism in `info` bits 6 to 8 (`HUSK_FORM`, `huskInfo`, `huskForm`). Those bits held a living eater's search image, which a dead cell no longer needs. Dung clears them. `huskForm` uses `siltOrgOfG` with a thread estimate (a calcifier, loosely bonded, without jelly), as the simulation cannot run the drawing's hashed bond-kind choice.
* Drawing (`src/silt/organisms.js`): `siltHuskColor` and one function per form (`siltHuskLens`, `siltHuskStar`, `siltHuskBurr`, `siltHuskColony`, `siltHuskTwin`, `siltHuskCiliate`). The lens and star reuse the living drawings with the fill and glow taken out; the others are drawn afresh in the same strokes. Rot breaks the husk into the cells of seven jittered sites, which drift outward and drop out one by one (`siltHuskFrag`).
* Colour (`huskTone`, `huskRot`): the death colour, drained toward a pale grey-brown as it rots, and dimmed. The glass parts keep a tint of that colour.
* Size by form (`huskSize`): glass shells keep their size (0.95 of the cell), soft bodies shrink (0.75), dung stays a pellet.
* Used in `matterColor` (shape 12) and in `ghostFinish`, so a dying cell fades into the same form the husk keeps. Rot timing and food role are unchanged.
* Sheet: `docs/lookdev/organisms/husk_forms.png` (alive, fresh, half rotted, nearly gone), rendered headless by `microworld/tools/silt/husks.mjs`, as the request allowed for this task.

### Husk rot reworked (the same day)

The first version painted dark cracks across a husk and dropped whole sectors, so the "nearly gone" husks looked clipped by straight edges. Now (`src/silt/organisms.js`):

* Rigid husks (`siltHuskPieces`): two or three straight cuts, offset a little from the middle, make four to seven pieces. Each piece is drawn by moving the point back through its piece's translation (out from the middle, a little aside) and rotation (about the piece's middle), so pieces separate with real gaps and sharp, one-pixel edges. They fade together, each at its own pace, and occasionally one drops out late.
* Soft husks: the body (fill, granules, creases) fades first. The outline alone breaks into 26 arcs (`siltHuskArcs`), weighted by nearness to the form's outline (`siltHuskOutline`), so inner creases are not cut radially. Fine specks (`siltHuskSpecks`, from a jittered grid within the outline, brighter at the rim) drift outward and fade.
* No clipping: the drawing uses 0.8 of the quad (`SILT_HUSK_PAD`), and `huskSize` enlarges the quad by 1/0.8, so the world size of a fresh husk is unchanged. Nothing is drawn past the quad.
* The sheet `docs/lookdev/organisms/husk_forms.png` was redrawn with each tile spanning the husk's whole quad and a faint frame at its edge, so any clipping would show. It was checked before pushing.

### Rigid husk pieces drawn additively

In the reworked rot, each point of a rigid husk was drawn from the one piece covering it most. That piece's region includes the empty space around its part of the shell, so where pieces overlapped after moving, an empty region blacked out the shell of another, as black X shapes and wedges on the lens and glass burr. Now every piece covering a point adds its own light (`siltHuskPiece`, summed in `siltHuskColor`), so overlapping pieces never hide each other. The pieces also separate further (translation 0.15 to 0.2 of the quad per unit rot). By half rotted there are gaps of background between them. Between 0.5 and 0.8 rot, all but two or three pieces (chosen by the cuts) go, and those last ones fade, so "nearly gone" shows two or three faint pieces, well apart. The lens, being long and thin, is cut three times across its length into four segments, and its two end segments are the ones that last. The cost is one drawing evaluation per piece (four to eight) for a rigid husk at close range. The sheet was redone and checked before pushing.

### Glass burr breaks feathered across the glow

The glass burr's pieces ended in straight lines across its soft rim glow and spines. A piece's edge now carries its signed distance in pixels (`SiltPiece.edge`). For the glass burr, the edge is feathered over two pixels, except where the point lies on the hard skeleton (`siltHuskBurrCore`: the rim's line and the rays, within about 1.5 px), where it stays sharp at one pixel. The other rigid husks keep sharp breaks. The sheet was approved with this change, and pushed with it.

## 2026-12-29: husks split by cause of death

With every death leaving a catalogue dead form, the pool filled with bright husks. Now only deaths under shade do.

* Shade measure: a new grid field, `SILT_DARK` (after `SILT_LIGHT` in the thermal buffer, never saved). It holds the hovering hands' shade (1 minus the light they leave) smoothed over `SHADE_TAU` = 10 s, kept by `Engine._siltLight` beside the 3 s light history and written with it. It is zeroed when the field settles and on a new world. Only the hands' shades count; the duckweed's shade and the slow light of the Tide and season do not.
* Mark: `huskInfo(info, kind, pos)` sets `HUSK_FORM` (bits 6 to 8) to the organism plus one only if `diedShaded(pos)`, that is, the smoothed shade at the cell's grid cell exceeds 0.5 (light below half of full). Otherwise it clears the bits. In lean steps (no hands, `IDLE_HAND`) no death is shaded.
* Drawing: form 0 is SILT's husk, restored exactly as it was before the catalogue husks: `huskLight` (the folded membrane), the original `huskCol`, size 0.62, and the original colours when eaten or going to silt, in `matterColor`, `spriteOfWith` and `ghostFinish`. Forms 1 to 6 are drawn by `siltHuskColor` as approved (`husk_forms.png`).
* Energy, food value and rot time are unchanged for both kinds; the split is in the drawing only.
* Check (allowed for this task): a grown world with no hands, run headless from this build and from `090d720` (before the catalogue husks), comparing the frames and counting husks with a form mark.

## 2026-12-29: "Could not allocate particle memory" after the husk split (58031d2)

Cause: `diedShaded` (through `huskInfo`) reads the thermal buffer (binding 18). `resolveCount`, one of the passes that call `huskInfo`, had not bound it before. Its auto layout therefore grew to 9 entries, while the engine's binding list (`cpDefs.resolveCount`) still gave 8. `createBindGroup` failed validation inside `allocate()`, and `allocDown` reported every failed try as "Could not allocate particle memory on this GPU", hiding the real message. The failure is the same on SwiftShader as on a real GPU; the earlier headless husk check never reached a running world either. The storage buffer limit was not involved: with thermal, `resolveCount` binds 8 storage buffers, under the 10 the engine requests.

Fix: binding 18 added to `cpDefs.resolveCount`. Every simulation entry point's bind group was then checked against its auto layout in headless Chromium (SwiftShader, limit 10), and all match.

Diagnostics:

* `labelLayouts()` labels every pipeline's bind group layouts as "<pipeline label> group <n>", so validation errors name the pipeline.
* In `allocate()` each bind group is made in its own validation scope. A failure is recorded by name with the GPU's message (`allocError.bindGroups`), logged with `console.error`, and shown on the error page below the allocation message ("The GPU reported (validation): ...").
* Bind groups made when late pipelines land (`_cpBind`) carry the pipeline's name.
* At startup each compute pipeline's binding list is compared with the device's `maxStorageBuffersPerShaderStage`, and in `allocate()` each bind group's storage buffers are counted against the same limit; any over it is logged as "[silt] storage buffer limit: ...".
* Lesson: a new buffer read in a shared WGSL function changes the auto layout of every entry point that calls it, and `cpDefs` must follow.

## 2026-12-29: the shade's effects made obvious on the projector

The interaction rule at the top of these notes now governs every effect of a hand. For the shade, each step was given a time in real seconds at speed 1x (a simulated second is a real second at 1x) and tuned to it:

- **Drawing.** The drawing path was searched again for any place that normalises a producer's brightness. None exists: `spriteOfWith` multiplies the stored colour (`p.col`) by the cell's own fed brightness and the view's gain, and the catalogue drawing (`siltColor`) scales its strokes by the colour's luminance. The loss found on 2026-12-28 was the colour's 8-bit storage, fixed at the source by stochastic rounding. What remained was the display's curve: the stored dimming was drawn as linear light, and the gamma of about 1/2.2 the view is graded in showed a producer stored at 37 % of its lit brightness at about 64 % (measured headless: stored luminance 0.226 under the shade against 0.614 outside it, with no darker print in the drawn frame). The dimming is a brightness as seen, so `spriteOfWith` now draws a producer's drop below its role colour's luminance through the display's curve (the ratio to the power 1.2 more, 2.2 in all): stored at 25 %, it reads at 25 % on the projector. A producer at its lit brightness, or flaring above it, is drawn as before.
- **Within 1 s.** `SHADE_DIM` is (0.25, 0.3 s): under a full shade a producer's drawn brightness is at 25 % within a second. Its saturation falls with its brightness to `SHADE_SAT` (25 %) of its lit saturation, about the colour's own grey, keeping its hue, so the print reads as dark and grey. Volvox flee at 1.5 (`VOLVOX_FLEE`), their full speed.
- **Within 5 to 10 s.** A copepod within a quarter of the sandbox's larger side of a shade (`POD.shadeRange`), and not yet in its dark, turns to it at 8 rad/s and hops straight for its middle every quarter second, each hop 3 to 4.5 body lengths. In the dark its lights glow at four times their calm strength (`POD.nightGlow`). Once in a shade it stays while the hand does (headless, both copepods had drifted back to the rim by 10 s, drawn by prey outside): past 0.45 of the shade's radius it is steered back toward the middle (`POD.stayFrom`, `stayFull`, `stayWeight` 4), it hops only where it lands within 0.75 of the radius (`stayHop`), and it hunts only the prey inside.
- **Within 20 to 30 s.** A shaded producer starves: its energy drains by a full body's worth (its division energy plus its body's) over `SHADE_STARVE` (21 s), ramped in by the shade smoothed over 10 s (`SILT_DARK`, through `shadeDark`), each cell a quarter faster or slower. It dies under shade, so it leaves the catalogue's dead form. Those husks rot 1.7 times as fast as SILT's, over about a minute, and are drawn at a fixed pale brightness (`huskTone`) rather than at the dimmed colour the cell died with.
- **On lifting, within 1 s.** The dawn flare peaks at twice the lit brightness (`DAWN_FLARE.x` 2.0), rising with 0.15 s and following the dawn down with 0.3 s, so it settles with the light's history over about 3 s; it is no longer held back until the dawn passes 0.6 (`DAWN_FROM` 0). Volvox pour back as before (`VOLVOX_DAWN`). Where a shade has lifted and its smoothed field still decays, producers photosynthesise up to five times as fast (`SHADE_REGROW` 4), so the dead patch regrows from its edges over the next minute.

- **The print.** Headless, the cells under a hand's core were about three eaters (and other non-producers) to every producer, and the eaters do not photosynthesise, so the producers' dimming alone left no clear print. The composite's own darkening under a shade (`SHADE_DRAWN`) was raised from 0.25 to 0.7, so everything under a hand reads darker as well, and the producers, dimmed to 25 % on top of it, print the hand's shape clearly. The copepods are drawn into the scene before that darkening; their lights' fourfold glow in the dark more than offsets it.

`shadeDark` adds reads of the thermal buffer to `lifeMain` and to the photosynthesis term in the shared cell code; the binding check (each sim pipeline built with an auto layout and bound with its `cpDefs` list) passed for every pipeline.


### Not finished (verification stopped at Shelby's request)

- `docs/lookdev/shade_sequence.png` was not made.
- The copepods' staying in a shade (the last commit) was compiled but never seen running.
- The 30 s die-back, the pale field of dead forms, their minute-long rot, the dawn flare and the Volvox return were not observed headless. At 10 s no producers were left under the test hand's core (fled or starved), so whether a pale field forms there in a grown world is unknown.
- Regrowth over a minute after lifting (`SHADE_REGROW`) was not observed.

## 2026-12-29: the dawn flare builds gradually

When a shade lifts, the surviving producers' flare now builds over 5 to 10 s instead of within a second. The dawn signal (`SILT_LIGHT`) fades with `LIGHT_TAU` (3 s), too soon to time that, so a new grid field gives the flare its clock: `SILT_LIFT`, after `SILT_DARK` in the thermal buffer (`THERMAL_BUFFER_WORDS` grows by a grid), kept by `Engine._siltLight` beside the light's history and zeroed with it. It holds -1 while a cell is shaded, then 1 plus the seconds since its shade lifted, for `LIFT_FOR` (20 s); 0 elsewhere. The light's box stays open while any of it runs.

In `lifeMain` a producer where its shade has lifted climbs steadily from its dimmed brightness to its peak, reaching it at its own time between 5 and 10 s (`DAWN_RISE`, hashed from its id, so a patch lights up unevenly), then settles back to its lit brightness over 3 s (`DAWN_SETTLE`). The peak is twice its lit brightness after a deep shade. A shorter or lighter shade gives a smaller overshoot: in proportion to its smoothed darkness when it lifted (`SILT_DARK` undone by its 10 s decay since), full at 0.4 (`DAWN_DEEP`). The Volvox's return is unchanged: it follows the dawn's slope (`dawnSlope`), at once.


## 2026-12-29: Tidemote renamed SILT

The microworld is called SILT throughout: every visible name (titles, the loading and error pages, the window, the menus, the specimen panel, the Field Lab, the About text, the desktop app's product and executable name `SILT`, bundle id `org.pixelvistas.silt`), the packages (`silt`, `silt-desktop`), the build output (`dist/silt.html`; the upstream build `dist/tidemote.html` and the force-added capture page were removed, and `dist/silt.html` is a fresh build), identifiers (`globalThis.__silt`, `siltDesktop`, the `SILT_*` environment variables and build defines), the page's origin in the desktop app (`app://silt`), comments and docs. Outside `microworld/` the name meant the upstream engine; it now reads SILT there too, except where a sentence records provenance (see below), and the three "read under the Tidemote rule … commit e0ae5a3" entries now say "upstream".

Removed with the rename: the error pages' **Watch it run** films (the trailer and the hour-long world on YouTube) and the code that played them; every link to the upstream site (the page's canonical, icon, preview and structured-data addresses, now relative or gone), its deploy configuration (`wrangler.jsonc`) and sitemap; the store links (the intro's and Settings → About's Desktop section, `src/stores.js`); the GitHub source links in the help, the error page and About (the GPL link stays). A species card's link is now the page's own address. Error reporting is off: `build.mjs` has no default Sentry project, so no build carries a report client unless `SENTRY_DSN` names one. Where the docs still describe the upstream web deployment, `silt.example` stands for a host SILT does not have.

Saved data is migrated on first start (`microworld/src/legacy.js`, `microworld/desktop/legacy.js`):

- localStorage keys `tidemote.*` become `silt.*` (an existing `silt.*` value wins); IndexedDB `tidemote` (saved worlds) and `tidemote-cabinet` (species cards) are copied with their schema to `silt` and `silt-cabinet`, then deleted. The page imports `legacy.js` first, so the settings move before any module reads them, and the world and card stores open only once the databases have moved.
- The desktop app: its userData folder `Tidemote` is copied whole to `SILT` where SILT has none yet; saved worlds `worlds/*.tidemote` are renamed `*.silt`. The page's storage belonged to the old origin `app://tidemote`, which the new one cannot read, so once after the copy a hidden window at the old origin reads its localStorage and IndexedDB, the shell keeps them as `legacy-storage.bin`, and the page writes them under SILT's names at its next start (`siltDesktop.legacy`), then the file is deleted. The hidden window closes only after the main window has opened.
- `.tidemote` files are still opened (the file choosers accept both) and listed by the desktop app; species-card PNGs saved under the old text key are still read.

None of this was run (no tests, per the rule above): the page builds, and the shell's files pass `node --check`.

What `git grep -i tidemote` still finds, and why:

- Licence and copyright notices, unchanged: the page's header comment (`src/page.html`, lines 3 and 5, with the upstream source address the notice gives), the copyright headers of `src/audio/ugens.js` and `src/audio/voices.js`, and the README's "… is free software" paragraph.
- Provenance records in these notes: the reference-projects rule (line 25), the techniques entry's statement of what was consulted (line 230), and the entry that brought the microworld in (its first two paragraphs).
- The migration, which must name the old keys, databases, folder, origin and extension to find them: `microworld/src/legacy.js`, `microworld/desktop/legacy.js`, the `.tidemote` extension accepted in `src/page.html` and `desktop/files.js`, and this entry.

## 2026-12-31: the Guide replaced with a short reference

The Field Lab's Guide (`microworld/src/guide.js`, `GUIDE`) is now six short sections: what SILT is, hands, the organisms, life and death, pool events, and the desktop window. Each organism has its drawing beside it, cropped from the catalogue's sheet (`docs/lookdev/organisms/silt_organisms_draft6.png`) and inlined as a small JPEG (`microworld/src/silt/guide-art.js`, written by `microworld/tools/silt/guide-art.py`), since the page is one file. The filament is left out.

Statements checked against the code and corrected from the request:
- The ciliated sphere stands for every eater (grazers, hunters and scavengers), not only eaters of producers and remains.
- The spoked star is a producer whose bonds are glass threads; the glass burr is any other cell that builds a skeleton (`docs/ORGANISMS.md`, the mapping table).
- The Field Lab has the census (with the light field), species, lineages, charts, the log and the Guide. The projector also shows the calibration patterns during Setup.
- Scooping also ends when the hand leaves the sandbox or after 20 seconds (`HANDS.carryMax`). A fast-moving hand also startles copepods.

The hover glossary stays. Entries cut, for what SILT no longer has: error reports and feedback (`reports`, `fbprofile`, `fbview`, `fbwindow`, `fbworld`), the soundtrack (`song`, `sigil`, `instrument`, `register`, `tempo`, `audioload`, the seven `audio*` settings, `songmarks`), species cards (`card`), film (`film`), controller prompts (`prompts`) and the unused tide map (`tidemap`). A term that still names a cut entry (the species list's sigil, the hidden audio readout) shows no hint. Entries updated: `era` (no low-water eras), `size` (no cell shapes; the catalogue organism follows from the genes), `husk` (shade deaths leave the dead forms), `lod` (catalogue organisms), `chronicler` (no narrated entries), `growth` and `beat` (no trees, filaments or beating bodies), `poolevents`, `evdrought` and `evduckweed` (off by default; the sand; the fronds), `tide` (no wrap-around), `light` (the hand's shadow) and `saves` (no Steam Cloud).

Not run: the page builds, and every term tag in the new text names an existing glossary entry.
