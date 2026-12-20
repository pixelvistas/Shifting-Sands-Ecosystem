// SILT: the desktop window's Setup tab (SILT's docs/PROCESS_NOTES.md, "one app", part 3): a guide through what the
// sandbox needs, step by step. The steps are listed on the left; the step chosen shows what it needs, its progress and a
// clear success or error message, its actions and settings, and the live view that goes with it on the right:
//   1 Kinect               the connection; the depth view
//   2 Sand area            Magic Sand's region of interest, found from the depth or set by dragging its corners on the
//                          depth view; the base plane from the flattened sand
//   3 Projector            the projector-Kinect calibration (the chessboard on the sand); the colour camera's view
//   4 Water                the water level, on the live sand as the pool receives it
//   5 Colour on the sand   the sand's colour (measured under white light, or picked), the compensation and the black
//                          level applied to the projector's image; the colour camera's view
//   6 Start                the projector handed over to the pool
// Calibration's own messages (Magic Sand's, in SILT) appear in the step under way, with their OK.
import { tr } from '../i18n.js';
import { disclosure, wireDisclosures } from '../ui.js';
import { esc } from './console.js';

const STEPS = () => [
  ['kinect', tr('silt.setup.kinect', 'Kinect')],
  ['area', tr('silt.setup.area', 'Sand area')],
  ['projector', tr('silt.setup.projector', 'Projector')],
  ['water', tr('silt.setup.water', 'Water')],
  ['colour', tr('silt.setup.colour', 'Colour on the sand')],
  ['start', tr('silt.setup.start', 'Start')],
];

// Magic Sand's progress through the chessboard's ten places: "Calibration (low) # 3/5", "(high) # 2/5"
function chessProgress(text) {
  const m = /\((low|high)\)\s*#\s*(\d+)\s*\/\s*5/.exec(text || '');
  return m ? ((m[1] === 'high' ? 5 : 0) + (+m[2] - 1)) / 10 : null;
}

export function createSetup({ console: sc, sandFrame }) {
  let doc = null, el = null, list = null, main = null, view = null, img = null, cv = null, c2d = null;
  let step = null, lastKey = '';
  // the sand area being dragged on the depth view (Kinect pixels), until it is sent
  let drag = null, roiLocal = null;

  const st = () => sc.state.status;
  const connected = () => sc.state.connected && !!st();

  /** Each step's state: [level ('ok', 'warning', 'error', 'none'), a short line]. */
  function stateOf(id) {
    const s = st();
    if (!connected()) return ['none', tr('silt.status.no-silt', 'SILT not connected')];
    const c = s.calibration || {};
    switch (id) {
      case 'kinect': return s.kinect?.open ? ['ok', tr('silt.setup.kinect.ok', 'Connected, {fps} fps', { fps: Math.round(s.kinect.fps || 0) })] : ['error', tr('silt.setup.kinect.none', 'Not found')];
      case 'area':
        if (!s.kinect?.open) return ['none', tr('silt.setup.needs-kinect', 'Needs the Kinect')];
        if (c.state === 'calibrating' && !c.calibrated && !s.roi?.defined) return ['warning', tr('silt.setup.working', 'Working…')];
        if (s.roi?.defined && s.basePlane?.found) return ['ok', tr('silt.setup.area.ok', 'Area and base plane set')];
        if (s.roi?.defined) return ['warning', tr('silt.setup.area.plane', 'Base plane missing')];
        return ['error', tr('silt.setup.area.none', 'Not set')];
      case 'projector':
        if (c.state === 'calibrating') return ['warning', c.text || tr('silt.setup.working', 'Working…')];
        if (c.calibrated) return ['ok', tr('silt.setup.projector.ok', 'Calibrated')];
        if (!s.projector?.found) return ['warning', tr('silt.setup.projector.display', 'No second display')];
        return ['error', tr('silt.setup.projector.none', 'Not calibrated')];
      case 'water': return s.sand?.framesSent > 0 ? ['ok', tr('silt.setup.water.ok', 'Water at {mm} mm', { mm: Math.round(s.sand.waterMm) })] : ['warning', tr('silt.setup.water.none', 'No sand frames yet')];
      case 'colour': {
        const comp = sc.state.values['colour.compensation'] || 0, black = sc.state.values['colour.blackLevel'] || 0;
        return comp > 0 || black > 0 ? ['ok', tr('silt.setup.colour.on', 'Correction on')] : ['none', tr('silt.setup.colour.off', 'Optional: no correction')];
      }
      case 'start': return c.state === 'running' ? ['ok', tr('silt.setup.start.ok', 'The pool has the projector')] : allReady() ? ['warning', tr('silt.setup.start.ready', 'Ready to start')] : ['error', tr('silt.setup.start.not-ready', 'Steps 1 to 3 first')];
      default: return ['none', ''];
    }
  }
  const allReady = () => { const s = st(); return !!(s && s.kinect?.open && s.roi?.defined && s.basePlane?.found && s.calibration?.calibrated); };
  // the first step not done (the guide opens there)
  function firstOpen() {
    for (const [id] of STEPS()) { const [l] = stateOf(id); if (l === 'error' || (l === 'warning' && id !== 'start')) return id; }
    return 'start';
  }

  // ------------------------------------------------------------ the step's text, actions and settings
  const btn = (a, text, { disabled = false, primary = false } = {}) => `<button type="button" class="btn${primary ? ' silt-primary' : ''}" data-a="${a}"${disabled ? ' disabled' : ''}>${esc(text)}</button>`;
  const msg = (level, text) => (text ? `<p class="silt-msg" data-l="${level}">${esc(text)}</p>` : '');
  function body(id) {
    const s = st() || {}, c = s.calibration || {}, busy = c.state === 'calibrating';
    const [level, line] = stateOf(id);
    let need = '', acts = '', rows = '', extra = '';
    switch (id) {
      case 'kinect':
        need = tr('silt.setup.kinect.need', 'A Kinect for Xbox 360 (model 1414 or 1473) on USB, with its own power supply, looking straight down on the sand. SILT looks for it every three seconds.');
        rows = disclosure('kfilter', tr('silt.setup.kinect.filter', 'Depth filtering'), ['kinect.spatialFiltering', 'kinect.inpainting', 'kinect.fullFrameFiltering', 'kinect.quickReaction', 'kinect.averaging'].map((n) => sc.row(n)).join(''));
        break;
      case 'area':
        need = tr('silt.setup.area.need', 'The part of the depth image that is sand, and the base plane: the height of flat sand. Flatten the sand first. Find the area automatically (SILT looks for the sandbox’s walls), or drag its corners on the depth view; drawing a new rectangle from outside it starts afresh.');
        acts = btn('detectRoi', tr('silt.setup.area.detect', 'Find automatically'), { disabled: busy || !s.kinect?.open })
          + btn('basePlane', tr('silt.setup.area.plane-take', 'Take the base plane'), { disabled: busy || !s.roi?.defined })
          + btn('autoAdjustRoi', tr('silt.setup.area.fit', 'Fit to the projected area'), { disabled: busy || !c.calibrated });
        extra = s.roi?.defined ? `<p class="silt-dim">${esc(tr('silt.setup.area.rect', 'Area: {w} × {h} pixels at {x}, {y}{mm, select, none {} other {; about {mm} mm}}', { w: Math.round(s.roi.rect[2]), h: Math.round(s.roi.rect[3]), x: Math.round(s.roi.rect[0]), y: Math.round(s.roi.rect[1]), mm: s.sizeMm?.[0] > 0 ? `${Math.round(s.sizeMm[0])} × ${Math.round(s.sizeMm[1])}` : 'none' }))}</p>` : '';
        break;
      case 'projector': {
        need = tr('silt.setup.projector.need', 'The projector on the second display, looking down on the same sand. SILT projects a chessboard at ten places on the flattened sand and finds each with the colour camera; halfway through it asks for a board over the sandbox, for the higher points. Keep the room’s light steady and do not touch the sand meanwhile.');
        acts = busy ? btn('cancel', tr('silt.setup.cancel', 'Cancel'))
          : btn('calibrateProjector', tr('silt.setup.projector.go', 'Calibrate the projector'), { disabled: !s.kinect?.open || !s.roi?.defined, primary: true });
        rows = sc.row('calib.showRoi');
        const p = chessProgress(c.text);
        if (busy && p != null) extra = `<div class="silt-progress"><i style="width: ${Math.round(p * 100)}%"></i></div>`;
        break;
      }
      case 'water':
        need = tr('silt.setup.water.need', 'Where the water stands on the sand. Its default is just above flat sand, so flat sand is mostly water and building up makes land. The view shows the sand as the pool receives it: blue where it is under water.');
        rows = sc.row('sand.water', { extra: `<button type="button" class="chip" data-a="waterDefault"${sc.state.values['sand.waterChosen'] ? '' : ' disabled'}>${esc(tr('silt.pool.water-default', 'Default'))}</button>` });
        break;
      case 'colour':
        need = tr('silt.setup.colour.need', 'Sand is not white: it tints the projected colours. Measure the sand’s colour (the projector lights it white for two seconds), or pick it, then set how far the colours are corrected. The black level keeps faint light off the sand.');
        acts = btn('measureSand', s.measuring ? tr('silt.setup.colour.measuring', 'Measuring…') : tr('silt.setup.colour.measure', 'Measure the sand’s colour'), { disabled: !!s.measuring || !s.kinect?.open || !s.roi?.defined });
        rows = ['colour.sand', 'colour.compensation', 'colour.blackLevel'].map((n) => sc.row(n)).join('');
        extra = `<div class="silt-swatches" data-k="swatches"></div>`;
        break;
      case 'start':
        need = tr('silt.setup.start.need', 'With the sand area, the base plane and the projector calibrated, the projector shows the pool. SILT’s own window leaves the projector, and the pool’s floor follows the sand.');
        acts = c.state === 'running' ? btn('stop', tr('silt.setup.start.back', 'Back to setup'))
          : btn('start', tr('silt.setup.start.go', 'Start the pool'), { disabled: !allReady(), primary: true });
        extra = `<ol class="silt-check">${STEPS().slice(0, 5).map(([sid, t]) => { const [l, ln] = stateOf(sid); return `<li data-l="${l}"><i></i><b>${esc(t)}</b><span>${esc(ln)}</span></li>`; }).join('')}</ol>`;
        break;
      default: break;
    }
    // the calibration's message to the user, with its OK, in the step that started it
    const prompt = c.prompt && (id === 'area' || id === 'projector')
      ? `<div class="silt-prompt"><b>${esc(c.prompt.title || tr('silt.setup.prompt', 'Calibration'))}</b><p>${esc(c.prompt.message)}</p><div class="silt-btns">${btn('confirm', tr('silt.setup.ok', 'OK'), { primary: true })}${btn('cancel', tr('silt.setup.cancel', 'Cancel'))}</div></div>` : '';
    const status = (id === 'area' || id === 'projector') && c.text ? msg(c.level, c.text) : '';
    const title = STEPS().find(([sid]) => sid === id)?.[1] || '';
    return `<div class="silt-step-h"><h2>${esc(title)}</h2><span class="silt-dot" data-l="${level}"><i></i>${esc(line)}</span></div>`
      + `<p class="silt-need">${esc(need)}</p>${prompt}${status}${extra}`
      + (acts ? `<div class="silt-btns">${acts}</div>` : '') + (rows ? `<div class="silt-rows">${rows}</div>` : '')
      + (sc.state.error && performance.now() - sc.state.errorAt < 8000 ? msg('error', sc.state.error) : '');
  }

  function renderList() {
    if (!list) return;
    list.innerHTML = STEPS().map(([id, t], i) => { const [l, line] = stateOf(id); return `<button type="button" class="silt-step" data-step="${id}" aria-current="${id === step}"><span class="silt-num" data-l="${l}">${i + 1}</span><span><b>${esc(t)}</b><i>${esc(line)}</i></span></button>`; }).join('');
  }
  function render(force = false) {
    if (!el) return;
    if (!step) step = firstOpen();
    const key = JSON.stringify([step, st(), sc.state.connected, sc.state.error, sc.state.schema.size, sc.state.values['sand.waterChosen'], sc.state.values['colour.compensation'], sc.state.values['colour.blackLevel']]);
    if (!force && key === lastKey) return;
    lastKey = key;
    renderList();
    // (rows being dragged are left alone: only their values change, in place)
    if (!force && main.contains(doc.activeElement) && doc.activeElement.matches('input')) { sc.refreshRows(); return; }
    const open = new Set([...main.querySelectorAll('.disc-h[aria-expanded="true"]')].map((h) => h.parentElement.dataset.disc));
    main.innerHTML = body(step);
    for (const d of open) { const h = main.querySelector(`[data-disc="${d}"] > .disc-h`); if (h) { h.setAttribute('aria-expanded', 'true'); h.nextElementSibling.hidden = false; } }
    sc.refreshRows();
    renderSwatches();
    wantViews();
  }

  // ------------------------------------------------------------ the live view
  const viewOf = (id) => (id === 'kinect' || id === 'area' ? 'depth' : id === 'projector' || id === 'colour' ? 'color' : id === 'water' ? 'sand' : null);
  function wantViews() {
    const v = el && doc?.body.dataset.tab === 'setup' ? viewOf(step) : null;
    sc.wantPreviews(v === 'depth' || v === 'color' ? [v] : []);
  }
  // the image fitted in the view: its rectangle in CSS px
  function fit(w, h) {
    const r = view.getBoundingClientRect(), s = Math.min(r.width / w, r.height / h);
    return { x: (r.width - w * s) / 2, y: (r.height - h * s) / 2, s, w: w * s, h: h * s, cw: r.width, ch: r.height };
  }
  function drawView() {
    if (!view || doc.body.dataset.tab !== 'setup') return;
    const v = viewOf(step), s = st();
    const r = view.getBoundingClientRect(), dpr = Math.min(2, doc.defaultView.devicePixelRatio || 1);
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    c2d.clearRect(0, 0, r.width, r.height);
    const label = view.querySelector('.silt-view-l');
    if (v === 'depth' || v === 'color') {
      const p = sc.state.previews[v];
      const kr = s?.kinect?.res || [640, 480];
      if (p && img.dataset.src !== p.url) { img.src = p.url; img.dataset.src = p.url; }
      img.hidden = !p;
      const f = fit(kr[0], kr[1]);
      Object.assign(img.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px` });
      label.textContent = !connected() ? tr('silt.status.no-silt', 'SILT not connected') : !s.kinect?.open ? tr('silt.setup.kinect.none', 'Not found')
        : v === 'depth' ? tr('silt.setup.view.depth', 'Depth: near is bright') : tr('silt.setup.view.color', 'Colour camera');
      // the sand area over the image (Kinect pixels), with its corners to drag
      if (s?.roi && (step === 'area' || step === 'kinect' || step === 'projector')) {
        const rr = roiLocal || (s.roi.defined ? s.roi.rect : null);
        if (rr) {
          c2d.strokeStyle = roiLocal ? '#f1e3a0' : '#7fd6df';
          c2d.lineWidth = 1.5;
          c2d.strokeRect(f.x + rr[0] * f.s, f.y + rr[1] * f.s, rr[2] * f.s, rr[3] * f.s);
          if (step === 'area') {
            c2d.fillStyle = c2d.strokeStyle;
            for (const [cx, cy] of corners(rr)) c2d.fillRect(f.x + cx * f.s - 4, f.y + cy * f.s - 4, 8, 8);
          }
        }
      }
    } else if (v === 'sand') {
      img.hidden = true;
      const fr = sandFrame();
      label.textContent = fr ? tr('silt.setup.view.sand', 'The sand as the pool receives it: blue under water') : tr('silt.setup.water.none', 'No sand frames yet');
      if (fr) drawSand(fr);
    } else {
      img.hidden = true;
      label.textContent = '';
    }
  }
  // the live sand: heights 0..1, under the water blue (deeper, darker), above it sand (higher, lighter); hands as rings
  let sandImg = null, sandCv = null;
  function drawSand(fr) {
    const { w, h, heights } = fr, water = sc.state.values['sand.water'] ?? fr.water;
    if (!sandCv) { sandCv = doc.createElement('canvas'); }
    if (sandCv.width !== w || sandCv.height !== h) { sandCv.width = w; sandCv.height = h; sandImg = null; }
    const g = sandCv.getContext('2d');
    if (!sandImg) sandImg = g.createImageData(w, h);
    const d = sandImg.data;
    for (let i = 0; i < w * h; i++) {
      const z = heights[i];
      let r, gg, b;
      if (z <= water) { const k = Math.min(1, (water - z) / Math.max(0.02, water)); r = 20 - 12 * k; gg = 80 - 50 * k; b = 150 - 60 * k; }
      else { const k = Math.min(1, (z - water) / Math.max(0.02, 1 - water)); r = 120 + 110 * k; gg = 100 + 95 * k; b = 70 + 80 * k; }
      d[i * 4] = r; d[i * 4 + 1] = gg; d[i * 4 + 2] = b; d[i * 4 + 3] = 255;
    }
    g.putImageData(sandImg, 0, 0);
    const f = fit(w, h);
    c2d.imageSmoothingEnabled = true;
    c2d.drawImage(sandCv, f.x, f.y, f.w, f.h);
    c2d.strokeStyle = '#ff5f3a';
    c2d.lineWidth = 1.5;
    for (const hd of fr.hands || []) { c2d.beginPath(); c2d.arc(f.x + hd.palmX * f.w, f.y + hd.palmY * f.h, Math.max(4, hd.radius * f.w), 0, Math.PI * 2); c2d.stroke(); }
  }
  // the colour step: a few of the pool's colours as projected now (top) and as they would look on this sand (below)
  function renderSwatches() {
    const box = main?.querySelector('[data-k="swatches"]');
    if (!box) return;
    const a = sc.state.values['colour.sand'] || [1, 1, 1];
    const t = transfer(sc.state.values);
    const cols = [[0.49, 0.84, 0.87], [0.95, 0.89, 0.63], [1, 0.37, 0.23], [0.55, 0.85, 0.45], [0.75, 0.5, 0.9], [0.35, 0.35, 0.35], [0.08, 0.08, 0.08]];
    const css = (c) => `rgb(${c.map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255)).join(',')})`;
    const out = (c) => c.map((x, k) => Math.min(1, Math.max(0, x * t.slope[k] + t.intercept[k])));
    box.innerHTML = `<span class="silt-dim">${esc(tr('silt.setup.colour.before', 'On the sand, uncorrected'))}</span><div>${cols.map((c) => `<i style="background:${css(c.map((x, k) => x * a[k]))}"></i>`).join('')}</div>`
      + `<span class="silt-dim">${esc(tr('silt.setup.colour.after', 'On the sand, corrected'))}</span><div>${cols.map((c) => `<i style="background:${css(out(c).map((x, k) => x * a[k]))}"></i>`).join('')}</div>`;
  }

  // ------------------------------------------------------------ dragging the sand area on the depth view
  const corners = (r) => [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0] + r[2], r[1] + r[3]], [r[0], r[1] + r[3]]];
  function toKinect(e) {
    const s = st(), kr = s?.kinect?.res || [640, 480], f = fit(kr[0], kr[1]), b = view.getBoundingClientRect();
    return [Math.min(kr[0], Math.max(0, (e.clientX - b.left - f.x) / f.s)), Math.min(kr[1], Math.max(0, (e.clientY - b.top - f.y) / f.s)), f.s];
  }
  function down(e) {
    if (step !== 'area' || viewOf(step) !== 'depth' || !st()?.kinect?.open || e.button !== 0) return;
    const [x, y, sc_] = toKinect(e), r = st().roi?.defined ? st().roi.rect : null;
    const reach = 10 / sc_;
    let k = -1;
    if (r) corners(r).forEach(([cx, cy], i) => { if (Math.abs(cx - x) < reach && Math.abs(cy - y) < reach) k = i; });
    // a corner: the opposite one stays; elsewhere: a new rectangle from here
    if (k >= 0) { const o = corners(r)[(k + 2) % 4]; drag = { ax: o[0], ay: o[1] }; }
    else drag = { ax: x, ay: y };
    roiLocal = [drag.ax, drag.ay, 0, 0];
    view.setPointerCapture?.(e.pointerId);
    move(e);
  }
  function move(e) {
    if (!drag) return;
    const [x, y] = toKinect(e);
    roiLocal = [Math.min(drag.ax, x), Math.min(drag.ay, y), Math.abs(x - drag.ax), Math.abs(y - drag.ay)];
  }
  function up() {
    if (!drag) return;
    drag = null;
    const r = roiLocal;
    if (r && r[2] >= 8 && r[3] >= 8) sc.act('setRoi', { x: Math.round(r[0]), y: Math.round(r[1]), w: Math.round(r[2]), h: Math.round(r[3]) });
    // (kept on screen until SILT's status shows the new area)
    setTimeout(() => { roiLocal = null; }, 1200);
  }

  function click(e) {
    const s = e.target.closest('[data-step]');
    if (s) { step = s.dataset.step; render(true); return; }
    const b = e.target.closest('[data-a]');
    if (!b || b.disabled) return;
    const a = b.dataset.a;
    if (a === 'start') { sc.act('showRoi', { on: false }); sc.act('start'); setTimeout(() => sc.showTab('pool'), 300); }
    else sc.act(a);
  }

  return {
    mount(d) {
      doc = d;
      el = doc.createElement('section');
      el.id = 'silt-setup';
      el.innerHTML = `<nav class="silt-steps panel" aria-label="${esc(tr('silt.tab.setup', 'Setup'))}"></nav><div class="silt-setup-r"><div class="silt-step-b panel"></div><div class="silt-view"><img alt="" hidden><canvas></canvas><span class="silt-view-l"></span></div></div>`;
      doc.body.appendChild(el);
      list = el.querySelector('.silt-steps');
      main = el.querySelector('.silt-step-b');
      view = el.querySelector('.silt-view');
      img = view.querySelector('img');
      cv = view.querySelector('canvas');
      c2d = cv.getContext('2d');
      el.addEventListener('click', click);
      sc.wireRows(main);
      wireDisclosures(main);
      view.addEventListener('pointerdown', down);
      view.addEventListener('pointermove', move);
      view.addEventListener('pointerup', up);
      view.addEventListener('pointercancel', up);
      sc.listen((what) => {
        if (what === 'tab') { if (doc.body.dataset.tab === 'setup') { if (!step) step = firstOpen(); render(true); } else wantViews(); return; }
        if (what === 'values') renderSwatches();
        if (what !== 'preview') render(what === 'schema');
      });
      sc.onSchema(() => render(true));
      render(true);
    },
    /** Each frame while shown: the live view. */
    tick() { drawView(); },
  };
}

/**
 * The projector's correction for coloured sand, per channel (sRGB): out = in × slope + intercept. The sand reflects
 * a[c] of each channel (its colour under white light, brightest channel 1), so a neutral colour reaches the eye tinted;
 * full compensation scales each channel by min(a) / a[c], so it reaches the eye neutral, at the cost of brightness;
 * `colour.compensation` sets how far (0 to 1). The black level b maps in ≤ b to 0 and stretches the rest:
 * (in − b) / (1 − b).
 */
export function transfer(values) {
  const a = (values['colour.sand'] || [1, 1, 1]).map((x) => Math.max(0.05, +x || 1));
  const k = Math.min(1, Math.max(0, +values['colour.compensation'] || 0)), b = Math.min(0.5, Math.max(0, +values['colour.blackLevel'] || 0));
  const lo = Math.min(...a);
  const gain = a.map((x) => 1 - k * (1 - lo / x));
  return { slope: gain.map((g) => g / (1 - b)), intercept: gain.map((g) => (-b * g) / (1 - b)), on: k > 0 || b > 0 };
}

/**
 * Apply the correction to the projector's image (the page's canvas, `target`): an SVG colour filter in the page's own
 * document, as a CSS filter on the canvas. The desktop window copies the canvas itself, so it shows the pool
 * uncorrected.
 */
export function applySandColour(document_, target, values) {
  const t = transfer(values);
  let svg = document_.getElementById('silt-sand-svg');
  if (!svg) {
    svg = document_.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = 'silt-sand-svg';
    svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
    svg.style.position = 'absolute';
    svg.innerHTML = '<filter id="silt-sand" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="linear"/><feFuncG type="linear"/><feFuncB type="linear"/></feComponentTransfer></filter>'; // i18n-ignore (SVG)
    document_.body.appendChild(svg);
  }
  const f = svg.querySelectorAll('feFuncR, feFuncG, feFuncB');
  f.forEach((e, k) => { e.setAttribute('slope', t.slope[k].toFixed(4)); e.setAttribute('intercept', t.intercept[k].toFixed(4)); });
  target.style.filter = t.on ? 'url(#silt-sand)' : '';
}

export const SETUP_CSS = `/* i18n-ignore (CSS) */
#silt-setup { position: fixed; left: 0; right: 0; top: var(--top); bottom: var(--bot); display: grid; grid-template-columns: 260px minmax(0, 1fr); background: var(--bg); }
.silt-steps { display: flex; flex-direction: column; padding: var(--s3) 0; border-right: 1px solid var(--line); overflow-y: auto; }
.silt-step { display: flex; align-items: center; gap: var(--s3); border: 0; border-left: 2px solid transparent; padding: var(--s3) var(--s3); text-align: left; }
.silt-step[aria-current="true"] { border-left-color: var(--hot); background: linear-gradient(90deg, rgba(255, 95, 58, 0.08), transparent); color: var(--ink); }
.silt-step > span:last-child { display: flex; flex-direction: column; min-width: 0; }
.silt-step b { font-weight: 500; font-size: 13px; color: var(--ink); }
.silt-step i { font-style: normal; font-size: 11.5px; color: var(--ink-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.silt-num { flex: none; width: 26px; height: 26px; display: grid; place-items: center; border: 1px solid var(--line-2); border-radius: 50%; font-size: 12px; color: var(--ink-2); }
.silt-num[data-l="ok"] { border-color: var(--cyan); color: var(--bg); background: var(--cyan); }
.silt-num[data-l="warning"] { border-color: var(--sun); color: var(--sun); }
.silt-num[data-l="error"] { border-color: var(--hot); color: var(--hot); }
.silt-setup-r { display: grid; grid-template-rows: auto minmax(0, 1fr); min-width: 0; min-height: 0; }
.silt-step-b { padding: var(--s3) var(--s4) var(--s3); display: flex; flex-direction: column; gap: var(--s3); border-bottom: 1px solid var(--line); max-height: 52vh; overflow-y: auto; }
.silt-step-h { display: flex; align-items: center; gap: var(--s4); }
.silt-step-h h2 { font-size: 18px; letter-spacing: .04em; }
.silt-need { margin: 0; color: var(--ink-2); max-width: 72ch; line-height: 1.5; }
.silt-msg { margin: 0; padding: var(--s2) var(--s3); border-left: 2px solid var(--ink-3); background: rgba(127, 214, 223, 0.04); }
.silt-msg[data-l="ok"] { border-color: var(--cyan); color: var(--cyan); }
.silt-msg[data-l="warning"] { border-color: var(--sun); color: var(--sun); }
.silt-msg[data-l="error"] { border-color: var(--hot); color: var(--hot); }
.silt-prompt { padding: var(--s3); border: 1px solid var(--sun); background: rgba(241, 227, 160, 0.06); display: flex; flex-direction: column; gap: var(--s2); max-width: 72ch; }
.silt-prompt b { color: var(--sun); font-weight: 500; letter-spacing: .08em; text-transform: uppercase; font-size: 11px; }
.silt-prompt p { margin: 0; font-size: 15px; }
.silt-primary { color: var(--bg) !important; background: var(--cyan); border-color: var(--cyan); }
.silt-primary:hover { background: var(--ink); border-color: var(--ink); }
.silt-primary:disabled { background: none; color: var(--ink-3) !important; border-color: var(--line); }
.silt-rows { display: flex; flex-direction: column; max-width: 640px; }
.silt-rows .opt { grid-template-columns: 10em minmax(0, 1fr); min-height: 36px; }
.silt-progress { height: 6px; max-width: 420px; background: rgba(127, 214, 223, 0.1); outline: 1px solid var(--line); }
.silt-progress i { display: block; height: 100%; background: var(--sun); transition: width .4s ease; }
.silt-view { position: relative; min-height: 0; background: #000; touch-action: none; }
.silt-view img, .silt-view canvas { position: absolute; }
.silt-view canvas { inset: 0; width: 100%; height: 100%; }
.silt-view img { image-rendering: auto; }
.silt-view-l { position: absolute; left: var(--s3); bottom: var(--s3); font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: var(--ink-3); pointer-events: none; }
.silt-check { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--s1); }
.silt-check li { display: grid; grid-template-columns: 14px 12em minmax(0, 1fr); gap: var(--s2); align-items: center; }
.silt-check i { width: 8px; height: 8px; border-radius: 50%; background: var(--ink-3); }
.silt-check li[data-l="ok"] i { background: var(--cyan); }
.silt-check li[data-l="warning"] i { background: var(--sun); }
.silt-check li[data-l="error"] i { background: var(--hot); }
.silt-check b { font-weight: 500; }
.silt-check span { color: var(--ink-3); }
.silt-swatches { display: grid; grid-template-columns: auto 1fr; gap: var(--s2) var(--s3); align-items: center; max-width: 560px; }
.silt-swatches div { display: flex; gap: 4px; }
.silt-swatches i { width: 30px; height: 22px; outline: 1px solid var(--line); }
`;
