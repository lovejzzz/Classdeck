// The trash: what's deleted waits here for 30 days, to be put back, before it's gone for good. Cards, lessons and
// weeks wait in their course's trash (course.trash, on the map's trash bin); whole courses in their teacher's
// (lib/coursebin.ts). Deleting by hand and deleting through an AI land in the same place.
import { DONE, SCORE, keptWire, slotOf, targetsOf, unitsIn, wiresOf, deleteCardIn } from "./branching";
import type { Held } from "./held";
import { addDays, localDay } from "./dates";
import type { Course, Lesson, Module, TrashEntry } from "./types";

export const TRASH_DAYS = 30;
const DAY = 24 * 3600 * 1000;
export const TRASH_MS = TRASH_DAYS * DAY;
/** Entries deleted before the trash kept things for 30 days count from this release (2026-12-04), not from then. */
export const TRASH_FROM = Date.UTC(2026, 11, 4);
/** All of a course's trash together, at most (oldest go first past it). */
const TRASH_MAX = 6_000_000;

/** When an entry deleted at `at` is gone for good. */
export const goneAt = (at: number) => Math.max(at, TRASH_FROM) + TRASH_MS;
/** (v0.3.2) The day it was deleted, in the teacher's own calendar (UTC made last night's "today"), and today or yesterday said. */
function whenDeleted(at: number, now: number): string {
  const day = localDay(at), today = localDay(now);
  return day === today ? `today (${day})` : day === addDays(today, -1) ? `yesterday (${day})` : day;
}

/** "29 days left", for a teacher. */
export function daysLeft(at: number, now = Date.now()): string {
  const d = Math.max(0, Math.ceil((goneAt(at) - now) / DAY));
  return d <= 1 ? "gone tomorrow" : `${d} days left`;
}

/** A course's trash with what's past its 30 days taken out (and the oldest, if it's grown too big). */
export function keepTrash(list: TrashEntry[] | undefined, now = Date.now()): TrashEntry[] | undefined {
  const fresh = (list ?? []).filter((e) => goneAt(e.at) > now);
  let size = 0;
  const kept: TrashEntry[] = [];
  for (const e of [...fresh].reverse()) {
    size += JSON.stringify(e).length;
    if (size > TRASH_MAX && kept.length) break;
    kept.unshift(e);
  }
  return kept.length ? kept : undefined;
}

/** Into a course's trash (newest last). */
export function putInTrash(course: Course, entry: TrashEntry, now = Date.now()): string[] {
  const before = [...(course.trash ?? []).filter((x) => x.id !== entry.id), entry];
  course.trash = keepTrash(before, now);
  // What had to go to make room (not what was past its 30 days): named, for the teacher to be told.
  const kept = new Set((course.trash ?? []).map((x) => x.id));
  return before.filter((x) => !kept.has(x.id) && goneAt(x.at) > now).map((x) => x.title);
}

const lessonsIn = (c: Course) => c.weeks.flatMap((w) => w.lessons);
const cardsOfLessons = (ls: Lesson[]) => ls.map((l) => ({ lessonId: l.id, lessonTitle: l.title, cards: l.modules.map((m, index) => ({ m, index })) })).filter((x) => x.cards.length);

/** What was on Hold for these cards or lessons: taken out of `held`, and returned to keep with the entry. */
function takeHeld(held: Held[] | undefined, gone: (c: { id: string; lesson: string }) => boolean): { left: Held[]; taken: Held[] } {
  const left: Held[] = [], taken: Held[] = [];
  for (const h of held ?? []) {
    const out = Object.entries(h.cards).filter(([id, c]) => gone({ id, lesson: c.lesson }));
    if (!out.length) { left.push(h); continue; }
    taken.push({ ...h, cards: Object.fromEntries(out) });
    const rest = Object.entries(h.cards).filter(([id, c]) => !gone({ id, lesson: c.lesson }));
    if (rest.length) left.push({ ...h, cards: Object.fromEntries(rest) });
  }
  return { left, taken };
}

/**
 * Delete cards (each with the follow-ups only it deals, and a group's cards with the group) into the trash. Returns the
 * entry, the course's lessons as they are after, and what's still on Hold; nothing is changed until the caller saves.
 */
export function deleteCards(course: Course, held: Held[] | undefined, ids: string[], uid: () => string, by?: string, now = Date.now()): { entry: TrashEntry; lessons: Lesson[]; held: Held[] } {
  const original = lessonsIn(course);
  let lessons = original;
  const gone = new Set<string>();
  for (const id of ids) {
    if (gone.has(id)) continue;
    const r = deleteCardIn(lessons, id);
    r.gone.forEach((x) => gone.add(x));
    const after = new Map(r.after.map((l) => [l.id, l]));
    lessons = lessons.map((l) => after.get(l.id) ?? l);
  }
  const all = original.flatMap((l) => l.modules);
  const before = original.filter((l, i) => l !== lessons[i]);
  const { left, taken } = takeHeld(held, (c) => gone.has(c.id));
  const title = gone.size === 1 || ids.length === 1 ? all.find((m) => m.id === ids[0])?.title || "Untitled card" : `${gone.size} cards`;
  const entry: TrashEntry = {
    id: uid(), at: now, title,
    lessons: before.map((l) => ({ lessonId: l.id, lessonTitle: l.title, cards: l.modules.map((m, index) => ({ m, index })).filter((x) => gone.has(x.m.id)) })).filter((x) => x.cards.length),
    inbound: wiresOf(all).filter((w) => gone.has(w.to) && !gone.has(w.from)).map((w) => keptWire(all, w)),
    ...(taken.length ? { heldParts: taken } : {}),
    ...(by ? { by } : {}),
  };
  return { entry, lessons, held: left };
}

/** What dealt a lesson or week (or the lessons in a week): answers and scores on cards, and lessons or weeks finished. */
function inboundTo(course: Course, ids: Set<string>, inside: Set<string>) {
  const cards = lessonsIn(course).flatMap((l) => l.modules);
  const fromCards = wiresOf(cards).filter((w) => ids.has(w.to) && !inside.has(w.from)).map((w) => keptWire(cards, w));
  const fromUnits = [...unitsIn(course.weeks).values()].flatMap((u) => (inside.has(u.id) ? [] : (u.next ?? []).filter((to) => ids.has(to)).map((to) => ({ from: u.id, q: DONE, option: 0, to }))));
  return [...fromCards, ...fromUnits];
}

/** A lesson or a whole week into the trash (its cards with it). The caller takes it out of the course. */
export function unitEntry(course: Course, held: Held[] | undefined, kind: "lesson" | "week", id: string, uid: () => string, by?: string, now = Date.now()): { entry: TrashEntry; held: Held[] } | null {
  const wi = course.weeks.findIndex((w) => (kind === "week" ? w.id === id : w.lessons.some((l) => l.id === id)));
  if (wi < 0) return null;
  const week = course.weeks[wi];
  const lessons = kind === "week" ? week.lessons : week.lessons.filter((l) => l.id === id);
  const lessonIds = new Set(lessons.map((l) => l.id));
  const inside = new Set([...lessonIds, ...(kind === "week" ? [week.id] : []), ...lessons.flatMap((l) => l.modules.map((m) => m.id))]);
  const { left, taken } = takeHeld(held, (c) => lessonIds.has(c.lesson));
  const title = kind === "week" ? week.title || "A week" : lessons[0].title || "A lesson";
  const entry: TrashEntry = {
    id: uid(), at: now, title,
    lessons: cardsOfLessons(lessons),
    // (What dealt it: the lesson or week itself, and any card in it that an answer elsewhere deals.)
    inbound: inboundTo(course, inside, inside),
    unit: kind === "week" ? { kind, index: wi, week: structuredClone(week) } : { kind, weekId: week.id, index: week.lessons.findIndex((l) => l.id === id), lesson: structuredClone(lessons[0]) },
    ...(taken.length ? { heldParts: taken } : {}),
    ...(by ? { by } : {}),
  };
  return { entry, held: left };
}

/** Put answers, scores and finished lessons back to dealing what's back, where they're still free to. */
function rewire(course: Course, inbound: TrashEntry["inbound"], back: Set<string>, notes?: string[]) {
  const units = unitsIn(course.weeks);
  for (const w of inbound) {
    if (!back.has(w.to)) continue;
    if (w.q === DONE) {
      const u = course.weeks.find((x) => x.id === w.from) ?? course.weeks.flatMap((x) => x.lessons).find((l) => l.id === w.from);
      if (u && units.has(w.from) && !(u.next ?? []).includes(w.to)) u.next = [...(u.next ?? []), w.to];
      continue;
    }
    for (const l of lessonsIn(course)) l.modules = l.modules.map((m) => {
      if (m.id !== w.from) return m;
      if (w.q === SCORE) return m.bands?.[w.option] && !m.bands[w.option].next ? { ...m, bands: m.bands.map((b, i) => (i === w.option ? { ...b, next: w.to } : b)) } : m;
      return { ...m, questions: m.questions?.map((q) => {
        if (q.id !== w.q) return q;
        // The answer by its words (its options may have been reordered since); reworded or gone, no wire, and it's said.
        const option = w.text ? q.options.findIndex((o) => o.trim() === w.text) : w.option;
        if (option < 0 || option >= q.options.length) { notes?.push(`“${w.text ?? "An answer"}” isn't an answer on “${m.title}” any more: connect it again on the map.`); return q; }
        if (targetsOf(q, option).includes(w.to)) return q;
        const next = [...(q.next ?? [])];
        while (next.length < q.options.length) next.push(null);
        next[option] = slotOf([...targetsOf(q, option), w.to]);
        return { ...q, next };
      }) };
    });
  }
}

/** A lesson or week back by Undo (not from the trash): what dealt it, and the cards in it, deal them again. */
export function rewireUnit(course: Course, e: TrashEntry) {
  if (!e.unit) return;
  const ls = e.unit.kind === "week" ? e.unit.week.lessons : [e.unit.lesson];
  rewire(course, e.inbound, new Set([...(e.unit.kind === "week" ? [e.unit.week.id] : []), ...ls.flatMap((l) => [l.id, ...l.modules.map((m) => m.id)])]));
}

/**
 * Put an entry back in its course, Undealt: a lesson or week where it was (or a lesson in the first week, if its own is
 * gone), and every card on Hold, in its place, waiting for Deal (students get them again when it's dealt). What was on
 * Hold for them comes back with them, in the same unit. Returns what's on Hold after, or an error to say; the caller
 * takes the entry out of the trash and saves.
 */
export function restoreEntry(course: Course, held: Held[] | undefined, e: TrashEntry, uid: () => string, now = Date.now()): { held: Held[]; notes: string[] } | { error: string } {
  const notes: string[] = [];
  const today = new Date(now).toISOString().slice(0, 10);
  const inClass = new Set(course.students.map((s) => s.id));
  /** A card back from the trash: a due date that has passed, and students no longer in the class, don't come back with it. */
  const freshen = (m: Module): Module => {
    let x = m;
    if (x.due && x.due < today) { notes.push(`“${x.title}” had a due date that has passed (${x.due}): it has none now.`); x = { ...x, due: undefined, dueTime: undefined }; }
    if (x.audience?.kind === "student") {
      const ids = (x.audience.studentIds ?? [x.audience.studentId]).filter(Boolean) as string[];
      const kept = ids.filter((id) => inClass.has(id));
      if (kept.length !== ids.length) { notes.push(`“${x.title}” was for students who have left the class: they're off its list.`); x = { ...x, audience: { ...x.audience, studentIds: kept, studentId: kept[0] ?? "" } }; }
    }
    return x;
  };
  const have = new Set(lessonsIn(course).flatMap((l) => [l.id, ...l.modules.map((m) => m.id)]).concat(course.weeks.map((w) => w.id)));
  const back = new Set<string>();
  // Where each card goes: its lesson, and the card it came after.
  let parts: { lessonId: string; cards: { m: Module; index: number }[] }[] = e.lessons;
  if (e.unit) {
    const shell = (l: Lesson): Lesson => ({ ...l, modules: [] });
    if (e.unit.kind === "week") {
      if (have.has(e.unit.week.id)) return { error: "That week is already back" };
      const lessons = e.unit.week.lessons.filter((l) => !have.has(l.id));
      if (!lessons.length) return { error: "Its lessons are already back" };
      course.weeks.splice(Math.min(e.unit.index, course.weeks.length), 0, { ...e.unit.week, lessons: lessons.map(shell) });
      back.add(e.unit.week.id);
      lessons.forEach((l) => back.add(l.id));
      parts = lessons.map((l) => ({ lessonId: l.id, cards: l.modules.map((m, index) => ({ m, index })) }));
    } else {
      if (have.has(e.unit.lesson.id)) return { error: "That lesson is already back" };
      const w = course.weeks.find((x) => x.id === (e.unit as { weekId: string }).weekId) ?? course.weeks[0];
      w.lessons.splice(Math.min(e.unit.index, w.lessons.length), 0, shell(e.unit.lesson));
      back.add(e.unit.lesson.id);
      parts = [{ lessonId: e.unit.lesson.id, cards: e.unit.lesson.modules.map((m, index) => ({ m, index })) }];
    }
  }
  // What was on Hold for them: its version of a card is the one that comes back (the teacher's latest), and new cards
  // that were on Hold in it come along.
  const heldNow = new Map<string, Held["cards"][string]>();
  for (const h of e.heldParts ?? []) for (const [id, c] of Object.entries(h.cards)) heldNow.set(id, c);
  const cards: Held["cards"] = {};
  const lessons = lessonsIn(course);
  for (const part of parts) {
    const own = lessons.find((l) => l.id === part.lessonId);
    const lesson = own ?? lessons[0];
    if (!lesson) continue;
    if (!own) notes.push(`Its lesson is gone, so ${part.cards.length === 1 ? "it's" : "they're"} in “${lesson.title}”.`);
    let prev: { id: string; index: number } | null = null;
    for (const { m, index } of [...part.cards].sort((a, b) => a.index - b.index)) {
      if (have.has(m.id)) continue;
      // Right after the card before it, if that one comes back too; else after whatever sits there now.
      const after = prev && prev.index === index - 1 ? prev.id : index > 0 ? lesson.modules[Math.min(index, lesson.modules.length) - 1]?.id ?? null : null;
      const latest = heldNow.get(m.id);
      if (latest?.now === null) continue; // it was on its way out anyway
      cards[m.id] = { lesson: lesson.id, after, now: freshen((latest?.now ?? m) as Module) };
      heldNow.delete(m.id);
      prev = { id: m.id, index };
    }
  }
  for (const [id, c] of heldNow) if (c.now && !have.has(id) && !cards[id] && lessonsIn(course).some((l) => l.id === c.lesson)) cards[id] = c;
  if (!Object.keys(cards).length && !back.size) return { error: "Those cards are already back" };
  // A lesson or week is dealt again at once by what dealt it; its cards, and cards, once they're dealt.
  rewire(course, e.inbound, back, notes);
  const inbound = e.inbound.filter((w) => cards[w.to]);
  const list = [...(held ?? [])];
  if (Object.keys(cards).length) list.push({ id: uid(), at: now, kept: true, back: { title: e.title, inbound }, cards });
  return { held: list, notes: [...new Set(notes)] };
}

/** Undealt cards just dealt: what dealt them before deals them again. */
export function dealtBack(course: Course, h: Held) {
  if (!h.back) return;
  const live = new Set(lessonsIn(course).flatMap((l) => l.modules.map((m) => m.id)));
  rewire(course, h.back.inbound, new Set(Object.keys(h.cards).filter((id) => live.has(id))));
}

/** Undealt cards discarded: back to the trash, as they were. */
export function discardedBack(course: Course, h: Held, uid: () => string, stillHeld = new Set<string>(), now = Date.now()) {
  if (!h.back) return;
  const live = new Set(lessonsIn(course).flatMap((l) => l.modules.map((m) => m.id)));
  const byLesson = new Map<string, { m: Module; index: number }[]>();
  for (const [id, c] of Object.entries(h.cards)) {
    if (!c.now || live.has(id) || stillHeld.has(id)) continue;
    const l = lessonsIn(course).find((x) => x.id === c.lesson);
    const at = c.after ? (l?.modules.findIndex((m) => m.id === c.after) ?? -1) + 1 : 0;
    (byLesson.get(c.lesson) ?? byLesson.set(c.lesson, []).get(c.lesson)!).push({ m: c.now, index: Math.max(0, at) });
  }
  if (!byLesson.size) return;
  putInTrash(course, {
    id: uid(), at: now, title: h.back.title, inbound: h.back.inbound,
    lessons: [...byLesson].map(([lessonId, cards]) => ({ lessonId, lessonTitle: lessonsIn(course).find((l) => l.id === lessonId)?.title ?? "", cards })),
  }, now);
}

/** The trash, for an AI to read: each entry with what it holds and how long it has left. */
export function trashLines(course: Course, now = Date.now()): string {
  const list = keepTrash(course.trash, now) ?? [];
  if (!list.length) return "The trash is empty.";
  return [...list].reverse().map((e) => {
    const n = e.lessons.reduce((k, l) => k + l.cards.filter((c) => c.m.type !== "group").length, 0);
    const what = e.unit ? `${e.unit.kind}, ${n} card${n === 1 ? "" : "s"}` : `${n} card${n === 1 ? "" : "s"} from ${e.lessons.map((l) => `“${l.lessonTitle}”`).join(", ")}`;
    return `- ${e.id}: “${e.title}” (${what}), deleted ${whenDeleted(e.at, now)}${e.by ? ` by ${e.by}` : ""}, ${daysLeft(e.at, now)}`;
  }).join("\n");
}
