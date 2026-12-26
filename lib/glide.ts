import { reducedMotion } from "./spring";
import { toPage } from "./zoom";

/** The Inbox's slide, and the page making room for it or taking it back: one time and one curve (components/inbox-dock.css has the same). */
export const DOCK_MS = 360;
export const DOCK_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/** What moves as one piece: each child of a [data-glide-each], unless its own children are to move by themselves. */
const pieces = () => [...document.querySelectorAll<HTMLElement>("[data-glide-each] > *")].filter((el) => !el.matches("[data-glide-each]") && !el.querySelector("[data-glide-each]"));
const running = new WeakMap<Element, Animation>();

/**
 * Change the page's width at once, and let what's on it glide from where it was to where it is now. (Easing the width
 * itself would lay a grid out anew at every step: its cards would jump from row to row on the way.) Turned round
 * midway, they go back from where they are. False: nothing on this page is marked to glide.
 */
export function glide(change: () => void): boolean {
  const all = pieces();
  if (!all.length || reducedMotion()) { change(); return all.length > 0; }
  const from = all.map((el) => el.getBoundingClientRect());
  all.forEach((el) => running.get(el)?.cancel());
  change();
  const to = all.map((el) => el.getBoundingClientRect());
  const seen = (r: DOMRect) => r.bottom > -40 && r.top < window.innerHeight + 40;
  all.forEach((el, i) => {
    const x = from[i].left - to[i].left, y = from[i].top - to[i].top;
    if ((!x && !y) || !to[i].width || (!seen(from[i]) && !seen(to[i]))) return;
    running.set(el, el.animate([{ translate: `${toPage(x, el)}px ${toPage(y, el)}px` }, { translate: "0 0" }], { duration: DOCK_MS, easing: DOCK_EASE }));
  });
  return true;
}
