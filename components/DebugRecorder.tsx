"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { startLog, stopLog } from "@/lib/debuglog";
import { VERSION } from "@/lib/version";
import { canComposeLater, composeTakes, type Bubble } from "@/lib/compose";
import { lengthOf, trimTake } from "@/lib/trim";
import { Selfie } from "./Selfie";
import { TakeStrip } from "./TakeStrip";
import { PICTURES, RETAKES, VideoEditor } from "./VideoEditor";
import { firstEdit, type Edit } from "@/lib/edit";
import { renderEdit } from "@/lib/editExport";
import { warmUp } from "@/lib/camwarm";

/**
 * A hidden recorder, for showing what went wrong (with Olive above all): ⌃⌥⇧` (Control, Option, Shift and the key left
 * of 1) opens a small window in the bottom right. Record takes this tab with its sound and your voice, and a log of
 * everything the page does from that moment (lib/debuglog.ts). With Selfie on, the camera is recorded as a take of its
 * own (as in the card Record tool). After Stop: play it, trim either end, move or resize the selfie, then Keep (the
 * video, with the selfie put in where it was left, and the log download to the computer) or Discard (record again).
 * Nothing goes to the server.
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
/** The selfie's place to start with: bottom left (the recorder's own window sits bottom right). */
const corner = (aspect: number, r = 0.16): Bubble => ({ x: (r + 0.04) / aspect, y: 1 - r - 0.04, r });
const SELFIE_KEY = "qh-debug-selfie";
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;

export function DebugRecorder() {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("ready");
  const [secs, setSecs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // (tab: the site's own sound alone, so the full editor can leave your voice out.)
  const take = useRef<{ video: Blob; cam: Blob | null; tab: Blob | null; log: string; ext: string; at: Date } | null>(null);
  // The full editor: the edit (kept while it's closed), and whether it's open.
  const [edit, setEdit] = useState<Edit | null>(null);
  const [full, setFull] = useState(false);
  const live = useRef<{ rec: MediaRecorder; cam: MediaRecorder | null; streams: MediaStream[]; ac: AudioContext; began: number } | null>(null);
  // Selfie: the camera too, as its own take (only where it can be put in afterwards).
  // (Read when first drawn: the window shows only once its shortcut is pressed, in the browser.)
  const [selfie, setSelfie] = useState(() => typeof window !== "undefined" && canComposeLater() && localStorage.getItem(SELFIE_KEY) === "1");
  // The take, as it's looked at: its files, real length, the part kept, where the selfie sits, and Keep's progress.
  const [urls, setUrls] = useState<{ video: string; cam: string | null } | null>(null);
  const [dur, setDur] = useState<number | null>(null);
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [aspect, setAspect] = useState(16 / 9);
  const [bubble, setBubble] = useState<Bubble>(() => corner(16 / 9));
  const [busy, setBusy] = useState<number | null>(null);
  // The camera as it is now, for the little preview while it records.
  const [camLive, setCamLive] = useState<MediaStream | null>(null);
  const [warming, setWarming] = useState(false);
  const player = useRef<HTMLVideoElement | null>(null);
  const camPlayer = useRef<HTMLVideoElement | null>(null);
  const stage = useRef<HTMLDivElement>(null);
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
    setCamLive(null);
    void l?.ac.close().catch(() => {});
  }
  // Leaving the page while recording: let it all go.
  useEffect(() => () => { if (live.current?.rec.state === "recording") live.current.rec.stop(); if (live.current?.cam?.state === "recording") live.current.cam.stop(); release(); stopLog(); }, []);
  // The selfie take follows the screen's: it plays, pauses and jumps with it.
  useEffect(() => {
    const v = player.current, c = camPlayer.current;
    if (!v || !c) return;
    const sync = () => { if (Math.abs(c.currentTime - v.currentTime) > 0.15) c.currentTime = v.currentTime; };
    const play = () => { sync(); void c.play().catch(() => {}); }, pause = () => { c.pause(); sync(); };
    v.addEventListener("play", play); v.addEventListener("pause", pause); v.addEventListener("seeked", sync); v.addEventListener("timeupdate", sync);
    return () => { v.removeEventListener("play", play); v.removeEventListener("pause", pause); v.removeEventListener("seeked", sync); v.removeEventListener("timeupdate", sync); };
  }, [urls]);

  async function record() {
    setError(null);
    setPhase("asking");
    // The camera is turned on now, while the tab is being chosen, so it has found its light by the time recording starts.
    const camAsk = selfie ? navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" } }).catch(() => null) : Promise.resolve(null);
    let display: MediaStream;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 24, max: 30 }, width: { max: 1920 }, height: { max: 1080 } },
        audio: { suppressLocalAudioPlayback: false } as MediaTrackConstraints,
        ...({ preferCurrentTab: true, selfBrowserSurface: "include", systemAudio: "include" } as object),
      } as DisplayMediaStreamOptions);
    } catch {
      void camAsk.then((c) => c?.getTracks().forEach((t) => t.stop()));
      setPhase("ready");
      setError("Sharing was cancelled. Press Record again and choose this tab.");
      return;
    }
    // Your voice too (it's fine without, if the microphone is turned down), and with Selfie on, the camera.
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => null);
    const cam = await camAsk;
    if (cam) { setWarming(true); await warmUp(cam); setWarming(false); }
    // The tab's sound and your voice, mixed into one track.
    const ac = new AudioContext();
    const mix = ac.createMediaStreamDestination();
    for (const s of [display, mic]) if (s?.getAudioTracks().length) ac.createMediaStreamSource(s).connect(mix);
    const stream = new MediaStream([...display.getVideoTracks(), ...mix.stream.getAudioTracks()]);
    const type = bestType();
    const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 96_000 });
    const parts: Blob[] = [], camParts: Blob[] = [];
    // The camera's take carries the same sound: it sets the pace when the two are put together.
    const camRec = cam ? new MediaRecorder(new MediaStream([...cam.getVideoTracks(), ...mix.stream.getAudioTracks()]), { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 600_000, audioBitsPerSecond: 96_000 }) : null;
    if (camRec) camRec.ondataavailable = (e) => { if (e.data.size) camParts.push(e.data); };
    const camDone = new Promise<void>((ok) => { if (camRec) camRec.onstop = () => ok(); else ok(); });
    // The tab's sound on its own too (when there's a voice to leave out), for the full editor's "Hide all".
    const aType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((x) => MediaRecorder.isTypeSupported(x));
    const tabRec = mic && display.getAudioTracks().length && aType ? new MediaRecorder(new MediaStream(display.getAudioTracks()), { mimeType: aType, audioBitsPerSecond: 96_000 }) : null;
    const tabParts: Blob[] = [];
    if (tabRec) tabRec.ondataavailable = (e) => { if (e.data.size) tabParts.push(e.data); };
    const tabDone = new Promise<void>((ok) => { if (tabRec) tabRec.onstop = () => ok(); else ok(); });
    rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    rec.onstop = async () => {
      if (camRec?.state === "recording") camRec.stop();
      if (tabRec?.state === "recording") tabRec.stop();
      await camDone; await tabDone;
      const log = stopLog(VERSION);
      const took = (performance.now() - (live.current?.began ?? performance.now())) / 1000;
      const at = new Date(Date.now() - took * 1000);
      const t = rec.mimeType || type || "video/webm";
      const video = new Blob(parts, { type: t }), camBlob = camParts.length ? new Blob(camParts, { type: camRec?.mimeType || t }) : null;
      take.current = { video, cam: camBlob, tab: tabParts.length ? new Blob(tabParts, { type: tabRec?.mimeType || aType }) : null, log, ext: t.includes("mp4") ? "mp4" : "webm", at };
      if (process.env.NODE_ENV === "development") (window as { __qhDebugTake?: unknown }).__qhDebugTake = take.current;
      release();
      setUrls({ video: URL.createObjectURL(video), cam: camBlob ? URL.createObjectURL(camBlob) : null });
      setDur(null);
      lengthOf(video).then((d) => (Number.isFinite(d) && d > 0 ? d : took)).catch(() => took).then((d) => { setDur(d); setRange([0, d]); });
      setOpen(true);
      setPhase("keep");
    };
    // The browser's own "Stop sharing" stops it too.
    display.getVideoTracks()[0]?.addEventListener("ended", () => { if (rec.state === "recording") rec.stop(); });
    live.current = { rec, cam: camRec, streams: [display, ...(mic ? [mic] : []), ...(cam ? [cam] : [])], ac, began: performance.now() };
    startLog();
    rec.start(1000);
    camRec?.start(1000);
    tabRec?.start(1000);
    setCamLive(cam);
    setSecs(0);
    setPhase("recording");
    if (!mic) setError("Your microphone isn’t on: only the site’s sound is recorded.");
    else if (selfie && !cam) setError("Your camera isn’t on: recording without the selfie.");
  }

  const cut = dur != null && (range[0] > 0.05 || range[1] < dur - 0.05);
  /** Keep: `made` is the full editor's video, ready; edited and kept from here, the edit is made now. */
  async function keep(made?: Blob) {
    const t = take.current;
    if (!t || busy != null) return;
    player.current?.pause();
    let video = made ?? t.video, ext = made ? (made.type.includes("mp4") ? "mp4" : "webm") : t.ext;
    if (!made && edit) {
      setBusy(0);
      try { video = await renderEdit(edit, { screen: t.video, cam: t.cam, tab: t.tab, pictures: PICTURES, retakes: RETAKES }, setBusy); ext = video.type.includes("mp4") ? "mp4" : "webm"; }
      catch { setError("Couldn’t make the edited video, so the recording is kept as it was."); }
      setBusy(null);
    }
    // The selfie goes in now, where it was left, with the trim; without one, only the trim.
    else if (!made && (t.cam || cut) && dur != null) {
      setBusy(0);
      try {
        video = t.cam ? await composeTakes(t.video, t.cam, bubble, range[0], range[1], setBusy) : await trimTake(t.video, range[0], range[1], setBusy);
        ext = video.type.includes("mp4") ? "mp4" : "webm";
      } catch {
        setError(t.cam ? "Couldn’t put the selfie in here, so the video is kept without it." : "Couldn’t trim it here, so it’s kept whole.");
      }
      setBusy(null);
    }
    const d = t.at, p = (n: number) => String(n).padStart(2, "0");
    const name = `questhand-debug-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    save(video, `${name}.${ext}`);
    // The log keeps its own times (from Record); trimmed, it says where the video starts.
    const log = edit && video !== t.video ? `(The video was edited in the full editor: cut, moved or laid over, so its times differ from this log's.)\n\n${t.log}`
      : cut && video !== t.video ? `(The video was trimmed: it starts at ${mmss(range[0])} of this log and ends at ${mmss(range[1])}.)\n\n${t.log}` : t.log;
    // (A moment apart, so the browser takes them as two downloads.)
    setTimeout(() => save(new Blob([log], { type: "text/plain" }), `${name}-log.txt`), 500);
    reset();
    setOpen(false);
  }
  /** The full editor's video, made: saved with the debug log (when ticked), and the editor stays open. */
  function saveEdited(video: Blob, withLog: boolean) {
    const t = take.current;
    if (!t) return;
    const d = t.at, p = (n: number) => String(n).padStart(2, "0");
    const name = `questhand-debug-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
    save(video, `${name}.${video.type.includes("mp4") ? "mp4" : "webm"}`);
    if (withLog) setTimeout(() => save(new Blob([`(The video was edited in the full editor: cut, moved or laid over, so its times differ from this log's.)\n\n${t.log}`], { type: "text/plain" }), `${name}-log.txt`), 500);
  }
  /** Back to Record (Discard keeps the window open, to record again). */
  function reset() {
    take.current = null;
    if (urls) { URL.revokeObjectURL(urls.video); if (urls.cam) URL.revokeObjectURL(urls.cam); }
    setUrls(null); setDur(null); setPhase("ready"); setSecs(0); setError(null); setEdit(null); setFull(false);
  }
  /** The screen's shape, so the selfie sits on the picture where it will be in the video. */
  function fitTo(v: HTMLVideoElement) {
    if (!v.videoWidth || !v.videoHeight) return;
    const a = v.videoWidth / v.videoHeight;
    if (Math.abs(a - aspect) < 0.005) return;
    setAspect(a);
    setBubble((b) => corner(a, b.r));
  }

  if (!open) return null;
  return createPortal(
    <div data-debug-recorder role="dialog" aria-label="Debug recording"
      className={`pop fixed bottom-4 right-4 z-[200] ${phase === "keep" ? "w-[30rem] max-w-[calc(100vw-2rem)]" : "w-[17rem]"} rounded-2xl border border-line bg-white p-3.5 text-ink shadow-[0_18px_50px_-18px_rgba(20,20,18,0.45)]`}>
      <div className="mb-2 flex items-center gap-2">
        <span className={`h-2.5 w-2.5 rounded-full ${phase === "recording" ? "animate-pulse bg-bad" : "bg-ink-3"}`} />
        <span className="flex-1 text-[13px] font-semibold">Debug recording</span>
        {(phase === "ready" || phase === "asking") && <button onClick={() => setOpen(false)} aria-label="Close" className="text-ink-3 hover:text-ink">✕</button>}
        {/* The full editor: cut it into pieces, add text and pictures, zoom, the selfie's shape. */}
        {phase === "keep" && take.current && dur != null && (
          <button onClick={() => { player.current?.pause(); if (!edit) setEdit(firstEdit(range[0], range[1], dur, bubble)); setFull(true); }} disabled={busy != null}
            title="Open the full editor" aria-label="Open the full editor" className="grid h-7 w-7 place-items-center rounded-lg bg-lane text-ink hover:bg-line">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
          </button>
        )}
      </div>
      {phase === "ready" && (
        <>
          <p className="mb-3 text-[12px] leading-snug text-ink-2">This tab with its sound and your voice, and a log of what the page does. Kept on your computer only.</p>
          {canComposeLater() && (
            <label className="mb-3 flex cursor-pointer items-center gap-2 text-[12.5px]">
              <input type="checkbox" checked={selfie} onChange={(e) => { setSelfie(e.target.checked); localStorage.setItem(SELFIE_KEY, e.target.checked ? "1" : "0"); }} className="h-4 w-4 accent-ink" />
              Selfie too (your camera, in a circle)
            </label>
          )}
          <button onClick={() => void record()} className="btn press h-9 w-full justify-center rounded-full bg-bad text-white hover:bg-bad/90"><span className="h-2.5 w-2.5 rounded-full bg-white" /> Record</button>
        </>
      )}
      {phase === "asking" && <p className="text-[12px] leading-snug text-ink-2">{warming ? "Getting your camera ready…" : "Choose this tab in the browser’s window, with “Share tab audio” on."}</p>}
      {phase === "recording" && (
        <div className="flex items-center gap-3">
          {/* You, as the camera sees you now (put in the video afterwards, where you leave it). */}
          {camLive && <video aria-label="Your camera" muted playsInline autoPlay ref={(el) => { if (el && el.srcObject !== camLive) el.srcObject = camLive; }} className="h-12 w-12 flex-none -scale-x-100 rounded-full bg-ink object-cover ring-2 ring-white shadow-[0_2px_8px_rgba(0,0,0,0.25)]" />}
          <span className="mono flex-1 text-[15px] tabular-nums">{mmss(secs)}</span>
          <button onClick={() => live.current?.rec.stop()} className="btn btn-dark press h-9 rounded-full px-4"><span className="h-2.5 w-2.5 rounded-[3px] bg-bad" /> Stop</button>
        </div>
      )}
      {phase === "keep" && urls && (
        <>
          {/* The take, exactly the screen's shape, so where the selfie sits here is where it is in the video. */}
          <div ref={stage} className="relative mb-2 overflow-hidden rounded-lg bg-ink" style={{ aspectRatio: aspect }}>
            <video ref={player} src={urls.video} playsInline onLoadedMetadata={(e) => fitTo(e.currentTarget)}
              onClick={(e) => (e.currentTarget.paused ? e.currentTarget.play().catch(() => {}) : e.currentTarget.pause())} className="h-full w-full cursor-pointer object-contain" />
            {urls.cam && !edit && (
              <Selfie bubble={bubble} aspect={aspect} stage={stage} onChange={setBubble}>
                <video ref={camPlayer} src={urls.cam} muted playsInline preload="auto" onLoadedData={(e) => { e.currentTarget.currentTime = player.current?.currentTime ?? 0; }} className="h-full w-full -scale-x-100 object-cover" />
              </Selfie>
            )}
          </div>
          {edit
            ? <p className="rounded-lg bg-lane px-3 py-2 text-[12px] text-ink-2">Edited in the full editor. <button onClick={() => setFull(true)} className="font-medium text-[#4b56a8] hover:underline">Open it</button> to see it; Keep makes the edited video.</p>
            : take.current && dur != null && dur > 0.6 && <TakeStrip blob={take.current.video} media={player} video duration={dur} range={range} onRange={setRange} />}
          <div className="mt-2.5 flex items-center gap-2">
            <span className="mono mr-auto text-[12px] text-ink-3">{dur == null ? mmss(secs) : cut ? `${mmss(range[1] - range[0])} of ${mmss(dur)}` : mmss(dur)}</span>
            <button onClick={reset} disabled={busy != null} className="btn btn-ghost press h-9 rounded-full px-4">Discard</button>
            <button onClick={() => void keep()} disabled={busy != null} className="btn btn-dark press h-9 rounded-full px-4">{busy != null ? `Preparing ${Math.round(busy * 100)}%` : "Keep"}</button>
          </div>
        </>
      )}
      {error && <p className="mt-2 text-[11.5px] leading-snug text-bad">{error}</p>}
      {full && edit && take.current && (
        <VideoEditor takes={{ screen: take.current.video, cam: take.current.cam, tab: take.current.tab }} aspect={aspect} edit={edit} onEdit={setEdit}
          onClose={() => setFull(false)} onDiscard={reset} onSave={saveEdited} onDone={() => { reset(); setOpen(false); }} />
      )}
    </div>,
    document.body,
  );
}
