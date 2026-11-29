// Where the card editor's window stands, so the map can put the card being edited in the room left of it.

/** The least room kept left of the window: a card's width and its margins. */
export const SLOT = 300;
/** Narrower than this, the window takes the screen's width and no card fits beside it. */
export const SLOT_MIN_VW = 1024;

/** The window's left edge: in the middle of the screen, or further right when that would leave no room for a card. */
export const editorLeft = (vw: number): number | null => (vw < SLOT_MIN_VW ? null : Math.max(SLOT, (vw - 896) / 2));

/** The window and the map beside it move together (.editor-window in globals.css has the same numbers). */
export const EDITOR_MS = 520;
export const EDITOR_EASE = "cubic-bezier(0.4, 0.05, 0.1, 1)";
