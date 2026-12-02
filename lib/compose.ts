"use client";

/**
 * Screen and camera recorded as one video: the screen fills the picture and the camera sits in a
 * circle on it, where the person put it.
 *
 * Chrome: frames are read straight from the two tracks and drawn as each camera frame arrives. Nothing
 * waits on a timer or on the page being drawn, so the circle keeps moving while you're in another app
 * (a hidden tab's timers and animation frames are held back). Elsewhere: drawn on a canvas each frame,
 * which works while this tab is showing.
 */

/** Where the camera circle sits: its centre as a share of the picture's width and height, its radius as a share of the height. */
export type Bubble = { x: number; y: number; r: number };

/** At most this wide, so uploads stay small on school Wi-Fi. */
const MAX_W = 1280;

type Drawable = CanvasImageSource & { displayWidth?: number; displayHeight?: number; videoWidth?: number; videoHeight?: number };
const sizeOf = (s: Drawable) => [s.displayWidth ?? s.videoWidth ?? (s as { width?: number }).width ?? 0, s.displayHeight ?? s.videoHeight ?? (s as { height?: number }).height ?? 0];

export function paint(ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, W: number, H: number, screen: Drawable, cam: Drawable | null, b: Bubble, drawn = false) {
  if (!drawn) ctx.drawImage(screen, 0, 0, W, H);
  if (!cam) return;
  const [cw, ch] = sizeOf(cam);
  if (!cw || !ch) return;
  const r = b.r * H, cx = b.x * W, cy = b.y * H, side = Math.min(cw, ch);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  // Mirrored, as people see themselves in the preview.
  ctx.translate(cx * 2, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(cam, (cw - side) / 2, (ch - side) / 2, side, side, cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
  ctx.lineWidth = Math.max(2, H * 0.006);
  ctx.strokeStyle = "rgba(255,255,255,0.95)";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
}

interface Processor { readable: ReadableStream<VideoFrame> }
interface Generator extends MediaStreamTrack { writable: WritableStream<VideoFrame> }
type W = typeof window & {
  MediaStreamTrackProcessor?: new (o: { track: MediaStreamTrack }) => Processor;
  MediaStreamTrackGenerator?: new (o: { kind: "video" }) => Generator;
};

export function compose(screen: MediaStreamTrack, cam: MediaStreamTrack, bubble: () => Bubble): { track: MediaStreamTrack; stop: () => void } {
  const w = window as W;
  return w.MediaStreamTrackProcessor && w.MediaStreamTrackGenerator && typeof OffscreenCanvas !== "undefined"
    ? byFrames(w, screen, cam, bubble)
    : byCanvas(screen, cam, bubble);
}

function byFrames(w: W, screenTrack: MediaStreamTrack, camTrack: MediaStreamTrack, bubble: () => Bubble) {
  const sTrack = screenTrack.clone(), cTrack = camTrack.clone();
  const gen = new w.MediaStreamTrackGenerator!({ kind: "video" });
  const out = gen.writable.getWriter();
  const sRead = new w.MediaStreamTrackProcessor!({ track: sTrack }).readable.getReader();
  const cRead = new w.MediaStreamTrackProcessor!({ track: cTrack }).readable.getReader();
  let last: VideoFrame | null = null;
  let canvas: OffscreenCanvas | null = null;
  let ctx: OffscreenCanvasRenderingContext2D | null = null;
  let done = false;

  // The screen sends a frame only when something on it changes; keep the newest one.
  (async () => {
    while (!done) {
      const { value, done: end } = await sRead.read().catch(() => ({ value: undefined, done: true }));
      if (end || !value) break;
      last?.close();
      last = value;
    }
  })();
  // The camera sends frames steadily, so it sets the pace of the recording.
  (async () => {
    while (!done) {
      const { value: cam, done: end } = await cRead.read().catch(() => ({ value: undefined, done: true }));
      if (end || !cam) break;
      const shot = last as VideoFrame | null;
      if (shot) {
        if (!canvas) {
          const [sw, sh] = [shot.displayWidth, shot.displayHeight];
          const k = Math.min(1, MAX_W / sw);
          canvas = new OffscreenCanvas(Math.round((sw * k) / 2) * 2, Math.round((sh * k) / 2) * 2);
          ctx = canvas.getContext("2d");
        }
        paint(ctx!, canvas.width, canvas.height, shot, cam, bubble());
        const frame = new VideoFrame(canvas, { timestamp: cam.timestamp });
        await out.write(frame).catch(() => frame.close());
      }
      cam.close();
    }
  })();
  // The shared screen ends (the browser's "Stop sharing"): so does the recording's picture.
  screenTrack.addEventListener("ended", () => gen.stop());
  return {
    track: gen as MediaStreamTrack,
    stop() {
      done = true;
      sRead.cancel().catch(() => {});
      cRead.cancel().catch(() => {});
      sTrack.stop();
      cTrack.stop();
      (last as VideoFrame | null)?.close();
      gen.stop();
    },
  };
}

function byCanvas(screenTrack: MediaStreamTrack, camTrack: MediaStreamTrack, bubble: () => Bubble) {
  const make = (t: MediaStreamTrack) => {
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.srcObject = new MediaStream([t]);
    v.play().catch(() => {});
    return v;
  };
  const sv = make(screenTrack), cv = make(camTrack);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  let raf = 0;
  const tick = () => {
    if (sv.videoWidth) {
      const k = Math.min(1, MAX_W / sv.videoWidth);
      const cw = Math.round((sv.videoWidth * k) / 2) * 2, ch = Math.round((sv.videoHeight * k) / 2) * 2;
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      paint(ctx, cw, ch, sv, cv.videoWidth ? cv : null, bubble());
    }
    raf = requestAnimationFrame(tick);
  };
  canvas.width = 1280;
  canvas.height = 720;
  raf = requestAnimationFrame(tick);
  const track = canvas.captureStream(30).getVideoTracks()[0];
  screenTrack.addEventListener("ended", () => track.stop());
  return {
    track,
    stop() {
      cancelAnimationFrame(raf);
      track.stop();
      sv.srcObject = null;
      cv.srcObject = null;
    },
  };
}

/** Can this browser put the selfie in after recording (it has the video encoders mediabunny needs)? */
export const canComposeLater = () => typeof window !== "undefined" && "VideoEncoder" in window && "VideoDecoder" in window;

/**
 * The screen take with the selfie take drawn on it where the person left it, and only `start` to `end`
 * (seconds). Done when they press Keep, so the selfie can still be moved and resized after recording.
 * The camera take sets the pace (its frames come steadily, while a still screen sends almost none), so the
 * selfie keeps moving; the newest screen frame is drawn underneath each one. The sound is the camera take's.
 */
export async function composeTakes(screen: Blob, cam: Blob, b: Bubble, start: number, end: number, onProgress?: (p: number) => void): Promise<Blob> {
  const mb = await import("mediabunny");
  const open = (x: Blob) => new mb.Input({ source: new mb.BlobSource(x), formats: mb.ALL_FORMATS });
  const input = open(cam), screenIn = open(screen);
  const sTrack = await screenIn.getPrimaryVideoTrack();
  if (!sTrack || !(await input.getPrimaryVideoTrack())) throw new Error("A take has no picture.");
  const k = Math.min(1, MAX_W / sTrack.displayWidth);
  const W = Math.round((sTrack.displayWidth * k) / 2) * 2, H = Math.round((sTrack.displayHeight * k) / 2) * 2;
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d")!;
  // The screen's frames, read forwards alongside the camera's; the newest one at or before each moment.
  const frames = new mb.CanvasSink(sTrack, { width: W, height: H, fit: "fill" }).canvases(Math.max(0, start - 5));
  const shown = new OffscreenCanvas(W, H), shownCtx = shown.getContext("2d")!;
  let next: { canvas: HTMLCanvasElement | OffscreenCanvas; timestamp: number } | null = null;
  let ended = false, any = false;
  const screenAt = async (t: number) => {
    while (!ended) {
      if (!next) {
        const r = await frames.next();
        if (r.done) { ended = true; break; }
        next = r.value;
      }
      if (next.timestamp > t + 0.001 && any) break;
      // The sink reuses its canvases, so copy the one being shown.
      shownCtx.drawImage(next.canvas, 0, 0, W, H);
      any = true;
      next = null;
    }
    return any;
  };
  // mediabunny hands over samples on the output's timeline when trimming; the screen is on the input's.
  let shift: number | null = null;
  const target = new mb.BufferTarget();
  const mp4 = /mp4/.test(cam.type);
  const output = new mb.Output({ format: mp4 ? new mb.Mp4OutputFormat() : new mb.WebMOutputFormat(), target });
  const c = await mb.Conversion.init({
    input, output, trim: { start, end },
    video: {
      processedWidth: W, processedHeight: H, bitrate: 1_400_000,
      process: async (sample) => {
        if (shift === null) shift = sample.timestamp < start - 0.25 ? start : 0;
        const t = sample.timestamp + shift;
        if (await screenAt(t)) ctx.drawImage(shown, 0, 0);
        else { ctx.fillStyle = "#1b1b1a"; ctx.fillRect(0, 0, W, H); }
        const frame = sample.toCanvasImageSource() as Drawable;
        paint(ctx, W, H, canvas, frame, b, true);
        return canvas;
      },
    },
  });
  if (!c.isValid) throw new Error("This recording can’t be put together here.");
  if (onProgress) c.onProgress = (p) => onProgress(p);
  try {
    await c.execute();
  } finally {
    // Let go of the screen frames not read yet.
    await frames.return(undefined).catch(() => {});
  }
  return new Blob([target.buffer!], { type: (mp4 ? "video/mp4" : "video/webm") });
}

/**
 * The camera as you see yourself in a mirror, cut to a square: for the little window that floats over
 * everything while the screen records. Frame by frame (Chrome), so it keeps moving while this tab is
 * hidden. Drawn on it: a red dot and REC (recording), and a microphone that fills green as it hears you
 * (struck through when the mic is off). The browser's own buttons on that window can't be changed, so these
 * are part of the picture. Null where the browser can't, and the camera is shown as it is.
 */
export function selfView(cam: MediaStreamTrack, status?: () => { level: number | null }): { track: MediaStreamTrack; stop: () => void } | null {
  const w = window as W;
  if (!w.MediaStreamTrackProcessor || !w.MediaStreamTrackGenerator || typeof OffscreenCanvas === "undefined") return null;
  const src = cam.clone();
  const gen = new w.MediaStreamTrackGenerator({ kind: "video" });
  const out = gen.writable.getWriter();
  const read = new w.MediaStreamTrackProcessor({ track: src }).readable.getReader();
  const S = 480, canvas = new OffscreenCanvas(S, S), ctx = canvas.getContext("2d")!;
  let done = false;
  (async () => {
    while (!done) {
      const { value: f, done: end } = await read.read().catch(() => ({ value: undefined, done: true }));
      if (end || !f) break;
      const side = Math.min(f.displayWidth, f.displayHeight);
      ctx.save();
      ctx.translate(S, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(f, (f.displayWidth - side) / 2, (f.displayHeight - side) / 2, side, side, 0, 0, S, S);
      ctx.restore();
      marks(ctx, S, f.timestamp, status?.() ?? { level: null });
      const frame = new VideoFrame(canvas, { timestamp: f.timestamp });
      f.close();
      await out.write(frame).catch(() => frame.close());
    }
  })();
  return { track: gen as MediaStreamTrack, stop() { done = true; read.cancel().catch(() => {}); src.stop(); gen.stop(); } };
}

/** REC with a blinking red dot (top left), and the microphone filling green with your voice (top right). */
function marks(ctx: OffscreenCanvasRenderingContext2D, S: number, us: number, s: { level: number | null }) {
  const k = S / 480;
  // REC
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.beginPath();
  ctx.roundRect(14 * k, 14 * k, 86 * k, 34 * k, 17 * k);
  ctx.fill();
  const on = Math.floor(us / 600_000) % 2 === 0;
  ctx.fillStyle = on ? "#e5484d" : "rgba(229,72,77,0.35)";
  ctx.beginPath();
  ctx.arc(34 * k, 31 * k, 7 * k, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = `600 ${17 * k}px -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.fillText("REC", 48 * k, 32 * k);
  // The microphone
  const cx = S - 38 * k, cy = 31 * k;
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.beginPath();
  ctx.arc(cx, cy, 20 * k, 0, Math.PI * 2);
  ctx.fill();
  const w = 9 * k, h = 15 * k, top = cy - 11 * k;
  if (s.level !== null) {
    // Green from the bottom of the capsule, as high as the voice.
    const fill = h * Math.max(0.12, Math.min(1, s.level));
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cx - w / 2, top, w, h, w / 2);
    ctx.clip();
    ctx.fillStyle = "#3ccf6e";
    ctx.fillRect(cx - w / 2, top + h - fill, w, fill);
    ctx.restore();
  }
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2 * k;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.roundRect(cx - w / 2, top, w, h, w / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, top + h - 3 * k, 8 * k, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.moveTo(cx, top + h + 5 * k);
  ctx.lineTo(cx, top + h + 9 * k);
  ctx.stroke();
  if (s.level === null) {
    ctx.beginPath();
    ctx.moveTo(cx - 11 * k, cy - 11 * k);
    ctx.lineTo(cx + 11 * k, cy + 11 * k);
    ctx.stroke();
  }
}
