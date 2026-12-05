// Olive v0.1 (B4 min, N1): her laptop's walk-through. A week with problems planted in it is walked by three test
// students in a hidden copy: what they run into is found (a wrong answer with nothing after it, a discussion asking for
// more replies than there are classmates, a card that takes longer than it says, a due date before its lesson's day),
// the copy is never listed, never touches the real course or its students, and is cleared away after; the result
// reaches the Inbox; the teacher can pause, speed up and skip. Runs in a throwaway folder:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-laptop.test.ts)
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { cleanCard } from "../lib/cleancard";
import { assistantsOf } from "../lib/assistants";
import { jobsOf, startWalk, steer } from "../lib/laptop";
import { runTool } from "../lib/assistanttools";
import type { Module } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 600)}`); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const d = db();
  d.users["u-l"] = { id: "u-l", email: "l@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now(), labs: ["olive01"] } as never;
  const user = d.users["u-l"];
  const a = assistantsOf(user)[0];
  const long = Array.from({ length: 900 }, (_, i) => `word${i}`).join(" ");
  const c = makeCourse("u-l", "Campfire", [
    { id: "w1", title: "Week 1", date: "2027-01-04", lessons: [{ id: "l1", title: "Fire safety", date: "2027-01-05", branches: {}, modules: [
      cleanCard({ id: "m-read", type: "read", kind: "content", title: "Long read", body: long, minutes: 2, audience: { kind: "all" }, tools: [] } as unknown as Module),
      cleanCard({ id: "m-wood", type: "practice", kind: "choice", title: "Which wood?", body: "", audience: { kind: "all" }, tools: [], questions: [{ id: "q1", text: "Which lights best?", options: ["Wet logs", "Dry twigs"], answer: 1 }] } as unknown as Module),
      cleanCard({ id: "m-talk", type: "wall", kind: "discussion", title: "Campfire stories", body: "Share a memory and reply to five classmates.", audience: { kind: "all" }, tools: [], wall: { replies: 5 } } as unknown as Module),
      cleanCard({ id: "m-rules", type: "submit", kind: "answer", title: "Three fire rules", body: "Write three rules.", due: "2027-01-03", audience: { kind: "all" }, tools: [] } as unknown as Module),
    ] }] },
    { id: "w2", title: "Week 2", lessons: [{ id: "l2", title: "Knots", branches: {}, modules: [cleanCard({ id: "m-knot", type: "submit", kind: "answer", title: "Tie a knot", body: "Tie one.", audience: { kind: "all" }, tools: [] } as unknown as Module)] }] },
  ] as never);
  c.students = [{ id: "s1", name: "Omar Haddad" } as never, { id: "s2", name: "Sam Okafor" } as never];
  const before = JSON.stringify(c);

  const j = startWalk(user, a.name, c.id, ["w1"]);
  check("a walk of the week's cards, as three test students marked as hers", j.path.length === 4 && j.students.every((s) => /^Test · .+ \(Olive\)$/.test(s.name)), { path: j.path.map((x) => x.title), st: j.students.map((s) => s.name) });
  // While it runs: the copy is never in the teacher's lists.
  let sawSandbox = false, listed = false;
  for (let i = 0; i < 200 && j.state === "running"; i++) {
    await wait(100);
    if (j.sandbox && d.courses[j.sandbox]) {
      sawSandbox = true;
      const list = await runTool(user, "http://x", "list_courses", {});
      if (list.includes(j.sandbox)) listed = true;
    }
    if (i === 5) steer(user.id, j.id, "faster");
  }
  steer(user.id, j.id, "faster"); steer(user.id, j.id, "faster");
  for (let i = 0; i < 600 && j.state === "running"; i++) await wait(100);
  if (process.env.DEBUG_LAP) console.log("DEBUG", JSON.stringify({ students: j.students, events: j.events.slice(0, 12) }, null, 1));
  check("it ran to the end", j.state === "done", { state: j.state, error: j.error, steps: j.steps });
  check("it worked in a copy of its own…", sawSandbox, j.events.slice(0, 3));
  check("…that was never in the teacher's course list", !listed);
  check("…and is cleared away after", !j.sandbox && !Object.values(d.courses).some((x) => x.sandbox), Object.values(d.courses).filter((x) => x.sandbox).map((x) => x.id));
  check("the real course is untouched (cards, students, nothing added)", JSON.stringify(d.courses[c.id]) === before);
  check("no test student ever in the real course", !d.courses[c.id].students.some((s) => /Olive/.test(s.name)) && !Object.keys(d.progress[c.id] ?? {}).some((k) => !["s1", "s2"].includes(k)));
  const kinds = new Set(j.snags.map((s) => s.kind));
  check("found: a wrong answer with nothing after it", kinds.has("no-help") || kinds.has("stuck"), j.snags);
  check("found: a discussion asking for more replies than there are classmates", kinds.has("talk"), j.snags);
  check("found: a card that takes longer than it says", kinds.has("time"), j.snags);
  check("found: a due date before its lesson's day", kinds.has("due"), j.snags);
  check("every snag says what to do about it", j.snags.every((s) => s.fix.length > 10));
  check("“nothing helps a wrong answer” is an idea, not a thing to fix", j.snags.filter((s) => s.kind === "no-help").every((s) => s.idea) && !/\bno-help\b/.test(j.result ?? ""), j.snags.filter((s) => s.kind === "no-help"));
  check("one card isn't both stuck and without help", !j.snags.some((s) => s.kind === "stuck" && j.snags.some((t) => t.kind === "no-help" && t.card === s.card)));
  const lanes = new Set(j.events.map((e) => e.who));
  check("each test student has their lane of events", ["ava", "ben", "kai"].every((k) => lanes.has(k)), [...lanes]);
  check("Kai answered wrong on purpose", j.events.some((e) => e.who === "kai" && e.kind === "wrong"), j.events.filter((e) => e.who === "kai"));
  check("time moves along each lane", j.events.filter((e) => e.who === "ava").at(-1)!.at > 0);
  const line = a.chat.at(-1) as unknown as { job?: string; laptop?: string; text: string };
  check("the result came to the Inbox, as her line, new", line?.laptop === j.id && /Walk-through of Week 1/.test(line.job ?? "") && (a.unread ?? 0) > 0, line);
  check("it says the copy and test students are gone", /cleared away/.test(line.text));

  // —— Skipping a card, from the Inbox ——
  const j2 = startWalk(user, a.name, c.id, ["l1"]);
  steer(user.id, j2.id, "skip", "Campfire stories");
  for (let i = 0; i < 4; i++) steer(user.id, j2.id, "faster");
  for (let i = 0; i < 600 && j2.state === "running"; i++) await wait(100);
  check("a skipped card isn't walked", !j2.events.some((e) => e.card === "m-talk" && e.who === "ava") && j2.events.some((e) => e.kind === "teacher" && /skip/.test(e.text)), j2.events.filter((e) => e.card === "m-talk"));

  // —— Cancel: stops, and clears away at once ——
  const j3 = startWalk(user, a.name, c.id, ["w1"]);
  await wait(150);
  steer(user.id, j3.id, "cancel");
  await wait(600);
  check("cancelled: stopped and its copy cleared", j3.state === "cancelled" && !Object.values(d.courses).some((x) => x.sandbox?.job === j3.id), { state: j3.state });
  check("the laptop keeps its jobs", jobsOf(user.id).length === 3);

  // —— A restart midway: it goes on from the card it got to ——
  const j4 = startWalk(user, a.name, c.id, ["w1"]);
  for (let i = 0; i < 4; i++) steer(user.id, j4.id, "faster");
  for (let i = 0; i < 400 && j4.at < 2 && j4.state === "running"; i++) await wait(25);
  steer(user.id, j4.id, "pause");
  await wait(400);
  const at = j4.at, seen = j4.events.length;
  // (As a restart leaves it: marked running, nothing running it.)
  j4.state = "running";
  const { resumeLaptop } = await import("../lib/laptop");
  resumeLaptop();
  for (let i = 0; i < 600 && j4.state === "running"; i++) await wait(100);
  check("after a restart it went on from where it was, to the end", at >= 1 && (j4.state as string) === "done" && j4.events.length > seen && j4.events.filter((e) => e.kind === "open" && e.card === j4.path[0].id).length === 3, { at, state: j4.state, firstOpens: j4.events.filter((e) => e.kind === "open" && e.card === j4.path[0].id).length });

  console.log(`\n${passed} passed${failures.length ? `, ${failures.length} failed:\n${failures.map((f) => `  ✗ ${f}`).join("\n")}` : ""}`);
  process.exit(failures.length ? 1 : 0);
}
main();
