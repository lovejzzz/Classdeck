// zoom-safe: compares the pointer with screen rects, and each copy takes the zoom of what it copies (zoomOf). (See lib/zoom.ts.)
/**
 * A window's dimmed backdrop over the page greys out the teacher's photo and Olive at the top too. With the mouse on
 * either (or Olive at work), a copy of it is laid over the backdrop in its own colours, exactly where it is, so it reads
 * as there and pressable (presses go to it: lib/hold's pressedTop). The copies take no presses themselves.
 */
import { zoomOf } from "./zoom";

/** Where a press under a backdrop reaches: the photo's button, and Olive's (her menu, her face, the screen sign). */
export const TOP_TARGETS = ['[aria-label^="Account:"]', "[data-olive-dock]"];
/** Olive's parts to copy (not the whole dock: it holds her hand, the mirror and an Inbox too). */
const OLIVE_PARTS = [".olive-slot", ".olive-face", "[data-seeing]"];

let layer: HTMLDivElement | null = null, mx = -1, my = -1, started = false;
const shown = new Map<Element, { box: HTMLDivElement; html: string }>();

/** Something is over this element where it sits (a backdrop, a window): it isn't the top thing there. */
export const isCovered = (el: Element) => covered(el);
function covered(el: Element): boolean {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return false;
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!top && top !== el && !el.contains(top) && !layer?.contains(top);
}
const near = (r: DOMRect) => mx >= r.left - 6 && mx <= r.right + 6 && my >= r.top - 6 && my <= r.bottom + 6;

function copyOf(el: Element, stage?: string) {
  const r = el.getBoundingClientRect();
  const html = el.outerHTML;
  let s = shown.get(el);
  if (!s) {
    const box = document.createElement("div");
    box.setAttribute("aria-hidden", "true");
    box.style.cssText = "position:fixed;pointer-events:none;";
    layer!.appendChild(box);
    s = { box, html: "" };
    shown.set(el, s);
  }
  s.box.style.left = `${r.left}px`; s.box.style.top = `${r.top}px`;
  if (s.html !== html) {
    s.html = html;
    // (Olive's parts are styled by her dock around them: the same class and stage on the copy's wrapper.)
    const inner = document.createElement("div");
    if (stage !== undefined) { inner.className = "olive-d"; inner.dataset.stage = stage; inner.style.display = "flex"; }
    inner.style.zoom = String(zoomOf(el));
    const c = el.cloneNode(true) as HTMLElement;
    c.removeAttribute("id"); c.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
    inner.appendChild(c);
    s.box.replaceChildren(inner);
  }
}

function update() {
  if (!layer) return;
  const keep = new Set<Element>();
  const me = document.querySelector('[aria-label^="Account:"]');
  // (With their menu open over the backdrop, the photo stays in its colours too.)
  if (me && covered(me) && (near(me.getBoundingClientRect()) || me.getAttribute("aria-expanded") === "true")) { copyOf(me); keep.add(me); }
  const dock = document.querySelector<HTMLElement>("[data-olive-dock]");
  if (dock) {
    const face = dock.querySelector(".olive-face");
    // (At work, she's in her colours all along; otherwise while the mouse is on her.)
    if (face && covered(face) && (dock.hasAttribute("data-busy") || near(dock.getBoundingClientRect()))) {
      for (const sel of OLIVE_PARTS) dock.querySelectorAll(sel).forEach((p) => { if ((p as HTMLElement).offsetWidth) { copyOf(p, dock.dataset.stage); keep.add(p); } });
    }
  }
  for (const [el, s] of shown) if (!keep.has(el)) { s.box.remove(); shown.delete(el); }
}

/** Start watching (once per page). */
export function startPeek() {
  if (started || typeof window === "undefined") return;
  started = true;
  layer = document.createElement("div");
  layer.dataset.peek = "";
  layer.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none;";
  document.body.appendChild(layer);
  let queued = false;
  const soon = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; update(); }); };
  window.addEventListener("pointermove", (e) => { mx = e.clientX; my = e.clientY; soon(); }, { passive: true, capture: true });
  window.addEventListener("scroll", soon, { passive: true, capture: true });
  window.addEventListener("resize", soon);
  // (A window opening or closing, her starting or finishing work: looked at again a few times a second.)
  setInterval(update, 300);
}
