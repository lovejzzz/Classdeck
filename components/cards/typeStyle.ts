import type { CSSProperties } from "react";
import { segments, type CardType, type RunStyle, type TypeRun } from "@/lib/cardtype";
import { FAMILY } from "../fonts";

/**
 * Words on a card's face in the type the teacher set (lib/cardtype) over the card's own: `base` is how the card sets
 * them (its font size is the size 16 stands for). A colour of their own takes the place of a finish's gradient ink.
 */
export function typed(base: CSSProperties, t?: CardType): CSSProperties {
  if (!t) return base;
  const out: CSSProperties = { ...base };
  if (t.font && FAMILY[t.font]) { out.fontFamily = FAMILY[t.font]; out.fontVariationSettings = undefined; }
  if (t.size && typeof base.fontSize === "number") out.fontSize = (base.fontSize * t.size) / 16;
  if (t.color) { out.color = t.color; out.backgroundImage = undefined; out.WebkitBackgroundClip = undefined; out.backgroundClip = undefined; }
  if (t.bold !== undefined) out.fontWeight = t.bold ? 700 : 400;
  if (t.italic !== undefined) out.fontStyle = t.italic ? "italic" : "normal";
  // Set to a side, the words take the whole width, so they can sit at it.
  if (t.align) { out.textAlign = t.align; out.alignSelf = "stretch"; }
  return out;
}

/** Whether the words, as set, are bold or italic (the card's own type counts). */
export const isBold = (s: CSSProperties) => Number(s.fontWeight ?? 400) >= 600;
export const isItalic = (s: CSSProperties) => s.fontStyle === "italic";

/** How a run of letters is set, inside its words (its size is out of 16 of theirs). */
export function runStyle(r: RunStyle): CSSProperties {
  const out: CSSProperties = {};
  if (r.font && FAMILY[r.font]) { out.fontFamily = FAMILY[r.font]; out.fontVariationSettings = "normal"; }
  if (r.size) out.fontSize = `${r.size / 16}em`;
  if (r.color) { out.color = r.color; out.WebkitTextFillColor = r.color; }
  if (r.bold !== undefined) out.fontWeight = r.bold ? 700 : 400;
  if (r.italic !== undefined) out.fontStyle = r.italic ? "italic" : "normal";
  return out;
}

/** HTML for the words with their runs, for the editable words on the card (escaped). */
export function wordsHtml(text: string, runs: TypeRun[]): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const css = (r: RunStyle) => Object.entries(runStyle(r)).map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`).replace(/^webkit/, "-webkit")}:${String(v).replace(/"/g, "'")}`).join(";");
  return segments(text, runs).map((s) => (s.run ? `<span data-run style="${css(s.run)}">${esc(s.text)}</span>` : esc(s.text))).join("");
}
