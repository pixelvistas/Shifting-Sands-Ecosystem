@echo off
rem Starts SILT on Windows: the microworld's desktop app (microworld/desktop), SILT's only interface, which starts
rem SILT itself (bin\SILT.exe --service: the Kinect, the calibration and the sand bridge) and stops it when it closes.
rem Build SILT (Release) first. Options: --no-silt (SILT already running), --silt PATH, --debug-ui (SILT's own windows).
rem Needs Node.js 22 or later. The first run installs the page's and the desktop app's packages.
rem Error reports are off: SILT has no error-report project, and SENTRY_DSN=off keeps the page without a report
rem client even where SENTRY_DSN is set in the environment (microworld/build.mjs).
setlocal
set SENTRY_DSN=off
cd /d "%~dp0..\..\microworld" || exit /b 1
if not exist node_modules call npm ci --no-audit --no-fund || exit /b 1
cd desktop || exit /b 1
if not exist node_modules call npm ci --no-audit --no-fund || exit /b 1
call npm start -- %*
