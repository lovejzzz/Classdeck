import { meetingOf } from "./media";
import { hash } from "./cards";
import type { AnswerValue, Module, Progress, Question } from "./types";

/** Compare short answers loosely: case, spacing, and punctuation don't matter. */
/** For comparing short answers: case, accents, apostrophes and thousands separators don't matter. */
export const norm = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/\p{M}+/gu, "").replace(/['’`]/g, "").replace(/(\d),(?=\d{3}\b)/g, "$1").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function isCorrect(q: Question, given: AnswerValue): boolean {
  if (q.kind === "short") {
    const g = norm(String(given));
    // "the Thames" for "Thames": a leading the/a/an doesn't matter either.
    const bare = (x: string) => x.replace(/^(the|a|an) /, "");
    return !!g && (q.accept ?? []).some((a) => norm(a) === g || bare(norm(a)) === bare(g));
  }
  if (q.kind === "multi") {
    const want = [...(q.answerSet ?? [])].sort().join(",");
    return Array.isArray(given) && [...(given as number[])].map(Number).sort().join(",") === want;
  }
  if (q.kind === "order") {
    return Array.isArray(given) && given.length === q.options.length && given.every((x, i) => x === q.options[i]);
  }
  // (What's in a student's own words, only the teacher can say.)
  return q.kind !== "open" && given === q.answer;
}

/** Letters apart (insert, delete, swap one for another). */
function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
  }
  return row[b.length];
}
/** A short answer that's only a spelling slip from an accepted one (a letter off in a short word, up to three in a
 *  long one, as “chlorofill” for “chlorophyll”): that answer. */
export function nearWord(q: Question, given: AnswerValue): string | undefined {
  if (q.kind !== "short") return undefined;
  const g = norm(String(given));
  // (A number a digit off is a different number, not a spelling slip.)
  if (g.length < 3 || /\d/.test(g)) return undefined;
  return (q.accept ?? []).find((a) => { const n = norm(a); if (/\d/.test(n)) return false; const most = n.length <= 5 ? 1 : n.length <= 9 ? 2 : 3; return Math.abs(n.length - g.length) <= most && editDistance(n, g) <= most; });
}

/** A small seeded random generator, so every student gets the same draw on every device. */
function rng(seedText: string) {
  let seed = Math.floor(hash(seedText) * 2147483646) + 1;
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}
export function seededShuffle<T>(list: T[], seedText: string): T[] {
  const out = [...list];
  const r = rng(seedText);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Whether a question is really asked: it has words, or options. A card's only question may leave its words empty, and
 * then the card's title asks it.
 */
export const isAsked = (q: Pick<Question, "text" | "options">) => !!(q.text?.trim() || (q.options ?? []).some((o) => o?.trim()));
/** The questions students actually get: a question the teacher left blank isn't asked. */
export function asked(m: Pick<Module, "questions">): Question[] {
  return (m.questions ?? []).filter(isAsked);
}


/** Whether a question is a vote (no right answer): the card's only question, or one of several. */
export const isVote = (m: Pick<Module, "poll">, q: Pick<Question, "poll">) => !!(m.poll || q.poll);
/** Whether a question to pick from says which answer is right. */
export const hasKey = (q: Pick<Question, "kind" | "options" | "answer" | "answerSet">): boolean => {
  const there = (i: number | undefined) => i !== undefined && !!q.options[i]?.trim();
  return q.kind === "multi" ? !!q.answerSet?.some(there) : there(q.answer);
};
/** A question to pick from with no right answer marked: it's answered, and can deal cards, but isn't graded. (Unlike a vote, the class's answers aren't shown.) */
export const isFree = (m: Pick<Module, "poll">, q: Question): boolean => (q.kind === "open" && !!q.collect) || (!isVote(m, q) && (!q.kind || q.kind === "choice" || q.kind === "multi") && (q.free ?? !hasKey(q)));
/** The questions that count towards a score: the ones with a right answer. */
export const gradedOf = (m: Pick<Module, "questions" | "poll">): Question[] => asked(m).filter((q) => !isVote(m, q) && !isFree(m, q));
/** What a student's score is out of: the graded questions, a question they can skip only once they've answered it. */
export const scoredOf = (m: Pick<Module, "questions" | "poll">, p?: Pick<Progress, "answers" | "first">): Question[] =>
  gradedOf(m).filter((q) => !q.optional || p?.answers?.[q.id] !== undefined || p?.first?.[q.id] !== undefined);
/** Their right answers among those: each question's first answer counts (a later pick doesn't change it), or the teacher's word on an open one. */
export const rightOf = (m: Pick<Module, "questions" | "poll">, p?: Pick<Progress, "answers" | "first" | "results">): number =>
  scoredOf(m, p).filter((q) => (p?.first?.[q.id] ?? p?.results?.[q.id]) === true).length;

/** A question answered in the student's own words: the teacher says whether it's right. */
export const isOpen = (q: Pick<Question, "kind">) => q.kind === "open";
/** One the teacher says is right or not (an open question that only collects an answer isn't). */
export const isChecked = (q: Pick<Question, "kind" | "collect">) => q.kind === "open" && !q.collect;
export const hasOpen = (m: Pick<Module, "questions">) => asked(m).some(isChecked);
/** Open answers handed in that the teacher hasn't checked yet. */
export const unchecked = (m: Pick<Module, "questions">, p?: Pick<Progress, "answers" | "results">): Question[] => asked(m).filter((q) => isChecked(q) && p?.answers?.[q.id] !== undefined && p.results?.[q.id] === undefined);
/** The questions that must be answered for the card to be done (all but the optional ones). */
export const needed = (m: Pick<Module, "questions">): Question[] => asked(m).filter((q) => !q.optional);

/** A short answer (an older card's) that doesn't say yet what's accepted would be wrong for everyone: it can't be dealt. */
export const needsKey = (m: Pick<Module, "questions" | "poll">): boolean => gradedOf(m).some((q) => q.kind === "short" && !q.accept?.some((a) => a.trim()));

/** The options that are really there: one left blank isn't an option (unless they all are, on a card just started). */
export const filledOptions = (q: Pick<Question, "options">): number[] => {
  const all = q.options.map((_, i) => i), filled = all.filter((i) => q.options[i].trim());
  return filled.length ? filled : all;
};
/** A card without the options left blank: what's right, and what each answer deals, move with their options. */
export function withoutBlanks(m: Module): Module {
  if (!m.questions?.some((q) => q.kind !== "short" && q.options.length > 2 && q.options.some((o) => !o.trim()))) return m;
  return { ...m, questions: m.questions.map((q) => {
    if (q.kind === "short") return q;
    let keep = filledOptions(q);
    // Two at least, so there's something to choose between.
    if (keep.length < 2) keep = [...keep, ...q.options.map((_, i) => i).filter((i) => !keep.includes(i))].slice(0, 2).sort((a, b) => a - b);
    if (keep.length === q.options.length) return q;
    const at = (i: number) => keep.indexOf(i);
    return {
      ...q, options: keep.map((i) => q.options[i]),
      ...(q.answer !== undefined ? { answer: at(q.answer) >= 0 ? at(q.answer) : undefined } : {}),
      ...(q.answerSet ? { answerSet: q.answerSet.map(at).filter((i) => i >= 0) } : {}),
      ...(q.next ? { next: keep.map((i) => q.next![i] ?? null) } : {}),
    };
  }) };
}

/** Display order of a question's options for one student. Indexes still refer to the original order. */
export function optionOrder(q: Question, studentId: string, shuffle: boolean): number[] {
  const idx = q.kind === "order" ? q.options.map((_, i) => i) : filledOptions(q);
  // "order" questions are always shown mixed up; that's the task.
  if (q.kind === "order") {
    // Sent to a student already mixed by the server, which alone knows the right order: show it as it came.
    if (q.mixed) return idx;
    const mixed = seededShuffle(idx, `opts:${studentId}:${q.id}`);
    return mixed.every((v, i) => v === i) && idx.length > 1 ? [...idx.slice(1), idx[0]] : mixed;
  }
  return shuffle ? seededShuffle(idx, `opts:${studentId}:${q.id}`) : idx;
}

/** A readable version of an answer, for the teacher. */
export function answerText(q: Question, a: AnswerValue | undefined): string {
  if (a === undefined) return "";
  if (q.input === "file") return String(a).match(/^\[([^\]]*)\]/)?.[1] || "a file";
  if (q.input) return String(a);
  if (q.kind === "short" || isOpen(q)) return `“${a}”`;
  if (q.kind === "order") return (a as string[]).join(" → ");
  if (q.kind === "multi") return (a as number[]).map((i) => q.options[i]).join(", ") || "(none)";
  return q.options[a as number] ?? "";
}

const DAY = 86400000;

// The course's time zone (its teacher's, course.timeZone): a due date ends at midnight there, for everyone, so the
// teacher, the students and the server agree on what's late. Set where a course is shown or worked on (setDueZone);
// unset, the computer's own.
let zone: string | undefined;
/** The server keeps the zone with each request (lib/duezone): in the browser, there's one course on the page. */
type ZoneStore = { getStore(): { zone?: string } | undefined; enterWith(s: { zone?: string }): void };
const serverZones = () => (globalThis as { __qhZoneStore?: ZoneStore }).__qhZoneStore;
export function setDueZone(tz: string | undefined) {
  const z = tz && validZone(tz) ? tz : undefined;
  const st = serverZones();
  if (st) st.enterWith({ zone: z }); else zone = z;
}
const zoneNow = () => { const st = serverZones(); return st ? st.getStore()?.zone : zone; };
const validZone = (tz: string) => { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; } };
/** How far a time zone is ahead of UTC at a moment (ms). */
function offsetAt(t: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(t));
  const g = (k: string) => Number(parts.find((x) => x.type === k)?.value ?? 0);
  return Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - Math.floor(t / 1000) * 1000;
}

/** Midnight at the end of the due date, in the course's time zone (or local time). */
export function dueAt(due: string): number {
  const [y, m, d] = due.split("-").map(Number);
  const zone = zoneNow();
  if (!zone) return new Date(y, (m ?? 1) - 1, d ?? 1, 23, 59, 59).getTime();
  const guess = Date.UTC(y, (m ?? 1) - 1, d ?? 1, 23, 59, 59);
  return guess - offsetAt(guess - offsetAt(guess, zone), zone);
}

/** How a due date reads on a card: "Due today", "Due Thu", "2 days late". */
export function dueInfo(due: string | undefined, now: number): { label: string; tone: "late" | "soon" | "later" } | undefined {
  if (!due || !/^\d{4}-\d{2}-\d{2}$/.test(due)) return undefined;
  const end = dueAt(due);
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const days = Math.floor((end - startOfToday) / DAY);
  if (end < now) {
    const late = Math.max(1, Math.ceil((now - end) / DAY));
    return { label: late === 1 ? "1 day late" : `${late} days late`, tone: "late" };
  }
  if (days === 0) return { label: "Due today", tone: "soon" };
  if (days === 1) return { label: "Due tomorrow", tone: "soon" };
  const date = new Date(end);
  const label = days < 7 ? `Due ${date.toLocaleDateString("en-US", { weekday: "short" })}` : `Due ${date.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
  return { label, tone: days <= 2 ? "soon" : "later" };
}

/** A card with a meeting link (Zoom, Meet, Teams…): its date is when the meeting is, not a deadline. */
export const isMeeting = (m: Pick<Module, "attachments">) => (m.attachments ?? []).some((a) => a.kind === "link" && !!meetingOf(a.url));

/** A wall-clock time on a day, in the course's time zone (or local time, with none set), as a moment. */
function inCourseZone(y: number, mo: number, d: number, h: number, mi: number): number {
  const zone = zoneNow();
  if (!zone) return new Date(y, mo - 1, d, h, mi).getTime();
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  return guess - offsetAt(guess - offsetAt(guess, zone), zone);
}

/** A card's date as students see it: a due date, or, on a card with a meeting link, when the meeting is (with its time). */
export function dueOf(m: Pick<Module, "due" | "dueTime" | "attachments">, now: number): { label: string; tone: "late" | "soon" | "later" } | undefined {
  const service = (m.attachments ?? []).map((a) => (a.kind === "link" ? meetingOf(a.url) : undefined)).find(Boolean);
  if (!service || !m.due || !/^\d{4}-\d{2}-\d{2}$/.test(m.due)) return dueInfo(m.due, now);
  const [y, mo, d] = m.due.split("-").map(Number);
  const [h, mi] = (m.dueTime ?? "").split(":").map(Number);
  // The meeting's time is the course's (its teacher's clock): the moment it is, shown in the student's own time.
  const at = inCourseZone(y, mo, d, m.dueTime ? h : 23, m.dueTime ? mi : 59);
  const time = m.dueTime ? ` ${new Date(at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` : "";
  const there = new Date(at);
  const days = Math.floor((new Date(there.getFullYear(), there.getMonth(), there.getDate()).getTime() - new Date(now).setHours(0, 0, 0, 0)) / DAY);
  if (at < now - 2 * 3600 * 1000) return { label: `Met ${new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`, tone: "later" };
  if (days <= 0) return { label: `Meeting today${time}`, tone: "soon" };
  if (days === 1) return { label: `Meeting tomorrow${time}`, tone: "soon" };
  const date = new Date(at).toLocaleDateString("en-US", days < 7 ? { weekday: "short" } : { month: "short", day: "numeric" });
  return { label: `Meeting ${date}${time}`, tone: days <= 2 ? "soon" : "later" };
}

/** A late card is one with a due date in the past that isn't done. */
/** Finished, for counting and lateness. A card group finished once stays finished while the student tries it again. */
export const isFinished = (m: Module, p: Progress | undefined) => p?.status === "done" || (m.type === "group" && !!p?.tries?.length);

// A meeting that has happened isn't late work: its date was when to join, not a deadline.
// A card whose due date had passed before the student joined the class isn't late for them (`joined`: when they did).
export const isLate = (m: Module, p: Progress | undefined, now: number, joined?: number) => !!m.due && !isMeeting(m) && !isFinished(m, p) && dueAt(m.due) < now && !(joined && dueAt(m.due) < joined);

/** A date `n` days from now as YYYY-MM-DD (local). */
export function isoDay(n: number, from = Date.now()): string {
  const d = new Date(from + n * DAY);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const fmtSec = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** An "order" question's options as students get them: mixed, and never already in the right order. */
export function mixedOrder(options: string[], seed: string): string[] {
  const idx = options.map((_, i) => i);
  const m = seededShuffle(idx, `mix:${seed}`);
  const out = m.every((v, i) => v === i) && idx.length > 1 ? [...idx.slice(1), idx[0]] : m;
  return out.map((i) => options[i]);
}

/**
 * A discussion card's progress for one student: whether they posted, and how many classmates' posts they replied to.
 * With replies required, the card is done once they have posted and replied to that many different classmates.
 */
export function wallProgress(posts: { id: string; moduleId: string; studentId: string; mine?: boolean; comments?: { from: string }[] }[], moduleId: string, studentId: string, needed = 0) {
  const here = posts.filter((p) => p.moduleId === moduleId);
  const own = (p: { studentId: string; mine?: boolean }) => p.mine || p.studentId === studentId;
  const posted = here.some(own);
  const replied = here.filter((p) => !own(p) && p.studentId !== "teacher" && (p.comments ?? []).some((c) => c.from === studentId)).length;
  return { posted, replied, needed, done: posted && replied >= needed };
}
