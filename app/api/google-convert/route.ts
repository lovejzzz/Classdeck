import { getSession, throttled } from "@/lib/auth";
import { safeGet } from "@/lib/connectors/safety";
import { docToMarkdown, formToParts, sheetToParts, slidesToCards, type Converted, type Img } from "@/lib/gconvert";
import { googleEmbed, googleFileId } from "@/lib/media";
import { clientIp } from "@/lib/origin";
import { storeBytes } from "@/lib/storebytes";
import { uploaderOf } from "@/lib/uploads";
import { usedBy } from "../upload/pending";
import type { Attachment } from "@/lib/types";

// Make it a card: a Google file anyone with the link can open, read the way a signed-out visitor reads it and turned
// into Questhand's own parts (lib/gconvert). Its pictures are kept as the teacher's uploads. Only Google's own
// addresses, built from the file's id, are ever fetched.
const UA = "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/131 Safari/537.36";
type Att = Pick<Attachment, "kind" | "url" | "name">;
export type ConvertReply = Omit<Converted, "images" | "cards"> & { ok: true; kind: string; images: Att[]; cards?: { title: string; body: string; images: Att[]; videos: string[]; notes?: string; questions?: Converted["questions"] }[] };

export async function POST(request: Request) {
  const s = getSession(request);
  if (!s || s.kind !== "teacher") return Response.json({ ok: false, error: "Sign in as a teacher first" }, { status: 401 });
  if (throttled(`gconvert:${clientIp(request)}`, process.env.NODE_ENV === "production" ? 30 : 400, 10 * 60_000)) return Response.json({ ok: false, error: "Too many at once. Try again in a few minutes." }, { status: 429 });
  const b = await request.json().catch(() => ({}));
  let url = String(b.url ?? "");
  try {
    if (new URL(url).hostname === "forms.gle") url = (await safeGet(url, { maxBytes: 4_000, cut: true, timeoutMs: 6000 })).url;
  } catch { return Response.json({ ok: false, error: "That link couldn't be opened" }, { status: 400 }); }
  const g = googleEmbed(url), id = googleFileId(url);
  if (!g || !id) return Response.json({ ok: false, error: "Not a Google file" }, { status: 400 });
  const base = `https://docs.google.com/${{ sheet: "spreadsheets", doc: "document", slides: "presentation", form: "forms", drive: "file" }[g.kind]}/d/${/\/forms\/d\/e\//.test(url) ? "e/" : ""}${id}`;
  const get = async (u: string, max = 25_000_000, accept?: string) => {
    const r = await safeGet(u, { maxBytes: max, timeoutMs: 25_000, userAgent: UA, accept });
    if (r.status === 401 || r.status === 403 || /accounts\.google\.com/.test(r.url)) throw new Error("signin");
    if (r.status >= 400) throw new Error(`status ${r.status}`);
    return r;
  };
  let out: Converted;
  try {
    if (g.kind === "doc") {
      const d = docToMarkdown((await get(`${base}/export?format=html`, 30_000_000)).bytes.toString("utf8"));
      out = { title: "", body: d.md, images: d.images, lost: d.lost };
    } else if (g.kind === "form") {
      out = formToParts((await get(`${base}/viewform`, 3_000_000, "text/html")).bytes.toString("utf8"));
    } else if (g.kind === "sheet") {
      const sh = sheetToParts((await get(`${base}/export?format=xlsx`)).bytes);
      // Each student's own copy to fill in: the tables are the page they start from.
      // (A chart line is for reading: on a page students write in it would only be words.)
      out = b.each ? { ...sh, body: "", start: sh.body.replace(/\n*\[chart: \w+\]/g, "") } : sh;
    } else if (g.kind === "slides") {
      const [embed, pptx] = await Promise.all([get(`${base}/embed`, 5_000_000, "text/html"), get(`${base}/export/pptx`)]);
      const sl = slidesToCards(embed.bytes.toString("utf8"), pptx.bytes);
      // Each slide's picture, as Google draws it.
      const cards = sl.cards.slice(0, 40).map((c) => ({ ...c, images: [{ fetch: `${base}/export/png?pageid=${encodeURIComponent(c.pageId)}` } as Img] }));
      const [first, ...rest] = cards;
      out = { title: first?.title ?? "", body: first?.body ?? "", images: first?.images ?? [], cards: rest, notes: first?.notes, videos: first?.videos.length ? first.videos : undefined, lost: [...sl.lost, ...(sl.cards.length > 40 ? ["Slides past the 40th"] : [])] };
    } else return Response.json({ ok: false, error: "A file in Drive can't be made a card: open it, or attach it" }, { status: 400 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    return Response.json({ ok: false, error: msg === "signin" ? "Only people with access can open it: share it as Anyone with the link first" : /couldn’t be read/.test(msg) ? msg : "Google didn't send it. Try again in a moment." }, { status: 400 });
  }
  // Its pictures, kept as the teacher's own uploads.
  const by = uploaderOf(s);
  let used = usedBy(by);
  const skipped = new Set<string>();
  const keep = async (imgs: Img[], name: string): Promise<Att[]> => {
    const atts: Att[] = [];
    for (const [i, im] of imgs.slice(0, 30).entries()) {
      let data: Buffer, type: string;
      if ("fetch" in im) {
        if (!/^https:\/\/(docs\.google\.com|lh\d\.googleusercontent\.com)\//.test(im.fetch)) continue;
        try { const r = await get(im.fetch, 15_000_000); data = r.bytes; type = (r.type ?? "image/png").split(";")[0]; } catch { skipped.add("Some pictures couldn't be fetched"); continue; }
      } else ({ data, type } = im);
      const ext = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" }[type];
      if (!ext) { skipped.add("Pictures of a kind Questhand doesn't keep"); continue; }
      const r = await storeBytes(by, used, data, ext);
      if (!r.ok) { skipped.add(r.error); continue; }
      used += r.size;
      atts.push({ kind: "image", url: r.url, name: imgs.length > 1 ? `${name} ${i + 1}` : name });
    }
    return atts;
  };
  const title = String(b.name ?? "").slice(0, 100) || out.title || "Picture";
  const reply: ConvertReply = {
    ok: true, kind: g.kind, ...out, images: await keep(out.images, title),
    cards: out.cards ? await Promise.all(out.cards.map(async (c) => ({ title: c.title, body: c.body, videos: c.videos, notes: c.notes, questions: c.questions, images: await keep(c.images, c.title) }))) : undefined,
    lost: [...out.lost, ...skipped],
  };
  return Response.json(reply);
}
