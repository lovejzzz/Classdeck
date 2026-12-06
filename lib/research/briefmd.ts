// A research brief as Markdown (for a Word download, lib/docx), and the small facts the brief's look needs: numbered
// sources, a finding's key number, words for the confidence. No server code here: the page uses it.
import type { Brief } from "./engine";
import type { Source } from "./sources";

/** The question as asked, not the search instructions Olive may have added after it: its first sentence. */
export const askedOf = (q: string) => { const m = /^.{12,220}?[?.](?=\s|$)/.exec(q.trim()); return m ? m[0] : q.slice(0, 220); };
export const CONF_WORDS: Record<Brief["confidence"], { label: string; level: number }> = {
  strong: { label: "Strong evidence", level: 3 },
  moderate: { label: "Moderate evidence", level: 2 },
  weak: { label: "Weak evidence", level: 1 },
  disputed: { label: "Researchers disagree", level: 0 },
  insufficient: { label: "Not enough evidence", level: 0 },
};

/** "Agarwal et al. 2021", "Roediger & Karpicke 2006", "Wikipedia". */
export function shortCite(s: Source): string {
  // ("Last, First", as some services give it: the part before the comma.)
  const last = (n: string) => (n.includes(",") ? n.split(",")[0].trim() : n.trim().split(/\s+/).pop() ?? n);
  const who = s.authors.length === 0 ? (s.kind === "encyclopedia" ? "Wikipedia" : s.venue ?? (s.url ? new URL(s.url).hostname.replace(/^www\./, "") : "Source")) : s.authors.length === 1 ? last(s.authors[0]) : s.authors.length === 2 ? `${last(s.authors[0])} & ${last(s.authors[1])}` : `${last(s.authors[0])} et al.`;
  return `${who}${s.year ? ` ${s.year}` : ""}`;
}

/** A source as a reference list has it. */
export function reference(s: Source): string {
  const names = s.authors.length > 6 ? `${s.authors.slice(0, 6).join(", ")}, et al.` : s.authors.join(", ");
  return `${names ? `${names} ` : ""}(${s.year ?? "n.d."}). ${s.title}.${s.venue ? ` *${s.venue}*.` : ""}${s.doi ? ` https://doi.org/${s.doi}` : s.url ? ` ${s.url}` : ""}`;
}

/** The number a finding turns on, as its text says it (a percentage, an effect size, a count), for a big numeral. */
export function keyNumber(text: string): { value: string; rest: string } | null {
  const m = text.match(/(\d+(?:\.\d+)?%(?:\s*(?:to|–|-)\s*\d+(?:\.\d+)?\s?%)?)|((?:g|d|r)\s*=\s*-?\d?\.\d+)/i);
  return m ? { value: m[0].replace(/\s*(to|–|-)\s*/, "–").replace(/\s+%/, "%"), rest: text } : null;
}

export function briefMarkdown(b: Brief): string {
  const n = new Map(b.sources.map((s, i) => [s.id, i + 1]));
  const refs = (ids: string[]) => [...new Set(ids.map((id) => n.get(id)).filter(Boolean))].map((k) => `[${k}]`).join("");
  return [
    `# ${b.question}`,
    `**${b.answer}**`,
    `*${CONF_WORDS[b.confidence].label}.* ${b.why}`,
    b.findings.length ? `## What the research shows\n${b.findings.map((f) => `- ${f.text}${f.who ? ` (${f.who})` : ""} ${refs(f.cites.map((c) => c.source))}\n  > “${f.cites[0]?.quote ?? ""}” (p. ${f.cites[0]?.page ?? "?"})`).join("\n")}` : "",
    ...b.disagreements.map((d) => `## Where researchers disagree\n${d.question}\n${d.sides.map((x) => `- **${x.label}.** ${x.text} ${refs(x.cites.map((c) => c.source))}`).join("\n")}`),
    b.forClass ? `## For your class\n${b.forClass}\n\n*(Olive's suggestion, not the sources'.)*` : "",
    b.gaps.length ? `## What this didn't cover\n${b.gaps.map((g) => `- ${g}`).join("\n")}` : "",
    `## Sources\n${b.sources.map((s, i) => `${i + 1}. ${reference(s)}${s.retracted ? " **Retracted.**" : ""}`).join("\n")}`,
    `---\nSearched ${b.searched.where.join(", ")}; ${b.searched.found} found, ${b.searched.read} read (${b.searched.full} in full), ${b.searched.used} used. Every quote was found word for word in its source, and every number is in a quote.`,
  ].filter(Boolean).join("\n\n");
}

/** Olive v0.2 (T5): the brief's own taste rules, checked by program: each piece within its words, one thing to a page. */
export function tasteFlags(b: Pick<Brief, "answer" | "findings" | "forClass" | "disagreements">): string[] {
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
  const sentences = (s: string) => s.split(/(?<=[.!?])\s+(?=[A-Z])/).filter((x) => x.trim()).length;
  const out: string[] = [];
  if (words(b.answer) > 25) out.push(`the answer is ${words(b.answer)} words (25 at most)`);
  b.findings.forEach((f, i) => { if (words(f.text) > 45) out.push(`finding ${i + 1} is ${words(f.text)} words (45 at most)`); if (sentences(f.text) > 2) out.push(`finding ${i + 1} is ${sentences(f.text)} sentences (2 at most)`); });
  if (b.forClass && words(b.forClass) > 40) out.push(`the suggestion is ${words(b.forClass)} words (40 at most)`);
  b.disagreements.forEach((d, i) => d.sides.forEach((x) => { if (words(x.text) > 40) out.push(`a side of disagreement ${i + 1} is ${words(x.text)} words (40 at most)`); }));
  return out;
}
