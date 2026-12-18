// Saved worlds as files, for the desktop shell: the page's world store (src/worlds.js has the browser's,
// in IndexedDB) with the same list/put/get/remove. Each save is three files in userData/worlds:
// ID.tidemote (the world), ID.jpg (a preview) and ID.json (its meta, written last so a list never shows
// a save half written). (SILT: Steam Cloud and the Workshop are not part of this build.)
import { app } from 'electron';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

// (The words here stay in English, each marked i18n-ignore: the main process is packaged without ../src/i18n.js, see
// main.js.)

const dir = () => join(app.getPath('userData'), 'worlds');
const ID = /^[\w-]{1,64}$/;
const check = (id) => { if (typeof id !== 'string' || !ID.test(id)) throw new Error('Not a saved world.'); return id; };

async function writeAtomic(file, data) {
  await writeFile(`${file}.part`, data);
  await rename(`${file}.part`, file);
}
const readMeta = async (file) => JSON.parse(await readFile(file, 'utf8'));

// ------------------------------------------------------------ own saves
async function own() {
  await mkdir(dir(), { recursive: true });
  const out = [];
  for (const f of await readdir(dir())) {
    if (!f.endsWith('.json')) continue;
    try { out.push(await readMeta(join(dir(), f))); } catch { /* a file still being written */ }
  }
  return out;
}
async function put(meta, bytes, preview) {
  const id = check(meta?.id);
  await mkdir(dir(), { recursive: true });
  await writeAtomic(join(dir(), `${id}.tidemote`), Buffer.from(bytes));
  if (preview) await writeAtomic(join(dir(), `${id}.jpg`), Buffer.from(preview));
  await writeAtomic(join(dir(), `${id}.json`), JSON.stringify({ ...meta, preview: !!preview || existsSync(join(dir(), `${id}.jpg`)) }));
}
// ------------------------------------------------------------ the page's store
export const worlds = {
  async list() {
    return (await own()).sort((a, b) => b.savedAt - a.savedAt);
  },
  put,
  async get(id) {
    return readFile(join(dir(), `${check(id)}.tidemote`));
  },
  async remove(id) {
    check(id);
    // the meta first: a save with its meta gone no longer lists, whatever else is left
    for (const ext of ['json', 'tidemote', 'jpg']) await rm(join(dir(), `${id}.${ext}`), { force: true });
  },
};
