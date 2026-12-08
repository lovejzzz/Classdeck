"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { zoomOf } from "@/lib/zoom";

/** Kept inside the window: moved left by what sticks out on the right, and above the word when there's no room below. */
function fit(el: HTMLElement | null) {
  if (!el) return;
  // (On the screen; its own left is in the page's pixels, which a bigger text size zooms: lib/zoom.ts.)
  const k = zoomOf(el), word = el.parentElement!.getBoundingClientRect(), w = el.offsetWidth * k, h = el.offsetHeight * k, room = document.documentElement.clientWidth - 12;
  el.style.left = `${Math.min(0, Math.max(12 - word.left, room - word.left - w)) / k}px`;
  if (word.bottom + 6 + h > window.innerHeight - 12 && word.top - 6 - h > 12) { el.style.top = "auto"; el.style.bottom = "100%"; el.style.marginBottom = "6px"; }
}

/** A word in a sentence that can be changed: press it for the other words it could be (and, below them, a tick or two). */
export function WordMenu({ value, options, onPick, label, ticks }: {
  value: string;
  options: [value: string, word: string][];
  onPick: (v: string) => void;
  /** What the word says, for screen readers. */
  label: string;
  ticks?: { label: string; on: boolean; onChange: (on: boolean) => void }[];
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    // Escape closes the list, not the window it's in.
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setOpen(false); box.current?.querySelector("button")?.focus(); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = [...(box.current?.querySelectorAll<HTMLElement>("[data-item]") ?? [])], i = items.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1 + (i < 0 ? 1 : 0))) % items.length]?.focus();
    };
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("pointerdown", away, true); window.removeEventListener("keydown", key, true); };
  }, [open]);
  const item = "press flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] text-ink hover:bg-lane focus-visible:bg-lane";
  return (
    <span ref={box} className="relative inline-block">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open} aria-label={`${label}: ${options.find(([v]) => v === value)?.[1] ?? ""}`}
        className="press inline-flex items-center gap-1 whitespace-nowrap border-b border-line-strong pb-px font-medium text-ink hover:border-ink">
        {options.find(([v]) => v === value)?.[1]}<Icon name="chevron" size={10} className={`text-ink-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <span ref={fit} data-mist role="menu" aria-label={label} className="pop absolute left-0 top-full z-20 mt-1.5 block w-max min-w-40 max-w-[18rem] rounded-xl border border-line bg-white p-1 shadow-[0_12px_32px_-12px_rgba(20,20,18,0.3)]">
          {options.map(([v, word]) => (
            <button key={v} type="button" data-item role="menuitemradio" aria-checked={v === value} onClick={() => { onPick(v); setOpen(false); }} className={item}>
              <span className="min-w-0 flex-1">{word}</span><Icon name="check" size={12} className={v === value ? "" : "invisible"} />
            </button>
          ))}
          {ticks?.map((t) => (
            <button key={t.label} type="button" data-item role="menuitemcheckbox" aria-checked={t.on} onClick={() => t.onChange(!t.on)} className={`${item} mt-1 border-t border-line`}>
              <span className="min-w-0 flex-1">{t.label}</span><Icon name="check" size={12} className={t.on ? "" : "invisible"} />
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
