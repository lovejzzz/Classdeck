// Olive v0.1 (M3: B4, B5, B6, N2, N3) against a stand-in AI: a long job is planned first and waits for the teacher's go;
// what the teacher says is taken into the plan; her assistants write the weeks side by side on the lowest-cost model,
// and a week that doesn't pass her check is written again on the teacher's model; each week is one round of her
// changes (on Hold where students would see it). Feedback for all waiting work is drafted by assistants, read together
// for fairness, and sent only when the teacher sends it. A job over its budget pauses. No real keys, nothing sent.
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-pool.test.ts)
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { sealKey } from "../lib/aifeedback";
import { cleanCard } from "../lib/cleancard";
import { assistantsOf } from "../lib/assistants";
import { jobsOf, sendDrafts, startFeedback, startPlan, steer } from "../lib/laptop";
import { changesOf } from "../lib/changes";
import { offers, useFor } from "../lib/pool";
import type { Module, Progress } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 600)}`); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 8000) => { for (let t = 0; t < ms && !f(); t += 50) await wait(50); return f(); };

// The stand-in AI: answers by what it's asked to do (its system words), as the model it was asked on.
const seen: { model: string; system: string; text: string }[] = [];
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  if (u.endsWith("/v1/models")) return new Response(JSON.stringify({ data: [{ id: "gpt-new", created: 1790000000 }, { id: "gpt-new-mini", created: 1790000000 }] }), { status: 200 });
  const body = JSON.parse(String(init?.body ?? "{}"));
  const system = String(body.messages?.[0]?.content ?? ""), text = String(body.messages?.[1]?.content ?? "");
  seen.push({ model: body.model, system, text });
  let out: object | string = { reply: "?" };
  if (/You plan course weeks/.test(system)) out = { sections: ["4.1 What fire needs", "4.2 Choosing wood", "4.3 Knots for camp"], weeks: [{ title: "Week 9 · Fire", from: [0, 1], lessons: [{ title: "What fire needs", goal: "Name the three things", cards: [{ kind: "content", title: "The fire triangle" }, { kind: "choice", title: "Check the triangle" }] }] }, { title: /knots/i.test(text) ? "Week 10 · Knots" : "Week 10 · More fire", from: [2], lessons: [{ title: "Knots", goal: "Tie two", cards: [{ kind: "content", title: "Reef knot" }] }] }] };
  else if (/You write the cards of a course week/.test(system)) {
    const second = /Week 10/.test(text);
    out = second && body.model === "gpt-new-mini" ? "not json at all" : { lessons: [{ title: second ? "Knots" : "What fire needs", goal: "g", cards: [{ kind: "content", title: second ? "Reef knot, step by step" : "The fire triangle", body: "Fuel, heat and air.", minutes: 4 }, { kind: "quiz", title: second ? "Which knot joins two ropes?" : "What does fire need?", body: "Pick one.", questions: [{ text: "Which one?", options: ["A", "B", "C"], answer: 1 }] }] }, ...(second ? [] : [{ title: "Choosing wood", goal: "g", cards: [{ kind: "content", title: "Dry twigs first", body: "Dry wood lights.", minutes: 3 }] }])] };
  }
  else if (/draft a teacher's feedback/.test(system)) out = { verdict: "good", text: `Good work: your three rules are clear. Next, add a reason for rule 2.`, ...(/out of 10 points/.test(system) ? { grade: /Never alone/.test(text) ? 8 : 6 } : {}) };
  // Her check, three drafts to an ask: the first needs a better next step (and a fairer grade); the rest are fine.
  else if (/Check a teacher's drafted feedback on each piece of work/.test(system)) out = { results: [{ verdict: "good", text: "Good work: your rules are clear and safe. Next, add a reason for rule 2, as you did for rule 1.", ...(/grade/.test(system) && /grade 8\/10/.test(text) ? { grade: 7 } : {}) }, ...text.split("\n").filter((l) => /^\d+\. Work:/.test(l)).slice(1).map(() => ({ ok: true }))] };
  const content = typeof out === "string" ? out : JSON.stringify(out);
  return new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 1000, completion_tokens: 200 } }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

const card = (id: string, title: string) => cleanCard({ id, type: "submit", kind: "answer", title, body: "Write three rules.", grade: { by: "points", out: 10 }, audience: { kind: "all" }, tools: [] } as unknown as Module);

async function main() {
  const d = db();
  d.users["u-p"] = { id: "u-p", email: "p@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now(), labs: ["olive01"] } as never;
  const user = d.users["u-p"];
  user.ai = { provider: "openai", model: "gpt-new", key: sealKey("sk-teacher"), tail: "cher" };
  const a = assistantsOf(user)[0];
  const c = makeCourse("u-p", "Camp", [{ id: "w1", title: "Week 8 · Start", lessons: [{ id: "l1", title: "Rules", branches: {}, modules: [card("m-r", "Three fire rules")] }] }] as never);
  c.students = [{ id: "s1", name: "Omar Haddad" } as never, { id: "s2", name: "Sam Okafor" } as never];
  const p = (d.progress[c.id] ??= {});
  (p["s1"] ??= {})["m-r"] = { status: "done", output: "1. Water nearby. 2. Small fire. 3. Never alone.", handedAt: Date.now(), updatedAt: Date.now() } as Progress;
  (p["s2"] ??= {})["m-r"] = { status: "done", output: "Water, small, watch it.", handedAt: Date.now(), updatedAt: Date.now() } as Progress;

  // —— Models: the teacher's for judgement, the lowest-cost one they allow for bulk ——
  const list = await offers(user);
  check("she knows the models the teacher can use", list.some((x) => x.id === "gpt-new" && x.main) && list.some((x) => x.id === "gpt-new-mini"), list);
  check("bulk work goes to the lowest-cost model", (await useFor(user, "bulk"))?.model === "gpt-new-mini");
  check("judgement stays on the teacher's model", (await useFor(user, "judge"))?.model === "gpt-new");
  user.oliveModels = { off: ["gpt-new-mini"] };
  check("a model the teacher turned off isn't used", (await useFor(user, "bulk"))?.model === "gpt-new");
  user.oliveModels = {};

  // —— A long job: a plan first, waiting for the go ——
  const j = startPlan(user, a.name, c.id, "Turn chapter 4 into two weeks", { name: "Chapter 4.txt", text: "4.1 What fire needs. Fuel heat air. 4.2 Choosing wood. Dry twigs. 4.3 Knots for camp. Reef knot." });
  await until(() => j.state === "waiting");
  check("the plan is made first, and it waits for the teacher's go", j.state === "waiting" && j.plan?.length === 2 && !j.plan.some((w) => w.built), { state: j.state, plan: j.plan });
  check("the material's outline is kept, each week bracketing its parts", j.sections?.length === 3 && j.plan![0].from?.join() === "0,1" && j.plan![1].from?.join() === "2");
  check("the plan was made on the teacher's model", seen.some((x) => /You plan course weeks/.test(x.system) && x.model === "gpt-new"));
  check("the plan went to the Inbox, asking for a go", /Here's the plan/.test(a.chat.at(-1)?.text ?? "") && /go/.test(a.chat.at(-1)?.text ?? ""), a.chat.at(-1));
  check("nothing is built before the go", c.weeks.length === 1);
  // What the teacher says goes into the plan.
  steer(user.id, j.id, "note", "make week 10 about knots");
  await until(() => j.noted === 1);
  check("what the teacher said is taken into the plan", j.noted === 1 && j.plan![1].title === "Week 10 · Knots" && seen.some((x) => /make week 10 about knots/.test(x.text)), j.plan?.map((w) => w.title));
  steer(user.id, j.id, "go");
  await until(() => j.state === "done", 15000);
  check("after the go, it's built", j.state === "done", { state: j.state, error: j.error });
  const weeks = d.courses[c.id].weeks.map((w) => w.title);
  check("both weeks are in the course", weeks.includes("Week 9 · Fire") && weeks.includes("Week 10 · Knots"), weeks);
  check("each week was written by an assistant on the lowest-cost model", seen.filter((x) => /You write the cards/.test(x.system) && x.model === "gpt-new-mini").length === 2);
  check("a week that didn't pass her check was written again on the teacher's model", j.assistants![1].state === "redone" && seen.some((x) => /You write the cards/.test(x.system) && /Week 10/.test(x.text) && x.model === "gpt-new"), j.assistants);
  check("what it cost is counted, by model", (j.spent?.byModel["gpt-new-mini"] ?? 0) > 0 && (j.spent?.byModel["gpt-new"] ?? 0) > 0, j.spent);
  check("each week is a round of her changes", changesOf(c.id).filter((x) => x.id.includes(j.id.slice(3))).length === 2);
  const heldCards = (d.held[c.id] ?? []).flatMap((h) => Object.keys(h.cards));
  check("with real students, the new cards wait on Hold for the teacher's Accept", heldCards.length === 5 && d.courses[c.id].weeks.slice(1).every((w) => w.lessons.every((l) => !l.modules.length)), { heldCards, weeks: d.courses[c.id].weeks.slice(1).map((w) => w.lessons.map((l) => l.modules.length)) });
  check("the result names what was made, once", /^Made “Week 9 · Fire”, “Week 10 · Knots”\. [A-Z]/.test(j.result ?? ""), j.result);
  check("the job is named by its weeks", /^Plan: 2 weeks, Week 9 to Week 10/.test(j.title), j.title);
  // Accepting deals each card into its own lesson (not all into the first).
  const { runTool } = await import("../lib/assistanttools");
  const dealt = await runTool(user, "http://x", "deal_cards", { course_id: c.id, unit_ids: (d.held[c.id] ?? []).map((h) => h.id), confirmed: true });
  const shape = d.courses[c.id].weeks.slice(1).map((w) => w.lessons.map((l) => `${l.title}:${l.modules.map((m) => m.title).join("+")}`));
  check("accepted, each card is in its own lesson", JSON.stringify(shape) === JSON.stringify([["What fire needs:The fire triangle+What does fire need?", "Choosing wood:Dry twigs first"], ["Knots:Reef knot, step by step+Which knot joins two ropes?"]]), { dealt, shape });
  const done = a.chat.at(-1) as unknown as { text: string; rounds?: unknown[]; laptop?: string };
  check("the result came to the Inbox, with its rounds to accept", done?.laptop === j.id && (done.rounds?.length ?? 0) === 2 && /wait on Hold/.test(done.text), done);

  // —— Feedback for everything waiting: drafted by assistants, read together, sent only by the teacher ——
  seen.length = 0;
  const f = await startFeedback(user, a.name, c.id);
  await until(() => f.state === "waiting");
  check("a draft for each piece of work waiting", f.drafts?.length === 2 && f.drafts.every((x) => x.text.length > 20), f.drafts);
  check("drafted on the lowest-cost model, read together on the teacher's", seen.filter((x) => /draft a teacher's feedback/.test(x.system) && x.model === "gpt-new-mini").length === 2 && seen.some((x) => /Check a teacher's drafted feedback/.test(x.system) && x.model === "gpt-new"));
  check("each draft is written from the student's own work", seen.some((x) => /draft a teacher's feedback/.test(x.system) && /Never alone/.test(x.text)));
  check("on a graded card each draft has a grade, and reading them together made them fair", f.drafts![0].grade === 7 && f.drafts![1].grade === 6 && f.drafts![0].gradeOf === "/10", f.drafts?.map((x) => [x.grade, x.gradeOf]));
  check("her read-together changed what needed it", /as you did for rule 1/.test(f.drafts![0].text));
  check("nothing is sent yet", !d.progress[c.id]["s1"]["m-r"].review && !d.progress[c.id]["s2"]["m-r"].review);
  await sendDrafts(user.id, f.id);
  check("the grade went with the feedback", (d.progress[c.id]["s1"]["m-r"].review as { grade?: number } | undefined)?.grade === 7 || (d.progress[c.id]["s1"]["m-r"] as { grade?: number }).grade === 7, d.progress[c.id]["s1"]["m-r"]);
  check("sent when the teacher sends", /as you did for rule 1/.test(d.progress[c.id]["s1"]["m-r"].review?.text ?? "") && !!d.progress[c.id]["s2"]["m-r"].review && f.state === "done", d.progress[c.id]["s1"]["m-r"].review);

  // —— Over budget: paused, and said ——
  user.oliveModels = { budget: 0.01 };
  const b = startPlan(user, a.name, c.id, "One more week on knots");
  await until(() => b.state === "waiting");
  b.spent!.usd = 0.5;
  steer(user.id, b.id, "go");
  await until(() => b.state === "paused");
  check("a job over its budget pauses, and says so in the Inbox", b.state === "paused" && /your limit for a job/.test(a.chat.at(-1)?.text ?? ""), { state: b.state, last: a.chat.at(-1)?.text });
  check("the laptop keeps its jobs", jobsOf(user.id).length === 3);

  console.log(`\n${passed} passed${failures.length ? `, ${failures.length} failed:\n${failures.map((x) => `  ✗ ${x}`).join("\n")}` : ""}`);
  process.exit(failures.length ? 1 : 0);
}
main();
