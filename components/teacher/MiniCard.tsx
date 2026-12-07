"use client";
import { cardColor, suitOfCard } from "@/lib/ui";
import { faceMeta } from "@/lib/kinds";
import { IconSheet } from "../cards/CardFrame";
import type { Module } from "@/lib/types";

/** A card's face at the size of the cards fanned out of a bundle's sleeve on the map (92 × 128): its colour and
 *  picture, its kind and its title. Fill a box of that size. */
export function MiniFace({ m }: { m: Module }) {
  const suit = suitOfCard(m), group = m.type === "group", tint = group ? "#4b56a8" : suit.tint;
  return (
    <span data-fan-face className="relative block h-full overflow-hidden rounded-[9px] bg-white">
      <span className="flex h-[46px] items-center justify-center" style={{ background: cardColor(m)?.foil ? cardColor(m)!.cover : tint }}><IconSheet m={m} tint={tint} h={32} /></span>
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
