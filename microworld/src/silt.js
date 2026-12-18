// SILT: this build of the microworld runs inside SILT's sandbox installation (SILT's docs/PROCESS_NOTES.md,
// "microworld step 3"). Its window is the projector's: the world only, full screen, the whole sandbox at a fixed view,
// with nothing to click (SILT's ImGui interface drives it over the sand link, src/sand.js), and no Steam, Workshop,
// achievements, chronicler, cards, film, soundtrack or controller. The desktop window (src/deskview.js), opened from
// this page, is where the world is inspected.
export const SILT = true;

// What the projector's window takes no input for: every pointer, wheel, key and touch event stops at the window
// before the page's own handlers (registered later) can see it.
export function silenceInput(win = window) {
  const stop = (e) => { e.stopImmediatePropagation(); if (e.cancelable && e.type !== 'keyup') e.preventDefault(); };
  for (const t of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'mousedown', 'mouseup', 'mousemove', 'click', 'dblclick',
    'contextmenu', 'wheel', 'keydown', 'keyup', 'keypress', 'touchstart', 'touchmove', 'touchend', 'gamepadconnected']) {
    win.addEventListener(t, stop, { capture: true, passive: false });
  }
}

// The desktop window's document (src/deskview.js), once opened: the specimen panel and the Field Lab live there, so
// the page finds an element by id in either document.
let deskDoc = null;
export function setDeskDocument(doc) { deskDoc = doc; }
export const byId = (id) => document.getElementById(id) || deskDoc?.getElementById(id) || null;
