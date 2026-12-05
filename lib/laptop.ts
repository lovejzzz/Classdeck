// Olive v0.1: her laptop. Work that takes a while, or needs a place of its own, runs here as a job (B4): a record on the
// server with its steps, what happened (events, for the laptop's screens), what it found, and where it got to, so it
// goes on after a restart and can be paused, sped up or stopped. The first job is walking a week as students (N1):
// a copy of the week in a hidden course, test students marked as hers walking it as different kinds of students, the
// problems they run into, then the copy and the test students cleared away. Only the result leaves the laptop: into
// the Inbox, and every fix goes through her changes (B3), for the teacher's Accept.
import { db, removeCourse, save, type User } from "./store";
import { lessonDates } from "./dates";
import type { Course, Module } from "./types";

export type LapEvent = { at: number; who?: string; card?: string; kind: "open" | "answer" | "wrong" | "handin" | "post" | "done" | "stuck" | "snag" | "note" | "step" | "teacher"; text: string };
export type Snag = { id: string; card?: string; cardTitle?: string; lesson?: string; kind: "stuck" | "no-help" | "check" | "time" | "due" | "talk" | "peer" | "skipped"; text: string; fix: string; state: "open" | "fixing" | "fixed" | "dismissed";
  /** An idea, not a problem (nothing's broken): listed apart, not counted as a thing to fix. */ idea?: boolean };
/** What counts as a thing to fix (not an idea, not a card she skipped, not set aside). */
export const toFix = (s: Snag) => s.state !== "dismissed" && !s.idea && s.kind !== "skipped";
export type LapStudent = { key: string; id?: string; name: string; color: string; how: string };
export type LapJob = {
  id: string; kind: "walk"; title: string;
  /** The course it's about, and the hidden copy it works in (while it does). */
  course: string; sandbox?: string;
  /** Whose (the teacher's user id) and which assistant (its name). */
  teacher: string; assistant: string;
  state: "running" | "paused" | "done" | "failed" | "cancelled";
  /** The plan: each step, and how far along. `at`: which card of the walk it got to (to go on from after a restart). */
  steps: { text: string; state: "todo" | "doing" | "done" }[]; at: number;
  /** What the walk covers: the lessons (ids) and their cards in order. */
  lessons: string[]; path: { id: string; title: string; lesson: string; kind: string }[];
  students: LapStudent[]; events: LapEvent[]; snags: Snag[];
  /** Said by the teacher from the Inbox while it ran (skip a card, go faster…). */
  skip: string[]; speed: number; notes: string[];
  started: number; updated: number; finished?: number; result?: string; error?: string;
  /** Sent to the Inbox (its summary, with a line in her conversation). */
  sent?: boolean;
};

const PEOPLE: LapStudent[] = [
  { key: "ava", name: "Test · Ava (Olive)", color: "#c97b4a", how: "careful: reads everything, answers right, writes full answers" },
  { key: "ben", name: "Test · Ben (Olive)", color: "#4b8bbe", how: "quick: does the least, short answers, replies to classmates" },
  { key: "kai", name: "Test · Kai (Olive)", color: "#6f9a4a", how: "struggling: answers wrong on purpose, to try the paths for wrong answers" },
];
const TEXT: Record<string, (m: Module) => string> = {
  ava: (m) => `Here is my answer to “${m.title}”. I read the card carefully and answered each part, with a reason for each point.`,
  ben: () => "Done, short answer.",
  kai: () => "I'm not sure what this asks.",
};
const PACE: Record<string, number> = { ava: 1, ben: 0.6, kai: 1.4 };

const uid = (p: string) => `${p}${Math.random().toString(36).slice(2, 10)}`;
const all = () => (db().laptop ??= {});
export const jobsOf = (userId: string): LapJob[] => all()[userId] ?? [];
export const jobOf = (userId: string, id: string) => jobsOf(userId).find((j) => j.id === id);
/** A course that's one of her hidden copies (never listed, exported, counted or joined). */
export const isSandbox = (c: Course | undefined) => !!c?.sandbox;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const running = new Set<string>();

function saveJob(j: LapJob) { j.updated = Date.now(); save(); }
function step(j: LapJob, i: number) { j.steps.forEach((s, k) => { s.state = k < i ? "done" : k === i ? "doing" : s.state === "done" ? "done" : "todo"; }); saveJob(j); }

/** Start walking lessons of a course as students (the week's lessons, or the ones named). */
export function startWalk(user: User, assistant: string, courseId: string, lessonIds?: string[]): LapJob {
  const c = db().courses[courseId];
  if (!c) throw new Error("There's no such course.");
  const lessons = c.weeks.flatMap((w) => w.lessons.map((l) => ({ w, l })));
  const want = lessonIds?.length ? lessons.filter((x) => lessonIds.includes(x.l.id) || lessonIds.includes(x.w.id)) : lessons.filter((x) => x.w.id === c.weeks[0]?.id);
  if (!want.length) throw new Error("There are no lessons to walk there.");
  const week = [...new Set(want.map((x) => x.w.title))];
  const path = want.flatMap((x) => x.l.modules.filter((m) => !m.optional || true).map((m) => ({ id: m.id, title: m.title, lesson: x.l.title, kind: m.kind ?? m.type })));
  const j: LapJob = {
    id: uid("lj-"), kind: "walk", title: `Walk-through of ${week.length === 1 ? week[0] : `${want.length} lessons`}`, course: courseId, teacher: user.id, assistant,
    state: "running", at: 0, lessons: want.map((x) => x.l.id), path,
    steps: [
      { text: "Making a copy to walk in, away from your students", state: "todo" },
      { text: "Making 3 test students, marked as mine", state: "todo" },
      { text: `Walking ${path.length} card${path.length === 1 ? "" : "s"} as Ava, Ben and Kai`, state: "todo" },
      { text: "Checking the cards over", state: "todo" },
      { text: "Clearing away the copy and the test students", state: "todo" },
    ],
    students: PEOPLE.map((p) => ({ ...p })), events: [], snags: [], skip: [], speed: 1, notes: [], started: Date.now(), updated: Date.now(),
  };
  (all()[user.id] ??= []).push(j);
  all()[user.id] = all()[user.id].slice(-12);
  save();
  void kick(user.id, j.id);
  return j;
}

/** What the teacher said about a job from the Inbox (through her): pause, go on, stop, faster, skip a card. */
export function steer(userId: string, id: string, what: "pause" | "resume" | "cancel" | "faster" | "skip", card?: string): string {
  const j = jobOf(userId, id);
  if (!j) return "There's no such job on the laptop.";
  if (what === "pause") { if (j.state === "running") j.state = "paused"; }
  else if (what === "resume") { if (j.state === "paused") { j.state = "running"; void kick(userId, id); } }
  else if (what === "cancel") { if (j.state === "running" || j.state === "paused") { j.state = "cancelled"; void cleanUp(j); } }
  else if (what === "faster") j.speed = Math.min(8, j.speed * 2);
  else if (what === "skip" && card) {
    const t = card.toLowerCase();
    const m = j.path.find((x) => x.id === card || x.title.toLowerCase().includes(t));
    if (!m) return `There's no card like “${card}” in the walk.`;
    j.skip = [...new Set([...j.skip, m.id])];
    j.events.push({ at: lastAt(j), who: "teacher", card: m.id, kind: "teacher", text: `You: skip “${m.title}”` });
  }
  saveJob(j);
  return `${j.title}: ${j.state}${j.speed > 1 ? ` (×${j.speed})` : ""}${what === "skip" ? `, skipping “${j.path.find((x) => j.skip.includes(x.id))?.title}”` : ""}.`;
}
const lastAt = (j: LapJob) => j.events.reduce((n, e) => Math.max(n, e.at), 0);

/** Run (or go on with) a job, once at a time. */
async function kick(userId: string, id: string) {
  const key = `${userId}:${id}`;
  if (running.has(key)) return;
  running.add(key);
  try { const j = jobOf(userId, id); if (j) await walk(j); }
  catch (e) { const j = jobOf(userId, id); if (j) { j.state = "failed"; j.error = String((e as Error).message ?? e).slice(0, 300); saveJob(j); void cleanUp(j); } console.error("[laptop]", e); }
  finally { running.delete(key); }
}

/** After a restart: jobs that were running go on; copies left behind by jobs that are over are cleared away. */
export function resumeLaptop() {
  for (const [uidv, list] of Object.entries(all())) for (const j of list) {
    if (j.state === "running") void kick(uidv, j.id);
    else if (j.sandbox && db().courses[j.sandbox]) void cleanUp(j);
  }
  // (A hidden copy whose job is gone: cleared too.)
  for (const c of Object.values(db().courses)) {
    const sb = c.sandbox;
    if (sb && !Object.values(all()).some((list) => list.some((j) => j.id === sb.job && (j.state === "running" || j.state === "paused")))) removeCourse(c.id);
  }
  save();
}

async function cleanUp(j: LapJob) {
  const sb = j.sandbox && db().courses[j.sandbox];
  // Only ever a course marked as this job's copy.
  if (sb && sb.sandbox?.job === j.id) removeCourse(sb.id);
  j.sandbox = undefined;
  saveJob(j);
}

/** Walking it: each step goes on from where it got to. */
async function walk(j: LapJob) {
  const user = db().users[j.teacher];
  if (!user) throw new Error("The teacher's account isn't here.");
  const { runTool } = await import("./assistanttools");
  const tools2 = await import("./mcp/tools2");
  const { op } = await import("./mcp/tools");
  const ctx = { user, origin: "http://localhost", by: j.assistant };
  const paced = async (ms: number) => { for (let left = ms / j.speed; left > 0; left -= 250) { await wait(Math.min(250, left)); if (j.state !== "running") return false; } return true; };
  const live = () => j.state === "running";

  // 1 · The copy: only the lessons it walks, in a course of its own that nobody sees.
  if (!j.sandbox || !db().courses[j.sandbox]) {
    step(j, 0);
    // (Built here, not with copy_course: the cards keep their ids, so what's found names the real cards.)
    const real = db().courses[j.course];
    if (!real) throw new Error("The course isn't here any more.");
    const weeks = structuredClone(real.weeks).map((w) => ({ ...w, lessons: w.lessons.filter((l) => j.lessons.includes(l.id)) })).filter((w) => w.lessons.length);
    const { makeCourse } = await import("./newcourse");
    const sb = makeCourse(user.id, `${j.title} (Olive's copy)`, weeks, { sandbox: { of: j.course, job: j.id }, access: { joinOpen: false, selfJoin: "approve" }, groups: structuredClone(real.groups ?? []), skills: structuredClone(real.skills ?? []), ...(real.enabledConnectors ? { enabledConnectors: [...real.enabledConnectors] } : {}) });
    const sid = sb.id;
    j.sandbox = sid;
    j.events.push({ at: 0, who: "olive", kind: "step", text: "Made a copy of the lessons to walk in" });
    saveJob(j);
  }
  const sb = db().courses[j.sandbox!];
  if (!live()) return;

  // 2 · Test students, marked as hers.
  if (j.students.some((s) => !s.id || !sb.students.some((x) => x.id === s.id))) {
    step(j, 1);
    for (const s of j.students) {
      await op(ctx, sb.id, { op: "addDemoStudent", name: s.name });
      s.id = db().courses[sb.id]!.students.find((x) => x.name === s.name)?.id;
      if (!(await paced(300))) return;
    }
    j.events.push({ at: 0, who: "olive", kind: "step", text: "Made Ava, Ben and Kai, test students marked as mine" });
    saveJob(j);
  }

  // 3 · The walk: card by card, each test student in turn, as their kind of student.
  step(j, 2);
  const clocks: Record<string, number> = Object.fromEntries(j.students.map((s) => [s.key, 0]));
  for (const e of j.events) if (e.who && e.who in clocks) clocks[e.who] = Math.max(clocks[e.who], e.at);
  for (; j.at < j.path.length; j.at++) {
    if (!live()) return;
    const p = j.path[j.at];
    const m = tools2 ? (db().courses[sb.id]!.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).find((x) => x.id === p.id)) : undefined;
    if (!m) continue;
    if (j.skip.includes(m.id)) { j.events.push({ at: Math.max(...Object.values(clocks)), who: "olive", card: m.id, kind: "note", text: `Skipped “${m.title}”, as you asked` }); saveJob(j); continue; }
    const k = m.kind ?? m.type;
    for (const s of j.students) {
      if (!live()) return;
      if (!s.id) continue;
      const mins = (m.minutes ?? 3) * PACE[s.key];
      j.events.push({ at: clocks[s.key], who: s.key, card: m.id, kind: "open", text: `${s.name.replace(/^Test · | \(Olive\)$/g, "")} opened “${m.title}”` });
      saveJob(j);
      if (!(await paced(450))) return;
      const board = await tools2.asStudent(ctx, db().courses[sb.id]!, s.id).catch(() => null);
      const has = board?.course.weeks.some((w) => w.lessons.some((l) => l.modules.some((x) => x.id === m.id)));
      if (!has) { j.events.push({ at: clocks[s.key], who: s.key, card: m.id, kind: "note", text: `${short(s)} doesn't have “${m.title}” (an answer deals it, or it's for some students only)` }); continue; }
      const before = new Set(board!.course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((x) => x.id))));
      const wrong = s.key === "kai" && k === "choice" && !m.poll;
      let did = "";
      try { did = await tools2.doCard(ctx, db().courses[sb.id]!, s.id, m, { wrong, text: TEXT[s.key](m), pick: s.key === "ben" ? 1 : 0 }); }
      catch (e) { did = `couldn't do it (${String((e as Error).message ?? e).slice(0, 120)})`; }
      clocks[s.key] += mins;
      const after = await tools2.asStudent(ctx, db().courses[sb.id]!, s.id).catch(() => null);
      const fresh = after ? after.course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).filter((x) => !before.has(x.id)) : [];
      const status = after?.progress?.[s.id]?.[m.id]?.status;
      const kind: LapEvent["kind"] = /skipped/.test(did) ? "note" : wrong ? "wrong" : /posted/.test(did) ? "post" : /handed in/.test(did) ? "handin" : /answered/.test(did) ? "answer" : "done";
      j.events.push({ at: clocks[s.key], who: s.key, card: m.id, kind, text: `${short(s)} ${did}${fresh.length ? `; that dealt “${fresh.map((x) => x.title).join("”, “")}”` : ""}` });
      if (/skipped/.test(did) && s.key === "ava") snag(j, m, p, "skipped", /AI feedback/.test(did) ? `They skipped “${m.title}”: it has AI feedback, and handing it in would use your AI key.` : `They skipped “${m.title}” (${did.replace(/^skipped \(|\)$/g, "")}).`, `Nothing to fix: ask me to try it with your AI if you want it walked too.`);
      // Answered wrong: something should come next (a help card, another try) or it should at least let them on.
      if (wrong && !fresh.length) {
        if (status !== "done") snag(j, m, p, "stuck", `Kai answered “${m.title}” wrong and nothing came next: no help card, and the card isn't finished, so he's stuck there.`, `Add a short help card that a wrong answer on “${m.title}” deals, explaining the right answer, then let them try again.`);
        else if (!(m.bands?.length) && !(m.questions ?? []).some((q) => (q.next ?? []).some(Boolean))) snag(j, m, p, "no-help", `Kai answered “${m.title}” wrong and went straight on: nothing helps a student who gets it wrong.`, `Add a short help card for a wrong answer on “${m.title}” (dealt only to those who get it wrong).`);
      }
      saveJob(j);
      if (!(await paced(550))) return;
    }
    // Card checks that need more than one student: a discussion's replies, feedback from classmates.
    const real = db().courses[j.course];
    const n = (real?.students.filter((x) => !x.demo).length ?? 0) || 3;
    if (m.wall?.replies && m.wall.replies > n - 1) snag(j, m, p, "talk", `“${m.title}” asks each student for ${m.wall.replies} replies, but with ${n} student${n === 1 ? "" : "s"} there aren't enough classmates' posts to reply to.`, `Ask for ${Math.max(1, n - 1)} repl${n - 1 === 1 ? "y" : "ies"} on “${m.title}”.`);
    if (m.peers && m.peersIn === "some" && !(m.peersBy?.length)) snag(j, m, p, "peer", `“${m.title}” asks some students to give feedback, but none are chosen: nobody gets feedback from a classmate.`, `On “${m.title}”, choose who gives feedback, or let everyone give it.`);
    // Time: how long its text takes to read, against its minutes.
    const words = (m.body ?? "").replace(/<[^>]+>|\{[^}]*\}/g, " ").split(/\s+/).filter(Boolean).length;
    if (m.minutes && words / 180 > m.minutes * 1.6) snag(j, m, p, "time", `“${m.title}” says ${m.minutes} min, but reading it alone takes about ${Math.round(words / 180)}.`, `Set “${m.title}” to ${Math.ceil(words / 180 + 2)} minutes (or make its text shorter).`);
    // A due date before the lesson's day.
    const day = real ? lessonDates(real).get(real.weeks.flatMap((w) => w.lessons).find((l) => l.modules.some((x) => x.id === m.id))?.id ?? "")?.date : undefined;
    if (m.due && day && m.due < day) snag(j, m, p, "due", `“${m.title}” is due ${m.due}, before its lesson's day (${day}).`, `Move the due date of “${m.title}” to after ${day}.`);
  }
  if (!live()) return;

  // 4 · The cards looked over as a whole (Questhand's own course check, on the copy).
  step(j, 3);
  const checked = await runTool(user, ctx.origin, "check_course", { course_id: sb.id }, j.assistant);
  for (const line of checked.split("\n").filter((x) => /^- /.test(x))) {
    const t = line.slice(2);
    const title = t.match(/“([^”]+)”/)?.[1];
    const p = j.path.find((x) => x.title === title);
    if (!j.snags.some((s) => s.text === t)) j.snags.push({ id: uid("sn-"), card: p?.id, cardTitle: title, lesson: p?.lesson, kind: "check", text: t, fix: `Fix this: ${t}`, state: "open" });
  }
  const n = j.snags.filter(toFix).length;
  j.events.push({ at: Math.max(0, ...Object.values(clocks)), who: "olive", kind: "step", text: `Looked the cards over: ${n ? `${n} thing${n === 1 ? "" : "s"} to fix` : "nothing wrong"}` });
  if (!(await paced(400))) return;

  // 5 · Cleared away: the copy and the test students with it.
  step(j, 4);
  await cleanUp(j);
  j.steps.forEach((s) => { s.state = "done"; });
  j.state = "done"; j.finished = Date.now();
  j.result = summary(j);
  saveJob(j);
  report(j);
}

const short = (s: LapStudent) => s.name.replace(/^Test · | \(Olive\)$/g, "");
function snag(j: LapJob, m: Module, p: LapJob["path"][number], kind: Snag["kind"], text: string, fix: string) {
  if (j.snags.some((s) => s.card === m.id && (s.kind === kind || (kind === "no-help" && s.kind === "stuck")))) return;
  // (Stuck says more than "nothing helps": it takes its place.)
  if (kind === "stuck") j.snags = j.snags.filter((s) => !(s.card === m.id && s.kind === "no-help"));
  j.snags.push({ id: uid("sn-"), card: m.id, cardTitle: m.title, lesson: p.lesson, kind, text, fix, state: "open", ...(kind === "no-help" ? { idea: true } : {}) });
  j.events.push({ at: lastAt(j), who: "olive", card: m.id, kind: "snag", text });
}

/** What it found, in a few lines. */
export function summary(j: LapJob): string {
  const open = j.snags.filter(toFix), ideas = j.snags.filter((s) => s.idea && s.state !== "dismissed");
  const by = (k: string) => j.events.filter((e) => e.who === k && (e.kind === "handin" || e.kind === "answer" || e.kind === "post" || e.kind === "done" || e.kind === "wrong")).length;
  return `${j.title}: Ava, Ben and Kai (test students, marked as mine) did ${by("ava")}, ${by("ben")} and ${by("kai")} of the ${j.path.length} cards. ${open.length ? `${open.length} thing${open.length === 1 ? "" : "s"} to fix:\n${open.map((s) => `- ${s.text}`).join("\n")}` : "Nothing got in their way."}${ideas.length ? `\n${ideas.length === 1 ? "An idea" : `${ideas.length} ideas`}, nothing broken: ${ideas.map((s) => `a help card for a wrong answer on “${s.cardTitle}”`).join("; ")}.` : ""}\nThe copy and the test students are cleared away: your course and your students' list never had them.`;
}

/** The result, to the Inbox: a line in her conversation (with the laptop's job), new for the teacher. */
function report(j: LapJob) {
  const u = db().users[j.teacher];
  const a = u?.assistants?.find((x) => x.name === j.assistant) ?? u?.assistants?.[0];
  if (!a || j.sent) return;
  a.chat.push({ from: "ai", text: j.result ?? summary(j), at: Date.now(), job: j.title, laptop: j.id } as never);
  a.unread = (a.unread ?? 0) + 1;
  j.sent = true;
  save();
}
