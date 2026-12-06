import type { Course, Student } from "./types";

/**
 * A student the teacher removed, coming back (added again by name or email, letting them in, joining with the class
 * code): their old place, so the work they did is theirs again. Taken off the removed list. Matched by account first,
 * then email, then name.
 */
export function takeBackSeat(course: Course, who: { userId?: string; email?: string; name?: string }): Student | undefined {
  const list = course.removed ?? [];
  const low = (s?: string) => s?.trim().toLowerCase();
  const i = [
    (x: Student) => !!who.userId && x.userId === who.userId,
    (x: Student) => !!who.email && low(x.email) === low(who.email),
    (x: Student) => !!who.name && !x.userId && low(x.name) === low(who.name),
  ].map((f) => list.findIndex(f)).find((k) => k >= 0);
  if (i === undefined) return undefined;
  const [seat] = list.splice(i, 1);
  if (!list.length) course.removed = undefined;
  const { removedAt: _gone, ...st } = seat; // eslint-disable-line @typescript-eslint/no-unused-vars
  return st;
}

/** Note a removed student (a real one), to give their place back if they're added again. */
export function noteRemoved(course: Course, st: Student) {
  if (st.demo) return;
  course.removed = [...(course.removed ?? []).filter((x) => x.id !== st.id), { ...st, removedAt: Date.now() }].slice(-300);
}

/**
 * A student new to the class (let in, added, joined with the code): into the smallest group of the class's groups and
 * of each set of groups the teacher made, so a card for a group, or a group's discussion, reaches them too. Not the
 * groups of a sign-up poll (those are the students' own picks).
 */
export function placeInGroups(course: Course, sid: string) {
  const smallest = <G extends { studentIds: string[] }>(gs: G[]) => [...gs].sort((a, b) => a.studentIds.length - b.studentIds.length)[0];
  if (course.groups?.length && !course.groups.some((g) => g.studentIds.includes(sid))) smallest(course.groups).studentIds.push(sid);
  for (const gs of course.groupings ?? []) {
    if (gs.id.startsWith("gs-") || !gs.groups.length || gs.groups.some((g) => g.studentIds.includes(sid))) continue;
    smallest(gs.groups).studentIds.push(sid);
  }
}
