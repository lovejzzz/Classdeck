// A course's conversations between its teacher and each student (and the teacher's reminders), kept in one list.

/**
 * Reminders and messages share one list per course: what’s kept is the newest 2000 of each student's conversation, never
 * one conversation's (or one reminder to the class's) pushing out another's.
 */
export function trimTalk(list: { studentId: string }[]) {
  const seen = new Map<string, number>();
  const keep = new Set<number>();
  for (let i = list.length - 1; i >= 0; i--) { const n = (seen.get(list[i].studentId) ?? 0) + 1; seen.set(list[i].studentId, n); if (n <= 2000) keep.add(i); }
  if (keep.size === list.length) return;
  const kept = list.filter((_, i) => keep.has(i));
  list.splice(0, list.length, ...kept);
}
