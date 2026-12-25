"use client";
// zoom-safe: the pointer is taken as a fraction of the card's box (pointer and box both on the screen), never mixed with page pixels;
// the box against its page size only says how finely to draw.

import { useEffect, useRef } from "react";
import { FINISHES, HALF_FOILS, skinPicture } from "@/lib/finishes";
import { SCENES } from "./scenes";
import { SKINS } from "./skins";

type Said = { ok: boolean; cover: boolean; calm: boolean; /** What the hand has brought about on it, while it lasts (a fish has eaten). */ did?: string | null } & Due;
/** How soon the hand will bring something about if it goes on as it does: in seconds, or how much of the way it has come (0–1). Null: it won't. */
export type Due = { due?: number | null; part?: number | null };
type Ctl = { draw: (t: number, s: { tilt: { x: number; y: number }; vel: number; ptr: { x: number; y: number } | null; down: boolean; reduced: boolean; cursor: string | null; scale: number; fine: number; sure: boolean; /** How far behind the hour it is (ms). */ late: number }) => Said };

// However many cards are on screen, only a few that aren't under the pointer are drawn in any one frame, those that have
// waited longest first: a full map keeps scrolling smoothly. (A collector card costs more to draw than a foil.)
// When frames start to come late there are fewer of them, so the one under the pointer stays smooth on any computer.
const PER_FRAME = 5;
let room = PER_FRAME, at = 0;
function tick(t: number) { const gap = t - at; if (!gap) return; at = t; room = gap > 22 && gap < 500 ? Math.max(1, room - 1) : Math.min(PER_FRAME, room + .02); }
let now = 0, drawn = 0, wait = 0, waited = 0;
function turn(t: number, last: number, cost: number): boolean {
  if (t !== now) { now = t; drawn = 0; wait = waited; waited = 0; }
  const age = t - last;
  if (drawn >= room || (last && age < wait * .8)) { waited = Math.max(waited, Math.min(age, 1000)); return false; }
  drawn += cost; return true;
}

// How big a page pixel is on the screen, in steps (so a map being zoomed doesn't redraw every card at every size).
const STEPS = [.2, .35, .5, .75, 1, 1.5, 2];
const stepOf = (k: number) => STEPS.find((x) => x >= k * .97) ?? 2;

/**
 * A live finish drawn over the whole of its parent (lib/finishes.ts): it follows the pointer over the card and leans
 * with it. It is drawn only while on screen, at full rate under the pointer and a calmer one otherwise; one that doesn't
 * move by itself rests, undrawn, until the pointer comes, and with reduced motion they all do. It is drawn as fine as it
 * shows: a map zoomed out needs fewer dots, zoomed in more. Without WebGL (or before it starts) the parent's own
 * background, the finish's cover, shows instead.
 */
export function LiveFinish({ id, seed = 7, card, className, host: hostSel, fine = 1, sure = false, hold, laid, dues }: { /** Told under its id, frame by frame, how soon it answers. */ dues?: Map<string, Due>; /** Laid out this many times as large as the card (and scaled back by whoever does so). */ laid?: number; /** While true it stands still, as it was; let go, it moves off again gently from there (a picture taken of it goes on being true). */ hold?: { readonly current: boolean }; /** A hand at rest is always answered (otherwise now and then it isn't). */ sure?: boolean; /** A collector card shown small: a part of the dots is enough (1: all). */ fine?: number; id: string; seed?: number; /** The card's own id: its views share one life (a collector card's cat is the same cat on the map and in its window). */ card?: string; className?: string; /** The element whose pointer it follows (closest match), when that isn't a [data-finish-host] above it. */ host?: string }) {
  const ref = useRef<HTMLCanvasElement>(null), dots = useRef(fine);
  useEffect(() => { dots.current = fine; }, [fine]);
  useEffect(() => {
    const cv = ref.current, spec = FINISHES[id] ?? HALF_FOILS[id];
    if (!cv || !spec) return;
    const host = ((hostSel ? cv.closest(hostSel) : null) ?? cv.closest("[data-finish-host]") ?? cv.parentElement!) as HTMLElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const heavy = !!spec.scene;
    let ctl: Ctl | null = null, raf = 0, alive = true, visible = true, near = true, hot = false, last = 0, dirty = true, calm = false, shown = false, still = false, rate = 33, scale = 1, sized = 0;
    let ptr: { x: number; y: number } | null = null, down = false, lean = 1;
    // Its own time, which can stand still (`hold`): how far it has come, how fast it goes, how far behind the hour that leaves it.
    let own = 0, seen = 0, pace = 1, late = 0;
    const tilt = { x: 0, y: 0 }, v = { x: 0, y: 0 }, goal = { x: 0, y: 0 };
    // Something on the card may settle on a still pointer (the butterflies). A page can't draw over the real one, so the card
    // draws its own under the visitor and the real one is away until the hand moves.
    let told: string | null = null, cursor: string | null = null, away = false, sx = 0, sy = 0;
    const lift = () => { if (away) { away = false; host.classList.remove("cursor-away"); } };
    const move = (e: PointerEvent) => {
      if (away && Math.hypot(e.clientX - sx, e.clientY - sy) > 4) lift();
      if (!away) { sx = e.clientX; sy = e.clientY; }
      if (heavy) { const c = e.pointerType === "mouse" && !e.buttons && e.target instanceof Element ? (away ? cursor : getComputedStyle(e.target).cursor) : null; cursor = c === "auto" ? "default" : c; }
      const r = host.getBoundingClientRect(); if (!r.width || !r.height) return;
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      // (A foil behind the picture only: the pointer is where it is over that part, and the lean is the whole card's.)
      const c = cv.getBoundingClientRect(); ptr = !c.width || !c.height ? { x, y } : { x: (e.clientX - c.left) / c.width, y: (e.clientY - c.top) / c.height }; goal.x = (Math.max(0, Math.min(1, x)) - .5) * 1.1 * lean; goal.y = (Math.max(0, Math.min(1, y)) - .5) * 1.1 * lean; hot = true; dirty = true;
      down = e.pointerType !== "touch" && e.buttons > 0; // (A finger is always down: it counts as a hand.)
    };
    const touch = (e: PointerEvent) => { if (e.pointerType === "touch") move(e); }, up = () => { down = false; };
    const leave = () => { lift(); dues?.delete(id); down = false; hot = false; ptr = null; goal.x = goal.y = 0; dirty = true; };
    host.addEventListener("pointermove", move); host.addEventListener("pointerleave", leave); host.addEventListener("pointercancel", leave); host.addEventListener("pointerdown", touch); host.addEventListener("pointerup", up);
    window.addEventListener("blur", lift); document.addEventListener("visibilitychange", lift); host.addEventListener("pointerdown", lift);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (!visible) lift(); }); io.observe(cv);
    // (Drawn once a little before it comes on screen, so it never arrives as a plain colour.)
    const soon = new IntersectionObserver(([e]) => { near = e.isIntersecting; }, { rootMargin: "400px", scrollMargin: "400px" } as IntersectionObserverInit); soon.observe(cv);
    const ro = new ResizeObserver(() => { dirty = true; }); ro.observe(cv);
    // Where it can't be drawn (no WebGL), its picture instead.
    const settle = () => { const u = skinPicture(id); if (u) cv.style.background = u; cv.style.opacity = u ? "1" : "0"; };
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame); tick(t);
      if (!ctl || (!visible && (shown || !near))) return;
      const kept = !!hold?.current && shown, gap = seen ? t - seen : 0; seen = t;
      if (!hold || !own) own = t; else { pace = kept ? 0 : Math.min(1, pace + gap / 900); own += gap * pace; late = kept ? late + gap : late * Math.exp(-gap / 700); }
      if (kept && !dirty) return;
      if (!heavy && t - sized > 400) { sized = t + (seed % 7) * 20; const k = stepOf(cv.getBoundingClientRect().width / (cv.clientWidth || 1)); if (k !== scale) { scale = k; dirty = true; } }
      if (reduced && heavy && t - last > 20000) dirty = true; // (The watch still tells the time.)
      if (!dirty && (reduced || (still && calm))) return;
      // Off the pointer, and settled again after it, a calmer rate is plenty.
      if (shown && !hot && !dirty && (heavy || calm) && (t - last < rate || !turn(t, last, heavy ? 1 : .4))) return;
      const dt = Math.min(50, t - (last || t - 16)) / 16.7; last = t;
      let level = true;
      if (reduced) { tilt.x = goal.x; tilt.y = goal.y; v.x = v.y = 0; }
      else for (const a of ["x", "y"] as const) {
        v[a] += (goal[a] - tilt[a]) * .055 * dt; v[a] *= Math.pow(heavy ? .7 : .84, dt); // (A room to look into comes round without swinging past.)
        tilt[a] += v[a] * dt;
        if (Math.abs(goal[a] - tilt[a]) < .0006 && Math.abs(v[a]) < .0006) { tilt[a] = goal[a]; v[a] = 0; } else level = false;
      }
      try {
        const said = ctl.draw(own, { tilt, vel: Math.hypot(v.x, v.y), ptr, down, reduced, cursor, scale, fine: dots.current, sure, late });
        if (!said.ok) return; // (Still being made ready: the cover shows till then.)
        if (!shown) { shown = true; cv.style.opacity = "1"; }
        if ((said.did ?? null) !== told) { told = said.did ?? null; host.dispatchEvent(new CustomEvent("finish-did", { detail: told, bubbles: true })); }
        if (dues && ptr) dues.set(id, { due: said.due, part: said.part });
        dirty = false; calm = level && said.calm;
        if (said.cover && ptr && cursor) { if (!away) { away = true; host.classList.add("cursor-away"); } } else lift();
      } catch (e) { console.warn(`The ${id} finish can't be drawn here:`, e); ctl = null; lift(); settle(); }
    };
    Promise.all([import("./engine.js"), (spec.scene ? SCENES[spec.scene] : SKINS[id])?.().then((x) => x.default)]).then(([{ createFinish }, picture]) => {
      if (!alive) return;
      const p = picture as { still?: boolean; rate?: number; lean?: number } | undefined; lean = p?.lean ?? 1; still = !heavy && !!p?.still; rate = (!heavy && p?.rate) || 33;
      try { ctl = createFinish(cv, spec, seed, picture ?? "", card) as Ctl | null; } catch { ctl = null; }
      if (ctl) raf = requestAnimationFrame(frame); else settle();
    }).catch(() => {}); // (Its file didn't come, offline or after an update: the cover stays.)
    return () => { alive = false; lift(); window.removeEventListener("blur", lift); document.removeEventListener("visibilitychange", lift); host.removeEventListener("pointerdown", lift); cancelAnimationFrame(raf); io.disconnect(); soon.disconnect(); ro.disconnect(); host.removeEventListener("pointermove", move); host.removeEventListener("pointerleave", leave); host.removeEventListener("pointercancel", leave); host.removeEventListener("pointerdown", touch); host.removeEventListener("pointerup", up); };
  }, [id, seed, card, hostSel, sure, hold, dues]);
  return <canvas ref={ref} data-laid={laid} aria-hidden="true" className={className ?? "pointer-events-none absolute inset-0 h-full w-full"} style={{ opacity: 0, transition: "opacity .4s" }} />;
}
