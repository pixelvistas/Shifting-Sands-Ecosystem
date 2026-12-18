#!/bin/sh
# Builds and starts SILT's microworld (Tidemote's desktop app, microworld/desktop) on Linux or macOS.
# Needs Node.js 22 or later. The first run installs the page's and the desktop app's packages.
# Error reports are off: SENTRY_DSN=off builds the page without a report client (microworld/build.mjs).
set -e
export SENTRY_DSN=off
cd "$(dirname "$0")/../../microworld"
[ -d node_modules ] || npm ci --no-audit --no-fund
cd desktop
[ -d node_modules ] || npm ci --no-audit --no-fund
npm start -- "$@"
