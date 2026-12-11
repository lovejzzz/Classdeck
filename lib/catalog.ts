// What each AI model is, from a live public catalog (OpenRouter's model list: no key, nothing about the teacher is
// sent): when it came out, what it costs, whether it takes video, and its maker's one-line description. The services'
// own model lists say little (Google's names Gemini 4 models by codename only), so Settings uses this to recommend
// models that are current, not whatever matches an old naming pattern.
import fs from "node:fs";
import path from "node:path";
import type { AiModel, AiProvider } from "./aimeta";

type Entry = { created: number; price: { in: number; out: number }; video: boolean; generates: boolean; description?: string; /** It can think before it answers (the catalog lists "reasoning" among what it takes). */ reasons?: boolean };
const URL = "https://openrouter.ai/api/v1/models";
const MAKER: Record<string, AiProvider> = { google: "gemini", anthropic: "anthropic", openai: "openai" };
const g = globalThis as unknown as { __aicatalog?: { at: number; byId: Map<string, Entry> } };

/** The same model, however each place writes its id ("claude-sonnet-5-5-20260928" and "claude-sonnet-5.5"). */
export const sameId = (provider: AiProvider, id: string) => `${provider}:${id.toLowerCase().replace(/-\d{8}$/, "").replace(/\./g, "-")}`;

// (The catalog is big and, from some servers, slow to come: the last good copy is kept on disk and used at once, and a
// fresh one is fetched in the background, with time to arrive.)
const FILE = path.join(/*turbopackIgnore: true*/ process.cwd(), ".data", "ai-catalog.json");
let fetching: Promise<Map<string, Entry> | null> | null = null;
const fromDisk = (): { at: number; byId: Map<string, Entry> } | null => {
  try { const j = JSON.parse(fs.readFileSync(FILE, "utf8")) as { at: number; entries: [string, Entry][] }; return { at: j.at, byId: new Map(j.entries) }; } catch { return null; }
};
async function fetchCatalog(): Promise<Map<string, Entry> | null> {
  try {
    const r = await fetch(URL, { signal: AbortSignal.timeout(180_000) });
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as { data?: { id: string; created?: number; description?: string; pricing?: { prompt?: string; completion?: string }; architecture?: { input_modalities?: string[]; output_modalities?: string[] }; supported_parameters?: string[] }[] };
    const byId = new Map<string, Entry>();
    for (const m of j.data ?? []) {
      const [maker, rest] = m.id.split("/");
      const provider = MAKER[maker];
      if (!provider || !rest || rest.includes(":")) continue;
      byId.set(sameId(provider, rest), {
        created: (m.created ?? 0) * 1000,
        price: { in: Number(m.pricing?.prompt ?? 0) * 1e6, out: Number(m.pricing?.completion ?? 0) * 1e6 },
        video: !!m.architecture?.input_modalities?.includes("video"),
        generates: (m.architecture?.output_modalities ?? ["text"]).some((x) => x !== "text"),
        description: m.description,
        reasons: (m.supported_parameters ?? []).includes("reasoning"),
      });
    }
    if (!byId.size) throw new Error("empty");
    g.__aicatalog = { at: Date.now(), byId };
    try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify({ at: Date.now(), entries: [...byId] })); } catch { /* kept in memory */ }
    return byId;
  } catch {
    return g.__aicatalog?.byId ?? null;
  } finally { fetching = null; }
}
async function catalog(fresh = false): Promise<Map<string, Entry> | null> {
  g.__aicatalog ??= fromDisk() ?? undefined;
  const have = g.__aicatalog;
  // Asked for the newest (the model menu just opened): one more than 10 minutes old is fetched again, and waited for a little.
  if (fresh && have && Date.now() - have.at > 10 * 60_000) {
    fetching ??= fetchCatalog();
    return (await Promise.race([fetching, new Promise<null>((r) => setTimeout(() => r(null), 6000))])) ?? have.byId;
  }
  if (have && Date.now() - have.at < 6 * 3600_000) return have.byId;
  // Old or none: a fresh one on its way; the old copy meanwhile.
  fetching ??= fetchCatalog();
  if (have) return have.byId;
  // (None yet: waited for a little, and it goes on arriving for next time.)
  return Promise.race([fetching, new Promise<null>((r) => setTimeout(() => r(null), 8000))]);
}

/** The models a key can use, with what the catalog knows; models that make images or video (not feedback) left out. */
export async function enrich(provider: AiProvider, models: AiModel[], fresh = false): Promise<AiModel[]> {
  const byId = await catalog(fresh);
  if (!byId) return models;
  return models.flatMap((m) => {
    const e = byId.get(sameId(provider, m.id));
    if (!e) return [m];
    if (e.generates) return [];
    return [{ ...m, created: e.created || m.created, price: e.price, video: e.video, description: e.description || m.description, ...(e.reasons !== undefined ? { reasons: e.reasons } : {}) }];
  });
}

/** Wait for the catalog however long it takes (scripts and tests: a page never waits this long). */
export async function warmCatalog(): Promise<number> {
  g.__aicatalog ??= fromDisk() ?? undefined;
  if (g.__aicatalog && Date.now() - g.__aicatalog.at < 6 * 3600_000) return g.__aicatalog.byId.size;
  fetching ??= fetchCatalog();
  return (await fetching)?.size ?? 0;
}
