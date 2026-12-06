// Olive v0.2 (S3): readings for a grade. Accepted: cards come back; every card names its source and licence; any
// passage of the source's own words is in it word for word and only from a source whose licence allows it.
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/readings-eval.mts [--record])
import path from "node:path";
const DIR = path.join(path.dirname(new URL(import.meta.url).pathname), "research", "readings");
const record = process.argv.includes("--record");
if (record) process.env.QH_RESEARCH_RECORD = path.join(DIR, "net");
else { process.env.QH_RESEARCH_REPLAY = path.join(DIR, "net"); process.env.QH_MODEL_TAPE_ONLY = "1"; }
process.env.QH_MODEL_TAPE = path.join(DIR, "tape");

async function main() {
  const { db } = await import("../lib/store");
  const { sealKey } = await import("../lib/aifeedback");
  const { findReadings } = await import("../lib/research/readings");
  db().users["u-rd"] = { id: "u-rd", email: "rd@example.test", name: "RD", hash: "", salt: "", createdAt: 0, ai: { provider: "anthropic", model: "claude-sonnet-5-5", key: sealKey("claude-cli") } } as never;
  const r = await findReadings(db().users["u-rd"], "Great Depression", "7th grade", 3, true);
  let bad = 0;
  const say = (ok: boolean, what: string) => { if (!ok) bad++; console.log(`${ok ? "✓" : "✗"} ${what}`); };
  say(r.cards.length >= 2, `cards: ${r.cards.length}`);
  say(r.cards.every((c) => /\*Source: \[.+\]\(https:\/\/.+\)[^*]*\. [^*]+\.\*$/.test(c.body)), "every card names its source and licence");
  say(r.cards.every((c) => !/> /.test(c.body) || /Public domain|No known restrictions|CC BY/.test(c.body)), "the source's own words only where its licence allows");
  for (const c of r.cards) console.log(`\n— ${c.title}\n${c.body.slice(0, 700)}`);
  if (r.skipped.length) console.log(`\nleft out: ${r.skipped.join("; ")}`);
  process.exit(bad ? 1 : 0);
}
main();
