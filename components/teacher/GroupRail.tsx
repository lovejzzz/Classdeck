"use client";
// zoom-safe: it's in the card editor, drawn into <body> (not zoomed): its popovers are placed from screen rects. (See lib/zoom.ts.)

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Module } from "@/lib/types";
import { plainText } from "@/lib/markdown";
import { suitOfCard } from "@/lib/ui";
import { faceMeta } from "@/lib/kinds";
import { Icon } from "../Icon";

/** The picture a card shows first, if it has one: its own image, a picture in its words, or its art. */
export function firstPicture(m: Module): string | undefined {
  return m.attachments?.find((a) => a.kind === "image")?.url ?? m.body?.match(/!\[[^\]]*\]\(([^)\s]+)/)?.[1] ?? m.look?.image;
}

/** A card drawn as the page students turn to in its bundle: its picture, or its words, small. */
function Page({ m }: { m: Module }) {
  const pic = firstPicture(m);
  const words = plainText(m.body ?? "").replace(/\s+/g, " ").trim();
  const q = m.questions?.[0]?.text;
  const tint = suitOfCard(m).tint;
  if (pic && words.length < 60)
    return (
      <span className="relative block h-full w-full overflow-hidden bg-lane">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={pic} alt="" className="h-full w-full object-cover" draggable={false} />
        <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/55 to-transparent px-1.5 pb-1 pt-3 text-[9.5px] font-semibold text-white">{m.title}</span>
      </span>
    );
  return (
    <span className="flex h-full w-full flex-col overflow-hidden bg-white px-1.5 py-1 text-left">
      <span className="truncate text-[9.5px] font-semibold leading-tight text-ink">{m.title || "Untitled card"}</span>
      <span className="mt-0.5 line-clamp-4 text-[8px] leading-snug text-ink-3">{q || words || faceMeta(m).name}</span>
      <span className="mt-auto h-[2px] w-4 rounded-full" style={{ background: tint }} />
    </span>
  );
}

type Row = { m: Module; parent: string; n?: number; sub?: boolean };

/**
 * A bundle's cards down the side of the editor's Cards tab, as the pages students turn through, in their order. Its name
 * is at the top, with an eye to try it as students will; a page opens that card in this same editor. Drag a page to move
 * it (the others slide out of its way); its ⋯ takes it out of the bundle or deletes it. "Add a card" at the end puts a
 * new one in (any kind, or a saved card).
 */
export function GroupRail({ group, cards, current, onOpen, onReorder, onTakeOut, onDelete, onPreview, picker }: {
  group: Module;
  /** Every card and group in the lesson, to find the bundle's own. */
  cards: Module[];
  current: string;
  onOpen: (id: string) => void;
  onReorder: (groupId: string, ids: string[]) => void;
  onTakeOut: (groupId: string, id: string) => void;
  onDelete?: (id: string) => void;
  /** Try the bundle as students see it. */
  onPreview?: () => void;
  /** What "Add a card" opens: the kinds and saved cards; `into` is the group the new card goes in. */
  picker: (into: string, close: () => void) => React.ReactNode;
}) {
  const byId = new Map(cards.map((c) => [c.id, c]));
  // While a page is dragged, the order it would land in: the pages are drawn in it, and slide there.
  const [moving, setMoving] = useState<{ parent: string; ids: string[] } | null>(null);
  const membersOf = (g: Module) => (moving?.parent === g.id ? moving.ids : g.members ?? []);
  const rows: Row[] = [];
  let n = 0;
  for (const id of membersOf(group)) {
    const c = byId.get(id);
    if (!c) continue;
    if (c.type === "group") {
      rows.push({ m: c, parent: group.id, sub: true });
      for (const sid of membersOf(c)) { const s = byId.get(sid); if (s) rows.push({ m: s, parent: c.id, n: ++n }); }
    } else rows.push({ m: c, parent: group.id, n: ++n });
  }
  // Where a new card goes: the group the open card is in (a group inside this one), or this group.
  const cur = byId.get(current);
  const into = cur?.type === "group" && cur.id !== group.id ? cur.id : rows.find((r) => r.m.id === current)?.parent ?? group.id;
  // A popover beside the rail (fixed: the rail scrolls, and the editor window clips), next to what opened it.
  const [adding, setAdding] = useState<DOMRect | null>(null);
  const [menu, setMenu] = useState<{ id: string; at: DOMRect } | null>(null);
  const beside = (at: DOMRect, h: number): React.CSSProperties => ({ left: at.right + 8, top: Math.max(12, Math.min(at.top, window.innerHeight - h - 12)) });
  const [drag, setDrag] = useState<{ id: string; parent: string } | null>(null);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!adding && !menu) return;
    const off = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest("[data-rail-pop]")) { setAdding(null); setMenu(null); } };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setAdding(null); setMenu(null); } };
    window.addEventListener("pointerdown", off, true);
    window.addEventListener("keydown", esc, true);
    return () => { window.removeEventListener("pointerdown", off, true); window.removeEventListener("keydown", esc, true); };
  }, [adding, menu]);
  // The open card stays in view in a long bundle.
  useEffect(() => { box.current?.querySelector<HTMLElement>("[data-rail-on]")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [current]);

  // Pages that changed places glide from where they were to where they are now (FLIP): while dragging, and as an order
  // saved elsewhere (undo, Olive) comes in.
  const was = useRef(new Map<string, DOMRect>());
  const order = rows.map((r) => r.m.id).join(" ");
  useLayoutEffect(() => {
    const els = box.current?.querySelectorAll<HTMLElement>("[data-rail-item]") ?? [];
    const now = new Map<string, DOMRect>();
    els.forEach((el) => now.set(el.dataset.railItem!, el.getBoundingClientRect()));
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      els.forEach((el) => {
        const a = was.current.get(el.dataset.railItem!), b = now.get(el.dataset.railItem!)!;
        if (!a || (Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1)) return;
        el.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
      });
    was.current = now;
  }, [order]);
  // Scrolling moves every page together: no gliding for that.
  const remember = () => { box.current?.querySelectorAll<HTMLElement>("[data-rail-item]").forEach((el) => was.current.set(el.dataset.railItem!, el.getBoundingClientRect())); };

  // Dragged over another page of the same group: past its middle (the way the pointer is going), the dragged page takes
  // its place and the pages between slide over.
  const over = (e: React.DragEvent, target: Row) => {
    if (!drag || drag.parent !== target.parent) return;
    e.preventDefault();
    if (drag.id === target.m.id) return;
    const p = byId.get(target.parent);
    if (!p) return;
    const ids = moving?.parent === p.id ? moving.ids : p.members ?? [];
    const from = ids.indexOf(drag.id), to = ids.indexOf(target.m.id);
    if (from < 0 || to < 0) return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const across = window.innerWidth < 640;
    const at = across ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    if ((to > from && at < 0.5) || (to < from && at > 0.5)) return;
    const next = ids.filter((x) => x !== drag.id);
    next.splice(to, 0, drag.id);
    setMoving({ parent: p.id, ids: next });
  };
  const end = (keep: boolean) => {
    if (keep && moving && drag) { const p = byId.get(moving.parent); if (p && (p.members ?? []).join() !== moving.ids.join()) onReorder(moving.parent, moving.ids); }
    setDrag(null);
    setMoving(null);
  };

  return (
    <nav ref={box} aria-label={`Cards in ${group.title || "this bundle"}`} data-group-rail onScroll={remember}
      className="flex h-full flex-none gap-3 overflow-x-auto border-b border-line bg-[#fbfbfa] px-3 py-3 sm:w-[156px] sm:flex-col sm:overflow-y-auto sm:overflow-x-visible sm:border-b-0 sm:border-r sm:px-3.5 sm:py-3.5">
      <div className="flex max-w-[11rem] flex-none items-center gap-1 sm:max-w-none">
        <Icon name="layers" size={13} className="flex-none text-ink-3" />
        <span className="min-w-0 flex-1 truncate text-[12px] font-semibold text-ink" title={group.title || "Bundle"}>{group.title || "Bundle"}</span>
        {onPreview && (
          <button onClick={onPreview} aria-label={`Preview ${group.title || "the bundle"} as students see it`} title="Preview as students see it" data-rail-preview
            className="btn btn-quiet press h-7 w-7 flex-none justify-center px-0 text-ink-2 hover:text-ink"><Icon name="eye" size={14} /></button>
        )}
      </div>
      {rows.map((r) => r.sub ? (
        <button key={r.m.id} data-rail-item={r.m.id} onClick={() => onOpen(r.m.id)} data-rail-on={current === r.m.id || undefined}
          className={`press flex flex-none items-center gap-1 truncate rounded-md px-1.5 pt-1 text-left text-[11px] sm:w-full ${current === r.m.id ? "font-semibold text-[#3d68a6]" : "text-ink-3 hover:text-ink"}`}>
          <Icon name="layers" size={11} className="flex-none" /><span className="truncate">{r.m.title || "Bundle"}</span>
        </button>
      ) : (
        <div key={r.m.id} data-rail-item={r.m.id} className="group/page relative flex-none"
          draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; setMenu(null); setDrag({ id: r.m.id, parent: r.parent }); }}
          onDragOver={(e) => over(e, r)}
          onDrop={(e) => { e.preventDefault(); end(true); }}
          onDragEnd={() => end(false)}>
          <span className="pointer-events-none absolute -left-1 top-0 hidden font-mono text-[9.5px] text-ink-3 sm:block" style={{ transform: "translateX(-100%)" }}>{r.n}</span>
          <button onClick={() => onOpen(r.m.id)} data-rail-on={current === r.m.id || undefined} data-rail-page={r.m.id}
            aria-label={`Page ${r.n}: ${r.m.title || "Untitled card"}`} aria-current={current === r.m.id ? "page" : undefined}
            className={`press block h-[66px] w-[104px] overflow-hidden rounded-[7px] transition-[box-shadow,opacity] duration-200 sm:h-[80px] sm:w-[126px] ${current === r.m.id ? "shadow-[0_0_0_2px_#3d68a6]" : "shadow-[0_0_0_1px_#e3e3df] hover:shadow-[0_0_0_1px_#c9c9c4]"} ${drag?.id === r.m.id ? "opacity-35" : ""}`}>
            <Page m={r.m} />
          </button>
          <button onClick={(e) => { const at = e.currentTarget.getBoundingClientRect(); setMenu((x) => (x?.id === r.m.id ? null : { id: r.m.id, at })); }} aria-label={`More for ${r.m.title || "this card"}`} data-rail-pop
            className={`absolute right-1 top-1 h-5 w-5 items-center justify-center rounded-md bg-white/90 text-ink-2 shadow-[0_1px_3px_rgba(0,0,0,0.2)] hover:text-ink ${menu?.id === r.m.id ? "flex" : drag ? "hidden" : "hidden group-hover/page:flex"}`}>
            <Icon name="more" size={12} />
          </button>
          {menu?.id === r.m.id && (
            <div data-rail-pop style={beside(menu.at, 80)} className="fixed z-50 w-44 rounded-xl border border-line bg-white p-1 shadow-[0_14px_30px_-12px_rgba(20,20,18,0.35)]">
              <button onClick={() => { setMenu(null); onTakeOut(r.parent, r.m.id); }} className="press flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[12.5px] hover:bg-lane">Take out of the bundle</button>
              {onDelete && <button onClick={() => { setMenu(null); onDelete(r.m.id); }} className="press flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[12.5px] text-bad hover:bg-bad/[0.06]"><Icon name="trash" size={13} /> Delete</button>}
            </div>
          )}
        </div>
      ))}
      <div className="relative flex-none" data-rail-item="+add">
        <button onClick={(e) => { const at = e.currentTarget.getBoundingClientRect(); setAdding((a) => (a ? null : at)); }} aria-expanded={!!adding} data-rail-pop data-rail-add
          className={`press flex h-[66px] w-[104px] flex-col items-center justify-center gap-0.5 rounded-[7px] border-[1.5px] border-dashed text-[11.5px] sm:h-[80px] sm:w-[126px] ${adding ? "border-[#3d68a6] text-[#3d68a6]" : "border-line-strong text-ink-2 hover:border-ink-3 hover:text-ink"}`}>
          <Icon name="plus" size={15} />Add a card
        </button>
        {adding && (
          <div data-rail-pop style={typeof window !== "undefined" && window.innerWidth >= 640 ? beside(adding, 260) : undefined}
            className="fixed left-3 right-3 top-28 z-50 max-h-[70vh] overflow-y-auto rounded-2xl border border-line bg-white p-3 shadow-[0_18px_40px_-16px_rgba(20,20,18,0.4)] sm:right-auto sm:w-[300px]">
            <p className="mb-2.5 text-[12.5px] text-ink-2">Add a card to {byId.get(into)?.title ? `“${byId.get(into)!.title}”` : "the bundle"}:</p>
            {picker(into, () => setAdding(null))}
          </div>
        )}
      </div>
    </nav>
  );
}
