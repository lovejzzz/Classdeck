"use client";
// zoom-safe: pointer moves are used as fractions of the box's size on the screen, never as page pixels. (See lib/zoom.ts.)

import { useState } from "react";
import type { Bubble } from "@/lib/compose";

/** How close to the circle's edge (px) the pointer must be to resize instead of move. */
const EDGE = 14;

/**
 * The selfie circle on the screen's picture. Drag it to move; near its edge a small handle appears where
 * the pointer is, and dragging there makes it bigger or smaller. Positions are shares of the stage, so
 * what you set here is where you are in the recording. Used before recording and again after, while trimming.
 */
export function Selfie({ bubble, aspect, stage, onChange, children }: {
  bubble: Bubble;
  aspect: number;
  stage: React.RefObject<HTMLDivElement | null>;
  onChange: (b: Bubble) => void;
  /** The camera's video. */
  children: React.ReactNode;
}) {
  // Where the handle shows (an angle round the circle), or null away from the edge.
  const [edge, setEdge] = useState<number | null>(null);
  const [busy, setBusy] = useState<"move" | "size" | null>(null);

  const keepIn = (b: Bubble) => ({ r: b.r, x: Math.max(b.r / aspect, Math.min(1 - b.r / aspect, b.x)), y: Math.max(b.r, Math.min(1 - b.r, b.y)) });
  function look(e: React.PointerEvent<HTMLElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const r = box.width / 2, dx = e.clientX - (box.left + r), dy = e.clientY - (box.top + r);
    return { near: Math.hypot(dx, dy) > r - EDGE, angle: Math.atan2(dy, dx) };
  }
  function down(e: React.PointerEvent<HTMLElement>) {
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const box = stage.current!.getBoundingClientRect();
    const b0 = bubble, x0 = e.clientX, y0 = e.clientY;
    const kind = look(e).near ? "size" : "move";
    setBusy(kind);
    const move = (ev: PointerEvent) => {
      if (kind === "move") onChange(keepIn({ ...b0, x: b0.x + (ev.clientX - x0) / box.width, y: b0.y + (ev.clientY - y0) / box.height }));
      else {
        const cx = box.left + b0.x * box.width, cy = box.top + b0.y * box.height;
        const r = Math.max(0.08, Math.min(0.45, Math.hypot(ev.clientX - cx, ev.clientY - cy) / box.height));
        onChange(keepIn({ ...b0, r }));
        setEdge(Math.atan2(ev.clientY - cy, ev.clientX - cx));
      }
    };
    const up = () => {
      setBusy(null);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }

  // The resize cursor follows the angle: ↔ at the sides, ↕ at top and bottom, diagonals between.
  const cursor = edge === null ? (busy === "move" ? "grabbing" : "grab") : ["ew", "nwse", "ns", "nesw"][Math.round(((edge + Math.PI) / (Math.PI / 4))) % 4] + "-resize";
  return (
    <div onPointerDown={down}
      onPointerMove={(e) => { if (!busy) { const l = look(e); setEdge(l.near ? l.angle : null); } }}
      onPointerLeave={() => !busy && setEdge(null)}
      data-selfie=""
      className="absolute aspect-square touch-none rounded-full shadow-[0_8px_24px_-8px_rgba(0,0,0,0.6)] ring-[3px] ring-white"
      style={{ cursor, width: `${(bubble.r * 2 * 100) / aspect}%`, left: `${(bubble.x - bubble.r / aspect) * 100}%`, top: `${(bubble.y - bubble.r) * 100}%` }}>
      <div className="h-full w-full overflow-hidden rounded-full">{children}</div>
      {edge !== null && (
        <span aria-hidden="true" className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-white shadow"
          style={{ left: `${50 + 50 * Math.cos(edge)}%`, top: `${50 + 50 * Math.sin(edge)}%` }} />
      )}
    </div>
  );
}
