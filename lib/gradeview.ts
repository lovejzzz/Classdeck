import type { CardGrade } from "./types";

/** The most a grade can be on a card: its points, or 100 (a percentage). */
export const gradeMax = (g: CardGrade) => (g.by === "points" ? g.out : 100);

/** A grade as words: "8 / 10" or "85%". */
export function fmtGrade(g: CardGrade, v: number) {
  const n = Math.round(v * 10) / 10;
  return g.by === "points" ? `${n} / ${g.out}` : `${n}%`;
}

/** A grade as a share of the most it can be (0 to 1), for averages across cards graded differently. */
export const gradeShare = (g: CardGrade, v: number) => Math.max(0, Math.min(1, v / gradeMax(g)));

/** A typed grade, or undefined when it isn't one (empty, not a number, out of range). */
export function readGrade(g: CardGrade, raw: unknown): number | undefined {
  if (raw === "" || raw === null || raw === undefined) return undefined;
  const v = Number(raw);
  if (!Number.isFinite(v) || v < 0 || v > gradeMax(g)) return undefined;
  return Math.round(v * 100) / 100;
}
