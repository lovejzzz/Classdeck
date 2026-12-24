"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CardFace } from "@/components/cards/CardFace";
import { PackArt, PackPreview, type PackInfo } from "@/components/student/LessonPack";
import { PACK_COVERS } from "@/lib/packcovers";
import { openingName } from "@/lib/openings/list";
import { OpeningWheel } from "./OpeningWheel";
import { suitOfCard } from "@/lib/ui";
import type { Lesson } from "@/lib/types";

// A lesson's pack, on the course map: pointing at the lesson's name, its pack peeks up from behind the name's centre
// (never below the name); pressed, the cover window opens. There the teacher picks the cover (pictures
// only, no words) and tears the pack open in Preview, as a student would.

export const packInfoOf = (l: Lesson, week: string): PackInfo => ({
  eyebrow: week.split(" · ")[0] || "Lesson",
  title: l.title,
  count: l.modules.filter((m) => m.type !== "group").length,
  tints: l.modules.filter((m) => m.type !== "group").map((m) => suitOfCard(m).tint),
  cover: l.pack,
  opening: l.opening,
});

/** How far the pack stands above the name. It may cover what is there (it is only up while pointed at), and just fits
 *  under the map's top edge over the first week's first lesson. */
const PEEK_UP = 86;
/** Behind a lesson's name: its pack, up when the name is pointed at. `w` and `h` are the name's size: the pack is never
 *  wider than the name, and is cut off level with the name's points, where the name is widest. */
export function PackPeek({ info, w, h, onOpen }: { info: PackInfo; w: number; h: number; onOpen: () => void }) {
  const pw = Math.max(54, Math.min(92, Math.round(w) - 20)), size = { w: pw, h: Math.round(pw * 1.41) }, up = Math.round((PEEK_UP * pw) / 92);
  return (
    <span className="lp-peek" style={{ height: h / 2 + up, bottom: h / 2, "--down": `${Math.ceil(up + h / 2 + 4)}px` } as React.CSSProperties} aria-hidden="false">
      <button type="button" className="lp-peek-in" aria-label={`Pack for ${info.title}`} title="Pack"
        // (Opened with the mouse, it lets go of the focus: closing the window with Escape would leave the pack standing.)
        onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); if (e.detail) e.currentTarget.blur(); onOpen(); }}>
        <PackArt info={info} size={size} />
      </button>
    </span>
  );
}

/** The cover window: covers on the left (just the packs), Preview on the right, and under it how the pack opens. */
export function PackCoverWindow({ lesson, info, onPick, onOpening, onClose }: { lesson: Lesson; info: PackInfo; onPick: (cover: string | undefined) => void; onOpening: (id: string | undefined) => void; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);
  const [name, setName] = useState<string>(openingName(info.opening)), [play, setPlay] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = stage.current!, fit = () => setBox((b) => (b?.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    fit();
    const o = new ResizeObserver(fit); o.observe(el);
    return () => o.disconnect();
  }, []);
  const faces = lesson.modules.filter((m) => m.type !== "group").map((m) => <CardFace key={m.id} m={m} />);
  const tile = { w: 84, h: 118 };
  const choices: (string | undefined)[] = [undefined, ...PACK_COVERS.map((c) => c.id)];
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/30 p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Pack for ${lesson.title}`} className="flex h-[min(640px,92vh)] w-[min(1080px,96vw)] flex-col overflow-hidden rounded-[18px] bg-white shadow-[0_40px_90px_-30px_rgba(0,0,0,0.45),0_0_0_1px_rgba(0,0,0,0.06)]">
        <div className="flex h-14 flex-none items-center gap-2 border-b border-line px-5">
          <span className="text-[15px] font-semibold">{lesson.title}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="press ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-[18px] text-ink-2 hover:bg-black/5">×</button>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[1fr_400px] max-md:flex max-md:flex-col max-md:overflow-auto">
          <div className="grid content-start gap-x-2 gap-y-3 overflow-auto p-4 max-md:flex-none max-md:overflow-visible" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))" }}>
            {choices.map((id) => {
              const on = (info.cover ?? undefined) === id;
              return (
                <button key={id ?? "paper"} type="button" onClick={() => onPick(id)} aria-label={id ? PACK_COVERS.find((c) => c.id === id)!.name : "Plain paper"} aria-pressed={on}
                  className={`press flex items-center justify-center rounded-xl py-3 transition-colors ${on ? "bg-black/[0.05] shadow-[inset_0_0_0_2px_#1b1b1a]" : "hover:bg-black/[0.03]"}`}>
                  <PackArt info={{ ...info, cover: id }} size={tile} />
                </button>
              );
            })}
          </div>
          <div className="flex min-h-0 flex-col overflow-hidden border-l border-line p-5 max-md:order-first max-md:flex-none max-md:border-l-0">
            <div className="flex text-[12px] font-semibold text-ink-3">Preview<span className="ml-auto text-ink" aria-hidden="true">{name}</span></div>
            <div ref={stage} className="mt-2.5 min-h-0 flex-1 overflow-hidden rounded-[14px] bg-[#f5f5f3] max-md:h-[340px] max-md:flex-none">
              {box && <PackPreview info={info} faces={faces} box={box} seed={lesson.id} play={play} />}
            </div>
            <OpeningWheel value={info.opening ?? "tear"} onName={setName} onPick={(id) => { if (id !== (info.opening ?? "tear")) onOpening(id === "tear" ? undefined : id); setPlay((n) => n + 1); }} />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
