"use client";
// A Google file in a card (lib/media.ts googleEmbed): a sheet to type in, a form to fill in, a document, slides or a Drive
// file to read, in Google's own page inside the card. What students type there stays in Google: the card says so.
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GOOGLE_NAME, GOOGLE_TINT, type GoogleKind, type googleEmbed } from "@/lib/media";
import type { Attachment } from "@/lib/types";
import { Icon } from "../Icon";

/**
 * Whose a Google file is, where it's shown: on a card, a sheet is the one the whole class writes in ("shared"); in what
 * a student handed in, it's that student's own copy ("mine" to them, "theirs" to their teacher and classmates).
 */
export type GoogleWhose = "shared" | "mine" | "theirs";
export const GoogleWhoseContext = createContext<GoogleWhose>("shared");

/** Google's file icon for a kind: a coloured page with its mark in white. */
export function GoogleIcon({ kind, size = 16 }: { kind: GoogleKind; size?: number }) {
  const w = size, h = Math.round(size * 1.25);
  return (
    <svg width={w} height={h} viewBox="0 0 16 20" aria-hidden="true" className="flex-none">
      <path d="M2 0h8.5L16 5.5V18a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2z" fill={GOOGLE_TINT[kind]} />
      <path d="M10.5 0 16 5.5h-4A1.5 1.5 0 0 1 10.5 4z" fill="#fff" fillOpacity=".45" />
      {kind === "sheet" && <path d="M3.5 8.5h9v7.5h-9zM3.5 11h9M3.5 13.5h9M7 8.5v7.5" stroke="#fff" strokeWidth="1.3" fill="none" />}
      {kind === "form" && <><circle cx="5" cy="10" r="1" fill="#fff" /><circle cx="5" cy="13" r="1" fill="#fff" /><circle cx="5" cy="16" r="1" fill="#fff" /><path d="M7.5 10h5M7.5 13h5M7.5 16h5" stroke="#fff" strokeWidth="1.3" /></>}
      {kind === "doc" && <path d="M4 9h8M4 11.5h8M4 14h8M4 16.5h5" stroke="#fff" strokeWidth="1.3" />}
      {kind === "slides" && <rect x="3.5" y="9.5" width="9" height="6.5" rx=".8" stroke="#fff" strokeWidth="1.3" fill="none" />}
      {kind === "drive" && <path d="M5 16.5 8 10l3 6.5z" stroke="#fff" strokeWidth="1.3" fill="none" strokeLinejoin="round" />}
    </svg>
  );
}

export function GoogleFrame({ a, g }: { a: Attachment; g: NonNullable<ReturnType<typeof googleEmbed>> }) {
  const name = GOOGLE_NAME[g.kind];
  // Each student their own copy: no shared file here, but Google's "make a copy" for them to fill in and hand in.
  if (a.each && g.copy) {
    return (
      <div className="rounded-[14px] border border-dashed border-line-strong bg-white/60 p-4">
        <div className="flex items-center gap-4">
          <GoogleIcon kind={g.kind} size={40} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-medium">{a.name || name}</div>
            <div className="text-[12.5px] text-ink-3">{name} · you get your own copy to fill in</div>
            <a href={g.copy} target="_blank" rel="noreferrer" className="btn btn-dark press mt-3 h-9 px-4 text-[13px]">Make my copy <Icon name="external" size={12} /></a>
          </div>
        </div>
        <p className="mt-3 text-[12.5px] text-ink-2">Fill in your copy in Google. To hand it in, press <b className="font-medium">Link</b> under your work and paste your copy’s link.</p>
      </div>
    );
  }
  return <Frame a={a} g={g} name={name} />;
}

type G = NonNullable<ReturnType<typeof googleEmbed>>;

/** What a Google file is to whoever is looking: its pill (whose it is) and the line under it. */
function useWhose(a: Attachment, g: G) {
  const whose = useContext(GoogleWhoseContext);
  // What kind of file this is to the student: the class's one sheet, or someone's own copy (a sheet or a document).
  // (A sheet the teacher shared as view only, as found when the link was added: nothing to write in, nothing "shared".)
  const viewOnly = a.access === "view";
  const writable = ((g.kind === "sheet" && g.editable) || g.kind === "doc") && !(whose === "shared" && viewOnly);
  const tag = whose === "mine" && writable ? "Your own copy" : whose === "theirs" && writable ? "Their own copy" : whose === "shared" && g.kind === "sheet" && g.editable && !viewOnly ? "Shared with your class" : null;
  const note = g.kind === "form" && whose === "shared" ? "Your answers go to Google Forms, where your teacher sees them."
    : whose === "mine" && writable ? "Your copy is in your own Google Drive, saved as you type. So your teacher can open it: in Google, Share → General access → Anyone with the link."
    : whose === "shared" && g.kind === "sheet" && g.editable && !viewOnly ? "Everyone in the class writes in this one sheet, saved in Google as you type: leave other people’s rows as they are."
    : null;
  return { whose, tag, note };
}

/** The file in its frame: a bar (what it is, Full editor or Full screen, Open in Google) over Google's page. */
function Frame({ a, g, name }: { a: Attachment; g: G; name: string }) {
  const { whose, tag, note } = useWhose(a, g);
  const [full, setFull] = useState(false);
  // A teacher trying it as a student (Student View) is signed in to Google with access: what only some people can open
  // shows for them, and may not for their students.
  const [testing, setTesting] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the address
    setTesting(new URLSearchParams(window.location.search).has("preview"));
  }, []);
  const label = g.full ? "Full editor" : "Full screen";
  return (
    <div data-google={g.kind}>
      <div className="relative flex flex-col overflow-hidden rounded-[14px] border border-line bg-white">
        <div className="flex h-9 items-center gap-2 border-b border-line bg-[#fbfbfa] pl-3 pr-1.5 text-[12.5px]">
          <GoogleIcon kind={g.kind} />
          <span className="flex-none font-medium">{name}</span>
          {a.name && <span className="min-w-0 truncate text-ink-2">· {a.name}</span>}
          {tag && <TagPill whose={whose} tag={tag} />}
          <span className="flex-1" />
          {/* A sheet: the card shows its cells only; this opens Google's whole editor (menus, toolbar, formula bar) over
              the whole page. Anything else: the same file, bigger. */}
          <button type="button" onClick={() => setFull(true)} aria-label={label} title={g.full ? "All of Google Sheets’ tools, on the whole screen" : "Full screen"}
            className={`press flex h-7 flex-none items-center gap-1.5 rounded-md px-2 hover:bg-lane hover:text-ink ${g.full ? "text-ink" : "text-ink-2"}`}>
            {g.full ? (
              // A window with its toolbar: the full editor.
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M3 9h18M7 6.6h.01M10 6.6h.01M13 6.6h.01" />
              </svg>
            ) : (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M13.5 4H20v6.5M10.5 20H4v-6.5" />
              </svg>
            )}
            <span className="max-sm:hidden">{label}</span>
          </button>
          <a href={g.open} target="_blank" rel="noreferrer" className="press flex h-7 flex-none items-center gap-1 rounded-md px-2 text-ink-2 hover:bg-lane hover:text-ink">Open in Google <Icon name="external" size={11} /></a>
        </div>
        {/* Taller or shorter by its bottom corner (the browser's own handle: nothing here measures the screen). */}
        <div className={g.kind !== "slides" ? "relative h-[560px] min-h-[220px] resize-y overflow-hidden" : "relative aspect-video bg-[#1f1f1f]"}>
          <iframe src={g.src} title={`${name}${a.name ? `: ${a.name}` : ""}`} loading="lazy" className="absolute inset-0 h-full w-full"
            allow="clipboard-read; clipboard-write; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        </div>
      </div>
      {testing && a.access === "signin" && (
        <p className="mt-1.5 flex items-start gap-1.5 text-[12.5px] text-warn"><Icon name="info" size={12} className="mt-[3px] flex-none" />You see this because you’re signed in to Google with access. Your students may see Google’s sign-in instead: share it as Anyone with the link.</p>
      )}
      {note && <p className="mt-1.5 flex items-start gap-1.5 text-[12.5px] text-ink-3"><Icon name="info" size={12} className="mt-[3px] flex-none" />{note}</p>}
      {full && <GoogleOverlay a={a} g={g} src={g.full ?? g.src} tag={tag} whose={whose} onClose={() => setFull(false)} />}
    </div>
  );
}

/**
 * A Google file over the whole page: Google's page fills it, and over Google's own top corner (where its Share button
 * is, which students don't need) sit whose file it is and a big Done back to the card. It's a layer over the page, so it
 * works everywhere (an iPhone too); where the browser allows, the page goes full screen as well. Esc or Done ends it.
 */
export function GoogleOverlay({ a, g, src, tag, whose = "shared", onClose, done = "Done" }: { a: Attachment; g: G; src: string; tag?: string | null; whose?: GoogleWhose; onClose: () => void; done?: string }) {
  const went = useRef(false);
  const [tip, setTip] = useState(false);
  useEffect(() => {
    // Full screen as well, where the browser lets the page (it may not: then it's the window's size).
    void document.documentElement.requestFullscreen?.().then(() => { went.current = true; }).catch(() => {});
    const left = () => { if (went.current && !document.fullscreenElement) { went.current = false; onClose(); } };
    // Esc (when the page has it, not Google's frame): back to the card, and nothing else closes.
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } };
    document.addEventListener("fullscreenchange", left);
    window.addEventListener("keydown", key, true);
    // The first time on this device: a tip under Done, for a few seconds.
    let seen = true;
    try { seen = localStorage.getItem("qh-google-done-tip") === "1"; localStorage.setItem("qh-google-done-tip", "1"); } catch {}
    const on = setTimeout(() => !seen && setTip(true), 0);
    const off = setTimeout(() => setTip(false), 5000);
    return () => {
      document.removeEventListener("fullscreenchange", left);
      window.removeEventListener("keydown", key, true);
      clearTimeout(on); clearTimeout(off);
      if (went.current && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
    // (Once, as it opens.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(
    <div data-google-full={g.kind} className="fixed inset-0 z-[400] bg-white">
      <iframe src={src} title={`${GOOGLE_NAME[g.kind]}${a.name ? `: ${a.name}` : ""}`} className="absolute inset-0 h-full w-full"
        allow="clipboard-read; clipboard-write; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      <div className="absolute right-3 top-2 z-10 flex flex-col items-end">
        <div className="flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-1 shadow-[0_0_0_10px_#fff]">
          {tag && <TagPill whose={whose} tag={tag} />}
          <button type="button" onClick={onClose} title="Back (Esc)" className="btn btn-dark press h-9 gap-1.5 rounded-full px-4 text-[14px]">
            <Icon name="check" size={14} /> {done}
          </button>
        </div>
        {tip && done === "Done" && <span className="rise mt-2.5 rounded-lg bg-ink px-2.5 py-1.5 text-[12px] text-white shadow-lg">Done takes you back to the card</span>}
      </div>
    </div>,
    document.body,
  );
}

/** Whose a file is, as a small pill: the class's (blue), or someone's own copy (green). */
function TagPill({ whose, tag }: { whose: GoogleWhose; tag: string }) {
  return (
    <span className={`flex h-[22px] flex-none items-center gap-1 rounded-full px-2 text-[11.5px] font-medium ${whose === "shared" ? "bg-[#e8f0fe] text-[#1a5bb5]" : "bg-ok/10 text-ok"}`}>
      <Icon name={whose === "shared" ? "users" : "user"} size={11} />{tag}
    </span>
  );
}
