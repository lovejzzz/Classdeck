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
  const out = new Set<string>();
  const anon = anonymousCards(course);
  if (!anon.length) return out;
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
  for (const m of anon) for (const w of wires) if (w.from === m.id && asked(m).some((q) => q.id === w.q && isVote(m, q))) add(w.to);
  return out;
}

/**
 * Mark, on the students' own progress, what was given anonymously: the vote questions answered on an anonymous poll
 * (anonQ), and the cards such a poll dealt them (anonCard). The mark stays whatever the card becomes later (deleted,
 * changed into a plain question), so what they were told (no one sees how they voted) stays true. Returns whether
 * anything was marked (to save).
 */
export function markAnon(course: Course, all: ProgressMap): boolean {
  const cards = anonymousCards(course);
  if (!cards.length) return false;
  let changed = false;
  const dealt = anonFollowUps(course);
  for (const row of Object.values(all)) {
    for (const m of cards) {
      const p = row[m.id];
      if (!p) continue;
      const voted = asked(m).filter((q) => isVote(m, q) && (p.answers?.[q.id] !== undefined || p.drafts?.[q.id] !== undefined)).map((q) => q.id);
      const fresh = voted.filter((q) => !p.anonQ?.includes(q));
      if (fresh.length) { p.anonQ = [...(p.anonQ ?? []), ...fresh]; changed = true; }
    }
    for (const mid of dealt) { const p = row[mid]; if (p && !p.anonCard) { p.anonCard = true; changed = true; } }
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
