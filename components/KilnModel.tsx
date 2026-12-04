"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import { VERSION } from "@/lib/version";
import { paramsOf } from "@/lib/kilnshapes";

// A 3D model to turn around, with a slider for each size its writer left open. The model is a Kiln program
// (public/kiln): text that is read and built, never code that is run. It's built off the page's own thread, by one
// worker the whole page shares (it keeps what it has built, so a slider only rebuilds what depends on it), and drawn
// with the renderer in lib/kiln (loaded only when a model is on screen).

type Part = { name: string; mat: unknown; glows: unknown[]; positions: Float32Array; indices: Uint32Array };
type Seen = { error?: string; queries?: string[]; busy?: boolean; ok?: boolean };
type Answer = { id: number; error?: string; view?: { light?: string; cut?: number; fog?: number }; queries?: string[]; parts: Part[] };

let worker: Worker | null = null, seq = 0;
const waiting = new Map<number, { done: (a: Answer) => void; timer: ReturnType<typeof setTimeout> }>();
const drop = (why: string) => { worker?.terminate(); worker = null; for (const [id, w] of waiting) { clearTimeout(w.timer); w.done({ id, error: why, parts: [] }); } waiting.clear(); };
/** Build a program with these slider values: the parts to draw, or why not. One that takes too long is stopped. */
function build(src: string, sets: Record<string, number>): Promise<Answer> {
  if (!worker) {
    try { worker = new Worker(`/kiln/worker.js?v=${VERSION}`, { type: "module" }); } catch { return Promise.resolve({ id: 0, error: "It couldn’t be loaded here.", parts: [] }); }
    worker.onmessage = ({ data }: MessageEvent<Answer>) => { const w = waiting.get(data.id); if (!w) return; clearTimeout(w.timer); waiting.delete(data.id); w.done(data); };
    worker.onerror = () => drop("It couldn’t be loaded just now.");
  }
  return new Promise((done) => {
    const id = ++seq;
    waiting.set(id, { done, timer: setTimeout(() => drop("heavy"), 25_000) });
    worker!.postMessage({ id, src, sets });
  });
}

const noop = () => () => {};
const nice = (n: number) => String(Number(n.toFixed(3)));
const word = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
/**
 * What the model measured, in plain words: "volume(can) = 6.283185" → "Volume 6.283". When it measured the same thing
 * of more than one part, each says which: "Volume of top 0.068", "Volume of legs 0.012".
 */
function measuredAll(qs: string[]): string[] {
  const read = qs.map((q) => q.match(/^(\w+)\(([^)]*)\)\s*=\s*(>?\s*-?[\d.]+)/)).filter((m): m is RegExpMatchArray => !!m && m[1] in KINDS);
  return read.map((m) => {
    const many = read.filter((x) => x[1] === m[1]).length > 1;
    const what = m[2].split(",").map((x) => x.trim()).filter((x) => x && !/^-?[\d.]+$/.test(x)).map((x) => x.replace(/_/g, " ")).join(" and ");
    return `${KINDS[m[1]]}${many && what ? ` of ${what}` : ""} ${m[3].replace(/-?[\d.]+/, (x) => nice(Number(x)))}`;
  });
}
const KINDS: Record<string, string> = { volume: "Volume", section: "Slice area", gap: "Gap" };

/** The eight corners of the box around some parts (none when there's nothing in them). */
function cornersOf(parts: Part[]): [number, number, number][] {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (let i = 0; i < p.positions.length; i++) { const k = i % 3, v = p.positions[i]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  if (!Number.isFinite(lo[0])) return [];
  return [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n & 1 ? hi[0] : lo[0], n & 2 ? hi[1] : lo[1], n & 4 ? hi[2] : lo[2]]);
}

/** The picture itself: a canvas the model is drawn on, turned by dragging. */
function View({ kiln, sets, most, height, free, onState }: { kiln: string; sets: Record<string, number>; /** Every slider at its top: the room the model is framed with, so it can grow without leaving the picture. */ most?: Record<string, number>; height: number | string; /** The larger view: the wheel and two fingers zoom, and any drag turns it. In a conversation or on a card the page still scrolls over it. */ free?: boolean; onState: (s: Seen) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<{ show: (a: Answer) => void } | null>(null);
  const latest = useRef<Answer | null>(null);
  const room = useRef<[number, number, number][] | null>(null);
  const [nogl, setNogl] = useState(false);
  useEffect(() => {
    let off = false, end = () => {};
    (async () => {
      const [{ createStage }, THREE, { OrbitControls }] = await Promise.all([import("@/lib/kiln/render.js"), import("three"), import("three/examples/jsm/controls/OrbitControls.js")]);
      const cv = canvas.current;
      if (off || !cv) return;
      let st: ReturnType<typeof createStage>;
      try { st = createStage(cv, { dark: () => false }); } catch { setNogl(true); return; }
      const camera = st.camera;
      const controls = new OrbitControls(camera, cv);
      controls.enableDamping = true; controls.enablePan = false; controls.enableZoom = !!free;
      // (Among other things on a page, a finger moving up or down over it scrolls the page; sideways turns the model.)
      cv.style.touchAction = free ? "none" : "pan-y";
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      controls.autoRotate = !still; controls.autoRotateSpeed = 0.7;
      controls.addEventListener("start", () => { controls.autoRotate = false; });
      // (A frame is drawn only when the camera moved: update() says whether it did.)
      st.setTick(() => controls.update());
      // Framed to fit the first time it's drawn, and again if its box changes size before anyone has turned it.
      let bounds: { c: InstanceType<typeof THREE.Vector3>; r: number } | null = null, touched = false;
      controls.addEventListener("start", () => { touched = true; });
      const fit = () => {
        const w = cv.clientWidth, h = cv.clientHeight;
        if (!bounds || w < 40 || h < 40) return;
        const { c } = bounds;
        // (Most of the way to its largest: it starts at a fair size, and at its very largest only just touches the edge.)
        let far = bounds.r;
        for (const [x, y, z] of room.current ?? []) far = Math.max(far, Math.hypot(x - c.x, y - c.y, z - c.z));
        const r = bounds.r + (far - bounds.r) * 0.7;
        const vfov = (camera.fov * Math.PI) / 180, hfov = 2 * Math.atan(Math.tan(vfov / 2) * (w / h));
        const d = Math.max(r / Math.sin(vfov / 2), r / Math.sin(hfov / 2)) * 0.92;
        controls.target.copy(c);
        camera.position.copy(c).add(new THREE.Vector3(1.05, -1.7, 0.95).normalize().multiplyScalar(d));
        camera.near = d / 200; camera.far = d * 20; camera.updateProjectionMatrix();
        controls.minDistance = d * 0.25; controls.maxDistance = d * 3.5; controls.update();
      };
      const show = (a: Answer) => {
        const b = st.show(a.parts, a.view);
        if (!b) return;
        const first = !bounds;
        bounds = { c: b.c, r: b.r };
        if (first) fit();
      };
      const ro = new ResizeObserver(() => { if (!touched) fit(); });
      ro.observe(cv);
      stage.current = { show };
      if (latest.current) show(latest.current);
      end = () => { stage.current = null; ro.disconnect(); controls.dispose(); st.dispose(); };
      if (off) end();
    })().catch(() => { if (!off) setNogl(true); });
    return () => { off = true; end(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Built again whenever a slider moves; only the newest answer is shown.
  const turn = useRef(0);
  useEffect(() => {
    const mine = ++turn.current;
    onState({ busy: true });
    const t = setTimeout(async () => {
      // (Once, before the first picture: how big it gets with every slider at its top.)
      if (most && !room.current) room.current = cornersOf((await build(kiln, most)).parts);
      void build(kiln, sets).then((a) => {
        if (mine !== turn.current) return;
        if (a.error) { onState({ error: a.error === "heavy" ? "It’s too heavy to draw here." : a.error.slice(0, 240), busy: false }); return; }
        latest.current = a;
        stage.current?.show(a);
        onState({ queries: a.queries ?? [], busy: false, ok: true, error: undefined });
      });
    }, 60);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kiln, sets]);
  if (nogl) return <p className="px-3 py-6 text-center text-[12.5px] text-ink-3">This device can’t draw 3D.</p>;
  return <canvas ref={canvas} className="block w-full cursor-grab active:cursor-grabbing" style={{ height }} aria-label="A 3D model: drag to turn it" />;
}

/**
 * A 3D model in a message, on a card or with feedback. `onFix` (a teacher talking with the assistant that made it):
 * when it doesn't build, one press asks for it to be put right. Without it (a student), one that doesn't build
 * simply isn't shown.
 */
export function KilnModel({ kiln, title, onFix, className = "" }: { kiln: string; title?: string; onFix?: (error: string) => void; className?: string }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const sliders = useMemo(() => paramsOf(kiln).filter((p) => p.min !== undefined && p.max !== undefined && p.max > p.min), [kiln]);
  const [sets, setSets] = useState<Record<string, number>>({});
  const most = useMemo(() => (sliders.length ? Object.fromEntries(sliders.map((p) => [p.name, p.max!])) : undefined), [sliders]);
  const [state, setState] = useState<Seen>({});
  const [big, setBig] = useState(false);
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  const box = useRef<HTMLElement>(null);
  // Drawn only while it's on screen (or about to be): a long conversation doesn't keep every model running.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: "240px" });
    io.observe(el);
    return () => io.disconnect();
  }, [mounted]);
  useEffect(() => {
    if (!big) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setBig(false); } };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  }, [big]);
  const name = title?.trim() || "A 3D model";
  const onState = useCallback((s: Seen) => setState((was) => ({ ...was, ...s })), []);
  // (Once it has been drawn, a slider value it can't be built at just leaves the last picture up.)
  const broken = state.error && !state.ok ? state.error : null;
  if (!mounted) return null;
  if (broken && !onFix) return null;
  const facts = measuredAll(state.queries ?? []);
  const controls = (
    <>
      {sliders.length > 0 && (
        <div className="grid gap-x-5 gap-y-2 border-t border-line px-3.5 py-3 sm:grid-cols-2">
          {sliders.map((p) => {
            const v = sets[p.name] ?? p.value;
            return (
              <label key={p.name} className="flex min-w-0 flex-col gap-1 text-[12.5px] text-ink-2">
                <span className="flex items-baseline justify-between gap-2"><span>{word(p.name)}</span><span className="tabular-nums text-ink">{nice(v)}</span></span>
                <input type="range" min={p.min} max={p.max} step={p.step ?? (p.max! - p.min!) / 100} value={v} onChange={(e) => setSets((s) => ({ ...s, [p.name]: Number(e.target.value) }))} className="w-full accent-[#4b56a8]" aria-label={word(p.name)} />
              </label>
            );
          })}
        </div>
      )}
      {facts.length > 0 && <p className="flex flex-wrap gap-1.5 border-t border-line px-3.5 py-2.5 text-[12.5px]" aria-live="polite">{facts.map((f, i) => <span key={i} className="rounded-full bg-lane px-2.5 py-0.5 tabular-nums text-ink-2">{f}</span>)}</p>}
    </>
  );
  return (
    <figure ref={box} className={`m-0 overflow-hidden rounded-2xl border border-line bg-white ${className}`} aria-label={name}>
      <figcaption className="flex items-center gap-1.5 border-b border-line px-3 py-1.5 text-[12px] text-ink-2">
        <Icon name="sparkles" size={12} className="flex-none text-[#4b56a8]" />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <button type="button" onClick={() => setBig(true)} aria-label={`Open “${name}” larger`} title="Larger" className="press grid h-6 w-6 flex-none place-items-center rounded-md text-ink-3 hover:bg-lane hover:text-ink"><Icon name="unfold" size={12} /></button>
      </figcaption>
      {broken
        ? (
          <div className="flex flex-wrap items-center gap-2 bg-[#fdf7ea] px-3 py-2.5 text-[12.5px]">
            <span className="min-w-0 flex-1">This model didn’t build: <span className="text-ink-3">{broken}</span></span>
            {onFix && <button type="button" onClick={() => onFix(broken)} className="btn btn-ghost press h-7 px-2.5 text-[12px]">Ask for a fix</button>}
          </div>
        )
        : (
          <>
            <div className="bg-[#e6e7e6]" style={{ height: 300 }}>{near && !big && <View kiln={kiln} sets={sets} most={most} height={300} onState={onState} />}</div>
            {!big && controls}
          </>
        )}
      {big && createPortal(
        <div data-over-inbox className="fixed inset-0 z-[96] grid place-items-center bg-ink/35 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) setBig(false); }} role="dialog" aria-modal="true" aria-label={name}>
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex flex-none items-center gap-2 border-b border-line px-4 py-2.5 text-[13px]"><Icon name="sparkles" size={13} className="text-[#4b56a8]" /><span className="min-w-0 flex-1 truncate font-medium">{name}</span><button type="button" onClick={() => setBig(false)} className="btn btn-ghost press h-8 px-3 text-[12.5px]">Close</button></div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="bg-[#e6e7e6]"><View kiln={kiln} sets={sets} most={most} height="min(62vh, 560px)" free onState={onState} /></div>
              {controls}
            </div>
          </div>
        </div>, document.body)}
    </figure>
  );
}
