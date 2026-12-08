// Judges olive-courses-eval.mts's run: for each teacher, a strong model (the local Claude CLI) reads the whole
// conversation and the course(s) she built, as an experienced teacher of that subject and age, and lists what was done,
// what wasn't, every problem with its evidence, and anything she said that isn't true. Plus checks a script can make.
//   npx tsx tests/olive-courses-judge.mts <run.json> <judged.json> [model]
import fs from "node:fs";
import { spawn } from "node:child_process";
import os from "node:os";

const [, , runFile, outFile, model = "claude-opus-5-5"] = process.argv;
type Q = { id?: string; kind?: string; text?: string; options?: string[]; answer?: number; answerSet?: number[]; explain?: string; poll?: boolean };
type Mod = Record<string, unknown> & { id: string; title: string; kind?: string; body?: string; questions?: Q[]; members?: string[]; minutes?: number; due?: string };
type C = { id: string; title: string; weeks: { id: string; title: string; date?: string; off?: boolean; lessons: { id: string; title: string; date?: string; off?: boolean; goal?: string; modules: Mod[] }[] }[]; students?: { id: string; name: string }[]; groups?: unknown; skills?: unknown; [k: string]: unknown };
type Run = { id: string; who: string; turns: { said: string; reply: string; did: string[]; line: Record<string, unknown>; error?: string }[]; courses: C[]; others: Record<string, unknown>; pending: unknown[] };

/** What a script can see wrong. */
function checks(c: C): string[] {
  const out: string[] = [];
  const all = c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => ({ w, l, m }))));
  const where = (x: { w: { title: string }; l: { title: string }; m: Mod }) => `${x.w.title} › ${x.l.title} › “${x.m.title}”`;
  const titles = new Map<string, number>();
  for (const x of all) {
    const m = x.m;
    titles.set(m.title, (titles.get(m.title) ?? 0) + 1);
    if (m.kind !== "group" && !String(m.body ?? "").trim() && !(m.questions?.length) && !m.video && !m.url) out.push(`empty card: ${where(x)}`);
    if (m.kind !== "group" && !m.minutes) out.push(`no time set: ${where(x)}`);
    for (const q of m.questions ?? []) {
      const kind = q.kind ?? "choice";
      if (m.poll || q.poll || kind === "open" || kind === "order") continue;
      if (kind === "choice" && (q.answer == null || q.answer < 0 || q.answer >= (q.options?.length ?? 0))) out.push(`choice question with no valid right answer: ${where(x)} — ${q.text}`);
      if (kind === "multi" && !q.answerSet?.length) out.push(`pick-all question with no right answers: ${where(x)} — ${q.text}`);
      if ((q.options?.length ?? 0) && new Set(q.options).size !== q.options!.length) out.push(`repeated options: ${where(x)} — ${q.text}`);
    }
    for (const id of m.members ?? []) if (!all.some((y) => y.m.id === id)) out.push(`bundle member missing: ${where(x)} → ${id}`);
    const urls = String(m.body ?? "").match(/https?:\/\/[^\s)\]]+/g) ?? [];
    if (urls.length) out.push(`links in ${where(x)}: ${urls.join(" ")}`);
    if (m.video) out.push(`video in ${where(x)}: ${JSON.stringify(m.video)}`);
  }
  for (const [t, n] of titles) if (n > 1) out.push(`title used ${n} times: “${t}”`);
  for (const w of c.weeks) { if (!w.date) out.push(`week with no date: ${w.title}`); for (const l of w.lessons) { if (!l.date) out.push(`lesson with no date: ${w.title} › ${l.title}`); if (!l.modules.length) out.push(`empty lesson: ${w.title} › ${l.title}`); } }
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

const SYSTEM = `You review the work of Olive, an AI teaching assistant inside Questhand, an async course site. A course is weeks → lessons → cards. Card kinds: content (a reading: text, video, links), answer (a Page students write and hand in; "writers": each/group; "peers": classmates give feedback; "ai": AI feedback; "criteria": a rubric), choice (questions; "answer" is the right option's index from 0, "answerSet" for pick-all; a poll has none; "open" questions are marked by the teacher), discussion, group (a "bundle": its "members" are other cards' ids in the same lesson). "off" on a week or lesson means kept back from students. Students see each quiz question's options in their own mixed order, so where the right answer sits in the stored list doesn't matter. A card's "criteria" (its rubric, "Done when") is stored as the last line of its body, "Done when: …": that line is the card's criteria, not a missing setting. A plan or job "on her laptop" waits in the teacher's laptop Inbox (listed under laptop jobs), not in the waiting-for-OK list. Dates are YYYY-MM-DD. A teacher talked to her over several turns; you get the conversation (what she said and the actions she took) and the course(s) she built, as stored, plus checks a script made.
Review it twice over: as an experienced teacher of this subject and age group (is it accurate, pitched right, well sequenced, usable as is by real students?), and as the teacher who asked (was each request done, fully and only as asked?). Check facts: every right answer key, every worked example, every citation (author, year, title, venue: say which you're not sure exist), every date against the weekday asked for. Check her replies against the course: anything she said she did that isn't there, or a fact she stated that the data contradicts, is untrue.
Be concrete and strict: quote card titles, question text, values. Don't list style preferences as problems unless a teacher would have to fix them before using the course.
Answer with one JSON object only:
{"score": 1-10 (would this teacher use it as is: 10 = yes, 5 = after a lot of fixing, 1 = no),
 "requests": [{"turn": n, "done": "yes"|"partly"|"no", "note": "what was or wasn't done"}],
 "problems": [{"severity": "high"|"medium"|"low", "where": "week › lesson › card (or turn n)", "what": "the problem, concretely", "kind": "content-error"|"pedagogy"|"request-missed"|"untrue-claim"|"structure"|"settings"|"other"}],
 "untrue": ["each untrue thing she said, with the turn"],
 "good": "one or two sentences on what she did well"}`;

const brief = (c: C) => JSON.stringify(c, (k, v) => (["joinCode", "createdAt", "ownerId", "trash", "access", "cover"].includes(k) ? undefined : v));

async function judge(r: Run) {
  const text = [`The teacher: ${r.who}.`,
    `The conversation:\n${r.turns.map((t, i) => `TURN ${i + 1}\nTeacher: ${t.said}\nOlive: ${t.reply}${t.error ? `\n(ERROR: ${t.error})` : ""}\n(Olive's actions: ${t.did.join("; ").slice(0, 3000) || "none"})`).join("\n\n")}`,
    `Waiting for the teacher's OK: ${JSON.stringify((r.pending as { state: string }[]).filter((p) => p.state === "waiting")).slice(0, 3000)}`,
    `Other data (students' progress, held changes, laptop jobs): ${JSON.stringify(r.others).slice(0, 3000)}`,
    ...r.courses.map((c) => `COURSE ${c.id} as stored:\n${brief(c)}\n\nScript checks:\n${checks(c).join("\n") || "(none)"}`)].join("\n\n");
  for (let i = 0; i < 3; i++) {
    try { const a = await ask(SYSTEM, text); return JSON.parse(a.slice(a.indexOf("{"), a.lastIndexOf("}") + 1)); } catch { /* again */ }
  }
  return { score: 0, error: "judge failed" };
}

async function main() {
  const runs = JSON.parse(fs.readFileSync(runFile, "utf8")) as Run[];
  const out = await Promise.all(runs.map(async (r) => ({ id: r.id, checks: r.courses.map((c) => ({ course: c.title, checks: checks(c) })), ...(await judge(r)) })));
  fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
  for (const o of out) {
    console.log(`\n== ${o.id}: score ${o.score}`);
    for (const p of o.problems ?? []) console.log(`  [${p.severity}] ${p.kind} — ${p.where}: ${p.what}`);
    for (const u of o.untrue ?? []) console.log(`  UNTRUE: ${u}`);
  }
}
main();
