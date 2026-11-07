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
