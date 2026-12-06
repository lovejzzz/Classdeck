"use client";
// zoom-safe: the reader is drawn into <body> (not zoomed); swipes compare pointer distances only. (See lib/zoom.ts.)
//
// Olive v0.2: a research brief. Under her answer, a card: the answer, how sure, a few sources. Opened, the same brief
// two ways: page by page (one thing at a time, as students turn a bundle) or as one page (to read it all, print it,
// download it). Every source opens to its sentence. Her suggestion for the class is set apart from the evidence.
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Brief as B } from "@/lib/research/engine";
import { askedOf, briefMarkdown, keyNumber, shortCite } from "@/lib/research/briefmd";
export { askedOf };
import { BigNumber, Chip, Meter, PaperThumb, Shelf, TwoSides } from "./kit";
import { Icon } from "../Icon";

const cache = new Map<string, B>();
// Olive v0.2 (C1): what's on the stage now (a brief and its page), for a card that mounts after it was said.
let onStage: { brief: string; page: number | null } = { brief: "", page: null };
if (typeof window !== "undefined") window.addEventListener("questhand:present", (e) => { onStage = (e as CustomEvent<typeof onStage>).detail; });
export function useBrief(id: string | undefined) {
  const [b, setB] = useState<B | null>(id ? cache.get(id) ?? null : null);
  useEffect(() => {
    if (!id || cache.has(id)) return;
    let live = true;
    void fetch(`/api/assistants?brief=${encodeURIComponent(id)}`).then((r) => r.json()).then((j) => { if (live && j?.brief) { cache.set(id, j.brief); setB(j.brief); } }).catch(() => {});
    return () => { live = false; };
  }, [id]);
  return b;
}

const numbers = (b: B) => new Map(b.sources.map((s, i) => [s.id, i + 1]));
const byId = (b: B) => new Map(b.sources.map((s) => [s.id, s]));

/** Under her answer: the answer, how sure, its sources; open to read it. */
export function BriefCard({ id, accent = "#4b56a8" }: { id: string; accent?: string }) {
  const b = useBrief(id);
  const [open, setOpen] = useState<"pages" | "page" | null>(() => (onStage.brief === id && onStage.page !== null ? "pages" : null));
  // On a call she shows it here, page by page: the page she's on is the one she says.
  const [stage, setStage] = useState<number | null>(() => (onStage.brief === id ? onStage.page : null));
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent<{ brief: string; page: number | null }>).detail;
      if (d.brief === id && d.page !== null) { setStage(d.page); setOpen("pages"); }
      else if (stage !== null && (d.brief === id || !d.brief)) { setStage(null); setOpen(null); }
    };
    window.addEventListener("questhand:present", f);
    return () => window.removeEventListener("questhand:present", f);
  }, [id, stage]);
  if (!b) return <div className="mt-2 h-[112px] animate-pulse rounded-2xl bg-[#f4f2ec]" aria-label="The research brief, loading" />;
  const num = numbers(b), src = byId(b);
  const used = b.sources.filter((s) => !s.retracted).slice(0, 3);
  return (
    <div className="mt-2 rounded-2xl bg-white p-4 shadow-[0_0_0_1px_#e7e4dc]" data-research-brief={b.id}>
      <p className="text-[15px] font-semibold leading-snug text-ink">{b.answer}</p>
      <div className="mt-2"><Meter c={b.confidence} accent={accent} /></div>
      {used.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{used.map((s) => { const c = b.findings.flatMap((f) => f.cites).find((x) => x.source === s.id); return <Chip key={s.id} n={num.get(s.id)!} s={s} cite={c} />; })}</div>}
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setOpen("pages")} className="btn btn-dark press h-8 px-3.5 text-[12.5px]">Read it</button>
        <button type="button" onClick={() => setOpen("page")} className="btn btn-ghost press h-8 px-3 text-[12.5px]">As one page</button>
        <span className="ml-auto text-[11.5px] text-ink-3">{b.findings.length} finding{b.findings.length === 1 ? "" : "s"} · {b.searched.used} source{b.searched.used === 1 ? "" : "s"}{b.depth === "deep" ? " · deep search" : ""}</span>
      </div>
      {open && <BriefReader b={b} mode={open} accent={accent} onMode={setOpen} onClose={() => { setOpen(null); setStage(null); }} stage={stage} />}
      {/* (Every source number in the brief, for the chips' numbers to match.) */}
      <span hidden>{src.size}</span>
    </div>
  );
}

export type Slide = { key: string; body: React.ReactNode };

/** A finding as the brief shows it (a big number where it turns on one), with its sources as chips. */
function views(b: B, accent: string) {
  const num = numbers(b), src = byId(b);
  // (One chip a source: several quotes from one paper are still one source.)
  const chips = (cites: B["findings"][number]["cites"]) => <div className="mt-3 flex flex-wrap gap-1.5">{cites.filter((c, k) => cites.findIndex((x) => x.source === c.source) === k).map((c) => { const s = src.get(c.source); return s ? <Chip key={c.source} n={num.get(c.source) ?? 0} s={s} cite={c} /> : null; })}</div>;
  const finding = (f: B["findings"][number], big = false) => {
    const k = big ? keyNumber(f.text) : null;
    return (
      <div>
        {k ? <BigNumber value={k.value} caption={f.text} accent={accent} /> : <p className={`${big ? "text-[22px] font-semibold leading-snug tracking-tight" : "text-[15px] leading-[1.6]"} text-ink`}>{f.text}</p>}
        {f.who && <p className="mt-1.5 text-[12.5px] text-ink-3">{f.who}</p>}
        {chips(f.cites)}
      </div>
    );
  };
  return { finding, num, src };
}

/** The brief as its pages (the reader's, the stage's and the taste test's): answer, findings, disagreements, her
 *  suggestion, how it was checked. */
export function briefSlides(b: B, accent: string): Slide[] {
  const { finding, num, src } = views(b, accent);
  return [
    { key: "answer", body: <div><p className="text-[12.5px] text-ink-3">{askedOf(b.question)}</p><p className="mt-3 text-[26px] font-semibold leading-[1.25] tracking-tight text-ink">{b.answer}</p><div className="mt-4"><Meter c={b.confidence} accent={accent} /></div><p className="mt-1.5 text-[13px] text-ink-2">{b.why}</p></div> },
    ...b.findings.map((f, i) => ({ key: `f${i}`, body: finding(f, true) })),
    ...b.disagreements.map((d, i) => ({ key: `d${i}`, body: <TwoSides d={d} num={num} sources={src} /> })),
    ...(b.forClass ? [{ key: "class", body: <div><p className="text-[13px] font-medium" style={{ color: accent }}>Olive’s suggestion for your class</p><p className="mt-2 text-[20px] font-medium leading-snug text-ink">{b.forClass}</p><p className="mt-3 text-[12.5px] text-ink-3">Hers, not the sources’: what they show is on the pages before.</p></div> }] : []),
    { key: "how", body: <div><p className="text-[20px] font-semibold leading-snug text-ink">{b.searched.found} found, {b.searched.read} read, {b.searched.used} used.</p><p className="mt-2 text-[13.5px] leading-[1.6] text-ink-2">Searched {b.searched.where.join(", ")}. Every quote was found word for word in its source; every number is in a quote.</p>{b.gaps.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-[13px] text-ink-2">{b.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul>}<div className="mt-4"><Shelf sources={b.sources} /></div></div> },
  ];
}

/** The brief, opened: page by page, or as one page. */
export function BriefReader({ b, mode, accent, onMode, onClose, stage = null }: { b: B; mode: "pages" | "page"; accent: string; onMode: (m: "pages" | "page") => void; onClose: () => void; /** On a call: the page she's saying (she leads). */ stage?: number | null }) {
  const slides = useMemo(() => briefSlides(b, accent), [b, accent]);
  const { finding, num, src } = useMemo(() => views(b, accent), [b, accent]);
  const [at, setAt] = useState(stage ?? 0);
  // (She turns the page as she goes: the reader follows.)
  const [was, setWas] = useState(stage);
  if (stage !== was) { setWas(stage); if (stage !== null) setAt(Math.min(stage, slides.length - 1)); }
  const [on, setOn] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(t); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector("[data-research-peek]")) return; // (a source open over it: that closes first)
      if (e.key === "Escape") { e.stopImmediatePropagation(); onClose(); }
      else if (mode === "pages" && e.key === "ArrowRight") { e.stopImmediatePropagation(); setAt((x) => Math.min(slides.length - 1, x + 1)); }
      else if (mode === "pages" && e.key === "ArrowLeft") { e.stopImmediatePropagation(); setAt((x) => Math.max(0, x - 1)); }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  const [sx, setSx] = useState<number | null>(null);
  async function download() {
    const { markdownToDocx } = await import("@/lib/docx");
    const blob = new Blob([markdownToDocx(briefMarkdown(b)) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${askedOf(b.question).replace(/[\\/:*?"<>|]/g, "").slice(0, 60) || "Research"}.docx`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  return createPortal(
    <div className={`fixed inset-0 z-[80] flex items-center justify-center p-3 transition-colors duration-300 sm:p-8 ${on ? "bg-ink/45" : "bg-ink/0"}`} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} role="dialog" aria-modal="true" aria-label="Research brief" data-brief-reader data-over-inbox>
      <div className={`flex max-h-full w-full max-w-[46rem] flex-col transition-[opacity,transform] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)] ${on ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"}`}>
        <div className="mb-2 flex items-center gap-2 px-1 text-[12.5px] text-white">
          <span className="inline-flex rounded-full bg-white/15 p-[3px]">
            {(["pages", "page"] as const).map((m) => <button key={m} type="button" onClick={() => onMode(m)} className={`press rounded-full px-3 py-1 ${mode === m ? "bg-white text-ink" : "text-white/85"}`}>{m === "pages" ? "Page by page" : "One page"}</button>)}
          </span>
          <span className="flex-1" />
          <button type="button" onClick={() => void download()} className="press inline-flex h-8 items-center gap-1.5 rounded-full bg-white/15 px-3 hover:bg-white/25"><Icon name="download" size={13} /> Word</button>
          <button type="button" onClick={onClose} aria-label="Close the brief" className="press grid h-8 w-8 place-items-center rounded-full bg-white/15 hover:bg-white/25"><Icon name="x" size={15} /></button>
        </div>
        {mode === "pages" ? (
          <div className="flex min-h-0 flex-col overflow-hidden rounded-[22px] bg-white shadow-[0_30px_80px_-20px_rgba(0,0,0,.5)]"
            onTouchStart={(e) => setSx(e.touches[0].clientX)} onTouchEnd={(e) => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx; setSx(null); if (Math.abs(dx) > 60) setAt((x) => Math.max(0, Math.min(slides.length - 1, x + (dx < 0 ? 1 : -1)))); }}>
            <div key={slides[at].key} className="page-in-next min-h-[min(60vh,460px)] overflow-y-auto px-7 py-8 sm:px-10">{slides[at].body}</div>
            <div className="flex items-center gap-3 border-t border-line px-5 py-3">
              <button type="button" onClick={() => setAt((x) => Math.max(0, x - 1))} disabled={at === 0} aria-label="Back" className="btn btn-ghost press h-9 w-9 justify-center px-0 disabled:opacity-30"><Icon name="chevron" size={14} className="rotate-90" /></button>
              <span className="flex flex-1 items-center justify-center gap-1.5" role="group" aria-label="Pages">{slides.map((x, k) => <button key={x.key} type="button" onClick={() => setAt(k)} aria-label={`Page ${k + 1}`} aria-current={k === at ? "page" : undefined} className={`press h-[7px] rounded-full transition-[width,background-color] duration-300 ${k === at ? "w-5 bg-ink" : "w-[7px] bg-line-strong"}`} />)}</span>
              {at < slides.length - 1 ? <button type="button" onClick={() => setAt((x) => x + 1)} className="btn btn-dark press h-9 px-4">Next</button> : <button type="button" onClick={onClose} className="btn btn-dark press h-9 px-4">Done</button>}
            </div>
          </div>
        ) : (
          <div className="min-h-0 overflow-y-auto rounded-[22px] bg-[#fffdf8] shadow-[0_30px_80px_-20px_rgba(0,0,0,.5)]">
            <div className="px-7 pb-6 pt-8 sm:px-10">
              <p className="text-[12.5px] text-ink-3">{askedOf(b.question)}</p>
              <h2 className="mt-2 text-[26px] font-semibold leading-[1.25] tracking-tight text-ink">{b.answer}</h2>
              <div className="mt-3"><Meter c={b.confidence} accent={accent} /></div>
              <p className="mt-1 text-[13px] text-ink-2">{b.why}</p>
            </div>
            <div className="space-y-7 border-t border-line px-7 py-7 sm:px-10">
              {b.findings.map((f, i) => <div key={i}>{finding(f, i === 0)}</div>)}
              {b.disagreements.map((d, i) => <TwoSides key={i} d={d} num={num} sources={src} />)}
              {b.forClass && <div className="rounded-xl bg-[#f6f5f1] p-4"><p className="text-[12.5px] font-medium" style={{ color: accent }}>Olive’s suggestion for your class</p><p className="mt-1 text-[15px] leading-[1.55] text-ink">{b.forClass}</p></div>}
              <div>
                <p className="text-[13px] font-semibold text-ink">Sources</p>
                <ol className="mt-2 space-y-2">{b.sources.map((s, i) => <li key={s.id} className="flex gap-3"><PaperThumb s={s} w={34} /><span className="text-[12.5px] leading-snug text-ink-2"><span className="font-medium text-ink">{i + 1}. {s.title}</span><br />{shortCite(s)}{s.venue ? ` · ${s.venue}` : ""}{s.retracted ? " · retracted, not used as evidence" : ""}</span></li>)}</ol>
              </div>
              <p className="text-[12px] leading-[1.6] text-ink-3">Searched {b.searched.where.join(", ")}: {b.searched.found} found, {b.searched.read} read ({b.searched.full} in full), {b.searched.used} used. Every quote was found word for word in its source; every number is in a quote.{b.gaps.length ? ` Not covered: ${b.gaps.join(" ")}` : ""}</p>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
