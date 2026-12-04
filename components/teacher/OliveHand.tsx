"use client";
// The assistant's hand on the page. (1) Writing in a box: whatever box the teacher is in (or points at) when they ask,
// she types into, live, with her own cursor, from where their words stop; a click or a key in the box and the rest goes
// in at once. (2) What she changes while she works (a course's cover, a card on the map) changes through the magic
// mirror: a glass covers it, swirls, and it comes back new with a flash.
import { useEffect } from "react";
import "./mirror.css";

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
export const oliveStarts = () => { busyUntil = Math.max(busyUntil, Date.now() + 60_000); };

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
  for (const k of ["fontFamily", "fontSize", "fontWeight", "letterSpacing", "lineHeight", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderLeftWidth", "boxSizing", "textIndent", "wordSpacing"] as const) m.style[k] = cs[k];
  Object.assign(m.style, { position: "fixed", visibility: "hidden", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, whiteSpace: area ? "pre-wrap" : "pre", overflowWrap: "break-word" });
  m.textContent = (b as HTMLInputElement).value;
  const end = document.createElement("span"); end.textContent = "​"; m.appendChild(end);
  document.body.appendChild(m);
  const e = end.getBoundingClientRect();
  m.remove();
  const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
  return { x: Math.min(e.left - (area ? 0 : b.scrollLeft), r.right - 6), y: Math.min(e.top - b.scrollTop, r.bottom - lh - 2), h: lh };
}

const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
let writing: (() => void) | null = null;

/** Type this into the box (by its id): her cursor goes from where the words now stop, taking back what's to change,
 *  then writing the rest, at a pace you can read along with. */
export function typeInto(id: string, text: string, who: { name: string; color: string }): boolean {
  const b = boxes.get(id)?.deref();
  if (!b || !b.isConnected) return false;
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
  return true;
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
