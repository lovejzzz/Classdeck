"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import { BigButton, RecordWindow } from "./RecordWindow";
import { TakeStrip } from "./TakeStrip";
import { lengthOf, trimTake } from "@/lib/trim";
import { toast } from "@/lib/toast";
import { compose, type Bubble } from "@/lib/compose";

/** The browser's built-in speech recognition (Chrome, Edge, Safari). Not in TypeScript's DOM types. */
interface Recognizer {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start(): void;
  stop(): void;
}
function makeRecognizer(): Recognizer | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return C ? new C() : null;
}

/**
 * Chrome's recordings don't say how long they are, so the player shows 0:00 and can't be scrubbed.
 * Seeking far past the end makes it find out; then it goes back to the start.
 */
function fixLength(e: React.SyntheticEvent<HTMLMediaElement>) {
  const m = e.currentTarget;
  if (Number.isFinite(m.duration)) return;
  const back = () => { m.removeEventListener("durationchange", back); m.currentTime = 0; };
  m.addEventListener("durationchange", back);
  m.currentTime = 1e101;
}

const fmtLen = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

function pickType(video: boolean) {
  const options = video ? ["video/webm;codecs=vp9,opus", "video/webm", "video/mp4"] : ["audio/webm", "audio/mp4"];
  return options.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t)) ?? "";
}

type Surface = "browser" | "window" | "monitor";
const SURFACES: { id: Surface; label: string; hint: string }[] = [
  { id: "browser", label: "This tab", hint: "What you show here on Questhand" },
  { id: "window", label: "A window", hint: "Another app, like slides or a score" },
  { id: "monitor", label: "Your entire screen", hint: "Everything you switch between" },
];

/** Small drawings of the three things you can share. */
function SurfacePicture({ id }: { id: Surface }) {
  const s = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  return (
    <svg viewBox="0 0 72 48" className="h-12 w-[4.5rem]" aria-hidden="true">
      {id === "browser" && (<>
        <rect x="6" y="8" width="60" height="34" rx="4" {...s} />
        <path d="M6 17h60" {...s} />
        <rect x="11" y="10.5" width="16" height="6.5" rx="2" className="fill-bad/15" stroke="none" />
        <path d="M11 17v-4.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2V17" {...s} className="stroke-bad" />
        <rect x="12" y="22" width="48" height="15" rx="2" className="fill-bad/10" stroke="none" />
      </>)}
      {id === "window" && (<>
        <rect x="6" y="6" width="40" height="27" rx="3.5" {...s} className="stroke-ink-3" />
        <rect x="24" y="15" width="42" height="28" rx="3.5" className="fill-white" {...s} />
        <rect x="24" y="15" width="42" height="28" rx="3.5" className="fill-bad/10" stroke="none" />
        <path d="M24 22h42" {...s} />
        <rect x="24" y="15" width="42" height="28" rx="3.5" {...s} className="stroke-bad" />
      </>)}
      {id === "monitor" && (<>
        <rect x="9" y="5" width="54" height="32" rx="3.5" className="fill-bad/10" stroke="none" />
        <rect x="9" y="5" width="54" height="32" rx="3.5" {...s} className="stroke-bad" />
        <path d="M28 44h16M36 37v7" {...s} />
      </>)}
    </svg>
  );
}
/** The time now, in milliseconds (kept outside the component: it only runs in handlers). */
const now = () => performance.now();

type On = { screen: boolean; cam: boolean; mic: boolean };
/** The camera circle, until it's moved: bottom right, a little in from the corner. */
const corner = (aspect: number, r = 0.17): Bubble => ({ x: 1 - (r + 0.045) / aspect, y: 1 - r - 0.045, r });

/**
 * One window records anything: three switches choose what goes in, Screen, Camera and Mic, alone or
 * together. Camera and mic start on. With the screen and the camera both on, you sit in a circle in the
 * bottom-right corner of the screen; drag it anywhere, and pull its little handle to make it bigger or
 * smaller. The screen asks first what to share (this tab, a window, the whole screen); the browser then
 * asks once more in its own words, which no site can restyle. While the screen records, the window folds
 * into a small bar so the page underneath stays usable. After stopping you can trim the take, play it
 * back, then keep it, redo it, or throw it away.
 */
export function MediaCapture({ onKeep, onCancel, label, closer = false, saving = null }: {
  /** `what`: "Video", "Screen recording" or "Recording" (sound only), for the file's name. */
  onKeep: (file: File, what: string, transcript?: string, duration?: number, fps?: number) => void;
  onCancel: () => void; label?: string;
  /** Offer "look closely at gestures": the AI watching the video samples more frames a second. */
  closer?: boolean;
  /** Being saved: how far along (0 to 1), or null when not saving. */
  saving?: number | null;
}) {
  const [on, setOn] = useState<On>({ screen: false, cam: true, mic: true });
  // What the take was made with (the switches can change after).
  const [made, setMade] = useState<On>(on);
  const [close, setClose] = useState(false);
  const [phase, setPhase] = useState<"ready" | "recording" | "review">("ready");
  const [surface, setSurface] = useState<Surface | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(() =>
    typeof navigator !== "undefined" && !navigator.mediaDevices ? "This browser can’t record. Try uploading a file instead." : null,
  );
  const [canScreen] = useState(() => typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia);
  const [secs, setSecs] = useState(0);
  // The take's real length, and the part of it to keep (seconds); trimming: how far along.
  const [dur, setDur] = useState<number | null>(null);
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [trimming, setTrimming] = useState<number | null>(null);
  const take = useRef<HTMLMediaElement | null>(null);
  // Which devices are open (so the preview and Record wait for them).
  const [live, setLive] = useState<On>({ screen: false, cam: false, mic: false });
  const [opening, setOpening] = useState(true);
  const [levels, setLevels] = useState<number[]>(Array(40).fill(0.06));
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const camView = useRef<HTMLVideoElement>(null);
  const screenView = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const camS = useRef<MediaStream | null>(null);
  const micS = useRef<MediaStream | null>(null);
  const dispS = useRef<MediaStream | null>(null);
  const mixed = useRef<{ track: MediaStreamTrack; stop: () => void } | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const meter = useRef<{ ctx: AudioContext; raf: number } | null>(null);
  const t0 = useRef(0);
  // The screen's shape, and where the camera circle sits on it.
  const [aspect, setAspect] = useState(16 / 9);
  const [bubble, setBubble] = useState<Bubble>(() => corner(16 / 9));
  const bubbleRef = useRef(bubble);
  const moved = useRef(false);
  useEffect(() => { bubbleRef.current = bubble; }, [bubble]);
  // Live captions: final phrases plus the one still being heard.
  const [said, setSaid] = useState("");
  const [hearing, setHearing] = useState("");
  const recog = useRef<Recognizer | null>(null);
  const listening = useRef(false);
  const [captions] = useState(() => !!makeRecognizer());
  const phaseRef = useRef(phase);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  function stopMeter() {
    if (!meter.current) return;
    cancelAnimationFrame(meter.current.raf);
    meter.current.ctx.close().catch(() => {});
    meter.current = null;
  }
  /** Shows the microphone's level all the time the window is open, and the clock while recording. */
  function startMeter(s: MediaStream | null) {
    stopMeter();
    if (!s?.getAudioTracks().length) return;
    const ctx = new AudioContext();
    const an = ctx.createAnalyser();
    an.fftSize = 64;
    ctx.createMediaStreamSource(s).connect(an);
    const data = new Uint8Array(an.frequencyBinCount);
    let n = 0;
    const tick = () => {
      an.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
      // About 30 bars a second is plenty, and keeps React from redrawing every frame.
      if (++n % 2 === 0) setLevels((l) => [...l.slice(1), Math.max(0.06, Math.min(1, peak * 2.4))]);
      meter.current!.raf = requestAnimationFrame(tick);
    };
    meter.current = { ctx, raf: requestAnimationFrame(tick) };
  }
  // The clock, while recording.
  useEffect(() => {
    if (phase !== "recording") return;
    const id = setInterval(() => setSecs((now() - t0.current) / 1000), 250);
    return () => clearInterval(id);
  }, [phase]);

  const stopAll = (s: React.RefObject<MediaStream | null>) => { s.current?.getTracks().forEach((t) => t.stop()); s.current = null; };
  function release() {
    listening.current = false;
    recog.current?.stop();
    stopMeter();
    mixed.current?.stop();
    [camS, micS, dispS].forEach(stopAll);
  }
  useEffect(() => () => release(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // The camera and microphone open right away (in one ask), so the preview is live before you press record.
  useEffect(() => {
    let cancelled = false;
    (navigator.mediaDevices ? navigator.mediaDevices.getUserMedia({ audio: true, video: { width: 1280, height: 720, facingMode: "user" } }) : Promise.reject())
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        camS.current = new MediaStream(s.getVideoTracks());
        micS.current = new MediaStream(s.getAudioTracks());
        startMeter(micS.current);
        setLive((l) => ({ ...l, cam: true, mic: true }));
      })
      .catch(() => setError("Couldn’t use the camera or microphone. Check this site’s permissions in the address bar, or turn the camera off and try the mic alone."))
      .finally(() => !cancelled && setOpening(false));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The previews follow whichever streams are open (their elements come and go with the switches).
  useEffect(() => {
    if (camView.current && camView.current.srcObject !== camS.current) camView.current.srcObject = camS.current;
    if (screenView.current && screenView.current.srcObject !== dispS.current) screenView.current.srcObject = dispS.current;
  });

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  /** Turns the camera or the mic on or off. Off stops the device, so its light goes out. */
  async function flip(k: "cam" | "mic") {
    setError(null);
    const ref = k === "cam" ? camS : micS;
    if (on[k]) {
      stopAll(ref);
      if (k === "mic") stopMeter();
      setOn((o) => ({ ...o, [k]: false }));
      setLive((l) => ({ ...l, [k]: false }));
      return;
    }
    setOn((o) => ({ ...o, [k]: true }));
    try {
      const s = await navigator.mediaDevices.getUserMedia(k === "cam" ? { video: { width: 1280, height: 720, facingMode: "user" } } : { audio: true });
      ref.current = s;
      if (k === "mic") startMeter(s);
      setLive((l) => ({ ...l, [k]: true }));
    } catch {
      setOn((o) => ({ ...o, [k]: false }));
      setError(k === "cam" ? "Couldn’t use the camera. Check this site’s camera permission." : "Couldn’t use the microphone. Check this site’s microphone permission.");
    }
  }

  function screenOff() {
    stopAll(dispS);
    setOn((o) => ({ ...o, screen: false }));
    setLive((l) => ({ ...l, screen: false }));
  }
  /** Screen: asked straight from the click, as browsers require. */
  async function share(id: Surface) {
    setPicking(false);
    setError(null);
    setSurface(id);
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30, displaySurface: id }, audio: true,
        // Chrome: "This tab" asks with a small "Share this tab?" instead of the whole picker.
        ...({ preferCurrentTab: id === "browser", selfBrowserSurface: id === "browser" ? "include" : "exclude", surfaceSwitching: "include", systemAudio: "include" } as object),
      } as DisplayMediaStreamOptions);
      dispS.current = display;
      const v = display.getVideoTracks()[0];
      const st = v?.getSettings();
      const a = st?.width && st?.height ? st.width / st.height : 16 / 9;
      setAspect(a);
      if (!moved.current) setBubble((b) => corner(a, b.r));
      // The browser's own "Stop sharing" ends the screen: stop the take there, or just switch the screen off.
      v?.addEventListener("ended", () => {
        if (rec.current?.state === "recording") rec.current.stop();
        else if (phaseRef.current === "ready") screenOff();
      });
      setOn((o) => ({ ...o, screen: true }));
      setLive((l) => ({ ...l, screen: true }));
    } catch {
      setError("Sharing was cancelled. Press Screen again when you’re ready.");
    }
  }

  /** What gets recorded, from what's switched on. */
  function streamToRecord(): MediaStream | null {
    const sv = dispS.current?.getVideoTracks()[0], cv = camS.current?.getVideoTracks()[0];
    const audio = micS.current?.getAudioTracks()[0] ?? dispS.current?.getAudioTracks()[0];
    let picture: MediaStreamTrack | undefined;
    if (on.screen && sv && on.cam && cv) {
      mixed.current = compose(sv, cv, () => bubbleRef.current);
      picture = mixed.current.track;
    } else picture = on.screen ? sv : on.cam ? cv : undefined;
    const tracks = [picture, on.mic || on.screen ? audio : undefined].filter((t): t is MediaStreamTrack => !!t);
    return tracks.length ? new MediaStream(tracks) : null;
  }

  function start() {
    const s = streamToRecord();
    if (!s) return;
    const video = s.getVideoTracks().length > 0;
    const type = pickType(video);
    setMade(on);
    // Kept small so uploads are quick on school Wi-Fi: about 7 MB a minute for 720p video, under 1 MB a minute for audio.
    const r = new MediaRecorder(s, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 64_000, ...(video ? { videoBitsPerSecond: on.screen ? 1_200_000 : 900_000 } : {}) });
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    if (captions && on.mic) {
      setSaid("");
      setHearing("");
      const sr = makeRecognizer();
      if (sr) {
        sr.continuous = true;
        sr.interimResults = true;
        sr.lang = navigator.language || "en-US";
        sr.onresult = (e) => {
          let fin = "";
          let now = "";
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i];
            if (res.isFinal) fin += res[0].transcript;
            else now += res[0].transcript;
          }
          if (fin) setSaid((x) => `${x} ${fin}`.trim());
          setHearing(now);
        };
        // Recognition stops by itself after silences; keep it going while recording.
        sr.onend = () => {
          if (listening.current) try { sr.start(); } catch {}
        };
        sr.onerror = () => {};
        listening.current = true;
        try { sr.start(); } catch {}
        recog.current = sr;
      }
    }
    r.onstop = () => {
      listening.current = false;
      recog.current?.stop();
      setHearing("");
      mixed.current?.stop();
      mixed.current = null;
      const b = new Blob(chunks, { type: r.mimeType || (video ? "video/webm" : "audio/webm") });
      setBlob(b);
      setUrl(URL.createObjectURL(b));
      setDur(null);
      const took = (now() - t0.current) / 1000;
      lengthOf(b).then((d) => (Number.isFinite(d) && d > 0 ? d : took)).catch(() => took).then((d) => { setDur(d); setRange([0, d]); });
      setPhase("review");
      // A finished screen take lets the screen go; the browser's sharing bar disappears.
      if (dispS.current) screenOff();
    };
    t0.current = now();
    setSecs(0);
    r.start(250);
    rec.current = r;
    setPhase("recording");
  }

  const video = !!blob && blob.type.startsWith("video");
  const cut = dur != null && (range[0] > 0.05 || range[1] < dur - 0.05);
  const what = made.screen ? "Screen recording" : made.cam ? "Video" : "Recording";
  async function keep() {
    if (!blob || saving != null || trimming != null) return;
    let file = blob, length = secs;
    // Trimmed: only the kept part is saved.
    if (cut) {
      setTrimming(0);
      take.current?.pause();
      try {
        file = await trimTake(blob, range[0], range[1], setTrimming);
        length = range[1] - range[0];
      } catch {
        toast("Couldn’t trim this take here, so it’s kept whole.", { icon: "x", tone: "bad" });
      }
      setTrimming(null);
    }
    const ext = file.type.includes("mp4") ? (video ? "mp4" : "m4a") : video ? "webm" : "weba";
    const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }).replace(":", "");
    onKeep(new File([file], `${made.screen ? "screen" : made.cam ? "video" : "recording"}-${stamp}.${ext}`, { type: file.type }), what, said.trim() || undefined, Math.round(length), closer && close && made.cam && !made.screen ? 4 : undefined);
  }
  function redo() {
    setBlob(null);
    setDur(null);
    setSecs(0);
    setSaid("");
    setPhase("ready");
  }

  /** Dragging the circle (move), or its handle (size). In shares of the stage, so recording matches the preview. */
  function grab(kind: "move" | "size", e: React.PointerEvent<HTMLElement>) {
    {
      e.preventDefault();
      e.stopPropagation();
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const box = stage.current!.getBoundingClientRect();
      const b0 = bubbleRef.current, x0 = e.clientX, y0 = e.clientY;
      const keepIn = (b: Bubble) => ({ r: b.r, x: Math.max(b.r / aspect, Math.min(1 - b.r / aspect, b.x)), y: Math.max(b.r, Math.min(1 - b.r, b.y)) });
      const move = (ev: PointerEvent) => {
        moved.current = true;
        if (kind === "move") setBubble(keepIn({ ...b0, x: b0.x + (ev.clientX - x0) / box.width, y: b0.y + (ev.clientY - y0) / box.height }));
        else {
          // The handle sits up and to the left of the centre: pulling it outwards makes the circle bigger.
          const cx = box.left + b0.x * box.width, cy = box.top + b0.y * box.height;
          const r = Math.max(0.08, Math.min(0.45, Math.hypot(ev.clientX - cx, ev.clientY - cy) / box.height));
          setBubble(keepIn({ ...b0, r }));
        }
      };
      const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    };
  }

  const mmss = fmtLen(secs);
  const nothing = !on.screen && !on.cam && !on.mic;
  const ready = !nothing && (!on.screen || live.screen) && (!on.cam || live.cam) && (!on.mic || live.mic);
  const recordingWhat = on.screen ? (surface === "browser" ? "this tab" : surface === "window" ? "the window" : "your screen") : "";

  // The screen is being recorded: only a small bar stays, so you can use the page (or the window you shared).
  if (phase === "recording" && made.screen) {
    return createPortal(
      <div role="status" className="pop fixed bottom-5 left-1/2 z-[96] flex -translate-x-1/2 items-center gap-3 rounded-full border border-line bg-white py-1.5 pl-4 pr-1.5 shadow-[0_18px_50px_-18px_rgba(20,20,18,0.45)]">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-bad" />
        <span className="mono w-10 text-[13px] text-ink">{mmss}</span>
        <span className="hidden text-[12.5px] text-ink-3 sm:inline">Recording {recordingWhat}{made.cam ? " and you" : ""}</span>
        <button onClick={() => rec.current?.stop()} className="btn btn-dark press h-8 rounded-full"><span className="h-2.5 w-2.5 rounded-[3px] bg-bad" /> Stop</button>
      </div>,
      document.body,
    );
  }

  return (
    <RecordWindow icon="mic" title="Record" wide locked={phase === "recording" || phase === "review"} onClose={() => { if (rec.current?.state === "recording") rec.current.onstop = null; rec.current?.stop(); onCancel(); }}>
      <div className="min-h-0 overflow-y-auto">
        {/* The picture: what will be recorded, or the take. */}
        <div className="bg-ink">
        {/* Exactly the screen's shape (never letterboxed), so where you put yourself here is where you are in the recording. */}
        <div ref={stage} className="relative mx-auto overflow-hidden bg-ink" style={{ aspectRatio: phase !== "review" && on.screen ? aspect : 16 / 9, width: `min(100%, calc(58vh * ${phase !== "review" && on.screen ? aspect : 16 / 9}))` }}>
          {phase === "review" ? (
            video ? (
              url && <video key="take" ref={(v) => { take.current = v; }} src={url} playsInline onLoadedMetadata={fixLength} onClick={(e) => (e.currentTarget.paused ? e.currentTarget.play().catch(() => {}) : e.currentTarget.pause())} className="h-full w-full cursor-pointer object-contain" />
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#fafaf9]">
                {url && <audio ref={(v) => { take.current = v; }} src={url} preload="auto" onLoadedMetadata={fixLength} className="hidden" />}
                <Icon name="mic" size={26} className="text-ink-3" />
                <span className="mono text-[22px] tabular-nums text-ink-3">{dur != null ? fmtLen(range[1] - range[0]) : mmss}</span>
              </div>
            )
          ) : on.screen ? (
            <>
              <video key="screen" ref={screenView} autoPlay muted playsInline className="h-full w-full object-contain" />
              {!live.screen && <span className="absolute inset-0 flex items-center justify-center text-[13px] text-white/70">Waiting for the screen…</span>}
              {on.cam && (
                <div onPointerDown={(e) => grab("move", e)} title="Drag to move"
                  className="absolute aspect-square cursor-grab touch-none rounded-full shadow-[0_8px_24px_-8px_rgba(0,0,0,0.6)] ring-[3px] ring-white active:cursor-grabbing"
                  style={{ width: `${(bubble.r * 2 * 100) / aspect}%`, left: `${(bubble.x - bubble.r / aspect) * 100}%`, top: `${(bubble.y - bubble.r) * 100}%` }}>
                  <video key="cam-bubble" ref={camView} autoPlay muted playsInline className="h-full w-full -scale-x-100 rounded-full object-cover" />
                  {/* Pull to resize. */}
                  <span onPointerDown={(e) => grab("size", e)} title="Drag to resize" aria-label="Resize"
                    className="absolute left-[14.6%] top-[14.6%] flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-nwse-resize touch-none items-center justify-center rounded-full bg-white text-ink shadow">
                    <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden="true"><path d="M2 5V2h3M10 7v3H7M2 2l8 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                  </span>
                </div>
              )}
            </>
          ) : on.cam ? (
            <>
              <video key="cam" ref={camView} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
              {!live.cam && <span className="absolute inset-0 flex items-center justify-center text-[13px] text-white/70">Opening the camera…</span>}
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-4 bg-[#fafaf9]">
              {on.mic ? (
                <>
                  <div className="flex h-20 w-full max-w-[22rem] items-center gap-[3px]" aria-hidden="true">
                    {levels.map((v, i) => <span key={i} className={`flex-1 rounded-full transition-[height] duration-75 ${phase === "recording" ? "bg-bad/80" : "bg-ink/20"}`} style={{ height: `${v * 100}%` }} />)}
                  </div>
                  <span className="text-[12.5px] text-ink-3">{phase === "recording" ? "" : live.mic ? "Just your voice. The bars move when it hears you." : "Opening the microphone…"}</span>
                </>
              ) : <span className="text-[13px] text-ink-3">Turn on the screen, the camera or the mic to record.</span>}
            </div>
          )}
          {phase === "recording" && (
            <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 font-mono text-[12px] text-white">
              <span className="h-2 w-2 animate-pulse rounded-full bg-bad" /> {mmss}
            </span>
          )}
        </div>
        </div>

        <div className="px-5 pb-5 pt-4">
          {phase !== "review" && (
            <div className="relative flex flex-wrap justify-center gap-2">
              {([["screen", "screen", "Screen"], ["cam", "video", "Camera"], ["mic", "mic", "Mic"]] as const).filter(([k]) => k !== "screen" || canScreen).map(([k, icon, text]) => (
                <button key={k} onClick={() => (k === "screen" ? (on.screen ? screenOff() : setPicking((p) => !p)) : flip(k))} aria-pressed={on[k]} disabled={phase !== "ready"}
                  className={`press inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium transition-colors disabled:opacity-60 ${on[k] ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:border-line-strong"}`}>
                  <Icon name={icon} size={14} />{text}
                  {k === "mic" && on.mic && live.mic && (
                    <span className="flex h-3 items-end gap-[2px]" aria-hidden="true">{levels.slice(-3).map((v, i) => <span key={i} className="w-[2px] rounded-full bg-white/80" style={{ height: `${Math.max(25, v * 100)}%` }} />)}</span>
                  )}
                </button>
              ))}
              {picking && (
                <div className="pop absolute bottom-full left-1/2 z-10 mb-2 w-[min(30rem,100%)] -translate-x-1/2 rounded-xl border border-line bg-white p-2 shadow-[0_16px_40px_-16px_rgba(20,20,18,0.35)]" role="menu" aria-label="What to share">
                  <div className="grid grid-cols-3 gap-1.5">
                    {SURFACES.map((o, i) => (
                      <button key={o.id} role="menuitem" onClick={() => share(o.id)} style={{ "--i": i } as React.CSSProperties}
                        className="rise press flex flex-col items-center gap-1 rounded-lg px-2 pb-2.5 pt-2 text-center hover:bg-lane">
                        <span className="text-ink-2"><SurfacePicture id={o.id} /></span>
                        <span className="text-[12.5px] font-medium text-ink">{o.label}</span>
                        <span className="text-[11px] leading-snug text-ink-3">{o.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          {label && phase === "ready" && <p className="mt-3 text-center text-[12.5px] text-ink-3">{label}</p>}
          {(phase === "ready" || phase === "recording") && (
            <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              <span>{phase === "ready" && <button onClick={onCancel} className="btn btn-quiet press">Cancel</button>}</span>
              {phase === "ready"
                ? <BigButton kind="record" onClick={() => start()} disabled={!!error && !ready || !ready} label={ready ? "Start recording" : "Waiting…"} />
                : <BigButton kind="stop" onClick={() => rec.current?.stop()} label="Stop" />}
              <span className={`justify-self-end text-right text-[12.5px] ${phase === "recording" ? "text-bad" : "text-ink-3"}`}>
                {phase === "recording" ? "Recording" : on.screen && on.cam ? "Drag yourself anywhere" : ""}
              </span>
            </div>
          )}
          {captions && (phase === "recording" ? made.mic : phase === "review" && !!said) && (
            <p className="mt-3 max-h-24 overflow-y-auto rounded-lg bg-[#fafaf9] px-3 py-2 text-[13px] leading-relaxed text-ink-2" aria-live="polite">
              <span className="mr-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-3">{phase === "recording" ? "Live transcript" : "Transcript"}</span>
              {said} <span className="text-ink-3">{hearing}</span>
              {phase === "recording" && !said && !hearing && <span className="text-ink-3">Start speaking…</span>}
            </p>
          )}
          {phase === "review" && url && (
            <div className="space-y-3">
              {blob && dur != null && dur > 0.6 && <div className="pt-1"><TakeStrip blob={blob} media={take} video={video} duration={dur} range={range} onRange={setRange} /></div>}
              {closer && made.cam && !made.screen && (
                <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-[#fafaf9] px-3 py-2 text-[12.5px] text-ink-2">
                  <input type="checkbox" checked={close} onChange={(e) => setClose(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#1b1b1a]" />
                  <span><span className="font-medium text-ink">Look closely at my gestures</span><span className="block text-[11.5px] text-ink-3">The AI analyzes more frames a second, so it catches quick hand movements. Its feedback takes a little longer.</span></span>
                </label>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <span className="mono mr-auto text-[12.5px] text-ink-3">{cut ? <><span className="text-ink">{fmtLen(range[1] - range[0])}</span> of {fmtLen(dur!)}</> : dur != null ? fmtLen(dur) : mmss}</span>
                <button onClick={onCancel} disabled={saving != null || trimming != null} className="btn btn-quiet press">Discard</button>
                <button onClick={redo} disabled={saving != null || trimming != null} className="btn btn-ghost press">Redo</button>
                <button onClick={keep} disabled={saving != null || trimming != null} className="btn btn-dark press"><Icon name="check" size={13} /> {trimming != null ? `Trimming…${trimming > 0 && trimming < 1 ? ` ${Math.round(trimming * 100)}%` : ""}` : saving != null ? `Saving…${saving > 0 && saving < 1 ? ` ${Math.round(saving * 100)}%` : ""}` : cut ? "Keep the trimmed take" : "Keep this take"}</button>
              </div>
            </div>
          )}
          {error && <p className="mt-3 text-center text-[12.5px] text-bad">{error}</p>}
          {!error && opening && phase === "ready" && (
            <p className="mt-3 text-center text-[12.5px] text-ink-3" role="status">Allow the camera and microphone when your browser asks.</p>
          )}
        </div>
      </div>
    </RecordWindow>
  );
}
