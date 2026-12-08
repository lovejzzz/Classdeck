"use client";

import { useEffect, useId, useRef, useState } from "react";
import { clamp, onFrame, reducedMotion, Spring } from "@/lib/spring";
import { damp, JELLY, PRESS_PEAK_MS } from "@/lib/jelly";
import "./owl.css";

/**
 * The owl, alive behind a lens: a little room seen through a door's peephole (its lines bowed, as a peephole bows
 * them), with an owl in it that is somewhere in that room. It walks off to the far wall and comes back, steps right up
 * to the glass until one eye fills it, looks around, tilts its head, hops, flaps, preens. While it works it holds a card
 * and reads it (and fetches another from the shelf); while it's being written to it comes close and listens; when it's
 * done it cheers; and it can wave. Drawn here, part by part, so each part moves on its own (owl.css).
 */
export type OwlMood = "idle" | "working" | "listening" | "speaking" | "done" | "wave" | "sleep" | "wake";
type Depth = "mid" | "close" | "near" | "peek" | "far" | "shelf" | "desk";
/** One beat of what it does: the move, where in the room (null: where it stands for this mood), and for how long. */
type Beat = [act: string, depth: Depth | null, ms: number];

/** With room to be seen in (a face of 36px and up): the whole room is used. */
const ROOM: Beat[][] = [
  [["look-l", null, 1100]], [["look-r", null, 1100]], [["look-up", null, 900]],
  [["tilt-l", null, 1500]], [["tilt-r", null, 1500]],
  [["hop", null, 850]], [["hop", null, 850], ["hop", null, 850]],
  [["flap", null, 1050]],
  [["preen", null, 1700]],
  [["wave", null, 1700]],
  // Off to the far wall, a look about, and back.
  [["walk", "far", 1000], ["look-l", "far", 700], ["look-r", "far", 800], ["hop", "far", 850], ["walk", null, 1000]],
  [["walk", "shelf", 1000], ["look-up", "shelf", 900], ["flap", "shelf", 1050], ["walk", null, 1000]],
  // Up to the glass: who's there?
  [["walk", "near", 900], ["tilt-l", "near", 900], ["blink", "near", 500], ["tilt-r", "near", 900], ["walk", null, 900]],
  [["walk", "near", 900], ["look-l", "near", 700], ["look-r", "near", 700], ["walk", null, 900]],
  // …and right up to it, one eye filling the lens.
  [["walk", "near", 800], ["", "peek", 900], ["look-l", "peek", 650], ["look-r", "peek", 650], ["blink", "peek", 500], ["walk", null, 1000]],
];
/** Small (beside a name): just its face, close, and what a face can do. */
const FACE: Beat[][] = [[["look-l", null, 1000]], [["look-r", null, 1000]], [["tilt-l", null, 1300]], [["tilt-r", null, 1300]], [["look-up", null, 800]], [["blink", null, 500]]];
/** At work: reading its card, turning it over, thinking, off to the shelf for another. */
const WORK: Beat[][] = [
  [["", null, 2400]], [["turn", null, 700]], [["think", null, 1900]], [["turn", null, 700], ["", null, 1400]],
  [["walk", "shelf", 950], ["look-up", "shelf", 800], ["walk", null, 950], ["turn", null, 700]],
];
/** Talking (on a call): its beak goes with its voice (owl.css, from --lv); between, a nod, a wing to make a point, a tilt. */
const SPEAK: Beat[][] = [[["nod", null, 900]], [["point", null, 1100]], [["tilt-l", null, 1100]], [["tilt-r", null, 1100]], [["blink", null, 450]], [["look-up", null, 800]]];
const WORK_FACE: Beat[][] = [[["", null, 2200]], [["think", null, 1500]], [["turn", null, 700]]];

export function OwlLens({ color, size, mood, className = "" }: { color: string; size: number; /** What it's up to. Left out: it sits still (a face beside a name in a list). */ mood?: OwlMood; className?: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const small = size < 36;
  const still = !mood;
  const [now, setNow] = useState<{ mood: OwlMood; beat: Beat } | null>(null);
  const { body: jBody, head: jHead, tuftL, tuftR, down: jDown } = useOwlJelly(!still);
  // What it does next, one thing after another, with a pause between: picked as it goes, so it never loops the same way.
  useEffect(() => {
    if (!mood || mood === "listening" || mood === "wave" || mood === "sleep" || mood === "wake") return;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const plays = mood === "done" ? [[["cheer", small ? null : "near", 1500] as Beat]] : mood === "working" ? (small ? WORK_FACE : WORK) : mood === "speaking" ? SPEAK : small ? FACE : ROOM;
    let t: ReturnType<typeof setTimeout>, over = false;
    const play = (beats: Beat[], i: number) => {
      if (over) return;
      if (i >= beats.length) { setNow(null); t = setTimeout(next, mood === "working" || mood === "speaking" ? 300 + Math.random() * 900 : 900 + Math.random() * 2800); return; }
      setNow({ mood, beat: beats[i] });
      t = setTimeout(() => play(beats, i + 1), beats[i][2]);
    };
    const next = () => play(plays[Math.floor(Math.random() * plays.length)], 0);
    t = setTimeout(next, mood === "done" ? 0 : 500 + Math.random() * 1500);
    return () => { over = true; clearTimeout(t); setTimeout(() => setNow((n) => (n?.beat[0] === "blink" ? n : null)), 0); setTimeout(() => setNow((n) => (n?.beat[0] === "blink" ? null : n)), 460); };
  }, [mood, small]);
  // (A blink is let finish when its mood changes, so eyes never snap shut or open mid-blink.)
  const beat = now && (now.mood === mood || now.beat[0] === "blink") ? now.beat : null;
  const home: Depth = mood === "listening" ? "near" : mood === "speaking" ? "close" : small || mood === "wave" || mood === "sleep" || mood === "wake" ? "close" : mood === "working" ? "desk" : "mid";
  const brown = "#8a5a3c", dark = "#6c4229", cream = "#f6e8d2", gold = "#f2a03d";
  return (
    <span aria-hidden="true" className={`owl-lens ${className}`} style={{ width: size, height: size, ["--c" as string]: color }} data-no-jelly onPointerDown={jDown}
      data-mood={mood ?? "idle"} data-act={beat?.[0] || undefined} data-depth={beat?.[1] ?? home} data-still={still || undefined} data-small={small || undefined}>
      <svg viewBox="0 0 100 100" width={size} height={size}>
        <defs>
          <radialGradient id={`${id}w`} cx="50%" cy="34%" r="80%"><stop offset="0" style={{ stopColor: "color-mix(in srgb, var(--c) 34%, white)" }} /><stop offset="1" style={{ stopColor: "var(--c)" }} /></radialGradient>
          <radialGradient id={`${id}v`}><stop offset=".6" stopColor="#0b0b1e" stopOpacity="0" /><stop offset="1" stopColor="#0b0b1e" stopOpacity=".6" /></radialGradient>
          <clipPath id={`${id}c`}><circle cx="50" cy="50" r="50" /></clipPath>
        </defs>
        <g clipPath={`url(#${id}c)`}>
          {/* The room, as a peephole shows it: the wall, its corners bowing out, a round window with the moon in it, a shelf. */}
          <rect width="100" height="100" fill={`url(#${id}w)`} />
          <g className="owl-room">
            <path d="M12 -4Q3 28 11 57M88 -4Q97 28 89 57" fill="none" stroke="#fff" strokeOpacity=".22" strokeWidth="1.2" />
            <circle cx="72" cy="27" r="9.5" fill="#161b46" fillOpacity=".6" />
            <circle cx="74.5" cy="24.5" r="3.4" fill="#ffe9a8" />
            <path d="M72 17.5v19M62.5 27h19" stroke="#fff" strokeOpacity=".3" strokeWidth="1" />
            <circle cx="72" cy="27" r="9.5" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1.5" />
            <path d="M15 37.5Q25 39 35 38" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.6" strokeLinecap="round" />
            <rect x="17.5" y="28.5" width="3" height="9" rx=".6" fill="#f2a03d" /><rect x="21" y="30" width="2.6" height="7.6" rx=".6" fill="#fff" fillOpacity=".8" />
            <rect x="24" y="27.6" width="3.2" height="10.2" rx=".6" fill="#e2675f" /><rect x="27.8" y="30.4" width="2.6" height="7.4" rx=".6" fill="#7fd0b0" />
          </g>
          {/* The floor, its far edge bowed, its boards running off to where they'd meet; a rug to stand on. */}
          <path className="owl-floor" d="M-10 54Q50 66 110 54V110H-10z" />
          <g className="owl-room" fill="none" stroke="#fff" strokeOpacity=".13" strokeWidth="1">
            <path d="M50 60V100M38 60Q30 80 14 100M62 60Q70 80 86 100M27 58Q12 72-8 84M73 58Q88 72 108 84" />
          </g>
          <ellipse className="owl-room" cx="50" cy="84.5" rx="27" ry="7.5" fill="#fff" fillOpacity=".13" />

          {/* The owl: where it is in the room, then its body (hop, waddle), then each part. */}
          <g className="owl-pos">
            <ellipse className="owl-shadow" cx="50" cy="83.2" rx="15" ry="3" fill="#0b0b1e" fillOpacity=".3" />
            <g ref={jBody}>
            <g className="owl-hop">
              <path d="M44 80.5v3.6M44 81l-3 3.2M44 81l3 3.2M56 80.5v3.6M56 81l-3 3.2M56 81l3 3.2" fill="none" stroke={gold} strokeWidth="1.8" strokeLinecap="round" />
              <path d="M50 44C36 44 31 56 31 66C31 77 39 83 50 83C61 83 69 77 69 66C69 56 64 44 50 44Z" fill={brown} />
              <path d="M50 55C42 55 38 61 38 68C38 76 43 81 50 81C57 81 62 76 62 68C62 61 58 55 50 55Z" fill="#f1dfc4" />
              <path d="M44.6 63.6l1.6 1.8 1.6-1.8M52.2 63.6l1.6 1.8 1.6-1.8M48.4 69.4l1.6 1.8 1.6-1.8M44.4 75l1.4 1.6 1.4-1.6M52.8 75l1.4 1.6 1.4-1.6" fill="none" stroke="#b98a5e" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" />
              {/* What it's working on. */}
              <g className="owl-card"><rect x="41.5" y="61.5" width="17" height="12.5" rx="1.8" fill="#fff" stroke="#d9d4c7" strokeWidth=".7" /><path d="M44.5 65.4h11M44.5 68.2h11M44.5 71h6.5" stroke="#b3ae9f" strokeWidth="1" strokeLinecap="round" /></g>
              <path className="owl-wing owl-wing-l" d="M33 56C27 62 27 74 33 80C38 76 40 66 37 56Z" fill={dark} />
              <path className="owl-wing owl-wing-r" d="M67 56C73 62 73 74 67 80C62 76 60 66 63 56Z" fill={dark} />
              <g className="owl-head">
              <g ref={jHead}>
                <path ref={tuftL} d="M35 31L31 17L44 25Z" fill={dark} /><path ref={tuftR} d="M65 31L69 17L56 25Z" fill={dark} />
                <ellipse cx="50" cy="39" rx="20" ry="16.5" fill={brown} />
                <circle cx="41.5" cy="40" r="9.6" fill={cream} /><circle cx="58.5" cy="40" r="9.6" fill={cream} />
                <circle cx="41.5" cy="40" r="6.7" fill="#fff" /><circle cx="58.5" cy="40" r="6.7" fill="#fff" />
                <g className="owl-pupils">
                  <circle cx="41.5" cy="40" r="3.9" fill="#241b16" /><circle cx="58.5" cy="40" r="3.9" fill="#241b16" />
                  <circle cx="42.9" cy="38.5" r="1.3" fill="#fff" /><circle cx="59.9" cy="38.5" r="1.3" fill="#fff" />
                </g>
                {/* Lids: from above (a blink, a doze), and from below (a smile). */}
                <circle className="owl-lid owl-lid-l" cx="41.5" cy="40" r="7" fill="#c79d76" /><circle className="owl-lid owl-lid-r" cx="58.5" cy="40" r="7" fill="#c79d76" />
                <circle className="owl-smile owl-smile-l" cx="41.5" cy="40" r="7.1" fill={cream} /><circle className="owl-smile owl-smile-r" cx="58.5" cy="40" r="7.1" fill={cream} />
                {/* The beak in two, so it can open as it talks. */}
                <path className="owl-beak-lo" d="M46.6 46L50 51L53.4 46Z" fill="#d98a2e" /><path d="M50 42.5L46.6 46L53.4 46Z" fill={gold} /><path d="M46.6 46h6.8" stroke="#c9792a" strokeWidth=".7" />
              </g>
              </g>
            </g>
            </g>
          </g>

          {/* The glass: darker towards its edge, a shine on it, its rim. */}
          <circle cx="50" cy="50" r="50" fill={`url(#${id}v)`} />
          <path d="M17 36Q22 17 41 11" fill="none" stroke="#fff" strokeOpacity=".36" strokeWidth="5" strokeLinecap="round" />
          <circle cx="14.5" cy="45" r="2.2" fill="#fff" fillOpacity=".3" />
          <circle cx="50" cy="50" r="48.7" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="1.6" />
          <circle cx="50" cy="50" r="49.5" fill="none" stroke="#0b0b1e" strokeOpacity=".45" strokeWidth="1" />
        </g>
      </svg>
    </span>
  );
}

/**
 * Pressing the owl (lib/jelly.ts): she squashes under the finger; let go and she hops, stretched in the air and
 * squashed as she lands. Her head is a second spring, so it nods a beat after her body lands, and her ear tufts a
 * third, so they flick last. (In SVG units: the lens is 100 across. Her own moves in owl.css carry on round this.)
 */
function useOwlJelly(live: boolean) {
  const body = useRef<SVGGElement>(null), head = useRef<SVGGElement>(null), tuftL = useRef<SVGPathElement>(null), tuftR = useRef<SVGPathElement>(null);
  const st = useRef<{ sq: Spring; hy: Spring; hr: Spring; tf: Spring; y: number; vy: number; air: boolean; t0: number; off: (() => void) | null } | null>(null);
  st.current ??= { sq: new Spring(0, JELLY.press.k, damp(JELLY.press.k, 0.3)), hy: new Spring(0, 150, damp(150, 0.24)), hr: new Spring(0, 150, damp(150, 0.24)), tf: new Spring(0, 260, damp(260, 0.18)), y: 0, vy: 0, air: false, t0: 0, off: null };
  useEffect(() => () => { const s = st.current; s?.off?.(); if (s) s.off = null; }, []);
  const draw = () => {
    const s = st.current!;
    const sq = s.sq.x, stretch = s.air ? clamp(-s.vy / 170 * 0.08, -0.06, 0.08) : 0;
    body.current?.setAttribute("transform", `translate(50 84) translate(0 ${s.y}) scale(${1 + 0.1 * sq - stretch * 0.6} ${1 - 0.12 * sq + stretch}) translate(-50 -84)`);
    head.current?.setAttribute("transform", `translate(0 ${clamp(s.hy.x, -5, 6)}) rotate(${clamp(s.hr.x, -12, 12)} 50 46)`);
    const t = clamp(s.tf.x, -1, 1) * 18;
    tuftL.current?.setAttribute("transform", `rotate(${-t} 39 28)`);
    tuftR.current?.setAttribute("transform", `rotate(${t} 61 28)`);
  };
  const wake = () => {
    const s = st.current!;
    if (s.off) return;
    s.off = onFrame((dt) => {
      if (reducedMotion()) { s.sq.snap(0); s.hy.snap(0); s.hr.snap(0); s.tf.snap(0); s.y = 0; s.air = false; }
      else {
        if (s.air) {
          s.vy += 1400 * dt;
          s.y += s.vy * dt;
          // Landing: the body squashes, the head drops a beat later, the tufts flick.
          if (s.y >= 0) { s.y = 0; s.air = false; s.sq.v += s.vy * 0.05; s.hy.v += s.vy * 0.5; s.tf.v += s.vy * 0.08; s.vy = 0; }
        }
        const v0 = s.sq.v;
        s.sq.step(dt);
        s.hy.v += ((s.sq.v - v0) / dt) * 0.012 * dt;
        s.hy.step(dt); s.hr.step(dt);
        s.tf.v += -s.hy.v * 0.6 * dt;
        s.tf.step(dt);
      }
      draw();
      if (!s.air && s.sq.target === 0 && [s.sq, s.hy, s.hr, s.tf].every((x) => x.resting)) { s.off?.(); s.off = null; }
    });
  };
  const down = (e: React.PointerEvent) => {
    if (!live || e.button !== 0 || reducedMotion()) return;
    const s = st.current!;
    s.t0 = performance.now();
    s.sq.target = 1;
    wake();
    const up = () => {
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      setTimeout(() => {
        s.sq.target = 0;
        if (!s.air) { s.air = true; s.vy = -165 - 30 * s.sq.x; s.hr.v += (Math.random() < 0.5 ? -1 : 1) * 60; }
        wake();
      }, Math.max(0, PRESS_PEAK_MS * 2 - (performance.now() - s.t0)));
    };
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  };
  return { body, head, tuftL, tuftR, down };
}
