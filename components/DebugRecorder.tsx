"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { startLog, stopLog } from "@/lib/debuglog";
import { VERSION } from "@/lib/version";

/**
 * A hidden recorder, for showing what went wrong (with Olive above all): ⌃⌥⇧` (Control, Option, Shift and the key left
 * of 1) opens a small window in the bottom right. Record takes this tab with its sound and your voice (no camera), and
 * a log of everything the page does from that moment (lib/debuglog.ts). Stop asks whether to keep it: kept, the video
 * and the log download to the computer. Nothing goes to the server.
 */
type Phase = "ready" | "asking" | "recording" | "keep";

const isKey = (e: KeyboardEvent) => e.ctrlKey && e.altKey && e.shiftKey && !e.metaKey && e.code === "Backquote";

/** The best the browser records in: MP4 where it can (easiest to open anywhere), WebM otherwise. */
function bestType() {
  for (const t of ["video/mp4;codecs=avc1,opus", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]) if (MediaRecorder.isTypeSupported(t)) return t;
  return "";
}
function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;

export function DebugRecorder() {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("ready");
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const take = useRef<{ video: Blob; log: string; ext: string; at: Date } | null>(null);
  const live = useRef<{ rec: MediaRecorder; streams: MediaStream[]; ac: AudioContext; began: number } | null>(null);
  const phaseRef = useRef(phase);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  // The shortcut: opens and closes the window (not while recording, or while a take waits to be kept).
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!isKey(e)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (phaseRef.current === "ready") setOpen((o) => !o);
      else setOpen(true);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, []);

  // The clock while it records.
  useEffect(() => {
    if (phase !== "recording") return;
    const t = setInterval(() => setSecs((performance.now() - (live.current?.began ?? performance.now())) / 1000), 250);
    return () => clearInterval(t);
  }, [phase]);

  function release() {
    const l = live.current;
    live.current = null;
    l?.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    void l?.ac.close().catch(() => {});
  }
  // Leaving the page while recording: let it all go.
  useEffect(() => () => { if (live.current?.rec.state === "recording") live.current.rec.stop(); release(); stopLog(); }, []);

  async function record() {
    setError(null);
    setPhase("asking");
    let display: MediaStream;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 24, max: 30 }, width: { max: 1920 }, height: { max: 1080 } },
        audio: { suppressLocalAudioPlayback: false } as MediaTrackConstraints,
        ...({ preferCurrentTab: true, selfBrowserSurface: "include", systemAudio: "include" } as object),
      } as DisplayMediaStreamOptions);
    } catch {
      setPhase("ready");
      setError("Sharing was cancelled. Press Record again and choose this tab.");
      return;
    }
    // Your voice too (it's fine without, if the microphone is turned down).
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => null);
    // The tab's sound and your voice, mixed into one track.
    const ac = new AudioContext();
    const mix = ac.createMediaStreamDestination();
    for (const s of [display, mic]) if (s?.getAudioTracks().length) ac.createMediaStreamSource(s).connect(mix);
    const stream = new MediaStream([...display.getVideoTracks(), ...mix.stream.getAudioTracks()]);
    const type = bestType();
    const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 96_000 });
    const parts: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    rec.onstop = () => {
      const log = stopLog(VERSION);
      const at = new Date(Date.now() - (performance.now() - (live.current?.began ?? performance.now())));
      const t = rec.mimeType || type || "video/webm";
      take.current = { video: new Blob(parts, { type: t }), log, ext: t.includes("mp4") ? "mp4" : "webm", at };
      release();
      setOpen(true);
      setPhase("keep");
    };
    // The browser's own "Stop sharing" stops it too.
    display.getVideoTracks()[0]?.addEventListener("ended", () => { if (rec.state === "recording") rec.stop(); });
    live.current = { rec, streams: [display, ...(mic ? [mic] : [])], ac, began: performance.now() };
    startLog();
    rec.start(1000);
    setSecs(0);
    setPhase("recording");
    if (!mic) setError("Your microphone isn’t on: only the site’s sound is recorded.");
  }

  function keep() {
    const t = take.current;
    if (!t) return;
    const d = t.at, p = (n: number) => String(n).padStart(2, "0");
    const name = `questhand-debug-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    save(t.video, `${name}.${t.ext}`);
    // (A moment apart, so the browser takes them as two downloads.)
    setTimeout(() => save(new Blob([t.log], { type: "text/plain" }), `${name}-log.txt`), 500);
    done();
  }
  function done() { take.current = null; setPhase("ready"); setSecs(0); setError(null); setOpen(false); }

  if (!open) return null;
  return createPortal(
    <div data-debug-recorder role="dialog" aria-label="Debug recording"
      className="pop fixed bottom-4 right-4 z-[200] w-[17rem] rounded-2xl border border-line bg-white p-3.5 text-ink shadow-[0_18px_50px_-18px_rgba(20,20,18,0.45)]">
      <div className="mb-2 flex items-center gap-2">
        <span className={`h-2.5 w-2.5 rounded-full ${phase === "recording" ? "animate-pulse bg-bad" : "bg-ink-3"}`} />
        <span className="flex-1 text-[13px] font-semibold">Debug recording</span>
        {(phase === "ready" || phase === "asking") && <button onClick={() => setOpen(false)} aria-label="Close" className="text-ink-3 hover:text-ink">✕</button>}
      </div>
      {phase === "ready" && (
        <>
          <p className="mb-3 text-[12px] leading-snug text-ink-2">This tab with its sound and your voice, and a log of what the page does. Kept on your computer only.</p>
          <button onClick={() => void record()} className="btn press h-9 w-full justify-center rounded-full bg-bad text-white hover:bg-bad/90"><span className="h-2.5 w-2.5 rounded-full bg-white" /> Record</button>
        </>
      )}
      {phase === "asking" && <p className="text-[12px] leading-snug text-ink-2">Choose this tab in the browser’s window, with “Share tab audio” on.</p>}
      {phase === "recording" && (
        <div className="flex items-center gap-3">
          <span className="mono flex-1 text-[15px] tabular-nums">{mmss(secs)}</span>
          <button onClick={() => live.current?.rec.stop()} className="btn btn-dark press h-9 rounded-full px-4"><span className="h-2.5 w-2.5 rounded-[3px] bg-bad" /> Stop</button>
        </div>
      )}
      {phase === "keep" && (
        <>
          <p className="mb-3 text-[12.5px] leading-snug">Keep this recording ({mmss(secs)})? The video and its log go to your Downloads.</p>
          <div className="flex gap-2">
            <button onClick={keep} className="btn btn-dark press h-9 flex-1 justify-center rounded-full">Keep</button>
            <button onClick={done} className="btn btn-ghost press h-9 flex-1 justify-center rounded-full">Discard</button>
          </div>
        </>
      )}
      {error && <p className="mt-2 text-[11.5px] leading-snug text-bad">{error}</p>}
    </div>,
    document.body,
  );
}
