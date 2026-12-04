// How an AI app signs in to Questhand (lib/mcp/oauth): its addresses and what it supports.
import { metaFor } from "@/lib/mcp/oauth";
import { ok, preflight } from "@/lib/mcp/oauthhttp";
import { publicOrigin } from "@/lib/origin";

export const dynamic = "force-dynamic";
export const GET = (request: Request) => ok(metaFor(publicOrigin(request)).server);
export const OPTIONS = preflight;
