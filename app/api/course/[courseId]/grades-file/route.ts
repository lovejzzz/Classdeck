// A course's grades, progress or a card's form answers as a spreadsheet (CSV), made when it's opened: for a teacher of
// the course, signed in (the links Olive's grades_file gives). Never a stored file a link alone would open.
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { courseFor, ToolError } from "@/lib/mcp/tools";
import { gradesCsv } from "@/lib/mcp/tools7";

export async function GET(request: Request, { params }: { params: Promise<{ courseId: string }> }) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const { courseId } = await params;
  const q = new URL(request.url).searchParams;
  try {
    const c = courseFor({ user: t, origin: new URL(request.url).origin }, courseId);
    const f = gradesCsv(c, q.get("what") ?? "", q.get("lesson") ?? undefined, q.get("card") ?? undefined);
    // (toCsv starts with a byte-order mark, so Excel reads accents and other scripts as they are.)
    return new Response(f.csv, { headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch (e) {
    return new Response(e instanceof ToolError ? e.message : "That couldn’t be made.", { status: e instanceof ToolError ? 404 : 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
