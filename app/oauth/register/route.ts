// An AI app registers itself before it sends the teacher to sign in (lib/mcp/oauth).
import { throttled } from "@/lib/auth";
import { register } from "@/lib/mcp/oauth";
import { failed, ok, preflight } from "@/lib/mcp/oauthhttp";
import { clientIp } from "@/lib/origin";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  // (Cloudflare's own header first, as everywhere: the first x-forwarded-for entry is whatever the client sent.)
  const ip = clientIp(request);
  if (throttled(`oauth-reg:${ip}`, 30, 10 * 60_000)) return ok({ error: "slow_down", error_description: "Too many at once: try again in a few minutes." }, 429);
  try { return ok(register(await request.json().catch(() => ({}))), 201); } catch (e) { return failed(e); }
}
export const OPTIONS = preflight;
