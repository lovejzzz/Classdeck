"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { held } from "@/lib/hold";
import { createPortal } from "react-dom";
import { reducedMotion } from "@/lib/spring";

const GAP = 12;
export type Anchor = { left: number; top: number; right: number; bottom: number };

/**
 * A menu beside something on the map. It floats over the page (not in the map), so opening and closing it never scrolls
 * or resizes the map: it grows out of what it belongs to, follows it while the map moves, and shrinks back into it.
 * `id` says which menu it is (null: closed); what it showed stays while it closes.
 */
export function MapPop({ id, anchor, lift = 0, over = false, tuck = false, onClose, className, children }: {
  id: string | null;
  /** Where what it belongs to is now, on screen; null when it's out of sight (the menu closes). */
  anchor: () => Anchor | null;
  /** How far above its anchor's top it starts. */
  lift?: number;
  /** On top of what it belongs to, rather than beside it. */
  over?: boolean;
  /** Closing, it slides back behind what it belongs to (the map's card pile), rather than shrinking away. */
  tuck?: boolean;
  onClose: () => void;
  className: string;
  children: React.ReactNode;
}) {
  const [kept, setKept] = useState<React.ReactNode>(null);
  if (id && kept !== children) setKept(children);
  // Its size too: what opened it may no longer say (closing), and it must not change size as it goes.
  const [keptClass, setKeptClass] = useState(className);
  if (id && keptClass !== className) setKeptClass(className);
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const run = useRef<Animation | null>(null);
  const now = useRef({ anchor, onClose });
  // Where it and its anchor last were (screen pixels, as placed): closing, its anchor may be gone already.
  const last = useRef<{ r: Anchor; left: number; w: number } | null>(null);
  const tucks = useRef(tuck);
  useLayoutEffect(() => { now.current = { anchor, onClose }; if (id) tucks.current = tuck && !over; });

  useLayoutEffect(() => {
    const b = box.current, el = inner.current;
    if (!b || !el) return;
    if (!id) {
      const s = getComputedStyle(el), from = { opacity: s.opacity, transform: s.transform };
      run.current?.cancel();
      const at = last.current;
      // Back behind the pile: it slides toward the pile, and what has reached the pile is hidden (cut off at its edge),
      // as if pushed back under the cards. (Only when it opened beside the pile.)
      const side = at ? (at.left + at.w <= at.r.left + 1 ? 1 : at.left >= at.r.right - 1 ? -1 : 0) : 0;
      if (tucks.current && at && side && !reducedMotion()) {
        const dx = side > 0 ? at.r.left - at.left : at.r.right - (at.left + at.w);
        const frames = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => {
          const shift = dx * t, cut = side > 0 ? Math.max(0, at.left + shift + at.w - at.r.left) : Math.max(0, at.r.right - (at.left + shift));
          return { offset: t, transform: `translateX(${shift}px)`, clipPath: side > 0 ? `inset(0 ${cut}px 0 0 round 20px)` : `inset(0 0 0 ${cut}px round 20px)`, opacity: t < 0.8 ? 1 : 1 - (t - 0.8) * 5 };
        });
        const out = (run.current = el.animate(frames, { duration: 340, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" }));
        out.onfinish = () => setKept(null);
        return;
      }
      const out = (run.current = el.animate([from, { opacity: 0, transform: "scale(0.94)" }], { duration: reducedMotion() ? 0 : 170, easing: "cubic-bezier(0.4, 0, 0.6, 1)", fill: "forwards" }));
      out.onfinish = () => setKept(null);
      return;
    }
    const place = () => {
      const r = now.current.anchor();
      if (!r) return now.current.onClose();
      const w = b.offsetWidth, h = b.offsetHeight, vw = document.documentElement.clientWidth, vh = window.innerHeight;
      let left = r.right + 8, top = r.top - lift;
      if (left + w > vw - GAP) {
        left = r.left - 8 - w;
        // No room on either side (a phone): under it.
        if (left < GAP) { left = Math.max(GAP, Math.min(r.right - w, vw - w - GAP)); top = r.bottom + 8; }
      }
      if (over) { left = Math.max(GAP, Math.min((r.left + r.right - w) / 2, vw - w - GAP)); top = (r.top + r.bottom - h) / 2; }
      top = Math.max(GAP, Math.min(top, vh - h - GAP));
      left = Math.round(left); top = Math.round(top);
      b.style.transform = `translate(${left}px, ${top}px)`;
      last.current = { r, left, w };
      el.style.transformOrigin = `${Math.max(0, Math.min(w, (r.left + r.right) / 2 - left))}px ${Math.max(0, Math.min(h, (r.top + r.bottom) / 2 - top))}px`;
    };
    place();
    run.current?.cancel();
    if (!reducedMotion()) run.current = el.animate([{ opacity: 0, transform: "scale(0.9)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    const away = (e: PointerEvent) => { const t = e.target as Element; if (!b.contains(t) && !t.closest("[data-map-add], [data-confirm]") && !held()) now.current.onClose(); };
    const ro = new ResizeObserver(place);
    ro.observe(b);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", away, true);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", away, true);
    };
  }, [id, lift, over]);
  useEffect(() => () => run.current?.cancel(), []);

  if (!kept) return null;
  return createPortal(
    <div ref={box} data-map-pop className={`fixed left-0 top-0 z-[35] max-w-[calc(100vw-24px)] ${id ? className : keptClass} ${id ? "" : "pointer-events-none"}`} onPointerDown={(e) => e.stopPropagation()}>
      <div ref={inner} className="max-h-[calc(100dvh-24px)] overflow-y-auto overscroll-contain rounded-[20px] border border-line bg-white shadow-[0_24px_60px_-20px_rgba(20,20,18,0.45)] will-change-[transform,opacity]">{id ? children : kept}</div>
    </div>,
    document.body,
  );
}
