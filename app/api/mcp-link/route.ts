// The teacher's personal MCP link (Settings → AI → Use your own AI): see it, make a new one, turn it off.
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { dropToken, newToken, tokenOf } from "@/lib/mcp/token";
import { appsOf, disconnect } from "@/lib/mcp/oauth";
import type { User } from "@/lib/store";
import { publicOrigin } from "@/lib/origin";
import { verified } from "@/lib/verify";

// The address apps sign in at (the same for everyone), the personal link (for apps that can't sign in), and the apps let in.
const shape = (request: Request, t: User, token: string | null, used?: number) =>
  Response.json({ ok: true, url: `${publicOrigin(request)}/mcp`, link: token ? `${publicOrigin(request)}/api/mcp/${token}` : null, used: used ?? null, apps: appsOf(t) }, { headers: { "cache-control": "no-store" } });

export async function GET(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  return shape(request, t, tokenOf(t), t.mcp?.used);
}
/** A new link (the old one stops working). */
export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  // An account whose email isn't confirmed yet may not be the owner's: no link that lets an AI in.
  if (!verified(t)) return Response.json({ ok: false, error: "Confirm your email first (Settings → Account), then make the link." }, { status: 403 });
  return shape(request, t, newToken(t));
}
export async function DELETE(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  // ?app=<id>: disconnect that app; otherwise turn the personal link off.
  const app = new URL(request.url).searchParams.get("app");
  if (app) { disconnect(t, app); return shape(request, t, tokenOf(t), t.mcp?.used); }
  dropToken(t);
  return shape(request, t, null);
}
