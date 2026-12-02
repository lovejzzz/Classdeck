"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import { BigButton, RecordWindow } from "./RecordWindow";
import { TakeStrip } from "./TakeStrip";
import { lengthOf, trimTake } from "@/lib/trim";
import { toast } from "@/lib/toast";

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

/**
 * Record audio, video or the screen, in a window of its own. Video shows a live, mirrored preview;
 * audio shows the microphone's level before you start, so you know it hears you. The screen starts by
 * choosing what to share (this tab, a window, the whole screen); the browser then asks once more in its
 * own words, which no site can restyle. While the screen records, the window folds into a small bar so
 * the page underneath stays usable. After stopping you can play it back, then keep it, redo it, or throw it away.
 */
export function MediaCapture({ video, screen = false, onKeep, onCancel, label, closer = false, saving = null }: {
  video: boolean; screen?: boolean; onKeep: (file: File, transcript?: string, duration?: number, fps?: number) => void; onCancel: () => void; label?: string;
  /** Offer "look closely at gestures": the AI watching the video samples more frames a second. */
  closer?: boolean;
  /** Being saved: how far along (0 to 1), or null when not saving. */
  saving?: number | null;
}) {
  const [close, setClose] = useState(false);
  const [phase, setPhase] = useState<"choose" | "ready" | "recording" | "review">(screen ? "choose" : "ready");
  const [surface, setSurface] = useState<Surface | null>(null);
  const [error, setError] = useState<string | null>(() =>
    typeof navigator !== "undefined" && !navigator.mediaDevices ? "This browser can’t record. Try uploading a file instead." : null,
  );
  const [secs, setSecs] = useState(0);
  // The take's real length, and the part of it to keep (seconds); trimming: how far along.
  const [dur, setDur] = useState<number | null>(null);
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [trimming, setTrimming] = useState<number | null>(null);
  const take = useRef<HTMLMediaElement | null>(null);
  // The microphone or camera is open. Until then Start waits, and after a few seconds says why.
  const [live, setLive] = useState(false);
  const [slow, setSlow] = useState(false);
  const [levels, setLevels] = useState<number[]>(Array(40).fill(0.06));
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const meter = useRef<{ ctx: AudioContext; raf: number } | null>(null);
  const t0 = useRef(0);
  // Live captions: final phrases plus the one still being heard.
  const [said, setSaid] = useState("");
  const [hearing, setHearing] = useState("");
  const recog = useRef<Recognizer | null>(null);
  const listening = useRef(false);
  const [captions] = useState(() => !!makeRecognizer() && !screen);
  const phaseRef = useRef(phase);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  function stopMeter() {
    if (!meter.current) return;
    cancelAnimationFrame(meter.current.raf);
    meter.current.ctx.close().catch(() => {});
    meter.current = null;
  }
  /** Shows the microphone's level all the time the window is open, and the clock while recording. */
  function startMeter(s: MediaStream) {
    stopMeter();
    if (!s.getAudioTracks().length) return;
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
      if (rec.current?.state === "recording") setSecs((performance.now() - t0.current) / 1000);
      meter.current!.raf = requestAnimationFrame(tick);
    };
    meter.current = { ctx, raf: requestAnimationFrame(tick) };
  }

  function release() {
    listening.current = false;
    recog.current?.stop();
    stopMeter();
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }

  function adopt(s: MediaStream) {
    stream.current = s;
    setLive(true);
    if (preview.current) preview.current.srcObject = s;
    startMeter(s);
    // The browser's own "Stop sharing" ends the screen: stop the take there, or choose again.
    s.getVideoTracks()[0]?.addEventListener("ended", () => {
      if (rec.current?.state === "recording") rec.current.stop();
      else if (phaseRef.current === "ready") { release(); setLive(false); setPhase("choose"); }
    });
  }

  // The camera and microphone open right away, so the preview is live before you press record.
  useEffect(() => {
    if (screen) return;
    let cancelled = false;
    (navigator.mediaDevices ? navigator.mediaDevices.getUserMedia(video ? { audio: true, video: { width: 1280, height: 720, facingMode: "user" } } : { audio: true }) : Promise.reject())
      .then((s) => (cancelled ? s.getTracks().forEach((t) => t.stop()) : adopt(s)))
      .catch(() => setError(video ? "Couldn’t use the camera. Check this site’s camera and microphone permission." : "Couldn’t use the microphone. Check this site’s microphone permission."));
    const wait = setTimeout(() => setSlow(true), 5000);
    return () => { cancelled = true; clearTimeout(wait); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video, screen]);
  useEffect(() => () => release(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // The preview element appears after the stream (the screen's, once it's chosen).
  useEffect(() => {
    if (preview.current && stream.current && preview.current.srcObject !== stream.current) preview.current.srcObject = stream.current;
  });

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  /** Screen: the shared screen plus your microphone, mixed into one stream. Asked straight from the click, as browsers require. */
  async function share(id: Surface) {
    setError(null);
    setSurface(id);
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30, displaySurface: id }, audio: true,
        // Chrome: "This tab" asks with a small "Share this tab?" instead of the whole picker.
        ...({ preferCurrentTab: id === "browser", selfBrowserSurface: id === "browser" ? "include" : "exclude", surfaceSwitching: "include", systemAudio: "include" } as object),
      } as DisplayMediaStreamOptions);
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
      adopt(new MediaStream([...display.getVideoTracks(), ...(mic?.getAudioTracks() ?? display.getAudioTracks())]));
      setPhase("ready");
    } catch {
      setError("Sharing was cancelled. Choose again when you’re ready.");
    }
  }

  function start() {
    const s = stream.current;
    if (!s) return;
    const type = pickType(video);
    // Kept small so uploads are quick on school Wi-Fi: about 7 MB a minute for 720p video, under 1 MB a minute for audio.
    const r = new MediaRecorder(s, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 64_000, ...(video ? { videoBitsPerSecond: screen ? 1_200_000 : 900_000 } : {}) });
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    if (captions) {
      setSaid("");
      setHearing("");
      const sr = makeRecognizer();
      if (sr) {
        sr.continuous = true;
        sr.interimResults = true;
        sr.lang = navigator.language || "en-US";
        sr.onresult = (e) => {
          let fin = "";
          let live = "";
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i];
            if (res.isFinal) fin += res[0].transcript;
            else live += res[0].transcript;
          }
          if (fin) setSaid((x) => `${x} ${fin}`.trim());
          setHearing(live);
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
      const b = new Blob(chunks, { type: r.mimeType || (video ? "video/webm" : "audio/webm") });
      setBlob(b);
      setUrl(URL.createObjectURL(b));
      setDur(null);
      const took = (performance.now() - t0.current) / 1000;
      lengthOf(b).then((d) => (Number.isFinite(d) && d > 0 ? d : took)).catch(() => took).then((d) => { setDur(d); setRange([0, d]); });
      setPhase("review");
      // A finished screen take lets the screen go; the browser's sharing bar disappears.
      if (screen) { release(); setLive(false); }
    };
    t0.current = performance.now();
    setSecs(0);
    r.start(250);
    rec.current = r;
    setPhase("recording");
  }

  const cut = dur != null && (range[0] > 0.05 || range[1] < dur - 0.05);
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
    onKeep(new File([file], `${screen ? "screen" : video ? "video" : "recording"}-${stamp}.${ext}`, { type: file.type }), said.trim() || undefined, Math.round(length), closer && close ? 4 : undefined);
  }
  function redo() {
    setBlob(null);
    setDur(null);
    setSecs(0);
    setSaid("");
    if (screen) { setPhase("choose"); return; }
    setPhase("ready");
  }

  const mmss = `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, "0")}`;
  const title = screen ? "Record your screen" : video ? "Record video" : "Record audio";
  const icon = screen ? "screen" : video ? "video" : "mic";

  // The screen is being recorded: only a small bar stays, so you can use the page (or the window you shared).
  if (screen && phase === "recording") {
    return createPortal(
      <div role="status" className="pop fixed bottom-5 left-1/2 z-[96] flex -translate-x-1/2 items-center gap-3 rounded-full border border-line bg-white py-1.5 pl-4 pr-1.5 shadow-[0_18px_50px_-18px_rgba(20,20,18,0.45)]">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-bad" />
        <span className="mono w-10 text-[13px] text-ink">{mmss}</span>
        <span className="hidden text-[12.5px] text-ink-3 sm:inline">Recording {surface === "browser" ? "this tab" : surface === "window" ? "the window" : "your screen"}</span>
        <button onClick={() => rec.current?.stop()} className="btn btn-dark press h-8 rounded-full"><span className="h-2.5 w-2.5 rounded-[3px] bg-bad" /> Stop</button>
      </div>,
      document.body,
    );
  }

  const bars = (
    <div className="flex h-16 w-full max-w-[20rem] items-center gap-[3px]" aria-hidden="true">
      {levels.map((v, i) => <span key={i} className={`flex-1 rounded-full transition-[height] duration-75 ${phase === "recording" ? "bg-bad/80" : "bg-ink/20"}`} style={{ height: `${v * 100}%` }} />)}
    </div>
  );

  return (
    <RecordWindow icon={icon} title={title} wide={video} locked={phase === "recording" || phase === "review"} onClose={() => { if (rec.current?.state === "recording") rec.current.onstop = null; rec.current?.stop(); onCancel(); }}>
      <div className="min-h-0 overflow-y-auto">
        {phase === "choose" && (
          <div className="p-5">
            <p className="text-[13.5px] text-ink-2">What should the recording show?</p>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
              {SURFACES.map((o, i) => (
                <button key={o.id} onClick={() => share(o.id)} style={{ "--i": i } as React.CSSProperties}
                  className="rise press flex flex-col items-center gap-2 rounded-xl border border-line bg-[#fafaf9] px-3 pb-3.5 pt-4 text-center transition-colors hover:border-line-strong hover:bg-white">
                  <span className="text-ink-2"><SurfacePicture id={o.id} /></span>
                  <span className="text-[13.5px] font-medium text-ink">{o.label}</span>
                  <span className="text-[11.5px] leading-snug text-ink-3">{o.hint}</span>
                </button>
              ))}
            </div>
            <p className="mt-4 text-[12px] leading-relaxed text-ink-3">Your browser asks once more to be sure. Your microphone records too, so you can talk it through.</p>
          </div>
        )}

        {phase !== "choose" && video && (
          <div className="relative aspect-video bg-ink">
            {phase !== "review" ? (
              <video key="live" ref={preview} autoPlay muted playsInline className={`h-full w-full ${screen ? "object-contain" : "-scale-x-100 object-cover"}`} />
            ) : (
              url && <video key="take" ref={(v) => { take.current = v; }} src={url} playsInline onLoadedMetadata={fixLength} onClick={(e) => (e.currentTarget.paused ? e.currentTarget.play().catch(() => {}) : e.currentTarget.pause())} className="h-full w-full cursor-pointer object-contain" />
            )}
            {phase === "recording" && (
              <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 font-mono text-[12px] text-white">
                <span className="h-2 w-2 animate-pulse rounded-full bg-bad" /> {mmss}
              </span>
            )}
            {!live && phase === "ready" && !error && <span className="absolute inset-0 flex items-center justify-center text-[13px] text-white/70">Opening the {screen ? "screen" : "camera"}…</span>}
          </div>
        )}

        {phase !== "choose" && !video && (
          <div className="flex flex-col items-center gap-3 bg-[#fafaf9] px-5 pb-6 pt-7">
            {phase === "review" ? (
              url && <>
                <audio ref={(v) => { take.current = v; }} src={url} preload="auto" onLoadedMetadata={fixLength} className="hidden" />
                <Icon name="mic" size={22} className="text-ink-3" />
                <span className="mono text-[22px] tabular-nums text-ink-3">{dur != null ? fmtLen(range[1] - range[0]) : mmss}</span>
              </>
            ) : (<>
              {bars}
              <span className={`mono text-[22px] tabular-nums ${phase === "recording" ? "text-bad" : "text-ink-3"}`}>{mmss}</span>
            </>)}
          </div>
        )}

        {phase !== "choose" && (
          <div className="px-5 pb-5 pt-4">
            {label && phase === "ready" && <p className="mb-3 text-center text-[12.5px] text-ink-3">{label}</p>}
            {phase === "ready" && !video && !error && <p className="mb-3 text-center text-[12.5px] text-ink-3">{live ? "The bars move when it hears you." : "Opening the microphone…"}</p>}
            {(phase === "ready" || phase === "recording") && (
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                <span>{phase === "ready" && <button onClick={onCancel} className="btn btn-quiet press">Cancel</button>}</span>
                {phase === "ready"
                  ? <BigButton kind="record" onClick={start} disabled={!!error || !live} label={live ? "Start recording" : "Waiting…"} />
                  : <BigButton kind="stop" onClick={() => rec.current?.stop()} label="Stop" />}
                <span className={`justify-self-end text-[12.5px] ${phase === "recording" ? "text-bad" : "text-ink-3"}`}>{phase === "recording" ? (video ? "Recording" : "") : live ? "Press to start" : ""}</span>
              </div>
            )}
            {captions && (phase === "recording" || (phase === "review" && said)) && (
              <p className="mt-3 max-h-24 overflow-y-auto rounded-lg bg-[#fafaf9] px-3 py-2 text-[13px] leading-relaxed text-ink-2" aria-live="polite">
                <span className="mr-1.5 text-[11px] font-medium uppercase tracking-[0.08em] text-ink-3">{phase === "recording" ? "Live transcript" : "Transcript"}</span>
                {said} <span className="text-ink-3">{hearing}</span>
                {phase === "recording" && !said && !hearing && <span className="text-ink-3">Start speaking…</span>}
              </p>
            )}
            {phase === "review" && url && (
              <div className="space-y-3">
                {blob && dur != null && dur > 0.6 && <div className="pt-2"><TakeStrip blob={blob} media={take} video={video} duration={dur} range={range} onRange={setRange} /></div>}
                {closer && (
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
          </div>
        )}
        {error && <p className="px-5 pb-4 text-[12.5px] text-bad">{error}</p>}
        {!error && !live && slow && phase === "ready" && !screen && (
          <p className="px-5 pb-4 text-[12.5px] text-ink-3" role="status">
            Allow the {video ? "camera and microphone" : "microphone"} when your browser asks. If nothing asks, check this site’s permissions in the address bar, or cancel and upload a recording instead.
          </p>
        )}
      </div>
    </RecordWindow>
  );
}
