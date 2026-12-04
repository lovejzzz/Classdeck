// An AI app signs out: its tokens stop working (lib/mcp/oauth).
import { revoke } from "@/lib/mcp/oauth";
import { formOf, preflight } from "@/lib/mcp/oauthhttp";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  revoke((await formOf(request)).get("token"));
  return new Response(null, { status: 200, headers: { "access-control-allow-origin": "*" } });
}
export const OPTIONS = preflight;
