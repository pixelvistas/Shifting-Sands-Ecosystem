#!/bin/sh
# Starts SILT on Linux or macOS: the microworld's desktop app (microworld/desktop), SILT's only interface, which starts
# SILT itself (bin/SILT --service: the Kinect, the calibration and the sand bridge) and stops it when it closes.
# Build SILT first. Options: --no-silt (SILT already running), --silt PATH, --debug-ui (SILT's own windows).
# Needs Node.js 22 or later. The first run installs the page's and the desktop app's packages.
# Error reports are off: SENTRY_DSN=off builds the page without a report client (microworld/build.mjs).
set -e
export SENTRY_DSN=off
cd "$(dirname "$0")/../../microworld"
[ -d node_modules ] || npm ci --no-audit --no-fund
cd desktop
[ -d node_modules ] || npm ci --no-audit --no-fund
npm start -- "$@"
