"use client";
// zoom-safe: only compares the pointer with screen rects, and asks elementFromPoint (both on the screen). (See lib/zoom.ts.)
// Talking out loud with an assistant (app/api/assistants/voice). One call for the whole page: it's begun in the Inbox
// and goes on while the teacher closes it and moves around the site (the chip by their photo shows it, and hangs up).
// The microphone and the voice go straight between this page and OpenAI or Google (WebRTC; Settings → AI picks which). When the voice hands a request on,
// the words heard since the last one go to the assistant as if typed, with where the teacher is and what the mouse is on
// as they speak; what it answers is given back to the voice to tell, in a few spoken words.
import { okOnCards } from "./OkBox";
import { Suspense, lazy, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { dlog, dlogging } from "@/lib/debuglog";
import { useRouter } from "next/navigation";
import type { Assistant } from "@/lib/assistants";
import { dismiss, toast } from "@/lib/toast";
import { ask as askSure } from "../Confirm";
import { isGoodbye, saysHangUp } from "@/lib/hangup";
import { countOf, okAnswer, wantsNew } from "@/lib/callwords";
import { Icon } from "../Icon";
import { AssistantFace } from "../AssistantFace";
import { showSpot } from "./AssistantShow";
import { MagicLayer, PortalDoor, Presence, pressUpdate, boxOf, buttonsNow, screenNow, fieldFrom, fieldsNow, goOn, labsNow, namedOn, oliveDoes, oliveStarts, openCardNow, pressablesNow, pressedOf, sendPage, startOn, typeInto, v01, type LiveStep } from "./OliveHand";
import { readA11y } from "@/lib/prefs";
import { Mirror, followWork, summoning, useWorkTag, beginSummon, closeSummon, slotAt, slotWords, summonAnswered, summonLive, type MapSlot } from "./Mirror";
// (The assistants' shared list is loaded only once a call needs it: the chip is on every page, the Inbox isn't.)
const shared = () => import("./AiAssistant");

type Event = { type: string; delta?: string; delegation?: { id: string }; error?: { message?: string } };
/** Gemini Live's events (Live Interactions): each names itself in event_type. */
type GEvent = { event_type: string; transcript_id?: string; source?: "user" | "model"; text?: string; transcription_type?: "interim" | "final"; call_id?: string; name?: string; arguments?: { request?: string }; error?: { message?: string } };
export type Call = { state: "off" | "starting" | "on"; id?: string; name?: string; face?: Assistant["face"]; caption?: { who: "me" | "ai"; text: string }; waiting?: boolean;
  /** When she picked up; what she's doing now, while she works; hanging up; and, just after, how long it lasted (ms). */
  since?: number; step?: string; ending?: boolean; ended?: number; /** Olive v0.2 (C1): a brief on the stage, page by page. */ presenting?: boolean;
  /** She'd like to see their screen (why, in a few words): a box under her face asks; and whether they're showing it now. */
  seeAsk?: string; seeing?: boolean;
  /** Hung up while she was working on something (its words): a box under her asks whether she keeps going. */
  keepAsk?: { id: string; name: string; words: string; at: number };
  /** She's working on alone after the call (what she was asked): her laptop shows, not the ring. */
  afterCall?: string };

// ——— The call: one per page, outside any component, so it outlives the Inbox. ———
let call: Call = { state: "off" };
const subs = new Set<() => void>();
const set = (c: Partial<Call>) => {
  // (For a debug recording's log: how the call went, without the word-by-word captions; whole turns are logged below.)
  if (dlogging()) { const rest = { ...c, caption: undefined, face: undefined }; if (Object.values(rest).some((v) => v !== undefined)) dlog("call", rest); }
  call = { ...call, ...c };
  subs.forEach((f) => f());
};
export const useCall = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => call, () => call);

let pc: RTCPeerConnection | null = null, dc: RTCDataChannel | null = null, mic: MediaStream | null = null, out: HTMLAudioElement | null = null;
/** ChatGPT's voice (gpt-live-1.2) can be shown the teacher's screen: a video line is in every call's offer (nothing is
 *  sent, or paid for, until they share), and their screen goes on it only when they press Share in the box she asks with. */
let video: RTCRtpSender | null = null, screen: MediaStream | null = null, seeFor: { id: string | null; words: string } | null = null;
const canSee = () => vp === "openai" && !!video && !!navigator.mediaDevices?.getDisplayMedia;
/** Whose voice this call is (they speak different events): ChatGPT's gpt-live, or Gemini Live Duplex 1. */
let vp: "openai" | "gemini" = "openai";
/** Gemini: the hand_on calls already answered (each gets one answer). What follows about a request waits in the outbox
 *  for her next wait_for_result call (Duplex 1 takes no messages in a call); one call is held at most ten seconds. */
const answeredCalls = new Set<string>();
let outbox: string[] = [], waitCall: { id: string; timer: number } | null = null;
/** No word yet: said so that she waits quietly (Duplex 1 otherwise fills the wait, and once guessed a number). */
const NO_ANSWER_YET = "No answer yet. You don't know the result: never guess it, and say nothing about it (no numbers, names or findings). Stay quiet, or answer the teacher if they speak; then call wait_for_result again.";
function answerWait(text: string) {
  if (!waitCall) return;
  clearTimeout(waitCall.timer);
  send({ event_type: "function_result", call_id: waitCall.id, name: "wait_for_result", result: text });
  waitCall = null;
}
function flushOutbox() {
  if (!waitCall || !outbox.length) return;
  const all = outbox.join("\n\n");
  outbox = [];
  answerWait(all);
}
/** Gemini: who each transcript is (the teacher or her), and when anyone last said anything (a quiet minute ends it). */
const sources = new Map<string, "user" | "model">();
let lastSound = 0, quietTimer = 0;

// ——— How loud each of them is, now: the bars follow the teacher's voice, the ring round her face follows hers. ———
// (Written straight onto the elements that show it, as --lv from 0 to 1, many times a second: no re-render.)
let ac: AudioContext | null = null, metering = 0;
const meters: { me?: AnalyserNode; ai?: AnalyserNode } = {}, lv = { me: 0, ai: 0 };
function meter(stream: MediaStream, who: "me" | "ai") {
  try {
    ac ??= new AudioContext();
    void ac.resume();
    const an = ac.createAnalyser();
    an.fftSize = 512;
    ac.createMediaStreamSource(stream).connect(an);
    meters[who] = an;
  } catch { return; }
  if (metering) return;
  const buf = new Uint8Array(512);
  const loop = () => {
    for (const who of ["me", "ai"] as const) {
      const an = meters[who];
      let v = 0;
      if (an) { an.getByteTimeDomainData(buf); let sum = 0; for (let i = 0; i < an.fftSize; i++) { const x = (buf[i] - 128) / 128; sum += x * x; } v = Math.min(1, Math.max(0, (Math.sqrt(Math.sqrt(sum / an.fftSize)) - 0.08) * 2.6)); }
      // (A curve with a floor: room noise stays at 0, ordinary speech reaches about .4–.9, so the faces visibly breathe with it.)
      // Up at once, down gently.
      lv[who] = v > lv[who] ? v : lv[who] * 0.86 + v * 0.14;
      document.querySelectorAll<HTMLElement>(`[data-level="${who}"]`).forEach((el) => el.style.setProperty("--lv", lv[who].toFixed(3)));
    }
    // (Either of them: the dots between them light with whoever is speaking.)
    document.querySelectorAll<HTMLElement>('[data-level="any"]').forEach((el) => { el.style.setProperty("--me", lv.me.toFixed(3)); el.style.setProperty("--ai", lv.ai.toFixed(3)); });
    metering = requestAnimationFrame(loop);
  };
  metering = requestAnimationFrame(loop);
}
function unmeter() { cancelAnimationFrame(metering); metering = 0; delete meters.me; delete meters.ai; lv.me = lv.ai = 0; void ac?.close().catch(() => {}); ac = null; }
let heard = "", pointed = "";
/** Where the mouse is, on the screen; and the empty place on the course map it was on as they began speaking. */
let mx = -1, my = -1, slotThen: MapSlot | null = null;
/** The box they were writing in (or pointing at) as they began speaking. */
let boxThen: Element | null = null;
/** The whole call, word for word, kept for when it's hung up (summed up in the conversation). */
let said: { from: "me" | "ai"; text: string }[] = [], began = 0;
const hear = (from: "me" | "ai", d: string) => {
  const last = said.at(-1);
  if (last?.from === from) last.text += d;
  else { if (last) saidLine(last); said.push({ from, text: d }); dlog(from === "me" ? "you begin" : "olive begins"); }
};
/** A whole turn of the call, in the debug log. */
const saidLine = (l: { from: "me" | "ai"; text: string }) => dlog(l.from === "me" ? "you said" : "olive said", l.text.trim());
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
  // Things with a name of their own on the site: said with their ids, so "this" needs no guessing.
  const cover = el.closest("[data-magic^='cover:']");
  if (cover) {
    const id = cover.getAttribute("data-magic")!.slice(6);
    const title = clip(cover.closest("a, [data-course-title]")?.querySelector(".line-clamp-2, h1, h2, h3")?.textContent || document.querySelector("h1")?.textContent, 80);
    return `the cover picture of the course${title ? ` “${title}”` : ""} (course_id ${id})`;
  }
  const node = el.closest("[data-node]") as HTMLElement | null;
  if (node) {
    const lesson = node.dataset.nodeLesson ? document.querySelector(`[data-lesson-band="${CSS.escape(node.dataset.nodeLesson)}"]`)?.getAttribute("data-lesson-title") : "";
    return `the card “${clip(node.dataset.nodeTitle, 100)}” (card_id ${node.dataset.node}) on the course map${lesson ? `, in the lesson “${lesson}”` : ""}`;
  }
  const tile = el.closest("a[href^='/teach/']") as HTMLAnchorElement | null;
  if (tile && /^\/teach\/[\w-]+$/.test(tile.getAttribute("href") ?? "")) return `the course “${clip(tile.querySelector(".line-clamp-2")?.textContent || tile.innerText, 80)}” (course_id ${tile.getAttribute("href")!.slice(7)}), as a card on Your courses`;
  const named = el.closest("button, a, [role=button], [role=tab], [role=menuitem], input, select, textarea, label, img, td, th, li, h1, h2, h3, h4, p, [aria-label]");
  if (!named) return "";
  const tags: Record<string, string> = { A: "link", BUTTON: "button", IMG: "picture", TD: "table cell", TH: "table heading", LI: "list item", P: "words", LABEL: "label", INPUT: "field", SELECT: "menu", TEXTAREA: "text box" };
  const role = named.getAttribute("role") ?? tags[named.tagName] ?? (/^H\d$/.test(named.tagName) ? "heading" : "");
  const name = clip(named.getAttribute("aria-label") || named.getAttribute("alt") || named.getAttribute("title") || (named as HTMLElement).innerText || (named as HTMLInputElement).placeholder, 160);
  // What it's part of: the card, the lesson or the section it sits in, when it's somewhere bigger.
  const within = named.parentElement?.closest("[data-editor-window], [aria-label], section, [role=dialog], [role=region]");
  const around = within && within !== named ? clip(within.getAttribute("aria-label") || within.querySelector("h1, h2, h3")?.textContent, 80) : "";
  // (A plain area with a name, like the course map: an empty part of it, nothing in particular under the mouse.)
  if (!role) return name ? `an empty part of the ${name.charAt(0).toLowerCase()}${name.slice(1)}${around && around !== name ? `, in “${around}”` : ""}` : "";
  return `${role} “${name}”${around && around !== name ? `, in “${around}”` : ""}`.slice(0, 300);
}
/** The page in a line: its path, main heading, and a card open on it. */
function pageNow(): string {
  const card = document.querySelector("[data-editor-window]");
  const cardTitle = card ? clip((card.querySelector("input:not([type]), input[type=text]") as HTMLInputElement | null)?.value || card.querySelector("h1, h2")?.textContent, 80) : "";
  const tab = card?.querySelector("[role=tab][aria-selected=true]")?.textContent?.trim();
  const h = clip(document.querySelector("main h1, h1")?.textContent, 80);
  // (The title box is only on the Details tab: on another, the card is still open, by the preview's title.)
  const named = cardTitle || clip(card?.querySelector("[data-card-title], h3")?.textContent, 80);
  return `${location.pathname}${h ? ` (“${h}”)` : ""}${card ? `, with the card${named ? ` “${named}”` : ""} open${tab ? ` on its ${tab} tab` : ""}` : ""}`;
}
/** The card open on the course page (its window is open, and the address names it). */
const openCard = openCardNow;
function startPointing() {
  const move = (e: PointerEvent) => { hovered = e.target as Element; mx = e.clientX; my = e.clientY; };
  window.addEventListener("pointermove", move, { passive: true });
  unpoint = () => window.removeEventListener("pointermove", move);
}

// ——— Talking to the voice. ———
const send = (e: object) => { if (dc?.readyState === "open") dc.send(JSON.stringify(e)); };
/** Words for the voice to say about a request (its progress, its answer). Gemini: the first answers its hand_on call;
 *  later ones are messages marked as the working self's, said when she's free (queue). */
const tell = (id: string | null, content: string) => {
  if (vp === "openai") return send({ type: "session.commentary.append", delegation_id: id, content });
  if (id && !answeredCalls.has(id)) { answeredCalls.add(id); return send({ event_type: "function_result", call_id: id, name: "hand_on", result: content }); }
  outbox.push(content);
  flushOutbox();
};
/** What she should know without saying it (the page they're on). */
// (Gemini Duplex 1 takes no messages in a call: the page they're on goes in when the call is made.)
const note = (content: string) => { if (vp === "openai") send({ type: "session.thinking.append", delegation_id: null, content }); };

// ——— The two sounds of a call: a soft chord breathing in and out while it rings, and "hel-lo" (up a fifth) as she
// picks up. Made here, not files; their own little audio context, started by the press on Call (so it may play). ———
let sfx: AudioContext | null = null, ringing: ReturnType<typeof setTimeout> | null = null, ringOut: GainNode | null = null;
function sfxOut(level: number) {
  sfx ??= new AudioContext();
  void sfx.resume();
  const g = sfx.createGain();
  g.gain.value = level;
  g.connect(sfx.destination);
  return g;
}
function note1(o: GainNode, t: number, f: number, dur: number, peak: number, rise: number) {
  const x = sfx!.createOscillator(), g = sfx!.createGain();
  x.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  x.connect(g); g.connect(o); x.start(t); x.stop(t + dur + 0.05);
}
function ring() {
  stopRing();
  try {
    const o = sfxOut(0.3);
    ringOut = o;
    const round = () => { if (!sfx || ringOut !== o) return; const t = sfx.currentTime + 0.02; for (const f of [262, 330, 392]) note1(o, t, f, 2.2, 0.09, 1); ringing = setTimeout(round, 2400); };
    round();
  } catch { /* no sound: the dots still show it ringing */ }
}
function stopRing() {
  if (ringing) clearTimeout(ringing);
  ringing = null;
  if (ringOut && sfx) ringOut.gain.setTargetAtTime(0, sfx.currentTime, 0.06);
  ringOut = null;
}
function chime() {
  try { const o = sfxOut(0.3), t = sfx!.currentTime + 0.02; note1(o, t, 523, 0.35, 0.4, 0.008); note1(o, t + 0.12, 784, 0.6, 0.4, 0.008); } catch { /* fine without */ }
}

// ——— Olive v0.2 (C2): a goodbye ends the call ———
// The teacher's words this turn (since she last spoke). When they end on a goodbye, she says hers, and once both have
// been quiet a moment (600ms) the page gives three seconds to keep talking, then hangs up. Work she's doing goes on.
let turnWords = "", lastFrom: "me" | "ai" | null = null;
// ——— Olive v0.2 (C1): showing while she talks ———
// What the teacher has said since the page last looked (for "next", "back", "stop", and a yes or no to her question).
let stageWords = "";
const NEXT = /\b(next|go on|keep going|continue|carry on)\b/i, BACK = /\b(back|previous|go back|last one|before that)\b/i, STOP = /\b(stop|that'?s enough|enough|close it)\b/i;
// ("Wait" and "hang on" are a pause, not a stop: the page already waits while they talk.)
const YES = /\b(yes|yeah|yep|sure|ok(?:ay)?|please|go ahead|do it|show me|let'?s see|sounds good|why not|open it)\b/i, NO = /\b(no|nope|not now|no thanks|later|don'?t)\b/i;
/** She finished saying something: heard, then quiet a moment (or a while passed). The teacher talking holds it. */
async function saidIt(maxMs = 25000): Promise<void> {
  const t0 = Date.now();
  let heardAi = false, quiet = Date.now();
  while (call.state === "on" && Date.now() - t0 < maxMs) {
    await new Promise((r) => setTimeout(r, 100));
    if (lv.ai > 0.06) { heardAi = true; quiet = Date.now(); }
    if (lv.me > 0.06) quiet = Date.now();
    if (heardAi && Date.now() - quiet > 900) return;
    if (!heardAi && Date.now() - t0 > 8000) return;
  }
}
/** A brief on the stage: the Inbox opens at her (asked first on a narrow screen), the brief opens page by page, and
 *  the page leads: it shows page N, gives her that page's words to say, and turns when she's said them. */
async function present(id: string | null, a: { id: string; name: string }, briefId: string, after: string) {
  const b = await fetch(`/api/assistants?brief=${encodeURIComponent(briefId)}`).then((r) => r.json()).then((j) => j?.brief).catch(() => null) as { answer: string; confidence: string; why: string; findings: { text: string }[]; disagreements: { question: string; sides: { label: string; text: string }[] }[]; forClass?: string } | null;
  if (!b) return false;
  if (window.innerWidth >= 1100) window.dispatchEvent(new CustomEvent("questhand:assistant", { detail: a.id, cancelable: true }));
  else {
    let shown = false;
    toast(`${a.name} has something to show you`, { icon: "message", tone: "plain", action: { label: "Show me", run: () => { shown = true; window.dispatchEvent(new CustomEvent("questhand:assistant", { detail: a.id, cancelable: true })); } } });
    tell(id, `${a.name}'s answer is ready with pages to show. Ask the teacher if they'd like to see it (a "Show me" button is on their screen): ${speakable(b.answer)}`);
    await saidIt();
    stageWords = "";
    for (let i = 0; i < 100 && !shown && call.state === "on"; i++) { await new Promise((r) => setTimeout(r, 100)); if (YES.test(stageWords)) { shown = true; window.dispatchEvent(new CustomEvent("questhand:assistant", { detail: a.id, cancelable: true })); } else if (NO.test(stageWords)) return true; }
    if (!shown) return true;
  }
  await new Promise((r) => setTimeout(r, 700));
  // (The reader's pages, in its order: the answer, each finding, each disagreement, her suggestion.)
  const pages = [`${b.answer} (${b.confidence} evidence: ${b.why})`, ...b.findings.map((f) => f.text), ...(b.disagreements ?? []).map((d) => `${d.question} ${d.sides.map((x) => `${x.label}: ${x.text}`).join(" ")}`), ...(b.forClass ? [`Your own suggestion for their class (say it's yours, not the sources'): ${b.forClass}`] : [])];
  const show = (page: number | null) => window.dispatchEvent(new CustomEvent("questhand:present", { detail: { brief: briefId, page } }));
  set({ presenting: true });
  // (Said once: going back to the first page doesn't announce it again.)
  let introduced = false;
  for (let k = 0; k < pages.length && call.state === "on"; k++) {
    show(k);
    stageWords = "";
    tell(id, `${k === 0 && !introduced ? `${a.name}'s answer is ready, and it's on their screen as pages; you're showing it now. ` : ""}On their screen now, page ${k + 1} of ${pages.length}: ${speakable(pages[k])} Say this page in one or two sentences, your own words, then stop.${k === pages.length - 1 ? ` It's the last page.${after}` : ""}`);
    introduced = true;
    await saidIt();
    // (They spoke while it was said: wait for them to finish, then see what they said.)
    while (call.state === "on" && (lv.me > 0.06 || lastFrom === "me" && Date.now() - lastMeAt < 1200)) await new Promise((r) => setTimeout(r, 150));
    // ("Wait, go back": back wins over stop when both are said.)
    if (BACK.test(stageWords) && !NEXT.test(stageWords)) { k = Math.max(-1, k - 2); continue; }
    if (STOP.test(stageWords)) break;
  }
  set({ presenting: false });
  return true;
}
let lastMeAt = 0;
type Leaving = { at: number; expectAi: boolean; aiHeard: boolean; quietSince: number; tick: number; countdown?: number; toast?: number };
let leaving: Leaving | null = null;
function stopLeaving() {
  if (!leaving) return;
  clearInterval(leaving.tick); clearTimeout(leaving.countdown);
  if (leaving.toast) dismiss(leaving.toast);
  leaving = null;
}
// Her goodbye ("Bye!", "Talk to you later"): the call ends as soon as she's said it (her voice quiet a moment).
let herWords = "", lastAiAt = 0, herBye: number | null = null, theirByeAt = 0;
/** Words that are more than a goodbye's bits ("bye-bye, you can hang up" isn't; "wait, one more thing" is). */
const saysMore = (t: string) => t.toLowerCase().replace(/[^a-z' ]+/g, " ").split(/\s+/).filter((w) => w && !/^(bye|byebye|goodbye|good|night|hang|up|you|can|now|ok|okay|thanks|thank|so|uh|um|and|olive|see|ya|later|talk|to|then|alright|all|right|set|that's|it|is|for|today)$/.test(w)).length >= 2;
function stopHerBye() { if (herBye !== null) { clearInterval(herBye); herBye = null; } }
async function hangUpAfterHer() {
  if (herBye !== null || !(await labsNow()).includes("olive02") || call.state !== "on") return;
  let quiet = 0;
  herBye = window.setInterval(() => {
    if (call.state !== "on") return stopHerBye();
    quiet = lv.ai > 0.06 || Date.now() - lastAiAt < 300 ? 0 : quiet + 100;
    if (quiet >= 400) { stopHerBye(); stopLeaving(); endCall(); }
  }, 100);
}
function heardWords(from: "me" | "ai", delta: string) {
  if (from === "me") stageWords = (stageWords + delta).slice(-300);
  if (from === "me") {
    lastMeAt = Date.now();
    if (lastFrom !== "me") turnWords = "";
    turnWords = (turnWords + delta).slice(-400);
    lastFrom = "me";
    // (They kept talking: not yet, unless what they say now is a goodbye too, "bye… bye". Looked at afresh.)
    const bye = isGoodbye(turnWords);
    if (bye) theirByeAt = Date.now();
    // (Words of theirs after her goodbye that aren't one: they're still talking.)
    if (!bye) { stopLeaving(); if (saysMore(turnWords)) stopHerBye(); }
    else if (saysHangUp(turnWords)) { stopLeaving(); void hangUpNow(); }
    else void armLeaving(false);
  } else {
    if (lastFrom === "me" && isGoodbye(turnWords)) void armLeaving(true);
    lastFrom = "ai";
    if (Date.now() - lastAiAt > 2000) herWords = "";
    lastAiAt = Date.now();
    herWords = (herWords + delta).slice(-300);
    // (Hers only after theirs: she never says goodbye first, so "you're all set" alone is just an answer.)
    if (isGoodbye(herWords) && Date.now() - theirByeAt < 30_000) void hangUpAfterHer();
  }
}
/** "Hang up": no goodbye to wait for, a moment to hear it said, then the call ends. */
async function hangUpNow() {
  if (!(await labsNow()).includes("olive02") || call.state !== "on") return;
  const id = toast(`Hanging up…`, { icon: "mic", tone: "plain" });
  window.setTimeout(() => { dismiss(id); if (call.state === "on") endCall(); }, 700);
}
async function armLeaving(expectAi: boolean) {
  if (!(await labsNow()).includes("olive02") || call.state !== "on") return;
  if (leaving) { leaving.expectAi ||= expectAi; return; }
  const l: Leaving = { at: Date.now(), expectAi, aiHeard: false, quietSince: Date.now(), tick: 0 };
  leaving = l;
  l.tick = window.setInterval(() => {
    if (leaving !== l) return;
    const now = Date.now();
    if (lv.ai > 0.06) {
      l.quietSince = now;
      if (lv.ai > 0.06) l.aiHeard = true;
      // (She's saying more: wait for her to finish.)
      if (l.countdown && lv.ai > 0.06) { clearTimeout(l.countdown); l.countdown = undefined; if (l.toast) dismiss(l.toast); l.toast = undefined; }
    }
    if (l.countdown) return;
    // Her goodbye heard (or, if she's said nothing, a pause), then quiet for 600ms.
    const ready = l.aiHeard || now - l.at > (l.expectAi ? 2500 : 1500);
    if (ready && now - l.quietSince >= 500) {
      l.toast = toast(`Hanging up…`, { icon: "mic", tone: "plain", action: { label: "Keep talking", run: () => stopLeaving() } });
      l.countdown = window.setTimeout(() => { if (leaving === l) { stopLeaving(); endCall(); } }, 1500);
    }
  }, 100);
}

/** Which call is being made: hung up (cleanup), the one still dialling is no longer it, and stops where it is. */
let callGen = 0;

function cleanup() {
  callGen++;
  clearInterval(quietTimer);
  if (waitCall) clearTimeout(waitCall.timer);
  waitCall = null; outbox = [];
  stopLeaving(); stopHerBye(); herWords = ""; turnWords = ""; lastFrom = null; stageWords = "";
  window.dispatchEvent(new CustomEvent("questhand:present", { detail: { brief: "", page: null } }));
  stopRing();
  // What was said goes in the conversation, as one line she sums up (once).
  const whole = said.filter((l) => l.text.trim()), who = call.id, took = Date.now() - began;
  if (said.length) saidLine(said[said.length - 1]);
  const still = running?.words.replace(/\s+/g, " ").trim().slice(0, 120) ?? "";
  said = []; slotThen = null; lastNote = ""; running = null; replaced.clear();
  if (who && whole.length) void fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "call", id: who, lines: whole, ms: took }) })
    .then((r) => r.json()).then(async (r) => {
      if (!r?.ok) return;
      const { refreshAssistants } = await shared();
      // Her few words come a moment later.
      for (let i = 0; i < 12; i++) { await refreshAssistants(); const { assistantsNow } = await shared(); if (!assistantsNow()?.find((x) => x.id === who)?.chat.some((l) => l.call?.summing)) break; await new Promise((res) => setTimeout(res, 2500)); }
    }).catch(() => {});
  closeSummon();
  mic?.getTracks().forEach((t) => t.stop());
  screen?.getTracks().forEach((t) => t.stop()); screen = null; video = null; seeFor = null;
  pc?.close();
  if (out) { out.srcObject = null; out.remove(); }
  unmeter();
  unpoint?.();
  pc = dc = mic = out = null; unpoint = null;
  heard = pointed = ""; clearTimeout(promiseCheck);
  // (Hung up while she was at something: she's asked whether to keep going; the call itself is over either way.)
  const keepAsk = still && who ? { id: who, name: call.name ?? "Olive", words: still, at: Date.now() } : undefined;
  call = { state: "off", ended: call.since ? Date.now() - call.since : undefined, ...(keepAsk ? { keepAsk } : {}) }; subs.forEach((f) => f());
  dlog("call", { state: "off", lasted: call.ended ? `${Math.round(call.ended / 1000)}s` : undefined });
}

/** The teacher began to say something: what they're looking at and pointing at, now, for the voice and the request. */
function beganSpeaking() {
  // (The thing under the mouse may have gone — a window closed under it: what's there now.)
  // (What's under the mouse now: a window may have opened over what it was on, or the thing it was on gone.)
  if (mx >= 0) hovered = document.elementFromPoint(mx, my) ?? hovered;
  const sel = clip(window.getSelection()?.toString(), 300);
  slotThen = mx >= 0 ? slotAt(mx, my) : null;
  boxThen = boxOf(document.activeElement) ?? boxOf(hovered);
  pointed = [slotThen ? slotWords(slotThen) : describe(hovered), sel ? `words they've selected: “${sel}”` : ""].filter(Boolean).join("; ");
  // (Only when it's changed: each note cancels the voice's own "on it" if it's about to say it.)
  const now = `The teacher is on ${pageNow()}.${pointed ? ` Their mouse is on ${pointed}: "this", "here", "that" mean it.` : ""}`;
  if (now !== lastNote) { lastNote = now; note(now); }
}
let lastNote = "";
/** The request being worked on now (its words), and ones replaced by newer words while they were being done. */
let asks = 0, running: { n: number; words: string; summon?: number } | null = null;
/** Mirrors a newer request took over from the one it replaced (the card asked for is still on its way: it stays open). */
const takenSummons = new Set<number>();
const replaced = new Set<number>();

/** When the voice last handed a request on; and a check, a moment after she stops speaking, that she didn't promise
 *  work without handing it on ("On it, I'll find…" and nothing delegated): then the page hands their words on itself. */
let delegatedAt = 0, promiseCheck = 0;
const PROMISE = /\b(on it|i['’]ll|i will|let me|i['’]m (going|getting|looking|checking|finding|making|changing|adding|on))\b|马上|这就|我来|我去|稍等|正在(?:处理|做|找|改|查)/i;
function checkPromise(a: { id: string; name: string }) {
  clearTimeout(promiseCheck);
  promiseCheck = window.setTimeout(() => {
    // (Her latest turn: a scrap of theirs heard after it, a breath or an echo, doesn't hide it.)
    const hers = said.findLast((l) => l.from === "ai")?.text ?? "";
    const words = heard.trim();
    if (call.state !== "on" || Date.now() - delegatedAt < 6000 || !PROMISE.test(hers.slice(-200)) || words.split(/\s+/).length < 3) return;
    dlog("olive", "promised without handing on: the page hands it on", words);
    delegatedAt = Date.now();
    void handOn(null, a);
  }, 1500);
}

/** Of the things she just asked to do, those still waiting for a plain Do it (cards drawn to look at first aren't). */
async function waitingFor(aid: string, ids: string[] | undefined): Promise<string[]> {
  if (!ids?.length) return [];
  const { refreshAssistants, assistantsNow } = await shared();
  let mine = assistantsNow()?.find((x) => x.id === aid);
  if (!mine?.pending?.some((p) => ids.includes(p.id))) { await refreshAssistants(); mine = assistantsNow()?.find((x) => x.id === aid); }
  return (mine?.pending ?? []).filter((p) => ids.includes(p.id) && p.state === "waiting" && !p.cards?.length).map((p) => p.id);
}
/** After she's asked: their spoken yes (or no), for up to twenty seconds after she's done saying it. A press of Do it
 *  in the conversation meanwhile ends it too. */
let okWaiting = false, okTill = 0;
async function heardOk(id: string | null, aid: string, ids: string[]) {
  okWaiting = true;
  try { await heardOk_(id, aid, ids); } finally { okWaiting = false; okTill = Date.now() + 4000; }
}
async function heardOk_(id: string | null, aid: string, ids: string[]) {
  await saidIt();
  stageWords = "";
  const { publish, assistantsNow } = await shared();
  for (let i = 0; i < 200 && call.state === "on"; i++) {
    await new Promise((r) => setTimeout(r, 100));
    // (Still talking: wait for the end of what they say.)
    if (lv.me > 0.06 || (lastFrom === "me" && Date.now() - lastMeAt < 900)) continue;
    const said = okAnswer(stageWords);
    if (!said) { if (i % 10 === 0 && !(assistantsNow()?.find((x) => x.id === aid)?.pending ?? []).some((p) => ids.includes(p.id) && p.state === "waiting")) return; continue; }
    dlog("olive", `heard ${said} to what waits:`, stageWords.trim());
    const told: string[] = [];
    for (const pid of ids) {
      const r = await fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "answer", id: aid, proposal: pid, yes: said === "yes" }) }).then((x) => x.json()).catch(() => null);
      if (r?.ok) { told.push(String(r.said ?? "")); const list = assistantsNow(); if (list && r.assistant) publish(list.map((x) => (x.id === aid ? r.assistant : x))); }
    }
    return tell(id, said === "yes"
      ? `The teacher said yes, and it's done now (say so in a few words): ${told.filter(Boolean).join(" ").slice(0, 600) || "done."}`
      : "The teacher said no, so it's not done and nothing changed. Say so in a few words.");
  }
}
/** "Update it", "update this for me", "okay, deal it", "press Update": nothing more than that. */
const PRESS_ASK = /^(?:(?:ok(?:ay)?|yes|yeah|yep|sure|great|cool|thanks?|thank you|please|now|so|and|alright|all right|go ahead and|can you|could you|would you|just|then)[\s,.!]*)*(?:press |hit |click |do (?:the )?)?(update|deal)(?: (?:it|this|that|the card|this card|that card|them|now))?(?: (?:for me|now|please|for students|then))*[\s.!]*$/i;
export const pressAsked = (words: string) => PRESS_ASK.test(words.replace(/\s+/g, " ").trim());
/** Press the open card's Update (or Deal) for them, as she does, and say so; a question it brings up is asked. */
async function pressWaiting(id: string | null, what: "update" | "deal") {
  const word = what === "deal" ? "Deal" : "Update";
  // (She's still at something, maybe on this very card: its last words go in first.)
  for (let i = 0; i < 60 && running && call.state === "on"; i++) await new Promise((r) => setTimeout(r, 500));
  dlog("olive", `pressing ${word} for them`);
  const asking = document.querySelector("[role=alertdialog]");
  if (!openCard()?.waiting) return tell(id, `${word} is already done: nothing on the card waits for it now. Say so in a few words.`);
  if (!pressUpdate()) return tell(id, `There's no ${word} to press on their screen now: say so in a few words.`);
  await new Promise((r) => setTimeout(r, 1500));
  const q = document.querySelector("[role=alertdialog]"), b = q && q !== asking ? buttonsNow() : undefined;
  tell(id, `Done: ${word} is pressed on their screen (say so in a few words, as done)${b ? `. Then a question came up: “${b.in}”, with ${b.labels.map((l) => `“${l}”`).join(" and ")}. Ask them which; if they say, ask for that button to be pressed.` : "."}`);
}
async function handOn(id: string | null, a: { id: string; name: string }, request = "") {
  delegatedAt = Date.now();
  // (Gemini: its hand_on call is answered at once, so she says she's on it; what follows comes as messages.)
  if (vp === "gemini" && id) tell(id, "Handed on: it's being done now. You'll be told how it goes.");
  // She's at the card open or pointed at the moment she says "on it" (writing in a box, or a card from the mirror, show
  // themselves).
  // (A card they've named, in view, from the words heard so far: she goes there at once, not first to the mouse.)
  const here = boxThen ? null : (!document.querySelector("[data-editor-window]") && namedOn(heard)) || startOn(hovered);
  oliveStarts(here);
  // The last words of the request can arrive just after the voice decides to hand it on.
  await new Promise((r) => setTimeout(r, 700));
  // (Gemini's own words for it, if what they said hasn't been written down yet.)
  const words = heard.trim() || request.trim();
  dlog("olive", "handed on:", words || "(no words)");
  // Where they point: an empty place on the map now (the mouse may still be on it), or where it was as they began.
  const slot = (mx >= 0 ? slotAt(mx, my) : null) ?? slotThen;
  const pointing = slot && !slotThen ? slotWords(slot) : pointed;
  const fieldBox = boxOf(boxThen) ?? boxOf(document.activeElement) ?? boxOf(hovered);
  const field = fieldFrom(fieldBox);
  heard = ""; slotThen = null; boxThen = null;
  if (!words) return tell(id, "Nothing was heard to pass on: ask the teacher to say it again.");
  // (A short yes or no to what waits for their OK is the page's to take: it's not a new request.)
  if ((okWaiting || Date.now() < okTill) && okAnswer(words) && words.split(/\s+/).length <= 5) return tell(id, okWaiting ? "The page is taking their answer to what waits for their OK: say nothing yet, you'll be told when it's done." : "That was their answer to what waited for their OK, and it's been taken: say nothing more about it.");
  // "Update it" / "deal it" with the open card waiting for just that: pressed here, at once (once anything she's still
  // doing is finished), not handed on to be worked out again.
  const oc = openCard();
  if (oc?.waiting && pressAsked(words)) return pressWaiting(id, oc.waiting);
  await labsNow();
  const card = document.querySelector("[data-editor-window]");
  const where = { path: location.pathname, editor: !!card, tab: card?.querySelector("[role=tab][aria-selected=true]")?.textContent?.trim(), page: pageNow(), pointing, ...(slot ? { slot: { course: slot.course, lesson: slot.lesson, lessonTitle: slot.lessonTitle, after: slot.after, afterTitle: slot.afterTitle, before: slot.before, beforeTitle: slot.beforeTitle } } : {}), ...(field ? { field } : {}), ...(openCard() ? { open: openCard() } : {}), look: readA11y(), buttons: buttonsNow(), screen: screenNow(), query: location.search.slice(0, 200), ...(fieldsNow() ? { fields: fieldsNow() } : {}), ...(v01() ? { pressable: pressablesNow() } : {}), ...(canSee() ? { canSee: true } : {}), ...(call.seeing ? { seeing: true } : {}) };
  // (Words she writes into the open card's boxes are changes that will wait for Update, like the teacher's own.)
  const inCard = field && fieldBox?.closest("[data-editor-window]");
  if (where.open && !where.open.waiting && inCard) where.open = { ...where.open, boxes: "update" as const };
  // From now, what changes on the page is hers (through the mirror).
  // (A new card asked for at an empty place shows itself as it's made; anything else, she's at the card pointed at.)
  // (A card they name, in view, is where she is, even with the mouse resting on another; an open card stays hers.)
  const named = card ? null : namedOn(words);
  oliveStarts((slot && wantsNew(words)) || field ? null : named ?? here);
  // A card asked for at a place on the map: a mirror opens there, and it comes out of it as it's made.
  // (Only for something new: a removal or a change asked with the mouse on an empty place makes nothing there.)
  const many = countOf(words);
  let summon = slot && wantsNew(words) ? beginSummon(slot, a.name, call.face, undefined, many > 1 ? { n: many } : undefined) : 0;
  const { publish, refreshAssistants, assistantsNow } = await shared();
  const before = assistantsNow()?.find((x) => x.id === a.id)?.chat.length ?? 0;
  const ask = (text: string) => fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "talk", id: a.id, text, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, where, voice: true }) })
    .then(async (x) => ({ status: x.status, ...(await x.json()) })).catch(() => ({ ok: false, status: 0 }));
  const mine = ++asks;
  let text = words, r = await ask(text);
  // Still at the last request: the new words correct or add to it, so that one stops and the two go on as one (the
  // newest words win; the old one ends quietly).
  if (!r.ok && r.status === 409) {
    if (running) {
      replaced.add(running.n); text = `${running.words}\n(Then, while that was being done, they said:) ${words}`;
      // (A card being made at a place on the map: the mirror stays open for the request that carries it on.)
      if (!summon && running.summon) { summon = running.summon; takenSummons.add(summon); }
    }
    dlog("olive", "replacing the last request with:", text);
    await fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "stop", id: a.id }) }).catch(() => {});
    for (let i = 0; i < 40 && call.state !== "off"; i++) {
      await new Promise((res) => setTimeout(res, 500));
      const w = await fetch(`/api/assistants?live=${encodeURIComponent(a.id)}`).then((x) => x.json()).catch(() => null);
      if (w?.ok && !w.live) break;
    }
    r = await ask(text);
  }
  if (r.ok) running = { n: mine, words: text, summon };
  if (!r.ok) closeSummon(summon);
  else void sendPage(pageNow());
  if (!r.ok) return tell(id, r.error ? `It couldn't be passed on: ${r.error}` : "That couldn't be passed on just now: say so, and that it can be typed instead.");
  // Everyone showing the conversation (the Inbox, a card's panel) sees the request, and her at work.
  const list = assistantsNow();
  if (list && r.assistant) publish(list.map((x) => (x.id === a.id ? r.assistant : x)));
  set({ waiting: true });
  // (The first word about it comes a few seconds in: "On it" was just said.)
  let toldStep = "", toldAt = Date.now(), stepNow = "", stepSince = 0;
  // Her answer: asked for every second until she's done.
  let lines = Math.max(before + 1, (r.assistant as Assistant | undefined)?.chat.length ?? 0), hops = 0;
  for (let i = 0; i < 600 && call.state !== "off"; i++) {
    await new Promise((res) => setTimeout(res, 1000));
    if (replaced.has(mine)) { replaced.delete(mine); if (!takenSummons.delete(summon)) closeSummon(summon); return tell(id, "This was replaced by the teacher's newer words, now being done: say nothing about it."); }
    const w = await fetch(`/api/assistants?live=${encodeURIComponent(a.id)}&last=1`).then((x) => x.json()).catch(() => null);
    if (summon && w?.ok) summonLive(summon, w.live);
    // How it's going, said as it goes (a new step, now and then: not every second), so the call never goes quiet.
    const now = (w?.live?.steps as { text?: string }[] | undefined)?.at(-1)?.text;
    if (now && now !== call.step) set({ step: now });
    if (now !== stepNow) { stepNow = now ?? ""; stepSince = Date.now(); }
    // (Only a step that's taking a while is worth saying: a quick one is over before it's said, and is said after the
    // answer instead of before it.)
    if (now && now !== toldStep && Date.now() - toldAt > 8000 && Date.now() - stepSince > 3000) {
      toldStep = now; toldAt = Date.now();
      tell(id, `Progress, still working (say it in a few words, in your own way, and keep talking with the teacher if they speak): ${now}`);
    }
    if (!w?.ok || w.live || w.lines <= lines) continue;
    // (Her answer comes with the check itself, so she can say it at once; everything else catches up meanwhile.)
    const last: Assistant["chat"][number] | undefined = w.last ?? (await refreshAssistants(), assistantsNow()?.find((x) => x.id === a.id)?.chat.filter((l) => !l.call).at(-1));
    if (w.last) void refreshAssistants();
    if (running?.n === mine) running = null;
    set({ waiting: false, step: undefined });
    if (summon) summonAnswered(summon, !!last?.proposals?.length);
    if (!last || last.from !== "ai") return;
    // Words for the box they're in: typed in now, as they watch.
    // (Said once it's all typed in: not "done" while it's still being written.)
    if (last.write) { const typing = typeInto(last.write.field, last.write.text, { name: a.name, color: call.face?.color ?? "#4b56a8" }); if (typing) await typing; }
    // How the site looks, changed from her face; a door to a page for what she can't do from here.
    const her = { id: a.id, name: a.name, face: call.face ?? { color: "#4b56a8" } as Assistant["face"] };
    const asking = document.querySelector("[role=alertdialog]");
    oliveDoes(last, { who: her });
    // Something to show on this page: her pointer goes to it (another page is the door's).
    if (last.show && !last.show.go) showSpot(her, last.show);
    // (Olive v0.1: a press of hers isn't the end: once the page settles she sees what came up and goes on.)
    const pressed = pressedOf(last);
    if (v01() && pressed && !last.stopped && !last.failed && hops < 6) {
      hops++;
      // (Not said: each press read out, "Pressed Got it, going on", is noise. The screen shows it.)
      const g = await goOn(a.id, pressed);
      if (g.ok && !g.settled) { lines = (g.assistant as Assistant).chat.length; set({ waiting: true }); i = 0; continue; }
    }
    // Something waiting for their OK: her conversation opens on their screen at it (Do it is there), and a spoken yes does it.
    const waitingIds = await waitingFor(a.id, last.proposals);
    // (With the Inbox closed and the card on screen, the Do it box sits on the card itself: OkBox.)
    const onCards = waitingIds.length > 0 && okOnCards(a.id, waitingIds);
    if (waitingIds.length && !onCards) window.dispatchEvent(new CustomEvent("questhand:assistant", { detail: a.id, cancelable: true }));
    const ok = waitingIds.length ? ` (${waitingIds.length === 1 ? "One thing waits" : `${waitingIds.length} things wait`} for the teacher's OK. ${onCards ? "A Do it box is on the card on their screen" : "Your conversation is open on their screen with a Do it button"}, and they can just say yes. Ask them in a few words: yes?)` : "";
    // A press can bring up a question ("Update the saved copy?"): said with the answer, so she asks them about it.
    let then = "";
    if ((last.update || last.press) && !v01()) {
      await new Promise((res) => setTimeout(res, 1500));
      const q = document.querySelector("[role=alertdialog]"), b = q && q !== asking ? buttonsNow() : undefined;
      if (b) then = ` Then a question came up on their screen: “${b.in}”, with ${b.labels.map((l) => `“${l}”`).join(" and ")}. Ask them which; if they say, ask for that button to be pressed.`;
    }
    const v02 = (await labsNow()).includes("olive02");
    if (v02 && last.brief && await present(id, a, last.brief, `${ok}${then}`)) return;
    if (v02 && last.laptop) {
      // Something on her laptop: asked first ("want to see it?"); a spoken yes within ten seconds of asking opens it.
      tell(id, `${a.name}'s answer (it's done: say this now): ${speakable(last.text)}${ok} Then ask the teacher if they'd like to see it on your laptop now.`);
      await saidIt();
      stageWords = "";
      const job = last.laptop;
      for (let i = 0; i < 100 && call.state === "on"; i++) {
        await new Promise((r) => setTimeout(r, 100));
        if (YES.test(stageWords) && !NO.test(stageWords)) { window.dispatchEvent(new CustomEvent("questhand:laptop-open", { detail: job })); break; }
        if (NO.test(stageWords)) break;
      }
      return;
    }
    // She'd like to see their screen: a box under her face asks; she waits for their press.
    if (last.see && canSee() && !call.seeing) {
      seeFor = { id, words: text };
      set({ seeAsk: last.see });
      return tell(id, `${a.name}'s answer (say this now): ${speakable(last.text)} A box under your face on their screen asks whether they'll show you their screen: wait for them to press Share or Not now, and don't guess what's on it.`);
    }
    tell(id, `${a.name}'s answer (it's done: skip any progress you haven't said yet, and say this now): ${speakable(last.text)}${ok}${then}`);
    if (waitingIds.length) await heardOk(id, a.id, waitingIds);
    return;
  }
  if (running?.n === mine) running = null;
  set({ waiting: false, step: undefined });
  closeSummon(summon);
}

/** Begin a call with this assistant (one at a time). */
export async function startCall(a: Pick<Assistant, "id" | "name" | "face">) {
  if (call.state !== "off") return;
  // Hung up while it's still dialling (End, or pressing her again): from there on this attempt lets go of whatever it
  // has got (the microphone, the connection) instead of going on into a call nobody's in, with the microphone on.
  const gen = ++callGen;
  const gone = () => gen !== callGen;
  said = []; began = Date.now(); theirByeAt = 0;
  set({ state: "starting", id: a.id, name: a.name, face: a.face, caption: undefined, since: undefined, step: undefined, ending: false, ended: undefined });
  ring();
  try {
    // Which voice (ChatGPT's or Gemini's), before the microphone: each speaks its own events.
    const w = await fetch("/api/assistants/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id, which: true }) }).then((x) => x.json()).catch(() => ({ ok: false }));
    if (gone()) return;
    if (!w.ok) { toast(w.error ?? "The voice couldn’t start", { icon: "x", tone: "bad" }); return cleanup(); }
    vp = w.provider === "gemini" ? "gemini" : "openai";
    answeredCalls.clear(); sources.clear(); outbox = []; waitCall = null;
    const got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    if (gone()) { got.getTracks().forEach((t) => t.stop()); return; }
    mic = got;
    const stream = mic;
    const peer = new RTCPeerConnection();
    pc = peer;
    out = document.createElement("audio");
    out.autoplay = true;
    document.body.appendChild(out);
    peer.ontrack = (e) => { if (out) out.srcObject = e.streams[0]; meter(e.streams[0], "ai"); };
    stream.getTracks().forEach((t) => peer.addTrack(t, stream));
    meter(stream, "me");
    // (ChatGPT's voice: a line for their screen, H.264 first, empty until they share it.)
    if (vp === "openai") {
      try {
        const tr = peer.addTransceiver("video", { direction: "sendonly" });
        const codecs = RTCRtpSender.getCapabilities?.("video")?.codecs ?? [];
        const h264 = codecs.filter((c) => /h264/i.test(c.mimeType));
        if (h264.length) tr.setCodecPreferences([...h264, ...codecs.filter((c) => !/h264/i.test(c.mimeType))]);
        video = tr.sender;
      } catch { video = null; }
    }
    const ch = peer.createDataChannel(vp === "gemini" ? "events" : "oai-events");
    dc = ch;
    startPointing();
    const who = { id: a.id, name: a.name };
    if (vp === "gemini") {
      // Google answers on a channel of its own (also "events"), in binary: what's said goes back on the one last opened.
      const attach = (c: RTCDataChannel) => {
        c.binaryType = "arraybuffer";
        c.onopen = () => { dc = c; };
        c.onmessage = (m) => { try { geminiEvent(JSON.parse(typeof m.data === "string" ? m.data : new TextDecoder().decode(m.data)), who); } catch { /* not ours */ } };
      };
      attach(ch);
      peer.ondatachannel = (e) => attach(e.channel);
    }
    else ch.onmessage = (m) => {
      let e: Event;
      try { e = JSON.parse(m.data); } catch { return; }
      if (!e.type.endsWith(".delta")) dlog("voice", e.type, e.type === "error" ? e.error : e.type === "session.delegation.created" ? e.delegation : "");
      if (e.type === "session.started") { stopRing(); chime(); set({ state: "on", since: Date.now() }); note(`The teacher is on ${pageNow()}.`); }
      else if (e.type === "session.input_transcript.delta" && e.delta) {
        // (Everything they've said since the last request was handed on is kept: the voice's "mm-hmm" and "on it" in
        // between don't cut a request short. A new turn of theirs looks again at what they point at.)
        if (said.at(-1)?.from !== "me") beganSpeaking();
        heard = (heard + e.delta).slice(-1200);
        hear("me", e.delta);
        heardWords("me", e.delta);
        set({ caption: { who: "me", text: (call.caption?.who === "me" ? call.caption.text : "") + e.delta } });
      }
      else if (e.type === "session.output_transcript.delta" && e.delta) { hear("ai", e.delta); heardWords("ai", e.delta); checkPromise(who); set({ caption: { who: "ai", text: ((call.caption?.who === "ai" ? call.caption.text : "") + e.delta).slice(-240) } }); }
      else if (e.type === "session.delegation.created" && e.delegation) void handOn(e.delegation.id, who);
      else if (e.type === "session.closed") {
        // (Not hung up here: a minute with nobody speaking ends it on OpenAI's side. Said, so it isn't a mystery.)
        if (!call.ending) toast(`The call ended after a quiet minute. Call ${a.name} again to go on.`, { icon: "mic" });
        cleanup();
      }
      else if (e.type === "error") console.warn("[voice]", e.error?.message ?? e);
    };
    peer.onconnectionstatechange = () => { if (peer.connectionState === "failed") { toast("The voice connection dropped", { icon: "x", tone: "bad" }); cleanup(); } };
    await peer.setLocalDescription(await peer.createOffer());
    if (gone()) { peer.close(); stream.getTracks().forEach((t) => t.stop()); return; }
    // The whole offer, with its network candidates (a moment at most).
    await new Promise<void>((done) => { if (peer.iceGatheringState === "complete") return done(); const t = setTimeout(done, 2500); peer.addEventListener("icegatheringstatechange", () => { if (peer.iceGatheringState === "complete") { clearTimeout(t); done(); } }); });
    const r = await fetch("/api/assistants/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id, sdp: peer.localDescription?.sdp, page: pageNow() }) }).then((x) => x.json()).catch(() => ({ ok: false }));
    if (gone()) { peer.close(); stream.getTracks().forEach((t) => t.stop()); return; }
    if (!r.ok) { toast(r.error ?? "The voice couldn’t start", { icon: "x", tone: "bad" }); return cleanup(); }
    await peer.setRemoteDescription({ type: "answer", sdp: r.sdp });
  } catch (err) {
    if (gone()) return;
    toast(err instanceof DOMException && err.name === "NotAllowedError" ? "Allow the microphone to talk out loud" : "The voice couldn’t start", { icon: "x", tone: "bad" });
    cleanup();
  }
}

/** The words for closing the session (so it stops costing), in the voice's own events. */
const closing = () => (vp === "gemini" ? { event_type: "interaction.complete" } : { type: "session.close" });
/** Hang up: the session is closed (so it stops costing), then the connection. */
export function endCall() {
  if (dc?.readyState === "open") { send(closing()); setTimeout(cleanup, 2500); set({ ending: true, caption: undefined }); }
  else cleanup();
}
/** Their answer in the box under her face: Share (the browser asks which screen, window or tab) or Not now. */
export async function answerSee(yes: boolean) {
  const asked = seeFor; seeFor = null;
  set({ seeAsk: undefined });
  // (Said to the whole call, not the request: that one has had its answer.)
  const id = null;
  if (!yes) return tell(id, "The teacher chose not to show their screen. Say that's fine, in a few words, and help as well as you can without seeing it.");
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 5, max: 10 }, width: { max: 1920 }, height: { max: 1080 } }, audio: false });
    if (call.state !== "on" || !video) { s.getTracks().forEach((t) => t.stop()); return; }
    const t = s.getVideoTracks()[0];
    // (Stopped from the browser's own bar, or the window shared closes: she's told, and the box goes.)
    t.addEventListener("ended", () => { if (screen === s) stopSeeing(); });
    await video.replaceTrack(t);
    screen = s;
    set({ seeing: true });
    dlog("olive", "showing their screen");
    tell(id, `The teacher is showing you their screen now: you can see it. Look at it and help with what they asked${asked?.words ? ` (“${asked.words.slice(0, 300)}”)` : ""}: say what you see that matters, in a few words. Work on Questhand still goes to the backend.`);
  } catch {
    tell(id, "Their screen wasn't shared (they closed the browser's question). Say that's fine, in a few words, and help without seeing it.");
  }
}
/** Their answer to "Keep working?" after hanging up (Keep going, by itself after 8 seconds, or a press elsewhere). */
export function answerKeep(keep: boolean) {
  const k = call.keepAsk;
  if (!k) return;
  set({ keepAsk: undefined, afterCall: keep ? k.words : undefined });
  if (!keep) void stopWork(k.id);
}
/** Stop what she's working on (it ends where it is; what's done stays). */
export async function stopWork(id: string) {
  set({ afterCall: undefined });
  await fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "stop", id }) }).catch(() => {});
}
/** What she's working on, in a few words: what she was asked after a call, or the teacher's last request. */
async function workWords(id: string) {
  if (call.afterCall) return call.afterCall;
  const { assistantsNow } = await shared();
  return assistantsNow()?.find((x) => x.id === id)?.chat.findLast((l) => l.from === "me")?.text.replace(/\s+/g, " ").trim().slice(0, 120) ?? "";
}
/** Stop, from her menu: asked first, naming what she's at. */
async function askStop(a: { id: string; name: string }) {
  const words = await workWords(a.id);
  const ok = await askSure({ title: `Stop ${a.name}?`, body: <>{a.name} is working on {words ? <b>“{words}”</b> : "something you asked"}. What she's done so far stays.</>, confirm: "Stop", cancel: "Keep going", danger: true });
  if (ok) await stopWork(a.id);
}
/** Stop showing their screen (the Stop in the box under her face, or the browser's own). */
export function stopSeeing() {
  const was = !!screen;
  screen?.getTracks().forEach((t) => t.stop()); screen = null;
  void video?.replaceTrack(null).catch(() => {});
  set({ seeing: false });
  if (was && call.state === "on") note("The teacher stopped showing their screen: you can't see it any more. Don't describe it as if you still could.");
}
// Leaving the site (or reloading) hangs up too.
if (typeof window !== "undefined") window.addEventListener("pagehide", () => { if (dc?.readyState === "open") send(closing()); });

/**
 * Gemini Live's events, as the call needs them: connected (she's picked up), what each of them says (written down as
 * it's final), hand_on (a request to hand on), and the end. A quiet minute ends the call, as OpenAI's does.
 */
function geminiEvent(e: GEvent, who: { id: string; name: string }) {
  const t = e.event_type;
  if (t !== "output.transcript.delta" && t !== "output.audio.append") dlog("voice", t, t === "error" ? e.error : t === "function_call" ? e.arguments : "");
  if (t === "interaction.connected") {
    stopRing(); chime(); set({ state: "on", since: Date.now() }); note(`The teacher is on ${pageNow()}.`);
    lastSound = Date.now();
    clearInterval(quietTimer);
    quietTimer = window.setInterval(() => {
      if (call.state !== "on") return clearInterval(quietTimer);
      if (call.waiting || lv.me > 0.06 || lv.ai > 0.06) { lastSound = Date.now(); return; }
      if (Date.now() - lastSound > 60_000) { clearInterval(quietTimer); toast(`The call ended after a quiet minute. Call ${who.name} again to go on.`, { icon: "mic" }); endCall(); }
    }, 2000);
  }
  else if (t === "output.transcript.start" && e.transcript_id) sources.set(e.transcript_id, e.source ?? "model");
  else if (t === "output.transcript.delta" && e.text && e.transcription_type !== "interim") {
    lastSound = Date.now();
    const d = e.text;
    if (sources.get(e.transcript_id ?? "") === "user") {
      if (said.at(-1)?.from !== "me") beganSpeaking();
      heard = (heard + d).slice(-1200);
      hear("me", d); heardWords("me", d);
      set({ caption: { who: "me", text: (call.caption?.who === "me" ? call.caption.text : "") + d } });
    } else {
      hear("ai", d); heardWords("ai", d); checkPromise(who);
      set({ caption: { who: "ai", text: ((call.caption?.who === "ai" ? call.caption.text : "") + d).slice(-240) } });
    }
  }
  else if (t === "function_call" && e.name === "hand_on" && e.call_id) { lastSound = Date.now(); void handOn(e.call_id, who, e.arguments?.request); }
  // How it's going: what's waiting is said now; else the call is held until something comes (ten seconds at most:
  // Duplex 1 fills a longer wait with talk of its own).
  else if (t === "function_call" && e.name === "wait_for_result" && e.call_id) {
    if (waitCall) answerWait(NO_ANSWER_YET);
    // (Busy: a request is being worked on, or was handed on a moment ago and is still on its way.)
    const busy = () => call.waiting || Date.now() - delegatedAt < 15_000;
    waitCall = { id: e.call_id, timer: window.setTimeout(() => answerWait(busy() ? NO_ANSWER_YET : "Nothing is being worked on now."), busy() || outbox.length ? 10_000 : 1500) };
    flushOutbox();
  }
  else if (t === "function_call" && e.call_id) send({ event_type: "function_result", call_id: e.call_id, name: e.name, is_error: true, result: "There's no such tool: hand it on with hand_on." });
  else if (t === "interaction.completed" || t === "interaction.cancelled" || t === "interaction.requires_reconnection") {
    clearInterval(quietTimer);
    if (!call.ending) toast(`The call ended. Call ${who.name} again to go on.`, { icon: "mic" });
    cleanup();
  }
  else if (t === "error") console.warn("[voice]", e.error?.message ?? e);
}

/** The teacher's voice: four bars that rise as they speak, still when they don't. */
const Bars = () => (
  <span data-level="me" className="flex h-4 items-center gap-[3px]" aria-hidden="true">
    {[0.55, 1, 0.8, 0.45].map((k, i) => <i key={i} className="block h-4 w-[3px] rounded-full bg-[#4b56a8] transition-transform duration-75" style={{ transform: `scaleY(calc(0.2 + var(--lv, 0) * ${k * 0.8}))` }} />)}
  </span>
);

/** In the Inbox, while talking: what's being said, and End, in the reply box's place. */
export function VoiceBar() {
  const c = useCall();
  return (
    <div className="mt-3 flex flex-none items-center gap-2 rounded-[18px] border border-line bg-white p-1.5 pl-3 shadow-[0_4px_14px_-10px_rgba(20,20,18,0.35)]" role="status">
      <Bars />
      <p className="min-w-0 flex-1 truncate text-[13px] text-ink-2">
        {c.state === "starting" ? "Connecting…" : c.caption ? <>{c.caption.who === "me" ? "You: " : `${c.name}: `}{c.caption.text}</> : `Talking with ${c.name}. Just speak; point at things with the mouse.`}
      </p>
      <button type="button" onClick={endCall} className="press flex h-8 flex-none items-center gap-1.5 rounded-full bg-[#c4462f] px-3 text-[12.5px] font-medium text-white" aria-label={`Stop talking with ${c.name}`}>
        <Icon name="x" size={13} /> End
      </button>
    </div>
  );
}

/** How long "Keep working?" waits before it answers Keep going by itself. */
const KEEP_MS = 8000;
const skipSummoned = (el: Element) => el.hasAttribute("data-node") && summoning();

// ——— Olive at the top of every page: asleep until pressed; awake, she offers to write or to talk. ———
type Dock = { ai: boolean; voice: boolean; assistant: Pick<Assistant, "id" | "name" | "face"> | null };
let dock: Dock | null = null, asking: Promise<void> | null = null;
const dockSubs = new Set<() => void>();
// (Kept for the visit, as the teacher's photo is: her face is there with theirs on every page, not a moment after it.)
const DOCK_KEY = "qh-dock";
function dockNow() {
  if (dock === null && typeof window !== "undefined") { try { const s = sessionStorage.getItem(DOCK_KEY); if (s) dock = JSON.parse(s); } catch {} }
  return dock;
}
function loadDock(again = false) {
  if (asking && !again) return;
  asking = fetch("/api/assistants?dock=1").then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.ok) { dock = { ai: d.ai, voice: d.voice, assistant: d.assistant }; try { sessionStorage.setItem(DOCK_KEY, JSON.stringify(dock)); } catch {} dockSubs.forEach((f) => f()); } }).catch(() => {});
}
/** Whether talking out loud is there: it needs the teacher's OpenAI key (gpt-live). Without one, nothing about calls shows. */
export function useVoiceReady(): boolean {
  const d = useSyncExternalStore((f) => { dockSubs.add(f); return () => dockSubs.delete(f); }, dockNow, () => null);
  useEffect(() => { loadDock(); }, []);
  return !!d?.voice;
}
/** The Inbox, open at this assistant: here if the page has one, otherwise on Your courses. */
function openInboxAt(id: string, go: (href: string) => void) {
  const handled = !window.dispatchEvent(new CustomEvent("questhand:assistant", { detail: id, cancelable: true }));
  // (A page without an Inbox of its own, Settings or the Library: one opens here, over it, so they stay where they are.)
  if (!handled && window.dispatchEvent(new CustomEvent("questhand:inbox-here", { detail: id, cancelable: true }))) { go(`/?talk=${encodeURIComponent(id)}`); return; }
  // Text means writing to her: the box to write in has the keys, once it's there. (Left on the map, what they typed went
  // to the map's own keys: a sentence typed there once made eight cards.)
  let tries = 0;
  const focus = () => { const box = document.querySelector<HTMLTextAreaElement>('textarea[aria-label^="Tell "]'); if (box && !box.disabled) box.focus(); else if (tries++ < 40) requestAnimationFrame(focus); };
  requestAnimationFrame(focus);
}

/** By the teacher's photo on every page, when their AI is connected: their assistant, asleep. A press wakes her (she gets
 *  up) and offers Text (the Inbox, at her) and Call (talking out loud, with a ChatGPT or Gemini key). On a call she's awake and
 *  alive with it, and a press hangs up. */
// The dots between them: 3 rows of 9; how much each lights with the voice (the middle row a little lit all along).
const LINK_DOTS = Array.from({ length: 27 }, (_, i) => +(0.7 + ((i * 7919) % 13) / 8).toFixed(2));

/** How long the call has been on: 0:00, ticking. */
function CallClock({ since }: { since?: number }) {
  const took = () => (since ? Math.max(0, Math.floor((Date.now() - since) / 1000)) : 0);
  const [s, setS] = useState(took);
  useEffect(() => { const t = setInterval(() => setS(took()), 1000); return () => clearInterval(t); });
  return <span className="tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span>;
}

/** (Who's at work, for followWork: kept where onWork can read it.) */
function Worker({ who, toRef }: { who: { name: string; face?: { emoji?: string; svg?: string; color: string } }; toRef: React.RefObject<{ name: string; face?: { emoji?: string; svg?: string; color: string } } | null> }) {
  useEffect(() => { toRef.current = who; }, [who, toRef]);
  return null;
}

/** The Inbox on a page that has none of its own (Settings, the Library), drawn only once Text is pressed there. */
const InboxHere = lazy(() => import("../InboxCenter").then((m) => ({ default: m.InboxCenter })));
function useInboxHere(): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const f = (e: globalThis.Event) => { const x = (e as CustomEvent<string>).detail; if (!x) return; e.preventDefault(); setId(x);
      // (Once it's drawn, it opens at her: asked again until it's there to hear it.)
      let n = 0; const ask = () => { if (window.dispatchEvent(new CustomEvent("questhand:assistant", { detail: x, cancelable: true })) && n++ < 60) setTimeout(ask, 100); }; setTimeout(ask, 50); };
    window.addEventListener("questhand:inbox-here", f);
    return () => window.removeEventListener("questhand:inbox-here", f);
  }, []);
  return id;
}
export function OliveDock() {
  const here = useInboxHere();
  const c = useCall();
  const d = useSyncExternalStore((f) => { dockSubs.add(f); return () => dockSubs.delete(f); }, dockNow, () => null);
  const [awake, setAwake] = useState<false | "waking" | true>(false);
  // Working (here or on a call): and her steps, for the little list under her face.
  const [work, setWork] = useState<{ on: boolean; steps: LiveStep[] }>({ on: false, steps: [] });
  const worker = useRef<{ name: string; face?: { emoji?: string; svg?: string; color: string } } | null>(null);
  const onWork = useCallback((on: boolean, steps: LiveStep[]) => {
    setWork((w) => (!on && !w.on ? w : { on, steps }));
    // (A card she adds to a lesson on this map is built where it goes.)
    if (worker.current) followWork(worker.current.name, worker.current.face, on, steps);
  }, []);
  const working = work.on;
  // A card she's at (making one on the map, or working on one): what she's doing shows on it, so up here she only says
  // where she's at, unless that's off screen.
  const tag = useWorkTag();
  // Hung up: she goes back to bed (tucked in, a moment). Called while asleep: she gets up as it rings.
  const [tuck, setTuck] = useState(false);
  const [fromSleep, setFromSleep] = useState(false);
  const awakeNow = useRef<typeof awake>(false);
  useEffect(() => { awakeNow.current = awake; }, [awake]);
  const wasOn = useRef(false);
  const onNow = c.state !== "off" && !!c.face;
  useEffect(() => {
    if (wasOn.current && !onNow) {
      wasOn.current = false;
      const s = setTimeout(() => setTuck(true)), t = setTimeout(() => setTuck(false), 1800);
      return () => { clearTimeout(s); clearTimeout(t); };
    }
    // (A call from anywhere: Text and Call are put away, so she goes back to bed after it, not to them.)
    if (onNow && !wasOn.current) { const s = setTimeout(() => { setFromSleep(!awakeNow.current); setAwake(false); }); wasOn.current = true; return () => clearTimeout(s); }
    wasOn.current = onNow;
  }, [onNow]);
  // On a call, a moment of her own now and then: a wave as she picks up, a cheer when she's finished something.
  const [moment, setMoment] = useState<"hello" | "done" | null>(null);
  const busyNow = work.on || (onNow && !!c.waiting), wasBusy = useRef(false);
  useEffect(() => {
    if (!c.since) return;
    const s = setTimeout(() => setMoment("hello")), t = setTimeout(() => setMoment(null), 1600);
    return () => { clearTimeout(s); clearTimeout(t); };
  }, [c.since]);
  useEffect(() => {
    const was = wasBusy.current; wasBusy.current = busyNow;
    if (!was || busyNow || !onNow) return;
    const s = setTimeout(() => setMoment("done")), t = setTimeout(() => setMoment(null), 1500);
    return () => { clearTimeout(s); clearTimeout(t); };
  }, [busyNow, onNow]);
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  // "Keep working?" after hanging up: Keep going by itself after 8 seconds; a press elsewhere, or Esc, is Keep going too.
  const keepAt = c.keepAsk?.at;
  useEffect(() => {
    if (!keepAt) return;
    const t = setTimeout(() => answerKeep(true), Math.max(0, keepAt + KEEP_MS - Date.now()));
    const away = (e: PointerEvent) => { if (!(e.target as Element).closest?.("[data-keep-box]")) answerKeep(true); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") answerKeep(true); };
    window.addEventListener("pointerdown", away, true); window.addEventListener("keydown", esc);
    return () => { clearTimeout(t); window.removeEventListener("pointerdown", away, true); window.removeEventListener("keydown", esc); };
  }, [keepAt]);
  // (Working on alone after the call: once she's done, a few seconds on, she's just herself again.)
  useEffect(() => {
    if (!c.afterCall || working) return;
    const t = setTimeout(() => { if (call.afterCall) set({ afterCall: undefined }); }, 5000);
    return () => clearTimeout(t);
  }, [c.afterCall, working]);
  // (Asked again when they come back to the tab: a key added in Settings shows at once.)
  useEffect(() => { loadDock(); const f = () => { if (document.visibilityState === "visible") loadDock(true); }; document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, []);
  useEffect(() => {
    if (!awake) return;
    const t = awake === "waking" ? setTimeout(() => setAwake(true), 850) : undefined;
    // (Pressed where she is counts as on her, even under a card's dimmed backdrop: lib/hold's pressedOlive passes it on.)
    const off = (e: PointerEvent) => {
      const r = box.current?.getBoundingClientRect();
      const onHer = box.current?.contains(e.target as Node) || (r && e.clientX >= r.left - 4 && e.clientX <= r.right + 4 && e.clientY >= r.top - 4 && e.clientY <= r.bottom + 4);
      if (!onHer) setAwake(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAwake(false); };
    window.addEventListener("pointerdown", off); window.addEventListener("keydown", esc);
    return () => { if (t) clearTimeout(t); window.removeEventListener("pointerdown", off); window.removeEventListener("keydown", esc); };
  }, [awake]);
  const onCall = c.state !== "off" && !!c.face;
  const a = d?.assistant;
  if (!onCall && !(d?.ai && a)) return <><Mirror /><MagicLayer skip={skipSummoned} /></>;
  const who = onCall ? { id: c.id!, name: c.name!, face: c.face! } : { id: a!.id, name: a!.name, face: a!.face };
  // Where she's working (on whatever page this is), and a door she opened under her face.
  const hers = <><Mirror /><MagicLayer skip={skipSummoned} /><Worker who={who} toRef={worker} /><Presence id={who.id} face={<AssistantFace face={who.face} size={30} mood="working" />} onWork={onWork} /><PortalDoor go={router.push} />{here && <Suspense fallback={null}><InboxHere bare notes={[]} sections={[]} muteKey="notify-off:home" courseId="" courseTitle="" onClear={() => {}} assistants aiConnected={!!d?.ai} emptyText="No messages yet" /></Suspense>}</>;
  // Everything happens in the little space between the teacher's photo and her face: Text and Call when she's awake;
  // a signal running to her as it rings; dots lighting with their voices once she's on (the mouse on them: the time,
  // and her face turns into the ✕ to hang up); the signal running back as it ends.
  const stage = onCall ? (c.ending ? "hang" : c.state === "starting" ? "dial" : "on") : awake ? "awake" : "sleep";
  const busy = working || (onCall && !!c.waiting);
  /** At work on her own after a call (not listening any more): her laptop, not the ring. */
  const alone = !onCall && !!c.afterCall && busy;
  // Her list: the last thing she finished, and what she's at now (never empty while she works).
  const done = [...work.steps].reverse().find((x) => x.done && x.past)?.past;
  const now = [...work.steps].reverse().find((x) => !x.done)?.text ?? (onCall ? c.step : undefined) ?? "Working on it";
  const pick = (f: () => void) => { setAwake(false); f(); };
  const press = () => { if (onCall) endCall(); else setAwake((x) => (x ? false : "waking")); };
  const label = stage === "dial" ? `Calling ${who.name}: press to stop` : stage === "on" ? `Talking with ${who.name}: press to hang up` : stage === "hang" ? `Hanging up` : awake ? `${who.name}: press to let her sleep` : busy ? `${who.name} is working` : `${who.name} is asleep: press to wake her`;
  return (
    <div ref={box} data-olive-dock data-stage={stage} data-busy={busy || undefined} className="olive-d relative flex items-center">
      <span className="olive-slot relative flex-none" data-three={stage === "awake" && working && d?.voice ? "" : undefined} aria-live="polite">
        {stage === "awake" && (
          <span className="olive-slot-in gap-1.5">
            <button type="button" onClick={() => pick(() => openInboxAt(a!.id, router.push))} aria-label={`Write to ${who.name}`} data-tip="Text" data-tip-below="" className="olive-ghost"><Icon name="message" size={15} /></button>
            {d?.voice && <button type="button" onClick={() => pick(() => void startCall(a!))} aria-label={`Call ${who.name}`} data-tip="Call" data-tip-below="" className="olive-ghost olive-ghost-call"><Icon name="mic" size={15} /></button>}
            {working && <button type="button" data-stop-work onClick={() => pick(() => void askStop(a!))} aria-label={`Stop ${who.name}'s work`} data-tip="Stop working" data-tip-below="" className="olive-ghost olive-ghost-stop"><Icon name="stop" size={13} /></button>}
          </span>
        )}
        {(stage === "dial" || stage === "hang") && <span className={`olive-slot-in olive-signal ${stage === "hang" ? "olive-signal-back" : ""}`} aria-label={stage === "dial" ? "Calling" : "Hanging up"}>{LINK_DOTS.map((_, i) => <i key={i} style={{ "--c": i % 9 } as React.CSSProperties} />)}</span>}
        {stage === "on" && (
          <span className="olive-slot-in" aria-hidden="true">
            <span data-level="any" className="olive-link-dots">{LINK_DOTS.map((k, i) => <i key={i} style={{ "--k": k, "--c": i % 9, animationDelay: `${(i * 0.137) % 0.6}s` } as React.CSSProperties} />)}</span>
            <span className="olive-link-time"><CallClock since={c.since} /></span>
          </span>
        )}
      </span>
      <button type="button" onClick={press} aria-expanded={onCall ? undefined : !!awake} aria-label={label}
        className="olive-face press relative flex h-9 w-9 flex-none items-center justify-center rounded-full">
        {/* (Her face grows a little with her voice on a call; asleep, the mouse on her has her peep out, a star over her.) */}
        <span className={`olive-bed ${stage !== "sleep" || busy ? "olive-bed-up" : ""} ${stage === "on" ? "olive-speak" : ""}`} data-level={stage === "on" ? "ai" : undefined} data-tuck={tuck || undefined}>
          <AssistantFace face={who.face} size={32} mood={busy ? "working" : onCall ? (moment === "hello" ? "wave" : moment === "done" ? "done" : stage === "dial" ? (fromSleep ? "wake" : "idle") : stage !== "on" ? "idle" : c.caption?.who === "me" ? "listening" : c.caption?.who === "ai" ? "speaking" : "idle") : awake === "waking" ? "wake" : awake ? "wave" : "sleep"} />
          <span className="olive-quilt" aria-hidden="true" />
        </span>
        {busy && (alone ? <><span className="olive-lap-glow" aria-hidden="true" /><span className="olive-lap" data-after-call aria-hidden="true"><span className="olive-lap-lid" /><span className="olive-lap-base" /></span></>
          : <span className="olive-voice-ring olive-voice-working" aria-hidden="true" />)}
        {stage === "sleep" && !busy && <span className="olive-star" aria-hidden="true">✦</span>}
        {c.since && stage === "on" && <span key={c.since} className="olive-call-hello" aria-hidden="true" />}
        {(stage === "on" || stage === "dial") && <span className="olive-hangup-x" aria-hidden="true"><Icon name="x" size={15} /></span>}
      </button>
      {/* She sees their screen: a little green screen beside her, a red dot recording on its left; a press stops it. */}
      {onCall && stage === "on" && c.seeing && (
        <button type="button" data-seeing onClick={stopSeeing} aria-label={`${who.name} can see your screen: press to stop`} data-tip="Seeing your screen · press to stop" data-tip-below=""
          className="olive-seeing press ml-1.5 flex h-9 flex-none items-center gap-[3px] rounded-full px-1">
          <span className="olive-rec h-[6px] w-[6px] flex-none rounded-full bg-[#d23f2a]" aria-hidden="true" />
          <svg width="20" height="17" viewBox="0 0 20 17" aria-hidden="true" className="flex-none">
            <rect x="1" y="1" width="18" height="12" rx="2.5" fill="#e3f3e8" stroke="var(--color-ok)" strokeWidth="1.6" />
            <rect x="3.5" y="3.5" width="13" height="7" rx="1" fill="var(--color-ok)" opacity=".28" />
            <path d="M7 16h6M10 13v3" stroke="var(--color-ok)" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      )}
      {tag && (
        <span className="olive-tag absolute right-0 top-[38px] z-40 flex items-start gap-2" role="status">
          {!tag.seen && tag.go && (
            <button type="button" onClick={() => tag.go?.(router.push)} className="olive-tag-go press" aria-label="Go to the card she's working on" data-dir={tag.dir}>
              <Icon name="arrow" size={11} strokeWidth={2.2} />
            </button>
          )}
          <span className="olive-tag-say"><small>Working at</small><b>{tag.title}</b></span>
          <span className="olive-tag-hang" aria-hidden="true"><span className="olive-tag-card" style={tag.tint ? { ["--tint" as string]: tag.tint } : undefined}><i /><i /></span></span>
        </span>
      )}
      {!onCall && c.keepAsk && (
        <div data-keep-box className="olive-see absolute right-0 top-[44px] z-50 w-[252px] rounded-2xl border border-line bg-white p-3 text-left text-ink shadow-[0_18px_40px_-16px_rgba(20,20,18,0.55)]" role="dialog" aria-label="Call ended. Keep working?">
          <p className="text-[13px] font-semibold">Call ended. Keep working?</p>
          <p className="mt-1 text-[12px] leading-snug text-ink-3">{c.keepAsk.name} is still on “{c.keepAsk.words}”.</p>
          <div className="mt-2.5 flex justify-end gap-1.5">
            <button type="button" onClick={() => answerKeep(false)} className="btn btn-ghost press h-8 rounded-full px-3 text-[12.5px] text-[#c4462f]">Stop</button>
            <button type="button" onClick={() => answerKeep(true)} className="btn btn-dark press h-8 gap-1.5 rounded-full px-3 text-[12.5px]">
              <svg key={c.keepAsk.at} className="olive-keep-count" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="6" /></svg>Keep going
            </button>
          </div>
        </div>
      )}
      {onCall && stage === "on" && c.seeAsk && (
        <div data-see-box className="olive-see absolute right-0 top-[44px] z-50 w-[252px] rounded-2xl border border-line bg-white p-3 text-left text-ink shadow-[0_18px_40px_-16px_rgba(20,20,18,0.55)]" role="dialog" aria-label={`${who.name} would like to see your screen`}>
          <p className="flex items-center gap-1.5 text-[13px] font-semibold"><Icon name="screen" size={14} /> Show {who.name} your screen?</p>
          <p className="mt-1 text-[12px] leading-snug text-ink-3">{c.seeAsk.replace(/^./, (x) => x.toUpperCase())}. Only while you share; you pick what.</p>
          <div className="mt-2.5 flex justify-end gap-1.5">
            <button type="button" onClick={() => void answerSee(false)} className="btn btn-ghost press h-8 rounded-full px-3 text-[12.5px]">Not now</button>
            <button type="button" onClick={() => void answerSee(true)} className="btn btn-dark press h-8 rounded-full px-3 text-[12.5px]">Share screen</button>
          </div>
        </div>
      )}
      {busy && !(tag?.seen) && (
        <span className={`olive-list pointer-events-none absolute right-0 ${tag ? "top-[92px]" : "top-[42px]"} z-40 text-right text-[11.5px] leading-[1.55] whitespace-nowrap`} role="status">
          {done && <span key={done} className="olive-list-done block max-w-[260px] truncate">{done}</span>}
          <span key={now} className="olive-step olive-list-now block max-w-[260px] truncate">{now}{alone && <small className="text-ink-3"> · after our call</small>}</span>
        </span>
      )}
      {hers}
    </div>
  );
}

// (On a computer running Questhand to try it out: a spoken request, without a microphone, as if said with the mouse at
// x, y. The words go to the assistant exactly as a call hands them on.)
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
  (window as unknown as { qhSay: unknown }).qhSay = async (a: Pick<Assistant, "id" | "name" | "face">, words: string, x: number, y: number) => {
    set({ state: "on", id: a.id, name: a.name, face: a.face });
    mx = x; my = y; hovered = document.elementFromPoint(x, y); heard = words; beganSpeaking();
    await handOn("try", a);
    set({ state: "off" });
  };
  // (And any moment of a call, to look at it: qhCall({ state: "on", since: Date.now(), … }), or qhCall(null) to end.)
  (window as unknown as { qhCall: unknown }).qhCall = (c: Partial<Call> | null) => {
    if (c?.state === "starting") ring();
    if (c?.since) { stopRing(); chime(); }
    return c ? set(c) : cleanup();
  };
}
