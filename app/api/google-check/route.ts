import { safeGet } from "@/lib/connectors/safety";
import { getSession, throttled } from "@/lib/auth";
import { clientIp } from "@/lib/origin";
import { googleEmbed } from "@/lib/media";

// A Google link pasted on a card: can students use it in the card? Opened once, signed out, the way a student who isn't
// signed in to Google would see it. A file only some people can open answers 401 (or sends to Google's sign-in); a
// sheet anyone can only look at says "View only" on its page. A forms.gle short link is followed to the form itself.
export type GoogleAccess = "edit" | "view" | "signin" | "open" | "unknown";

const cache = new Map<string, { at: number; data: object }>();

export async function GET(request: Request) {
  if (!getSession(request)) return Response.json({ ok: false, error: "Sign in first" }, { status: 401 });
  if (throttled(`gcheck:${clientIp(request)}`, process.env.NODE_ENV === "production" ? 60 : 600, 10 * 60_000)) return Response.json({ ok: false, error: "Too many checks. Try again in a few minutes." }, { status: 429 });
  let url = new URL(request.url).searchParams.get("url") ?? "";
  const fresh = new URL(request.url).searchParams.has("again");
  let host = "";
  try { host = new URL(url).hostname; } catch {}
  if (!["docs.google.com", "drive.google.com", "forms.gle"].includes(host)) return Response.json({ ok: false, error: "Not a Google file" }, { status: 400 });
  const hit = cache.get(url);
  if (hit && !fresh && Date.now() - hit.at < 10 * 60_000) return Response.json({ ok: true, ...hit.data });
  try {
    // forms.gle: where it leads.
    if (host === "forms.gle") {
      const got = await safeGet(url, { maxBytes: 4_000, cut: true, timeoutMs: 6000 });
      url = got.url;
    }
    const g = googleEmbed(url);
    if (!g) return Response.json({ ok: false, error: "Not a Google file Questhand can show" }, { status: 400 });
    const got = await safeGet(g.open, { maxBytes: 600_000, cut: true, timeoutMs: 8000, accept: "text/html", userAgent: "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131 Safari/537.36" });
    const html = got.bytes.toString("utf8");
    const toSignIn = got.status === 401 || got.status === 403 || /accounts\.google\.com\/(v3\/signin|ServiceLogin)/.test(got.url);
    const title = (/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s+-\s+Google (Sheets|Docs|Slides|Forms|Drive)\s*$/i, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").trim();
    let access: GoogleAccess = "unknown";
    if (toSignIn) access = "signin";
    else if (got.status >= 200 && got.status < 300) {
      if (g.kind === "sheet" && g.editable) access = /View only|Comment only/.test(html) ? "view" : "edit";
      else access = "open";
    }
    const data = { kind: g.kind, url, access, title: toSignIn || /^(Sign in|Google (Sheets|Docs|Slides|Forms|Drive))$/i.test(title) ? "" : title.slice(0, 120) };
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    cache.set(url, { at: Date.now(), data });
    return Response.json({ ok: true, ...data });
  } catch {
    return Response.json({ ok: true, kind: googleEmbed(url)?.kind, url, access: "unknown", title: "" });
  }
}
