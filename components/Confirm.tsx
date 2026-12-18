"use client";
// zoom-safe: drawn into <body> (not zoomed); its shade's holes are screen rects. (See lib/zoom.ts.)

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

/**
 * A confirmation in the site's own style, in place of the browser's confirm() box.
 *   if (await ask({ title: "Delete this card?", body: "…", confirm: "Delete", danger: true })) { … }
 */
/** `typeToConfirm`: the confirm button stays off until this is typed exactly (a name, for a delete that can’t be undone). */
type Ask = { title: string; /** Words, or words with what matters picked out (in red, say). */ body?: React.ReactNode; confirm?: string; cancel?: string; danger?: boolean; typeToConfirm?: string };
/** A question with several answers; null: none of them (closed, Esc). */
type Choose = { title: string; body?: React.ReactNode; options: { id: string; label: string; main?: boolean; danger?: boolean; /** Before its words, as its button elsewhere has it. */ icon?: React.ReactNode }[] };
type Pending = Ask & { seq: number; resolve: (ok: boolean) => void; options?: Choose["options"]; pick?: (id: string) => void };
let seq = 0;

let current: Pending | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function ask(q: Ask): Promise<boolean> {
  current?.resolve(false);
  return new Promise((resolve) => {
    current = { ...q, seq: ++seq, resolve };
    emit();
  });
}

export function choose(q: Choose): Promise<string | null> {
  current?.resolve(false);
  return new Promise((resolve) => {
    current = { ...q, seq: ++seq, resolve: () => resolve(null), pick: (id) => resolve(id) };
    emit();
  });
}

// For trying the box out locally (tests, the dev server): window.__qhAsk({ title: "…" }) opens one that does nothing,
// whatever is pressed. Never on the live site.
if (typeof window !== "undefined" && process.env.NODE_ENV !== "production") (window as unknown as { __qhAsk?: typeof ask }).__qhAsk = ask;

function settle(ok: boolean) {
  const c = current;
  current = null;
  emit();
  c?.resolve(ok);
}

function pick(id: string) {
  const c = current;
  current = null;
  emit();
  c?.pick?.(id);
}

/** Mounted once, in the root layout. */
export function ConfirmHost() {
  const q = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => current, () => null);
  return q ? <Box key={q.seq} q={q} /> : null;
}

// The assistant's places (her conversation in the Inbox, her face, her door) stay open while a question is up: the
// teacher can ask her about it ("yes, save it") and she presses it for them. The question sits beside them.
const HERS = "[role=dialog][aria-label=Inbox], [data-olive-dock], .olive-door";
type Hole = { x: number; y: number; w: number; h: number };
function holesNow(): Hole[] {
  return [...document.querySelectorAll<HTMLElement>(HERS)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 4 && r.height > 4)
    .map((r) => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }));
}
const inHers = (n: EventTarget | null) => n instanceof Element && !!n.closest(HERS);

function Box({ q }: { q: Pending }) {
  const [typed, setTyped] = useState("");
  const must = q.typeToConfirm?.trim();
  const ok = !must || typed.trim() === must;
  const field = useRef<HTMLInputElement>(null);
  const yes = useRef<HTMLButtonElement>(null);
  const [holes, setHoles] = useState<Hole[]>(() => (typeof document === "undefined" ? [] : holesNow()));
  useEffect(() => {
    const t = setInterval(() => setHoles((was) => { const now = holesNow(); return JSON.stringify(now) === JSON.stringify(was) ? was : now; }), 300);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!q) return;
    // (Not while they're writing to her: Enter there mustn't answer this.)
    if (!inHers(document.activeElement)) (field.current ?? yes.current)?.focus();
    // Esc and Enter belong to this box while it's open, not to the page under it (an open editor, delete mode).
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !inHers(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); settle(false); }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [q]);
  // Her places cut out of the shade (seen and pressed through it); the question in the room left beside the Inbox.
  const vw = typeof window === "undefined" ? 0 : window.innerWidth, vh = typeof window === "undefined" ? 0 : window.innerHeight;
  const clip = holes.length ? `path(evenodd, "M0 0H${vw}V${vh}H0Z${holes.map((h) => `M${h.x} ${h.y}h${h.w}v${h.h}h${-h.w}Z`).join("")}")` : undefined;
  // The Inbox, full height at the right: the room left of it, or none (it fills the screen).
  const tall = holes.filter((h) => h.h > vh * 0.6);
  const side = tall.length ? Math.min(...tall.map((h) => h.x)) : vw;
  return createPortal(
    <div data-confirm data-mist className="pointer-events-none fixed inset-0 z-[300]">
      <div className="pointer-events-auto absolute inset-0 bg-ink/25" style={clip ? { clipPath: clip } : undefined} onMouseDown={() => settle(false)} />
      {/* (Beside the Inbox when there's room; over its top when it fills the screen, its box to write in still clear.) */}
      <div className={`absolute inset-0 flex justify-center p-4 ${side < vw && side <= 340 ? "items-start pt-24" : "items-center"}`} style={side < vw && side > 340 ? { paddingRight: vw - side + 16 } : undefined}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="pop pointer-events-auto h-fit w-full max-w-sm rounded-2xl bg-white p-5 shadow-[0_30px_80px_-24px_rgba(20,20,18,0.45)]">
        <h2 id="confirm-title" className="text-[16px] font-medium leading-snug">{q.title}</h2>
        {q.body && <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{q.body}</p>}
        {must && (
          <label className="mt-3 block text-[12.5px] text-ink-2">
            Type <b className="font-semibold text-ink">{must}</b> to delete it
            <input ref={field} value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && ok) settle(true); }}
              aria-label={`Type ${must} to confirm`} autoComplete="off" spellCheck={false} className="field mt-1.5 h-9 w-full text-[13.5px]" />
          </label>
        )}
        {q.options ? (
          <div className="mt-5 flex flex-wrap justify-end gap-2" /* (long choices wrap rather than run out of the box) */>
            {q.options.map((o) => (
              <button key={o.id} ref={o.main ? yes : undefined} onClick={() => pick(o.id)} className={`btn press h-9 px-4 ${o.main ? "btn-dark" : "btn-ghost"} ${o.danger ? "!text-bad" : ""} ${o.icon ? "gap-1.5" : ""}`}>{o.icon}{o.label}</button>
            ))}
          </div>
        ) : <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => settle(false)} className="btn btn-quiet press h-9">{q.cancel ?? "Cancel"}</button>
          <button ref={yes} onClick={() => settle(true)} disabled={!ok} className={`btn press h-9 px-4 text-white disabled:opacity-40 ${q.danger ? "bg-bad hover:bg-bad/90" : "btn-dark"}`}>{q.confirm ?? "OK"}</button>
        </div>}
      </div>
      </div>
    </div>,
    document.body,
  );
}

// (On a computer running Questhand to try it out: a question, by hand.)
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") (window as unknown as { qhAsk: typeof ask }).qhAsk = ask;
