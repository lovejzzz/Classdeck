// The server's side of lib/anonpoll: progress as the teacher may read it, from the store.
import { hideVotes } from "./anonpoll";
import { db } from "./store";
import type { Course, ProgressMap } from "./types";

/** A course's progress as its teacher (and their assistant) may read it: hideVotes on the stored progress. */
export const seenProgressOf = (c: Course): ProgressMap => hideVotes(c, db().progress[c.id] ?? {});
