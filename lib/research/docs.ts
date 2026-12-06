// Olive v0.2 (R2, R7): reading a source, and keeping what was read. Full texts live in a database of their own
// (.data/sources.db), read and written by key, never in the site's main store (which is all in memory, and saved and
// backed up whole). It's a cache of what anyone can fetch again (public pages, open papers): not backed up, with a cap
// on its size, oldest out first. A teacher's own link is kept apart under their account and goes when they want.
// What a brief needs to show a quote again (the quote, where it is, a little around it) is kept in the brief itself.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { get } from "./net";
import { dropRepeats, pageText, partsOf, type Part } from "./text";
import { openCopy, type Source } from "./sources";

export type Doc = {
  /** The address it was read from (after redirects). */
  url: string;
  title: string;
  /** Its text, page by page (a PDF's pages, or a web page's page-like parts). */
  parts: Part[];
  /** "pdf" pages are real pages; "page" parts are of a web page. */
  form: "pdf" | "page";
  /** Read in full, or only what was open (an abstract, a paywall's first screen). */
  full: boolean;
  hash: string;
  at: number;
};

const DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), ".data");
const MAX_BYTES = 400_000_000;
const g = globalThis as unknown as { __qhDocs?: DatabaseSync };
function db(): DatabaseSync {
  if (g.__qhDocs) return g.__qhDocs;
  fs.mkdirSync(DIR, { recursive: true });
  const conn = new DatabaseSync(path.join(DIR, "sources.db"));
  conn.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; CREATE TABLE IF NOT EXISTS docs (k TEXT PRIMARY KEY, owner TEXT NOT NULL DEFAULT '', v TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL)");
  return (g.__qhDocs = conn);
}
const keyOf = (url: string, owner = "") => crypto.createHash("sha256").update(`${owner}|${url}`).digest("hex").slice(0, 40);

export function cached(url: string, owner = ""): Doc | null {
  const row = db().prepare("SELECT v FROM docs WHERE k = ?").get(keyOf(url, owner)) as { v: string } | undefined;
  if (!row) return null;
  db().prepare("UPDATE docs SET at = ? WHERE k = ?").run(Date.now(), keyOf(url, owner));
  return JSON.parse(row.v) as Doc;
}
function keep(url: string, doc: Doc, owner = "") {
  const v = JSON.stringify(doc);
  db().prepare("INSERT OR REPLACE INTO docs (k, owner, v, size, at) VALUES (?, ?, ?, ?, ?)").run(keyOf(url, owner), owner, v, v.length, Date.now());
  // Past its size, the least recently read go (a teacher's own links too: they can be read again).
  const total = (db().prepare("SELECT COALESCE(SUM(size), 0) AS n FROM docs").get() as { n: number }).n;
  if (total > MAX_BYTES) db().prepare("DELETE FROM docs WHERE k IN (SELECT k FROM docs ORDER BY at ASC LIMIT 200)").run();
}
/** Everything kept for a teacher (their own links): gone. */
export const forgetOwner = (owner: string) => db().prepare("DELETE FROM docs WHERE owner = ?").run(owner);

async function pdfPages(bytes: Buffer): Promise<string[]> {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { text } = await extractText(pdf, { mergePages: false });
  return (Array.isArray(text) ? text : [String(text)]).map((t) => String(t));
}

export type ReadResult = { ok: true; doc: Doc; cached: boolean } | { ok: false; why: string };

/**
 * Read one source: its legal open copy (a PDF if there is one, else its page), page by page. A DOI is looked up for its
 * open copy first. A scan with no words in it can't be read (v0.2 doesn't read pictures of pages); a paywall's page is
 * read as far as it's open and marked not full.
 */
export async function readSource(what: { url?: string; doi?: string; source?: Source }, owner = ""): Promise<ReadResult> {
  let url = what.source?.open?.pdf ?? what.source?.open?.url ?? what.url;
  const doi = what.doi ?? what.source?.doi;
  if (!url && doi) { const o = await openCopy(doi); url = o?.pdf ?? o?.url ?? `https://doi.org/${doi}`; }
  if (!url) return { ok: false, why: "nothing to read: no address and no open copy" };
  const hit = cached(url, owner);
  if (hit) return { ok: true, doc: hit, cached: true };
  let got;
  try { got = await get(url, { accept: "application/pdf,text/html;q=0.9,*/*;q=0.5" }); }
  catch (e) { return { ok: false, why: e instanceof Error ? e.message : "couldn't be fetched" }; }
  if (got.status === 401 || got.status === 402 || got.status === 403) return { ok: false, why: `the site wouldn't let it be read (${got.status}): probably behind a paywall` };
  if (got.status < 200 || got.status >= 300) return { ok: false, why: `the site answered ${got.status}` };
  const isPdf = /pdf/i.test(got.type) || got.bytes.subarray(0, 5).toString() === "%PDF-";
  let doc: Doc;
  const hash = crypto.createHash("sha256").update(got.bytes).digest("hex").slice(0, 24);
  if (isPdf) {
    let pages: string[];
    try { pages = dropRepeats(await pdfPages(got.bytes)); } catch { return { ok: false, why: "the PDF couldn't be opened" }; }
    const words = pages.join(" ").replace(/\s+/g, " ").trim().length;
    if (words < 200 * Math.max(1, pages.length / 4)) return { ok: false, why: "it's a scan (pictures of pages, no text in it): it can't be read here" };
    doc = { url: got.url, title: what.source?.title ?? "", parts: pages.map((text, i) => ({ n: i + 1, text })), form: "pdf", full: true, hash, at: Date.now() };
  } else {
    const { title, text } = pageText(got.bytes.toString("utf8"));
    if (text.length < 300) return { ok: false, why: "the page has almost no text (it may need a browser, or be behind a sign-in)" };
    // A publisher's page with only the abstract and a way to buy it: read as far as it's open.
    const walled = text.length < 6000 && /(purchase|buy this article|access through your institution|log in to access|subscribe to (read|access)|get access)/i.test(text);
    doc = { url: got.url, title: what.source?.title || title, parts: partsOf(text), form: "page", full: !walled, hash, at: Date.now() };
  }
  keep(url, doc, owner);
  return { ok: true, doc, cached: false };
}
