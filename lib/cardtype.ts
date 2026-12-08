// The words on a card's face (its title, and the word above it) can be set in their own type: a font from the editor's
// list, a size out of 16 (16 is the card's own, so it grows and shrinks with the card), a colour, where they sit, bold
// and italic. Unset, each is the card's own (a live finish's type, or the usual).

import { FONTS } from "./fonts";

export type CardType = {
  font?: string;
  /** Out of 16: the card's own size is 16. */
  size?: number;
  /** A colour from CARD_INKS (#rrggbb). */
  color?: string;
  align?: "left" | "center" | "right";
  /** Set: bold (or not), in place of what the card's type says. */
  bold?: boolean;
  italic?: boolean;
};
export type CardTypes = { title?: CardType; kind?: CardType };

export const TYPE_MIN = 8, TYPE_MAX = 32;

/** The colours the words on a card can be in: light ones for dark cards, dark ones for light cards, and a few hues. */
export const CARD_INKS: { id: string; name: string }[] = [
  { id: "#ffffff", name: "White" }, { id: "#f3efe6", name: "Cream" }, { id: "#1d1b18", name: "Ink" },
  { id: "#f2c14e", name: "Gold" }, { id: "#f28fb0", name: "Pink" }, { id: "#8fc8ff", name: "Sky" },
  { id: "#9be3b1", name: "Mint" },
];

const FONT_IDS = new Set(FONTS.map((f) => f.id)), INKS = new Set(CARD_INKS.map((c) => c.id));

/** One part's type as asked for, kept to what the site has; nothing set: undefined. */
export function cleanType(v: unknown): CardType | undefined {
  if (!v || typeof v !== "object") return undefined;
  const x = v as Record<string, unknown>;
  const out: CardType = {};
  if (typeof x.font === "string" && FONT_IDS.has(x.font)) out.font = x.font;
  if (typeof x.size === "number" && Number.isFinite(x.size)) { const s = Math.round(Math.max(TYPE_MIN, Math.min(TYPE_MAX, x.size))); if (s !== 16) out.size = s; }
  const c = typeof x.color === "string" ? x.color.toLowerCase() : "";
  if (INKS.has(c)) out.color = c;
  if (x.align === "left" || x.align === "center" || x.align === "right") out.align = x.align;
  if (typeof x.bold === "boolean") out.bold = x.bold;
  if (typeof x.italic === "boolean") out.italic = x.italic;
  return Object.keys(out).length ? out : undefined;
}

export function cleanTypes(v: unknown): CardTypes | undefined {
  if (!v || typeof v !== "object") return undefined;
  const x = v as Record<string, unknown>;
  const title = cleanType(x.title), kind = cleanType(x.kind);
  return title || kind ? { ...(title ? { title } : {}), ...(kind ? { kind } : {}) } : undefined;
}
