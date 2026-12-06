// Olive v0.2 (R5): every source in a brief passes five checks before a teacher sees it, by program, not by a model's
// word: (1) it's one she read (in the brief's sources), (2) its address or DOI resolved when she read it, (3) each quote
// is in it word for word (lib/research/text), (4) any author or year the brief names for it is the record's, and
// (5) every number in a finding is in a quote it cites — rounded at most one unit in its last place and never across a
// line that matters (p < .05, a half), or worked out from numbers that are (and worked out again here). Then a cheap
// model is asked of each finding whether its quotes say it; a finding they don't is taken out. What failed is listed
// (never shown to the teacher as evidence).
import type { User } from "../store";
import { askAs, json, together, type Spend } from "../pool";
import { citesIn } from "../cites";
import { findQuote, nearQuote, type Part } from "./text";
import type { Source } from "./sources";

export type BriefCite = { source: string; quote: string; page: number; around: string };
/** Worked out from numbers in its quotes: what was done to them (recomputed here). */
export type Calc = { op: "sum" | "difference" | "ratio" | "percent" | "percent_change" | "count"; inputs: number[]; result: number };
/** A finding: what the sources found (`text`, checked against its quotes), and who or where it's about (`who`, from
 *  the readers' notes on the sources: a study's people and setting, shown beside it, not part of what's checked). */
export type Finding = { text: string; who?: string; cites: BriefCite[]; calc?: Calc };

const NUM = /(?<![\w.])[-−]?\d+(?:[.,]\d+)?%?/g;
const asNum = (s: string) => Number(s.replace("−", "-").replace(/,(?=\d{3}\b)/g, "").replace(",", ".").replace("%", ""));
const decimals = (s: string) => (s.replace("%", "").split(/[.,]/)[1] ?? "").length;

/** Numbers a text states (not years, page or list numbers; percentages kept as numbers). */
export function numbersIn(text: string, years: Set<string> = new Set()): string[] {
  return [...text.matchAll(NUM)].map((m) => m[0]).filter((n) => !years.has(n) && !/^(19|20)\d{2}$/.test(n) && !(Number.isInteger(asNum(n)) && Math.abs(asNum(n)) <= 10 && !n.includes("%")));
}

/** A number said, against one in a quote: the same, or that rounded (one unit in its last place), not across a line. */
export function sameNumber(said: string, quoted: string): boolean {
  const a = asNum(said), b = asNum(quoted);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  if (said.includes("%") !== quoted.includes("%") && Math.abs(a - b) > 1e-9) return false;
  // Rounded: within one unit of its own last place (56% from 55.8%, 0.6 from 0.61), no further.
  const unit = 10 ** -decimals(said);
  if (Math.abs(a - b) >= unit - 1e-12 && Math.abs(a - b) > 1e-12) return false;
  // Not across a line that matters: significance (.05, .01) and a half.
  for (const line of [0.05, 0.01, 0.001, 50, 0.5]) {
    if ((a < line) !== (b < line) && Math.abs(a - b) > 1e-12) return false;
    // Rounded onto the line itself (p = .054 said as .05): it reads as a different result.
    if (Math.abs(a - line) < 1e-12 && Math.abs(b - line) > 1e-12) return false;
  }
  return true;
}

function recompute(c: Calc): number | null {
  const [x, y] = c.inputs;
  switch (c.op) {
    case "sum": return c.inputs.reduce((s, v) => s + v, 0);
    case "count": return c.inputs.length;
    case "difference": return y === undefined ? null : x - y;
    case "ratio": return y ? x / y : null;
    case "percent": return y ? (x / y) * 100 : null;
    case "percent_change": return x ? ((y - x) / x) * 100 : null;
    default: return null;
  }
}

export type Checked = { kept: Finding[]; failed: { text: string; why: string }[] };

/**
 * Checks (1)–(5) on findings, against the sources she read: `parts` is each source's text by id (a full read or its
 * abstract). A cite that fails is taken off its finding; a finding left with none, or with a number nothing backs,
 * goes.
 */
export function checkFindings(findings: Finding[], sources: Map<string, Source>, parts: Map<string, Part[]>): Checked {
  const kept: Finding[] = [], failed: Checked["failed"] = [];
  for (const f of findings) {
    const cites: BriefCite[] = [];
    for (let c of f.cites ?? []) {
      const src = sources.get(c.source);
      if (!src) { failed.push({ text: f.text, why: `cites a source she didn't read (${c.source})` }); continue; }
      if (!src.url && !src.doi) { failed.push({ text: f.text, why: `“${src.title}” has no address to open` }); continue; }
      let at = findQuote(parts.get(c.source) ?? [], c.quote);
      // (Copied nearly right: the source's own words instead, then checked as any quote.)
      if (!at) { const exact = nearQuote(parts.get(c.source) ?? [], c.quote); if (exact) { c = { ...c, quote: exact }; at = findQuote(parts.get(c.source) ?? [], exact); } }
      if (!at) { failed.push({ text: f.text, why: `the quote isn't in “${src.title}”: “${c.quote.slice(0, 120)}”` }); continue; }
      cites.push({ ...c, page: at.n, around: at.around });
    }
    if (!cites.length) { failed.push({ text: f.text, why: "nothing in a source says it" }); continue; }
    // (4) Names and years it gives are its sources' own.
    const cited = cites.map((c) => sources.get(c.source)!);
    const wrong = citesIn(f.text).filter((x) => x.author && x.year && !cited.some((s) => String(s.year) === x.year && s.authors.some((a) => a.toLowerCase().includes(x.author!.toLowerCase()))));
    if (wrong.length) { failed.push({ text: f.text, why: `names ${wrong.map((w) => w.raw).join(", ")}, which isn't the record of what it cites` }); continue; }
    // (5) Its numbers.
    const years = new Set(cited.map((s) => String(s.year ?? "")));
    const quoted = cites.flatMap((c) => numbersIn(c.quote, new Set()));
    let calcOk = true;
    if (f.calc) {
      const inputsBacked = f.calc.inputs.every((v) => quoted.some((q) => Math.abs(asNum(q) - v) < 1e-9));
      const r = recompute(f.calc);
      calcOk = inputsBacked && r !== null && Math.abs(r - f.calc.result) <= Math.max(0.5, Math.abs(r) * 0.005);
      if (!calcOk) { failed.push({ text: f.text, why: inputsBacked ? "its worked-out number doesn't come out" : "it works a number out from numbers that aren't in its quotes" }); continue; }
    }
    const loose = numbersIn(f.text, years).filter((n) => !quoted.some((q) => sameNumber(n, q)) && !(f.calc && sameNumber(n, String(f.calc.result))));
    if (loose.length) { failed.push({ text: f.text, why: `${loose.join(", ")} ${loose.length === 1 ? "isn't" : "aren't"} in its quotes` }); continue; }
    kept.push({ ...f, cites });
  }
  return { kept, failed };
}

const SUPPORT = `You check one claim against the quotes given for it. Do the quotes say what the claim says? Plain-words paraphrase is fine; what isn't fine: a result the quotes don't state, a stronger or wider result than they state, a number they don't have, or the opposite of what they say. (Who the study was about is given separately, from the source's record: don't judge that.) Answer JSON only: {"supported": true|false, "why": "one short sentence"}.`;

/** A cheap model asked of each finding whether its quotes say it (all of them, not a sample). */
export async function supportCheck(user: User, findings: Finding[], s: Spend): Promise<Checked> {
  const verdicts = await together(findings, 4, async (f) => {
    try {
      const r = await askAs(user, "bulk", SUPPORT, `Claim: ${f.text}${f.who ? `\n(About: ${f.who})` : ""}\n\nQuotes:\n${f.cites.map((c) => `- “${c.quote}”`).join("\n")}`, s);
      return json<{ supported?: boolean; why?: string }>(r.text);
    } catch { return null; }
  });
  const kept: Finding[] = [], failed: Checked["failed"] = [];
  findings.forEach((f, i) => { const v = verdicts[i]; if (v?.supported === true) kept.push(f); else failed.push({ text: f.text, why: v?.why ? `its quotes don't say it: ${v.why}` : "couldn't be checked against its quotes" }); });
  return { kept, failed };
}
