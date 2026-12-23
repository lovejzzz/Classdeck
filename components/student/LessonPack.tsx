"use client";
// zoom-safe: the opening is drawn into <body> (not zoomed) and placed only from screen rects (the sealed pack's, the
// row's cards'); it scales itself by the ratio of those rects to its own size, so a bigger text size lines up too.

import { useEffect, useMemo, useRef, useState } from "react";
import { reducedMotion } from "@/lib/spring";
import { createPortal } from "react-dom";
import "./lesson-pack.css";
import { coverLayers, coverPaper, isPackCover, stripLayers } from "@/lib/packcovers";
import { isPackOpening } from "@/lib/openings/list";

const loadShow = () => import("./PackShow");
const fetchShow = (id: string) => { void Promise.all([loadShow(), import("@/lib/openings/theatre").then((m) => m.fetchOpening(id))]).catch(() => {}); };
/** The 3D openings' player, fetched when it's first needed: null until it's here, false if it can't be had. */
function useShow(wanted: boolean) {
  const [show, setShow] = useState<{ C: typeof import("./PackShow").PackShow } | false | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let on = true; const late = setTimeout(() => { if (on) setShow((s) => s ?? false); }, 6000);
    loadShow().then((m) => { if (on) setShow((s) => s ?? { C: m.PackShow }); }, () => { if (on) setShow(false); });
    return () => { on = false; clearTimeout(late); };
  }, [wanted]);
  return show;
}

// A lesson the student hasn't opened yet waits on the table as a paper pack. Opening it (a tear along the top, or a
// click): it's held up, the strip comes off, the cards rise out of it each showing a strip of its colour, the pack
// drops away and the cards slide out from under the first into their row (lesson-pack-ideas.html, option C).

export interface PackInfo { eyebrow: string; title: string; date?: string; count: number; tints: string[]; /** The teacher's cover (lib/packcovers): unset, the plain paper pack. */ cover?: string; /** How it opens (lib/openings/list.ts): unset, it tears. */ opening?: string }
type Size = { w: number; h: number };

/** The pack's own size for cards of a size: a little wider, with a tear strip on top. */
export function packSize(s: Size) {
  const k = s.w / 180;
  const strip = Math.round(20 * k);
  return { w: s.w + Math.round(16 * k), h: s.h + strip + Math.round(6 * k), strip, k };
}

/** A paper edge pressed into teeth along any of its sides. */
function zig(w: number, h: number, { top = false, bottom = false, a = 3, n = 0 } = {}) {
  const teeth = n || Math.max(8, Math.round(w / 6));
  const sx = w / teeth;
  const p: [number, number][] = [];
  if (top) for (let i = 0; i <= teeth; i++) p.push([i * sx, i % 2 ? a : 0]);
  else p.push([0, 0], [w, 0]);
  if (bottom) for (let i = teeth; i >= 0; i--) p.push([i * sx, i % 2 ? h - a : h]);
  else p.push([w, h], [0, h]);
  return `polygon(${p.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")})`;
}

/** The light on a cover follows the pointer across it (an opal's colours drift, a paper cut's layers shift). */
const tilt = (e: React.PointerEvent<HTMLElement>) => {
  // zoom-safe: a ratio of the pointer to the element's own box, both in screen pixels.
  const el = e.currentTarget, r = el.getBoundingClientRect();
  el.style.setProperty("--mx", (((e.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
  el.style.setProperty("--my", (((e.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
};
const untilt = (e: React.PointerEvent<HTMLElement>) => { e.currentTarget.style.setProperty("--mx", "0"); e.currentTarget.style.setProperty("--my", "0"); };

// The plain pack is white paper in every theme, so its print stays dark too.
const INK = "#1b1b1a", FAINT = "#62625d";
export function PackArt({ info, size, stripRef, flapRef }: { info: PackInfo; size: Size; stripRef?: React.Ref<HTMLDivElement>; flapRef?: React.Ref<HTMLDivElement> }) {
  const P = packSize(size);
  const k = P.k;
  const bodyH = P.h - P.strip + 2;
  const cover = isPackCover(info.cover) ? info.cover! : null;
  // (Made once for what it shows: drawn afresh every time the page draws, the cover's pictures would be put in again on
  // every keystroke elsewhere on the page.)
  const layers = useMemo(() => (cover ? coverLayers(cover, { title: info.title, week: info.eyebrow, count: info.count }) : ""), [cover, info.title, info.eyebrow, info.count]);
  const strip = useMemo(() => (cover ? stripLayers(cover) : ""), [cover]);
  if (cover) {
    const paper = coverPaper(cover);
    return (
      <div className="lp-pack" style={{ width: P.w, height: P.h }} onPointerMove={tilt} onPointerLeave={untilt}>
        <div className="lp-body lp-paper lp-cover" style={{ height: bodyH, background: paper, clipPath: zig(P.w, bodyH, { bottom: true, a: 3.5 * k }) }}>
          <div className="absolute inset-0" dangerouslySetInnerHTML={{ __html: layers }} />
          <div className="lp-ridge" style={{ bottom: 0, height: 13 * k }} />
        </div>
        <div ref={stripRef} className="lp-stripclip" style={{ height: P.strip }}>
          <div className="lp-strip lp-paper lp-cover" style={{ background: paper, clipPath: zig(P.w, P.strip, { top: true, a: 3.5 * k }) }}>
            <div className="absolute inset-0" dangerouslySetInnerHTML={{ __html: strip }} />
            <div className="lp-ridge" style={{ top: 0, height: 11 * k }} />
            <div className="lp-perf" />
            <div className="lp-notch" style={{ left: 9 * k, top: 6 * k }} />
          </div>
        </div>
        {flapRef && <div ref={flapRef} className="lp-flap" style={{ width: P.w * 0.36, height: P.strip - 4 * k, top: 2 * k }} />}
      </div>
    );
  }
  return (
    <div className="lp-pack" style={{ width: P.w, height: P.h }}>
      <div className="lp-body lp-paper" style={{ height: bodyH, clipPath: zig(P.w, bodyH, { bottom: true, a: 3.5 * k }) }}>
        <div className="lp-ridge" style={{ bottom: 0, height: 13 * k }} />
        <div className="absolute text-left" style={{ left: 16 * k, right: 16 * k, top: 26 * k }}>
          <div className="font-bold uppercase" style={{ color: FAINT, fontSize: 9 * k, letterSpacing: "0.2em" }}>{info.eyebrow}</div>
          <div className="font-semibold" style={{ color: INK, marginTop: 7 * k, fontSize: 20 * k, lineHeight: 1.15, letterSpacing: "-0.01em", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{info.title}</div>
          <div style={{ color: FAINT, marginTop: 8 * k, fontSize: 11 * k }}>{[info.date, `${info.count} card${info.count === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}</div>
        </div>
        <div className="lp-band absolute" style={{ left: 16 * k, right: 16 * k, bottom: 30 * k, height: 6 * k }}>
          {info.tints.slice(0, 12).map((t, i) => <i key={i} style={{ background: t }} />)}
        </div>
      </div>
      <div ref={stripRef} className="lp-stripclip" style={{ height: P.strip }}>
        <div className="lp-strip lp-paper" style={{ clipPath: zig(P.w, P.strip, { top: true, a: 3.5 * k }) }}>
          <div className="lp-ridge" style={{ top: 0, height: 11 * k }} />
          <div className="lp-perf" />
          <div className="lp-notch" style={{ left: 9 * k, top: 6 * k }} />
        </div>
      </div>
      {flapRef && <div ref={flapRef} className="lp-flap" style={{ width: P.w * 0.36, height: P.strip - 4 * k, top: 2 * k }} />}
    </div>
  );
}

/** The sealed pack in the lesson's row: pressed (or Enter), it opens. */
export function SealedPack({ info, size, onOpen }: { info: PackInfo; size: Size; onOpen: (el: HTMLElement) => void }) {
  // Its opening's code, fetched while the pack still lies there.
  const { opening } = info;
  useEffect(() => {
    if (!isPackOpening(opening) || reducedMotion()) return;
    const t = setTimeout(() => { fetchShow(opening); }, 600);
    return () => clearTimeout(t);
  }, [opening]);
  return (
    <button type="button" onClick={(e) => onOpen(e.currentTarget)} aria-label={`Open ${info.title}: ${info.count} card${info.count === 1 ? "" : "s"}`} className="lp-sealed block rounded-[6px] outline-offset-4" data-lesson-pack>
      <PackArt info={info} size={size} />
    </button>
  );
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BACK = "cubic-bezier(.3,1.45,.5,1)", OUT = "cubic-bezier(.2,.75,.25,1)", IN = "cubic-bezier(.55,0,.85,.4)";
type Pose = { x: number; y: number; r: number; s: number };
const tf = (p: Pose) => `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) rotate(${p.r}deg) scale(${p.s})`;

/**
 * The opening, over the page. `targets` gives the row's card rects once it's drawn (hidden under this); `onReveal`
 * shows the row as the cards land on it, `onDone` takes this away.
 */
export function PackOpening(props: OpeningProps & { /** The lesson's id. */ seed: string }) {
  // An opening the teacher picked, unless it can't be shown here: then the pack tears, from where it was held.
  const [failed, setFailed] = useState<DOMRect | null>(null);
  const picked = isPackOpening(props.info.opening) ? props.info.opening : null, show = useShow(!!picked);
  const waiting = !!picked && show === null, live = useRef(props);
  useEffect(() => { live.current = props; });
  useEffect(() => {
    if (!waiting) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); live.current.onReveal(); live.current.onDone(); } };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [waiting]);
  if (waiting) { // (It lies where it was meanwhile.)
    const P = packSize(props.size), { left, top, width } = props.from;
    return createPortal(<div aria-hidden="true" className="fixed z-[70]" style={{ left, top, width: P.w, height: P.h, transformOrigin: "0 0", transform: `scale(${width / P.w})` }}><PackArt info={props.info} size={props.size} /></div>, document.body);
  }
  if (picked && show && !failed) return <show.C {...props} opening={picked} onFail={setFailed} />;
  return <TearOpening {...props} from={failed ?? props.from} veiled={!!failed} />;
}

interface OpeningProps {
  from: DOMRect; info: PackInfo; size: Size; faces: React.ReactNode[];
  targets: () => (DOMRect | null)[]; onReveal: () => void; onDone: () => void;
}
function TearOpening({ from, info, size, faces, targets, onReveal, onDone, veiled }: OpeningProps & { /** The page is covered already. */ veiled: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const pack = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const flap = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const P = packSize(size);
  const n = faces.length;
  // Where it's held: the middle of the window, as big as fits.
  const vw = typeof window === "undefined" ? 1200 : window.innerWidth, vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const cx = vw / 2, cy = Math.min(vh * 0.47, vh - P.h * 0.75);
  const held = Math.max(1, Math.min(1.4, (vh * 0.6) / P.h, (vw * 0.72) / P.w));
  const z0 = from.width / P.w;
  // The cards sit in the pack's body, a little below its middle (the strip is above).
  const inY = ((P.strip - 2) / 2) * held;

  useEffect(() => {
    let alive = true, skipped = false;
    const pk = pack.current!, st = strip.current!, fl = flap.current!, cs = cards.current.filter(Boolean) as HTMLDivElement[];
    // A tap once it's torn: everything left plays faster (`rate`), to the same end. A tap while it's still being picked
    // up isn't lost (`queued`): it tears as soon as it's held.
    let rate = 1, queued = false;
    const anim = (el: Element, k: Keyframe[], o: KeyframeAnimationOptions) => { const a = el.animate(k, { fill: "forwards", ...o }); a.playbackRate = rate; return a; };
    const pause = (ms: number) => wait(ms / rate);
    const hurry = () => {
      if (rate > 1) return;
      rate = 4;
      for (const a of root.current?.getAnimations({ subtree: true }) ?? []) a.updatePlaybackRate(4);
    };
    const packFrom: Pose = { x: from.left + from.width / 2 - cx, y: from.top + from.height / 2 - cy, r: 0, s: z0 };
    const packHeld: Pose = { x: 0, y: 0, r: 0, s: held };
    pk.style.transform = tf(packFrom);
    const pose: Pose[] = cs.map((_, i) => ({ x: Math.min(i, 6) * 0.8, y: inY + Math.min(i, 6) * 1.2, r: 0, s: held }));
    cs.forEach((c, i) => { c.style.transform = tf(pose[i]); });

    // The strip: torn to `p` (0–1) along the top, the torn bit curled up at the tear.
    let p = 0;
    const tearTo = (v: number) => {
      p = Math.max(p, Math.min(1, v));
      st.style.clipPath = `inset(0 0 0 ${(p * 100).toFixed(1)}%)`;
      fl.style.opacity = p > 0 ? "1" : "0";
      fl.style.transform = `translate(${(p * P.w - 4).toFixed(1)}px,0) rotate(${(-14 - 14 * Math.min(1, p * 3)).toFixed(1)}deg) scaleX(${(0.3 + 0.7 * Math.min(1, p * 3.5)).toFixed(2)})`;
    };
    let phase: "lift" | "wait" | "drag" | "go" = "lift";
    let release: () => void = () => {};
    const torn = new Promise<void>((r) => { release = r; });
    const autoTear = () => {
      if (phase === "go") return;
      phase = "go";
      const start = p, ms = 520 * (1 - start) + 60;
      let gone = 0, last = performance.now();
      const step = (now: number) => {
        gone += Math.max(0, now - last) * rate; last = now;
        const f = Math.min(1, gone / ms), e = f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2;
        tearTo(start + (1 - start) * e);
        if (f < 1) requestAnimationFrame(step); else release();
      };
      requestAnimationFrame(step);
    };
    const skip = () => { if (skipped) return; skipped = true; onReveal(); onDone(); };

    // Tearing by hand: press on the top of the pack and pull across. Any other press tears it by itself.
    const top = () => pk.getBoundingClientRect();
    const down = (e: PointerEvent) => {
      if (phase === "lift") { queued = true; return; }
      if (phase === "go") { hurry(); return; }
      if (phase !== "wait") return;
      const r = top();
      if (e.clientY >= r.top - 20 && e.clientY <= r.top + r.height * 0.3 && e.clientX >= r.left - 20 && e.clientX <= r.right) {
        phase = "drag";
        root.current?.setPointerCapture(e.pointerId);
      } else autoTear();
    };
    const move = (e: PointerEvent) => {
      if (phase !== "drag") return;
      const r = top();
      tearTo((e.clientX - r.left) / r.width);
      if (p >= 0.9) autoTear();
    };
    const up = () => { if (phase === "drag") autoTear(); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); skip(); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); if (phase === "wait" || phase === "lift") autoTear(); else if (phase === "go") hurry(); }
    };
    const el = root.current!;
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    window.addEventListener("keydown", key, true);

    (async () => {
      // 1 · Picked up: to the middle of the window, a small tilt on the way.
      anim(veil.current!, [{ opacity: veiled ? 1 : 0 }, { opacity: 1 }], { duration: 380, easing: "linear" });
      await anim(pk, [{ transform: tf(packFrom) }, { transform: tf({ x: packFrom.x * 0.4, y: packFrom.y * 0.3, r: -3, s: (z0 + held) / 2 }), offset: 0.55 }, { transform: tf(packHeld) }], { duration: 560, easing: OUT }).finished;
      if (!alive) return;
      cs.forEach((c) => { c.style.opacity = "1"; });
      if (phase === "lift") phase = "wait";
      if (queued) autoTear();
      // Not torn after a while: the corner lifts a little, where it tears.
      const nudge = setTimeout(() => { if (phase === "wait") fl.animate([{ opacity: 0 }, { opacity: 1, transform: "translate(2px,0) rotate(-22deg) scaleX(.45)" }, { opacity: 0 }], { duration: 900, easing: "ease-in-out" }); }, 1600);
      await torn;
      clearTimeout(nudge);
      if (!alive) return;
      // 2 · The strip comes away; the pack gives a little.
      anim(fl, [{ transform: fl.style.transform, opacity: 1 }, { transform: `translate(${P.w * 1.25}px,${-P.strip * 2.5}px) rotate(14deg) scaleX(1)`, opacity: 1, offset: 0.4 }, { transform: `translate(${P.w * 1.7}px,${vh * 0.6}px) rotate(80deg) scaleX(1)`, opacity: 0 }], { duration: 820, easing: "cubic-bezier(.3,.2,.6,1)" });
      anim(pk, [{ transform: tf(packHeld) }, { transform: tf({ ...packHeld, y: 3 }), offset: 0.4 }, { transform: tf(packHeld) }], { duration: 260, easing: OUT });
      // 3 · The cards rise out of it: the ones behind higher, so each shows its colour above the next.
      const stepUp = n > 1 ? Math.min(0.075, 0.42 / (n - 1)) : 0;
      await Promise.all(cs.map((c, i) => {
        const to = { ...pose[i], y: inY - size.h * held * (0.1 + stepUp * i) };
        const a = anim(c, [{ transform: tf(pose[i]) }, { transform: tf(to) }], { duration: 380, delay: 80 + i * 35, easing: BACK });
        pose[i] = to;
        return a.finished;
      }));
      await pause(560);
      if (!alive) return;
      // 4 · The pack drops away: the cards stay where they rose, still behind its front, and it uncovers them as it
      // goes. Only once it's gone do they come forward, down to the row's first place as one stack.
      await anim(pk, [{ transform: tf(packHeld), opacity: 1 }, { transform: tf({ ...packHeld, y: vh * 0.3 }), opacity: 1, offset: 0.7 }, { transform: tf({ ...packHeld, y: vh * 0.45 }), opacity: 0 }], { duration: 420, easing: IN }).finished;
      if (!alive) return;
      pk.style.zIndex = "1";
      const T = targets();
      const first = T.find(Boolean);
      if (!first) { skip(); return; }
      anim(veil.current!, [{ opacity: 1 }, { opacity: 0 }], { duration: 520, delay: 120, easing: "linear" });
      const at = (r: DOMRect, i = 0): Pose => ({ x: r.left + r.width / 2 - cx + i * 0.8, y: r.top + r.height / 2 - cy + i * 1.2, r: 0, s: r.width / size.w });
      await Promise.all(cs.map((c, i) => {
        const to = at(first, i);
        const a = anim(c, [{ transform: tf(pose[i]) }, { transform: tf(to) }], { duration: 440, delay: 80 + (n - 1 - i) * 28, easing: OUT });
        pose[i] = to;
        return a.finished;
      }));
      if (!alive) return;
      // 5 · Spread: the cards slide out from under the first, each to its own place.
      const T2 = targets();
      const lag = n > 1 ? Math.min(45, 260 / (n - 1)) : 0;
      await Promise.all(cs.map((c, i) => {
        const r = T2[i] ?? first;
        return anim(c, [{ transform: tf(pose[i]) }, { transform: tf(at(r)) }], { duration: 560, delay: 60 + i * lag, easing: "cubic-bezier(.25,.9,.3,1)" }).finished;
      }));
      if (!alive) return;
      onReveal();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await anim(root.current!, [{ opacity: 1 }, { opacity: 0 }], { duration: 140, easing: "linear" }).finished;
      if (alive) onDone();
    })();
    return () => {
      alive = false;
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", key, true);
    };
    // Runs once, for the pack it was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createPortal(
    <div ref={root} className="fixed inset-0 z-[70] touch-none select-none" aria-hidden="true" style={{ cursor: "pointer" }}>
      <div ref={veil} className="absolute inset-0 bg-canvas/90" style={{ opacity: veiled ? 1 : 0 }} />
      {faces.map((f, i) => (
        <div key={i} ref={(e) => { cards.current[i] = e; }} className="absolute rounded-[14px] will-change-transform" style={{ left: cx - size.w / 2, top: cy - size.h / 2, width: size.w, height: size.h, zIndex: 10 + n - i, opacity: 0 }}>
          {f}
        </div>
      ))}
      <div ref={pack} className="absolute will-change-transform" style={{ left: cx - P.w / 2, top: cy - P.h / 2, width: P.w, height: P.h, zIndex: 40 }}>
        <PackArt info={info} size={size} stripRef={strip} flapRef={flap} />
      </div>
    </div>,
    document.body,
  );
}

/**
 * The teacher's preview (the cover window): the pack as a student gets it, in a box. Tear it (pull along the top, or
 * press it): its cards rise showing their colours, the pack drops away and they spread out; then it seals itself
 * again, to try once more. Nothing is marked opened.
 */
export function PackPreview({ info, faces, box, seed, play }: { info: PackInfo; faces: React.ReactNode[]; box: { w: number; h: number }; /** The lesson's id. */ seed: string; /** Another number: it opens by itself (an opening was just picked). */ play: number }) {
  const [run, setRun] = useState(0);
  const [failed, setFailed] = useState(false);
  const [played, setPlayed] = useState(play);
  // One stage for all that's played here, put away with the window.
  const theatre = useRef<import("@/lib/openings/theatre").Theatre | null>(null);
  useEffect(() => () => { theatre.current?.dispose(); theatre.current = null; }, []);
  const again = () => setRun((r) => r + 1);
  const show = isPackOpening(info.opening) && !failed && !reducedMotion();
  const key = `${info.opening ?? ""}:${play}:${info.cover ?? ""}:${box.h}`;
  // (Opened by itself once for each pick: sealed again, or with another cover on, it waits to be pressed.)
  const auto = play !== played;
  const done = () => { setPlayed(play); again(); };
  return show
    ? <ShowPreview key={`${run}:${key}`} info={info} faces={faces.slice(0, 8)} box={box} seed={seed} auto={auto} theatre={theatre} onAgain={done} onFail={() => setFailed(true)} />
    : <PreviewRun key={`${run}:${key}`} info={info} faces={faces.slice(0, 8)} box={box} auto={auto} onAgain={done} />;
}

/** The sealed pack in Preview, for an opening of the 3D kind: pressed, the stage takes over. */
function ShowPreview({ info, faces, box, seed, auto, theatre, onAgain, onFail }: { info: PackInfo; faces: React.ReactNode[]; box: { w: number; h: number }; seed: string; auto: boolean; theatre: React.RefObject<import("@/lib/openings/theatre").Theatre | null>; onAgain: () => void; onFail: () => void }) {
  const [on, setOn] = useState(auto), show = useShow(true);
  useEffect(() => { if (show === false) onFail(); }, [show, onFail]);
  const P = packSize(FACE);
  const s = Math.min((box.h * 0.66) / P.h, (box.w * 0.62) / P.w);
  const w = P.w * s, h = P.h * s, at = { left: (box.w - w) / 2, top: box.h * 0.47 - h / 2, width: w, height: h };
  useEffect(() => { fetchShow(info.opening!); }, [info.opening]);
  return (
    <div className="lp-row-in relative overflow-hidden" style={{ width: box.w, height: box.h }}>
      {(!on || !show) && (
        <button type="button" aria-label="Open the pack as a student would" onClick={() => setOn(true)} className="absolute inset-0 cursor-pointer">
          <span className="absolute block text-left" style={{ left: box.w / 2 - P.w / 2, top: box.h * 0.47 - P.h / 2, transform: `scale(${s})` }}><PackArt info={info} size={FACE} /></span>
        </button>
      )}
      {on && show && <show.C opening={info.opening!} info={info} size={FACE} faces={faces} seed={seed} from={at} box={box} theatre={theatre} onDone={onAgain} onFail={onFail} />}
    </div>
  );
}

const FACE = { w: 180, h: 252 };
function PreviewRun({ info, faces, box, auto, onAgain }: { info: PackInfo; faces: React.ReactNode[]; box: { w: number; h: number }; auto: boolean; onAgain: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const pack = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const flap = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const P = packSize(FACE);
  const n = faces.length;
  const s = Math.min((box.h * 0.66) / P.h, (box.w * 0.62) / P.w);
  const cx = box.w / 2, cy = box.h * 0.47;
  const inY = ((P.strip - 2) / 2) * s;
  useEffect(() => {
    let alive = true;
    const pk = pack.current!, st = strip.current!, fl = flap.current!, cs = cards.current.filter(Boolean) as HTMLDivElement[];
    const anim = (el: Element, k: Keyframe[], o: KeyframeAnimationOptions) => el.animate(k, { fill: "forwards", ...o });
    const held: Pose = { x: 0, y: 0, r: 0, s };
    pk.style.transform = tf(held);
    const pose: Pose[] = cs.map((_, i) => ({ x: Math.min(i, 6) * 0.6, y: inY + Math.min(i, 6), r: 0, s }));
    cs.forEach((c, i) => { c.style.transform = tf(pose[i]); });
    // Where they end: a row across the box, as small as it takes to fit.
    const sc = Math.min(s * 0.62, (box.w - 40 - (n - 1) * 12) / (n * FACE.w));
    const row = (i: number): Pose => ({ x: (i - (n - 1) / 2) * (FACE.w * sc + 12), y: box.h * 0.04, r: 0, s: sc });
    let p = 0, phase: "wait" | "drag" | "go" = "wait";
    const tearTo = (v: number) => {
      p = Math.max(p, Math.min(1, v));
      st.style.clipPath = `inset(0 0 0 ${(p * 100).toFixed(1)}%)`;
      fl.style.opacity = p > 0 ? "1" : "0";
      fl.style.transform = `translate(${(p * P.w - 4).toFixed(1)}px,0) rotate(${(-14 - 14 * Math.min(1, p * 3)).toFixed(1)}deg) scaleX(${(0.3 + 0.7 * Math.min(1, p * 3.5)).toFixed(2)})`;
    };
    let release: () => void = () => {};
    const torn = new Promise<void>((r) => { release = r; });
    const autoTear = () => {
      if (phase === "go") return;
      phase = "go";
      if (reducedMotion()) { tearTo(1); release(); return; }
      const start = p, t0 = performance.now(), ms = 520 * (1 - start) + 60;
      const step = (now: number) => {
        const f = Math.min(1, (now - t0) / ms), e = f < 0.5 ? 2 * f * f : 1 - (-2 * f + 2) ** 2 / 2;
        tearTo(start + (1 - start) * e);
        if (f < 1) requestAnimationFrame(step); else release();
      };
      requestAnimationFrame(step);
    };
    const down = (e: PointerEvent) => {
      if (phase !== "wait") return;
      const r = pk.getBoundingClientRect();
      if (e.clientY <= r.top + r.height * 0.3 && e.clientX >= r.left - 16 && e.clientX <= r.right) { phase = "drag"; root.current?.setPointerCapture(e.pointerId); }
      else autoTear();
    };
    const move = (e: PointerEvent) => { if (phase !== "drag") return; const r = pk.getBoundingClientRect(); tearTo((e.clientX - r.left) / r.width); if (p >= 0.9) autoTear(); };
    const up = () => { if (phase === "drag") autoTear(); };
    const el = root.current!;
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    const start = auto ? setTimeout(autoTear, 350) : undefined;
    (async () => {
      await torn;
      if (!alive) return;
      cs.forEach((c) => { c.style.opacity = "1"; });
      if (reducedMotion()) {
        pk.style.opacity = "0";
        cs.forEach((c, i) => { c.style.transform = tf(row(i)); });
        await wait(2200);
        if (alive) onAgain();
        return;
      }
      anim(fl, [{ transform: fl.style.transform, opacity: 1 }, { transform: `translate(${P.w * 1.2}px,${-P.strip * 2.5}px) rotate(14deg)`, opacity: 1, offset: 0.4 }, { transform: `translate(${P.w * 1.5}px,${box.h}px) rotate(80deg)`, opacity: 0 }], { duration: 820, easing: "cubic-bezier(.3,.2,.6,1)" });
      const stepUp = n > 1 ? Math.min(0.075, 0.42 / (n - 1)) : 0;
      await Promise.all(cs.map((c, i) => {
        const to = { ...pose[i], y: inY - FACE.h * s * (0.1 + stepUp * i) };
        const a = anim(c, [{ transform: tf(pose[i]) }, { transform: tf(to) }], { duration: 380, delay: 80 + i * 35, easing: BACK });
        pose[i] = to;
        return a.finished;
      }));
      await wait(520);
      if (!alive) return;
      // (The pack drops away first, uncovering the cards; they come forward only once it's gone.)
      await anim(pk, [{ transform: tf(held), opacity: 1 }, { transform: tf({ ...held, y: box.h * 0.42 }), opacity: 1, offset: 0.7 }, { transform: tf({ ...held, y: box.h * 0.6 }), opacity: 0 }], { duration: 420, easing: IN }).finished;
      if (!alive) return;
      pk.style.zIndex = "1";
      const lag = n > 1 ? Math.min(45, 260 / (n - 1)) : 0;
      await Promise.all(cs.map((c, i) => anim(c, [{ transform: tf(pose[i]) }, { transform: tf(row(i)) }], { duration: 620, delay: 120 + i * lag, easing: "cubic-bezier(.25,.9,.3,1)" }).finished));
      await wait(2000);
      if (!alive) return;
      await Promise.all(cs.map((c) => anim(c, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "linear" }).finished));
      if (alive) onAgain();
    })();
    return () => {
      alive = false;
      clearTimeout(start);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
    };
    // Runs once per seal (the key starts it over).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={root} className="relative touch-none select-none overflow-hidden" style={{ width: box.w, height: box.h, cursor: "pointer" }} aria-label="Preview: tear the pack open as a student would" role="img">
      {faces.map((f, i) => (
        <div key={i} ref={(e) => { cards.current[i] = e; }} className="absolute rounded-[14px] will-change-transform" style={{ left: cx - FACE.w / 2, top: cy - FACE.h / 2, width: FACE.w, height: FACE.h, zIndex: 10 + n - i, opacity: 0 }}>
          {f}
        </div>
      ))}
      <div ref={pack} className="absolute will-change-transform" style={{ left: cx - P.w / 2, top: cy - P.h / 2, width: P.w, height: P.h, zIndex: 40 }}>
        <PackArt info={info} size={FACE} stripRef={strip} flapRef={flap} />
      </div>
    </div>
  );
}

export interface Repack { info: PackInfo; faces: React.ReactNode[]; cards: DOMRect[]; at: { left: number; top: number; zoom: number } }
/**
 * Start over, in Student View: the opening played backwards. Over each lesson's row on screen its empty pack appears
 * where the row starts, its cards fly up above it, slide down inside it (behind its front) and the strip seals the top
 * again. `onDone` swaps the rows for their sealed packs.
 */
export function PackClosing({ groups, size, onDone }: { groups: Repack[]; size: Size; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const P = packSize(size);
  useEffect(() => {
    let alive = true;
    const el = root.current!;
    const anim = (e: Element, k: Keyframe[], o: KeyframeAnimationOptions) => e.animate(k, { fill: "forwards", ...o });
    (async () => {
      await Promise.all(groups.map(async (g, gi) => {
        const box = el.querySelector<HTMLElement>(`[data-g="${gi}"]`)!;
        const pk = box.querySelector<HTMLElement>("[data-pack]")!, st = box.querySelector<HTMLElement>(".lp-stripclip")!;
        const cs = [...box.querySelectorAll<HTMLElement>("[data-card]")];
        const z = g.at.zoom, cx = g.at.left + (P.w * z) / 2, cy = g.at.top + (P.h * z) / 2;
        // The pack's own place, and a card's centre above its body (clear of it) and inside it.
        const bodyTop = cy - (P.h * z) / 2 + (P.strip - 2) * z, inY = cy + ((P.strip - 2) / 2) * z;
        const above = bodyTop - (size.h * z) / 2 - 3;
        st.style.clipPath = "inset(0 0 0 100%)";
        // 1 · The empty pack comes up into its place, open at the top.
        anim(pk, [{ transform: `translate(0px,40px) scale(${z * 0.96})`, opacity: 0 }, { transform: `translate(0px,0px) scale(${z})`, opacity: 1 }], { duration: 360, delay: gi * 90, easing: "cubic-bezier(.2,.75,.25,1)" });
        // 2 · Its cards gather above it, the last first, as one stack.
        await Promise.all(cs.map((c, i) => {
          const r = g.cards[i];
          const from = `translate(${(r.left + r.width / 2 - cx).toFixed(1)}px,${(r.top + r.height / 2 - cy).toFixed(1)}px) scale(${r.width / size.w})`;
          const to = `translate(${(Math.min(i, 6) * 0.8).toFixed(1)}px,${(above - cy).toFixed(1)}px) scale(${z})`;
          c.style.transform = from;
          return anim(c, [{ transform: from }, { transform: `translate(${((r.left + r.width / 2 - cx) * 0.5).toFixed(1)}px,${((r.top + r.height / 2 - cy) * 0.5 + (above - cy) * 0.5 - 30).toFixed(1)}px) scale(${z}) rotate(${(i % 2 ? 3 : -3)}deg)`, offset: 0.55 }, { transform: to }], { duration: 560, delay: gi * 90 + 120 + (cs.length - 1 - i) * Math.min(60, 300 / Math.max(1, cs.length)), easing: "cubic-bezier(.3,.6,.3,1)" }).finished;
        }));
        if (!alive) return;
        // 3 · Behind the pack's front (they're clear of it, so nothing jumps), down inside it.
        cs.forEach((c) => { c.style.zIndex = "1"; });
        await Promise.all(cs.map((c, i) => anim(c, [{ transform: `translate(${(Math.min(i, 6) * 0.8).toFixed(1)}px,${(above - cy).toFixed(1)}px) scale(${z})` }, { transform: `translate(${(Math.min(i, 6) * 0.8).toFixed(1)}px,${(inY - cy + Math.min(i, 6)).toFixed(1)}px) scale(${z})` }], { duration: 340, delay: i * 25, easing: "cubic-bezier(.55,0,.6,1)" }).finished));
        if (!alive) return;
        // 4 · The strip seals the top again, and the pack gives a little.
        await anim(st, [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0% 0 0)" }], { duration: 380, easing: "cubic-bezier(.45,.05,.55,.95)" }).finished;
        anim(pk, [{ transform: `translate(0px,0px) scale(${z})` }, { transform: `translate(0px,3px) scale(${z})`, offset: 0.4 }, { transform: `translate(0px,0px) scale(${z})` }], { duration: 260, easing: "cubic-bezier(.2,.75,.25,1)" });
        await wait(260);
      }));
      if (alive) onDone();
    })();
    return () => { alive = false; };
    // Runs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(
    <div ref={root} className="pointer-events-none fixed inset-0 z-[70]" aria-hidden="true">
      {groups.map((g, gi) => {
        const z = g.at.zoom;
        return (
          <div key={gi} data-g={gi} className="absolute" style={{ left: g.at.left + (P.w * z) / 2, top: g.at.top + (P.h * z) / 2, width: 0, height: 0 }}>
            {g.faces.map((f, i) => (
              <div key={i} data-card className="absolute rounded-[14px] will-change-transform" style={{ left: -size.w / 2, top: -size.h / 2, width: size.w, height: size.h, zIndex: 50 + g.faces.length - i }}>{f}</div>
            ))}
            <div data-pack className="absolute will-change-transform" style={{ left: -P.w / 2, top: -P.h / 2, width: P.w, height: P.h, zIndex: 40, opacity: 0 }}>
              <PackArt info={g.info} size={size} />
            </div>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
