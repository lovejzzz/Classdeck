// Olive v0.2 (C2): when the teacher says goodbye on a call, she says it back and hangs up herself. The page decides,
// from what the teacher said (the voice model has no way to end a call): only a goodbye at the very end of what they
// said counts, never one they asked her to write or say to someone ("tell the class goodbye"), never a question, never
// "don't hang up". The page then waits for quiet and gives three seconds to keep talking (see VoiceTalk).

const FAREWELL = new RegExp(
  "(?:^|\\b)(?:" + [
    "bye(?:[- ]bye)?", "goodbye", "good ?night", "night night",
    "see (?:you|ya)(?: (?:later|soon|tomorrow|next time|then|around|on \\w+))?",
    "(?:i'?ll )?talk (?:to you |with you )?(?:later|soon|tomorrow|next time|another time)",
    "ttyl", "catch you later", "later", "gotta go", "got to go", "(?:i )?(?:have|need) to (?:go|run)",
    "i'?m (?:done|off|going|out|heading off)(?: now)?(?: for (?:now|today|tonight|the day))?",
    "that'?s (?:all|it|everything)(?: for (?:now|today|tonight))?", "that will be all", "that'?ll be all",
    "we'?re (?:done|good|all set)(?: here)?(?: for (?:now|today))?", "(?:that'?s |i'?m |it'?s )?all (?:set|done|good)(?: (?:now|then|here))?", "(?:you can |please |go ahead and )?hang up(?: now)?",
    "end (?:the )?call", "signing off", "take care", "have a (?:good|nice|great) (?:one|day|night|evening|weekend)",
  ].join("|") + ")$",
);
// Words that only ever trail a goodbye: "bye for now, thanks Olive".
const FILLER = /(?:\s|,)*\b(?:thanks|thank you|thank you so much|olive|then|now|for now|for today|ok|okay|alright|all right|cheers|bye|again|so much|very much|dear)\b$/;
// "Tell the class goodbye", "write 'see you tomorrow'", "a card called Goodbye": words for something else.
const FOR_SOMETHING = /\b(?:say|says|saying|tell|telling|write|writing|wrote|type|text|message|send|add|called|named|titled|title|word|words|card|slide|sign|reply|answer)\b/;
const NOT = /\b(?:don'?t|do not|not|never|no need to|wait)\b/;

/** Said straight out: "hang up", "end the call". No goodbye back to wait for: the call ends. */
export function saysHangUp(said: string): boolean {
  const t = said.toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();
  return isGoodbye(said) && /\b(?:hang up|end (?:the )?call)(?: now)?$/.test(t.replace(/\b(?:please|olive|thanks|thank you|okay|ok|now)\b/g, "").replace(/\s+/g, " ").trim());
}

/** Is this (what the teacher just said) a goodbye that ends the call? */
export function isGoodbye(said: string): boolean {
  // (A word heard cut off, "-bye", is still the word.)
  const t = said.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”"]/g, '"').replace(/(^|\s)[-–—]+(?=\w)/g, "$1").replace(/\s+/g, " ").trim();
  if (!t || t.length > 240) return false;
  // The last thing said: after the last full stop, exclamation, semicolon or dash, and after any "but"/"and also".
  const clauses = t.split(/[.!;…]+|\s[-–—]\s|\bbut\b|\band (?:also|then)\b/).map((x) => x.trim()).filter(Boolean);
  // (A trailing "so", "uh", "okay" on its own says nothing more: what came before it counts.)
  while (clauses.length > 1 && /^(?:so|uh+|um+|okay|ok|well|yeah|and|right|alright)[,\s]*$/.test(clauses.at(-1)!)) clauses.pop();
  const last = clauses.at(-1) ?? "";
  if (/\?\s*$/.test(t) || last.includes("?")) return false;
  if (last.includes('"') || /'[^']*$/.test(last.replace(/\b\w+'\w+\b/g, ""))) return false;
  // The goodbye may follow a comma: "okay, bye", "thanks Olive, that's all".
  const parts = last.split(",").map((x) => x.trim()).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    let p = parts.slice(i).join(" ").trim();
    // (Trailing thanks and names come off, never a goodbye itself: "bye-bye" stays "bye-bye".)
    for (let k = 0; k < 4 && !FAREWELL.test(p) && FILLER.test(p) && p.replace(FILLER, "").trim(); k++) p = p.replace(FILLER, "").trim();
    if (!p) continue;
    if (FAREWELL.test(p)) {
      const before = p.replace(FAREWELL, "");
      if (NOT.test(before) || FOR_SOMETHING.test(before)) return false;
      // Short of words before it: "okay so bye", not "remind me to go over the plan later".
      return before.trim().split(/\s+/).filter(Boolean).length <= 3;
    }
  }
  // Nothing but thanks and a name, after a goodbye earlier in the same breath ("bye! thanks Olive").
  if (/^(?:thanks|thank you)(?: (?:so much|olive|again))*$/.test(last) && clauses.length > 1) return isGoodbye(clauses.slice(0, -1).join(". "));
  return false;
}
