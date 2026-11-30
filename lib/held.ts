import type { Lesson, Module } from "./types";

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
  /** Each card: where it goes (its lesson, and the card before it) and how it will be; null: it will be deleted. */
  cards: Record<string, { lesson: string; after: string | null; now: Module | null }>;
}

const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v;
export const same = (a: unknown, b: unknown) => a === b || JSON.stringify(canon(a)) === JSON.stringify(canon(b));

export const unitOf = (held: Held[], card: string) => held.find((h) => h.cards[card]);
const locate = (lessons: Lesson[]) => new Map(lessons.flatMap((l) => l.modules.map((m, i) => [m.id, { l: l.id, m, before: l.modules[i - 1]?.id ?? null }] as const)));
/** The cards a card points at: what its answers and scores deal, and the cards in it. */
const points = (m: Module) => [...(m.questions ?? []).flatMap((q) => (q.next ?? []).flatMap((x) => (x ? String(x).split(/[^\w-]+/) : []))), ...(m.bands ?? []).flatMap((b) => (b.next ? String(b.next).split(/[^\w-]+/) : [])), ...(m.members ?? [])];
const putAfter = (list: Module[], m: Module, after: string | null) => { const i = after ? list.findIndex((x) => x.id === after) : -1; list.splice(after && i < 0 ? list.length : i + 1, 0, m); };

/** Lessons with what's held laid over them. (Lessons nothing is held in come back as they are.) */
export function overlay(lessons: Lesson[], held: Held[]): Lesson[] {
  const cards = Object.assign({}, ...held.map((h) => h.cards)) as Held["cards"];
  if (!Object.keys(cards).length) return lessons;
  const at = locate(lessons), touched = new Set<string>();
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
  // Each after the card it follows, which may be one of these too.
  for (let go = true; go && left.length;) {
    go = false;
    for (const x of left) {
      const list = out.get(x[1].lesson);
      if (!list || (x[1].after && !list.some((m) => m.id === x[1].after))) continue;
      putAfter(list, x[1].now!, x[1].after);
      touched.add(x[1].lesson);
      left = left.filter((y) => y !== x);
      go = true;
      break;
    }
  }
  // Its place (or its lesson) is gone: at the end, rather than out of sight.
  for (const [, c] of left) { const id = out.has(c.lesson) ? c.lesson : lessons[lessons.length - 1]?.id; if (id) { out.get(id)!.push(c.now!); touched.add(id); } }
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
        h.cards[id] = { lesson: l, after: before, now: m };
        if (into && changed && h.id !== into) merge(h.id, into);
      }
    } else if (differs && (into ?? keep[id])) {
      const u = unit(into ?? keep[id]);
      if (!into) u.kept = true;
      u.cards[id] = { lesson: l, after: before, now: m };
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
  for (let go = true; go;) {
    go = false;
    for (const u of units) for (const [nid, c] of Object.entries(u.cards)) {
      if (!c.now || at.has(nid)) continue;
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
