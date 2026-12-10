// Spreadsheet formulas in a card's table: =C3-B3, =AVERAGE(B3:B5), =IF(SUM(D3:D5)>10,"Good","Slow")…
// A table is read as a sheet: its first row is row 1, its first column A. A small parser of its own (nothing is ever
// run as code). What it can't work out shows as an error word, as a sheet does (#REF!, #DIV/0!, #NAME?, #VALUE!).

type V = number | string | boolean | V[];
export type Grid = string[][];

const ERR = /^#(REF!|DIV\/0!|NAME\?|VALUE!|N\/A|NUM!|CYCLE!)$/;
class FErr extends Error { constructor(public code: string) { super(code); } }

/** "AB" → 27 (A is 0). */
export const colIndex = (s: string) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
export const colName = (i: number): string => (i < 0 ? "" : colName(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

type Tok = { t: "num" | "str" | "ref" | "range" | "fn" | "op" | "(" | ")" | "," ; v: string };
function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"') { let j = i + 1, s = ""; while (j < src.length) { if (src[j] === '"') { if (src[j + 1] === '"') { s += '"'; j += 2; continue; } break; } s += src[j++]; } if (j >= src.length) throw new FErr("#VALUE!"); out.push({ t: "str", v: s }); i = j + 1; continue; }
    const num = src.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?%?/i);
    if (num) { const raw = num[0]; out.push({ t: "num", v: String(raw.endsWith("%") ? Number(raw.slice(0, -1)) / 100 : Number(raw)) }); i += raw.length; continue; }
    const rng = src.slice(i).match(/^\$?([A-Z]{1,3})\$?(\d{1,5})(?::\$?([A-Z]{1,3})\$?(\d{1,5}))?(?![A-Z0-9_(])/i);
    if (rng) { out.push(rng[3] ? { t: "range", v: `${rng[1]}${rng[2]}:${rng[3]}${rng[4]}`.toUpperCase() } : { t: "ref", v: `${rng[1]}${rng[2]}`.toUpperCase() }); i += rng[0].length; continue; }
    const fn = src.slice(i).match(/^([A-Z][A-Z0-9.]*)\s*\(/i);
    if (fn) { out.push({ t: "fn", v: fn[1].toUpperCase() }); out.push({ t: "(", v: "(" }); i += fn[0].length; continue; }
    const word = src.slice(i).match(/^(TRUE|FALSE)(?![A-Z0-9])/i);
    if (word) { out.push({ t: "num", v: word[1].toUpperCase() === "TRUE" ? "TRUE" : "FALSE" }); i += word[0].length; continue; }
    const op = src.slice(i).match(/^(<=|>=|<>|[-+*/^&=<>])/);
    if (op) { out.push({ t: "op", v: op[0] }); i += op[0].length; continue; }
    if (c === "(" || c === ")" || c === ",") { out.push({ t: c as "(" | ")" | ",", v: c }); i++; continue; }
    if (c === ";") { out.push({ t: ",", v: "," }); i++; continue; }
    throw new FErr("#NAME?");
  }
  return out;
}

type Node =
  | { k: "lit"; v: V }
  | { k: "ref"; r: number; c: number }
  | { k: "range"; r1: number; c1: number; r2: number; c2: number }
  | { k: "un"; op: string; a: Node }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "fn"; name: string; args: Node[] };

const cell = (s: string) => { const m = s.match(/^([A-Z]+)(\d+)$/)!; return { r: Number(m[2]) - 1, c: colIndex(m[1]) }; };
const PREC: Record<string, number> = { "=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1, "&": 2, "+": 3, "-": 3, "*": 4, "/": 4, "^": 5 };

function parse(toks: Tok[]): Node {
  let p = 0;
  const peek = () => toks[p];
  function primary(): Node {
    const t = toks[p++];
    if (!t) throw new FErr("#VALUE!");
    if (t.t === "num") return { k: "lit", v: t.v === "TRUE" ? true : t.v === "FALSE" ? false : Number(t.v) };
    if (t.t === "str") return { k: "lit", v: t.v };
    if (t.t === "ref") { const { r, c } = cell(t.v); return { k: "ref", r, c }; }
    if (t.t === "range") { const [a, b] = t.v.split(":").map(cell); return { k: "range", r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) }; }
    if (t.t === "op" && (t.v === "-" || t.v === "+")) return { k: "un", op: t.v, a: binary(5) };
    if (t.t === "(") { const e = binary(0); if (toks[p++]?.t !== ")") throw new FErr("#VALUE!"); return e; }
    if (t.t === "fn") {
      p++; // "("
      const args: Node[] = [];
      if (peek()?.t !== ")") for (;;) { args.push(binary(0)); if (peek()?.t === ",") { p++; continue; } break; }
      if (toks[p++]?.t !== ")") throw new FErr("#VALUE!");
      return { k: "fn", name: t.v, args };
    }
    throw new FErr("#VALUE!");
  }
  function binary(min: number): Node {
    let left = primary();
    for (;;) {
      const t = peek();
      if (!t || t.t !== "op" || PREC[t.v] === undefined || PREC[t.v] <= min) break;
      p++;
      // ^ groups to the right (2^3^2 is 2^9); the others to the left.
      left = { k: "bin", op: t.v, a: left, b: binary(t.v === "^" ? PREC[t.v] - 1 : PREC[t.v]) };
    }
    return left;
  }
  const e = binary(0);
  if (p !== toks.length) throw new FErr("#VALUE!");
  return e;
}

/** A cell's own value (not a formula's): a number when it reads as one ("4.2", "1,200", "15%"), else its text. */
export function valueOf(raw: string): V {
  const s = raw.replace(/\*\*|__/g, "").trim();
  if (s === "") return "";
  if (/^(true|false)$/i.test(s)) return s.toLowerCase() === "true";
  const m = s.match(/^-?[\d,]*\.?\d+%?$/);
  if (m && /\d/.test(s)) { const n = Number(s.replace(/[,%]/g, "")); if (Number.isFinite(n)) return s.endsWith("%") ? n / 100 : n; }
  return s;
}

const num = (v: V): number => {
  if (Array.isArray(v)) return num(v[0] ?? 0);
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v === "") return 0;
  if (ERR.test(v)) throw new FErr(v);
  const n = Number(v.replace(/,/g, ""));
  if (!Number.isFinite(n)) throw new FErr("#VALUE!");
  return n;
};
const str = (v: V): string => (Array.isArray(v) ? str(v[0] ?? "") : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : typeof v === "number" ? fmt(v) : v);
const truthy = (v: V): boolean => (typeof v === "boolean" ? v : typeof v === "number" ? v !== 0 : Array.isArray(v) ? truthy(v[0] ?? false) : /^true$/i.test(v) ? true : v === "" || /^false$/i.test(v) ? false : !!num(v));
const flat = (vs: V[]): V[] => vs.flatMap((v) => (Array.isArray(v) ? flat(v) : [v]));
/** Only the numbers in what's given (in a range, text and blanks are skipped, as a sheet does). */
const nums = (vs: V[]) => flat(vs).filter((v): v is number => typeof v === "number");
const round = (x: number, d: number, how: (n: number) => number = Math.round) => { const f = 10 ** d; return how(Math.abs(x) * f) / f * Math.sign(x); };

const FNS: Record<string, (a: V[]) => V> = {
  SUM: (a) => nums(a).reduce((s, x) => s + x, 0),
  AVERAGE: (a) => { const n = nums(a); if (!n.length) throw new FErr("#DIV/0!"); return n.reduce((s, x) => s + x, 0) / n.length; },
  MIN: (a) => (nums(a).length ? Math.min(...nums(a)) : 0),
  MAX: (a) => (nums(a).length ? Math.max(...nums(a)) : 0),
  COUNT: (a) => nums(a).length,
  COUNTA: (a) => flat(a).filter((v) => v !== "").length,
  MEDIAN: (a) => { const n = nums(a).sort((x, y) => x - y); if (!n.length) throw new FErr("#NUM!"); const m = n.length >> 1; return n.length % 2 ? n[m] : (n[m - 1] + n[m]) / 2; },
  PRODUCT: (a) => nums(a).reduce((s, x) => s * x, 1),
  ROUND: ([x, d]) => round(num(x), d === undefined ? 0 : num(d)),
  ROUNDUP: ([x, d]) => round(num(x), d === undefined ? 0 : num(d), Math.ceil),
  ROUNDDOWN: ([x, d]) => round(num(x), d === undefined ? 0 : num(d), Math.floor),
  INT: ([x]) => Math.floor(num(x)),
  ABS: ([x]) => Math.abs(num(x)),
  SQRT: ([x]) => { const n = num(x); if (n < 0) throw new FErr("#NUM!"); return Math.sqrt(n); },
  POWER: ([x, y]) => num(x) ** num(y),
  MOD: ([x, y]) => { const d = num(y); if (!d) throw new FErr("#DIV/0!"); const r = num(x) % d; return r && Math.sign(r) !== Math.sign(d) ? r + d : r; },
  IF: ([c, a, b]) => (truthy(c) ? a ?? true : b ?? false),
  AND: (a) => flat(a).every(truthy),
  OR: (a) => flat(a).some(truthy),
  NOT: ([x]) => !truthy(x),
  CONCATENATE: (a) => flat(a).map(str).join(""),
  CONCAT: (a) => flat(a).map(str).join(""),
  LEN: ([x]) => str(x).length,
  UPPER: ([x]) => str(x).toUpperCase(),
  LOWER: ([x]) => str(x).toLowerCase(),
  TRIM: ([x]) => str(x).trim().replace(/\s+/g, " "),
  COUNTIF: ([r, c]) => { const t = criteria(c); return flat([r]).filter(t).length; },
  SUMIF: ([r, c, s]) => { const t = criteria(c), rs = flat([r]), ss = s === undefined ? rs : flat([s]); return rs.reduce<number>((n, v, i) => n + (t(v) && typeof ss[i] === "number" ? (ss[i] as number) : 0), 0); },
};
FNS.AVG = FNS.AVERAGE;

/** COUNTIF's test: ">5", "<>0", "=yes", "yes", 3. */
function criteria(c: V): (v: V) => boolean {
  const s = str(c), m = s.match(/^(<=|>=|<>|<|>|=)?(.*)$/)!, op = m[1] ?? "=", want = valueOf(m[2]);
  return (v) => {
    if (typeof want === "number" && typeof v === "number") return op === "=" ? v === want : op === "<>" ? v !== want : op === "<" ? v < want : op === ">" ? v > want : op === "<=" ? v <= want : v >= want;
    const a = str(v).toLowerCase(), b = str(want).toLowerCase();
    return op === "<>" ? a !== b : op === "=" ? a === b : false;
  };
}

/** A number as a sheet shows it: no long tails of digits. */
export function fmt(n: number): string {
  if (!Number.isFinite(n)) return "#NUM!";
  const r = Math.round(n * 1e6) / 1e6;
  return Math.abs(r) >= 1e15 ? r.toExponential(4) : String(r);
}

/** Whether a cell holds a formula (a bare =SUM and its kind, which add up the column above, are the older sort). */
export const isFormula = (raw: string) => /^=\s*\S/.test(raw.trim()) && !/^=(SUM|AVERAGE|AVG|COUNT|MIN|MAX)$/i.test(raw.trim());

/**
 * Every formula in a sheet worked out: what each cell shows. Cells that aren't formulas come back as they were.
 * Formulas that refer to each other in a loop show #CYCLE!.
 */
export function evaluate(grid: Grid): string[][] {
  const memo = new Map<string, V>(), busy = new Set<string>();
  const at = (r: number, c: number): V => {
    const key = `${r},${c}`;
    if (memo.has(key)) return memo.get(key)!;
    const raw = grid[r]?.[c];
    if (raw === undefined) return "";
    if (!isFormula(raw)) return valueOf(raw);
    if (busy.has(key)) throw new FErr("#CYCLE!");
    busy.add(key);
    let v: V;
    try { v = run(parse(lex(raw.trim().slice(1)))); } catch (e) { v = e instanceof FErr ? `#${e.code.replace(/^#/, "")}` : "#VALUE!"; }
    busy.delete(key);
    memo.set(key, v);
    return v;
  };
  const run = (n: Node): V => {
    switch (n.k) {
      case "lit": return n.v;
      case "ref": { if (n.r >= grid.length + 1000 || n.c > 200) throw new FErr("#REF!"); const v = at(n.r, n.c); if (typeof v === "string" && ERR.test(v)) throw new FErr(v); return v; }
      case "range": {
        if ((n.r2 - n.r1 + 1) * (n.c2 - n.c1 + 1) > 20000) throw new FErr("#REF!");
        const out: V[] = [];
        for (let r = n.r1; r <= Math.min(n.r2, grid.length - 1); r++) for (let c = n.c1; c <= n.c2; c++) { const v = at(r, c); if (typeof v === "string" && ERR.test(v)) throw new FErr(v); out.push(v); }
        return out;
      }
      case "un": return n.op === "-" ? -num(run(n.a)) : num(run(n.a));
      case "bin": {
        const a = run(n.a), b = run(n.b);
        switch (n.op) {
          case "+": return num(a) + num(b);
          case "-": return num(a) - num(b);
          case "*": return num(a) * num(b);
          case "/": { const d = num(b); if (!d) throw new FErr("#DIV/0!"); return num(a) / d; }
          case "^": return num(a) ** num(b);
          case "&": return str(a) + str(b);
          default: {
            const both = typeof a === "number" || typeof b === "number" ? [num(a), num(b)] : [str(a).toLowerCase(), str(b).toLowerCase()];
            const [x, y] = both;
            return n.op === "=" ? x === y : n.op === "<>" ? x !== y : n.op === "<" ? x < y : n.op === ">" ? x > y : n.op === "<=" ? x <= y : x >= y;
          }
        }
      }
      case "fn": {
        if (n.name === "IFERROR") { try { const v = run(n.args[0]); if (typeof v === "string" && ERR.test(v)) throw new FErr(v); return v; } catch { return n.args[1] ? run(n.args[1]) : ""; } }
        const f = FNS[n.name];
        if (!f) throw new FErr("#NAME?");
        return f(n.args.map(run));
      }
    }
  };
  return grid.map((row, r) => row.map((raw, c) => {
    if (!isFormula(raw)) return raw;
    const v = at(r, c);
    return Array.isArray(v) ? str(v) : str(v);
  }));
}

/**
 * A shared formula (xlsx writes it once and lets the cells below or beside reuse it) moved to another cell: its
 * relative references shift by as much; $-fixed parts stay.
 */
export function shiftFormula(f: string, dr: number, dc: number): string {
  return f.replace(/("(?:[^"]|"")*")|(\$?)([A-Z]{1,3})(\$?)(\d{1,5})(?![A-Z0-9_(])/g, (all, s, cAbs, col, rAbs, row) => {
    if (s) return s;
    const c = cAbs ? col : colName(colIndex(col) + dc), r = rAbs ? row : String(Number(row) + dr);
    return `${cAbs}${c}${rAbs}${r}`;
  });
}

/** Whether Questhand can work a formula out: it reads, and every function in it is one it knows. */
export function knownFormula(raw: string): boolean {
  try {
    const known = (n: Node): boolean => n.k === "fn" ? (n.name === "IFERROR" || n.name in FNS) && n.args.every(known) : n.k === "un" ? known(n.a) : n.k === "bin" ? known(n.a) && known(n.b) : true;
    return known(parse(lex(raw.trim().replace(/^=/, ""))));
  } catch { return false; }
}
