// Where Olive is on the page while she works (OliveHand's glow), worked out from her steps.

export type LiveStep = { text: string; past?: string; done: boolean; kind?: string; on?: { course?: string; lesson?: string; card?: string; cards?: string[] } };

/** She's lit only on what she's at exactly: a card (or several), or a lesson or course she's changing. Reading round a
 *  lesson or a course never widens her or moves her: she stays where she was (and with nothing lit, nothing lights). */
export function steady(cur: LiveStep["on"] | undefined, next: LiveStep): LiveStep {
  const on = next.on;
  // (A step that's nowhere, thinking or reading her notes, leaves her where she is: no flicker off and back on.)
  if (!on) return cur ? { ...next, on: cur } : next;
  if (on.card || on.cards?.length) return next;
  if (next.kind && next.kind !== "read") return next;
  return { ...next, on: cur };
}

/** The cards a request names by their titles, among those in view ("swap C and D on If your clothes catch fire"): she's
 *  at them from the start, before she's read anything. A title inside a longer one named too counts once (the longer);
 *  short titles (under 6 letters) and a title named by more than one card in view are never taken. */
export function namedCards(words: string, cards: { id: string; title: string }[]): string[] {
  const norm = (x: string) => ` ${x.toLowerCase().replace(/[’']/g, "'").replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;
  const w = norm(words);
  const seen = new Map<string, string[]>();
  for (const c of cards) { const t = norm(c.title); if (t.trim().length >= 6) seen.set(t, [...(seen.get(t) ?? []), c.id]); }
  const named = [...seen.keys()].filter((t) => w.includes(t));
  return named.filter((t) => seen.get(t)!.length === 1 && !named.some((o) => o.length > t.length && o.includes(t.trim()))).map((t) => seen.get(t)![0]);
}
