"use client";
// Talking out loud with an assistant (app/api/assistants/voice): the microphone and the voice go straight between this
// page and OpenAI (WebRTC). When the voice hands a request on, the words heard since the last one are sent to the
// assistant as if typed (say), and what it answers is given back to the voice to tell, in a few spoken words.
import { useEffect, useRef, useState } from "react";
import type { Assistant } from "@/lib/assistants";
import { toast } from "@/lib/toast";
import { Icon } from "../Icon";

type Event = { type: string; delta?: string; delegation?: { id: string }; reason?: string; error?: { message?: string } };

/** An answer as words to say: no Markdown, links, code or tables; short enough for one spoken result. */
export function speakable(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " (some code, on the screen) ")
    .replace(/^\|.*\|$/gm, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\{:[^}]*\}|\{(?:center|right|justify)\}/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_`#>~]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1400);
}

export function useVoice(a: Assistant, opts: { working: boolean; say: (words: string) => Promise<boolean> }) {
  const [on, setOn] = useState<"off" | "starting" | "on">("off");
  const [caption, setCaption] = useState<{ who: "me" | "ai"; text: string } | null>(null);
  const pc = useRef<RTCPeerConnection | null>(null);
  const dc = useRef<RTCDataChannel | null>(null);
  const mic = useRef<MediaStream | null>(null);
  const out = useRef<HTMLAudioElement | null>(null);
  const heard = useRef("");
  // A request handed on and not yet answered: which, and how long the conversation was when it was asked.
  const waiting = useRef<{ id: string; lines: number } | null>(null);
  // The latest of these, for the connection's own events (which outlive any one render).
  const said = useRef(opts.say), busy = useRef(opts.working), lines = useRef(a.chat.length);
  useEffect(() => { said.current = opts.say; busy.current = opts.working; lines.current = a.chat.length; });

  const send = (e: object) => { if (dc.current?.readyState === "open") dc.current.send(JSON.stringify(e)); };
  const tell = (id: string | null, content: string) => send({ type: "session.commentary.append", delegation_id: id, content });

  function cleanup() {
    mic.current?.getTracks().forEach((t) => t.stop());
    pc.current?.close();
    if (out.current) { out.current.srcObject = null; out.current.remove(); }
    pc.current = dc.current = mic.current = out.current = null;
    waiting.current = null; heard.current = "";
    setOn("off"); setCaption(null);
  }

  async function handOn(id: string) {
    // The last words of the request can arrive just after the voice decides to hand it on.
    await new Promise((r) => setTimeout(r, 700));
    const words = heard.current.trim();
    heard.current = "";
    if (!words) return tell(id, "Nothing was heard to pass on: ask the teacher to say it again.");
    if (busy.current) return tell(id, `${a.name} is still working on the last request: say it will be done in a moment.`);
    waiting.current = { id, lines: lines.current + 1 };
    if (!(await said.current(words))) { waiting.current = null; tell(id, "That couldn't be passed on just now: say so, and that it can be typed instead."); }
  }

  async function start() {
    if (on !== "off") return;
    setOn("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      mic.current = stream;
      const peer = new RTCPeerConnection();
      pc.current = peer;
      const audio = document.createElement("audio");
      audio.autoplay = true;
      out.current = audio;
      peer.ontrack = (e) => { audio.srcObject = e.streams[0]; };
      stream.getTracks().forEach((t) => peer.addTrack(t, stream));
      const ch = peer.createDataChannel("oai-events");
      dc.current = ch;
      ch.onmessage = (m) => {
        let e: Event;
        try { e = JSON.parse(m.data); } catch { return; }
        if (e.type === "session.started") setOn("on");
        else if (e.type === "session.input_transcript.delta" && e.delta) { heard.current += e.delta; setCaption((c) => ({ who: "me", text: (c?.who === "me" ? c.text : "") + e.delta })); }
        else if (e.type === "session.output_transcript.delta" && e.delta) setCaption((c) => ({ who: "ai", text: ((c?.who === "ai" ? c.text : "") + e.delta).slice(-240) }));
        else if (e.type === "session.delegation.created" && e.delegation) void handOn(e.delegation.id);
        else if (e.type === "session.closed") cleanup();
        else if (e.type === "error") console.warn("[voice]", e.error?.message ?? e);
      };
      peer.onconnectionstatechange = () => { if (peer.connectionState === "failed") { toast("The voice connection dropped", { icon: "x", tone: "bad" }); cleanup(); } };
      await peer.setLocalDescription(await peer.createOffer());
      // The whole offer, with its network candidates (a moment at most).
      await new Promise<void>((done) => { if (peer.iceGatheringState === "complete") return done(); const t = setTimeout(done, 2500); peer.addEventListener("icegatheringstatechange", () => { if (peer.iceGatheringState === "complete") { clearTimeout(t); done(); } }); });
      const r = await fetch("/api/assistants/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id, sdp: peer.localDescription?.sdp }) }).then((x) => x.json()).catch(() => ({ ok: false }));
      if (!r.ok) { toast(r.error ?? "The voice couldn’t start", { icon: "x", tone: "bad" }); return cleanup(); }
      await peer.setRemoteDescription({ type: "answer", sdp: r.sdp });
    } catch (err) {
      toast(err instanceof DOMException && err.name === "NotAllowedError" ? "Allow the microphone to talk out loud" : "The voice couldn’t start", { icon: "x", tone: "bad" });
      cleanup();
    }
  }

  /** Hang up: the session is closed (so it stops costing), then the connection. */
  function stop() {
    if (dc.current?.readyState === "open") { send({ type: "session.close" }); setTimeout(cleanup, 2500); }
    else cleanup();
  }

  // Its answer came: the voice tells it (and that anything waiting for an OK is on the screen).
  const last = a.chat.at(-1);
  useEffect(() => {
    const w = waiting.current;
    if (!w || opts.working || !last || last.from !== "ai" || a.chat.length <= w.lines) return;
    waiting.current = null;
    const ok = last.proposals?.length ? ` (${last.proposals.length === 1 ? "One thing waits" : "Some things wait"} for the teacher's OK: Do it, on the screen.)` : "";
    tell(w.id, `${a.name}'s answer: ${speakable(last.text)}${ok}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.chat.length, opts.working]);
  // Leaving the page (or another assistant) hangs up.
  useEffect(() => () => { if (dc.current?.readyState === "open") send({ type: "session.close" }); cleanup(); }, [a.id]);

  return { on, caption, start, stop };
}

/** While talking: what's being said, and End. Takes the place of the reply box. */
export function VoiceBar({ name, voice }: { name: string; voice: ReturnType<typeof useVoice> }) {
  return (
    <div className="mt-3 flex flex-none items-center gap-2 rounded-[18px] border border-line bg-white p-1.5 pl-3 shadow-[0_4px_14px_-10px_rgba(20,20,18,0.35)]" role="status">
      <span className="flex h-4 items-end gap-[3px]" aria-hidden="true">
        {[0, 1, 2, 3].map((k) => <i key={k} className="voice-bar block w-[3px] rounded-full bg-[#4b56a8]" style={{ animationDelay: `${k * 120}ms`, animationPlayState: voice.on === "on" ? "running" : "paused" }} />)}
      </span>
      <p className="min-w-0 flex-1 truncate text-[13px] text-ink-2">
        {voice.on === "starting" ? "Connecting…" : voice.caption ? <>{voice.caption.who === "me" ? "You: " : `${name}: `}{voice.caption.text}</> : `Talking with ${name}. Just speak.`}
      </p>
      <button type="button" onClick={voice.stop} className="press flex h-8 flex-none items-center gap-1.5 rounded-full bg-[#c4462f] px-3 text-[12.5px] font-medium text-white" aria-label={`Stop talking with ${name}`}>
        <Icon name="x" size={13} /> End
      </button>
    </div>
  );
}
