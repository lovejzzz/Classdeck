"use client";
// How many tries (Access → Due: Retries × [n] times): a wheel one line high, the numbers before and after just showing
// above and below. Turned with the mouse wheel or trackpad, dragged (a flick carries on a little), the arrow keys, a
// press above or below the number, or the − and + beside it; it settles on a whole number with a spring.
// zoom-safe: a press is compared with the wheel's rect, both on the screen; a drag moves it by screen pixels, which
// at a bigger text size only turns it a little faster.
import { useEffect, useRef } from "react";
import { ANY_TRIES } from "@/lib/branching";

const VALUES = [2, 3, 4, 5, 6, 7, 8, 9, 10, ANY_TRIES];
const ROW = 17;
const label = (v: number) => (v >= ANY_TRIES ? "∞" : String(v));

export function TriesWheel({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLSpanElement | null)[]>([]);
  const at = Math.max(0, VALUES.indexOf(value >= ANY_TRIES ? ANY_TRIES : Math.min(10, Math.max(2, value))));
  // Where the wheel is drawn (a whole number at rest), where it's going, how fast.
  const s = useRef({ pos: at, target: at, vel: 0, drag: false, raf: 0, acc: 0 });
  const change = useRef(onChange);
  useEffect(() => { change.current = onChange; });

  const draw = () => {
    const { pos } = s.current;
    items.current.forEach((el, i) => {
      if (!el) return;
      const d = i - pos, a = Math.abs(d);
      el.style.transform = `translateY(${d * ROW}px) scale(${1 - Math.min(a, 1) * 0.15})`;
      el.style.opacity = String(a > 1.6 ? 0 : 1 - a * 0.45);
    });
  };
  const tick = () => {
    const w = s.current;
    if (!w.drag) {
      const f = (w.target - w.pos) * 0.16;
      w.vel = w.vel * 0.72 + f;
      w.pos += w.vel;
      if (Math.abs(w.target - w.pos) < 0.002 && Math.abs(w.vel) < 0.002) { w.pos = w.target; w.vel = 0; draw(); w.raf = 0; return; }
    }
    draw();
    w.raf = requestAnimationFrame(tick);
  };
  const go = () => { if (!s.current.raf) s.current.raf = requestAnimationFrame(tick); };
  const set = (k: number) => {
    const t = Math.max(0, Math.min(VALUES.length - 1, k));
    const was = s.current.target;
    s.current.target = t;
    go();
    if (t !== was) change.current(VALUES[t]);
  };
  // Set from outside (Undo, another tab): turns there.
  useEffect(() => { if (!s.current.drag && s.current.target !== at) { s.current.target = at; go(); } }, [at]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { draw(); const w = s.current; return () => cancelAnimationFrame(w.raf); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The mouse wheel is the page's otherwise: listened to here, not passively, so it turns this instead.
  useEffect(() => {
    const el = box.current;
    if (!el || disabled) return;
    // A mouse wheel's notch (after a pause) is a step at once, however small its delta; a trackpad's run of small
    // deltas adds up, a step every so far.
    let lastAt = 0;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const w = s.current, now = performance.now(), d = e.deltaY || e.deltaX;
      if (!d) return;
      if (now - lastAt > 180) { w.acc = 0; set(w.target + Math.sign(d)); }
      else { w.acc += d; if (Math.abs(w.acc) > 24) { set(w.target + Math.sign(w.acc)); w.acc = 0; } }
      lastAt = now;
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span className="tries-wheel relative inline-flex flex-none items-center gap-1">
      {/* Fewer and more, as plain buttons too: the wheel turns by dragging or scrolling, which not everyone (nor an AI
          working the page) can do. */}
      <button type="button" aria-label="Fewer times" disabled={disabled || at <= 0} onClick={() => set(s.current.target - 1)}
        className="press grid h-6 w-6 flex-none place-items-center rounded-md text-[15px] leading-none text-ink-2 hover:bg-lane hover:text-ink disabled:opacity-30">−</button>
      <div ref={box} role="spinbutton" tabIndex={disabled ? -1 : 0} aria-label="How many times" aria-valuenow={VALUES[at]} aria-valuetext={VALUES[at] >= ANY_TRIES ? "As many times as they like" : `${VALUES[at]} times`}
        aria-valuemin={2} aria-valuemax={ANY_TRIES}
        onKeyDown={(e) => { if (disabled) return; if (e.key === "ArrowUp") { e.preventDefault(); set(s.current.target + 1); } if (e.key === "ArrowDown") { e.preventDefault(); set(s.current.target - 1); } }}
        onPointerDown={(e) => {
          if (disabled || e.button !== 0) return;
          const el = e.currentTarget; el.setPointerCapture(e.pointerId); el.focus();
          const w = s.current, start = e.clientY, from = w.pos;
          let last = start, lastT = performance.now(), v = 0, moved = false;
          w.drag = true;
          const move = (ev: PointerEvent) => {
            if (Math.abs(ev.clientY - start) > 3) moved = true;
            const now = performance.now(); v = (last - ev.clientY) / Math.max(1, now - lastT); last = ev.clientY; lastT = now;
            w.pos = Math.max(0, Math.min(VALUES.length - 1, from + (start - ev.clientY) / ROW)); w.vel = 0; go();
          };
          const up = (ev: PointerEvent) => {
            el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
            w.drag = false;
            if (!moved) { const r = el.getBoundingClientRect(), mid = r.top + r.height / 2; if (Math.abs(ev.clientY - mid) > 6) set(w.target + (ev.clientY > mid ? 1 : -1)); else go(); return; } // zoom-safe: compares a pointer with a rect, both on the screen
            set(Math.round(w.pos + v * 9));
          };
          el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
        }}
        className={`relative h-7 w-[38px] touch-none select-none overflow-hidden rounded-lg bg-white shadow-[inset_0_0_0_1px_var(--color-line,#e6e6e3)] outline-none [mask-image:linear-gradient(transparent,#000_30%,#000_70%,transparent)] focus-visible:shadow-[inset_0_0_0_1px_#4b56a8,0_0_0_2px_rgba(75,86,168,0.25)] ${disabled ? "opacity-50" : "cursor-ns-resize"}`}>
        {VALUES.map((v, i) => (
          <span key={v} ref={(el) => { items.current[i] = el; }} aria-hidden="true" className="absolute inset-x-0 top-1 h-5 text-center text-[13.5px] font-semibold leading-5 tabular-nums will-change-transform">{label(v)}</span>
        ))}
      </div>
      <button type="button" aria-label="More times" disabled={disabled || at >= VALUES.length - 1} onClick={() => set(s.current.target + 1)}
        className="press grid h-6 w-6 flex-none place-items-center rounded-md text-[15px] leading-none text-ink-2 hover:bg-lane hover:text-ink disabled:opacity-30">+</button>
    </span>
  );
}
