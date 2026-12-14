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

## 2026-12-13: SILT interface (branch `ss/toolkit-app-imgui193`)

Built on the ofxImGui pin of step 1 (jvcleave/ofxImGui `develop` `45935a4`, Dear ImGui 1.93.0, FreeType loader; see `PATCHES.md` sections 1-2).

- Rename. Window title "SILT " + `SiltVersion` ("0.1.0", `src/main.cpp`, replaces `MagicSandVersion`). Executable `SILT` (`TargetName` in the Debug and Release property groups of the `.vcxproj`, `APPNAME` in `config.make`). `icon.rc` is unchanged and still names `icon.ico` (Release) and `icon_debug.ico` (Debug; still the Magic Sand icon). Magic Sand and SARndbox copyright headers and `COPYING` are kept; README line 1 states the fork and the licence.
- Theme. `src/Gui/SiltStyle.{h,cpp}` holds the whole theme, applied once after `imgui.setup()`. Colours and `ImGuiCol_*` mapping come from ALIEN `source/Gui/Impl/StyleService.cpp` (dark mode), including LineSoft, TextFaint, ActionButtonHovered and HeaderActive, with the 1.93 names for the tab, table, TextLink and NavCursor slots. Sizes: default `ImGuiStyle`, `ScaleAllSizes(contentScale)`, ALIEN's roundings scaled; `WindowRounding` 10 and `GrabMinSize` 30 unscaled, as in ALIEN `MainLoopController::pushGlobalStyle`. Content scale from `glfwGetWindowContentScale` (ALIEN uses `glfwGetMonitorContentScale` of the primary monitor).
- Fonts. `bin/data/fonts/`: Droid Sans (Apache 2.0, `DroidSans-LICENSE.txt`) at 16 px x scale, with Font Awesome 5 Free Solid 5.10.1 (SIL OFL 1.1, `FontAwesome-OFL-1.1.txt`, `FontAwesome-LICENSE.txt`) merged with `ImGuiFreeTypeLoaderFlags_LightHinting`, loaded through `gui.addFont()`. Both files are byte-identical to the ones ALIEN embeds; provenance in `bin/data/fonts/README.md`. `src/Gui/IconsFontAwesome5.h` is copied from ALIEN `external/Fonts` (zlib).
- Windows. `src/Gui/SiltWindow.{h,cpp}`: `SiltWindow::begin()` sets the background to 90 % (95 % maximized) of `style.Alpha` before `ImGui::Begin`, as ALIEN `AlienWindow.cpp`; every tool window goes through it. Open state persists in a `[SiltWindows]` section of `bin/data/settings/imgui.ini` (positions through ImGui's own `[Window]` sections). The "Magic Sand" panel is now the "Sandbox" window; "Status" is unchanged. Main menu bar: SILT (About, Quit), Sandbox (RUN!, calibration and ROI actions, reset sea level), Windows (toggles). The sandbox view fills the main window, aspect preserved (letterboxed), replacing the fixed `mainWindowROI`; mouse input reaches the sandbox only when ImGui does not want it. The projector window has no ImGui context and is unchanged.
- Matrix editor. `src/Gui/SiltMatrixEditor.{h,cpp}` ports Particle Life `ImGuiMatrix.java` (tom-mohr/particle-life-app) one to one; it owns no data (getter/setter callbacks) and returns the hovered cell. `src/Gui/SiltStylePreview.{h,cpp}` (Windows > Style preview) shows every themed control and a 6 x 6 matrix; it is the visual reference for the theme.

## 2026-12-14: status of `ss/toolkit-app-imgui193`

- Step 1 (ofxImGui `45935a4`, Dear ImGui 1.93.0) is accepted on the Windows desktop: build, panels, input, projector window and layout persistence. The rig checks (calibration, RUN!, the calibration popups) are pending because no Kinect was available. The SILT interface (sections 1-5 above) has the same rig checks pending.
- Windows build settings (`PATCHES.md`, section 5): OpenCV is linked by pattern (`opencv_*.lib` per configuration), because the current openFrameworks 0.12.1 download ships OpenCV 4.14.0 instead of 4.11.0; `PlatformToolset` is `v145` (Visual Studio 2026), because its prebuilt libraries (OpenCV 4.14.0, FreeImage) need the v145 standard library. Do not revert either. Rebuild the driver libraries with `tools/drivers/build_libfreenect_windows.ps1` after a toolset change.
- Settings files. Shipped defaults are tracked in `bin/data/settings/defaults/` (`calibration.xml`, `kinectProjectorSettings.xml`, `sandSurfaceRendererSettings.xml`). `SiltSettings::installDefaults()` (`src/Settings/`), called first in `ofApp::setup()`, copies each missing one to `bin/data/settings/` (gitignored by `bin/data/settings/*.xml`); the app reads and writes only those copies. `mapGame/ReferenceData/MapReferenceSettings.xml` stays where it is: its writer (`CReferenceMapHandler::WriteToFile`) is never called. The colour-map save is commented out, and `HeightColorMap.xml` is only created when missing.
- The stale root `imgui.ini` was removed; ImGui state lives in `bin/data/settings/imgui.ini` (gitignored).
