"use client";
// zoom-safe: drawn into <body> (not zoomed), centred with CSS; it measures nothing. (See lib/zoom.ts.)
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MiniFace } from "./MiniCard";
import type { Module } from "@/lib/types";

/** A card face as on the map, small (92 × 128 is MiniFace's own size, scaled by `k`). */
function Face({ m, k }: { m: Module; k: number }) {
  return (
    <span className="block flex-none" style={{ width: 92 * k, height: 128 * k }}>
      <span className="block origin-top-left rounded-[9px] shadow-[0_1px_2px_rgba(20,20,18,0.06),0_8px_18px_-10px_rgba(20,20,18,0.45)]" style={{ width: 92, height: 128, transform: `scale(${k})` }}>
        <MiniFace m={m} />
      </span>
    </span>
  );
}

/** One card in the tree picture: a card, how deep, what deals it, and (a bundle) the cards in it. */
export interface TreeCard { m: Module; depth: number; parent: string | null; members: Module[] }

/** A bundle as the map draws it: its cards fanned out of the top of its sleeve, behind it. */
function Bundle({ m, members, k }: { m: Module; members: Module[]; k: number }) {
  const fan = members.slice(0, 3);
  return (
    <span className="relative block flex-none" style={{ width: 92 * k, height: 128 * k }}>
      {fan.map((c, i) => {
        const turn = (i - (fan.length - 1) / 2) * 9;
        return <span key={c.id} className="absolute left-0 top-0 origin-bottom" style={{ transform: `translate(${turn * 0.9 * k}px, ${-26 * k}px) rotate(${turn}deg)` }}><Face m={c} k={k * 0.86} /></span>;
      })}
      <span className="absolute inset-0"><Face m={m} k={k} /></span>
    </span>
  );
}

/** The whole tree as a picture: the card on top, what it deals in rows under it, and so on, with lines between. */
function TreePicture({ tree, w, h }: { tree: TreeCard[]; w: number; h: number }) {
  const rows: TreeCard[][] = [];
  for (const t of tree) (rows[t.depth] ??= []).push(t);
  const GX = 14, GY = 22, FAN = 26, CW = 92, CH = 128;
  const fanned = (r: TreeCard[]) => (r.some((t) => t.m.type === "group") ? FAN : 0);
  const natW = Math.max(...rows.map((r) => r.length * CW + (r.length - 1) * GX));
  const natH = rows.reduce((n, r, i) => n + CH + fanned(r) + (i ? GY : 0), 0);
  const k = Math.min(0.62, w / natW, h / natH);
  const at = new Map<string, { x: number; y: number }>();
  let y = 0;
  rows.forEach((r, i) => {
    y += (i ? GY : 0) + fanned(r);
    const rowW = r.length * CW + (r.length - 1) * GX, x0 = (natW - rowW) / 2;
    r.forEach((t, j) => at.set(t.m.id, { x: (x0 + j * (CW + GX)) * k, y: y * k }));
    y += CH;
  });
  return (
    <span className="relative block" style={{ width: natW * k, height: natH * k }}>
      <svg className="absolute inset-0 overflow-visible" width={natW * k} height={natH * k} aria-hidden="true">
        {tree.filter((t) => t.parent && at.has(t.parent)).map((t) => {
          const a = at.get(t.parent!)!, b = at.get(t.m.id)!, x1 = a.x + (CW * k) / 2, y1 = a.y + CH * k, x2 = b.x + (CW * k) / 2, y2 = b.y - (t.m.type === "group" ? FAN * k * 0.4 : 0), my = (y1 + y2) / 2;
          return <path key={t.m.id} d={`M${x1} ${y1} C ${x1} ${my}, ${x2} ${my}, ${x2} ${y2}`} fill="none" stroke="#7b86d0" strokeWidth={1.6} />;
        })}
      </svg>
      {tree.map((t, i) => { const p = at.get(t.m.id)!; return <span key={t.m.id} data-tree-i={i} className="absolute" style={{ left: p.x, top: p.y }}>{t.m.type === "group" ? <Bundle m={t.m} members={t.members} k={k} /> : <Face m={t.m} k={k} />}</span>; })}
    </span>
  );
}

/**
 * Duplicate, on a card that leads to others: just it, or it with the whole tree under it (then they wait in the map's
 * holding area to be put in lessons). Each choice is a picture of what gets copied, the cards as the map draws them.
 */
export function CopyChoice({ tree, onOne, onTree, onClose }: { tree: TreeCard[]; onOne: () => void; onTree: (from: { x: number; y: number; w: number }[]) => void; onClose: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  // With its cards: the box fades and its picture's cards fly to the holding area (CourseMap flies them from these places).
  const [leaving, setLeaving] = useState(false);
  const pictured = useRef<HTMLSpanElement>(null);
  const goTree = () => {
    const from = tree.map((_, i) => { const r = pictured.current?.querySelector(`[data-tree-i="${i}"]`)?.getBoundingClientRect(); return { x: r?.left ?? 0, y: r?.top ?? 0, w: r?.width ?? 0 }; });
    setLeaving(true);
    onTree(from);
  };
  useEffect(() => {
    first.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);
  const card = tree[0];
  const count = tree.length - 1;
  const words = `With its ${count} card${count === 1 ? "" : "s"}`;
  const tile = "press flex flex-col items-center gap-3 rounded-2xl border-[1.5px] border-line bg-white p-3 pb-3.5 text-[14px] font-semibold text-ink transition-colors hover:border-ink focus-visible:border-ink focus-visible:outline-none";
  const pic = "relative flex h-[270px] w-full items-center justify-center rounded-xl bg-canvas";
  return createPortal(
    <div className={`fixed inset-0 z-[70] flex items-center justify-center p-4 transition-opacity duration-200 ${leaving ? "pointer-events-none opacity-0" : ""}`} role="dialog" aria-modal="true" aria-label={`Duplicate “${card.m.title}”`}>
      <div className="absolute inset-0 bg-ink/30 [animation:fade_.2s]" onClick={onClose} />
      <div className="pop relative w-full max-w-[640px] rounded-[20px] bg-white p-5 shadow-[0_30px_70px_-20px_rgba(20,20,18,0.5)]">
        <h2 className="text-[17px] font-semibold text-ink">Duplicate “{card.m.title || "Untitled card"}”</h2>
        <p className="mt-1 text-[13.5px] text-ink-2">It leads to {count} card{count === 1 ? "" : "s"}. What do you want to copy?</p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <button ref={first} onClick={onOne} className={tile}>
            <span className={pic}>{card.m.type === "group" ? <Bundle m={card.m} members={card.members} k={1} /> : <Face m={card.m} k={1} />}</span>
            Just this card
          </button>
          <button onClick={goTree} className={tile}>
            <span ref={pictured} className={pic} style={leaving ? { visibility: "hidden" } : undefined}><TreePicture tree={tree} w={262} h={250} /></span>
            {words}
          </button>
        </div>
        <div className="mt-4 flex justify-end">
          <button onClick={onClose} className="btn btn-ghost press h-9 px-4 text-[13px]">Cancel</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
