"use client";
// The assistant's hand on the page. (1) Writing in a box: whatever box the teacher is in (or points at) when they ask,
// she types into, live, with her own cursor, from where their words stop; a click or a key in the box and the rest goes
// in at once. (2) What she changes while she works (a course's cover, a card on the map) changes through the magic
// mirror: a glass covers it, swirls, and it comes back new with a flash.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { dlog } from "@/lib/debuglog";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";
import { readA11y, saveA11y, type A11y } from "@/lib/prefs";
import { bareLabel, goUrl, type Go } from "@/lib/spots";
import { setCardWork, summoning } from "./Mirror";
import "./mirror.css";
import "./olive-v01.css";
import { zoomOf } from "@/lib/zoom";

// ——— While she's at work (the page's copy of the assistants says so): what changes now is her doing. ———
let busyUntil = 0;
type Seen = { live?: unknown; jobs?: { live?: unknown }[]; chat: { from: string; at: number }[] };
/** The assistants as the page has them now (AiAssistant's publish): is one at work, or did one just finish? */
export function noteAssistants(list: Seen[]) {
  const now = Date.now();
  for (const a of list) {
    if (a.live || a.jobs?.some((j) => j.live)) busyUntil = Math.max(busyUntil, now + 10_000);
    const last = a.chat.at(-1);
    if (last?.from === "ai") busyUntil = Math.max(busyUntil, last.at + 15_000);
  }
}
export const oliveBusy = () => Date.now() < busyUntil;
/** Something of hers is about to change on the page (a request handed on): watch for it from now. */
export type On = { course?: string; lesson?: string; card?: string; cards?: string[] };
/** The cards in view their words name by title (lib/olivefocus namedCards): where she starts when nothing's open or pointed at. */
export function namedOn(words: string): On | null {
  const course = location.pathname.match(/^\/teach\/([\w-]+)/)?.[1];
  if (!course) return null;
  const inView = [...document.querySelectorAll<HTMLElement>("[data-node][data-node-title]")].filter((n) => { const r = n.getBoundingClientRect(); return r.width > 2 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; });
  const ids = namedCards(words, inView.map((n) => ({ id: n.dataset.node!, title: n.dataset.nodeTitle! })));
  return ids.length === 1 ? { course, card: ids[0] } : ids.length ? { course, cards: ids } : null;
}
/** Where she's starting, known on the page before the server says (the card open, the one pointed at): she's there at once. */
let early: { on: On; at: number } | null = null;
export const oliveStarts = (on?: On | null) => {
  busyUntil = Math.max(busyUntil, Date.now() + 60_000);
  early = on && (on.card || on.lesson || on.course) ? { on, at: Date.now() } : null;
  window.dispatchEvent(new Event("olive-starts"));
};
/** The card open on screen, by its ids, and whether what's changed in it waits for Update (or, new, for Deal). */
export function openCardNow(): { course: string; card: string; waiting?: "update" | "deal"; boxes?: "update" } | undefined {
  const course = location.pathname.match(/^\/teach\/([\w-]+)/)?.[1], card = new URLSearchParams(location.search).get("card");
  const win = document.querySelector("[data-editor-window]");
  if (!course || !card || !win) return undefined;
  const w = win.querySelector<HTMLButtonElement>("[data-card-update]:not(:disabled)")?.dataset.cardUpdate;
  return { course, card, ...(w === "update" || w === "deal" ? { waiting: w } : {}) };
}
/** What's on screen to start on: the open card, or the card (or cover) under this element. */
export function startOn(el?: Element | null): On | null {
  const course = location.pathname.match(/^\/teach\/([\w-]+)/)?.[1];
  const open = new URLSearchParams(location.search).get("card");
  if (course && open && document.querySelector("[data-editor-window]")) return { course, card: open };
  const node = el?.closest<HTMLElement>("[data-node]");
  if (course && node?.dataset.node) return { course, card: node.dataset.node };
  const cover = el?.closest<HTMLElement>("[data-magic^='cover:']");
  if (cover) return { course: cover.dataset.magic!.slice(6) };
  // (Nothing so exact: nothing lit yet. A whole lesson or course lit for a moment, then narrowed, reads as her
  // wandering: she lights the exact thing once it's known.)
  return null;
}

// ——— The boxes she can write in. ———
const TEXTY = /^(text|search|email|url|tel|)$/;
type Box = HTMLInputElement | HTMLTextAreaElement | HTMLElement;
type Rich = { getMarkdown: () => string; commands: { setContent: (c: string, o: object) => void; focus: (p?: string) => void }; view: { coordsAtPos: (p: number) => { left: number; top: number; bottom: number } }; state: { doc: { content: { size: number } } }; setEditable?: (b: boolean) => void };
const richOf = (el: Element | null): Rich | null => ((el?.closest(".ProseMirror") as unknown as { editor?: Rich } | null)?.editor ?? null);
/** The box this is (or is in), if it's one you write words in. */
export function boxOf(el: Element | null): Box | null {
  if (!el) return null;
  const pm = el.closest(".ProseMirror");
  if (pm && (pm as HTMLElement).isContentEditable) return pm as HTMLElement;
  const b = el.closest("textarea, input") as HTMLInputElement | HTMLTextAreaElement | null;
  if (!b || b.disabled || b.readOnly || (b instanceof HTMLInputElement && !TEXTY.test(b.type))) return null;
  return b;
}
const textOf = (b: Box) => (b instanceof HTMLInputElement || b instanceof HTMLTextAreaElement ? b.value : richOf(b)?.getMarkdown() ?? b.innerText);
function labelOf(b: Box): string {
  const own = b.getAttribute("aria-label") || (b as HTMLInputElement).placeholder || (b.id ? document.querySelector(`label[for="${CSS.escape(b.id)}"]`)?.textContent : "") || b.closest("label")?.textContent || b.closest(".rich-editor")?.querySelector("[aria-label]")?.getAttribute("aria-label");
  const where = b.closest("[data-editor-window], [role=dialog], section")?.querySelector("input:not([type]), input[type=text], h1, h2, h3") as HTMLInputElement | null;
  const around = where ? (where.value || where.textContent || "").trim().slice(0, 60) : "";
  return [own?.trim().slice(0, 80), around && around !== own ? `in “${around}”` : ""].filter(Boolean).join(" ");
}
const boxes = new Map<string, WeakRef<Box>>();
let ids = 0;
/** A box, given an id for this request: what it's for and what it says. */
export function fieldFrom(b: Box | null) {
  if (!b) return undefined;
  const id = `f${++ids}`;
  boxes.set(id, new WeakRef(b));
  return { id, label: labelOf(b), text: textOf(b).slice(0, 6000), rich: !(b instanceof HTMLInputElement || b instanceof HTMLTextAreaElement) };
}

// ——— Her cursor: a bar in her colour, her name on a flag, and a glow round the box while she writes. ———
function caretAt(b: Box): { x: number; y: number; h: number } {
  const r = b.getBoundingClientRect();
  const rich = richOf(b);
  if (rich) { try { const c = rich.view.coordsAtPos(Math.max(0, rich.state.doc.content.size - 1)); return { x: c.left, y: c.top, h: Math.max(14, c.bottom - c.top) }; } catch { return { x: r.left + 12, y: r.top + 10, h: 18 }; } }
  // A copy of the box, laid out the same, to find where its last letter is.
  const cs = getComputedStyle(b), m = document.createElement("div");
  const area = b instanceof HTMLTextAreaElement;
  // The copy is drawn in <body>, at the box's own zoom (a bigger text size zooms the page: lib/zoom.ts), so its letters
  // are as big as the box's; its place and the box's scroll and line height come out on the screen.
  const z = zoomOf(b);
  for (const k of ["fontFamily", "fontSize", "fontWeight", "letterSpacing", "lineHeight", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderLeftWidth", "boxSizing", "textIndent", "wordSpacing"] as const) m.style[k] = cs[k];
  Object.assign(m.style, { position: "fixed", visibility: "hidden", zoom: String(z), left: `${r.left / z}px`, top: `${r.top / z}px`, width: `${r.width / z}px`, whiteSpace: area ? "pre-wrap" : "pre", overflowWrap: "break-word" });
  m.textContent = (b as HTMLInputElement).value;
  const end = document.createElement("span"); end.textContent = "​"; m.appendChild(end);
  document.body.appendChild(m);
  const e = end.getBoundingClientRect();
  m.remove();
  const lh = (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3) * z;
  return { x: Math.min(e.left - (area ? 0 : b.scrollLeft * z), r.right - 6), y: Math.min(e.top - b.scrollTop * z, r.bottom - lh - 2), h: lh };
}

const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
let writing: (() => void) | null = null;

/** Type this into the box (by its id): her cursor goes from where the words now stop, taking back what's to change,
 *  then writing the rest, at a pace you can read along with. */
export function typeInto(id: string, text: string, who: { name: string; color: string }): Promise<void> | false {
  const b = boxes.get(id)?.deref();
  if (!b || !b.isConnected) return false;
  handIs(who);
  let typed: () => void = () => {};
  const over = new Promise<void>((res) => { typed = res; });
  writing?.();
  const rich = richOf(b);
  const plain = b instanceof HTMLInputElement || b instanceof HTMLTextAreaElement;
  const setter = plain ? Object.getOwnPropertyDescriptor(b instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value")!.set! : null;
  const put = (s: string, last = false) => {
    if (plain) { setter!.call(b, s); b.dispatchEvent(new Event("input", { bubbles: true })); if (b instanceof HTMLTextAreaElement) b.scrollTop = b.scrollHeight; }
    // (A rich box tells its page only at the end: one change, not one per letter.)
    else if (rich) rich.commands.setContent(s, { contentType: "markdown", emitUpdate: last });
  };
  const from = textOf(b);
  let k = 0;
  while (k < from.length && k < text.length && from[k] === text[k]) k++;
  const erase = from.length - k, add = text.length - k;
  // The glow round the box, her cursor and its flag (on the page itself, over everything).
  const frame = document.createElement("div"), caret = document.createElement("div");
  frame.className = "olive-writing";
  caret.className = "olive-caret";
  caret.style.setProperty("--c", who.color);
  frame.style.setProperty("--c", who.color);
  caret.innerHTML = `<i></i><span></span>`;
  caret.querySelector("span")!.textContent = who.name;
  document.body.append(frame, caret);
  const place = () => {
    const r = b.getBoundingClientRect();
    Object.assign(frame.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
    const c = caretAt(b);
    Object.assign(caret.style, { left: `${c.x}px`, top: `${c.y}px`, height: `${c.h}px` });
  };
  b.scrollIntoView({ block: "nearest", behavior: "smooth" });
  // Taking back is quick; writing is about as fast as reading along (longer texts a little faster), within a few seconds.
  const tick = 33;
  const eraseSteps = still() ? 1 : Math.min(14, Math.max(1, erase));
  const writeMs = still() ? 0 : Math.max(900, Math.min(10_000, add * 18));
  const writeSteps = Math.max(1, Math.round(writeMs / tick));
  let step = 0, done = false;
  const finish = () => {
    if (done) return;
    done = true;
    clearInterval(timer);
    b.removeEventListener("pointerdown", finish); b.removeEventListener("keydown", finish);
    put(text, true);
    if (rich) rich.setEditable?.(true);
    writing = null;
    requestAnimationFrame(() => {
      place();
      // The flash: the box lights up and a glint runs across it, then her cursor goes.
      frame.classList.add("olive-writing-done");
      caret.classList.add("olive-caret-out");
      setTimeout(() => { frame.remove(); caret.remove(); }, 1300);
      // (Done when the flash has been seen.)
      setTimeout(typed, 500);
    });
  };
  writing = finish;
  b.addEventListener("pointerdown", finish); b.addEventListener("keydown", finish);
  if (rich) rich.setEditable?.(false);
  const timer = setInterval(() => {
    step++;
    if (step <= eraseSteps && erase) put(from.slice(0, from.length - Math.round((erase * step) / eraseSteps)));
    else {
      const w = step - (erase ? eraseSteps : 0);
      if (w >= writeSteps) return finish();
      // Whole words at a time, so half a word isn't shown as a misspelling.
      let n = k + Math.round((add * w) / writeSteps);
      const sp = text.indexOf(" ", n);
      if (sp > 0 && sp - n < 12) n = sp;
      put(text.slice(0, n));
    }
    place();
  }, tick);
  place();
  return over;
}

// ——— What she changes, through the mirror. ———
/** A glass over the thing (on the page itself), then the thing new, with a flash. */
function swap(el: Element) {
  const r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > innerHeight) return;
  const g = document.createElement("div");
  g.className = "magic-swap";
  const radius = getComputedStyle(el).borderRadius;
  Object.assign(g.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: radius && radius !== "0px" ? radius : "12px" });
  g.innerHTML = `<span class="magic-swap-rim"></span><span class="magic-swap-glass"><span class="mirror-swirl"></span><span class="mirror-ripple"></span></span><span class="magic-swap-bloom"></span><span class="magic-swap-glint"></span>`;
  document.body.appendChild(g);
  setTimeout(() => g.remove(), still() ? 400 : 2000);
}
const lastSwap = new WeakMap<Element, number>();
/** Watches the page while she works: a cover or a card she changed (or a card she added) comes through the mirror. */
export function MagicLayer({ skip }: { /** A card that's coming out of the pointed mirror instead. */ skip?: (el: Element) => boolean }) {
  useEffect(() => {
    const began = Date.now();
    const go = (el: Element) => {
      if (!oliveBusy() || Date.now() - began < 2500 || skip?.(el)) return;
      const t = lastSwap.get(el) ?? 0;
      if (Date.now() - t < 2500) return;
      lastSwap.set(el, Date.now());
      swap(el);
    };
    const mo = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "attributes" && m.oldValue && m.oldValue !== (m.target as Element).getAttribute("data-magic-v")) go(m.target as Element);
      }
      // New things: a card or two she added (not a whole map drawn again, a tab come back to).
      const fresh = list.flatMap((m) => [...m.addedNodes].flatMap((n) => (n instanceof Element ? (n.matches("[data-magic]") ? [n] : [...n.querySelectorAll("[data-magic]")]) : [])));
      if (fresh.length <= 3) fresh.forEach(go);
    });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-magic-v"], attributeOldValue: true });
    return () => mo.disconnect();
  }, [skip]);
  return null;
}
/** A short mark of what a thing looks like now (a changed mark: it changed). */
export function magicMark(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

// ——— How the site looks: changed from her face outward, a circle of the new look opening over the old. ———
type Look = Partial<A11y>;
/** Where her face is on the page (the dock), for things that come from her. */
export function faceAt(): { x: number; y: number } {
  const r = document.querySelector("[data-olive-dock]")?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth - 40, y: 28 };
}
export function applyLook(look: Look) {
  const next = { ...readA11y(), ...look };
  const go = () => saveA11y(next);
  const doc = document as Document & { startViewTransition?: (f: () => void) => { ready: Promise<void>; finished: Promise<void> } };
  if (!doc.startViewTransition || still()) return go();
  const { x, y } = faceAt(), r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const html = document.documentElement;
  html.classList.add("olive-look");
  const t = doc.startViewTransition(go);
  void t.ready.then(() => {
    html.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 1100, easing: "cubic-bezier(.65,0,.25,1)", pseudoElement: "::view-transition-new(root)" });
    // A ring of light running out ahead of it.
    const ring = document.createElement("div");
    ring.className = "olive-look-ring";
    Object.assign(ring.style, { left: `${x}px`, top: `${y}px` });
    document.body.appendChild(ring);
    ring.animate([{ width: "0px", height: "0px", opacity: 1 }, { width: `${r * 2}px`, height: `${r * 2}px`, opacity: 0 }], { duration: 1100, easing: "cubic-bezier(.65,0,.25,1)" }).finished.then(() => ring.remove(), () => ring.remove());
  }).catch(() => {});
  void t.finished.finally(() => html.classList.remove("olive-look"));
}

// ——— A door under her face, to a page for what can't be done from here. ———
type Door = { url: string; say: string; key: number };
let door: Door | null = null, doorKeys = 0;
const doorSubs = new Set<() => void>();
const putDoor = (d: Door | null) => { door = d; doorSubs.forEach((f) => f()); };
export const openDoor = (url: string, say: string) => putDoor({ url, say, key: ++doorKeys });
export const closeDoor = () => putDoor(null);
export const useDoor = () => useSyncExternalStore((f) => { doorSubs.add(f); return () => doorSubs.delete(f); }, () => door, () => null);

// ——— Her mouse: her own pointer (her colour, her name on it). It comes out of her face, glides to a thing and presses
// it for them, or points at it to show them where; then it goes back into her face. (Typing keeps her text cursor.) ———
type Hand = { name: string; color: string };
let hand: Hand = { name: "Olive", color: "#4b56a8" };
/** Whose hand it is (her name and colour on the pointer). */
export const handIs = (who?: { name: string; color?: string; face?: { color?: string } } | null) => {
  if (who) hand = { name: who.name, color: who.color || who.face?.color || "#4b56a8" };
};
let mouse: HTMLDivElement | null = null, mouseXY = { x: 0, y: 0 }, mouseRest = 0, mouseRun: Animation | null = null;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const at = (p: { x: number; y: number }) => `translate(${p.x}px, ${p.y}px)`;
function mouseNow(): HTMLDivElement {
  if (!mouse || !mouse.isConnected) {
    mouse = document.createElement("div");
    mouse.className = "olive-mouse";
    // The tip of the arrow is the element's top-left corner, so where it is is exactly where it points.
    mouse.innerHTML = `<b><svg viewBox="0 0 22 26" width="22" height="26" aria-hidden="true"><path d="M2 1.6v19.6l5.3-5 3.4 7.6 3.6-1.6-3.3-7.4 7.4-.3z"/></svg></b><span></span>`;
    mouseXY = faceAt();
    mouse.style.transform = at(mouseXY);
    document.body.appendChild(mouse);
  }
  mouse.style.setProperty("--c", hand.color);
  mouse.querySelector("span")!.textContent = hand.name;
  mouse.classList.remove("olive-mouse-out", "olive-mouse-point");
  clearTimeout(mouseRest);
  return mouse;
}
/** The pointer glides there (on a slight curve, quicker for short ways). */
async function glide(to: { x: number; y: number }) {
  const m = mouseNow(), from = mouseXY;
  mouseRun?.cancel();
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  const ms = still() ? 0 : Math.min(950, Math.max(380, 260 + d * 0.7));
  const bend = Math.min(80, d * 0.18), mid = { x: (from.x + to.x) / 2 + ((to.y - from.y) / (d || 1)) * bend, y: (from.y + to.y) / 2 - ((to.x - from.x) / (d || 1)) * bend };
  mouseXY = to;
  mouseRun = m.animate([{ transform: at(from) }, { transform: at(mid) }, { transform: at(to) }], { duration: ms, easing: "cubic-bezier(.5,0,.2,1)" });
  m.style.transform = at(to);
  // (Not waiting on the animation alone: a page in the background may not draw it, and her press mustn't wait for ever.)
  await Promise.race([mouseRun.finished.catch(() => {}), wait(ms + 60)]);
}
/** In a while, the pointer goes back into her face. */
export function mouseHome(after = 1600) {
  clearTimeout(mouseRest);
  mouseRest = window.setTimeout(async () => {
    if (!mouse) return;
    const m = mouse;
    m.classList.remove("olive-mouse-point");
    await glide(faceAt());
    if (m !== mouse) return;
    m.classList.add("olive-mouse-out");
    setTimeout(() => { if (m.classList.contains("olive-mouse-out")) { m.remove(); if (mouse === m) mouse = null; } }, 350);
  }, after);
}
/** Where on a thing the pointer goes: a little in from its middle, so the thing stays readable around it. */
const spotIn = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + Math.min(r.width * 0.55, r.width - 6), y: r.top + Math.min(r.height * 0.62, r.height - 4) }; };
/** Her pointer goes to it and presses it (a press you can see: it dips, a ring goes out), then goes home. */
export async function clickOn(el: HTMLElement) {
  el.scrollIntoView({ block: "nearest", inline: "nearest" });
  await wait(still() ? 0 : 120);
  await glide(spotIn(el));
  const m = mouseNow();
  await wait(still() ? 0 : 160);
  m.classList.add("olive-mouse-down");
  const p = spotIn(el), ring = document.createElement("div");
  ring.className = "olive-click";
  ring.style.setProperty("--c", hand.color);
  Object.assign(ring.style, { left: `${p.x}px`, top: `${p.y}px` });
  document.body.appendChild(ring);
  setTimeout(() => ring.remove(), 700);
  await wait(still() ? 0 : 130);
  el.click();
  m.classList.remove("olive-mouse-down");
  mouseHome(1100);
}
/** Her pointer goes to it and points (a little nudge toward it, again and again), and stays while it's being shown. */
export async function pointAt(el: Element, ms = 5000) {
  await glide(spotIn(el));
  mouseNow().classList.add("olive-mouse-point");
  mouseHome(ms);
}

type Line = { look?: Look; portal?: { go: Go; say: string }; show?: { go?: Go; say?: string }; update?: boolean; press?: string; set?: { field: string; value: string } };
// ——— The window in front (a question that came up, the open card's window): its buttons, by their words, so she can
// press the one they ask for. Never the Inbox, her own things, or the debug recorder. ———
// (Her own "shows you" bubble isn't a window of theirs: she never presses its Got it.)
// (Nor the Do it box on a card, OkBox: what waits for the teacher's OK is theirs to answer, never hers.)
const NOT_HERS = "[role=dialog][aria-label=Inbox], [data-olive-dock], [data-debug-recorder], .olive-door, [data-assistant-show], .ok-box";
function frontWindow(): HTMLElement | null {
  const open = [...document.querySelectorAll<HTMLElement>("[role=alertdialog], [role=dialog], [data-editor-window]")]
    .filter((d) => !d.closest(NOT_HERS) && d.getClientRects().length);
  // (A question on top of a card's window comes first.)
  return open.find((d) => d.getAttribute("role") === "alertdialog") ?? open.at(-1) ?? null;
}
/** A thing's words: its label, else its text, else its tooltip (an icon button with only a title). */
const wordsOf = (b: HTMLElement) => (b.getAttribute("aria-label") || b.innerText || b.getAttribute("title") || "").replace(/\s+/g, " ").trim().slice(0, 60);
const clipW = (x: string | null | undefined, n = 80) => (x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
/** Its state, when it has one (on, checked, selected, open, current): said in [brackets] after its words. */
function stateOf(b: HTMLElement): string {
  const s: string[] = [], p = b.getAttribute("aria-pressed"), c = b.getAttribute("aria-checked"), x = b.getAttribute("aria-expanded"), cur = b.getAttribute("aria-current");
  if (p === "true") s.push("on"); else if (p === "false") s.push("off");
  if (c === "true") s.push("checked"); else if (c === "false") s.push("not checked");
  if (b.getAttribute("aria-selected") === "true") s.push("selected");
  if (x === "true") s.push("open"); else if (x === "false" && b.getAttribute("aria-haspopup")) s.push("closed");
  if (cur && cur !== "false") s.push("current");
  return s.join(", ");
}
/** Where a thing is, to tell it from another with the same words: its lesson or card on the map, or what it's in. */
function contextOf(b: HTMLElement, own: string): string {
  const lesson = b.closest<HTMLElement>("[data-map-add]")?.dataset.mapAdd ?? b.closest<HTMLElement>("[data-lesson-band]")?.dataset.lessonBand;
  const lt = lesson ? document.querySelector(`[data-lesson-band="${CSS.escape(lesson)}"]`)?.getAttribute("data-lesson-title") : "";
  if (lt) return lt;
  const node = b.closest<HTMLElement>("[data-node]")?.dataset.nodeTitle;
  if (node) return node;
  for (let p = b.parentElement; p && p !== document.body; p = p.parentElement) {
    const l = p.getAttribute("aria-label");
    if (l && l !== own) return l;
    if (p.matches("li, tr, [data-row]")) { const t = clipW(p.innerText.replace(own, ""), 40); if (t) return t; }
    const h = p.querySelector(":scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > div > h2, :scope > div > h3");
    if (h?.textContent?.trim()) return h.textContent;
  }
  return "";
}
/** Words that name a thing, without its state and note: how a press is matched (lib/spots' bareLabel, on both sides). */
const bare = (s: string) => bareLabel(s).toLowerCase();
type Named = { el: HTMLElement; key: string; label: string; off?: boolean };
/** Things with the words she reads and presses them by: words used twice get where they are (Card · in “Lesson 2”),
 *  and then a number; then their state in [brackets] and, where the page says, what one is for. */
function named(els: HTMLElement[], words: (e: HTMLElement) => string = wordsOf, note: (e: HTMLElement) => string = noteOf, off?: Set<HTMLElement>): Named[] {
  const ws = els.map(words), count = new Map<string, number>(), seen = new Map<string, number>();
  for (const w of ws) count.set(w.toLowerCase(), (count.get(w.toLowerCase()) ?? 0) + 1);
  return els.map((el, i) => {
    let key = ws[i];
    if ((count.get(key.toLowerCase()) ?? 0) > 1) { const c = clipW(contextOf(el, key), 40); if (c && c.toLowerCase() !== key.toLowerCase()) key = `${key} · in “${c}”`; }
    const n = (seen.get(key.toLowerCase()) ?? 0) + 1;
    seen.set(key.toLowerCase(), n);
    if (n > 1) key = `${key} #${n}`;
    const st = stateOf(el), nt = note(el), isOff = !!off?.has(el);
    return { el, key, label: `${key}${st ? ` [${st}]` : ""}${nt ? ` (${nt})` : isOff ? " (off screen)" : ""}`, ...(isOff ? { off: true } : {}) };
  });
}
/** The best match for words she sent: the same words first, then words that start with them, then words that have them. */
function pick<T extends { key: string }>(all: T[], label: string): T | undefined {
  const want = bare(label);
  if (!want) return undefined;
  return all.find((x) => bare(x.key) === want) ?? all.find((x) => bare(x.key).startsWith(want)) ?? all.find((x) => bare(x.key).includes(want));
}
const pressables = (w: HTMLElement) => [...w.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")].filter((b) => b.getClientRects().length && wordsOf(b) && !b.closest(NOT_HERS));
/** The window in front and its buttons (for her to know what she can press for them). */
export function buttonsNow(): { in: string; labels: string[] } | undefined {
  const w = frontWindow();
  if (!w) return undefined;
  const labels = named(pressables(w), wordsOf, () => "").map((x) => x.label).slice(0, 24);
  if (!labels.length) return undefined;
  const title = (w.getAttribute("aria-label") || (w.querySelector("h1, h2, h3, #confirm-title") as HTMLElement | null)?.innerText || (w.querySelector("input:not([type]), input[type=text]") as HTMLInputElement | null)?.value || "").replace(/\s+/g, " ").trim().slice(0, 80);
  return { in: title || "a window", labels };
}

// ——— Their page in words, by what kind of page it is: short (a few hundred characters each). ———
const inView = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
/** Things that say they're the current one (a selected row, the open section, a pressed choice), outside windows. */
function currentIn(root: Element, n = 6): string[] {
  const out: string[] = [];
  for (const e of root.querySelectorAll<HTMLElement>("[aria-current]:not([aria-current=false]), [aria-selected=true]:not([role=tab]):not([role=gridcell]), [aria-pressed=true], [aria-checked=true]")) {
    if (e.closest(NOT_HERS) || e.closest("[data-editor-window]") || !inView(e)) continue;
    const w = wordsOf(e), c = clipW(e.closest("[aria-label]:not(button)")?.getAttribute("aria-label"), 30);
    if (w && !out.some((x) => x.startsWith(w))) out.push(c && c !== w ? `${w} (in ${c})` : w);
    if (out.length >= n) break;
  }
  return out;
}
const headingsIn = (root: Element, n = 6) => [...root.querySelectorAll<HTMLElement>("h1, h2, h3")].filter((h) => !h.closest(NOT_HERS) && !h.closest("[data-editor-window]") && inView(h)).map((h) => clipW(h.innerText, 50)).filter(Boolean).slice(0, n);
const alertsIn = (root: Element) => [...root.querySelectorAll<HTMLElement>("[role=alert]")].filter((e) => !e.closest(NOT_HERS) && inView(e)).map((e) => clipW(e.innerText, 120)).filter(Boolean).slice(0, 3);
/** A few of the page's fields and what they're set to (never a key's or a password's). */
const valuesIn = (root: Element, n = 8) => fieldThings(root).filter((x) => inView(x.el)).slice(0, n).map((x) => `${x.key} = ${x.value ?? "?"}`);
/** What kind of page this is, and what's on it that a picture would mostly be for, in a few lines. */
function pageLines(): string[] {
  const out: string[] = [], path = location.pathname, q = new URLSearchParams(location.search);
  const main = document.querySelector("main") ?? document.body;
  const join = (label: string, xs: string[]) => (xs.length ? `${label}: ${xs.join("; ")}` : "");
  if (/^\/teach\/[\w-]+$/.test(path)) {
    const tab = clipW(document.querySelector("[role=tablist]:not([data-editor-window] *) [role=tab][aria-selected=true]")?.textContent, 20) || ({ students: "Students", schedule: "Schedule", settings: "Settings" } as Record<string, string>)[q.get("tab") ?? ""] || "Map";
    out.push(`Course tab open: ${tab}`);
    if (tab === "Students") {
      const lesson = document.querySelector<HTMLSelectElement>("select[aria-label='Choose a lesson']");
      const who = clipW(document.querySelector<HTMLElement>("nav[aria-label=Students] [aria-current]")?.innerText, 40);
      const waiting = [...document.querySelectorAll("nav[aria-label=Students] button[title*='handed in']")].length;
      out.push([lesson ? `lesson “${clipW(lesson.selectedOptions[0]?.text, 50)}”` : "", who ? `student picked: ${who}` : "", waiting ? `${waiting} pieces of work wait for feedback in the class list` : ""].filter(Boolean).join(", "));
      const work = document.querySelector<HTMLElement>("#class-detail[data-work-card]");
      if (work) out.push(`Student work open: “${clipW(work.dataset.workCard, 60)}” by ${clipW(work.dataset.workStudent, 40)}${work.dataset.workWaiting && work.dataset.workWaiting !== "0" ? `, ${work.dataset.workWaiting} on this card wait for feedback` : ""}`);
      out.push(join("Sections", headingsIn(main, 6)));
    } else if (tab === "Schedule") {
      const rows = [...document.querySelectorAll<HTMLElement>("[aria-label=Schedule] [data-row]")];
      const shown = rows.filter(inView).slice(0, 10).map((r) => { const box = r.querySelector<HTMLElement>("input, button[aria-label^='Day of']"); return `${clipW(box?.getAttribute("aria-label")?.replace(/^Day of /, "") || r.innerText, 40)}: ${clipW(box instanceof HTMLInputElement ? box.value : box?.innerText, 24) || "no date"}`; });
      if (rows.length) out.push(`Schedule (${rows.length} rows${rows.length > shown.length ? `, ${shown.length} in view` : ""}): ${shown.join("; ")}`);
      const month = clipW(document.querySelector("[aria-label=Calendar] h2")?.textContent, 30);
      if (month) out.push(`Calendar showing ${month}`);
    } else if (tab === "Settings") {
      const part = clipW(document.querySelector("nav[aria-label=Settings] [aria-current]")?.textContent, 30);
      out.push(`Settings section: ${part || "the first"}; ${join("sections", [...document.querySelectorAll<HTMLElement>("nav[aria-label=Settings] button")].map((b) => clipW(b.getAttribute("aria-label") || b.innerText, 24)))}`);
      out.push(join("Set to", valuesIn(main, 8)));
    }
    if (q.get("card")) out.push(`Address names the card ${q.get("card")}`);
  } else if (path === "/") {
    const tiles = [...document.querySelectorAll<HTMLAnchorElement>("a[href^='/teach/']")].filter((a) => /^\/teach\/[\w-]+$/.test(a.getAttribute("href") ?? "") && !a.closest(NOT_HERS));
    if (tiles.length) out.push(`Your courses (${tiles.length}): ${tiles.slice(0, 10).map((a) => `“${clipW(a.querySelector(".line-clamp-2")?.textContent || a.innerText, 40)}” (${a.getAttribute("href")!.slice(7)})`).join(", ")}${tiles.length > 10 ? ", …" : ""}`);
    const del = [...document.querySelectorAll<HTMLElement>("button")].find((b) => /^Deleted courses/.test(wordsOf(b)));
    if (del) out.push(`Deleted courses: ${wordsOf(del)}${del.getAttribute("aria-expanded") === "true" ? " (open)" : ""}`);
    out.push(join("Headings", headingsIn(document.body, 5)));
  } else if (path.startsWith("/settings")) {
    const rows = [...document.querySelectorAll<HTMLElement>("section button[aria-expanded]")].filter((b) => !b.closest(NOT_HERS) && !b.closest("[role=dialog]") && !b.getAttribute("aria-haspopup")).map((b) => `${clipW(b.innerText, 50)}${b.getAttribute("aria-expanded") === "true" ? " (open)" : ""}`);
    out.push(rows.length ? `Settings rows: ${rows.join("; ")}` : `Settings section: ${location.hash.slice(1) || "the first"}`);
    const status = [...document.querySelectorAll<HTMLElement>("[role=status]")].filter((e) => !e.closest(NOT_HERS) && !e.closest("[data-olive-dock]") && e.getClientRects().length).map((e) => clipW(e.innerText, 60)).filter(Boolean).slice(0, 2);
    out.push(join("AI status", status));
    const keys = document.querySelector("[aria-label='Your AI keys']");
    if (keys) out.push(join("AI keys", [...keys.querySelectorAll<HTMLElement>(":scope > li")].map((li) => clipW(li.innerText, 70)).slice(0, 5)));
    const jobs = document.querySelector("[aria-label='What your AI does']");
    if (jobs) out.push(join("AI Custom", [...jobs.querySelectorAll<HTMLElement>(":scope > li")].map((li) => { const m = [...li.querySelectorAll<HTMLElement>("button[aria-haspopup=dialog]")].map((b) => clipW(b.getAttribute("aria-label"), 60)); const th = li.querySelector<HTMLSelectElement>("select"); return m.length ? `${m.join(", ")}${th ? `, ${th.getAttribute("aria-label")} ${clipW(th.selectedOptions[0]?.text, 16)}` : ""}` : clipW(li.innerText, 60); }).slice(0, 6)));
    out.push(join("Headings", headingsIn(document.body, 6)));
  } else if (path === "/library") {
    out.push(join("Library", headingsIn(document.body, 6)));
    const sel = document.querySelector<HTMLElement>("aside[aria-label]");
    if (sel) out.push(`Open: “${clipW(sel.getAttribute("aria-label"), 60)}”`);
  } else if (/^\/learn\//.test(path)) {
    const preview = q.get("preview") === "1";
    const who = clipW(document.querySelector("[data-preview-student]")?.getAttribute("data-preview-student") || document.querySelector("select[aria-label*='student' i]")?.querySelector("option:checked")?.textContent, 40);
    out.push(preview ? `Student View (the teacher trying the course as a student${who ? `: ${who}` : ""}; it is not their own page)` : "A student's page");
    out.push(join("Headings", headingsIn(document.body, 5)));
  } else {
    out.push(join("Headings", headingsIn(document.body, 5)));
  }
  const now = currentIn(main === document.body ? document.body : main.parentElement ?? main);
  if (now.length) out.push(`Picked or on now: ${now.join("; ")}`);
  const al = alertsIn(document.body);
  if (al.length) out.push(`Errors or warnings shown: ${al.map((x) => `“${x}”`).join(", ")}`);
  return out.filter(Boolean).map((l) => l.slice(0, 420));
}
/** The Inbox: whether it's open and covering part of the page, and which assistant's conversation is open (never what's in it). */
function inboxLine(): string {
  const box = document.querySelector<HTMLElement>("[role=dialog][aria-label=Inbox]");
  if (!box?.getClientRects().length) return "The Inbox is closed.";
  const docked = !!box.closest("[data-inbox-docked]"), w = Math.round(box.getBoundingClientRect().width);
  const talk = box.querySelector("[aria-current=page]")?.textContent?.replace(/\s+/g, " ").trim().slice(0, 40);
  return `The Inbox is open, ${docked ? `docked beside the page (${w}px of the right side)` : `over the right side of the page (${w}px wide; the page under it is dimmed)`}${talk ? `, at “${talk}”` : ""} (what's in it isn't shown to you).`;
}
/** Their screen in a few lines of words (what a picture would mostly be used for, at a small part of its cost): the
 *  page and its tab, the window in front (its question, words and buttons), the open card, what's in view on the map,
 *  and a message that just came up. How it looks (colours, pictures) is look_at_page's. */
export function screenNow(): string {
  const t = clipW;
  const vis = inView;
  const out: string[] = [];
  const h1 = t(document.querySelector("main h1, h1")?.textContent);
  const q = new URLSearchParams(location.search), qs = ["tab", "preview", "card", "section"].filter((k) => q.get(k)).map((k) => `${k}=${q.get(k)}`).join("&");
  out.push(`Page: ${location.pathname}${qs ? `?${qs}` : ""}${location.hash ? location.hash : ""}${h1 ? ` “${h1}”` : ""}`);
  // (The short lines first: the map's list can be long, and what's past the end is cut.)
  out.push(...pageLines(), inboxLine());
  const w = frontWindow();
  if (w && w.getAttribute("role") === "alertdialog") {
    const said = t(w.innerText, 400), b = buttonsNow();
    out.push(`A question is up, in front of everything: “${said}”${b ? ` (buttons: ${b.labels.map((l) => `“${l}”`).join(", ")})` : ""}`);
  } else if (w && !w.matches("[data-editor-window]")) out.push(`Window in front: “${t(w.getAttribute("aria-label") || w.querySelector("h1, h2, h3")?.textContent, 60)}”`);
  const ed = document.querySelector<HTMLElement>("[data-editor-window]");
  if (ed) {
    const title = t((ed.querySelector("input:not([type]), input[type=text]") as HTMLInputElement | null)?.value || ed.querySelector("[data-card-title], h3")?.textContent);
    const tabs = [...ed.querySelectorAll("[role=tab]")].map((x) => `${t(x.textContent, 20)}${x.getAttribute("aria-selected") === "true" ? " (open)" : ""}`).filter(Boolean);
    const up = ed.querySelector<HTMLButtonElement>("[data-card-update]");
    out.push(`Card window open: “${title}”${tabs.length ? `; tabs ${tabs.join(", ")}` : ""}${up ? (up.disabled ? "; nothing waits for Update" : `; changes wait for ${up.dataset.cardUpdate === "deal" ? "Deal" : "Update"}`) : ""}`);
  } else {
    const all = [...document.querySelectorAll<HTMLElement>("[data-lesson-band]")], bands = all.filter(vis);
    // (The label beside a card on the map, CourseMap's data-hold: Hold, Undealt, or Edited (changes not updated yet).)
    const held = (id: string) => { const w = document.querySelector<HTMLElement>(`[data-hold="${CSS.escape(id)}"]`)?.innerText.trim(); return w === "Hold" ? " (on Hold)" : w === "Undealt" ? " (Undealt: back from the trash, not dealt)" : w === "Edited" ? " (Edited: changes wait for Update)" : ""; };
    if (bands.length) {
      const cards = (b: HTMLElement) => [...document.querySelectorAll<HTMLElement>(`[data-node-lesson="${CSS.escape(b.dataset.lessonBand!)}"]`)].filter(vis).map((n) => `“${t(n.dataset.nodeTitle, 40)}” (${n.dataset.node})${held(n.dataset.node!)}`);
      // (With their ids, so a card in view is changed at once, without reading the course to find it.)
      out.push(`On the map, in view (card and lesson ids are real, for your tools): ${bands.slice(0, 6).map((b) => { const c = cards(b); return `lesson “${t(b.dataset.lessonTitle, 40)}” (${b.dataset.lessonBand})${c.length ? `: ${c.slice(0, 8).join(", ")}${c.length > 8 ? ` +${c.length - 8}` : ""}` : ""}`; }).join("; ")}${bands.length > 6 ? `; +${bands.length - 6} more lessons` : ""}`);
    }
    // (Lessons off screen: a press on something in one scrolls the map to it.)
    const off = all.filter((b) => !vis(b));
    if (off.length) out.push(`Off screen on the map: ${off.slice(0, 8).map((b) => `“${t(b.dataset.lessonTitle, 30)}”`).join(", ")}${off.length > 8 ? ` +${off.length - 8}` : ""}`);
  }
  const toast = [...document.querySelectorAll<HTMLElement>(".toaster .toast-in .line-clamp-2.opacity-100")].filter(vis).map((x) => t(x.innerText, 120)).find(Boolean);
  if (toast) out.push(`Message just shown: “${toast}”`);
  return out.filter(Boolean).join("\n").slice(0, 3600);
}
/** A button in the window in front, by its words, pressed for them as they watch. */
export function pressButton(label: string): boolean {
  const w = frontWindow();
  const b = w && pick(named(pressables(w), wordsOf, () => ""), label);
  if (!b) return false;
  clicking = clickOn(b.el);
  return true;
}
// ——— Olive v0.1 (lib/labs "olive01"): she reads the whole page, presses anything on it by its words, and goes on by
// herself after a press. Off, none of this runs. ———
let labsCache: string[] | null = null, labsAsk: Promise<string[]> | null = null;
/** Her last press, still on its way (her pointer travels to the button first): waited for before she looks again. */
let clicking: Promise<unknown> = Promise.resolve();
/** What's being tried out on this account (asked once per page). */
export function labsNow(): Promise<string[]> {
  if (labsCache) return Promise.resolve(labsCache);
  return (labsAsk ??= fetch("/api/assistants?dock=1").then((r) => r.json()).then((j) => {
    labsCache = Array.isArray(j?.labs) ? j.labs : [];
    // (Olive v0.1's look on the page: her work light, the tag under a card, the bar on a window.)
    document.documentElement.classList.toggle("olive-v01", !!labsCache?.includes("olive01"));
    return labsCache!;
  }).catch(() => (labsCache = [])));
}
export const v01 = () => !!labsCache?.includes("olive01");
/** What a thing on the page is, when the page says (data-olive), for her to know before she presses it. */
const noteOf = (b: HTMLElement) => (b.closest<HTMLElement>("[data-olive]")?.dataset.olive ?? "").replace(/\s+/g, " ").trim().slice(0, 90);
const ANY = "button:not(:disabled), [role=button]:not([aria-disabled=true]), [role=tab], [role=menuitem], a[href]";
const visible = (e: Element) => inView(e) && getComputedStyle(e).visibility !== "hidden";
/** On the page but scrolled away (a lesson off the edge of the map, the end of a long list): still there to press. */
const laidOut = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== "hidden"; };
/** Everything on their page she can press, by its words: the window in front first, then the rest of the page in view,
 *  then (when `all`) what's on the page but scrolled out of view. */
function pageThings(all = false): { els: HTMLElement[]; off: Set<HTMLElement> } {
  const w = frontWindow();
  const inFront = w ? [...w.querySelectorAll<HTMLElement>(ANY)] : [];
  // (A question in front of everything: only its buttons can be pressed.)
  const rest = w?.getAttribute("role") === "alertdialog" ? [] : [...document.querySelectorAll<HTMLElement>(ANY)].filter((e) => !w?.contains(e));
  const ok = (b: HTMLElement) => wordsOf(b) && !b.closest(NOT_HERS);
  const seen = [...inFront, ...rest].filter((b) => visible(b) && ok(b));
  const off = all ? rest.filter((b) => !visible(b) && laidOut(b) && ok(b)).slice(0, 400) : [];
  return { els: [...seen, ...off], off: new Set(off) };
}
/** The things she can press, said as their words (with their state, and what one is for, where the page tells); a few
 *  that are scrolled out of view last. */
export function pressablesNow(): string[] {
  const { els, off } = pageThings(true);
  const all = named(els, wordsOf, noteOf, off);
  return [...all.filter((x) => !x.off).slice(0, 70), ...all.filter((x) => x.off).slice(0, 20)].map((x) => x.label);
}
/** Anything on the page, by its words, pressed for them as they watch: the window in front first. (Scrolled out of
 *  view: it's scrolled to first.) */
export function pressByName(label: string): boolean {
  const { els, off } = pageThings(true);
  const b = pick(named(els, wordsOf, noteOf, off), label)?.el;
  if (!b) return false;
  clicking = clickOn(b);
  if (b.getAttribute("aria-haspopup")) opened = b;
  return true;
}

// ——— Fields she can set for them (a menu, a switch, a date, a number, a line of text), by their label. ———
type FieldEl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const NOT_TYPES = /^(hidden|password|file|submit|button|image|reset|color)$/;
/** Never a key, a password or a code: those are the teacher's to type. */
const SECRET = /\b(api key|key|token|password|secret|passcode|code to)\b/i;
function fieldWords(f: HTMLElement): string {
  const el = f as FieldEl;
  const lab = f.getAttribute("aria-label") || (el.labels?.[0]?.innerText ?? "") || f.getAttribute("title") || (el as HTMLInputElement).placeholder || f.getAttribute("name") || "";
  return clipW(lab, 60);
}
function fieldValue(f: FieldEl): string {
  if (f instanceof HTMLSelectElement) return `“${clipW(f.selectedOptions[0]?.text, 40)}”`;
  if (f instanceof HTMLInputElement && (f.type === "checkbox" || f.type === "radio")) return f.checked ? "checked" : "not checked";
  // (A long text's words are its writer's: how long it is, not what it says.)
  if (f instanceof HTMLTextAreaElement) return f.value.trim() ? `${f.value.trim().split(/\s+/).length} words written` : "empty";
  return f.value ? `“${clipW(f.value, 40)}”` : "empty";
}
const kindOf = (f: FieldEl) => (f instanceof HTMLSelectElement ? "menu" : f instanceof HTMLTextAreaElement ? "text" : f.type === "checkbox" ? "checkbox" : f.type === "radio" ? "choice" : f.type === "range" ? "slider" : ["date", "time", "datetime-local", "number", "month", "week"].includes(f.type) ? f.type : "text");
type FieldThing = Named & { el: FieldEl; kind: string; value?: string; options?: string[]; front?: boolean };
function fieldThings(root: Element = document.body, all = false): FieldThing[] {
  const w = frontWindow();
  const els = [...root.querySelectorAll<FieldEl>("select, input, textarea")].filter((f) => {
    if (f.disabled || (f instanceof HTMLInputElement && (NOT_TYPES.test(f.type) || f.readOnly)) || f.closest(NOT_HERS) || f.closest(".ProseMirror")) return false;
    const r = f.getBoundingClientRect();
    // (A menu drawn over by its own words, like Thinking, is there all the same: see-through, but its size is real.)
    if (r.width < 1 || r.height < 1 || getComputedStyle(f).visibility === "hidden") return false;
    const words = fieldWords(f);
    return !!words && !SECRET.test(words) && (all || inView(f));
  });
  // (A question in front of everything: only its own fields.)
  const ask = w?.getAttribute("role") === "alertdialog";
  const list = (ask ? els.filter((f) => w!.contains(f)) : els).sort((a, b) => Number(!!w?.contains(b)) - Number(!!w?.contains(a)));
  return named(list, fieldWords, () => "").map((x) => {
    const f = x.el as FieldEl;
    return { ...x, el: f, kind: kindOf(f), value: fieldValue(f), ...(f instanceof HTMLSelectElement ? { options: [...f.options].map((o) => clipW(o.text, 40)).slice(0, 14) } : {}), ...(w?.contains(f) ? { front: true } : {}) };
  });
}
export type SetField = { name: string; kind: string; value?: string; options?: string[]; front?: boolean };
/** The fields she can set for them now: the window in front's always; the whole page's with Olive v0.1 (as pressing). */
export function fieldsNow(): SetField[] | undefined {
  const list = fieldThings(document.body, v01()).filter((x) => x.front || v01()).slice(0, 36);
  let size = 0;
  const out: SetField[] = [];
  for (const x of list) {
    const f: SetField = { name: x.key, kind: x.kind, ...(x.value ? { value: x.value } : {}), ...(x.options ? { options: x.options } : {}), ...(x.front ? { front: true } : {}) };
    size += JSON.stringify(f).length;
    if (size > 4500) break;
    out.push(f);
  }
  return out.length ? out : undefined;
}
/** Set a field's value the way a person would, so the page (React) hears it: input and change, then it's left. */
function setValue(f: FieldEl, value: string): boolean {
  const v = value.trim();
  if (f instanceof HTMLInputElement && (f.type === "checkbox" || f.type === "radio")) {
    const want = f.type === "radio" || !/^(false|off|no|unchecked|not checked|0)$/i.test(v);
    if (f.checked !== want) f.click();
    return true;
  }
  let to = v;
  if (f instanceof HTMLSelectElement) {
    const o = [...f.options].find((x) => x.text.trim().toLowerCase() === v.toLowerCase() || x.value.toLowerCase() === v.toLowerCase()) ?? [...f.options].find((x) => x.text.toLowerCase().includes(v.toLowerCase()));
    if (!o) return false;
    to = o.value;
  }
  const proto = f instanceof HTMLSelectElement ? HTMLSelectElement.prototype : f instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  f.focus();
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(f, to);
  f.dispatchEvent(new Event("input", { bubbles: true }));
  f.dispatchEvent(new Event("change", { bubbles: true }));
  // (Text and dates are kept when the box is left, on some pages: it's left, as a person would, once the page has
  // taken the new value in: left at once, it would keep the old one.)
  // (A window that isn't in front sends no blur of its own: then the page is told it was left all the same.)
  if (!(f instanceof HTMLSelectElement)) setTimeout(() => {
    if (document.activeElement !== f) return;
    let left = false;
    const heard = () => { left = true; };
    f.addEventListener("focusout", heard, { once: true });
    f.blur();
    f.removeEventListener("focusout", heard);
    if (!left) { f.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); f.dispatchEvent(new FocusEvent("blur")); }
  }, 120);
  return true;
}
/** A field, by its label, set for them as they watch: her pointer goes to it and it changes. False: no such field, or
 *  no such choice in it. */
export function setField(name: string, value: string): boolean {
  const hit = pick(fieldThings(document.body, true).filter((x) => x.front || v01()), name);
  if (!hit) return false;
  if (hit.el instanceof HTMLSelectElement && !setValueCheck(hit.el, value)) return false;
  clicking = (async () => {
    hit.el.scrollIntoView({ block: "nearest", inline: "nearest" });
    await wait(still() ? 0 : 120);
    await glide(spotIn(hit.el));
    await wait(still() ? 0 : 160);
    setValue(hit.el, value);
    mouseHome(1100);
  })();
  return true;
}
const setValueCheck = (f: HTMLSelectElement, v: string) => [...f.options].some((x) => x.text.trim().toLowerCase() === v.trim().toLowerCase() || x.value.toLowerCase() === v.trim().toLowerCase() || x.text.toLowerCase().includes(v.trim().toLowerCase()));

// ——— What the teacher last had in hand on the page (outside the Inbox): for typed words, as a call has it spoken. ———
let lastBox: Element | null = null, boxAt = 0, lastPressed: { el: Element; at: number } | null = null, lastSel: { text: string; at: number } | null = null, tracking = false;
function track() {
  if (tracking || typeof document === "undefined") return;
  tracking = true;
  document.addEventListener("focusin", (e) => { const t = e.target as Element; if (t?.closest && !t.closest(NOT_HERS) && !t.closest('[aria-label^="Tell "]') && boxOf(t)) { lastBox = t; boxAt = Date.now(); } }, true);
  document.addEventListener("pointerdown", (e) => { const t = e.target as Element; if (t?.closest && !t.closest(NOT_HERS) && !t.closest('[aria-label^="Inbox"]')) { lastPressed = { el: t, at: Date.now() }; if (boxOf(t) && !t.closest('[aria-label^="Tell "]')) { lastBox = t; boxAt = Date.now(); } } }, true);
  document.addEventListener("selectionchange", () => {
    const s = document.getSelection(), at = s?.anchorNode instanceof Element ? s.anchorNode : s?.anchorNode?.parentElement;
    if (!at || at.closest(NOT_HERS)) return;
    const text = s?.toString().replace(/\s+/g, " ").trim() ?? "";
    lastSel = text ? { text: text.slice(0, 400), at: Date.now() } : null;
  });
}
if (typeof window !== "undefined") track();
/** For typed words: what they last pressed on the page (said by `describe`), words they'd selected, and the box they
 *  were last writing in, as a call sends them. */
export function typedWhere(describe: (el: Element | null) => string): { pointing?: string; field?: ReturnType<typeof fieldFrom>; boxes?: boolean } {
  const fresh = (at: number) => Date.now() - at < 10 * 60_000;
  const p = lastPressed && lastPressed.el.isConnected && fresh(lastPressed.at) ? describe(lastPressed.el) : "";
  const sel = lastSel && fresh(lastSel.at) ? `words they've selected: “${lastSel.text}”` : "";
  const box = lastBox?.isConnected && fresh(boxAt) ? boxOf(lastBox) : null;
  const field = box ? fieldFrom(box) : undefined;
  const pointing = [p ? `the last thing they pressed on the page: ${p}` : "", sel].filter(Boolean).join("; ");
  return { ...(pointing ? { pointing } : {}), ...(field ? { field, boxes: !!box?.closest("[data-editor-window]") } : {}) };
}
/** A menu she opened to look in ("More actions"): closed again when she's done, unless she's gone on from it. */
let opened: HTMLElement | null = null;
function closeHerMenu() {
  const b = opened; opened = null;
  if (b?.isConnected && b.getAttribute("aria-expanded") === "true") b.click();
}
/** Wait until the page stops changing after a press (a window opening, a question coming up): at most `max` ms. */
export function settled(max = 2200, quiet = 450): Promise<void> {
  return new Promise((res) => {
    let t = setTimeout(done, quiet + 350);
    const cap = setTimeout(done, max);
    const mo = new MutationObserver(() => { clearTimeout(t); t = setTimeout(done, quiet); });
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
    function done() { mo.disconnect(); clearTimeout(t); clearTimeout(cap); res(); }
  });
}
/** Where they are now, as sent with what they say (and after a press of hers). */
export function whereNow(look?: unknown) {
  const editor = document.querySelector("[data-editor-window]");
  const fields = fieldsNow();
  return { path: location.pathname, query: location.search.slice(0, 200), editor: !!editor, tab: editor?.querySelector("[role=tab][aria-selected=true]")?.textContent?.trim(), ...(look ? { look } : {}), buttons: buttonsNow(), screen: screenNow(), ...(openCardNow() ? { open: openCardNow() } : {}), ...(fields ? { fields } : {}), ...(v01() ? { pressable: pressablesNow() } : {}) };
}
/** What she did on the page in a turn, said as the press she goes on from (a field set counts as one). */
export const pressedOf = (l: Line): string | undefined => (l.update ? "Update" : l.press ?? (l.set ? `Set “${l.set.field}” to “${l.set.value}”`.slice(0, 80) : undefined));
/** After a press of hers: wait for the page to settle, then she goes on with the same piece of work, seeing what came up. */
export async function goOn(id: string, pressed: string, look?: unknown): Promise<{ ok: boolean; assistant?: unknown; error?: string; settled?: boolean }> {
  await Promise.race([clicking.catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
  await settled();
  // (Update pressed and nothing came up, no question, nothing left waiting: that was the end of it, and she's said so.
  // Asking her again would only have her say it twice, seconds later.)
  if (pressed === "Update" && !document.querySelector("[role=alertdialog]") && !document.querySelector("[data-editor-window] [data-card-update]:not(:disabled)")) return { ok: true, settled: true };
  return fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "talk", id, cont: { pressed }, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, where: whereNow(look) }) }).then((x) => x.json()).catch(() => ({ ok: false, error: "Couldn’t reach Questhand." }));
}
/** The open card's Update (or Deal) button, pressed for them as they watch: her pointer goes to it and presses it. */
export function pressUpdate(): boolean {
  const b = document.querySelector<HTMLButtonElement>("[data-editor-window] [data-card-update]:not(:disabled)");
  if (!b) return false;
  clicking = clickOn(b);
  return true;
}
/** Her answer just came: what it does on the page, now (how the site looks; a door to another page: one she opened, or
 *  the page she'd show them something on, unless she's already taking them there). */
export function oliveDoes(l: Line, opt: { shown?: boolean; who?: Parameters<typeof handIs>[0] } = {}) {
  handIs(opt.who);
  if (l.look) applyLook(l.look);
  if (l.update) pressUpdate();
  else if (l.press) { if (!pressButton(l.press) && v01()) pressByName(l.press); }
  else if (l.set) setField(l.set.field, l.set.value);
  else closeHerMenu();
  const to = l.portal ?? (l.show?.go && !opt.shown ? { go: l.show.go, say: l.show.say ?? "Go there" } : undefined);
  if (!to) return;
  const url = goUrl(to.go);
  if (url !== location.pathname + location.search + location.hash) openDoor(url, to.say.length > 44 ? `${to.say.slice(0, 42).replace(/\s+\S*$/, "")}…` : to.say);
}

/** The door: a swirl of light that opens under her face; step through and it takes the screen, and you're there. */
export function PortalDoor({ go }: { go: (url: string) => void }) {
  const d = useDoor();
  const [through, setThrough] = useState(false);
  const [at, setAt] = useState<{ right: number; top: number } | null>(null);
  useEffect(() => { if (!d) return; const t = setTimeout(() => { if (door?.key === d.key) closeDoor(); }, 90_000); return () => clearTimeout(t); }, [d]);
  // Under her face, over everything (an open Inbox too).
  useEffect(() => {
    if (!d) return;
    const put = () => { const f = faceAt(); setAt({ right: Math.max(8, document.documentElement.clientWidth - f.x - 24), top: f.y + 26 }); };
    put();
    window.addEventListener("resize", put);
    return () => window.removeEventListener("resize", put);
  }, [d]);
  if (!d || !at) return null;
  // (Only the part after # changing, on this page: set so the page hears it.)
  const to = (url: string) => { const u = new URL(url, location.href); if (u.pathname === location.pathname && u.search === location.search && u.hash) location.hash = u.hash; else go(url); };
  const step = () => {
    if (still()) { closeDoor(); to(d.url); return; }
    setThrough(true);
    setTimeout(() => { to(d.url); }, 620);
    setTimeout(() => { setThrough(false); if (door?.key === d.key) closeDoor(); }, 1400);
  };
  return createPortal(
    <div className="olive-door" data-through={through || undefined} key={d.key} style={{ right: at.right, top: at.top }}>
      <button type="button" onClick={step} className="olive-door-ring" aria-label={`${d.say}: go there`}>
        <span className="olive-door-swirl" aria-hidden="true" />
        <span className="olive-door-glow" aria-hidden="true" />
        <Icon name="arrow" size={15} />
      </button>
      <span className="olive-door-say">{d.say}</span>
      <button type="button" onClick={closeDoor} className="olive-door-x" aria-label="Close"><Icon name="x" size={11} /></button>
      {through && <span className="olive-door-flood" aria-hidden="true" />}
    </div>,
    document.body,
  );
}

// ——— Where she is: at the thing she's working on now, like someone else's cursor in a shared doc. ———
export type { LiveStep } from "@/lib/olivefocus";
import { namedCards, steady, type LiveStep } from "@/lib/olivefocus";

/** Where a step is on screen: several cards (bundling, deleting a few) are one box round just those cards. */
function spotOf(on: NonNullable<LiveStep["on"]>): { r: DOMRect; el: Element; nodes?: Element[] } | null {
  if (on.cards?.length) {
    // (A card folded into its bundle on the map: the bundle, where it is.)
    const els = [...new Set(on.cards.map((id) => document.querySelector(`[data-node="${CSS.escape(id)}"]`) ?? document.querySelector(`[data-node-members~="${CSS.escape(id)}"]`)).filter((x): x is Element => !!x))];
    if (els.length) {
      const rs = els.map((e) => e.getBoundingClientRect());
      const l = Math.min(...rs.map((x) => x.left)), t = Math.min(...rs.map((x) => x.top)), r = Math.max(...rs.map((x) => x.right)), b = Math.max(...rs.map((x) => x.bottom));
      return { r: new DOMRect(l, t, r - l, b - t), el: els[0], nodes: els };
    }
  }
  const el = targetOf(on);
  return el ? { r: el.getBoundingClientRect(), el, ...(el.matches("[data-node]") ? { nodes: [el] } : {}) } : null;
}
/** The thing on this page a step is about: a card (its window, or on the map), a lesson, a course's cover. */
function targetOf(on: NonNullable<LiveStep["on"]>): Element | null {
  const esc = (x: string) => CSS.escape(x);
  if (on.card) {
    const open = new URLSearchParams(location.search).get("card") === on.card ? document.querySelector("[data-editor-window]") : null;
    const el = open ?? document.querySelector(`[data-node="${esc(on.card)}"]`) ?? document.querySelector(`[data-node-members~="${esc(on.card)}"]`);
    if (el) return el;
  }
  if (on.lesson) { const el = document.querySelector(`[data-lesson-band="${esc(on.lesson)}"]`); if (el) return el; }
  // (A card not on the map, just deleted or elsewhere: not the whole course instead.)
  if (on.card) return null;
  if (on.course) return document.querySelector(`[data-magic="cover:${esc(on.course)}"]`) ?? (location.pathname.startsWith(`/teach/${on.course}`) ? document.querySelector("main") : null);
  return null;
}
/** Her face and what she's doing, by what she's working on (on any page: come to where she's working and she's there);
 *  a glow round the thing itself. `onWork` says whether she's working at all (the dock's face shows it). */
const tints = new Map<string, string>();
export function Presence({ id, face, onWork }: { id: string; face: React.ReactNode; onWork?: (on: boolean, steps: LiveStep[]) => void }) {
  // (Starting just now, before this was on the page: there already.)
  const [step, setStep] = useState<LiveStep | null>(() => (early && Date.now() - early.at < 8000 ? { text: "On it", done: false, on: early.on } : null));
  const tag = useRef<HTMLDivElement>(null), glow = useRef<HTMLDivElement>(null);
  const stepNow = useRef(step);
  useEffect(() => { stepNow.current = step; }, [step]);
  const work = useRef(onWork);
  useEffect(() => { work.current = onWork; }, [onWork]);
  // What she's doing: asked every second while she may be at work, now and then otherwise.
  useEffect(() => {
    let off = false, last = 0, t: ReturnType<typeof setTimeout>, seen = false, lastSteps = "";
    // Handed a request just now: she's at what was open or pointed at, at once, while the server catches up.
    const start = () => { seen = false; if (early) setStep({ text: "On it", done: false, on: early.on }); clearTimeout(t); last = 0; void tick(); };
    window.addEventListener("olive-starts", start);
    const tick = async () => {
      if (off) return;
      if (oliveBusy() || Date.now() - last > 12_000) {
        last = Date.now();
        const w = await fetch(`/api/assistants?live=${encodeURIComponent(id)}`).then((r) => r.json()).catch(() => null);
        if (off) return;
        const at = !!(w?.live || w?.jobs?.some((j: { live?: unknown }) => j.live));
        if (at) busyUntil = Math.max(busyUntil, Date.now() + 8_000);
        const steps: LiveStep[] = [...(w?.live?.steps ?? []), ...((w?.jobs ?? []) as { live?: { steps?: LiveStep[] } }[]).flatMap((j) => j.live?.steps ?? [])];
        work.current?.(at, at ? steps : []);
        // (For a debug recording's log: her steps, each time they change.)
        const sig = steps.map((x) => `${x.done ? "✓" : "…"} ${x.text}`).join(" | ");
        if (sig !== lastSteps) { lastSteps = sig; dlog("olive", at ? `working: ${sig || "(no steps yet)"}` : "not working"); }
        const found = at ? [...steps].reverse().find((x) => x.on && !x.done) ?? [...steps].reverse().find((x) => x.on) ?? null : null;
        const wasSeen = seen;
        if (at) seen = true;
        // (Until the server has her at something: where she started; gone once she's done, or if nothing comes.)
        const age = early ? Date.now() - early.at : Infinity;
        if (found) { early = null; const kept = steady(stepNow.current?.on, found); setStep((was) => (was && kept.on === was.on && was.text === kept.text ? was : kept)); }
        else if (early && !(wasSeen && !at) && age < 90_000 && (at || age < 8000)) setStep({ text: steps.at(-1)?.text ?? "On it", done: false, on: early.on });
        else { early = null; setStep(null); }
      }
      t = setTimeout(tick, oliveBusy() ? 1000 : 4000);
    };
    void tick();
    return () => { off = true; clearTimeout(t); window.removeEventListener("olive-starts", start); };
  }, [id]);
  // It follows the thing as the page moves (scrolling, the map zooming).
  useEffect(() => {
    if (!step?.on) return;
    let raf = 0;
    // Cards on the map glow by their own edges (the light follows the shape they're drawn in: a card, a bundle's
    // sleeve), not a box laid over them.
    let lit: Element[] = [];
    const light = (els: Element[]) => {
      if (els.length === lit.length && els.every((e, i) => e === lit[i])) return;
      lit.forEach((e) => { if (!els.includes(e)) e.removeAttribute("data-olive-at"); });
      els.forEach((e) => e.setAttribute("data-olive-at", ""));
      lit = els;
    };
    const place = () => {
      const box = spotOf(step.on!), el = box?.el ?? null, many = !!step.on!.cards?.length && !!box && box.el.matches("[data-node]") && box.r.width > box.el.getBoundingClientRect().width + 1, g = glow.current, f = tag.current;
      if (g && f) {
        // (A card coming out of the mirror: the mirror is where she is, then.)
        const shown = !summoning() && !!box && box.r.bottom > 0 && box.r.top < innerHeight && box.r.width > 0;
        // The card she's at, for the tag under her face up top (which then leaves out what she's doing, shown here).
        if (step.on!.card) {
          const id = step.on!.card, course = step.on!.course ?? location.pathname.match(/^\/teach\/([\w-]+)/)?.[1];
          const node = document.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`);
          // (Its colour: the picture's, the first coloured thing in it.)
          const tint = tints.get(id) ?? (node ? [...node.querySelectorAll<HTMLElement>("div")].map((e) => getComputedStyle(e).backgroundColor).find((c) => !/rgba\(.*,\s*0\)$|transparent|rgb\(25[0-5], 25[0-5], 2[45]\d\)/.test(c)) : undefined);
          if (tint) tints.set(id, tint);
          const r = el?.getBoundingClientRect();
          setCardWork({
            title: node?.dataset.nodeTitle || stepNow.current?.text.match(/“([^”]+)”/)?.[1] || "a card",
            tint,
            seen: shown,
            dir: r && r.width ? (r.bottom <= 0 ? "up" : r.top >= innerHeight ? "down" : undefined) : undefined,
            go: (push) => { const t = targetOf({ card: id }); if (t) t.scrollIntoView({ block: "center", inline: "center", behavior: still() ? "auto" : "smooth" }); else if (course) push(`/teach/${course}?card=${encodeURIComponent(id)}`); },
          });
        } else setCardWork(null);
        const own = shown && !!box?.nodes?.length;
        light(own ? box!.nodes! : []);
        g.style.opacity = shown && !own ? "1" : "0";
        f.style.opacity = shown ? "1" : "0";
        if (shown) {
          const r = box!.r, big = many || el!.matches("[data-editor-window], [data-lesson-band]");
          Object.assign(g.style, { transform: `translate(${r.left - 4}px, ${r.top - 4}px)`, width: `${r.width + 8}px`, height: `${r.height + 8}px`, borderRadius: big ? "22px" : "18px" });
          // Her face sits on the middle of its top edge, what she's thinking in a bubble above her. (Olive v0.1: on a
          // window, a status bar across its top; on a card, her tag hangs under it, never over its words.)
          const face = f.querySelector<HTMLElement>(".olive-here-face")?.offsetHeight ?? 24;
          const place = v01() ? (el!.matches("[data-editor-window]") ? "bar" : el!.matches("[data-node]") ? "below" : "") : "";
          if ((f.dataset.place ?? "") !== place) { if (place) f.dataset.place = place; else delete f.dataset.place; }
          if (place === "bar") { f.style.width = `${r.width}px`; f.style.transform = `translate(${r.left}px, ${Math.max(0, r.top - f.offsetHeight)}px)`; }
          else if (place === "below") { f.style.width = ""; f.style.transform = `translate(${Math.max(8, Math.min(document.documentElement.clientWidth - f.offsetWidth - 8, r.left))}px, ${Math.min(innerHeight - f.offsetHeight - 4, r.bottom + 8)}px)`; }
          else { f.style.width = ""; f.style.transform = `translate(${Math.max(8, Math.min(document.documentElement.clientWidth - f.offsetWidth - 8, r.left + r.width / 2 - f.offsetWidth / 2))}px, ${Math.max(4, r.top - 4 - (f.offsetHeight - face / 2))}px)`; }
        }
      }
      raf = requestAnimationFrame(place);
    };
    raf = requestAnimationFrame(place);
    return () => { cancelAnimationFrame(raf); setCardWork(null); light([]); };
  }, [step?.on?.card, step?.on?.lesson, step?.on?.course, step?.on?.cards?.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!step?.on || typeof document === "undefined") return null;
  // (Each new thing she's at: there at once, fading in where it is.)
  const at = `${step.on.card ?? ""}|${step.on.cards?.join() ?? ""}|${step.on.lesson ?? ""}|${step.on.course ?? ""}`;
  return createPortal(
    <>
      <div key={`g${at}`} ref={glow} className="olive-here-glow" aria-hidden="true" style={{ opacity: 0 }} />
      <div key={`t${at}`} ref={tag} className="olive-here" role="status" data-doing={!step.done || undefined} style={{ opacity: 0 }}>
        <span className="olive-here-face">{face}</span>
        <span className="olive-here-say"><span>{step.text}</span></span>
      </div>
    </>,
    document.body,
  );
}

// ——— What she sees: a picture of the screen as they ask, sent along (kept in memory a little while) for look_at_page.
// Of what they're looking at: the open card's window, or the page, as it is on screen; never the Inbox or her own things.
let snapping = false;
export async function sendPage(what?: string) {
  if (snapping || typeof document === "undefined") return;
  snapping = true;
  try {
    await new Promise((r) => setTimeout(r, 60));
    const { toCanvas } = await import("html-to-image");
    const box = (document.querySelector("[data-editor-window]") as HTMLElement | null) ?? (document.querySelector("main") as HTMLElement | null) ?? document.body;
    // What's on screen, in the box's own pixels (the picture is drawn at its layout size; the page may be zoomed for
    // bigger text: lib/zoom.ts).
    const r = box.getBoundingClientRect(), z = zoomOf(box);
    const view = { x: Math.max(0, -r.left) / z, y: Math.max(0, -r.top) / z, w: Math.min(r.width, innerWidth - Math.max(0, r.left)) / z, h: Math.min(r.height, innerHeight - Math.max(0, r.top)) / z };
    if (view.w < 40 || view.h < 40) return;
    const hide = (n: Node) => !(n instanceof HTMLElement && (n.matches("[role=dialog][aria-label=Inbox], [data-olive-dock], .olive-here, .olive-here-glow, .olive-door, .mirror, .magic-swap, [data-assistant-show]")));
    const ratio = Math.min(1.5, window.devicePixelRatio || 1);
    // (A see-through page would come out black: it's laid on the page's own colour.)
    const bg = [box, document.body, document.documentElement].map((e) => getComputedStyle(e).backgroundColor).find((c) => c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c)) ?? "#ffffff";
    const full = await toCanvas(box, { pixelRatio: ratio, cacheBust: false, filter: hide, backgroundColor: bg, imagePlaceholder: "data:image/svg+xml;charset=utf-8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#d9d8d2"/></svg>') });
    // Only what's on screen, at most 1400 wide.
    const k = Math.min(1, 1400 / (view.w * ratio));
    const out = document.createElement("canvas");
    out.width = Math.round(view.w * ratio * k); out.height = Math.round(view.h * ratio * k);
    const g2 = out.getContext("2d");
    if (g2) { g2.fillStyle = bg; g2.fillRect(0, 0, out.width, out.height); }
    g2?.drawImage(full, view.x * ratio, view.y * ratio, view.w * ratio, view.h * ratio, 0, 0, out.width, out.height);
    const data = out.toDataURL("image/jpeg", 0.72);
    if (process.env.NODE_ENV !== "production") (window as unknown as { qhLastShot?: string }).qhLastShot = data;
    await fetch("/api/assistants", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "page", data, what: what ?? document.title }) });
  } catch { /* (No picture: she reads it instead.) */ } finally { snapping = false; }
}

// (On a computer running Questhand to try it out: her pointer, by hand.)
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") (window as unknown as { qhHand: unknown }).qhHand = { pointAt, clickOn, mouseHome };

// (On a computer running Questhand to try it out: what she reads and can do on this page, to look at from the console:
// __olive.screenNow(), __olive.fieldsNow(), __olive.setField("Thinking", "High").)
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") {
  (window as unknown as { __olive: unknown }).__olive = { screenNow, buttonsNow, fieldsNow, setField, pressablesNow, pressByName, whereNow, typedWhere, labs: (x: string[]) => { labsCache = x; } };
}
