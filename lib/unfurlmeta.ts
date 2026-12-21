// Reading a page's title and meta tags for a link preview (app/api/unfurl).

export function decode(s: string) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}

/**
 * A page's meta tags, found by a plain scan (never a pattern that can try a long page over and over: a page made to
 * trip one could hold up the whole server for seconds). Each tag's name (property or name) and content.
 */
export function metaTags(html: string): { key: string; content: string }[] {
  const low = html.toLowerCase(), out: { key: string; content: string }[] = [];
  let i = 0;
  while (out.length < 400 && (i = low.indexOf("<meta", i)) !== -1) {
    const j = low.indexOf(">", i);
    if (j === -1) break;
    const tag = html.slice(i, Math.min(j + 1, i + 4000));
    i = j + 1;
    const key = /\b(?:property|name)\s*=\s*["']([^"']{1,80})["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /\bcontent\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
    if (key && content) out.push({ key, content });
  }
  return out;
}

export function meta(tags: { key: string; content: string }[], keys: string[]) {
  for (const k of keys) {
    const content = tags.find((t) => t.key === k)?.content;
    if (content) return decode(content);
  }
  return "";
}

/** The page's <title>, by a plain scan too. */
export function titleOf(html: string): string {
  const low = html.toLowerCase(), i = low.indexOf("<title");
  if (i === -1) return "";
  const open = low.indexOf(">", i), close = open === -1 ? -1 : low.indexOf("</title", open);
  return open === -1 || close === -1 ? "" : decode(html.slice(open + 1, Math.min(close, open + 1 + 2000)).replace(/<[^>]*>/g, ""));
}

