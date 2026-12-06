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
