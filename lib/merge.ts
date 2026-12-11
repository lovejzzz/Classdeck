import type { AnswerValue, Lesson, Module, Progress } from "./types";
import { groupScore, groupsAbove, parentOf, SCORE, scored } from "./branching";
import { asked, isCorrect, isFree, isOpen, isVote, rightOf } from "./grading";
import { kindOf } from "./kinds";

/**
 * Two tabs (or two teachers) editing the same lesson. A lesson is saved whole, so a page showing an older copy used
 * to put that older copy back over changes made elsewhere. Now the page also sends what each card looked like when it
 * started editing (a short fingerprint of each), and only what it changed is taken: a card it didn't touch keeps the
 * newer version, a card added elsewhere stays, a card it deleted goes.
 */

/** A short fingerprint of a value (FNV-1a over its JSON). The same on the page and on the server. */
export function fingerprint(v: unknown): string {
  const s = JSON.stringify(v) ?? "";
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** What a page started from: the lesson's own settings and each card, as fingerprints. */
export type LessonBase = { fields: string; cards: Record<string, string> };

const fieldsOf = (l: Lesson) => { const { modules: _m, ...rest } = l; return rest; };

export function baseOf(l: Lesson): LessonBase {
  return { fields: fingerprint(fieldsOf(l)), cards: Object.fromEntries(l.modules.map((m) => [m.id, fingerprint(m)])) };
}

/** The lesson to keep: `mine` (from the page) laid over `now` (the server's), given what the page started from. */
export function mergeLesson(now: Lesson, mine: Lesson, base: LessonBase | undefined): Lesson {
  if (!base || typeof base !== "object" || !base.cards || typeof base.cards !== "object") return mine;
  const nowById = new Map(now.modules.map((m) => [m.id, m]));
  const mineIds = new Set(mine.modules.map((m) => m.id));
  const modules: Module[] = [];
  for (const m of mine.modules) {
    const was = base.cards[m.id];
    const theirs = nowById.get(m.id);
    // Unchanged here and changed elsewhere: the newer one. Deleted elsewhere and untouched here: stays deleted.
    if (was !== undefined && fingerprint(m) === was) {
      if (theirs) modules.push(theirs);
      continue;
    }
    modules.push(m);
  }
  // Cards added elsewhere since this page started (not in its base): kept, after the card they followed.
  now.modules.forEach((m, i) => {
    if (mineIds.has(m.id) || base.cards[m.id] !== undefined) return;
    const prev = now.modules.slice(0, i).reverse().find((x) => modules.some((y) => y.id === x.id));
    const at = prev ? modules.findIndex((y) => y.id === prev.id) + 1 : 0;
    modules.splice(at, 0, m);
  });
  const fields = fingerprint(fieldsOf(mine)) === base.fields ? fieldsOf(now) : fieldsOf(mine);
  return { ...fields, id: mine.id, modules } as Lesson;
}

/**
 * Where each old option went when a teacher changed a question's options: by its words if they're still there, else by
 * its place (an option reworded in place), else -1 (removed). null when nothing moved. The same rule sign-up groups use.
 */
export function optionMap(before: string[], after: string[]): number[] | null {
  const key = (s: string) => s.trim();
  const taken = new Set<number>();
  const map = before.map((o) => {
    const j = after.findIndex((x, k) => !taken.has(k) && key(x) === key(o));
    if (j >= 0) taken.add(j);
    return j;
  });
  map.forEach((j, i) => {
    if (j >= 0) return;
    // Reworded where it stood: its place is free and its new words weren't an old option.
    if (i < after.length && !taken.has(i) && !before.some((o) => key(o) === key(after[i]))) { map[i] = i; taken.add(i); }
  });
  return map.every((j, i) => j === i) && before.length === after.length ? null : map;
}

type Prog = Progress;

/**
 * A student's answers are kept by the option's place. When a teacher removes or rewords options after students have
 * answered, each kept answer (and the answer that deals their follow-ups) moves with its option, so a student who
 * chose "The clergy" still has "The clergy", and keeps the cards it dealt. An answer whose option was removed is
 * dropped: they can answer again. When the right answer itself changes (a mistake in the key fixed), each student's
 * first answer is marked again, and the score of a card group it's in follows.
 */
/** What a student had on a card (its questions as they were, and what they wrote), as words to keep (asWas). */
function workAsText(old: Module, p: Prog, only?: string): string {
  const lines: string[] = [];
  for (const q of old.questions ?? []) {
    if (only && q.id !== only) continue;
    const a = p.answers?.[q.id];
    if (a === undefined || a === null || a === "") continue;
    const said = typeof a === "string" ? a : Array.isArray(a) ? (a as number[]).map((i) => q.options?.[i] ?? "").filter(Boolean).join(", ") : typeof a === "number" ? q.options?.[a] ?? "" : JSON.stringify(a);
    if (said) lines.push(`${q.text.trim() || "Question"}\n→ ${said}`);
  }
  const pp = p as Prog & { output?: string; responses?: string[] };
  if (!only && pp.output?.trim()) lines.push(pp.output.trim());
  if (!only) for (const r of pp.responses ?? []) if (r?.trim()) lines.push(r.trim());
  return lines.join("\n\n").slice(0, 12_000);
}
const keepAsWas = (p: Prog, text: string) => { if (text.trim()) p.asWas = [...(p.asWas ?? []), { at: Date.now(), text }].slice(-5); };

export function moveAnswers(before: Module[], after: Module[], progress: Record<string, Record<string, Prog>> | undefined) {
  if (!progress) return;
  // A card made another kind (Choices ↔ Page…): what students had done on it doesn't fit it now. It's kept, to read
  // (asWas), and the card is theirs to do again.
  {
    const old0 = new Map(before.map((m) => [m.id, m]));
    for (const m of after) {
      const old = old0.get(m.id);
      if (!old || m.type === "group" || kindOf(old) === kindOf(m)) continue;
      for (const byCard of Object.values(progress)) {
        const p = byCard?.[m.id] as (Prog & { status?: string; output?: string; responses?: string[]; checkedAt?: number }) | undefined;
        if (!p) continue;
        keepAsWas(p, workAsText(old, p));
        for (const k of ["answers", "results", "first", "dealt", "drafts"] as const) delete (p as unknown as Record<string, unknown>)[k];
        delete p.output; delete p.responses; delete p.score;
        if (p.status === "done") { p.status = "doing"; delete p.checkedAt; }
      }
    }
  }
  const was = new Map(before.map((m) => [m.id, m]));
  /** Cards with a question that's graded now, or isn't any more. */
  const regraded = new Map<string, Module>();
  for (const m of after) {
    const old = was.get(m.id);
    if (!old?.questions || !m.questions) continue;
    for (const q of m.questions) {
      const oq = old.questions.find((x) => x.id === q.id);
      // Made an open answer, or not one any more: what was picked (or written) doesn't answer it now, so it's asked again.
      if (oq && (oq.kind === "open") !== (q.kind === "open")) {
        for (const byCard of Object.values(progress)) {
          const p = byCard?.[m.id] as (Prog & { status?: string; drafts?: Record<string, unknown>; checkedAt?: number }) | undefined;
          if (!p) continue;
          const had = (p.answers as Record<string, unknown> | undefined)?.[q.id] !== undefined;
          // (What they'd answered is kept to read, not lost.)
          if (had) keepAsWas(p as Prog, workAsText(old, p as Prog, q.id));
          for (const k of ["answers", "results", "first", "dealt", "drafts"] as const) delete (p as unknown as Record<string, Record<string, unknown> | undefined>)[k]?.[q.id];
          if (had && p.status === "done") { p.status = "doing"; delete p.checkedAt; }
        }
        continue;
      }
      if (!oq || (q.kind && q.kind !== "choice" && q.kind !== "multi")) continue;
      // Its right answer marked after they'd answered, or taken away: what they picked is right or not now, or neither.
      const was = isFree(old, oq), now = isFree(m, q);
      if (was !== now && !isVote(old, oq) && !isVote(m, q)) for (const byCard of Object.values(progress)) {
        const p = byCard?.[m.id] as Prog | undefined, given = p?.answers?.[q.id];
        if (!p || given === undefined) continue;
        const at = optionMap(oq.options ?? [], q.options ?? []);
        const kept = (!at ? given : Array.isArray(given) ? (given as number[]).map((x) => at[x] ?? -1).filter((x) => x >= 0) : at[given as number] ?? -1) as AnswerValue;
        if (now) delete p.results?.[q.id];
        else { const ok = isCorrect(q, kept); (p.results ??= {})[q.id] = ok; (p.first ??= {})[q.id] = ok; }
        p.score = m.poll ? asked(m).filter((x) => p.results?.[x.id]).length : rightOf(m, p);
        regraded.set(m.id, m);
      }
      const map = optionMap(oq.options ?? [], q.options ?? []);
      if (!map) continue;
      const move = (v: unknown): unknown =>
        Array.isArray(v) ? v.map((x) => (typeof x === "number" ? map[x] ?? -1 : -1)).filter((x) => x >= 0)
        : typeof v === "number" ? map[v] ?? -1 : v;
      for (const byCard of Object.values(progress)) {
        const p = byCard?.[m.id];
        if (!p) continue;
        let dropped = false;
        for (const k of ["answers", "dealt"] as const) {
          const box = p[k] as Record<string, unknown> | undefined;
          if (!box || !(q.id in box)) continue;
          const v = move(box[q.id]);
          if (v === -1 || (Array.isArray(v) && Array.isArray(box[q.id]) && (box[q.id] as unknown[]).length > 0 && v.length === 0)) { delete box[q.id]; if (k === "answers") dropped = true; }
          else box[q.id] = v;
        }
        // Their answer's option is gone: it isn't marked either, the card's score follows, and it's theirs to answer again.
        if (dropped) {
          delete p.results?.[q.id]; delete p.first?.[q.id];
          p.score = m.poll ? asked(m).filter((x) => p.results?.[x.id]).length : rightOf(m, p);
          const pp = p as Prog & { status?: string; checkedAt?: number };
          if (pp.status === "done") { pp.status = "doing"; delete pp.checkedAt; }
          regraded.set(m.id, m);
        }
      }
    }
  }
  // A question added to a card students had finished: it's theirs to answer, so the card isn't finished any more.
  // (Not one they can skip: that doesn't hold a card back.)
  for (const m of after) {
    const old = was.get(m.id);
    if (!old?.questions || m.poll) continue;
    const had = new Set(old.questions.map((q) => q.id));
    if (!asked(m).some((q) => !q.poll && !q.optional && !had.has(q.id))) continue;
    for (const byCard of Object.values(progress)) {
      const p = byCard?.[m.id] as (Prog & { status?: string; checkedAt?: number }) | undefined;
      if (p?.status === "done") { p.status = "doing"; delete p.checkedAt; }
    }
  }
  // Their scores again, and their groups': what's finished has one now, or none.
  if (regraded.size) {
    const parents = parentOf(after);
    for (const byCard of Object.values(progress)) for (const m of regraded.values()) {
      if (!byCard?.[m.id]) continue;
      for (const gid of [m.id, ...groupsAbove(m.id, parents)]) {
        const g = after.find((x) => x.id === gid), gp = byCard[gid];
        if (!g || !gp) continue;
        const sc = scored(g) ? groupScore(g, after, byCard as Record<string, Progress>) : undefined;
        if (sc?.done && sc.pct !== undefined) { (gp.dealt ??= {})[SCORE] = sc.pct; if (g !== m) gp.score = sc.right; }
        else if (gp.dealt) delete gp.dealt[SCORE];
      }
    }
  }
  // The right answer changed: mark each student's first answer again (kept under dealt), and redo group scores.
  const keyOf = (q: NonNullable<Module["questions"]>[number]) => JSON.stringify([q.options, q.answer, q.answerSet, q.kind]);
  const marked = after.filter((m) => {
    const old = was.get(m.id);
    return !m.poll && !!m.questions?.some((q) => { if (q.poll) return false; const oq = old?.questions?.find((x) => x.id === q.id); return !!oq && keyOf(oq) !== keyOf(q); });
  });
  if (!marked.length) return;
  const parents = parentOf(after);
  for (const byCard of Object.values(progress)) {
    if (!byCard) continue;
    let touched = false;
    for (const m of marked) {
      const p = byCard[m.id];
      if (!p) continue;
      const old = was.get(m.id);
      let here = false;
      for (const q of m.questions ?? []) {
        // Only the questions whose right answer changed: an open answer the teacher marked (or one with no right
        // answer) keeps its mark when another question on the card is edited.
        const oq = old?.questions?.find((x) => x.id === q.id);
        if (q.poll || isOpen(q) || isFree(m, q) || !oq || keyOf(oq) === keyOf(q)) continue;
        // What they see (✓ or ✗) and the card's own score: their answer as it stands.
        const now = p.answers?.[q.id] as AnswerValue | undefined;
        if (now !== undefined && p.results && q.id in p.results) { const ok = isCorrect(q, now); if (p.results[q.id] !== ok) { p.results[q.id] = ok; touched = here = true; } }
        // What a bundle's score counts: their first answer, or, once they've had another try, this try's.
        const given = ((p.attempt ?? 1) > 1 ? now : p.dealt?.[q.id]) as AnswerValue | undefined;
        if (!p.first || p.first[q.id] === undefined || given === undefined) continue;
        const right = isCorrect(q, given);
        if (p.first[q.id] !== right) { p.first[q.id] = right; touched = here = true; }
      }
      if (here && p.results) p.score = m.poll ? asked(m).filter((x) => p.results?.[x.id]).length : rightOf(m, p);
    }
    if (!touched) continue;
    for (const gid of new Set(marked.flatMap((m) => [...(scored(m) ? [m.id] : []), ...groupsAbove(m.id, parents)]))) {
      const group = after.find((g) => g.id === gid);
      const gp = byCard[gid];
      if (!group || !gp?.dealt || typeof gp.dealt[SCORE] !== "number") continue;
      const sc = groupScore(group, after, byCard as Record<string, Progress>);
      if (sc.done && sc.pct !== undefined) gp.dealt[SCORE] = sc.pct;
    }
  }
}
