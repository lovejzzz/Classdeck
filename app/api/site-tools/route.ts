// Site tools (WebMCP): an AI working in the teacher's own browser (ChatGPT's desktop browser, Chrome's built-in agent…)
// can call Questhand's tools straight from the page, as the signed-in teacher, instead of finding and clicking buttons.
// The page registers them (components/SiteTools.tsx); this runs them. Only what Olive may do without asking is offered:
// reading, and building in the teacher's own courses. Anything that reaches students, removes or deletes stays the
// teacher's to do on the page (or to ask Olive, who asks first).
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { toolNamed, levelFor, DEFAULT_MAY } from "@/lib/assistanttools";
import { TOOLS as BASE, ToolError, type Tool } from "@/lib/mcp/tools";
import { MORE_TOOLS } from "@/lib/mcp/tools2";
import { POWER_TOOLS } from "@/lib/mcp/tools4";
import { ADMIN_TOOLS } from "@/lib/mcp/tools5";
import { GAP_TOOLS } from "@/lib/mcp/tools6";

/** Olive's own tools (the same set she has: toolNamed knows which). */
const allTools = (): Tool[] => [...BASE, ...MORE_TOOLS, ...POWER_TOOLS, ...ADMIN_TOOLS, ...GAP_TOOLS].filter((x) => toolNamed(x.name) === x);

/** Tools that spend the teacher's own AI credit (looking at work, narrating): for Olive, who's theirs, not a visitor. */
const COSTS = new Set(["look_at_work", "look_at_page", "make_narration", "make_video", "check_video"]);
/** A tool the page may offer: one that reads, or one Olive does without asking in a course of the teacher's own. */
function offered(name: string): boolean {
  const t = toolNamed(name);
  if (!t || COSTS.has(name)) return false;
  if (t.annotations?.readOnlyHint) return true;
  // (Destructive or student-facing work is never offered, whatever the arguments.)
  if (t.annotations?.destructiveHint) return false;
  return levelFor(t, {}, DEFAULT_MAY) === "do";
}

export async function GET(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const tools = allTools().filter((x) => offered(x.name)).map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations }));
  return Response.json({ ok: true, tools }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  // (Only from Questhand's own pages: the teacher's cookie must not be usable by another site.)
  const from = request.headers.get("origin"), host = request.headers.get("host");
  if (!from || !host || new URL(from).host !== host) return Response.json({ ok: false, error: "Not from this site" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const name = typeof body.name === "string" ? body.name : "";
  const tool = toolNamed(name);
  if (!tool || !offered(name)) return Response.json({ ok: false, error: `${name || "That tool"} can't be used from the page. Do it on the page, or ask Olive.` }, { status: 400 });
  const args = body.args && typeof body.args === "object" ? body.args as Record<string, unknown> : {};
  // (The arguments decide too: a change that would ask first, e.g. one reaching real students, isn't done here.)
  if (!tool.annotations?.readOnlyHint && levelFor(tool, args, DEFAULT_MAY) !== "do") return Response.json({ ok: false, error: "That needs the teacher's OK: do it on the page, or ask Olive (she asks first)." }, { status: 400 });
  try {
    const text = await tool.run(args, { user: t, origin: new URL(request.url).origin, by: "site-tools" });
    return Response.json({ ok: true, text });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof ToolError ? e.message : "Something went wrong on Questhand’s side." }, { status: e instanceof ToolError ? 400 : 500 });
  }
}
