// A teacher's comments on a student's page are on the version handed in when they were made (not the live draft, which
// the student keeps changing): each carries that version's short code and when it was handed in. Comments from before
// carry neither and work as they always did.
import { submittedOf } from "./kinds";
import { version } from "./shared";
import type { DocNote, Progress } from "./types";

/** The handed-in version a new comment goes on: the one the teacher had open (`on`, if it's one of theirs), else the
 *  one handed in last. Nothing when nothing has been handed in. */
export function pinOf(m: Parameters<typeof submittedOf>[0], p: Progress | undefined, on?: unknown): { on?: string; onAt?: number } {
  const handed: { output?: string; at?: number }[] = [...(p?.submissions ?? []), submittedOf(m, p)].filter((v) => v.output?.trim() && v.at);
  const pick = (typeof on === "string" && handed.find((v) => version(v.output!) === on)) || handed.at(-1);
  return pick ? { on: version(pick.output!), onAt: pick.at } : {};
}

/** Made on another version than `text` (the one on screen). */
export const elsewhere = (n: DocNote, text: string) => !!n.on && n.on !== version(text);

/** The words to mark in `text`: comments made on it, and older comments with no version (as before). */
export const marksIn = (notes: DocNote[], text: string) =>
  notes.filter((n) => n.quote && !n.replyTo && !elsewhere(n, text)).map((n) => n.quote!);
