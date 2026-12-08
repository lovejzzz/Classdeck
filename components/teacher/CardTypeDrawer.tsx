"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CARD_INKS, TYPE_MAX, TYPE_MIN, type CardType } from "@/lib/cardtype";
import { FONTS } from "@/lib/fonts";
import { Icon } from "../Icon";
import "./typedrawer.css";

const NEXT = { left: "center", center: "right", right: "left" } as const;
const WAY_ICON = { left: "alignleft", center: "aligncenter", right: "alignright" } as const;

/**
 * The type of the words being typed on the card (its title, or the word above it): a box under the card, as wide as it,
 * made like the card's colour menu (white, the same edge, shadow and dots). Its top row is the font, size, where the
 * words sit, bold and italic; under it, their colour. It stays open while its tools are used; a press anywhere but on
 * the card's words or the box closes it (TiltPreview). The words keep the keyboard: its buttons don't take it.
 */
export function CardTypeDrawer({ part, type, onType, host }: {
  part: "title" | "kind";
  type?: CardType;
  onType: (next: CardType) => void;
  /** Where the card's words are (to read how they're set now, and give them the keyboard back). */
  host: () => HTMLElement | null;
}) {
  const t = type ?? {};
  // How the words are set now (the card's own type counts): read off them, after each change.
  const [now, setNow] = useState<{ bold: boolean; italic: boolean; align: "left" | "center" | "right"; font: string }>({ bold: false, italic: false, align: "center", font: "" });
  // (Remembered from when no font of its own was set, so going back to it says its name.)
  const [own, setOwn] = useState("");
  const words = () => host()?.querySelector<HTMLElement>(`[data-face="${part}"]`) ?? null;
  useLayoutEffect(() => {
    // (Read once the words have their new type.)
    const f = requestAnimationFrame(() => {
      const el = words();
      if (!el) return;
      const cs = getComputedStyle(el), a = cs.textAlign;
      // The card's own font, by its name (the first family the words are set in, as the font list calls it).
      const first = cs.fontFamily.split(",")[0].replace(/["']/g, "").replace(/ Fallback$/, "").trim();
      const font = FONTS.find((f) => f.name.toLowerCase() === first.toLowerCase() || first.toLowerCase().startsWith(f.name.toLowerCase()))?.name ?? first;
      if (!type?.font) setOwn(font);
      setNow({ bold: Number(cs.fontWeight) >= 600, italic: cs.fontStyle === "italic", align: a === "left" || a === "start" ? "left" : a === "right" || a === "end" ? "right" : "center", font });
    });
    return () => cancelAnimationFrame(f);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, part]);
  const set = (patch: Partial<CardType>) => onType({ ...t, ...patch });
  // Opened low in the window: it comes into view once it has slid out.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const f = setTimeout(() => box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 260); return () => clearTimeout(f); }, []);
  const size = t.size ?? 16;
  // (A press on a tool leaves the keyboard in the words.)
  const keep = (e: React.MouseEvent) => e.preventDefault();
  return (
    <div ref={box} data-type-drawer role="toolbar" aria-label={part === "title" ? "The title’s type" : "The type of the word above the title"}
      className="type-drawer pop absolute inset-x-0 top-[calc(100%+12px)] z-20 flex scroll-mb-24 flex-col gap-1.5 rounded-2xl border border-line bg-white p-1.5 shadow-[0_24px_60px_-20px_rgba(20,20,18,0.45)]">
      {/* The font, its size, where it sits, bold, italic. */}
      <div className="flex items-center">
        <select value={t.font ?? ""} aria-label="Font" title={t.font ? FONTS.find((f) => f.id === t.font)?.name : own || "Font"}
          onChange={(e) => { set({ font: e.target.value || undefined }); requestAnimationFrame(() => words()?.focus()); }}
          className="type-drawer-select h-7 min-w-0 flex-1 cursor-pointer truncate rounded-md bg-transparent pl-1 text-[12px] text-ink outline-none hover:bg-lane">
          <option value="">{own || "The card’s own"}</option>
          {FONTS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <select value={size} aria-label="Size" title="Size"
          onChange={(e) => { set({ size: Number(e.target.value) }); requestAnimationFrame(() => words()?.focus()); }}
          className="type-drawer-select h-7 w-[34px] flex-none cursor-pointer rounded-md bg-transparent text-center text-[12px] tabular-nums text-ink outline-none hover:bg-lane">
          {Array.from({ length: TYPE_MAX - TYPE_MIN + 1 }, (_, i) => TYPE_MIN + i).map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
        <button type="button" aria-label={`Align: ${now.align}`} title="Where the words sit" onMouseDown={keep} onClick={() => set({ align: NEXT[now.align] })} className="type-drawer-tool"><Icon name={WAY_ICON[now.align]} size={13} /></button>
        <button type="button" aria-label="Bold" aria-pressed={now.bold} title="Bold" onMouseDown={keep} onClick={() => set({ bold: !now.bold })} className="type-drawer-tool font-bold">B</button>
        <button type="button" aria-label="Italic" aria-pressed={now.italic} title="Italic" onMouseDown={keep} onClick={() => set({ italic: !now.italic })} className="type-drawer-tool font-serif italic">I</button>
      </div>
      {/* Its colour: the card's own first, then the inks (the same dots and ring as the card's colours). */}
      <div className="flex items-center justify-between border-t border-line px-0.5 pt-1.5" role="radiogroup" aria-label="Colour">
        <button type="button" role="radio" aria-checked={!t.color} aria-label="The card’s own colour" title="The card’s own" onMouseDown={keep} onClick={() => set({ color: undefined })}
          className="type-drawer-ink" style={{ background: "conic-gradient(#f3efe6 0 50%, #6d74a8 0 100%)" }} />
        {CARD_INKS.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={t.color === c.id} aria-label={c.name} title={c.name} onMouseDown={keep} onClick={() => set({ color: c.id })}
            className="type-drawer-ink" style={{ background: c.id }} />
        ))}
      </div>
    </div>
  );
}
