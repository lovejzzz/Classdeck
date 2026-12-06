// Who has a card. One answer, for everything a student may open, write in, hand in, reply to or be counted on:
// first whether the card is on their board (lib/profile.ts visibleModules), and only then which group they're in.
import { leavesOf, treeView } from "./branching";
import { entryOf } from "./collab";
import { audienceStudents, groupByRef, groupsOf, studentsOf, visibleModules } from "./profile";
import { cardOf, writersOf } from "./shared";
import { db } from "./store";
import type { Course, Lesson, Module } from "./types";

export const treeOf = (course: Course, studentId: string) => treeView(course.weeks, db().progress[course.id]?.[studentId]);

export function findModule(course: Course, moduleId: string): { lesson: Lesson; mod: Module } | undefined {
  for (const w of course.weeks) for (const lesson of w.lessons) {
    const mod = lesson.modules.find((m) => m.id === moduleId);
    if (mod) return { lesson, mod };
  }
}

/** Whether a card is on this student's board: visible to them. */
export function onBoard(course: Course, studentId: string, moduleId: string): boolean {
  const found = findModule(course, moduleId);
  if (!found) return false;
  const chosen = db().choices[course.id]?.[studentId] ?? {};
  const shown = new Set(visibleModules(found.lesson, studentId, chosen, treeOf(course, studentId), course).map((m) => m.id));
  // A card group is on the board when its cards are (trying it again is done on the group).
  if (found.mod.type === "group") return leavesOf(found.mod, found.lesson.modules).some((c) => shown.has(c.id));
  return shown.has(moduleId);
}

/** The students who write in a shared page: those it belongs to who have its card. */
export const writersHaving = (course: Course, key: string) => writersOf(course, key).filter((id) => onBoard(course, id, cardOf(key)));

/** Pages this student wrote in with a group they've since left, to read (the card they're on is still theirs). */
export function earlierPages(course: Course, m: Module, studentId: string): string[] {
  if (m.writers !== "group") return [];
  const all = (db().collab[course.id] ?? {}) as Record<string, { md: string; past?: string[] }>;
  return Object.entries(all).filter(([key, e]) => cardOf(key) === m.id && e.past?.includes(studentId) && e.md.trim()).map(([, e]) => e.md);
}

/**
 * The course's groups before a change, for `groupsChanged` after it. Anything may change them: the teacher, a sign-up
 * vote, a grouping removed.
 */
export type GroupsBefore = { was: string; course: Pick<Course, "groups" | "groupings" | "students">; pages: Map<string, string[]>; cards: Map<string, string[]> };
const groupsJson = (course: Course) => JSON.stringify([course.groups ?? [], course.groupings ?? []]);
const allCards = (course: Course) => course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules));
export function groupsBefore(course: Course): GroupsBefore {
  const keys = Object.keys(db().collab[course.id] ?? {}).filter((k) => k.includes(":g:"));
  return {
    was: groupsJson(course),
    course: structuredClone({ groups: course.groups, groupings: course.groupings, students: course.students.map(({ id, name }) => ({ id, name })) }) as GroupsBefore["course"],
    pages: new Map(keys.map((k) => [k, writersOf(course, k)])),
    cards: new Map(allCards(course).filter((m) => groupsOf(m.audience).length).map((m) => [m.id, audienceStudents(course, m.audience)])),
  };
}

/**
 * After groups changed: someone who left a group can still read the page they wrote there, and keeps a card their group
 * had if they've started it. A card only for a group that's gone stays with the students who had it, so it never ends
 * up with nobody.
 */
export function groupsChanged(course: Course, before: GroupsBefore) {
  if (groupsJson(course) === before.was) return;
  const here = (id: string) => course.students.some((s) => s.id === id);
  for (const [key, had] of before.pages) {
    const e = entryOf(course.id, key);
    if (!e) continue;
    const now = writersOf(course, key);
    const past = new Set((e.past ?? []).filter((id) => here(id) && !now.includes(id)));
    if (e.md.trim()) for (const id of had) if (here(id) && !now.includes(id)) past.add(id);
    e.past = past.size ? [...past] : undefined;
  }
  const progress = db().progress[course.id] ?? {};
  // Cards on Hold too: dealt later, they'd bring back groups that are gone (or miss who's in them now).
  const held = (db().held[course.id] ?? []).flatMap((h) => Object.values(h.cards).flatMap((c) => (c.now ? [c.now] : [])));
  for (const m of [...allCards(course), ...held]) {
    const a = m.audience, had = before.cards.get(m.id);
    if (a.kind !== "student" || !a.groups?.length) continue;
    const gone = a.groups.filter((ref) => !groupByRef(course, ref));
    const keep = new Set(studentsOf(a));
    for (const ref of gone) for (const id of groupByRef(before.course, ref)?.group.studentIds ?? []) if (here(id)) keep.add(id);
    const left = a.groups.filter((ref) => !gone.includes(ref));
    const reach = new Set([...keep, ...audienceStudents(course, { ...a, groups: left })]);
    for (const id of had ?? []) {
      const p = progress[id]?.[m.id];
      if (here(id) && !reach.has(id) && p && (p.status !== "todo" || p.output || p.work?.length)) keep.add(id);
    }
    // Someone writing in a group's page has started it, though nothing is kept in their own progress yet.
    for (const [key, ids] of before.pages) if (cardOf(key) === m.id) for (const id of ids) if (entryOf(course.id, key)?.past?.includes(id) && had?.includes(id) && !reach.has(id)) keep.add(id);
    a.groups = left.length ? left : undefined;
    a.studentIds = [...keep];
    a.studentId = a.studentIds[0] ?? "";
  }
}
