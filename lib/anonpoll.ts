// Anonymous polls: who voted what is never sent to anyone, the teacher included; only the counts are.
import { asked, dueAt, isVote } from "./grading";
import { wiresOf } from "./branching";
import type { Course, Module, Progress, ProgressMap } from "./types";

/** A poll whose votes are anonymous (its vote questions). */
export const anonymousVotes = (m: Pick<Module, "anonymous" | "poll" | "questions">) => !!m.anonymous && asked(m as Module).some((q) => isVote(m, q));

/** The cards of a course whose votes are anonymous. */
export const anonymousCards = (course: Course) => course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).filter(anonymousVotes);

/**
 * The cards an anonymous poll deals (by its choices), and what those deal in turn: who has one would show how they
 * voted, so the teacher sees only how many have it. A lesson or week a choice opens counts with all its cards.
 */
export function anonFollowUps(course: Course): Set<string> {
  const anon = anonymousCards(course);
  if (!anon.length) return new Set();
  const wires = wiresOf(course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)));
  return spread(course, anon.flatMap((m) => wires.filter((w) => w.from === m.id && asked(m).some((q) => q.id === w.q && isVote(m, q))).map((w) => w.to)));
}

/** These cards (a lesson or week counts with all its cards, a bundle with its cards) and what they deal in turn. */
function spread(course: Course, starts: string[]): Set<string> {
  const out = new Set<string>();
  if (!starts.length) return out;
  const all = course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules));
  const byId = new Map(all.map((m) => [m.id, m]));
  const inUnit = new Map<string, string[]>();
  for (const w of course.weeks) {
    inUnit.set(w.id, w.lessons.flatMap((l) => l.modules.map((m) => m.id)));
    for (const l of w.lessons) inUnit.set(l.id, l.modules.map((m) => m.id));
  }
  const wires = wiresOf(all);
  const add = (id: string) => {
    for (const x of inUnit.get(id) ?? [id]) {
      if (out.has(x)) continue;
      out.add(x);
      for (const mid of byId.get(x)?.members ?? []) add(mid);
      for (const w of wires) if (w.from === x) add(w.to);
    }
  };
  for (const id of starts) add(id);
  return out;
}

/** The cards a student's vote on this poll dealt, as it's wired now (their chosen options' lines, and onward). */
function dealtBy(course: Course, m: Module, p: Progress): string[] {
  const wires = wiresOf(course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules))).filter((w) => w.from === m.id);
  const starts: string[] = [];
  for (const q of asked(m).filter((q) => isVote(m, q))) {
    const v = p.answers?.[q.id];
    const picked = Array.isArray(v) ? (v as number[]) : typeof v === "number" ? [v] : [];
    for (const w of wires) if (w.q === q.id && picked.includes(w.option)) starts.push(w.to);
  }
  return [...spread(course, starts)];
}

/**
 * Mark, on the students' own progress, what was given anonymously: the vote questions answered on an anonymous poll
 * (anonQ), and the cards such a poll dealt them (anonCard). The mark stays whatever the card becomes later (deleted,
 * changed into a plain question), so what they were told (no one sees how they voted) stays true. Returns whether
 * anything was marked (to save).
 */
export function markAnon(course: Course, all: ProgressMap): boolean {
  const cards = anonymousCards(course);
  let changed = false;
  for (const row of Object.values(all)) {
    // The cards each of this student's anonymous votes dealt (kept as wired when they voted: lines drawn or cut later
    // don't change it), and so the cards whose work on them stays hidden.
    const secret = new Map<string, string>();
    for (const m of cards) {
      const p = row[m.id];
      if (!p) continue;
      const voted = asked(m).filter((q) => isVote(m, q) && (p.answers?.[q.id] !== undefined || p.drafts?.[q.id] !== undefined)).map((q) => q.id);
      const fresh = voted.filter((q) => !p.anonQ?.includes(q));
      if (fresh.length) { p.anonQ = [...(p.anonQ ?? []), ...fresh]; changed = true; }
      if (!p.anonTo && asked(m).some((q) => isVote(m, q) && p.answers?.[q.id] !== undefined)) { p.anonTo = dealtBy(course, m, p); changed = true; }
    }
    for (const [mid, p] of Object.entries(row)) for (const x of p.anonTo ?? []) if (!secret.has(x)) secret.set(x, mid);
    for (const [mid, p] of Object.entries(row)) {
      const by = secret.get(mid);
      // (Work handed in before the vote isn't the vote's: it stays the teacher's to see.)
      const before = !!by && !!p.handedAt && !!row[by]?.handedAt && p.handedAt < row[by].handedAt!;
      if (by && !before) { if (p.anonCard !== by) { p.anonCard = by; changed = true; } }
      // A mark this student's votes don't account for (an earlier version marked every card a poll was wired to): off.
      else if (p.anonCard === true) { delete p.anonCard; changed = true; }
    }
  }
  return changed;
}

/** Progress as a teacher may see it: on an anonymous poll, that a student voted (done), not what; and nothing of the
 *  cards its choices dealt (anonFollowUps: the teacher sees how many have each, not who). What was given anonymously
 *  (markAnon) stays hidden even once the card is no longer an anonymous poll, or is gone. */
export function hideVotes(course: Course, all: ProgressMap): ProgressMap {
  const cards = anonymousCards(course);
  const marked = Object.values(all).some((row) => Object.values(row).some((p) => p.anonQ?.length || p.anonCard));
  if (!cards.length && !marked) return all;
  const dealt = anonFollowUps(course);
  const out: ProgressMap = {};
  for (const [sid, row] of Object.entries(all)) {
    const mine: Record<string, Progress> = Object.fromEntries(Object.entries(row).filter(([mid, p]) => !dealt.has(mid) && !p.anonCard));
    for (const [mid, p] of Object.entries(mine)) {
      const m = cards.find((c) => c.id === mid);
      const votes = new Set([...(m ? asked(m).filter((q) => isVote(m, q)).map((q) => q.id) : []), ...(p.anonQ ?? [])]);
      if (!votes.size) continue;
      const drop = <T,>(o?: Record<string, T>) => (o ? Object.fromEntries(Object.entries(o).filter(([k]) => !votes.has(k))) : o);
      mine[mid] = { ...p, answers: drop(p.answers), drafts: drop(p.drafts), results: drop(p.results), first: drop(p.first), dealt: drop(p.dealt) };
    }
    out[sid] = mine;
  }
  return out;
}

/** An anonymous poll's counts: how many picked each option of each vote question. */
export function voteCounts(course: Course, m: Module, all: ProgressMap): Record<string, number[]> {
  return Object.fromEntries(asked(m).filter((q) => isVote(m, q)).map((q) => {
    const n = q.options.map(() => 0);
    for (const st of course.students) {
      const v = all[st.id]?.[m.id]?.answers?.[q.id];
      for (const i of Array.isArray(v) ? (v as number[]) : typeof v === "number" ? [v] : []) if (i >= 0 && i < n.length) n[i]++;
    }
    return [q.id, n];
  }));
}

/** Whether a student sees how the class voted now: after voting (the default), after the due date, or never. */
export function resultsOpen(m: Pick<Module, "showResults" | "due">, now = Date.now()): boolean {
  if (m.showResults === "never") return false;
  // (No due date any more: shown, as it would be by default.)
  if (m.showResults === "due") return !m.due || now >= dueAt(m.due);
  return true;
}



/** What the teacher's assistant says about a card an anonymous poll dealt. */
export const ANON_CARD = "An anonymous poll dealt this card, so who has it, and whose work on it this is, isn't shown (only how many have it).";
