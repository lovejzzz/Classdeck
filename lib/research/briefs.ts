// Olive v0.2: research briefs, kept with the assistant that made them (the last 30): what was found, each quote with
// where it is and a little around it, and the sources' records (not their texts: those are in sources.db, a cache).
// So a brief can always be opened again, its quotes shown, even if the cache is gone. Said to Olive as a numbered
// list she can relay; shown to the teacher by components/research/Brief.
import type { Assistant } from "../assistants";
import type { Brief } from "./engine";

const KEEP = 30;

/** Kept with her (abstracts left out: they're in the record of a source only while it's being read). */
export function keepBrief(a: Assistant, b: Brief): Brief {
  const slim: Brief = { ...b, sources: b.sources.map(({ abstract: _x, ...s }) => s) }; // eslint-disable-line @typescript-eslint/no-unused-vars
  a.briefs = [...(a.briefs ?? []).filter((x) => x.id !== b.id), slim].slice(-KEEP);
  return slim;
}
export const briefOf = (a: Assistant | undefined, id: string) => a?.briefs?.find((b) => b.id === id);

const CONF: Record<Brief["confidence"], string> = { strong: "strong evidence", moderate: "moderate evidence", weak: "weak evidence", disputed: "researchers disagree", insufficient: "not enough evidence" };

/** The brief as Olive reads it: to tell the teacher in her own words. Sources numbered as the teacher's card shows them. */
export function briefText(b: Brief): string {
  const n = new Map(b.sources.map((s, i) => [s.id, i + 1]));
  const ref = (ids: string[]) => [...new Set(ids.map((id) => n.get(id)).filter(Boolean))].map((k) => `[${k}]`).join("");
  const lines = [
    `Research brief ${b.id} (${b.depth === "deep" ? "a deep search" : "a quick look"}): ${b.answer}`,
    `Confidence: ${CONF[b.confidence]} — ${b.why}`,
    ...b.findings.map((f) => `- ${f.text}${f.who ? ` (${f.who})` : ""} ${ref(f.cites.map((c) => c.source))}\n  “${f.cites[0]?.quote ?? ""}”`),
    ...b.disagreements.map((d) => `Disagreement: ${d.question}\n${d.sides.map((x) => `  · ${x.label}: ${x.text} ${ref(x.cites.map((c) => c.source))}`).join("\n")}`),
    b.forClass ? `Your suggestion for their class (yours, not the sources'): ${b.forClass}` : "",
    b.gaps.length ? `Not covered: ${b.gaps.join(" ")}` : "",
    `Sources:\n${b.sources.map((s, i) => `[${i + 1}] ${s.authors.slice(0, 3).join(", ")}${s.authors.length > 3 ? " et al." : ""} (${s.year ?? "n.d."}). ${s.title}.${s.venue ? ` ${s.venue}.` : ""}${s.retracted ? " RETRACTED: never evidence." : ""}`).join("\n")}`,
    `Searched ${b.searched.where.join(", ")}: ${b.searched.found} found, ${b.searched.read} read (${b.searched.full} in full), ${b.searched.used} used. Every quote above was found word for word in its source; every number is in a quote.`,
  ];
  return lines.filter(Boolean).join("\n");
}
