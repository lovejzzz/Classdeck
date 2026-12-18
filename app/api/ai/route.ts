// A teacher's AI for feedback (Settings → AI feedback). Each service keeps its own saved key, so switching between
// them never loses one; the one picked last is in use. A key goes in once and never comes back to the browser (only
// its last four characters). Pasting a key checks and saves it; picking a model saves it and checks the key has credit.
import { getSession, teacherOf, unauthorized } from "@/lib/auth";
import { AiError, jobModels, listModels, openKey, probe, sealKey } from "@/lib/aifeedback";
import { isProvider, isThinking, providerMeta, rankModels, thinkingFor, thinkLevels, VOICE_MODELS, voiceModelOf, WRITE_ORDER, type AiModel, type AiProvider, type AiSetup, type PickJob, type Picks } from "@/lib/aimeta";
const providerName = (p: AiProvider) => providerMeta(p).name;
import type { User } from "@/lib/store";
import { save } from "@/lib/store";
import { troubled, troubleFixed } from "@/lib/aitrouble";
import { drawingModelName } from "@/lib/covers";

type Saved = NonNullable<NonNullable<User["ai"]>["saved"]>;
/** Every saved key, by service (a setup from before keys were kept per service counts as its own). */
function savedOf(t: User): Saved {
  const s: Saved = { ...(t.ai?.saved ?? {}) };
  if (t.ai && !s[t.ai.provider]) s[t.ai.provider] = { key: t.ai.key, tail: t.ai.tail, model: t.ai.model };
  return s;
}
function setupOf(t: User): AiSetup {
  const s = savedOf(t);
  return {
    active: t.ai?.provider ?? null,
    providers: Object.fromEntries(Object.entries(s).map(([p, v]) => [p, { keyTail: v!.tail, model: v!.model, status: v!.status }])),
    ...(t.ai?.thinking ? { thinking: t.ai.thinking } : {}),
    ...(t.ai?.auto ? { auto: true } : {}),
    ...(t.ai?.videoThinking ? { videoThinking: t.ai.videoThinking } : {}),
    ...(picksOf(t) ? { picks: picksOf(t) } : {}),
  };
}
/** The models picked by hand for voice, videos, recordings and pictures (a voice picked in 0.6.98–0.6.99, by service
 *  only, as its usual model). */
function picksOf(t: User): Picks | undefined {
  const p: Picks = { ...(t.ai?.picks ?? {}) };
  if (!p.voice && t.ai?.voice) p.voice = { provider: t.ai.voice, model: VOICE_MODELS[t.ai.voice] };
  // (An old ChatGPT voice, picked before gpt-live-1.2: shown as the one it now uses.)
  if (p.voice && (p.voice.provider === "openai" || p.voice.provider === "gemini")) p.voice = { ...p.voice, model: voiceModelOf(p.voice.provider, p.voice.model) };
  return Object.keys(p).length ? p : undefined;
}
/** Put a service in use (its saved key and model), keeping every saved key. */
function putInUse(t: User, saved: Saved, p: AiProvider) {
  const v = saved[p];
  if (!v?.model) { if (t.ai) t.ai.saved = saved; return; }
  const was = t.ai;
  // (A thinking level goes with its service: another service starts from its own; another model of the same one keeps
  // it, or the level nearest it that model takes.)
  const keep = was && was.provider === p && was.thinking ? thinkingFor(p, v.model, was.thinking) : undefined;
  t.ai = { provider: p, model: v.model, key: v.key, tail: v.tail, saved, ...(keep ? { thinking: keep } : {}), ...(was?.auto ? { auto: true } : {}), ...(was?.videoThinking ? { videoThinking: was.videoThinking } : {}), ...(was?.voice ? { voice: was.voice } : {}), ...(was?.picks ? { picks: was.picks } : {}) };
}
/** Writing left to Questhand (Auto): the first service with a key, ChatGPT, Claude, Gemini, with the model it has. */
function autoPick(t: User, saved: Saved) {
  const p = WRITE_ORDER.find((x) => saved[x]?.model);
  if (!p) { if (t.ai) t.ai.saved = saved; return; }
  putInUse(t, saved, p);
  t.ai!.auto = true;
}

export async function GET(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  // The model that draws their pictures, by name (Settings → AI, Custom).
  if (new URL(request.url).searchParams.has("draws")) return Response.json({ ok: true, draws: await drawingModelName(t).catch(() => null) });
  // The models each key offers for voice, videos, recordings and pictures (Custom's menus).
  if (new URL(request.url).searchParams.has("jobs")) {
    const saved = savedOf(t);
    const lists = await Promise.all((Object.keys(saved) as AiProvider[]).map(async (p) => {
      const key = openKey(saved[p]!.key);
      return [p, key ? await jobModels(p, key).catch(() => ({})) : {}] as const;
    }));
    return Response.json({ ok: true, jobs: Object.fromEntries(lists) });
  }
  return Response.json({ ok: true, ai: setupOf(t) });
}

/**
 * - { provider, key? }: check a key (the one typed, or the saved one) and list its models; a key that works is saved.
 * - { provider, model }: use this service with this model, and check the key has credit.
 * - { provider, use: true }: use this service again (its saved key and model).
 */
export async function POST(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const body = await request.json().catch(() => ({}));
  // How hard it thinks: a level, or "default" (the model's own).
  // (For writing, or with job "video" for watching videos.)
  if ("thinking" in body && !body.provider) {
    if (!t.ai) return Response.json({ ok: false, error: "Set up your AI first" }, { status: 400 });
    const field = body.job === "video" ? "videoThinking" : "thinking";
    // (Only a level the model takes: the writing model, or the Gemini model that watches videos.)
    const g = t.ai.picks?.video?.provider === "gemini" ? t.ai.picks.video.model : t.ai.provider === "gemini" ? t.ai.model : savedOf(t).gemini?.model || "gemini-flash-latest";
    const [lp, lm] = field === "videoThinking" ? (["gemini", g] as const) : [t.ai.provider, t.ai.model];
    if (body.thinking === "default") delete t.ai[field];
    else if (isThinking(body.thinking) && thinkLevels(lp, lm).includes(body.thinking)) t.ai[field] = body.thinking;
    else return Response.json({ ok: false, error: "Unknown level" }, { status: 400 });
    save();
    return Response.json({ ok: true, ai: setupOf(t) });
  }
  // A model picked by hand for voice, videos, recordings or pictures ({ job, pick: { provider, model } }), or back to
  // Auto ({ job, pick: "auto" }).
  if (typeof body.job === "string" && "pick" in body && !body.provider) {
    if (!t.ai) return Response.json({ ok: false, error: "Set up your AI first" }, { status: 400 });
    const job = body.job as PickJob;
    if (!(["voice", "video", "audio", "image"] as string[]).includes(job)) return Response.json({ ok: false, error: "Unknown job" }, { status: 400 });
    if (body.pick === "auto") {
      if (t.ai.picks) delete t.ai.picks[job];
      if (job === "voice") delete t.ai.voice;
    } else {
      const pp = body.pick?.provider, mm = typeof body.pick?.model === "string" ? body.pick.model.trim() : "";
      if (!isProvider(pp) || !/^[\w.\-/]{1,100}$/.test(mm)) return Response.json({ ok: false, error: "Unknown model" }, { status: 400 });
      if (!savedOf(t)[pp]) return Response.json({ ok: false, error: `Add a ${providerName(pp)} key first` }, { status: 400 });
      t.ai.picks = { ...(t.ai.picks ?? {}), [job]: { provider: pp, model: mm } };
      if (job === "voice") delete t.ai.voice;
    }
    save();
    return Response.json({ ok: true, ai: setupOf(t) });
  }
  // Writing back to Auto: the first service with a key, ChatGPT, Claude, Gemini, with its recommended model.
  if (body.auto === true) {
    const saved = savedOf(t);
    const p = WRITE_ORDER.find((x) => saved[x]);
    if (!p) return Response.json({ ok: false, error: "Add a key first" }, { status: 400 });
    const key = openKey(saved[p]!.key);
    let models: AiModel[];
    try { models = key ? await listModels(p, key) : []; } catch { models = []; }
    const rec = rankModels(p, models).top[0]?.id;
    if (rec) saved[p] = { ...saved[p]!, model: rec };
    if (t.ai) delete t.ai.thinking;
    autoPick(t, saved);
    save();
    return Response.json({ ok: true, ai: setupOf(t), ...(models.length ? { models, provider: p } : {}) });
  }
  const p = body.provider;
  if (!isProvider(p)) return Response.json({ ok: false, error: "Pick an AI service" }, { status: 400 });
  const saved = savedOf(t);
  const typed = typeof body.key === "string" ? body.key.trim() : "";
  const key = typed || (saved[p] ? openKey(saved[p]!.key) : null);
  if (!key) return Response.json({ ok: false, error: "Paste your API key first" }, { status: 400 });
  if (key.length > 300 || /\s/.test(key)) return Response.json({ ok: false, error: "That doesn’t look like an API key" }, { status: 400 });

  if (body.use === true && !typed) {
    putInUse(t, saved, p);
    if (t.ai) t.ai.auto = undefined;
    save();
    // Another service put in use after AI feedback stopped: Olive offers to give the work that missed out its feedback.
    if (troubled(t)) await troubleFixed(t, troubled(t, p) ? p : null);
    return Response.json({ ok: true, ai: setupOf(t) });
  }
  // The model list doubles as the key check: a key the service refuses isn't saved.
  let models;
  try {
    models = await listModels(p, key, body.fresh === true);
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof AiError ? e.message : "Couldn’t check that key" }, { status: 400 });
  }
  if (!models.length) return Response.json({ ok: false, error: "That key has no models to use" }, { status: 400 });
  const model = typeof body.model === "string" && models.some((m) => m.id === body.model) ? body.model
    : saved[p]?.model && models.some((m) => m.id === saved[p]!.model) ? saved[p]!.model!
    : rankModels(p, models).top[0]?.id ?? models[0].id;
  const pickedNow = typeof body.model === "string" || typed || !saved[p]?.model;
  saved[p] = { key: typed ? sealKey(key) : saved[p]!.key, tail: key.slice(-4), model, status: saved[p]?.status };
  // A new key or a new model: check it has credit (one tiny request).
  if (pickedNow || !saved[p]!.status) saved[p]!.status = await probe(p, key, model);
  // Which writes now: a model picked for writing, that service (Custom); Gemini's model for videos, nothing else
  // changes; a key added, Auto decides (the first service with a key) unless writing was picked by hand.
  if (body.video === true) { if (t.ai) t.ai.saved = saved; }
  else if (typeof body.model === "string") { putInUse(t, saved, p); t.ai!.auto = undefined; }
  else if (!t.ai || t.ai.auto) autoPick(t, saved);
  else t.ai.saved = saved;
  save();
  // A key saved that works, after AI feedback stopped: Olive offers to give the work that missed out its feedback.
  if (troubled(t) && saved[p]?.status?.state !== "no_credit") await troubleFixed(t, p);
  return Response.json({ ok: true, ai: setupOf(t), models });
}

/** Remove one service's saved key (and stop using it). */
export async function DELETE(request: Request) {
  const t = teacherOf(getSession(request));
  if (!t) return unauthorized("teacher", "Sign in first");
  const p = new URL(request.url).searchParams.get("provider");
  const saved = savedOf(t);
  if (isProvider(p)) delete saved[p];
  else for (const k of Object.keys(saved)) delete saved[k as AiProvider];
  const auto = !!t.ai?.auto, video = t.ai?.videoThinking, voice = t.ai?.voice, picks = t.ai?.picks;
  if (t.ai && (t.ai.provider === p || !isProvider(p))) t.ai = undefined;
  // (The one that wrote is gone: the next in line writes, as Auto would pick.)
  if (!t.ai || auto) { autoPick(t, saved); if (t.ai && !auto && t.ai.auto) t.ai.auto = auto || undefined; }
  else t.ai.saved = saved;
  if (t.ai && video) t.ai.videoThinking = video;
  if (t.ai && voice && saved[voice]) t.ai.voice = voice;
  // (Picks of the service whose key went are dropped: those jobs go back to Auto.)
  const kept = Object.fromEntries(Object.entries(picks ?? {}).filter(([, v]) => v && saved[v.provider]));
  if (t.ai && Object.keys(kept).length) t.ai.picks = kept;
  save();
  return Response.json({ ok: true, ai: setupOf(t) });
}
