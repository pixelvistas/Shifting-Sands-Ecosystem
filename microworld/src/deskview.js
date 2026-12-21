// SILT: the desktop window, where the world is inspected (SILT's docs/PROCESS_NOTES.md, microworld step 3). The page
// itself is the projector's window (the world only, fixed on the whole sandbox); this one is opened from it with
// window.open, in the same renderer process, so its canvas is driven by the page's own GPU device.
//
// It has a camera of its own (drag to pan, scroll to zoom, a click picks a cell for the specimen panel):
//   - zoomed out to about the whole sandbox (zoom below MIRROR_MAX), it shows the projector's frame (the main canvas
//     drawn into a 2D canvas, cropped to the view): no second render;
//   - zoomed in past that, the world is drawn through the live close-up's path (Engine.frame's `specimen`: its own
//     cells, stone, bloom and light, at this window's size and camera). The main view's trails and eyepiece effects
//     are not part of that path.
// The loupe (L, or the Loupe button) magnifies the world under the pointer through the same path, in mirror mode.
// The close-up path draws one view a frame: while this window uses it, the specimen panel's own close-up waits
// (its readings go on).
// The specimen panel and the Field Lab are moved into this window (their elements are found in either document:
// byId, src/silt.js).
// The window is SILT's only interface (src/silt/console.js): its tabs along the top and its status bar along the
// bottom frame the view (#desk-stage, between them). In the Setup tab the view is hidden and draws nothing. On the
// Pool tab the pointer can be a tool on the view: sculpting the test sandbox (left raises, right digs) or a test hand
// (hovering shades, the left button touches); the view's own drag and click wait meanwhile.
import { tr } from './i18n.js';
import { trackGlass } from './glass.js';

export const MIRROR_MAX = 1.25;       // the zoom up to which the projector's frame is shown (enlarged)
const LOUPE_PX = 300;                 // the loupe's diameter (CSS px)
const LOUPE_ZOOM = 6;                 // its magnification over the whole-sandbox view

export function createDeskView({ device, canvasConfig, mainCanvas, eng, onPick, onOpen, onClose, onBuild, onTool }) {
  let win = null, doc = null, mirror = null, m2d = null, view = null, vctx = null, loupe = null, lctx = null, bar = null, stage = null;
  // shown: the view is on screen (not the Setup tab); tool: what the pointer does on it (null: inspect)
  let shown = true, tool = null;
  const cam = { x: 0, y: 0, zoom: 1 };
  const ptr = { x: -1, y: -1, in: false, down: null };
  let loupeOn = false, used = null; // used: which of view and loupe took the close-up this frame
  // the frosted glass of the panels moved here (src/glass.js), over the close-up view: the engine blurs the view under
  // them there (the close-up's own glass pass); in mirror mode they blur the mirror themselves (CSS backdrop-filter,
  // body.desk-mirror), since the mirror is a 2D canvas the engine does not draw
  let glass = null, glassNow = { rects: [], sigma: 0 };
  // the light field drawn over the view (setLight, the Field Lab's toggle): the hovering hands' shades, each where it
  // takes the light, faint; a 2D canvas over both the mirror and the close-up
  let light = null, l2d = null, lightDiscs = null;
  // (and the light's recent change, the engine's light history: a grid-sized image, warm where a shade has just lifted,
  // cool where one has just fallen)
  let change = null, c2d = null, changeImg = null;

  const grid = () => eng.grid || [1, 1];
  const dpr = () => Math.min(win?.devicePixelRatio || 1, 2);
  // (the view's area: the stage between the tab bar and the status bar)
  const area = () => stage?.getBoundingClientRect() || { left: 0, top: 0, width: win.innerWidth, height: win.innerHeight };
  const size = () => { const a = area(); return [Math.max(1, Math.round(a.width * dpr())), Math.max(1, Math.round(a.height * dpr()))]; };
  // device px per world unit at zoom 1: the whole sandbox fits (the world has the sandbox's aspect)
  const fitPPU = () => { const [w, h] = size(), [gw, gh] = grid(); return Math.min(w / gw, h / gh); };
  const ppu = () => fitPPU() * cam.zoom;
  const toWorld = (cx, cy) => { const a = area(), [w, h] = size(), p = ppu(); return [cam.x + ((cx - a.left) * dpr() - w / 2) / p, cam.y + ((cy - a.top) * dpr() - h / 2) / p]; };
  const clampCam = () => {
    const [gw, gh] = grid(), [w, h] = size(), p = ppu();
    const hw = w / (2 * p), hh = h / (2 * p);
    cam.x = hw * 2 >= gw ? gw / 2 : Math.min(gw - hw, Math.max(hw, cam.x));
    cam.y = hh * 2 >= gh ? gh / 2 : Math.min(gh - hh, Math.max(hh, cam.y));
  };

  function build() {
    doc = win.document;
    doc.title = 'SILT microworld'; // i18n-ignore (the window's name)
    // the page's styles, for the panels moved here
    for (const s of document.querySelectorAll('style, link[rel="stylesheet"]')) doc.head.appendChild(doc.importNode(s, true));
    const st = doc.createElement('style');
    st.textContent = `html, body { /* i18n-ignore (CSS) */ margin: 0; height: 100%; overflow: hidden; background: #000; }
      #desk-stage { position: fixed; left: 0; right: 0; top: var(--top, 0px); bottom: var(--bot, 0px); overflow: hidden; }
      #desk-stage.tool-sculpt, #desk-stage.tool-hand { cursor: crosshair; }
      #desk-mirror, #desk-view, #desk-light { position: absolute; inset: 0; width: 100%; height: 100%; }
      #desk-light { pointer-events: none; }
      #desk-loupe { position: fixed; width: ${LOUPE_PX}px; height: ${LOUPE_PX}px; border-radius: 50%; pointer-events: none;
        box-shadow: 0 0 0 1px rgba(236, 228, 234, 0.5), 0 0 24px rgba(0, 0, 0, 0.8); display: none; }
      #desk-bar { position: fixed; left: 50%; transform: translateX(-50%); bottom: calc(var(--bot, 0px) + 12px); display: flex; gap: 8px; align-items: center; z-index: 50;
        font: 12px/1.2 system-ui, sans-serif; color: #ece4ea; }
      #desk-bar button { background: rgba(30, 26, 38, 0.9); color: #ece4ea; border: 1px solid #2e2838; border-radius: 6px; padding: 5px 10px; cursor: pointer; }
      #desk-bar button[aria-pressed="true"] { border-color: #7bc491; color: #7bc491; }
      #desk-bar span { background: rgba(21, 18, 27, 0.8); padding: 5px 8px; border-radius: 6px; }
      body.desk-mirror #lab, body.desk-mirror #spec { -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); }`;
    doc.head.appendChild(st);
    doc.body.innerHTML = '';
    stage = doc.createElement('div'); stage.id = 'desk-stage';
    mirror = doc.createElement('canvas'); mirror.id = 'desk-mirror';
    view = doc.createElement('canvas'); view.id = 'desk-view'; view.style.display = 'none';
    loupe = doc.createElement('canvas'); loupe.id = 'desk-loupe';
    light = doc.createElement('canvas'); light.id = 'desk-light'; light.style.display = 'none';
    bar = doc.createElement('div'); bar.id = 'desk-bar';
    bar.innerHTML = `<button data-a="fit">${tr('silt.desk.fit', 'Whole sandbox')}</button><button data-a="loupe" aria-pressed="false">${tr('silt.desk.loupe', 'Loupe (L)')}</button><span data-z></span>`;
    stage.append(mirror, view, light);
    doc.body.append(stage, loupe, bar);
    m2d = mirror.getContext('2d');
    l2d = light.getContext('2d');
    vctx = view.getContext('webgpu');
    // (the close-up's glass pass copies out of the view's texture)
    vctx.configure({ ...canvasConfig(), usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    lctx = loupe.getContext('webgpu');
    lctx.configure(canvasConfig());
    bar.addEventListener('click', (e) => {
      const a = e.target.closest('button')?.dataset.a;
      if (a === 'fit') { cam.zoom = 1; cam.x = grid()[0] / 2; cam.y = grid()[1] / 2; }
      if (a === 'loupe') setLoupe(!loupeOn);
    });
    cam.x = grid()[0] / 2; cam.y = grid()[1] / 2;
    wireInput();
    onBuild?.(doc, stage);
  }

  function setLoupe(on) {
    loupeOn = on;
    bar.querySelector('[data-a="loupe"]').setAttribute('aria-pressed', String(on));
  }

  // the tool's pointer on the view: uv over the sandbox (0..1), the buttons held
  const uvOf = (e) => { const [x, y] = toWorld(e.clientX, e.clientY), [gw, gh] = grid(); return [x / gw, y / gh]; };
  const toolEvent = (e, kind) => {
    const [u, v] = uvOf(e);
    onTool?.({ tool, kind, u, v, inside: u >= 0 && u <= 1 && v >= 0 && v <= 1, left: (e.buttons & 1) !== 0, right: (e.buttons & 2) !== 0 });
  };

  function wireInput() {
    win.addEventListener('wheel', (e) => {
      if (!e.target.closest?.('#desk-stage')) return;
      e.preventDefault();
      const before = toWorld(e.clientX, e.clientY);
      cam.zoom = Math.min(400, Math.max(1, cam.zoom * Math.exp(-e.deltaY * 0.0015)));
      const after = toWorld(e.clientX, e.clientY);
      cam.x += before[0] - after[0]; cam.y += before[1] - after[1];
      clampCam();
    }, { passive: false });
    const onWorld = (e) => e.target === mirror || e.target === view || e.target === stage;
    stage.addEventListener('contextmenu', (e) => { if (tool) e.preventDefault(); });
    win.addEventListener('pointerdown', (e) => {
      if (tool && onWorld(e)) { e.preventDefault(); stage.setPointerCapture?.(e.pointerId); toolEvent(e, 'down'); return; }
      if (!onWorld(e) || e.button !== 0) return;
      ptr.down = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false, t: performance.now() };
    });
    win.addEventListener('pointermove', (e) => {
      ptr.x = e.clientX; ptr.y = e.clientY; ptr.in = onWorld(e);
      if (tool) { if (ptr.in || e.buttons) toolEvent(e, 'move'); else onTool?.({ tool, kind: 'leave' }); return; }
      const d = ptr.down;
      if (!d) return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true;
      if (d.moved) { const p = ppu() / dpr(); cam.x = d.cx - (e.clientX - d.x) / p; cam.y = d.cy - (e.clientY - d.y) / p; clampCam(); }
    });
    win.addEventListener('pointerup', (e) => {
      if (tool) { toolEvent(e, 'up'); return; }
      const d = ptr.down;
      ptr.down = null;
      if (!d || d.moved || performance.now() - d.t > 400) return;
      // a click: the cell under it (in the loupe, at the loupe's magnification)
      const w = toWorld(e.clientX, e.clientY);
      onPick(w, loupeOn && !closeupMode() ? fitPPU() * LOUPE_ZOOM / dpr() : ppu() / dpr());
    });
    win.addEventListener('pointerleave', () => { ptr.in = false; if (tool) onTool?.({ tool, kind: 'leave' }); });
    win.addEventListener('keydown', (e) => {
      if (e.target.closest?.('input, textarea, select') || !shown) return;
      if (e.key === 'l' || e.key === 'L') setLoupe(!loupeOn);
      else if (e.key === '0' || e.key === 'Home') { cam.zoom = 1; clampCam(); }
    });
    win.addEventListener('resize', clampCam);
    win.addEventListener('beforeunload', () => { win = null; onClose?.(); });
  }

  const closeupMode = () => cam.zoom >= MIRROR_MAX;
  // the light field: each shade a faint cool disc, as strong as the share of the light it takes, its soft edge where
  // the shade's is (the outer fifth of its radius), and a fine ring at its edge
  function drawLight(w, h) {
    if (light.width !== w || light.height !== h) { light.width = w; light.height = h; }
    l2d.clearRect(0, 0, w, h);
    const p = ppu();
    drawChange(w, h, p);
    for (const s of lightDiscs) {
      const x = (s.x - cam.x) * p + w / 2, y = (s.y - cam.y) * p + h / 2, r = s.r * p, a = Math.min(1, s.s / 0.85);
      if (x + r < 0 || y + r < 0 || x - r > w || y - r > h || r < 1) continue;
      const g = l2d.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(110, 140, 255, ${0.32 * a})`);
      g.addColorStop(0.8, `rgba(110, 140, 255, ${0.32 * a})`);
      g.addColorStop(1, 'rgba(110, 140, 255, 0)');
      l2d.fillStyle = g;
      l2d.beginPath(); l2d.arc(x, y, r, 0, 2 * Math.PI); l2d.fill();
      l2d.strokeStyle = `rgba(160, 180, 255, ${0.5 * a})`;
      l2d.lineWidth = Math.max(1, dpr());
      l2d.beginPath(); l2d.arc(x, y, r, 0, 2 * Math.PI); l2d.stroke();
    }
  }

  // the light's recent change (Engine.lightDiff, + dawn, − dusk; a full shade lifted or fallen is ±0.85), over the
  // grid it lies on: warm gold where the light has just risen, cool blue where it has just fallen, as strong as the
  // change, smoothed between cells
  function drawChange(w, h, p) {
    const d = eng.lightDiff, [gw, gh] = grid();
    if (!d || !eng.lightBox || d.length !== gw * gh) return;
    if (!change || change.width !== gw || change.height !== gh) {
      change = doc.createElement('canvas'); change.width = gw; change.height = gh;
      c2d = change.getContext('2d'); changeImg = c2d.createImageData(gw, gh);
    }
    const px = changeImg.data;
    for (let i = 0; i < d.length; i++) {
      const v = Math.max(-1, Math.min(1, d[i] / 0.85)), o = 4 * i;
      if (v >= 0) { px[o] = 255; px[o + 1] = 196; px[o + 2] = 80; } else { px[o] = 110; px[o + 1] = 140; px[o + 2] = 255; }
      px[o + 3] = Math.round(Math.min(1, Math.abs(v) * 1.5) * 150);
    }
    c2d.putImageData(changeImg, 0, 0);
    l2d.imageSmoothingEnabled = true;
    l2d.drawImage(change, (0 - cam.x) * p + w / 2, (0 - cam.y) * p + h / 2, gw * p, gh * p);
  }

  return {
    get open() { return !!win && !win.closed; },
    get cam() { return cam; },
    get doc() { return win && !win.closed ? doc : null; },
    /** Whether the view is on screen (false in the Setup tab: it draws nothing then). */
    setShown(on) { shown = on; if (!on) setLoupe(false); },
    /** What the pointer does on the view: null (inspect: drag, zoom, pick), 'sculpt' or 'hand'; onTool hears it. */
    setTool(t) {
      if (t === tool) return;
      if (tool) onTool?.({ tool, kind: 'leave' });
      tool = t;
      if (stage) stage.className = t ? `tool-${t}` : '';
    },
    /** Open the window (or bring it forward); false where the page may not open one. */
    show(panels = []) {
      if (win && !win.closed) { win.focus(); return true; }
      win = window.open('', 'silt-desk', 'width=1440,height=900');
      if (!win) return false;
      build();
      const moved = [];
      for (const id of panels) { const el = document.getElementById(id); if (el) { doc.body.appendChild(doc.adoptNode(el)); moved.push(el); } }
      glass = trackGlass(moved, view);
      onOpen?.(doc);
      return true;
    },
    close() { if (win && !win.closed) win.close(); win = null; },
    /** The light field shown over the view: the shades [{ x, y, r, s }] (world units; s the share of the light taken), or
     * null for none. */
    setLight(discs) { lightDiscs = discs; },
    /** The display changed (HDR, wide color): the window's canvases take the page's new setup. */
    reconfigure() {
      if (!win || win.closed) return;
      vctx.configure({ ...canvasConfig(), usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
      lctx.configure(canvasConfig());
    },
    /**
     * Before the page's frame: the close-up this window asks of the engine (Engine.frame's `specimen`), or null: the
     * view itself when zoomed in, else the loupe while it is on and the pointer is over the world.
     */
    closeup() {
      used = null;
      if (!win || win.closed || !eng.grid || !shown) return null;
      const [w, h] = size();
      if (closeupMode()) {
        if (view.width !== w || view.height !== h) { view.width = w; view.height = h; }
        used = 'view';
        const g = glass?.poll();
        if (g) glassNow = g;
        const tex = vctx.getCurrentTexture();
        // (world: the whole world drawn as the projector's view draws it, dry floor, water's surface and murk included)
        return { target: tex.createView(), targetTex: tex, w, h, cx: cam.x, cy: cam.y, ppu: ppu(), dpr: dpr(), live: true, world: true,
          glass: glassNow.rects, glassSigma: glassNow.sigma };
      }
      if (loupeOn && ptr.in) {
        const d = Math.round(LOUPE_PX * dpr());
        if (loupe.width !== d || loupe.height !== d) { loupe.width = d; loupe.height = d; }
        const [cx, cy] = toWorld(ptr.x, ptr.y);
        used = 'loupe';
        return { target: lctx.getCurrentTexture().createView(), w: d, h: d, cx, cy, ppu: fitPPU() * LOUPE_ZOOM, dpr: dpr(), live: true, world: true };
      }
      return null;
    },
    /** After the page's frame: the projector's frame shown (mirror mode), the canvases and the loupe placed. */
    present() {
      if (!win || win.closed || !eng.grid) return;
      if (!shown) {
        // (Setup: the view is hidden; the page's state classes still reach the panels)
        const cls = document.body.className.replace(/\bsilt-projector\b/, '').trim();
        if (doc.body.className !== cls) doc.body.className = cls;
        return;
      }
      // the page's state classes (the specimen panel and the Field Lab are styled by them), but the projector's own
      const [w, h] = size();
      const zoomed = closeupMode();
      const mirrorOn = !(zoomed && used === 'view');
      const cls = (document.body.className.replace(/\bsilt-projector\b/, '') + (mirrorOn ? ' desk-mirror' : '')).trim();
      if (doc.body.className !== cls) doc.body.className = cls;
      view.style.display = zoomed && used === 'view' ? '' : 'none';
      mirror.style.display = zoomed && used === 'view' ? 'none' : '';
      loupe.style.display = used === 'loupe' ? 'block' : 'none';
      if (used === 'loupe') { loupe.style.left = `${ptr.x - LOUPE_PX / 2}px`; loupe.style.top = `${ptr.y - LOUPE_PX / 2}px`; }
      // i18n: the desktop window's zoom ({z}, a number); mirror: whether it shows the projector's frame (yes or no)
      bar.querySelector('[data-z]').textContent = tr('silt.desk.zoom', '× {z}{mirror, select, yes { (projector frame)} other {}}', { z: cam.zoom.toFixed(cam.zoom < 10 ? 2 : 0), mirror: zoomed ? 'no' : 'yes' });
      light.style.display = lightDiscs ? '' : 'none';
      if (lightDiscs) drawLight(w, h);
      if (zoomed && used === 'view') return;
      // the projector's frame: the main canvas spans the whole sandbox (its view is fixed), so the window's view is a
      // crop of it
      if (mirror.width !== w || mirror.height !== h) { mirror.width = w; mirror.height = h; }
      const [gw, gh] = grid(), mw = mainCanvas.width, mh = mainCanvas.height;
      const mp = Math.max(mw / gw, mh / gh); // the main view's device px per unit (fitPPU there: it covers)
      const vw = w / ppu(), vh = h / ppu();
      const sx = mw / 2 + (cam.x - vw / 2 - gw / 2) * mp, sy = mh / 2 + (cam.y - vh / 2 - gh / 2) * mp;
      m2d.fillStyle = '#000';
      m2d.fillRect(0, 0, w, h);
      try { m2d.drawImage(mainCanvas, sx, sy, vw * mp, vh * mp, 0, 0, w, h); } catch { /* the main canvas not drawn yet */ }
    },
  };
}
