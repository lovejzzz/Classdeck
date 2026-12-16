"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { ProviderLogo } from "../ProviderLogo";
import { AI_PROVIDERS, AUDIO_MODEL, VOICE_MODELS, providerMeta, rankModels, thinkLevels, voiceFor, type AiModel, type AiProvider, type AiSetup, type AiStatus, type Thinking, type VoiceProvider } from "@/lib/aimeta";
import { toast } from "@/lib/toast";

type Reply = { ok: boolean; error?: string; ai?: AiSetup; models?: AiModel[]; provider?: AiProvider };
const post = (body: object): Promise<Reply> =>
  fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));

/** A saved key's state: a short word, and (when something's wrong) what to do, in a line below. */
function statusOf(status: AiStatus | undefined, busy: boolean, connected: boolean): { dot: string; word: string; more?: string } {
  if (busy) return { dot: "bg-ink-3 animate-pulse", word: "Checking…" };
  if (!connected) return { dot: "bg-line-strong", word: "Not connected" };
  if (!status || status.state === "ready") return { dot: "bg-ok", word: "Ready" };
  if (status.state === "no_credit") return { dot: "bg-bad", word: "Over its limit", more: status.message ?? "The key has no credit left or is over its limit. Add credit at the service and AI feedback starts working again." };
  if (status.state === "bad_key") return { dot: "bg-bad", word: "Key not accepted", more: "The service no longer accepts this key. Paste a new one." };
  return { dot: "bg-warn", word: "Didn’t answer", more: `The service didn’t answer the check${status.message ? ` (${status.message})` : ""}. It may work later.` };
}

/** The five things AI does here, and which service can do each. (Talking out loud is ChatGPT's gpt-live or Gemini Live, picked in Custom with both keys; Gemini, or
 *  else ChatGPT's Astra, watches video; Astra listens to recordings; Gemini and ChatGPT draw pictures; all three write.) */
type Job = "voice" | "video" | "audio" | "write" | "image";
const JOBS: { id: Job; word: string; name: string; icon: string }[] = [
  { id: "voice", word: "Voice chat", name: "Voice chat", icon: "mic" },
  { id: "video", word: "Video", name: "Watching videos", icon: "video" },
  { id: "audio", word: "Audio", name: "Listening to recordings", icon: "ear" },
  { id: "write", word: "Writing", name: "Writing & feedback", icon: "pencil" },
  { id: "image", word: "Images", name: "Image generation", icon: "image" },
];
const CAN: Record<AiProvider, Job[]> = { openai: ["voice", "video", "audio", "write", "image"], anthropic: ["write"], gemini: ["voice", "video", "write", "image"] };

/** One thing it does, as a small chip: green when it can, grey when it can't. */
function Chip({ job, on, full }: { job: (typeof JOBS)[number]; on: boolean; /** The job's whole name (Custom's rows), not its one word. */ full?: boolean }) {
  return (
    <span className={`inline-flex flex-none items-center gap-1 rounded-full pl-1.5 pr-2 font-semibold ${full ? "h-[22px] text-[12px]" : "h-[18px] text-[10.5px]"} ${on ? "bg-ok/10 text-ok" : "bg-lane text-ink-3/60"}`}
      title={on ? job.name : `${job.name}: not with this service`}>
      <Icon name={job.icon} size={full ? 12 : 10} strokeWidth={2.2} />{full ? job.name : job.word}
    </span>
  );
}

/** How hard a model thinks, for one that can: a slider of the levels it takes (and Auto first), and the word for where
 *  it is. A model that doesn't think shows nothing. */
function ThinkSlider({ levels, value, onPick, label = "Thinking" }: { levels: Thinking[]; value: Thinking | undefined; onPick: (v: Thinking | "default") => void; label?: string }) {
  const stops: (Thinking | "default")[] = ["default", ...levels];
  const at = Math.max(0, stops.indexOf(value && levels.includes(value) ? value : "default"));
  const word = (s: Thinking | "default") => (s === "default" ? "Auto" : s === "xhigh" ? "Extra high" : s[0].toUpperCase() + s.slice(1));
  const f = at / (stops.length - 1);
  return (
    <div className="mt-2 flex items-center gap-3 md:pl-[188px]">
      <span className="w-14 flex-none text-[11.5px] text-ink-2">Thinking</span>
      <div className="relative h-[22px] w-full max-w-[260px]">
        <span className="absolute inset-x-2 top-[10px] h-[3px] rounded-full bg-line" />
        <span className="absolute left-2 top-[10px] h-[3px] rounded-full bg-ink transition-[width] duration-200" style={{ width: `calc((100% - 16px) * ${f})` }} />
        {stops.map((_, i) => <span key={i} className="absolute top-2 h-[7px] w-[7px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_#cfcfca]" style={{ left: `calc(8px + (100% - 16px) * ${i / (stops.length - 1)})` }} />)}
        <span className="absolute top-[3px] h-4 w-4 -translate-x-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_var(--color-ink,#1b1b1a),0_2px_5px_rgba(0,0,0,0.2)] transition-[left] duration-200" style={{ left: `calc(8px + (100% - 16px) * ${f})` }} />
        <input type="range" min={0} max={stops.length - 1} step={1} value={at} onChange={(e) => onPick(stops[Number(e.target.value)])}
          aria-label={label} aria-valuetext={word(stops[at])} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </div>
      <span className="min-w-[64px] text-[11.5px] font-semibold">{word(stops[at])}</span>
    </div>
  );
}

/**
 * The teacher's own AI (Settings → AI). Simple: a key for each service (ChatGPT, Claude, Gemini), with what each can do;
 * Questhand picks the best model for each job from the keys there are. Custom: each job's model, picked by hand if they
 * like (Reset to Auto at the top of its menu), and how hard it thinks, for a model that can.
 */
export function AiSettings({ bare, onChange }: { bare?: boolean; /** Which service is in use, whenever that changes (for the row's status). */ onChange?: (active: AiProvider | null) => void } = {}) {
  const [setup, setSetup] = useState<AiSetup | null | undefined>(undefined);
  const [teacher, setTeacher] = useState(true);
  const [view, setView] = useState<"simple" | "custom">("simple");
  // (Which view was last open, on this device: read once the page is in the browser.)
  // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage exists only in the browser
  useEffect(() => { try { if (localStorage.getItem("ai-view") === "custom") setView("custom"); } catch {} }, []);
  const [adding, setAdding] = useState<AiProvider | null>(null);
  const [draft, setDraft] = useState("");
  const [models, setModels] = useState<Partial<Record<AiProvider, AiModel[]>>>({});
  const [busy, setBusy] = useState<AiProvider | null>(null);
  const [error, setError] = useState<{ p: AiProvider | null; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const active = setup === undefined ? undefined : setup?.active ?? null;
  useEffect(() => { if (active !== undefined) onChange?.(active); }, [active, onChange]);
  const pickView = (v: "simple" | "custom") => { setView(v); try { localStorage.setItem("ai-view", v); } catch {} };

  useEffect(() => {
    fetch("/api/ai").then((r) => { if (r.status === 401 || r.status === 403) setTeacher(false); return r.json(); }).then((j) => setSetup(j.ai ?? null)).catch(() => setSetup(null));
  }, []);
  const saved = (p: AiProvider) => setup?.providers[p];
  // Each service with a key: its models (for Custom's menus), loaded once.
  const keys = AI_PROVIDERS.filter((p) => saved(p.id)).map((p) => p.id).join(",");
  useEffect(() => {
    for (const p of keys.split(",").filter(Boolean) as AiProvider[]) {
      if (models[p]) continue;
      void post({ provider: p }).then((r) => { if (r.models) setModels((m) => ({ ...m, [p]: r.models })); if (r.ai) setSetup(r.ai); });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys]);

  async function send(p: AiProvider | null, body: object) {
    setBusy(p);
    const r = await post(body);
    setBusy(null);
    if (!r.ok) { setError({ p, text: r.error ?? "That didn’t work" }); return false; }
    setError(null);
    if (r.ai) setSetup(r.ai);
    const mp = r.provider ?? (body as { provider?: AiProvider }).provider;
    if (r.models && mp) setModels((m) => ({ ...m, [mp]: r.models }));
    return true;
  }
  // Pasting or typing a key: checked and saved a moment after it stops changing.
  function typeKey(p: AiProvider, v: string) {
    setDraft(v);
    clearTimeout(timer.current);
    const key = v.trim();
    setError(null);
    // (A real key is long. "claude-cli" and "codex-cli" stand in for a Claude or ChatGPT key on a local server, for
    // trying the AI features.)
    if (key.length < 20 && key !== "claude-cli" && key !== "codex-cli") {
      if (key) timer.current = setTimeout(() => setError({ p, text: "That’s shorter than an API key. Paste the whole key." }), 1200);
      return;
    }
    timer.current = setTimeout(async () => { if (await send(p, { provider: p, key })) { setDraft(""); setAdding(null); } }, 700);
  }
  async function remove(p: AiProvider) {
    const r = await fetch(`/api/ai?provider=${p}`, { method: "DELETE" }).then((x) => x.json()).catch(() => null);
    if (r?.ai) setSetup(r.ai);
    setModels((m) => ({ ...m, [p]: undefined }));
    toast(`Removed your ${providerMeta(p).company} key`, { icon: "x", tone: "plain" });
  }

  if (!teacher) return null;
  const st = statusOf(active ? saved(active)?.status : undefined, false, !!active);
  const has = (p: AiProvider) => !!saved(p);
  const can = (job: Job) => AI_PROVIDERS.some((p) => has(p.id) && CAN[p.id].includes(job));
  const rec = (p: AiProvider) => rankModels(p, models[p] ?? []).top[0]?.id;
  const modelOf = (p: AiProvider, id?: string) => (models[p] ?? []).find((m) => m.id === id);

  return (
    <section id="ai" className={bare ? "" : "card p-6"}>
      {!bare && (
        <div className="flex items-center gap-2">
          <Icon name="sparkles" size={16} />
          <h2 className="flex-1 text-[16px] font-semibold">AI</h2>
          <span className="flex items-center gap-1.5 text-[12.5px] text-ink-2" role="status"><span className={`h-2 w-2 rounded-full ${st.dot}`} />{st.word}</span>
        </div>
      )}
      <div className={`${bare ? "" : "mt-1 "}flex flex-wrap items-center gap-x-4 gap-y-2`}>
        <p className="min-w-0 flex-1 text-[13px] text-ink-3">Your own AI account, for AI feedback, voice chat and pictures in all your courses.</p>
        <span className="inline-flex rounded-[9px] bg-lane p-0.5" role="radiogroup" aria-label="How much to set">
          {(["simple", "custom"] as const).map((v) => (
            <button key={v} role="radio" aria-checked={view === v} onClick={() => pickView(v)}
              className={`press h-7 rounded-[7px] px-3 text-[12.5px] ${view === v ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{v === "simple" ? "Simple" : "Custom"}</button>
          ))}
        </span>
      </div>

      {view === "simple" ? (
        <>
          {/* A key for each service, with what each can do. */}
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-white" aria-label="Your AI keys">
            {AI_PROVIDERS.map((p) => {
              const s = saved(p.id), sst = statusOf(s?.status, busy === p.id, !!s), open = adding === p.id;
              return (
                <li key={p.id} className="px-3.5 py-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <div className="flex flex-none flex-col gap-1.5 sm:w-[300px]">
                      <span className="flex items-center gap-2 text-[13.5px] font-medium"><ProviderLogo p={p.id} size={17} />{p.name}</span>
                      <span className="flex flex-wrap gap-1">{JOBS.map((j) => <Chip key={j.id} job={j} on={CAN[p.id].includes(j.id)} />)}</span>
                    </div>
                    <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
                      {open ? (
                        <>
                          <input type="password" autoComplete="off" autoFocus value={draft} onChange={(e) => typeKey(p.id, e.target.value)}
                            placeholder={`Paste it (${p.keyHint.replace(/^S/, "s")})`} aria-label={`${p.company} API key`} className="field h-9 min-w-0 flex-1 py-0 font-mono text-[12.5px]" />
                          <a href={p.keyUrl} target="_blank" rel="noreferrer" className="flex-none text-[12px] text-[#4b56a8] hover:underline">Get a key</a>
                          <button onClick={() => { setAdding(null); setDraft(""); setError(null); }} aria-label="Cancel" className="btn btn-quiet press h-8 w-8 flex-none justify-center px-0"><Icon name="x" size={14} /></button>
                        </>
                      ) : s ? (
                        <>
                          <span className="font-mono text-[12.5px] text-ink-2" data-tip="Stored encrypted; never shown again">•••• {s.keyTail}</span>
                          <span className="flex items-center gap-1.5 text-[12px] text-ink-2"><span className={`h-1.5 w-1.5 rounded-full ${sst.dot}`} />{sst.word}</span>
                          <button onClick={() => { setAdding(p.id); setDraft(""); }} className="btn btn-ghost press h-7 px-2.5 text-[12px]">Replace</button>
                          <button onClick={() => void remove(p.id)} className="btn btn-quiet press h-7 px-2 text-[12px] hover:!text-bad">Remove</button>
                        </>
                      ) : (
                        <button onClick={() => { setAdding(p.id); setDraft(""); setError(null); }} className="btn btn-ghost press h-8 px-3 text-[12.5px]">Add key</button>
                      )}
                    </div>
                  </div>
                  {error?.p === p.id && <p className="mt-2 flex items-center gap-2 text-[12.5px] text-bad" role="alert"><span className="h-2 w-2 flex-none rounded-full bg-bad" />{error.text}</p>}
                  {!error && s && sst.more && <p className="mt-2 text-[12.5px] text-ink-2">{sst.more}</p>}
                  {open && p.keyNote && <p className="mt-2 text-[12px] text-ink-3">{p.keyNote}</p>}
                </li>
              );
            })}
          </ul>
          <p className="mt-2.5 text-[12.5px] text-ink-3">
            {active ? "Questhand picks the best model for each job from your keys." : "Add a key to start. One is enough; each service does a little more (the chips under it)."}
            {active && JOBS.filter((j) => !can(j.id)).map((j) => <span key={j.id} className="ml-1 text-warn">{j.name} needs a {j.id === "audio" ? "ChatGPT" : "ChatGPT or Gemini"} key.</span>)}
          </p>
        </>
      ) : (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-white" aria-label="What your AI does">
          {JOBS.map((j) => {
            const on = can(j.id);
            const row = (right: React.ReactNode, below?: React.ReactNode) => (
              <li key={j.id} className="px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="flex w-full flex-none items-center sm:w-[176px]"><Chip job={j} on={on} full /></span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-[12.5px]">{right}</span>
                </div>
                {below}
              </li>
            );
            if (!on) return row(<span className="text-warn">Needs a {j.id === "audio" ? "ChatGPT" : j.id === "voice" || j.id === "video" || j.id === "image" ? "ChatGPT or Gemini" : ""} key. <button onClick={() => pickView("simple")} className="text-[#4b56a8] hover:underline">Add one</button></span>);
            if (j.id === "audio") return row(<><ProviderLogo p="openai" /><span>{AUDIO_MODEL}</span><Auto /></>);
            // Talking out loud: ChatGPT's gpt-live or Gemini Live, picked here when there are keys for both.
            if (j.id === "voice") {
              const vp = voiceFor((x) => has(x), setup?.voice)!;
              if (!(has("openai") && has("gemini"))) return row(<><ProviderLogo p={vp} /><span>{VOICE_MODELS[vp]}</span><span className="text-[11px] text-ink-3">{vp === "openai" ? "Add a Gemini key to pick Gemini Live instead" : "Add a ChatGPT key to pick gpt-live instead"}</span></>);
              return row(
                <>
                  <ProviderLogo p={vp} />
                  <select value={vp} disabled={busy !== null} onChange={(e) => void send(null, { voice: e.target.value as VoiceProvider })}
                    className="field h-8 min-w-0 max-w-[300px] flex-1 py-0 text-[12.5px]" aria-label="Voice chat model">
                    <option value="openai">ChatGPT · {VOICE_MODELS.openai} · natural back-and-forth</option>
                    <option value="gemini">Gemini · {VOICE_MODELS.gemini} · takes turns, costs less</option>
                  </select>
                </>,
              );
            }
            if (j.id === "image") { const by: AiProvider = has("gemini") ? "gemini" : "openai"; return row(<><ProviderLogo p={by} /><span>{providerMeta(by).name}’s newest picture model</span><Auto /></>); }
            if (j.id === "write") {
              const p = active!, m = setup?.providers[p]?.model, auto = !!setup?.auto;
              const thinks = !auto && !!modelOf(p, m)?.reasons;
              return row(
                <>
                  <ProviderLogo p={p} />
                  <select value={auto ? "auto" : `${p}|${m}`} disabled={busy !== null}
                    onChange={(e) => { const v = e.target.value; if (v === "auto") void send(null, { auto: true }); else { const [pp, mm] = v.split("|"); void send(pp as AiProvider, { provider: pp, model: mm }); } }}
                    className="field h-8 min-w-0 max-w-[300px] flex-1 py-0 text-[12.5px]" aria-label="Writing and feedback model">
                    {/* Back to Questhand's pick: at the top of the menu, not a button beside it. */}
                    <option value="auto">{auto ? `Auto · ${modelOf(p, m)?.name ?? m}` : "Reset to Auto"}</option>
                    {AI_PROVIDERS.filter((x) => has(x.id)).map((x) => {
                      const r = rankModels(x.id, models[x.id] ?? []);
                      const list = [...r.top, ...r.more];
                      if (!list.length && x.id === p && m) return <optgroup key={x.id} label={x.name}><option value={`${x.id}|${m}`}>{m}</option></optgroup>;
                      return <optgroup key={x.id} label={x.name}>{list.map((mm) => <option key={mm.id} value={`${x.id}|${mm.id}`}>{mm.name}{mm.role ? ` · ${mm.role}` : ""}</option>)}</optgroup>;
                    })}
                  </select>
                </>,
                thinks ? <ThinkSlider levels={thinkLevels(p)} value={setup?.thinking} onPick={(v) => void send(null, { thinking: v })} /> : undefined,
              );
            }
            // Watching videos: Gemini's model (the writing one, when Gemini writes); without a Gemini key, ChatGPT's Astra.
            if (!has("gemini")) return row(<><ProviderLogo p="openai" /><span>{AUDIO_MODEL}</span><Auto /></>);
            const gm = saved("gemini")?.model, same = active === "gemini";
            const vauto = !gm || gm === rec("gemini");
            return row(
              <>
                <ProviderLogo p="gemini" />
                {same ? <span>{setup?.providers.gemini?.model} <span className="text-ink-3">(the same as writing)</span></span> : (
                  <select value={vauto ? "auto" : gm} disabled={busy !== null}
                    onChange={(e) => { const v = e.target.value; const mm = v === "auto" ? rec("gemini") : v; if (mm) void send("gemini", { provider: "gemini", model: mm, video: true }); }}
                    className="field h-8 min-w-0 max-w-[300px] flex-1 py-0 text-[12.5px]" aria-label="Video model">
                    <option value="auto">{vauto ? `Auto · ${modelOf("gemini", gm)?.name ?? gm ?? ""}` : "Reset to Auto"}</option>
                    {[...rankModels("gemini", models.gemini ?? []).top, ...rankModels("gemini", models.gemini ?? []).more].filter((x) => x.video !== false).map((mm) => <option key={mm.id} value={mm.id}>{mm.name}</option>)}
                  </select>
                )}
              </>,
              !same && !vauto && modelOf("gemini", gm)?.reasons ? <ThinkSlider label="Thinking for videos" levels={thinkLevels("gemini")} value={setup?.videoThinking} onPick={(v) => void send(null, { thinking: v, job: "video" })} /> : undefined,
            );
          })}
        </ul>
      )}
      {error && !error.p && <p className="mt-2 text-[12.5px] text-bad" role="alert">{error.text}</p>}
    </section>
  );
}

function Auto() {
  return <span className="flex-none rounded-full bg-[#efeff6] px-1.5 text-[10.5px] font-semibold leading-[17px] text-[#4b56a8]" title="Questhand picks it, and moves to newer models as they come">Auto</span>;
}

/** Whether this teacher has AI in use (for the card editor's switch): which service and model. */
export function useAiSetup() {
  const [setup, setSetup] = useState<{ provider: AiProvider; model: string } | null | undefined>(undefined);
  useEffect(() => {
    fetch("/api/ai").then((r) => r.json()).then((j: { ai?: AiSetup }) => {
      const a = j.ai?.active;
      setSetup(a && j.ai?.providers[a]?.model ? { provider: a, model: j.ai.providers[a]!.model! } : null);
    }).catch(() => setSetup(null));
  }, []);
  return setup;
}
