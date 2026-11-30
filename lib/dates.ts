// Lesson dates. A teacher dates the first week's lessons; every later lesson falls a week after the lesson in the
// same place the week before, unless it has its own date. "Today's lesson" follows the dates, in the viewer's own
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

/** Every lesson's date: its own, or worked out from the lesson in the same place a week earlier. */
export function lessonDates(course: Pick<Course, "weeks">): Map<string, LessonDate> {
  const out = new Map<string, LessonDate>();
  let prev: (LessonDate | undefined)[] = [];
  // Versions of a week (two called "Week 3") are the same week: the later ones fall on the first one's days, and the
  // next week follows the first. So do versions of a lesson in a week.
  const versions = weekVersions(course.weeks), numbers = lessonNumbers(course.weeks);
  const firstRow = new Map<string, (LessonDate | undefined)[]>();
  for (const [wi, w] of course.weeks.entries()) {
    const key = numberIn(w.title)?.toLowerCase();
    const twin = versions[wi] > 1 && key ? firstRow.get(key) : undefined;
    const taken: number[] = [];
    const places = w.lessons.map((l) => { const n = numbers.get(l.id)!.n; if (!taken.includes(n)) taken.push(n); return taken.indexOf(n); });
    const all = w.lessons.map((l, li) => {
      const i = places[li], same = places.indexOf(i);
      if (l.date) return { date: l.date, own: true };
      if (same < li && w.lessons[same].date) return { date: w.lessons[same].date!, own: false };
      const t = twin?.length ? twin[Math.min(i, twin.length - 1)] : undefined;
      if (t) return { date: t.date, own: false };
      const above = prev.length ? prev[Math.min(i, prev.length - 1)] : undefined;
      return above ? { date: addDays(above.date, 7), own: false } : undefined;
    });
    w.lessons.forEach((l, i) => all[i] && out.set(l.id, all[i]!));
    // What later weeks follow: one date for each place, the first version's.
    const row = taken.map((_, i) => all[places.indexOf(i)]);
    if (twin) continue;
    if (key) firstRow.set(key, row);
    // A week with no lessons passes the dates above it on, a week later.
    prev = row.length ? row : prev.map((x) => (x ? { date: addDays(x.date, 7), own: false } : x));
  }
  return out;
}

/** Today's lesson: the latest one dated today or earlier (else the first dated one); without dates, the marked one. */
export function todayLessonId(course: Pick<Course, "weeks" | "currentLessonId">, day = localDay()): string {
  const dates = lessonDates(course);
  if (!dates.size) return course.currentLessonId;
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

/** "Tue, Nov 18" */
export function shortDate(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** 0 = Sunday … 6 = Saturday, for a YYYY-MM-DD day. */
export const weekday = (day: string) => new Date(`${day}T12:00:00`).getDay();

/**
 * Dates for a run of lessons, in order: the first on `start` (or the first class day after it), each next one on the
 * next class day. `days` are the weekdays class meets (0 = Sunday); `skip` are days with no class (holidays).
 */
export function scheduleDates(count: number, start: string, days: number[], skip: string[] = []): string[] {
  const out: string[] = [];
  if (!days.length || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return out;
  const off = new Set(skip);
  let d = start;
  for (let guard = 0; out.length < count && guard < 3000; guard++, d = addDays(d, 1)) {
    if (days.includes(weekday(d)) && !off.has(d)) out.push(d);
  }
  return out;
}
