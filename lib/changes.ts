// Olive v0.1 (B3): every round of Olive's changes to a course is one changeset: what the course was before, what she
// did, and what it was after. With it the teacher sees what changed (diff), says yes (Accept) or no, and can take the
// whole round back in one press. In a course with real students her changes to cards wait on Hold (lib/held), marked as
// hers and as this round's, so students keep what they have until the teacher accepts; in a course with only demo
// students they're live at once (and can still be taken back).
import { db, save } from "./store";
import { overlay, split, type Held } from "./held";
import type { Course, Lesson, Module } from "./types";

export type ChangeState = "open" | "accepted" | "undone" | "partly";
export interface Change {
  id: string;
  /** When the round began and last changed. */
  at: number; last: number;
  /** Who: the assistant (its name) and the teacher whose assistant it is (their email). */
  by: string; teacher: string;
  /** What the teacher asked, in their words (the round's title until it's summed up). */
  asked: string;
  /** What she did, each change in a line (her own steps' words). */
  did: string[];
  /** The course as it was before the round (weeks and the few course fields she can change), and as it was after. */
  before: Snapshot; after?: Snapshot;
  /** Her units on Hold in this round (lib/held ids), when the course has real students. */
  held?: string[];
  state: ChangeState;
  /** Cards (by id) the teacher said no to: kept as they were. */
  declined?: string[];
  /** The cards her own tools changed in this round, as each was right after her last change to it (null: she took it
   *  out). Only these are ever taken back; what anyone else changed meanwhile isn't hers. */
  hers?: Record<string, Module | null>;
  /** Lesson and week fields (title, date, kept back…) her tools changed, as she left them: by lesson or week id. */
  hersUnits?: Record<string, Record<string, unknown>>;
}
export type Snapshot = { title: string; weeks: Course["weeks"]; held: Held[] };

const snap = (c: Course): Snapshot => ({ title: c.title, weeks: structuredClone(c.weeks), held: structuredClone(db().held[c.id] ?? []) });
/** The store's rounds (made if a database from before them is loaded). */
const all = () => (db().changes ??= {});
export const changesOf = (courseId: string): Change[] => all()[courseId] ?? [];
const uid = (p: string) => `${p}${Math.random().toString(36).slice(2, 9)}`;
export const realStudents = (c: Course) => c.students.some((s) => !s.demo);

/** The round's changeset in this course: the one open for this turn, or a new one (the course as it is now, before). */
export function roundFor(c: Course, turn: string, by: string, teacher: string, asked: string): Change {
  const d = db();
  const list = (all()[c.id] ??= []);
  let x = list.find((y) => y.id === turn);
  if (!x) {
    x = { id: turn, at: Date.now(), last: Date.now(), by, teacher, asked: asked.slice(0, 300), did: [], before: snap(c), state: "open" };
    list.push(x);
    // (The last 30 rounds per course are kept.)
    all()[c.id] = list.slice(-30);
  }
  return x;
}

/**
 * After a tool changed a course in her round: in a course with real students, what changed on cards is moved onto Hold
 * (one unit, hers, this round's) and the course's live cards put back as students have them. Lesson, week and course
 * fields (titles, dates) stay live: they're in the changeset, to take back. `prev`: the lessons before this tool ran.
 */
export function holdHers(c: Course, x: Change, prev: Lesson[], prevWeeks?: Course["weeks"]): { held: number } {
  // Which cards this tool changed, as it left them: what an Undo may take back.
  {
    const was0 = new Map(prev.flatMap((l) => l.modules.map((m) => [m.id, JSON.stringify(m)])));
    const live0 = new Map(c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => [m.id, m]))));
    const noted = (x.hers ??= {});
    for (const [id, m] of live0) if (was0.get(id) !== JSON.stringify(m)) noted[id] = structuredClone(m);
    for (const id of was0.keys()) if (!live0.has(id)) noted[id] = null;
    // Lesson and week fields too (not their cards): the round's before has them as they were.
    const units = (x.hersUnits ??= {});
    const fieldsOf = (u: object) => Object.fromEntries(Object.entries(u).filter(([k]) => k !== "modules" && k !== "lessons"));
    const prevById = new Map([...prev.map((l) => [l.id, fieldsOf(l)] as const), ...(prevWeeks ?? []).map((w) => [w.id, fieldsOf(w)] as const)]);
    for (const w of c.weeks) {
      const pw = prevById.get(w.id);
      if (pw) { const now = fieldsOf(w); for (const k of new Set([...Object.keys(now), ...Object.keys(pw)])) if (JSON.stringify(now[k]) !== JSON.stringify(pw[k])) (units[w.id] ??= {})[k] = structuredClone(now[k]); }
      for (const l of w.lessons) {
        const p0 = prevById.get(l.id); if (!p0) continue;
        const now = fieldsOf(l);
        for (const k of new Set([...Object.keys(now), ...Object.keys(p0)])) if (JSON.stringify(now[k]) !== JSON.stringify(p0[k])) (units[l.id] ??= {})[k] = structuredClone(now[k]);
      }
    }
  }
  if (!realStudents(c)) return { held: 0 };
  const d = db();
  let unitId = x.held?.[0] ?? `h-o${x.id.slice(-8)}`;
  // The map's view after her change: what's on Hold laid over the course (so changes the teacher has waiting stay
  // theirs), with the cards she just changed as she made them.
  const live = c.weeks.flatMap((w) => w.lessons), was = new Map(prev.flatMap((l) => l.modules.map((m) => [m.id, JSON.stringify(m)])));
  // (Tools change the course as students have it. A card already waiting on Hold gets her change on top of the version
  // that waits, field by field, so an earlier change to it, hers or the teacher's, isn't lost.)
  const waiting = new Map((d.held[c.id] ?? []).flatMap((h) => Object.entries(h.cards).filter(([, x]) => x.now).map(([id, x]) => [id, x.now!])));
  const prevCard = new Map(prev.flatMap((l) => l.modules.map((m) => [m.id, m])));
  const onTop = (m: Module): Module => {
    const w = waiting.get(m.id), p = prevCard.get(m.id);
    if (!w || !p) return m;
    const out = structuredClone(w) as unknown as Record<string, unknown>, now = m as unknown as Record<string, unknown>, before = p as unknown as Record<string, unknown>;
    for (const k of new Set([...Object.keys(now), ...Object.keys(before)])) if (JSON.stringify(now[k]) !== JSON.stringify(before[k])) { if (now[k] === undefined) delete out[k]; else out[k] = structuredClone(now[k]); }
    return out as unknown as Module;
  };
  const hers = new Map(live.flatMap((l) => l.modules.filter((m) => was.get(m.id) !== JSON.stringify(m)).map((m) => [m.id, onTop(m)])));
  const next = overlay(live, d.held[c.id] ?? []).map((l) => ({ ...l, modules: l.modules.map((m) => hers.get(m.id) ?? m) }));
  // (A card she added isn't in the overlay's lessons if they were only live: put each of hers where it is live.)
  for (const l of live) for (const m of l.modules) if (hers.has(m.id) && !next.some((x) => x.modules.some((y) => y.id === m.id))) next.find((x) => x.id === l.id)?.modules.push(m);
  // (A card of hers already waiting, from an earlier round: her new change joins that unit, and both rounds name it.)
  const already = (d.held[c.id] ?? []).find((h) => h.olive && Object.keys(h.cards).some((id) => hers.has(id)));
  if (already) unitId = already.id;
  const r = split(next, prev, d.held[c.id] ?? [], unitId);
  // Put the live lessons back (by id, keeping each lesson's other fields as they now are).
  const byId = new Map(r.lessons.map((l) => [l.id, l]));
  for (const w of c.weeks) w.lessons = w.lessons.map((l) => byId.get(l.id) ?? l);
  const units = r.held.map((h) => (h.id === unitId ? { ...h, olive: h.olive ?? already?.olive ?? x.id, by: x.teacher } : h));
  if (units.length) d.held[c.id] = units; else delete d.held[c.id];
  const mine = units.find((h) => h.id === unitId);
  if (mine) x.held = [...new Set([...(x.held ?? []), unitId])];
  return { held: mine ? Object.keys(mine.cards).length : 0 };
}

/** The round is over for now: what the course is after it. (A round where nothing was changed isn't kept.) */
export function closeRound(c: Course, x: Change, did: string[]) {
  if (!did.length && !x.did.length) { all()[c.id] = changesOf(c.id).filter((y) => y !== x); if (!all()[c.id].length) delete all()[c.id]; save(c.id); return; }
  x.did = [...x.did, ...did].slice(-40);
  x.after = snap(c);
  x.last = Date.now();
  save(c.id);
}

// ——— Seeing what changed ———

export type CardDiff = { id: string; lesson: string; title: string; kind: "new" | "changed" | "removed" | "moved"; fields: { name: string; before: string; after: string }[]; held: boolean };
export type RoundDiff = { cards: CardDiff[]; other: { name: string; before: string; after: string }[] };

const plain = (s?: string) => (s ?? "").replace(/<[^>]+>/g, " ").replace(/\{[^}]*\}/g, " ").replace(/\s+/g, " ").trim();
const FIELDS: [string, (m: Module) => string][] = [
  ["Title", (m) => m.title ?? ""],
  ["Text", (m) => plain(m.body)],
  ["Questions", (m) => (m.questions ?? []).map((q, i) => `${i + 1}. ${q.text} — ${q.options.map((o, j) => `${j === q.answer ? "✓ " : ""}${o}`).join(" / ")}`).join("\n")],
  ["Due", (m) => m.due ?? ""],
  ["Optional", (m) => (m.optional ? "optional" : "")],
  ["Minutes", (m) => (m.minutes ? String(m.minutes) : "")],
  ["Who gets it", (m) => (m.audience?.kind === "all" ? "" : JSON.stringify(m.audience))],
];
/** What a round changed: card by card, field by field (before → after), and the lesson/week/course fields. */
export function diffOf(x: Change, now?: Course): RoundDiff {
  const after = x.after ?? (now ? snap(now) : x.before);
  const cardsIn = (s: Snapshot) => {
    const lessons = overlay(s.weeks.flatMap((w) => w.lessons), s.held);
    return new Map(lessons.flatMap((l) => l.modules.map((m) => [m.id, { m, lesson: l.title, lessonId: l.id }])));
  };
  const a = cardsIn(x.before), b = cardsIn(after);
  const hers = new Set((after.held ?? []).filter((h) => (x.held ?? []).includes(h.id)).flatMap((h) => Object.keys(h.cards)));
  const cards: CardDiff[] = [];
  for (const [id, y] of b) {
    const was = a.get(id);
    if (!was) { cards.push({ id, lesson: y.lesson, title: y.m.title, kind: "new", fields: FIELDS.map(([n, f]) => ({ name: n, before: "", after: f(y.m) })).filter((f) => f.after), held: hers.has(id) }); continue; }
    const fields = FIELDS.map(([n, f]) => ({ name: n, before: f(was.m), after: f(y.m) })).filter((f) => f.before !== f.after);
    if (was.lessonId !== y.lessonId) fields.push({ name: "Lesson", before: was.lesson, after: y.lesson });
    if (fields.length) cards.push({ id, lesson: y.lesson, title: y.m.title, kind: was.lessonId !== y.lessonId && fields.length === 1 ? "moved" : "changed", fields, held: hers.has(id) });
  }
  for (const [id, was] of a) if (!b.has(id)) cards.push({ id, lesson: was.lesson, title: was.m.title, kind: "removed", fields: [], held: hers.has(id) });
  const other: RoundDiff["other"] = [];
  if (x.before.title !== after.title) other.push({ name: "Course title", before: x.before.title, after: after.title });
  const weeksA = new Map(x.before.weeks.map((w) => [w.id, w])), lessonsA = new Map(x.before.weeks.flatMap((w) => w.lessons.map((l) => [l.id, l])));
  for (const w of after.weeks) {
    const was = weeksA.get(w.id);
    if (!was) { other.push({ name: "New week", before: "", after: w.title }); continue; }
    if (was.title !== w.title) other.push({ name: "Week title", before: was.title, after: w.title });
    if ((was.date ?? "") !== (w.date ?? "")) other.push({ name: `${w.title}: date`, before: was.date ?? "", after: w.date ?? "" });
    for (const l of w.lessons) {
      const wl = lessonsA.get(l.id);
      if (!wl) { other.push({ name: "New lesson", before: "", after: l.title }); continue; }
      if (wl.title !== l.title) other.push({ name: "Lesson title", before: wl.title, after: l.title });
      if (!!wl.off !== !!l.off) other.push({ name: `${l.title}: kept back`, before: wl.off ? "yes" : "no", after: l.off ? "yes" : "no" });
      if ((wl.date ?? "") !== (l.date ?? "")) other.push({ name: `${l.title}: day`, before: wl.date ?? "", after: l.date ?? "" });
    }
  }
  return { cards, other };
}

/** The round in a few lines (for her, and for the Inbox): what changed, and whether it waits for an OK. */
export function sayRound(x: Change, now?: Course): string {
  const df = diffOf(x, now);
  const lines = [...df.cards.map((c) => `- “${c.title}” (${c.kind}${c.fields.length ? `: ${c.fields.map((f) => f.name.toLowerCase()).join(", ")}` : ""})${c.held ? " — waits for the teacher's Accept" : ""}`), ...df.other.map((o) => `- ${o.name}: “${o.before}” → “${o.after}”`)];
  return lines.length ? lines.join("\n") : "- nothing changed";
}

// ——— Taking it back, accepting it ———

/** Take a whole round back, card by card: each card her tools changed goes back to how it was before the round, unless
 *  someone has changed it again since (that one is kept, and named). Nothing else in the course is touched. Her units on
 *  Hold for the round are dropped. */
export function undoRound(c: Course, x: Change): { undone: number; kept: string[] } {
  const d = db();
  const kept: string[] = [];
  let undone = 0;
  const beforeCards = x.before.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m, j) => ({ m, lesson: l.id, prevId: l.modules[j - 1]?.id ?? null }))));
  const was = new Map(beforeCards.map((y) => [y.m.id, y]));
  // (A round from before rounds kept their own cards: what differs between its before and after, if it finished.)
  const hers: Record<string, Module | null> = x.hers ?? (x.after ? Object.fromEntries((() => {
    const a = new Map(x.after!.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => [m.id, m]))));
    const out: [string, Module | null][] = [];
    for (const [id, m] of a) if (JSON.stringify(m) !== JSON.stringify(was.get(id)?.m)) out.push([id, m]);
    for (const id of was.keys()) if (!a.has(id)) out.push([id, null]);
    return out;
  })()) : {});
  const ids = new Set(Object.keys(hers));
  // Cards she changed or added: back as they were (or out, if she made them), unless changed again since.
  for (const w of c.weeks) for (const l of w.lessons) l.modules = l.modules.flatMap((m) => {
    if (!ids.has(m.id)) return [m];
    const mine = hers[m.id], b = was.get(m.id)?.m;
    // Already as it was (her change waits on Hold, which goes below): nothing to do here.
    if (b && JSON.stringify(b) === JSON.stringify(m)) return [m];
    if (mine && JSON.stringify(mine) !== JSON.stringify(m)) { kept.push(m.title); return [m]; }
    undone++;
    return b ? [structuredClone(b)] : [];
  });
  // Cards she took out: back where they were (after the card before them, if it's still there).
  const here = new Set(c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => m.id))));
  for (const id of ids) {
    if (hers[id] !== null || here.has(id)) continue;
    const b = was.get(id);
    const lesson = b && c.weeks.flatMap((w) => w.lessons).find((l) => l.id === b.lesson);
    if (!b || !lesson) continue;
    const at = b.prevId ? lesson.modules.findIndex((m) => m.id === b.prevId) + 1 : 0;
    lesson.modules.splice(at, 0, structuredClone(b.m));
    undone++;
  }
  // (v0.3) Cards she moved (to another lesson, or to another place in theirs): back where they were, unless moved again
  // since. A move doesn't change a card, so the comparison above never sees it.
  const placeIn = (weeks: Course["weeks"]) => new Map(weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m, j) => [m.id, `${l.id}|${l.modules[j - 1]?.id ?? ""}`] as const))));
  const placeAfter = x.after ? placeIn(x.after.weeks) : null;
  for (const y of beforeCards) {
    const now = placeIn(c.weeks).get(y.m.id);
    if (!now || now === `${y.lesson}|${y.prevId ?? ""}`) continue;
    if (placeAfter && placeAfter.get(y.m.id) !== now) continue;
    const lesson = c.weeks.flatMap((w) => w.lessons).find((l) => l.id === y.lesson);
    if (!lesson) continue;
    let card: Module | undefined;
    for (const w of c.weeks) for (const l of w.lessons) { const i = l.modules.findIndex((m) => m.id === y.m.id); if (i >= 0) card = l.modules.splice(i, 1)[0]; }
    if (!card) continue;
    const at = y.prevId ? lesson.modules.findIndex((m) => m.id === y.prevId) + 1 : 0;
    lesson.modules.splice(at < 0 ? lesson.modules.length : at, 0, card);
    undone++;
  }
  // Lesson fields she changed (a title, a date): back, unless changed again since.
  const unitsBefore = new Map(x.before.weeks.flatMap((w) => [[w.id, w as unknown as Record<string, unknown>] as const, ...w.lessons.map((l) => [l.id, l as unknown as Record<string, unknown>] as const)]));
  // (A round her tools didn't note field by field, such as a Do it from the Inbox or one from before: what differs
  // between its before and after.)
  const hersUnits = x.hersUnits ?? (x.after ? (() => {
    const fieldsOf = (u: object) => Object.fromEntries(Object.entries(u).filter(([k]) => k !== "modules" && k !== "lessons"));
    const out: Record<string, Record<string, unknown>> = {};
    for (const w of x.after!.weeks) for (const u of [w, ...w.lessons] as unknown as Record<string, unknown>[]) {
      const b = unitsBefore.get(u.id as string); if (!b) continue;
      const now = fieldsOf(u), was0 = fieldsOf(b);
      for (const k of new Set([...Object.keys(now), ...Object.keys(was0)])) if (JSON.stringify(now[k]) !== JSON.stringify(was0[k])) (out[u.id as string] ??= {})[k] = structuredClone(now[k]);
    }
    return out;
  })() : {});
  for (const w of c.weeks) for (const u of [w, ...w.lessons] as unknown as Record<string, unknown>[]) {
    const mine = hersUnits[u.id as string], b = unitsBefore.get(u.id as string);
    if (!mine || !b) continue;
    for (const [k, v] of Object.entries(mine)) {
      if (JSON.stringify(u[k]) !== JSON.stringify(v)) { kept.push(String(u.title ?? "a lesson")); continue; }
      if (b[k] === undefined) delete u[k]; else u[k] = structuredClone(b[k]);
      undone++;
    }
  }
  // Lessons and weeks made in the round that are empty now (their cards were hers, taken back): gone with them.
  const old = new Set(x.before.weeks.flatMap((w) => [w.id, ...w.lessons.map((l) => l.id)]));
  for (const w of c.weeks) w.lessons = w.lessons.filter((l) => old.has(l.id) || l.modules.length);
  c.weeks = c.weeks.filter((w) => old.has(w.id) || w.lessons.length);
  if (x.after && c.title === x.after.title) c.title = x.before.title;
  // Her units for this round, off Hold.
  const mine = new Set(x.held ?? []);
  const left = (d.held[c.id] ?? []).filter((h) => !mine.has(h.id));
  undone += (d.held[c.id] ?? []).length - left.length;
  if (left.length) d.held[c.id] = left; else delete d.held[c.id];
  x.state = "undone"; x.last = Date.now();
  save(c.id);
  return { undone, kept };
}

/** One card of a round taken back (the teacher's "not this one"): as it was before, off her Hold; the rest stays. */
export function undoCard(c: Course, x: Change, cardId: string): boolean {
  const d = db();
  const was = x.before.weeks.flatMap((w) => w.lessons.flatMap((l, i) => l.modules.map((m, j) => ({ m, lesson: l.id, after: l.modules[j - 1]?.id ?? null, i })))).find((y) => y.m.id === cardId);
  // Off her Hold, if it waits there.
  let touched = false;
  for (const h of d.held[c.id] ?? []) if ((x.held ?? []).includes(h.id) && h.cards[cardId]) { delete h.cards[cardId]; touched = true; }
  d.held[c.id] = (d.held[c.id] ?? []).filter((h) => Object.keys(h.cards).length);
  if (!d.held[c.id].length) delete d.held[c.id];
  // Live: put back as it was (or take out, if she made it).
  for (const w of c.weeks) for (const l of w.lessons) {
    const i = l.modules.findIndex((m) => m.id === cardId);
    if (i < 0) continue;
    // Changed again since her change (by the teacher, say): that's kept, not overwritten.
    const mine = x.hers?.[cardId] ?? x.after?.weeks.flatMap((w) => w.lessons.flatMap((y) => y.modules)).find((m) => m.id === cardId);
    if (mine && JSON.stringify(mine) !== JSON.stringify(l.modules[i])) continue;
    touched = true;
    if (was) l.modules[i] = structuredClone(was.m); else l.modules.splice(i, 1);
  }
  x.declined = [...new Set([...(x.declined ?? []), cardId])];
  x.state = "partly"; x.last = Date.now();
  save(c.id);
  return touched;
}

/** The teacher said yes: her units on Hold for the round, for the course's deal (lib/mcp deal_cards does the dealing). */
export const unitsOf = (c: Course, x: Change) => (db().held[c.id] ?? []).filter((h) => (x.held ?? []).includes(h.id));

export { uid as changeUid };
