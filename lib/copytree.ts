// Duplicating a card with the cards it leads to (its follow-ups, and theirs): "With its 3 cards".
//
// The copies wait in the map's holding area until the teacher drags them into lessons, one by one; each goes on Hold
// where it's put. Wires between copies are on the dealing card (lib/branching.ts), so a placed copy only says it deals
// copies that are placed too: a wire to a card that isn't in the course would be dropped when it's saved. Placing (or
// calling back) a copy rewires the placed copies around it (`rewired`).
import { cloneLesson } from "./clone";
import { branchBelow, idsIn, slotOf, wiresOf } from "./branching";
import type { Lesson, Module } from "./types";

/** One thing in the holding area: a card (with its bundle's cards, for a bundle), how deep in the tree, and what deals it.
 *  `gone`: deleted there, or put in a bundle there (its place says so, with a button to undo it). A bundle made there
 *  remembers what was in its place before (`was`) and the wires it took over (`took`), to be undone. */
export interface CopyItem {
  id: string; depth: number; parent: string | null; members: string[];
  gone?: { why: "removed" } | { why: "bundled"; into: string };
  /** A duplicate made in the holding area: it sits in a row of its own under the tree, dealt by nothing there. */
  loose?: boolean;
  /** Which group in the holding area (a card duplicated while it's open adds a group of its own, under the others). */
  group?: number;
  was?: CopyItem; took?: { from: string; q: string; option: number; to: string }[];
}

/** What the holding area holds: the copies (with wires to each other), in the order they sit there. */
export interface CopyTree { root: string; from: string; cards: Module[]; items: CopyItem[]; groups?: { root: string; from: string }[] }

/** The groups in the holding area, in order: each a copied card (its copy `root`, and the card it's copied `from`). */
export const groupsOf = (t: Pick<CopyTree, "root" | "from" | "groups">) => t.groups ?? [{ root: t.root, from: t.from }];

/** Just a card (a bundle with its cards) copied for the holding area, without what it leads to. */
export function copyOne(lessons: Lesson[], id: string): CopyTree | null {
  const all = lessons.flatMap((l) => l.modules), byId = new Map(all.map((m) => [m.id, m]));
  if (!byId.has(id)) return null;
  const members = membersOf(id, byId), want = new Set([id, ...members]);
  const { copies, ids } = cloneCards(all.filter((m) => want.has(m.id)).sort((a, b) => (a.id === id ? -1 : b.id === id ? 1 : 0)));
  const root = ids.get(id)!;
  return { root, from: id, cards: copies, items: [{ id: root, depth: 0, parent: null, members: members.map((m) => ids.get(m)!) }] };
}

/** Another copied card (and its tree) added to the holding area, as a group of its own under the others. */
export function addGroup<T extends CopyTree>(t: T, more: CopyTree): T {
  const groups = groupsOf(t), n = groups.length;
  return { ...t, cards: [...t.cards, ...more.cards], items: [...t.items, ...more.items.map((x) => ({ ...x, group: n }))], groups: [...groups, { root: more.root, from: more.from }] };
}

/** A bundle's cards (and its bundles' cards), not the bundle itself. */
function membersOf(id: string, byId: Map<string, Module>): string[] {
  const out: string[] = [];
  const walk = (x: string) => { for (const c of byId.get(x)?.members ?? []) if (!out.includes(c)) { out.push(c); walk(c); } };
  walk(id);
  return out;
}

/**
 * The tree under a card: the cards its answers and scores deal, theirs, and so on (cards only: a wire to a whole lesson
 * or week stays a wire to it). A card in a bundle comes with its bundle. Ordered by depth, then as in the course.
 */
export function treeOf(lessons: Lesson[], id: string): CopyItem[] {
  const all = lessons.flatMap((l) => l.modules), byId = new Map(all.map((m) => [m.id, m]));
  const order = new Map(all.map((m, i) => [m.id, i]));
  const groupOf = new Map<string, string>();
  for (const g of all) if (g.type === "group") for (const c of g.members ?? []) groupOf.set(c, g.id);
  const top = (x: string) => { let t = x; while (groupOf.has(t)) t = groupOf.get(t)!; return t; };
  const wires = wiresOf(all);
  const root = top(id);
  if (!byId.has(root)) return [];
  const items: CopyItem[] = [{ id: root, depth: 0, parent: null, members: membersOf(root, byId) }];
  const seen = new Set([root, ...items[0].members]);
  for (let i = 0; i < items.length; i++) {
    const it = items[i], from = new Set([it.id, ...it.members]);
    const found = [...new Set(wires.filter((w) => from.has(w.from) && byId.has(w.to)).map((w) => top(w.to)))].filter((x) => !seen.has(x)).sort((a, b) => order.get(a)! - order.get(b)!);
    for (const x of found) { const ms = membersOf(x, byId); items.push({ id: x, depth: it.depth + 1, parent: it.id, members: ms }); seen.add(x); ms.forEach((m) => seen.add(m)); }
  }
  return items;
}

/** Copies of a card and its tree, with fresh ids; wires between them point at the copies. The card itself says "(copy)". */
export function copyTree(lessons: Lesson[], id: string): CopyTree | null {
  const items = treeOf(lessons, id);
  if (!items.length) return null;
  const want = new Set(items.flatMap((x) => [x.id, ...x.members]));
  const cards = lessons.flatMap((l) => l.modules).filter((m) => want.has(m.id));
  const ids = new Map<string, string>();
  const made = cloneLesson({ id: "copy-tree", title: "", modules: cards } as unknown as Lesson, undefined, ids);
  const copies = made.modules.map((m) => (m.id === ids.get(items[0].id) ? { ...m, title: m.title ? `${m.title} (copy)` : m.title } : m));
  const to = (x: string) => ids.get(x)!;
  return {
    root: to(items[0].id), from: items[0].id, cards: copies,
    items: items.map((x) => ({ id: to(x.id), depth: x.depth, parent: x.parent ? to(x.parent) : null, members: x.members.map(to) })),
  };
}

/** A line between copies: from item `a` to item `b` (a bundle's cards deal from the bundle), by answer `option` of
 *  question `q` on card `from` (a card in `a`). */
export interface CopyLink { a: string; b: string; from: string; q: string; option: number }

/** The lines in the holding area: each answer (or score range) on a copy that deals another copy. */
export function copyLinks(t: Pick<CopyTree, "items" | "cards">): CopyLink[] {
  const live = t.items.filter((x) => !x.gone);
  const itemOf = new Map([...t.items.filter((x) => x.gone?.why === "removed").map((x) => [x.id, x.id] as [string, string]), ...live.flatMap((x) => [[x.id, x.id] as [string, string], ...x.members.map((m) => [m, x.id] as [string, string])])]);
  const out: CopyLink[] = [];
  for (const w of wiresOf(t.cards)) { const a = itemOf.get(w.from), b = itemOf.get(w.to); if (a && b && a !== b) out.push({ a, b, from: w.from, q: w.q, option: w.option }); }
  return out;
}

/**
 * The lessons with a copy (and its bundle's cards) put into lesson `to`, before card `before` (null: at its end), and
 * every placed copy rewired: under its dealer if that's in the same lesson, before what it deals if some of that is.
 */
export function placeIn(lessons: Lesson[], t: Pick<CopyTree, "items" | "cards">, id: string, to: string, before: string | null): Lesson[] {
  const item = t.items.find((x) => x.id === id);
  if (!item) return lessons;
  const ids = [item.id, ...item.members];
  const placed = new Set(lessons.flatMap((l) => l.modules.map((m) => m.id)).filter((x) => !ids.includes(x)));
  ids.forEach((x) => placed.add(x));
  const block = t.cards.filter((c) => ids.includes(c.id));
  const next = lessons.map((l) => {
    const mods = l.modules.filter((m) => !ids.includes(m.id));
    if (l.id !== to) return mods.length === l.modules.length ? l : { ...l, modules: mods };
    let at = before ? mods.findIndex((m) => m.id === before) : mods.length;
    if (at < 0) at = mods.length;
    const dealer = t.items.find((x) => x.id === item.parent);
    if (dealer && mods.some((m) => m.id === dealer.id)) {
      const below = new Set([dealer.id, ...dealer.members, ...branchBelow(mods, dealer.id)]);
      at = Math.max(...mods.map((m, k) => (below.has(m.id) ? k : -1))) + 1;
    }
    const kids = new Set(t.items.filter((x) => x.parent === item.id).flatMap((x) => [x.id, ...x.members]));
    const first = mods.findIndex((m) => kids.has(m.id));
    if (first >= 0 && first < at) at = first;
    mods.splice(at, 0, ...block);
    return { ...l, modules: mods };
  });
  return rewireAll(next, t, placed);
}

/** Every placed copy rewired for what's placed now (a lesson that doesn't change stays the same object). */
export function rewireAll(lessons: Lesson[], t: Pick<CopyTree, "cards">, placed: Set<string>): Lesson[] {
  const raw = new Map(t.cards.map((c) => [c.id, c])), isCopy = (x: string) => raw.has(x);
  return lessons.map((l) => {
    const mods = l.modules.map((m) => (isCopy(m.id) ? rewired(m, raw.get(m.id), isCopy, (x) => placed.has(x)) : m));
    return mods.some((m, k) => m !== l.modules[k]) ? { ...l, modules: mods } : l;
  });
}

/**
 * A placed copy as it should be saved: what it deals among the copies is what's placed now (from `raw`, its copy as made),
 * and anything else stays as it is now (the teacher may have edited it since it was put down).
 */
export function rewired(now: Module, raw: Module | undefined, isCopy: (id: string) => boolean, placed: (id: string) => boolean): Module {
  if (!raw) return now;
  const keep = (ids: string[]) => ids.filter((x) => !isCopy(x) || placed(x));
  const fromRaw = (ids: string[]) => ids.filter((x) => isCopy(x) && placed(x));
  const questions = now.questions?.map((q) => {
    const r = raw.questions?.find((x) => x.id === q.id);
    if (!q.next && !r?.next) return q;
    const n = Math.max(q.next?.length ?? 0, r?.next?.length ?? 0);
    const next = Array.from({ length: n }, (_, i) => slotOf([...keep(idsIn(q.next?.[i])), ...fromRaw(idsIn(r?.next?.[i]))]));
    return { ...q, next };
  });
  const bands = now.bands?.map((b, i) => {
    const r = raw.bands?.[i];
    const cur = b.next && (!isCopy(b.next) || placed(b.next)) ? b.next : null;
    return { ...b, next: cur ?? (r?.next && isCopy(r.next) && placed(r.next) ? r.next : null) };
  });
  const out = { ...now, ...(questions ? { questions } : {}), ...(bands ? { bands } : {}) };
  return JSON.stringify(out) === JSON.stringify(now) ? now : out;
}

// ----- Changing the copies while they're in the holding area -----

/** The things still to place: not deleted there, not in a bundle there. */
export const liveItems = (t: Pick<CopyTree, "items">) => t.items.filter((x) => !x.gone);

/** One thing in the holding area moved before another in the same row (null: to the row's end). */
export function reorderItem<T extends Pick<CopyTree, "items">>(t: T, id: string, before: string | null): T {
  const it = t.items.find((x) => x.id === id);
  if (!it || before === id) return t;
  const rest = t.items.filter((x) => x.id !== id);
  const row = rest.filter((x) => x.depth === it.depth && (x.group ?? 0) === (it.group ?? 0));
  const anchor = before ?? null;
  let at: number;
  if (anchor && rest.some((x) => x.id === anchor)) at = rest.findIndex((x) => x.id === anchor);
  else { const last = row[row.length - 1]; at = last ? rest.indexOf(last) + 1 : rest.length; }
  return { ...t, items: [...rest.slice(0, at), it, ...rest.slice(at)] };
}

/** Deleted from the holding area (its place stays, saying so, until it's brought back). */
export const removeItem = <T extends Pick<CopyTree, "items">>(t: T, id: string): T => ({ ...t, items: t.items.map((x) => (x.id === id ? { ...x, gone: { why: "removed" as const } } : x)) });

/** Why `add` can't go into a bundle with `into` in the holding area, or null. */
export function whyNotBundle(t: Pick<CopyTree, "items" | "cards">, into: string, add: string): string | null {
  const a = t.items.find((x) => x.id === add), b = t.items.find((x) => x.id === into);
  if (!a || !b || a.gone || b.gone || a === b) return "That can’t go in there.";
  if (t.cards.find((c) => c.id === add)?.type === "group") return "A bundle can’t go into another bundle here. Put them in a lesson first.";
  return null;
}

/**
 * `add` put into a bundle with `into`: into `into` itself if it's a bundle, or a new bundle (`group`, made by the
 * caller) that takes `into`'s place with both cards in it. Whatever dealt either card deals the bundle now (a card in a
 * bundle isn't dealt by itself); undo puts that back (`unbundleItem`).
 */
export function bundleItems<T extends Pick<CopyTree, "items" | "cards">>(t: T, into: string, add: string, group: Module): T {
  const a = t.items.find((x) => x.id === add)!, b = t.items.find((x) => x.id === into)!;
  const intoCard = t.cards.find((c) => c.id === into)!;
  const fresh = intoCard.type !== "group";
  const g = fresh ? { ...group, members: [into, add] } : { ...intoCard, members: [...(intoCard.members ?? []), add] };
  const gid = g.id, aim = new Set(fresh ? [into, add] : [add]);
  const took: NonNullable<CopyItem["took"]> = [];
  const cards = t.cards.map((c) => {
    if (c.id === gid) return g;
    const questions = c.questions?.map((q) => (q.next ? { ...q, next: q.next.map((slot, option) => {
      const ids = idsIn(slot);
      if (!ids.some((x) => aim.has(x))) return slot;
      ids.filter((x) => aim.has(x)).forEach((x) => took.push({ from: c.id, q: q.id, option, to: x }));
      return slotOf(ids.map((x) => (aim.has(x) ? gid : x)));
    }) } : q));
    const bands = c.bands?.map((bd, option) => (bd.next && aim.has(bd.next) ? (took.push({ from: c.id, q: "#score", option, to: bd.next }), { ...bd, next: gid }) : bd));
    return questions || bands ? { ...c, ...(questions ? { questions } : {}), ...(bands ? { bands } : {}) } : c;
  });
  // A new bundle goes just before the card whose place it takes.
  if (fresh) cards.splice(cards.findIndex((c) => c.id === into), 0, g);
  const items = t.items.map((x) => {
    if (x.id === add) return { ...x, gone: { why: "bundled" as const, into: gid } };
    if (x.id !== into) return x;
    return fresh
      ? { id: gid, depth: b.depth, parent: b.parent, members: [into, ...b.members, add, ...a.members], was: b, took }
      : { ...x, members: [...x.members, add, ...a.members], took: [...(x.took ?? []), ...took] };
  });
  return { ...t, cards, items };
}

/** Undo `bundleItems` for `add`: it comes out of its bundle (and a bundle made for it goes, its first card back). */
export function unbundleItem<T extends Pick<CopyTree, "items" | "cards">>(t: T, add: string): T {
  const a = t.items.find((x) => x.id === add);
  if (!a || a.gone?.why !== "bundled") return t;
  const gid = a.gone.into, g = t.items.find((x) => x.id === gid);
  const out = new Set([add, ...a.members]);
  // The wires that dealt it go back to it.
  const back = (g?.took ?? []).filter((w) => w.to === add);
  const members = (g?.members ?? []).filter((x) => !out.has(x));
  const undoAll = !!g?.was && members.length === 1 + g.was.members.length;
  const restore = undoAll ? (g?.took ?? []) : back;
  let cards = t.cards.map((c) => {
    const mine = restore.filter((w) => w.from === c.id);
    let next = c;
    if (c.id === gid) next = { ...c, members: (c.members ?? []).filter((x) => x !== add) };
    if (!mine.length) return next;
    const questions = next.questions?.map((q) => (q.next ? { ...q, next: q.next.map((slot, option) => {
      const ws = mine.filter((w) => w.q === q.id && w.option === option);
      if (!ws.length) return slot;
      const ids = idsIn(slot).filter((x) => !(undoAll && x === gid));
      return slotOf([...ids, ...ws.map((w) => w.to)]);
    }) } : q));
    const bands = next.bands?.map((bd, option) => { const w = mine.find((x) => x.q === "#score" && x.option === option); return w ? { ...bd, next: w.to } : bd; });
    return { ...next, ...(questions ? { questions } : {}), ...(bands ? { bands } : {}) };
  });
  if (undoAll) cards = cards.filter((c) => c.id !== gid);
  const items = t.items.flatMap((x) => {
    if (x.id === add) return [{ ...x, gone: undefined }];
    if (x.id !== gid) return [x];
    return undoAll ? [g!.was!] : [{ ...x, members, took: (x.took ?? []).filter((w) => w.to !== add) }];
  });
  return { ...t, cards, items };
}

/** Bring back something deleted or bundled in the holding area. */
export const restoreItem = <T extends Pick<CopyTree, "items" | "cards">>(t: T, id: string): T => {
  const it = t.items.find((x) => x.id === id);
  if (!it?.gone) return t;
  return it.gone.why === "bundled" ? unbundleItem(t, id) : { ...t, items: t.items.map((x) => (x.id === id ? { ...x, gone: undefined } : x)) };
};

/**
 * Copies of some cards (a card with its bundle's cards) with fresh ids: wires among them point at the copies, the rest
 * stay as they are. The first says "(copy)". Returns the copies and the id each was copied from.
 */
export function cloneCards(cards: Module[]): { copies: Module[]; ids: Map<string, string> } {
  const ids = new Map<string, string>();
  const made = cloneLesson({ id: "copy-block", title: "", modules: cards } as unknown as Lesson, undefined, ids);
  const first = cards[0] && ids.get(cards[0].id);
  return { copies: made.modules.map((m) => (m.id === first && m.title ? { ...m, title: `${m.title} (copy)` } : m)), ids };
}

/** A copy in the holding area duplicated there: the duplicate goes in a row under the tree. */
export function duplicateItem<T extends Pick<CopyTree, "items" | "cards">>(t: T, id: string): T {
  const it = t.items.find((x) => x.id === id);
  if (!it || it.gone) return t;
  const want = new Set([it.id, ...it.members]);
  const { copies, ids } = cloneCards(t.cards.filter((c) => want.has(c.id)));
  const g = it.group ?? 0, depth = Math.max(0, ...t.items.filter((x) => !x.loose && (x.group ?? 0) === g).map((x) => x.depth)) + 1;
  const item: CopyItem = { id: ids.get(it.id)!, depth, parent: null, members: it.members.map((m) => ids.get(m)!), loose: true, ...(g ? { group: g } : {}) };
  return { ...t, cards: [...t.cards, ...copies], items: [...t.items, item] };
}
