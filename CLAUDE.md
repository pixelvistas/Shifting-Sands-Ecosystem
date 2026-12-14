# Project notes for Claude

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
