// The sign-in page's questions (app/oauth/authorize): which app is asking, and the teacher's answer.
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { approve, decline, OAuthError, readAsk } from "@/lib/mcp/oauth";
import { publicOrigin } from "@/lib/origin";
import { verified } from "@/lib/verify";

export const dynamic = "force-dynamic";
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { "cache-control": "no-store" } });

/** Which app is asking (from the address the app sent the teacher to). */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  try { const a = readAsk(new URLSearchParams(q.get("ask") ?? "")); return json({ ok: true, name: a.name, to: new URL(a.redirect).host }); }
  catch (e) { return json({ ok: false, error: e instanceof OAuthError ? e.message : "This sign-in link doesn't work." }, 400); }
}

/** Yes or no: where to send the teacher back to, with a code for the app (or its "no"). */
export async function POST(request: Request) {
  // Only from Questhand's own page (a form on another site can't say yes for them).
  const from = request.headers.get("origin");
  if (from && from !== publicOrigin(request) && from !== new URL(request.url).origin) return json({ ok: false, error: "Not from Questhand." }, 403);
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const body = (await request.json().catch(() => ({}))) as { ask?: string; allow?: boolean };
  // An account whose email isn't confirmed yet may not be the owner's: it can't let an app in.
  if (body.allow === true && !verified(t)) return json({ ok: false, error: "Confirm your email first (Settings → Account), then let the app in." }, 403);
  try {
    const a = readAsk(new URLSearchParams(body.ask ?? ""));
    return json({ ok: true, to: body.allow === true ? approve(t, a) : decline(a) });
  } catch (e) { return json({ ok: false, error: e instanceof OAuthError ? e.message : "That didn't work." }, 400); }
}
