"use client";
// Olive v0.1 (V1): a round of Olive's changes, to see and answer. Under her answer in the Inbox, as a list of what
// changed, card by card and field by field, with words taken out struck through and words put in marked (her "review
// tray"). When the round changed only the card that's open, it also shows on the card's window itself ("ink on the
// card"), to accept or undo right there. Accept deals what waits on Hold; Undo takes the round (or one card) back.
import { useCallback, useEffect, useRef, useState } from "react";
import { dealFromHand } from "./dealFromHand";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";
import { toast } from "@/lib/toast";

type Mark = { t: string; k: "same" | "add" | "del" };
type Field = { name: string; before: string; after: string; marks: Mark[] | null };
type Card = { id: string; lesson: string; title: string; kind: "new" | "changed" | "removed" | "moved"; fields: Field[]; held: boolean };
type Round = { id: string; at: number; by: string; asked: string; state: "open" | "accepted" | "undone" | "partly"; declined: string[]; waits: boolean; cards: Card[]; other: { name: string; before: string; after: string }[] };

function Marks({ f }: { f: Field }) {
  // (Long stretches nothing changed in are cut to their ends, so the change is what's read.)
  const cut = (t: string, i: number, n: number) => t.length <= 140 ? t : i === 0 ? `… ${t.slice(-60)}` : i === n - 1 ? `${t.slice(0, 60)} …` : `${t.slice(0, 50)} … ${t.slice(-50)}`;
  if (f.marks) return <span className="whitespace-pre-wrap">{f.marks.map((m, i) => m.k === "same" ? <span key={i} className="text-ink-2">{cut(m.t, i, f.marks!.length)}</span> : m.k === "add" ? <ins key={i} className="rounded-[3px] bg-[#e6f4ea] px-[1px] text-[#1d6b3a] no-underline">{m.t}</ins> : <del key={i} className="rounded-[3px] bg-[#fbe9e7] px-[1px] text-[#a3342f] decoration-[#a3342f]/50">{m.t}</del>)}</span>;
  return <span className="whitespace-pre-wrap">{f.before && <del className="rounded-[3px] bg-[#fbe9e7] px-[1px] text-[#a3342f]">{f.before}</del>}{f.before && f.after ? " " : ""}{f.after && <ins className="rounded-[3px] bg-[#e6f4ea] px-[1px] text-[#1d6b3a] no-underline">{f.after}</ins>}</span>;
}

const KIND: Record<Card["kind"], string> = { new: "New", changed: "Changed", removed: "Taken out", moved: "Moved" };

export function ChangeReview({ course, round, mode, name }: { course: string; round: string; mode: "card" | "tray"; name: string }) {
  const [r, setR] = useState<Round | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // (It comes into view with the conversation: the chat keeps to its newest line as things load.)
  const load = useCallback(() => { fetch(`/api/course/${encodeURIComponent(course)}/changes?round=${encodeURIComponent(round)}`).then((x) => (x.ok ? x.json() : null)).then((j) => setR(j?.rounds?.[0] ?? null)).catch(() => {}); }, [course, round]);
  useEffect(() => { load(); }, [load]);
  const act = async (op: "accept" | "undo" | "undoCard", card?: string) => {
    setBusy(op + (card ?? ""));
    const j = await fetch(`/api/course/${encodeURIComponent(course)}/changes`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op, round, card }) }).then((x) => x.json()).catch(() => null);
    setBusy(null);
    if (!j?.ok) { toast(j?.error ?? "Couldn’t do that just now", { icon: "x", tone: "bad" }); return; }
    setR(j.round);
    // (V3, option 4) What was accepted is dealt from her hand onto the map.
    if (op === "accept" && r) void dealFromHand(box.current, r.cards.filter((c) => c.kind === "new" && !r.declined.includes(c.id)).map((c) => ({ id: c.id, title: c.title })));
    toast(op === "accept" ? (r?.waits ? "Accepted: students have it now" : "Kept") : op === "undo" ? (j.kept?.length ? `Taken back, except what was changed since: ${j.kept.join(", ")}` : "Taken back") : "That card is back as it was");
  };
  if (!r || (!r.cards.length && !r.other.length)) return null;
  const done = r.state === "accepted" || r.state === "undone";
  const cards = r.cards.filter((c) => !r.declined.includes(c.id));
  const n = cards.length + r.other.length;
  // (A big round, a whole week: one line a card, the first few, and the rest a press away.)
  const many = cards.length > 4;
  const shown = many && !all ? cards.slice(0, 5) : cards;
  const buttons = !done && (
    <div className="flex items-center gap-2">
      <button type="button" disabled={!!busy} onClick={() => void act("accept")} className="btn btn-dark press h-8 px-3.5 text-[12.5px]">{busy === "accept" ? "…" : r.waits ? "Accept" : "Keep"}</button>
      <button type="button" disabled={!!busy} onClick={() => void act("undo")} className="btn btn-ghost press h-8 px-3 text-[12.5px]">{busy === "undo" ? "…" : "Undo all"}</button>
      {r.waits && <span className="text-[11.5px] text-ink-3">Students get it when you accept</span>}
    </div>
  );
  const tray = (
    <div ref={box} data-change-review={r.id} className="mt-2 w-full max-w-[92%] overflow-hidden rounded-[14px] border border-line bg-white text-[12.5px]">
      <div className="flex items-center gap-2 border-b border-line bg-[#fafaf9] px-3 py-2">
        <Icon name="pencil" size={12} className="text-[#4b56a8]" />
        <span className="font-medium text-ink">{n === 1 ? "1 change" : `${n} changes`}</span>
        <span className="text-ink-3">· {r.state === "accepted" ? "accepted" : r.state === "undone" ? "taken back" : r.waits ? "waits for you" : "live (demo students only)"}</span>
      </div>
      <ul className="divide-y divide-line">
        {shown.map((c) => (
          <li key={c.id} className={many ? "px-3 py-1.5" : "px-3 py-2"}>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-lane px-1.5 py-[1px] text-[10.5px] font-semibold uppercase tracking-[0.04em] text-ink-2">{KIND[c.kind]}</span>
              <span className="min-w-0 flex-1 truncate font-medium text-ink">“{c.title}”</span>
              {!done && <button type="button" disabled={!!busy} onClick={() => void act("undoCard", c.id)} className="press rounded-md px-1.5 py-0.5 text-[11.5px] text-ink-3 hover:bg-lane hover:text-ink">{busy === "undoCard" + c.id ? "…" : "Undo"}</button>}
            </div>
            {c.fields.filter((f) => c.kind !== "new" || (!many && f.name !== "Text")).slice(0, 6).map((f) => (
              <div key={f.name} className="mt-1 grid grid-cols-[5.5rem_1fr] gap-2 leading-relaxed"><span className="text-[11.5px] text-ink-3">{f.name}</span><Marks f={f} /></div>
            ))}
          </li>
        ))}
        {shown.length < cards.length && (
          <li><button type="button" onClick={() => setAll(true)} className="press w-full px-3 py-1.5 text-left text-[12px] text-[#4b56a8] hover:bg-lane">Show all {cards.length} cards</button></li>
        )}
        {r.other.map((o, i) => (
          <li key={`o${i}`} className="grid grid-cols-[5.5rem_1fr] gap-2 px-3 py-2 leading-relaxed"><span className="text-[11.5px] text-ink-3">{o.name}</span><Marks f={{ name: o.name, before: o.before, after: o.after, marks: null }} /></li>
        ))}
      </ul>
      {buttons && <div className="border-t border-line px-3 py-2">{buttons}</div>}
    </div>
  );
  // On the card itself: the open card's window, when this round changed only that card.
  const one = mode === "card" && cards.length === 1 ? cards[0] : null;
  const win = typeof document !== "undefined" && one ? document.querySelector<HTMLElement>("[data-editor-window]") : null;
  return (
    <>
      {tray}
      {win && one && !done && createPortal(
        <div data-change-ink className="pointer-events-auto absolute inset-x-3 top-14 z-30 max-h-[45%] overflow-y-auto rounded-[14px] border border-[#c9cdee] bg-white/95 p-3 text-[12.5px] shadow-[0_18px_40px_-20px_rgba(40,48,120,0.45)] backdrop-blur" style={{ animation: "panel-in 0.3s var(--ease-out) both" }}>
          <div className="mb-1.5 flex items-center gap-2 text-[12px] font-medium text-[#4b56a8]"><Icon name="pencil" size={12} /> {name} changed this card</div>
          {one.fields.slice(0, 6).map((f) => <div key={f.name} className="mt-1 grid grid-cols-[5rem_1fr] gap-2 leading-relaxed"><span className="text-[11.5px] text-ink-3">{f.name}</span><Marks f={f} /></div>)}
          <div className="mt-2.5">{buttons}</div>
        </div>, win)}
    </>
  );
}
