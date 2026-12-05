"use client";
// zoom-safe: drawn into <body> (not zoomed), placed from screen rects. (See lib/zoom.ts.)

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { TemplatePreview } from "@/components/TemplatePreview";
import { createTemplateBox } from "@/lib/templatebox";
import { useFocusTrap } from "@/lib/a11y";
import { toast } from "@/lib/toast";
import type { TemplateInfo } from "@/lib/mytemplates";
import "@/components/templatebox.css";

type Waiting = { letter: string; from: string; text: string; at: number; template: TemplateInfo };
type Box = ReturnType<typeof createTemplateBox>;
const post = (body: object) => fetch("/api/inbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));
const photo = () => document.querySelector<HTMLElement>('[aria-label^="Account:"]')?.getBoundingClientRect() ?? null;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The new template's tile in the Library's list, once the list has it (the Library reloads when told). */
async function tileOf(id: string): Promise<HTMLElement | null> {
  if (location.pathname !== "/library") return null;
  for (let i = 0; i < 30; i++) {
    const e = [...document.querySelectorAll<HTMLElement>(`li [data-template-preview="${CSS.escape(id)}"]`)].find((x) => !x.closest(".tb-stage"));
    if (e) return e;
    await wait(60);
  }
  return null;
}

/**
 * Templates sent to this account arrive over the page in their box, one at a time. It sets down; open it and the
 * drawer slides out, the cards go back to their places on the course week by week, the drawer is pushed shut and the
 * box goes in a puff of smoke. The course flies on to its tile in the Library (or into your photo, elsewhere), and it's
 * in your templates. Later puts it off until the next visit; it also waits in the Inbox.
 */
export function BoxArrivals() {
  const [list, setList] = useState<Waiting[]>([]);
  useEffect(() => {
    if (sessionStorage.getItem("boxes-later")) return;
    fetch("/api/inbox?boxes=1").then((r) => (r.ok ? r.json() : null)).then((j) => j?.boxes?.length && setList(j.boxes)).catch(() => {});
  }, []);
  const b = list[0];
  if (!b) return null;
  return <OpenBox key={b.letter} b={b} onDone={() => setList((l) => l.slice(1))} onLater={() => { sessionStorage.setItem("boxes-later", "1"); setList([]); }} />;
}

function OpenBox({ b, onDone, onLater }: { b: Waiting; onDone: () => void; onLater: () => void }) {
  const [phase, setPhase] = useState<"coming" | "ready" | "opening" | "landing">("coming");
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const box = useRef<Box | null>(null);
  const added = useRef<Promise<{ ok: boolean; template?: string; error?: string }> | null>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; }, [onDone]);
  const nav = useRouter(), router = useRef(nav);
  useEffect(() => { router.current = nav; }, [nav]);
  useFocusTrap(stage, true);
  const fin = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    if (!stage.current) return;
    const x = createTemplateBox({
      stage: stage.current, mode: "receive", name: b.template.name, cards: b.template.outline.cards, from: b.from, reduce: document.documentElement.dataset.motion === "reduce",
      on: (e) => {
        if (e === "ready") setPhase((p) => (p === "coming" ? "ready" : p));
        // Opened: it's theirs. Added now, so leaving the page doesn't lose it (if it can't be, it stays in the Inbox).
        if (e === "opening") { setPhase("opening"); added.current = post({ action: "addTemplate", letter: b.letter }); }
        if (e === "gone") fin.current();
      },
    });
    box.current = x;
    setSlot(x.slot);
    const r = requestAnimationFrame(() => setShown(true));
    stage.current.focus();
    return () => { cancelAnimationFrame(r); x.stop(); box.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one box per arrival
  }, [b.letter]);
  useEffect(() => { if (slot) box.current?.start(); }, [slot]);

  async function finish() {
    const r = await (added.current ?? Promise.resolve({ ok: false, error: "Couldn’t add it" }));
    setPhase("landing");
    if (!r.ok || !r.template) {
      toast(r.error ?? "Couldn’t add it to your templates", { icon: "x", tone: "bad" });
      done.current();
      return;
    }
    window.dispatchEvent(new Event("library-changed"));
    const tile = await tileOf(r.template);
    if (tile) {
      tile.scrollIntoView({ block: "nearest" });
      tile.style.visibility = "hidden";
      await box.current?.land(tile.getBoundingClientRect(), null, tile);
      tile.style.visibility = "";
      toast(`“${b.template.name}” is in your templates`, { icon: "check" });
    } else {
      await box.current?.land(null, photo());
      toast(`“${b.template.name}” is in your templates`, { icon: "check", action: { label: "Open Library", run: () => router.current.push("/library") } });
    }
    done.current();
  }

  useEffect(() => { fin.current = () => void finish(); });

  const open = () => { if (phase === "ready" || phase === "coming") box.current?.open(); };
  return createPortal(
    <div ref={stage} tabIndex={-1} role="dialog" aria-modal="true" aria-label={`${b.from} sent you a template`} className="tb-stage outline-none"
      style={{ background: `color-mix(in srgb, var(--color-canvas) ${shown && phase !== "landing" ? 92 : 0}%, transparent)`, transition: "background .5s" }}
      onClick={(e) => { if ((e.target as HTMLElement).closest("button")) return; open(); }}
      onKeyDown={(e) => { if (e.key === "Escape" && phase !== "opening" && phase !== "landing") onLater(); if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); open(); } }}>
      {slot && createPortal(<TemplatePreview t={b.template} rows={8} compact />, slot)}
      <div className="pointer-events-none absolute inset-x-0 top-6 z-[4] flex flex-col items-center gap-1 text-center transition-opacity duration-300" style={{ opacity: phase === "landing" ? 0 : 1 }}>
        <div className="text-[15px] font-medium">{b.from} sent you a template</div>
        {b.text && <div className="max-w-[460px] px-4 text-[13.5px] text-ink-2">“{b.text}”</div>}
      </div>
      <div className="absolute inset-x-0 bottom-8 z-[4] flex justify-center transition-opacity duration-300" style={{ opacity: phase === "ready" ? 1 : 0, pointerEvents: phase === "ready" ? undefined : "none" }}>
        <button onClick={open} className="btn btn-dark press h-9 px-4 text-[13px]">Open the box</button>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-9 z-[4] text-center text-[13px] text-ink-2 transition-opacity duration-300" style={{ opacity: phase === "opening" ? 1 : 0 }}>Week by week, each card goes back to its place</div>
      {(phase === "coming" || phase === "ready") && <button onClick={onLater} className="btn btn-quiet press absolute right-5 top-5 z-[4] h-8 px-3 text-[12.5px]">Later</button>}
    </div>,
    document.body,
  );
}
