import { FAMILIES, familyOf, newCard, type CardKind } from "@/lib/kinds";
import { pathColor, suitOfKind } from "@/lib/ui";
import { Diamond, outline } from "../teacher/MapShapes";
import { IconSheet } from "./CardFrame";

/**
 * A kind of card to put down, drawn as it will be on the map: its coloured top with the picture a new card of it gets,
 * its name, and what it can hold. A Question card has its answers' diamonds on its edge. Used where a teacher picks
 * what a new card is.
 */
export function KindCard({ kind, w = 156 }: { kind: CardKind; w?: number }) {
  const suit = suitOfKind(kind);
  const family = FAMILIES.find((f) => f.id === familyOf(kind))!;
  const h = Math.round((w * 7) / 5);
  const question = suit.id === "question";
  const m = { ...newCard(kind), id: `new-${kind}`, title: "" };
  const top = Math.round(h * 0.42);
  const nodes = question ? [top + 46, top + 88] : [];
  const d = outline(w, h, 16, nodes);
  return (
    <span className="relative block text-center" style={{ width: w, height: h, filter: "drop-shadow(0 1px 1px rgba(20,20,18,0.05)) drop-shadow(0 8px 12px rgba(20,20,18,0.13))" }}>
      <span className="absolute inset-0 flex flex-col bg-white" style={{ clipPath: `path("${d}")` }}>
        <span className="flex flex-none items-center justify-center" style={{ height: top, background: suit.tint }}><IconSheet m={m} tint={suit.tint} h={58} /></span>
        <span className="px-2.5 pt-3.5 text-[16px] font-semibold leading-tight text-ink">{family.name}</span>
        <span className={`pt-1.5 text-[12.5px] leading-[1.45] text-ink-3 ${question ? "px-5" : "px-4"}`}>{question ? <>Quizzes, polls,<br />homework,<br />discussions</> : <>Words, pictures,<br />video, links</>}</span>
      </span>
      <svg width={w} height={h} aria-hidden="true" className="absolute inset-0 overflow-visible"><path d={d} fill="none" stroke="#e3e3de" strokeWidth={1} /></svg>
      {nodes.map((y, i) => <span key={y} className="absolute" style={{ left: w, top: y, transform: "translate(-50%, -50%)" }}><Diamond size={12} fill={pathColor(i)} edge={pathColor(i)} /></span>)}
    </span>
  );
}
