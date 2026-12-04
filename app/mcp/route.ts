// Questhand's MCP address for AI apps that sign in (lib/mcp/oauth); the personal link (/api/mcp/<token>) still works.
import { handleMcp } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";
export const POST = (request: Request) => handleMcp(request, undefined, true);
export const GET = (request: Request) => handleMcp(request, undefined, true);
export const OPTIONS = () => new Response(null, { status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type, authorization, mcp-protocol-version, mcp-session-id", "access-control-expose-headers": "www-authenticate" } });
