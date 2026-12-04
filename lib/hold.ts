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
