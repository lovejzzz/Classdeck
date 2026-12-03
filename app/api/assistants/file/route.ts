// A file for an assistant to read (a rubric, a model answer, notes): its words are taken out and kept with the
// assistant; the file itself isn't kept. PDFs, Word documents, Markdown and plain text.
import crypto from "crypto";
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { assistantsOf } from "@/lib/assistants";
import { readOutline } from "@/lib/docimport";
import { save } from "@/lib/store";

const MAX = 10 * 1024 * 1024;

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
  throw new Error("Use a PDF, a Word document (.docx), Markdown or a text file");
}

export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const id = String(form?.get("id") ?? "");
  const a = assistantsOf(t).find((x) => x.id === id);
  if (!a) return Response.json({ ok: false, error: "That assistant isn’t here any more" }, { status: 404 });
  if (!(file instanceof File)) return Response.json({ ok: false, error: "Pick a file" }, { status: 400 });
  if (file.size > MAX) return Response.json({ ok: false, error: "That file is over 10 MB" }, { status: 400 });
  let read: { text: string; pages?: number };
  try { read = await wordsOf(Buffer.from(await file.arrayBuffer()), file.name); }
  catch (e) { return Response.json({ ok: false, error: e instanceof Error && /^Use /.test(e.message) ? e.message : "Couldn’t read that file" }, { status: 400 }); }
  if (!read.text.trim()) return Response.json({ ok: false, error: "There are no words in that file to read (a scan, maybe?)" }, { status: 400 });
  const name = file.name.replace(/[\\/:*?"<>|]/g, "-").slice(0, 80);
  // Given on a card: for that card only.
  const cardId = String(form?.get("card") ?? "").slice(0, 40), cardTitle = String(form?.get("cardTitle") ?? "").slice(0, 120);
  const card = cardId ? { id: cardId, title: cardTitle || "a card" } : undefined;
  (a.files ??= []).push({ id: `af-${crypto.randomBytes(5).toString("hex")}`, name, kind: "upload", text: read.text.slice(0, 40_000), at: Date.now(), ...(read.pages ? { pages: read.pages } : {}), ...(card ? { card } : {}) });
  // Up to 20 of its own, and 5 for each card.
  const own = a.files.filter((f) => !f.card).slice(-20);
  const perCard = new Map<string, number>();
  const onCards = a.files.filter((f) => f.card).reverse().filter((f) => { const n = (perCard.get(f.card!.id) ?? 0) + 1; perCard.set(f.card!.id, n); return n <= 5; }).reverse();
  a.files = a.files.filter((f) => own.includes(f) || onCards.includes(f));
  save();
  return Response.json({ ok: true, assistant: a });
}
