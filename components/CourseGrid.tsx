"use client";
// zoom-safe: a dragged card's place divides screen distances by the grid's own zoom (its screen width over its layout
// width), worked out where it's used. (See lib/zoom.ts.)

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CARD_SIZE } from "@/lib/cards";
import { reducedMotion } from "@/lib/spring";
import { Icon } from "./Icon";

const { w: W, h: H } = CARD_SIZE.deck;
const GAP = 16;
/** How long a card is held before the cards come loose (a finger already moving them picks one up sooner). */
const HOLD = 450, TOUCH = 160;

/**
 * Courses as cards. Hold one and they come loose, like the apps on a phone: drag them into order, or press × to delete
 * one. Done, Esc or a press anywhere else ends it. From the keyboard: Alt and an arrow moves the card in focus.
 */

export function CourseGrid<T extends { id: string; title: string }>({ items, render, editing, setEditing, onOrder, canDelete, onDelete, children }: {
  items: T[]; render: (c: T) => React.ReactNode; editing: boolean; setEditing: (on: boolean) => void;
  onOrder: (ids: string[]) => void; canDelete?: (c: T) => boolean; onDelete?: (c: T) => void; children?: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const els = useRef(new Map<string, HTMLDivElement>());
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  const live = useRef<{ id: string; order: string[]; gx: number; gy: number; x: number; y: number } | null>(null);
  // Takes down whatever a press in progress is listening to.
  const stop = useRef<(() => void) | null>(null);
  // A press that loosened or moved a card isn't also a click on it.
  const held = useRef(false);
  const order = drag?.order ?? items.map((c) => c.id);
  const shown = [...items].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

  useEffect(() => () => stop.current?.(), []);
  // The jiggle has its own property, so it never fights with moving.
  useEffect(() => {
    if (!editing || reducedMotion()) return;
    const runs = [...els.current.values()].map((el, i) => el.firstElementChild!.animate([{ rotate: "-0.8deg" }, { rotate: "0.8deg" }], { duration: 260, iterations: Infinity, direction: "alternate", easing: "ease-in-out", delay: -(i % 5) * 70 }));
    return () => runs.forEach((a) => a.cancel());
  }, [editing, items.length]);

  // Cards glide to their new places.
  const was = useRef(new Map<string, { x: number; y: number }>());
  const key = shown.map((c) => c.id).join();
  useLayoutEffect(() => {
    for (const [id, el] of els.current) {
      const p = { x: el.offsetLeft, y: el.offsetTop }, o = was.current.get(id);
      was.current.set(id, p);
      if (id === live.current?.id) follow();
      else if (o && (o.x !== p.x || o.y !== p.y) && !reducedMotion()) el.animate([{ translate: `${o.x - p.x}px ${o.y - p.y}px` }, { translate: "0 0" }], { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
    for (const id of [...was.current.keys()]) if (!els.current.has(id)) was.current.delete(id);
  }, [key]);

  /** The card being dragged stays under the pointer, wherever its place in the grid is. */
  function follow() {
    const l = live.current, el = l && els.current.get(l.id), b = box.current, g = b?.getBoundingClientRect();
    if (!l || !el || !b || !g) return;
    // (In the grid's own pixels: the page may be zoomed for bigger text, lib/zoom.ts.)
    const z = g.width / (b.offsetWidth || g.width) || 1;
    el.style.translate = `${(l.x - g.left) / z - l.gx - el.offsetLeft}px ${(l.y - g.top) / z - l.gy - el.offsetTop}px`;
  }
  function place() {
    const l = live.current, el = box.current;
    if (!l || !el) return;
    const g0 = el.getBoundingClientRect(), z0 = g0.width / (el.offsetWidth || g0.width) || 1, p = { x: (l.x - g0.left) / z0, y: (l.y - g0.top) / z0 }, cols = Math.max(1, Math.floor((el.offsetWidth + GAP) / (W + GAP)));
    const col = Math.max(0, Math.min(cols - 1, Math.floor((p.x - l.gx + W / 2) / (W + GAP))));
    const row = Math.max(0, Math.floor((p.y - l.gy + H / 2) / (H + GAP)));
    const to = Math.min(row * cols + col, l.order.length - 1), from = l.order.indexOf(l.id);
    if (to !== from) { const next = l.order.filter((x) => x !== l.id); next.splice(to, 0, l.id); l.order = next; setDrag({ id: l.id, order: next }); }
    follow();
  }

  function press(e: React.PointerEvent, c: T) {
    if (e.button !== 0 || !e.isPrimary || (e.target as Element).closest("[data-delete]")) return;
    stop.current?.();
    held.current = false;
    const el = els.current.get(c.id)!, touch = e.pointerType === "touch", sx = e.clientX, sy = e.clientY, pid = e.pointerId;
    let x = sx, y = sy, raf = 0;
    const first = items.map((i) => i.id);
    const lift = () => {
      const g0 = box.current!.getBoundingClientRect(), z0 = g0.width / (box.current!.offsetWidth || g0.width) || 1, g = { x: (sx - g0.left) / z0, y: (sy - g0.top) / z0 };
      held.current = true;
      setEditing(true);
      live.current = { id: c.id, order: first, gx: g.x - el.offsetLeft, gy: g.y - el.offsetTop, x, y };
      setDrag({ id: c.id, order: first });
      if (touch) navigator.vibrate?.(10);
      place();
      // Held at the top or bottom of the window, the page moves on.
      const edge = () => {
        const d = y < 70 ? y - 70 : y > innerHeight - 70 ? y - innerHeight + 70 : 0;
        if (d && Math.hypot(x - sx, y - sy) > 8) { window.scrollBy(0, d / 5); place(); }
        raf = requestAnimationFrame(edge);
      };
      raf = requestAnimationFrame(edge);
    };
    const timer = !editing || touch ? setTimeout(lift, editing ? TOUCH : HOLD) : undefined;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return;
      x = ev.clientX; y = ev.clientY;
      if (live.current) { live.current.x = x; live.current.y = y; place(); return; }
      if (Math.hypot(x - sx, y - sy) < 6) return;
      // Moving before the hold is up: a scroll, or nothing. With the cards loose, a mouse just takes the card.
      if (editing && !touch) lift(); else { held.current = !touch; end(); }
    };
    // While a card is held, a finger moves it rather than the page.
    const still = (ev: TouchEvent) => { if (live.current && ev.cancelable) ev.preventDefault(); };
    const end = () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      document.removeEventListener("touchmove", still);
      stop.current = null;
    };
    const drop = (keep: boolean) => {
      const l = live.current;
      end();
      if (!l) return;
      live.current = null;
      const from = el.style.translate;
      el.style.translate = "";
      if (!reducedMotion()) el.animate([{ translate: from }, { translate: "0 0" }], { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
      if (keep && l.order.join() !== first.join()) onOrder(l.order);
      setDrag(null);
    };
    const up = (ev: PointerEvent) => { if (ev.pointerId === pid) drop(true); };
    const cancel = (ev: PointerEvent) => { if (ev.pointerId === pid) drop(false); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    document.addEventListener("touchmove", still, { passive: false });
    stop.current = () => drop(false);
  }

  return (
    <div ref={box} data-glide-each className="relative mt-3 grid justify-start gap-4" style={{ gridTemplateColumns: `repeat(auto-fill, ${W}px)` }}>
      {shown.map((c) => (
        <div key={c.id} data-course={c.id} ref={(el) => { if (el) els.current.set(c.id, el); else els.current.delete(c.id); }}
          className={`relative select-none [-webkit-touch-callout:none] ${drag?.id === c.id ? "z-20 cursor-grabbing" : editing ? "cursor-grab" : ""}`} style={{ width: W, height: H }}
          onPointerDown={(e) => press(e, c)}
          onDragStart={(e) => e.preventDefault()}
          onContextMenu={(e) => { if (live.current || (e.nativeEvent as PointerEvent).pointerType === "touch") e.preventDefault(); }}
          onClickCapture={(e) => { if ((editing || held.current) && !(e.target as Element).closest("[data-delete]")) { e.preventDefault(); e.stopPropagation(); } held.current = false; }}
          onKeyDown={(e) => {
            if (!e.altKey || !/^Arrow/.test(e.key)) return;
            e.preventDefault();
            const ids = items.map((i) => i.id), i = ids.indexOf(c.id), cols = Math.max(1, Math.floor((box.current!.offsetWidth + GAP) / (W + GAP)));
            const to = i + ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.key] ?? 0);
            if (to < 0 || to >= ids.length || to === i) return;
            ids.splice(i, 1);
            ids.splice(to, 0, c.id);
            onOrder(ids);
            // Moving the card in the page takes the focus off it.
            const el = e.currentTarget;
            requestAnimationFrame(() => el.querySelector<HTMLElement>("a")?.focus());
          }}>
          <div className={`h-full transition-[scale,filter] duration-200 ${drag?.id === c.id ? "scale-[1.04] drop-shadow-[0_18px_22px_rgba(20,20,18,0.22)]" : ""}`}>
            {render(c)}
            {editing && canDelete?.(c) && (
              <button data-delete onClick={() => onDelete?.(c)} aria-label={`Delete ${c.title}`}
                className="pop absolute -left-2 -top-2 z-10 grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-line bg-white text-ink shadow-[0_2px_8px_rgba(20,20,18,0.18)] before:absolute before:-inset-2 before:content-[''] hover:border-bad hover:bg-bad hover:text-white"><Icon name="x" size={12} /></button>
            )}
          </div>
        </div>
      ))}
      {children}
    </div>
  );
}
