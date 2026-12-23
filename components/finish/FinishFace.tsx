"use client";

import type { CSSProperties, ReactNode } from "react";
import { FINISHES, skinPicture, type FinishFace, type FinishKit, type FinishSpec } from "@/lib/finishes";
import type { Module } from "@/lib/types";
import { cardColor } from "@/lib/ui";
import { CardIcon } from "../cards/CardFrame";
import { FAMILY } from "../fonts";
import { LiveFinish } from "./LiveFinish";
import "./finish.css";

/** The card's live finish, if its colour is one. */
/** A steady number from a card for its finish's pattern (saved cards have no id: their title stands in). */
export function seedOf(m: Pick<Module, "id" | "title">): number {
  const k = m.id || m.title || "card";
  return k.length * 7 + k.charCodeAt(k.length - 1);
}

export const finishOf = (id?: string): FinishSpec | undefined => (id ? FINISHES[id] : undefined);
/** A card's live finish and its id, if it wears one. */
export const liveOf = (m: Pick<Module, "look">): { id: string; spec: FinishSpec } | undefined => { const c = cardColor(m); return c?.foil === "live" && FINISHES[c.id] ? { id: c.id, spec: FINISHES[c.id] } : undefined; };

/**
 * Each finish's type, set in the app's own fonts: `base` is the title size the card would otherwise use, and each kit
 * sizes from it (display faces run larger, spaced capitals smaller).
 */
export function kitType(kit: FinishKit, dark: boolean, tint: string, part: "kind" | "title", base: number, own?: FinishFace["type"]): CSSProperties {
  if (own) { const { font, size, ...css } = own[part]; return { ...css, fontFamily: FAMILY[font], fontSize: part === "kind" ? Math.max(7.5, base * size) : base * size } as CSSProperties; }
  const ink = dark ? "#f3efe6" : "#1d1b18", soft = dark ? "rgba(243,239,230,.7)" : tint;
  const K: Record<Exclude<FinishKit, "art">, [CSSProperties, CSSProperties]> = {
    tone: [{ fontFamily: FAMILY.oswald, fontWeight: 700, textTransform: "uppercase", letterSpacing: "-.005em", lineHeight: .98, fontSize: base * 1.45, color: tint },
      { fontFamily: FAMILY.oswald, fontWeight: 500, letterSpacing: ".14em", fontSize: base * .72, color: tint }],
    dichroic: [{ fontFamily: FAMILY.manrope, fontWeight: 300, letterSpacing: "-.01em", fontSize: base * 1.35, backgroundImage: "linear-gradient(100deg, #19c3e6, #e23aa8 35%, #f2b81e 65%, #19c3e6)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" },
      { fontFamily: FAMILY.manrope, fontWeight: 500, letterSpacing: ".3em", fontSize: base * .62, color: soft }],
    glow: [{ fontFamily: FAMILY.cormorant, fontStyle: "italic", fontWeight: 600, fontSize: base * 1.6, color: ink, textShadow: "0 0 14px rgba(170,205,255,.75), 0 0 2px rgba(255,255,255,.6)" },
      { fontFamily: FAMILY.manrope, fontWeight: 500, letterSpacing: ".34em", fontSize: base * .6, color: soft }],
    gallery: [{ fontFamily: FAMILY.fraunces, fontWeight: 600, fontVariationSettings: '"SOFT" 100, "WONK" 0', letterSpacing: "-.01em", fontSize: base * 1.4, color: ink },
      { fontFamily: FAMILY.outfit, fontWeight: 500, letterSpacing: ".3em", fontSize: base * .6, color: soft }],
    sky: [{ fontFamily: FAMILY.cormorant, fontStyle: "italic", fontWeight: 300, lineHeight: 1, fontSize: base * 2, color: ink },
      { fontFamily: FAMILY.cormorant, fontWeight: 600, letterSpacing: ".5em", fontSize: base * .62, color: soft }],
    atelier: [{ fontFamily: FAMILY.instrument, fontStyle: "italic", fontWeight: 400, fontSize: base * 1.6, color: ink },
      { fontFamily: FAMILY.manrope, fontWeight: 500, letterSpacing: ".32em", fontSize: base * .58, color: soft }],
    credits: [{ fontFamily: FAMILY.outfit, fontWeight: 300, textTransform: "uppercase", letterSpacing: ".34em", fontSize: base * .95, color: ink },
      { fontFamily: FAMILY.cormorant, fontStyle: "italic", fontWeight: 600, textTransform: "none", letterSpacing: ".02em", fontSize: base * .95, color: soft }],
    // Holo foils: black ink with a pale halo (it reads on busy colour), near-white with a dark shadow on dark foil.
    holo: [{ fontFamily: FAMILY.inter, fontWeight: 800, letterSpacing: "-.035em", lineHeight: 1, fontSize: base * 1.55, color: dark ? "#f7f4ee" : "#111111",
      textShadow: dark ? "0 1px 2px rgba(0,0,0,.55), 0 0 12px rgba(0,0,0,.45)" : "0 0 1px rgba(255,255,255,.9), 0 0 8px rgba(255,255,255,.7), 0 0 16px rgba(255,255,255,.45)" },
      { fontFamily: FAMILY.inter, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".3em", fontSize: base * .5, color: dark ? "rgba(247,244,238,.9)" : "#111111",
        textShadow: dark ? "0 1px 2px rgba(0,0,0,.6)" : "0 0 6px rgba(255,255,255,.85)",
        borderTop: `1.5px solid ${dark ? "rgba(247,244,238,.7)" : "#111111"}`, paddingTop: ".55em", marginTop: ".5em", width: "100%" }],
    // Printed foil, on plain black.
    holofoil: [{ fontFamily: FAMILY.inter, fontWeight: 800, letterSpacing: "-.035em", lineHeight: 1, fontSize: base * 1.55,
      backgroundImage: "linear-gradient(100deg, #ff9ad5, #8fb3ff 30%, #7ef2d4 55%, #ffe27a 80%, #ff9ad5)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" },
      { fontFamily: FAMILY.inter, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".3em", fontSize: base * .5, color: "rgba(243,239,230,.82)",
        borderTop: "1.5px solid rgba(243,239,230,.55)", paddingTop: ".55em", marginTop: ".5em", width: "100%" }],
    indie: [{ fontFamily: FAMILY.instrument, fontWeight: 400, textTransform: "lowercase", lineHeight: .98, fontSize: base * 1.75, color: ink },
      { fontFamily: FAMILY.outfit, fontWeight: 500, letterSpacing: ".5em", fontSize: base * .55, color: soft }],
  };
  return K[kit === "art" ? "gallery" : kit][part === "title" ? 0 : 1];
}

/** The card's icon as the finish wants it: by itself on the material (two-ink or glassy), or huge in a corner. */
export function FinishIcon({ m, spec, size }: { m: Module; spec: FinishSpec; size: number }) {
  const { icon, kit } = spec.face;
  if (icon === "none") return null;
  if (icon === "huge") return (
    <span aria-hidden="true" className="pointer-events-none absolute -bottom-[14%] -right-[18%] text-white" style={{ filter: "drop-shadow(0 6px 14px rgba(20,20,18,.18))", opacity: .92 }}>
      <CardIcon m={m} size={size * 3.4} strokeWidth={1.4} />
    </span>
  );
  if (kit === "holo" || kit === "holofoil") return (
    <span aria-hidden="true" className="inline-grid" style={kit === "holofoil" ? { color: "#f3efe6", filter: "drop-shadow(-1px 0 0 rgba(255,120,200,.7)) drop-shadow(1px 0 0 rgba(110,200,255,.7))" } : spec.face.dark ? { color: "#f7f4ee", filter: "drop-shadow(0 1px 3px rgba(0,0,0,.6))" } : { color: "#111111", filter: "drop-shadow(0 0 5px rgba(255,255,255,.8))" }}>
      <CardIcon m={m} size={size * 1.5} strokeWidth={1.9} />
    </span>
  );
  if (kit === "art") return (
    <span aria-hidden="true" className="inline-grid" style={{ color: spec.face.type?.icon?.color ?? (spec.face.dark ? "#f7f4ee" : "#1d1b18"), filter: spec.face.type?.icon?.filter }}>
      <CardIcon m={m} size={size * 1.3} strokeWidth={1.7} />
    </span>
  );
  if (kit === "tone") return (
    <span aria-hidden="true" className="relative inline-grid" style={{ color: spec.tint }}>
      <span className="absolute" style={{ transform: "translate(6%, 5%)", color: `color-mix(in srgb, ${spec.tint} 32%, white)` }}><CardIcon m={m} size={size} strokeWidth={2.2} /></span>
      <span className="relative"><CardIcon m={m} size={size} strokeWidth={2.1} /></span>
    </span>
  );
  return (
    <span aria-hidden="true" className="inline-grid text-white" style={{ filter: "drop-shadow(-1px 0 0 rgba(25,195,230,.85)) drop-shadow(1px 0 0 rgba(226,58,168,.85)) drop-shadow(0 0 6px rgba(120,200,255,.5))" }}>
      <CardIcon m={m} size={size} strokeWidth={1.4} />
    </span>
  );
}

/**
 * A card wearing a live finish over the whole of it, with its words and icon placed as the finish says (lib/finishes.ts):
 * at the foot, in the middle, at the top beside a huge icon, or on a slanted band. `words` is the kind and the title (or
 * their inputs, in the editor); `extras` are the pills and footer that sit at the bottom.
 */
export function FinishCard({ id, m, words, extras, iconSize, pick }: { id: string; m: Module; words: ReactNode; extras?: ReactNode; iconSize: number; /** The editor: the icon is pressed to change the picture and icon, as on any card. */ pick?: { open: boolean; onToggle: () => void } }) {
  const spec = FINISHES[id], f = spec.face;
  const place: CSSProperties =
    f.words === "middle" ? { top: 0, bottom: 0, left: "8%", right: "8%", justifyContent: "center" }
      : f.words === "top" ? { top: "max(9%, 36px)", left: "9%", right: "14%" }
        : f.words === "band" ? { bottom: "16%", left: "9%", right: "9%" }
          : { bottom: "12%", left: "8%", right: "8%" };
  return (
    <div data-finish-host data-finish-kit={f.kit} data-finish-dark={f.dark ? "1" : "0"} className="@container relative h-full w-full overflow-hidden rounded-[14px] select-none" style={{ background: spec.base }}>
      <LiveFinish id={id} seed={seedOf(m)} card={m.id} />
      {f.words === "band" && <span aria-hidden="true" className="absolute -left-[12%] -right-[12%] bottom-[10%] h-[34%] -rotate-[8deg] backdrop-blur-[6px]" style={{ background: f.dark ? "rgba(10,10,30,.38)" : "rgba(255,255,255,.55)" }} />}
      {f.icon === "huge" && <FinishIcon m={m} spec={spec} size={iconSize} />}
      {f.icon === "huge" && pick && <button type="button" onClick={pick.onToggle} aria-label="Change the picture" aria-expanded={pick.open} title="Change the picture" className="finish-pick finish-pick-corner absolute bottom-0 right-0 z-[2] h-[40%] w-[48%] rounded-tl-[45%]" />}
      {f.icon === "plain" && (
        <span className="absolute inset-x-0 top-[17%] z-[2] flex justify-center">
          {pick ? <button type="button" onClick={pick.onToggle} aria-label="Change the picture" aria-expanded={pick.open} title="Change the picture" className="finish-pick rounded-[10px] p-1"><FinishIcon m={m} spec={spec} size={iconSize} /></button> : <FinishIcon m={m} spec={spec} size={iconSize} />}
        </span>
      )}
      <div className={`absolute flex ${f.kit === "holo" || f.kit === "holofoil" ? "flex-col-reverse" : "flex-col"} ${f.align === "left" ? "items-start text-left" : "items-center text-center"} ${f.words === "band" ? "-rotate-[8deg]" : ""}`} style={place}>
        {words}
      </div>
      {extras}
    </div>
  );
}

/** A card's coloured top, small and still: a soft foil's picture, or its colour's cover. Null when it wears no foil. */
export const miniCover = (m: { look?: Module["look"] }) => { const c = cardColor(m); return c?.foil ? (c.foil === "metal" ? null : skinPicture(c.id)) ?? c.cover : null; };
