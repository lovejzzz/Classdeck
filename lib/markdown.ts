// Card text is Markdown: headings, bold and italic, lists, quotes (shown as a callout), dividers, links and tables.
// A card written as plain text before is plain Markdown already. This reads it into blocks for display, and turns
// it back into plain words for previews and search. Raw HTML is never rendered: it stays as text.

import { readShape, SHAPE_LINE, type TableShape } from "./tableshape";
import { evaluate, isFormula } from "./formula";
import { ALIGN_LINE, readStyle, STYLE_TAG, unstyled, type Align, type Style } from "./fonts";

export type Inline = { style?: Style; t: string; b?: boolean; i?: boolean; s?: boolean; code?: boolean; href?: string; mention?: string; /** A footnote mark: [^1]. */ note?: string };
export type Block =
  | { k: "p"; lines: string[]; align?: Align }
  | { k: "h"; level: 1 | 2 | 3; text: string; align?: Align }
  | { k: "ul" | "ol"; items: { t: string; d: number }[]; start?: number }
  | { k: "quote"; lines: string[] }
  | { k: "hr" }
  /** Footnotes ([^1]: …), shown together at the end (from a Google Doc). */
  | { k: "notes"; items: { id: string; text: string }[] }
  | { k: "code"; lang: string; text: string }
  | { k: "table"; head: string[]; rows: string[][]; align: ("left" | "center" | "right" | null)[]; shape?: TableShape }
  | { k: "chart"; kind: "bar" | "line" | "pie"; table: Extract<Block, { k: "table" }> };

/** A footnote's words, on a line of their own: [^1]: … (the editor may write it \[^1\]:). */
const FOOTNOTE_DEF = /^\\?\[\^([\w-]{1,10})\\?\]:\s?(.*)$/;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const cells = (line: string) => {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  // Split on | not escaped as \|.
  return s.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
};

/** A font or size that goes on over a line break is written on each of its lines. */
function carry(lines: string[]): string[] {
  let open = "";
  return lines.map((l) => {
    if (!open && !l.includes("{:")) return l;
    if (!l.trim()) { open = ""; return l; }
    const was = open, at = l.match(/^\s*(?:>\s?)*/)![0].length;
    for (const m of l.matchAll(STYLE_TAG)) open = m[1] ? m[0] : "";
    return `${l.slice(0, at)}${was}${l.slice(at)}${open ? "{:}" : ""}`;
  });
}

/** The text's blocks, in order. */
export function blocks(src: string): Block[] {
  // A table written inside a list item (indented) is shown as a table of its own, after the list.
  const lines = carry((src ?? "").replace(/\r\n?/g, "\n").split("\n")).map((l) => (/^\s+\|/.test(l) ? l.trimStart() : l));
  const out: Block[] = [];
  let i = 0;
  /** The next line's a table. */
  const tableAt = (k: number) => k + 1 < lines.length && lines[k].includes("|") && TABLE_RULE.test(lines[k + 1]);
  let shape: TableShape | undefined;
  let align: Align | undefined;
  const notes: { id: string; text: string }[] = [];
  while (i < lines.length) {
    const line = lines[i];
    // How the table under it is laid out (lib/tableshape).
    if (SHAPE_LINE.test(line) && tableAt(i + 1)) { shape = readShape(line) ?? undefined; i++; continue; }
    // How the paragraph (or heading) under it is aligned: {center}, {right}, {justify}.
    const al = line.match(ALIGN_LINE);
    if (al && i + 1 < lines.length && lines[i + 1].trim()) {
      i++;
      // (Only a paragraph or a heading takes it; under anything else the line is just left out.)
      const [first] = blocks(lines[i]);
      if (first?.k === "h") { out.push({ ...first, align: al[1] as Align }); i++; }
      else if (first?.k === "p") align = al[1] as Align;
      continue;
    }
    if (!line.trim()) { i++; continue; }
    // A code block: ```python … ```, kept exactly as written (indentation and all).
    const fence = line.match(/^\s*```\s*([\w+#.-]*)\s*$/);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i++]);
      i++;
      out.push({ k: "code", lang: fence[1].toLowerCase(), text: code.join("\n") });
      continue;
    }
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    if (h) { out.push({ k: "h", level: h[1].length as 1 | 2 | 3, text: h[2].trim() }); i++; continue; }
    // A footnote's words ([^1]: …): kept for the end.
    const fn = line.match(FOOTNOTE_DEF);
    if (fn) { notes.push({ id: fn[1], text: fn[2] }); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push({ k: "hr" }); i++; continue; }
    // A table: a row of cells, then the --- row under the header.
    if (line.includes("|") && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1])) {
      const head = cells(line);
      const align = cells(lines[i + 1]).map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null));
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) { rows.push(cells(lines[i])); i++; }
      const body = rows.map((r) => head.map((_, c) => r[c] ?? ""));
      // A pasted table with no header (Google Sheets, Excel) has an empty one: its first row takes its place.
      const bare = head.every((c) => !c) && body.length > 0;
      const sh = shape && { ...shape, w: shape.w?.length === head.length ? shape.w : undefined, ...(bare ? { h: shape.h?.slice(1), r: shape.r?.slice(1) } : {}) };
      shape = undefined;
      out.push({ k: "table", head: bare ? body[0] : head, rows: bare ? body.slice(1) : body, align, ...(sh ? { shape: sh } : {}) });
      continue;
    }
    if (/^\s*>/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, "")); i++; }
      out.push({ k: "quote", lines: q });
      continue;
    }
    const ul = /^(\s*)[-*+](?:\s+(.*))?$/, ol = /^(\s*)(\d+)[.)](?:\s+(.*))?$/;
    const top = (l: string) => (ul.test(l) || ol.test(l)) && !/^\s{2,}/.test(l);
    if (top(line) && /^\s*([-*+]|\d+[.)])\s/.test(`${line} `)) {
      const ordered = !ul.test(line);
      const items: { t: string; d: number }[] = [];
      const start = ordered ? Number(line.match(ol)![2]) : undefined;
      while (i < lines.length) {
        const l = lines[i];
        const m = l.match(ul) ?? l.match(ol);
        // An item of this list (or of a list inside it, indented): its depth follows its indent.
        if (m && (m[1].length >= 2 || (ordered ? ol.test(l) : ul.test(l)))) {
          const text = ((ul.test(l) ? m[2] : m[3]) ?? "").trim();
          if (text) items.push({ t: text, d: Math.min(3, Math.floor(m[1].length / 2)) });
          i++;
          continue;
        }
        // A line indented under an item belongs to it.
        if (/^\s{2,}\S/.test(l) && items.length) { items[items.length - 1].t += `\n${l.trim()}`; i++; continue; }
        break;
      }
      out.push({ k: ordered ? "ol" : "ul", items, start });
      continue;
    }
    const p: string[] = [];
    while (i < lines.length && lines[i].trim() && !ALIGN_LINE.test(lines[i]) && !(SHAPE_LINE.test(lines[i]) && tableAt(i + 1)) && !/^(#{1,3})\s/.test(lines[i]) && !/^\s*>/.test(lines[i]) && !/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) && !(lines[i].includes("|") && i + 1 < lines.length && TABLE_RULE.test(lines[i + 1]))) {
      p.push(lines[i]);
      i++;
    }
    // "[chart: bar]" (or line, or pie) on its own line right after a table: a chart of that table.
    // (The editor may write it with its brackets escaped: \[chart: bar\].)
    const chart = p.length === 1 ? p[0].trim().replace(/\\/g, "").match(CHART) : null;
    const prev = out[out.length - 1];
    if (chart && prev?.k === "table") { out.push({ k: "chart", kind: (chart[1]?.toLowerCase() ?? "bar") as "bar" | "line" | "pie", table: prev }); continue; }
    out.push(align ? { k: "p", lines: p, align } : { k: "p", lines: p });
    align = undefined;
  }
  if (notes.length) out.push({ k: "notes", items: notes });
  return out;
}

const CHART = /^\[chart(?::\s*(bar|line|pie))?\]$/i;

// —— Tables that add up: a cell that is just =SUM (or =AVERAGE, =COUNT, =MIN, =MAX) works out the numbers above it ——
export const FORMULA = /^=(SUM|AVERAGE|AVG|COUNT|MIN|MAX)$/i;
/** A cell's number, if it starts with one ("4.2", "4.2 s", "1,200", "-3"). */
export const numberIn = (cell: string): number | null => {
  const m = cell.replace(/\*\*|__/g, "").trim().match(/^-?\d[\d,]*(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};
const round = (n: number) => (Math.abs(n) >= 100 ? Math.round(n * 10) / 10 : Math.round(n * 100) / 100);

/**
 * The table with its formula cells worked out, and which cells those were. Two sorts: a bare =SUM (=AVERAGE…) adds up
 * the column above it (`total`: its row is a row of totals); a sheet's own formula (=C3-B3, =AVERAGE(B3:B5)…) reads the
 * table as a sheet, its first row being row 1 (lib/formula.ts).
 */
export function computed(t: Extract<Block, { k: "table" }>): { head: string[]; rows: string[][]; formula: boolean[][]; total: boolean[][] } {
  const total = t.rows.map((r) => r.map((c) => FORMULA.test(c.trim())));
  // (The editor may have escaped a formula's * or _ as Markdown: =C3\\*2 is =C3*2.)
  const bare = (c: string) => (isFormula(c) ? c.replace(/\\([*_\\[\]()#+\-.!|>~`])/g, "$1") : c);
  const sheet = [t.head, ...t.rows].some((r) => r.some(isFormula));
  const ev = sheet ? evaluate([t.head, ...t.rows].map((r) => r.map(bare))) : null;
  const formula = t.rows.map((r, ri) => r.map((c, ci) => total[ri][ci] || isFormula(c)));
  const rows = t.rows.map((r, ri) => r.map((c, ci) => {
    const f = c.trim().match(FORMULA);
    if (!f) return ev ? ev[ri + 1][ci] : c;
    const nums = t.rows.slice(0, ri).filter((_, i) => !total[i][ci]).map((x, i) => numberIn((ev ? ev[i + 1][ci] : x[ci]) ?? "")).filter((n): n is number => n !== null);
    const op = f[1].toUpperCase();
    if (op === "COUNT") return String(nums.length);
    if (!nums.length) return "–";
    const v = op === "SUM" ? nums.reduce((a, b) => a + b, 0) : op === "MIN" ? Math.min(...nums) : op === "MAX" ? Math.max(...nums) : nums.reduce((a, b) => a + b, 0) / nums.length;
    return String(round(v));
  }));
  return { head: ev ? ev[0] : t.head, rows, formula, total };
}

/** What a chart of a table shows: the first column names the points; each column of numbers is a series. Rows of totals are left out. */
export function chartData(t: Extract<Block, { k: "table" }>): { labels: string[]; series: { name: string; values: (number | null)[] }[] } {
  const { rows: all, total } = computed(t);
  const rows = all.filter((r, i) => !total[i].some(Boolean) && r.some((c) => c.trim()));
  const labels = rows.map((r) => r[0]?.replace(/\*\*|__/g, "").trim() ?? "");
  const series = t.head.slice(1).map((name, i) => ({ name: name.replace(/\*\*|__/g, "").trim(), values: rows.map((r) => numberIn(r[i + 1] ?? "")) }))
    .filter((x) => x.values.some((v) => v !== null));
  return { labels, series };
}

const SAFE_URL = /^(https?:\/\/|mailto:)/i;

// Math ($…$ and $$…$$, as MathText reads it) is kept whole: its _ and * aren't italics.
const MATH = /\$\$[\s\S]+?\$\$|(?<![\\$])\$(?=[^\s$])(?:\\\$|[^$\n])*?[^\s\\$]\$(?!\d)/g;

/** One line's runs of text: bold, italic, struck, code and links. $math$ is left as it is, for MathText. */
const ENTITY: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', "#39": "'", nbsp: "\u00a0" };

export function inline(src: string): Inline[] {
  // Fonts and sizes first: their marks become single characters, so bold, links and math read as if they weren't there.
  if (!src.includes("{:")) return plainInline(src);
  const styles: (Style | null)[] = [];
  let on = false;
  const marked = src.replace(STYLE_TAG, (tag, inside?: string) => {
    const style = inside ? readStyle(inside) : null;
    // (Not a font or size, or an end with no start: just what it says.)
    if (inside ? !style : !on) return tag;
    on = !!style;
    styles.push(style);
    return String.fromCodePoint(0x100000 + styles.length - 1);
  });
  let style: Style | undefined;
  return plainInline(marked).flatMap((x) => x.t.split(/([\u{100000}-\u{10fffd}])/u).flatMap((t): Inline[] => {
    const n = (t.codePointAt(0) ?? 0) - 0x100000;
    if (n >= 0 && n < styles.length) { style = styles[n] ?? undefined; return []; }
    if (!t) return [];
    const at = x.href ? { ...x, href: x.href.replace(/[\u{100000}-\u{10fffd}]/gu, "") } : x;
    return [style ? { ...at, t, style } : { ...at, t }];
  }));
}

function plainInline(src: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of src.matchAll(MATH)) {
    if (m.index! > at) out.push(...runs(src.slice(at, m.index)));
    out.push({ t: m[0] });
    at = m.index! + m[0].length;
  }
  if (at < src.length) out.push(...runs(src.slice(at)));
  return out;
}

function runs(src: string): Inline[] {
  const out: Inline[] = [];
  const re = /(`[^`]+`)|\\?\[\^([\w-]{1,10})\\?\](?!:)|@\[([^\]\n]{1,60})\]\(@([\w-]{1,40})\)|\[([^\]]+)\]\(([^)\s]+)\)|(\*\*|__)(?=\S)([\s\S]+?)(?<=\S)\7|(~~)(?=\S)([\s\S]+?)(?<=\S)~~|(\*|_)(?=\S)([\s\S]+?)(?<=\S)\11(?![*_\w])/g;
  let at = 0;
  for (const m of src.matchAll(re)) {
    if (m.index! > at) out.push({ t: src.slice(at, m.index) });
    if (m[1]) out.push({ t: m[1].slice(1, -1), code: true });
    // [^1]: a footnote's mark.
    else if (m[2] !== undefined) out.push({ t: m[2], note: m[2] });
    // @[Name](@id): a classmate (or the teacher) mentioned by name.
    else if (m[3] !== undefined) out.push({ t: `@${m[3]}`, mention: m[4] });
    else if (m[5] !== undefined) out.push(...(SAFE_URL.test(m[6]) ? runs(m[5]).map((x) => ({ ...x, href: m[6] })) : [{ t: m[0] }]));
    else if (m[7]) out.push(...runs(m[8]).map((x) => ({ ...x, b: true })));
    else if (m[9]) out.push(...runs(m[10]).map((x) => ({ ...x, s: true })));
    else if (m[11]) out.push(...runs(m[12]).map((x) => ({ ...x, i: true })));
    at = m.index! + m[0].length;
  }
  if (at < src.length) out.push({ t: src.slice(at) });
  // Backslash escapes (\_ \* \# …) show as the character itself; \$ is left for MathText.
  for (const x of out) if (!x.code && !x.mention && !x.note) x.t = x.t.replace(/\\([\\`*_{}\[\]()#+\-.!|>~<])/g, "$1");
  // The card editor writes < > & as &lt; &gt; &amp;: they show as the characters, not as those words.
  for (const x of out) if (!x.code && !x.mention) x.t = x.t.replace(/&(lt|gt|amp|quot|#39|nbsp);/g, (_, e: string) => ENTITY[e]);
  // Bare web addresses become links too.
  return out.flatMap((x) => {
    if (x.href || x.code || x.mention || x.note) return [x];
    const parts: Inline[] = [];
    let k = 0;
    for (const u of x.t.matchAll(/https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/g)) {
      if (u.index! > k) parts.push({ ...x, t: x.t.slice(k, u.index) });
      parts.push({ ...x, t: u[0], href: u[0] });
      k = u.index! + u[0].length;
    }
    if (k < x.t.length) parts.push({ ...x, t: x.t.slice(k) });
    return parts;
  });
}

/** Whether the text uses any Markdown beyond plain lines (so it's shown formatted, not as plain text). */
export function isRich(src?: string): boolean {
  if (!src) return false;
  // Escapes the editor writes (snake\_case) count too, so they never show their backslash.
  return unstyled(src) !== src || blocks(src).some((b) => b.k !== "p") || /\*\*|__|~~|`|\[[^\]]+\]\(|\\[\\`*_{}[\]()#+\-.!|>~<]/.test(src)
    // (Italics alone, *so* or _so_, too.)
    || /(^|[^\w\\*])\*(?=\S)[^*\n]*?\S\*(?![\w*])|(^|[^\w\\_])_(?=\S)[^_\n]*?\S_(?!\w)/.test(src);
}

/** The words only: for previews and search. */
/** Whether a text has a table in it (or a chart of one). */
export const hasTable = (src: string) => blocks(src).some((b) => b.k === "table");

/** A text as plain words. `tables: false` leaves tables and charts out (a short preview, where a table reads as noise). */
export function plainText(src: string, { tables = true }: { tables?: boolean } = {}): string {
  const flat = (s: string) => inline(s).map((x) => x.t).join("");
  return blocks(src).map((b) => {
    switch (b.k) {
      case "p": return b.lines.map(flat).join("\n");
      case "h": return flat(b.text);
      case "ul": case "ol": { let n = (b.start ?? 1) - 1; return b.items.map((x) => `${"  ".repeat(x.d)}${b.k === "ol" && !x.d ? `${++n}.` : "•"} ${flat(x.t)}`).join("\n"); }
      case "quote": return b.lines.map(flat).join("\n");
      case "hr": return "";
      case "notes": return b.items.map((n) => `[${n.id}] ${n.text}`).join("\n");
      // (A web page made with code is something to use, not words: a preview leaves it out.)
      case "code": return /^\s*</.test(b.text) ? "" : b.text;
      case "table": if (!tables) return ""; return [b.head, ...computed(b).rows].map((r) => r.map(flat).join(" · ")).join("\n");
      case "chart": return "";
    }
  }).filter(Boolean).join("\n\n");
}

/** Who a text mentions (@[Name](@id)): their ids. */
export function mentionsIn(src: string): string[] {
  return [...new Set([...src.matchAll(/@\[[^\]\n]{1,60}\]\(@([\w-]{1,40})\)/g)].map((m) => m[1]))];
}
