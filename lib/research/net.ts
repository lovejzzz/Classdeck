// Olive v0.2: every request the research makes goes out here. The pages and files themselves go through safeGet
// (lib/connectors/safety: public https only, each redirect hop checked, the checked address used); the scholarly
// services' JSON too. One place also lets the research eval (tests/research-eval.mts) record what was fetched once
// and play it back afterwards, so its scores can be compared run to run without touching the network:
//   QH_RESEARCH_RECORD=<dir>  fetch, and keep every answer in <dir>
//   QH_RESEARCH_REPLAY=<dir>  never fetch: answers come from <dir>; one that isn't there counts as not found (`misses`)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { safeGet } from "../connectors/safety";
import { ConnectorError } from "../connectors/types";

/** The site's contact for scholarly services (D2: a site address, never a teacher's). */
export const CONTACT = process.env.QH_RESEARCH_CONTACT || "research@questhand.com";
export const UA = `Questhand/1.0 (+https://questhand.com; mailto:${CONTACT})`;

export type Fetched = { url: string; status: number; type: string; bytes: Buffer };

type NetState = { misses: string[]; fetched: string[]; last: Map<string, number> };
const g = globalThis as unknown as { __qhNet?: NetState };
const state: NetState = (g.__qhNet ??= { misses: [], fetched: [], last: new Map() });
/** For the eval: what wasn't in the recording, and what was fetched for real. */
/** Puts a made-up page into a recording (the eval's injection pages): it's played back as if fetched. */
export function plant(dir: string, url: string, html: string) {
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, keyOf(url));
  fs.writeFileSync(f + ".json", JSON.stringify({ url, status: 200, type: "text/html", asked: url }));
  fs.writeFileSync(f + ".bin.gz", zlib.gzipSync(html));
}
export const netLog = () => state;
export const resetNetLog = () => { state.misses = []; state.fetched = []; };

const keyOf = (url: string) => crypto.createHash("sha256").update(url).digest("hex").slice(0, 32);

/** At most one request a second to each service, so none of them is leaned on. */
async function politely(url: string) {
  const host = new URL(url).hostname;
  const wait = (state.last.get(host) ?? 0) + 1000 - Date.now();
  state.last.set(host, Math.max(Date.now(), (state.last.get(host) ?? 0) + 1000));
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

/** A URL's answer: recorded or played back when the eval asks, otherwise fetched (safely). */
export async function get(url: string, opts: { maxBytes?: number; accept?: string; timeoutMs?: number } = {}): Promise<Fetched> {
  const replay = process.env.QH_RESEARCH_REPLAY, record = process.env.QH_RESEARCH_RECORD;
  if (replay) {
    const f = path.join(replay, keyOf(url));
    if (!fs.existsSync(f + ".json")) { state.misses.push(url); throw new ConnectorError("not_found", "Not in the recording"); }
    const meta = JSON.parse(fs.readFileSync(f + ".json", "utf8")) as Omit<Fetched, "bytes">;
    if (process.env.QH_TAPE_LOG) fs.appendFileSync(process.env.QH_TAPE_LOG, f + "\n");
    return { ...meta, bytes: body(f) };
  }
  // (Recording fills gaps: what's recorded already, such as a page made for the eval, is played back.)
  if (record) {
    const f = path.join(record, keyOf(url));
    if (fs.existsSync(f + ".json")) return { ...(JSON.parse(fs.readFileSync(f + ".json", "utf8")) as Omit<Fetched, "bytes">), bytes: body(f) };
  }
  await politely(url);
  const got = await safeGet(url, { maxBytes: opts.maxBytes ?? 25_000_000, accept: opts.accept, timeoutMs: opts.timeoutMs ?? 30_000, userAgent: UA });
  state.fetched.push(url);
  if (record) {
    fs.mkdirSync(record, { recursive: true });
    const f = path.join(record, keyOf(url));
    fs.writeFileSync(f + ".json", JSON.stringify({ url: got.url, status: got.status, type: got.type, asked: url }));
    fs.writeFileSync(f + ".bin.gz", zlib.gzipSync(got.bytes));
  }
  return got;
}

/** How many asks a service turned away (too many at once, or down): a "not found" counted after one may only mean that. */
const busy: { n: number } = ((globalThis as { __qhBusy?: { n: number } }).__qhBusy ??= { n: 0 });
export const busyCount = () => busy.n;
/** A service's JSON answer, or null when it has none (not there, an error). */
export async function getJson<T = unknown>(url: string): Promise<T | null> {
  try {
    let r = await get(url, { maxBytes: 5_000_000, accept: "application/json", timeoutMs: 20_000 });
    // Too many at once (a service's limit): once more, after a pause.
    if (r.status === 429 && !process.env.QH_RESEARCH_REPLAY) { await new Promise((x) => setTimeout(x, 2500)); r = await get(url, { maxBytes: 5_000_000, accept: "application/json", timeoutMs: 20_000 }); }
    if (r.status < 200 || r.status >= 300) { if (r.status === 429 || r.status >= 500) busy.n++; return null; }
    return JSON.parse(r.bytes.toString("utf8")) as T;
  } catch { return null; }
}

/** A recorded body: kept gzipped (.bin.gz); an older recording's plain .bin still reads. */
function body(f: string): Buffer {
  return fs.existsSync(f + ".bin.gz") ? zlib.gunzipSync(fs.readFileSync(f + ".bin.gz")) : fs.readFileSync(f + ".bin");
}
