// zoom-safe: only compares the pointer with a screen rect. (See lib/zoom.ts.)
/**
 * Something is being recorded (or a take is waiting to be kept): whatever card it's in stays open until it's done.
 * A press outside the card, or Esc, doesn't close it then (the recording would end with it). Set by MediaCapture; the
 * windows a card opens in ask held() before they close on their own.
 */
let holds = 0;
export function hold(): () => void {
  holds++;
  let done = false;
  return () => { if (!done) { done = true; holds--; } };
}
export const held = () => holds > 0;

/** Olive's face (at the top of the page) under a window's dimmed backdrop, where it was pressed: the press is hers, not
 *  the backdrop's (the backdrop would close the window, and she'd never hear it). Pressed for her; true if it was. */
export function pressedOlive(x: number, y: number): boolean {
  const d = document.querySelector("[data-olive-dock]");
  const r = d?.getBoundingClientRect();
  if (!d || !r || x < r.left - 4 || x > r.right + 4 || y < r.top - 4 || y > r.bottom + 4) return false;
  const b = document.elementsFromPoint(x, y).find((el) => d.contains(el))?.closest("button") ?? d.querySelector("button");
  if (!(b instanceof HTMLElement)) return false;
  b.click();
  return true;
}
