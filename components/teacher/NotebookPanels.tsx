"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../Icon";

/** One panel: a short line under a small picture; opened, the whole of it, to change or take away. */
export type Panel = { id: string; short: string; full: string; title?: string; tag?: string };

/** A picture for a line, from what it's about (the first that fits), drawn from the site's own icons. */
const PICS: [RegExp, string][] = [
  [/^how .{2,60} (is )?made|\bhow (they|you) make courses/i, "builder"],
  [/\b(bundl|reorder|unbundl|stack)/i, "layers"],
  [/\b(feedback|comment|repl(y|ies)|message|tone)\b/i, "message"],
  [/\b(quiz|question|poll|option|multiple.choice)/i, "quiz"],
  [/\b(rubric|grade|grading|score|mark|done when|criteria)/i, "check"],
  [/\b(schedul|week|calendar|date|due|deadline|holiday|term)/i, "calendar"],
  [/\b(minute|time|late|delay|hold)\b/i, "clock"],
  [/\b(countr|world|abroad|language|translat|spanish|french)/i, "globe"],
  [/\b(student|class|group|enrol|pupil|learner)/i, "users"],
  [/\b(picture|image|cover|colou?r|visual|photo)/i, "image"],
  [/\b(remov|delet|trash|take back|took back)/i, "reset"],
  [/\b(emergenc|safety|fire|danger|first aid)/i, "info"],
  [/\b(video|record)/i, "video"],
  [/\b(read|reading|book|source|cite|paper)s?\b/i, "edu-book"],
  [/\b(lesson|card|course|unit)s?\b/i, "builder"],
  [/\b(text|word|writ|sentence|short)/i, "edu-writing"],
  [/\b(science|physics|chemistr|biolog|ecosystem)/i, "edu-science"],
  [/\b(math|number|fraction)/i, "edu-maths"],
  [/\b(histor|revolution)/i, "edu-history"],
  [/\b(music|song)/i, "edu-music"],
  [/\b(art|draw|paint)\b/i, "edu-art"],
];
const picOf = (...said: string[]) => { for (const s of said) { const p = PICS.find(([re]) => re.test(s))?.[1]; if (p) return p; } return "edu-idea"; };
/** Each panel's own pale ground (by its id: two panels with the same picture still differ), so a row reads like a
 *  strip and not a list. */
const GROUNDS = ["#e4ebf5", "#f4ead2", "#e3efe1", "#f2e2dc", "#ece3f1", "#dfecef", "#f5e6d0", "#e5e8f4", "#f1ebdc"];
const groundOf = (id: string) => GROUNDS[[...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % GROUNDS.length];

/** Shown when a long line is a panel's caption: "How “X” is made: …" says "How “X” is made"; else its first clause. */
export function shortLine(text: string) {
  const t = text.trim();
  const head = t.match(/^(How [^:]{3,60}?)(?: \(across \d+\))?:/)?.[1];
  if (head) return head.replace(/^How they make/, "How you make");
  const first = t.split(/(?<=[.!?])\s|:\s|;\s/)[0];
  return first.length <= 90 ? first.replace(/[.]$/, "") : t;
}

/**
 * A page of the Notebook as a comic strip: nine panels to a page, each a small picture and a short line. Pressing one
 * opens it across the row to change its words or take it away; the last panel adds one.
 */
export function NotebookPanels({ items, kind, name, empty, onSave, onRemove }: {
  items: Panel[];
  kind: "about" | "know";
  /** Her name, for the words. */
  name: string;
  empty: string;
  onSave: (id: string | null, text: string, title?: string) => Promise<boolean>;
  onRemove: (id: string) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(-8);
  const add = open === "+new";
  return (
    <div>
      {!items.length && !add && <p className="mb-2 pt-1.5 text-[12.5px] text-ink-3">{empty}</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(3,minmax(0,11rem))]" role="list" aria-label={kind === "about" ? `What ${name} knows about you` : `${name}’s know-how`}>
        {shown.map((p) => open === p.id
          ? <Editor key={p.id} p={p} kind={kind} onCancel={() => setOpen(null)} onSave={async (text, title) => { if (await onSave(p.id, text, title)) setOpen(null); }} onRemove={() => { setOpen(null); onRemove(p.id); }} />
          : <Tile key={p.id} p={p} onOpen={() => setOpen(p.id)} />)}
        {add
          ? <Editor p={{ id: "", short: "", full: "" }} kind={kind} onCancel={() => setOpen(null)} onSave={async (text, title) => { if (await onSave(null, text, title)) setOpen(null); }} />
          : (
            <button type="button" onClick={() => setOpen("+new")} role="listitem"
              className="press flex min-h-[7.25rem] flex-col items-center justify-center gap-1 rounded-[4px] border-[1.5px] border-dashed border-line-strong text-[12px] text-ink-3 hover:border-ink-3 hover:text-ink">
              <Icon name="plus" size={16} />{kind === "about" ? `Tell ${name} something` : "Add a way of doing"}
            </button>
          )}
      </div>
      {items.length > 8 && <button type="button" onClick={() => setAll((v) => !v)} className="mt-1.5 text-[12px] text-ink-3 underline">{all ? "Fewer" : `All ${items.length}`}</button>}
    </div>
  );
}

function Tile({ p, onOpen }: { p: Panel; onOpen: () => void }) {
  // (What it's for first: "Writing feedback" is about feedback, whatever its steps mention.)
  const pic = p.title ? picOf(p.title, p.full) : picOf(p.full);
  return (
    <button type="button" onClick={onOpen} role="listitem" title={p.full.length > p.short.length ? p.full.slice(0, 300) : undefined}
      className="press group flex min-h-[7.25rem] flex-col overflow-hidden rounded-[4px] border-[1.5px] border-[#1b1b1a] bg-white text-left transition-transform duration-150 hover:-rotate-[0.6deg]">
      <span className="relative flex h-14 flex-none items-center justify-center border-b-[1.5px] border-[#1b1b1a]"
        style={{ backgroundColor: groundOf(p.id), backgroundImage: "radial-gradient(rgba(27,27,26,0.14) 0.9px, transparent 1.2px)", backgroundSize: "5px 5px" }}>
        <Icon name={pic} size={22} strokeWidth={1.8} className="text-[#1b1b1a]" />
        {p.tag && <span className="absolute left-1 top-1 rounded-[3px] border border-[#1b1b1a] bg-white px-1 text-[9.5px] leading-[14px]">{p.tag}</span>}
      </span>
      <span className="line-clamp-3 px-2 py-1.5 text-[11.5px] leading-snug text-ink">{p.short}</span>
    </button>
  );
}

/** A panel opened across its row: its words to change (and, for know-how, its short name), Save, Take away. */
function Editor({ p, kind, onSave, onCancel, onRemove }: { p: Panel; kind: "about" | "know"; onSave: (text: string, title?: string) => Promise<void>; onCancel: () => void; onRemove?: () => void }) {
  const [text, setText] = useState(p.full);
  const [title, setTitle] = useState(p.title ?? "");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const first = useRef<HTMLInputElement>(null);
  // (The caret at the end of what's there, to add to it.)
  useEffect(() => { const el = kind === "know" && !p.id ? first.current : box.current; el?.focus(); el?.setSelectionRange(el.value.length, el.value.length); }, [kind, p.id]);
  const save = async () => { if (busy || !text.trim()) return; setBusy(true); await onSave(text, kind === "know" ? title : undefined); setBusy(false); };
  const changed = text.trim() !== p.full.trim() || (kind === "know" && title.trim() !== (p.title ?? "").trim());
  return (
    <div role="listitem" data-over-inbox className="col-span-full rounded-[4px] border-[1.5px] border-[#1b1b1a] bg-white p-2.5"
      onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onCancel(); } if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void save(); } }}>
      {kind === "know" && <input ref={first} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="What it’s for (“Writing feedback”)" aria-label="What it’s for" className="field mb-1.5 h-8 w-full py-0 text-[13px] font-medium" />}
      <textarea ref={box} value={text} onChange={(e) => setText(e.target.value)} rows={kind === "know" ? 6 : 3} maxLength={kind === "know" ? 2500 : 400}
        placeholder={kind === "about" ? "Something about you or your classes (“My students are 14 and new to the subject.”)" : "How you like it done, step by step"}
        aria-label={kind === "about" ? "What it says" : "How you like it done"} className="field w-full resize-y py-1.5 text-[13px] leading-relaxed" />
      <div className="mt-2 flex items-center gap-1.5">
        <button type="button" onClick={() => void save()} disabled={busy || !text.trim() || (kind === "know" && !title.trim()) || (!!p.id && !changed)} className="btn btn-dark press h-8 px-3 text-[12.5px]">{busy ? "Saving…" : p.id ? "Save" : "Add"}</button>
        <button type="button" onClick={onCancel} className="btn btn-ghost press h-8 px-3 text-[12.5px]">Cancel</button>
        <span className="flex-1" />
        {onRemove && <button type="button" onClick={onRemove} className="btn btn-quiet press h-8 px-2.5 text-[12.5px] text-ink-3 hover:!text-bad"><Icon name="trash" size={12} /> Take away</button>}
      </div>
    </div>
  );
}

type Version = { v: string; what: string; changes: { date: string; text: string }[] };

/** Her version, quietly at the foot of her Notebook; pressed, what changed in each of her versions, newest first. */
export function OliveVersion({ name }: { name: string }) {
  const [log, setLog] = useState<{ mine: string; versions: Version[] } | null>(null);
  const [open, setOpen] = useState(false);
  const [unfolded, setUnfolded] = useState<string | null>(null);
  useEffect(() => { fetch("/api/assistants/changelog").then((r) => (r.ok ? r.json() : null)).then((j) => j && setLog(j)).catch(() => {}); }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [open]);
  if (!log) return <div className="col-span-full h-8" />;
  const shown = unfolded ?? log.mine;
  return (
    <div className="col-span-full flex justify-center pt-3">
      <button type="button" onClick={() => setOpen(true)} data-olive-version className="press rounded-full px-2.5 py-1 font-mono text-[11.5px] text-ink-3 hover:bg-lane hover:text-ink" title={`What changed in each of ${name}’s versions`}>
        {name} {log.mine}
      </button>
      {open && createPortal(
        <div data-over-inbox className="fade fixed inset-0 z-[80] flex items-center justify-center bg-[rgba(24,24,22,0.25)] p-4 backdrop-blur-[2px]" onClick={() => setOpen(false)}>
          <div className="pop flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-line bg-white shadow-[0_30px_80px_-24px_rgba(20,20,18,0.45)]" role="dialog" aria-modal="true" aria-label={`${name}’s versions`} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center px-5 pb-2 pt-4">
              <h2 className="flex-1 text-[15px] font-medium">What changed in {name}</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="btn btn-quiet press h-8 w-8 justify-center px-0"><Icon name="x" size={15} /></button>
            </div>
            <div className="min-h-0 overflow-y-auto px-5 pb-5">
              {log.versions.map((x) => (
                <section key={x.v} className="border-t border-line py-3 first:border-t-0">
                  <button type="button" onClick={() => setUnfolded(shown === x.v ? "-" : x.v)} aria-expanded={shown === x.v} className="flex w-full items-baseline gap-2 text-left">
                    <span className="font-mono text-[13px] font-semibold">{x.v}</span>
                    {x.v === log.mine && <span className="rounded-full bg-[#eef0fb] px-1.5 text-[11px] text-[#4b56a8]">yours</span>}
                    <span className="flex-1" />
                    {!!x.changes.length && <span className="text-[11.5px] text-ink-3">{x.changes.length} {x.changes.length === 1 ? "change" : "changes"}</span>}
                    <Icon name="chevron" size={11} className={`flex-none text-ink-3 transition-transform ${shown === x.v ? "rotate-180" : ""}`} />
                  </button>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">{x.what}</p>
                  {shown === x.v && !!x.changes.length && (
                    <ul className="mt-2 space-y-1.5">
                      {x.changes.map((c, i) => (
                        <li key={i} className="flex gap-3 text-[12.5px] leading-relaxed">
                          <span className="w-12 flex-none pt-px font-mono text-[11px] text-ink-3">{new Date(`${c.date}T12:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                          <span className="min-w-0 flex-1">{c.text}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
