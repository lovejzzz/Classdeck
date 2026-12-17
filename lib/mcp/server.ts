// Questhand as an MCP server (Streamable HTTP, answering with JSON): a teacher's own AI (Claude, ChatGPT, …) connects
// with the teacher's personal link and uses the tools in ./tools.ts as that teacher.
import { throttled } from "../auth";
import { publicOrigin } from "../origin";
import { VERSION } from "../version";
import { userOfToken } from "./token";
import { appOfAccess, userOfAccess } from "./oauth";
import { INSTRUCTIONS, TOOLS as BASE_TOOLS, ToolError, type Ctx } from "./tools";
import { MORE_TOOLS } from "./tools2";
import { EXTRA_TOOLS, PROMPTS } from "./tools3";
import { POWER_TOOLS } from "./tools4";
import { ADMIN_TOOLS } from "./tools5";
import { GAP_TOOLS } from "./tools6";
import { MORE_GAP_TOOLS } from "./tools7";

// Who's in a class and who it's shared with are the teacher's own, on the site: an outside AI app (as its sign-in
// page says) can't change the class list or share a course. (Olive, inside Questhand, asks the teacher first.) Nor
// can it have a student's sign-in link (a key to the student's place), or make a spreadsheet of the class's names and
// grades at a link anyone holding it can open: both are for the teacher's own hands.
const NOT_FOR_APPS = new Set(["invite_students", "remove_student", "let_in", "share_course", "set_joining", "student_link", "grades_file"]);
const TOOLS = [...BASE_TOOLS, ...MORE_TOOLS, ...POWER_TOOLS, ...ADMIN_TOOLS, ...GAP_TOOLS, ...MORE_GAP_TOOLS, ...EXTRA_TOOLS].filter((t) => !NOT_FOR_APPS.has(t.name));

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });
const err = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function answer(m: Rpc, ctx: Ctx): Promise<unknown | null> {
  const id = m.id;
  // A notification (no id): nothing to answer.
  if (id === undefined || id === null) return null;
  switch (m.method) {
    case "initialize": {
      const asked = String(m.params?.protocolVersion ?? "");
      return { jsonrpc: "2.0", id, result: {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
        serverInfo: { name: "questhand", title: "Questhand", version: VERSION },
        instructions: INSTRUCTIONS,
      } };
    }
    case "ping": return { jsonrpc: "2.0", id, result: {} };
    case "tools/list":
      return { jsonrpc: "2.0", id, result: { tools: TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations })) } };
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === m.params?.name);
      if (!tool) return err(id, -32602, `Unknown tool: ${String(m.params?.name)}`);
      try {
        const text = await tool.run((m.params?.arguments ?? {}) as Record<string, unknown>, ctx);
        // An answer that's data comes as data too, for an AI that reads it that way.
        let data: unknown;
        if (/^\s*\{/.test(text)) try { data = JSON.parse(text); } catch { /* words, after all */ }
        return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], ...(data && typeof data === "object" ? { structuredContent: data } : {}) } };
      } catch (e) {
        // A tool that couldn't do it says why, inside the result, so the AI can fix its call and try again.
        const text = e instanceof ToolError ? e.message : "Something went wrong on Questhand’s side. Try again in a moment.";
        if (!(e instanceof ToolError)) console.error("mcp tool", tool.name, e);
        return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], isError: true } };
      }
    }
    case "resources/list": return { jsonrpc: "2.0", id, result: { resources: [] } };
    case "prompts/list": return { jsonrpc: "2.0", id, result: { prompts: PROMPTS.map(({ name, title, description, arguments: args }) => ({ name, title, description, arguments: args })) } };
    case "prompts/get": {
      const p = PROMPTS.find((x) => x.name === m.params?.name);
      if (!p) return err(id, -32602, `Unknown prompt: ${String(m.params?.name)}`);
      const given = (m.params?.arguments ?? {}) as Record<string, unknown>;
      const args = Object.fromEntries(p.arguments.map((x) => [x.name, String(given[x.name] ?? "").slice(0, 300).trim()]));
      const missing = p.arguments.filter((x) => x.required && !args[x.name]).map((x) => x.name);
      if (missing.length) return err(id, -32602, `Missing: ${missing.join(", ")}`);
      return { jsonrpc: "2.0", id, result: { description: p.description, messages: [{ role: "user", content: { type: "text", text: p.text(args) } }] } };
    }
    default: return err(id, -32601, `Method not found: ${m.method}`);
  }
}

/** One MCP request. The token comes from the link (/api/mcp/<token>) or an Authorization: Bearer header. */
export async function handleMcp(request: Request, tokenFromPath?: string, signIn = false): Promise<Response> {
  const bearer = request.headers.get("authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const user = userOfToken(tokenFromPath ?? bearer) ?? userOfAccess(bearer);
  // The address apps sign in at: without a token, say where to sign in (that's how the app knows to send the teacher).
  if (signIn && !user) {
    const meta = `${publicOrigin(request)}/.well-known/oauth-protected-resource/mcp`;
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32001, message: "Sign in to Questhand first." } }), { status: 401, headers: { "content-type": "application/json", "www-authenticate": `Bearer resource_metadata="${meta}", scope="courses"`, "access-control-allow-origin": "*", "access-control-expose-headers": "www-authenticate" } });
  }
  if (request.method === "GET") return new Response("This MCP server answers POST requests only.", { status: 405, headers: { allow: "POST" } });
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST" } });
  let body: unknown;
  try { body = await request.json(); } catch { return json(err(null, -32700, "Parse error"), 400); }
  // A link that was turned off (or mistyped) gets a plain answer an AI can repeat, not a sign-in flow that doesn't exist.
  if (!user) return json(err(Array.isArray(body) ? null : (body as Rpc)?.id, -32001, "This Questhand link doesn’t work any more. Copy the current one from Questhand → Settings → AI."), 401);
  // Plenty for an AI working through a course, not enough to hammer the site.
  if (throttled(`mcp:${user.id}`, 300, 60_000)) return json(err((body as Rpc)?.id, -32002, "Too many requests at once. Wait a minute and try again."), 429);
  const ctx: Ctx = { user, origin: publicOrigin(request), by: appOfAccess(user, bearer) ?? "your AI" };
  const list = Array.isArray(body) ? (body as Rpc[]) : [body as Rpc];
  const out = (await Promise.all(list.map((m) => answer(m ?? {}, ctx)))).filter((x) => x !== null);
  if (!out.length) return new Response(null, { status: 202 });
  return json(Array.isArray(body) ? out : out[0]);
}
