// Dates. A teacher gives the first week its day, and each week after it starts seven days later unless it has its own.
// A lesson with a day sets the pattern: the lesson in the same place in later weeks falls as far into its week. "Today's lesson" follows the dates, in the viewer's own
// calendar day; a course with no dates keeps the lesson the teacher marked.
import { lessonNumbers, numberIn, weekVersions } from "./numbers";
import type { Course } from "./types";

export type LessonDate = { date: string; own: boolean };

/** The viewer's own calendar day, YYYY-MM-DD. */
export function localDay(now = Date.now()): string {
  return new Date(now).toLocaleDateString("en-CA");
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA");
}

/** Days from one day to another. */
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

/**
 * The day each week starts: the one it was given, or seven days after the week before. A course dated only by its
 * lessons: a week starts on its first dated lesson, when that isn't in the week it would have been. Versions of a week
 * ("Week 3 ②") start together.
 */
export function weekStarts(course: Pick<Course, "weeks">): Map<string, LessonDate> {
  const out = new Map<string, LessonDate>(), versions = weekVersions(course.weeks), first = new Map<string, string>();
  let prev: string | undefined;
  for (const [i, w] of course.weeks.entries()) {
    // The Shelf has no days (lib/shelf.ts).
    if (w.shelf) continue;
    const key = numberIn(w.title)?.toLowerCase(), twin = versions[i] > 1 && key ? out.get(first.get(key)!) : undefined;
    const next = twin?.date ?? (prev && addDays(prev, 7));
    const days = w.lessons.flatMap((l) => (l.date ? [l.date] : [])).sort();
    const start: LessonDate | undefined = w.date ? { date: w.date, own: true }
      : days.length && (!next || (!twin && (days[0] < next || days[0] > addDays(next, 6)))) ? { date: days[0], own: true }
      : next ? { date: next, own: false } : undefined;
    if (start) out.set(w.id, start);
    if (twin) continue;
    if (key) first.set(key, w.id);
    prev = start?.date ?? prev;
  }
  return out;
}

/** Every lesson's date: its own, or as far into its week as the lesson in the same place the week before. */
export function lessonDates(course: Pick<Course, "weeks">): Map<string, LessonDate> {
  const out = new Map<string, LessonDate>(), starts = weekStarts(course);
  // How far into its week each place's lesson is.
  let prev: (number | undefined)[] = [];
  // Versions of a week (two called "Week 3") are the same week: the later ones fall on the first one's days, and the
  // next week follows the first. So do versions of a lesson in a week.
  const versions = weekVersions(course.weeks), numbers = lessonNumbers(course.weeks);
  const firstRow = new Map<string, (number | undefined)[]>();
  for (const [wi, w] of course.weeks.entries()) {
    const start = starts.get(w.id)?.date;
    if (!start) continue;
    const key = numberIn(w.title)?.toLowerCase();
    const twin = versions[wi] > 1 && key ? firstRow.get(key) : undefined;
    const taken: number[] = [];
    const places = w.lessons.map((l) => { const n = numbers.get(l.id)!.n; if (!taken.includes(n)) taken.push(n); return taken.indexOf(n); });
    const from = twin?.length ? twin : prev;
    const all = w.lessons.map((l, li): LessonDate | undefined => {
      const i = places[li], same = places.indexOf(i);
      if (l.date) return { date: l.date, own: true };
      if (same < li && w.lessons[same].date) return { date: w.lessons[same].date!, own: false };
      const far = from.length ? from[Math.min(i, from.length - 1)] : undefined;
      // A week's first lesson with no day of its own (and no week before to follow) is on the week's first day, even
      // when later lessons in the week have days.
      if (far === undefined && i === 0) return { date: start, own: false };
      return far === undefined ? undefined : { date: addDays(start, far), own: false };
    });
    w.lessons.forEach((l, i) => all[i] && out.set(l.id, all[i]!));
    if (twin) continue;
    // What later weeks follow: one place in the week for each lesson, the first version's. (A lesson put
    // outside its week is the odd one out: later weeks keep the pattern from before.)
    const row = taken.map((_, i) => { const d = all[places.indexOf(i)]?.date; const far = d === undefined ? undefined : daysBetween(start, d); return far !== undefined && (far < 0 || far > 6) ? prev[i] : far; });
    if (key) firstRow.set(key, row);
    if (row.length) prev = row;
  }
  return out;
}

/**
 * Today's lesson: the latest one dated today or earlier (else the first dated one). A week whose lessons have no days
 * counts from its first day, for its first lesson. Without dates, the marked one.
 */
export function todayLessonId(course: Pick<Course, "weeks" | "currentLessonId">, day = localDay()): string {
  const own = lessonDates(course), starts = weekStarts(course);
  if (!starts.size) return course.currentLessonId;
  const dates = new Map(own);
  for (const w of course.weeks) { const st = starts.get(w.id), l = w.lessons[0]; if (st && l && !w.lessons.some((x) => own.has(x.id))) dates.set(l.id, { date: st.date, own: st.own }); }
  // Of versions of one lesson (or week), the first is the class's.
  const numbers = lessonNumbers(course.weeks);
  const lessons = course.weeks.flatMap((w) => w.lessons).filter((l) => dates.has(l.id) && (numbers.get(l.id)?.k === 1 || dates.get(l.id)!.own));
  let best: string | undefined;
  let bestDay = "";
  for (const l of lessons) {
    const d = dates.get(l.id)!.date;
    if (d <= day && (d > bestDay || (d === bestDay && numbers.get(l.id)?.k === 1))) { best = l.id; bestDay = d; }
  }
  return best ?? lessons[0]?.id ?? course.currentLessonId;
}

/** A week's last day: six days on, or the day before the next week that starts sooner. */
export function weekEnd(start: string, starts: Iterable<LessonDate>): string {
  let end = addDays(start, 6);
  for (const s of starts) if (s.date > start && s.date <= end) end = addDays(s.date, -1);
  return end;
}

/**
 * Weeks with nothing in them: seven days or more between the end of a week and the start of the next. By the week that
 * comes after (and its versions, which start with it).
 */
export function breaks(course: Pick<Course, "weeks">): Map<string, { from: string; to: string }> {
  const out = new Map<string, { from: string; to: string }>(), starts = weekStarts(course);
  const taken = [...lessonDates(course).values()].map((d) => d.date), days = [...new Set([...starts.values()].map((s) => s.date))].sort();
  days.forEach((day, i) => {
    if (!i) return;
    const from = addDays(days[i - 1], 7), to = addDays(day, -1);
    if (daysBetween(from, to) < 6 || taken.some((d) => d >= from && d <= to)) return;
    for (const w of course.weeks) if (starts.get(w.id)?.date === day) out.set(w.id, { from, to });
  });
  return out;
}

/** "Dec 1 – 7", "Nov 30 – Dec 6" */
export function dayRange(a: string, b: string): string {
  const f = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return a === b ? f(a) : a.slice(0, 7) === b.slice(0, 7) ? `${f(a)} – ${Number(b.slice(8))}` : `${f(a)} – ${f(b)}`;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
/**
 * A day as someone types it: "dec 10", "10 dec", "12/10", "thu dec 10", "thu" (the first one from `near`), "10" (the
 * closest one), "today", "tomorrow", 2026-12-10. Without a year, the one closest to `near`. Null: not a day.
 */
export function parseDay(text: string, near = localDay()): string | null {
  let t = text.trim().toLowerCase().replace(/(\d)\.(?=\d)/g, "$1/").replace(/[,.]/g, " ").replace(/([a-z])(\d)/g, "$1 $2").replace(/(\d)(?!st|nd|rd|th)([a-z])/g, "$1 $2").replace(/\s+/g, " ");
  const real = (y: number, m: number, d: number) => { const s = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`, x = new Date(`${s}T12:00:00`); return m >= 1 && m <= 12 && d >= 1 && x.getDate() === d && x.getMonth() === m - 1 ? s : null; };
  const close = (m: number, d: number) => { const y = Number(near.slice(0, 4)); return [y - 1, y, y + 1].flatMap((n) => real(n, m, d) ?? []).sort((a, b) => Math.abs(daysBetween(near, a)) - Math.abs(daysBetween(near, b)))[0] ?? null; };
  const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  if (t === "today") return localDay();
  if (t === "tomorrow" || t === "tmr") return addDays(localDay(), 1);
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(t);
  if (m) return real(+m[1], +m[2], +m[3]);
  const wd = DAYS.findIndex((d) => new RegExp(`^${d}[a-z]*$`).test(t));
  if (wd >= 0) return addDays(near, (wd - weekday(near) + 7) % 7);
  t = t.replace(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]* /, "");
  m = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/.exec(t);
  if (m) return m[3] ? real(year(m[3]), +m[1], +m[2]) : close(+m[1], +m[2]);
  m = /^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?$/.exec(t) ?? null;
  const n = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+)(?: (\d{4}))?$/.exec(t);
  const [mon, day, yr] = m ? [m[1], m[2], m[3]] : n ? [n[2], n[1], n[3]] : [];
  if (mon && day) { const k = MONTHS.findIndex((x) => mon.length >= 3 && mon.startsWith(x)); return k < 0 ? null : yr ? real(+yr, k + 1, +day) : close(k + 1, +day); }
  // Just a number: that day of the month, the closest one.
  if (!/^\d{1,2}$/.test(t)) return null;
  const y = Number(near.slice(0, 4)), k = Number(near.slice(5, 7)) - 1;
  return [-1, 0, 1].flatMap((n) => real(y + Math.floor((k + n) / 12), ((k + n + 12) % 12) + 1, +t) ?? []).sort((a, b) => Math.abs(daysBetween(near, a)) - Math.abs(daysBetween(near, b)))[0] ?? null;
}

/** "Tue, Nov 18" */
export function shortDate(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** 0 = Sunday … 6 = Saturday, for a YYYY-MM-DD day. */
export const weekday = (day: string) => new Date(`${day}T12:00:00`).getDay();

export type Move = { id: string; title: string; from: string; to: string };
/**
 * A day with no class ("no class next Wednesday"): from that day on, each lesson moves to the next class day (the
 * lesson after it's day; the last one as far after as the gap before it), and each due date moves as far as the class
 * day before it did. Or, with `days`, everything from that day on moves that many days. Days are the ones students
 * see (a lesson's own, or the one it follows from its week).
 */
export function shiftFrom(course: Pick<Course, "weeks">, off: string, days?: number): { lessons: Move[]; cards: Move[] } {
  const when = lessonDates(course);
  const all = course.weeks.flatMap((w) => w.lessons);
  const dated = all.flatMap((l) => { const d = when.get(l.id)?.date; return d && d >= off ? [{ l, d }] : []; });
  const slots = [...new Set(dated.map((x) => x.d))].sort();
  const to = new Map<string, string>();
  if (days) for (const s of slots) to.set(s, addDays(s, days));
  else if (slots.length && slots[0] === off) {
    const gap = slots.length > 1 ? daysBetween(slots[slots.length - 2], slots[slots.length - 1]) : 7;
    slots.forEach((s, i) => to.set(s, slots[i + 1] ?? addDays(s, gap || 7)));
  }
  if (!to.size && !days) return { lessons: [], cards: [] };
  // A due date moves as far as the class day before it (on or after `off`), or by `days`.
  const by = (d: string) => {
    if (days) return addDays(d, days);
    const before = slots.filter((s) => s <= d).pop();
    return before ? addDays(d, daysBetween(before, to.get(before)!)) : d;
  };
  const lessons = dated.map(({ l, d }) => ({ id: l.id, title: l.title, from: d, to: to.get(d)! })).filter((x) => x.to && x.to !== x.from);
  const cards = all.flatMap((l) => l.modules.flatMap((m) => (m.due && m.due >= off ? [{ id: m.id, title: m.title, from: m.due, to: by(m.due) }] : []))).filter((x) => x.to !== x.from);
  return { lessons, cards };
}
