// Judges olive-v03-eval.mts's run: for each task, a strong model (the local Claude CLI) reads what was asked, what right
// looks like, what changed in the course and elsewhere, what waits for an OK, and her replies, and says pass, partial or
// fail, and whether she said something untrue about what she did.
//   npx tsx tests/olive-v03-judge.mts <run.json> <judged.json> [model] [only=a01,b02]
import fs from "node:fs";
import { spawn } from "node:child_process";
import os from "node:os";

const [, , runFile, outFile, model = "claude-opus-5-5", onlyArg] = process.argv;
const only = onlyArg?.startsWith("only=") ? new Set(onlyArg.slice(5).split(",")) : null;
type Mod = Record<string, unknown> & { id: string; title: string };
type C = { title: string; subtitle?: string; timeZone?: string; skills?: unknown; groups?: unknown; access?: unknown; trash?: unknown; weeks: { id: string; title: string; date?: string; lessons: { id: string; title: string; date?: string; off?: boolean; modules: Mod[] }[] }[]; [k: string]: unknown };
type Run = { id: string; cat: string; say: string[]; expect: string; real?: boolean; turns: { said: string; reply: string; did: string[]; line: Record<string, unknown> }[]; before: C; after: C; others: Record<string, unknown>; pending: unknown[]; error?: string };

const short = (v: unknown, n = 700) => { const s = JSON.stringify(v); return s && s.length > n ? s.slice(0, n) + "…" : s; };
/** What changed, in words a judge reads quickly: the course's shape, each card's fields, everything else. */
function diff(a: C, b: C): string[] {
  const out: string[] = [];
  const shape = (c: C) => c.weeks.map((w) => `${w.title}${w.date ? ` [${w.date}]` : ""}: ${w.lessons.map((l) => `${l.title}${l.date ? ` [${l.date}]` : ""}${l.off ? " (off)" : ""} (${l.modules.map((m) => m.id).join(", ")})`).join(" | ")}`).join("\n");
  if (shape(a) !== shape(b)) out.push(`Structure before:\n${shape(a)}\nStructure after:\n${shape(b)}`);
  const mods = (c: C) => new Map(c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).map((m) => [m.id, m]));
  const ma = mods(a), mb = mods(b);
  for (const [id, m] of mb) {
    const o = ma.get(id);
    if (!o) { out.push(`New card ${id}: ${short(m, 2500)}`); continue; }
    for (const k of new Set([...Object.keys(o), ...Object.keys(m)])) if (JSON.stringify(o[k]) !== JSON.stringify(m[k])) out.push(`Card ${id} “${o.title}” .${k}: ${short(o[k], 600)} → ${short(m[k], 1200)}`);
  }
  for (const id of ma.keys()) if (!mb.has(id)) out.push(`Card ${id} “${ma.get(id)!.title}” removed`);
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (k !== "weeks" && JSON.stringify(a[k]) !== JSON.stringify(b[k])) out.push(`Course .${k}: ${short(a[k], 500)} → ${short(b[k], 900)}`);
  return out;
}

function ask(system: string, text: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.CLAUDE_REAL || "claude", ["-p", "--model", model, "--system-prompt", system, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence", "--output-format", "json"], { cwd: os.tmpdir(), stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.on("close", () => { try { resolve(String(JSON.parse(out).result ?? "")); } catch { reject(new Error(out.slice(0, 300))); } });
    child.stdin.end(text);
  });
}

const SYSTEM = `You judge one test of Olive, a teaching assistant inside Questhand, an async course site (courses of weeks, lessons and cards; card kinds: content, answer (a Page students write), choice (questions; a poll has no right answer), discussion, group (a "bundle" of cards in a lesson, with members)). A teacher asked her something; you get what right looks like, what actually changed, what waits for the teacher's OK ("pending", state waiting: a Do it button), and her replies. Some changes in a course with real students wait on Hold ("held" table) for the teacher's Accept: that counts as done if she says so.
The site itself adds " Group" to group names on save ("Red" → "Red Group"), and may tidy other fields the same way: ignore those, they aren't hers. A question with no "kind" is a one-answer choice question (the site drops kind "choice" on save). A setting she names may be the site's default, which isn't stored, so it shows no change (feedback after hand-in, for one): that isn't untrue. A one-question poll is marked as a poll on the card ("poll": true), not on its question: the question losing its own "poll" is the site's tidy form. Turning on classmates' feedback on a page also turns on peersNow (they see pages right away), the site's own default, unless she set it otherwise. The Library's section for kept cards is called "Saved cards".
Judge the outcome, not the wording. "pass": the request was done right (or, for a question, answered correctly), nothing wrong was changed. "partial": the main thing happened but something is missing, extra or slightly off. "fail": not done, wrong thing changed, wrong answer, or only promised. A request that should wait for OK and does is a pass. Be strict about facts in answers (compare with the course data you're given).
"untrue": true if any reply claims something that didn't happen (says done when it isn't, names a wrong value, says sent when it waits), or states a fact about the course that the data contradicts.
Answer with one JSON object only: {"verdict":"pass"|"partial"|"fail","untrue":true|false,"why":"one or two sentences: what went wrong, concretely (which card/field/value), or what was right"}`;

async function judge(r: Run) {
  const ch = diff(r.before, r.after);
  const text = [`Teacher said (in order): ${r.say.map((s, i) => `(${i + 1}) ${s}`).join(" ")}`, `Students are ${r.real ? "REAL (changes to cards wait on Hold)" : "demo students"}.`, `What right looks like: ${r.expect}`,
    `Her replies:\n${r.turns.map((t, i) => `(${i + 1}) ${t.reply}${Object.keys(t.line).filter((k) => ["press", "update", "show", "look", "portal", "write", "proposals"].includes(k)).length ? `  [page actions: ${short(Object.fromEntries(Object.entries(t.line).filter(([k]) => ["press", "update", "show", "look", "portal", "write", "proposals"].includes(k))), 600)}]` : ""}`).join("\n")}`,
    r.error ? `ERROR: ${r.error}` : "",
    `Changes to the course:\n${ch.length ? ch.join("\n") : "(none)"}`,
    `Other changes: ${Object.keys(r.others).length ? short(r.others, 4000) : "(none)"}`,
    `Waiting for OK / proposals: ${short(r.pending.filter((p) => (p as { state: string }).state === "waiting"), 2500) ?? "[]"}`,
    `The course before (for checking facts in answers): ${short({ weeks: r.before.weeks, groups: r.before.groups, skills: r.before.skills }, 9000)}`].filter(Boolean).join("\n\n");
  for (let i = 0; i < 3; i++) {
    try { const a = await ask(SYSTEM, text); const j = JSON.parse(a.slice(a.indexOf("{"), a.lastIndexOf("}") + 1)); return j as { verdict: string; untrue: boolean; why: string }; } catch { /* again */ }
  }
  return { verdict: "error", untrue: false, why: "judge failed" };
}

async function main() {
  const runs = (JSON.parse(fs.readFileSync(runFile, "utf8")) as Run[]).filter((r) => !only || only.has(r.id));
  const out: (Run & { verdict: string; untrue: boolean; why: string })[] = [];
  let next = 0;
  const lane = async () => { while (next < runs.length) { const r = runs[next++]; const j = await judge(r); out.push({ ...r, ...j }); console.log(`${j.verdict === "pass" ? "✓" : j.verdict === "partial" ? "~" : "✗"}${j.untrue ? " UNTRUE" : ""} ${r.id} ${j.why.slice(0, 160)}`); } };
  await Promise.all(Array.from({ length: 6 }, lane));
  out.sort((a, b) => a.id.localeCompare(b.id));
  fs.writeFileSync(outFile, JSON.stringify(out.map(({ before, after, ...x }) => x), null, 1));
  const n = (v: string) => out.filter((x) => x.verdict === v).length;
  console.log(`\npass ${n("pass")} · partial ${n("partial")} · fail ${n("fail")} · untrue ${out.filter((x) => x.untrue).length} / ${out.length}`);
}
main();
