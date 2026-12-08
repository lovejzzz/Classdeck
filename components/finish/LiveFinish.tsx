"use client";
// zoom-safe: the pointer is taken as a fraction of the card's box (pointer and box both on the screen), never mixed with page pixels.

import { useEffect, useRef } from "react";
import { FINISHES } from "@/lib/finishes";

type Ctl = { draw: (t: number, s: { tilt: { x: number; y: number }; vel: number; ptr: { x: number; y: number } | null; reduced: boolean }) => void };

/**
 * A live finish drawn over the whole of its parent (lib/finishes.ts): it follows the pointer over the card and leans
 * with it. It animates only while on screen, at full rate under the pointer and a calmer one otherwise; with reduced
 * motion it draws once and again only when the pointer moves. Without WebGL (or before it starts) the parent's own
 * background, the finish's cover, shows instead.
 */
export function LiveFinish({ id, seed = 7, className, host: hostSel }: { id: string; seed?: number; className?: string; /** The element whose pointer it follows (closest match), when that isn't a [data-finish-host] above it. */ host?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, spec = FINISHES[id];
    if (!cv || !spec) return;
    const host = ((hostSel ? cv.closest(hostSel) : null) ?? cv.closest("[data-finish-host]") ?? cv.parentElement!) as HTMLElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let ctl: Ctl | null = null, raf = 0, alive = true, visible = true, hot = false, last = 0, dirty = true;
    let ptr: { x: number; y: number } | null = null;
    const tilt = { x: 0, y: 0 }, v = { x: 0, y: 0 }, goal = { x: 0, y: 0 };
    const move = (e: PointerEvent) => {
      const r = host.getBoundingClientRect(); if (!r.width || !r.height) return;
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      ptr = { x, y }; goal.x = (x - .5) * 1.1; goal.y = (y - .5) * 1.1; hot = true; dirty = true;
    };
    const leave = () => { hot = false; ptr = null; goal.x = goal.y = 0; dirty = true; };
    host.addEventListener("pointermove", move); host.addEventListener("pointerleave", leave);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(cv);
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || !ctl || (reduced && !dirty)) return;
      if (!hot && t - last < 33) return;                     // off the pointer: about 30 frames a second is plenty
      const dt = Math.min(50, t - (last || t - 16)) / 16.7; last = t;
      if (reduced) { tilt.x = goal.x; tilt.y = goal.y; v.x = v.y = 0; }
      else for (const a of ["x", "y"] as const) { v[a] += (goal[a] - tilt[a]) * .055 * dt; v[a] *= Math.pow(.84, dt); tilt[a] += v[a] * dt; }
      ctl.draw(t, { tilt, vel: Math.hypot(v.x, v.y), ptr, reduced });
      dirty = false;
    };
    import("./engine.js").then(({ createFinish }) => {
      if (!alive) return;
      try { ctl = createFinish(cv, spec, seed) as Ctl | null; } catch { ctl = null; }
      if (ctl) { cv.style.opacity = "1"; raf = requestAnimationFrame(frame); }
    });
    return () => { alive = false; cancelAnimationFrame(raf); io.disconnect(); host.removeEventListener("pointermove", move); host.removeEventListener("pointerleave", leave); };
  }, [id, seed, hostSel]);
  return <canvas ref={ref} aria-hidden="true" className={className ?? "pointer-events-none absolute inset-0 h-full w-full"} style={{ opacity: 0, transition: "opacity .4s" }} />;
}
