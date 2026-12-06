// Olive v0.2 (S2): a course's facts, checked. The statements on its cards that can be checked (numbers, dates, names,
// research findings, quotes) are picked out first, counted and priced before anything is spent; then each is looked up
// (scholarly records, Wikipedia, open copies), its sources read, every quote found word for word, and a judge decides.
// Calling a right fact wrong hurts more than missing a wrong one: a statement is flagged only with a quote that says
// otherwise, and only after a second look asks whether it could still be right (a simplification for students, a
// different context, rounding). The result is a brief: what looks wrong, with the sentence that says so. Changing the
// cards is another round, the teacher's (Hold → Accept).
import type { User } from "../store";
import type { Course, Module } from "../types";
import { askAs, json, spend, together, type Spend } from "../pool";
import { findSources, type Source } from "./sources";
import { readSource, type Doc } from "./docs";
import { readOne, type Note } from "./readers";
import type { Brief } from "./engine";
import type { Finding } from "./check";

export type Claim = { card: string; cardTitle: string; text: string };

const PICK = `You pick out the statements on a teacher's course cards that can be checked against sources: numbers, dates, names, places, scientific facts, research findings, quotes and who said them. Not opinions, instructions to students, questions, examples, or things true by definition. Copy each statement as the card says it (a sentence, or the part that makes the claim), so it can be found on the card. At most 8 per card. JSON only: {"claims": [{"card": "card id", "text": "…"}]}`;

const JUDGE = `You check one statement from a teacher's course card against quotes from sources (each quote is in its source word for word). Decide:
- "holds": the quotes support it, or it's a fair simplification for students.
- "wrong": a quote clearly says otherwise (a different number, date, name, or the opposite finding).
- "outdated": it was believed once, and a quote shows newer evidence or a correction.
- "unclear": the quotes don't settle it.
Be careful: calling a right statement wrong is worse than missing a wrong one. JSON only: {"verdict": "holds"|"wrong"|"outdated"|"unclear", "quotes": [numbers of the quotes that show it], "instead": "if wrong or outdated: what the sources say, one plain sentence"}`;

const SECOND = `A fact-checker says a statement on a teacher's course card is wrong. Before the teacher is told, look again: could the card still be right? (A simplification fit for the students; a different context, place or date than the quotes; rounding; the quotes being about something else.) JSON only: {"still_right": true|false, "why": "one sentence"}`;

const plainOf = (m: Module) => [m.title, (m.body ?? "").replace(/<[^>]+>/g, " "), ...((m as unknown as { questions?: { text?: string; options?: string[] }[] }).questions ?? []).map((q) => `${q.text ?? ""} ${(q.options ?? []).join(" / ")}`)].join("\n").replace(/[ \t]+/g, " ").trim();

/** The checkable statements on these cards (weeks: their ids, or all). */
export async function claimsOf(user: User, course: Course, weeks: string[] | undefined, s: Spend): Promise<Claim[]> {
  const cards = course.weeks.filter((w) => !weeks?.length || weeks.includes(w.id)).flatMap((w) => w.lessons.flatMap((l) => l.modules)).filter((m) => plainOf(m).length > 40);
  const batches = Array.from({ length: Math.ceil(cards.length / 6) }, (_, i) => cards.slice(i * 6, i * 6 + 6));
  const got = await together(batches, 4, async (b) => json<{ claims?: { card?: string; text?: string }[] }>((await askAs(user, "bulk", PICK, b.map((m) => `[card ${m.id}] ${plainOf(m).slice(0, 3000)}`).join("\n\n"), s)).text)?.claims ?? []);
  const byId = new Map(cards.map((m) => [m.id, m]));
  return got.flat().filter((c) => c.card && c.text && byId.has(c.card) && c.text.length > 12).slice(0, 200).map((c) => ({ card: c.card!, cardTitle: byId.get(c.card!)!.title, text: c.text!.slice(0, 400) }));
}

/** About what checking n statements costs, on the teacher's models (measured: about 42k tokens a statement, most of it reading). */
export async function checkEstimate(user: User, n: number): Promise<{ usd: number; minutes: number }> {
  const { useFor: modelFor } = await import("../pool");
  const bulk = await modelFor(user, "bulk"), judge = await modelFor(user, "judge");
  const per = (u: typeof bulk) => (u?.price ? u.price.in * 0.9 + u.price.out * 0.1 : 2.5);
  return { usd: Math.round(((n * 36000 * per(bulk) + n * 6000 * per(judge)) / 1e6) * 1.3 * 100) / 100, minutes: Math.max(1, Math.round(n * 0.12)) };
}

type Progress = (x: { text: string; found?: number; read?: number; notes?: Note[] }) => void;

/** Each statement looked up and judged; a brief of what looks wrong. */
export type Verdict = { claim: Claim; verdict: "holds" | "wrong" | "unclear"; quote?: string; source?: Source; instead?: string };
export async function factCheck(user: User, course: Course, claims: Claim[], opts: { onStep?: Progress; stop?: () => boolean; budgetUsd?: number; owner?: string; title?: string; onVerdict?: (v: Verdict) => void } = {}): Promise<Brief> {
  const s = spend();
  const step = opts.onStep ?? (() => {});
  const halted = () => !!opts.stop?.() || (!!opts.budgetUsd && s.usd > opts.budgetUsd * 1.5);
  const findings: Finding[] = [], used = new Map<string, Source>(), unclear: Claim[] = [], notesAll: Note[] = [], removed: Brief["removed"] = [];
  let read = 0, full = 0, found = 0, held = 0;
  await together(claims, 3, async (c, i) => {
    const tell = opts.onVerdict ?? (() => {});
    if (halted()) { unclear.push(c); tell({ claim: c, verdict: "unclear" }); return; }
    step({ text: `Checking “${c.text.slice(0, 70)}”`, found, read, notes: notesAll.slice(-40) });
    const r = await findSources(c.text, { where: ["wikipedia", "openalex", "crossref"], n: 5 }).catch(() => ({ sources: [] as Source[], failed: [] }));
    found += r.sources.length;
    const pick = r.sources.filter((x) => !x.retracted && (x.kind === "encyclopedia" || x.open?.url || x.abstract)).slice(0, 2);
    const notes: Note[] = [];
    for (const src of pick) {
      const d = await readSource({ source: src }).catch(() => null);
      const doc: Doc | null = d?.ok ? d.doc : null;
      if (doc) { read++; if (doc.full) full++; }
      const n = await readOne(user, `Is this true: “${c.text}”?`, src, doc, s).catch(() => null);
      if (n?.relevant && n.quotes.length) { notes.push(n); notesAll.push(n); }
    }
    const quotes = notes.flatMap((n) => n.quotes.map((q) => ({ n, q })));
    if (!quotes.length) { unclear.push(c); tell({ claim: c, verdict: "unclear" }); return; }
    const v = json<{ verdict?: string; quotes?: number[]; instead?: string }>((await askAs(user, "judge", JUDGE, `Statement (card “${c.cardTitle}”): ${c.text}\n\nQuotes:\n${quotes.map((x, k) => `${k + 1}. (${x.n.source.title}) “${x.q.text}”`).join("\n")}`, s)).text);
    if (v?.verdict === "holds") { held++; const best = (v.quotes ?? []).map((k) => quotes[k - 1]).filter(Boolean)[0] ?? quotes[0]; tell({ claim: c, verdict: "holds", quote: best.q.text, source: best.n.source }); return; }
    if (v?.verdict !== "wrong" && v?.verdict !== "outdated") { unclear.push(c); tell({ claim: c, verdict: "unclear" }); return; }
    const shown = (v.quotes ?? []).map((k) => quotes[k - 1]).filter(Boolean);
    if (!shown.length || !v.instead) { unclear.push(c); tell({ claim: c, verdict: "unclear" }); return; }
    const again = json<{ still_right?: boolean; why?: string }>((await askAs(user, "judge", SECOND, `Statement (card “${c.cardTitle}”): ${c.text}\nThe fact-checker: ${v.instead}\nQuotes:\n${shown.map((x) => `“${x.q.text}” (${x.n.source.title})`).join("\n")}`, s)).text);
    if (again?.still_right !== false) { removed.push({ text: c.text, why: `Looked wrong, but could still be right: ${again?.why ?? "no clear answer"}` }); held++; tell({ claim: c, verdict: "unclear" }); return; }
    tell({ claim: c, verdict: "wrong", quote: shown[0].q.text, source: shown[0].n.source, instead: v.instead });
    for (const x of shown) used.set(x.n.source.id, x.n.source);
    findings[i] = { text: `“${c.cardTitle}” says: “${c.text}”. ${v.verdict === "outdated" ? "That's out of date: " : ""}${v.instead}`, who: v.verdict === "outdated" ? "Out of date" : "Looks wrong", cites: shown.map((x) => ({ source: x.n.source.id, quote: x.q.text, page: x.q.page, around: x.q.around })) };
  });
  const flagged = findings.filter(Boolean);
  const checked = claims.length - unclear.length;
  return {
    id: `rb-${Math.random().toString(16).slice(2, 12)}`, question: opts.title ?? `Fact check: ${course.title}`, depth: "deep", at: Date.now(),
    answer: flagged.length ? `${flagged.length} of ${claims.length} statement${claims.length === 1 ? "" : "s"} look${flagged.length === 1 ? "s" : ""} wrong or out of date.` : checked ? `${checked === 1 ? "The one statement" : checked === claims.length ? `All ${checked} statements` : `The ${checked} statements`} I could check hold${checked === 1 ? "s" : ""} up${unclear.length ? `; ${unclear.length} couldn't be checked against sources` : ""}.` : "I couldn't check these statements against sources.",
    confidence: checked >= claims.length * 0.7 ? "moderate" : checked ? "weak" : "insufficient",
    why: `${checked} of ${claims.length} statements checked against sources; ${held} hold up${unclear.length ? `; ${unclear.length} couldn't be checked` : ""}.`,
    findings: flagged, disagreements: [],
    forClass: flagged.length ? "Say which to fix and I'll change those cards; the changes wait on Hold for you to accept." : undefined,
    gaps: unclear.length ? [`Not checked (no source settled it): ${unclear.slice(0, 8).map((c) => `“${c.text.slice(0, 80)}”`).join("; ")}${unclear.length > 8 ? ` and ${unclear.length - 8} more` : ""}.`] : [],
    sources: [...used.values()],
    searched: { where: ["wikipedia", "openalex", "crossref"], queries: claims.map((c) => c.text).slice(0, 30), failed: [], rounds: 1, found, read, full, used: used.size },
    removed, spend: { usd: Math.round(s.usd * 1000) / 1000, tokens: s.tokens },
  };
}
