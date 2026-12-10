// Bytes the server itself keeps as an upload (a picture from a Google file turned into a card): into storage online
// (R2), else into .data/uploads, counted against the uploader's space as their own uploads are.
import fs from "fs/promises";
import path from "path";
import { presignPut, r2Ready } from "./blob";
import { db, save } from "./store";
import { fmtMB, kindOf, limits, storedName, TYPES, UPLOAD_DIR } from "./uploads";

export async function storeBytes(by: string, used: number, bytes: Buffer, ext: string): Promise<{ ok: true; url: string; size: number; kind: ReturnType<typeof kindOf> } | { ok: false; error: string }> {
  const lim = limits(by, r2Ready());
  if (!TYPES[ext]) return { ok: false, error: "That kind of file isn't supported" };
  if (bytes.length > lim.file) return { ok: false, error: `A picture over ${fmtMB(lim.file)} was left out` };
  if (used + bytes.length > lim.total) return { ok: false, error: `Your ${fmtMB(lim.total)} of uploads is full` };
  const name = storedName(ext);
  if (r2Ready()) {
    const type = TYPES[ext].split(";")[0];
    const put = await presignPut(name, type, bytes.length);
    const r = await fetch(put, { method: "PUT", headers: { "Content-Type": type }, body: new Uint8Array(bytes) });
    if (!r.ok) return { ok: false, error: "A picture couldn't be stored" };
  } else {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.writeFile(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, name), bytes);
  }
  db().uploads[name] = { by, size: bytes.length, at: Date.now() };
  save();
  return { ok: true, url: `/api/upload/${name}`, size: bytes.length, kind: kindOf(ext) };
}
