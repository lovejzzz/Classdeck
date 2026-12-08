// Olive v0.1 (B6): how this teacher makes things, learned quietly from their courses (and from what they take back of
// hers, which changes/route notes). Nothing to fill in: a line per course and one across their courses, kept with what
// she knows about the teacher, so it's in every turn and shown in her Notebook, where the teacher can take it back.
// One the teacher changed or took back is theirs: she doesn't write over it or bring it back.
import { db, save, type User } from "./store";
import type { Assistant } from "./assistants";
import type { Course, Module } from "./types";

const plain = (s?: string) => (s ?? "").replace(/<[^>]+>|\{[^}]*\}/g, " ").replace(/\s+/g, " ").trim();
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : undefined; };
const kindOf = (m: Module) => (m.kind ?? m.type) as string;
const SAY: Record<string, string> = { content: "a reading", page: "a page", quiz: "a quiz", choice: "a quiz", poll: "a poll", answer: "a task", worksheet: "a worksheet", discussion: "a discussion", group: "a bundle", video: "a video" };
const said = (m: Module) => (/youtube\.com|youtu\.be|vimeo\.com|\.mp4\b/i.test(JSON.stringify({ ...m, questions: undefined })) ? "a video" : SAY[kindOf(m)] ?? kindOf(m));

/** What a set of courses shows about how they're made, in a sentence or two (nothing when there's too little to tell). */
export function styleIn(courses: Course[]): string {
  const lessons = courses.flatMap((c) => c.weeks.flatMap((w) => w.lessons)).filter((l) => l.modules.length);
  const cards = lessons.flatMap((l) => l.modules).filter((m) => m.type !== "group");
  if (cards.length < 6 || lessons.length < 2) return "";
  const out: string[] = [];
  const firsts = new Map<string, number>();
  for (const l of lessons) { const k = said(l.modules[0]); firsts.set(k, (firsts.get(k) ?? 0) + 1); }
  const [open, n] = [...firsts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (n / lessons.length >= 0.6) out.push(`lessons open with ${open}`);
  const lasts = new Map<string, number>();
  for (const l of lessons) { const k = said(l.modules[l.modules.length - 1]); lasts.set(k, (lasts.get(k) ?? 0) + 1); }
  const [close, m] = [...lasts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (m / lessons.length >= 0.6 && close !== open) out.push(`end with ${close}`);
  const per = median(lessons.map((l) => l.modules.length));
  if (per) out.push(`about ${per} cards a lesson`);
  const mins = median(cards.flatMap((c) => (c.minutes ? [c.minutes] : [])));
  if (mins) out.push(`cards of about ${mins} minutes`);
  const words = median(cards.flatMap((c) => { const w = plain(c.body).split(" ").filter(Boolean).length; return w ? [w] : []; }));
  if (words) out.push(words <= 40 ? "short texts (a few sentences)" : words >= 150 ? `long texts (about ${Math.round(words / 50) * 50} words)` : `texts of about ${Math.round(words / 10) * 10} words`);
  // (Quizzes only: a poll is one question with no right answer, and polls would make every quiz look one question long.)
  const quizzes = cards.filter((c) => c.questions?.length && !c.poll && !c.questions.every((q) => q.poll));
  const opts = median(quizzes.flatMap((q) => q.questions!.map((x) => x.options.length)));
  if (quizzes.length >= 2 && opts) out.push(`quizzes with ${median(quizzes.map((q) => q.questions!.length))} question${median(quizzes.map((q) => q.questions!.length)) === 1 ? "" : "s"} of ${opts} options`);
  const asks = cards.filter((c) => /\?\s*$/.test(c.title ?? "")).length;
  if (asks / cards.length >= 0.4) out.push("titles that are questions");
  const you = cards.filter((c) => /\b(you|your)\b/i.test(plain(c.body))).length;
  if (you / cards.length >= 0.5) out.push("written to the student as “you”");
  return out.length >= 2 ? out.join(", ") : "";
}

type Kept = Record<string, string>;
/** Keep her line for a course (and the one across the teacher's courses) up to date, unless the teacher made it theirs. */
export function learnStyle(user: User, a: Assistant, c: Course): string {
  const kept = ((a as Assistant & { styled?: Kept }).styled ??= {}) as Kept;
  const put = (id: string, text: string) => {
    if (!text) return;
    const about = (a.about ??= []);
    const now = about.find((x) => x.id === id);
    // (Changed or taken back by the teacher: theirs now.)
    if (kept[id] !== undefined && (!now || now.text !== kept[id])) return;
    if (now) { if (now.text === text) return; now.text = text; now.at = Date.now(); }
    else about.push({ id, text, at: Date.now() });
    kept[id] = text;
  };
  const one = styleIn([c]);
  put(`style-${c.id}`, one ? `How “${c.title}” is made: ${one}. New cards and weeks there follow it.` : "");
  const mine = Object.values(db().courses).filter((x) => x.ownerId === user.id && !x.sandbox);
  if (mine.length >= 2) { const all = styleIn(mine); put("style-all", all ? `How they make courses (across ${mine.length}): ${all}.` : ""); }
  save();
  return [a.about?.find((x) => x.id === `style-${c.id}`)?.text, a.about?.find((x) => x.id === "style-all")?.text, ...(a.about ?? []).filter((x) => /took back/.test(x.text)).slice(-6).map((x) => x.text)].filter(Boolean).join("\n");
}
