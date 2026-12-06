// Olive v0.1: her laptop. Work that takes a while, or needs a place of its own, runs here as a job (B4): a record on the
// server with its steps, what happened (events, for the laptop's screens), what it found, and where it got to, so it
// goes on after a restart and can be paused, sped up or stopped. The first job is walking a week as students (N1):
// a copy of the week in a hidden course, test students marked as hers walking it as different kinds of students, the
// problems they run into, then the copy and the test students cleared away. Only the result leaves the laptop: into
// the Inbox, and every fix goes through her changes (B3), for the teacher's Accept.
import { db, removeCourse, save, type User } from "./store";
import { lessonDates } from "./dates";
import { workAsText } from "./aiprompt";
import type { Course, Module } from "./types";

export type LapEvent = { at: number; who?: string; card?: string; kind: "open" | "answer" | "wrong" | "handin" | "post" | "done" | "stuck" | "snag" | "note" | "step" | "teacher"; text: string };
export type Snag = { id: string; card?: string; cardTitle?: string; lesson?: string; kind: "stuck" | "no-help" | "check" | "time" | "due" | "talk" | "peer" | "skipped"; text: string; fix: string; state: "open" | "fixing" | "fixed" | "dismissed";
  /** An idea, not a problem (nothing's broken): listed apart, not counted as a thing to fix. */ idea?: boolean };
/** What counts as a thing to fix (not an idea, not a card she skipped, not set aside). */
export const toFix = (s: Snag) => s.state !== "dismissed" && !s.idea && s.kind !== "skipped";
export type LapStudent = { key: string; id?: string; name: string; color: string; how: string };
/** A long job's plan (B4): the weeks to make, each with its lessons and cards, and which part of the material it takes
 *  (the brackets on the material's outline). */
export type PlanWeek = { title: string; from?: number[]; lessons: { title: string; goal?: string; cards: { kind: string; title: string; brief?: string }[] }[]; built?: string; round?: string };
/** Feedback drafted by her assistants (N3), waiting for the teacher to send. */
/** A draft of hers for the teacher to send: feedback on a piece of work, a message to a student (N7), or a progress
 * report the teacher passes on themselves (to a parent, a school: Questhand doesn't send those). */
export type Draft = { student: string; name: string; card: string; cardTitle: string; text: string; verdict: "good" | "revise"; model?: string; state: "draft" | "sent" | "dropped"; to?: "message" | "report"; facts?: string; /** Olive v0.2 (S4): the references in the work, checked: for the teacher only, never sent. */ refs?: import("./research/refs").RefCheck[];
  /** On a graded card (N3): the grade she suggests, in its terms (points out of its total, or a percentage). */ grade?: number; gradeOf?: string };
export type LapJob = {
  id: string; kind: "walk" | "plan" | "feedback" | "outreach" | "research"; title: string;
  /** Olive v0.2: a deep search (lib/research/engine), as it goes: what it's doing, what it found and read, its notes
   *  (each source's finding, briefly), each round's new finds, and the brief it made (its id). */
  research?: { question: string; links?: string[]; audience?: string; now?: string; found: number; read: number; rounds: number[]; notes: { title: string; kind: string; year?: number; read: "full" | "abstract"; relevant: boolean; finding?: string; quote?: string }[]; brief?: string; estimate?: { usd: number; minutes: number }; /** Olive v0.2 (S2): a fact check of a course's cards, its statements picked out first. */ factcheck?: { course: string; weeks?: string[]; claims: import("./research/factcheck").Claim[] } };
  /** The course it's about, and the hidden copy it works in (while it does). */
  course: string; sandbox?: string;
  /** Whose (the teacher's user id) and which assistant (its name). */
  teacher: string; assistant: string;
  state: "running" | "paused" | "waiting" | "done" | "failed" | "cancelled";
  /** A plan job: what was asked, the material's outline (sections) and the plan; the notes taken into it so far. */
  goal?: string; sections?: string[]; plan?: PlanWeek[]; noted?: number; material?: string;
  /** A feedback job: the drafts. */
  drafts?: Draft[];
  /** Her assistants on this job: each one's piece, model, state (for the laptop's Assistants view). */
  assistants?: { key: string; piece: string; model?: string; state: "waiting" | "working" | "done" | "redone" | "failed" }[];
  /** What it cost (lib/pool). */
  spent?: import("./pool").Spend;
  /** (B7) The most it may cost before she stops and asks: the teacher's limit, or one for its size; raised when they say go on. */
  cap?: number;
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
export function steer(userId: string, id: string, what: "pause" | "resume" | "cancel" | "faster" | "skip" | "go" | "note", card?: string): string {
  const j = jobOf(userId, id);
  if (!j) return "There's no such job on the laptop.";
  if (what === "go") { if (j.state === "waiting") { j.state = "running"; void kick(userId, id); } }
  else if (what === "note" && card) { j.notes.push(card.slice(0, 600)); j.events.push({ at: lastAt(j), who: "teacher", kind: "teacher", text: `You: ${card.slice(0, 160)}` }); if (j.state === "waiting") void kick(userId, id); }
  else if (what === "pause") { if (j.state === "running") j.state = "paused"; }
  else if (what === "resume") { if (j.state === "paused") { const u = db().users[userId]; if (j.spent && j.spent.usd >= capOf(j, u) * 0.9) j.cap = Math.max(capOf(j, u), j.spent.usd) * 2; j.state = "running"; void kick(userId, id); } }
  else if (what === "cancel") { if (j.state === "running" || j.state === "paused" || j.state === "waiting") { j.state = "cancelled"; void cleanUp(j); } }
  else if (what === "faster") j.speed = Math.min(8, j.speed * 2);
  else if (what === "skip" && card) {
    const t = card.toLowerCase();
    const m = j.path.find((x) => x.id === card || x.title.toLowerCase().includes(t));
    if (!m) return `There's no card like “${card}” in the walk.`;
    j.skip = [...new Set([...j.skip, m.id])];
    j.events.push({ at: lastAt(j), who: "teacher", card: m.id, kind: "teacher", text: `You: skip “${m.title}”` });
  }
  saveJob(j);
  if (what === "note") return j.state === "waiting" || j.state === "running" ? `Taken into “${j.title}”: I'm planning again with it, and the new plan comes to the Inbox by itself for their go (nothing is built before). Tell them that.` : `Noted on “${j.title}” (${j.state}).`;
  return `${j.title}: ${j.state}${j.speed > 1 ? ` (×${j.speed})` : ""}${what === "skip" ? `, skipping “${j.path.find((x) => j.skip.includes(x.id))?.title}”` : ""}.`;
}
const lastAt = (j: LapJob) => j.events.reduce((n, e) => Math.max(n, e.at), 0);

/** Run (or go on with) a job, once at a time. */
async function kick(userId: string, id: string) {
  const key = `${userId}:${id}`;
  if (running.has(key)) return;
  running.add(key);
  try { const j = jobOf(userId, id); if (j) await (j.kind === "plan" ? planRun(j) : j.kind === "feedback" ? feedbackRun(j) : j.kind === "outreach" ? outreachRun(j) : j.kind === "research" ? researchRun(j) : walk(j)); }
  catch (e) { const j = jobOf(userId, id); if (j) { j.state = "failed"; j.error = String((e as Error).message ?? e).slice(0, 300); saveJob(j); void cleanUp(j); } console.error("[laptop]", e); }
  finally { running.delete(key); }
}

/** After a restart: jobs that were running go on; copies left behind by jobs that are over are cleared away. */
export function resumeLaptop() {
  // (A plan waiting for the teacher's go stays waiting; feedback drafts stay drafts.)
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
      try { did = await tools2.doCard(ctx, db().courses[sb.id]!, s.id, m, { wrong, text: TEXT[s.key](m), pick: s.key === "ben" ? 1 : 0, shared: true }); }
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
    // A discussion with nothing to answer: no question to start it.
    const said = (m.body ?? "").replace(/<[^>]+>|\{[^}]*\}/g, " ").trim();
    if ((m.kind === "discussion" || m.type === "wall") && !/\?/.test(said) && !/\b(share|tell|post|write|describe|explain|introduce|reply|respond|answer|say|name|list|give|add|pick|choose|show|upload|record|what|how|why|which|who|when|where)\b/i.test(said)) snag(j, m, p, "talk", `“${m.title}” has no opening question: students don't know what to post.`, `Give “${m.title}” an opening question for students to answer.`);
    if (m.due && day && m.due < day) snag(j, m, p, "due", `“${m.title}” is due ${m.due}, before its lesson's day (${day}).`, `Move the due date of “${m.title}” to after ${day}.`);
  }
  if (!live()) return;

  // 4 · The cards looked over as a whole (Questhand's own course check, on the copy).
  step(j, 3);
  const checked = await runTool(user, ctx.origin, "check_course", { course_id: sb.id, check_links: true }, j.assistant);
  for (const line of checked.split("\n").filter((x) => /^- /.test(x))) {
    const t = line.slice(2);
    const title = t.match(/“([^”]+)”/)?.[1];
    const p = j.path.find((x) => x.title === title);
    if (!j.snags.some((s) => s.text === t)) j.snags.push({ id: uid("sn-"), card: p?.id, cardTitle: title, lesson: p?.lesson, kind: "check", text: t, fix: `Fix this: ${t}`, state: "open" });
  }
  // The questions read as a teacher would (on the teacher's model): a "right" answer that's wrong, a question that's unclear.
  await readQuestions(j, user, db().courses[sb.id] ?? sb);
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
const reportLine = (j: LapJob, rounds?: { course: string; round: string; mode: "tray" }[]) => report(j, rounds);
function report(j: LapJob, rounds?: { course: string; round: string; mode: "tray" }[]) {
  const u = db().users[j.teacher];
  const a = u?.assistants?.find((x) => x.name === j.assistant) ?? u?.assistants?.[0];
  if (!a || j.sent) return;
  a.chat.push({ from: "ai", text: j.result ?? summary(j), at: Date.now(), job: j.title, laptop: j.id, ...(rounds?.length ? { rounds } : {}) } as never);
  a.unread = (a.unread ?? 0) + 1;
  j.sent = true;
  save();
}


// ——— A long job with a plan (B4, N2): a plan first, the teacher's go, then the weeks built by her assistants ———

const CARD_HOW = `Each card is JSON. Content to read: {"kind": "content", "title": "…", "body": "markdown, under 180 words", "minutes": 5}. A question with right answers: {"kind": "quiz", "title": "…", "body": "one line", "questions": [{"text": "…", "options": ["…", "…", "…"], "answer": 1}]} (answer: the right option's index). Students make something: {"kind": "answer", "title": "…", "body": "the task, in two or three sentences", "minutes": 15}. Titles say what the card is about (never "Quiz" or "Reading"). Plain words a student understands.`;

/** Start a long job: a plan for the goal (from material the teacher gave, if any), shown before anything is built. */
export function startPlan(user: User, assistant: string, courseId: string, goal: string, material?: { name: string; text: string }): LapJob {
  const c = db().courses[courseId];
  if (!c) throw new Error("There's no such course.");
  const j: LapJob = {
    id: uid("lj-"), kind: "plan", title: `Plan: ${goal.replace(/\s+/g, " ").slice(0, 70)}`, course: courseId, teacher: user.id, assistant,
    state: "running", at: 0, lessons: [], path: [], students: [], events: [], snags: [], skip: [], speed: 1, notes: [], started: Date.now(), updated: Date.now(),
    goal: goal.slice(0, 1200), ...(material ? { material: `${material.name}\n${material.text}`.slice(0, 60_000) } : {}),
    steps: [
      { text: material ? `Reading “${material.name}” and making a plan` : "Making a plan", state: "todo" },
      { text: "Waiting for your go (or your changes)", state: "todo" },
      { text: "Building the weeks with my assistants", state: "todo" },
      { text: "Checking what they made", state: "todo" },
    ],
  };
  (all()[user.id] ??= []).push(j);
  all()[user.id] = all()[user.id].slice(-12);
  save();
  void kick(user.id, j.id);
  return j;
}

const outline = (c: Course) => c.weeks.map((w) => `${w.title}: ${w.lessons.map((l) => `${l.title} (${l.modules.length} cards)`).join("; ")}`).join("\n");

async function planRun(j: LapJob) {
  const user = db().users[j.teacher];
  if (!user) throw new Error("The teacher's account isn't here.");
  const pool = await import("./pool");
  j.spent ??= pool.spend();
  const c = db().courses[j.course];
  if (!c) throw new Error("The course isn't here any more.");
  // 1 · The plan (and again, with what the teacher said, until it's built).
  const unbuilt = (j.plan ?? []).filter((w) => !w.built);
  if (!j.plan || ((j.noted ?? 0) < j.notes.length && unbuilt.length)) {
    step(j, 0);
    const said = j.notes.length ? `\nYour teacher has said, about the plan (do what they ask, keep the rest):\n${j.notes.map((n) => `- ${n}`).join("\n")}` : "";
    const kept = j.plan?.filter((w) => w.built).map((w) => w.title) ?? [];
    const sys = `You plan course weeks for a teacher on Questhand (self-paced online courses: weeks, lessons, cards). Reply with JSON only.`;
    const text = `What they asked: ${j.goal}\n\nThe course now:\n${outline(c)}\n${j.material ? `\nThe material (its first part):\n${j.material.slice(0, 40_000)}\n` : ""}${j.plan ? `\nThe plan so far:\n${JSON.stringify(j.plan.map((w) => ({ title: w.title, from: w.from, lessons: w.lessons })))}\n${kept.length ? `Already built (keep them as they are): ${kept.join(", ")}\n` : ""}` : ""}${said}\n\nReply with {"sections": ["the material's parts, in order, a few words each (empty if there's no material)"], "weeks": [{"title": "Week N · topic (go on from the course's last week number)", "from": [indexes of the sections it covers], "lessons": [{"title": "…", "goal": "one line", "cards": [{"kind": "content|quiz|answer", "title": "…", "brief": "what it covers, a few words"}]}]}]}. 1–3 lessons a week, 3–6 cards a lesson, ending each lesson with a quiz or answer card.`;
    const r = await pool.askAs(user, "judge", sys, text, j.spent);
    const got = pool.json<{ sections?: string[]; weeks?: PlanWeek[] }>(r.text);
    if (!got?.weeks?.length) throw new Error("The plan didn't come out right: try asking again in other words.");
    const done = new Map((j.plan ?? []).filter((w) => w.built).map((w) => [w.title, w]));
    j.plan = got.weeks.slice(0, 12).map((w) => done.get(w.title) ?? { title: String(w.title).slice(0, 80), from: Array.isArray(w.from) ? w.from.filter((x) => Number.isInteger(x)) : undefined, lessons: (w.lessons ?? []).slice(0, 4).map((l) => ({ title: String(l.title).slice(0, 80), goal: l.goal ? String(l.goal).slice(0, 200) : undefined, cards: (l.cards ?? []).slice(0, 8).map((x) => ({ kind: String(x.kind), title: String(x.title).slice(0, 90), brief: x.brief ? String(x.brief).slice(0, 160) : undefined })) })) });
    if (got.sections?.length) j.sections = got.sections.slice(0, 40).map((x) => String(x).slice(0, 90));
    j.noted = j.notes.length;
    j.events.push({ at: lastAt(j) + 1, who: "olive", kind: "step", text: `${j.plan.length} week${j.plan.length === 1 ? "" : "s"} planned${j.notes.length ? ", with what you said" : ""}` });
    j.steps[2].text = `Building ${j.plan.length} week${j.plan.length === 1 ? "" : "s"} with my assistants`;
    // Waiting for the go, the first time: the plan goes to the Inbox.
    if (!j.plan.some((w) => w.built) && j.state === "running") {
      j.state = "waiting"; step(j, 1); saveJob(j);
      j.title = `Plan: ${j.plan.length === 1 ? j.plan[0].title : `${j.plan.length} weeks, ${j.plan[0].title.split(" · ")[0]} to ${j.plan.at(-1)!.title.split(" · ")[0]}`}`.slice(0, 90);
      saveJob(j);
      say(j, `Here's the plan:\n${j.plan.map((w) => `- ${w.title}: ${w.lessons.map((l) => l.title).join("; ")}`).join("\n")}\nSay go, or tell me what to change (you can see it, with the material it covers, on my laptop).`);
      return;
    }
  }
  if (j.state !== "running") return;
  // 2 · The weeks, each by an assistant (on the bulk model), side by side; what doesn't pass is done again on the
  // teacher's model. Then each is put in the course as one round of her changes (on Hold where students would see it).
  step(j, 2);
  const tools = await import("./mcp/tools");
  const todo = j.plan!.map((w, i) => ({ w, i })).filter((x) => !x.w.built);
  j.assistants = j.plan!.map((w, i) => j.assistants?.[i] ?? { key: `a${i + 1}`, piece: w.title, state: w.built ? "done" : "waiting" });
  saveJob(j);
  // (B6) Written the way this teacher makes things.
  const me = user.assistants?.find((x) => x.name === j.assistant) ?? user.assistants?.[0];
  const style = me ? (await import("./style")).learnStyle(user, me, db().courses[j.course]!) : "";
  const made = await pool.together(todo, 3, async ({ w, i }) => {
    if (j.state !== "running" || overBudget(j, user)) return null;
    const a = j.assistants![i];
    a.state = "working"; saveJob(j);
    const sys = `You write the cards of a course week for a teacher on Questhand. Reply with JSON only. ${CARD_HOW}${style ? `\nHow this teacher makes things (keep to it):\n${style}` : ""}`;
    const text = `The week: ${w.title}\nIts lessons (title, goal, the cards to write):\n${JSON.stringify(w.lessons)}\n${j.material && w.from?.length ? `\nThe material it covers:\n${pickSections(j.material, j.sections ?? [], w.from).slice(0, 20_000)}\n` : ""}\nWhat the teacher asked for the whole course: ${j.goal}\nReply with {"lessons": [{"title": "…", "goal": "…", "cards": [ …cards as above… ]}]}`;
    let why = "";
    const tryIt = async (role: "bulk" | "judge") => {
      const r = await pool.askAs(user, role, sys, why ? `${text}\n\n(A first try didn't pass: ${why}. Avoid that.)` : text, j.spent!);
      a.model = r.model;
      const got = pool.json<{ lessons?: { title: string; goal?: string; cards: unknown[] }[] }>(r.text);
      if (!got?.lessons?.length) { why = "the answer wasn't JSON with lessons"; return null; }
      // Her check: every lesson's cards must be cards the course can take (and each lesson ends with a question).
      for (const l of got.lessons) { tools.cardsIn(l.cards, `${w.title}: ${l.title}`); if (!l.cards.length) return null; }
      return got.lessons;
    };
    const note = (e: unknown) => { why = (e as Error)?.message?.slice(0, 200) || why || "it failed"; return null; };
    let lessons = await tryIt("bulk").catch(note);
    if (!lessons) {
      a.state = "redone";
      j.events.push({ at: lastAt(j) + 1, who: a.key, kind: "snag", text: `${w.title}: the first try (${a.model}) didn't pass my check (${why}), so I'm writing it again on your model` });
      saveJob(j);
      lessons = await tryIt("judge").catch(note);
    }
    a.state = lessons ? (a.state === "redone" ? "redone" : "done") : "failed";
    j.events.push({ at: lastAt(j) + 1, who: a.key, kind: lessons ? "done" : "snag", text: lessons ? `${w.title}: ${lessons.reduce((n, l) => n + l.cards.length, 0)} cards written (${a.model})` : `${w.title}: couldn't be written` });
    saveJob(j);
    return lessons ? { w, lessons } : null;
  });
  // Into the course, one week at a time (writes go one by one), each as a round of her changes.
  const ch = await import("./changes");
  const { runTool } = await import("./assistanttools");
  for (const x of made) {
    if (!x || j.state !== "running") continue;
    const course = db().courses[j.course]!;
    const round = ch.roundFor(course, `ch-${j.id.slice(3)}-${j.plan!.indexOf(x.w)}`, j.assistant, user.email, `${j.goal} — ${x.w.title}`);
    const prev = structuredClone(course.weeks.flatMap((w) => w.lessons));
    const first = await runTool(user, "http://localhost", "add_lesson", { course_id: j.course, new_week_title: x.w.title, title: x.lessons[0].title, goal: x.lessons[0].goal, cards: x.lessons[0].cards }, j.assistant);
    const weekId = db().courses[j.course]!.weeks.find((w) => w.title === x.w.title)?.id;
    const did = [`Added “${x.w.title}”`];
    if (!/^That didn't work/.test(first) && weekId) for (const l of x.lessons.slice(1)) {
      const r = await runTool(user, "http://localhost", "add_lesson", { course_id: j.course, week_id: weekId, title: l.title, goal: l.goal, cards: l.cards }, j.assistant);
      if (!/^That didn't work/.test(r)) did.push(`Added the lesson “${l.title}”`);
    }
    ch.holdHers(db().courses[j.course]!, round, prev);
    ch.closeRound(db().courses[j.course]!, round, did);
    x.w.built = weekId; x.w.round = round.id;
    saveJob(j);
  }
  if (j.state !== "running") return;
  step(j, 3);
  const built = j.plan!.filter((w) => w.built);
  j.steps.forEach((s) => { s.state = "done"; });
  j.state = "done"; j.finished = Date.now();
  j.result = `${built.length === j.plan!.length ? "Made" : `Made ${built.length} of the ${j.plan!.length} weeks:`} ${built.map((w) => `“${w.title}”`).join(", ")}. ${j.assistants!.some((a) => a.state === "redone") ? "Some were written again on your own model when the first try didn't pass my check. " : ""}${realStudentsIn(j.course) ? "Their cards wait on Hold for your Accept." : "They're in the course now (demo students only), and can be taken back."}${j.spent?.tokens ? ` It used about ${Math.round(j.spent.tokens / 1000)}k tokens${j.spent.usd ? ` (≈$${j.spent.usd.toFixed(2)})` : ""}.` : ""}`;
  saveJob(j);
  report(j, built.map((w) => ({ course: j.course, round: w.round!, mode: "tray" as const })).filter((x) => x.round));
  // Olive v0.2 (S5): the weeks she made, their statements given their sources (for the teacher, in each card's window).
  if ((user.labs ?? []).includes("olive02") && built.length) void sourceWeeks(user, j.course, built.map((w) => w.built!)).catch(() => {});
}

/** S5: every statement on these weeks' cards that needs a source (numbers, dates, findings, quotes), looked up; kept on
 *  the card for the teacher, on Hold too where it waits. */
export async function sourceWeeks(user: User, courseId: string, weekIds: string[]): Promise<number> {
  const c = db().courses[courseId];
  if (!c) return 0;
  const fc = await import("./research/factcheck");
  const pool = await import("./pool");
  // The cards as they'll be: on Hold if they wait there, else live.
  const held = (db().held[courseId] ?? []).flatMap((h) => Object.entries(h.cards).filter(([, x]) => x.now).map(([id, x]) => ({ id, m: x.now!, lesson: (x as { lesson?: string }).lesson })));
  // (Cards new on Hold aren't on the map yet: they're in their lesson there.)
  const view = { ...c, weeks: c.weeks.filter((w) => weekIds.includes(w.id)).map((w) => ({ ...w, lessons: w.lessons.map((l) => {
    const live = l.modules.map((m) => held.find((h) => h.id === m.id)?.m ?? m);
    return { ...l, modules: [...live, ...held.filter((h) => h.lesson === l.id && !live.some((m) => m.id === h.id)).map((h) => h.m)] };
  }) })) };
  const claims = await fc.claimsOf(user, view as Course, undefined, pool.spend());
  const by = new Map<string, import("./types").CardSource[]>();
  await fc.factCheck(user, view as Course, claims, { budgetUsd: 0.5, onVerdict: (v) => {
    const list = by.get(v.claim.card) ?? [];
    list.push(v.verdict === "holds" ? { claim: v.claim.text, outcome: "sourced", title: v.source?.title, link: v.source?.doi ? `https://doi.org/${v.source.doi}` : v.source?.url, quote: v.quote }
      : v.verdict === "wrong" ? { claim: v.claim.text, outcome: "looks_wrong", title: v.source?.title, link: v.source?.doi ? `https://doi.org/${v.source.doi}` : v.source?.url, quote: v.quote, instead: v.instead }
      : { claim: v.claim.text, outcome: "unsourced" });
    by.set(v.claim.card, list);
  } });
  const put = (m: Module) => { const s = by.get(m.id); if (s) m.sources = s.slice(0, 20); };
  for (const w of c.weeks) for (const l of w.lessons) for (const m of l.modules) put(m);
  for (const u of db().held[courseId] ?? []) for (const x of Object.values(u.cards)) if (x.now) put(x.now);
  save();
  return claims.length;
}
const realStudentsIn = (cid: string) => !!db().courses[cid]?.students.some((s) => !s.demo);
/** The material's text for some of its sections (by the outline's words, roughly). */
function pickSections(material: string, sections: string[], from: number[]): string {
  if (!sections.length) return material;
  const lower = material.toLowerCase();
  const at = (i: number) => { const w = sections[i]?.toLowerCase().split(/\s+/).slice(0, 4).join(" "); const k = w ? lower.indexOf(w) : -1; return k; };
  const parts = from.map((i) => { const a = at(i), b = at(i + 1); return a >= 0 ? material.slice(a, b > a ? b : a + 12_000) : ""; }).filter(Boolean);
  return parts.length ? parts.join("\n\n") : material;
}

// ——— Feedback for everything waiting (N3): drafted by her assistants, checked together by her, sent by the teacher ———

export async function startFeedback(user: User, assistant: string, courseId: string, cardId?: string): Promise<LapJob> {
  const c = db().courses[courseId];
  if (!c) throw new Error("There's no such course.");
  const { waitsOn } = await import("./kinds");
  const prog = db().progress[courseId] ?? {};
  const cards = c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).filter((m) => !cardId || m.id === cardId);
  const drafts: Draft[] = [];
  for (const m of cards) for (const s of c.students) { const p = prog[s.id]?.[m.id]; if (p && waitsOn(m, p)) drafts.push({ student: s.id, name: s.name, card: m.id, cardTitle: m.title, text: "", verdict: "good", state: "draft" }); }
  if (!drafts.length) throw new Error("Nothing handed in is waiting for feedback there.");
  const j: LapJob = {
    id: uid("lj-"), kind: "feedback", title: `Feedback: ${drafts.length} piece${drafts.length === 1 ? "" : "s"} of work${cardId ? ` on “${cards[0]?.title}”` : ""}`, course: courseId, teacher: user.id, assistant,
    state: "running", at: 0, lessons: [], path: [], students: [], events: [], snags: [], skip: [], speed: 1, notes: [], started: Date.now(), updated: Date.now(), drafts,
    steps: [{ text: `Drafting ${drafts.length} with my assistants`, state: "todo" }, { text: "Reading them together, so they're fair and alike", state: "todo" }, { text: "Waiting for you to send", state: "todo" }],
  };
  (all()[user.id] ??= []).push(j);
  all()[user.id] = all()[user.id].slice(-12);
  save();
  void kick(user.id, j.id);
  return j;
}

async function feedbackRun(j: LapJob) {
  const user = db().users[j.teacher];
  if (!user) throw new Error("The teacher's account isn't here.");
  const pool = await import("./pool");
  j.spent ??= pool.spend();
  const c = db().courses[j.course]!;
  const a = user.assistants?.find((x) => x.name === j.assistant) ?? user.assistants?.[0];
  const how = (a?.know ?? []).filter((k) => k.forFeedback).map((k) => `${k.title}: ${k.text}`).join("\n").slice(0, 2500);
  const style = a?.style ?? "Warm and specific.";
  step(j, 0);
  j.assistants = j.drafts!.map((d, i) => j.assistants?.[i] ?? { key: `a${i + 1}`, piece: `${d.name} · ${d.cardTitle}`, state: d.text ? "done" : "waiting" });
  saveJob(j);
  await pool.together(j.drafts!.map((d, i) => ({ d, i })).filter((x) => !x.d.text), 24, async ({ d, i }) => {
    if (j.state !== "running" || overBudget(j, user)) return;
    const as = j.assistants![i];
    as.state = "working"; saveJob(j);
    const m = c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).find((x) => x.id === d.card);
    const p = db().progress[j.course]?.[d.student]?.[d.card];
    const g = m?.grade, out = g ? (g.by === "points" ? g.out : 100) : 0;
    const sys = `You draft a teacher's feedback on a student's handed-in work, as the teacher. ${style} First check the work against what the card asks (its \"Done when\", point by point) and see exactly what's there and what's missing. Then two to four sentences: one thing that really works (name it), then one or two concrete next steps that name what's missing or how to make it better. Never rewrite the work for them.${g ? ` The card is graded ${g.by === "points" ? `out of ${out} points` : "as a percentage"}: give a grade by its "Done when" (or by how complete and careful the work is), the same work the same grade.` : ""} Reply with JSON only: {"verdict": "good" or "revise" (revise only if the work isn't done or misses the task), "text": "…"${g ? `, "grade": a number from 0 to ${out}` : ""}}`;
    const text = `The card: “${m?.title}”\n${(m?.body ?? "").slice(0, 2500)}${m?.criteria ? `\nDone when: ${m.criteria}` : ""}\n${how ? `\nHow this teacher gives feedback:\n${how}\n` : ""}\nThe student's work:\n${(m && p ? workAsText(m, p) : "").slice(0, 6000) || "(nothing in words: a file or recording)"}`;
    const tryIt = async (role: "bulk" | "judge") => { const r = await pool.askAs(user, role, sys, text, j.spent!); as.model = r.model; const got = pool.json<{ verdict?: string; text?: string; grade?: number }>(r.text); return got?.text && got.text.length > 20 && (!g || (typeof got.grade === "number" && got.grade >= 0 && got.grade <= out)) ? got : null; };
    let got = await tryIt("bulk").catch(() => null);
    if (!got) { as.state = "redone"; got = await tryIt("judge").catch(() => null); }
    if (got) {
      d.text = got.text!.slice(0, 1500); d.verdict = got.verdict === "revise" ? "revise" : "good"; d.model = as.model; as.state = as.state === "redone" ? "redone" : "done";
      if (g && typeof got.grade === "number") { d.grade = Math.round(got.grade * 10) / 10; d.gradeOf = g.by === "points" ? `/${out}` : "%"; }
    }
    else { d.state = "dropped"; as.state = "failed"; }
    // Olive v0.2 (S4): the work's references, checked against the scholarly records (only the reference lines go out).
    if (got && m && p && (user.labs ?? []).includes("olive02")) {
      const { referencesIn, checkReferences } = await import("./research/refs");
      const w = workAsText(m, p);
      if (referencesIn(w).length) d.refs = await checkReferences(w).catch(() => undefined);
    }
    j.events.push({ at: lastAt(j) + 1, who: as.key, kind: got ? "done" : "snag", text: `${d.name} on “${d.cardTitle}”: ${got ? "drafted" : "couldn't be drafted"}` });
    saveJob(j);
  });
  if (j.state !== "running") return;
  // Her check, all together: the same thing said the same way, nothing unfair, nothing that rewrites the work.
  step(j, 1);
  const ready = j.drafts!.filter((d) => d.text && d.state === "draft");
  if (ready.length) {
    // Her check, on the teacher's model, of every draft at once: each against that student's work and the card, by the
    // same rule for all (so the same thing is put the same way, and gets the same grade). Most come back "ok"; the rest
    // come back written as they should be. (One long read of the whole class was most of the time.)
    const workOf = (d: Draft) => { const w = db().progress[j.course]?.[d.student]?.[d.card]; const mm = c.weeks.flatMap((x) => x.lessons.flatMap((l) => l.modules)).find((x) => x.id === d.card); return (mm && w ? workAsText(mm, w) : "").replace(/\s+/g, " ").slice(0, 1200); };
    const cardOf = (d: Draft) => c.weeks.flatMap((x) => x.lessons.flatMap((l) => l.modules)).find((x) => x.id === d.card);
    // (Three to an ask, the rule said once for the three: it reads less than one model writing them all would.)
    const trios = Array.from({ length: Math.ceil(ready.length / 3) }, (_, k) => ready.slice(k * 3, k * 3 + 3));
    const fixed = (await pool.together(trios, trios.length, async (trio) => {
      const mm = cardOf(trio[0]), g = mm?.grade;
      const r = await pool.askAs(user, "judge", `Check a teacher's drafted feedback on each piece of work, by one rule for the class: true to that work (no praise for what's missing, no wrong answer called right), names one thing that works there, a concrete next step that fits it, doesn't rewrite it, verdict${g ? " and grade" : ""} match how complete it is. JSON only: {"results": [one per draft, in order: {"ok": true} only if it does all that as well as you would write it yourself (not vaguer, not a weaker next step), or the feedback as it should be, 2–4 sentences in the teacher's voice: {"verdict": "good" or "revise", "text": "…"${g ? ', "grade": number' : ""}}]}`, `The card: “${mm?.title}”${mm?.criteria ? ` · done when: ${mm.criteria}` : `\n${(mm?.body ?? "").replace(/<[^>]+>/g, " ").slice(0, 300)}`}\n\n${trio.map((d, k) => `${k + 1}. Work: ${workOf(d).slice(0, 800)}\n   Draft (${d.verdict}${d.grade !== undefined ? `, grade ${d.grade}${d.gradeOf}` : ""}): ${d.text}`).join("\n")}`, j.spent!).catch(() => null);
      const out = r ? pool.json<{ results?: { ok?: boolean; verdict?: string; text?: string; grade?: number }[] }>(r.text)?.results ?? [] : [];
      return trio.map((d, k) => {
        const got = out[k];
        if (!got || got.ok || !got.text || got.text.length < 20) return false;
        d.text = got.text.slice(0, 1500);
        if (got.verdict === "revise" || got.verdict === "good") d.verdict = got.verdict;
        if (typeof got.grade === "number" && d.grade !== undefined && got.grade >= 0) d.grade = Math.round(got.grade * 10) / 10;
        return true;
      });
    })).flat();
    const n = fixed.filter(Boolean).length;
    j.events.push({ at: lastAt(j) + 1, who: "olive", kind: "step", text: `Read them together: ${n ? `made ${n} fairer or more alike` : "they're fair and alike"}` });
  }
  j.steps[0].state = "done"; j.steps[1].state = "done"; j.steps[2].state = "doing";
  j.state = "waiting";
  j.result = `${j.title}: ${ready.length} drafted, read together for fairness. Nothing is sent: look them over on my laptop (Drafts) and send all, or one by one.${j.spent?.tokens ? ` It used about ${Math.round(j.spent.tokens / 1000)}k tokens${j.spent.usd ? ` (≈$${j.spent.usd.toFixed(2)})` : ""}.` : ""}`;
  saveJob(j);
  report(j);
}

/** The teacher sends drafts (all, or one): through give_feedback, their press being the OK. */
export async function sendDrafts(userId: string, id: string, which?: number): Promise<string> {
  const j = jobOf(userId, id), user = db().users[userId];
  if (!j?.drafts || !user) return "There's nothing to send.";
  const { runTool } = await import("./assistanttools");
  let sent = 0;
  for (const [i, d] of j.drafts.entries()) {
    if (d.state !== "draft" || !d.text || (which !== undefined && which !== i)) continue;
    if (d.to === "report") continue;
    const r = d.to === "message"
      ? await runTool(user, "http://localhost", "message_students", { course_id: j.course, student_ids: [d.student], text: d.text, confirmed: true }, j.assistant)
      : await runTool(user, "http://localhost", "give_feedback", { course_id: j.course, student_id: d.student, card_id: d.card, verdict: d.verdict, text: d.text, ...(d.grade !== undefined ? { grade: d.grade } : {}), confirmed: true }, j.assistant);
    if (!/^That didn't work/.test(r)) { d.state = "sent"; sent++; }
  }
  if (!j.drafts.some((d) => d.state === "draft" && d.to !== "report")) { j.state = "done"; j.finished = Date.now(); j.steps.forEach((s) => { s.state = "done"; }); }
  saveJob(j);
  return `Sent ${sent}.`;
}
export function editDraft(userId: string, id: string, i: number, text?: string, drop?: boolean, grade?: number) {
  const d = jobOf(userId, id)?.drafts?.[i];
  if (!d || d.state !== "draft") return false;
  if (drop) d.state = "dropped"; else if (typeof text === "string" && text.trim()) d.text = text.trim().slice(0, 1500);
  if (typeof grade === "number" && d.grade !== undefined && grade >= 0 && grade <= (d.gradeOf === "%" ? 100 : Number(d.gradeOf?.slice(1)) || 100)) d.grade = Math.round(grade * 10) / 10;
  save();
  return true;
}

/** (Nest Stage: Send to Inbox) What a job has now, sent to the Inbox as her line: its result, what it found, or its drafts. */
export function sendToInbox(userId: string, id: string): boolean {
  const j = jobOf(userId, id);
  if (!j) return false;
  const open = j.snags.filter((s) => s.state === "open" && !s.idea), ideas = j.snags.filter((s) => s.state === "open" && s.idea);
  const drafts = (j.drafts ?? []).filter((d) => d.state === "draft" && d.text);
  const text = j.result ?? (open.length || ideas.length ? `${j.title}: so far ${open.length ? `${open.length} thing${open.length === 1 ? "" : "s"} to fix:\n${open.slice(0, 12).map((s) => `- ${s.text}`).join("\n")}` : "nothing to fix"}${ideas.length ? `\n${ideas.length === 1 ? "An idea" : `${ideas.length} ideas`}, if you want them: ${ideas.slice(0, 6).map((s) => s.cardTitle ? `“${s.cardTitle}”` : s.text).join(", ")} (nothing helps a wrong answer there).` : ""}` : drafts.length ? `${j.title}: ${drafts.length} draft${drafts.length === 1 ? "" : "s"} waiting on my laptop for you.` : summary(j));
  say(j, text);
  return true;
}

/** Something she says in the Inbox about a job (not the result: that's report). */
function say(j: LapJob, text: string) {
  const u = db().users[j.teacher];
  const a = u?.assistants?.find((x) => x.name === j.assistant) ?? u?.assistants?.[0];
  if (!a) return;
  a.chat.push({ from: "ai", text, at: Date.now(), job: j.title, laptop: j.id } as never);
  a.unread = (a.unread ?? 0) + 1;
  save();
}

/** Over the most a job may cost (the teacher's limit, Settings on her laptop): paused, and said in the Inbox. */
function overBudget(j: LapJob, user: User): boolean {
  const cap = capOf(j, user);
  // (Stopped a little before the limit: the asks already under way still have to come back.)
  if (!j.spent || j.spent.usd < cap * 0.9) return false;
  if (j.state === "running") {
    j.state = "paused"; saveJob(j);
    const whose = j.cap ? "what you let it use" : user.oliveModels?.budget ? "your limit for a job" : `the most I let a job like this cost ($${cap.toFixed(2)})`;
    say(j, `“${j.title}” has used about $${j.spent.usd.toFixed(2)}, close to ${whose}, so I've paused it. Say go on to let it finish (up to about $${(Math.max(cap, j.spent.usd) * 2).toFixed(2)}), or stop it.`);
  }
  return true;
}
/** The most a job may cost: what the teacher let it use, their limit for a job, or one for its size. */
export function capOf(j: LapJob, user?: User): number {
  if (j.cap) return j.cap;
  if (user?.oliveModels?.budget) return user.oliveModels.budget;
  const n = j.kind === "plan" ? (j.plan?.length ?? 1) : j.kind === "feedback" || j.kind === "outreach" ? (j.drafts?.length ?? 1) : (j.lessons.length || 1);
  return j.kind === "plan" ? 0.25 + 0.5 * n : j.kind === "walk" ? 0.5 * Math.max(1, Math.ceil(n / 3)) : 0.1 + 0.05 * n;
}

// ——— Words to students and about them (N7): drafted by her assistants, sent only by the teacher ———

/** What a student's work in a course looks like now, in a few facts (for a message or a report). */
export async function standing(c: Course, studentId: string, today = new Date().toLocaleDateString("en-CA")) {
  const { rowsOf } = await import("./mcp/tools");
  const r = rowsOf(c).find((x) => x.st.id === studentId);
  if (!r) return null;
  const prog = db().progress[c.id]?.[studentId] ?? {};
  const cards = c.weeks.flatMap((w) => w.lessons.filter((l) => !l.off).flatMap((l) => l.modules)).filter((m) => r.has.has(m.id));
  const overdue = cards.filter((m) => m.due && m.due < today && !m.optional && prog[m.id]?.status !== "done");
  const next = cards.filter((m) => m.due && m.due >= today && prog[m.id]?.status !== "done").sort((a, b) => (a.due! < b.due! ? -1 : 1))[0];
  const last = Math.max(0, ...Object.values(prog).map((p) => p.updatedAt ?? 0));
  const facts = [
    `${r.done} of ${r.total} cards done`,
    overdue.length ? `past due and not done: ${overdue.slice(0, 6).map((m) => `“${m.title}” (due ${m.due})`).join(", ")}${overdue.length > 6 ? ` and ${overdue.length - 6} more` : ""}` : "nothing past due",
    next ? `next due: “${next.title}” on ${next.due}` : "",
    r.quizPct !== undefined ? `quiz average ${Math.round(r.quizPct * 100)}%` : "",
    r.gradePct !== undefined ? `grade so far ${r.st.grade ?? `${Math.round(r.gradePct * 100)}%`}` : "",
    r.waiting ? `${r.waiting} piece${r.waiting === 1 ? "" : "s"} of work waiting for the teacher's feedback` : "",
    last ? `last worked on the course ${new Date(last).toLocaleDateString("en-CA")}` : "hasn't started yet",
  ].filter(Boolean).join("; ");
  return { facts, behind: overdue.length > 0 || (r.total > 0 && !last) };
}

/** Drafts for some students: a message to each who is behind (or to those named), or a progress report for each. */
export async function startOutreach(user: User, assistant: string, courseId: string, to: "message" | "report", ids?: string[], about?: string): Promise<LapJob> {
  const c = db().courses[courseId];
  if (!c) throw new Error("There's no such course.");
  const pick = ids?.length ? c.students.filter((s) => ids.includes(s.id)) : c.students.filter((s) => !s.demo).length ? c.students.filter((s) => !s.demo) : c.students;
  const drafts: Draft[] = [];
  for (const s of pick) {
    const st = await standing(c, s.id);
    if (!st || (to === "message" && !ids?.length && !st.behind)) continue;
    drafts.push({ student: s.id, name: s.name, card: "", cardTitle: to === "message" ? "a message" : "progress report", text: "", verdict: "good", state: "draft", to, facts: st.facts });
  }
  if (!drafts.length) throw new Error(to === "message" ? "Nobody there is behind: no card past due is undone." : "There are no students there to report on.");
  const j: LapJob = {
    id: uid("lj-"), kind: "outreach", title: to === "message" ? `Messages to ${drafts.length} student${drafts.length === 1 ? "" : "s"}${ids?.length ? "" : " who are behind"}` : `Progress reports: ${drafts.length} student${drafts.length === 1 ? "" : "s"}`, course: courseId, teacher: user.id, assistant,
    state: "running", at: 0, lessons: [], path: [], students: [], events: [], snags: [], skip: [], speed: 1, notes: about ? [about.slice(0, 600)] : [], started: Date.now(), updated: Date.now(), drafts,
    steps: [{ text: `Drafting ${drafts.length} with my assistants`, state: "todo" }, { text: "Reading them together", state: "todo" }, { text: to === "message" ? "Waiting for you to send" : "Ready for you to pass on", state: "todo" }],
  };
  (all()[user.id] ??= []).push(j);
  all()[user.id] = all()[user.id].slice(-12);
  save();
  void kick(user.id, j.id);
  return j;
}

async function outreachRun(j: LapJob) {
  const user = db().users[j.teacher];
  if (!user) throw new Error("The teacher's account isn't here.");
  const pool = await import("./pool");
  j.spent ??= pool.spend();
  const c = db().courses[j.course]!;
  const a = user.assistants?.find((x) => x.name === j.assistant) ?? user.assistants?.[0];
  const style = a?.style ?? "Warm and specific.";
  const report = j.drafts!.some((d) => d.to === "report");
  step(j, 0);
  j.assistants = j.drafts!.map((d, i) => j.assistants?.[i] ?? { key: `a${i + 1}`, piece: d.name, state: d.text ? "done" : "waiting" });
  saveJob(j);
  const sys = report
    ? `You draft a short progress report on one student in a course, in the teacher's voice, for the teacher to pass on to the student's parents or school. ${style} Four to six plain sentences: how they're doing, what's going well, what's missing (by name), and one way to help at home. Only the facts given: never invent marks, behaviour or anything not in them. No greeting line or signature. Reply with JSON only: {"text": "…"}`
    : `You draft a short message from a teacher to one student who has fallen behind in a course, in the teacher's voice. ${style} Two to four sentences: kind, never shaming, name what's missing and the one next thing to do, and offer help. Only the facts given. No signature. Reply with JSON only: {"text": "…"}`;
  await pool.together(j.drafts!.map((d, i) => ({ d, i })).filter((x) => !x.d.text), 24, async ({ d, i }) => {
    if (j.state !== "running" || overBudget(j, user)) return;
    const as = j.assistants![i];
    as.state = "working"; saveJob(j);
    const text = `Course: “${c.title}”\nStudent: ${d.name.split(" ")[0]}\nFacts: ${d.facts}${j.notes.length ? `\nThe teacher asked: ${j.notes.join(" / ")}` : ""}`;
    const tryIt = async (role: "bulk" | "judge") => { const r = await pool.askAs(user, role, sys, text, j.spent!); as.model = r.model; const got = pool.json<{ text?: string }>(r.text); return got?.text && got.text.length > 20 ? got.text : null; };
    let got = await tryIt("bulk").catch(() => null);
    if (!got) { as.state = "redone"; got = await tryIt("judge").catch(() => null); }
    if (got) { d.text = got.slice(0, 1500); d.model = as.model; as.state = as.state === "redone" ? "redone" : "done"; }
    else { d.state = "dropped"; as.state = "failed"; }
    j.events.push({ at: lastAt(j) + 1, who: as.key, kind: got ? "done" : "snag", text: `${d.name}: ${got ? "drafted" : "couldn't be drafted"}` });
    saveJob(j);
  });
  if (j.state !== "running") return;
  step(j, 1);
  const ready = j.drafts!.filter((d) => d.text && d.state === "draft");
  if (ready.length > 1) {
    const r = await pool.askAs(user, "judge", `You check a teacher's drafted ${report ? "progress reports" : "messages to students"}, all together, before the teacher ${report ? "passes them on" : "sends them"}: each says only what its facts say, the same situation is put the same way for everyone, nothing is harsher for one student. Reply with JSON only: {"changes": [{"i": index, "text": "the better text"}]} (only the ones to change; [] if they're fine).`, ready.map((d, i) => `${i}. ${d.name} (facts: ${d.facts}): ${d.text}`).join("\n"), j.spent!).catch(() => null);
    const got = r ? pool.json<{ changes?: { i: number; text: string }[] }>(r.text) : null;
    for (const x of got?.changes ?? []) if (ready[x.i] && typeof x.text === "string" && x.text.length > 20) ready[x.i].text = x.text.slice(0, 1500);
    j.events.push({ at: lastAt(j) + 1, who: "olive", kind: "step", text: `Read them together: ${got?.changes?.length ? `made ${got.changes.length} fairer or more alike` : "they're fair and alike"}` });
  }
  j.steps[0].state = "done"; j.steps[1].state = "done"; j.steps[2].state = "doing";
  j.state = "waiting";
  j.result = `${j.title}: ${ready.length} drafted. ${report ? "Questhand doesn't send these: copy each from my laptop (Drafts) to pass on." : "Nothing is sent: look them over on my laptop (Drafts) and send all, or one by one."}${j.spent?.tokens ? ` It used about ${Math.round(j.spent.tokens / 1000)}k tokens${j.spent.usd ? ` (≈$${j.spent.usd.toFixed(2)})` : ""}.` : ""}`;
  saveJob(j);
  reportLine(j);
}

/** (N1) Each question on the walked cards read by her, on the teacher's model: is the marked answer really right, and
 * is the question clear (one reading, one answer)? What isn't becomes a snag with its fix. Without an AI, skipped. */
async function readQuestions(j: LapJob, user: User, c: Course) {
  const pool = await import("./pool");
  if (!(await pool.useFor(user, "judge"))) return;
  const ids = new Set(j.path.map((p) => p.id));
  const qs = c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).filter((m) => ids.has(m.id) && !m.poll)
    .flatMap((m) => (m.questions ?? []).filter((q) => !q.poll && q.answer !== undefined).map((q, i) => ({ m, i, q })));
  if (!qs.length) return;
  j.spent ??= pool.spend();
  const list = qs.slice(0, 60).map((x, k) => `${k}. “${x.m.title}” question ${x.i + 1}: ${x.q.text}\n   ${x.q.options.map((o, n) => `${n === x.q.answer ? "[marked right] " : ""}${o}`).join(" | ")}`).join("\n");
  const r = await pool.askAs(user, "judge", `You check a teacher's quiz questions before students meet them. Flag only real problems: "wrong" when the option marked right is not the right answer (or another option is just as right); "unclear" when the question can fairly be read two ways or doesn't say what's asked. Most questions are fine: say nothing about those. Reply with JSON only: {"problems": [{"i": index, "kind": "wrong" or "unclear", "why": "one short sentence", "fix": "the change to make, one sentence"}]}`, list, j.spent).catch(() => null);
  const got = r ? pool.json<{ problems?: { i: number; kind: string; why: string; fix: string }[] }>(r.text) : null;
  for (const x of got?.problems ?? []) {
    const it = qs[x.i];
    if (!it || typeof x.why !== "string") continue;
    const p = j.path.find((y) => y.id === it.m.id);
    const text = `“${it.m.title}” question ${it.i + 1}: ${x.kind === "wrong" ? "the answer marked right isn't" : "it's unclear"}: ${x.why}`;
    if (!j.snags.some((s) => s.text === text)) j.snags.push({ id: uid("sn-"), card: it.m.id, cardTitle: it.m.title, lesson: p?.lesson, kind: "check", text, fix: String(x.fix ?? `Fix question ${it.i + 1} of “${it.m.title}”.`).slice(0, 300), state: "open" });
  }
  saveJob(j);
}

// ——— Olive v0.2: research, on her laptop (a deep search; lib/research/engine) ———

/** Start a deep search on her laptop: it runs on its own, and the brief comes to the Inbox when it's done. */
export async function startResearch(user: User, assistant: string, question: string, opts: { links?: string[]; audience?: string; factcheck?: { course: string; weeks?: string[]; claims: import("./research/factcheck").Claim[] } } = {}): Promise<LapJob> {
  const { estimate } = await import("./research/engine");
  const e = opts.factcheck ? { ...(await (await import("./research/factcheck")).checkEstimate(user, opts.factcheck.claims.length)), reads: 0 } : await estimate("deep", user);
  const j: LapJob = {
    id: uid("lj-"), kind: "research", title: opts.factcheck ? question.slice(0, 100) : `Research: ${question.replace(/\s+/g, " ").slice(0, 80)}`, course: opts.factcheck?.course ?? "", teacher: user.id, assistant, state: "running",
    steps: (opts.factcheck ? ["Pick out the statements", "Check each against sources", "Look again at what seems wrong", "Write it up"] : ["Work out what to look for", "Search", "Choose and read", "Follow citations and look for evidence against", "Check retractions", "Write it up and check every quote and number"]).map((text) => ({ text, state: "todo" as const })), at: 0,
    lessons: [], path: [], students: [], events: [], snags: [], skip: [], speed: 1, notes: [], started: Date.now(), updated: Date.now(),
    research: { question: question.slice(0, 1000), ...(opts.factcheck ? { factcheck: opts.factcheck } : {}), ...(opts.links?.length ? { links: opts.links.slice(0, 10) } : {}), ...(opts.audience ? { audience: opts.audience } : {}), found: 0, read: 0, rounds: [], notes: [], estimate: { usd: e.usd, minutes: e.minutes } },
  };
  (all()[user.id] ??= []).push(j);
  all()[user.id] = all()[user.id].slice(-40);
  saveJob(j);
  void kick(user.id, j.id);
  return j;
}

async function researchRun(j: LapJob) {
  const user = db().users[j.teacher];
  if (!user || !j.research) throw new Error("The teacher's account isn't here.");
  const { research } = await import("./research/engine");
  const { keepBrief } = await import("./research/briefs");
  const r = j.research;
  const stepOf = (t: string) => (/^Working out/.test(t) ? 0 : /^Searching/.test(t) ? 1 : /^(Choosing|Reading|Taking)/.test(t) ? 2 : /^Following/.test(t) ? 3 : /retraction/i.test(t) ? 4 : /^(Writing|Checking every)/.test(t) ? 5 : -1);
  let lastSave = 0;
  const fc = r.factcheck, course = fc ? db().courses[fc.course] : undefined;
  if (fc && !course) throw new Error("That course isn't here any more.");
  if (fc) j.steps[0].state = "done";
  const brief = fc && course ? await (await import("./research/factcheck")).factCheck(user, course, fc.claims, {
    title: r.question, owner: user.id, budgetUsd: capOf(j, user), stop: () => j.state !== "running",
    onStep: (x) => {
      r.now = x.text;
      if (x.found !== undefined) r.found = x.found;
      if (x.read !== undefined) r.read = x.read;
      if (x.notes) r.notes = x.notes.slice(-40).map((n) => ({ title: n.source.title.slice(0, 160), kind: n.source.kind, year: n.source.year, read: n.read, relevant: n.relevant, finding: n.finding?.slice(0, 240), quote: n.quotes[0]?.text.slice(0, 240) }));
      j.steps.forEach((st, i) => { st.state = i === 0 ? "done" : i === 1 ? "doing" : st.state; });
      if (Date.now() - lastSave > 1500) { lastSave = Date.now(); saveJob(j); }
    },
  }) : await research(user, r.question, {
    depth: "deep", owner: user.id, links: r.links, audience: r.audience, budgetUsd: capOf(j, user), stop: () => j.state !== "running",
    onStep: (x) => {
      r.now = x.text;
      if (x.found !== undefined) r.found = x.found;
      if (x.read !== undefined) r.read = x.read;
      if (x.notes) r.notes = x.notes.slice(-40).map((n) => ({ title: n.source.title.slice(0, 160), kind: n.source.kind, year: n.source.year, read: n.read, relevant: n.relevant, finding: n.finding?.slice(0, 240), quote: n.quotes[0]?.text.slice(0, 240) }));
      const k = stepOf(x.text);
      if (k >= 0) j.steps.forEach((st, i) => { st.state = i < k ? "done" : i === k ? "doing" : st.state === "done" ? "done" : "todo"; });
      if (!x.notes && j.events.at(-1)?.text !== x.text) j.events.push({ at: lastAt(j) + 1, who: "olive", kind: "step", text: x.text });
      j.events = j.events.slice(-200);
      if (Date.now() - lastSave > 1500) { lastSave = Date.now(); saveJob(j); }
    },
  });
  if (j.state !== "running") { saveJob(j); return; }
  const a = user.assistants?.find((x) => x.name === j.assistant) ?? user.assistants?.[0];
  if (a) keepBrief(a, brief);
  r.brief = brief.id; r.now = undefined; r.rounds = [brief.searched.rounds];
  j.spent = { tokens: brief.spend.tokens, usd: brief.spend.usd, asks: 0, byModel: {} };
  j.steps.forEach((st) => { st.state = "done"; });
  j.state = "done"; j.finished = Date.now();
  const { askedOf } = await import("./research/briefmd");
  j.result = fc ? `I checked the facts in ${course?.title ?? "the course"}. ${brief.answer}` : `I finished looking into “${askedOf(r.question).slice(0, 160)}” ${brief.answer}`;
  saveJob(j);
  if (a) {
    a.chat.push({ from: "ai", text: j.result, at: Date.now(), job: j.title, laptop: j.id, brief: brief.id } as never);
    a.unread = (a.unread ?? 0) + 1;
    save();
  }
}
