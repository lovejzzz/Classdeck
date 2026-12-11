"use client";

// An edit (lib/edit.ts) made into one video file, in the browser: every frame drawn with drawFrame(), as the editor's
// preview draws it, and the sound cut and laid out the same way as the bottom track's clips.
import { drawFrame, lengthOf, mainStarts, needs, retakeAt, type Drawable, type Edit } from "./edit";

const FPS = 30;
/** At most this wide, as the recorder's other takes. */
const MAX_W = 1280;
/** The three qualities in the editor's Export: how tall the picture is at most, and how many bits a second. */
export const QUALITIES = {
  lo: { name: "Lo-fi", p: 540, bitrate: 1_200_000 },
  std: { name: "Standard", p: 720, bitrate: 2_500_000 },
  hi: { name: "Hi-fi", p: 1080, bitrate: 5_500_000 },
} as const;
export type Quality = keyof typeof QUALITIES;
/** Roughly how big the file comes out (MB), for a length in seconds. */
export const sizeOf = (q: Quality, seconds: number) => ((QUALITIES[q].bitrate + 128_000) * seconds) / 8 / 1_000_000;

type Takes = { screen: Blob; cam: Blob | null; tab: Blob | null; pictures: Map<string, ImageBitmap>; retakes: Map<string, Blob> };

/** Reads one take's frames in order between two times: at(s) is the newest frame at or before s (copied, as the sink reuses its canvases). */
function reader(sink: import("mediabunny").CanvasSink, from: number, to: number, w: number, h: number) {
  const it = sink.canvases(from, to + 0.5);
  const own = new OffscreenCanvas(w, h), ctx = own.getContext("2d")!;
  let next: { canvas: HTMLCanvasElement | OffscreenCanvas; timestamp: number } | null = null, any = false, ended = false;
  return {
    async at(s: number): Promise<Drawable | null> {
      while (!ended) {
        if (!next) { const r = await it.next(); if (r.done) { ended = true; break; } next = r.value; }
        if (next.timestamp > s + 0.001 && any) break;
        ctx.drawImage(next.canvas, 0, 0, w, h);
        any = true; next = null;
      }
      return any ? own : null;
    },
    stop: () => void it.return(undefined).catch(() => {}),
  };
}

/**
 * The sound: each bottom clip's part of the recording, one after another, with a short fade at every cut. Where the
 * selfie was recorded again, the recording's voice gives way to the new one (the site's own sound stays, when it was
 * kept apart); with the selfie hidden with its voice, only the site's sound.
 */
async function soundOf(e: Edit, takes: Takes, length: number): Promise<AudioBuffer | null> {
  const ac = new AudioContext();
  const decode = async (b: Blob | null | undefined) => { if (!b) return null; try { return await ac.decodeAudioData(await b.arrayBuffer()); } catch { return null; } };
  // Your voice at `v`: the recording (site + voice) and the site's sound alone, mixed (without the site's sound kept
  // apart, the voice can't be turned down).
  try {
    const screen = await decode(takes.screen), tab = await decode(takes.tab);
    const v = tab ? Math.max(0, Math.min(1, e.selfie.voice ?? 1)) : 1;
    const base = screen ?? tab;
    if (!base) return null;
    const sr = base.sampleRate, ch = base.numberOfChannels;
    const out = new AudioBuffer({ length: Math.max(1, Math.ceil(length * sr)), numberOfChannels: ch, sampleRate: sr });
    const starts = mainStarts(e), fade = Math.round(sr * 0.008);
    e.main.forEach((c, i) => {
      if (c.kind !== "video" || c.off || c.muted) return;
      const a = Math.round(c.in * sr), n = Math.min(base.length, Math.round(c.out * sr)) - a, at = Math.round(starts[i] * sr);
      for (let k = 0; k < ch; k++) {
        const to = out.getChannelData(k), from = base.getChannelData(Math.min(k, base.numberOfChannels - 1));
        const quiet = tab ? tab.getChannelData(Math.min(k, tab.numberOfChannels - 1)) : null;
        const voice = (j: number) => (quiet ? v * (from[a + j] ?? 0) + (1 - v) * (quiet[a + j] ?? 0) : from[a + j] ?? 0);
        for (let j = 0; j < n && at + j < to.length; j++) {
          const g = Math.min(1, j / fade, (n - j) / fade);
          // Under a selfie recorded again: the site's sound alone (or nothing, when it wasn't kept apart).
          const over = e.retakes.length && retakeAt(e, (at + j) / sr);
          to[at + j] = (over ? (quiet ? quiet[a + j] ?? 0 : 0) : voice(j)) * g * (c.volume ?? 1);
        }
      }
    });
    if (v > 0) for (const r of e.retakes) {
      if (r.off) continue;
      const buf = await decode(takes.retakes.get(r.file));
      if (!buf) continue;
      const a = Math.round(r.in * buf.sampleRate), n = Math.round((r.out - r.in) * sr), at = Math.round(r.start * sr), ratio = buf.sampleRate / sr;
      for (let k = 0; k < ch; k++) {
        const to = out.getChannelData(k), from = buf.getChannelData(Math.min(k, buf.numberOfChannels - 1));
        for (let j = 0; j < n && at + j < to.length; j++) {
          const g = Math.min(1, j / fade, (n - j) / fade);
          to[at + j] += (from[a + Math.round(j * ratio)] ?? 0) * g * v;
        }
      }
    }
    return out;
  } finally { void ac.close().catch(() => {}); }
}

export async function renderEdit(e: Edit, takes: Takes, onProgress?: (p: number) => void, opts: {
  quality?: Quality;
  /** Stops it (Cancel): the promise rejects with an AbortError. */
  signal?: AbortSignal;
  /** Each frame as it's made, with its time (the editor shows them). */
  onFrame?: (frame: OffscreenCanvas, t: number) => void;
} = {}): Promise<Blob> {
  const q = QUALITIES[opts.quality ?? "std"];
  const mb = await import("mediabunny");
  const screenIn = new mb.Input({ source: new mb.BlobSource(takes.screen), formats: mb.ALL_FORMATS });
  const sTrack = await screenIn.getPrimaryVideoTrack();
  if (!sTrack) throw new Error("The recording has no picture.");
  // As tall as the quality says (never bigger than the recording itself).
  const k = opts.quality ? Math.min(1, q.p / sTrack.displayHeight) : Math.min(1, MAX_W / sTrack.displayWidth);
  const W = Math.round((sTrack.displayWidth * k) / 2) * 2, H = Math.round((sTrack.displayHeight * k) / 2) * 2;
  const sSink = new mb.CanvasSink(sTrack, { width: W, height: H, fit: "fill" });
  let cSink: import("mediabunny").CanvasSink | null = null, camW = 640, camH = 480;
  if (takes.cam && (e.selfie.opacity ?? 1) > 0.001) {
    const camIn = new mb.Input({ source: new mb.BlobSource(takes.cam), formats: mb.ALL_FORMATS });
    const cTrack = await camIn.getPrimaryVideoTrack();
    if (cTrack) {
      camW = Math.min(640, cTrack.displayWidth); camH = Math.round((camW * cTrack.displayHeight) / cTrack.displayWidth / 2) * 2;
      cSink = new mb.CanvasSink(cTrack, { width: camW, height: camH, fit: "fill" });
    }
  }
  const length = lengthOf(e), frames = Math.max(1, Math.round(length * FPS));

  const mp4 = await mb.canEncodeVideo("avc");
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: mp4 ? new mb.Mp4OutputFormat({ fastStart: "in-memory" }) : new mb.WebMOutputFormat(), target });
  const canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext("2d")!;
  const vCodec = mp4 ? "avc" : ((await mb.getFirstEncodableVideoCodec(["vp9", "vp8"])) ?? "vp8");
  const vs = new mb.CanvasSource(canvas, { codec: vCodec, bitrate: q.bitrate });
  output.addVideoTrack(vs, { frameRate: FPS });
  // The sound: the bottom track's, with your voice as loud as the selfie says.
  const sound = await soundOf(e, takes, length);
  const aCodec = sound ? await mb.getFirstEncodableAudioCodec(mp4 ? ["aac", "opus"] : ["opus"]) : null;
  const as = sound && aCodec ? new mb.AudioBufferSource({ codec: aCodec, bitrate: 128_000 }) : null;
  if (as) output.addAudioTrack(as);
  await output.start();

  // One reader per clip (it reads its part in order), made when the clip first shows and let go after.
  const readers = new Map<string, ReturnType<typeof reader>>();
  // A selfie recorded again: its own file, read like the camera. (By clip: a cut one's halves read their own parts.)
  const retakeSinks = new Map<string, Promise<{ sink: import("mediabunny").CanvasSink; w: number; h: number } | null>>();
  const retakeSink = (id: string) => {
    let p = retakeSinks.get(id);
    if (!p) {
      p = (async () => {
        const b = takes.retakes.get(e.retakes.find((c) => c.id === id)?.file ?? "");
        if (!b) return null;
        const tr = await new mb.Input({ source: new mb.BlobSource(b), formats: mb.ALL_FORMATS }).getPrimaryVideoTrack();
        if (!tr) return null;
        const w = Math.min(640, tr.displayWidth), h = Math.round((w * tr.displayHeight) / tr.displayWidth / 2) * 2;
        return { sink: new mb.CanvasSink(tr, { width: w, height: h, fit: "fill" }), w, h };
      })();
      retakeSinks.set(id, p);
    }
    return p;
  };
  const pickRetake = async (id: string) => {
    let r = readers.get(`rt:${id}`);
    if (!r) {
      const rt = e.retakes.find((c) => c.id === id), s = await retakeSink(id);
      if (!rt || !s) return null;
      r = reader(s.sink, rt.in, rt.out, s.w, s.h);
      readers.set(`rt:${id}`, r);
    }
    return r;
  };
  const pick = (slot: string, clipId: string): ReturnType<typeof reader> | null => {
    const clip = e.main.find((c) => c.id === clipId) ?? e.tracks.flat().find((c) => c.id === clipId);
    if (!clip || clip.kind !== "video") return null;
    const key = `${slot === "cam" ? "cam" : "pic"}:${clip.id}`;
    let r = readers.get(key);
    if (!r) {
      const sink = slot === "cam" ? cSink : sSink;
      if (!sink) return null;
      r = slot === "cam" ? reader(sink, clip.in, clip.out, camW, camH) : reader(sink, clip.in, clip.out, W, H);
      readers.set(key, r);
    }
    return r;
  };
  try {
    for (let f = 0; f < frames; f++) {
      const t = f / FPS;
      const got = new Map<string, Drawable | null>();
      for (const n of needs(e, t)) got.set(n.slot, (await (e.retakes.some((r) => r.id === n.clip) ? (await pickRetake(n.clip)) : pick(n.slot, n.clip))?.at(n.s)) ?? null);
      if (opts.signal?.aborted) { await output.cancel().catch(() => {}); throw new DOMException("Cancelled", "AbortError"); }
      drawFrame(ctx, W, H, e, t, (slot) => got.get(slot) ?? takes.pictures.get(slot) ?? null);
      opts.onFrame?.(canvas, t);
      await vs.add(t, 1 / FPS);
      onProgress?.((f + 1) / frames * 0.95);
    }
    if (as && sound) await as.add(sound);
    await output.finalize();
  } finally {
    for (const r of readers.values()) r.stop();
  }
  onProgress?.(1);
  return new Blob([target.buffer!], { type: mp4 ? "video/mp4" : "video/webm" });
}
