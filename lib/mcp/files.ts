// Files a teacher's AI adds to cards (a picture or PDF from the web, narration it made, a video it generated), kept as
// the site's own uploads: in R2 online, or on disk here. Fetching from the web refuses private addresses, so a link
// can't be used to reach machines inside the network.
import fs from "fs/promises";
import path from "path";
import { presignPut, r2Ready } from "../blob";
import { safeGet } from "../connectors/safety";
import { ConnectorError } from "../connectors/types";
import { uid } from "../profile";
import { db, save } from "../store";
import type { Attachment } from "../types";
import { kindOf, storedName, TYPES, UPLOAD_DIR } from "../uploads";
import { ToolError, type Ctx } from "./tools";

const MAX = 25 * 1024 * 1024;
const EXT_OF: Record<string, string> = Object.fromEntries(Object.entries(TYPES).map(([ext, t]) => [t.split(";")[0], ext]).reverse());

/** Keep some bytes as an upload of this teacher's, and return it as a card attachment. */
export async function keepBytes(bytes: Buffer, mime: string, name: string, ctx: Ctx): Promise<Attachment> {
  const ext = EXT_OF[mime.split(";")[0].trim()] ?? "bin";
  if (ext === "bin") throw new ToolError(`That file type (${mime}) can't go on a card. Pictures, PDFs, audio, video and Office files can.`);
  if (bytes.length > MAX) throw new ToolError("That file is over 25 MB");
  const stored = storedName(ext);
  if (r2Ready()) {
    const put = await fetch(await presignPut(stored, TYPES[ext], bytes.length), { method: "PUT", headers: { "content-type": TYPES[ext] }, body: new Uint8Array(bytes) });
    if (!put.ok) throw new ToolError("The file couldn't be stored. Try again in a moment.");
  } else {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.writeFile(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, stored), bytes);
  }
  db().uploads[stored] = { by: `u:${ctx.user.id}`, size: bytes.length, at: Date.now() };
  save();
  return { id: uid("a-"), kind: kindOf(ext), url: `/api/upload/${stored}`, name: name.slice(0, 120), size: bytes.length };
}

/** Fetch a file from the web (a public https address, at most 25 MB; lib/connectors/safety's safeGet) and keep it. */
export async function keepFile(link: string, name: string | undefined, ctx: Ctx): Promise<Attachment> {
  let got;
  try { got = await safeGet(link, { maxBytes: MAX, timeoutMs: 30_000 }); }
  catch (e) { throw new ToolError(e instanceof ConnectorError ? `${e.message}: ${link}` : `Couldn't fetch ${link}`); }
  if (got.status < 200 || got.status >= 300) throw new ToolError(`${new URL(got.url).hostname} answered ${got.status} for that file`);
  const mime = got.type || "application/octet-stream";
  const fallback = decodeURIComponent(new URL(got.url).pathname.split("/").pop() || "file");
  return keepBytes(got.bytes, mime, name ?? fallback, ctx);
}
