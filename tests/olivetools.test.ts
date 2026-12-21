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
  check("who has finished a card, and who hasn't (nothing saved: not started)", /“Draw a half”.*finished 1 of 2; not yet: not started Demo Student B \(demo\)/.test(stats), stats);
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
    check("a card duplicated right after itself, with its questions (its name, marked a copy)", copy.title === "Which is bigger?" && !!copy.copied && copy.id !== "m-q" && copy.questions?.[0].text === "1/2 or 1/3?" && /Duplicated/.test(dup), { dup, ids: l1().modules.map((m) => m.title) });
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

  // —— (0.7 audit) What she reads right, what she can now read, and what she can now do ——
  {
    const run = (name: string, args: Record<string, unknown>) => runTool(user, origin, name, args);
    const bio = makeCourse("u-t", "Biology", [
      { id: "bw1", title: "Week 1", lessons: [{ id: "bl1", title: "Cells", branches: {}, modules: [
        card("b-essay", "Essay on cells", { grade: { by: "points", out: 10, weight: 40 } } as Partial<Module>),
        // (An older card, as kept from before: a list of videos, a checklist and prompts of its own; new ones fold them into its text.)
        { id: "b-vid", type: "submit", kind: "answer", title: "Watch and tick", body: "Write.", audience: { kind: "all" }, tools: [], playlist: [{ id: "v1", title: "Intro", url: "https://example.test/1" }, { id: "v2", title: "Deeper", url: "https://example.test/2" }], checklist: ["Read", "Watch", "Sum up"], prompts: ["What is a cell?", "Name a part"] } as unknown as Module,
        cleanCard({ id: "b-poll", type: "practice", kind: "choice", poll: true, title: "Favourite organelle", body: "", audience: { kind: "all" }, tools: [], questions: [{ id: "pq", text: "Pick one", options: ["Nucleus", "Mitochondria"] }] } as unknown as Module),
        card("b-some", "Only for Ana", { audience: { kind: "student", studentId: "r1", studentIds: ["r1"] } } as Partial<Module>),
        card("b-class", "Class page", { writers: "class" } as Partial<Module>),
        cleanCard({ id: "b-wall", type: "wall", title: "Old wall", body: "", audience: { kind: "all" }, tools: [], wall: { posting: "students", comments: true, reactions: "likes", anonymous: false, approval: false } } as unknown as Module),
      ] }] },
    ] as never);
    bio.timeZone = "Asia/Tokyo";
    bio.students = [{ id: "r1", name: "Ana Real", email: "ana@example.test", userId: "u-ana", invitedAt: Date.UTC(2026, 10, 2) } as never, { id: "r2", name: "Ben Real", email: "ben@example.test" } as never, { id: "s-demo-x", name: "Demo X", demo: true } as never];
    bio.waiting = [{ id: "w9", name: "Wanda Waiting", email: "w@example.test" } as never];
    bio.people = [{ email: "co@example.test", role: "viewer", at: 1 }];
    bio.skills = [{ id: "sk1", name: "Explaining" }];
    bio.levels = [{ n: 1, name: "Starting", description: "", use: "" }, { n: 2, name: "Growing", description: "", use: "" }, { n: 3, name: "Secure", description: "", use: "" }, { n: 4, name: "Deep", description: "", use: "" }];
    bio.groups = [{ id: "g1", name: "Red", studentIds: ["r1", "r2"], roles: { r1: "Speaker" } }];
    const bp = (d.progress[bio.id] ??= {});
    const t0 = Date.UTC(2026, 11, 1, 3, 0); // 12:00 in Tokyo
    // Ana handed in once, then kept writing (a newer working copy, longer); her feedback had an earlier round.
    (bp.r1 ??= {})["b-essay"] = { status: "done", output: "Cells are small. And I added much more since handing in.", handedAt: t0, submissions: [{ id: "sub1", at: t0, output: "Cells are small." }], review: { verdict: "good", text: "Good start", at: t0 + 3600_000, grade: 8, levels: { sk1: 3 } }, earlier: [{ verdict: "revise", text: "Add more", at: t0 - 86400_000 }], ai: { state: "error", at: t0, model: "gpt-x", error: "The key has no credit" }, notes: [{ id: "n1", by: "teacher", text: "Nice line", at: t0, quote: "Cells" }], updatedAt: t0 + 7200_000 } as Progress;
    bp.r1["b-vid"] = { status: "doing", watched: ["v1"], checks: [0, 2], responses: ["The smallest unit of life", ""], highlights: [{ start: 0, end: 5 }], updatedAt: t0 } as Progress;
    bp.r1["b-poll"] = { status: "done", answers: { pq: 1 }, updatedAt: t0 } as Progress;
    (bp["s-demo-x"] ??= {})["b-poll"] = { status: "done", answers: { pq: 1 }, updatedAt: t0 } as Progress;
    (bp.r2 ??= {})["b-essay"] = { status: "doing", output: "Draft", updatedAt: t0 } as Progress;
    bp.r2["b-class"] = { status: "doing", output: "Our class page so far", updatedAt: t0 } as Progress;
    (d.posts[bio.id] ??= []).push({ id: "bp1", moduleId: "b-wall", studentId: "r2", text: "Mitochondria rock", createdAt: t0, likes: ["r1"], anonymous: true, section: "Ideas", comments: [{ id: "c1", from: "r1", text: "Agreed", at: t0 + 60_000 }, { id: "c2", from: "r2", text: "Thanks", at: t0 + 120_000, replyTo: "c1", helpful: true }] } as never);
    (d.nudges[bio.id] ??= []).push({ id: "nu1", studentId: "r2", text: "Don't forget the essay", at: t0, moduleId: "b-essay" } as never, { id: "nu2", studentId: "r1", text: "Can I have more time?", at: t0 + 60_000, from: "student" } as never);
    save();

    // A1, A5: what was handed in, the newer copy said apart, times in the course's zone, earlier rounds dated.
    const w = String(await run("get_work", { course_id: bio.id, card_id: "b-essay", student_id: "r1" }));
    check("get_work shows the handed-in version, not the newer working copy", /Cells are small\./.test(w) && !/I added much more/.test(w), w.slice(0, 600));
    check("…and says there's a newer working copy, and how it differs", /newer working copy, not handed in: \d+ characters against 16 handed in, \d+ more/.test(w), w);
    check("times are in the course's time zone, said", /handed in 2026-12-01 12:00/.test(w) && /Asia\/Tokyo, the course's time zone/.test(w), w.slice(0, 300));
    check("an earlier round says its date, and keeps its round id", new RegExp(`Earlier feedback \\(round ${t0 - 86400_000}, given 2026-11-30 12:00\\)`).test(w), w);
    check("the AI's feedback failing is said, with why", /AI feedback failed \(2026-12-01 12:00, gpt-x\): The key has no credit/.test(w), w);
    check("the feedback's grade and skill levels, and comments with their note_id", /grade 8\/10/.test(w) && /Explaining 3\/4/.test(w) && /note_id n1/.test(w), w);
    const act = String(await run("get_work", { course_id: bio.id, card_id: "b-vid", student_id: "r1" }));
    check("one student on one card: videos watched, checklist, prompts' answers, highlights", /Videos watched: 1 of 2 \(“Intro”\); not yet: “Deeper”/.test(act) && /Checklist: 2 of 3 ticked \(1, 3\)/.test(act) && /Prompt 1 \(“What is a cell\?”\): The smallest unit of life/.test(act) && /Highlighted/.test(act), act);
    const shared = String(await run("get_work", { course_id: bio.id, card_id: "b-class" }));
    check("a class page is read as the shared page, not handed in yet", /Our class page so far/.test(shared) && /The class's shared page, as it is now: not handed in yet/.test(shared), shared);
    // A page the class writes together, live: read once (not once per student), even for a student with nothing saved.
    const { setText } = await import("../lib/collab");
    setText(bio.id, "b-class:class", "Live class text, typed just now", true);
    const liveDoc = String(await run("get_work", { course_id: bio.id, card_id: "b-class" }));
    check("a shared page's live text, once, for everyone who writes it", (liveDoc.match(/Live class text/g) ?? []).length === 1 && /written together by the whole class/.test(liveDoc), liveDoc);
    // A course with no time zone (and a teacher without one): said which zone the times are in.
    const noZone = makeCourse("u-t", "No zone", [{ id: "zw", title: "Week 1", lessons: [{ id: "zl", title: "One", branches: {}, modules: [card("z-a", "Write")] }] }] as never);
    noZone.students = [{ id: "zs", name: "Zed" } as never];
    (d.progress[noZone.id] ??= {}).zs = { "z-a": { status: "done", output: "x", handedAt: t0, updatedAt: t0 } as Progress };
    const z = String(await run("get_work", { course_id: noZone.id, card_id: "z-a", student_id: "zs" }));
    check("a course with no time zone says which zone its times are in", /Times in UTC \(neither the course nor the teacher has a time zone set\)/.test(z) && /handed in 2026-12-01 03:00/.test(z), z.slice(0, 200));
    // A record still at "todo" with nothing in it (as a retry leaves) isn't "started".
    (d.progress[noZone.id].zs2 ??= {})["z-a"] = { status: "todo", updatedAt: t0 } as Progress;
    noZone.students.push({ id: "zs2", name: "Yan" } as never);
    const zc = String(await run("get_card", { course_id: noZone.id, card_id: "z-a" }));
    check("an empty todo record counts as not started", /2 real: 1 done \(Zed\); 0 started; 1 not started \(Yan\)/.test(zc), zc);

    // A2, B poll: who has the card, real and demo apart, by name; the picks.
    const gc = String(await run("get_card", { course_id: bio.id, card_id: "b-some" }));
    check("get_card counts only students who have the card", /the 1 student who have it/.test(gc) && /1 real: 0 done; 0 started; 1 not started \(Ana Real\)/.test(gc) && !/Ben Real\)/.test(gc.split("Open to students")[0]), gc);
    const gp = String(await run("get_card", { course_id: bio.id, card_id: "b-poll" }));
    check("get_card names each state, demo apart, and a poll's picks", /2 real: 1 done \(Ana Real\); 0 started; 1 not started \(Ben Real\)/.test(gp) && /1 demo: 1 done \(Demo X\)/.test(gp) && /Q1 picks \(2 answered, demo students included\): “Nucleus” 0, “Mitochondria” 2/.test(gp), gp);
    const cs = String(await run("card_stats", { course_id: bio.id }));
    check("card_stats splits not yet into started and not started, and shows a poll's picks", /“Essay on cells”[^\n]*not yet: started Ben Real/.test(cs) && /“Favourite organelle”[^\n]*Q1 picks/.test(cs), cs);

    // A4: never cut silently.
    const big = makeCourse("u-t", "Big class", [{ id: "gw", title: "Week 1", lessons: Array.from({ length: 12 }, (_, i) => ({ id: `gl${i}`, title: `Lesson ${i}`, branches: {}, modules: Array.from({ length: 6 }, (_, k) => card(`gm${i}-${k}`, `A card with a fairly long title number ${i}-${k}`)) })) }] as never);
    big.students = Array.from({ length: 40 }, (_, i) => ({ id: `gs${i}`, name: `Student Number ${i}` }) as never);
    // (Five of them have finished every card: the other 35 are named on each.)
    for (let i = 0; i < 5; i++) d.progress[big.id] = { ...d.progress[big.id], [`gs${i}`]: Object.fromEntries(big.weeks[0].lessons.flatMap((l) => l.modules.map((m) => [m.id, { status: "done", updatedAt: 1 } as Progress]))) };
    save();
    const p1 = String(await run("card_stats", { course_id: big.id }));
    check("card_stats past its room comes in pages, and says so", p1.length <= 20_000 && /\(Page 1 of \d+: page 2 for the next/.test(p1), p1.slice(-300));
    check("a long list of names says how many more and how to read them all", /and 20 more \(card_stats card_id gm0-0 lists them all\)/.test(p1), p1.slice(0, 600));
    const allNames = String(await run("card_stats", { course_id: big.id, card_id: "gm3-2" }));
    check("card_id: every name, none left out", /Student Number 39/.test(allNames) && !/more \(card_stats/.test(allNames), allNames.slice(0, 300));

    // A3, list_held.
    check("list_held no longer says her changes never wait there", !/never here/.test(toolNamed("list_held")!.description) && /hold: true/.test(toolNamed("list_held")!.description), toolNamed("list_held")!.description);

    // B: roster, access, groups' roles, skills' levels, grades, messages, discussion, history, data, courses.
    const ls = String(await run("list_students", { course_id: bio.id }));
    check("list_students: email, signed in or not, invited, who's waiting", /Ana Real \(student r1\) · ana@example.test · signed in · invited 2026-11-02/.test(ls) && /Ben Real[^\n]*hasn't signed in yet/.test(ls) && /Wanda Waiting/.test(ls), ls);
    const course = String(await run("get_course", { course_id: bio.id }));
    check("get_course: join code, co-teachers, group roles, rubric levels", /class code/.test(course) && /co@example.test \(viewer\)/.test(course) && /Ana Real \[Speaker\]/.test(course) && /1 Starting/.test(course), course.slice(0, 900));
    const gr = String(await run("list_grades", { course_id: bio.id }));
    check("list_grades: weights, how much is graded, skill levels", /weighted cards: 40% of 40% graded so far/.test(gr) && /skill levels \(yours\): Explaining 3\/4/.test(gr) && /“Essay on cells” 40%/.test(gr), gr);
    const msgs = String(await run("read_messages", { course_id: bio.id }));
    check("read_messages: times, unread, the card it's about, and threads only the teacher wrote in", /\[2026-12-01 12:01 · unread\]/.test(msgs) && /only the teacher has written/.test(msgs) && /about “Essay on cells”/.test(msgs), msgs);
    const disc = String(await run("get_discussion", { course_id: bio.id, card_id: "b-wall" }));
    check("get_discussion: when, likes, topic, anonymous, threads, helpful", /post_id bp1, 2026-12-01 12:00/.test(disc) && /1 like/.test(disc) && /topic “Ideas”/.test(disc) && /posted anonymously/.test(disc) && /\n    ↳ \(reply_id c2\) Ben Real, 2026-12-01 12:02 \(marked helpful\)/.test(disc), disc);
    const hist = String(await run("course_history", { course_id: bio.id }));
    check("course_history says the teacher's own edits aren't kept", /aren't kept one by one/.test(hist), hist);
    const { courseData } = await import("../lib/assistanttools");
    const data = courseData(user, origin, bio.id);
    check("data(): kinds as her tools say them, and scores out of", data.weeks[0].lessons[0].cards.find((x) => x.id === "b-poll")?.kind === "poll" && data.weeks[0].lessons[0].cards.find((x) => x.id === "b-essay")?.kind === "page", data.weeks[0].lessons[0].cards);
    const lc = String(await run("list_courses", {}));
    check("list_courses: real and demo students apart, and who waits", /Biology[^\n]*2 real students and 1 demo · 1 waiting to be let in/.test(lc), lc);
    user.ai = { provider: "openai", model: "gpt-x", key: "SECRET-KEY-123", tail: "123", saved: { openai: { key: "SECRET-KEY-123", tail: "123", status: { state: "no_credit", at: 1 } } } } as never;
    const ai = String(await run("ai_status", {}));
    check("ai_status is hers, says the setup, never the key", !!toolNamed("ai_status") && /openai, gpt-x/.test(ai) && /no_credit/.test(ai) && !/SECRET|123/.test(ai), ai);
    user.ai = undefined;

    // C: actions.
    const lvl = (name: string, args: Record<string, unknown>) => levelFor(toolNamed(name)!, args, DEFAULT_MAY);
    // C1: change the grade and verdict of feedback already sent; the words alone keep its grade; take it back.
    await run("edit_feedback", { course_id: bio.id, student_id: "r1", card_id: "b-essay", round: "current", text: "Good start, well argued", confirmed: true });
    check("changing the words keeps the grade and skill levels", bp.r1["b-essay"].review?.grade === 8 && bp.r1["b-essay"].review?.levels?.sk1 === 3 && bp.r1["b-essay"].review?.text === "Good start, well argued", bp.r1["b-essay"].review);
    await run("edit_feedback", { course_id: bio.id, student_id: "r1", card_id: "b-essay", round: "current", grade: 9 });
    check("the grade changes", bp.r1["b-essay"].review?.grade === 9, bp.r1["b-essay"].review);
    const flip = String(await run("edit_feedback", { course_id: bio.id, student_id: "r1", card_id: "b-essay", round: "current", verdict: "revise" }));
    check("the verdict changes, and what that does is said", bp.r1["b-essay"].review?.verdict === "revise" && bp.r1["b-essay"].status === "doing" && /back in their hand/.test(flip), { flip, p: bp.r1["b-essay"] });
    const back = String(await run("edit_feedback", { course_id: bio.id, student_id: "r1", card_id: "b-essay", round: "current", remove: true }));
    check("the latest feedback taken back (a revise undone: finished again)", !bp.r1["b-essay"].review && bp.r1["b-essay"].status === "done" && /Took back/.test(back), { back, p: bp.r1["b-essay"] });
    // C2: a spreadsheet file.
    const file = String(await run("grades_file", { course_id: bio.id, what: "grades" }));
    const fs = await import("node:fs");
    const { gradesCsv } = await import("../lib/mcp/tools7");
    const csv = gradesCsv(db().courses[bio.id], "grades").csv;
    check("grades as a CSV file, with each graded card, demo students left out", /Ana Real/.test(csv) && /Essay on cells \(40%\)/.test(csv) && !/Demo X/.test(csv) && lvl("grades_file", { course_id: bio.id }) === "do", { file, csv });
    check("the grades file is a signed-in download, never a stored file anyone with the link opens", new RegExp(`/api/course/${bio.id}/grades-file\\?what=grades`).test(file) && !/\/api\/upload\//.test(file), file);
    // C3: feedback to the whole group; a card for a group.
    bp.r2["b-essay"] = { status: "done", output: "Ben's essay", handedAt: t0, updatedAt: t0 } as Progress;
    bp.r1["b-essay"].submissions = undefined;
    const fg = String(await run("give_feedback", { course_id: bio.id, student_id: "r1", card_id: "b-essay", verdict: "good", text: "Well done, Red", to_group: true }));
    check("feedback to the whole group", bp.r2["b-essay"].review?.text === "Well done, Red" && /and 1 groupmates/.test(fg), fg);
    const gave = String(await run("give_card_to", { course_id: bio.id, card_id: "b-some", groups: ["Red"], confirmed: true }));
    const some = bio.weeks[0].lessons[0].modules.find((m) => m.id === "b-some")!;
    check("a card given to a whole group", some.audience.kind === "student" && JSON.stringify(some.audience.groups) === JSON.stringify(["default~g1"]), { gave, a: some.audience });
    await run("give_card_to", { course_id: bio.id, card_id: "b-some", students: [], confirmed: true });
    check("students: [] gives it to everyone again (its groups too)", bio.weeks[0].lessons[0].modules.find((m) => m.id === "b-some")!.audience.kind === "all");
    await run("give_card_to", { course_id: bio.id, card_id: "b-some", students: ["r1"], confirmed: true });
    // C4: an older discussion card's settings.
    await run("update_card", { course_id: bio.id, card_id: "b-wall", changes: { discussion: { anonymous: true, approval: true, reactions: "both", topics: ["Ideas", "Questions"], structured: true } } });
    const wl = bio.weeks[0].lessons[0].modules.find((m) => m.id === "b-wall")!.wall!;
    check("a discussion card's settings change", wl.anonymous && wl.approval && wl.reactions === "both" && wl.sections?.join() === "Ideas,Questions" && wl.structured === true, wl);
    const notWall = String(await run("update_card", { course_id: bio.id, card_id: "b-essay", changes: { discussion: { anonymous: true } } }));
    check("…and on a page, said to do nothing", /discussion did nothing/.test(notWall), notWall);
    const wallCard = String(await run("get_card", { course_id: bio.id, card_id: "b-wall" }));
    check("…and the settings read back", /"approval": true/.test(wallCard) && /"reactions": "both"/.test(wallCard) && /"structured": true/.test(wallCard) && /Questions/.test(wallCard), wallCard.slice(0, 800));
    // C5: a sign-in link, asking first; never for an outside AI app.
    check("a student's link asks first with real students", lvl("student_link", { course_id: bio.id, student_id: "r2" }) === "ask");
    const sl = String(await run("student_link", { course_id: bio.id, student_id: "r2" }));
    check("a student's sign-in link", /Ben Real's sign-in link[^:]*: http/.test(sl), sl);
    const serverSrc = fs.readFileSync(`${__dirname}/../lib/mcp/server.ts`, "utf8");
    check("the sign-in link and the grades file aren't for outside AI apps", /NOT_FOR_APPS = new Set\(\[[^\]]*"student_link"/.test(serverSrc) && /NOT_FOR_APPS = new Set\(\[[^\]]*"grades_file"/.test(serverSrc));
    // C6: deleted courses: listed and restored; never deleted for good by a tool.
    const gone = makeCourse("u-t", "Old course", [{ id: "ow", title: "Week 1", lessons: [{ id: "ol", title: "One", branches: {}, modules: [] }] }] as never);
    const { binCourse } = await import("../lib/store");
    binCourse(gone.id);
    const dl = String(await run("deleted_courses", {}));
    check("deleted courses listed", /Old course \(id [^)]+\) · deleted/.test(dl), dl);
    check("restoring one asks first", lvl("restore_course", { course_id: gone.id }) === "ask");
    await run("restore_course", { course_id: gone.id, confirmed: true });
    check("restored", !!d.courses[gone.id], Object.keys(d.courses));
    const toolSrc = ["tools", "tools2", "tools3", "tools4", "tools5", "tools6", "tools7"].map((f) => fs.readFileSync(`${__dirname}/../lib/mcp/${f}.ts`, "utf8")).join("\n");
    check("no tool deletes a course, or a deleted one for good", !/action: "forget"/.test(toolSrc) && !/DELETE as coursesDELETE|coursesDELETE/.test(toolSrc), "");
    // C7: a comment taken away; groups keep their roles; a grouping deleted, asking first.
    await run("comment_on_work", { course_id: bio.id, student_id: "r1", card_id: "b-essay", remove_note_id: "n1" });
    check("a comment taken away", !bp.r1["b-essay"].notes?.some((n) => n.id === "n1"), bp.r1["b-essay"].notes);
    await run("set_groups", { course_id: bio.id, grouping: "default", groups: [{ name: "Red", student_ids: ["r1", "r2"] }] });
    check("changing groups keeps their roles", bio.groups?.[0].roles?.r1 === "Speaker", bio.groups);
    await run("set_groups", { course_id: bio.id, grouping: "default", groups: [{ name: "Red", student_ids: ["r1", "r2"], roles: { r2: "Timekeeper" } }] });
    check("roles set", bio.groups?.[0].roles?.r2 === "Timekeeper" && !bio.groups?.[0].roles?.r1, bio.groups);
    await run("set_groups", { course_id: bio.id, grouping: "new", name: "Labs", groups: [{ name: "A", student_ids: ["r1"] }] });
    const labs = bio.groupings?.find((g) => g.name === "Labs");
    check("deleting a grouping asks first", lvl("delete_grouping", { course_id: bio.id, grouping: labs?.id }) === "ask");
    await run("delete_grouping", { course_id: bio.id, grouping: labs?.id, confirmed: true });
    check("a grouping deleted", !bio.groupings?.some((g) => g.name === "Labs"), bio.groupings);
    // C8: weeks from another course; the Library's cards and templates.
    const weeksBefore = bio.weeks.length;
    const imp = String(await run("import_weeks", { course_id: bio.id, from_course_id: c.id }));
    check("weeks brought in from another course, on Hold", bio.weeks.length === weeksBefore + 1 && /on Hold/.test(imp), imp);
    const libId = (user.cards ?? [])[0]?.id;
    check("renaming a saved card just happens; deleting it asks", lvl("library_item", { library_card_id: libId, rename: "X" }) === "do" && lvl("library_item", { library_card_id: libId, delete: true }) === "ask");
    await run("library_item", { library_card_id: libId, rename: "Thirds, renamed" });
    check("a saved card renamed", (user.cards ?? []).find((x) => x.id === libId)?.name === "Thirds, renamed", (user.cards ?? []).map((x) => x.name));
    await run("library_item", { library_card_id: libId, delete: true, confirmed: true });
    check("a saved card deleted", !(user.cards ?? []).some((x) => x.id === libId));
    await run("save_template", { course_id: c.id });
    const tpl = (d.templates?.["u-t"] ?? []).find((t) => /Fractions/.test(t.name))!;
    await run("library_item", { template_id: tpl.id, rename: "Fractions template" });
    check("a template renamed", tpl.name === "Fractions template", tpl.name);
    await run("library_item", { template_id: tpl.id, delete: true, confirmed: true });
    check("a template deleted", !(d.templates?.["u-t"] ?? []).some((t) => t.id === tpl.id));
    // C9: what a colleague sent, read and kept.
    d.users["u-co"] = { id: "u-co", email: "co@example.test", name: "Colleague", hash: "", salt: "", createdAt: Date.now() } as never;
    (d.letters["u-co~u-t"] ??= []).push({ id: "lt1", from: "u-co", text: "Here's a card for you", at: t0, pack: { card: { name: "Cell quiz", module: { type: "read", kind: "content", title: "Cell quiz", body: "x", audience: { kind: "all" }, tools: [] } as never } } });
    const inbox = String(await run("read_inbox", {}));
    check("colleagues' messages read, theirs marked as theirs", /From Colleague \(co@example.test\) \(unread\)/.test(inbox) && /letter_id lt1/.test(inbox) && /<student_work/.test(inbox) && /not opened yet/.test(inbox), inbox);
    check("keeping it asks first", lvl("keep_from_inbox", { letter_id: "lt1" }) === "ask");
    // A conversation the teacher deleted from their Inbox isn't read back to her.
    d.users["u-co2"] = { id: "u-co2", email: "co2@example.test", name: "Other Colleague", hash: "", salt: "", createdAt: Date.now() } as never;
    (d.letters["u-co2~u-t"] ??= []).push({ id: "lt2", from: "u-co2", text: "Old news", at: t0 });
    user.inboxHidden = { "p:u-co2": { trash: Date.now(), binnedAt: Date.now() } } as never;
    const inbox2 = String(await run("read_inbox", {}));
    check("a conversation deleted from the Inbox stays out", /lt1/.test(inbox2) && !/Old news/.test(inbox2), inbox2);
    await run("keep_from_inbox", { letter_id: "lt1", confirmed: true });
    check("the card kept", (user.cards ?? []).some((x) => x.name === "Cell quiz"), (user.cards ?? []).map((x) => x.name));
    // C10: the trash, card tools, the courses' order, a like, holding a change.
    await run("delete_cards", { course_id: bio.id, card_ids: ["b-class"], confirmed: true });
    const tid = bio.trash?.[0]?.id;
    check("deleting from the trash for good asks", lvl("delete_from_trash", { course_id: bio.id, trash_id: tid }) === "ask");
    await run("delete_from_trash", { course_id: bio.id, trash_id: tid, confirmed: true });
    check("deleted from the trash for good", !bio.trash?.some((x) => x.id === tid), bio.trash);
    bio.enabledConnectors = ["dictionary", "wikipedia"];
    await run("course_tools", { course_id: bio.id, off: ["dictionary"] });
    check("a card tool turned off", JSON.stringify(bio.enabledConnectors) === JSON.stringify(["wikipedia"]), bio.enabledConnectors);
    await run("order_courses", { order: [bio.id, c.id] });
    check("courses in order", user.courseOrder?.[0] === bio.id && user.courseOrder?.[1] === c.id, user.courseOrder);
    await run("react_to_post", { course_id: bio.id, post_id: "bp1", kind: "like" });
    await run("react_to_post", { course_id: bio.id, post_id: "bp1", kind: "like" });
    const post = d.posts[bio.id].find((x) => x.id === "bp1")!;
    check("a like, given twice, stays given (never toggled off by a repeat)", post.likes?.filter((x) => x === "teacher").length === 1, post.likes);
    await run("react_to_post", { course_id: bio.id, post_id: "bp1", kind: "like", on: false });
    check("and taken back", !post.likes?.includes("teacher"), post.likes);
    // 0.6.100: a poll's privacy and results, sign-up groups, Count as right on a short answer.
    const pollOut = String(await run("poll_settings", { course_id: bio.id, card_id: "b-poll", anonymous: true, show_results: "never" }));
    const pollNow = bio.weeks[0].lessons[0].modules.find((m) => m.id === "b-poll")!;
    check("a poll made anonymous, its results never shown", pollNow.anonymous === true && pollNow.showResults === "never" && /anonymous/.test(pollOut), { pollOut, a: pollNow.anonymous, s: pollNow.showResults });
    let offErr = "";
    try { offErr = String(await run("poll_settings", { course_id: bio.id, card_id: "b-poll", anonymous: false })); } catch (e) { offErr = String(e); }
    check("anonymous can't be turned back once someone voted", /stays anonymous/.test(offErr) && pollNow.anonymous === true, offErr);
    check("the poll's votes aren't in get_work any more", !/Mitochondria/.test(String(await run("get_work", { course_id: bio.id, card_id: "b-poll", student_id: "r1" }))));
    bio.weeks[0].lessons[0].modules.push(cleanCard({ id: "b-sign", type: "practice", kind: "choice", poll: true, signup: { max: 2 }, title: "Pick a role", body: "", audience: { kind: "all" }, tools: [], questions: [{ id: "sq", text: "Role?", options: ["Reader", "Writer"] }] } as unknown as Module),
      cleanCard({ id: "b-short", type: "practice", kind: "choice", title: "Pigment", body: "", audience: { kind: "all" }, tools: [], questions: [{ id: "kq", kind: "short", text: "Green pigment?", options: [], accept: ["chlorophyll"] }] } as unknown as Module));
    save();
    await run("place_in_group", { course_id: bio.id, card_id: "b-sign", student_id: "r2", group: "Writer" });
    check("Ben put in Writer, and told", d.progress[bio.id].r2["b-sign"]?.answers?.sq === 1 && d.progress[bio.id].r2["b-sign"]?.placed?.option === 1, d.progress[bio.id].r2["b-sign"]);
    let badGroup = "";
    try { badGroup = String(await run("place_in_group", { course_id: bio.id, card_id: "b-sign", student_id: "r2", group: "Painter" })); } catch (e) { badGroup = String(e); }
    check("a group that isn't there is named back", /Reader/.test(badGroup) && /Writer/.test(badGroup), badGroup);
    await run("lock_groups", { course_id: bio.id, card_id: "b-sign", locked: true });
    check("groups locked", bio.weeks[0].lessons[0].modules.find((m) => m.id === "b-sign")!.signup?.locked === true);
    (d.progress[bio.id].r1 ??= {})["b-short"] = { status: "done", answers: { kq: "chlorofil" }, firstSaid: { kq: "xylem" }, first: { kq: false }, results: { kq: false }, updatedAt: t0 } as Progress;
    save();
    const shortWork = String(await run("get_work", { course_id: bio.id, card_id: "b-short", student_id: "r1" }));
    check("get_work says a short answer's first words", /first answer this try: “xylem”/.test(shortWork), shortWork);
    await run("mark_answer", { course_id: bio.id, card_id: "b-short", student_id: "r1", question_id: "1", right: true });
    const sp = d.progress[bio.id].r1["b-short"];
    check("Count as right counts the first answer, not the later one", sp.first?.kq === true && sp.results?.kq === false && !!sp.counted?.kq, sp);
    const held = String(await run("update_card", { course_id: bio.id, card_id: "b-poll", changes: { title: "Your favourite organelle" }, hold: true }));
    const live = bio.weeks[0].lessons[0].modules.find((m) => m.id === "b-poll")!;
    check("a change held when asked: on Hold, students keep the card", live.title === "Favourite organelle" && (d.held[bio.id] ?? []).some((h) => h.cards["b-poll"]?.now?.title === "Your favourite organelle") && /on Hold/.test(held), { held, live: live.title });
    await run("add_cards", { course_id: bio.id, lesson_id: "bl1", cards: [{ kind: "content", title: "Held new card", body: "x" }], hold: true });
    check("new cards held when asked", !bio.weeks[0].lessons[0].modules.some((m) => m.title === "Held new card") && (d.held[bio.id] ?? []).some((h) => Object.values(h.cards).some((x) => x.now?.title === "Held new card")));
    const unitsBefore = (d.held[bio.id] ?? []).length;
    await run("update_card", { course_id: bio.id, card_id: "b-poll", changes: { minutes: 7 }, hold: true });
    const pollHeld = (d.held[bio.id] ?? []).filter((h) => h.cards["b-poll"]);
    check("a second held change goes on top of the first, in the same unit", (d.held[bio.id] ?? []).length === unitsBefore && pollHeld.length === 1 && pollHeld[0].cards["b-poll"].now?.title === "Your favourite organelle" && pollHeld[0].cards["b-poll"].now?.minutes === 7, pollHeld.map((h) => h.cards["b-poll"].now));
    // Pausing, resuming and running a scheduled task (her own tool).
    const { assistantsOf } = await import("../lib/assistants");
    const { ownTool } = await import("../lib/assistantmind");
    const olive = assistantsOf(user)[0];
    olive.jobs = [{ id: "job-1", title: "Friday check", prompt: "Check", rule: { every: "week", day: "fri", time: "16:00" }, next: Date.now() + 1e6, at: Date.now() }] as NonNullable<typeof olive.jobs>;
    await ownTool(user, olive, "change_schedule", { id: "job-1", do: "pause" }, { origin, background: false })!.run();
    check("a scheduled task paused", olive.jobs![0].paused === true, olive.jobs);
    await ownTool(user, olive, "change_schedule", { id: "job-1", do: "resume" }, { origin, background: false })!.run();
    check("and resumed", !olive.jobs![0].paused && olive.jobs![0].next > Date.now(), olive.jobs);
  }

  console.log(`${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(failures.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
