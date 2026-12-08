"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { CardFace } from "@/components/cards/CardFace";
import { PackArt, PackPreview, type PackInfo } from "@/components/student/LessonPack";
import { PACK_COVERS } from "@/lib/packcovers";
import { suitOfCard } from "@/lib/ui";
import type { Lesson } from "@/lib/types";

// A lesson's pack, on the course map: pointing at the lesson's name, its pack peeks up from behind the name's centre
// (never below the name's bottom edge); pressed, the cover window opens. There the teacher picks the cover (pictures
// only, no words) and tears the pack open in Preview, as a student would.

export const packInfoOf = (l: Lesson, week: string): PackInfo => ({
  eyebrow: week.split(" · ")[0] || "Lesson",
  title: l.title,
  count: l.modules.filter((m) => m.type !== "group").length,
  tints: l.modules.filter((m) => m.type !== "group").map((m) => suitOfCard(m).tint),
  cover: l.pack,
});

const PEEK = { w: 54, h: 76 };
/** Behind a lesson's name: its pack, up when the name is pointed at. `h` is the name's height. */
export function PackPeek({ info, h, onOpen }: { info: PackInfo; h: number; onOpen: () => void }) {
  return (
    <span className="lp-peek" style={{ height: h + 52 }} aria-hidden="false">
      <button type="button" className="lp-peek-in" aria-label={`Pack for ${info.title}`} title="Pack"
        onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onOpen(); }}>
        <PackArt info={info} size={PEEK} />
      </button>
    </span>
  );
}

/** The cover window: covers on the left (just the packs), Preview on the right. */
export function PackCoverWindow({ lesson, info, onPick, onClose }: { lesson: Lesson; info: PackInfo; onPick: (cover: string | undefined) => void; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);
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
        <div className="grid min-h-0 flex-1 grid-cols-[1fr_400px]">
          <div className="grid content-start gap-x-2 gap-y-3 overflow-auto p-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))" }}>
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
          <div className="flex min-h-0 flex-col border-l border-line p-5">
            <div className="text-[12px] font-semibold text-ink-3">Preview</div>
            <div className="mt-2.5 flex-1 overflow-hidden rounded-[14px]" style={{ background: "radial-gradient(120% 80% at 50% 35%, #f8f7f3, #eeece6)" }}>
              <PackPreview info={info} faces={faces} box={{ w: 358, h: 500 }} />
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
