// Jelly: soft, lively motion measured from a reference video (jelly-motion-ideas.html at the repo root).
// What makes it jelly: a press squashes (wider and shorter, keeping its volume) instead of shrinking; a body stops
// cleanly; a part on top of it doesn't stop with it and sways a beat later. Values are for lib/spring.ts's Spring
// (mass 1): k stiffness, c damping. ζ = c / (2√k). The site's wobble is ζ .30; the video's own is ζ .10.

import { clamp, onFrame, reducedMotion, Spring } from "./spring";

/** The damping that gives a spring of stiffness k the damping ratio z. */
export const damp = (k: number, z: number) => 2 * z * Math.sqrt(k);

export const JELLY = {
  /** A press: squash in ~100 ms, one rebound when let go. */
  press: { k: 800, c: damp(800, 0.3) },
  /** A body sliding to its place: no overshoot. */
  slide: { k: 700, c: damp(700, 1) },
  /** The wobble after it stops (a knob against its end, a ring arriving). */
  wobble: { k: 260, c: damp(260, 0.3) },
  /** A held thing leaning with the hand's acceleration. */
  lean: { k: 200, c: damp(200, 0.3) },
  /** A held thing following the pointer (~50 ms behind). */
  follow: { k: 1200, c: damp(1200, 0.9) },
  /** The colour ring sliding to another swatch. */
  ring: { k: 600, c: damp(600, 0.8) },
} as const;

/** How long a press shows at least, so even a 60 ms tap reaches its squash. */
export const PRESS_PEAK_MS = 90;

/**
 * A spring from 0 to 1 as a CSS `linear()` easing, and how long it takes to settle: for CSS animations and
 * Element.animate, so a keyframe moves like the spring (overshoot and sway included).
 */
export function springEasing(k: number, c: number, v0 = 0): { easing: string; ms: number } {
  const s = new Spring(0, k, c);
  s.target = 1;
  s.v = v0;
  const pts: number[] = [0];
  const dt = 1 / 120;
  for (let i = 1; i < 120 * 3; i++) {
    for (let j = 0; j < 4; j++) s.step(dt / 4);
    if (i % 2 === 0) pts.push(s.x);
    if (Math.abs(s.x - 1) < 0.004 && Math.abs(s.v) < 0.04 && i > 12) break;
  }
  pts.push(1);
  return { easing: `linear(${pts.map((p) => +p.toFixed(3)).join(", ")})`, ms: Math.round(((pts.length - 1) * 2 * 1000) / 120) };
}

/**
 * Squash an element under a press: it goes 2 px lower and 1 px wider each side (less for small things, never more),
 * from its bottom edge, and springs back with one rebound when let go. Returns the release. Uses the `scale` property,
 * so it adds to whatever transform the element already has.
 */
const pressing = new WeakMap<HTMLElement, { press: () => void; release: () => void }>();

export function pressJelly(el: HTMLElement): () => void {
  if (reducedMotion()) return () => {};
  // Pressed again while it's still springing back: the same spring, so it never jumps.
  const busy = pressing.get(el);
  if (busy) { busy.press(); return busy.release; }
  const w = el.offsetWidth || 40, h = el.offsetHeight || 32;
  const ay = Math.min(0.07, 2.4 / h), ax = Math.min(0.025, 2 / w);
  // Whatever scale it has (a swatch grown on hover), so the squash is on top of it.
  const base = getComputedStyle(el).scale;
  const parts = base && base !== "none" ? base.split(" ").map(Number) : [1];
  const bx = parts[0] || 1, by = parts[1] || bx;
  const p = new Spring(0, JELLY.press.k, JELLY.press.c);
  let t0 = 0;
  const origin = el.style.transformOrigin;
  el.dataset.jelly = "";
  // From its bottom edge, as if pressed into the table (one already grown keeps its own origin, so it doesn't shift).
  if (bx === 1 && by === 1) el.style.transformOrigin = "50% 100%";
  let done = false;
  const off = onFrame((dt) => {
    // (The clock steps twice a frame: nothing after it has stopped.)
    if (done) return;
    p.step(dt);
    const x = clamp(p.x, -0.6, 1.4);
    el.style.scale = `${bx * (1 + ax * x)} ${by * (1 - ay * x)}`;
    if (p.target === 0 && p.resting) stop();
  });
  function stop() {
    done = true;
    off();
    pressing.delete(el);
    el.style.scale = "";
    el.style.transformOrigin = origin;
    delete el.dataset.jelly;
  }
  const me = {
    press: () => { t0 = performance.now(); p.target = 1; },
    release: () => { setTimeout(() => { p.target = 0; }, Math.max(0, PRESS_PEAK_MS - (performance.now() - t0))); },
  };
  pressing.set(el, me);
  me.press();
  return me.release;
}
