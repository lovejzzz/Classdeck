// What an AI assistant can do in Questhand, beyond talking: the same tools a teacher's own AI has through MCP (read
// their courses and students' work; build courses, lessons and cards; give feedback; send reminders), run as the
// teacher. What it may do is the teacher's to set, in two areas: building (on courses no real student is in yet), and
// what reaches students (or costs money). Each is "do" (it just does it), "ask" (it asks first, and the teacher presses
// Do it), or "never". Reading is always allowed; some tools (testing, acting as a demo student) aren't offered at all.
import { INSTRUCTIONS, TOOLS as BASE, ToolError, type Ctx, type Tool } from "./mcp/tools";
import { MORE_TOOLS } from "./mcp/tools2";
import { db, type User } from "./store";

export type Area = "build" | "students";
export type Level = "do" | "ask" | "never";
export type May = Record<Area, Level>;
export const DEFAULT_MAY: May = { build: "do", students: "ask" };
export const mayOf = (may?: Partial<May>): May => ({ ...DEFAULT_MAY, ...may });

/** Not for an assistant: checking the site, and acting as a student. */
const LEFT_OUT = new Set(["act_as_demo", "student_view", "demo_walkthrough", "test_tool", "list_tools", "ai_status"]);
const TOOLS: Tool[] = [...BASE, ...MORE_TOOLS].filter((t) => !LEFT_OUT.has(t.name));
export const toolNamed = (name: string) => TOOLS.find((t) => t.name === name);

/** A course with real students (not demo ones): changing it reaches them. */
const hasStudents = (courseId: unknown) => {
  const c = typeof courseId === "string" ? db().courses[courseId] : undefined;
  return !!c?.students.some((s) => !s.demo);
};

/** Which area a call is in: "read" (always fine), building, or reaching students (or costing money). */
export function areaOf(t: Tool, args: Record<string, unknown>): "read" | Area {
  const a = t.annotations;
  if (a.readOnlyHint) return "read";
  if (a.openWorldHint) return "students";
  return hasStudents(args.course_id) ? "students" : "build";
}

/** The tools, as the assistant is told about them: each with what it's for and what it takes. */
export function toolsPrompt(may: May): string {
  const list = TOOLS.map((t) => `- ${t.name}: ${t.description}\n  args: ${JSON.stringify(t.inputSchema.properties ?? {})}`).join("\n");
  const say = (l: Level) => (l === "do" ? "you may just do it" : l === "ask" ? "ask first: the teacher presses Do it" : "you may not");
  return `${INSTRUCTIONS}

You can act in Questhand with these tools, as your teacher. To use one, put it in "tools" as {"name": "…", "args": {…}}; you'll get back what it did, and can use more after. Read before you change (list_courses, get_course).
What you may do: reading, always. Building (making and changing courses, lessons and cards in courses no real student is in yet): ${say(may.build)}. Anything that reaches students (giving feedback, reminders, changing a course students are in) or costs money (videos): ${say(may.students)}. Never delete anything.
When something needs the teacher's OK, call it anyway: it will wait for them, and your reply should say plainly what you'd do.

Tools:
${list}`;
}

/** Run a tool as the teacher. Its answer is text (for the assistant to read); a mistake comes back as text too. */
export async function runTool(user: User, origin: string, name: string, args: Record<string, unknown>): Promise<string> {
  const t = toolNamed(name);
  if (!t) return `There's no tool called ${name}.`;
  const ctx: Ctx = { user, origin };
  try { return await t.run(args, ctx); }
  catch (e) { return e instanceof ToolError ? `That didn't work: ${e.message}` : "That didn't work (something went wrong)."; }
}

/** What a call is doing, in a few words, for the teacher watching it work. */
export function describeCall(t: Tool, args: Record<string, unknown>): string {
  const q = (v: unknown) => (typeof v === "string" && v.trim() ? `“${v.trim().slice(0, 60)}”` : "");
  const course = typeof args.course_id === "string" ? db().courses[args.course_id]?.title : undefined;
  const cards = Array.isArray(args.cards) ? args.cards.length : 0;
  switch (t.name) {
    case "list_courses": return "Looking at your courses";
    case "get_course": return `Reading ${course ? q(course) : "the course"}`;
    case "get_card": case "get_lesson": return `Reading ${course ? `in ${q(course)}` : "a card"}`;
    case "create_course": return `Making the course ${q(args.title)}`;
    case "add_lesson": return `Adding the lesson ${q(args.title)}`;
    case "add_cards": return `Adding ${cards || "some"} card${cards === 1 ? "" : "s"}${course ? ` to ${q(course)}` : ""}`;
    case "update_card": return "Changing a card";
    case "update_lesson": return "Changing a lesson";
    case "give_feedback": return "Giving feedback";
    case "send_reminder": return "Sending a reminder";
    default: return t.title;
  }
}
