"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Module } from "@/lib/types";
import type { Assistant, AssistantFile } from "@/lib/assistants";
import { toast } from "@/lib/toast";
import { Icon } from "../Icon";
import { AssistantFace } from "../AssistantFace";
import { ask as confirm } from "../Confirm";
import { RichText } from "../RichText";

// The teacher's assistants, loaded once and shared by every card's panel, the row that says who's on a card, and the
// Inbox, so a conversation shows the same wherever it's had.
let cache: Assistant[] | null = null;
const listeners = new Set<(a: Assistant[]) => void>();
export const publish = (a: Assistant[]) => { cache = a; listeners.forEach((f) => f(a)); };
async function load() {
  const r = await fetch("/api/assistants").then((x) => x.json()).catch(() => null);
  if (r?.ok) publish(r.assistants);
}
export function useAssistants(): Assistant[] | null {
  const [list, setList] = useState(cache);
  useEffect(() => {
    listeners.add(setList);
    void load();
    return () => { listeners.delete(setList); };
  }, []);
  return list;
}
export const post = (body: object) => fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn’t reach Questhand." }));
const replace = (a: Assistant) => publish((cache ?? []).map((x) => (x.id === a.id ? a : x)));

// What each assistant is up to on this page: working (its face moves, and says what it's doing), listening (the
// teacher is typing to it), or just done (a little bounce). Shared, so every face of it shows the same.
type Mood = "working" | "listening" | "done";
const moods = new Map<string, Mood>();
const watchers = new Set<() => void>();
const doneTimers = new Map<string, ReturnType<typeof setTimeout>>();
const tell = () => watchers.forEach((f) => f());
const setWorking = (id: string, on: boolean) => {
  const was = moods.get(id);
  if (on) moods.set(id, "working");
  else if (was === "working") {
    moods.set(id, "done");
    clearTimeout(doneTimers.get(id));
    doneTimers.set(id, setTimeout(() => { if (moods.get(id) === "done") { moods.delete(id); tell(); } }, 1100));
  } else return;
  tell();
};
const setListening = (id: string, on: boolean) => {
  const was = moods.get(id);
  if (on && !was) moods.set(id, "listening");
  else if (!on && was === "listening") moods.delete(id);
  else return;
  tell();
};
const useMood = (id?: string) => useSyncExternalStore((f) => { watchers.add(f); return () => { watchers.delete(f); }; }, () => (id ? moods.get(id) : undefined), () => undefined);
const useWorking = (id?: string) => useMood(id) === "working";

/**
 * An assistant's face, alive: while it works it bobs and tilts inside a turning halo of its colour, with sparks
 * going round; while the teacher types to it, it leans in and nods, with a little thought bubble; when it's done, a
 * small bounce.
 */
export function LiveFace({ a, size }: { a: Assistant; size: number }) {
  const mood = useMood(a.id);
  const big = size >= 40;
  return (
    <span className={`relative inline-grid flex-none place-items-center ${mood ? `assistant-${mood}` : ""}`} style={{ width: size, height: size, ["--as-c" as string]: a.face.color || "#4b56a8" }}>
      {mood === "working" && <>
        <span aria-hidden="true" className="assistant-halo absolute rounded-full" />
        {big && <span aria-hidden="true" className="assistant-orbit absolute inset-[-7px]"><i /><i /><i /></span>}
      </>}
      {mood === "listening" && <span aria-hidden="true" className="assistant-glow absolute inset-0 rounded-full" />}
      <span className="assistant-bob relative"><AssistantFace face={a.face} size={size} /></span>
      {mood === "listening" && big && <span aria-hidden="true" className="assistant-think absolute"><i /><i /><i /></span>}
    </span>
  );
}
/** What it's doing now (while it works), or who it is. */
export function LiveStatus({ a, className = "" }: { a: Assistant; className?: string }) {
  const on = useWorking(a.id);
  const step = a.live?.steps.filter((x) => !x.done).at(-1)?.text;
  return on
    ? <span className={`inline-flex items-center gap-1 text-[#4b56a8] ${className}`} aria-live="polite">{step ?? "Thinking"}<span className="assistant-dots" aria-hidden="true"><i /><i /><i /></span></span>
    : <span className={`text-ink-3 ${className}`}>{a.role}</span>;
}

/** The assistant on a card: the one picked, or the teacher's first. */
export const assistantOn = (list: Assistant[] | null, m: Pick<Module, "aiAssistant">) => list?.find((x) => x.id === m.aiAssistant) ?? list?.[0];

/** The time now (for what was just said). */
const clock = () => Date.now();
/** Assistants that have said hello this session (so it's asked once). */
const greeted = new Set<string>();

/** A card it's talked about from: its title, a little of what it says, and the course. */
export type TalkCard = { title: string; text?: string; course?: string };

/** Make an assistant, or let one go (asking first). */
export async function makeAssistant(): Promise<Assistant | null> {
  const r = await post({ op: "new" });
  if (!r.ok) { toast(r.error ?? "Couldn’t make one", { icon: "x", tone: "bad" }); return null; }
  publish(r.assistants);
  return r.assistant;
}
export async function letGo(x: Assistant): Promise<boolean> {
  if (!(await confirm({ title: `Let ${x.name} go?`, body: `${x.name} forgets everything you’ve told them, and what they know about you. Cards with ${x.name} on them get your first assistant instead.`, confirm: `Let ${x.name} go`, danger: true }))) return false;
  const r = await post({ op: "delete", id: x.id });
  if (!r.ok) { toast(r.error ?? "Couldn’t do that", { icon: "x", tone: "bad" }); return false; }
  publish(r.assistants);
  return true;
}

/**
 * Talking with an assistant: the one conversation it has with its teacher (the same on every card and in the Inbox),
 * its replies' choices as buttons, files it made, and a box to say something. From a card, it knows which card; what
 * was said on other cards is marked with theirs.
 */
export function AssistantTalk({ a, card, connected, tall = false, onFile }: { a: Assistant; card?: TalkCard; connected: boolean; tall?: boolean; onFile: (f: AssistantFile) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [did, setDid] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const pickFile = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // While it works, what it's doing (asked for every second), shown step by step.
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void load(), 1000);
    return () => clearInterval(t);
  }, [busy]);
  // The box grows with what's typed (up to a few lines), and back when it's sent.
  useEffect(() => { const el = box.current; if (!el) return; el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; }, [text]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [a.chat.length, busy, a.id]);
  // The first time they meet: it says hello itself (for this card, if it's met on one), once.
  const fresh = !a.chat.length;
  useEffect(() => {
    if (!fresh || !connected || greeted.has(a.id)) return;
    greeted.add(a.id);
    // (Its answer goes to the shared list, so it shows wherever they are by then.)
    void (async () => {
      setBusy(true);
      const r = await post({ op: "hello", id: a.id, card });
      setBusy(false);
      if (r.ok) replace(r.assistant); else greeted.delete(a.id);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.id, fresh, connected]);

  useEffect(() => { setWorking(a.id, busy); }, [busy, a.id]);
  async function say(words: string) {
    if (!words.trim() || busy) return;
    setListening(a.id, false);
    setBusy(true); setDid([]); setText("");
    // What was said shows at once; the answer comes when it's ready.
    replace({ ...a, chat: [...a.chat, { from: "me", text: words.trim(), at: clock(), ...(card ? { card: card.title } : {}) }] });
    const r = await post({ op: "talk", id: a.id, text: words, card });
    setBusy(false);
    if (!r.ok) { replace(a); setText(words); return toast(r.error ?? "Your assistant couldn’t answer just now.", { icon: "x", tone: "bad" }); }
    replace(r.assistant);
    setDid(r.did ?? []);
  }
  const shown = a.chat.slice(tall ? -40 : -12);
  async function answer(id: string, yes: boolean) {
    setBusy(true);
    const r = await post({ op: "answer", id: a.id, proposal: id, yes });
    setBusy(false);
    if (r.ok) replace(r.assistant); else toast(r.error ?? "Couldn’t do that", { icon: "x", tone: "bad" });
  }
  async function read(f: File) {
    setReading(true);
    if (await giveFile(a, f)) setDid([`Read ${f.name}`]);
    setReading(false);
  }
  return (
    <div className={`flex min-h-0 flex-col ${tall ? "flex-1" : ""}`}>
      <div className={`min-h-0 space-y-2.5 overflow-y-auto pr-1 ${tall ? "flex-1" : "max-h-72"}`} aria-label={`Talking with ${a.name}`} aria-live="polite">
        {!a.chat.length && !busy && !connected && (
          <p className="w-fit max-w-[92%] rounded-[4px_14px_14px_14px] bg-[#eef0fb] px-3 py-2 leading-relaxed">I’m {a.name}, {a.role.toLowerCase()}. Once your AI is connected in Settings, we can talk.</p>
        )}
        {shown.map((l, i) => (
          <div key={`${l.at}-${i}`}>
            {/* Said on another card (or, here in the Inbox, on any card): which. */}
            {l.card && l.card !== card?.title && (shown[i - 1]?.card !== l.card) && <p className={`mb-1 text-[11px] text-ink-3 ${l.from === "me" ? "text-right" : ""}`}>on “{l.card}”</p>}
            <p className={`w-fit max-w-[92%] whitespace-pre-wrap px-3 py-2 leading-relaxed ${l.from === "me" ? "ml-auto rounded-[14px_4px_14px_14px] bg-ink text-white" : "rounded-[4px_14px_14px_14px] bg-[#eef0fb]"}`}>{l.text}</p>
            {l.file && (() => { const f = a.files?.find((x) => x.name === l.file); return f ? (
              <button type="button" onClick={() => onFile(f)} className="press mt-1.5 flex items-center gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5 text-left hover:border-line-strong">
                <Icon name="file" size={14} className="text-[#4b56a8]" /><span className="font-medium">{f.name}</span><span className="text-[11.5px] text-ink-3">Open</span>
              </button>) : null; })()}
            {/* It asks to do something: Do it, or Not now (answered: what came of it). */}
            {l.proposal && (() => {
              const pr = a.pending?.find((x) => x.id === l.proposal);
              if (!pr) return null;
              return pr.state === "waiting" ? (
                <div className="mt-2 flex items-center gap-1.5" role="group" aria-label={`${a.name} asks to: ${pr.title}`}>
                  <button type="button" disabled={busy || !connected} onClick={() => void answer(pr.id, true)} className="btn btn-dark press h-8 px-3.5 text-[12.5px]">Do it</button>
                  <button type="button" disabled={busy} onClick={() => void answer(pr.id, false)} className="btn btn-ghost press h-8 px-3 text-[12.5px]">Not now</button>
                  <span className="ml-1 text-[11.5px] text-ink-3">{pr.title}</span>
                </div>
              ) : <p className="mt-1 text-[11.5px] text-ink-3">{pr.state === "done" ? `✓ ${pr.title}: done` : `${pr.title}: not done`}</p>;
            })()}
            {/* The replies it offers, under its latest message only: a short numbered list (press one, or its
                number), and "Something else" to write your own. */}
            {l.from === "ai" && i === shown.length - 1 && !busy && !!l.choices?.length && (
              <div className="assistant-choices mt-2 overflow-hidden rounded-[14px] border border-line bg-white" role="group" aria-label={`${a.name} suggests`}>
                {l.choices.slice(0, 3).map((c, k) => (
                  <button key={c} type="button" disabled={!connected} onClick={() => void say(c)}
                    className="group flex w-full items-center gap-2.5 border-b border-line px-2.5 py-2 text-left text-[13px] transition-colors last:border-b-0 hover:bg-lane disabled:opacity-50">
                    <kbd className="grid h-5 w-5 flex-none place-items-center rounded-md bg-lane font-sans text-[11px] text-ink-3 transition-colors group-hover:bg-ink group-hover:text-white">{k + 1}</kbd>
                    <span className="flex-1">{c}</span>
                    <Icon name="arrow" size={13} className="text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" />
                  </button>
                ))}
                <button type="button" onClick={() => box.current?.focus()} className="group flex w-full items-center gap-2.5 px-2.5 py-2 text-left text-[13px] text-ink-3 transition-colors hover:bg-lane hover:text-ink">
                  <span className="grid h-5 w-5 flex-none place-items-center rounded-md bg-lane"><Icon name="pencil" size={11} /></span>
                  <span className="flex-1">Something else…</span>
                </button>
              </div>
            )}
          </div>
        ))}
        {busy && (a.live?.steps.length ? (
          // Live: each step it takes, ticked as it's done.
          <ul className="space-y-1 pl-1 text-[12.5px]" aria-label={`${a.name} is writing`}>
            {a.live.steps.map((x, i) => (
              <li key={i} className={`flex items-center gap-2 ${x.done ? "text-ink-3" : "text-ink"}`}>
                {x.done ? <Icon name="check" size={12} className="text-ok" /> : <span className="h-3 w-3 animate-spin rounded-full border-2 border-[#c9cdee] border-t-[#4b56a8]" />}
                {x.text}{x.done ? "" : "…"}
              </li>
            ))}
          </ul>
        ) : <p className="flex w-fit gap-1 rounded-[4px_14px_14px_14px] bg-[#eef0fb] px-3 py-3" aria-label={`${a.name} is writing`}>{[0, 1, 2].map((k) => <span key={k} className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#4b56a8]" style={{ animationDelay: `${k * 150}ms` }} />)}</p>)}
        {did.length > 0 && <ul className="space-y-0.5 pl-1 text-[12px] text-ink-3">{did.map((d, i) => <li key={i} className="flex items-center gap-1.5"><Icon name="check" size={11} className="text-ok" />{d}</li>)}</ul>}
        <div ref={end} />
      </div>
      {/* One quiet box at the bottom: + gives it a file to read; Enter sends (Shift+Enter, a new line). */}
      <form className="mt-3 flex flex-none items-end gap-1 rounded-[18px] border border-line bg-white p-1.5 shadow-[0_4px_14px_-10px_rgba(20,20,18,0.35)] transition-colors focus-within:border-line-strong" onSubmit={(e) => { e.preventDefault(); void say(text); }}>
        <input ref={pickFile} type="file" accept=".pdf,.docx,.md,.markdown,.txt,.csv" className="hidden" aria-label="A file to read" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void read(f); }} />
        <button type="button" onClick={() => pickFile.current?.click()} disabled={reading || !connected} aria-label={`Give ${a.name} a file to read`} title={reading ? "Reading…" : "Give a file to read"}
          className="press grid h-8 w-8 flex-none place-items-center rounded-full text-ink-3 hover:bg-lane hover:text-ink disabled:opacity-50">{reading ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-line-strong border-t-ink" /> : <Icon name="plus" size={16} />}</button>
        <textarea ref={box} rows={1} value={text} onChange={(e) => { setText(e.target.value); setListening(a.id, !!e.target.value.trim()); }} onBlur={() => setListening(a.id, false)} disabled={!connected}
          onKeyDown={(e) => { const pick = !text && /^[1-3]$/.test(e.key) ? shown.at(-1)?.choices?.[Number(e.key) - 1] : undefined; if (pick && shown.at(-1)?.from === "ai" && !busy) { e.preventDefault(); void say(pick); return; } if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void say(text); } }}
          placeholder={connected ? `Reply to ${a.name}…` : "Connect your AI in Settings to talk"} aria-label={`Tell ${a.name} something`}
          className="max-h-40 min-h-8 flex-1 resize-none bg-transparent px-1 py-1.5 text-[13.5px] leading-snug outline-none placeholder:text-ink-3" />
        <button type="submit" disabled={busy || !text.trim() || !connected} aria-label="Send" title="Send"
          className="press grid h-8 w-8 flex-none place-items-center rounded-full bg-ink text-white transition-colors disabled:bg-line-strong">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5" /><path d="m5 12 7-7 7 7" /></svg>
        </button>
      </form>
    </div>
  );
}

/** Give an assistant a file to read: its words are taken out and kept with it. */
async function giveFile(a: Assistant, f: File): Promise<boolean> {
  const fd = new FormData();
  fd.set("id", a.id); fd.set("file", f);
  const r = await fetch("/api/assistants/file", { method: "POST", body: fd }).then((x) => x.json()).catch(() => ({ ok: false }));
  if (!r.ok) { toast(r.error ?? "Couldn’t add that file", { icon: "x", tone: "bad" }); return false; }
  replace(r.assistant);
  return true;
}

/** What an assistant keeps: what it was told to remember, what it knows about its teacher, and its files. */
export function AssistantKnows({ a, onFile }: { a: Assistant; onFile: (f: AssistantFile) => void }) {
  const [all, setAll] = useState<"mem" | "about" | null>(null);
  const [adding, setAdding] = useState(false);
  const pickFile = useRef<HTMLInputElement>(null);
  async function addFile(f: File) {
    setAdding(true);
    if (await giveFile(a, f)) toast(`${a.name} has read “${f.name}”`, { icon: "check" });
    setAdding(false);
  }
  const drop = async (body: object) => { const r = await post({ id: a.id, ...body }); if (r.ok) replace(r.assistant); };
  const list = (items: { id: string; text: string; card?: string }[], which: "mem" | "about", empty: string, gone: (id: string) => void, label: string) => !items.length
    ? <p className="pt-1.5 text-[12.5px] text-ink-3">{empty}</p>
    : (
      <>
        <ul className="space-y-1">
          {(all === which ? items : items.slice(-4)).map((x) => (
            <li key={x.id} className="group/mem flex items-start gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5">
              <span className="min-w-0 flex-1 leading-snug">{x.text}{x.card && <span className="text-ink-3"> · on “{x.card}”</span>}</span>
              <button type="button" onClick={() => gone(x.id)} aria-label={`${label}: ${x.text}`} title={label} className="press grid h-5 w-5 flex-none place-items-center rounded text-ink-3 opacity-0 hover:text-ink focus-visible:opacity-100 group-hover/mem:opacity-100 pointer-coarse:opacity-100"><Icon name="x" size={11} /></button>
            </li>
          ))}
        </ul>
        {items.length > 4 && <button type="button" onClick={() => setAll((v) => (v === which ? null : which))} className="mt-1 text-[12px] text-ink-3 underline">{all === which ? "Fewer" : `All ${items.length}`}</button>}
      </>
    );
  return (
    <>
      <span className="pt-1.5 text-ink-2">{a.name} remembers</span>
      <div>{list(a.memory, "mem", `Nothing yet. What you tell ${a.name} to keep doing shows here.`, (id) => void drop({ op: "forget", memory: id }), "Forget this")}</div>
      <span className="pt-1.5 text-ink-2">Knows about you</span>
      <div>{list(a.about ?? [], "about", `${a.name} gets to know you as you talk: who you teach, and how.`, (id) => void drop({ op: "unlearn", about: id }), "Take this back")}</div>
      <span className="pt-1.5 text-ink-2">{a.name} may</span>
      <div className="grid gap-2">
        {([["build", "Build", "Make and change courses, lessons and cards (where no student is yet)", "do"], ["students", "Reach students", "Deal and change cards students have, give feedback, send reminders, make videos", "ask"]] as const).map(([area, name, what, start]) => {
          const level = a.may?.[area] ?? start;
          return (
            <div key={area} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-white px-2.5 py-2">
              <span className="min-w-0 flex-1"><span className="block font-medium">{name}</span><span className="block text-[11.5px] text-ink-3">{what}</span></span>
              <span className="inline-flex rounded-[8px] bg-lane p-[2px]" role="radiogroup" aria-label={`${a.name} may: ${name}`}>
                {([["do", "Do it"], ["ask", "Ask me"], ["never", "Never"]] as const).map(([v, label]) => (
                  <button key={v} type="button" role="radio" aria-checked={level === v} onClick={() => void drop({ op: "may", area, level: v })}
                    className={`press h-6 rounded-[6px] px-2 text-[11.5px] ${level === v ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{label}</button>
                ))}
              </span>
            </div>
          );
        })}
        <p className="text-[11.5px] text-ink-3">Reading your courses and students’ work is always fine. Only you can delete, invite or let in students, change grades, or change your account.</p>
      </div>
      <span className="pt-1.5 text-ink-2">{a.name}’s files</span>
      <div>
        {!!a.files?.length && (
          <ul className="mb-1.5 space-y-1">
            {a.files.map((f) => (
              <li key={f.id} className="group/file flex items-center gap-2 rounded-lg border border-line bg-white px-2.5 py-1.5">
                <Icon name={f.kind === "made" ? "sparkles" : "file"} size={13} className={f.kind === "made" ? "text-[#4b56a8]" : "text-ink-3"} />
                <button type="button" onClick={() => onFile(f)} className="min-w-0 flex-1 truncate text-left hover:underline">{f.name}</button>
                <span className="flex-none text-[11px] text-ink-3">{f.kind === "made" ? `by ${a.name}` : f.pages ? `${f.pages} page${f.pages === 1 ? "" : "s"}` : `${Math.max(1, Math.round(f.text.length / 1000))}k characters`}</span>
                <button type="button" onClick={() => void drop({ op: "removeFile", file: f.id })} aria-label={`Remove “${f.name}”`} title="Remove" className="press grid h-5 w-5 flex-none place-items-center rounded text-ink-3 opacity-0 hover:text-ink focus-visible:opacity-100 group-hover/file:opacity-100 pointer-coarse:opacity-100"><Icon name="x" size={11} /></button>
              </li>
            ))}
          </ul>
        )}
        <input ref={pickFile} type="file" accept=".pdf,.docx,.md,.markdown,.txt,.csv" className="hidden" aria-label="A file to read" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addFile(f); }} />
        <button type="button" disabled={adding} onClick={() => pickFile.current?.click()} className="press flex h-9 items-center gap-1.5 rounded-lg border-[1.5px] border-dashed border-line-strong bg-white/60 px-3 text-[12.5px] text-ink-2 hover:border-ink-3 hover:text-ink disabled:opacity-60">
          <Icon name="upload" size={13} /> {adding ? `${a.name} is reading it…` : "Give a file to read (a rubric, a model answer, notes)"}
        </button>
      </div>
    </>
  );
}

/** A file, to read and save: what it says, as the assistant reads it. */
export function FileView({ f, by, onClose }: { f: AssistantFile; by?: string; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-ink/30 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} role="dialog" aria-label={f.name}>
      <div className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center gap-2 border-b border-line px-4 py-3">
          <Icon name={f.kind === "made" ? "sparkles" : "file"} size={14} />
          <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
          {f.kind === "made" && by && <span className="text-[11.5px] text-ink-3">written by {by}</span>}
          <button type="button" onClick={() => { const url = URL.createObjectURL(new Blob([f.text], { type: "text/markdown" })); const l = document.createElement("a"); l.href = url; l.download = /\.(md|txt|csv)$/i.test(f.name) ? f.name : `${f.name.replace(/\.(pdf|docx)$/i, "")}.md`; l.click(); URL.revokeObjectURL(url); }} className="btn btn-ghost press h-8 px-3 text-[12.5px]"><Icon name="download" size={12} /> Download</button>
          <button type="button" onClick={onClose} aria-label="Close" className="press grid h-8 w-8 place-items-center rounded-lg text-ink-3 hover:bg-lane"><Icon name="x" size={14} /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4"><RichText text={f.text} className="text-[13.5px] leading-relaxed" /></div>
      </div>
    </div>
  );
}

/**
 * A card's AI feedback, as a person: its assistant's face (pressed, to pick another, make one, or let one go), and the
 * conversation with it, which it knows is about this card. What it keeps is listed under, and a note says what it
 * should know for this card only.
 */
export function AiAssistant({ m, set, connected, course }: { m: Module; set: (patch: Partial<Module>) => void; connected: boolean; /** The course's title, for it to know where it is. */ course?: string }) {
  const list = useAssistants();
  const a = assistantOn(list, m);
  const [pick, setPick] = useState(false);
  const [open, setOpen] = useState<AssistantFile | null>(null);
  if (!list) return <p className="text-[12.5px] text-ink-3">Loading your assistants…</p>;
  const card: TalkCard = { title: m.title, text: m.body?.slice(0, 1500), course };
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
        <button type="button" onClick={async () => { const x = await makeAssistant(); if (x) set({ aiAssistant: x.id }); }} className="press w-fit rounded-xl border-[1.5px] border-dashed border-line-strong px-4 py-3 text-ink-2 hover:text-ink">+ Make an assistant</button>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[7.5rem_1fr]">
          <div className="relative flex flex-col items-center text-center">
            <button type="button" onClick={() => setPick((v) => !v)} aria-expanded={pick} aria-label={`${a.name}. Change assistant`} title="Change assistant"
              className="press rounded-full transition-transform duration-200 ease-[var(--ease-spring)] hover:scale-105"><LiveFace a={a} size={76} /></button>
            <span className="mt-2 text-[14.5px] font-semibold">{a.name}</span>
            <LiveStatus a={a} className="text-[11.5px]" />
            {pick && (
              <div role="listbox" aria-label="Your assistants" className="absolute left-0 top-[86px] z-20 w-60 rounded-xl bg-white p-1.5 text-left shadow-[0_16px_34px_-14px_rgba(20,20,18,0.35),inset_0_0_0_1px_#e6e5e0]">
                {list.map((x) => (
                  <div key={x.id} className={`group/as flex items-center gap-2 rounded-lg px-1.5 py-1.5 ${x.id === a.id ? "bg-lane" : "hover:bg-lane"}`}>
                    <button type="button" role="option" aria-selected={x.id === a.id} onClick={() => { set({ aiAssistant: x.id }); setPick(false); }} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <AssistantFace face={x.face} size={28} />
                      <span className="min-w-0"><span className="block truncate font-medium">{x.name}</span><span className="block truncate text-[11.5px] text-ink-3">{x.role}</span></span>
                    </button>
                    <button type="button" onClick={async () => { if (await letGo(x) && m.aiAssistant === x.id) set({ aiAssistant: undefined }); }} aria-label={`Let ${x.name} go`} title={`Let ${x.name} go`} className="press grid h-6 w-6 flex-none place-items-center rounded-md text-ink-3 opacity-0 hover:bg-white hover:text-bad focus-visible:opacity-100 group-hover/as:opacity-100"><Icon name="trash" size={12} /></button>
                  </div>
                ))}
                <button type="button" onClick={async () => { setPick(false); const x = await makeAssistant(); if (x) set({ aiAssistant: x.id }); }} className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-ink-2 hover:bg-lane hover:text-ink"><Icon name="plus" size={13} /> New assistant</button>
              </div>
            )}
          </div>
          <AssistantTalk key={a.id} a={a} card={card} connected={connected} onFile={setOpen} />
        </div>
      )}
      {a && (
        <div className="grid gap-x-3 gap-y-2 border-t border-line pt-3 sm:grid-cols-[7.5rem_1fr]">
          <AssistantKnows a={a} onFile={setOpen} />
          <span className="pt-1.5 text-ink-2">Just on this card</span>
          <textarea value={m.aiNote ?? ""} onChange={(e) => set({ aiNote: e.target.value || undefined })} rows={2} placeholder={`Anything ${a.name} should know for “${m.title}” only`} aria-label="Just on this card" className="field resize-y text-[13px]" />
        </div>
      )}
      {open && <FileView f={open} by={a?.name} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** The Inbox's list of assistants: each by its face and name, and a way to make another. */
export function AssistantRail({ current, onPick }: { current?: string; onPick: (id: string) => void }) {
  const list = useAssistants();
  return (
    <>
      <div className="px-2.5 pb-1 pt-3 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-ink-3 max-sm:hidden">Teaching assistants</div>
      {(list ?? []).map((x) => (
        <button key={x.id} type="button" onClick={() => onPick(x.id)} aria-current={current === x.id ? "page" : undefined}
          className={`press flex w-full flex-none items-center gap-2 whitespace-nowrap rounded-lg px-2 py-1.5 text-left text-[13px] max-sm:w-auto ${current === x.id ? "bg-white font-medium text-ink shadow-[0_0_0_1px_var(--color-line,#e6e6e3)]" : "text-ink-2 hover:bg-black/[0.04]"}`}>
          <AssistantFace face={x.face} size={20} />
          <span className="min-w-0 flex-1 truncate">{x.name}</span>
        </button>
      ))}
      <button type="button" onClick={async () => { const x = await makeAssistant(); if (x) onPick(x.id); }} className="press flex w-full flex-none items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-ink-3 hover:bg-black/[0.04] hover:text-ink max-sm:w-auto">
        <Icon name="plus" size={12} /> New assistant
      </button>
    </>
  );
}

/**
 * An assistant in the Inbox: the same conversation as on every card (what was said on a card shows which), and what
 * it keeps: what it was told to remember, what it knows about you, and its files.
 */
export function AssistantRoom({ id, connected, onClose, onGone }: { id: string; connected: boolean; onClose: () => void; onGone: () => void }) {
  const list = useAssistants();
  const a = list?.find((x) => x.id === id);
  const [tab, setTab] = useState<"talk" | "keeps">("talk");
  const [open, setOpen] = useState<AssistantFile | null>(null);
  if (!a) return <p className="p-4 text-[13px] text-ink-3">{list ? "That assistant isn’t here any more." : "Loading…"}</p>;
  return (
    <div className="flex min-h-0 flex-1 flex-col text-[13px]">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <LiveFace a={a} size={40} />
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{a.name}</span><LiveStatus a={a} className="block truncate text-[12px]" /></span>
        <span className="inline-flex rounded-[9px] bg-lane p-[3px]" role="tablist">
          {([["talk", "Talk"], ["keeps", "What they keep"]] as const).map(([v, name]) => (
            <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={`press h-7 rounded-[7px] px-3 text-[12.5px] ${tab === v ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{name}</button>
          ))}
        </span>
        <button type="button" onClick={async () => { if (await letGo(a)) onGone(); }} aria-label={`Let ${a.name} go`} title={`Let ${a.name} go`} className="btn btn-quiet press h-8 w-8 justify-center px-0 text-ink-3 hover:text-bad"><Icon name="trash" size={14} /></button>
        <button type="button" onClick={onClose} aria-label="Close inbox" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="x" size={16} /></button>
      </header>
      {tab === "talk"
        ? <div className="flex min-h-0 flex-1 flex-col p-4"><AssistantTalk key={a.id} a={a} connected={connected} tall onFile={setOpen} /></div>
        : <div className="grid content-start gap-x-3 gap-y-2 overflow-y-auto p-4 sm:grid-cols-[8rem_1fr]"><AssistantKnows a={a} onFile={setOpen} /></div>}
      {open && <FileView f={open} by={a.name} onClose={() => setOpen(null)} />}
    </div>
  );
}
