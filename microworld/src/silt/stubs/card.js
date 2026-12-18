// SILT: species cards left out of the build (stubs/README.md). The portrait's framing stays (the pipette's mini-cards
// and the close-up use it); no card is ever made or opened.
export const CARD_W = 660, CARD_H = 1050;
export const CARD_SCALE = 2;
export const PORTRAIT_BOX = { x: 30, y: 118, w: 600, h: 328 };
export const PORTRAIT_SHOWN = 0.78;
export async function strangerCard() { throw new Error('species cards are not part of this build'); }
export function createCards() {
  const none = () => {};
  return { isOpen: () => false, refresh: none, open: none, close: none, reset: none, songTick: none, render: none, openSaved: none };
}
