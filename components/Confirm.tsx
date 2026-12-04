"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

/**
 * A confirmation in the site's own style, in place of the browser's confirm() box.
 *   if (await ask({ title: "Delete this card?", body: "…", confirm: "Delete", danger: true })) { … }
 */
/** `typeToConfirm`: the confirm button stays off until this is typed exactly (a name, for a delete that can’t be undone). */
type Ask = { title: string; body?: string; confirm?: string; cancel?: string; danger?: boolean; typeToConfirm?: string };
/** A question with several answers; null: none of them (closed, Esc). */
type Choose = { title: string; body?: string; options: { id: string; label: string; main?: boolean; danger?: boolean }[] };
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

function Box({ q }: { q: Pending }) {
  const [typed, setTyped] = useState("");
  const must = q.typeToConfirm?.trim();
  const ok = !must || typed.trim() === must;
  const field = useRef<HTMLInputElement>(null);
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!q) return;
    (field.current ?? yes.current)?.focus();
    // Esc and Enter belong to this box while it's open, not to the page under it (an open editor, delete mode).
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); settle(false); }
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [q]);
  return createPortal(
    <div data-confirm className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/25 p-4" onMouseDown={(e) => e.target === e.currentTarget && settle(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="pop w-full max-w-sm rounded-2xl bg-white p-5 shadow-[0_30px_80px_-24px_rgba(20,20,18,0.45)]">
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
          <div className="mt-5 flex justify-end gap-2">
            {q.options.map((o) => (
              <button key={o.id} ref={o.main ? yes : undefined} onClick={() => pick(o.id)} className={`btn press h-9 px-4 ${o.main ? "btn-dark" : "btn-ghost"} ${o.danger ? "!text-bad" : ""}`}>{o.label}</button>
            ))}
          </div>
        ) : <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => settle(false)} className="btn btn-quiet press h-9">{q.cancel ?? "Cancel"}</button>
          <button ref={yes} onClick={() => settle(true)} disabled={!ok} className={`btn press h-9 px-4 text-white disabled:opacity-40 ${q.danger ? "bg-bad hover:bg-bad/90" : "btn-dark"}`}>{q.confirm ?? "OK"}</button>
        </div>}
      </div>
    </div>,
    document.body,
  );
}
