import { getSession, canSeeTeacher } from "@/lib/auth";
import { db } from "@/lib/store";
import { findJob, ownerOf, sendPackage } from "@/lib/cartridgejobs";

// A packed Common Cartridge (lib/cartridgejobs.ts): only for the teacher who asked for it, signed in, while they can
// still see the course, and for 7 days at most (the Inbox link). Never kept by a browser or a proxy.

export async function GET(request: Request, { params }: { params: Promise<{ courseId: string; job: string }> }) {
  const { courseId, job: id } = await params;
  const session = getSession(request);
  const course = db().courses[courseId];
  const no = (text: string, status: number) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  const j = findJob(id);
  // (Signed out, of a teacher's link: sign in first. The demo course's packages are anyone's.)
  if (!session && j?.owner !== "anyone") return no("Sign in to Questhand first, then open the link again.", 401);
  if (!course || !canSeeTeacher(session, course) || !j || j.courseId !== courseId || j.owner !== ownerOf(session))
    return no("This link has expired, or it isn’t yours. Export the course again from its Settings.", 404);
  if (j.state !== "ready") return no(j.state === "failed" ? `It couldn’t be packed: ${j.error}` : "It’s still being packed. It goes to your Inbox when it’s ready.", 409);
  return sendPackage(j);
}
