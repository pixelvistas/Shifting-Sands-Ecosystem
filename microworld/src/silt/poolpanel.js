// SILT: the desktop window's Pool tab (SILT's docs/PROCESS_NOTES.md, "one app", part 2): what SILT's Microworld window
// held, as a panel over the pool's view in the microworld's own style.
//   Run          stop and start, a new world, the speed, the particle count; the world's time, cells and era
//   Copepods     how many the pool holds at most (kept by SILT), one more now
//   Saved worlds save with a name, load, delete
//   Look         glow, darkfield optics, film grain, exposure, trails, specks (the page's own settings)
//   Pool events  start one, end the one under way, events on their own (kept by SILT)
//   Sand         the source, the water level (kept by SILT) and its default; the test sandbox's tools on the view
//                itself: sculpting (left raises, right digs), a test hand (hovering shades, the left button touches),
//                levelling it again
//   Filter       the sand's smoothing and the hands' thresholds (kept by SILT)
// The world's commands go through the page's own handler for SILT's commands (siltCommand), so the Pool tab and SILT's
// debug window act alike.
import { tr } from '../i18n.js';
import { section, block, disclosure, ruled, wireDisclosures } from '../ui.js';
import { esc, fmtValue } from './console.js';

const PARTICLES = [16384, 32768, 65536, 131072, 262144, 524288];
// the speed slider: 0..1 over 0.25× to 16× (logarithmic)
const SPEED_LO = 0.25, SPEED_HI = 16;
const speedOf = (t) => SPEED_LO * Math.pow(SPEED_HI / SPEED_LO, t);
const tOfSpeed = (s) => Math.log(Math.max(SPEED_LO, Math.min(SPEED_HI, s)) / SPEED_LO) / Math.log(SPEED_HI / SPEED_LO);
const EXP_LO = 0.25, EXP_HI = 4;
const expOf = (t) => EXP_LO * Math.pow(EXP_HI / EXP_LO, t);
const tOfExp = (s) => Math.log(Math.max(EXP_LO, Math.min(EXP_HI, s)) / EXP_LO) / Math.log(EXP_HI / EXP_LO);

const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }; // i18n-ignore (a clock)
const kfmt = (n) => (n >= 1000 ? `${Math.round(n / 1024)} k` : String(n)); // i18n-ignore (a count)

function eventName(type) {
  switch (type) {
    case 'drought': return tr('silt.pool.event.drought', 'Drought');
    case 'storm': return tr('silt.pool.event.storm', 'Storm');
    case 'duckweed': return tr('silt.pool.event.duckweed', 'Duckweed');
    case 'frost': return tr('silt.pool.event.frost', 'Frost');
    default: return type;
  }
}

export function createPoolPanel({ console: sc, command, worldStatus, listSaves, setTool }) {
  let doc = null, el = null, tool = null, saves = [], lastStatus = '', refreshAt = 0;

  const chip = (a, text, pressed, extra = '') => `<button type="button" class="chip" data-a="${a}"${pressed == null ? '' : ` aria-pressed="${!!pressed}"`}${extra}>${esc(text)}</button>`;
  const btn = (a, text, extra = '') => `<button type="button" class="btn" data-a="${a}"${extra}>${esc(text)}</button>`;
  const slider = (id, label, t, value) => `<div class="opt"><span class="lbl">${esc(label)}</span><div class="vol-row"><input type="range" data-r="${id}" min="0" max="1" step="0.001" value="${t}" aria-label="${esc(label)}"><b data-rv="${id}">${esc(value)}</b></div></div>`;

  function html() {
    const w = worldStatus() || {};
    const look = w.look || {};
    const run = block('', `<div class="row silt-btns">${btn('play', w.paused ? tr('silt.pool.start', 'Start') : tr('silt.pool.stop', 'Stop'), ' data-k="play"')}${btn('newWorld', tr('silt.pool.new-world', 'New world'))}</div>`
      + slider('speed', tr('silt.pool.speed', 'Speed'), tOfSpeed(typeof w.speed === 'number' ? w.speed : 1), typeof w.speed === 'number' ? `${w.speed.toFixed(2)}×` : tr('silt.pool.fast', 'Fast'))
      + `<div class="opt"><span class="lbl"></span><div class="row segs">${chip('speed1', '1×')}${chip('speedFast', tr('silt.pool.fast', 'Fast'), w.speed === 'fast')}</div></div>`
      + `<div class="opt"><span class="lbl">${esc(tr('silt.pool.particles', 'Particles'))}</span><div class="row segs many" style="--cols: 3">${PARTICLES.map((n) => chip(`n:${n}`, kfmt(n), n === w.count)).join('')}</div></div>`
      + `<div data-k="readout"></div>`);
    const pods = block('', sc.row('pool.copepods') + `<div class="opt"><span class="lbl"></span><div class="row silt-btns">${btn('addCopepod', tr('silt.pool.add-copepod', 'Add copepod'))}<span class="silt-dim" data-k="pods"></span></div></div>`);
    const saved = block('', `<div class="row silt-save"><input type="text" data-k="saveName" maxlength="60" placeholder="${esc(tr('silt.pool.save-name', 'Name (optional)'))}">${btn('save', tr('silt.pool.save', 'Save'))}</div><div class="silt-saves" data-k="saves"></div>`);
    const lookRows = slider('glow', tr('silt.pool.glow', 'Glow'), (look.glow ?? 0.012) / 0.05, (look.glow ?? 0.012).toFixed(3))
      + `<div class="opt"><span class="lbl">${esc(tr('silt.pool.optics', 'Darkfield optics'))}</span><div class="row segs">${[tr('settings.off', 'Off'), tr('silt.pool.optics.light', 'Light'), tr('silt.pool.optics.full', 'Full'), tr('silt.pool.optics.strong', 'Strong')].map((t, i) => chip(`scope:${i}`, t, (look.microscope ?? 2) === i)).join('')}</div></div>`
      + `<div class="opt"><span class="lbl">${esc(tr('silt.pool.grain', 'Film grain'))}</span><div class="row segs">${[tr('settings.off', 'Off'), tr('silt.pool.grain.fine', 'Fine'), tr('silt.pool.grain.heavy', 'Heavy')].map((t, i) => chip(`grain:${i}`, t, (look.grain ?? 0) === i)).join('')}</div></div>`
      + slider('exposure', tr('silt.pool.exposure', 'Exposure'), tOfExp(look.exposure ?? 1), (look.exposure ?? 1).toFixed(2))
      + slider('trails', tr('silt.pool.trails', 'Trails'), (look.trails ?? 0.45) / 0.95, (look.trails ?? 0.45).toFixed(2))
      + `<div class="opt"><span class="lbl">${esc(tr('silt.pool.specks', 'Specks'))}</span><div class="row segs">${chip('specks:1', tr('settings.on', 'On'), !!look.specks)}${chip('specks:0', tr('settings.off', 'Off'), !look.specks)}</div></div>`;
    const events = block('', `<div data-k="event"></div><div class="row silt-btns" data-k="events">${(w.events || []).map((t) => btn(`event:${t}`, eventName(t))).join('')}</div>` + sc.row('pool.autoEvents'));
    const sandRows = `<div data-k="sand"></div>`
      + sc.row('sand.water', { extra: `<button type="button" class="chip" data-a="waterDefault" title="${esc(tr('silt.pool.water-default.tip', 'The water just above flat sand: the sand’s median height plus 10 mm'))}">${esc(tr('silt.pool.water-default', 'Default'))}</button>` })
      + `<div class="opt"><span class="lbl">${esc(tr('silt.pool.pointer', 'Pointer'))}</span><div class="row segs">${chip('tool:', tr('silt.pool.tool.inspect', 'Inspect'), !tool)}${chip('tool:sculpt', tr('silt.pool.tool.sculpt', 'Sculpt'), tool === 'sculpt', ' data-k="sculpt"')}${chip('tool:hand', tr('silt.pool.tool.hand', 'Test hand'), tool === 'hand')}</div></div>`
      + `<p class="silt-note" data-k="toolNote"></p>`
      + sc.row('sand.testHandSize')
      + `<div class="opt"><span class="lbl"></span><div class="row silt-btns">${btn('resetSand', tr('silt.pool.reset-sand', 'Level the test sand'), ' data-k="resetSand"')}</div></div>`;
    const filters = ['filter.smoothing', 'filter.noiseMm', 'filter.settleSeconds', 'filter.handRiseMm', 'filter.handSettleSeconds', 'filter.handMargin', 'filter.fingerMm', 'filter.fingerTexels', 'filter.touchMm'].map((n) => sc.row(n)).join('');
    return `<div class="silt-scroll">`
      + section('run', tr('silt.pool.run', 'Run'), run)
      + section('pods', tr('silt.pool.copepods', 'Copepods'), pods)
      + section('saves', tr('silt.pool.saved', 'Saved worlds'), saved)
      + section('look', tr('silt.pool.look', 'Look'), block('', lookRows))
      + section('events', tr('silt.pool.events', 'Pool events'), events)
      + section('sand', tr('silt.pool.sand', 'Sand'), block('', sandRows) + disclosure('filter', tr('silt.pool.filter', 'Filter: smoothing and hands'), filters))
      + `</div>`;
  }

  function build() {
    if (!el) return;
    el.innerHTML = html();
    renderSaves();
    refresh(true);
  }

  function renderSaves() {
    const box = el?.querySelector('[data-k="saves"]');
    if (!box) return;
    box.innerHTML = saves.length
      ? saves.map((s) => `<div class="silt-save-row" data-id="${esc(s.id)}"><span><b>${esc(s.name || s.id)}</b><i class="silt-dim">${esc(tr('silt.pool.save-info', '{time} · {n} particles', { time: clock(s.simTime), n: kfmt(s.count || 0) }))}</i></span>${`<button type="button" class="chip" data-a="load">${esc(tr('silt.pool.load', 'Load'))}</button><button type="button" class="chip" data-a="remove">${esc(tr('silt.pool.delete', 'Delete'))}</button>`}</div>`).join('')
      : `<p class="silt-dim">${esc(tr('silt.pool.no-saves', 'No saved worlds.'))}</p>`;
  }
  async function reloadSaves() {
    try { saves = (await listSaves()) || []; } catch { saves = []; }
    renderSaves();
  }

  // what changes as the world runs, a few times a second
  function refresh(force = false) {
    if (!el) return;
    const w = worldStatus() || {};
    const s = sc.state.status;
    const key = JSON.stringify([w.paused, w.speed, w.count, Math.floor(w.simTime || 0), w.living, w.species, w.era, w.phase, w.event, w.copepods, w.look, s?.sand, tool]);
    if (!force && key === lastStatus) return;
    lastStatus = key;
    const set = (k, text) => { const e = el.querySelector(`[data-k="${k}"]`); if (e && e.textContent !== text) e.textContent = text; };
    const play = el.querySelector('[data-k="play"]');
    if (play) play.textContent = w.paused ? tr('silt.pool.start', 'Start') : tr('silt.pool.stop', 'Stop');
    const ro = el.querySelector('[data-k="readout"]');
    if (ro) ro.innerHTML = ruled([
      [tr('silt.pool.time', 'World time'), `<b>${esc(clock(w.simTime))}</b>`],
      [tr('silt.pool.living', 'Living'), `<b>${esc(tr('silt.pool.living-n', '{n, number} cells · {s, number} species', { n: w.living || 0, s: w.species || 0 }))}</b>`],
      [tr('silt.pool.era', 'Era'), `<b>${esc([w.era, w.phase].filter(Boolean).join(' · '))}</b>`],
    ]);
    for (const b of el.querySelectorAll('[data-a^="n:"]')) b.setAttribute('aria-pressed', String(+b.dataset.a.slice(2) === w.count));
    const sp = el.querySelector('[data-r="speed"]');
    if (sp && doc.activeElement !== sp && typeof w.speed === 'number') sp.value = tOfSpeed(w.speed);
    const spv = el.querySelector('[data-rv="speed"]');
    if (spv && doc.activeElement !== sp) spv.textContent = typeof w.speed === 'number' ? `${w.speed.toFixed(2)}×` : tr('silt.pool.fast', 'Fast');
    el.querySelector('[data-a="speedFast"]')?.setAttribute('aria-pressed', String(w.speed === 'fast'));
    const look = w.look || {};
    for (const b of el.querySelectorAll('[data-a^="scope:"]')) b.setAttribute('aria-pressed', String(+b.dataset.a.slice(6) === look.microscope));
    for (const b of el.querySelectorAll('[data-a^="grain:"]')) b.setAttribute('aria-pressed', String(+b.dataset.a.slice(6) === look.grain));
    for (const b of el.querySelectorAll('[data-a^="specks:"]')) b.setAttribute('aria-pressed', String((b.dataset.a === 'specks:1') === !!look.specks));
    for (const [id, v, txt] of [['glow', (look.glow ?? 0) / 0.05, (look.glow ?? 0).toFixed(3)], ['exposure', tOfExp(look.exposure ?? 1), (look.exposure ?? 1).toFixed(2)], ['trails', (look.trails ?? 0) / 0.95, (look.trails ?? 0).toFixed(2)]]) {
      const r = el.querySelector(`[data-r="${id}"]`);
      if (r && doc.activeElement !== r) { r.value = v; el.querySelector(`[data-rv="${id}"]`).textContent = txt; }
    }
    const pods = w.copepods;
    set('pods', pods ? tr('silt.pool.pods-in', '{n, number} in the pool', { n: pods.n }) : '');
    const ev = el.querySelector('[data-k="event"]');
    if (ev) ev.innerHTML = w.event
      ? `<div class="opt"><span class="lbl silt-warn">${esc(eventName(w.event.type))}</span><div class="row silt-btns"><span class="silt-dim">${esc(w.event.phase || '')}</span><button type="button" class="chip" data-a="endEvent">${esc(tr('silt.pool.end-event', 'End'))}</button></div></div>`
      : `<p class="silt-dim">${esc(tr('silt.pool.no-event', 'No event under way.'))}</p>`;
    for (const b of el.querySelectorAll('[data-a^="event:"]')) b.disabled = !!w.event;
    // the sand: from the Kinect, or the test sandbox (no Kinect) that the pointer may sculpt
    const sand = s?.sand;
    const fromTest = !sand || sand.source === 'test';
    const sandBox = el.querySelector('[data-k="sand"]');
    if (sandBox) sandBox.innerHTML = ruled([
      [tr('silt.pool.source', 'Source'), `<b>${esc(!s ? tr('silt.status.no-silt', 'SILT not connected') : fromTest ? tr('silt.pool.source-test', 'Test sandbox (no Kinect)') : tr('silt.pool.source-kinect', 'Kinect, calibrated'))}</b>`],
      [tr('silt.pool.water-height', 'Water height'), `<b>${sand ? esc(tr('silt.pool.mm', '{mm} mm', { mm: Math.round(sand.waterMm) })) : '–'}</b>`],
      [tr('silt.pool.hands', 'Hands'), `<b>${sand ? sand.hands : '–'}</b>`],
    ]);
    const def = el.querySelector('[data-a="waterDefault"]');
    if (def) def.disabled = !sc.state.values['sand.waterChosen'];
    const sculpt = el.querySelector('[data-k="sculpt"]');
    if (sculpt) sculpt.disabled = !fromTest || !s;
    const reset = el.querySelector('[data-k="resetSand"]');
    if (reset) reset.disabled = !fromTest || !s;
    if (tool === 'sculpt' && (!fromTest || !s)) useTool(null);
    set('toolNote', tool === 'sculpt' ? tr('silt.pool.tool.sculpt.note', 'On the view: the left button raises the sand, the right button digs.')
      : tool === 'hand' ? tr('silt.pool.tool.hand.note', 'On the view: the pointer is a hand. Hovering shades the water; holding the left button touches. Touch, lift and touch elsewhere to carry organisms.')
        : tr('silt.pool.tool.inspect.note', 'On the view: drag to pan, scroll to zoom, click an organism to inspect it.'));
  }

  function useTool(t) {
    tool = t || null;
    setTool(tool);
    for (const b of el?.querySelectorAll('[data-a^="tool:"]') || []) b.setAttribute('aria-pressed', String(b.dataset.a.slice(5) === (tool || '')));
    lastStatus = '';
  }

  async function click(e) {
    const b = e.target.closest('[data-a]');
    if (!b || b.disabled) return;
    const a = b.dataset.a, w = worldStatus() || {};
    if (a === 'play') await command({ cmd: w.paused ? 'play' : 'pause' });
    else if (a === 'newWorld') await command({ cmd: 'newWorld' });
    else if (a === 'speed1') await command({ cmd: 'speed', value: 1 });
    else if (a === 'speedFast') await command({ cmd: 'speed', value: 'fast' });
    else if (a.startsWith('n:')) await command({ cmd: 'particles', value: +a.slice(2) });
    else if (a === 'addCopepod') await command({ cmd: 'addCopepod' });
    else if (a === 'save') { const i = el.querySelector('[data-k="saveName"]'); await command({ cmd: 'save', name: i.value.trim() }); i.value = ''; await reloadSaves(); }
    else if (a === 'load') await command({ cmd: 'load', id: b.closest('[data-id]').dataset.id });
    else if (a === 'remove') { await command({ cmd: 'removeSave', id: b.closest('[data-id]').dataset.id }); await reloadSaves(); }
    else if (a.startsWith('scope:')) await command({ cmd: 'look', microscope: +a.slice(6) });
    else if (a.startsWith('grain:')) await command({ cmd: 'look', grain: +a.slice(6) });
    else if (a.startsWith('specks:')) await command({ cmd: 'look', specks: a === 'specks:1' });
    else if (a.startsWith('event:')) await command({ cmd: 'event', type: a.slice(6) });
    else if (a === 'endEvent') await command({ cmd: 'endEvent' });
    else if (a === 'waterDefault') sc.act('waterDefault');
    else if (a === 'resetSand') sc.act('resetSand');
    else if (a.startsWith('tool:')) useTool(a.slice(5));
    refresh(true);
  }
  function input(e) {
    const r = e.target.closest('[data-r]');
    if (!r) return;
    const t = +r.value, id = r.dataset.r, out = el.querySelector(`[data-rv="${id}"]`);
    if (id === 'speed') { const v = speedOf(t); out.textContent = `${v.toFixed(2)}×`; if (e.type === 'change') command({ cmd: 'speed', value: v }); }
    if (id === 'glow') { out.textContent = (t * 0.05).toFixed(3); command({ cmd: 'look', glow: t * 0.05 }); }
    if (id === 'exposure') { const v = expOf(t); out.textContent = v.toFixed(2); command({ cmd: 'look', exposure: v }); }
    if (id === 'trails') { out.textContent = (t * 0.95).toFixed(2); command({ cmd: 'look', trails: t * 0.95 }); }
  }

  return {
    /** Built into the desktop window's document. */
    mount(d) {
      doc = d;
      el = doc.createElement('aside');
      el.id = 'silt-pool';
      el.className = 'panel silt-side';
      el.setAttribute('aria-label', tr('silt.tab.pool', 'Pool'));
      doc.body.appendChild(el);
      build();
      sc.wireRows(el);
      wireDisclosures(el);
      el.addEventListener('click', click);
      el.addEventListener('input', input);
      el.addEventListener('change', input);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.k === 'saveName') el.querySelector('[data-a="save"]').click(); });
      // (SILT's schema came after the panel was built: its rows again)
      sc.onSchema(() => build());
      sc.listen((what) => { if (what === 'status' || what === 'values') refresh(); });
      reloadSaves();
    },
    /** The tab shown again: the saved worlds anew. */
    shown() { reloadSaves(); refresh(true); },
    /** The tab left: the pointer inspects again (no tool off the tab). */
    left() { if (tool) useTool(null); },
    /** A few times a second, while shown. */
    tick(now) { if (el && now - refreshAt > 250) { refreshAt = now; refresh(); } },
    get tool() { return tool; },
  };
}

// The Pool and Setup tabs' panels: docked to the left like the Field Lab, scrolling
export const POOL_CSS = `/* i18n-ignore (CSS) */
.silt-side { position: fixed; z-index: 5; left: 0; top: var(--top); bottom: var(--bot); width: var(--lab-pw); display: flex; flex-direction: column;
  border-right: 1px solid var(--line); }
.silt-scroll { overflow-y: auto; padding: var(--s3) var(--s3) var(--s5); display: flex; flex-direction: column; gap: var(--s4); scrollbar-width: thin; }
.silt-side .opt { grid-template-columns: 8.4em minmax(0, 1fr); min-height: 34px; }
.silt-side .opt > .lbl { white-space: normal; }
.silt-btns { display: flex; flex-wrap: wrap; gap: var(--s2); align-items: center; }
.silt-btns .btn:disabled, .silt-side .chip:disabled { opacity: .35; cursor: default; }
.silt-save { display: flex; gap: var(--s2); }
.silt-save input { flex: 1; }
.silt-saves { display: flex; flex-direction: column; }
.silt-save-row { display: flex; align-items: center; gap: var(--s2); min-height: 38px; border-top: 1px dashed var(--line-faint); }
.silt-save-row > span { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.silt-save-row b { font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.silt-save-row i { font-style: normal; font-size: 11px; }
.silt-note { margin: 0; color: var(--ink-3); font-size: 12px; line-height: 1.4; }
.silt-warn { color: var(--sun) !important; }
`;
