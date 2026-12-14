# Process notes

Never add Co-Authored-By or Claude-Session lines to commit messages.

## What this branch is

`ss/toolkit-app` is the foundation of SILT (formerly Shifting Sands), a fork of Magic Sand (Thomas Wolf, GPL) on openFrameworks 0.12.1 with an ofxImGui interface. It was assembled on 2026-12-12 from:

- `df2488b`: the working port (oF 0.12.1, Kinect v1 model 1473 streaming, calibration, ImGui interface, addon patches, PATCHES.md)
- `d11a958`: outlier inpainting enabled by default (fixes spike artifacts in the depth mesh)
- `fe77090`: the Kinect driver stack (libfreenect 0.7.5, libusb 1.0.30, `tools/drivers/`, `docs/DRIVER_TEST.md`)

It deliberately contains no ecosystem code: no vegetation or succession model, no hydrology, no Critters, no mycelium, no sonic/puck layer and no Spout. Those remain on other branches and will return as microworlds. Do not reintroduce them or design around them. Magic Sand's original game modes (vehicles, boids, map game) are part of the port.

## Repository rules

- Do not create branches, commit or push. Leave changes uncommitted for review.
- Fix root causes. Derive changes from the source material (upstream code, papers, reference apps), not from stacked workarounds.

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
  - Terrain gravity, as specified: a = -g grad(H) / sqrt(1 + |grad(H)|^2), grad(H) by central differences over one texel of the bilinearly sampled height texture.
  - Bed friction (an addition to the specification, exposed, can be 0): a = -mu v, the drag of the sand bed on a thin water layer. Not needed for stability: with mu = 0 a pool still settles through viscosity, more slowly.
  - Walls: repulsion n (k / h) (1 - d/h)^2 within d < h of each domain edge; positions are then confined to the box with the outward velocity removed, so no particle leaves it.
  - Defaults: h = 8 mm, rho0 = 1/9 per mm^2 (3 mm spacing), k = 1e6 mm^2/s^2 (c = 1000 mm/s, close to the shallow-water wave speed sqrt(g d) for d of about 100 mm), nu = 100 mm^2/s, g = 9810 mm/s^2, mu = 3 /s; emitter 2000 particles/s; rain 5000; cap 50000 (storage 200000).
- Time stepping. Each `update()` advances a fixed 1/60 s of simulated time in n equal substeps of semi-implicit Euler (v += a dt, x += v dt). n = ceil((1/60 s) / dt_max), dt_max = min(0.4 h / (c + v_max), 0.125 h^2 / nu, 0.25 sqrt(h / (g + k/h))), v_max from the previous frame. Cap 40 substeps; at the cap the substep stays at dt_max and the frame covers less than 1/60 s (slow motion, shown in the window) instead of going unstable. With the defaults: 1.85 ms and 9 substeps at rest (body-force limit), 1.28 to 1.67 ms and 10 to 13 substeps while the channel runs.
- GPU. Particles live in shader storage buffers; every substep is eight compute passes: clear cells, count (atomic rank), prefix sum (one 1024-invocation workgroup), scatter, sort each cell's indices, gather into cell order, density, forces and integration. Grid cell size h, so a particle reads its 3 x 3 cells only. Sorting within cells makes the particle order, and every floating-point summation order, independent of atomic scheduling: with the fixed seed (1), a reset reproduces the run bit for bit (particle-buffer hash equal 100 frames after start and after reset). Emission jitter uses the top 24 bits of `std::mt19937`, not `std::uniform_real_distribution`, so it is the same on MSVC and libstdc++.
- Two windows, one share group. Buffers, textures and programs are shared with the projector context, vertex array objects are not, so the point renderer keeps one VAO per window. Writes made in the main context are fenced (`glFenceSync` + `glFlush` after the simulation and after rain); the projector waits on the fence and re-specifies its attribute pointers before drawing, as OpenGL requires for shared objects changed in another context.
- Rendering (placeholder): soft round points of 2 x spacing, Accent `#7bc491` times 0.6 rho/rho0, blended with `GL_MAX`. Projector: water only on black. Main window: over a dim grey shading of the height (`shaders/microworlds/terrainGrey.*`), the domain letterboxed in the window.
- App integration. While no Kinect is open and the application state is setup (`KinectProjector::isKinectOpened()`, new), `ofApp` updates the tide pool on the test terrain and draws it in place of the empty sandbox view and of the white setup image on the projector. Calibrated and running: unchanged. "Microworld" window (Windows menu): name, pause/play, reset, step (one substep, while paused), emitter on/off and rate, rain and burst size, drain, particle cap, h, rest density, stiffness, viscosity, g, bed friction, particle count, frame time, GPU simulation time (timer query), timestep, substeps per frame, mean and maximum speed, maximum density, simulated time.
- References (verify before citing in the thesis): J. J. Monaghan, "Smoothed particle hydrodynamics", Annu. Rev. Astron. Astrophys. 30 (1992) 543-574, and Rep. Prog. Phys. 68 (2005) 1703-1759; M. Muller, D. Charypar, M. Gross, "Particle-based fluid simulation for interactive applications", Proc. ACM SIGGRAPH/Eurographics Symposium on Computer Animation (2003) 154-159; J. P. Morris, P. J. Fox, Y. Zhu, "Modeling low Reynolds number incompressible flows using SPH", J. Comput. Phys. 136 (1997) 214-226.
- Status (Linux, llvmpipe, no GPU): water runs down the channel, pools in the hollow from its lowest point and widens; overflow runs down the slope and collects along the right (lowest) wall; pause, step, reset and drain work. Open: with the specified terrain-gravity factor 1/sqrt(1 + |grad H|^2) a pool does not come fully to rest. That field is not a gradient (its curl is grad f x grad H, non-zero where the slope's magnitude changes along a contour), so it does net work around closed paths: a steady circulation of about 10 mm/s mean remains where the channel meets the hollow's rim. With a = -g grad(H) (a gradient, the shallow-water bed-slope term) the same pool settles to under 1 mm/s mean and falling. Awaiting a decision. Frame time at 50000 particles on the target GPU is unmeasured; on llvmpipe (4 cores) the simulation takes about 150 ms per frame.
