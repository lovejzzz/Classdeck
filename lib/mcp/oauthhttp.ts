// The OAuth addresses' answers (lib/mcp/oauth), shaped as apps expect them: JSON, never cached, open to any site
// (an app may ask from a browser), and an error as {error, error_description}.
import { OAuthError } from "./oauth";

export const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type, authorization, mcp-protocol-version" };
export const ok = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store", ...CORS } });
export const preflight = () => new Response(null, { status: 204, headers: CORS });
export function failed(e: unknown) {
  if (e instanceof OAuthError) return ok({ error: e.code, error_description: e.message }, e.status);
  console.error("[oauth]", e);
  return ok({ error: "server_error", error_description: "Something went wrong on Questhand's side." }, 500);
}
/** A form (as OAuth sends) or JSON (as some apps do), read the same way. */
export async function formOf(request: Request): Promise<URLSearchParams> {
  const type = request.headers.get("content-type") ?? "";
  const text = await request.text();
  if (/json/.test(type)) { try { return new URLSearchParams(Object.entries(JSON.parse(text) as Record<string, unknown>).map(([k, v]) => [k, String(v)])); } catch { return new URLSearchParams(); } }
  return new URLSearchParams(text);
}
