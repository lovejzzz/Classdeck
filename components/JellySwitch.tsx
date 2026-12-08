"use client";

import { useEffect, useRef, useState } from "react";
import { clamp, onFrame, reducedMotion, Spring } from "@/lib/spring";
import { JELLY, PRESS_PEAK_MS } from "@/lib/jelly";
import { zoomOf } from "@/lib/zoom";

/**
 * An on/off switch whose knob is a little jelly (lib/jelly.ts): it squashes under the finger, slides across with no
 * overshoot, squashes against the end and wobbles back once; the colour changes first (80 ms), the shape follows.
 * The knob can also be dragged across; letting go past halfway switches it.
 */
export function JellySwitch({
  on, onChange, label, disabled, width, height, knob, inset, onClass, offClass, knobColor, className = "",
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  disabled?: boolean;
  /** The track's size, the knob's, and how far in from the track's edge the knob sits (px). */
  width: number;
  height: number;
  knob: number;
  inset: number;
  onClass: string;
  offClass: string;
  knobColor?: (on: boolean) => string;
  className?: string;
}) {
  const travel = width - knob - 2 * inset;
  const btn = useRef<HTMLButtonElement>(null);
  const kn = useRef<HTMLSpanElement>(null);
  const s = useRef<{ base: Spring; wob: Spring; press: Spring; off: (() => void) | null } | null>(null);
  s.current ??= { base: new Spring(on ? travel : 0, JELLY.slide.k, JELLY.slide.c), wob: new Spring(0, JELLY.wobble.k, JELLY.wobble.c), press: new Spring(0, JELLY.press.k, JELLY.press.c), off: null };
  const drag = useRef<{ x: number; from: number; t0: number; moved: boolean } | null>(null);
  const swallowClick = useRef(false);
  // Where the knob starts, for the first paint; after that the frame loop moves it (React never sets it again, or it
  // would jump to the end for a frame each time it flips).
  const [startAt] = useState(() => `translateX(${on ? travel : 0}px)`);

  // The frame loop runs only while something moves.
  const wake = () => {
    const st = s.current!;
    if (st.off) return;
    st.off = onFrame((dt) => {
      const { base, wob, press } = st;
      if (reducedMotion()) {
        base.snap(base.target); wob.snap(0); press.snap(0);
      } else {
        const v0 = base.v;
        base.step(dt);
        // Slowing down at the end squashes it against the end (along the way it stretches); then it wobbles back.
        wob.v += -0.0024 * ((base.v - v0) / dt) * (base.target > travel / 2 ? 1 : -1) * dt;
        wob.step(dt);
        press.step(dt);
      }
      const el = kn.current;
      if (el) {
        const w = clamp(wob.x, -0.14, 0.14), p = press.x, str = clamp(Math.abs(base.v) / 2600, 0, 0.16);
        el.style.transform = `translateX(${base.x}px) scale(${1 + 0.12 * p + str - w}, ${1 - 0.08 * p - str * 0.6 + w * 0.7})`;
      }
      if (base.resting && wob.resting && press.resting && !drag.current) { st.off?.(); st.off = null; }
    });
  };
  useEffect(() => {
    s.current!.base.target = on ? travel : 0;
    wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, travel]);
  // (Stopped on unmount, and marked stopped: React may mount it again, which must start the loop afresh.)
  useEffect(() => () => { const st = s.current; st?.off?.(); if (st) st.off = null; }, []);

  return (
    <button ref={btn} type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} data-no-jelly
      className={`relative flex-none touch-none rounded-full transition-colors duration-[80ms] disabled:opacity-50 ${on ? onClass : offClass} ${className}`}
      style={{ width, height }}
      onPointerDown={(e) => {
        if (e.button !== 0 || disabled) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, from: s.current!.base.target, t0: performance.now(), moved: false };
        s.current!.press.target = 1;
        wake();
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        // (The pointer moves in screen pixels; the knob in the page's, which a bigger text size zooms: lib/zoom.ts.)
        const dx = (e.clientX - d.x) / zoomOf(e.currentTarget);
        if (Math.abs(dx) > 3) d.moved = true;
        if (d.moved) s.current!.base.target = clamp(d.from + dx, -2, travel + 2);
      }}
      onPointerUp={() => {
        const d = drag.current;
        if (!d) return;
        drag.current = null;
        setTimeout(() => { s.current!.press.target = 0; wake(); }, Math.max(0, PRESS_PEAK_MS - (performance.now() - d.t0)));
        if (!d.moved) return;
        // Dragged: where it was let go decides, and the click that follows doesn't flip it back.
        swallowClick.current = true;
        setTimeout(() => { swallowClick.current = false; }, 0);
        const next = s.current!.base.x > travel / 2;
        s.current!.base.target = next ? travel : 0;
        if (next !== on) onChange(next);
      }}
      onPointerCancel={() => {
        drag.current = null;
        const st = s.current!;
        st.press.target = 0;
        st.base.target = on ? travel : 0;
        wake();
      }}
      onClick={() => {
        if (swallowClick.current) return;
        onChange(!on);
      }}>
      <span ref={kn} className="absolute rounded-full shadow-sm"
        style={{ left: inset, top: (height - knob) / 2, width: knob, height: knob, background: knobColor ? knobColor(on) : "#fff", transform: startAt, transition: "background-color 80ms linear" }} />
    </button>
  );
}
