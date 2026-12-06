// Olive v0.2 (R4, R6, R7): research, the way a scholar does it. The question is first made into questions that can be
// looked up, with the words different fields use for it; then several services are searched, round after round; what
// was found is screened by its title and abstract; the best are read in full where there's a legal open copy (else
// their abstract, and it's said so); readers take notes with quotes that are checked against the source; a deep
// search follows the key reviews' citations both ways and looks on purpose for evidence against each main finding,
// until a round finds little new (saturation); retractions are looked up; the confidence comes from a fixed table of
// what the evidence is (not from how sure the model sounds); and only what passes lib/research/check reaches the
// teacher. Her own turn never reads a page: it gets this, checked.
import crypto from "node:crypto";
import type { User } from "../store";
import { aiOf } from "../aifeedback";
import { askAs, json, spend, together, type Spend } from "../pool";
import { readSource, type Doc } from "./docs";
import { findSources, follow, retracted, type Source, type Where } from "./sources";
import { webSearch } from "./websearch";
import { readAll, type Note } from "./readers";
import { checkFindings, supportCheck, type BriefCite, type Finding } from "./check";
import type { Part } from "./text";

export type Depth = "quick" | "deep";
export type Confidence = "strong" | "moderate" | "weak" | "disputed" | "insufficient";
export interface Side { label: string; text: string; cites: BriefCite[] }
export interface Brief {
  id: string;
  question: string;
  depth: Depth;
  at: number;
  /** The answer, in a sentence or two. */
  answer: string;
  confidence: Confidence;
  /** Why that confidence, from the table: "3 classroom studies and a review of 50 agree". */
  why: string;
  findings: Finding[];
  disagreements: { question: string; sides: Side[] }[];
  /** Her suggestion for their class: hers, not the sources' (no quotes; said as hers). */
  forClass?: string;
  /** What couldn't be covered: services that failed, papers only skimmed, languages and books not reached. */
  gaps: string[];
  /** The sources the findings use (and any retracted one she came across, marked). */
  sources: Source[];
  searched: { where: string[]; queries: string[]; failed: string[]; rounds: number; found: number; read: number; full: number; used: number };
  /** What the checks took out, for the record (never shown as evidence). */
  removed: { text: string; why: string }[];
  /** A few numbers for the brief's look: one that sums it up, when there is one. */
  spend: { usd: number; tokens: number };
}

export type Progress = (step: { text: string; found?: number; read?: number; notes?: Note[]; rounds?: number[] }) => void;

const PLAN = `You plan a literature search for a teacher's question, as a research librarian would. JSON only:
{"subquestions": ["2 to 4 questions that can each be looked up"], "queries": ["4 to 8 search queries: the plain terms and the terms researchers use for it (e.g. 'retrieval practice', 'testing effect', 'practice testing'), with the setting or age when it matters"], "counter": ["1 to 3 queries that would find evidence AGAINST the likely answer: failed replications, criticism, null results, boundary conditions"], "where": ["openalex", "crossref", "eric", "wikipedia", "web"] (eric for education; wikipedia for background; web for things outside journals: museums, governments, data), "audience": "who the teacher teaches, if said (age, subject)"}`;

const SCREEN = `You screen search results for a research question, as a reviewer does: by title and abstract, which are worth reading in full. Prefer research about the question itself (reviews and meta-analyses first, then experiments and classroom studies), matching the teacher's students when possible. Leave out what's off the question. JSON only: {"read": ["ids, best first"]}`;

const FIX = `Some findings in a research brief were taken out by its checks, each with why. Write each again so it says ONLY what its quotes say: no number that isn't in its quotes, no claim, direction, size or caveat the quotes don't state. Keep the same notes and the same quotes, copied exactly. Leave out any that can't be said from its quotes. JSON only: {"findings": [{"text": "…", "who": "…", "cites": [{"note": "S1", "quote": "…"}]}]}`;

const SYNTH = `You write a research brief for a teacher from notes your readers took. Use ONLY the notes. Rules:
- A finding's "text" is only what the sources found, in plain words, nothing the quotes it cites don't say. Who and where the evidence comes from (age, subject, classroom or lab, read in full or abstract only) goes in its "who", from the notes: it isn't part of the finding.
- Every finding cites one or more notes by their label (S1, S2…) and copies a quote from that note's quotes EXACTLY (character for character). Never write a quote that isn't in the notes.
- A number in a finding's text (an effect size, a percentage, a sample size) must be in a quote it cites; a number that's only in a note's design or sample goes in "who", not the text. If you work one out from quoted numbers, add "calc": {"op": "sum"|"difference"|"ratio"|"percent"|"percent_change"|"count", "inputs": [numbers from the quotes], "result": number}.
- Use the evidence you have: every note that bears on the question is cited by some finding (one finding may cite several notes that found the same thing). The ask says how many findings to aim for.
- Don't name authors or years in the text; the citations carry them.
- Say how big an effect is and for whom, not how many papers agree. Say when the evidence is about other people or settings than the teacher's (e.g. university students, a lab).
- A source that reports another study's result (secondary): say so in the finding, or leave it out.
- Disagreement between sources is reported as it is, both sides with their quotes, never smoothed over.
- "forClass" is your own suggestion for their class: practical, at most 35 words, no new facts.
- Each finding's "text" is one to three short sentences, at most 40 words.
- "gaps": what this search couldn't cover (only abstracts read, books, other languages, little classroom evidence…).
"direct": the notes whose study tests the question itself (the same thing done, the same kind of outcome measured), not something near it. A study of the question's main comparison is direct even when it covers only part of what was asked (one of two times, other ages, another subject): say what it leaves out in "gaps", and let the answer say what the direct studies found.
JSON only: {"direct": ["S1", "…"], "answer": "the plain answer in one short sentence (at most 20 words), as you'd say it to the teacher; the details go in findings", "findings": [{"text": "…", "who": "e.g. 8th-grade science classes, 2 schools", "cites": [{"note": "S1", "quote": "…"}], "calc"?: {…}}], "disagreements": [{"question": "…", "sides": [{"label": "short name of the position", "text": "…", "cites": [{"note": "S2", "quote": "…"}]}]}], "forClass": "…", "gaps": ["…"]}`;

const strongKinds = new Set(["meta-analysis", "review"]);
/** Families of authors: two sources sharing an author aren't independent. */
function independentGroups(notes: Note[]): number {
  const groups: Set<string>[] = [];
  for (const n of notes) {
    const names = new Set(n.source.authors.map((a) => a.toLowerCase().split(/\s+/).pop() ?? a.toLowerCase()));
    const g = groups.find((x) => [...names].some((a) => x.has(a)));
    if (g) names.forEach((a) => g.add(a)); else groups.push(names.size ? names : new Set([n.source.id]));
  }
  return groups.length;
}

/** The confidence, from a fixed table of what the evidence is (R6). */
export function confidenceOf(used: Note[], disputed: boolean): { confidence: Confidence; why: string } {
  const indep = independentGroups(used);
  const reviews = used.filter((n) => strongKinds.has(n.source.kind));
  const fit = used.filter((n) => n.fits && !/not|doesn't|don't|different|university|college|lab(oratory)?\b|adults/i.test(n.fits));
  if (used.length === 0) return { confidence: "insufficient", why: "No source found speaks to it directly." };
  // (One group of researchers in several studies: some evidence, not yet anyone else's.)
  if (indep < 2) return used.length >= 2 ? { confidence: "weak", why: `${used.length} studies, all by one group of researchers: no one else's yet.` } : { confidence: "insufficient", why: "Only one study found speaks to it." };
  if (disputed) return { confidence: "disputed", why: "Researchers disagree, both with evidence." };
  if (reviews.length && indep >= 3) return { confidence: "strong", why: `${reviews.length === 1 ? "A review" : `${reviews.length} reviews`} and ${indep - 1} other independent group${indep - 1 === 1 ? "" : "s"} of researchers agree${fit.length ? "" : ", though not with students like yours"}.` };
  if (indep >= 2) return { confidence: "moderate", why: `${indep} independent groups of researchers agree${reviews.length ? "" : ", with no review of many studies yet"}.` };
  return { confidence: "weak", why: "Little evidence, from few studies." };
}

/**
 * What a run is expected to cost, roughly, before it starts (R7), on the teacher's own models: the tokens measured on
 * live runs (a deep search about 250k, nine tenths of it reading on the lower-cost model; a quick look about 50k), with
 * room to spare. With no price known for a model, a cautious guess.
 */
export async function estimate(depth: Depth, user?: User): Promise<{ reads: number; usd: number; minutes: number }> {
  const reads = depth === "deep" ? 24 : 4, tokens = (depth === "deep" ? 250_000 : 50_000) * 1.5;
  const { useFor: modelFor } = await import("../pool");
  const bulk = user ? await modelFor(user, "bulk") : null, judge = user ? await modelFor(user, "judge") : null;
  const per = (u: typeof bulk) => (u?.price ? u.price.in * 0.9 + u.price.out * 0.1 : 2.5); // $ a million tokens
  const usd = (tokens * 0.9 * per(bulk) + tokens * 0.1 * per(judge)) / 1e6;
  return { reads, usd: Math.round(usd * 100) / 100, minutes: depth === "deep" ? 5 : 1 };
}

const sid = (s: Source) => s.id;

export async function research(user: User, question: string, opts: { depth: Depth; owner?: string; links?: string[]; audience?: string; onStep?: Progress; stop?: () => boolean; budgetUsd?: number } = { depth: "quick" }): Promise<Brief> {
  const s: Spend = spend();
  const step = opts.onStep ?? (() => {});
  const deep = opts.depth === "deep";
  const halted = () => !!opts.stop?.() || (!!opts.budgetUsd && s.usd > opts.budgetUsd * 1.5);
  step({ text: "Working out what to look for" });
  const plan = json<{ subquestions?: string[]; queries?: string[]; counter?: string[]; where?: string[]; audience?: string }>((await askAs(user, "judge", PLAN, `The teacher's question: ${question}${opts.audience ? `\nTheir students: ${opts.audience}` : ""}`, s)).text) ?? {};
  const queries = [...new Set((plan.queries ?? [question]).map((q) => String(q).trim()).filter(Boolean))].slice(0, deep ? 8 : 2);
  const where = ((plan.where ?? ["openalex", "crossref", "eric"]).filter((w) => ["openalex", "crossref", "eric", "wikipedia"].includes(w)) as Where[]);
  const useWeb = (plan.where ?? []).includes("web");
  const pool = new Map<string, Source>();
  const failed = new Set<string>();
  const asked: string[] = [];
  const add = (list: Source[]) => { let n = 0; for (const x of list) if (!pool.has(sid(x))) { pool.set(sid(x), x); n++; } return n; };

  async function search(qs: string[]) {
    for (const q of qs) {
      if (halted()) break;
      asked.push(q);
      step({ text: `Searching: ${q}`, found: pool.size });
      const r = await findSources(q, { where, n: deep ? 12 : 8 });
      r.failed.forEach((f) => failed.add(f));
      add(r.sources);
      if (useWeb) {
        const main = aiOf(user);
        if (main) {
          const links = await webSearch(main, q).catch(() => { failed.add("web search"); return []; });
          add(links.map((l) => ({ id: l.url, url: l.url, title: l.title || l.url, authors: [], kind: "web" as const, from: ["Web search"] })));
        }
      }
    }
  }

  // The teacher's own links first: read whatever happens.
  for (const u of opts.links ?? []) add([{ id: u, url: u, title: u, authors: [], kind: "web", from: ["Your link"] }]);
  await search(queries);

  const docs = new Map<string, Doc | null>();
  const notes = new Map<string, Note>();
  const rounds: number[] = [];
  // (Notes in the order their sources were found, not the order readers finished in: the same run reads the same way.)
  const order = () => { const at = new Map([...pool.keys()].map((k, i) => [k, i])); return [...notes.values()].sort((a, b) => (at.get(sid(a.source)) ?? 1e9) - (at.get(sid(b.source)) ?? 1e9)); };
  async function screenAndRead(max: number) {
    const fresh = [...pool.values()].filter((x) => !docs.has(sid(x)));
    if (!fresh.length) return 0;
    step({ text: "Choosing what to read", found: pool.size });
    const list = fresh.slice(0, 80).map((x) => `${sid(x)} | ${x.kind}${x.retracted ? " (RETRACTED)" : ""} | ${x.year ?? "?"} | ${x.title}${x.venue ? ` | ${x.venue}` : ""}${x.cited ? ` | cited ${x.cited}` : ""}${x.abstract ? `\n   ${x.abstract.slice(0, 300)}` : ""}`).join("\n");
    const pick = json<{ read?: string[] }>((await askAs(user, "bulk", SCREEN, `Question: ${question}${plan.audience ? `\nStudents: ${plan.audience}` : ""}\n\nResults (id | kind | year | title | venue | citations):\n${list}`, s)).text);
    const mine = (opts.links ?? []).filter((u) => pool.has(u) && !docs.has(u));
    const ids = [...new Set([...mine, ...(pick?.read ?? []).map(String)])].filter((id) => pool.has(id) && !docs.has(id)).slice(0, max);
    const items = await together(ids, 3, async (id) => {
      if (halted()) return null;
      const src = pool.get(id)!;
      step({ text: `Reading “${src.title.slice(0, 80)}”`, found: pool.size, read: docs.size });
      const r = await readSource({ source: src }, src.from.includes("Your link") ? opts.owner ?? "" : "");
      docs.set(id, r.ok ? r.doc : null);
      if (r.ok && src.kind === "web" && r.doc.title && src.title === src.url) src.title = r.doc.title;
      return { source: src, doc: r.ok ? r.doc : null };
    });
    const read = await readAll(user, question, items.filter((x): x is { source: Source; doc: Doc | null } => !!x), s, (n) => { notes.set(sid(n.source), n); step({ text: "Taking notes", read: docs.size, notes: [...notes.values()] }); });
    const relevantNew = read.filter((n) => n.relevant).length;
    rounds.push(relevantNew);
    return relevantNew;
  }

  await screenAndRead(deep ? 10 : 4);
  if (deep) {
    // Round after round: the key reviews' citations both ways, and evidence against, until little new turns up.
    for (let round = 0; round < 4 && !halted(); round++) {
      const total = order().filter((n) => n.relevant).length || 1;
      const keys = order().filter((n) => n.relevant).sort((a, b) => Number(strongKinds.has(b.source.kind)) - Number(strongKinds.has(a.source.kind)) || (b.source.cited ?? 0) - (a.source.cited ?? 0)).slice(0, 2);
      if (round === 0) await search((plan.counter ?? []).map(String).slice(0, 3));
      for (const k of keys) {
        if (halted()) break;
        step({ text: `Following the citations of “${k.source.title.slice(0, 60)}”` });
        add(await follow(k.source, "back", 10).catch(() => []));
        add(await follow(k.source, "forward", 10).catch(() => []));
      }
      await screenAndRead(6);
      // Saturation: two rounds in a row adding under a tenth of what's there.
      if (rounds.length >= 3 && rounds.slice(-2).every((n) => n < Math.max(1, total * 0.1))) break;
    }
  }

  // Retracted? Looked up for every source that would be used.
  const relevant = order().filter((n) => n.relevant);
  step({ text: "Checking for retractions" });
  await together(relevant.filter((n) => n.source.doi && !n.source.retracted).slice(0, 20), 3, async (n) => { if (await retracted(n.source.doi!).catch(() => false)) n.source.retracted = true; });
  const usable = relevant.filter((n) => !n.source.retracted);
  const retractedSeen = [...pool.values()].filter((x) => x.retracted);

  // The brief, from checked notes only.
  step({ text: "Writing it up" });
  const label = new Map(usable.map((n, i) => [`S${i + 1}`, n]));
  const notesText = [...label].map(([l, n]) => `${l}: “${n.source.title}” (${n.source.kind}${n.source.year ? `, ${n.source.year}` : ""}${n.source.venue ? `, ${n.source.venue}` : ""}; read ${n.read === "full" ? "in full" : "abstract only"})\n  design: ${n.design ?? "?"}; sample: ${n.sample ?? "?"}; fits the teacher's students: ${n.fits ?? "?"}${n.via ? `; reports another study: ${n.via}` : ""}\n  finding: ${n.finding ?? ""}${n.effect ? `\n  effect: ${n.effect}` : ""}${n.limits ? `\n  limits: ${n.limits}` : ""}\n  quotes:\n${n.quotes.map((q) => `   - “${q.text}”`).join("\n")}`).join("\n\n");
  const syn = usable.length ? json<{ answer?: string; findings?: { text?: string; who?: string; cites?: { note?: string; quote?: string }[]; calc?: Finding["calc"] }[]; disagreements?: { question?: string; sides?: { label?: string; text?: string; cites?: { note?: string; quote?: string }[] }[] }[]; forClass?: string; gaps?: string[] }>((await askAs(user, "judge", SYNTH, `The teacher's question: ${question}\nAim for ${deep ? "5 to 10 findings (a literature review)" : "2 to 4 findings"}.${plan.audience ? `\nTheir students: ${plan.audience}` : ""}\n\nNotes:\n${notesText}${retractedSeen.length ? `\n\nRetracted (never evidence; mention if the teacher might have heard of it): ${retractedSeen.map((x) => `“${x.title}”`).join("; ")}` : ""}`, s)).text) : null;

  const toCites = (cs?: { note?: string; quote?: string }[]): BriefCite[] => (cs ?? []).flatMap((c) => { const n = label.get(String(c.note)); return n && c.quote ? [{ source: sid(n.source), quote: String(c.quote), page: 0, around: "" }] : []; });
  const sources = new Map(usable.map((n) => [sid(n.source), n.source]));
  const parts = new Map<string, Part[]>(usable.map((n) => [sid(n.source), docs.get(sid(n.source))?.parts ?? (n.source.abstract ? [{ n: 1, text: n.source.abstract }] : [])]));
  const removed: Brief["removed"] = [];
  const check = async (fs: Finding[]) => { const a = checkFindings(fs, sources, parts); removed.push(...a.failed); if (!a.kept.length) return []; const b = await supportCheck(user, a.kept, s); removed.push(...b.failed); return b.kept; };
  step({ text: "Checking every quote and number" });
  const drafted = (syn?.findings ?? []).map((f) => ({ text: String(f.text ?? "").trim(), ...(f.who ? { who: String(f.who).trim().slice(0, 200) } : {}), cites: toCites(f.cites), ...(f.calc ? { calc: f.calc } : {}) })).filter((f) => f.text);
  const findings = await check(drafted);
  // What the checks took out goes back once, with why, to be said again with only what its quotes say (the quotes the
  // same, so it can't reach for new ones). Checked again like the rest; what still fails stays out.
  const out = drafted.filter((f) => !findings.some((k) => k.text === f.text) && f.cites.length);
  if (out.length && !halted()) {
    const noteOf = new Map([...label].map(([l, n]) => [sid(n.source), l]));
    const why = new Map(removed.map((r) => [r.text, r.why]));
    const fix = json<{ findings?: { text?: string; who?: string; cites?: { note?: string; quote?: string }[] }[] }>((await askAs(user, "judge", FIX, out.map((f, k) => `${k + 1}. ${f.text}\n   taken out because: ${why.get(f.text) ?? "it says more than its quotes"}\n   its quotes: ${f.cites.map((c) => `${noteOf.get(c.source)}: “${c.quote}”`).join(" | ")}`).join("\n"), s)).text);
    const again = (fix?.findings ?? []).map((f) => ({ text: String(f.text ?? "").trim(), ...(f.who ? { who: String(f.who).trim().slice(0, 200) } : {}), cites: toCites(f.cites).filter((c) => out.some((o) => o.cites.some((x) => x.source === c.source && x.quote === c.quote))) })).filter((f) => f.text && f.cites.length);
    if (again.length) findings.push(...await check(again));
  }
  // (T5) A finding is one to three short sentences, at most 45 words: a longer one is said again, shorter, from the
  // same quotes, and checked again (each on its own, so one that fails can't put another in its place). If it still
  // can't be said short, it goes when two others carry the brief, and stays (it passed its checks) when they don't.
  const isLong = (t: string) => t.split(/\s+/).length > 45 || t.split(/(?<=[.!?])\s+(?=[A-Z])/).length > 3;
  const noteOfL = new Map([...label].map(([l, n]) => [sid(n.source), l]));
  for (const f of findings.filter((x) => isLong(x.text))) {
    if (halted()) break;
    const fix = json<{ findings?: { text?: string; who?: string; cites?: { note?: string; quote?: string }[] }[] }>((await askAs(user, "judge", FIX, `1. ${f.text}\n   taken out because: too long; say it in at most three short sentences, 45 words (keep only what matters most to a teacher)\n   its quotes: ${f.cites.map((c) => `${noteOfL.get(c.source)}: “${c.quote}”`).join(" | ")}`, s)).text);
    const cand = (fix?.findings ?? []).slice(0, 1).map((x) => ({ text: String(x.text ?? "").trim(), ...(x.who ? { who: String(x.who).trim().slice(0, 200) } : {}), cites: toCites(x.cites).filter((c) => f.cites.some((y) => y.source === c.source)) })).filter((x) => x.text && x.cites.length && !isLong(x.text));
    const s2 = cand.length ? (await check(cand))[0] : undefined;
    if (s2) findings[findings.indexOf(f)] = { ...s2, ...(f.who && !s2.who ? { who: f.who } : {}) };
    else if (findings.length > 2) { findings.splice(findings.indexOf(f), 1); removed.push({ text: f.text, why: "too long, and it couldn't be said shorter from its quotes" }); }
  }
  const disagreements: Brief["disagreements"] = [];
  for (const d of syn?.disagreements ?? []) {
    const sides: Side[] = [];
    for (const x of d.sides ?? []) { const [ok] = await check([{ text: String(x.text ?? ""), cites: toCites(x.cites) }]); if (ok) sides.push({ label: String(x.label ?? "").slice(0, 60), text: ok.text, cites: ok.cites }); }
    if (sides.length >= 2) disagreements.push({ question: String(d.question ?? "").slice(0, 300), sides });
  }
  const usedIds = new Set([...findings, ...disagreements.flatMap((d) => d.sides)].flatMap((f) => f.cites.map((c) => c.source)));
  const used = usable.filter((n) => usedIds.has(sid(n.source)));
  // (How sure counts only sources that test the question itself: two studies near it don't make "moderate".)
  const direct = Array.isArray((syn as { direct?: unknown } | null)?.direct) ? new Set(((syn as { direct: unknown[] }).direct).map(String).map((l) => label.get(l)).filter(Boolean)) : null;
  const near = direct ? used.filter((n) => !direct.has(n)) : [];
  // (Disputed when the sides weigh about the same: one small study against two meta-analyses is reported as it is,
  // both sides, but doesn't make the whole answer "disputed". A review weighs three studies.)
  const weigh = (sd: Side) => [...new Set(sd.cites.map((c) => c.source))].reduce((w, id) => { const n = used.find((x) => sid(x.source) === id); return w + (n && strongKinds.has(n.source.kind) ? 3 : 1); }, 0);
  const disputed = disagreements.some((d) => { const w = d.sides.map(weigh); return Math.min(...w) * 3 > Math.max(...w); });
  const conf0 = confidenceOf(direct ? used.filter((n) => direct.has(n)) : used, disputed);
  const conf = near.length && (conf0.confidence === "insufficient" || conf0.confidence === "weak") && used.length ? { confidence: conf0.confidence, why: `${conf0.why} ${near.length === 1 ? "One other source is" : `${near.length} other sources are`} about something near it, not the question itself.` } : conf0;
  const gaps = [...(syn?.gaps ?? []).map(String).slice(0, 6)];
  if (failed.size) gaps.push(`Couldn't search: ${[...failed].join(", ")} (it didn't answer). The rest was searched.`);
  const skimmed = used.filter((n) => n.read === "abstract").length;
  if (skimmed) gaps.push(`${skimmed} of the sources used could only be read as an abstract (no open full text).`);
  let answer = findings.length ? String(syn?.answer ?? "").trim() : "I couldn't find evidence I could check for this.";
  // (T5) The answer is one short sentence: a long one is shortened, with nothing added.
  if (findings.length && answer.split(/\s+/).length > 25 && !halted()) {
    const short = json<{ answer?: string }>((await askAs(user, "judge", `Shorten this answer to one plain sentence of at most 20 words, keeping its meaning and how sure it is; add nothing. JSON only: {"answer": "…"}`, answer, s)).text)?.answer?.trim();
    if (short && short.split(/\s+/).length <= 25) answer = short;
  }
  return {
    id: `rb-${crypto.randomBytes(5).toString("hex")}`, question, depth: opts.depth, at: Date.now(), answer, ...conf,
    findings, disagreements, forClass: findings.length ? String(syn?.forClass ?? "").trim() || undefined : undefined, gaps,
    sources: [...used.map((n) => n.source), ...retractedSeen.slice(0, 3)],
    searched: { where: [...where, ...(useWeb ? ["web"] : [])], queries: asked, failed: [...failed], rounds: rounds.length, found: pool.size, read: [...docs.values()].filter(Boolean).length, full: [...docs.values()].filter((x) => x?.full).length, used: used.length },
    removed, spend: { usd: Math.round(s.usd * 100) / 100, tokens: s.tokens },
  };
}
