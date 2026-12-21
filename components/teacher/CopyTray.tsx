"use client";
// zoom-safe: the tray is placed in its own page pixels; CopyWires and TrayGhost are drawn into <body> (not zoomed), where
// screen rects are right as they are. (See lib/zoom.ts.)
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
// While something is being dragged (a line from a diamond, a card), the lines between The Zone and the map take no
// presses: the place it's dropped on, a lesson's point right under the trunk say, gets it, not the line over it
// (map-cards.css, html[data-dragging]).
if (typeof window !== "undefined") {
  let down: { x: number; y: number } | null = null;
  // (Lifted once the drop has been taken: its own handlers look at what's under the pointer as the button comes up.)
  const done = () => { down = null; setTimeout(() => { if (!down) delete document.documentElement.dataset.dragging; }, 0); };
  window.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; }, true);
  window.addEventListener("pointermove", (e) => { if (down && e.buttons && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) document.documentElement.dataset.dragging = ""; }, true);
  window.addEventListener("pointerup", done, true);
  window.addEventListener("pointercancel", done, true);
}
/** Drawn before this frame is shown: once what's running now is done (React may be drawing something else this very
 *  moment, and can't be asked to draw at once in the middle of that), still before the page is painted. */
const drawSoon = (f: () => void) => queueMicrotask(() => flushSync(f));
import { reorderItem, type CopyItem, type CopyLink } from "@/lib/copytree";
import { MiniFace } from "./MiniCard";
import { SignPoint, SignPost } from "./MapShapes";
import { Corners } from "./CardLookMenu";
import { pathColor } from "@/lib/ui";
import { nearestF } from "@/lib/elastic";
import { CutBand, ElasticBand, MiniScissors, type Snap } from "./ElasticWire";
import { zoomOf } from "@/lib/zoom";
import type { Module } from "@/lib/types";

/** How long The Zone takes to go into its pocket or come out of it, and its curve (the map glides with it). */
export const ZONE_MS = 480, ZONE_EASE = "cubic-bezier(0.45, 0, 0.18, 1)";
// The map's card size (CourseMap's W and CARD_H) and the room around the cards here.
export const TRAY_W = 230, TRAY_H = 322;
const PAD = 30, GAP = 48, ROW_GAP = 84, FAN = 64;
/** Room above a bundle in The Zone for its cards fanned out of it. */
export const TRAY_FAN = FAN;
/** How long Tidy up's glide takes (each card; they set off one after another). */
const GLIDE_MS = 720;

/** How long the holding area takes to scroll to copies added while it's open (they set off once it's there). */
export const SCROLL_MS = 340;
/** Room for a group's name over it, when the holding area holds more than one. */
const HEAD = 64;

/**
 * Where each copy sits in the holding area, in the map's own units: the card on top, what it deals in rows below it.
 * A card duplicated while it's open is a group of its own, under the others, with its name over it (`heads`).
 */
export function trayLayout(items: CopyItem[], cards: Module[] = [], gather: string | null = null, pos?: Record<string, { x: number; y: number }> | null) {
  if (pos && Object.keys(pos).length) return freeLayout(items, cards, gather, pos);
  const byGroup: CopyItem[][][] = [];
  for (const it of items) ((byGroup[it.group ?? 0] ??= [])[it.depth] ??= []).push(it);
  const groups = byGroup.map((rows, g) => ({ g, rows: rows.filter(Boolean) })).filter((x) => x.rows.length);
  const many = groups.length > 1;
  const widest = Math.max(1, ...groups.flatMap((x) => x.rows.map((r) => r.length)));
  const width = PAD * 2 + widest * TRAY_W + (widest - 1) * GAP;
  const at = new Map<string, { x: number; y: number }>(), heads: { group: number; y: number }[] = [];
  let y = 0;
  for (const { g, rows } of groups) {
    if (many) { heads.push({ group: g, y: y + PAD * 0.6 }); y += HEAD; }
    // (A bundle's cards fan out above it: the top row needs that room above it when there's a bundle in it.)
    const top = y + PAD + (rows[0]?.some((it) => cards.find((c) => c.id === it.id)?.type === "group") ? FAN : 0);
    rows.forEach((r, d) => {
      const rowW = r.length * TRAY_W + (r.length - 1) * GAP, x0 = (width - rowW) / 2;
      r.forEach((it, i) => at.set(it.id, { x: x0 + i * (TRAY_W + GAP), y: top + d * (TRAY_H + ROW_GAP) }));
    });
    y = top + rows.length * TRAY_H + (rows.length - 1) * ROW_GAP + PAD;
  }
  // (Bundling: an empty place right after the copy being bundled, for the next one to be dragged into, as on the map.
  // Laid out as if it weren't there, then the cards right of it in its row move over for it: nothing else moves.)
  let slot: { x: number; y: number } | null = null, wide = width;
  const g = gather ? at.get(gather) : undefined;
  if (g) {
    slot = { x: g.x + TRAY_W + GAP, y: g.y };
    for (const [id, p] of at) if (id !== gather && p.y === g.y && p.x > g.x) at.set(id, { x: p.x + TRAY_W + GAP, y: p.y });
    wide = Math.max(width, ...[...at.values(), slot].map((p) => p.x + TRAY_W + PAD));
  }
  return { at, heads, width: wide, height: Math.max(y, PAD * 2), slot, free: false };
}

/** The dots of The Zone's background, 22 apart: a card let go anywhere sits with its corner on the nearest one. */
export const DOT = 22;
export const onDot = (v: number) => Math.round((v - DOT / 2) / DOT) * DOT + DOT / 2;
/**
 * The Zone with its cards put where the teacher put them (`pos`). A card not put anywhere yet (one come in since) goes in
 * the room below the others, laid out as a little tree of its own, so nothing lands on top of anything. No group names:
 * the cards are free of their groups' rows now (Tidy up brings them back).
 */
function freeLayout(items: CopyItem[], cards: Module[], gather: string | null, pos: Record<string, { x: number; y: number }>) {
  const at = new Map<string, { x: number; y: number }>();
  const placed = items.filter((it) => pos[it.id]), rest = items.filter((it) => !pos[it.id]);
  for (const it of placed) at.set(it.id, pos[it.id]);
  const bottom = Math.max(0, ...placed.map((it) => pos[it.id].y + TRAY_H));
  if (rest.length) {
    const t = trayLayout(rest, cards);
    // (Under the lowest card, with room for a bundle's fan; from the left.)
    const top = Math.min(...[...t.at.values()].map((p) => p.y));
    const dy = placed.length ? bottom + ROW_GAP + FAN - top : 0;
    for (const [id, p] of t.at) at.set(id, { x: onDot(p.x), y: onDot(p.y + dy) });
  }
  // (Bundling: the empty place right of the copy being bundled. Cards it would land on are pushed aside, to its right,
  // and any they'd then land on after them, while it's there; Done and they're back where they were put.)
  const g = gather ? at.get(gather) : undefined;
  const slot = g ? { x: g.x + TRAY_W + GAP, y: g.y } : null;
  if (g && slot) {
    const fanOf = (id: string) => (cards.find((c) => c.id === id)?.type === "group" ? FAN : 0);
    const box = (id: string, p: { x: number; y: number }) => ({ l: p.x, t: p.y - fanOf(id), r: p.x + TRAY_W, b: p.y + TRAY_H });
    const hit = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) => a.l < b.r + GAP / 2 && b.l < a.r + GAP / 2 && a.t < b.b + GAP / 2 && b.t < a.b + GAP / 2;
    const taken = [box(gather!, g), box("", slot)];
    for (const id of [...at.keys()].filter((id) => id !== gather).sort((a, b) => at.get(a)!.x - at.get(b)!.x)) {
      // (Only what's in the way moves: cards the teacher put over each other elsewhere stay as they are.)
      let p = at.get(id)!, moved = false;
      for (let guard = 0; guard < 40; guard++) {
        const over = taken.find((o) => hit(box(id, p), o));
        if (!over) break;
        p = { x: onDot(over.r + GAP), y: p.y };
        moved = true;
      }
      if (moved) { at.set(id, p); taken.push(box(id, p)); }
    }
  }
  const all = [...at.values(), ...(slot ? [slot] : [])];
  const width = Math.max(PAD * 2 + TRAY_W, ...all.map((p) => p.x + TRAY_W + PAD));
  const height = Math.max(PAD * 2 + TRAY_H, ...all.map((p) => p.y + TRAY_H + PAD));
  return { at, heads: [] as { group: number; y: number }[], width, height, slot, free: true };
}

type P = { x: number; y: number };
type Box = { l: number; t: number; r: number; b: number };
/** Does the straight way from a to b run through the card it leaves? Sampled along it (CourseMap's crossesOwn). */
const crosses = (a: P, b: P, c: Box) => [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].some((f) => { const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f; return x > c.l + 4 && x < c.r - 4 && y > c.t + 4 && y < c.b - 4; });
/**
 * Where a line runs, as the map runs its lines (CourseMap's roundCard): straight, unless it would cross the card it
 * leaves, or another line from that card goes round it (`together`); then out to the right, down the gap beside the
 * card, across under (or over) it and down into the card it deals, each answer a lane further out. `k`: the map's units
 * to these (1 in The Zone's own; its zoom over the page).
 */
function route(a: P, b: P, c: Box, lane: number, together: boolean, k = 1): P[] {
  if (!together && !crosses(a, b, c)) return [a, b];
  const STEP = 14 * k, gx = c.r + 16 * k + lane * STEP;
  const midY = b.y > a.y ? Math.max(c.b + 18 * k + lane * STEP, Math.min(b.y - 24 * k, c.b + 30 * k + lane * STEP)) : Math.min(c.t - 18 * k - lane * STEP, b.y - 24 * k);
  return straightIn([a, { x: gx, y: a.y }, { x: gx, y: midY }, { x: b.x, y: midY }, b], c.r + 6 * k, 10 * k);
}
/**
 * A way round a card whose last stretch across is only a few pixels (the card it deals sits almost under its lane): a
 * little step there, two corners in a few pixels, looks like a kink. Instead its lane runs straight down at the card's
 * own diamond: out, down, in. (Only past the card it leaves, `right`; `tol`: how small a step that is.) The map's lines
 * do the same (CourseMap's roundCard).
 */
export function straightIn(pts: P[], right: number, tol: number): P[] {
  if (pts.length !== 5) return pts;
  const [a, , , , b] = pts;
  if (Math.abs(pts[1].x - b.x) > tol || b.x < right) return pts;
  return [a, { x: b.x, y: a.y }, b];
}
/** Each line's lane among the lines from its card: in the order of their answers down the card. */
function lanesOf<T>(ends: { key: string; card: string; a: P; b: P; c: Box; t: T }[]) {
  const lane = new Map<string, number>(), round = new Set<string>();
  for (const card of new Set(ends.map((e) => e.card))) {
    const mine = ends.filter((e) => e.card === card).sort((x, y) => x.a.y - y.a.y);
    mine.forEach((e, i) => lane.set(e.key, i));
    if (mine.some((e) => crosses(e.a, e.b, e.c))) round.add(card);
  }
  return { lane, round };
}
/**
 * The lines between cards in The Zone, drawn inside it (they scroll, and bounce, with its cards): the map's elastic
 * bands, out of the answer's diamond into the card's. Pointed at, the map's mini scissors follow the band; a click cuts
 * it there, and its halves spring home. `content`: The Zone's contents, at the map's size (`width` across).
 */
function ZoneLines({ content, links, width, zoom, onCut }: { content: React.RefObject<HTMLDivElement | null>; links: CopyLink[]; width: number; zoom: number; onCut: (l: CopyLink) => void }) {
  const [pts, setPts] = useState<Record<string, P[]>>({});
  const [snip, setSnip] = useState<{ key: string; f: number; closing?: boolean } | null>(null);
  const [snaps, setSnaps] = useState<Snap[]>([]);
  const seq = useRef(0);
  const keyOf = (l: CopyLink) => `${l.from}|${l.q}|${l.option}>${l.to ?? l.b}`;
  const now = useRef({ links, width });
  useEffect(() => { now.current = { links, width }; });
  useEffect(() => {
    let raf = 0, last = "";
    const measure = () => {
      raf = requestAnimationFrame(measure);
      const box = content.current;
      if (!box) return;
      const c = box.getBoundingClientRect(), s = c.width / (now.current.width || 1);
      if (!s) return;
      const local = (r: DOMRect) => ({ l: (r.left - c.left) / s, t: (r.top - c.top) / s, r: (r.right - c.left) / s, b: (r.bottom - c.top) / s });
      const ends: { key: string; card: string; a: P; b: P; c: Box; t: null }[] = [];
      for (const l of now.current.links) {
        const src = box.querySelector(`[data-tray-card="${CSS.escape(l.a)}"]`), dst = box.querySelector(`[data-tray-card="${CSS.escape(l.b)}"]`);
        if (!src || !dst) continue;
        const sr = local(src.getBoundingClientRect()), dr = local(dst.getBoundingClientRect());
        const dot = box.querySelector(`[data-tray-port="${CSS.escape(`${l.from}|${l.q}|${l.option}`)}"] button`);
        const pr = dot ? local(dot.getBoundingClientRect()) : null;
        // Out of the diamond (just past the card's edge), into the diamond on the top of the card it deals; round its own
        // card when that one is beside or under it.
        // (An answer cut off at the bottom of its card: its line leaves from where the card is cut, as on the map.)
        const cutAt = dot?.closest("[data-row-clip]") ? local(dot.closest("[data-row-clip]")!.getBoundingClientRect()).b - 6 : Infinity;
        const a = pr ? { x: (pr.l + pr.r) / 2 + 9, y: Math.min((pr.t + pr.b) / 2, cutAt) } : { x: sr.r, y: (sr.t + sr.b) / 2 };
        const b = { x: (dr.l + dr.r) / 2, y: dr.t - 1 };
        ends.push({ key: keyOf(l), card: l.a, a, b, c: sr, t: null });
      }
      const { lane, round } = lanesOf(ends), out: Record<string, P[]> = {};
      for (const e of ends) out[e.key] = route(e.a, e.b, e.c, lane.get(e.key) ?? 0, round.has(e.card));
      const key = JSON.stringify(out);
      // (Drawn in the same frame it's measured in: a frame later, a line scrolling or zooming with the cards trails them.)
      if (key !== last) { last = key; drawSoon(() => setPts(out)); }
    };
    measure();
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const k = zoom < 0.55 ? 2 : 1;
  const cut = async (l: CopyLink) => {
    const key = keyOf(l), ps = pts[key];
    if (!ps) return;
    const f = snip?.key === key ? snip.f : 0.5, color = l.q === "#score" ? "#4b56a8" : pathColor(l.option);
    if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setSnip({ key, f, closing: true }); await new Promise((r) => setTimeout(r, 100)); }
    setSnip(null);
    onCut(l);
    setSnaps((x) => [...x, { id: ++seq.current, pts: ps, f, color, k, port: { at: ps[0], size: 12, color }, sock: { at: ps[ps.length - 1], size: 10, color } }]);
  };
  const on = snip && links.find((l) => keyOf(l) === snip.key);
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute left-0 top-0 overflow-visible" width={width} height={1}>
      {on && pts[snip!.key] && <MiniScissors part="back" pts={pts[snip!.key]} f={snip!.f} k={k} closing={snip!.closing} />}
      {links.map((l) => { const ps = pts[keyOf(l)]; return ps ? <ElasticBand key={keyOf(l)} pts={ps} color={l.q === "#score" ? "#4b56a8" : pathColor(l.option)} k={k} on={snip?.key === keyOf(l)} /> : null; })}
      {snaps.map((sn) => <CutBand key={sn.id} snap={sn} onDone={() => setSnaps((x) => x.filter((y) => y.id !== sn.id))} />)}
      {links.map((l) => {
        const key = keyOf(l), ps = pts[key];
        if (!ps) return null;
        return (
          <path key={`hit-${key}`} data-zone-line={key} d={ps.map((q, i) => `${i ? "L" : "M"} ${q.x} ${q.y}`).join(" ")} fill="none" stroke="#000" strokeOpacity={0} strokeWidth={14 * k}
            style={{ pointerEvents: "stroke", cursor: "pointer" }} onPointerDown={(e) => e.stopPropagation()}
            onPointerMove={(e) => {
              if (snip?.closing) return;
              const box = content.current?.getBoundingClientRect(), s = box ? box.width / (width || 1) : 1;
              if (!box) return;
              setSnip({ key, f: Math.min(0.92, Math.max(0.08, nearestF(ps, { x: (e.clientX - box.left) / s, y: (e.clientY - box.top) / s }))) });
            }}
            onPointerLeave={() => setSnip((x) => (x && !x.closing && x.key === key ? null : x))}
            onClick={(e) => { e.stopPropagation(); void cut(l); }}><title>Click to cut this line</title></path>
        );
      })}
      {on && pts[snip!.key] && <MiniScissors part="front" pts={pts[snip!.key]} f={snip!.f} k={k} closing={snip!.closing} />}
    </svg>
  );
}

/**
 * The lock at the top of The Zone: open, its shackle lifted; locked, closed. Locking, the whole lock is pressed (it
 * squashes a little as the shackle drops in, and springs back) and a faint ring spreads round its button; unlocking, it
 * gives a small bounce as the shackle springs up.
 */
function ZoneLock({ locked, button }: { locked: boolean; button: React.RefObject<HTMLButtonElement | null> }) {
  const svg = useRef<SVGSVGElement>(null), shackle = useRef<SVGPathElement>(null), star = useRef<SVGPathElement>(null), spark = useRef<SVGPathElement>(null);
  const was = useRef(locked);
  // Open: the shackle lifted and swung out on its left leg, at an angle.
  const OPEN = "translate(0px, -2.6px) rotate(-30deg)", HALF = "translate(0px, -2.6px) rotate(0deg)";
  useLayoutEffect(() => {
    if (was.current === locked) return;
    was.current = locked;
    const sh = shackle.current, all = svg.current;
    if (!sh || !all || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (locked) {
      all.animate([{ transform: "none" }, { transform: "scale(1.08, 0.86) translateY(1px)", offset: 0.4 }, { transform: "scale(0.97, 1.04)", offset: 0.7 }, { transform: "none" }], { duration: 380, easing: "ease-out" });
      // (Swung back over the body, then down into it.)
      sh.animate([{ transform: OPEN }, { transform: HALF, offset: 0.3 }, { transform: "translate(0px, 0px) rotate(0deg)", offset: 0.5 }, { transform: "translate(0px, 0px) rotate(0deg)" }], { duration: 400, easing: "cubic-bezier(0.45, 0, 0.18, 1)" });
      button.current?.animate([{ boxShadow: "0 0 0 0 rgba(184,134,43,0.4)" }, { boxShadow: "0 0 0 8px rgba(184,134,43,0)" }], { duration: 520, easing: "ease-out" });
      // (As it shuts, the star keyhole lights with a pop, and a sparkle twinkles at its corner.)
      star.current?.animate([{ transform: "scale(1)", fillOpacity: 0 }, { transform: "scale(1)", fillOpacity: 0, offset: 0.45 }, { transform: "scale(1.45)", fillOpacity: 1, offset: 0.72 }, { transform: "scale(1)", fillOpacity: 1 }], { duration: 520, easing: "ease-out" });
      spark.current?.animate([{ transform: "scale(0) rotate(0deg)", opacity: 0 }, { transform: "scale(0) rotate(0deg)", opacity: 0, offset: 0.5 }, { transform: "scale(1.3) rotate(45deg)", opacity: 1, offset: 0.78 }, { transform: "scale(1) rotate(90deg)", opacity: 1 }], { duration: 620, easing: "ease-out" });
    } else {
      all.animate([{ transform: "none" }, { transform: "scale(0.94, 1.06)", offset: 0.5 }, { transform: "none" }], { duration: 300, easing: "ease-out" });
      sh.animate([{ transform: "translate(0px, 0px) rotate(0deg)" }, { transform: HALF, offset: 0.35 }, { transform: OPEN }], { duration: 340, easing: "cubic-bezier(0.3, 1.3, 0.5, 1)" });
      star.current?.animate([{ fillOpacity: 1, transform: "scale(1)" }, { fillOpacity: 0, transform: "scale(0.8)", offset: 0.5 }, { fillOpacity: 0, transform: "scale(1)" }], { duration: 320, easing: "ease-out" });
      spark.current?.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(0)", opacity: 0 }], { duration: 220, easing: "ease-in" });
    }
  }, [locked, button]);
  return (
    <svg ref={svg} width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="overflow-visible [transform-box:fill-box]" style={{ transformOrigin: "50% 100%" }}>
      <path ref={shackle} d="M8 11V7.5a4 4 0 0 1 8 0V11" style={{ transform: locked ? "translate(0px, 0px) rotate(0deg)" : OPEN, transformBox: "fill-box", transformOrigin: "0% 100%" }} />
      <rect x="4" y="11" width="16" height="10" rx="2" />
      {/* A star for a keyhole: hollow while open, lit when locked (The Zone kept, nothing vanishes into the hat). */}
      <path ref={star} d="M12 13.2l.95 1.9 2.1.3-1.52 1.48.36 2.08L12 17.97l-1.89.99.36-2.08-1.52-1.48 2.1-.3z" fill="currentColor" strokeWidth={1.25}
        style={{ fillOpacity: locked ? 1 : 0, transformBox: "fill-box", transformOrigin: "50% 55%" }} />
      <path ref={spark} d="M21 2.6v3.6M19.2 4.4h3.6" strokeWidth={1.4} style={{ opacity: locked ? 1 : 0, transformBox: "fill-box", transformOrigin: "50% 50%" }} />
    </svg>
  );
}

/**
 * A button of The Zone's header: its icon; pointed at (or reached by the keyboard), its name floats just below it, so
 * no button ever moves or grows under the pointer (map-cards.css, .zone-btn). `danger`: its name in red (Close).
 */
function ZoneBtn({ icon, label, danger = false, className = "", ref, ...rest }: { icon: React.ReactNode; label: string; danger?: boolean; className?: string; ref?: React.Ref<HTMLButtonElement> } & React.ButtonHTMLAttributes<HTMLButtonElement> & { [k: `data-${string}`]: unknown }) {
  return (
    <button ref={ref} type="button" {...rest} className={`zone-btn press relative grid h-7 w-7 flex-none place-items-center rounded-lg transition-colors ${className}`}>
      {icon}
      <span aria-hidden="true" className={`zone-btn-label ${danger ? "zone-btn-label-bad" : ""}`}>{label}</span>
    </button>
  );
}

/** Tidy up's icon: a crystal ball; pointed at, a tidy little tree forms in it (map-cards.css, .zone-tidy). */
function TidyIcon() {
  return (
    <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="tidy-icon overflow-visible">
      <circle cx="12" cy="10.5" r="7" /><path d="M7.5 17.5l-1 3h11l-1-3" />
      <g className="tidy-tree" strokeWidth={1.2}>
        <rect x="10.5" y="6" width="3" height="3" rx=".6" /><rect x="7.5" y="11.5" width="3" height="3" rx=".6" /><rect x="13.5" y="11.5" width="3" height="3" rx=".6" />
        <path d="M12 9v1.3M9 11.5v-1.2h6v1.2" />
      </g>
    </svg>
  );
}

/**
 * Close The Zone's icon: a card over a top hat. Pointed at, it drops into the hat, the hat gives a little shake, and a
 * sparkle: empty, as The Zone will be (map-cards.css, .zone-close:hover). The card is cut off at the hat's rim, so it
 * really goes in.
 */
export function MagicHat() {
  return (
    <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="magic-hat flex-none overflow-visible">
      <defs><clipPath id="magic-hat-in"><rect x="0" y="-12" width="24" height="25" /></clipPath></defs>
      <g clipPath="url(#magic-hat-in)"><rect className="hat-card" x="9" y="2.5" width="6" height="7.5" rx="1.1" /></g>
      <g className="hat-body">
        <path d="M4.5 13h15" />
        <path d="M7 13v6.5a1.5 1.5 0 0 0 1.5 1.5h7a1.5 1.5 0 0 0 1.5-1.5V13" />
        <path d="M7 16.5h10" />
      </g>
      <path className="hat-spark" d="M19 4v3M17.5 5.5h3M5 6.5v2M4 7.5h2" />
    </svg>
  );
}

/** The green Copy tag on a copy in The Zone: the Hold tag's shape and sizes (CourseMap). */
function CopyTag({ zoom }: { zoom: number }) {
  const tiny = zoom < 0.26;
  const low = zoom >= 1 ? 0 : zoom >= 0.8 ? 0.8 : zoom >= 0.55 ? 0.55 : zoom >= 0.4 ? 0.4 : 0.26;
  const f = tiny ? 10.5 / zoom : low ? 11 / low : 11.5, u = f / 11.5;
  return (
    <span data-copy-tag data-smoke-tag className="pointer-events-none absolute z-20 rounded-full bg-[#2f7b56] font-semibold text-white shadow-[0_2px_6px_rgba(20,20,18,0.2)]"
      style={{ left: tiny ? TRAY_W / 2 : -8 * u, top: -10 * u, translate: tiny ? "-50% 0" : undefined, fontSize: f, lineHeight: `${20 * u}px`, padding: `0 ${10 * u}px` }}>Copy</span>
  );
}

/** The lesson a placed copy went to, on a signpost as lessons are named on the map: press it to go there. */
function SignLink({ label, lesson, onClick, onOut, fs, room }: { label: string; lesson: string; onClick: () => void; onOut?: (e: React.PointerEvent, lesson: string) => void; fs: (px: number) => number; room: number }) {
  const el = useRef<HTMLSpanElement>(null), text = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  // (One line, as on the map: a long name gets smaller to fit the card, down to 60%, and only then is cut short.)
  const [k, setK] = useState(1);
  const h = fs(30), pad = h / 2 + fs(2);
  useLayoutEffect(() => {
    const t = text.current;
    if (!t) return;
    const natural = t.scrollWidth / k;
    const next = Math.max(0.6, Math.min(1, (room - pad * 2) / natural));
    if (Math.abs(next - k) > 0.01) setK(next);
  }, [label, room, pad, k]);
  useLayoutEffect(() => {
    const b = el.current;
    if (!b) return;
    const measure = () => setSize((s) => (s && s.w === b.offsetWidth && s.h === b.offsetHeight ? s : { w: b.offsetWidth, h: b.offsetHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(b);
    return () => ro.disconnect();
  }, []);
  // Its two points are the lesson's, as on the map: an answer's line let go on the left one deals the lesson; pulled
  // from the right one, a line says what finishing it opens.
  return (
    <span ref={el} className="group/sign relative inline-flex items-center font-semibold text-ink" style={{ height: h, maxWidth: room, padding: `0 ${pad}px`, fontSize: fs(12.5) * k }}>
      {size && <span className="pointer-events-none absolute inset-0 [&_.sign-post_path]:transition-[stroke] group-hover/sign:[&_.sign-post_path]:!stroke-[#9a98ab]"><SignPost w={size.w} h={size.h} edge="#d6d4cd" /></span>}
      <span data-unit={lesson} data-in={lesson} title="Drag an answer’s diamond here: only those students get this lesson" className="sign-node absolute inset-y-0 left-0" style={{ width: h / 2 }} onPointerDown={(e) => e.stopPropagation()}>
        <SignPoint h={h} side="l" fill="#cfcfca" />
      </span>
      <button onClick={onClick} onPointerDown={(e) => e.stopPropagation()} title={`Go to ${label}`} aria-label={`Go to ${label}`} className="press relative min-w-0 truncate hover:text-[#4b56a8]">
        <span ref={text} className="block truncate">{label}</span>
      </button>
      {onOut && (
        <button aria-label={`Choose what finishing ${label} opens`} title={`Choose what finishing ${label} opens`} onPointerDown={(e) => { e.stopPropagation(); onOut(e, lesson); }}
          className="sign-node absolute inset-y-0 right-0 touch-none cursor-crosshair" style={{ width: h / 2 }}>
          <SignPoint h={h} side="r" fill="#cfcfca" />
        </button>
      )}
    </span>
  );
}

/** The ↩ button in a place left in the holding area: its icon only, its name under it on hover. */
function BackButton({ label, onClick, fs }: { label: string; onClick: () => void; fs: (px: number) => number }) {
  return (
    <button onClick={onClick} onPointerDown={(e) => e.stopPropagation()} aria-label={label} className="copy-callback press relative grid place-items-center rounded-xl text-ink-3 transition-colors hover:bg-ink/[0.07] hover:text-ink"
      style={{ width: fs(32), height: fs(32), marginTop: fs(4) }}>
      <svg width={fs(17)} height={fs(17)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
      <span className="copy-tip pointer-events-none absolute left-1/2 top-full whitespace-nowrap rounded-[7px] bg-ink font-medium text-white" style={{ fontSize: fs(11.5), padding: `${fs(3)}px ${fs(8)}px`, marginTop: fs(6) }}>{label}</span>
    </button>
  );
}

/**
 * The holding area, on the map's left while a card is being duplicated with the cards it leads to: the copies, at the
 * map's size, waiting to be dragged into lessons. They can be reordered along their row, held (they wiggle, with a
 * delete and a bundle button, as on the map), bundled and deleted here. A copy put in a lesson, deleted or bundled leaves
 * a dashed place saying so (its lesson's name to go there, or what it's bundled with) and a ↩ button to undo that.
 */
export function CopyTray({ motion, onLessonOut, links = [], onCut, locked = false, onLock, onMinimize, arriving = [], slots = [], heads: names = [], focus, widthPx, snapped, backOver, face, items, cards, placedIn, where, zoom, fill, grabbing, onGrab, onCallBack, onGo, onStop, jiggle, gather, gatherOver = null, pos = null, edited, fanOf, drop = null, onTidy, order, onto, onRemove, onRestore, onGather, onDone, onDuplicate }: {
  /** How it comes and goes when it's minimized and brought back: `going` "min" as it goes into its pocket, `from` the
   *  pocket it comes out of. */
  motion?: { going: () => "min" | null; from: () => DOMRect | null };
  onLessonOut?: (e: React.PointerEvent, lesson: string) => void; links?: CopyLink[]; onCut?: (l: CopyLink) => void; locked?: boolean; onLock: () => void; onMinimize?: () => void; arriving?: string[]; slots?: string[]; heads?: string[]; focus?: { at: number; ids: string[] }; widthPx?: number | null; snapped: string | null; backOver: string | null; face: (m: Module) => React.ReactNode; items: CopyItem[]; cards: Module[]; placedIn: Map<string, string>; where: (lessonId: string) => string; zoom: number; title: string; fill: number | null;
  grabbing: string | null; onGrab: (e: React.PointerEvent, id: string) => void; onCallBack: (id: string) => void; onGo: (lessonId: string, id: string) => void; onStop: () => void;
  jiggle: boolean; gather: string | null; order: { id: string; before: string | null } | null; onto: string | null;
  /** While bundling, a copy held over the empty place: "" (it can go in), or why it can't. */
  gatherOver?: string | null;
  /** Where the teacher put the cards (free), and where a dragged one would land; Tidy up (back to the tree). */
  pos?: Record<string, { x: number; y: number }> | null;
  /** Copies changed in The Zone (no longer the same as the card they're copies of): no Copy tag. */
  edited?: string[];
  /** A bundle's fan, drawn by the map (the same fan as there, with what its cards can do). */
  fanOf?: (bundle: Module, members: Module[], p: { x: number; y: number }) => React.ReactNode; drop?: { id: string; x: number; y: number; lx: number; ly: number; snap: boolean } | null; onTidy?: () => void;
  onRemove: (id: string) => void; onRestore: (id: string) => void; onGather: (id: string) => void; onDone: () => void; onDuplicate: (id: string) => void;
}) {
  // (While a copy is dragged along its row, the others make room for it where it would go.)
  const shown = order ? reorderItem({ items }, order.id, order.before).items : items;
  const { at: at0, heads, width: w0, height: h0, slot, free } = trayLayout(shown, cards, gather, pos);
  // (Room for where a dragged card would land, too, so it can go past the edge and the place grows.)
  // Tidied up: the cards glide back into their tree one after another (the lines with them, drawn from where the cards
  // are each frame), and The Zone keeps the size it had till they're home, so nothing jumps.
  const [gliding, setGliding] = useState<{ w: number; h: number } | null>(null);
  const [wasFree, setWasFree] = useState(free);
  const [had, setHad] = useState({ w: w0, h: h0 });
  // The groups' names show in the tidy tree only: the moment a card's moved, they drift up and fade like smoke.
  const [lastHeads, setLastHeads] = useState(heads);
  const [smoke, setSmoke] = useState<{ group: number; y: number }[] | null>(null);
  if (!free && JSON.stringify(heads) !== JSON.stringify(lastHeads)) setLastHeads(heads);
  if (free !== wasFree) { setWasFree(free); if (!free) { setGliding(had); setSmoke(null); } else if (lastHeads.length) setSmoke(lastHeads); }
  useEffect(() => { if (!smoke) return; const t = setTimeout(() => setSmoke(null), 900); return () => clearTimeout(t); }, [smoke]);
  if (!gliding && (had.w !== w0 || had.h !== h0)) setHad({ w: w0, h: h0 });
  useEffect(() => { if (!gliding) return; const t = setTimeout(() => setGliding(null), GLIDE_MS + 40 * Math.min(items.length, 12) + 80); return () => clearTimeout(t); }, [gliding, items.length]);
  const width = Math.max(drop ? Math.max(w0, drop.x + TRAY_W + PAD) : w0, gliding?.w ?? 0), height = Math.max(drop ? Math.max(h0, drop.y + TRAY_H + PAD) : h0, gliding?.h ?? 0);
  // (The card being dragged about in The Zone: right under the pointer, not where it was.)
  const at = new Map(at0);
  if (drop) at.set(drop.id, { x: drop.lx, y: drop.ly });
  const glideDelay = (i: number) => (gliding ? `${40 * Math.min(i, 12)}ms` : undefined);
  // Let go: the card is where it was let go at once (where its picture was), not sliding over from where it came from.
  const [lastDrop, setLastDrop] = useState(drop);
  const [landed, setLanded] = useState<string | null>(null);
  if (drop !== lastDrop) { setLastDrop(drop); setLanded(!drop && lastDrop ? lastDrop.id : null); }
  useEffect(() => { if (!landed) return; const t = setTimeout(() => setLanded(null), 60); return () => clearTimeout(t); }, [landed]);
  // (Copies still to be put in a lesson: duplicating. None left, kept open with its lock: a workbench.)
  const waiting = items.some((x) => !x.gone && !placedIn.has(x.id));
  const fs = (px: number) => px / zoom;
  const content = useRef<HTMLDivElement>(null), lockBtn = useRef<HTMLButtonElement>(null);
  // (The lines between two cards still here; ones to or from the map, or a placed card, are drawn over the page.)
  const inner = links.filter((l) => !l.out && !l.pending && !placedIn.has(l.a) && !placedIn.has(l.b));
  // (The Zone's own edge never moves while a card is dragged about in it: only what's inside grows, to scroll to;
  // otherwise its edge would follow the card out and it could never be dragged out of it.)
  const frameW = Math.max(w0, gliding?.w ?? 0);
  const trayWidth = widthPx ? widthPx : `clamp(250px, ${Math.round(frameW * zoom + 2)}px, 42vw)`;
  // It opens like a drawer from the map's left, pushing the map aside (and again when Undo brings it back).
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const from = motion?.from();
    if (from) {
      // Out of its pocket (minimized): from the pocket's place and size to its own, its cards showing as it grows.
      // (Measured as it is, not partway through an earlier start of this: React may run it twice.)
      el.getAnimations().forEach((x) => x.cancel());
      el.firstElementChild?.getAnimations().forEach((x) => x.cancel());
      const r = el.getBoundingClientRect();
      el.style.transformOrigin = "0 0";
      el.animate([{ transform: `translate(${from.left - r.left}px, ${from.top - r.top}px) scale(${from.width / r.width}, ${from.height / r.height})`, borderRadius: "10px", opacity: 0.6 }, { transform: "none", borderRadius: "16px", opacity: 1 }], { duration: ZONE_MS, easing: ZONE_EASE });
      el.firstElementChild?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: ZONE_MS, easing: "linear" });
    } else {
      // (As long, and on the same curve, as the copies flying into it: they arrive together. FlyCard. It opens to whatever
      // width it has as it goes, not the width it had at first: the map zooms to fit the copies meanwhile, and its width
      // follows the zoom.)
      el.animate([{ width: "0px", opacity: 0.4 }, { opacity: 1 }], { duration: 620, easing: "cubic-bezier(0.45, 0, 0.18, 1)" });
    }
    // Closing (every copy placed, or Stop copying): it shuts the same way, a picture of it as it was, as the map moves
    // back into the room.
    return () => {
      const r = el.getBoundingClientRect(), k = zoomOf(el);
      if (!r.width || !el.isConnected) return;
      const ghost = el.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-copy-tray");
      // (A picture of it on its way: nothing in it can be pressed or read out.)
      ghost.setAttribute("aria-hidden", "true");
      ghost.inert = true;
      ghost.querySelectorAll("[data-tray-card], [data-tray-slot], [data-tray-body], [data-tray-head], [data-tray-place], [data-tray-port]").forEach((n) => ["data-tray-card", "data-tray-slot", "data-tray-body", "data-tray-head", "data-tray-place", "data-tray-port"].forEach((a) => n.removeAttribute(a)));
      const inner = ghost.querySelector<HTMLElement>(".tree-canvas"), scroll = el.querySelector<HTMLElement>(".tree-canvas");
      Object.assign(ghost.style, { position: "fixed", left: `${r.left / k}px`, top: `${r.top / k}px`, width: `${r.width / k}px`, height: `${r.height / k}px`, margin: "0", zIndex: "20", pointerEvents: "none", zoom: String(k) });
      document.body.append(ghost);
      if (inner && scroll) { inner.scrollTop = scroll.scrollTop; inner.scrollLeft = scroll.scrollLeft; }
      // Minimized: into its pocket over the map (drawn in the same moment), shrinking to its size, its cards fading.
      if (motion?.going() === "min") {
        ghost.style.transformOrigin = "0 0";
        const go = () => {
          const p = document.querySelector("[data-zone-pocket]")?.getBoundingClientRect();
          if (!p) return ghost.remove();
          ghost.animate([{ transform: "none", borderRadius: "16px", opacity: 1 }, { transform: `translate(${p.left - r.left}px, ${p.top - r.top}px) scale(${p.width / r.width}, ${p.height / r.height})`, borderRadius: "10px", opacity: 0.5 }], { duration: ZONE_MS, easing: ZONE_EASE, fill: "forwards" }).onfinish = () => ghost.remove();
          ghost.firstElementChild?.animate([{ opacity: 1 }, { opacity: 0, offset: 0.55 }, { opacity: 0 }], { duration: ZONE_MS, fill: "forwards" });
        };
        requestAnimationFrame(go);
        setTimeout(() => ghost.remove(), ZONE_MS + 400);
        return;
      }
      ghost.animate([{ width: `${r.width / k}px`, opacity: 1 }, { width: "0px", opacity: 0.4 }], { duration: 620, easing: "cubic-bezier(0.45, 0, 0.18, 1)", fill: "forwards" }).onfinish = () => ghost.remove();
      setTimeout(() => ghost.remove(), 900);
    };
    // (Once, as it comes and as it goes: `motion` is a stable pair of functions.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Cards added while it's open: it scrolls to them (their group's name at the top, if it all fits).
  const body = useRef<HTMLDivElement>(null);
  const now = useRef({ at, heads, zoom, items });
  useEffect(() => { now.current = { at, heads, zoom, items }; });
  useEffect(() => {
    const el = body.current, { at, heads, zoom, items } = now.current;
    if (!focus || !el) return;
    const ps = focus.ids.map((id) => at.get(id)).filter((p): p is { x: number; y: number } => !!p);
    if (!ps.length) return;
    const g = items.find((x) => x.id === focus.ids[0])?.group ?? 0, head = heads.find((h) => h.group === g);
    const top = Math.min(head ? head.y - 12 : Infinity, ...ps.map((p) => p.y - 24)) * zoom;
    const bottom = Math.max(...ps.map((p) => p.y + TRAY_H + 24)) * zoom;
    const x = (Math.min(...ps.map((p) => p.x)) + Math.max(...ps.map((p) => p.x + TRAY_W))) / 2 * zoom;
    // (There at once, and what's in it glides from where it was: the same in every browser, and done by the time the
    // copies set off for their places, which they measure then. SCROLL_MS)
    const x0 = el.scrollLeft, y0 = el.scrollTop;
    el.scrollTo({ top: bottom - top > el.clientHeight ? top : Math.max(0, top - (el.clientHeight - (bottom - top)) / 3), ...(el.clientWidth ? { left: Math.max(0, x - el.clientWidth / 2) } : {}) });
    const dx = el.scrollLeft - x0, dy = el.scrollTop - y0, inner = el.firstElementChild as HTMLElement | null;
    if (inner && (dx || dy) && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
      inner.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: SCROLL_MS, easing: "cubic-bezier(0.45, 0, 0.18, 1)" });
  }, [focus?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const titleOf = (id: string) => cards.find((c) => c.id === id)?.title || "Untitled card";
  const gatherTitle = gather ? (cards.find((c) => c.id === gather)?.type === "group" ? titleOf(items.find((x) => x.id === gather)?.was?.id ?? gather) : titleOf(gather)) : "";
  const orderOf = new Map(shown.map((x, i) => [x.id, i]));
  // (The card just let go, and its fan: no sliding to where it now is.)
  // (Separate properties, never the shorthand, so nothing is taken away while another is set.)
  // (Dragged: with the pointer, no easing; just let go: a quick settle onto the dots.)
  const still = (id: string): React.CSSProperties => (drop?.id === id ? { transitionDuration: "0s", transitionDelay: "0s", zIndex: 25 } : landed === id ? { transitionDuration: "140ms", transitionDelay: "0s" } : { transitionDuration: undefined, transitionDelay: glideDelay(orderOf.get(id) ?? 0) });
  const place = (it: CopyItem, p: { x: number; y: number }, hot: boolean, body: React.ReactNode) => (
    <div key={it.id} data-tray-slot={it.id} data-depth={`${it.group ?? 0}:${it.depth}`} data-tray-place={placedIn.has(it.id) ? it.id : undefined}
      className={`absolute flex flex-col items-center justify-center rounded-[18px] border-dashed text-center text-ink-3 transition-[left,top,background-color,border-color] duration-200 ${hot ? "bg-[#eef0fb]" : ""}`}
      style={{ left: p.x, top: p.y, width: TRAY_W, height: TRAY_H, borderWidth: fs(1.5), borderColor: hot ? "#4b56a8" : "#cfcdc5", gap: fs(6), padding: fs(8), transitionDelay: glideDelay(orderOf.get(it.id) ?? 0) }}>{body}</div>
  );
  return (
    <aside ref={box} aria-label="Copies to place" data-copy-tray
      className="copy-tray relative flex flex-none select-none flex-col overflow-hidden rounded-2xl border border-line bg-white h-[calc(100dvh-11.75rem)] sm:h-[calc(100dvh-9.5rem)] min-h-[30rem]"
      style={{ width: trayWidth, height: fill ?? undefined }}>
      {/* (Laid out at its full width while it opens and closes, which only shows more or less of it: nothing in it
          reflows, and a copy flying in finds its place where it will stay.) */}
      <div className="flex min-h-0 flex-1 flex-col" style={{ minWidth: trayWidth }}>
      <div className="flex-none border-b border-line px-3 py-2.5">
        {/* (Narrow, its buttons wrap onto a second line rather than any being cut off.) */}
        <div className="flex flex-wrap items-center justify-end gap-x-1 gap-y-1.5">
          {/* (Its name is short: kept whole, however narrow it is.) */}
          <div className={`text-[13px] font-semibold leading-snug text-ink ${gather ? "min-w-0 flex-1 truncate" : "flex-none whitespace-nowrap"}`}>{gather ? `Bundling with “${gatherTitle}”` : "The Zone"}</div>
          {!gather && <span className="min-w-0 flex-1" />}
          {jiggle || gather
            ? <button onClick={onDone} className="btn btn-dark press h-7 flex-none px-3.5 text-[12.5px]">Done</button>
            : <div className="flex max-w-full flex-wrap items-center justify-end gap-1">
                {/* Icons, each opening out to its name when pointed at. */}
                {/* Cards put about freely: Tidy up puts them back in their tree. */}
                {free && onTidy && (
                  <ZoneBtn onClick={onTidy} aria-label="Tidy up" data-zone-tidy className="zone-tidy text-ink-3 hover:bg-ink/[0.06] hover:text-[#4b56a8]" icon={<TidyIcon />} label="Tidy up" />
                )}
                {/* Locked, it stays open when every card in it is placed, or when it's empty. */}
                <ZoneBtn ref={lockBtn} onClick={onLock} aria-pressed={locked} aria-label={locked ? "Stop keeping The Zone open" : "Keep The Zone open"}
                  className={locked ? "bg-[#faf3e3] text-[#b8862b] shadow-[0_0_0_1.5px_rgba(184,134,43,0.3)] hover:bg-[#f6ecd5]" : "text-ink-3 hover:bg-ink/[0.06] hover:text-ink"}
                  icon={<ZoneLock locked={locked} button={lockBtn} />} label={locked ? "Kept open" : "Keep open"} />
                {onMinimize && (
                  // (The card's own Minimize: one "make it small" across the site.)
                  <ZoneBtn onClick={onMinimize} aria-label="Minimize The Zone" className="text-ink-3 hover:bg-ink/[0.06] hover:text-ink" icon={<Corners in size={14} weight={2.2} />} label="Minimize" />
                )}
                <ZoneBtn onClick={onStop} aria-label="Close The Zone" className="zone-close text-ink-3 hover:bg-bad/[0.07] hover:text-bad" icon={<MagicHat />} label="Close The Zone" danger />
              </div>}
        </div>
        {/* (Narrow, it wraps rather than cutting the name off.) */}
        <div className="mt-0.5 flex items-center gap-1.5 break-words text-[11.5px] leading-snug text-ink-3">
          {/* (Duplicating: the Duplicate icon beside it; a sign, not a button.) */}
          {!gather && !jiggle && waiting && <span data-dup-sign aria-hidden="true" className="dup-sign grid h-4 w-4 flex-none place-items-center text-ink-3">
            {/* (A copy being made: the sheet behind slides out and back, over and over, while copies wait to be placed.) */}
            <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" className="overflow-visible">
              <path className="dup-back" d="M15.5 8.5V5.5a2.5 2.5 0 0 0-2.5-2.5H5.5A2.5 2.5 0 0 0 3 5.5V13a2.5 2.5 0 0 0 2.5 2.5h3" /><rect x="8.5" y="8.5" width="12.5" height="12.5" rx="2.5" />
            </svg>
          </span>}
          {/* (A workbench: kept open, nothing waiting. A little bench, still: nothing's waiting.) */}
          {!gather && !jiggle && !waiting && (
            <span data-bench-sign aria-hidden="true" className="grid h-4 w-4 flex-none place-items-center text-ink-3">
              <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="overflow-visible">
                <path d="M3 11h18" /><path d="M5 11v9M19 11v9" /><path d="M5 15.5h14" opacity=".6" /><rect x="7" y="5.5" width="4" height="5.5" rx=".8" /><rect x="12.5" y="6.5" width="4" height="4.5" rx=".8" />
              </svg>
            </span>
          )}
          <span>{gather ? "Drag copies into the empty place (or tap them)" : jiggle ? "Delete, bundle or duplicate a copy" : waiting ? "Duplication in progress" : "Workbench in use"}</span>
        </div>
      </div>
      {/* (Its dots scroll with the cards: a card let go sits on them.) */}
      <div ref={body} data-tray-body className="tree-canvas relative min-h-0 flex-1 overflow-auto overscroll-none bg-canvas" style={{ backgroundSize: `${DOT * zoom}px ${DOT * zoom}px`, backgroundAttachment: "local" }}
        onPointerDown={(e) => { if (e.target === e.currentTarget && (jiggle || gather)) onDone(); }}>
        <div className="relative" style={{ width: width * zoom, height: height * zoom }} onPointerDown={(e) => { if (e.target === e.currentTarget && (jiggle || gather)) onDone(); }}>
          <div ref={content} data-tray-content data-w={width} className={`absolute left-0 top-0 origin-top-left ${gliding ? "zone-gliding" : ""}`} style={{ width, height, transform: `scale(${zoom})` }}>
            <ZoneLines content={content} links={inner} width={width} zoom={zoom} onCut={(l) => onCut?.(l)} />
            {(smoke ?? []).map((h) => (
              <div key={`smoke-${h.group}`} aria-hidden="true" className="head-smoke pointer-events-none absolute flex items-center font-semibold text-ink-3" style={{ left: PAD, right: PAD, top: h.y, fontSize: fs(11.5), gap: fs(8) }}>
                <span className="truncate">{[...(names[h.group] || "Copies")].map((ch, i) => <span key={i} className="smoke-ch" style={{ animationDelay: `${(i % 9) * 22 + Math.floor(i / 9) * 30}ms`, ["--dx" as string]: `${((i * 37) % 11) - 5}px` }}>{ch}</span>)}</span>
                <span className="smoke-rule flex-1 bg-line" style={{ height: fs(1) }} />
              </div>
            ))}
            {heads.map((h) => (
              <div key={`head-${h.group}`} data-tray-head={h.group} className={`absolute flex items-center font-semibold text-ink-3 ${gliding ? "tray-head-back" : h.group === heads[heads.length - 1].group && slots.length ? "tray-head-in" : ""}`}
                style={{ left: PAD, right: PAD, top: h.y, fontSize: fs(11.5), gap: fs(8) }}>
                <span className="truncate">{names[h.group] || "Copies"}</span>
                <span className="flex-1 bg-line" style={{ height: fs(1) }} />
              </div>
            ))}
            {/* Bundling: a frame round the copy and the empty place beside it, for other copies to be dragged into (the map's). */}
            {gather && slot && at.get(gather) && (() => {
              const a = at.get(gather)!, lift = cards.find((c) => c.id === gather)?.type === "group" ? FAN : 0;
              const over = gatherOver !== null, bad = !!gatherOver;
              return <>
                <div aria-hidden="true" className={`pointer-events-none absolute rounded-[30px] border-dashed transition-colors duration-200 ${bad ? "border-bad/50 bg-bad/[0.04]" : over ? "border-[#4b56a8] bg-[#4b56a8]/[0.08]" : "border-[#4b56a8]/45 bg-[#4b56a8]/[0.035]"}`}
                  style={{ left: a.x - 18, top: a.y - lift - 18, width: slot.x + TRAY_W - a.x + 36, height: TRAY_H + lift + 36, borderWidth: Math.max(2, fs(2)) }} />
                <div data-gather-slot className={`pointer-events-none absolute z-10 flex flex-col items-center justify-center rounded-[18px] border-dashed transition-[transform,background-color,border-color] duration-200 ${bad ? "border-bad/40 bg-white/70 text-bad" : over ? "scale-[1.03] border-[#4b56a8] bg-white text-[#4b56a8]" : "border-[#4b56a8]/35 bg-white/60 text-[#4b56a8]/70"}`}
                  style={{ left: slot.x, top: slot.y, width: TRAY_W, height: TRAY_H, gap: fs(8), borderWidth: Math.max(2, fs(2)) }}>
                  <span className="grid place-items-center rounded-full bg-[#4b56a8]/[0.08] font-light leading-none" style={{ width: fs(56), height: fs(56), fontSize: fs(34) }}>+</span>
                  <span className="px-5 text-center" style={{ fontSize: fs(12) }}>{gatherOver || (over ? "Let go to add it" : "Drag a copy here")}</span>
                </div>
              </>;
            })()}
            {/* A place waiting for a copy that's on its way (several added at once: the places show first). */}
            {slots.filter((id) => arriving.includes(id)).map((id) => { const p = at.get(id); return p ? (
              <div key={`slot-${id}`} aria-hidden="true" className="tray-slot-in absolute rounded-[18px] border-dashed" style={{ left: p.x, top: p.y, width: TRAY_W, height: TRAY_H, borderWidth: fs(1.5), borderColor: "#b9b6ad" }} />
            ) : null; })}
            {shown.map((it) => {
              const p = at.get(it.id)!, m = cards.find((c) => c.id === it.id);
              const lesson = placedIn.get(it.id);
              if (lesson) return place(it, p, backOver === it.id, <>
                {/* "In Week 2", and the lesson's name on a signpost, as the map names it. */}
                {(() => { const [wk, ...name] = where(lesson).split(" · "); return <>
                  <span className="max-w-full truncate" style={{ fontSize: fs(11.5) }}>{name.length ? `In ${wk}` : "In"}</span>
                  <SignLink label={name.length ? name.join(" · ") : wk} lesson={lesson} onClick={() => onGo(lesson, it.id)} onOut={onLessonOut} fs={fs} room={TRAY_W - fs(8) * 2} />
                </>; })()}
                <BackButton label="Call back" onClick={() => onCallBack(it.id)} fs={fs} />
              </>);
              if (it.gone?.why === "removed") return place(it, p, false, <>
                <span style={{ fontSize: fs(12.5) }} className="font-semibold text-ink-2">Removed</span>
                <span style={{ fontSize: fs(11.5), lineHeight: 1.25 }} className="line-clamp-2 px-2">“{titleOf(it.id)}”</span>
                <BackButton label="Bring back" onClick={() => onRestore(it.id)} fs={fs} />
              </>);
              if (it.gone?.why === "bundled") {
                const g = items.find((x) => x.id === (it.gone as { into: string }).into);
                const other = g?.was ? titleOf(g.was.id) : titleOf(g?.id ?? "");
                return place(it, p, false, <>
                  <span style={{ fontSize: fs(11.5) }}>Bundled with</span>
                  <span style={{ fontSize: fs(12.5), lineHeight: 1.25 }} className="line-clamp-2 px-2 font-semibold text-ink-2">“{other}”</span>
                  <BackButton label="Take it out" onClick={() => onRestore(it.id)} fs={fs} />
                </>);
              }
              // A bundle: its cards fanned out of the top of it, behind it, as on the map.
              const fan = m?.type === "group" ? it.members.map((id) => cards.find((c) => c.id === id)).filter((c): c is Module => !!c && c.type !== "group").slice(0, 3) : [];
              const hot = onto === it.id || gather === it.id;
              return m ? (
                <Fragment key={it.id}>
                {fanOf && m.type === "group" && <Fragment key={`fan-${it.id}`}>{fanOf(m, it.members.map((id) => cards.find((c) => c.id === id)).filter((c): c is Module => !!c && c.type !== "group"), p)}</Fragment>}
                {!fanOf && fan.map((c, i) => {
                  const turn = (i - (fan.length - 1) / 2) * 8;
                  return <div key={c.id} aria-hidden="true" className={`pointer-events-none absolute origin-bottom overflow-hidden rounded-[18px] shadow-[0_8px_20px_-12px_rgba(20,20,18,0.4)] transition-[left,top,opacity] duration-200 ${grabbing === it.id ? "opacity-30" : ""} ${arriving.includes(it.id) ? "invisible" : ""}`}
                    style={{ left: p.x + TRAY_W * 0.07 + turn * 2.2, top: p.y - FAN, width: TRAY_W * 0.86, height: TRAY_H * 0.86, transform: `rotate(${turn}deg)`, ...still(it.id) }}><div className="origin-top-left" style={{ width: TRAY_W, height: TRAY_H, transform: "scale(0.86)" }}>{face(c)}</div></div>;
                })}
                <div data-tray-card={it.id} data-tray-slot={it.id} data-depth={`${it.group ?? 0}:${it.depth}`} onPointerDown={(e) => onGrab(e, it.id)}
                  className={`absolute cursor-grab touch-none rounded-[18px] ${snapped === it.id ? "tray-snap" : ""} ${jiggle && grabbing !== it.id ? "animate-[wiggle_0.28s_ease-in-out_infinite_alternate]" : ""} shadow-[0_1px_1px_rgba(20,20,18,0.04),0_2px_6px_-2px_rgba(20,20,18,0.06),0_14px_32px_-18px_rgba(20,20,18,0.38)] transition-[left,top,opacity,box-shadow] duration-200 active:cursor-grabbing ${grabbing === it.id ? "opacity-30" : ""} ${arriving.includes(it.id) ? "invisible" : ""} ${gather && gather !== it.id ? "cursor-pointer" : ""}`}
                  style={{ left: p.x, top: p.y, width: TRAY_W, height: TRAY_H, ...still(it.id), ...(hot ? { boxShadow: `0 0 0 ${fs(3)}px #4b56a8, 0 14px 32px -18px rgba(20,20,18,0.38)` } : {}) }}>
                  {face(m)}
                  {/* A copy waiting to be placed says so, as a held card says Hold (the same size steps as the map zooms
                      out), in green; it goes once the copy is put in a lesson. */}
                  {!jiggle && !it.moved && !edited?.includes(it.id) && <CopyTag zoom={zoom} />}
                  {jiggle && (
                    <>
                      <button onClick={(e) => { e.stopPropagation(); onRemove(it.id); }} onPointerDown={(e) => e.stopPropagation()} aria-label={`Delete ${m.title || "this copy"}`}
                        className="pop absolute z-30 flex items-center justify-center rounded-full border-white bg-[#6f6f6c] text-white shadow-md hover:bg-bad"
                        style={{ left: -fs(10), top: -fs(10), width: fs(28), height: fs(28), borderWidth: fs(2) }}>
                        <span className="block rounded-full bg-white" style={{ height: fs(2.5), width: fs(12) }} />
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); onGather(it.id); }} onPointerDown={(e) => e.stopPropagation()} aria-label={m.type === "group" ? `Add to ${m.title || "this bundle"}` : `Bundle ${m.title || "this copy"} with other copies`}
                        className="pop absolute z-30 flex items-center justify-center rounded-full border-white bg-[#4b56a8] text-white shadow-md hover:bg-[#3c4690]"
                        style={{ right: -fs(10), top: -fs(10), width: fs(28), height: fs(28), borderWidth: fs(2) }}>
                        <svg width={fs(13)} height={fs(13)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></svg>
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); onDuplicate(it.id); }} onPointerDown={(e) => e.stopPropagation()} aria-label={`Duplicate ${m.title || "this copy"}`}
                        className="pop absolute z-30 flex items-center justify-center rounded-full border-white bg-[#2f7b78] text-white shadow-md hover:bg-[#256663]"
                        style={{ right: -fs(10), bottom: -fs(10), width: fs(28), height: fs(28), borderWidth: fs(2) }}>
                        <svg width={fs(13)} height={fs(13)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="12.5" height="12.5" rx="2.5" /><path d="M15.5 8.5V5.5a2.5 2.5 0 0 0-2.5-2.5H5.5A2.5 2.5 0 0 0 3 5.5V13a2.5 2.5 0 0 0 2.5 2.5h3" /></svg>
                      </button>
                    </>
                  )}
                </div>
                </Fragment>
              ) : null;
            })}
          </div>
        </div>
      </div>
      </div>
    </aside>
  );
}

/** A copy being dragged out of the holding area: its face at the map's size, under the pointer. Drawn into <body>. */
export function TrayGhost({ face, m, x, y, scale, glide, delay = 0, slow = false }: { face: (m: Module) => React.ReactNode; m: Module; x: number; y: number; scale: number; glide?: boolean; delay?: number; slow?: boolean }) {
  // (glide: going into its place in the holding area, with a little overshoot, and straightening up.)
  return (
    <div className="pointer-events-none fixed left-0 top-0 z-[75]" style={{ transform: `translate(${x}px, ${y}px)`, transition: glide ? `transform ${slow ? 0.52 : 0.26}s cubic-bezier(0.3, 1.25, 0.5, 1) ${delay}ms` : undefined }}>
      <div className="origin-top-left" style={{ transform: `scale(${scale}) rotate(${glide || slow ? 0 : -2.5}deg)`, transition: glide ? `transform ${slow ? 0.52 : 0.26}s cubic-bezier(0.3, 1.25, 0.5, 1) ${delay}ms` : undefined }}>
        <div className="rounded-[18px] shadow-[0_30px_50px_-20px_rgba(20,20,18,0.55)]" style={{ width: TRAY_W, height: TRAY_H }}>
          {face(m)}
        </div>
      </div>
    </div>
  );
}

/**
 * A copy flying into its place in the holding area as it opens: from where the Duplicate box's picture showed it (or
 * where it was on the map), to its place. One element, moved and grown in one movement (no overshoot); on its way the
 * small face it started as (`mini`, the box's picture) fades into the face it lands as, so it begins and ends looking
 * exactly like what's there. Drawn into <body>; `onDone` when it's landed (the real card shows then, in the same place).
 */
export function FlyCard({ m, face, from, to, delay = 0, mini = false, arc = false, onDone }: {
  m: Module; face: (m: Module) => React.ReactNode; from: { x: number; y: number; w: number }; to: string; delay?: number; mini?: boolean; arc?: boolean; onDone: () => void;
}) {
  const el = useRef<HTMLDivElement>(null), small = useRef<HTMLDivElement>(null), big = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useLayoutEffect(() => {
    const box = el.current;
    if (!box) return;
    let gone = false;
    const s0 = from.w / TRAY_W;
    const start = `translate(${from.x}px, ${from.y}px) scale(${s0})`;
    box.style.transform = start;
    // (A moment for the holding area to be there, so its place can be measured.)
    const t = setTimeout(() => {
      const card = document.querySelector(`[data-tray-card="${CSS.escape(to)}"]`), r = card?.getBoundingClientRect();
      // (Where it will be: if the holding area is still gliding to it (scrolled to new copies), less that glide.)
      const inner = card?.closest("[data-tray-body]")?.firstElementChild, off = inner ? new DOMMatrixReadOnly(getComputedStyle(inner).transform) : null;
      const slot = r && { left: r.left - (off?.e ?? 0), top: r.top - (off?.f ?? 0), width: r.width };
      if (!slot || gone || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { done.current(); return; }
      const end = `translate(${slot.left}px, ${slot.top}px) scale(${slot.width / TRAY_W})${arc ? " rotate(0deg)" : ""}`;
      // (Eased in as well as out: it sets off gently from where it was, not at full speed in its first frame.)
      const ease = "cubic-bezier(0.45, 0, 0.18, 1)", dur = 620;
      // (arc: from a card on the map, it rises a little on its way, as if lifted off the table: halfway, a bit higher, so
      // both halves are as long and it keeps an even pace through the middle.)
      const mid = arc ? [{ transform: `translate(${(from.x + slot.left) / 2}px, ${(from.y + slot.top) / 2 - 48}px) scale(${(s0 + slot.width / TRAY_W) / 2 * 1.04}) rotate(-4deg)`, offset: 0.5 }] : [];
      const a = box.animate([{ transform: arc ? `${start} rotate(0deg)` : start }, ...mid, { transform: end }], { duration: dur, easing: ease, fill: "both" });
      box.animate([{ boxShadow: "0 1px 2px rgba(20,20,18,0.06)" }, { boxShadow: "0 30px 50px -22px rgba(20,20,18,0.5)", offset: 0.5 }, { boxShadow: "0 1px 2px rgba(20,20,18,0.06)" }], { duration: dur, fill: "both" });
      if (mini) {
        small.current?.animate([{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }], { duration: dur, fill: "both" });
        big.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.12 }, { opacity: 1, offset: 0.55 }, { opacity: 1 }], { duration: dur, fill: "both" });
      }
      // Landed: the real card shows in the same place, the same frame. (A timer too, in case the finish never comes:
      // a page that isn't drawing doesn't send it.)
      let landed = false;
      const land = () => { if (!landed && !gone) { landed = true; done.current(); } };
      a.onfinish = land;
      fallback = setTimeout(land, dur + 150);
    }, 30 + delay);
    let fallback = 0 as unknown as ReturnType<typeof setTimeout>;
    return () => { gone = true; clearTimeout(t); clearTimeout(fallback); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    // (Not clipped: the diamonds on its edge, half outside it, fly with it whole. Only the box's small picture is.)
    <div ref={el} data-fly={m.id} className="pointer-events-none fixed left-0 top-0 z-[75] origin-top-left rounded-[18px] bg-white" style={{ width: TRAY_W, height: TRAY_H, willChange: "transform" }}>
      <div ref={big} className="absolute inset-0" style={mini ? { opacity: 0 } : undefined}>{face(m)}</div>
      {mini && (
        // The box's picture, stretched to the card's size: MiniFace is drawn 92 × 128.
        <div className="absolute inset-0 overflow-hidden rounded-[18px]"><div ref={small} className="absolute left-0 top-0 origin-top-left" style={{ width: 92, height: 128, transform: `scale(${TRAY_W / 92}, ${TRAY_H / 128})` }}><MiniFace m={m} /></div></div>
      )}
    </div>
  );
}


/**
 * The lines that cross between The Zone and the map, drawn over the page from where things are on the screen, each
 * frame (the map and The Zone scroll and zoom under them): from a card in The Zone to a card, lesson or week of the course
 * or to a copy already placed; and from a card of the course into The Zone. The map's elastic bands, dashed (they cross
 * over), clipped to The Zone and the map; pointed at, the mini scissors, and a click cuts it.
 */
export function CopyWires({ links, placed, zoom, mapPort, onCut, onHold }: { links: CopyLink[]; placed: Map<string, string>; zoom: number; mapPort: (from: string, q: string, option: number) => { x: number; y: number } | null; onCut?: (l: CopyLink) => void;
  /** Whether a card of the map is on Hold (students don't have it yet). */
  onHold?: (id: string) => boolean }) {
  const [pts, setPts] = useState<Record<string, P[]>>({});
  const [clip, setClip] = useState<{ x: number; y: number; w: number; h: number }[]>([]);
  const [snip, setSnip] = useState<{ key: string; f: number; closing?: boolean } | null>(null);
  const [snaps, setSnaps] = useState<Snap[]>([]);
  const seq = useRef(0);
  const keyOf = (l: CopyLink) => `${l.from}|${l.q}|${l.option}>${l.to ?? l.b}`;
  const now = useRef({ links, placed, mapPort, zoom });
  useEffect(() => { now.current = { links, placed, mapPort, zoom }; });
  // (Which lines are these: at least one end in The Zone, and not both on the map.)
  const crossing = (l: CopyLink, placed: Map<string, string>) => {
    if (l.pending) return !placed.has(l.b);
    if (l.out) return !placed.has(l.a);
    return placed.has(l.a) !== placed.has(l.b);
  };
  // (Measured and drawn: each frame; as anything scrolls; and as the map is drawn afresh, a zoom say, before it's shown.)
  const measureNow = useRef<(sync: boolean) => void>(() => {});
  useLayoutEffect(() => { measureNow.current(false); });
  useEffect(() => {
    let raf = 0, last = "";
    const frame = () => { raf = requestAnimationFrame(frame); measure(true); };
    const onScroll = () => measure(true);
    const measure = (sync: boolean) => {
      const tray = document.querySelector("[data-copy-tray]"), map = document.querySelector<HTMLElement>('[aria-label="Course map"]');
      if (!tray || !map) return;
      const { links, placed, mapPort, zoom } = now.current;
      const t = tray.getBoundingClientRect(), m = map.getBoundingClientRect();
      const ends: { key: string; card: string; a: P; b: P; c: Box; t: null }[] = [];
      // (Lines from The Zone that end on the map, and of those, the ones into a lesson's or week's point.)
      const trunked = new Set<string>(), units = new Set<string>();
      const box = (r?: DOMRect | null): Box | null => (r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null);
      const zoneCard = (id: string) => tray.querySelector(`[data-tray-card="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      const zonePort = (l: CopyLink) => {
        const dot = tray.querySelector(`[data-tray-port="${CSS.escape(`${l.from}|${l.q}|${l.option}`)}"] button`), r = dot?.getBoundingClientRect();
        const cut = dot?.closest("[data-row-clip]")?.getBoundingClientRect();
        return r ? { x: r.left + r.width / 2 + 9 * zoom, y: Math.min(r.top + r.height / 2, cut ? cut.bottom - 6 * zoom : Infinity) } : null;
      };
      for (const l of links) {
        if (!crossing(l, placed)) continue;
        // From: the answer's diamond, in The Zone or on the map.
        const fromZone = !l.pending && !placed.has(l.a);
        let a = fromZone ? zonePort(l) : mapPort(l.from, l.q, l.option);
        if (!a && fromZone) { const r = zoneCard(l.a); if (r) a = { x: r.right, y: r.top + r.height / 2 }; }
        // To: a card's top diamond in The Zone, or on the map (a card, or a lesson's or week's left point).
        let b: P | null = null;
        const toZone = (l.pending || !l.out) && !placed.has(l.b);
        if (toZone) { const r = zoneCard(l.b); if (r) b = { x: r.left + r.width / 2, y: r.top + Math.max(2, 4 * zoom) }; }
        else {
          const n = map.querySelector(`[data-node="${CSS.escape(l.b)}"]`)?.getBoundingClientRect();
          if (n) b = { x: n.left + n.width / 2, y: n.top + Math.max(2, 4 * zoom) };
          else { const u = map.querySelector(`[data-unit="${CSS.escape(l.b)}"]`)?.getBoundingClientRect(); if (u) { b = { x: u.left, y: u.top + u.height / 2 }; units.add(keyOf(l)); } }
          if (fromZone) trunked.add(keyOf(l));
        }
        // (The card it leaves, to go round, as the map's lines do.)
        const c = fromZone ? box(zoneCard(l.a)) : box(map.querySelector(`[data-node="${CSS.escape(l.from)}"]`)?.getBoundingClientRect());
        if (a && b) ends.push({ key: keyOf(l), card: l.a, a, b, c: c ?? { l: a.x, t: a.y, r: a.x, b: a.y }, t: null });
      }
      const { lane, round } = lanesOf(ends), out: Record<string, P[]> = {};
      for (const e of ends) out[e.key] = route(e.a, e.b, e.c, lane.get(e.key) ?? 0, round.has(e.card), zoom);
      // From The Zone onto the map: as the map's own lines between lessons run, down one trunk just inside the map's left
      // edge (each line in its own lane, 7 apart), across the strip just above its card's row (or level with a lesson's
      // or week's point), and down into it: square turns, never across the map's middle. The lanes go in the order of
      // where the lines end, top to bottom, so they don't cross on the trunk.
      const onMap = ends.filter((e) => trunked.has(e.key)).sort((x, y) => x.b.y - y.b.y || x.b.x - y.b.x);
      // (Into a lesson's or week's point, which sits right at the map's edge: down the gap between The Zone and the map,
      // left of the trunk, and straight across into it.)
      onMap.filter((e) => units.has(e.key)).forEach((e, j) => {
        const x = m.left - (8 + j * 10) * zoom;
        if (x <= e.a.x + 6 * zoom) return;
        out[e.key] = [e.a, { x, y: e.a.y }, { x, y: e.b.y }, e.b];
      });
      // (Where a line into a lesson's point goes across, at that point's height: no other line runs along beside it.)
      const across = onMap.filter((e) => units.has(e.key) && out[e.key]?.length === 4).map((e) => ({ y: e.b.y, from: out[e.key][1].x, to: e.b.x }));
      onMap.filter((e) => !units.has(e.key)).forEach((e, i) => {
        const x = m.left + (12 + i * 14) * zoom;
        if (e.b.x < x + 12 * zoom) return;
        const gy = e.b.y - (18 + i * 12) * zoom, end = [{ x, y: gy }, { x: e.b.x, y: gy }, e.b];
        // Leaving its diamond level with one of those: a step up (or down) just out of the diamond first, 12 clear of it.
        const by = across.find((u) => Math.abs(u.y - e.a.y) < 10 * zoom && x > u.from && e.a.x < u.to);
        if (by) { const y = by.y + (e.a.y >= by.y ? 12 : -12) * zoom, sx = e.a.x + 10 * zoom; out[e.key] = [e.a, { x: sx, y: e.a.y }, { x: sx, y }, { x, y }, ...end]; }
        else out[e.key] = [e.a, { x, y: e.a.y }, ...end];
      });
      // (Over The Zone's cards, not its header; and over the map.)
      const z = tray.querySelector("[data-tray-body]")?.getBoundingClientRect() ?? t;
      // (And the gap between them, where the lines cross over.)
      const gap = { left: z.right, top: Math.max(z.top, m.top), width: Math.max(0, m.left - z.right), height: Math.max(0, Math.min(z.bottom, m.bottom) - Math.max(z.top, m.top)) };
      const c = [z, m, gap].map((r) => ({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }));
      const key = JSON.stringify([out, c]);
      // (Drawn in the same frame it's measured in: a frame later, a line trails the map as it scrolls or zooms.)
      if (key !== last) { last = key; if (sync) drawSoon(() => { setPts(out); setClip(c); }); else { setPts(out); setClip(c); } }
    };
    measureNow.current = measure;
    frame();
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", onScroll, { capture: true }); measureNow.current = () => {}; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const k = Math.max(0.6, zoom);
  const shown = links.filter((l) => pts[keyOf(l)]);
  const colorOf = (l: CopyLink) => (l.q === "#score" ? "#4b56a8" : pathColor(l.option));
  // A line is solid only once the card it deals is on the map and dealt: students get that card when they come to its
  // lesson. Dealing into The Zone (the card it deals still there), or to a card on Hold, it's dashed: nothing comes yet.
  const lands = (l: CopyLink) => (l.out || placed.has(l.b) ? l.to ?? null : null);
  const cut = async (l: CopyLink) => {
    const key = keyOf(l), ps = pts[key];
    if (!ps) return;
    const f = snip?.key === key ? snip.f : 0.5;
    if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setSnip({ key, f, closing: true }); await new Promise((r) => setTimeout(r, 100)); }
    setSnip(null);
    onCut?.(l);
    setSnaps((x) => [...x, { id: ++seq.current, pts: ps, f, color: colorOf(l), k, port: { at: ps[0], size: 12 * zoom, color: colorOf(l) }, sock: { at: ps[ps.length - 1], size: 10 * zoom, color: colorOf(l) } }]);
  };
  const on = snip && shown.find((l) => keyOf(l) === snip.key);
  return (
    <svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-[25] h-full w-full">
      <defs><clipPath id="copy-clip">{clip.map((c, i) => <rect key={i} x={c.x} y={c.y} width={c.w} height={c.h} />)}</clipPath></defs>
      <g clipPath="url(#copy-clip)">
        {on && <MiniScissors part="back" pts={pts[snip!.key]} f={snip!.f} k={k} closing={snip!.closing} />}
        {/* Dashed while the card at its map end is on Hold (students don't have it yet); solid once it's dealt. */}
        {shown.map((l) => {
          const to = lands(l), dashed = !to || !onHold || onHold(to);
          return <g key={keyOf(l)} data-zone-band={keyOf(l)} data-dashed={dashed ? "1" : "0"}><ElasticBand pts={pts[keyOf(l)]} color={colorOf(l)} k={k} dashed={dashed} on={snip?.key === keyOf(l)} /></g>;
        })}
        {snaps.map((sn) => <CutBand key={sn.id} snap={sn} onDone={() => setSnaps((x) => x.filter((y) => y.id !== sn.id))} />)}
        {onCut && shown.map((l) => {
          const key = keyOf(l), ps = pts[key];
          return (
            <path key={`hit-${key}`} data-zone-line={key} d={ps.map((q, i) => `${i ? "L" : "M"} ${q.x} ${q.y}`).join(" ")} fill="none" stroke="#000" strokeOpacity={0} strokeWidth={14}
              style={{ pointerEvents: "stroke", cursor: "pointer" }} onPointerDown={(e) => e.stopPropagation()}
              onPointerMove={(e) => { if (!snip?.closing) setSnip({ key, f: Math.min(0.92, Math.max(0.08, nearestF(ps, { x: e.clientX, y: e.clientY }))) }); }}
              onPointerLeave={() => setSnip((x) => (x && !x.closing && x.key === key ? null : x))}
              onClick={(e) => { e.stopPropagation(); void cut(l); }}><title>Click to cut this line</title></path>
          );
        })}
        {on && <MiniScissors part="front" pts={pts[snip!.key]} f={snip!.f} k={k} closing={snip!.closing} />}
      </g>
    </svg>
  );
}

/**
 * The Zone minimized: a small pocket clipped to the map's top edge, the tops of its cards (up to three, in their colours)
 * peeking out of it, and its name. Empty, a faint dashed card waits in it instead. As it appears the cards sink in, one
 * after another; pressed, they rise and The Zone opens out of it (`onOpen`, with where the pocket is). A card of the map
 * let go on it goes into The Zone (`hot`: one is over it).
 */
export function ZonePocket({ tints, count, delay = 0, hot = false, onOpen }: { tints: string[]; count: number; delay?: number; hot?: boolean; onOpen: (r: DOMRect) => void }) {
  const box = useRef<HTMLButtonElement>(null);
  const peeks = () => [...(box.current?.querySelectorAll<HTMLElement>("[data-peek]") ?? [])];
  const still = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  useLayoutEffect(() => {
    if (still()) return;
    // (Down into the pocket, each a little after the one before, with a small bounce at the bottom.)
    peeks().forEach((p, i) => p.animate([{ transform: "translateY(-30px)" }, { transform: "none" }], { duration: 380, delay: delay + i * 60, easing: "cubic-bezier(0.3, 1.35, 0.5, 1)", fill: "backwards" }));
    box.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay: Math.max(0, delay - 160), easing: "linear", fill: "backwards" });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const open = async () => {
    const el = box.current;
    if (!el) return;
    if (!still()) await Promise.all(peeks().map((p, i) => p.animate([{ transform: "none" }, { transform: "translateY(-30px)" }], { duration: 200, delay: i * 35, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" }).finished.catch(() => undefined)));
    onOpen(el.getBoundingClientRect());
  };
  const W = 128, PEEK = 12, BODY = 19;
  return (
    <button ref={box} data-zone-pocket onClick={() => void open()} aria-label={count ? `Open The Zone (${count} card${count === 1 ? "" : "s"} in it)` : "Open The Zone"} title="Open The Zone"
      className="press absolute z-30 block" style={{ left: 16, top: -(PEEK + BODY - 8), width: W, height: PEEK + BODY }}>
      {/* What's in it: the tops of its cards (up to three), or a dashed card when it's empty. */}
      <span className="absolute inset-x-0 top-0 overflow-hidden" style={{ height: PEEK + 2 }}>
        {tints.length
          ? tints.slice(0, 3).map((t, i) => (
            <span key={i} data-peek className="absolute overflow-hidden rounded-[4px] bg-white shadow-[0_1px_3px_rgba(20,20,18,0.18)]" style={{ left: 16 + i * 32, top: 3, width: 26, height: 34, transform: `rotate(${(i - 1) * 2}deg)` }}>
              <span className="block" style={{ height: 11, background: t }} />
            </span>
          ))
          : <span data-peek className="absolute rounded-[4px] border-[1.3px] border-dashed border-[#cfcdc5] bg-white/60" style={{ left: W / 2 - 13, top: 4, width: 26, height: 34 }} />}
      </span>
      <span className={`absolute inset-x-0 bottom-0 grid place-items-center rounded-[6px_6px_11px_11px] border bg-white text-[11.5px] font-semibold shadow-[0_4px_12px_-6px_rgba(20,20,18,0.35)] transition-colors ${hot ? "border-[#4b56a8] text-[#4b56a8]" : "border-line text-ink"}`} style={{ height: BODY }}>
        {count ? `The Zone · ${count}` : "The Zone"}
      </span>
    </button>
  );
}
