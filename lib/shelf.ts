// The Shelf: cards students keep all term (a journal, a rubric, a word bank), under the course's last lesson.
// It's stored as a week of its own (Week.shelf) holding one lesson (Lesson.shelf), always the last week, so every place
// that finds a card by walking weeks → lessons → cards finds the Shelf's cards too. It isn't part of the timetable: no
// number, no days, never today's lesson. It exists only while it has cards.
import type { Course, Lesson, Week } from "./types";

type Weeks = { shelf?: boolean; lessons: Lesson[] }[];

export const SHELF = "Shelf";

/** The Shelf's lesson, if the course has one. */
export const shelfOf = (weeks: Weeks): Lesson | undefined => weeks.find((w) => w.shelf)?.lessons[0];
/** Is this lesson the Shelf? */
export const isShelf = (l: { shelf?: boolean } | undefined | null) => !!l?.shelf;
/** The weeks of the timetable: all but the Shelf's. */
export const realWeeks = <T extends { shelf?: boolean }>(weeks: T[]): T[] => (weeks.some((w) => w.shelf) ? weeks.filter((w) => !w.shelf) : weeks);

/** A new, empty Shelf (its week). */
export function newShelf(uid: (prefix: string) => string): Week {
  return { id: uid("w-"), title: SHELF, shelf: true, lessons: [{ id: uid("l-"), title: SHELF, shelf: true, modules: [], branches: {} }] };
}

/**
 * Keep the Shelf as it must be: at most one, the last week, one lesson, gone once it has no cards. A course without a
 * Shelf is left exactly as it is. Returns true when it changed something.
 */
export function tidyShelf(course: Pick<Course, "weeks" | "currentLessonId">): boolean {
  if (!course.weeks.some((w) => w.shelf || w.lessons.some((l) => l.shelf))) return false;
  const before = JSON.stringify(course.weeks.map((w) => [w.id, w.shelf, w.lessons.map((l) => [l.id, l.shelf, l.modules.length])]));
  // A Shelf lesson outside the Shelf's week (moved there some other way) is a plain lesson again.
  for (const w of course.weeks) if (!w.shelf) for (const l of w.lessons) delete l.shelf;
  const shelves = course.weeks.filter((w) => w.shelf);
  let keep = shelves[0];
  // More than one (two merged edits): their cards go into the first.
  for (const extra of shelves.slice(1)) keep.lessons.push(...extra.lessons);
  if (keep) {
    const [first, ...rest] = keep.lessons;
    if (first) { first.shelf = true; first.title = SHELF; for (const l of rest) first.modules.push(...l.modules); keep.lessons = [first]; }
    keep.title = SHELF;
    delete keep.date;
    delete first?.date;
    delete first?.n;
    delete keep.next;
    delete first?.next;
  }
  course.weeks = course.weeks.filter((w) => !w.shelf);
  if (keep?.lessons[0]?.modules.length) course.weeks.push(keep);
  // Never today's lesson.
  if (keep && course.currentLessonId === keep.lessons[0]?.id && course.weeks[0]?.lessons[0]) course.currentLessonId = course.weeks.find((w) => !w.shelf)?.lessons[0]?.id ?? course.currentLessonId;
  return JSON.stringify(course.weeks.map((w) => [w.id, w.shelf, w.lessons.map((l) => [l.id, l.shelf, l.modules.length])])) !== before;
}
