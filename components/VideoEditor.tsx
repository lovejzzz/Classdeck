"use client";
/* eslint-disable react-hooks/refs, react-hooks/purity, react-hooks/immutability -- the play clock and the media elements live in refs, read by the
   event handlers and the frame loop (the compiler can't tell those closures from rendering). */

// The debug recorder's full editor (dark, design 4 of video-editor-ideas.html). A viewer, an inspector on the right
// (the selected clip's Zoom and Position, with keyframes; text and pictures; the selfie's shape and hiding), and the
// tracks: the recording on the bottom, and text, pictures and pieces of the recording on up to three tracks above,
// made as they're needed. Tools: Select (A), Blade (B), Text (T); V turns a clip off. Pictures are dragged in.
// zoom-safe: it is drawn on document.body (outside the zoomed .qh-page), so pointer positions and boxes are screen pixels alike.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  closeGap, drawFrame, FONT_FAMILY, pxOf, fillGap, find, gapsOf, needs, putOnMain, splitAll, keyed, lengthOf, lenOf, mainAt, mainStarts, MAX_TRACKS, newId, overAt, picBox, place, remove,
  retakeAt, seen, selfieBox, setKeyed, split, startOf, textBox, update,
  type Drawable, type Edit, type Item, type Key, type Picture, type Retake, type Shape, type Text, type Video,
} from "@/lib/edit";
import { warmUp } from "@/lib/camwarm";
import { FONTS } from "@/lib/fonts";
import { FAMILY } from "./fonts";
import { lengthOf as takeLength } from "@/lib/trim";
import { QUALITIES, renderEdit, sizeOf, type Quality } from "@/lib/editExport";
import { framesOf } from "@/lib/trim";
import { ask } from "./Confirm";

export type Takes = { screen: Blob; cam: Blob | null; tab: Blob | null };
/** Pictures dragged in, by their address (kept while the page is open, so the editor can be closed and opened again). */
export const PICTURES = new Map<string, ImageBitmap>();
/** Selfies recorded again in the editor, by their file's key (kept while the page is open). */
export const RETAKES = new Map<string, Blob>();
// The site's fonts, for texts drawn on the picture.
Object.assign(FONT_FAMILY, FAMILY);
/** A font's files, fetched (the site only fetches one once something uses it): the picture can draw in it then. */
const loadFont = (id?: string) => (id && FAMILY[id] ? document.fonts.load(`600 48px ${FAMILY[id]}`).catch(() => []) : Promise.resolve([]));
const TEXT_COLORS = ["#ffffff", "#1b1b1a", "#ffcc33", "#e5484d", "#3d68a6", "#2f7a4b", "#6c74b8", "#e88aa8"];
const URLS = new WeakMap<Blob, string>();
const urlOf = (b: Blob) => { let u = URLS.get(b); if (!u) { u = URL.createObjectURL(b); URLS.set(b, u); } return u; };

type Tool = "select" | "blade";
const mmss = (s: number, tenths = false) => `${Math.floor(s / 60)}:${(tenths ? (s % 60).toFixed(1).padStart(4, "0") : String(Math.floor(s) % 60).padStart(2, "0"))}`;
const MAIN_H = 84, TRACK_H = 38, LABEL_W = 78, SELFIE_H = 32;
/** The pointer while the Blade is picked: a razor blade, cutting where its middle is. */
const BLADE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="18" viewBox="0 0 28 16"><path fill="#fff" stroke="#111" stroke-width="1.1" d="M3 1.5h22a1.8 1.8 0 0 1 1.8 1.8v2.6a2.1 2.1 0 0 0 0 4.2v2.6a1.8 1.8 0 0 1-1.8 1.8H3a1.8 1.8 0 0 1-1.8-1.8v-2.6a2.1 2.1 0 0 0 0-4.2V3.3A1.8 1.8 0 0 1 3 1.5z"/><g fill="#111"><path d="M8.6 7.1h10.8a.9.9 0 0 1 0 1.8H8.6a.9.9 0 0 1 0-1.8z"/><circle cx="10.4" cy="8" r="2.1"/><circle cx="17.6" cy="8" r="2.1"/><circle cx="4.6" cy="8" r="1"/><circle cx="23.4" cy="8" r="1"/></g><path d="M14 0v16" stroke="#e5484d" stroke-width="1"/></svg>')}") 15 9, crosshair`;

const I = {
  // A razor blade: the Blade tool.
  // A double-edged razor blade (notched ends, the slot and its two holes cut through).
  blade: (
    <svg width="26" height="15" viewBox="0 0 28 16" aria-hidden="true">
      <defs><mask id="qh-blade-cut"><rect width="28" height="16" fill="#fff" /><path d="M8.6 7.1h10.8a.9.9 0 0 1 0 1.8H8.6a.9.9 0 0 1 0-1.8z" fill="#000" /><circle cx="10.4" cy="8" r="2.1" fill="#000" /><circle cx="17.6" cy="8" r="2.1" fill="#000" /><circle cx="4.6" cy="8" r="1" fill="#000" /><circle cx="23.4" cy="8" r="1" fill="#000" /></mask></defs>
      <path mask="url(#qh-blade-cut)" fill="currentColor" d="M3 1.5h22a1.8 1.8 0 0 1 1.8 1.8v2.6a2.1 2.1 0 0 0 0 4.2v2.6a1.8 1.8 0 0 1-1.8 1.8H3a1.8 1.8 0 0 1-1.8-1.8v-2.6a2.1 2.1 0 0 0 0-4.2V3.3A1.8 1.8 0 0 1 3 1.5z" />
    </svg>
  ),
  select: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M5 3v16l4.5-4.5L13 21l2.5-1-3.5-6.5H18z" /></svg>,
  text: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M5 6V4h14v2M12 4v16M9 20h6" /></svg>,
  play: <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4v16l13-8z" /></svg>,
  pause: <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z" /></svg>,
  undo: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3" /></svg>,
  redo: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m15 14 5-5-5-5M20 9H9a5 5 0 0 0 0 10h3" /></svg>,
  trash: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>,
  shrink: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" /></svg>,
  person: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4 4-6 8-6s7 2 8 6" /></svg>,
  magnet: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15" /><path d="m5 8 4 4" /><path d="m12 15 4 4" /></svg>,
  rocket: <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" /><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" /><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" /><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" /></svg>,
  zoomIn: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4M11 8v6M8 11h6" /></svg>,
  zoomOut: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4M8 11h6" /></svg>,
  eyeOff: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-3 3.6M6.5 7.6C4.3 9.2 3 12 3 12s4 6 9 6c1.6 0 3-.4 4.3-1" /></svg>,
};

function Seg<T extends string>({ value, options, onPick, label }: { value: T; options: [T, React.ReactNode, string?][]; onPick: (v: T) => void; label: string }) {
  return (
    <span role="radiogroup" aria-label={label} className="inline-flex rounded-[8px] bg-[#2c2c2e] p-0.5">
      {options.map(([v, l, tip]) => (
        <button key={v} role="radio" aria-checked={value === v} title={tip} onClick={() => onPick(v)}
          className={`h-7 min-w-8 whitespace-nowrap rounded-[6px] px-2 text-[12px] ${value === v ? "bg-[#48484a] text-white" : "text-[#a1a1a6] hover:text-white"}`}>{l}</button>
      ))}
    </span>
  );
}
function Slider({ value, min, max, step = 0.01, onChange, onDone, label, show }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onDone?: () => void; label: string; show: string }) {
  return (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label} onChange={(e) => onChange(Number(e.target.value))} onPointerUp={onDone} onKeyUp={onDone}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-white" />
      <span className="w-10 flex-none text-right font-mono text-[11.5px] tabular-nums text-[#d1d1d6]">{show}</span>
    </span>
  );
}
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="mb-3 flex items-center gap-2"><span className="w-[70px] flex-none text-[12px] text-[#a1a1a6]">{label}</span>{children}</div>;
}

export function VideoEditor({ takes, aspect, edit, onEdit, onClose, onDiscard, onSave, onDone }: {
  takes: Takes; aspect: number; edit: Edit;
  onEdit: (e: Edit) => void;
  /** Back to the small window (the edit stays). */
  onClose: () => void;
  onDiscard: () => void;
  /** The video made (and the debug log with it, when ticked): saved to the computer; the editor stays open. */
  onSave: (video: Blob, log: boolean) => void;
  /** Close editor (after saving): back to the page as it was. */
  onDone: () => void;
}) {
  const e = edit;
  const W = 1280, H = Math.round(W / aspect / 2) * 2;
  // (One address per take for as long as the page is open: pieces laid over later still need it after the editor is
  // closed and opened again.)
  const urls = useMemo(() => ({ screen: urlOf(takes.screen), cam: takes.cam ? urlOf(takes.cam) : null, tab: takes.tab ? urlOf(takes.tab) : null }), [takes]);
  const length = lengthOf(e);

  // —— Undo ——
  const past = useRef<Edit[]>([]), future = useRef<Edit[]>([]);
  const eRef = useRef(e);
  eRef.current = e;
  const before = useRef<Edit | null>(null);
  /** Change the edit. `live`: part of a drag (one undo step for the whole drag, taken when it began). */
  const change = useCallback((next: Edit, live = false) => {
    if (!live && next === e && !before.current) return;
    if (live) { if (!before.current) before.current = e; }
    else { past.current.push(before.current ?? e); before.current = null; future.current = []; }
    onEdit(next);
  }, [e, onEdit]);
  const undo = () => { const p = past.current.pop(); if (!p) return; future.current.push(e); onEdit(p); };
  const redo = () => { const f = future.current.pop(); if (!f) return; past.current.push(e); onEdit(f); };

  // —— Time ——
  const [t, setT] = useState(0);
  const tRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const play = useRef<{ from: number; at: number } | null>(null);
  const seek = (to: number) => { const v = Math.max(0, Math.min(length, to)); tRef.current = v; setT(v); if (play.current) play.current = { from: v, at: performance.now() }; };
  const toggle = () => {
    if (play.current) { play.current = null; setPlaying(false); return; }
    const x = els.current;
    if (x && !x.gain) { try { const ac = new AudioContext(), g = ac.createGain(); ac.createMediaElementSource(x.main).connect(g).connect(ac.destination); x.gain = g; } catch { /* the element's own volume, up to 100% */ } }
    if (tRef.current >= length - 0.05) tRef.current = 0;
    play.current = { from: tRef.current, at: performance.now() };
    setPlaying(true);
  };

  // —— Sources: the recording (once for the bottom track, once for each piece laid over it), the camera, the tab's sound ——
  const els = useRef<{ main: HTMLVideoElement; cam: HTMLVideoElement | null; tab: HTMLAudioElement | null; over: Map<string, HTMLVideoElement>; retakes: Map<string, HTMLVideoElement>; live: HTMLVideoElement | null; gain?: GainNode } | null>(null);
  if (!els.current && typeof document !== "undefined") {
    const v = (src: string, muted: boolean) => { const x = document.createElement("video"); x.src = src; x.muted = muted; x.playsInline = true; x.preload = "auto"; return x; };
    els.current = { main: v(urls.screen, false), cam: urls.cam ? v(urls.cam, true) : null, tab: urls.tab ? Object.assign(document.createElement("audio"), { src: urls.tab, preload: "auto" }) : null, over: new Map(), retakes: new Map(), live: null };
  }
  useEffect(() => () => { const x = els.current; if (!x) return; x.main.pause(); x.cam?.pause(); x.tab?.pause(); x.over.forEach((o) => o.pause()); x.retakes.forEach((o) => o.pause()); }, []);
  const lastMain = useRef<string | null>(null);
  // Recording the selfie again: the camera and microphone from the playhead, while the video plays.
  const recording = useRef<{ rec: MediaRecorder; stream: MediaStream; t0: number; at: number; parts: Blob[] } | null>(null);
  const stopRef = useRef<() => void>(() => {});
  const [recState, setRecState] = useState<"off" | "starting" | "on">("off");
  const keep = (m: HTMLMediaElement, s: number, go: boolean, jump: boolean) => {
    if (jump || Math.abs(m.currentTime - s) > (go ? 0.35 : 0.02)) { try { m.currentTime = s; } catch { /* not loaded yet */ } }
    if (go && m.paused) void m.play().catch(() => {});
    if (!go && !m.paused) m.pause();
  };
  const sync = useCallback((now: number, go: boolean) => {
    const x = els.current;
    if (!x) return;
    const m = mainAt(e, now);
    const jump = (m?.c.id ?? null) !== lastMain.current;
    lastMain.current = m?.c.id ?? null;
    // Your voice at `v`: the recording (site + voice) at v, the site's sound alone at 1 - v (when it was kept apart).
    const v = x.tab ? Math.max(0, Math.min(1, e.selfie.voice ?? 1)) : 1;
    // Where the selfie is recorded again (or being recorded now), the first voice gives way: the site's sound alone.
    const r = retakeAt(e, now), over = !!r || !!recording.current;
    if (m && !m.c.off && m.c.kind === "video") {
      const vol = m.c.muted ? 0 : m.c.volume ?? 1;
      const mv = over && x.tab ? 0 : over ? 0 : v;
      x.main.muted = vol === 0 || mv === 0;
      // (Louder than recorded goes through a gain, made on the first Play.)
      if (x.gain) { if (x.gain.gain.value !== vol * mv) x.gain.gain.value = vol * mv; } else x.main.volume = Math.min(1, vol * mv);
      keep(x.main, m.s, go, jump);
      if (x.cam) { if (seen(e.selfie) && !r) keep(x.cam, m.s, go, jump); else x.cam.pause(); }
      const tv = x.tab ? (over ? 1 : 1 - v) * vol : 0;
      if (x.tab) { if (tv > 0) { x.tab.volume = Math.min(1, tv); keep(x.tab, m.s, go, jump); } else x.tab.pause(); }
    } else { x.main.pause(); x.cam?.pause(); x.tab?.pause(); }
    x.retakes.forEach((v, id) => { if (id !== r?.c.id && !v.paused) v.pause(); });
    if (r && !recording.current) {
      let rvEl = x.retakes.get(r.c.id);
      const file = RETAKES.get(r.c.file);
      if (!rvEl && file) { rvEl = document.createElement("video"); rvEl.src = urlOf(file); rvEl.playsInline = true; rvEl.preload = "auto"; x.retakes.set(r.c.id, rvEl); }
      const rv = x.tab ? e.selfie.voice ?? 1 : 1;
      if (rvEl) { rvEl.muted = rv === 0; rvEl.volume = Math.min(1, rv); keep(rvEl, r.s, go, false); }
    }
    const shown = new Set<string>();
    for (const o of overAt(e, now)) {
      if (o.c.kind !== "video") continue;
      shown.add(o.c.id);
      let v = x.over.get(o.c.id);
      if (!v) { v = document.createElement("video"); v.src = urls.screen; v.muted = true; v.playsInline = true; v.preload = "auto"; x.over.set(o.c.id, v); }
      keep(v, o.s, go, false);
    }
    x.over.forEach((v, id) => { if (!shown.has(id) && !v.paused) v.pause(); });
  }, [e, urls.screen]);

  // —— The picture ——
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawn = useRef(false);
  const draw = useCallback(() => {
    const c = canvas.current, x = els.current;
    if (!c || !x) return;
    const ctx = c.getContext("2d")!;
    const ok = (v: HTMLVideoElement | null | undefined) => (v && v.readyState >= 2 && !v.seeking ? v : null);
    // While a take is still finding its frame (just jumped), the last picture stays rather than a black one.
    const src = (slot: string): HTMLVideoElement | null | undefined => (slot === "main" ? x.main : slot === "cam" ? x.cam : slot === "live" ? x.live : x.over.get(slot) ?? x.retakes.get(slot));
    if (drawn.current && needs(e, tRef.current).some((n) => { const v = src(n.slot); return !!v && !ok(v); })) return;
    drawn.current = true;
    drawFrame(ctx, W, H, e, tRef.current, (slot) => (slot === "main" ? ok(x.main) : slot === "cam" ? ok(x.cam) : slot === "live" ? ok(x.live) : (ok(x.over.get(slot)) ?? ok(x.retakes.get(slot)) ?? (PICTURES.get(slot) as Drawable | undefined) ?? null)));
  }, [e, W, H]);
  useEffect(() => {
    let raf = 0, lastSet = 0;
    const loop = (now: number) => {
      if (play.current) {
        const v = play.current.from + (now - play.current.at) / 1000;
        if (v >= length) { tRef.current = length; play.current = null; setPlaying(false); setT(length); if (recording.current) stopRef.current(); }
        else tRef.current = v;
        if (now - lastSet > 33) { setT(tRef.current); lastSet = now; }
      }
      if (exporting.current) { const x = els.current; x?.main.pause(); x?.cam?.pause(); x?.tab?.pause(); }
      else { sync(tRef.current, !!play.current); draw(); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [sync, draw, length]);
  useEffect(() => { if (!play.current) setT(tRef.current); }, [e]);
  // (The fonts its texts are in, fetched once it opens.)
  useEffect(() => { for (const x of e.tracks.flat()) if (x.kind === "text") void loadFont(x.font); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const seekAfter = useRef<number | null>(null);
  useEffect(() => { if (seekAfter.current != null) { const v = seekAfter.current; seekAfter.current = null; seek(v); } });

  // —— Selection and tools ——
  const [sel, setSel] = useState<string | "selfie" | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  // Snapping (N): a moved clip or a trimmed end jumps to the edges near it, the playhead and the start.
  const [snap, setSnap] = useState(true);
  const item = sel && sel !== "selfie" ? find(e, sel) : null;
  const [note, setNote] = useState<string | null>(null);
  const say = (s: string) => { setNote(s); window.setTimeout(() => setNote((n) => (n === s ? null : n)), 2600); };

  function addText() {
    const c: Text = { id: newId("t"), kind: "text", start: tRef.current, dur: 3, text: "Text", size: "m", style: "dark", x: 0.5, y: 0.14 };
    const next = place(e, c, tRef.current, 0);
    if (!next) return say(`Up to ${MAX_TRACKS} tracks: make room on one first.`);
    change(next); setSel(c.id); setTool("select");
    window.setTimeout(() => document.querySelector<HTMLTextAreaElement>("[data-ve-text]")?.select(), 30);
  }
  const toggleOff = () => { if (item) change(update(e, item.id, (c) => ({ ...c, off: !c.off }))); };
  const del = () => { if (typeof sel === "string" && sel.startsWith("gap:")) { change(closeGap(e, Number(sel.slice(4)))); setSel(null); return; } if (item) { if (e.main.length === 1 && e.main[0].id === item.id) return say("The recording needs one piece left on the bottom track."); change(remove(e, item.id)); setSel(null); } };

  // Keys, while the editor is open (not while typing in a box).
  const keys = useRef<(ev: KeyboardEvent) => void>(() => {});
  keys.current = (ev: KeyboardEvent) => {
    const el = ev.target as HTMLElement;
    if (document.querySelector("[data-confirm]")) return;
    // Typing in a box keeps its keys; a button, slider or tick that was just clicked doesn't (Space plays, arrows step).
    const typing = el.closest("textarea, select, [contenteditable]") || (el instanceof HTMLInputElement && !["range", "checkbox", "radio", "button", "color"].includes(el.type));
    if (typing) { if (ev.key === "Escape") el.blur(); return; }
    if ([" ", "ArrowLeft", "ArrowRight"].includes(ev.key) && el instanceof HTMLElement && el !== document.body) el.blur();
    const k = ev.key.toLowerCase(), mod = ev.metaKey || ev.ctrlKey;
    let used = true;
    if (mod && k === "z") { if (ev.shiftKey) redo(); else undo(); }
    else if (mod) used = false;
    else if (k === "a") setTool("select");
    else if (k === "b") setTool("blade");
    else if (k === "t") addText();
    else if (k === "v") toggleOff();
    else if (k === "n") setSnap((x) => !x);
    else if (k === " ") { if (recording.current) stopRef.current(); else toggle(); }
    else if (k === "backspace" || k === "delete") del();
    else if (k === "escape") { if (exp === "form" || exp === "done") setExp(null); else if (exp === "run") cancelExport(); else setSel(null); }
    else if (k === "arrowleft") seek(tRef.current - (ev.shiftKey ? 1 : 1 / 30));
    else if (k === "arrowright") seek(tRef.current + (ev.shiftKey ? 1 : 1 / 30));
    else used = false;
    if (used) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  };
  useEffect(() => {
    const on = (ev: KeyboardEvent) => keys.current(ev);
    // (Space on a focused button would also click it when the key comes up: not here.)
    const upSpace = (ev: KeyboardEvent) => { if (ev.key === " " && !(ev.target as HTMLElement).closest?.("textarea, input[type=text], input[type=number], [contenteditable]")) ev.preventDefault(); };
    window.addEventListener("keydown", on, true);
    window.addEventListener("keyup", upSpace, true);
    return () => { window.removeEventListener("keydown", on, true); window.removeEventListener("keyup", upSpace, true); };
  }, []);

  // —— Dragging on the picture: text, pictures and the selfie move; a selected video clip moves its picture ——
  const viewDrag = useRef<{ id: string; fx: number; fy: number; x0: number; y0: number; w: number; h: number } | null>(null);
  function hitView(fx: number, fy: number): string | null {
    const c = canvas.current!.getContext("2d")!;
    const now = tRef.current, over = overAt(e, now).reverse();
    // The selfie is on top of everything.
    const m0 = mainAt(e, now);
    if (seen(e.selfie) && (retakeAt(e, now) || (m0 && !m0.c.off && takes.cam))) { const b = selfieBox(e.selfie, W, H); if (fx >= b.x && fx <= b.x + b.w && fy >= b.y && fy <= b.y + b.h) return "selfie"; }
    for (const o of over) {
      if (o.c.kind === "text") { const b = textBox(c, o.c, W, H); if (fx >= b.x && fx <= b.x + b.w && fy >= b.y && fy <= b.y + b.h) return o.c.id; }
      if (o.c.kind === "image") { const b = picBox(o.c, W, H); if (fx >= b.x && fx <= b.x + b.w && fy >= b.y && fy <= b.y + b.h) return o.c.id; }
      if (o.c.kind === "video") return o.c.id;
    }
    return m0 ? m0.c.id : null;
  }
  function onViewDown(ev: React.PointerEvent<HTMLCanvasElement>) {
    const r = ev.currentTarget.getBoundingClientRect(), fx = ((ev.clientX - r.left) / r.width) * W, fy = ((ev.clientY - r.top) / r.height) * H;
    const id = hitView(fx, fy);
    setSel(id);
    if (!id) return;
    const it = id === "selfie" ? null : find(e, id);
    const s = it?.kind === "video" ? sourceTime(it) : null;
    const x0 = id === "selfie" ? e.selfie.x : it?.kind === "video" ? keyed(it.xKeys, s ?? it.in, it.x) : (it as Text | Picture).x;
    const y0 = id === "selfie" ? e.selfie.y : it?.kind === "video" ? keyed(it.yKeys, s ?? it.in, it.y) : (it as Text | Picture).y;
    viewDrag.current = { id, fx: ev.clientX, fy: ev.clientY, x0, y0, w: r.width, h: r.height };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  }
  function onViewMove(ev: React.PointerEvent<HTMLCanvasElement>) {
    const d = viewDrag.current;
    if (!d) return;
    const dx = (ev.clientX - d.fx) / d.w, dy = (ev.clientY - d.fy) / d.h;
    if (Math.abs(dx) + Math.abs(dy) < 0.002) return;
    if (d.id === "selfie") return change({ ...e, selfie: { ...e.selfie, x: clamp(d.x0 + dx, 0, 1), y: clamp(d.y0 + dy, 0, 1) } }, true);
    const it = find(e, d.id);
    if (!it) return;
    if (it.kind === "video") return change(update(e, it.id, (c) => withXY(c as Video, sourceTime(c as Video), d.x0 + dx * 2, d.y0 + dy * 2)), true);
    change(update(e, it.id, (c) => ({ ...c, x: clamp(d.x0 + dx, 0, 1), y: clamp(d.y0 + dy, 0, 1) })), true);
  }
  function onViewUp() { if (viewDrag.current && before.current) change(e); viewDrag.current = null; }

  /** Where the playhead is in a clip's recording (or its start, when the playhead is elsewhere). */
  function sourceTime(c: Video): number {
    const st = startOf(e, c), now = tRef.current;
    return now >= st && now <= st + lenOf(c) ? c.in + (now - st) : c.in;
  }
  const inClip = (c: Video) => { const st = startOf(e, c); return tRef.current >= st - 1e-3 && tRef.current <= st + lenOf(c) + 1e-3; };
  function withZoom(c: Video, s: number, v: number): Video { const k = setKeyed(c.zoomKeys, s, v); return k ? { ...c, zoomKeys: k } : { ...c, zoom: v }; }
  function withXY(c: Video, s: number, x: number, y: number): Video {
    const kx = setKeyed(c.xKeys, s, clamp(x, -1.5, 1.5)), ky = setKeyed(c.yKeys, s, clamp(y, -1.5, 1.5));
    return kx && ky ? { ...c, xKeys: kx, yKeys: ky } : { ...c, x: clamp(x, -1.5, 1.5), y: clamp(y, -1.5, 1.5) };
  }
  const keyAt = (keys: Key[], s: number) => keys.find((k) => Math.abs(k.s - s) < 1 / 60);
  function toggleKey(c: Video, which: "zoom" | "pos") {
    const s = sourceTime(c);
    if (which === "zoom") {
      const at = keyAt(c.zoomKeys, s);
      change(update(e, c.id, () => ({ ...c, zoomKeys: at ? c.zoomKeys.filter((k) => k !== at) : [...c.zoomKeys, { s, v: keyed(c.zoomKeys, s, c.zoom) }], zoom: keyed(c.zoomKeys, s, c.zoom) })));
    } else {
      const ax = keyAt(c.xKeys, s), ay = keyAt(c.yKeys, s);
      const x = keyed(c.xKeys, s, c.x), y = keyed(c.yKeys, s, c.y);
      change(update(e, c.id, () => (ax || ay
        ? { ...c, xKeys: c.xKeys.filter((k) => k !== ax), yKeys: c.yKeys.filter((k) => k !== ay), x, y }
        : { ...c, xKeys: [...c.xKeys, { s, v: x }], yKeys: [...c.yKeys, { s, v: y }] })));
    }
  }

  // —— The tracks ——
  const lane = useRef<HTMLDivElement>(null);
  // The tracks scroll sideways inside this; its width is what "all of it" fits into.
  const scroller = useRef<HTMLDivElement>(null);
  const [laneW, setLaneW] = useState(900);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLaneW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // How far in the timeline is zoomed (1: all of it fits); pinch on the trackpad or the magnifiers.
  const [tlZoom, setTlZoom] = useState(1);
  // (Fitted to the recording's own length, or the edit's when it runs longer: trimming an end doesn't rescale it.)
  const fit = Math.max(4, (laneW - 24) / Math.max(5, Math.max(e.srcLen, length) * 1.08));
  const pps = fit * tlZoom;
  const zoomRef = useRef({ fit, tlZoom });
  zoomRef.current = { fit, tlZoom };
  /** Zoom the timeline, keeping the time under `clientX` (or the playhead) where it is. */
  const zoomTimeline = useCallback((k: number, clientX?: number) => {
    const sc = scroller.current;
    if (!sc) return;
    const { fit: f, tlZoom: z } = zoomRef.current, nz = clamp(z * k, 1, 60);
    if (nz === z) return;
    const r = sc.getBoundingClientRect(), x = clientX != null ? clientX - r.left : 12 + tRef.current * f * z - sc.scrollLeft;
    const time = (sc.scrollLeft + x - 12) / (f * z);
    setTlZoom(nz);
    requestAnimationFrame(() => { sc.scrollLeft = Math.max(0, 12 + time * f * nz - x); });
  }, []);
  // Pinching on a trackpad comes as a wheel with Ctrl held: it zooms the timeline (not the page).
  useEffect(() => {
    const sc = scroller.current;
    if (!sc) return;
    const wheel = (ev: WheelEvent) => { if (!ev.ctrlKey) return; ev.preventDefault(); zoomTimeline(Math.exp(-ev.deltaY * 0.012), ev.clientX); };
    sc.addEventListener("wheel", wheel, { passive: false });
    return () => sc.removeEventListener("wheel", wheel);
  }, [zoomTimeline]);
  // Playing past the edge of what's shown: the tracks follow the playhead.
  useEffect(() => {
    const sc = scroller.current;
    if (!sc || !playing) return;
    const x = 12 + t * pps;
    if (x > sc.scrollLeft + sc.clientWidth - 40 || x < sc.scrollLeft) sc.scrollLeft = Math.max(0, x - 60);
  }, [t, pps, playing]);
  const [thumbs, setThumbs] = useState<string[]>([]);
  useEffect(() => { let live = true; void framesOf(takes.screen, 40, 48).then((f) => { if (live) setThumbs(f); }).catch(() => {}); return () => { live = false; }; }, [takes.screen]);
  const srcLen = e.srcLen;

  // Rows, top to bottom: (a new track while dragging) the tracks above, then the recording.
  const rows = [...e.tracks.map((_, i) => e.tracks.length - 1 - i)];
  type Drag = { id: string; mode: "move" | "l" | "r"; x0: number; y0: number; grab: number; orig: Edit; moved: boolean; /** Where the playhead was when it began (trimming moves it). */ ph?: number; ghost?: { left: number; top: number; w: number }; to?: { row: number | "main" | "new" | "selfie"; start: number; at: number } };
  const [drag, setDrag] = useState<Drag | null>(null);
  // While a clip is dragged (and there's room): a row above the others, to start a new track.
  // (The row above the tracks is always there, empty: drawn as a drop target while a clip is dragged and there's room.
  // Always there, so nothing moves under the pointer when a drag begins.)
  const newRow = e.tracks.length + 1 < MAX_TRACKS;
  const showNew = newRow && !!drag?.moved && drag.mode === "move" && find(e, drag.id)?.kind !== "retake";
  // The Selfie track: there once a selfie has been recorded again (it isn't one of the four).
  const selfieRow = e.retakes.length > 0 || recState !== "off";
  const dragRef = useRef<Drag | null>(null);
  const tracksBox = useRef<HTMLDivElement>(null);
  const timeAt = (clientX: number) => { const r = lane.current!.getBoundingClientRect(); return Math.max(0, (clientX - r.left - 12) / pps); };
  /** Which row the pointer is over: a track above (its index), the recording, or a new track above the top one. */
  function rowAt(clientY: number): number | "main" | "new" | "selfie" {
    const box = tracksBox.current!.getBoundingClientRect(), y = clientY - box.top - (newRow ? TRACK_H : 0);
    if (y < 0) return "new";
    const top = e.tracks.length * TRACK_H;
    if (y < top) return e.tracks.length - 1 - Math.floor(y / TRACK_H);
    if (selfieRow && y < top + SELFIE_H) return "selfie";
    return "main";
  }
  /** An empty space: the Blade cuts it (two black fills), its ends trim it (as a black fill), a click picks it. */
  function onGapDown(ev: React.PointerEvent, g: { start: number; end: number }) {
    ev.stopPropagation();
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const edge = ev.clientX - rect.left < 9 ? "l" : rect.right - ev.clientX < 9 ? "r" : "move";
    if (tool === "blade" && edge === "move") { const at = timeAt(ev.clientX), f = fillGap(e, g.start); if (f) { change(split(f.e, f.id, at)); seek(at); } return; }
    if (edge === "move") { setSel(`gap:${g.start}`); seek(timeAt(ev.clientX)); return; }
    const f = fillGap(e, g.start);
    if (!f) return;
    change(f.e); setSel(f.id);
    const d: Drag = { id: f.id, mode: edge, x0: ev.clientX, y0: ev.clientY, grab: ev.clientX - rect.left, orig: f.e, moved: false, ph: tRef.current };
    dragRef.current = d; setDrag(d);
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
  }
  function onClipDown(ev: React.PointerEvent, c: Item) {
    ev.stopPropagation();
    const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const edge = ev.clientX - rect.left < 10 ? "l" : rect.right - ev.clientX < 10 ? "r" : "move";
    // (The Blade cuts; at a clip's very ends it trims, as with Select.)
    if (tool === "blade" && edge === "move") { const at = timeAt(ev.clientX); change(split(e, c.id, at)); seek(at); return; }
    setSel(c.id);
    const d: Drag = { id: c.id, mode: edge, x0: ev.clientX, y0: ev.clientY, grab: ev.clientX - rect.left, orig: e, moved: false, ph: tRef.current };
    dragRef.current = d; setDrag(d);
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
  }
  function onClipMove(ev: React.PointerEvent) {
    const d = dragRef.current;
    if (!d) return;
    const dxp = ev.clientX - d.x0, dyp = ev.clientY - d.y0;
    if (!d.moved && Math.abs(dxp) + Math.abs(dyp) < 4) return;
    d.moved = true;
    const c = find(d.orig, d.id)!;
    let dt = dxp / pps;
    if (d.mode !== "move") {
      // Trimming an end.
      const st = startOf(d.orig, c);
      if (snap) {
        // (The end being trimmed snaps to the edges of everything else, the playhead and the start.)
        const at = st + (d.mode === "l" ? 0 : lenOf(c)) + dt;
        const others = [...d.orig.main, ...d.orig.tracks.flat(), ...d.orig.retakes].filter((x) => x.id !== c.id).flatMap((x) => { const a = startOf(d.orig, x); return [a, a + lenOf(x)]; });
        const near = [0, d.ph ?? tRef.current, ...others].find((ed) => Math.abs(ed - at) * pps < 8);
        if (near != null) dt += near - at;
      }
      let next: Item;
      // On the bottom track a trimmed end leaves a gap; it can't run into the clip beside it.
      const onMain = d.orig.main.some((x) => x.id === c.id);
      const ms = mainStarts(d.orig), others = onMain ? d.orig.main.map((x, i) => ({ x, a: ms[i], b: ms[i] + lenOf(x) })).filter((o) => o.x.id !== c.id) : [];
      const prevEnd = Math.max(0, ...others.filter((o) => o.b <= st + 1e-3).map((o) => o.b));
      const nextStart = Math.min(Infinity, ...others.filter((o) => o.a >= st + lenOf(c) - 1e-3).map((o) => o.a));
      if (c.kind === "video" || c.kind === "retake") {
        if (d.mode === "l") {
          const nin = clamp(c.in + dt, Math.max(0, c.in - (st - prevEnd)), c.out - 0.2), shift = nin - c.in;
          next = { ...c, in: nin, start: Math.max(0, st + shift) };
        } else next = { ...c, out: clamp(c.out + dt, c.in + 0.2, Math.min(srcLen, c.in + (nextStart - st))) };
      } else if (d.mode === "l") { const ns = clamp(st + dt, prevEnd, st + c.dur - 0.2); next = { ...c, start: ns, dur: c.dur - (ns - st) }; }
      else next = { ...c, dur: clamp(c.dur + dt, 0.2, nextStart - st) };
      change(update(d.orig, c.id, () => next), true);
      // The picture shows the frame at the end being trimmed (once the trimmed edit is the one being drawn: jumping
      // first showed the old edit there for a moment, empty, so black).
      const ns = (next as { start?: number }).start ?? st;
      seekAfter.current = d.mode === "l" ? ns : ns + lenOf(next) - 1 / 30;
      return;
    }
    const lr = lane.current!.getBoundingClientRect();
    let left = ev.clientX - lr.left - d.grab, start = Math.max(0, (left - 12) / pps);
    // Snaps to the ends of the clips on the bottom track, the playhead and the start (within 8 px).
    const ms = mainStarts(d.orig), edges = [0, d.ph ?? tRef.current, ...d.orig.main.filter((x) => x.id !== c.id).flatMap((x) => { const a = ms[d.orig.main.indexOf(x)]; return [a, a + lenOf(x)]; })];
    if (snap) for (const ed of edges) { if (Math.abs(ed - start) * pps < 8) { start = ed; break; } if (Math.abs(ed - (start + lenOf(c))) * pps < 8) { start = ed - lenOf(c); break; } }
    start = Math.max(0, start); left = 12 + start * pps;
    const row = c.kind === "retake" ? "selfie" : rowAt(ev.clientY);
    const tb = tracksBox.current!.getBoundingClientRect();
    const top = row === "new" ? 0 : (newRow ? TRACK_H : 0) + (row === "main" ? e.tracks.length * TRACK_H + (selfieRow ? SELFIE_H : 0) : row === "selfie" ? e.tracks.length * TRACK_H : (e.tracks.length - 1 - row) * TRACK_H);
    const nd = { ...d, ghost: { left: Math.max(12, left), top: top + (tb.top - lr.top), w: lenOf(c) * pps }, to: { row, start, at: timeAt(ev.clientX) } };
    dragRef.current = nd; setDrag(nd);
  }
  function onClipUp() {
    const d = dragRef.current;
    dragRef.current = null; setDrag(null);
    if (!d || !d.moved) return;
    if (d.mode !== "move") { change(e); return; }
    const c = find(d.orig, d.id)!, to = d.to!;
    const onMain = d.orig.main.some((x) => x.id === c.id);
    let next: Edit | null = null;
    if (c.kind === "retake") { change(update(d.orig, c.id, (x) => ({ ...x, start: to.start }))); return; }
    if (c.kind === "fill") { if (to.row !== "main") return say("A colour stays on the recording’s track."); change(putOnMain(d.orig, c, to.start)); return; }
    if (to.row === "selfie") return say("The Selfie track holds selfies recorded again (Selfie → Record).");
    if (to.row === "main") {
      if (c.kind !== "video") return say("Text and pictures go on a track above the recording.");
      // Along the bottom track: into a gap (or making one); clips it lands on make room.
      next = putOnMain(d.orig, c, to.start);
    } else {
      if (onMain && d.orig.main.length < 2) return say("Cut the recording first (B), then drag a piece up.");
      const want = to.row === "new" ? d.orig.tracks.length : to.row;
      const from = onMain ? { ...d.orig, main: d.orig.main.filter((x) => x.id !== c.id) } : d.orig;
      next = place(from, c, to.start, want);
      if (!next) return say(`Up to ${MAX_TRACKS} tracks: there's no room for it there.`);
    }
    change(next);
  }
  function onLaneDown(ev: React.PointerEvent) {
    // The Blade on the time ruler cuts everything there.
    if (tool === "blade") { if ((ev.target as HTMLElement).closest("[data-ruler]")) { const at = timeAt(ev.clientX); change(splitAll(e, at)); seek(at); } return; }
    setSel(null);
    seek(timeAt(ev.clientX));
    const move = (m: PointerEvent) => seek(timeAt(m.clientX));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  }
  const [bladeX, setBladeX] = useState<number | null>(null);

  // —— Pictures dragged in: onto a track (where they're dropped) or the picture (at the playhead) ——
  const [dropping, setDropping] = useState(false);
  async function onDrop(ev: React.DragEvent) {
    ev.preventDefault(); setDropping(false);
    const files = [...ev.dataTransfer.files].filter((f) => f.type.startsWith("image/"));
    if (!files.length) return say("Drop a picture (PNG, JPG…).");
    const onLane = tracksBox.current && ev.clientY >= tracksBox.current.getBoundingClientRect().top - TRACK_H;
    let next = e, at = onLane ? timeAt(ev.clientX) : tRef.current;
    const row = onLane ? rowAt(ev.clientY) : 0;
    for (const f of files) {
      const bmp = await createImageBitmap(f).catch(() => null);
      if (!bmp) continue;
      const src = URL.createObjectURL(f);
      PICTURES.set(src, bmp);
      const p: Picture = { id: newId("p"), kind: "image", start: at, dur: 4, src, ar: bmp.width / bmp.height, w: 0.32, x: 0.5, y: 0.45 };
      const placed = place(next, p, at, typeof row === "number" ? row : row === "new" ? next.tracks.length : 0);
      if (!placed) { say(`Up to ${MAX_TRACKS} tracks: there's no room for it.`); break; }
      next = placed; at += 0;
      setSel(p.id);
    }
    if (next !== e) change(next);
  }

  // —— Recording the selfie again ——
  async function startRetake() {
    if (recording.current || recState !== "off") return;
    setRecState("starting");
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => null);
    if (!stream) { setRecState("off"); return say("Your camera or microphone isn’t on: allow them in the browser, then try again."); }
    await warmUp(stream);
    const x = els.current!;
    const live = document.createElement("video"); live.muted = true; live.playsInline = true; live.srcObject = stream; await live.play().catch(() => {});
    x.live = live;
    const type = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/mp4", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 800_000, audioBitsPerSecond: 96_000 });
    const parts: Blob[] = [];
    rec.ondataavailable = (ev) => { if (ev.data.size) parts.push(ev.data); };
    if (tRef.current >= length - 0.2) seek(0);
    recording.current = { rec, stream, t0: tRef.current, at: performance.now(), parts };
    rec.start(250);
    play.current = { from: tRef.current, at: performance.now() };
    setPlaying(true); setRecState("on"); setSel("selfie");
  }
  stopRef.current = () => {
    const r = recording.current;
    if (!r) return;
    recording.current = null;
    play.current = null; setPlaying(false);
    const took = (performance.now() - r.at) / 1000, t0 = r.t0;
    r.rec.onstop = async () => {
      r.stream.getTracks().forEach((k) => k.stop());
      if (els.current) els.current.live = null;
      const blob = new Blob(r.parts, { type: r.rec.mimeType || "video/webm" });
      const real = await takeLength(blob).catch(() => took);
      const d = Math.max(0.2, Math.min(took, Number.isFinite(real) && real > 0 ? real : took));
      const file = newId("f");
      RETAKES.set(file, blob);
      const c: Retake = { id: newId("r"), kind: "retake", start: t0, in: 0, out: d, file };
      setRecState("off");
      onEditRef.current((cur) => ({ ...cur, retakes: [...cur.retakes, c] }));
      setSel(c.id);
    };
    r.rec.stop();
  };
  const onEditRef = useRef<(f: (cur: Edit) => Edit) => void>(() => {});
  onEditRef.current = (f) => { past.current.push(e); future.current = []; onEdit(f(e)); };

  const [sizeDraft, setSizeDraft] = useState<string | null>(null);
  // —— Keep: the Export panel (quality, the debug log), then the video being made, then Saved ——
  const [exp, setExp] = useState<null | "form" | "run" | "done">(null);
  const [quality, setQuality] = useState<Quality>(() => { try { const q = localStorage.getItem("qh-export-quality"); return q === "lo" || q === "hi" ? q : "std"; } catch { return "std"; } });
  const [withLog, setWithLog] = useState(true);
  const [busy, setBusy] = useState<number | null>(null);
  const [saved, setSaved] = useState<{ mb: number; p: number; log: boolean } | null>(null);
  const exporting = useRef<{ abort: AbortController; t: number } | null>(null);
  const pickQuality = (q: Quality) => { setQuality(q); try { localStorage.setItem("qh-export-quality", q); } catch { /* private mode */ } };
  async function exportIt() {
    if (exporting.current) return;
    play.current = null; setPlaying(false); setSel(null);
    const abort = new AbortController();
    exporting.current = { abort, t: 0 };
    setExp("run"); setBusy(0);
    const c = canvas.current!, ctx = c.getContext("2d")!;
    await Promise.all(e.tracks.flat().map((x) => (x.kind === "text" ? loadFont(x.font) : null)));
    let last = 0;
    try {
      const video = await renderEdit(e, { ...takes, pictures: PICTURES, retakes: RETAKES }, setBusy, {
        quality, signal: abort.signal,
        // The picture shows each frame as it's made, and the playhead goes along the timeline with it.
        onFrame: (frame, at) => {
          const now = performance.now();
          if (now - last < 40) return;
          last = now;
          ctx.drawImage(frame, 0, 0, c.width, c.height);
          if (exporting.current) exporting.current.t = at;
          tRef.current = at; setT(at);
        },
      });
      onSave(video, withLog);
      setSaved({ mb: video.size / 1_000_000, p: Math.min(QUALITIES[quality].p, Math.round(H)), log: withLog });
      setExp("done");
    } catch (err) {
      if ((err as Error).name !== "AbortError") say(`Couldn’t make the video: ${(err as Error).message}`);
      setExp("form");
    } finally { exporting.current = null; setBusy(null); }
  }
  const cancelExport = () => exporting.current?.abort.abort();

  // For driving it from a script while it's built (local servers only): read and change the edit, move the playhead,
  // pick a tool, read the picture, and make the video without closing.
  const handle = useRef<Record<string, unknown>>({});
  handle.current = {
    edit: () => e, t: () => tRef.current, playing: () => !!play.current, sel: () => sel, tool: () => tool, rec: () => recState, note: () => note,
    apply: (f: Edit | ((cur: Edit) => Edit)) => change(typeof f === "function" ? f(e) : f),
    seek, play: () => { if (!play.current) toggle(); }, pause: () => { if (play.current) toggle(); },
    select: (id: string | null) => setSel(id), setTool: (x: Tool) => setTool(x), addText,
    frame: () => canvas.current!.toDataURL("image/jpeg", 0.8),
    media: () => { const x = els.current!; return { main: { t: x.main.currentTime, paused: x.main.paused, muted: x.main.muted, ready: x.main.readyState }, cam: x.cam && { t: x.cam.currentTime, paused: x.cam.paused }, tab: x.tab && { t: x.tab.currentTime, paused: x.tab.paused }, retakes: [...x.retakes].map(([id, v]) => ({ id, t: v.currentTime, paused: v.paused, muted: v.muted })), over: [...x.over].map(([id, v]) => ({ id, t: v.currentTime, paused: v.paused })) }; },
    startRetake, stopRetake: () => stopRef.current(),
    render: () => renderEdit(e, { ...takes, pictures: PICTURES, retakes: RETAKES }),
  };
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    Reflect.set(window, "__qhEditor", new Proxy({}, { get: (_t, k: string) => handle.current[k] }));
    return () => { Reflect.deleteProperty(window, "__qhEditor"); };
  }, []);

  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const toolBtn = ({ on, onClick, label, k, children }: { on?: boolean; onClick: () => void; label: string; k: string; children: React.ReactNode }) => (
    <button onClick={onClick} title={`${label} (${k.toUpperCase()})`} aria-pressed={on}
      className={`flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[12.5px] ${on ? "bg-[#f2f2ee] text-[#1b1b1a]" : "text-[#c9c9c5] hover:bg-[#2c2c2e]"}`}>
      {children}<span>{label}</span><kbd className={`ml-0.5 rounded border px-1 font-mono text-[10px] ${on ? "border-[#1b1b1a]/25 text-[#1b1b1a]/70" : "border-[#3a3a3c] text-[#8a8a84]"}`}>{k.toUpperCase()}</kbd>
    </button>
  );
  const kfBtn = (on: boolean, onClick: () => void, can: boolean) => (
    <button onClick={onClick} disabled={!can} title={can ? (on ? "Remove the keyframe here" : "Add a keyframe here") : "Move the playhead onto this clip to key it"} aria-label="Keyframe"
      className={`grid h-6 w-6 flex-none place-items-center rounded ${can ? "hover:bg-[#3a3a3c]" : "opacity-30"}`}>
      <span className={`block h-2.5 w-2.5 rotate-45 border-[1.5px] ${on ? "border-[#ffb547] bg-[#ffb547]" : "border-[#c9c9c5]"}`} />
    </button>
  );

  // —— Inspector ——
  const inspector = () => {
    if (sel === "selfie" || item?.kind === "retake") return selfiePanel;
    const gapAt = typeof sel === "string" && sel.startsWith("gap:") ? Number(sel.slice(4)) : null;
    if (item?.kind === "fill" || gapAt != null) {
      const color = item?.kind === "fill" ? item.color : "#000000";
      const pick = (c: string) => {
        if (item?.kind === "fill") return change(update(e, item.id, (x) => ({ ...x, color: c })));
        const f = fillGap(e, gapAt!, c);
        if (f) { change(f.e); setSel(f.id); }
      };
      return (
        <>
          <h5 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#8a8a84]">{item?.kind === "fill" ? "Colour" : "Empty"}</h5>
          <div className="mb-3 grid grid-cols-8 gap-1.5">
            {SWATCHES.map((c) => <button key={c} onClick={() => pick(c)} aria-label={c} title={c} className={`aspect-square rounded-md ring-1 ring-inset ring-white/20 ${color.toLowerCase() === c ? "outline outline-2 outline-offset-2 outline-white" : ""}`} style={{ background: c }} />)}
          </div>
          <div className="flex items-center gap-2.5"><input type="color" value={color} onChange={(ev) => pick(ev.target.value)} aria-label="Any colour" className="h-8 w-14 cursor-pointer rounded border border-[#3a3a3c] bg-transparent" /><span className="font-mono text-[11.5px] text-[#d1d1d6]">{color}</span></div>
        </>
      );
    }
    if (item?.kind === "video") {
      const s = sourceTime(item), can = inClip(item);
      const z = keyed(item.zoomKeys, s, item.zoom), x = keyed(item.xKeys, s, item.x), y = keyed(item.yKeys, s, item.y);
      return (
        <>
          <h5 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#8a8a84]">Video · {mmss(item.in, true)}–{mmss(item.out, true)}</h5>
          <Row label="Zoom"><Slider label="Zoom" value={z} min={0.25} max={3} onChange={(v) => change(update(e, item.id, (c) => withZoom(c as Video, s, v)), true)} onDone={() => change(e)} show={`${z.toFixed(2)}×`} />{kfBtn(!!keyAt(item.zoomKeys, s), () => toggleKey(item, "zoom"), can)}</Row>
          <Row label="Position X"><Slider label="Position X" value={x} min={-1.5} max={1.5} onChange={(v) => change(update(e, item.id, (c) => withXY(c as Video, s, v, y)), true)} onDone={() => change(e)} show={pct(x / 2)} />{kfBtn(!!keyAt(item.xKeys, s), () => toggleKey(item, "pos"), can)}</Row>
          <Row label="Position Y"><Slider label="Position Y" value={y} min={-1.5} max={1.5} onChange={(v) => change(update(e, item.id, (c) => withXY(c as Video, s, x, v)), true)} onDone={() => change(e)} show={pct(y / 2)} /><span className="w-6" /></Row>
          <p className="-mt-1 mb-3 text-[11px] leading-snug text-[#8a8a84]">Drag the picture to move it. ◆ keys Zoom or Position at the playhead; with keys, every change makes or moves one.</p>
          {(item.zoomKeys.length > 0 || item.xKeys.length > 0) && (
            <div className="mb-3 flex flex-wrap gap-1">
              {[...new Set([...item.zoomKeys, ...item.xKeys].map((k) => k.s))].sort((a, b) => a - b).map((ks) => (
                <button key={ks} onClick={() => { const st = startOf(e, item); if (ks >= item.in && ks <= item.out) seek(st + ks - item.in); }} className="rounded bg-[#2c2c2e] px-1.5 font-mono text-[10.5px] text-[#ffb547] hover:bg-[#3a3a3c]">◆ {mmss(startOf(e, item) + ks - item.in, true)}</button>
              ))}
            </div>
          )}
          <Row label="Volume"><Slider label="Volume" value={item.muted ? 0 : item.volume ?? 1} min={0} max={2} onChange={(v) => change(update(e, item.id, (c) => ({ ...c, volume: v, muted: v === 0 })), true)} onDone={() => change(e)} show={pct(item.muted ? 0 : item.volume ?? 1)} />
            <button onClick={() => change(update(e, item.id, (c) => ({ ...c, muted: !(c as Video).muted, volume: (c as Video).muted && !(c as Video).volume ? 1 : (c as Video).volume })))} title={item.muted ? "Sound on" : "Mute"} aria-label={item.muted ? "Sound on" : "Mute"}
              className={`grid h-6 w-6 flex-none place-items-center rounded text-[11px] ${item.muted ? "bg-[#ff453a]/20 text-[#ff8a80]" : "text-[#c9c9c5] hover:bg-[#3a3a3c]"}`}>{item.muted ? "✕" : "♪"}</button></Row>
        </>
      );
    }
    if (item?.kind === "text") {
      const px = pxOf(item), color = item.color ?? (item.style === "light" ? "#1b1b1a" : "#ffffff");
      const setPx = (v: number) => change(update(e, item.id, (c) => ({ ...c, px: Math.round(clamp(v, 8, 300)) })));
      return (
        <>
          <h5 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#8a8a84]">Text</h5>
          <textarea data-ve-text value={item.text} rows={2} onChange={(ev) => change(update(e, item.id, (c) => ({ ...c, text: ev.target.value })), true)} onBlur={() => before.current && change(e)}
            className="mb-3 w-full resize-none rounded-lg border border-[#3a3a3c] bg-[#2c2c2e] px-2.5 py-2 text-[13px] text-white outline-none focus:border-[#7fa0ff]"
            style={{ fontFamily: item.font ? FAMILY[item.font] : undefined }} />
          <Row label="Font">
            <select value={item.font ?? ""} aria-label="Font" onChange={(ev) => { const id = ev.target.value || undefined; void loadFont(id); change(update(e, item.id, (c) => ({ ...c, font: id }))); }}
              className="h-8 min-w-0 flex-1 rounded-lg border border-[#3a3a3c] bg-[#2c2c2e] px-2 text-[12.5px] text-white outline-none focus:border-[#7fa0ff]" style={{ fontFamily: item.font ? FAMILY[item.font] : undefined }}>
              <option value="">System</option>
              {FONTS.map((f) => <option key={f.id} value={f.id} style={{ fontFamily: FAMILY[f.id] }}>{f.name}</option>)}
            </select>
          </Row>
          <Row label="Size">
            <span className="flex items-center overflow-hidden rounded-lg border border-[#3a3a3c] bg-[#2c2c2e]">
              <button onClick={() => setPx(px - (px > 60 ? 4 : 2))} aria-label="Smaller" className="h-8 w-8 text-[15px] text-[#c9c9c5] hover:bg-[#3a3a3c]">−</button>
              <input type="number" min={8} max={300} value={sizeDraft ?? px} aria-label="Text size" title="Drag left or right, or type"
                // (Typed: it takes effect once the number is finished, Enter or leaving the box.)
                onChange={(ev) => setSizeDraft(ev.target.value)} onBlur={() => { if (sizeDraft != null) { const v = Number(sizeDraft); if (v) setPx(v); setSizeDraft(null); } }}
                onKeyDown={(ev) => { if (ev.key === "Enter") ev.currentTarget.blur(); }}
                onPointerDown={(ev) => {
                  // Dragging the number sideways changes it (1 a few pixels); a click without moving types into it.
                  const el = ev.currentTarget, x0 = ev.clientX, from = px;
                  let moved = false;
                  const move = (m: PointerEvent) => {
                    const d = Math.round((m.clientX - x0) / 3);
                    if (!moved && Math.abs(m.clientX - x0) < 3) return;
                    if (!moved) { moved = true; el.blur(); document.body.style.cursor = "ew-resize"; }
                    change(update(e, item.id, (c) => ({ ...c, px: Math.round(clamp(from + d, 8, 300)) })), true);
                  };
                  const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); document.body.style.cursor = ""; if (moved) change(eRef.current); };
                  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
                }}
                className="h-8 w-14 cursor-ew-resize bg-transparent text-center font-mono text-[12.5px] text-white outline-none [appearance:textfield] focus:cursor-text [&::-webkit-inner-spin-button]:appearance-none" />
              <button onClick={() => setPx(px + (px >= 60 ? 4 : 2))} aria-label="Bigger" className="h-8 w-8 text-[15px] text-[#c9c9c5] hover:bg-[#3a3a3c]">+</button>
            </span>
          </Row>
          <Row label="Colour">
            <span className="flex flex-wrap items-center gap-1.5">
              {TEXT_COLORS.map((c) => <button key={c} onClick={() => change(update(e, item.id, (x) => ({ ...x, color: c })))} aria-label={c} title={c} className={`h-5 w-5 rounded-full ring-1 ring-inset ring-white/25 ${color.toLowerCase() === c ? "outline outline-2 outline-offset-2 outline-white" : ""}`} style={{ background: c }} />)}
              <input type="color" value={color} onChange={(ev) => change(update(e, item.id, (x) => ({ ...x, color: ev.target.value })), true)} onBlur={() => before.current && change(e)} aria-label="Any colour" className="h-6 w-7 cursor-pointer rounded border border-[#3a3a3c] bg-transparent" />
            </span>
          </Row>
          <Row label="Background"><Seg label="Background" value={item.style} onPick={(v) => change(update(e, item.id, (c) => ({ ...c, style: v })))} options={[["dark", "Dark"], ["light", "Light"], ["plain", "None"]]} /></Row>
        </>
      );
    }
    if (item?.kind === "image") return (
      <>
        <h5 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#8a8a84]">Picture</h5>
        <Row label="Size"><Slider label="Size" value={item.w} min={0.05} max={1} onChange={(v) => change(update(e, item.id, (c) => ({ ...c, w: v })), true)} onDone={() => change(e)} show={pct(item.w)} /></Row>
        <p className="text-[11px] text-[#8a8a84]">Drag it on the picture to place it.</p>
      </>
    );
    // Nothing picked: how to get going, in three steps (each with the key or button it takes, as it looks).
    // (The tool buttons as they look in the toolbar, small.)
    const chip = (icon: React.ReactNode, label: string) => <span className="mx-0.5 inline-flex h-[24px] items-center gap-1.5 rounded-[7px] bg-[#2c2c2e] px-2 align-middle text-[11.5px] font-medium text-[#e8e8e6] ring-1 ring-inset ring-white/10 [&_svg]:max-h-3.5">{icon}{label}</span>;
    // (The steps on a line, joined, as a route: design 3's; laid out as design 6, the title alone up top in its own space.)
    const step = (n: number, title: string, body: React.ReactNode, last = false) => (
      <div className={`relative pl-10 ${last ? "" : "pb-6"}`}>
        {!last && <span className="absolute bottom-0 left-[12px] top-7 w-0.5 bg-[#3a3a3c]" />}
        <span className="absolute left-0 top-0 grid h-[26px] w-[26px] place-items-center rounded-full bg-[#f2f2ee] font-mono text-[12px] font-extrabold text-[#1b1b1a]">{n}</span>
        <div className="text-[14px] font-semibold leading-[26px] text-white">{title}</div>
        <div className="mt-0.5 text-[12.5px] leading-[1.8] text-[#a1a1a6]">{body}</div>
      </div>
    );
    return (
      <div className="flex min-h-full flex-col">
        <div className="flex flex-1 flex-col items-center justify-center py-8 text-center">
          <h4 className="text-[23px] font-extrabold leading-[1.2] tracking-[-0.01em] text-white">Welcome to Questhand<br />video editor!</h4>
        </div>
        <div className="px-1 pb-2">
          {step(1, "Cut what you don’t need", <>Trim it or slice it using {chip(I.blade, "Blade")}.</>)}
          {step(2, "Point things out", <>Add {chip(I.text, "Text")}, or drag a picture in.</>)}
          {step(3, "Keep it", <>Click <span className="mx-0.5 inline-flex h-[24px] items-center gap-1.5 rounded-full bg-[#f2f2ee] px-3 align-middle text-[11.5px] font-semibold text-[#1b1b1a] [&_svg]:h-3 [&_svg]:w-3">{I.rocket}Keep</span> to export your video.</>, true)}
        </div>
      </div>
    );
  };
  const selfiePanel = (
    <div>
      <h5 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.07em] text-[#8a8a84]">Selfie</h5>
      {/* Record it again from the playhead: a new piece on the Selfie track, in place of the first one there. */}
      <button onClick={() => (recState === "on" ? stopRef.current() : void startRetake())} disabled={recState === "starting" || exp === "run"}
        className={`mb-1.5 flex h-9 w-full items-center justify-center gap-2 rounded-full text-[12.5px] font-medium ${recState === "on" ? "bg-[#f2f2ee] text-[#1b1b1a]" : "bg-[#d0453b] text-white hover:bg-[#e0544a]"}`}>
        {recState === "on" ? <><span className="h-2.5 w-2.5 rounded-[2px] bg-[#d0453b]" />Stop · {mmss(Math.max(0, t - (recording.current?.t0 ?? 0)), true)}</> : recState === "starting" ? "Getting your camera ready…" : <><span className="h-2.5 w-2.5 rounded-full bg-white" />Record from the playhead</>}
      </button>
      <p className="mb-4 text-[11px] leading-snug text-[#8a8a84]">{recState === "on" ? "The video plays while you record. Space or Stop ends it." : "Your camera and voice, on the Selfie track, in place of the first ones there."}</p>
      <Row label="Shape"><Seg<Shape> label="Selfie shape" value={e.selfie.shape} onPick={(v) => change({ ...e, selfie: { ...e.selfie, shape: v } })}
        options={[["circle", <span key="c" className="inline-block h-3 w-3 rounded-full border-[1.6px] border-current" />, "Circle"], ["square", <span key="q" className="inline-block h-3 w-3 rounded-[3px] border-[1.6px] border-current" />, "Square"], ["rect", <span key="r" className="inline-block h-2.5 w-[15px] rounded-[2px] border-[1.6px] border-current" />, "As recorded"]]} /></Row>
      <Row label="Size"><Slider label="Selfie size" value={e.selfie.r} min={0.06} max={0.4} onChange={(v) => change({ ...e, selfie: { ...e.selfie, r: v } }, true)} onDone={() => change(e)} show={pct(e.selfie.r * 2)} /></Row>
      <Row label="Video"><Slider label="Selfie video opacity" value={e.selfie.opacity ?? 1} min={0} max={1} onChange={(v) => change({ ...e, selfie: { ...e.selfie, opacity: v } }, true)} onDone={() => change(e)} show={pct(e.selfie.opacity ?? 1)} /></Row>
      {takes.tab
        ? <Row label="Voice"><Slider label="Your voice" value={e.selfie.voice ?? 1} min={0} max={1} onChange={(v) => change({ ...e, selfie: { ...e.selfie, voice: v } }, true)} onDone={() => change(e)} show={pct(e.selfie.voice ?? 1)} /></Row>
        : <Row label="Voice"><span className="text-[11.5px] text-[#6e6e73]">Can’t be changed in this recording</span></Row>}
      {item?.kind === "retake" && <p className="mt-3 text-[11px] text-[#8a8a84]">This piece was recorded again. Drag it along the Selfie track; V turns it off, ⌫ deletes it.</p>}
    </div>
  );

  // —— Clips on the tracks ——
  const clipEl = (c: Item, left: number, h: number) => {
    const w = Math.max(6, lenOf(c) * pps - 2), on = sel === c.id;
    const ghosted = drag?.moved && drag.mode === "move" && drag.id === c.id;
    const bg = c.kind === "video" ? "bg-[#3c5a9a]" : c.kind === "text" ? "bg-[#7d52c1]" : c.kind === "retake" ? "bg-[#2f7a4b]" : c.kind === "fill" ? "" : "bg-[#c9772a]";
    const trimming = drag?.id === c.id && (drag.mode === "l" || drag.mode === "r");
    return (
      <div key={c.id} data-clip={c.id} onPointerDown={(ev) => onClipDown(ev, c)} onPointerMove={onClipMove} onPointerUp={onClipUp}
        onPointerEnter={() => tool === "blade" && setBladeX(null)}
        className={`absolute top-0 overflow-hidden rounded-[6px] ${bg} ${c.off ? "opacity-35" : ""} ${ghosted ? "opacity-30" : ""} ${on ? "z-[2] ring-[3px] ring-white shadow-[0_0_0_5px_rgba(255,255,255,0.18)]" : "ring-[1.5px] ring-inset ring-white/45 hover:ring-2 hover:ring-white/85"} group/clip ${tool === "blade" ? "" : "cursor-grab"}`}
        style={{ left, width: w, height: h, ...(c.kind === "fill" ? { background: c.color } : {}), ...(trimming ? { cursor: "ew-resize" } : tool === "blade" ? { cursor: BLADE_CURSOR } : {}) }}>
        {c.kind === "video" && thumbs.length > 0 && (
          <div className="pointer-events-none absolute inset-0 flex opacity-80">
            {Array.from({ length: Math.max(1, Math.ceil(w / 64)) }, (_, i) => {
              const s = c.in + ((i + 0.5) * 64) / pps, k = Math.min(thumbs.length - 1, Math.max(0, Math.floor((s / Math.max(0.1, srcLen)) * thumbs.length)));
              // eslint-disable-next-line @next/next/no-img-element
              return <img key={i} src={thumbs[k]} alt="" className="h-full w-16 flex-none object-cover" draggable={false} />;
            })}
          </div>
        )}
        {c.kind !== "video" && c.kind !== "fill" && <span className="pointer-events-none absolute inset-0 flex items-center gap-1 truncate px-2 text-[11px] font-semibold text-white">{c.kind === "text" ? `T  ${c.text.split("\n")[0]}` : c.kind === "retake" ? "Selfie · again" : "Picture"}</span>}
        {c.kind === "image" && <span className="pointer-events-none absolute right-1 top-1 h-[calc(100%-8px)] w-8 rounded bg-cover bg-center" style={{ backgroundImage: `url(${c.src})` }} />}
        {c.off && <span className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(135deg,rgba(0,0,0,.35)_0_6px,transparent_6px_12px)]" />}
        {on && c.kind === "video" && [...new Set([...c.zoomKeys, ...c.xKeys].map((k) => k.s))].filter((s) => s >= c.in && s <= c.out).map((s) => (
          <span key={s} className="pointer-events-none absolute bottom-1 h-2 w-2 -translate-x-1/2 rotate-45 bg-[#ffb547] ring-1 ring-black/40" style={{ left: (s - c.in) * pps }} />
        ))}
        {/* Ends to trim. */}
        {/* Ends to trim: the whole end lights up under the pointer, and while it's being dragged. */}
        {(["l", "r"] as const).map((side) => {
          const lit = drag?.id === c.id && drag.mode === side;
          return <span key={side} className={`absolute inset-y-0 z-[1] w-2.5 cursor-ew-resize ${side === "l" ? "left-0 rounded-l-[6px]" : "right-0 rounded-r-[6px]"} ${lit ? "bg-[#ffcc33] shadow-[0_0_10px_2px_rgba(255,204,51,0.55)]" : "hover:bg-[#ffcc33] hover:shadow-[0_0_10px_2px_rgba(255,204,51,0.55)]"}`} />;
        })}
      </div>
    );
  };
  const starts = mainStarts(e);
  const tick = [0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((x) => x * pps >= 64) ?? 300;
  const ticks = Array.from({ length: Math.floor((length * 1.08) / tick) + 1 }, (_, i) => i * tick);

  return createPortal(
    <div data-video-editor role="dialog" aria-label="Video editor" className="fixed inset-0 z-[210] flex flex-col overflow-hidden overscroll-none bg-[#1c1c1e] text-[#e8e8e6]"
      onDragOver={(ev) => { if ([...ev.dataTransfer.types].includes("Files")) { ev.preventDefault(); setDropping(true); } }} onDragLeave={(ev) => { if (ev.currentTarget === ev.target) setDropping(false); }} onDrop={(ev) => void onDrop(ev)}>
      {/* Top */}
      <div className="flex h-12 flex-none items-center gap-3 border-b border-[#2c2c2e] px-3">
        <button onClick={onClose} title="Back to the small window" aria-label="Back to the small window" className="grid h-8 w-8 place-items-center rounded-lg text-[#c9c9c5] hover:bg-[#2c2c2e]">{I.shrink}</button>
        <span className="text-[13.5px] font-semibold">Debug recording</span>
        <span className="font-mono text-[12px] tabular-nums text-[#8a8a84]">{mmss(t, true)} / {mmss(length, true)}</span>
        <span className="flex-1" />
        {note && <span className="text-[12px] text-[#ffb547]">{note}</span>}
        <button onClick={async () => { if (await ask({ title: "Discard this recording?", body: "The recording and your edits go. Nothing was saved.", confirm: "Discard", danger: true })) onDiscard(); }} disabled={exp === "run"}
          className="flex h-8 items-center gap-1.5 rounded-full bg-[#2c2c2e] px-4 text-[12.5px] hover:bg-[#3a3a3c]">{I.trash}Discard</button>
        <button onClick={() => setExp((x) => (x ? (x === "run" ? x : null) : "form"))} aria-expanded={!!exp} className="flex h-8 items-center gap-1.5 rounded-full bg-[#f2f2ee] px-4 text-[12.5px] font-medium text-[#1b1b1a] hover:bg-white">{I.rocket}Keep</button>
      </div>
      {/* Viewer and inspector */}
      {/* The picture as big as the video's own shape allows (at most 60% of the window); the tracks get the rest. */}
      <div className="flex flex-none" style={{ height: `calc(min(calc(60vh - 24px), calc((100vw - 314px) / ${aspect.toFixed(4)})) + 24px)` }}>
        <div className="relative min-h-0 flex-none overflow-hidden bg-black" style={{ width: `calc(min(calc(60vh - 24px), calc((100vw - 314px) / ${aspect.toFixed(4)})) * ${aspect.toFixed(4)} + 24px)` }}>
          <div className="absolute inset-3 flex items-center justify-center">
            <canvas ref={canvas} width={W} height={H} onPointerDown={onViewDown} onPointerMove={onViewMove} onPointerUp={onViewUp}
              className="max-h-full max-w-full cursor-move shadow-[0_10px_40px_rgba(0,0,0,0.6)]" style={{ aspectRatio: `${W} / ${H}` }} />
          </div>
          {dropping && <div className="pointer-events-none absolute inset-3 rounded-xl border-2 border-dashed border-[#7fa0ff] bg-[#7fa0ff]/10" />}
          {exp === "run" && <span className="pointer-events-none absolute left-4 top-4 rounded-md bg-black/60 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#ffcc33]">Export · {mmss(t)}</span>}
        </div>
        <aside className="min-w-[290px] flex-1 overflow-y-auto border-l border-[#2c2c2e] bg-[#1c1c1e] p-4" aria-label="Inspector">
          {inspector()}
        </aside>
      </div>
      {/* Tools: the tools on the left, Play in the middle, the timeline's controls on the right. */}
      <div className="grid h-11 flex-none grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-[#2c2c2e] px-3">
        <div className="flex items-center gap-1">
        {toolBtn({ on: tool === "select", onClick: () => setTool("select"), label: "Select", k: "a", children: I.select })}
        {toolBtn({ on: tool === "blade", onClick: () => setTool("blade"), label: "Blade", k: "b", children: I.blade })}
        {toolBtn({ onClick: addText, label: "Text", k: "t", children: I.text })}
        <button onClick={() => setSel(sel === "selfie" ? null : "selfie")} aria-pressed={sel === "selfie"} title="The selfie: its shape, hiding it, recording it again"
          className={`flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[12.5px] ${sel === "selfie" || item?.kind === "retake" ? "bg-[#f2f2ee] text-[#1b1b1a]" : "text-[#c9c9c5] hover:bg-[#2c2c2e]"}`}>
          {I.person}<span>Selfie</span>{recState === "on" && <span className="h-2 w-2 animate-pulse rounded-full bg-[#ff453a]" />}
        </button>
        </div>
        <button onClick={toggle} aria-label={playing ? "Pause" : "Play"} title="Play / pause (Space)" className="grid h-8 w-8 place-items-center rounded-full bg-[#f2f2ee] text-[#1b1b1a] hover:bg-white">{playing ? I.pause : I.play}</button>
        <div className="flex items-center justify-end gap-1">
        {/* Zoom the timeline (or pinch on the trackpad over the tracks). */}
        <span className="mr-2 flex items-center gap-0.5 rounded-lg bg-[#2c2c2e] p-0.5">
          <button onClick={() => zoomTimeline(1 / 1.5)} disabled={tlZoom <= 1} title="Zoom the timeline out" aria-label="Zoom the timeline out" className="grid h-7 w-8 place-items-center rounded-md text-[#c9c9c5] hover:bg-[#3a3a3c] disabled:opacity-30">{I.zoomOut}</button>
          <button onClick={() => { setTlZoom(1); if (scroller.current) scroller.current.scrollLeft = 0; }} disabled={tlZoom === 1} title="Show all of it" className="h-7 min-w-10 rounded-md px-1 font-mono text-[10.5px] text-[#a1a1a6] hover:bg-[#3a3a3c] disabled:opacity-60">{tlZoom === 1 ? "All" : `${tlZoom < 10 ? tlZoom.toFixed(1) : Math.round(tlZoom)}×`}</button>
          <button onClick={() => zoomTimeline(1.5)} disabled={tlZoom >= 60} title="Zoom the timeline in" aria-label="Zoom the timeline in" className="grid h-7 w-8 place-items-center rounded-md text-[#c9c9c5] hover:bg-[#3a3a3c] disabled:opacity-30">{I.zoomIn}</button>
        </span>
        <button onClick={toggleOff} disabled={!item} title="Turn the clip off or on (V)" className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] text-[#c9c9c5] hover:bg-[#2c2c2e] disabled:opacity-30">{I.eyeOff}{item?.off ? "Turn on" : "Turn off"}<kbd className="rounded border border-[#3a3a3c] px-1 font-mono text-[10px] text-[#8a8a84]">V</kbd></button>
        {/* Snapping on or off (N). */}
        <button onClick={() => setSnap((x) => !x)} aria-pressed={snap} title={`Snapping ${snap ? "on" : "off"} (N)`} aria-label="Snapping"
          className={`grid h-8 w-8 place-items-center rounded-lg ${snap ? "bg-[#f2f2ee] text-[#1b1b1a]" : "text-[#8a8a84] hover:bg-[#2c2c2e]"}`}>{I.magnet}</button>
        <button onClick={del} disabled={!item} title="Delete (⌫)" aria-label="Delete" className="grid h-8 w-8 place-items-center rounded-lg text-[#c9c9c5] hover:bg-[#2c2c2e] disabled:opacity-30">{I.trash}</button>
        <button onClick={undo} title="Undo (⌘Z)" aria-label="Undo" className="grid h-8 w-8 place-items-center rounded-lg text-[#c9c9c5] hover:bg-[#2c2c2e]">{I.undo}</button>
        <button onClick={redo} title="Redo (⇧⌘Z)" aria-label="Redo" className="grid h-8 w-8 place-items-center rounded-lg text-[#c9c9c5] hover:bg-[#2c2c2e]">{I.redo}</button>
        </div>
      </div>
      {/* Tracks */}
      <div className="flex min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-[#2c2c2e] bg-[#161618] pb-3">
        <div className="flex-none pt-[26px]" style={{ width: LABEL_W }}>
          {newRow && <div style={{ height: TRACK_H }} />}
          {rows.map((k) => <div key={k} className="flex items-center justify-end pr-2.5 text-[10.5px] text-[#8a8a84]" style={{ height: TRACK_H }}>Track {k + 2}</div>)}
          {selfieRow && <div className="flex items-center justify-end pr-2.5 text-[10.5px] text-[#8a8a84]" style={{ height: SELFIE_H }}>Selfie</div>}
          <div className="flex items-center justify-end pr-2.5 text-[10.5px] text-[#8a8a84]" style={{ height: MAIN_H }}>Recording</div>
        </div>
        <div ref={scroller} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
        <div ref={lane} className="relative select-none" style={{ width: Math.max(laneW, 24 + length * 1.08 * pps), ...(drag && drag.mode !== "move" ? { cursor: "ew-resize" } : tool === "blade" ? { cursor: BLADE_CURSOR } : {}) }} onPointerDown={onLaneDown}
          onPointerMove={(ev) => { if (tool === "blade") { const r = lane.current!.getBoundingClientRect(); setBladeX(ev.clientX - r.left); } }} onPointerLeave={() => setBladeX(null)}>
          {/* Ruler */}
          <div data-ruler className="relative h-[22px] border-b border-[#2c2c2e]">
            {ticks.map((s) => <span key={s} className="absolute top-1 -translate-x-1/2 font-mono text-[10px] text-[#8a8a84]" style={{ left: 12 + s * pps }}>{mmss(s, tick < 1)}</span>)}
          </div>
          <div className="h-1" />
          <div ref={tracksBox} className="relative">
            {newRow && !showNew && <div style={{ height: TRACK_H }} />}
            {newRow && showNew && (
              <div className="relative" style={{ height: TRACK_H }}>
                <div className={`absolute inset-x-3 top-[3px] flex h-[30px] items-center rounded-md border border-dashed pl-3 text-[10.5px] ${drag?.to?.row === "new" ? "border-[#7fa0ff] bg-[#7fa0ff]/10 text-[#c9d6ff]" : "border-[#3a3a3c] text-[#6e6e73]"}`}>New track</div>
              </div>
            )}
            {rows.map((k) => (
              <div key={k} className="relative" style={{ height: TRACK_H }}>
                <div className={`absolute inset-x-0 top-[3px] h-[30px] rounded ${drag?.to?.row === k ? "bg-[#7fa0ff]/10" : ""}`} />
                {e.tracks[k].map((c) => <div key={c.id} className="absolute top-[3px]" style={{ left: 0 }}>{clipEl(c, 12 + (c as { start: number }).start * pps, 30)}</div>)}
              </div>
            ))}
            {selfieRow && (
              <div className="relative" style={{ height: SELFIE_H }}>
                {e.retakes.map((c) => <div key={c.id} className="absolute top-[3px]" style={{ left: 0 }}>{clipEl(c, 12 + c.start * pps, SELFIE_H - 6)}</div>)}
                {recState === "on" && recording.current && <div className="absolute top-[3px] rounded-[6px] bg-[#d0453b]/80 ring-1 ring-white/30" style={{ left: 12 + recording.current.t0 * pps, width: Math.max(4, (t - recording.current.t0) * pps), height: SELFIE_H - 6 }} />}
              </div>
            )}
            <div className={`relative ${drag?.to?.row === "main" ? "bg-[#7fa0ff]/10" : ""}`} style={{ height: MAIN_H }}>
              {/* Gaps: grey here, black in the video. Click one and ⌫ to close it. */}
              {gapsOf(e).map((g) => {
                const w = Math.max(2, (g.end - g.start) * pps - 2);
                return (
                  <div key={`gap${g.start}`} title="Empty: black in the video. Click it to give it a colour; ⌫ closes it."
                    onPointerDown={(ev) => onGapDown(ev, g)} onPointerMove={onClipMove} onPointerUp={onClipUp}
                    className={`group/gap absolute top-[3px] rounded-[6px] bg-[repeating-linear-gradient(135deg,#3a3a3c_0_6px,#323234_6px_12px)] ${sel === `gap:${g.start}` ? "z-[2] ring-[3px] ring-white shadow-[0_0_0_5px_rgba(255,255,255,0.18)]" : "ring-[1.5px] ring-inset ring-white/15 hover:ring-white/40"}`}
                    style={{ left: 12 + g.start * pps + 1, width: w, height: MAIN_H - 6, ...(tool === "blade" ? { cursor: BLADE_CURSOR } : {}) }}>
                    {(["l", "r"] as const).map((side) => <span key={side} className={`absolute inset-y-0 w-2.5 cursor-ew-resize ${side === "l" ? "left-0 rounded-l-[6px]" : "right-0 rounded-r-[6px]"} hover:bg-[#ffcc33] hover:shadow-[0_0_10px_2px_rgba(255,204,51,0.55)]`} />)}
                  </div>
                );
              })}
              {e.main.map((c, i) => <div key={c.id} className="absolute top-[3px]" style={{ left: 0 }}>{clipEl(c, 12 + starts[i] * pps + 1, MAIN_H - 6)}</div>)}
            </div>
          </div>
          {drag?.ghost && <div className="pointer-events-none absolute z-10 h-[30px] rounded-[6px] bg-white/25 ring-2 ring-white/70" style={{ left: drag.ghost.left, top: drag.ghost.top + 3, width: drag.ghost.w }} />}
          {exp === "run" && <div className="pointer-events-none absolute bottom-0 left-3 top-[22px] z-10 bg-[#ffcc33]/[0.07]" style={{ width: t * pps }} />}
          {/* Playhead */}
          <div className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-[#ff453a]" style={{ left: 12 + t * pps }}>
            <span className="absolute -left-[5px] -top-px border-x-[6px] border-t-[8px] border-x-transparent border-t-[#ff453a]" />
          </div>
          {tool === "blade" && bladeX != null && <div className="pointer-events-none absolute bottom-0 top-[22px] z-20 border-l-[1.5px] border-dashed border-white" style={{ left: bladeX }} />}
        </div>
        </div>
        <div className="w-3 flex-none" />
      </div>
      {exp && (
        <div role="dialog" aria-label="Export" className="absolute right-3 top-[52px] z-30 w-[320px] rounded-[14px] bg-[#2c2c2e] p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.06)]">
          {exp === "done" && saved ? (
            <>
              <div className="flex items-center gap-2.5">
                <span className="grid h-7 w-7 flex-none place-items-center rounded-full bg-[#2f7a4b]"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg></span>
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold">Saved to your Downloads</div>
                  <div className="text-[11.5px] text-[#8a8a84]">{saved.log ? "Video and debug log" : "Video"} · {mmss(length)} · {saved.p}p · {saved.mb.toFixed(1)} MB</div>
                </div>
              </div>
              <div className="mt-3 flex justify-end gap-2">
                <button onClick={() => setExp(null)} className="h-[30px] rounded-full bg-[#3a3a3c] px-3.5 text-[12px] hover:bg-[#48484a]">Keep editing</button>
                <button onClick={onDone} className="h-[30px] rounded-full bg-[#f2f2ee] px-3.5 text-[12px] font-semibold text-[#1b1b1a] hover:bg-white">Close editor</button>
              </div>
            </>
          ) : (
            <>
              <div className="mb-2.5 text-[13px] font-semibold">Export</div>
              <div role="radiogroup" aria-label="Quality" className={`flex gap-0.5 rounded-[9px] bg-[#1c1c1e] p-[3px] ${exp === "run" ? "pointer-events-none opacity-40" : ""}`}>
                {(Object.keys(QUALITIES) as Quality[]).map((q) => (
                  <button key={q} role="radio" aria-checked={quality === q} onClick={() => pickQuality(q)}
                    className={`flex-1 rounded-[7px] px-1 py-1.5 text-center text-[11.5px] leading-tight ${quality === q ? "bg-[#48484a] text-white" : "text-[#a1a1a6] hover:text-white"}`}>
                    {QUALITIES[q].name}<span className={`block text-[10px] ${quality === q ? "text-[#c9c9c5]" : "text-[#8a8a84]"}`}>{QUALITIES[q].p}p · ~{Math.max(1, Math.round(sizeOf(q, length)))} MB</span>
                  </button>
                ))}
              </div>
              <label className={`my-3 flex cursor-pointer items-center gap-2 text-[12px] ${exp === "run" ? "pointer-events-none opacity-40" : ""}`}>
                <input type="checkbox" checked={withLog} onChange={(ev) => setWithLog(ev.target.checked)} className="h-[15px] w-[15px] accent-[#f2f2ee]" />
                Debug log<span className="ml-auto font-mono text-[11px] text-[#8a8a84]">.txt</span>
              </label>
              {/* The button fills as the video is made. */}
              <button onClick={() => void exportIt()} disabled={exp === "run"}
                className={`relative flex h-[34px] w-full items-center justify-center overflow-hidden rounded-full text-[12.5px] font-semibold ${exp === "run" ? "cursor-default bg-[#48484a]" : "bg-[#f2f2ee] text-[#1b1b1a] hover:bg-white"}`}>
                {exp === "run" && <span className="absolute inset-y-0 left-0 bg-[#f2f2ee]" style={{ width: `${Math.round((busy ?? 0) * 100)}%` }} />}
                <span className={`relative ${exp === "run" ? "text-white mix-blend-difference" : ""}`}>{exp === "run" ? `Making the video · ${Math.round((busy ?? 0) * 100)}%` : "Export"}</span>
              </button>
              {exp === "run" && (
                <div className="mt-2 flex text-[11px] text-[#8a8a84]">
                  <span className="font-mono">{mmss(t)} / {mmss(length)}</span>
                  <button onClick={cancelExport} className="ml-auto text-[#c9c9c5] hover:text-white">Cancel</button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>,
    document.body,
  );
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const SWATCHES = ["#000000", "#ffffff", "#1b1b1a", "#f6f6f4", "#3d68a6", "#a0541e", "#2f7a4b", "#6c74b8", "#c0463a", "#e3a62a", "#7d52c1", "#4f9fb3", "#e88aa8", "#8a8a84", "#2c2f52", "#f3d27a"];
