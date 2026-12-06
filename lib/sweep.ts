import fs from "node:fs";
import path from "node:path";
import { r2Ready, remove } from "./blob";
import { db, inPreview, purgeCourse, save } from "./store";
import { goneAt, keepTrash } from "./trash";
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
  // The trash first: courses, and cards, lessons and weeks, past their 30 days, are deleted for good (their files then
  // go below, once nothing points to them for a week).
  const binnedFiles: string[] = [];
  for (const [id, b] of Object.entries(d.binned ?? {})) if (goneAt(b.at) <= now) { binnedFiles.push(...purgeCourse(id)); console.log(`[sweep] course “${b.title}” (${id}) deleted for good after 30 days in the trash`); }
  for (const c of Object.values(d.courses)) {
    if (!c.trash?.length) continue;
    const left = keepTrash(c.trash, now);
    if ((left?.length ?? 0) !== c.trash.length) {
      // Cards gone for good (their 30 days are over, or the trash was full): students' work on them goes too, unless
      // the card is back in the course, on Hold, or still in the trash in another entry. (Their files then go below,
      // a week after nothing points to them.)
      const stays = new Set([
        ...c.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules.map((m) => m.id))),
        ...(d.held[c.id] ?? []).flatMap((h) => Object.keys(h.cards)),
        ...(left ?? []).flatMap((e) => [...e.lessons.flatMap((x) => x.cards.map((y) => y.m.id)), ...(e.unit?.kind === "week" ? e.unit.week.lessons.flatMap((l) => l.modules.map((m) => m.id)) : e.unit ? e.unit.lesson.modules.map((m) => m.id) : [])]),
      ]);
      const goneCards = new Set(c.trash.filter((e) => !(left ?? []).includes(e)).flatMap((e) => [...e.lessons.flatMap((x) => x.cards.map((y) => y.m.id)), ...(e.unit?.kind === "week" ? e.unit.week.lessons.flatMap((l) => l.modules.map((m) => m.id)) : e.unit ? e.unit.lesson.modules.map((m) => m.id) : [])]).filter((id) => !stays.has(id)));
      let cleared = 0;
      for (const byCard of Object.values(d.progress[c.id] ?? {})) for (const id of goneCards) if (byCard[id]) { delete byCard[id]; cleared++; }
      if (cleared) console.log(`[sweep] ${c.id}: students' work on ${goneCards.size} card(s) deleted for good (${cleared} entries)`);
      c.trash = left; save(c.id);
    }
  }
  let marked = 0, kept = 0;
  const deleted: string[] = [...binnedFiles];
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
