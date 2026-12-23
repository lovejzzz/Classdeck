"use client";
// zoom-safe: drawn into <body> over the page (not zoomed), or into the Preview's box in the box's own pixels; the pack and
// the row's cards are placed from screen rects only, and the pointer is a fraction of the stage's own box.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PackArt, packSize, type PackInfo } from "./LessonPack";
import { Theatre, canPlay } from "@/lib/openings/theatre";

// A pack that opens with one of the 3D openings (lib/openings): it's picked up as it lies on the page, the stage takes
// over with the same pack at the same place, and at the end its cards lie exactly on the lesson's own.

const EAR = "qh-opening-sound";
const heard = () => { try { return localStorage.getItem(EAR) !== "off"; } catch { return true; } };
const PAPER = "#f5f5f3"; // the stage's own daylight (lib/openings/engine.js)
const frames = (n: number) => new Promise<void>((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface ShowProps {
  opening: string; info: PackInfo; size: { w: number; h: number }; faces: React.ReactNode[];
  /** The lesson: what's made anew for each pack is made from it. */
  seed: string;
  /** Where the pack lies: in the stage's own pixels. */
  from: { left: number; top: number; width: number; height: number };
  /** The Preview's box; without one, the whole window. */
  box?: { w: number; h: number };
  /** The row's own cards: the opening's land on them. */
  targets?: () => (DOMRect | null)[];
  /** The Preview keeps one stage for all it plays. */
  theatre?: { current: Theatre | null };
  /** The row shows from now on (its cards lie under these). */
  onReveal?: () => void;
  onDone: () => void;
  /** It can't be shown here: the pack is at this place now. */
  onFail: (at: DOMRect) => void;
}

export function PackShow(props: ShowProps) {
  const { info, size, faces, from, box } = props;
  const root = useRef<HTMLDivElement>(null), veil = useRef<HTMLDivElement>(null), pack = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const [ear, setEar] = useState<boolean | null>(null); // the sound button: null while there's none to hear
  const loud = useRef(true), hush = useRef(() => {});
  const P = packSize(size);
  const W = box?.w ?? (typeof window === "undefined" ? 1200 : window.innerWidth), H = box?.h ?? (typeof window === "undefined" ? 800 : window.innerHeight);
  const live = useRef(props);
  useEffect(() => { live.current = props; });

  useEffect(() => {
    const { opening, seed, theatre: kept, targets } = live.current;
    const el = root.current!, pk = pack.current!;
    let alive = true, over = false, playing = false, t = 0, last = 0, rate = 1, slow = 0, count = 0, raf = 0;
    const show = kept ? (kept.current ??= new Theatre()) : new Theatre();
    const keys = new Set<string>(), ptr: [number, number] = [0, -3.4];
    loud.current = heard();

    const quiet = () => show.stage?.game?.sound?.stop();
    hush.current = quiet;
    const skip = () => { if (over || !alive) return; over = true; playing = false; quiet(); live.current.onReveal?.(); live.current.onDone(); };
    const fail = () => { if (over || !alive) return; over = true; playing = false; live.current.onFail(pk.getBoundingClientRect()); };
    const game = () => { const g = show.stage?.game; return playing && g && g.live(t) ? g : null; };

    const where = (e: PointerEvent) => {
      const g = game(), S = show.stage; if (!g || !S) return;
      const r = el.getBoundingClientRect();
      ptr[0] = (((e.clientX - r.left) / r.width) * 2 - 1) * 5 * S.asp;
      ptr[1] = (1 - ((e.clientY - r.top) / r.height) * 2) * 5 + (e.pointerType === "touch" ? 1.6 : 0); // the ship flies above the finger
      g.aim(t, ...ptr);
    };
    const wake = () => { if (loud.current) show.stage?.game?.sound?.wake(); };
    const down = (e: PointerEvent) => {
      wake();
      const g = game();
      if (g) { where(e); g.bomb(t); } else if (playing) rate = 4;
    };
    const key = (e: KeyboardEvent) => {
      if (box) return; // (In Preview the window's own keys stay as they are.)
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); skip(); return; }
      if ((e.target as HTMLElement)?.closest?.("[data-ear]")) return;
      const g = game();
      if (g && (e.key.startsWith("Arrow") || e.key === " ")) { e.preventDefault(); e.stopPropagation(); if (e.key === " ") { if (!e.repeat) g.bomb(t); } else keys.add(e.key); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); wake(); if (playing) rate = 4; }
    };
    const keyUp = (e: KeyboardEvent) => { keys.delete(e.key); };
    const still = (e: Event) => { if (!box) e.preventDefault(); }; // the row must not scroll away under the cards
    const size0 = { w: window.innerWidth, h: window.innerHeight };
    const turned = () => { if (!box && (window.innerWidth !== size0.w || Math.abs(window.innerHeight - size0.h) > 120)) skip(); };
    const hidden = () => { if (document.hidden) quiet(); };
    const lost = (e: Event) => { e.preventDefault(); if (kept) kept.current = null; skip(); };
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", where); el.addEventListener("wheel", still, { passive: false });
    window.addEventListener("keydown", key, true); window.addEventListener("keyup", keyUp); window.addEventListener("resize", turned); window.addEventListener("pagehide", quiet); document.addEventListener("visibilitychange", hidden);
    show.canvas.addEventListener("webglcontextlost", lost);

    const step = (now: number) => {
      if (!playing || !alive) return;
      const S = show.stage!, gap = now - last, d = Math.max(0, Math.min(0.05, gap / 1000)); last = now;
      // Much too slow after all: straight to the cards rather than a slideshow.
      if (!document.hidden && gap < 1000) { slow = slow * 0.95 + gap * 0.05; if (++count > 60 && slow > 130) { skip(); return; } }
      const g = game();
      if (g) {
        rate = 1;
        if (keys.size) {
          const v = 11 * d, x = +keys.has("ArrowRight") - +keys.has("ArrowLeft"), y = +keys.has("ArrowUp") - +keys.has("ArrowDown");
          ptr[0] = Math.max(-S.asp * 5, Math.min(S.asp * 5, ptr[0] + x * v)); ptr[1] = Math.max(-4.2, Math.min(-0.5, ptr[1] + y * v)); g.aim(t, ...ptr);
        }
      }
      el.style.cursor = g ? "none" : "pointer";
      t += d * rate;
      const end = S.game ? S.game.length(t) : show.effect!.dur;
      if (t >= end) { t = end; playing = false; }
      S.draw(t);
      if (loud.current) S.game?.sound?.tick(t, playing, rate);
      if (playing) raf = requestAnimationFrame(step); else void finish();
    };
    const finish = async () => {
      el.style.cursor = "";
      if (box) { await wait(1300); if (!alive || over) return; over = true; live.current.onDone(); return; }
      live.current.onReveal?.();
      await frames(2);
      if (!alive) return;
      // (Out of the stage's daylight into a dark page: slowly, so that it isn't a flash.)
      await el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: document.documentElement.dataset.theme === "dark" ? 900 : 240, easing: "linear", fill: "forwards" }).finished.catch(() => {});
      if (alive && !over) { over = true; live.current.onDone(); }
    };

    (async () => {
      if (!canPlay()) { fail(); return; }
      // Picked up, to where and as big as the stage has it at its first moment (Stage.lift).
      const z0 = from.width / P.w, z1 = (0.38 * H) / P.h, x = from.left + from.width / 2 - W / 2, y = from.top + from.height / 2 - H / 2;
      const at = (x: number, y: number, r: number, s: number) => `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${r}deg) scale(${s})`;
      pk.style.transform = at(x, y, 0, z0);
      veil.current!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, fill: "forwards", easing: "linear" });
      const up = pk.animate([{ transform: at(x, y, 0, z0) }, { transform: at(x * 0.4, y * 0.3, box ? 0 : -3, (z0 + z1) / 2), offset: 0.55 }, { transform: at(0, 0, 0, z1) }], { duration: box ? 380 : 560, easing: "cubic-bezier(.2,.75,.25,1)", fill: "forwards" });
      const look = JSON.stringify([info.cover, info.title, info.eyebrow, info.date, info.count, info.tints, faces.length, box ? 1 : 0]);
      const ready = show.ready({ opening, cover: info.cover, pack: pk.firstElementChild as HTMLElement, faces: cards.current.filter(Boolean).slice(0, 12) as HTMLElement[], tints: info.tints, seed, w: W, h: H, corner: 14 / size.w, look }).catch(() => false);
      const [ok] = await Promise.all([Promise.race([ready, wait(7000).then(() => false)]), up.finished.catch(() => null)]);
      if (!alive || over) return;
      if (!ok) { fail(); return; }
      if (process.env.NODE_ENV !== "production") (window as unknown as { qhShow?: Theatre }).qhShow = show; // (for checks)
      show.landOn(targets && !box ? () => live.current.targets!() : null, W, H);
      el.prepend(show.canvas);
      const S = show.stage!;
      S.game?.reset(); S.draw(0);
      await frames(1);
      show.canvas.style.opacity = "1";
      await frames(1);
      if (!alive || over) return;
      pk.style.zIndex = "60";
      pk.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards", easing: "linear" });
      setEar(S.game?.sound ? loud.current : null); wake();
      playing = true; last = performance.now(); raf = requestAnimationFrame(step);
    })();

    return () => {
      alive = false; playing = false; cancelAnimationFrame(raf); quiet();
      el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", where); el.removeEventListener("wheel", still);
      window.removeEventListener("keydown", key, true); window.removeEventListener("keyup", keyUp); window.removeEventListener("resize", turned); window.removeEventListener("pagehide", quiet); document.removeEventListener("visibilitychange", hidden);
      show.canvas.removeEventListener("webglcontextlost", lost);
      show.canvas.style.opacity = "0"; show.canvas.remove();
      if (!kept) show.dispose();
    };
    // Runs once, for the pack it was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stage = (
    <div ref={root} data-pack-show={props.opening} className={`${box ? "absolute" : "fixed z-[70]"} inset-0 touch-none select-none overflow-hidden`} style={{ cursor: "pointer" }}>
      <div ref={veil} aria-hidden="true" className="absolute inset-0" style={{ opacity: 0, background: PAPER }} />
      {/* The cards' own faces, for the stage to take pictures of: on screen (some draw only there), never seen. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ opacity: 0 }}>
        {faces.slice(0, 12).map((f, i) => (
          <div key={i} ref={(e) => { cards.current[i] = e; }} className="absolute left-0 top-0 overflow-hidden" style={{ width: size.w, height: size.h }}>{f}</div>
        ))}
      </div>
      <div ref={pack} aria-hidden="true" className="absolute will-change-transform" style={{ left: W / 2 - P.w / 2, top: H / 2 - P.h / 2, width: P.w, height: P.h, zIndex: 40, transform: `translate(${from.left + from.width / 2 - W / 2}px,${from.top + from.height / 2 - H / 2}px) scale(${from.width / P.w})` }}>
        <PackArt info={info} size={size} />
      </div>
      {ear !== null && (
        <button type="button" data-ear aria-label={ear ? "Sound off" : "Sound on"} aria-pressed={ear} title={ear ? "Sound off" : "Sound on"}
          onPointerDown={(e) => e.nativeEvent.stopImmediatePropagation()}
          onClick={(e) => { e.stopPropagation(); const on = !loud.current; loud.current = on; setEar(on); if (!on) hush.current();  try { localStorage.setItem(EAR, on ? "on" : "off"); } catch {} }}
          className="absolute right-3 top-3 z-[70] flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/60">
          <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 6v4h2.500L8 13V3L4.500 6z" fill="currentColor" /><path d={ear ? "M10.500 5.800a3 3 0 0 1 0 4.400M12.500 3.800a6 6 0 0 1 0 8.400" : "M11 6l4 4M15 6l-4 4"} /></svg>
        </button>
      )}
    </div>
  );
  return box ? stage : createPortal(stage, document.body);
}
