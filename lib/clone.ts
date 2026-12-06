import { uid } from "./profile";
import { mapSlot } from "./branching";
import type { Lesson, Module, Week } from "./types";

/**
 * Deep-copy a lesson with fresh ids everywhere: lesson, cards, attachments, and version slots
 * (with recommendations and choice slots remapped), so the copy never collides with the original.
 * Card trees: wires between copied cards point at the copies; a wire to a card outside what's being copied keeps
 * pointing at that card. Pass `ids` to share one map across several lessons (a whole week).
 */
export function cloneLesson(src: Lesson, title?: string, ids?: Map<string, string>): Lesson {
  const l: Lesson = structuredClone(src);
  const slotMap = new Map<string, string>();
  const slot = (s: string) => slotMap.get(s) ?? (slotMap.set(s, uid("slot-")), slotMap.get(s)!);
  l.id = ids?.get(src.id) ?? uid("l-");
  delete l.copied;
  if (title) l.title = title;
  if (l.next) l.next = l.next.map((x) => ids?.get(x) ?? x);
  const map = ids ?? new Map<string, string>();
  for (const m of l.modules) if (!map.has(m.id)) map.set(m.id, uid("m-"));
  const to = (x: string | null) => (x ? (map.get(x) ?? x) : null);
  // A sign-up poll's groups are named after its card ("gs-<card>", groups "<card>-o<n>"): a card using the groups of a
  // poll that's copied too uses the copy's groups.
  const poll = (gs: string) => (gs.startsWith("gs-") && map.has(gs.slice(3)) ? `gs-${map.get(gs.slice(3))}` : gs);
  const groupRef = (ref: string) => {
    const [gs, g] = ref.split("~");
    const card = gs.slice(3);
    return poll(gs) === gs ? ref : `${poll(gs)}~${g.startsWith(`${card}-o`) ? `${map.get(card)}${g.slice(card.length)}` : g}`;
  };
  l.modules = l.modules.map((m): Module => ({
    ...m,
    id: map.get(m.id)!,
    questions: m.questions?.map((q) => (q.next ? { ...q, next: q.next.map((s) => mapSlot(s, to)) } : q)),
    bands: m.bands?.map((b) => ({ ...b, next: to(b.next) })),
    members: m.members?.map((id) => map.get(id) ?? id),
    // A copy starts without a due date; the old date would make every copied card overdue at once.
    due: undefined,
    attachments: m.attachments?.map((a) => ({ ...a, id: uid("a-") })),
    audience: m.audience.kind === "branch" ? { ...m.audience, slot: slot(m.audience.slot) } : m.audience.kind === "student" && m.audience.groups ? { ...m.audience, groups: m.audience.groups.map(groupRef) } : m.audience,
    grouping: m.grouping && poll(m.grouping),
    // A sign-up poll copied starts open: its groups are new and empty, so a lock would turn every vote away.
    ...(m.signup?.locked ? { signup: { ...m.signup, locked: undefined } } : {}),
  }));
  l.branches = Object.fromEntries(Object.entries(l.branches ?? {}).map(([k, v]) => [slot(k), v]));
  l.choiceSlots = l.choiceSlots?.map(slot);
  return l;
}

export function cloneWeek(src: Week, title?: string): Week {
  // One id map for the whole week, so wires from one lesson to a later one land on the copies.
  const ids = new Map<string, string>();
  // (Placeholder ids a template's lessons share aren't ids: each copy gets its own.)
  for (const l of src.lessons) { if (l.id && src.lessons.filter((x) => x.id === l.id).length === 1) ids.set(l.id, uid("l-")); for (const m of l.modules) ids.set(m.id, uid("m-")); }
  return { id: uid("w-"), ...(src.next?.length ? { next: src.next } : {}), title: title ?? `${src.title} (copy)`, lessons: src.lessons.map((l) => cloneLesson(l, undefined, ids)) };
}
