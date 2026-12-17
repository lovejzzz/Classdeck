// Covers from the teacher's own AI: four paper covers it picks from what the course teaches (any AI service can, since
// it only chooses from our motifs and colours), words to search photos with, and, with a Google key, a drawn picture.
import fs from "fs/promises";
import path from "path";
import { aiOf, ask, openKey } from "./aifeedback";
import { presignGet, presignPut, r2Ready } from "./blob";
import { autoCover, COVER_COLORS, isCoverColor, isMotif, MOTIFS } from "./coverlib";
import { db, save, type User } from "./store";
import type { Course } from "./types";
import { storedName, UPLOAD_DIR } from "./uploads";
import { safeGet } from "./connectors/safety";

type Made = { covers: CoverIdea[]; photo: string; scene: string; byAi: boolean; /** The AI was asked (and paid for). */ asked: boolean };
export type CoverIdea = { motif: string; color: string; seed: number };

/** What the course is about, briefly: its name, and its weeks' and lessons' titles. */
function outline(c: Course) {
  const lines = [`Course: ${c.title}${c.subtitle ? ` (${c.subtitle})` : ""}`];
  for (const w of c.weeks.slice(0, 12)) lines.push(`- ${w.title}: ${w.lessons.slice(0, 6).map((l) => l.title).join("; ")}`);
  return lines.join("\n").slice(0, 3000);
}

/** Four paper covers for a course, words to search photos with, and a picture to draw. Without AI: from its name. */
async function makeCovers(c: Course, user: User | undefined, had?: CoverIdea[]): Promise<Made> {
  const auto = autoCover(c);
  const fallback = () => {
    const others = COVER_COLORS.filter((x) => x !== auto.color);
    const motifs = MOTIFS.filter((m) => m.words.test(`${c.title} ${c.subtitle ?? ""}`)).map((m) => m.id);
    return [auto, ...[0, 1, 2].map((i) => ({ motif: motifs[(i + 1) % motifs.length] ?? auto.motif, color: others[(auto.seed + i * 3) % others.length], seed: (auto.seed + 97 * (i + 1)) % 1000 }))];
  };
  const none = { covers: fallback(), photo: c.title, scene: c.title, byAi: false, asked: false };
  const ai = aiOf(user);
  if (!ai) return none;
  const plain = { ...none, asked: true };
  const system = "You choose cover art for a course on a learning site. Answer with JSON only, no prose.";
  const text = `${outline(c)}

Pick four different covers. Each is a paper-cut scene: one motif and one paper colour.
Motifs: ${MOTIFS.map((m) => `${m.id} (${m.name})`).join(", ")}.
Colours: ${COVER_COLORS.join(", ")}.
${had?.length ? `Already offered: ${had.map((x) => `${x.motif} in ${x.color}`).join(", ")}. Pick different ones.\n` : ""}Choose motifs that fit what this course teaches (the closest ones; repeat one in a second colour if only one fits), and colours that suit the subject.
Also give "photo": 2 to 4 words to search for a photo that fits the course, and "scene": one sentence describing a simple picture for its cover, with no words or letters in it.
Answer as {"covers":[{"motif":"…","color":"#…"}, …4], "photo":"…", "scene":"…"}`;
  try {
    const out = await ask(ai.provider, ai.key, ai.model, system, text);
    const j = JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)) as { covers?: { motif?: string; color?: string }[]; photo?: string; scene?: string };
    const covers = (j.covers ?? []).filter((x) => isMotif(x.motif) && isCoverColor(x.color)).slice(0, 4).map((x, i) => ({ motif: x.motif!, color: x.color!.toLowerCase(), seed: ((had?.[0]?.seed ?? auto.seed - 67) + 67 + 131 * i) % 1000 }));
    if (!covers.length) return plain;
    while (covers.length < 4) covers.push(fallback()[covers.length]);
    return { covers, photo: String(j.photo ?? c.title).slice(0, 60), scene: String(j.scene ?? c.title).slice(0, 300), byAi: true, asked: true };
  } catch {
    return plain;
  }
}

/** (Made if missing: a dev server started before this collection existed holds a database without it.) */
const ideasOf = () => (db().coverIdeas ??= {});
const making = new Map<string, Promise<Made>>();

/**
 * A course's cover ideas. Asking the AI costs the teacher, so it's asked once per course and the answer kept; after
 * that only when they press Four more (`again`). Ideas made from the course's name cost nothing and aren't kept, so a
 * teacher who connects an AI later still gets its ideas. Two pages opening at once share one request.
 */
export async function suggestCovers(c: Course, user: User | undefined, again = false): Promise<Made & { cached: boolean; drawn: { url: string; by: string }[] }> {
  const kept = ideasOf()[c.id];
  const drawn = kept?.drawn ?? [];
  if (kept?.covers.length && !again) return { ...kept, asked: true, cached: true, drawn };
  const key = `${c.id}:${user?.id ?? ""}`;
  let job = making.get(key);
  if (!job) {
    // Four more: the motifs it already offered, so it picks others.
    job = makeCovers(c, user, again ? kept?.covers : undefined).finally(() => making.delete(key));
    making.set(key, job);
  }
  const made = await job;
  const had = ideasOf()[c.id];
  // A failed ask keeps the ideas there were.
  if (made.asked && (made.byAi || !had?.covers.length)) {
    ideasOf()[c.id] = { covers: made.covers, photo: made.photo, scene: made.scene, byAi: made.byAi, ...(had?.drawn ? { drawn: had.drawn } : {}) };
    save(c.id);
  }
  return { ...made, cached: false, drawn: had?.drawn ?? [] };
}

/** The teacher's Google key, if they have one saved (in use or not). */
export function googleKey(user: User | undefined): string | null {
  if (!user?.ai) return null;
  if (user.ai.provider === "gemini") return user.ai.key ? openKey(user.ai.key) : null;
  const g = user.ai.saved?.gemini;
  return g ? openKey(g.key) : null;
}

/** The teacher's OpenAI key, if they have one saved (in use or not). */
export function openaiKey(user: User | undefined): string | null {
  if (!user?.ai) return null;
  if (user.ai.provider === "openai") return user.ai.key ? openKey(user.ai.key) : null;
  const o = user.ai.saved?.openai;
  return o ? openKey(o.key) : null;
}
/** Which of the teacher's services draws pictures: Gemini when they have a Google key, else ChatGPT. */
export const drawsWith = (user: User | undefined): "gemini" | "openai" | null => {
  // (A model picked by hand in Settings → AI, Custom, if its key is still there.)
  const picked = user?.ai?.picks?.image?.provider;
  if (picked === "gemini" && googleKey(user)) return "gemini";
  if (picked === "openai" && openaiKey(user)) return "openai";
  return googleKey(user) ? "gemini" : openaiKey(user) ? "openai" : null;
};
/** The picture model picked by hand for this service, if any. */
const pickedDrawing = (user: User | undefined, p: "gemini" | "openai") => (user?.ai?.picks?.image?.provider === p ? user.ai.picks.image.model : undefined);

/** OpenAI's newest picture model the key can use (gpt-image-…), if any. */
async function openaiDrawingModel(key: string): Promise<string | null> {
  const r = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const j = r?.ok ? ((await r.json()) as { data?: { id: string; created?: number }[] }) : {};
  const ok = (j.data ?? []).filter((m) => /^gpt-image/.test(m.id) && !/mini/.test(m.id)).sort((a, b) => (b.created ?? 0) - (a.created ?? 0));
  return ok[0]?.id ?? (r?.ok ? null : "gpt-image-1");
}
/** A picture drawn by ChatGPT (from a picture they already have, when given): its bytes. */
async function drawWithOpenai(key: string, prompt: string, wide: boolean, from: { data: string; mimeType: string } | null, picked?: string): Promise<{ bytes: Buffer; mimeType: string; model: string }> {
  const model = picked ?? await openaiDrawingModel(key);
  if (!model) throw new CoverError("Your OpenAI key doesn’t offer a model that draws pictures.");
  const size = wide ? "1536x1024" : "1024x1024";
  let r: Response | null;
  if (from) {
    const form = new FormData();
    form.append("model", model);
    form.append("prompt", `Change this picture: ${prompt}. Keep everything else about it the same (its style, what's in it, where things are). No words, letters or numbers anywhere in the picture.`);
    form.append("size", size);
    form.append("image", new Blob([Buffer.from(from.data, "base64")], { type: from.mimeType }), `picture.${from.mimeType.split("/")[1] ?? "png"}`);
    r = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(120_000) }).catch(() => null);
  } else {
    r = await fetch("https://api.openai.com/v1/images/generations", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model, prompt, size, n: 1 }), signal: AbortSignal.timeout(120_000) }).catch(() => null);
  }
  if (!r) throw new CoverError("OpenAI didn’t answer in time. Try again.");
  if (!r.ok) throw new CoverError(r.status === 429 || r.status === 402 ? "Your OpenAI key is over its limit or out of credit." : `OpenAI couldn’t draw it (${r.status}).`);
  const j = (await r.json()) as { data?: { b64_json?: string }[] };
  const b64 = j.data?.[0]?.b64_json;
  if (!b64) throw new CoverError("OpenAI sent no picture back (it may have been stopped by its safety rules). Try again.");
  return { bytes: Buffer.from(b64, "base64"), mimeType: "image/png", model };
}

/** A Google model that draws pictures, if the key has one (and the name Google gives it, "Nano Banana 3"). */
async function googleDrawing(key: string): Promise<{ id: string; name: string } | null> {
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  const j = r?.ok ? ((await r.json()) as { models?: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] }) : {};
  const ok = (j.models ?? []).filter((m) => /gemini.*image/.test(m.name) && !/tts|preview-tts/.test(m.name) && m.supportedGenerationMethods?.includes("generateContent"));
  // The newest that isn't a preview, else the newest.
  const sorted = ok.sort((a, b) => b.name.localeCompare(a.name));
  const m = sorted.find((x) => !/preview|exp/.test(x.name)) ?? sorted[0];
  return m ? { id: m.name, name: m.displayName?.trim() || m.name.replace("models/", "") } : null;
}
async function drawingModel(key: string): Promise<string | null> {
  return (await googleDrawing(key))?.id ?? null;
}
/** "gpt-image-2.6" as people say it: "GPT Image 2.6". */
const openaiName = (id: string) => id.replace(/^gpt-image/, "GPT Image").replace(/-/g, " ").replace(/\s+/g, " ").trim();

/** (Settings → AI) The model that draws the teacher's pictures, by name: the one drawPicture would use now. Asked of
 *  the service, so it moves on by itself as new models come; kept an hour. */
const drawingNames = new Map<string, { at: number; v: { provider: "gemini" | "openai"; id: string; name: string } | null }>();
export async function drawingModelName(user: User | undefined): Promise<{ provider: "gemini" | "openai"; id: string; name: string } | null> {
  const by = drawsWith(user);
  if (!by || !user) return null;
  const kept = drawingNames.get(`${user.id}:${by}:${pickedDrawing(user, by) ?? ""}`);
  if (kept && Date.now() - kept.at < 3600_000) return kept.v;
  let v: { provider: "gemini" | "openai"; id: string; name: string } | null = null;
  const pick = pickedDrawing(user, by);
  if (pick) v = { provider: by, id: pick, name: by === "openai" ? openaiName(pick) : pick };
  else if (by === "gemini") { const g = await googleDrawing(googleKey(user)!); if (g) v = { provider: "gemini", id: g.id.replace("models/", ""), name: g.name }; }
  else { const id = await openaiDrawingModel(openaiKey(user)!); if (id) v = { provider: "openai", id, name: openaiName(id) }; }
  drawingNames.set(`${user.id}:${by}:${pickedDrawing(user, by) ?? ""}`, { at: Date.now(), v });
  return v;
}

export class CoverError extends Error {}

/** The bytes of a picture already on a card or a cover (one of ours, or an https address), to draw from. */
async function pictureBytes(src: string): Promise<{ data: string; mimeType: string } | null> {
  const mine = /^\/api\/upload\/([\w.-]+)$/.exec(src)?.[1];
  let r: Response | null = null;
  if (mine) {
    if (r2Ready()) r = await fetch(await presignGet(mine), { signal: AbortSignal.timeout(20_000) }).catch(() => null);
    else {
      const b = await fs.readFile(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, mine)).catch(() => null);
      const ext = mine.split(".").pop() ?? "png";
      return b ? { data: b.toString("base64"), mimeType: ext === "jpg" ? "image/jpeg" : `image/${ext}` } : null;
    }
  } else if (/^https:\/\//i.test(src)) {
    // (Any https address a card holds: through safeGet, so it can't make the server reach inside the network.)
    const g = await safeGet(src, { maxBytes: 10_000_000, timeoutMs: 20_000 }).catch(() => null);
    if (!g || g.status !== 200 || !/^image\/(png|jpe?g|webp|gif)/.test(g.type) || !g.bytes.length) return null;
    return { data: g.bytes.toString("base64"), mimeType: g.type.split(";")[0] };
  }
  const ext = mine?.split(".").pop()?.toLowerCase();
  const type = mine ? (ext === "jpg" || ext === "jpeg" ? "image/jpeg" : `image/${ext}`) : r?.headers.get("content-type") ?? "";
  if (!r?.ok || !/^image\/(png|jpe?g|webp|gif)/.test(type)) return null;
  const b = Buffer.from(await r.arrayBuffer());
  return b.length && b.length < 10_000_000 ? { data: b.toString("base64"), mimeType: type.split(";")[0] } : null;
}

/** Draw a picture with the teacher's Google key (from a picture they already have, when given) and keep it as an
 *  upload of theirs. */
export async function drawPicture(user: User, prompt: string, opts: { wide?: boolean; from?: string } = {}): Promise<{ url: string; by: string }> {
  const key = drawsWith(user) === "gemini" ? googleKey(user) : null;
  const from = opts.from ? await pictureBytes(opts.from) : null;
  if (opts.from && !from) throw new CoverError("The picture there now couldn’t be read to draw from: describe the whole picture to draw instead.");
  // No Google key: ChatGPT draws it, with an OpenAI key.
  if (!key) {
    const ok = openaiKey(user);
    if (!ok) throw new CoverError("Drawing a picture needs a ChatGPT or Gemini key in Settings → AI.");
    const made = await drawWithOpenai(ok, prompt, !!opts.wide, from, pickedDrawing(user, "openai"));
    return { url: await keepPicture(user, made.bytes, "png", made.mimeType), by: `Drawn by ${made.model}` };
  }
  const pick = pickedDrawing(user, "gemini");
  const model = pick ? `models/${pick}` : await drawingModel(key);
  if (!model) throw new CoverError("Your Google key doesn’t offer a model that draws pictures.");
  const parts = from ? [{ inlineData: from }, { text: `Change this picture: ${prompt}. Keep everything else about it the same (its style, what's in it, where things are). No words, letters or numbers anywhere in the picture.` }] : [{ text: prompt }];
  const call = (withShape: boolean) => fetch(`https://generativelanguage.googleapis.com/v1beta/${model}:generateContent`, {
    method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseModalities: ["IMAGE"], ...(withShape ? { imageConfig: { aspectRatio: opts.wide ? "16:9" : "4:3" } } : {}) } }),
  }).catch(() => null);
  let r = await call(true);
  if (r?.status === 400) r = await call(false);
  if (!r) throw new CoverError("Google didn’t answer in time. Try again.");
  if (!r.ok) throw new CoverError(r.status === 429 ? "Your Google key is over its limit or out of credit." : `Google couldn’t draw it (${r.status}).`);
  const j = (await r.json()) as { candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] } }[] };
  const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!part?.data) throw new CoverError("Google sent no picture back (it may have been stopped by its safety rules). Try again.");
  const bytes = Buffer.from(part.data, "base64");
  const ext = /jpe?g/.test(part.mimeType ?? "") ? "jpg" : /webp/.test(part.mimeType ?? "") ? "webp" : "png";
  return { url: await keepPicture(user, bytes, ext, ext === "jpg" ? "image/jpeg" : `image/${ext}`), by: `Drawn by ${model.replace("models/", "")}` };
}

/** A drawn picture kept as an upload of the teacher's: its address. */
async function keepPicture(user: User, bytes: Buffer, ext: string, type: string): Promise<string> {
  const stored = storedName(ext);
  if (r2Ready()) {
    const put = await fetch(await presignPut(stored, type, bytes.length), { method: "PUT", headers: { "content-type": type }, body: new Uint8Array(bytes) });
    if (!put.ok) throw new CoverError("The picture couldn’t be stored. Try again.");
  } else {
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    await fs.writeFile(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, stored), bytes);
  }
  db().uploads[stored] = { by: `u:${user.id}`, size: bytes.length, at: Date.now() };
  save();
  return `/api/upload/${stored}`;
}

/** Draw a cover with the teacher's Google key and keep it as an upload of theirs. */
export async function drawCover(c: Course, user: User, scene: string): Promise<{ url: string; by: string }> {
  const prompt = `A wide cover illustration for a course called “${c.title}”${c.subtitle ? ` (${c.subtitle})` : ""}: ${scene}. Soft, friendly, uncluttered, plenty of calm space, gentle colours. No words, letters or numbers anywhere in the picture.`;
  const made = await drawPicture(user, prompt, { wide: true });
  const kept = ideasOf()[c.id];
  ideasOf()[c.id] = { ...(kept ?? { covers: [], photo: c.title, scene, byAi: false }), drawn: [made, ...(kept?.drawn ?? [])].slice(0, 4) };
  save(c.id);
  return made;
}
