import { db, type User } from "./store";
import { getSession, roleOf } from "./auth";

/** The New Year 2027 welcome (components/newyear) comes by itself through January 31, wherever they are: the browser
 *  holds to its own date (NewYearGate); here it's over once it's February everywhere. After that, only from the changelog. */
const OVER = Date.UTC(2027, 1, 1, 12);
/** It was renewed on the evening of December 24: whoever saw it before then is greeted again, as if for the first time.
 *  (What a browser remembers has a new name since then too: KEY in NewYearHost.) */
const SINCE = 1798163912000;
export const sawNewYear = (u: User) => (u.newYear ?? 0) >= SINCE;

/** Whether it's still to come for this account (once each), and whether they're here to learn (its last line differs). */
export function newYearFor(u: User, request: Request, now = Date.now()) {
  const s = getSession(request), d = db();
  const teaches = Object.values(d.courses).some((c) => !c.sample && roleOf(s, c));
  const learns = Object.values(d.courses).some((c) => c.students.some((x) => x.userId === u.id));
  return { due: !sawNewYear(u) && now < OVER, learner: !teaches && (u.firstRole ? u.firstRole === "student" : learns) };
}
