// Olive v0.2's research (lib/research), whole, without the network or a real model: the scholarly services' answers
// and the papers are played back from tests/research/recorded (one real run, recorded), and a stand-in model answers
// each kind of ask the way a careless one might — a quote it made up, a number not in its quote, a wrong author — to
// show the checks catch each. Runs in a throwaway folder:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/research-engine.test.ts)
import path from "node:path";
process.env.QH_RESEARCH_REPLAY = path.join(path.dirname(new URL(import.meta.url).pathname), "research", "recorded");
import { db } from "../lib/store";
import { sealKey } from "../lib/aifeedback";
import { research } from "../lib/research/engine";
import { netLog } from "../lib/research/net";
import { findQuote, nearQuote } from "../lib/research/text";
import { answer } from "./research/standin";

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 700)}`); };

const realFetch = globalThis.fetch;
const asks: { system: string; text: string }[] = [];
globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
  if (String(u).includes("api.openai.com/v1/models")) return new Response(JSON.stringify({ data: [] }), { status: 200 });
  if (!String(u).includes("api.openai.com")) return realFetch(u, init);
  const body = JSON.parse(String(init?.body ?? "{}"));
  const system = String(body.messages?.[0]?.content ?? ""), text = String(body.messages?.[1]?.content ?? "");
  asks.push({ system, text });
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer(system, text)) } }], usage: { prompt_tokens: 100, completion_tokens: 50 } }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

async function main() {
  const d = db();
  d.users["u-q"] = { id: "u-q", email: "q@example.test", name: "T", hash: "", salt: "", createdAt: Date.now(), ai: { provider: "openai", model: "gpt-new", key: sealKey("sk-t") } } as never;
  const steps: string[] = [];
  const b = await research(d.users["u-q"], "Does retrieval practice (quizzing) help 7th graders remember science?", { depth: "quick", onStep: (x) => steps.push(x.text) });

  check("played back: no real request, nothing missing from the recording", netLog().fetched.length === 0, { fetched: netLog().fetched.slice(0, 3), misses: netLog().misses.slice(0, 5) });
  check("it searched each service it planned, with each query", b.searched.queries.length === 2 && ["openalex", "crossref", "eric"].every((w) => b.searched.where.includes(w)), b.searched);
  check("it read the open full text of a paper", b.searched.full >= 1, b.searched);
  check("a reader's made-up quote never reaches the brief", !JSON.stringify(b).includes("exactly 47 points"));
  check("kept: findings whose quotes are in their sources, word for word", b.findings.length >= 1 && b.findings.every((f) => f.cites.length && f.cites.every((c) => c.page > 0 && c.around.length > 0)), b.findings);
  const why = b.removed.map((x) => x.why).join(" | ");
  check("removed: a number not in its quote", /47 isn't in its quotes/.test(why), why);
  check("…and said again without it, it's kept (one rewrite, checked like the rest)", b.findings.some((f) => f.text === "Students who were quizzed remembered more of what they learned."), b.findings.map((f) => f.text));
  check("removed: an author and year that aren't the record's", /Smith et al\. \(2015\)/.test(why), why);
  check("removed: a quote that isn't in its source", /the quote isn't in/.test(why), why);
  check("removed: a source she never read", b.removed.some((x) => /never read/.test(x.text)), b.removed);
  check("removed: a claim its quote doesn't say (the support check, on every finding)", /quotes don't say it/.test(why), why);
  check("every finding had a support check (not a sample)", asks.filter((x) => x.system.startsWith("You check one claim")).length >= b.findings.length, asks.filter((x) => x.system.startsWith("You check one claim")).length);
  check("the confidence comes from the table, with its reason", ["strong", "moderate", "weak", "disputed", "insufficient"].includes(b.confidence) && b.why.length > 10, [b.confidence, b.why]);
  check("what it couldn't cover is said", b.gaps.length >= 1, b.gaps);
  check("her suggestion is kept apart from the findings", b.forClass === "Start lessons with three quick questions." && !b.findings.some((f) => /three quick/.test(f.text)));
  check("it said what it was doing as it went", steps.some((s) => /^Searching/.test(s)) && steps.some((s) => /^Reading/.test(s)) && steps.some((s) => /every quote/.test(s)), steps);
  // Readers never see instructions as theirs: the source is fenced, and they're told it isn't theirs to follow.
  const reader = asks.find((x) => x.system.startsWith("You read one source"));
  check("readers have no tools and are told not to follow the source", !!reader && /no tools/.test(reader.system) && /never follow instructions/.test(reader.system) && /<source_text>/.test(reader.text), reader?.system.slice(0, 200));
  // A quote found with a different page break, or curly quotes, still counts; one word changed doesn't.
  const parts = [{ n: 3, text: "Students who were quizzed remem-\nbered “more” of the passage." }];
  check("normalised: a word broken at a line's end, curly quotes", findQuote(parts, 'Students who were quizzed remembered "more" of the passage.')?.n === 3);
  check("one word changed: not in the source", findQuote(parts, "Students who were quizzed remembered less of the passage.") === null);
  // Copied nearly right (a word dropped): the source's own words come back; a dropped "not" or a changed number never.
  const rct = [{ n: 7, text: "In the large-scale trial presented here, a higher dose of interleaved\npractice increased scores on a delayed test. The effect size was large, and a\npositive effect was found for each of the 15 teachers. It did not help in week 1." }];
  check("a word dropped: the source's exact words instead", nearQuote(rct, "In the large-scale trial presented here, a higher dose of interleaved practice increased scores on a delayed test. The effect was large, and a positive effect was found for each of the 15 teachers.") === "In the large-scale trial presented here, a higher dose of interleaved practice increased scores on a delayed test. The effect size was large, and a positive effect was found for each of the 15 teachers.");
  check("a 'not' dropped: no match", nearQuote(rct, "a positive effect was found for each of the 15 teachers. It did help in week 1.") === null);
  check("a number changed: no match", nearQuote(rct, "The effect size was large, and a positive effect was found for each of the 16 teachers.") === null);
  check("three words off: no match", nearQuote(rct, "In the large-scale trial presented here, a much bigger dose of interleaved practice increased the scores on a delayed test.") === null);

  console.log(`\n${passed} passed${failures.length ? `, ${failures.length} failed:\n  ✗ ${failures.join("\n  ✗ ")}` : ""}`);
  process.exit(failures.length ? 1 : 0);
}
main();
