// SILT: the desktop app's data from before the rename, moved to SILT's names on the first start (the page's half is
// src/legacy.js). The old names are data here: the folder and the origin a viewer's data already lives under.
//
// 1. The userData folder: the app was named Tidemote, so its folder (settings, saved worlds, window state) is
//    appData/Tidemote. Where SILT's own (appData/SILT) does not exist yet, the old one is copied to it whole.
// 2. Saved worlds: userData/worlds/ID.tidemote files are renamed ID.silt (every start: cheap, and idempotent).
// 3. The page's storage: its localStorage and IndexedDB belong to the origin it was served from, app://tidemote/,
//    which the page's new origin (app://silt/) cannot read. Once, after the copy, a hidden window at the old origin
//    reads them (LEGACY_DUMP below) and the shell keeps what it read as userData/legacy-storage.bin until the page has
//    written it under SILT's names (preload.cjs legacy.take, legacy.done).
import { app, BrowserWindow, ipcMain } from 'electron';
import { cpSync, existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serialize, deserialize } from 'node:v8';
import { fileURLToPath } from 'node:url';

const OLD_NAME = 'Tidemote', OLD_EXT = '.tidemote', NEW_EXT = '.silt';
export const OLD_ORIGIN = 'app://tidemote';
const PENDING = 'legacy-storage.pending', KEPT = 'legacy-storage.bin';
const HERE = fileURLToPath(new URL('.', import.meta.url));
const user = (f) => join(app.getPath('userData'), f);

/** Steps 1 and 2: before anything reads userData (errors.js's choice file included). */
export function moveFolder() {
  try {
    const now = app.getPath('userData'), old = join(app.getPath('appData'), OLD_NAME);
    if (old !== now && existsSync(old) && !existsSync(now)) {
      cpSync(old, now, { recursive: true });
      writeFileSync(join(now, PENDING), '');
      console.info(`[silt] moved the data kept before the rename: ${old} -> ${now}`); // i18n-ignore (a log line)
    }
    const worlds = join(now, 'worlds');
    if (existsSync(worlds)) {
      for (const f of readdirSync(worlds)) {
        if (!f.endsWith(OLD_EXT)) continue;
        const to = join(worlds, f.slice(0, -OLD_EXT.length) + NEW_EXT);
        if (!existsSync(to)) renameSync(join(worlds, f), to);
      }
    }
  } catch (e) { console.warn('[silt] could not move the data kept before the rename:', e.message); }
}

// The old origin's page: reads its localStorage and every IndexedDB database (schema and records; a Blob as its
// bytes) and hands them to the shell (legacy-preload.cjs).
const LEGACY_DUMP = `<!doctype html><meta charset="utf-8"><script>
(async () => {
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const enc = async (v, d = 0) => {
    if (v instanceof Blob) return { __siltBlob: await v.arrayBuffer(), type: v.type };
    if (d < 4 && Array.isArray(v)) return Promise.all(v.map((x) => enc(x, d + 1)));
    if (d < 4 && v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
      const o = {}; for (const k of Object.keys(v)) o[k] = await enc(v[k], d + 1); return o;
    }
    return v;
  };
  const local = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); local.push([k, localStorage.getItem(k)]); }
  const dbs = [];
  for (const { name } of (await indexedDB.databases?.()) || []) {
    const db = await req(indexedDB.open(name));
    const stores = [];
    for (const sn of db.objectStoreNames) {
      const os = db.transaction(sn, 'readonly').objectStore(sn);
      const [keys, values] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
      stores.push({ name: sn, keyPath: os.keyPath, autoIncrement: os.autoIncrement,
        indexes: [...os.indexNames].map((n) => { const x = os.index(n); return { name: n, keyPath: x.keyPath, unique: x.unique, multiEntry: x.multiEntry }; }),
        keys, values: await enc(values) });
    }
    dbs.push({ name, version: db.version, stores });
    db.close();
  }
  return { local, dbs };
})().then((d) => siltLegacyDump.done(d), (e) => siltLegacyDump.done({ error: String(e && e.message || e) }));
</script>`;

/** The protocol handler's answer for the old origin: its reading page, and nothing else. */
export function serveOld(pathname) {
  if (pathname === '/legacy-dump.html') return new Response(LEGACY_DUMP, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  return new Response('not found', { status: 404 }); // i18n-ignore (an HTTP body)
}

/** Step 3: once, after the folder was copied, the old origin's storage read in a hidden window (at most 20 s).
 *  Resolves to a function that closes that window, called once the main window is open (closing the only window
 *  first would quit the app: window-all-closed). */
export async function readOldOrigin() {
  if (!existsSync(user(PENDING))) return () => {};
  let win = null;
  await new Promise((resolve) => {
    win = new BrowserWindow({ show: false, webPreferences: { preload: join(HERE, 'legacy-preload.cjs'), contextIsolation: true, sandbox: true } });
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ipcMain.removeHandler('legacy:dumped');
      resolve();
    };
    const timer = setTimeout(() => { console.warn('[silt] reading the data kept before the rename timed out'); finish(); }, 20000);
    ipcMain.handle('legacy:dumped', (e, data) => {
      if (!e.senderFrame?.url.startsWith(`${OLD_ORIGIN}/`)) throw new Error('not the old page');
      if (data && !data.error && (data.local?.length || data.dbs?.length)) writeFileSync(user(KEPT), serialize(data));
      else if (data?.error) console.warn('[silt] reading the data kept before the rename:', data.error);
      try { rmSync(user(PENDING), { force: true }); } catch { /* kept: tried again next start */ }
      finish();
    });
    win.loadURL(`${OLD_ORIGIN}/legacy-dump.html`).catch(finish);
  });
  return () => { try { win?.destroy(); } catch { /* gone */ } };
}

/** The page's side (preload.cjs): what was read (taken synchronously, before the page reads its settings), and
 *  done once it is written under SILT's names. */
export function legacyHandlers(fromPage) {
  ipcMain.on('legacy:take', (e) => {
    try { fromPage(e); } catch { e.returnValue = null; return; }
    try { e.returnValue = existsSync(user(KEPT)) ? deserialize(readFileSync(user(KEPT))) : null; } catch { e.returnValue = null; }
  });
  ipcMain.handle('legacy:done', (e) => { fromPage(e); rmSync(user(KEPT), { force: true }); return true; });
}
