// Olive v0.25's gaps, filled (olive-v025-gaps.html), each against the site itself: a teacher's post, reply, change and
// take-back in a discussion; a card tree's line drawn and cut, one at a time; feedback changed (now and an earlier
// round), with skill levels and links, and in a discussion's thread; AI feedback's note, parts and assistant, who
// reviews, a card's weight in the grade; who can open a card now; today's lesson; a note on a recording; the course as
// a file; a message, a sealed card and a template to someone; a saved card changed; a table as a spreadsheet; and her
// rules for site places and for marking. Nothing is sent anywhere. Runs in a throwaway folder:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olive-gaps.test.ts)
import { db, save } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { cleanCard } from "../lib/cleancard";
import { runTool, toolsPrompt, mayOf } from "../lib/assistanttools";
import { csvOf } from "../lib/csv";
import { assistantsOf, talk } from "../lib/assistants";
import { sealKey } from "../lib/aifeedback";
import type { Module } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }
let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else { failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 900)}`); console.log(`  ✗ ${name}`); } };

// The stand-in AI (OpenAI's shape) for the turns; video titles from YouTube's oEmbed, stood in too.
let script: (object | string)[] = [];
let asks: string[] = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  const url = String(u instanceof Request ? u.url : u);
  if (/youtube\.com\/oembed/.test(url)) return new Response(JSON.stringify({ title: "Rick Astley - Never Gonna Give You Up", author_name: "Rick Astley" }), { status: 200, headers: { "Content-Type": "application/json" } });
  if (/api\.openai\.com\/v1\/models/.test(url)) return new Response(JSON.stringify({ data: [] }), { status: 200, headers: { "Content-Type": "application/json" } });
  if (/api\.openai\.com/.test(url)) {
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (!/"tools"/.test(String(body.messages?.[0]?.content ?? ""))) return new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
    asks.push(String(body.messages?.[1]?.content ?? ""));
    const next = script.shift();
    return new Response(JSON.stringify({ choices: [{ message: { content: typeof next === "string" ? next : JSON.stringify(next ?? { reply: "(out of script)" }) } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return realFetch(u as never, init);
}) as typeof fetch;

const mk = (x: Record<string, unknown>) => cleanCard({ audience: { kind: "all" }, tools: [], body: "", ...x } as unknown as Module);
const mod = (cid: string, id: string) => db().courses[cid].weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).find((m) => m.id === id);

async function main() {
  const d = db();
  d.users["u-g"] = { id: "u-g", email: "g@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now(), labs: ["olive01"] } as never;
  d.users["u-h"] = { id: "u-h", email: "colleague@example.test", name: "Colleague", hash: "", salt: "", createdAt: Date.now() } as never;
  const user = d.users["u-g"];
  user.ai = { provider: "openai", model: "gpt-main", key: sealKey("sk-teacher"), tail: "cher" };
  const wall = mk({ id: "m-wall", type: "wall", kind: "discussion", title: "Campfire stories", wall: { posting: "students", comments: true } });
  const quiz = mk({ id: "m-q", type: "practice", kind: "choice", title: "Check", questions: [{ id: "q1", kind: "choice", text: "Safest?", options: ["Water", "Dirt", "Wind"], answer: 0 }] });
  const fix = mk({ id: "m-fix", type: "read", kind: "content", title: "Why dirt isn't enough" });
  const page = mk({ id: "m-p", type: "submit", kind: "answer", title: "Fire rules", body: "Write rules.", skills: ["sk-1"] });
  const talkPage = mk({ id: "m-t", type: "submit", kind: "answer", title: "Share a knot", body: "Share one.", peers: "comment", peersNow: true });
  const c = makeCourse("u-g", "Trail", [
    { id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Fire", branches: {}, modules: [wall, quiz, fix, page, talkPage] }, { id: "l2", title: "Knots", branches: {}, modules: [mk({ id: "m-k", type: "read", kind: "content", title: "Knots" })] }] },
  ] as never);
  c.students = [{ id: "s-a", name: "Ava", demo: true } as never, { id: "s-b", name: "Ben", demo: true } as never];
  c.skills = [{ id: "sk-1", name: "Fire safety" }];
  d.courses[c.id] = c;
  d.posts[c.id] = [{ id: "p-1", moduleId: "m-wall", studentId: "s-a", text: "We burned marshmallows.", createdAt: Date.now() } as never];
  (d.progress[c.id] ??= {})["s-a"] = { "m-p": { status: "done", output: "Keep water near.", updatedAt: Date.now(), handedAt: Date.now() }, "m-t": { status: "done", output: "The bowline.", updatedAt: Date.now() } } as never;
  save();
  const run = (name: string, args: Record<string, unknown>) => runTool(user, "http://x", name, { course_id: c.id, ...args });

  // —— Discussion ——
  let r = await run("post_to_discussion", { card_id: "m-wall", text: "Tell us your best campfire story!" });
  const mine = (d.posts[c.id] ?? []).find((p) => p.studentId === "teacher");
  check("a post as the teacher", !!mine && mine.text.includes("best campfire") && /post_id/.test(r), r);
  r = await run("post_to_discussion", { card_id: "m-wall", reply_to_post: "p-1", text: "Golden brown is an art." });
  const reply = (d.posts[c.id] ?? []).find((p) => p.id === "p-1")?.comments?.find((x) => x.from === "teacher");
  check("a reply under a student's post", !!reply && /Ava's post/.test(r), r);
  const got = await run("get_discussion", { card_id: "m-wall" });
  check("get_discussion gives each reply's id", new RegExp(`reply_id ${reply?.id}`).test(got), got);
  r = await run("post_to_discussion", { card_id: "m-wall", edit_post_id: mine!.id, text: "Tell us your funniest campfire story!" });
  check("the teacher's own post changed", (d.posts[c.id] ?? []).find((p) => p.id === mine!.id)?.text.includes("funniest") === true, r);
  r = await run("post_to_discussion", { card_id: "m-wall", edit_post_id: "p-1", text: "x" });
  check("a student's post can't be rewritten", /student's/.test(r) && (d.posts[c.id] ?? []).find((p) => p.id === "p-1")?.text === "We burned marshmallows.", r);
  r = await run("post_to_discussion", { card_id: "m-wall", remove_reply_id: reply!.id });
  check("a reply taken back", !(d.posts[c.id] ?? []).find((p) => p.id === "p-1")?.comments?.length, r);
  r = await run("post_to_discussion", { card_id: "m-p", text: "Hi" });
  check("a page isn't a wall: pointed to give_feedback", /give_feedback/.test(r), r);

  // —— Lines between cards ——
  r = await run("wire_cards", { card_id: "m-q", question: 1, option: 2, to: ["m-fix"] });
  check("an answer now deals a card, the question kept", JSON.stringify(mod(c.id, "m-q")?.questions?.[0].next) === '[null,"m-fix",null]' && mod(c.id, "m-q")?.questions?.[0].text === "Safest?" && /answering “Dirt”/.test(r), { r, q: mod(c.id, "m-q")?.questions });
  r = await run("wire_cards", { card_id: "m-q", option: 3, to: ["l2"] });
  check("…and another answer a later lesson", JSON.stringify(mod(c.id, "m-q")?.questions?.[0].next) === '[null,"m-fix","l2"]', { r, q: mod(c.id, "m-q")?.questions?.[0].next });
  r = await run("wire_cards", { card_id: "m-q", option: 2, to: [] });
  check("a line cut, the other kept", JSON.stringify(mod(c.id, "m-q")?.questions?.[0].next) === '[null,null,"l2"]', { r, q: mod(c.id, "m-q")?.questions?.[0].next });
  r = await run("wire_cards", { card_id: "m-q", option: 1, to: ["m-q"] });
  check("a card can't deal itself", /can't deal itself/.test(r), r);
  r = await run("wire_cards", { card_id: "m-q", option: 1, to: ["nope"] });
  check("an unknown target is refused", /isn't a card in this lesson/.test(r), r);
  await run("bundle_cards", { card_ids: ["m-q", "m-fix"] });
  const bundle = db().courses[c.id].weeks[0].lessons[0].modules.find((m) => m.type === "group")!;
  r = await run("wire_cards", { card_id: bundle.id, band_min: 0, to: ["l2"] });
  check("a bundle's score band deals a later lesson", (mod(c.id, bundle.id)?.bands ?? []).some((b) => b.min === 0 && b.next === "l2") && /scoring 0\+/.test(r), { r, bands: mod(c.id, bundle.id)?.bands });
  r = await run("wire_cards", { card_id: bundle.id, band_min: 0, to: ["m-k"] });
  check("…a card in another lesson is refused", /isn't a card in this lesson/.test(r), r);
  await run("unbundle", { bundle_id: bundle.id });

  // —— Feedback: levels, links, thread, change it ——
  r = await run("give_feedback", { student_id: "s-a", card_id: "m-p", verdict: "good", text: "Good rule about water.", levels: { "Fire safety": 3 }, links: [{ url: "https://example.org/fire", name: "More on fire" }] });
  const rv = d.progress[c.id]["s-a"]["m-p"].review;
  check("feedback with a skill level and a link", rv?.levels?.["sk-1"] === 3 && rv?.attachments?.[0]?.url === "https://example.org/fire", { r, rv });
  r = await run("give_feedback", { student_id: "s-a", card_id: "m-p", verdict: "good", text: "x", levels: { Knots: 2 } });
  check("a skill the course doesn't have is refused", /no skill “Knots”/.test(r), r);
  r = await run("edit_feedback", { student_id: "s-a", card_id: "m-p", round: "current", text: "Good rule about keeping water close." });
  check("the latest feedback's words changed, its level kept", d.progress[c.id]["s-a"]["m-p"].review?.text === "Good rule about keeping water close." && d.progress[c.id]["s-a"]["m-p"].review?.levels?.["sk-1"] === 3, { r, rv: d.progress[c.id]["s-a"]["m-p"].review });
  d.progress[c.id]["s-a"]["m-p"].earlier = [{ verdict: "revise", text: "Add a reason to each.", at: 12345 }] as never;
  const work = await run("get_work", { card_id: "m-p", student_id: "s-a" });
  check("get_work names each round of feedback", /round current/.test(work) && /round 12345/.test(work) && /skill levels: Fire safety 3\/4/.test(work), work);
  r = await run("edit_feedback", { student_id: "s-a", card_id: "m-p", round: "12345", remove: true });
  check("an earlier round taken back", !d.progress[c.id]["s-a"]["m-p"].earlier, { r, e: d.progress[c.id]["s-a"]["m-p"].earlier });
  r = await run("give_feedback", { student_id: "s-a", card_id: "m-t", verdict: "good", text: "Lovely bowline." });
  const thread = d.progress[c.id]["s-a"]["m-t"].peerNotes?.find((n) => n.by === "teacher");
  check("on a discussion page, feedback is the teacher's reply in the thread", !!thread && thread.text === "Lovely bowline.", { r, notes: d.progress[c.id]["s-a"]["m-t"].peerNotes });

  // —— AI feedback's settings, reviewers, grade weight ——
  r = await run("update_card", { card_id: "m-p", changes: { ai_feedback: true, ai_note: "They're 8: be gentle.", ai_parts: [{ label: "What works" }, { label: "One thing to try", hint: "small" }], ai_assistant: assistantsOf(user)[0].name, reviewers: ["co@example.test"], grade: { by: "points", out_of: 10, weight: 20 } } });
  const p = mod(c.id, "m-p")!;
  check("AI note, parts, assistant, reviewers and weight set", p.aiNote === "They're 8: be gentle." && p.aiParts?.length === 2 && p.aiParts[1].hint === "small" && p.aiAssistant === assistantsOf(user)[0].id && p.reviewers?.[0] === "co@example.test" && p.grade?.weight === 20, { r, p: { aiNote: p.aiNote, aiParts: p.aiParts, aiAssistant: p.aiAssistant, reviewers: p.reviewers, grade: p.grade } });
  const card = await run("get_card", { card_id: "m-p" });
  check("get_card shows them", /ai_note/.test(card) && /ai_parts/.test(card) && /"weight": 20/.test(card) && /reviewers/.test(card), card.slice(0, 1500));
  check("get_card says who can open it now", /Open to students now: all 2 can open it/.test(card), card.slice(-300));
  r = await run("update_card", { card_id: "m-p", changes: { ai_note: "", ai_parts: [], reviewers: [] } });
  check("…and they can be taken away", !mod(c.id, "m-p")!.aiNote && !mod(c.id, "m-p")!.aiParts && !mod(c.id, "m-p")!.reviewers, r);
  r = await run("add_cards", { lesson_id: "l2", cards: [{ kind: "page", title: "Knot diary", ai_feedback: true, ai_note: "Short.", grade: { by: "percent", weight: 10 } }] });
  const diary = db().courses[c.id].weeks[0].lessons[1].modules.find((m) => m.title === "Knot diary");
  check("a new card takes them too", diary?.aiNote === "Short." && diary?.grade?.weight === 10, { r, diary: diary && { aiNote: diary.aiNote, grade: diary.grade } });

  // —— Today's lesson, a note on a recording, the course as a file ——
  r = await run("set_todays_lesson", { lesson_id: "l2" });
  check("today's lesson", db().courses[c.id].currentLessonId === "l2", r);
  d.progress[c.id]["s-a"]["m-p"].work = [{ id: "w-rec", kind: "audio", url: "/api/upload/x.webm" }] as never;
  const w2 = await run("get_work", { card_id: "m-p", student_id: "s-a" });
  check("get_work gives a recording's attachment_id", /attachment_id w-rec/.test(w2), w2);
  r = await run("note_on_recording", { attachment_id: "w-rec", at: 75, text: "Lovely pause here." });
  check("a note at 1:15 of the recording", (d.marks[c.id] ?? []).some((m) => m.attachmentId === "w-rec" && m.sec === 75 && m.from === "teacher") && /1:15/.test(r), { r, marks: d.marks[c.id] });
  r = await run("course_file", {});
  check("the course as a file: both links", r.includes(`/api/course/${c.id}/file`) && r.includes(`/api/course/${c.id}/export`), r);

  // —— To someone else; a saved card changed ——
  r = await runTool(user, "http://x", "send_to_person", { to: "nobody@example.test", text: "Hi" });
  check("someone not on Questhand: said so", /No one on Questhand/.test(r), r);
  await run("save_to_library", { card_ids: ["m-k"], name: "Knots reading" });
  const saved = (d.users["u-g"].cards ?? []).find((x) => x.name === "Knots reading");
  r = await runTool(user, "http://x", "edit_library_card", { library_card_id: saved?.id, card: { kind: "content", title: "Knots, read first", body: "Read this before the practice." } });
  const after = (d.users["u-g"].cards ?? []).find((x) => x.id === saved?.id);
  check("a saved card changed in the Library", after?.module.title === "Knots, read first" && /Read this before/.test(after?.module.body ?? ""), { r, after: after?.module });

  // —— A video link's real title ——
  r = await run("add_cards", { lesson_id: "l2", cards: [{ kind: "content", title: "Pitching a tarp", link: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }] });
  check("adding a video says what the video really is", /Never Gonna Give You Up/.test(r) && /doesn't fit/.test(r), r);

  // —— A table as a spreadsheet ——
  const csv = csvOf("# Grades\n\n| Student | Grade |\n|---|---|\n| **Ava** | 87 |\n| Ben, Jr | 90 |\n\nThanks.");
  check("a file's table downloads as CSV", csv === 'Student,Grade\r\nAva,87\r\n"Ben, Jr",90\r\n', csv);
  check("no table, no CSV", csvOf("Just words.") === null);

  // —— The new tools are told; two in full ——
  const sys = toolsPrompt(mayOf(undefined));
  check("wire_cards and post_to_discussion told in full, the rest a line", /- wire_cards: [^\n]+\n {2}takes: /.test(sys) && /- post_to_discussion: [^\n]+\n {2}takes: /.test(sys) && /- edit_feedback: [^\n]*\(/.test(sys));

  // —— Where on the site: looked up first ——
  const a = assistantsOf(user)[0];
  a.chat = [];
  script = [{ reply: "Open the Settings tab and change the class code there." }, { reply: "", tools: [{ name: "how_questhand_works", args: { question: "where do I change who can join" } }] }, { reply: "Press Invite students, then General access." }];
  const t = await talk(user, a, "Where do I change who can join the course?", undefined, false, "http://x");
  check("asked where something is, she looks it up before answering", /how_questhand_works now/.test(asks[1] ?? "") && t.reply === "Press Invite students, then General access.", { t, a1: asks[1]?.slice(-400) });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(failures.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
