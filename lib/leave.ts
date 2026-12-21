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

/**
 * Writing in the open card that's sent by a button (a discussion post, a form's answers): not saved as it's typed, so
 * closing the card asks first. Each box adds what it would lose ("" or null when there's nothing); returns the way off.
 */
const unsent = new Set<() => string | null>();
// (Reloading or closing the tab with such writing on the page: the browser asks first, too.)
let watching = false;
const beforeUnload = (e: BeforeUnloadEvent) => { if ([...unsent].some((f) => f())) { e.preventDefault(); e.returnValue = ""; } };
export function holdUnsent(f: () => string | null) {
  unsent.add(f);
  if (!watching && typeof window !== "undefined") { window.addEventListener("beforeunload", beforeUnload); watching = true; }
  return () => { unsent.delete(f); };
}

/** Whether the open card can close now (it saves first, and says why if it can't; writing not sent yet asks first). */
export async function mayLeave(): Promise<boolean> {
  if (check && !(await check())) return false;
  const what = [...unsent].map((f) => f()).find(Boolean);
  if (!what) return true;
  const { ask } = await import("@/components/Confirm");
  return ask({ title: "Close without sending?", body: what, confirm: "Close", cancel: "Keep writing", danger: true });
}
