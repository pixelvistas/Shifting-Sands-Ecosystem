// SILT's desktop shell: the built page (dist/silt.html, staged as page/index.html) in its own
// window. The page is served from app://silt/ rather than file://, so it has an origin of its own
// for localStorage (settings), kept in Electron's userData directory. Saved worlds are files there
// (worlds.js). The page reaches them through preload.cjs. (SILT: Steam, the Workshop, achievements and films are not
// part of this build; SILT's docs/PROCESS_NOTES.md, microworld step 3.)
// Error reports from this process and native crashes (errors.js) start first, where the viewer has not turned them off.
//
// The shell's few words stay in English (each marked i18n-ignore): this main process is packaged from desktop/ alone
// (scripts/package.mjs), without ../src/i18n.js or intl-messageformat, and the page shows its own words.
import { app, BrowserWindow, ipcMain, Menu, net, protocol, screen, shell } from 'electron';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { worlds } from './worlds.js';
import { gamescope, list as listFiles, read as readFile_ } from './files.js';
import { startErrors, setReportsChoice, reportsInfo } from './errors.js';
import { moveFolder, readOldOrigin, serveOld, legacyHandlers } from './legacy.js';

// (the data kept before the rename, moved to SILT's folder before anything reads it; legacy.js)
moveFolder();
// (before anything else can fail, and before child processes start, so their crashes are caught)
startErrors();

const HERE = fileURLToPath(new URL('.', import.meta.url));

// SILT: this app is SILT's only interface. It starts SILT (the openFrameworks program: the Kinect, the calibration and
// the sand bridge) as a service, `SILT --service`, with no window of its own but the projector's while calibration
// projects its patterns, and stops it when the app closes: SILT reads its stdin until it closes, then saves and exits;
// one still running SILT_STOP_MS later is killed. Where it is: `--silt PATH`, else the SILT_EXE environment variable,
// else the repository's bin/SILT(.exe). `--no-silt` starts none (SILT already running, or developing the page alone);
// `--debug-ui` is passed on (SILT's own ImGui windows, for development).
const SILT_STOP_MS = 4000;
const arg = (name) => { const k = process.argv.indexOf(name); return k > 0 ? process.argv[k + 1] : undefined; };
let silt = null, siltExiting = false;
function startSilt() {
  if (process.argv.includes('--no-silt')) return false;
  const exe = resolve(arg('--silt') || process.env.SILT_EXE || join(HERE, '..', '..', 'bin', process.platform === 'win32' ? 'SILT.exe' : 'SILT'));
  if (!existsSync(exe)) { console.warn(`[silt] SILT not found at ${exe}: the sandbox stays unconnected (build SILT, or give --silt PATH)`); return false; } // i18n-ignore (a log line)
  const args = ['--service', ...(process.argv.includes('--debug-ui') ? ['--debug-ui'] : [])];
  try {
    silt = spawn(exe, args, { cwd: dirname(exe), stdio: ['pipe', 'inherit', 'inherit'], windowsHide: true });
  } catch (e) { console.warn('[silt] could not start SILT:', e.message); silt = null; return false; }
  silt.on('error', (e) => { console.warn('[silt] SILT:', e.message); silt = null; });
  silt.on('exit', (code) => { console.info(`[silt] SILT exited (${code})`); silt = null; }); // i18n-ignore (a log line)
  silt.stdin.on('error', () => {});
  console.info(`[silt] started ${exe} ${args.join(' ')}`); // i18n-ignore (a log line)
  return true;
}
// (the app waits for SILT to close, at most SILT_STOP_MS)
app.on('will-quit', (e) => {
  if (!silt || siltExiting) return;
  e.preventDefault();
  siltExiting = true;
  const child = silt;
  const done = () => { clearTimeout(timer); app.quit(); };
  const timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } done(); }, SILT_STOP_MS);
  child.once('exit', done);
  try { child.stdin.end(); } catch { child.kill(); }
});
const PAGE_DIR = join(HERE, 'page');
const ORIGIN = 'app://silt';

// Chromium keeps the page's compiled WebGPU pipelines in userData/DawnWebGPUCache, so a launch after the
// first finds them (the world starts in about 0.5 s rather than 4). But once one version's set is in it,
// the large pipelines of a changed page (lifeMain, each about a third of the compile) are never stored
// beside them, and every launch after an update compiled them again. So when the page changes, its old
// shaders go before Chromium opens the cache: the first launch of each version compiles, the rest don't.
{
  const stamp = join(app.getPath('userData'), 'shader-cache-page');
  const page = createHash('sha256').update(readFileSync(join(PAGE_DIR, 'index.html'))).digest('hex');
  let was = '';
  try { was = readFileSync(stamp, 'utf8'); } catch { /* first launch */ }
  // (a cache another instance holds open cannot go, EPERM on Windows: the stamp stays and the next launch tries again)
  if (was !== page) {
    try {
      rmSync(join(app.getPath('userData'), 'DawnWebGPUCache'), { recursive: true, force: true });
      mkdirSync(app.getPath('userData'), { recursive: true });
      writeFileSync(stamp, page);
    } catch (e) { console.warn('[silt] shader cache:', e.message); }
  }
}

// The page is local and never loads remote content, so WebGPU can skip Chrome's GPU blocklist. On
// Linux, Chrome has not turned WebGPU on by default for every GPU; Vulkan is the backend it runs on
// there (as tools/perf/bench.mjs --linux and the headless gate use).
app.commandLine.appendSwitch('enable-unsafe-webgpu');
// SILT: the page keeps drawing while SILT's calibration window covers the projector's (the desktop window is drawn by
// the same page): no throttling of a covered or hidden window (and webPreferences.backgroundThrottling below)
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion'); // i18n-ignore (a Chromium feature)
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-features', 'Vulkan'); // i18n-ignore (a Chromium feature)
  app.commandLine.appendSwitch('ignore-gpu-blocklist');
  // (a Steam Deck in Game Mode: gamescope passes the touchscreen through as touch when the game asks Steam for it,
  // Steamworks → Steam Deck Touchscreen → Touch API Pass-through, docs/controller.md; Chromium on its X11 does not take
  // that virtual device for a touchscreen, so touch events are turned on here)
  if (process.env.XDG_CURRENT_DESKTOP === 'gamescope') app.commandLine.appendSwitch('touch-events', 'enabled');
}

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const serve = (req) => {
  const { host, pathname } = new URL(req.url);
  // (the origin the page had before the rename: only the page that reads its storage, once; legacy.js)
  if (host !== new URL(ORIGIN).host) return serveOld(pathname);
  const file = join(PAGE_DIR, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
  if (!file.startsWith(PAGE_DIR)) return new Response('not found', { status: 404 }); // i18n-ignore (an HTTP body)
  return net.fetch(pathToFileURL(file).toString());
};

// The window opens full screen unless the player last left it windowed (userData/window.json, written as it
// changes). `--windowed` opens a window whatever was kept, for the scripts that drive the app (smoke, launch-check).
const WINDOWED = process.argv.includes('--windowed');
const winState = () => join(app.getPath('userData'), 'window.json');
const keptFull = () => {
  if (WINDOWED) return false;
  try { return JSON.parse(readFileSync(winState(), 'utf8')).full !== false; } catch { return true; }
};
const keepFull = (full) => {
  if (!WINDOWED) try { writeFileSync(winState(), JSON.stringify({ full })); } catch { /* unkept: opens as before */ }
};

// SILT: this window is the projector's. It opens full screen on the projector's display: the one `--display N` names
// (its index in Electron's list), else the first that is not the primary display; with a single display (developing
// on a desktop) it opens as a window of the sandbox's usual shape instead, unless --fullscreen is given.
const projectorDisplay = () => {
  const all = screen.getAllDisplays(), primary = screen.getPrimaryDisplay();
  const k = process.argv.indexOf('--display');
  if (k > 0 && all[+process.argv[k + 1]]) return all[+process.argv[k + 1]];
  return all.find((d) => d.id !== primary.id) || null;
};

const open = () => {
  const target = projectorDisplay();
  const full = !WINDOWED && (!!target || process.argv.includes('--fullscreen'));
  const at = target ? target.bounds : null;
  const win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 640, minHeight: 400, fullscreen: full,
    ...(at ? { x: at.x + 40, y: at.y + 40 } : {}),
    show: false, backgroundColor: '#06090a', title: 'SILT', // i18n-ignore (the product's name; the page's title follows)
    // the taskbar's and title bar's on Windows and Linux (macOS's dock takes the bundle's .icns)
    icon: join(HERE, 'icon', process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, preload: join(HERE, 'preload.cjs') },
  });
  // Some Linux window managers drop a full screen asked for before the window is shown; ask again once it is.
  win.once('ready-to-show', () => { win.show(); if (full && !win.isFullScreen()) win.setFullScreen(true); });
  // Links leave for the system browser; the window itself never navigates away from the page.
  win.webContents.setWindowOpenHandler(({ url, frameName }) => {
    // SILT: the desktop window (src/deskview.js), opened by the page itself: same renderer, same GPU device. It opens
    // on the primary display, beside the projector's.
    if (frameName === 'silt-desk' && (url === '' || url === 'about:blank')) {
      const p = screen.getPrimaryDisplay().workArea;
      return { action: 'allow', overrideBrowserWindowOptions: { title: 'SILT microworld', x: p.x + 40, y: p.y + 40, width: Math.min(1440, p.width - 80), height: Math.min(900, p.height - 80), backgroundColor: '#000000', autoHideMenuBar: true, icon: join(HERE, 'icon', process.platform === 'win32' ? 'icon.ico' : 'icon.png') } }; // i18n-ignore (SILT's window name)
    }
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith(ORIGIN)) return;
    e.preventDefault();
    if (/^https?:/.test(url)) shell.openExternal(url);
  });
  // Full screen is the window's alone (F11 here, the page's button and F key through siltDesktop.fullscreen,
  // never requestFullscreen, which F11 would bypass); the page hears each change to show it.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  for (const [ev, on] of [['enter-full-screen', true], ['leave-full-screen', false]]) win.on(ev, () => { win.webContents.send('fullscreen', on); keepFull(on); });
  // Closing the window (its ✕, Alt+F4) lets the page keep the world first (its last session, src/main.js, the game
  // menu), which then asks to quit; a page that never said it listens, or gone, closes at once, and one that takes
  // longer than CLOSE_WAIT_MS, or a second close, is closed anyway.
  let closing = false;
  win.on('close', (e) => {
    if (quitting || closing || !listening.has(win.webContents)) return;
    e.preventDefault();
    closing = true;
    win.webContents.send('closing');
    setTimeout(() => { quitting = true; app.quit(); }, CLOSE_WAIT_MS);
  });
  win.webContents.on('render-process-gone', () => listening.delete(win.webContents));
  // Arguments after `--` pass DEFAULT_K overrides as the page's #k= hash: `electron . -- --k '{...}'`.
  // SILT: `--sand [ws://host:port]`, or the SILT_SAND environment variable (its value the URL, or 1 for the default),
  // connects the page to SILT's sandbox (src/sand.js) as #sand=.
  const k = process.argv.indexOf('--k');
  const hash = [];
  if (k > 0) hash.push(`k=${encodeURIComponent(process.argv[k + 1])}`);
  const sa = process.argv.indexOf('--sand'), next = sa > 0 ? process.argv[sa + 1] : undefined;
  // (with SILT started here, the page always connects to it)
  const sandAt = sa > 0 ? (/^wss?:\/\//.test(next || '') ? next : '') : process.env.SILT_SAND ? (/^wss?:\/\//.test(process.env.SILT_SAND) ? process.env.SILT_SAND : '') : siltStarted ? '' : null;
  if (sandAt != null) hash.push(sandAt ? `sand=${encodeURIComponent(sandAt)}` : 'sand');
  // SILT: `--n COUNT`, the particle count to start with (skips measuring the GPU)
  const nAt = process.argv.indexOf('--n');
  if (nAt > 0 && /^\d+$/.test(process.argv[nAt + 1] || '')) hash.push(`n=${process.argv[nAt + 1]}`);
  win.loadURL(`${ORIGIN}/${hash.length ? `#${hash.join('&')}` : ''}`);
};

let siltStarted = false;
// The pages that keep their world as their window closes (preload.cjs onClosing), and the app quitting (nothing waits then)
const listening = new WeakSet();
let quitting = false;
// (SILT_CLOSE_WAIT_MS: longer for the launch check on CI's software GPU, where keeping a world takes about 40 s)
const CLOSE_WAIT_MS = +process.env.SILT_CLOSE_WAIT_MS || 30000;
ipcMain.on('closing:listen', (e) => { if (e.senderFrame?.url.startsWith(ORIGIN)) listening.add(e.sender); });

// Only the page itself may call the shell.
const fromPage = (e) => { if (!e.senderFrame?.url.startsWith(ORIGIN)) throw new Error('not the page'); };
const handle = (ch, fn) => ipcMain.handle(ch, (e, ...a) => { fromPage(e); return fn(...a); });
// the page's window's full screen, toggled and read
const handleWin = (ch, fn) => ipcMain.handle(ch, (e) => { fromPage(e); const w = BrowserWindow.fromWebContents(e.sender); return w ? fn(w) : false; });
handleWin('fullscreen:toggle', (w) => { w.setFullScreen(!w.isFullScreen()); }); // the change arrives as 'fullscreen'
handleWin('fullscreen:get', (w) => w.isFullScreen());
// the window as shown, as a JPEG (the page's Send feedback; it hides its menu first)
handleWin('window:capture', async (w) => (await w.webContents.capturePage()).toJPEG(85));
// Whether the screen is the window's whatever it asks: under gamescope (a Steam Deck's Game Mode, Steam's gamescope
// session anywhere, or a game run nested in gamescope), which fills its output with the game's window, full screen or
// not, so the page hides its full-screen button. Only gamescope sets these; an ordinary desktop never does.
handle('fullscreen:forced', gamescope);
// Saved-world files listed by the page itself where the system's file chooser cannot be used (files.js): own() says
// where that is (gamescope), list() what there is, read(path) one of them
handle('files:own', gamescope);
handle('files:list', listFiles);
handle('files:read', readFile_);
handle('app:quit', () => { quitting = true; app.quit(); });
// error reports (errors.js): the page's choice, kept for the next launch and applied now; what its reports share
handle('reports:set', setReportsChoice);
handle('reports:info', reportsInfo);
legacyHandlers(fromPage);
handle('worlds:list', worlds.list);
handle('worlds:put', worlds.put);
handle('worlds:get', worlds.get);
handle('worlds:remove', worlds.remove);

app.whenReady().then(async () => {
  protocol.handle('app', serve);
  const closeOld = await readOldOrigin();
  siltStarted = startSilt();
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  open();
  closeOld();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) open(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
