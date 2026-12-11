// Retries (Access → Due: No retries / Retries × n): which cards a student may hand in again, and how many times.
// A card's `attempts` is how many times in all (1 unless set; ANY_TRIES for no limit). Cards an earlier answer dealt
// stay the student's when they hand it in again.
import { asked } from "./grading";
import { keepsVersions } from "./kinds";
import { ANY_TRIES, parentOf, scored, triesFor } from "./branching";
import type { Module } from "./types";

export { ANY_TRIES, triesFor };

/** Can this card be handed in again? A Choices card with questions (not a vote or sign-up), a student's own Page, or a
 *  bundle with a score. A card in a bundle goes with its bundle. */
export function retriable(m: Module, modules: Module[]): boolean {
  if (parentOf(modules).has(m.id)) return false;
  if (m.type === "group") return scored(m);
  if (m.poll || m.signup) return false;
  if (m.type === "practice" && asked(m).length > 0) return true;
  return keepsVersions(m);
}

/** "2 tries", "Any number of tries", "No retries". */
export const triesSaid = (m: Module) => { const n = triesFor(m); return n <= 1 ? "No retries" : n >= ANY_TRIES ? "Any number of tries" : `${n} tries`; };
/** Tries left after `used` (Infinity with no limit). */
export const triesLeft = (m: Module, used: number) => { const n = triesFor(m); return n >= ANY_TRIES ? Infinity : Math.max(0, n - used); };
