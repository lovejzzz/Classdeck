// Olive v0.25 (⑩, after Hermes Agent's A/B evals): two runs of the same bank side by side — Olive before a change (A)
// and after it (B), each run by olive-v03-eval.mts (A from a checkout of the commit before, B from this one) and
// judged by olive-v03-judge.mts. Says, for each: pass / partial / fail / untrue, and the median tokens read+written,
// steps and seconds per task, and lists the tasks whose verdict moved. Local CLI timeouts are counted apart.
//   npx tsx tests/olive-ab.mts <A run.json> <A judged.json> <B run.json> <B judged.json>
import fs from "node:fs";

type Turn = { line?: { tokens?: number; steps?: unknown[]; took?: number } };
type Run = { id: string; ms: number; error?: string; turns: Turn[] };
type Judged = { id: string; verdict: string; untrue: boolean; why: string };
const [, , ra, ja, rb, jb] = process.argv;
if (!jb) { console.error("Give: A run, A judged, B run, B judged"); process.exit(1); }
const read = <T,>(f: string) => JSON.parse(fs.readFileSync(f, "utf8")) as T;
const median = (xs: number[]) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const timedOut = (r?: Run) => !!r && (/didn’t answer in time|didn't answer in time/.test(r.error ?? "") || r.turns.some((t) => /didn’t answer in time/.test(JSON.stringify(t))));

function arm(runFile: string, judgedFile: string) {
  const runs = read<Run[]>(runFile), judged = read<Judged[]>(judgedFile);
  const by = new Map(runs.map((r) => [r.id, r]));
  const n = (v: string) => judged.filter((j) => j.verdict === v && !timedOut(by.get(j.id))).length;
  return {
    by, judged: new Map(judged.map((j) => [j.id, j])),
    row: {
      pass: n("pass"), partial: n("partial"), fail: n("fail"), untrue: judged.filter((j) => j.untrue).length,
      timeouts: runs.filter(timedOut).length,
      tokens: median(runs.map((r) => r.turns.reduce((t, x) => t + (x.line?.tokens ?? 0), 0))),
      steps: median(runs.map((r) => r.turns.reduce((t, x) => t + (x.line?.steps?.length ?? 0), 0))),
      seconds: Math.round(median(runs.map((r) => r.ms)) / 1000),
    },
  };
}
const A = arm(ra, ja), B = arm(rb, jb);
console.log("\n         pass partial fail untrue timeouts  tokens(median) steps  seconds");
for (const [k, x] of [["A before", A.row], ["B after ", B.row]] as const) console.log(`${k}  ${String(x.pass).padStart(4)} ${String(x.partial).padStart(7)} ${String(x.fail).padStart(4)} ${String(x.untrue).padStart(6)} ${String(x.timeouts).padStart(8)}  ${String(x.tokens).padStart(14)} ${String(x.steps).padStart(5)} ${String(x.seconds).padStart(8)}`);
const rank: Record<string, number> = { pass: 2, partial: 1, fail: 0, error: -1 };
const moved = [...B.judged.values()].filter((b) => { const a = A.judged.get(b.id); return a && (a.verdict !== b.verdict || a.untrue !== b.untrue); })
  .sort((x, y) => (rank[x.verdict] - rank[A.judged.get(x.id)!.verdict]) - (rank[y.verdict] - rank[A.judged.get(y.id)!.verdict]));
console.log(`\n${moved.length} tasks moved:`);
for (const b of moved) { const a = A.judged.get(b.id)!; console.log(`  ${b.id}: ${a.verdict}${a.untrue ? "+untrue" : ""} → ${b.verdict}${b.untrue ? "+untrue" : ""}${timedOut(B.by.get(b.id)) ? " (B timed out)" : ""} — ${b.why.slice(0, 200)}`); }
