"use client";
// zoom-safe: the quote peek is drawn into <body> (not zoomed) at a chip's screen rect, so screen pixels are right there. (See lib/zoom.ts.)
//
// Olive v0.2 (T2, T3): the pieces a research brief is laid out with, designed once so a brief only fills them in. The
// rules (T1): one thing stands out on each screen; greys and one accent; numbers as big, light numerals; pictures
// drawn from the data itself (a source's own first page, a number, two sides); nothing decorative. A source is a
// small chip; pressed, it shows the paper and the sentence, highlighted, where it is, and how it was checked.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Brief } from "@/lib/research/engine";
import type { BriefCite } from "@/lib/research/check";
import type { Source } from "@/lib/research/sources";
import { CONF_WORDS, shortCite } from "@/lib/research/briefmd";

/** How sure, as three marks and its words (disputed and not enough show their own way). */
export function Meter({ c, accent }: { c: Brief["confidence"]; accent: string }) {
  const w = CONF_WORDS[c];
  const tone = c === "disputed" ? "#b5603f" : c === "insufficient" ? "#8d8a82" : accent;
  return (
    <span className="inline-flex items-center gap-2 text-[12.5px] font-medium" style={{ color: tone }}>
      <span className="inline-flex gap-[3px]" aria-hidden>{[1, 2, 3].map((k) => <i key={k} className="block h-[7px] w-[15px] rounded-full" style={{ background: k <= (c === "disputed" ? 2 : w.level) ? tone : "#e3e0d8" }} />)}</span>
      {w.label}
    </span>
  );
}

/** A source's first page as a small sheet: a band for what kind of work it is, its title's words as lines. */
export function PaperThumb({ s, w = 72 }: { s: Source; w?: number }) {
  const band = s.kind === "meta-analysis" || s.kind === "review" ? "#3a3934" : s.kind === "encyclopedia" || s.kind === "web" ? "#b9b5aa" : "#76736a";
  const lines = Math.min(3, Math.ceil(s.title.length / 28));
  return (
    <svg width={w} height={w * 1.3} viewBox="0 0 72 94" aria-hidden className="block flex-none">
      <rect x="1" y="1" width="70" height="92" rx="4" fill="#fff" stroke="#e2dfd6" />
      <rect x="1" y="1" width="70" height="9" rx="4" fill={band} /><rect x="1" y="6" width="70" height="4" fill={band} />
      {Array.from({ length: lines }, (_, i) => <rect key={i} x="7" y={17 + i * 7} width={i === lines - 1 ? 36 : 58} height="4" rx="2" fill="#3a3934" />)}
      {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} x="7" y={44 + i * 7} width={i % 3 === 2 ? 40 : 58} height="3" rx="1.5" fill="#e6e3da" />)}
      {s.retracted && <path d="M6 88 L66 6" stroke="#b5603f" strokeWidth="3" />}
    </svg>
  );
}

const kindWords: Record<string, string> = { "meta-analysis": "Review of many studies", review: "Review", article: "Study", preprint: "Not yet peer-reviewed", book: "Book", chapter: "Book chapter", report: "Report", thesis: "Thesis", encyclopedia: "Encyclopedia", web: "Web page", other: "Source" };
export const kindLabel = (s: Source) => (s.retracted ? "Retracted" : kindWords[s.kind] ?? "Source");

/** A source, small: its number and who; pressed, the quote it gives (or the source, with no quote). */
export function Chip({ n, s, cite }: { n: number; s: Source; cite?: BriefCite }) {
  // Where it was pressed (its screen rect), or null when closed.
  const [rect, setRect] = useState<DOMRect | null>(null);
  const me = useRef<HTMLButtonElement>(null);
  const open = !!rect;
  return (
    <>
      <button ref={me} type="button" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setRect((x) => (x ? null : r)); }} data-research-chip aria-expanded={open}
        className="press inline-flex h-[26px] max-w-full items-center gap-1.5 rounded-full bg-white pl-1 pr-2.5 text-[11.5px] text-ink-2 shadow-[inset_0_0_0_1px_var(--color-line,#e7e4dc)] hover:text-ink hover:shadow-[inset_0_0_0_1.5px_#bdb8ac]">
        <span className="grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#3a3934] px-1 text-[9.5px] font-semibold text-white">{n}</span>
        <span className="truncate">{shortCite(s)}</span>
      </button>
      {rect && <Peek rect={rect} anchor={me} s={s} cite={cite} onClose={() => setRect(null)} />}
    </>
  );
}

/** The paper and the sentence: where it is, and how it was checked (by program: it's there; by a model: it says it). */
function Peek({ rect: r, anchor, s, cite, onClose }: { rect: DOMRect; anchor: React.RefObject<HTMLElement | null>; s: Source; cite?: BriefCite; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const w = Math.min(420, window.innerWidth - 24), h = 260;
  const at = { left: Math.max(12, Math.min(window.innerWidth - w - 12, r.left - 20)), top: r.bottom + 8 + h > window.innerHeight ? Math.max(12, r.top - h - 8) : r.bottom + 8 };
  useEffect(() => {
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    document.addEventListener("mousedown", away); window.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("mousedown", away); window.removeEventListener("keydown", key, true); };
  }, [anchor, onClose]);
  const link = s.doi ? `https://doi.org/${s.doi}` : s.url;
  return createPortal(
    <div ref={box} role="dialog" aria-label={`From “${s.title}”`} data-research-peek data-over-inbox className="fixed z-[90] grid w-[min(420px,calc(100vw-24px))] grid-cols-[60px_minmax(0,1fr)] gap-3.5 rounded-2xl bg-white p-4 shadow-[0_30px_70px_-24px_rgba(20,20,18,.55),0_0_0_1px_#e7e4dc]" style={{ left: at.left, top: at.top }}>
      <PaperThumb s={s} w={60} />
      <div className="min-w-0">
        <p className="text-[13px] font-semibold leading-snug text-ink">{s.title}</p>
        <p className="mt-0.5 text-[11.5px] text-ink-3">{s.authors.slice(0, 3).join(", ")}{s.authors.length > 3 ? " et al." : ""}{s.year ? ` · ${s.year}` : ""}{s.venue ? ` · ${s.venue}` : ""} · {kindLabel(s)}</p>
        {s.retracted && <p className="mt-2 text-[12px] font-medium text-[#b5603f]">This paper has been retracted: it isn’t used as evidence.</p>}
        {cite && <blockquote className="mt-2.5 rounded-lg bg-[#fbf3d4] px-2.5 py-2 text-[12.5px] leading-[1.55] text-[#3a3a36]">“{cite.quote}”</blockquote>}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
          {cite && <span className="text-ink-2">Page {cite.page} · <span className="text-ink">in the source, word for word</span></span>}
          {link && <a href={link} target="_blank" rel="noreferrer" className="ml-auto font-medium text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">Open the source</a>}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Two positions side by side, each with its sources. */
export function TwoSides({ d, num, sources }: { d: Brief["disagreements"][number]; num: Map<string, number>; sources: Map<string, Source> }) {
  return (
    <div>
      <p className="text-[15px] font-semibold leading-snug text-ink">{d.question}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {d.sides.map((x, i) => (
          <div key={i} className="rounded-xl bg-[#f6f5f1] p-3.5">
            <p className="text-[12.5px] font-semibold text-ink">{x.label}</p>
            <p className="mt-1 text-[13.5px] leading-[1.55] text-ink-2">{x.text}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">{x.cites.map((c, k) => { const s = sources.get(c.source); return s ? <Chip key={k} n={num.get(c.source) ?? 0} s={s} cite={c} /> : null; })}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A number as a big, light numeral with what it means under it. */
export function BigNumber({ value, caption, accent }: { value: string; caption: string; accent: string }) {
  return (
    <div>
      <p className="text-[52px] font-light leading-none tracking-tight tabular-nums" style={{ color: accent }}>{value}</p>
      <p className="mt-2 max-w-[30rem] text-[14px] leading-[1.55] text-ink-2">{caption}</p>
    </div>
  );
}

/** The sources as a shelf of first pages. */
export function Shelf({ sources }: { sources: Source[] }) {
  return (
    <div className="flex gap-4 overflow-x-auto pb-1">
      {sources.map((s, i) => (
        <a key={s.id} href={s.doi ? `https://doi.org/${s.doi}` : s.url} target="_blank" rel="noreferrer" className="press w-[92px] flex-none">
          <PaperThumb s={s} w={72} />
          <p className="mt-1.5 text-[11px] leading-snug text-ink-2"><span className="font-semibold text-ink">{i + 1}. {shortCite(s)}</span><br />{kindLabel(s)}</p>
        </a>
      ))}
    </div>
  );
}
