"use client";
// zoom-safe: the tray is placed in its own page pixels; CopyWires and TrayGhost are drawn into <body> (not zoomed), where
// screen rects are right as they are. (See lib/zoom.ts.)
import { Fragment, useEffect, useLayoutEffect, useRef } from "react";
import { reorderItem, type CopyItem, type CopyLink } from "@/lib/copytree";
import { MiniFace } from "./MiniCard";
import { pathColor } from "@/lib/ui";
import { zoomOf } from "@/lib/zoom";
import type { Module } from "@/lib/types";

// The map's card size (CourseMap's W and CARD_H) and the room around the cards here.
export const TRAY_W = 230, TRAY_H = 322;
const PAD = 30, GAP = 48, ROW_GAP = 84, FAN = 64;

/** How long the holding area takes to scroll to copies added while it's open (they set off once it's there). */
export const SCROLL_MS = 340;
/** Room for a group's name over it, when the holding area holds more than one. */
const HEAD = 64;

/**
 * Where each copy sits in the holding area, in the map's own units: the card on top, what it deals in rows below it.
 * A card duplicated while it's open is a group of its own, under the others, with its name over it (`heads`).
 */
export function trayLayout(items: CopyItem[], cards: Module[] = []) {
  const byGroup: CopyItem[][][] = [];
  for (const it of items) ((byGroup[it.group ?? 0] ??= [])[it.depth] ??= []).push(it);
  const groups = byGroup.map((rows, g) => ({ g, rows: rows.filter(Boolean) })).filter((x) => x.rows.length);
  const many = groups.length > 1;
  const widest = Math.max(1, ...groups.flatMap((x) => x.rows.map((r) => r.length)));
  const width = PAD * 2 + widest * TRAY_W + (widest - 1) * GAP;
  const at = new Map<string, { x: number; y: number }>(), heads: { group: number; y: number }[] = [];
  let y = 0;
  for (const { g, rows } of groups) {
    if (many) { heads.push({ group: g, y: y + PAD * 0.6 }); y += HEAD; }
    // (A bundle's cards fan out above it: the top row needs that room above it when there's a bundle in it.)
    const top = y + PAD + (rows[0]?.some((it) => cards.find((c) => c.id === it.id)?.type === "group") ? FAN : 0);
    rows.forEach((r, d) => {
      const rowW = r.length * TRAY_W + (r.length - 1) * GAP, x0 = (width - rowW) / 2;
      r.forEach((it, i) => at.set(it.id, { x: x0 + i * (TRAY_W + GAP), y: top + d * (TRAY_H + ROW_GAP) }));
    });
    y = top + rows.length * TRAY_H + (rows.length - 1) * ROW_GAP + PAD;
  }
  return { at, heads, width, height: Math.max(y, PAD * 2) };
}

/** The ↩ button in a place left in the holding area: its icon only, its name under it on hover. */
function BackButton({ label, onClick, fs }: { label: string; onClick: () => void; fs: (px: number) => number }) {
  return (
    <button onClick={onClick} onPointerDown={(e) => e.stopPropagation()} aria-label={label} className="copy-callback press relative grid place-items-center rounded-xl text-ink-3 transition-colors hover:bg-ink/[0.07] hover:text-ink"
      style={{ width: fs(32), height: fs(32), marginTop: fs(4) }}>
      <svg width={fs(17)} height={fs(17)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
      <span className="copy-tip pointer-events-none absolute left-1/2 top-full whitespace-nowrap rounded-[7px] bg-ink font-medium text-white" style={{ fontSize: fs(11.5), padding: `${fs(3)}px ${fs(8)}px`, marginTop: fs(6) }}>{label}</span>
    </button>
  );
}

/**
 * The holding area, on the map's left while a card is being duplicated with the cards it leads to: the copies, at the
 * map's size, waiting to be dragged into lessons. They can be reordered along their row, held (they wiggle, with a
 * delete and a bundle button, as on the map), bundled and deleted here. A copy put in a lesson, deleted or bundled leaves
 * a dashed place saying so (its lesson's name to go there, or what it's bundled with) and a ↩ button to undo that.
 */
export function CopyTray({ arriving = [], slots = [], heads: names = [], focus, widthPx, snapped, backOver, face, items, cards, placedIn, where, zoom, title, fill, grabbing, onGrab, onCallBack, onGo, onStop, jiggle, gather, order, onto, onRemove, onRestore, onGather, onDone, onDuplicate }: {
  arriving?: string[]; slots?: string[]; heads?: string[]; focus?: { at: number; ids: string[] }; widthPx?: number | null; snapped: string | null; backOver: string | null; face: (m: Module) => React.ReactNode; items: CopyItem[]; cards: Module[]; placedIn: Map<string, string>; where: (lessonId: string) => string; zoom: number; title: string; fill: number | null;
  grabbing: string | null; onGrab: (e: React.PointerEvent, id: string) => void; onCallBack: (id: string) => void; onGo: (lessonId: string, id: string) => void; onStop: () => void;
  jiggle: boolean; gather: string | null; order: { id: string; before: string | null } | null; onto: string | null;
  onRemove: (id: string) => void; onRestore: (id: string) => void; onGather: (id: string) => void; onDone: () => void; onDuplicate: (id: string) => void;
}) {
  // (While a copy is dragged along its row, the others make room for it where it would go.)
  const shown = order ? reorderItem({ items }, order.id, order.before).items : items;
  const { at, heads, width, height } = trayLayout(shown, cards);
  const live = items.filter((x) => !x.gone);
  const left = live.filter((x) => !placedIn.has(x.id)).length;
  const fs = (px: number) => px / zoom;
  const trayWidth = widthPx ? widthPx : `clamp(250px, ${Math.round(width * zoom + 2)}px, 42vw)`;
  // It opens like a drawer from the map's left, pushing the map aside (and again when Undo brings it back).
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    // (As long, and on the same curve, as the copies flying into it: they arrive together. FlyCard. It opens to whatever
    // width it has as it goes, not the width it had at first: the map zooms to fit the copies meanwhile, and its width
    // follows the zoom.)
    el.animate([{ width: "0px", opacity: 0.4 }, { opacity: 1 }], { duration: 620, easing: "cubic-bezier(0.45, 0, 0.18, 1)" });
    // Closing (every copy placed, or Stop copying): it shuts the same way, a picture of it as it was, as the map moves
    // back into the room.
    return () => {
      const r = el.getBoundingClientRect(), k = zoomOf(el);
      if (!r.width || !el.isConnected) return;
      const ghost = el.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-copy-tray");
      ghost.querySelectorAll("[data-tray-card], [data-tray-slot], [data-tray-body], [data-tray-head], [data-tray-place], [data-tray-port]").forEach((n) => ["data-tray-card", "data-tray-slot", "data-tray-body", "data-tray-head", "data-tray-place", "data-tray-port"].forEach((a) => n.removeAttribute(a)));
      const inner = ghost.querySelector<HTMLElement>(".tree-canvas"), scroll = el.querySelector<HTMLElement>(".tree-canvas");
      Object.assign(ghost.style, { position: "fixed", left: `${r.left / k}px`, top: `${r.top / k}px`, width: `${r.width / k}px`, height: `${r.height / k}px`, margin: "0", zIndex: "20", pointerEvents: "none", zoom: String(k) });
      document.body.append(ghost);
      if (inner && scroll) { inner.scrollTop = scroll.scrollTop; inner.scrollLeft = scroll.scrollLeft; }
      ghost.animate([{ width: `${r.width / k}px`, opacity: 1 }, { width: "0px", opacity: 0.4 }], { duration: 620, easing: "cubic-bezier(0.45, 0, 0.18, 1)", fill: "forwards" }).onfinish = () => ghost.remove();
      setTimeout(() => ghost.remove(), 900);
    };
  }, []);
  // Cards added while it's open: it scrolls to them (their group's name at the top, if it all fits).
  const body = useRef<HTMLDivElement>(null);
  const now = useRef({ at, heads, zoom, items });
  useEffect(() => { now.current = { at, heads, zoom, items }; });
  useEffect(() => {
    const el = body.current, { at, heads, zoom, items } = now.current;
    if (!focus || !el) return;
    const ps = focus.ids.map((id) => at.get(id)).filter((p): p is { x: number; y: number } => !!p);
    if (!ps.length) return;
    const g = items.find((x) => x.id === focus.ids[0])?.group ?? 0, head = heads.find((h) => h.group === g);
    const top = Math.min(head ? head.y - 12 : Infinity, ...ps.map((p) => p.y - 24)) * zoom;
    const bottom = Math.max(...ps.map((p) => p.y + TRAY_H + 24)) * zoom;
    const x = (Math.min(...ps.map((p) => p.x)) + Math.max(...ps.map((p) => p.x + TRAY_W))) / 2 * zoom;
    // (There at once, and what's in it glides from where it was: the same in every browser, and done by the time the
    // copies set off for their places, which they measure then. SCROLL_MS)
    const x0 = el.scrollLeft, y0 = el.scrollTop;
    el.scrollTo({ top: bottom - top > el.clientHeight ? top : Math.max(0, top - (el.clientHeight - (bottom - top)) / 3), ...(el.clientWidth ? { left: Math.max(0, x - el.clientWidth / 2) } : {}) });
    const dx = el.scrollLeft - x0, dy = el.scrollTop - y0, inner = el.firstElementChild as HTMLElement | null;
    if (inner && (dx || dy) && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
      inner.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: SCROLL_MS, easing: "cubic-bezier(0.45, 0, 0.18, 1)" });
  }, [focus?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const titleOf = (id: string) => cards.find((c) => c.id === id)?.title || "Untitled card";
  const gatherTitle = gather ? (cards.find((c) => c.id === gather)?.type === "group" ? titleOf(items.find((x) => x.id === gather)?.was?.id ?? gather) : titleOf(gather)) : "";
  const place = (it: CopyItem, p: { x: number; y: number }, hot: boolean, body: React.ReactNode) => (
    <div key={it.id} data-tray-slot={it.id} data-depth={`${it.group ?? 0}:${it.depth}`} data-tray-place={placedIn.has(it.id) ? it.id : undefined}
      className={`absolute flex flex-col items-center justify-center rounded-[18px] border-dashed text-center text-ink-3 transition-[left,top,background-color,border-color] duration-200 ${hot ? "bg-[#eef0fb]" : ""}`}
      style={{ left: p.x, top: p.y, width: TRAY_W, height: TRAY_H, borderWidth: fs(1.5), borderColor: hot ? "#4b56a8" : "#cfcdc5", gap: fs(6), padding: fs(8) }}>{body}</div>
  );
  return (
    <aside ref={box} aria-label="Copies to place" data-copy-tray
      className="copy-tray relative flex flex-none select-none flex-col overflow-hidden rounded-2xl border border-line bg-white h-[calc(100dvh-11.75rem)] sm:h-[calc(100dvh-9.5rem)] min-h-[30rem]"
      style={{ width: trayWidth, height: fill ?? undefined }}>
      {/* (Laid out at its full width while it opens and closes, which only shows more or less of it: nothing in it
          reflows, and a copy flying in finds its place where it will stay.) */}
      <div className="flex min-h-0 flex-1 flex-col" style={{ minWidth: trayWidth }}>
      <div className="flex flex-none items-center gap-2 border-b border-line px-3 py-2.5">
        <div className="min-w-0 flex-1">
          {/* (Narrow, it wraps rather than cutting the name off.) */}
          <div className="line-clamp-2 break-words text-[13px] font-semibold leading-snug text-ink">{gather ? `Bundling with “${gatherTitle}”` : names.length > 1 ? `Copies of ${names.length} cards` : `Copy of “${title || "Untitled card"}”`}</div>
          <div className="text-[11.5px] leading-snug text-ink-3">{gather ? "Tap other copies to put them in the bundle" : jiggle ? "Delete, bundle or duplicate a copy" : `${left} of ${live.length} to place · drag them into a lesson`}</div>
        </div>
        {jiggle || gather
          ? <button onClick={onDone} className="btn btn-dark press h-8 flex-none px-4 text-[12.5px]">Done</button>
          : <button onClick={onStop} className="btn btn-ghost press h-8 flex-none px-3 text-[12.5px] hover:!text-bad">Stop copying</button>}
      </div>
      <div ref={body} data-tray-body className="tree-canvas relative min-h-0 flex-1 overflow-auto bg-canvas" style={{ backgroundSize: `${22 * zoom}px ${22 * zoom}px` }}
        onPointerDown={(e) => { if (e.target === e.currentTarget && (jiggle || gather)) onDone(); }}>
        <div className="relative" style={{ width: width * zoom, height: height * zoom }} onPointerDown={(e) => { if (e.target === e.currentTarget && (jiggle || gather)) onDone(); }}>
          <div className="absolute left-0 top-0 origin-top-left" style={{ width, height, transform: `scale(${zoom})` }}>
            {heads.map((h) => (
              <div key={`head-${h.group}`} data-tray-head={h.group} className={`absolute flex items-center font-semibold text-ink-3 ${h.group === heads[heads.length - 1].group && slots.length ? "tray-head-in" : ""}`}
                style={{ left: PAD, right: PAD, top: h.y, fontSize: fs(11.5), gap: fs(8) }}>
                <span className="truncate">{names[h.group] ? `Copy of “${names[h.group]}”` : "Copy"}</span>
                <span className="flex-1 bg-line" style={{ height: fs(1) }} />
              </div>
            ))}
            {/* A place waiting for a copy that's on its way (several added at once: the places show first). */}
            {slots.filter((id) => arriving.includes(id)).map((id) => { const p = at.get(id); return p ? (
              <div key={`slot-${id}`} aria-hidden="true" className="tray-slot-in absolute rounded-[18px] border-dashed" style={{ left: p.x, top: p.y, width: TRAY_W, height: TRAY_H, borderWidth: fs(1.5), borderColor: "#b9b6ad" }} />
            ) : null; })}
            {shown.map((it) => {
              const p = at.get(it.id)!, m = cards.find((c) => c.id === it.id);
              const lesson = placedIn.get(it.id);
              if (lesson) return place(it, p, backOver === it.id, <>
                <span style={{ fontSize: fs(11.5) }}>In</span>
                <button onClick={() => onGo(lesson, it.id)} className="font-semibold text-[#4b56a8] underline-offset-2 hover:underline" style={{ fontSize: fs(12.5), lineHeight: 1.25 }}>{where(lesson)}</button>
                <BackButton label="Call back" onClick={() => onCallBack(it.id)} fs={fs} />
              </>);
              if (it.gone?.why === "removed") return place(it, p, false, <>
                <span style={{ fontSize: fs(12.5) }} className="font-semibold text-ink-2">Removed</span>
                <span style={{ fontSize: fs(11.5), lineHeight: 1.25 }} className="line-clamp-2 px-2">“{titleOf(it.id)}”</span>
                <BackButton label="Bring back" onClick={() => onRestore(it.id)} fs={fs} />
              </>);
              if (it.gone?.why === "bundled") {
                const g = items.find((x) => x.id === (it.gone as { into: string }).into);
                const other = g?.was ? titleOf(g.was.id) : titleOf(g?.id ?? "");
                return place(it, p, false, <>
                  <span style={{ fontSize: fs(11.5) }}>Bundled with</span>
                  <span style={{ fontSize: fs(12.5), lineHeight: 1.25 }} className="line-clamp-2 px-2 font-semibold text-ink-2">“{other}”</span>
                  <BackButton label="Take it out" onClick={() => onRestore(it.id)} fs={fs} />
                </>);
              }
              // A bundle: its cards fanned out of the top of it, behind it, as on the map.
              const fan = m?.type === "group" ? it.members.map((id) => cards.find((c) => c.id === id)).filter((c): c is Module => !!c && c.type !== "group").slice(0, 3) : [];
              const hot = onto === it.id || gather === it.id;
              return m ? (
                <Fragment key={it.id}>
                {fan.map((c, i) => {
                  const turn = (i - (fan.length - 1) / 2) * 8;
                  return <div key={c.id} aria-hidden="true" className={`pointer-events-none absolute origin-bottom overflow-hidden rounded-[18px] shadow-[0_8px_20px_-12px_rgba(20,20,18,0.4)] transition-[left,top,opacity] duration-200 ${grabbing === it.id ? "opacity-30" : ""} ${arriving.includes(it.id) ? "invisible" : ""}`}
                    style={{ left: p.x + TRAY_W * 0.07 + turn * 2.2, top: p.y - FAN, width: TRAY_W * 0.86, height: TRAY_H * 0.86, transform: `rotate(${turn}deg)` }}><div className="origin-top-left" style={{ width: TRAY_W, height: TRAY_H, transform: "scale(0.86)" }}>{face(c)}</div></div>;
                })}
                <div data-tray-card={it.id} data-tray-slot={it.id} data-depth={`${it.group ?? 0}:${it.depth}`} onPointerDown={(e) => onGrab(e, it.id)}
                  className={`absolute cursor-grab touch-none rounded-[18px] ${snapped === it.id ? "tray-snap" : ""} ${jiggle && grabbing !== it.id ? "animate-[wiggle_0.28s_ease-in-out_infinite_alternate]" : ""} shadow-[0_1px_1px_rgba(20,20,18,0.04),0_2px_6px_-2px_rgba(20,20,18,0.06),0_14px_32px_-18px_rgba(20,20,18,0.38)] transition-[left,top,opacity,box-shadow] duration-200 active:cursor-grabbing ${grabbing === it.id ? "opacity-30" : ""} ${arriving.includes(it.id) ? "invisible" : ""} ${gather && gather !== it.id ? "cursor-pointer" : ""}`}
                  style={{ left: p.x, top: p.y, width: TRAY_W, height: TRAY_H, ...(hot ? { boxShadow: `0 0 0 ${fs(3)}px #4b56a8, 0 14px 32px -18px rgba(20,20,18,0.38)` } : {}) }}>
                  {face(m)}
                  {jiggle && (
                    <>
                      <button onClick={(e) => { e.stopPropagation(); onRemove(it.id); }} onPointerDown={(e) => e.stopPropagation()} aria-label={`Delete ${m.title || "this copy"}`}
                        className="pop absolute z-30 flex items-center justify-center rounded-full border-white bg-[#6f6f6c] text-white shadow-md hover:bg-bad"
                        style={{ left: -fs(10), top: -fs(10), width: fs(28), height: fs(28), borderWidth: fs(2) }}>
                        <span className="block rounded-full bg-white" style={{ height: fs(2.5), width: fs(12) }} />
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); onGather(it.id); }} onPointerDown={(e) => e.stopPropagation()} aria-label={m.type === "group" ? `Add to ${m.title || "this bundle"}` : `Bundle ${m.title || "this copy"} with other copies`}
                        className="pop absolute z-30 flex items-center justify-center rounded-full border-white bg-[#4b56a8] text-white shadow-md hover:bg-[#3c4690]"
                        style={{ right: -fs(10), top: -fs(10), width: fs(28), height: fs(28), borderWidth: fs(2) }}>
                        <svg width={fs(13)} height={fs(13)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></svg>
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); onDuplicate(it.id); }} onPointerDown={(e) => e.stopPropagation()} aria-label={`Duplicate ${m.title || "this copy"}`}
                        className="pop absolute z-30 flex items-center justify-center rounded-full border-white bg-[#2f7b78] text-white shadow-md hover:bg-[#256663]"
                        style={{ right: -fs(10), bottom: -fs(10), width: fs(28), height: fs(28), borderWidth: fs(2) }}>
                        <svg width={fs(13)} height={fs(13)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="12.5" height="12.5" rx="2.5" /><path d="M15.5 8.5V5.5a2.5 2.5 0 0 0-2.5-2.5H5.5A2.5 2.5 0 0 0 3 5.5V13a2.5 2.5 0 0 0 2.5 2.5h3" /></svg>
                      </button>
                    </>
                  )}
                </div>
                </Fragment>
              ) : null;
            })}
          </div>
        </div>
      </div>
      </div>
    </aside>
  );
}

/** A copy being dragged out of the holding area: its face at the map's size, under the pointer. Drawn into <body>. */
export function TrayGhost({ face, m, x, y, scale, glide, delay = 0, slow = false }: { face: (m: Module) => React.ReactNode; m: Module; x: number; y: number; scale: number; glide?: boolean; delay?: number; slow?: boolean }) {
  // (glide: going into its place in the holding area, with a little overshoot, and straightening up.)
  return (
    <div className="pointer-events-none fixed left-0 top-0 z-[75]" style={{ transform: `translate(${x}px, ${y}px)`, transition: glide ? `transform ${slow ? 0.52 : 0.26}s cubic-bezier(0.3, 1.25, 0.5, 1) ${delay}ms` : undefined }}>
      <div className="origin-top-left" style={{ transform: `scale(${scale}) rotate(${glide || slow ? 0 : -2.5}deg)`, transition: glide ? `transform ${slow ? 0.52 : 0.26}s cubic-bezier(0.3, 1.25, 0.5, 1) ${delay}ms` : undefined }}>
        <div className="rounded-[18px] shadow-[0_30px_50px_-20px_rgba(20,20,18,0.55)]" style={{ width: TRAY_W, height: TRAY_H }}>
          {face(m)}
        </div>
      </div>
    </div>
  );
}

/**
 * A copy flying into its place in the holding area as it opens: from where the Duplicate box's picture showed it (or
 * where it was on the map), to its place. One element, moved and grown in one movement (no overshoot); on its way the
 * small face it started as (`mini`, the box's picture) fades into the face it lands as, so it begins and ends looking
 * exactly like what's there. Drawn into <body>; `onDone` when it's landed (the real card shows then, in the same place).
 */
export function FlyCard({ m, face, from, to, delay = 0, mini = false, arc = false, onDone }: {
  m: Module; face: (m: Module) => React.ReactNode; from: { x: number; y: number; w: number }; to: string; delay?: number; mini?: boolean; arc?: boolean; onDone: () => void;
}) {
  const el = useRef<HTMLDivElement>(null), small = useRef<HTMLDivElement>(null), big = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useLayoutEffect(() => {
    const box = el.current;
    if (!box) return;
    let gone = false;
    const s0 = from.w / TRAY_W;
    const start = `translate(${from.x}px, ${from.y}px) scale(${s0})`;
    box.style.transform = start;
    // (A moment for the holding area to be there, so its place can be measured.)
    const t = setTimeout(() => {
      const card = document.querySelector(`[data-tray-card="${CSS.escape(to)}"]`), r = card?.getBoundingClientRect();
      // (Where it will be: if the holding area is still gliding to it (scrolled to new copies), less that glide.)
      const inner = card?.closest("[data-tray-body]")?.firstElementChild, off = inner ? new DOMMatrixReadOnly(getComputedStyle(inner).transform) : null;
      const slot = r && { left: r.left - (off?.e ?? 0), top: r.top - (off?.f ?? 0), width: r.width };
      if (!slot || gone || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { done.current(); return; }
      const end = `translate(${slot.left}px, ${slot.top}px) scale(${slot.width / TRAY_W})${arc ? " rotate(0deg)" : ""}`;
      // (Eased in as well as out: it sets off gently from where it was, not at full speed in its first frame.)
      const ease = "cubic-bezier(0.45, 0, 0.18, 1)", dur = 620;
      // (arc: from a card on the map, it rises a little on its way, as if lifted off the table: halfway, a bit higher, so
      // both halves are as long and it keeps an even pace through the middle.)
      const mid = arc ? [{ transform: `translate(${(from.x + slot.left) / 2}px, ${(from.y + slot.top) / 2 - 48}px) scale(${(s0 + slot.width / TRAY_W) / 2 * 1.04}) rotate(-4deg)`, offset: 0.5 }] : [];
      const a = box.animate([{ transform: arc ? `${start} rotate(0deg)` : start }, ...mid, { transform: end }], { duration: dur, easing: ease, fill: "both" });
      box.animate([{ boxShadow: "0 1px 2px rgba(20,20,18,0.06)" }, { boxShadow: "0 30px 50px -22px rgba(20,20,18,0.5)", offset: 0.5 }, { boxShadow: "0 1px 2px rgba(20,20,18,0.06)" }], { duration: dur, fill: "both" });
      if (mini) {
        small.current?.animate([{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], { duration: dur, fill: "both" });
        big.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.12 }, { opacity: 1, offset: 0.55 }, { opacity: 1 }], { duration: dur, fill: "both" });
      }
      // Landed: the real card shows in the same place, the same frame. (A timer too, in case the finish never comes:
      // a page that isn't drawing doesn't send it.)
      let landed = false;
      const land = () => { if (!landed && !gone) { landed = true; done.current(); } };
      a.onfinish = land;
      fallback = setTimeout(land, dur + 150);
    }, 30 + delay);
    let fallback = 0 as unknown as ReturnType<typeof setTimeout>;
    return () => { gone = true; clearTimeout(t); clearTimeout(fallback); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={el} className="pointer-events-none fixed left-0 top-0 z-[75] origin-top-left overflow-hidden rounded-[18px] bg-white" style={{ width: TRAY_W, height: TRAY_H, willChange: "transform" }}>
      <div ref={big} className="absolute inset-0" style={mini ? { opacity: 0 } : undefined}>{face(m)}</div>
      {mini && (
        // The box's picture, stretched to the card's size: MiniFace is drawn 92 × 128.
        <div ref={small} className="absolute left-0 top-0 origin-top-left" style={{ width: 92, height: 128, transform: `scale(${TRAY_W / 92}, ${TRAY_H / 128})` }}><MiniFace m={m} /></div>
      )}
    </div>
  );
}

/** A line through these points, its corners rounded. */
function rounded(pts: [number, number][], r: number): string {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1], [x, y] = pts[i], [x1, y1] = pts[i + 1];
    const a = Math.min(r, Math.hypot(x - x0, y - y0) / 2), b = Math.min(r, Math.hypot(x1 - x, y1 - y) / 2);
    const ux = Math.sign(x - x0), uy = Math.sign(y - y0), vx = Math.sign(x1 - x), vy = Math.sign(y1 - y);
    d += ` L${x - ux * a} ${y - uy * a} Q${x} ${y} ${x + vx * b} ${y + vy * b}`;
  }
  const [xe, ye] = pts[pts.length - 1];
  return `${d} L${xe} ${ye}`;
}

/**
 * The lines from a copy's answers to the copies they deal, while either end is still in the holding area (the map draws
 * the ones between placed copies itself): out of the answer's diamond, into the diamond on top of the card it deals,
 * in that answer's colour, as on the map. Drawn over the page into <body>, from where things are on the screen, each
 * frame: the map scrolls and zooms under them. Dashed where a line crosses from the holding area to the map.
 */
export function CopyWires({ links, placed, zoom, mapPort }: { links: CopyLink[]; placed: Map<string, string>; zoom: number; mapPort: (from: string, q: string, option: number) => { x: number; y: number } | null }) {
  const svg = useRef<SVGSVGElement>(null);
  const now = useRef({ links, placed, zoom, mapPort });
  useEffect(() => { now.current = { links, placed, zoom, mapPort }; });
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const el = svg.current, tray = document.querySelector("[data-copy-tray]"), map = document.querySelector<HTMLElement>('[aria-label="Course map"]');
      if (!el || !tray || !map) return;
      const { links, placed, zoom, mapPort } = now.current;
      const t = tray.getBoundingClientRect(), m = map.getBoundingClientRect();
      const body = tray.querySelector("[data-tray-body]")?.getBoundingClientRect() ?? t;
      const card = (id: string) => (placed.has(id) ? map.querySelector(`[data-node="${CSS.escape(id)}"]`) : tray.querySelector(`[data-tray-card="${CSS.escape(id)}"]`))?.getBoundingClientRect();
      const w = Math.max(1.4, 3 * zoom);
      let d = "", inner = "";
      for (const l of links) {
        if (placed.has(l.a) && placed.has(l.b)) continue;
        // From: the answer's diamond (on the map, where the map puts it); else the side of the card.
        let p1: { x: number; y: number } | null = null;
        if (placed.has(l.a)) p1 = mapPort(l.from, l.q, l.option);
        else { const r = tray.querySelector(`[data-tray-port="${CSS.escape(`${l.from}|${l.q}|${l.option}`)}"]`)?.getBoundingClientRect(); if (r) p1 = { x: r.right, y: r.top + r.height / 2 }; }
        if (!p1) { const r = card(l.a); if (r) p1 = { x: r.right, y: r.top + r.height / 2 }; }
        const rb = card(l.b);
        if (!p1 || !rb) continue;
        // As the map draws them: out to the right of the diamond, down, across above the card it deals, and into its top.
        const x2 = rb.left + rb.width / 2, y2 = rb.top + Math.max(2, 4 * zoom), out = p1.x + Math.max(10, 22 * zoom) + l.option * Math.max(3, 6 * zoom);
        const across = Math.max(p1.y + 12, y2 - Math.max(14, 34 * zoom) - l.option * Math.max(3, 6 * zoom));
        const path = rounded([[p1.x, p1.y], [out, p1.y], [out, across], [x2, across], [x2, y2]], Math.max(4, 12 * zoom));
        const cross = placed.has(l.a) !== placed.has(l.b), color = pathColor(l.option);
        const line = `<path d="${path}" fill="none" stroke="${color}" stroke-width="${w}" ${cross ? `stroke-dasharray="${w * 3} ${w * 2.4}"` : ""} stroke-linecap="round"/>`;
        if (cross) d += line; else inner += line;
      }
      const top = Math.max(t.top, m.top), bottom = Math.min(t.bottom, m.bottom);
      el.innerHTML = `<defs><clipPath id="copy-clip"><rect x="${t.left}" y="${top}" width="${Math.max(0, m.right - t.left)}" height="${Math.max(0, bottom - top)}"/></clipPath><clipPath id="copy-in"><rect x="${body.left}" y="${body.top}" width="${body.width}" height="${body.height}"/></clipPath></defs><g clip-path="url(#copy-clip)">${d}</g><g clip-path="url(#copy-in)">${inner}</g>`;
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);
  return <svg ref={svg} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[25] h-full w-full" />;
}
