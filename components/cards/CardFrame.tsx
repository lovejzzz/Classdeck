import { topicOfCard } from "@/lib/topics";
import { faceMeta } from "@/lib/kinds";
import type { Module } from "@/lib/types";
import { Icon } from "../Icon";
import { TOPIC_ART } from "./topicArt";

/** What a card is about, as an icon (lib/topics.ts); a card whose words say nothing we have a drawing for shows its kind. */
export function CardIcon({ m, size, strokeWidth = 2, className = "" }: { m: Module; size: number; strokeWidth?: number; className?: string }) {
  const topic = topicOfCard(m);
  if (!topic || !TOPIC_ART[topic]) return <Icon name={faceMeta(m).icon} size={size} strokeWidth={strokeWidth} className={className} />;
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={`flex-none ${className}`} aria-hidden="true"><path d={TOPIC_ART[topic]} /></svg>;
}

/**
 * What makes a card look like a playing card: a fine frame inside its edge, broken at two opposite corners by the card's
 * icon (the second upside down, as on a real card). The frame is white over the coloured top (its height is `top`) and
 * the card's colour below; a metal, holographic or group card's lower frame is a gradient. Put in a positioned card; it
 * never takes a click.
 */
export function CardFrame({ tint, gradient, mark, top, inset = 7, radius = 10, pad = 2, width }: {
  tint: string; gradient?: string;
  /** The corner's icon. */
  mark: React.ReactNode;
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
      <span className="absolute flex" style={{ ...corner, left: inset - 2, top: inset - 2 }}>{mark}</span>
      <span className="absolute flex rotate-180" style={{ ...corner, right: inset - 2, bottom: inset - 2 }}>{mark}</span>
    </span>
  );
}

/** A little paper card with the icon printed on it, lying a touch crooked on the card's coloured top. */
export function IconSheet({ m, tint, h }: { m: Module; tint: string; h: number }) {
  // The same card always lies the same way.
  let n = 0;
  for (const ch of m.id) n = (n * 31 + ch.charCodeAt(0)) % 997;
  const w = Math.round(h * 0.76);
  return (
    <span aria-hidden="true" className="flex flex-none items-center justify-center bg-[#fffefb]"
      style={{ width: w, height: h, borderRadius: Math.max(3, Math.round(h * 0.08)), color: tint, transform: `rotate(${(n % 11) - 5}deg)`, boxShadow: `0 ${Math.max(1, h * 0.03)}px ${Math.max(2, h * 0.09)}px rgba(20,15,5,0.3)` }}>
      <CardIcon m={m} size={Math.round(h * 0.52)} strokeWidth={1.7} />
    </span>
  );
}
