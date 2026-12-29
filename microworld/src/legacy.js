// SILT: the stored data of the program SILT's microworld was renamed from, moved to SILT's names the first time SILT
// starts, so nothing kept before the rename is lost. This module holds the old names (they are data: the keys and
// database names already on a viewer's disk), and is imported first by main.js, so the settings are moved before any
// module reads them.
//
// - localStorage: every `tidemote.*` key is copied to the same `silt.*` key (unless SILT has one already) and removed.
// - IndexedDB: the saved worlds (`tidemote`) and the species cards (`tidemote-cabinet`) are copied, schema and all,
//   to `silt` and `silt-cabinet` where SILT has none yet, then deleted. The world and card stores open only after
//   this has finished (`legacyMoved`).
// - The desktop app: its page was served from app://tidemote/, an origin of its own, whose storage the new origin
//   (app://silt/) cannot read. The shell reads the old origin's storage once in a hidden window (desktop/legacy.js)
//   and hands it to this page (siltDesktop.legacy), which writes it under SILT's names here.
// - Saved-world files (`.tidemote`) are still opened, and listed by the desktop app; species cards saved as PNGs
//   under the old text key are still read (cabinet.js).

/** The names the stored data had before the rename. */
export const LEGACY = {
  prefix: 'tidemote.',
  dbs: [['tidemote', 'silt'], ['tidemote-cabinet', 'silt-cabinet']],
  cardKey: 'tidemote-card',
  ext: '.tidemote',
};
const NEW_PREFIX = 'silt.';
const DONE = 'silt.legacy-moved';
const renameDb = (name) => LEGACY.dbs.find(([o]) => o === name)?.[1] ?? null;

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
// (a record as the desktop shell carries it: a Blob as { __siltBlob: bytes, type })
function decode(v, d = 0) {
  if (v && typeof v === 'object' && v.__siltBlob instanceof ArrayBuffer) return new Blob([v.__siltBlob], { type: v.type || '' });
  if (d < 4 && Array.isArray(v)) return v.map((x) => decode(x, d + 1));
  if (d < 4 && v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const o = {};
    for (const k of Object.keys(v)) o[k] = decode(v[k], d + 1);
    return o;
  }
  return v;
}

function moveLocal(entries, removeOld) {
  for (const [k, v] of entries) {
    if (typeof k !== 'string' || !k.startsWith(LEGACY.prefix)) continue;
    const nk = NEW_PREFIX + k.slice(LEGACY.prefix.length);
    try {
      if (localStorage.getItem(nk) == null && v != null) localStorage.setItem(nk, v);
      if (removeOld) localStorage.removeItem(k);
    } catch { /* storage unavailable or full */ }
  }
}

async function dbNames() {
  try { return new Set((await indexedDB.databases()).map((d) => d.name)); } catch { return null; }
}

// One database written from its schema and records ({ version, stores: [{ name, keyPath, autoIncrement, indexes,
// keys, values }] }), where none of that name exists yet.
async function writeDb(name, dump) {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open(name, Math.max(1, dump.version | 0));
    r.onupgradeneeded = () => {
      for (const s of dump.stores) {
        if (r.result.objectStoreNames.contains(s.name)) continue;
        const os = r.result.createObjectStore(s.name, { keyPath: s.keyPath ?? undefined, autoIncrement: !!s.autoIncrement });
        for (const ix of s.indexes || []) os.createIndex(ix.name, ix.keyPath, { unique: !!ix.unique, multiEntry: !!ix.multiEntry });
      }
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  try {
    for (const s of dump.stores) {
      if (!s.values.length) continue;
      const t = db.transaction(s.name, 'readwrite'), os = t.objectStore(s.name);
      s.values.forEach((v, i) => { if (os.keyPath != null) os.put(decode(v)); else os.put(decode(v), s.keys[i]); });
      await new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); });
    }
  } finally { db.close(); }
}

// A database of this origin read whole: its schema and records.
async function readDb(name) {
  const db = await req(indexedDB.open(name));
  try {
    const stores = [];
    for (const sn of db.objectStoreNames) {
      const os = db.transaction(sn, 'readonly').objectStore(sn);
      const [keys, values] = await Promise.all([req(os.getAllKeys()), req(os.getAll())]);
      stores.push({ name: sn, keyPath: os.keyPath, autoIncrement: os.autoIncrement,
        indexes: [...os.indexNames].map((n) => { const x = os.index(n); return { name: n, keyPath: x.keyPath, unique: x.unique, multiEntry: x.multiEntry }; }),
        keys, values });
    }
    return { version: db.version, stores };
  } finally { db.close(); }
}

async function moveDbs(dumped) {
  if (typeof indexedDB === 'undefined') return;
  const have = await dbNames();
  // the desktop app's old origin, as the shell read it
  for (const d of dumped || []) {
    const to = renameDb(d.name);
    if (!to || have?.has(to)) continue;
    try { await writeDb(to, d); have?.add(to); } catch (e) { console.warn('[silt] could not move saved data:', d.name, e); }
  }
  // this origin's own (a browser, or a desktop app already on its new origin)
  if (!have) return;
  for (const [from, to] of LEGACY.dbs) {
    if (!have.has(from)) continue;
    try {
      if (!have.has(to)) { await writeDb(to, await readDb(from)); have.add(to); }
      await req(indexedDB.deleteDatabase(from));
    } catch (e) { console.warn('[silt] could not move saved data:', from, e); }
  }
}

function start() {
  let dumped = null;
  try { dumped = globalThis.siltDesktop?.legacy?.take?.() || null; } catch { dumped = null; }
  // settings: at once, before any module reads them
  try {
    const own = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); own.push([k, localStorage.getItem(k)]); }
    moveLocal(own, true);
    if (dumped?.local) moveLocal(dumped.local, false);
    localStorage.setItem(DONE, '1');
  } catch { /* storage unavailable */ }
  // the worlds and cards: before their stores open
  return moveDbs(dumped?.dbs).catch((e) => console.warn('[silt] could not move saved data:', e))
    .finally(() => { if (dumped) globalThis.siltDesktop?.legacy?.done?.().catch?.(() => {}); });
}

/** Settled once the old databases are moved (the world and card stores await it before they open). */
export const legacyMoved = start();
