// Screen pixels and page pixels.
//
// A bigger text size draws the whole page bigger: app/a11y.css puts CSS `zoom` (1.12 or 1.25) on .qh-page, which wraps
// every page (app/layout.tsx). Inside it, two kinds of numbers don't mix:
//   · on the SCREEN: getBoundingClientRect, getClientRects, a pointer's clientX/clientY, elementFromPoint,
//     window.innerWidth/innerHeight;
//   · on the PAGE (its own layout): offsetWidth/Left…, clientWidth, scrollLeft/scrollTop, and every left/top/width/
//     transform the page's own elements are given.
// screen = page × zoom. A distance measured on the screen is divided by the zoom before it moves, scrolls or places
// something on the page (toPage); a page distance is multiplied by it before it's compared with the screen (toScreen).
// Anything drawn into <body> with createPortal isn't zoomed: there, screen pixels are right as they are.
//
// scripts/check-zoom.mjs (run before every build) asks each file that measures the screen to use these, or to say
// why it doesn't need to.

/** How much bigger than its layout an element is drawn (1 at the usual text size). */
export function zoomOf(el?: Element | null): number {
  if (typeof document === "undefined") return 1;
  const x = (el ?? document.querySelector(".qh-page")) as (HTMLElement & { currentCSSZoom?: number }) | null;
  if (!x) return 1;
  if (typeof x.currentCSSZoom === "number" && x.currentCSSZoom > 0) return x.currentCSSZoom;
  // (Browsers without currentCSSZoom: the page's wrapper, measured. Its own transform is none.)
  const page = x.closest?.(".qh-page") as HTMLElement | null;
  if (!page || !page.offsetWidth) return 1;
  return page.getBoundingClientRect().width / page.offsetWidth || 1;
}

/** A screen distance (or a point relative to something on the screen) in the page's own pixels. */
export const toPage = (screenPx: number, el?: Element | null) => screenPx / zoomOf(el);

/** A page distance in screen pixels. */
export const toScreen = (pagePx: number, el?: Element | null) => pagePx * zoomOf(el);

/**
 * Where a screen point is inside a scrolled box on the page, in the box's own content pixels (as its children are
 * placed): for dropping, drawing and hit-testing inside it.
 */
export function pointIn(box: HTMLElement, clientX: number, clientY: number): { x: number; y: number } {
  const r = box.getBoundingClientRect(), k = zoomOf(box);
  return { x: (clientX - r.left) / k + box.scrollLeft, y: (clientY - r.top) / k + box.scrollTop };
}

/**
 * Where something on the screen is relative to a box on the page, in the box's own pixels: a rect measured on the
 * screen, made ready to give to an element placed inside the box (position: absolute in it).
 */
export function rectIn(box: HTMLElement, r: DOMRect | { left: number; top: number; width: number; height: number }) {
  const b = box.getBoundingClientRect(), k = zoomOf(box);
  return { left: (r.left - b.left) / k + box.scrollLeft, top: (r.top - b.top) / k + box.scrollTop, width: r.width / k, height: r.height / k };
}
