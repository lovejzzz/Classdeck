"use client";

import { useEffect, useRef } from "react";
import { onFrame, reducedMotion } from "@/lib/spring";
import { along, bandPath, bandWidth, Chain, leftAfterCut, polyLength, twang, upTo } from "@/lib/elastic";

type P = { x: number; y: number };

/**
 * A wire between two cards as an elastic band (lib/elastic.ts): straight and taut, thinner the further it's stretched,
 * with a soft halo so it reads on the dotted map. A band that has just been made twangs as it catches.
 */
export function ElasticBand({ pts, color, k, on, dashed, fresh, flow }: {
  /** From the answer's diamond to the card's, round its own card (down the gap beside it) if the straight way would cross it. */
  pts: P[]; color: string;
  /** The map's line scale (2 zoomed right out). */
  k: number;
  /** Pointed at, or its card picked: a touch thicker. */
  on?: boolean;
  /** Into another lesson. */
  dashed?: boolean;
  /** Just made: it twangs. */
  fresh?: boolean;
  /** Students have taken it (with students' paths shown). */
  flow?: boolean;
}) {
  const band = useRef<SVGPathElement>(null), halo = useRef<SVGPathElement>(null);
  const L = polyLength(pts), d = bandPath(pts);
  // (Its ends as they are now: a card dealt by the answer moves under it as the band twangs, and the twang must end
  // where the band is, not where it was made.)
  const now = useRef(pts);
  useEffect(() => { now.current = pts; });
  useEffect(() => {
    if (!fresh || reducedMotion()) return;
    // It fills in from the faint line it was shown as, while it twangs.
    band.current?.animate([{ strokeOpacity: 0.3 }, { strokeOpacity: 1 }], { duration: 320, easing: "ease-out" });
    let t = 0;
    const off = onFrame((dt) => {
      t += dt;
      const p = bandPath(now.current, twang(t));
      band.current?.setAttribute("d", p); halo.current?.setAttribute("d", p);
      if (t > 0.5) { const end = bandPath(now.current); band.current?.setAttribute("d", end); halo.current?.setAttribute("d", end); off(); }
    });
    return off;
    // the twang plays once, as the band is made
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <path ref={halo} d={d} fill="none" stroke={color} strokeOpacity={on ? 0.18 : 0.08} strokeWidth={(on ? 10 : 7) * k} strokeLinecap="round" style={{ transition: "stroke-opacity 0.25s, stroke-width 0.25s" }} />
      {/* (Just made: it fills in from the faint line it was shown as.) */}
      <path ref={band} d={d} fill="none" stroke={color} strokeWidth={(bandWidth(L) + (on ? 0.6 : 0)) * k} strokeLinecap="round" strokeDasharray={dashed ? `${7 * k} ${6 * k}` : undefined} style={{ transition: "stroke-width 0.2s" }} />
      {flow && <path d={d} fill="none" stroke={color} strokeWidth={2.6 * k} strokeLinecap="round" className="tree-flow" />}
    </>
  );
}

/**
 * A band being pulled out of an answer (or waiting on the menu): thinner and paler the further it's stretched. It runs
 * the way it will when it's made: round its card, down the gap beside it, when the straight way would cross the card.
 */
export function PulledBand({ pts, color, k }: { pts: P[]; color: string; k: number }) {
  const L = polyLength(pts);
  return <path d={bandPath(pts)} fill="none" stroke={color} strokeOpacity={Math.max(0.5, Math.min(0.95, 1.2 - L / 600))} strokeWidth={bandWidth(L) * k} strokeLinecap="round" />;
}

/** The line a band will become, drawn in faint from the answer to the card it's over (line-join-ideas.html, 4). */
export function PreviewBand({ pts, color, k }: { pts: P[]; color: string; k: number }) {
  return <path d={bandPath(pts)} pathLength={1} className="band-preview" fill="none" stroke={color} strokeOpacity={0.3} strokeWidth={bandWidth(polyLength(pts)) * k} strokeLinecap="round" strokeDasharray="1 1" />;
}

const BLADE = "M -1.4 0 C -1.5 -4 -0.8 -10 0.2 -14 C 0.6 -11.5 1.5 -4.5 1.4 0 Z";
/**
 * The mini scissors on a band (cutter-ideas.html, 1): steel blades about 14 px, small black rings, straddling the band.
 * Drawn in two parts, so one blade can go behind the band: "back" (that blade) before it, "front" (the rest) after it.
 */
export function MiniScissors({ pts, f, k, part, closing }: { pts: P[]; f: number; k: number; part: "back" | "front"; closing?: boolean }) {
  const at = along(pts, f), deg = at.deg;
  const open = closing ? 0 : 15;
  const turn = (a: number) => ({ transform: `rotate(${a}deg)`, transition: "transform 90ms ease-in" });
  const handle = <><path d="M 0 0 L 0 4" stroke="#2d2d2b" strokeWidth={1.6} /><ellipse cx={0} cy={7.5} rx={2.6} ry={3.4} fill="none" stroke="#2d2d2b" strokeWidth={1.5} /></>;
  return (
    <g transform={`translate(${at.x.toFixed(1)} ${at.y.toFixed(1)}) rotate(${deg.toFixed(1)}) scale(${k}) translate(0 8)`} style={{ pointerEvents: "none" }}>
      {part === "back" ? (
        <g style={turn(open)}><path d={BLADE} fill="#dcdcd8" stroke="#6f6f6a" strokeWidth={0.5} /></g>
      ) : (
        <>
          <g style={turn(open)}>{handle}</g>
          <g style={turn(-open)}><path d={BLADE} fill="#e6e6e2" stroke="#6f6f6a" strokeWidth={0.5} />{handle}</g>
          <circle r={1} fill="#8a8a84" />
        </>
      )}
    </g>
  );
}

export type Snap = {
  id: number;
  /** The band as it was (its points, as ElasticBand's), and how far along it the cut was. */
  pts: P[]; f: number; color: string; k: number;
  /** The answer's diamond and the card's (where the halves go home); left out when another wire keeps that diamond lit. */
  port?: { at: P; size: number; color: string };
  sock?: { at: P; size: number; color: string };
  /** The card the band dealt, and how far above its top its diamond sits: if the card moves as the band goes (it goes
   *  back into its lesson's row), that half goes home to it where it is, not where it was. */
  to?: string; lift?: number;
};

/**
 * A band just cut ("In the air"): each half springs back to its own natural length (40% of what it was stretched to), a
 * wave running down it, so it whips past its diamond, bounces back out and wobbles; all the while it's drawn into its
 * diamond, and the diamond fades with it, gone together in about 0.95 s.
 */
export function CutBand({ snap, onDone }: { snap: Snap; onDone: () => void }) {
  const p1 = useRef<SVGPathElement>(null), p2 = useRef<SVGPathElement>(null), dPort = useRef<SVGGElement>(null), dSock = useRef<SVGGElement>(null), sockAt = useRef<SVGGElement>(null);
  const done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => {
    const { pts, f } = snap, a = pts[0], b = pts[pts.length - 1];
    const L = polyLength(pts), rest = (l: number) => Math.max(18, Math.min(90, l * 0.4)), w0 = bandWidth(L) * snap.k;
    // Each half from its diamond to the cut (round its card's turns, if it went round the card).
    const halves = [new Chain(upTo(pts, f), 20, rest(L * f), undefined, 11 + snap.id), new Chain(upTo([...pts].reverse(), 1 - f), 20, rest(L * (1 - f)), undefined, 29 + snap.id)];
    const anchors = [a, b], paths = [p1, p2];
    if (reducedMotion()) { done.current(); return; }
    // Where the card it dealt is now, on the map (it may be on its way back into its row).
    const live = (): P | null => {
      const svg = p1.current?.ownerSVGElement, el = snap.to ? document.querySelector<HTMLElement>(`[data-node="${CSS.escape(snap.to)}"]`) : null;
      if (!svg || !el) return null;
      // zoom-safe: two of the page's own rects compared, and the map's own width over the drawn one.
      const sr = svg.getBoundingClientRect(), r = el.getBoundingClientRect(), s = sr.width / (svg.width.baseVal.value || sr.width || 1);
      return { x: (r.left + r.width / 2 - sr.left) / s, y: (r.top - sr.top) / s - (snap.lift ?? 8) };
    };
    let age = 0;
    const off = onFrame((dt) => {
      age += dt;
      const now = live();
      // The card moved: its half moves with it, all of a piece (not yanked after it like a whip). A reading that jumps
      // further than a card can fly in a frame is a glitch of its landing animation, and is passed over.
      const was = anchors[1], dx = now ? now.x - was.x : 0, dy = now ? now.y - was.y : 0;
      if (now && (dx || dy) && Math.hypot(dx, dy) < 400) {
        for (const q of halves[1].p) { q.x += dx; q.px += dx; q.y += dy; q.py += dy; }
        anchors[1] = now;
        // (Its diamond sits on the card's top edge, a little below where the band ends.)
        sockAt.current?.setAttribute("transform", `translate(${now.x.toFixed(1)} ${(now.y + (snap.lift ?? 8) - 1).toFixed(1)})`);
      }
      const left = leftAfterCut(age);
      halves.forEach((c, i) => {
        c.r = c.rStart * Math.max(0.002, left);
        c.step(dt, anchors[i]);
        paths[i].current?.setAttribute("d", c.shape(w0));
      });
      for (const g of [dPort.current, dSock.current]) if (g) { g.setAttribute("opacity", left.toFixed(3)); g.style.scale = String(0.8 + 0.2 * left); }
      if (left <= 0) { off(); done.current(); }
    });
    return off;
  }, [snap]);
  const half = { fill: snap.color, stroke: "#fff", strokeWidth: 0.9 * snap.k, paintOrder: "stroke" as const, strokeLinejoin: "round" as const };
  return (
    <g style={{ pointerEvents: "none" }}>
      <path ref={p1} {...half} />
      <path ref={p2} {...half} />
      {snap.port && <g transform={`translate(${snap.port.at.x} ${snap.port.at.y})`}><g ref={dPort}><Rhomb size={snap.port.size} color={snap.port.color} /></g></g>}
      {snap.sock && <g ref={sockAt} transform={`translate(${snap.sock.at.x} ${snap.sock.at.y})`}><g ref={dSock}><Rhomb size={snap.sock.size} color={snap.sock.color} /></g></g>}
    </g>
  );
}

/** A map diamond (MapShapes Diamond: a rounded square on its point, with a 2 px edge), in SVG. */
const Rhomb = ({ size, color }: { size: number; color: string }) => (
  <rect x={-(size - 2) / 2} y={-(size - 2) / 2} width={size - 2} height={size - 2} rx={2} transform="rotate(45)" fill={color} stroke={color} strokeWidth={2} />
);
