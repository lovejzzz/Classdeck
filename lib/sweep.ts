import fs from "node:fs";
import path from "node:path";
import { r2Ready, remove } from "./blob";
import { db, inPreview, save } from "./store";
import { UPLOAD_DIR } from "./uploads";

/** How long a file nothing points to is kept before it's deleted: room to undo, or to save a card it's on. */
export const KEEP_UNUSED_MS = 7 * 24 * 3600 * 1000;
const DAY = 24 * 3600 * 1000;

/**
 * Deletes uploaded files nothing uses any more, so storage only holds what's in use.
 *
 * A file is in use while anything saved points to it: a card or a page in a course, a student's work or
 * message, a card a teacher saved to reuse, someone's photo. Undo and history live in the open page only
 * (they're gone when it's reloaded), so a file that drops out of everything saved is marked, and deleted if
 * it's still unused a week later. Used again in that week, it's unmarked. Returns what it did.
 */
export async function sweepUploads(now = Date.now()): Promise<{ marked: number; kept: number; deleted: string[] }> {
  // Never while a Student View test is running: its sandbox isn't what's saved.
  if (inPreview()) return { marked: 0, kept: 0, deleted: [] };
  const d = db();
  // Everything saved except the list of uploads itself, as text: a file is used if its address appears in it.
  const saved = JSON.stringify(Object.fromEntries(Object.entries(d).filter(([k]) => k !== "uploads" && k !== "sessions")));
  const used = new Set<string>();
  for (const m of saved.matchAll(/\/api\/upload\/([a-z0-9]+\.[a-z0-9]{1,5})/gi)) used.add(m[1]);
  let marked = 0, kept = 0;
  const deleted: string[] = [];
  for (const [name, u] of Object.entries(d.uploads)) {
    if (used.has(name)) {
      if (u.unused) { delete u.unused; kept++; }
      continue;
    }
    if (!u.unused) { u.unused = now; marked++; continue; }
    if (now - u.unused < KEEP_UNUSED_MS) continue;
    delete d.uploads[name];
    deleted.push(name);
  }
  if (marked || kept || deleted.length) save();
  // The files themselves; one that's already gone is fine.
  await Promise.all(deleted.map((f) => (r2Ready() ? remove(f) : fs.promises.unlink(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, f))).catch(() => {})));
  if (deleted.length || marked) console.log(`[sweep] ${marked} newly unused, ${deleted.length} deleted, ${kept} used again`);
  return { marked, kept, deleted };
}

/** Once a day while the server runs (and a minute after it starts). */
export function startSweeps() {
  const g = globalThis as unknown as { __qhSweeps?: boolean };
  if (g.__qhSweeps) return;
  g.__qhSweeps = true;
  const run = () => sweepUploads().catch((e) => console.error("[sweep]", e));
  setTimeout(run, 60_000).unref?.();
  setInterval(run, DAY).unref?.();
}
