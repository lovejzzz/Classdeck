// Olive v0.1 (B5): Olive's assistants. When a job is big she hands pieces of it to assistants that work side by side,
// each on a model she picks for the piece: the teacher's own model for judgement (planning, checking), the lowest-cost
// model of the services the teacher has connected for bulk work (drafting many short things). Only models the teacher
// can use, and only the ones they allow (Settings on her laptop). Cheap first: work that doesn't pass her check is done
// again on the teacher's model. Every ask is counted (tokens, and dollars where the price is known) against the job.
import { aiOf, ask, listModels, openKey, type Meter } from "./aifeedback";
import { rankModels, type AiProvider } from "./aimeta";
import type { User } from "./store";

export type Role = "judge" | "bulk";
export type Use = { provider: AiProvider; key: string; model: string; name: string; price?: { in: number; out: number }; /** A lighter model than theirs (v0.25: said with the answer). */ lighter?: boolean };
/** The models she may give her assistants, for the Settings app: each with what it's for and whether it's allowed. */
export type Offer = { provider: AiProvider; id: string; name: string; role?: string; price?: { in: number; out: number }; allowed: boolean; main?: boolean };

const cache = new Map<string, { at: number; list: Offer[] }>();
type Saved = NonNullable<NonNullable<User["ai"]>["saved"]>;

/** Every model she could use for this teacher (their main model first), from the services they've connected. */
export async function offers(user: User): Promise<Offer[]> {
  const main = aiOf(user);
  if (!main) return [];
  const hit = cache.get(user.id);
  if (hit && Date.now() - hit.at < 3600_000 && hit.list[0]?.id === main.model) return hit.list.map((o) => ({ ...o, allowed: allowed(user, o.id, o.main) }));
  const keys: { provider: AiProvider; key: string }[] = [{ provider: main.provider, key: main.key }];
  for (const [p, v] of Object.entries((user.ai?.saved ?? {}) as Saved)) {
    const key = v?.key ? openKey(v.key) : null;
    if (key && p !== main.provider) keys.push({ provider: p as AiProvider, key });
  }
  const list: Offer[] = [];
  for (const k of keys) {
    const models = await listModels(k.provider, k.key).catch(() => []);
    const ranked = rankModels(k.provider, models);
    for (const m of [...ranked.top, ...ranked.more].slice(0, 12)) list.push({ provider: k.provider, id: m.id, name: m.name, role: m.role, price: m.price, allowed: true, main: k.provider === main.provider && m.id === main.model });
  }
  if (!list.some((o) => o.main)) list.unshift({ provider: main.provider, id: main.model, name: main.model, allowed: true, main: true });
  list.sort((a, b) => Number(!!b.main) - Number(!!a.main));
  cache.set(user.id, { at: Date.now(), list });
  return list.map((o) => ({ ...o, allowed: allowed(user, o.id, o.main) }));
}
/** The teacher's own model is always allowed; others unless they turned them off. */
const allowed = (user: User, id: string, main?: boolean) => !!main || !(user.oliveModels?.off ?? []).includes(id);

// (Whole parts of the name: "mini" is in "gemini" too.)
const cheap = (o: Offer) => o.role === "Lowest cost" || /(?:^|[-_.\/])(?:haiku|mini|nano|flash-lite|flash|lite|luna)(?:[-_.]|$)/i.test(o.id);
/** The model for a piece of work: the teacher's for judgement; the cheapest allowed one for bulk (or theirs). */
export async function useFor(user: User, role: Role): Promise<Use | null> {
  const main = aiOf(user);
  if (!main) return null;
  const mainUse: Use = { provider: main.provider, key: main.key, model: main.model, name: main.model };
  const all = await offers(user);
  mainUse.price = all.find((o) => o.main)?.price;
  if (role === "judge") return mainUse;
  const list = all.filter((o) => o.allowed && !o.main);
  // (On the same service first: the key is the one they use most.)
  // (The service's own lowest-cost model first, then the ones with a known price, cheapest first: the same pick each time.)
  const pick = list.filter(cheap).sort((a, b) => Number(b.provider === main.provider) - Number(a.provider === main.provider) || Number(b.role === "Lowest cost") - Number(a.role === "Lowest cost") || Number(!!b.price) - Number(!!a.price) || (a.price?.in ?? 9) - (b.price?.in ?? 9) || a.id.localeCompare(b.id))[0];
  if (!pick) return mainUse;
  const key = pick.provider === main.provider ? main.key : openKey(((user.ai?.saved ?? {}) as Saved)[pick.provider]?.key ?? "");
  return key ? { provider: pick.provider, key, model: pick.id, name: pick.name, price: pick.price } : mainUse;
}

/**
 * Olive v0.25 (after Hermes Agent's fallback chain): another model to go on with when the one in use didn't answer
 * (busy, down, out of time, out of credit). One the teacher has connected and allows, not one already tried this turn:
 * another service first (the same one is likely down too), the stronger models before the cheap ones. No setting:
 * it's taken from what they've connected. null when there's none left.
 */
export async function fallbackFor(user: User, tried: ReadonlySet<string>, failed?: AiProvider): Promise<Use | null> {
  const main = aiOf(user);
  if (!main) return null;
  // (Listing models asks each service; one that's down mustn't hold the answer up for long.)
  const all = await Promise.race([offers(user).catch(() => [] as Offer[]), new Promise<Offer[]>((ok) => setTimeout(() => ok([]), 15_000))]);
  const left = all.filter((o) => o.allowed && !tried.has(`${o.provider}:${o.id}`));
  // (v0.25: a model as strong as theirs first — another service's, then the same service's — and a lighter one only
  // when there's none: a lighter one answered a question about a card without reading it.)
  const rank = (o: Offer) => (cheap(o) ? 2 : 0) + (o.provider === failed ? 1 : 0);
  for (const { o } of left.map((o, i) => ({ o, i })).sort((a, b) => rank(a.o) - rank(b.o) || a.i - b.i)) {
    const key = o.provider === main.provider ? main.key : openKey(((user.ai?.saved ?? {}) as Saved)[o.provider]?.key ?? "");
    if (key) return { provider: o.provider, key, model: o.id, name: o.name, price: o.price, ...(cheap(o) ? { lighter: true } : {}) };
  }
  return null;
}

/** What a job has cost so far. */
export type Spend = { tokens: number; usd: number; asks: number; byModel: Record<string, number>; /** Read and written, by model. */ io?: Record<string, { in: number; out: number }> };
export const spend = (): Spend => ({ tokens: 0, usd: 0, asks: 0, byModel: {} });

/** One assistant's ask: on the model for its role, counted against the job. */
export async function askAs(user: User, role: Role, system: string, text: string, s: Spend): Promise<{ text: string; model: string }> {
  const u = await useFor(user, role);
  if (!u) throw new Error("Connect your AI in Settings first: her assistants use it.");
  const meter: Meter = { in: 0, out: 0 };
  // (The research eval only: QH_MODEL_TAPE=<dir> keeps every answer, and plays it back for the same ask, so a run can be
  // scored again exactly. Never set on the site.)
  const tape = process.env.QH_MODEL_TAPE && process.env.NODE_ENV !== "production" ? await tapeOf(process.env.QH_MODEL_TAPE, `${u.model}\n${system}\n${text}`) : null;
  const taped = tape?.get();
  const out = taped ?? await ask(u.provider, u.key, u.model, system, text, undefined, undefined, [], true, meter);
  if (tape && taped === undefined) tape.put(out);
  const t = meter.in + meter.out;
  s.tokens += t; s.asks += 1; s.byModel[u.model] = (s.byModel[u.model] ?? 0) + t;
  const io = ((s.io ??= {})[u.model] ??= { in: 0, out: 0 }); io.in += meter.in; io.out += meter.out;
  if (u.price) s.usd += (meter.in * u.price.in + meter.out * u.price.out) / 1e6;
  return { text: out, model: u.model };
}

/** Several pieces at once, `n` at a time (each piece's assistant starts when one is free). */
export async function together<T, R>(items: T[], n: number, work: (x: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await work(items[i], i); } }));
  return out;
}

/** JSON out of an answer (a fence or loose text around it is let go). */
export function json<T>(raw: string): T | null {
  const s = raw.replace(/^[\s\S]*?(\{|\[)/, "$1").replace(/(\}|\])[^}\]]*$/, "$1");
  try { return JSON.parse(s) as T; } catch { return null; }
}

async function tapeOf(dir: string, k: string) {
  const [fs, path, crypto] = await Promise.all([import("node:fs"), import("node:path"), import("node:crypto")]);
  const f = path.join(dir, `${crypto.createHash("sha256").update(k).digest("hex").slice(0, 32)}.txt`);
  return {
    get: (): string | undefined => (fs.existsSync(f) && process.env.QH_TAPE_LOG && fs.appendFileSync(process.env.QH_TAPE_LOG, f + "\n"), fs.existsSync(f) ? fs.readFileSync(f, "utf8") : process.env.QH_MODEL_TAPE_ONLY ? (() => { fs.mkdirSync(path.join(dir, "missed"), { recursive: true }); fs.writeFileSync(path.join(dir, "missed", path.basename(f, ".txt") + ".ask"), k); throw new Error("Not on the tape"); })() : undefined),
    put: (x: string) => { fs.mkdirSync(path.join(dir, "asks"), { recursive: true }); fs.writeFileSync(f, x); fs.writeFileSync(path.join(dir, "asks", path.basename(f, ".txt") + ".ask"), k); },
  };
}
