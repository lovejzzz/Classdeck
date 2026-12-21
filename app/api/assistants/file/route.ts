// A file for an assistant to read (a rubric, a model answer, notes): its words are taken out and kept with the
// assistant; the file itself isn't kept. PDFs, Word documents, Markdown and plain text.
import crypto from "crypto";
import { getSession, teacherOf, throttled, unauthorized } from "@/lib/auth";
import { assistantsOf } from "@/lib/assistants";
import { aiOf, ask, AiError, type Media } from "@/lib/aifeedback";
import { readOutline } from "@/lib/docimport";
import { save } from "@/lib/store";

const MAX = 10 * 1024 * 1024;
const IMAGE_EXT: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };

/** A picture, or a scan with no words to take out: the teacher's own AI looks at it once and writes down what's in it. */
async function readWithAi(t: Parameters<typeof aiOf>[0], m: Media): Promise<string> {
  const setup = aiOf(t);
  if (!setup) throw new AiError("Connect your AI in Settings first: it reads pictures and scans for your assistant.");
  return ask(setup.provider, setup.key, setup.model,
    "You read a file a teacher gave their teaching assistant, so the assistant can use it later without seeing it. Write down everything in it: every word, exactly (headings as Markdown headings, lists as lists, tables as Markdown tables), and describe every picture, diagram or chart in a sentence or two, in [square brackets], where it appears. No comments of your own.",
    `The file: ${m.name ?? "a file"}. Write down what's in it.`, undefined, setup.thinking, [m]);
}

async function wordsOf(buf: Buffer, name: string): Promise<{ text: string; pages?: number }> {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { totalPages, text } = await extractText(pdf, { mergePages: true });
    return { text: String(text).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), pages: totalPages };
  }
  if (ext === "csv") return { text: buf.toString("utf8") };
  if (["docx", "md", "markdown", "txt"].includes(ext)) return { text: readOutline(buf, name).map((l) => (l.level ? `${"#".repeat(l.level)} ${l.text}` : l.bullet ? `- ${l.text}` : l.text)).join("\n") };
  if (IMAGE_EXT[ext]) return { text: "" };
  throw new Error("Use a PDF, a Word document (.docx), Markdown, a text file or a picture");
}

export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  // (Reading a file is work for the server: not too many at once from one account.)
  if (throttled(`readfile:${t.id}`, 40)) return Response.json({ ok: false, error: "That’s a lot of files at once. Try again in a few minutes." }, { status: 429 });
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const id = String(form?.get("id") ?? "");
  const a = assistantsOf(t).find((x) => x.id === id);
  if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
  if (!(file instanceof File)) return Response.json({ ok: false, error: "Pick a file" }, { status: 400 });
  if (file.size > MAX) return Response.json({ ok: false, error: "That file is over 10 MB" }, { status: 400 });
  let read: { text: string; pages?: number; looked?: boolean };
  const bytes = Buffer.from(await file.arrayBuffer());
  try { read = await wordsOf(bytes, file.name); }
  catch (e) { return Response.json({ ok: false, error: e instanceof Error && /^Use /.test(e.message) ? e.message : "Couldn’t read that file" }, { status: 400 }); }
  // A picture, or a PDF with no words in it (a scan): the AI reads it.
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (!read.text.trim() && (IMAGE_EXT[ext] || ext === "pdf")) {
    try { read = { ...read, text: await readWithAi(t, { bytes, mime: IMAGE_EXT[ext] ?? "application/pdf", name: file.name }), looked: true }; }
    catch (e) { return Response.json({ ok: false, error: e instanceof AiError ? e.message : "Couldn’t read that file" }, { status: 400 }); }
  }
  if (!read.text.trim()) return Response.json({ ok: false, error: "There's nothing in that file to read" }, { status: 400 });
  const name = file.name.replace(/[\\/:*?"<>|]/g, "-").slice(0, 80);
  // Given on a card: for that card only.
  const cardId = String(form?.get("card") ?? "").slice(0, 40), cardTitle = String(form?.get("cardTitle") ?? "").slice(0, 120);
  const card = cardId ? { id: cardId, title: cardTitle || "a card" } : undefined;
  (a.files ??= []).push({ id: `af-${crypto.randomBytes(5).toString("hex")}`, name, kind: "upload", text: read.text.slice(0, 40_000), at: Date.now(), ...(read.pages ? { pages: read.pages } : {}), ...(read.looked ? { looked: true } : {}), ...(card ? { card } : {}) });
  // Up to 20 of its own, and 5 for each card.
  const own = a.files.filter((f) => !f.card).slice(-20);
  const perCard = new Map<string, number>();
  const onCards = a.files.filter((f) => f.card).reverse().filter((f) => { const n = (perCard.get(f.card!.id) ?? 0) + 1; perCard.set(f.card!.id, n); return n <= 5; }).reverse();
  a.files = a.files.filter((f) => own.includes(f) || onCards.includes(f));
  save();
  return Response.json({ ok: true, assistant: a });
}
