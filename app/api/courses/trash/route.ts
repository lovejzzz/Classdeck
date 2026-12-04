import fs from "fs/promises";
import path from "path";
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { r2Ready, remove } from "@/lib/blob";
import { binnedOf, db, purgeCourse, restoreCourse } from "@/lib/store";
import { daysLeft } from "@/lib/trash";
import { UPLOAD_DIR } from "@/lib/uploads";

// A teacher's deleted courses: each waits 30 days, to restore or delete for good.

export async function GET(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const now = Date.now();
  return Response.json({ ok: true, courses: binnedOf(t.id).map((b) => ({ id: b.id, title: b.title, at: b.at, by: b.by, left: daysLeft(b.at, now), students: ((b.data.courses as { students?: { demo?: boolean }[] } | undefined)?.students ?? []).filter((s) => !s.demo).length })) });
}

/** {id, action: "restore"} puts it back; {id, action: "forget", confirm: its name} deletes it for good. */
export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const body = await request.json().catch(() => ({}));
  const id = String(body.id ?? ""), b = db().binned?.[id];
  if (!b || b.ownerId !== t.id) return Response.json({ ok: false, error: "That course isn’t in your trash" }, { status: 404 });
  if (body.action === "restore") {
    const err = restoreCourse(id);
    return err ? Response.json({ ok: false, error: err }, { status: 409 }) : Response.json({ ok: true, id });
  }
  if (body.action === "forget") {
    if (String(body.confirm ?? "").trim() !== b.title) return Response.json({ ok: false, error: "Type the course name exactly to confirm" }, { status: 400 });
    const files = purgeCourse(id);
    await Promise.all(files.map((f) => (r2Ready() ? remove(f) : fs.unlink(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, f))).catch(() => {})));
    return Response.json({ ok: true, files: files.length });
  }
  return Response.json({ ok: false, error: "Restore or delete for good?" }, { status: 400 });
}
