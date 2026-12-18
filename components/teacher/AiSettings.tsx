"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../Icon";
import { ProviderLogo } from "../ProviderLogo";
import { AI_PROVIDERS, AUDIO_MODEL, VOICE_MODELS, providerMeta, rankModels, thinkingFor, thinkLevels, thinkName, voiceFor, type AiModel, type AiProvider, type AiSetup, type AiStatus, type JobModels, type PickJob, type Thinking } from "@/lib/aimeta";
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

/** The five things AI does here, and which service can do each. (Talking out loud is ChatGPT's gpt-live or Gemini Live Duplex, picked in Custom with both keys; Gemini, or
 *  else ChatGPT's Astra, watches video; Astra listens to recordings; Gemini and ChatGPT draw pictures; all three write.) */
type Job = "voice" | "video" | "audio" | "write" | "image";
const JOBS: { id: Job; word: string; name: string; icon: string }[] = [
  { id: "voice", word: "Voice chat", name: "Voice chat", icon: "mic" },
  { id: "video", word: "Video", name: "Watching videos", icon: "screen-play" },
  { id: "audio", word: "Audio", name: "Listening to recordings", icon: "ear-waves" },
  { id: "write", word: "Writing", name: "Writing & feedback", icon: "pencil" },
  { id: "image", word: "Images", name: "Image generation", icon: "image-star" },
];
const CAN: Record<AiProvider, Job[]> = { openai: ["voice", "video", "audio", "write", "image"], anthropic: ["write"], gemini: ["voice", "video", "write", "image"] };

/** What the teacher's keys make ready, job by job (a key the service no longer takes, or that's out of credit, doesn't). */
export function readyJobs(providers: AiSetup["providers"] | undefined): Set<Job> {
  const on = new Set<Job>();
  for (const [p, v] of Object.entries(providers ?? {}) as [AiProvider, AiSetup["providers"][AiProvider]][]) {
    if (!v || (v.status && v.status.state !== "ready")) continue;
    CAN[p]?.forEach((j) => on.add(j));
  }
  return on;
}
/** Settings' AI row, closed: each thing AI does, as its icon, green with a tick when it's ready. */
export function AiReady({ providers }: { providers: AiSetup["providers"] | undefined }) {
  const on = readyJobs(providers);
  return (
    <span className="flex items-center gap-1.5" aria-label={`Ready: ${JOBS.filter((j) => on.has(j.id)).map((j) => j.name).join(", ") || "nothing yet"}`}>
      {JOBS.map((j) => (
        <span key={j.id} data-ai-job={j.id} data-ready={on.has(j.id) || undefined} title={on.has(j.id) ? `${j.name}: ready` : `${j.name}: needs a key that does it`}
          className={`relative flex h-7 w-7 flex-none items-center justify-center rounded-full ${on.has(j.id) ? "bg-ok/10 text-ok" : "bg-lane text-ink-3/50"}`}>
          <Icon name={j.icon} size={14} strokeWidth={2} />
          {on.has(j.id) && <span className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-ok text-white ring-2 ring-white"><Icon name="check" size={8} strokeWidth={3.2} /></span>}
        </span>
      ))}
    </span>
  );
}

/** One thing it does, as a small chip: green when it can, grey when it can't. */
function Chip({ job, on, full }: { job: (typeof JOBS)[number]; on: boolean; /** The job's whole name (Custom's rows), not its one word. */ full?: boolean }) {
  return (
    <span className={`inline-flex flex-none items-center gap-1 rounded-full pl-1.5 pr-2 font-semibold ${full ? "h-[22px] text-[12px]" : "h-[18px] text-[10.5px]"} ${on ? "bg-ok/10 text-ok" : "bg-lane text-ink-3/60"}`}
      title={on ? job.name : `${job.name}: not with this service`}>
      <Icon name={job.icon} size={full ? 12 : 10} strokeWidth={2.2} />{full ? job.name : job.word}
    </span>
  );
}

type MenuModel = { id: string; name: string; role?: string };
/** One service in a model menu: its models for this job, or why it has none (it can't do this job). */
type MenuService = { p: AiProvider; models: MenuModel[]; why?: string };
/**
 * A job's model, picked in two panes: the services on the left (Auto first; one that can't do this job greyed, with why),
 * the models of the one pointed at on the right. The name in the row is the button that opens it.
 */
function ModelMenu({ label, now, auto, services, onPick, disabled }: {
  label: string;
  /** What's picked: null when it's Auto. */
  now: { p: AiProvider; id: string } | null;
  /** What Auto uses now. */
  auto: { p: AiProvider; name: string } | null;
  services: MenuService[];
  onPick: (v: { p: AiProvider; id: string } | "auto") => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState<AiProvider | "auto">("auto");
  const box = useRef<HTMLSpanElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  // Where the menu opens: under its button, or over it when there's no room below. It's drawn into <body>, so the
  // section it's in (which hides what overflows it) can't cut it off. zoom-safe: drawn into <body>, outside the
  // zoomed page, so the button's screen position is where it goes, as it is.
  const [at, setAt] = useState<{ left: number; top?: number; bottom?: number }>({ left: 0 });
  const place = () => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom, up = below < 340 && r.top > below;
    const left = Math.max(12, Math.min(r.left - 6, window.innerWidth - Math.min(380, window.innerWidth - 48) - 12));
    setAt(up ? { left, bottom: window.innerHeight - r.top + 6 } : { left, top: r.bottom + 6 });
  };
  // (Pointing at a service shows its models only once the pointer rests there a moment: on its way across to a model,
  // it brushes past others, which mustn't swap the list under it.)
  const aim = useRef<ReturnType<typeof setTimeout>>(undefined);
  const rest = (v: AiProvider | "auto") => { clearTimeout(aim.current); aim.current = setTimeout(() => setSide(v), 180); };
  const leave = () => clearTimeout(aim.current);
  useEffect(() => () => clearTimeout(aim.current), []);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    // (The page scrolling under it, or the window changing size: it follows its button. Its own list scrolling doesn't.)
    const follow = (e: Event) => { if (!pop.current?.contains(e.target as Node)) place(); };
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc, true);
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => { document.removeEventListener("pointerdown", out); document.removeEventListener("keydown", esc, true); window.removeEventListener("scroll", follow, true); window.removeEventListener("resize", follow); };
  }, [open]);
  const nameOf = (p: AiProvider, id: string) => services.find((x) => x.p === p)?.models.find((m) => m.id === id)?.name ?? id;
  const shown = now ? { p: now.p, name: nameOf(now.p, now.id) } : auto;
  const right = side === "auto" ? null : services.find((x) => x.p === side);
  const pick = (v: { p: AiProvider; id: string } | "auto") => { leave(); setOpen(false); onPick(v); };
  const item = "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px]";
  return (
    <span ref={box} className="relative inline-flex min-w-0">
      <button type="button" disabled={disabled} aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${shown?.name ?? "Auto"}`}
        onClick={() => { setSide(now?.p ?? "auto"); if (!open) place(); setOpen((o) => !o); }}
        className={`press -ml-1.5 inline-flex min-w-0 items-center gap-1.5 rounded-lg px-1.5 py-1 hover:bg-[#f2f2ef] ${open ? "bg-[#f2f2ef]" : ""}`}>
        {shown && <ProviderLogo p={shown.p} />}
        <span className="truncate">{shown?.name ?? "Auto"}</span>
        <Icon name="chevron" size={12} className="text-ink-3" strokeWidth={2} />
      </button>
      {open && createPortal(
        <span ref={pop} role="dialog" aria-label={label} style={{ position: "fixed", ...at }} className="z-[70] grid w-[380px] max-w-[calc(100vw-48px)] grid-cols-[124px_1fr] overflow-hidden rounded-[14px] border border-line bg-white text-ink shadow-[0_18px_40px_-16px_rgba(0,0,0,0.35)]">
          {/* Left: Auto, then each service with a key. */}
          <span className="flex flex-col gap-0.5 border-r border-line bg-[#fafaf8] p-1.5">
            <button type="button" aria-pressed={!now} onPointerEnter={() => rest("auto")} onPointerLeave={leave} onFocus={() => setSide("auto")} onClick={() => pick("auto")}
              className={`${item} ${side === "auto" ? "bg-[#ececE8]" : "hover:bg-[#f2f2ef]"}`}>
              Auto{!now && <Icon name="check" size={13} strokeWidth={2.4} className="ml-auto text-ok" />}
            </button>
            <span className="mx-1.5 my-1 h-px bg-line" />
            {services.map((x) => (
              <button key={x.p} type="button" aria-current={now?.p === x.p ? "true" : undefined} onPointerEnter={() => rest(x.p)} onPointerLeave={leave} onFocus={() => setSide(x.p)} onClick={() => { leave(); setSide(x.p); }}
                title={x.why} className={`${item} ${x.why ? "text-ink-3" : ""} ${side === x.p ? "bg-[#ececE8]" : "hover:bg-[#f2f2ef]"}`}>
                <span className={x.why ? "opacity-50 grayscale" : ""}><ProviderLogo p={x.p} /></span>
                {providerMeta(x.p).name}
                {now?.p === x.p && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-ok" aria-label="(in use)" />}
              </button>
            ))}
          </span>
          {/* Right: what Auto does, or the service's models. */}
          <span className="flex max-h-[320px] flex-col gap-0.5 overflow-y-auto p-1.5">
            {!right ? <>
              <span className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold text-ink-3">Auto</span>
              <span className="px-2.5 text-[12.5px] leading-snug text-ink-2">Questhand picks the best model from your keys, and moves to newer ones as they come.</span>
              {auto && <span className="mt-2 flex items-center gap-1.5 px-2.5 text-[12.5px]"><span className="text-ink-3">Now:</span><ProviderLogo p={auto.p} />{auto.name}</span>}
            </> : right.why ? <span className="px-2.5 py-2 text-[12.5px] leading-snug text-ink-3">{right.why}</span> : <>
              <span className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold text-ink-3">{providerMeta(right.p).name}</span>
              {right.models.map((m) => {
                const on = now?.p === right.p && now.id === m.id;
                return (
                  <button key={m.id} type="button" aria-pressed={on} onClick={() => pick({ p: right.p, id: m.id })} className={`${item} ${on ? "bg-[#f2f2ef]" : "hover:bg-[#f2f2ef]"}`}>
                    <span className="min-w-0 truncate">{m.name}</span>
                    {m.role && <span className="flex-none rounded-full border border-line px-1.5 text-[10.5px] leading-4 text-ink-3">{m.role}</span>}
                    {on && <Icon name="check" size={13} strokeWidth={2.4} className="ml-auto flex-none text-ok" />}
                  </button>
                );
              })}
            </>}
          </span>
        </span>
      , document.body)}
    </span>
  );
}

/** How hard a model thinks, for one that can: a few quiet words after it ("· Thinking Auto"), a menu of its levels. */
// (The levels are the model's own, under its maker's names; a level set for another model shows as the one this model
// is asked for, its nearest.)
function Think({ p, model, value, onPick, label = "Thinking" }: { p: AiProvider; model: string; value: Thinking | undefined; onPick: (v: Thinking | "default") => void; label?: string }) {
  const levels = thinkLevels(p, model);
  const word = (s: Thinking | "default") => (s === "default" ? "Auto" : thinkName(s));
  const now = thinkingFor(p, model, value) ?? "default";
  if (!levels.length) return null;
  return (
    <span className="relative inline-flex items-center gap-1 text-[12px] text-ink-3">
      · Thinking <span className="text-ink-2 underline decoration-line-strong underline-offset-[3px]">{word(now)}</span>
      <select value={now} onChange={(e) => onPick(e.target.value as Thinking | "default")} aria-label={label} className="absolute inset-0 w-full cursor-pointer opacity-0">
        {(["default", ...levels] as const).map((l) => <option key={l} value={l}>{word(l)}</option>)}
      </select>
    </span>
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
  // The model that draws their pictures, by its name ("Nano Banana 3"): asked of the service when the keys change.
  const [draws, setDraws] = useState<{ provider: AiProvider; name: string } | null>(null);
  // The models each key offers for voice, videos, recordings and pictures (Custom's menus).
  const [jobs, setJobs] = useState<Partial<Record<AiProvider, JobModels>>>({});
  // Each service with a key: its models (for Custom's menus), loaded once.
  const keys = AI_PROVIDERS.filter((p) => saved(p.id)).map((p) => p.id).join(",");
  useEffect(() => {
    if (!keys) return;
    let live = true;
    void fetch("/api/ai?draws=1").then((r) => r.json()).then((j) => { if (live) setDraws(j.draws ?? null); }).catch(() => {});
    void fetch("/api/ai?jobs=1").then((r) => r.json()).then((j) => { if (live && j.jobs) setJobs(j.jobs); }).catch(() => {});
    return () => { live = false; };
  }, [keys]);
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
            // Each job in a line: what it is, and who does it (the name is the menu, if there's a choice); Auto when
            // Questhand picks.
            const row = (right: React.ReactNode, auto = false) => (
              <li key={j.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2">
                <span className="flex w-full flex-none items-center gap-2 text-[13px] text-ink-2 sm:w-[200px]"><Icon name={j.icon} size={16} className="text-ink" />{j.name}</span>
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 text-[13px]">{right}</span>
                {auto && <Auto />}
              </li>
            );
            if (!can(j.id)) return row(<span className="text-[12.5px] text-warn">Needs a {j.id === "audio" ? "ChatGPT" : j.id === "write" ? "" : "ChatGPT or Gemini"} key · <button onClick={() => pickView("simple")} className="text-[#4b56a8] hover:underline">Add one</button></span>);
            const picks = setup?.picks ?? {};
            const keys = AI_PROVIDERS.filter((x) => has(x.id)).map((x) => x.id);
            const what: Record<PickJob, string> = { voice: "talk out loud", video: "watch videos", audio: "listen to recordings", image: "draw pictures" };
            // A job's services: each key's models for it (from the service), or why it has none.
            const servicesFor = (job: PickJob): MenuService[] => keys.map((p) => {
              const list = (jobs[p]?.[job] ?? []).map((m) => ({ id: m.id, name: m.name }));
              return list.length ? { p, models: list } : { p, models: [], why: jobs[p] ? `${providerMeta(p).name} can’t ${what[job]} here.` : "Loading its models…" };
            });
            const choose = (job: PickJob) => (v: { p: AiProvider; id: string } | "auto") => void send(null, { job, pick: v === "auto" ? "auto" : { provider: v.p, model: v.id } });
            const nowOf = (job: PickJob) => (picks[job] ? { p: picks[job]!.provider, id: picks[job]!.model } : null);
            const nameIn = (p: AiProvider, job: PickJob, id: string) => jobs[p]?.[job]?.find((m) => m.id === id)?.name ?? id;
            if (j.id === "write") {
              const p = active!, m = setup?.providers[p]?.model, auto = !!setup?.auto;
              const services: MenuService[] = keys.map((x) => {
                const r = rankModels(x, models[x] ?? []);
                const list: MenuModel[] = [...r.top, ...r.more].map((mm) => ({ id: mm.id, name: mm.name, role: mm.role }));
                return { p: x, models: list.length ? list : x === p && m ? [{ id: m, name: m }] : [], ...(list.length || (x === p && m) ? {} : { why: "Loading its models…" }) };
              });
              return row(
                <>
                  <ModelMenu label="Writing and feedback model" disabled={busy !== null} services={services}
                    now={auto ? null : { p, id: m ?? "" }} auto={{ p, name: modelOf(p, m)?.name ?? m ?? "" }}
                    onPick={(v) => (v === "auto" ? void send(null, { auto: true }) : void send(v.p, { provider: v.p, model: v.id }))} />
                  {!auto && modelOf(p, m)?.reasons && <Think p={p} model={m ?? ""} value={setup?.thinking} onPick={(v) => void send(null, { thinking: v })} />}
                </>,
                auto,
              );
            }
            const job = j.id as PickJob;
            // What Auto uses for each job now.
            const autoOf = (): { p: AiProvider; name: string } | null => {
              if (job === "voice") { const vp = voiceFor((x) => has(x))!; return { p: vp, name: nameIn(vp, "voice", VOICE_MODELS[vp]) }; }
              if (job === "audio") return { p: "openai", name: AUDIO_MODEL };
              if (job === "image") return picks.image ? null : draws ? { p: draws.provider, name: draws.name } : { p: has("gemini") ? "gemini" : "openai", name: "Newest" };
              if (has("openai")) return { p: "openai", name: AUDIO_MODEL };
              const gm = active === "gemini" ? setup?.providers.gemini?.model : saved("gemini")?.model || rec("gemini");
              return { p: "gemini", name: modelOf("gemini", gm)?.name ?? gm ?? "Gemini" };
            };
            const now = nowOf(job);
            return row(
              <>
                <ModelMenu label={`${j.name} model`} disabled={busy !== null} services={servicesFor(job)} now={now} auto={autoOf()} onPick={choose(job)} />
                {job === "video" && now?.p === "gemini" && modelOf("gemini", now.id)?.reasons && <Think label="Thinking for videos" p="gemini" model={now.id} value={setup?.videoThinking} onPick={(v) => void send(null, { thinking: v, job: "video" })} />}
              </>,
              !now,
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
