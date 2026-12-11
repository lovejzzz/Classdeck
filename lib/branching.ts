// Card trees: answers (and card groups' scores) deal follow-up cards.
//
// Two kinds of wire, both stored on the card that deals:
//  - an answer: question.next[i] is the card (or the cards, a list) dealt to a student who picks option i;
//  - a score band (card groups): module.bands[i] = { min, next }: a student whose score is at least `min` percent, and
//    below the next band's min, gets `next`.
// A card that some wire deals is a follow-up: it stays off every board until a student is dealt it. Targets can be in
// the same lesson or any later lesson of the course. A target can also be a whole lesson or week, later than the card's:
// then everything in it waits for the wire, so students on different answers can have different weeks. A card in it needs
// all of them: its week, its lesson and (if something deals it too) its own wire. An answer is fixed the first time (their first answer to a question).
// A card group with tries keeps the scores of earlier tries (progress.tries): the score that counts (the best, or the
// average) deals its card. A card another try dealt stays once the student has begun it, and goes if they haven't.
import { overlay, type Held } from "./held";
import type { AnswerValue, Lesson, Module, Progress, Question, ScoreBand, Week } from "./types";
import { asked, gradedOf, isVote } from "./grading";
import { kindOf } from "./kinds";
import { lessonNumbers, marked, weekVersions, withMark } from "./numbers";

/** Question kinds that can deal cards: the ones with options a student picks. */
export const canBranch = (q: Question) => !q.kind || q.kind === "choice" || q.kind === "multi";

/** Card types that can't be dealt to some students only: they assume the whole class or group has them. */
export const SHARED_ONLY = new Set(["studio", "wall"]);
/**
 * A card the whole class (or every member of a group) has together, so an answer can't deal it: a wall of posts, a
 * Page written together by a group or the class, or a card group with one of those in it.
 */
export function sharedOnly(m: Module, cards: Module[] = []): boolean {
  if (SHARED_ONLY.has(m.type)) return true;
  if (kindOf(m) === "answer" && (m.writers === "group" || m.writers === "class")) return true;
  return m.type === "group" && (m.members ?? []).some((id) => { const c = cards.find((x) => x.id === id); return !!c && c.type !== "group" && sharedOnly(c); });
}

/** A card (or a card group with one in it) that everyone has: a wall of posts. The rest can go to some students only. */
export const forAll = (m: Module, cards: Module[] = []): boolean => SHARED_ONLY.has(m.type) || (m.type === "group" && (m.members ?? []).some((id) => { const c = cards.find((x) => x.id === id); return !!c && forAll(c, cards); }));

/** progress.dealt key that holds a card group's score, in percent (of its current try; earlier tries are in progress.tries). */
export const SCORE = "#score";

/** What an answer deals: one card, several, or none. */
export type Slot = string | string[] | null | undefined;
/** The cards in an answer's slot. */
export const idsIn = (s: Slot): string[] => (Array.isArray(s) ? s.filter((x): x is string => typeof x === "string" && !!x) : typeof s === "string" && s ? [s] : []);
/** A slot holding these cards: none is null, one is the card's id, more is a list (so a single card stays as it always was). */
export const slotOf = (ids: string[]): string | string[] | null => { const u = [...new Set(ids.filter(Boolean))]; return u.length === 0 ? null : u.length === 1 ? u[0] : u; };
/** The cards answer i of a question deals. */
export const targetsOf = (q: Pick<Question, "next">, i: number) => idsIn(q.next?.[i]);
/** A slot with each card swapped by `f` (null drops it). */
export const mapSlot = (s: Slot, f: (id: string) => string | null | undefined) => slotOf(idsIn(s).map((x) => f(x) ?? "").filter(Boolean));

/** One wire: from an answer or a score band on a card, to the card it deals. */
export interface Wire { from: string; q: string; option: number; to: string; score?: { min: number; max: number } }

type HasModules = { modules: Module[] };

/** Every card in the course, in order, with its lesson. */
export function cardsOf(weeks: { lessons: Lesson[] }[]): { m: Module; lesson: Lesson; at: number }[] {
  const out: { m: Module; lesson: Lesson; at: number }[] = [];
  let at = 0;
  for (const w of weeks) for (const l of w.lessons) { for (const m of l.modules) out.push({ m, lesson: l, at }); at++; }
  return out;
}

/** A lesson or a week an answer can deal: its name (with its circled number), its cards, and where it starts. */
export interface Unit { id: string; kind: "lesson" | "week"; title: string; off?: boolean; next?: string[]; lessons: string[]; cards: string[]; at: number; week: string }
/** Every week and lesson, by id. Needs the weeks themselves (a list of lessons without ids has none). */
export function unitsIn(weeks: { id?: string; title?: string; off?: boolean; lessons: Lesson[] }[]): Map<string, Unit> {
  const out = new Map<string, Unit>();
  if (weeks.some((w) => !w.id)) return out;
  const list = weeks as Week[], names = marked(list), numbers = lessonNumbers(list), v = weekVersions(list);
  let at = 0;
  list.forEach((w, wi) => {
    // (The Shelf's week isn't a week to open: its lesson, the Shelf, is. lib/shelf.ts)
    if (!(w as Week).shelf) out.set(w.id, { id: w.id, kind: "week", title: withMark(w.title, v[wi]), off: w.off, next: w.next, lessons: w.lessons.map((l) => l.id), cards: w.lessons.flatMap((l) => l.modules.map((m) => m.id)), at, week: w.id });
    w.lessons.forEach((l, li) => { const t = names[wi].lessons[li].title; out.set(l.id, { id: l.id, kind: "lesson", title: t || `Lesson ${numbers.get(l.id)?.n}`, off: l.off, next: l.next, lessons: [l.id], cards: l.modules.map((m) => m.id), at, week: w.id }); at++; });
  });
  return out;
}

/** The bands of a card group, lowest first, each with the score range it covers. */
export function bandsOf(m: Module): (ScoreBand & { max: number })[] {
  const b = [...(m.bands ?? [])].sort((x, y) => x.min - y.min);
  return b.map((x, i) => ({ ...x, max: i + 1 < b.length ? b[i + 1].min : 101 }));
}

/** Cards that can branch by score: a card group (its questions' score), and a card with several questions that have a right answer. */
/** Could have a score: one with its right answers marked. (Its score's paths are kept while they're being changed.) */
const couldScore = (m: Module) => scored(m) || (m.type === "practice" && !m.signup && asked(m).filter((q) => !isVote(m, q)).length > 1);
export const scored = (m: Module) => m.type === "group" || (m.type === "practice" && !m.signup && gradedOf(m).length > 1);

export function wiresOf(scope: HasModules | Module[]): Wire[] {
  const modules = Array.isArray(scope) ? scope : scope.modules;
  const out: Wire[] = [];
  // Several cards from one answer go in their order in the course (so the map, the List and the board agree).
  const order = new Map(modules.map((m, i) => [m.id, i]));
  const at = (id: string) => order.get(id) ?? Infinity;
  for (const m of modules) {
    for (const q of m.questions ?? [])
      if (canBranch(q)) (q.next ?? []).forEach((slot, option) => {
        if (option < q.options.length) for (const to of [...idsIn(slot)].sort((a, b) => at(a) - at(b))) out.push({ from: m.id, q: q.id, option, to });
      });
    if (scored(m)) bandsOf(m).forEach((b, option) => { if (b.next) out.push({ from: m.id, q: SCORE, option, to: b.next, score: { min: b.min, max: b.max } }); });
  }
  return out;
}

/** The cards that are dealt by an answer or a score (and so are hidden until then). */
export const followUps = (scope: HasModules | Module[]) => new Set(wiresOf(scope).map((w) => w.to));

/**
 * The answer that decides a student's follow-ups for a question: their first one, kept when they answered. A question
 * the teacher wired only after the student had answered has nothing kept: their answer counts, so a card added to it
 * later still reaches them.
 */
export const decidingAnswer = (p: Progress | undefined, qid: string, _from?: Module) =>
  p?.dealt?.[qid] ?? (qid !== SCORE ? p?.answers?.[qid] : undefined);

/**
 * What decides a wire for this student. A card group's score is worked out from their answers as things are now, so
 * when the teacher fixes the right answer or adds a question (once it's answered), the cards the score deals follow.
 * Until a group is complete again, the score it was finished with stands. With tries, the score that counts decides;
 * a card another try dealt stays only if the student has begun it.
 */
export function decides(prog: Record<string, Progress>, w: Wire, from: Module | undefined, cards: Module[], units?: Map<string, Unit>): AnswerValue | undefined {
  if (w.q === SCORE && from && scored(from)) {
    const now = groupScore(from, cards, prog);
    const cur = now.done && now.pct !== undefined ? now.pct : prog[w.from]?.dealt?.[SCORE];
    const earlier = prog[w.from]?.tries ?? [];
    const all = [...earlier, ...scoresIn(cur)];
    if (all.length < 2) return all[0];
    const counts = averaged(from) ? Math.round(all.reduce((a, b) => a + b, 0) / all.length) : Math.max(...all);
    const to = cards.find((c) => c.id === w.to);
    const begun = [w.to, ...(units?.get(w.to)?.cards ?? []), ...(to?.type === "group" ? leavesOf(to, cards).map((c) => c.id) : [])].some((id) => hasBegun(prog[id]));
    return begun ? [...all, counts] : counts;
  }
  return decidingAnswer(prog[w.from], w.q, from);
}

/** A card group's best score so far, in percent: its tries and the one it's on (once finished). */
export function bestOf(p: Progress | undefined): number | undefined {
  const all = [...(p?.tries ?? []), ...scoresIn(p?.dealt?.[SCORE])];
  return all.length ? Math.max(...all) : undefined;
}

/** Whether a student has done anything on a card. */
export const hasBegun = (p: Progress | undefined) => !!p && (p.status !== "todo" || !!p.output || !!p.work?.length);

/** Whether a card group counts the average of its tries (not the best). */
export const averaged = (g: Module | undefined) => g?.scoring === "average" && triesFor(g) > 1;

/** The score of a card group that counts, in percent: its best try, or the average of the tries taken (finished ones). */
export function countedOf(p: Progress | undefined, g: Module | undefined): number | undefined {
  const all = [...(p?.tries ?? []), ...scoresIn(p?.dealt?.[SCORE])];
  if (!all.length) return undefined;
  return averaged(g) ? Math.round(all.reduce((a, b) => a + b, 0) / all.length) : Math.max(...all);
}

/** The tries a card group gives (1 unless the teacher allows more): counted on the outermost group. */
/** Tries with no limit (Access → Due: Retries × ∞). */
export const ANY_TRIES = 99;
/** How many times a card can be handed in (or a quiz tried): 1 unless retries are allowed; 2–10, or ANY_TRIES. */
export const triesFor = (m: Module | undefined) => { const n = Math.round(m?.attempts ?? 1); return n >= ANY_TRIES ? ANY_TRIES : Math.max(1, Math.min(10, n)); };

/** Whether this answer (or score) takes the student down this wire. */
export const picked = (v: AnswerValue | undefined, w: Wire) =>
  w.score ? scoresIn(v).some((x) => x >= w.score!.min && x < w.score!.max) : Array.isArray(v) ? (v as number[]).includes(w.option) : v === w.option;

/** Every score kept under SCORE, oldest first. */
export const scoresIn = (v: AnswerValue | undefined): number[] =>
  typeof v === "number" ? [v] : Array.isArray(v) ? (v as unknown[]).filter((x): x is number => typeof x === "number") : [];
/** The best score kept under SCORE, if any. */
export const bestScore = (v: AnswerValue | undefined) => { const s = scoresIn(v); return s.length ? Math.max(...s) : undefined; };

// —— Card groups inside card groups ——
// A card group holds cards, and (one level down only) other card groups: a group with groups in it is never inside
// another. These helpers are the one place that walks the levels; everything else asks them.

/** Each card or group in a group → that group (its direct parent). */
export function parentOf(modules: Module[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of modules) if (m.type === "group") for (const id of m.members ?? []) out.set(id, m.id);
  return out;
}
/** The outermost group a card (or group) is in, or the id itself when it's in none. */
export function topOf(id: string, parents: Map<string, string>): string {
  let at = id;
  for (let k = 0; k < 4 && parents.has(at); k++) at = parents.get(at)!;
  return at;
}
/** Every group a card is in, nearest first. */
export function groupsAbove(id: string, parents: Map<string, string>): string[] {
  const out: string[] = [];
  for (let at = parents.get(id), k = 0; at && k < 4; at = parents.get(at), k++) out.push(at);
  return out;
}
/** A group's cards, with the cards of each group inside it in that group's place (in order). */
export function leavesOf(g: Module, modules: Module[]): Module[] {
  const byId = new Map(modules.map((m) => [m.id, m]));
  const out: Module[] = [];
  const walk = (x: Module, depth: number) => {
    for (const id of x.members ?? []) {
      const m = byId.get(id);
      if (!m) continue;
      if (m.type === "group") { if (depth < 2) walk(m, depth + 1); } else out.push(m);
    }
  };
  walk(g, 1);
  return out;
}
/** Whether a group has groups in it (then it can't go inside another). */
export const holdsGroups = (g: Module, modules: Module[]) => (g.members ?? []).some((id) => modules.find((m) => m.id === id)?.type === "group");

/**
 * The follow-up cards this student has been dealt. A card counts only once the card that deals it is on their board,
 * so a chain deals one step at a time. Pass every card in the course so wires between lessons count.
 */
export function dealtTo(scope: HasModules | Module[], prog: Record<string, Progress> = {}, units: Map<string, Unit> = new Map()): Set<string> {
  const modules = Array.isArray(scope) ? scope : scope.modules;
  const wires = wiresOf(modules);
  const flows = flowsIn(units);
  const hidden = new Set([...wires, ...flows].map((w) => w.to));
  // A card in a group is on the board when its group is.
  const parents = parentOf(modules);
  // …and when its lesson and its week are (either may wait for a wire).
  const gates = gatesOf(units, hidden);
  const dealt = new Set<string>();
  const shut = (id: string) => hidden.has(id) && !dealt.has(id);
  const isOn = (id: string) => !shut(id) && !groupsAbove(id, parents).some(shut) && !(gates.get(id) ?? []).some((u) => !dealt.has(u));
  const byId = new Map(modules.map((m) => [m.id, m]));
  for (let grew = true; grew; ) {
    grew = false;
    // (What a student has finished is kept under the lesson's or week's id: lib/flow.ts.)
    for (const w of flows) if (!dealt.has(w.to) && prog[w.from]?.status === "done") { dealt.add(w.to); grew = true; }
    for (const w of wires) {
      if (dealt.has(w.to) || !isOn(w.from)) continue;
      if (picked(decides(prog, w, byId.get(w.from), modules, units), w)) { dealt.add(w.to); grew = true; }
    }
  }
  return dealt;
}

/** A wire out of a lesson or week: what finishing it opens. Its `q` (an answer's question, for the rest). */
export const DONE = "#done";
/** What finishing lessons and weeks opens. */
export const flowsOf = (weeks: Week[]): Wire[] => flowsIn(unitsIn(weeks));
const flowsIn = (units: Map<string, Unit>): Wire[] => [...units.values()].flatMap((u) => (u.next ?? []).filter((to) => leadsTo(u, units.get(to))).map((to) => ({ from: u.id, q: DONE, option: 0, to })));
/** A lesson leads to a later lesson, a week to a later week. */
export const leadsTo = (u: Unit, to: Unit | undefined): to is Unit => !!to && to.kind === u.kind && to.at > u.at && to.id !== u.id;

/** Each card in a lesson or week that waits for a wire → those it waits for. */
function gatesOf(units: Map<string, Unit>, hidden: Set<string>): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const u of units.values()) if (hidden.has(u.id) || u.off) for (const id of u.cards) (out.get(id) ?? out.set(id, []).get(id)!).push(u.id);
  return out;
}

/**
 * What a student's board needs to know about the course's card trees: what's hidden, and what they've been dealt. With
 * lessons or weeks some answer deals, both hold their cards too (a card there is dealt when its whole way is open).
 * `own`: the cards, lessons and weeks that are dealt themselves.
 */
export interface TreeView { hidden: Set<string>; dealt: Set<string>; own?: Set<string>; /** Cards this student has begun (or finished). */ started?: Set<string> }
export function treeView(weeks: { lessons: Lesson[] }[], prog: Record<string, Progress> = {}): TreeView {
  const all = cardsOf(weeks).map((x) => x.m);
  const started = new Set(Object.entries(prog).filter(([, p]) => p && p.status !== "todo").map(([id]) => id));
  const units = unitsIn(weeks), own = new Set([...followUps(all), ...flowsIn(units).map((w) => w.to)]), gates = gatesOf(units, own);
  if (!own.size && !gates.size) return { hidden: own, dealt: new Set(), own, started };
  const dealt = dealtTo(all, prog, units);
  const hidden = new Set(own);
  for (const [id, by] of gates) {
    hidden.add(id);
    if (by.some((u) => !dealt.has(u))) dealt.delete(id);
    else if (!own.has(id)) dealt.add(id);
  }
  // A lesson in a week that isn't open isn't either, whatever deals it.
  for (const u of units.values()) if (u.kind === "lesson" && dealt.has(u.id) && (own.has(u.week) || units.get(u.week)?.off) && !dealt.has(u.week)) dealt.delete(u.id);
  // A card a student already started or finished stays on their board, even if the teacher later wires an answer to
  // it (it was for everyone when they opened it). Taking it away would lose their work from view.
  for (const id of hidden) if (prog[id] && prog[id].status !== "todo") dealt.add(id);
  return { hidden, dealt, own, started };
}

/** Whether this question deals any card (so its first answer should be kept). */
export const deals = (q: Question) => canBranch(q) && (q.next ?? []).some((s) => idsIn(s).length > 0);
/** Whether this card group deals cards by score. */
export const dealsByScore = (m: Module) => scored(m) && (m.bands ?? []).some((b) => b.next);

/**
 * Clean the wiring across a course: a target must be another card in the same or a later lesson, not a class-wide
 * activity, with no loops. Bands are kept in order, on card groups only. Anything else is dropped.
 */
export function cleanCourseWiring(weeks: Week[], held: Held[] = []): void {
  cleanGroups(weeks);
  const cards = cardsOf(weeks);
  // (What waits on Hold is there too, where the map shows it: a card may deal one that waits with it.)
  // (Laid over the whole course at once: one week at a time, a held card from another week would be put at the end of
  // this one, and every wire from it would then look backwards and be cut.)
  const laid = held.length ? new Map(overlay(weeks.flatMap((w) => w.lessons), held).map((l) => [l.id, l])) : null;
  const view = laid ? cardsOf(weeks.map((w) => ({ ...w, lessons: w.lessons.map((l) => laid.get(l.id) ?? l) }))) : cards;
  const inGroup = new Set(view.flatMap((c) => (c.m.type === "group" ? c.m.members ?? [] : [])));
  const where = new Map(view.map((c) => [c.m.id, c]));
  const allCards = view.map((c) => c.m);
  const units = unitsIn(weeks), weekAt = new Map(weeks.flatMap((w) => w.lessons.map((l) => [l.id, w.id] as const)));
  const ok = (from: { m: Module; lesson: Lesson; at: number }, to: unknown) => {
    // A whole lesson or week: one that comes after the card's own.
    const u = typeof to === "string" ? units.get(to) : undefined;
    if (u) return u.at > from.at && u.id !== weekAt.get(from.lesson.id) ? u.id : null;
    const t = typeof to === "string" ? where.get(to) : undefined;
    // Not a card inside a group (deal the group instead), not a class-wide activity, never backwards.
    return t && t.m.id !== from.m.id && !sharedOnly(t.m, allCards) && !inGroup.has(t.m.id) && t.at >= (where.get(from.m.id)?.at ?? from.at) ? t.m.id : null;
  };
  for (const c of cards) {
    const m = c.m;
    for (const q of m.questions ?? []) {
      // A sign-up poll's answers make groups (and can change until they're locked): they don't deal cards.
      if (!canBranch(q) || !Array.isArray(q.next) || m.signup) { delete q.next; continue; }
      q.next = q.next.slice(0, q.options.length).map((slot) => mapSlot(slot as Slot, (to) => ok(c, to)));
      if (!q.next.some(Boolean)) delete q.next;
    }
    if (!couldScore(m) || !Array.isArray(m.bands)) { delete m.bands; continue; }
    const seen = new Set<number>();
    const bands = m.bands
      .map((b) => ({ min: Math.max(0, Math.min(100, Math.round(Number(b?.min) || 0))), next: ok(c, b?.next) }))
      .sort((a, b) => a.min - b.min)
      .filter((b) => (seen.has(b.min) ? false : (seen.add(b.min), true)))
      .slice(0, 5);
    if (bands.length) bands[0].min = 0;
    if (bands.length < 2 && !bands.some((b) => b.next)) delete m.bands;
    else m.bands = bands;
  }
  // Break loops: walk the wires from each card; a wire that leads back to a card on the current path is cut.
  const all = cards.map((c) => c.m);
  const byId = new Map(all.map((m) => [m.id, m]));
  const state = new Map<string, 1 | 2>();
  const cut = (w: Wire) => {
    const m = byId.get(w.from)!;
    if (w.q === SCORE) { const b = [...(m.bands ?? [])].sort((x, y) => x.min - y.min)[w.option]; if (b) b.next = null; }
    else { const q = m.questions?.find((x) => x.id === w.q); if (q?.next) q.next[w.option] = mapSlot(q.next[w.option], (x) => (x === w.to ? null : x)); }
  };
  const visit = (id: string) => {
    state.set(id, 1);
    for (const w of wiresOf(all).filter((x) => x.from === id)) {
      const s = state.get(w.to);
      if (s === 1) cut(w);
      else if (!s) visit(w.to);
    }
    state.set(id, 2);
  };
  for (const m of all) if (!state.has(m.id)) visit(m.id);
  for (const m of all) for (const q of m.questions ?? []) if (q.next && !q.next.some(Boolean)) delete q.next;
  for (const x of weeks.flatMap((w) => [w, ...w.lessons] as (Week | Lesson)[])) {
    const u = units.get(x.id);
    const next = Array.isArray(x.next) && u ? [...new Set(x.next)].filter((id) => leadsTo(u, units.get(id))) : [];
    if (next.length) x.next = next; else delete x.next;
  }
  // Dealt again: it's on a path, so nothing needs to keep it back.
  const to = new Set([...followUps(all), ...(units.size ? flowsOf(weeks).map((w) => w.to) : [])]);
  for (const w of weeks) { if (w.off && to.has(w.id)) delete w.off; for (const l of w.lessons) if (l.off && to.has(l.id)) delete l.off; }
}

/** The lessons and weeks an answer or a score deals, each with the ports that do. */
export const portsInto = (weeks: Week[]) => {
  const units = unitsIn(weeks), out = new Map<string, Wire[]>();
  for (const w of [...wiresOf(cardsOf(weeks).map((c) => c.m)), ...flowsIn(units)]) if (units.has(w.to)) out.set(w.to, [...(out.get(w.to) ?? []), w]);
  return out;
};
/**
 * After a change: a lesson or week that some answer dealt, and none does now because what dealt it is gone (its card, its
 * question, that answer), is kept back rather than given to everyone. One the teacher disconnected goes to everyone.
 */
export function keepBack(weeks: Week[], before: Map<string, Wire[]>, moved = false) {
  if (!before.size) return;
  const now = portsInto(weeks), cards = new Map(cardsOf(weeks).map((c) => [c.m.id, c.m]));
  const ids = new Set(weeks.flatMap((w) => [w.id, ...w.lessons.map((l) => l.id)]));
  const there = (w: Wire) => { if (w.q === DONE) return ids.has(w.from); const m = cards.get(w.from); return !!m && (w.q === SCORE ? (m.bands?.length ?? 0) > w.option : (m.questions?.find((q) => q.id === w.q)?.options.length ?? 0) > w.option); };
  for (const x of weeks.flatMap((w) => [w, ...w.lessons] as (Week | Lesson)[])) {
    const was = before.get(x.id);
    if (was && !now.has(x.id) && (moved || !was.some(there))) x.off = true;
  }
}

/** Remove a card from the wiring of a lesson (it was deleted). */
export function unwire(lesson: Lesson, ids: Set<string> | string): Lesson {
  const gone = typeof ids === "string" ? new Set([ids]) : ids;
  const hit = (q: Question) => !!q.next?.some((s) => idsIn(s).some((x) => gone.has(x)));
  const touches = (m: Module) => m.questions?.some(hit) || m.bands?.some((b) => b.next && gone.has(b.next));
  if (!lesson.modules.some(touches)) return lesson;
  return {
    ...lesson,
    modules: lesson.modules.map((m) => !touches(m) ? m : {
      ...m,
      questions: m.questions?.map((q) => (hit(q) ? { ...q, next: q.next!.map((s) => mapSlot(s, (x) => (gone.has(x) ? null : x))) } : q)),
      bands: m.bands?.map((b) => (b.next && gone.has(b.next) ? { ...b, next: null } : b)),
    }),
  };
}

/** The follow-ups a card deals, and theirs, that nothing else deals: what goes with it if it's deleted. */
export function branchBelow(scope: HasModules | Module[], id: string): string[] {
  const wires = wiresOf(scope), cards = new Set((Array.isArray(scope) ? scope : scope.modules).map((m) => m.id));
  const out = new Set<string>();
  const going = (x: string) => x === id || out.has(x);
  for (let grew = true; grew; ) {
    grew = false;
    for (const w of wires) {
      // (A lesson or week it deals isn't a follow-up card: it stays.)
      if (out.has(w.to) || w.to === id || !cards.has(w.to) || !going(w.from)) continue;
      if (wires.filter((x) => x.to === w.to).every((x) => going(x.from))) { out.add(w.to); grew = true; }
    }
  }
  return [...out];
}

/** Default score bands for a card group: below 60%, 60–89%, 90% and up. */
export const DEFAULT_BANDS: ScoreBand[] = [{ min: 0, next: null }, { min: 60, next: null }, { min: 90, next: null }];

/** "0–59%", "60–89%", "90–100%". */
export const bandLabel = (b: { min: number; max: number }) => (b.max > 100 ? (b.min >= 100 ? "100%" : `${b.min}–100%`) : b.min === b.max - 1 ? `${b.min}%` : `${b.min}–${b.max - 1}%`);

/** How many questions count towards a score: a group's Choice cards with a right answer and words. */
export function scoreCount(m: Module, cards: Module[]): number {
  return (m.type === "group" ? leavesOf(m, cards) : [m]).filter((c) => c.type === "practice").reduce((n, c) => n + gradedOf(c).length, 0);
}

/** The scores a student can get with n questions, as a percent rounded the way scores are (2 of 3 is 67%). */
const reachable = (n: number) => Array.from({ length: n + 1 }, (_, k) => Math.round((k * 100) / n));

/** The questions right that a score range covers out of n: "3 of 4 right", "2–3 of 4 right", or null if no score lands in it. */
export function bandRight(b: { min: number; max: number }, n: number): string | null {
  if (n <= 0) return "";
  const ks = reachable(n).map((v, k) => [v, k] as const).filter(([v]) => v >= b.min && v < b.max).map(([, k]) => k);
  if (!ks.length) return null;
  const lo = ks[0], hi = ks[ks.length - 1];
  return `${lo === hi ? lo : `${lo}–${hi}`} of ${n} right`;
}

/**
 * Score ranges moved onto scores that can happen with n questions (each range starts at the lowest score a student can
 * really get in it), so a group that gains or loses a question keeps ranges that mean something. Ranges that end up
 * starting at the same score are merged, keeping the first card one of them deals.
 */
export function snapBands(bands: ScoreBand[], n: number): ScoreBand[] {
  if (n <= 0 || !bands.length) return bands;
  const out: ScoreBand[] = [];
  for (const b of [...bands].sort((x, y) => x.min - y.min)) {
    const min = b.min <= 0 ? 0 : (reachable(n).find((v) => v >= b.min) ?? 100);
    const same = out.find((x) => x.min === min);
    if (same) same.next ??= b.next;
    else out.push({ min, next: b.next });
  }
  return out;
}

/**
 * Delete a card from a course, with the follow-ups only it deals (wherever they are; left behind they'd go to
 * everyone), and unhook every wire that pointed at them. Returns just the lessons that change, as they were and as
 * they become, so the caller can save the new ones and keep the old ones for Undo.
 */
export function deleteCardIn(lessons: Lesson[], id: string): { before: Lesson[]; after: Lesson[]; gone: Set<string> } {
  const all = lessons.flatMap((l) => l.modules);
  const gone = new Set([id, ...branchBelow(all, id)]);
  // A card group goes with its cards (and theirs).
  for (const g of all.filter((m) => gone.has(m.id) && m.type === "group")) for (const x of [...(g.members ?? []), ...leavesOf(g, all).map((c) => c.id)]) { gone.add(x); branchBelow(all, x).forEach((y) => gone.add(y)); }
  // A bundle left with fewer than two cards stops being one: its frame (title, access, tries, score paths) goes into
  // the trash with the card, rather than vanishing, so putting the card back brings the bundle back. (Its other card
  // stays, on its own; what only its score dealt goes with it.)
  for (let grew = true; grew; ) {
    grew = false;
    for (const g of all) if (g.type === "group" && !gone.has(g.id) && (g.members ?? []).some((x) => gone.has(x)) && (g.members ?? []).filter((x) => !gone.has(x)).length < 2) {
      gone.add(g.id); branchBelow(all, g.id).forEach((y) => gone.add(y)); grew = true;
    }
  }
  const before: Lesson[] = [];
  const after: Lesson[] = [];
  for (const l of lessons) {
    if (!l.modules.some((m) => gone.has(m.id) || (m.type === "group" && m.members?.some((x) => gone.has(x)))) && !wiresOf(l).some((w) => gone.has(w.to))) continue;
    before.push(l);
    // Gone from any group that held it, too.
    const kept = l.modules.filter((m) => !gone.has(m.id)).map((m) => (m.type === "group" && m.members?.some((x) => gone.has(x)) ? { ...m, members: m.members.filter((x) => !gone.has(x)) } : m));
    after.push(unwire({ ...l, modules: kept }, gone));
  }
  return { before, after, gone };
}

/**
 * Follow-ups whose every source card was deleted in this save (not just unhooked): left alone they'd go to everyone.
 * `before` and `after` are the course's cards before and after the save. Returns the cards to remove, chains included.
 */
export function orphansOf(before: Module[], after: Module[]): Set<string> {
  const now = new Set(after.map((m) => m.id));
  const removed = new Set(before.map((m) => m.id).filter((id) => !now.has(id)));
  if (!removed.size) return new Set();
  const was = wiresOf(before);
  const is = wiresOf(after);
  const out = new Set<string>();
  for (let grew = true; grew; ) {
    grew = false;
    for (const id of now) {
      if (out.has(id)) continue;
      // Still dealt by a card that stays → not an orphan.
      if (is.some((w) => w.to === id && !out.has(w.from))) continue;
      const sources = was.filter((w) => w.to === id).map((w) => w.from);
      if (sources.length && sources.every((s) => removed.has(s) || out.has(s))) { out.add(id); grew = true; }
    }
  }
  return out;
}

/**
 * The branches out of each card a student can see, for their map: where a dealt branch went and why, and a card back
 * for each one not dealt (with its title and condition only if the teacher opened the course's paths, or that lesson's).
 */
export function pathsFor(weeks: { lessons: Lesson[] }[], prog: Record<string, Progress>, view: TreeView, visible: Set<string>, open = false):
  Map<string, { to?: string; title?: string; type?: Module["type"]; why?: string }[]> {
  const cards = cardsOf(weeks), units = unitsIn(weeks);
  const byId = new Map(cards.map((c) => [c.m.id, c]));
  const out = new Map<string, { to?: string; title?: string; type?: Module["type"]; why?: string }[]>();
  for (const w of wiresOf(cards.map((c) => c.m))) {
    if (!visible.has(w.from)) continue;
    const src = byId.get(w.from)!, unit = units.get(w.to), dst = byId.get(w.to)?.m ?? unit;
    if (!dst) continue;
    const cond = w.score ? `Score ${bandLabel(w.score)}` : `“${src.m.questions?.find((q) => q.id === w.q)?.options[w.option]?.trim() || String.fromCharCode(65 + w.option)}”`;
    const list = out.get(w.from) ?? out.set(w.from, []).get(w.from)!;
    const mine = picked(decides(prog, w, src.m, cards.map((c) => c.m), units), w) && view.dealt.has(w.to) && (unit ? unit.cards.some((id) => visible.has(id)) : visible.has(w.to));
    if (mine) { if (!list.some((x) => x.to === w.to)) list.push({ to: w.to, ...(unit ? { title: unit.title } : {}), why: w.score ? cond : `You chose ${cond}` }); continue; }
    if (list.some((x) => x.to === w.to)) continue;
    list.push(open || src.lesson.openPaths ? { title: dst.title, type: byId.get(w.to)?.m.type, why: w.score ? cond : `If you choose ${cond}` } : {});
  }
  // Paths kept secret show as one question-mark card per card, however many answers it has (a student only ever
  // gets some of them), and none once their answer has opened a card.
  for (const [from, list] of out) {
    const shown = list.filter((x) => x.to || x.title);
    const secret = list.length - shown.length;
    out.set(from, secret && !list.some((x) => x.to) ? [...shown, {}] : shown);
  }
  return out;
}

/**
 * Keep card groups sound: members are other cards (or groups) of the same lesson, each in one group only. A group in a
 * group holds only cards (two levels at most). Members sit right after their group, in its order (a group's own
 * members right after it); a group left with fewer than two members is dissolved (its members stay, loose).
 */
export function cleanGroups(weeks: { lessons: Lesson[] }[]): void {
  for (const w of weeks)
    for (const l of w.lessons) {
      const byId = new Map(l.modules.map((m) => [m.id, m]));
      const groups = l.modules.filter((m) => m.type === "group");
      // Groups that hold only cards first, then the ones that hold groups, so an inner group is settled before its outer one.
      const inner = (g: Module) => !(g.members ?? []).some((id) => byId.get(id)?.type === "group");
      for (let round = 0; round < 3; round++) {
        const taken = new Set<string>();
        for (const g of [...groups.filter(inner), ...groups.filter((x) => !inner(x))]) {
          g.members = [...new Set(g.members ?? [])].filter((id) => {
            const m = byId.get(id);
            if (!m || m.id === g.id || taken.has(id)) return false;
            // A group inside holds only cards: one that holds groups can't go in (nor can a group into one inside another).
            // (One with too few cards stays for now: dissolving it below hands its cards to this group.)
            if (m.type === "group") return inner(m);
            return true;
          });
          g.members.forEach((id) => taken.add(id));
        }
        // A group in a group can't hold groups of its own.
        const parent = parentOf(groups);
        for (const g of groups) if (parent.has(g.id)) g.members = (g.members ?? []).filter((id) => byId.get(id)?.type !== "group");
        const tooSmall = groups.filter((g) => (g.members?.length ?? 0) < 2);
        if (!tooSmall.length) break;
        // Dissolve those. One inside another hands what it has left to that group, in its place (like Ungroup).
        const parentNow = parentOf(groups);
        for (const g of tooSmall) {
          const up = groups.find((x) => x.id === parentNow.get(g.id));
          if (up) up.members = (up.members ?? []).flatMap((id) => (id === g.id ? g.members ?? [] : [id]));
          groups.splice(groups.indexOf(g), 1);
          byId.delete(g.id);
        }
      }
      for (const g of groups) if (g.bands?.length) g.bands = snapBands(g.bands, scoreCount(g, l.modules));
      const kept = new Set(groups.map((g) => g.id));
      const mods = l.modules.filter((m) => m.type !== "group" || kept.has(m.id));
      const inSome = new Set(groups.flatMap((g) => g.members ?? []));
      const out: Module[] = [];
      const put = (m: Module) => { out.push(m); if (m.type === "group") for (const id of m.members ?? []) { const x = byId.get(id); if (x) put(x); } };
      for (const m of mods) if (!inSome.has(m.id)) put(m);
      l.modules = out;
    }
}

/** A card group's score so far, from the first answers to its Multiple choice cards: done once all are answered. */
export function groupScore(group: Module, cards: Module[], prog: Record<string, Progress>): { done: boolean; right: number; total: number; pct?: number } {
  let right = 0, total = 0, done = true;
  for (const m of group.type === "group" ? leavesOf(group, cards) : [group]) {
    if (m.type !== "practice") continue;
    for (const q of gradedOf(m)) {
      const f = prog[m.id]?.first?.[q.id];
      // (One they can skip counts once it's answered.)
      if (q.optional && f === undefined && prog[m.id]?.answers?.[q.id] === undefined) continue;
      total++;
      if (f === undefined) done = false;
      else if (f) right++;
    }
    // A card's own score waits for its votes too: it's finished when everything on it is answered.
    if (m === group && asked(m).some((q) => !q.optional && prog[m.id]?.answers?.[q.id] === undefined)) done = false;
  }
  return { done: done && total > 0, right, total, pct: done && total ? Math.round((right * 100) / total) : undefined };
}

/** Where a card's tries are counted: its outermost group, if that gives more than one, or (in no group) the card itself. */
export function triedGroup(cardId: string, modules: Module[]): Module | undefined {
  const parents = parentOf(modules);
  const g = modules.find((x) => x.id === (parents.has(cardId) ? topOf(cardId, parents) : cardId));
  return g && triesFor(g) > 1 && scored(g) ? g : undefined;
}

/**
 * A bundle's access is its cards' (who gets them, when they're due: Bundle access): written onto each card in it, so
 * everything that reads a card (the student's board, lateness, the gradebook) sees it. Only a bundle that says so
 * passes it down: a bundle for everyone with no date leaves its cards as they are. What a bundle passed down and no
 * longer says is taken off again (fromBundle). Run after every teacher change.
 */
export function syncBundles(weeks: Week[]) {
  for (const w of weeks) for (const l of w.lessons) {
    const parents = parentOf(l.modules);
    const byId = new Map(l.modules.map((m) => [m.id, m]));
    for (const m of l.modules) {
      const top = parents.has(m.id) ? byId.get(topOf(m.id, parents)) : undefined;
      const shell = top?.type === "group" ? top : undefined;
      const from = m.fromBundle;
      // Who gets it.
      if (shell?.audience && shell.audience.kind === "student") {
        m.audience = structuredClone(shell.audience);
        m.fromBundle = { ...m.fromBundle, audience: shell.id };
      } else if (from?.audience) {
        m.audience = { kind: "all" };
        if (m.fromBundle) delete m.fromBundle.audience;
      }
      // When it's due.
      if (shell?.due) {
        m.due = shell.due;
        if (shell.dueTime) m.dueTime = shell.dueTime; else delete m.dueTime;
        m.fromBundle = { ...m.fromBundle, due: shell.id };
      } else if (from?.due) {
        delete m.due; delete m.dueTime;
        if (m.fromBundle) delete m.fromBundle.due;
      }
      if (m.fromBundle && !m.fromBundle.audience && !m.fromBundle.due) delete m.fromBundle;
    }
  }
}

/** A wire kept in the trash, with the words of the answer that dealt it (options can be reordered meanwhile). */
export const keptWire = (all: Module[], w: { from: string; q: string; option: number; to: string }) => {
  const text = all.find((m) => m.id === w.from)?.questions?.find((q) => q.id === w.q)?.options?.[w.option];
  return { from: w.from, q: w.q, option: w.option, to: w.to, ...(text?.trim() ? { text: text.trim() } : {}) };
};
