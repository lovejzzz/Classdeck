// A Markdown file as a Word document (.docx), made here with no library: headings, paragraphs, bullet and numbered
// lists, bold, italic and code, tables, and (for slides) a new page for each slide. A .docx is a zip of a few XML files;
// these are stored uncompressed, which Word reads as well as any.

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Text with **bold**, *italic* and `code`, as Word runs (size in half-points). */
function runs(text: string, size?: number, bold = false): string {
  const out: string[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g;
  let last = 0;
  const run = (t: string, b: boolean, i: boolean, code: boolean) => {
    if (!t) return;
    const pr = [b ? "<w:b/>" : "", i ? "<w:i/>" : "", code ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>' : "", size ? `<w:sz w:val="${size}"/>` : ""].join("");
    out.push(`<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`);
  };
  for (const m of text.matchAll(re)) {
    run(text.slice(last, m.index), bold, false, false);
    const tok = m[0];
    if (tok.startsWith("**")) run(tok.slice(2, -2), true, false, false);
    else if (tok.startsWith("`")) run(tok.slice(1, -1), bold, false, true);
    else run(tok.slice(1, -1), bold, true, false);
    last = (m.index ?? 0) + tok.length;
  }
  run(text.slice(last), bold, false, false);
  return out.join("");
}
const para = (inner: string, opts: { indent?: number; after?: number; pageBreakBefore?: boolean } = {}) =>
  `<w:p><w:pPr>${opts.pageBreakBefore ? "<w:pageBreakBefore/>" : ""}<w:spacing w:after="${opts.after ?? 120}"/>${opts.indent ? `<w:ind w:left="${opts.indent}" w:hanging="280"/>` : ""}</w:pPr>${inner}</w:p>`;

function table(rows: string[][]): string {
  const cols = Math.max(...rows.map((r) => r.length));
  const border = '<w:top w:val="single" w:sz="4" w:color="BBBBBB"/><w:left w:val="single" w:sz="4" w:color="BBBBBB"/><w:bottom w:val="single" w:sz="4" w:color="BBBBBB"/><w:right w:val="single" w:sz="4" w:color="BBBBBB"/><w:insideH w:val="single" w:sz="4" w:color="BBBBBB"/><w:insideV w:val="single" w:sz="4" w:color="BBBBBB"/>';
  const tr = (r: string[], head: boolean) => `<w:tr>${Array.from({ length: cols }, (_, i) => `<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>${para(runs((r[i] ?? "").trim(), undefined, head), { after: 40 })}</w:tc>`).join("")}</w:tr>`;
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${border}</w:tblBorders></w:tblPr>${rows.map((r, i) => tr(r, i === 0)).join("")}</w:tbl>${para("")}`;
}

/** The document's body, from Markdown. Slides: each "---" starts a new page. */
export function markdownToWordXml(md: string, slides = false): string {
  const lines = md.replace(/\r/g, "").split("\n");
  const out: string[] = [];
  let tableRows: string[][] = [];
  let breakNext = false;
  const flush = () => { if (tableRows.length) { out.push(table(tableRows)); tableRows = []; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const cells = line.trim().slice(1, -1).split("|");
      if (!cells.every((c) => /^\s*:?-{2,}:?\s*$/.test(c))) tableRows.push(cells);
      continue;
    }
    flush();
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { if (slides) breakNext = true; else out.push(para('<w:r><w:t xml:space="preserve"> </w:t></w:r>', { after: 240 })); continue; }
    if (!line.trim()) continue;
    const pb = breakNext; breakNext = false;
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) { const size = [0, 36, 30, 26, 24][h[1].length]; out.push(para(runs(h[2], size, true), { after: 160, pageBreakBefore: pb })); continue; }
    const b = line.match(/^(\s*)[-*•]\s+(.*)$/);
    if (b) { out.push(para(runs(`•  ${b[2]}`), { indent: 360 + Math.min(3, Math.floor(b[1].length / 2)) * 360, after: 60, pageBreakBefore: pb })); continue; }
    const n = line.match(/^(\s*)(\d+)[.)]\s+(.*)$/);
    if (n) { out.push(para(runs(`${n[2]}.  ${n[3]}`), { indent: 360 + Math.min(3, Math.floor(n[1].length / 2)) * 360, after: 60, pageBreakBefore: pb })); continue; }
    const q = line.match(/^>\s?(.*)$/);
    if (q) { out.push(para(`<w:r><w:rPr><w:i/></w:rPr><w:t xml:space="preserve">${esc(q[1])}</w:t></w:r>`, { indent: 560, pageBreakBefore: pb })); continue; }
    out.push(para(runs(line), { pageBreakBefore: pb }));
  }
  flush();
  return out.join("");
}

// —— A zip, stored (no compression) ——
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(8, 0, true);
    local.setUint32(14, crc, true); local.setUint32(18, size, true); local.setUint32(22, size, true); local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true); c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + size;
  }
  const cSize = central.reduce((n, x) => n + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, x) => n + x.length, 0));
  let at = 0; for (const x of all) { out.set(x, at); at += x.length; }
  return out;
}

/** A .docx file from Markdown (slides: a page each). */
export function markdownToDocx(md: string, slides = false): Uint8Array {
  const enc = new TextEncoder();
  const page = slides ? '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>' : '<w:pgSz w:w="11906" w:h="16838"/>';
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${markdownToWordXml(md, slides)}<w:sectPr>${page}<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return zip([
    { name: "[Content_Types].xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>') },
    { name: "_rels/.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>') },
    { name: "word/document.xml", data: enc.encode(doc) },
  ]);
}
