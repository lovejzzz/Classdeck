// The words on a card's face (its title, and the word above it) can be set in their own type: a font from the editor's
// list, a size out of 16 (16 is the card's own, so it grows and shrinks with the card), a colour, where they sit, bold
// and italic. Unset, each is the card's own (a live finish's type, or the usual). A part of the words (some letters
// picked out) can have a type of its own too: a run, from one letter to another, over the words' type.

import { FONTS } from "./fonts";

/** How some letters are set, over the words' type: its size is out of 16 of the words' size. */
export type RunStyle = { font?: string; size?: number; color?: string; bold?: boolean; italic?: boolean };
export type TypeRun = RunStyle & { from: number; to: number };

export type CardType = RunStyle & {
  align?: "left" | "center" | "right";
  /** Letters set in a type of their own (not overlapping, in order), and the words they were set on: when the words
   *  have changed since (typed anywhere: on the card, its title field, the map), they move with the letters around them. */
  runs?: TypeRun[];
  of?: string;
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
const RUN_KEYS = ["font", "size", "color", "bold", "italic"] as const;

function cleanStyle(x: Record<string, unknown>): RunStyle {
  const out: RunStyle = {};
  if (typeof x.font === "string" && FONT_IDS.has(x.font)) out.font = x.font;
  if (typeof x.size === "number" && Number.isFinite(x.size)) { const s = Math.round(Math.max(TYPE_MIN, Math.min(TYPE_MAX, x.size))); if (s !== 16) out.size = s; }
  const c = typeof x.color === "string" ? x.color.toLowerCase() : "";
  if (INKS.has(c)) out.color = c;
  if (typeof x.bold === "boolean") out.bold = x.bold;
  if (typeof x.italic === "boolean") out.italic = x.italic;
  return out;
}

/** One part's type as asked for, kept to what the site has; nothing set: undefined. */
export function cleanType(v: unknown): CardType | undefined {
  if (!v || typeof v !== "object") return undefined;
  const x = v as Record<string, unknown>;
  const out: CardType = cleanStyle(x);
  if (x.align === "left" || x.align === "center" || x.align === "right") out.align = x.align;
  if (Array.isArray(x.runs) && typeof x.of === "string") {
    const of = x.of.slice(0, 400);
    let last = 0;
    const runs: TypeRun[] = [];
    for (const r of x.runs.slice(0, 80)) {
      if (!r || typeof r !== "object") continue;
      const o = r as Record<string, unknown>;
      const from = Math.round(Number(o.from)), to = Math.round(Number(o.to));
      if (!Number.isFinite(from) || !Number.isFinite(to) || from < last || to <= from || to > of.length) continue;
      const st = cleanStyle(o);
      if (!Object.keys(st).length) continue;
      runs.push({ from, to, ...st });
      last = to;
    }
    if (runs.length) { out.runs = runs; out.of = of; }
  }
  return Object.keys(out).length ? out : undefined;
}

export function cleanTypes(v: unknown): CardTypes | undefined {
  if (!v || typeof v !== "object") return undefined;
  const x = v as Record<string, unknown>;
  const title = cleanType(x.title), kind = cleanType(x.kind);
  return title || kind ? { ...(title ? { title } : {}), ...(kind ? { kind } : {}) } : undefined;
}

/**
 * The runs on the words as they are now. Changed since the runs were set, the letters before and after the change keep
 * theirs; letters typed in the middle of a run take its type, and letters taken out take theirs with them.
 */
export function runsFor(text: string, t?: CardType): TypeRun[] {
  if (!t?.runs?.length || t.of === undefined) return [];
  if (t.of === text) return t.runs;
  const a = t.of, b = text;
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const oldEnd = a.length - suf, delta = b.length - a.length;
  // A place in the old words, in the new: before the change, the same; after it, moved by what changed.
  const at = (i: number, end: boolean) => (i < pre || (i === pre && !end) ? i : i >= oldEnd ? i + delta : end ? Math.max(pre, oldEnd + delta) : pre);
  const out: TypeRun[] = [];
  for (const r of t.runs) {
    const from = at(r.from, false), to = at(r.to, true);
    if (to > from) out.push({ ...r, from, to });
  }
  return out;
}

const styleOf = (r: RunStyle): RunStyle => Object.fromEntries(RUN_KEYS.filter((k) => r[k] !== undefined).map((k) => [k, r[k]])) as RunStyle;
const sameStyle = (a: RunStyle, b: RunStyle) => RUN_KEYS.every((k) => a[k] === b[k]);

/** The words' type with some of their letters (from…to) restyled: `patch` set over what they have (undefined: unset). */
export function restyle(text: string, t: CardType | undefined, from: number, to: number, patch: RunStyle): CardType {
  const runs = runsFor(text, t);
  // Every place where a run starts or ends, and the picked letters' ends: each piece between is one style.
  const cuts = [...new Set([0, text.length, from, to, ...runs.flatMap((r) => [r.from, r.to])])].filter((x) => x >= 0 && x <= text.length).sort((x, y) => x - y);
  const pieces: TypeRun[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1];
    const had = runs.find((r) => r.from <= a && r.to >= b);
    let st: RunStyle = had ? styleOf(had) : {};
    if (a >= from && b <= to) {
      st = { ...st };
      for (const k of RUN_KEYS) if (k in patch) { const v = patch[k]; if (v === undefined || (k === "size" && v === 16)) delete st[k]; else (st as Record<string, unknown>)[k] = v; }
    }
    if (!Object.keys(st).length) continue;
    const prev = pieces[pieces.length - 1];
    if (prev && prev.to === a && sameStyle(prev, st)) prev.to = b;
    else pieces.push({ from: a, to: b, ...st });
  }
  const { runs: _r, of: _o, ...rest } = t ?? {};
  void _r; void _o;
  return pieces.length ? { ...rest, runs: pieces, of: text } : rest;
}

/** The words cut into pieces, each with its run (if it has one). */
export function segments(text: string, runs: TypeRun[]): { text: string; run?: TypeRun }[] {
  if (!runs.length) return [{ text }];
  const out: { text: string; run?: TypeRun }[] = [];
  let i = 0;
  for (const r of runs) {
    if (r.from > i) out.push({ text: text.slice(i, r.from) });
    out.push({ text: text.slice(r.from, r.to), run: r });
    i = r.to;
  }
  if (i < text.length) out.push({ text: text.slice(i) });
  return out.filter((s) => s.text);
}
