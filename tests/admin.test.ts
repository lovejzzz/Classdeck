// The rest of a teacher's work, for their AI: deal and discard what's on Hold, mark open answers, look at work, read
// students' messages, the class list, joining, co-teachers, the Library, templates and days. What reaches students or
// changes who's in a course waits for the teacher's yes (a first call only shows it).
// Runs in a throwaway folder so it never touches real data:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/admin.test.ts)
import { db, save } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { cleanCard } from "../lib/cleancard";
import { sealKey } from "../lib/aifeedback";
import { answerProposal, assistantsOf, talk } from "../lib/assistants";
import { levelFor, runArgs, runTool, toolNamed, type Level } from "../lib/assistanttools";
import { op } from "../lib/mcp/tools";
import type { Module, Progress } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) passed++; else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 500)}`); };

let script: (object | string)[] = [];
let asked: { url: string; body: string }[] = [];
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  asked.push({ url: String(url), body: String(init?.body ?? "") });
  const next = script.shift() ?? { reply: "(out of script)" };
  const content = typeof next === "string" ? next : JSON.stringify(next);
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

const card = (id: string, title: string, extra: Partial<Module> = {}) => cleanCard({ id, type: "submit", kind: "answer", title, body: "Write.", audience: { kind: "all" }, tools: [], ...extra } as Module);
const ids = (c: { weeks: { lessons: { modules: { id: string }[] }[] }[] }) => c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => m.id)));

async function main() {
  const d = db();
  d.users["u-t"] = { id: "u-t", email: "t@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now() };
  const user = d.users["u-t"];
  user.ai = { provider: "openai", model: "gpt-new", key: sealKey("sk-teacher"), tail: "cher" };
  const origin = "http://x", ctx = { user, origin };
  const run = (name: string, args: Record<string, unknown>) => runTool(user, origin, name, args);

  const open = { type: "practice", kind: "quiz", questions: [{ id: "q1", text: "Why?", options: [], answer: null, kind: "open" }] } as unknown as Partial<Module>;
  const c = makeCourse("u-t", "Admin", [{ id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "One", branches: {}, modules: [card("m-a", "Draw it"), card("m-o", "Explain", open)] }] }]);
  c.students = [{ id: "s1", name: "Omar Haddad" } as never, { id: "s2", name: "Sam Okafor", email: "sam@example.test" } as never];
  save();

  // —— What's on Hold: listed, dealt only after a yes, discarded ——
  d.held[c.id] = [{ id: "h-new", at: Date.now(), kept: true, cards: { "m-n": { lesson: "l1", after: "m-a", now: card("m-n", "New one") } } }];
  const held = await run("list_held", { course_id: c.id });
  check("what's on Hold is listed", /On Hold h-new/.test(held) && /New one/.test(held) && /new, in One/.test(held), held);
  const first = await run("deal_cards", { course_id: c.id, unit_ids: ["h-new"] });
  check("a first call deals nothing", /Ready/.test(first) && /confirmed: true/.test(first) && !ids(c).includes("m-n"), first);
  const dealt = await run("deal_cards", { course_id: c.id, unit_ids: ["h-new"], confirmed: true });
  check("confirmed: dealt, in its place", /Dealt 1 card/.test(dealt) && ids(c).join() === "m-a,m-n,m-o" && !d.held[c.id], { dealt, ids: ids(c) });
  d.held[c.id] = [{ id: "h-two", at: Date.now(), kept: true, cards: { "m-z": { lesson: "l1", after: null, now: card("m-z", "Throwaway") } } }];
  await run("discard_held", { course_id: c.id, unit_ids: ["h-two"], confirmed: true });
  check("discarded: gone, never dealt", !d.held[c.id] && !ids(c).includes("m-z"));
  const nope = await run("deal_cards", { course_id: c.id, unit_ids: ["h-nothing"] });
  check("an id that isn't there is said", /Nothing on Hold with id/.test(nope), nope);

  // Undealt cards back from the trash: dealt by the tool, their answer deals them again.
  const t = makeCourse("u-t", "Tree", [{ id: "w1", title: "W", lessons: [{ id: "la", title: "A", branches: {}, modules: [card("m-src", "Pick", { type: "practice", kind: "quiz", questions: [{ id: "q1", text: "?", options: ["x", "y"], answer: 0, next: [null, "m-dst"] }] } as unknown as Partial<Module>)] }, { id: "lb", title: "B", branches: {}, modules: [card("m-dst", "Follow-up")] }] }]);
  await op(ctx, t.id, { op: "deleteLesson", lessonId: "lb" });
  await run("restore_from_trash", { course_id: t.id, trash_id: t.trash![0].id });
  const back = await run("list_held", { course_id: t.id });
  check("Undealt is said as such", /Undealt \(back from the trash\)/.test(back), back);
  await run("deal_cards", { course_id: t.id, unit_ids: d.held[t.id].map((h) => h.id), confirmed: true });
  check("dealt by the tool: the answer deals it again", ids(t).includes("m-dst") && JSON.stringify(t.weeks[0].lessons[0].modules[0].questions?.[0].next) === JSON.stringify([null, "m-dst"]), t.weeks[0].lessons[0].modules[0].questions?.[0].next);

  // —— Open answers ——
  ((d.progress[c.id] ??= {})["s1"] ??= {})["m-o"] = { status: "done", answers: { q1: "Because it's half." }, handedAt: Date.now(), updatedAt: Date.now() } as Progress;
  const mk = await run("mark_answer", { course_id: c.id, student_id: "s1", card_id: "m-o", question_id: "q1", right: true });
  check("an open answer marked right", /marked right/.test(mk) && d.progress[c.id].s1["m-o"].results?.q1 === true, { mk, p: d.progress[c.id].s1["m-o"] });
  await run("mark_answer", { course_id: c.id, student_id: "s1", card_id: "m-o", question_id: "q1", right: null });
  check("and the mark taken back", d.progress[c.id].s1["m-o"].results?.q1 === undefined);

  // —— Looking at work: pictures go to the teacher's AI, said back as the student's ——
  d.progress[c.id].s1["m-a"] = { status: "done", work: [{ id: "w1", kind: "video", url: "https://example.test/x.webm", name: "Talk", transcript: "A half is one of two equal parts." }], handedAt: Date.now(), updatedAt: Date.now() } as unknown as Progress;
  script = ["They explain that a half is one of two equal parts."];
  asked = [];
  const look = await run("look_at_work", { course_id: c.id, student_id: "s1", card_id: "m-a" });
  check("what was said in a recording is read", /what was said in their recordings/.test(look) && /<student_work/.test(look) && asked.some((x) => /one of two equal parts/.test(x.body)), { look, asked: asked.map((x) => x.body.slice(0, 200)) });
  const none = await run("look_at_work", { course_id: c.id, student_id: "s2", card_id: "m-a" });
  check("nothing begun: said", /hasn't begun/.test(none), none);

  // —— Students' messages ——
  (d.nudges[c.id] ??= []).push({ id: "n1", studentId: "s1", text: "Can I hand it in late?", at: Date.now(), from: "student" }, { id: "n2", studentId: "s1", text: "Yes, by Friday.", at: Date.now() + 1 });
  const msgs = await run("read_messages", { course_id: c.id });
  check("students' messages, with the teacher's answers", /Omar Haddad/.test(msgs) && /<student_work[^>]*>\nCan I hand it in late\?/.test(msgs) && /Teacher: Yes, by Friday/.test(msgs), msgs);

  // —— The class list ——
  const inv = await run("invite_students", { course_id: c.id, emails: ["ana@example.test", "bad"] });
  check("a bad address is said", /Not an email address: bad/.test(inv), inv);
  const inv1 = await run("invite_students", { course_id: c.id, emails: ["ana@example.test"] });
  check("a first call adds nobody", /Ready: Adds 1 student/.test(inv1) && !c.students.some((s) => s.email === "ana@example.test"), inv1);
  await run("invite_students", { course_id: c.id, emails: ["ana@example.test"], confirmed: true });
  check("confirmed: on the list", c.students.some((s) => s.email === "ana@example.test"));
  c.waiting = [{ id: "s-w", name: "Wes Waiting" } as never];
  await run("let_in", { course_id: c.id, student_ids: ["s-w"], allow: true, confirmed: true });
  check("let in from the waiting list", c.students.some((s) => s.name === "Wes Waiting") && !c.waiting?.length, c.students.map((s) => s.name));
  const rm = await run("remove_student", { course_id: c.id, student_id: "s1" });
  check("removing says the work stays", /Omar Haddad/.test(rm) && /kept saved/.test(rm) && c.students.some((s) => s.id === "s1"), rm);
  await run("remove_student", { course_id: c.id, student_id: "s1", confirmed: true });
  check("removed; their work kept", !c.students.some((s) => s.id === "s1") && !!d.progress[c.id].s1);

  // —— Joining and co-teachers ——
  const code = c.joinCode;
  await run("set_joining", { course_id: c.id, self_join: "approve", new_code: true, confirmed: true });
  check("joining changed, new code", c.access?.selfJoin === "approve" && c.joinCode !== code, c.access);
  const sh = await run("share_course", { course_id: c.id, add: [{ email: "co@example.test", role: "viewer" }] });
  check("sharing waits for a yes", /Add co@example.test as a viewer/.test(sh) && !c.people?.length, sh);
  await run("share_course", { course_id: c.id, add: [{ email: "co@example.test", role: "viewer" }], confirmed: true });
  check("shared as a viewer", c.people?.[0]?.email === "co@example.test" && c.people[0].role === "viewer", c.people);
  await run("share_course", { course_id: c.id, remove: ["co@example.test"], confirmed: true });
  check("and taken off", !c.people?.length, c.people);

  // —— The Settings tab, certificates, who gets a card ——
  const st = await run("set_course_settings", { course_id: c.id, certificate: 75, peer_messages: false, passcode: "owl", guest_link: "make" });
  check("settings wait for a yes", /Certificate of completion: on, for 75%/.test(st) && /only you/.test(st) && !c.certificate, st);
  const stDone = await run("set_course_settings", { course_id: c.id, certificate: 75, peer_messages: false, passcode: "owl", guest_link: "make", confirmed: true });
  check("settings changed", c.certificate?.percent === 75 && c.peerMessages === false && c.access?.passcode === "owl" && !!c.access?.guestToken && /\/guest\//.test(stDone) && c.access?.selfJoin === "approve", { cert: c.certificate, access: c.access, stDone });
  const gc = await run("give_certificate", { course_id: c.id, student_id: c.students[0].id, confirmed: true });
  check("a certificate given", !!c.certificate?.given?.[c.students[0].id], [gc, c.certificate]);
  await run("give_card_to", { course_id: c.id, card_id: "m-a", students: [c.students[0].id], confirmed: true });
  const ma = () => c.weeks[0].lessons[0].modules.find((m) => m.id === "m-a")!;
  check("a card for only one student", ma().audience.kind === "student" && (ma().audience as { studentIds?: string[] }).studentIds?.join() === c.students[0].id, ma().audience);
  await run("give_card_to", { course_id: c.id, card_id: "m-a", students: [], confirmed: true });
  check("and for everyone again", ma().audience.kind === "all", ma().audience);
  await run("set_course_settings", { course_id: c.id, certificate: false, guest_link: "off", passcode: "", confirmed: true });
  check("and back off", !c.certificate && !c.access?.guestToken && !c.access?.passcode, { cert: c.certificate, access: c.access });

  // —— Days ——
  await run("set_dates", { course_id: c.id, weeks: { w1: "2031-02-03" }, cards: { "m-a": "2031-02-07" } });
  check("days set", c.weeks[0].date === "2031-02-03" && c.weeks[0].lessons[0].modules.find((m) => m.id === "m-a")?.due === "2031-02-07", [c.weeks[0].date, c.weeks[0].lessons[0].modules[0].due]);

  // —— Library and templates ——
  const kept = await run("save_to_library", { course_id: t.id, card_ids: ["m-src", "m-dst"], name: "Pick tree" });
  check("cards saved to the Library", /Saved “Pick tree”/.test(kept) && (user.cards ?? []).some((x) => x.name === "Pick tree"), kept);
  const lib = await run("list_library", {});
  const savedId = (user.cards ?? []).find((x) => x.name === "Pick tree")!.id;
  check("the Library lists it", lib.includes(savedId) && /2 cards/.test(lib), lib);
  await run("use_from_library", { course_id: c.id, lesson_id: "l1", saved_id: savedId });
  const put = Object.values(d.held[c.id]?.[0]?.cards ?? {});
  const qs = put.map((x) => x.now!).find((m) => m.questions?.length)?.questions?.[0];
  const other = put.map((x) => x.now!).find((m) => !m.questions?.length);
  check("used: on Hold, new ids, its wiring kept", put.length === 2 && !put.some((x) => ["m-src", "m-dst"].includes(x.now!.id)) && JSON.stringify(qs?.next) === JSON.stringify([null, other?.id]), put.map((x) => [x.now!.id, x.now!.questions?.[0]?.next]));
  const tp = await run("save_template", { course_id: t.id });
  const tplId = /\((tp?-?[a-z0-9-]+)\)/.exec(tp)?.[1] ?? (d.templates?.["u-t"] ?? [])[0]?.id;
  check("saved as a template", /as a template/.test(tp) && !!tplId, tp);
  const made = await run("course_from_template", { template_id: tplId, title: "Tree again" });
  const madeId = /course ([a-z0-9-]+)\)/.exec(made)?.[1];
  check("a course from the template", !!madeId && d.courses[madeId!]?.title === "Tree again" && ids(d.courses[madeId!]!).length === 2, made);

  // —— Olive: dealing, inviting, removing always wait for Do it ——
  const a = assistantsOf(user)[0];
  d.held[c.id] = [{ id: "h-olive", at: Date.now(), kept: true, cards: { "m-q": { lesson: "l1", after: null, now: card("m-q", "From Olive") } } }];
  script = [{ tools: [{ name: "deal_cards", args: { course_id: c.id, unit_ids: ["h-olive"], confirmed: true } }] }, { reply: "Waiting for your OK." }];
  await talk(user, a, "Deal it.", undefined, false, origin);
  const pr = a.pending?.find((p) => p.name === "deal_cards");
  check("Olive asks before dealing, whatever she sends", !!pr && pr.state === "waiting" && !ids(c).includes("m-q") && /From Olive/.test(pr.text ?? ""), a.pending);
  await answerProposal(user, a, pr!.id, true, origin);
  check("Do it deals it", ids(c).includes("m-q"));
  check("every confirming tool is marked to ask", ["deal_cards", "discard_held", "invite_students", "let_in", "remove_student", "set_joining", "share_course", "set_course_settings", "give_certificate", "open_to_everyone", "give_card_to"].every((n) => !!toolNamed(n)?.asks));
  check("still no tool deletes a course", !toolNamed("delete_course"));

  // —— What she may do: Do all, Auto, Ask me, Never ——
  const deal = toolNamed("deal_cards")!, dates = toolNamed("set_dates")!, args = { course_id: c.id };
  const lv = (l: Level, t = deal) => levelFor(t, args, { build: l, students: l });
  check("Do all deals without asking", lv("all") === "do");
  check("Auto asks before dealing but just sets days", lv("do") === "ask" && lv("do", dates) === "do");
  check("Ask me asks for everything", lv("ask") === "ask" && lv("ask", dates) === "ask");
  check("Never is never", lv("never") === "never");
  check("reading is always fine", levelFor(toolNamed("list_held")!, args, { build: "never", students: "never" }) === "do");
  check("Do all runs a big thing as said yes to", runArgs(deal, { a: 1 }).confirmed === true && runArgs(dates, { a: 1 }).confirmed === undefined);
  a.may = { build: "all", students: "all" };
  d.held[c.id] = [{ id: "h-all", at: Date.now(), kept: true, cards: { "m-all": { lesson: "l1", after: null, now: card("m-all", "Dealt at once") } } }];
  const waiting = a.pending?.length ?? 0;
  script = [{ tools: [{ name: "deal_cards", args: { course_id: c.id, unit_ids: ["h-all"] } }] }, { reply: "Dealt." }];
  await talk(user, a, "Deal it.", undefined, false, origin);
  check("on Do all Olive deals at once", ids(c).includes("m-all") && (a.pending?.length ?? 0) === waiting, a.pending?.slice(-1));
  a.may = { build: "do", students: "do" };
  d.held[c.id] = [{ id: "h-auto", at: Date.now(), kept: true, cards: { "m-auto": { lesson: "l1", after: null, now: card("m-auto", "Waits") } } }];
  const own = (await import("../lib/assistantmind")).ownTool(user, a, "run_code", { code: "try { tool('deal_cards', { course_id: input.id, unit_ids: ['h-auto'] }); return 'dealt'; } catch (e) { return 'no: ' + e.message; }", input: { id: c.id } }, { origin, background: false, may: { build: "do", students: "do" } });
  const fromCode = own ? (await own.run()) : "";
  check("on Auto her code can't deal", /no: .*OK/.test(fromCode) && !ids(c).includes("m-auto"), fromCode);
  a.may = undefined;

  console.log(`${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(failures.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
