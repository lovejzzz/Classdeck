// The trash: what's deleted waits here for 30 days, to be put back, before it's gone for good. Cards, lessons and
// weeks wait in their course's trash (course.trash, on the map's trash bin); whole courses in their teacher's
// (lib/coursebin.ts). Deleting by hand and deleting through an AI land in the same place.
import { DONE, SCORE, slotOf, targetsOf, unitsIn, wiresOf, deleteCardIn } from "./branching";
import type { Held } from "./held";
import type { Course, Lesson, Module, TrashEntry, Week } from "./types";

export const TRASH_DAYS = 30;
const DAY = 24 * 3600 * 1000;
export const TRASH_MS = TRASH_DAYS * DAY;
/** Entries deleted before the trash kept things for 30 days count from this release (2026-12-04), not from then. */
export const TRASH_FROM = Date.UTC(2026, 11, 4);
/** All of a course's trash together, at most (oldest go first past it). */
const TRASH_MAX = 6_000_000;

/** When an entry deleted at `at` is gone for good. */
export const goneAt = (at: number) => Math.max(at, TRASH_FROM) + TRASH_MS;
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
export function putInTrash(course: Course, entry: TrashEntry, now = Date.now()) {
  course.trash = keepTrash([...(course.trash ?? []).filter((x) => x.id !== entry.id), entry], now);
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
    inbound: wiresOf(all).filter((w) => gone.has(w.to) && !gone.has(w.from)).map((w) => ({ from: w.from, q: w.q, option: w.option, to: w.to })),
    ...(taken.length ? { heldParts: taken } : {}),
    ...(by ? { by } : {}),
  };
  return { entry, lessons, held: left };
}

/** What dealt a lesson or week (or the lessons in a week): answers and scores on cards, and lessons or weeks finished. */
function inboundTo(course: Course, ids: Set<string>, inside: Set<string>) {
  const cards = lessonsIn(course).flatMap((l) => l.modules);
  const fromCards = wiresOf(cards).filter((w) => ids.has(w.to) && !inside.has(w.from)).map((w) => ({ from: w.from, q: w.q, option: w.option, to: w.to }));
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
function rewire(course: Course, inbound: TrashEntry["inbound"], back: Set<string>) {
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
        if (q.id !== w.q || targetsOf(q, w.option).includes(w.to)) return q;
        const next = [...(q.next ?? [])];
        while (next.length < q.options.length) next.push(null);
        next[w.option] = slotOf([...targetsOf(q, w.option), w.to]);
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
 * Put an entry back in its course: cards where they were (or at the end of the first lesson if theirs is gone), a lesson
 * in its week (or the first), a week where it was. Cards deleted while on Hold come back on Hold. Returns what's on Hold
 * after, or an error to say; the caller takes the entry out of the trash and saves.
 */
export function restoreEntry(course: Course, held: Held[] | undefined, e: TrashEntry, uid: () => string, now = Date.now()): { held: Held[] } | { error: string } {
  const have = new Set(lessonsIn(course).flatMap((l) => [l.id, ...l.modules.map((m) => m.id)]).concat(course.weeks.map((w) => w.id)));
  const back = new Set<string>();
  let heldNow = [...(held ?? [])];
  // What was on Hold comes back as its own unit: the part of it that stayed keeps the old id.
  const parts = (e.heldParts ?? []).map((h) => ({ ...h, id: uid() }));
  if (e.unit) {
    const fresh = (l: Lesson): Lesson => ({ ...l, modules: l.modules.filter((m) => !have.has(m.id)) });
    if (e.unit.kind === "week") {
      if (have.has(e.unit.week.id)) return { error: "That week is already back" };
      const w: Week = { ...e.unit.week, lessons: e.unit.week.lessons.filter((l) => !have.has(l.id)).map(fresh) };
      if (!w.lessons.length) return { error: "Its lessons are already back" };
      course.weeks.splice(Math.min(e.unit.index, course.weeks.length), 0, w);
      back.add(w.id);
      w.lessons.forEach((l) => { back.add(l.id); l.modules.forEach((m) => back.add(m.id)); });
    } else {
      if (have.has(e.unit.lesson.id)) return { error: "That lesson is already back" };
      const w = course.weeks.find((x) => x.id === (e.unit as { weekId: string }).weekId) ?? course.weeks[0];
      const l = fresh(e.unit.lesson);
      w.lessons.splice(Math.min(e.unit.index, w.lessons.length), 0, l);
      back.add(l.id);
      l.modules.forEach((m) => back.add(m.id));
    }
    heldNow = [...heldNow, ...parts];
  } else if (e.held) {
    // Deleted while held (students never had them): back on Hold, after the card each came after.
    const cards: Held["cards"] = {};
    for (const part of e.lessons) {
      const lesson = lessonsIn(course).find((l) => l.id === part.lessonId) ?? lessonsIn(course)[0];
      if (!lesson) continue;
      let prev: { id: string; index: number } | null = null;
      for (const { m, index } of [...part.cards].sort((a, b) => a.index - b.index)) {
        if (have.has(m.id)) continue;
        // Right after the card before it, if that one comes back too; else after whatever sits there now.
        const after = prev && prev.index === index - 1 ? prev.id : index > 0 ? lesson.modules[Math.min(index, lesson.modules.length) - 1]?.id ?? null : null;
        cards[m.id] = { lesson: lesson.id, after, now: m };
        prev = { id: m.id, index };
      }
    }
    if (!Object.keys(cards).length) return { error: "Those cards are already back" };
    heldNow = [...heldNow, { id: uid(), at: now, kept: true, cards }, ...parts];
    return { held: heldNow };
  } else {
    const lessons = lessonsIn(course);
    let any = false;
    for (const part of e.lessons) {
      const target = lessons.find((l) => l.id === part.lessonId) ?? lessons[0];
      if (!target) continue;
      for (const { m, index } of [...part.cards].sort((a, b) => a.index - b.index)) {
        if (have.has(m.id)) continue;
        target.modules.splice(Math.min(index, target.modules.length), 0, m as Module);
        have.add(m.id); back.add(m.id); any = true;
      }
    }
    if (!any) return { error: "Those cards are already back" };
    heldNow = [...heldNow, ...parts];
  }
  rewire(course, e.inbound, back);
  return { held: heldNow };
}

/** The trash, for an AI to read: each entry with what it holds and how long it has left. */
export function trashLines(course: Course, now = Date.now()): string {
  const list = keepTrash(course.trash, now) ?? [];
  if (!list.length) return "The trash is empty.";
  return [...list].reverse().map((e) => {
    const n = e.lessons.reduce((k, l) => k + l.cards.filter((c) => c.m.type !== "group").length, 0);
    const what = e.unit ? `${e.unit.kind}, ${n} card${n === 1 ? "" : "s"}` : `${n} card${n === 1 ? "" : "s"} from ${e.lessons.map((l) => `“${l.lessonTitle}”`).join(", ")}`;
    return `- ${e.id}: “${e.title}” (${what}), deleted ${new Date(e.at).toISOString().slice(0, 10)}${e.by ? ` by ${e.by}` : ""}, ${daysLeft(e.at, now)}`;
  }).join("\n");
}
