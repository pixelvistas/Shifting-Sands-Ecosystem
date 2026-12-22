// SILT: the desktop window as SILT's only interface (SILT's docs/PROCESS_NOTES.md, "one app"). SILT (the openFrameworks
// program: the Kinect, the calibration, the sand bridge) runs out of sight as this app's service; this module is its
// side of the control channel, JSON text messages on the sand link beside the binary sand frames (src/sand.js):
//   to SILT:   { to: 'silt', op: 'hello' | 'set' | 'do' | 'preview', ... }
//   from SILT: { silt: 'schema' | 'values' | 'status' | 'preview' | 'error', ... }
// (SILT's src/Microworlds/SiltService.h lists them.) SILT's settings files stay the single source of truth: a setting
// changed here is sent to SILT, which keeps it and sends the values back.
//
// It also builds the window's frame: the tabs along the top (Setup · Pool · Field Lab), the status bar along the
// bottom (Kinect, projector, calibration, frame rates; a click opens Setup), and the rows the Pool and Setup tabs
// make from SILT's settings, in the microworld's own panel style (page.css).
import { tr } from '../i18n.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The settings' words, here so they go through tr (SILT's schema has English ones for its debug interface; a setting
// not listed here shows those)
export function settingText(name) {
  switch (name) {
    case 'sand.water': return [tr('silt.set.water', 'Water level'), tr('silt.set.water.help', 'Where the water stands on the sand. Its default is just above flat sand: the sand’s median height plus 10 mm.')];
    case 'filter.smoothing': return [tr('silt.set.smoothing', 'Smoothing'), tr('silt.set.smoothing.help', 'How quickly the pool’s floor follows the sand (1: at once).')];
    case 'filter.noiseMm': return [tr('silt.set.noise', 'Noise band'), tr('silt.set.noise.help', 'Changes smaller than this are the Kinect’s noise and are ignored.')];
    case 'filter.settleSeconds': return [tr('silt.set.settle', 'Settle'), tr('silt.set.settle.help', 'How long a change in the sand must last before it reaches the floor.')];
    case 'filter.handRiseMm': return [tr('silt.set.hand-rise', 'Hand rise'), tr('silt.set.hand-rise.help', 'How far above the sand something must be to count as a hand.')];
    case 'filter.handSettleSeconds': return [tr('silt.set.hand-settle', 'Hand settle'), tr('silt.set.hand-settle.help', 'How long something must stay still before it counts as sand, not a hand.')];
    case 'filter.handMargin': return [tr('silt.set.hand-margin', 'Hand margin'), tr('silt.set.hand-margin.help', 'Texels around a hand also kept out of the floor.')];
    case 'filter.fingerMm': return [tr('silt.set.finger', 'Finger rise'), tr('silt.set.finger.help', 'The height that marks a fingertip.')];
    case 'filter.fingerTexels': return [tr('silt.set.finger-reach', 'Finger reach'), tr('silt.set.finger-reach.help', 'How far from the palm a fingertip is looked for.')];
    case 'filter.touchMm': return [tr('silt.set.touch', 'Touch below'), tr('silt.set.touch.help', 'A hand lower than this over the sand touches it.')];
    // i18n: the Pool tab's Sand section: the size of the hand the pointer stands in for, a share of the sandbox's width
    case 'sand.testHandSize': return [tr('silt.set.test-hand-size', 'Test hand size'), tr('silt.set.test-hand-size.help', 'The test hand’s size about its palm, a share of the sandbox’s width (0.08: about an adult hand’s shadow on a 1 m sandbox).')];
    case 'kinect.spatialFiltering': return [tr('silt.set.spatial', 'Spatial filtering'), tr('silt.set.spatial.help', 'Smooths the depth image across neighbouring pixels.')];
    case 'kinect.inpainting': return [tr('silt.set.inpaint', 'Inpaint outliers'), tr('silt.set.inpaint.help', 'Repairs depth pixels that have no reading.')];
    case 'kinect.fullFrameFiltering': return [tr('silt.set.full-frame', 'Full frame filtering'), tr('silt.set.full-frame.help', 'Filters the whole depth image, not only the sand area.')];
    case 'kinect.quickReaction': return [tr('silt.set.quick', 'Quick reaction'), tr('silt.set.quick.help', 'Follows large changes at once instead of averaging them in.')];
    case 'kinect.averaging': return [tr('silt.set.averaging', 'Averaging'), tr('silt.set.averaging.help', 'How many depth frames are averaged together.')];
    case 'pool.autoEvents': return [tr('silt.set.auto-events', 'Events on their own'), tr('silt.set.auto-events.help', 'Drought, storm, duckweed and frost come now and then by themselves.')];
    case 'pool.copepods': return [tr('silt.set.copepods', 'Copepods (at most)'), tr('silt.set.copepods.help', 'How many copepods the pool holds at most.')];
    case 'colour.sand': return [tr('silt.set.sand-colour', 'Sand colour'), tr('silt.set.sand-colour.help', 'The sand’s colour under white light: measured with the colour camera, or picked.')];
    case 'colour.compensation': return [tr('silt.set.compensation', 'Compensation'), tr('silt.set.compensation.help', 'How far the projected colours are corrected for the sand’s colour (0: not at all).')];
    case 'colour.blackLevel': return [tr('silt.set.black', 'Black level'), tr('silt.set.black.help', 'Image values up to this are projected as black, so faint light does not tint the sand.')];
    case 'calib.showRoi': return [tr('silt.set.show-roi', 'Sand area on the sand'), tr('silt.set.show-roi.help', 'Draws the sand area’s outline on the sand, to check it.')];
    default: return null;
  }
}

const ON = () => tr('settings.on', 'On'), OFF = () => tr('settings.off', 'Off');

/** The value as its row shows it: decimals from the step, and the unit. */
export function fmtValue(def, v) {
  if (def.type === 'bool') return v ? ON() : OFF();
  if (typeof v !== 'number') return '';
  const step = def.step || 0.01;
  const d = def.type === 'int' ? 0 : Math.max(0, Math.min(3, Math.ceil(-Math.log10(step) - 1e-9)));
  return `${v.toFixed(d)}${def.unit ? ` ${def.unit}` : ''}`; // i18n-ignore (a number and its unit)
}

const hex = (c) => `#${(Array.isArray(c) ? c : [1, 1, 1]).map((x) => Math.round(Math.min(1, Math.max(0, +x || 0)) * 255).toString(16).padStart(2, '0')).join('')}`;
const unhex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);

export function createSiltConsole({ link, onTab = () => {}, pageFps = () => null }) {
  const st = {
    connected: false, schema: new Map(), values: {}, status: null, statusAt: 0, previews: {}, error: '', errorAt: 0,
    listeners: new Set(), firstTab: null, openedAt: performance.now(),
  };
  let doc = null, tab = 'pool', bar = null, top = null, rowsRoots = new Set(), sendTimers = new Map();

  const send = (m) => link()?.send({ to: 'silt', ...m });
  const changed = (what) => { for (const fn of st.listeners) fn(what); };

  /** A setting changed here: kept at once, sent to SILT (a slider's drag at most every 60 ms, and its last value). */
  function set(name, value, { now = true } = {}) {
    st.values[name] = value;
    clearTimeout(sendTimers.get(name));
    if (now) send({ op: 'set', name, value });
    else sendTimers.set(name, setTimeout(() => send({ op: 'set', name, value }), 60));
    refreshRows(name);
    changed('values');
  }
  const act = (name, args = {}) => send({ op: 'do', name, ...args });
  let wanted = [];
  /** Preview images wanted from SILT ('depth', 'color'), or none. */
  function wantPreviews(list, hz = 4) {
    const key = list.join();
    if (key === wanted.join()) return;
    wanted = list;
    send({ op: 'preview', which: list, hz });
  }

  function receive(m) {
    switch (m.silt) {
      case 'schema':
        st.schema = new Map((m.settings || []).map((d) => [d.name, d]));
        rebuildRows();
        changed('schema');
        break;
      case 'values':
        for (const [k, v] of Object.entries(m.values || {})) if (!sendTimers.has(k) || !pendingDrag(k)) st.values[k] = v;
        refreshRows();
        changed('values');
        break;
      case 'status':
        st.status = m; st.statusAt = performance.now();
        if (!st.firstTab) chooseFirstTab();
        changed('status');
        break;
      case 'preview':
        st.previews[m.which] = { url: `data:image/jpeg;base64,${m.data}`, w: m.w, h: m.h, at: performance.now() };
        changed('preview');
        break;
      case 'error':
        st.error = String(m.text || ''); st.errorAt = performance.now();
        changed('error');
        break;
      default: break;
    }
  }
  // (a slider still being dragged keeps its own value over SILT's echo)
  const pendingDrag = (name) => !!doc?.activeElement?.closest?.(`[data-set="${name}"]`);

  function onLink(state) {
    st.connected = state === 'open';
    if (st.connected) { wanted = []; send({ op: 'hello' }); }
    else st.status = null;
    changed('status');
  }

  // The app opens on Setup when anything is uncalibrated (or SILT is not there), and on the Pool otherwise.
  function chooseFirstTab() {
    const s = st.status;
    const ok = s && s.kinect?.open && s.roi?.defined && s.basePlane?.found && s.calibration?.calibrated;
    st.firstTab = ok ? 'pool' : 'setup';
    showTab(st.firstTab);
  }

  // ------------------------------------------------------------ the frame: tabs and status bar
  const TABS = () => [['setup', tr('silt.tab.setup', 'Setup')], ['pool', tr('silt.tab.pool', 'Pool')], ['lab', tr('silt.tab.lab', 'Field Lab')]];
  function mount(d) {
    doc = d;
    top = doc.createElement('header'); top.id = 'silt-top';
    top.innerHTML = `<span class="silt-mark" translate="no">SILT</span><nav class="tabs" role="tablist">${TABS().map(([id, t]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${id === tab}">${esc(t)}</button>`).join('')}</nav><span class="silt-top-r"></span>`;
    bar = doc.createElement('footer'); bar.id = 'silt-status';
    bar.title = tr('silt.status.open-setup', 'Open Setup');
    doc.body.append(top, bar);
    top.addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) showTab(b.dataset.tab); });
    bar.addEventListener('click', () => showTab('setup'));
    showTab(st.firstTab || tab);
    renderBar();
  }
  function showTab(id) {
    tab = id;
    if (!doc) return;
    doc.body.dataset.tab = id;
    for (const b of top.querySelectorAll('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === id));
    onTab(id);
    changed('tab');
  }

  // a status dot: ok (cyan), warning (sun), error (hot), unknown (gray)
  const dot = (level, text, tip) => `<span class="silt-dot" data-l="${level}" title="${esc(tip || text)}"><i></i>${esc(text)}</span>`;
  /** What the status bar and Setup say of SILT now: { kinect, projector, calibration } each [level, text, detail]. */
  function health() {
    const s = st.status;
    if (!st.connected || !s) {
      const t = tr('silt.status.no-silt', 'SILT not connected');
      return { silt: ['error', t], kinect: ['none', tr('silt.status.kinect', 'Kinect')], projector: ['none', tr('silt.status.projector', 'Projector')], calibration: ['none', tr('silt.status.calibration', 'Calibration')] };
    }
    const kinect = s.kinect?.open
      ? ['ok', tr('silt.status.kinect', 'Kinect'), tr('silt.status.kinect-fps', 'Kinect running, {fps} fps', { fps: Math.round(s.kinect.fps || 0) })]
      : ['error', tr('silt.status.kinect', 'Kinect'), tr('silt.status.kinect-none', 'No Kinect found (SILT tries again every 3 s)')];
    const projector = s.projector?.found
      ? ['ok', tr('silt.status.projector', 'Projector'), tr('silt.status.projector-res', 'Projector {w} × {h}', { w: s.projector.res?.[0] ?? 0, h: s.projector.res?.[1] ?? 0 })]
      : ['warning', tr('silt.status.projector', 'Projector'), tr('silt.status.projector-none', 'No second display found for the projector')];
    const c = s.calibration || {};
    const done = s.roi?.defined && s.basePlane?.found && c.calibrated;
    const calibration = c.state === 'calibrating' ? ['warning', tr('silt.status.calibration', 'Calibration'), c.text || tr('silt.status.calibrating', 'Calibrating')]
      : done ? ['ok', tr('silt.status.calibration', 'Calibration'), tr('silt.status.calibrated', 'Sand area, base plane and projector calibrated')]
        : ['error', tr('silt.status.calibration', 'Calibration'), tr('silt.status.uncalibrated', 'Not calibrated yet: open Setup')];
    return { silt: ['ok', 'SILT'], kinect, projector, calibration };
  }
  function renderBar() {
    if (!bar) return;
    const h = health(), s = st.status;
    const pf = pageFps();
    const rates = s ? tr('silt.status.rates', 'Pool {pool} fps · SILT {silt} fps · {frames} sand frames', { pool: pf == null ? '–' : Math.round(pf), silt: Math.round(s.fps || 0), frames: s.sand?.framesSent ?? 0 })
      : tr('silt.status.rates-pool', 'Pool {pool} fps', { pool: pf == null ? '–' : Math.round(pf) });
    const html = `${st.connected ? '' : dot('error', h.silt[1])}${dot(...h.kinect)}${dot(...h.projector)}${dot(...h.calibration)}<span class="silt-rates">${esc(rates)}</span>${st.error && performance.now() - st.errorAt < 8000 ? `<span class="silt-err">${esc(st.error)}</span>` : ''}`;
    if (bar.innerHTML !== html) bar.innerHTML = html;
  }

  // ------------------------------------------------------------ setting rows
  // A row for a setting, by name, from SILT's schema: a slider with its value, On/Off, or a colour. data-set names the
  // setting; rows update in place as SILT's values arrive.
  function row(name, { label, extra = '' } = {}) {
    const def = st.schema.get(name);
    if (!def) return `<div class="opt silt-row" data-set="${esc(name)}" data-missing="1"><span class="lbl">${esc(label || name)}</span><b class="silt-dim">–</b></div>`;
    const [l, help] = settingText(name) || [def.label, def.help];
    const lbl = `<span class="lbl"${help ? ` title="${esc(help)}"` : ''}>${esc(label || l)}</span>`;
    const v = st.values[name];
    if (def.type === 'bool') {
      return `<div class="opt silt-row" data-set="${esc(name)}">${lbl}<div class="row segs" role="group" aria-label="${esc(l)}"><button type="button" class="chip" data-v="1" aria-pressed="${!!v}">${esc(ON())}</button><button type="button" class="chip" data-v="0" aria-pressed="${!v}">${esc(OFF())}</button></div>${extra}</div>`;
    }
    if (def.type === 'color') {
      return `<div class="opt silt-row" data-set="${esc(name)}">${lbl}<div class="vol-row"><input type="color" value="${hex(v)}" aria-label="${esc(l)}"><b class="silt-hex">${hex(v)}</b>${extra}</div></div>`;
    }
    const step = def.step || (def.type === 'int' ? 1 : (def.max - def.min) / 200);
    return `<div class="opt silt-row" data-set="${esc(name)}">${lbl}<div class="vol-row"><input type="range" min="${def.min}" max="${def.max}" step="${step}" value="${typeof v === 'number' ? v : def.min}" aria-label="${esc(l)}"><b>${esc(fmtValue(def, v))}</b>${extra}</div></div>`;
  }
  /** Wire the rows inside root (once): their changes go to SILT. */
  function wireRows(root) {
    rowsRoots.add(root);
    root.addEventListener('input', (e) => {
      const r = e.target.closest('[data-set]'), def = r && st.schema.get(r.dataset.set);
      if (!def) return;
      if (e.target.type === 'range') { const v = def.type === 'int' ? Math.round(+e.target.value) : +e.target.value; r.querySelector('b').textContent = fmtValue(def, v); set(def.name, v, { now: false }); }
      if (e.target.type === 'color') { r.querySelector('.silt-hex').textContent = e.target.value; set(def.name, unhex(e.target.value), { now: false }); }
    });
    root.addEventListener('change', (e) => {
      const r = e.target.closest('[data-set]'), def = r && st.schema.get(r.dataset.set);
      if (!def) return;
      if (e.target.type === 'range') set(def.name, def.type === 'int' ? Math.round(+e.target.value) : +e.target.value);
      if (e.target.type === 'color') set(def.name, unhex(e.target.value));
    });
    root.addEventListener('click', (e) => {
      const c = e.target.closest('.silt-row .chip[data-v]'), r = c?.closest('[data-set]'), def = r && st.schema.get(r.dataset.set);
      if (!def || def.type !== 'bool') return;
      set(def.name, c.dataset.v === '1');
    });
  }
  function refreshRows(only) {
    for (const root of rowsRoots) {
      for (const r of root.querySelectorAll(only ? `[data-set="${only}"]` : '[data-set]')) {
        const def = st.schema.get(r.dataset.set);
        if (!def) continue;
        const v = st.values[def.name];
        if (def.type === 'bool') { for (const c of r.querySelectorAll('.chip[data-v]')) c.setAttribute('aria-pressed', String((c.dataset.v === '1') === !!v)); continue; }
        const input = r.querySelector('input');
        if (!input || doc?.activeElement === input) continue;
        if (def.type === 'color') { input.value = hex(v); r.querySelector('.silt-hex').textContent = hex(v); continue; }
        if (typeof v === 'number') { input.value = v; r.querySelector('b').textContent = fmtValue(def, v); }
      }
    }
  }
  // (rows built before the schema arrived are built again)
  let rebuilders = new Set(), barAt = 0;
  function rebuildRows() { for (const fn of rebuilders) fn(); }

  return {
    state: st,
    get tab() { return tab; },
    mount, showTab, receive, onLink, set, act, wantPreviews, health, row, wireRows, refreshRows,
    /** fn(what) on 'status', 'values', 'schema', 'preview', 'error' or 'tab'. */
    listen(fn) { st.listeners.add(fn); return () => st.listeners.delete(fn); },
    /** fn() whenever the rows must be built again (the schema arrived). */
    onSchema(fn) { rebuilders.add(fn); },
    /** Each frame or so: the status bar's rates; with no status for a while, SILT is taken as gone. */
    tick() {
      const now = performance.now();
      if (now - barAt < 250) return;
      barAt = now;
      if (st.connected && st.status && performance.now() - st.statusAt > 3000) { st.status = null; changed('status'); }
      // (SILT not there after 3 s: Setup, where its first step says so)
      if (!st.firstTab && performance.now() - st.openedAt > 3000) { st.firstTab = 'setup'; showTab('setup'); }
      renderBar();
    },
  };
}

// The window's frame, in the page's language: a tab bar along the top and a status bar along the bottom, the world's
// view between them (deskview's #desk-stage), the Pool and Setup tabs over it.
export const CONSOLE_CSS = `/* i18n-ignore (CSS) */
:root { --rail-h: 40px; --dock-h: 28px; --top: var(--rail-h); --bot: var(--dock-h); }
#silt-top { position: fixed; left: 0; right: 0; top: 0; height: var(--rail-h); z-index: 20; display: flex; align-items: stretch; gap: var(--s4);
  padding: 0 var(--s3); background: var(--panel-solid); border-bottom: 1px solid var(--line); }
#silt-top .silt-mark { align-self: center; color: var(--cyan); font-size: 13px; letter-spacing: .38em; font-weight: 500; font-stretch: 112%; }
#silt-top .tabs button { height: var(--rail-h); padding: 0 14px; font-size: 11px; letter-spacing: .16em; text-transform: uppercase; font-weight: 500; font-stretch: 112%; }
#silt-top .silt-top-r { margin-left: auto; align-self: center; color: var(--ink-3); }
#silt-status { position: fixed; left: 0; right: 0; bottom: 0; height: var(--dock-h); z-index: 20; display: flex; align-items: center; gap: var(--s4);
  padding: 0 var(--s3); background: var(--panel-solid); border-top: 1px solid var(--line); cursor: pointer; font-size: 11px; letter-spacing: .1em;
  text-transform: uppercase; font-weight: 500; font-stretch: 108%; color: var(--ink-2); white-space: nowrap; overflow: hidden; }
#silt-status:hover { color: var(--ink); }
.silt-dot { display: inline-flex; align-items: center; gap: 7px; }
.silt-dot i { width: 8px; height: 8px; border-radius: 50%; background: var(--ink-3); flex: none; }
.silt-dot[data-l="ok"] i { background: var(--cyan); box-shadow: 0 0 6px rgba(127, 214, 223, 0.6); }
.silt-dot[data-l="warning"] i { background: var(--sun); box-shadow: 0 0 6px rgba(241, 227, 160, 0.5); }
.silt-dot[data-l="error"] i { background: var(--hot); box-shadow: 0 0 6px rgba(255, 95, 58, 0.5); }
.silt-rates { margin-left: auto; color: var(--ink-3); font-variant-numeric: tabular-nums; }
.silt-err { color: var(--hot); text-transform: none; letter-spacing: .02em; overflow: hidden; text-overflow: ellipsis; }
body:not([data-tab="lab"]) #lab { display: none !important; }
body[data-tab="setup"] #spec, body[data-tab="setup"] #desk-stage, body[data-tab="setup"] #desk-bar, body[data-tab="setup"] #desk-loupe { display: none !important; }
body:not([data-tab="setup"]) #silt-setup { display: none !important; }
body:not([data-tab="pool"]) #silt-pool { display: none !important; }
.silt-row .vol-row input[type="color"] { width: 44px; height: 26px; padding: 0; border: 1px solid var(--line); background: none; cursor: pointer; }
.silt-row .vol-row b { width: auto; min-width: 5ch; white-space: nowrap; }
.silt-row .lbl[title] { cursor: help; }
.silt-dim { color: var(--ink-3); font-weight: 400; }
`;
