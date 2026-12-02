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
const sizeOf = (s: Drawable) => [s.displayWidth ?? s.videoWidth ?? 0, s.displayHeight ?? s.videoHeight ?? 0];

function paint(ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, W: number, H: number, screen: Drawable, cam: Drawable | null, b: Bubble) {
  ctx.drawImage(screen, 0, 0, W, H);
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
