// Olive v0.2 (R2): text as the research compares it. A quote counts as in its source only if, after the same
// normalising on both sides, it appears there word for word: Unicode forms (ﬁ → fi), a word broken at the end of a line
// put back together, every run of spaces and line breaks one space, curly quotes and dashes made plain, and the lines
// a PDF repeats on most pages (running heads, page numbers) left out. Nothing looser: a quote with one word changed
// isn't in the source.

/** A page or page-like part of a source, and where it is. */
export type Part = { n: number; text: string };

export function norm(s: string): string {
  return s
    .normalize("NFKC")
    .replace(/(\w)-\s*\n\s*(\w)/g, "$1$2") // a word split at a line's end
    .replace(/[‘’‚‛′]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/­/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Lines a PDF repeats on most of its pages (a running head, a journal's name, a page number alone): not the text. */
export function dropRepeats(pages: string[]): string[] {
  if (pages.length < 4) return pages;
  const count = new Map<string, number>();
  const key = (l: string) => l.trim().replace(/\d+/g, "#");
  for (const p of pages) for (const l of new Set(p.split("\n").map(key).filter((x) => x.length > 0 && x.length < 120))) count.set(l, (count.get(l) ?? 0) + 1);
  const repeated = new Set([...count].filter(([, n]) => n >= pages.length * 0.5).map(([l]) => l));
  return pages.map((p) => p.split("\n").filter((l) => !repeated.has(key(l)) && !/^\s*\d{1,4}\s*$/.test(l)).join("\n"));
}

/** Where a quote is in a source, word for word after normalising (its page, and a little around it), or null. */
export function findQuote(parts: Part[], quote: string): { n: number; around: string } | null {
  const q = norm(quote);
  if (q.length < 12) return null;
  for (const p of parts) {
    const t = norm(p.text), i = t.indexOf(q);
    if (i >= 0) return { n: p.n, around: t.slice(Math.max(0, i - 300), i + q.length + 300) };
  }
  // Across a page break.
  for (let k = 0; k + 1 < parts.length; k++) {
    const t = norm(`${parts[k].text} ${parts[k + 1].text}`), i = t.indexOf(q);
    if (i >= 0) return { n: parts[k].n, around: t.slice(Math.max(0, i - 300), i + q.length + 300) };
  }
  return null;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…" };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) => (e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e.toLowerCase()] ?? m));

/** A web page's own words: its article (or main part), without scripts, menus, headers and footers. */
export function pageText(html: string): { title: string; text: string } {
  const title = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim();
  let body = html.replace(/<(script|style|noscript|svg|template|iframe)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ");
  const pick = body.match(/<article[\s\S]*?<\/article>/i)?.[0] ?? body.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? body.match(/<body[\s\S]*?<\/body>/i)?.[0] ?? body;
  body = pick.replace(/<(nav|header|footer|aside|form|button)[\s\S]*?<\/\1>/gi, " ");
  const text = decode(body.replace(/<\/?(p|div|section|h[1-6]|li|tr|br|blockquote|figcaption|dd|dt)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, " "))
    .split("\n").map((l) => l.replace(/[ \t ]+/g, " ").trim()).filter(Boolean).join("\n");
  return { title, text };
}

/** A long page's text in page-like parts (about 3,000 characters, at paragraph breaks), so places can be named. */
export function partsOf(text: string, size = 3000): Part[] {
  const out: Part[] = [];
  let cur = "";
  for (const para of text.split(/\n+/)) {
    if (cur && cur.length + para.length > size) { out.push({ n: out.length + 1, text: cur }); cur = ""; }
    cur += (cur ? "\n" : "") + para;
  }
  if (cur) out.push({ n: out.length + 1, text: cur });
  return out;
}
