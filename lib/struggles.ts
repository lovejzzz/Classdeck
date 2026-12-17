// Olive v0.1 (N4): where a class struggles, from its own answers. A question most students got wrong the first time
// (with enough of them answering to mean something) is worth a look: its wording, its options, or too much at once.
// Olive offers once to fix it (reword it, or split the card in two), showing the change; nothing changes without a yes.
import { seenProgressOf } from "./anonseen";
import type { Course } from "./types";

export type Struggle = { card: string; cardTitle: string; q: number; text: string; wrong: number; of: number; picked?: string };

/** Questions where at least half the students who answered got it wrong first time (three or more answering). */
export function strugglesIn(c: Course, min = 3): Struggle[] {
  const prog = seenProgressOf(c);
  const real = new Set(c.students.filter((s) => !s.demo).map((s) => s.id));
  // (Demo students' answers count only in a course that has nothing else.)
  const who = real.size ? [...real] : c.students.map((s) => s.id);
  const out: Struggle[] = [];
  for (const m of c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules))) {
    if (m.poll) continue;
    (m.questions ?? []).forEach((q, i) => {
      if (q.poll || q.answer === undefined) return;
      const firsts = who.flatMap((s) => { const p = prog[s]?.[m.id]; const f = p?.first?.[q.id] ?? p?.results?.[q.id]; return f === undefined ? [] : [{ s, right: f, a: p?.answers?.[q.id] }]; });
      const wrong = firsts.filter((x) => !x.right);
      if (firsts.length < min || wrong.length * 2 < firsts.length) return;
      // What the ones who got it wrong picked most (as they have it now: a later try may have changed it).
      const counts = new Map<string, number>();
      for (const x of wrong) if (typeof x.a === "number" && q.options[x.a] !== undefined && x.a !== q.answer) counts.set(q.options[x.a], (counts.get(q.options[x.a]) ?? 0) + 1);
      const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      out.push({ card: m.id, cardTitle: m.title, q: i + 1, text: q.text, wrong: wrong.length, of: firsts.length, picked: top && top[1] >= 2 ? top[0] : undefined });
    });
  }
  return out.sort((a, b) => b.wrong / b.of - a.wrong / a.of);
}

export const sayStruggle = (x: Struggle) => `“${x.cardTitle}” question ${x.q} (“${x.text.slice(0, 120)}”): ${x.wrong} of ${x.of} got it wrong the first time${x.picked ? `, most of them picking “${x.picked}”` : ""}`;

/** For her turn (once per card, ever): what the class struggles with in the course the teacher is in. */
export function struggleLine(c: Course, offered: string[]): { line: string; cards: string[]; titles: { id: string; title: string }[] } | null {
  const fresh = strugglesIn(c).filter((x) => !offered.includes(x.card)).slice(0, 2);
  if (!fresh.length) return null;
  return {
    cards: [...new Set(fresh.map((x) => x.card))],
    titles: [...new Map(fresh.map((x) => [x.card, { id: x.card, title: x.cardTitle }])).values()],
    line: `From the class's own answers in “${c.title}”: ${fresh.map(sayStruggle).join("; ")}. When it fits (not in the middle of something else), say this once, in a sentence, naming the card, and offer to fix it: reword the question or its options, or split the card in two. Show the change and make it only after their yes. Don't bring it up again after this.`,
  };
}
