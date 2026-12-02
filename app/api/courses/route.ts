import type { Course } from "@/lib/types";
import { DEMO, getSession, isAdmin, roleOf, teacherOf, unauthorized } from "@/lib/auth";
import { cloneWeek } from "@/lib/clone";
import { uid } from "@/lib/profile";
import fs from "fs/promises";
import path from "path";
import { r2Ready, remove } from "@/lib/blob";
import { db, listCourses, removeCourse, save } from "@/lib/store";
import { UPLOAD_DIR } from "@/lib/uploads";
import { capsFlow1, capsFlow2 } from "@/lib/capsflows";
import { makeCourse } from "@/lib/newcourse";
import { cleanCourseWiring, treeView } from "@/lib/branching";
import { visibleModules } from "@/lib/profile";
import { lessonDates, weekStarts } from "@/lib/dates";
import { readCourseFile } from "@/lib/coursefile";
import { syncSignup } from "@/lib/shared";
import { verified } from "@/lib/verify";

/**
 * The signed-in account's courses: the ones it teaches (its own and those shared with it), and the ones it's a student
 * in (or waiting to be let into). (The demo stays reachable by its address.)
 */
export async function GET(request: Request) {
  const session = getSession(request);
  const t = teacherOf(session);
  // Only the courses this account can see (and, for the site owner, older courses with no owner yet) are looked at.
  const admin = !!t && isAdmin(session);
  const all = t ? listCourses((c) => !!roleOf(session, c) || (admin && !c.ownerId && !c.sample)) : [];
  const d = db();
  // ?calendar=1: every dated thing in the teacher's courses (lesson days, cards' due dates), for the due-date calendar.
  const url = new URL(request.url);
  if (url.searchParams.get("calendar")) {
    if (!t) return unauthorized("teacher", "Sign in to see your calendar");
    const asked = url.searchParams.get("course") ?? "";
    const calendars = Object.values(d.courses).flatMap((c) => {
      if ((c.id === DEMO && c.id !== asked) || !roleOf(session, c)) return [];
      const dates = lessonDates(c);
      const items: { date: string; kind: "lesson" | "due"; title: string; lesson: string; lessonId: string; moduleId?: string; planned?: boolean }[] = [];
      for (const w of c.weeks) for (const l of w.lessons) {
        const ld = dates.get(l.id);
        if (ld) items.push({ date: ld.date, kind: "lesson", title: l.title, lesson: l.title, lessonId: l.id, planned: !ld.own || undefined });
        for (const m of l.modules) if (m.due) items.push({ date: m.due, kind: "due", title: m.title, lesson: l.title, lessonId: l.id, moduleId: m.id });
      }
      const starts = weekStarts(c);
      return [{ id: c.id, title: c.title, items, weeks: c.weeks.flatMap((w) => { const s = starts.get(w.id); return s ? [{ date: s.date, title: w.title }] : []; }) }];
    });
    return Response.json({ calendars });
  }
  type Studying = { id: string; title: string; subtitle?: string; cover?: Course["cover"]; studentId: string; teacher: string | null; done?: number; total?: number; waiting?: boolean };
  // Invited by email, and this account has that (confirmed) address: the place is theirs now, even if they came here
  // without the invitation's link (the same as joining with the code would do).
  let claimed = false;
  if (t && t.email && verified(t)) for (const c of Object.values(d.courses)) {
    if (c.id === DEMO || c.sample || c.students.some((x) => x.userId === t.id)) continue;
    // Not a place the teacher unlinked this account from (Reset sign-in): that takes a new invitation link.
    const seat = c.students.find((x) => !x.userId && x.email?.toLowerCase() === t.email!.toLowerCase() && !x.unlinked?.includes(t.id));
    if (!seat) continue;
    const name = t.name?.trim().toLowerCase();
    if (name && !c.students.some((x) => x !== seat && x.name.trim().toLowerCase() === name)) seat.name = t.name!;
    seat.userId = t.id;
    seat.joinedAt = Date.now();
    if (c.waiting) { c.waiting = c.waiting.filter((x) => x.userId !== t.id); if (!c.waiting.length) c.waiting = undefined; }
    claimed = true;
  }
  if (claimed) save();
  const studying = t ? Object.values(d.courses).flatMap((c): Studying[] => {
    if (c.id === DEMO || c.sample) return [];
    const owner = c.ownerId ? d.users[c.ownerId] : undefined;
    const st = c.students.find((x) => x.userId === t.id);
    if (st) {
      const mine = d.progress[c.id]?.[st.id] ?? {};
      const tree = treeView(c.weeks, mine);
      const cards = c.weeks.flatMap((w) => w.lessons.flatMap((l) => visibleModules(l, st.id, d.choices[c.id]?.[st.id], tree, c)));
      return [{ id: c.id, title: c.title, subtitle: c.subtitle, cover: c.cover, studentId: st.id, teacher: owner?.name ?? null, done: cards.filter((m) => mine[m.id]?.status === "done").length, total: cards.length }];
    }
    const w = c.waiting?.find((x) => x.userId === t.id);
    return w ? [{ id: c.id, title: c.title, subtitle: c.subtitle, cover: c.cover, studentId: w.id, teacher: owner?.name ?? null, waiting: true }] : [];
  }) : [];
  // In the order they put them; a course they haven't placed yet (a new one) comes first.
  const place = new Map((t?.courseOrder ?? []).map((id, i) => [id, i]));
  const placed = (a: { id: string }, b: { id: string }) => (place.get(a.id) ?? -1) - (place.get(b.id) ?? -1);
  all.sort(placed);
  studying.sort(placed);
  return Response.json({
    firstRole: t?.firstRole ?? null,
    studying,
    courses: t ? all.flatMap((c) => {
      if (c.id === DEMO) return [];
      const role = roleOf(session, db().courses[c.id]);
      return role ? [{ ...c, role }] : [];
    }) : [],
    // Courses made before accounts existed have no owner yet; only the site owner can claim them.
    unclaimed: t && isAdmin(session) ? all.filter((c) => c.id !== DEMO && !c.ownerId && !c.sample).map((c) => ({ id: c.id, title: c.title, students: c.students })) : [],
  });
}

/** Create a course: blank, or from a course file (a template is one). */
export async function POST(request: Request) {
  const session = getSession(request);
  const t = teacherOf(session);
  if (!t) return unauthorized("teacher", "Sign in to create a course");
  // Keys that would reach an object's prototype are dropped (a course file is the teacher's to write).
  const body = await request.text().then((x) => JSON.parse(x, (k, v) => (/^(__proto__|constructor|prototype)$/.test(k) ? undefined : v))).catch(() => ({}));
  if (body.claim) {
    if (!isAdmin(session)) return Response.json({ ok: false, error: "Only the site owner can claim older courses" }, { status: 403 });
    const c = db().courses[String(body.claim)];
    if (!c || c.id === DEMO || c.ownerId || c.sample) return Response.json({ ok: false, error: "That course can’t be claimed" }, { status: 400 });
    c.ownerId = t.id;
    save();
    return Response.json({ ok: true, id: c.id });
  }
  // One of the teacher's templates: a course file, so it goes in the same way (ids made fresh, links kept), cover too.
  let cover: Course["cover"] | undefined;
  if (body.template !== undefined) {
    const tp = (db().templates?.[t.id] ?? []).find((x) => x.id === String(body.template));
    if (!tp) return Response.json({ ok: false, error: "That template isn’t there any more" }, { status: 404 });
    body.file = tp.file;
    cover = tp.cover;
  }
  // The CaPS V4 flows by name, for the tests that build them (people start them from their templates now).
  if (body.start === "caps1" || body.start === "caps2") body.file = body.start === "caps1" ? capsFlow1() : capsFlow2();
  // From a course file: its weeks, lessons and cards, wired as they were (a name typed here wins over the file's).
  if (body.file !== undefined) {
    const f = readCourseFile(body.file);
    if (!f.ok) return Response.json({ ok: false, error: f.error }, { status: 400 });
    const name = String(body.title ?? "").trim().slice(0, 80) || f.title;
    if (!name) return Response.json({ ok: false, error: "Give the course a name" }, { status: 400 });
    const course = makeCourse(t.id, name, f.weeks, { subtitle: String(body.subtitle ?? "").trim().slice(0, 120) || f.subtitle, ...(cover ? { cover: structuredClone(cover) } : {}) });
    cleanCourseWiring(course.weeks);
    for (const w of course.weeks) for (const l of w.lessons) for (const m of l.modules) syncSignup(course, m);
    save();
    return Response.json({ ok: true, id: course.id, cards: f.cards, notes: f.notes });
  }
  const title = String(body.title ?? "").trim().slice(0, 80);
  if (!title) return Response.json({ ok: false, error: "Give the course a name" }, { status: 400 });
  const weeks = [{ id: uid("w-"), title: "Week 1", lessons: [{ id: uid("l-"), title: "Lesson 1", modules: [], branches: {} }] }];
  const { id } = makeCourse(t.id, title, weeks, { subtitle: String(body.subtitle ?? "").trim().slice(0, 120) || undefined });
  save();
  return Response.json({ ok: true, id });
}

/** Put the courses on your own list in order (the ones named; the rest keep theirs). */
export async function PUT(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const body = await request.json().catch(() => ({}));
  const d = db();
  const ids: string[] = Array.isArray(body.order) ? [...new Set<string>(body.order.slice(0, 1000).filter((x: unknown) => typeof x === "string" && Object.hasOwn(d.courses, x)))] : [];
  const named = new Set(ids);
  t.courseOrder = [...ids, ...(t.courseOrder ?? []).filter((x) => !named.has(x) && Object.hasOwn(d.courses, x))];
  // (Only the account changed, so no course is looked at or told to refresh.)
  save(DEMO);
  return Response.json({ ok: true });
}

/** Delete one of your courses, with its students, their work, and the files uploaded to it. */
export async function DELETE(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const body = await request.json().catch(() => ({}));
  const c = db().courses[String(body.id ?? "")];
  if (!c || c.id === DEMO || c.ownerId !== t.id) return Response.json({ ok: false, error: "You can only delete your own courses" }, { status: 403 });
  if (String(body.confirm ?? "").trim() !== c.title) return Response.json({ ok: false, error: "Type the course name exactly to confirm" }, { status: 400 });
  const files = removeCourse(c.id);
  // Files are removed after the course is gone; a file that fails to delete is only left behind in storage.
  await Promise.all(files.map((f) => (r2Ready() ? remove(f) : fs.unlink(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, f))).catch(() => {})));
  return Response.json({ ok: true, files: files.length });
}
