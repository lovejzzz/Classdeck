// What finishing a lesson or a week opens. A lesson or week that leads to another is finished by a student when every
// required card they have in it is done; that's kept (progress, under its id), so a card added later doesn't close what
// it opened. While it has new cards on Hold it isn't finished: there's more to come.
import { flowsOf, treeView, unitsIn } from "./branching";
import { isFinished } from "./grading";
import { visibleModules } from "./profile";
import { db } from "./store";
import type { Course } from "./types";

/** Keep what this student has finished. Returns the lessons and weeks that opened for them now. */
export function markFinished(course: Course, studentId: string): string[] {
  const from = new Set(flowsOf(course.weeks).map((w) => w.from));
  if (!from.size) return [];
  const all = (db().progress[course.id] ??= {});
  const mine = () => all[studentId] ?? {};
  const todo = [...unitsIn(course.weeks).values()].filter((u) => from.has(u.id) && mine()[u.id]?.status !== "done");
  if (!todo.length) return [];
  const live = new Set(course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => m.id))));
  const waiting = new Set((db().held[course.id] ?? []).flatMap((h) => Object.entries(h.cards).filter(([id, c]) => c.now && !live.has(id)).map(([, c]) => c.lesson)));
  const chosen = db().choices[course.id]?.[studentId] ?? {};
  const was = treeView(course.weeks, mine()).dealt;
  let marked = false;
  // One finished week can open the next, which may be finished already (a student who had begun it).
  for (let grew = true; grew; ) {
    grew = false;
    const tree = treeView(course.weeks, mine());
    for (const u of todo) {
      if (mine()[u.id]?.status === "done" || u.lessons.some((id) => waiting.has(id))) continue;
      const closed = [u.id, u.week].some((id) => (tree.own?.has(id) || course.weeks.some((w) => (w.id === id && w.off) || w.lessons.some((l) => l.id === id && l.off))) && !tree.dealt.has(id));
      if (closed) continue;
      let any = false;
      const slots = new Map<string, boolean>();
      for (const w of course.weeks) for (const l of w.lessons) if (u.lessons.includes(l.id))
        for (const m of visibleModules(l, studentId, chosen, tree, course)) {
          any = true;
          if (m.optional) continue;
          // Of a choice of versions, one is enough.
          const key = m.choice ? `slot ${m.choice.slot}` : m.id;
          slots.set(key, !!slots.get(key) || isFinished(m, mine()[m.id]));
        }
      if (!any || ![...slots.values()].every(Boolean)) continue;
      (all[studentId] ??= {})[u.id] = { status: "done", updatedAt: Date.now() };
      marked = grew = true;
    }
  }
  if (!marked) return [];
  const units = unitsIn(course.weeks);
  return [...treeView(course.weeks, mine()).dealt].filter((id) => !was.has(id) && units.has(id));
}
