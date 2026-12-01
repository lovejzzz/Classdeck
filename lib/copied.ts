import { canon } from "./held";
import type { Lesson, Week } from "./types";

// A duplicate says what it's a copy of until someone changes it: what it looked like when it was made is kept with it,
// and the label shows only while it still looks like that. (Dealing it isn't a change.)

/** What a lesson holds, as a short code. Its place in the course and what leads to it aren't part of it. */
function lookOf(l: Lesson): string {
  // ("Lesson 4" is its place, given by the course. So is a week's number.)
  const text = JSON.stringify(canon({ title: /^Lesson \d+$/.test(l.title) ? "" : l.title, goal: l.goal ?? "", date: l.date, openPaths: l.openPaths || undefined, modules: l.modules }));
  let h = 5381, k = 52711;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); h = (Math.imul(h, 33) ^ c) >>> 0; k = (Math.imul(k, 31) + c) >>> 0; }
  return h.toString(36) + k.toString(36);
}
const lookOfUnit = (x: Week | Lesson) => ("lessons" in x ? `${x.title.replace(/^(\p{L}[\p{L} ]*?)\d+/u, "$1")}|${x.lessons.map((l) => `${l.id}:${lookOf(l)}`).join()}` : lookOf(x));

/** Mark a duplicate as one, as it looks now. (What's on Hold in it counts: give it with that in.) */
export const markCopied = (made: Week | Lesson, seen: Week | Lesson, from: string) => { made.copied = { from, look: lookOfUnit(seen) }; };

/** The duplicates nobody has changed yet, and the name of what each was copied from. */
export function copiedUnits(weeks: Week[]): [string, string][] {
  return weeks.flatMap((w) => [w, ...w.lessons] as (Week | Lesson)[]).filter((x) => x.copied && x.copied.look === lookOfUnit(x)).map((x) => [x.id, x.copied!.from]);
}
