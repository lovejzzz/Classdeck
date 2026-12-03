"use client";

import { useEffect, useRef, useState } from "react";
import type { Module } from "@/lib/types";
import type { Assistant } from "@/lib/assistants";
import { toast } from "@/lib/toast";
import { Icon } from "../Icon";
import { AssistantFace } from "../AssistantFace";
import { ask as confirm } from "../Confirm";

// The teacher's assistants, loaded once and shared by every card's panel (and the row that says who's on the card).
let cache: Assistant[] | null = null;
const listeners = new Set<(a: Assistant[]) => void>();
const publish = (a: Assistant[]) => { cache = a; listeners.forEach((f) => f(a)); };
async function load() {
  const r = await fetch("/api/assistants").then((x) => x.json()).catch(() => null);
  if (r?.ok) publish(r.assistants);
}
export function useAssistants(): Assistant[] | null {
  const [list, setList] = useState(cache);
  useEffect(() => {
    listeners.add(setList);
    if (!cache) void load();
    return () => { listeners.delete(setList); };
  }, []);
  return list;
}
const post = (body: object) => fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn’t reach Questhand." }));
const replace = (a: Assistant) => publish((cache ?? []).map((x) => (x.id === a.id ? a : x)));

/** The assistant on a card: the one picked, or the teacher's first. */
export const assistantOn = (list: Assistant[] | null, m: Pick<Module, "aiAssistant">) => list?.find((x) => x.id === m.aiAssistant) ?? list?.[0];

/** The time now (for what was just said). */
const clock = () => Date.now();

const TRY = ["Draw yourself a new look", "What do you remember?", "Keep it under 80 words", "Never give them the answer"];

/**
 * A card's AI feedback, as a person: its assistant's face (pressed, to pick another, make one, or let one go), and a
 * conversation with it that it remembers on every card. What it remembers is listed (each can be forgotten), and a
 * note says what it should know for this card only.
 */
export function AiAssistant({ m, set, connected }: { m: Module; set: (patch: Partial<Module>) => void; connected: boolean }) {
  const list = useAssistants();
  const a = assistantOn(list, m);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [did, setDid] = useState<string[]>([]);
  const [pick, setPick] = useState(false);
  const [mem, setMem] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [a?.chat.length, busy]);
  if (!list) return <p className="text-[12.5px] text-ink-3">Loading your assistants…</p>;

  async function say(words: string) {
    if (!a || !words.trim() || busy) return;
    setBusy(true); setDid([]); setText("");
    // What was said shows at once; the answer comes when it's ready.
    replace({ ...a, chat: [...a.chat, { from: "me", text: words.trim(), at: clock() }] });
    const r = await post({ op: "talk", id: a.id, text: words, card: m.title });
    setBusy(false);
    if (!r.ok) { replace(a); setText(words); return toast(r.error ?? "Your assistant couldn’t answer just now.", { icon: "x", tone: "bad" }); }
    replace(r.assistant);
    setDid(r.did ?? []);
  }
  async function make() {
    setPick(false);
    const r = await post({ op: "new" });
    if (!r.ok) return toast(r.error ?? "Couldn’t make one", { icon: "x", tone: "bad" });
    publish(r.assistants);
    set({ aiAssistant: r.assistant.id });
  }
  async function letGo(x: Assistant) {
    if (!(await confirm({ title: `Let ${x.name} go?`, body: `${x.name} forgets everything you’ve told them. Cards with ${x.name} on them get your first assistant instead.`, confirm: `Let ${x.name} go`, danger: true }))) return;
    const r = await post({ op: "delete", id: x.id });
    if (!r.ok) return toast(r.error ?? "Couldn’t do that", { icon: "x", tone: "bad" });
    publish(r.assistants);
    if (m.aiAssistant === x.id) set({ aiAssistant: undefined });
  }
  async function forget(id: string) {
    if (!a) return;
    const r = await post({ op: "forget", id: a.id, memory: id });
    if (r.ok) replace(r.assistant);
  }

  return (
    <div className="grid gap-3 text-[13px]">
      <div className="flex items-center gap-2">
        <span className="inline-flex rounded-[9px] bg-lane p-[3px]" role="radiogroup" aria-label="AI feedback">
          {([[false, "Off"], [true, "On"]] as const).map(([v, name]) => (
            <button key={name} type="button" role="radio" aria-checked={!!m.aiFeedback === v} onClick={() => set({ aiFeedback: v || undefined })}
              className={`press h-7 rounded-[7px] px-3 text-[12.5px] ${!!m.aiFeedback === v ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{name}</button>
          ))}
        </span>
        {!connected && <a href="/settings#ai" target="_blank" rel="noreferrer" className="text-[12px] text-warn underline">Connect your AI in Settings first</a>}
      </div>
      {!a ? (
        <button type="button" onClick={() => void make()} className="press w-fit rounded-xl border-[1.5px] border-dashed border-line-strong px-4 py-3 text-ink-2 hover:text-ink">+ Make an assistant</button>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[7.5rem_1fr]">
          <div className="relative flex flex-col items-center text-center">
            <button type="button" onClick={() => setPick((v) => !v)} aria-expanded={pick} aria-label={`${a.name}. Change assistant`} title="Change assistant"
              className="press rounded-full transition-transform duration-200 ease-[var(--ease-spring)] hover:scale-105"><AssistantFace face={a.face} size={76} /></button>
            <span className="mt-2 text-[14.5px] font-semibold">{a.name}</span>
            <span className="text-[11.5px] text-ink-3">{a.role}</span>
            {pick && (
              <div role="listbox" aria-label="Your assistants" className="absolute left-0 top-[86px] z-20 w-60 rounded-xl bg-white p-1.5 text-left shadow-[0_16px_34px_-14px_rgba(20,20,18,0.35),inset_0_0_0_1px_#e6e5e0]">
                {list.map((x) => (
                  <div key={x.id} className={`group/as flex items-center gap-2 rounded-lg px-1.5 py-1.5 ${x.id === a.id ? "bg-lane" : "hover:bg-lane"}`}>
                    <button type="button" role="option" aria-selected={x.id === a.id} onClick={() => { set({ aiAssistant: x.id }); setPick(false); setDid([]); }} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <AssistantFace face={x.face} size={28} />
                      <span className="min-w-0"><span className="block truncate font-medium">{x.name}</span><span className="block truncate text-[11.5px] text-ink-3">{x.role}</span></span>
                    </button>
                    <button type="button" onClick={() => void letGo(x)} aria-label={`Let ${x.name} go`} title={`Let ${x.name} go`} className="press grid h-6 w-6 flex-none place-items-center rounded-md text-ink-3 opacity-0 hover:bg-white hover:text-bad focus-visible:opacity-100 group-hover/as:opacity-100"><Icon name="trash" size={12} /></button>
                  </div>
                ))}
                <button type="button" onClick={() => void make()} className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-ink-2 hover:bg-lane hover:text-ink"><Icon name="plus" size={13} /> New assistant</button>
              </div>
            )}
          </div>
          <div className="min-w-0">
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1" aria-label={`Talking with ${a.name}`} aria-live="polite">
              {!a.chat.length && (
                <p className="w-fit max-w-[92%] rounded-[4px_14px_14px_14px] bg-[#eef0fb] px-3 py-2 leading-relaxed">Hi, I’m {a.name}, {a.role.toLowerCase()}. {a.style} Tell me how you’d like me to give feedback, and I’ll remember it on every card.</p>
              )}
              {a.chat.slice(-12).map((l, i) => (
                <p key={i} className={`w-fit max-w-[92%] whitespace-pre-wrap px-3 py-2 leading-relaxed ${l.from === "me" ? "ml-auto rounded-[14px_4px_14px_14px] bg-ink text-white" : "rounded-[4px_14px_14px_14px] bg-[#eef0fb]"}`}>{l.text}</p>
              ))}
              {busy && <p className="flex w-fit gap-1 rounded-[4px_14px_14px_14px] bg-[#eef0fb] px-3 py-3" aria-label={`${a.name} is writing`}>{[0, 1, 2].map((k) => <span key={k} className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4b56a8]" style={{ animationDelay: `${k * 150}ms` }} />)}</p>}
              {did.length > 0 && <div className="flex flex-wrap gap-1.5">{did.map((d, i) => <span key={i} className="chip h-6 bg-[#e5f1e8] text-[11.5px] text-ok"><Icon name="check" size={11} /> {d}</span>)}</div>}
              <div ref={end} />
            </div>
            <form className="mt-2.5 flex gap-2" onSubmit={(e) => { e.preventDefault(); void say(text); }}>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Tell ${a.name} something…`} aria-label={`Tell ${a.name} something`} disabled={busy || !connected} className="field h-9 flex-1" />
              <button type="submit" disabled={busy || !text.trim() || !connected} className="btn btn-dark press h-9 px-4">Send</button>
            </form>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {TRY.map((t) => <button key={t} type="button" disabled={busy || !connected} onClick={() => void say(t)} className="press rounded-full border border-line bg-white px-2.5 py-1 text-[11.5px] text-ink-2 hover:border-line-strong hover:text-ink disabled:opacity-50">{t}</button>)}
            </div>
          </div>
        </div>
      )}
      {a && (
        <div className="grid gap-x-3 gap-y-2 border-t border-line pt-3 sm:grid-cols-[7.5rem_1fr]">
          <span className="pt-1.5 text-ink-2">{a.name} remembers</span>
          <div>
            {!a.memory.length ? <p className="pt-1.5 text-[12.5px] text-ink-3">Nothing yet. What you tell {a.name} to keep doing shows here.</p> : (
              <>
                <ul className="space-y-1">
                  {(mem ? a.memory : a.memory.slice(-4)).map((x) => (
                    <li key={x.id} className="group/mem flex items-start gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5">
                      <span className="min-w-0 flex-1 leading-snug">{x.text}{x.card && <span className="text-ink-3"> · on “{x.card}”</span>}</span>
                      <button type="button" onClick={() => void forget(x.id)} aria-label={`Forget: ${x.text}`} title="Forget this" className="press grid h-5 w-5 flex-none place-items-center rounded text-ink-3 opacity-0 hover:text-ink focus-visible:opacity-100 group-hover/mem:opacity-100 pointer-coarse:opacity-100"><Icon name="x" size={11} /></button>
                    </li>
                  ))}
                </ul>
                {a.memory.length > 4 && <button type="button" onClick={() => setMem((v) => !v)} className="mt-1 text-[12px] text-ink-3 underline">{mem ? "Fewer" : `All ${a.memory.length}`}</button>}
              </>
            )}
          </div>
          <span className="pt-1.5 text-ink-2">Just on this card</span>
          <textarea value={m.aiNote ?? ""} onChange={(e) => set({ aiNote: e.target.value || undefined })} rows={2} placeholder={`Anything ${a.name} should know for “${m.title}” only`} aria-label="Just on this card" className="field resize-y text-[13px]" />
        </div>
      )}
    </div>
  );
}
