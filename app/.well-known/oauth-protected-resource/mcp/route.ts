// Where an AI app finds out how to sign in to Questhand's MCP address (…/mcp): lib/mcp/oauth.
import { metaFor } from "@/lib/mcp/oauth";
import { ok, preflight } from "@/lib/mcp/oauthhttp";
import { publicOrigin } from "@/lib/origin";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => ok(metaFor(publicOrigin(request)).resource);
export const OPTIONS = preflight;
