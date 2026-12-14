/**
 * What may stop a card from closing: writing that isn't saved yet. The open card sets the check; every way out of it
 * (Later, ✕, Esc, a click outside, Back, choosing another path) asks it first, so nothing typed is lost on the way out.
 */
let check: (() => Promise<boolean>) | null = null;

/** Set while a card is open; returns the way to take it off again. */
export function setLeaveCheck(f: () => Promise<boolean>) {
  check = f;
  return () => { if (check === f) check = null; };
}

/** Whether the open card can close now (it saves first, and says why if it can't). */
export function mayLeave(): Promise<boolean> {
  return check ? check() : Promise.resolve(true);
}
