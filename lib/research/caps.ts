// Olive v0.2 (R7): how much research a teacher's account does in a day, on their key: a quick look 60 times, a deep
// search or a course fact check 10 times (each also asks first over about $0.50). Past that, she says so and offers
// tomorrow; nothing is spent.
import { save, type User } from "../store";

const LIMITS = { quick: 60, deep: 10 } as const;

/** Count one (and allow it), or say why not. */
export function takeResearch(user: User, kind: keyof typeof LIMITS): string | null {
  const day = new Date().toISOString().slice(0, 10);
  const u = user as User & { researchDay?: { day: string; quick: number; deep: number } };
  if (u.researchDay?.day !== day) u.researchDay = { day, quick: 0, deep: 0 };
  if (u.researchDay[kind] >= LIMITS[kind]) return `That didn't work: today's ${kind === "quick" ? "look-ups" : "deep searches and fact checks"} on your teacher's key are used up (${LIMITS[kind]} a day). Tell them it can be done tomorrow, or answer from what you know, saying you haven't checked sources.`;
  u.researchDay[kind]++;
  save();
  return null;
}
