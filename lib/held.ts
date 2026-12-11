import type { Course, Lesson, Module, Week } from "./types";

/**
 * Cards held back. What a teacher does in a card's window waits for Deal: it's kept here, apart from the course, so
 * students (and everything that works out what they have) never meet it. The map shows the course with what's held
 * laid over it. Cards changed together are held, dealt and folded together: a new card and the answer that deals it.
 */
export interface Held {
  id: string;
  at: number;
  /** The teacher chose Hold (or left the window, which is the same). Unset while its window is still open. */
  kept?: boolean;
  /** The teacher who started it (their email): on the map, their co-teachers aren't asked to update it. */
  by?: string;
  /** Olive v0.1: her changes, from this round of hers (lib/changes): they wait for the teacher's Accept. */
  olive?: string;
  /**
   * Undealt: put back from the trash, waiting to be dealt again. What dealt these cards before (answers, score ranges)
   * deals them again once they're dealt; discarded, they go back to the trash.
   */
  back?: { title: string; inbound: { from: string; q: string; option: number; to: string; text?: string }[] };
  /** Each card: where it goes (its lesson, and the card before it) and how it will be; null: it will be deleted. */
  cards: Record<string, { lesson: string; after: string | null; now: Module | null; /** When it came onto Hold as it is. */ at?: number;
    /** A change to a card students had (not a new one): the lesson it was in then. Moved since, it goes where it is
     *  now; deleted since, Deal asks before bringing it back. */
    from?: string }>;
}

export const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v;
export const same = (a: unknown, b: unknown) => a === b || JSON.stringify(canon(a)) === JSON.stringify(canon(b));

export const unitOf = (held: Held[], card: string) => held.find((h) => h.cards[card]);
const locate = (lessons: Lesson[]) => new Map(lessons.flatMap((l) => l.modules.map((m, i) => [m.id, { l: l.id, m, before: l.modules[i - 1]?.id ?? null }] as const)));
/** The cards a card points at: what its answers and scores deal, and the cards in it. */
const points = (m: Module) => [...(m.questions ?? []).flatMap((q) => (q.next ?? []).flatMap((x) => (x ? String(x).split(/[^\w-]+/) : []))), ...(m.bands ?? []).flatMap((b) => (b.next ? String(b.next).split(/[^\w-]+/) : [])), ...(m.members ?? [])];
const putAfter = (list: Module[], m: Module, after: string | null) => { const i = after ? list.findIndex((x) => x.id === after) : -1; list.splice(after && i < 0 ? list.length : i + 1, 0, m); };

/** Lessons with what's held laid over them. (Lessons nothing is held in come back as they are.) */
// (`some`: these are only some of the course's lessons, so a card whose lesson isn't among them is elsewhere, not lost.)
export function overlay(lessons: Lesson[], held: Held[], some = false): Lesson[] {
  const raw = Object.assign({}, ...held.map((h) => h.cards)) as Held["cards"];
  if (!Object.keys(raw).length) return lessons;
  const at = locate(lessons), touched = new Set<string>();
  // A change to a card that has since been moved to another lesson (and not moved on Hold): it's where the card is now.
  const cards = Object.fromEntries(Object.entries(raw).map(([id, c]) => {
    const live = at.get(id);
    return [id, c.from && live && live.l !== c.from && c.lesson === c.from ? { ...c, lesson: live.l, after: live.before } : c];
  })) as Held["cards"];
  const out = new Map(lessons.map((l) => {
    const modules = l.modules.flatMap((m) => {
      const c = cards[m.id];
      if (!c) return [m];
      touched.add(l.id);
      return c.now && c.lesson === l.id ? [c.now] : [];
    });
    return [l.id, modules];
  }));
  let left = Object.entries(cards).filter(([id, c]) => c.now && at.get(id)?.l !== c.lesson);
  const placed = new Set([...out.values()].flat().map((m) => m.id));
  // Each after the card it follows, which may be one of these too.
  for (let go = true; go && left.length;) {
    go = false;
    const rest: typeof left = [];
    for (const x of left) {
      const list = out.get(x[1].lesson);
      if (!list || (x[1].after && !(placed.has(x[1].after) && list.some((m) => m.id === x[1].after)))) { rest.push(x); continue; }
      putAfter(list, x[1].now!, x[1].after);
      placed.add(x[0]);
      touched.add(x[1].lesson);
      go = true;
    }
    left = rest;
  }
  // Its place (or its lesson) is gone: at the end, rather than out of sight.
  for (const [, c] of left) { const id = out.has(c.lesson) ? c.lesson : some ? undefined : lessons[lessons.length - 1]?.id; if (id) { out.get(id)!.push(c.now!); touched.add(id); } }
  return lessons.map((l) => (touched.has(l.id) ? { ...l, modules: out.get(l.id)! } : l));
}

/** A lesson (as the map shows it) without what one unit holds: those cards as students have them. */
export function without(lesson: Lesson, unit: Held, live: Lesson[]): Lesson {
  const at = locate(live);
  const modules = lesson.modules.flatMap((m) => {
    if (!unit.cards[m.id]) return [m];
    const was = at.get(m.id);
    return was?.l === lesson.id ? [was.m] : [];
  });
  for (const m of live.find((l) => l.id === lesson.id)?.modules ?? []) if (unit.cards[m.id] && !modules.some((x) => x.id === m.id)) putAfter(modules, m, at.get(m.id)!.before);
  return { ...lesson, modules };
}

/**
 * The map changed some lessons: which of it is live, and which is held. `into`: a card's window is open, so every
 * change joins that unit. `keep`: cards that were held when this version was made (undo), so it can't deal them.
 */
export function split(next: Lesson[], live: Lesson[], held: Held[], into: string | null, keep: Record<string, string> = {}): { lessons: Lesson[]; held: Held[]; merged: Record<string, string> } {
  const at = locate(live), to = locate(next), ids = new Set(next.map((l) => l.id));
  let units: Held[] = held.map((h) => ({ ...h, cards: { ...h.cards } }));
  const merged: Record<string, string> = {};
  const unit = (id: string) => { let u = units.find((x) => x.id === id); if (!u) units.push(u = { id, at: Date.now(), cards: {} }); return u; };
  const merge = (from: string, dest: string) => {
    if (from === dest) return;
    const a = unit(from), b = unit(dest);
    b.cards = { ...a.cards, ...b.cards };
    b.kept = a.kept || b.kept;
    units = units.filter((x) => x !== a);
    for (const k of Object.keys(merged)) if (merged[k] === from) merged[k] = dest;
    merged[from] = dest;
  };
  for (const [id, { l, m, before }] of to) {
    const was = at.get(id), h = unitOf(units, id);
    const differs = !was || was.l !== l || !same(was.m, m);
    if (h) {
      const changed = !same(h.cards[id].now, m) || h.cards[id].lesson !== l;
      if (!differs) delete h.cards[id];
      else {
        const from = h.cards[id].from ?? was?.l;
        h.cards[id] = { lesson: l, after: before, now: m, ...(from ? { from } : {}) };
        if (into && changed && h.id !== into) merge(h.id, into);
      }
    } else if (differs && (into ?? keep[id])) {
      const u = unit(into ?? keep[id]);
      if (!into) u.kept = true;
      u.cards[id] = { lesson: l, after: before, now: m, ...(was ? { from: was.l } : {}) };
    }
  }
  // Gone from the lessons they were in.
  for (const [id, was] of at) {
    if (!ids.has(was.l) || to.has(id)) continue;
    const h = unitOf(units, id);
    if (h && h.cards[id].now && !ids.has(h.cards[id].lesson)) continue;
    if (h && h.cards[id].now === null) continue;
    if (into) { if (h && h.id !== into) merge(h.id, into); unit(into).cards[id] = { lesson: was.l, after: was.before, now: null }; }
    else if (h) delete h.cards[id];
  }
  for (const u of units) for (const [id, c] of Object.entries(u.cards)) if (c.now && !at.has(id) && ids.has(c.lesson) && !to.has(id)) delete u.cards[id];
  // A card that points at one students don't have yet waits with it: its answer can't deal what isn't there (and a
  // card nothing deals yet would go to everyone).
  const pointed = new Set([...to.values()].flatMap(({ m }) => points(m)));
  for (let go = true; go;) {
    go = false;
    for (const u of units) for (const [nid, c] of Object.entries(u.cards)) {
      if (!c.now || at.has(nid) || !pointed.has(nid)) continue;
      for (const [id, { l, m, before }] of to) {
        if (!points(m).includes(nid)) continue;
        const h = unitOf(units, id);
        if (h === u) continue;
        if (h) { if (h.id === into) merge(u.id, h.id); else merge(h.id, u.id); } else u.cards[id] = { lesson: l, after: before, now: m };
        go = true;
        break;
      }
      if (go) break;
    }
  }
  units = units.filter((u) => Object.keys(u.cards).length);
  const lessons = next.map((l) => {
    const modules = l.modules.flatMap((m) => {
      if (!unitOf(units, m.id)) return [m];
      const was = at.get(m.id);
      return was?.l === l.id ? [was.m] : [];
    });
    for (const m of live.find((x) => x.id === l.id)?.modules ?? []) if (unitOf(units, m.id) && !modules.some((x) => x.id === m.id)) putAfter(modules, m, at.get(m.id)!.before);
    return { ...l, modules };
  });
  return { lessons, held: units, merged };
}

/**
 * New lessons' cards (a week brought in, a copy) as held units, the cards that need each other together: what an answer
 * or a score deals, a group and its cards, a sign-up poll and the cards that use its groups, and versions of one card.
 */
export function holdCards(lessons: Lesson[], newId: () => string, by?: string): Held[] {
  const root = new Map<string, string>(), all = lessons.flatMap((l) => l.modules.map((m) => m.id));
  for (const id of all) root.set(id, id);
  const find = (id: string): string => { let r = id; while (root.get(r) !== r) r = root.get(r)!; root.set(id, r); return r; };
  const join = (a: string, b: string) => { if (root.has(a) && root.has(b)) root.set(find(b), find(a)); };
  const slots = new Map<string, string>();
  for (const l of lessons) for (const m of l.modules) {
    for (const to of points(m)) join(m.id, to);
    const groups = [m.grouping, ...(m.audience.kind === "student" ? (m.audience.groups ?? []) : [])];
    for (const g of groups) if (g?.startsWith("gs-")) join(m.id, g.split("~")[0].slice(3));
    const slot = m.audience.kind === "branch" ? m.audience.slot : m.choice?.slot;
    if (slot) { if (slots.has(slot)) join(slots.get(slot)!, m.id); else slots.set(slot, m.id); }
  }
  const units = new Map<string, Held>();
  for (const l of lessons) l.modules.forEach((m, i) => {
    const r = find(m.id);
    if (!units.has(r)) units.set(r, { id: newId(), at: Date.now(), kept: true, ...(by ? { by } : {}), cards: {} });
    units.get(r)!.cards[m.id] = { lesson: l.id, after: l.modules[i - 1]?.id ?? null, now: m };
  });
  return [...units.values()];
}

/** The course as its map shows it, for a file or a template made from it: what's on Hold is the teacher's work too. */
export function withHeld(course: Course, held: Held[] = []): Course {
  if (!held.length) return course;
  const shown = new Map(overlay(course.weeks.flatMap((w) => w.lessons), held).map((l) => [l.id, l]));
  return { ...course, weeks: course.weeks.map((w) => ({ ...w, lessons: w.lessons.map((l) => shown.get(l.id)!) })) };
}

/**
 * The course for a file, a template or a copy of it: what students have, and the teacher's own new cards still on Hold.
 * Not Olive's changes the teacher hasn't accepted, nor changes and deletions of cards students have that are still
 * waiting: those are decisions not made yet.
 */
export function forCopy(course: Course, held: Held[] = []): Course {
  return withHeld(course, ownNew(course, held));
}
/** The teacher's own new cards on Hold (for forCopy). */
function ownNew(course: Course, held: Held[]): Held[] {
  const live = new Set(course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => m.id))));
  return held.filter((h) => !h.olive).map((h) => ({ ...h, cards: Object.fromEntries(Object.entries(h.cards).filter(([id, c]) => c.now && !live.has(id) && !c.from)) })).filter((h) => Object.keys(h.cards).length);
}
/** Which cards in forCopy's course are on Hold: a file or a template says so, and a course made from it holds them again. */
export const heldInCopy = (course: Course, held: Held[] = []): string[] => ownNew(course, held).flatMap((h) => Object.keys(h.cards));
/**
 * A course just made from a file or a template: the cards that were on Hold come out of its lessons and go on Hold,
 * in their places.
 */
export function holdAgain(weeks: Week[], ids: string[]): Held[] {
  if (!ids.length) return [];
  const want = new Set(ids), cards: Held["cards"] = {};
  for (const w of weeks) for (const l of w.lessons) {
    l.modules.forEach((m, i) => { if (want.has(m.id)) cards[m.id] = { lesson: l.id, after: l.modules[i - 1]?.id ?? null, now: m }; });
    l.modules = l.modules.filter((m) => !want.has(m.id));
  }
  return Object.keys(cards).length ? [{ id: `h-${Math.random().toString(36).slice(2, 9)}`, at: Date.now(), kept: true, cards }] : [];
}
