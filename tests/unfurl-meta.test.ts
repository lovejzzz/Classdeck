// Link previews read a page's meta tags by a plain scan (lib/unfurlmeta.ts): a page built to make a pattern try it over
// and over can't hold the server up. Pages of the largest size fetched (512 KB) are read in a blink.
//   npx tsx tests/unfurl-meta.test.ts
import { meta, metaTags, titleOf } from "../lib/unfurlmeta";

const rows: [string, boolean, unknown?][] = [];
const page = `<html><head><title>Plants &amp; light</title><meta property="og:title" content="Plants"><meta name="description" content="How plants use light"><meta property='og:image' content='https://x.test/a.png'></head></html>`;
const tags = metaTags(page);
rows.push(["reads og:title", meta(tags, ["og:title"]) === "Plants"]);
rows.push(["reads a description by name", meta(tags, ["og:description", "description"]) === "How plants use light"]);
rows.push(["reads single-quoted attributes", meta(tags, ["og:image"]) === "https://x.test/a.png"]);
rows.push(["reads the <title>", titleOf(page) === "Plants & light", titleOf(page)]);
const size = 512 * 1024;
const traps = {
  "many unclosed <meta": "<meta ".repeat(size / 6),
  "one long <meta, no >": "<meta " + "a".repeat(size),
  "many <meta property= with no end": '<meta property="og:title" x'.repeat(size / 27),
  "many <title with no end": "<title>".repeat(size / 7),
  "attributes without quotes closing": '<meta content="'.repeat(size / 15) + ">",
};
for (const [name, html] of Object.entries(traps)) {
  const t0 = performance.now();
  const t = metaTags(html); meta(t, ["og:title", "twitter:title"]); meta(t, ["description"]); titleOf(html);
  const ms = performance.now() - t0;
  rows.push([`512 KB page (${name}) read in under 150 ms`, ms < 150, Math.round(ms)]);
}
let failed = 0;
for (const [name, ok, detail] of rows) { console.log(ok ? "  ✓" : "  ✗", name, ok || detail === undefined ? "" : JSON.stringify(detail)); if (!ok) failed++; }
console.log(`${rows.length - failed} passed, ${failed} failed`);
if (failed) process.exit(1);
