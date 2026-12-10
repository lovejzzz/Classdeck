// A Google file turned into Questhand's own card parts (server side): a Doc into text, a Form into questions, a Sheet
// into tables, Slides into a card for each slide. Read the way anyone with the link reads them: the Doc as HTML, the
// Sheet as .xlsx, the Form from its page, the Slides from their page and .pptx. What doesn't come across is said in words.
import { unzip } from "./docimport";
import { colIndex, colName, isFormula, knownFormula, shiftFormula } from "./formula";
import { writeShape, type Merge } from "./tableshape";
import type { Question } from "./types";

/** A picture to keep: bytes from the file, or an address to fetch them from. */
export type Img = { data: Buffer; type: string } | { fetch: string };
export type GCard = { title: string; body: string; images: Img[]; videos: string[]; notes?: string; questions?: Question[] };
export type Converted = {
  title: string;
  /** Words for the card itself (and its pictures, added to its files in order). */
  body: string;
  images: Img[];
  /** A Form's questions. */
  questions?: Question[];
  /** A Sheet's tables as a page each student fills in (when each fills in their own copy). */
  start?: string;
  /** More cards after this one (Slides: one each; a Form's other sections), made into a bundle with it. */
  cards?: GCard[];
  /** What didn't come across, in a few words each. */
  lost: string[];
  /** For the card itself: its speaker notes (only teachers see them) and videos (Slides). */
  notes?: string;
  videos?: string[];
};

// —— HTML, read as Google writes it ——

type El = { tag: string; attrs: Record<string, string>; kids: (El | string)[] };
const VOID = new Set(["br", "img", "hr", "meta", "link", "col", "input"]);
const ENT: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", rarr: "→", larr: "←", harr: "↔", rArr: "⇒", ndash: "–", mdash: "—", hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", middot: "·", deg: "°", times: "×", divide: "÷", plusmn: "±", le: "≤", ge: "≥", ne: "≠", copy: "©", reg: "®", trade: "™", euro: "€", pound: "£", frac12: "½", frac14: "¼", frac34: "¾", sup2: "²", sup3: "³" };
export const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (all, e: string) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? all));

export function parseHtml(html: string): El {
  const root: El = { tag: "#root", attrs: {}, kids: [] }, stack = [root];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/g;
  for (const m of html.matchAll(re)) {
    if (m[0].startsWith("<!--")) continue;
    if (m[5] !== undefined) { stack.at(-1)!.kids.push(decode(m[5])); continue; }
    const tag = m[2].toLowerCase();
    if (m[1]) { const i = stack.map((x) => x.tag).lastIndexOf(tag); if (i > 0) stack.length = i; continue; }
    const attrs: Record<string, string> = {};
    for (const a of (m[3] ?? "").matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? "");
    const el: El = { tag, attrs, kids: [] };
    stack.at(-1)!.kids.push(el);
    if (!VOID.has(tag) && !m[4] && tag !== "style" && tag !== "script") stack.push(el);
    if (tag === "style" || tag === "script") {
      // Its text, up to its end tag.
      const end = html.indexOf(`</${tag}`, m.index! + m[0].length);
      el.kids.push(html.slice(m.index! + m[0].length, end < 0 ? undefined : end));
      re.lastIndex = end < 0 ? html.length : end;
    }
  }
  return root;
}
const textOf = (e: El | string): string => (typeof e === "string" ? e : e.tag === "br" ? "\n" : e.kids.map(textOf).join(""));
const find = (e: El, pred: (x: El) => boolean): El[] => e.kids.flatMap((k) => (typeof k === "string" ? [] : [...(pred(k) ? [k] : []), ...find(k, pred)]));

/** Google's stylesheet: what each class does that we keep (bold, italic, struck, centred, a list's depth, a cell's colour). */
function classes(css: string) {
  const out = new Map<string, Record<string, string>>();
  for (const m of css.matchAll(/((?:\.[\w-]+\s*,?\s*)+)\{([^}]*)\}/g)) {
    const props = Object.fromEntries(m[2].split(";").map((x) => x.split(":").map((y) => y.trim())).filter((x) => x.length >= 2 && x[0]).map(([k, ...v]) => [k.toLowerCase(), v.join(":")]));
    for (const c of m[1].split(",").map((x) => x.trim().replace(/^\./, "")).filter(Boolean)) out.set(c, { ...out.get(c), ...props });
  }
  return out;
}

// Characters that would read as Markdown, written so they don't.
const esc = (s: string) => s.replace(/([\\`*_[\]#|<>~])/g, "\\$1").replace(/^(\s*)(\d+)\.(\s)/, "$1$2\\.$3").replace(/^(\s*)([-+])(\s)/, "$1\\$2$3");
const hex = (c: string | undefined) => { const m = c?.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i); if (!m) return undefined; const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join("") : m[1]; return /^f{6}$/i.test(h) ? undefined : h.toLowerCase(); };
/** A link as Google writes it (through google.com/url?q=…), made the address itself. */
const realUrl = (href: string) => { try { const u = new URL(href); if (/(^|\.)google\.com$/.test(u.hostname) && u.pathname === "/url") return u.searchParams.get("q") ?? href; } catch { /* a page anchor */ } return href; };

/** A Google Doc (its HTML export) as Markdown, with its pictures, in order. */
export function docToMarkdown(html: string): { md: string; images: Img[]; lost: string[]; breaks: number } {
  const root = parseHtml(html);
  const css = classes(find(root, (e) => e.tag === "style").map(textOf).join("\n"));
  const style = (e: El) => {
    const out: Record<string, string> = {};
    for (const c of (e.attrs.class ?? "").split(/\s+/)) Object.assign(out, css.get(c) ?? {});
    for (const d of (e.attrs.style ?? "").split(";")) { const [k, ...v] = d.split(":"); if (k?.trim()) out[k.trim().toLowerCase()] = v.join(":").trim(); }
    return out;
  };
  const images: Img[] = [], lost = new Set<string>();
  let breaks = 0;
  const body = find(root, (e) => e.tag === "body")[0] ?? root;

  // A run of text with its marks.
  const inline = (e: El | string): string => {
    if (typeof e === "string") return esc(e.replace(/\u00a0/g, " "));
    if (e.tag === "br") return "  \n";
    if (e.tag === "img") { const src = e.attrs.src ?? ""; const d = src.match(/^data:(image\/[\w+.-]+);base64,(.+)$/); if (d) images.push({ data: Buffer.from(d[2], "base64"), type: d[1] }); else if (/^https:\/\//.test(src)) images.push({ fetch: src }); return ""; }
    if (e.tag === "sup") {
      // A footnote's mark: <sup><a href="#ftnt1">[1]</a></sup>.
      const a = find(e, (x) => x.tag === "a")[0];
      const n = a?.attrs.href?.match(/^#ftnt(\d+)$/);
      if (n) return `[^${n[1]}]`;
      if (a?.attrs.href?.startsWith("#cmnt")) { lost.add("comments"); return ""; }
    }
    const inner = e.kids.map(inline).join("");
    if (!inner.trim()) return inner;
    if (e.tag === "a" && e.attrs.href && !e.attrs.href.startsWith("#")) return `[${inner}](${realUrl(e.attrs.href).replace(/[()\s]/g, encodeURIComponent)})`;
    const s = style(e);
    let out = inner;
    const lead = out.match(/^\s*/)![0], tail = out.match(/\s*$/)![0], core = out.trim();
    if (!core) return out;
    let w = core;
    if (s["text-decoration"]?.includes("line-through")) w = `~~${w}~~`;
    if (s["font-style"] === "italic") w = `*${w}*`;
    if (Number(s["font-weight"]) >= 600 || s["font-weight"] === "bold") w = `**${w}**`;
    out = lead + w + tail;
    return out;
  };
  const lineOf = (e: El) => inline(e).replace(/\*\*\s*\*\*/g, "").replace(/[ \t]+\n/g, "  \n").trim();

  const out: string[] = [];
  const align = (e: El) => { const a = style(e)["text-align"]; return a === "center" ? "{center}\n" : a === "right" ? "{right}\n" : ""; };
  const listDepth = (e: El) => Number((e.attrs.class ?? "").match(/lst-kix_[\w]+-(\d+)/)?.[1] ?? 0);
  const walk = (e: El) => {
    for (const k of e.kids) {
      if (typeof k === "string") { if (k.trim()) out.push(esc(k.trim())); continue; }
      const t = k.tag;
      if (/^h[1-6]$/.test(t)) { const txt = lineOf(k).replace(/^\*\*(.*)\*\*$/, "$1"); if (txt) out.push(`${align(k)}${"#".repeat(Math.min(3, Number(t[1])))} ${txt}`); }
      else if (t === "p") {
        // The footnotes at the end: <div><p><a href="#ftnt_ref1" id="ftnt1">[1]</a> words</p></div>.
        const a = k.kids.find((x): x is El => typeof x !== "string" && x.tag === "a" && /^ftnt\d+$/.test(x.attrs.id ?? ""));
        if (a) { const n = a.attrs.id.slice(4); out.push(`[^${n}]: ${k.kids.filter((x) => x !== a).map(inline).join("").trim()}`); continue; }
        if ((k.attrs.class ?? "").split(/\s+/).includes("title")) { const txt = lineOf(k); if (txt) out.push(`# ${txt.replace(/^\*\*(.*)\*\*$/, "$1")}`); continue; }
        if ((k.attrs.class ?? "").split(/\s+/).includes("subtitle")) { const txt = lineOf(k); if (txt) out.push(`*${txt}*`); continue; }
        const txt = lineOf(k);
        if (txt) out.push(align(k) + txt);
      } else if (t === "ul" || t === "ol") {
        const d = listDepth(k), start = Number(k.attrs.start) || 1;
        const items = k.kids.filter((x): x is El => typeof x !== "string" && x.tag === "li");
        const lines = items.map((li, i) => `${"  ".repeat(d)}${t === "ol" ? `${start + i}.` : "-"} ${lineOf(li)}`);
        // Lists next to each other (Google writes each depth as its own list) are one list.
        const prev = out.at(-1);
        if (prev !== undefined && /^\s*(-|\d+\.)\s/.test(prev.split("\n").at(-1) ?? "")) out[out.length - 1] = `${prev}\n${lines.join("\n")}`;
        else out.push(lines.join("\n"));
      } else if (t === "table") out.push(htmlTable(k, style, inline));
      else if (t === "hr") { if (/page-break/.test(k.attrs.style ?? "")) { breaks++; out.push("{page}"); } else out.push("---"); }
      else if (t === "div" || t === "span" || t === "body" || t === "section") walk(k);
      else if (t === "img") { inline(k); }
    }
  };
  walk(body);
  if (find(body, (e) => e.tag === "a" && /^#cmnt/.test(e.attrs.href ?? "")).length) lost.add("comments");
  const md = out.filter(Boolean).join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
  return { md, images, lost: [...lost].map((x) => (x === "comments" ? "Comments stay in Google" : x)), breaks };
}

/** A table in a Doc: its first row is the head; merged cells and cell colours go on its {table …} line. */
function htmlTable(t: El, style: (e: El) => Record<string, string>, inline: (e: El | string) => string): string {
  const rows = find(t, (e) => e.tag === "tr");
  const grid: string[][] = [], merges: Merge[] = [], fills: { r: number; c: number; color: string }[] = [];
  const taken = new Set<string>();
  rows.forEach((tr, r) => {
    let c = 0;
    grid[r] ??= [];
    for (const td of tr.kids.filter((x): x is El => typeof x !== "string" && (x.tag === "td" || x.tag === "th"))) {
      while (taken.has(`${r},${c}`)) { grid[r][c] = ""; c++; }
      const rs = Math.max(1, Number(td.attrs.rowspan) || 1), cs = Math.max(1, Number(td.attrs.colspan) || 1);
      grid[r][c] = td.kids.map((k) => (typeof k === "string" ? inline(k) : k.tag === "p" ? inline(k) : inline(k))).join(" ").replace(/\s+/g, " ").trim().replace(/\|/g, "\\|");
      if (rs > 1 || cs > 1) merges.push({ r, c, rs, cs });
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) if (i || j) taken.add(`${r + i},${c + j}`);
      const bg = hex(style(td)["background-color"]);
      if (bg) fills.push({ r, c, color: bg });
      c += cs;
    }
  });
  return mdTable(grid, merges, fills);
}

/** Rows as a Markdown table (the first is the head), with its {table …} line when there's anything for it. */
export function mdTable(grid: string[][], merges: Merge[] = [], fills: { r: number; c: number; color: string }[] = []): string {
  const w = Math.max(1, ...grid.map((r) => r.length));
  const rows = grid.length ? grid.map((r) => Array.from({ length: w }, (_, i) => (r[i] ?? "").replace(/\n/g, " "))) : [Array(w).fill("")];
  if (rows.length === 1) rows.push(Array(w).fill(""));
  const line = (r: string[]) => `| ${r.map((c) => c || " ").join(" | ")} |`;
  const shape = writeShape({ m: merges.length ? merges : undefined, f: fills.length ? fills : undefined });
  return [shape, line(rows[0]), `| ${rows[0].map(() => "---").join(" | ")} |`, ...rows.slice(1).map(line)].filter(Boolean).join("\n");
}

// —— A Google Form ——

const FORM_TYPES: Record<number, string> = { 0: "short", 1: "paragraph", 2: "choice", 3: "dropdown", 4: "checkboxes", 5: "scale", 6: "text", 7: "grid", 8: "section", 9: "date", 10: "time", 11: "image", 12: "video", 13: "file", 18: "rating" };
const fid = () => `q-${Math.random().toString(36).slice(2, 9)}`;

/** A Form's page, read: its title, its words, and its sections, each with its questions. */
export function formToParts(html: string): Converted {
  const raw = html.match(/FB_PUBLIC_LOAD_DATA_\s*=\s*([\s\S]*?);\s*<\/script>/)?.[1];
  if (!raw) throw new Error("That form couldn’t be read. Is it published, and open to anyone with the link?");
  const d = JSON.parse(raw);
  const f = d[1] ?? [];
  const title = String(f[8] ?? d[3] ?? "Form").trim() || "Form";
  const desc = String(f[0] ?? "").trim();
  const lost = new Set<string>();
  type Sec = { title: string; body: string[]; questions: Question[]; videos: string[]; images: Img[] };
  const secs: Sec[] = [{ title, body: desc ? [esc(desc)] : [], questions: [], videos: [], images: [] }];
  const cur = () => secs.at(-1)!;
  for (const it of (f[1] ?? []) as unknown[][]) {
    const kind = FORM_TYPES[it[3] as number];
    const text = String(it[1] ?? "").trim(), note = String(it[2] ?? "").trim();
    const entries = (it[4] ?? []) as unknown[][];
    const e0 = entries[0] ?? [];
    const opts = ((e0[1] ?? []) as unknown[][]).map((o) => String(o?.[0] ?? "")).filter((o, i, all) => o || all.length === 1);
    const other = ((e0[1] ?? []) as unknown[][]).some((o) => o?.[4] === 1);
    const optional = e0[2] === 1 ? undefined : true;
    const q = (x: Partial<Question>): Question => ({ id: fid(), text, options: [], ...(optional ? { optional } : {}), ...x });
    if (note && kind !== "section") cur().body.push(`${text ? `**${esc(text)}** ` : ""}${esc(note)}`.trim());
    switch (kind) {
      case "short": case "paragraph": {
        // A number asked for ("Response validation: number") is a number answer.
        const num = JSON.stringify(e0[4] ?? null).match(/^\[\[(1|\d)/) && /\[\[1,/.test(JSON.stringify(e0[4] ?? null));
        cur().questions.push(q({ kind: "open", collect: true, ...(num ? { input: "number" as const } : {}) }));
        break;
      }
      case "choice": case "dropdown": cur().questions.push(q({ options: [...opts, ...(other ? ["Other"] : [])].slice(0, 20) })); if (other) lost.add("“Other” with its own words is a plain option here"); break;
      case "checkboxes": cur().questions.push(q({ kind: "multi", options: [...opts, ...(other ? ["Other"] : [])].slice(0, 20) })); break;
      case "scale": case "rating": {
        const ends = (e0[3] ?? []) as string[];
        cur().questions.push(q({ options: opts.length ? opts : ["1", "2", "3", "4", "5"], scale: { low: ends[0] || undefined, high: ends[1] || undefined } }));
        break;
      }
      case "grid":
        for (const row of entries) {
          const cols = ((row[1] ?? []) as unknown[][]).map((o) => String(o?.[0] ?? ""));
          const multi = (row[11] as number[] | undefined)?.[0] === 1;
          cur().questions.push({ id: fid(), grid: text || "Grid", text: String((row[3] as string[] | undefined)?.[0] ?? ""), options: cols, ...(multi ? { kind: "multi" as const } : {}), ...(row[2] === 1 ? {} : { optional: true }) });
        }
        break;
      case "date": cur().questions.push(q({ kind: "open", input: "date", collect: true })); break;
      case "time": cur().questions.push(q({ kind: "open", input: "time", collect: true })); break;
      case "file": cur().questions.push(q({ kind: "open", input: "file", collect: true })); break;
      case "text": if (text && !note) cur().body.push(`**${esc(text)}**`); break;
      case "image": { const src = JSON.stringify(it).match(/https:\/\/lh\d+(-[a-z]+)?\.googleusercontent\.com\/[^"\\]+/)?.[0]; if (src) cur().images.push({ fetch: src }); if (text) cur().body.push(esc(text)); break; }
      case "video": { const yt = JSON.stringify(it).match(/"([\w-]{11})"/)?.[1]; if (yt) cur().videos.push(`https://www.youtube.com/watch?v=${yt}`); if (text) cur().body.push(esc(text)); break; }
      case "section": secs.push({ title: text || `Part ${secs.length + 1}`, body: note ? [esc(note)] : [], questions: [], videos: [], images: [] }); break;
      default: lost.add("Some questions of a kind Questhand doesn't have");
    }
    // Go to a section based on the answer: not carried across (the cards are in order instead).
    if (JSON.stringify(e0[1] ?? []).match(/,-?\d{5,}\]|,-[23]\]/)) lost.add("“Go to section” rules (the parts come in order)");
  }
  lost.add("Answers already sent stay in Google");
  lost.add("Right answers aren't public, so none are marked: mark them here");
  const [first, ...rest] = secs.filter((s, i) => i === 0 || s.questions.length || s.body.length || s.videos.length || s.images.length);
  return {
    title, body: first.body.join("\n\n"), images: first.images, questions: first.questions,
    cards: rest.length ? rest.map((s) => ({ title: s.title, body: s.body.join("\n\n"), images: s.images, videos: s.videos, questions: s.questions })) : undefined,
    lost: [...lost].filter((x) => !x.startsWith("Right answers") || [...secs].some((s) => s.questions.some((q) => q.kind !== "open"))),
  };
}

// —— A Google Sheet (its .xlsx) ——

const xmlText = (s: string) => decode(s.replace(/<[^>]+>/g, ""));
/** Every sheet's cells as a table (formulas kept as formulas where Questhand can work them out), with merges and colours. */
export function sheetToParts(buf: Buffer): Converted & { tables: string[] } {
  const files = unzip(buf);
  const read = (n: string) => files.get(n)?.toString("utf8") ?? "";
  const shared = [...read("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => decode(t[1])).join(""));
  const rels = Object.fromEntries([...read("xl/_rels/workbook.xml.rels").matchAll(/<Relationship [^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)].map((m) => [m[1], m[2].replace(/^\/?xl\//, "")]));
  const sheets = [...read("xl/workbook.xml").matchAll(/<sheet [^>]*name="([^"]*)"[^>]*r:id="([^"]+)"/g)].map((m) => ({ name: decode(m[1]), file: `xl/${rels[m[2]]}` }));
  // Cell colours, by style number.
  const styles = read("xl/styles.xml");
  const fills = [...(styles.match(/<fills[^>]*>([\s\S]*?)<\/fills>/)?.[1] ?? "").matchAll(/<fill>([\s\S]*?)<\/fill>/g)].map((m) => m[1].match(/<fgColor rgb="(?:FF)?([0-9A-F]{6})"/i)?.[1]);
  const xfs = [...(styles.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1] ?? "").matchAll(/<xf [^>]*?(?:\/>|>[\s\S]*?<\/xf>)/g)].map((m) => Number(m[0].match(/fillId="(\d+)"/)?.[1] ?? 0));
  const lost = new Set<string>(), tables: string[] = [];
  const charts = [...files.keys()].filter((k) => /^xl\/charts\/chart\d+\.xml$/.test(k));
  for (const sh of sheets) {
    const x = read(sh.file);
    if (!x) continue;
    const cells = new Map<string, string>(), color = new Map<string, string>();
    const sharedF = new Map<string, { f: string; r: number; c: number }>();
    let maxR = -1, maxC = -1;
    for (const m of x.matchAll(/<c r="([A-Z]+)(\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const c = colIndex(m[1]), r = Number(m[2]) - 1, attrs = m[3], inner = m[4] ?? "";
      if (r >= 300 || c >= 40) { lost.add("Rows past 300 (or columns past AN)"); continue; }
      const t = attrs.match(/t="(\w+)"/)?.[1], s = Number(attrs.match(/s="(\d+)"/)?.[1] ?? 0);
      const fill = hex(`#${fills[xfs[s]] ?? ""}`);
      if (fill) color.set(`${r},${c}`, fill);
      const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const fm = inner.match(/<f([^>]*)(?:\/>|>([\s\S]*?)<\/f>)/);
      let value = t === "s" ? shared[Number(v)] ?? "" : t === "inlineStr" ? xmlText(inner) : t === "b" ? (v === "1" ? "TRUE" : "FALSE") : v !== undefined ? decode(v) : "";
      if (t !== "s" && t !== "str" && t !== "inlineStr" && t !== "b" && value && /^-?\d+(\.\d+)?(e-?\d+)?$/i.test(value)) value = String(Math.round(Number(value) * 1e9) / 1e9);
      if (fm) {
        const si = fm[1].match(/si="(\d+)"/)?.[1];
        let f = fm[2] ? decode(fm[2]) : "";
        if (si !== undefined) { if (f) sharedF.set(si, { f, r, c }); else { const base = sharedF.get(si); if (base) f = shiftFormula(base.f, r - base.r, c - base.c); } }
        // Kept as a formula when Questhand can work it out (else its value as Google worked it out).
        if (f && knownFormula(`=${f}`)) value = `=${f}`;
        else if (f) lost.add("Some formulas, kept as their results");
      }
      if (value !== "" || fill) { cells.set(`${r},${c}`, value); maxR = Math.max(maxR, r); maxC = Math.max(maxC, c); }
    }
    if (maxR < 0) continue;
    const grid = Array.from({ length: maxR + 1 }, (_, r) => Array.from({ length: maxC + 1 }, (_, c) => {
      const v = cells.get(`${r},${c}`) ?? "";
      return (isFormula(v) ? v.replace(/([*_])/g, "\\$1") : esc(v)).replace(/\|/g, "\\|");
    }));
    const merges = [...x.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"/g)].map((m) => ({ r: Number(m[2]) - 1, c: colIndex(m[1]), rs: Number(m[4]) - Number(m[2]) + 1, cs: colIndex(m[3]) - colIndex(m[1]) + 1 })).filter((m) => m.r <= maxR && m.c <= maxC);
    const fl = [...color].map(([k, v]) => { const [r, c] = k.split(",").map(Number); return { r, c, color: v }; });
    let md = mdTable(grid, merges, fl);
    // A chart drawn from this sheet: Questhand's own chart of the table under it.
    const chart = charts.map((k) => read(k)).find((cx) => cx.includes(`<c:f>${sh.name}!`) || cx.includes(`<c:f>'${sh.name}'!`));
    if (chart) md += `\n\n[chart: ${/<c:pieChart/.test(chart) ? "pie" : /<c:lineChart/.test(chart) ? "line" : "bar"}]`;
    tables.push(`${sheets.length > 1 ? `### ${esc(sh.name)}\n\n` : ""}${md}`);
  }
  if (charts.length) lost.add("Charts are drawn from the whole table");
  if (/<conditionalFormatting/.test([...files.entries()].filter(([k]) => k.startsWith("xl/worksheets/")).map(([, v]) => v.toString("utf8")).join(""))) lost.add("Colours that change with the numbers");
  return { title: "", body: tables.join("\n\n"), images: [], tables, lost: [...lost] };
}

// —— Google Slides ——

/** Slides: each slide's id, title, speaker notes and videos (from the page), its words (from the .pptx). */
export function slidesToCards(embedHtml: string, pptx: Buffer): { cards: (GCard & { pageId: string })[]; lost: string[] } {
  const at = embedHtml.indexOf("docData:");
  if (at < 0) throw new Error("Those slides couldn’t be read. Are they shared with anyone who has the link?");
  // The array right after docData: [[w,h],[slides…], …].
  let i = embedHtml.indexOf("[", at), depth = 0, inStr = false;
  const start = i;
  for (; i < embedHtml.length; i++) {
    const ch = embedHtml[i];
    if (inStr) { if (ch === "\\") i++; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true; else if (ch === "[") depth++; else if (ch === "]" && --depth === 0) break;
  }
  const data = JSON.parse(embedHtml.slice(start, i + 1)) as unknown[];
  const slides = (data[1] ?? []) as unknown[][];
  const files = unzip(pptx);
  const order = [...(files.get("ppt/presentation.xml")?.toString("utf8") ?? "").matchAll(/<p:sldId [^>]*r:id="([^"]+)"/g)].map((m) => m[1]);
  const prels = Object.fromEntries([...(files.get("ppt/_rels/presentation.xml.rels")?.toString("utf8") ?? "").matchAll(/<Relationship [^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)].map((m) => [m[1], `ppt/${m[2].replace(/^\/?ppt\//, "")}`]));
  const words = order.map((rid) => {
    const x = files.get(prels[rid])?.toString("utf8") ?? "";
    // Each shape's paragraphs; the title's shape is the one marked type="title" (or ctrTitle).
    const shapes = [...x.matchAll(/<p:sp>([\s\S]*?)<\/p:sp>/g)].map((m) => ({
      title: /<p:ph [^>]*type="(title|ctrTitle)"/.test(m[1]),
      paras: [...m[1].matchAll(/<a:p>([\s\S]*?)<\/a:p>/g)].map((p) => ({ text: [...p[1].matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((t) => decode(t[1])).join(""), lvl: Number(p[1].match(/<a:pPr [^>]*lvl="(\d)"/)?.[1] ?? 0), bullet: /<a:buChar|<a:buAutoNum/.test(p[1]) })).filter((p) => p.text.trim()),
    }));
    return shapes;
  });
  const lost = new Set<string>(["Animations and slide transitions"]);
  const cards = slides.map((s, k) => {
    const pageId = String(s[0]);
    const shapes = words[k] ?? [];
    const titleShape = shapes.find((x) => x.title);
    const title = String(s[2] ?? "").trim() || titleShape?.paras.map((p) => p.text).join(" ").trim() || `Slide ${k + 1}`;
    const lines = shapes.filter((x) => x !== titleShape).flatMap((x) => {
      const bulleted = x.paras.length > 1 || x.paras.some((p) => p.bullet);
      return x.paras.map((p) => (bulleted ? `${"  ".repeat(p.lvl)}- ${esc(p.text)}` : esc(p.text)));
    });
    const notesHtml = typeof s[9] === "string" ? s[9] : "";
    const notes = notesHtml ? textOf(parseHtml(notesHtml.replace(/<\/p>/g, "</p>\n"))).trim() : "";
    const videos = ((s[4] ?? []) as unknown[][]).map((v) => String(v?.[0] ?? "")).filter((v) => /^[\w-]{11}$/.test(v)).map((v) => `https://www.youtube.com/watch?v=${v}`);
    return { pageId, title, body: lines.join("\n"), images: [] as Img[], videos, notes: notes || undefined };
  });
  return { cards, lost: [...lost] };
}

// —— Through Google's APIs (a private file the teacher let Questhand open: lib/gpicker) ——

type ApiOpt = { value?: string; isOther?: boolean; goToSectionId?: string; goToAction?: string };
type ApiQ = {
  required?: boolean;
  choiceQuestion?: { type?: "RADIO" | "CHECKBOX" | "DROP_DOWN"; options?: ApiOpt[] };
  textQuestion?: { paragraph?: boolean };
  scaleQuestion?: { low?: number; high?: number; lowLabel?: string; highLabel?: string };
  ratingQuestion?: { ratingScaleLevel?: number };
  dateQuestion?: object; timeQuestion?: object; fileUploadQuestion?: object;
  rowQuestion?: { title?: string };
  grading?: { pointValue?: number; correctAnswers?: { answers?: { value?: string }[] }; generalFeedback?: { text?: string }; whenRight?: { text?: string } };
};
type ApiItem = { title?: string; description?: string; questionItem?: { question?: ApiQ; image?: { contentUri?: string } }; questionGroupItem?: { questions?: ApiQ[]; grid?: { columns?: { type?: string; options?: ApiOpt[] } } }; pageBreakItem?: object; textItem?: object; imageItem?: { image?: { contentUri?: string } }; videoItem?: { video?: { youtubeUri?: string } } };

/** A Form as the Forms API gives it: with its right answers when it's a quiz. */
export function formFromApi(f: { info?: { title?: string; documentTitle?: string; description?: string }; settings?: { quizSettings?: { isQuiz?: boolean } }; items?: ApiItem[] }): Converted {
  const title = f.info?.title?.trim() || f.info?.documentTitle?.trim() || "Form";
  const quiz = !!f.settings?.quizSettings?.isQuiz;
  const lost = new Set<string>();
  type Sec = { title: string; body: string[]; questions: Question[]; videos: string[]; images: Img[] };
  const secs: Sec[] = [{ title, body: f.info?.description?.trim() ? [esc(f.info.description.trim())] : [], questions: [], videos: [], images: [] }];
  const cur = () => secs.at(-1)!;
  const explainOf = (g?: ApiQ["grading"]) => g?.whenRight?.text?.trim() || g?.generalFeedback?.text?.trim() || undefined;
  for (const it of f.items ?? []) {
    const text = it.title?.trim() ?? "", note = it.description?.trim() ?? "";
    if (it.pageBreakItem) { secs.push({ title: text || `Part ${secs.length + 1}`, body: note ? [esc(note)] : [], questions: [], videos: [], images: [] }); continue; }
    if (it.textItem) { if (text) cur().body.push(`**${esc(text)}**`); if (note) cur().body.push(esc(note)); continue; }
    if (it.imageItem) { if (it.imageItem.image?.contentUri) cur().images.push({ fetch: it.imageItem.image.contentUri }); if (text) cur().body.push(esc(text)); continue; }
    if (it.videoItem) { const yt = it.videoItem.video?.youtubeUri; if (yt) cur().videos.push(yt); if (text) cur().body.push(esc(text)); continue; }
    if (note) cur().body.push(`**${esc(text)}** ${esc(note)}`);
    if (it.questionItem?.image?.contentUri) cur().images.push({ fetch: it.questionItem.image.contentUri });
    const q = it.questionItem?.question;
    if (q) {
      const base = { id: fid(), text, options: [] as string[], ...(q.required ? {} : { optional: true }) };
      const right = (q.grading?.correctAnswers?.answers ?? []).map((a) => a.value ?? "");
      const explain = explainOf(q.grading);
      if (q.choiceQuestion) {
        const opts = (q.choiceQuestion.options ?? []).map((o) => (o.isOther ? "Other" : o.value ?? "")).slice(0, 20);
        if ((q.choiceQuestion.options ?? []).some((o) => o.goToSectionId || o.goToAction)) lost.add("“Go to section” rules (the parts come in order)");
        if (q.choiceQuestion.type === "CHECKBOX") cur().questions.push({ ...base, kind: "multi", options: opts, ...(right.length ? { answerSet: right.map((r) => opts.indexOf(r)).filter((i) => i >= 0) } : {}), ...(explain ? { explain } : {}) });
        else { const a = right.length ? opts.indexOf(right[0]) : -1; cur().questions.push({ ...base, options: opts, ...(a >= 0 ? { answer: a } : {}), ...(explain ? { explain } : {}) }); }
      } else if (q.textQuestion) {
        // A short answer with answers that count as right marks itself; any other is collected.
        if (right.length && !q.textQuestion.paragraph) cur().questions.push({ ...base, kind: "short", accept: right, ...(explain ? { explain } : {}) });
        else cur().questions.push({ ...base, kind: "open", collect: true });
      } else if (q.scaleQuestion) {
        const lo = q.scaleQuestion.low ?? 1, hi = q.scaleQuestion.high ?? 5;
        cur().questions.push({ ...base, options: Array.from({ length: Math.max(2, hi - lo + 1) }, (_, i) => String(lo + i)), scale: { low: q.scaleQuestion.lowLabel || undefined, high: q.scaleQuestion.highLabel || undefined } });
      } else if (q.ratingQuestion) cur().questions.push({ ...base, options: Array.from({ length: q.ratingQuestion.ratingScaleLevel ?? 5 }, (_, i) => String(i + 1)), scale: {} });
      else if (q.dateQuestion) cur().questions.push({ ...base, kind: "open", input: "date", collect: true });
      else if (q.timeQuestion) cur().questions.push({ ...base, kind: "open", input: "time", collect: true });
      else if (q.fileUploadQuestion) cur().questions.push({ ...base, kind: "open", input: "file", collect: true });
      else lost.add("Some questions of a kind Questhand doesn't have");
    } else if (it.questionGroupItem) {
      const cols = (it.questionGroupItem.grid?.columns?.options ?? []).map((o) => o.value ?? "");
      const multi = it.questionGroupItem.grid?.columns?.type === "CHECKBOX";
      for (const row of it.questionGroupItem.questions ?? []) cur().questions.push({ id: fid(), grid: text || "Grid", text: row.rowQuestion?.title ?? "", options: cols, ...(multi ? { kind: "multi" as const } : {}), ...(row.required ? {} : { optional: true }) });
    }
  }
  lost.add("Answers already sent stay in Google");
  const marked = secs.some((s) => s.questions.some((q) => q.answer !== undefined || q.answerSet?.length || q.accept?.length));
  if (quiz && !marked) lost.add("No right answers were marked in the form: mark them here");
  const [first, ...rest] = secs.filter((s, i) => i === 0 || s.questions.length || s.body.length || s.videos.length || s.images.length);
  return {
    title, body: first.body.join("\n\n"), images: first.images, questions: first.questions,
    cards: rest.length ? rest.map((s) => ({ title: s.title, body: s.body.join("\n\n"), images: s.images, videos: s.videos, questions: s.questions })) : undefined,
    lost: [...lost],
  };
}

type ApiText = { textElements?: { textRun?: { content?: string }; paragraphMarker?: { bullet?: { nestingLevel?: number } } }[] };
type ApiEl = { objectId?: string; shape?: { placeholder?: { type?: string }; text?: ApiText }; video?: { source?: string; id?: string }; elementGroup?: { children?: ApiEl[] } };
/** Slides as the Slides API gives them: each slide's id, title, words, videos and speaker notes. */
export function slidesFromApi(p: { slides?: { objectId?: string; pageElements?: ApiEl[]; slideProperties?: { notesPage?: { pageElements?: ApiEl[]; notesProperties?: { speakerNotesObjectId?: string } } } }[] }): { cards: (GCard & { pageId: string })[]; lost: string[] } {
  const paras = (t?: ApiText) => {
    const out: { text: string; lvl: number; bullet: boolean }[] = [];
    let cur = { text: "", lvl: 0, bullet: false };
    for (const e of t?.textElements ?? []) {
      if (e.paragraphMarker) { cur = { text: "", lvl: e.paragraphMarker.bullet?.nestingLevel ?? 0, bullet: !!e.paragraphMarker.bullet }; out.push(cur); }
      else if (e.textRun?.content) cur.text += e.textRun.content.replace(/\n$/, "");
    }
    return out.filter((x) => x.text.trim());
  };
  const flat = (els: ApiEl[] = []): ApiEl[] => els.flatMap((e) => (e.elementGroup ? flat(e.elementGroup.children) : [e]));
  const cards = (p.slides ?? []).map((s, k) => {
    const els = flat(s.pageElements);
    const titleEl = els.find((e) => /^(TITLE|CENTERED_TITLE)$/.test(e.shape?.placeholder?.type ?? ""));
    const title = paras(titleEl?.shape?.text).map((x) => x.text).join(" ").trim() || `Slide ${k + 1}`;
    const lines = els.filter((e) => e !== titleEl && e.shape?.text).flatMap((e) => {
      const ps = paras(e.shape!.text);
      const bulleted = ps.length > 1 || ps.some((x) => x.bullet);
      return ps.map((x) => (bulleted ? `${"  ".repeat(x.lvl)}- ${esc(x.text)}` : esc(x.text)));
    });
    const nid = s.slideProperties?.notesPage?.notesProperties?.speakerNotesObjectId;
    const notes = paras(flat(s.slideProperties?.notesPage?.pageElements).find((e) => e.objectId === nid)?.shape?.text).map((x) => x.text).join("\n").trim();
    const videos = els.filter((e) => e.video?.source === "YOUTUBE" && e.video.id).map((e) => `https://www.youtube.com/watch?v=${e.video!.id}`);
    return { pageId: String(s.objectId), title, body: lines.join("\n"), images: [] as Img[], videos, notes: notes || undefined };
  });
  return { cards, lost: ["Animations and slide transitions"] };
}
