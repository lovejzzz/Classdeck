"use client";

import type { Module } from "@/lib/types";
import { peerPartsOf, type PeerPart } from "@/lib/peerparts";
import { Icon } from "../Icon";

/** Two or three choices side by side, the picked one raised. */
export function Seg<T extends string>({ value, options, onPick, label }: { value: T; options: [T, string][]; onPick: (v: T) => void; label: string }) {
  return (
    <span className="inline-flex rounded-[9px] bg-lane p-[3px]" role="radiogroup" aria-label={label}>
      {options.map(([v, name]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onPick(v)}
          className={`press h-7 rounded-[7px] px-3 text-[12.5px] ${value === v ? "bg-white font-medium text-ink shadow-[0_1px_2px_rgba(0,0,0,0.08)]" : "text-ink-2 hover:text-ink"}`}>{name}</button>
      ))}
    </span>
  );
}

/**
 * Feedback between classmates on a Page: whether it's required (and to how many), and whether it's guided. Guided, its
 * parts are drawn as the boxes a student gets, and the teacher types their names and hints straight into them; + adds one.
 */
export function PeerFeedback({ m, set }: { m: Module; set: (patch: Partial<Module>) => void }) {
  const n = m.peerReplies ?? 0;
  const parts = peerPartsOf(m);
  return (
    <div className="mt-3 space-y-3 border-t border-line pt-3 text-[13px]">
      <div className="grid items-center gap-x-3 gap-y-1.5 sm:grid-cols-[10rem_1fr]">
        <span className="text-ink-2">Feedback to classmates</span>
        <div className="flex flex-wrap items-center gap-2">
          <Seg label="Feedback to classmates" value={n ? "req" : "opt"} options={[["opt", "Optional"], ["req", "Required"]]} onPick={(v) => set({ peerReplies: v === "req" ? n || 2 : undefined })} />
          {n > 0 && (
            <span className="inline-flex items-center gap-2">
              <span className="inline-flex h-[30px] items-center rounded-full border-[1.5px] border-line-strong bg-white" role="group" aria-label="How many classmates">
                <button type="button" onClick={() => set({ peerReplies: Math.max(1, n - 1) })} disabled={n <= 1} aria-label="One fewer" className="press grid h-[27px] w-7 place-items-center rounded-full text-ink-2 hover:bg-lane disabled:opacity-30"><Icon name="minus" size={13} /></button>
                <span className="min-w-5 text-center font-semibold tabular-nums" aria-live="polite">{n}</span>
                <button type="button" onClick={() => set({ peerReplies: Math.min(20, n + 1) })} disabled={n >= 20} aria-label="One more" className="press grid h-[27px] w-7 place-items-center rounded-full text-ink-2 hover:bg-lane disabled:opacity-30"><Icon name="plus" size={13} /></button>
              </span>
              <span className="text-ink-2">{n === 1 ? "classmate" : "classmates"} each</span>
            </span>
          )}
        </div>
        <span className="text-ink-2">Shape of feedback</span>
        <div><Seg label="Shape of feedback" value={m.peerPrompts ? "guided" : "free"} options={[["free", "Free"], ["guided", "Guided"]]} onPick={(v) => set({ peerPrompts: v === "guided" || undefined })} /></div>
      </div>
      {m.peerPrompts && (
        <div className="grid gap-x-3 gap-y-1.5 sm:grid-cols-[10rem_1fr]">
          <span className="pt-2 text-ink-2">Its parts<span className="block text-[11.5px] text-ink-3">as students see them</span></span>
          <PartsEditor parts={parts} onChange={(next) => set({ peerParts: next })} />
        </div>
      )}
    </div>
  );
}

/** A feedback's parts, drawn as the boxes a student gets: names and hints typed straight into them; + adds one. */
export function PartsEditor({ parts, onChange, label = "Parts of the feedback" }: { parts: PeerPart[]; onChange: (next: PeerPart[]) => void; label?: string }) {
  const put = onChange;
  const edit = (i: number, patch: Partial<PeerPart>) => put(parts.map((p, k) => (k === i ? { ...p, ...patch } : p)));
  return (
    <div className="space-y-[7px] rounded-xl bg-lane p-2.5" role="list" aria-label={label}>
      {parts.map((p, i) => (
        <div key={i} role="listitem" className="group/part rounded-[9px] border border-line bg-white px-2.5 py-2">
          <div className="flex items-center gap-1.5">
            <input value={p.label} onChange={(e) => edit(i, { label: e.target.value })} placeholder="Name of the part" aria-label={`Part ${i + 1}: its name`} maxLength={60}
              className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-ink outline-none placeholder:text-ink-3" />
            {parts.length > 1 && (
              <button type="button" onClick={() => put(parts.filter((_, k) => k !== i))} aria-label={`Remove “${p.label || `part ${i + 1}`}”`} title="Remove"
                className="press grid h-6 w-6 flex-none place-items-center rounded-md text-ink-3 opacity-0 hover:bg-lane hover:text-ink focus-visible:opacity-100 group-hover/part:opacity-100 pointer-coarse:opacity-100"><Icon name="x" size={12} /></button>
            )}
          </div>
          <input value={p.hint ?? ""} onChange={(e) => edit(i, { hint: e.target.value || undefined })} placeholder="What to write here…" aria-label={`Part ${i + 1}: what to write`} maxLength={140}
            className="mt-0.5 w-full bg-transparent text-[12px] text-ink-3 outline-none placeholder:text-[#b3b2ab]" />
        </div>
      ))}
      {parts.length < 8 && (
        <button type="button" onClick={() => put([...parts, { label: "" }])}
          className="press flex h-10 w-full items-center justify-center gap-1.5 rounded-[9px] border-[1.5px] border-dashed border-line-strong bg-white/60 text-[12.5px] text-ink-2 hover:border-ink-3 hover:text-ink"><Icon name="plus" size={12} /> Add a part</button>
      )}
    </div>
  );
}
