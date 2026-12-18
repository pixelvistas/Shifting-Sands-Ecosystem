// Packages the desktop shell into out/Tidemote-PLATFORM-ARCH/, an unpacked app directory, which is
// what a Steam depot holds (Steam installs and updates it; no installer).
//   node scripts/package.mjs [--platform win32|linux|darwin] [--arch x64|arm64|universal]
//                            [--app-version 1.2.3] [--build-version 1.2.3.45]
// The release workflow (.github/workflows/desktop.yml, docs/release.md) passes the versions from the git
// tag; without them the app takes package.json's.
import { packager } from '@electron/packager';
import { fileURLToPath } from 'node:url';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const platform = arg('platform', process.platform);
// @sentry/electron (errors.js) depends on @sentry/node, which depends on Sentry's bundler plugins, their CLI and a
// parser with a native addon per OS (which a universal Mac build could not merge): build tools the app never loads
// (only @sentry/node's bundler-plugin entry points do), left out. So are every package's source maps and type
// declarations, three quarters of Sentry's size.
const buildOnly = /^\/node_modules\/(@sentry\/bundler-plugins|sentry|oxc-parser|@oxc-parser|@oxc-project|magic-string|dotenv|@jridgewell)(\/|$)/;
const notRun = /^\/node_modules\/.+\.(map|d\.[cm]?ts)$/;
const paths = await packager({
  dir: fileURLToPath(new URL('..', import.meta.url)),
  out: fileURLToPath(new URL('../out', import.meta.url)),
  name: 'Tidemote',
  executableName: 'Tidemote',
  platform,
  arch: arg('arch', process.arch),
  appVersion: arg('app-version'),
  buildVersion: arg('build-version'),
  appBundleId: 'io.github.thallada.tidemote',
  appCategoryType: 'public.app-category.simulation-games',
  // icon/icon.ico on Windows, icon/icon.icns on macOS (the extension follows the platform); Linux takes
  // its icon from the window (main.js). scripts/icon.mjs renders them from icon/icon.svg.
  icon: fileURLToPath(new URL('../icon/icon', import.meta.url)),
  overwrite: true,
  // (SILT: no Steam helper or steamworks.js in this build)
  asar: true,
  ignore: [/^\/out($|\/)/, /^\/scripts($|\/)/, /^\/\.gitignore$/, buildOnly, notRun],
  appCopyright: 'Copyright Tyler Hallada. GPL-3.0-or-later.',
  win32metadata: { CompanyName: 'Tyler Hallada', ProductName: 'Tidemote', FileDescription: 'Tidemote' },
});
console.log(paths.join('\n'));
