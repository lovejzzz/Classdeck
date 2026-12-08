// Olive v0.2 (S4): the references in a student's work, checked, for the teacher only (under the feedback draft; never
// sent to the student, never part of the grade). Three outcomes, and never the words "fabricated", "fake" or
// "cheating": "found" (and it matches), "found, with differences" (which), "not found" (where it was looked for, and
// why that doesn't mean it isn't real: scholarly indexes cover books, chapters, older work, government reports and
// other languages poorly). Only the reference lines leave the site, never the student's name or their writing.
import { lookupReference, lookupTitle, recordOf, type Source } from "./sources";

export type RefCheck = { line: string; outcome: "found" | "differs" | "not_found"; note: string; link?: string; /** The record it matched (found, or found with differences). */ record?: Source };

/** The reference lines in a piece of work: under a heading like "References", or lines that look like references. */
export function referencesIn(work: string): string[] {
  const lines = work.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)]|\[\d+\])\s*/, "").trim()).filter(Boolean);
  const head = lines.findIndex((l) => /^(?:references?|works cited|bibliography|sources|reference list|citations)\s*:?$/i.test(l));
  const looksLike = (l: string) => l.length >= 25 && l.length <= 400 && (/\b10\.\d{4,9}\/\S+/.test(l) || (/\(\s*(?:1[6-9]|20)\d{2}[a-z]?\s*\)|\b(?:1[6-9]|20)\d{2}[a-z]?\b\./.test(l) && /^[A-ZÀ-ɏ一-鿿][^\s,]{1,40},?\s/.test(l)));
  const pool = head >= 0 ? lines.slice(head + 1) : lines;
  return [...new Set(pool.filter(looksLike))].slice(0, 12);
}

const words = (s: string) => new Set(s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9一-鿿 ]+/g, " ").split(/\s+/).filter((w) => w.length > 3));
/** How much of a record's title is in the reference (0–1). */
function titleIn(line: string, title: string): number {
  const t = words(title), l = words(line);
  if (!t.size) return 0;
  return [...t].filter((w) => l.has(w)).length / t.size;
}
const surname = (n: string) => (n.includes(",") ? n.split(",")[0] : n.trim().split(/\s+/).pop() ?? n).toLowerCase().normalize("NFKD").replace(/[^a-z]/g, "");

/** One reference, checked against the scholarly records. */
export async function checkReference(line: string): Promise<RefCheck> {
  const doi = /\b(10\.\d{4,9}\/[^\s,;]+?)[.,;]?(?:\s|$)/.exec(line)?.[1]?.toLowerCase();
  const year = /\(\s*((?:1[6-9]|20)\d{2})[a-z]?\s*\)|\b((?:1[6-9]|20)\d{2})[a-z]?\b/.exec(line);
  const y = year ? Number(year[1] ?? year[2]) : undefined;
  let best: { s: Source; fit: number } | null = null;
  if (doi) { const r = await recordOf(doi).catch(() => null); if (r) best = { s: r, fit: Math.max(0.6, titleIn(line, r.title)) }; }
  if (!best) {
    // The line as written, and its title alone (after "(year)." up to the next full stop, or a quoted title).
    const title = /[“"]([^”"]{8,250})[”"]/.exec(line)?.[1] ?? /\(\s*(?:1[6-9]|20)\d{2}[a-z]?\s*\)\.?\s*([^.?!]{8,250}[?!]?)/.exec(line)?.[1];
    const found = (await Promise.all([lookupReference(line).catch(() => [] as Source[]), title ? lookupTitle(title).catch(() => [] as Source[]) : Promise.resolve([] as Source[])])).flat();
    for (const s of found) {
      // (Its title in the line, its authors there, and its year near the line's: the same work, not a later one like it.)
      const fit = titleIn(line, s.title) + (s.authors.some((a) => line.toLowerCase().includes(surname(a)) && surname(a).length > 2) ? 0.25 : 0) + (y && s.year && Math.abs(y - s.year) <= 1 ? 0.1 : 0);
      if (!best || fit > best.fit) best = { s, fit };
    }
  }
  const where = "Crossref and OpenAlex";
  if (!best || best.fit < 0.75) {
    return { line, outcome: "not_found", note: `Not found in ${where}. That doesn't mean it isn't real: they cover books, book chapters, older work, government and organisation reports, and journals in languages other than English poorly, and it may be written differently. Worth asking the student where they found it.` };
  }
  const s = best.s, diffs: string[] = [];
  // The same work, not one like it: its title, and its first author or its year, agree. (A similar title alone is
  // another work, often: a later edition, a report with the same name. Then it's not found, said kindly.)
  const authorOk = !s.authors.length || s.authors.some((x) => surname(x).length > 2 && line.toLowerCase().normalize("NFKD").includes(surname(x)));
  const yearOk = !y || !s.year || Math.abs(y - s.year) <= 1;
  const firstOk = !s.authors[0] || (surname(s.authors[0]).length > 2 && line.toLowerCase().normalize("NFKD").includes(surname(s.authors[0])));
  // (Another first author and another title is another work, whatever its year.)
  if ((((!authorOk || !firstOk) && !yearOk) || (!firstOk && titleIn(line, s.title) < 0.75)) && !doi) {
    return { line, outcome: "not_found", note: `Not found in ${where}: the nearest record, “${s.title}” (${s.year ?? "n.d."}), has another author and year. That doesn't mean it isn't real: books, older work and reports are often missing from these indexes, or listed differently.` };
  }
  if (y && s.year && Math.abs(y - s.year) > 1) diffs.push(`the year is ${y} here and ${s.year} in the record`);
  const first = s.authors[0] ? surname(s.authors[0]) : "";
  if (first && first.length > 2 && !line.toLowerCase().normalize("NFKD").includes(first)) diffs.push(`the record's first author is ${s.authors[0]}`);
  if (titleIn(line, s.title) < 0.75) diffs.push(`the record's title is “${s.title}”`);
  if (doi && s.doi && doi !== s.doi) diffs.push(`the DOI in the record is ${s.doi}`);
  const link = s.doi ? `https://doi.org/${s.doi}` : s.url;
  if (s.retracted) diffs.push("the paper has been retracted");
  return diffs.length
    ? { line, outcome: "differs", note: `Found, with differences: ${diffs.join("; ")}.`, link, record: s }
    : { line, outcome: "found", note: `Found: ${s.title}${s.year ? ` (${s.year})` : ""}${s.venue ? `, ${s.venue}` : ""}.`, link, record: s };
}

/** Every reference in a piece of work, checked (at most 12, two at a time). */
export async function checkReferences(work: string): Promise<RefCheck[]> {
  const lines = referencesIn(work);
  const out: RefCheck[] = [];
  for (let i = 0; i < lines.length; i += 2) out.push(...await Promise.all(lines.slice(i, i + 2).map(checkReference)));
  return out;
}
