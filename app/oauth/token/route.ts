// An AI app trades its code (or refresh token) for tokens (lib/mcp/oauth).
import { throttled } from "@/lib/auth";
import { exchange } from "@/lib/mcp/oauth";
import { failed, formOf, ok, preflight } from "@/lib/mcp/oauthhttp";
import { clientIp } from "@/lib/origin";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  // (Cloudflare's own header first, as everywhere: the first x-forwarded-for entry is whatever the client sent.)
  const ip = clientIp(request);
  if (throttled(`oauth-token:${ip}`, 120, 10 * 60_000)) return ok({ error: "slow_down", error_description: "Too many at once: try again in a few minutes." }, 429);
  try { return ok(exchange(await formOf(request))); } catch (e) { return failed(e); }
}
export const OPTIONS = preflight;
