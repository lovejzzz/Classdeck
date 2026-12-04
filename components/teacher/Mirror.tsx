"use client";
// A card called up out loud, at the place on the course map the teacher pointed at: a magic mirror opens there (a line of
// light that widens into an arched glass), and as the assistant works it fills: what's in the glass takes shape as fast
// as the card is really being made. When the card lands in the lesson, the mirror glides onto it, turns into it, and it
// flashes into being. If no card comes (it asks first, or couldn't), the mirror says so, or closes back into a line.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import "./mirror.css";

const W = 230, H = Math.round((W * 7) / 5), TOP = 78;

/** An empty place in a lesson on the course map, found from a point on the screen (where the mouse is). */
export type MapSlot = { course: string; lesson: string; lessonTitle?: string; after?: string; afterTitle?: string; before?: string; beforeTitle?: string; x: number; y: number };

const canvas = () => document.querySelector<HTMLElement>("[data-map-inner]");
const courseHere = () => location.pathname.match(/^\/teach\/([\w-]+)\/?$/)?.[1];
const cardsIn = (lesson: string) => [...document.querySelectorAll<HTMLElement>(`[data-node-lesson="${CSS.escape(lesson)}"]`)];

/** The place under this point, if it's on the course map, in (or beside) a lesson, and not on a card or a button. */
export function slotAt(cx: number, cy: number): MapSlot | null {
  const inner = canvas(), course = courseHere();
  if (!inner || !course) return null;
  const el = document.elementFromPoint(cx, cy);
  if (!el || !inner.parentElement?.parentElement?.contains(el) || el.closest("[data-node], button, a, input, textarea, select, [role=menu], .pop")) return null;
  // The lesson whose band the point is level with (the band may end before the empty space to its right).
  const band = [...inner.querySelectorAll<HTMLElement>("[data-lesson-band]")].find((b) => { const r = b.getBoundingClientRect(); return cy >= r.top && cy <= r.bottom; });
  if (!band) return null;
  const lesson = band.dataset.lessonBand!;
  const box = inner.getBoundingClientRect(), zoom = box.width / (inner.offsetWidth || 1);
  const all = cardsIn(lesson), top = Math.min(...all.map((n) => n.offsetTop));
  const row = all.filter((n) => n.offsetTop - top < 8).sort((a, b) => a.offsetLeft - b.offsetLeft);
  const left = row.filter((n) => { const r = n.getBoundingClientRect(); return r.left + r.width / 2 < cx; });
  const after = left.at(-1), before = after ? undefined : row[0];
  return { course, lesson, lessonTitle: band.dataset.lessonTitle, after: after?.dataset.node, afterTitle: after?.dataset.nodeTitle, before: before?.dataset.node, beforeTitle: before?.dataset.nodeTitle,
    x: (cx - box.left) / zoom, y: (cy - box.top) / zoom };
}
/** The place, said in words (for "this" and "here"). */
export const slotWords = (s: MapSlot) => `an empty place on the course map, in the lesson “${s.lessonTitle ?? "?"}”${s.after ? `, just after the card “${s.afterTitle}”` : s.before ? `, before its first card “${s.beforeTitle}”` : " (it has no cards yet)"}`;

// ——— What's being called up: one at a time, for the whole page. ———
type Phase = "open" | "forming" | "waiting" | "arrived" | "closing";
type Summon = { key: number; slot: MapSlot; known: string[]; phase: Phase; caption?: string; started: number; formed?: number; who?: string };
let now: Summon | null = null;
const subs = new Set<() => void>();
const put = (s: Summon | null) => { now = s; subs.forEach((f) => f()); };
const useSummon = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => now, () => null);
let keys = 0;

/** A card is asked for at this place: the mirror opens. Its key, for what comes after. */
export function beginSummon(slot: MapSlot, who: string): number {
  const key = ++keys;
  put({ key, slot, known: cardsIn(slot.lesson).map((n) => n.dataset.node!), phase: "open", started: Date.now(), who, caption: `${who} is listening…` });
  return key;
}
/** What the assistant is doing now (its live steps): the glass fills as it builds. */
export function summonLive(key: number, live: { steps?: { text: string; kind?: string; done: boolean }[] } | null) {
  if (!now || now.key !== key || now.phase === "arrived" || now.phase === "closing") return;
  const step = live?.steps?.at(-1);
  const building = live?.steps?.some((x) => x.kind === "did" || /\b(add|mak|writ|build|draw)/i.test(x.text));
  put({ ...now, caption: step?.text ?? now.caption, ...(building && now.phase === "open" ? { phase: "forming" as const, formed: Date.now() } : {}) });
}
/** Its answer is in: a card that was made lands any moment; one waiting for an OK waits; otherwise the mirror closes. */
export function summonAnswered(key: number, waitsForOk: boolean) {
  if (!now || now.key !== key || now.phase === "arrived") return;
  if (waitsForOk) return put({ ...now, phase: "waiting", caption: "Waiting for your OK, in the Inbox" });
  // (The course reaches the page a moment after the answer: a little longer before giving up on it.)
  setTimeout(() => { if (now?.key === key && now.phase !== "arrived") closeSummon(key); }, 6000);
}
/** Nothing's coming: the mirror closes back into a line of light. */
export function closeSummon(key?: number) {
  if (!now || (key !== undefined && now.key !== key) || now.phase === "arrived") return;
  const k = now.key;
  put({ ...now, phase: "closing" });
  setTimeout(() => { if (now?.key === k) put(null); }, 700);
}

/** A card is coming out of the pointed mirror (the mirror shows it, not the swap). */
export const summoning = () => !!now && now.phase !== "closing";

const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The mirror, drawn into the course map (so it moves and zooms with it). On every teacher page; shows only on the map. */
export function Mirror() {
  const s = useSummon();
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [clock, tick] = useState(0);
  const [to, setTo] = useState<{ x: number; y: number; h: number } | null>(null);
  const [flash, setFlash] = useState(false);
  const hidden = useRef<Animation[]>([]);
  const key = s?.key;
  // The map, while this course's is on screen (it comes and goes with its tab).
  useEffect(() => {
    if (!key) return;
    const find = () => setHost(now && courseHere() === now.slot.course ? canvas() : null);
    find();
    const t = setInterval(() => { find(); tick(Date.now()); }, 400);
    return () => clearInterval(t);
  }, [key]);
  // The card arriving: seen the moment the map draws it (before it's painted, so it doesn't pop in under the mirror).
  useEffect(() => {
    if (!host || !s || s.phase === "arrived" || s.phase === "closing") return;
    const look = () => {
      const fresh = cardsIn(s.slot.lesson).filter((n) => !s.known.includes(n.dataset.node!));
      if (!fresh.length || !now || now.key !== s.key) return;
      const first = fresh.sort((a, b) => a.offsetTop - b.offsetTop || a.offsetLeft - b.offsetLeft)[0];
      hidden.current = fresh.map((n) => n.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: "forwards" }));
      put({ ...now, phase: "arrived" });
      setTo({ x: first.offsetLeft, y: first.offsetTop, h: first.offsetHeight });
      first.scrollIntoView({ block: "nearest", inline: "nearest", behavior: still() ? "auto" : "smooth" });
      const glide = still() ? 0 : 760;
      setTimeout(() => {
        setFlash(true);
        hidden.current.forEach((a) => a.cancel());
        hidden.current = [];
        fresh.forEach((n, i) => n.animate(still() ? [{ opacity: 0 }, {}] : [
          { opacity: 0, filter: "blur(10px) brightness(2.6) saturate(.4)", transform: "scale(.94)" },
          { opacity: 1, filter: "blur(0) brightness(1.7) saturate(1.1)", transform: "scale(1.045)", offset: 0.45 },
          { filter: "none", transform: "none" },
        ], { duration: still() ? 300 : 1100, delay: i * 140, easing: "cubic-bezier(.2,.7,.2,1)" }));
      }, glide);
      setTimeout(() => { setFlash(false); setTo(null); if (now?.key === s.key) put(null); }, glide + 1900);
    };
    look();
    const mo = new MutationObserver(look);
    mo.observe(host, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [host, s]);
  // Leaving before it's done: nothing is left hidden.
  useEffect(() => () => { hidden.current.forEach((a) => a.cancel()); }, []);
  if (!s || !host) return null;

  // Where it stands: at the pointed place, level with the lesson's cards; then on the card it became.
  const band = host.querySelector<HTMLElement>(`[data-lesson-band="${CSS.escape(s.slot.lesson)}"]`);
  const row = s.known.map((id) => host.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`)).filter((n): n is HTMLElement => !!n);
  const rowTop = row.length ? Math.min(...row.map((n) => n.offsetTop)) : (band?.offsetTop ?? s.slot.y - H / 2) + TOP;
  const minX = (band?.offsetLeft ?? 0) + 24;
  const at = to ?? { x: Math.max(minX, s.slot.x - W / 2), y: rowTop, h: H };
  // How far it's come: a little while it reads and thinks; most of the way while it builds; whole when it lands.
  const t = Math.max(clock, s.started), age = (t - s.started) / 1000, built = s.formed ? Math.max(0, t - s.formed) / 1000 : 0;
  const p = s.phase === "arrived" ? 1 : s.phase === "closing" ? 0 : s.formed ? 0.45 + 0.47 * (1 - Math.exp(-built / 6)) : 0.12 + 0.33 * (1 - Math.exp(-age / 6));
  return createPortal(
    <div className="mirror" data-phase={s.phase} data-flash={flash || undefined} aria-live="polite"
      style={{ left: at.x, top: at.y, width: W, height: at.h, ["--p" as string]: p.toFixed(3) }}>
      <span className="mirror-halo" aria-hidden="true" />
      <span className="mirror-frame" aria-hidden="true">
        <span className="mirror-rim" />
        <span className="mirror-glass">
          <span className="mirror-swirl" />
          <span className="mirror-blob mirror-blob-a" /><span className="mirror-blob mirror-blob-b" />
          <span className="mirror-ripple" /><span className="mirror-ripple" style={{ animationDelay: "1.1s" }} /><span className="mirror-ripple" style={{ animationDelay: "2.2s" }} />
          {/* The card taking shape in the glass. */}
          <span className="mirror-card"><span className="mirror-card-art" /><i /><i /><i style={{ width: "48%" }} /><i style={{ width: "70%" }} /></span>
          <span className="mirror-sheen" />
        </span>
        {Array.from({ length: 16 }, (_, i) => <span key={i} className="mirror-mote" style={{ ["--mx" as string]: `${(i * 37) % 100}%`, ["--md" as string]: `${(i * 0.43) % 3.2}s`, ["--ms" as string]: `${2.4 + ((i * 7) % 5) * 0.35}s` }} />)}
      </span>
      {flash && <span className="mirror-burst" aria-hidden="true"><span className="mirror-bloom" /><span className="mirror-ring" /><span className="mirror-glint" />
        {Array.from({ length: 14 }, (_, i) => <span key={i} className="mirror-spark" style={{ ["--a" as string]: `${i * (360 / 14) + (i % 2) * 9}deg`, ["--r" as string]: `${120 + (i % 4) * 34}px` }} />)}</span>}
      {s.caption && s.phase !== "arrived" && <span className="mirror-caption">{s.caption}</span>}
    </div>,
    host,
  );
}
