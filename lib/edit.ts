// A debug recording, edited (the recorder's full editor): the screen take cut into pieces on the bottom track, and up
// to three tracks above it with text, pictures and pieces of the recording laid over. The preview and the exported
// file both draw a frame with drawFrame(), so what you see is what you keep.

/** A keyframe: at a time in the recording (seconds of the source, so cutting or moving a clip never shifts it). */
export type Key = { s: number; v: number };
export type Video = {
  id: string; kind: "video";
  /** The part of the recording it plays (seconds). */
  in: number; out: number;
  /** On a track above: where it starts on the timeline. (The bottom track's clips play one after another.) */
  start?: number;
  off?: boolean; muted?: boolean;
  /** How loud its sound is (1 = as recorded, up to 2). */
  volume?: number;
  /** How big the picture is (1 fills the frame) and where its middle is (-1 to 1 of half the frame), each with keyframes. */
  zoom: number; zoomKeys: Key[];
  x: number; xKeys: Key[]; y: number; yKeys: Key[];
};
/** A text: font (one of the site's, lib/fonts.ts), px (its size, as on a 1080-high picture), color (its words'), and its
 *  background (style). (size: how texts were sized before px.) */
export type Text = { id: string; kind: "text"; start: number; dur: number; off?: boolean; text: string; size: "s" | "m" | "l"; px?: number; font?: string; color?: string; style: "dark" | "light" | "plain"; x: number; y: number };
/** The CSS family of each font, by its id (filled in by the editor from components/fonts.ts, where the site loads them). */
export const FONT_FAMILY: Record<string, string> = {};
const SANS = `-apple-system, BlinkMacSystemFont, "Inter", sans-serif`;
/** A text's size in pixels at 1080 high, whichever way it was set. */
export const pxOf = (c: Text) => c.px ?? ({ s: 37, m: 54, l: 81 } as const)[c.size];
export type Picture = { id: string; kind: "image"; start: number; dur: number; off?: boolean; src: string; ar: number; w: number; x: number; y: number };
/** A selfie recorded again in the editor (on the Selfie track): your camera and voice over that part, in place of the first ones. */
export type Retake = { id: string; kind: "retake"; start: number; in: number; out: number; off?: boolean; /** Its recording (cut halves share one). */ file: string };
/** A colour on the bottom track (empty space, cut or coloured): a still picture of one colour, black by default. */
export type Fill = { id: string; kind: "fill"; start: number; dur: number; color: string; off?: boolean };
export type Main = Video | Fill;
export type Item = Video | Text | Picture | Retake | Fill;
export type Shape = "circle" | "square" | "rect";
/** opacity: how see-through its picture is (0 hides it); voice: how loud your voice is (0 leaves only the site's sound,
 *  when that was kept apart). */
export type Selfie = { shape: Shape; x: number; y: number; r: number; opacity: number; voice: number };
export const seen = (sf: Selfie) => (sf.opacity ?? 1) > 0.001;
export type Edit = { main: Main[]; tracks: Item[][]; selfie: Selfie; srcLen: number; retakes: Retake[] };

/** The bottom track plus at most this many above it. */
export const MAX_TRACKS = 4;
let n = 0;
export const newId = (p: string) => `${p}${Date.now().toString(36)}${(n++).toString(36)}`;
export const video = (inS: number, out: number, start = 0): Video => ({ id: newId("v"), kind: "video", in: inS, out, start, zoom: 1, zoomKeys: [], x: 0, xKeys: [], y: 0, yKeys: [] });
export const firstEdit = (inS: number, out: number, srcLen: number, b: { x: number; y: number; r: number }): Edit => ({ main: [video(inS, out)], tracks: [], selfie: { shape: "circle", x: b.x, y: b.y, r: b.r, opacity: 1, voice: 1 }, srcLen, retakes: [] });

export const lenOf = (c: Item) => (c.kind === "video" || c.kind === "retake" ? c.out - c.in : c.dur);
/** Where each bottom clip starts. */
/**
 * Where each bottom clip starts. The bottom track keeps its gaps (a trimmed end, a clip dragged along): empty there,
 * black in the video. (An edit from before gaps: its clips one after another.)
 */
export function mainStarts(e: Edit) { let t = 0; return e.main.map((c) => { const s = c.start ?? t; t = s + lenOf(c); return s; }); }
export const startOf = (e: Edit, c: Item) => (e.main.includes(c as Main) ? mainStarts(e)[e.main.indexOf(c as Main)] : (c as { start: number }).start);
export function lengthOf(e: Edit) {
  const st = mainStarts(e), main = Math.max(0, ...e.main.map((c, i) => st[i] + lenOf(c)));
  return Math.max(main, ...[...e.tracks.flat(), ...e.retakes].map((c) => (c as { start: number }).start + lenOf(c)), 0.1);
}
/** The bottom clip playing at t, and the recording's time there. */
export function mainAt(e: Edit, t: number): { c: Main; s: number; i: number } | null {
  const st = mainStarts(e), last = Math.max(...e.main.map((c, i) => st[i] + lenOf(c)));
  for (let i = 0; i < e.main.length; i++) { const c = e.main[i], d = lenOf(c); if (t >= st[i] && (t < st[i] + d || (t <= st[i] + d && st[i] + d >= last))) return { c, s: (c.kind === "video" ? c.in : 0) + (t - st[i]), i }; }
  return null;
}
/** The gaps on the bottom track (from the start, and between clips). */
export function gapsOf(e: Edit): { start: number; end: number }[] {
  const st = mainStarts(e), spans = e.main.map((c, i) => [st[i], st[i] + lenOf(c)]).sort((a, b) => a[0] - b[0]);
  const out: { start: number; end: number }[] = [];
  let at = 0;
  for (const [a, b] of spans) { if (a > at + 0.01) out.push({ start: at, end: a }); at = Math.max(at, b); }
  return out;
}
/** Close a gap: the clips after it move back by its length. */
export function closeGap(e: Edit, start: number): Edit {
  const g = gapsOf(e).find((x) => Math.abs(x.start - start) < 0.01);
  if (!g) return e;
  const st = mainStarts(e), d = g.end - g.start;
  return { ...e, main: e.main.map((c, i) => ({ ...c, start: st[i] >= g.end - 0.01 ? st[i] - d : st[i] })) };
}
/**
 * A clip onto the bottom track at `start`: inside another clip's first half it goes in before it, in its second half
 * after it; the clips it then overlaps move along to make room (a gap takes up the push).
 */
export function putOnMain(e: Edit, c: Main, start: number): Edit {
  const others = e.main.filter((x) => x.id !== c.id);
  const st0 = mainStarts(e), pos = new Map(e.main.map((x, i) => [x.id, st0[i]]));
  const d = lenOf(c);
  let s = Math.max(0, start);
  const hit = others.find((x) => s > pos.get(x.id)! + 1e-3 && s < pos.get(x.id)! + lenOf(x) - 1e-3);
  if (hit) s = s < pos.get(hit.id)! + lenOf(hit) / 2 ? pos.get(hit.id)! : pos.get(hit.id)! + lenOf(hit);
  const { start: _x, ...v } = c; // eslint-disable-line @typescript-eslint/no-unused-vars
  const placed: Main[] = [{ ...(v as Main), start: s }];
  let edge = s + d;
  for (const x of [...others].sort((a, b) => pos.get(a.id)! - pos.get(b.id)!)) {
    const xs = pos.get(x.id)!;
    if (xs + lenOf(x) <= s + 1e-3) { placed.push({ ...x, start: xs }); continue; }
    const ns = Math.max(xs, edge);
    placed.push({ ...x, start: ns });
    edge = ns + lenOf(x);
  }
  placed.sort((a, b) => a.start! - b.start!);
  return tidy({ ...e, main: placed, tracks: e.tracks.map((tr) => tr.filter((x) => x.id !== c.id)) });
}
/** What's showing on the tracks above at t, bottom to top. */
export function overAt(e: Edit, t: number): { c: Item; s: number }[] {
  return e.tracks.flatMap((tr) => tr.filter((c) => !c.off && t >= (c as { start: number }).start && t < (c as { start: number }).start + lenOf(c)).map((c) => ({ c, s: c.kind === "video" ? c.in + t - c.start! : t - (c as { start: number }).start })));
}
/** The selfie recorded again at t, if there is one (the newest, where they overlap), and its own time there. */
export function retakeAt(e: Edit, t: number): { c: Retake; s: number } | null {
  for (let i = e.retakes.length - 1; i >= 0; i--) { const c = e.retakes[i]; if (!c.off && t >= c.start && t < c.start + c.out - c.in) return { c, s: c.in + t - c.start }; }
  return null;
}
/** A keyed value at a time in the recording: straight lines between keyframes; held before the first and after the last. */
export function keyed(keys: Key[], s: number, still: number) {
  if (!keys.length) return still;
  const k = [...keys].sort((a, b) => a.s - b.s);
  if (s <= k[0].s) return k[0].v;
  for (let i = 1; i < k.length; i++) if (s <= k[i].s) { const a = k[i - 1], b = k[i], f = (s - a.s) / Math.max(1e-6, b.s - a.s); return a.v + (b.v - a.v) * f; }
  return k[k.length - 1].v;
}
/** Set a value at s: with keyframes, as a keyframe there (made or moved); without, the still value. */
export function setKeyed(keys: Key[], s: number, v: number): Key[] | null {
  if (!keys.length) return null;
  const near = keys.find((k) => Math.abs(k.s - s) < 1 / 60);
  return near ? keys.map((k) => (k === near ? { ...k, v } : k)) : [...keys, { s, v }];
}

/** Which takes a frame needs, at which recording times: "main" and each video over it by id, and "cam". */
export function needs(e: Edit, t: number): { slot: string; s: number; clip: string }[] {
  const out: { slot: string; s: number; clip: string }[] = [];
  const m = mainAt(e, t);
  const r = seen(e.selfie) ? retakeAt(e, t) : null;
  if (m && !m.c.off && m.c.kind === "video") { out.push({ slot: "main", s: m.s, clip: m.c.id }); if (seen(e.selfie) && !r) out.push({ slot: "cam", s: m.s, clip: m.c.id }); }
  if (r) out.push({ slot: r.c.id, s: r.s, clip: r.c.id });
  for (const o of overAt(e, t)) if (o.c.kind === "video") out.push({ slot: o.c.id, s: o.s, clip: o.c.id });
  return out;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Drawable = CanvasImageSource & { videoWidth?: number; videoHeight?: number; width?: number | SVGAnimatedLength; height?: number | SVGAnimatedLength };
const dims = (d: Drawable): [number, number] => [Number((d as HTMLVideoElement).videoWidth || (d as { width?: number }).width || 0), Number((d as HTMLVideoElement).videoHeight || (d as { height?: number }).height || 0)];

function drawVideo(ctx: Ctx, W: number, H: number, c: Video, s: number, src: Drawable | null) {
  if (!src) return;
  const z = keyed(c.zoomKeys, s, c.zoom), x = keyed(c.xKeys, s, c.x), y = keyed(c.yKeys, s, c.y);
  const w = W * z, h = H * z, cx = W / 2 + (x * W) / 2, cy = H / 2 + (y * H) / 2;
  ctx.drawImage(src, cx - w / 2, cy - h / 2, w, h);
}
/** The selfie's box on the frame (its shape decides its proportions). */
export function selfieBox(sf: Selfie, W: number, H: number) {
  const h = sf.r * 2 * H, w = sf.shape === "rect" ? h * (4 / 3) : h;
  return { x: sf.x * W - w / 2, y: sf.y * H - h / 2, w, h };
}
function drawSelfie(ctx: Ctx, W: number, H: number, sf: Selfie, cam: Drawable | null) {
  if (!cam) return;
  const [cw, ch] = dims(cam);
  if (!cw || !ch) return;
  const b = selfieBox(sf, W, H);
  // The camera cut to the box's shape, from its middle.
  const k = Math.max(b.w / cw, b.h / ch), sw = b.w / k, sh = b.h / k;
  const path = () => {
    ctx.beginPath();
    if (sf.shape === "circle") ctx.arc(b.x + b.w / 2, b.y + b.h / 2, b.h / 2, 0, Math.PI * 2);
    else ctx.roundRect(b.x, b.y, b.w, b.h, sf.shape === "square" ? b.h * 0.16 : b.h * 0.07);
  };
  ctx.save();
  path(); ctx.clip();
  // Mirrored, as people see themselves.
  ctx.translate(b.x * 2 + b.w, 0); ctx.scale(-1, 1);
  ctx.drawImage(cam, (cw - sw) / 2, (ch - sh) / 2, sw, sh, b.x, b.y, b.w, b.h);
  ctx.restore();
  ctx.lineWidth = Math.max(2, H * 0.006); ctx.strokeStyle = "rgba(255,255,255,0.95)";
  path(); ctx.stroke();
}
/** A text's box on the frame, for drawing and for picking it up. */
export function textBox(ctx: Ctx, c: Text, W: number, H: number) {
  const fs = (pxOf(c) * H) / 1080;
  ctx.font = `600 ${fs}px ${(c.font && FONT_FAMILY[c.font]) || SANS}`;
  const lines = (c.text || " ").split("\n"), tw = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const pad = c.style === "plain" ? 0 : fs * 0.55, lh = fs * 1.25;
  const w = tw + pad * 2, h = lh * lines.length + pad * 1.1;
  return { x: c.x * W - w / 2, y: c.y * H - h / 2, w, h, fs, lines, lh, pad };
}
function drawText(ctx: Ctx, W: number, H: number, c: Text) {
  const b = textBox(ctx, c, W, H);
  if (c.style !== "plain") { ctx.fillStyle = c.style === "dark" ? "rgba(27,27,26,0.88)" : "rgba(255,255,255,0.95)"; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, b.fs * 0.4); ctx.fill(); }
  ctx.fillStyle = c.color ?? (c.style === "light" ? "#1b1b1a" : "#ffffff");
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (c.style === "plain") { ctx.shadowColor = "rgba(0,0,0,0.6)"; ctx.shadowBlur = b.fs * 0.3; }
  b.lines.forEach((l, i) => ctx.fillText(l, b.x + b.w / 2, b.y + b.pad * 0.55 + b.lh * (i + 0.5)));
  ctx.shadowBlur = 0; ctx.shadowColor = "transparent";
}
export function picBox(c: Picture, W: number, H: number) { const w = c.w * W, h = w / c.ar; return { x: c.x * W - w / 2, y: c.y * H - h / 2, w, h }; }
function drawPicture(ctx: Ctx, W: number, H: number, c: Picture, img: Drawable | null) {
  if (!img) return;
  const b = picBox(c, W, H);
  ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.3)"; ctx.shadowBlur = H * 0.02; ctx.shadowOffsetY = H * 0.006;
  ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, H * 0.01); ctx.clip();
  ctx.drawImage(img, b.x, b.y, b.w, b.h);
  ctx.restore();
}

/** One frame at t: the bottom clip, then each track above, bottom to top, then the selfie. */
export function drawFrame(ctx: Ctx, W: number, H: number, e: Edit, t: number, get: (slot: string) => Drawable | null) {
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
  const m = mainAt(e, t);
  if (m && !m.c.off) {
    if (m.c.kind === "video") drawVideo(ctx, W, H, m.c, m.s, get("main"));
    else { ctx.fillStyle = m.c.color; ctx.fillRect(0, 0, W, H); }
  }
  for (const o of overAt(e, t)) {
    if (o.c.kind === "video") drawVideo(ctx, W, H, o.c, o.s, get(o.c.id));
    else if (o.c.kind === "text") drawText(ctx, W, H, o.c);
    else if (o.c.kind === "image") drawPicture(ctx, W, H, o.c, get(o.c.src));
  }
  // The selfie, on top of everything (it's you, talking it through): being recorded again now, recorded again here, or
  // as first recorded (with the bottom track's recording).
  if (seen(e.selfie)) {
    const live = get("live"), r = retakeAt(e, t);
    ctx.globalAlpha = e.selfie.opacity ?? 1;
    if (live) drawSelfie(ctx, W, H, e.selfie, live);
    else if (r) drawSelfie(ctx, W, H, e.selfie, get(r.c.id));
    else if (m && !m.c.off && m.c.kind === "video") drawSelfie(ctx, W, H, e.selfie, get("cam"));
    ctx.globalAlpha = 1;
  }
}

/** Cut whatever is under t in two, there. Keyframes are in recording time, so each half keeps its own. */
export function split(e: Edit, id: string, t: number): Edit {
  const st = mainStarts(e);
  const rt = e.retakes.find((c) => c.id === id);
  if (rt) {
    const s = rt.in + (t - rt.start);
    if (s <= rt.in + 0.05 || s >= rt.out - 0.05) return e;
    return { ...e, retakes: e.retakes.flatMap((c) => (c.id === id ? [{ ...c, out: s }, { ...c, id: newId("r"), in: s, start: t }] : [c])) };
  }
  const i = e.main.findIndex((c) => c.id === id);
  if (i >= 0 && e.main[i].kind === "fill") {
    const c = e.main[i] as Fill, d = t - st[i];
    if (d <= 0.05 || d >= c.dur - 0.05) return e;
    return { ...e, main: [...e.main.slice(0, i), { ...c, dur: d, start: st[i] }, { ...c, id: newId("f"), start: t, dur: c.dur - d }, ...e.main.slice(i + 1)] };
  }
  if (i >= 0) {
    const c = e.main[i] as Video, s = c.in + (t - st[i]);
    if (s <= c.in + 0.05 || s >= c.out - 0.05) return e;
    return { ...e, main: [...e.main.slice(0, i), { ...c, out: s, start: st[i] }, { ...c, id: newId("v"), in: s, start: st[i] + (s - c.in) }, ...e.main.slice(i + 1)] };
  }
  return {
    ...e,
    tracks: e.tracks.map((tr) => tr.flatMap((c) => {
      if (c.id !== id) return [c];
      const start = (c as { start: number }).start, d = t - start;
      if (d <= 0.05 || d >= lenOf(c) - 0.05) return [c];
      if (c.kind === "video" || c.kind === "retake") return [{ ...c, out: c.in + d }, { ...c, id: newId("v"), in: c.in + d, start: t }];
      return [{ ...c, dur: d }, { ...c, id: newId(c.kind[0]), start: t, dur: c.dur - d }];
    })),
  };
}
/** Find an item anywhere. */
export function find(e: Edit, id: string | null): Item | null { return id ? e.main.find((c) => c.id === id) ?? e.tracks.flat().find((c) => c.id === id) ?? e.retakes.find((c) => c.id === id) ?? null : null; }
export function update(e: Edit, id: string, f: (c: Item) => Item): Edit {
  return { ...e, main: e.main.map((c) => (c.id === id ? (f(c) as Main) : c)), tracks: e.tracks.map((tr) => tr.map((c) => (c.id === id ? f(c) : c))), retakes: e.retakes.map((c) => (c.id === id ? (f(c) as Retake) : c)) };
}
export function remove(e: Edit, id: string): Edit {
  const main = e.main.length > 1 ? e.main.filter((c) => c.id !== id) : e.main;
  return tidy({ ...e, main, tracks: e.tracks.map((tr) => tr.filter((c) => c.id !== id)), retakes: e.retakes.filter((c) => c.id !== id) });
}
/** Empty tracks go. */
export const tidy = (e: Edit): Edit => ({ ...e, tracks: e.tracks.filter((tr) => tr.length) });
const overlaps = (tr: Item[], start: number, d: number, but?: string) => tr.some((c) => c.id !== but && start < (c as { start: number }).start + lenOf(c) - 1e-3 && (c as { start: number }).start < start + d - 1e-3);
/**
 * Put an item on a track above at `start`: on track `want` if it's free there, else the next free one up, else a new
 * track (while there's room). Null when there's no room anywhere.
 */
export function place(e: Edit, c: Item, start: number, want: number): Edit | null {
  const d = lenOf(c), item = { ...c, start: Math.max(0, start) } as Item;
  const base = tidy({ ...e, tracks: e.tracks.map((tr) => tr.filter((x) => x.id !== c.id)) });
  for (let k = Math.max(0, Math.min(want, base.tracks.length)); k < base.tracks.length; k++) {
    if (!overlaps(base.tracks[k], item.start!, d)) return { ...base, tracks: base.tracks.map((tr, j) => (j === k ? [...tr, item] : tr)) };
  }
  if (base.tracks.length + 1 < MAX_TRACKS) return { ...base, tracks: [...base.tracks, [item]] };
  return null;
}
/** An empty space on the bottom track made into a colour (black, as it shows): a clip of its own to cut, trim or colour. */
export function fillGap(e: Edit, start: number, color = "#000000"): { e: Edit; id: string } | null {
  const g = gapsOf(e).find((x) => start >= x.start - 0.01 && start < x.end);
  if (!g) return null;
  const f: Fill = { id: newId("f"), kind: "fill", start: g.start, dur: g.end - g.start, color };
  const main = [...e.main, f].sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
  return { e: { ...e, main }, id: f.id };
}
/** Cut everything under t, on every track (the Blade on the ruler); an empty space there becomes two black fills. */
export function splitAll(e: Edit, t: number): Edit {
  let next = e;
  const g = gapsOf(e).find((x) => t > x.start + 0.05 && t < x.end - 0.05);
  if (g) { const f = fillGap(next, g.start); if (f) next = split(f.e, f.id, t); }
  for (const c of [...e.main, ...e.tracks.flat(), ...e.retakes]) { const st = startOf(next, find(next, c.id)!); if (t > st + 0.05 && t < st + lenOf(c) - 0.05) next = split(next, c.id, t); }
  return next;
}
