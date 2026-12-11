"use client";

import { useState } from "react";
import { FAMILIES, faceMeta, kindOf, newCard as makeCard, type CardKind } from "@/lib/kinds";
import type { Module } from "@/lib/types";
import type { SavedCard } from "@/lib/store";
import { KindCard } from "../cards/KindCard";
import { CardFace } from "../cards/CardFace";
import { CARD_SIZE } from "@/lib/cards";

/** A saved card as itself, small: its colour, picture and title, as it looks on the map. */
function SavedThumb({ m, w = 40 }: { m: Module; w?: number }) {
  const { w: W, h: H } = CARD_SIZE.deck, k = w / W;
  return (
    <span className="relative block flex-none overflow-hidden rounded-[6px] shadow-[0_2px_6px_-2px_rgba(20,20,18,0.35)]" style={{ width: w, height: Math.round(H * k) }}>
      <span className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: W, height: H, transform: `scale(${k})` }}><CardFace m={m} /></span>
    </span>
  );
}
import { Icon } from "../Icon";

export const NEW_KINDS: CardKind[] = FAMILIES.map((f) => f.start);

/** A fresh copy of one of the teacher's saved cards, ready to put down. It remembers the saved card it came from. */
export const copyOfSaved = (sc: SavedCard): Module => ({ ...structuredClone(sc.module), id: makeCard(kindOf(sc.module as Module), "").id, audience: { kind: "all" }, collected: sc.id } as Module);

/**
 * What a new card can be: Content, Question, or one of the teacher's Saved cards (from Save, in any of their
 * courses). Saved cards open a list in the same place, with a way back. The map's + Card and a card group's
 * "Add a card" both use it, so adding a card is the same everywhere.
 */
export function KindPick({ saved, onKind, onSaved, onForget }: {
  saved: SavedCard[];
  onKind: (t: CardKind) => void;
  onSaved: (sc: SavedCard) => void;
  onForget?: (sc: SavedCard) => void;
}) {
  const [list, setList] = useState(false);
  if (list) return (
    <div>
      <button onClick={() => setList(false)} aria-label="Back" title="Back" className="press flex h-8 w-8 items-center justify-center rounded-lg text-ink-2 hover:bg-lane hover:text-ink">
        <Icon name="chevron" size={14} className="rotate-90" />
      </button>
      {saved.length ? (
        <div className="max-h-72 overflow-y-auto">
          {saved.map((sc) => (
            <div key={sc.id} className="group/saved flex items-center rounded-lg hover:bg-lane">
              <button onClick={() => onSaved(sc)} className="press flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-[12.5px]">
                <SavedThumb m={sc.module as Module} />
                <span className="min-w-0 flex-1 truncate">{sc.name}</span>
                <span className="flex-none text-[11px] text-ink-3">{sc.set ? `${sc.set.kind === "group" ? "Bundle" : "Lesson"} · ${sc.set.modules.filter((m) => m.type !== "group").length} cards` : faceMeta(sc.module as Module).name}</span>
              </button>
              {onForget && <button onClick={() => onForget(sc)} aria-label={`Remove “${sc.name}” from Saved cards`} title="Remove from Saved cards" className="press mr-1 flex h-6 w-6 flex-none items-center justify-center rounded-md text-ink-3 opacity-0 hover:bg-white hover:text-bad focus:opacity-100 group-hover/saved:opacity-100"><Icon name="x" size={11} /></button>}
            </div>
          ))}
        </div>
      ) : (
        <p className="px-2 pb-1.5 pt-0.5 text-[12px] leading-snug text-ink-3">No saved cards yet. Open a card and press the star in its corner; it shows up here in all your courses.</p>
      )}
    </div>
  );
  // The two kinds as two small cards, like the ones they put down; the teacher's saved cards as a stack under them.
  return (
    <div>
      <div className="flex justify-center gap-5">
        {NEW_KINDS.map((t) => (
          <button key={t} data-kind-new={t} onClick={() => onKind(t)} aria-label={`New ${FAMILIES.find((f) => f.start === t)!.name} card`} className="press rounded-[16px] transition-transform hover:-translate-y-1 focus-visible:-translate-y-1">
            <KindCard kind={t} w={150} />
          </button>
        ))}
      </div>
      <button onClick={() => setList(true)} className="press mt-3 flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-lane">
        <span data-saved-fan className="relative h-[44px] w-[44px] flex-none" aria-hidden="true">
          {(saved.length ? saved.slice(0, 3) : [null, null, null]).map((sc, i, all) => (
            sc ? (
              <span key={i} className="absolute top-0" style={{ left: 4 + i * 5, transform: `rotate(${(i - (all.length - 1) / 2) * 7}deg)` }}><SavedThumb m={sc.module as Module} w={30} /></span>
            ) : (
              <span key={i} className="absolute top-0 h-[42px] w-[30px] rounded-[6px] border border-dashed border-line-strong bg-white" style={{ left: 4 + i * 5, transform: `rotate(${(i - (all.length - 1) / 2) * 7}deg)` }} />
            )
          ))}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-medium text-ink">Saved cards</span>
          {saved.length > 0 && <span className="block truncate text-[12px] text-ink-3">{`${saved.length} card${saved.length === 1 ? "" : "s"} you saved, from any course`}</span>}
        </span>
        <Icon name="chevron" size={13} className="-rotate-90 flex-none text-ink-3" />
      </button>
    </div>
  );
}
