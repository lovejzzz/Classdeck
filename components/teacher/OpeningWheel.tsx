"use client";
// zoom-safe: a drag's distance is divided by the wheel's own drawn scale (its box on the screen over its layout width).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PACK_OPENINGS } from "@/lib/openings/list";
import { reducedMotion } from "@/lib/spring";

// Under Preview: how the pack opens, as a wheel of pictures. What stops in the ring at the centre is picked.
const N = PACK_OPENINGS.length, STEP = 90, EDGE = 3.2;
const mod = (i: number) => ((i % N) + N) % N;

export function OpeningWheel({ value, onPick, onName }: { value: string; onPick: (id: string) => void; /** The one at the centre, while it turns too. */ onName: (name: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const at = useRef(Math.max(0, PACK_OPENINGS.findIndex((o) => o.id === value)));
  const [film, setFilm] = useState<string | null>(null);
  const moving = useRef(false);
  const cb = useRef({ onPick, onName, value });
  useEffect(() => { cb.current = { onPick, onName, value }; });

  useLayoutEffect(() => {
    const el = box.current!, tiles = [...el.querySelectorAll<HTMLElement>("[role=radio]")];
    let p = at.current, goal = p, raf = 0, named = -1;
    let drag: { x: number; p: number; id: number; k: number; trail: [number, number][] } | null = null, moved = 0;
    const near = (i: number) => { const d = mod(i - p); return d > N / 2 ? d - N : d; };
    const lay = () => {
      tiles.forEach((t, i) => {
        const d = near(i), a = Math.abs(d);
        t.style.transform = `translateX(${Math.sign(d) * (Math.min(a, 1) * 100 + Math.max(0, a - 1) * 62)}px) translateZ(${-Math.min(a, 3) * 95}px) rotateY(${-Math.max(-1, Math.min(1, d)) * 38}deg)`;
        t.style.zIndex = String(20 - Math.round(a * 4));
        t.style.opacity = String(Math.max(0, Math.min(1, (EDGE - a) * 2)));
        t.style.visibility = a > EDGE ? "hidden" : "visible";
      });
      const c = mod(Math.round(p)); if (c !== named) { named = c; cb.current.onName(PACK_OPENINGS[c].name); }
      at.current = p;
    };
    const go = (to: number) => {
      goal = to; cancelAnimationFrame(raf);
      let last = performance.now();
      const f = (now: number) => {
        const k = reducedMotion() ? 1 : 1 - Math.pow(1 - 0.16, (now - last) / 16.7); last = now;
        p += (goal - p) * k; if (Math.abs(goal - p) < 0.004) p = goal;
        moving.current = p !== goal; lay();
        if (p !== goal) raf = requestAnimationFrame(f);
      };
      moving.current = true; raf = requestAnimationFrame(f);
    };
    const settle = (i: number) => { go(i); const id = PACK_OPENINGS[mod(i)].id; if (id !== cb.current.value || moved > 5) cb.current.onPick(id); };
    const down = (e: PointerEvent) => {
      if (e.button) return;
      drag = { x: e.clientX, p, id: e.pointerId, k: el.getBoundingClientRect().width / el.offsetWidth || 1, trail: [[e.timeStamp, e.clientX]] }; moved = 0;
    };
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const d = (e.clientX - drag.x) / drag.k; moved = Math.max(moved, Math.abs(d));
      drag.trail.push([e.timeStamp, e.clientX]);
      if (moved > 5) { if (!el.hasPointerCapture(e.pointerId)) el.setPointerCapture(e.pointerId); cancelAnimationFrame(raf); moving.current = true; setFilm(null); p = drag.p - d / STEP; lay(); }
    };
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const g = drag; drag = null;
      if (moved <= 5) { if (p !== goal) go(goal); return; }
      // How fast it was going at the end carries it on; a short clear pull is always one step.
      const recent = g.trail.filter(([t]) => e.timeStamp - t < 80), [t0, x0] = recent[0] ?? [e.timeStamp, e.clientX];
      const speed = e.timeStamp > t0 ? -((e.clientX - x0) / g.k) / STEP / (e.timeStamp - t0) : 0;
      let to = Math.round(p + speed * 120); const from = Math.round(g.p);
      if (moved > 12 && to === from) to += p > g.p ? 1 : -1;
      settle(to);
    };
    const cancel = () => { if (drag) { drag = null; go(Math.round(p)); } };
    const click = (e: MouseEvent) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>("[role=radio]"); if (!t) return;
      if (e.detail !== 0 && moved > 5) return; // (the end of a drag; a press of Enter always counts)
      moved = 0; const i = tiles.indexOf(t); go(Math.round(goal + shortest(i - goal))); cb.current.onPick(PACK_OPENINGS[i].id);
    };
    const shortest = (d: number) => { const m = mod(d); return m > N / 2 ? m - N : m; };
    const key = (e: KeyboardEvent) => {
      const d = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key]; if (!d) return;
      e.preventDefault(); moved = 0; const to = Math.round(goal) + d; settle(to);
      tiles[mod(to)].focus({ preventScroll: true });
    };
    // Sideways on a trackpad turns it too.
    let sum = 0, calm = 0;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault(); const now = performance.now(); if (now - calm > 200) sum = 0; calm = now; sum += e.deltaX;
      if (Math.abs(sum) > 60) { go(Math.round(goal) + Math.sign(sum)); sum = 0; clearTimeout(rest); }
      clearTimeout(rest); rest = window.setTimeout(() => { const id = PACK_OPENINGS[mod(Math.round(goal))].id; if (id !== cb.current.value) cb.current.onPick(id); }, 260);
    };
    let rest = 0;
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", cancel);
    el.addEventListener("click", click); el.addEventListener("keydown", key); el.addEventListener("wheel", wheel, { passive: false });
    lay();
    return () => {
      cancelAnimationFrame(raf); clearTimeout(rest);
      el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("click", click); el.removeEventListener("keydown", key); el.removeEventListener("wheel", wheel);
    };
  }, []);

  return (
    <div className="ow">
      <div ref={box} role="radiogroup" aria-label="How the pack opens" className="ow-reel">
        {PACK_OPENINGS.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={o.id === value} aria-label={o.name} tabIndex={o.id === value ? 0 : -1} draggable={false}
            style={{ backgroundImage: `url(/openings/${o.id}.webp)` }}
            onPointerEnter={(e) => { if (e.pointerType !== "touch" && !moving.current && !reducedMotion()) setFilm(o.id); }}
            onPointerLeave={() => setFilm(null)}>
            {film === o.id && <video key={o.id} src={`/openings/${o.id}.mp4`} muted loop playsInline autoPlay aria-hidden="true" />}
          </button>
        ))}
      </div>
      <span className="ow-ring" aria-hidden="true" />
    </div>
  );
}
