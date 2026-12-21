import { canTeach, getSession, teacherOf, throttled, unauthorized } from "@/lib/auth";
import { clientIp } from "@/lib/origin";
import { complete } from "@/lib/connectors/ai";
import { aiOf } from "@/lib/aifeedback";
import { IMPORT_PROMPT, outlineToWeeks, readOutline, weeksFromAI } from "@/lib/docimport";
import { db } from "@/lib/store";

/**
 * Read a course plan (.docx, .md, .txt) and propose weeks of cards. Nothing is saved here:
 * the teacher previews the result and adds the weeks they want.
 */
export async function POST(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  const course = db().courses[courseId];
  if (!course) return Response.json({ ok: false, error: "No such course" }, { status: 404 });
  const session = getSession(request);
  if (!canTeach(session, course)) return unauthorized("teacher");
  // (Reading a plan is work for the server, and the sample course lets anyone in: not too many from one address.)
  if (throttled(`import:${clientIp(request)}`, 20)) return Response.json({ ok: false, error: "That’s a lot of files at once. Try again in a few minutes." }, { status: 429 });
  // Read by the teacher's own AI only (a signed-in account with a key in Settings → AI), never the site's: the sample
  // course lets anyone in, even without an account.
  const mine = aiOf(teacherOf(session) ?? undefined);
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return Response.json({ ok: false, error: "Choose a file" }, { status: 400 });
  if (file.size > 8 * 1024 * 1024) return Response.json({ ok: false, error: "Use a file under 8 MB" }, { status: 413 });
  let lines;
  try {
    lines = readOutline(Buffer.from(await file.arrayBuffer()), file.name);
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "Couldn’t read that file" }, { status: 400 });
  }
  if (!lines.length) return Response.json({ ok: false, error: "That file looks empty" }, { status: 400 });

  // With an AI key, let the model read the plan; fall back to headings if it can't.
  if (form?.get("mode") !== "outline" && mine) {
    try {
      const text = lines.map((l) => (l.level ? `${"#".repeat(Math.ceil(l.level))} ${l.text}` : l.bullet ? `${"  ".repeat(l.depth ?? 0)}- ${l.text}` : l.text)).join("\n").slice(0, 60000);
      const weeks = weeksFromAI(await complete(IMPORT_PROMPT, text, { provider: mine.provider, key: mine.key, model: mine.model }));
      if (weeks.length) return Response.json({ ok: true, method: "ai", weeks });
    } catch {}
  }
  const weeks = outlineToWeeks(lines);
  if (!weeks.length) return Response.json({ ok: false, error: "Couldn’t find weeks or sections. Use headings like “Week 1: Topic”." }, { status: 422 });
  return Response.json({ ok: true, method: "outline", weeks });
}
