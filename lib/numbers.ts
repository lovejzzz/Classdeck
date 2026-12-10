// Week and lesson numbers. A week's number is in its name ("Week 3 · Fractions"); a lesson's is its place in the course
// unless the teacher set one. Two weeks (or lessons) may have the same number: versions of it for students on different
// paths. The later ones carry a circled number after it ("Week 3 ②"), worked out from their order, never stored.
import type { Lesson, Week } from "./types";

type Weeks = { id?: string; title: string; shelf?: boolean; lessons: Lesson[] }[];

const CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
/** What follows a number: nothing for the first with it, then ②, ③… */
export const markOf = (k: number) => (k > 1 ? ` ${CIRCLED[k - 1] ?? `(${k})`}` : "");

// Only where the number ends the label: "Week 2b" and "Week 2 (copy)" are names of their own, not versions of Week 2.
const NUMBERED = /^\p{L}[\p{L} ]{0,14}? ?\d+(?=\s*(?:$|·|:|–|—|-\s))/u;
/** The numbered start of a week's name ("Week 3", "Unit 2"), or null. */
export const numberIn = (title: string) => NUMBERED.exec(title.trim())?.[0] ?? null;

/** Each week's place among the weeks with its number (1 for the first, or where there's no number). */
export function weekVersions(weeks: Weeks): number[] {
  const seen = new Map<string, number>();
  return weeks.map((w) => {
    const key = numberIn(w.title)?.toLowerCase();
    if (!key) return 1;
    seen.set(key, (seen.get(key) ?? 0) + 1);
    return seen.get(key)!;
  });
}

/** A week's name with its circled number: "Week 3 ② · Fractions". */
export const withMark = (title: string, k: number) => {
  const n = k > 1 ? numberIn(title) : null;
  return n ? `${title.trim().slice(0, n.length)}${markOf(k)}${title.trim().slice(n.length)}` : title;
};

/** Each lesson's number, and its place among the lessons with that number. */
export function lessonNumbers(weeks: Weeks): Map<string, { n: number; k: number; own: boolean }> {
  const out = new Map<string, { n: number; k: number; own: boolean }>();
  const firstOf = new Map<string, number>();
  const seen = new Map<number, number>();
  const versions = weekVersions(weeks);
  let top = 0;
  weeks.forEach((w, wi) => {
    // The Shelf has no number (lib/shelf.ts).
    if (w.shelf) { for (const l of w.lessons) out.set(l.id, { n: 0, k: 1, own: true }); return; }
    const key = numberIn(w.title)?.toLowerCase();
    // Another version of a week starts from the same lesson number as the first one.
    let next = versions[wi] > 1 && key && firstOf.has(key) ? firstOf.get(key)! : top + 1;
    w.lessons.forEach((l, li) => {
      const n = l.n ?? next;
      if (li === 0 && key && !firstOf.has(key)) firstOf.set(key, n);
      seen.set(n, (seen.get(n) ?? 0) + 1);
      out.set(l.id, { n, k: seen.get(n)!, own: l.n !== undefined });
      next = n + 1;
      top = Math.max(top, n);
    });
  });
  return out;
}

/** Weeks and lessons as shown: weeks with their circled numbers, and lessons with the same name told apart ("Review ②"). */
export function marked<T extends Pick<Week, "title" | "lessons">>(weeks: T[]): T[] {
  const v = weekVersions(weeks);
  const seen = new Map<string, number>();
  return weeks.map((w, i) => ({
    ...w,
    title: withMark(w.title, v[i]),
    lessons: w.lessons.map((l) => {
      const key = (l.title ?? "").trim().toLowerCase();
      if (!key) return l;
      const k = (seen.get(key) ?? 0) + 1;
      seen.set(key, k);
      return k > 1 ? { ...l, title: l.title.trim() + markOf(k) } : l;
    }),
  }));
}

/** The short name of each week as shown ("Week 3 ②"), by its id. */
export const weekLabels = (weeks: Week[]) => new Map(marked(weeks).map((w) => [w.id, w.title.split(" · ")[0]]));

/** The next free number for "Week N" or "Lesson N": one past the highest in use, so names never repeat. */
export function nextNumber(titles: string[], word: "Week" | "Lesson"): number {
  const re = new RegExp(`^${word} (\\d+)\\b`);
  const used = titles.map((t) => Number(re.exec(t)?.[1] ?? NaN)).filter((n) => !Number.isNaN(n));
  return used.length ? Math.max(...used) + 1 : titles.length + 1;
}
