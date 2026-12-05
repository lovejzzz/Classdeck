// Olive v0.1 (M4: N4, N5, N7, B7) against a stand-in AI. A day with no class moves every lesson after it one class
// along (and due dates with them), shown first and done only on a yes. Where most of the class got a question wrong
// the first time is found from its answers, and offered once. Messages to students who are behind, and progress
// reports, are drafted from each student's own numbers and go out only when the teacher sends them (reports never:
// the teacher passes those on). A job stops close to what it may cost and goes on, further, when told. Nothing real.
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-m4.test.ts)
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { sealKey } from "../lib/aifeedback";
import { cleanCard } from "../lib/cleancard";
import { assistantsOf } from "../lib/assistants";
import { runTool } from "../lib/assistanttools";
import { capOf, jobsOf, sendDrafts, startOutreach, startPlan, steer } from "../lib/laptop";
import { shiftFrom, lessonDates } from "../lib/dates";
import { strugglesIn, struggleLine } from "../lib/struggles";
import type { Module, Progress } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 700)}`); };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (f: () => boolean, ms = 8000) => { for (let t = 0; t < ms && !f(); t += 50) await wait(50); return f(); };

const seen: { model: string; system: string; text: string }[] = [];
let planCost = 0;
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  const u = String(url);
  if (u.endsWith("/v1/models")) return new Response(JSON.stringify({ data: [{ id: "gpt-new", created: 1790000000 }, { id: "gpt-new-mini", created: 1790000000 }] }), { status: 200 });
  const body = JSON.parse(String(init?.body ?? "{}"));
  const system = String(body.messages?.[0]?.content ?? ""), text = String(body.messages?.[1]?.content ?? "");
  seen.push({ model: body.model, system, text });
  let out: object = { text: "?" };
  let usage = { prompt_tokens: 500, completion_tokens: 100 };
  if (/message from a teacher to one student/.test(system)) out = { text: `Hi ${/Student: (\w+)/.exec(text)?.[1]}, I noticed ${/“([^”]+)”/.exec(text)?.[1] ?? "a card"} is still open. Could you finish it this week? I'm here if you get stuck.` };
  else if (/progress report on one student/.test(system)) out = { text: `${/Student: (\w+)/.exec(text)?.[1]} has done some of the course so far. ${/past due and not done: ([^;]+)/.exec(text)?.[1] ?? "Nothing is overdue."} A short check-in at home on the next card would help.` };
  else if (/check a teacher's drafted/.test(system)) out = { changes: [] };
  else if (/running summary of a conversation/.test(system)) return new Response(JSON.stringify({ choices: [{ message: { content: `They asked for ${(text.match(/Teacher: (ask \d+)/g) ?? []).length} things; the last was ${(text.match(/ask \d+/g) ?? []).at(-1)}.` } }], usage }), { status: 200, headers: { "Content-Type": "application/json" } });
  else if (/You plan course weeks/.test(system)) { out = { sections: [], weeks: [{ title: "Week 9 · More", lessons: [{ title: "A", cards: [{ kind: "content", title: "One" }] }] }] }; usage = { prompt_tokens: planCost, completion_tokens: 0 }; }
  else if (/You write the cards of a course week/.test(system)) { out = { lessons: [{ title: "A", cards: [{ kind: "content", title: "One", body: "Hi.", minutes: 2 }] }] }; usage = { prompt_tokens: planCost, completion_tokens: 0 }; }
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(out) } }], usage }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

const quiz = (id: string, title: string, due?: string) => cleanCard({ id, type: "practice", kind: "quiz", title, body: "", due, audience: { kind: "all" }, tools: [], questions: [{ id: `${id}-q`, text: "Which is less, 1/3 or 1/4?", options: ["1/3", "1/4"], answer: 1 }] } as unknown as Module);
const task = (id: string, title: string, due?: string) => cleanCard({ id, type: "submit", kind: "answer", title, body: "Write it.", due, audience: { kind: "all" }, tools: [] } as unknown as Module);

async function main() {
  const d = db();
  d.users["u-m"] = { id: "u-m", email: "m@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now(), labs: ["olive01"] } as never;
  const user = d.users["u-m"];
  user.ai = { provider: "openai", model: "gpt-new", key: sealKey("sk-teacher"), tail: "cher" };
  const a = assistantsOf(user)[0];
  // Mon / Wed lessons, two weeks.
  const c = makeCourse("u-m", "Fractions", [
    { id: "w1", title: "Week 1", lessons: [
      { id: "l1", title: "Halves", date: "2027-03-01", branches: {}, modules: [quiz("m-less", "Which is less?", "2027-03-01")] },
      { id: "l2", title: "Thirds", date: "2027-03-03", branches: {}, modules: [task("m-thirds", "Draw thirds", "2027-03-05")] },
    ] },
    { id: "w2", title: "Week 2", lessons: [
      { id: "l3", title: "Quarters", date: "2027-03-08", branches: {}, modules: [task("m-quarters", "Draw quarters", "2027-03-08")] },
      { id: "l4", title: "Compare", date: "2027-03-10", branches: {}, modules: [task("m-compare", "Compare them", "2027-03-12")] },
    ] },
  ] as never);
  c.students = ["Omar Haddad", "Sam Okafor", "Lena Fischer", "Maya Lin"].map((name, i) => ({ id: `s${i + 1}`, name }) as never);

  // —— N5: no class on Wednesday 3 March ——
  const m = shiftFrom(c, "2027-03-03");
  const to = Object.fromEntries(m.lessons.map((x) => [x.title, x.to]));
  check("each lesson from that day moves to the next class day, the last a class later", to.Thirds === "2027-03-08" && to.Quarters === "2027-03-10" && to.Compare === "2027-03-12" && !to.Halves, to);
  const due = Object.fromEntries(m.cards.map((x) => [x.title, x.to]));
  check("due dates move as far as the class before them", due["Draw thirds"] === "2027-03-10" && due["Draw quarters"] === "2027-03-10" && due["Compare them"] === "2027-03-14" && !due["Which is less?"], due);
  const ask = await runTool(user, "http://x", "shift_schedule", { course_id: c.id, off: "2027-03-03" }, a.name);
  check("it shows each move first, and changes nothing yet", /Ready: Moves 3 lessons and 3 due dates/.test(ask) && /“Thirds”: 2027-03-03 → 2027-03-08/.test(ask) && d.courses[c.id].weeks[0].lessons[1].date === "2027-03-03", ask);
  const done = await runTool(user, "http://x", "shift_schedule", { course_id: c.id, off: "2027-03-03", confirmed: true }, a.name);
  const days = lessonDates(d.courses[c.id]);
  check("after the yes, the days are moved", days.get("l2")?.date === "2027-03-08" && days.get("l4")?.date === "2027-03-12" && d.courses[c.id].weeks[1].lessons[1].modules[0].due === "2027-03-14", { done, l2: days.get("l2"), l4: days.get("l4") });
  check("and she offers once to tell the students, their yes to the words", /offer once to tell the 4 students/.test(done) && /message_students/.test(done), done);
  const none = await runTool(user, "http://x", "shift_schedule", { course_id: c.id, off: "2027-03-04" }, a.name);
  check("a day with no lesson: nothing to move, said plainly", /No lesson .* is on 2027-03-04/.test(none), none);
  const week = shiftFrom(d.courses[c.id], "2027-03-08", 7);
  check("or everything from a day moves by so many days", week.lessons.every((x) => daysApart(x.from, x.to) === 7) && week.lessons.length === 3, week);

  // Asked for in the Inbox and done with the teacher's Do it: a round of hers, to see and take back.
  const { answerProposal } = await import("../lib/assistants");
  const { changesOf, diffOf, undoRound } = await import("../lib/changes");
  const daysBefore = JSON.stringify([...lessonDates(d.courses[c.id]).entries()]);
  (a.pending ??= []).push({ id: "pr-shift", name: "shift_schedule", args: { course_id: c.id, off: "2027-03-08" }, title: "Move the schedule along", at: Date.now(), state: "waiting" });
  await answerProposal(user, a, "pr-shift", true, "http://x");
  const round = changesOf(c.id).find((x) => x.id === "ch-pr-shift");
  check("Do it: the moved days are a round of hers, day by day", !!round && diffOf(round, d.courses[c.id]).other.some((o) => /Quarters: day/.test(o.name) && o.after === "2027-03-12"), round && diffOf(round, d.courses[c.id]));
  undoRound(d.courses[c.id], round!);
  check("…and taken back, the days are as they were", JSON.stringify([...lessonDates(d.courses[c.id]).entries()]) === daysBefore);

  // —— N4: where most got it wrong the first time ——
  const p = (d.progress[c.id] ??= {});
  const ans = (s: string, pick: number) => { (p[s] ??= {})["m-less"] = { status: "done", answers: { "m-less-q": pick }, results: { "m-less-q": pick === 1 }, first: { "m-less-q": pick === 1 }, updatedAt: Date.now() } as unknown as Progress; };
  ans("s1", 0); ans("s2", 0); ans("s3", 0); ans("s4", 1);
  const st = strugglesIn(d.courses[c.id]);
  check("found: 3 of 4 got “Which is less?” wrong first time, most picking 1/3", st.length === 1 && st[0].wrong === 3 && st[0].of === 4 && st[0].picked === "1/3", st);
  const stats = await runTool(user, "http://x", "card_stats", { course_id: c.id }, a.name);
  check("card_stats says it", /Most got it wrong the first time: “Which is less\?” question 1/.test(stats), stats.slice(-400));
  const once = struggleLine(d.courses[c.id], []);
  check("offered to her once (then not again)", !!once && /offer to fix it/.test(once.line) && struggleLine(d.courses[c.id], once.cards) === null, once);

  // —— N7: messages to students who are behind; reports to pass on ——
  (p["s1"] ??= {})["m-thirds"] = { status: "done", output: "x", handedAt: Date.now(), updatedAt: Date.now() } as Progress;
  (p["s2"] ??= {})["m-thirds"] = { status: "done", output: "x", handedAt: Date.now(), updatedAt: Date.now() } as Progress;
  // (Due dates now in the past for the class: 'today' is after them.)
  for (const l of d.courses[c.id].weeks.flatMap((w) => w.lessons)) for (const x of l.modules) if (x.due) x.due = "2020-01-0" + (1 + (l.modules.indexOf(x) % 8));
  d.courses[c.id].weeks[0].lessons[1].modules[0].due = "2020-01-02";
  seen.length = 0;
  const msg = await startOutreach(user, a.name, c.id, "message");
  await until(() => msg.state === "waiting");
  check("messages only to the students who are behind", msg.drafts!.length === 4 && msg.state === "waiting", msg.drafts?.map((x) => [x.name, x.facts]));
  check("each from that student's own numbers", msg.drafts!.every((x) => /past due and not done/.test(x.facts ?? "")) && seen.some((x) => /message from a teacher to one student/.test(x.system) && /Student: Omar/.test(x.text)));
  check("drafted on the lowest-cost model, read together on the teacher's", seen.filter((x) => /message from a teacher/.test(x.system)).every((x) => x.model === "gpt-new-mini") && seen.some((x) => /check a teacher's drafted messages/.test(x.system) && x.model === "gpt-new"));
  check("nothing sent yet", !(d.nudges[c.id] ?? []).length);
  await sendDrafts(user.id, msg.id, 0);
  check("sent one when the teacher sends it, as their message to that student", (d.nudges[c.id] ?? []).length === 1 && d.nudges[c.id][0].studentId === msg.drafts![0].student && /Could you finish/.test(d.nudges[c.id][0].text) && msg.drafts![0].state === "sent", d.nudges[c.id]);
  const rep = await startOutreach(user, a.name, c.id, "report", ["s3"]);
  await until(() => rep.state === "waiting");
  check("a progress report for the student named, to pass on", rep.drafts!.length === 1 && rep.drafts![0].to === "report" && /Lena/.test(rep.drafts![0].text), rep.drafts);
  await sendDrafts(user.id, rep.id);
  check("Questhand never sends a report itself", (d.nudges[c.id] ?? []).length === 1 && rep.drafts![0].state === "draft" && /doesn't send/.test(a.chat.at(-1)?.text ?? ""), a.chat.at(-1)?.text);

  // —— B7: a job stops close to what it may cost, and goes on further when told ——
  user.oliveModels = {};
  const j = startPlan(user, a.name, c.id, "One more week");
  await until(() => j.state === "waiting");
  check("a job's own limit by its size, without the teacher's", capOf(j, user) === 0.75, capOf(j, user));
  j.spent!.usd = 0.7;
  steer(user.id, j.id, "go");
  await until(() => j.state === "paused");
  check("close to it, it stops and asks in the Inbox", j.state === "paused" && /close to the most I let a job like this cost/.test(a.chat.at(-1)?.text ?? ""), { state: j.state, last: a.chat.at(-1)?.text });
  steer(user.id, j.id, "resume");
  await until(() => j.state === "done");
  check("told to go on, it may use more and finishes", j.state === "done" && (j.cap ?? 0) >= 1.4, { state: j.state, cap: j.cap, error: j.error });
  check("the laptop keeps its jobs", jobsOf(user.id).length === 3);

  // —— B7: a long conversation, summed up as lines leave what she reads whole ——
  {
    const { foldGist } = await import("../lib/assistants");
    const t0 = Date.now() - 1e6;
    a.chat = Array.from({ length: 30 }, (_, i) => ({ from: i % 2 ? "ai" : "me", text: i % 2 ? `done ${i}` : `ask ${i}`, at: t0 + i * 1000 }) as never);
    seen.length = 0;
    await foldGist(user, a);
    check("the lines before the last 16 are summed up, on the lowest-cost model", a.gist?.text === "They asked for 7 things; the last was ask 12." && a.gist.upTo === t0 + 13000 && seen.some((x) => /running summary/.test(x.system) && x.model === "gpt-new-mini"), { gist: a.gist, models: seen.map((x) => x.model) });
    seen.length = 0;
    await foldGist(user, a);
    check("nothing new to sum up: not asked again", !seen.length);
    a.chat = [];
  }

  // —— B6: what the teacher takes back of hers, through the page's Undo all, is kept with what she knows ——
  {
    const { actAs } = await import("../lib/auth");
    const { POST } = await import("../app/api/course/[courseId]/changes/route");
    const { roundFor, closeRound } = await import("../lib/changes");
    const x = roundFor(d.courses[c.id], "ch-takeback", a.name, user.email, "Rename the first lesson");
    d.courses[c.id].weeks[0].lessons[0].title = "Halves, renamed";
    closeRound(d.courses[c.id], x, ["Renamed the lesson"]);
    const res = await POST(actAs(new Request(`http://x/api/course/${c.id}/changes`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "undo", round: "ch-takeback" }) }), user.id), { params: Promise.resolve({ courseId: c.id }) });
    const out = await res!.json();
    check("Undo all from the page: taken back, and she keeps a note of it", out.ok && d.courses[c.id].weeks[0].lessons[0].title === "Halves" && (assistantsOf(user)[0].about ?? []).some((y) => /Rename the first lesson.*took back everything I did/.test(y.text)), { out, about: assistantsOf(user)[0].about });
  }

  // —— B6: how this teacher makes things, learned from the course itself ——
  const { learnStyle } = await import("../lib/style");
  const read = (id: string, title: string) => cleanCard({ id, type: "read", kind: "content", title, body: "You light it from below. You keep water near. You never leave it.", minutes: 4, audience: { kind: "all" }, tools: [] } as unknown as Module);
  const three = (n: number) => [read(`r${n}`, `Why does fire ${n}?`), quiz(`q${n}`, `Check ${n}`), task(`t${n}`, `Try it ${n}`)];
  const s = makeCourse("u-m", "Style", [{ id: "sw", title: "Week 1", lessons: [1, 2, 3].map((n) => ({ id: `sl${n}`, title: `L${n}`, branches: {}, modules: three(n) })) }] as never);
  const line = learnStyle(user, a, s);
  const mine = a.about?.find((x) => x.id === `style-${s.id}`);
  check("learned from the course, with nothing to fill in: how its lessons open and end, their size, its texts", !!mine && /lessons open with a reading/.test(mine.text) && /end with a task/.test(mine.text) && /about 3 cards a lesson/.test(mine.text) && /short texts/.test(mine.text) && /quizzes with 1 question of 2 options/.test(mine.text), mine);
  check("kept with what she knows about the teacher (in every turn, and in her Notebook)", /How “Style” is made/.test(line));
  mine!.text = "How “Style” is made: lessons open with a story.";
  learnStyle(user, a, s);
  check("changed by the teacher: theirs, not written over", a.about?.find((x) => x.id === `style-${s.id}`)?.text === "How “Style” is made: lessons open with a story.");
  a.about = a.about!.filter((x) => x.id !== `style-${s.id}`);
  learnStyle(user, a, s);
  check("taken back by the teacher: not brought back", !a.about.some((x) => x.id === `style-${s.id}`));
  a.about = []; delete (a as { styled?: unknown }).styled;
  seen.length = 0;
  const sj = startPlan(user, a.name, s.id, "One more week");
  await until(() => sj.state === "waiting");
  steer(user.id, sj.id, "go");
  await until(() => sj.state === "done" || sj.state === "paused");
  check("her assistants write new weeks the way the course is made", seen.some((x) => /You write the cards/.test(x.system) && /How this teacher makes things \(keep to it\):\nHow “Style” is made: lessons open with a reading/.test(x.system)), seen.filter((x) => /You write the cards/.test(x.system)).map((x) => x.system.slice(-300)));

  console.log(`\n${passed} passed${failures.length ? `, ${failures.length} failed:\n${failures.map((x) => `  ✗ ${x}`).join("\n")}` : ""}`);
  process.exit(failures.length ? 1 : 0);
}
const daysApart = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
main();
