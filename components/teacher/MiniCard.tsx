"use client";
import { typed } from "../cards/typeStyle";
import { FaceWords } from "../cards/FaceWords";
import { suitOfCard } from "@/lib/ui";
import { faceMeta } from "@/lib/kinds";
import { IconSheet } from "../cards/CardFrame";
import { Art } from "../cards/CardFace";
import { FinishIcon, kitType, liveOf, miniCover } from "../finish/FinishFace";
import { skinPicture } from "@/lib/finishes";
import type { Module } from "@/lib/types";

/** A card's face at the size of the cards fanned out of a bundle's sleeve on the map (92 × 128): its colour and
 *  picture, its kind and its title. Fill a box of that size. */
/** A card that wears a live finish, small: the finish over the whole of it (still), its icon as the finish places it,
 *  and its kind and title in the finish's own type. `base` is the title's size. */
export function MiniFinish({ m, base, icon }: { m: Module; base: number; icon: number }) {
  const live = liveOf(m)!, f = live.spec.face;
  const kind = typed(kitType(f.kit, f.dark, live.spec.tint, "kind", base, f.type), m.look?.type?.kind), title = typed(kitType(f.kit, f.dark, live.spec.tint, "title", base, f.type), m.look?.type?.title);
  return (
    <span className="relative block h-full w-full overflow-hidden" style={{ background: [skinPicture(live.id), live.spec.base].filter(Boolean).join(", ") }}>
      {f.icon === "huge" && <span className="absolute -bottom-[10%] -right-[14%] opacity-90" style={{ color: "#fff" }}><FinishIcon m={m} spec={{ ...live.spec, face: { ...f, icon: "plain" } }} size={icon * 1.6} /></span>}
      {f.icon === "plain" && <span className="absolute inset-x-0 top-[14%] flex justify-center"><FinishIcon m={m} spec={live.spec} size={icon} /></span>}
      <span className={`absolute inset-x-[8%] flex flex-col ${f.words === "top" ? "top-[12%]" : f.words === "middle" ? "top-1/2 -translate-y-1/2" : "bottom-[10%]"} ${f.align === "left" ? "items-start text-left" : "items-center text-center"}`}>
        <span className={`max-w-full truncate ${kind.textTransform ? "" : "uppercase"}`} style={{ ...kind, fontSize: Math.max(5.5, Number(kind.fontSize)) }}><FaceWords text={m.look?.label ?? faceMeta(m).name} t={m.look?.type?.kind} /></span>
        <span className="line-clamp-2 max-w-full leading-[1.05]" style={{ ...title, fontSize: Number(title.fontSize) * Math.max(0.64, Math.min(1, Math.sqrt(16 / Math.max(16, m.title.length)))) }}>{m.title ? <FaceWords text={m.title} t={m.look?.type?.title} /> : "Untitled card"}</span>
      </span>
    </span>
  );
}

export function MiniFace({ m }: { m: Module }) {
  const suit = suitOfCard(m), group = m.type === "group", tint = group ? "#4b56a8" : suit.tint;
  // (A live finish covers the whole card, with its own type: so it does small too.)
  if (!group && liveOf(m)) return <span data-fan-face className="relative block h-full overflow-hidden rounded-[9px]"><MiniFinish m={m} base={8} icon={18} /></span>;
  return (
    <span data-fan-face className="relative block h-full overflow-hidden rounded-[9px] bg-white">
      {/* (Its art window as the card itself has it: its picture or video, or the paper card with its icon, on its colour.) */}
      <span className="relative flex h-[46px] items-center justify-center overflow-hidden" style={{ background: miniCover(m) ?? tint }}>{group ? <IconSheet m={m} tint={tint} h={32} /> : <Art m={m} sheet={30} />}</span>
      <span className="block truncate px-2.5 pt-1 text-center text-[7px] font-semibold uppercase tracking-[0.05em]" style={{ color: tint }}>{group ? `Group · ${m.members?.length ?? 0}` : faceMeta(m).name}</span>
      <span className="block truncate px-2.5 text-center text-[9.5px] font-semibold leading-tight text-ink">{m.title || "Untitled card"}</span>
    </span>
  );
}

/** Olive's face, small: two eyes on her blue. */
export function OliveDot({ size = 18 }: { size?: number }) {
  return (
    <span className="inline-flex flex-none items-center justify-center rounded-full bg-[#4b56a8]" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size * 0.66} height={size * 0.66} viewBox="0 0 24 24"><circle cx="8" cy="11" r="3.2" fill="#fff" /><circle cx="16" cy="11" r="3.2" fill="#fff" /></svg>
    </span>
  );
}
