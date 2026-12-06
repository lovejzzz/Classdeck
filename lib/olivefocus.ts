// Where Olive is on the page while she works (OliveHand's glow), worked out from her steps.

export type LiveStep = { text: string; past?: string; done: boolean; kind?: string; on?: { course?: string; lesson?: string; card?: string; cards?: string[] } };

/** She's lit only on what she's at exactly: a card (or several), or a lesson or course she's changing. Reading round a
 *  lesson or a course never widens her or moves her: she stays where she was (and with nothing lit, nothing lights). */
export function steady(cur: LiveStep["on"] | undefined, next: LiveStep): LiveStep {
  const on = next.on;
  if (!on || on.card || on.cards?.length) return next;
  if (next.kind && next.kind !== "read") return next;
  return { ...next, on: cur };
}
