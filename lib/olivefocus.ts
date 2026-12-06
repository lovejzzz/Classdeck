// Where Olive is on the page while she works (OliveHand's glow), worked out from her steps.

export type LiveStep = { text: string; past?: string; done: boolean; kind?: string; on?: { course?: string; lesson?: string; card?: string; cards?: string[] } };

/** Reading round what she's already at (the lesson or course a card is in) doesn't widen her: she stays on the card.
 *  Only something she does elsewhere, or reads in another lesson, moves her. */
export function steady(cur: LiveStep["on"] | undefined, next: LiveStep): LiveStep {
  const on = next.on;
  if (!cur || !on || !(cur.card || cur.cards?.length) || on.card || on.cards?.length) return next;
  if (next.kind && next.kind !== "read") return next;
  if (on.course && cur.course && on.course !== cur.course) return next;
  if (on.lesson && cur.lesson && on.lesson !== cur.lesson) return next;
  return { ...next, on: cur };
}
