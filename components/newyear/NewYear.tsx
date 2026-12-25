"use client";
// zoom-safe: drawn into <body> (not zoomed), in the window's own pixels throughout.

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FINISHES, skinPicture } from "@/lib/finishes";
import { flatPack } from "@/lib/openings/ny-art";
import { Theatre, canPlay } from "@/lib/openings/theatre";
import { reducedMotion } from "@/lib/spring";
import { toAsh } from "./ash";
import { burst, FLIES, LASTS, Leave, SPOTS } from "./leave";
import { cardColorById } from "./cards";
import { NewYearSound } from "./sound";
import { clicked, mild, nextLine, nudged, quick, riddled, speaks } from "./words";
import { LogoMark } from "../Logo";
import { kitType } from "../finish/FinishFace";
import { LiveFinish, type Due } from "../finish/LiveFinish";
import { FAMILY } from "../fonts";
import "./new-year.css";

// The New Year welcome: a dark window with a greeting; entered (which is also what lets a browser sound), the night comes up out of the dark, and a red and gold pack breaks out of a lake at midnight (lib/openings/ny.js). Pressed, it goes up as a
// firework and nine collector cards come down, laid in a row; the one picked is large and alive, to play with. A pointer
// that isn't the visitor's shows how once, then it's their turn; after that Collect All comes up out of the lake. It closes each into the round sample it is in a card's colours, so it's known again there.

/** How long it's said (ms) when no pointer is on the card: under one, it stays until that leaves. */
const SAID = 3800;
/** These want to be moved, not waited on. */
const MOVED = ["c-bottle", "c-cat"];
/** How large each card's lettering is beside the others at the same size. */
const SET: Record<string, number> = { "c-geode": 0.88, "c-library": 1.12, "c-paper-canyon": 1.12, "c-bottle": 1.02, "c-morpho": 1.3, "c-koi": 1.02, "c-cereus": 1.28, "c-cat": 1.08, "c-movement": 1 };
/** The nine, as they lie. The one in the middle shows how to look: a pointer that keeps still. */
const NINE = ["c-geode", "c-library", "c-paper-canyon", "c-bottle", "c-morpho", "c-koi", "c-cereus", "c-movement", "c-cat"];
/** With a finger: a butterfly only sits on a real pointer, so the watch is in the middle: it answers at once, and again as often as it's asked. */
const byTouch = () => window.matchMedia("(hover: none)").matches, byHand = () => (byTouch() ? NINE.map((c, i) => (i === 4 ? NINE[7] : i === 7 ? NINE[4] : c)) : NINE);
/** The round each closes to: its middle and its radius, in widths of the card (as public/skins/…-dot.webp are cut). */
const ROUND: Record<string, number[]> = { "c-geode": [0.5, 0.68, 0.32], "c-library": [0.5, 0.693, 0.36], "c-paper-canyon": [0.5, 0.573, 0.38], "c-bottle": [0.5, 0.653, 0.393], "c-morpho": [0.5, 0.64, 0.42], "c-koi": [0.5, 0.627, 0.373], "c-cereus": [0.493, 0.58, 0.36], "c-movement": [0.5, 0.54, 0.367], "c-cat": [0.28, 0.593, 0.26] };
/** How far below the middle the nine lie once collected (a part of the window's height): under the fireworks. */
const KEPT = 0.13;
/** Where on the middle card the showing pointer comes to rest, how long it takes to get there, and how long it stays (ms): a finger until the card has answered it, a pointer only long enough to be seen to stop. What comes of that is for their own. */
const SPOT = { x: 0.85, y: 0.46 }, GLIDE = 1300, REST = () => (byTouch() ? 2900 : 1300);
/** How still a hand is that rests: it may tremble this much (px, as scenes/gl.js has it), and is taken to rest after this long (ms). */
const TREMBLE = 4, STILL = 180;
/** The showing pointer. */
const GUIDE = 1.9, ARROW = "M5 4.45L13.05 12.5Q13.6 13.1 13.35 13.6Q13.1 14 12.6 14L10 14L11.78 18.05A1.02 1.02 0 0 1 9.9 18.85L8.05 14.85L6.25 16.45Q5.7 16.8 5.3 16.5Q5 16.3 5 15.8Z";
const FIRST = 4, N = NINE.length, LANDED = 7.9;
type State = { go: number | null; fin: number | null; mx: number; my: number; hide: boolean; in: number; rip?: { x: number; y: number; at: number; off?: number } | null; out?: { at: number } };

/** Where everything stands in a window of this size, from its middle. */
function lay(w: number, h: number, on: number) {
  const phone = w < 640, big = Math.round(Math.min(300, (h * 0.5) / 1.4, w * 0.64)), gap = phone ? 10 : 14;
  const small = Math.round(Math.max(56, Math.min(big * 0.44, (w - 72 - big) / (N - 1) - gap))), all = big + (N - 1) * (small + gap);
  // (All of them in view, the picked one growing where it lies; on a narrow window the picked one is in the middle.)
  const shift = all > w - 48 ? -((on - (N - 1) / 2) * (small + gap)) : 0, top = -h * 0.02;
  return { big, small, top, x: (i: number) => (i - (N - 1) / 2) * (small + gap) + (i < on ? -1 : i > on ? 1 : 0) * ((big - small) / 2) + shift, s: (i: number) => (i === on ? 1 : small / big) };
}

type Props = { /** Their first name, if it's known. */ name?: string; onDone: () => void; /** They have come in (or turned away): it has been seen. */ onIn?: () => void; /** Who is here: a teacher picks a card's colours, a learner doesn't, a guest has yet to sign in. */ who?: "teacher" | "learner" | "guest"; /** Straight to the end of it (for trying the way out). */ atEnd?: boolean };
export function NewYear(props: Props) { const [run, setRun] = useState(0), [vol, setVol] = useState(0.7); return <Welcome key={run} {...props} atEnd={props.atEnd && run === 0} entered={run > 0 || !!props.atEnd} vol={vol} setVol={setVol} onAgain={() => setRun(run + 1)} />; }

function Welcome({ name, onDone, onIn, who, atEnd, onAgain, vol, setVol, entered }: Props & { /** Played again: no greeting at the door. */ entered: boolean; onAgain: () => void; /** How loud, 0 to 1 (kept when it's played again). */ vol: number; setVol: (v: number) => void }) {
  const wish = name?.trim() ? `Happy New Year, ${name.trim()}` : "Happy New Year";
  const [CARDS] = useState(byHand);
  const [phase, setPhase] = useState<"wait" | "sealed" | "show" | "hand" | "kept">("wait");
  // The greeting at the door, until Enter; what lies behind it waits.
  const [door, setDoor] = useState(!entered), inside = useRef(entered), start = useRef<() => void>(() => {});
  const [on, setOn] = useState(FIRST), [flat, setFlat] = useState<string | null>(null), [settled, setSettled] = useState(false);
  // How to play: shown by a pointer of our own, then tried, then known (and Collect All comes up).
  const [learn, setLearn] = useState<"show" | "try" | "known">("show"), [up, setUp] = useState(false), [roamed, setRoamed] = useState(false);
  // Once they're theirs: the one opened again from its round sample, to play with some more.
  const [again, setAgain] = useState<number | null>(null), [reopened, setReopened] = useState(false), opened = useRef(false);
  useEffect(() => { opened.current = again !== null; }, [again]);
  // What the large card has to say, once something has come about on it.
  const [line, setLine] = useState<{ id: string; text: string; /** An answer to a poke: it comes at once. */ quick: boolean } | null>(null), doing = useRef<Record<string, string | null>>({}), hush = useRef(0), large = useRef<string | null>(null);
  // Which card the pointer is on (`under`, for the listeners), and which have answered already.
  const [over, setOver] = useState<string | null>(null), under = useRef<string | null>(null), [answered, setAnswered] = useState<string[]>([]);
  // How often each has been tried without an answer, and what's said to a press.
  const [tries, setTries] = useState<Record<string, number>>({}), [tap, setTap] = useState<{ id: string; text: string } | null>(null), tapped = useRef(0);
  const press = useCallback((id: string) => { window.clearTimeout(tapped.current); setTap({ id, text: clicked() }); tapped.current = window.setTimeout(() => setTap(null), 2800); }, []);
  const said1 = useRef({ id: "", what: "", at: 0 }), later = useRef(0), lines = useRef(line), again1 = useRef<(id: string) => void>(() => {});
  useEffect(() => { lines.current = line; }, [line]);
  const heed = useCallback((id: string) => {
    large.current = id; const what = doing.current[id], p = said1.current, t = performance.now(), on = lines.current?.id === id && p.id === id;
    window.clearTimeout(later.current); window.clearTimeout(hush.current);
    if (!speaks(id, what)) { setLine(null); return; }
    // (What's being read isn't snatched away: the next waits its turn, and is said only if it's still so.)
    const wait = on ? (quick(what) ? (p.what === what ? 1600 : 700) : quick(p.what) ? 6000 : p.what === what ? 5000 : mild(what) && mild(p.what) ? 7000 : 2200) - (t - p.at) : 0;
    if (wait > 0) { if (p.what !== what) later.current = window.setTimeout(() => { if (large.current === id && doing.current[id] === what) again1.current(id); }, wait); }
    else { const next = { id, text: nextLine(id, what), quick: quick(what) }; said1.current = { id, what, at: t }; lines.current = next; setLine(next); if (!quick(what)) setAnswered((a) => (a.includes(id) ? a : [...a, id])); }
    if (under.current !== id) hush.current = window.setTimeout(() => setLine(null), SAID);
  }, []);
  useEffect(() => { again1.current = heed; }, [heed]);
  // (Back on a card that's still at it: it goes on talking.)
  const enter = useCallback((id: string) => { under.current = id; setOver(id); if (large.current !== id) return; window.clearTimeout(hush.current); if (MOVED.includes(id) && !lines.current && speaks(id, doing.current[id])) heed(id); }, [heed]);
  // (A finger that lifts was over the card, not the words: they're left a moment to be read.)
  const leave = useCallback((id: string, touch: boolean) => { if (under.current === id) { under.current = null; setOver(null); } window.clearTimeout(hush.current); hush.current = window.setTimeout(() => setLine((l) => (l?.id === id ? null : l)), touch ? 1600 : 120); }, []);
  const sound = useRef<NewYearSound | null>(null), [heard, setHeard] = useState<boolean | null>(null);
  const level = useRef(vol); useEffect(() => { level.current = vol; sound.current?.volume(vol); }, [vol]);
  // Their own pointer (or finger), and the ring that fills around it while they wait for a card's answer.
  const spot = useRef<{ x: number; y: number; touch: boolean } | null>(null), ring = useRef<HTMLDivElement>(null), [dues] = useState(() => new Map<string, Due>()), [filling, setFilling] = useState(false);
  const ghost = useRef<HTMLDivElement>(null), mouse = useRef<HTMLDivElement>(null), go = useRef<HTMLButtonElement>(null), played = useRef(0);
  const [win, setWin] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), blank = useRef<HTMLDivElement>(null), faces = useRef<(HTMLDivElement | null)[]>([]);
  // On the way out: the page shows through, and whatever stood over the lake goes.
  const [out, setOut] = useState(false), left = useRef(false), leaving = useRef<Leave | null>(null), done = useRef(onDone); useEffect(() => { done.current = onDone; }, [onDone]);
  const show = useRef<Theatre | null>(null), st = useRef<State>({ go: null, fin: null, mx: 0, my: 0, hide: false, in: 0 }), clock = useRef(0), now = useRef(phase), rate = useRef(1), hold = useRef(false);
  useEffect(() => { now.current = phase; }, [phase]);
  const L = lay(win.w, win.h, on);

  useEffect(() => {
    let alive = true, raf = 0, last = 0, drawn = 0, gaps = 16, slow = false, skipTo = 0, cues: [string, number][] = [], risen = 0, wet = 1e6;
    const snd = (sound.current = new NewYearSound((h) => { if (alive) setHeard(h); })); snd.prepare(); snd.volume(level.current);
    const T = (show.current = new Theatre()), s = st.current, aim = { x: 0, y: 0 };
    const move = (e: PointerEvent) => { aim.x = (e.clientX / window.innerWidth) * 2 - 1; aim.y = 1 - (e.clientY / window.innerHeight) * 2; };
    const size = () => {
      setWin({ w: window.innerWidth, h: window.innerHeight });
      if (T.stage) { T.stage.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 2)); T.landOn(spots, window.innerWidth, window.innerHeight); T.stage.draw(clock.current); }
    };
    const spots = () => faces.current.map((f) => f?.getBoundingClientRect() ?? null);
    const plain = () => { if (!alive) return; hold.current = false; T.canvas.remove(); setFlat(flatPack(FAMILY.federo).toDataURL()); setPhase((p) => (p === "wait" ? "sealed" : p === "show" ? "hand" : p)); };
    const frame = (at: number) => {
      raf = requestAnimationFrame(frame);
      const d = Math.min(0.05, (at - last) / 1000); last = at;
      clock.current += d * rate.current; const t = clock.current;
      s.mx += (aim.x - s.mx) * Math.min(1, d * 5); s.my += (aim.y - s.my) * Math.min(1, d * 5);
      if (now.current === "wait" && inside.current && t - s.in >= risen) { now.current = "sealed"; setPhase("sealed"); }
      if (inside.current && t - s.in >= wet) { wet = 1e6; snd.play("water"); }
      while (s.go !== null && cues.length && t - s.go >= cues[0][1]) { const [what] = cues.shift()!; if (what !== "music") snd.play(what); else snd.music(); }
      if (s.go !== null && now.current === "show" && t - s.go >= LANDED) { rate.current = 1; now.current = "hand"; setPhase("hand"); skipTo = at + 260; }
      // (The page's own cards come up over the stage's, which are pictures of them just as they stand; then those go, and these come to life.)
      if (skipTo && at > skipTo) { skipTo = 0; s.hide = true; hold.current = false; setSettled(true); }
      if (s.out) {
        const x = t - s.out.at, all = LASTS, el = root.current!; T.stage!.draw(t); leaving.current?.draw(x);
        if (x > all - 0.7) el.style.pointerEvents = "none";
        if (x >= all) { cancelAnimationFrame(raf); el.style.visibility = "hidden"; done.current(); }
        return;
      }
      // The night behind the cards goes on as smoothly as before, unless the computer can't keep up with both.
      if (s.hide && !slow) { gaps += (Math.min(60, d * 1000) - gaps) * 0.04; slow = gaps > 21; }
      if (s.hide && slow && at - drawn < 30) return;
      drawn = at; T.stage!.draw(t);
    };
    window.addEventListener("pointermove", move); window.addEventListener("resize", size);
    const lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(raf); plain(); };
    T.canvas.addEventListener("webglcontextlost", lost);
    (async () => {
      if (reducedMotion() || !canPlay()) { await document.fonts.load(`46px ${FAMILY.federo}`).catch(() => {}); plain(); return; }
      const w = window.innerWidth, h = window.innerHeight, tints = CARDS.map((id) => cardColorById(id).tint);
      const [ny] = await Promise.all([import("@/lib/openings/ny.js"), document.fonts.load(`46px ${FAMILY.federo}`).catch(() => {})]);
      ny.default.font = FAMILY.federo; cues = [...(ny.CUES as [string, number][])]; risen = ny.RISEN; wet = ny.WET;
      // The cards that come down are pictures of these: all nine are waited for, or a stand-in would fall and turn into the card where it lands.
      const till = performance.now() + 9000, drawn = () => faces.current.every((f) => f?.querySelector("canvas")?.style.opacity === "1");
      while (alive && !drawn() && performance.now() < till) await new Promise((r) => setTimeout(r, 60));
      await new Promise((r) => setTimeout(r, 450)); // (Faded in.)
      if (!alive) return;
      hold.current = !atEnd; // They stand still from here until they have landed, so that what lands is what is there.
      const ok = await T.ready({ opening: "newyear", pack: blank.current!, faces: faces.current as HTMLElement[], tints, seed: "2027", w, h, corner: 0.0824, look: "ny" }).catch((e) => { console.warn("The New Year show can't be played here:", e); return false; });
      if (!alive) return;
      if (!ok) { plain(); return; }
      const S = T.stage as unknown as { ny?: State }; S.ny = s;
      if (process.env.NODE_ENV !== "production") (window as unknown as { qhNY?: unknown }).qhNY = { T, s, clock, rate }; // (for checks)
      T.landOn(spots, w, h);
      // (Under the water till they have come in, and the dark has begun to lift.)
      const rise = (after: number) => { s.in = clock.current + after; }; start.current = () => rise(2.5);
      clock.current = 1; s.in = 1e6; if (inside.current) rise(2.1); T.stage!.draw(1);
      stage.current!.append(T.canvas); T.canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, fill: "forwards" });
      if (atEnd) { s.in = -20; s.go = clock.current - LANDED - 1; s.fin = clock.current; s.hide = true; cues = []; wet = 1e6; now.current = "kept"; setPhase("kept"); setSettled(true); setLearn("known"); snd.begin(); snd.music(); }
      last = performance.now(); raf = requestAnimationFrame(frame);
    })();
    return () => { alive = false; cancelAnimationFrame(raf); window.removeEventListener("pointermove", move); window.removeEventListener("resize", size); T.canvas.removeEventListener("webglcontextlost", lost); leaving.current?.dispose(); leaving.current = null; T.dispose(); snd.end(); };
  }, [CARDS, entered, atEnd]);

  const enterIn = useCallback(() => { if (inside.current) return; inside.current = true; onIn?.(); setDoor(false); sound.current?.enter(); start.current(); }, [onIn]);
  const open = useCallback(() => {
    if (now.current !== "sealed") return;
    sound.current?.begin();
    if (flat) { sound.current?.music(); now.current = "show"; setPhase("show"); setTimeout(() => { setPhase("hand"); setSettled(true); }, reducedMotion() ? 0 : 750); return; }
    st.current.go = clock.current; now.current = "show"; setPhase("show");
  }, [flat]);
  const collect = useCallback(() => { st.current.fin = clock.current + 0.35; if (st.current.rip) st.current.rip.off = clock.current; setPhase("kept"); }, []);

  /** Out of the night into the page. */
  const depart = useCallback((whole: boolean) => {
    if (left.current) return; left.current = true;
    const T = show.current, s = st.current, el = root.current;
    if (whole && !reducedMotion() && !flat && T?.stage) try { leaving.current = new Leave(T.canvas, CARDS.map((id) => cardColorById(id).tint)); } catch { /* It can't be drawn here: a plain fade, below. */ }
    if (!leaving.current) { if (!el || reducedMotion()) { onDone(); return; } el.style.pointerEvents = "none"; el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, easing: "ease-in", fill: "forwards" }).finished.then(() => done.current(), () => {}); return; }
    stage.current!.append(leaving.current.canvas); T!.canvas.style.visibility = "hidden";
    el!.querySelectorAll<HTMLElement>(".ny-yours").forEach((w) => { toAsh(w, el!); w.style.visibility = "hidden"; });
    s.rip = null; s.out = { at: clock.current }; sound.current?.leave(LASTS); setAgain(null); setOut(true);
  }, [flat, onDone, CARDS]);

  useEffect(() => {
    const at = (e: PointerEvent) => { if (e.isTrusted) spot.current = { x: e.clientX, y: e.clientY, touch: e.pointerType === "touch" }; }, off = (e: PointerEvent) => { if (e.pointerType === "touch") spot.current = null; }, gone = () => { spot.current = null; };
    window.addEventListener("pointermove", at, true); window.addEventListener("pointerdown", at, true); window.addEventListener("pointerup", off, true); window.addEventListener("pointercancel", off, true); document.documentElement.addEventListener("pointerleave", gone);
    return () => { window.removeEventListener("pointermove", at, true); window.removeEventListener("pointerdown", at, true); window.removeEventListener("pointerup", off, true); window.removeEventListener("pointercancel", off, true); document.documentElement.removeEventListener("pointerleave", gone); };
  }, []);
  // A card that comes to lie, or grows, under a pointer that keeps still is told where on it that is; and whoever is there already needs no showing.
  const lies = useRef(false), ready = useRef(false), shownOne = phase === "hand" ? on : phase === "kept" ? again : null;
  useEffect(() => {
    ready.current = false; if (!settled || shownOne === null) return;
    const id = setTimeout(() => {
      lies.current = ready.current = true; const p = spot.current, face = faces.current[shownOne]; if (!p || p.touch || !face || !face.contains(document.elementFromPoint(p.x, p.y))) return;
      face.dispatchEvent(new PointerEvent("pointermove", { clientX: p.x, clientY: p.y, pointerType: "mouse", bubbles: true })); enter(CARDS[shownOne]); setLearn((l) => (l === "show" ? "try" : l));
    }, lies.current ? 680 : 80);
    return () => clearTimeout(id);
  }, [settled, shownOne, enter, CARDS]);
  // Until a card has once answered them: where their pointer rests a ring fills, as fast as this card takes (LiveFinish says how soon). Moved off, it's gone; at rest again, it begins again.
  const waits = settled && shownOne !== null && learn !== "show" && !answered.length;
  useEffect(() => {
    const el = ring.current; if (!waits || !el || reducedMotion()) return;
    let raf = 0, last = performance.now(), since = last, p = 0, on = false, most = 0, grew = 0, at = { x: -99, y: -99 };
    const words = el.querySelector("p")!;
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick); const dt = Math.min(100, t - last) / 1000; last = t;
      const s = spot.current, id = under.current, d = ready.current && s && id && id === large.current ? dues.get(id) : undefined;
      if (!s || !ready.current || Math.hypot(s.x - at.x, s.y - at.y) > TREMBLE) { if (s) at = { x: s.x, y: s.y }; since = t; if (d?.part == null) p = 0; }
      let show = false;
      if (d?.part != null) { if (d.part > most + 0.004) grew = t; most = d.part; show = d.part > 0.06 && t - grew < 450; if (show) p = Math.min(1, d.part); }
      else if (d?.due != null) { most = 0; show = t - since > STILL; if (show) p += (1 - p) * Math.min(1, dt / Math.max(0.001, d.due)); }
      if (s) el.style.translate = `${s.x}px ${s.y}px`;
      if (show) el.style.setProperty("--rest", p.toFixed(4));
      if (show !== on) { on = show; el.classList.toggle("on", on); if (on) { const now = MOVED.includes(id!) ? "Keep going…" : "Just wait…"; if (words.textContent !== now) words.textContent = now; } setFilling(on); }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); if (on && p > 0.5) { el.style.setProperty("--rest", "1"); el.classList.add("full"); } el.classList.remove("on"); setFilling(false); };
  }, [waits, dues]);

  // The showing pointer: it comes to the flower and rests.
  useEffect(() => {
    if (phase !== "hand" || !settled || learn !== "show") return;
    const el = ghost.current, face = faces.current[FIRST];
    if (!el || !face || reducedMotion()) { const id = window.setTimeout(() => setLearn("try"), 0); return () => clearTimeout(id); }
    let raf = 0; const end = GLIDE + REST(), touch = byTouch(), t0 = performance.now(), ease = (k: number) => 1 - Math.pow(1 - k, 3);
    // (A finger's card answers it. A pointer only makes the card lean, which goes by what is around the face.)
    const tell = (type: string, x: number, y: number) => (touch ? face : face.parentElement!).dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerType: "mouse", bubbles: type === "pointermove" }));
    const step = (t: number) => {
      const a = t - t0 - 500, r = face.getBoundingClientRect(), k = ease(Math.max(0, Math.min(1, a / GLIDE)));
      const x = r.left + r.width * (1.12 + (SPOT.x - 1.12) * k), y = r.top + r.height * (0.86 + (SPOT.y - 0.86) * k - Math.sin(k * Math.PI) * 0.06);
      el.style.translate = `${x}px ${y}px`; el.style.opacity = String(Math.max(0, Math.min(1, a / 300)) * Math.max(0, Math.min(1, (end - a) / 350)));
      // (Below the card, the mouse in the hand: it slides as the pointer does, and stops.)
      const m = mouse.current; if (m) { m.style.opacity = el.style.opacity; m.style.setProperty("--x", `${((1 - k) * 96).toFixed(2)}px`); m.style.setProperty("--y", `${((1 - k) * 22).toFixed(2)}px`); m.style.setProperty("--go", String(a > 0 ? Math.min(1, (1 - k) * 2.2) : 0)); }
      if (a > 0 && a < GLIDE + 200 && x < r.right) tell("pointermove", x, y);
      if (a > end) { setLearn("try"); return; }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); tell("pointerleave", 0, 0); if (face.parentElement) face.parentElement.style.transform = ""; };
  }, [phase, settled, learn]);
  useEffect(() => {
    const el = root.current; if (!el || phase === "wait" || learn === "show") return;
    large.current ??= CARDS[FIRST];
    const did = (e: Event) => {
      const id = (e.target as Element).closest<HTMLElement>("[data-card]")?.dataset.card, what = (e as CustomEvent<string | null>).detail; if (!id) return;
      doing.current[id] = what; if (!what || id !== large.current) return;
      setLearn("known"); heed(id);
    };
    el.addEventListener("finish-did", did);
    return () => el.removeEventListener("finish-did", did);
  }, [phase, learn, heed, CARDS]);
  useEffect(() => () => { window.clearTimeout(hush.current); window.clearTimeout(later.current); window.clearTimeout(tapped.current); }, []);
  // Their turn. Once it has answered them (or they've been at it a while) they know; and nobody waits for the button for ever.
  useEffect(() => {
    if (phase !== "hand" || learn === "show" || up) return;
    const id = setTimeout(() => { setLearn("known"); setUp(true); }, reducedMotion() ? 0 : learn === "try" ? 11000 : 900);
    return () => clearTimeout(id);
  }, [phase, learn, up]);
  useEffect(() => {
    if (phase !== "hand" || learn === "known") return;
    let raf = 0, over = false, last = performance.now();
    const at = (e: PointerEvent) => { if (!e.isTrusted) return; over = !!(e.target as Element).closest?.(".ny-card:not(.ny-small)"); if (over) setLearn((l) => (l === "show" ? "try" : l)); }; // (They're already at it: the showing stops.)
    const off = (e: PointerEvent) => { if (e.isTrusted && e.pointerType === "touch") over = false; };
    const tick = (t: number) => { raf = requestAnimationFrame(tick); if (over) played.current += Math.min(50, t - last); last = t; if (played.current > 7000) setLearn("known"); };
    raf = requestAnimationFrame(tick);
    window.addEventListener("pointermove", at); window.addEventListener("pointerdown", at); window.addEventListener("pointerup", off);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointermove", at); window.removeEventListener("pointerdown", at); window.removeEventListener("pointerup", off); };
  }, [phase, learn]);
  // Where the button comes up, the lake moves.
  useEffect(() => {
    const r = up && phase === "hand" ? go.current?.parentElement?.getBoundingClientRect() : null;
    if (r) st.current.rip = { x: ((r.left + r.width / 2) / win.w) * 2 - 1, y: 1 - ((r.bottom - 6) / win.h) * 2, at: st.current.rip?.at ?? clock.current };
  }, [up, phase, win]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" && (e.target as Element).closest?.(".ny-sound")) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (opened.current) setAgain(null); else depart(false); }
      else if (!inside.current) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); enterIn(); } }
      else if (now.current === "show" && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); rate.current = 4; }
      else if (now.current === "sealed" && e.target === root.current && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(); }
      else if (now.current === "hand" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); setLearn("known"); setRoamed(true); const to = Math.max(0, Math.min(N - 1, CARDS.indexOf(large.current ?? CARDS[FIRST]) + (e.key === "ArrowLeft" ? -1 : 1))); setOn(to); heed(CARDS[to]); }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [depart, open, heed, enterIn, CARDS]);
  // The keyboard goes where the next press is. (While the pack waits, to the whole window: no ring around the pack.)
  useEffect(() => { if (phase === "kept") root.current?.querySelector<HTMLElement>("[data-next]")?.focus({ preventScroll: true }); else root.current?.focus({ preventScroll: true }); }, [phase]);

  const lean = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect(), x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) - 0.5, y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) - 0.5;
    (e.currentTarget.firstElementChild as HTMLElement).style.transform = `rotateX(${(-y * 14).toFixed(2)}deg) rotateY(${(x * 14).toFixed(2)}deg)`;
  };
  const rest = (e: React.PointerEvent<HTMLDivElement>) => { (e.currentTarget.firstElementChild as HTMLElement).style.transform = ""; };

  const hand = phase === "hand", kept = phase === "kept", unit = win.h * 0.0782, packH = 5 * unit, bigH = L.big * 1.4;
  const still = reducedMotion(), cur = kept ? (again === null ? null : CARDS[again]) : CARDS[on], said = line && line.id === cur ? line.text : null;
  // Until a card has answered: hold still, while the pointer is on it, in ever other words; and for one that needs it, where to look.
  // (Not on the first of all, where the plain words teach how to look.)
  const riddle = !!cur && riddled(cur) && !(hand && on === FIRST && !roamed), word = cur ? nudged(cur, tries[cur] ?? 0, riddle) : null, clue = !!word?.own, book = clue && cur === "c-library" ? "ny-look" : "";
  // Under its card, as wide as the window lets it be there.
  const beneath = (x: number) => { const half = win.w / 2 - Math.abs(x) - 10; return { left: win.w / 2 + x - half, right: win.w / 2 - x - half }; };
  const nudge = !cur || still || learn === "show" || answered.includes(cur) ? null : clue || over === cur ? word?.text ?? null : null;
  const trying = !!cur && over === cur && !still && learn !== "show" && !answered.includes(cur), slowly = riddle || cur === "c-cat", told = tap && tap.id === cur ? tap.text : null;
  useEffect(() => {
    if (!trying || !cur) return;
    const id = setInterval(() => setTries((t) => ({ ...t, [cur]: (t[cur] ?? 0) + 1 })), slowly ? 5000 : 3400);
    return () => clearInterval(id);
  }, [trying, cur, slowly]);
  const say = nudge ?? (still ? null : learn === "try" ? (byTouch() ? "Touch and hold" : "Hover and wait") : learn === "known" && on === FIRST && !roamed ? "Every collector card is interactive" : null);
  const dot = win.w < 640 ? 28 : 46, dotGap = win.w < 640 ? 9 : 18;
  return createPortal(
    <div ref={root} tabIndex={-1} onKeyDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={wish} className={`ny ${entered ? "" : "come"} ${kept ? "kept" : ""} ${reopened ? "again" : ""} ${out ? "out" : ""}`} onClick={(e) => { if (again !== null && !(e.target as Element).closest(".ny-card, button")) setAgain(null); }} onPointerDown={() => { if (now.current === "show") rate.current = 4; }}>
      <div ref={stage} className="ny-stage" aria-hidden="true" />
      <div ref={blank} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 h-[14px] w-[10px]" style={{ opacity: 0 }}><i /></div>

      {CARDS.map((id, i) => {
        const open = kept && again === i, big = (i === on && !kept) || open, x = open ? 0 : kept ? (i - (N - 1) / 2) * (dot + dotGap) : L.x(i), y = open ? win.h * KEPT - dot / 2 - 26 - bigH / 2 : kept ? win.h * KEPT : L.top, s = open ? 1 : L.s(i);
        // (Collected, it closes to a round of its own picture, there where its sample in the colour menu is cut from: what lies in the row then is the card itself.)
        const [cx, cy, r] = ROUND[id].map((v) => v * L.big), shut = kept && !open, z = shut ? dot / (2 * r) : s;
        return (
          <Fragment key={id}>
          {(hand || kept) && <button type="button" disabled={!kept} aria-label={cardColorById(id).name} aria-pressed={again === i} onClick={() => { setReopened(true); setAgain(again === i ? null : i); heed(id); }} className="ny-dot" style={{ "--i": i, width: dot, height: dot, marginLeft: (i - (N - 1) / 2) * (dot + dotGap) - dot / 2, marginTop: win.h * KEPT - dot / 2, ...(out ? { "--dx": `${(SPOTS[i][0] - 0.5) * win.w - (i - (N - 1) / 2) * (dot + dotGap)}px`, "--dy": `${(SPOTS[i][1] - 0.5 - KEPT) * win.h}px`, "--at": `${burst(i) - FLIES}s`, "--fly": `${FLIES}s`, "--tint": cardColorById(id).tint } : {}) } as React.CSSProperties}><i style={{ background: skinPicture(id, true) }} /></button>}
          <div data-card={id} className={`ny-card ${hand || kept ? "on" : ""} ${settled ? "" : "still"} ${hand && !big ? "ny-small" : ""} ${open ? "ny-open" : ""}`}
            role={hand ? "button" : undefined} tabIndex={hand && !big ? 0 : -1} aria-label={cardColorById(id).name} aria-pressed={hand ? big : undefined}
            onClick={(e) => { if (hand && !big) { setLearn("known"); setRoamed(true); setOn(i); heed(id); } else if (big && (hand || open) && (e.nativeEvent as PointerEvent).pointerType !== "touch") press(id); }} onKeyDown={(e) => { if (hand && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); if (!big) { setLearn("known"); setRoamed(true); setOn(i); heed(id); } } }}
            onPointerMove={big && (hand || open) ? lean : undefined} onPointerEnter={() => enter(id)} onPointerLeave={(e) => { rest(e); leave(id, e.pointerType === "touch"); }}
            style={{ "--i": i, width: L.big, height: bigH, marginLeft: -L.big / 2, marginTop: -bigH / 2, transform: `translate(${x - (shut ? (cx - L.big / 2) * z : 0)}px, ${y - (shut ? (cy - bigH / 2) * z : 0)}px) scale(${z})`, zIndex: big ? 5 : 1, pointerEvents: hand || open ? undefined : "none" } as React.CSSProperties}>
            <div className="ny-lean" style={{ borderRadius: L.big * 0.0824, transformOrigin: shut ? `${cx}px ${cy}px` : undefined }}><Face id={id} w={L.big} round={`inset(${cy - r}px ${L.big - cx - r}px ${bigH - cy - r}px ${cx - r}px round ${r}px)`} hold={hold} dues={dues} fine={!big ? Math.min(1, (L.small / L.big) * 1.25) : 1} at={(el) => { faces.current[i] = el; }} /></div>
          </div>
          </Fragment>
        );
      })}

      <div className={`ny-dark ${door ? "" : "lift"}`} aria-hidden="true" />
      {!entered && (door || phase === "wait") && <Door w={win.w} gone={!door} onEnter={enterIn} />}

      {phase === "sealed" && !door && (
          <button type="button" className="ny-press" aria-label="Open the New Year pack" onClick={open} style={{ width: (packH * 3.525) / 5, height: packH }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {flat && <img src={flat} alt="" className="ny-flat" />}
          </button>
      )}
      {hand && (
        <>
          <h2 className="ny-say ny-in" style={{ fontFamily: FAMILY.federo, fontSize: Math.min(44, win.w * 0.085, (win.w * 0.92) / (wish.length * 0.52)), whiteSpace: "nowrap", top: `calc(50% + ${L.top - bigH / 2}px)`, translate: "0 calc(-100% - 22px)" }}>{wish}</h2>
          {told ? <p key={told} role="status" className="ny-say ny-in ny-try ny-nudge" style={{ fontSize: Math.min(24, win.w * 0.056), ...beneath(L.x(on)), top: `calc(50% + ${L.top + bigH / 2 + 14}px)`, fontFamily: FAMILY.federo }}>{told}</p>
            : said ? <Said key={said} id={cur!} text={said} quick={line!.quick} root={root} style={{ ...beneath(L.x(on)), top: `calc(50% + ${L.top + bigH / 2 + 14}px)` }} w={win.w} />
            : say && <p key={say} className={`ny-say ny-in ny-try ${nudge ? "ny-nudge" : ""} ${nudge ? book : ""} ${filling ? "ny-quiet" : ""}`} style={{ fontSize: Math.min(24, win.w * 0.056), ...(nudge ? beneath(L.x(on)) : {}), top: `calc(50% + ${L.top + bigH / 2 + 14}px)`, ...(nudge && clue ? lettering(cur!) : { fontFamily: FAMILY.federo }) }}>{say}</p>}
          {settled && learn === "show" && (
            <div ref={mouse} className="ny-mouse" aria-hidden="true" style={{ top: `calc(50% + ${L.top + bigH / 2 + 20}px)` }}>
              <svg width="112" height="76" viewBox="-56 -38 112 76" fill="none" stroke="currentColor" strokeLinecap="round">
                <g className="ny-trail" strokeWidth="1.6"><path d="M25 -9h20" /><path d="M27 2h27" /><path d="M25 13h14" /></g>
                <rect x="-14.5" y="-23" width="29" height="46" rx="14.5" fill="rgba(12,15,32,.72)" strokeWidth="1.8" />
                <path d="M-14.5 -4.5h29M0 -23v5M0 -8.5v4" strokeWidth="1.4" opacity=".6" /><rect x="-2.3" y="-17.5" width="4.6" height="9" rx="2.3" fill="currentColor" stroke="none" />
              </svg>
            </div>
          )}
          {up && <div className="ny-rise" style={{ top: `calc(50% + ${Math.min(win.h / 2 - 96, L.top + bigH / 2 + 122)}px)` }}><button ref={go} type="button" className="ny-go" onClick={collect}>Collect All</button></div>}
          {settled && learn === "show" && <div ref={ghost} className="ny-ghost" aria-hidden="true"><svg width={32 * GUIDE} height={32 * GUIDE} viewBox="0 0 32 32" style={{ left: -5 * GUIDE, top: -5 * GUIDE }}><path d={ARROW} fill="#e33621" stroke="#fff" strokeWidth="2" strokeLinejoin="round" paintOrder="stroke" /></svg></div>}
        </>
      )}
      {kept && (
        <>
          <h2 className={`ny-say ny-in ny-yours ${again !== null ? "away" : ""}`} style={{ fontFamily: FAMILY.federo, fontSize: Math.min(40, win.w * 0.08), top: `calc(${50 + KEPT * 100}% - 112px)`, animationDelay: reopened ? "0.25s" : "1.1s" }}>They’re yours</h2>
          {told ? <p key={told} role="status" className="ny-say ny-in ny-try" style={{ fontSize: Math.min(24, win.w * 0.056), top: `calc(${50 + KEPT * 100}% + 40px)`, fontFamily: FAMILY.federo }}>{told}</p>
            : said ? <Said key={said} id={cur!} text={said} quick={line!.quick} root={root} style={{ top: `calc(${50 + KEPT * 100}% + 40px)` }} w={win.w} />
            : nudge ? <p key={nudge} className={`ny-say ny-in ny-try ${book} ${filling ? "ny-quiet" : ""}`} style={{ fontSize: Math.min(24, win.w * 0.056), top: `calc(${50 + KEPT * 100}% + 40px)`, ...(clue ? lettering(cur!) : { fontFamily: FAMILY.federo }) }}>{nudge}</p>
            : <p className="ny-say ny-in ny-hint px-6" style={{ top: `calc(${50 + KEPT * 100}% + 46px)`, animationDelay: reopened ? "0s" : "1.3s" }}>{who === "learner" ? "Watch for them on your cards this year." : who === "guest" ? "Sign in to find them in any card’s colours." : "From now on, find them in any card’s colours."}</p>}
          <button type="button" data-next className="ny-go ny-alone press ny-in" onClick={() => depart(true)} style={{ top: `calc(${50 + KEPT * 100}% + ${win.w < 480 ? 112 : 92}px)`, animationDelay: "1.5s" }}>Start 2027</button>
          <button type="button" aria-label="Play the welcome again" className="ny-again ny-in" onClick={onAgain} style={{ top: `calc(${50 + KEPT * 100}% + ${(win.w < 480 ? 112 : 92) + 60}px)`, animationDelay: "1.8s" }}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5" /><path d="M4 3.8v4.7h4.7" /></svg>
          </button>
        </>
      )}
      {(hand || kept) && <div ref={ring} className="ny-ring" aria-hidden="true"><i /><p style={{ fontFamily: FAMILY.federo }} /></div>}
      {heard !== null && (heard || !door) && (
        <Volume vol={vol} set={setVol} held={!heard} />
      )}
      {/* (Once they have come in: nothing at the door but the way in.) */}
      {!door && <button type="button" aria-label="Close" className="ny-close" onPointerDown={(e) => e.stopPropagation()} onClick={() => depart(false)}>×</button>}
    </div>,
    document.body,
  );
}

/** The greeting. Entered, its words go as ash, and the rest fades. */
function Door({ w, gone, onEnter }: { w: number; gone: boolean; onEnter: () => void }) {
  const a = useRef<HTMLSpanElement>(null), b = useRef<HTMLSpanElement>(null), big = Math.min(62, w * 0.094);
  useLayoutEffect(() => { if (gone) for (const el of [a.current!, b.current!]) { toAsh(el, el.closest<HTMLElement>(".ny")!); el.style.visibility = "hidden"; } }, [gone]);
  return (
    <div className={`ny-door ${gone ? "gone" : ""}`} inert={gone}>
      <h2 style={{ fontFamily: FAMILY.federo }}><span ref={a} style={{ fontSize: big * 0.44 }}>Welcome to</span>
        <span className="ny-name" style={{ fontSize: big, gap: big * 0.26 }}><LogoMark size={Math.round(big * 1.02)} /><span ref={b}>Questhand 2027</span></span></h2>
      <button type="button" className="ny-go" onClick={onEnter}>Enter</button>
    </div>
  );
}

/** The sound, bottom right: pressed, off and on; under the pointer (or a finger's first press) it opens to how loud. */
function Volume({ vol, set, held }: { vol: number; set: (v: number) => void; /** The browser holds the sound back: the next press, here or anywhere, lets it out. */ held: boolean }) {
  const [open, setOpen] = useState(false), before = useRef(vol || 0.7), box = useRef<HTMLDivElement>(null), finger = useRef(false), freed = useRef(false);
  useEffect(() => { if (vol) before.current = vol; }, [vol]);
  useEffect(() => { if (!open) return; const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); }; window.addEventListener("pointerdown", away, true); return () => window.removeEventListener("pointerdown", away, true); }, [open]);
  return (
    <div ref={box} className={`ny-sound ${open ? "open" : ""} ${held ? "held" : ""}`} onKeyDown={() => { freed.current = held; }} onPointerDown={(e) => { e.stopPropagation(); freed.current = held; finger.current = e.pointerType === "touch"; }}>
      <input type="range" min={0} max={100} value={Math.round(vol * 100)} aria-label="Volume" style={{ "--v": vol } as React.CSSProperties} onChange={(e) => set(Number(e.target.value) / 100)} onPointerUp={(e) => e.currentTarget.blur()} />
      <button type="button" aria-label={vol && !held ? "Turn the sound off" : "Turn the sound on"} onClick={() => { if (freed.current) { freed.current = false; if (!vol) set(before.current); return; } if (finger.current && !open) { setOpen(true); return; } set(vol ? 0 : before.current); }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" />{vol && !held ? <><path d="M15.5 9a4.2 4.2 0 0 1 0 6" />{vol > 0.45 && <path d="M18.3 6.4a8 8 0 0 1 0 11.2" />}</> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}</svg>
      </button>
    </div>
  );
}

/** A card's own lettering, for what it says. */
const lettering = (id: string) => { const { fontFamily, fontWeight, fontStyle, letterSpacing } = kitType("art", true, "#fff", "title", 24, FINISHES[id].face.type); return { fontFamily, fontWeight, fontStyle, letterSpacing }; };

/** What the card says. When it's over, the words go as ash. */
function Said({ id, text, root, style, w, quick }: { quick: boolean; id: string; text: string; root: React.RefObject<HTMLDivElement | null>; style: React.CSSProperties; w: number }) {
  const p = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => { const el = p.current!, all = root.current, born = performance.now(); return () => { if (all && performance.now() - born > 150) toAsh(el, all); }; }, [root]);
  return <p ref={p} className={`ny-say ny-try ny-said ${quick ? "ny-quick" : ""}`} style={{ ...lettering(id), fontSize: Math.min(24, w * 0.056) * SET[id], ...style }}>“{text}”</p>;
}

/** A collector card at any size: the picture, with its name in its own lettering. */
function Face({ id, w, round, fine, hold, dues, at }: { dues: Map<string, Due>; /** What shows of it once it has closed. */ round: string; hold: { readonly current: boolean }; id: string; w: number; fine: number; at: (el: HTMLDivElement | null) => void }) {
  const spec = FINISHES[id], base = (12.6 * w) / 170, type = (part: "kind" | "title") => kitType("art", spec.face.dark, spec.tint, part, base, spec.face.type), title = type("title"), name = cardColorById(id).name;
  return (
    <div ref={at} data-finish-host className="ny-face relative h-full w-full" style={{ background: spec.base, borderRadius: "inherit", "--r": `${w * 0.0824}px`, "--round": round, "--whole": `inset(0px 0px 0px 0px round ${w * 0.0824}px)` } as React.CSSProperties}>
      <LiveFinish id={id} card={`ny-${id}`} fine={fine} hold={hold} dues={dues} laid={2} sure />
      <div className="ny-words">
        <div style={type("kind")}>Collector Edition</div>
        <div style={{ ...title, paddingTop: 2, fontSize: Number(title.fontSize) * Math.min(1, Math.max(0.72, 12 / name.length)) }}>{name}</div>
      </div>
    </div>
  );
}
