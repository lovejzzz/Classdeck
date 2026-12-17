import { getSession, canSeeTeacher } from "@/lib/auth";
import { db } from "@/lib/store";
import { findJob, fmtSize, inBackground, ownerOf } from "@/lib/cartridgejobs";

// How a Common Cartridge packing is going (lib/cartridgejobs.ts), for the teacher who started it:
//   GET → { state: "packing" | "ready" | "failed", background, file?, size?, error? }
// `background`: the browser has waited long enough; it says so and stops watching (the Inbox gets the link).

export async function GET(request: Request, { params }: { params: Promise<{ courseId: string; job: string }> }) {
  const { courseId, job: id } = await params;
  const session = getSession(request);
  const course = db().courses[courseId];
  const j = findJob(id);
  // (Anyone else, or a link that's gone: nothing here, either way.)
  if (!course || !canSeeTeacher(session, course) || !j || j.courseId !== courseId || j.owner !== ownerOf(session))
    return Response.json({ ok: false, error: "That export isn’t here any more" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  return Response.json({
    ok: true, state: j.state, background: j.state === "packing" && inBackground(j),
    ...(j.state === "ready" ? { file: `/api/course/${courseId}/export/${j.id}/file`, size: fmtSize(j.bytes ?? 0) } : {}),
    ...(j.state === "failed" ? { error: j.error } : {}),
  }, { headers: { "Cache-Control": "no-store" } });
}
