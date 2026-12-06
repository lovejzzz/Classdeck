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

/**
 * A quote copied nearly right (a word or two dropped or added, never a "not" or a number): the source's own words for
 * it, exactly as the source has them, or null. What's shown is then the source's text, word for word, and it's
 * checked again like any quote.
 */
export function nearQuote(parts: Part[], quote: string): string | null {
  const qw = norm(quote).split(" ").filter(Boolean);
  if (qw.length < 8) return null;
  const risky = (w: string) => /\d/.test(w) || /^(not|no|never|nor|none|neither|without|cannot|n't)$/.test(w) || /n't$/.test(w);
  const texts = [...parts.map((p) => p.text), ...parts.slice(0, -1).map((p, k) => `${p.text} ${parts[k + 1].text}`)];
  for (const raw of texts) {
    const words = [...raw.matchAll(/\S+/g)].map((m) => ({ w: norm(m[0]), at: m.index!, end: m.index! + m[0].length }));
    const head = qw.slice(0, 4).join(" "), tail = qw.slice(-4).join(" ");
    for (let i = 0; i + 4 <= words.length; i++) {
      if (words.slice(i, i + 4).map((x) => x.w).join(" ") !== head) continue;
      for (let len = qw.length - 2; len <= qw.length + 2; len++) {
        const span = words.slice(i, i + len);
        if (span.length !== len || span.slice(-4).map((x) => x.w).join(" ") !== tail) continue;
        // Word-level differences (longest common run), at most two, none of them risky.
        const a = span.map((x) => x.w), b = qw;
        const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
        for (let x = a.length - 1; x >= 0; x--) for (let y = b.length - 1; y >= 0; y--) L[x][y] = a[x] === b[y] ? L[x + 1][y + 1] + 1 : Math.max(L[x + 1][y], L[x][y + 1]);
        const diff: string[] = [];
        let x = 0, y = 0;
        while (x < a.length || y < b.length) {
          if (x < a.length && y < b.length && a[x] === b[y]) { x++; y++; }
          else if (y < b.length && (x >= a.length || L[x][y + 1] >= L[x + 1][y])) diff.push(b[y++]);
          else diff.push(a[x++]);
        }
        if (diff.length === 0 || diff.length > 2 || diff.some(risky)) continue;
        const exact = raw.slice(span[0].at, span[len - 1].end).replace(/\s+/g, " ");
        if (findQuote(parts, exact)) return exact;
      }
    }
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
