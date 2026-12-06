import { fetchHtml, fetchJson } from "@/lib/connectors/safety";
import { ConnectorError } from "@/lib/connectors/types";
import { getSession, throttled } from "@/lib/auth";
import { clientIp } from "@/lib/origin";

// Link previews: title, description, image, and site name from a page's meta tags. Cached in memory.
const cache = new Map<string, { at: number; data: Record<string, string> }>();

function decode(s: string) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}

function meta(html: string, keys: string[]) {
  for (const k of keys) {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*>`, "i");
    const tag = html.match(re)?.[0];
    const content = tag?.match(/content=["']([^"']*)["']/i)?.[1];
    if (content) return decode(content);
  }
  return "";
}

/** Kept, oldest out first past 2000 (both kinds of preview). */
function keep(url: string, data: Record<string, string>) {
  if (cache.size > 2000) cache.delete(cache.keys().next().value!);
  cache.set(url, { at: Date.now(), data });
}

export async function GET(request: Request) {
  // Only for people signed in (a teacher or a student), and not too often: it's the server fetching a page.
  if (!getSession(request)) return Response.json({ ok: false, error: "Sign in first" }, { status: 401 });
  if (throttled(`unfurl:${clientIp(request)}`, 120, 10 * 60_000)) return Response.json({ ok: false, error: "Too many previews. Try again in a few minutes." }, { status: 429 });
  const url = new URL(request.url).searchParams.get("url") ?? "";
  if (!/^https:\/\//i.test(url)) return Response.json({ ok: false, error: "Only https links get previews" }, { status: 400 });
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < 6 * 3600_000) return Response.json({ ok: true, ...hit.data });
  // Videos: ask the site itself for the title (its oEmbed endpoint); a page fetched from a server can be a consent wall.
  const oembed = /^https:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(url) ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`
    : /^https:\/\/(www\.|player\.)?vimeo\.com\//i.test(url) ? `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}` : null;
  if (oembed) {
    try {
      const o = (await fetchJson(oembed, { timeoutMs: 6000 })) as { title?: string; thumbnail_url?: string; provider_name?: string };
      if (o?.title) {
        const data = { title: String(o.title).slice(0, 200), description: "", image: String(o.thumbnail_url ?? "").startsWith("https://") ? String(o.thumbnail_url) : "", site: String(o.provider_name ?? "") };
        keep(url, data);
        return Response.json({ ok: true, ...data });
      }
    } catch {
      // Fall back to reading the page.
    }
  }
  try {
    const { url: final, html } = await fetchHtml(url);
    const title = meta(html, ["og:title", "twitter:title"]) || decode(html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? "");
    const description = meta(html, ["og:description", "twitter:description", "description"]);
    let image = meta(html, ["og:image", "og:image:url", "twitter:image"]);
    if (image) image = new URL(image, final).toString();
    const data = {
      title: title.slice(0, 200),
      description: description.slice(0, 300),
      image: image.startsWith("https://") ? image : "",
      site: meta(html, ["og:site_name"]) || new URL(final).hostname.replace(/^www\./, ""),
    };
    keep(url, data);
    return Response.json({ ok: true, ...data });
  } catch (e) {
    const msg = e instanceof ConnectorError ? e.message : "Couldn’t preview that link";
    return Response.json({ ok: false, error: msg }, { status: 200 });
  }
}
