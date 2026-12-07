// Olive v0.3, each fix from the v0.3 test (olive-v03/plan.md) against a stand-in AI: she sees the course's outline,
// its groups and whether its students are real; the read-back shows what changed (pick-all answers too); her tools set
// skills, when answers show, which classmates give feedback and sign-up names, and keep an old put-in-order question;
// update_card says what happened to students who'd finished; taking back a move puts the card back; a plain answer
// that claims work nothing did is asked again; a card drawn again replaces the one still waiting. Nothing sent
// anywhere. Runs in a throwaway folder:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-v03.test.ts)
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { sealKey } from "../lib/aifeedback";
import { cleanCard } from "../lib/cleancard";
import { assistantsOf, talk, parse, claims } from "../lib/assistants";
import { changesOf, undoRound } from "../lib/changes";
import { runTool } from "../lib/assistanttools";
import type { Course, Module } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 700)}`); };

let script: (object | string)[] = [];
let asked: string[] = [];
globalThis.fetch = (async (_u: string | URL, init?: RequestInit) => {
  asked.push(String(JSON.parse(String(init?.body ?? "{}")).messages?.[1]?.content ?? ""));
  const next = script.shift();
  const content = typeof next === "string" ? next : JSON.stringify(next ?? { reply: "(out of script)" });
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

const mk = (x: Record<string, unknown>) => cleanCard({ audience: { kind: "all" }, tools: [], body: "", ...x } as unknown as Module);
const mods = (c: Course) => c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules));
const mod = (c: Course, id: string) => mods(c).find((m) => m.id === id);
const lessonOfCard = (c: Course, id: string) => c.weeks.flatMap((w) => w.lessons).find((l) => l.modules.some((m) => m.id === id))?.id;

async function main() {
  const d = db();
  d.users["u-3"] = { id: "u-3", email: "t3@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now(), labs: ["olive01"] } as never;
  const user = d.users["u-3"];
  user.ai = { provider: "openai", model: "gpt-new", key: sealKey("sk-teacher"), tail: "cher" };
  const quiz = mk({ id: "m-q", type: "practice", kind: "choice", title: "Check", questions: [
    { id: "q1", kind: "choice", text: "One?", options: ["a", "b"], answer: 0 },
    { id: "q2", kind: "multi", text: "Which are safe?", options: ["rocks", "tree", "clear grass"], answerSet: [0, 2] },
    { id: "q3", kind: "order", text: "Put in order", options: ["wrap", "cross", "tuck"] },
  ] });
  const page = mk({ id: "m-p", type: "submit", kind: "answer", title: "Rules", body: "Write rules." });
  const poll = mk({ id: "m-v", type: "practice", kind: "choice", title: "Food", poll: true, questions: [{ id: "p1", kind: "choice", text: "Food?", options: ["x", "y"], poll: true }] });
  const c = makeCourse("u-3", "Trail", [
    { id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Fire", branches: {}, modules: [quiz, page, poll] }, { id: "l2", title: "Cooking", branches: {}, modules: [mk({ id: "m-f", type: "read", kind: "content", title: "Foil" })] }] },
  ] as never);
  c.students = [{ id: "s-a", name: "Ava", demo: true } as never, { id: "s-b", name: "Ben", demo: true } as never];
  c.groups = [{ id: "g-r", name: "Red Group", studentIds: ["s-a"] }, { id: "g-b", name: "Blue Group", studentIds: ["s-b"] }];
  c.skills = [{ id: "sk-1", name: "Fire safety" }];
  d.courses[c.id] = c;
  (d.progress[c.id] ??= {})["s-a"] = { "m-q": { status: "done", answers: { q1: 0, q2: [0, 2] }, updatedAt: Date.now() } } as never;

  // —— What she sees ——
  const outline = await runTool(user, "http://x", "get_course", { course_id: c.id });
  check("get_course says the students are all demo", /all demo students/.test(outline), outline.slice(0, 300));
  check("get_course lists the Discussion groups, with who's in them", /Discussion groups/.test(outline) && /Red Group \(group g-r: Ava\)/.test(outline), outline);
  const card = await runTool(user, "http://x", "get_card", { course_id: c.id, card_id: "m-p" });
  check("get_card gives a page's Access state, defaults too", /each student writes their own/.test(card) && /teachers only/.test(card) && /everyone in the course/.test(card), card);

  // —— Her tools ——
  let r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-p", changes: { skills: ["Fire safety"], peers_in: "some", peers_by: ["s-a"] } });
  const p = mod(d.courses[c.id], "m-p")!;
  check("skills by name, and only some classmates give feedback", JSON.stringify(p.skills) === '["sk-1"]' && p.peers === "comment" && p.peersIn === "some" && JSON.stringify(p.peersBy) === '["s-a"]', { r, p });
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-p", changes: { skills: ["Knots"] } });
  check("a skill the course doesn't have is refused, not dropped quietly", /no skill “Knots”/.test(r), r);
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-v", changes: { signup: { max_per_option: 2, names: true } } });
  check("a sign-up that shows names", JSON.stringify(mod(d.courses[c.id], "m-v")!.signup) === '{"max":2,"names":true}', { r, s: mod(d.courses[c.id], "m-v")!.signup });
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-q", changes: { show_answers: "end" } });
  check("answers shown once they hand it in", mod(d.courses[c.id], "m-q")!.showAt === "end", r);
  // An old put-in-order question stays when another question changes.
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-q", changes: { questions: [
    { text: "One?", options: ["a", "b", "c"], answer: 0 }, { text: "Which are safe?", type: "multi", options: ["rocks", "tree", "clear grass"], answer: [0, 2] }, { text: "Put in order", type: "order", options: ["tuck", "wrap", "cross"] },
  ] } });
  const q = mod(d.courses[c.id], "m-q")!.questions!;
  check("an old order question is kept (and its options can change)", !/That didn't work/.test(r) && q[2]?.kind === "order" && q[2].id === "q3" && q[2].options[0] === "tuck", { r, q });
  check("question ids stay, so answers stay", q[0].id === "q1" && q[1].id === "q2", q.map((x) => x.id));
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-q", changes: { questions: [{ text: "New one?", options: ["a", "b"], answer: 1 }] } });
  check("update_card says what happened to a student who'd finished", /Ava had finished it/.test(r) || /keeps their answers/.test(r), r);
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-q", changes: { questions: [{ text: "New order?", type: "order", options: ["a", "b"] }] } });
  check("a new order question still can't be made", /no longer has put-in-order/.test(r), r);

  // —— The turn: outline up front, read-back, plain claims, undo of a move ——
  const a = assistantsOf(user)[0];
  const where = { path: `/teach/${c.id}`, screen: "Course page, Map tab." };
  script = [
    { reply: "", tools: [{ name: "update_card", args: { course_id: c.id, card_id: "m-q", changes: { questions: [{ text: "Which are safe?", type: "multi", options: ["rocks", "tree", "clear grass"], answer: [0, 2] }] } } }] },
    { reply: "Done.", tools: [] },
    { reply: "Done.", tools: [] },
  ];
  asked = [];
  await talk(user, a, "Make the check one pick-all question.", undefined, false, "http://x", { where });
  check("the course outline (with ids) comes with the first ask", /The course on their screen, as it is now/.test(asked[0] ?? "") && /card id m-q/.test(asked[0] ?? ""), (asked[0] ?? "").slice(-1500));
  check("the read-back marks pick-all answers", asked.some((x) => /pick all that apply\) “Which are safe\?” \[✓rocks \/ tree \/ ✓clear grass\]/.test(x)), asked.map((x) => x.slice(-700)));

  script = [
    "I've drafted two cards for Cooking: a reading and a quiz. Open them to check.",
    { reply: "I haven't made them yet. Shall I?", tools: [] },
  ];
  asked = [];
  const out = await talk(user, a, "Turn my notes into cards for Cooking.", undefined, false, "http://x", { where });
  check("a plain answer claiming work nothing did is asked again", asked.length >= 2 && /plain words, not the JSON reply/.test(asked[1] ?? "") && /haven't made them/.test(out.reply), { asked: asked.map((x) => x.slice(-400)), out });

  script = [
    { reply: "", tools: [{ name: "move_card", args: { course_id: c.id, card_id: "m-p", to_lesson_id: "l2" } }] },
    { reply: "Moved.", tools: [] },
    { reply: "Moved.", tools: [] },
  ];
  await talk(user, a, "Put Rules in Cooking.", undefined, false, "http://x", { where });
  check("the move happened", lessonOfCard(d.courses[c.id], "m-p") === "l2", mods(d.courses[c.id]).map((m) => m.id));
  const x = changesOf(c.id).filter((y) => y.by === a.name && y.state !== "undone").at(-1)!;
  const u = undoRound(d.courses[c.id], x);
  const l1 = d.courses[c.id].weeks[0].lessons[0].modules.map((m) => m.id);
  check("taking a move back puts the card back where it was", lessonOfCard(d.courses[c.id], "m-p") === "l1" && l1.indexOf("m-p") === l1.indexOf("m-q") + 1 && u.undone >= 1, { l1, u });

  // A card drawn again replaces the draft still waiting.
  script = [
    { reply: "", tools: [{ name: "show_card", args: { course_id: c.id, lesson_id: "l2", cards: [{ kind: "quiz", title: "Knot or not?", questions: [{ text: "Easy?", options: ["a", "b"], answer: 0 }] }] } }] },
    { reply: "Drawn.", tools: [] },
    { reply: "", tools: [{ name: "show_card", args: { course_id: c.id, lesson_id: "l2", cards: [{ kind: "quiz", title: "Knot or not?", questions: [{ text: "Hard?", options: ["a", "b"], answer: 1 }] }] } }] },
    { reply: "Drawn again.", tools: [] },
  ];
  await talk(user, a, "Draw a knot quiz.", undefined, false, "http://x", { where });
  await talk(user, a, "Make it harder.", undefined, false, "http://x", { where });
  const drafts = (a.pending ?? []).filter((y) => y.name === "add_cards" && y.cards?.some((m) => m.title === "Knot or not?"));
  check("drawing it again leaves one draft waiting, the other replaced", drafts.length === 2 && drafts.filter((y) => y.state === "waiting").length === 1 && drafts.some((y) => y.replaced), drafts.map((y) => ({ s: y.state, r: y.replaced })));

  // A new week from add_lesson: dated as asked, and its id said.
  const nw = await runTool(user, "http://x", "add_lesson", { course_id: c.id, new_week_title: "Week 2 · Navigation", title: "Map", date: "2027-01-18", cards: [{ kind: "content", title: "Contours", body: "Lines of height." }] });
  const w2 = d.courses[c.id].weeks.find((w) => w.title === "Week 2 · Navigation");
  check("a new week gets its day and its id is said", !!w2 && w2.date === "2027-01-18" && w2.lessons[0].date === "2027-01-18" && nw.includes(`week id ${w2.id}`), { nw, w2: w2 && { date: w2.date, l: w2.lessons[0].date } });
  // An older discussion card (a wall): its replies can change.
  const wall = mk({ id: "m-w", type: "wall", kind: "discussion", title: "Stories", wall: { posting: "students", comments: true, reactions: "likes", anonymous: false, approval: false, replies: 1 } });
  d.courses[c.id].weeks[0].lessons[1].modules.push(wall);
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-w", changes: { replies: 2 } });
  check("an older discussion's replies change", mod(d.courses[c.id], "m-w")?.wall?.replies === 2, { r, w: mod(d.courses[c.id], "m-w")?.wall });
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-w", changes: { feedback_when: "right_away" } });
  check("a page-only part on another card is said to do nothing", /feedback_when did nothing/.test(r), r);

  check("saying it changed nothing isn't a claim", !claims("Both are demo students. I changed nothing.") && !claims("Nothing was changed.") && claims("I renamed it.") && claims("I changed nothing else, but I added a hint."));
  // A question answered from the outline, saying it changed nothing, goes out as said (not "I didn't get that done").
  script = [{ reply: "Ava and Ben, both demo students; groups Red and Blue. I changed nothing.", tools: [] }];
  const qa = await talk(user, a, "Change nothing: who are my students?", undefined, false, "http://x", { where });
  check("an answer that says it changed nothing goes out as said", /both demo students/.test(qa.reply), qa.reply);
  check("parse marks a plain answer", parse("I did it.").plain === true && !parse('{"reply":"ok","tools":[]}').plain);

  console.log(failures.length ? `\n${failures.length} failed:\n${failures.join("\n")}` : `\nall ${passed} passed`);
  process.exit(failures.length ? 1 : 0);
}
main();
