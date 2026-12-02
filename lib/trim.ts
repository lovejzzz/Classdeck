"use client";

/**
 * Trimming a take in the browser, before it's uploaded: the kept part becomes a file of its own, so
 * everyone (and the AI) gets only that, and the upload is smaller. Uses the browser's own encoders
 * through mediabunny, loaded only when needed; media is copied as-is wherever it can be, and re-encoded
 * only around the cut so the start is exact.
 */
async function open(blob: Blob) {
  const mb = await import("mediabunny");
  return { mb, input: new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS }) };
}

/** How long a recording really is (browser recordings often don't say). */
export async function lengthOf(blob: Blob): Promise<number> {
  const { input } = await open(blob);
  return input.computeDuration();
}

/** Small pictures across a video, for the frame strip. */
export async function framesOf(blob: Blob, count: number, height = 56): Promise<string[]> {
  const { mb, input } = await open(blob);
  const track = await input.getPrimaryVideoTrack();
  if (!track) return [];
  const dur = await input.computeDuration();
  const width = Math.round((height * track.displayWidth) / Math.max(1, track.displayHeight));
  const sink = new mb.CanvasSink(track, { width: width * 2, height: height * 2, fit: "cover" });
  const times = Array.from({ length: count }, (_, i) => ((i + 0.5) / count) * dur);
  const out: string[] = [];
  for await (const w of sink.canvasesAtTimestamps(times)) {
    if (!w) { out.push(out.at(-1) ?? ""); continue; }
    const c = w.canvas;
    if (c instanceof HTMLCanvasElement) out.push(c.toDataURL("image/jpeg", 0.7));
    else out.push(URL.createObjectURL(await c.convertToBlob({ type: "image/jpeg", quality: 0.7 })));
  }
  return out;
}

/** The sound's loudness in `count` slices, 0 to 1, for an audio strip. */
export async function waveOf(blob: Blob, count: number): Promise<number[]> {
  const ctx = new AudioContext();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const d = buf.getChannelData(0), step = Math.max(1, Math.floor(d.length / count));
    const peaks = Array.from({ length: count }, (_, i) => {
      let p = 0;
      for (let j = i * step; j < Math.min(d.length, (i + 1) * step); j += 16) p = Math.max(p, Math.abs(d[j]));
      return p;
    });
    const top = Math.max(0.01, ...peaks);
    return peaks.map((p) => Math.max(0.06, p / top));
  } finally {
    ctx.close().catch(() => {});
  }
}

/**
 * Only `start` to `end` (seconds) of a recording, as a new file of the same kind. `mirror`: flip the picture
 * left to right, baked into the frames (a camera take, so it looks as people saw themselves while recording).
 */
export async function trimTake(blob: Blob, start: number, end: number, onProgress?: (p: number) => void, mirror = false): Promise<Blob> {
  const { mb, input } = await open(blob);
  const mp4 = /mp4/.test(blob.type);
  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: mp4 ? new mb.Mp4OutputFormat() : new mb.WebMOutputFormat(), target });
  const c = await mb.Conversion.init({ input, output, trim: { start, end }, ...(mirror ? { video: { flip: true, allowTransformationMetadata: false } } : {}) });
  if (!c.isValid) throw new Error("This recording can’t be trimmed here.");
  if (onProgress) c.onProgress = (p) => onProgress(p);
  await c.execute();
  return new Blob([target.buffer!], { type: blob.type.split(";")[0] });
}
