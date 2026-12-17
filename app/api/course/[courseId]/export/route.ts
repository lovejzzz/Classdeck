import { publicOrigin } from "@/lib/origin";
import { getSession, unauthorized, canSeeTeacher, canTeach } from "@/lib/auth";
import { db } from "@/lib/store";
import { toCourseFile } from "@/lib/coursefile";
import { forCopy, heldInCopy } from "@/lib/held";
import { askFirst, findJob, inBackground, ownerOf, sendPackage, sizesOf, startExport, type Media } from "@/lib/cartridgejobs";
import type { Course } from "@/lib/types";

// The course as an IMS Common Cartridge 1.3 (lib/cartridge.ts): Canvas, Moodle, Blackboard, Brightspace and Schoology
// import these. Files uploaded to the course go in the package, and so does the Questhand course file. It's packed in
// the background (lib/cartridgejobs.ts):
//   POST { media?: "pack" | "link" }  → { id } a job to watch at ./<id>; or, over 2 GB of files with nothing chosen,
//                                       { ask: { title, body, link, pack } } (link the videos, or pack them in?)
//   GET  [?media=pack|link]            → the old way (links Olive gives): the package itself when it's done within a few
//                                       seconds, else a page saying it goes to the Inbox (or, over 2 GB, asking first)

type Ctx = { params: Promise<{ courseId: string }> };

async function begin(request: Request, courseId: string, media: Media | null, test: { bytes?: number; slow?: number } = {}) {
  const course = db().courses[courseId];
  if (!course) return { fail: new Response("No such course", { status: 404 }) };
  const session = getSession(request);
  // (The demo course is open to anyone, signed in or not, as it always was.)
  if (!canSeeTeacher(session, course)) return { fail: unauthorized("teacher") };
  const sizes = await sizesOf(course, test.bytes);
  const ask = askFirst(sizes);
  if (ask && !media) return { ask, course };
  // (Taken now, as it is: a teacher's held cards go in with the rest.)
  const held = db().held[courseId];
  const courseFile = canTeach(session, course) ? toCourseFile(forCopy(course, held), heldInCopy(course, held)) : toCourseFile(course);
  const job = startExport({ course, courseFile, origin: publicOrigin(request), owner: ownerOf(session), userId: session?.userId, media: media ?? "pack", sizes, testSlow: test.slow });
  return { job, course };
}

const mediaOf = (x: unknown): Media | null => (x === "pack" || x === "link" ? x : null);
const dev = process.env.NODE_ENV !== "production";

export async function POST(request: Request, { params }: Ctx) {
  const { courseId } = await params;
  const body = await request.json().catch(() => ({}));
  // (Tests only, never on the live site: a pretend video this many bytes big; a job that takes this long.)
  const test = dev ? { bytes: Number(body.testBytes) || 0, slow: Number(body.testSlow) || 0 } : {};
  const r = await begin(request, courseId, mediaOf(body.media), test);
  if (r.fail) return r.fail;
  if (r.ask) return Response.json({ ok: true, ask: r.ask }, { headers: { "Cache-Control": "no-store" } });
  return Response.json({ ok: true, id: r.job!.id }, { headers: { "Cache-Control": "no-store" } });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
/** A small page, for when the old link can't hand over the package at once. */
const page = (title: string, html: string, status = 200) => new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="font:16px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1b1b1a;background:#f6f6f4;margin:0;padding:60px 20px"><main style="max-width:460px;margin:0 auto;background:#fff;border:1px solid #e6e6e3;border-radius:18px;padding:28px 30px">${html}</main></body></html>`,
  { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

export async function GET(request: Request, { params }: Ctx) {
  const { courseId } = await params;
  const r = await begin(request, courseId, mediaOf(new URL(request.url).searchParams.get("media")));
  if (r.fail) return r.fail;
  const course = r.course as Course;
  if (r.ask) {
    const here = `/api/course/${courseId}/export`;
    return page(r.ask.title, `<h1 style="font-size:19px;margin:0 0 6px">${esc(r.ask.title)}</h1><p style="margin:0 0 18px;color:#55524c">${esc(r.ask.body)}</p>
<p><a href="${here}?media=link" style="display:inline-block;background:#1b1b1a;color:#fff;text-decoration:none;padding:10px 16px;border-radius:10px;font-weight:600">${esc(r.ask.link)}</a></p>
<p><a href="${here}?media=pack" style="color:#4b56a8">${esc(r.ask.pack)}</a></p>`);
  }
  // Wait a little: most courses are packed by then, and download as they always did.
  const job = r.job!;
  while (findJob(job.id)?.state === "packing" && !inBackground(job) && !request.signal.aborted) await new Promise((go) => setTimeout(go, 150));
  const now = findJob(job.id) ?? job;
  if (now.state === "ready") return sendPackage(now);
  if (now.state === "failed") return page("Couldn’t pack it", `<p>I couldn’t pack “${esc(course.title)}”: ${esc(now.error ?? "something went wrong")}.</p>`, 500);
  return page("Packing in the background", `<h1 style="font-size:19px;margin:0 0 6px">Packing in the background…</h1><p style="margin:0;color:#55524c">You can close this page. It goes to your Inbox when it’s ready.</p>`, 202);
}
