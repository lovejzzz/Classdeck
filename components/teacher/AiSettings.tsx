"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { AI_PROVIDERS, providerMeta, rankModels, type AiModel, type AiProvider, type AiSetup, type AiStatus } from "@/lib/aimeta";
import { toast } from "@/lib/toast";

type Reply = { ok: boolean; error?: string; ai?: AiSetup; models?: AiModel[] };
const post = (body: object): Promise<Reply> =>
  fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));

/** A saved key's state: a short word by the title, and (when something's wrong) what to do, in a line below. */
function statusOf(status: AiStatus | undefined, busy: boolean, connected: boolean): { dot: string; word: string; more?: string } {
  if (busy) return { dot: "bg-ink-3 animate-pulse", word: "Checking…" };
  if (!connected) return { dot: "bg-line-strong", word: "Not connected" };
  if (!status || status.state === "ready") return { dot: "bg-ok", word: "Ready" };
  if (status.state === "no_credit") return { dot: "bg-bad", word: "Over its limit", more: status.message ?? "The key has no credit left or is over its limit. Add credit at the service and AI feedback starts working again." };
  if (status.state === "bad_key") return { dot: "bg-bad", word: "Key not accepted", more: "The service no longer accepts this key. Paste a new one." };
  return { dot: "bg-warn", word: "Didn’t answer", more: `The service didn’t answer the check${status.message ? ` (${status.message})` : ""}. It may work later.` };
}

/**
 * The teacher's own AI for feedback. Pick a service (each keeps its own saved key, so switching never loses one), paste
 * its key (checked and saved as soon as it's pasted), pick a model (saved as soon as it's picked). The light says
 * whether the key has credit.
 */
export function AiSettings({ bare, onChange }: { bare?: boolean; /** Which service is in use, whenever that changes (for the row's status). */ onChange?: (active: AiProvider | null) => void } = {}) {
  const [setup, setSetup] = useState<AiSetup | null | undefined>(undefined);
  const [teacher, setTeacher] = useState(true);
  const [provider, setProvider] = useState<AiProvider>("gemini");
  // What's typed for each service and not yet saved: switching services keeps it.
  const [drafts, setDrafts] = useState<Partial<Record<AiProvider, string>>>({});
  const [replacing, setReplacing] = useState(false);
  const [models, setModels] = useState<Partial<Record<AiProvider, AiModel[]>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const active = setup === undefined ? undefined : setup?.active ?? null;
  useEffect(() => { if (active !== undefined) onChange?.(active); }, [active, onChange]);

  useEffect(() => {
    fetch("/api/ai").then((r) => { if (r.status === 401 || r.status === 403) setTeacher(false); return r.json(); }).then((j) => {
      setSetup(j.ai ?? null);
      if (j.ai?.active) setProvider(j.ai.active);
    }).catch(() => setSetup(null));
  }, []);

  const saved = setup?.providers[provider];
  // A service with a saved key: its models load (with the saved key) the first time it's shown.
  useEffect(() => {
    if (!saved || models[provider]) return;
    void post({ provider }).then((r) => { if (r.models) setModels((m) => ({ ...m, [provider]: r.models })); if (r.ai) setSetup(r.ai); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider, !!saved]);

  // Opening the model menu asks again for the newest models (and what's known about them), at most every 20 seconds.
  const lastFresh = useRef(0);
  function refresh() {
    if (!saved || Date.now() - lastFresh.current < 20_000) return;
    lastFresh.current = Date.now();
    const p = provider;
    void post({ provider: p, fresh: true }).then((r) => { if (r.models) setModels((m) => ({ ...m, [p]: r.models })); if (r.ai) setSetup(r.ai); });
  }
  async function send(body: object) {
    setBusy(true);
    const r = await post({ provider, ...body });
    setBusy(false);
    if (!r.ok) { setError(r.error ?? "That didn’t work"); return false; }
    setError(null);
    if (r.ai) setSetup(r.ai);
    if (r.models) setModels((m) => ({ ...m, [provider]: r.models }));
    return true;
  }
  // Pasting or typing a key: checked and saved a moment after it stops changing.
  function typeKey(v: string) {
    setDrafts((d) => ({ ...d, [provider]: v }));
    clearTimeout(timer.current);
    const key = v.trim();
    setError(null);
    // A real key is long; something shorter gets a word after a pause instead of silence. ("claude-cli" stands in for
    // a Claude key on a local server, for trying the AI features; the live site refuses it.)
    if (key.length < 20 && key !== "claude-cli") {
      if (key) timer.current = setTimeout(() => setError("That’s shorter than an API key. Paste the whole key."), 1200);
      return;
    }
    timer.current = setTimeout(async () => {
      if (await send({ key })) { setDrafts((d) => ({ ...d, [provider]: "" })); setReplacing(false); }
    }, 700);
  }
  // Clicking a service: it's the one in use from now on, if it has a key saved.
  function pick(p: AiProvider) {
    if (p === provider) return;
    clearTimeout(timer.current);
    setProvider(p); setError(null); setReplacing(false);
    if (setup?.providers[p]?.model && setup.active !== p) void post({ provider: p, use: true }).then((r) => { if (r.ai) setSetup(r.ai); });
  }
  async function remove() {
    const r = await fetch(`/api/ai?provider=${provider}`, { method: "DELETE" }).then((x) => x.json()).catch(() => null);
    if (r?.ai) setSetup(r.ai);
    setModels((m) => ({ ...m, [provider]: undefined }));
    toast(`Removed your ${providerMeta(provider).company} key`, { icon: "x", tone: "plain" });
  }

  if (!teacher) return null;
  const meta = providerMeta(provider);
  const list = models[provider] ?? [];
  const ranked = rankModels(provider, list);
  const model = saved?.model ?? "";
  const picked = [...ranked.top, ...ranked.more].find((m) => m.id === model);
  const showInput = !saved || replacing;
  const st = statusOf(saved?.status, busy, !!saved);
  // Only Gemini watches video: with a Gemini key saved, it watches the videos whichever service does the rest.
  const video = meta.watchesVideo || !!setup?.providers.gemini;
  const viaGemini = !meta.watchesVideo && video;
  // What this service does on cards: the same row for each, so switching shows the difference.
  const can = [
    { text: "Writing", on: true, tip: "Feedback on what students write" },
    { text: "Recordings", on: true, tip: "Feedback on what students say in a recording (from its transcript)" },
    { text: "Video", on: video, tip: viaGemini ? "Your Gemini key watches students’ videos (only Gemini can); this service does the rest" : video ? "Watches students’ videos: framing, posture, gestures, eye contact, pace" : "Reads what students said in a recording, but can’t watch the video" },
    { text: "Covers", on: true, tip: provider === "gemini" ? "Picks paper covers from what each course teaches, and draws one" : "Picks paper covers from what each course teaches" },
  ];
  return (
    <section id="ai" className={bare ? "" : "card p-6"}>
      {/* Inside a Settings row the row already names it and says its state. */}
      {!bare && (
        <div className="flex items-center gap-2">
        <Icon name="sparkles" size={16} />
        <h2 className="flex-1 text-[16px] font-semibold">AI</h2>
        <span className="flex items-center gap-1.5 text-[12.5px] text-ink-2" role="status"><span className={`h-2 w-2 rounded-full ${st.dot}`} />{st.word}</span>
      </div>
      )}
      <p className={`${bare ? "" : "mt-1 "}text-[13px] text-ink-3`}>Your own AI account, for AI feedback and course covers in all your courses.</p>

      {/* One switcher (each service keeps its own saved key) and, beside it, what the picked service does. */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="inline-flex rounded-[10px] border border-line-strong p-0.5" role="radiogroup" aria-label="AI service">
          {AI_PROVIDERS.map((p) => {
            const has = setup?.providers[p.id];
            return (
              <button key={p.id} role="radio" aria-checked={provider === p.id} onClick={() => pick(p.id)}
                className={`press flex h-8 items-center gap-1.5 rounded-[8px] px-3.5 text-[13px] ${provider === p.id ? "bg-[#eef0fb] font-medium text-[#3d4796]" : "text-ink-2 hover:text-ink"}`}>
                {p.name}
                {has && <span className={`h-1.5 w-1.5 rounded-full ${has.status?.state === "no_credit" || has.status?.state === "bad_key" ? "bg-bad" : "bg-ok"}`} aria-label="key saved" />}
              </button>
            );
          })}
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]" aria-label="What it does">
          {can.map((c) => (
            <li key={c.text} data-tip={c.tip} className={`flex items-center gap-1.5 ${c.on ? "text-ink" : "text-ink-3"}`}>
              <span className={`grid h-4 w-4 place-items-center rounded-full ${c.on ? "bg-ok text-white" : "bg-line text-ink-3"}`}><Icon name={c.on ? "check" : "x"} size={9} /></span>
              <span aria-label={c.on ? undefined : `No ${c.text.toLowerCase()}`}>{c.text}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 grid gap-2.5 md:grid-cols-2">
        <div>
          <span className="mb-1 flex items-center justify-between text-[12px] text-ink-3">
            <span>{meta.company} API key</span>
            {showInput && <a href={meta.keyUrl} target="_blank" rel="noreferrer" className="text-[#4b56a8] hover:underline">Get a key</a>}
          </span>
          {showInput ? (
            <input key={provider} type="password" autoComplete="off" autoFocus={replacing} value={drafts[provider] ?? ""} onChange={(e) => typeKey(e.target.value)}
              placeholder={`Paste it (${meta.keyHint.replace(/^S/, "s")})`} aria-label={`${meta.company} API key`} className="field h-9 w-full py-0 font-mono text-[12.5px]" />
          ) : (
            <div className="flex h-9 items-center gap-3 rounded-[10px] border border-line bg-[#fafaf9] px-3 font-mono text-[12.5px] text-ink-2" data-tip="Stored encrypted; never shown again">
              <span className="flex-1">•••• {saved!.keyTail}</span>
              <button onClick={() => setReplacing(true)} className="font-sans text-[12px] text-ink-3 hover:text-ink">Replace</button>
              <button onClick={remove} className="font-sans text-[12px] text-ink-3 hover:text-bad">Remove</button>
            </div>
          )}
        </div>
        <label className="block">
          <span className="mb-1 block text-[12px] text-ink-3">Model</span>
          <select value={model} onChange={(e) => void send({ model: e.target.value })} onPointerDown={refresh} onFocus={refresh} disabled={!saved || !list.length || busy} className="field h-9 w-full py-0 text-[13px]">
            {(!saved || !list.length) && <option value={model}>{!saved ? "After you paste a key" : model || "Loading the models…"}</option>}
            {ranked.top.length > 0 && <optgroup label="Suggested">{ranked.top.map((m) => <option key={m.id} value={m.id}>{m.name}{m.role ? ` · ${m.role}` : ""}</option>)}</optgroup>}
            {ranked.more.length > 0 && <optgroup label={`Other models (${ranked.more.length})`}>{ranked.more.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</optgroup>}
          </select>
        </label>
      </div>
      {picked?.note && <p className="mt-1.5 text-[12px] text-ink-3 md:ml-[calc(50%+5px)]">{picked.note}</p>}
      {/* How hard Gemini thinks before it answers (its thinking level): more is slower and costs more. */}
      {provider === "gemini" && saved && setup?.active === "gemini" && (
        <label className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[12px] text-ink-3">Thinking</span>
          <select value={setup.thinking ?? "default"} onChange={(e) => void post({ thinking: e.target.value }).then((r) => { if (r.ai) setSetup(r.ai); else if (r.error) setError(r.error); })} className="field h-8 py-0 text-[13px]" aria-label="How hard the AI thinks">
            <option value="default">The model’s own</option>
            <option value="low">Low: quick and cheap</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="xhigh">Extra high: slowest, most careful</option>
          </select>
          <span className="text-[11.5px] text-ink-3">More thinking is slower and costs more. A model that can’t do a level uses its own.</span>
        </label>
      )}

      {(error || st.more || (!saved && meta.keyNote)) && (
        <div className="mt-3 space-y-1">
          {error && <p className="flex items-center gap-2 text-[12.5px] text-bad" role="alert"><span className="h-2 w-2 flex-none rounded-full bg-bad" />{error}</p>}
          {!error && st.more && <p className="text-[12.5px] text-ink-2">{st.more}</p>}
          {/* Free keys' limits matter before choosing one; once a key works, only a limit reached is shown. */}
          {!saved && meta.keyNote && <p className="text-[12px] text-ink-3">{meta.keyNote}</p>}
        </div>
      )}
      {setup?.active && <WhoDoesWhat setup={setup} />}
    </section>
  );
}

/** Which AI does each job, worked out from the keys saved (nothing to pick): the service in use writes; only Gemini
 *  watches video; only ChatGPT's gpt-live talks out loud. */
function WhoDoesWhat({ setup }: { setup: AiSetup }) {
  const active = setup.active!;
  const name = (p: AiProvider) => providerMeta(p).name;
  const gemini = setup.providers.gemini, chat = setup.providers.openai;
  const rows: { job: string; who: string | null; missing?: string }[] = [
    { job: "Writing and feedback", who: `${name(active)} · ${setup.providers[active]?.model ?? "pick a model"}` },
    { job: "Watching videos", who: active === "gemini" || gemini ? `Gemini · ${(active === "gemini" ? setup.providers.gemini?.model : gemini?.model) ?? "its model"}` : null, missing: "Add a Gemini key: only Gemini watches video" },
    { job: "Talking out loud", who: chat ? "ChatGPT · gpt-live-1.1" : null, missing: "Add a ChatGPT key: the voice is ChatGPT’s" },
  ];
  return (
    <div className="mt-4 border-t border-line pt-3">
      <p className="mb-1.5 text-[12px] text-ink-3">Who does what, with the keys saved here</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
        {rows.map((r) => (
          <div key={r.job} className="contents">
            <dt className="text-ink-2">{r.job}</dt>
            <dd className={r.who ? "text-ink" : "text-ink-3"}>{r.who ?? r.missing}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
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
