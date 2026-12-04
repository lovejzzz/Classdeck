// The fonts a text can be in, and how a text's font, size and colour are kept in its Markdown: {:georgia 18 red} … {:}. A size is
// out of 16 (the text's own size), so it grows and shrinks with the card it's on.

export const FONTS: { id: string; name: string }[] = [
  { id: "arial", name: "Arial" }, { id: "calibri", name: "Calibri" }, { id: "cambria", name: "Cambria" }, { id: "caveat", name: "Caveat" },
  { id: "comic", name: "Comic Sans" }, { id: "courier", name: "Courier New" }, { id: "garamond", name: "Garamond" }, { id: "georgia", name: "Georgia" },
  { id: "impact", name: "Impact" }, { id: "inter", name: "Inter" }, { id: "lato", name: "Lato" }, { id: "merriweather", name: "Merriweather" },
  { id: "montserrat", name: "Montserrat" }, { id: "opensans", name: "Open Sans" }, { id: "playfair", name: "Playfair Display" }, { id: "poppins", name: "Poppins" },
  { id: "roboto", name: "Roboto" }, { id: "times", name: "Times New Roman" }, { id: "trebuchet", name: "Trebuchet" }, { id: "verdana", name: "Verdana" },
];
export const BASE_SIZE = 16, MIN_SIZE = 8, MAX_SIZE = 72;
/** The colours words can be in (each a theme variable, --tc-…, so the dark theme has its own shade). */
export const COLORS: { id: string; name: string }[] = [
  { id: "red", name: "Red" }, { id: "orange", name: "Orange" }, { id: "green", name: "Green" }, { id: "teal", name: "Teal" },
  { id: "blue", name: "Blue" }, { id: "purple", name: "Purple" }, { id: "pink", name: "Pink" }, { id: "grey", name: "Grey" },
];
export type Style = { font?: string; size?: number; color?: string };
const KNOWN = new Set(FONTS.map((f) => f.id)), HUES = new Set(COLORS.map((c) => c.id));
export const colorCss = (id: string) => `var(--tc-${id})`;

/** {:georgia 18}, {:georgia}, {:18}, {:red}, {:georgia 18 red}: what it says; null when it isn't one. */
export function readStyle(inside: string): Style | null {
  const out: Style = {};
  for (const w of inside.trim().split(/\s+/)) {
    if (/^\d{1,2}$/.test(w) && +w >= MIN_SIZE && +w <= MAX_SIZE && out.size === undefined) out.size = +w;
    else if (KNOWN.has(w) && !out.font) out.font = w;
    else if (HUES.has(w) && !out.color) out.color = w;
    else return null;
  }
  return out;
}
export const writeStyle = (s: Style) => `{:${[s.font, s.size, s.color].filter(Boolean).join(" ")}}`;
const WORD = `(?:${[...FONTS, ...COLORS].map((f) => f.id).join("|")}|\\d{1,2})`;
/** The start of words in a font, size or colour, and their end. */
export const STYLE_OPEN = new RegExp(`\\{:(${WORD}(?: ${WORD}){0,2})\\}`);
export const STYLE_TAG = new RegExp(`\\{:(${WORD}(?: ${WORD}){0,2})?\\}`, "g");
/** How a paragraph is aligned, on a line of its own above it: {center}, {right} or {justify} (left needs none). */
export type Align = "center" | "right" | "justify";
export const ALIGN_LINE = /^\{(center|right|justify)\}[ \t]*$/;
/** A text without its fonts, its sizes, its alignments and how its tables are laid out. */
export function unstyled(src: string): string {
  let on = false;
  return src.replace(/^\{table(?: [whcr]=[^\s{}|]*)+\}[ \t]*\n(?=.*\|)/gm, "").replace(/^\{(?:center|right|justify)\}[ \t]*\n(?=[ \t]*\S)/gm, "").replace(STYLE_TAG, (tag, inside?: string) => { if (inside ? !readStyle(inside) : !on) return tag; on = !!inside; return ""; });
}
