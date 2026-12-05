"use client";
// zoom-safe: its stage is drawn into <body> (not zoomed), placed from screen rects. (See lib/zoom.ts.)

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";
import { toast } from "@/lib/toast";
import type { TemplateInfo } from "@/lib/mytemplates";
import { PeoplePicker, type Contact } from "@/components/MessageThread";
import { TemplatePreview } from "@/components/TemplatePreview";
import { knownName } from "@/components/CardPack";
import { createTemplateBox } from "@/lib/templatebox";
import { useFocusTrap } from "@/lib/a11y";
import "@/components/templatebox.css";

type Box = ReturnType<typeof createTemplateBox>;
const still = () => document.documentElement.dataset.motion === "reduce";
/** The course as it shows on the page now (the Library's panel, the larger of the two), to fly in from. */
const shownOnPage = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-template-preview="${CSS.escape(id)}"]`)].filter((e) => !e.closest(".tb-stage")).sort((a, b) => b.offsetHeight - a.offsetHeight)[0] ?? null;

/**
 * Send a template to one or more people. Its box comes over the page and its drawer slides out; the course's cards
 * rise off it and drop in, each behind its week's tab, while you pick who it's for. Send: the drawer is pushed shut
 * and the box goes. It arrives over their page (BoxArrivals), and in their inbox. They get a copy of it as it is now.
 * People in your courses by name (their email under it); anyone else by their whole email.
 */
export function ShareTemplate({ t, onClose }: { t: TemplateInfo; onClose: () => void }) {
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [picked, setPicked] = useState<Contact[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [going, setGoing] = useState(false);
  const [ready, setReady] = useState(false);
  const [shown, setShown] = useState(false);
  const [top, setTop] = useState(0);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const box = useRef<Box | null>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useFocusTrap(stage, true);
  useEffect(() => { fetch("/api/inbox").then((r) => r.json()).then((j) => setContacts((j.contacts ?? []).filter((c: Contact) => c.person))).catch(() => setContacts([])); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape" && !going) { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [onClose, going]);

  // The box, made once; the course is drawn into it, then it begins.
  useLayoutEffect(() => {
    if (!stage.current) return;
    const b = createTemplateBox({
      stage: stage.current, mode: "send", name: t.name, cards: t.outline.cards, from: knownName() ?? "", reduce: still(),
      on: (e) => { if (e === "ready") setReady(true); if (e === "done") close.current(); },
    });
    box.current = b;
    setSlot(b.slot);
    const r = requestAnimationFrame(() => setShown(true));
    return () => { cancelAnimationFrame(r); b.stop(); box.current = null; };
  }, [t.id, t.name, t.outline.cards]);
  useEffect(() => {
    const b = box.current;
    if (!slot || !b) return;
    b.start(shownOnPage(t.id));
    setTop(b.below());
    const re = () => setTop(b.below());
    window.addEventListener("resize", re);
    return () => window.removeEventListener("resize", re);
  }, [slot, t.id]);

  // People on Questhand (by account), or an address with no account yet (key "e:<email>": invited by email).
  const toggle = (c: Contact) => { if (!c.person && !c.key.startsWith("e:")) return; setPicked((p) => (p.some((x) => x.key === c.key) ? p.filter((x) => x.key !== c.key) : [...p, c])); };
  async function send() {
    if (!picked.length || busy) return;
    setBusy(true);
    const post = (url: string, body: object) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Can’t reach the server" }));
    const sh = await post("/api/templates", { action: "share", id: t.id });
    if (!sh.ok) { setBusy(false); return toast(sh.error ?? "Couldn’t share it", { icon: "x", tone: "bad" }); }
    const results = await Promise.all(picked.map((c) => (c.person
      ? post("/api/inbox", { action: "send", person: c.person, text: note.trim(), share: sh.share })
      : post("/api/inbox", { action: "invite", email: c.email, text: note.trim(), share: sh.share }))));
    setBusy(false);
    const sent = results.filter((r) => r.ok).length, failed = results.find((r) => !r.ok);
    if (sent) toast(`Sent “${t.name}” to ${sent === 1 ? picked[results.findIndex((r) => r.ok)].name : `${sent} people`}`, { icon: "send" });
    const waitingIdx = picked.map((c, i) => (!c.person && results[i].ok && results[i].waiting ? i : -1)).filter((i) => i >= 0);
    const invited = waitingIdx.length, emailed = waitingIdx.every((i) => results[i].emailed);
    if (invited) toast(`${invited === 1 ? "They’re" : `${invited} people are`} not on Questhand yet: ${emailed ? "we emailed an invitation, and " : ""}the template waits for them${emailed ? "" : " once they sign up with that address"}.`, { icon: "message" });
    if (failed) toast(failed.error ?? "Some couldn’t be sent", { icon: "x", tone: "bad" });
    if (!sent) return;
    // Sent: the drawer is pushed shut and the box goes, up toward the Inbox.
    setGoing(true);
    const inbox = document.querySelector<HTMLElement>('[aria-label^="Inbox"]')?.getBoundingClientRect() ?? new DOMRect(window.innerWidth - 60, -80, 0, 0);
    box.current?.send(inbox);
  }

  return createPortal(
    <div ref={stage} role="dialog" aria-modal="true" aria-label={`Share “${t.name}”`} className="tb-stage"
      style={{ background: `color-mix(in srgb, var(--color-canvas) ${shown && !going ? 94 : shown ? 60 : 0}%, transparent)`, transition: "background .4s" }}
      onMouseDown={(e) => { if (e.target === e.currentTarget && !going) onClose(); }}>
      {slot && createPortal(<TemplatePreview t={t} rows={8} compact />, slot)}
      <div className="absolute left-1/2 z-[4] flex w-[440px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-2xl bg-white shadow-[0_24px_60px_-22px_rgba(20,20,18,0.45)] transition-[opacity,transform] duration-300"
        style={{ top, maxHeight: `calc(100vh - ${top + 12}px)`, opacity: ready && !going ? 1 : 0, transform: `translate(-50%, ${ready && !going ? 0 : 14}px)`, pointerEvents: ready && !going ? undefined : "none" }}>
        <div className="flex flex-wrap items-center gap-1.5 px-4 pt-3.5">
          <span className="text-[13px] text-ink-3">To</span>
          {picked.map((c) => (
            <span key={c.key} className={`chip h-7 gap-1 pl-2.5 pr-1 text-[12.5px] ${c.person ? "bg-lane" : "border border-dashed border-line-strong bg-white"}`} title={c.person ? c.email : "Not on Questhand yet: they’ll get an email"}>
              {c.name}
              <button onClick={() => toggle(c)} aria-label={`Remove ${c.name}`} className="rounded-full p-0.5 text-ink-3 hover:text-ink"><Icon name="x" size={11} /></button>
            </span>
          ))}
        </div>
        <div className="flex max-h-[210px] min-h-[6rem] flex-col">
          {contacts === null ? <div className="skeleton m-4 h-16 rounded-xl" /> : <PeoplePicker contacts={contacts} onPick={toggle} picked={new Set(picked.map((c) => c.key))} invite />}
        </div>
        <div className="border-t border-line px-4 py-3">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Add a note (optional)" aria-label="Note" className="field h-9 w-full text-[13.5px]" />
          <div className="mt-2.5 flex items-center gap-2">
            <span className="flex-1 text-[11.5px] text-ink-3">They get a copy of it as it is now.</span>
            <button onClick={onClose} className="btn btn-quiet press h-8 px-3 text-[12.5px]">Cancel</button>
            <button onClick={() => void send()} disabled={!picked.length || busy} className="btn btn-dark press h-8 px-3 text-[12.5px]"><Icon name="share" size={12} /> {busy ? "Sending…" : picked.length > 1 ? `Send to ${picked.length}` : "Send"}</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
