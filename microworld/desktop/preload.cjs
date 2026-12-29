// What the page sees of the desktop shell: window.siltDesktop (the page checks for it). Every call
// goes to the main process (main.js), which holds the files. (SILT: no Steam, Workshop, achievements or films.)
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('siltDesktop', {
  worlds: { list: call('worlds:list'), put: call('worlds:put'), get: call('worlds:get'), remove: call('worlds:remove') },
  // the window's full screen (F11's too): toggle(), get() -> on, on(fn) calls fn(on) whenever it changes; forced() ->
  // whether the screen is the window's anyway (gamescope: a Steam Deck's Game Mode), and full screen means nothing
  fullscreen: { toggle: call('fullscreen:toggle'), get: call('fullscreen:get'), forced: call('fullscreen:forced'), on: (fn) => { ipcRenderer.on('fullscreen', (_, on) => fn(on)); } },
  // the app closed (the menu's Quit), and the window about to close (its ✕, Alt+F4): fn() keeps the world first and then
  // calls quit(); a page that never asks is closed at once
  quit: call('app:quit'),
  // saved-world files where the system's file chooser cannot be used (gamescope): own() -> whether the page lists them
  // itself, list() -> [{ path, name, where, volume, size, at }], read(path) -> its bytes
  files: { own: call('files:own'), list: call('files:list'), read: call('files:read') },
  onClosing: (fn) => { ipcRenderer.on('closing', () => fn()); ipcRenderer.send('closing:listen'); },
  // error reports (errors.js): set(on) tells the main process the viewer's choice (kept for its next launch: its own
  // errors and native crashes), info() -> { store, environment } for the page's own reports
  reports: { set: call('reports:set'), info: call('reports:info') },
  // the window as shown, a JPEG's bytes (the menu's Send feedback: a screenshot with the report)
  capture: call('window:capture'),
  // the page's storage kept before the rename, read from its old origin by the shell (legacy.js): take() -> it (at
  // once, before the page reads its settings) or null, done() once it is written under SILT's names (src/legacy.js)
  legacy: { take: () => ipcRenderer.sendSync('legacy:take'), done: call('legacy:done') },
});
