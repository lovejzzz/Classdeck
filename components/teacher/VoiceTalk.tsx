"use client";
// Talking out loud with an assistant (app/api/assistants/voice). One call for the whole page: it's begun in the Inbox
// and goes on while the teacher closes it and moves around the site (the chip by their photo shows it, and hangs up).
// The microphone and the voice go straight between this page and OpenAI (WebRTC). When the voice hands a request on,
// the words heard since the last one go to the assistant as if typed, with where the teacher is and what the mouse is on
// as they speak; what it answers is given back to the voice to tell, in a few spoken words.
import { useSyncExternalStore } from "react";
import type { Assistant } from "@/lib/assistants";
import { toast } from "@/lib/toast";
import { Icon } from "../Icon";
import { AssistantFace } from "../AssistantFace";
// (The assistants' shared list is loaded only once a call needs it: the chip is on every page, the Inbox isn't.)
const shared = () => import("./AiAssistant");

type Event = { type: string; delta?: string; delegation?: { id: string }; error?: { message?: string } };
export type Call = { state: "off" | "starting" | "on"; id?: string; name?: string; face?: Assistant["face"]; caption?: { who: "me" | "ai"; text: string }; waiting?: boolean };

// ——— The call: one per page, outside any component, so it outlives the Inbox. ———
let call: Call = { state: "off" };
const subs = new Set<() => void>();
const set = (c: Partial<Call>) => { call = { ...call, ...c }; subs.forEach((f) => f()); };
export const useCall = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => call, () => call);

let pc: RTCPeerConnection | null = null, dc: RTCDataChannel | null = null, mic: MediaStream | null = null, out: HTMLAudioElement | null = null;
let heard = "", pointed = "";
let unpoint: (() => void) | null = null;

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

// ——— Where the teacher is, and what they point at. ———
let hovered: Element | null = null;
const clip = (s: string | null | undefined, n = 120) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);
/** The thing under the mouse, said the way the page says it: a button, a card, a heading, a cell, some words. */
export function describe(el: Element | null): string {
  if (!el || el === document.body) return "";
  const named = el.closest("button, a, [role=button], [role=tab], [role=menuitem], input, select, textarea, label, img, td, th, li, h1, h2, h3, h4, p, [aria-label]");
  if (!named) return "";
  const tags: Record<string, string> = { A: "link", BUTTON: "button", IMG: "picture", TD: "table cell", TH: "table heading", LI: "list item", P: "words", LABEL: "label", INPUT: "field", SELECT: "menu", TEXTAREA: "text box" };
  const role = named.getAttribute("role") ?? tags[named.tagName] ?? (/^H\d$/.test(named.tagName) ? "heading" : named.tagName.toLowerCase());
  const name = clip(named.getAttribute("aria-label") || named.getAttribute("alt") || named.getAttribute("title") || (named as HTMLElement).innerText || (named as HTMLInputElement).placeholder, 160);
  // What it's part of: the card, the lesson or the section it sits in, when it's somewhere bigger.
  const within = named.parentElement?.closest("[data-editor-window], [aria-label], section, [role=dialog], [role=region]");
  const around = within && within !== named ? clip(within.getAttribute("aria-label") || within.querySelector("h1, h2, h3")?.textContent, 80) : "";
  return `${role} “${name}”${around && around !== name ? `, in “${around}”` : ""}`.slice(0, 300);
}
/** The page in a line: its path, main heading, and a card open on it. */
function pageNow(): string {
  const card = document.querySelector("[data-editor-window]");
  const cardTitle = card ? clip((card.querySelector("input[type=text]") as HTMLInputElement | null)?.value || card.querySelector("h1, h2")?.textContent, 80) : "";
  const tab = card?.querySelector("[role=tab][aria-selected=true]")?.textContent?.trim();
  const h = clip(document.querySelector("main h1, h1")?.textContent, 80);
  return `${location.pathname}${h ? ` (“${h}”)` : ""}${cardTitle ? `, with the card “${cardTitle}” open${tab ? ` on its ${tab} tab` : ""}` : ""}`;
}
function startPointing() {
  const move = (e: PointerEvent) => { hovered = e.target as Element; };
  window.addEventListener("pointermove", move, { passive: true });
  unpoint = () => window.removeEventListener("pointermove", move);
}

// ——— Talking to the voice. ———
const send = (e: object) => { if (dc?.readyState === "open") dc.send(JSON.stringify(e)); };
const tell = (id: string | null, content: string) => send({ type: "session.commentary.append", delegation_id: id, content });
const note = (content: string) => send({ type: "session.thinking.append", delegation_id: null, content });

function cleanup() {
  mic?.getTracks().forEach((t) => t.stop());
  pc?.close();
  if (out) { out.srcObject = null; out.remove(); }
  unpoint?.();
  pc = dc = mic = out = null; unpoint = null;
  heard = pointed = "";
  call = { state: "off" }; subs.forEach((f) => f());
}

/** The teacher began to say something: what they're looking at and pointing at, now, for the voice and the request. */
function beganSpeaking() {
  const sel = clip(window.getSelection()?.toString(), 300);
  pointed = [describe(hovered), sel ? `words they've selected: “${sel}”` : ""].filter(Boolean).join("; ");
  note(`The teacher is on ${pageNow()}.${pointed ? ` Their mouse is on ${pointed}: "this", "here", "that" mean it.` : ""}`);
}

async function handOn(id: string, a: { id: string; name: string }) {
  // The last words of the request can arrive just after the voice decides to hand it on.
  await new Promise((r) => setTimeout(r, 700));
  const words = heard.trim();
  const pointing = pointed;
  heard = "";
  if (!words) return tell(id, "Nothing was heard to pass on: ask the teacher to say it again.");
  const card = document.querySelector("[data-editor-window]");
  const where = { path: location.pathname, editor: !!card, tab: card?.querySelector("[role=tab][aria-selected=true]")?.textContent?.trim(), page: pageNow(), pointing };
  const { publish, refreshAssistants, assistantsNow } = await shared();
  const before = assistantsNow()?.find((x) => x.id === a.id)?.chat.length ?? 0;
  const r = await fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "talk", id: a.id, text: words, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, where }) }).then((x) => x.json()).catch(() => ({ ok: false }));
  if (!r.ok) return tell(id, r.error ? `It couldn't be passed on: ${r.error}` : "That couldn't be passed on just now: say so, and that it can be typed instead.");
  // Everyone showing the conversation (the Inbox, a card's panel) sees the request, and her at work.
  const list = assistantsNow();
  if (list && r.assistant) publish(list.map((x) => (x.id === a.id ? r.assistant : x)));
  set({ waiting: true });
  // Her answer: asked for every second until she's done.
  const lines = Math.max(before + 1, (r.assistant as Assistant | undefined)?.chat.length ?? 0);
  for (let i = 0; i < 600 && call.state !== "off"; i++) {
    await new Promise((res) => setTimeout(res, 1000));
    const w = await fetch(`/api/assistants?live=${encodeURIComponent(a.id)}`).then((x) => x.json()).catch(() => null);
    if (!w?.ok || w.live || w.lines <= lines) continue;
    await refreshAssistants();
    const last = assistantsNow()?.find((x) => x.id === a.id)?.chat.at(-1);
    set({ waiting: false });
    if (!last || last.from !== "ai") return;
    const ok = last.proposals?.length ? ` (${last.proposals.length === 1 ? "One thing waits" : "Some things wait"} for the teacher's OK: Do it, in the Inbox.)` : "";
    return tell(id, `${a.name}'s answer: ${speakable(last.text)}${ok}`);
  }
  set({ waiting: false });
}

/** Begin a call with this assistant (one at a time). */
export async function startCall(a: Assistant) {
  if (call.state !== "off") return;
  set({ state: "starting", id: a.id, name: a.name, face: a.face, caption: undefined });
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const stream = mic;
    const peer = new RTCPeerConnection();
    pc = peer;
    out = document.createElement("audio");
    out.autoplay = true;
    document.body.appendChild(out);
    peer.ontrack = (e) => { if (out) out.srcObject = e.streams[0]; };
    stream.getTracks().forEach((t) => peer.addTrack(t, stream));
    const ch = peer.createDataChannel("oai-events");
    dc = ch;
    startPointing();
    const who = { id: a.id, name: a.name };
    ch.onmessage = (m) => {
      let e: Event;
      try { e = JSON.parse(m.data); } catch { return; }
      if (e.type === "session.started") { set({ state: "on" }); note(`The teacher is on ${pageNow()}.`); }
      else if (e.type === "session.input_transcript.delta" && e.delta) {
        if (!heard.trim()) beganSpeaking();
        heard += e.delta;
        set({ caption: { who: "me", text: (call.caption?.who === "me" ? call.caption.text : "") + e.delta } });
      }
      else if (e.type === "session.output_transcript.delta" && e.delta) set({ caption: { who: "ai", text: ((call.caption?.who === "ai" ? call.caption.text : "") + e.delta).slice(-240) } });
      else if (e.type === "session.delegation.created" && e.delegation) void handOn(e.delegation.id, who);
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
export function endCall() {
  if (dc?.readyState === "open") { send({ type: "session.close" }); setTimeout(cleanup, 2500); set({ state: "starting", caption: undefined }); }
  else cleanup();
}
// Leaving the site (or reloading) hangs up too.
if (typeof window !== "undefined") window.addEventListener("pagehide", () => { if (dc?.readyState === "open") send({ type: "session.close" }); });

const Bars = ({ on }: { on: boolean }) => (
  <span className="flex h-4 items-end gap-[3px]" aria-hidden="true">
    {[0, 1, 2, 3].map((k) => <i key={k} className="voice-bar block w-[3px] rounded-full bg-[#4b56a8]" style={{ animationDelay: `${k * 120}ms`, animationPlayState: on ? "running" : "paused" }} />)}
  </span>
);

/** In the Inbox, while talking: what's being said, and End, in the reply box's place. */
export function VoiceBar() {
  const c = useCall();
  return (
    <div className="mt-3 flex flex-none items-center gap-2 rounded-[18px] border border-line bg-white p-1.5 pl-3 shadow-[0_4px_14px_-10px_rgba(20,20,18,0.35)]" role="status">
      <Bars on={c.state === "on"} />
      <p className="min-w-0 flex-1 truncate text-[13px] text-ink-2">
        {c.state === "starting" ? "Connecting…" : c.caption ? <>{c.caption.who === "me" ? "You: " : `${c.name}: `}{c.caption.text}</> : `Talking with ${c.name}. Just speak; point at things with the mouse.`}
      </p>
      <button type="button" onClick={endCall} className="press flex h-8 flex-none items-center gap-1.5 rounded-full bg-[#c4462f] px-3 text-[12.5px] font-medium text-white" aria-label={`Stop talking with ${c.name}`}>
        <Icon name="x" size={13} /> End
      </button>
    </div>
  );
}

/** By the teacher's photo, anywhere on the site while a call is on: who's on the line (alive while talking), and a
 *  press hangs up. */
export function CallChip() {
  const c = useCall();
  if (c.state === "off" || !c.face) return null;
  return (
    <button type="button" onClick={endCall} aria-label={`Talking with ${c.name}: press to hang up`} data-tip={`Talking with ${c.name} · press to hang up`}
      className="press group relative flex h-9 items-center gap-1.5 rounded-full border border-line bg-white py-1 pl-1 pr-2.5 shadow-[0_4px_14px_-10px_rgba(20,20,18,0.35)] hover:border-[#c4462f]">
      <span className="relative flex">
        <AssistantFace face={c.face} size={26} mood={c.waiting ? "working" : c.caption?.who === "me" ? "listening" : "idle"} />
        <span className="absolute -inset-0.5 animate-pulse rounded-full ring-2 ring-[#4b56a8]/40" aria-hidden="true" />
      </span>
      <span className="group-hover:hidden"><Bars on={c.state === "on"} /></span>
      <span className="hidden items-center text-[#c4462f] group-hover:flex"><Icon name="x" size={13} /></span>
    </button>
  );
}
