// Olive v0.2 (R1, D1): searching the web at large, with the search the teacher's own AI service has built in (no key
// of the site's): one call of its own, apart from her turn, that only finds addresses. What the search engine says
// about a page is never used as evidence: a page found this way is read itself (lib/research/docs) before anything
// in it is quoted. Each service answers in its own shape; all three come back as a list of links.
import Anthropic from "@anthropic-ai/sdk";
import type { AiProvider } from "../aimeta";
import { safeGet } from "../connectors/safety";

export type Found = { url: string; title: string };

const ASK = (q: string) => `Search the web for: ${q}\nFind the most useful sources (research, official and educational pages first). Just search; a one-line answer is enough.`;

async function openai(key: string, model: string, q: string): Promise<Found[]> {
  const r = await fetch("https://api.openai.com/v1/responses", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(90_000),
    body: JSON.stringify({ model, tools: [{ type: "web_search" }], input: ASK(q), max_output_tokens: 2000 }),
  });
  if (!r.ok) throw new Error(`search ${r.status}`);
  const j = (await r.json()) as { output?: { type?: string; content?: { annotations?: { type?: string; url?: string; title?: string }[] }[]; action?: { sources?: { url?: string; title?: string }[] } }[] };
  const out: Found[] = [];
  for (const o of j.output ?? []) {
    for (const s of o.action?.sources ?? []) if (s.url) out.push({ url: s.url, title: s.title ?? "" });
    for (const c of o.content ?? []) for (const a of c.annotations ?? []) if (a.type === "url_citation" && a.url) out.push({ url: a.url, title: a.title ?? "" });
  }
  return out;
}

async function anthropic(key: string, model: string, q: string): Promise<Found[]> {
  const client = new Anthropic({ apiKey: key });
  const res = await client.messages.create({ model, max_tokens: 1500, tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }], messages: [{ role: "user", content: ASK(q) }] } as never) as unknown as { content: { type: string; content?: { type?: string; url?: string; title?: string }[] }[] };
  const out: Found[] = [];
  for (const b of res.content ?? []) if (b.type === "web_search_tool_result" && Array.isArray(b.content)) for (const x of b.content) if (x.url) out.push({ url: x.url, title: x.title ?? "" });
  return out;
}

async function gemini(key: string, model: string, q: string): Promise<Found[]> {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" }, signal: AbortSignal.timeout(90_000),
    // (No JSON answer asked for: with one, Google leaves the sources out.)
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: ASK(q) }] }], tools: [{ google_search: {} }] }),
  });
  if (!r.ok) throw new Error(`search ${r.status}`);
  const j = (await r.json()) as { candidates?: { groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] } }[] };
  const chunks = j.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  // Google's links go through a redirect of its own: followed (safely) to the page itself.
  const out: Found[] = [];
  for (const c of chunks.slice(0, 8)) {
    const u = c.web?.uri;
    if (!u) continue;
    if (!/vertexaisearch\.cloud\.google\.com/.test(u)) { out.push({ url: u, title: c.web?.title ?? "" }); continue; }
    const got = await safeGet(u, { maxBytes: 20_000, cut: true, timeoutMs: 8000 }).catch(() => null);
    if (got?.url && !/vertexaisearch/.test(got.url)) out.push({ url: got.url, title: c.web?.title ?? "" });
  }
  return out;
}

/** Web addresses for a question, from the teacher's own AI service's search: https only, each once, at most 10. */
export async function webSearch(use: { provider: AiProvider; key: string; model: string }, q: string): Promise<Found[]> {
  const raw = use.provider === "openai" ? await openai(use.key, use.model, q) : use.provider === "anthropic" ? await anthropic(use.key, use.model, q) : await gemini(use.key, use.model, q);
  const seen = new Set<string>();
  return raw.filter((f) => {
    let u: URL;
    try { u = new URL(f.url); } catch { return false; }
    if (u.protocol !== "https:") return false;
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) if (/^utm_/.test(k)) u.searchParams.delete(k);
    const key = u.toString();
    if (seen.has(key)) return false;
    seen.add(key);
    f.url = key;
    return true;
  }).slice(0, 10);
}
