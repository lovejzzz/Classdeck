import { FAMILIES, familyOf, kindMeta, newCard, type CardKind } from "@/lib/kinds";
import { suitOfKind } from "@/lib/ui";
import { CardFrame } from "./CardFrame";
import { KindArt } from "./KindArt";

/**
 * A kind of card to put down, drawn as a small card of its family: its corner, the picture a new card of it gets,
 * its name, and what it can hold. Used where a teacher picks what a new card is.
 */
export function KindCard({ kind, w = 124 }: { kind: CardKind; w?: number }) {
  const suit = suitOfKind(kind);
  const family = FAMILIES.find((f) => f.id === familyOf(kind))!;
  const h = Math.round((w * 7) / 5);
  const question = suit.id === "question";
  return (
    <span className="relative flex flex-col overflow-hidden rounded-[12px] border border-line bg-white text-center shadow-[0_6px_16px_-10px_rgba(0,0,0,0.35)]" style={{ width: w, height: h }}>
      <CardFrame tint={suit.tint} icon={kindMeta(kind).icon} inset={5} radius={9} size={12} />
            <span className="relative mx-3 mt-5 block overflow-hidden rounded-[7px]" style={{ height: Math.round(h * 0.42) }}>
        <KindArt m={{ ...newCard(kind), id: `new-${kind}` }} tint={suit.tint} bare />
      </span>
      <span className="relative px-2.5 pt-1 text-[13.5px] font-semibold leading-tight text-ink">{family.name}</span>
      <span className="relative px-4 pt-1 text-[11px] leading-snug text-ink-3">{question ? "Choose, write, fill in, discuss" : "Words, pictures, video, links"}</span>
    </span>
  );
}
