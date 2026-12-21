// A duplicated card keeps its name (no "(copy)"): it carries a mark instead, a fingerprint of what it said when it was
// copied. While it still says that, the map and The Zone show a green Copy tag on it; any change to it (its name,
// words, questions, pictures, settings) and the tag goes, for good (the server drops the mark). Who gets it and when
// (Access), its place, and its lines aren't changes to the card for this.
import type { Module } from "./types";

/** What a card says, for the mark: not its id, lines, cards in it, who gets it or when, nor the mark itself. */
function faceOf(m: Module): string {
  return JSON.stringify({
    ...m, id: undefined, members: undefined, audience: undefined, due: undefined, copied: undefined,
    questions: m.questions?.map((q) => ({ ...q, next: undefined })), bands: m.bands?.map((b) => ({ ...b, next: undefined })),
    attachments: m.attachments?.map((a) => ({ ...a, id: undefined })),
  });
}

/** A short fingerprint (FNV-1a, 32 bits). */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

/** The card, marked as a copy of itself as it is now. */
export const markCopy = (m: Module): Module => ({ ...m, copied: hash(faceOf(m)) });

/** A copy that hasn't been changed since it was made: it shows the Copy tag. */
export const freshCopy = (m: Module): boolean => !!m.copied && m.copied === hash(faceOf(m));

/** The mark gone from a copy that's been changed (kept on one that hasn't). */
export const settleCopy = (m: Module): Module => (m.copied && !freshCopy(m) ? { ...m, copied: undefined } : m);
