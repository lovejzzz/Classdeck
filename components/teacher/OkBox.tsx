"use client";
// zoom-safe: draws in a portal on document.body (outside the zoomed .qh-page) at the card's screen rect, so screen
// numbers are used as they are. (See lib/zoom.ts.)
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Assistant, Proposal } from "@/lib/assistants";
import { post, publish, assistantsNow, useAssistants } from "./AiAssistant";
import { toast } from "@/lib/toast";

/**
 * On a call with the Inbox closed, what Olive asks to do waits on the thing itself: a ring round the card (red and
 * struck through for a delete), and a bar on it with Do it and Keep. A spoken yes or no does it too; the box answers
 * the same either way. It settles in (the ring and strike draw, the card greys, the bar springs up); done, the card
 * sinks away; kept, it all draws back. (Motion A of the Do it box.)
 */
type Item = { aid: string; pr: Proposal; card: string; phase: "in" | "ask" | "done" | "kept" };

/** The card a proposal is about, if it's one on this page. */
export function cardOf(pr: Proposal): string | undefined {
  const a = pr.args ?? {};
  const id = typeof a.card_id === "string" ? a.card_id : Array.isArray(a.card_ids) && typeof a.card_ids[0] === "string" ? a.card_ids[0] : undefined;
  return id && /^[\w-]{1,80}$/.test(id) ? id : undefined;
}
const spotOf = (card: string): HTMLElement | null => {
  const ed = document.querySelector<HTMLElement>("[data-editor-window]");
  if (ed && new URLSearchParams(location.search).get("card") === card) return ed;
  const n = document.querySelector<HTMLElement>(`[data-node="${CSS.escape(card)}"]`);
  if (!n) return null;
  const r = n.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth ? n : null;
};
const isDelete = (pr: Proposal) => /delete|remove|discard|trash/i.test(pr.name) || pr.args?.remove === true || /^delete\b/i.test(pr.title);

/** Show these of hers on their cards, if they're on screen and the Inbox is closed: true if every one found its card. */
export function okOnCards(aid: string, ids: string[]): boolean {
  if (document.querySelector("[role=dialog][aria-label=Inbox]")) return false;
  const prs = (assistantsNow()?.find((x) => x.id === aid)?.pending ?? []).filter((p) => ids.includes(p.id) && p.state === "waiting");
  if (!prs.length || prs.some((p) => !cardOf(p) || !spotOf(cardOf(p)!))) return false;
  window.dispatchEvent(new CustomEvent("questhand:okbox", { detail: { aid, prs } }));
  return true;
}

export function OkBoxes() {
  const [items, setItems] = useState<Item[]>([]);
  const list = useAssistants(items.length > 0);
  useEffect(() => {
    const go = (e: Event) => {
      const { aid, prs } = (e as CustomEvent<{ aid: string; prs: Proposal[] }>).detail;
      setItems((now) => [...now.filter((x) => !prs.some((p) => p.id === x.pr.id)), ...prs.map((pr) => ({ aid, pr, card: cardOf(pr)!, phase: "in" as const }))]);
      requestAnimationFrame(() => requestAnimationFrame(() => setItems((now) => now.map((x) => (x.phase === "in" ? { ...x, phase: "ask" } : x)))));
    };
    window.addEventListener("questhand:okbox", go);
    return () => window.removeEventListener("questhand:okbox", go);
  }, []);
  // Answered elsewhere (a spoken yes or no, or in the Inbox): the box answers the same.
  const shown = items.map((x) => {
    if (x.phase !== "ask") return x;
    const st = list?.find((a) => a.id === x.aid)?.pending?.find((p) => p.id === x.pr.id)?.state;
    return st === "done" ? { ...x, phase: "done" as const } : st === "declined" ? { ...x, phase: "kept" as const } : x;
  });
  const settled = shown.filter((x) => x.phase === "done" || x.phase === "kept").map((x) => x.pr.id).join();
  // Gone a moment after they're answered (the motion plays out first).
  useEffect(() => {
    if (!settled) return;
    const ids = settled.split(",");
    const t = setTimeout(() => setItems((now) => now.filter((x) => !ids.includes(x.pr.id))), 650);
    return () => clearTimeout(t);
  }, [settled]);
  if (!items.length || typeof document === "undefined") return null;
  return createPortal(<>{shown.map((x) => <OkBox key={x.pr.id} item={x} onAnswer={(yes) => {
    setItems((now) => now.map((y) => (y.pr.id === x.pr.id ? { ...y, phase: yes ? "done" : "kept" } : y)));
    void post({ op: "answer", id: x.aid, proposal: x.pr.id, yes }).then((r: { ok?: boolean; error?: string; assistant?: Assistant }) => {
      if (r.ok && r.assistant) publish((assistantsNow() ?? []).map((a) => (a.id === x.aid ? r.assistant! : a)));
      else if (!r.ok) toast(r.error ?? "Couldn’t do that", { icon: "x", tone: "bad" });
    });
  }} />)}</>, document.body);
}

function OkBox({ item, onAnswer }: { item: Item; onAnswer: (yes: boolean) => void }) {
  const [box, setBox] = useState<{ r: DOMRect; ed: boolean } | null>(null);
  const el = useRef<HTMLElement | null>(null);
  const del = isDelete(item.pr);
  // Follow the card as the map moves; grey it while it waits, and let it sink once done.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const s = spotOf(item.card) ?? el.current;
      if (s !== el.current) { el.current?.classList.remove("ok-asking", "ok-gone"); el.current = s; }
      if (s?.isConnected) { const r = s.getBoundingClientRect(), ed = s.hasAttribute("data-editor-window"); setBox((b) => (b && b.ed === ed && b.r.x === r.x && b.r.y === r.y && b.r.width === r.width && b.r.height === r.height ? b : { r, ed })); }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => { cancelAnimationFrame(raf); el.current?.classList.remove("ok-asking", "ok-gone"); };
  }, [item.card]);
  useEffect(() => {
    const s = el.current;
    if (!s || s.hasAttribute("data-editor-window")) return;
    s.classList.toggle("ok-asking", item.phase === "ask");
    s.classList.toggle("ok-gone", item.phase === "done" && del);
  }, [item.phase, del, box]);
  if (!box) return null;
  const { r, ed } = box;
  return (
    <div className={`ok-box ${item.phase} ${del ? "ok-del" : ""} ${ed ? "ok-ed" : ""}`} style={{ position: "fixed", left: r.left, top: r.top, width: r.width, height: r.height, zIndex: 80, pointerEvents: "none" }}>
      <span className="ok-ring" />
      {del && !ed && <span className="ok-strike" />}
      <div role="group" aria-label={`Olive asks: ${item.pr.title}`} className="ok-bar" style={{ pointerEvents: item.phase === "ask" ? "auto" : "none" }}>
        <p className="mb-1.5 line-clamp-2 text-[12.5px] font-semibold leading-snug text-ink">{item.pr.title}</p>
        <div className="flex gap-1.5">
          <button type="button" data-ok-do onClick={() => onAnswer(true)} className={`press h-8 flex-1 rounded-lg text-[12.5px] font-semibold text-white ${del ? "bg-[#bf3e39] hover:bg-[#a73530]" : "bg-ink hover:bg-ink/85"}`}>Do it</button>
          <button type="button" data-ok-keep onClick={() => onAnswer(false)} className="press h-8 flex-1 rounded-lg border border-line bg-white text-[12.5px] hover:border-line-strong">{del ? "Keep" : "Not now"}</button>
        </div>
        <p className="mt-1.5 text-[11px] text-ink-3">or say “yes” or “no”</p>
      </div>
    </div>
  );
}
