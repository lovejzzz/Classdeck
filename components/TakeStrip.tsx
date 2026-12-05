"use client";
// zoom-safe: the pointer is used as a fraction of the strip's width on the screen. (See lib/zoom.ts.)

import { useEffect, useRef, useState } from "react";
import { framesOf, waveOf } from "@/lib/trim";
import { Icon } from "./Icon";

const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
/** The shortest take you can trim to, in seconds. */
const LEAST = 0.5;
/** Moves a player (outside the component, so React doesn't treat the player as its own state). */
function goTo(m: HTMLMediaElement | null | undefined, v: number) {
  if (m) m.currentTime = v;
}

/**
 * Plays a take and trims it: a strip of little frames (a video) or the sound's wave (audio), held by a
 * dark bracket. Pull either side in; what's cut greys out, and play only plays what's kept.
 */
export function TakeStrip({ blob, media, video, duration, range, onRange, mirror = false }: {
  blob: Blob;
  /** The <video> or <audio> that plays the take. */
  media: React.RefObject<HTMLMediaElement | null>;
  video: boolean;
  /** Show the frames as in a mirror (a camera take, saved that way). */
  mirror?: boolean;
  duration: number;
  range: [number, number];
  onRange: (r: [number, number]) => void;
}) {
  const [a, b] = range;
  const track = useRef<HTMLDivElement>(null);
  const [frames, setFrames] = useState<string[]>([]);
  const [wave, setWave] = useState<number[]>([]);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [drag, setDrag] = useState<"a" | "b" | null>(null);
  const ab = useRef(range);
  useEffect(() => { ab.current = range; }, [range]);

  // The pictures or the wave, worked out once per take.
  useEffect(() => {
    let off = false;
    (video ? framesOf(blob, 12).then((f) => !off && setFrames(f)) : waveOf(blob, 72).then((w) => !off && setWave(w))).catch(() => {});
    return () => { off = true; };
  }, [blob, video]);

  // Follow the player, and stop it at the end of what's kept.
  useEffect(() => {
    const m = media.current;
    if (!m) return;
    let raf = 0;
    const tick = () => {
      const [, end] = ab.current;
      if (!m.paused && m.currentTime >= end) { m.pause(); m.currentTime = end; }
      setT(m.currentTime);
      raf = requestAnimationFrame(tick);
    };
    const on = () => setPlaying(true), off = () => setPlaying(false);
    m.addEventListener("play", on);
    m.addEventListener("pause", off);
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); m.removeEventListener("play", on); m.removeEventListener("pause", off); };
  }, [media]);

  function toggle() {
    const m = media.current;
    if (!m) return;
    if (!m.paused) return m.pause();
    if (m.currentTime < a || m.currentTime >= b - 0.05) goTo(m, a);
    m.play().catch(() => {});
  }
  const at = (x: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((x - r.left) / r.width) * duration));
  };
  function seek(v: number) {
    goTo(media.current, Math.max(a, Math.min(b, v)));
  }
  function move(which: "a" | "b", v: number) {
    const next: [number, number] = which === "a" ? [Math.max(0, Math.min(v, b - LEAST)), b] : [a, Math.min(duration, Math.max(v, a + LEAST))];
    onRange(next);
    // Show the frame at the end being moved.
    media.current?.pause();
    goTo(media.current, which === "a" ? next[0] : next[1]);
  }
  function grab(which: "a" | "b") {
    return (e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag(which);
    };
  }
  const pct = (v: number) => `${(v / Math.max(0.001, duration)) * 100}%`;
  const handle = (which: "a" | "b") => {
    const v = which === "a" ? a : b;
    return (
      <div role="slider" tabIndex={0} aria-label={which === "a" ? "Start" : "End"} aria-valuemin={0} aria-valuemax={Math.round(duration * 10) / 10} aria-valuenow={Math.round(v * 10) / 10} aria-valuetext={fmt(v)}
        onPointerDown={grab(which)}
        onPointerMove={(e) => drag === which && move(which, at(e.clientX))}
        onPointerUp={() => setDrag(null)}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 1 : 0.1;
          if (e.key === "ArrowLeft") { e.preventDefault(); move(which, v - step); }
          if (e.key === "ArrowRight") { e.preventDefault(); move(which, v + step); }
        }}
        className={`group absolute -bottom-[3px] -top-[3px] z-[2] flex w-3.5 cursor-ew-resize touch-none items-center justify-center bg-ink outline-none ${which === "a" ? "rounded-l-[9px]" : "rounded-r-[9px]"}`}
        style={{ left: which === "a" ? `calc(${pct(v)} - 14px)` : pct(v) }}>
        <span className="h-3.5 w-[2px] rounded-full bg-white" />
        <span className={`pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-ink px-1.5 py-0.5 font-mono text-[11px] text-white transition-opacity ${drag === which ? "opacity-100" : "opacity-0 group-focus-visible:opacity-100"}`}>{fmt(v)}</span>
      </div>
    );
  };

  return (
    <div className="flex items-center gap-3">
      <button onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="press flex h-9 w-9 flex-none items-center justify-center rounded-full bg-lane text-ink hover:bg-line">
        {playing ? <span className="flex gap-[3px]"><span className="h-3 w-[3px] rounded-sm bg-ink" /><span className="h-3 w-[3px] rounded-sm bg-ink" /></span> : <Icon name="play" size={14} />}
      </button>
      <div className="relative mx-3.5 h-11 flex-1">
        <div ref={track} onPointerDown={(e) => seek(at(e.clientX))} className="absolute inset-0 flex cursor-pointer overflow-hidden rounded-lg bg-[#f0f0ee]">
          {video
            ? frames.map((f, i) => (
                // eslint-disable-next-line @next/next/no-img-element
                f ? <img key={i} src={f} alt="" draggable={false} className={`h-full min-w-0 flex-1 object-cover ${mirror ? "-scale-x-100" : ""}`} /> : <span key={i} className="flex-1" />
              ))
            : wave.map((v, i) => (
                <span key={i} className="flex min-w-0 flex-1 items-center justify-center">
                  <span className="w-[60%] rounded-full bg-ink/30" style={{ height: `${v * 80}%` }} />
                </span>
              ))}
        </div>
        {/* What's cut, greyed out. */}
        <div className="pointer-events-none absolute inset-y-0 left-0 rounded-l-lg bg-white/75" style={{ width: pct(a) }} />
        <div className="pointer-events-none absolute inset-y-0 right-0 rounded-r-lg bg-white/75" style={{ width: `calc(100% - ${pct(b)})` }} />
        {/* The bracket around what's kept. */}
        <div className="pointer-events-none absolute -bottom-[3px] -top-[3px] rounded-[9px] border-y-[3px] border-ink" style={{ left: `calc(${pct(a)} - 14px)`, width: `calc(${pct(b - a)} + 28px)` }} />
        {handle("a")}
        {handle("b")}
        <div className="pointer-events-none absolute -bottom-1.5 -top-1.5 z-[1] w-[2px] -translate-x-1/2 rounded-full bg-bad" style={{ left: pct(Math.min(duration, t)) }} />
      </div>
    </div>
  );
}
