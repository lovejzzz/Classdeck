// What a teacher's words on a call mean for the page (not for her: she reads them all herself).

/** Asking for something new on the map (a card, a pair, follow-ups): a hologram opens where they point. Not for
 *  removing, moving, renaming or timing what's there, even with the mouse on an empty place. */
export function wantsNew(words: string): boolean {
  const w = words.toLowerCase();
  if (/\b(delete|remove|trash|get rid|take (?:out|away|off)|throw|move|delay|deal|hide|rename|bundle|unbundle|undo|close|open|change|edit|fix|swap|reorder)\b/.test(w)) return false;
  return /\b(add|make|create|put|new|write|draw|build|give|another|insert|place|pair|couple|follow[- ]?ups?|more cards?)\b/.test(w);
}

/** A spoken answer to something waiting for their OK: "yes" does it, "no" leaves it; anything else is neither. A no
 *  anywhere wins ("yes... no, wait"). */
export function okAnswer(words: string): "yes" | "no" | null {
  const w = words.toLowerCase().replace(/[’']/g, "'");
  if (/\b(no|nope|not now|don'?t|do not|wait|hold on|hang on|cancel|stop|never ?mind|leave it|keep (?:it|them))\b/.test(w)) return "no";
  if (/\b(yes|yeah|yep|yup|go ahead|do it|delete (?:it|them)|remove (?:it|them)|please do|confirm(?:ed)?|that'?s right)\b/.test(w)) return "yes";
  // ("Okay" and "sure" alone are a yes; "okay, what's that one?" is not.)
  if (/\b(sure|ok(?:ay)?|correct|right)\b/.test(w) && w.split(/\s+/).filter(Boolean).length <= 3) return "yes";
  return null;
}

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, single: 1, two: 2, pair: 2, couple: 2, both: 2, three: 3, four: 4, five: 5, six: 6 };
/** How many cards they ask for, when they say ("two cards", "a pair", "3 cards", "one text, one quiz"); 1 if not said. */
export function countOf(words: string): number {
  const w = words.toLowerCase();
  const n = Math.max(1, ...[...w.matchAll(/\b(\d|a|an|one|single|two|three|four|five|six|pair|couple)\b(?=\s+(?:of\s+)?(?:\w+\s+){0,2}?(?:cards?|of them)\b)/g)].map((m) => Number(m[1]) || NUM[m[1]] || 1));
  // ("One is text, one is a quiz": as many as the ones named.)
  const ones = (w.match(/\bone (?:is|as|for|of)\b/g) ?? []).length + (w.match(/\b(?:the )?other (?:one )?is\b/g) ?? []).length;
  return Math.max(1, Math.min(6, Math.max(n, ones)));
}
