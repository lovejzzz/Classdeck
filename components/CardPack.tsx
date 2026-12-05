"use client";
// zoom-safe: drawn into <body> (not zoomed), sized from the window and placed from screen rects. (See lib/zoom.ts.)

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CardFace } from "@/components/cards/CardFace";
import { Icon } from "@/components/Icon";
import { PeoplePicker, type Contact } from "@/components/MessageThread";
import { createCardPack, PACK_CARD } from "@/lib/cardpack";
import { toast } from "@/lib/toast";
import type { Module } from "@/lib/types";

// A saved card sent to someone sealed in a foil pack, and opened by them: torn along the top, the card pulled out,
// kept with a click. The paper itself is lib/cardpack (springs, drawn on two canvases); the card is the real card face.

type Pack = ReturnType<typeof createCardPack>;
const post = (body: object) => fetch("/api/inbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));
const avatar = () => document.querySelector<HTMLElement>('[aria-label^="Account:"]')?.getBoundingClientRect() ?? null;

/** The card's own face, at the size the pack holds, moved by the paper model (it never takes the pointer). */
function PackCard({ m, el }: { m: Module; el: React.RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={el} className="pointer-events-none absolute left-0 top-0 origin-center rounded-[14px] will-change-transform" style={{ width: PACK_CARD.w, height: PACK_CARD.h, visibility: "hidden" }}>
      <CardFace m={m} />
    </div>
  );
}

/** The stage: a canvas under the card (shadows) and one over it (the foil). */
/** Who's signed in (their name, for the pack's "from"): known from the page's photo, so Share opens at once. */
let myName: string | null = null;
export const rememberName = (name?: string) => { if (name) myName = name; };
export const knownName = () => myName;

function Stage({ children, root, back, front, onKey, dim }: { children: React.ReactNode; root: React.RefObject<HTMLDivElement | null>; back: React.RefObject<HTMLCanvasElement | null>; front: React.RefObject<HTMLCanvasElement | null>; onKey?: (e: React.KeyboardEvent) => void; dim: number }) {
  // The page under it fades back rather than going white in one frame.
  const [shown, setShown] = useState(false);
  useEffect(() => { const r = requestAnimationFrame(() => setShown(true)); return () => cancelAnimationFrame(r); }, []);
  return createPortal(
    <div ref={root} tabIndex={-1} onKeyDown={onKey} className="fixed inset-0 z-[60] touch-none select-none outline-none" style={{ background: `color-mix(in srgb, var(--color-canvas) ${(shown ? dim : 0) * 100}%, transparent)`, transition: "background .35s" }}>
      <canvas ref={back} className="pointer-events-none absolute left-0 top-0" style={{ zIndex: 0 }} />
      <canvas ref={front} className="pointer-events-none absolute left-0 top-0" style={{ zIndex: 2 }} />
      {children}
    </div>,
    document.body,
  );
}

/**
 * Share a saved card: the card waits over a box to write in (who it's for, a note). Send: it is let go into an open
 * pack, which is pinched shut and tossed away to them. It arrives in their Inbox, and opens over their page.
 */
export function SendPack({ card, onClose }: { card: { id: string; name: string; module: Module; count: number }; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null), back = useRef<HTMLCanvasElement>(null), front = useRef<HTMLCanvasElement>(null), el = useRef<HTMLDivElement>(null);
  const pack = useRef<Pack | null>(null);
  const [at, setAt] = useState<{ x: number; y: number; h: number } | null>(null);
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [picked, setPicked] = useState<Contact[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [going, setGoing] = useState(false);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  const sentTo = useRef("");
  // The pack says who it's from (you), so the paper is made once your name is known.
  const [me, setMe] = useState<string | null>(myName);
  useEffect(() => { if (myName === null) fetch("/api/auth").then((r) => r.json()).then((j) => { rememberName(j.name); setMe(j.name ?? ""); }).catch(() => setMe("")); }, []);
  useEffect(() => { fetch("/api/inbox").then((r) => r.json()).then((j) => setContacts((j.contacts ?? []).filter((c: Contact) => c.person))).catch(() => setContacts([])); }, []);
  useEffect(() => {
    if (me === null || !root.current || !back.current || !front.current || !el.current) return;
    const p = createCardPack({
      root: root.current, back: back.current, front: front.current, card: el.current, mode: "send", from: me, count: card.count,
      on: (e: string) => {
        if (e === "sent") toast(`Sent to ${sentTo.current}`, { icon: "share" });
        if (e === "done") close.current();
      },
    });
    pack.current = p;
    const l = p.layout(); setAt({ x: l.x, y: l.y, h: l.h });
    const re = () => { const k = p.layout(); setAt({ x: k.x, y: k.y, h: k.h }); };
    window.addEventListener("resize", re);
    return () => { window.removeEventListener("resize", re); p.stop(); };
  }, [card.count, me]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !going) { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose, going]);
  const toggle = (c: Contact) => { if (!c.person) return; setPicked((p) => (p.some((x) => x.key === c.key) ? p.filter((x) => x.key !== c.key) : [...p, c])); };
  async function send() {
    if (!picked.length || busy) return;
    setBusy(true);
    const results = await Promise.all(picked.map((c) => post({ action: "pack", person: c.person, card: card.id, text: note.trim() })));
    setBusy(false);
    const ok = picked.filter((_, i) => results[i].ok), failed = results.find((r) => !r.ok);
    if (failed) toast(failed.error ?? "Some couldn’t be sent", { icon: "x", tone: "bad" });
    if (!ok.length) return;
    sentTo.current = ok.length === 1 ? ok[0].name : `${ok.length} people`;
    setGoing(true);
    pack.current?.send();
  }
  return (
    <Stage root={root} back={back} front={front} dim={going ? 0.55 : 0.92}>
      <PackCard m={card.module} el={el} />
      {at && (
        <div role="dialog" aria-modal="true" aria-label={`Share “${card.name}”`} onMouseDown={(e) => e.stopPropagation()}
          className="absolute z-[4] flex w-[380px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_-22px_rgba(20,20,18,0.45)] transition-[opacity,transform] duration-200"
          style={{ left: at.x, top: at.y + at.h / 2 + 16, maxHeight: `calc(100vh - ${at.y + at.h / 2 + 28}px)`, opacity: going ? 0 : 1, transform: `translate(-50%, ${going ? 14 : 0}px)`, pointerEvents: going ? "none" : undefined }}>
          <div className="flex flex-wrap items-center gap-1.5 px-4 pt-3.5">
            <span className="text-[13px] text-ink-3">To</span>
            {picked.map((c) => (
              <span key={c.key} className="chip h-7 gap-1 bg-lane pl-2.5 pr-1 text-[12.5px]" title={c.email}>
                {c.name}
                <button onClick={() => toggle(c)} aria-label={`Remove ${c.name}`} className="rounded-full p-0.5 text-ink-3 hover:text-ink"><Icon name="x" size={11} /></button>
              </span>
            ))}
          </div>
          <div className="flex max-h-[210px] min-h-[7rem] flex-col">
            {contacts === null ? <div className="skeleton m-4 h-16 rounded-xl" /> : <PeoplePicker contacts={contacts} onPick={toggle} picked={new Set(picked.map((c) => c.key))} />}
          </div>
          <div className="border-t border-line px-4 py-3">
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Add a note (optional)" aria-label="Note" className="field h-9 w-full text-[13.5px]" />
            <div className="mt-2.5 flex items-center gap-2">
              <span className="flex-1 text-[11.5px] text-ink-3">It arrives sealed in a card pack.</span>
              <button onClick={onClose} className="btn btn-quiet press h-8 px-3 text-[12.5px]">Cancel</button>
              <button onClick={() => void send()} disabled={!picked.length || busy} className="btn btn-dark press h-8 px-3 text-[12.5px]"><Icon name="share" size={12} /> {busy ? "Sending…" : "Send"}</button>
            </div>
          </div>
        </div>
      )}
    </Stage>
  );
}

type Waiting = { letter: string; from: string; text: string; at: number; card: { name: string; module: Module; count: number } };

/**
 * Packs sent to this account arrive over the page when it opens, one at a time: in from the top right, onto the
 * page. Tear the top off, pull the card out (or click it), click it to keep: it flies into your photo and is in your
 * Saved cards. Later puts it off until the next visit.
 */
export function PackArrivals() {
  const [list, setList] = useState<Waiting[]>([]);
  useEffect(() => {
    if (sessionStorage.getItem("packs-later")) return;
    fetch("/api/inbox?packs=1").then((r) => (r.ok ? r.json() : null)).then((j) => j?.packs?.length && setList(j.packs)).catch(() => {});
  }, []);
  const p = list[0];
  if (!p) return null;
  return <OpenPack key={p.letter} p={p} onDone={() => setList((l) => l.slice(1))} onLater={() => { sessionStorage.setItem("packs-later", "1"); setList([]); }} />;
}

function OpenPack({ p, onDone, onLater }: { p: Waiting; onDone: () => void; onLater: () => void }) {
  const root = useRef<HTMLDivElement>(null), back = useRef<HTMLCanvasElement>(null), front = useRef<HTMLCanvasElement>(null), el = useRef<HTMLDivElement>(null);
  const [cap, setCap] = useState("");
  const [phase, setPhase] = useState<"closed" | "out" | "kept">("closed");
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  const kept = useRef<Promise<{ ok: boolean; error?: string }> | null>(null);
  const nav = useRouter(), router = useRef(nav);
  useEffect(() => { router.current = nav; }, [nav]);
  useEffect(() => {
    if (!root.current || !back.current || !front.current || !el.current) return;
    root.current.focus();
    const pk = createCardPack({
      root: root.current, back: back.current, front: front.current, card: el.current, mode: "receive", from: p.from, count: p.card.count, avatar,
      on: (e: string) => {
        if (e.startsWith("caption:")) setCap(e.slice(8));
        // Out of the pack, it's theirs: saved now, so leaving the page doesn't lose it.
        // (If it can't be kept, say so now, while the card is still in front of them; the pack comes back next visit.)
        if (e === "out") {
          setPhase("out");
          kept.current = post({ action: "keepPack", letter: p.letter });
          void kept.current.then((r) => { if (!r.ok) toast(r.error ?? "Couldn’t keep it", { icon: "x", tone: "bad" }); });
        }
        if (e === "kept") {
          setPhase("kept");
          void kept.current?.then((r) => { if (r.ok) toast(`“${p.card.name}” is in your Saved cards`, { icon: "star", action: location.pathname === "/library" ? undefined : { label: "Open Library", run: () => router.current.push("/library") } }); });
          window.dispatchEvent(new Event("library-changed"));
        }
        if (e === "done") done.current();
      },
    });
    return () => pk.stop();
  }, [p]);
  return (
    <Stage root={root} back={back} front={front} dim={phase === "kept" ? 0 : 0.9} onKey={(e) => { if (e.key === "Escape" && phase === "closed") onLater(); }}>
      <PackCard m={p.card.module} el={el} />
      <div className="pointer-events-none absolute inset-x-0 top-6 z-[4] flex flex-col items-center gap-1 text-center transition-opacity duration-300" style={{ opacity: phase === "kept" ? 0 : 1 }}>
        <div className="text-[15px] font-medium">{p.from} sent you a card</div>
        {p.text && <div className="max-w-[420px] px-4 text-[13.5px] text-ink-2">“{p.text}”</div>}
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-8 z-[4] text-center text-[13px] text-ink-2 transition-opacity duration-300" style={{ opacity: cap ? 1 : 0 }}>{cap}</div>
      {phase === "closed" && <button onClick={onLater} className="btn btn-quiet press absolute right-5 top-5 z-[4] h-8 px-3 text-[12.5px]">Later</button>}
    </Stage>
  );
}
