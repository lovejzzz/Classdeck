"use client";

import { useEffect, useRef, useState } from "react";
import { hold } from "@/lib/hold";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";
import { BigButton, RecordWindow } from "./RecordWindow";
import { TakeStrip } from "./TakeStrip";
import { lengthOf, trimTake } from "@/lib/trim";
import { toast } from "@/lib/toast";
import { canComposeLater, compose, composeTakes, selfView as mirrored, type Bubble } from "@/lib/compose";
import { Selfie } from "./Selfie";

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
/** The time now, in milliseconds (kept outside the component: it only runs in handlers). */
const now = () => performance.now();

type On = { screen: boolean; cam: boolean; mic: boolean };

/** Chrome's floating window for a page (Document Picture-in-Picture): stays over every tab and app. */
type FloatApi = { requestWindow(o: { width: number; height: number }): Promise<Window> };
const floatApi = (): FloatApi | null => (typeof window !== "undefined" ? (window as unknown as { documentPictureInPicture?: FloatApi }).documentPictureInPicture ?? null : null);
/** The page's styles, into the floating window (it starts as a blank page). */
function copyStyles(to: Document) {
  for (const sheet of [...document.styleSheets]) {
    try {
      const el = to.createElement("style");
      el.textContent = [...sheet.cssRules].map((r) => r.cssText).join("\n");
      to.head.append(el);
    } catch {
      if (!sheet.href) continue;
      const l = to.createElement("link");
      l.rel = "stylesheet";
      l.href = sheet.href;
      to.head.append(l);
    }
  }
  to.documentElement.className = document.documentElement.className;
  to.body.className = `${document.body.className} m-0 bg-white`;
}
/** The camera circle, until it's moved: bottom right, a little in from the corner. */
const corner = (aspect: number, r = 0.17): Bubble => ({ x: 1 - (r + 0.045) / aspect, y: 1 - r - 0.045, r });

/**
 * One window records anything: three switches choose what goes in, Screen, Camera and Mic, alone or
 * together. Camera and mic start on. Screen opens the browser's own dialog, where you choose a tab, a
 * window or the whole screen. With the screen and the camera both on, you sit in a circle in the
 * bottom-right corner of the screen; drag it anywhere, and near its edge a handle appears to resize it.
 * While recording you see yourself in a small window over everything (hide it, and Show me brings it
 * back); screen and camera are recorded apart and put together when you keep the take, so after
 * recording you can still move and resize yourself. While the screen records, the window folds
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
  // The browser's own "what to share" dialog is open.
  const [asking, setAsking] = useState(false);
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
  const [levels, setLevels] = useState<number[]>(Array(40).fill(0.06));

  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  // Screen and camera together are recorded as two takes, and the selfie is put in when you keep it,
  // so it can still be moved and resized after recording.
  const [camBlob, setCamBlob] = useState<Blob | null>(null);
  const [camUrl, setCamUrl] = useState<string | null>(null);
  const camRec = useRef<MediaRecorder | null>(null);
  const camTake = useRef<HTMLVideoElement | null>(null);
  // While the screen records: you, in a small window that floats over everything, with nothing on it
  // (the browser's video picture-in-picture: no title bar; its edges resize it, and hovering shows the
  // browser's own close button, which hides it).
  const pipVid = useRef<HTMLVideoElement | null>(null);
  const mirror = useRef<{ track: MediaStreamTrack; stop: () => void } | null>(null);
  const [selfView, setSelfView] = useState(false);
  // This take is two (screen, and camera on its own).
  const [separate, setSeparate] = useState(false);
  // Camera or mic blocked: offer to ask again, then explain the address bar if the browser won't ask.
  const [blocked, setBlocked] = useState<"ask" | "settings" | null>(null);
  const camView = useRef<HTMLVideoElement>(null);
  const screenView = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const camS = useRef<MediaStream | null>(null);
  const micS = useRef<MediaStream | null>(null);
  const dispS = useRef<MediaStream | null>(null);
  const mixed = useRef<{ track: MediaStreamTrack; stop: () => void } | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const meter = useRef<{ ctx: AudioContext; raf: number; read: () => number } | null>(null);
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
  // Sharing a tab or a window: the controls float over it, in a small window of their own (the browser takes you to
  // what you shared, away from this page and its Record button).
  const [bar, setBar] = useState<Window | null>(null);
  const barRef = useRef<Window | null>(null);
  function closeBar() { barRef.current?.close(); barRef.current = null; setBar(null); }
  // Back on this page with the take: the floating controls have done their job.
  useEffect(() => {
    if (!bar || phase !== "review") return;
    const back = () => { if (document.visibilityState === "visible" && document.hasFocus()) closeBar(); };
    back();
    window.addEventListener("focus", back);
    document.addEventListener("visibilitychange", back);
    return () => { window.removeEventListener("focus", back); document.removeEventListener("visibilitychange", back); };
  }, [bar, phase]);
  const phaseRef = useRef(phase);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  // Recording, or a take waiting to be kept: the card this is in stays open (a press outside it, or Esc, would end it).
  useEffect(() => (phase === "recording" || phase === "review" ? hold() : undefined), [phase]);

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
    // Read on demand too (the little window of you asks with each frame, even while this tab is hidden).
    const read = () => {
      an.getByteTimeDomainData(data);
      let peak = 0;
      for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
      return Math.min(1, peak * 2.4);
    };
    meter.current = { ctx, raf: requestAnimationFrame(tick), read };
  }
  // The clock, while recording.
  useEffect(() => {
    if (phase !== "recording") return;
    const id = setInterval(() => setSecs((now() - t0.current) / 1000), 250);
    return () => clearInterval(id);
  }, [phase]);

  const stopAll = (s: React.RefObject<MediaStream | null>) => { s.current?.getTracks().forEach((t) => t.stop()); s.current = null; };
  /** Closes the little window of you, if it's open. */
  function hideMe() {
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    mirror.current?.stop();
    mirror.current = null;
    pipVid.current?.remove();
    pipVid.current = null;
  }
  function release() {
    closeBar();
    hideMe();
    if (camRec.current?.state === "recording") camRec.current.stop();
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
      .catch((e) => {
        if ((e as Error)?.name === "NotAllowedError") setBlocked("ask");
        else setError("Couldn’t find a camera or microphone. Turn the camera off to record your voice alone.");
      })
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
  useEffect(() => () => {
    if (camUrl) URL.revokeObjectURL(camUrl);
  }, [camUrl]);

  // After recording, the selfie take plays along with the screen take.
  useEffect(() => {
    const m = take.current, c = camTake.current;
    if (phase !== "review" || !camUrl || !m || !c) return;
    const follow = () => {
      if (Math.abs(c.currentTime - m.currentTime) > 0.12) c.currentTime = m.currentTime;
      if (m.paused && !c.paused) c.pause();
      if (!m.paused && c.paused) c.play().catch(() => {});
    };
    const evs = ["play", "pause", "seeked", "timeupdate"];
    evs.forEach((e) => m.addEventListener(e, follow));
    return () => evs.forEach((e) => m.removeEventListener(e, follow));
  }, [phase, camUrl, url]);

  /** Asks again for the camera and mic that were blocked. If the browser won't ask any more, explain where to allow them. */
  async function askAgain() {
    const want = { audio: on.mic, video: on.cam ? { width: 1280, height: 720, facingMode: "user" } : false };
    try {
      const s = await navigator.mediaDevices.getUserMedia(want);
      if (on.cam) camS.current = new MediaStream(s.getVideoTracks());
      if (on.mic) { micS.current = new MediaStream(s.getAudioTracks()); startMeter(micS.current); }
      setLive((l) => ({ ...l, cam: on.cam, mic: on.mic }));
      setBlocked(null);
    } catch {
      setBlocked("settings");
    }
  }

  /** Turns the camera or the mic on or off. Off stops the device, so its light goes out. */
  async function flip(k: "cam" | "mic") {
    setError(null);
    const ref = k === "cam" ? camS : micS;
    if (on[k]) {
      stopAll(ref);
      if (k === "mic") stopMeter();
      setOn((o) => ({ ...o, [k]: false }));
      setLive((l) => ({ ...l, [k]: false }));
      if (blocked && !(k === "cam" ? on.mic && !live.mic : on.cam && !live.cam)) setBlocked(null);
      return;
    }
    setOn((o) => ({ ...o, [k]: true }));
    try {
      const s = await navigator.mediaDevices.getUserMedia(k === "cam" ? { video: { width: 1280, height: 720, facingMode: "user" } } : { audio: true });
      ref.current = s;
      if (k === "mic") startMeter(s);
      setLive((l) => ({ ...l, [k]: true }));
    } catch (e) {
      if ((e as Error)?.name === "NotAllowedError") setBlocked("ask");
      else { setOn((o) => ({ ...o, [k]: false })); setError(k === "cam" ? "Couldn’t find a camera." : "Couldn’t find a microphone."); }
    }
  }

  function screenOff(keepBar = false) {
    if (!keepBar) closeBar();
    stopAll(dispS);
    setOn((o) => ({ ...o, screen: false }));
    setLive((l) => ({ ...l, screen: false }));
  }
  /**
   * Screen: the browser's own dialog is where you choose a tab, a window or the whole screen (one
   * chooser, not ours and then the browser's). Asked straight from the click, as browsers require.
   */
  async function share() {
    setError(null);
    setAsking(true);
    // Asked for together, from the same click (as browsers require): what to share, and the floating controls.
    const Ctl = (window as unknown as { CaptureController?: new () => { setFocusBehavior(b: string): void } }).CaptureController;
    let ctl = Ctl ? new Ctl() : undefined;
    const ask = () => navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 }, audio: true,
      ...({ selfBrowserSurface: "include", surfaceSwitching: "include", systemAudio: "include" } as object),
      ...(ctl ? { controller: ctl } : {}),
    } as DisplayMediaStreamOptions);
    const askedAt = now();
    const asked = ask();
    const api = floatApi();
    const floating = !barRef.current && api
      // Square: you on top (when the camera is on), the buttons under you.
      // A moment after the chooser: opened at the same time, the floating window takes the focus from this tab, and the
      // browser then turns the request down (or shows its chooser in the floating window, and stays on this tab after).
      ? new Promise((r) => setTimeout(r, 600)).then(() => api.requestWindow(on.cam ? { width: 260, height: 330 } : { width: 260, height: 150 })).then((w) => {
          copyStyles(w.document);
          w.document.title = "Recording";
          w.addEventListener("pagehide", () => { if (barRef.current === w) { barRef.current = null; setBar(null); } });
          barRef.current = w;
          setBar(w);
          return w;
        }).catch(() => null)
      : Promise.resolve(barRef.current);
    try {
      // Turned down at once, faster than anyone could press Cancel: the browser's chooser and the floating window
      // opening together can do that (the second time). Ask once more, with the floating window already open.
      const display = await asked.catch(async (e) => {
        if (now() - askedAt > 900) throw e;
        await floating;
        ctl = Ctl ? new Ctl() : undefined;
        return ask();
      });
      dispS.current = display;
      const v = display.getVideoTracks()[0];
      const st = v?.getSettings();
      // What was chosen: a tab, a window or the whole screen (for the bar's words, and whether you can float over it).
      const chosen = ((st as { displaySurface?: Surface } | undefined)?.displaySurface) ?? "monitor";
      setSurface(chosen);
      const win = await floating;
      // The whole screen would record the floating controls too: they stay on this page. Without them (a browser with
      // no floating window), you stay here, where Record is, instead of being taken to what you shared.
      if (chosen === "monitor") closeBar();
      // With the floating controls: over to what you shared (said outright, as the browser doesn't always go by itself,
      // such as when it had to be asked a second time).
      else try { ctl?.setFocusBehavior(win ? "focus-captured-surface" : "no-focus-change"); } catch { /* too late, or not a tab or window */ }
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
      void floating.then(() => closeBar());
      setError("Sharing was cancelled. Press Screen again when you’re ready.");
    } finally {
      setAsking(false);
    }
  }

  /** What gets recorded, from what's switched on. */
  function streamToRecord(): MediaStream | null {
    const sv = dispS.current?.getVideoTracks()[0], cv = camS.current?.getVideoTracks()[0];
    const audio = micS.current?.getAudioTracks()[0] ?? dispS.current?.getAudioTracks()[0];
    let picture: MediaStreamTrack | undefined;
    if (on.screen && sv && on.cam && cv && canComposeLater()) picture = sv;
    else if (on.screen && sv && on.cam && cv) {
      mixed.current = compose(sv, cv, () => bubbleRef.current);
      picture = mixed.current.track;
    } else if (!picture) picture = on.screen ? sv : on.cam ? cv : undefined;
    const tracks = [picture, on.mic || on.screen ? audio : undefined].filter((t): t is MediaStreamTrack => !!t);
    return tracks.length ? new MediaStream(tracks) : null;
  }

  /** You, in a little window over everything, while the screen records. Opened straight from a click, as browsers require. */
  function showMe() {
    const cam = camS.current?.getVideoTracks()[0];
    if (!cam || !document.pictureInPictureEnabled) return;
    let v = pipVid.current;
    if (!v) {
      v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.setAttribute("aria-hidden", "true");
      v.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none";
      document.body.append(v);
      pipVid.current = v;
      mirror.current = mirrored(cam, () => ({ level: micS.current?.getAudioTracks().some((t) => t.readyState === "live") ? meter.current?.read() ?? 0 : null }));
      v.srcObject = new MediaStream([mirror.current?.track ?? cam]);
      v.addEventListener("enterpictureinpicture", () => setSelfView(true));
      v.addEventListener("leavepictureinpicture", () => setSelfView(false));
    }
    const el = v;
    const open = () => el.requestPictureInPicture().catch(() => setSelfView(false));
    el.play().catch(() => {});
    if (el.readyState >= 1) open();
    else el.addEventListener("loadedmetadata", open, { once: true });
  }
  const canShowMe = typeof document !== "undefined" && !!document.pictureInPictureEnabled;

  function start() {
    const s = streamToRecord();
    if (!s) return;
    // Screen and camera: the camera is its own take, and you can see yourself floating over everything
    // (not over the entire screen, where that little window would be recorded too).
    const two = on.screen && on.cam && canComposeLater() && !!camS.current;
    setSeparate(two);
    if (two && surface !== "monitor" && !barRef.current) showMe();
    if (two) {
      const ct = pickType(true);
      // The voice goes with the camera take too: that take sets the pace when the two are put together.
      const cr = new MediaRecorder(new MediaStream([...camS.current!.getVideoTracks(), ...(on.mic ? micS.current?.getAudioTracks() ?? [] : [])]), { ...(ct ? { mimeType: ct } : {}), audioBitsPerSecond: 64_000, videoBitsPerSecond: 600_000 });
      const cc: Blob[] = [];
      cr.ondataavailable = (e) => e.data.size && cc.push(e.data);
      cr.onstop = () => {
        const b = new Blob(cc, { type: cr.mimeType || "video/webm" });
        setCamBlob(b);
        setCamUrl(URL.createObjectURL(b));
      };
      cr.start(250);
      camRec.current = cr;
    } else { setCamBlob(null); setCamUrl(null); camRec.current = null; }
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
      if (camRec.current?.state === "recording") camRec.current.stop();
      hideMe();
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
      // A finished screen take lets the screen go; the browser's sharing bar disappears. The floating controls stay,
      // to say the take is waiting here (they close when you come back to this page).
      if (dispS.current) screenOff(true);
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
  // Camera only (no screen): you see yourself mirrored, and that's how it's saved.
  const selfie = video && made.cam && !made.screen && dur != null;
  async function keep() {
    if (!blob || saving != null || trimming != null) return;
    let file = blob, length = secs;
    // Screen and camera: the selfie goes in now, where it was left, along with the trim.
    if (camBlob && dur != null) {
      setTrimming(0);
      take.current?.pause();
      try {
        file = await composeTakes(blob, camBlob, bubble, range[0], range[1], setTrimming);
        length = range[1] - range[0];
      } catch {
        toast("Couldn’t put your camera into this recording here, so it’s kept without it.", { icon: "x", tone: "bad" });
      }
      setTrimming(null);
    } else if (cut || selfie) {
      // A camera take is saved mirrored, as you saw yourself while recording.
      setTrimming(0);
      take.current?.pause();
      try {
        file = await trimTake(blob, range[0], range[1], setTrimming, selfie);
        length = range[1] - range[0];
      } catch {
        toast(cut ? "Couldn’t trim this take here, so it’s kept whole." : "Couldn’t prepare this take here, so it’s kept as the camera saw it.", { icon: "x", tone: "bad" });
      }
      setTrimming(null);
    }
    const ext = file.type.includes("mp4") ? (video ? "mp4" : "m4a") : video ? "webm" : "weba";
    const stamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }).replace(":", "");
    onKeep(new File([file], `${made.screen ? "screen" : made.cam ? "video" : "recording"}-${stamp}.${ext}`, { type: file.type }), what, said.trim() || undefined, Math.round(length), closer && close && made.cam && !made.screen ? 4 : undefined);
  }
  function redo() {
    setBlob(null);
    setCamBlob(null);
    setCamUrl(null);
    setDur(null);
    setSecs(0);
    setSaid("");
    setPhase("ready");
  }

  /**
   * The picture's real shape, from the video itself (what the browser reports when sharing can differ from
   * the frames it sends). The stage takes exactly this shape, with no black bands, so where you put
   * yourself on it is where you are in the recording.
   */
  function fitTo(v: HTMLVideoElement) {
    if (!v.videoWidth || !v.videoHeight) return;
    const a = v.videoWidth / v.videoHeight;
    if (Math.abs(a - aspect) < 0.005) return;
    setAspect(a);
    setBubble((b) => (moved.current ? { r: b.r, x: Math.max(b.r / a, Math.min(1 - b.r / a, b.x)), y: Math.max(b.r, Math.min(1 - b.r, b.y)) } : corner(a, b.r)));
  }

  const mmss = fmtLen(secs);
  const nothing = !on.screen && !on.cam && !on.mic;
  const ready = !nothing && (!on.screen || live.screen) && (!on.cam || live.cam) && (!on.mic || live.mic);
  const recordingWhat = on.screen ? (surface === "browser" ? "this tab" : surface === "window" ? "the window" : "your screen") : "";

  // The floating controls (sharing a tab or a window), in their own small window over everything.
  const floatingBar = bar ? createPortal(
    <div className="flex h-screen flex-col items-center justify-center gap-3 px-4 py-4 text-center text-ink">
      {on.cam && live.cam && phase !== "review" && <FloatCam get={() => camS.current} />}
      {phase === "recording" ? (
        <div className="flex w-full items-center justify-center gap-3">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-bad" /><span className="mono text-[15px] tabular-nums">{mmss}</span></span>
          <button onClick={() => rec.current?.stop()} className="btn btn-dark press h-9 rounded-full px-4"><span className="h-2.5 w-2.5 rounded-[3px] bg-bad" /> Stop</button>
        </div>
      ) : phase === "review" ? (
        <>
          <span className="text-[13px] leading-snug">Recorded <span className="mono">{fmtLen(dur ?? secs)}</span>. It’s waiting in Questhand for you to keep.</span>
          <button onClick={() => { window.focus(); closeBar(); }} className="btn btn-dark press h-9 rounded-full px-4">Back to Questhand</button>
        </>
      ) : asking || !live.screen ? (
        <span className="text-[12.5px] leading-snug text-ink-2">Choose what to share in the browser’s window.</span>
      ) : (
        <div className="flex w-full items-center justify-center gap-2">
          <button onClick={() => start()} disabled={!ready} className="btn press h-9 rounded-full bg-bad px-4 text-white hover:bg-bad/90 disabled:opacity-50"><span className="h-2.5 w-2.5 rounded-full bg-white" /> Record</button>
          <button onClick={() => screenOff()} className="btn btn-ghost press h-9 rounded-full px-4">Cancel</button>
        </div>
      )}
    </div>,
    bar.document.body,
  ) : null;

  // The screen is being recorded: only a small bar stays, so you can use the page (or the window you shared).
  if (phase === "recording" && made.screen) {
    return <>{floatingBar}{createPortal(
      <div role="status" className="pop fixed bottom-5 left-1/2 z-[96] flex -translate-x-1/2 items-center gap-3 rounded-full border border-line bg-white py-1.5 pl-4 pr-1.5 shadow-[0_18px_50px_-18px_rgba(20,20,18,0.45)]">
        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-bad" />
        <span className="mono w-10 text-[13px] text-ink">{mmss}</span>
        <span className="hidden text-[12.5px] text-ink-3 sm:inline">Recording {recordingWhat}{made.cam ? " and you" : ""}</span>
        {separate && canShowMe && surface !== "monitor" && !selfView && (
          <button onClick={showMe} className="btn btn-ghost press h-8 rounded-full"><Icon name="video" size={13} /> Show me</button>
        )}
        <button onClick={() => rec.current?.stop()} className="btn btn-dark press h-8 rounded-full"><span className="h-2.5 w-2.5 rounded-[3px] bg-bad" /> Stop</button>
      </div>,
      document.body,
    )}</>;
  }

  return (
    <RecordWindow icon="mic" title="Record" wide locked={phase === "recording" || phase === "review"} onClose={() => { if (rec.current?.state === "recording") rec.current.onstop = null; rec.current?.stop(); onCancel(); }}>
      {floatingBar}
      <div className="min-h-0 overflow-y-auto">
        {/* The picture: what will be recorded, or the take. */}
        <div className="bg-ink">
        {/* Exactly the screen's shape (never letterboxed), so where you put yourself here is where you are in the recording. */}
        <div ref={stage} className="relative mx-auto overflow-hidden bg-ink" style={{ aspectRatio: (phase !== "review" && on.screen) || (phase === "review" && camUrl) ? aspect : 16 / 9, width: `min(100%, calc(58vh * ${(phase !== "review" && on.screen) || (phase === "review" && camUrl) ? aspect : 16 / 9}))` }}>
          {phase === "review" ? (
            video ? (
              <>
                {url && <video key="take" ref={(v) => { take.current = v; }} src={url} playsInline onLoadedMetadata={(e) => { if (camUrl) fitTo(e.currentTarget); fixLength(e); }} onClick={(e) => (e.currentTarget.paused ? e.currentTarget.play().catch(() => {}) : e.currentTarget.pause())} className={`h-full w-full cursor-pointer object-contain ${made.cam && !made.screen ? "-scale-x-100" : ""}`} />}
                {camUrl && (
                  <Selfie bubble={bubble} aspect={aspect} stage={stage} onChange={setBubble}>
                    <video key="cam-take" ref={(v) => { camTake.current = v; }} src={camUrl} muted playsInline onLoadedMetadata={fixLength} className="h-full w-full -scale-x-100 object-cover" />
                  </Selfie>
                )}
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#fafaf9]">
                {url && <audio ref={(v) => { take.current = v; }} src={url} preload="auto" onLoadedMetadata={fixLength} className="hidden" />}
                <Icon name="mic" size={26} className="text-ink-3" />
                <span className="mono text-[22px] tabular-nums text-ink-3">{dur != null ? fmtLen(range[1] - range[0]) : mmss}</span>
              </div>
            )
          ) : on.screen ? (
            <>
              <video key="screen" ref={screenView} autoPlay muted playsInline onLoadedMetadata={(e) => fitTo(e.currentTarget)} onResize={(e) => fitTo(e.currentTarget)} className="h-full w-full object-contain" />
              {!live.screen && <span className="absolute inset-0 flex items-center justify-center text-[13px] text-white/70">Waiting for the screen…</span>}
              {on.cam && (
                <Selfie bubble={bubble} aspect={aspect} stage={stage} onChange={(b) => { moved.current = true; setBubble(b); }}>
                  <video key="cam-bubble" ref={camView} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
                </Selfie>
              )}
            </>
          ) : on.cam ? (
            <>
              <video key="cam" ref={camView} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
              {!live.cam && !blocked && <span className="absolute inset-0 flex items-center justify-center text-[13px] text-white/70">Opening the camera…</span>}
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-4 bg-[#fafaf9]">
              {on.mic ? (
                <>
                  <div className="flex h-20 w-full max-w-[22rem] items-center gap-[3px]" aria-hidden="true">
                    {levels.map((v, i) => <span key={i} className={`flex-1 rounded-full transition-[height] duration-75 ${phase === "recording" ? "bg-bad/80" : "bg-ink/20"}`} style={{ height: `${v * 100}%` }} />)}
                  </div>
                  <span className="text-[12.5px] text-ink-3">{phase === "recording" ? "" : live.mic ? "Just your voice. The bars move when it hears you." : blocked ? "" : "Opening the microphone…"}</span>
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
                <button key={k} onClick={() => (k === "screen" ? (on.screen ? screenOff() : share()) : flip(k))} aria-pressed={on[k]} disabled={phase !== "ready"}
                  className={`press inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium transition-colors disabled:opacity-60 ${on[k] ? "border-ink bg-ink text-white" : "border-line bg-white text-ink-2 hover:border-line-strong"}`}>
                  <Icon name={icon} size={14} />{text}
                  {k === "mic" && on.mic && live.mic && (
                    <span className="flex h-3 items-end gap-[2px]" aria-hidden="true">{levels.slice(-3).map((v, i) => <span key={i} className="w-[2px] rounded-full bg-white/80" style={{ height: `${Math.max(25, v * 100)}%` }} />)}</span>
                  )}
                </button>
              ))}
            </div>
          )}
          {phase === "ready" && (asking || live.screen) && (
            <p className="mt-3 text-center text-[12.5px] text-ink-2" role="status">
              {asking ? "Your browser is asking what to share ↑" : `Sharing ${surface === "browser" ? "a tab" : surface === "window" ? "a window" : "your screen"}. Press record when you’re ready.`}
            </p>
          )}
          {label && phase === "ready" && <p className="mt-3 text-center text-[12.5px] text-ink-3">{label}</p>}
          {(phase === "ready" || phase === "recording") && (
            <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              <span>{phase === "ready" && <button onClick={onCancel} className="btn btn-quiet press">Cancel</button>}</span>
              {phase === "ready"
                ? <BigButton kind="record" onClick={() => start()} disabled={!!error && !ready || !ready} label={ready ? "Start recording" : "Waiting…"} />
                : <BigButton kind="stop" onClick={() => rec.current?.stop()} label="Stop" />}
              <span className={`justify-self-end text-right text-[12.5px] ${phase === "recording" ? "text-bad" : "text-ink-3"}`}>
                {phase === "recording" ? "Recording" : ""}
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
              {blob && dur != null && dur > 0.6 && <div className="pt-1"><TakeStrip blob={blob} media={take} video={video} mirror={made.cam && !made.screen} duration={dur} range={range} onRange={setRange} /></div>}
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
                <button onClick={keep} disabled={saving != null || trimming != null} className="btn btn-dark press"><Icon name="check" size={13} /> {trimming != null ? `${camBlob || selfie || !cut ? "Preparing" : "Trimming"}…${trimming > 0 && trimming < 1 ? ` ${Math.round(trimming * 100)}%` : ""}` : saving != null ? `Saving…${saving > 0 && saving < 1 ? ` ${Math.round(saving * 100)}%` : ""}` : cut ? "Keep the trimmed take" : "Keep this take"}</button>
              </div>
            </div>
          )}
          {error && <p className="mt-3 text-center text-[12.5px] text-bad">{error}</p>}
          {blocked && phase === "ready" && (
            <div className="mt-3 flex flex-col items-center gap-2 text-center" role="alert">
              {blocked === "ask" ? (
                <>
                  <p className="text-[12.5px] text-ink-2">The {on.cam && on.mic ? "camera and microphone are" : on.cam ? "camera is" : "microphone is"} blocked.</p>
                  <button onClick={askAgain} className="btn btn-dark press">Allow {on.cam && on.mic ? "camera and mic" : on.cam ? "camera" : "mic"}</button>
                </>
              ) : (
                <p className="max-w-[26rem] text-[12.5px] text-ink-2">Your browser is blocking them. Click the camera icon at the right end of the address bar, choose <b>Allow</b>, then <button onClick={askAgain} className="underline underline-offset-2">try again</button>.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </RecordWindow>
  );
}

/** You, small and round, in the floating controls (as the camera sees you, mirrored like a mirror). */
function FloatCam({ get }: { get: () => MediaStream | null }) {
  const v = useRef<HTMLVideoElement>(null);
  useEffect(() => { const stream = get(); if (v.current && stream && v.current.srcObject !== stream) { v.current.srcObject = stream; v.current.play().catch(() => {}); } });
  return <video ref={v} muted playsInline autoPlay aria-hidden="true" className="aspect-square h-[min(200px,calc(100vh-110px))] max-w-full flex-none -scale-x-100 rounded-full bg-ink object-cover" />;
}
