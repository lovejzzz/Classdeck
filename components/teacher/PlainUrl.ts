import { getMarkRange } from "@tiptap/core";
import type { EditorView } from "@tiptap/pm/view";

// A web address typed into a text becomes a link by itself (as it's shown, too). Backspace right after that undoes it:
// the address stays, as plain words. An unseen word joiner after its "https:" keeps it that way, here and when it's
// read (lib/markdown links only https:// written whole), and it looks the same.

export const KEPT_PLAIN = "⁠";

/** Backspace right after a space that just made an address a link: the link goes, the address and the space stay. */
export function unlinkJustTyped(view: EditorView): boolean {
  const { state } = view, { $from, empty } = state.selection, link = state.schema.marks.link;
  if (!empty || !link || $from.parentOffset < 2) return false;
  const pos = $from.pos;
  if (!/\s/.test(state.doc.textBetween(pos - 1, pos))) return false;
  const range = getMarkRange(state.doc.resolve(pos - 1), link);
  if (!range || range.to !== pos - 1) return false;
  const text = state.doc.textBetween(range.from, range.to);
  // (Only one that is its own address: a link given its own words is left alone.)
  const href = String(state.doc.resolve(range.from + 1).marks().find((m) => m.type === link)?.attrs.href ?? "");
  const m = text.match(/^https?:/);
  if (!m || href.replace(/\/$/, "") !== text.replace(/\/$/, "")) return false;
  const tr = state.tr.removeMark(range.from, range.to, link);
  tr.insertText(KEPT_PLAIN, range.from + m[0].length);
  view.dispatch(tr);
  return true;
}
