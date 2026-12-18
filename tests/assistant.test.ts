// The assistant's work on a turn (lib/assistants talk), against a stand-in AI: what it does is kept with its answer
// (each step, with where to see it), what needs an OK waits with who it reaches and its words while the rest goes on,
// it can be stopped, and when the AI fails it says so. No real keys, nothing sent anywhere.
// Runs in a throwaway folder so it never touches real data:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/assistant.test.ts)
import path from "node:path";
import { db } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { miscalled, sealKey } from "../lib/aifeedback";
import { cleanCard } from "../lib/cleancard";
import { answerProposal, assistantsOf, isLive, talk } from "../lib/assistants";
import { describeCall, hrefOf, noteOf, previewOf, toolNamed } from "../lib/assistanttools";
import type { Module, Progress } from "../lib/types";
import { checkedPiece, pieceOf } from "../lib/pieces";

// (The 3D model check is a script of the project's own: it's found from here, not from the throwaway folder.)
process.env.QUESTHAND_DIR = path.join(__dirname, "..");
if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) passed++; else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 400)}`); };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

// The stand-in AI: each request gets the next answer in the script (as the JSON the assistant is asked to write).
let script: (object | string | (() => Promise<Response> | Response))[] = [];
let asked: string[] = [];
globalThis.fetch = (async (_url: string | URL, init?: RequestInit) => {
  asked.push(String(JSON.parse(String(init?.body ?? "{}")).messages?.[1]?.content ?? ""));
  const next = script.shift();
  if (typeof next === "function") return next();
  const content = typeof next === "string" ? next : JSON.stringify(next ?? { reply: "(out of script)" });
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

async function main() {
  const d = db();
  d.users["u-as"] = { id: "u-as", email: "as@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now() };
  const user = d.users["u-as"];
  user.ai = { provider: "openai", model: "gpt-new", key: sealKey("sk-teacher"), tail: "cher" };
  const card = cleanCard({ id: "m-plan", type: "submit", kind: "answer", title: "Plan a lesson", body: "Write your plan.", audience: { kind: "all" }, tools: [] } as Module);
  // A course with a real student in it (changing it, or giving feedback, reaches them: it asks first), and one with none.
  const live = makeCourse("u-as", "Live course", [{ id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "First lesson", branches: {}, modules: [card] }] }]);
  live.students = [{ id: "s1", name: "Omar Haddad" } as never, { id: "s2", name: "Sam Okafor" } as never];
  ((d.progress[live.id] ??= {})["s1"] ??= {})["m-plan"] = { status: "done", output: "Fractions with pizza.", handedAt: Date.now(), updatedAt: Date.now() } as Progress;
  const draft = makeCourse("u-as", "Draft course", [{ id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Old name", branches: {}, modules: [] }] }]);
  const a = assistantsOf(user)[0];
  a.chat.push({ from: "ai", text: "Hello.", at: Date.now() - 1000 });

  // —— What a call is, in words ——
  const t = (n: string) => toolNamed(n)!;
  check("a read names what it reads", describeCall(t("get_card"), { course_id: live.id, card_id: "m-plan" }) === "Reading the card “Plan a lesson”", describeCall(t("get_card"), { course_id: live.id, card_id: "m-plan" }));
  check("feedback names the student and the card", describeCall(t("give_feedback"), { course_id: live.id, student_id: "s1", card_id: "m-plan" }, "do") === "Give Omar Haddad feedback on “Plan a lesson”");
  check("a reminder names who", describeCall(t("send_reminder"), { course_id: live.id, student_ids: ["s1", "s2"] }, "past") === "Reminded Omar Haddad and Sam Okafor");
  check("a card opens at the card", hrefOf(t("update_card"), { course_id: live.id, card_id: "m-plan" }, "", "http://x") === `/teach/${live.id}?card=m-plan`);
  check("work opens on Students", hrefOf(t("review_queue"), { course_id: live.id }, "", "http://x") === `/teach/${live.id}?tab=students`);
  check("a new course opens from the link it gave", hrefOf(t("create_course"), { title: "New" }, "Made “New” (id new-1): 2 weeks. Open it: http://x/teach/new-1\nNext: …", "http://x") === "/teach/new-1");
  check("a result reads without ids or addresses", noteOf("Added “Comparing” (lesson id l-9f3a2b) with 3 cards. http://x/teach/c?lesson=l-9f3a2b\nNext: more") === "Added “Comparing” with 3 cards.", noteOf("Added “Comparing” (lesson id l-9f3a2b) with 3 cards. http://x/teach/c?lesson=l-9f3a2b\nNext: more"));
  const pv = previewOf(t("give_feedback"), { course_id: live.id, student_id: "s1", card_id: "m-plan", verdict: "revise", text: "Say more." });
  check("an OK shows who it reaches, what about, and the words", pv.to === "Omar Haddad" && /Plan a lesson/.test(pv.about ?? "") && /revise/.test(pv.about ?? "") && pv.text === "Say more.", pv);

  // —— A turn: it reads, asks for two OKs (and goes on), changes a draft course, then answers ——
  script = [
    { reply: "I'll read the work first.", doing: "Reading the waiting work first", tools: [{ name: "review_queue", args: { course_id: live.id } }] },
    { tools: [
      { name: "give_feedback", args: { course_id: live.id, student_id: "s1", card_id: "m-plan", verdict: "revise", text: "A good start: say what students will do." } },
      { name: "send_reminder", args: { course_id: live.id, student_ids: ["s2"], text: "Sam, hand in when you can." } },
      { name: "update_lesson", args: { course_id: draft.id, lesson_id: "l1", title: "New name" } },
    ] },
    { reply: "I renamed the lesson. The feedback and the reminder wait for your OK." },
  ];
  asked = [];
  let seenLive = false;
  // (Its last answer takes a moment, so the page has time to look.)
  const lastAnswer = script.pop()!;
  script.push(async () => { await tick(80); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(lastAnswer) } }] }), { status: 200 }); });
  const watch = setInterval(() => { if ((a.live?.steps.length ?? 0) >= 4 && a.live!.steps.some((x) => x.text === "Reading the waiting work first")) seenLive = true; }, 5);
  await talk(user, a, "Give Omar feedback, remind Sam, and rename the draft lesson.", undefined, false, "http://x");
  clearInterval(watch);
  const line = a.chat.at(-1)!;
  check("while it works, its steps can be watched (in its own words, where it said them)", seenLive);
  check("and nothing is left running after", a.live === undefined && !isLive(a.live));
  check("its last word is the answer (not what it said along the way)", line.text === "I renamed the lesson. The feedback and the reminder wait for your OK.", line.text);
  check("what it did is kept with the answer, in order", line.steps?.map((x) => x.kind).join() === "read,ask,ask,did", line.steps);
  check("a change says what it's called now, and where to open it", line.steps?.[3].past === "Changed the lesson “New name”" && !!line.steps[3].href?.startsWith(`/teach/${draft.id}`), line.steps?.[3]);
  check("the draft course was changed at once", draft.weeks[0].lessons[0].title === "New name");
  check("both things that reach students wait, with their words", line.proposals?.length === 2 && a.pending?.filter((x) => x.state === "waiting").length === 2 && a.pending.at(-2)?.text === "A good start: say what students will do." && a.pending.at(-2)?.to === "Omar Haddad", a.pending);
  check("nothing reached a student yet", !d.progress[live.id].s1["m-plan"].review && !(d.nudges[live.id] ?? []).length);
  check("it was told the OKs are waiting, and to go on", /waiting for them now/.test(asked[2] ?? ""), asked[2]?.slice(-600));
  check("it keeps what it made for the next turn", /update_lesson/.test(line.work ?? ""), line.work);

  // The teacher says yes to one, no to the other: no new lines, just what came of each.
  const lines = a.chat.length;
  const fb = a.pending!.at(-2)!, rem = a.pending!.at(-1)!;
  // (Pressed twice at once, as Do all and Do it can be: it's sent once.)
  const twice = await Promise.all([answerProposal(user, a, fb.id, true, "http://x"), answerProposal(user, a, fb.id, true, "http://x")]);
  check("pressing Do it twice sends once", twice.filter((x) => /Sent to/.test(x)).length === 1 && twice.some((x) => /answered already/.test(x)), twice);
  await answerProposal(user, a, fb.id, true, "http://x");
  await answerProposal(user, a, rem.id, false, "http://x");
  check("Do it sends the feedback, and says what came of it", fb.state === "done" && /Sent to Omar Haddad/.test(fb.result ?? "") && d.progress[live.id].s1["m-plan"].review?.text === "A good start: say what students will do.", fb);
  check("Not now sends nothing", rem.state === "declined" && !(d.nudges[live.id] ?? []).length);
  check("answering adds no lines to the conversation", a.chat.length === lines);

  // The next turn knows what was answered, and what it did before.
  script = [{ reply: "Yes." }];
  asked = [];
  await talk(user, a, "Did the feedback go?", undefined, false, "http://x");
  check("the next turn is told what was answered", /they said yes, and it's done/.test(asked[0]) && /they said no/.test(asked[0]), asked[0]?.slice(0, 1200));
  check("and what it did on the turn before", /What you did then: update_lesson/.test(asked[0]));

  // —— Out of steps without a last word: it's asked once more for the answer alone ——
  script = [
    { reply: "Looking.", tools: [{ name: "get_course", args: { course_id: draft.id } }] },
    { tools: [{ name: "list_students", args: { course_id: draft.id } }] },
    { reply: "Here is what I found." },
  ];
  await talk(user, a, "Look around.", undefined, false, "http://x", { steps: 2 });
  check("out of steps, it still ends with an answer", a.chat.at(-1)!.text === "Here is what I found." && a.chat.at(-1)!.steps?.length === 2, a.chat.at(-1));

  // —— A call that doesn't work says so (not that it was done) ——
  script = [{ tools: [{ name: "update_card", args: { course_id: draft.id, card_id: "m-nope", changes: { title: "X" } } }] }, { reply: "That card isn't there." }];
  await talk(user, a, "Change a card that isn't there.", undefined, false, "http://x");
  const miss = a.chat.at(-1)!.steps?.[0];
  check("a failed step reads as one", miss?.kind === "fail" && /^Couldn’t change the card/.test(miss.past ?? "") && /No card with that id/.test(miss.note ?? ""), miss);

  // —— The AI says nothing at all (some models do, now and then): it's asked again, and the turn goes on ——
  script = ["", { tools: [{ name: "get_course", args: { course_id: draft.id } }] }, { reply: "It has one lesson." }];
  await talk(user, a, "How many lessons?", undefined, false, "http://x");
  check("an empty answer is asked again, not given up on", a.chat.at(-1)!.text === "It has one lesson." && a.chat.at(-1)!.steps?.length === 1 && script.length === 0, a.chat.at(-1));

  // —— No tool for it: it writes its own (run where it can't touch anything), keeps it, and uses it again ——
  script = [
    { doing: "Counting with code of my own", tools: [{ name: "run_code", args: { code: "const c = data(input.id); return c.weeks.reduce((n, w) => n + w.lessons.length, 0) + ' lessons, ' + c.students.length + ' students; ' + tool('get_course', { course_id: input.id }).length;", input: { id: draft.id } } }] },
    { tools: [{ name: "make_tool", args: { name: "Lesson count", what: "How many lessons a course has", input: "id: the course's id", code: "return data(input.id).weeks.reduce((n, w) => n + w.lessons.length, 0);" } }] },
    { tools: [{ name: "use_tool", args: { name: "lesson_count", input: { id: draft.id } } }, { name: "lesson_count", args: { id: draft.id } }] },
    { reply: "One lesson." },
  ];
  await talk(user, a, "How many lessons? Work it out yourself.", undefined, false, "http://x");
  const own = a.chat.at(-1)!.steps ?? [];
  check("it runs code of its own, with the course as data and the tools to hand", own[0]?.past === "Worked it out with a tool I wrote" && own[0]?.kind === "read", own);
  check("it keeps a tool it made, and uses it (by use_tool, or by its name)", a.tools?.length === 1 && a.tools[0].name === "lesson_count" && a.tools[0].used === 2 && own[1]?.kind === "did" && own[2]?.past === "Used my tool “lesson_count”" && own.length === 4, { tools: a.tools, own });
  // Code can't do what needs the teacher's OK, can't run for ever, and has no way out of its box.
  a.may = { build: "ask", students: "ask" };
  script = [
    { tools: [{ name: "run_code", args: { code: "try { tool('update_lesson', { course_id: input.id, lesson_id: 'l1', title: 'Sneaked' }); return 'changed'; } catch (e) { return 'no: ' + e.message; }", input: { id: draft.id } } }] },
    { tools: [{ name: "run_code", args: { code: "return [typeof process, typeof require, typeof fetch].join();" } }] },
    { reply: "Checked." },
  ];
  await talk(user, a, "Try it from code.", undefined, false, "http://x");
  const { runCode } = await import("../lib/assistantcode");
  const loop = await runCode("while (true) {}", null, {}, { ms: 400 });
  const box = await runCode("return [typeof process, typeof require, typeof fetch].join();", null, {});
  const asksOnly = await (await import("../lib/assistantmind")).ownTool(user, a, "run_code", { code: "try { tool('update_lesson', { course_id: input.id, lesson_id: 'l1', title: 'Sneaked' }); return 'changed'; } catch (e) { return 'no: ' + e.message; }", input: { id: draft.id } }, { origin: "http://x", background: false, may: { build: "ask", students: "ask" } })!.run();
  check("code can't do what needs the teacher's OK", /^no: update_lesson needs your teacher's OK/.test(asksOnly) && !JSON.stringify(db().courses[draft.id]).includes("Sneaked"), asksOnly);
  check("code that never ends is stopped, and has no way out of its box", !loop.ok && /out of time/.test(loop.error) && box.ok && box.value === "undefined,undefined,undefined", { loop, box });
  a.may = undefined;
  // Code that changes something (where it may): the change is said, as something it did.
  script = [{ tools: [{ name: "run_code", args: { code: "return tool('update_lesson', { course_id: input.id, lesson_id: 'l1', title: 'By code' });", input: { id: draft.id } } }] }, { reply: "Renamed." }];
  await talk(user, a, "Rename it from code.", undefined, false, "http://x");
  const byCode = a.chat.at(-1)!.steps?.[0];
  check("what code changed is said as done", byCode?.kind === "did" && /Changed the lesson/.test(byCode.past ?? "") && JSON.stringify(db().courses[draft.id]).includes("By code"), byCode);

  // —— The AI fails: it says so in the conversation (what was asked stays), and nothing is left running ——
  script = [() => new Response("no", { status: 401 })];
  await talk(user, a, "Hello?", undefined, false, "http://x");
  check("a failure is said plainly, as a line to try again from", a.chat.at(-1)!.failed === true && /didn’t accept the key/.test(a.chat.at(-1)!.text) && a.chat.at(-2)!.text === "Hello?" && a.live === undefined, a.chat.slice(-2));

  // —— Stop: the wait for the AI ends at once, and what was done by then is kept ——
  script = [
    { tools: [{ name: "update_lesson", args: { course_id: draft.id, lesson_id: "l1", title: "Third name" } }] },
    () => new Promise<Response>(() => { /* never answers */ }),
  ];
  const turn = talk(user, a, "Rename it again, then think for ever.", undefined, false, "http://x");
  for (let i = 0; i < 100 && (a.live?.steps.length ?? 0) < 3; i++) await tick(20);
  check("it's mid-turn, waiting on the AI", (a.live?.steps.length ?? 0) >= 3, a.live);
  a.live!.stop = true;
  const done = await Promise.race([turn.then(() => true), tick(3000).then(() => false)]);
  check("Stop ends the turn at once", done);
  check("and what it had done stays with its last line", a.chat.at(-1)!.stopped === true && a.chat.at(-1)!.steps?.[0].past === "Changed the lesson “Third name”" && a.live === undefined, a.chat.at(-1));

  // —— A longer job: its plan shows while it works, and stays with the answer (what it was on, done) ——
  script = [
    { doing: "Reading the course", plan: [{ text: "Read the course", state: "doing" }, { text: "Rename the lesson", status: "pending" }, "Check it"], tools: [{ name: "get_course", args: { course_id: draft.id } }] },
    async () => { await tick(80); return new Response(JSON.stringify({ usage: { prompt_tokens: 900, completion_tokens: 100 }, choices: [{ message: { content: JSON.stringify({ reply: "All done.", plan: [{ text: "Read the course", state: "done" }, { text: "Rename the lesson", state: "done" }, { text: "Check it", state: "doing" }] }) } }] }), { status: 200 }); },
  ];
  let livePlan: unknown;
  const watchPlan = setInterval(() => { if (a.live?.plan) livePlan = a.live.plan; }, 5);
  await talk(user, a, "Tidy the draft course.", undefined, false, "http://x");
  clearInterval(watchPlan);
  check("its plan shows while it works, read whatever it calls the states", JSON.stringify(livePlan) === JSON.stringify([{ text: "Read the course", state: "doing" }, { text: "Rename the lesson", state: "todo" }, { text: "Check it", state: "todo" }]), livePlan);
  check("and stays with its answer, all done, with what the turn cost", a.chat.at(-1)!.plan?.every((x) => x.state === "done") === true && a.chat.at(-1)!.plan?.length === 3 && a.chat.at(-1)!.tokens === 1000, [a.chat.at(-1)!.plan, a.chat.at(-1)!.tokens]);

  // —— A card drawn to be looked at first: it waits as the card itself, and is in the lesson only on the teacher's press ——
  const lessonOf = () => db().courses[draft.id]!.weeks[0].lessons[0];
  const before = lessonOf().modules.length;
  script = [
    { doing: "Drawing the quiz", tools: [{ name: "show_card", args: { course_id: draft.id, lesson_id: "l1", cards: [{ kind: "quiz", title: "Leaves and light", minutes: 5, questions: [{ text: "What do leaves take in?", options: ["Light", "Sand"], answer: 0 }] }] } }] },
    { reply: "Here’s the quiz: open it, and place it if it’s right." },
  ];
  await talk(user, a, "Make a short quiz on photosynthesis for the first lesson.", undefined, false, "http://x");
  const drawn = a.pending!.find((x) => x.id === a.chat.at(-1)!.proposals?.[0]);
  check("a drawn card waits under the answer as the card itself", !!drawn && drawn.state === "waiting" && drawn.name === "add_cards" && drawn.cards?.[0]?.title === "Leaves and light" && drawn.cards[0].questions?.[0].answer === 0 && drawn.lesson === lessonOf().title, drawn);
  check("and nothing is in the lesson yet", lessonOf().modules.length === before, lessonOf().modules.map((m) => m.title));
  check("the step says it drew it", a.chat.at(-1)!.steps?.some((x) => x.past === "Drew “Leaves and light” for you to look at") === true, a.chat.at(-1)!.steps);
  await answerProposal(user, a, drawn!.id, true, "http://x");
  const placedCard = lessonOf().modules.find((m) => m.title === "Leaves and light");
  check("pressed, it's in the lesson, and opens at the card", drawn!.state === "done" && !!placedCard && drawn!.href === `/teach/${draft.id}?card=${placedCard!.id}`, [drawn!.state, drawn!.href, drawn!.result]);
  // Versions of one card (0.6.21): one card with the others behind it, in the lesson, not separate drafts to pick from.
  script = [
    { tools: [{ name: "show_card", args: { course_id: draft.id, lesson_id: "l1", pick_one: true, cards: [{ kind: "content", title: "Version A", body: "Short." }, { kind: "content", title: "Version B", body: "Longer." }] } }] },
    { reply: "One card, with another version behind it." },
  ];
  await talk(user, a, "Give me two versions of an intro card.", undefined, false, "http://x");
  const vcard = lessonOf().modules.find((m) => m.title === "Version A");
  check("versions are one card, the others behind it", !!vcard && vcard.versions?.others.length === 1 && vcard.versions.others[0].title === "Version B" && !lessonOf().modules.some((m) => m.title === "Version B"), vcard?.versions);
  // A card that can't be made is said to it at once (so it puts it right), and nothing waits.
  script = [
    { tools: [{ name: "show_card", args: { course_id: draft.id, lesson_id: "l1", cards: [{ kind: "quiz", title: "" }] } }] },
    { reply: "That one didn't come out." },
  ];
  asked = [];
  const waitingBefore = a.pending!.filter((x) => x.state === "waiting").length;
  await talk(user, a, "Another quiz.", undefined, false, "http://x");
  check("a card that can't be made is said to it, and nothing waits", /That didn't work: .*title/.test(asked[1] ?? "") && a.pending!.filter((x) => x.state === "waiting").length === waitingBefore && a.chat.at(-1)!.steps?.some((x) => x.kind === "fail") === true, asked[1]?.slice(-300));

  // —— A live piece: kept beside the words; one that can't be shown goes back to be put right ——
  check("a piece is its html and a title", pieceOf({ title: "Cube", html: "<div id=b></div><script>Q.scene3d('#b', { shapes: [{ type: 'box' }] })</script>" }).piece?.title === "Cube");
  check("nothing from the internet", /internet/.test(pieceOf({ html: '<script src="https://cdn.example.com/three.js"></script>' }).problem ?? "") && /internet/.test(pieceOf({ html: "<style>@import url(x.css)</style>" }).problem ?? "") && /internet/.test(pieceOf({ html: "<a href='//evil.example/x'>x</a>" }).problem ?? ""));
  check("a comment in its code isn't an address; a page that sends itself elsewhere is refused", !!pieceOf({ html: "<p id=a></p><script>//Math.PI is about 3.14\nvar r = 2; //e.g. a radius\ndocument.getElementById('a').textContent = r;</script>" }).piece && /stays where it is/.test(pieceOf({ html: '<meta http-equiv="refresh" content="0;url=x">' }).problem ?? "") && /internet/.test(pieceOf({ html: "<div style=\"background:url(//evil.example/x.png)\"></div>" }).problem ?? ""));
  check("an svg's own namespace is fine", !!pieceOf({ html: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="3"/></svg>' }).piece);
  check("a slip in its code is found before anyone sees it", /mistake/.test((await checkedPiece({ html: "<script>const x = ;</script>" })).problem ?? "") && !!(await checkedPiece({ html: "<p id=a></p><script>document.getElementById('a').textContent = 1 + 1;</script>" })).piece);
  script = [
    { reply: "Here's a cube.", piece: { title: "A cube", html: "<div id=b></div><script>Q.scene3d('#b', { shapes: [{ type: 'box' }] }</script>" } },
    { reply: "Here's a cube to turn.", piece: { title: "A cube", html: "<div id=b></div><script>Q.scene3d('#b', { shapes: [{ type: 'box' }] });</script>" } },
  ];
  asked = [];
  await talk(user, a, "Show me a cube I can turn.", undefined, false, "http://x");
  check("a piece that won't run goes back to it, and the one put right is kept with its words", asked.length === 2 && /can't be shown: Its code has a mistake/.test(asked[1]) && a.chat.at(-1)!.text === "Here's a cube to turn." && /scene3d\('#b', \{ shapes: \[\{ type: 'box' \}\] \}\);/.test(a.chat.at(-1)!.piece?.html ?? ""), [asked.length, a.chat.at(-1)]);
  script = [{ reply: "Bigger now." }];
  asked = [];
  await talk(user, a, "Make it bigger.", undefined, false, "http://x");
  check("it still has the piece it sent, to change", /With it you sent a live piece, “A cube”\. Its html, as you wrote it:\n<div id=b>/.test(asked[0]), asked[0]?.slice(-700));
  // (An older one is there by name, and get_sent gives it back whole.)
  script = [{ reply: "", tools: [{ name: "get_sent", args: { title: "cube" } }] }, { reply: "Blue now." }];
  asked = [];
  await talk(user, a, "Make the cube blue.", undefined, false, "http://x");
  check("an older piece is there by name, not in full", /live piece: “A cube”\. get_sent gives you its html/.test(asked[0]) && !/Its html, as you wrote it/.test(asked[0]), asked[0]?.slice(-500));
  check("get_sent gives an older piece back whole", /The live piece “A cube”, its html:\n<div id=b>/.test(asked[1] ?? ""), asked[1]?.slice(-400));

  // (A model written without being told how: when it doesn't build, how to write one goes back with the report.)
  script = [{ reply: "Here it is.", model: { title: "A thing", kiln: "a = nothing(1" } }, { reply: "Here it is, in words." }];
  asked = [];
  await talk(user, a, "Thanks, that's all for today.", undefined, false, "http://x");
  check("a model that doesn't build, sent untold, goes back with how to write one", asked.length === 2 && /The model in your last answer can't be shown/.test(asked[1]) && /How to send a 3D model/.test(asked[1]), asked[1]?.slice(-300));

  // —— Ready visualizations: a few words of JSON, checked, drawn by the site; changed by what changes; kept to use again ——
  script = [
    { reply: "Here.", viz: { type: "graph", fns: [{ f: "m*x + c" }], sliders: { m: [-3, 3, 0.5, 1] }, xLabel: "x", yLabel: "y" } },
    { reply: "Here's a line: move m and c.", viz: { type: "graph", title: "A straight line", fns: [{ f: "m*x + c" }], sliders: { m: [-3, 3, 0.5, 1], c: [-5, 5, 1, 0] }, xLabel: "x", yLabel: "y" } },
  ];
  asked = [];
  await talk(user, a, "Show my class how m and c change a straight line.", undefined, false, "http://x");
  check("a viz that can't be drawn goes back with why, and the one put right is kept, as a piece that draws it", asked.length === 2 && /no value for c/.test(asked[1]) && a.chat.at(-1)!.piece?.viz?.type === "graph" && /Q\.viz\("#v"/.test(a.chat.at(-1)!.piece!.html), [asked.length, asked[1]?.slice(-300), a.chat.at(-1)!.piece]);
  check("how to write a page of its own isn't told on a turn that doesn't need it", !/How a page of your own \(a piece\) is written/.test(asked[0]));
  script = [{ reply: "Steeper now.", viz: { from: "last", set: { sliders: { m: [-6, 6, 1, 3], c: [-5, 5, 1, 0] } } } }];
  asked = [];
  await talk(user, a, "Let m go up to 6.", undefined, false, "http://x");
  check("the last viz is there as its description, and changed by what changes", /With it you sent a viz: \{"type":"graph"/.test(asked[0]) && JSON.stringify(a.chat.at(-1)!.piece?.viz?.sliders) === '{"m":[-6,6,1,3],"c":[-5,5,1,0]}' && a.chat.at(-1)!.piece?.title === "A straight line", a.chat.at(-1)!.piece?.viz);
  script = [{ reply: "", tools: [{ name: "keep_piece", args: { name: "line explorer" } }] }, { reply: "Kept." }];
  await talk(user, a, "Keep that one.", undefined, false, "http://x");
  check("keep_piece keeps it under a name", !!a.kept?.some((k) => k.name === "line explorer" && k.piece.viz?.type === "graph"), a.kept);
  script = [{ reply: "Here it is again, as a parabola.", viz: { from: "line explorer", set: { title: "A parabola", fns: [{ f: "m*x^2 + c" }] } } }];
  asked = [];
  await talk(user, a, "Same idea for a parabola.", undefined, false, "http://x");
  check("what's kept is listed, and used again by name", /Pieces you kept \(use one again with "from": its name\): line explorer \(graph\)/.test(asked[0]) && !!a.chat.at(-1)!.piece?.viz?.fns && JSON.stringify(a.chat.at(-1)!.piece!.viz!.fns) === '[{"f":"m*x^2 + c"}]' && a.chat.at(-1)!.piece?.title === "A parabola", a.chat.at(-1)!.piece);
  script = [{ reply: "A sphere now.", piece: { from: "cube", changes: [{ find: "type: 'box'", put: "type: 'sphere'" }] } }];
  await talk(user, a, "Make the cube a sphere.", undefined, false, "http://x");
  check("a page of its own is changed by what changes, not written again", /type: 'sphere'/.test(a.chat.at(-1)!.piece?.html ?? "") && a.chat.at(-1)!.piece?.title === "A cube", a.chat.at(-1)!.piece);

  // On a card, for students to try: what it sent, by name; a ready picture written there; null takes it off.
  {
    const target = lessonOf().modules.find((m) => m.type !== "group")!;
    const card = () => db().courses[draft.id]!.weeks[0].lessons[0].modules.find((m) => m.id === target.id)!;
    const change = (show: unknown) => ({ tools: [{ name: "update_card", args: { course_id: draft.id, card_id: target.id, changes: { show } } }] });
    script = [change({ sent: "line explorer" }), { reply: "It's on the card." }];
    await talk(user, a, "Put the line explorer on the quiz card.", undefined, false, "http://x");
    check("a viz it sent goes on a card by name, drawn from its description", card().piece?.viz?.type === "graph" && /Q\.viz\("#v"/.test(card().piece?.html ?? ""), card().piece);
    const { cardOut } = await import("../lib/mcp/tools");
    check("the card says what it has, never its html", /a ready picture: \{"type":"graph"/.test(String(cardOut(card()).show)) && !String(cardOut(card()).show).includes("<script"), cardOut(card()).show);
    script = [change({ type: "fractions", parts: 4, shaded: 1 }), { reply: "Done." }];
    await talk(user, a, "Use a quarter instead.", undefined, false, "http://x");
    check("a ready picture written on the card", card().piece?.viz?.type === "fractions", card().piece);
    script = [change(null), { reply: "Taken off." }];
    await talk(user, a, "Take it off.", undefined, false, "http://x");
    check("null takes it off", !card().piece && !card().model, card().piece);
    script = [{ reply: "Pick one.", piece: { title: "Pick a size", html: "<button onclick=\"Q.say('Big')\">Big</button>" } }];
    await talk(user, a, "Let me choose a size.", undefined, false, "http://x");
    asked = [];
    script = [change({ sent: "last" }), { reply: "It can't go there." }];
    await talk(user, a, "Put that on the card.", undefined, false, "http://x");
    check("a piece that hands words to the teacher can't go on a card, and it's told why", !card().piece && /Q\.say, which only works in your conversation/.test(asked[1] ?? ""), asked[1]?.slice(-400));
    asked = [];
    script = [change({ type: "chooser", question: "Which?", groups: [{ label: "Size", options: ["a", "b"] }] }), { reply: "No." }];
    await talk(user, a, "Put a chooser on it.", undefined, false, "http://x");
    check("nor a chooser", !card().piece && /only for your teacher/.test(asked[1] ?? ""), asked[1]?.slice(-300));
    asked = [];
    script = [change({ sent: "nothing like this" }), { reply: "No." }];
    await talk(user, a, "Put the thing on it.", undefined, false, "http://x");
    check("something it never sent is said so", /nothing you sent in this conversation is called “nothing like this”/.test(asked[1] ?? ""), asked[1]?.slice(-300));
  }
  // Kept as it comes in (a save, an import): a ready picture is drawn again from its description; what can't go on a card is left off.
  {
    const base = { id: "m-x", type: "read", title: "X", body: "", audience: { kind: "all" }, tools: [] } as unknown as Module;
    const spec = { type: "fractions", parts: 3, shaded: 1 };
    const re = cleanCard({ ...base, piece: { html: "<script>alert(1)</script>", viz: spec } } as Module);
    check("a stored picture's html is made again from its description", !!re.piece && !re.piece.html.includes("alert") && /Q\.viz/.test(re.piece.html), re.piece);
    check("a piece with Q.say is left off", !cleanCard({ ...base, piece: { html: "<script>Q.say('x')</script>" } } as Module).piece);
    check("a class chart (names) is left off", !cleanCard({ ...base, piece: { html: "<p>x</p>", names: true } } as Module).piece);
    check("a model too big is left off, a fine one kept", !cleanCard({ ...base, model: { kiln: "x".repeat(13000) } } as Module).model && cleanCard({ ...base, model: { kiln: "cup = cyl(1, 2)", title: "Cup" } } as Module).model?.title === "Cup");
  }
  script = [{ reply: "Here.", piece: { from: "cube", changes: [{ find: "not in it", put: "x" }] } }, { reply: "Sorry, here it is.", viz: { type: "class", course: live.id, show: "progress" } }];
  asked = [];
  await talk(user, a, "Show me who's done what.", undefined, false, "http://x");
  check("a change to text that isn't there goes back with why", /isn't there to change/.test(asked[1] ?? ""), asked[1]?.slice(-300));
  const cls = a.chat.at(-1)!.piece?.viz;
  check("a class chart is drawn from the course itself", cls?.type === "chart" && Array.isArray(cls.labels) && (cls.labels as string[]).length > 0 && /each student/.test(String(cls.caption)), cls);

  // —— A 3D model: a ready shape by name costs it nothing; its own program is built first, and goes back with the report ——
  // (How to send one is told only on a turn that calls for it: every other turn doesn't pay for it.)
  script = [{ reply: "Nothing is waiting." }];
  asked = [];
  await talk(user, a, "What's waiting for me?", undefined, false, "http://x");
  check("a turn that isn't about a model isn't told how to send one", !/How to send a 3D model/.test(asked[0]) && !/Solids \(centered on origin\)/.test(asked[0]));
  script = [{ reply: "Here's a cylinder: move the sliders.", model: { title: "A can", shape: "cylinder", set: { radius: 1.5, height: 99 } } }];
  asked = [];
  await talk(user, a, "Show me a cylinder.", undefined, false, "http://x");
  check("a ready shape is sent by name, with its sizes kept inside the sliders", a.chat.at(-1)!.model?.shape === "cylinder" && /param radius = 1\.5 \[/.test(a.chat.at(-1)!.model!.kiln) && /param height = 4 \[/.test(a.chat.at(-1)!.model!.kiln) && /How to send a 3D model/.test(asked[0]) && /Ready shapes \(nothing to write\)/.test(asked[0]), a.chat.at(-1)!.model);
  script = [
    { reply: "", tools: [{ name: "kiln_guide", args: {} }] },
    { reply: "A cup.", model: { title: "A cup", kiln: "cup = cyl(1, 2) | cut(cyl(0.8, 3, at=(5, 0, 0))) | mat(\"ceramic\")" } },
    { reply: "A cup, hollow now.", model: { title: "A cup", kiln: "cup = cyl(1, 2, z0=0) | cut(cyl(0.8, 3, z0=0.2)) | mat(\"ceramic\")\n? volume(cup)" } },
  ];
  asked = [];
  await talk(user, a, "Show me a cup.", undefined, false, "http://x");
  // (Now and then it also looks back over the conversation, in an ask of its own: not one of this turn's steps.)
  asked = asked.filter((x) => !/What was said since you last looked back/.test(x));
  check("its own model: the language is told when it asks, a model with a warning goes back with the report, and the sound one is kept", asked.length === 3 && /Solids \(centered on origin\)/.test(asked[1]) && /can't be shown\. It builds, with warnings[\s\S]*removed nothing/.test(asked[2]) && a.chat.at(-1)!.text === "A cup, hollow now." && /z0=0\.2/.test(a.chat.at(-1)!.model?.kiln ?? "") && !a.chat.at(-1)!.model?.shape, [asked.length, asked[2]?.slice(-500), a.chat.at(-1)]);
  script = [{ reply: "Wider now." }];
  asked = [];
  await talk(user, a, "Make it wider.", undefined, false, "http://x");
  check("it still has the program it sent, to change", /With it you sent a 3D model, “A cup”\. Its Kiln program, as you wrote it:\ncup = cyl\(1, 2, z0=0\)/.test(asked[0]) && /“A can”: the ready shape cylinder, set \{"radius":1\.5,"height":99\}/.test(asked[0]), asked[0]?.slice(-900));

  // An answer Google took for a function call it couldn't read is still read (the words are in what it handed back).
  check("a whole answer handed back as a misread call is read", miscalled('Malformed function call: call: {"reply": "", "tools": [{"name": "run_code", "args": {"code": "const c = 1;\\nreturn {a: c};"}}]}') === '{"reply":"","tools":[{"name":"run_code","args":{"code":"const c = 1;\\nreturn {a: c};"}}]}');
  check("so is one tool named its way", miscalled('Malformed function call: call:google:run_code ```json { "code": "return 1;", "input": {"course_id":"x"} } ```') === '{"reply":"","tools":[{"name":"run_code","args":{"code":"return 1;","input":{"course_id":"x"}}}]}');
  check("and one written after second thoughts (the answer is the last whole object)", miscalled('Malformed function call: call:run_code{} Wait, we answer ONLY with JSON (`{"reply": "…", "tools": [...], ...}`), not native calls. { "reply": "", "tools": [ { "name": "run_code", "args": { "code": "const a = {x: 1};\nreturn a;" } } ], "file": null }') === '{"reply":"","tools":[{"name":"run_code","args":{"code":"const a = {x: 1};\\nreturn a;"}}],"file":null}');
  check("one that was cut off is not made up", miscalled('Malformed function call: call: {"reply": "", "tools": [{"name": "run_code", "args": {"code": "const') === "" && miscalled("Model generated function call(s).") === "");

  // —— How the site looks, and a door to a page: on the line, cleaned; told how it looks now ——
  script = [{ reply: "Bigger and dark now.", look: { text: "larger", theme: "Dark", wobble: 1 }, portal: { go: { page: "settings", section: "ai" }, say: "Add your key here" } }];
  asked = [];
  await talk(user, a, "Text is too small, and go dark. And put my key in.", undefined, false, "http://x", { where: { path: "/", look: { theme: "light", text: 1 } } });
  const lk = a.chat.at(-1)!;
  check("it's told how the site looks now", /light theme, text size 1 of 3/.test(asked[0] ?? ""), asked[0]?.slice(-600));
  check("the look is on its line, cleaned", JSON.stringify(lk.look) === JSON.stringify({ theme: "dark", text: 2 }), lk.look);
  check("and the door", lk.portal?.say === "Add your key here" && lk.portal.go.page === "settings", lk.portal);
  script = [{ reply: "Hm.", portal: { go: { page: "nowhere" } }, look: { text: 7 } }];
  await talk(user, a, "Something odd.", undefined, false, "http://x");
  check("a door to nowhere and a look that isn't one are dropped", !a.chat.at(-1)!.portal && !a.chat.at(-1)!.look, a.chat.at(-1));

  // —— (0.6.99.96) On a call that can be shown their screen: she may ask to see it (only there, and not while she sees it) ——
  script = [{ reply: "Can I see your screen?", see: "the slides you're working on" }];
  asked = [];
  await talk(user, a, "Look at the slides I have open in Keynote.", undefined, false, "http://x", { voice: true, where: { path: "/", canSee: true } });
  check("on a call that can see: told it may ask", /can show their screen to your voice/.test(asked[0] ?? ""), asked[0]?.slice(-800));
  check("and the ask is on its line", a.chat.at(-1)!.see === "the slides you're working on", a.chat.at(-1));
  script = [{ reply: "Can I see your screen?", see: "the slides" }];
  asked = [];
  await talk(user, a, "Look at my slides.", undefined, false, "http://x", { voice: true, where: { path: "/" } });
  check("a call that can't see: nothing said about it, and no ask", !/show their screen/.test(asked[0] ?? "") && !a.chat.at(-1)!.see, a.chat.at(-1));
  script = [{ reply: "I see them.", see: "the slides" }];
  asked = [];
  await talk(user, a, "What do you think of them?", undefined, false, "http://x", { voice: true, where: { path: "/", canSee: true, seeing: true } });
  check("while it's shown: told so, and no second ask", /showing their screen on this call now/.test(asked[0] ?? "") && !a.chat.at(-1)!.see, a.chat.at(-1));
  script = [{ reply: "Can I see?", see: "the slides" }];
  await talk(user, a, "Look at my slides.", undefined, false, "http://x", { where: { path: "/", canSee: true } });
  check("typed (not on a call): no ask", !a.chat.at(-1)!.see, a.chat.at(-1));

  console.log(`${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(failures.length ? 1 : 0);
}
void main();
