// How a table in a text is laid out, kept on a line of its own right above it in the Markdown:
// {table w=30,40,30 h=,60, c=,Price, r=,Green%20tea}: its columns' widths (out of 100), its rows' least heights (in
// hundredths of the text's size), and the names its columns and rows were given. A table without any has no such line.

// From a Google Sheet, also: m=0.0.1.4 (cells merged: row.column.rows.columns, the head being row 0) and
// f=1.0.d9ecd4 (a cell's colour). Nothing in the editor makes these; it keeps them.
export type Merge = { r: number; c: number; rs: number; cs: number };
export type TableShape = { w?: number[]; h?: (number | null)[]; c?: string[]; r?: string[]; m?: Merge[]; f?: { r: number; c: number; color: string }[] };
export const SHAPE_LINE = /^\{table((?: [whcrmf]=[^\s{}|]*)+)\}[ \t]*$/;
const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*~_.-]/g, (x) => `%${x.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);
const dec = (s: string) => { try { return decodeURIComponent(s).slice(0, 60); } catch { return ""; } };

export function readShape(line: string): TableShape | null {
  const m = line.match(SHAPE_LINE);
  if (!m) return null;
  const out: TableShape = {};
  for (const part of m[1].trim().split(" ")) {
    const k = part[0], v = part.slice(2).split(",");
    if (k === "w") { const w = v.map(Number); if (w.every((x) => Number.isFinite(x) && x > 0 && x <= 100)) out.w = w; }
    else if (k === "h") out.h = v.map((x) => (/^\d{1,4}$/.test(x) ? Math.min(6000, +x) : null));
    else if (k === "c") out.c = v.map(dec);
    else if (k === "r") out.r = v.map(dec);
    else if (k === "m") { const m = v.map((x) => x.split(".").map(Number)).filter((x) => x.length === 4 && x.every((n) => Number.isInteger(n) && n >= 0 && n < 1000) && x[2] >= 1 && x[3] >= 1).map(([r, c, rs, cs]) => ({ r, c, rs, cs })); if (m.length) out.m = m.slice(0, 200); }
    else if (k === "f") { const f = v.map((x) => x.split(".")).filter((x) => x.length === 3 && /^\d{1,3}$/.test(x[0]) && /^\d{1,3}$/.test(x[1]) && /^[0-9a-f]{6}$/i.test(x[2])).map(([r, c, color]) => ({ r: +r, c: +c, color: color.toLowerCase() })); if (f.length) out.f = f.slice(0, 2000); }
  }
  return out;
}
export function writeShape(s: TableShape): string {
  const p = [
    s.w?.some(Boolean) ? `w=${s.w.map((x) => Math.round(x * 10) / 10).join(",")}` : "",
    s.h?.some((x) => x) ? `h=${s.h.map((x) => x ?? "").join(",")}` : "",
    s.c?.some((x) => x) ? `c=${s.c.map((x) => enc(x ?? "")).join(",")}` : "",
    s.r?.some((x) => x) ? `r=${s.r.map((x) => enc(x ?? "")).join(",")}` : "",
    s.m?.length ? `m=${s.m.map((x) => `${x.r}.${x.c}.${x.rs}.${x.cs}`).join(",")}` : "",
    s.f?.length ? `f=${s.f.map((x) => `${x.r}.${x.c}.${x.color}`).join(",")}` : "",
  ].filter(Boolean);
  return p.length ? `{table ${p.join(" ")}}` : "";
}
/** Widths for this many columns, out of 100: a column without one gets a fair share. Nothing when none has one. */
export function evenWidths(w: (number | null | undefined)[]): number[] | null {
  if (!w.some(Boolean)) return null;
  const all = w.map((x) => x || 100 / w.length), sum = all.reduce((a, b) => a + b, 0);
  return all.map((x) => Math.round((x / sum) * 1000) / 10);
}
