// Packing a course as a Common Cartridge (lib/cartridge.ts), in the background. The package is written to disk as it
// goes (lib/zip.ts ZipWriter), uploads streamed in a chunk at a time, so a course full of video neither fills memory
// nor holds up everyone else's requests. Most courses are done in a moment and the browser just downloads them; one
// that takes longer than WAIT is finished in the background, and the teacher gets a download link in their Inbox
// (from Olive), private to them, for 7 days.
//   app/api/course/[courseId]/export/route.ts          POST starts a job (or asks first, over 2 GB); GET the old way
//   app/api/course/[courseId]/export/[job]/route.ts    how it's going
//   app/api/course/[courseId]/export/[job]/file/route.ts  the package, for the teacher who asked
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { db, save } from "./store";
import { presignGet, r2Ready, sizeOf } from "./blob";
import { kindOf, UPLOAD_DIR } from "./uploads";
import { planCartridge, uploadsIn, type CartridgePlan, type CartridgeReport } from "./cartridge";
import { ZipWriter } from "./zip";
import type { Course } from "./types";

export const EXPORT_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "exports");
/** How long the browser waits for a package before it goes on in the background (and to the Inbox). */
export const WAIT = 8000;
/** Over this many bytes of files, the teacher is asked whether to pack the videos in or link to them. */
export const ASK_OVER = 2 * 1024 ** 3;
const DAY = 24 * 3600_000;
/** An Inbox link lasts a week; a package the browser downloaded at once, an hour (in case it's asked for again). */
const KEEP = 7 * DAY, KEEP_DIRECT = 3600_000;

export type Media = "pack" | "link";
type Saved = { id: string; owner: string; courseId: string; title: string; filename: string; bytes: number; report: CartridgeReport; keepUntil: number };
export type Job = Partial<Saved> & {
  id: string; owner: string; userId?: string; courseId: string; title: string; filename: string; media: Media; origin: string;
  started: number; state: "packing" | "ready" | "failed"; error?: string;
};

const g = globalThis as unknown as { __qhExports?: Map<string, Job>; __qhExportSweep?: ReturnType<typeof setInterval>; __qhExportRunning?: number; __qhExportQueue?: (() => void)[] };
const jobs = (g.__qhExports ??= new Map());

/** Who a job is for: the signed-in account, else (a demo visitor) the session itself, else anyone on the demo course. */
export const ownerOf = (s: { userId?: string; key: string } | null) => (s?.userId ? `u:${s.userId}` : s ? `s:${s.key}` : "anyone");
const validId = (id: string) => /^[a-z0-9]{20}$/.test(id);
const fileOf = (id: string) => path.join(EXPORT_DIR, `${id}.imscc`);
const metaOf = (id: string) => path.join(EXPORT_DIR, `${id}.json`);

/** A size people read: 48 MB, 3.4 GB. */
export function fmtSize(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1).replace(/\.0$/, "")} GB`;
  if (bytes >= 1024 ** 2) return `${Math.max(1, Math.round(bytes / 1024 ** 2))} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** A job by id: one this server is working on, else a finished one kept on disk (null once it's gone). */
export function findJob(id: string): Job | null {
  if (!validId(id)) return null;
  const j = jobs.get(id);
  if (j) return j;
  try {
    const s = JSON.parse(fs.readFileSync(metaOf(id), "utf8")) as Saved;
    if (s.keepUntil < Date.now() || !fs.existsSync(fileOf(id))) return null;
    return { ...s, media: "pack", origin: "", started: 0, state: "ready" };
  } catch { return null; }
}

/** Whether it's still packing after the browser stopped waiting (then it goes to the Inbox). A demo visitor has none. */
export const inBackground = (j: Job) => !!j.userId && Date.now() - j.started > WAIT;

/** The package's bytes, to send. */
export const packageStream = (j: Job) => Readable.toWeb(fs.createReadStream(fileOf(j.id))) as ReadableStream<Uint8Array>;

/** The finished package, as a download. */
export function sendPackage(j: Job) {
  const r = j.report;
  return new Response(packageStream(j), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${j.filename}"`,
      ...(j.bytes ? { "Content-Length": String(j.bytes) } : {}),
      "Cache-Control": "private, no-store",
      // (How it went, for a test or a tool: what each card became, and files that couldn't be packed.)
      ...(r ? { "X-Cartridge": encodeURIComponent(JSON.stringify({ cards: r.cards, files: r.files, missing: r.missingFiles.length, linked: r.linked ?? 0 })) } : {}),
    },
  });
}

/** What's in a course's files, before packing: each upload's size (null: it can't be had), and the totals. */
export type Sizes = { of: Map<string, number | null>; total: number; media: number; video: boolean };
export async function sizesOf(course: Course, testBytes = 0): Promise<Sizes> {
  const names = [...new Set(uploadsIn(course))];
  const of = new Map<string, number | null>();
  // (A few at a time: online each is a HEAD request to the bucket.)
  for (let i = 0; i < names.length; i += 8) {
    await Promise.all(names.slice(i, i + 8).map(async (n) => { of.set(n, await sizeOfUpload(n)); }));
  }
  let total = 0, media = 0, video = false;
  for (const [n, size] of of) {
    if (size == null) continue;
    total += size;
    const k = kindOf(n.split(".").pop() ?? "");
    if (k === "video" || k === "audio") { media += size; if (k === "video") video = true; }
  }
  // (Tests: a pretend video this big, to see the question without uploading gigabytes. Never on the live site.)
  if (testBytes > 0 && process.env.NODE_ENV !== "production") { total += testBytes; media += testBytes; video = true; }
  return { of, total, media, video };
}

/** The question to ask before packing this much, or null when there's nothing to ask. */
export function askFirst(s: Sizes) {
  if (s.total <= ASK_OVER || !s.media) return null;
  return { title: `This course has ${fmtSize(s.media)} of ${s.video ? "video" : "recordings"}`, body: "That’s more than most platforms take in one file.",
    link: `Link to the ${s.video ? "videos" : "recordings"} (${fmtSize(s.total - s.media + 200 * 1024)})`, pack: `Pack them in (${fmtSize(s.total)})` };
}

async function sizeOfUpload(name: string): Promise<number | null> {
  try { return (await fsp.stat(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, name))).size; } catch { /* not on disk */ }
  if (!r2Ready()) return null;
  const kept = db().uploads[name]?.size;
  try {
    const n = await Promise.race([sizeOf(name), new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), 15_000))]);
    return n;
  } catch {
    // (The bucket didn't answer in time: the size Questhand kept when it was uploaded.)
    return kept ?? null;
  }
}

/** An upload's bytes, a chunk at a time: from this computer's disk, else from the bucket (given up on if it stalls). */
async function* readUpload(name: string): AsyncGenerator<Uint8Array> {
  const file = path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, name);
  if (fs.existsSync(file)) { yield* fs.createReadStream(file, { highWaterMark: 1 << 20 }); return; }
  if (!r2Ready()) throw new Error(`a file (${name}) isn’t there any more`);
  yield* fetchChunks(await presignGet(name), name);
}

/**
 * A file at an address, a chunk at a time. Given up on if it doesn't start answering in `start` ms, or stalls for
 * `stall` ms between chunks (so a slow big video is fine, a stuck one isn't).
 */
export async function* fetchChunks(url: string, name: string, start = 30_000, stall = 60_000): AsyncGenerator<Uint8Array> {
  const ac = new AbortController();
  const stop = () => ac.abort(new Error("the file store stopped answering"));
  let timer = setTimeout(stop, start);
  try {
    const r = await fetch(url, { signal: ac.signal, cache: "no-store" });
    if (!r.ok || !r.body) throw new Error(`a file (${name}) couldn’t be fetched (${r.status})`);
    for await (const chunk of r.body as unknown as AsyncIterable<Uint8Array>) {
      clearTimeout(timer);
      timer = setTimeout(stop, stall);
      yield chunk;
    }
  } finally { clearTimeout(timer); ac.abort(); }
}

/** Two packings at a time on this server; more wait their turn. */
async function slot(): Promise<() => void> {
  g.__qhExportRunning ??= 0;
  const queue = (g.__qhExportQueue ??= []);
  if (g.__qhExportRunning >= 2) await new Promise<void>((go) => queue.push(go));
  g.__qhExportRunning++;
  return () => { g.__qhExportRunning!--; queue.shift()?.(); };
}

/**
 * Start packing (or the same packing already under way for this person, course and choice). The course is planned
 * now, as it is; the files are read and written after.
 */
export function startExport(o: { course: Course; courseFile: unknown; origin: string; owner: string; userId?: string; media: Media; sizes: Sizes; testSlow?: number }): Job {
  for (const j of jobs.values()) if (j.state === "packing" && j.owner === o.owner && j.courseId === o.course.id && j.media === o.media) return j;
  const fate = (n: string) => o.sizes.of.get(n) == null ? "missing" as const : o.media === "link" && ["video", "audio"].includes(kindOf(n.split(".").pop() ?? "")) ? "link" as const : "pack" as const;
  const plan = planCartridge(o.course, o.origin, fate, o.courseFile);
  const job: Job = {
    id: randomBytes(15).toString("base64").replace(/[^a-z0-9]/gi, "").toLowerCase().padEnd(20, "0").slice(0, 20),
    owner: o.owner, userId: o.userId, courseId: o.course.id, title: o.course.title, media: o.media, origin: o.origin,
    filename: `${o.course.title.replace(/[^\w\- ]+/g, "").trim() || "course"}.imscc`, started: Date.now(), state: "packing", report: plan.report,
  };
  jobs.set(job.id, job);
  const packed = [...new Set(plan.files)].reduce((s, n) => s + (o.sizes.of.get(n) ?? 0), 0);
  void run(job, plan, packed, o.testSlow).catch(() => {});
  return job;
}

async function run(job: Job, plan: CartridgePlan, packed: number, testSlow = 0) {
  const free = await slot();
  const part = path.join(EXPORT_DIR, `${job.id}.part`);
  try {
    await fsp.mkdir(EXPORT_DIR, { recursive: true });
    void sweep();
    // (Room for it on this computer's disk, with some to spare.)
    const disk = await fsp.statfs(EXPORT_DIR).catch(() => null);
    if (disk && disk.bavail * disk.bsize < packed + 512 * 1024 ** 2) throw new Error(`there isn’t room on the server for ${fmtSize(packed)} just now`);
    const w = await ZipWriter.create(part);
    try {
      for (const e of plan.entries) await w.add(e.name, e.data);
      for (const n of plan.files) await w.addStream(`web_resources/files/${n}`, () => readUpload(n));
      if (testSlow > 0 && process.env.NODE_ENV !== "production") await new Promise((go) => setTimeout(go, Math.min(testSlow, 20_000)));
      job.bytes = await w.close();
    } catch (e) {
      await w.abort();
      throw e;
    }
    await fsp.rename(part, fileOf(job.id));
    const background = inBackground(job);
    job.keepUntil = Date.now() + (background ? KEEP : KEEP_DIRECT);
    const saved: Saved = { id: job.id, owner: job.owner, courseId: job.courseId, title: job.title, filename: job.filename, bytes: job.bytes, report: job.report!, keepUntil: job.keepUntil };
    await fsp.writeFile(metaOf(job.id), JSON.stringify(saved));
    job.state = "ready";
    if (background) await tell(job);
  } catch (e) {
    await fsp.rm(part, { force: true }).catch(() => {});
    job.state = "failed";
    job.error = e instanceof Error ? e.message : "something went wrong";
    console.error(`[export] ${job.courseId}: ${job.error}`);
    if (inBackground(job)) await tell(job).catch(() => {});
  } finally {
    free();
    // (A finished job is kept on disk; this server forgets it after a while.)
    setTimeout(() => jobs.delete(job.id), 15 * 60_000).unref?.();
  }
}

/** Olive says in the teacher's Inbox that it's ready (the link, only for them), or that it couldn't be packed. */
async function tell(job: Job) {
  const user = job.userId ? db().users[job.userId] : undefined;
  if (!user) return;
  const { assistantsOf } = await import("./assistants");
  const a = assistantsOf(user)[0];
  if (!a) return;
  const link = `${job.origin}/api/course/${job.courseId}/export/${job.id}/file`;
  const text = job.state === "ready"
    ? `“${job.title}” is packed for Canvas / Moodle (${fmtSize(job.bytes ?? 0)}).\n\n[Download ${job.filename}](${link})\n\nThe link works for you only, for 7 days.`
    : `I couldn’t pack “${job.title}” for Canvas / Moodle: ${job.error}. Try again from the course’s Settings → Export.`;
  (a.chat ??= []).push({ from: "ai", text, at: Date.now(), job: "Export" });
  a.unread = (a.unread ?? 0) + 1;
  save();
}

/** Packages past their time are deleted, and leftovers of packing that stopped (the server restarted, say). */
export async function sweep() {
  let names: string[];
  try { names = await fsp.readdir(EXPORT_DIR); } catch { return; }
  const now = Date.now();
  for (const f of names) {
    const id = f.replace(/\.(imscc|json|part)$/, "");
    if (jobs.get(id)?.state === "packing") continue;
    const p = path.join(EXPORT_DIR, f);
    try {
      if (f.endsWith(".json")) {
        const s = JSON.parse(await fsp.readFile(p, "utf8")) as Saved;
        if (s.keepUntil < now) { await fsp.rm(fileOf(id), { force: true }); await fsp.rm(p, { force: true }); }
      } else if (!fs.existsSync(metaOf(id)) && now - (await fsp.stat(p)).mtimeMs > DAY) await fsp.rm(p, { force: true });
    } catch { /* gone already */ }
  }
}
g.__qhExportSweep ??= setInterval(() => void sweep(), 6 * 3600_000);
g.__qhExportSweep.unref?.();
