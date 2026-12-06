import { unfinished } from "./kinds";
import type { Audience, Course, Lesson, Module, PresetId, Profile } from "./types";
import { followUps, leavesOf, type TreeView } from "./branching";
import { groupingsOf } from "./shared";

export const PRESETS: Record<PresetId, Omit<Profile, "preset">> = {
  primary: { density: "spacious", autonomy: "sequential", horizon: "lesson", entry: "code" },
  secondary: { density: "comfortable", autonomy: "free", horizon: "week", entry: "code" },
  higher: { density: "compact", autonomy: "free", horizon: "term", entry: "account" },
};

export const PRESET_LABELS: Record<PresetId, string> = {
  primary: "Elementary",
  secondary: "Middle & high school",
  higher: "College & adult",
};

export function fromPreset(id: PresetId): Profile {
  return { preset: id, ...PRESETS[id] };
}

/**
 * The cards one student actually sees in a lesson.
 * Teacher-assigned versions show only the assigned one. In a choice slot the student sees every
 * version until they pick one; after that, only their pick.
 */
/** The students a card is only for (its audience is some students). */
export const studentsOf = (a: Audience): string[] => (a.kind !== "student" ? [] : (a.studentIds ?? [a.studentId]).filter(Boolean));
/** The groups a card is only for, as "groupingId~groupId". */
export const groupsOf = (a: Audience): string[] => (a.kind !== "student" ? [] : a.groups ?? []);
/** A group a card can go to: "groupingId~groupId" to the group, if it still exists. */
export function groupByRef(course: Pick<Course, "groups" | "groupings">, ref: string) {
  const [gs, g] = ref.split("~");
  const grouping = groupingsOf(course).find((x) => x.id === gs);
  const group = grouping?.groups.find((x) => x.id === g);
  return group && grouping ? { grouping, group } : undefined;
}
/** Every student a some-students card reaches: those picked, and whoever is in a picked group now. */
export function audienceStudents(course: Pick<Course, "groups" | "groupings">, a: Audience): string[] {
  const out = new Set(studentsOf(a));
  for (const ref of groupsOf(a)) for (const id of groupByRef(course, ref)?.group.studentIds ?? []) out.add(id);
  return [...out];
}

export function visibleModules(lesson: Lesson, studentId: string, chosen: Record<string, string> = {}, tree?: TreeView, course?: Pick<Course, "groups" | "groupings">): Module[] {
  // Card trees: a follow-up card is only on the board of a student whose answer dealt it. Callers pass the course's
  // tree (treeView) so wires from other lessons count; without it, only this lesson's wires are seen.
  const hidden = tree?.hidden ?? followUps(lesson);
  const dealt = tree?.dealt ?? new Set<string>();
  // A card group isn't a card a student opens: its cards are, framed together, and only while the group is on the board.
  const groupHidden = new Set<string>();
  for (const g of lesson.modules) if (g.type === "group" && hidden.has(g.id) && !dealt.has(g.id)) for (const c of leavesOf(g, lesson.modules)) groupHidden.add(c.id);
  const firstVariant: Record<string, string> = {};
  const counts: Record<string, number> = {};
  for (const m of lesson.modules) {
    if (m.audience?.kind !== "branch") continue;
    if (!(m.audience.slot in firstVariant)) firstVariant[m.audience.slot] = m.audience.variant;
    counts[m.audience.slot] = (counts[m.audience.slot] ?? 0) + 1;
  }
  const out: Module[] = [];
  for (const m of lesson.modules) {
    const a = m.audience ?? { kind: "all" as const };
    if (m.type === "group" || groupHidden.has(m.id) || unfinished(m)) continue;
    if (hidden.has(m.id) && !dealt.has(m.id)) continue;
    if (a.kind === "all") out.push(m);
    else if (a.kind === "student") {
      // Picked by name, or in a picked group (the course's groups are needed to know who's in one). A student the
      // card was taken from after they'd begun it keeps it: their work stays in view (theirs, and their teacher's).
      if (studentsOf(a).includes(studentId) || (course && groupsOf(a).some((ref) => groupByRef(course, ref)?.group.studentIds.includes(studentId))) || tree?.started?.has(m.id)) out.push(m);
    } else {
      const recommended = lesson.branches[a.slot]?.[studentId] ?? firstVariant[a.slot];
      if (lesson.choiceSlots?.includes(a.slot)) {
        const pick = chosen[a.slot];
        const suggested = lesson.branches[a.slot]?.[studentId];
        if (!pick) out.push({ ...m, choice: { slot: a.slot, variant: a.variant, recommended: a.variant === suggested, count: counts[a.slot] } });
        else if (pick === a.variant) out.push({ ...m, picked: true });
      } else if (a.variant === recommended) out.push(m);
    }
  }
  return out;
}

export function slotVariants(lesson: Lesson): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const m of lesson.modules) {
    if (m.audience?.kind !== "branch") continue;
    const list = (out[m.audience.slot] ??= []);
    if (!list.includes(m.audience.variant)) list.push(m.audience.variant);
  }
  return out;
}

export function findLesson(course: { weeks: { lessons: Lesson[] }[] }, lessonId: string) {
  for (const w of course.weeks) for (const l of w.lessons) if (l.id === lessonId) return l;
  return undefined;
}

export function uid(prefix = "") {
  return prefix + Math.random().toString(36).slice(2, 9);
}

import type { WallSettings } from "./types";
export const DEFAULT_WALL: WallSettings = { posting: "students", comments: true, reactions: "likes", anonymous: false, approval: false };
export const wallOf = (m: { wall?: WallSettings }): WallSettings => ({ ...DEFAULT_WALL, ...m.wall });
