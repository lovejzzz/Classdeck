// Reading a .docx (lib/docimport.ts): a small file that unpacks to a huge one stops early, with a plain message, in a
// moment and without the memory; an ordinary .docx still reads.
//   npx tsx tests/docimport-bomb.test.ts
import zlib from "zlib";
import { readOutline, unzip } from "../lib/docimport";

/** A .zip of these files (deflated), built by hand. */
function zip(files: Record<string, Buffer>): Buffer {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let off = 0;
  for (const [name, data] of Object.entries(files)) {
    const comp = zlib.deflateRawSync(data, { level: 9 }), nm = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nm, comp); centrals.push(ch, nm); off += 30 + nm.length + comp.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 8); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const rows: [string, boolean, unknown?][] = [];
const doc = (body: string) => Buffer.from(`<w:document><w:body>${body}</w:body></w:document>`);
const plain = zip({ "word/document.xml": doc(`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Week 1</w:t></w:r></w:p><w:p><w:r><w:t>Plants need light.</w:t></w:r></w:p>`) });
rows.push(["an ordinary .docx still reads", readOutline(plain, "plan.docx").some((l) => l.text === "Week 1")]);
// 200 MB of the same letter in the body, and a huge picture beside it.
const bomb = zip({ "word/document.xml": Buffer.alloc(200 * 1024 * 1024, 0x61), "word/media/huge.bin": Buffer.alloc(150 * 1024 * 1024, 0) });
rows.push(["set up: the bomb is small", bomb.length < 1024 * 1024, bomb.length]);
const t0 = performance.now(), m0 = process.memoryUsage().rss;
let err = "";
try { readOutline(bomb, "plan.docx"); } catch (e) { err = (e as Error).message; }
const ms = performance.now() - t0, grew = (process.memoryUsage().rss - m0) / 1024 / 1024;
rows.push(["a .docx that unpacks to 200 MB stops with a plain message", /unpacks to far more/.test(err), err]);
rows.push(["…quickly, without unpacking it all", ms < 1500 && grew < 120, { ms: Math.round(ms), mb: Math.round(grew) }]);
let all = "";
try { unzip(bomb); } catch (e) { all = (e as Error).message; }
rows.push(["unzip of everything is capped too", /unpacks to far more/.test(all), all]);
// A small file of paragraphs that never close (or runs that never close): read in a blink, not seconds.
for (const [name, body] of [["unclosed paragraphs", "<w:p ".repeat(200_000)], ["a paragraph of unclosed runs", "<w:p>" + "<w:t".repeat(200_000) + "</w:p>"], ["runs with no end", "<w:p>" + "<w:t>x".repeat(150_000) + "</w:p>"], ["a run full of tags that never close", "<w:p><w:t>" + "<".repeat(1_000_000) + "</w:t></w:p>"], ["runs full of closed tags", "<w:p><w:t>" + "<i>".repeat(300_000) + "</w:t></w:p>"]] as const) {
  const f = zip({ "word/document.xml": doc(body) });
  const t = performance.now();
  try { readOutline(f, "plan.docx"); } catch { /* fine: it just has to be quick */ }
  const ms = performance.now() - t;
  rows.push([`${Math.round(body.length / 1024)} KB of ${name} (a ${f.length} byte file) read in under 300 ms`, ms < 300, Math.round(ms)]);
}
const runs = zip({ "word/document.xml": doc(`<w:p><w:r><w:t xml:space="preserve">Plants </w:t></w:r><w:r><w:tab/><w:t>need</w:t><w:t/></w:r><w:r><w:t> light.</w:t></w:r></w:p>`) });
rows.push(["its words are read as before (runs joined, tabs and empty runs skipped)", readOutline(runs, "plan.docx")[0]?.text === "Plants need light.", readOutline(runs, "plan.docx")]);
const inner = zip({ "word/document.xml": doc(`<w:p><w:r><w:t>Read <i>two</i> pages, 3 &lt; 4.</w:t></w:r></w:p>`) });
rows.push(["tags inside a run are left out, its words kept", readOutline(inner, "plan.docx")[0]?.text === "Read two pages, 3 < 4.", readOutline(inner, "plan.docx")]);
let failed = 0;
for (const [name, ok, detail] of rows) { console.log(ok ? "  ✓" : "  ✗", name, ok || detail === undefined ? "" : JSON.stringify(detail)); if (!ok) failed++; }
console.log(`${rows.length - failed} passed, ${failed} failed`);
if (failed) process.exit(1);
