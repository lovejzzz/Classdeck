// The sample takes for /dev/video-editor, from .dev-samples/ (never in production).
import fs from "node:fs/promises";
import path from "node:path";

type Ctx = { params: Promise<{ name: string }> };
const FILES: Record<string, string> = { screen: "screen.mp4", cam: "cam.mp4", tab: "tab.m4a" };

export async function GET(_request: Request, { params }: Ctx) {
  if (process.env.NODE_ENV === "production") return new Response("Not found", { status: 404 });
  const file = FILES[(await params).name];
  if (!file) return new Response("Not found", { status: 404 });
  const bytes = await fs.readFile(path.join(/*turbopackIgnore: true*/ process.cwd(), ".dev-samples", file)).catch(() => null);
  if (!bytes) return new Response("Make the samples first (.dev-samples/)", { status: 404 });
  return new Response(new Uint8Array(bytes), { headers: { "content-type": file.endsWith(".m4a") ? "audio/mp4" : "video/mp4", "cache-control": "no-store" } });
}
