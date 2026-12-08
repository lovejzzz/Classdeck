import type { CSSProperties } from "react";
import type { CardType } from "@/lib/cardtype";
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
