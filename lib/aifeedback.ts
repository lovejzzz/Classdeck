// AI feedback on handed-in work, with each teacher's own key (Settings → AI): Claude, ChatGPT or Gemini. Gemini also
// watches a video itself. Runs in the background after a student hands in; the student sees it on the card.
import { aiWhy } from "./aiwhy";
import { noteTrouble, troubled, troubleFixed } from "./aitrouble";
import { spawn } from "child_process";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import Anthropic from "@anthropic-ai/sdk";
import { presignGet, r2Ready } from "./blob";
import { db, inPreview, save } from "./store";
import { UPLOAD_DIR, TYPES } from "./uploads";
import { AUDIO_MODEL, OLD_VOICES, VOICE_MODELS, claudeThinks, thinkingFor, type AiModel, type AiProvider, type AiStatus, type JobModels, type Picks, type Thinking } from "./aimeta";
import { feedbackPrompt, labelsFor, tidyFeedback, type FeedbackInput } from "./aiprompt";
import { aiPartsOf } from "./peerparts";
import { enrich } from "./catalog";
import { assistantFor, knowledgeOf, personaOf, reminderOf } from "./assistants";
import type { Attachment, Course, Module, Progress } from "./types";
import { feedbackViz } from "./viz";

// ——— Keys at rest: encrypted with the server's own secret (AI_KEY_SECRET, or a file made once in .data). ———

function secret(): Buffer {
  if (process.env.AI_KEY_SECRET) return crypto.createHash("sha256").update(process.env.AI_KEY_SECRET).digest();
  const file = path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "ai-secret");
  try { return Buffer.from(fs.readFileSync(file, "utf8").trim(), "hex"); } catch { /* make one */ }
  const key = crypto.randomBytes(32);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, key.toString("hex"), { mode: 0o600 });
  return key;
}
/** A signature with the server's own secret (for what it hands out and must know again: an AI app's registration). */
export function signed(text: string): string {
  return crypto.createHmac("sha256", crypto.createHash("sha256").update(Buffer.concat([secret(), Buffer.from("questhand-sign")])).digest()).update(text).digest("base64url");
}
export function sealKey(key: string): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", secret(), iv);
  const enc = Buffer.concat([c.update(key, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), enc].map((b) => b.toString("base64")).join(".");
}
export function openKey(sealed: string): string | null {
  try {
    const [iv, tag, enc] = sealed.split(".").map((x) => Buffer.from(x, "base64"));
    const d = crypto.createDecipheriv("aes-256-gcm", secret(), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(enc), d.final()]).toString("utf8");
  } catch { return null; }
}

export class AiError extends Error {
  /** The key is out of credit or over a limit: the teacher's Settings shows it. */
  constructor(message: string, readonly quota?: string) { super(message); }
}
const why = (status: number, provider: string) =>
  status === 401 || status === 403 ? `${provider} didn’t accept the key. Check it in Settings → AI.`
  // (A plain 429 is a rate limit: too many requests at once, gone in a minute. Out of credit says so in its body, and is
  // sorted out before this: refusal.)
  : status === 429 || status === 529 ? `${provider} is busy with this key’s requests right now (too many at once). Try again in a minute.`
  : status === 404 ? `${provider} doesn’t have that model. Pick another in Settings → AI.`
  : `${provider} had an error (${status}).`;

/** How long to wait before trying again, when a service says it's busy (or asks for a short wait); null: don't. */
function retryAfter(status: number, body: string): number | null {
  if (status === 500 || status === 502 || status === 503 || status === 504) return 4000;
  // Over a per-minute limit, with the wait it asks for: worth one more try. A daily limit or no credit isn't.
  if (status !== 429 || /per ?day|PerDay|billing|credit|insufficient/i.test(body)) return null;
  const s = Number(body.match(/"retryDelay":\s*"(\d+)(?:\.\d+)?s"/)?.[1] ?? NaN);
  return s <= 40 ? s * 1000 + 500 : null;
}
/**
 * A request to an AI service that gives up after `ms`, and tries twice more when the service is busy. Free keys and
 * busy hours get "overloaded" (503) answers that work a few seconds later.
 */
async function send(url: string, init: RequestInit, ms = 180_000): Promise<Response | null> {
  for (let tries = 0; ; tries++) {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) }).catch(() => null);
    if (!r || r.ok || tries >= 2) return r;
    const wait = retryAfter(r.status, await r.clone().text().catch(() => ""));
    if (wait === null) return r;
    await new Promise((res) => setTimeout(res, wait * (tries + 1)));
  }
}
/** What Settings says about a free key over its limit. */
const FREE_DAILY = "This is a free key, and it has used today’s requests for this model. It starts again tomorrow; turn on billing for the key to lift the limit.";
const FREE_RATE = "This is a free key, over its limit for the moment. Turn on billing for the key to lift the limit.";
/** Why a service turned a request down, in words a teacher can act on (the body says more than the status). */
async function refusal(r: Response, provider: string): Promise<AiError> {
  const body = await r.text().catch(() => "");
  if (r.status === 429 && /free.?tier/i.test(body) && /per ?day|PerDay/i.test(body))
    return new AiError(`${provider}: this free key has used today’s requests for this model. AI feedback starts again tomorrow, or turn on billing for the key to lift the limit.`, "free_daily");
  if (r.status === 429 && /free.?tier/i.test(body))
    return new AiError(`${provider}: this free key is over its limit for now. Try again in a few minutes, or turn on billing for the key.`, "free_rate");
  if (r.status === 402 || (r.status === 429 && /billing|credit|insufficient|quota/i.test(body)))
    return new AiError(`${provider} says the key is out of credit or over its limit.`, "credit");
  return new AiError(why(r.status, provider));
}

// ——— On a local server only: "claude-cli" as the Claude key runs the Claude CLI on this computer (with its own
// sign-in), and "codex-cli" as the ChatGPT key runs the Codex CLI (its own sign-in too: GPT-6.3 Astra listens to
// recordings there), so every AI feature can be tried without a key. Never on the live site. ———

export const LOCAL_KEY = "claude-cli", LOCAL_CODEX = "codex-cli";
export const isLocalCli = (provider: AiProvider, key: string) => ((provider === "anthropic" && key === LOCAL_KEY) || (provider === "openai" && key === LOCAL_CODEX)) && process.env.NODE_ENV !== "production";
const CODEX_MODELS: AiModel[] = [
  { id: "gpt-6.3-astra", name: "GPT-6.3 Astra (local Codex CLI)" },
];
const CLI_MODELS: AiModel[] = [
  { id: "claude-opus-5-5", name: "Claude Opus 5.5 (local CLI)" },
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5 (local CLI)" },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5 (local CLI)" },
];
/** Pictures and PDFs as Claude's content blocks. */
function anthropicMedia(media: Media[]) {
  return media.map((m) => isPdf(m)
    ? { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: m.bytes.toString("base64") } }
    : { type: "image" as const, source: { type: "base64" as const, media_type: m.mime as "image/png" | "image/jpeg" | "image/webp" | "image/gif", data: m.bytes.toString("base64") } });
}
/** What an ask cost, added up by whoever's counting (an assistant's turn): tokens read and written. */
export type Meter = { in: number; out: number; /** Of what was read, how much the provider had just read (and charges a fraction for). */ cached?: number; /** How many times it was asked. */ steps?: number };
const count = (meter: Meter | undefined, read: unknown, written: unknown, again?: unknown) => { if (meter) { meter.in += Number(read) || 0; meter.out += Number(written) || 0; meter.cached = (meter.cached ?? 0) + (Number(again) || 0); meter.steps = (meter.steps ?? 0) + 1; } };
function cliAsk(model: string, system: string, text: string, media: Media[] = [], meter?: Meter): Promise<string> {
  return new Promise((resolve, reject) => {
    // With pictures or PDFs, the message goes in as one stream-json line (text and blocks); its answer is the "result" line.
    const rich = media.length > 0;
    const args = ["-p", "--model", model, "--system-prompt", system, "--tools", "", "--strict-mcp-config", "--setting-sources", "",
      "--disable-slash-commands", "--no-session-persistence", ...(rich ? ["--input-format", "stream-json", "--output-format", "stream-json", "--verbose"] : ["--output-format", "json"])];
    const child = spawn(process.env.CLAUDE_CLI || "claude", args, { cwd: os.tmpdir(), stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    const timer = setTimeout(() => { child.kill(); reject(new AiError("The local Claude CLI didn’t answer in time.")); }, 240_000);
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", () => { clearTimeout(timer); reject(new AiError("Couldn’t run the local Claude CLI.")); });
    child.on("close", () => {
      clearTimeout(timer);
      try {
        const line = rich ? out.split("\n").filter((l) => l.includes('"type":"result"')).pop() ?? "" : out;
        const j = JSON.parse(line) as { result?: string; is_error?: boolean; usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number } };
        count(meter, (j.usage?.input_tokens ?? 0) + (j.usage?.cache_read_input_tokens ?? 0) + (j.usage?.cache_creation_input_tokens ?? 0), j.usage?.output_tokens, j.usage?.cache_read_input_tokens);
        if (j.is_error) return reject(new AiError(`The local Claude CLI had an error: ${String(j.result ?? "").slice(0, 200)}`));
        resolve(String(j.result ?? "").trim());
      } catch { reject(new AiError(`The local Claude CLI had an error: ${(err || out).slice(0, 200)}`)); }
    });
    child.stdin.end(rich ? JSON.stringify({ type: "user", message: { role: "user", content: [...anthropicMedia(media), { type: "text", text }] } }) + "\n" : text);
  });
}

/** The Codex CLI (local server only): the files go in a folder of their own, for it to look at and listen to. */
function codexAsk(model: string, system: string, text: string, media: Media[] = [], audio: Media[] = []): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "qh-codex-"));
  const ext = (m: Media) => m.mime.split("/")[1]?.replace("mpeg", "mp3").replace(/;.*/, "") || "bin";
  const sounds = audio.map((m, i) => { const f = `recording-${i + 1}.${ext(m)}`; fs.writeFileSync(path.join(dir, f), m.bytes); return f; });
  const pics = media.map((m, i) => { const f = path.join(dir, `${isPdf(m) ? "file" : "picture"}-${i + 1}.${ext(m)}`); fs.writeFileSync(f, m.bytes); return f; });
  const listen = sounds.length ? `\n\nThe student's recordings are in this folder: ${sounds.join(", ")}. Open each one and listen to the audio itself (not a transcript). Don't change any file; just answer.` : "";
  const out = path.join(dir, "answer.txt");
  const args = ["exec", "-m", model, "--skip-git-repo-check", "--ephemeral", "-s", "read-only", "-o", out, ...pics.filter((f) => !f.includes("/file-")).flatMap((f) => ["-i", f]), "-"];
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.CODEX_CLI || "codex", args, { cwd: dir, stdio: ["pipe", "ignore", "pipe"] });
    let err = "";
    const done = () => fs.rmSync(dir, { recursive: true, force: true });
    const timer = setTimeout(() => { child.kill(); done(); reject(new AiError("The local Codex CLI didn’t answer in time.")); }, 240_000);
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", () => { clearTimeout(timer); done(); reject(new AiError("Couldn’t run the local Codex CLI.")); });
    child.on("close", () => {
      clearTimeout(timer);
      let said = "";
      try { said = fs.readFileSync(out, "utf8").trim(); } catch { /* none */ }
      done();
      // (Out of its sign-in's usage: said as out of credit, wherever in the log it was.)
      if (said) resolve(said);
      else if (/usage limit|purchase more credits/i.test(err)) reject(new AiError("ChatGPT (the local Codex CLI) is over its usage limit.", "credit"));
      else reject(new AiError(`The local Codex CLI had an error: ${err.slice(-200)}`));
    });
    child.stdin.end(`${system}\n\n${text}${listen}`);
  });
}

// ——— The models each service offers this key, newest first. ———

export async function listModels(provider: AiProvider, key: string, fresh = false): Promise<AiModel[]> {
  if (isLocalCli(provider, key)) return enrich(provider, provider === "openai" ? CODEX_MODELS : CLI_MODELS, fresh);
  // (A model that turned down a thinking level when asked isn't offered one.)
  return (await enrich(provider, await serviceModels(provider, key), fresh)).map((m) => (m.reasons && noEffort.has(m.id) ? { ...m, reasons: false } : m));
}

/** The models the service itself lists for this key. */
async function serviceModels(provider: AiProvider, key: string): Promise<AiModel[]> {
  if (provider === "anthropic") {
    const client = new Anthropic({ apiKey: key });
    const out: AiModel[] = [];
    try {
      for await (const m of client.models.list({ limit: 100 })) out.push({ id: m.id, name: m.display_name || m.id, created: Date.parse(m.created_at) || undefined });
    } catch (e) {
      if (e instanceof Anthropic.APIError) throw new AiError(why(e.status ?? 0, "Anthropic"));
      throw new AiError("Couldn’t reach Anthropic.");
    }
    return out;
  }
  if (provider === "openai") {
    const r = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` } }).catch(() => null);
    if (!r) throw new AiError("Couldn’t reach OpenAI.");
    if (!r.ok) throw new AiError(why(r.status, "OpenAI"));
    const j = (await r.json()) as { data?: { id: string; created: number }[] };
    return (j.data ?? [])
      .filter((m) => /^(gpt-|o\d|chatgpt-)/.test(m.id) && !/(audio|realtime|live|image|tts|transcribe|search|embedding|instruct|moderation)/.test(m.id))
      .sort((a, b) => b.created - a.created)
      .map((m) => ({ id: m.id, name: m.id, created: m.created * 1000 }));
  }
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key } }).catch(() => null);
  if (!r) throw new AiError("Couldn’t reach Google.");
  if (!r.ok) throw new AiError(why(r.status, "Google"));
  const j = (await r.json()) as { models?: { name: string; displayName?: string; description?: string; supportedGenerationMethods?: string[] }[] };
  return (j.models ?? [])
    .filter((m) => m.name.includes("gemini") && m.supportedGenerationMethods?.includes("generateContent") && !/(embedding|tts|image|audio|live|transcribe|robotics|computer-use|gemma|aqa)/.test(m.name))
    .map((m) => ({ id: m.name.replace(/^models\//, ""), name: m.displayName || m.name, description: m.description?.slice(0, 400) }))
    .reverse();
}

/**
 * Does this key have credit? One tiny request (a single word back, a fraction of a cent): ready, out of credit, or
 * not accepted. Services don't tell anyone a key's balance, so this is the only way to know before students hand in.
 */
export async function probe(provider: AiProvider, key: string, model: string): Promise<AiStatus> {
  const at = Date.now();
  const credit = /credit|billing|quota|insufficient|exceeded|payment|balance/i;
  if (isLocalCli(provider, key)) return { state: "ready", at };
  try {
    if (provider === "anthropic") {
      await new Anthropic({ apiKey: key }).messages.create({ model, max_tokens: 1, messages: [{ role: "user", content: "Hi" }] });
      return { state: "ready", at };
    }
    const r = provider === "openai"
      ? await fetch("https://api.openai.com/v1/chat/completions", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model, messages: [{ role: "user", content: "Hi" }], max_completion_tokens: 16 }) })
      : await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Hi" }] }], generationConfig: { maxOutputTokens: 1 } }) });
    if (r.ok) return { state: "ready", at };
    const text = await r.text().catch(() => "");
    if (r.status === 401 || r.status === 403) return { state: "bad_key", at };
    if (r.status === 429 && /free.?tier/i.test(text)) return { state: "no_credit", at, message: /per ?day|PerDay/i.test(text) ? FREE_DAILY : FREE_RATE };
    if (r.status === 429 || r.status === 402 || credit.test(text)) return { state: "no_credit", at };
    return { state: "error", at, message: `${r.status}` };
  } catch (e) {
    if (e instanceof Anthropic.APIError) {
      if (e.status === 401 || e.status === 403) return { state: "bad_key", at };
      if (e.status === 429 || e.status === 402 || credit.test(e.message)) return { state: "no_credit", at };
      return { state: "error", at, message: `${e.status ?? ""}` };
    }
    return { state: "error", at, message: "unreachable" };
  }
}

// ——— One request: instructions, the student's words, and (Gemini or Astra) their video. ———

type Video = { bytes: Buffer; mime: string; fps: number };
/** A picture or a PDF to send with the words: every service reads both (and the local CLI too). */
export type Media = { bytes: Buffer; mime: string; name?: string };
export const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const isPdf = (m: Media) => m.mime === "application/pdf";

/**
 * What a model wrote when Google took it for a function call it couldn't read ("Malformed function call: call: {…}",
 * or "call:google:run_code ```json {…} ```"): the answer it meant, as the JSON an assistant writes. "" when there's
 * nothing whole in it.
 */
export function miscalled(message: string): string {
  const s = message.replace(/^\s*Malformed function call:\s*/i, "").trim();
  if (!s.includes("{")) return "";
  // The answer itself, wherever it is in what was written (after "call:name", inside a fence, after second thoughts):
  // the last whole object that has a reply or tools in it.
  const found = objectsIn(s);
  const whole = found.filter((o) => "reply" in o || "tools" in o).pop();
  if (whole) return JSON.stringify(whole);
  // Or just a tool's arguments, after its name ("call:google:run_code {…}").
  const name = /^(?:call\s*:\s*)?(?:[\w-]+\s*[:.]\s*)*?([a-z][\w-]*)\s*(?=```|\{)/i.exec(s)?.[1];
  const args = found.find((o) => Object.keys(o).length > 0);
  if (name && !/^call$/i.test(name) && args) return JSON.stringify({ reply: "", tools: [{ name, args }] });
  console.warn(`[ai] a misread call that couldn't be read: ${message.slice(0, 3000)}`);
  return "";
}

/** Every whole JSON object written in a text (not ones inside another), in order; slips a hand makes are put right. */
function objectsIn(text: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (let i = text.indexOf("{"), tries = 0; i >= 0 && tries < 60; tries++) {
    // Where this one closes (braces inside strings don't count).
    let depth = 0, inside = false, end = -1;
    for (let k = i; k < text.length; k++) {
      const ch = text[k];
      if (inside) { if (ch === "\\") k++; else if (ch === '"') inside = false; continue; }
      if (ch === '"') inside = true;
      else if (ch === "{") depth++;
      else if (ch === "}" && --depth === 0) { end = k; break; }
    }
    let o: unknown;
    if (end > i) { const body = text.slice(i, end + 1); try { o = JSON.parse(body); } catch { try { o = JSON.parse(mended(body)); } catch { /* not one */ } } }
    if (o && typeof o === "object" && !Array.isArray(o)) { out.push(o as Record<string, unknown>); i = text.indexOf("{", end + 1); }
    else i = text.indexOf("{", i + 1);
  }
  return out;
}

/** JSON a model wrote by hand, with its usual slips put right: control characters inside strings, \' and stray commas. */
function mended(json: string): string {
  let out = "", inside = false;
  for (let i = 0; i < json.length; i++) {
    const ch = json[i];
    if (!inside) { if (ch === '"') inside = true; out += ch; continue; }
    if (ch === "\\") {
      const next = json[i + 1];
      if (next === "'") { out += "'"; i++; }
      else if (next !== undefined && '"\\/bfnrtu'.includes(next)) { out += ch + next; i++; }
      else out += "\\\\";
      continue;
    }
    if (ch === '"') { inside = false; out += ch; continue; }
    out += ch === "\n" ? "\\n" : ch === "\r" ? "\\r" : ch === "\t" ? "\\t" : ch < " " ? " " : ch;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

/** Models that turned down an answer as JSON only, or being told not to call functions (asked plainly from then on). */
const noJson = new Set<string>(), noCalls = new Set<string>(), noEffort = new Set<string>();
/** What an assistant says to the model on a step: a part that stays the same through its turn (kept by the provider, read
 *  again for a fraction), then what's new. Olive v0.25. */
export type Said2 = { fixed: string; rest: string };
export async function ask(provider: AiProvider, key: string, model: string, system: string, words: string | Said2, video?: Video, thinking?: Thinking, media: Media[] = [], /** The answer is JSON (an assistant's turn): Google is told so, which keeps it from trying a tool call of its own and saying nothing. */ json = false, /** Counts what this ask cost, for whoever shows it. */ meter?: Meter, /** Recordings it listens to (OpenAI's Astra). */ audio: Media[] = []): Promise<string> {
  const text = typeof words === "string" ? words : words.fixed + words.rest;
  if (isLocalCli(provider, key)) return provider === "openai" ? codexAsk(model, system, text, media, audio) : cliAsk(model, system, text, media, meter);
  if (provider === "openai" && (audio.length || video)) return hearAsk(key, model, system, text, audio, thinking, media, meter, video);
  if (provider === "anthropic") {
    const client = new Anthropic({ apiKey: key, timeout: 180_000, maxRetries: 2 });
    try {
      // (Olive v0.25: the part of a step that's the same all turn — the course, the conversation — is kept too, so the
      // steps after the first read it for a tenth. Short ones aren't worth a mark: the provider keeps nothing under ~1K tokens.)
      const parts = typeof words !== "string" && words.fixed.length > 4000 && !media.length
        ? [{ type: "text" as const, text: words.fixed, cache_control: { type: "ephemeral" as const } }, ...(words.rest ? [{ type: "text" as const, text: words.rest }] : [])]
        : null;
      const content = parts ?? (media.length ? [...anthropicMedia(media), { type: "text" as const, text }] : text);
      // (An assistant's standing prompt is long and the same on every step of a turn: kept, it's read again for a tenth.)
      // How hard it thinks first (Settings → AI, Custom), the model's own way: Claude 4.6 and newer think as they see fit,
      // at an effort (low … max, the level it takes nearest the one set); older ones get a budget of thinking for the
      // level, on top of the answer's room. A model that turns either down is asked plainly from then on.
      const level = noEffort.has(model) ? undefined : thinkingFor("anthropic", model, thinking);
      const effort = level && claudeThinks(model) === "effort" ? (level as "low" | "medium" | "high" | "xhigh" | "max") : undefined;
      const budget = level && !effort ? ({ none: 0, minimal: 1024, low: 2048, medium: 6000, high: 16_000, xhigh: 24_000, max: 32_000 } as const)[level] : 0;
      // (Adaptive thinking spends from the same room as the answer: more room the harder it thinks.)
      const room = (e?: string) => (e === "max" || e === "xhigh" ? 32_000 : e === "high" ? 24_000 : 16_000);
      const once = (b: number, e?: typeof effort) => client.messages.create({ model, max_tokens: e ? room(e) : 8000 + b, ...(e ? { thinking: { type: "adaptive" as const }, output_config: { effort: e } } : b ? { thinking: { type: "enabled" as const, budget_tokens: b } } : {}), system: json && system.length > 12_000 ? [{ type: "text", text: system, cache_control: { type: "ephemeral" } }] : system, messages: [{ role: "user", content }] });
      let res;
      try { res = await once(budget, effort); }
      catch (e) { if (!(budget || effort) || !(e instanceof Anthropic.APIError) || e.status !== 400 || !/thinking|effort|output_config/i.test(e.message)) throw e; noEffort.add(model); res = await once(0); }
      count(meter, (res.usage?.input_tokens ?? 0) + (res.usage?.cache_read_input_tokens ?? 0) + (res.usage?.cache_creation_input_tokens ?? 0), res.usage?.output_tokens, res.usage?.cache_read_input_tokens);
      if (res.stop_reason === "refusal") throw new AiError("The AI declined to give feedback on this one.");
      return res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();
    } catch (e) {
      if (e instanceof AiError) throw e;
      if (e instanceof Anthropic.APIError) {
        // Out of credit is a 402, or a 400 that says so; a 429 is a rate limit (and 529, Anthropic overloaded): busy for
        // a moment, not out of credit (so no warning in the teacher's Settings, nor an email about it).
        if (e.status === 402 || (e.status === 400 && /credit balance|billing|purchase credits/i.test(e.message))) throw new AiError("Anthropic says the key is out of credit.", "credit");
        throw new AiError(why(e.status ?? 0, "Anthropic"));
      }
      throw new AiError("Couldn’t reach Anthropic.");
    }
  }
  if (provider === "openai") {
    // How hard it thinks first: an assistant's step thinks little (each step is a short decision; the default thinks for
    // seconds every step, and a turn has several). A model that takes no such setting is asked plainly from then on.
    // The level set, or the one nearest it the model takes (xhigh and max go as they are to a model that takes them).
    const effort = noEffort.has(model) ? undefined : thinkingFor("openai", model, thinking ?? (json ? "low" : undefined));
    const go = (effort?: string) => send("https://api.openai.com/v1/chat/completions", {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      // (A ceiling on what one answer can cost, as Anthropic's has: far above any real answer, thinking included.)
      body: JSON.stringify({ model, max_completion_tokens: 32_000, ...(effort ? { reasoning_effort: effort } : {}), messages: [{ role: "system", content: system }, { role: "user", content: media.length ? [
        ...media.map((m) => (isPdf(m) ? { type: "file", file: { filename: m.name || "file.pdf", file_data: `data:application/pdf;base64,${m.bytes.toString("base64")}` } } : { type: "image_url", image_url: { url: `data:${m.mime};base64,${m.bytes.toString("base64")}` } })),
        { type: "text", text },
      ] : text }] }),
    }).catch(() => null);
    let r = await go(effort);
    if (r && r.status === 400 && effort) {
      const said = await r.clone().text().catch(() => "");
      if (/reasoning_effort/i.test(said)) { noEffort.add(model); r = await go(); }
    }
    if (!r) throw new AiError("Couldn’t reach OpenAI.");
    if (!r.ok) throw await refusal(r, "OpenAI");
    const j = (await r.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } };
    count(meter, j.usage?.prompt_tokens, j.usage?.completion_tokens, j.usage?.prompt_tokens_details?.cached_tokens);
    return j.choices?.[0]?.message?.content?.trim() ?? "";
  }
  const base = "https://generativelanguage.googleapis.com";
  const parts: unknown[] = [];
  let fileName: string | undefined;
  if (video) {
    // Files API: start a resumable upload, send the bytes, wait until the video is processed.
    const start = await send(`${base}/upload/v1beta/files`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start", "X-Goog-Upload-Header-Content-Length": String(video.bytes.length), "X-Goog-Upload-Header-Content-Type": video.mime, "Content-Type": "application/json" },
      body: JSON.stringify({ file: { display_name: "student-video" } }),
    }, 60_000);
    if (!start) throw new AiError("Couldn’t reach Google.");
    if (!start.ok) throw await refusal(start, "Google");
    const url = start.headers.get("x-goog-upload-url");
    if (!url) throw new AiError("Google didn’t accept the video upload.");
    const up = await fetch(url, { method: "POST", headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" }, body: new Uint8Array(video.bytes), signal: AbortSignal.timeout(300_000) }).catch(() => null);
    if (!up?.ok) throw new AiError("The video didn’t upload to Google.");
    let file = ((await up.json()) as { file: { name: string; uri: string; state?: string; mimeType?: string } }).file;
    fileName = file.name;
    for (let i = 0; i < 60 && file.state === "PROCESSING"; i++) {
      await new Promise((res) => setTimeout(res, 2000));
      const g = await fetch(`${base}/v1beta/${file.name}`, { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
      if (g?.ok) file = (await g.json()) as typeof file;
    }
    if (file.state && file.state !== "ACTIVE") throw new AiError("Google couldn’t process the video.");
    parts.push({ file_data: { mime_type: file.mimeType ?? video.mime, file_uri: file.uri }, video_metadata: { fps: video.fps } });
  }
  for (const m of media) parts.push({ inline_data: { mime_type: m.mime, data: m.bytes.toString("base64") } });
  parts.push({ text });
  try {
    // How hard it thinks, when the teacher has set it; a model that doesn't take that level is asked again without it.
    // An assistant's turn is JSON it writes itself: Google is told so, and told not to call functions of its own
    // (it tries, with none declared, and then says nothing). A model that turns either down is asked without it.
    const call = (level?: Thinking) => {
      const config = { maxOutputTokens: 32_000, ...(level ? { thinkingConfig: { thinkingLevel: level } } : {}), ...(json && !noJson.has(model) ? { responseMimeType: "application/json" } : {}) };
      return send(`${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts }], ...(Object.keys(config).length ? { generationConfig: config } : {}), ...(json && !noCalls.has(model) ? { toolConfig: { functionCallingConfig: { mode: "NONE" } } } : {}) }),
      });
    };
    let level = thinkingFor("gemini", model, thinking);
    let r = await call(level);
    for (let tries = 0; r && r.status === 400 && tries < 3; tries++) {
      const said = await r.clone().text().catch(() => "");
      const before = `${level}|${noJson.has(model)}|${noCalls.has(model)}`;
      if (level && /thinking/i.test(said)) { level = undefined; noEffort.add(model); }
      else if (json && !noCalls.has(model)) { noCalls.add(model); console.warn(`[ai] ${model} doesn't take "no function calls": ${said.slice(0, 200).replace(/\s+/g, " ")}`); }
      else if (json && !noJson.has(model)) { noJson.add(model); console.warn(`[ai] ${model} doesn't take JSON-only answers: ${said.slice(0, 200).replace(/\s+/g, " ")}`); }
      if (before === `${level}|${noJson.has(model)}|${noCalls.has(model)}`) break;
      r = await call(level);
    }
    if (!r) throw new AiError("Google didn’t answer in time. Hand it in again to retry.");
    if (!r.ok) throw await refusal(r, "Google");
    const j = (await r.json()) as { candidates?: { finishReason?: string; finishMessage?: string; content?: { parts?: { text?: string; thought?: boolean; functionCall?: { name?: string; args?: unknown } }[] } }[]; promptFeedback?: unknown; usageMetadata?: { promptTokenCount?: number; totalTokenCount?: number; cachedContentTokenCount?: number } };
    count(meter, j.usageMetadata?.promptTokenCount, Math.max(0, (j.usageMetadata?.totalTokenCount ?? 0) - (j.usageMetadata?.promptTokenCount ?? 0)), j.usageMetadata?.cachedContentTokenCount);
    const got = j.candidates?.[0]?.content?.parts ?? [];
    const said = got.filter((p) => !p.thought).map((p) => p.text ?? "").join("").trim();
    if (said) return said;
    // It called a function its own way instead of writing the JSON: the same call, put the way an assistant writes it.
    const calls = got.flatMap((p) => (p.functionCall?.name ? [{ name: p.functionCall.name.replace(/^.*[.:]/, ""), args: p.functionCall.args && typeof p.functionCall.args === "object" ? p.functionCall.args : {} }] : []));
    if (json && calls.length) return JSON.stringify({ reply: "", tools: calls });
    // …or a call with no name, the whole answer inside it; or one Google couldn't read as a call of its own, and
    // handed back as words: what was written is there to be read.
    const whole = got.map((p) => p.functionCall?.args).find((a) => a && typeof a === "object" && ("reply" in a || "tools" in a));
    if (json && whole) return JSON.stringify(whole);
    const meant = json ? miscalled(j.candidates?.[0]?.finishMessage ?? "") : "";
    if (meant) return meant;
    // Nothing said (a stop for its own reasons, or all of its room spent thinking): noted here, so the cause can be read.
    console.warn(`[ai] ${model} gave no text: finish ${j.candidates?.[0]?.finishReason ?? "none"}${j.candidates?.[0]?.finishMessage ? ` (${j.candidates[0].finishMessage.length} chars: ${j.candidates[0].finishMessage.slice(0, 300).replace(/\s+/g, " ")} … ${j.candidates[0].finishMessage.slice(-80).replace(/\s+/g, " ")})` : ""}, parts ${JSON.stringify(got.map((p) => (p.functionCall ? JSON.stringify(p.functionCall).slice(0, 300) : Object.keys(p))))}, feedback ${JSON.stringify(j.promptFeedback ?? null)}, usage ${JSON.stringify(j.usageMetadata ?? null)}`);
    return said;
  } finally {
    // The video isn't kept at Google longer than the feedback takes.
    if (fileName) void fetch(`${base}/v1beta/${fileName}`, { method: "DELETE", headers: { "x-goog-api-key": key } }).catch(() => {});
  }
}


/**
 * One request with recordings for it to listen to, or a video to watch: OpenAI's Responses API (GPT-6.3 Astra hears audio
 * and watches video there), the recordings as data, the video as an uploaded file, with any pictures and PDFs, and the words.
 */
async function hearAsk(key: string, model: string, system: string, text: string, audio: Media[], thinking: Thinking | undefined, media: Media[], meter?: Meter, video?: Video): Promise<string> {
  const data = (m: Media) => `data:${m.mime};base64,${m.bytes.toString("base64")}`;
  // A video is uploaded to OpenAI first (Files API), watched with its video_read tool, and deleted once it's answered.
  let fileId: string | undefined;
  if (video) {
    const form = new FormData();
    form.append("purpose", "user_data");
    form.append("expires_after[anchor]", "created_at");
    form.append("expires_after[seconds]", "3600");
    form.append("file", new Blob([new Uint8Array(video.bytes)], { type: video.mime }), `student-video.${video.mime.split("/")[1]?.replace(/;.*/, "").replace("quicktime", "mov") || "mp4"}`);
    const up = await fetch("https://api.openai.com/v1/files", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form, signal: AbortSignal.timeout(300_000) }).catch(() => null);
    if (!up) throw new AiError("Couldn’t reach OpenAI.");
    if (!up.ok) throw await refusal(up, "OpenAI");
    fileId = ((await up.json()) as { id?: string }).id;
    if (!fileId) throw new AiError("OpenAI didn’t accept the video upload.");
  }
  const content = [
    ...(fileId ? [{ type: "input_video_reference", execution: "server", file_id: fileId }] : []),
    ...media.map((m) => (isPdf(m) ? { type: "input_file", filename: m.name || "file.pdf", file_data: data(m) } : { type: "input_image", image_url: data(m) })),
    ...audio.map((m) => ({ type: "input_audio", audio_url: data(m) })),
    { type: "input_text", text },
  ];
  const go = (effort?: string) => send("https://api.openai.com/v1/responses", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model, instructions: system, max_output_tokens: 32_000, ...(effort ? { reasoning: { effort } } : {}), ...(fileId ? { tools: [{ type: "video_read", execution: "server" }] } : {}), input: [{ role: "user", content }] }),
  }).catch(() => null);
  try {
    const effort = noEffort.has(model) ? undefined : thinkingFor("openai", model, thinking);
    let r = await go(effort);
    if (r && r.status === 400 && effort) {
      const said = await r.clone().text().catch(() => "");
      if (/reasoning|effort/i.test(said)) { noEffort.add(model); r = await go(); }
    }
    if (!r) throw new AiError("Couldn’t reach OpenAI.");
    if (!r.ok) throw await refusal(r, "OpenAI");
    const j = (await r.json()) as { output?: { type?: string; content?: { type?: string; text?: string }[] }[]; usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } } };
    count(meter, j.usage?.input_tokens, j.usage?.output_tokens, j.usage?.input_tokens_details?.cached_tokens);
    return (j.output ?? []).filter((o) => o.type === "message").flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text ?? "").join("\n").trim();
  } finally {
    // The video isn't kept at OpenAI longer than the feedback takes (and it expires in an hour regardless).
    if (fileId) void fetch(`https://api.openai.com/v1/files/${fileId}`, { method: "DELETE", headers: { Authorization: `Bearer ${key}` } }).catch(() => {});
  }
}

/** An uploaded file's bytes (from this computer's disk, or the storage bucket). */
export const uploadBytes = (a: Attachment) => videoBytes(a);
async function videoBytes(a: Attachment): Promise<Buffer | null> {
  const name = a.url.match(/^\/api\/upload\/([a-z0-9]+\.[a-z0-9]{1,5})$/)?.[1];
  if (!name) return null;
  try { return fs.readFileSync(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, name)); } catch { /* maybe in R2 */ }
  if (!r2Ready()) return null;
  const r = await fetch(await presignGet(name)).catch(() => null);
  if (!r?.ok) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  return buf.length <= 300 * 1024 * 1024 ? buf : null;
}

/** Whether a card gives AI feedback right now: switched on for the card, and the course's owner has set up AI. */
export type AiUse = { provider: AiProvider; key: string; model: string; thinking?: Thinking };
/** The AI a person has in use (Settings → AI), with its key opened, or null. */
export function aiOf(user: { ai?: { provider: AiProvider; key: string; model: string; thinking?: Thinking } } | undefined): AiUse | null {
  const ai = user?.ai;
  const key = ai ? openKey(ai.key) : null;
  return ai && key ? { provider: ai.provider, key, model: ai.model, ...(ai.thinking ? { thinking: ai.thinking } : {}) } : null;
}
/** What watches a video: Gemini (the AI in use if it's Gemini, else their saved Gemini key), else OpenAI's GPT-6.3 Astra
 *  on their ChatGPT key, or null (then the AI reads what was said in it). (Not the local Codex CLI: it can't watch.) */
type Holder = { ai?: { provider: AiProvider; key: string; model: string; thinking?: Thinking; videoThinking?: Thinking; picks?: Picks; saved?: Partial<Record<AiProvider, { key: string; model?: string }>> } } | undefined;
/** A service's key, opened: the one in use, or the one saved for it. */
function keyFor(user: Holder, p: AiProvider): string | null {
  const ai = user?.ai;
  const sealed = ai?.provider === p ? ai.key : ai?.saved?.[p]?.key;
  return sealed ? openKey(sealed) : null;
}
/** What watches a video: the model picked in Settings → AI (Custom), else ChatGPT's Astra (it sees and hears the video
 *  at once), else Gemini (the AI in use if it's Gemini, else their saved Gemini key), or null (then the AI reads what
 *  was said in it). (Not the local Codex CLI: it can't watch.) */
export function videoAi(user: Holder): AiUse | null {
  const t = user?.ai?.videoThinking;
  const picked = user?.ai?.picks?.video;
  if (picked) {
    const key = keyFor(user, picked.provider);
    if (key && !isLocalCli(picked.provider, key)) return { provider: picked.provider, key, model: picked.model, ...(picked.provider === "gemini" && t ? { thinking: t } : {}) };
  }
  const astra = audioAi(user);
  if (astra && !isLocalCli("openai", astra.key)) return { ...astra, model: AUDIO_MODEL };
  const ai = aiOf(user);
  if (ai?.provider === "gemini") return ai;
  const g = user?.ai?.saved?.gemini;
  const key = g ? openKey(g.key) : null;
  return key ? { provider: "gemini", key, model: g?.model || "gemini-flash-latest", ...(t ? { thinking: t } : {}) } : null;
}
/** What listens to recordings: OpenAI's Astra (or the model picked in Custom), on the ChatGPT key in use or saved, or
 *  null (then the AI reads a transcript). */
export function audioAi(user: Holder): AiUse | null {
  const key = keyFor(user, "openai");
  const picked = user?.ai?.picks?.audio;
  return key ? { provider: "openai", key, model: picked?.provider === "openai" ? picked.model : AUDIO_MODEL } : null;
}

/**
 * (Settings → AI, Custom) The models a key offers for voice, videos, recordings and pictures, from the service's own
 * list: whatever is new shows up by itself. Kept an hour per key.
 */
const jobLists = new Map<string, { at: number; v: JobModels }>();
export async function jobModels(provider: AiProvider, key: string): Promise<JobModels> {
  if (provider === "anthropic") return {};
  if (isLocalCli(provider, key)) return { voice: [{ id: VOICE_MODELS.openai, name: VOICE_MODELS.openai }], video: [{ id: AUDIO_MODEL, name: AUDIO_MODEL }], audio: [{ id: AUDIO_MODEL, name: AUDIO_MODEL }] };
  const at = crypto.createHash("sha256").update(`${provider}:${key}`).digest("base64url").slice(0, 16);
  const kept = jobLists.get(at);
  if (kept && Date.now() - kept.at < 3600_000) return kept.v;
  const one = (id: string) => ({ id, name: id });
  let v: JobModels = {};
  if (provider === "openai") {
    const r = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    const ids = r?.ok ? (((await r.json()) as { data?: { id: string; created: number }[] }).data ?? []).sort((x, y) => y.created - x.created).map((m) => m.id) : [];
    const astra = ids.filter((id) => /astra/.test(id));
    const live = ids.filter((id) => /^gpt-live/.test(id) && !OLD_VOICES.has(id));
    v = {
      voice: (live.length ? live : [VOICE_MODELS.openai]).map(one),
      video: (astra.length ? astra : [AUDIO_MODEL]).map(one),
      audio: (astra.length ? astra : [AUDIO_MODEL]).map(one),
      image: ids.filter((id) => /^gpt-image/.test(id)).map((id) => ({ id, name: id.replace(/^gpt-image/, "GPT Image").replace(/-/g, " ").trim() })),
    };
  } else {
    const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    const all = r?.ok ? (((await r.json()) as { models?: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] }).models ?? []) : [];
    const named = (m: { name: string; displayName?: string }) => ({ id: m.name.replace(/^models\//, ""), name: m.displayName?.trim() || m.name.replace(/^models\//, "") });
    const live = all.filter((m) => /^models\/gemini-live/.test(m.name)).map(named);
    const watch = await listModels("gemini", key).catch(() => [] as AiModel[]);
    v = {
      voice: live.length ? live : [one(VOICE_MODELS.gemini)],
      video: watch.filter((m) => m.video !== false).map((m) => ({ id: m.id, name: m.name })),
      image: all.filter((m) => /gemini.*image/.test(m.name) && !/tts/.test(m.name) && m.supportedGenerationMethods?.includes("generateContent")).map(named).reverse(),
    };
  }
  jobLists.set(at, { at: Date.now(), v });
  return v;
}

/** The AI a course uses: its owner's. */
export const courseAi = (course: Course): AiUse | null => aiOf(course.ownerId ? db().users[course.ownerId] : undefined);

export function aiFor(course: Course, m: Module): AiUse | null {
  return m.aiFeedback ? courseAi(course) : null;
}

/** The course owner's saved key for this service: out of credit (or over a free key's limit), or working again. */
function markOwner(course: Course, provider: AiProvider, message?: string, ok = false) {
  const owner = course.ownerId ? db().users[course.ownerId] : undefined;
  const saved = owner?.ai?.saved?.[provider];
  if (!saved || (ok && saved.status?.state !== "no_credit")) return;
  saved.status = ok ? { state: "ready", at: Date.now() } : { state: "no_credit", at: Date.now(), message };
  save();
}

/**
 * What the AI should know about this hand-in, from the course: the lesson (and its week and goal), the student's own
 * posts on the card, what they picked on earlier cards (their goals, their focus), and, for a revision, the teacher's
 * request and the AI's feedback last time. Nothing about classmates, and no names.
 */
export function feedbackInput(course: Course, m: Module, studentId: string, p: Progress, watchesVideo: boolean): FeedbackInput {
  const prog = db().progress[course.id]?.[studentId] ?? {};
  let lesson: FeedbackInput["lesson"];
  const picks: { card: string; picked: string }[] = [];
  const upcoming: string[] = [];
  for (const w of course.weeks) for (const l of w.lessons) {
    if (lesson) { if (upcoming.length < 4) upcoming.push(`${w.title.split(" · ")[0]} · ${l.title}${l.goal ? ` (${l.goal})` : ""}`); continue; }
    if (l.modules.some((x) => x.id === m.id)) { lesson = { title: l.title, goal: l.goal, week: w.title.split(" · ")[0] }; continue; }
    for (const x of l.modules) {
      const answers = prog[x.id]?.answers;
      if (!answers) continue;
      for (const q of x.questions ?? []) {
        if (!x.poll && !q.poll) continue;
        const a = answers[q.id];
        if (a === undefined) continue;
        const picked = (Array.isArray(a) ? a : [a]).map((n) => (typeof n === "number" ? q.options[n] : String(n))).filter(Boolean).join(", ");
        if (picked) picks.unshift({ card: x.title, picked });
      }
    }
  }
  const posts = (db().posts[course.id] ?? []).filter((x) => x.moduleId === m.id && x.studentId === studentId).map((x) => ({ text: x.text, work: x.work }));
  const review = p.review && (!p.handedAt || p.review.at <= p.handedAt) ? p.review : undefined;
  return {
    course: { title: course.title }, lesson, card: m, progress: p, posts, picks, upcoming, watchesVideo,
    before: { ai: p.ai?.state === "done" ? p.ai.text : undefined, review },
  };
}

/**
 * Start AI feedback on a student's handed-in card (if the course gives it and there's something to read or watch).
 * Marks the card "working" now; the feedback lands on the card when it's ready.
 */
// How often AI feedback may start (in memory: a restart forgets, which only ever allows a little more).
const fed = new Map<string, number[]>();
const DAY = 24 * 3600_000;
export function feedbackWait(courseId: string, studentId: string, cardId: string, p: Progress, students: number): string | null {
  // (Online only, or when a test asks for it: test suites hand in again and again on purpose.)
  if (process.env.NODE_ENV !== "production" && !process.env.QH_LIMITS) return null;
  const now = Date.now();
  const recent = (k: string) => (fed.get(k) ?? []).filter((t) => now - t < DAY);
  if (p.ai?.state === "working" && now - p.ai.at < 5 * 60_000) return "Feedback on the last hand-in is still being written. Try again in a minute.";
  const mine = recent(`${courseId}:${studentId}:${cardId}`), course = recent(courseId);
  if (mine.length && now - mine[mine.length - 1] < 60_000) return "AI feedback can come once a minute. Hand it in again in a minute.";
  if (mine.length >= 12) return "That's all the AI feedback on this card for today. Your teacher will see your work.";
  if (course.length >= 300 + 30 * students) return "AI feedback for this class is resting until tomorrow. Your teacher will see your work.";
  for (const k of [`${courseId}:${studentId}:${cardId}`, courseId]) fed.set(k, [...recent(k), now]);
  if (fed.size > 20_000) fed.delete(fed.keys().next().value!);
  return null;
}

/**
 * When the server starts: AI feedback that was being written when it stopped is started again (what was being written
 * is gone, and the student would otherwise wait on it for nothing). Long ago (over 6 hours), it's said to have stopped
 * instead: handing in again gets it.
 */
export function resumeAiFeedback(): number {
  const d = db();
  let n = 0;
  for (const [courseId, all] of Object.entries(d.progress)) {
    const course = d.courses[courseId];
    if (!course) continue;
    let touched = false;
    for (const [studentId, row] of Object.entries(all)) for (const [mid, p] of Object.entries(row)) {
      if (p.ai?.state !== "working") continue;
      touched = true;
      const m = course.weeks.flatMap((w) => w.lessons.flatMap((l) => l.modules)).find((x) => x.id === mid);
      if (!m || Date.now() - p.ai.at > 6 * 3600_000) { p.ai = { ...p.ai, state: "error", error: "The AI feedback stopped before it finished. Hand it in again to get it.", forStudent: true }; continue; }
      p.ai = undefined;
      startAiFeedback(course, m, studentId, p);
      n++;
    }
    if (touched) save(courseId);
  }
  return n;
}

export function startAiFeedback(course: Course, m: Module, studentId: string, p: Progress): void {
  const setup = aiFor(course, m);
  if (!setup) return;
  // Student View is a try-out that isn't kept: feedback would be written on the teacher's key and paid for, then have
  // nowhere to go. Said instead.
  if (inPreview()) {
    p.ai = { state: "error", at: Date.now(), model: setup.model, error: "AI feedback isn’t given in Student View (it would be on your key, and isn’t kept). Your students get it when they hand in.", input: "", forStudent: true };
    return;
  }
  // In the voice of the card's assistant: its persona, what it's been told to remember, and the card's own note.
  const owner = course.ownerId ? db().users[course.ownerId] : undefined;
  // A video goes to the one that watches (Gemini, else ChatGPT's Astra), even when another AI does the everyday work.
  const watcher = videoAi(owner);
  // Recordings go to OpenAI's Astra (it listens to the sound itself), when the teacher has a ChatGPT key.
  const listener = audioAi(owner);
  const facts = { ...feedbackInput(course, m, studentId, p, !!watcher), hearsAudio: !!listener };
  const helper = assistantFor(owner, m.aiAssistant);
  // (For a student: not what she knows about the teacher, and only the files given on this card.)
  const persona = helper ? [personaOf(helper, { title: m.title, note: m.aiNote }, true), knowledgeOf(helper, m.id, false, true)].filter(Boolean).join("\n\n") : "";
  const remind = helper ? reminderOf(helper, { title: m.title, note: m.aiNote }) : "";
  // After the house rules, so where the teacher has said otherwise (shorter, a question at the end…) the teacher wins.
  const voiced = (x: ReturnType<typeof feedbackPrompt>) => (persona ? { ...x, system: `${x.system}\n\n${persona}\n\nYour teacher's instructions come before the general rules above. Where they differ (length, which parts to include, how to end), follow your teacher: keep within any word limit they set, even if that means one short sentence per part or leaving a part out.`, text: remind ? `${x.text}\n\n${remind}` : x.text } : x);
  const prompt = voiced(feedbackPrompt(facts));
  if (prompt.empty) return;
  // The same work handed in again (nothing changed) keeps the feedback it has: no second request.
  const film = prompt.film;
  // A video is watched by the watcher; everything else, by the AI in use.
  let use = film && watcher ? watcher : !film && prompt.heard.length && listener ? listener : setup;
  const input = crypto.createHash("sha256").update(JSON.stringify([use.provider, use.model, prompt.fingerprint, persona])).digest("base64url").slice(0, 16);
  if (p.ai?.state === "done" && p.ai.input === input) return;
  // Not too often, on the teacher's key: one at a time, a minute apart, and so many a day for this student on this card
  // and for the course. Past that, feedback they already have stays; otherwise they're told when to try again.
  const wait = feedbackWait(course.id, studentId, m.id, p, course.students?.length ?? 0);
  if (wait) {
    // (Feedback still being written is left to finish: put over it, what's being written, and paid for, would be
    // thrown away when it came, and they'd have none.)
    if (p.ai?.state !== "done" && p.ai?.state !== "working") p.ai = { state: "error", at: Date.now(), model: use.model, error: wait, input: "" };
    return;
  }
  const at = Date.now();
  // (Listening to one recording: the moments it names play from it, so it's kept with the feedback.)
  const listening = use === listener && prompt.heard.length === 1 ? prompt.heard[0].url : undefined;
  p.ai = { state: "working", at, model: use.model, watched: !!film, ...(listening ? { heard: listening } : {}), input };
  const courseId = course.id;
  void (async () => {
    let result: NonNullable<Progress["ai"]>;
    try {
      let video: Video | undefined;
      if (film) {
        const bytes = await videoBytes(film);
        const ext = film.url.split(".").pop() ?? "webm";
        if (bytes) video = { bytes, mime: TYPES[ext] ?? "video/webm", fps: film.fps && film.fps > 1 ? film.fps : 1 };
      }
      // Recordings to listen to (one that can't be read, or is too big to send, is left out).
      const audio: Media[] = [];
      if (use === listener) for (const a of prompt.heard) {
        const bytes = await uploadBytes(a);
        if (!bytes || bytes.length > 24 * 1024 * 1024) continue;
        const ext = a.url.split(".").pop()?.toLowerCase() ?? "";
        audio.push({ bytes, mime: ext === "webm" || ext === "weba" ? "audio/webm" : TYPES[ext] ?? "audio/webm", name: a.name });
      }
      // The video couldn't be read: the AI works from the words and transcript, and knows it can't see the video.
      // (Nor the recordings: then it reads their transcript, as any AI does.)
      // None could be read: the AI that writes reads their transcript instead, as it would without Astra.
      const deaf = use === listener && audio.length < prompt.heard.length;
      if (deaf && !audio.length) use = setup;
      const told = film && !video ? voiced(feedbackPrompt({ ...facts, watchesVideo: false })) : deaf ? voiced(feedbackPrompt({ ...facts, hearsAudio: false })) : prompt;
      const labels = labelsFor(m);
      // The student's pictures and PDFs, for it to look at (a file that can't be fetched is left out).
      const media: Media[] = [];
      for (const a of prompt.looked) {
        const bytes = await uploadBytes(a);
        if (!bytes || bytes.length > 15 * 1024 * 1024) continue;
        const ext = a.url.split(".").pop()?.toLowerCase() ?? "";
        const mime = ext === "pdf" ? "application/pdf" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : ext === "gif" ? "image/gif" : "image/png";
        media.push({ bytes, mime, name: a.name });
      }
      // A picture it drew is taken out of the words first: the words stay plain text (as they're read back and cut).
      const said = feedbackViz(await ask(use.provider, use.key, use.model, told.system, told.text, video, use.thinking, media, false, undefined, told.heard.length ? audio : []));
      const out = tidyFeedback(said.text, labels);
      result = out ? { state: "done", at, model: use.model, text: out.slice(0, 6000), ...(said.viz ? { viz: said.viz } : {}), watched: !!video, video: video ? film!.url : undefined, ...(listening && told.heard.length === 1 && audio.length === 1 ? { heard: listening } : {}), input, ...(aiPartsOf(m) ? { labels } : {}), ...(helper ? { by: { name: helper.name, face: helper.face } } : {}) } : { state: "error", at, model: use.model, error: "The AI gave no feedback. Hand it in again to retry." };
      if (out) markOwner(course, use.provider, undefined, true);
      // Working again after the teacher's key had trouble: Olive offers to give the work that missed out its feedback.
      const owner2 = out && course.ownerId ? db().users[course.ownerId] : undefined;
      if (owner2 && troubled(owner2, use.provider)) void troubleFixed(owner2, use.provider);
    } catch (e) {
      result = { state: "error", at, model: use.model, error: e instanceof AiError ? e.message : "The AI feedback didn’t work this time." };
      // Why, in a kind the teacher can act on (lib/aitrouble): one they fix gets them an email from Olive.
      const why = aiWhy(result.error ?? "", e instanceof AiError ? e.quota : undefined);
      result.why = why; result.provider = use.provider;
      noteTrouble(course, use.provider, why);
      // Out of credit or over a limit: the teacher's Settings shows it, so they know before the next student hands in.
      if (e instanceof AiError && e.quota) markOwner(course, use.provider, e.quota === "free_daily" ? FREE_DAILY : e.quota === "free_rate" ? FREE_RATE : undefined);
    }
    // Only if this is still the latest hand-in (a newer one starts its own feedback).
    const cur = db().progress[courseId]?.[studentId]?.[m.id];
    if (cur?.ai?.at !== at) return;
    cur.ai = result;
    save(courseId);
  })();
}
