import { cardIconOf } from "@/lib/kinds";
import type { Module } from "@/lib/types";
import { Icon } from "../Icon";
import { googleEmbed } from "@/lib/media";
import { GoogleIcon } from "./GoogleFrame";

/** A card's icon: its kind (what's in it, or how it's answered), the same wherever the card is shown. */
export function CardIcon({ m, size, strokeWidth = 2, className = "" }: { m: Module; size: number; strokeWidth?: number; className?: string }) {
  return <Icon name={cardIconOf(m)} size={size} strokeWidth={strokeWidth} className={className} />;
}

/**
 * What makes a card look like a playing card: a fine frame inside its edge, broken at two opposite corners by the card's
 * icon (the second upside down, as on a real card). The frame is white over the coloured top (its height is `top`) and
 * the card's colour below; a metal, holographic or group card's lower frame is a gradient. Put in a positioned card; it
 * never takes a click. Without a `mark` (a teacher's map, where the coloured top already says what the card is) the frame
 * closes all the way round.
 */
export function CardFrame({ tint, gradient, mark, topMark = true, top, inset = 7, radius = 10, pad = 2, width }: {
  tint: string; gradient?: string;
  /** The corners' icon, if they have one. */
  mark?: React.ReactNode;
  /** False: none in the top left corner. */
  topMark?: boolean;
  /** The coloured top's height, as CSS. */
  top: string;
  inset?: number; radius?: number;
  /** The white round each corner's icon. */
  pad?: number;
  /** How thick the frame is. */
  width?: number;
}) {
  const corner = { color: tint, background: "#fff", padding: pad, borderRadius: pad * 2 + 2 };
  const box = { inset, borderRadius: radius };
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2]">
      <span className="absolute inset-0" style={{ clipPath: `inset(0 0 calc(100% - ${top}) 0)` }}>
        <span className="absolute" style={{ ...box, border: "1px solid rgba(255,255,255,0.6)" }} />
      </span>
      <span className="absolute inset-0" style={{ clipPath: `inset(${top} 0 0 0)` }}>
        <span className={`absolute ${gradient ? "card-frame-gradient" : ""}`} style={{ ...box, ...(gradient ? { padding: width ?? 2, background: gradient } : { border: `${width ?? 1}px solid ${tint}66` }) }} />
      </span>
      {mark && topMark && <span className="absolute flex" style={{ ...corner, left: inset - 2, top: inset - 2 }}>{mark}</span>}
      {mark && <span className="absolute flex rotate-180" style={{ ...corner, right: inset - 2, bottom: inset - 2 }}>{mark}</span>}
    </span>
  );
}

/** A little paper card with the icon printed on it, on the card's coloured top. */
export function IconSheet({ m, tint, h }: { m: Module; tint: string; h: number }) {
  const w = Math.round(h * 0.76);
  // A card that is nothing but one Google file (no words, and no picture or icon the teacher chose): Google's icon for it.
  const google = !m.look?.image && !m.look?.icon && !(m.body ?? "").trim() && m.attachments?.length === 1 && m.attachments[0].kind === "link" ? googleEmbed(m.attachments[0].url) : null;
  return (
    <span aria-hidden="true" className="flex flex-none items-center justify-center bg-[#fffefb]"
      style={{ width: w, height: h, borderRadius: Math.max(3, Math.round(h * 0.08)), color: tint, boxShadow: `0 ${Math.max(1, h * 0.03)}px ${Math.max(2, h * 0.09)}px rgba(20,15,5,0.3)` }}>
      {google ? <GoogleIcon kind={google.kind} size={Math.round(h * 0.37)} /> : <CardIcon m={m} size={Math.round(h * 0.52)} strokeWidth={1.7} />}
    </span>
  );
}
