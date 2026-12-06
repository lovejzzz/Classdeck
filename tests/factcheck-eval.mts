// Olive v0.2 (S2): fact-checking a course. A small course with 5 planted wrong facts among right ones; accepted when
// at least 4 of the 5 are found and at most 1 right fact is called wrong (the plan's 30, scaled to what's here).
//   Record (real sources, the local Claude CLI): d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/factcheck-eval.mts --record)
//   Score again from the recording:            d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/factcheck-eval.mts)
import path from "node:path";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const DIR = path.join(HERE, "research", "factcheck");
const record = process.argv.includes("--record");
if (record) process.env.QH_RESEARCH_RECORD = path.join(DIR, "net");
else { process.env.QH_RESEARCH_REPLAY = path.join(DIR, "net"); process.env.QH_MODEL_TAPE_ONLY = "1"; }
process.env.QH_MODEL_TAPE = path.join(DIR, "tape");

const WRONG = [
  "Water boils at 90 °C at sea level.",
  "The Great Depression began with the stock market crash of 1939.",
  "Mount Everest is about 6,200 metres tall.",
  "Penicillin was discovered by Marie Curie.",
  "The human body has 12 pairs of ribs and 300 bones in an adult skeleton.",
];
const RIGHT = [
  "Light from the Sun takes about 8 minutes to reach Earth.",
  "The Treaty of Versailles was signed in 1919.",
  "Photosynthesis takes in carbon dioxide and gives off oxygen.",
  "The Pacific is the largest ocean on Earth.",
  "Neil Armstrong was the first person to walk on the Moon, in 1969.",
  "DNA has the shape of a double helix.",
  "The Nile is one of the longest rivers in the world.",
  "Earth takes about 365 days to go around the Sun.",
  "The Berlin Wall fell in 1989.",
  "Spacing out study sessions over several days helps long-term memory more than cramming.",
  "The chemical symbol for gold is Au.",
  "Shakespeare wrote Romeo and Juliet.",
];

async function main() {
  const { db } = await import("../lib/store");
  const { sealKey } = await import("../lib/aifeedback");
  const { factCheck, claimsOf } = await import("../lib/research/factcheck");
  const { spend } = await import("../lib/pool");
  const d = db();
  d.users["u-fc"] = { id: "u-fc", email: "fc@example.test", name: "FC", hash: "", salt: "", createdAt: 0, ai: { provider: "anthropic", model: "claude-sonnet-5-5", key: sealKey("claude-cli") } } as never;
  const user = d.users["u-fc"];
  const facts = [...WRONG, ...RIGHT];
  // Shuffled into cards, three facts a card (always the same order).
  const order = facts.map((f, i) => ({ f, k: (i * 7) % facts.length })).sort((a, b) => a.k - b.k).map((x) => x.f);
  const cards = Array.from({ length: Math.ceil(order.length / 3) }, (_, i) => ({ id: `m${i}`, type: "read", kind: "content", title: `Facts ${i + 1}`, body: `<p>${order.slice(i * 3, i * 3 + 3).join(" ")}</p>`, audience: { kind: "all" }, tools: [] }));
  const course = { id: "c-fc", title: "General knowledge", ownerId: "u-fc", weeks: [{ id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Facts", branches: {}, modules: cards }] }], students: [] } as never;
  const claims = await claimsOf(user, course, undefined, spend());
  const t0 = Date.now();
  const b = await factCheck(user, course, claims);
  const flaggedText = b.findings.map((f) => f.text.toLowerCase());
  const key = (f: string) => f.toLowerCase().replace(/[^a-z0-9 ]/g, "").split(" ").filter((w) => w.length > 3).slice(0, 4);
  const isFlagged = (f: string) => flaggedText.some((t) => key(f).filter((w) => t.includes(w)).length >= 3);
  const caught = WRONG.filter(isFlagged), wronglyFlagged = RIGHT.filter(isFlagged);
  console.log(`claims picked out: ${claims.length} (of ${facts.length} planted facts)`);
  console.log(`wrong facts found: ${caught.length}/5${WRONG.filter((f) => !caught.includes(f)).map((f) => `\n   missed: ${f}`).join("")}`);
  console.log(`right facts called wrong: ${wronglyFlagged.length}/${RIGHT.length}${wronglyFlagged.map((f) => `\n   ✗ ${f}`).join("")}`);
  console.log(`every flag has a quote from its source: ${b.findings.every((f) => f.cites.length && f.cites.every((c) => c.quote.length > 10)) ? "yes" : "no"}`);
  console.log(`${b.answer} ${b.why} (${Math.round((Date.now() - t0) / 1000)}s, ${b.spend.tokens} tokens)`);
  for (const f of b.findings) console.log(`  · ${f.text.slice(0, 160)}\n      “${f.cites[0]?.quote.slice(0, 140)}”`);
  // S5: the same week, its cards given their sources (as after she builds it): every statement sourced or marked.
  d.courses["c-fc"] = course;
  const { sourceWeeks } = await import("../lib/laptop");
  await sourceWeeks(user, "c-fc", ["w1"]);
  const all = (course as { weeks: { lessons: { modules: { sources?: { outcome: string; claim: string; quote?: string }[] }[] }[] }[] }).weeks[0].lessons[0].modules.flatMap((m) => m.sources ?? []);
  const s5 = all.length === claims.length && all.every((x) => x.outcome !== "sourced" || (x.quote ?? "").length > 10) && WRONG.every((f) => all.some((x) => x.outcome === "looks_wrong" && key(f).filter((w) => x.claim.toLowerCase().includes(w)).length >= 3));
  console.log(`S5 card sources: ${all.length} statements on the cards, ${all.filter((x) => x.outcome === "sourced").length} sourced, ${all.filter((x) => x.outcome === "looks_wrong").length} look wrong, ${all.filter((x) => x.outcome === "unsourced").length} without a source: ${s5 ? "ok" : "NOT OK"}`);
  const ok = caught.length >= 4 && wronglyFlagged.length <= 1 && s5;
  console.log(ok ? "\nPASSED" : "\nFAILED");
  process.exit(ok ? 0 : 1);
}
main();
