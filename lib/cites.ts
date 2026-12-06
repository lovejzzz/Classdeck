// Olive v0.2, step 0: she doesn't name sources from memory. A reply that cites (an author and a year, "et al.", a DOI, a
// journal) is held against what she actually read this turn (tool results, her files, the teacher's words): a citation
// found in none of them is one she'd be making up (lib/assistants asks her to rewrite it, then takes it out).

export type Cite = { raw: string; author?: string; year?: string; doi?: string };

const NAME = "[A-Z][A-Za-z'’\\-]+";
const PATTERNS: RegExp[] = [
  // (Smith, 2019) · (Smith & Jones, 2019) · (Smith et al., 2019; Lee 2020)
  new RegExp(`\\((?:see\\s+)?(${NAME})(?:\\s+(?:&|and)\\s+${NAME})?(?:\\s+et al\\.?)?,?\\s+((?:19|20)\\d{2})[a-z]?(?:[;,][^)]*)?\\)`, "g"),
  // Smith (2019) · Smith and Jones (2019) · Smith et al. (2019)
  new RegExp(`\\b(${NAME})(?:\\s+(?:&|and)\\s+${NAME})?(?:\\s+et al\\.?)?\\s+\\(((?:19|20)\\d{2})[a-z]?\\)`, "g"),
  // Smith et al., 2019 (no brackets)
  new RegExp(`\\b(${NAME})\\s+et al\\.?,?\\s+((?:19|20)\\d{2})`, "g"),
];
const DOI = /\b(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)?(10\.\d{4,9}\/[^\s"<>)]+)/gi;
const JOURNAL = /\b(Journal of [A-Z][\w ]{2,60}|Review of Educational Research|Psychological Science|Educational Psychology Review|Psychological Bulletin)\b/g;
// Words that look like a name before a year but aren't one ("In 2019", "Since (2019)").
const NOT_NAMES = new Set(["In", "Since", "By", "From", "Until", "Before", "After", "During", "Spring", "Summer", "Fall", "Autumn", "Winter", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December", "Week", "Lesson", "Grade", "Year", "Class", "Term", "Unit", "Chapter"]);

/** The citations in a text. */
export function citesIn(text: string): Cite[] {
  const out: Cite[] = [];
  for (const re of PATTERNS) for (const m of text.matchAll(re)) if (!NOT_NAMES.has(m[1])) out.push({ raw: m[0], author: m[1], year: m[2] });
  for (const m of text.matchAll(DOI)) out.push({ raw: m[0], doi: m[1].replace(/[.,;]+$/, "").toLowerCase() });
  for (const m of text.matchAll(JOURNAL)) out.push({ raw: m[0] });
  return out;
}

/** Citations in `reply` that none of `sources` backs: the author and the year (or the DOI, or the journal's name) seen there. */
export function unbacked(reply: string, sources: string): Cite[] {
  const src = sources.toLowerCase();
  return citesIn(reply).filter((c) => {
    if (c.doi) return !src.includes(c.doi);
    if (c.author && c.year) return !(src.includes(c.author.toLowerCase()) && src.includes(c.year));
    return !src.includes(c.raw.toLowerCase());
  });
}

/** The reply with those citations taken out (brackets and DOIs removed, a name-and-year left as the name's words). */
export function withoutCites(reply: string, gone: Cite[]): string {
  let s = reply;
  for (const c of gone) s = s.split(c.raw).join(c.raw.startsWith("(") || c.doi ? "" : c.author && c.year ? "" : c.raw);
  return s.replace(/\s+([.,;:])/g, "$1").replace(/\(\s*\)/g, "").replace(/ {2,}/g, " ").trim();
}
