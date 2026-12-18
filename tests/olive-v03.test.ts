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
let olivesOnly = false; // (later checks: asks that aren't her turn, a summary of the conversation, answered aside)
globalThis.fetch = (async (_u: string | URL, init?: RequestInit) => {
  if (olivesOnly && !/Reply with JSON only/.test(String(JSON.parse(String(init?.body ?? "{}")).messages?.[0]?.content ?? ""))) return new Response(JSON.stringify({ choices: [{ message: { content: "A short summary." } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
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
  // (Names show by default since 0.6.99.5: only hiding them is kept on the card.)
  check("a sign-up that shows names", JSON.stringify(mod(d.courses[c.id], "m-v")!.signup) === '{"max":2}', { r, s: mod(d.courses[c.id], "m-v")!.signup });
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-v", changes: { signup: { names: false } } });
  check("…and one that hides them", JSON.stringify(mod(d.courses[c.id], "m-v")!.signup) === '{"max":2,"names":false}', { r, s: mod(d.courses[c.id], "m-v")!.signup });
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
  check("a question or an offer isn't a claim", !claims("About an hour in all. Shall I put those times on them?") && !claims("If you like, I could add a hint.") && claims("I put the times on them. Anything else?"));
  const fixed = parse('Adding it now. {"reply": "Adding it.", "tools": [{"name": "add_cards", "args": {"cards": [{"title": "A", "versions": [{"title": "B", "questions": [{"text": "Q?"}]}]}]}], "doing": "x"} Then more words.');
  check("JSON with a closer left out is read (not shown to the teacher)", (fixed.tools as { name: string }[] | undefined)?.[0]?.name === "add_cards" && !fixed.plain && fixed.reply === "Adding it.", fixed);
  check("unreadable JSON in the middle of words is broken, not an answer", parse('Ok. {"reply": "x", "tools": [{"name": "a", "args": {"b": "unterminated}]} more').broken === true);
  // Other ways to do a card already there: versions behind it, not a second card.
  const n0 = mods(d.courses[c.id]).length;
  r = await runTool(user, "http://x", "card_versions", { course_id: c.id, card_id: "m-f", add: [{ kind: "content", title: "Foil, as a story", body: "Sam's packet." }, { title: "Foil, step by step", body: "1. Fold." }] });
  const vf = (await import("../lib/versions")).versionsOf(mod(d.courses[c.id], "m-f")!);
  check("card_versions add puts other ways behind a card already there", mods(d.courses[c.id]).length === n0 && vf.length === 3 && vf[0].m.title === "Foil" && vf[2].m.title === "Foil, step by step" && /Added 2 versions/.test(r), { r, vf: vf.map((x) => [x.n, x.m.title]) });
  r = await runTool(user, "http://x", "card_versions", { course_id: c.id, card_id: "m-f", pick: 3 });
  check("and one of them can be picked", mod(d.courses[c.id], "m-f")!.title === "Foil, step by step", r);
  for (const said of ["I've drawn two cards from your notes, ready to place.", "I'm adding it to Knots now, right after the reef knot."]) {
    script = [said, { reply: "Not made yet.", tools: [] }];
    asked = [];
    const o = await talk(user, a, "Add a knots card.", undefined, false, "http://x", { where });
    check(`a plain “${said.slice(0, 22)}…” with nothing done is asked again`, asked.length === 2 && /Not made yet/.test(o.reply), { n: asked.length, r: o.reply });
  }
  // What students answered, said with nothing read this turn: asked to read it first.
  script = [{ reply: "Ava got question 1 wrong, picking b.", tools: [] }, { reply: "", tools: [{ name: "card_stats", args: { course_id: c.id } }] }, { reply: "Ben got question 1 wrong.", tools: [] }];
  asked = [];
  const dataOut = await talk(user, a, "Who got question 1 wrong?", undefined, false, "http://x", { where });
  check("an answer about students' work with nothing read is asked again", asked.length === 3 && /you've read nothing this turn/.test(asked[1] ?? "") && /Ben got/.test(dataOut.reply), { n: asked.length, r: dataOut.reply });
  check("parse marks a plain answer", parse("I did it.").plain === true && !parse('{"reply":"ok","tools":[]}').plain);

  // —— v0.3.1 ——
  // A plain answer that only describes the class ("cards done", "is now") isn't asked again.
  script = ["Dee is furthest behind: 0 of 13 cards done. The quiz is now finished by the other three.", { reply: "(asked again)", tools: [] }];
  asked = [];
  const plainRead = await talk(user, a, "Who's behind?", undefined, false, "http://x", { where });
  check("a plain answer about the class isn't taken for a claim", !asked.some((x) => /plain words, not the JSON reply/.test(x)) && /furthest behind/.test(plainRead.reply), { n: asked.length, r: plainRead.reply });
  // An older discussion with no settings kept takes replies (the site's defaults under it), and says posts show from the start.
  const bare = mk({ id: "m-w2", type: "wall", kind: "discussion", title: "Stories 2" });
  delete (bare as { wall?: unknown }).wall;
  d.courses[c.id].weeks[0].lessons[1].modules.push(bare);
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-w2", changes: { replies: 2, feedback_when: "right_away" } });
  check("a discussion with no settings kept takes replies", mod(d.courses[c.id], "m-w2")?.wall?.replies === 2 && mod(d.courses[c.id], "m-w2")?.wall?.posting === "students" && /before posting their own/.test(r), { r, w: mod(d.courses[c.id], "m-w2")?.wall });
  const wcard = await runTool(user, "http://x", "get_card", { course_id: c.id, card_id: "m-w2" });
  check("get_card shows a discussion's replies and that posts show from the start", /"replies": 2/.test(wcard) && /posts_seen/.test(wcard), wcard);
  // card_stats: questions marked by their key, who got each wrong, while the card waits for the teacher.
  const q0 = mod(d.courses[c.id], "m-q")!.questions![0].id;
  (d.progress[c.id] ??= {})["s-b"] = { "m-q": { status: "done", answers: { [q0]: 1 }, results: { [q0]: false }, first: { [q0]: false }, updatedAt: Date.now() } } as never;
  d.progress[c.id]["s-a"]["m-q"] = { ...d.progress[c.id]["s-a"]["m-q"], results: { [q0]: true }, first: { [q0]: true } } as never;
  const stats = await runTool(user, "http://x", "card_stats", { course_id: c.id });
  check("card_stats says who got a marked question wrong", /Q1 1\/2 right \(wrong: Ben/.test(stats), stats.slice(0, 1200));
  // The read-back never cuts text without saying so.
  const long = "Rocks hold embers in, cleared ground gives sparks nothing to catch, and a small fire is easier to control. ".repeat(6);
  script = [
    { reply: "", tools: [{ name: "update_card", args: { course_id: c.id, card_id: "m-v", changes: { title: "Food vote" } } }] },
    { reply: "", tools: [{ name: "update_card", args: { course_id: c.id, card_id: "m-q", changes: { questions: [{ text: "One?", options: ["a", "b"], answer: 0, explain: long }] } } }] },
    { reply: "Done.", tools: [] }, { reply: "Done.", tools: [] },
  ];
  asked = [];
  await talk(user, a, "Explain question one in full.", undefined, false, "http://x", { where });
  const rb = asked.find((x) => x.includes("explained:")) ?? "";
  check("a long explanation is read back in full (or said to be cut)", rb.includes(long.slice(0, 380)) && (rb.includes(long) || /… \(cut here in this read-back only; saved in full\)”/.test(rb)), rb.slice(-900));
  // Picking a version keeps the others; card_versions says so.
  const cv = (await import("../lib/mcp/tools")).TOOLS.find((t) => t.name === "card_versions");
  check("card_versions: a pick keeps the others unless told to drop them", /“Use that one”/.test(String(cv?.description)), cv?.description);

  // —— v0.3.2 ——
  // The outline gives each card's time and the week's total, and says "not begun" before the first lesson's day.
  mod(d.courses[c.id], "m-p")!.minutes = 15;
  let ol = await runTool(user, "http://x", "get_course", { course_id: c.id });
  check("the outline gives each card's time and the week's total", /Rules \(card id m-p\) · 15 min/.test(ol) && /no time set/.test(ol) && /cards' times add up to 15 min \(\d+ with no time set\)/.test(ol), ol.slice(0, 1500));
  d.courses[c.id].weeks[0].date = "2099-01-05";
  ol = await runTool(user, "http://x", "get_course", { course_id: c.id });
  check("before the first lesson's day, no lesson is called today's", /Not begun yet: today is \d{4}-\d\d-\d\d, and the course's first day is 20\d\d-\d\d-\d\d \(its first lesson: Fire\)/.test(ol) && !/Today’s lesson/.test(ol), ol.slice(0, 700));
  delete (d.courses[c.id].weeks[0] as { date?: string }).date;
  // Question ids are in get_card, and mark_answer takes a question's number too (and says a choice question marks itself).
  const qid = mod(d.courses[c.id], "m-q")!.questions![0].id;
  const qcard = await runTool(user, "http://x", "get_card", { course_id: c.id, card_id: "m-q" });
  check("get_card gives each question's id", qcard.includes(`"id": "${qid}"`), qcard.slice(0, 600));
  r = await runTool(user, "http://x", "mark_answer", { course_id: c.id, student_id: "s-a", card_id: "m-q", question_id: "1", right: true });
  check("mark_answer finds a question by its number, and says a choice question marks itself", /Q1 isn't an open question/.test(r), r);
  // Group writing names the groups that now write together.
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-p", changes: { writers: "group" } });
  check("group writing names each group that now writes together", /Each group now writes one page of its own together: Red Group \(Ava\); Blue Group \(Ben\)/.test(r) && mod(d.courses[c.id], "m-p")!.writers === "group", r);
  // A door opened ("I've opened Student View") is done: not checked as a claim, not asked again.
  script = [{ reply: "I've opened a door to Ava's Student View, so you can turn through it.", tools: [], portal: { go: { page: "student", course: c.id, student: "s-a" }, say: "See it as Ava" } }, { reply: "(asked again)", tools: [] }];
  asked = [];
  const door = await talk(user, a, "How will students see it?", undefined, false, "http://x", { where });
  check("a door opened isn't asked again as a claim", asked.length === 1 && /opened a door/.test(door.reply), { n: asked.length, r: door.reply, tail: asked.map((x) => x.slice(-300)) });

  olivesOnly = true;
  // A plain "I'm marking…" with nothing done is asked again (any "I'm …ing" of work, not a list of verbs).
  script = ["I'm marking Q3 right for Ava and Ben now.", { reply: "Not marked yet.", tools: [] }];
  asked = [];
  const marking = await talk(user, a, "Give them full marks.", undefined, false, "http://x", { where });
  check("a plain “I'm marking…” with nothing done is asked again", asked.length === 2 && /Not marked yet/.test(marking.reply), { n: asked.length, r: marking.reply, t: asked.map((x) => x.slice(-260)) });
  // "Press Do it below" with nothing waiting: asked to call the tool, or answer without the button.
  script = [{ reply: "It's ready: press **Do it** below and all students get it.", tools: [] }, { reply: "It isn't set up yet.", tools: [] }];
  asked = [];
  const btn = await talk(user, a, "Deal it now.", undefined, false, "http://x", { where });
  check("“press Do it” with nothing waiting is asked again", asked.length === 2 && /no button under your answer/.test(asked[1] ?? "") && /isn't set up/.test(btn.reply), { n: asked.length, r: btn.reply });
  // The trash says yesterday in the teacher's own calendar.
  const { trashLines } = await import("../lib/trash");
  const tc = { ...d.courses[c.id], trash: [{ id: "t-x", at: Date.now() - 86_400_000, title: "Gone", lessons: [{ lessonId: "l1", lessonTitle: "Fire", cards: [{ m: mk({ id: "m-g", type: "read", kind: "content", title: "Gone" }), index: 0 }] }], inbound: [] }] } as never;
  const tl = trashLines(tc);
  check("the trash says a card deleted a day ago was deleted yesterday", /deleted yesterday \(\d{4}-\d\d-\d\d\)/.test(tl), tl);

  // (Round 4: three whole courses.) A rubric given as criteria is read back (the card keeps it as its text's last line),
  // and a new one replaces that line rather than adding a second.
  olivesOnly = false;
  r = await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-p", changes: { criteria: "Three rules, each with a reason." } });
  let back = JSON.parse((await runTool(user, "http://x", "get_card", { course_id: c.id, card_id: "m-p" })).replace(/^[^{]*/, "").replace(/[^}]*$/, ""));
  check("a card's “Done when” is read back as its criteria", back.criteria === "Three rules, each with a reason.", back);
  await runTool(user, "http://x", "update_card", { course_id: c.id, card_id: "m-p", changes: { criteria: "Argument, use of the reading, clarity (4 points each)." } });
  const pb = mod(d.courses[c.id], "m-p")!.body ?? "";
  check("new criteria replace the “Done when” line, not a second one", (pb.match(/Done when:/g) ?? []).length === 1 && /Argument, use of the reading/.test(pb), pb);
  // Two balancing questions with different equations aren't “the same thing”; two lessons on one day are said.
  const ch = makeCourse("u-3", "Chem check", [{ id: "cw1", title: "Week 1", date: "2027-01-11", lessons: [
    { id: "cl1", title: "Balancing", date: "2027-01-11", branches: {}, modules: [mk({ id: "m-b1", type: "practice", kind: "choice", title: "Balance them", questions: [
      { id: "b1", kind: "choice", text: "Balance __Al + __O₂ → __Al₂O₃. Which coefficients work?", options: ["4, 3, 2", "2, 3, 1"], answer: 0 },
      { id: "b2", kind: "choice", text: "Balance __Fe₂O₃ + __CO → __Fe + __CO₂. Which coefficients work?", options: ["1, 3, 2, 3", "1, 1, 2, 1"], answer: 0 }] })] },
    { id: "cl2", title: "Catalysts", date: "2027-01-13", branches: {}, modules: [mk({ id: "m-c1", type: "read", kind: "content", title: "Catalysts", body: "A catalyst speeds a reaction up.", minutes: 5 })] },
    { id: "cl3", title: "Lab report", date: "2027-01-13", branches: {}, modules: [mk({ id: "m-c2", type: "read", kind: "content", title: "How a lab report works", body: "Six parts.", minutes: 5 })] }] }] as never);
  d.courses[ch.id] = ch;
  const cc = await runTool(user, "http://x", "check_course", { course_id: ch.id });
  check("balancing questions with different equations aren't flagged as the same", !/ask (nearly )?the same thing/.test(cc), cc);
  check("two lessons on one day are flagged", /Lab report: on the same day \(2027-01-13\) as the lesson before it, “Catalysts”/.test(cc), cc);
  // A course's style counts quizzes, not polls (polls made every quiz look one question long).
  const { styleIn } = await import("../lib/style");
  const st = styleIn([makeCourse("u-3", "Style", [{ id: "sw", title: "W", lessons: [1, 2, 3].map((n) => ({ id: `sl${n}`, title: `L${n}`, branches: {}, modules: [
    mk({ id: `s-r${n}`, type: "read", kind: "content", title: `R${n}`, body: "Read it.", minutes: 3 }),
    mk({ id: `s-q${n}`, type: "practice", kind: "choice", title: `Q${n}`, questions: [1, 2, 3].map((k) => ({ id: `q${k}`, kind: "choice", text: `Question ${k}?`, options: ["a", "b", "c"], answer: 0 })) }),
    mk({ id: `s-p${n}`, type: "practice", kind: "choice", title: `P${n}`, poll: true, questions: [{ id: "p", kind: "choice", text: "Pick?", options: ["a", "b", "c", "d"], poll: true }] })] })) }] as never)]);
  check("a course's style counts its quizzes' questions, not its polls'", /quizzes with 3 questions of 3 options/.test(st), st);
  // “I'm looking up…” in plain words, with nothing done, is asked again.
  olivesOnly = true;
  script = ["I'm looking up well-known papers for all six weeks now.", { reply: "Not looked up yet.", tools: [] }];
  asked = [];
  const look = await talk(user, a, "Use real papers.", undefined, false, "http://x", { where });
  check("a plain “I'm looking up…” with nothing done is asked again", asked.length >= 2 && /a plain answer|plain words/i.test(asked[1] ?? "") && /Not looked up yet/.test(look.reply), { n: asked.length, r: look.reply, t: asked.map((x) => x.slice(-200)) });

  // Words, then a JSON block for buttons only: the words are the answer, with the buttons.
  const pw = parse("**Mostly fine.** Three spots could trip them up.\n\nShall I fix them?\n\n```json\n{\"reply\": \"\", \"tools\": [], \"choices\": [\"Yes\", \"No\"]}\n```");
  check("words before a buttons-only JSON block are the reply", /Mostly fine/.test(String(pw.reply)) && !/choices|```/.test(String(pw.reply)) && JSON.stringify(pw.choices) === '["Yes","No"]', pw);
  // “I'm now filling them in the background” with nothing running: asked to do it now.
  olivesOnly = true;
  script = [{ reply: "The course is made. I'm now filling all 12 lessons in the background, and I'll report here when they're done.", tools: [] }, { reply: "The outline is made; the lessons are still empty. Shall I fill them now?", tools: [] }];
  asked = [];
  const bg = await talk(user, a, "Make me a unit.", undefined, false, "http://x", { where });
  check("“I'm now filling them in the background” with nothing running is asked again", asked.length >= 2 && /nothing runs in the background/.test(asked[1] ?? "") && /still empty/.test(bg.reply), { n: asked.length, r: bg.reply });

  // “I also made the rubric as a document” with no file made: asked to make it or not say so.
  script = [{ reply: "All six reflections are marked against your rubric. I also made the rubric as a document you can download or print.", tools: [] }, { reply: "Here's the rubric.", tools: [], file: { name: "Rubric", text: "# Rubric\n\n| | 4 | 3 |\n|---|---|---|\n| Argument | clear | ok |" } }];
  asked = [];
  const doc = await talk(user, a, "Mark them with a rubric.", undefined, false, "http://x", { where });
  check("“I made the rubric as a document” with none made is asked again", asked.length >= 2 && /none was made this turn/.test(asked[1] ?? "") && doc.did.some((x) => /Made Rubric/.test(x)), { n: asked.length, did: doc.did });

  // (0.6.36) What's new since 0.6.29, for her: a lesson's pack cover, the finishes by name, and the guide's new cards.
  r = await runTool(user, "http://x", "update_lesson", { course_id: c.id, lesson_id: "l1", pack: "night-peaks" });
  const lp = d.courses[c.id].weeks[0].lessons[0].pack;
  const outl = await runTool(user, "http://x", "get_course", { course_id: c.id });
  check("update_lesson sets a lesson's pack cover, and the outline names it", lp === "night-peaks" && /pack cover: Night peaks/.test(outl), { lp, r });
  let bad = ""; try { bad = await runTool(user, "http://x", "update_lesson", { course_id: c.id, lesson_id: "l1", pack: "gold-foil" }); } catch (e) { bad = String((e as Error).message); }
  check("an unknown pack cover is refused", /pack is plain or one of the covers/.test(bad), bad);
  await runTool(user, "http://x", "update_lesson", { course_id: c.id, lesson_id: "l1", pack: "plain" });
  check("pack: plain takes the cover off", d.courses[c.id].weeks[0].lessons[0].pack === undefined, d.courses[c.id].weeks[0].lessons[0].pack);
  const { guide } = await import("../lib/assistantmind");
  const gp = await guide("how do students open a lesson pack cover");
  const gf = await guide("rain on glass finish colour");
  const gs = await guide("where are the keyboard shortcuts");
  check("the guide knows lesson packs, the live finishes and where the shortcuts are", /sealed paper pack/.test(gp) && /Rain on glass/.test(gf) && /Settings, under Keyboard shortcuts/.test(gs), { gp: gp.slice(0, 120), gf: gf.slice(0, 120), gs: gs.slice(0, 120) });

  console.log(failures.length ? `\n${failures.length} failed:\n${failures.join("\n")}` : `\nall ${passed} passed`);
  process.exit(failures.length ? 1 : 0);
}
main();
