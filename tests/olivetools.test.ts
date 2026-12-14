// Olive's newer tools and what she may do without asking: a course with only demo students reaches nobody (feedback,
// messages and dealing need no OK there, deleting still does); keeping a lesson back; a whole lesson optional; a week's
// due date; a week moved takes its days along; each card's numbers; copying a course leaves no template behind.
// Runs in a throwaway folder so it never touches real data:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/olivetools.test.ts)
import { db, save } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { cleanCard } from "../lib/cleancard";
import { DEFAULT_MAY, levelFor, runTool, toolNamed } from "../lib/assistanttools";
import type { Module, Progress } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) { passed++; console.log(`  ✓ ${name}`); } else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 500)}`); };
const card = (id: string, title: string, extra: Partial<Module> = {}) => cleanCard({ id, type: "submit", kind: "answer", title, body: "Write.", audience: { kind: "all" }, tools: [], ...extra } as Module);

async function main() {
  const d = db();
  d.users["u-t"] = { id: "u-t", email: "t@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now() };
  const user = d.users["u-t"];
  const origin = "http://x";
  const quiz = card("m-q", "Which is bigger?", { type: "practice", kind: "quiz", questions: [{ id: "q1", text: "1/2 or 1/3?", options: ["1/2", "1/3"], answer: 0 }] } as unknown as Partial<Module>);
  const c = makeCourse("u-t", "Fractions", [
    { id: "w1", title: "Week 1", date: "2027-01-04", lessons: [{ id: "l1", title: "Halves", date: "2027-01-05", branches: {}, modules: [quiz, card("m-a", "Draw a half", { due: "2027-01-08" } as Partial<Module>)] }, { id: "l2", title: "Thirds", branches: {}, modules: [card("m-b", "Draw a third"), card("m-o", "Extra", { optional: true } as Partial<Module>), card("m-s", "Only for B", { audience: { kind: "student", studentId: "s-demo-b", studentIds: ["s-demo-b"] } } as Partial<Module>)] }] },
  ] as never);
  c.students = [{ id: "s-demo-a", name: "Demo Student A", demo: true } as never, { id: "s-demo-b", name: "Demo Student B", demo: true } as never];
  const p = (d.progress[c.id] ??= {});
  (p["s-demo-a"] ??= {})["m-a"] = { status: "done", output: "A half.", updatedAt: Date.now() } as Progress;
  save();

  // —— What needs an OK in a course with only demo students ——
  const lv = (name: string, args: Record<string, unknown>) => levelFor(toolNamed(name)!, args, DEFAULT_MAY);
  check("feedback to a demo student: just done", lv("give_feedback", { course_id: c.id, student_id: "s-demo-a", card_id: "m-a", verdict: "good", text: "Nice" }) === "do");
  check("a message to demo students: just done", lv("message_students", { course_id: c.id, student_ids: ["s-demo-a"], text: "Hi" }) === "do");
  check("dealing with only demo students: just done", lv("deal_cards", { course_id: c.id, unit_ids: ["x"] }) === "do");
  check("keeping a lesson back with only demo students: just done", lv("keep_back", { course_id: c.id, unit_id: "l2" }) === "do");
  check("deleting still asks", lv("delete_lesson", { course_id: c.id, lesson_id: "l2" }) === "ask");
  check("copying a course: just done", lv("copy_course", { course_id: c.id }) === "do");
  const real = makeCourse("u-t", "Real class", [{ id: "w9", title: "Week 1", lessons: [{ id: "l9", title: "One", branches: {}, modules: [card("m-9", "Write")] }] }] as never);
  real.students = [{ id: "s1", name: "Omar Haddad" } as never];
  check("feedback to a real student still asks", lv("give_feedback", { course_id: real.id, student_id: "s1", card_id: "m-9", verdict: "good", text: "Nice" }) === "ask");
  check("dealing to real students still asks", lv("deal_cards", { course_id: real.id, unit_ids: ["x"] }) === "ask");
  check("keeping back from real students asks", lv("keep_back", { course_id: real.id, unit_id: "l9" }) === "ask");

  // —— Keep a lesson back, and give it back ——
  const kb = await runTool(user, origin, "keep_back", { course_id: c.id, unit_id: "l2", confirmed: true });
  check("kept back", c.weeks[0].lessons[1].off === true && /kept back/.test(kb), kb);
  const again = await runTool(user, origin, "keep_back", { course_id: c.id, unit_id: "l2", confirmed: true });
  check("kept back twice says so", /kept back already/.test(again), again);
  await runTool(user, origin, "open_to_everyone", { course_id: c.id, unit_id: "l2", confirmed: true });
  check("given back to everyone", !c.weeks[0].lessons[1].off, c.weeks[0].lessons[1]);

  // —— A whole lesson optional ——
  await runTool(user, origin, "update_lesson", { course_id: c.id, lesson_id: "l1", optional: true });
  check("every card in the lesson is optional", c.weeks[0].lessons[0].modules.every((m) => m.optional), c.weeks[0].lessons[0].modules.map((m) => m.optional));
  await runTool(user, origin, "update_lesson", { course_id: c.id, lesson_id: "l1", optional: false });
  check("and required again", c.weeks[0].lessons[0].modules.every((m) => !m.optional), c.weeks[0].lessons[0].modules.map((m) => m.optional));

  // —— A week's due date: its required cards ——
  const due = await runTool(user, origin, "set_dates", { course_id: c.id, due_in: { w1: "2027-01-15" } });
  const mods = c.weeks[0].lessons.flatMap((l) => l.modules);
  check("every required card in the week is due that day", mods.filter((m) => !m.optional).every((m) => m.due === "2027-01-15") && !mods.find((m) => m.id === "m-o")!.due, { due, mods: mods.map((m) => [m.id, m.due]) });

  // —— A week moved a week later: its lesson's day and its due dates go along ——
  const moved = await runTool(user, origin, "set_dates", { course_id: c.id, weeks: { w1: "2027-01-11" } });
  check("the week moved", c.weeks[0].date === "2027-01-11", moved);
  check("its lesson's day went along", c.weeks[0].lessons[0].date === "2027-01-12", c.weeks[0].lessons[0].date);
  check("its due dates went along", mods.filter((m) => !m.optional).every((m) => c.weeks[0].lessons.flatMap((l) => l.modules).find((x) => x.id === m.id)!.due === "2027-01-22"), { moved });

  // —— Each card's numbers ——
  const stats = await runTool(user, origin, "card_stats", { course_id: c.id });
  check("who has finished a card, and who hasn't", /“Draw a half”.*finished 1 of 2; not yet: Demo Student B \(demo\)/.test(stats), stats);
  check("a card nobody has done says so", /“Draw a third”.*finished 0 of 2; nobody yet/.test(stats), stats);
  check("a card only some get counts only them", /“Only for B”.*finished 0 of 1 \(the one student who get/.test(stats) && !/“Only for B”[^\n]*Demo Student A/.test(stats), stats);
  const one = await runTool(user, origin, "card_stats", { course_id: c.id, lesson_id: "l2" });
  check("one lesson only", !/Draw a half/.test(one) && /Draw a third/.test(one), one);

  // —— Copy a course: a new course, nothing left in the Library ——
  const before = Object.keys(d.courses).length;
  const copy = await runTool(user, origin, "copy_course", { course_id: c.id, title: "Fractions, next term" });
  const made = Object.values(d.courses).find((x) => x.title === "Fractions, next term");
  check("a copy was made", Object.keys(d.courses).length === before + 1 && !!made && /Made “Fractions, next term”/.test(copy), copy);
  check("without its students", !!made && !made.students.some((s) => !s.demo), made?.students);
  // (A Library starts with a few ready-made templates of its own the first time it's used: those stay.)
  check("no template is left behind", !(d.templates?.["u-t"] ?? []).some((t) => /Fractions/.test(t.name)), (d.templates?.["u-t"] ?? []).map((t) => t.name));

  // —— A card that came from Saved cards: saving it again updates that saved copy, not a second one ——
  const first = await runTool(user, origin, "save_to_library", { course_id: c.id, card_ids: ["m-b"] });
  const savedId = (user.cards ?? []).find((x) => x.name === "Draw a third")?.id;
  check("saved once", !!savedId && /Saved “Draw a third”/.test(first), first);
  const mb = c.weeks[0].lessons[1].modules.find((m) => m.id === "m-b")!;
  mb.collected = savedId; mb.body = "Draw a third, and shade it.";
  const n = (user.cards ?? []).length;
  const upd = await runTool(user, origin, "save_to_library", { course_id: c.id, card_ids: ["m-b"] });
  check("updates its saved copy", (user.cards ?? []).length === n && /Updated the saved copy/.test(upd) && (user.cards ?? []).find((x) => x.id === savedId)?.module.body === "Draw a third, and shade it.", { upd, cards: (user.cards ?? []).map((x) => [x.id, x.name]) });
  await runTool(user, origin, "save_to_library", { course_id: c.id, card_ids: ["m-b"], as_new: true });
  check("as_new makes another", (user.cards ?? []).length === n + 1, (user.cards ?? []).length);

  // —— Bundles: made from cards already there, added to, put in order, undone ——
  {
    const l2 = () => c.weeks[0].lessons[1];
    const ids = () => l2().modules.map((m) => m.id);
    const made = await runTool(user, origin, "bundle_cards", { course_id: c.id, card_ids: ["m-b", "m-o"], title: "Thirds practice" });
    const g = l2().modules.find((m) => m.type === "group");
    check("two cards bundled, named, in place of the first", !!g && g.title === "Thirds practice" && g.members?.join() === "m-b,m-o" && ids()[0] === g.id && ids().slice(1, 3).join() === "m-b,m-o" && /Bundled as/.test(made), { made, ids: ids() });
    await runTool(user, origin, "bundle_cards", { course_id: c.id, card_ids: ["m-s"], bundle_id: g!.id });
    check("a card added to the bundle, at its end", l2().modules.find((m) => m.id === g!.id)?.members?.join() === "m-b,m-o,m-s", l2().modules.find((m) => m.id === g!.id)?.members);
    await runTool(user, origin, "bundle_cards", { course_id: c.id, card_ids: ["m-s", "m-b", "m-o"], bundle_id: g!.id });
    check("all its cards, in a new order", l2().modules.find((m) => m.id === g!.id)?.members?.join() === "m-s,m-b,m-o", l2().modules.find((m) => m.id === g!.id)?.members);
    let bad = ""; try { await runTool(user, origin, "bundle_cards", { course_id: c.id, card_ids: ["m-a", "m-b"] }); } catch (e) { bad = String((e as Error).message); }
    const badText = bad || (await runTool(user, origin, "bundle_cards", { course_id: c.id, card_ids: ["m-a", "m-b"] }).catch((e) => String(e)));
    check("cards of two lessons can't be one bundle", /one lesson/.test(badText), badText);
    await runTool(user, origin, "unbundle", { course_id: c.id, bundle_id: g!.id, card_ids: ["m-s"] });
    check("one card taken out, the bundle keeps the rest", l2().modules.find((m) => m.id === g!.id)?.members?.join() === "m-b,m-o" && ids().includes("m-s"), ids());
    const undone = await runTool(user, origin, "unbundle", { course_id: c.id, bundle_id: g!.id });
    check("undone: the cards stay, the bundle goes", !l2().modules.some((m) => m.type === "group") && ["m-b", "m-o", "m-s"].every((x) => ids().includes(x)) && /undone/.test(undone), { undone, ids: ids() });
  }

  // —— What a teacher does that she does too: duplicate, rename a student, posts, comments, skills, time zone ——
  {
    const l1 = () => c.weeks[0].lessons[0];
    const dup = await runTool(user, origin, "copy_card", { course_id: c.id, card_id: "m-q" });
    const copy = l1().modules[1];
    check("a card duplicated right after itself, with its questions", copy.title === "Which is bigger? (copy)" && copy.id !== "m-q" && copy.questions?.[0].text === "1/2 or 1/3?" && /Duplicated/.test(dup), { dup, ids: l1().modules.map((m) => m.title) });
    await runTool(user, origin, "copy_card", { course_id: c.id, card_id: "m-a", to_lesson_id: "l2", title: "Draw a half again" });
    check("a copy into another lesson, at its end, named", c.weeks[0].lessons[1].modules.at(-1)?.title === "Draw a half again", c.weeks[0].lessons[1].modules.map((m) => m.title));
    await runTool(user, origin, "rename_student", { course_id: c.id, student_id: "s-demo-a", name: "Ada" });
    check("a student renamed", c.students.find((s) => s.id === "s-demo-a")?.name === "Ada", c.students.map((s) => s.name));
    const clash = await runTool(user, origin, "rename_student", { course_id: c.id, student_id: "s-demo-b", name: "ada" }).catch((e) => String(e));
    check("names stay unique in a class", c.students.find((s) => s.id === "s-demo-b")?.name === "Demo Student B" && /already called/.test(String(clash)), clash);
    (d.posts[c.id] ??= []).push({ id: "p-1", moduleId: "m-b", studentId: "s-demo-a", text: "My third", createdAt: Date.now() } as never);
    const disc = await runTool(user, origin, "get_discussion", { course_id: c.id, card_id: "m-b" });
    check("a discussion's posts come with their ids", /post_id p-1/.test(disc), disc);
    const ask = await runTool(user, origin, "moderate_post", { course_id: c.id, post_id: "p-1", pinned: true });
    check("moderating a post asks first", /Ready: Pins/.test(ask) && !d.posts[c.id][0].pinned, ask);
    await runTool(user, origin, "moderate_post", { course_id: c.id, post_id: "p-1", pinned: true, confirmed: true });
    check("then pins it", d.posts[c.id][0].pinned === true, d.posts[c.id][0]);
    await runTool(user, origin, "moderate_post", { course_id: c.id, post_id: "p-1", remove: true, confirmed: true });
    check("and removes it", !d.posts[c.id].some((p) => p.id === "p-1"), d.posts[c.id]);
    await runTool(user, origin, "comment_on_work", { course_id: c.id, student_id: "s-demo-a", card_id: "m-a", text: "Nice shading here.", quote: "A half." });
    const note = d.progress[c.id]["s-demo-a"]["m-a"].notes?.at(-1);
    check("a comment on a student's work, on a passage", note?.text === "Nice shading here." && note.quote === "A half." && note.by === "teacher", note);
    await runTool(user, origin, "set_skills", { course_id: c.id, skills: [{ name: "Comparing" }, { name: "Explaining" }] });
    check("the course's skills set", c.skills?.map((s) => s.name).join() === "Comparing,Explaining", c.skills);
    await runTool(user, origin, "set_time_zone", { course_id: c.id, time_zone: "Europe/London" });
    check("its time zone set", c.timeZone === "Europe/London", c.timeZone);
    const badTz = await runTool(user, origin, "set_time_zone", { course_id: c.id, time_zone: "Mars/Base" }).catch((e) => String(e));
    check("a time zone that isn't one is refused", c.timeZone === "Europe/London" && /time zone/i.test(String(badTz)), badTz);
    const reset = await runTool(user, origin, "reset_student_signin", { course_id: c.id, student_id: "s-demo-b" });
    check("resetting a sign-in asks first", /Ready: Resets/.test(reset), reset);
  }

  // —— Follow-ups made already wired to a quiz's answers (one save: they land where they hang) ——
  {
    const l1 = () => c.weeks[0].lessons[0];
    const out = await runTool(user, origin, "add_cards", { course_id: c.id, lesson_id: "l1", deal_from: { card_id: "m-q" }, cards: [{ kind: "content", title: "Halves are bigger", body: "Yes." }, { kind: "content", title: "Look again", body: "Try again." }] });
    const q = l1().modules.find((m) => m.id === "m-q")!;
    const ids = l1().modules.map((m) => m.title);
    const a1 = l1().modules.find((m) => m.title === "Halves are bigger"), a2 = l1().modules.find((m) => m.title === "Look again");
    check("follow-ups dealt by the quiz's answers, in order, right after it", !!a1 && !!a2 && JSON.stringify(q.questions?.[0].next) === JSON.stringify([a1!.id, a2!.id]) && ids.indexOf("Halves are bigger") === ids.indexOf(q.title) + 1 && /dealt by the answers/.test(out), { out, next: q.questions?.[0].next, ids });
    const tooMany = await runTool(user, origin, "add_cards", { course_id: c.id, lesson_id: "l1", deal_from: { card_id: "m-q" }, cards: [1, 2, 3].map((k) => ({ kind: "content", title: `X${k}`, body: "x" })) }).catch((e) => String(e));
    check("no more follow-ups than answers", /at most that many/.test(String(tooMany)) && !l1().modules.some((m) => m.title === "X1"), tooMany);
  }

  // —— (0.6.97) Reading long work on, and what a question's score counts ——
  {
    const long = "Start here. " + "I checked the campsite again. ".repeat(220) + "My final observation was a blue tag marked SAPPHIRE-73.";
    (p["s-demo-a"] ??= {})["m-b"] = { status: "done", output: long, updatedAt: Date.now() } as Progress;
    p["s-demo-a"]["m-q"] = { status: "done", answers: { q1: 0 }, results: { q1: true }, first: { q1: false }, updatedAt: Date.now() } as Progress;
    save();
    const many = String(await runTool(user, origin, "get_work", { course_id: c.id, card_id: "m-b" }));
    check("in a list, long writing says how much of it is shown and how to read on", /characters 0–4,000 of/.test(many) && /from -3000/.test(many) && !/SAPPHIRE/.test(many), many.slice(0, 300));
    const end = String(await runTool(user, origin, "get_work", { course_id: c.id, card_id: "m-b", student_id: "s-demo-a", from: -200 }));
    check("from the end: the last sentence is there", /SAPPHIRE-73\./.test(end) && /the start: from 0/.test(end), end.slice(-400));
    const found = String(await runTool(user, origin, "get_work", { course_id: c.id, card_id: "m-b", student_id: "s-demo-a", find: "blue tag" }));
    check("find: reads around the words", /blue tag marked SAPPHIRE/.test(found), found.slice(0, 300));
    const q = String(await runTool(user, origin, "get_work", { course_id: c.id, card_id: "m-q", student_id: "s-demo-a" }));
    check("a changed answer: first and latest both said, and which one scores", /first answer this try: not right, latest: right/.test(q) && /doesn't score/.test(q) && /Score on this card: 0\/1/.test(q), q);
  }

  console.log(`${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(failures.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
