"use client";
// zoom-safe: drawn into <body> (not zoomed); swipes only compare pointer distances. (See lib/zoom.ts.)

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Attachment, Module } from "@/lib/types";
import { faceLabel, faceMeta, faceOf, familyOf, keepsVersions, kindOf, sharedDoc, writesOwn } from "@/lib/kinds";
import { suitOfCard } from "@/lib/ui";
import { isRich, plainText } from "@/lib/markdown";
import { videoEmbed } from "@/lib/media";
import { RichText } from "../RichText";
import { MathText, hasMath } from "../MathText";
import { MediaView } from "../cards/Media";
import { CardShow } from "../CardShow";
import { Icon } from "../Icon";

const shown = (a: Attachment) => a.kind === "image" || a.kind === "video" || (a.kind === "link" && !!videoEmbed(a.url));

/** A bundle's pages in the order students turn them: its cards, and the cards of a bundle inside it (with its name). */
export function bundlePages(bundle: Module, cards: Module[]): { m: Module; part?: string }[] {
  const byId = new Map(cards.map((c) => [c.id, c]));
  return (bundle.members ?? []).flatMap((id) => {
    const c = byId.get(id);
    if (!c) return [];
    if (c.type === "group") return (c.members ?? []).map((x) => byId.get(x)).filter((x): x is Module => !!x && x.type !== "group").map((x) => ({ m: x, part: c.title }));
    return [{ m: c }];
  });
}

/**
 * A bundle as students will turn through it, to try from the editor: its pages one at a time (← →, a swipe, the dots),
 * each laid out as students see it, and its last button (Done, or Submit). Only to look: nothing is answered or saved.
 */
export function BundlePreview({ bundle, cards, start, onClose }: { bundle: Module; cards: Module[]; start?: string; onClose: () => void }) {
  const pages = bundlePages(bundle, cards);
  const [at, setAt] = useState(() => Math.max(0, pages.findIndex((x) => x.m.id === start)));
  const [turn, setTurn] = useState<"next" | "prev" | null>(null);
  const [on, setOn] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const go = (i: number) => { if (i < 0 || i >= pages.length || i === at) return; setTurn(i > at ? "next" : "prev"); setAt(i); };
  const close = () => { setLeaving(true); setTimeout(onClose, 200); };
  useEffect(() => { const t = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(t); }, []);
  useEffect(() => {
    // Ahead of the editor's own keys: Escape closes this, not the editor.
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopImmediatePropagation(); close(); }
      else if (e.key === "ArrowRight") { e.stopImmediatePropagation(); go(at + 1); }
      else if (e.key === "ArrowLeft") { e.stopImmediatePropagation(); go(at - 1); }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  const [swipe, setSwipe] = useState<{ x: number; y: number } | null>(null);
  const page = pages[at];
  const submits = pages.some((x) => keepsVersions(x.m));

  return createPortal(
    <div className={`fixed inset-0 z-[70] flex items-center justify-center p-3 transition-[background-color,backdrop-filter] duration-300 sm:p-8 ${on && !leaving ? "bg-ink/45 backdrop-blur-[2px]" : "bg-ink/0"}`}
      onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }} role="dialog" aria-modal="true" aria-label={`Preview of ${bundle.title || "the bundle"}`} data-bundle-preview>
      <div className={`flex max-h-full w-full max-w-[44rem] flex-col transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${on && !leaving ? "translate-y-0 scale-100 opacity-100" : "translate-y-3 scale-[0.97] opacity-0"}`}>
        <div className="mb-2 flex items-center gap-2 px-1 text-[12.5px] text-white">
          <span className="flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 font-medium"><Icon name="eye" size={13} /> Preview · as students see it</span>
          <span className="hidden text-white/70 sm:inline">Nothing here is answered or handed in.</span>
          <span className="flex-1" />
          <button onClick={close} aria-label="Close the preview" className="press grid h-8 w-8 place-items-center rounded-full bg-white/15 hover:bg-white/25"><Icon name="x" size={15} /></button>
        </div>
        <div className="min-h-0 overflow-y-auto rounded-2xl bg-white shadow-[0_30px_80px_-20px_rgba(0,0,0,0.5)]"
          onTouchStart={(e) => setSwipe({ x: e.touches[0].clientX, y: e.touches[0].clientY })}
          onTouchEnd={(e) => {
            if (!swipe) return;
            const dx = e.changedTouches[0].clientX - swipe.x, dy = e.changedTouches[0].clientY - swipe.y;
            setSwipe(null);
            if (Math.abs(dx) > 70 && Math.abs(dy) < Math.abs(dx) * 0.6) go(dx < 0 ? at + 1 : at - 1);
          }}>
          {!page ? (
            <div className="grid min-h-[16rem] place-items-center p-8 text-center text-[14px] text-ink-2">No cards in this bundle yet. Add one, and it shows here as a page.</div>
          ) : (
            <div key={page.m.id} className={`flex min-h-[min(74vh,620px)] flex-col p-6 sm:p-8 ${turn ? `page-in-${turn}` : ""}`}>
              <PageBody m={page.m} />
              <div className="h-6 flex-none" />
              <div className="mt-auto flex flex-wrap items-center gap-3 border-t border-line pt-4">
                {at > 0 && <button onClick={() => go(at - 1)} aria-label={`Back: ${pages[at - 1].m.title}`} title="Back (←)" className="btn btn-ghost press h-9 w-9 justify-center px-0"><Icon name="chevron" size={14} className="rotate-90" /></button>}
                {pages.length > 1 && (
                  <span className="flex flex-1 items-center gap-1.5 sm:flex-none" role="group" aria-label="Pages">
                    {pages.map((x, k) => (
                      <button key={x.m.id} onClick={() => go(k)} aria-label={`Page ${k + 1}: ${x.m.title}`} aria-current={k === at ? "page" : undefined}
                        className={`press h-[7px] rounded-full transition-[width,background-color] duration-300 ${k === at ? "w-5 bg-ink" : "w-[7px] bg-line-strong hover:bg-ink-3"}`} />
                    ))}
                  </span>
                )}
                <span className={`flex-1 items-center gap-1.5 text-[12.5px] text-ink-3 ${pages.length > 1 ? "hidden sm:flex" : "flex"}`}><Icon name="layers" size={13} />{bundle.title}{page.part && <> › {page.part}</>} · {at + 1} of {pages.length}</span>
                {at < pages.length - 1 ? (
                  <button onClick={() => go(at + 1)} className="btn btn-dark press h-9 px-4">Next<span className="hidden sm:inline">: {pages[at + 1].m.title}</span> <Icon name="arrow" size={13} /></button>
                ) : (
                  <button onClick={close} title="In the preview this only closes it" className="btn btn-dark press h-9 px-4"><Icon name="check" size={14} /> {submits ? "Submit" : "Done"}</button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** One page as students see it: what it says and shows, and where they'd answer (drawn, not working). */
function PageBody({ m }: { m: Module }) {
  const media = (m.attachments ?? []).filter(shown);
  const words = plainText(m.body ?? "").trim();
  const layout = m.choice || suitOfCard(m).id !== "content" || m.piece || m.model ? null
    : media.length === 1 && media[0].kind === "image" && words.length < 80 ? "picture"
    : !media.length && !(m.attachments ?? []).length && words && words.length <= 140 && !isRich(m.body) && !hasMath(m.body) && !/\n\s*\n|\n\s*[-*\d]/.test(m.body) ? "words" : null;
  const kind = kindOf(m);
  const writes = writesOwn(m) || sharedDoc(m) || (familyOf(kind) !== "content" && kind !== "choice" && faceOf(m) !== "discussion" && !m.questions?.length);
  const prompts = (m.prompts ?? []).filter((x) => x.trim());
  return (
    <>
      <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.1em]" style={{ color: suitOfCard(m).tint }}>
        <Icon name={faceMeta(m).icon} size={13} strokeWidth={2} /> {m.look?.label ? faceLabel(m) : <>{suitOfCard(m).name}<span className="font-normal normal-case tracking-normal text-ink-3">· {faceMeta(m).name}</span></>}
      </div>
      <h2 className="mt-2 text-[22px] font-semibold tracking-tight">{m.title || "Untitled card"}</h2>
      {media.map((a) => (
        <div key={a.id} className={layout === "picture" ? "-mx-6 mt-5 sm:-mx-8 [&_img]:w-full [&_img]:rounded-none" : "mt-5"}><MediaView a={a} /></div>
      ))}
      {layout === "words" ? (
        <p className="mx-auto mb-4 mt-10 max-w-[34rem] text-balance text-center text-[26px] font-semibold leading-snug tracking-tight text-ink sm:text-[32px]">{words}</p>
      ) : m.body ? (
        <div className="mt-5">
          {isRich(m.body) ? <RichText text={m.body} className="text-[15px] leading-[1.7] text-[#353532]" /> : hasMath(m.body) ? <div className="whitespace-pre-wrap text-[15px] leading-[1.7] text-[#353532]"><MathText text={m.body} /></div> : <p className="whitespace-pre-wrap text-[15px] leading-[1.7] text-[#353532]">{m.body}</p>}
        </div>
      ) : null}
      {(m.piece || m.model) && <CardShow m={m} className="mt-5" />}
      {(m.questions ?? []).filter((q) => q.text.trim() || q.options.some((o) => o.trim())).map((q, i, all) => (
        <div key={q.id} className="mt-5">
          {q.text.trim() && <p className="mb-2.5 text-[15px] font-medium">{all.length > 1 ? `${i + 1}. ` : ""}{q.text}</p>}
          {q.kind === "open" || q.kind === "short" ? (
            <div className="h-20 rounded-xl border border-dashed border-line-strong bg-[#fbfbfa] p-3 text-[13px] text-ink-3">Their answer goes here</div>
          ) : (
            <div className="grid gap-2">
              {q.options.filter((o) => o.trim()).map((o, k) => (
                <div key={k} className="flex items-center gap-2.5 rounded-xl border border-line bg-white px-3.5 py-2.5 text-[14px]">
                  <span className={`h-4 w-4 flex-none border border-line-strong ${q.kind === "multi" ? "rounded-[4px]" : "rounded-full"}`} />{o}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      {prompts.length > 0 && <ol className="mt-5 list-decimal space-y-1.5 pl-5 text-[14.5px] text-ink-2">{prompts.map((x, i) => <li key={i}>{x}</li>)}</ol>}
      {writes && <div className="mt-5 min-h-[7rem] rounded-xl border border-dashed border-line-strong bg-[#fbfbfa] p-3 text-[13px] text-ink-3">{sharedDoc(m) ? "Their group writes here, together" : "They write here"}</div>}
    </>
  );
}
