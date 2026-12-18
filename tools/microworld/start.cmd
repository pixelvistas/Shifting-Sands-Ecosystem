@echo off
rem Builds and starts SILT's microworld (Tidemote's desktop app, microworld/desktop) on Windows.
rem Needs Node.js 22 or later. The first run installs the page's and the desktop app's packages.
rem Error reports are off: SENTRY_DSN=off builds the page without a report client (microworld/build.mjs),
rem so nothing is sent to Tidemote's error-report project.
setlocal
set SENTRY_DSN=off
cd /d "%~dp0..\..\microworld" || exit /b 1
if not exist node_modules call npm ci --no-audit --no-fund || exit /b 1
cd desktop || exit /b 1
if not exist node_modules call npm ci --no-audit --no-fund || exit /b 1
call npm start -- %*
