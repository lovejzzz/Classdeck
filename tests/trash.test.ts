// The trash: what's deleted (cards, lessons, weeks, whole courses) waits 30 days to be put back, exactly as it was, and
// is gone for good after; what an AI deletes goes the same way, and only after the teacher's yes.
// Runs in a throwaway folder so it never touches real data:
//   d=$(mktemp -d) && (cd "$d" && npx tsx --tsconfig <repo>/tsconfig.json <repo>/tests/trash.test.ts)
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { binCourse, db, purgeCourse, restoreCourse, save } from "../lib/store";
import { makeCourse } from "../lib/newcourse";
import { cleanCard } from "../lib/cleancard";
import { sealKey } from "../lib/aifeedback";
import { answerProposal, assistantsOf, talk } from "../lib/assistants";
import { runTool, toolNamed, previewOf } from "../lib/assistanttools";
import { sweepUploads } from "../lib/sweep";
import { op } from "../lib/mcp/tools";
import { TRASH_FROM, TRASH_MS, keepTrash } from "../lib/trash";
import type { Module, Progress, TrashEntry } from "../lib/types";

if (!process.cwd().includes("tmp") && !process.cwd().includes("T/")) { console.error("Run this from a temporary folder (see the top of the file)."); process.exit(1); }

let passed = 0;
const failures: string[] = [];
const check = (name: string, ok: boolean, detail?: unknown) => { if (ok) passed++; else failures.push(`${name} — ${JSON.stringify(detail)?.slice(0, 400)}`); };

let script: object[] = [];
globalThis.fetch = (async () => {
  const content = JSON.stringify(script.shift() ?? { reply: "(out of script)" });
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
}) as typeof fetch;

const card = (id: string, title: string, extra: Partial<Module> = {}) => cleanCard({ id, type: "submit", kind: "answer", title, body: "Write.", audience: { kind: "all" }, tools: [], ...extra } as Module);
const rows = (id: string) => {
  const conn = new DatabaseSync(path.join(process.cwd(), ".data", "questhand.db"));
  const out = Object.fromEntries((conn.prepare("SELECT k, v FROM kv WHERE k LIKE ?").all(`%:${id}`) as { k: string; v: string }[]).map((r) => [r.k, r.v]));
  conn.close();
  return out;
};

async function main() {
  const d = db();
  d.users["u-t"] = { id: "u-t", email: "t@example.test", name: "Teacher", hash: "", salt: "", createdAt: Date.now() };
  const user = d.users["u-t"];
  user.ai = { provider: "openai", model: "gpt-new", key: sealKey("sk-teacher"), tail: "cher" };
  const origin = "http://x";

  // —— A whole course: into the trash, back exactly as it was ——
  const quiz = card("m-q", "Which is bigger?", { type: "practice", kind: "quiz", questions: [{ id: "q1", text: "1/2 or 1/3?", options: ["1/2", "1/3"], answer: 0, next: [null, "l2"] }] } as unknown as Partial<Module>);
  const c = makeCourse("u-t", "Fractions", [
    { id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Halves", branches: {}, modules: [quiz, card("m-a", "Draw a half")] }, { id: "l2", title: "Thirds again", branches: {}, modules: [card("m-b", "Draw a third")] }] },
    { id: "w2", title: "Week 2", lessons: [{ id: "l3", title: "Quarters", branches: {}, modules: [card("m-c", "Draw a quarter")] }] },
  ]);
  c.students = [{ id: "s1", name: "Omar Haddad", userId: "u-s1" } as never, { id: "s2", name: "Sam Okafor" } as never];
  ((d.progress[c.id] ??= {})["s1"] ??= {})["m-a"] = { status: "done", output: "A half, shaded.", handedAt: Date.now(), updatedAt: Date.now() } as Progress;
  (d.posts[c.id] ??= []).push({ id: "p1", moduleId: "m-a", studentId: "s1", text: "Mine", at: Date.now() } as never);
  d.uploads["abc123.png"] = { by: "u:u-t", size: 10, at: Date.now() };
  c.cover = { image: "/api/upload/abc123.png" } as never;
  d.sessions["sess-1"] = { kind: "student", courseId: c.id, studentId: "s1", exp: Date.now() + 1e6 } as never;
  save();
  const before = rows(c.id);
  check("the course has rows to keep", Object.keys(before).length >= 3 && !!before[`courses:${c.id}`], Object.keys(before));

  // (A server whose data was loaded before the trash existed has no list of deleted courses yet.)
  delete (d as { binned?: unknown }).binned;
  binCourse(c.id, undefined, Date.now());
  check("deleted: gone from the site", !d.courses[c.id] && !d.progress[c.id] && !d.posts[c.id]);
  check("deleted: in the trash", !!d.binned[c.id] && d.binned[c.id].title === "Fractions" && d.binned[c.id].ownerId === "u-t");
  check("deleted: its students are signed out", !d.sessions["sess-1"]);
  const binnedRows = rows(c.id);
  check("deleted: one row in the database, the course's own gone", Object.keys(binnedRows).join() === `binned:${c.id}`, Object.keys(binnedRows));
  const sweep1 = await sweepUploads(Date.now());
  check("its files stay while it's in the trash", !!d.uploads["abc123.png"] && !d.uploads["abc123.png"].unused && !sweep1.deleted.includes("abc123.png"), sweep1);

  check("restored", restoreCourse(c.id) === null);
  const after = rows(c.id);
  check("restored: every row as it was", JSON.stringify(after) === JSON.stringify(before), { before: Object.keys(before), after: Object.keys(after) });
  check("restored: twice says so", restoreCourse(c.id) !== null);

  // A join code someone took meanwhile: a new one.
  binCourse(c.id);
  const other = makeCourse("u-t", "Other", [{ id: "w1", title: "Week 1", lessons: [{ id: "lx", title: "X", branches: {}, modules: [] }] }]);
  other.joinCode = (d.binned[c.id].data.courses as { joinCode: string }).joinCode;
  restoreCourse(c.id);
  check("restored: a taken join code is new", d.courses[c.id].joinCode !== other.joinCode && !!d.courses[c.id].joinCode);

  // 30 days: kept until then, gone for good after (with its own files).
  const at = Date.now();
  binCourse(c.id, undefined, at);
  await sweepUploads(at + TRASH_MS - 60_000);
  check("still in the trash a minute before its 30 days", !!d.binned[c.id]);
  const late = await sweepUploads(at + TRASH_MS + 60_000);
  check("gone for good after 30 days", !d.binned[c.id] && !d.courses[c.id], Object.keys(d.binned));
  check("its own files go with it", !d.uploads["abc123.png"] && late.deleted.includes("abc123.png"), late);
  check("purging what isn't there is nothing", purgeCourse("nope").length === 0);

  // —— Cards, lessons and weeks: a course's trash keeps 30 days, not a count ——
  const old = (id: string, t: number): TrashEntry => ({ id, at: t, title: id, lessons: [], inbound: [] });
  const now = TRASH_FROM + 40 * 24 * 3600_000;
  const kept = keepTrash([old("ancient", TRASH_FROM - 90 * 24 * 3600_000), old("old", now - TRASH_MS - 1000), old("new", now - 1000)], now) ?? [];
  check("older than 30 days goes", kept.map((e) => e.id).join() === "new", kept.map((e) => e.id));
  const fresh = keepTrash([old("before-release", TRASH_FROM - 90 * 24 * 3600_000)], TRASH_FROM + 1000) ?? [];
  check("entries from before this release count from it", fresh.length === 1);
  const many = keepTrash(Array.from({ length: 80 }, (_, i) => old(`e${i}`, now - i)), now) ?? [];
  check("more than 30 at once are all kept", many.length === 80, many.length);

  // —— What an AI deletes: shown first, done only once confirmed, and in the trash ——
  const live = makeCourse("u-t", "Live", [
    { id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Halves", branches: {}, modules: [card("m-q", "Which is bigger?", { type: "practice", kind: "quiz", questions: [{ id: "q1", text: "1/2 or 1/3?", options: ["1/2", "1/3"], answer: 0, next: [null, "l2"] }] } as unknown as Partial<Module>), card("m-a", "Draw a half")] }, { id: "l2", title: "Thirds again", branches: {}, modules: [card("m-b", "Draw a third")] }] },
    { id: "w2", title: "Week 2", lessons: [{ id: "l3", title: "Quarters", branches: {}, modules: [card("m-c", "Draw a quarter")] }] },
  ]);
  live.students = [{ id: "s1", name: "Omar Haddad" } as never, { id: "s2", name: "Sam Okafor" } as never];
  ((d.progress[live.id] ??= {})["s1"] ??= {})["m-a"] = { status: "done", output: "A half.", handedAt: Date.now(), updatedAt: Date.now() } as Progress;
  const shown = await runTool(user, origin, "delete_cards", { course_id: live.id, card_ids: ["m-a"] }, "Claude");
  check("a first call says what goes and whose work is on it", /Draw a half/.test(shown) && /1 student has work/.test(shown) && /confirmed: true/.test(shown), shown);
  check("a first call deletes nothing", live.weeks[0].lessons[0].modules.some((m) => m.id === "m-a") && !live.trash?.length);
  const done = await runTool(user, origin, "delete_cards", { course_id: live.id, card_ids: ["m-a"], confirmed: true }, "Claude");
  check("confirmed: deleted", /Deleted “Draw a half”/.test(done) && !live.weeks[0].lessons[0].modules.some((m) => m.id === "m-a"), done);
  check("confirmed: in the trash, saying who", live.trash?.length === 1 && live.trash[0].by === "Claude", live.trash);
  check("the student's work stays", !!d.progress[live.id].s1["m-a"]);
  const list = await runTool(user, origin, "list_trash", { course_id: live.id });
  check("the trash lists it with days left", /Draw a half/.test(list) && /by Claude/.test(list) && /days left/.test(list), list);
  // Put back: Undealt, on the map, waiting for Deal (students get it again only then).
  const ctx = { user, origin };
  const { overlay } = await import("../lib/held");
  const undealt = (id: string) => (d.held[id] ?? []).filter((h) => h.back);
  const liveIn = (c: typeof live) => new Set(c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => m.id))));
  const dealAll = async (c: typeof live) => {
    const units = d.held[c.id] ?? [];
    const shown = new Map(overlay(c.weeks.flatMap((w) => w.lessons), units).map((l) => [l.id, l]));
    for (const w of c.weeks) w.lessons = w.lessons.map((l) => shown.get(l.id) ?? l);
    await op(ctx, c.id, { op: "hold", put: [], drop: units.map((h) => h.id) });
  };
  const back = await runTool(user, origin, "restore_from_trash", { course_id: live.id, trash_id: live.trash![0].id });
  check("restored: Undealt, not live yet", /Undealt/.test(back) && !liveIn(live).has("m-a") && undealt(live.id)[0]?.cards["m-a"]?.lesson === "l1" && !live.trash, { back, held: d.held[live.id] });
  await dealAll(live);
  check("dealt: back in its place", live.weeks[0].lessons[0].modules[1]?.id === "m-a" && !d.held[live.id], live.weeks[0].lessons[0].modules.map((m) => m.id));

  // A lesson an answer deals: back where it was, still dealt by that answer; its cards Undealt.
  const lessonGo = await runTool(user, origin, "delete_lesson", { course_id: live.id, lesson_id: "l2", confirmed: true });
  check("a lesson goes into the trash", /Deleted “Thirds again”/.test(lessonGo) && !live.weeks[0].lessons.some((l) => l.id === "l2") && live.trash?.[0].unit?.kind === "lesson", lessonGo);
  check("its answer no longer deals it", !JSON.stringify(live.weeks[0].lessons[0].modules[0].questions).includes("l2"));
  await runTool(user, origin, "restore_from_trash", { course_id: live.id, trash_id: live.trash![0].id });
  check("the lesson is back, in its place, its cards Undealt", live.weeks[0].lessons[1]?.id === "l2" && !live.weeks[0].lessons[1].modules.length && !!undealt(live.id)[0]?.cards["m-b"], live.weeks[0].lessons.map((l) => l.id));
  check("its answer deals it again", JSON.stringify(live.weeks[0].lessons[0].modules[0].questions?.[0].next) === JSON.stringify([null, "l2"]), live.weeks[0].lessons[0].modules[0].questions?.[0].next);
  await dealAll(live);
  check("dealt: its card is in it", live.weeks[0].lessons[1].modules[0]?.id === "m-b");

  const weekGo = await runTool(user, origin, "delete_week", { course_id: live.id, week_id: "w2", confirmed: true });
  check("a week goes into the trash", /Deleted “Week 2”/.test(weekGo) && live.weeks.length === 1, weekGo);
  await runTool(user, origin, "restore_from_trash", { course_id: live.id, trash_id: live.trash![0].id });
  await dealAll(live);
  check("the week is back, with its lesson and card", live.weeks[1]?.id === "w2" && live.weeks[1].lessons[0]?.modules[0]?.id === "m-c", live.weeks.map((w) => w.id));
  // A week's last lesson takes its week along, and both come back where they were.
  const soloGo = await runTool(user, origin, "delete_lesson", { course_id: live.id, lesson_id: "l3", confirmed: true });
  check("a week's last lesson takes the week", /Deleted/.test(soloGo) && live.weeks.length === 1 && live.trash?.[0].unit?.kind === "week", { soloGo, t: live.trash?.[0].unit?.kind });
  await runTool(user, origin, "restore_from_trash", { course_id: live.id, trash_id: live.trash![0].id });
  await dealAll(live);
  check("its week is back too, in its place", live.weeks[1]?.id === "w2" && live.weeks[1].title === "Week 2" && live.weeks[1].lessons[0]?.id === "l3", live.weeks.map((w) => [w.id, w.lessons.map((l) => l.id)]));
  const lastOne = await runTool(user, origin, "delete_week", { course_id: (makeCourse("u-t", "One", [{ id: "w1", title: "W", lessons: [{ id: "lo", title: "L", branches: {}, modules: [] }] }])).id, week_id: "w1" });
  check("a course's only week can't go", /at least one week/.test(lastOne), lastOne);

  // A card in a lesson that an answer in another lesson deals: dealt by it again once it's dealt.
  const wired = makeCourse("u-t", "Wired", [
    { id: "w1", title: "Week 1", lessons: [{ id: "la", title: "A", branches: {}, modules: [card("m-src", "Pick", { type: "practice", kind: "quiz", questions: [{ id: "q1", text: "?", options: ["x", "y"], answer: 0, next: [null, "m-dst"] }] } as unknown as Partial<Module>)] }, { id: "lb", title: "B", branches: {}, modules: [card("m-dst", "Follow-up")] }] },
  ]);
  const nextOf = () => JSON.stringify(wired.weeks[0].lessons[0].modules[0].questions?.[0].next ?? null);
  await op(ctx, wired.id, { op: "deleteLesson", lessonId: "lb" });
  check("its answer lets go of the card", !nextOf().includes("m-dst"));
  await op(ctx, wired.id, { op: "trashRestore", id: wired.trash![0].id });
  check("Undealt: the answer waits", !nextOf().includes("m-dst"), nextOf());
  await dealAll(wired);
  check("dealt: the answer deals that card again", nextOf() === JSON.stringify([null, "m-dst"]), nextOf());

  // Discarded instead: back to the trash, as it was.
  await op(ctx, wired.id, { op: "deleteLesson", lessonId: "lb" });
  await op(ctx, wired.id, { op: "trashRestore", id: wired.trash![0].id });
  const u = undealt(wired.id)[0];
  await op(ctx, wired.id, { op: "hold", put: [], drop: [u.id] });
  check("discarded: its cards back in the trash", !d.held[wired.id] && wired.trash?.length === 1 && wired.trash[0].lessons[0]?.cards[0]?.m.id === "m-dst" && wired.trash[0].inbound.some((w) => w.to === "m-dst"), wired.trash);
  await op(ctx, wired.id, { op: "trashRestore", id: wired.trash![0].id });
  await dealAll(wired);
  check("and from there, dealt, dealt by its answer", liveIn(wired).has("m-dst") && nextOf() === JSON.stringify([null, "m-dst"]), nextOf());

  // Two held units joined (the page drops one id): nothing goes back to the trash.
  await op(ctx, wired.id, { op: "deleteLesson", lessonId: "lb" });
  await op(ctx, wired.id, { op: "trashRestore", id: wired.trash![0].id });
  const u2 = undealt(wired.id)[0];
  await op(ctx, wired.id, { op: "hold", put: [{ id: "h-joined", kept: true, cards: u2.cards }], drop: [u2.id] });
  check("joined: still on Hold, not in the trash", !wired.trash?.length && !!d.held[wired.id]?.some((h) => h.cards["m-dst"]), { t: wired.trash, h: d.held[wired.id] });
  await dealAll(wired);

  // What was on Hold for a card comes back with it, in the same unit, as the teacher last left it.
  d.held[wired.id] = [{ id: "h-1", at: Date.now(), kept: true, cards: { "m-dst": { lesson: "lb", after: null, now: card("m-dst", "Follow-up, edited") }, "m-n2": { lesson: "lb", after: "m-dst", now: card("m-n2", "New two") } } } as never];
  await op(ctx, wired.id, { op: "deleteLesson", lessonId: "lb" });
  await op(ctx, wired.id, { op: "trashRestore", id: wired.trash![0].id });
  const one = d.held[wired.id] ?? [];
  check("one Undealt unit, the latest version, new cards too", one.length === 1 && !!one[0].back && one[0].cards["m-dst"]?.now?.title === "Follow-up, edited" && !!one[0].cards["m-n2"], one);
  await dealAll(wired);

  // Undo of a delete (the map's structure step, bringing it back): what dealt its cards deals them again.
  const shapeBefore = structuredClone(wired.weeks);
  await op(ctx, wired.id, { op: "deleteLesson", lessonId: "lb" });
  await op(ctx, wired.id, { op: "structure", weeks: shapeBefore, gone: [], add: ["lb"] });
  check("undo: the lesson's back, out of the trash, still dealt", wired.weeks[0].lessons.some((l) => l.id === "lb") && !wired.trash?.length && nextOf() === JSON.stringify([null, "m-dst"]), { t: wired.trash?.length, next: nextOf() });

  // Redo of a delete (the map's structure step) puts the lesson in the trash too.
  const shape = structuredClone(wired.weeks);
  await op(ctx, wired.id, { op: "structure", weeks: [{ ...shape[0], lessons: [shape[0].lessons[0]] }], gone: ["lb"], add: [] });
  check("redo: gone from the course, in the trash", !wired.weeks[0].lessons.some((l) => l.id === "lb") && wired.trash?.[0]?.unit?.kind === "lesson", wired.trash?.map((e) => e.title));
  await op(ctx, wired.id, { op: "trashRestore", id: wired.trash![0].id });
  await dealAll(wired);
  check("and back from it", wired.weeks[0].lessons.some((l) => l.id === "lb" && l.modules.some((m) => m.id === "m-dst")));

  // A week put back doesn't move the days of the weeks after it.
  const dated = makeCourse("u-t", "Dated", [
    { id: "d1", title: "Week 1", date: "2030-01-07", lessons: [{ id: "x1", title: "L", branches: {}, modules: [card("m-d1", "One")] }] },
    { id: "d2", title: "Week 2", lessons: [{ id: "x2", title: "L", branches: {}, modules: [card("m-d2", "Two")] }] },
    { id: "d3", title: "Week 3", lessons: [{ id: "x3", title: "L", branches: {}, modules: [card("m-d3", "Three")] }] },
  ] as never);
  await op(ctx, dated.id, { op: "deleteWeek", weekId: "d2" });
  const startOf3 = JSON.stringify(dated.weeks.find((w) => w.id === "d3"));
  await op(ctx, dated.id, { op: "trashRestore", id: dated.trash![0].id });
  const { weekStarts } = await import("../lib/dates");
  check("a restored week keeps the next weeks' days", weekStarts(dated).get("d3")?.date === "2030-01-21" && weekStarts(dated).get("d2")?.date === "2030-01-14", { before: startOf3, after: weekStarts(dated).get("d3") });

  // A new course never takes the id of one in the trash, and one in the trash is never written over.
  const f1 = makeCourse("u-t", "Same name", [{ id: "w1", title: "W", lessons: [{ id: "lx", title: "L", branches: {}, modules: [card("m-1", "First")] }] }]);
  binCourse(f1.id);
  const f2 = makeCourse("u-t", "Same name", [{ id: "w1", title: "W", lessons: [{ id: "lx", title: "L", branches: {}, modules: [card("m-2", "Second")] }] }]);
  check("a new course with the same name gets its own id", f2.id !== f1.id, [f1.id, f2.id]);
  binCourse(f2.id);
  check("both wait in the trash", !!d.binned[f1.id] && !!d.binned[f2.id]);
  check("each restores to itself", restoreCourse(f1.id) === null && restoreCourse(f2.id) === null && d.courses[f1.id].weeks[0].lessons[0].modules[0].id === "m-1" && d.courses[f2.id].weeks[0].lessons[0].modules[0].id === "m-2");

  // There's no tool to delete a course, or to empty the trash.
  check("no tool deletes a course", !toolNamed("delete_course") && !toolNamed("empty_trash"));

  // —— Messages, grades, groups ——
  const msg = await runTool(user, origin, "message_students", { course_id: live.id, student_ids: ["s1"], text: "Lovely half." });
  check("a message is sent as the teacher", /Sent to Omar Haddad/.test(msg) && d.nudges[live.id]?.some((n) => n.studentId === "s1" && n.text === "Lovely half."), msg);
  const g1 = await runTool(user, origin, "set_grade", { course_id: live.id, student_id: "s1", grade: "A-" });
  const g2 = await runTool(user, origin, "set_grade", { course_id: live.id, student_id: "s1", grade: "B+" });
  check("a grade says what it was", /now B\+/.test(g2) && /was “A-”/.test(g2) && /was the worked-out one/.test(g1), [g1, g2]);
  const grades = await runTool(user, origin, "list_grades", { course_id: live.id });
  check("grades read back", /Omar Haddad.*grade B\+/.test(grades), grades);
  const groups = await runTool(user, origin, "set_groups", { course_id: live.id, grouping: "default", groups: [{ name: "Reds", student_ids: ["s1"] }, { name: "Blues", student_ids: ["s2"] }] });
  check("groups set", /Reds \(Omar Haddad\)/.test(groups) && live.groups?.length === 2, groups);
  const ids = Object.fromEntries((live.groups ?? []).map((g) => [g.name, g.id]));
  await runTool(user, origin, "set_groups", { course_id: live.id, grouping: "default", groups: [{ name: "Blues", student_ids: ["s2"] }, { name: "reds", student_ids: ["s1"] }] });
  const regrouped = Object.fromEntries((live.groups ?? []).map((g) => [g.name.toLowerCase(), g.id]));
  check("groups keep their ids by name, whatever the order", regrouped["blues group"] === ids["Blues Group"] && regrouped["reds group"] === ids["Reds Group"] && !!ids["Reds Group"], { ids, regrouped });
  const bad = await runTool(user, origin, "set_groups", { course_id: live.id, grouping: "default", groups: [{ name: "X", student_ids: ["nobody"] }] });
  check("a student who isn't there is said", /No student nobody/.test(bad), bad);

  // —— Olive: a deletion always waits for the teacher's Do it, even where she may build without asking ——
  const draft = makeCourse("u-t", "Draft", [{ id: "w1", title: "Week 1", lessons: [{ id: "l1", title: "Lesson", branches: {}, modules: [card("m-x", "Old card"), card("m-y", "Keep me")] }] }]);
  const a = assistantsOf(user)[0];
  script = [
    { tools: [{ name: "delete_cards", args: { course_id: draft.id, card_ids: ["m-x"], confirmed: true } }] },
    { reply: "It's waiting for your OK." },
  ];
  await talk(user, a, "Delete the old card.", undefined, false, origin);
  const pr = a.pending?.find((p) => p.name === "delete_cards");
  check("she asks, even with confirmed and build on Do it", !!pr && pr.state === "waiting" && draft.weeks[0].lessons[0].modules.some((m) => m.id === "m-x"), a.pending);
  check("the Do it card says what goes", /Old card/.test(pr?.text ?? "") && /trash for 30 days/.test(pr?.about ?? ""), pr);
  const yes = await answerProposal(user, a, pr!.id, true, origin);
  check("Do it deletes it, into the trash, by her", !draft.weeks[0].lessons[0].modules.some((m) => m.id === "m-x") && draft.trash?.[0].by === a.name, { yes, trash: draft.trash });
  const pv = previewOf(toolNamed("delete_lesson")!, { course_id: draft.id, lesson_id: "l1" }, { user, origin });
  check("a course's only lesson: the preview says it can't", /at least one lesson/.test(pv.about ?? ""), pv);

  console.log(`${passed} passed, ${failures.length} failed`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(failures.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
